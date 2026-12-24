import { Reveal } from "@/components/reveal/Reveal";
import { useRefresh } from "@/data/useRefresh";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/data/api";
import type { Activity, Plan } from "@/core/types";
import type { PlanOrderChange } from "./types";
import { PlanTile } from "./PlanTile";
import { reorderVisiblePlans } from "./reorder";
import { useEffect, useState } from "react";
import { Platform, Pressable, View, useWindowDimensions } from "react-native";
import { Text } from "@/components/typography/Text";
import { router, useLocalSearchParams } from "expo-router";
import { planWeekStatus } from "@tsw/prisma/follow-through/pace";
import { Copy, Screen, Status, useColors } from "@/components/ui";
import { useActivities, useEntries, useMetrics, usePlans } from "@/data/queries";
import { useFollowThrough } from "@/features/follow-through/api";
import { OfflineBanner } from "@/features/offline/OfflineBanner";
import { OfflineStatus } from "@/features/offline/OfflineStatus";
import { RecentActivitiesRail } from "@/features/activities/RecentActivitiesRail";
import { Logger } from "@/features/activities/Logger";
import { ActivityEditor } from "@/features/activities/ActivityEditor";
import { QuickTrackButton } from "@/features/activities/QuickTrackButton";
import { QuickTrackDrawer } from "@/features/activities/QuickTrackDrawer";
import { MetricLogger } from "@/features/metrics/MetricLogger";
import { VoiceLogDrawer } from "@/features/voice-log/VoiceLogDrawer";
import { usePendingVoiceLog } from "@/features/voice-log/usePendingVoiceLog";
import { Fade } from "@/features/messages/chrome/Fade";
import { PlanCard } from "./PlanCard";

export default function PlansScreen() {
  const plans = usePlans();
  const activities = useActivities();
  const metrics = useMetrics();
  const client = useQueryClient();
  const entries = useEntries();
  const unavailableDays = useFollowThrough().data?.state.unavailableDays;
  const pendingVoice = usePendingVoiceLog();
  const { selectedPlan, activityId, date } = useLocalSearchParams<{
    selectedPlan?: string;
    activityId?: string;
    date?: string;
  }>();
  const [selected, setSelected] = useState<string | undefined>(selectedPlan);
  const [loggingActivity, setLoggingActivity] = useState<Activity>();
  const [editingActivity, setEditingActivity] = useState<Activity | null>();
  const [quickTrackOpen, setQuickTrackOpen] = useState(false);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [voiceLogOpen, setVoiceLogOpen] = useState(false);

  useEffect(() => {
    if (selectedPlan) setSelected(selectedPlan);
  }, [selectedPlan]);
  useEffect(() => {
    if (!activityId || !activities.data) return;
    const found = activities.data.find((a) => a.id === activityId);
    if (found) setLoggingActivity(found);
  }, [activityId, activities.data]);

  const [old, setOld] = useState(false);
  const c = useColors();
  const { refresh, refreshing } = useRefresh(
    "activities",
    "plans",
    "follow-through",
    "activity-entries",
    "chats",
    "coach-plans-overview-messages",
  );
  const { width } = useWindowDimensions();
  const maxWidth = Platform.OS === "web" ? 560 : 672;
  const columns = Platform.OS === "web" ? (width >= 640 ? 5 : 4) : width >= 1024 ? 6 : width >= 768 ? 5 : 4;
  const sorted = [...(plans.data ?? [])]
    .filter((p) => !p.deletedAt)
    .sort(
      (a, b) =>
        (a.sortOrder ?? 999) - (b.sortOrder ?? 999) ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  const visible = sorted.filter(
    (p) =>
      old ||
      (!p.archivedAt &&
        (!p.finishingDate || new Date(p.finishingDate) >= new Date())),
  );
  const reorder = useMutation({
    mutationFn: async (next: Plan[]) =>
      api.patch("/plans/bulk-update", {
        updates: next.map((p, sortOrder) => ({
          planId: p.id,
          updates: { sortOrder },
        })),
      }),
    onMutate: async (next) => {
      await client.cancelQueries({ queryKey: ["plans"] });
      const previous = client.getQueryData<Plan[]>(["plans"]);
      client.setQueryData(["plans"], next);
      return { previous };
    },
    onError: (_, __, context) => {
      if (context?.previous) client.setQueryData(["plans"], context.previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["plans"] }),
  });
  const move = ({ id, targetIndex }: PlanOrderChange) => {
    const next = reorderVisiblePlans(sorted, visible, id, targetIndex);
    if (next !== sorted && !reorder.isPending) reorder.mutate(next);
  };
  const tileSize = (Math.min(width, maxWidth) - 32 - (columns - 1) * 12) / columns;
  const plan = sorted.find((p) => p.id === selected) ?? visible[0];

  return (
    <View style={{ flex: 1 }}>
      <Screen
        testID="plans-screen"
        title="Track"
        onRefresh={refresh}
        refreshing={refreshing}
      >
        <OfflineBanner message="Offline · logs save on this phone and sync later" />
        <OfflineStatus />
        <Status
          loading={plans.isPending && activities.isPending}
          error={
            !plans.data?.length && !activities.data?.length
              ? (plans.error ?? activities.error)
              : undefined
          }
          retry={() => {
            void plans.refetch();
            void activities.refetch();
          }}
        />

        <RecentActivitiesRail
          activities={activities.data ?? []}
          entries={entries.data ?? []}
          onSelect={setLoggingActivity}
          onEdit={setEditingActivity}
          onCreate={() => setEditingActivity(null)}
          onSeeAll={() => router.push("/activities" as never)}
        />

        <View
          style={{
            height: 1,
            backgroundColor: c.border,
            opacity: 0.65,
            marginTop: 6,
          }}
        />

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 2,
            marginTop: 2,
          }}
        >
          <Text style={{ color: c.muted, fontSize: 13, fontWeight: "600" }}>
            Plans{sorted.length > 0 ? ` · ${visible.length}` : ""}
          </Text>
          {sorted.some(
            (p) =>
              p.archivedAt ||
              (p.finishingDate && new Date(p.finishingDate) < new Date()),
          ) && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setOld(!old)}
              hitSlop={8}
              style={({ pressed }) => ({
                minHeight: 28,
                justifyContent: "center",
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Text style={{ color: c.muted, fontSize: 13, fontWeight: "500" }}>
                {old ? "Hide archived" : "Archived"}
              </Text>
            </Pressable>
          )}
        </View>

        <Reveal
          id="plans-selector"
          delay={50}
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}
        >
          {visible.map((p, index) => (
            <PlanTile
              key={p.id}
              plan={p}
              weekStatus={
                planWeekStatus({
                  plan: p,
                  entries: entries.data ?? [],
                  unavailableDays,
                }).status
              }
              index={index}
              count={visible.length}
              columns={columns}
              size={tileSize}
              selected={p.id === plan?.id}
              disabled={reorder.isPending}
              onSelect={() => setSelected(p.id)}
              onMove={(targetIndex) => move({ id: p.id, targetIndex })}
            />
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Create New Plan"
            onPress={() => router.push("/create-plan")}
            style={{
              width: tileSize,
              aspectRatio: 1,
              borderWidth: 1.5,
              borderStyle: "dashed",
              borderColor: c.border,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 12,
            }}
          >
            <Text style={{ fontSize: 32, color: c.muted }}>＋</Text>
          </Pressable>
        </Reveal>
        <Status error={reorder.error} />
        {sorted.length === 0 && !plans.isPending && (
          <Copy>You haven't created any plans yet.</Copy>
        )}
        {plan && (
          <View style={{ marginTop: 10 }}>
            <PlanCard
              key={plan.id}
              plan={plan}
              entries={entries.data ?? []}
              own
              premium
              detail
            />
          </View>
        )}
      </Screen>

      <Fade
        color={c.bg}
        toward="bottom"
        height={56}
        style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}
      />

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
          onSelectActivity={setLoggingActivity}
          onCreateActivity={() => setEditingActivity(null)}
          onClose={() => setQuickTrackOpen(false)}
        />
      )}

      {loggingActivity && (
        <Logger
          activity={loggingActivity}
          initialDate={date ? new Date(date) : undefined}
          onClose={() => {
            setLoggingActivity(undefined);
            if (activityId)
              router.setParams({ activityId: undefined, date: undefined });
          }}
        />
      )}
      {editingActivity !== undefined && (
        <ActivityEditor
          activity={editingActivity ?? undefined}
          onClose={() => setEditingActivity(undefined)}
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
