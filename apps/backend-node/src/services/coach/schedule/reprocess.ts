import { randomUUID } from "node:crypto";
import { addDaysToDateKey, buildPlanWeekProjection } from "@tsw/prisma/plan-week";
import { planWeekStatus } from "@tsw/prisma/follow-through/pace";
import { masterOn, planCoachingOn } from "@tsw/prisma/follow-through/coach-inbox";
import type { CoachRequest, UnavailableDayBlock } from "@tsw/prisma/follow-through";
import { prisma } from "../../../utils/prisma";
import { logger } from "../../../utils/logger";
import { changeState } from "../../follow-through/store";
import { monitoringState } from "../monitoring/model";
import type {
  EvaluateScheduleImpactInput,
  ReprocessScheduleChangeInput,
  ScheduleCollision,
  ScheduleConstraintInput,
  ScheduleImpactSummary,
} from "./types";

const RETENTION_DAYS = 30;
const MAX_STORED_BLOCKS = 40;

function blockSignature(block: Pick<UnavailableDayBlock, "from" | "until" | "planIds">): string {
  const scope = block.planIds === "all" ? "all" : [...block.planIds].sort().join(",");
  return `${block.from}|${block.until}|${scope}`;
}

/** Converts confirmed voice/manual schedule constraints into stored UnavailableDayBlock entries. */
export function buildUnavailableBlocks(
  constraints: ScheduleConstraintInput[],
  source: UnavailableDayBlock["source"],
  now: Date,
  idPrefix?: string,
): UnavailableDayBlock[] {
  const createdAt = now.toISOString();
  return constraints.map((constraint, index) => ({
    id: idPrefix ? `${idPrefix}:${index}` : randomUUID(),
    from: constraint.fromDate,
    until: constraint.toDate,
    label: constraint.label.trim().slice(0, 40) || "Unavailable",
    planIds: constraint.scope === "plans" && constraint.planIds.length ? [...constraint.planIds].sort() : "all",
    source,
    createdAt,
  }));
}

/** Merges new unavailable-day blocks, deduplicating by date range + scope and pruning blocks older than 30 days. */
export function mergeUnavailableBlocks(
  existing: UnavailableDayBlock[] | undefined,
  incoming: UnavailableDayBlock[],
  todayKey: string,
): UnavailableDayBlock[] {
  const cutoff = addDaysToDateKey(todayKey, -RETENTION_DAYS);
  const bySignature = new Map<string, UnavailableDayBlock>();
  for (const block of existing ?? []) {
    if (block.until < cutoff) continue;
    bySignature.set(blockSignature(block), block);
  }
  for (const block of incoming) {
    if (block.until < cutoff) continue;
    bySignature.set(blockSignature(block), block);
  }
  return Array.from(bySignature.values())
    .sort((a, b) => a.from.localeCompare(b.from) || a.until.localeCompare(b.until))
    .slice(-MAX_STORED_BLOCKS);
}

/** Removes one unavailable-day block by id. */
export function removeUnavailableBlock(
  existing: UnavailableDayBlock[] | undefined,
  blockId: string,
): UnavailableDayBlock[] {
  return (existing ?? []).filter((block) => block.id !== blockId);
}

/** Pure schedule evaluation across active plans after applying unavailable days. */
export function evaluateScheduleImpact(input: EvaluateScheduleImpactInput): ScheduleImpactSummary {
  const projection = buildPlanWeekProjection({
    plans: input.plans,
    entries: input.entries,
    now: input.now,
    timezone: input.timezone,
    weekCount: 2,
    unavailableDays: input.unavailableDays,
  });

  const activityById = new Map(projection.activities.map((a) => [a.id, a]));
  const collisions: ScheduleCollision[] = projection.scheduledSessions
    .filter((session) => !!session.conflictLabel && session.dateKey >= projection.todayKey)
    .map((session) => ({
      planId: session.planId,
      planGoal: session.planTitle,
      planEmoji: session.planEmoji ?? null,
      dateKey: session.dateKey,
      conflictLabel: session.conflictLabel!,
      activityTitle: activityById.get(session.activityId)?.title,
    }));

  const atRiskPlanIds: string[] = [];
  const offTrackPlanIds: string[] = [];
  const affectedPlanIds = new Set<string>(collisions.map((c) => c.planId));

  for (const plan of input.plans) {
    const status = planWeekStatus({
      plan: {
        id: plan.id,
        outlineType: plan.outlineType,
        timesPerWeek: plan.timesPerWeek,
        createdAt: plan.createdAt,
        finishingDate: plan.finishingDate,
        isPaused: plan.isPaused,
        pauseHistory: plan.pauseHistory,
        activities: plan.activities?.map((a) => ({ id: a.id })),
        sessions: plan.sessions,
      },
      entries: input.entries,
      now: input.now,
      timezone: input.timezone,
      unavailableDays: input.unavailableDays,
    });
    if (status.status === "at_risk") {
      atRiskPlanIds.push(plan.id);
      affectedPlanIds.add(plan.id);
    } else if (status.status === "off_track") {
      offTrackPlanIds.push(plan.id);
      affectedPlanIds.add(plan.id);
    }
  }

  return {
    affectedPlanIds: Array.from(affectedPlanIds),
    collisions,
    atRiskPlanIds,
    offTrackPlanIds,
  };
}

/** Short coach-framed reason shown in the transient loading banner while reprocessing runs. */
export function reprocessingReason(constraints: ScheduleConstraintInput[]): string {
  const first = constraints[0];
  if (!first) return "Updating your schedule";
  return first.label.trim().slice(0, 40) || "Updating your schedule";
}

/**
 * Runs asynchronously after a voice note saves new unavailable day(s):
 * - Re-evaluates all active plans against the updated availability
 * - Surfaces a focused coach request only when fixed prescribed sessions collide with the blocked day(s)
 *   (flexible plan at-risk / off-track states update automatically everywhere via planWeekStatus)
 * - Always clears state.monitoring.reprocessing when done.
 */
export async function reprocessScheduleChange(input: ReprocessScheduleChangeInput): Promise<void> {
  const now = input.now ?? new Date();
  try {
    const recentSince = new Date(now.getTime() - 21 * 86_400_000);
    const [plans, entries] = await Promise.all([
      prisma.plan.findMany({
        where: {
          userId: input.userId,
          deletedAt: null,
          archivedAt: null,
          isPaused: false,
          OR: [{ finishingDate: null }, { finishingDate: { gte: now } }],
        },
        select: {
          id: true,
          goal: true,
          emoji: true,
          outlineType: true,
          timesPerWeek: true,
          createdAt: true,
          finishingDate: true,
          isPaused: true,
          pauseHistory: true,
          activities: { where: { deletedAt: null }, select: { id: true, title: true, emoji: true, measure: true } },
          sessions: {
            where: { date: { gte: recentSince } },
            select: { id: true, date: true, activityId: true, quantity: true },
          },
        },
      }),
      prisma.activityEntry.findMany({
        where: { userId: input.userId, deletedAt: null, datetime: { gte: recentSince } },
        select: { activityId: true, datetime: true, deletedAt: true },
      }),
    ]);

    await changeState(input.userId, async (state, tx) => {
      const monitoring = (state.monitoring ??= monitoringState());
      const impact = evaluateScheduleImpact({
        plans,
        entries,
        unavailableDays: state.unavailableDays ?? [],
        now,
        timezone: input.timezone,
      });

      if (impact.affectedPlanIds.length > 0) {
        await tx.plan.updateMany({
          where: { userId: input.userId, id: { in: impact.affectedPlanIds }, deletedAt: null },
          data: { progressCalculatedAt: null },
        });
      }

      if (masterOn(state) && impact.collisions.length > 0) {
        const coachedCollisions = impact.collisions.filter((c) => planCoachingOn(state, c.planId));
        if (coachedCollisions.length > 0) {
          const requestId = `schedule-collision:${input.reprocessingId}`;
          if (!monitoring.requests.some((r) => r.id === requestId)) {
            const first = coachedCollisions[0];
            const planIds = Array.from(new Set(coachedCollisions.map((c) => c.planId)));
            const text =
              coachedCollisions.length === 1
                ? `${first.planEmoji ? `${first.planEmoji} ` : ""}${first.planGoal} has a scheduled session on ${first.dateKey}, which you marked unavailable (${first.conflictLabel}). Want to move it to another day?`
                : `${coachedCollisions.length} scheduled sessions fall on days you marked unavailable (${first.conflictLabel}). Want to move them?`;
            const request: CoachRequest = {
              id: requestId,
              planIds,
              kind: "review",
              text,
              createdAt: now.toISOString(),
              requiresReply: true,
            };
            monitoring.requests.push(request);
          }
        }
      }

      if (monitoring.reprocessing?.id === input.reprocessingId) {
        monitoring.reprocessing = null;
      }
    });
  } catch (error) {
    logger.warn("Coach schedule reprocessing failed", {
      userId: input.userId,
      reprocessingId: input.reprocessingId,
      error,
    });
    await changeState(input.userId, async (state) => {
      if (state.monitoring?.reprocessing?.id === input.reprocessingId) {
        state.monitoring.reprocessing = null;
      }
    }).catch(() => {});
  }
}
