import { useCallback, useEffect, useRef } from "react";
import { Platform, Pressable, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { Text } from "@/components/typography/Text";
import { useColors } from "@/components/ui";
import { dayKey } from "@/core/dates";

const ON_TRACK_SOUND = require("../../../assets/sounds/step-4.wav");
const ALL_DONE_SOUND = require("../../../assets/sounds/week-done.wav");

interface CoachFireRowProps {
  planCount: number;
  allCompleted: boolean;
  bestStreak: number;
}

function playAudio(player: AudioPlayer | undefined) {
  try {
    if (!player) return;
    player.seekTo(0);
    player.play();
  } catch {}
}

/** Shown in Coach → Recent when every active plan is on track: animated 🔥 with sound & haptic once a day (and on tap). */
export function CoachFireRow({ planCount, allCompleted, bestStreak }: CoachFireRowProps) {
  const c = useColors();
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const tilt = useSharedValue(0);
  const glow = useSharedValue(0);
  const playerRef = useRef<AudioPlayer | undefined>(undefined);

  useEffect(() => {
    try {
      playerRef.current = createAudioPlayer(allCompleted ? ALL_DONE_SOUND : ON_TRACK_SOUND);
    } catch {}
    return () => {
      try {
        playerRef.current?.remove();
      } catch {}
      playerRef.current = undefined;
    };
  }, [allCompleted]);

  const firePop = useCallback(
    (withSound: boolean) => {
      if (withSound) {
        playAudio(playerRef.current);
        if (Platform.OS !== "web") {
          void (allCompleted
            ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
            : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
          ).catch(() => {});
        }
      }
      if (reduced) return;
      scale.value = withSequence(
        withTiming(0.76, { duration: 70, easing: Easing.out(Easing.quad) }),
        withSpring(1.24, { damping: 9, stiffness: 280 }),
        withSpring(1, { damping: 12, stiffness: 220 }),
      );
      tilt.value = withSequence(
        withTiming(-10, { duration: 90 }),
        withSpring(7, { damping: 8, stiffness: 260 }),
        withSpring(0, { damping: 12, stiffness: 220 }),
      );
      glow.value = withSequence(
        withTiming(1, { duration: 160 }),
        withTiming(0, { duration: 520, easing: Easing.out(Easing.quad) }),
      );
    },
    [allCompleted, reduced, scale, tilt, glow],
  );

  // Play once per day when landing on the Coach tab with everything on track; quiet on repeated visits.
  useEffect(() => {
    let active = true;
    const key = `coach-fire-seen:${dayKey(new Date())}:${allCompleted ? "done" : "pace"}`;
    void AsyncStorage.getItem(key)
      .then((seen) => {
        if (!active) return;
        if (!seen) {
          void AsyncStorage.setItem(key, "1").catch(() => {});
          firePop(true);
        } else {
          firePop(false);
        }
      })
      .catch(() => {
        if (active) firePop(false);
      });
    return () => {
      active = false;
    };
  }, [allCompleted, firePop]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }, { rotate: `${tilt.value}deg` }],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.value * 0.35,
    transform: [{ scale: 0.9 + glow.value * 0.45 }],
  }));

  const title = allCompleted ? "Every plan done this week" : "All plans on track";
  const detail = [
    `${planCount} ${planCount === 1 ? "plan" : "plans"} on pace`,
    bestStreak > 0 ? `${bestStreak}w best streak` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Pressable
      testID="coach-fire-row"
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${detail}`}
      onPress={() => firePop(true)}
      style={({ pressed }) => ({
        minHeight: 64,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 10,
        borderTopWidth: 1,
        borderColor: c.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: "#f97316",
            },
            glowStyle,
          ]}
        />
        <Animated.View style={iconStyle}>
          <Text style={{ fontSize: 24, lineHeight: 28 }}>🔥</Text>
        </Animated.View>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: c.text, fontSize: 15, fontWeight: "600" }}>
          {title}
        </Text>
        <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13 }}>
          {detail}
        </Text>
      </View>
    </Pressable>
  );
}
