import { Reveal } from "@/components/reveal/Reveal";
import { MetricInsights } from "./MetricInsights";
import { useRefresh } from "@/data/useRefresh";
import { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Text } from "@/components/typography/Text";
import { Plus, HeartPulse } from "lucide-react-native";
import {
  Button,
  Copy,
  Field,
  Heading,
  IconButton,
  Panel,
  Screen,
  Sheet,
  Status,
  useColors,
} from "@/components/ui";
import {
  useAction,
  useContextEvents,
  useActivities,
  useCurrentUser,
  useEntries,
  useMetrics,
  useMetricEntries,
} from "@/data/queries";
import { api } from "@/data/api";
import {
  activityFindings,
  metricSummary,
  sleepFinding,
  validRatings,
} from "./model";
import { getMetricEventImpacts } from "./analysis";
import { MetricLogger } from "./MetricLogger";
import { MetricHeatmap } from "./MetricHeatmap";
import { MetricTrend } from "./MetricTrend";
import { DayPatterns } from "./DayPatterns";
import { CoachMetricsBanner } from "./CoachMetricsBanner";
import { buildMetricsCoachBanner } from "./coach-banner";
import { coachIdentity } from "@/features/messages/coach";
import { HealthOverview } from "@/features/health/HealthOverview";
import { useSleepScores } from "@/features/health/queries";

const SUGGESTED_METRICS = [
  { emoji: "🧘", title: "Calm" },
  { emoji: "🎯", title: "Focus" },
  { emoji: "💪", title: "Soreness" },
  { emoji: "😮‍💨", title: "Stress" },
  { emoji: "😴", title: "Rested" },
];

export default function MetricsScreen() {
  const metrics = useMetrics();
  const entries = useMetricEntries();
  const events = useContextEvents();
  const activities = useActivities();
  const activityEntries = useEntries();
  const sleepScores = useSleepScores();
  const user = useCurrentUser();
  const c = useColors();
  const { refresh, refreshing } = useRefresh(
    "health",
    "metrics",
    "metric-entries",
    "activities",
    "activity-entries",
    "context-events",
  );
  const [selected, setSelected] = useState<string>();
  const [checkin, setCheckin] = useState(false);
  const { checkin: widgetCheckin } = useLocalSearchParams<{
    checkin?: string;
  }>();
  useEffect(() => {
    if (widgetCheckin !== "1") return;
    setCheckin(true);
  }, [widgetCheckin]);
  const [addingMetric, setAddingMetric] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newEmoji, setNewEmoji] = useState("✨");

  useEffect(() => {
    if (!selected && metrics.data?.length) setSelected(metrics.data[0].id);
  }, [metrics.data, selected]);
  const metric = metrics.data?.find((m) => m.id === selected);
  const selectedEntries = useMemo(
    () =>
      validRatings(entries.data?.filter((e) => e.metricId === selected) ?? []),
    [entries.data, selected],
  );
  const eventImpacts = useMemo(
    () =>
      selected
        ? getMetricEventImpacts(selected, selectedEntries, events.data ?? [])
        : [],
    [selected, selectedEntries, events.data],
  );
  const findings = useMemo(
    () =>
      activityFindings(
        entries.data?.filter((entry) => entry.metricId === selected) ?? [],
        activities.data ?? [],
        activityEntries.data ?? [],
      ),
    [entries.data, selected, activities.data, activityEntries.data],
  );
  const sleep = useMemo(
    () =>
      sleepFinding(
        sleepScores.data?.scores ?? [],
        entries.data?.filter((entry) => entry.metricId === selected) ?? [],
      ),
    [sleepScores.data, entries.data, selected],
  );
  const coach = coachIdentity(user.data?.coachPersonality);
  const banner = useMemo(
    () =>
      buildMetricsCoachBanner({
        coachName: coach.name,
        metric,
        totalMetrics: metrics.data?.length ?? 0,
        selectedEntries,
        allEntries: entries.data ?? [],
        findings,
        sleep,
      }),
    [
      coach.name,
      metric,
      metrics.data?.length,
      selectedEntries,
      entries.data,
      findings,
      sleep,
    ],
  );

  const createMetric = useAction(
    async ({ title, emoji }: { title: string; emoji: string }) => {
      const created = (
        await api.post<{ id: string }>("/metrics", {
          title: title.trim(),
          emoji: emoji.trim() || "✨",
        })
      ).data;
      setSelected(created.id);
    },
  );

  const start = useAction(async () => {
    for (const preset of [
      { title: "Happiness", emoji: "😊" },
      { title: "Energy", emoji: "⚡️" },
      { title: "Productivity", emoji: "📈" },
    ]) {
      if (!metrics.data?.some((existing) => existing.title === preset.title))
        await api.post("/metrics", preset);
    }
  });

  return (
    <Screen
      testID="metrics-screen"
      title="Metrics"
      actions={
        <IconButton
          label="Manage health data"
          icon={HeartPulse}
          onPress={() => router.push("/health")}
        />
      }
      onRefresh={refresh}
      refreshing={refreshing}
    >
      <CoachMetricsBanner
        coachPersonality={user.data?.coachPersonality}
        model={banner}
        onCheckin={() => {
          if (metrics.data?.length) setCheckin(true);
          else start.mutate();
        }}
        onAskCoach={(prompt) =>
          router.push({ pathname: "/messages", params: { prompt } })
        }
      />

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Heading>Your Metrics</Heading>
        <Copy muted>7-day avg</Copy>
      </View>

      <Status
        loading={metrics.isPending || entries.isPending}
        error={metrics.error ?? entries.error}
        retry={() => {
          void metrics.refetch();
          void entries.refetch();
        }}
      />

      {metrics.data?.length === 0 && (
        <Panel>
          <Heading>See which habits go with your best days</Heading>
          <Copy muted>
            Check in on your happiness, energy and productivity, and the
            patterns show up here.
          </Copy>
          <Button busy={start.isPending} onPress={() => start.mutate()}>
            Add default metrics
          </Button>
          <Status error={start.error} />
        </Panel>
      )}

      <Reveal
        id="metrics-selector"
        delay={50}
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
          rowGap: 10,
        }}
      >
        {metrics.data?.map((m) => {
          const summary = metricSummary(
            entries.data?.filter((entry) => entry.metricId === m.id) ?? [],
          );
          const isSelected = selected === m.id;
          const trendLabel =
            summary.trend !== null && Math.abs(summary.trend) >= 1
              ? `${summary.trend >= 0 ? "+" : "–"}${Math.round(Math.abs(summary.trend))}%`
              : null;
          return (
            <Pressable
              key={m.id}
              accessibilityRole="button"
              accessibilityLabel={m.title}
              accessibilityState={{ selected: isSelected }}
              onPress={() => setSelected(m.id)}
              style={({ pressed }) => ({
                width: "48.3%",
                padding: 13,
                borderRadius: 18,
                borderWidth: 1.5,
                borderColor: isSelected ? c.selectedBorder : c.border,
                backgroundColor: isSelected ? c.selectedBg : c.card,
                gap: 8,
                opacity: pressed ? 0.72 : 1,
              })}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text style={{ fontSize: 24 }}>{m.emoji}</Text>
                {trendLabel ? (
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "600",
                      color:
                        summary.trend! >= 0
                          ? "#22c55e"
                          : c.dark
                            ? "#f87171"
                            : "#dc2626",
                    }}
                  >
                    {trendLabel}
                  </Text>
                ) : (
                  <Text style={{ fontSize: 12, color: c.muted }}>
                    {summary.count} logs
                  </Text>
                )}
              </View>
              <View style={{ gap: 2 }}>
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 14, fontWeight: "600", color: c.text }}
                >
                  {m.title}
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "baseline",
                    gap: 4,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 22,
                      fontWeight: "700",
                      color: c.text,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {summary.currentAverage !== null
                      ? summary.currentAverage.toFixed(1)
                      : "—"}
                  </Text>
                  <Text style={{ fontSize: 12, color: c.muted }}>/ 5</Text>
                </View>
              </View>
            </Pressable>
          );
        })}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add Metric"
          onPress={() => setAddingMetric(true)}
          style={({ pressed }) => ({
            width: "48.3%",
            minHeight: 106,
            borderRadius: 18,
            borderWidth: 1.5,
            borderStyle: "dashed",
            borderColor: c.border,
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            opacity: pressed ? 0.72 : 1,
          })}
        >
          <Plus size={24} color={c.muted} />
          <Text style={{ fontSize: 13, fontWeight: "600", color: c.muted }}>
            Add metric
          </Text>
        </Pressable>
      </Reveal>

      {metric && (
        <View key={metric.id} style={{ gap: 16 }}>
          <Reveal
            key={`insights-${metric.id}`}
            id={`metrics-insights-${metric.id}`}
          >
            <MetricInsights
              metric={metric}
              checkIns={selectedEntries.length}
              findings={findings}
              sleep={sleep}
            />
          </Reveal>
          {selectedEntries.length >= 7 && (
            <>
              <Reveal id={`metrics-trend-${metric.id}`}>
                <MetricTrend metric={metric} entries={selectedEntries} />
              </Reveal>
              <Reveal id={`metrics-grid-${metric.id}`}>
                <MetricHeatmap
                  metric={metric}
                  entries={selectedEntries}
                  eventImpacts={eventImpacts}
                />
              </Reveal>
              <Reveal id={`metrics-days-${metric.id}`}>
                <DayPatterns metric={metric} entries={selectedEntries} />
              </Reveal>
            </>
          )}
        </View>
      )}

      <HealthOverview />

      {checkin && (
        <MetricLogger
          onClose={() => {
            setCheckin(false);
            if (widgetCheckin === "1") router.setParams({ checkin: undefined });
          }}
        />
      )}

      <Sheet
        visible={addingMetric}
        title="Add a Metric"
        onClose={() => setAddingMetric(false)}
      >
        <Copy muted>
          Pick a preset or create your own daily 1–5 check-in metric.
        </Copy>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {SUGGESTED_METRICS.filter(
            (preset) =>
              !metrics.data?.some(
                (existing) =>
                  existing.title.toLowerCase() === preset.title.toLowerCase(),
              ),
          ).map((preset) => (
            <Pressable
              key={preset.title}
              accessibilityRole="button"
              accessibilityLabel={`Add ${preset.title}`}
              disabled={createMetric.isPending}
              onPress={() =>
                createMetric.mutate(preset, {
                  onSuccess: () => setAddingMetric(false),
                })
              }
              style={({ pressed }) => ({
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: c.soft,
                opacity: pressed ? 0.72 : 1,
              })}
            >
              <Text style={{ color: c.text, fontSize: 14, fontWeight: "600" }}>
                + {preset.emoji} {preset.title}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ width: 76 }}>
            <Field label="Emoji" value={newEmoji} onChangeText={setNewEmoji} />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Metric name"
              placeholder="e.g., Calm, Focus, Soreness..."
              value={newTitle}
              onChangeText={setNewTitle}
            />
          </View>
        </View>
        <Status error={createMetric.error} />
        <Button
          busy={createMetric.isPending}
          disabled={!newTitle.trim()}
          onPress={() =>
            createMetric.mutate(
              { title: newTitle, emoji: newEmoji },
              {
                onSuccess: () => {
                  setAddingMetric(false);
                  setNewTitle("");
                  setNewEmoji("✨");
                },
              },
            )
          }
        >
          Create Metric
        </Button>
      </Sheet>
    </Screen>
  );
}
