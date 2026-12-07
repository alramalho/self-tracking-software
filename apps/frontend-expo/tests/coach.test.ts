import { test } from "node:test";
import assert from "node:assert/strict";
import {
  alertFact,
  alertTitle,
  checkinBatchFact,
  checkinPlanTag,
  coachItems,
  masterOn,
  planAlert,
  planBannerCopy,
  planCoachingOn,
  supportFor,
} from "../src/features/coach/model";

const now = new Date("2026-10-21T12:00:00Z"); // Wednesday (week Sun Oct 18 .. Sat Oct 24)
const run = { id: "run", title: "Running", emoji: "🏃", measure: "km" };
const plan = (over: Record<string, unknown> = {}) =>
  ({
    id: "p1",
    goal: "Run a 10K",
    emoji: "🏃",
    outlineType: "TIMES_PER_WEEK",
    timesPerWeek: 3,
    activities: [run],
    sessions: [],
    createdAt: "2026-09-01T00:00:00Z",
    ...over,
  }) as never;
const support = (role: "tracking" | "consistency" | "training", planId = "p1") =>
  ({
    planId,
    coaching: { role, followUps: false, dataAccess: { workouts: false, sleep: false } },
    preferences: { coaching: role !== "tracking", weeklyReview: false },
  }) as never;
const state = (over: Record<string, unknown> = {}) =>
  ({
    version: 1,
    enabled: true,
    pausedAt: null,
    supports: { p1: support("consistency") },
    sessions: {},
    checks: {},
    monitoring: { requests: [], reviewed: {}, pausedPlanIds: [], outreachPaused: false },
    ...over,
  }) as never;

test("the master switch follows the coach's pause, not each plan", () => {
  assert.equal(masterOn(state()), true);
  assert.equal(masterOn(state({ monitoring: { requests: [], reviewed: {}, pausedPlanIds: [], outreachPaused: true } })), false);
  assert.equal(masterOn(state({ pausedAt: "2026-10-01" })), false);
  assert.equal(masterOn(undefined), false);
});

test("a plan's switch keeps its own choice and maps to a coaching role", () => {
  assert.equal(planCoachingOn(state(), "p1"), true);
  assert.equal(planCoachingOn(state({ supports: { p1: support("tracking") } }), "p1"), false);
  const off = supportFor(state(), plan(), false);
  assert.equal(off.support.coaching?.role, "tracking");
  const on = supportFor(state({ supports: { p1: support("tracking") } }), plan({ orientation: "OUTCOME" }), true);
  assert.equal(on.support.coaching?.role, "training");
  assert.equal(on.support.coaching?.followUps, true);
  assert.equal(on.support.preferences.coaching, true);
});

test("turning a coach-paused plan back on also resumes it", () => {
  const paused = state({ supports: { p1: support("tracking") }, monitoring: { requests: [], reviewed: {}, pausedPlanIds: ["p1"] } });
  assert.equal(supportFor(paused, plan(), true).resume, true);
  assert.equal(supportFor(paused, plan(), false).resume, false);
});

test("on-track plan with no missed week produces no false-positive quiet alert", () => {
  // 2x/week on Wednesday (4 open days left, 2 spare) and did not miss last week -> comfortably on track.
  const entries = [{ id: "e", activityId: "run", datetime: "2026-10-13T08:00:00Z", userId: "u", quantity: 3, createdAt: "2026-10-13T08:00:00Z" }] as never;
  assert.equal(planAlert({ plan: plan({ timesPerWeek: 2 }), entries, state: state(), now }), null);
});

test("off-track plan surfaces on both Coach tab and Plan banner, and combines unaddressed last week failure", () => {
  const monday = new Date("2026-12-07T14:00:00Z"); // Monday (week Sun Dec 6 .. Sat Dec 12)
  const zhAct = { id: "zh", title: "Chinese practice", emoji: "🗣️", measure: "min" };
  // 7x/week missed Sunday -> 0 of 7 with 6 open days left = off_track this week.
  // Also missed last week (0 of 7) and unaddressed.
  const zhBoth = plan({
    id: "zh",
    goal: "Conversational Chinese",
    emoji: "🇨🇳",
    timesPerWeek: 7,
    activities: [zhAct],
    progress: { achievement: { streak: 0, missedLastWeek: { streakBefore: 1, streakAfter: 0, inARow: 1, done: 0, target: 7 } } },
  });
  const s = state({ supports: { zh: support("consistency", "zh") } });
  const alert = planAlert({ plan: zhBoth, entries: [], state: s, now: monday })!;
  assert.equal(alert.status, "off_track");
  assert.equal(alert.weekStatus, "off_track");
  assert.ok(alert.missed);
  assert.equal(alertTitle(alert), "Conversational Chinese is off track again");
  assert.equal(alertFact(alert), "0 last week · 0 of 7 this week");
  assert.deepEqual(planBannerCopy(alert), {
    title: "Off track again · 0 of 7",
    subtitle: "0 last week · Tap to check in or pause",
  });
  // Appears in Coach tab too!
  const items = coachItems({ plans: [zhBoth], entries: [], state: s, attention: [], metrics: [], checkedInToday: true, answeredMisses: [], now: monday });
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, "alert");
  assert.equal(items[0].title, "Conversational Chinese is off track again");

  // Once last week's miss was addressed (e.g. via missedWeeks), feedback reflects ONLY this week's failure.
  const addressedLastWeek = state({
    supports: { zh: support("consistency", "zh") },
    missedWeeks: { zh: { week: "2026-11-29", reason: "busy", days: [], answeredAt: "2026-12-07T08:00:00Z" } },
  });
  const thisWeekOnly = planAlert({ plan: zhBoth, entries: [], state: addressedLastWeek, now: monday })!;
  assert.equal(thisWeekOnly.status, "off_track");
  assert.equal(thisWeekOnly.missed, null);
  assert.equal(alertTitle(thisWeekOnly), "Conversational Chinese is off track this week");
  assert.equal(alertFact(thisWeekOnly), "0 of 7 sessions this week");
});

test("missed last week combined with at-risk this week preserves both weeks", () => {
  const missedAndRisk = plan({
    timesPerWeek: 3,
    progress: { achievement: { streak: 2, missedLastWeek: { streakBefore: 3, streakAfter: 2, inARow: 1, done: 1, target: 3 } } },
  });
  const alert = planAlert({ plan: missedAndRisk, entries: [], state: state(), now })!;
  assert.equal(alert.status, "missed");
  assert.equal(alert.weekStatus, "at_risk");
  assert.equal(alertFact(alert), "1 of 3 last week · 3 left, 4d to go");
  assert.equal(planBannerCopy(alert).title, "Missed last week · 3 left, 4d to go");
});

test("logging today immediately clears at-risk, and completing this week clears alerts", () => {
  // On Wednesday (4 open days), 3x/week with 0 done is at_risk.
  assert.equal(planAlert({ plan: plan({ timesPerWeek: 3 }), entries: [], state: state(), now })?.status, "at_risk");
  // Logging today clears at_risk immediately.
  const loggedToday = [{ id: "e-today", activityId: "run", datetime: "2026-10-21T09:00:00Z", userId: "u", quantity: 5, createdAt: "2026-10-21T09:00:00Z" }] as never;
  assert.equal(planAlert({ plan: plan({ timesPerWeek: 3 }), entries: loggedToday, state: state(), now }), null);
  // Completing this week also clears an unaddressed missedLastWeek.
  const missedLast = plan({
    timesPerWeek: 1,
    progress: { achievement: { streak: 1, missedLastWeek: { streakBefore: 2, streakAfter: 1, inARow: 1, done: 0, target: 1 } } },
  });
  assert.equal(planAlert({ plan: missedLast, entries: loggedToday, state: state(), now }), null);
});

test("the Recent list holds alerts, open questions, checks and today's check-in", () => {
  const s = state({
    monitoring: {
      requests: [
        { id: "r1", planIds: ["p1"], kind: "conversation", requiresReply: true, createdAt: "2026-10-20T10:00:00Z", chatId: "c", messageId: "m" },
        { id: "r2", planIds: ["p1"], kind: "review", requiresReply: true, createdAt: "2026-10-19T10:00:00Z", resolvedAt: "2026-10-19T11:00:00Z" },
      ],
      reviewed: {},
      pausedPlanIds: [],
    },
  });
  const items = coachItems({
    plans: [plan()],
    entries: [],
    state: s,
    attention: [],
    metrics: [{ id: "energy", title: "Energy", emoji: "⚡" }],
    checkedInToday: false,
    answeredMisses: [],
    now,
  });
  const kinds = items.map((i) => i.kind).sort();
  assert.deepEqual(kinds, ["alert", "checkin", "request"]);
  assert.equal(items.find((i) => i.kind === "request")?.title, "A question for you");
});

test("an answered missed week leaves the list", () => {
  const missed = plan({ outlineType: "SPECIFIC", progress: { achievement: { streak: 5, missedLastWeek: { streakBefore: 6, streakAfter: 5, inARow: 1 } } } });
  const entries = [{ id: "e", activityId: "run", datetime: "2026-10-20T08:00:00Z", userId: "u", quantity: 3, createdAt: "2026-10-20T08:00:00Z" }] as never;
  const base = { plans: [missed], entries, state: state(), attention: [], metrics: [], checkedInToday: true, now };
  assert.equal(coachItems({ ...base, answeredMisses: [] }).length, 1);
  assert.equal(coachItems({ ...base, answeredMisses: ["p1"] }).length, 0);
});

test("with coaching off, or a plan just tracked, the coach has nothing waiting", () => {
  const missed = plan({ outlineType: "SPECIFIC", progress: { achievement: { streak: 5, missedLastWeek: { streakBefore: 6, streakAfter: 5, inARow: 1 } } } });
  const base = { plans: [missed], entries: [], attention: [], metrics: [{ id: "energy", title: "Energy", emoji: "⚡" }], checkedInToday: false, answeredMisses: [], now };
  const off = state({ monitoring: { requests: [], reviewed: {}, pausedPlanIds: [], outreachPaused: true } });
  assert.deepEqual(coachItems({ ...base, state: off }), []);
  const tracked = coachItems({ ...base, state: state({ supports: { p1: support("tracking") } }) });
  assert.deepEqual(tracked.map((i) => i.kind), ["checkin"]);
});

test("a plan the coach was told to leave quiet shows no alert until two days after the return check-in", () => {
  const missed = plan({
    timesPerWeek: 3,
    progress: { achievement: { streak: 0, missedLastWeek: { streakBefore: 1, streakAfter: 0, inARow: 1, done: 0, target: 3 } } },
  });
  const quiet = state({
    monitoring: { requests: [], reviewed: {}, pausedPlanIds: [], quiet: { p1: { until: "2026-10-25", why: "away", at: "2026-10-15T09:00:00Z" } } },
  });
  assert.equal(planAlert({ plan: missed, entries: [], state: quiet, now }), null);
  assert.equal(planAlert({ plan: missed, entries: [], state: quiet, now: new Date("2026-10-25T20:00:00Z") }), null);
  assert.equal(planAlert({ plan: missed, entries: [], state: quiet, now: new Date("2026-10-26T10:00:00Z") }), null);
  assert.equal(planAlert({ plan: missed, entries: [], state: quiet, now: new Date("2026-10-27T20:00:00Z") }), null);
  // Wednesday Oct 28 (4 open days left for 3x/week -> at_risk): quiet has expired so alert resumes.
  assert.equal(planAlert({ plan: plan({ timesPerWeek: 3 }), entries: [], state: quiet, now: new Date("2026-10-28T10:00:00Z") })?.status, "at_risk");
});

test("multiple at-risk plans batch into one calm Coach tab item with a motivation line", () => {
  const p1 = plan({ id: "p1", goal: "Run", emoji: "🏃", timesPerWeek: 3, activities: [run] });
  const readAct = { id: "read", title: "Reading", emoji: "📖", measure: "pages" };
  const p2 = plan({ id: "p2", goal: "Read", emoji: "📖", timesPerWeek: 3, activities: [readAct] });
  const entries = [
    { id: "e1", activityId: "run", datetime: "2026-10-17T18:00:00Z", userId: "u", quantity: 3, createdAt: "2026-10-17T18:00:00Z" },
    { id: "e2", activityId: "read", datetime: "2026-10-17T18:00:00Z", userId: "u", quantity: 20, createdAt: "2026-10-17T18:00:00Z" },
  ] as never;
  const s = state({ supports: { p1: support("consistency", "p1"), p2: support("consistency", "p2") } });
  const items = coachItems({ plans: [p1, p2], entries, state: s, attention: [], metrics: [], checkedInToday: true, answeredMisses: [], now });
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, "at_risk_batch");
  if (items[0].kind === "at_risk_batch") {
    assert.equal(items[0].plans.length, 2);
    assert.ok(items[0].motivation.length > 20);
  }
});

test("auto-paused inactivity notices appear in Coach tab until dismissed or plan resumed", () => {
  const pausedPlan = plan({ id: "p1", isPaused: true });
  const notice = {
    id: "paused:p1:2026-10-18",
    planId: "p1",
    planGoal: "Run a 10K",
    planEmoji: "🏃",
    action: "paused" as const,
    reason: "No activity for 2 weeks in a row",
    createdAt: "2026-10-18T10:00:00Z",
  };
  const s = state({ monitoring: { requests: [], reviewed: {}, pausedPlanIds: [], inactivityNotices: [notice] } });
  const items = coachItems({ plans: [pausedPlan], entries: [], state: s, attention: [], metrics: [], checkedInToday: true, answeredMisses: [], now });
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, "inactivity");

  const resumed = coachItems({
    plans: [plan({ id: "p1", isPaused: false })],
    entries: [{ id: "e", activityId: "run", datetime: "2026-10-21T08:00:00Z", userId: "u", quantity: 3, createdAt: "2026-10-21T08:00:00Z" }] as never,
    state: s,
    attention: [],
    metrics: [],
    checkedInToday: true,
    answeredMisses: [],
    now,
  });
  assert.equal(resumed.some((i) => i.kind === "inactivity"), false);
});

test("multiple slipped/failed plans bundle into one checkin_batch sorted by severity with clear per-plan tags", () => {
  const monday = new Date("2026-12-07T14:00:00Z"); // Monday
  const gymAct = { id: "gym", title: "Gym", emoji: "💪", measure: "sessions" };
  const medAct = { id: "med", title: "Meditate", emoji: "🧘", measure: "minutes" };
  const zhAct = { id: "zh", title: "Chinese", emoji: "🇨🇳", measure: "minutes" };
  const missedZero = (target: number) => ({
    achievement: { streak: 0, missedLastWeek: { streakBefore: 1, streakAfter: 0, inARow: 1, done: 0, target } },
  });
  const pGym = plan({ id: "p-gym", goal: "train 4 times a week", emoji: "💪", timesPerWeek: 4, activities: [gymAct], progress: missedZero(4) });
  const pMed = plan({ id: "p-med", goal: "Meditate 4x weekly", emoji: "🧘", timesPerWeek: 4, activities: [medAct], progress: missedZero(4) });
  // 7x/week on Monday -> off_track this week AND missed last week!
  const pZh = plan({ id: "p-zh", goal: "Conversational Chinese", emoji: "🇨🇳", timesPerWeek: 7, activities: [zhAct], progress: missedZero(7) });
  const entries = [
    { id: "e1", activityId: "gym", datetime: "2026-11-28T10:00:00Z", userId: "u", quantity: 1, createdAt: "2026-11-28T10:00:00Z" },
    { id: "e2", activityId: "med", datetime: "2026-11-29T10:00:00Z", userId: "u", quantity: 15, createdAt: "2026-11-29T10:00:00Z" },
    { id: "e3", activityId: "zh", datetime: "2026-11-30T10:00:00Z", userId: "u", quantity: 20, createdAt: "2026-11-30T10:00:00Z" },
  ] as never;
  const s = state({
    supports: {
      "p-gym": support("consistency", "p-gym"),
      "p-med": support("consistency", "p-med"),
      "p-zh": support("consistency", "p-zh"),
    },
  });

  // Single failed plan stays unbundled.
  const single = coachItems({ plans: [pZh], entries, state: s, attention: [], metrics: [], checkedInToday: true, answeredMisses: [], now: monday });
  assert.equal(single.length, 1);
  assert.equal(single[0].kind, "alert");
  assert.equal(single[0].title, "Conversational Chinese is off track again");

  // 1 off-track + 2 missed bundle into one checkin_batch sorted with off-track first!
  const bundled = coachItems({ plans: [pGym, pMed, pZh], entries, state: s, attention: [], metrics: [], checkedInToday: true, answeredMisses: [], now: monday });
  assert.equal(bundled.length, 1);
  assert.equal(bundled[0].kind, "checkin_batch");
  if (bundled[0].kind === "checkin_batch") {
    assert.equal(bundled[0].hasOffTrack, true);
    assert.equal(bundled[0].title, "1 off track · 2 missed");
    assert.deepEqual(bundled[0].plans.map((p) => (p.plan as { id: string }).id), ["p-zh", "p-gym", "p-med"]);
    assert.equal(checkinPlanTag(bundled[0].plans[0].alert), "Off track again");
    assert.equal(checkinPlanTag(bundled[0].plans[1].alert), "0 last wk");
    assert.equal(checkinBatchFact(bundled[0].plans), "7–9 days without a log");
  }
});
