import type { ReactNode } from "react";
import type { CoachNote, DesignActivity, DesignOption, DesignProgress, DesignSession, DesignStageState, PlanDesign, SubgoalQuestion } from "@tsw/prisma/follow-through";

export interface DesignSectionProps {
  design: PlanDesign;
  goal: string;
  goalReason: string;
  timezone: string;
  preview: boolean;
  busy: boolean;
  /** Persist progress so the person can leave and come back. */
  onChange: (design: PlanDesign) => Promise<void> | void;
  /** Back from the first design screen returns to the previous interview question. */
  onBack: () => void;
  onClose: () => void;
  onDone: (design: PlanDesign) => void;
}

export type DesignStepName = "course" | "subgoal" | "days" | "loading" | "ask" | "pushback" | "retarget" | "options" | "preview";

export interface RouteCardProps {
  option: DesignOption;
  selected?: boolean;
  onPress: () => void;
}

export interface TwoWeeksProps {
  sessions: DesignSession[];
  activity: DesignActivity;
  /** By session.activity, for plans with more than one activity; `activity` is the fallback. */
  activities?: Record<string, DesignActivity>;
  startDate: string;
}

export interface SessionDetailProps {
  session: DesignSession;
  activity: DesignActivity;
}

export interface ClassifyResponse {
  /** The plan's name in a few words; missing from an older server. */
  title?: string;
  /** Plan category key; learning ones get "Following a course or book?". */
  category?: string;
  orientation: PlanDesign["orientation"];
  reason: string;
  activity: { key: string; title: string; measure: string; emoji: string };
  goalSpec: PlanDesign["goalSpec"];
  baselineQuestion: string;
  /** Their starting point measured from their own logs, when the goal is about something they log. */
  loggedBaseline?: PlanDesign["baseline"] | null;
}

export interface OptionsResponse {
  status: "READY" | "ASK" | "PUSHBACK";
  question: string | null;
  coachNote: CoachNote | null;
  baseline: PlanDesign["baseline"];
  options: DesignOption[];
  startDate: string;
}

/** The smaller plan offered when the person isn't sure of the one they picked. */
export type LighterPlan =
  | { kind: "other-route"; route: DesignOption["id"]; daysMin: number; daysMax: number }
  | { kind: "fewer-days"; days: number };

export interface ConfidenceSectionProps {
  design: PlanDesign;
  progress: { current: number; total: number; label: string };
  preview: boolean;
  busy: boolean;
  onBack: () => void;
  onClose: () => void;
  /** The design with `confidence` set, and the lighter plan applied when the person took it. */
  onDone: (design: PlanDesign) => void;
}

export type ConfidenceStepName = "rate" | "lighter" | "why";

export interface ConfidenceDialProps {
  score: number;
  onChange?: (score: number) => void;
  /** Smaller and read-only, shown above the "why" question. */
  compact?: boolean;
  /** 0–1 while the person is speaking; the dial glows with their voice. */
  voice?: number;
}

/** A coach question answered during this visit, kept so Back can show it again. */
export interface AnsweredSubgoal {
  question: SubgoalQuestion;
  answer: string;
  goalSpecBefore: PlanDesign["goalSpec"];
}

export interface PlanningProps {
  days: number;
  /** Unknown until the server answers the first time: the days check is then assumed underway. */
  stages?: DesignProgress;
}

export interface PlanningStageProps {
  label: string;
  state: DesignStageState;
  icon: ReactNode;
}
