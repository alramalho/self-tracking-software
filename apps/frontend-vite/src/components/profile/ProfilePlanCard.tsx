import { useMemo } from "react";
import { computePlanPace } from "@tsw/prisma/profile-pace";
import { ShineBorder } from "@/components/ui/shine-border";
import { cn } from "@/lib/utils";
import { type ActivityEntry } from "@tsw/prisma";
import { type CompletePlan } from "@/contexts/plans";

interface ProfilePlanCardProps {
  plan: CompletePlan & {
    progress?: {
      habitAchievement?: { isAchieved: boolean } | null;
      lifestyleAchievement?: { isAchieved: boolean } | null;
    } | null;
  };
  activityEntries: ActivityEntry[];
  isOwnProfile: boolean;
  selected?: boolean;
  onSelect?: () => void;
}

export function ProfilePlanCard({
  plan,
  activityEntries,
  isOwnProfile,
  selected = false,
  onSelect,
}: ProfilePlanCardProps) {
  const pace = useMemo(
    () =>
      computePlanPace(
        {
          id: plan.id,
          createdAt: plan.createdAt,
          outlineType: plan.outlineType,
          timesPerWeek: plan.timesPerWeek,
          activities: plan.activities,
          pauseHistory: (plan as any).pauseHistory,
        },
        activityEntries
      ),
    [plan, activityEntries]
  );

  const habitAchieved = plan.progress?.habitAchievement?.isAchieved ?? false;
  const lifestyleAchieved =
    plan.progress?.lifestyleAchievement?.isAchieved ?? false;

  const shineColor = lifestyleAchieved
    ? "#f59e0b"
    : habitAchieved
      ? "#84cc16"
      : null;

  const bgClass = lifestyleAchieved
    ? "bg-gradient-to-br from-card via-card to-amber-50/70 dark:to-amber-900/30"
    : habitAchieved
      ? "bg-gradient-to-br from-card via-card to-lime-50/70 dark:to-lime-900/30"
      : "bg-card";

  const targetText =
    plan.outlineType === "TIMES_PER_WEEK" && plan.timesPerWeek
      ? `Goal ${plan.timesPerWeek}/wk`
      : null;

  const statusTag = (plan as any).isPaused
    ? { label: "Paused", className: "text-amber-600 dark:text-amber-400" }
    : lifestyleAchieved
      ? { label: "Lifestyle", className: "text-amber-500" }
      : habitAchieved
        ? { label: "Habit", className: "text-lime-500" }
        : plan.visibility === "PRIVATE" && isOwnProfile
          ? { label: "Private", className: "text-muted-foreground" }
          : null;

  const metaParts = [targetText, pace.windowLabel].filter(Boolean) as string[];

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "relative w-full text-left rounded-[20px] transition-opacity hover:opacity-90",
        bgClass
      )}
    >
      {shineColor && (
        <div className="absolute inset-0 z-20 pointer-events-none">
          <ShineBorder
            shineColor={shineColor}
            borderWidth={2}
            duration={10}
            className="rounded-[20px]"
          />
        </div>
      )}

      <div
        className={cn(
          "relative rounded-[20px] border overflow-hidden",
          selected
            ? "border-primary ring-1 ring-primary/40"
            : shineColor
              ? "border-transparent"
              : "border-border"
        )}
      >
        {plan.backgroundImageUrl && (
          <div className="absolute inset-0 pointer-events-none">
            <img
              src={plan.backgroundImageUrl}
              alt=""
              className="w-full h-full object-cover opacity-20 dark:opacity-25"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-card/95 via-card/75 to-card/90" />
          </div>
        )}

        <div className="relative z-10 flex items-center gap-3 px-4 py-3.5 min-h-[74px]">
          <span className="text-[30px] leading-none shrink-0">
            {plan.emoji || "🎯"}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-base font-semibold leading-snug text-foreground line-clamp-2">
              {plan.goal}
            </p>
            <p className="text-[13px] text-muted-foreground truncate mt-0.5">
              {metaParts.join(" · ")}
              {statusTag && (
                <>
                  {metaParts.length > 0 ? " · " : ""}
                  <span className={cn("font-semibold", statusTag.className)}>
                    {statusTag.label}
                  </span>
                </>
              )}
            </p>
          </div>
          <div className="shrink-0 text-right pl-1">
            <span className="text-[22px] font-bold tabular-nums text-foreground">
              {pace.valueLabel}
            </span>
            <span
              className={cn(
                "text-xs font-medium text-muted-foreground",
                pace.unitLabel.startsWith("/") ? "ml-0.5" : "ml-1"
              )}
            >
              {pace.unitLabel}
            </span>
          </div>
        </div>
      </div>
    </button>
  );
}
