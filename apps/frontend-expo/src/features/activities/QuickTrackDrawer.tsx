import { useMemo, useRef } from "react";
import { Image, Platform, Pressable, View } from "react-native";
import {
  Activity as ActivityIcon,
  ChevronRight,
  CloudOff,
  Mic,
  Plus,
} from "lucide-react-native";
import { Text } from "@/components/typography/Text";
import { useColors } from "@/components/ui";
import { useCurrentUser } from "@/data/queries";
import { coachIdentity } from "@/features/messages/coach";
import { useConnectivity } from "@/features/offline/connectivity";
import { LoggingDrawer } from "./logging/LoggingDrawer";
import { NativeSheet, nativeSheetAvailable } from "./logging/NativeSheet";
import {
  formatWeeklyPace,
  lastLoggedLabel,
  sortActivitiesByRecency,
  weeklyPace,
} from "./recency";
import type { QuickTrackDrawerProps } from "./types";

export function QuickTrackDrawer(props: QuickTrackDrawerProps) {
  const nextAction = useRef<(() => void) | undefined>(undefined);
  if (!nativeSheetAvailable) {
    const pick = (action: () => void) => {
      props.onClose();
      if (Platform.OS === "ios") setTimeout(action, 120);
      else action();
    };
    return (
      <QuickTrackContent
        {...props}
        onPick={pick}
        onDismiss={props.onClose}
      />
    );
  }
  return (
    <NativeSheet
      onClose={() => {
        props.onClose();
        const action = nextAction.current;
        nextAction.current = undefined;
        action?.();
      }}
    >
      {(close) => (
        <QuickTrackContent
          {...props}
          onPick={(action) => {
            nextAction.current = action;
            close();
          }}
          onDismiss={close}
        />
      )}
    </NativeSheet>
  );
}

function QuickTrackContent({
  activities,
  entries,
  pendingVoice,
  hasMetrics,
  onVoiceNote,
  onCheckIn,
  onSelectActivity,
  onCreateActivity,
  onPick,
  onDismiss,
}: QuickTrackDrawerProps & {
  onPick: (action: () => void) => void;
  onDismiss: () => void;
}) {
  const c = useColors();
  const { isOffline } = useConnectivity();
  const coach = coachIdentity(useCurrentUser().data?.coachPersonality);
  const voiceOffline = isOffline && !pendingVoice;
  const sorted = useMemo(
    () => sortActivitiesByRecency(activities, entries),
    [activities, entries],
  );

  return (
    <LoggingDrawer
      title="Track"
      titleAlign="left"
      contentPadding={20}
      testID="quick-track-drawer"
      dismissLabel="Dismiss quick track"
      onClose={onDismiss}
    >
      {/* Top-level options: Voice note & Daily check-in */}
      <View
        style={{
          borderRadius: 18,
          borderWidth: 1,
          borderColor: pendingVoice ? c.accent : c.border,
          backgroundColor: c.card,
          overflow: "hidden",
        }}
      >
        <Pressable
          testID="quick-track-voice-note"
          accessibilityRole="button"
          accessibilityLabel={
            pendingVoice
              ? "Review voice note"
              : voiceOffline
                ? "Voice note unavailable offline"
                : "Voice note"
          }
          disabled={voiceOffline}
          onPress={() => onPick(onVoiceNote)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 14,
            paddingVertical: 14,
            backgroundColor: pressed ? c.soft : "transparent",
            opacity: voiceOffline ? 0.55 : 1,
          })}
        >
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: voiceOffline ? c.soft : c.accent,
            }}
          >
            {voiceOffline ? (
              <CloudOff size={20} color={c.muted} strokeWidth={2} />
            ) : (
              <Mic size={22} color="white" strokeWidth={2.2} />
            )}
            <View
              style={{
                position: "absolute",
                bottom: -3,
                right: -3,
                width: 20,
                height: 20,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: c.soft,
                borderWidth: 1.5,
                borderColor: c.card,
              }}
            >
              <Image
                source={coach.avatar}
                style={{ width: 15, height: 15 }}
                resizeMode="contain"
              />
            </View>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ color: c.text, fontSize: 16, fontWeight: "700" }}>
              {pendingVoice ? "Review voice note" : "Voice note"}
            </Text>
            <Text
              numberOfLines={1}
              style={{ color: c.muted, fontSize: 13 }}
            >
              {pendingVoice
                ? "Saved draft waiting for review"
                : voiceOffline
                  ? "Needs an internet connection"
                  : "Log activities & check-ins by voice"}
            </Text>
          </View>
          {pendingVoice && (
            <View
              style={{
                width: 9,
                height: 9,
                borderRadius: 5,
                backgroundColor: "#ef4444",
              }}
            />
          )}
          <ChevronRight size={18} color={c.muted} />
        </Pressable>

        <Pressable
          testID="quick-track-checkin"
          accessibilityRole="button"
          accessibilityLabel="Daily check-in"
          onPress={() => onPick(onCheckIn)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 14,
            paddingVertical: 14,
            borderTopWidth: 1,
            borderColor: c.border,
            backgroundColor: pressed ? c.soft : "transparent",
          })}
        >
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: c.soft,
            }}
          >
            <ActivityIcon size={21} color={c.accent} strokeWidth={2.2} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ color: c.text, fontSize: 16, fontWeight: "600" }}>
              Daily check-in
            </Text>
            <Text
              numberOfLines={1}
              style={{ color: c.muted, fontSize: 13 }}
            >
              {hasMetrics
                ? "Rate your daily metrics (1–5)"
                : "Set up your daily metrics"}
            </Text>
          </View>
          <ChevronRight size={18} color={c.muted} />
        </Pressable>
      </View>

      {/* Manual activity recording */}
      <View style={{ gap: 8 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 4,
          }}
        >
          <Text style={{ color: c.muted, fontSize: 13, fontWeight: "600" }}>
            Log manually
          </Text>
          <Pressable
            testID="quick-track-new-activity"
            accessibilityRole="button"
            accessibilityLabel="Create new activity"
            hitSlop={8}
            onPress={() => onPick(onCreateActivity)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
              opacity: pressed ? 0.65 : 1,
            })}
          >
            <Plus size={14} color={c.accent} strokeWidth={2.4} />
            <Text style={{ color: c.accent, fontSize: 13, fontWeight: "600" }}>
              New activity
            </Text>
          </Pressable>
        </View>

        <View
          style={{
            borderRadius: 18,
            borderWidth: 1,
            borderColor: c.border,
            backgroundColor: c.card,
            overflow: "hidden",
          }}
        >
          {sorted.length === 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Create your first activity"
              onPress={() => onPick(onCreateActivity)}
              style={({ pressed }) => ({
                minHeight: 60,
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                paddingHorizontal: 14,
                paddingVertical: 12,
                backgroundColor: pressed ? c.soft : "transparent",
              })}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: c.soft,
                }}
              >
                <Plus size={20} color={c.muted} strokeWidth={2} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  style={{ color: c.text, fontSize: 15, fontWeight: "600" }}
                >
                  Create your first activity
                </Text>
                <Text style={{ color: c.muted, fontSize: 12 }}>
                  Track workouts, reading, meditation, or anything else
                </Text>
              </View>
              <ChevronRight size={17} color={c.muted} />
            </Pressable>
          ) : (
            sorted.map((activity, index) => {
              const pace = formatWeeklyPace(
                weeklyPace(entries, [activity.id]),
                true,
              );
              const recency = lastLoggedLabel(entries, activity.id);
              return (
                <Pressable
                  key={activity.id}
                  testID={`quick-track-activity-${activity.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Log ${activity.title}`}
                  onPress={() => onPick(() => onSelectActivity(activity))}
                  style={({ pressed }) => ({
                    minHeight: 58,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 11,
                    borderTopWidth: index ? 1 : 0,
                    borderColor: c.border,
                    backgroundColor: pressed ? c.soft : "transparent",
                  })}
                >
                  <Text
                    style={{ width: 34, textAlign: "center", fontSize: 25 }}
                  >
                    {activity.emoji}
                  </Text>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text
                      numberOfLines={1}
                      style={{ color: c.text, fontSize: 15, fontWeight: "600" }}
                    >
                      {activity.title}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{ color: c.muted, fontSize: 12 }}
                    >
                      {activity.measure} · {recency}
                    </Text>
                  </View>
                  {pace && (
                    <Text
                      style={{
                        color: c.accent,
                        fontSize: 12,
                        fontWeight: "600",
                        fontVariant: ["tabular-nums"],
                      }}
                    >
                      {pace}
                    </Text>
                  )}
                  <ChevronRight size={17} color={c.muted} />
                </Pressable>
              );
            })
          )}
        </View>
      </View>
    </LoggingDrawer>
  );
}
