import { progressCircles, streakProgress } from "./streak-progress";
import { useEffect, useRef, useState } from "react";
import { Animated, Platform, View, useWindowDimensions } from "react-native";
import { CircleX, Rocket, Sprout, TriangleAlert } from "lucide-react-native";
import { isSameWeek } from "date-fns";
import { useIsFocused } from "expo-router";
import { planWeekStatus } from "@tsw/prisma/follow-through/pace";
import { Reveal, RevealContext } from "@/components/reveal/Reveal";
import { useContext } from "react";
import { useColors } from "@/components/ui";
import { Text } from "@/components/typography/Text";
import { dayKey } from "@/core/dates";
import { useFollowThrough } from "@/features/follow-through/api";
import type { PlanProgressStripProps, SteppedProgressProps } from "./types";
function SteppedProgress({
  value,
  max,
  color,
  icon: Icon,
  iconEmoji,
  iconColor,
  label,
}: SteppedProgressProps) {
  const c = useColors();
  const { height: screenHeight } = useWindowDimensions();
  const focused = useIsFocused();
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [steps, setSteps] = useState(0);
  const opacity = useRef(new Animated.Value(1)).current;
  const view = useRef<View>(null);
  const viewport = useContext(RevealContext);
  const { count, filled, overflow } = progressCircles(value, max);
  useEffect(() => {
    if (!visible) return;
    if (reduced) {
      setSteps(filled);
      return;
    }
    if (steps === filled) return;
    const timer = setTimeout(
      () => setSteps((previous) => (previous < filled ? previous + 1 : filled)),
      300,
    );
    return () => clearTimeout(timer);
  }, [visible, reduced, filled, steps]);
  useEffect(() => {
    if (!focused || reduced || !visible || count === 0 || steps < count) {
      opacity.setValue(1);
      return;
    }
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.5,
          duration: 1000,
          useNativeDriver: Platform.OS !== "web",
          isInteraction: false,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: Platform.OS !== "web",
          isInteraction: false,
        }),
      ]),
    );
    pulse.start();
    return () => {
      pulse.stop();
      opacity.setValue(1);
    };
  }, [focused, reduced, visible, count, steps, opacity]);
  // Pause repeated celebration when scrolled away, while preserving filled steps.
  useEffect(
    () =>
      viewport?.register(() =>
        view.current?.measureInWindow((_x, y, _w, h) => {
          setVisible(h > 0 && y + h > 0 && y < screenHeight);
        }),
      ),
    [viewport, screenHeight],
  );
  return (
    <Reveal
      onReveal={(reduce) => {
        setReduced(reduce);
        setVisible(true);
      }}
    >
      <View
        ref={view}
        collapsable={false}
        style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
      >
        <Animated.View
          accessibilityRole="progressbar"
          aria-valuemin={0}
          aria-valuemax={Math.max(max, value)}
          aria-valuenow={value}
          accessibilityLabel={label}
          accessibilityValue={{ min: 0, max: Math.max(max, value), now: value }}
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            opacity,
          }}
        >
          {Array.from({ length: count }, (_, i) =>
            overflow > 0 && i === count - 1 ? (
              <View key={i} style={{ flex: 1, alignItems: "center" }}>
                <Text
                  style={{
                    color,
                    fontSize: 14,
                    fontWeight: "700",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  +{overflow}
                </Text>
              </View>
            ) : (
              <View
                key={i}
                style={{
                  flex: 1,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: i < steps ? color : c.soft,
                }}
              />
            ),
          )}
        </Animated.View>
        {iconEmoji ? (
          <View style={{ width: 20, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 18, lineHeight: 20 }}>{iconEmoji}</Text>
          </View>
        ) : Icon ? (
          <Icon
            size={19}
            color={iconColor ?? (label === "Weekly progress" ? "#fb923c" : color)}
          />
        ) : null}
      </View>
    </Reveal>
  );
}
export function PlanProgressStrip({ plan, entries }: PlanProgressStripProps) {
  const unavailableDays = useFollowThrough().data?.state.unavailableDays;
  const week = plan.progress?.weeks?.find((w) =>
    isSameWeek(new Date(w.startDate), new Date()),
  );
  if (!plan.progress?.achievement) return null;
  const progress = streakProgress(plan.progress);
  const habitAchieved = progress.stage === "Lifestyle";
  const fallbackMax =
    typeof week?.plannedActivities === "number"
      ? week.plannedActivities
      : (week?.plannedActivities?.length ?? 0);
  const weekEntries =
    entries ??
    (week?.completedActivities ?? []).map((e) => ({
      activityId: e.activityId,
      datetime: e.datetime,
      deletedAt: e.deletedAt,
    }));
  const weekSummary = planWeekStatus({
    plan: {
      id: plan.id,
      outlineType: plan.outlineType,
      timesPerWeek: fallbackMax || plan.timesPerWeek,
      createdAt: plan.createdAt,
      finishingDate: plan.finishingDate,
      isPaused: plan.isPaused,
      pauseHistory: plan.pauseHistory,
      activities: plan.activities,
      sessions: plan.sessions,
    },
    entries: weekEntries,
    unavailableDays,
  });
  const max = weekSummary.target || fallbackMax;
  if (!week && max <= 0) return null;
  const completed = entries
    ? weekSummary.doneDays
    : new Set(
        (week?.completedActivities ?? []).map((e) => dayKey(e.datetime)),
      ).size;
  const weekStatus = weekSummary.status;
  const weekIcon = weekStatus === "off_track" ? CircleX : weekStatus === "at_risk" ? TriangleAlert : undefined;
  const weekIconEmoji = weekStatus === "off_track" || weekStatus === "at_risk" ? undefined : "🔥";
  const weekIconColor =
    weekStatus === "off_track" ? "#ef4444" : weekStatus === "at_risk" ? "#f59e0b" : "#fb923c";
  return (
    <View
      testID="plan-progress-strip"
      style={{ paddingHorizontal: 4, paddingVertical: 4, gap: 10 }}
    >
      <SteppedProgress
        label="Weekly progress"
        value={completed}
        max={max}
        color="#22c55e"
        icon={weekIcon}
        iconEmoji={weekIconEmoji}
        iconColor={weekIconColor}
      />
      <SteppedProgress
        label={habitAchieved ? "Lifestyle progress" : "Habit progress"}
        value={progress.streak}
        max={progress.target}
        color={habitAchieved ? "#fbbf24" : "#a3e635"}
        icon={habitAchieved ? Rocket : Sprout}
      />
    </View>
  );
}
