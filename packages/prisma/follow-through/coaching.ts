/** Stored alongside a plan's existing follow-through agreement. Absent means legacy behavior. */
export interface PlanCoaching {
  role: "tracking" | "consistency" | "training";
  followUps: boolean;
  dataAccess: { workouts: boolean; sleep: boolean };
}
/** A plan change the coach prepared but holds back until the person is in the conversation. */
export interface HeldPlanProposal {
  planId: string;
  planGoal: string;
  planEmoji: string | null;
  description: string;
  patch: unknown;
}
/** What a proactive opener is about. Shared progressively once the person replies; never posted as-is. */
export interface CoachAgenda {
  briefing: string;
  proposals: HeldPlanProposal[];
}
export interface CoachRequest {
  id: string;
  planIds: string[];
  kind: "setup" | "review" | "difficulty" | "session" | "lapse" | "nudge" | "conversation";
  messageId?: string;
  chatId?: string;
  /** What the coach said (the message's text), so a card can show it without opening the chat. */
  text?: string;
  createdAt: string;
  requiresReply: boolean;
  reminderAt?: string;
  resolvedAt?: string;
  closedAt?: string;
  entryId?: string;
  sessionId?: string;
  agenda?: CoachAgenda;
}
export interface CoachInactivityNotice {
  id: string;
  planId: string;
  planGoal: string;
  planEmoji: string | null;
  action: "paused" | "archived";
  reason: string;
  createdAt: string;
  dismissedAt?: string;
}

/** A user-declared unavailable stretch (e.g. flying, travelling, sick) that removes those days from scheduling. */
export interface UnavailableDayBlock {
  id: string;
  /** First unavailable local day, inclusive (yyyy-MM-dd). */
  from: string;
  /** Last unavailable local day, inclusive (yyyy-MM-dd). */
  until: string;
  /** Short 1–3 word label shown on the calendar and detail card (e.g. "Flying", "Sick"). */
  label: string;
  /** "all" blocks every plan on these days; a plan ID list blocks only those plans. */
  planIds: "all" | string[];
  source: "voice" | "coach" | "manual";
  createdAt: string;
}

/** Transient indicator while the coach re-evaluates plans after new schedule context arrives. */
export interface CoachReprocessingState {
  id: string;
  startedAt: string;
  /** Short coach-framed reason shown in the subtle loading banner (e.g. "Flying · Sat"). */
  reason: string;
  planIds: string[];
}

export interface CoachMonitoringState {
  requests: CoachRequest[];
  reviewed: Record<string, string>;
  consideredEntries: Record<string, string>;
  pausedPlanIds: string[];
  /**
   * Talking to the coach can quiet a plan: no alert and no nudge until `until` (yyyy-MM-dd, inclusive).
   * "away" when the person said when they're back, "not_sure" when the coach should ask again then,
   * "committed" when they named the day of their next session, "answered" for the rest of the plan week
   * (to Saturday) once they talked it through.
   * The streak and the weeks still count; quiet only silences the coach.
   */
  quiet?: Record<string, PlanQuiet>;
  /**
   * One push per plan, skipped once they log: "Get back on it tomorrow" answers to a nudge (no kind),
   * the check-in on a day named in Talk to coach ("commitment"), or the morning after a trip ("return").
   */
  reminders?: CoachReminder[];
  /** Consistency plans that went quiet: the coach owes one "why you started / archive?" message. */
  lapsePlanIds?: string[];
  setupPlanIds?: string[];
  /** Last weekStartKey (yyyy-MM-dd) for which an at-risk push was sent per plan. */
  atRiskNotified?: Record<string, string>;
  /** Last weekStartKey (yyyy-MM-dd) evaluated for zero-activity escalation per plan. */
  inactivityChecked?: Record<string, string>;
  /** Last weekStartKey (yyyy-MM-dd) where a week-1 pause-ask push was sent per plan. */
  pauseAsked?: Record<string, string>;
  /** Coach-initiated auto-pause and auto-archive notices shown in the Coach tab until dismissed. */
  inactivityNotices?: CoachInactivityNotice[];
  outreachPaused?: boolean;
  lastOutreachAt?: string;
  lastExtraAt?: string;
  viewingUntil?: string;
  lease?: { id: string; until: string };
  /** Paid generations per decision id, counted at claim, so a dropped or failed result is never paid for over and over. */
  attempts?: Record<string, { count: number; at: string }>;
  /** Present briefly while the coach re-evaluates plans after a new schedule constraint. */
  reprocessing?: CoachReprocessingState | null;
}

export interface PlanQuiet {
  until: string;
  /** "paused": they accepted the coach's offer to pause the plan until that day (healing, injury). */
  why: "away" | "paused" | "not_sure" | "committed" | "answered";
  at: string;
}

export type PauseVisibility = "PRIVATE" | "PUBLIC";

/** One entry of a plan's pauseHistory. A pause the coach offered has an end: through `until`, back at `resumeAt`. */
export interface PlanPause {
  pausedAt: string;
  resumedAt: string | null;
  reason?: string | null;
  /** The last paused day (inclusive, local). */
  until?: string;
  /** When the hourly job picks the plan up again: the start of the day after `until`. */
  resumeAt?: string;
  /** PRIVATE pauses stay visible only to the plan owner; PUBLIC (and legacy entries) show on public profiles. */
  visibility?: PauseVisibility;
  /** Short, clean note (e.g. "Sick", "Recovering") shown publicly when visibility is PUBLIC, or privately to the owner. */
  note?: string | null;
}

/** Stored on a silent nudge message; the app shows two buttons until one is used. */
export interface CoachNudge {
  planId: string;
  outcome?: "remind" | "archive";
  remindAt?: string;
}

export interface CoachReminder {
  planId: string;
  dueAt: string;
  sentAt?: string;
  kind?: "commitment" | "return";
  /** When it was booked: a log after this means the session happened. */
  bookedAt?: string;
}
