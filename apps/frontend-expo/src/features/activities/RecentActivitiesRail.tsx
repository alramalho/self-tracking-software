import { Plus } from "lucide-react-native";
import { useMemo } from "react";
import { Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { Text } from "@/components/typography/Text";
import { radii } from "@/components/radii";
import { useColors } from "@/components/ui";
import {
  formatWeeklyPace,
  lastLoggedLabel,
  sortActivitiesByRecency,
  weeklyPace,
} from "./recency";
import type { RecentActivitiesRailProps } from "./types";

const MAX_RECENT_CARDS = 10;

export function RecentActivitiesRail({
  activities,
  entries,
  onSelect,
  onEdit,
  onCreate,
  onSeeAll,
}: RecentActivitiesRailProps) {
  const c = useColors();
  const { width } = useWindowDimensions();
  // Size cards so ~2.5 cards fit across the viewport, making horizontal
  // scrolling obvious via a natural half-peeking card on the right edge.
  const cardWidth = Math.max(
    120,
    Math.min(156, Math.round((Math.min(width, 672) - 32) / 2.65)),
  );
  const recent = useMemo(
    () => sortActivitiesByRecency(activities, entries).slice(0, MAX_RECENT_CARDS),
    [activities, entries],
  );

  return (
    <View testID="recent-activities-rail" style={{ gap: 10 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 2,
        }}
      >
        <Text style={{ color: c.muted, fontSize: 13, fontWeight: "600" }}>
          Quick log
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="See all activities"
          onPress={onSeeAll}
          hitSlop={8}
          style={({ pressed }) => ({
            minHeight: 28,
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text style={{ color: c.muted, fontSize: 13, fontWeight: "500" }}>
            See all ›
          </Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -16 }}
        contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
      >
        {recent.map((activity) => {
          const pace = formatWeeklyPace(
            weeklyPace(entries, [activity.id]),
            true,
          );
          const recency = lastLoggedLabel(entries, activity.id);
          return (
            <Pressable
              key={activity.id}
              testID="recent-activity-card"
              accessibilityRole="button"
              accessibilityLabel={`Log ${activity.title}`}
              onPress={() => onSelect(activity)}
              onLongPress={() => onEdit(activity)}
              style={({ pressed }) => ({
                width: cardWidth,
                padding: 12,
                borderRadius: radii.card,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.card,
                gap: 6,
                opacity: pressed ? 0.72 : 1,
              })}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 6,
                }}
              >
                <Text style={{ fontSize: 24 }}>{activity.emoji}</Text>
                {pace && (
                  <Text
                    style={{
                      color: c.muted,
                      fontSize: 11,
                      fontWeight: "600",
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {pace}
                  </Text>
                )}
              </View>
              <View style={{ gap: 1 }}>
                <Text
                  numberOfLines={1}
                  style={{ color: c.text, fontSize: 14, fontWeight: "600" }}
                >
                  {activity.title}
                </Text>
                <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
                  {recency}
                </Text>
              </View>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add new activity"
          onPress={onCreate}
          style={({ pressed }) => ({
            width: Math.round(cardWidth * 0.78),
            padding: 12,
            borderRadius: radii.card,
            borderWidth: 1.5,
            borderStyle: "dashed",
            borderColor: c.border,
            backgroundColor: "transparent",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            opacity: pressed ? 0.72 : 1,
          })}
        >
          <Plus size={20} color={c.muted} strokeWidth={1.8} />
          <Text style={{ color: c.muted, fontSize: 12, fontWeight: "600" }}>
            New
          </Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
