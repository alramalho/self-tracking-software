import { useMemo, useState } from "react";
import { View } from "react-native";
import { buildPlanWeekProjection, pastWeekCountFor } from "@tsw/prisma/plan-week";
import { homeDays, homeProgress } from "@tsw/prisma/home-todo";
import { isReprocessingActive } from "@tsw/prisma/follow-through/coach-inbox";
import { Heading, useColors } from "@/components/ui";
import { CoachReprocessingBanner } from "@/features/coach/CoachReprocessingBanner";
import { useClearUnavailableDay, useFollowThrough } from "@/features/follow-through/api";
import { visibleSessions } from "@/features/follow-through/model";
import { DayDetail, TwoWeeks } from "./Days";
import { HomeProgress } from "./HomeProgress";
import type { HomeTodoProps } from "./types";

/** Top of the homepage: what's on this week and next (with past weeks above). The coach lives on the Coach tab, not here. */
export function HomeTodo({ plans, entries }: HomeTodoProps) {
  const c = useColors();
  const visible = useMemo(() => {
    const now = new Date();
    return plans.filter(
      (plan) => !plan.isPaused && (!plan.finishingDate || new Date(plan.finishingDate) >= now),
    );
  }, [plans]);
  const logs = useMemo(() => entries.filter((entry) => !entry.deletedAt), [entries]);
  const state = useFollowThrough().data?.state;
  const clearUnavailable = useClearUnavailableDay();
  const unavailableDays = state?.unavailableDays;
  const reprocessing = state?.monitoring?.reprocessing;
  const isReprocessing = isReprocessingActive(reprocessing);
  const practice = useMemo(() => visibleSessions({ state, plans: visible }), [state, visible]);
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
  const weeks = useMemo(
    () => homeDays({ projection, plans: visible, entries: logs, practice }),
    [projection, visible, logs, practice],
  );
  const progress = useMemo(
    () => homeProgress({ projection, plans: visible, entries: logs, unavailableDays }),
    [projection, visible, logs, unavailableDays],
  );
  const [selectedKey, setSelectedKey] = useState(projection.todayKey);
  const allDays = weeks.flat();
  const day = allDays.find((d) => d.key === selectedKey) ?? allDays.find((d) => d.isToday) ?? weeks[weeks.length - 1][0];
  return (
    <View testID="home-todo" style={{ gap: 12 }}>
      {!!visible.length && (
        <View style={{ gap: 12, padding: 16, borderRadius: 24, backgroundColor: c.card }}>
          {isReprocessing && <CoachReprocessingBanner reason={reprocessing.reason} />}
          <TwoWeeks
            weeks={weeks}
            selectedKey={day.key}
            onSelect={setSelectedKey}
            todayKey={projection.todayKey}
            header={<Heading>Soon</Heading>}
          />
          <DayDetail
            day={day}
            todayKey={projection.todayKey}
            onClearUnavailable={(blockId) => clearUnavailable.mutate(blockId)}
            clearingBlockId={clearUnavailable.isPending ? clearUnavailable.variables : null}
          />
          <HomeProgress rows={progress} />
        </View>
      )}
    </View>
  );
}
