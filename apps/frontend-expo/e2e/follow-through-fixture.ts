import { interviewFixture } from "./interview-fixture";
import { bracket, exampleFor, startDate as exampleStart } from "./design-examples";
import { skipCoverage } from "@tsw/prisma/follow-through/coverage";
import type {
  FollowThroughState,
  OnboardingDraft,
} from "@tsw/prisma/follow-through";
import { randomUUID } from "node:crypto";
// The person's own Running logs, as the backend measures them. Hand-written fixture.
const loggedRunning = {
  text: "Running: 9 sessions in the last 4 weeks, about 2.3 a week. Typically 5 km, longest 7 km.",
  measurements: [
    { metric: "sessions_per_week", value: 2.3, unit: "per week", sourceQuote: "from your logs, last 4 weeks" },
    { metric: "typical_quantity", value: 5, unit: "km", sourceQuote: "from your logs, last 4 weeks" },
    { metric: "longest_quantity", value: 7, unit: "km", sourceQuote: "from your logs, last 4 weeks" },
  ],
};

const designStarted = new Map<string, number>();
export const freshSupport = (): FollowThroughState => ({
  version: 1,
  enabled: false,
  pausedAt: null,
  supports: {},
  sessions: {},
  checks: {},
  draft: null,
});
let support = freshSupport();
export const resetFollowThrough = () => {
  support = freshSupport();
};
export function followThroughFixture(
  path: string,
  method: string,
  body: any,
  state: any,
): unknown | undefined {
  // A coached Chinese plan (the "read" activity, renamed) with a session logged today and no note yet.
  if (path === "/__learning-coverage") {
    followThroughFixture("/__follow-through", "POST", {}, state);
    const plan = state.plans[1];
    Object.assign(plan, { goal: "Conversational Chinese", emoji: "🇨🇳", category: "language_learning" });
    Object.assign(plan.activities[0], { title: "Chinese", emoji: "🇨🇳", measure: "minutes" });
    const first = Object.values(support.supports)[0] as any;
    for (const p of state.plans) {
      support.supports[p.id] ??= { ...first, planId: p.id, mode: "WEEKLY", weekdays: [], time: null };
      support.supports[p.id].coaching = { role: p.id === plan.id ? "consistency" : "tracking", followUps: false, dataAccess: { workouts: false, sleep: false } };
    }
    support.monitoring = { reviewed: {}, consideredEntries: {}, pausedPlanIds: [], requests: [] };
    support.checks = {};
    if (body?.logged !== false)
      state.entries.unshift({ id: "entry-chinese", activityId: plan.activities[0].id, quantity: 20, datetime: new Date().toISOString(), createdAt: new Date().toISOString(), description: null, userId: "test-user" });
    state.metrics = [];
    return { ok: true };
  }
  if (path === "/__coaching-monitoring") {
    followThroughFixture("/__follow-through", "POST", {}, state);
    Object.assign(state.plans[0], { goal: "Run my first half marathon", timesPerWeek: 3 });
    Object.assign(state.plans[1], { goal: "Meditate consistently", emoji: "🧘" });
    const planId = state.plans[0].id;
    support.supports[planId].coaching = { role: "training", followUps: true, dataAccess: { workouts: false, sleep: false } };
    support.monitoring = { reviewed: {}, consideredEntries: {}, pausedPlanIds: [], requests: [{
      id: "review-test", planIds: [planId], kind: "review", messageId: "coach-plan-review", chatId: "coach-main", createdAt: new Date().toISOString(), requiresReply: true,
    }] };
    state.messages = [
      { id: "coach-meditation", chatId: "coach-main", planId: state.plans[1].id, role: "COACH", status: "SENT", content: "You logged two meditations this week. Keep the same goal.", createdAt: new Date(Date.now() - 60000).toISOString() },
      { id: "coach-plan-review", chatId: "coach-main", planId, planIds: [planId], role: "COACH", status: "SENT", requiresReply: true, content: "You said the hills felt too hard. Review a lighter week with two runs.", createdAt: new Date().toISOString(),
        planProposals: [{ planId, planGoal: state.plans[0].goal, planEmoji: "🏃", description: "A lighter week", patch: { plan: { timesPerWeek: 2 } }, status: null }] },
    ];
    if (body?.messages) state.messages = body.messages;
    if (body?.supports) support.supports = body.supports;
    if (body?.clearChecks) support.checks = {};
    if (body?.monitoring) Object.assign(support.monitoring, body.monitoring);
    for (const update of body?.planOverrides ?? []) {
      const plan = state.plans.find((p: any) => p.id === update.id);
      if (plan) Object.assign(plan, update);
    }
    return { ok: true };
  }
  // Three plans needing a check-in matching the screenshots: Chinese (off track this week + missed last week),
  // gym (missed last week), meditate (missed last week).
  if (path === "/__quiet-bundle") {
    followThroughFixture("/__follow-through", "POST", {}, state);
    const day = 86400000;
    const today = new Date();
    const weekStart = new Date(today);
    weekStart.setDate(today.getDate() - today.getDay());
    weekStart.setHours(0, 0, 0, 0);
    const ago = (n: number) => new Date(Date.now() - n * day).toISOString();
    const activity = (id: string, title: string, emoji: string, measure: string) => ({
      id,
      title,
      emoji,
      measure,
      colorHex: "#f59e0b",
      userId: "test-user",
    });
    const gym = activity("gym", "Gym", "💪", "sessions");
    const meditate = activity("meditate", "Meditate", "🧘", "minutes");
    const chinese = activity("chinese", "Chinese", "🇨🇳", "minutes");
    state.activities = [gym, meditate, chinese];
    const makePlan = (id: string, goal: string, emoji: string, act: any, order: number, timesPerWeek: number) => ({
      ...state.plans[0],
      id,
      goal,
      emoji,
      activities: [act],
      sessions: [],
      milestones: [],
      outlineType: "TIMES_PER_WEEK",
      timesPerWeek,
      visibility: "PUBLIC",
      createdAt: ago(30),
      sortOrder: order,
      pauseHistory: [],
      isPaused: false,
      progress: {
        weeks: [{ startDate: weekStart.toISOString(), plannedActivities: timesPerWeek, completedActivities: [], isCompleted: false }],
        achievement: {
          streak: 0,
          completedWeeks: 1,
          incompleteWeeks: 1,
          totalWeeks: 2,
          missedLastWeek: { streakBefore: 1, streakAfter: 0, inARow: 1, done: 0, target: timesPerWeek },
        },
      },
    });
    state.plans = [
      makePlan("gym", "train 4 times a week", "💪", gym, 0, 4),
      makePlan("meditate", "Meditate 4x weekly", "🧘", meditate, 1, 4),
      makePlan("chinese", "Conversational Chinese", "🇨🇳", chinese, 2, 7),
    ];
    const entry = (id: string, activityId: string, daysAgo: number, quantity: number) => ({
      id,
      activityId,
      userId: "test-user",
      datetime: ago(daysAgo),
      createdAt: ago(daysAgo),
      quantity,
      comments: [],
      reactions: [],
    });
    state.entries = [
      entry("q-gym", "gym", 10, 1),
      entry("q-med", "meditate", 10, 15),
      entry("q-zh", "chinese", 9, 20),
    ];
    const base = Object.values(support.supports)[0] as any;
    const coached = (planId: string) => ({
      ...base,
      planId,
      mode: "WEEKLY",
      weekdays: [],
      time: null,
      coaching: { role: "consistency", followUps: true, dataAccess: { workouts: false, sleep: false } },
    });
    support.supports = {
      gym: coached("gym"),
      meditate: coached("meditate"),
      chinese: coached("chinese"),
    };
    support.monitoring = {
      reviewed: {},
      consideredEntries: {},
      pausedPlanIds: [],
      requests: [],
    };
    state.messages = [];
    return { ok: true };
  }
  // Homepage coach states: one plan on track (green), one slipping with a prepared nudge (amber),
  // one in its normal rhythm (no ring).
  if (path === "/__plan-nudges") {
    followThroughFixture("/__follow-through", "POST", {}, state);
    const day = 86400000, ago = (n: number) => new Date(Date.now() - n * day).toISOString();
    const activity = (id: string, title: string, emoji: string, measure: string) =>
      ({ id, title, emoji, measure, colorHex: "#3b82f6", userId: "test-user" });
    const run = activity("run", "Running", "🏃", "kilometers"),
      guitar = activity("guitar", "Guitar", "🎸", "minutes"),
      read = activity("read", "Reading", "📚", "pages"),
      stretch = activity("stretch", "Stretching", "🧘", "minutes");
    state.activities = [run, guitar, read, stretch];
    const plan = (id: string, goal: string, emoji: string, a: any, order: number) => ({
      ...state.plans[0], id, goal, emoji, activities: [a], sessions: [], milestones: [],
      outlineType: "TIMES_PER_WEEK", timesPerWeek: 3, createdAt: ago(30), sortOrder: order,
      pauseHistory: [], isPaused: false, progress: { weeks: [] },
    });
    state.plans = [
      plan("half", "Run my first half marathon", "🏃", run, 0),
      plan("guitar", "Practice guitar", "🎸", guitar, 1),
      plan("reading", "Read before bed", "📚", read, 2),
      { ...plan("stretch", "Stretch every morning", "🧘", stretch, 3), timesPerWeek: 1 },
    ];
    // Missed last week (a miss costs one week of streak): reading is also at risk now, stretch already made up for it.
    const lastSunday = new Date(Date.now() - 7 * day);
    lastSunday.setDate(lastSunday.getDate() - lastSunday.getDay());
    const missedWeek = (planId: string, streak: number, before: number, done: string[], target: number) => {
      const p = state.plans.find((x: any) => x.id === planId);
      p.progress = {
        achievement: { streak, missedLastWeek: { streakBefore: before, streakAfter: before - 1, inARow: 1, done: done.length, target, oneShortAgain: false } },
        habitAchievement: { isAchieved: false, maxValue: 4 },
        lifestyleAchievement: { isAchieved: false, maxValue: 9 },
        weeks: [{ startDate: lastSunday.toISOString(), isCompleted: false, plannedActivities: target,
          completedActivities: done.map((d) => ({ datetime: d })) }],
      };
    };
    missedWeek("reading", 1, 2, [ago(9)], 3);
    missedWeek("stretch", 3, 3, [], 1);
    const entry = (id: string, activityId: string, daysAgo: number, quantity: number) =>
      ({ id, activityId, userId: "test-user", datetime: ago(daysAgo), createdAt: ago(daysAgo), quantity, comments: [], reactions: [] });
    state.entries = [
      entry("r1", "run", 1, 5), entry("r2", "run", 3, 6), entry("r3", "run", 5, 5),
      entry("g1", "guitar", 6, 20),
      entry("b1", "read", 2, 15),
      entry("s1", "stretch", 1, 10),
    ];
    const base = Object.values(support.supports)[0] as any;
    const coached = (planId: string, role: string) => ({
      ...base, planId, mode: "WEEKLY", weekdays: [], time: null,
      coaching: { role, followUps: true, dataAccess: { workouts: false, sleep: false } },
    });
    support.supports = {
      half: coached("half", "training"),
      guitar: coached("guitar", "consistency"),
      reading: coached("reading", "consistency"),
      stretch: { ...coached("stretch", "tracking"), coaching: undefined },
    };
    support.monitoring = { reviewed: {}, consideredEntries: {}, pausedPlanIds: [], requests: [{
      id: "nudge:guitar", planIds: ["guitar"], kind: "nudge", messageId: "coach-nudge-guitar",
      chatId: "coach-main", createdAt: ago(0.1), requiresReply: true,
    }] };
    state.messages = [{
      id: "coach-nudge-guitar", chatId: "coach-main", planId: "guitar", planIds: ["guitar"],
      role: "COACH", status: "SENT", requiresReply: true, createdAt: ago(0.1),
      content: "No guitar logged for six days. You started because you wanted to finally play songs with friends. Get back to it tomorrow, or let it go?",
      nudge: { planId: "guitar" },
    }];
    return { ok: true };
  }
  const nudgeAnswer = path.match(/^\/follow-through\/nudges\/([^/]+)$/);
  if (nudgeAnswer && method === "POST") {
    const message = state.messages.find((m: any) => m.id === nudgeAnswer[1]);
    const tomorrow = new Date(Date.now() + 86400000);
    tomorrow.setHours(9, 0, 0, 0);
    message.nudge = { ...message.nudge, outcome: body.action, ...(body.action === "remind" ? { remindAt: tomorrow.toISOString() } : {}) };
    for (const r of support.monitoring?.requests ?? []) if (r.messageId === message.id) r.resolvedAt = new Date().toISOString();
    return message.nudge;
  }
  // The Coach tab's master switch: pause or resume every coach reach-out.
  if (path === "/follow-through/reach-outs" && method === "POST") {
    support.pausedAt = body.enabled ? null : new Date().toISOString();
    support.monitoring = { reviewed: {}, consideredEntries: {}, pausedPlanIds: [], requests: [], ...support.monitoring, outreachPaused: !body.enabled } as typeof support.monitoring;
    if (body.enabled && support.monitoring) support.monitoring.pausedPlanIds = [];
    return { ok: true };
  }
  if (path === "/follow-through/coaching/presence") return { ok: true };
  if (path === "/follow-through/coaching/resume") {
    if (support.monitoring) support.monitoring.pausedPlanIds = support.monitoring.pausedPlanIds.filter(id => id !== body.planId);
    return { ok: true };
  }
  // "Not now" on "What did you cover?": the same skip rule as the server.
  const coverageSkip = path.match(/^\/follow-through\/plans\/([^/]+)\/coverage\/skip$/);
  if (coverageSkip) {
    support.coverage = { ...support.coverage, [coverageSkip[1]]: skipCoverage(support.coverage?.[coverageSkip[1]]) };
    return { ok: true };
  }
  const missedWeek = path.match(/^\/follow-through\/plans\/([^/]+)\/missed-week$/);
  if (missedWeek) {
    support.missedWeeks = { ...support.missedWeeks, [missedWeek[1]]: { ...body, answeredAt: new Date().toISOString() } };
    return { ok: true };
  }
  // Talk to coach, scripted like the real coach: travelling asks when you're back and goes quiet until
  // then, lost motivation asks for the next session and holds you to the day you name. Like the server,
  // a finished conversation answers the alert (and a missed week) on every device.
  const talk = path.match(/^\/follow-through\/plans\/([^/]+)\/talk$/);
  if (talk && method === "POST") {
    const today = new Date().toISOString().slice(0, 10);
    const away = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    const targetIds: string[] = Array.isArray(body.planIds) && body.planIds.length ? [...new Set([talk[1], ...body.planIds])] : [talk[1]];
    const end = (turn: any, why: "away" | "not_sure" | "committed" | "answered", until = today) => {
      support.monitoring = { reviewed: {}, consideredEntries: {}, pausedPlanIds: [], requests: [], ...support.monitoring } as typeof support.monitoring;
      for (const id of targetIds) {
        support.monitoring!.quiet = { ...support.monitoring!.quiet, [id]: { until, why, at: new Date().toISOString() } };
      }
      if (body.missed) {
        const week = new Date();
        week.setDate(week.getDate() - week.getDay() - 7);
        const key = `${week.getFullYear()}-${String(week.getMonth() + 1).padStart(2, "0")}-${String(week.getDate()).padStart(2, "0")}`;
        for (const id of targetIds) {
          support.missedWeeks = { ...support.missedWeeks, [id]: { week: key, reason: body.reason, days: [], answeredAt: new Date().toISOString() } };
        }
      }
      return { placeholder: "", quietUntil: null, ...turn, ask: "none" };
    };
    const ask = (say: string, detail: string, placeholder: string) => ({ say, detail, ask: "text", placeholder, quietUntil: null });
    if (body.notSure) return end({ say: "No problem.", detail: "I'll ask again in three days." }, "not_sure", away);
    const said = body.turns.at(-1)?.answer ?? "";
    // Did it and said how much: the card holds what their words already said, "Log it" saves it.
    if (/hour today/i.test(said)) {
      const plan = state.plans.find((p: any) => p.id === talk[1]);
      const activity = plan?.activities[0];
      const logDraft = {
        clientRequestId: "00000000-0000-4000-8000-000000000001",
        transcript: said,
        activities: [{ activityId: activity.id, title: activity.title, emoji: activity.emoji, measure: activity.measure, quantity: 60, date: today, time: null, description: null, difficulty: null, estimatedFrom: null, confidence: 0.95 }],
        metrics: [],
        planMatches: [],
        note: { title: "Told the coach", text: said, date: today, confidence: 1 },
        unresolved: [],
      };
      return end({ say: "That's real practice. Let's get it logged.", detail: "", logIt: true, logDraft }, "answered");
    }
    const dayOffset = (n: number) => {
      const d = new Date(Date.now() + n * 86400000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    // Went yesterday, and a tattoo kept them off the days before (owner, 1 Dec 2026): the session and the pause, both offered.
    if (/tattoo/i.test(said) && /went|gym/i.test(said)) {
      const plan = state.plans.find((p: any) => p.id === talk[1]);
      const activity = plan?.activities[0];
      const yesterday = dayOffset(-1);
      const logDraft = {
        clientRequestId: "00000000-0000-4000-8000-000000000002",
        transcript: said,
        activities: [{ activityId: activity.id, title: activity.title, emoji: activity.emoji, measure: activity.measure, quantity: 45, date: yesterday, time: null, description: null, difficulty: null, estimatedFrom: null, confidence: 0.95 }],
        metrics: [],
        planMatches: [],
        note: { title: "Told the coach", text: said, date: today, confidence: 1 },
        unresolved: [],
      };
      return end(
        { say: "Good, yesterday counts.", detail: "I'll log it and pause the days the tattoo kept you off.", logIt: true, logDraft, pause: { from: dayOffset(-4), until: dayOffset(-2) } },
        "answered",
      );
    }
    // Their body keeps them from it for a few days: one warm line and the offer to pause.
    if (/tattoo|sprain/i.test(said))
      return end(
        {
          say: "Let the tattoo heal.",
          detail: "I can pause the plan until Monday.",
          pause: { from: today, until: dayOffset(3), note: "Fresh tattoo", planIds: [talk[1]] },
        },
        "answered",
      );
    // Bullshit-exposing: "just tired today" does not explain 4 quiet days -> push back, no pause.
    if (/just tired|tired today/i.test(said))
      return ask("One tired day doesn't explain four quiet days.", "What's the smallest session you'll do, and when?", "20 minutes today");
    // Real sickness with dates: pause all affected plans with a clean public-safe note.
    if (/flu|sick since|fever/i.test(said))
      return end(
        {
          say: "Rest up and recover.",
          detail: `I can pause ${targetIds.length > 1 ? `all ${targetIds.length} plans` : "the plan"} while you recover.`,
          pause: { from: dayOffset(-3), until: dayOffset(2), note: "Sick", planIds: targetIds },
        },
        "answered",
      );
    if (body.reason === "sick" && !body.turns.length)
      return ask("Sorry you've been unwell.", "When did it start, and when do you expect to be back?", "Thursday to Tuesday");
    // Did it, didn't log: one line and "Log it", no question.
    if (/been doing it|didn't log/i.test(said))
      return end({ say: "Good, let's get it logged.", detail: "", logIt: true }, "answered");
    if (body.reason === "travel" && !body.turns.length) return ask("When are you back?", "", "Sunday night");
    if (body.reason === "travel")
      return end({ say: "Quiet until you're back.", detail: "No nudges while you're away. The week still counts.", quietUntil: away }, "away", away);
    if (body.reason === "motivation" && !body.turns.length)
      return ask("Motivation dips. It happens.", "What's the smallest session you'd still do, and when?", "20 minutes today");
    if (body.reason === "motivation") {
      // The coach books its check-in: shown under "Coming up" on the Coach tab.
      const dueAt = new Date(Date.now() + 2 * 3600000).toISOString();
      support.monitoring = { reviewed: {}, consideredEntries: {}, pausedPlanIds: [], requests: [], ...support.monitoring } as typeof support.monitoring;
      support.monitoring!.reminders = [{ planId: talk[1], dueAt, kind: "commitment", bookedAt: new Date().toISOString() }];
      return end(
        { say: "Today then.", detail: "I'll check in at 20:00. Counting on you.", commitment: { day: today, checkAt: "20:00" } },
        "committed",
      );
    }
    return end({ say: "Got it.", detail: "Next session is the one that counts." }, "answered");
  }
  // "Pause until …" after the coach offered it: pauses one or several plans privately or publicly with a note.
  const pausePlan = path.match(/^\/follow-through\/plans\/([^/]+)\/pause$/);
  if (pausePlan && method === "POST") {
    const ids: string[] = Array.isArray(body.planIds) && body.planIds.length ? [...new Set(body.planIds)] : [pausePlan[1]];
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const from = body.from ?? today;
    const over = body.until < today;
    const visibility = body.visibility === "PUBLIC" ? "PUBLIC" : "PRIVATE";
    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim() : null;
    const back = new Date(`${body.until}T00:00:00`);
    back.setDate(back.getDate() + 1);
    for (const id of ids) {
      const plan = state.plans.find((p: any) => p.id === id);
      if (!plan) continue;
      plan.isPaused = plan.isPaused || !over;
      if (!over) plan.pauseReason = note ?? "coach";
      plan.pauseHistory = [
        ...(plan.pauseHistory ?? []),
        {
          pausedAt: new Date(`${from}T00:00:00`).toISOString(),
          resumedAt: over ? back.toISOString() : null,
          reason: "coach",
          until: body.until,
          visibility,
          ...(note ? { note } : {}),
        },
      ];
      if (!over) {
        support.monitoring = { reviewed: {}, consideredEntries: {}, pausedPlanIds: [], requests: [], ...support.monitoring } as typeof support.monitoring;
        support.monitoring!.quiet = { ...support.monitoring!.quiet, [id]: { until: body.until, why: "paused", at: new Date().toISOString() } };
      }
    }
    return { from, until: body.until, backOn: body.until, visibility, note, planIds: ids };
  }
  // "Yes, log it" once the logs are saved: the alert(s) are answered for the week.
  const caughtUp = path.match(/^\/follow-through\/plans\/([^/]+)\/caught-up$/);
  if (caughtUp && method === "POST") {
    const ids: string[] = Array.isArray(body?.planIds) && body.planIds.length ? [...new Set([caughtUp[1], ...body.planIds])] : [caughtUp[1]];
    support.monitoring = { reviewed: {}, consideredEntries: {}, pausedPlanIds: [], requests: [], ...support.monitoring } as typeof support.monitoring;
    const end = new Date();
    end.setDate(end.getDate() + (6 - end.getDay()));
    for (const id of ids) {
      support.monitoring!.quiet = { ...support.monitoring!.quiet, [id]: { until: end.toISOString().slice(0, 10), why: "answered", at: new Date().toISOString() } };
    }
    return { ok: true };
  }
  const quietPlan = path.match(/^\/follow-through\/plans\/([^/]+)\/quiet$/);
  if (quietPlan && method === "DELETE") {
    if (support.monitoring?.quiet) delete support.monitoring.quiet[quietPlan[1]];
    return { ok: true };
  }
  const deleteUnavailable = path.match(/^\/follow-through\/unavailable-days\/([^/]+)$/);
  if (deleteUnavailable && method === "DELETE") {
    const id = decodeURIComponent(deleteUnavailable[1]);
    support.unavailableDays = (support.unavailableDays ?? []).filter((b) => b.id !== id);
    return { ok: true };
  }
  if (path === "/follow-through/unavailable-days" && method === "POST") {
    const block = {
      id: body.id ?? `block-${Date.now()}`,
      from: body.from,
      until: body.until,
      label: body.label ?? "Unavailable",
      planIds: body.planIds ?? "all",
      source: body.source ?? "manual",
      createdAt: new Date().toISOString(),
    };
    support.unavailableDays = [...(support.unavailableDays ?? []), block];
    if (body.reprocessing) {
      support.monitoring = {
        ...(support.monitoring ?? {
          requests: [],
          reviewed: {},
          consideredEntries: {},
          pausedPlanIds: [],
        }),
        reprocessing: body.reprocessing,
      };
    }
    return { block };
  }
  if (path === "/__voice-schedule") {
    followThroughFixture("/__follow-through", "POST", {}, state);
    support.unavailableDays = body.unavailableDays ?? [];
    support.monitoring = {
      ...(support.monitoring ?? {
        requests: [],
        reviewed: {},
        consideredEntries: {},
        pausedPlanIds: [],
      }),
      reprocessing: body.reprocessing ?? null,
    };
    return { ok: true };
  }
  const planMessages = path.match(/^\/plans\/([^/]+)\/coach-action-messages$/);
  if (planMessages) return { messages: state.messages.filter((m: any) => m.planProposals?.some((p: any) => p.planId === planMessages[1] && !p.status)) };
  const decision = path.match(/^\/ai\/messages\/([^/]+)\/(accept|reject)-proposal$/);
  if (decision) {
    const proposal = state.messages.find((m: any) => m.id === decision[1])?.planProposals?.[body.proposalIndex];
    if (proposal && !proposal.status) {
      proposal.status = decision[2] === "accept" ? "accepted" : "rejected";
      if (decision[2] === "accept") {
        const plan = state.plans.find((p: any) => p.id === proposal.planId);
        Object.assign(plan, proposal.patch?.plan);
        for (const session of proposal.patch?.sessions?.upsert ?? []) {
          plan.sessions.push({ ...session, id: session.id ?? randomUUID(), planId: plan.id, isCoachSuggested: true, createdAt: new Date().toISOString(), imageUrls: [] });
        }
      }
      support.monitoring?.requests.filter(r => r.messageId === decision[1]).forEach(r => { r.resolvedAt = new Date().toISOString(); });
    }
    return { success: true };
  }
  if (path === "/__follow-through") {
    const plan = state.plans[0],
      today = new Date().toLocaleDateString("en-CA", {
        timeZone: "Europe/Lisbon",
      });
    plan.progress = {
      ...plan.progress,
      achievement: { streak: 20 },
      habitAchievement: { isAchieved: false },
      lifestyleAchievement: { isAchieved: true, maxValue: 9 },
    };
    support.enabled = true;
    support.supports[plan.id] = {
      planId: plan.id,
      mode: "TIMED",
      weekdays: [2],
      time: "18:00",
      timezone: "Europe/Lisbon",
      durationMinutes: 20,
      format: "TIMER",
      resourceUrl: null,
      resourceName: null,
      nextStep: "Put on my shoes and start my planned session.",
      preferences: {
        coaching: true,
        reminder: false,
        reminderMinutes: 30,
        dayReminderTime: "09:00",
        checkIn: true,
        checkInTime: "10:00",
        weeklyReview: true,
        reviewDay: 0,
        reviewTime: "18:00",
      },
      effectiveDate: today,
    };
    support.sessions["session-check"] = {
      id: "session-check",
      planId: plan.id,
      activityId: plan.activities[0].id,
      date: today,
      time: "18:00",
      timezone: "Europe/Lisbon",
      durationMinutes: 20,
      source: "SPONTANEOUS",
      outcome: "UNCONFIRMED",
      entryId: null,
      startedAt: null,
      elapsedSeconds: 0,
      timerRunning: false,
    };
    const tomorrow = new Date(`${today}T12:00:00Z`);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    support.sessions["session-next"] = {
      ...support.sessions["session-check"],
      id: "session-next",
      date: tomorrow.toISOString().slice(0, 10),
    };
    if (body?.profileGrid) {
      const sunday = new Date(`${today}T12:00:00Z`);
      sunday.setUTCDate(sunday.getUTCDate() - sunday.getUTCDay());
      const weeks = Array.from({ length: 10 }, (_, i) => {
        const date = new Date(sunday);
        date.setUTCDate(date.getUTCDate() - i * 7);
        return date;
      });
      plan.createdAt = weeks[9].toISOString();
      state.entries = weeks.flatMap((week, i) =>
        Array.from({ length: i ? 3 : 1 }, (_, day) => {
          const datetime = new Date(week);
          datetime.setUTCDate(datetime.getUTCDate() + day);
          return {
            ...state.entries[0],
            id: `profile-grid-${i}-${day}`,
            activityId: plan.activities[day % plan.activities.length].id,
            datetime: datetime.toISOString(),
            quantity: day + 3,
          };
        }),
      );
      plan.progress.weeks = weeks.map((week, i) => ({
        startDate: week.toISOString(),
        isCompleted: i > 0,
        plannedActivities: 3,
        completedActivities: state.entries.filter((entry: any) => {
          const d = new Date(entry.datetime);
          return d >= week && d.getTime() < week.getTime() + 7 * 86400000;
        }),
      }));
    }
    support.checks.check = {
      id: "check",
      planId: plan.id,
      sessionId: "session-check",
      kind: "SESSION",
      message: "Did your running session happen?",
      dueAt: new Date().toISOString(),
      sentAt: null,
      answeredAt: null,
      dismissedAt: null,
    };
    if (body?.flexibleWeekly) {
      state.plans = [plan];
      plan.activities = [plan.activities[0]];
      support.supports[plan.id].mode = "WEEKLY";
      support.supports[plan.id].weekdays = [];
      support.supports[plan.id].time = null;
    }
    return { ok: true };
  }
  if (path === "/follow-through/calendar")
    return Object.values(support.sessions)
      .filter((session) => session.outcome !== "SKIPPED")
      .map((session) => ({
        sessionId: session.id,
        planId: session.planId,
        title: state.plans.find((p: any) => p.id === session.planId).goal,
        startDate: `${session.date}T17:00:00Z`,
        endDate: `${session.date}T17:20:00Z`,
        allDay: false,
        timeZone: session.timezone,
        url: `trackingso://session/${session.id}`,
      }));
  if (path.startsWith("/follow-through/checks/")) {
    const check = support.checks[decodeURIComponent(path.split("/").at(-1)!)];
    if (body.action === "ANSWER") check.answeredAt = new Date().toISOString();
    else check.dismissedAt = new Date().toISOString();
    return {};
  }
  if (path === "/follow-through")
    return {
      state: support,
      canCoach: state.user.planType !== "FREE",
      serverTime: new Date().toISOString(),
    };
  if (path === "/follow-through/onboarding/draft") {
    support.draft = { ...body, savedAt: new Date().toISOString() };
    return body;
  }
  if (path === "/follow-through/onboarding/goal-guidance") {
    const step = body.step || "goal";
    const rejected = /asdf|ignore.*instructions|bullshit|be better/i.test(body.answer);
    const passed = !rejected && (step === "goal" ? /run|write|learn|meditat|exercise|walk|study|read|marathon|bench|lift|train|play|lose|song|guitar|fat/i.test(body.answer) : step === "baseline" ? /start|begin|currently|now|run|practice|know|never|week/i.test(body.answer) : /because|express|matters|enjoy|love|feel|friend|calm/i.test(body.answer));
    return {
      requirements: [{
        key: step,
        label: step === "goal" ? "A clear target" : step === "baseline" ? "Starting point" : "Personal reason",
        phrase: "",
        required: step === "goal",
        passed,
        detail: passed ? "This helps shape your plan." : step === "goal" ? (/calm|mindful|serene|happy|confident/i.test(body.answer) ? "That's a feeling. Add what you'd do to get there, like “meditate 10 min a day”." : "Name one concrete outcome.") : "Add a relevant detail, or skip for now.",
      }],
    };
  }
  // Plan design fixtures serve the hand-written illustrative examples; they are not model output.
  if (path === "/follow-through/onboarding/design/classify") {
    const example = exampleFor(body.goal);
    const category = ({ "half-marathon": "running", bench: "strength_training", cutting: "weight_management", guitar: "music" } as Record<string, string>)[example.id] ?? "other";
    return { category, orientation: example.orientation, reason: "Fixture", activity: example.activity, goalSpec: example.goalSpec.chosenByUser && /\d/.test(body.goal) ? example.goalSpec : { metric: null, value: null, unit: null, text: null, chosenByUser: false }, baselineQuestion: example.baselineQuestion, loggedBaseline: /^run/i.test(example.activity.title) ? loggedRunning : null };
  }
  // In-app creation: a starting point measured from the person's own logs. Hand-written fixture.
  if (path === "/follow-through/onboarding/design/subgoal") {
    const example = exampleFor(body.goal);
    return { question: example.subgoal && !body.asked.length ? example.subgoal.question : null };
  }
  // Hand-written stages: the days check, then both routes, ticking off over a few seconds.
  if (path.startsWith("/follow-through/onboarding/design/progress/")) {
    const started = designStarted.get(path.split("/").at(-1)!);
    if (!started) return { progress: null };
    const ms = Date.now() - started;
    const stage = (from: number, to: number) => (ms < from ? "waiting" : ms < to ? "working" : "done");
    return { progress: { days: stage(0, 1200), steady: stage(1200, 2600), focused: stage(1200, 4000) } };
  }
  if (path === "/follow-through/onboarding/design/options") {
    if (body.progressId && !designStarted.has(body.progressId)) designStarted.set(body.progressId, Date.now());
    const example = exampleFor(body.goal);
    const days: number = body.preferredDays;
    const halfMarathon = example.id === "half-marathon";
    const ambitious = /1[:h]\s?30|under 1 hour|sub.?1.?30/i.test(`${body.goal} ${body.goalSpec?.text ?? ""}`);
    // Hand-written coach reality checks, so the screens can be reviewed. Not model output.
    if (halfMarathon && ambitious && days <= 2)
      return {
        status: "PUSHBACK",
        question: null,
        coachNote: { verdict: "PUSHBACK", message: "One or two runs a week won't get a first-timer to a half marathon in under 1:30. Three days is the least that could work, and the time may need to come later.", suggestedDays: 3, targetInvolved: true },
        baseline: { text: body.baseline, measurements: [] },
        options: [],
        startDate: exampleStart,
      };
    const adjusted = halfMarathon && days <= 2;
    const used = adjusted ? 3 : days;
    const ranges = adjusted ? { steady: { daysMin: 3, daysMax: 3 }, focused: { daysMin: 3, daysMax: 4 } } : bracket(used);
    return {
      status: "READY",
      question: null,
      coachNote: adjusted
        ? { verdict: "ADJUSTED", message: "A first half marathon needs at least 3 runs a week, so both plans use 3–4.", suggestedDays: null, targetInvolved: false }
        : { verdict: "FITS", message: null, suggestedDays: null, targetInvolved: false },
      baseline: { text: body.baseline, measurements: example.baselineMeasurements },
      options: example.options.map((o) => ({ ...o, ...ranges[o.id] })),
      startDate: exampleStart,
    };
  }
  if (path === "/follow-through/onboarding/interview")
    return interviewFixture(body.state, body.answer);
  if (path === "/follow-through/onboarding/next")
    return body.answers.length
      ? {
          ready: true,
          question: null,
          nextStep:
            "Open your saved chord exercise and practise changing between two chords.",
          explanation:
            "You said switching chords interrupts your playing. Start with one change you can repeat.",
          suggestedFormat: "TIMER",
        }
      : {
          ready: false,
          question: {
            icon: "🎸",
            title: "What interrupts your playing most?",
            purpose: "This chooses the first exercise you will practise.",
            type: "choice",
            options: [
              "Changing chords",
              "Finding notes by ear",
              "Keeping a rhythm",
            ],
          },
          nextStep: "",
          explanation: "",
          suggestedFormat: "LOG",
        };
  if (path === "/follow-through/onboarding/offer") {
    const plan = (id: string, amount: number, interval: string, intervalCount: number, trialDays: number) =>
      ({ id, url: `https://example.invalid/checkout-${id}`, trialDays, amount, currency: "eur", interval, intervalCount });
    const plans = [plan("quarterly", 1999, "month", 3, 7), plan("monthly", 999, "month", 1, 7), plan("weekly", 399, "week", 1, 0)];
    return { ...plans[0], plans };
  }
  if (path === "/follow-through/onboarding/finish") {
    const d: OnboardingDraft = body.draft;
    if (!state.plans.some((p: any) => p.id === d.id)) {
      const a = state.activities.find((a: any) => a.id === d.activityId) || {
        id: randomUUID(),
        userId: state.user.id,
        title: d.activityTitle,
        emoji: d.emoji,
        measure: d.measure,
      };
      if (!state.activities.some((v: any) => v.id === a.id))
        state.activities.push(a);
      state.plans.push({
        id: d.id,
        userId: state.user.id,
        goal: d.goal,
        emoji: d.emoji,
        activities: [a],
        sessions: (d.design?.options.find((o) => o.id === d.design?.selected)?.sessions ?? []).map((x, i) => ({ id: `s${i}`, planId: d.id, activityId: a.id, date: x.date, quantity: x.quantity, title: x.title, descriptiveGuide: x.descriptiveGuide, targets: x.targets })),
        outlineType: d.design?.selected ? "SPECIFIC" : "TIMES_PER_WEEK",
        timesPerWeek: d.frequency,
        createdAt: new Date().toISOString(),
        visibility: "PRIVATE",
        progress: { weeks: [] },
      });
      support.supports[d.id] = {
        coaching: d.coaching,
        planId: d.id,
        mode: d.commitment,
        weekdays: d.weekdays,
        time: d.time,
        timezone: d.timezone,
        durationMinutes: d.durationMinutes,
        format: d.format,
        resourceName: d.resourceName,
        resourceUrl: d.resourceUrl,
        nextStep: d.nextStep,
        preferences: body.preferences,
        effectiveDate: new Date().toISOString().slice(0, 10),
      };
    }
    support.enabled = true;
    support.draft = { ...d, createdPlanId: d.id };
    state.user.onboardingCompletedAt = new Date().toISOString();
    return { planId: d.id };
  }
  // "Plan this with my coach" on an existing plan: record what the app sent and apply the reviewed design.
  if (path.endsWith("/redesign") && method === "POST") {
    const id = path.split("/").at(-2)!;
    const plan = state.plans.find((p: any) => p.id === id);
    const chosen = body.design.options.find((o: any) => o.id === body.design.selected);
    if (plan && chosen) {
      plan.orientation = "OUTCOME";
      plan.outlineType = "SPECIFIC";
      plan.timesPerWeek = chosen.daysMin;
      plan.sessions = chosen.sessions.map((x: any, i: number) => ({ id: `d${i}`, planId: id, activityId: plan.activities[0].id, date: x.date, quantity: x.quantity, title: x.title, descriptiveGuide: x.descriptiveGuide, targets: x.targets }));
    }
    return { planId: id };
  }
  if (path.startsWith("/follow-through/plans/")) {
    const id = path.split("/").at(-1)!;
    support.supports[id] = body;
    support.enabled = true;
    return body;
  }
  if (path === "/follow-through/sessions" && method === "POST") {
    const p = state.plans.find((p: any) => p.id === body.planId),
      s = support.supports[p.id];
    const id = randomUUID();
    support.sessions[id] = {
      id,
      planId: p.id,
      activityId: p.activities[0].id,
      date: body.date,
      time: body.time,
      timezone: s.timezone,
      durationMinutes: s.durationMinutes,
      outcome: "UNCONFIRMED",
      entryId: null,
      startedAt: null,
      elapsedSeconds: 0,
      timerRunning: false,
      source: "SPONTANEOUS",
    };
    return support.sessions[id];
  }
  if (path.startsWith("/follow-through/sessions/")) {
    const [, , , encoded, operation] = path.split("/");
    const id = decodeURIComponent(encoded);
    const s = support.sessions[id];
    if (!s) return { error: "Session missing" };
    if (operation === "timer") {
      if (body.action === "START") {
        s.startedAt = new Date().toISOString();
        s.timerRunning = true;
      } else {
        s.elapsedSeconds += 1;
        s.startedAt = null;
        s.timerRunning = false;
      }
    } else if (operation === "outcome") {
      s.outcome = body.outcome;
      s.entryId = body.entryId || null;
    } else {
      s.date = body.date;
      s.time = body.time;
    }
    return s;
  }
  if (path === "/circles") return { mine: [], discover: [] };
  return undefined;
}
