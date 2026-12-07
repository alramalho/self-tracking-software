import type { MissedWeek as SharedMissedWeek } from "@tsw/prisma/follow-through/streak";
export type DateValue = Date | string;
export interface Person {
  id: string;
  name?: string | null;
  username?: string | null;
  picture?: string | null;
  lastActiveAt?: DateValue | null;
  _count?: {
    activityEntries?: number;
  };
}
export interface Activity {
  id: string;
  title: string;
  emoji: string;
  measure: string;
  colorHex?: string | null;
  userId?: string;
  deletedAt?: DateValue | null;
}
export interface Comment {
  id: string;
  text: string;
  userId?: string;
  user: Partial<Person>;
  createdAt?: DateValue;
}
export interface Reaction {
  id?: string;
  emoji: string;
  user?: Person;
  userId?: string;
}
/** The circle an entry reached the timeline through, when it wasn't a friend's post. */
export interface EntryCircle {
  id: string;
  name: string;
  emoji: string;
}
export interface ActivityEntry {
  timezone?: string | null;
  _count?: { comments?: number };
  id: string;
  activityId: string | null;
  userId: string;
  datetime: DateValue;
  quantity: number;
  source?: string;
  startedAt?: DateValue | null;
  endedAt?: DateValue | null;
  distanceMeters?: number | null;
  durationSeconds?: number | null;
  healthWorkout?: {
    id: string;
    displayName: string;
    startAt: DateValue;
    endAt: DateValue;
    durationSeconds: number;
    distanceMeters: number | null;
    activeEnergyKcal: number | null;
    averageHeartRateBpm: number | null;
    maximumHeartRateBpm: number | null;
    healthDataIsPublic: boolean;
  } | null;
  createdAt: DateValue;
  description?: string | null;
  privateNotes?: string | null;
  difficulty?: string | null;
  imageUrl?: string | null;
  imageS3Path?: string | null;
  imageUrls?: string[];
  imageExpiresAt?: DateValue | null;
  deletedAt?: DateValue | null;
  activity?: Activity;
  reactions?: Reaction[];
  comments?: Comment[];
  latitude?: number | null;
  longitude?: number | null;
  sharedActivityEntry?: {
    sharedActivity: {
      entries: {
        user: Person;
        activityEntryId?: string;
        activityEntry?: Partial<ActivityEntry> & { id: string };
      }[];
    };
  } | null;
  /** Set when the entry reached your timeline through a circle you share. */
  circle?: EntryCircle | null;
  /** On circle-plan logs: the days its owner had done that week, up to this log. */
  weekChip?: { done: number; target: number } | null;
}
export interface PausePeriod {
  pausedAt: string;
  resumedAt?: string | null;
  reason?: string | null;
  /** A pause the coach offered: the last paused day (yyyy-MM-dd); it picks up again the day after. */
  until?: string;
  /** PRIVATE pauses stay visible only to the owner; PUBLIC pauses show on public profiles. */
  visibility?: "PRIVATE" | "PUBLIC";
  /** Short, clean note (e.g. "Sick", "Recovering") shown publicly when visibility is PUBLIC, or privately to the owner. */
  note?: string | null;
}
export interface PlanSession {
  id: string;
  date: DateValue;
  activityId: string;
  quantity?: number;
  descriptiveGuide?: string | null;
  /** Short name and measurable prescription written by the coach (see SessionTargets). */
  title?: string | null;
  targets?: import("@tsw/prisma/follow-through").SessionTargets | null;
  imageUrls?: string[];
}
export interface Milestone {
  id: string;
  description: string;
  date: DateValue;
  progress?: number;
  criteria?: unknown;
}
export interface ProgressWeek {
  startDate: DateValue;
  endDate?: DateValue;
  isCompleted: boolean;
  /** Past weeks: complete (+1), held (one short, streak unchanged) or missed (-1). */
  outcome?: "complete" | "held" | "missed";
  /** Days with a session that week and the target, as the server counted them. */
  doneCount?: number;
  targetCount?: number;
  completedActivities?: ActivityEntry[];
  target?: number;
  plannedActivities?: number | PlanSession[];
}
export interface Plan {
  id: string;
  userId?: string;
  goal: string;
  emoji: string;
  goalReason?: string | null;
  /** What the coach understood: a finishable outcome or an ongoing habit. Null for plans made before coached design. */
  orientation?: "OUTCOME" | "CONSISTENCY" | null;
  /** Plan category key ("language_learning", "running"…); learning ones ask "What did you cover?". */
  category?: string | null;
  notes?: string | null;
  outlineType: "TIMES_PER_WEEK" | "SPECIFIC";
  timesPerWeek: number;
  durationType?: string;
  activities: Activity[];
  sessions: PlanSession[];
  milestones?: Milestone[];
  createdAt: DateValue;
  finishingDate?: DateValue | null;
  archivedAt?: DateValue | null;
  deletedAt?: DateValue | null;
  visibility?: "PUBLIC" | "PRIVATE" | "FRIENDS" | "LOGS_ONLY";
  backgroundImageUrl?: string | null;
  isPaused?: boolean;
  pauseReason?: string | null;
  pauseHistory?: PausePeriod[] | null;
  currentWeekState?: string | null;
  sortOrder?: number;
  coachId?: string | null;
  progress?: {
    weeks?: ProgressWeek[];
    habitAchievement?: {
      isAchieved: boolean;
      progressValue?: number;
      maxValue?: number;
    };
    lifestyleAchievement?: {
      isAchieved: boolean;
      progressValue?: number;
      maxValue?: number;
    };
    achievement?: {
      streak: number;
      completedWeeks?: number;
      totalWeeks?: number;
      /** Set all week when last week was missed: what it cost. */
      missedLastWeek?: MissedWeek | null;
    };
    currentStreak?: number;
  };
  planGroup?: {
    members: {
      user: Person;
      plan?: { id: string; goal: string };
      leftAt?: DateValue | null;
    }[];
  } | null;
}
// The streak rule and what a missed week carries live in the shared module.
export type MissedWeek = SharedMissedWeek;
export interface Metric {
  id: string;
  title: string;
  emoji: string;
}
export interface MetricEntry {
  id: string;
  metricId: string;
  rating: number;
  date?: DateValue;
  createdAt: DateValue;
  description?: string | null;
  skipped?: boolean;
  descriptionSkipped?: boolean;
}
export interface Achievement {
  id: string;
  userId?: string;
  user: Person;
  achievementType?: "STREAK" | "HABIT" | "LIFESTYLE" | "LEVEL_UP";
  streakNumber?: number | null;
  levelName?: string | null;
  message?: string | null;
  title?: string;
  description?: string;
  createdAt: DateValue;
  plan?: Plan;
  images?: { id: string; url: string }[];
  reactions?: Reaction[];
  comments?: Comment[];
}
export interface Connection {
  id: string;
  fromId: string;
  toId: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED";
  from: Person;
  to: Person;
}
export interface AccountStats {
  bestStreak?: number;
  totalActivitiesLogged?: number;
  habitCount?: number;
  lifestyleCount?: number;
  habitBonus?: number;
  lifestyleBonus?: number;
  bonusPoints?: number;
  totalPoints?: number;
}
export interface User extends Person {
  age?: number | null;
  lookingForAp?: boolean;
  profile?: string | null;
  lastSeenTimelineAt?: DateValue | null;
  proactiveCoachingEnabled?: boolean;
  preferredCoachingHour?: number;
  coachPersonality?: "CHAMPION" | "STRATEGIST";
  accountStats?: AccountStats;
  connectionsFrom?: Connection[];
  connectionsTo?: Connection[];
  email?: string;
  isIosNotificationsEnabled?: boolean;
  iosDeviceToken?: string | null;
  iosDeviceTokenUpdatedAt?: DateValue | null;
  planType?: string;
  stripeSubscriptionStatus?: string | null;
  // Set when coaching was bought in the iOS app (Apple in-app purchase).
  appleSubscriptionStatus?: string | null;
  onboardingCompletedAt?: DateValue | null;
  // AI data sharing consent: allowed when granted is newer than declined.
  aiConsentGrantedAt?: DateValue | null;
  aiConsentDeclinedAt?: DateValue | null;
  /** Languages the person speaks (ISO 639-1, main one first), for speech to text. */
  spokenLanguages?: string[];
  theme?: string;
  themeMode?: string;
  themeBaseColor?: string;
  reactionEmojis?: string[];
  plans?: Plan[];
  activities?: Activity[];
  activityEntries?: ActivityEntry[];
  /** Someone else's profile: their full history for the plan grids (date, activity, amount). */
  gridEntries?: ActivityEntry[];
  achievementPosts?: Achievement[];
  connections?: Person[];
}
export interface TimelinePage {
  recommendedActivityEntries: ActivityEntry[];
  recommendedActivities: Activity[];
  recommendedUsers: User[];
  achievementPosts: Achievement[];
  nextCursor?: string | null;
}
export interface Photo {
  uri: string;
  name: string;
  type: string;
  file?: File;
}
export interface LogActivityInput {
  onUploadProgress?: (percent: number) => void;
  activityId: string;
  datetime: Date;
  quantity: number;
  description?: string;
  privateNotes?: string;
  photos?: Photo[];
  withUserId?: string;
  latitude?: number;
  longitude?: number;
  timezone?: string;
  clientRequestId?: string;
}
export interface SharedCandidate {
  activityEntryId: string;
  user: Person;
  activity: Activity;
  quantity: number;
  datetime: string;
}
export interface LogActivityResult {
  entry: ActivityEntry;
  sharedActivityCandidates: SharedCandidate[];
}
export interface ChildrenProps {
  children: React.ReactNode;
}
/** This month's AI uses against the fair-use allowance; resets on the 1st (UTC). */
export interface AiUsage {
  used: number;
  limit: number;
  resetsAt: string;
}
