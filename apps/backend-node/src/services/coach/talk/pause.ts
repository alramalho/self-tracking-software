import { addDays, format, parseISO } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import type { FollowThroughState, PauseVisibility, PlanPause } from "@tsw/prisma/follow-through";
import { prisma } from "../../../utils/prisma";
import { logger } from "../../../utils/logger";
import { changeState } from "../../follow-through/store";
import { FollowThroughInputError } from "../../follow-through/errors";
import { monitoringState } from "../monitoring/model";
import { zoned } from "./commitment";
import { pauseOffer } from "./service";

const INTERNAL_REASONS = new Set(["coach", "coach_inactivity"]);

export interface PauseOptions {
  from?: string;
  visibility?: PauseVisibility;
  note?: string | null;
}

export function cleanPauseNote(note?: string | null): string | null {
  const cleaned = (note ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!cleaned || INTERNAL_REASONS.has(cleaned.toLowerCase())) return null;
  return cleaned;
}

/**
 * "Pause until Monday", tapped after the coach offered it (27 Nov 2026: the owner had a fresh tattoo, the coach
 * only said "Let the tattoo heal" and nothing on the plan changed). The plan is paused from `from` (today when
 * not given) through `until`, so its card and calendar show it, and it picks up again by itself the day after.
 * Coach pauses default to PRIVATE (only the owner and coach see it) unless the user picks PUBLIC with a short
 * note. A stretch that is already over (1 Dec 2026: "the tattoo kept me off Friday to Sunday", said on Tuesday)
 * is only written down, so the calendar shows why those days are empty; the plan keeps running. The streak is
 * untouched either way.
 */
export async function pausePlanUntil(
  userId: string,
  planId: string,
  until: string,
  now = new Date(),
  from?: string,
  options: Omit<PauseOptions, "from"> = {},
) {
  const [user, plan, row] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } }),
    prisma.plan.findFirst({ where: { id: planId, userId, deletedAt: null }, select: { pauseHistory: true, isPaused: true } }),
    prisma.coachingState.findUnique({ where: { userId }, select: { data: true } }),
  ]);
  if (!plan) throw new FollowThroughInputError("Plan not found");
  const support = (row?.data as FollowThroughState | undefined)?.supports?.[planId];
  const clock = { timezone: support?.timezone || user.timezone || "Europe/Berlin", morning: support?.preferences.dayReminderTime ?? "09:00" };
  const today = formatInTimeZone(now, clock.timezone, "yyyy-MM-dd");
  const offer = pauseOffer({ pauseFrom: from ?? today, until }, today);
  if (!offer) throw new FollowThroughInputError("Pick days within two weeks of today");

  const visibility: PauseVisibility = options.visibility === "PUBLIC" ? "PUBLIC" : "PRIVATE";
  const note = cleanPauseNote(options.note);
  const backOn = format(addDays(parseISO(offer.until), 1), "yyyy-MM-dd");
  const history = (plan.pauseHistory as PlanPause[] | null) ?? [];
  const startsAt = (day: string) => (day === today ? now : zoned(day, "00:00", clock)).toISOString();
  if (offer.until < today) {
    // Already over: written down in date order, the plan as it is.
    const pause: PlanPause = {
      pausedAt: startsAt(offer.from),
      resumedAt: zoned(backOn, "00:00", clock).toISOString(),
      reason: "coach",
      until: offer.until,
      visibility,
      ...(note ? { note } : {}),
    };
    const ordered = [...history, pause].sort((a, b) => Date.parse(a.pausedAt) - Date.parse(b.pausedAt));
    // An open pause stays last: the app reads the current pause from the end.
    const open = plan.isPaused ? history.at(-1) : undefined;
    const pauseHistory = open ? [...ordered.filter((p) => p !== open), open] : ordered;
    await prisma.plan.update({ where: { id: planId }, data: { pauseHistory: pauseHistory as never } });
    return { from: offer.from, until: offer.until, backOn, visibility, note };
  }
  const open = plan.isPaused ? history.at(-1) : undefined;
  const pause: PlanPause = {
    pausedAt: open?.pausedAt ?? startsAt(offer.from),
    resumedAt: null,
    reason: "coach",
    until: offer.until,
    resumeAt: zoned(backOn, "00:00", clock).toISOString(),
    visibility,
    ...(note ? { note } : {}),
  };
  await prisma.plan.update({
    where: { id: planId },
    data: { isPaused: true, pauseReason: note ?? "coach", pauseHistory: [...(open ? history.slice(0, -1) : history), pause] as never },
  });
  await changeState(userId, async (state) => {
    const monitoring = (state.monitoring ??= monitoringState());
    monitoring.quiet = { ...monitoring.quiet, [planId]: { until: offer.until, why: "paused", at: now.toISOString() } };
    monitoring.reminders = (monitoring.reminders ?? []).filter((r) => r.planId !== planId || r.sentAt);
    monitoring.reminders.push({ planId, dueAt: zoned(backOn, clock.morning, clock).toISOString(), kind: "return", bookedAt: now.toISOString() });
  });
  return { from: offer.from, until: offer.until, backOn, visibility, note };
}

/** Pause one or several plans together from a single coach offer (e.g. a bundled quiet check-in). */
export async function pausePlansUntil(
  userId: string,
  planIds: string[],
  until: string,
  now = new Date(),
  options: PauseOptions = {},
) {
  const uniqueIds = [...new Set(planIds.filter(Boolean))];
  if (!uniqueIds.length) throw new FollowThroughInputError("Plan not found");
  let result: Awaited<ReturnType<typeof pausePlanUntil>> | null = null;
  for (const id of uniqueIds) {
    result = await pausePlanUntil(userId, id, until, now, options.from, {
      visibility: options.visibility,
      note: options.note,
    });
  }
  return { ...result!, planIds: uniqueIds };
}

/** Plans whose coach pause has run out pick up again (the hourly job). Pauses without an end stay. */
export async function resumeDuePauses(now = new Date()) {
  const paused = await prisma.plan.findMany({ where: { isPaused: true, deletedAt: null }, select: { id: true, pauseHistory: true } });
  for (const plan of paused) {
    const history = (plan.pauseHistory as PlanPause[] | null) ?? [];
    const last = history.at(-1);
    if (!last?.resumeAt || last.resumedAt || Date.parse(last.resumeAt) > now.getTime()) continue;
    await prisma.plan.update({
      where: { id: plan.id },
      data: { isPaused: false, pauseReason: null, pauseHistory: [...history.slice(0, -1), { ...last, resumedAt: last.resumeAt }] as never },
    });
    logger.info(`Plan ${plan.id} picked up again after its pause through ${last.until}`);
  }
}

/** "Resume plan" before the day: the coach's quiet for the pause ends with it. */
export async function endPauseQuiet(userId: string, planId: string) {
  await changeState(userId, async (state) => {
    if (state.monitoring?.quiet?.[planId]?.why !== "paused") return;
    delete state.monitoring.quiet[planId];
    state.monitoring.reminders = (state.monitoring.reminders ?? []).filter((r) => r.planId !== planId || r.sentAt || r.kind !== "return");
  });
}
