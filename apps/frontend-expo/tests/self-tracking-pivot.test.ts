import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatWeeklyPace,
  lastLoggedLabel,
  sortActivitiesByRecency,
  weeklyPace,
} from "../src/features/activities/recency";
import { buildMetricsCoachBanner } from "../src/features/metrics/coach-banner";

const now = new Date("2026-12-21T12:00:00Z");
const daysAgo = (days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

test("sortActivitiesByRecency orders most recently logged activities first and ignores deleted entries", () => {
  const activities = [
    { id: "run", title: "Running", emoji: "🏃", measure: "km" },
    { id: "gym", title: "Gym", emoji: "🏋️", measure: "min" },
    { id: "read", title: "Reading", emoji: "📚", measure: "pages" },
    { id: "deleted", title: "Old", emoji: "🗑️", measure: "min", deletedAt: daysAgo(1) },
  ];
  const entries = [
    { id: "e1", activityId: "run", quantity: 5, datetime: daysAgo(3) },
    { id: "e2", activityId: "run", quantity: 5, datetime: daysAgo(4) },
    { id: "e3", activityId: "run", quantity: 5, datetime: daysAgo(5) },
    { id: "e4", activityId: "gym", quantity: 45, datetime: daysAgo(0) },
    { id: "e5", activityId: "read", quantity: 20, datetime: daysAgo(0), deletedAt: daysAgo(0) },
  ];

  const sorted = sortActivitiesByRecency(activities as never, entries as never);
  assert.deepEqual(
    sorted.map((a) => a.id),
    ["gym", "run", "read"],
  );
  assert.equal(lastLoggedLabel(entries as never, "gym", now), "Today");
  assert.equal(lastLoggedLabel(entries as never, "run", now), "3d ago");
  assert.equal(lastLoggedLabel(entries as never, "read", now), "Not logged");
});

test("weeklyPace calculates realistic rolling average and formats cleanly", () => {
  const entries = [
    { id: "1", activityId: "run", quantity: 5, datetime: daysAgo(1) },
    { id: "2", activityId: "run", quantity: 5, datetime: daysAgo(4) },
    { id: "3", activityId: "run", quantity: 5, datetime: daysAgo(8) },
    { id: "4", activityId: "run", quantity: 5, datetime: daysAgo(12) },
    { id: "5", activityId: "run", quantity: 5, datetime: daysAgo(17) },
    { id: "6", activityId: "run", quantity: 5, datetime: daysAgo(21) },
    { id: "7", activityId: "run", quantity: 5, datetime: daysAgo(26) },
  ];
  const pace = weeklyPace(entries as never, ["run"], now);
  assert.ok(pace !== null);
  assert.equal(formatWeeklyPace(pace), "1.8× / wk");
  assert.equal(formatWeeklyPace(pace, true), "1.8×/w");
  assert.equal(weeklyPace(entries.slice(0, 1) as never, ["run"], now), null);
});

test("buildMetricsCoachBanner explains why on cold start and surfaces strongest finding once unlocked", () => {
  const metric = { id: "m1", title: "Happiness", emoji: "😊" };

  const emptyBanner = buildMetricsCoachBanner({
    coachName: "Oli",
    metric: undefined,
    totalMetrics: 0,
    selectedEntries: [],
    allEntries: [],
    findings: [],
    now,
  });
  assert.match(emptyBanner.message, /10-second rating/);
  assert.equal(emptyBanner.checkedInToday, false);
  assert.equal(emptyBanner.days.length, 7);

  const coldBanner = buildMetricsCoachBanner({
    coachName: "Oli",
    metric,
    totalMetrics: 3,
    selectedEntries: [
      { id: "c1", metricId: "m1", rating: 4, createdAt: daysAgo(1) },
      { id: "c2", metricId: "m1", rating: 5, createdAt: daysAgo(0) },
    ] as never,
    allEntries: [
      { id: "c1", metricId: "m1", rating: 4, createdAt: daysAgo(1) },
      { id: "c2", metricId: "m1", rating: 5, createdAt: daysAgo(0) },
    ] as never,
    findings: [],
    now,
  });
  assert.equal(coldBanner.badge, "2 / 7 days to unlock patterns");
  assert.equal(coldBanner.checkedInToday, true);

  const unlockedEntries = Array.from({ length: 8 }, (_, i) => ({
    id: `u${i}`,
    metricId: "m1",
    rating: 4,
    createdAt: daysAgo(i),
  }));
  const insightBanner = buildMetricsCoachBanner({
    coachName: "Oli",
    metric,
    totalMetrics: 3,
    selectedEntries: unlockedEntries as never,
    allEntries: unlockedEntries as never,
    findings: [
      {
        activity: { id: "run", title: "Running", emoji: "🏃", measure: "km" },
        average: 4.5,
        otherAverage: 3.4,
        difference: 0.32,
        days: 6,
        otherDays: 6,
      },
    ],
    now,
  });
  assert.equal(insightBanner.badge, "Oli · Pattern spotted");
  assert.match(insightBanner.message, /\+32% higher on days you log Running/);
});
