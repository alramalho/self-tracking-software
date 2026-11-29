import type { SessionTargets } from "@tsw/prisma/follow-through";

/** One designed session, as the server sends it. */
export interface ContinuationSession {
  date: string;
  activityId: string;
  activityTitle: string;
  emoji: string;
  measure: string;
  quantity: number;
  title: string;
  descriptiveGuide: string;
  targets: SessionTargets;
}

/** The plan's next two weeks, kept on a coach message until accepted (the chat keeps it as a backup). */
export interface PlanContinuation {
  messageId: string;
  summary: string;
  designedThrough: string;
  sessions: ContinuationSession[];
  replacing: number;
}

export interface PlanContinueProps {
  planId: string;
  /** The coach chat prompt, for "Ask in chat instead" when the design fails. */
  prompt?: string;
}
