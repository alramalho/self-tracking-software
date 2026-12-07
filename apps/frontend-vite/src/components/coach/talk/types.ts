/** Why the plan slipped, from the drawer; "other" and "talk" start with the person's own words. */
export type TalkReason = "busy" | "sick" | "travel" | "motivation" | "other" | "talk";

/** One coach screen, as the server sends it. */
export interface TalkTurn {
  say: string;
  detail: string;
  /** "text": a text field with the mic and "Not sure yet". "none": the end, Continue. */
  ask: "text" | "none";
  placeholder: string;
  /** Set when this screen quieted the plan until that day: "Keep nudging me" undoes it. */
  quietUntil: string | null;
  /** Set when they named the day of their next session; checkAt is null when it's too late today. */
  commitment?: { day: string; checkAt: string | null } | null;
  /** They said they did it but didn't log it: "Log it" opens logging. */
  logIt?: boolean;
  /** With logIt: the sessions their words already said, sure enough to save in one tap. Null: "Log it" opens logging. */
  logDraft?: TalkLogDraft | null;
  /** The coach offers to pause the plan for these days (both may be past); nothing changes until they tap it. */
  pause?: PauseOffer | null;
}

/** yyyy-MM-dd, both inclusive. */
export type PauseVisibility = "PRIVATE" | "PUBLIC";

export interface PauseOffer {
  from: string;
  until: string;
  note?: string;
  planIds?: string[];
}

export interface PauseSubmission {
  from: string;
  until: string;
  visibility: PauseVisibility;
  note?: string;
  planIds?: string[];
}

/** Sessions read from what they told the coach, in the voice note's shape (the same save call takes them). */
export interface TalkLogDraft {
  clientRequestId: string;
  transcript: string;
  activities: {
    activityId: string;
    title: string;
    emoji: string;
    measure: string;
    quantity: number;
    date: string;
    time?: string | null;
    description?: string | null;
    difficulty?: string | null;
    estimatedFrom?: string | null;
    confidence: number;
  }[];
  note: { title: string; text: string; date: string; confidence: number };
}

/** A screen already answered, sent back so the coach knows the conversation so far. */
export interface TalkAnswered {
  say: string;
  answer: string;
}

/** Every screen answered so far, the latest last; empty when a picked reason opens the conversation. */
export interface TalkRequest {
  reason: TalkReason;
  planIds?: string[];
  turns: TalkAnswered[];
  notSure: boolean;
  /** The alert was "missed last week": the end of the conversation answers that week. */
  missed: boolean;
}

export interface TalkToCoachSearch {
  planId: string;
  planIds?: string;
  reason: TalkReason;
  missed: boolean;
}
