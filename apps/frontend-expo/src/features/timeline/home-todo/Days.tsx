import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { router } from "expo-router";
import { Check, ChevronDown, ChevronRight, ChevronUp } from "lucide-react-native";
import { Text } from "@/components/typography/Text";
import { useColors } from "@/components/ui";
import { tileRows, weeksRangeLabel } from "@tsw/prisma/home-todo";
import { dayNumber, longDate, unitLabel, weekday } from "@/features/onboarding/design/format";
import type { HomeDayDetailProps, HomeDayTileProps, HomeItemRowProps, HomeTileItemProps, TwoWeeksProps } from "./types";

// Fixed row metrics keep week snapping exact so two full week rows fill the viewport with zero clipping.
const WEEK_ROW_HEIGHT = 104;
const WEEK_ROW_GAP = 6;
const WEEK_ROW_STEP = WEEK_ROW_HEIGHT + WEEK_ROW_GAP;
const WEEK_VIEWPORT_HEIGHT = WEEK_ROW_HEIGHT * 2 + WEEK_ROW_GAP;

// Day tiles and a day's rows, shared by the homepage and each plan's page.
const GREEN = "#22c55e";
/** One thing on a day tile: done as a green square with a tick, planned with its amount, an open slot dashed. */
function TileItem({ item }: HomeTileItemProps) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const wideWeb = Platform.OS === "web" && width >= 640;
  const fontSize = wideWeb ? 13 : 11;
  const lineHeight = wideWeb ? 15 : 14;
  if (item.kind === "done")
    return (
      <View style={{ backgroundColor: c.dark ? "#14532d" : "#dcfce7", borderRadius: 5, paddingHorizontal: wideWeb ? 4 : 2, paddingVertical: 1 }}>
        <Text style={{ fontSize, lineHeight }}>{item.emoji}</Text>
        <Text style={{ position: "absolute", top: -5, right: -3, color: GREEN, fontSize: 10, fontWeight: "800" }}>✓</Text>
      </View>
    );
  if (item.kind === "flexible")
    return (
      <View style={{ borderWidth: 1, borderStyle: "dashed", borderColor: c.muted, borderRadius: 5, paddingHorizontal: wideWeb ? 4 : 1, paddingVertical: 0 }}>
        <Text style={{ fontSize, lineHeight }}>{item.emoji}</Text>
      </View>
    );
  return (
    <Text numberOfLines={1} style={{ color: c.text, fontSize: wideWeb ? 12 : 11, lineHeight }}>
      <Text style={{ fontSize: wideWeb ? 13 : 12 }}>{item.emoji}</Text>
      {item.quantity ? ` ${item.quantity}` : ""}
    </Text>
  );
}

function DayTile({ day, selected, onPress, testPrefix }: HomeDayTileProps) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const wideWeb = Platform.OS === "web" && width >= 640;
  const { rows, hidden } = tileRows(day.items);
  const blocked = day.blocked;
  const mutedBlocked = !!blocked?.allPlans && !day.isToday;
  const a11ySummary = blocked
    ? `unavailable, ${blocked.label}`
    : day.items.length
      ? `${day.items.length} planned`
      : "nothing planned";
  return (
    <Pressable
      testID={`${testPrefix}-${day.key}`}
      accessibilityRole="button"
      accessibilityLabel={`${longDate(day.key)}, ${a11ySummary}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        flex: 1,
        minWidth: 0,
        height: WEEK_ROW_HEIGHT,
        overflow: "hidden",
        alignItems: "center",
        paddingVertical: 6,
        paddingHorizontal: wideWeb ? 4 : 2,
        gap: 2,
        borderRadius: wideWeb ? 12 : 8,
        borderWidth: 1,
        borderStyle: blocked ? "dashed" : "solid",
        borderColor: selected ? c.selectedBorder : day.isToday ? `${c.accent}55` : c.border,
        backgroundColor: selected ? c.selectedBg : blocked ? c.soft : c.card,
        opacity: day.isPast && !selected ? 0.6 : 1,
      }}
    >
      <Text style={{ color: day.isToday ? c.accent : c.muted, fontSize: wideWeb ? 11 : 10, lineHeight: 12, fontWeight: wideWeb ? "500" : "400" }}>
        {weekday(day.key).toUpperCase()}
      </Text>
      <Text
        style={{
          color: day.isToday ? c.accent : mutedBlocked ? c.muted : c.text,
          fontSize: wideWeb ? 15 : 14,
          lineHeight: 17,
          fontWeight: "700",
          marginBottom: 2,
        }}
      >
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
      {blocked && rows.length < 3 && (
        <Text
          numberOfLines={rows.length === 0 ? 2 : 1}
          style={{
            color: c.muted,
            fontSize: 9,
            lineHeight: 11,
            fontWeight: "600",
            textAlign: "center",
            marginTop: rows.length === 0 ? 4 : 1,
          }}
        >
          {blocked.label}
        </Text>
      )}
    </Pressable>
  );
}

function ItemRow({ item, canLog, logDate }: HomeItemRowProps) {
  const c = useColors();
  const amount = item.quantity ? ` · ${item.quantity} ${unitLabel(item.measure ?? "", item.quantity)}` : "";
  const baseFact =
    item.kind === "done"
      ? "Done"
      : item.kind === "flexible"
        ? `Any day works${item.remaining ? ` · ${item.remaining} left ${item.week ? "next week" : "this week"}` : ""}`
        : `${item.time ? `${item.time} · ` : ""}${item.planGoal}`;
  const fact = item.conflictLabel && item.kind !== "done" ? `Conflicts with ${item.conflictLabel} · ${baseFact}` : baseFact;
  const openSession = () => router.push(`/session/${encodeURIComponent(item.sessionId!)}` as never);
  const openPlan = () => router.push({ pathname: "/(tabs)/plans", params: { selectedPlan: item.planId } });
  const log = () =>
    router.push({ pathname: "/(tabs)/plans", params: { ...(item.anyActivity ? {} : { activityId: item.activityId }), date: logDate.toISOString() } });
  const loggable = canLog && item.kind !== "done";
  return (
    <Pressable
      testID={`home-item-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}${amount}. ${fact}`}
      onPress={item.sessionId && item.kind !== "done" ? openSession : loggable ? log : openPlan}
      style={({ pressed }) => ({
        minHeight: 52,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 6,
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

export function DayDetail({
  day,
  todayKey,
  testID = "home-day-detail",
  onClearUnavailable,
  clearingBlockId,
  children,
}: HomeDayDetailProps) {
  const c = useColors();
  const canLog = day.key <= todayKey;
  // Logging a past day keeps its date; today logs at the current time.
  const logDate = day.key === todayKey ? new Date() : new Date(`${day.key}T12:00:00`);
  return (
    <View testID={testID} style={{ gap: 4, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18, backgroundColor: c.soft }}>
      <Text style={{ color: c.text, fontSize: 16, fontWeight: "700", paddingVertical: 4 }}>
        {day.isToday ? "Today" : longDate(day.key)}
      </Text>
      {day.blocked && (
        <View testID="day-blocked-banner" style={{ gap: 6, paddingBottom: 4 }}>
          {day.blocked.blocks.map((block) => {
            const busy = clearingBlockId === block.id;
            return (
              <View
                key={block.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderStyle: "dashed",
                  borderColor: c.border,
                  backgroundColor: c.card,
                }}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <Text numberOfLines={1} style={{ color: c.text, fontSize: 14, fontWeight: "600" }}>
                    Unavailable · {block.label}
                  </Text>
                  <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
                    {block.planIds === "all" ? "All plans · nothing allocated here" : "Selected plans"}
                  </Text>
                </View>
                {onClearUnavailable && (
                  <Pressable
                    testID={`clear-unavailable-${block.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove unavailable note ${block.label}`}
                    disabled={busy}
                    onPress={() => onClearUnavailable(block.id)}
                    style={({ pressed }) => ({
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 8,
                      opacity: busy ? 0.45 : pressed ? 0.6 : 1,
                    })}
                  >
                    <Text style={{ color: c.muted, fontSize: 13, fontWeight: "600" }}>
                      {busy ? "Clearing…" : "Clear"}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      )}
      {day.items.length ? (
        day.items.map((item) => <ItemRow key={item.id} item={item} canLog={canLog} logDate={logDate} />)
      ) : (
        <Text style={{ color: c.muted, fontSize: 14, paddingBottom: 4 }}>
          {day.blocked
            ? "Nothing scheduled here — your week rebalanced around this day."
            : day.isPast
              ? "Nothing logged."
              : "Nothing planned. A free day."}
        </Text>
      )}
      {children}
    </View>
  );
}

/** Two visible weeks (Sunday first) that scroll up into past weeks and snap cleanly to whole week rows. */
export function TwoWeeks({ weeks, selectedKey, onSelect, testPrefix = "home-day", todayKey, header, resetKey }: TwoWeeksProps) {
  const c = useColors();
  const reducedMotion = useReducedMotion();
  const scrollable = weeks.length > 2;
  const maxTopIndex = Math.max(0, weeks.length - 2);
  const [topIndex, setTopIndex] = useState(maxTopIndex);
  const scrollRef = useRef<ScrollView>(null);
  const pinnedToCurrentRef = useRef(true);

  const jumpTo = useCallback((index: number, animated: boolean) => {
    scrollRef.current?.scrollTo({ y: index * WEEK_ROW_STEP, animated: animated && !reducedMotion });
  }, [reducedMotion]);

  useEffect(() => {
    pinnedToCurrentRef.current = true;
    setTopIndex(maxTopIndex);
  }, [resetKey]);

  useEffect(() => {
    if (!scrollable) return;
    if (pinnedToCurrentRef.current) {
      setTopIndex(maxTopIndex);
      const frame = requestAnimationFrame(() => jumpTo(maxTopIndex, false));
      return () => cancelAnimationFrame(frame);
    }
    if (topIndex > maxTopIndex) {
      pinnedToCurrentRef.current = true;
      setTopIndex(maxTopIndex);
      const frame = requestAnimationFrame(() => jumpTo(maxTopIndex, false));
      return () => cancelAnimationFrame(frame);
    }
  }, [scrollable, maxTopIndex, resetKey, jumpTo]);

  const scrollToWeek = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(maxTopIndex, nextIndex));
      pinnedToCurrentRef.current = clamped === maxTopIndex;
      setTopIndex(clamped);
      jumpTo(clamped, true);
    },
    [maxTopIndex, jumpTo],
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = event.nativeEvent.contentOffset.y;
      const next = Math.max(0, Math.min(maxTopIndex, Math.round(y / WEEK_ROW_STEP)));
      pinnedToCurrentRef.current = next === maxTopIndex;
      setTopIndex((prev) => (prev === next ? prev : next));
    },
    [maxTopIndex],
  );

  if (!scrollable) {
    return (
      <View style={{ gap: WEEK_ROW_GAP }}>
        {header}
        {weeks.map((days, index) => (
          <View key={days[0]?.key ?? index} style={{ flexDirection: "row", gap: WEEK_ROW_GAP }}>
            {days.map((d) => (
              <DayTile key={d.key} day={d} selected={d.key === selectedKey} onPress={() => onSelect(d.key)} testPrefix={testPrefix} />
            ))}
          </View>
        ))}
      </View>
    );
  }

  const visibleWeeks = weeks.slice(topIndex, topIndex + 2);
  const rangeLabel = weeksRangeLabel(visibleWeeks, todayKey);
  const showingPast = topIndex < maxTopIndex;
  const webScrollerStyle =
    Platform.OS === "web"
      ? ({ scrollSnapType: "y mandatory", overscrollBehaviorY: "auto", scrollbarWidth: "none" } as Record<string, string>)
      : undefined;

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
          {header}
          <Text testID={`${testPrefix}-range`} style={{ color: c.muted, fontSize: 12, fontWeight: "500" }}>
            {rangeLabel}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {showingPast && (
            <Pressable
              testID={`${testPrefix}-jump-today`}
              accessibilityRole="button"
              accessibilityLabel="Jump to today"
              onPress={() => {
                scrollToWeek(maxTopIndex);
                if (todayKey) onSelect(todayKey);
              }}
              style={({ pressed }) => ({
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 6,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Text style={{ color: c.accent, fontSize: 12, fontWeight: "600" }}>Today</Text>
            </Pressable>
          )}
          <Pressable
            testID={`${testPrefix}-prev-week`}
            accessibilityRole="button"
            accessibilityLabel="Previous week"
            disabled={topIndex <= 0}
            onPress={() => scrollToWeek(topIndex - 1)}
            style={({ pressed }) => ({
              width: 28,
              height: 28,
              borderRadius: 6,
              alignItems: "center",
              justifyContent: "center",
              opacity: topIndex <= 0 ? 0.3 : pressed ? 0.6 : 1,
            })}
          >
            <ChevronUp size={16} color={c.muted} />
          </Pressable>
          <Pressable
            testID={`${testPrefix}-next-week`}
            accessibilityRole="button"
            accessibilityLabel="Next week"
            disabled={topIndex >= maxTopIndex}
            onPress={() => scrollToWeek(topIndex + 1)}
            style={({ pressed }) => ({
              width: 28,
              height: 28,
              borderRadius: 6,
              alignItems: "center",
              justifyContent: "center",
              opacity: topIndex >= maxTopIndex ? 0.3 : pressed ? 0.6 : 1,
            })}
          >
            <ChevronDown size={16} color={c.muted} />
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        testID={`${testPrefix}-weeks-scroller`}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        bounces={false}
        snapToInterval={WEEK_ROW_STEP}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onLayout={() => {
          if (pinnedToCurrentRef.current) jumpTo(maxTopIndex, false);
        }}
        onScroll={handleScroll}
        style={[{ height: WEEK_VIEWPORT_HEIGHT }, webScrollerStyle as never]}
        contentContainerStyle={{ gap: WEEK_ROW_GAP }}
      >
        {weeks.map((days, index) => (
          <View
            key={days[0]?.key ?? index}
            testID={`${testPrefix}-week-${index}`}
            style={[
              { flexDirection: "row", height: WEEK_ROW_HEIGHT, gap: WEEK_ROW_GAP },
              Platform.OS === "web" && index <= maxTopIndex ? ({ scrollSnapAlign: "start" } as never) : undefined,
            ]}
          >
            {days.map((d) => (
              <DayTile key={d.key} day={d} selected={d.key === selectedKey} onPress={() => onSelect(d.key)} testPrefix={testPrefix} />
            ))}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
