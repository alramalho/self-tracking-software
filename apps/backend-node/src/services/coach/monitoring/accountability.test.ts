import { describe, expect, it } from "vitest";
import type { FollowThroughState } from "@tsw/prisma/follow-through";
import { AUTO_PAUSE_REASON, evaluateAccountability } from "./accountability";
import type { AccountabilityPlan } from "./accountability-types";

const makePlan = (over: Partial<AccountabilityPlan> = {}): AccountabilityPlan => ({
  id: "p1",
  goal: "Run",
  emoji: "🏃",
  outlineType: "TIMES_PER_WEEK",
  timesPerWeek: 3,
  createdAt: new Date("2026-09-01T00:00:00Z"),
  finishingDate: null,
  isPaused: false,
  pauseReason: null,
  pauseHistory: null,
  archivedAt: null,
  deletedAt: null,
  activityIds: ["run"],
  sessions: [],
  ...over,
});

const makeState = (planIds: string[], over: Partial<FollowThroughState> = {}): FollowThroughState => ({
  version: 1,
  enabled: true,
  pausedAt: null,
  supports: Object.fromEntries(
    planIds.map((id) => [
      id,
      {
        planId: id,
        mode: "WEEKLY",
        weekdays: [],
        time: null,
        timezone: "UTC",
        durationMinutes: 20,
        format: "LOG",
        resourceUrl: null,
        resourceName: null,
        nextStep: "",
        effectiveDate: "2026-09-01",
        coaching: { role: "consistency", followUps: true, dataAccess: { workouts: false, sleep: false } },
        preferences: {
          coaching: true,
          reminder: false,
          reminderMinutes: 30,
          dayReminderTime: "09:00",
          checkIn: false,
          checkInTime: "10:00",
          weeklyReview: false,
          reviewDay: 0,
          reviewTime: "18:00",
        },
      },
    ]),
  ),
  sessions: {},
  checks: {},
  monitoring: { requests: [], reviewed: {}, consideredEntries: {}, pausedPlanIds: [] },
  ...over,
});

describe("evaluateAccountability", () => {
  it("batches multiple newly at-risk plans into one trigger during daytime hours and dedupes for the week", () => {
    const wedMorning = new Date("2026-10-21T10:00:00Z"); // 4 days left (Wed–Sat)
    const p1 = makePlan({ id: "p1", goal: "Run", timesPerWeek: 3, activityIds: ["run"] });
    const p2 = makePlan({ id: "p2", goal: "Read", emoji: "📖", timesPerWeek: 3, activityIds: ["read"] });
    const state = makeState(["p1", "p2"]);
    // Both logged last week so only at-risk fires, not inactivity
    const entries = [
      { activityId: "run", datetime: new Date("2026-10-15T10:00:00Z") },
      { activityId: "read", datetime: new Date("2026-10-15T10:00:00Z") },
    ];

    const night = evaluateAccountability({
      plans: [p1, p2],
      entries,
      state,
      now: new Date("2026-10-21T03:00:00Z"),
      timezone: "UTC",
    });
    expect(night.atRisk).toHaveLength(0);

    const morning = evaluateAccountability({ plans: [p1, p2], entries, state, now: wedMorning, timezone: "UTC" });
    expect(morning.atRisk.map((a) => a.plan.id)).toEqual(["p1", "p2"]);

    // Once notified for this week, it does not fire again.
    state.monitoring!.atRiskNotified = { p1: morning.weekStartKey, p2: morning.weekStartKey };
    const repeat = evaluateAccountability({ plans: [p1, p2], entries, state, now: wedMorning, timezone: "UTC" });
    expect(repeat.atRisk).toHaveLength(0);
  });

  it("asks to pause after 1 full week with zero logs, but ignores partial weeks", () => {
    const sunMorning = new Date("2026-10-25T10:00:00Z"); // weekStart = 2026-10-25; prevWeek = 10-18..10-24; twoWeeksAgo = 10-11..10-17
    const zeroLastWeek = makePlan({ id: "p1", activityIds: ["a1"] });
    const partialLastWeek = makePlan({ id: "p2", activityIds: ["a2"] });
    const state = makeState(["p1", "p2"]);
    const entries = [
      { activityId: "a1", datetime: new Date("2026-10-14T10:00:00Z") }, // active 2 weeks ago, 0 last week
      { activityId: "a2", datetime: new Date("2026-10-20T10:00:00Z") }, // 1 log last week (partial)
    ];

    const res = evaluateAccountability({
      plans: [zeroLastWeek, partialLastWeek],
      entries,
      state,
      now: sunMorning,
      timezone: "UTC",
    });
    expect(res.askToPause.map((x) => x.plan.id)).toEqual(["p1"]);
    expect(res.autoPause).toHaveLength(0);
  });

  it("auto-pauses after 2 consecutive full weeks with zero logs and no excuse, even if user tapped keep-going", () => {
    const sunMorning = new Date("2026-10-25T10:00:00Z");
    const plan = makePlan({ id: "p1", activityIds: ["a1"] });
    const state = makeState(["p1"]);
    // Tapped "Keep going this week" during the previous week (why: "answered" is NOT an excuse)
    state.monitoring!.quiet = { p1: { until: "2026-10-24", why: "answered", at: "2026-10-19T09:00:00Z" } };

    const res = evaluateAccountability({ plans: [plan], entries: [], state, now: sunMorning, timezone: "UTC" });
    expect(res.autoPause.map((x) => x.plan.id)).toEqual(["p1"]);
    expect(res.askToPause).toHaveLength(0);
  });

  it("does not escalate when the user had a real excuse (away/paused) during last week", () => {
    const sunMorning = new Date("2026-10-25T10:00:00Z");
    const plan = makePlan({ id: "p1", activityIds: ["a1"] });
    const state = makeState(["p1"]);
    state.monitoring!.quiet = { p1: { until: "2026-10-21", why: "away", at: "2026-10-18T09:00:00Z" } };

    const res = evaluateAccountability({ plans: [plan], entries: [], state, now: sunMorning, timezone: "UTC" });
    expect(res.autoPause).toHaveLength(0);
    expect(res.askToPause).toHaveLength(0);
  });

  it("auto-archives a coach-auto-paused plan untouched for 14+ days, and skips user-paused or logged plans", () => {
    const now = new Date("2026-11-10T10:00:00Z");
    const untouched = makePlan({
      id: "p1",
      isPaused: true,
      pauseReason: AUTO_PAUSE_REASON,
      pauseHistory: [{ pausedAt: "2026-10-25T10:00:00Z", resumedAt: null, reason: "No activity for 2 weeks in a row" }],
      activityIds: ["a1"],
    });
    const userPaused = makePlan({
      id: "p2",
      isPaused: true,
      pauseReason: "Vacation",
      pauseHistory: [{ pausedAt: "2026-10-20T10:00:00Z", resumedAt: null, reason: "Vacation" }],
      activityIds: ["a2"],
    });
    const loggedSince = makePlan({
      id: "p3",
      isPaused: true,
      pauseReason: AUTO_PAUSE_REASON,
      pauseHistory: [{ pausedAt: "2026-10-25T10:00:00Z", resumedAt: null, reason: "No activity for 2 weeks in a row" }],
      activityIds: ["a3"],
    });
    const state = makeState(["p1", "p2", "p3"]);
    const entries = [{ activityId: "a3", datetime: new Date("2026-11-01T10:00:00Z") }];

    const res = evaluateAccountability({
      plans: [untouched, userPaused, loggedSince],
      entries,
      state,
      now,
      timezone: "UTC",
    });
    expect(res.autoArchive.map((p) => p.id)).toEqual(["p1"]);
  });
});
