import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable } from "react-native";
import { Image } from "expo-image";
import { useReducedMotion } from "react-native-reanimated";
import { router } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Text } from "@/components/typography/Text";
import { Status, useColors } from "@/components/ui";
import { useCurrentUser } from "@/data/queries";
import { VoiceTextArea } from "@/features/dictation/VoiceTextArea";
import { InterviewFrame } from "@/features/onboarding/interview/Frame";
import { OnboardingButton } from "@/features/onboarding/interview/OnboardingButton";
import { StepSequence } from "@/features/onboarding/interview/StepReveal";
import { coachIdentity } from "@/features/messages/coach";
import { hellyThumbsUp } from "@/features/coach/avatar";
import { dismissPlanNotifications } from "@/native/notifications/dismiss";
import { VoiceLogDrawer } from "@/features/voice-log/VoiceLogDrawer";
import { voiceLogActivityKey } from "@/features/voice-log/types";
import { usePlan } from "@/data/queries";
import { useConnectivity } from "@/features/offline/connectivity";
import { OfflineBanner } from "@/features/offline/OfflineBanner";
import { dayLabel, endQuiet, nextTurn, openingQuestion, pausePlan, todayKey } from "./service";
import { OfferCard } from "./OfferCard";
import type { PauseOffer, TalkAnswered, TalkToCoachProps, TalkTurn } from "./types";

/** Screens in a conversation: at most two questions, then the coach's last word. */
const SCREENS = 3;

/**
 * Talk to coach: one screen per turn, like onboarding. The coach writes each screen (a line, maybe one
 * question); the person answers in their own words or by voice. Nothing is sent in their name.
 */
export function TalkToCoach({ planId, reason, missed }: TalkToCoachProps) {
  const c = useColors();
  const { isOffline } = useConnectivity();
  const client = useQueryClient();
  const personality = useCurrentUser().data?.coachPersonality;
  const coach = coachIdentity(personality);
  const [answered, setAnswered] = useState<TalkAnswered[]>([]);
  const [turn, setTurn] = useState<TalkTurn | null>(() => openingQuestion(reason));
  const [answer, setAnswer] = useState("");
  // "Log it": the sessions they already said are saved ("card"), or the voice note asks what they did ("voice").
  const [logging, setLogging] = useState<"card" | "voice" | null>(null);
  // The pause they accepted.
  const [paused, setPaused] = useState<PauseOffer | null>(null);
  const plan = usePlan(planId).data;
  const ask = useMutation({
    mutationFn: async ({ text, notSure }: { text: string; notSure: boolean }) => {
      const turns = turn ? [...answered, { say: turn.say, answer: notSure ? "Not sure yet" : text }] : answered;
      return { next: await nextTurn(planId, { reason, turns, notSure, missed }), turns };
    },
    onSuccess: ({ next, turns }) => {
      // The last screen: the server has answered the alert, so its notification goes too.
      if (next.ask === "none") void dismissPlanNotifications(planId);
      setAnswered(turns);
      setTurn(next);
      setAnswer("");
    },
  });
  const undo = useMutation({ mutationFn: () => endQuiet(planId), onSuccess: () => close() });
  const pause = useMutation({
    mutationFn: (offer: PauseOffer) => pausePlan(planId, offer),
    onSuccess: ({ from, until }) => {
      setPaused({ from, until });
      // The plan card and calendar show the pause straight away.
      void client.invalidateQueries();
    },
  });
  // A picked reason goes straight to the coach; "Something else" waits for the person's words.
  useEffect(() => {
    if (!turn) ask.mutate({ text: "", notSure: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const close = () => {
    void client.invalidateQueries({ queryKey: ["follow-through"] });
    router.back();
  };
  const busy = ask.isPending || undo.isPending || pause.isPending;
  const draft = turn?.logIt ? turn.logDraft ?? null : null;
  const done = turn?.ask === "none";
  // What the coach read from their words and offers to do, all shown before they accept: the sessions, the pause.
  const offeredPause = done && turn?.pause && !paused ? turn.pause : null;
  const offering = done && (!!turn?.logIt || !!offeredPause);
  // One tap does all of it: the pause first (so the week standing after the log already knows), then the log.
  const accept = async () => {
    if (offeredPause) await pause.mutateAsync(offeredPause);
    if (turn?.logIt) setLogging(draft ? "card" : "voice");
  };
  const acceptLabel = turn?.logIt
    ? offeredPause ? "Log it and pause" : "Log it"
    : offeredPause && offeredPause.until >= todayKey() ? `Pause until ${dayLabel(offeredPause.until)}` : "Pause those days";
  const reduced = useReducedMotion();
  const approving = !!turn?.commitment && personality !== "STRATEGIST" && !reduced;
  const send = () => answer.trim() && ask.mutate({ text: answer.trim(), notSure: false });
  return (
    <InterviewFrame
      stage="goal"
      transitionKey={`talk-${answered.length}-${turn?.say ?? "waiting"}`}
      progress={{ current: done ? SCREENS : Math.min(SCREENS - 1, answered.length + 1), total: SCREENS, label: "Talk to coach" }}
      preview={false}
      busy={busy}
      onClose={close}
      actions={
        !turn ? null : offering ? (
          <>
            <OnboardingButton label={acceptLabel} busy={pause.isPending} onPress={() => void accept().catch(() => {})} disabled={busy} />
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={draft ? () => setLogging("voice") : close}
              style={{ alignItems: "center", paddingVertical: 6 }}
            >
              <Text style={{ color: c.muted, fontSize: 15 }}>{draft ? "Not quite, I'll say it" : turn.logIt ? "Later" : "Keep it running"}</Text>
            </Pressable>
          </>
        ) : done ? (
          <>
            <OnboardingButton label="Continue" onPress={close} disabled={busy} />
            {turn.quietUntil && (
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => undo.mutate()} style={{ alignItems: "center", paddingVertical: 6 }}>
                <Text style={{ color: c.muted, fontSize: 15 }}>Keep nudging me</Text>
              </Pressable>
            )}
          </>
        ) : (
          <>
            <OnboardingButton label="Send" busy={ask.isPending} disabled={!answer.trim() || isOffline} onPress={send} />
            <Pressable
              accessibilityRole="button"
              disabled={busy || isOffline}
              onPress={() => ask.mutate({ text: "", notSure: true })}
              style={{ alignItems: "center", paddingVertical: 6 }}
            >
              <Text style={{ color: c.muted, fontSize: 15 }}>Not sure yet</Text>
            </Pressable>
          </>
        )
      }
    >
      <StepSequence prefix="talk" style={{ alignItems: "center", gap: 16 }}>
        {/* The coach is the one talking. Helly gives a thumbs-up once when you commit to a day. */}
        <Image
          testID={approving ? "talk-coach-thumbs-up" : "talk-coach"}
          source={approving ? hellyThumbsUp : coach.avatar}
          accessibilityLabel={coach.name}
          contentFit="contain"
          style={{ width: 112, height: 112 }}
        />
        {turn ? (
          <Text testID="talk-say" accessibilityRole="header" style={{ color: c.text, fontSize: 28, lineHeight: 34, fontWeight: "700", textAlign: "center", letterSpacing: -0.4 }}>
            {turn.say}
          </Text>
        ) : (
          <ActivityIndicator color={c.muted} accessibilityLabel={`${coach.name} is thinking`} />
        )}
        {!!turn?.detail && !paused && <Text testID="talk-detail" style={{ color: c.muted, fontSize: 17, lineHeight: 25, textAlign: "center" }}>{turn.detail}</Text>}
        {paused && (
          <Text testID="talk-paused" style={{ color: c.muted, fontSize: 17, lineHeight: 25, textAlign: "center" }}>
            {paused.until < todayKey()
              ? `Paused ${dayLabel(paused.from)} to ${dayLabel(paused.until)}. Your plan shows it.`
              : `Paused through ${dayLabel(paused.until)}. It picks up again the day after, and I'll check in that morning.`}
          </Text>
        )}
        {(draft || offeredPause) && <OfferCard draft={draft} pause={offeredPause} />}
        {turn?.ask === "text" && (
          <VoiceTextArea
            testID="talk-answer"
            accessibilityLabel="Your answer"
            dictationLabel="answer"
            value={answer}
            onChangeText={setAnswer}
            placeholder={turn.placeholder || "In your own words"}
            placeholderTextColor={c.muted}
            wrapperStyle={{ alignSelf: "stretch" }}
            style={{ minHeight: 120, borderRadius: 16, borderWidth: 1, borderColor: c.inputBorder, backgroundColor: c.card, padding: 18, fontSize: 17, lineHeight: 24, color: c.text }}
          />
        )}
        {isOffline && (
          <OfflineBanner message={`${coach.name} is offline · reconnect to continue`} />
        )}
        <Status error={isOffline ? undefined : ask.error ?? undo.error ?? pause.error} />
        {ask.isError && !turn && (
          <Pressable accessibilityRole="button" onPress={() => ask.mutate({ text: "", notSure: false })} style={{ paddingVertical: 6 }}>
            <Text style={{ color: c.accent, fontSize: 15, fontWeight: "600" }}>Try again</Text>
          </Pressable>
        )}
      </StepSequence>
      {logging && (
        <VoiceLogDrawer
          catchUp={{ planId, activityId: plan?.activities.length === 1 ? plan.activities[0].id : undefined }}
          initialDraft={
            logging === "card" && draft
              ? { preview: draft, selectedActivityKeys: draft.activities.map(voiceLogActivityKey), selectedMetricKeys: [], selectedPlanId: null, savedAt: new Date().toISOString() }
              : undefined
          }
          saveOnOpen={logging === "card"}
          onClose={close}
        />
      )}
    </InterviewFrame>
  );
}
