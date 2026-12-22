import { Image, View } from "react-native";
import { Text } from "@/components/typography/Text";
import { Button, useColors } from "@/components/ui";
import { coachAvatar } from "@/features/coach/avatar";
import type { CoachMetricsBannerProps } from "./types";

export function CoachMetricsBanner({
  coachPersonality,
  model,
  onCheckin,
}: CoachMetricsBannerProps) {
  const c = useColors();
  const strategist = coachPersonality === "STRATEGIST";

  return (
    <View
      testID="metrics-coach-banner"
      style={{
        padding: 18,
        borderRadius: 20,
        gap: 14,
        backgroundColor: c.dark ? "#18181b" : "#ffffff",
        borderWidth: 1,
        borderColor: c.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)",
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: c.dark ? 0.5 : 0.08,
        shadowRadius: 20,
        elevation: 6,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            flex: 1,
            minWidth: 0,
          }}
        >
          <Image
            source={coachAvatar(strategist)}
            style={{ width: 30, height: 30 }}
            resizeMode="contain"
          />
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              fontSize: 16,
              fontWeight: "700",
              color: c.text,
            }}
          >
            {model.badge}
          </Text>
        </View>

        <View
          accessibilityLabel={`${model.days.filter((d) => d.logged).length} of 7 days checked in`}
          style={{ flexDirection: "row", alignItems: "center", gap: 5 }}
        >
          {model.days.map((day) => (
            <View
              key={day.key}
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: day.logged
                  ? "#22c55e"
                  : day.isToday
                    ? "transparent"
                    : c.border,
                borderWidth: !day.logged && day.isToday ? 1.5 : 0,
                borderColor: c.accent,
              }}
            />
          ))}
        </View>
      </View>

      <Text style={{ fontSize: 14, lineHeight: 20, color: c.muted }}>
        {model.message}
      </Text>

      <Button
        testID="metrics-checkin-button"
        secondary={model.checkedInToday}
        onPress={onCheckin}
      >
        {model.checkedInToday ? "Update today's check-in" : "Check in"}
      </Button>
    </View>
  );
}
