import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { formatDistanceToNowStrict, subDays } from "date-fns";
import { Text } from "@/components/typography/Text";
import { useColors } from "@/components/ui";
import { dayKey } from "@/core/dates";
import { useMetricEntries, useMetrics } from "@/data/queries";
import { useHealth } from "@/features/health/HealthProvider";
import {
  useHealthDailyMetrics,
  useSleepScores,
} from "@/features/health/queries";
import { formatVitalValue, latestRecord } from "@/features/health/daily-model";
import { dailyRatings, metricSummary } from "@/features/metrics/model";
import type { PrivateCardProps, SparklineProps } from "./types";

function PrivateTile({
  emoji,
  title,
  accessibilitySummary,
  onPress,
  children,
  testID,
}: PrivateCardProps) {
  const c = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${accessibilitySummary}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minWidth: 0,
        minHeight: 100,
        padding: 13,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: c.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.07)",
        backgroundColor: c.dark
          ? "rgba(255,255,255,0.045)"
          : "rgba(0,0,0,0.03)",
        justifyContent: "space-between",
        gap: 8,
        opacity: pressed ? 0.72 : 1,
      })}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            flex: 1,
            minWidth: 0,
          }}
        >
          <Text style={{ fontSize: 16 }}>{emoji}</Text>
          <Text
            numberOfLines={1}
            style={{
              color: c.muted,
              fontSize: 13,
              fontWeight: "600",
              flexShrink: 1,
            }}
          >
            {title}
          </Text>
        </View>
        <ChevronRight size={15} color={c.muted} />
      </View>
      {children}
    </Pressable>
  );
}

/** Daily ratings on the 1–5 scale, oldest to newest, with the latest point marked. */
function Sparkline({ values }: SparklineProps) {
  const c = useColors();
  const w = 160,
    h = 26;
  if (values.length < 2) return null;
  const xy = values.map((v, i) => [
    (i / (values.length - 1)) * (w - 8) + 4,
    h - 4 - ((v - 1) / 4) * (h - 8),
  ]);
  const line = xy
    .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
  const [lx, ly] = xy[xy.length - 1];
  return (
    <Svg
      width="100%"
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
    >
      <Path
        d={`${line} L${lx.toFixed(1)} ${h} L${xy[0][0].toFixed(1)} ${h} Z`}
        fill={`${c.accent}24`}
      />
      <Path d={line} fill="none" stroke={c.accent} strokeWidth={2} />
      <Circle cx={lx} cy={ly} r={3} fill={c.accent} />
    </Svg>
  );
}

/** Your own check-ins: compact 2-up tile with this week's average and mini sparkline. */
export function CheckinsCard() {
  const c = useColors();
  const metrics = useMetrics();
  const entries = useMetricEntries();
  const metric = metrics.data?.[0];
  const mine = (entries.data ?? []).filter((e) => e.metricId === metric?.id);
  const summary = metricSummary(mine);
  const ratings = dailyRatings(mine);
  const days = Array.from({ length: 10 }, (_, i) =>
    dayKey(subDays(new Date(), 9 - i)),
  );
  const values = days
    .map((d) => ratings.get(d))
    .filter((v): v is number => v !== undefined);
  const now = summary.currentAverage;
  const before = summary.previousAverage;
  const hasTrend = before !== null && now !== null && Math.abs(now - before) >= 0.1;
  const summaryText = !metric
    ? "Track how you feel each day"
    : now === null
      ? `No ${metric.title.toLowerCase()} check-ins this week`
      : `${metric.title} ${now.toFixed(1)} avg this week${hasTrend ? ` · ${now > before! ? "up" : "down"} from ${before!.toFixed(1)}` : ""}`;

  return (
    <PrivateTile
      testID="profile-checkins"
      emoji={metric?.emoji ?? "⚡"}
      title="Check-ins"
      accessibilitySummary={summaryText}
      onPress={() => router.push("/metrics")}
    >
      {now !== null ? (
        <View style={{ gap: 4 }}>
          <View
            style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}
          >
            <Text
              style={{
                color: c.text,
                fontSize: 20,
                fontWeight: "700",
                fontVariant: ["tabular-nums"],
              }}
            >
              {now.toFixed(1)}
            </Text>
            <Text
              numberOfLines={1}
              style={{ color: c.muted, fontSize: 12, flexShrink: 1 }}
            >
              {hasTrend
                ? `${now > before! ? "↑" : "↓"} ${before!.toFixed(1)}`
                : `${metric?.title.toLowerCase() ?? "avg"}`}
            </Text>
          </View>
          <Sparkline values={values} />
        </View>
      ) : (
        <View style={{ gap: 4 }}>
          <Text
            numberOfLines={2}
            style={{ color: c.muted, fontSize: 13, lineHeight: 17 }}
          >
            {!metric
              ? "Track how you feel"
              : `No ${metric.title.toLowerCase()} yet this wk`}
          </Text>
          <Sparkline values={values} />
        </View>
      )}
    </PrivateTile>
  );
}

/** What your watch or Health app syncs, as a compact 2-up tile. */
export function HealthCard() {
  const c = useColors();
  const health = useHealth();
  const vitals = useHealthDailyMetrics();
  const sleep = useSleepScores();
  const apple = health.status?.connected;
  const garmin = health.garmin.status?.connected;
  const synced =
    health.status?.lastSyncCompletedAt ??
    health.garmin.status?.lastSyncCompletedAt;
  const lastNight = sleep.data?.scores[0];
  const asleepMinutes = lastNight ? Math.round(lastNight.asleepMinutes) : null;
  const resting = latestRecord(
    vitals.data?.metrics ?? [],
    "resting_heart_rate",
  );
  const sleepText =
    asleepMinutes !== null
      ? `${Math.floor(asleepMinutes / 60)}h ${asleepMinutes % 60}m`
      : null;
  const restingText = resting
    ? formatVitalValue(resting).replace(" bpm", "")
    : null;
  const syncedText = synced
    ? formatDistanceToNowStrict(new Date(synced), { addSuffix: true })
    : null;
  const provider = apple ? "Apple Health" : garmin ? "Garmin" : null;
  const summaryText = !provider
    ? "Connect Apple Health or Garmin"
    : [
        sleepText ? `Sleep ${sleepText}` : null,
        restingText ? `Resting HR ${restingText}` : null,
        `${provider}${syncedText ? ` synced ${syncedText}` : ""}`,
      ]
        .filter(Boolean)
        .join(", ");

  return (
    <PrivateTile
      testID="profile-health"
      emoji="⌚"
      title="Health"
      accessibilitySummary={summaryText}
      onPress={() => router.push("/health")}
    >
      {!provider ? (
        <Text
          numberOfLines={2}
          style={{ color: c.muted, fontSize: 13, lineHeight: 17 }}
        >
          Connect Apple Health or Garmin
        </Text>
      ) : sleepText ? (
        <View style={{ gap: 2 }}>
          <View
            style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}
          >
            <Text
              style={{
                color: c.text,
                fontSize: 20,
                fontWeight: "700",
                fontVariant: ["tabular-nums"],
              }}
            >
              {sleepText}
            </Text>
            <Text style={{ color: c.muted, fontSize: 12 }}>sleep</Text>
          </View>
          <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
            {restingText
              ? `RHR ${restingText} · ${syncedText ?? provider}`
              : syncedText
                ? `Synced ${syncedText}`
                : provider}
          </Text>
        </View>
      ) : restingText ? (
        <View style={{ gap: 2 }}>
          <View
            style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}
          >
            <Text
              style={{
                color: c.text,
                fontSize: 20,
                fontWeight: "700",
                fontVariant: ["tabular-nums"],
              }}
            >
              {restingText}
            </Text>
            <Text style={{ color: c.muted, fontSize: 12 }}>bpm</Text>
          </View>
          <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
            {syncedText ? `Synced ${syncedText}` : provider}
          </Text>
        </View>
      ) : (
        <View style={{ gap: 2 }}>
          <Text style={{ color: c.text, fontSize: 15, fontWeight: "600" }}>
            {provider}
          </Text>
          <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
            {syncedText ? `Synced ${syncedText}` : "Connected"}
          </Text>
        </View>
      )}
    </PrivateTile>
  );
}
