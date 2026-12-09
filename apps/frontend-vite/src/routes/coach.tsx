import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { formatDistanceToNowStrict } from "date-fns";
import { ChevronRight, CircleX, Clock, Loader2, TriangleAlert } from "lucide-react";
import { CoachFireRow } from "@/components/coach/CoachFireRow";
import { CoachItemDrawer } from "@/components/coach/CoachItemDrawer";
import { CoachReprocessingBanner } from "@/components/coach/CoachReprocessingBanner";
import { CoachSettings } from "@/components/coach/CoachSettings";
import { useCoachInbox } from "@/components/coach/useCoachInbox";
import { useCoachingSwitches, useFollowThrough } from "@/components/coach/useCoaching";
import { coachFace } from "@/components/coach/face";
import { isReprocessingActive, upcomingTitle } from "@tsw/prisma/follow-through/coach-inbox";
import { planWeekStatus } from "@tsw/prisma/follow-through/pace";
import type { CoachItem, CoachRowProps, SectionLabelProps, UpcomingRowProps } from "@/components/coach/types";
import { MetricsLogPopover } from "@/components/MetricsLogPopover";
import { Switch } from "@/components/ui/switch";
import { useActivities } from "@/contexts/activities/useActivities";
import { usePlans } from "@/contexts/plans";
import { useCurrentUser } from "@/contexts/users";
import { getCoachPersonalityConfig } from "@/lib/coachPersonality";
import { useThemeColors } from "@/hooks/useThemeColors";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/coach")({
  component: CoachPage,
});

function CoachRow({ item, onClick }: CoachRowProps) {
  const theme = useThemeColors();
  return (
    <button
      type="button"
      data-testid={`coach-item-${item.id}`}
      onClick={onClick}
      className="flex min-h-16 w-full items-center gap-3 border-t border-border py-2.5 text-left transition-opacity hover:opacity-70"
    >
      {item.kind === "at_risk_batch" ? (
        <span className="flex w-9 shrink-0 items-center justify-center">
          <TriangleAlert className="h-[22px] w-[22px] text-amber-500" />
        </span>
      ) : item.kind === "checkin_batch" ? (
        <span className="flex w-9 shrink-0 items-center justify-center">
          {item.hasOffTrack ? (
            <CircleX className="h-[22px] w-[22px] text-red-500" />
          ) : (
            <Clock className="h-[22px] w-[22px] text-amber-500" />
          )}
        </span>
      ) : (
        <span className="w-9 shrink-0 text-center text-[22px]">{item.emoji}</span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{item.title}</span>
        <span className="block truncate text-[13px] text-muted-foreground">
          {/* Alerts and today's check-in are states, not messages: no time. */}
          {item.kind === "alert" || item.kind === "checkin_batch" || item.kind === "at_risk_batch" || item.kind === "checkin"
            ? item.label
            : `${item.label} · ${formatDistanceToNowStrict(new Date(item.at), { addSuffix: true })}`}
        </span>
      </span>
      <span className={cn("h-2 w-2 shrink-0 rounded-full", theme.bg)} aria-hidden />
    </button>
  );
}

/** A push the coach booked: when, and for which plan. Opens the plan. */
function UpcomingRow({ checkIn, onClick }: UpcomingRowProps) {
  const when = upcomingTitle(checkIn);
  return (
    <button
      type="button"
      data-testid={`coach-upcoming-${checkIn.plan.id}`}
      onClick={onClick}
      className="flex min-h-16 w-full items-center gap-3 border-border py-2.5 text-left transition-opacity hover:opacity-70 [&:not(:first-child)]:border-t"
    >
      <span className="w-9 shrink-0 text-center text-[22px]">{checkIn.plan.emoji ?? "⏰"}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{when}</span>
        <span className="block truncate text-[13px] text-muted-foreground">{checkIn.plan.goal}</span>
      </span>
      <ChevronRight className="h-[18px] w-[18px] text-muted-foreground" />
    </button>
  );
}

const SectionLabel = ({ children }: SectionLabelProps) => (
  <p className="px-1 text-[13px] font-semibold text-muted-foreground">{children}</p>
);

// Who keeps you on track: the coach, one switch for everything, what the coach is waiting on you
// for, and one switch per plan. Same screen as the iPhone app's Coach tab.
function CoachPage() {
  const navigate = useNavigate();
  const { currentUser } = useCurrentUser();
  const { plans } = usePlans();
  const { activityEntries } = useActivities();
  const followThrough = useFollowThrough();
  const inbox = useCoachInbox();
  const coaching = useCoachingSwitches();
  const coach = getCoachPersonalityConfig(currentUser?.coachPersonality);
  const face = coachFace(currentUser?.coachPersonality);
  const [open, setOpen] = useState<CoachItem>();
  const [checkIn, setCheckIn] = useState(false);
  const [settings, setSettings] = useState(false);
  const unavailableDays = followThrough.data?.state.unavailableDays;
  const reprocessing = followThrough.data?.state.monitoring?.reprocessing;
  const isReprocessing = isReprocessingActive(reprocessing);
  const active = (plans ?? []).filter(
    (p) => !p.archivedAt && !p.deletedAt && (!p.finishingDate || new Date(p.finishingDate) >= new Date()),
  );
  const runningPlans = active.filter((p) => !p.isPaused);
  const statuses = runningPlans.map((p) =>
    planWeekStatus({ plan: p, entries: activityEntries ?? [], unavailableDays }).status,
  );
  const hasWarnings =
    inbox.items.some((i) => i.kind === "alert" || i.kind === "checkin_batch" || i.kind === "at_risk_batch" || i.kind === "inactivity") ||
    statuses.some((s) => s === "at_risk" || s === "off_track");
  const showFireRow = !inbox.loading && runningPlans.length > 0 && !hasWarnings;
  const allCompleted = showFireRow && statuses.every((s) => s === "completed");
  const bestStreak = Math.max(0, ...runningPlans.map((p) => p.progress?.achievement?.streak ?? 0));
  return (
    <div className="container mx-auto flex max-w-2xl flex-col gap-4 p-4 pb-28" data-testid="coach-screen">
      <h1 className="pt-2 text-3xl font-bold">Coach</h1>

      <div className="flex flex-col gap-3.5 rounded-[18px] border border-border bg-card p-4">
        <button
          type="button"
          data-testid="coach-settings"
          aria-label={`${coach.name} coach settings`}
          onClick={() => setSettings(true)}
          className="flex w-full items-center gap-3 text-left transition-opacity hover:opacity-70"
        >
          <img src={face} alt="" className="h-12 w-12" />
          <span className="flex-1">
            <span className="block font-semibold">{coach.name}</span>
            <span className="block text-[13px] text-muted-foreground">{coach.title}</span>
          </span>
          <ChevronRight className="h-[18px] w-[18px] text-muted-foreground" />
        </button>
        <div className="flex items-center gap-3 border-t border-border pt-3.5">
          <div className="flex-1">
            <p className="text-[15px] font-semibold">Coaching</p>
            <p className="text-[13px] text-muted-foreground">
              {coaching.canCoach || !coaching.ready
                ? "Check-ins when a plan needs you"
                : "Coaching comes with Plus"}
            </p>
          </div>
          <Switch
            data-testid="coach-master-switch"
            aria-label="Coaching for all plans"
            checked={coaching.canCoach && coaching.master}
            disabled={!coaching.ready || !coaching.canCoach || coaching.busy}
            onCheckedChange={coaching.setMaster}
          />
        </div>
      </div>

      {isReprocessing && <CoachReprocessingBanner reason={reprocessing.reason} />}
      <SectionLabel>Recent</SectionLabel>
      <div className="rounded-[18px] border border-border bg-card px-4 py-1">
        <button
          type="button"
          data-testid="coach-messages"
          onClick={() => navigate({ to: "/message-ai" })}
          className="flex min-h-16 w-full items-center gap-3 text-left transition-opacity hover:opacity-70"
        >
          <img src={face} alt="" className="h-9 w-9" />
          <span className="flex-1">
            <span className="block text-[15px] font-semibold">Messages</span>
            <span className="block text-[13px] text-muted-foreground">Your conversation with {coach.name}</span>
          </span>
          <ChevronRight className="h-[18px] w-[18px] text-muted-foreground" />
        </button>
        {inbox.loading && <Loader2 className="mx-auto my-3 h-5 w-5 animate-spin text-muted-foreground" />}
        {showFireRow && (
          <CoachFireRow planCount={runningPlans.length} allCompleted={allCompleted} bestStreak={bestStreak} />
        )}
        {inbox.items.map((item) => (
          <CoachRow key={item.id} item={item} onClick={() => setOpen(item)} />
        ))}
      </div>

      {inbox.upcoming.length > 0 && (
        <>
          <SectionLabel>Coming up</SectionLabel>
          <div className="rounded-[18px] border border-border bg-card px-4 py-1">
            {inbox.upcoming.map((checkIn) => (
              <UpcomingRow
                key={`${checkIn.plan.id}-${checkIn.at}`}
                checkIn={checkIn}
                onClick={() => navigate({ to: "/plans", search: { selectedPlan: checkIn.plan.id } })}
              />
            ))}
          </div>
        </>
      )}

      {active.length > 0 && <SectionLabel>Your plans</SectionLabel>}
      {!coaching.master && coaching.canCoach && (
        <p className="px-1 text-[13px] text-muted-foreground">
          Coaching is off for every plan. Each plan keeps its own setting for when you turn it back on.
        </p>
      )}
      {active.map((plan) => {
        const on = coaching.planOn(plan.id);
        return (
          <div
            key={plan.id}
            data-testid={`coach-plan-${plan.id}`}
            className={cn(
              "flex items-center gap-3 rounded-[18px] border border-border bg-card p-4",
              !coaching.master && "opacity-50",
            )}
          >
            <span className="text-[28px]">{plan.emoji}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold">{plan.goal}</p>
              <p className="text-[13px] text-muted-foreground">
                {!coaching.master ? "Off for all plans" : on ? "Coached" : "Just tracking"}
              </p>
            </div>
            <Switch
              data-testid={`coach-plan-switch-${plan.id}`}
              aria-label={`Coaching for ${plan.goal}`}
              checked={coaching.master && on}
              disabled={!coaching.canChangePlan}
              onCheckedChange={(next) => coaching.setPlan(plan, next)}
            />
          </div>
        );
      })}
      <CoachItemDrawer item={open} onClose={() => setOpen(undefined)} onCheckIn={() => setCheckIn(true)} />
      <MetricsLogPopover open={checkIn} onClose={() => setCheckIn(false)} />
      <CoachSettings open={settings} onClose={() => setSettings(false)} />
    </div>
  );
}
