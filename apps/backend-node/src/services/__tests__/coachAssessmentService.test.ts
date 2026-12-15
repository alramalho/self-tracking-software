import { afterEach, describe, expect, it, vi } from "vitest";
import { format } from "date-fns";
import { getPreviousCoachWeekBounds } from "../../utils/date";
import { deriveCoachAttentionItems } from "../coachAttentionService";
import { pickInsightForCandidate } from "../coach/assessment/contextBrief";
import {
  isWithinPreferredCoachWindow,
  resolveAutonomousCoachUsernameFilter,
} from "../coach/assessment/service";
import { buildRecurrentCoachAssessmentPrompt } from "../coach/assessment/prompt";
import {
  KIMI_K3_MODEL,
  resolveAutonomousCoachAgentModel,
  resolveCoachAgentModelConfig,
  resolveCoachAgentTemperature,
  resolveCoachAgentVisionModelConfig,
  resolveScheduledCoachModel,
} from "../coachAgentModelConfig";
import {
  COACH_CONVERSATION_STARTER_IDS,
  getCoachConversationStarter,
} from "@tsw/prisma/coach-conversation-starters";

describe("coach conversation starters", () => {
  it("contains only the approved homepage copy", () => {
    expect(
      COACH_CONVERSATION_STARTER_IDS.map((id) =>
        getCoachConversationStarter(id, "Alex"),
      ),
    ).toEqual([
      "You got this, Alex",
      "Still on track?",
      "Done is better than perfect",
      "Consistency beats intensity",
    ]);
  });
});

describe("coach model defaults", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses DeepSeek V4.1 Flash 1214 for chat, images, assessments and monitoring", () => {
    vi.stubEnv("COACH_AGENT_MODEL", undefined);
    vi.stubEnv("COACH_AGENT_VISION_MODEL", undefined);
    vi.stubEnv("AUTONOMOUS_COACH_AGENT_MODEL", undefined);
    vi.stubEnv("SCHEDULED_COACH_MODEL", undefined);

    const model = "deepseek/deepseek-v4.1-flash-1214";
    expect(resolveCoachAgentModelConfig().model).toBe(model);
    expect(resolveCoachAgentVisionModelConfig().model).toBe(model);
    expect(resolveAutonomousCoachAgentModel()).toBe(model);
    expect(resolveScheduledCoachModel()).toBe(model);
    expect(resolveCoachAgentTemperature(model)).toBe(0.5);
  });

  it("keeps model overrides independent and respects Kimi K3's fixed temperature", () => {
    vi.stubEnv("COACH_AGENT_MODEL", KIMI_K3_MODEL);
    vi.stubEnv("COACH_AGENT_VISION_MODEL", "test/vision");
    vi.stubEnv("AUTONOMOUS_COACH_AGENT_MODEL", "test/assessment");
    vi.stubEnv("SCHEDULED_COACH_MODEL", "test/scheduled");

    expect(resolveCoachAgentModelConfig().model).toBe(KIMI_K3_MODEL);
    expect(resolveCoachAgentTemperature(KIMI_K3_MODEL)).toBeUndefined();
    expect(resolveCoachAgentVisionModelConfig().model).toBe("test/vision");
    expect(resolveAutonomousCoachAgentModel()).toBe("test/assessment");
    expect(resolveScheduledCoachModel()).toBe("test/scheduled");
  });
});

describe("recurrent coach assessment prompt", () => {
  it("makes the weekly outreach a short opener, holding the recap for the reply", () => {
    const prompt = buildRecurrentCoachAssessmentPrompt({
      interventionType: "WEEK_RECAP",
      reason: "Weekly review is due.",
      context: "Last week: 3/4. This week: train Tue, Thu, Sat, Sun.",
    });
    const normalizedPrompt = prompt.replace(/\s+/g, " ");

    expect(normalizedPrompt).toContain("Send exactly one opener");
    expect(normalizedPrompt).toContain("Do not recap each plan, list sessions, give numbers");
    expect(normalizedPrompt).toContain("once the user replies");
    expect(normalizedPrompt).toContain("ending with a question");
  });

  it("makes routine logs silent and forbids generic retrospective questions", () => {
    const prompt = buildRecurrentCoachAssessmentPrompt({
      interventionType: "INACTIVITY_CHECKIN",
      reason: "The plan is at risk.",
      context: "One remaining miss would fail the week.",
    });
    const normalizedPrompt = prompt.replace(/\s+/g, " ");

    expect(normalizedPrompt).toContain(
      "Never message just because the user logged or completed an activity"
    );
    expect(normalizedPrompt).toContain('Never ask "how did it go?"');
    expect(normalizedPrompt).toContain(
      "Ask a question only when the answer is required to choose or apply the action"
    );
  });
});

describe("coach assessment week bounds", () => {
  it("uses Sunday as the first day for previous-week recaps", () => {
    const { start, end } = getPreviousCoachWeekBounds(
      new Date("2026-06-01T11:24:00.000Z"),
      "Europe/Berlin"
    );

    expect(format(start, "yyyy-MM-dd")).toBe("2026-05-24");
    expect(format(end, "yyyy-MM-dd")).toBe("2026-05-30");
  });
});

describe("preferred coach window", () => {
  it("returns true within the 2-hour preferred interval", () => {
    expect(
      isWithinPreferredCoachWindow(
        { timezone: "Europe/Berlin", preferredCoachingHour: 6 },
        new Date("2026-05-19T04:30:00.000Z") // 6:30 Berlin
      )
    ).toBe(true);
  });

  it("returns false outside the preferred interval", () => {
    expect(
      isWithinPreferredCoachWindow(
        { timezone: "Europe/Berlin", preferredCoachingHour: 6 },
        new Date("2026-05-19T08:30:00.000Z") // 10:30 Berlin
      )
    ).toBe(false);
  });

  it("defaults to 6am when preferredCoachingHour is null", () => {
    expect(
      isWithinPreferredCoachWindow(
        { timezone: "UTC", preferredCoachingHour: null },
        new Date("2026-05-19T06:30:00.000Z")
      )
    ).toBe(true);

    expect(
      isWithinPreferredCoachWindow(
        { timezone: "UTC", preferredCoachingHour: null },
        new Date("2026-05-19T08:30:00.000Z")
      )
    ).toBe(false);
  });

  it("handles evening preferred hours", () => {
    expect(
      isWithinPreferredCoachWindow(
        { timezone: "America/New_York", preferredCoachingHour: 20 },
        new Date("2026-05-20T00:30:00.000Z") // 8:30pm ET
      )
    ).toBe(true);

    expect(
      isWithinPreferredCoachWindow(
        { timezone: "America/New_York", preferredCoachingHour: 20 },
        new Date("2026-05-20T02:30:00.000Z") // 10:30pm ET
      )
    ).toBe(false);
  });
});

describe("coach attention schedule rules", () => {
  const user = { timezone: "Europe/Lisbon" };
  const now = new Date("2026-06-07T10:00:00.000Z");

  function plan(overrides: Record<string, unknown>) {
    return {
      id: "plan_1",
      goal: "Deep learning",
      emoji: "🧠",
      outlineType: "SPECIFIC",
      finishingDate: new Date("2026-08-26T00:00:00.000Z"),
      deletedAt: null,
      archivedAt: null,
      isPaused: false,
      sessions: [],
      activities: [],
      milestones: [],
      ...overrides,
    } as any;
  }

  function session(date: string) {
    return {
      id: `session_${date}`,
      planId: "plan_1",
      activityId: "activity_1",
      date: new Date(`${date}T00:00:00.000Z`),
      quantity: 60,
      descriptiveGuide: "",
      isCoachSuggested: false,
      createdAt: new Date("2026-06-01T00:00:00.000Z"),
      imageUrls: [],
    } as any;
  }

  it("flags active specific plans with no future sessions", () => {
    const items = deriveCoachAttentionItems({
      user,
      now,
      plans: [plan({ sessions: [session("2026-06-05")] })],
    });

    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("SPECIFIC_NO_FUTURE_SESSIONS");
    expect(items[0].severity).toBe("critical");
    expect(items[0].primaryAction.type).toBe("START_PLAN_UPDATE");
  });

  it("flags active specific plans whose schedule ends this week", () => {
    const items = deriveCoachAttentionItems({
      user,
      now,
      plans: [plan({ sessions: [session("2026-06-08"), session("2026-06-12")] })],
    });

    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("SPECIFIC_SCHEDULE_ENDING");
    expect(items[0].severity).toBe("warning");
    expect(items[0].message).toContain("next week still needs to be planned");
  });

  it("does not flag times-per-week plans without sessions", () => {
    const items = deriveCoachAttentionItems({
      user,
      now,
      plans: [
        plan({
          outlineType: "TIMES_PER_WEEK",
          timesPerWeek: 4,
          sessions: [],
        }),
      ],
    });

    expect(items).toHaveLength(0);
  });

  it("does not flag inactive plans", () => {
    const items = deriveCoachAttentionItems({
      user,
      now,
      plans: [
        plan({
          archivedAt: new Date("2026-06-06T00:00:00.000Z"),
          sessions: [],
        }),
      ],
    });

    expect(items).toHaveLength(0);
  });

  it("flags plans past their finishing date regardless of outline type", () => {
    const items = deriveCoachAttentionItems({
      user,
      now,
      plans: [
        plan({
          id: "plan_specific",
          finishingDate: new Date("2025-12-30T00:00:00.000Z"),
          sessions: [session("2025-12-01")],
        }),
        plan({
          id: "plan_tpw",
          outlineType: "TIMES_PER_WEEK",
          timesPerWeek: 3,
          finishingDate: new Date("2025-04-04T00:00:00.000Z"),
        }),
      ],
    });

    expect(items).toHaveLength(2);
    for (const item of items) {
      expect(item.kind).toBe("PLAN_PAST_END_DATE");
      expect(item.severity).toBe("critical");
      expect(item.primaryAction.type).toBe("START_PLAN_UPDATE");
    }
  });

  it("does not flag plans whose finishing date is today", () => {
    const items = deriveCoachAttentionItems({
      user,
      now,
      plans: [
        plan({
          finishingDate: new Date("2026-06-07T00:00:00.000Z"),
          sessions: [session("2026-06-05")],
        }),
      ],
    });

    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("SPECIFIC_NO_FUTURE_SESSIONS");
  });
});

describe("autonomous coach username allowlist", () => {
  it("defaults to the allowlist when no filter is given", () => {
    expect(resolveAutonomousCoachUsernameFilter(["alex"], [])).toEqual([
      "alex",
    ]);
  });

  it("intersects an explicit filter with the allowlist", () => {
    expect(
      resolveAutonomousCoachUsernameFilter(["alex"], ["alex", "someone"]),
    ).toEqual(["alex"]);
    expect(
      resolveAutonomousCoachUsernameFilter(["alex"], ["someone"]),
    ).toEqual([]);
  });

  it("passes filters through when the allowlist is open", () => {
    expect(resolveAutonomousCoachUsernameFilter(null, ["someone"])).toEqual([
      "someone",
    ]);
    expect(resolveAutonomousCoachUsernameFilter(null, [])).toBeNull();
  });
});

describe("coach context brief insight picker", () => {
  const baseBrief = {
    planMotivators: [
      {
        planId: "plan_1",
        goal: "Eat better",
        selectedReason: "Build self-esteem",
        discardedReasons: ["Have more energy"],
      },
    ],
    difficultyPatterns: [
      {
        planId: "plan_1",
        goal: "Eat better",
        totalReports: 4,
        easyCount: 0,
        mediumCount: 1,
        hardCount: 3,
        latestDifficulty: "hard",
        severity: "hard" as const,
        summary: "3 of the last 4 difficulty reports were hard.",
      },
    ],
    metricsLoggingGap: {
      metricCount: 3,
      entriesInLookback: 0,
      daysSinceLastLog: 21,
      shouldNudge: true,
      summary:
        "The user tracks 3 metrics but has not logged any metric entries for 21 days.",
    },
  };

  it("prefers difficulty for plan adjustments", () => {
    const insight = pickInsightForCandidate({
      candidate: { type: "PLAN_ADJUSTMENT", planIds: ["plan_1"] },
      brief: baseBrief,
    });

    expect(insight?.kind).toBe("difficulty_pattern");
    expect(insight?.text).toContain("3 of the last 4 difficulty reports");
  });

  it("prefers the selected goal reason for session prep", () => {
    const insight = pickInsightForCandidate({
      candidate: { type: "SESSION_PREP", planIds: ["plan_1"] },
      brief: baseBrief,
    });

    expect(insight?.kind).toBe("goal_reason");
    expect(insight?.text).toContain("build self-esteem");
  });

  it("uses metrics logging gap for week prep", () => {
    const insight = pickInsightForCandidate({
      candidate: { type: "WEEK_PREP", planIds: ["plan_1"] },
      brief: baseBrief,
    });

    expect(insight?.kind).toBe("metrics_logging_gap");
    expect(insight?.text).toContain("not logged any metric entries for 21 days");
  });
});
