import type { UnavailableDayBlock } from "@tsw/prisma/follow-through";
import type { PlanWeekPlan, PlanWeekEntry } from "@tsw/prisma/plan-week";

export interface ScheduleConstraintInput {
  fromDate: string;
  toDate: string;
  label: string;
  scope: "all_plans" | "plans";
  planIds: string[];
  evidence?: string;
}

export interface ScheduleCollision {
  planId: string;
  planGoal: string;
  planEmoji: string | null;
  dateKey: string;
  conflictLabel: string;
  activityTitle?: string;
}

export interface ScheduleImpactSummary {
  affectedPlanIds: string[];
  collisions: ScheduleCollision[];
  atRiskPlanIds: string[];
  offTrackPlanIds: string[];
}

export interface EvaluateScheduleImpactInput {
  plans: (PlanWeekPlan & { createdAt?: Date | string | null })[];
  entries: (PlanWeekEntry & { deletedAt?: Date | string | null })[];
  unavailableDays: UnavailableDayBlock[];
  now: Date;
  timezone: string;
}

export interface ReprocessScheduleChangeInput {
  userId: string;
  reprocessingId: string;
  constraints: ScheduleConstraintInput[];
  timezone: string;
  now?: Date;
}
