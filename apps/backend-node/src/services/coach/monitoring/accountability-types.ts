import type { FollowThroughState, PlanPause } from "@tsw/prisma/follow-through";

export interface AccountabilityPlan {
  id: string;
  goal: string;
  emoji: string | null;
  outlineType: string;
  timesPerWeek: number | null;
  createdAt: Date;
  finishingDate: Date | null;
  isPaused: boolean;
  pauseReason: string | null;
  pauseHistory: PlanPause[] | null;
  archivedAt: Date | null;
  deletedAt: Date | null;
  activityIds: string[];
  sessions: { date: Date }[];
}

export interface AccountabilityEntry {
  activityId: string | null;
  datetime: Date;
  deletedAt?: Date | null;
}

export interface AccountabilityInput {
  plans: AccountabilityPlan[];
  entries: AccountabilityEntry[];
  state: FollowThroughState;
  now: Date;
  timezone: string;
}

export interface AtRiskTrigger {
  plan: AccountabilityPlan;
  needed: number;
  daysLeft: number;
  weekStartKey: string;
}

export interface InactivityTrigger {
  plan: AccountabilityPlan;
  weekStartKey: string;
}

export interface AccountabilityDecision {
  weekStartKey: string;
  todayKey: string;
  atRisk: AtRiskTrigger[];
  askToPause: InactivityTrigger[];
  autoPause: InactivityTrigger[];
  autoArchive: AccountabilityPlan[];
}

export interface AccountabilityPush {
  notificationId: string;
  title: string;
  body: string;
  url: string;
  push: boolean;
}
