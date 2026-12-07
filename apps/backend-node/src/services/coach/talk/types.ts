import type { z } from "zod/v4";
import type { talkRequestSchema, turnSchema } from "./schema";
import type { VoiceLogActivity, VoiceLogNote } from "../../voice-log/types";

/** What the app sends: why the plan slipped, the screens so far, and the person's latest answer. */
export type TalkRequest = z.infer<typeof talkRequestSchema>;
/** One coach screen, as the model writes it. */
export type CoachTurn = z.infer<typeof turnSchema>;

/** What the app shows: the coach's screen, and what changed because of it. */
export interface TalkTurn {
  say: string;
  detail: string;
  /** "text": a text field with the mic, and "Not sure yet". "none": the conversation is over, Continue. */
  ask: "text" | "none";
  placeholder: string;
  /** Set when this turn quieted the plan: the app offers "Keep nudging me" to undo it. */
  quietUntil: string | null;
  /** Set when they named the day of their next session: the coach checks on it then (null when too late today). */
  commitment: { day: string; checkAt: string | null } | null;
  /** They said they did it but didn't log it: the app offers "Log it" straight away. */
  logIt: boolean;
  /**
   * With logIt: the sessions their own words already say, each double-checked (see logFromWords.ts), shown
   * as cards that "Log it" saves in one tap. Null when nothing was sure enough: "Log it" opens the voice note.
   */
  logDraft: LogDraft | null;
  /**
   * The coach offers to pause the plan(s) for these days (inclusive, both may be past: a stretch that is already
   * over still shows on the plan). Nothing changes until they accept.
   */
  pause: { from: string; until: string; note: string; planIds: string[] } | null;
  /** Builds before 1 Dec 2026 read only this: the pause's last day, when it is still ahead. */
  pauseUntil: string | null;
}

/** Sessions read from what they told the coach, in the voice note's shape so the same save path takes them. */
export interface LogDraft {
  clientRequestId: string;
  transcript: string;
  activities: (VoiceLogActivity & { title: string; emoji: string; measure: string })[];
  metrics: [];
  planMatches: [];
  note: VoiceLogNote;
  unresolved: { text: string; reason: string }[];
}

export interface TalkPlanContext {
  id: string;
  goal: string;
  emoji: string | null;
  timesPerWeek: number | null;
  activities: string[];
  lastLog: string | null;
  quietDays: number | null;
  /** Live current-week standing as of this exact moment (includes logs made moments ago). */
  thisWeek?: {
    status: "on_track" | "at_risk" | "off_track" | "completed";
    doneDays: number;
    target: number;
    needed: number;
    openDays: number;
    daysLeft: number;
    loggedToday: boolean;
  };
  /** Last finished week's miss, if any, and whether it is still unaddressed with the coach. */
  missedLastWeek?: {
    done?: number;
    target?: number;
    inARow: number;
    streakBefore: number;
    streakAfter: number;
    unaddressed: boolean;
  } | null;
}

/** Everything the coach knows when it writes a turn. */
export interface TalkContext {
  coach: { name: string; persona: string };
  /** The times the coach may pick for checking on a commitment. */
  checkIn: CheckInTimes;
  /** The plan's morning reminder time, HH:mm: when the coach checks in after a trip. */
  morningCheckIn: string;
  plan: { goal: string; emoji: string | null; timesPerWeek: number | null; activities: string[] };
  /** All plans included in this check-in (length 1 for a single plan, length N for a bundled quiet check-in). */
  plans: TalkPlanContext[];
  today: string;
  weekday: string;
  lastLog: string | null;
  quietDays: number | null;
  /** Earlier messages with the coach about this plan, oldest first ("you" is the coach). */
  history: { day: string; from: "them" | "you"; text: string }[];
}

/** Where the plan's coach settings live, to time the check-in on a commitment. */
export interface CheckInClock {
  timezone: string;
  /** The plan's day reminder, HH:mm. */
  morning: string;
}

/** HH:mm in the person's timezone. */
export interface CheckInTimes {
  /** Today's earliest check-in, null when it's too late today. */
  earliestToday: string | null;
  latest: string;
  /** When no time was named. */
  usual: string;
}
