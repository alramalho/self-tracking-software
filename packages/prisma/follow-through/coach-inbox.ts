// The Coach tab's rules, shared by the iPhone app and the web app so both always agree:
// the coaching switches, when a plan needs you, and what the coach is waiting on you for.
import { planWeekStatus, type WeekPlanStatus } from "./pace";
import { atRiskMotivationLine } from "./motivation";
export { atRiskMotivationLine };
import type { MissedWeek } from "./streak";
import type { CoachInactivityNotice, CoachReminder, CoachReprocessingState, CoachRequest } from "./coaching";
import type { CoachCheck, FollowThroughState, PlanSupport } from "./types";
import { coverageAsk } from "./coverage";
import { addDaysToDateKey, dateKeyToUTCDate, getPlanWeekDateKey, getPlanWeekStartKey } from "../plan-week";

type DateValue = Date | string;

/** The parts of a plan these rules read; both apps' plan types fit it. */
export interface CoachPlan {
  id: string;
  goal: string;
  emoji?: string | null;
  outlineType?: string | null;
  category?: string | null;
  timesPerWeek?: number | null;
  orientation?: string | null;
  createdAt: DateValue;
  finishingDate?: DateValue | null;
  archivedAt?: DateValue | null;
  deletedAt?: DateValue | null;
  isPaused?: boolean | null;
  pauseHistory?: unknown;
  activities: { id: string }[];
  sessions?: { date: DateValue }[];
  progress?: {
    weeks?: { startDate: DateValue; plannedActivities?: unknown }[];
    achievement?: { missedLastWeek?: MissedWeek | null } | null;
  } | null;
}
export interface CoachEntry {
  id?: string;
  activityId?: string | null;
  datetime: DateValue;
  quantity?: number;
  description?: string | null;
  deletedAt?: DateValue | null;
}
export interface CoachAttention {
  dedupeKey: string;
  title: string;
  planGoal: string;
  planEmoji: string | null;
  planIds: string[];
  generatedAt: string;
  primaryAction: { prompt: string };
}
export interface CoachMetric {
  id: string;
  title: string;
  emoji: string;
}

export interface PlanAlert<P extends CoachPlan = CoachPlan> {
  plan: P;
  /** Primary severity: off_track (this week failed) > missed (last week missed, unaddressed) > at_risk (cutting it close). */
  status: "at_risk" | "off_track" | "missed";
  /** Live current-week standing from planWeekStatus, always preserved alongside missed. */
  weekStatus: WeekPlanStatus;
  quietDays: number;
  /** Sessions still needed this week, and days left to fit them. */
  needed: number;
  daysLeft: number;
  doneDays: number;
  target: number;
  /** Human coach motivation line when cutting it close this week (without an unaddressed miss). */
  motivation?: string;
  /** Unaddressed failure from last week, preserved even when this week is off_track or at_risk. */
  missed: MissedWeek | null;
}

export interface AtRiskPlanEntry<P extends CoachPlan = CoachPlan> {
  plan: P;
  needed: number;
  daysLeft: number;
  doneDays: number;
  target: number;
}

export interface CheckinPlanEntry<P extends CoachPlan = CoachPlan> {
  plan: P;
  quietDays: number;
  alert: PlanAlert<P>;
}

interface ItemBase {
  id: string;
  /** One short line for the Recent row. */
  title: string;
  /** The second line: a fact, the plan, or the kind of check. */
  label: string;
  emoji: string;
  at: string;
}
/** Everything the coach is waiting on you for, as one list. */
export type CoachItem<P extends CoachPlan = CoachPlan, A extends CoachAttention = CoachAttention, M extends CoachMetric = CoachMetric> =
  | (ItemBase & { kind: "alert"; alert: PlanAlert<P> })
  | (ItemBase & { kind: "checkin_batch"; plans: CheckinPlanEntry<P>[]; hasOffTrack: boolean })
  | (ItemBase & { kind: "at_risk_batch"; plans: AtRiskPlanEntry<P>[]; motivation: string; weekStartKey: string })
  | (ItemBase & { kind: "inactivity"; notice: CoachInactivityNotice; plan?: P })
  | (ItemBase & { kind: "request"; request: CoachRequest; plan?: P })
  | (ItemBase & { kind: "check"; check: CoachCheck; plan?: P })
  | (ItemBase & { kind: "attention"; attention: A })
  | (ItemBase & { kind: "checkin"; metrics: M[] })
  | (ItemBase & { kind: "coverage"; plan: P; entry: CoachEntry });

export interface CoachItemsInput<P extends CoachPlan, A extends CoachAttention, M extends CoachMetric> {
  plans: P[];
  entries: CoachEntry[];
  state?: FollowThroughState;
  attention: A[];
  metrics: M[];
  checkedInToday: boolean;
  /** Plans whose missed week was already answered on this device. */
  answeredMisses: string[];
  now?: Date;
}

// ---------- dates (local, weeks start on Sunday) ----------

const dayKey = (value: DateValue) => getPlanWeekDateKey(value);
const daysBetween = (from: DateValue, to: DateValue) =>
  Math.round((dateKeyToUTCDate(dayKey(to)).getTime() - dateKeyToUTCDate(dayKey(from)).getTime()) / 86_400_000);
const sameWeek = (a: DateValue, b: DateValue) => getPlanWeekStartKey(new Date(a)) === getPlanWeekStartKey(new Date(b));

// ---------- switches ----------

export const localDay = (date = new Date()) => dayKey(date);

/** A plan's support before the person has set anything up: weekly, nothing switched on. */
export const defaultSupport = (plan: Pick<CoachPlan, "id">): PlanSupport => ({
  planId: plan.id,
  mode: "WEEKLY",
  weekdays: [],
  time: null,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  durationMinutes: 20,
  format: "LOG",
  resourceUrl: null,
  resourceName: null,
  nextStep: "",
  effectiveDate: localDay(),
  preferences: {
    coaching: false,
    reminder: false,
    reminderMinutes: 30,
    dayReminderTime: "09:00",
    checkIn: false,
    checkInTime: "10:00",
    weeklyReview: false,
    reviewDay: 0,
    reviewTime: "18:00",
  },
});

export const isFlexiblePlan = (plan: Pick<CoachPlan, "outlineType">, support?: PlanSupport) =>
  plan.outlineType !== "SPECIFIC" && (support?.mode ?? "WEEKLY") === "WEEKLY";

/** True while a recent coach schedule-reprocessing run is still in progress (bounded so a crash never traps the UI). */
export const REPROCESSING_TTL_MS = 60_000;
export function isReprocessingActive(
  reprocessing: CoachReprocessingState | null | undefined,
  now = new Date(),
): reprocessing is CoachReprocessingState {
  if (!reprocessing?.startedAt) return false;
  const started = Date.parse(reprocessing.startedAt);
  return Number.isFinite(started) && now.getTime() - started < REPROCESSING_TTL_MS;
}

/** The master switch: the coach may reach out at all. */
export const masterOn = (state?: FollowThroughState) =>
  !!state && !state.pausedAt && !state.monitoring?.outreachPaused;

/** A plan's own coaching choice; "tracking" means the coach stays out of it. */
export function planCoachingOn(state: FollowThroughState | undefined, planId: string) {
  const support = state?.supports[planId];
  const role = support?.coaching?.role ?? (support?.preferences.coaching ? "consistency" : "tracking");
  return role !== "tracking";
}

/** The one support change a plan's switch sends. Off keeps the plan's settings; on uses onboarding's role. */
export function supportFor(state: FollowThroughState | undefined, plan: CoachPlan, on: boolean) {
  const current: PlanSupport = state?.supports[plan.id] ?? defaultSupport(plan);
  const coaching = current.coaching ?? { role: "tracking" as const, followUps: false, dataAccess: { workouts: false, sleep: false } };
  const support: PlanSupport = on
    ? {
        ...current,
        coaching: { ...coaching, role: plan.orientation === "OUTCOME" ? "training" : "consistency", followUps: true },
        preferences: { ...current.preferences, coaching: true },
      }
    : { ...current, coaching: { ...coaching, role: "tracking" } };
  return { support, resume: on && !!state?.monitoring?.pausedPlanIds.includes(plan.id) };
}

// ---------- plan alerts ----------

/**
 * After a trip (or a pause they accepted) the coach checks in the morning after the return day; nothing else
 * asks for two more days, so coming back isn't met by a check-in, a nudge and the drawer at once.
 */
export const AWAY_TAIL_DAYS = 2;

/** The last day (inclusive) a quiet keeps the coach from asking: its day, plus the tail after a trip. */
export const quietThrough = (quiet: { until: string; why: string }) =>
  quiet.why === "away" || quiet.why === "paused" ? addDaysToDateKey(quiet.until, AWAY_TAIL_DAYS) : quiet.until;

/** The coach was asked to stay quiet on this plan until a day (inclusive), in the person's local days. */
export function quietFor(state: FollowThroughState | undefined, planId: string, now = new Date()) {
  const quiet = state?.monitoring?.quiet?.[planId];
  return quiet && quietThrough(quiet) >= dayKey(now) ? quiet : undefined;
}

/** True when last week's miss was already addressed with the coach (talked through, caught up, paused, or kept going). */
export function isMissedWeekAddressed(
  state: FollowThroughState | undefined,
  planId: string,
  now = new Date(),
  timezone?: string | null,
): boolean {
  const prevWeekStartKey = addDaysToDateKey(getPlanWeekStartKey(now, timezone), -7);
  if (state?.missedWeeks?.[planId]?.week === prevWeekStartKey) return true;
  const talkedAt = state?.monitoring?.quiet?.[planId]?.at;
  if (!talkedAt) return false;
  return getPlanWeekStartKey(new Date(talkedAt), timezone) >= prevWeekStartKey;
}

/**
 * Single source of truth for whether a plan needs coach attention (used by both the Coach tab
 * and the Plan page's inline Coach banner). Combines live current-week achievability with any
 * unaddressed failure from last week so neither surface is ever blind to the other week.
 */
export function planAlert<P extends CoachPlan>(input: {
  plan: P;
  entries: CoachEntry[];
  state?: FollowThroughState;
  answeredMisses?: string[];
  now?: Date;
}): PlanAlert<P> | null {
  const { plan, state, answeredMisses, now = new Date() } = input;
  // A paused, archived, or already-addressed plan asks nothing.
  if (plan.isPaused || plan.archivedAt || plan.deletedAt || quietFor(state, plan.id, now)) return null;
  const logs = input.entries.filter((e) => !e.deletedAt && plan.activities.some((a) => a.id === e.activityId));
  const week = plan.progress?.weeks?.find((w) => sameWeek(w.startDate, now));
  const weekTarget = typeof week?.plannedActivities === "number" ? week.plannedActivities : plan.timesPerWeek;
  const weekStatus = planWeekStatus({
    plan: {
      id: plan.id,
      outlineType: plan.outlineType,
      timesPerWeek: weekTarget,
      createdAt: plan.createdAt,
      finishingDate: plan.finishingDate,
      isPaused: plan.isPaused,
      pauseHistory: plan.pauseHistory,
      activities: plan.activities,
      sessions: plan.sessions,
    },
    entries: logs,
    now,
    unavailableDays: state?.unavailableDays,
  });
  // Finishing this week's target proves they're back on track: clear any prior alert.
  if (weekStatus.status === "completed") return null;

  const rawMissed = plan.progress?.achievement?.missedLastWeek ?? null;
  const missAddressed =
    !rawMissed || !!answeredMisses?.includes(plan.id) || isMissedWeekAddressed(state, plan.id, now);
  const missed = missAddressed ? null : rawMissed;

  const offTrack = weekStatus.status === "off_track";
  const atRisk = weekStatus.status === "at_risk";
  if (!offTrack && !atRisk && !missed) return null;

  const last = logs.reduce<DateValue>(
    (latest, e) => (new Date(e.datetime) > new Date(latest) ? e.datetime : latest),
    plan.createdAt,
  );
  const status: PlanAlert["status"] = offTrack ? "off_track" : missed ? "missed" : "at_risk";
  return {
    plan,
    status,
    weekStatus: weekStatus.status,
    quietDays: Math.max(0, daysBetween(last, now)),
    needed: weekStatus.needed,
    daysLeft: weekStatus.daysLeft,
    doneDays: weekStatus.doneDays,
    target: weekStatus.target,
    ...(status === "at_risk"
      ? { motivation: atRiskMotivationLine({ planIds: [plan.id], weekStartKey: weekStatus.weekStartKey }) }
      : {}),
    missed,
  };
}

/** Compact summary of an unaddressed last-week miss for combined copy. */
export function missedWeekShort(missed: MissedWeek): string {
  if (missed.done === 0) return missed.inARow > 1 ? `${missed.inARow} missed weeks` : "0 last week";
  if (missed.done !== undefined && missed.target !== undefined) return `${missed.done} of ${missed.target} last week`;
  if (missed.inARow > 1) return `${missed.inARow} missed weeks`;
  return "Missed last week";
}

export const alertTitle = (alert: PlanAlert) => {
  if (alert.status === "off_track") {
    if (alert.missed) {
      return alert.missed.inARow > 1
        ? `${alert.plan.goal} · ${alert.missed.inARow + 1} weeks off track`
        : `${alert.plan.goal} is off track again`;
    }
    return `${alert.plan.goal} is off track this week`;
  }
  if (alert.status === "at_risk") return `${alert.plan.goal} is at risk this week`;
  if (alert.missed?.done === 0) return `${alert.plan.goal} had no logs last week`;
  return `${alert.plan.goal} missed last week`;
};

/** One short fact: the Recent row's second line and the drawer's subtitle. */
export function alertFact(alert: PlanAlert) {
  if (alert.status === "off_track") {
    if (alert.missed) return `${missedWeekShort(alert.missed)} · ${alert.doneDays} of ${alert.target} this week`;
    return `${alert.doneDays} of ${alert.target} sessions this week`;
  }
  if (alert.status === "at_risk")
    return `${alert.needed} ${alert.needed === 1 ? "session" : "sessions"} left · ${alert.daysLeft} ${alert.daysLeft === 1 ? "day" : "days"} to go`;
  const m = alert.missed;
  if (alert.weekStatus === "at_risk" && m) {
    return `${missedWeekShort(m)} · ${alert.needed} left, ${alert.daysLeft}d to go`;
  }
  if (m && m.done === 0) return m.inARow > 1 ? `0 sessions · ${m.inARow} weeks in a row` : "0 sessions · Pause or keep going?";
  if (m && m.done !== undefined && m.target !== undefined) {
    const suffix =
      m.inARow > 1
        ? ` · ${m.inARow} in a row`
        : m.streakBefore > m.streakAfter
          ? ` · Streak ${m.streakBefore} → ${m.streakAfter}`
          : "";
    return `${m.done} of ${m.target} last week${suffix}`;
  }
  if (m && m.streakBefore > m.streakAfter) return `Streak ${m.streakBefore} → ${m.streakAfter}`;
  return m && m.inARow > 1 ? `${m.inARow} weeks in a row` : "Last week slipped by";
}

/** Inline Plan page Coach banner copy, shared by iPhone and Web so both read identically. */
export function planBannerCopy(alert: PlanAlert): { title: string; subtitle: string } {
  if (alert.status === "off_track") {
    if (alert.missed) {
      return {
        title:
          alert.missed.inARow > 1
            ? `${alert.missed.inARow + 1} weeks off track · ${alert.doneDays} of ${alert.target}`
            : `Off track again · ${alert.doneDays} of ${alert.target}`,
        subtitle: `${missedWeekShort(alert.missed)} · Tap to check in or pause`,
      };
    }
    return {
      title: `This week didn't work out · ${alert.doneDays} of ${alert.target}`,
      subtitle: "Tap to check in, adjust, or pause",
    };
  }
  if (alert.status === "missed") {
    if (alert.weekStatus === "at_risk" && alert.missed) {
      return {
        title: `Missed last week · ${alert.needed} left, ${alert.daysLeft}d to go`,
        subtitle: `${missedWeekShort(alert.missed)} · Tap to log or check in`,
      };
    }
    return {
      title: alert.missed?.done === 0 ? "No logs last week" : "Missed last week",
      subtitle: `${alertFact(alert)} · Tap to check in`,
    };
  }
  return {
    title: `Cutting it close · ${alert.needed} left, ${alert.daysLeft}d to go`,
    subtitle: "Tap to log, adjust, or pause",
  };
}

/** Concise trailing status tag for each plan inside a bundled check-in drawer. */
export function checkinPlanTag(alert: PlanAlert): string {
  if (alert.status === "off_track") {
    if (alert.missed) return "Off track again";
    return `Off track · ${alert.doneDays}/${alert.target}`;
  }
  if (alert.weekStatus === "at_risk") return `Missed · ${alert.needed} left`;
  if (alert.missed?.done === 0) return "0 last wk";
  if (alert.missed?.done !== undefined && alert.missed?.target !== undefined)
    return `${alert.missed.done}/${alert.missed.target} last wk`;
  return "Missed last wk";
}

/** One short title for a bundled check-in row on the Coach tab. */
export function checkinBatchTitle(plans: Pick<CheckinPlanEntry, "alert">[]): string {
  const offTrack = plans.filter((p) => p.alert.status === "off_track").length;
  const missedOnly = plans.length - offTrack;
  if (offTrack === plans.length) return `${plans.length} plans are off track`;
  if (offTrack === 0) return `${plans.length} plans missed last week`;
  return `${offTrack} off track · ${missedOnly} missed`;
}

/** One short fact for a bundled check-in drawer: "3–4 days without a log" or "Off track this week". */
export function checkinBatchFact(plans: Pick<CheckinPlanEntry, "quietDays" | "alert">[]): string {
  if (!plans.length) return "";
  const days = plans.map((p) => p.quietDays).filter((d) => d > 0);
  if (!days.length) return "Pick the plans to check in on";
  const min = Math.min(...days);
  const max = Math.max(...days);
  if (min === max) return `${max} ${max === 1 ? "day" : "days"} without a log`;
  return `${min}–${max} days without a log`;
}

const checkinSeverity = (alert: PlanAlert): number => {
  if (alert.status === "off_track" && alert.missed) return 3;
  if (alert.status === "off_track") return 2;
  if (alert.status === "missed" && alert.weekStatus === "at_risk") return 1;
  return 0;
};

/** A plan alert as a coach item, for the Coach tab's list and the home card's drawer. */
export const alertItem = <P extends CoachPlan, A extends CoachAttention = CoachAttention, M extends CoachMetric = CoachMetric>(
  alert: PlanAlert<P>,
  now = new Date(),
): CoachItem<P, A, M> => ({
  kind: "alert",
  id: `alert:${alert.plan.id}`,
  title: alertTitle(alert),
  label: alertFact(alert),
  emoji: alert.plan.emoji ?? "📋",
  at: now.toISOString(),
  alert,
});

// ---------- the Coach tab's list ----------

const requestTitle: Record<string, string> = {
  setup: "Preparing your first week",
  // The weekly slot now only proposes a training plan's next two weeks.
  review: "Your next two weeks",
  difficulty: "How hard was that?",
  session: "Did your session happen?",
  lapse: "Checking in on you",
  conversation: "A question for you",
};

/**
 * What the coach is waiting on you for, newest first. Nudges show inside their plan's alert.
 * Only coached plans raise alerts here; "just tracking" plans keep theirs on the home card.
 * With coaching off the coach is quiet, so nothing waits on you.
 */
export function coachItems<P extends CoachPlan, A extends CoachAttention, M extends CoachMetric>(
  input: CoachItemsInput<P, A, M>,
): CoachItem<P, A, M>[] {
  const now = input.now ?? new Date();
  const { plans, state } = input;
  if (state && !masterOn(state)) return [];
  const active = plans.filter(
    (p) => !p.archivedAt && !p.deletedAt && (!p.finishingDate || new Date(p.finishingDate) >= now),
  );
  const planOf = (id?: string) => plans.find((p) => p.id === id);
  const items: CoachItem<P, A, M>[] = [];
  const atRiskAlerts: PlanAlert<P>[] = [];
  const checkinAlerts: PlanAlert<P>[] = [];
  for (const plan of active.filter((p) => planCoachingOn(state, p.id))) {
    const alert = planAlert({ plan, entries: input.entries, state, answeredMisses: input.answeredMisses, now });
    if (!alert) continue;
    if (alert.status === "at_risk") {
      atRiskAlerts.push(alert);
      continue;
    }
    checkinAlerts.push(alert);
  }
  if (checkinAlerts.length === 1) {
    items.push(alertItem<P, A, M>(checkinAlerts[0], now));
  } else if (checkinAlerts.length > 1) {
    const sorted = [...checkinAlerts].sort(
      (a, b) => checkinSeverity(b) - checkinSeverity(a) || b.quietDays - a.quietDays,
    );
    const batchPlans: CheckinPlanEntry<P>[] = sorted.map((a) => ({
      plan: a.plan,
      quietDays: a.quietDays,
      alert: a,
    }));
    const hasOffTrack = batchPlans.some((p) => p.alert.status === "off_track");
    items.push({
      kind: "checkin_batch",
      id: `checkin-batch:${batchPlans.map((p) => p.plan.id).sort().join(",")}`,
      title: checkinBatchTitle(batchPlans),
      label: batchPlans.map((p) => `${p.plan.emoji ?? ""} ${p.plan.goal}`.trim()).join(" · "),
      emoji: hasOffTrack ? "❌" : "⏳",
      at: now.toISOString(),
      plans: batchPlans,
      hasOffTrack,
    });
  }
  if (atRiskAlerts.length === 1) {
    items.push(alertItem<P, A, M>(atRiskAlerts[0], now));
  } else if (atRiskAlerts.length > 1) {
    const weekStartKey = getPlanWeekStartKey(now);
    const batchPlans: AtRiskPlanEntry<P>[] = atRiskAlerts.map((a) => ({
      plan: a.plan,
      needed: a.needed,
      daysLeft: a.daysLeft,
      doneDays: a.doneDays ?? 0,
      target: a.target ?? (a.plan.timesPerWeek ?? 0),
    }));
    items.push({
      kind: "at_risk_batch",
      id: `at-risk-batch:${weekStartKey}`,
      title: `${batchPlans.length} plans are at risk this week`,
      label: batchPlans.map((p) => `${p.plan.emoji ?? ""} ${p.plan.goal}`.trim()).join(" · "),
      emoji: "⚠️",
      at: now.toISOString(),
      plans: batchPlans,
      motivation: atRiskMotivationLine({
        planIds: batchPlans.map((p) => p.plan.id),
        weekStartKey,
      }),
      weekStartKey,
    });
  }
  for (const notice of state?.monitoring?.inactivityNotices ?? []) {
    if (notice.dismissedAt) continue;
    const plan = planOf(notice.planId);
    // If they already resumed a paused plan or restored an archived one, the notice is settled.
    if (notice.action === "paused" && plan && !plan.isPaused) continue;
    if (notice.action === "archived" && plan && !plan.archivedAt) continue;
    items.push({
      kind: "inactivity",
      id: `inactivity:${notice.id}`,
      title: notice.action === "paused" ? `Paused ${notice.planGoal}` : `Archived ${notice.planGoal}`,
      label: notice.action === "paused" ? "No logs for 2 weeks in a row" : "Paused and untouched for 2 weeks",
      emoji: notice.planEmoji ?? (notice.action === "paused" ? "⏸️" : "📦"),
      at: notice.createdAt,
      notice,
      plan,
    });
  }
  for (const request of state?.monitoring?.requests ?? []) {
    if (!request.requiresReply || request.resolvedAt || request.closedAt || request.kind === "nudge") continue;
    const plan = planOf(request.planIds[0]);
    items.push({
      kind: "request",
      id: `request:${request.id}`,
      title: requestTitle[request.kind] ?? "A question for you",
      label: plan ? plan.goal : "Coach",
      emoji: plan?.emoji ?? "💬",
      at: request.createdAt,
      request,
      plan,
    });
  }
  for (const check of Object.values(state?.checks ?? {})) {
    if (check.answeredAt || check.dismissedAt || Date.parse(check.dueAt) > now.getTime()) continue;
    const plan = planOf(check.planId);
    if (check.kind === "SESSION" && (!plan || isFlexiblePlan(plan, state?.supports[plan.id]))) continue;
    items.push({
      kind: "check",
      id: `check:${check.id}`,
      title: check.message,
      label: check.kind === "SESSION" ? "Check-in" : "Weekly check",
      emoji: plan?.emoji ?? "✅",
      at: check.dueAt,
      check,
      plan,
    });
  }
  for (const attention of input.attention) {
    items.push({
      kind: "attention",
      id: `attention:${attention.dedupeKey}`,
      title: attention.title,
      label: attention.planGoal,
      emoji: attention.planEmoji ?? "📋",
      at: attention.generatedAt,
      attention,
    });
  }
  if (input.metrics.length && !input.checkedInToday)
    items.push({
      kind: "checkin",
      id: "checkin",
      title: "How are you feeling today?",
      label: "Daily check-in",
      emoji: input.metrics[0].emoji,
      at: now.toISOString(),
      metrics: input.metrics,
    });
  // "What did you cover?" only when nothing else from the coach waits (the daily check-in aside), one plan at a time.
  if (!items.some((item) => item.kind !== "checkin"))
    for (const plan of active.filter((p) => planCoachingOn(state, p.id))) {
      const entry = coverageAsk({ plan, entries: input.entries, coverage: state?.coverage?.[plan.id], now });
      if (!entry) continue;
      items.push({
        kind: "coverage",
        id: `coverage:${plan.id}`,
        title: "What did you cover?",
        label: plan.goal,
        emoji: plan.emoji ?? "📚",
        at: new Date(entry.datetime).toISOString(),
        plan,
        entry,
      });
      break;
    }
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

// ---------- the plan page's two weeks ----------

export interface PlanDayCells<S, F, C> {
  key: string;
  isToday: boolean;
  isPast: boolean;
  /** Any of the plan's activities was logged that day. */
  logged: boolean;
  done: C[];
  scheduled: S[];
  flexible: F[];
}

/**
 * This week and next, Sunday first, from a plan-week projection. `entries` are the plan's own logs:
 * the projection leaves scheduled days out of its completed cells, so a logged session is marked here.
 */
export function planDays<S extends { dateKey: string }, F extends { dateKey: string }, C extends { dateKey: string }>(
  projection: {
    weekStartKey: string;
    todayKey: string;
    pastWeekCount?: number;
    weekCount?: number;
    scheduledSessions: S[];
    flexibleCells: F[];
    completedCells: C[];
  },
  entries: { datetime: DateValue }[] = [],
): PlanDayCells<S, F, C>[][] {
  const logged = new Set(entries.map((entry) => dayKey(entry.datetime)));
  const startWeek = -(projection.pastWeekCount ?? 0);
  const endWeek = projection.weekCount ?? 2;
  const weekIndices = Array.from({ length: Math.max(0, endWeek - startWeek) }, (_, i) => startWeek + i);
  return weekIndices.map((week) =>
    Array.from({ length: 7 }, (_, index) => {
      const key = addDaysToDateKey(projection.weekStartKey, week * 7 + index);
      return {
        key,
        isToday: key === projection.todayKey,
        isPast: key < projection.todayKey,
        logged: logged.has(key),
        done: projection.completedCells.filter((cell) => cell.dateKey === key),
        scheduled: projection.scheduledSessions.filter((session) => session.dateKey === key),
        flexible: projection.flexibleCells.filter((cell) => cell.dateKey === key),
      };
    }),
  );
}

/** What a day holds, in the order the detail card explains it. */
export function dayKind(day: { scheduled: unknown[]; done: unknown[]; flexible: unknown[] }) {
  if (day.scheduled.length) return "scheduled" as const;
  if (day.done.length) return "done" as const;
  if (day.flexible.length) return "flexible" as const;
  return "rest" as const;
}

// ---------- coming up ----------

/** A push the coach booked: a check-in on a named day or after a trip, or a "remind me tomorrow". */
export interface UpcomingCheckIn<P extends CoachPlan = CoachPlan> {
  plan: P;
  at: string;
  kind: NonNullable<CoachReminder["kind"]> | "reminder";
}

/**
 * What the coach will check on next, soonest first. A check-in leaves once it's sent, or once the
 * plan is logged after it was booked (the push is skipped then too).
 */
export function upcomingCheckIns<P extends CoachPlan>(input: {
  plans: P[];
  entries: CoachEntry[];
  state?: FollowThroughState;
  now?: Date;
}): UpcomingCheckIn<P>[] {
  const { now = new Date() } = input;
  const result: UpcomingCheckIn<P>[] = [];
  for (const reminder of input.state?.monitoring?.reminders ?? []) {
    if (reminder.sentAt || Date.parse(reminder.dueAt) <= now.getTime()) continue;
    const plan = input.plans.find((p) => p.id === reminder.planId && !p.archivedAt && !p.deletedAt);
    if (!plan) continue;
    // Older bookings have no time booked: like the push, a log in the 12 hours before counts.
    const booked = reminder.bookedAt ? Date.parse(reminder.bookedAt) : Date.parse(reminder.dueAt) - 12 * 3600000;
    const done = input.entries.some(
      (e) => !e.deletedAt && plan.activities.some((a) => a.id === e.activityId) && new Date(e.datetime).getTime() >= booked,
    );
    if (!done) result.push({ plan, at: reminder.dueAt, kind: reminder.kind ?? "reminder" });
  }
  return result.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** "Check-in today at 20:00" or "Reminder tomorrow at 09:00". */
export const upcomingTitle = (checkIn: Pick<UpcomingCheckIn, "at" | "kind">, now = new Date()) =>
  `${checkIn.kind === "reminder" ? "Reminder" : "Check-in"} ${checkInWhen(checkIn.at, now)}`;

/** "today at 20:00", "tomorrow at 09:00", "Thursday at 20:00", in the device's local time. */
export function checkInWhen(at: string, now = new Date()) {
  const when = new Date(at);
  const time = `${String(when.getHours()).padStart(2, "0")}:${String(when.getMinutes()).padStart(2, "0")}`;
  const days = daysBetween(now, when);
  const day = days === 0 ? "today" : days === 1 ? "tomorrow" : when.toLocaleDateString("en-US", { weekday: "long" });
  return `${day} at ${time}`;
}
