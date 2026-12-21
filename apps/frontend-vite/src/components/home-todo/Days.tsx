import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check, ChevronDown, ChevronRight, ChevronUp } from "lucide-react";
import { dayNumber, longDate, unitLabel, weekday } from "@tsw/prisma/follow-through/session-format";
import { tileRows, weeksRangeLabel } from "@tsw/prisma/home-todo";
import { useThemeColors } from "@/hooks/useThemeColors";
import { cn } from "@/lib/utils";
import type { HomeDayDetailProps, HomeDayTileProps, HomeItemRowProps, HomeTileItemProps, TwoWeeksProps } from "./types";

// Fixed row metrics keep week snapping exact so two full week rows fill the viewport with zero clipping.
const WEEK_ROW_HEIGHT = 104;
const WEEK_ROW_GAP = 6;
const WEEK_ROW_STEP = WEEK_ROW_HEIGHT + WEEK_ROW_GAP;
const WEEK_VIEWPORT_HEIGHT = WEEK_ROW_HEIGHT * 2 + WEEK_ROW_GAP;

// Day tiles and a day's rows, shared by the homepage and each plan's page. Same as the iPhone app.
/** One thing on a day tile: done as a green square with a tick, planned with its amount, an open slot dashed. */
function TileItem({ item }: HomeTileItemProps) {
  if (item.kind === "done")
    return (
      <span className="relative rounded-[5px] bg-green-100 px-0.5 py-px text-[11px] leading-[14px] sm:px-1 sm:text-[13px] sm:leading-[15px] dark:bg-green-900">
        {item.emoji}
        <span className="absolute -right-[3px] -top-1.5 text-[10px] font-extrabold text-green-500">✓</span>
      </span>
    );
  if (item.kind === "flexible")
    return (
      <span className="rounded-[5px] border border-dashed border-muted-foreground px-px py-0 text-[11px] leading-[14px] sm:px-1 sm:text-[13px] sm:leading-[15px]">
        {item.emoji}
      </span>
    );
  return (
    <span className="truncate text-[11px] leading-[14px] sm:text-xs sm:leading-[15px]">
      <span className="text-xs sm:text-[13px]">{item.emoji}</span>
      {item.quantity ? ` ${item.quantity}` : ""}
    </span>
  );
}

function DayTile({ day, selected, onClick, testPrefix }: HomeDayTileProps) {
  const theme = useThemeColors();
  const { rows, hidden } = tileRows(day.items);
  const blocked = day.blocked;
  const mutedBlocked = !!blocked?.allPlans && !day.isToday;
  const a11ySummary = blocked
    ? `unavailable, ${blocked.label}`
    : day.items.length
      ? `${day.items.length} planned`
      : "nothing planned";
  return (
    <button
      type="button"
      data-testid={`${testPrefix}-${day.key}`}
      aria-label={`${longDate(day.key)}, ${a11ySummary}`}
      aria-pressed={selected}
      onClick={onClick}
      style={{ height: WEEK_ROW_HEIGHT }}
      className={cn(
        "flex min-w-0 flex-1 flex-col items-center gap-[2px] overflow-hidden rounded-lg border px-0.5 py-1.5 transition-colors sm:rounded-xl sm:px-1",
        blocked && "border-dashed",
        selected
          ? cn(theme.brightBorder, theme.veryFadedBg)
          : blocked
            ? "border-border bg-muted/60 hover:bg-muted/80"
            : "border-border bg-card hover:bg-muted/40",
        day.isPast && !selected && "opacity-60",
      )}
    >
      <span className={cn("text-[10px] leading-[12px] sm:text-[11px] sm:font-medium", day.isToday ? theme.text : "text-muted-foreground")}>
        {weekday(day.key).toUpperCase()}
      </span>
      <span className={cn("mb-0.5 text-sm font-bold leading-[17px] sm:text-[15px]", day.isToday ? theme.text : mutedBlocked && "text-muted-foreground")}>
        {dayNumber(day.key)}
      </span>
      {rows.map((row) => (
        <span key={row[0].id} className="flex gap-0.5">
          {row.map((item) => (
            <TileItem key={item.id} item={item} />
          ))}
        </span>
      ))}
      {hidden > 0 && <span className="text-[10px] font-semibold leading-3 text-muted-foreground">+{hidden}</span>}
      {blocked && rows.length < 3 && (
        <span
          className={cn(
            "w-full truncate text-center text-[9px] font-semibold leading-[11px] text-muted-foreground",
            rows.length === 0 ? "mt-1 line-clamp-2 whitespace-normal" : "mt-0.5",
          )}
        >
          {blocked.label}
        </span>
      )}
    </button>
  );
}

function ItemRow({ item, canLog }: HomeItemRowProps) {
  const navigate = useNavigate();
  const amount = item.quantity ? ` · ${item.quantity} ${unitLabel(item.measure ?? "", item.quantity)}` : "";
  const baseFact =
    item.kind === "done"
      ? "Done"
      : item.kind === "flexible"
        ? `Any day works${item.remaining ? ` · ${item.remaining} left ${item.week ? "next week" : "this week"}` : ""}`
        : item.planGoal;
  const fact = item.conflictLabel && item.kind !== "done" ? `Conflicts with ${item.conflictLabel} · ${baseFact}` : baseFact;
  const loggable = canLog && item.kind !== "done";
  return (
    <button
      type="button"
      data-testid={`home-item-${item.id}`}
      aria-label={`${item.title}${amount}. ${fact}`}
      onClick={() =>
        loggable
          ? navigate({ to: "/add", search: item.anyActivity ? {} : { activityId: item.activityId } })
          : navigate({ to: "/plans", search: { selectedPlan: item.planId } })
      }
      className="flex min-h-12 w-full items-center gap-3 rounded-xl px-1 py-1.5 text-left transition-opacity hover:opacity-80 active:opacity-60"
    >
      <span className="w-8 shrink-0 text-center text-[22px]">{item.emoji}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">
          {item.title}
          {amount}
        </span>
        <span className="block truncate text-[13px] text-muted-foreground">{fact}</span>
      </span>
      {item.kind === "done" ? (
        <Check className="h-5 w-5 shrink-0 text-green-500" strokeWidth={3} />
      ) : (
        <ChevronRight className="h-[18px] w-[18px] shrink-0 text-muted-foreground" />
      )}
    </button>
  );
}

export function DayDetail({
  day,
  todayKey,
  testId = "home-day-detail",
  onClearUnavailable,
  clearingBlockId,
  children,
}: HomeDayDetailProps) {
  return (
    <div data-testid={testId} className="flex flex-col gap-1 rounded-[18px] bg-muted/60 px-4 py-3">
      <p className="py-1 text-base font-bold">{day.isToday ? "Today" : longDate(day.key)}</p>
      {day.blocked && (
        <div data-testid="day-blocked-banner" className="flex flex-col gap-1.5 pb-1">
          {day.blocked.blocks.map((block) => {
            const busy = clearingBlockId === block.id;
            return (
              <div
                key={block.id}
                className="flex items-center justify-between gap-2.5 rounded-xl border border-dashed border-border bg-card px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">Unavailable · {block.label}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {block.planIds === "all" ? "All plans · nothing allocated here" : "Selected plans"}
                  </p>
                </div>
                {onClearUnavailable && (
                  <button
                    type="button"
                    data-testid={`clear-unavailable-${block.id}`}
                    aria-label={`Remove unavailable note ${block.label}`}
                    disabled={busy}
                    onClick={() => onClearUnavailable(block.id)}
                    className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-muted-foreground transition-opacity hover:opacity-70 disabled:opacity-45"
                  >
                    {busy ? "Clearing…" : "Clear"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {day.items.length ? (
        day.items.map((item) => <ItemRow key={item.id} item={item} canLog={day.key <= todayKey} />)
      ) : (
        <p className="pb-1 text-sm text-muted-foreground">
          {day.blocked
            ? "Nothing scheduled here — your week rebalanced around this day."
            : day.isPast
              ? "Nothing logged."
              : "Nothing planned. A free day."}
        </p>
      )}
      {children}
    </div>
  );
}

/** Two visible weeks (Sunday first) that scroll up into past weeks and snap cleanly to whole week rows. */
export function TwoWeeks({ weeks, selectedKey, onSelect, testPrefix = "home-day", todayKey, header, resetKey }: TwoWeeksProps) {
  const theme = useThemeColors();
  const scrollable = weeks.length > 2;
  const maxTopIndex = Math.max(0, weeks.length - 2);
  const [topIndex, setTopIndex] = useState(maxTopIndex);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const pinnedToCurrentRef = useRef(true);

  useEffect(() => {
    pinnedToCurrentRef.current = true;
    setTopIndex(maxTopIndex);
  }, [resetKey]);

  useLayoutEffect(() => {
    if (!scrollable) return;
    const el = scrollerRef.current;
    if (!el) return;
    if (pinnedToCurrentRef.current) {
      el.scrollTop = maxTopIndex * WEEK_ROW_STEP;
      setTopIndex(maxTopIndex);
    } else if (topIndex > maxTopIndex) {
      el.scrollTop = maxTopIndex * WEEK_ROW_STEP;
      setTopIndex(maxTopIndex);
      pinnedToCurrentRef.current = true;
    }
  }, [scrollable, maxTopIndex, resetKey]);

  const scrollToWeek = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(maxTopIndex, nextIndex));
      pinnedToCurrentRef.current = clamped === maxTopIndex;
      setTopIndex(clamped);
      const el = scrollerRef.current;
      if (!el) return;
      const reducedMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ top: clamped * WEEK_ROW_STEP, behavior: reducedMotion ? "auto" : "smooth" });
    },
    [maxTopIndex],
  );

  const handleScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const next = Math.max(0, Math.min(maxTopIndex, Math.round(el.scrollTop / WEEK_ROW_STEP)));
    pinnedToCurrentRef.current = next === maxTopIndex;
    setTopIndex((prev) => (prev === next ? prev : next));
  }, [maxTopIndex]);

  if (!scrollable) {
    return (
      <div className="flex flex-col gap-1.5">
        {header}
        <div className="flex flex-col" style={{ gap: WEEK_ROW_GAP }}>
          {weeks.map((days) => (
            <div key={days[0]?.key} className="flex" style={{ gap: WEEK_ROW_GAP }}>
              {days.map((d) => (
                <DayTile key={d.key} day={d} selected={d.key === selectedKey} onClick={() => onSelect(d.key)} testPrefix={testPrefix} />
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const visibleWeeks = weeks.slice(topIndex, topIndex + 2);
  const rangeLabel = weeksRangeLabel(visibleWeeks, todayKey);
  const showingPast = topIndex < maxTopIndex;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {header ?? (
            <span data-testid={`${testPrefix}-range`} className="text-xs font-medium text-muted-foreground">
              {rangeLabel}
            </span>
          )}
          {header && (
            <span data-testid={`${testPrefix}-range`} className="text-xs font-medium text-muted-foreground">
              {rangeLabel}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {showingPast && (
            <button
              type="button"
              data-testid={`${testPrefix}-jump-today`}
              onClick={() => {
                scrollToWeek(maxTopIndex);
                if (todayKey) onSelect(todayKey);
              }}
              className={cn("rounded-md px-2 py-1 text-xs font-semibold transition-opacity hover:opacity-80", theme.text)}
            >
              Today
            </button>
          )}
          <button
            type="button"
            data-testid={`${testPrefix}-prev-week`}
            aria-label="Previous week"
            disabled={topIndex <= 0}
            onClick={() => scrollToWeek(topIndex - 1)}
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            data-testid={`${testPrefix}-next-week`}
            aria-label="Next week"
            disabled={topIndex >= maxTopIndex}
            onClick={() => scrollToWeek(topIndex + 1)}
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        data-testid={`${testPrefix}-weeks-scroller`}
        onScroll={handleScroll}
        style={{
          height: WEEK_VIEWPORT_HEIGHT,
          gap: WEEK_ROW_GAP,
          scrollSnapType: "y mandatory",
          overscrollBehaviorY: "auto",
          scrollbarWidth: "none",
        }}
        className="flex flex-col overflow-y-auto [&::-webkit-scrollbar]:hidden"
      >
        {weeks.map((days, index) => (
          <div
            key={days[0]?.key ?? index}
            data-testid={`${testPrefix}-week-${index}`}
            style={{
              height: WEEK_ROW_HEIGHT,
              gap: WEEK_ROW_GAP,
              scrollSnapAlign: index <= maxTopIndex ? "start" : undefined,
            }}
            className="flex shrink-0"
          >
            {days.map((d) => (
              <DayTile key={d.key} day={d} selected={d.key === selectedKey} onClick={() => onSelect(d.key)} testPrefix={testPrefix} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
