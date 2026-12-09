import { fromZonedTime } from "date-fns-tz";
import { buildPlanWeekProjection } from "@tsw/prisma/plan-week";
import type { FollowThroughState } from "@tsw/prisma/follow-through";
import { prisma } from "../../utils/prisma";
import { sttService } from "../sttService";
import type { ActivityEntry, MetricEntry } from "@tsw/prisma";
import { logger } from "../../utils/logger";
import { changeState } from "../follow-through/store";
import { monitoringState } from "../coach/monitoring/model";
import {
  buildUnavailableBlocks,
  mergeUnavailableBlocks,
  reprocessScheduleChange,
  reprocessingReason,
} from "../coach/schedule/reprocess";
import { extractVoiceLog, localDate, RECENT_DAYS, type VoiceLogPlanContext } from "./extract";
import { recordVoiceLogSample, storeVoiceRecording } from "./samples";
import { isVoiceNotePromptEcho, voiceNotePrompt } from "../stt/voiceNotePrompt";
import {
  voiceLogCommitSchema,
  type VoiceLogRefinementContext,
  type VoiceLogFollowUp,
  type VoiceLogCommit,
  type VoiceLogPreview,
  type VoiceLogScheduleConstraintPreview,
} from "./types";

const MAX_TRANSCRIPT_LENGTH = 4_000;

function resolveTimezone(candidate: string | undefined, fallback: string) {
  const value = candidate?.trim() || fallback || "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return value;
  } catch {
    return fallback || "UTC";
  }
}

function localDayBounds(date: string, timezone: string) {
  const nextDate = new Date(`${date}T12:00:00.000Z`);
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  const nextDateString = nextDate.toISOString().slice(0, 10);
  return {
    start: fromZonedTime(`${date}T00:00:00`, timezone),
    end: fromZonedTime(`${nextDateString}T00:00:00`, timezone),
  };
}

function activityDateTime(
  date: string,
  time: string | null | undefined,
  timezone: string,
) {
  return fromZonedTime(`${date}T${time || "12:00"}:00`, timezone);
}

/** An estimated amount stays visible on the saved entry: "Estimated from 30 minutes". */
export function entryDescription(activity: {
  description?: string | null;
  estimatedFrom?: string | null;
}): string | null {
  const parts = [
    activity.description?.trim(),
    activity.estimatedFrom?.trim() ? `Estimated from ${activity.estimatedFrom.trim()}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ").slice(0, 500) : null;
}

function metricDate(date: string) {
  return new Date(`${date}T00:00:00.000Z`);
}

/** Per activity: the local days it was logged (summed per day) and its plan's schedule over the same window. */
export function recentActivity(
  entries: { activityId: string | null; datetime: Date; quantity: number }[],
  plans: {
    goal: string;
    emoji: string | null;
    timesPerWeek: number | null;
    activities: { id: string }[];
    sessions: { activityId: string; date: Date }[];
  }[],
  timezone: string,
) {
  const byActivity = new Map<string, Map<string, number>>();
  for (const entry of entries) {
    if (!entry.activityId) continue;
    const days = byActivity.get(entry.activityId) ?? new Map<string, number>();
    const day = localDate(entry.datetime, timezone);
    days.set(day, (days.get(day) ?? 0) + entry.quantity);
    byActivity.set(entry.activityId, days);
  }
  return {
    loggedDays: (activityId: string) =>
      [...(byActivity.get(activityId) ?? new Map<string, number>())]
        .map(([date, quantity]) => ({ date, quantity }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    plan: (activityId: string) => {
      const plan = plans.find((candidate) => candidate.activities.some((activity) => activity.id === activityId));
      if (!plan) return null;
      return {
        goal: [plan.emoji, plan.goal].filter(Boolean).join(" "),
        timesPerWeek: plan.timesPerWeek,
        // Session dates are calendar days (@db.Date), stored at UTC midnight.
        plannedDays: [
          ...new Set(
            plan.sessions
              .filter((session) => session.activityId === activityId)
              .map((session) => session.date.toISOString().slice(0, 10)),
          ),
        ].sort(),
      };
    },
  };
}

export async function previewVoiceLog(input: {
  userId: string;
  audioBytes: Buffer;
  audioFormat?: string;
  timezone?: string;
  clientRequestId: string;
  refinement?: VoiceLogRefinementContext;
  followUp?: VoiceLogFollowUp;
  /** The log screen's mic: read the note as this one activity's log. */
  focusActivityId?: string;
  now?: Date;
}): Promise<VoiceLogPreview> {
  const previewStartedAt = Date.now();
  const now = input.now || new Date();
  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { timezone: true, spokenLanguages: true },
  });
  const timezone = resolveTimezone(input.timezone, user?.timezone || "UTC");

  // The catalog comes first: its titles prime speech-to-text (stt/voiceNotePrompt.ts) and then the extraction.
  const recentSince = new Date(now.getTime() - (RECENT_DAYS + 1) * 24 * 60 * 60 * 1000);
  const futureUntil = new Date(now.getTime() + 21 * 24 * 60 * 60 * 1000);
  const [activities, metrics, latestEntries, recentEntries, plans, coachingRow] = await Promise.all([
    prisma.activity.findMany({
      where: { userId: input.userId, deletedAt: null },
      select: { id: true, title: true, emoji: true, measure: true },
      orderBy: { title: "asc" },
    }),
    prisma.metric.findMany({
      where: { userId: input.userId },
      select: { id: true, title: true, emoji: true },
      orderBy: { title: "asc" },
    }),
    prisma.activityEntry.groupBy({
      by: ["activityId"],
      where: { userId: input.userId, deletedAt: null },
      _max: { datetime: true },
    }),
    // What was logged and planned lately, so "log it for every day I missed" knows which days those are.
    prisma.activityEntry.findMany({
      where: { userId: input.userId, deletedAt: null, datetime: { gte: recentSince } },
      select: { activityId: true, datetime: true, quantity: true },
    }),
    prisma.plan.findMany({
      where: { userId: input.userId, deletedAt: null, archivedAt: null },
      select: {
        id: true,
        goal: true,
        emoji: true,
        outlineType: true,
        timesPerWeek: true,
        finishingDate: true,
        isPaused: true,
        pauseHistory: true,
        activities: { where: { deletedAt: null }, select: { id: true, title: true, emoji: true, measure: true } },
        sessions: { where: { date: { gte: recentSince, lte: futureUntil } }, select: { id: true, activityId: true, date: true, quantity: true } },
      },
    }),
    prisma.coachingState.findUnique({
      where: { userId: input.userId },
      select: { data: true },
    }),
  ]);
  const mostRecent = (id: string) =>
    latestEntries.find((entry) => entry.activityId === id)?._max.datetime?.getTime() ?? 0;
  const words = [
    ...[...activities].sort((a, b) => mostRecent(b.id) - mostRecent(a.id)).map((activity) => activity.title),
    ...metrics.map((metric) => metric.title),
  ];
  const spoken = user?.spokenLanguages ?? [];

  const recordingKey = storeVoiceRecording(input);
  const sttStartedAt = Date.now();
  const heard = await sttService.transcribe(
    input.audioBytes,
    input.audioFormat,
    spoken,
    voiceNotePrompt(spoken, words),
  );
  const heardText = heard.text.trim();
  const transcript = isVoiceNotePromptEcho(heardText, spoken, words)
    ? ""
    : heardText.slice(0, MAX_TRANSCRIPT_LENGTH);
  const sttDurationMs = Date.now() - sttStartedAt;
  if (!transcript) throw new Error("The recording did not contain speech.");

  if (input.focusActivityId && !activities.some((activity) => activity.id === input.focusActivityId))
    throw new Error("Invalid activity: no longer available");

  const lastLogged = new Map(
    latestEntries
      .filter((entry) => entry.activityId && entry._max.datetime)
      .map((entry) => [entry.activityId!, localDate(entry._max.datetime!, timezone)]),
  );

  const recent = recentActivity(
    recentEntries,
    plans.map((p) => ({ ...p, sessions: p.sessions.filter((s) => s.date <= now) })),
    timezone,
  );
  const activityContext = activities
    .filter((activity) => !input.focusActivityId || activity.id === input.focusActivityId)
    .map((activity) => ({
    activityId: activity.id,
    title: activity.title,
    emoji: activity.emoji,
    measure: activity.measure,
    lastLoggedOn: lastLogged.get(activity.id) ?? null,
    loggedDays: recent.loggedDays(activity.id),
    plan: recent.plan(activity.id),
  }));
  const metricContext = (input.focusActivityId ? [] : metrics).map((metric) => ({
    metricId: metric.id,
    title: metric.title,
    emoji: metric.emoji,
  }));

  const activePlans = plans.filter(
    (plan) => !plan.isPaused && (!plan.finishingDate || plan.finishingDate >= now),
  );
  const planContext: VoiceLogPlanContext[] = input.focusActivityId
    ? []
    : activePlans.map((plan) => ({
        planId: plan.id,
        goal: plan.goal,
        emoji: plan.emoji,
        outlineType: plan.outlineType,
        timesPerWeek: plan.timesPerWeek,
        activityTitles: plan.activities.map((a) => a.title),
      }));

  const generated = await extractVoiceLog({
    transcript,
    now,
    timezone,
    activities: activityContext,
    metrics: metricContext,
    plans: planContext,
    refinement: input.refinement,
    followUp: input.followUp,
    fillingOneLog: Boolean(input.focusActivityId),
  });
  const { extraction, model, reasoningEffort } = generated;
  const modelDurationMs = generated.durationMs;

  const activityById = new Map(activityContext.map((activity) => [activity.activityId, activity]));
  const metricById = new Map(metricContext.map((metric) => [metric.metricId, metric]));
  const planById = new Map(activePlans.map((plan) => [plan.id, plan]));
  const existingState = (coachingRow?.data as FollowThroughState | undefined) ?? undefined;
  const currentProjection = extraction.scheduleConstraints.length
    ? buildPlanWeekProjection({
        plans: activePlans,
        entries: recentEntries,
        now,
        timezone,
        weekCount: 3,
        unavailableDays: existingState?.unavailableDays,
      })
    : null;

  const scheduleConstraints: VoiceLogScheduleConstraintPreview[] = extraction.scheduleConstraints.map(
    (constraint) => {
      const targetPlanIds =
        constraint.scope === "plans" ? new Set(constraint.planIds) : null;
      let impactCount = 0;
      if (currentProjection) {
        for (const cell of currentProjection.flexibleCells) {
          if (cell.dateKey < constraint.fromDate || cell.dateKey > constraint.toDate) continue;
          if (targetPlanIds && !targetPlanIds.has(cell.planId)) continue;
          impactCount += 1;
        }
        for (const session of currentProjection.scheduledSessions) {
          if (session.dateKey < constraint.fromDate || session.dateKey > constraint.toDate) continue;
          if (targetPlanIds && !targetPlanIds.has(session.planId)) continue;
          impactCount += 1;
        }
      }
      return {
        ...constraint,
        plans:
          constraint.scope === "plans"
            ? constraint.planIds
                .map((id) => planById.get(id))
                .filter((p): p is NonNullable<typeof p> => !!p)
                .map((p) => ({ id: p.id, goal: p.goal, emoji: p.emoji }))
            : [],
        impactCount,
      };
    },
  );

  const responseTranscript = input.refinement
    ? `${input.refinement.originalTranscript}\n\nFollow-up correction: ${transcript}`.slice(
        0,
        MAX_TRANSCRIPT_LENGTH,
      )
    : transcript;

  logger.info(
    `Voice log preview for ${input.userId}: ${extraction.activities.length} activities, ${extraction.metrics.length} metrics, ${extraction.unresolved.length} unresolved`,
  );
  logger.info("voice_log_preview_timing", {
    event: "voice_log_preview_timing",
    userId: input.userId,
    mode: input.refinement ? "refinement" : input.followUp ? "follow-up" : input.focusActivityId ? "fill-log" : "initial",
    audioBytes: input.audioBytes.length,
    transcriptCharacters: transcript.length,
    sttDurationMs,
    modelDurationMs,
    totalDurationMs: Date.now() - previewStartedAt,
    model,
    reasoningEffort,
  });
  recordVoiceLogSample({
    kind: input.refinement ? "refinement" : input.followUp ? "follow-up" : "preview",
    recordingKey,
    userId: input.userId,
    clientRequestId: input.clientRequestId,
    timezone,
    localDate: localDate(now, timezone),
    transcript,
    sttModel: heard.model,
    originalTranscript: input.refinement?.originalTranscript,
    catalog: activityContext.map(({ activityId, title, measure }) => ({ activityId, title, measure })),
    model,
    reasoningEffort,
    extraction,
  });

  return {
    clientRequestId: input.clientRequestId,
    transcript: responseTranscript,
    transcriptModel: heard.model,
    transcriptLanguage: heard.language,
    activities: extraction.activities.map((activity) => ({
      ...activity,
      title: activityById.get(activity.activityId)!.title,
      emoji: activityById.get(activity.activityId)!.emoji,
      measure: activityById.get(activity.activityId)!.measure,
    })),
    metrics: extraction.metrics.map((metric) => ({
      ...metric,
      title: metricById.get(metric.metricId)!.title,
      emoji: metricById.get(metric.metricId)!.emoji,
    })),
    note: extraction.note!,
    unresolved: extraction.unresolved,
    scheduleConstraints,
  };
}

export async function commitVoiceLog(input: {
  userId: string;
  commit: VoiceLogCommit;
}) {
  const commit = voiceLogCommitSchema.parse(input.commit);
  recordVoiceLogSample({
    kind: "commit",
    userId: input.userId,
    clientRequestId: commit.clientRequestId,
    transcript: commit.transcript,
    activities: commit.activities,
    metrics: commit.metrics,
  });
  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { timezone: true },
  });
  const timezone = resolveTimezone(commit.timezone, user?.timezone || "UTC");

  const result = await prisma.$transaction(async (tx) => {
    const existingMarker = await tx.userContextEvent.findFirst({
      where: {
        userId: input.userId,
        sourceMessageId: commit.clientRequestId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (existingMarker) return { duplicate: true, activityEntries: [], metricEntries: [], note: existingMarker };

    const [activities, metrics] = await Promise.all([
      tx.activity.findMany({
        where: {
          userId: input.userId,
          deletedAt: null,
          id: { in: commit.activities.map((activity) => activity.activityId) },
        },
        select: { id: true },
      }),
      tx.metric.findMany({
        where: {
          userId: input.userId,
          id: { in: commit.metrics.map((metric) => metric.metricId) },
        },
        select: { id: true },
      }),
    ]);
    const activityIds = new Set(activities.map((activity) => activity.id));
    const metricIds = new Set(metrics.map((metric) => metric.id));
    if (commit.activities.some((activity) => !activityIds.has(activity.activityId))) {
      throw new Error("One or more activities are no longer available.");
    }
    if (commit.metrics.some((metric) => !metricIds.has(metric.metricId))) {
      throw new Error("One or more metrics are no longer available.");
    }

    const activityEntries: ActivityEntry[] = [];
    for (const activity of commit.activities) {
      const description = entryDescription(activity);
      const datetime = activityDateTime(activity.date, activity.time, timezone);
      const bounds = localDayBounds(activity.date, timezone);
      const existing = await tx.activityEntry.findFirst({
        where: {
          userId: input.userId,
          activityId: activity.activityId,
          deletedAt: null,
          ...(activity.time
            ? { datetime }
            : { datetime: { gte: bounds.start, lt: bounds.end } }),
        },
      });
      if (activity.detailsOnly) {
        // Share more: the session is already saved. Add what it was about and how hard it felt; never the amount.
        if (!existing) continue;
        activityEntries.push(
          await tx.activityEntry.update({
            where: { id: existing.id },
            data: {
              description:
                [existing.description, description].filter(Boolean).join(" · ").slice(0, 500) || null,
              privateNotes: activity.privateNotes || existing.privateNotes,
              difficulty: activity.difficulty || existing.difficulty,
            },
          }),
        );
      } else if (existing) {
        activityEntries.push(
          await tx.activityEntry.update({
            where: { id: existing.id },
            data: {
              quantity: existing.quantity + activity.quantity,
              description: description || existing.description,
              privateNotes: activity.privateNotes || existing.privateNotes,
              difficulty: activity.difficulty || existing.difficulty,
            },
          }),
        );
      } else {
        activityEntries.push(
          await tx.activityEntry.create({
            data: {
              userId: input.userId,
              activityId: activity.activityId,
              quantity: activity.quantity,
              datetime,
              description,
              privateNotes: activity.privateNotes || null,
              difficulty: activity.difficulty || null,
              timezone,
              source: "voice",
            },
          }),
        );
      }
    }

    const metricEntries: MetricEntry[] = [];
    for (const metric of commit.metrics) {
      metricEntries.push(
        await tx.metricEntry.create({
          data: {
            userId: input.userId,
            metricId: metric.metricId,
            rating: metric.rating * 2,
            createdAt: metricDate(metric.date),
            description: metric.description || null,
          },
        }),
      );
    }

    const note = await tx.userContextEvent.create({
      data: {
        userId: input.userId,
        title: commit.note.title,
        description: commit.note.text,
        occurredAt: activityDateTime(commit.note.date, null, timezone),
        source: "USER_REPORTED",
        sourceMessageId: commit.clientRequestId,
        confidence: commit.note.confidence,
      },
    });

    const affectedActivityIds = Array.from(
      new Set(
        commit.activities.filter((activity) => !activity.detailsOnly).map((activity) => activity.activityId),
      ),
    );
    if (affectedActivityIds.length > 0) {
      await tx.plan.updateMany({
        where: {
          userId: input.userId,
          deletedAt: null,
          activities: { some: { id: { in: affectedActivityIds } } },
        },
        data: { progressCalculatedAt: null },
      });
    }
    await tx.user.update({
      where: { id: input.userId },
      data: { lastActiveAt: new Date() },
    });

    return { duplicate: false, activityEntries, metricEntries, note };
  });

  let unavailableDaysAdded = 0;
  let coachReprocessing = false;

  if (!result.duplicate && commit.scheduleConstraints.length > 0) {
    const now = new Date();
    const todayKey = localDate(now, timezone);
    const incoming = buildUnavailableBlocks(
      commit.scheduleConstraints,
      "voice",
      now,
      commit.clientRequestId,
    );
    const affectedPlanIds = Array.from(
      new Set(
        commit.scheduleConstraints.flatMap((c) => (c.scope === "plans" ? c.planIds : [])),
      ),
    );
    await changeState(input.userId, async (state) => {
      state.unavailableDays = mergeUnavailableBlocks(state.unavailableDays, incoming, todayKey);
      const monitoring = (state.monitoring ??= monitoringState());
      monitoring.reprocessing = {
        id: commit.clientRequestId,
        startedAt: now.toISOString(),
        reason: reprocessingReason(commit.scheduleConstraints),
        planIds: affectedPlanIds,
      };
    });
    unavailableDaysAdded = incoming.length;
    coachReprocessing = true;
    void reprocessScheduleChange({
      userId: input.userId,
      reprocessingId: commit.clientRequestId,
      constraints: commit.scheduleConstraints,
      timezone,
      now,
    });
  }

  return {
    success: true,
    duplicate: result.duplicate,
    activityEntryIds: result.activityEntries.map((entry) => entry.id),
    metricEntryIds: result.metricEntries.map((entry) => entry.id),
    noteId: result.note.id,
    unavailableDaysAdded,
    coachReprocessing,
  };
}
