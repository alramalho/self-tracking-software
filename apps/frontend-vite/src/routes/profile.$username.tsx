import { useApiWithAuth } from "@/api";
import ActivityEntryEditor from "@/components/ActivityEntryEditor";
import ActivityEntryPhotoCard from "@/components/ActivityEntryPhotoCard";
import AchievementPostCard from "@/components/AchievementPostCard";
import ActivityGridRenderer from "@/components/ActivityGridRenderer";
import { useActivities } from "@/contexts/activities/useActivities";
import { BadgeCard } from "@/components/BadgeCard";
import BadgeExplainerPopover from "@/components/BadgeExplainerPopover";
import { BecomeCoachBanner } from "@/components/BecomeCoachBanner";
import { CoachProfileViewDrawer } from "@/components/CoachProfileViewDrawer";
import { SendMessagePopover } from "@/components/SendMessagePopover";
import Divider from "@/components/Divider";
import { FireAnimation, RocketAnimation, SeedAnimation } from "@/components/FireBadge";
import MedalExplainerPopover from "@/components/MedalExplainerPopover";
import { CheckinsCard } from "@/components/profile/CheckinsCard";
import ProfileSettingsPopover, {
  type ActiveView,
} from "@/components/profile/ProfileSettingsPopover";
import { ProfilePlanCard } from "@/components/profile/ProfilePlanCard";
import { ProgressRing } from "@/components/ProgressRing";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUpgrade } from "@/contexts/upgrade/useUpgrade";
import { useAccountLevel } from "@/hooks/useAccountLevel";
import { useThemeColors } from "@/hooks/useThemeColors";
import { useShareOrCopy } from "@/hooks/useShareOrCopy";
import { useUnifiedProfileData } from "@/hooks/useUnifiedProfileData";
import { useCurrentUser } from "@/contexts/users";
import { getCoachAvatar } from "@/lib/coachPersonality";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { type ActivityEntry } from "@tsw/prisma";
import { buildUnifiedProfileSummary } from "@tsw/prisma/profile-pace";
import { type PlanProgressData } from "@tsw/prisma/types";
import { subDays } from "date-fns";
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronLeft,
  EllipsisVertical,
  Flame,
  History,
  Loader2,
  MessageCircle,
  Pencil,
  Rocket,
  Sprout,
  UserPlus,
  UserX,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-hot-toast";
import { AnimatePresence, motion, useInView } from "framer-motion";

export const Route = createFileRoute("/profile/$username")({
  component: ProfilePage,
});

type TimeRange = "60 Days" | "120 Days" | "180 Days";
const COACH_TEASER_DISMISSED_KEY = "profile-coach-teaser-dismissed";

// Utility function to convert TimeRange to number of days
export const getTimeRangeDays = (timeRange: TimeRange): number => {
  switch (timeRange) {
    case "60 Days":
      return 60;
    case "120 Days":
      return 120;
    case "180 Days":
      return 180;
    default:
      return 60;
  }
};

// Helper to check if plan is expired
export const isPlanExpired = (plan: {
  finishingDate: Date | null;
}): boolean => {
  if (!plan.finishingDate) return false;
  return new Date(plan.finishingDate) < new Date();
};

const UNORDERED_PLAN_SORT = Number.MAX_SAFE_INTEGER;

const sortPlansByPersonOrder = <
  T extends { sortOrder?: number | null; createdAt: Date | string },
>(
  plans: T[]
): T[] => {
  return [...plans].sort((a, b) => {
    const orderA = a.sortOrder ?? UNORDERED_PLAN_SORT;
    const orderB = b.sortOrder ?? UNORDERED_PLAN_SORT;

    if (orderA !== orderB) {
      return orderA - orderB;
    }

    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
};

function userifyPlansProgress(plansProgress: PlanProgressData[]): {
  totalStreaks: number;
  totalHabits: number;
  totalLifestyles: number;
} {
  return {
    totalStreaks: plansProgress.reduce((acc, planProgress) => {
      return acc + (planProgress.achievement?.streak || 0);
    }, 0),
    totalHabits: plansProgress.reduce(
      (acc, planProgress) =>
        acc + (planProgress.habitAchievement?.isAchieved ? 1 : 0),
      0
    ),
    totalLifestyles: plansProgress.reduce(
      (acc, planProgress) =>
        acc + (planProgress.lifestyleAchievement?.isAchieved ? 1 : 0),
      0
    ),
  };
}

// Animated section component that fades in when scrolled into view
const AnimatedSection = ({
  children,
  delay = 0,
}: {
  children: React.ReactNode;
  delay?: number;
}) => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: "-50px" });

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: 20 }}
      animate={isInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
      transition={{ duration: 0.5, delay, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
};

function CoachUpgradeTeaser() {
  const { setShowUpgradePopover } = useUpgrade();
  const { currentUser } = useCurrentUser();
  const themeColors = useThemeColors();
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(COACH_TEASER_DISMISSED_KEY) === "true";
  });

  if (dismissed) return null;

  const close = () => {
    setDismissed(true);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(COACH_TEASER_DISMISSED_KEY, "true");
    }
  };

  return (
    <div
      className="mx-auto mt-2 w-full max-w-md overflow-hidden rounded-2xl border p-4 text-left shadow-sm"
      style={{
        background: `linear-gradient(135deg, ${themeColors.hex}1F 0%, rgba(24, 24, 27, 0.42) 58%, ${themeColors.hex}12 100%)`,
        borderColor: `${themeColors.hex}55`,
      }}
    >
      <div className="flex gap-3">
        <div className="relative h-16 w-16 shrink-0">
          <img
            src={getCoachAvatar(currentUser?.coachPersonality, "coachSmiling")}
            alt="AI coach"
            className="h-16 w-16 rounded-full object-contain"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-base font-semibold leading-tight text-foreground">
                Let your coach keep this moving
              </p>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">
                Get proactive check-ins, plan adjustments, and metric patterns
                when your week starts drifting.
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Close coach upgrade suggestion"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShowUpgradePopover(true)}
              className={`h-9 rounded-lg px-0 font-semibold hover:bg-transparent ${themeColors.text}`}
            >
              See more
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={close}
              className="h-9 rounded-lg text-muted-foreground"
            >
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfilePage() {
  const [showUserProfile, setShowUserProfile] = useState(false);
  const [initialActiveView, setInitialActiveView] = useState<string | null>(
    null
  );
  const [showCoachProfileDrawer, setShowCoachProfileDrawer] = useState(false);
  const navigate = useNavigate();
  const { username } = Route.useParams();
  const searchParams = Route.useSearch() as {
    redirectTo?: string;
    activeView?: string;
  };
  const {
    profileData,
    isLoading: isProfileDataLoading,
    isOwnProfile,
    sendFriendRequest,
    acceptFriendRequest,
    rejectFriendRequest,
    currentUser,
  } = useUnifiedProfileData(username);
  const { isAdmin } = useCurrentUser();
  const isUserPremium = currentUser?.planType === "PLUS";
  const { deleteAchievementPost } = useActivities();
  const { totalStreaks, totalHabits, totalLifestyles } = useMemo(() => {
    return userifyPlansProgress(
      profileData?.plans?.map((plan) => plan.progress) || []
    );
  }, [profileData?.plans]);

  // Extract activities and activityEntries from profileData for consistency
  const activities = profileData?.activities || [];
  const activityEntries = profileData?.activityEntries || [];
  const achievementPosts = profileData?.achievementPosts || [];
  
  const historyItems = useMemo(() => {
    const items: Array<
      | { type: "activity"; date: Date; data: (typeof activityEntries)[number] }
      | { type: "achievement"; date: Date; data: (typeof achievementPosts)[number] }
    > = [];
    const seenActivityEntryIds = new Set<string>();

    activityEntries.forEach((entry) => {
      if (seenActivityEntryIds.has(entry.id)) return;

      seenActivityEntryIds.add(entry.id);
      const sharedEntries =
        (entry as any).sharedActivityEntry?.sharedActivity?.entries || [];
      sharedEntries.forEach((sharedEntry: any) => {
        if (sharedEntry.activityEntryId) {
          seenActivityEntryIds.add(sharedEntry.activityEntryId);
        }
      });

      items.push({
        type: "activity",
        date: new Date(entry.datetime),
        data: entry,
      });
    });

    achievementPosts.forEach((post) => {
      items.push({
        type: "achievement",
        date: new Date(post.createdAt),
        data: post,
      });
    });

    return items.sort((a, b) => b.date.getTime() - a.date.getTime());
  }, [activityEntries, achievementPosts]);

  // For connection requests, we always use the current user data regardless of profile being viewed
  const currentUserSentConnectionRequests = useMemo(
    () =>
      currentUser?.connectionsFrom?.filter(
        (conn) => conn.status === "PENDING"
      ) || [],
    [currentUser?.connectionsFrom]
  );
  const currentUserReceivedConnectionRequests = useMemo(
    () =>
      currentUser?.connectionsTo?.filter((conn) => conn.status === "PENDING") ||
      [],
    [currentUser?.connectionsTo]
  );

  const profileActivePlans = profileData?.plans?.filter(
    (p) => !isPlanExpired({ finishingDate: p.finishingDate }) && !(p as any).archivedAt
  );

  const [showEditActivityEntry, setShowActivityToEdit] = useState<
    ActivityEntry | undefined
  >(undefined);

  const planIds = profileActivePlans?.map((plan) => plan.id) || [];
  const [endDate, setEndDate] = useState(new Date());
  const redirectTo = searchParams?.redirectTo;
  const [progressExplainerOpen, setProgressExplainerOpen] = useState(false);
  const [badgeExplainer, setBadgeExplainer] = useState<{
    open: boolean;
    planIds: string[];
    badgeType: "streaks" | "habits" | "lifestyles" | null;
  }>({ open: false, planIds: [], badgeType: null });
  const [showMessagePopover, setShowMessagePopover] = useState(false);

  useEffect(() => {
    if (profileData?.username && !username && isOwnProfile) {
      window.history.replaceState(null, "", `/profile/${profileData.username}`);
    }
  }, [profileData?.username, username, isOwnProfile]);

  useEffect(() => {
    const activeView = searchParams?.activeView;
    if (activeView && isOwnProfile) {
      setShowUserProfile(true);
      setInitialActiveView(activeView);
    }
  }, [searchParams, isOwnProfile]);

  const handleSendConnectionRequest = async () => {
    if (profileData) {
      sendFriendRequest(profileData.id);
    }
  };

  const [selectedPlanId, setSelectedPlanId] = useState<string | undefined>(
    undefined
  );

  const sortedActivePlans = useMemo(
    () => (profileActivePlans ? sortPlansByPersonOrder(profileActivePlans) : []),
    [profileActivePlans]
  );

  const selectedPlan = useMemo(
    () => sortedActivePlans.find((plan) => plan.id === selectedPlanId),
    [sortedActivePlans, selectedPlanId]
  );

  const unifiedSummary = useMemo(
    () => buildUnifiedProfileSummary(activities, activityEntries),
    [activities, activityEntries]
  );

  const hasPendingReceivedConnectionRequest = useMemo(() => {
    return currentUserReceivedConnectionRequests?.some((request) => {
      return request.fromId === profileData?.id;
    });
  }, [currentUserReceivedConnectionRequests, profileData?.id]);

  const hasPendingSentConnectionRequest = useMemo(() => {
    return currentUserSentConnectionRequests?.some((request) => {
      return request.toId === profileData?.id;
    });
  }, [currentUserSentConnectionRequests, profileData?.id]);

  const friends = useMemo(
    () => [
      ...(profileData?.connectionsFrom
        .filter((conn) => conn.status === "ACCEPTED")
        ?.map((conn) => conn.to) || []),
      ...(profileData?.connectionsTo
        .filter((conn) => conn.status === "ACCEPTED")
        ?.map((conn) => conn.from) || []),
    ],
    [profileData?.connectionsFrom, profileData?.connectionsTo]
  );
  const isFriend = useMemo(() => {
    if (isOwnProfile) return false;

    return friends?.some((friend) => friend.id === currentUser?.id);
  }, [friends, currentUser?.id, isOwnProfile]);

  // Calculate account level (handles all data internally)
  const accountLevel = useAccountLevel(username);
  const themeColors = useThemeColors();

  // Fetch rankings for badges
  const api = useApiWithAuth();
  const { data: rankingsData } = useQuery({
    queryKey: ["rankings"],
    queryFn: async () => {
      const res = await api.get("/users/rankings");
      return res.data as {
        pointsRanking: Array<{ rank: number; username: string }>;
        streaksRanking: Array<{ rank: number; username: string }>;
      };
    },
    staleTime: 1000 * 60 * 5,
  });

  const profilePointsRank = useMemo(() => {
    if (!rankingsData || !profileData?.username) return null;
    const entry = rankingsData.pointsRanking.find(
      (r) => r.username === profileData.username
    );
    return entry?.rank ?? null;
  }, [rankingsData, profileData?.username]);

  const profileStreaksRank = useMemo(() => {
    if (!rankingsData || !profileData?.username) return null;
    const entry = rankingsData.streaksRanking.find(
      (r) => r.username === profileData.username
    );
    return entry?.rank ?? null;
  }, [rankingsData, profileData?.username]);

  if (isProfileDataLoading) {
    return (
      <div className="flex flex-col items-center min-h-screen p-2 bg-gradient-to-b from-muted to-background">
        <div className="w-full max-w-md">
          {/* TikTok-style header skeleton */}
          <div className="flex flex-col items-center pt-6">
            <div className="flex justify-between items-center w-full mb-6">
              <div className="w-8"></div>
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-8 w-12 rounded-full" />
            </div>

            {/* Avatar */}
            <Skeleton className="w-24 h-24 rounded-full mb-4" />

            {/* Name and username */}
            <Skeleton className="h-6 w-40 mb-2" />
            <Skeleton className="h-4 w-24 mb-6" />

            {/* Stats */}
            <div className="flex justify-center space-x-8 mb-6">
              <div className="text-center">
                <Skeleton className="h-6 w-8 mb-1" />
                <Skeleton className="h-4 w-12" />
              </div>
              <div className="text-center">
                <Skeleton className="h-6 w-8 mb-1" />
                <Skeleton className="h-4 w-16" />
              </div>
            </div>

            {/* Action button */}
            <Skeleton className="h-10 w-32 rounded-full" />
          </div>

          {/* Tabs skeleton */}
          <div className="grid grid-cols-2 gap-4 h-13 bg-muted rounded-lg p-1 mb-4">
            <Skeleton className="h-10 rounded-md" />
            <Skeleton className="h-10 rounded-md" />
          </div>

          <div className="space-y-4">
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-32 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!profileData) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[200px] p-4">
        <UserX className="w-12 h-12 text-muted-foreground mb-2" />
        <div className="text-muted-foreground">
          No profile data available. Does this user exist?
        </div>
        <Button variant="outline" onClick={() => window.history.back()}>
          Go Back
        </Button>
      </div>
    );
  }

  return (
    <motion.div
      className="flex flex-col items-center min-h-screen"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      <div className="w-full max-w-md">
        {/* TikTok-style Header */}
        <div className="flex flex-col items-center pb-6 pt-1 relative">
          {/* Settings button - absolutely positioned */}
          {isOwnProfile && (
            <button
              className="absolute top-2 right-2 p-2 pr-4 rounded-full hover:bg-muted/50 z-10"
              onClick={() => setShowUserProfile(true)}
            >
              <EllipsisVertical size={26} />
            </button>
          )}

          {/* Back button for non-own profiles */}
          {!isOwnProfile && (
            <div className="absolute top-2 left-2 z-10">
              <button
                className="p-2 rounded-full hover:bg-muted/50"
                onClick={() => window.history.back()}
              >
                <ChevronLeft size={20} />
              </button>
            </div>
          )}
        </div>

        {/* Instagram-style header: Avatar left, Stats right */}
        <AnimatedSection delay={0.1}>
          <div className="px-4">
            <div className="flex items-center gap-6">
              {/* Left: Avatar with progress ring */}
              <div className="relative flex-shrink-0">
                <ProgressRing
                  size={96}
                  strokeWidth={4}
                  atLeastBronze={accountLevel.atLeastBronze}
                  percentage={accountLevel.percentage}
                  currentLevel={accountLevel.currentLevel}
                  onClick={() => setProgressExplainerOpen(true)}
                >
                  <Avatar className="w-20 h-20">
                    <AvatarImage
                      src={profileData?.picture || ""}
                      alt={profileData?.name || ""}
                    />
                    <AvatarFallback className="text-xl">
                      {(profileData?.name || "U")[0]}
                    </AvatarFallback>
                  </Avatar>
                </ProgressRing>
                {/* Coach verified badge */}
                {profileData?.coachProfile && (
                  <button
                    onClick={() => setShowCoachProfileDrawer(true)}
                    className="absolute -bottom-0.5 -right-0.5 rounded-full p-1 border-2 border-background shadow-md transition-opacity hover:opacity-80"
                    style={{ backgroundColor: themeColors.hex }}
                  >
                    <Check className="w-3 h-3 text-white" strokeWidth={3} />
                  </button>
                )}
              </div>

              {/* Right: Stats grid */}
              <div className="flex-1 grid grid-cols-3 gap-2">
                <Link
                  to={`/friends/$username`}
                  params={{ username: profileData?.username || "" }}
                >
                  <div className="text-center cursor-pointer">
                    <p className="text-lg font-bold text-foreground">
                      {friends?.length || 0}
                    </p>
                    <p className="text-xs text-muted-foreground">Friends</p>
                  </div>
                </Link>

                <div
                  className="text-center cursor-pointer hover:opacity-80 transition-opacity"
                  onClick={() => setProgressExplainerOpen(true)}
                >
                  <p className="text-lg font-bold text-foreground">
                    {accountLevel.totalPoints}
                  </p>
                  <p className="text-xs text-muted-foreground">Points</p>
                </div>

                {accountLevel.currentLevel && (
                  <div
                    className="flex flex-col items-center justify-center cursor-pointer"
                    onClick={() => setProgressExplainerOpen(true)}
                  >
                    {accountLevel.currentLevel.getIcon({
                      size: 24,
                      className: "drop-shadow-sm",
                    })}
                    <span
                      className="text-xs font-semibold"
                      style={{ color: accountLevel.currentLevel?.color }}
                    >
                      {accountLevel.currentLevel?.name}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Name, username and badges row */}
            <div className="my-3 flex items-end justify-between">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  {profileData?.name}
                </h2>
                <p className="text-muted-foreground text-sm">
                  @{profileData?.username}
                </p>
                {/* Ranking badges */}
                {(profilePointsRank || profileStreaksRank) && (
                  <div className="flex gap-3 mt-1">
                    {profileStreaksRank && (
                      <Link
                        to="/rankings"
                        search={{ tab: "streaks" }}
                        className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
                      >
                        {profileStreaksRank <= 3 && (
                          <span>{profileStreaksRank === 1 ? "🥇" : profileStreaksRank === 2 ? "🥈" : "🥉"}</span>
                        )}
                        #{profileStreaksRank} streaks
                      </Link>
                    )}
                    {profilePointsRank && (
                      <Link
                        to="/rankings"
                        search={{ tab: "points" }}
                        className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
                      >
                        {profilePointsRank <= 3 && (
                          <span>{profilePointsRank === 1 ? "🥇" : profilePointsRank === 2 ? "🥈" : "🥉"}</span>
                        )}
                        #{profilePointsRank} points
                      </Link>
                    )}
                  </div>
                )}
              </div>

              {/* Achievement Badges */}
              <div className="flex gap-1.5">
                <BadgeCard
                  count={totalStreaks}
                  width={50}
                  height={62}
                  onClick={() =>
                    setBadgeExplainer({
                      open: true,
                      planIds: planIds,
                      badgeType: "streaks",
                    })
                  }
                >
                  {isProfileDataLoading ? (
                    <Loader2 className="w-full h-full animate-spin mt-3 ml-3" />
                  ) : (
                    <>
                      {totalStreaks == 0 ? (
                        <Flame size={55} className="pb-1 text-red-500 mt-3" />
                      ) : (
                        <FireAnimation
                          height={65}
                          width={65}
                          className="pb-1 w-full h-full"
                        />
                      )}
                    </>
                  )}
                </BadgeCard>
                <BadgeCard
                  count={totalHabits}
                  width={50}
                  height={62}
                  onClick={() =>
                    setBadgeExplainer({
                      open: true,
                      planIds: planIds,
                      badgeType: "habits",
                    })
                  }
                >
                  {isProfileDataLoading ? (
                    <Loader2 className="w-full h-full animate-spin mt-3 ml-3" />
                  ) : (
                    <>
                      {totalHabits == 0 ? (
                        <Sprout size={55} className="pb-1 text-lime-500 mt-3" />
                      ) : (
                        <SeedAnimation
                          height={65}
                          width={65}
                          className="pb-1 w-full h-full"
                        />
                      )}
                    </>
                  )}
                </BadgeCard>
                <BadgeCard
                  count={totalLifestyles}
                  width={50}
                  height={62}
                  onClick={() =>
                    setBadgeExplainer({
                      open: true,
                      planIds: planIds,
                      badgeType: "lifestyles",
                    })
                  }
                >
                  {isProfileDataLoading ? (
                    <Loader2 className="w-full h-full animate-spin mt-3 ml-3" />
                  ) : (
                    <>
                      {totalLifestyles == 0 ? (
                        <Rocket size={55} className="pb-1 text-orange-500 mt-3" />
                      ) : (
                        <RocketAnimation
                          height={65}
                          width={65}
                          className="pb-1 w-full h-full"
                        />
                      )}
                    </>
                  )}
                </BadgeCard>
              </div>
            </div>
          </div>
        </AnimatedSection>

        {/* Coach Card - Runna style */}
        {profileData?.coachProfile && (
          <AnimatedSection delay={0.15}>
            <div className="px-4 mt-4">
              <div
                onClick={() => setShowCoachProfileDrawer(true)}
                className="w-full text-left rounded-2xl overflow-hidden relative group cursor-pointer"
              >
                {/* Background with profile image */}
                <div
                  className="absolute inset-0 bg-cover bg-center"
                  style={{
                    backgroundImage: `url(${profileData?.picture || ""})`,
                  }}
                />
                {/* Dark overlay */}
                <div className="absolute inset-0 bg-black/60" />

                {/* Content */}
                <div className="relative p-4 text-white">
                  {/* Specs Grid - Runna style */}
                  <div className="grid grid-cols-2 gap-x-6 gap-y-3">
                    {(profileData.coachProfile.details as any)?.title && (
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-white/60">
                          Title
                        </p>
                        <p className="text-sm font-semibold">
                          {(profileData.coachProfile.details as any).title}
                        </p>
                      </div>
                    )}
                    {(profileData.coachProfile.details as any)?.focusDescription && (
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-white/60">
                          Focus
                        </p>
                        <p className="text-sm font-semibold">
                          {(profileData.coachProfile.details as any).focusDescription}
                        </p>
                      </div>
                    )}
                    {(profileData.coachProfile.details as any)?.idealPlans?.length > 0 && (
                      <div className="col-span-2">
                        <p className="text-[10px] uppercase tracking-wider text-white/60">
                          Helps with
                        </p>
                        <p className="text-sm font-semibold">
                          {(profileData.coachProfile.details as any).idealPlans
                            .slice(0, 3)
                            .map((p: { emoji: string; title: string }) => `${p.emoji} ${p.title}`)
                            .join(" · ")}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Bio preview */}
                  {(profileData.coachProfile.details as any)?.bio && (
                    <p className="text-xs text-white/70 mt-3 line-clamp-2">
                      {(profileData.coachProfile.details as any).bio}
                    </p>
                  )}

                  {/* Get coached CTA - only show on other profiles */}
                  {!isOwnProfile && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate({
                          to: "/get-coached",
                          search: { coach: profileData.username || "" },
                        });
                      }}
                      className="mt-4 flex items-center justify-center gap-2 w-full py-2.5 bg-white/20 hover:bg-white/30 backdrop-blur-sm rounded-xl text-white text-sm font-medium transition-colors"
                    >
                      Get coached
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </AnimatedSection>
        )}

        <AnimatedSection delay={0.25}>
          <div className="flex flex-col items-start p-3">
            {/* Action buttons */}
            {!isOwnProfile && (
              <div className="flex w-full gap-2.5 px-1">
                {/* Message button - always show for non-own profiles */}
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1 h-10 rounded-2xl"
                  onClick={() => setShowMessagePopover(true)}
                >
                  <MessageCircle className="h-4 w-4 mr-1.5" />
                  Message
                </Button>

                {/* Friend request buttons */}
                {!isFriend && (
                  <>
                    {hasPendingReceivedConnectionRequest ? (
                      <>
                        <Button
                          size="sm"
                          className="flex-1 h-10 rounded-2xl bg-green-600 hover:bg-green-700 text-white"
                          onClick={() =>
                            acceptFriendRequest({
                              id: profileData.id,
                              username: profileData.username || "",
                            })
                          }
                        >
                          <Check className="h-4 w-4 mr-1" />
                          Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 h-10 rounded-2xl"
                          onClick={() =>
                            rejectFriendRequest({
                              id: profileData.id,
                              username: profileData.username || "",
                            })
                          }
                        >
                          <X className="h-4 w-4 mr-1" />
                          Decline
                        </Button>
                      </>
                    ) : (
                      <Button
                        className="flex-1 h-10 rounded-2xl bg-black text-white hover:bg-foreground/90"
                        size="sm"
                        onClick={handleSendConnectionRequest}
                        disabled={hasPendingSentConnectionRequest}
                      >
                        {hasPendingSentConnectionRequest ? (
                          <>
                            <Check size={16} className="mr-1.5" />
                            Request Sent
                          </>
                        ) : (
                          <>
                            <UserPlus size={16} className="mr-1.5" />
                            Add Friend
                          </>
                        )}
                      </Button>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Become a coach banner - only for own profile without coach profile */}
            {isOwnProfile && !profileData?.coachProfile && (
              <div className="w-full mt-3">
                <BecomeCoachBanner username={profileData?.username} />
              </div>
            )}

            {/* Only on your own profile: what you report. Replaces the wrapped card, as on iPhone. */}
            {isOwnProfile && <CheckinsCard />}
          </div>
        </AnimatedSection>

        {/* Content */}
        <AnimatedSection delay={0.3}>
          <div className="px-4">
            {/* Profile Settings Popover */}
            {isOwnProfile && (
              <ProfileSettingsPopover
                open={showUserProfile}
                onClose={() => setShowUserProfile(false)}
                initialActiveView={initialActiveView as ActiveView | null}
                redirectTo={redirectTo}
              />
            )}

            {/* Tabs */}
            <Tabs defaultValue="plans" className="w-full mb-2">
              <TabsList className="grid w-full h-11 grid-cols-2 rounded-full bg-muted/80 p-1 border-b-0">
                <TabsTrigger
                  value="plans"
                  className="rounded-full py-1.5 text-sm font-semibold border-b-0 data-[state=active]:border-transparent data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                >
                  Overview
                </TabsTrigger>
                <TabsTrigger
                  value="history"
                  className="rounded-full py-1.5 text-sm font-semibold border-b-0 data-[state=active]:border-transparent data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                >
                  History
                </TabsTrigger>
              </TabsList>

              <TabsContent value="plans">
                <div className="space-y-3.5 mt-4">
                  {sortedActivePlans.length > 0 && (
                    <div className="space-y-2.5">
                      {sortedActivePlans.map((plan, index) => (
                        <motion.div
                          key={plan.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.25,
                            delay: Math.min(index, 5) * 0.04,
                            ease: "easeOut",
                          }}
                        >
                          <ProfilePlanCard
                            plan={plan as any}
                            activityEntries={activityEntries}
                            isOwnProfile={isOwnProfile}
                            selected={selectedPlan?.id === plan.id}
                            onSelect={() =>
                              setSelectedPlanId((currentId) =>
                                currentId === plan.id ? undefined : plan.id
                              )
                            }
                          />
                        </motion.div>
                      ))}
                    </div>
                  )}
                  {sortedActivePlans.length === 0 && (
                    <div className="space-y-4 py-8 text-center">
                      <p className="text-muted-foreground">
                        {isOwnProfile
                          ? "You haven't created any plans yet."
                          : `${profileData?.name} hasn't got any public plans available.`}
                      </p>
                      {isOwnProfile && !isUserPremium && <CoachUpgradeTeaser />}
                    </div>
                  )}
                  {(unifiedSummary.activities.length > 0 ||
                    sortedActivePlans.length > 0) && (
                    <motion.div
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: Math.min(sortedActivePlans.length, 4) * 0.04 + 0.04,
                        ease: "easeOut",
                      }}
                      className="rounded-[20px] border border-border bg-card p-4 space-y-3"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={selectedPlan?.id ?? "all"}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.18, ease: "easeOut" }}
                          className="space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-semibold text-foreground truncate">
                              {selectedPlan
                                ? `${selectedPlan.emoji || "🎯"} ${selectedPlan.goal}`
                                : "Activity"}
                            </h3>
                            {selectedPlan ? (
                              <div className="flex items-center gap-3 shrink-0">
                                {isOwnProfile && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate({
                                        to: "/plans",
                                        search: { selectedPlan: selectedPlan.id } as any,
                                      })
                                    }
                                    className="text-[13px] font-semibold text-primary hover:opacity-80"
                                  >
                                    Open
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedPlanId(undefined)}
                                  className="text-[13px] font-semibold text-muted-foreground hover:text-foreground"
                                >
                                  All
                                </button>
                              </div>
                            ) : (
                              <span className="text-[13px] text-muted-foreground tabular-nums shrink-0">
                                {unifiedSummary.activeDaysLast4Weeks}{" "}
                                {unifiedSummary.activeDaysLast4Weeks === 1
                                  ? "active day"
                                  : "active days"}{" "}
                                · 4 wks
                              </span>
                            )}
                          </div>
                          <ActivityGridRenderer
                            activities={
                              selectedPlan
                                ? ((selectedPlan.activities ?? []) as any)
                                : unifiedSummary.activities
                            }
                            activityEntries={activityEntries}
                            endDate={endDate}
                            bare
                          />
                        </motion.div>
                      </AnimatePresence>
                    </motion.div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="history">
                {historyItems.length > 0 ? (
                  <div className="space-y-4">
                    {historyItems.map((item, index) => {
                      const staggerProps = {
                        initial: { opacity: 0, y: 14 },
                        animate: { opacity: 1, y: 0 },
                        transition: {
                          duration: 0.28,
                          delay: Math.min(index, 8) * 0.045,
                          ease: "easeOut" as const,
                        },
                      };
                      if (item.type === 'activity') {
                        const entry = item.data;
                        const activity = activities.find(
                          (a) => a.id === entry.activityId
                        );
                        return (
                          <motion.div key={entry.id} {...staggerProps}>
                            <ActivityEntryPhotoCard
                              activity={activity as any}
                              activityEntry={entry as any}
                              user={profileData as any}
                              editable={isOwnProfile}
                              onEditClick={() => {
                                const activityToEdit = activityEntries.find(
                                  (e) => e.id === entry.id
                                );
                                if (activityToEdit) {
                                  setShowActivityToEdit(activityToEdit);
                                } else {
                                  console.error(
                                    `Activity ${showEditActivityEntry} to edit not found in activityEntries: ${activityEntries}`
                                  );
                                  toast.error(
                                    "Activity to edit not found! Please contact support"
                                  );
                                }
                              }}
                              userPlansProgressData={profileData.plans.map(
                                (plan) => plan.progress
                              )}
                              onAvatarClick={() => {
                                navigate({
                                  to: `/profile/$username`,
                                  params: { username: profileData.username || "" },
                                });
                              }}
                              onUsernameClick={() => {
                                navigate({
                                  to: `/profile/$username`,
                                  params: { username: profileData.username || "" },
                                });
                              }}
                              onParticipantClick={(username) => {
                                navigate({
                                  to: `/profile/$username`,
                                  params: { username },
                                });
                              }}
                            />
                          </motion.div>
                        );
                      } else {
                        const post = item.data;
                        return (
                          <motion.div key={post.id} {...staggerProps}>
                            <AchievementPostCard
                              achievementPost={post as any}
                              editable={isOwnProfile}
                              onAvatarClick={() => {
                                // navigate to user profile if needed, but we are already there mostly
                              }}
                              onDeleteClick={() => {
                                deleteAchievementPost({
                                  achievementPostId: post.id,
                                  userUsername: profileData?.username || "",
                                });
                              }}
                            />
                          </motion.div>
                        );
                      }
                    })}
                  </div>
                ) : (
                  <div className="text-center text-muted-foreground py-8">
                    {isOwnProfile
                      ? "You haven't posted any activity or achievement yet."
                      : `${profileData?.name} hasn't posted anything yet.`}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </AnimatedSection>

        {/* Activity Entry Editor */}
        {showEditActivityEntry && isOwnProfile && (
          <ActivityEntryEditor
            open={!!showEditActivityEntry}
            activityEntry={{
              id: showEditActivityEntry.id,
              quantity: showEditActivityEntry.quantity,
              datetime: showEditActivityEntry.datetime,
              activityId: showEditActivityEntry.activityId || "",
              description: showEditActivityEntry.description || undefined,
              privateNotes: (showEditActivityEntry as any).privateNotes || undefined,
              imageUrl: showEditActivityEntry.imageUrl,
              createdAt: showEditActivityEntry.createdAt,
            }}
            onClose={() => setShowActivityToEdit(undefined)}
          />
        )}
      </div>

      {/* Badge Explainer Popover */}
      <BadgeExplainerPopover
        open={badgeExplainer.open}
        onClose={() => setBadgeExplainer((prev) => ({ ...prev, open: false }))}
        planIds={badgeExplainer.planIds}
        badgeType={badgeExplainer.badgeType}
        user={profileData as any}
        userPlansProgressData={
          profileData?.plans?.map((plan) => plan.progress) || []
        }
      />

      <MedalExplainerPopover
        open={progressExplainerOpen}
        onClose={() => setProgressExplainerOpen(false)}
        username={profileData?.username || undefined}
      />

      {/* Send Message Popover */}
      {profileData && (
        <SendMessagePopover
          open={showMessagePopover}
          onClose={() => setShowMessagePopover(false)}
          user={{
            id: profileData.id,
            name: profileData.name,
            username: profileData.username,
            picture: profileData.picture,
          }}
        />
      )}

      {/* Coach Profile Drawer */}
      {profileData?.coachProfile && (
        <CoachProfileViewDrawer
          coachProfile={profileData.coachProfile as any}
          ownerName={profileData.name}
          ownerUsername={profileData.username}
          ownerPicture={profileData.picture}
          isOpen={showCoachProfileDrawer}
          onClose={() => setShowCoachProfileDrawer(false)}
          isOwnProfile={isOwnProfile}
          onEditClick={() => {
            navigate({ to: "/create-coach-profile" });
          }}
        />
      )}

    </motion.div>
  );
}
