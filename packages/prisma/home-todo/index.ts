// The homepage's top: this week and next across every plan, and the one coach note worth showing.
// Shared by the iPhone app and the web app so both show the same days and the same note.
import { addDaysToDateKey, dateKeyToUTCDate, getPlanWeekDateKey, isDayUnavailableForPlan } from "../plan-week";
import { HABIT_WEEKS, LIFESTYLE_WEEKS } from "../follow-through/streak";
import { weekPlanStatus } from "../follow-through/pace";
import type { HomeDay, HomeDayItem, HomeDaysInput, HomeProgressInput, HomeProgressRow, HomeProgressStreak, HomeTileRows } from "./types";

export type * from "./types";

/** A coach message older than this is no longer news on the homepage. */

const KIND_ORDER = { scheduled: 0, flexible: 1, done: 2 } as const;

/** This week and next, Sunday first: every plan's sessions, open weekly slots and logs, per day. */
export function homeDays({ projection, plans, entries, practice = [] }: HomeDaysInput): HomeDay[][] {
  const planOf = (id: string) => plans.find((plan) => plan.id === id);
  const activityOf = (id: string) => projection.activities.find((activity) => activity.id === id);
  const loggedOn = (activityId: string, key: string) =>
    entries.some(
      (entry) => !entry.deletedAt && entry.activityId === activityId && getPlanWeekDateKey(entry.datetime) === key,
    );
  const itemFor = (
    planId: string,
    activityId: string,
    key: string,
    kind: HomeDayItem["kind"],
    extra: Partial<HomeDayItem> = {},
  ): HomeDayItem => {
    const activity = activityOf(activityId);
    const plan = planOf(planId);
    return {
      id: `${kind}:${planId}:${activityId}:${key}`,
      planId,
      planGoal: plan?.goal ?? "",
      activityId,
      title: activity?.title ?? plan?.goal ?? "",
      emoji: activity?.emoji || plan?.emoji || "•",
      kind,
      measure: activity?.measure,
      ...extra,
    };
  };

  const blockedByKey = new Map(
    (projection.blockedDays ?? []).map((day) => [
      day.dateKey,
      { label: day.label, allPlans: day.allPlans, blocks: day.blocks },
    ]),
  );

  const startWeek = -(projection.pastWeekCount ?? 0);
  const endWeek = projection.weekCount ?? 2;
  const weekIndices = Array.from({ length: Math.max(0, endWeek - startWeek) }, (_, i) => startWeek + i);

  return weekIndices.map((week) =>
    Array.from({ length: 7 }, (_, index) => {
      const key = addDaysToDateKey(projection.weekStartKey, week * 7 + index);
      const blocked = blockedByKey.get(key);
      const items: HomeDayItem[] = [];
      const add = (item: HomeDayItem) => {
        if (!items.some((existing) => existing.id === item.id)) items.push(item);
      };
      for (const session of projection.scheduledSessions.filter((s) => s.dateKey === key))
        add(
          itemFor(session.planId, session.activityId, key, loggedOn(session.activityId, key) ? "done" : "scheduled", {
            quantity: session.quantity,
            ...(session.conflictLabel ? { conflictLabel: session.conflictLabel } : {}),
          }),
        );
      for (const cell of projection.flexibleCells.filter((c) => c.dateKey === key)) {
        if (items.some((item) => item.planId === cell.planId)) continue;
        const summary = projection.summaries.find((s) => s.planId === cell.planId && s.weekIndex === week);
        const plan = planOf(cell.planId);
        // "Exercise 4 days a week" is any of its activities, unless the plan pins this day to one.
        const anyActivity = !cell.pinned && (plan?.activities?.length ?? 0) > 1;
        add(
          itemFor(cell.planId, cell.activityId, key, "flexible", {
            remaining: summary?.remaining,
            week,
            ...(anyActivity && plan
              ? { anyActivity, title: plan.goal, emoji: plan.emoji || activityOf(cell.activityId)?.emoji || "•", measure: undefined }
              : {}),
          }),
        );
      }
      // Logged cells carry no plan of their own: the plan is the one that owns the activity.
      for (const cell of projection.completedCells.filter((c) => c.dateKey === key)) {
        const owner = plans.find((plan) => plan.activities?.some((a) => a.id === cell.activityId));
        if (owner) add(itemFor(owner.id, cell.activityId, key, "done"));
      }
      for (const session of practice.filter((p) => p.date === key && p.outcome !== "SKIPPED")) {
        const done = session.outcome === "DONE" || session.outcome === "PARTLY";
        const same = items.find((item) => item.planId === session.planId);
        if (same) {
          // The practice session is the same piece of work as the plan's slot that day: one row, with its time.
          same.sessionId = session.id;
          same.time = session.time;
          if (same.anyActivity && session.activityId) {
            // The coach chose one of the plan's activities for this day: show that one.
            const chosen = itemFor(session.planId, session.activityId, key, same.kind);
            Object.assign(same, { activityId: chosen.activityId, title: chosen.title, emoji: chosen.emoji, measure: chosen.measure, anyActivity: false });
          }
          if (done) same.kind = "done";
          else if (same.kind === "flexible") same.kind = "scheduled";
        } else
          add(itemFor(session.planId, session.activityId, key, done ? "done" : "scheduled", { sessionId: session.id, time: session.time }));
      }
      items.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.time ?? "99:99").localeCompare(b.time ?? "99:99"));
      return {
        key,
        isToday: key === projection.todayKey,
        isPast: key < projection.todayKey,
        items,
        ...(blocked ? { blocked } : {}),
      };
    }),
  );
}

const whole = (value: number | undefined, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : fallback;

/** The streak and the badge it is heading for. Achievement flags describe the current stage, not whether earlier stages were reached. */
/** A day tile has room for three rows; anything past them shows as "+n". */
const TILE_ROWS = 3;
/** Bare icons side by side on one row; the day tile is too narrow for a third. */
const ICONS_PER_ROW = 2;

/** An item with an amount gets its own row ("🗣 35"); bare icons (open slots, done) pair up on a row. */
export function tileRows(items: HomeDayItem[], maxRows = TILE_ROWS): HomeTileRows {
  const hasAmount = (item: HomeDayItem) => item.kind === "scheduled" && !!item.quantity;
  const rows: HomeDayItem[][] = [];
  let shown = 0;
  for (const item of items) {
    const last = rows[rows.length - 1];
    const joinsLast = last && !hasAmount(item) && !last.some(hasAmount) && last.length < ICONS_PER_ROW;
    if (joinsLast) last.push(item);
    else if (rows.length < maxRows) rows.push([item]);
    else break;
    shown += 1;
  }
  return { rows, hidden: items.length - shown };
}

export function streakProgress(progress: HomeProgressStreak | null | undefined): HomeProgressRow["streak"] {
  const habit = progress?.habitAchievement;
  const lifestyle = progress?.lifestyleAchievement;
  const habitTarget = Math.max(1, whole(habit?.maxValue, HABIT_WEEKS));
  const lifestyleTarget = Math.max(habitTarget, whole(lifestyle?.maxValue, LIFESTYLE_WEEKS));
  const value = whole(
    progress?.achievement?.streak ?? progress?.currentStreak,
    Math.max(
      whole(habit?.progressValue),
      whole(lifestyle?.progressValue),
      lifestyle?.isAchieved ? lifestyleTarget : habit?.isAchieved ? habitTarget : 0,
    ),
  );
  const stage = value >= habitTarget ? "Lifestyle" : "Habit";
  return { stage, value, target: stage === "Lifestyle" ? lifestyleTarget : habitTarget };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Short month range for the currently visible weeks (e.g. "Dec", "Nov – Dec", "Dec 2025 – Jan 2026"). */
export function weeksRangeLabel(visibleWeeks: HomeDay[][], todayKey?: string): string {
  const first = visibleWeeks[0]?.[0];
  const lastRow = visibleWeeks[visibleWeeks.length - 1];
  const last = lastRow?.[lastRow.length - 1];
  if (!first || !last) return "";
  const [y1, m1] = first.key.split("-").map(Number);
  const [y2, m2] = last.key.split("-").map(Number);
  const nowYear = todayKey ? Number(todayKey.slice(0, 4)) : new Date().getFullYear();
  const startMonth = MONTHS[(m1 ?? 1) - 1] ?? "";
  const endMonth = MONTHS[(m2 ?? 1) - 1] ?? "";
  if (y1 === y2) {
    const yearSuffix = y1 === nowYear ? "" : ` ${y1}`;
    return m1 === m2 ? `${startMonth}${yearSuffix}` : `${startMonth} – ${endMonth}${yearSuffix}`;
  }
  return `${startMonth} ${y1} – ${endMonth} ${y2}`;
}

/** Every plan with sessions this week, in plan order: the same counts the day tiles show, plus its streak. */
export function homeProgress({ projection, plans, entries, unavailableDays }: HomeProgressInput): HomeProgressRow[] {
  const weekEndKey = addDaysToDateKey(projection.weekStartKey, 7);
  const weekLastKey = addDaysToDateKey(projection.weekStartKey, 6);
  const thisWeek = (key: string) => key >= projection.weekStartKey && key < weekEndKey;
  const daysLeftFromToday = Math.max(
    0,
    Math.round(
      (dateKeyToUTCDate(weekLastKey).getTime() - dateKeyToUTCDate(projection.todayKey).getTime()) / 86_400_000,
    ) + 1,
  );
  return plans.flatMap((plan) => {
    const summary = projection.summaries.find((s) => s.planId === plan.id && s.weekIndex === 0);
    // A weekly-count plan has its week summed up already; a dated plan counts this week's sessions and the days it was logged.
    const ids = new Set(plan.activities?.map((activity) => activity.id));
    const target =
      summary?.target ?? projection.scheduledSessions.filter((s) => s.planId === plan.id && thisWeek(s.dateKey)).length;
    const loggedKeys = new Set(
      summary?.completedDateKeys ??
        entries
          .filter((entry) => !entry.deletedAt && entry.activityId && ids.has(entry.activityId))
          .map((entry) => getPlanWeekDateKey(entry.datetime))
          .filter(thisWeek),
    );
    const done = loggedKeys.size;
    if (!target) return [];
    const loggedToday = loggedKeys.has(projection.todayKey);
    let fallbackOpenDays = 0;
    if (!summary) {
      for (let i = 0; i < daysLeftFromToday; i += 1) {
        const key = addDaysToDateKey(projection.todayKey, i);
        if (loggedKeys.has(key)) continue;
        if (isDayUnavailableForPlan(key, plan.id, unavailableDays)) continue;
        fallbackOpenDays += 1;
      }
    }
    const openDays = summary?.openDays ?? fallbackOpenDays;
    const createdDateKey = plan.createdAt ? getPlanWeekDateKey(plan.createdAt) : null;
    const status = weekPlanStatus({
      target,
      doneDays: done,
      openDays,
      todayKey: projection.todayKey,
      weekStartKey: projection.weekStartKey,
      createdDateKey,
      loggedToday,
      isPaused: plan.isPaused,
    });
    return [
      {
        planId: plan.id,
        goal: plan.goal,
        emoji: plan.emoji || plan.activities?.[0]?.emoji || "•",
        week: { done, target, status },
        streak: streakProgress(plan.progress),
      },
    ];
  });
}

