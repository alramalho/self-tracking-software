import {
  addDaysToDateKey,
  dateKeyToUTCDate,
  getPlanWeekDateKey,
  getPlanWeekStartKey,
  isDayUnavailableForPlan,
  type PlanWeekUnavailableDay,
} from "../plan-week";

const DAY = 86_400_000;

export type PlanPace = "on_track" | "normal" | "slipping";

export type WeekPlanStatus = "on_track" | "at_risk" | "off_track" | "completed";

export interface WeekPlanStatusInput {
  target: number;
  doneDays: number;
  /** Remaining unlogged, non-paused days in this week (from today through Saturday). */
  openDays: number;
  todayKey: string;
  weekStartKey: string;
  createdDateKey?: string | null;
  loggedToday?: boolean;
  isPaused?: boolean | null;
}

export interface PlanWeekStatusPlan {
  id?: string;
  outlineType?: string | null;
  timesPerWeek?: number | null;
  createdAt?: Date | string | null;
  finishingDate?: Date | string | null;
  isPaused?: boolean | null;
  pauseHistory?: unknown;
  activities?: { id: string }[];
  sessions?: { date: Date | string }[];
}

export interface PlanWeekStatusEntry {
  activityId?: string | null;
  datetime: Date | string;
  deletedAt?: Date | string | null;
}

export interface PlanWeekStatusResult {
  status: WeekPlanStatus;
  target: number;
  doneDays: number;
  needed: number;
  openDays: number;
  daysLeft: number;
  loggedToday: boolean;
  weekStartKey: string;
  todayKey: string;
}

function daysBetweenKeys(fromKey: string, toKey: string): number {
  return Math.round(
    (dateKeyToUTCDate(toKey).getTime() - dateKeyToUTCDate(fromKey).getTime()) / DAY,
  );
}

/**
 * Accountability state for a plan's current week, shared by Home, Plans, the Coach tab, and push
 * notifications so every surface always agrees:
 * - completed: weekly target hit
 * - off_track: mathematically impossible to hit target in the remaining days (red cross)
 * - at_risk: cutting it close (<= 1 spare day, less than the plan's natural weekly slack) and not
 *   already logged today (orange warning — logging today clears the warning for the day)
 * - on_track: comfortable pace, paused, or still inside creation-week protection
 *
 * Creation-week protection prevents false alarms right after creating a plan:
 * 1. Never warns on creation day itself.
 * 2. Never warns on a partial creation week where the full target couldn't even fit from creation
 *    (e.g. a 4x/week plan created on Friday).
 * 3. Only enters at_risk once spare days have actually dropped below what you started with.
 */
export function weekPlanStatus(input: WeekPlanStatusInput): WeekPlanStatus {
  const { target, doneDays, openDays, todayKey, weekStartKey, createdDateKey, loggedToday, isPaused } = input;
  if (isPaused || target <= 0) return "on_track";
  if (doneDays >= target) return "completed";

  const needed = target - doneDays;
  const spareDays = openDays - needed;
  const createdInCurrentWeek = !!createdDateKey && createdDateKey >= weekStartKey;

  if (createdInCurrentWeek && createdDateKey) {
    if (todayKey <= createdDateKey) return "on_track";
    const weekEndKey = addDaysToDateKey(weekStartKey, 6);
    const daysAtCreation = Math.max(1, daysBetweenKeys(createdDateKey, weekEndKey) + 1);
    // Partial creation week where the target couldn't fit from day 1: wait for the first full week.
    if (target > daysAtCreation) return "on_track";
    if (needed > openDays) return "off_track";
    if (loggedToday) return "on_track";
    const initialSpare = daysAtCreation - target;
    if (spareDays <= 1 && spareDays < 7 - target && spareDays < initialSpare) return "at_risk";
    return "on_track";
  }

  if (needed > openDays) return "off_track";
  if (loggedToday) return "on_track";
  if (spareDays <= 1 && spareDays < 7 - target) return "at_risk";
  return "on_track";
}

/**
 * Computes a plan's current-week accountability status straight from plan + entries.
 * Works for both TIMES_PER_WEEK and SPECIFIC plans.
 */
export function planWeekStatus(input: {
  plan: PlanWeekStatusPlan;
  entries: PlanWeekStatusEntry[];
  now?: Date;
  timezone?: string | null;
  unavailableDays?: PlanWeekUnavailableDay[];
}): PlanWeekStatusResult {
  const { plan, entries, now = new Date(), timezone, unavailableDays } = input;
  const todayKey = getPlanWeekDateKey(now, timezone);
  const weekStartKey = getPlanWeekStartKey(now, timezone);
  const weekEndKey = addDaysToDateKey(weekStartKey, 6);
  const weekEndExclusive = addDaysToDateKey(weekStartKey, 7);

  let target = 0;
  if (plan.outlineType === "SPECIFIC") {
    const sessionDays = new Set<string>();
    for (const session of plan.sessions ?? []) {
      const key = getPlanWeekDateKey(session.date, "UTC");
      if (key >= weekStartKey && key < weekEndExclusive) sessionDays.add(key);
    }
    target = sessionDays.size;
  } else if (plan.timesPerWeek && plan.timesPerWeek > 0) {
    target = plan.timesPerWeek;
    if (plan.finishingDate) {
      const finishingKey = getPlanWeekDateKey(plan.finishingDate, "UTC");
      if (finishingKey < weekStartKey) {
        target = 0;
      } else if (finishingKey < weekEndKey) {
        const activeDays = Math.max(0, daysBetweenKeys(weekStartKey, finishingKey) + 1);
        target = Math.min(target, activeDays);
      }
    }
  }

  const activityIds = new Set((plan.activities ?? []).map((a) => a.id));
  const doneKeys = new Set<string>();
  for (const entry of entries) {
    if (entry.deletedAt || !entry.activityId || !activityIds.has(entry.activityId)) continue;
    const key = getPlanWeekDateKey(entry.datetime, timezone);
    if (key >= weekStartKey && key < weekEndExclusive) doneKeys.add(key);
  }

  const doneDays = doneKeys.size;
  const loggedToday = doneKeys.has(todayKey);
  const calendarDaysLeft = Math.max(0, daysBetweenKeys(todayKey, weekEndKey) + 1);
  const lastPause = Array.isArray(plan.pauseHistory)
    ? (plan.pauseHistory.at(-1) as { until?: unknown } | undefined)
    : undefined;
  const pausedThrough = plan.isPaused
    ? typeof lastPause?.until === "string"
      ? lastPause.until
      : weekEndKey
    : null;

  let openDays = 0;
  let daysLeft = 0;
  for (let i = 0; i < calendarDaysLeft; i += 1) {
    const key = addDaysToDateKey(todayKey, i);
    if (pausedThrough && key <= pausedThrough) continue;
    if (isDayUnavailableForPlan(key, plan.id, unavailableDays)) continue;
    daysLeft += 1;
    if (doneKeys.has(key)) continue;
    openDays += 1;
  }

  const createdDateKey = plan.createdAt ? getPlanWeekDateKey(plan.createdAt, timezone) : null;
  const status = weekPlanStatus({
    target,
    doneDays,
    openDays,
    todayKey,
    weekStartKey,
    createdDateKey,
    loggedToday,
    isPaused: plan.isPaused,
  });

  return {
    status,
    target,
    doneDays,
    needed: Math.max(0, target - doneDays),
    openDays,
    daysLeft,
    loggedToday,
    weekStartKey,
    todayKey,
  };
}

/**
 * How a plan is going, from its logs alone. Shared by the homepage card (ring colour)
 * and the coach (a silent nudge when slipping), so both always agree.
 * - slipping: nothing logged for longer than the plan's usual gap (7 ÷ weekly target, plus a day), and fewer
 *   than the weekly target in the last 7 days
 * - on_track: the weekly target was logged in the last 7 days
 */
export function planPace(input: {
  timesPerWeek: number | null | undefined;
  logDates: Date[];
  startedAt: Date;
  now: Date;
}): PlanPace {
  const target = Math.max(1, Math.min(7, input.timesPerWeek || 3));
  const allowedGapDays = Math.ceil(7 / target) + 1;
  const last = input.logDates.reduce(
    (latest, date) => (date > latest ? date : latest),
    input.startedAt,
  );
  const lastWeek = input.logDates.filter(
    (date) => input.now.getTime() - date.getTime() < 7 * DAY,
  ).length;
  // A gap only counts once the last 7 days also fell short: 4 sessions last week then 3 quiet days is a
  // rhythm, not a slip (13 Nov 2026, coach journeys benchmark).
  if (lastWeek < target && input.now.getTime() - last.getTime() > allowedGapDays * DAY) return "slipping";
  return lastWeek >= target ? "on_track" : "normal";
}

/**
 * "You're cutting it close this week": the weekly target still fits, but only if nearly every
 * remaining day is used. Out-of-reach and finished weeks are not at risk. Compared with the
 * slack the target normally leaves, so a 7x/week plan is not "at risk" all week.
 */
export function weekAtRisk(input: { target: number; doneDays: number; daysLeft: number }): boolean {
  const needed = input.target - input.doneDays;
  if (needed <= 0 || needed > input.daysLeft) return false;
  const spareDays = input.daysLeft - needed;
  return spareDays <= 1 && spareDays < 7 - input.target;
}

/**
 * The coach's "at risk" question: only when the weekly target needs every remaining day (13 Nov 2026).
 * "1 session left · 2 days to go" is still on schedule and asking "what got in the way?" then is noise;
 * the card's dashed dots (weekAtRisk) still show the week is getting close. Daily plans never qualify.
 */
export function weekOnTheLine(input: { target: number; doneDays: number; daysLeft: number }): boolean {
  const needed = input.target - input.doneDays;
  return input.target < 7 && needed > 0 && needed === input.daysLeft;
}
