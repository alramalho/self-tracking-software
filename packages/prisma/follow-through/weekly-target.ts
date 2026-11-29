// "How many times a week?" starts from what the person already said, shared by both apps.
// The owner (29 Nov 2026): "I told this already" — a goal like "meditate four times a week" must not
// reopen at the generic default of 3 with no mention of it.
import type { GoalSpec } from "./design";

const WEEKLY = /week|wk|weekly/i;

/** The weekly count the person stated in their goal (1–7), or null when they gave none. */
export function statedTimesPerWeek(spec: GoalSpec | null | undefined): number | null {
  if (!spec?.chosenByUser || spec.value == null) return null;
  if (!WEEKLY.test(`${spec.unit ?? ""} ${spec.metric ?? ""}`)) return null;
  const value = Math.round(spec.value);
  return value >= 1 && value <= 7 && value === spec.value ? value : null;
}

/** The line under the picker: what they said, in a few words. */
export const statedTimesPerWeekNote = (times: number) =>
  `You said ${times === 1 ? "once" : times === 2 ? "twice" : `${times} times`} a week.`;
