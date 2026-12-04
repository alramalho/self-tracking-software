export interface PaceActivityRef {
  id: string;
}

export interface PacePausePeriod {
  pausedAt: Date | string;
  resumedAt?: Date | string | null;
}

export interface PacePlanInput {
  id: string;
  createdAt: Date | string;
  outlineType?: string | null;
  timesPerWeek?: number | null;
  activities?: PaceActivityRef[] | null;
  pauseHistory?: PacePausePeriod[] | null;
}

export interface PaceEntryInput {
  id?: string;
  activityId?: string | null;
  datetime: Date | string;
  deletedAt?: Date | string | null;
}

export type PlanPaceMode = "average" | "first-week";

export interface PlanPace {
  mode: PlanPaceMode;
  /** Rounded to 1 decimal place when mode === "average", null during the first week. */
  weeklyAverage: number | null;
  /** Distinct local calendar days logged in the evaluation window. */
  daysLogged: number;
  /** Effective active days in the evaluation window. */
  windowDays: number;
  /** Short human-readable window description, e.g. "Past 4 wks", "Past 2 wks", "Since Nov 29". */
  windowLabel: string;
  /** Formatted primary value, e.g. "3.5" or "3". */
  valueLabel: string;
  /** Unit paired with valueLabel, e.g. "/wk" or "this wk". */
  unitLabel: string;
}

export interface UnifiedActivityInput {
  id: string;
  deletedAt?: Date | string | null;
}

export interface UnifiedProfileSummary<T extends UnifiedActivityInput> {
  /** Activities that have at least one non-deleted entry, ordered most-active first. */
  activities: T[];
  /** Distinct local calendar days with any logged activity over the last 28 days. */
  activeDaysLast4Weeks: number;
}
