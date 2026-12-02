import { describe, expect, it } from "vitest";
import { planPace, planWeekStatus, weekAtRisk, weekPlanStatus } from "@tsw/prisma/follow-through/pace";

const now = new Date("2026-09-30T18:00:00Z");
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
const started = daysAgo(60);

describe("plan pace (homepage ring and coach nudge share this rule)", () => {
  it("is on track when the weekly target was logged in the last 7 days", () => {
    expect(planPace({ timesPerWeek: 3, startedAt: started, now, logDates: [daysAgo(1), daysAgo(3), daysAgo(5)] })).toBe("on_track");
  });

  it("is normal while a gap is still within the plan's rhythm", () => {
    // 3x/week allows ceil(7/3) + 1 = 4 days between logs.
    expect(planPace({ timesPerWeek: 3, startedAt: started, now, logDates: [daysAgo(4)] })).toBe("normal");
  });

  it("is slipping once the gap is longer than the rhythm allows", () => {
    expect(planPace({ timesPerWeek: 3, startedAt: started, now, logDates: [daysAgo(5)] })).toBe("slipping");
    expect(planPace({ timesPerWeek: 1, startedAt: started, now, logDates: [daysAgo(9)] })).toBe("slipping");
    expect(planPace({ timesPerWeek: 1, startedAt: started, now, logDates: [daysAgo(7)] })).toBe("normal");
  });

  it("is not slipping after a gap when the last 7 days already met the target", () => {
    // 4x/week: four sessions, then four quiet days, is a rhythm, not a slip.
    const four = [daysAgo(4.2), daysAgo(5), daysAgo(5.5), daysAgo(6)];
    expect(planPace({ timesPerWeek: 4, startedAt: started, now, logDates: four })).toBe("on_track");
    expect(planPace({ timesPerWeek: 4, startedAt: started, now, logDates: four.slice(0, 2) })).toBe("slipping");
  });

  it("counts a new plan from the day it was created, not from nothing", () => {
    expect(planPace({ timesPerWeek: 3, startedAt: daysAgo(2), now, logDates: [] })).toBe("normal");
    expect(planPace({ timesPerWeek: 3, startedAt: daysAgo(6), now, logDates: [] })).toBe("slipping");
  });
});

describe("week at risk (the dashed amber dots)", () => {
  it("flags 4x/week with nothing done by Wednesday (5 days left, 4 needed)", () => {
    expect(weekAtRisk({ target: 4, doneDays: 0, daysLeft: 5 })).toBe(true);
    expect(weekAtRisk({ target: 4, doneDays: 0, daysLeft: 6 })).toBe(false);
  });

  it("stops once the week is out of reach or done", () => {
    expect(weekAtRisk({ target: 4, doneDays: 0, daysLeft: 3 })).toBe(false);
    expect(weekAtRisk({ target: 4, doneDays: 4, daysLeft: 2 })).toBe(false);
  });

  it("does not mark a daily plan at risk while it is on schedule", () => {
    expect(weekAtRisk({ target: 7, doneDays: 3, daysLeft: 4 })).toBe(false);
    expect(weekAtRisk({ target: 6, doneDays: 2, daysLeft: 4 })).toBe(true);
    expect(weekAtRisk({ target: 6, doneDays: 3, daysLeft: 4 })).toBe(false);
  });

  it("gives a once-a-week plan until the last two days", () => {
    expect(weekAtRisk({ target: 1, doneDays: 0, daysLeft: 3 })).toBe(false);
    expect(weekAtRisk({ target: 1, doneDays: 0, daysLeft: 2 })).toBe(true);
  });
});

describe("weekPlanStatus (orange warning, red cross, and creation-week protection)", () => {
  const weekStartKey = "2026-10-18"; // Sunday

  it("progresses from on_track → at_risk → off_track → completed across a normal week", () => {
    // 3x/week plan created last month
    expect(
      weekPlanStatus({ target: 3, doneDays: 0, openDays: 5, todayKey: "2026-10-20", weekStartKey, createdDateKey: "2026-09-01" }),
    ).toBe("on_track"); // Tue: 5 days left, 2 spare
    expect(
      weekPlanStatus({ target: 3, doneDays: 0, openDays: 4, todayKey: "2026-10-21", weekStartKey, createdDateKey: "2026-09-01" }),
    ).toBe("at_risk"); // Wed: 4 days left, 1 spare
    expect(
      weekPlanStatus({ target: 3, doneDays: 0, openDays: 3, todayKey: "2026-10-22", weekStartKey, createdDateKey: "2026-09-01" }),
    ).toBe("at_risk"); // Thu: 3 days left, 0 spare
    expect(
      weekPlanStatus({ target: 3, doneDays: 0, openDays: 2, todayKey: "2026-10-23", weekStartKey, createdDateKey: "2026-09-01" }),
    ).toBe("off_track"); // Fri: 2 days left, 3 needed
    expect(
      weekPlanStatus({ target: 3, doneDays: 3, openDays: 1, todayKey: "2026-10-24", weekStartKey, createdDateKey: "2026-09-01" }),
    ).toBe("completed");
  });

  it("clears at_risk for the rest of the day once the user logs today, while keeping off_track visible", () => {
    // Wed: 1 done today, 2 more needed, 3 remaining open days (Thu–Sat) -> spare 1, but logged today!
    expect(
      weekPlanStatus({
        target: 3,
        doneDays: 1,
        openDays: 3,
        todayKey: "2026-10-21",
        weekStartKey,
        createdDateKey: "2026-09-01",
        loggedToday: true,
      }),
    ).toBe("on_track");
    // Fri: 1 done today, 2 more needed, only 1 day left (Sat) -> genuinely off track
    expect(
      weekPlanStatus({
        target: 3,
        doneDays: 1,
        openDays: 1,
        todayKey: "2026-10-23",
        weekStartKey,
        createdDateKey: "2026-09-01",
        loggedToday: true,
      }),
    ).toBe("off_track");
  });

  it("never warns on creation day or on an impossible mid-week creation", () => {
    // Created Friday with 4x/week (only 2 days left in the week) -> neutral Fri and Sat
    expect(
      weekPlanStatus({ target: 4, doneDays: 0, openDays: 2, todayKey: "2026-10-23", weekStartKey, createdDateKey: "2026-10-23" }),
    ).toBe("on_track");
    expect(
      weekPlanStatus({ target: 4, doneDays: 0, openDays: 1, todayKey: "2026-10-24", weekStartKey, createdDateKey: "2026-10-23" }),
    ).toBe("on_track");

    // Created Wednesday with 3x/week (4 days left, initial spare = 1) -> neutral Wed, at_risk Thu if skipped, off_track Fri
    expect(
      weekPlanStatus({ target: 3, doneDays: 0, openDays: 4, todayKey: "2026-10-21", weekStartKey, createdDateKey: "2026-10-21" }),
    ).toBe("on_track");
    expect(
      weekPlanStatus({ target: 3, doneDays: 0, openDays: 3, todayKey: "2026-10-22", weekStartKey, createdDateKey: "2026-10-21" }),
    ).toBe("at_risk");
    expect(
      weekPlanStatus({ target: 3, doneDays: 0, openDays: 2, todayKey: "2026-10-23", weekStartKey, createdDateKey: "2026-10-21" }),
    ).toBe("off_track");
  });

  it("keeps daily (7x/week) plans neutral while on schedule and flags off_track after a missed day", () => {
    expect(
      weekPlanStatus({ target: 7, doneDays: 3, openDays: 4, todayKey: "2026-10-21", weekStartKey, createdDateKey: "2026-09-01" }),
    ).toBe("on_track");
    expect(
      weekPlanStatus({ target: 7, doneDays: 2, openDays: 4, todayKey: "2026-10-21", weekStartKey, createdDateKey: "2026-09-01" }),
    ).toBe("off_track");
  });

  it("planWeekStatus computes end-to-end status for weekly and paused plans", () => {
    const basePlan = {
      outlineType: "TIMES_PER_WEEK",
      timesPerWeek: 3,
      createdAt: "2026-09-01T00:00:00Z",
      activities: [{ id: "run" }],
    };
    const wed = new Date("2026-10-21T12:00:00Z");
    expect(planWeekStatus({ plan: basePlan, entries: [], now: wed, timezone: "UTC" }).status).toBe("at_risk");
    expect(
      planWeekStatus({
        plan: basePlan,
        entries: [{ activityId: "run", datetime: "2026-10-21T08:00:00Z" }],
        now: wed,
        timezone: "UTC",
      }).status,
    ).toBe("on_track");
    expect(planWeekStatus({ plan: { ...basePlan, isPaused: true }, entries: [], now: wed, timezone: "UTC" }).status).toBe(
      "on_track",
    );
  });
});
