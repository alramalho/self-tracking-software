import { interview } from "../services/follow-through/onboarding/interview/service";
import {
  goalGuidance,
  goalGuidanceRequestSchema,
} from "../services/follow-through/onboarding/interview/guidance";
import { getInterviewContext } from "../services/follow-through/onboarding/interview/context";
import { interviewRequestSchema } from "../services/follow-through/onboarding/interview/schema";
import { classifyGoal, designOptions, nextSubgoalQuestion, activityKey } from "../services/plan-design/service";
import { redesignPlan } from "../services/plan-design/apply";
import { planDesignDraftSchema } from "../services/plan-design/draft";
import { baselineFromLogs } from "../services/plan-design/baseline";
import { confirmLogsQuestion, loggedActivities } from "../services/plan-design/history";
import { activityTheGoalIsAbout, loggedActivityNamed } from "../services/plan-design/relevantActivity";
import { healthSafeActivityFilter } from "../services/health/apple/ai-boundary";
import { prisma } from "../utils/prisma";
import { classifyRequestSchema, optionsRequestSchema, subgoalRequestSchema } from "../services/plan-design/requests";
import { formatInTimeZone } from "date-fns-tz";
import { FollowThroughInputError } from "../services/follow-through/errors";
import rateLimit from "express-rate-limit";
import { calendarSessions } from "../services/follow-through/calendar";
import { coachingOffer } from "../services/follow-through/onboarding/billing";
import { draftSchema } from "../services/follow-through/onboarding/schema";
import { sharedRequest } from "../services/plan-design/sharedRequest";
import { readProgress, recordProgress } from "../services/plan-design/progress";
import type { DesignProgress } from "@tsw/prisma/follow-through";
import {
  nextQuestion,
  saveDraft,
  finishOnboarding,
} from "../services/follow-through/onboarding/service";
import { preferencesSchema } from "../services/follow-through/schema";
import { Router, type Response } from "express";
import { skipCoverage } from "@tsw/prisma/follow-through/coverage";
import { z } from "zod/v4";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { requireAiAllowance } from "../utils/fairUse";
import {
  snapshot,
  configure,
  createSession,
  timer,
  outcome,
  move,
} from "../services/follow-through/service";
import {
  dateKey,
  supportSchema,
  time,
} from "../services/follow-through/schema";
import { changeState } from "../services/follow-through/store";
import { addDaysToDateKey, getPlanWeekStartKey } from "@tsw/prisma/plan-week";
import { logger } from "../utils/logger";
import { startPlanMonitoring } from "../services/coach/monitoring/service";
import { monitoringState } from "../services/coach/monitoring/model";
import { answerNudge } from "../services/coach/monitoring/requests";
import { caughtUp, endQuiet, talkTurn } from "../services/coach/talk/service";
import { talkPauseRequestSchema, talkRequestSchema } from "../services/coach/talk/schema";
import { designContinuation } from "../services/coach/continue/service";
import { pausePlansUntil } from "../services/coach/talk/pause";
import {
  buildUnavailableBlocks,
  mergeUnavailableBlocks,
  removeUnavailableBlock,
} from "../services/coach/schedule/reprocess";
import { onboardingNotificationService } from "../services/onboardingNotificationService";

const router = Router();
type Operation = (req: AuthenticatedRequest, res: Response) => Promise<unknown>;
const handle =
  (operation: Operation) =>
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      await operation(req, res);
    } catch (error) {
      if (error instanceof z.ZodError) {
        res
          .status(400)
          .json({ error: error.issues[0]?.message ?? "Invalid input" });
        return;
      }
      logger.warn("Follow-through request failed", { error });
      res.status(400).json({
        error:
          error instanceof FollowThroughInputError
            ? error.message
            : "Could not save changes. Please retry.",
      });
    }
  };
router.use(requireAuth);
// The two buttons on the coach's silent "you've gone quiet" message.
router.post("/nudges/:messageId", handle(async (req, res) => {
  const { action } = z.object({ action: z.enum(["remind", "archive"]) }).parse(req.body);
  res.json(await answerNudge(req.user!.id, String(req.params.messageId), action));
}));

router.post("/coaching/presence", handle(async (req, res) => {
  await changeState(req.user!.id, async state => {
    state.monitoring ??= monitoringState();
    state.monitoring.viewingUntil = new Date(Date.now() + 90000).toISOString();
  });
  res.json({ ok: true });
}));
router.post("/coaching/resume", handle(async (req, res) => {
  const { planId } = z.object({ planId: z.string().max(200) }).parse(req.body);
  await changeState(req.user!.id, async state => {
    if (!state.supports[planId]) throw new FollowThroughInputError("Plan not found");
    if (state.monitoring) state.monitoring.pausedPlanIds = state.monitoring.pausedPlanIds.filter(id => id !== planId);
  });
  res.json({ ok: true });
}));
// "What got in the way?" for a missed week, and this week's days: told to the coach as context, not as a chat message.
router.post("/plans/:planId/missed-week", handle(async (req, res) => {
  const answer = z.object({
    week: dateKey,
    reason: z.enum(["busy", "sick", "travel", "motivation"]),
    days: z.array(dateKey).max(7),
  }).parse(req.body);
  const planId = String(req.params.planId);
  await changeState(req.user!.id, async state => {
    if (!state.supports[planId]) throw new FollowThroughInputError("Plan not found");
    state.missedWeeks = { ...state.missedWeeks, [planId]: { ...answer, answeredAt: new Date().toISOString() } };
  });
  res.json({ ok: true });
}));
// "Not now" on the Coach tab's "What did you cover?": two in a row keep it quiet for two weeks.
router.post("/plans/:planId/coverage/skip", handle(async (req, res) => {
  const planId = String(req.params.planId);
  await changeState(req.user!.id, async state => {
    if (!state.supports[planId]) throw new FollowThroughInputError("Plan not found");
    state.coverage = { ...state.coverage, [planId]: skipCoverage(state.coverage?.[planId]) };
  });
  res.json({ ok: true });
}));
// Talk to coach: one screen per call. The coach writes it; nothing is sent in the person's name.
router.post(
  "/plans/:planId/talk",
  requireAiAllowance,
  rateLimit({
    windowMs: 60000,
    max: 12,
    keyGenerator: (req) => (req as AuthenticatedRequest).user!.id,
    standardHeaders: true,
    legacyHeaders: false,
  }),
  handle(async (req, res) =>
    res.json(await talkTurn(req.user!.id, String(req.params.planId), talkRequestSchema.parse(req.body))),
  ),
);
// "Continue my plan" from the Coach tab: the next two weeks, designed now, accepted in the same screen.
router.post(
  "/plans/:planId/continue",
  requireAiAllowance,
  rateLimit({
    windowMs: 60000,
    max: 6,
    keyGenerator: (req) => (req as AuthenticatedRequest).user!.id,
    standardHeaders: true,
    legacyHeaders: false,
  }),
  handle(async (req, res) => {
    const body = z
      .object({ feedback: z.string().trim().max(1000).nullish(), replaces: z.string().max(64).nullish() })
      .parse(req.body ?? {});
    res.json(
      await designContinuation(req.user!.id, String(req.params.planId), {
        feedback: body.feedback ?? null,
        replaces: body.replaces ?? null,
      }),
    );
  }),
);
// "Yes, log it" on a gone-quiet alert: they logged what they'd done, so the alert(s) are answered for the week.
router.post("/plans/:planId/caught-up", handle(async (req, res) => {
  const extra = Array.isArray(req.body?.planIds)
    ? req.body.planIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
    : [];
  const planIds = [...new Set([String(req.params.planId), ...extra])];
  await caughtUp(req.user!.id, planIds);
  res.json({ ok: true });
}));
// "Pause until …" after the coach offered it in Talk to coach: pauses one or several plans privately or publicly with a note.
router.post("/plans/:planId/pause", handle(async (req, res) => {
  const body = talkPauseRequestSchema.parse(req.body ?? {});
  const planIds = body.planIds?.length ? body.planIds : [String(req.params.planId)];
  res.json(
    await pausePlansUntil(req.user!.id, planIds, body.until, new Date(), {
      from: body.from,
      visibility: body.visibility,
      note: body.note ?? null,
    }),
  );
}));
// "Keep nudging me" after the coach went quiet on one or several plans.
router.delete("/plans/:planId/quiet", handle(async (req, res) => {
  const raw = typeof req.query.planIds === "string" ? req.query.planIds.split(",").filter(Boolean) : [];
  const planIds = [...new Set([String(req.params.planId), ...raw])];
  await endQuiet(req.user!.id, planIds);
  res.json({ ok: true });
}));
// "Keep going this week" on a missed-week check-in: marks last week's miss as addressed without silencing this week's accountability.
router.post("/plans/:planId/keep-going", handle(async (req, res) => {
  const planId = String(req.params.planId);
  const now = new Date();
  await changeState(req.user!.id, async (state) => {
    const timezone = req.user?.timezone || state.supports[planId]?.timezone || "UTC";
    const prevWeekStartKey = addDaysToDateKey(getPlanWeekStartKey(now, timezone), -7);
    state.missedWeeks = {
      ...(state.missedWeeks ?? {}),
      [planId]: { week: prevWeekStartKey, reason: "other", days: [], answeredAt: now.toISOString() },
    };
  });
  res.json({ ok: true });
}));
// Dismiss a coach auto-pause or auto-archive notice after acknowledging or acting on it.
router.post("/inactivity-notices/:noticeId/dismiss", handle(async (req, res) => {
  const noticeId = String(req.params.noticeId);
  const now = new Date().toISOString();
  await changeState(req.user!.id, async (state) => {
    const notices = state.monitoring?.inactivityNotices;
    if (!notices) return;
    for (const notice of notices) {
      if (notice.id === noticeId) notice.dismissedAt = now;
    }
  });
  res.json({ ok: true });
}));
// Unavailable days (e.g. flying, travelling, sick): add manually or clear a saved block.
router.post("/unavailable-days", handle(async (req, res) => {
  const body = z
    .object({
      from: dateKey,
      until: dateKey,
      label: z.string().trim().min(1).max(40),
      planIds: z.union([z.literal("all"), z.array(z.string().min(1)).max(12)]).optional().default("all"),
    })
    .refine((data) => data.from <= data.until, { message: "End date must be on or after start date" })
    .parse(req.body ?? {});
  const now = new Date();
  const timezone = req.user?.timezone || "UTC";
  const todayKey = formatInTimeZone(now, timezone, "yyyy-MM-dd");
  const blocks = buildUnavailableBlocks(
    [
      {
        fromDate: body.from,
        toDate: body.until,
        label: body.label,
        scope: body.planIds === "all" ? "all_plans" : "plans",
        planIds: body.planIds === "all" ? [] : body.planIds,
      },
    ],
    "manual",
    now,
  );
  await changeState(req.user!.id, async (state) => {
    state.unavailableDays = mergeUnavailableBlocks(state.unavailableDays, blocks, todayKey);
  });
  res.json({ block: blocks[0] });
}));
router.delete("/unavailable-days/:blockId", handle(async (req, res) => {
  const blockId = String(req.params.blockId);
  await changeState(req.user!.id, async (state) => {
    state.unavailableDays = removeUnavailableBlock(state.unavailableDays, blockId);
  });
  res.json({ ok: true });
}));
router.get(
  "/calendar",
  handle(async (req, res) => res.json(await calendarSessions(req.user!))),
);
router.get(
  "/onboarding/offer",
  handle(async (req, res) => res.json(await coachingOffer(req.user!))),
);
router.post(
  "/onboarding/next",
  requireAiAllowance,
  rateLimit({
    windowMs: 60000,
    max: 10,
    keyGenerator: (req) => (req as AuthenticatedRequest).user!.id,
    standardHeaders: true,
    legacyHeaders: false,
  }),
  handle(async (req, res) =>
    res.json(await nextQuestion(draftSchema.parse(req.body))),
  ),
);
// Plan design: outcome or consistency, one optional sub-goal question, then two routes.
const designLimit = rateLimit({
  windowMs: 60000,
  max: 12,
  keyGenerator: (req) => (req as AuthenticatedRequest).user!.id,
  standardHeaders: true,
  legacyHeaders: false,
});
router.post(
  "/onboarding/design/classify",
  requireAiAllowance,
  designLimit,
  handle(async (req, res) => {
    const input = classifyRequestSchema.parse(req.body);
    // The coach reads what they already logged, so it confirms their history instead of asking for it.
    const history = await loggedActivities(req.user!.id);
    // Jev reads the goal for a logged habit while the coach classifies it, so it adds no wait.
    const [{ usage, ...result }, aboutLogged] = await Promise.all([
      classifyGoal({
        goal: input.goal,
        existingActivities: history.map(({ baseline, emoji: _emoji, ...a }) => ({ ...a, recentLogs: baseline?.text ?? null })),
      }),
      activityTheGoalIsAbout(input.goal, history),
    ]);
    // Their own activity, under their own name, so the plan builds on its logs instead of starting a twin.
    const logged = loggedActivityNamed(history, result.activity.title) ?? aboutLogged;
    const activity = logged ? { ...result.activity, title: logged.title, measure: logged.measure } : result.activity;
    const loggedBaseline = logged?.baseline ?? null;
    const baselineQuestion = loggedBaseline ? confirmLogsQuestion(loggedBaseline) : result.baselineQuestion;
    logger.info("Plan design classified", { userId: req.user!.id, orientation: result.orientation, matchedActivity: !!logged, fromLogs: !!loggedBaseline, usage });
    res.json({ ...result, baselineQuestion, activity: { key: activityKey(activity.title), ...activity }, loggedBaseline });
  }),
);
// Creating a plan inside the app: a starting point measured from the person's own logs, when there are enough.
router.get(
  "/onboarding/design/baseline",
  handle(async (req, res) => {
    const { title, measure } = z.object({ title: z.string().min(1).max(40), measure: z.string().min(1).max(24) }).parse(req.query);
    const now = new Date();
    const activity = await prisma.activity.findFirst({
      where: { userId: req.user!.id, deletedAt: null, title: { equals: title, mode: "insensitive" }, measure },
      select: { id: true },
    });
    if (!activity) {
      res.json({ baseline: null });
      return;
    }
    const entries = await prisma.activityEntry.findMany({
      where: { ...healthSafeActivityFilter, userId: req.user!.id, activityId: activity.id, deletedAt: null, datetime: { gte: new Date(now.getTime() - 28 * 86400000) } },
      select: { datetime: true, quantity: true },
    });
    res.json({ baseline: baselineFromLogs(entries, { title, measure, now }) });
  }),
);
// "Plan this with my coach" for a plan that already exists: the same reviewed design, applied to it.
router.post(
  "/plans/:planId/redesign",
  handle(async (req, res) => {
    const { design } = z.object({ design: planDesignDraftSchema }).parse(req.body);
    res.json(await redesignPlan(req.user!, String(req.params.planId), design));
    startPlanMonitoring(req.user!);
  }),
);
router.post(
  "/onboarding/design/subgoal",
  requireAiAllowance,
  designLimit,
  handle(async (req, res) => {
    const { question } = await nextSubgoalQuestion(subgoalRequestSchema.parse(req.body));
    res.json({ question });
  }),
);
router.post(
  "/onboarding/design/options",
  requireAiAllowance,
  designLimit,
  handle(async (req, res) => {
    const { timezone, progressId, ...input } = optionsRequestSchema.parse(req.body);
    const startDate = formatInTimeZone(new Date(), timezone || "UTC", "yyyy-MM-dd");
    const userId = req.user!.id;
    const result = await sharedRequest(userId, { ...input, startDate }, async () => {
      const report = progressId ? (p: DesignProgress) => recordProgress(userId, progressId, p) : undefined;
      const designed = await designOptions({ ...input, startDate }, undefined, report);
      logger.info("Plan design generated", { userId: req.user!.id, status: designed.status, usage: designed.usage });
      return designed;
    });
    res.json({ status: result.status, question: result.question, coachNote: result.coachNote, baseline: result.baseline, options: result.options, startDate });
  }),
);
router.get(
  "/onboarding/design/progress/:progressId",
  handle(async (req, res) => res.json({ progress: readProgress(req.user!.id, String(req.params.progressId)) })),
);
router.post(
  "/onboarding/interview",
  requireAiAllowance,
  rateLimit({
    windowMs: 60000,
    max: 20,
    keyGenerator: (req) => (req as AuthenticatedRequest).user!.id,
    standardHeaders: true,
    legacyHeaders: false,
  }),
  handle(async (req, res) => {
    const input = interviewRequestSchema.parse(req.body);
    const context = await getInterviewContext(req.user!.id, input.state);
    return res.json(await interview(input, context));
  }),
);
router.post(
  "/onboarding/goal-guidance",
  requireAiAllowance,
  rateLimit({
    windowMs: 60000,
    max: 60,
    keyGenerator: (req) => (req as AuthenticatedRequest).user!.id,
    standardHeaders: true,
    legacyHeaders: false,
  }),
  handle(async (req, res) =>
    res.json(await goalGuidance(goalGuidanceRequestSchema.parse(req.body))),
  ),
);
router.put(
  "/onboarding/draft",
  handle(async (req, res) =>
    res.json(await saveDraft(req.user!.id, draftSchema.parse(req.body))),
  ),
);
router.post(
  "/onboarding/finish",
  handle(async (req, res) => {
    const body = z
      .object({ draft: draftSchema, preferences: preferencesSchema })
      .parse(req.body);
    const firstTime = !req.user!.onboardingCompletedAt;
    const result = await finishOnboarding(req.user!, body.draft, body.preferences);
    res.json(result);
    startPlanMonitoring(req.user!);
    if (firstTime) void onboardingNotificationService.sendOnboardingCompleted(req.user!, body.preferences.coaching);
  }),
);
router.get(
  "/",
  handle(async (req, res) => res.json(await snapshot(req.user!))),
);
router.put(
  "/plans/:id",
  handle(async (req, res) => {
    const support = supportSchema.parse({ ...req.body, planId: req.params.id });
    const result = await configure(req.user!, support);
    res.json(result);
    startPlanMonitoring(req.user!);
  }),
);
router.post(
  "/sessions",
  handle(async (req, res) => {
    const body = z
      .object({ planId: z.string(), date: dateKey, time: time.nullable() })
      .parse(req.body);
    return res.json(
      await createSession(req.user!, body.planId, body.date, body.time),
    );
  }),
);
router.post(
  "/sessions/:id/timer",
  handle(async (req, res) => {
    const body = z
      .object({ action: z.enum(["START", "PAUSE", "FINISH"]) })
      .parse(req.body);
    return res.json(await timer(req.user!.id, req.params.id, body.action));
  }),
);
router.post(
  "/sessions/:id/outcome",
  handle(async (req, res) => {
    const body = z
      .object({
        outcome: z.enum(["DONE", "PARTLY", "SKIPPED"]),
        entryId: z.string().optional(),
      })
      .parse(req.body);
    return res.json(
      await outcome(req.user!.id, req.params.id, body.outcome, body.entryId),
    );
  }),
);
router.patch(
  "/sessions/:id",
  handle(async (req, res) => {
    const body = z
      .object({ date: dateKey, time: time.nullable() })
      .parse(req.body);
    return res.json(
      await move(req.user!.id, req.params.id, body.date, body.time),
    );
  }),
);
router.post(
  "/checks/:id",
  handle(async (req, res) => {
    const { action } = z
      .object({ action: z.enum(["ANSWER", "DISMISS"]) })
      .parse(req.body);
    await changeState(req.user!.id, async (state) => {
      const check = state.checks[req.params.id];
      if (!check) throw new FollowThroughInputError("Check-in not found");
      if (action === "ANSWER") check.answeredAt = new Date().toISOString();
      else check.dismissedAt = new Date().toISOString();
    });
    return res.sendStatus(204);
  }),
);
router.post(
  "/reach-outs",
  handle(async (req, res) => {
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
    await changeState(req.user!.id, async (state) => {
      state.pausedAt = enabled ? null : new Date().toISOString();
      state.monitoring ??= monitoringState();
      state.monitoring.outreachPaused = !enabled;
      if (enabled) state.monitoring.pausedPlanIds = [];
      if (enabled)
        for (const check of Object.values(state.checks))
          if (!check.answeredAt) check.answeredAt = new Date().toISOString();
    });
    return res.sendStatus(204);
  }),
);
export const followThroughRouter: Router = router;
