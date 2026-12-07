import { describe, expect, it } from "vitest";
import {
  hiddenActivityIds,
  logsShownToOthers,
  planShownToOthers,
  redactPrivatePauses,
} from "./visibility";

const plan = (visibility: any, ...ids: string[]) => ({
  visibility,
  activities: ids.map((id) => ({ id })),
});

describe("plan visibility", () => {
  it("hides the plan for LOGS_ONLY and PRIVATE, the logs only for PRIVATE", () => {
    expect(planShownToOthers("PUBLIC")).toBe(true);
    expect(planShownToOthers("FRIENDS")).toBe(true);
    expect(planShownToOthers("LOGS_ONLY")).toBe(false);
    expect(planShownToOthers("PRIVATE")).toBe(false);
    expect(logsShownToOthers("LOGS_ONLY")).toBe(true);
    expect(logsShownToOthers("PRIVATE")).toBe(false);
  });

  it("hides an activity's logs only when every plan with it hides them", () => {
    const hidden = hiddenActivityIds([
      plan("PRIVATE", "chinese", "reading"),
      plan("PUBLIC", "reading", "running"),
      plan("LOGS_ONLY", "flashcards"),
      plan("PRIVATE", "flashcards"),
    ]);
    expect([...hidden]).toEqual(["chinese"]);
  });

  it("leaves activities outside any plan visible", () => {
    expect(hiddenActivityIds([]).size).toBe(0);
  });
});

describe("redactPrivatePauses", () => {
  it("hides an active private pause completely from other viewers", () => {
    const out = redactPrivatePauses({
      id: "p1",
      isPaused: true,
      pauseReason: "Flu",
      pauseHistory: [
        { pausedAt: "2026-11-01T00:00:00Z", resumedAt: "2026-11-04T00:00:00Z", reason: "coach", visibility: "PUBLIC", note: "Travel" },
        { pausedAt: "2026-12-04T00:00:00Z", resumedAt: null, reason: "coach", until: "2026-12-08", visibility: "PRIVATE", note: "Flu" },
      ],
    });
    expect(out.isPaused).toBe(false);
    expect(out.pauseReason).toBeNull();
    expect(out.pauseHistory).toHaveLength(1);
    expect((out.pauseHistory as any[])[0].note).toBe("Travel");
  });

  it("keeps a public pause with its clean note while stripping past private pauses", () => {
    const out = redactPrivatePauses({
      id: "p1",
      isPaused: true,
      pauseReason: "coach",
      pauseHistory: [
        { pausedAt: "2026-11-01T00:00:00Z", resumedAt: "2026-11-03T00:00:00Z", reason: "coach", visibility: "PRIVATE", note: "Burnout" },
        { pausedAt: "2026-12-04T00:00:00Z", resumedAt: null, reason: "coach", until: "2026-12-08", visibility: "PUBLIC", note: "Sick" },
      ],
    });
    expect(out.isPaused).toBe(true);
    expect(out.pauseReason).toBe("Sick");
    expect(out.pauseHistory).toHaveLength(1);
  });

  it("never leaks internal 'coach' pauseReason when a public pause has no note", () => {
    const out = redactPrivatePauses({
      id: "p1",
      isPaused: true,
      pauseReason: "coach",
      pauseHistory: [{ pausedAt: "2026-12-04T00:00:00Z", resumedAt: null, reason: "coach", visibility: "PUBLIC" }],
    });
    expect(out.isPaused).toBe(true);
    expect(out.pauseReason).toBeNull();
  });
});
