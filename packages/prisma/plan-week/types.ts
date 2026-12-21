export type PlanWeekOutlineType = "SPECIFIC" | "TIMES_PER_WEEK" | string;

export type PlanWeekActivity = {
  id: string;
  title: string;
  emoji?: string | null;
  measure?: string | null;
};

export type PlanWeekSession = {
  id?: string;
  date: Date | string;
  activityId: string;
  quantity?: number | null;
  descriptiveGuide?: string | null;
  imageUrls?: string[] | null;
};

export type PlanWeekPlan = {
  id: string;
  goal: string;
  emoji?: string | null;
  outlineType?: PlanWeekOutlineType | null;
  timesPerWeek?: number | null;
  createdAt?: Date | string | null;
  finishingDate?: Date | string | null;
  currentWeekState?: string | null;
  activities?: PlanWeekActivity[];
  sessions?: PlanWeekSession[];
  /** A paused plan plans nothing while paused: through its last pause's `until`, or for good without one. */
  isPaused?: boolean | null;
  /** The stored JSON list ({ until? }[]); read loosely, it comes straight from the database too. */
  pauseHistory?: unknown;
};

export type PlanWeekEntry = {
  activityId?: string | null;
  datetime: Date | string;
};

export type PlanWeekFlexibleCellKind = "ghost" | "overflow";

export type PlanWeekFlexibleCell = {
  date: Date;
  dateKey: string;
  activityId: string;
  planId: string;
  title: string;
  emoji?: string | null;
  kind: PlanWeekFlexibleCellKind;
  state?: string | null;
  /** The plan's own session pins this day to a specific activity. */
  pinned?: boolean;
};

export type PlanWeekCompletedCell = {
  date: Date;
  dateKey: string;
  activityId: string;
  planId: string;
  title?: string;
  emoji?: string | null;
};

export type PlanWeekUnavailableDay = {
  id: string;
  from: string;
  until: string;
  label: string;
  planIds: "all" | string[];
};

export type PlanWeekBlockedDay = {
  dateKey: string;
  blocks: PlanWeekUnavailableDay[];
  /** True when at least one block covers every plan on this day. */
  allPlans: boolean;
  /** Short combined label for the calendar tile and detail card. */
  label: string;
};

export type PlanWeekScheduledSession = PlanWeekSession & {
  date: Date;
  dateKey: string;
  planId: string;
  planTitle: string;
  planEmoji?: string | null;
  /** Present when a prescribed session falls on an unavailable day for this plan. */
  conflictLabel?: string;
};

export type PlanWeekSummaryStatus =
  | "completed"
  | "on_track"
  | "at_risk"
  | "overloaded";

export type PlanWeekSummary = {
  planId: string;
  planGoal: string;
  planEmoji?: string | null;
  outlineType?: PlanWeekOutlineType | null;
  weekIndex: number;
  weekStartKey: string;
  weekEndKey: string;
  target: number;
  completedDays: number;
  remaining: number;
  openDays: number;
  overflow: number;
  slackDays: number;
  status: PlanWeekSummaryStatus;
  completedDateKeys: string[];
};

export type PlanWeekProjection = {
  weekStartKey: string;
  todayKey: string;
  pastWeekCount?: number;
  weekCount?: number;
  scheduledSessions: PlanWeekScheduledSession[];
  flexibleCells: PlanWeekFlexibleCell[];
  completedCells: PlanWeekCompletedCell[];
  blockedDays: PlanWeekBlockedDay[];
  activities: PlanWeekActivity[];
  summaries: PlanWeekSummary[];
};

export type PlanWeekProjectionInput = {
  plans: PlanWeekPlan[];
  entries: PlanWeekEntry[];
  now: Date;
  timezone?: string | null;
  weekCount?: number;
  pastWeekCount?: number;
  unavailableDays?: PlanWeekUnavailableDay[];
};

export type PastWeekCountInput = {
  plans: { createdAt?: Date | string | null; sessions?: { date: Date | string }[] }[];
  entries: { datetime: Date | string; deletedAt?: Date | string | null }[];
  now: Date;
  timezone?: string | null;
  minWeeks?: number;
  maxWeeks?: number;
};
