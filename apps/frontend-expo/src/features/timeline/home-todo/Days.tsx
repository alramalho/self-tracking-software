import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Check, ChevronRight } from "lucide-react-native";
import { Text } from "@/components/typography/Text";
import { useColors } from "@/components/ui";
import { tileRows } from "@tsw/prisma/home-todo";
import { dayNumber, longDate, unitLabel, weekday } from "@/features/onboarding/design/format";
import type { HomeDayDetailProps, HomeDayTileProps, HomeItemRowProps, HomeTileItemProps, TwoWeeksProps } from "./types";

// Day tiles and a day's rows, shared by the homepage and each plan's page.
const GREEN = "#22c55e";
/** One thing on a day tile: done as a green square with a tick, planned with its amount, an open slot dashed. */
function TileItem({ item }: HomeTileItemProps) {
  const c = useColors();
  if (item.kind === "done")
    return (
      <View style={{ backgroundColor: c.dark ? "#14532d" : "#dcfce7", borderRadius: 5, paddingHorizontal: 2, paddingVertical: 2 }}>
        <Text style={{ fontSize: 11, lineHeight: 14 }}>{item.emoji}</Text>
        <Text style={{ position: "absolute", top: -5, right: -3, color: GREEN, fontSize: 10, fontWeight: "800" }}>✓</Text>
      </View>
    );
  if (item.kind === "flexible")
    return (
      <View style={{ borderWidth: 1, borderStyle: "dashed", borderColor: c.muted, borderRadius: 5, paddingHorizontal: 1, paddingVertical: 1 }}>
        <Text style={{ fontSize: 11, lineHeight: 14 }}>{item.emoji}</Text>
      </View>
    );
  return (
    <Text numberOfLines={1} style={{ color: c.text, fontSize: 11, lineHeight: 15 }}>
      <Text style={{ fontSize: 12 }}>{item.emoji}</Text>
      {item.quantity ? ` ${item.quantity}` : ""}
    </Text>
  );
}

function DayTile({ day, selected, onPress, testPrefix }: HomeDayTileProps) {
  const c = useColors();
  const { rows, hidden } = tileRows(day.items);
  return (
    <Pressable
      testID={`${testPrefix}-${day.key}`}
      accessibilityRole="button"
      accessibilityLabel={`${longDate(day.key)}, ${day.items.length ? `${day.items.length} planned` : "nothing planned"}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 84,
        alignItems: "center",
        paddingVertical: 6,
        paddingHorizontal: 1,
        gap: 3,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: selected ? c.selectedBorder : day.isToday ? `${c.accent}55` : c.border,
        backgroundColor: selected ? c.selectedBg : c.card,
        opacity: day.isPast ? 0.55 : 1,
      }}
    >
      <Text style={{ color: day.isToday ? c.accent : c.muted, fontSize: 10 }}>{weekday(day.key).toUpperCase()}</Text>
      <Text style={{ color: day.isToday ? c.accent : c.text, fontSize: 14, fontWeight: "700", marginTop: -2, marginBottom: 2 }}>
        {dayNumber(day.key)}
      </Text>
      {rows.map((row) => (
        <View key={row[0].id} style={{ flexDirection: "row", gap: 2 }}>
          {row.map((item) => (
            <TileItem key={item.id} item={item} />
          ))}
        </View>
      ))}
      {hidden > 0 && <Text style={{ color: c.muted, fontSize: 10, lineHeight: 12, fontWeight: "600" }}>+{hidden}</Text>}
    </Pressable>
  );
}

function ItemRow({ item, canLog, logDate }: HomeItemRowProps) {
  const c = useColors();
  const amount = item.quantity ? ` · ${item.quantity} ${unitLabel(item.measure ?? "", item.quantity)}` : "";
  const fact =
    item.kind === "done"
      ? "Done"
      : item.kind === "flexible"
        ? `Any day works${item.remaining ? ` · ${item.remaining} left ${item.week ? "next week" : "this week"}` : ""}`
        : `${item.time ? `${item.time} · ` : ""}${item.planGoal}`;
  const openSession = () => router.push(`/session/${encodeURIComponent(item.sessionId!)}` as never);
  const openPlan = () => router.push({ pathname: "/(tabs)/plans", params: { selectedPlan: item.planId } });
  const log = () =>
    router.push({ pathname: "/(tabs)/add", params: { ...(item.anyActivity ? {} : { activityId: item.activityId }), date: logDate.toISOString() } });
  const loggable = canLog && item.kind !== "done";
  return (
    <Pressable
      testID={`home-item-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}${amount}. ${fact}`}
      onPress={item.sessionId && item.kind !== "done" ? openSession : loggable ? log : openPlan}
      style={({ pressed }) => ({
        minHeight: 56,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 8,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text style={{ width: 32, textAlign: "center", fontSize: 22 }}>{item.emoji}</Text>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} style={{ color: c.text, fontSize: 15, fontWeight: "600" }}>
          {item.title}
          {amount}
        </Text>
        <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13 }}>
          {fact}
        </Text>
      </View>
      {item.kind === "done" ? (
        <Check size={20} color={GREEN} strokeWidth={3} />
      ) : (
        <ChevronRight size={18} color={c.muted} />
      )}
    </Pressable>
  );
}

export function DayDetail({ day, todayKey, testID = "home-day-detail", children }: HomeDayDetailProps) {
  const c = useColors();
  const canLog = day.key <= todayKey;
  // Logging a past day keeps its date; today logs at the current time.
  const logDate = day.key === todayKey ? new Date() : new Date(`${day.key}T12:00:00`);
  return (
    <View testID={testID} style={{ gap: 4, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18, backgroundColor: c.soft }}>
      <Text style={{ color: c.text, fontSize: 16, fontWeight: "700", paddingVertical: 4 }}>
        {day.isToday ? "Today" : longDate(day.key)}
      </Text>
      {day.items.length ? (
        day.items.map((item) => <ItemRow key={item.id} item={item} canLog={canLog} logDate={logDate} />)
      ) : (
        <Text style={{ color: c.muted, fontSize: 14, paddingBottom: 4 }}>Nothing planned. A free day.</Text>
      )}
      {children}
    </View>
  );
}

/** This week over next, Sunday first, no titles: the same tiles on the homepage and a plan's page. */
export function TwoWeeks({ weeks, selectedKey, onSelect, testPrefix = "home-day" }: TwoWeeksProps) {
  return (
    <View style={{ gap: 5 }}>
      {weeks.map((days, index) => (
        <View key={index} style={{ flexDirection: "row", gap: 5 }}>
          {days.map((d) => (
            <DayTile key={d.key} day={d} selected={d.key === selectedKey} onPress={() => onSelect(d.key)} testPrefix={testPrefix} />
          ))}
        </View>
      ))}
    </View>
  );
}
