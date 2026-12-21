import { useState } from "react";
import { Image, Pressable, Switch, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronRight,
  CircleX,
  Clock,
  CloudOff,
  Terminal,
  TriangleAlert,
} from "lucide-react-native";
import { formatDistanceToNow, formatDistanceToNowStrict } from "date-fns";
import { planWeekStatus } from "@tsw/prisma/follow-through/pace";
import { isReprocessingActive } from "@tsw/prisma/follow-through/coach-inbox";
import { Text } from "@/components/typography/Text";
import { Button, Copy, Panel, Screen, Sheet, Status, useColors } from "@/components/ui";
import { api } from "@/data/api";
import { useCurrentUser, useEntries, usePlans } from "@/data/queries";
import { useRefresh } from "@/data/useRefresh";
import { useFollowThrough } from "@/features/follow-through/api";
import { useConnectivity } from "@/features/offline/connectivity";
import { coachIdentity } from "@/features/messages/coach";
import { latestCoachChat } from "@/features/messages/service";
import { MetricLogger } from "@/features/metrics/MetricLogger";
import { VoiceLogDrawer } from "@/features/voice-log/VoiceLogDrawer";
import { VoiceMicButton } from "@/features/voice-log/VoiceMicButton";
import { usePendingVoiceLog } from "@/features/voice-log/usePendingVoiceLog";
import { ApiKeys } from "@/features/settings/ApiKeys";
import type { ApiKeySummary } from "@/features/settings/types";
import { coachAvatar } from "./avatar";
import { upcomingTitle } from "./model";
import { CoachFireRow } from "./CoachFireRow";
import { CoachReprocessingBanner } from "./CoachReprocessingBanner";
import { CoachSettings } from "./CoachSettings";
import { CoachItemDrawer } from "./inbox/CoachItemDrawer";
import { useCoachInbox } from "./inbox/useCoachInbox";
import { useCoachingSwitches } from "./useCoaching";
import type { CoachItem, CoachRowProps, SectionLabelProps, UpcomingRowProps } from "./types";

function SectionLabel({ children }: SectionLabelProps) {
  const c = useColors();
  return <Text style={{ color: c.muted, fontSize: 13, fontWeight: "600", paddingHorizontal: 4 }}>{children}</Text>;
}

/** A push the coach booked: when, and for which plan. Opens the plan. */
function UpcomingRow({ checkIn, onPress }: UpcomingRowProps) {
  const c = useColors();
  const when = upcomingTitle(checkIn);
  return (
    <Pressable
      testID={`coach-upcoming-${checkIn.plan.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${when}. ${checkIn.plan.goal}`}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}
    >
      <Text style={{ width: 36, textAlign: "center", fontSize: 22 }}>{checkIn.plan.emoji ?? "⏰"}</Text>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: c.text, fontSize: 15, fontWeight: "600" }}>{when}</Text>
        <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13 }}>{checkIn.plan.goal}</Text>
      </View>
      <ChevronRight size={18} color={c.muted} />
    </Pressable>
  );
}

function CoachRow({ item, onPress }: CoachRowProps) {
  const c = useColors();
  return (
    <Pressable
      testID={`coach-item-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}. ${item.label}`}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 64,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 10,
        borderTopWidth: 1,
        borderColor: c.border,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {item.kind === "at_risk_batch" ? (
        <View style={{ width: 36, alignItems: "center" }}>
          <TriangleAlert size={22} color="#f59e0b" />
        </View>
      ) : item.kind === "checkin_batch" ? (
        <View style={{ width: 36, alignItems: "center" }}>
          {item.hasOffTrack ? (
            <CircleX size={22} color="#ef4444" />
          ) : (
            <Clock size={22} color="#f59e0b" />
          )}
        </View>
      ) : (
        <Text style={{ width: 36, textAlign: "center", fontSize: 22 }}>{item.emoji}</Text>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: c.text, fontSize: 15, fontWeight: "600" }}>
          {item.title}
        </Text>
        <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13 }}>
          {/* Alerts and today's check-in are states, not messages: no time. */}
          {item.kind === "alert" || item.kind === "checkin_batch" || item.kind === "at_risk_batch" || item.kind === "checkin"
            ? item.label
            : `${item.label} · ${formatDistanceToNowStrict(new Date(item.at), { addSuffix: true })}`}
        </Text>
      </View>
      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.accent }} />
    </Pressable>
  );
}

// Who keeps you on track: the coach, one switch for everything, what the coach is waiting on you
// for, and one switch per plan.
export default function CoachScreen() {
  const c = useColors();
  const { isOffline, checking, checkNow } = useConnectivity();
  const user = useCurrentUser();
  const plans = usePlans();
  const entries = useEntries();
  const followThrough = useFollowThrough();
  const inbox = useCoachInbox();
  const coaching = useCoachingSwitches();
  const coach = coachIdentity(user.data?.coachPersonality);
  const [open, setOpen] = useState<CoachItem>();
  const [checkIn, setCheckIn] = useState(false);
  const [settings, setSettings] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [voiceLogOpen, setVoiceLogOpen] = useState(false);
  const apiKeys = useQuery({
    queryKey: ["api-keys"],
    enabled: !isOffline,
    queryFn: async () =>
      (await api.get<{ keys: ApiKeySummary[] }>("/api-keys")).data.keys,
  });
  const latestUsedKey = [...(apiKeys.data ?? [])]
    .filter((key) => !!key.lastUsedAt)
    .sort(
      (a, b) =>
        new Date(b.lastUsedAt!).getTime() - new Date(a.lastUsedAt!).getTime(),
    )[0];
  const pendingVoice = usePendingVoiceLog();
  const unavailableDays = followThrough.data?.state.unavailableDays;
  const reprocessing = followThrough.data?.state.monitoring?.reprocessing;
  const isReprocessing = isReprocessingActive(reprocessing);
  const { refresh, refreshing } = useRefresh(
    "follow-through",
    "plans",
    "activity-entries",
    "coach-attention",
    "metrics",
    "metric-entries",
  );
  const active = (plans.data ?? []).filter(
    (p) => !p.archivedAt && !p.deletedAt && (!p.finishingDate || new Date(p.finishingDate) >= new Date()),
  );
  const runningPlans = active.filter((p) => !p.isPaused);
  const statuses = runningPlans.map((p) =>
    planWeekStatus({ plan: p, entries: entries.data ?? [], unavailableDays }).status,
  );
  const hasWarnings =
    inbox.items.some((i) => i.kind === "alert" || i.kind === "checkin_batch" || i.kind === "at_risk_batch" || i.kind === "inactivity") ||
    statuses.some((s) => s === "at_risk" || s === "off_track");
  const showFireRow = !inbox.loading && runningPlans.length > 0 && !hasWarnings;
  const allCompleted = showFireRow && statuses.every((s) => s === "completed");
  const bestStreak = Math.max(0, ...runningPlans.map((p) => p.progress?.achievement?.streak ?? 0));
  const openMessages = async () => {
    if (isOffline) return;
    const chat = await latestCoachChat();
    router.push({ pathname: "/chat/[id]", params: { id: chat.id, type: "COACH" } });
  };
  return (
    <View style={{ flex: 1 }}>
    <Screen testID="coach-screen" title="Coach" onRefresh={refresh} refreshing={refreshing}>
      {isOffline ? (
        <Panel testID="coach-offline-card" style={{ padding: 18, borderRadius: 18, gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Image
              source={coachAvatar(user.data?.coachPersonality === "STRATEGIST")}
              style={{ width: 48, height: 48, opacity: 0.7 }}
            />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <CloudOff size={15} color={c.muted} strokeWidth={2} />
                <Text style={{ color: c.text, fontSize: 16, fontWeight: "700" }}>
                  {coach.name} is offline
                </Text>
              </View>
              <Text style={{ color: c.muted, fontSize: 13, lineHeight: 19 }}>
                Coaching needs an internet connection. Your plans and activity logging still work offline.
              </Text>
            </View>
          </View>
          <Button secondary busy={checking} onPress={() => void checkNow()}>
            Try again
          </Button>
        </Panel>
      ) : (
        <>
          <Status loading={inbox.loading} error={inbox.error} retry={refresh} />
          <Panel style={{ padding: 16, borderRadius: 18, gap: 14 }}>
            <Pressable
              testID="coach-settings"
              accessibilityRole="button"
              accessibilityLabel={`${coach.name} coach settings`}
              onPress={() => setSettings(true)}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, opacity: pressed ? 0.6 : 1 })}
            >
              <Image source={coachAvatar(user.data?.coachPersonality === "STRATEGIST")} style={{ width: 48, height: 48 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontSize: 16, fontWeight: "600" }}>{coach.name}</Text>
                <Text style={{ color: c.muted, fontSize: 13 }}>{coach.title}</Text>
              </View>
              <ChevronRight size={18} color={c.muted} />
            </Pressable>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: 1, borderColor: c.border, paddingTop: 14 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: c.text, fontSize: 15, fontWeight: "600" }}>Coaching</Text>
                <Text style={{ color: c.muted, fontSize: 13 }}>
                  Check-ins when a plan needs you
                </Text>
              </View>
              <Switch
                testID="coach-master-switch"
                accessibilityLabel="Coaching for all plans"
                value={coaching.master}
                disabled={!coaching.ready || coaching.busy}
                onValueChange={coaching.setMaster}
                trackColor={{ true: c.accent }}
              />
            </View>
          </Panel>
        </>
      )}

      {!isOffline && (
      <>
      {isReprocessing && <CoachReprocessingBanner reason={reprocessing.reason} />}
      <SectionLabel>Recent</SectionLabel>
      <Panel style={{ paddingVertical: 4, paddingHorizontal: 16, borderRadius: 18, gap: 0 }}>
        <Pressable
          testID="coach-messages"
          accessibilityRole="button"
          accessibilityLabel={`Messages with ${coach.name}`}
          onPress={() => void openMessages()}
          style={({ pressed }) => ({ minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, opacity: pressed ? 0.6 : 1 })}
        >
          <Image source={coachAvatar(user.data?.coachPersonality === "STRATEGIST")} style={{ width: 36, height: 36 }} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: c.text, fontSize: 15, fontWeight: "600" }}>Messages</Text>
            <Text style={{ color: c.muted, fontSize: 13 }}>Your conversation with {coach.name}</Text>
          </View>
          <ChevronRight size={18} color={c.muted} />
        </Pressable>
        {showFireRow && (
          <CoachFireRow planCount={runningPlans.length} allCompleted={allCompleted} bestStreak={bestStreak} />
        )}
        {inbox.items.map((item) => (
          <CoachRow key={item.id} item={item} onPress={() => setOpen(item)} />
        ))}
      </Panel>
      </>
      )}

      {inbox.upcoming.length > 0 && (
        <>
          <SectionLabel>Coming up</SectionLabel>
          <Panel style={{ paddingVertical: 4, paddingHorizontal: 16, borderRadius: 18, gap: 0 }}>
            {inbox.upcoming.map((checkIn, i) => (
              <View key={`${checkIn.plan.id}-${checkIn.at}`} style={i ? { borderTopWidth: 1, borderColor: c.border } : undefined}>
                <UpcomingRow
                  checkIn={checkIn}
                  onPress={() => router.push({ pathname: "/(tabs)/plans", params: { selectedPlan: checkIn.plan.id } })}
                />
              </View>
            ))}
          </Panel>
        </>
      )}

      {active.length > 0 && <SectionLabel>Your plans</SectionLabel>}
      {!coaching.master && coaching.canCoach && (
        <Text style={{ color: c.muted, fontSize: 13, paddingHorizontal: 4 }}>
          Coaching is off for every plan. Each plan keeps its own setting for when you turn it back on.
        </Text>
      )}
      {active.map((plan) => {
        const on = coaching.planOn(plan.id);
        return (
          <Panel
            key={plan.id}
            testID={`coach-plan-${plan.id}`}
            style={{ padding: 16, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 12, opacity: isOffline || !coaching.master ? 0.5 : 1 }}
          >
            <Text style={{ fontSize: 28 }}>{plan.emoji}</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={1} style={{ color: c.text, fontSize: 15, fontWeight: "600" }}>{plan.goal}</Text>
              <Text style={{ color: c.muted, fontSize: 13 }}>
                {!coaching.master ? "Off for all plans" : on ? "Coached" : "Just tracking"}
              </Text>
            </View>
            <Switch
              testID={`coach-plan-switch-${plan.id}`}
              accessibilityLabel={`Coaching for ${plan.goal}`}
              value={coaching.master && on}
              disabled={isOffline || !coaching.canChangePlan}
              onValueChange={(next) => coaching.setPlan(plan, next)}
              trackColor={{ true: c.accent }}
            />
          </Panel>
        );
      })}
      <Status error={coaching.error} />

      {!isOffline && (
        <>
          <SectionLabel>External AI</SectionLabel>
          <Panel
            testID="coach-mcp-card"
            style={{ padding: 16, borderRadius: 18, gap: 12 }}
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
                  gap: 12,
                  flex: 1,
                }}
              >
                <Terminal size={24} color={c.text} strokeWidth={1.8} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    style={{ color: c.text, fontSize: 15, fontWeight: "700" }}
                  >
                    Bring Your Own Coach
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 12 }}>
                    Connect Claude, ChatGPT or your own AI via MCP
                  </Text>
                </View>
              </View>
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "600",
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  borderRadius: 12,
                  overflow: "hidden",
                  backgroundColor: latestUsedKey ? "#22c55e22" : c.soft,
                  color: latestUsedKey ? "#22c55e" : c.muted,
                }}
              >
                {latestUsedKey ? "Connected" : "MCP"}
              </Text>
            </View>

            <Copy muted>
              Expose your activities, metrics, check-ins and plans over MCP so
              any AI agent can coach you with your real self-tracking data.
            </Copy>

            {latestUsedKey && (
              <View
                style={{
                  backgroundColor: c.soft,
                  borderRadius: 12,
                  paddingVertical: 10,
                  paddingHorizontal: 12,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <View style={{ gap: 2 }}>
                  <Text
                    style={{ color: c.text, fontSize: 14, fontWeight: "600" }}
                  >
                    {latestUsedKey.label || "API Key"}
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 12 }}>
                    Last used{" "}
                    {formatDistanceToNow(new Date(latestUsedKey.lastUsedAt!), {
                      addSuffix: true,
                    })}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Manage MCP keys"
                  onPress={() => setMcpOpen(true)}
                >
                  <Text
                    style={{ color: c.accent, fontSize: 13, fontWeight: "600" }}
                  >
                    Manage ›
                  </Text>
                </Pressable>
              </View>
            )}

            <Button
              secondary={!!latestUsedKey}
              onPress={() => setMcpOpen(true)}
            >
              {latestUsedKey
                ? "API Keys & Setup Prompt"
                : "Connect Your AI (MCP)"}
            </Button>
          </Panel>
        </>
      )}

      <CoachItemDrawer item={open} onClose={() => setOpen(undefined)} onCheckIn={() => setCheckIn(true)} />
      {checkIn && <MetricLogger onClose={() => setCheckIn(false)} />}
      <CoachSettings visible={settings} onClose={() => setSettings(false)} />
      <Sheet
        visible={mcpOpen}
        title="Bring Your Own Coach (MCP)"
        onClose={() => setMcpOpen(false)}
      >
        <ApiKeys />
      </Sheet>
      {coaching.consentSheet}
    </Screen>
    <VoiceMicButton pending={!!pendingVoice.draft} onPress={() => setVoiceLogOpen(true)} />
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
