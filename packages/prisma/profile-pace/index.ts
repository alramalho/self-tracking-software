import type {
  PaceEntryInput,
  PacePausePeriod,
  PacePlanInput,
  PlanPace,
  UnifiedActivityInput,
  UnifiedProfileSummary,
} from "./types";

export type {
  PaceActivityRef,
  PaceEntryInput,
  PacePausePeriod,
  PacePlanInput,
  PlanPace,
  PlanPaceMode,
  UnifiedActivityInput,
  UnifiedProfileSummary,
} from "./types";

const MAX_WINDOW_DAYS = 28;
const MIN_AVERAGE_DAYS = 7;
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function parseDate(value: Date | string): Date | null {
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addLocalDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function diffCalendarDays(later: Date, earlier: Date): number {
  const a = Date.UTC(later.getFullYear(), later.getMonth(), later.getDate());
  const b = Date.UTC(earlier.getFullYear(), earlier.getMonth(), earlier.getDate());
  return Math.round((a - b) / 86_400_000);
}

function localDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatShortDate(date: Date): string {
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

function buildPausedDaySet(
  pauseHistory: PacePausePeriod[] | null | undefined,
  windowStart: Date,
  windowEnd: Date,
  now: Date,
): Set<string> {
  const paused = new Set<string>();
  if (!pauseHistory?.length) return paused;

  const startKey = localDayKey(windowStart);
  const endKey = localDayKey(windowEnd);

  for (const period of pauseHistory) {
    const pStart = parseDate(period.pausedAt);
    if (!pStart) continue;
    const pEnd = period.resumedAt ? parseDate(period.resumedAt) ?? now : now;
    const pStartKey = localDayKey(pStart);
    const pEndKey = localDayKey(pEnd);

    for (let cursor = windowStart; cursor <= windowEnd; cursor = addLocalDays(cursor, 1)) {
      const key = localDayKey(cursor);
      if (key >= startKey && key <= endKey && key >= pStartKey && key <= pEndKey) {
        paused.add(key);
      }
    }
  }
  return paused;
}

/**
 * Computes a plan's recent weekly pace using `plan.createdAt` as its start date.
 * - Plans >= 28 days old use a 28-day (4-week) rolling window.
 * - Plans 7–27 days old use the elapsed days since `plan.createdAt`.
 * - Plans < 7 days old show distinct days logged so far rather than an inflated rate.
 * - If nothing is logged today yet, the window ends yesterday so users aren't penalized mid-day.
 */
export function computePlanPace(
  plan: PacePlanInput,
  entries: PaceEntryInput[],
  now: Date = new Date(),
): PlanPace {
  const today = startOfLocalDay(now);
  const todayKey = localDayKey(today);
  const activityIds = new Set((plan.activities ?? []).map((a) => a.id));

  const loggedDays = new Set<string>();
  for (const entry of entries) {
    if (entry.deletedAt || !entry.activityId || !activityIds.has(entry.activityId)) {
      continue;
    }
    const dt = parseDate(entry.datetime);
    if (!dt) continue;
    loggedDays.add(localDayKey(dt));
  }

  const created = parseDate(plan.createdAt);
  const planStart = created ? startOfLocalDay(created) : today;
  const loggedToday = loggedDays.has(todayKey);
  const windowEnd = loggedToday ? today : addLocalDays(today, -1);
  const elapsedDays = diffCalendarDays(windowEnd, planStart) + 1;

  if (elapsedDays < MIN_AVERAGE_DAYS) {
    const startKey = localDayKey(planStart);
    let daysLogged = 0;
    for (const key of loggedDays) {
      if (key >= startKey && key <= todayKey) {
        daysLogged += 1;
      }
    }
    const calendarSpan = Math.max(1, diffCalendarDays(today, planStart) + 1);
    const windowLabel =
      diffCalendarDays(today, planStart) <= 0
        ? "Started today"
        : `Since ${formatShortDate(planStart)}`;
    return {
      mode: "first-week",
      weeklyAverage: null,
      daysLogged,
      windowDays: calendarSpan,
      windowLabel,
      valueLabel: String(daysLogged),
      unitLabel: "this wk",
    };
  }

  const rawWindowDays = Math.min(MAX_WINDOW_DAYS, elapsedDays);
  const windowStart = addLocalDays(windowEnd, -(rawWindowDays - 1));
  const startKey = localDayKey(windowStart);
  const endKey = localDayKey(windowEnd);

  let daysLogged = 0;
  for (const key of loggedDays) {
    if (key >= startKey && key <= endKey) {
      daysLogged += 1;
    }
  }

  const pausedDays = buildPausedDaySet(plan.pauseHistory, windowStart, windowEnd, now);
  let pausedUnloggedDays = 0;
  for (const key of pausedDays) {
    if (!loggedDays.has(key)) pausedUnloggedDays += 1;
  }

  const activeDays = Math.max(MIN_AVERAGE_DAYS, rawWindowDays - pausedUnloggedDays);
  const rawAverage = Math.min(7, daysLogged / (activeDays / 7));
  const weeklyAverage = Math.round(rawAverage * 10) / 10;

  const windowLabel =
    rawWindowDays >= MAX_WINDOW_DAYS
      ? "Past 4 wks"
      : rawWindowDays >= 11
        ? `Past ${Math.round(rawWindowDays / 7)} wks`
        : "Past week";

  return {
    mode: "average",
    weeklyAverage,
    daysLogged,
    windowDays: activeDays,
    windowLabel,
    valueLabel: weeklyAverage.toFixed(1),
    unitLabel: "/wk",
  };
}

/**
 * Orders a user's logged activities (most active in the past 4 weeks first) and
 * computes distinct active days in the past 4 weeks for the unified profile grid.
 */
export function buildUnifiedProfileSummary<T extends UnifiedActivityInput>(
  activities: T[],
  entries: PaceEntryInput[],
  now: Date = new Date(),
): UnifiedProfileSummary<T> {
  const today = startOfLocalDay(now);
  const todayKey = localDayKey(today);
  const validEntries = entries.filter((e) => !e.deletedAt && !!e.activityId);

  const hasEntryToday = validEntries.some((entry) => {
    const dt = parseDate(entry.datetime);
    return dt ? localDayKey(dt) === todayKey : false;
  });
  const recentEnd = hasEntryToday ? today : addLocalDays(today, -1);
  const recentEndKey = localDayKey(recentEnd);
  const recentCutoffKey = localDayKey(addLocalDays(recentEnd, -(MAX_WINDOW_DAYS - 1)));
  const totalCounts = new Map<string, number>();
  const recentCounts = new Map<string, number>();
  const recentActiveDays = new Set<string>();

  for (const entry of validEntries) {
    const dt = parseDate(entry.datetime);
    if (!dt) continue;
    const key = localDayKey(dt);
    const id = entry.activityId!;
    totalCounts.set(id, (totalCounts.get(id) ?? 0) + 1);
    if (key >= recentCutoffKey && key <= recentEndKey) {
      recentCounts.set(id, (recentCounts.get(id) ?? 0) + 1);
      recentActiveDays.add(key);
    }
  }

  const loggedActivities = activities
    .filter((a) => !a.deletedAt && (totalCounts.get(a.id) ?? 0) > 0)
    .slice()
    .sort((a, b) => {
      const recentDiff = (recentCounts.get(b.id) ?? 0) - (recentCounts.get(a.id) ?? 0);
      if (recentDiff !== 0) return recentDiff;
      return (totalCounts.get(b.id) ?? 0) - (totalCounts.get(a.id) ?? 0);
    });

  return {
    activities: loggedActivities,
    activeDaysLast4Weeks: recentActiveDays.size,
  };
}
