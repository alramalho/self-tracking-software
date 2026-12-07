import { test } from "node:test";
import assert from "node:assert/strict";
import { alertFact, coachItems, masterOn, planAlert, planCoachingOn, quietBatchFact, supportFor } from "../src/features/coach/model";

const now = new Date("2026-10-21T12:00:00Z"); // Wednesday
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
  ({ version: 1, enabled: true, pausedAt: null, supports: { p1: support("consistency") }, sessions: {}, checks: {}, monitoring: { requests: [], reviewed: {}, pausedPlanIds: [], outreachPaused: false }, ...over }) as never;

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

test("a coached plan with no recent logs has gone quiet when not cutting it close yet", () => {
  const entries = [{ id: "e", activityId: "run", datetime: "2026-10-13T08:00:00Z", userId: "u", quantity: 3, createdAt: "2026-10-13T08:00:00Z" }] as never;
  const alert = planAlert({ plan: plan({ timesPerWeek: 2 }), entries, state: state(), now })!;
  assert.equal(alert.status, "quiet");
  assert.equal(alertFact(alert), "8 days without a log");
});

test("tracking-only plans never go quiet, but a missed week still shows", () => {
  const tracking = state({ supports: { p1: support("tracking") } });
  assert.equal(planAlert({ plan: plan({ outlineType: "SPECIFIC" }), entries: [], state: tracking, now }), null);
  const missed = plan({ outlineType: "SPECIFIC", progress: { achievement: { streak: 5, missedLastWeek: { streakBefore: 6, streakAfter: 5, inARow: 1 } } } });
  const alert = planAlert({ plan: missed, entries: [], state: tracking, now })!;
  assert.equal(alert.status, "missed");
  assert.equal(alertFact(alert), "Streak 6 → 5");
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
  // Logged yesterday, so the plan isn't quiet: only last week's miss is waiting.
  const entries = [{ id: "e", activityId: "run", datetime: "2026-10-20T08:00:00Z", userId: "u", quantity: 3, createdAt: "2026-10-20T08:00:00Z" }] as never;
  const base = { plans: [missed], entries, state: state(), attention: [], metrics: [], checkedInToday: true, now };
  assert.equal(coachItems({ ...base, answeredMisses: [] }).length, 1);
  assert.equal(coachItems({ ...base, answeredMisses: ["p1"] }).length, 0);
});

test("answering the coach's nudge quiets a gone-quiet plan for a day", () => {
  const entries = [{ id: "e", activityId: "run", datetime: "2026-10-13T08:00:00Z", userId: "u", quantity: 3, createdAt: "2026-10-13T08:00:00Z" }] as never;
  const answered = state({
    monitoring: { requests: [{ id: "n", planIds: ["p1"], kind: "nudge", requiresReply: true, createdAt: "2026-10-20T08:00:00Z", resolvedAt: "2026-10-21T09:00:00Z" }], reviewed: {}, pausedPlanIds: [] },
  });
  // Once a week: quiet after 9 days, and not at risk until Friday (so Thursday checks the 24h nudge-quiet window).
  const once = plan({ timesPerWeek: 1 });
  const oldEntries = [{ id: "e", activityId: "run", datetime: "2026-10-12T08:00:00Z", userId: "u", quantity: 3, createdAt: "2026-10-12T08:00:00Z" }] as never;
  assert.equal(planAlert({ plan: once, entries: oldEntries, state: answered, now }), null);
  const later = new Date("2026-10-22T10:00:00Z");
  assert.equal(planAlert({ plan: once, entries: oldEntries, state: answered, now: later })?.status, "quiet");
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
  const entries = [{ id: "e", activityId: "run", datetime: "2026-10-13T08:00:00Z", userId: "u", quantity: 3, createdAt: "2026-10-13T08:00:00Z" }] as never;
  const quiet = state({
    monitoring: { requests: [], reviewed: {}, pausedPlanIds: [], quiet: { p1: { until: "2026-10-25", why: "away", at: "2026-10-21T09:00:00Z" } } },
  });
  assert.equal(planAlert({ plan: plan(), entries, state: quiet, now }), null);
  assert.equal(planAlert({ plan: plan(), entries, state: quiet, now: new Date("2026-10-25T20:00:00Z") }), null);
  // Back on the 25th: the coach checks in the morning of the 26th, and nothing else asks until the 28th.
  assert.equal(planAlert({ plan: plan(), entries, state: quiet, now: new Date("2026-10-26T10:00:00Z") }), null);
  assert.equal(planAlert({ plan: plan({ timesPerWeek: 2 }), entries, state: quiet, now: new Date("2026-10-27T20:00:00Z") }), null);
  assert.equal(planAlert({ plan: plan({ timesPerWeek: 2 }), entries, state: quiet, now: new Date("2026-10-28T10:00:00Z") })?.status, "quiet");
});

test("multiple at-risk plans batch into one calm Coach tab item with a motivation line", () => {
  const p1 = plan({ id: "p1", goal: "Run", emoji: "🏃", timesPerWeek: 3, activities: [run] });
  const readAct = { id: "read", title: "Reading", emoji: "📖", measure: "pages" };
  const p2 = plan({ id: "p2", goal: "Read", emoji: "📖", timesPerWeek: 3, activities: [readAct] });
  // Logged 3 days ago (Sun Oct 18 -> wait, logged Sat Oct 17 so not slipping, 0 this week on Wed -> at_risk!)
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

  // Once resumed, the notice leaves the list automatically.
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

test("multiple gone-quiet plans bundle into one Coach tab item sorted quietest first, while one stays unbundled", () => {
  const gymAct = { id: "gym", title: "Gym", emoji: "💪", measure: "sessions" };
  const medAct = { id: "med", title: "Meditate", emoji: "🧘", measure: "minutes" };
  const zhAct = { id: "zh", title: "Chinese", emoji: "🇨🇳", measure: "minutes" };
  // Use timesPerWeek: 2 on Wednesday so plans are quiet (not at_risk yet).
  const pGym = plan({ id: "p-gym", goal: "train 4 times a week", emoji: "💪", timesPerWeek: 2, activities: [gymAct] });
  const pMed = plan({ id: "p-med", goal: "Meditate 4x weekly", emoji: "🧘", timesPerWeek: 2, activities: [medAct] });
  const pZh = plan({ id: "p-zh", goal: "Conversational Chinese", emoji: "🇨🇳", timesPerWeek: 2, activities: [zhAct] });
  const entries = [
    { id: "e1", activityId: "gym", datetime: "2026-10-12T10:00:00Z", userId: "u", quantity: 1, createdAt: "2026-10-12T10:00:00Z" },
    { id: "e2", activityId: "med", datetime: "2026-10-13T10:00:00Z", userId: "u", quantity: 15, createdAt: "2026-10-13T10:00:00Z" },
    { id: "e3", activityId: "zh", datetime: "2026-10-14T10:00:00Z", userId: "u", quantity: 20, createdAt: "2026-10-14T10:00:00Z" },
  ] as never;
  const s = state({
    supports: {
      "p-gym": support("consistency", "p-gym"),
      "p-med": support("consistency", "p-med"),
      "p-zh": support("consistency", "p-zh"),
    },
  });

  // Single quiet plan stays unbundled.
  const single = coachItems({ plans: [pGym], entries, state: s, attention: [], metrics: [], checkedInToday: true, answeredMisses: [], now });
  assert.equal(single.length, 1);
  assert.equal(single[0].kind, "alert");

  // Multiple quiet plans bundle into one row.
  const bundled = coachItems({ plans: [pZh, pMed, pGym], entries, state: s, attention: [], metrics: [], checkedInToday: true, answeredMisses: [], now });
  assert.equal(bundled.length, 1);
  assert.equal(bundled[0].kind, "quiet_batch");
  if (bundled[0].kind === "quiet_batch") {
    assert.equal(bundled[0].title, "3 plans have gone quiet");
    assert.deepEqual(bundled[0].plans.map((p) => (p.plan as { id: string }).id), ["p-gym", "p-med", "p-zh"]);
    assert.equal(quietBatchFact(bundled[0].plans), "7–9 days without a log");
    assert.equal(quietBatchFact([{ quietDays: 4 }, { quietDays: 4 }]), "4 days without a log");
  }
});
