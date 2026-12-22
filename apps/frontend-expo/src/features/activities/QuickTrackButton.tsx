import { Plus } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/components/ui";
import type { QuickTrackButtonProps } from "./types";

// Inside native tabs the bottom inset covers the tab bar, but the iOS glass tab bar also takes the
// touches of a ~40pt strip above it, so the FAB floats clear of that.
const GAP = 48;

/**
 * Principal floating `+` button on tracking screens: opens manual recording
 * with Voice note and Daily check-in as top-level options.
 */
export function QuickTrackButton({ pending, onPress }: QuickTrackButtonProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", right: 20, bottom: insets.bottom + GAP }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={pending ? "Track or review voice note" : "Track"}
        testID="quick-track-fab"
        onPress={onPress}
        style={({ pressed }) => ({
          width: 64,
          height: 64,
          borderRadius: 32,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: c.accent,
          shadowColor: "#000",
          shadowOpacity: 0.25,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 6,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        })}
      >
        <Plus size={30} color="white" strokeWidth={2.5} />
        {pending && (
          <View
            testID="quick-track-pending-dot"
            style={{
              position: "absolute",
              top: 4,
              right: 4,
              width: 14,
              height: 14,
              borderRadius: 7,
              backgroundColor: "#ef4444",
              borderWidth: 2,
              borderColor: c.bg,
            }}
          />
        )}
      </Pressable>
    </View>
  );
}
