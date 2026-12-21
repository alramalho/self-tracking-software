import { router } from "expo-router";
import { Platform, Pressable, View } from "react-native";
import { ChevronRight } from "lucide-react-native";

import { Button, Copy, Heading, Panel, Status, useColors } from "@/components/ui";
import { Text } from "@/components/typography/Text";

import { useHealth } from "./HealthProvider";
import { useHealthDailyMetrics } from "./queries";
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

function VitalSparkline({ values, color }: { values: number[]; color: string }) {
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
        gap: 3,
        height: 24,
        width: 52,
      }}
    >
      {values.map((value, index) => (
        <View
          key={`${value}-${index}`}
          style={{
            flex: 1,
            minHeight: 3,
            height: 5 + ((value - min) / span) * 18,
            borderRadius: 3,
            backgroundColor: color,
            opacity: index === values.length - 1 ? 1 : 0.4,
          }}
        />
      ))}
    </View>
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
            {metric.label}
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
          {values.length > 1 && <VitalSparkline values={values} color={accent} />}
        </View>
      </View>
    </Panel>
  );
}

export function HealthOverview() {
  const health = useHealth();
  const c = useColors();
  const daily = useHealthDailyMetrics();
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
    <View style={{ gap: 14 }} testID="metrics-health-view">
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

      <SleepMetric />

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
    </View>
  );
}
