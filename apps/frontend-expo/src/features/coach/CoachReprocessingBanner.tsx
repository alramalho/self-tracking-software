import { ActivityIndicator, Image, View } from "react-native";
import { Text } from "@/components/typography/Text";
import { useColors } from "@/components/ui";
import { useCurrentUser } from "@/data/queries";
import { coachIdentity } from "@/features/messages/coach";
import { coachAvatar } from "./avatar";
import type { CoachReprocessingBannerProps } from "./types";

/** Subtle coach-framed status row shown while plans rebalance around newly reported unavailable days. */
export function CoachReprocessingBanner({ reason }: CoachReprocessingBannerProps) {
  const c = useColors();
  const strategist = useCurrentUser().data?.coachPersonality === "STRATEGIST";
  const coach = coachIdentity(useCurrentUser().data?.coachPersonality);
  return (
    <View
      testID="coach-reprocessing-banner"
      accessibilityRole="progressbar"
      accessibilityLabel={`${coach.name} is adjusting your week around ${reason}`}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 16,
        backgroundColor: c.soft,
      }}
    >
      <Image source={coachAvatar(strategist)} style={{ width: 28, height: 28 }} resizeMode="contain" />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text numberOfLines={1} style={{ color: c.text, fontSize: 13, fontWeight: "600" }}>
          {coach.name} is updating your week
        </Text>
        <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
          Adjusting around {reason}
        </Text>
      </View>
      <ActivityIndicator size="small" color={c.accent} />
    </View>
  );
}
