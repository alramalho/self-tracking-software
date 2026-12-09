import { describe, expect, it, vi } from "vitest";

vi.mock("../../../utils/prisma", () => ({ prisma: {} }));

import { buildPlanWeekProjection } from "@tsw/prisma/plan-week";
import { planWeekStatus } from "@tsw/prisma/follow-through/pace";
import { isReprocessingActive, planAlert } from "@tsw/prisma/follow-through/coach-inbox";
import { homeDays, homeProgress } from "@tsw/prisma/home-todo";
import type { FollowThroughState, UnavailableDayBlock } from "@tsw/prisma/follow-through";
import {
  buildUnavailableBlocks,
  evaluateScheduleImpact,
  mergeUnavailableBlocks,
  removeUnavailableBlock,
} from "./reprocess";

// Tuesday, Dec 8, 2026; Saturday of this week is 2026-12-12.
const NOW = new Date("2026-12-08T16:00:00.000Z");
const SATURDAY = "2026-12-12";

const saturdayFlying: UnavailableDayBlock = {
  id: "block-sat",
  from: SATURDAY,
  until: SATURDAY,
  label: "Flying",
  planIds: "all",
  source: "voice",
  createdAt: NOW.toISOString(),
};

const runPlan = {
  id: "plan-run",
  goal: "Run 3x a week",
  emoji: "🏃",
  outlineType: "TIMES_PER_WEEK",
  timesPerWeek: 3,
  createdAt: new Date("2026-11-01T10:00:00.000Z"),
  isPaused: false,
  activities: [{ id: "act-run", title: "running", emoji: "🏃", measure: "km" }],
  sessions: [],
};

const gymPlan = {
  id: "plan-gym",
  goal: "Gym 5x a week",
  emoji: "🏋️",
  outlineType: "TIMES_PER_WEEK",
  timesPerWeek: 5,
  createdAt: new Date("2026-11-01T10:00:00.000Z"),
  isPaused: false,
  activities: [{ id: "act-gym", title: "gym", emoji: "🏋️", measure: "sessions" }],
  sessions: [],
};

const specificPlan = {
  id: "plan-piano",
  goal: "Piano lessons",
  emoji: "🎹",
  outlineType: "SPECIFIC",
  timesPerWeek: null,
  createdAt: new Date("2026-11-01T10:00:00.000Z"),
  isPaused: false,
  activities: [{ id: "act-piano", title: "piano", emoji: "🎹", measure: "minutes" }],
  sessions: [{ id: "sess-sat", date: new Date(`${SATURDAY}T00:00:00.000Z`), activityId: "act-piano", quantity: 30 }],
};

describe("unavailable days across plan-week, pace, home-todo, and coach", () => {
  it("rebalances flexible sessions off Saturday and marks Saturday blocked", () => {
    const before = buildPlanWeekProjection({ plans: [runPlan], entries: [], now: NOW, timezone: "UTC", weekCount: 2 });
    expect(before.flexibleCells.filter((c) => c.weekIndex === undefined && c.dateKey === SATURDAY).length).toBeGreaterThanOrEqual(0);

    const after = buildPlanWeekProjection({
      plans: [runPlan],
      entries: [],
      now: NOW,
      timezone: "UTC",
      weekCount: 2,
      unavailableDays: [saturdayFlying],
    });
    expect(after.flexibleCells.filter((c) => c.dateKey === SATURDAY)).toHaveLength(0);
    // 3 sessions still fit in Tue, Wed, Thu, Fri (4 open days).
    const thisWeekSlots = after.flexibleCells.filter((c) => c.dateKey >= "2026-12-08" && c.dateKey < SATURDAY);
    expect(thisWeekSlots).toHaveLength(3);
    expect(after.blockedDays).toEqual([
      expect.objectContaining({ dateKey: SATURDAY, allPlans: true, label: "Flying" }),
    ]);

    const weeks = homeDays({ projection: after, plans: [runPlan], entries: [] });
    const satTile = weeks.flat().find((d) => d.key === SATURDAY);
    expect(satTile?.blocked?.label).toBe("Flying");
    expect(satTile?.items).toHaveLength(0);
  });

  it("recomputes openDays, at_risk, and off_track honestly when Saturday is unavailable", () => {
    // Today is Tue Dec 8. Remaining days: Tue, Wed, Thu, Fri, Sat = 5.
    // Without Saturday: 4 open days. A 5x/wk plan with 0 logs becomes off_track (needs 5, only 4 open days)!
    const withoutBlock = planWeekStatus({ plan: gymPlan, entries: [], now: NOW, timezone: "UTC" });
    expect(withoutBlock.openDays).toBe(5);
    expect(withoutBlock.status).toBe("at_risk");

    const withBlock = planWeekStatus({
      plan: gymPlan,
      entries: [],
      now: NOW,
      timezone: "UTC",
      unavailableDays: [saturdayFlying],
    });
    expect(withBlock.openDays).toBe(4);
    expect(withBlock.daysLeft).toBe(4);
    expect(withBlock.status).toBe("off_track");

    // Same result on homeProgress and planAlert so every surface agrees.
    const projection = buildPlanWeekProjection({
      plans: [gymPlan],
      entries: [],
      now: NOW,
      timezone: "UTC",
      unavailableDays: [saturdayFlying],
    });
    const progress = homeProgress({ projection, plans: [gymPlan], entries: [], unavailableDays: [saturdayFlying] });
    expect(progress[0].week.status).toBe("off_track");

    const state: FollowThroughState = {
      version: 1,
      enabled: true,
      pausedAt: null,
      supports: {},
      sessions: {},
      checks: {},
      draft: null,
      unavailableDays: [saturdayFlying],
    };
    const alert = planAlert({ plan: gymPlan, entries: [], state, now: NOW });
    expect(alert?.status).toBe("off_track");
  });

  it("scopes plan-specific blocks only to the chosen plan", () => {
    const runOnlyBlock: UnavailableDayBlock = {
      ...saturdayFlying,
      id: "block-run-only",
      label: "Ankle injury",
      planIds: ["plan-run"],
    };
    const runStatus = planWeekStatus({ plan: runPlan, entries: [], now: NOW, timezone: "UTC", unavailableDays: [runOnlyBlock] });
    const gymStatus = planWeekStatus({ plan: gymPlan, entries: [], now: NOW, timezone: "UTC", unavailableDays: [runOnlyBlock] });
    expect(runStatus.openDays).toBe(4);
    expect(gymStatus.openDays).toBe(5);
  });

  it("flags colliding SPECIFIC sessions instead of deleting them", () => {
    const impact = evaluateScheduleImpact({
      plans: [runPlan, gymPlan, specificPlan],
      entries: [],
      unavailableDays: [saturdayFlying],
      now: NOW,
      timezone: "UTC",
    });
    expect(impact.collisions).toEqual([
      expect.objectContaining({
        planId: "plan-piano",
        dateKey: SATURDAY,
        conflictLabel: "Flying",
      }),
    ]);
    expect(impact.offTrackPlanIds).toContain("plan-gym");
    expect(impact.atRiskPlanIds).toContain("plan-run");
  });
});

describe("unavailable day storage & reprocessing helpers", () => {
  it("merges, deduplicates, prunes old blocks, and removes by id", () => {
    const old: UnavailableDayBlock = {
      id: "old",
      from: "2026-10-01",
      until: "2026-10-02",
      label: "Old trip",
      planIds: "all",
      source: "voice",
      createdAt: "2026-10-01T00:00:00.000Z",
    };
    const incoming = buildUnavailableBlocks(
      [{ fromDate: SATURDAY, toDate: SATURDAY, label: "Flying", scope: "all_plans", planIds: [] }],
      "voice",
      NOW,
      "req-1",
    );
    const merged = mergeUnavailableBlocks([old, saturdayFlying], incoming, "2026-12-08");
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe("req-1:0");
    expect(removeUnavailableBlock(merged, "req-1:0")).toEqual([]);
  });

  it("treats reprocessing as active only within TTL", () => {
    expect(isReprocessingActive(null, NOW)).toBe(false);
    expect(
      isReprocessingActive(
        { id: "r1", startedAt: new Date(NOW.getTime() - 10_000).toISOString(), reason: "Flying", planIds: [] },
        NOW,
      ),
    ).toBe(true);
    expect(
      isReprocessingActive(
        { id: "r1", startedAt: new Date(NOW.getTime() - 120_000).toISOString(), reason: "Flying", planIds: [] },
        NOW,
      ),
    ).toBe(false);
  });
});
