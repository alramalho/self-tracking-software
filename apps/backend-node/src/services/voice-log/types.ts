import { z } from "zod/v4";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^\d{2}:\d{2}$/;

export const voiceLogActivitySchema = z.object({
  activityId: z.string().min(1),
  quantity: z.number().int().positive().max(100_000),
  date: z.string().regex(datePattern),
  time: z.string().regex(timePattern).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  privateNotes: z.string().trim().max(1_000).nullable().optional(),
  difficulty: z
    .enum(["very_easy", "easy", "moderate", "hard", "very_hard"])
    .nullable()
    .optional(),
  /** What the user actually said when the quantity is an estimate in another unit ("30 minutes" → 20 pages). */
  estimatedFrom: z.string().trim().max(60).nullable().optional(),
  confidence: z.number().min(0).max(1),
  /** "Share more" after a log: this session is already saved; only its details (description, effort) change. */
  detailsOnly: z.boolean().optional(),
});

export const voiceLogMetricSchema = z.object({
  metricId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  date: z.string().regex(datePattern),
  description: z.string().trim().max(500).nullable().optional(),
  confidence: z.number().min(0).max(1),
});

export const voiceLogNoteSchema = z.object({
  title: z.string().trim().min(1).max(120),
  text: z.string().trim().min(1).max(2_000),
  date: z.string().regex(datePattern),
  confidence: z.number().min(0).max(1),
});

export const voiceLogUnresolvedSchema = z.object({
  text: z.string().trim().min(1).max(300),
  reason: z.string().trim().min(1).max(300),
});

export const voiceLogScheduleConstraintSchema = z.object({
  fromDate: z.string().regex(datePattern),
  toDate: z.string().regex(datePattern),
  label: z.string().trim().min(1).max(40),
  scope: z.enum(["all_plans", "plans"]),
  planIds: z.array(z.string().min(1)).max(12),
  confidence: z.number().min(0).max(1),
  evidence: z.string().trim().min(1).max(200),
});

export const voiceLogExtractionSchema = z.object({
  activities: z.array(voiceLogActivitySchema).max(14),
  metrics: z.array(voiceLogMetricSchema).max(10),
  note: voiceLogNoteSchema.nullable(),
  unresolved: z.array(voiceLogUnresolvedSchema).max(10),
  scheduleConstraints: z.array(voiceLogScheduleConstraintSchema).max(5).optional().default([]),
});

/**
 * What the model returns. Every field is required (nullable instead of optional) so it also passes OpenAI's
 * strict structured outputs, and the quantity may have decimals ("5.4 km"): the service rounds it to the whole
 * number an entry stores, so a decimal never makes an activity disappear.
 */
export const voiceLogModelOutputSchema = z.object({
  activities: z
    .array(
      z.object({
        activityId: z.string(),
        quantity: z.number().describe("Amount in the activity's saved measure; decimals allowed"),
        date: z.string().describe("YYYY-MM-DD"),
        time: z.string().nullable().describe("HH:mm, only when the user stated a time"),
        description: z.string().nullable(),
        difficulty: z.enum(["very_easy", "easy", "moderate", "hard", "very_hard"]).nullable(),
        estimatedFrom: z
          .string()
          .nullable()
          .describe("Only for an estimate from another unit: the amount as the user said it"),
        confidence: z.number(),
      }),
    )
    .max(14),
  metrics: z
    .array(
      z.object({
        metricId: z.string(),
        rating: z.number().int().describe("1 to 5"),
        date: z.string().describe("YYYY-MM-DD"),
        description: z.string().nullable(),
        confidence: z.number(),
      }),
    )
    .max(10),
  note: z
    .object({ title: z.string(), text: z.string(), date: z.string(), confidence: z.number() })
    .nullable(),
  unresolved: z.array(z.object({ text: z.string(), reason: z.string() })).max(10),
  scheduleConstraints: z
    .array(
      z.object({
        fromDate: z.string().describe("YYYY-MM-DD, first unavailable day"),
        toDate: z.string().describe("YYYY-MM-DD, last unavailable day (same as fromDate for one day)"),
        label: z.string().describe("Short 1-3 word reason (e.g. Flying, Travelling, Sick, Ankle injury)"),
        scope: z.enum(["all_plans", "plans"]).describe("all_plans when whole day is unavailable; plans only when specific plans are blocked"),
        planIds: z.array(z.string()).describe("Exact plan IDs from plans catalog when scope is plans; empty array when all_plans"),
        confidence: z.number().describe("0 to 1; >= 0.8 only when unavailability is concrete and explicit"),
        evidence: z.string().describe("Short verbatim quote from transcript supporting this block"),
      }),
    )
    .max(5),
});

export const voiceLogCommitSchema = z.object({
  clientRequestId: z.string().uuid(),
  transcript: z.string().trim().min(1).max(4_000),
  timezone: z.string().trim().min(1).max(100),
  activities: z.array(voiceLogActivitySchema.omit({ confidence: true })).max(14),
  metrics: z.array(voiceLogMetricSchema.omit({ confidence: true })).max(10),
  note: voiceLogNoteSchema,
  scheduleConstraints: z
    .array(voiceLogScheduleConstraintSchema.omit({ confidence: true }))
    .max(5)
    .optional()
    .default([]),
});

export const voiceLogRefinementContextSchema = z.object({
  originalTranscript: z.string().trim().min(1).max(4_000),
  currentDraft: voiceLogExtractionSchema,
});

/** "Share more": the sessions the person just logged, which the follow-up note talks about. */
export const voiceLogFollowUpSchema = z.object({
  logged: z
    .array(
      z.object({
        activityId: z.string().min(1),
        date: z.string().regex(datePattern),
        quantity: z.number().int().positive().max(100_000),
      }),
    )
    .min(1)
    .max(10),
});

export type VoiceLogFollowUp = z.infer<typeof voiceLogFollowUpSchema>;
export type VoiceLogActivity = z.infer<typeof voiceLogActivitySchema>;
export type VoiceLogMetric = z.infer<typeof voiceLogMetricSchema>;
export type VoiceLogNote = z.infer<typeof voiceLogNoteSchema>;
export type VoiceLogScheduleConstraint = z.infer<typeof voiceLogScheduleConstraintSchema>;
export type VoiceLogExtraction = z.infer<typeof voiceLogExtractionSchema>;
export type VoiceLogModelOutput = z.infer<typeof voiceLogModelOutputSchema>;
export type VoiceLogCommit = z.infer<typeof voiceLogCommitSchema>;
export type VoiceLogRefinementContext = z.infer<typeof voiceLogRefinementContextSchema>;

export type VoiceLogActivityPreview = VoiceLogActivity & {
  title: string;
  emoji: string;
  measure: string;
};

export type VoiceLogMetricPreview = VoiceLogMetric & {
  title: string;
  emoji: string;
};

export type VoiceLogScheduleConstraintPreview = VoiceLogScheduleConstraint & {
  /** Plan summaries when scope is "plans" (empty for "all_plans"). */
  plans: { id: string; goal: string; emoji: string | null }[];
  /** Number of currently planned/flexible slots sitting on the blocked day(s) that will rebalance or need moving. */
  impactCount: number;
};

export type VoiceLogPreview = {
  clientRequestId: string;
  transcript: string;
  /** Speech to text as run, for the "Did we get that right?" feedback. */
  transcriptModel?: string;
  transcriptLanguage?: string;
  activities: VoiceLogActivityPreview[];
  metrics: VoiceLogMetricPreview[];
  note: VoiceLogNote;
  unresolved: z.infer<typeof voiceLogUnresolvedSchema>[];
  scheduleConstraints: VoiceLogScheduleConstraintPreview[];
};
