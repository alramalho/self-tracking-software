import { Check } from "lucide-react-native";
import { Image, Pressable, View } from "react-native";
import { Text } from "@/components/typography/Text";
import { Panel, useColors } from "@/components/ui";
import { coachAvatar } from "@/features/coach/avatar";
import type { CoachMetricsBannerProps } from "./types";

export function CoachMetricsBanner({
  coachPersonality,
  model,
  onCheckin,
  onAskCoach,
}: CoachMetricsBannerProps) {
  const c = useColors();
  const strategist = coachPersonality === "STRATEGIST";

  return (
    <Panel
      testID="metrics-coach-banner"
      style={{ padding: 14, borderRadius: 20, gap: 12 }}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <Image
          source={coachAvatar(strategist)}
          style={{ width: 40, height: 40 }}
          resizeMode="contain"
        />
        <View style={{ flex: 1, gap: 4 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                fontSize: 12,
                fontWeight: "600",
                color: c.accent,
              }}
            >
              {model.badge}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ask coach about metrics"
              onPress={() => onAskCoach(model.askPrompt)}
              hitSlop={8}
            >
              <Text style={{ fontSize: 12, color: c.muted, fontWeight: "500" }}>
                Ask coach ›
              </Text>
            </Pressable>
          </View>
          <Text style={{ fontSize: 14, lineHeight: 20, color: c.text }}>
            {model.message}
          </Text>
        </View>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          paddingTop: 10,
          borderTopWidth: 1,
          borderTopColor: c.border,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {model.days.map((day) => (
            <View key={day.key} style={{ alignItems: "center", gap: 3 }}>
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  borderWidth: 1.5,
                  borderColor: day.logged ? "#22c55e" : c.muted,
                  backgroundColor: day.logged ? "#22c55e" : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {day.logged && <Check size={12} color="white" strokeWidth={2.5} />}
              </View>
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: day.isToday ? "600" : "400",
                  color: day.isToday ? c.text : c.muted,
                }}
              >
                {day.label}
              </Text>
            </View>
          ))}
        </View>

        <Pressable
          testID="metrics-checkin-button"
          accessibilityRole="button"
          accessibilityLabel={
            model.checkedInToday ? "Log another check-in" : "Log Check-in"
          }
          onPress={onCheckin}
          style={({ pressed }) => ({
            minHeight: 38,
            paddingHorizontal: 14,
            borderRadius: 12,
            backgroundColor: model.checkedInToday ? c.soft : c.accent,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.72 : 1,
          })}
        >
          <Text
            style={{
              fontSize: 13,
              fontWeight: "600",
              color: model.checkedInToday ? c.text : "white",
            }}
          >
            {model.checkedInToday ? "Checked in ✓" : "Check in"}
          </Text>
        </Pressable>
      </View>
    </Panel>
  );
}
