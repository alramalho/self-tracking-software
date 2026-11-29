import type { DesignActivity, DesignSession } from "@tsw/prisma/follow-through";
import { api } from "@/data/api";
import type { ContinuationSession, PlanContinuation } from "./types";

/** The coach designs the plan's next two weeks. "replaces" marks an earlier design rejected. */
export const designContinuation = async (planId: string, body: { feedback?: string; replaces?: string }) =>
  (await api.post<PlanContinuation>(`/follow-through/plans/${encodeURIComponent(planId)}/continue`, body)).data;

/** "Add to my plan": the proposal is accepted like any coach proposal, so a stale one is refused. */
export const acceptContinuation = async (messageId: string) =>
  api.post(`/ai/messages/${encodeURIComponent(messageId)}/accept-proposal`, { proposalIndex: 0 });

/** The sessions in the onboarding preview's shape, with each activity keyed by id. */
export function previewOf(sessions: ContinuationSession[]) {
  const activities: Record<string, DesignActivity> = {};
  for (const s of sessions)
    activities[s.activityId] ??= { key: s.activityId, title: s.activityTitle, measure: s.measure, emoji: s.emoji };
  const design: DesignSession[] = sessions.map((s) => ({
    date: s.date,
    activity: s.activityId,
    quantity: s.quantity,
    title: s.title,
    descriptiveGuide: s.descriptiveGuide,
    targets: s.targets,
  }));
  return { activities, sessions: design, startDate: design[0]?.date ?? "" };
}
