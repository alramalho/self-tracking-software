import { useMemo } from "react";
import { Image, Pressable, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { computePlanPace } from "@tsw/prisma/profile-pace";
import { Text } from "@/components/typography/Text";
import { radii } from "@/components/radii";
import { useColors } from "@/components/ui";
import { AchievementGlow } from "../plans/AchievementGlow";
import { isPrivatePause, pauseNote } from "../plans/pause";
import type { ProfilePlanCardProps } from "./types";

export function ProfilePlanCard({
  plan,
  entries,
  own,
  selected,
  onPress,
}: ProfilePlanCardProps) {
  const c = useColors();
  const pace = useMemo(() => computePlanPace(plan, entries), [plan, entries]);

  const lifestyle = Boolean(plan.progress?.lifestyleAchievement?.isAchieved);
  const habit = Boolean(plan.progress?.habitAchievement?.isAchieved);
  const haloColor = lifestyle ? "#f59e0b" : habit ? "#84cc16" : undefined;

  const targetText =
    plan.outlineType === "TIMES_PER_WEEK" && plan.timesPerWeek
      ? `Goal ${plan.timesPerWeek}/wk`
      : null;

  const note = plan.isPaused ? pauseNote(plan) : null;
  const privatePause = plan.isPaused && own && isPrivatePause(plan);
  const pausedTag = privatePause
    ? "Paused · Private"
    : note
      ? `Paused · ${note}`
      : "Paused";

  const statusTag = plan.isPaused
    ? { label: pausedTag, color: "#d97706" }
    : lifestyle
      ? { label: "Lifestyle", color: "#f59e0b" }
      : habit
        ? { label: "Habit", color: "#84cc16" }
        : plan.visibility === "PRIVATE" && own
          ? { label: "Private", color: c.muted }
          : null;

  const metaParts = [targetText, pace.windowLabel].filter(Boolean) as string[];
  const borderColor = selected
    ? c.selectedBorder
    : haloColor
      ? `${haloColor}55`
      : c.border;

  return (
    <Pressable
      testID="profile-plan-card"
      accessibilityRole="button"
      accessibilityLabel={`${plan.goal}, ${pace.valueLabel} ${pace.unitLabel}${targetText ? `, ${targetText}` : ""}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        position: "relative",
        borderRadius: radii.card,
        borderWidth: selected ? 1.5 : 1,
        borderColor,
        backgroundColor: c.card,
        overflow: "hidden",
        opacity: pressed ? 0.85 : 1,
      })}
    >
      {haloColor && <AchievementGlow color={haloColor} radius={radii.card} />}
      {plan.backgroundImageUrl && (
        <View
          pointerEvents="none"
          style={{ position: "absolute", inset: 0, overflow: "hidden" }}
        >
          <Image
            source={{ uri: plan.backgroundImageUrl }}
            style={{
              position: "absolute",
              width: "100%",
              height: "100%",
              opacity: c.dark ? 0.28 : 0.2,
            }}
            resizeMode="cover"
          />
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient
                id={`plan-bg-${plan.id}`}
                x1="0"
                y1="0"
                x2="1"
                y2="0"
              >
                <Stop offset="0" stopColor={c.card} stopOpacity={0.92} />
                <Stop offset="0.55" stopColor={c.card} stopOpacity={0.72} />
                <Stop offset="1" stopColor={c.card} stopOpacity={0.86} />
              </LinearGradient>
            </Defs>
            <Rect
              width="100%"
              height="100%"
              fill={`url(#plan-bg-${plan.id})`}
            />
          </Svg>
        </View>
      )}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 14,
          minHeight: 74,
        }}
      >
        <Text style={{ fontSize: 30, lineHeight: 36 }}>
          {plan.emoji || "🎯"}
        </Text>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text
            numberOfLines={2}
            style={{
              fontSize: 16,
              fontWeight: "600",
              lineHeight: 20,
              color: c.text,
            }}
          >
            {plan.goal}
          </Text>
          <Text
            numberOfLines={1}
            style={{ fontSize: 13, lineHeight: 17, color: c.muted }}
          >
            {metaParts.join(" · ")}
            {statusTag && (
              <>
                {metaParts.length > 0 ? " · " : ""}
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: "600",
                    color: statusTag.color,
                  }}
                >
                  {statusTag.label}
                </Text>
              </>
            )}
          </Text>
        </View>
        <View
          style={{
            alignItems: "flex-end",
            justifyContent: "center",
            paddingLeft: 4,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "baseline",
              gap: pace.unitLabel.startsWith("/") ? 2 : 4,
            }}
          >
            <Text
              style={{
                fontSize: 22,
                fontWeight: "700",
                color: c.text,
                fontVariant: ["tabular-nums"],
              }}
            >
              {pace.valueLabel}
            </Text>
            <Text
              style={{
                fontSize: 12,
                fontWeight: "500",
                color: c.muted,
              }}
            >
              {pace.unitLabel}
            </Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}
