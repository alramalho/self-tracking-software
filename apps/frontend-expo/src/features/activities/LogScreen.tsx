import { radii } from "@/components/radii";
import { useRefresh } from "@/data/useRefresh";
import { ChevronLeft, Pencil, Plus } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { Text } from "@/components/typography/Text";
import { useLocalSearchParams, router } from "expo-router";
import { useActivities, useEntries, useMetrics } from "@/data/queries";
import { IconButton, Screen, Status, useColors } from "@/components/ui";
import { goBack } from "@/core/navigation";
import type { Activity } from "@/core/types";
import { Logger } from "./Logger";
import { ActivityEditor } from "./ActivityEditor";
import { QuickTrackButton } from "./QuickTrackButton";
import { QuickTrackDrawer } from "./QuickTrackDrawer";
import { MetricLogger } from "@/features/metrics/MetricLogger";
import { VoiceLogDrawer } from "@/features/voice-log/VoiceLogDrawer";
import { usePendingVoiceLog } from "@/features/voice-log/usePendingVoiceLog";
import { OfflineBanner } from "@/features/offline/OfflineBanner";
import { OfflineStatus } from "@/features/offline/OfflineStatus";
import { sortActivitiesByRecency } from "./recency";
import type { LogScreenProps } from "./types";
export default function LogScreen({ showBack = false }: LogScreenProps = {}) {
  const activities = useActivities();
  const entries = useEntries();
  const metrics = useMetrics();
  const c = useColors();
  const { refresh, refreshing } = useRefresh("activities", "activity-entries");
  const { width } = useWindowDimensions();
  const cols = width >= 640 ? 3 : 2;
  const tileWidth = (Math.min(width, 672) - 32 - (cols - 1) * 16) / cols;
  const [selected, setSelected] = useState<Activity>();
  const [editing, setEditing] = useState<Activity | null>();
  const [quickTrackOpen, setQuickTrackOpen] = useState(false);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [voiceLogOpen, setVoiceLogOpen] = useState(false);
  const pendingVoice = usePendingVoiceLog();
  const { activityId, date } = useLocalSearchParams<{
    activityId?: string;
    date?: string;
  }>();
  useEffect(() => {
    if (activityId && activities.data) {
      setSelected(activities.data.find((a) => a.id === activityId));
    }
  }, [activityId, activities.data]);
  const sorted = useMemo(
    () => sortActivitiesByRecency(activities.data ?? [], entries.data ?? []),
    [activities.data, entries.data],
  );
  return (
    <View style={{ flex: 1 }}>
    <Screen
      title={showBack ? "Activities" : undefined}
      leading={
        showBack ? (
          <IconButton label="Back" icon={ChevronLeft} onPress={goBack} />
        ) : undefined
      }
      onRefresh={refresh}
      refreshing={refreshing}
    >
      <OfflineBanner message="Offline · logs save on this phone and sync later" />
      <Status
        loading={activities.isPending}
        error={!activities.data?.length ? activities.error : undefined}
        retry={() => void activities.refetch()}
      />
      <OfflineStatus />
      <Text
        accessibilityRole="header"
        style={{ color: c.text, fontSize: 24, fontWeight: "700" }}
      >
        Log Activity
      </Text>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 16,
          marginVertical: 8,
        }}
      >
        {sorted.map((activity) => (
          <View
            key={activity.id}
            style={{
              width: tileWidth,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Log ${activity.title}`}
              testID="activity-card"
              onPress={() => setSelected(activity)}
              style={{
                aspectRatio: 1,
                justifyContent: "center",
                padding: 24,
                borderRadius: radii.card,
                borderWidth: 2,
                borderColor: c.border,
                backgroundColor: c.card,
              }}
            >
              <Text style={{ fontSize: 36, marginBottom: 8 }}>
                {activity.emoji}
              </Text>
              <Text style={{ fontSize: 20, fontWeight: "500", color: c.text }}>
                {activity.title}
              </Text>
              <Text style={{ fontSize: 14, color: c.muted }}>
                {activity.measure}
              </Text>
              <View
                style={{
                  position: "absolute",
                  bottom: 8,
                  right: 8,
                  width: 20,
                  height: 20,
                  borderRadius: 4,
                  backgroundColor: activity.colorHex ?? "transparent",
                }}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${activity.title}`}
              onPress={() => setEditing(activity)}
              style={{ position: "absolute", right: 4, top: 4, padding: 10 }}
            >
              <Pencil size={18} color={c.muted} />
            </Pressable>
          </View>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add New"
          onPress={() => setEditing(null)}
          style={{
            width: tileWidth,
            aspectRatio: 1,
            padding: 24,
            justifyContent: "center",
            borderWidth: 2,
            borderStyle: "dashed",
            borderColor: c.border,
            borderRadius: radii.card,
          }}
        >
          <Plus size={32} color={c.muted} />
          <Text style={{ fontSize: 20, color: c.muted }}>Add New</Text>
        </Pressable>
      </View>
      {selected && (
        <Logger
          key={selected.id}
          activity={selected}
          initialDate={date ? new Date(date) : undefined}
          onClose={() => {
            setSelected(undefined);
            router.setParams({ activityId: undefined, date: undefined });
          }}
        />
      )}
      {editing !== undefined && (
        <ActivityEditor
          key={editing?.id ?? "new"}
          activity={editing ?? undefined}
          onClose={() => setEditing(undefined)}
          onUseExisting={(activity) => {
            setEditing(undefined);
            setSelected(activity);
          }}
        />
      )}
    </Screen>
    <QuickTrackButton
      pending={!!pendingVoice.draft}
      onPress={() => setQuickTrackOpen(true)}
    />
    {quickTrackOpen && (
      <QuickTrackDrawer
        activities={activities.data ?? []}
        entries={entries.data ?? []}
        pendingVoice={!!pendingVoice.draft}
        hasMetrics={!!metrics.data?.length}
        onVoiceNote={() => setVoiceLogOpen(true)}
        onCheckIn={() => {
          if (metrics.data?.length) setCheckinOpen(true);
          else router.push("/(tabs)/metrics");
        }}
        onSelectActivity={setSelected}
        onCreateActivity={() => setEditing(null)}
        onClose={() => setQuickTrackOpen(false)}
      />
    )}
    {checkinOpen && <MetricLogger onClose={() => setCheckinOpen(false)} />}
    {voiceLogOpen && (
      <VoiceLogDrawer
        autoStart
        initialDraft={pendingVoice.draft}
        onPendingChange={pendingVoice.sync}
        onClose={() => setVoiceLogOpen(false)}
      />
    )}
    </View>
  );
}
