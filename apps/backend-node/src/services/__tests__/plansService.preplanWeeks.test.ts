import { describe, expect, it } from "vitest";
import { plansService } from "../plansService";

// Sunday-start weeks in UTC. "Now" is Sunday 29 Nov 2026, the day the plan was created.
const week = (startDate: string, done: number, target = 4) => ({
  startDate: new Date(`${startDate}T00:00:00.000Z`),
  activities: [],
  completedActivities: [],
  plannedActivities: target,
  weekActivities: [],
  isCompleted: done >= target,
  doneCount: done,
  targetCount: target,
});
const now = new Date("2026-11-29T18:40:00.000Z");
const created = new Date("2026-11-29T18:38:00.000Z");

describe("weeks before the plan existed", () => {
  it("a plan made today has not missed last week, whatever the activity's history says", () => {
    const weeks = [week("2026-11-01", 4), week("2026-11-08", 2), week("2026-11-15", 1), week("2026-11-22", 1), week("2026-11-29", 0)];
    const score = plansService.scoreWeeks(weeks as never, now, "UTC", created);
    expect(score.missedLastWeek).toBeNull();
    // The completed week from before still counts.
    expect(score.streak).toBe(1);
  });

  it("once the plan existed for a week, missing it still counts", () => {
    const weeks = [week("2026-11-15", 4), week("2026-11-22", 1), week("2026-11-29", 0)];
    const score = plansService.scoreWeeks(weeks as never, now, "UTC", new Date("2026-11-16T10:00:00.000Z"));
    expect(score.missedLastWeek).toMatchObject({ streakBefore: 1, streakAfter: 0, done: 1, target: 4 });
  });

  it("without a creation date nothing changes", () => {
    const weeks = [week("2026-11-15", 4), week("2026-11-22", 1), week("2026-11-29", 0)];
    expect(plansService.scoreWeeks(weeks as never, now, "UTC").missedLastWeek).toMatchObject({ streakBefore: 1, streakAfter: 0 });
  });
});
