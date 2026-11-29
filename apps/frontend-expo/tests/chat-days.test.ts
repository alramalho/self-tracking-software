import { test } from "node:test";
import assert from "node:assert/strict";
import { chatDayLabel, sameDay } from "@tsw/prisma/chat-days";

// Sunday 29 Nov 2026, evening.
const now = new Date(2026, 10, 29, 18, 1);
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

test("today and yesterday by calendar day, not 24 hours", () => {
  assert.equal(chatDayLabel(at(2026, 11, 29, 0), now), "Today");
  assert.equal(chatDayLabel(at(2026, 11, 28, 23), now), "Yesterday");
  assert.equal(chatDayLabel(at(2026, 11, 28, 0), now), "Yesterday");
});

test("the weekday within the last week, like WhatsApp", () => {
  assert.equal(chatDayLabel(at(2026, 11, 27), now), "Friday");
  assert.equal(chatDayLabel(at(2026, 11, 23), now), "Monday");
});

test("a date once it's a week or more ago, with the year only when it differs", () => {
  assert.equal(chatDayLabel(at(2026, 11, 22), now), "22 Nov");
  assert.equal(chatDayLabel(at(2025, 12, 31), now), "31 Dec 2025");
  assert.equal(chatDayLabel(at(2026, 11, 22).toISOString(), now), "22 Nov");
});

test("same day ignores the time", () => {
  assert.ok(sameDay(at(2026, 11, 29, 1), at(2026, 11, 29, 23)));
  assert.ok(!sameDay(at(2026, 11, 28, 23), at(2026, 11, 29, 0)));
});
