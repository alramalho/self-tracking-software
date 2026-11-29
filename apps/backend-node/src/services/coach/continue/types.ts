import type { SessionTargets } from "@tsw/prisma/follow-through";

/** One designed session, ready to show: the activity's face travels with it. */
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

/**
 * The plan's next two weeks, designed on demand from the Coach tab. Nothing changes until the person
 * accepts: the proposal lives on a coach message (accepted through the usual /ai/messages route), so the
 * chat keeps it as a backup when they close the screen.
 */
export interface PlanContinuation {
  messageId: string;
  summary: string;
  designedThrough: string;
  sessions: ContinuationSession[];
  /** Upcoming sessions the new ones replace (none when the window starts after the last one). */
  replacing: number;
}

export interface ContinuationRequest {
  /** What they want changed about the last design ("only weekends", "shorter"). */
  feedback: string | null;
  /** The coach message holding the design this one replaces: it is marked rejected. */
  replaces: string | null;
}
