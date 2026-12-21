import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPlanWeekProjection, pastWeekCountFor } from "@tsw/prisma/plan-week";
import { homeDays, homeProgress, tileRows, weeksRangeLabel } from "@tsw/prisma/home-todo";

const now = new Date("2026-10-21T12:00:00Z"); // a Wednesday
const run = { id: "run", title: "Running", emoji: "🏃", measure: "km" };
const read = { id: "read", title: "Reading", emoji: "📚", measure: "pages" };
const runPlan = {
  id: "runs",
  goal: "Run a 10K",
  emoji: "🏃",
  outlineType: "SPECIFIC",
  activities: [run],
  sessions: [
    { id: "s1", date: "2026-10-20", activityId: "run", quantity: 3 },
    { id: "s2", date: "2026-10-21", activityId: "run", quantity: 5 },
    { id: "s3", date: "2026-10-28", activityId: "run", quantity: 6 },
  ],
};
const readPlan = { id: "reads", goal: "Read more", emoji: "📖", outlineType: "TIMES_PER_WEEK", timesPerWeek: 3, activities: [read], sessions: [] };

function days(entries: { activityId: string; datetime: string }[] = []) {
  const plans = [runPlan, readPlan];
  const projection = buildPlanWeekProjection({ plans, entries, now, weekCount: 2 });
  return homeDays({ projection, plans, entries }).flat();
}
const on = (all: ReturnType<typeof days>, key: string) => all.find((day) => day.key === key)!;

test("the homepage shows this week and next across every plan, Sunday first", () => {
  const all = days();
  assert.equal(all.length, 14);
  assert.equal(all[0].key, "2026-10-18");
  assert.equal(all.find((day) => day.isToday)?.key, "2026-10-21");
  assert.deepEqual(
    on(all, "2026-10-28").items.filter((item) => item.planId === "runs").map((item) => [item.kind, item.quantity]),
    [["scheduled", 6]],
  );
});

test("a logged session reads as done, and what is left comes first", () => {
  const all = days([
    { activityId: "run", datetime: "2026-10-20T07:00:00Z" },
    { activityId: "read", datetime: "2026-10-21T08:00:00Z" },
  ]);
  assert.deepEqual(on(all, "2026-10-20").items.map((item) => item.kind), ["done"]);
  const today = on(all, "2026-10-21").items;
  assert.equal(today[0].kind, "scheduled");
  assert.equal(today[0].title, "Running");
  assert.ok(today.some((item) => item.planId === "reads" && item.kind === "done"));
});

test("a weekly-target plan offers open slots with how many are left", () => {
  const slot = days()
    .flatMap((day) => day.items)
    .find((item) => item.planId === "reads" && item.kind === "flexible");
  assert.equal(slot?.planGoal, "Read more");
  assert.equal(slot?.remaining, 3);
});

const gym = { id: "gym", title: "gym", emoji: "🏋️", measure: "sessions" };
const swim = { id: "swim", title: "Swimming", emoji: "🏊", measure: "sessions" };
const exercise = (sessions: { id: string; date: string; activityId: string }[] = []) => ({
  id: "exercise", goal: "Exercise 4 days a week", emoji: "💪", outlineType: "TIMES_PER_WEEK", timesPerWeek: 4,
  activities: [gym, swim], sessions,
});
const flexible = (plan: ReturnType<typeof exercise>, practice: Parameters<typeof homeDays>[0]["practice"] = []) => {
  const projection = buildPlanWeekProjection({ plans: [plan], entries: [], now, weekCount: 2 });
  return homeDays({ projection, plans: [plan], entries: [], practice }).flat().flatMap((day) => day.items);
};

test("an open slot in a plan of several activities shows the plan, not one of its activities", () => {
  const slot = flexible(exercise()).find((item) => item.kind === "flexible")!;
  assert.deepEqual([slot.title, slot.emoji, slot.anyActivity], ["Exercise 4 days a week", "💪", true]);
  // A one-activity plan's slot is that activity.
  const reading = days().flatMap((day) => day.items).find((item) => item.planId === "reads" && item.kind === "flexible")!;
  assert.deepEqual([reading.title, reading.anyActivity], ["Reading", undefined]);
});

test("a day the plan or the coach gives one activity shows that activity", () => {
  const pinned = flexible(exercise([{ id: "p1", date: "2026-10-22", activityId: "swim" }])).find(
    (item) => item.id.endsWith("2026-10-22") && item.kind === "flexible",
  )!;
  assert.deepEqual([pinned.title, pinned.emoji, pinned.anyActivity], ["Swimming", "🏊", undefined]);
  const coached = flexible(exercise(), [
    { id: "c1", planId: "exercise", activityId: "swim", date: "2026-10-21", time: "18:00", outcome: "PLANNED" },
  ]).find((item) => item.sessionId === "c1")!;
  assert.deepEqual([coached.title, coached.emoji, coached.activityId, coached.anyActivity], ["Swimming", "🏊", "swim", false]);
});

test("a coach practice session joins its plan's day with a time, or adds the day", () => {
  const plans = [runPlan, readPlan];
  const projection = buildPlanWeekProjection({ plans, entries: [], now, weekCount: 2 });
  const practice = [
    { id: "existing:s2", planId: "runs", activityId: "run", date: "2026-10-21", time: "18:00", outcome: "UNCONFIRMED" },
    { id: "rec-1", planId: "reads", activityId: "read", date: "2026-10-23", time: "07:30", outcome: "UNCONFIRMED" },
    { id: "rec-2", planId: "reads", activityId: "read", date: "2026-10-20", time: null, outcome: "DONE" },
  ];
  const all = homeDays({ projection, plans, entries: [], practice }).flat();
  const runToday = on(all, "2026-10-21").items.filter((item) => item.planId === "runs");
  assert.deepEqual(runToday.map((item) => [item.kind, item.sessionId, item.time]), [["scheduled", "existing:s2", "18:00"]]);
  const readFriday = on(all, "2026-10-23").items.find((item) => item.planId === "reads");
  assert.deepEqual([readFriday?.kind, readFriday?.time], ["scheduled", "07:30"]);
  assert.equal(on(all, "2026-10-20").items.find((item) => item.planId === "reads")?.kind, "done");
});

test("under the two weeks, each plan shows this week's sessions and its streak towards the next badge", () => {
  const plans = [
    { ...runPlan, progress: { achievement: { streak: 2 } } },
    { ...readPlan, progress: { achievement: { streak: 5 } } },
  ];
  const entries = [{ activityId: "read", datetime: "2026-10-19T09:00:00Z" }];
  const projection = buildPlanWeekProjection({ plans, entries, now, weekCount: 2 });
  const rows = homeProgress({ projection, plans, entries });
  assert.deepEqual(
    rows.map((row) => [row.planId, row.week, row.streak]),
    [
      ["runs", { done: 0, target: 2, status: "on_track" }, { stage: "Habit", value: 2, target: 4 }],
      ["reads", { done: 1, target: 3, status: "on_track" }, { stage: "Lifestyle", value: 5, target: 9 }],
    ],
  );
});

test("homeProgress reflects at_risk, off_track, and creation-week protection", () => {
  const oldAtRisk = { ...readPlan, id: "p-risk", createdAt: "2026-09-01T00:00:00Z", timesPerWeek: 3 };
  const oldOffTrack = { ...readPlan, id: "p-off", createdAt: "2026-09-01T00:00:00Z", timesPerWeek: 5 };
  const brandNew = { ...readPlan, id: "p-new", createdAt: "2026-10-21T08:00:00Z", timesPerWeek: 5 };
  const plans = [oldAtRisk, oldOffTrack, brandNew];
  const projection = buildPlanWeekProjection({ plans, entries: [], now, weekCount: 2 });
  const rows = homeProgress({ projection, plans, entries: [] });
  assert.deepEqual(
    rows.map((row) => [row.planId, row.week.status]),
    [
      ["p-risk", "at_risk"],
      ["p-off", "off_track"],
      ["p-new", "on_track"],
    ],
  );
});

test("a plan with nothing this week stays out of the summary", () => {
  const idle = { ...runPlan, id: "idle", sessions: [{ id: "s9", date: "2026-11-30", activityId: "run", quantity: 1 }] };
  const projection = buildPlanWeekProjection({ plans: [idle], entries: [], now, weekCount: 2 });
  assert.deepEqual(homeProgress({ projection, plans: [idle], entries: [] }), []);
});

test("a day tile pairs bare icons on one row and keeps amounts on their own", () => {
  const item = (id: string, kind: "scheduled" | "flexible" | "done", quantity?: number) =>
    ({ id, planId: id, planGoal: "", activityId: id, title: id, emoji: "•", kind, quantity });
  const busy = [item("zh", "scheduled", 35), item("train", "flexible"), item("calm", "flexible"), item("run", "done"), item("read", "done")];
  const { rows, hidden } = tileRows(busy);
  assert.deepEqual(rows.map((row) => row.map((i) => i.id)), [["zh"], ["train", "calm"], ["run", "read"]]);
  assert.equal(hidden, 0);

  const amounts = [item("a", "scheduled", 1), item("b", "scheduled", 2), item("c", "scheduled", 3), item("d", "flexible")];
  assert.deepEqual(tileRows(amounts), { rows: [[amounts[0]], [amounts[1]], [amounts[2]]], hidden: 1 });

  // A run planned without an amount is a bare icon too.
  assert.equal(tileRows([item("run", "scheduled"), item("calm", "flexible")]).rows.length, 1);
});

test("pastWeekCount loads past weeks before this week without shifting weekStartKey or homeProgress", () => {
  const pastPlan = {
    ...runPlan,
    sessions: [
      { id: "s0", date: "2026-10-06", activityId: "run", quantity: 4 },
      ...runPlan.sessions,
    ],
  };
  const entries = [
    { activityId: "run", datetime: "2026-10-06T07:00:00Z" },
    { activityId: "read", datetime: "2026-10-12T08:00:00Z" },
    { activityId: "read", datetime: "2026-10-19T09:00:00Z" },
  ];
  const plans = [pastPlan, readPlan];
  const projection = buildPlanWeekProjection({ plans, entries, now, weekCount: 2, pastWeekCount: 3 });
  assert.equal(projection.weekStartKey, "2026-10-18");

  const weeks = homeDays({ projection, plans, entries });
  assert.equal(weeks.length, 5);
  assert.equal(weeks[0][0].key, "2026-09-27");
  assert.equal(weeks[3][0].key, "2026-10-18");
  assert.equal(weeks[4][6].key, "2026-10-31");

  const all = weeks.flat();
  assert.equal(on(all, "2026-10-06").isPast, true);
  assert.deepEqual(on(all, "2026-10-06").items.map((item) => item.kind), ["done"]);
  assert.deepEqual(on(all, "2026-10-12").items.map((item) => [item.planId, item.kind]), [["reads", "done"]]);
  // Past weeks of a times-per-week plan do not invent unlogged flexible slots.
  assert.equal(
    weeks
      .slice(0, 3)
      .flat()
      .some((day) => day.items.some((item) => item.kind === "flexible")),
    false,
  );

  // This week's summary stays anchored on week 0.
  const rows = homeProgress({ projection, plans, entries });
  assert.equal(rows.find((r) => r.planId === "reads")?.week.done, 1);
});

test("pastWeekCountFor scales from minWeeks up to maxWeeks based on plan and entry history", () => {
  assert.equal(pastWeekCountFor({ plans: [{ createdAt: now }], entries: [], now }), 4);
  assert.equal(
    pastWeekCountFor({
      plans: [{ createdAt: "2026-08-18T12:00:00Z" }],
      entries: [],
      now,
    }),
    9,
  );
  assert.equal(
    pastWeekCountFor({
      plans: [{ createdAt: "2024-01-01T12:00:00Z" }],
      entries: [],
      now,
    }),
    26,
  );
});

test("weeksRangeLabel formats same-month, cross-month, and cross-year week spans cleanly", () => {
  const day = (key: string) => ({ key, isToday: false, isPast: false, items: [] });
  assert.equal(weeksRangeLabel([[day("2026-10-04"), day("2026-10-10")], [day("2026-10-11"), day("2026-10-17")]], "2026-10-21"), "Oct");
  assert.equal(weeksRangeLabel([[day("2026-10-25"), day("2026-10-31")], [day("2026-11-01"), day("2026-11-07")]], "2026-10-21"), "Oct – Nov");
  assert.equal(weeksRangeLabel([[day("2025-12-21"), day("2025-12-27")], [day("2025-12-28"), day("2026-01-03")]], "2026-01-05"), "Dec 2025 – Jan 2026");
  assert.equal(weeksRangeLabel([[day("2025-11-02"), day("2025-11-08")], [day("2025-11-09"), day("2025-11-15")]], "2026-01-05"), "Nov 2025");
});
