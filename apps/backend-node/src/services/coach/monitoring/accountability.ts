import { createHash } from "crypto";
import type { Prisma, User } from "@tsw/prisma";
import { formatInTimeZone } from "date-fns-tz";
import { addDaysToDateKey, getPlanWeekDateKey, getPlanWeekStartKey } from "@tsw/prisma/plan-week";
import { planWeekStatus } from "@tsw/prisma/follow-through/pace";
import {
  atRiskMotivationLine,
  masterOn,
  planCoachingOn,
  quietFor,
} from "@tsw/prisma/follow-through/coach-inbox";
import type { CoachInactivityNotice, FollowThroughState, PlanPause } from "@tsw/prisma/follow-through";
import { prisma } from "../../../utils/prisma";
import { logger } from "../../../utils/logger";
import { notificationService } from "../../notificationService";
import { changeState } from "../../follow-through/store";
import { monitoringState } from "./model";
import type {
  AccountabilityDecision,
  AccountabilityEntry,
  AccountabilityInput,
  AccountabilityPlan,
  AccountabilityPush,
} from "./accountability-types";

const DAY_MS = 86_400_000;
export const AUTO_PAUSE_REASON = "coach_inactivity";
export const AUTO_ARCHIVE_AFTER_DAYS = 14;
const PUSH_HOUR_START = 9;
const PUSH_HOUR_END = 21;

function localHour(now: Date, timezone: string): number {
  return Number(formatInTimeZone(now, timezone, "H"));
}

function countEntriesInRange(
  plan: AccountabilityPlan,
  entries: AccountabilityEntry[],
  startKey: string,
  endExclusiveKey: string,
  timezone: string,
): number {
  const ids = new Set(plan.activityIds);
  let count = 0;
  for (const entry of entries) {
    if (entry.deletedAt || !entry.activityId || !ids.has(entry.activityId)) continue;
    const key = getPlanWeekDateKey(entry.datetime, timezone);
    if (key >= startKey && key < endExclusiveKey) count += 1;
  }
  return count;
}

function hadExcuseInWeek(
  plan: AccountabilityPlan,
  state: FollowThroughState,
  weekStartKey: string,
  weekEndKey: string,
  timezone: string,
): boolean {
  const history = Array.isArray(plan.pauseHistory) ? plan.pauseHistory : [];
  for (const pause of history) {
    const startKey = getPlanWeekDateKey(pause.pausedAt, timezone);
    const endKey = pause.resumedAt
      ? getPlanWeekDateKey(pause.resumedAt, timezone)
      : pause.until ?? "9999-12-31";
    if (startKey <= weekEndKey && endKey >= weekStartKey) return true;
  }
  const quiet = state.monitoring?.quiet?.[plan.id];
  if (quiet && (quiet.why === "away" || quiet.why === "paused")) {
    const startKey = getPlanWeekDateKey(quiet.at, timezone);
    if (startKey <= weekEndKey && quiet.until >= weekStartKey) return true;
  }
  return false;
}

function hasLoggedSince(plan: AccountabilityPlan, entries: AccountabilityEntry[], sinceMs: number): boolean {
  const ids = new Set(plan.activityIds);
  return entries.some(
    (entry) =>
      !entry.deletedAt &&
      !!entry.activityId &&
      ids.has(entry.activityId) &&
      entry.datetime.getTime() > sinceMs,
  );
}

/**
 * Pure deterministic accountability evaluation:
 * 1. At-risk plans entering warning this week (batched into one push per day, once per plan per week).
 * 2. Zero-activity escalation on coached plans:
 *    - 1 full week with 0 logs (no excuse) → ask to pause
 *    - 2 consecutive full weeks with 0 logs (no excuse) → auto-pause
 *    - 14+ days untouched while coach-auto-paused → auto-archive
 */
export function evaluateAccountability(input: AccountabilityInput): AccountabilityDecision {
  const { plans, entries, state, now, timezone } = input;
  const todayKey = getPlanWeekDateKey(now, timezone);
  const weekStartKey = getPlanWeekStartKey(now, timezone);
  const prevWeekStartKey = addDaysToDateKey(weekStartKey, -7);
  const prevWeekEndKey = addDaysToDateKey(weekStartKey, -1);
  const twoWeeksAgoStartKey = addDaysToDateKey(weekStartKey, -14);
  const hour = localHour(now, timezone);
  const withinPushHours = hour >= PUSH_HOUR_START && hour < PUSH_HOUR_END;

  const empty: AccountabilityDecision = {
    weekStartKey,
    todayKey,
    atRisk: [],
    askToPause: [],
    autoPause: [],
    autoArchive: [],
  };
  if (!masterOn(state) || !withinPushHours) return empty;

  const monitoring = state.monitoring;
  const atRiskNotified = monitoring?.atRiskNotified ?? {};
  const inactivityChecked = monitoring?.inactivityChecked ?? {};

  for (const plan of plans) {
    if (plan.deletedAt || plan.archivedAt) continue;
    if (!planCoachingOn(state, plan.id)) continue;
    if (plan.finishingDate && getPlanWeekDateKey(plan.finishingDate, "UTC") < todayKey) continue;

    // Step 3 of escalation: auto-archive plans the coach auto-paused 14+ days ago and the user never touched.
    if (plan.isPaused) {
      if (plan.pauseReason === AUTO_PAUSE_REASON) {
        const lastPause = Array.isArray(plan.pauseHistory) ? plan.pauseHistory.at(-1) : undefined;
        const pausedAtMs = lastPause?.pausedAt ? Date.parse(lastPause.pausedAt) : NaN;
        if (
          Number.isFinite(pausedAtMs) &&
          now.getTime() - pausedAtMs >= AUTO_ARCHIVE_AFTER_DAYS * DAY_MS &&
          !hasLoggedSince(plan, entries, pausedAtMs)
        ) {
          empty.autoArchive.push(plan);
        }
      }
      continue;
    }

    if (quietFor(state, plan.id, now)) continue;

    // 1. Check current-week at-risk transition (once per plan per week).
    const weekStatus = planWeekStatus({
      plan: {
        id: plan.id,
        outlineType: plan.outlineType,
        timesPerWeek: plan.timesPerWeek,
        createdAt: plan.createdAt,
        finishingDate: plan.finishingDate,
        isPaused: plan.isPaused,
        pauseHistory: plan.pauseHistory,
        activities: plan.activityIds.map((id) => ({ id })),
        sessions: plan.sessions,
      },
      entries,
      now,
      timezone,
      unavailableDays: state.unavailableDays,
    });
    if (weekStatus.status === "at_risk" && atRiskNotified[plan.id] !== weekStartKey) {
      empty.atRisk.push({
        plan,
        needed: weekStatus.needed,
        daysLeft: weekStatus.daysLeft,
        weekStartKey,
      });
    }

    // 2. Check zero-activity escalation once per plan per week (only for full post-creation weeks).
    if (inactivityChecked[plan.id] === weekStartKey) continue;
    const createdDateKey = getPlanWeekDateKey(plan.createdAt, timezone);
    if (createdDateKey >= prevWeekStartKey) continue;
    if (hadExcuseInWeek(plan, state, prevWeekStartKey, prevWeekEndKey, timezone)) continue;

    const lastWeekCount = countEntriesInRange(plan, entries, prevWeekStartKey, weekStartKey, timezone);
    if (lastWeekCount > 0) continue;

    // Did they also log 0 the week before (and existed for that full week without an excuse)?
    const eligibleForTwoWeeks =
      createdDateKey < twoWeeksAgoStartKey &&
      !hadExcuseInWeek(plan, state, twoWeeksAgoStartKey, addDaysToDateKey(prevWeekStartKey, -1), timezone);
    const twoWeeksAgoCount = eligibleForTwoWeeks
      ? countEntriesInRange(plan, entries, twoWeeksAgoStartKey, prevWeekStartKey, timezone)
      : 1;

    if (eligibleForTwoWeeks && twoWeeksAgoCount === 0) {
      empty.autoPause.push({ plan, weekStartKey });
    } else {
      empty.askToPause.push({ plan, weekStartKey });
    }
  }

  return empty;
}

function joinPlanNames(plans: { emoji: string | null; goal: string }[]): string {
  const labels = plans.map((p) => `${p.emoji ? `${p.emoji} ` : ""}${p.goal}`.trim());
  if (labels.length <= 2) return labels.join(" and ");
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

async function saveCoachNotification(
  tx: Prisma.TransactionClient,
  userId: string,
  dedupeKey: string,
  title: string,
  body: string,
  url: string,
  planIds: string[],
  now: Date,
  viewingUntil: string | undefined,
): Promise<AccountabilityPush> {
  const id = `coach-${createHash("sha256").update(`${userId}:${dedupeKey}`).digest("hex").slice(0, 40)}`;
  await tx.notification.upsert({
    where: { id },
    update: {},
    create: {
      id,
      userId,
      type: "COACH",
      title,
      message: body,
      status: "PROCESSED",
      processedAt: now,
      relatedData: { url, planIds },
    },
  });
  return {
    notificationId: id,
    title,
    body,
    url,
    push: !viewingUntil || Date.parse(viewingUntil) <= now.getTime(),
  };
}

/**
 * Runs deterministic accountability checks for one coached user:
 * - One batched push when 1+ plans enter at-risk on the same day
 * - Week-1 zero-activity pause ask, Week-2 auto-pause, and 14-day untouched auto-archive
 */
export async function deliverPlanAccountability(user: User, now = new Date()): Promise<AccountabilityPush[]> {
  const pushes = await changeState(user.id, async (state, tx) => {
    const monitoring = (state.monitoring ??= monitoringState());
    const [plans, entries] = await Promise.all([
      tx.plan.findMany({
        where: { userId: user.id, deletedAt: null, archivedAt: null },
        select: {
          id: true,
          goal: true,
          emoji: true,
          outlineType: true,
          timesPerWeek: true,
          createdAt: true,
          finishingDate: true,
          isPaused: true,
          pauseReason: true,
          pauseHistory: true,
          archivedAt: true,
          deletedAt: true,
          activities: { select: { id: true } },
          sessions: { select: { date: true } },
        },
      }),
      tx.activityEntry.findMany({
        where: {
          userId: user.id,
          deletedAt: null,
          datetime: { gte: new Date(now.getTime() - 35 * DAY_MS) },
        },
        select: { activityId: true, datetime: true, deletedAt: true },
      }),
    ]);

    const timezone =
      user.timezone ||
      Object.values(state.supports).find((s) => s.timezone)?.timezone ||
      "UTC";
    const normalizedPlans: AccountabilityPlan[] = plans.map((p) => ({
      id: p.id,
      goal: p.goal,
      emoji: p.emoji,
      outlineType: p.outlineType,
      timesPerWeek: p.timesPerWeek,
      createdAt: p.createdAt,
      finishingDate: p.finishingDate,
      isPaused: p.isPaused,
      pauseReason: p.pauseReason,
      pauseHistory: (p.pauseHistory as PlanPause[] | null) ?? null,
      archivedAt: p.archivedAt,
      deletedAt: p.deletedAt,
      activityIds: p.activities.map((a) => a.id),
      sessions: p.sessions,
    }));

    const decision = evaluateAccountability({
      plans: normalizedPlans,
      entries,
      state,
      now,
      timezone,
    });

    const outgoing: AccountabilityPush[] = [];
    const notices = [...(monitoring.inactivityNotices ?? [])];

    // 1. Auto-archive plans untouched for 14+ days since coach auto-pause.
    if (decision.autoArchive.length) {
      for (const plan of decision.autoArchive) {
        await tx.plan.update({
          where: { id: plan.id },
          data: { archivedAt: now, isPaused: false },
        });
        notices.push({
          id: `archived:${plan.id}:${decision.todayKey}`,
          planId: plan.id,
          planGoal: plan.goal,
          planEmoji: plan.emoji,
          action: "archived",
          reason: "Paused and untouched for 2 weeks",
          createdAt: now.toISOString(),
        } satisfies CoachInactivityNotice);
      }
      const single = decision.autoArchive.length === 1 ? decision.autoArchive[0] : null;
      const title = single
        ? `Archived ${single.emoji ? `${single.emoji} ` : ""}${single.goal}`
        : `Archived ${decision.autoArchive.length} inactive plans`;
      const body = single
        ? "I archived this after two quiet weeks on pause to keep your list clean. Restore it anytime."
        : `I archived ${joinPlanNames(decision.autoArchive)} to keep your active list clean. Restore any of them anytime.`;
      outgoing.push(
        await saveCoachNotification(
          tx,
          user.id,
          `auto-archive:${decision.todayKey}:${decision.autoArchive.map((p) => p.id).sort().join(",")}`,
          title,
          body,
          "/coach",
          decision.autoArchive.map((p) => p.id),
          now,
          monitoring.viewingUntil,
        ),
      );
    }

    // 2. Auto-pause plans with 2 consecutive zero-activity weeks and no excuse.
    if (decision.autoPause.length) {
      monitoring.inactivityChecked = { ...(monitoring.inactivityChecked ?? {}) };
      for (const item of decision.autoPause) {
        monitoring.inactivityChecked[item.plan.id] = item.weekStartKey;
        const history = Array.isArray(item.plan.pauseHistory) ? item.plan.pauseHistory : [];
        const pauseEntry: PlanPause = {
          pausedAt: now.toISOString(),
          resumedAt: null,
          reason: "No activity for 2 weeks in a row",
        };
        await tx.plan.update({
          where: { id: item.plan.id },
          data: {
            isPaused: true,
            pauseReason: AUTO_PAUSE_REASON,
            pauseHistory: [...history, pauseEntry] as never,
          },
        });
        notices.push({
          id: `paused:${item.plan.id}:${item.weekStartKey}`,
          planId: item.plan.id,
          planGoal: item.plan.goal,
          planEmoji: item.plan.emoji,
          action: "paused",
          reason: "No activity for 2 weeks in a row",
          createdAt: now.toISOString(),
        } satisfies CoachInactivityNotice);
      }
      const pausedPlans = decision.autoPause.map((d) => d.plan);
      const single = pausedPlans.length === 1 ? pausedPlans[0] : null;
      const title = single
        ? `Paused ${single.emoji ? `${single.emoji} ` : ""}${single.goal}`
        : `Paused ${pausedPlans.length} plans`;
      const body = single
        ? "I paused this because you haven't logged it for two weeks in a row without a heads-up. Tap to resume when you're ready, or archive it."
        : `I paused ${joinPlanNames(pausedPlans)} — two weeks in a row with no logs. Resume any of them when you're ready.`;
      outgoing.push(
        await saveCoachNotification(
          tx,
          user.id,
          `auto-pause:${decision.weekStartKey}:${pausedPlans.map((p) => p.id).sort().join(",")}`,
          title,
          body,
          "/coach",
          pausedPlans.map((p) => p.id),
          now,
          monitoring.viewingUntil,
        ),
      );
    }

    // 3. Week-1 zero-activity pause ask (batched if multiple plans hit it together).
    if (decision.askToPause.length) {
      monitoring.inactivityChecked = { ...(monitoring.inactivityChecked ?? {}) };
      monitoring.pauseAsked = { ...(monitoring.pauseAsked ?? {}) };
      for (const item of decision.askToPause) {
        monitoring.inactivityChecked[item.plan.id] = item.weekStartKey;
        monitoring.pauseAsked[item.plan.id] = item.weekStartKey;
      }
      const quietPlans = decision.askToPause.map((d) => d.plan);
      const single = quietPlans.length === 1 ? quietPlans[0] : null;
      const title = single
        ? `${single.emoji ? `${single.emoji} ` : ""}${single.goal}`
        : `${quietPlans.length} quiet plans last week`;
      const body = single
        ? "Nothing logged all last week. Want to pause it for now, or keep going this week?"
        : `No logs on ${joinPlanNames(quietPlans)} last week. Pause them for now, or keep going?`;
      outgoing.push(
        await saveCoachNotification(
          tx,
          user.id,
          `ask-pause:${decision.weekStartKey}:${quietPlans.map((p) => p.id).sort().join(",")}`,
          title,
          body,
          "/coach",
          quietPlans.map((p) => p.id),
          now,
          monitoring.viewingUntil,
        ),
      );
    }

    // 4. Batched at-risk notification when 1+ plans enter at-risk today.
    // Skip plans that were just auto-paused in the same run.
    const autoPausedIds = new Set(decision.autoPause.map((d) => d.plan.id));
    const atRisk = decision.atRisk.filter((d) => !autoPausedIds.has(d.plan.id));
    if (atRisk.length) {
      monitoring.atRiskNotified = { ...(monitoring.atRiskNotified ?? {}) };
      for (const item of atRisk) monitoring.atRiskNotified[item.plan.id] = item.weekStartKey;
      const line = atRiskMotivationLine({
        planIds: atRisk.map((a) => a.plan.id),
        weekStartKey: decision.weekStartKey,
      });
      const single = atRisk.length === 1 ? atRisk[0] : null;
      const title = single
        ? `${single.plan.emoji ? `${single.plan.emoji} ` : ""}${single.plan.goal}`
        : `${atRisk.length} plans at risk this week`;
      const body = single
        ? `${single.needed} ${single.needed === 1 ? "session" : "sessions"} left · ${single.daysLeft}d to go — ${line}`
        : `${joinPlanNames(atRisk.map((a) => a.plan))} — ${line}`;
      outgoing.push(
        await saveCoachNotification(
          tx,
          user.id,
          `at-risk:${decision.todayKey}:${atRisk.map((a) => a.plan.id).sort().join(",")}`,
          title,
          body,
          "/coach",
          atRisk.map((a) => a.plan.id),
          now,
          monitoring.viewingUntil,
        ),
      );
    }

    monitoring.inactivityNotices = notices.slice(-20);
    return outgoing;
  });

  for (const item of pushes) {
    if (!item.push) continue;
    const sent = await notificationService
      .sendPushNotification(user.id, item.title, item.body, item.url)
      .catch((error) => {
        logger.warn("Coach accountability push failed", { userId: user.id, error });
        return { platform: "none" as const };
      });
    if (sent.platform !== "none") {
      await prisma.notification
        .update({ where: { id: item.notificationId }, data: { sentAt: new Date() } })
        .catch(() => {});
    }
  }
  return pushes;
}
