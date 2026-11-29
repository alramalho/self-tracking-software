import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable } from "react-native";
import { Image } from "expo-image";
import { useReducedMotion } from "react-native-reanimated";
import { router } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Text } from "@/components/typography/Text";
import { Status, useColors } from "@/components/ui";
import { useCurrentUser, usePlan } from "@/data/queries";
import { VoiceTextArea } from "@/features/dictation/VoiceTextArea";
import { InterviewFrame } from "@/features/onboarding/interview/Frame";
import { OnboardingButton } from "@/features/onboarding/interview/OnboardingButton";
import { StepSequence } from "@/features/onboarding/interview/StepReveal";
import { TwoWeeks } from "@/features/onboarding/design/TwoWeeks";
import { coachIdentity } from "@/features/messages/coach";
import { latestCoachChat } from "@/features/messages/service";
import { hellyThumbsUp } from "@/features/coach/avatar";
import { dayLabel } from "../talk/service";
import { acceptContinuation, designContinuation, previewOf } from "./service";
import type { PlanContinuation, PlanContinueProps } from "./types";

// What the coach is doing while it designs, a line at a time (a design takes a while).
const WORKING = ["Looking at what you did", "Checking where the plan goes next", "Laying out two weeks"];

/**
 * Continue a plan whose dated sessions run out: the coach designs the next two weeks here, full screen
 * like Talk to coach, and one tap adds them. The chat only holds a copy, as the backup.
 */
export function PlanContinue({ planId, prompt }: PlanContinueProps) {
  const c = useColors();
  const client = useQueryClient();
  const personality = useCurrentUser().data?.coachPersonality;
  const coach = coachIdentity(personality);
  const reduced = useReducedMotion();
  const plan = usePlan(planId).data;
  const [design, setDesign] = useState<PlanContinuation>();
  const [changing, setChanging] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [added, setAdded] = useState(false);
  const [working, setWorking] = useState(0);
  const make = useMutation({
    mutationFn: (body: { feedback?: string; replaces?: string }) => designContinuation(planId, body),
    onSuccess: (next) => {
      setDesign(next);
      setChanging(false);
      setFeedback("");
    },
  });
  const accept = useMutation({
    mutationFn: () => acceptContinuation(design!.messageId),
    onSuccess: () => {
      setAdded(true);
      void client.invalidateQueries();
    },
  });
  const inChat = useMutation({
    mutationFn: async () => {
      const chat = await latestCoachChat();
      router.replace({ pathname: "/chat/[id]", params: { id: chat.id, type: "COACH", planId, ...(prompt ? { prompt } : {}) } });
    },
  });
  useEffect(() => {
    make.mutate({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!make.isPending) return;
    setWorking(0);
    const timer = setInterval(() => setWorking((n) => Math.min(n + 1, WORKING.length - 1)), 4000);
    return () => clearInterval(timer);
  }, [make.isPending]);
  const close = () => router.back();
  const busy = make.isPending || accept.isPending || inChat.isPending;
  const preview = design ? previewOf(design.sessions) : null;
  const first = design?.sessions[0];
  const step = added ? "added" : changing ? "change" : make.isPending ? "working" : design ? "design" : "failed";
  const cheering = added && personality !== "STRATEGIST" && !reduced;
  const muted = { color: c.muted, fontSize: 15 };

  return (
    <InterviewFrame
      stage="goal"
      transitionKey={`continue-${step}-${design?.messageId ?? ""}`}
      progress={{ current: added ? 3 : design ? 2 : 1, total: 3, label: "Continue plan" }}
      preview={false}
      busy={busy}
      onClose={close}
      actions={
        step === "added" ? (
          <OnboardingButton label="Done" onPress={close} />
        ) : step === "change" ? (
          <>
            <OnboardingButton
              label="Redesign"
              busy={make.isPending}
              disabled={!feedback.trim()}
              onPress={() => make.mutate({ feedback: feedback.trim(), replaces: design?.messageId })}
            />
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => setChanging(false)} style={{ alignItems: "center", paddingVertical: 6 }}>
              <Text style={muted}>Keep this one</Text>
            </Pressable>
          </>
        ) : step === "design" ? (
          <>
            <OnboardingButton label="Add to my plan" busy={accept.isPending} disabled={busy} onPress={() => accept.mutate()} />
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => setChanging(true)} style={{ alignItems: "center", paddingVertical: 6 }}>
              <Text style={muted}>Change something</Text>
            </Pressable>
          </>
        ) : step === "failed" ? (
          <>
            <OnboardingButton label="Try again" onPress={() => make.mutate({})} />
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => inChat.mutate()} style={{ alignItems: "center", paddingVertical: 6 }}>
              <Text style={muted}>Ask {coach.name} in chat instead</Text>
            </Pressable>
          </>
        ) : null
      }
    >
      <StepSequence prefix="continue" style={{ alignItems: "center", gap: 16 }}>
        <Image
          testID={cheering ? "continue-coach-thumbs-up" : "continue-coach"}
          source={cheering ? hellyThumbsUp : coach.avatar}
          accessibilityLabel={coach.name}
          contentFit="contain"
          style={{ width: 112, height: 112 }}
        />
        <Text testID="continue-say" accessibilityRole="header" style={{ color: c.text, fontSize: 28, lineHeight: 34, fontWeight: "700", textAlign: "center", letterSpacing: -0.4 }}>
          {step === "added"
            ? "Added to your plan"
            : step === "change"
              ? "What should change?"
              : step === "working"
                ? "Planning your next two weeks"
                : step === "design"
                  ? "Your next two weeks"
                  : "That didn't work"}
        </Text>
        {step === "working" && (
          <>
            <ActivityIndicator color={c.muted} accessibilityLabel={`${coach.name} is planning`} />
            <Text testID="continue-working" style={{ color: c.muted, fontSize: 17, lineHeight: 25, textAlign: "center" }}>
              {WORKING[working]}…
            </Text>
          </>
        )}
        {step === "design" && !!design?.summary && (
          <Text testID="continue-summary" style={{ color: c.muted, fontSize: 17, lineHeight: 25, textAlign: "center" }}>
            {design.summary}
          </Text>
        )}
        {step === "added" && first && (
          <Text style={{ color: c.muted, fontSize: 17, lineHeight: 25, textAlign: "center" }}>
            First up: {dayLabel(first.date)}, {first.title}. Planned through {dayLabel(design!.designedThrough)}.
          </Text>
        )}
        {step === "design" && preview && (
          <StepSequence prefix="continue-weeks" style={{ alignSelf: "stretch" }}>
            <TwoWeeks
              sessions={preview.sessions}
              activity={Object.values(preview.activities)[0]!}
              activities={preview.activities}
              startDate={preview.startDate}
            />
          </StepSequence>
        )}
        {step === "design" && !!design?.replacing && (
          <Text style={{ color: c.muted, fontSize: 14, textAlign: "center" }}>
            Replaces {design.replacing} upcoming {design.replacing === 1 ? "session" : "sessions"}.
          </Text>
        )}
        {step === "change" && (
          <VoiceTextArea
            testID="continue-feedback"
            accessibilityLabel="What should change"
            dictationLabel="change"
            value={feedback}
            onChangeText={setFeedback}
            placeholder={plan?.activities.length ? "Shorter sessions, weekends only…" : "In your own words"}
            placeholderTextColor={c.muted}
            wrapperStyle={{ alignSelf: "stretch" }}
            style={{ minHeight: 120, borderRadius: 16, borderWidth: 1, borderColor: c.inputBorder, backgroundColor: c.card, padding: 18, fontSize: 17, lineHeight: 24, color: c.text }}
          />
        )}
        <Status error={make.error ?? accept.error ?? inChat.error} />
      </StepSequence>
    </InterviewFrame>
  );
}
