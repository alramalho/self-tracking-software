import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek, subWeeks } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "../../../utils/prisma";
import { logger } from "../../../utils/logger";
import { getCoachPersonalityConfig } from "../../coachPersonalityService";
import { effortFor, planModel } from "../../aiModelIds";
import { gatewayGenerator } from "../../plan-design/generator";
import type { ObjectGenerator } from "../../plan-design/types";
import { changeState } from "../../follow-through/store";
import { FollowThroughInputError } from "../../follow-through/errors";
import { monitoringState } from "../monitoring/model";
import type { FollowThroughState, MissReasonId, PlanQuiet } from "@tsw/prisma/follow-through";
import { isMissedWeekAddressed } from "@tsw/prisma/follow-through/coach-inbox";
import { planWeekStatus } from "@tsw/prisma/follow-through/pace";
import { checkInTimes, resolveCheckTime, zoned } from "./commitment";
import { logFromWords } from "./logFromWords";
import { talkPrompt } from "./prompt";
import { turnSchema } from "./schema";
import type { CheckInClock, CheckInTimes, CoachTurn, TalkContext, TalkPlanContext, TalkRequest, TalkTurn } from "./types";

const MAX_QUESTIONS = 2;
const MAX_QUIET_DAYS = 30;
const MAX_COMMIT_DAYS = 7;
/** The longest pause the coach may offer: longer than this is a conversation, not a tap. */
export const MAX_PAUSE_DAYS = 14;
const ASK_AGAIN_DAYS = 3;
const REASON_WORDS: Record<TalkRequest["reason"], string> = {
  busy: "I was busy.",
  sick: "I've been sick or injured.",
  travel: "I'm travelling.",
  motivation: "I lost motivation.",
  other: "",
  talk: "",
};

const normalizePlanIds = (primary: string, extra?: string[]) => [...new Set([primary, ...(extra ?? [])].filter(Boolean))];
const cleanNote = (text?: string) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, 40) || "Recovering";

const sentences = (text: string) => text.replace(/\s*;\s*(\S)/g, (_, c: string) => `. ${c.toUpperCase()}`);
const words = (text: string, max: number) => sentences(text).trim().split(/\s+/).slice(0, max).join(" ");
/** The last screen asks nothing: any question the model left in it goes. */
const withoutQuestions = (text: string) =>
  (text.match(/[^.!?]+[.!?]*/g) ?? []).filter((s) => !s.trim().endsWith("?")).join("").trim();

/** The last day of the plan week (weeks run Sunday to Saturday, like the at-risk count). */
export const endOfWeek = (today: string) => {
  const day = parseISO(today);
  return format(addDays(day, 6 - day.getDay()), "yyyy-MM-dd");
};

const dayWithin = (value: string, today: string, days: number) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= today && value <= format(addDays(parseISO(today), days), "yyyy-MM-dd");

/**
 * The days a pause offer covers: from the first day they couldn't (at most two weeks back, never after today)
 * through the last (at most two weeks ahead). A stretch that is already over is still offered, so the plan shows
 * why those days are empty (1 Dec 2026: "the tattoo kept me off Friday to Sunday" got no pause at all). One day
 * that is today or already past changes nothing, so it is no offer.
 */
export function pauseOffer(turn: Pick<CoachTurn, "pauseFrom" | "until">, today: string) {
  const back = format(addDays(parseISO(today), -MAX_PAUSE_DAYS), "yyyy-MM-dd");
  const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (!isDay(turn.until) || !dayWithin(turn.until, back, 2 * MAX_PAUSE_DAYS)) return null;
  const named = isDay(turn.pauseFrom) && turn.pauseFrom >= back ? turn.pauseFrom : turn.until > today ? today : "";
  const from = named > today ? today : named;
  if (!from || from > turn.until) return null;
  if (from === turn.until && turn.until <= today) return null;
  return { from, until: turn.until };
}

/**
 * The owner's rules, enforced after the model: at most two questions, "not sure" always ends with an
 * ask-again, a named day ends with a commitment the coach checks on, and quiet days are real dates.
 * Once the conversation is over the plan's alert is answered: until the committed or return day, or
 * else for the rest of the week (13 Nov 2026: answering only for the day brought the same "What got in
 * the way?" back every morning after the owner had already said why).
 */
const ANY_TIME: CheckInTimes = { earliestToday: "00:00", latest: "22:00", usual: "20:00" };

export function settleTurn(
  turn: CoachTurn,
  request: TalkRequest,
  today: string,
  times: CheckInTimes = ANY_TIME,
  contextPlanIds: string[] = [],
) {
  const answered = request.turns.length;
  let action = request.notSure ? "ask_again" : turn.action;
  // Did it, didn't log: no question and no date, the app opens logging. The alert counts as answered.
  // It can come with a pause ("gym Monday, the tattoo kept me off before that"): then both are offered.
  const logIt = !request.notSure && (action === "log" || turn.didSessions);
  if (action === "log") action = "none";
  const basePause = action === "pause" ? pauseOffer(turn, today) : null;
  const validPlanIds = contextPlanIds.length
    ? (turn.pausePlanIds ?? []).filter((id) => contextPlanIds.includes(id))
    : [];
  const pause = basePause
    ? {
        ...basePause,
        note: cleanNote(turn.pauseNote),
        planIds: validPlanIds.length ? [...new Set(validPlanIds)] : [...contextPlanIds],
      }
    : null;
  if (action === "pause") action = "none";
  const limit = action === "commit" ? MAX_COMMIT_DAYS : MAX_QUIET_DAYS;
  let until = dayWithin(turn.until, today, limit) ? turn.until : "";
  if (action === "ask_again" && !until) until = format(addDays(parseISO(today), ASK_AGAIN_DAYS), "yyyy-MM-dd");
  if (action !== "none" && !until) action = "none";
  const asks = turn.ask === "text" && answered < MAX_QUESTIONS && !request.notSure && action !== "commit" && !logIt && !pause;
  const ask = asks ? "text" : "none";
  const commitDay = action === "commit" ? until : null;
  const checkAt = commitDay ? resolveCheckTime(commitDay, today, turn.checkAt, times) : null;
  // The time on screen is the time booked, even when the model's time had to move.
  const booked = (text: string) => (checkAt && turn.checkAt && turn.checkAt !== checkAt ? text.split(turn.checkAt).join(checkAt) : text);
  const say = booked(ask === "none" ? withoutQuestions(turn.say) : turn.say);
  const detail = booked(ask === "none" ? withoutQuestions(turn.detail) : turn.detail);
  // "Not sure yet" always says when the coach will ask again, even if the model left it out.
  const askDay = until ? format(parseISO(until), "EEEE") : "";
  const namesDay = askDay && new RegExp(`\\b(again|revisit|${askDay})\\b`, "i").test(`${say} ${detail}`);
  const askAgain = action === "ask_again" && !namesDay ? `I'll ask again ${askDay}.` : "";
  const shown: TalkTurn = {
    say: words(say || detail, 12) || "Got it.",
    detail: [say ? words(detail, 30) : "", askAgain].filter(Boolean).join(" "),
    ask,
    placeholder: ask === "text" ? words(turn.placeholder, 5) : "",
    quietUntil: action === "quiet" ? until : null,
    commitment: commitDay ? { day: commitDay, checkAt } : null,
    logIt,
    logDraft: null,
    pause,
    pauseUntil: pause && pause.until > today ? pause.until : null,
  };
  const why: Record<string, PlanQuiet["why"]> = { quiet: "away", ask_again: "not_sure", commit: "committed" };
  const quiet: Omit<PlanQuiet, "at"> | null =
    action !== "none" ? { until, why: why[action] } : ask === "none" ? { until: endOfWeek(today), why: "answered" } : null;
  return { shown, quiet, commitDay, over: ask === "none" };
}

async function talkContext(userId: string, requestedPlanIds: string[]): Promise<TalkContext & { clock: CheckInClock; planIds: string[] }> {
  const [user, ownedPlans, row] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true, coachPersonality: true } }),
    prisma.plan.findMany({
      where: { id: { in: requestedPlanIds }, userId, deletedAt: null },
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
        activities: { select: { id: true, title: true } },
        sessions: { select: { date: true } },
      },
    }),
    prisma.coachingState.findUnique({ where: { userId }, select: { data: true } }),
  ]);
  const byId = new Map(ownedPlans.map((p) => [p.id, p]));
  const ordered = requestedPlanIds.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
  const primary = ordered[0];
  if (!primary) throw new FollowThroughInputError("Plan not found");
  const followThroughState = row?.data as FollowThroughState | undefined;
  const support = followThroughState?.supports?.[primary.id];
  const timezone = support?.timezone || user.timezone || "Europe/Berlin";
  const clock = { timezone, morning: support?.preferences.dayReminderTime ?? "09:00" };
  const coach = getCoachPersonalityConfig(user.coachPersonality);
  const now = new Date();
  const today = formatInTimeZone(now, timezone, "yyyy-MM-dd");
  const twoWeeksAgo = new Date(now.getTime() - 14 * 86_400_000);
  const { plansService } = await import("../../plansService");
  const plans: TalkPlanContext[] = await Promise.all(
    ordered.map(async (p) => {
      const activityIds = p.activities.map((a) => a.id);
      const [last, recentEntries, achievement] = await Promise.all([
        prisma.activityEntry.findFirst({
          where: { userId, deletedAt: null, activityId: { in: activityIds } },
          orderBy: { datetime: "desc" },
          select: { datetime: true },
        }),
        prisma.activityEntry.findMany({
          where: { userId, deletedAt: null, activityId: { in: activityIds }, datetime: { gte: twoWeeksAgo } },
          select: { activityId: true, datetime: true, deletedAt: true },
        }),
        plansService.calculatePlanAchievement(p.id).catch(() => null),
      ]);
      const lastLog = last ? formatInTimeZone(last.datetime, timezone, "yyyy-MM-dd") : null;
      const since = lastLog ?? formatInTimeZone(p.createdAt, timezone, "yyyy-MM-dd");
      const quietDays = Math.max(0, differenceInCalendarDays(parseISO(today), parseISO(since)));
      const planTz = followThroughState?.supports?.[p.id]?.timezone || timezone;
      const week = planWeekStatus({
        plan: p,
        entries: recentEntries,
        now,
        timezone: planTz,
        unavailableDays: followThroughState?.unavailableDays,
      });
      const rawMissed = achievement?.missedLastWeek ?? null;
      const missedLastWeek = rawMissed
        ? {
            done: rawMissed.done,
            target: rawMissed.target,
            inARow: rawMissed.inARow,
            streakBefore: rawMissed.streakBefore,
            streakAfter: rawMissed.streakAfter,
            unaddressed: !isMissedWeekAddressed(followThroughState, p.id, now, planTz),
          }
        : null;
      return {
        id: p.id,
        goal: p.goal,
        emoji: p.emoji,
        timesPerWeek: p.timesPerWeek,
        activities: p.activities.map((a) => a.title),
        lastLog,
        quietDays,
        thisWeek: {
          status: week.status,
          doneDays: week.doneDays,
          target: week.target,
          needed: week.needed,
          openDays: week.openDays,
          daysLeft: week.daysLeft,
          loggedToday: week.loggedToday,
        },
        missedLastWeek,
      };
    }),
  );
  const planIds = plans.map((p) => p.id);
  const history = await recentTalk(userId, planIds, timezoneOf(row, user.timezone, primary.id));
  const maxQuiet = Math.max(...plans.map((p) => p.quietDays ?? 0));
  return {
    clock,
    planIds,
    coach: { name: coach.displayName, persona: coach.systemPrompt },
    checkIn: checkInTimes(now, clock),
    morningCheckIn: clock.morning,
    plan: {
      goal: primary.goal,
      emoji: primary.emoji,
      timesPerWeek: primary.timesPerWeek,
      activities: primary.activities.map((a) => a.title),
    },
    plans,
    today,
    weekday: formatInTimeZone(now, timezone, "EEEE"),
    lastLog: plans[0].lastLog,
    quietDays: maxQuiet,
    history,
  };
}

const HISTORY_DAYS = 21;
const HISTORY_MESSAGES = 16;

const timezoneOf = (row: { data: unknown } | null, userTimezone: string | null, planId: string) =>
  (row?.data as FollowThroughState | undefined)?.supports?.[planId]?.timezone || userTimezone || "Europe/Berlin";

/**
 * What the person and the coach said in the last three weeks about these plan(s) (or with no plan attached),
 * oldest first, so the coach doesn't ask again what they already answered.
 */
async function recentTalk(userId: string, planIds: string[], timezone: string): Promise<TalkContext["history"]> {
  const messages = await prisma.message.findMany({
    where: {
      chat: { userId, type: "COACH" },
      createdAt: { gte: new Date(Date.now() - HISTORY_DAYS * 86_400_000) },
      OR: [{ planId: { in: planIds } }, { planId: null }],
      role: { in: ["USER", "COACH"] },
    },
    orderBy: { createdAt: "desc" },
    take: HISTORY_MESSAGES,
    select: { createdAt: true, role: true, content: true },
  });
  return messages.reverse().map((m) => ({
    day: formatInTimeZone(m.createdAt, timezone, "yyyy-MM-dd EEE"),
    from: m.role === "USER" ? "them" : "you",
    text: m.content.replace(/\{\{plan:[^|}]+\|([^}]+)\}\}/g, "$1").slice(0, 300),
  }));
}

/** Both sides land in the coach chat, so the full coach and its history know what was said. */
async function remember(userId: string, planIds: string[], said: string, shown: TalkTurn) {
  const chat = await prisma.chat.findFirst({ where: { userId, type: "COACH" }, orderBy: { updatedAt: "desc" } });
  if (!chat) return;
  const singlePlanId = planIds.length === 1 ? planIds[0] : null;
  const metadata = { source: "talk_to_coach", ...(planIds.length > 1 ? { planIds } : {}) };
  if (said) await prisma.message.create({ data: { chatId: chat.id, planId: singlePlanId, role: "USER", senderId: userId, content: said, metadata } });
  await prisma.message.create({
    data: { chatId: chat.id, planId: singlePlanId, role: "COACH", content: [shown.say, shown.detail].filter(Boolean).join(" "), metadata },
  });
  await prisma.chat.update({ where: { id: chat.id }, data: { updatedAt: new Date() } });
}

/** One screen of Talk to coach: the coach's line, maybe one question, maybe quieting the plan(s). */
export async function talkTurn(userId: string, planId: string, request: TalkRequest, generate: ObjectGenerator = gatewayGenerator) {
  const requestedIds = normalizePlanIds(planId, request.planIds);
  const context = await talkContext(userId, requestedIds);
  const model = planModel("quick");
  const { object } = await generate({
    name: "talkTurn",
    schema: turnSchema,
    system: talkPrompt(context.coach.persona),
    prompt: JSON.stringify({
      ...context,
      clock: undefined,
      planIds: undefined,
      coach: context.coach.name,
      reason: request.reason,
      turns: request.turns,
      notSure: request.notSure,
    }),
    model,
    effort: effortFor(model),
  });
  const settled = settleTurn(object, request, context.today, context.checkIn, context.planIds);
  if (settled.over) await finish(userId, context.planIds, request, settled, context);
  const { shown } = settled;
  // Did it, didn't log: what they already said becomes the log, when it's sure enough.
  if (shown.logIt) shown.logDraft = await logFromWords(userId, planId, request.turns.map((t) => t.answer).join("\n"));
  const latest = request.turns.at(-1);
  const said = request.notSure ? "Not sure yet." : latest ? latest.answer : REASON_WORDS[request.reason];
  await remember(userId, context.planIds, said, shown).catch((error) => logger.warn("Talk to coach: chat copy failed", { error }));
  return shown;
}

/**
 * The conversation is over, so whatever the coach was waiting on is answered: the alert(s) go quiet
 * (until the committed or return day, or for the week), open nudges are resolved, missed weeks count
 * as answered on every device, and a committed day (or the morning after a trip) gets its check-in push.
 */
async function finish(
  userId: string,
  planIds: string[],
  request: TalkRequest,
  settled: ReturnType<typeof settleTurn>,
  context: TalkContext & { clock: CheckInClock },
) {
  const now = new Date();
  await changeState(userId, async (state) => {
    const monitoring = (state.monitoring ??= monitoringState());
    for (const id of planIds) {
      if (settled.quiet) monitoring.quiet = { ...monitoring.quiet, [id]: { ...settled.quiet, at: now.toISOString() } };
      for (const nudge of monitoring.requests)
        if (nudge.kind === "nudge" && nudge.planIds.includes(id) && !nudge.resolvedAt && !nudge.closedAt)
          nudge.resolvedAt = now.toISOString();
    }
    // One push: on a named day at the check-in time, or the morning after a trip. Skipped once they log.
    const commitment = settled.shown.commitment;
    const awayUntil = settled.quiet?.why === "away" ? settled.quiet.until : null;
    const check = commitment?.checkAt
      ? { kind: "commitment" as const, at: zoned(commitment.day, commitment.checkAt, context.clock) }
      : awayUntil
        ? { kind: "return" as const, at: zoned(format(addDays(parseISO(awayUntil), 1), "yyyy-MM-dd"), context.clock.morning, context.clock) }
        : null;
    if (commitment || awayUntil)
      monitoring.reminders = (monitoring.reminders ?? []).filter((r) => !planIds.includes(r.planId) || r.sentAt);
    if (check) {
      // Book on the primary plan so a bundled check-in doesn't fire 3 identical pushes at once.
      monitoring.reminders!.push({ planId: planIds[0], dueAt: check.at.toISOString(), kind: check.kind, bookedAt: now.toISOString() });
    }
    if (request.missed) {
      const week = format(startOfWeek(subWeeks(parseISO(context.today), 1)), "yyyy-MM-dd");
      const reason: MissReasonId = request.reason === "talk" ? "other" : request.reason;
      for (const id of planIds) {
        state.missedWeeks = { ...state.missedWeeks, [id]: { week, reason, days: [], answeredAt: now.toISOString() } };
      }
    }
  });
}

/**
 * "Yes, log it" on a gone-quiet alert, after the logs are saved: like a talk that ended in logging, the
 * alert is answered for the rest of the week and any open nudge about the plan(s) is resolved.
 */
export async function caughtUp(userId: string, planId: string | string[]) {
  const planIds = Array.isArray(planId) ? [...new Set(planId.filter(Boolean))] : [planId];
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timezone: true } });
  const now = new Date();
  await changeState(userId, async (state) => {
    const valid = planIds.filter((id) => !!state.supports[id]);
    if (!valid.length) throw new FollowThroughInputError("Plan not found");
    const monitoring = (state.monitoring ??= monitoringState());
    for (const id of valid) {
      const timezone = state.supports[id]?.timezone || user.timezone || "Europe/Berlin";
      const until = endOfWeek(formatInTimeZone(now, timezone, "yyyy-MM-dd"));
      monitoring.quiet = { ...monitoring.quiet, [id]: { until, why: "answered", at: now.toISOString() } };
      for (const nudge of monitoring.requests)
        if (nudge.kind === "nudge" && nudge.planIds.includes(id) && !nudge.resolvedAt && !nudge.closedAt)
          nudge.resolvedAt = now.toISOString();
    }
  });
}

/** "Keep nudging me": undo the quiet a turn just set. */
export async function endQuiet(userId: string, planId: string | string[]) {
  const planIds = Array.isArray(planId) ? planId : [planId];
  await changeState(userId, async (state) => {
    if (!state.monitoring?.quiet) return;
    for (const id of planIds) delete state.monitoring.quiet[id];
  });
}
