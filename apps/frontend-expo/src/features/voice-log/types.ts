import type { ReactNode } from "react";

export interface VoiceLogActivity {
  activityId: string;
  title: string;
  emoji: string;
  measure: string;
  quantity: number;
  date: string;
  time?: string | null;
  description?: string | null;
  privateNotes?: string | null;
  difficulty?: string | null;
  /** Set when the amount is an estimate from another unit: what was said ("30 minutes"). */
  estimatedFrom?: string | null;
  confidence: number;
  /** "Share more": the session is already saved; this only adds what it was about and how it felt. */
  detailsOnly?: boolean;
}

/** "Share more" after a log: the sessions just saved, so the follow-up note adds to them instead of logging again. */
export interface VoiceLogFollowUp {
  logged: { activityId: string; date: string; quantity: number }[];
}

export interface VoiceLogCoverageRequest {
  logged: { activityId: string; date: string }[];
  said: string;
}

/** The coach's read of a "What did you cover?" note. */
export interface VoiceLogCoverage {
  pace: "ON_TRACK" | "AHEAD" | "BEHIND" | "UNCLEAR";
  covered: string;
  suggestion: { message: string; chatId: string; messageId: string } | null;
}

export interface VoiceLogMetric {
  metricId: string;
  title: string;
  emoji: string;
  rating: number;
  date: string;
  description?: string | null;
  confidence: number;
}

export interface VoiceLogNote {
  title: string;
  text: string;
  date: string;
  confidence: number;
}

export interface VoiceLogUnresolved {
  text: string;
  reason: string;
}

export interface VoiceLogScheduleConstraint {
  fromDate: string;
  toDate: string;
  label: string;
  scope: "all_plans" | "plans";
  planIds: string[];
  confidence: number;
  evidence: string;
  plans?: { id: string; goal: string; emoji: string | null }[];
  impactCount?: number;
}

export interface VoiceLogPlanMatch {
  planId: string;
  planGoal: string;
  planEmoji?: string | null;
  activityId: string;
  activityTitle: string;
  contextText: string;
  confidence: number;
}

export interface VoiceLogAlreadyLogged extends VoiceLogActivity {
  existingQuantity: number;
  existingEntryId?: string;
}

export interface VoiceLogPlanSuggestion {
  activityId?: string | null;
  activityTitle: string;
  emoji?: string | null;
  text: string;
  frequencyPerWeek?: number | null;
  durationWeeks?: number | null;
}

export interface VoiceLogPreview {
  clientRequestId: string;
  transcript: string;
  transcriptModel?: string;
  transcriptLanguage?: string;
  activities: VoiceLogActivity[];
  metrics: VoiceLogMetric[];
  note: VoiceLogNote;
  unresolved: VoiceLogUnresolved[];
  scheduleConstraints?: VoiceLogScheduleConstraint[];
  planMatches: VoiceLogPlanMatch[];
  alreadyLogged?: VoiceLogAlreadyLogged[];
  planSuggestions?: VoiceLogPlanSuggestion[];
}

export interface VoiceLogDraft {
  preview: VoiceLogPreview;
  selectedActivityKeys: string[];
  selectedMetricKeys: string[];
  selectedConstraintKeys?: string[];
  selectedPlanId?: string | null;
  savedAt: string;
}

export function voiceLogActivityKey(activity: VoiceLogActivity) {
  return `${activity.activityId}-${activity.date}-${activity.time ?? "day"}`;
}

export function voiceLogMetricKey(metric: VoiceLogMetric) {
  return `${metric.metricId}-${metric.date}`;
}

export function voiceLogScheduleConstraintKey(constraint: VoiceLogScheduleConstraint) {
  return `${constraint.fromDate}-${constraint.toDate}-${constraint.scope}-${constraint.planIds.join(",")}`;
}

export interface VoiceLogRefinementContext {
  originalTranscript: string;
  currentDraft: VoiceLogPreview;
}

export interface PreviewVoiceLogOptions {
  timezone: string;
  clientRequestId: string;
  refinementContext?: VoiceLogRefinementContext;
  followUpContext?: VoiceLogFollowUp;
  /** The log screen's mic: read the note as this activity's log only. */
  focusActivityId?: string;
}

export interface VoiceLogCommitActivity {
  activityId: string;
  quantity: number;
  date: string;
  time?: string | null;
  description?: string | null;
  privateNotes?: string | null;
  difficulty?: string | null;
  detailsOnly?: boolean;
}

export interface VoiceLogCommitMetric {
  metricId: string;
  rating: number;
  date: string;
  description?: string | null;
}

export interface VoiceLogCommitScheduleConstraint {
  fromDate: string;
  toDate: string;
  label: string;
  scope: "all_plans" | "plans";
  planIds: string[];
  evidence: string;
}

export interface VoiceLogCommitRequest {
  clientRequestId: string;
  transcript: string;
  timezone: string;
  activities: VoiceLogCommitActivity[];
  metrics: VoiceLogCommitMetric[];
  note: VoiceLogNote;
  scheduleConstraints?: VoiceLogCommitScheduleConstraint[];
  planContextPlanId?: string | null;
  planContextActivityId?: string | null;
  planContextText?: string | null;
}

export interface VoiceLogCommitResponse {
  success: boolean;
  duplicate: boolean;
  activityEntryIds: string[];
  metricEntryIds: string[];
  noteId: string;
  unavailableDaysAdded?: number;
  coachReprocessing?: boolean;
}

export type VoiceLogRecordingKind = "initial" | "refinement";
export type VoiceLogPhase =
  | "ready"
  | "recording"
  | "processing"
  | "committing"
  | "review"
  | "committed";

/** "Yes, log it" on a gone-quiet alert: they did it but didn't log it. */
export interface VoiceLogCatchUp {
  planId: string;
  /** Optional bundled plan ids answered together when catching up from a bundled quiet alert. */
  planIds?: string[];
  /** The plan's one activity, when it has one: everything said is read as that activity. */
  activityId?: string;
}

export interface VoiceLogDrawerProps {
  onClose: () => void;
  initialDraft?: VoiceLogDraft | null;
  onPendingChange?: (draft: VoiceLogDraft | null) => void;
  /** Opens straight into "Share more" for these just-saved sessions. */
  followUp?: VoiceLogFollowUp;
  /** Start listening as soon as it opens (the round mic), unless a note is waiting for review. */
  autoStart?: boolean;
  /** Catching up on a quiet plan: the coach asks what they did, and says where the week stands after. */
  catchUp?: VoiceLogCatchUp;
  /** Save initialDraft as soon as it opens: they already said yes on the coach's "Log it" card. */
  saveOnOpen?: boolean;
}

export interface VoiceMicButtonProps {
  /** A note is waiting for review: the mic opens it instead of recording. */
  pending: boolean;
  onPress: () => void;
}

export interface VoiceLogSelectionGroupProps {
  children: ReactNode;
}

export interface VoiceLogRecorderOptions {
  onRecordingReady: (uri: string) => void;
  onError: (error: unknown) => void;
}

export interface VoiceLogRoundButtonProps {
  label: string;
  color: string;
  disabled?: boolean;
  onPress: () => void;
  children: ReactNode;
}

export type VoiceLogReviewPillKind =
  | "accent"
  | "neutral"
  | "duration"
  | "unclear"
  | "date"
  | "match"
  | "detail";

export interface VoiceLogReviewPill {
  kind: VoiceLogReviewPillKind;
  label: string;
}

export interface UnresolvedSummary {
  emoji?: string;
  title: string;
  when?: string;
  reasons: VoiceLogReviewPill[];
  quote: string;
  detail: string;
}

export interface VoiceLogActivitySummarySource {
  title: string;
  emoji?: string | null;
  measure?: string | null;
}

export interface ReviewPillProps {
  pill: VoiceLogReviewPill;
}

export interface ExtractedItemRowProps {
  emoji: string;
  title: string;
  pills: VoiceLogReviewPill[];
  note?: string | null;
  label: string;
  selected: boolean;
  disabled?: boolean;
  first?: boolean;
  onPress: () => void;
}

export interface UnresolvedItemRowProps {
  summary: UnresolvedSummary;
  first?: boolean;
}
