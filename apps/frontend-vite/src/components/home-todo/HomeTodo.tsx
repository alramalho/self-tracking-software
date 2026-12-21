import { useMemo, useState } from "react";
import { buildPlanWeekProjection, pastWeekCountFor } from "@tsw/prisma/plan-week";
import { homeDays, homeProgress } from "@tsw/prisma/home-todo";
import { isReprocessingActive } from "@tsw/prisma/follow-through/coach-inbox";
import { CoachReprocessingBanner } from "@/components/coach/CoachReprocessingBanner";
import { useClearUnavailableDay, useFollowThrough } from "@/components/coach/useCoaching";
import { useActivities } from "@/contexts/activities/useActivities";
import { usePlans } from "@/contexts/plans";
import { DayDetail, TwoWeeks } from "./Days";
import { HomeProgress } from "./HomeProgress";

/** Top of the homepage: the coach's note when it matters, then what's on this week and next (with past weeks above). Same as the iPhone app. */
export const HomeTodo = () => {
  const { plans } = usePlans();
  const { activityEntries } = useActivities();
  const followThrough = useFollowThrough();
  const clearUnavailable = useClearUnavailableDay();
  const unavailableDays = followThrough.data?.state.unavailableDays;
  const reprocessing = followThrough.data?.state.monitoring?.reprocessing;
  const isReprocessing = isReprocessingActive(reprocessing);
  const visible = useMemo(() => {
    const now = new Date();
    return (plans ?? []).filter(
      (plan) =>
        !plan.deletedAt &&
        !plan.archivedAt &&
        !plan.isPaused &&
        (!plan.finishingDate || new Date(plan.finishingDate) >= now),
    );
  }, [plans]);
  const logs = useMemo(() => (activityEntries ?? []).filter((entry) => !entry.deletedAt), [activityEntries]);
  const pastWeekCount = useMemo(
    () => pastWeekCountFor({ plans: visible, entries: logs, now: new Date() }),
    [visible, logs],
  );
  const projection = useMemo(
    () =>
      buildPlanWeekProjection({
        plans: visible,
        entries: logs,
        now: new Date(),
        weekCount: 2,
        pastWeekCount,
        unavailableDays,
      }),
    [visible, logs, pastWeekCount, unavailableDays],
  );
  const weeks = useMemo(() => homeDays({ projection, plans: visible, entries: logs }), [projection, visible, logs]);
  const progress = useMemo(
    () => homeProgress({ projection, plans: visible, entries: logs, unavailableDays }),
    [projection, visible, logs, unavailableDays],
  );
  const [selectedKey, setSelectedKey] = useState(projection.todayKey);
  const allDays = weeks.flat();
  const day = allDays.find((d) => d.key === selectedKey) ?? allDays.find((d) => d.isToday) ?? weeks[weeks.length - 1][0];
  return (
    <div data-testid="home-todo" className="flex flex-col gap-3">
      {visible.length > 0 && (
        <section className="flex flex-col gap-3 rounded-3xl bg-card p-4">
          {isReprocessing && <CoachReprocessingBanner reason={reprocessing.reason} />}
          <TwoWeeks
            weeks={weeks}
            selectedKey={day.key}
            onSelect={setSelectedKey}
            todayKey={projection.todayKey}
            header={<h2 className="text-[19px] font-bold">Soon</h2>}
          />
          <DayDetail
            day={day}
            todayKey={projection.todayKey}
            onClearUnavailable={(blockId) => clearUnavailable.mutate(blockId)}
            clearingBlockId={clearUnavailable.isPending ? clearUnavailable.variables : null}
          />
          <HomeProgress rows={progress} />
        </section>
      )}
    </div>
  );
};
