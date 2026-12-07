import { z } from "zod/v4";

const reason = z.enum(["busy", "sick", "travel", "motivation", "other", "talk"]);

export const talkRequestSchema = z.object({
  reason,
  /** Optional bundled plan ids (always includes the route's planId). */
  planIds: z.array(z.string().min(1).max(200)).max(20).optional(),
  /** Every coach screen answered so far, the latest last; empty when a picked reason opens the conversation. */
  turns: z
    .array(z.object({ say: z.string().max(300), answer: z.string().trim().max(1000) }))
    .max(4)
    .default([]),
  /** "Not sure yet" on a question: the coach should ask again in a few days. */
  notSure: z.boolean().default(false),
  /** The alert was "missed last week": finishing the conversation answers that week on the server. */
  missed: z.boolean().default(false),
});

export const talkPauseRequestSchema = z.object({
  from: z.string().optional(),
  until: z.string().min(1),
  visibility: z.enum(["PRIVATE", "PUBLIC"]).default("PRIVATE"),
  note: z.string().trim().max(80).nullish(),
  planIds: z.array(z.string().min(1).max(200)).max(20).optional(),
});

// Plain fields only (no optional or union): the quick model fills these reliably.
export const turnSchema = z.object({
  say: z.string().describe("One short line, at most 8 words."),
  detail: z.string().describe("Optional second line, at most 20 words. Empty string when not needed."),
  ask: z.enum(["text", "none"]).describe("text: ask one question answered in the person's own words. none: end here."),
  placeholder: z.string().describe("Example answer for the text field, 2 to 4 words. Empty when ask is none."),
  action: z
    .enum(["none", "quiet", "ask_again", "commit", "log", "pause"])
    .describe("commit: they named the day of their next session. quiet: away until a day. ask_again: not sure yet. log: they say they did it but didn't log it. pause: their body keeps (or kept) them from it for some days; offer to pause the plan for those days."),
  until: z.string().describe("yyyy-MM-dd for commit, quiet, ask_again, or the last day of a pause (may be in the past). Else empty."),
  pauseFrom: z.string().describe("For pause: yyyy-MM-dd of the first day their body kept them from it (may be in the past, never after today). Else empty."),
  pauseNote: z
    .string()
    .describe("For pause: short, clean 1 to 4 word note safe to show publicly if they choose (like 'Sick', 'Recovering', 'Shoulder injury', 'Fresh tattoo'). Never raw transcript. Else empty."),
  pausePlanIds: z
    .array(z.string())
    .describe("For pause when multiple plans are in context: ids of the plans this reason actually blocks (all ids when it knocks out everything like flu; only the physical plan for an injury/tattoo). Empty array for a single plan or non-pause."),
  didSessions: z
    .boolean()
    .describe("true when their words say they did one or more sessions that aren't logged yet, whatever the action (also with pause)."),
  checkAt: z.string().describe("For commit: HH:mm when you'll check the session happened. Else empty."),
});
