import { ChevronDown, ChevronUp, ChevronRight } from "lucide-react-native";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  useReducedMotion,
} from "react-native-reanimated";
import { Text } from "@/components/typography/Text";
import { format } from "date-fns";
import { dayKey, dateLabel } from "@/core/dates";
import { Button, Copy, Heading, s, useColors } from "@/components/ui";
import { activityColor, buildHeatmap, todayScrollOffset } from "./grid-model";
import type { GridWeek, HeatmapProps } from "./grid-types";
import { StreakExplainer } from "./StreakExplainer";
const CELL = 20;
export const Heatmap = memo(function Heatmap(props: HeatmapProps) {
  const c = useColors();
  const reducedMotion = useReducedMotion();
  const gap = props.compact ? 2 : 6;
  const columnWidth = CELL + gap;
  const showWeekCompletion = Boolean(props.plan);
  const todayColor = props.unified ? c.text : "#FF0000";
  const selectedColor = props.unified ? c.accent : "#0066FF";
  const model = useMemo(
    () => buildHeatmap(props),
    [
      props.activities,
      props.entries,
      props.plan,
      props.startDate,
      props.endDate,
      props.premium,
    ],
  );
  const [legendExpanded, setLegendExpanded] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [explaining, setExplaining] = useState(false);
  const list = useRef<FlatList<GridWeek>>(null);
  const userScrolled = useRef(false);
  const todayIndex = Math.max(
    0,
    model.weeks.findIndex((w) => w.days.some((d) => d.today)),
  );
  const current = model.weeks
    .flatMap((w) => w.days)
    .find((d) => d.key === selected);
  const [listWidth, setListWidth] = useState(0);

  const scrollToToday = useCallback(
    (animated: boolean) => {
      if (listWidth <= 0 || model.weeks.length === 0) return;
      const offset = todayScrollOffset(
        todayIndex,
        model.weeks.length,
        columnWidth,
        listWidth,
      );
      list.current?.scrollToOffset({ offset, animated });
    },
    [listWidth, todayIndex, model.weeks.length, columnWidth],
  );

  // Reset user scroll override when dataset/plan changes so today stays in view.
  useEffect(() => {
    userScrolled.current = false;
  }, [props.plan?.id, model.weeks.length, todayIndex]);

  useEffect(() => {
    if (userScrolled.current || listWidth <= 0) return;
    const frame = requestAnimationFrame(() => scrollToToday(false));
    return () => cancelAnimationFrame(frame);
  }, [scrollToToday, listWidth, props.plan?.id]);

  return (
    <View testID={props.testID ?? "activity-heatmap"} style={{ gap: 12 }}>
      {!props.compact && (
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Copy muted>
              {format(model.startDate, "MMM yyyy")} —{" "}
              {format(model.endDate, "MMM yyyy")}
            </Copy>
          </View>
          <Button
            secondary
            onPress={() => {
              setSelected(dayKey(new Date()));
              scrollToToday(true);
            }}
          >
            Today
          </Button>
        </View>
      )}
      <View
        style={[
          s.row,
          { alignItems: "flex-start", gap: props.compact ? 8 : 12 },
        ]}
      >
        <View
          style={{
            gap,
            paddingTop: 18 + gap,
            paddingRight: props.compact ? 2 : 6,
          }}
        >
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
            <Text
              key={day}
              style={{
                height: CELL,
                fontSize: 10,
                lineHeight: CELL,
                color: c.text,
              }}
            >
              {day}
            </Text>
          ))}
        </View>
        <FlatList
          ref={list}
          horizontal
          style={{ flex: 1 }}
          data={model.weeks}
          keyExtractor={(w) => w.key}
          onLayout={(e) => setListWidth(e.nativeEvent.layout.width)}
          onContentSizeChange={() => {
            if (!userScrolled.current) scrollToToday(false);
          }}
          onScrollBeginDrag={() => {
            userScrolled.current = true;
          }}
          getItemLayout={(_, i) => ({
            length: columnWidth,
            offset: columnWidth * i,
            index: i,
          })}
          initialNumToRender={28}
          maxToRenderPerBatch={20}
          windowSize={5}
          showsHorizontalScrollIndicator={false}
          renderItem={({ item: week }) => (
            <View style={{ width: columnWidth, gap }}>
              <Text style={{ height: 18, fontSize: 10, color: c.muted }}>
                {week.date.getDate() <= 7 ? format(week.date, "MMM") : ""}
              </Text>
              {week.days.map((day) => (
                <Pressable
                  key={day.key}
                  testID={`grid-day-${day.key}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${dateLabel(day.date)}, ${day.entries.length} activities${day.paused ? ", paused" : ""}${day.today ? ", today" : ""}`}
                  accessibilityState={{ selected: day.key === selected }}
                  onPress={() => setSelected(day.key)}
                  style={{
                    height: CELL,
                    width: CELL,
                    borderRadius: 4,
                    overflow: "hidden",
                    backgroundColor: day.paused
                      ? c.dark
                        ? "#422006"
                        : "#fef3c7"
                      : c.dark
                        ? "#242424"
                        : "#ebedf0",
                    position: "relative",
                  }}
                >
                  {day.segments.slice(0, 4).map((segment, i) => {
                    const count = Math.min(day.segments.length, 4);
                    const half = (CELL - 1) / 2;
                    return (
                      <View
                        key={segment.entryId}
                        style={{
                          position: "absolute",
                          left: count === 1 || i % 2 === 0 ? 0 : half + 1,
                          top: count <= 2 || i < 2 ? 0 : half + 1,
                          width:
                            count === 1 || (count === 3 && i === 2)
                              ? CELL
                              : half,
                          height: count <= 2 ? CELL : half,
                          backgroundColor: activityColor(
                            props.activities.findIndex(
                              (a) => a.id === segment.activity.id,
                            ),
                            segment.intensity,
                            segment.activity.colorHex,
                            c.dark,
                          ),
                        }}
                      />
                    );
                  })}
                  {(day.paused || day.today || day.key === selected) && (
                    <View
                      pointerEvents="none"
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        borderRadius: 4,
                        borderWidth:
                          day.today || day.key === selected ? (props.unified ? 1.5 : 2) : 1.5,
                        borderColor:
                          day.key === selected
                            ? selectedColor
                            : day.today
                              ? todayColor
                              : c.dark
                                ? "#FBBF24"
                                : "#F59E0B",
                        borderStyle:
                          day.paused && !day.today && day.key !== selected
                            ? "dashed"
                            : "solid",
                      }}
                    />
                  )}
                </Pressable>
              ))}
              {/* Full week: 🔥. One session short: a small faded flame, the streak held.
                  Tapping it explains the streak. */}
              {showWeekCompletion && (
                <Pressable
                  accessibilityRole={props.plan ? "button" : undefined}
                  accessibilityLabel={`${
                    week.completed
                      ? "Week completed"
                      : week.held
                        ? "One session short, streak held"
                        : "Week incomplete"
                  }${props.plan ? ". How streaks work" : ""}`}
                  disabled={!props.plan || !(week.completed || week.held)}
                  hitSlop={{ top: 6, bottom: 14 }}
                  onPress={() => setExplaining(true)}
                >
                  <Text
                    style={{
                      width: CELL,
                      height: 24,
                      fontSize: week.held ? 12 : 18,
                      lineHeight: 24,
                      textAlign: "center",
                      opacity: week.held ? 0.45 : 1,
                    }}
                  >
                    {week.completed || week.held ? "🔥" : ""}
                  </Text>
                </Pressable>
              )}
            </View>
          )}
        />
        {props.compact && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scroll to current week"
            onPress={() => scrollToToday(true)}
            style={{
              position: "absolute",
              right: 0,
              top: "50%",
              marginTop: -12,
              width: 28,
              height: 28,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: c.border,
              backgroundColor: c.card,
              alignItems: "center",
              justifyContent: "center",
              opacity: 0.9,
            }}
          >
            <ChevronRight size={18} color={c.muted} />
          </Pressable>
        )}
      </View>
      {explaining && props.plan && (
        <StreakExplainer plan={props.plan} onClose={() => setExplaining(false)} />
      )}
      {model.historyLimited && (
        <Copy muted>
          Showing the last 180 days. Full history is available with Plus.
        </Copy>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: legendExpanded }}
        onPress={() => setLegendExpanded(!legendExpanded)}
        style={[
          s.row,
          {
            minHeight: props.compact ? 32 : 44,
            gap: props.compact ? 6 : 10,
          },
        ]}
      >
        {legendExpanded ? (
          <ChevronUp
            color={props.compact ? c.muted : c.text}
            size={props.compact ? 16 : 25}
          />
        ) : (
          <ChevronDown
            color={props.compact ? c.muted : c.text}
            size={props.compact ? 16 : 25}
          />
        )}
        {props.compact ? (
          <Text style={{ fontSize: 13, fontWeight: "600", color: c.muted }}>
            Legend ({props.activities.length})
          </Text>
        ) : (
          <Heading>Legend</Heading>
        )}
      </Pressable>
      {legendExpanded && (
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(180)}
          exiting={reducedMotion ? undefined : FadeOut.duration(120)}
          style={{ gap: props.compact ? 8 : 12 }}
        >
          <View style={s.row}>
            <View
              style={{
                width: 14,
                height: 14,
                borderRadius: 3,
                borderWidth: 1.5,
                borderColor: todayColor,
              }}
            />
            <View
              style={{
                width: 14,
                height: 14,
                borderRadius: 3,
                borderWidth: 1.5,
                borderColor: selectedColor,
              }}
            />
            <Text style={{ fontSize: 13, color: c.muted }}>
              Today / Selected
            </Text>
          </View>
          {!!props.plan?.pauseHistory?.length && <Copy>▧ Paused</Copy>}
          {props.activities.map((activity, index) => (
            <Animated.View
              key={activity.id}
              entering={
                reducedMotion
                  ? undefined
                  : FadeInDown.delay(Math.min(index, 8) * 24).duration(180)
              }
            >
              <Pressable
                onPress={() => props.onActivityPress?.(activity)}
                accessibilityRole={props.onActivityPress ? "button" : undefined}
                style={[s.row, { minHeight: props.compact ? 32 : 44 }]}
              >
                <View style={{ flexDirection: "row", borderRadius: 3, overflow: "hidden" }}>
                  {[0, 1, 2, 3, 4].map((level) => (
                    <View
                      key={level}
                      style={{
                        width: props.compact ? 12 : 16,
                        height: props.compact ? 12 : 16,
                        backgroundColor: activityColor(
                          index,
                          level,
                          activity.colorHex,
                          c.dark,
                        ),
                      }}
                    />
                  ))}
                </View>
                <Text style={{ fontSize: 13, color: c.text }}>
                  {activity.emoji} {activity.title}
                </Text>
              </Pressable>
            </Animated.View>
          ))}
        </Animated.View>
      )}
      {current && (
        <Animated.View
          key={current.key}
          testID="grid-day-details"
          entering={reducedMotion ? undefined : FadeInDown.duration(180)}
          exiting={reducedMotion ? undefined : FadeOut.duration(120)}
          style={{
            gap: 10,
            padding: 14,
            backgroundColor: c.bg,
            borderRadius: 14,
          }}
        >
          <Heading>{dateLabel(current.date)}</Heading>
          {current.paused && <Copy>Plan paused on this day</Copy>}
          {current.entries.length === 0 ? (
            <Copy muted>No activities recorded for this date.</Copy>
          ) : (
            current.entries.map((entry) => {
              const activity = props.activities.find(
                (a) => a.id === entry.activityId,
              );
              return (
                <Pressable
                  key={entry.id}
                  onPress={() => props.onEntryPress?.(entry)}
                  accessibilityRole={props.onEntryPress ? "button" : undefined}
                >
                  <Copy>
                    {activity?.emoji} {activity?.title} · {entry.quantity}{" "}
                    {activity?.measure}
                    {entry.difficulty ? ` · ${entry.difficulty}` : ""}
                  </Copy>
                </Pressable>
              );
            })
          )}
        </Animated.View>
      )}
    </View>
  );
});
