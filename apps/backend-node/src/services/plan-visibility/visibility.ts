import type { Visibility } from "@tsw/prisma";
import type { PlanPause } from "@tsw/prisma/follow-through";
import { prisma } from "../../utils/prisma";
import type { PlanWithActivities } from "./types";

const INTERNAL_PAUSE_REASONS = new Set(["coach", "coach_inactivity"]);

/**
 * Strip private pauses before returning a plan to anyone other than its owner:
 * - Private entries leave pauseHistory completely.
 * - If the currently open pause is PRIVATE, the plan appears active (no Paused tag, no note).
 * - Public pauses never expose internal markers like "coach" as a user-facing reason.
 */
export function redactPrivatePauses<
  T extends { isPaused?: boolean | null; pauseReason?: string | null; pauseHistory?: unknown },
>(plan: T): T {
  const history = Array.isArray(plan.pauseHistory) ? (plan.pauseHistory as PlanPause[]) : null;
  if (!history) return plan;
  const open = plan.isPaused ? history.at(-1) : undefined;
  const publicHistory = history.filter((entry) => entry?.visibility !== "PRIVATE");
  if (open?.visibility === "PRIVATE") {
    return {
      ...plan,
      isPaused: false,
      pauseReason: null,
      pauseHistory: publicHistory,
    };
  }
  const cleanReason =
    open?.note?.trim() ||
    (plan.pauseReason && !INTERNAL_PAUSE_REASONS.has(plan.pauseReason) ? plan.pauseReason : null);
  return {
    ...plan,
    pauseReason: plan.isPaused ? cleanReason : null,
    pauseHistory: publicHistory,
  };
}

// What other people see of a plan:
//   PUBLIC / FRIENDS → the plan and its logs
//   LOGS_ONLY        → only the logs, never the plan
//   PRIVATE          → nothing
export function planShownToOthers(visibility: Visibility): boolean {
  return visibility === "PUBLIC" || visibility === "FRIENDS";
}

export function logsShownToOthers(visibility: Visibility): boolean {
  return visibility !== "PRIVATE";
}

// An activity can sit in several plans. Its logs stay hidden only when every
// plan it belongs to hides them: a log under a visible plan says nothing about
// the hidden one. Activities in no plan are visible.
export function hiddenActivityIds(plans: PlanWithActivities[]): Set<string> {
  const hidden = new Set<string>();
  const shown = new Set<string>();
  for (const plan of plans) {
    const bucket = logsShownToOthers(plan.visibility) ? shown : hidden;
    for (const activity of plan.activities) bucket.add(activity.id);
  }
  for (const id of shown) hidden.delete(id);
  return hidden;
}

// Finished plans count too: ending a hidden plan doesn't publish its logs.
export async function loadHiddenActivityIds(
  userIds: string[],
): Promise<Set<string>> {
  if (!userIds.length) return new Set();
  const plans = await prisma.plan.findMany({
    where: { userId: { in: userIds }, deletedAt: null },
    select: { visibility: true, activities: { select: { id: true } } },
  });
  return hiddenActivityIds(plans);
}
