import { useState } from "react";
import { format, isSameWeek } from "date-fns";
import { ChevronRight, CircleX, Medal, Rocket, Settings2, Sprout, TriangleAlert } from "lucide-react";
import { planWeekStatus } from "@tsw/prisma/follow-through/pace";
import { alertItem, planAlert, planBannerCopy } from "@tsw/prisma/follow-through/coach-inbox";
import { useActivities } from "@/contexts/activities/useActivities";
import { useCurrentUser } from "@/contexts/users";
import { coachFace } from "./coach/face";
import { CoachItemDrawer } from "./coach/CoachItemDrawer";
import { useFollowThrough } from "./coach/useCoaching";
import type { CoachItem } from "./coach/types";
import PlanActivityEntriesRenderer from "./PlanActivityEntriesRenderer";
import { CirclePlanSection } from "./circles/CirclePlanSection";
import { SteppedBarProgress } from "./SteppedBarProgress";
import { PlanDrawer } from "./plans/PlanDrawer";
import { PlanWeeks } from "./plans/weeks/PlanWeeks";
import type { PlanProgressStripProps, PlanRendererv2Props } from "./plans/types";

/** This week's days, then habit or lifestyle steps. */
const PlanProgressStrip = ({ plan }: PlanProgressStripProps) => {
  const { activityEntries } = useActivities();
  const followThrough = useFollowThrough();
  const currentWeek = plan.progress?.weeks?.find((week) => isSameWeek(new Date(week.startDate), new Date()));
  if (!plan.progress?.achievement) return null;
  const fallbackPlanned =
    typeof currentWeek?.plannedActivities === "number"
      ? currentWeek.plannedActivities
      : (currentWeek?.plannedActivities?.length ?? 0);
  const weekSummary = planWeekStatus({
    plan: {
      id: plan.id,
      outlineType: plan.outlineType,
      timesPerWeek: fallbackPlanned || plan.timesPerWeek,
      createdAt: plan.createdAt,
      finishingDate: plan.finishingDate,
      isPaused: plan.isPaused,
      pauseHistory: (plan as { pauseHistory?: unknown }).pauseHistory,
      activities: plan.activities,
      sessions: plan.sessions,
    },
    entries: activityEntries ?? [],
    unavailableDays: followThrough.data?.state.unavailableDays,
  });
  const totalPlanned = weekSummary.target || fallbackPlanned;
  if (!currentWeek && totalPlanned <= 0) return null;
  const totalCompleted = activityEntries
    ? weekSummary.doneDays
    : new Set(
        (currentWeek?.completedActivities || []).map((entry: { datetime?: Date | string; date?: Date | string }) =>
          format(new Date(entry.datetime ?? entry.date ?? 0), "yyyy-MM-dd"),
        ),
      ).size;
  const weekStatus = weekSummary.status;
  const weekGoalIcon =
    weekStatus === "off_track" ? (
      <CircleX size={19} className="text-red-500" />
    ) : weekStatus === "at_risk" ? (
      <TriangleAlert size={19} className="text-amber-500" />
    ) : (
      <span className="inline-flex w-5 items-center justify-center text-[18px] leading-none">🔥</span>
    );
  const streak = plan.progress.achievement.streak ?? 0;
  const habitAchieved = plan.progress.habitAchievement?.isAchieved || streak >= 4;
  return (
    <div className="flex flex-col gap-2.5 px-1 py-1">
      <SteppedBarProgress
        value={totalCompleted}
        maxValue={totalPlanned}
        goal={weekGoalIcon}
        className="w-full"
        emptyColor="bg-muted/60"
      />
      {!habitAchieved ? (
        <SteppedBarProgress
          value={plan.progress.habitAchievement?.progressValue ?? Math.min(4, streak)}
          maxValue={plan.progress.habitAchievement?.maxValue ?? 4}
          goal={<Sprout size={19} className="text-lime-500" />}
          className="w-full"
          color="bg-lime-400"
          emptyColor="bg-muted/60"
        />
      ) : (
        <SteppedBarProgress
          value={plan.progress.lifestyleAchievement?.progressValue ?? Math.min(9, streak)}
          maxValue={plan.progress.lifestyleAchievement?.maxValue ?? 9}
          goal={<Rocket size={19} className="text-amber-400" />}
          className="w-full"
          color="bg-amber-400"
          emptyColor="bg-muted/60"
        />
      )}
    </div>
  );
};

// The plan page reads top to bottom, as on iPhone: header, progress stepper, this week and next,
// history, circle. Everything else lives in the plan's settings drawer or the Coach tab.
/** "paused until Mon, Nov 30" for a pause the coach set, else "paused" (same as the iPhone app). */
const pausedLabel = (history?: { until?: string }[] | null) => {
  const until = history?.at(-1)?.until;
  return until ? `paused until ${format(new Date(`${until}T12:00:00`), "EEE, MMM d")}` : "paused";
};

export function PlanRendererv2({ selectedPlan }: PlanRendererv2Props) {
  const { activities, activityEntries } = useActivities();
  const { currentUser } = useCurrentUser();
  const followThrough = useFollowThrough();
  const [settings, setSettings] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const plan = selectedPlan;
  const face = coachFace(currentUser?.coachPersonality);
  const bannerAlert = planAlert({ plan, entries: activityEntries ?? [], state: followThrough.data?.state });
  const bannerCopy = bannerAlert ? planBannerCopy(bannerAlert) : null;
  const lifestyle = plan.progress?.lifestyleAchievement?.isAchieved;
  const habit = plan.progress?.habitAchievement?.isAchieved;
  const cadence = [
    plan.outlineType === "TIMES_PER_WEEK" ? `${plan.timesPerWeek} times per week` : "Custom plan",
    plan.finishingDate ? `until ${format(new Date(plan.finishingDate), "MMM d, yyyy")}` : null,
    plan.isPaused ? pausedLabel((plan as { pauseHistory?: { until?: string }[] | null }).pauseHistory) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex flex-col gap-5" data-testid="plan-detail">
      {plan.backgroundImageUrl && (
        <div className="relative h-44 w-full overflow-hidden rounded-2xl">
          <img src={plan.backgroundImageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-transparent via-background/40 to-background" />
        </div>
      )}

      <div className="flex items-start gap-3">
        <span className="text-4xl leading-none sm:text-[42px]">{plan.emoji}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-xl font-semibold leading-tight sm:text-[22px]">{plan.goal}</h2>
          {(lifestyle || habit || plan.visibility === "PRIVATE" || plan.visibility === "LOGS_ONLY") && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(lifestyle || habit) && (
                <span
                  className={
                    lifestyle
                      ? "inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[13px] font-semibold text-amber-500"
                      : "inline-flex items-center gap-1 rounded-full bg-lime-500/15 px-2.5 py-0.5 text-[13px] font-semibold text-lime-500"
                  }
                >
                  {lifestyle ? <Medal size={16} /> : <Sprout size={16} />}
                  {lifestyle ? "Lifestyle" : "Habit"}
                </span>
              )}
              {(plan.visibility === "PRIVATE" || plan.visibility === "LOGS_ONLY") && <span className="text-sm text-muted-foreground">{plan.visibility === "PRIVATE" ? "Hidden" : "Plan hidden"}</span>}
            </div>
          )}
          <p className="text-sm text-muted-foreground">{cadence}</p>
        </div>
        <button
          type="button"
          data-testid="plan-settings-button"
          aria-label="Plan settings"
          onClick={() => setSettings(true)}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-muted"
        >
          <Settings2 className="h-[22px] w-[22px]" strokeWidth={1.8} />
        </button>
      </div>

      {bannerAlert && bannerCopy && (
        <button
          type="button"
          data-testid={`plan-coach-banner-${bannerAlert.status}`}
          onClick={() => setCoachOpen(true)}
          className="flex w-full items-center gap-2.5 rounded-2xl bg-muted/60 px-3.5 py-2.5 text-left transition-opacity hover:opacity-80"
        >
          <img src={face} alt="" className="h-7 w-7 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-foreground">{bannerCopy.title}</span>
            <span className="block truncate text-xs text-muted-foreground">{bannerCopy.subtitle}</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      )}

      <PlanProgressStrip plan={plan} />

      <PlanWeeks plan={plan} entries={activityEntries} />

      <div className="flex flex-col gap-2.5">
        <h3 className="text-lg font-semibold">History</h3>
        <div className="rounded-2xl border border-border p-2">
          <PlanActivityEntriesRenderer plan={plan} activities={activities} activityEntries={activityEntries} />
        </div>
      </div>

      <CirclePlanSection planId={plan.id} />

      <PlanDrawer plan={plan} open={settings} onClose={() => setSettings(false)} />
      {bannerAlert && (
        <CoachItemDrawer
          item={coachOpen ? (alertItem(bannerAlert) as unknown as CoachItem) : undefined}
          onClose={() => setCoachOpen(false)}
          hideOpenPlan
        />
      )}
    </div>
  );
}
