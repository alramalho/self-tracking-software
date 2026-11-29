import type {
  ClassifyResult,
  CoachNote,
  DesignActivity,
  DesignOption,
  DesignProgress,
  DesignSession,
  SubgoalQuestion,
} from "@tsw/prisma/follow-through";
import { FollowThroughInputError } from "../follow-through/errors";
import { addDays, daysBetween, finishingDateFor } from "./dates";
import { gatewayGenerator } from "./generator";
import { effortFor, fallbackModel, planModel } from "../aiModelIds";
import { defaultRanges, routeCoach, sameRanges, sanitizeRanges, type DayRange } from "./frequency";
import { assessPrompt, classifyPrompt, designPrompt, subgoalPrompt, windowPrompt } from "./prompts";
import { assessSchema, classifySchema, routeSchema, subgoalSchema, windowSchema, type RouteOutput } from "./schema";
import type {
  ClassifyInput,
  DesignInput,
  DesignResult,
  GenerationUsage,
  ObjectGenerator,
  SubgoalInput,
  WindowInput,
  WindowResult,
} from "./types";
import { easyPaceFrom, loadChangeProblems, loadLimits, sessionSizeFrom, topLoadFrom, validateSessions, weekTotal, weeklyVolumeFrom } from "./validate";
import type { LoadContext } from "./validate";

/** Short calls (goal read, target question, days check) run on the quick model. */
const quick = () => {
  const model = planModel("quick");
  return { model, effort: effortFor(model) };
};

/** The model to use first for a job, then the fallback if it is different and enabled. */
function modelsFor(role: "design" | "adapt") {
  const first = planModel(role);
  const fallback = fallbackModel(first);
  return fallback ? [first, fallback] : [first];
}

const DECLINE = /^(just|no |none|skip|not sure|i.?ll|nothing)/i;

export const activityKey = (title: string) =>
  title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "activity";

/** Step 1, right after the goal: outcome or consistency, the activity, and any target already stated. */
export async function classifyGoal(
  input: ClassifyInput,
  generate: ObjectGenerator = gatewayGenerator,
): Promise<ClassifyResult & { usage: GenerationUsage }> {
  const { object, usage } = await generate({
    name: "classifyGoal",
    schema: classifySchema,
    system: classifyPrompt,
    prompt: JSON.stringify(input),
    ...quick(),
  });
  // A number is only a target if the person wrote it.
  const goalSpec = object.goalSpec.chosenByUser
    ? object.goalSpec
    : { metric: null, value: null, unit: null, text: null, chosenByUser: false };
  return { ...object, title: planTitle(object.title, input.goal), goalSpec, usage };
}

/** A short name for the plan; the person's own words when the model gives nothing usable. */
export const planTitle = (title: string | undefined, goal: string) => {
  const short = (title ?? "").trim().replace(/[.!]+$/, "");
  return short || goal.trim().slice(0, 60);
};

/** Step 3: at most one more question, only when something the person would choose is missing. */
export async function nextSubgoalQuestion(
  input: SubgoalInput,
  generate: ObjectGenerator = gatewayGenerator,
): Promise<{ question: SubgoalQuestion | null; usage: GenerationUsage | null }> {
  // Consistency has no endpoint to specify. Two questions is the ceiling; a stated target or a decline ends it.
  if (
    input.orientation === "CONSISTENCY" ||
    input.goalSpec.chosenByUser ||
    input.asked.length >= 2 ||
    input.asked.some((a) => DECLINE.test(a.answer.trim()))
  )
    return { question: null, usage: null };
  const { object, usage } = await generate({
    name: "subgoalQuestion",
    schema: subgoalSchema,
    system: subgoalPrompt,
    prompt: JSON.stringify(input),
    ...quick(),
  });
  if (!object.ask || !object.title || object.choices.length < 2) return { question: null, usage };
  const repeated = input.asked.some(
    (a) => a.question.trim().toLowerCase() === object.title!.trim().toLowerCase(),
  );
  if (repeated) return { question: null, usage };
  const choices = DECLINE.test(object.choices.at(-1)!)
    ? object.choices
    : [...object.choices.slice(0, 3), "No target in mind"];
  return { question: { kind: object.kind ?? "OTHER", title: object.title, choices }, usage };
}

type RouteId = "steady" | "focused";

function routePrompt(input: DesignInput, id: RouteId, range: DayRange, weeks: number, extra = "") {
  return JSON.stringify({
    route: id,
    weeks,
    goal: input.goal,
    goalSpec: input.goalSpec,
    baselineVerbatim: input.baseline,
    answers: input.asked,
    activities: input.activities,
    daysRange: { min: range.min, max: range.max },
    startDate: input.startDate,
    fixedDate: input.fixedDate,
    window: { firstDay: input.startDate, lastDay: addDays(input.startDate, 13) },
  }) + extra;
}

/** What the person wrote, for the stray-character check. */
const personText = (input: DesignInput) => [input.goal, input.goalSpec.text ?? "", input.baseline, ...input.asked.map((a) => `${a.question} ${a.answer}`)].join(" ");

function problemsIn(output: RouteOutput, input: DesignInput, id: RouteId, range: DayRange, weeks: number) {
  const route = output.route;
  if (!route) return [`route ${id} is missing`];
  if (route.id !== id) return [`route id must be ${id}`];
  const early: string[] = [];
  if (route.estimatedWeeks !== weeks) early.push(`estimatedWeeks must be exactly ${weeks}`);
  if (route.phases.at(-1)?.endWeek !== weeks) early.push(`the last phase must end at week ${weeks}`);
  return early.concat(validateSessions(route.sessions, {
    activities: input.activities,
    windowStart: input.startDate,
    daysMin: range.min,
    daysMax: range.max,
    easyPace: easyPaceFrom(output.baselineMeasurements),
    baselineWeekly: weeklyVolumeFrom(output.baselineMeasurements),
    baselineSession: sessionSizeFrom(output.baselineMeasurements),
    baselineLoadKg: topLoadFrom(output.baselineMeasurements),
    personText: personText(input),
    weeks: 2,
  }));
}

/**
 * One route: two tries on the design model, then two on the fallback model, before giving up.
 * The person never sees a plan that fails the checks; they see an error only if both models fail.
 */
/**
 * A reply that breaks the schema (e.g. a summary over its length limit) or times out counts as a failed
 * attempt, so the retry and the other model still run instead of the error reaching the person.
 */
function briefError(error: unknown): string {
  return String((error as Error)?.message ?? error).replace(/\s+/g, " ").slice(0, 200);
}
function unreadable(error: unknown): string {
  return `\nYour previous answer could not be used (${briefError(error)}). Return a corrected full answer that fits the schema and its length limits.`;
}

async function designRoute(
  input: DesignInput,
  id: RouteId,
  range: DayRange,
  weeks: number,
  generate: ObjectGenerator,
  extra = "",
): Promise<{ output: RouteOutput; usage: GenerationUsage[]; retried: string[]; model: string }> {
  const usage: GenerationUsage[] = [];
  const retried: string[] = [];
  for (const model of modelsFor("design")) {
    let retry = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      let result;
      try {
        result = await generate({
          name: `designRoute_${id}`,
          schema: routeSchema,
          system: designPrompt,
          prompt: routePrompt(input, id, range, weeks, extra) + retry,
          model,
          effort: effortFor(model),
        });
      } catch (error) {
        retried.push(`${id} (${model}): ${briefError(error)}`);
        retry = unreadable(error);
        continue;
      }
      usage.push(result.usage);
      // The coach has already checked the days, so a route may only stop to ask about a fixed finish date.
      // Anything else (e.g. "can you lower the minimum days?") is the route's own puzzle to solve.
      if (result.object.status === "ASK" && result.object.question && input.fixedDate) return { output: result.object, usage, retried, model };
      if (result.object.status === "ASK") {
        retried.push(`${id} (${model}): asked "${(result.object.question ?? "").slice(0, 80)}" instead of planning`);
        retry = `\nDo not ask: the days are already agreed. Return status READY with a route inside daysRange that satisfies the rules (shorter easy sessions are fine on extra days).`;
        continue;
      }
      const problems = problemsIn(result.object, input, id, range, weeks);
      if (!problems.length) return { output: result.object, usage, retried, model };
      retried.push(...problems.slice(0, 4).map((p) => `${id} (${model}): ${p}`));
      retry = `\nYour previous answer was rejected for: ${problems.slice(0, 8).join("; ")}. Return a corrected full answer.`;
    }
  }
  throw new FollowThroughInputError("We couldn't build a reliable plan just now. Please try again.");
}

function toOption(output: RouteOutput, input: DesignInput, id: RouteId, range: DayRange, weeks: number): DesignOption {
  const route = output.route!;
  return {
    id,
    coach: routeCoach[id],
    daysMin: range.min,
    daysMax: range.max,
    estimatedWeeks: weeks,
    finishingDate: input.fixedDate ?? finishingDateFor(input.startDate, weeks),
    rationale: route.rationale,
    assumptions: route.assumptions,
    phases: route.phases,
    sessions: route.sessions as DesignSession[],
  };
}

/** The coach sets the length of both roads once, so the routes cannot contradict each other. Oli is always shorter. */
function coherentWeeks(steady: number, focused: number, input: DesignInput): Record<RouteId, number> {
  if (input.fixedDate) {
    const fixed = Math.max(2, Math.ceil((daysBetween(input.startDate, input.fixedDate) + 1) / 7));
    return { steady: fixed, focused: fixed };
  }
  return { steady, focused: focused < steady ? focused : Math.max(2, Math.round(steady * 0.75)) };
}

/**
 * Step 4a, the coach's reality check: do the preferred days fit the goal and the starting point?
 * FITS keeps the deterministic Garmin-style bracket (3 days: Helly 2–3, Oli 3–4). ADJUSTED lets the
 * coach move the ranges, within sanity limits, and say why. PUSHBACK stops: no plan is built that
 * pretends the goal fits. Without a usable explanation the coach is not allowed to block or adjust.
 */
export async function assessPreferredDays(
  input: DesignInput,
  generate: ObjectGenerator,
): Promise<{ note: CoachNote; ranges: Record<RouteId, DayRange>; weeks: Record<RouteId, number>; usage: GenerationUsage }> {
  const base = defaultRanges(input.preferredDays);
  const { object, usage } = await generate({
    name: "assessDays",
    schema: assessSchema,
    system: assessPrompt,
    prompt: JSON.stringify({
      goal: input.goal,
      goalSpec: input.goalSpec,
      baselineVerbatim: input.baseline,
      answers: input.asked,
      preferredDays: input.preferredDays,
      fixedDate: input.fixedDate,
      startDate: input.startDate,
    }),
    ...quick(),
  });
  const weeks = coherentWeeks(object.steady.weeks, object.focused.weeks, input);
  const fits = { verdict: "FITS" as const, message: null, suggestedDays: null, targetInvolved: false };
  if (object.verdict === "FITS" || !object.message?.trim()) return { note: fits, ranges: base, weeks, usage };
  if (object.verdict === "PUSHBACK") {
    // Never ask for the same days again: the suggestion must differ from the preference.
    const suggested = object.suggestedDays && object.suggestedDays !== input.preferredDays ? object.suggestedDays : null;
    return {
      note: { verdict: "PUSHBACK", message: object.message.trim(), suggestedDays: suggested, targetInvolved: object.targetInvolved },
      ranges: base,
      weeks,
      usage,
    };
  }
  const ranges = sanitizeRanges({
    steady: { min: object.steady.daysMin, max: object.steady.daysMax },
    focused: { min: object.focused.daysMin, max: object.focused.daysMax },
  });
  if (sameRanges(ranges, base)) return { note: fits, ranges: base, weeks, usage };
  return { note: { verdict: "ADJUSTED", message: object.message.trim(), suggestedDays: null, targetInvolved: false }, ranges, weeks, usage };
}

/**
 * Step 4: the coach's reality check, then two honest routes (Helly steady, Oli focused) with the
 * first two weeks each. Each route is its own call, run in parallel: the answers are shorter and the
 * wait is one call, not two. Validated in code; one retry per route with the exact problems, then a
 * clear failure rather than a bad plan. The coach fixes the weeks of both roads first (Oli shorter), so
 * the two parallel calls cannot contradict each other.
 */
export async function designOptions(
  input: DesignInput,
  generate: ObjectGenerator = gatewayGenerator,
  report: (progress: DesignProgress) => void = () => {},
): Promise<DesignResult> {
  const progress: DesignProgress = { days: "working", steady: "waiting", focused: "waiting" };
  const mark = (change: Partial<DesignProgress>) => report(Object.assign(progress, change));
  mark({});
  const assessed = await assessPreferredDays(input, generate);
  const usage: GenerationUsage[] = [assessed.usage];
  mark({ days: "done" });
  if (assessed.note.verdict === "PUSHBACK")
    return { status: "PUSHBACK", question: null, coachNote: assessed.note, retried: [], models: [], baseline: { text: input.baseline, measurements: [] }, options: [], usage };
  const { steady: steadyRange, focused: focusedRange } = assessed.ranges;
  const { steady: steadyWeeks, focused: focusedWeeks } = assessed.weeks;
  mark({ steady: "working", focused: "working" });
  const [steady, focusedFirst] = await Promise.all([
    designRoute(input, "steady", steadyRange, steadyWeeks, generate).finally(() => mark({ steady: "done" })),
    designRoute(input, "focused", focusedRange, focusedWeeks, generate).finally(() => mark({ focused: "done" })),
  ]);
  usage.push(...steady.usage, ...focusedFirst.usage);
  const retried = [...steady.retried, ...focusedFirst.retried];
  const asked = [steady.output, focusedFirst.output].find((o) => o.status === "ASK" && o.question);
  const baseline = { text: input.baseline, measurements: steady.output.baselineMeasurements };
  if (asked) return { status: "ASK", question: asked.question, coachNote: assessed.note, retried, models: [steady.model, focusedFirst.model], baseline, options: [], usage };
  // Oli is the intense coach: his first week can't ask for less total work than Helly's.
  let focused = focusedFirst;
  const week1 = (o: RouteOutput) => weekTotal(o.route!.sessions, input.startDate, addDays(input.startDate, 7));
  const helly = week1(steady.output);
  if (week1(focusedFirst.output) < helly) {
    retried.push(`focused: week 1 totals ${week1(focusedFirst.output)}, less than steady's ${helly}`);
    mark({ focused: "working" });
    focused = await designRoute(input, "focused", focusedRange, focusedWeeks, generate, `\nThe steady route's week 1 totals ${helly}. As the more demanding route, your week 1 total must be at least ${helly}.`);
    usage.push(...focused.usage);
    retried.push(...focused.retried);
    mark({ focused: "done" });
    if (week1(focused.output) < helly)
      throw new FollowThroughInputError("We couldn't build two distinct plans just now. Please try again.");
  }
  return {
    status: "READY",
    question: null,
    coachNote: assessed.note,
    retried,
    models: [...new Set([steady.model, focused.model])],
    baseline,
    options: [toOption(steady.output, input, "steady", steadyRange, steadyWeeks), toOption(focused.output, input, "focused", focusedRange, focusedWeeks)],
    usage,
  };
}

/**
 * Rolling regeneration. The plan keeps the road (outline) and the person's target; each review
 * designs the next 14 days from what actually happened. Completed and past sessions are never touched.
 * `replaceUpcoming` (used after a hard week) starts today and swaps the upcoming uncompleted sessions;
 * otherwise the window starts after the last designed day.
 */
/** The activity a session names: its id, else a title match, else the plan's only activity. */
export function activityIdFor(named: string, activities: { id: string; title: string }[]) {
  if (activities.some((a) => a.id === named)) return named;
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const byTitle = activities.find((a) => plain(a.title) === plain(named));
  if (byTitle) return byTitle.id;
  return activities.length === 1 ? activities[0]!.id : named;
}

export async function extendWindow(
  input: WindowInput & { replaceUpcoming: boolean },
  generate: ObjectGenerator = gatewayGenerator,
): Promise<WindowResult> {
  const lastDesigned = input.sessions.reduce((m, s) => (s.date > m ? s.date : m), input.today);
  const windowStart = input.replaceUpcoming ? input.today : addDays(lastDesigned, 1);
  const replaceSessionIds = input.replaceUpcoming
    ? input.sessions.filter((s) => !s.completed && s.date >= input.today).map((s) => s.id)
    : [];
  const measurements = input.baseline?.measurements ?? [];
  const weekBefore = input.sessions.filter((s) => s.date >= addDays(windowStart, -7) && s.date < windowStart);
  const previousTopLoads: Record<string, number> = {};
  for (const s of input.sessions.filter((x) => x.date >= addDays(windowStart, -14) && x.date < windowStart && x.targets?.loadKg))
    previousTopLoads[s.targets!.exercise ?? ""] = Math.max(previousTopLoads[s.targets!.exercise ?? ""] ?? 0, s.targets!.loadKg!);
  const load: LoadContext = { route: input.outline.route, plannedLastWeek: weekBefore.reduce((n, s) => n + s.quantity, 0), previousTopLoads };
  const prompt = JSON.stringify({
    goal: input.goal,
    goalSpec: input.goalSpec,
    baselineVerbatim: input.baseline?.text ?? null,
    baselineMeasurements: measurements,
    outline: input.outline,
    finishingDate: input.finishingDate,
    activities: input.activities.map((a) => ({ key: a.id, title: a.title, measure: a.measure })),
    daysRange: { min: input.outline.daysMin, max: input.outline.daysMax },
    today: input.today,
    windowStart,
    windowEnd: addDays(windowStart, 13),
    existingSessions: input.sessions,
    results: input.results,
    loadLimits: loadLimits(input.results, windowStart, load),
    approvedHealthContext: input.approvedHealthContext,
    feedback: input.feedback,
  });
  const calls: GenerationUsage[] = [];
  for (const model of modelsFor("adapt")) {
    let retry = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      let result;
      try {
        result = await generate({
          name: "extendWindow",
          schema: windowSchema,
          system: windowPrompt,
          prompt: prompt + retry,
          model,
          effort: effortFor(model),
        });
      } catch (error) {
        retry = unreadable(error);
        continue;
      }
      const usage = result.usage;
      calls.push(usage);
      // Models often write the activity's title where its id belongs; that alone cost a whole retry.
      result.object.sessions = result.object.sessions.map((s) => ({ ...s, activity: activityIdFor(s.activity, input.activities) }));
      const problems = validateSessions(result.object.sessions, {
        activities: input.activities.map((a) => ({ key: a.id, measure: a.measure })),
        windowStart,
        daysMin: input.outline.daysMin,
        daysMax: input.outline.daysMax,
        easyPace: easyPaceFrom(measurements),
        personText: [input.goal, input.baseline?.text ?? "", input.feedback ?? "", ...input.results.map((r) => r.note ?? "")].join(" "),
        weeks: 2,
      }).concat(loadChangeProblems(input.results, result.object.sessions, windowStart, load));
      if (!problems.length)
        return {
          replaceSessionIds,
          sessions: result.object.sessions.map(({ activity, ...s }) => ({ ...s, activityId: activity })),
          phases: result.object.phases,
          summary: result.object.summary,
          designedThrough: addDays(windowStart, 13),
          usage,
          calls,
        };
      retry = `\nYour previous answer was rejected for: ${problems.slice(0, 8).join("; ")}. Return a corrected full answer.`;
    }
  }
  throw new Error("Window design failed validation on every model");
}

export type { DesignActivity };
