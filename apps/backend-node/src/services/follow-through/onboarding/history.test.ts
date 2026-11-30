import { describe, expect, it } from "vitest";
import type { OnboardingDraft } from "@tsw/prisma/follow-through";
import { changedFields, draftStep, finishStep } from "./history";

const turn = (answer: string) => ({ stage: "goal", question: "What's your goal?", answer, feedback: "", accepted: true });
const base = {
  id: "draft-1",
  goal: "",
  step: "interview",
  frequency: 3,
  savedAt: "2026-11-30T10:00:00.000Z",
  createdPlanId: null,
  interview: { stage: "goal", facts: { goal: "", frequency: 3 }, turns: [] },
} as unknown as OnboardingDraft;

describe("onboarding step history", () => {
  it("starts a new draft with everything it holds", () => {
    const row = draftStep("u1", base, null)!;
    expect(row).toMatchObject({ kind: "start", draftId: "draft-1", step: "interview", stage: "goal", fromStep: null });
    expect(row.changes).toMatchObject({ goal: "", frequency: 3 });
    expect(row.changes).not.toHaveProperty("savedAt");
  });

  it("keeps only what one save changed, and new turns as additions", () => {
    const next = {
      ...base,
      goal: "Meditate 4x weekly",
      savedAt: "2026-11-30T10:01:00.000Z",
      interview: { ...base.interview!, stage: "baseline", facts: { ...base.interview!.facts, goal: "meditate 4 times a week" }, turns: [turn("meditate 4 times a week")] },
    } as unknown as OnboardingDraft;
    const row = draftStep("u1", next, base)!;
    expect(row).toMatchObject({ kind: "save", stage: "baseline", fromStage: "goal" });
    expect(row.changes).toEqual({
      goal: "Meditate 4x weekly",
      interview: { stage: "baseline", facts: { goal: "meditate 4 times a week" }, turns: { "+": [turn("meditate 4 times a week")] } },
    });
  });

  it("writes nothing when a save changed nothing the person did", () => {
    expect(draftStep("u1", { ...base, savedAt: "later" }, base)).toBeNull();
  });

  it("records going back as the earlier step and a dropped field as null", () => {
    const later = { ...base, step: "design", design: { selected: "steady" } } as unknown as OnboardingDraft;
    const row = draftStep("u1", { ...base, step: "interview" }, later)!;
    expect(row).toMatchObject({ step: "interview", fromStep: "design" });
    expect(row.changes).toEqual({ step: "interview", design: null });
  });

  it("an edited answer is its new value, not an addition", () => {
    expect(changedFields([turn("a")], [turn("b")])).toEqual([turn("b")]);
  });

  it("finish carries the plan id", () => {
    expect(finishStep("u1", base, base, "draft-1")).toMatchObject({ kind: "finish", planId: "draft-1", changes: {} });
  });
});
