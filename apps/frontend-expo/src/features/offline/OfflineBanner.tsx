import { ActivityIndicator, Pressable, View } from "react-native";
import { CloudOff, RotateCw } from "lucide-react-native";
import { Text } from "@/components/typography/Text";
import { useColors } from "@/components/theme";
import { useConnectivity } from "./connectivity";
import type { OfflineBannerProps } from "./types";

export function OfflineBanner({
  message = "Offline · showing saved data",
}: OfflineBannerProps) {
  const { isOffline, checking, checkNow } = useConnectivity();
  const c = useColors();
  if (!isOffline) return null;
  return (
    <View
      testID="offline-banner"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 14,
        backgroundColor: c.soft,
      }}
    >
      <CloudOff size={16} color={c.muted} strokeWidth={2} />
      <Text style={{ flex: 1, color: c.muted, fontSize: 13, fontWeight: "500" }}>
        {message}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Check connection"
        testID="offline-banner-retry"
        disabled={checking}
        onPress={() => void checkNow()}
        style={({ pressed }) => ({
          padding: 4,
          opacity: pressed ? 0.5 : 1,
        })}
      >
        {checking ? (
          <ActivityIndicator size="small" color={c.accent} />
        ) : (
          <RotateCw size={15} color={c.accent} />
        )}
      </Pressable>
    </View>
  );
}
