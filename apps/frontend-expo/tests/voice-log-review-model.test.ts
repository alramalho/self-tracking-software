import assert from "node:assert/strict";
import test from "node:test";
import {
  activityPills,
  hasExtractedItems,
  metricPills,
  scheduleConstraintDateLabel,
  scheduleConstraintEmoji,
  scheduleConstraintPills,
  summarizeUnresolvedItem,
} from "../src/features/voice-log/review-model";
import type { VoiceLogPreview } from "../src/features/voice-log/types";

function basePreview(overrides: Partial<VoiceLogPreview> = {}): VoiceLogPreview {
  return {
    clientRequestId: "req-1",
    transcript: "I think it was Sunday and Monday because I did do them.",
    activities: [],
    metrics: [],
    note: { title: "Voice note", text: "Note", date: "2026-12-03", confidence: 0.9 },
    unresolved: [],
    planMatches: [],
    ...overrides,
  };
}

test("hasExtractedItems is false when nothing was extracted", () => {
  assert.equal(hasExtractedItems(basePreview()), false);
  assert.equal(
    hasExtractedItems(
      basePreview({
        activities: [
          {
            activityId: "a1",
            title: "Meditation",
            emoji: "🧘",
            measure: "minutes",
            quantity: 15,
            date: "2026-12-03",
            confidence: 0.9,
          },
        ],
      }),
    ),
    true,
  );
  assert.equal(
    hasExtractedItems(
      basePreview({
        metrics: [
          {
            metricId: "m1",
            title: "Energy",
            emoji: "⚡",
            rating: 4,
            date: "2026-12-03",
            confidence: 0.9,
          },
        ],
      }),
    ),
    true,
  );
});

test("summarizeUnresolvedItem turns verbose unresolved items into visual activity cards with short pills", () => {
  const activities = [
    { title: "Chinese practice", emoji: "🇨🇳", measure: "minutes" },
    { title: "Meditation", emoji: "🧘", measure: "minutes" },
  ];

  const chinese = summarizeUnresolvedItem(
    {
      text: "Chinese practice on Sunday and Monday in the past week",
      reason:
        "It's unclear whether these are days you did or didn't do Chinese practice, and no duration was given; this activity is measured in minutes.",
    },
    activities,
  );

  assert.equal(chinese.emoji, "🇨🇳");
  assert.equal(chinese.title, "Chinese practice");
  assert.equal(chinese.when, "Sun · Mon");
  assert.deepEqual(chinese.reasons, [
    { kind: "unclear", label: "Unclear if done" },
    { kind: "duration", label: "Need minutes" },
  ]);
  assert.equal(chinese.quote, "Chinese practice on Sunday and Monday in the past week");
  assert.match(chinese.detail, /no duration was given/i);

  const unmatched = summarizeUnresolvedItem(
    {
      text: "Stretching on Friday in the past week",
      reason: "No duration was given; this activity is measured in minutes.",
    },
    activities,
  );
  assert.equal(unmatched.emoji, undefined);
  assert.equal(unmatched.title, "Stretching");
  assert.equal(unmatched.when, "Fri");
  assert.deepEqual(unmatched.reasons, [{ kind: "duration", label: "Need minutes" }]);
});

test("activityPills and metricPills format concise visual chips", () => {
  const pills = activityPills({
    activityId: "reading",
    title: "Reading",
    emoji: "📚",
    measure: "pages",
    quantity: 21,
    date: "2026-12-03",
    difficulty: "very_hard",
    estimatedFrom: "half an hour",
    confidence: 0.7,
  });
  assert.equal(pills[0].label, "≈ 21 pages (from half an hour)");
  assert.equal(pills[0].kind, "accent");
  assert.equal(pills[1].kind, "date");
  assert.equal(pills[2].label, "Very hard");

  const detailsOnlyPills = activityPills({
    activityId: "reading",
    title: "Reading",
    emoji: "📚",
    measure: "pages",
    quantity: 21,
    date: "2026-12-03",
    detailsOnly: true,
    confidence: 0.9,
  });
  assert.deepEqual(detailsOnlyPills, [{ kind: "accent", label: "Added to today" }]);

  const ratingPills = metricPills({
    metricId: "energy",
    title: "Energy",
    emoji: "⚡",
    rating: 4,
    date: "2026-12-03",
    confidence: 0.9,
  });
  assert.equal(ratingPills[0].label, "4/5");
  assert.equal(ratingPills[1].kind, "date");
});

test("scheduleConstraint helpers format review cards and detect extracted schedule changes", () => {
  const flying = {
    fromDate: "2026-12-12",
    toDate: "2026-12-12",
    label: "Flying",
    scope: "all_plans" as const,
    planIds: [],
    confidence: 0.94,
    evidence: "Saturday I won't be here, I'll be flying",
    impactCount: 3,
  };
  assert.equal(hasExtractedItems(basePreview({ scheduleConstraints: [flying] })), true);
  assert.equal(scheduleConstraintEmoji("Flying"), "✈️");
  assert.equal(scheduleConstraintEmoji("Travelling"), "🧳");
  assert.equal(scheduleConstraintEmoji("Sick"), "🤒");
  assert.equal(scheduleConstraintEmoji("Conference"), "📅");
  assert.match(scheduleConstraintDateLabel("2026-12-12", "2026-12-12"), /12/);

  const pills = scheduleConstraintPills(flying);
  assert.equal(pills[0].kind, "date");
  assert.deepEqual(pills[1], { kind: "neutral", label: "All plans" });
  assert.deepEqual(pills[2], { kind: "accent", label: "3 sessions rebalance" });
});
