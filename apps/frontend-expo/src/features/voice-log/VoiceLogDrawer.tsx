import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, View } from "react-native";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CloudOff,
  Compass,
  Heart,
  Lightbulb,
  MoreHorizontal,
  AlignLeft,
  BookOpen,
  LockKeyhole,
  Mic,
  RotateCcw,
  Square,
  Sparkles,
  Trash2,
} from "lucide-react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { router } from "expo-router";
import { Text } from "@/components/typography/Text";
import { Button, Copy, Status, useColors } from "@/components/ui";
import { ReviewRow } from "@/features/health/review/controls";
import { LoggingDrawer } from "@/features/activities/logging/LoggingDrawer";
import { CelebrationOverlay } from "@/features/celebration/CelebrationOverlay";
import { SavedActions } from "@/features/celebration/SavedActions";
import { celebrationFor, type Celebration } from "@/features/celebration/model";
import { markMilestoneCelebrated } from "@/features/celebration/milestones";
import { useActivities, useCurrentUser, useEntries, usePlans } from "@/data/queries";
import { isLearningPlan } from "@tsw/prisma/follow-through/coverage";
import { CoachNote } from "@/features/messages/adaptation/CoachNote";
import { coachAvatar } from "@/features/coach/avatar";
import { useAiConsent } from "@/features/ai-consent/AiConsent";
import { useConnectivity } from "@/features/offline/connectivity";
import { OfflineBanner } from "@/features/offline/OfflineBanner";
import { useTranscriptionFeedback } from "@/features/dictation/TranscriptionFeedback";
import { checkCoverage, commitVoiceLog, markCaughtUp, previewVoiceLog } from "./service";
import { enrichVoiceLogPreview, weekStanding } from "./model";
import {
  activityPills,
  hasExtractedItems,
  metricPills,
  scheduleConstraintDateLabel,
  scheduleConstraintEmoji,
  scheduleConstraintPills,
  shortDateLabel,
  summarizeUnresolvedItem,
} from "./review-model";
import { ExtractedItemRow, ReviewPill, UnresolvedItemRow } from "./ReviewCards";
import { clearPendingVoiceLog, writePendingVoiceLog } from "./storage";
import { useVoiceLogRecorder } from "./useVoiceLogRecorder";
import {
  voiceLogActivityKey,
  voiceLogMetricKey,
  voiceLogScheduleConstraintKey,
} from "./types";
import type { ActivityEntry, Plan } from "@/core/types";
import type {
  VoiceLogActivity,
  VoiceLogCoverage,
  VoiceLogFollowUp,
  VoiceLogDraft,
  VoiceLogDrawerProps,
  VoiceLogPhase,
  VoiceLogRoundButtonProps,
  VoiceLogPreview,
  VoiceLogRecordingKind,
  VoiceLogSelectionGroupProps,
} from "./types";

function durationLabel(durationMillis: number) {
  const seconds = Math.floor(durationMillis / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The note the server writes when a voice note only logged things ("Logged reading: 21 pages."): the rows say it already. */
function isLogSummaryNote(note: VoiceLogPreview["note"]) {
  return note.title === "Voice note" && /^Logged /.test(note.text);
}

function normalizedText(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function isCoachContextItem(
  item: VoiceLogPreview["unresolved"][number],
) {
  return /\b(?:next time|future|intention|goal|plan|coach|context|remember)\b/i.test(
    `${item.text} ${item.reason}`,
  );
}

/** What "Share more" asks for, while it listens. */
function FollowUpGuide({ learning }: { learning: boolean }) {
  const c = useColors();
  const rows = learning
    ? [
        { icon: BookOpen, text: "What you covered" },
        { icon: Heart, text: "How it went" },
        { icon: MoreHorizontal, text: "Anything else" },
      ]
    : [
        { icon: Heart, text: "How it felt" },
        { icon: AlignLeft, text: "What it was about" },
        { icon: MoreHorizontal, text: "Anything else" },
      ];
  return (
    <View testID="voice-log-follow-up-guide" style={{ gap: 10, alignSelf: "stretch", paddingHorizontal: 8 }}>
      {rows.map(({ icon: Icon, text }) => (
        <View key={text} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Icon size={20} color={c.muted} strokeWidth={1.8} />
          <Text style={{ color: c.text, fontSize: 16 }}>{text}</Text>
        </View>
      ))}
    </View>
  );
}

function SelectionGroup({ children }: VoiceLogSelectionGroupProps) {
  const c = useColors();
  return (
    <View
      style={{
        backgroundColor: c.soft,
        borderRadius: 16,
        overflow: "hidden",
      }}
    >
      {children}
    </View>
  );
}

function RoundButton({ label, color, disabled, onPress, children }: VoiceLogRoundButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 88,
        height: 88,
        borderRadius: 44,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: color,
        opacity: disabled ? 0.55 : 1,
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      {children}
    </Pressable>
  );
}

function TextAction({
  icon: Icon,
  label,
  disabled,
  onPress,
}: {
  icon: typeof Trash2;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 12,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
      })}
    >
      <Icon size={15} color={c.muted} />
      <Text style={{ color: c.muted, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

/**
 * The celebration for a voice note: the plan stepper follows the first activity that moves a plan (else the
 * first one), and the line lists everything the note logged.
 */
function voiceCelebration(logged: VoiceLogActivity[], plans: Plan[], earlier: ActivityEntry[]): Celebration {
  const all = logged.map((activity) => {
    const [y, m, d] = activity.date.split("-").map(Number);
    const [hh, mm] = (activity.time ?? "12:00").split(":").map(Number);
    return celebrationFor({
      activity: { id: activity.activityId, title: activity.title, emoji: activity.emoji, measure: activity.measure },
      quantity: activity.quantity,
      datetime: new Date(y, m - 1, d, hh || 0, mm || 0),
      plans,
      entries: earlier,
    });
  });
  // The most to celebrate wins: a new badge, then a finished week, then a step up.
  const main =
    all.find((one) => one.milestone) ??
    all.find((one) => one.weekDone) ??
    all.find((one) => one.plan && one.plan.after > one.plan.before) ??
    all.find((one) => one.plan) ??
    all[0];
  const lines = all.map((one) => one.line);
  return { ...main, line: lines.length > 3 ? `${lines.slice(0, 2).join("\n")}\n+${lines.length - 2} more` : lines.join("\n") };
}

export function VoiceLogDrawer({
  onClose,
  initialDraft,
  onPendingChange,
  followUp: initialFollowUp,
  autoStart,
  catchUp,
  saveOnOpen,
}: VoiceLogDrawerProps) {
  const c = useColors();
  const { isOffline, checking, checkNow } = useConnectivity();
  const client = useQueryClient();
  const user = useCurrentUser(true);
  const activities = useActivities();
  const entries = useEntries();
  const aiConsent = useAiConsent();
  const [phase, setPhase] = useState<VoiceLogPhase>(
    initialDraft ? "review" : "ready",
  );
  const [preview, setPreview] = useState<VoiceLogPreview | undefined>(
    initialDraft?.preview,
  );
  const [selectedActivityIDs, setSelectedActivityIDs] = useState<Set<string>>(
    () => new Set(initialDraft?.selectedActivityKeys ?? []),
  );
  const [selectedMetricIDs, setSelectedMetricIDs] = useState<Set<string>>(
    () => new Set(initialDraft?.selectedMetricKeys ?? []),
  );
  const [selectedConstraintIDs, setSelectedConstraintIDs] = useState<Set<string>>(
    () =>
      new Set(
        initialDraft?.selectedConstraintKeys ??
          (initialDraft?.preview.scheduleConstraints ?? []).map(voiceLogScheduleConstraintKey),
      ),
  );
  const [scheduleSavedNote, setScheduleSavedNote] = useState<string>();
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(
    initialDraft?.selectedPlanId !== undefined
      ? initialDraft.selectedPlanId
      : initialDraft?.preview.planMatches?.[0]?.planId ?? null,
  );
  const [error, setError] = useState<unknown>();
  const [transcriptExpanded, setTranscriptExpanded] = useState(false);
  // "Did we get that right?" after every recording, like every other voice field.
  const transcriptionFeedback = useTranscriptionFeedback();
  const [clientRequestId, setClientRequestId] = useState(
    () => initialDraft?.preview.clientRequestId ?? randomUUID(),
  );
  const recordingKindRef = useRef<VoiceLogRecordingKind>("initial");
  const discardedDraftClientRequestIdRef = useRef<string | undefined>(undefined);
  // Bumped on discard so a preview still in flight is ignored when it lands.
  const runRef = useRef(0);
  const discardedRef = useRef(false);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // "Share more": the sessions this follow-up note talks about. Set from the logger, or after a save here.
  const [followUp, setFollowUp] = useState(initialFollowUp);
  // What the last save logged, for "Share more" (offered once, not after a follow-up).
  const [lastSaved, setLastSaved] = useState<VoiceLogFollowUp["logged"]>([]);
  // Learning plans ask "What did you cover?" and the coach reads the answer against the plan.
  const plans = usePlans();
  const learning = !!followUp?.logged.some((l) =>
    (plans.data ?? []).some((p) => !p.archivedAt && isLearningPlan(p) && p.activities.some((a) => a.id === l.activityId)),
  );
  const catchUpPlan = catchUp ? plans.data?.find((p) => p.id === catchUp.planId) : undefined;
  // After catching up: the coach's one line on where the week stands.
  const [standing, setStanding] = useState<string>();
  const [coverage, setCoverage] = useState<VoiceLogCoverage | "checking" | null>(null);
  // "Nice work!" after a voice note that logged something, fading into the Saved view, like a manual log.
  const [celebration, setCelebration] = useState<Celebration>();

  useEffect(() => {
    if (
      !initialDraft ||
      preview ||
      discardedDraftClientRequestIdRef.current ===
        initialDraft.preview.clientRequestId
    )
      return;
    setPreview(initialDraft.preview);
    setPhase("review");
  }, [initialDraft, preview]);

  useEffect(() => {
    setTranscriptExpanded(false);
  }, [preview?.clientRequestId, preview?.transcript]);

  useEffect(() => {
    if (phase !== "review" || !preview) return;
    const draft: VoiceLogDraft = {
      preview,
      selectedActivityKeys: [...selectedActivityIDs],
      selectedMetricKeys: [...selectedMetricIDs],
      selectedConstraintKeys: [...selectedConstraintIDs],
      selectedPlanId,
      savedAt: new Date().toISOString(),
    };
    void writePendingVoiceLog(draft)
      .then(() =>
        discardedRef.current
          ? clearPendingVoiceLog()
          : onPendingChange?.(draft),
      )
      .catch((nextError) => setError(nextError));
  }, [
    onPendingChange,
    phase,
    preview,
    selectedActivityIDs,
    selectedMetricIDs,
    selectedConstraintIDs,
    selectedPlanId,
  ]);

  const processRecording = useCallback(
    async (uri: string) => {
      const activeRecordingKind = recordingKindRef.current;
      const refinementContext =
        activeRecordingKind === "refinement" && preview
          ? {
              originalTranscript: preview.transcript,
              currentDraft: {
                ...preview,
                activities: preview.activities.filter((activity) =>
                  selectedActivityIDs.has(voiceLogActivityKey(activity)),
                ),
                metrics: preview.metrics.filter((metric) =>
                  selectedMetricIDs.has(voiceLogMetricKey(metric)),
                ),
                scheduleConstraints: (preview.scheduleConstraints ?? []).filter((constraint) =>
                  selectedConstraintIDs.has(voiceLogScheduleConstraintKey(constraint)),
                ),
              },
            }
          : undefined;
      if (discardedRef.current) return;
      const run = ++runRef.current;
      setPhase("processing");
      setError(undefined);
      try {
        const result = await previewVoiceLog(uri, {
          timezone,
          clientRequestId,
          refinementContext,
          followUpContext: followUp,
          focusActivityId: catchUp?.activityId,
        });
        if (run !== runRef.current) return;
        const enriched = enrichVoiceLogPreview(result, entries.data ?? []);
        setPreview(enriched);
        transcriptionFeedback.ask({
          text: result.transcript,
          language: result.transcriptLanguage,
          model: result.transcriptModel,
        });
        setSelectedActivityIDs(
          new Set(enriched.activities.map(voiceLogActivityKey)),
        );
        setSelectedMetricIDs(
          new Set(enriched.metrics.map(voiceLogMetricKey)),
        );
        setSelectedConstraintIDs(
          new Set((enriched.scheduleConstraints ?? []).map(voiceLogScheduleConstraintKey)),
        );
        setSelectedPlanId(enriched.planMatches?.[0]?.planId ?? null);
        setPhase("review");
      } catch (nextError) {
        if (run !== runRef.current) return;
        setError(nextError);
        setPhase(activeRecordingKind === "refinement" ? "review" : "ready");
      }
    },
    [
      clientRequestId,
      followUp,
      catchUp?.activityId,
      preview,
      entries.data,
      selectedActivityIDs,
      selectedMetricIDs,
      selectedConstraintIDs,
      timezone,
    ],
  );

  const handleRecordingError = useCallback(
    (nextError: unknown) => {
      setError(nextError);
      setPhase(
        recordingKindRef.current === "refinement" && preview
          ? "review"
          : "ready",
      );
    },
    [preview],
  );

  const handleRecordingReady = useCallback(
    (uri: string) => void processRecording(uri),
    [processRecording],
  );

  const recorder = useVoiceLogRecorder({
    onRecordingReady: handleRecordingReady,
    onError: handleRecordingError,
  });

  const busy =
    recorder.isWorking || phase === "processing" || phase === "committing";
  const isCommitting = phase === "committing";
  const strategist = user.data?.coachPersonality === "STRATEGIST";
  const coachName = strategist ? "Oli" : "Helly";
  const transcriptIsLong = !!preview && preview.transcript.length > 180;
  const noteRepeatsTranscript =
    !!preview && normalizedText(preview.note.text) === normalizedText(preview.transcript);
  const coachContextItems =
    preview?.unresolved.filter(isCoachContextItem) ?? [];
  const planMatch = preview?.planMatches?.[0];
  const personalCoachContextItems = coachContextItems.filter(
    (item) => !planMatch || normalizedText(item.text) !== normalizedText(planMatch.contextText),
  );
  const notIncludedItems =
    preview?.unresolved.filter((item) => !isCoachContextItem(item)) ?? [];

  // Swiping the sheet down (or ✕) while it listens or reads the note stops and throws the note away: ignoring it
  // made the sheet pop straight back up (owner, 1 Dec 2026). Only a save in flight keeps it open.
  function close() {
    if (phase === "committing") return;
    if (phase === "recording" || phase === "processing" || recorder.isWorking) {
      void discard();
      return;
    }
    onClose();
  }

  async function startRecording(kind: VoiceLogRecordingKind = recordingKindRef.current) {
    if (isOffline) return;
    // Voice notes are transcribed and read by AI providers, so ask first.
    if (!(await aiConsent.ask())) return;
    setError(undefined);
    recordingKindRef.current = kind;
    setPhase("recording");
    await recorder.start();
  }

  // Opened from the round mic or "Share more": start listening straight away, like the watch.
  // Opened from the coach's "Log it" card: save what they already said yes to.
  const startedOnOpen = useRef(false);
  useEffect(() => {
    if (startedOnOpen.current || isOffline) return;
    if (saveOnOpen && initialDraft) {
      startedOnOpen.current = true;
      void commit();
      return;
    }
    if (!initialFollowUp && !catchUp && !(autoStart && !initialDraft)) return;
    startedOnOpen.current = true;
    void startRecording("initial");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function shareMore() {
    setFollowUp({ logged: lastSaved });
    setLastSaved([]);
    setPreview(undefined);
    setSelectedActivityIDs(new Set());
    setSelectedMetricIDs(new Set());
    setSelectedPlanId(null);
    setClientRequestId(randomUUID());
    void startRecording("initial");
  }

  function toggleActivity(id: string) {
    setSelectedActivityIDs((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleMetric(id: string) {
    setSelectedMetricIDs((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleConstraint(id: string) {
    setSelectedConstraintIDs((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function startOver() {
    if (busy) return;
    const draftClientRequestId =
      preview?.clientRequestId ?? initialDraft?.preview.clientRequestId;
    if (draftClientRequestId) {
      discardedDraftClientRequestIdRef.current = draftClientRequestId;
    }
    setPreview(undefined);
    setError(undefined);
    setClientRequestId(randomUUID());
    recordingKindRef.current = "initial";
    setSelectedActivityIDs(new Set());
    setSelectedMetricIDs(new Set());
    setSelectedConstraintIDs(new Set());
    setScheduleSavedNote(undefined);
    setSelectedPlanId(null);
    setPhase("ready");
    try {
      await clearPendingVoiceLog();
      onPendingChange?.(null);
    } catch (nextError) {
      setError(nextError);
    }
  }

  // Throws the note away (recording, preview in flight or draft) and closes.
  async function discard() {
    if (phase === "committing") return;
    discardedRef.current = true;
    runRef.current += 1;
    if (phase === "recording") await recorder.cancel();
    try {
      await clearPendingVoiceLog();
    } catch {
      // Nothing else to clean up: previews are not stored server-side.
    }
    onPendingChange?.(null);
    onClose();
  }

  function createPlan(suggestion: NonNullable<VoiceLogPreview["planSuggestions"]>[number]) {
    close();
    router.push({
      pathname: "/create-plan",
      params: { voiceGoal: suggestion.text },
    });
  }

  function askCoach(suggestion: NonNullable<VoiceLogPreview["planSuggestions"]>[number]) {
    close();
    router.push({
      pathname: "/messages",
      params: {
        prompt: `I mentioned this longer-term intention in my voice note: “${suggestion.text}” Please help me decide whether it should become a plan, and ask me the next question before creating anything.`,
      },
    });
  }

  function makeChanges() {
    if (!preview || busy) return;
    void startRecording("refinement");
  }

  async function commit() {
    if (!preview || busy) return;
    setPhase("committing");
    setError(undefined);
    // Earlier logs, before this note's land in the cache: the plan stepper counts from them.
    const earlier = entries.data ?? [];
    try {
      const selectedPlanMatch = preview.planMatches?.find(
        (match) => match.planId === selectedPlanId,
      );
      const selectedConstraints = (preview.scheduleConstraints ?? []).filter((constraint) =>
        selectedConstraintIDs.has(voiceLogScheduleConstraintKey(constraint)),
      );
      await commitVoiceLog({
        clientRequestId,
        transcript: preview.transcript,
        timezone,
        activities: preview.activities
          .filter((activity) =>
            selectedActivityIDs.has(voiceLogActivityKey(activity)),
          )
          .map(({ confidence: _confidence, title: _title, emoji: _emoji, measure: _measure, ...activity }) => activity),
        metrics: preview.metrics
          .filter((metric) => selectedMetricIDs.has(voiceLogMetricKey(metric)))
          .map(({ confidence: _confidence, title: _title, emoji: _emoji, ...metric }) => metric),
        note: preview.note,
        scheduleConstraints: selectedConstraints.map(
          ({ confidence: _confidence, plans: _plans, impactCount: _impactCount, ...constraint }) => constraint,
        ),
        planContextPlanId: selectedPlanMatch?.planId ?? null,
        planContextActivityId: selectedPlanMatch?.activityId ?? null,
        planContextText: selectedPlanMatch?.contextText ?? null,
      });
      if (selectedConstraints.length) {
        const first = selectedConstraints[0];
        const when = scheduleConstraintDateLabel(first.fromDate, first.toDate);
        setScheduleSavedNote(
          selectedConstraints.length === 1
            ? `Got it — I blocked ${when} (${first.label}) and rebalanced your week.`
            : `Got it — I updated ${selectedConstraints.length} unavailable stretches and rebalanced your week.`,
        );
      } else {
        setScheduleSavedNote(undefined);
      }
      // Refresh everything in the background: waiting for it held "Saving…" ~5 s after a 50 ms save (23 Nov 2026).
      void client.invalidateQueries();
      await clearPendingVoiceLog();
      onPendingChange?.(null);
      setLastSaved(
        followUp
          ? []
          : preview.activities
              .filter((activity) => selectedActivityIDs.has(voiceLogActivityKey(activity)))
              .map(({ activityId, date, quantity }) => ({ activityId, date, quantity })),
      );
      setPhase("committed");
      const logged = followUp
        ? []
        : preview.activities.filter((activity) => selectedActivityIDs.has(voiceLogActivityKey(activity)) && !activity.detailsOnly);
      if (logged.length) {
        const value = voiceCelebration(logged, plans.data ?? [], earlier);
        setCelebration(value);
        if (value.milestone && value.plan) void markMilestoneCelebrated(value.plan.id, value.milestone);
      }
      if (catchUp && catchUpPlan) {
        const saved = logged.map(({ activityId, date }) => ({ activityId, date }));
        void markCaughtUp(catchUp.planId, catchUp.planIds)
          .then(() => client.invalidateQueries({ queryKey: ["follow-through"] }))
          .catch(() => {});
        setStanding(weekStanding(catchUpPlan, earlier, saved));
        // A learning plan: the coach reads what they covered, and suggests a change only when it's needed.
        if (saved.length && isLearningPlan(catchUpPlan)) {
          setCoverage("checking");
          checkCoverage({ logged: saved, said: preview.transcript })
            .then(setCoverage)
            .catch(() => setCoverage(null));
        }
      }
      if (followUp && learning) {
        setCoverage("checking");
        checkCoverage({ logged: followUp.logged.map(({ activityId, date }) => ({ activityId, date })), said: preview.transcript })
          .then(setCoverage)
          .catch(() => setCoverage(null));
      }
    } catch (nextError) {
      setError(nextError);
      setPhase("review");
    }
  }

  const openSuggestion = (suggestion: NonNullable<VoiceLogCoverage["suggestion"]>) => {
    onClose();
    router.push({ pathname: "/chat/[id]", params: { id: suggestion.chatId, messageId: suggestion.messageId, type: "COACH" } });
  };
  const suggestion = coverage && coverage !== "checking" ? coverage.suggestion : null;

  const title =
    catchUp && (phase === "ready" || phase === "recording")
      ? "What did you do?"
      : followUp && (phase === "ready" || phase === "recording")
      ? learning ? "What did you cover?" : "How was it?"
      : phase === "review"
      ? "Review voice note"
      : phase === "processing"
        ? "Understanding…"
        : phase === "committing"
          ? "Saving…"
          : phase === "committed"
            ? "Saved"
            : phase === "recording"
              ? recorder.isWorking ? "Finishing…" : `${coachName} is listening…`
              : `Talk to ${coachName}`;

  return (
    <LoggingDrawer
      // Inside the sheet's modal, on top until it fades into "Saved": iOS won't open a second modal over it.
      overlay={celebration && <CelebrationOverlay embedded celebration={celebration} onDone={() => setCelebration(undefined)} />}
      title={title}
      titleAlign={phase === "review" ? "left" : "center"}
      testID="voice-log-drawer"
      dismissLabel="Close voice note"
      onClose={close}
    >
      {phase === "ready" && isOffline && (
        <View testID="voice-log-offline" style={{ alignItems: "center", gap: 14, paddingVertical: 12 }}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: c.soft,
            }}
          >
            <CloudOff size={26} color={c.muted} strokeWidth={1.8} />
          </View>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: "700", textAlign: "center" }}>
            Voice notes need a connection
          </Text>
          <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20, textAlign: "center" }}>
            Tap any activity card to log offline — it saves on this phone and syncs automatically.
          </Text>
          <View style={{ alignSelf: "stretch", gap: 8, marginTop: 4 }}>
            <Button onPress={onClose}>Log manually instead</Button>
            <Button secondary busy={checking} onPress={() => void checkNow()}>
              Try again
            </Button>
          </View>
        </View>
      )}

      {phase === "ready" && !isOffline && (
        <View testID="voice-log-ready" style={{ alignItems: "center", gap: 14, paddingVertical: 8 }}>
          <RoundButton
            label="Start recording"
            color={c.accent}
            onPress={() => void startRecording()}
          >
            <Mic size={34} color="white" strokeWidth={2.2} />
          </RoundButton>
          <Text style={{ color: c.muted, fontSize: 14 }}>Tell {coachName} what you did or what’s changing</Text>
          <Status error={error} />
        </View>
      )}

      {phase === "recording" && (
        <View testID="voice-log-recording" style={{ alignItems: "center", gap: 18, paddingVertical: 8 }}>
          {followUp && !recorder.isWorking ? (
            <FollowUpGuide learning={learning} />
          ) : catchUp ? (
            <View testID="voice-log-catch-up" style={{ alignSelf: "stretch" }}>
              <CoachNote strategist={strategist} mood="smiling" size="small">
                <Text style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>Say what you did, and which days.</Text>
              </CoachNote>
            </View>
          ) : (
            <Image
              testID="voice-log-coach"
              accessibilityLabel={`${coachName}, your coach`}
              source={coachAvatar(strategist)}
              style={{ width: 64, height: 64 }}
              resizeMode="contain"
            />
          )}
          <Text
            accessibilityLabel="Voice note duration"
            style={{
              color: c.text,
              fontSize: 30,
              fontFamily: "Inter-Bold",
              fontVariant: ["tabular-nums"],
            }}
          >
            {durationLabel(recorder.durationMillis)}
          </Text>
          <RoundButton
            label="Stop recording"
            color="#ef4444"
            disabled={recorder.isWorking}
            onPress={() => void recorder.stop()}
          >
            {recorder.isWorking ? (
              <ActivityIndicator color="white" />
            ) : (
              <Square size={26} color="white" fill="white" />
            )}
          </RoundButton>
          <TextAction icon={Trash2} label="Discard" onPress={() => void discard()} />
          <Status error={error} />
        </View>
      )}

      {phase === "processing" && (
        <View testID="voice-log-processing" style={{ alignItems: "center", gap: 14, paddingVertical: 24 }}>
          <ActivityIndicator color={c.accent} accessibilityLabel="Transcribing your note" />
          <TextAction icon={Trash2} label="Discard" onPress={() => void discard()} />
        </View>
      )}

      {phase === "review" && preview && (
        <View testID="voice-log-review" style={{ gap: 20 }}>
          <View testID="voice-log-heard" style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 14,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: c.soft,
                  borderWidth: 1,
                  borderColor: c.inputBorder,
                }}
              >
                <Image
                  accessibilityLabel={`${coachName}, your coach`}
                  source={coachAvatar(strategist)}
                  style={{ width: 34, height: 34 }}
                  resizeMode="contain"
                />
              </View>
              <Text style={{ flex: 1, color: c.text, fontSize: 16, fontWeight: "700" }}>
                What I heard
              </Text>
            </View>
            <View
              style={{
                paddingHorizontal: 16,
                paddingVertical: 15,
                borderRadius: 18,
                borderTopLeftRadius: 6,
                backgroundColor: c.soft,
                borderWidth: 1,
                borderColor: c.inputBorder,
              }}
            >
              <View style={{ position: "relative" }}>
                <Text
                  numberOfLines={
                    transcriptExpanded || !transcriptIsLong ? undefined : 2
                  }
                  style={{ color: c.text, lineHeight: 23, fontSize: 16 }}
                >
                  “{preview.transcript}”
                </Text>
                {!transcriptExpanded && transcriptIsLong && (
                  <View
                    pointerEvents="none"
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      height: 28,
                    }}
                  >
                    <Svg width="100%" height="100%">
                      <Defs>
                        <LinearGradient
                          id="voice-log-transcript-fade"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <Stop offset="0" stopColor={c.soft} stopOpacity={0} />
                          <Stop offset="0.6" stopColor={c.soft} stopOpacity={0.8} />
                          <Stop offset="1" stopColor={c.soft} stopOpacity={1} />
                        </LinearGradient>
                      </Defs>
                      <Rect
                        width="100%"
                        height="100%"
                        fill="url(#voice-log-transcript-fade)"
                      />
                    </Svg>
                  </View>
                )}
              </View>
              {transcriptIsLong && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    transcriptExpanded ? "Show less" : "Show more"
                  }
                  onPress={() => setTranscriptExpanded((value) => !value)}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    alignSelf: "flex-start",
                    gap: 4,
                    paddingTop: 8,
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <Text style={{ color: c.muted, fontSize: 12, fontWeight: "600" }}>
                    {transcriptExpanded ? "Show less" : "Show more"}
                  </Text>
                  {transcriptExpanded ? (
                    <ChevronUp size={14} color={c.muted} />
                  ) : (
                    <ChevronDown size={14} color={c.muted} />
                  )}
                </Pressable>
              )}
            </View>
            {transcriptionFeedback.banner}
          </View>

          {hasExtractedItems(preview) && (
          <View testID="voice-log-extracted" style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Sparkles size={17} color={c.accent} strokeWidth={1.8} />
              <Text style={{ color: c.text, fontSize: 16, fontWeight: "700" }}>
                What I extracted
              </Text>
            </View>
            <View style={{ gap: 12 }}>
              {!!preview.activities.length && (
                <SelectionGroup>
                  {preview.activities.map((activity, index) => {
                    const id = voiceLogActivityKey(activity);
                    const selected = selectedActivityIDs.has(id);
                    const note = [
                      activity.description,
                      activity.privateNotes,
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <ExtractedItemRow
                        key={id}
                        emoji={activity.emoji}
                        title={activity.title}
                        pills={activityPills(activity)}
                        note={note || undefined}
                        label={`${selected ? "Remove" : "Include"} ${activity.title}`}
                        selected={selected}
                        first={index === 0}
                        onPress={() => toggleActivity(id)}
                      />
                    );
                  })}
                </SelectionGroup>
              )}

              {!!preview.metrics.length && (
                <SelectionGroup>
                  {preview.metrics.map((metric, index) => {
                    const id = voiceLogMetricKey(metric);
                    const selected = selectedMetricIDs.has(id);
                    return (
                      <ExtractedItemRow
                        key={id}
                        emoji={metric.emoji}
                        title={metric.title}
                        pills={metricPills(metric)}
                        note={metric.description}
                        label={`${selected ? "Remove" : "Include"} ${metric.title}`}
                        selected={selected}
                        first={index === 0}
                        onPress={() => toggleMetric(id)}
                      />
                    );
                  })}
                </SelectionGroup>
              )}

              {!!preview.scheduleConstraints?.length && (
                <View testID="voice-log-schedule-constraints" style={{ gap: 8 }}>
                  <Text style={{ color: c.muted, fontSize: 13, fontWeight: "600" }}>
                    Schedule adjustment
                  </Text>
                  <SelectionGroup>
                    {preview.scheduleConstraints.map((constraint, index) => {
                      const id = voiceLogScheduleConstraintKey(constraint);
                      const selected = selectedConstraintIDs.has(id);
                      return (
                        <ExtractedItemRow
                          key={id}
                          emoji={scheduleConstraintEmoji(constraint.label)}
                          title={`Unavailable · ${constraint.label}`}
                          pills={scheduleConstraintPills(constraint)}
                          note="Week rebalances around this day"
                          label={`${selected ? "Remove" : "Include"} ${constraint.label}`}
                          selected={selected}
                          first={index === 0}
                          onPress={() => toggleConstraint(id)}
                        />
                      );
                    })}
                  </SelectionGroup>
                </View>
              )}

              {!!preview.alreadyLogged?.length && (
                <View style={{ gap: 8 }} testID="voice-log-already-logged">
                  <Text style={{ color: c.muted, fontSize: 13, fontWeight: "600" }}>
                    Already logged
                  </Text>
                  <SelectionGroup>
                    {preview.alreadyLogged.map((activity, index) => (
                      <ExtractedItemRow
                        key={`${voiceLogActivityKey(activity)}-existing`}
                        emoji={activity.emoji}
                        title={activity.title}
                        pills={[
                          {
                            kind: "neutral",
                            label: `${activity.existingQuantity} ${activity.measure} saved`,
                          },
                          {
                            kind: "date",
                            label: shortDateLabel(activity.date, activity.time),
                          },
                        ]}
                        label={`${activity.title} already logged`}
                        selected
                        disabled
                        first={index === 0}
                        onPress={() => {}}
                      />
                    ))}
                  </SelectionGroup>
                </View>
              )}
            </View>
          </View>
          )}

          {!!preview.planSuggestions?.length && (
            <View
              testID="voice-log-plan-suggestion"
              style={{
                gap: 10,
                padding: 16,
                borderRadius: 18,
                backgroundColor: c.accent + "12",
                borderWidth: 1,
                borderColor: c.accent + "45",
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Lightbulb size={18} color={c.accent} />
                <Text style={{ color: c.text, fontSize: 15, fontWeight: "700" }}>
                  Turn into a plan?
                </Text>
              </View>
              {preview.planSuggestions.slice(0, 1).map((suggestion) => (
                <View key={`${suggestion.activityId}-${suggestion.text}`} style={{ gap: 10 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    {!!suggestion.emoji && (
                      <Text style={{ fontSize: 24 }}>{suggestion.emoji}</Text>
                    )}
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={{ color: c.text, fontSize: 15, fontWeight: "600" }}>
                        {suggestion.activityTitle}
                      </Text>
                      {!!(suggestion.frequencyPerWeek || suggestion.durationWeeks) && (
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                          {!!suggestion.frequencyPerWeek && (
                            <ReviewPill
                              pill={{
                                kind: "accent",
                                label: `${suggestion.frequencyPerWeek}× / week`,
                              }}
                            />
                          )}
                          {!!suggestion.durationWeeks && (
                            <ReviewPill
                              pill={{
                                kind: "date",
                                label:
                                  suggestion.durationWeeks % 4 === 0
                                    ? `${suggestion.durationWeeks / 4} months`
                                    : `${suggestion.durationWeeks} weeks`,
                              }}
                            />
                          )}
                        </View>
                      )}
                    </View>
                  </View>
                  <Text numberOfLines={2} style={{ color: c.muted, fontSize: 13, lineHeight: 19 }}>
                    “{suggestion.text}”
                  </Text>
                  <Button secondary onPress={() => createPlan(suggestion)}>
                    Start a plan conversation
                  </Button>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ask coach instead"
                    onPress={() => askCoach(suggestion)}
                    style={({ pressed }) => ({
                      minHeight: 38,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 4,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Text style={{ color: c.muted, fontSize: 13 }}>
                      Ask coach instead
                    </Text>
                    <ChevronRight size={15} color={c.muted} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          {!isLogSummaryNote(preview.note) &&
            (noteRepeatsTranscript ? (
              <View
                testID="voice-log-private-note"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  borderRadius: 14,
                  backgroundColor: c.soft,
                }}
              >
                <LockKeyhole size={16} color={c.muted} strokeWidth={1.9} />
                <Text style={{ flex: 1, color: c.muted, fontSize: 13, fontWeight: "500" }}>
                  Private note · saved for {coachName}
                </Text>
              </View>
            ) : (
              <View testID="voice-log-private-note" style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <LockKeyhole size={16} color={c.muted} strokeWidth={1.8} />
                  <Text style={{ color: c.text, fontSize: 15, fontWeight: "700" }}>
                    Private note
                  </Text>
                </View>
                <View
                  style={{
                    gap: 6,
                    padding: 14,
                    borderRadius: 16,
                    backgroundColor: c.soft,
                  }}
                >
                  {preview.note.title !== "Voice note" && (
                    <Text style={{ color: c.text, fontSize: 14, fontWeight: "600" }}>
                      {preview.note.title}
                    </Text>
                  )}
                  <Text numberOfLines={3} style={{ color: c.muted, fontSize: 14, lineHeight: 20 }}>
                    {preview.note.text}
                  </Text>
                </View>
              </View>
            ))}

          {!!planMatch && (
            <View testID="voice-log-plan-context" style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Compass size={16} color={c.accent} />
                <Text style={{ color: c.text, fontSize: 14, fontWeight: "700" }}>
                  Coach context
                </Text>
              </View>
              <View
                style={{
                  borderRadius: 16,
                  backgroundColor: c.accent + "0d",
                  borderWidth: 1,
                  borderColor: c.accent + "38",
                  overflow: "hidden",
                }}
              >
                <ReviewRow
                  emoji={planMatch.planEmoji || "🧭"}
                  title={planMatch.planGoal}
                  detail={`Save with ${planMatch.activityTitle}`}
                  label={`Save coach context to ${planMatch.planGoal}`}
                  selected={selectedPlanId === planMatch.planId}
                  onPress={() => setSelectedPlanId(planMatch.planId)}
                />
                <ReviewRow
                  icon={LockKeyhole}
                  title="Keep as a personal note"
                  label="Keep coach context as a personal note"
                  selected={selectedPlanId === null}
                  onPress={() => setSelectedPlanId(null)}
                />
              </View>
              <Text numberOfLines={2} style={{ color: c.muted, fontSize: 13, lineHeight: 19 }}>
                “{planMatch.contextText}”
              </Text>
            </View>
          )}

          {!!personalCoachContextItems.length && (
            <View testID="voice-log-coach-context" style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Compass size={16} color={c.accent} />
                <Text style={{ color: c.text, fontSize: 14, fontWeight: "700" }}>
                  Coach context
                </Text>
              </View>
              <View
                style={{
                  gap: 8,
                  padding: 14,
                  borderRadius: 16,
                  backgroundColor: c.accent + "0d",
                  borderWidth: 1,
                  borderColor: c.accent + "38",
                }}
              >
                {personalCoachContextItems.map((item) => (
                  <Text
                    key={`${item.text}-${item.reason}`}
                    numberOfLines={2}
                    style={{ color: c.text, fontSize: 14, lineHeight: 20 }}
                  >
                    “{item.text}”
                  </Text>
                ))}
              </View>
            </View>
          )}

          {!!notIncludedItems.length && (
            <View testID="voice-log-not-included" style={{ gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <AlertCircle size={15} color={c.muted} />
                <Text style={{ color: c.muted, fontSize: 13, fontWeight: "600" }}>
                  Not included
                </Text>
                <View
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: 999,
                    backgroundColor: c.soft,
                  }}
                >
                  <Text style={{ color: c.muted, fontSize: 11, fontWeight: "600" }}>
                    {notIncludedItems.length}
                  </Text>
                </View>
              </View>
              <SelectionGroup>
                {notIncludedItems.map((item, index) => (
                  <UnresolvedItemRow
                    key={`${item.text}-${item.reason}`}
                    summary={summarizeUnresolvedItem(item, activities.data ?? [])}
                    first={index === 0}
                  />
                ))}
              </SelectionGroup>
            </View>
          )}

          <OfflineBanner message="Offline · reconnect to save or change this voice note" />
          <Status error={error} />
          <View style={{ gap: 8 }}>
            <Button busy={isCommitting} disabled={isOffline} onPress={() => void commit()}>
              Save voice note
            </Button>
            <Button secondary disabled={busy || isOffline} onPress={makeChanges}>
              Make changes
            </Button>
            <View
              style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}
            >
              <TextAction
                icon={RotateCcw}
                label="Start over"
                disabled={busy}
                onPress={() => void startOver()}
              />
              <TextAction
                icon={Trash2}
                label="Discard"
                disabled={isCommitting}
                onPress={() => void discard()}
              />
            </View>
          </View>
        </View>
      )}

      {phase === "committing" && (
        <View testID="voice-log-committing" style={{ alignItems: "center", gap: 14, paddingVertical: 24 }}>
          <ActivityIndicator color={c.accent} accessibilityLabel="Saving your voice note" />
        </View>
      )}

      {phase === "committed" && suggestion && (
        <View testID="voice-log-committed" style={{ alignItems: "center", gap: 14, paddingVertical: 16 }}>
          <CheckCircle2 size={56} color="#10b981" strokeWidth={1.8} accessibilityLabel="Voice note saved" />
          {coverage !== "checking" && coverage && (
            <View testID="voice-log-coverage" style={{ alignSelf: "stretch", gap: 14 }}>
              <CoachNote strategist={user.data?.coachPersonality === "STRATEGIST"} mood={coverage.pace === "BEHIND" ? "sad" : "smiling"}>
                <Text style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>{suggestion.message}</Text>
              </CoachNote>
              <Button onPress={() => openSuggestion(suggestion)} testID="voice-log-coverage-review">
                Review change
              </Button>
            </View>
          )}
          <TextAction icon={CheckCircle2} label="Not now" onPress={onClose} />
        </View>
      )}
      {phase === "committed" && !suggestion && (
        <SavedActions
          testID="voice-log-committed"
          onShareMore={lastSaved.length && !catchUp ? shareMore : undefined}
          onDone={onClose}
        >
          {!!scheduleSavedNote && (
            <View testID="voice-log-schedule-saved" style={{ alignSelf: "stretch" }}>
              <CoachNote strategist={strategist} mood="smiling" size="small">
                <Text style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>{scheduleSavedNote}</Text>
              </CoachNote>
            </View>
          )}
          {!!standing && (
            <View testID="voice-log-standing" style={{ alignSelf: "stretch" }}>
              <CoachNote strategist={strategist} mood="smiling" size="small">
                <Text style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>{standing}</Text>
              </CoachNote>
            </View>
          )}
          {coverage === "checking" && (
            <ActivityIndicator testID="voice-log-coverage-checking" color={c.muted} accessibilityLabel="Your coach is reading your note" />
          )}
        </SavedActions>
      )}
      {aiConsent.sheet}
    </LoggingDrawer>
  );
}
