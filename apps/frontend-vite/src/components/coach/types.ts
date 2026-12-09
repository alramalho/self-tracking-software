import type { Metric } from "@tsw/prisma";
import type {
  CoachItem as SharedCoachItem,
  PlanAlert as SharedPlanAlert,
  UpcomingCheckIn as SharedUpcomingCheckIn,
} from "@tsw/prisma/follow-through/coach-inbox";
import type { CompletePlan } from "@/contexts/plans";
import type { CoachAttentionItem } from "@/contexts/ai/types";

/** Everything the coach is waiting on you for, with the web app's plan, attention and metric types. */
export type CoachItem = SharedCoachItem<CompletePlan, CoachAttentionItem, Metric>;
export type PlanAlert = SharedPlanAlert<CompletePlan>;
/** A check-in the coach booked, shown under "Coming up". */
export type UpcomingCheckIn = SharedUpcomingCheckIn<CompletePlan>;

export interface UpcomingRowProps {
  checkIn: UpcomingCheckIn;
  onClick: () => void;
}

export interface CoachingSwitches {
  ready: boolean;
  /** False for free accounts: the server refuses coaching without Plus. */
  canCoach: boolean;
  master: boolean;
  setMaster: (on: boolean) => void;
  /** The plan's own choice, kept while the master switch is off. */
  planOn: (planId: string) => boolean;
  canChangePlan: boolean;
  setPlan: (plan: CompletePlan, on: boolean) => void;
  busy: boolean;
  error: unknown;
}

export interface CoachItemDrawerProps {
  item?: CoachItem;
  onClose: () => void;
  /** The daily check-in opens the metric logger. */
  onCheckIn?: () => void;
  /** Hide the "Open plan" action when already viewing that plan. */
  hideOpenPlan?: boolean;
}

export interface CoachRowProps {
  item: CoachItem;
  onClick: () => void;
}

export interface MissReason {
  id: import("./talk/types").TalkReason;
  label: string;
}

export interface SectionLabelProps {
  children: string;
}

export interface CoachSettingsProps {
  open: boolean;
  onClose: () => void;
}

export interface CoachReprocessingBannerProps {
  reason: string;
}
