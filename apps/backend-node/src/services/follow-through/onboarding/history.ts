import type { Prisma } from "@tsw/prisma";
import type { OnboardingDraft } from "@tsw/prisma/follow-through";

type Json = unknown;
const isObject = (value: Json): value is Record<string, Json> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const same = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);

// Only what changed between two saves: nested objects key by key, a list that only
// grew as {"+": new items}, anything else as its new value (null when removed).
export function changedFields(before: Json, after: Json): Json {
  if (isObject(before) && isObject(after)) {
    const out: Record<string, Json> = {};
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (same(before[key], after[key])) continue;
      out[key] = key in after ? changedFields(before[key], after[key]) : null;
    }
    return out;
  }
  if (Array.isArray(before) && Array.isArray(after) && after.length > before.length && same(before, after.slice(0, before.length)))
    return { "+": after.slice(before.length) };
  return after ?? null;
}

// Fields the server stamps on every save; they are not something the person did.
const STAMPED = ["savedAt", "createdPlanId"] as const;
const comparable = (draft: OnboardingDraft | null | undefined) => {
  if (!draft) return {};
  const copy: Record<string, Json> = { ...draft };
  for (const key of STAMPED) delete copy[key];
  return copy;
};

/** The history row for one draft save, or null when nothing the person did changed. */
export function draftStep(userId: string, draft: OnboardingDraft, previous: OnboardingDraft | null | undefined) {
  const continues = previous?.id === draft.id;
  const changes = changedFields(continues ? comparable(previous) : {}, comparable(draft));
  if (continues && isObject(changes) && !Object.keys(changes).length) return null;
  return {
    userId,
    draftId: draft.id,
    kind: continues ? "save" : "start",
    step: draft.step,
    stage: draft.interview?.stage ?? null,
    fromStep: continues ? previous!.step : null,
    fromStage: continues ? previous!.interview?.stage ?? null : null,
    changes: changes as Prisma.InputJsonValue,
  };
}

/** The history row for the plan being created from a draft. */
export function finishStep(userId: string, draft: OnboardingDraft, previous: OnboardingDraft | null | undefined, planId: string) {
  const continues = previous?.id === draft.id;
  return {
    userId,
    draftId: draft.id,
    kind: "finish",
    step: draft.step,
    stage: draft.interview?.stage ?? null,
    fromStep: continues ? previous!.step : null,
    fromStage: continues ? previous!.interview?.stage ?? null : null,
    changes: changedFields(continues ? comparable(previous) : {}, comparable(draft)) as Prisma.InputJsonValue,
    planId,
  };
}
