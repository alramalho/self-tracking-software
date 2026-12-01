/**
 * What one Talk to coach answer ends in: the sessions to log, the days to pause, both, or neither. Live only, run
 * inside tsw-backend (a few cents):
 *
 *   TZ=UTC node --import tsx scripts/coach-journeys/talk-outcomes.ts [--only id,id]
 *
 * The owner, 1 Dec 2026: "I went to gym on Monday … a tattoo on Thursday … Friday, Saturday and Sunday I didn't"
 * got "Good, you went to the gym on Monday, let's log it" and a bare Log it button: no card, no pause. Both should
 * be on screen, ready to accept.
 */
import { getCoachPersonalityConfig } from "../../src/services/coachPersonalityService";
import { effortFor, planModel } from "../../src/services/aiModelIds";
import { gatewayGenerator } from "../../src/services/plan-design/generator";
import { talkPrompt } from "../../src/services/coach/talk/prompt";
import { turnSchema } from "../../src/services/coach/talk/schema";
import { settleTurn } from "../../src/services/coach/talk/service";
import { talkRequestSchema } from "../../src/services/coach/talk/schema";
import type { CoachTurn } from "../../src/services/coach/talk/types";

const TODAY = "2026-12-01";
const WEEKDAY = "Tuesday";
type Want = { logIt: boolean; pause: { from: string[]; until: string[] } | null };

const cases: { id: string; said: string; want: Want }[] = [
  {
    id: "owner-gym-tattoo",
    said: "I went to gym on Monday and I did a tattoo basically on Thursday. So Thursday I was there, Friday and Saturday and Sunday I didn't do it because of risk of infection, didn't want to. Yeah, I wanted to do a little pause because of the freshness of the tattoo as it was very big.",
    // Friday to Sunday; Thursday is fine as a start too (the tattoo day).
    want: { logIt: true, pause: { from: ["2026-11-26", "2026-11-27"], until: ["2026-11-29"] } },
  },
  {
    id: "tattoo-ahead",
    said: "I did a tattoo yesterday and I do not want to sweat for a few days, infection risk.",
    want: { logIt: false, pause: { from: ["2026-11-30", "2026-12-01"], until: ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"] } },
  },
  { id: "did-it", said: "I've been doing it, went yesterday and Sunday, just forgot to log.", want: { logIt: true, pause: null } },
  { id: "busy", said: "Work was crazy, I just didn't make it.", want: { logIt: false, pause: null } },
];

async function main() {
  const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1].split(",") : null;
  const coach = getCoachPersonalityConfig("CHAMPION" as never);
  const model = planModel("quick");
  let failed = 0;
  let spend = 0;
  for (const c of cases.filter((x) => !only || only.includes(x.id))) {
    const turns = [{ say: "What's on your mind?", answer: c.said }];
    const result = (await gatewayGenerator({
      name: "talkTurn",
      schema: turnSchema,
      system: talkPrompt(coach.systemPrompt),
      prompt: JSON.stringify({
        coach: coach.displayName,
        checkIn: { earliestToday: "14:00", latest: "22:00", usual: "20:00" },
        morningCheckIn: "09:00",
        plan: { goal: "💪 Go to the gym 3 times a week", emoji: "💪", timesPerWeek: 3, activities: ["Gym"] },
        today: TODAY,
        weekday: WEEKDAY,
        lastLog: "2026-11-24",
        history: [],
        reason: "talk",
        turns,
        notSure: false,
      }),
      model,
      effort: effortFor(model),
    } as never)) as { object: CoachTurn; usage?: { costUsd?: number } };
    spend += result.usage?.costUsd ?? 0;
    const { shown } = settleTurn(result.object, talkRequestSchema.parse({ reason: "talk", turns }), TODAY);
    const problems: string[] = [];
    if (shown.logIt !== c.want.logIt) problems.push(`logIt ${shown.logIt}`);
    if (!c.want.pause && shown.pause) problems.push(`pause nobody hinted at ${shown.pause.from}..${shown.pause.until}`);
    if (c.want.pause && !shown.pause) problems.push("no pause");
    if (c.want.pause && shown.pause && (!c.want.pause.from.includes(shown.pause.from) || !c.want.pause.until.includes(shown.pause.until)))
      problems.push(`pause ${shown.pause.from}..${shown.pause.until}`);
    if (shown.ask !== "none") problems.push("asked a question");
    if (problems.length) failed++;
    const pause = shown.pause ? ` | pause ${shown.pause.from}..${shown.pause.until}` : "";
    console.log(`${problems.length ? "✗" : "✓"} ${c.id}: "${shown.say}" "${shown.detail}" | log ${shown.logIt}${pause}${problems.length ? `  ← ${problems.join(", ")}` : ""}`);
  }
  console.log(`${failed ? "✗" : "✓"} ${failed} failed; $${spend.toFixed(4)}`);
  if (failed) process.exitCode = 1;
}

main();
