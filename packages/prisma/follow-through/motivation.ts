/**
 * Curated, human coach lines for plans that are cutting it close this week.
 * Short, realistic, no generic hype — picked deterministically from the week and plan IDs
 * so the copy stays steady through the day and rotates naturally week to week.
 */

export const SINGLE_AT_RISK_LINES = [
  "A short one still counts. Showing up beats planning a perfect session you skip.",
  "The hardest part is usually the first five minutes. Start tiny and see what happens.",
  "You don't need motivation to start — it usually shows up halfway through.",
  "Future you will be glad you got this out of the way today instead of scrambling Saturday.",
  "Half-effort today beats zero-effort waiting for the ideal mood.",
  "Just clear the bar today. You can be ambitious next week.",
  "No drama, no big reset — one session puts the week back in your hands.",
  "Do the minimum version if energy is low. Keeping the promise matters more than the numbers.",
  "Today is still open. Put 15 minutes on the board and move on with your day.",
  "You picked this for a reason. Give it one honest session before the week slips.",
  "Bad sessions keep streaks alive. Perfect plans on paper don't.",
  "Action cures the guilt faster than thinking about it does.",
  "Still time to turn this week around — start with one today.",
  "Don't negotiate with yourself all day. Pick a slot, get it done, stop thinking about it.",
  "Momentum doesn't ask for a hero effort, just a real one.",
  "Even an ugly rep moves the needle. Let's get one logged.",
] as const;

export const BATCHED_AT_RISK_LINES = [
  "A few things are cutting it close at once. Don't try to save everything today — pick the easiest one and knock it out.",
  "When several plans slip together, pick one to win today. One check mark breaks the stall.",
  "Busy week. Grab the shortest session on this list first and let momentum handle the rest.",
  "No need to play hero across all of these. Pick one today — or pause whatever isn't realistic right now.",
  "Several plans are on the line, which usually means life got loud. Do one small one today, park anything that's noise.",
  "Start with the one that takes the least willpower. Everything feels lighter after the first log.",
  "You don't have to fix the whole week in one afternoon. One honest session today changes the tone.",
  "If too many things are flashing orange at once, trim what's not real this week and protect the one that matters most.",
  "Pick one, get it done, ignore the rest until tomorrow. Trying to catch up all at once usually ends in zero.",
  "Quiet week across a few plans. One quick win today is way better than a grand plan for tomorrow.",
] as const;

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function atRiskMotivationLine(input: { planIds: string[]; weekStartKey: string }): string {
  const pool = input.planIds.length > 1 ? BATCHED_AT_RISK_LINES : SINGLE_AT_RISK_LINES;
  const seed = `${input.weekStartKey}:${[...input.planIds].sort().join(",")}`;
  return pool[hashSeed(seed) % pool.length];
}
