import test from "node:test";
import assert from "node:assert/strict";
import {
  buildUnifiedProfileSummary,
  computePlanPace,
} from "@tsw/prisma/profile-pace";

const entry = (id: string, activityId: string, datetime: string) => ({
  id,
  activityId,
  datetime,
});

const now = new Date("2026-12-04T10:30:00");

test("long-running plan averages distinct logged days over the past 4 weeks", () => {
  const plan = {
    id: "train",
    createdAt: "2024-10-17T23:45:00",
    outlineType: "TIMES_PER_WEEK",
    timesPerWeek: 4,
    activities: [{ id: "gym" }, { id: "run" }],
  };
  const entries = [
    entry("1", "gym", "2026-11-07T09:00:00"),
    entry("2", "run", "2026-11-07T18:00:00"), // same day -> still 1 day
    entry("3", "gym", "2026-11-11T09:00:00"),
    entry("4", "run", "2026-11-14T09:00:00"),
    entry("5", "gym", "2026-11-18T09:00:00"),
    entry("6", "gym", "2026-11-21T09:00:00"),
    entry("7", "run", "2026-11-25T09:00:00"),
    entry("8", "gym", "2026-11-30T09:00:00"),
    entry("9", "run", "2026-12-02T09:00:00"),
    entry("10", "gym", "2026-12-03T09:00:00"),
    entry("old", "gym", "2026-10-01T09:00:00"), // outside 28-day window
  ];

  const pace = computePlanPace(plan, entries, now);
  assert.equal(pace.mode, "average");
  assert.equal(pace.daysLogged, 9);
  assert.equal(pace.windowDays, 28);
  assert.equal(pace.weeklyAverage, 2.3);
  assert.equal(pace.valueLabel, "2.3");
  assert.equal(pace.unitLabel, "/wk");
  assert.equal(pace.windowLabel, "Past 4 wks");
});

test("two-week-old plan uses elapsed days since plan creation instead of diluting over 4 weeks", () => {
  const plan = {
    id: "chinese",
    createdAt: "2026-11-18T12:30:00",
    outlineType: "SPECIFIC",
    timesPerWeek: 7,
    activities: [{ id: "zh" }],
  };
  const days = [
    "2026-11-18",
    "2026-11-19",
    "2026-11-20",
    "2026-11-21",
    "2026-11-22",
    "2026-11-23",
    "2026-11-24",
    "2026-11-25",
    "2026-11-26",
    "2026-11-27",
    "2026-11-28",
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
  ];
  const entries = days.map((day, idx) =>
    entry(`zh-${idx}`, "zh", `${day}T18:00:00`),
  );

  const pace = computePlanPace(plan, entries, now);
  assert.equal(pace.mode, "average");
  assert.equal(pace.daysLogged, 15);
  assert.equal(pace.windowDays, 16);
  assert.equal(pace.weeklyAverage, 6.6);
  assert.equal(pace.windowLabel, "Past 2 wks");
});

test("brand-new plan under 7 days ignores pre-plan logs and avoids inflated weekly averages", () => {
  const plan = {
    id: "meditate",
    createdAt: "2026-11-29T18:41:00",
    outlineType: "TIMES_PER_WEEK",
    timesPerWeek: 4,
    activities: [{ id: "med" }],
  };
  const entries = [
    entry("old-1", "med", "2026-11-10T08:00:00"),
    entry("old-2", "med", "2026-11-16T08:00:00"),
    entry("new-1", "med", "2026-12-01T08:00:00"),
    entry("new-2", "med", "2026-12-02T08:00:00"),
    entry("new-3", "med", "2026-12-03T08:00:00"),
  ];

  const pace = computePlanPace(plan, entries, now);
  assert.equal(pace.mode, "first-week");
  assert.equal(pace.weeklyAverage, null);
  assert.equal(pace.daysLogged, 3);
  assert.equal(pace.valueLabel, "3");
  assert.equal(pace.unitLabel, "this wk");
  assert.equal(pace.windowLabel, "Since Nov 29");
});

test("logging today immediately counts without exceeding 7.0/wk", () => {
  const plan = {
    id: "daily",
    createdAt: "2026-11-20T09:00:00",
    outlineType: "TIMES_PER_WEEK",
    timesPerWeek: 7,
    activities: [{ id: "a" }],
  };
  const entries = Array.from({ length: 15 }, (_, i) => {
    const d = new Date(2026, 10, 20 + i, 9, 0, 0);
    return entry(`e-${i}`, "a", d.toISOString());
  });

  const pace = computePlanPace(plan, entries, now);
  assert.equal(pace.mode, "average");
  assert.equal(pace.weeklyAverage, 7);
  assert.equal(pace.valueLabel, "7.0");
});

test("paused unlogged days are excluded from the denominator", () => {
  const plan = {
    id: "paused",
    createdAt: "2026-10-01T09:00:00",
    outlineType: "TIMES_PER_WEEK",
    timesPerWeek: 3,
    activities: [{ id: "run" }],
    pauseHistory: [
      { pausedAt: "2026-11-06T00:00:00", resumedAt: "2026-11-19T23:59:00" },
    ],
  };
  const entries = [
    entry("1", "run", "2026-11-21T09:00:00"),
    entry("2", "run", "2026-11-24T09:00:00"),
    entry("3", "run", "2026-11-27T09:00:00"),
    entry("4", "run", "2026-11-30T09:00:00"),
    entry("5", "run", "2026-12-02T09:00:00"),
    entry("6", "run", "2026-12-03T09:00:00"),
  ];

  const pace = computePlanPace(plan, entries, now);
  assert.equal(pace.windowDays, 14);
  assert.equal(pace.weeklyAverage, 3);
});

test("unified summary orders activities by recent frequency and counts active days", () => {
  const activities = [
    { id: "unused", title: "Unused" },
    { id: "old", title: "Old" },
    { id: "top", title: "Top" },
    { id: "mid", title: "Mid" },
  ];
  const entries = [
    entry("1", "old", "2026-09-01T09:00:00"),
    entry("2", "mid", "2026-12-01T09:00:00"),
    entry("3", "top", "2026-12-01T18:00:00"),
    entry("4", "top", "2026-12-02T09:00:00"),
    entry("5", "top", "2026-12-03T09:00:00"),
  ];

  const summary = buildUnifiedProfileSummary(activities, entries, now);
  assert.deepEqual(
    summary.activities.map((a) => a.id),
    ["top", "mid", "old"],
  );
  assert.equal(summary.activeDaysLast4Weeks, 3);
});
