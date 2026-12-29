import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMetricsCoachBanner } from "../src/features/metrics/coach-banner";

const now = new Date("2026-12-21T12:00:00Z");
const daysAgo = (days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();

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
  assert.match(emptyBanner.message, /Rate 2–3 metrics a day/);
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
  assert.equal(coldBanner.badge, "2 of 7 check-ins");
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
  assert.equal(insightBanner.badge, "Pattern spotted");
  assert.match(insightBanner.message, /\+32% higher on days you log Running/);
});
