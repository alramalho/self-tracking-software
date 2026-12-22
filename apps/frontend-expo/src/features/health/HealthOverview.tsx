import { useState } from "react";
import { router } from "expo-router";
import { Platform, Pressable, View } from "react-native";
import { ChevronRight, Moon } from "lucide-react-native";

import {
  Button,
  Copy,
  Heading,
  Panel,
  Sheet,
  Status,
  useColors,
} from "@/components/ui";
import { Text } from "@/components/typography/Text";
import { dateLabel } from "@/core/dates";

import { useHealth } from "./HealthProvider";
import { useHealthDailyMetrics, useSleepScores } from "./queries";
import { SleepMetric } from "./sleep/SleepMetric";
import { AppleLogoIcon } from "./HealthScreen";
import {
  baselineAverage,
  formatBaseline,
  formatVitalValue,
  HEALTH_VITALS,
  latestRecord,
  recordsForMetric,
  sparkValues,
} from "./daily-model";
import type { HealthOverviewMetric } from "./daily-types";

const vitalColors: Record<HealthOverviewMetric, string> = {
  resting_heart_rate: "#f43f5e",
  heart_rate_variability_sdnn: "#10b981",
  respiratory_rate: "#38bdf8",
  oxygen_saturation: "#3b82f6",
};

const shortVitalLabels: Record<HealthOverviewMetric, string> = {
  resting_heart_rate: "Resting HR",
  heart_rate_variability_sdnn: "HRV",
  respiratory_rate: "Resp. Rate",
  oxygen_saturation: "Blood Oxygen",
};

const SLEEP_INDIGO = "#818cf8";

function SparkBars({
  values,
  color,
  height = 24,
  barWidth = 5,
}: {
  values: number[];
  color: string;
  height?: number;
  barWidth?: number;
}) {
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);
  return (
    <View
      accessible
      accessibilityLabel="Recent readings"
      style={{
        flexDirection: "row",
        alignItems: "flex-end",
        justifyContent: "flex-end",
        gap: 3,
        height,
      }}
    >
      {values.map((value, index) => (
        <View
          key={`${value}-${index}`}
          style={{
            width: barWidth,
            minHeight: 4,
            height: 6 + ((value - min) / span) * (height - 6),
            borderRadius: 3,
            backgroundColor: color,
            opacity: index === values.length - 1 ? 1 : 0.38,
          }}
        />
      ))}
    </View>
  );
}

function SleepSummaryCard({ onOpenDetail }: { onOpenDetail: () => void }) {
  const c = useColors();
  const result = useSleepScores("7D");
  const scores = result.data?.scores ?? [];
  const latest = scores[0];
  const asleepMinutes = Math.round(latest?.asleepMinutes ?? 0);
  const hours = Math.floor(asleepMinutes / 60);
  const mins = asleepMinutes % 60;
  const spark = scores
    .slice(0, 7)
    .reverse()
    .map((night) =>
      night.total != null
        ? night.total
        : Math.max(10, Math.min(100, Math.round((night.asleepMinutes / 480) * 100))),
    );

  return (
    <Pressable
      testID="sleep-metric"
      accessibilityRole="button"
      accessibilityLabel="Sleep Score details"
      onPress={onOpenDetail}
      style={({ pressed }) => ({
        backgroundColor: c.card,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 20,
        padding: 15,
        gap: 10,
        opacity: pressed ? 0.78 : 1,
      })}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Moon size={16} color={SLEEP_INDIGO} strokeWidth={2} />
          <Text style={{ fontSize: 13, fontWeight: "600", color: c.text }}>
            Sleep Score
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <Text style={{ fontSize: 12, color: c.muted }}>
            {latest ? dateLabel(latest.date) : "Waiting"}
          </Text>
          <ChevronRight size={14} color={c.muted} />
        </View>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          {latest?.total != null ? (
            <View
              style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}
            >
              <Text
                style={{
                  fontSize: 34,
                  fontWeight: "700",
                  lineHeight: 38,
                  color: c.text,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {latest.total}
              </Text>
              <Text style={{ fontSize: 13, color: c.muted }}>/ 100</Text>
            </View>
          ) : latest ? (
            <View
              style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}
            >
              <Text
                style={{
                  fontSize: 28,
                  fontWeight: "700",
                  lineHeight: 34,
                  color: c.text,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {hours}h {mins}m
              </Text>
              <Text style={{ fontSize: 12, color: c.muted }}>
                {latest.status === "learning" ? "learning" : "partial"}
              </Text>
            </View>
          ) : (
            <View
              style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}
            >
              <Text
                style={{
                  fontSize: 30,
                  fontWeight: "700",
                  lineHeight: 36,
                  color: c.text,
                }}
              >
                —
              </Text>
              <Text style={{ fontSize: 13, color: c.muted }}>/ 100</Text>
            </View>
          )}
          <Text
            numberOfLines={1}
            style={{ fontSize: 12, color: c.muted, marginTop: 4 }}
          >
            {latest
              ? `${hours}h ${mins}m asleep · ${latest.awakenings} ${latest.awakenings === 1 ? "awakening" : "awakenings"}`
              : "Syncs automatically from Apple Watch or Health"}
          </Text>
        </View>

        {spark.length > 1 && (
          <SparkBars
            values={spark}
            color={SLEEP_INDIGO}
            height={30}
            barWidth={6}
          />
        )}
      </View>
    </Pressable>
  );
}

function VitalTile({
  metric,
  records,
}: {
  metric: (typeof HEALTH_VITALS)[number];
  records: ReturnType<typeof recordsForMetric>;
}) {
  const c = useColors();
  const accent = vitalColors[metric.metric];
  const label = shortVitalLabels[metric.metric] ?? metric.label;
  const latest = latestRecord(records, metric.metric);
  const baseline = baselineAverage(records, metric.metric);
  const values = sparkValues(records, metric.metric);
  const formatted = formatVitalValue(latest);

  return (
    <Panel style={{ width: "48.3%", padding: 13, borderRadius: 18 }}>
      <View
        accessible
        accessibilityLabel={`${metric.label}, ${formatted}`}
        style={{ gap: 8 }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <Text
            numberOfLines={1}
            style={{ flex: 1, color: c.muted, fontSize: 12, fontWeight: "600" }}
          >
            {label}
          </Text>
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: accent,
            }}
          />
        </View>

        <Text
          style={{
            color: c.text,
            fontSize: 22,
            fontWeight: "700",
            fontVariant: ["tabular-nums"],
          }}
        >
          {formatted}
        </Text>

        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: 6,
          }}
        >
          <Text
            numberOfLines={1}
            style={{ flex: 1, color: c.muted, fontSize: 11 }}
          >
            {latest ? formatBaseline(latest, baseline) : "Waiting"}
          </Text>
          {values.length > 1 && <SparkBars values={values} color={accent} />}
        </View>
      </View>
    </Panel>
  );
}

export function HealthOverview() {
  const health = useHealth();
  const c = useColors();
  const daily = useHealthDailyMetrics();
  const [sleepDetailOpen, setSleepDetailOpen] = useState(false);
  const records = daily.data?.metrics ?? [];
  const hasImportedData =
    !!health.status?.importStats.dailyMetricCount ||
    !!health.status?.importStats.sleepSampleCount ||
    !!health.status?.importStats.workoutCount ||
    !!health.garmin.status?.importStats.dailyMetricCount ||
    !!health.garmin.status?.importStats.sleepSampleCount ||
    !!health.garmin.status?.importStats.workoutCount;
  const connected =
    health.enabled ||
    !!health.status?.connected ||
    !!health.garmin.status?.connected ||
    hasImportedData;
  const source =
    records.find((record) => record.sourceName)?.sourceName ??
    (health.garmin.status?.connected && !health.status?.connected
      ? "Garmin Connect"
      : "Apple Health");

  if (!connected && !records.length) {
    return (
      <View style={{ gap: 10 }} testID="metrics-health-view">
        <Heading>Body & Sleep</Heading>
        <Panel style={{ padding: 16, borderRadius: 20, gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <AppleLogoIcon size={32} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={{ color: c.text, fontSize: 16, fontWeight: "700" }}>
                Connect Apple Health
              </Text>
              <Text style={{ color: c.muted, fontSize: 13, lineHeight: 18 }}>
                Bring in Sleep Score, HRV, Resting HR and workouts automatically
                into your metrics.
              </Text>
            </View>
          </View>
          <Status error={health.error} />
          <Button
            busy={health.busy}
            onPress={() => {
              if (Platform.OS === "ios" && health.available) {
                void health.connect();
              } else {
                router.push("/health");
              }
            }}
          >
            Connect Apple Health
          </Button>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Connect Garmin or manage health sources"
            onPress={() => router.push("/health")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 10,
              borderTopWidth: 1,
              borderTopColor: c.border,
            }}
          >
            <Text style={{ color: c.muted, fontSize: 13 }}>
              Using Garmin or want details?
            </Text>
            <Text style={{ color: c.accent, fontSize: 13, fontWeight: "600" }}>
              Manage ›
            </Text>
          </Pressable>
        </Panel>
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }} testID="metrics-health-view">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Heading>Body & Sleep</Heading>
        <Copy muted>{source}</Copy>
      </View>

      <SleepSummaryCard onOpenDetail={() => setSleepDetailOpen(true)} />

      <View
        testID="health-vitals"
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
          rowGap: 10,
        }}
      >
        {HEALTH_VITALS.map((metric) => (
          <VitalTile key={metric.metric} metric={metric} records={records} />
        ))}
      </View>

      {daily.isPending && <Status loading />}
      {!!daily.error && (
        <View style={{ gap: 8 }}>
          <Copy muted>Vitals are temporarily unavailable.</Copy>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry loading vitals"
            onPress={() => void daily.refetch()}
          >
            <Text style={{ color: c.accent, fontWeight: "600" }}>
              Try again
            </Text>
          </Pressable>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Manage health data"
        onPress={() => router.push("/health")}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: 12,
          paddingHorizontal: 14,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.card,
          opacity: pressed ? 0.72 : 1,
        })}
      >
        <Text style={{ color: c.muted, fontSize: 13 }}>
          {source} & Garmin · Private to you
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <Text style={{ color: c.accent, fontSize: 13, fontWeight: "600" }}>
            Manage
          </Text>
          <ChevronRight size={15} color={c.accent} />
        </View>
      </Pressable>

      <Sheet
        visible={sleepDetailOpen}
        title="Sleep score"
        onClose={() => setSleepDetailOpen(false)}
      >
        <SleepMetric />
      </Sheet>
    </View>
  );
}
