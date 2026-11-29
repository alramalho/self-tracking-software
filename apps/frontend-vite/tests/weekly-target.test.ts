import assert from "node:assert/strict";
import { test } from "node:test";
import type { GoalSpec } from "@tsw/prisma/follow-through";
import { statedTimesPerWeek, statedTimesPerWeekNote } from "@tsw/prisma/follow-through/weekly-target";
import { initialDesign } from "../src/components/onboarding/model.ts";

const spec = (over: Partial<GoalSpec>): GoalSpec => ({ metric: null, value: null, unit: null, text: null, chosenByUser: true, ...over });

test("a weekly count the person gave is read back", () => {
  // The 29 Nov goal: "meditate ... four times a week at least".
  assert.equal(statedTimesPerWeek(spec({ value: 4, unit: "sessions/week", metric: "sessions per week" })), 4);
  assert.equal(statedTimesPerWeek(spec({ value: 2, unit: "times per week" })), 2);
  assert.equal(statedTimesPerWeek(spec({ value: 5, unit: "days", metric: "days a week" })), 5);
});

test("anything that isn't their own weekly count is ignored", () => {
  assert.equal(statedTimesPerWeek(spec({ value: 4, unit: "sessions/week", chosenByUser: false })), null);
  assert.equal(statedTimesPerWeek(spec({ value: 30, unit: "minutes" })), null);
  assert.equal(statedTimesPerWeek(spec({ value: 20, unit: "km/week" })), null);
  assert.equal(statedTimesPerWeek(spec({ value: 2.5, unit: "times/week" })), null);
  assert.equal(statedTimesPerWeek(spec({ unit: "sessions/week" })), null);
  assert.equal(statedTimesPerWeek(null), null);
});

test("the picker starts from what they said", () => {
  const classified = {
    orientation: "CONSISTENCY" as const,
    reason: "",
    activity: { key: "meditate", title: "meditate", measure: "minutes", emoji: "🧘" },
    goalSpec: spec({ value: 4, unit: "sessions/week" }),
    baselineQuestion: "",
  };
  assert.equal(initialDesign(classified, "", 3).preferredDays, 4);
  assert.equal(initialDesign({ ...classified, goalSpec: spec({ chosenByUser: false }) }, "", 3).preferredDays, 3);
});

test("the note says the count in words", () => {
  assert.equal(statedTimesPerWeekNote(4), "You said 4 times a week.");
  assert.equal(statedTimesPerWeekNote(1), "You said once a week.");
  assert.equal(statedTimesPerWeekNote(2), "You said twice a week.");
});
