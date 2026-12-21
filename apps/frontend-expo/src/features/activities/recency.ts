import { differenceInCalendarDays, subDays } from "date-fns";
import { dayKey } from "@/core/dates";
import type { Activity, ActivityEntry } from "@/core/types";

const MILLISECONDS_PER_DAY = 86_400_000;

function timestamp(entry: Pick<ActivityEntry, "datetime" | "createdAt">): number {
  const value = new Date(entry.datetime ?? entry.createdAt ?? 0).getTime();
  return Number.isFinite(value) ? value : 0;
}

/**
 * Sorts non-deleted activities by most recently logged entry first,
 * falling back to total logged count and then alphabetical title.
 */
export function sortActivitiesByRecency(
  activities: Activity[],
  entries: ActivityEntry[],
): Activity[] {
  const lastLogged = new Map<string, number>();
  const counts = new Map<string, number>();

  for (const entry of entries) {
    if (entry.deletedAt || !entry.activityId) continue;
    const ts = timestamp(entry);
    const prev = lastLogged.get(entry.activityId) ?? -Infinity;
    if (ts > prev) lastLogged.set(entry.activityId, ts);
    counts.set(entry.activityId, (counts.get(entry.activityId) ?? 0) + 1);
  }

  return [...activities]
    .filter((activity) => !activity.deletedAt)
    .sort((a, b) => {
      const recencyDiff =
        (lastLogged.get(b.id) ?? -Infinity) -
        (lastLogged.get(a.id) ?? -Infinity);
      if (recencyDiff !== 0) return recencyDiff;
      const countDiff = (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0);
      if (countDiff !== 0) return countDiff;
      return a.title.localeCompare(b.title);
    });
}

export function lastLoggedLabel(
  entries: ActivityEntry[],
  activityId: string,
  now = new Date(),
): string {
  let latest: number | null = null;
  for (const entry of entries) {
    if (entry.deletedAt || entry.activityId !== activityId) continue;
    const ts = timestamp(entry);
    if (latest === null || ts > latest) latest = ts;
  }
  if (latest === null) return "Not logged";
  const days = differenceInCalendarDays(now, new Date(latest));
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 14) return `${days}d ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 8) return `${weeks}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

/**
 * Computes realistic weekly frequency (distinct active days per week)
 * over the rolling 4-week window (up to 28 days, floored at 1 week once
 * at least 2 active days exist).
 */
export function weeklyPace(
  entries: ActivityEntry[],
  activityIds: string[],
  now = new Date(),
  windowDays = 28,
): number | null {
  if (!activityIds.length) return null;
  const ids = new Set(activityIds);
  const cutoff = subDays(now, windowDays - 1).getTime();
  const activeDays = new Set<string>();
  let earliest = Infinity;

  for (const entry of entries) {
    if (entry.deletedAt || !entry.activityId || !ids.has(entry.activityId))
      continue;
    const ts = timestamp(entry);
    if (ts < cutoff || ts > now.getTime() + MILLISECONDS_PER_DAY) continue;
    activeDays.add(dayKey(entry.datetime));
    if (ts < earliest) earliest = ts;
  }

  if (activeDays.size < 2) return null;
  const spanDays = Math.min(
    windowDays,
    Math.max(7, Math.ceil((now.getTime() - earliest) / MILLISECONDS_PER_DAY) + 1),
  );
  return activeDays.size / (spanDays / 7);
}

export function formatWeeklyPace(
  pace: number | null,
  compact = false,
): string | null {
  if (pace === null || !Number.isFinite(pace) || pace <= 0) return null;
  const rounded = Number(pace.toFixed(1));
  const value = Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
  return compact ? `${value}×/w` : `${value}× / wk`;
}
