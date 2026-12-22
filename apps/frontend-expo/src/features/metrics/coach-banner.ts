import { format, subDays } from "date-fns";
import { dayKey } from "@/core/dates";
import { CLEAR_DIFFERENCE, metricDayKey } from "./model";
import type {
  BuildCoachMetricsBannerInput,
  CoachMetricsBannerModel,
} from "./types";

const MIN_CHECKINS = 7;

export function buildMetricsCoachBanner({
  coachName,
  metric,
  totalMetrics,
  selectedEntries,
  allEntries,
  findings,
  sleep,
  now = new Date(),
}: BuildCoachMetricsBannerInput): CoachMetricsBannerModel {
  const loggedDays = new Set(
    allEntries
      .filter(
        (entry) => !entry.skipped && entry.rating >= 1 && entry.rating <= 5,
      )
      .map((entry) => metricDayKey(entry.createdAt)),
  );
  const todayKey = dayKey(now);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = subDays(now, 6 - i);
    const key = dayKey(date);
    return {
      key,
      label: i === 6 ? "T" : format(date, "EEEEE"),
      logged: loggedDays.has(key),
      isToday: i === 6,
    };
  });
  const checkedInToday = loggedDays.has(todayKey);
  const loggedThisWeek = days.filter((d) => d.logged).length;

  if (totalMetrics === 0) {
    return {
      badge: "Daily check-in",
      message:
        "Rate 2–3 metrics a day so we can see which activities and sleep nights move them.",
      askPrompt: "Help me pick the best daily metrics to track for my goals.",
      checkedInToday,
      days,
    };
  }

  const metricName = metric?.title ?? "your metrics";
  const count = selectedEntries.length;

  if (count < MIN_CHECKINS) {
    const remaining = MIN_CHECKINS - count;
    return {
      badge: `${count} of ${MIN_CHECKINS} check-ins`,
      message:
        count === 0
          ? "Rate how today feels — after 7 check-ins, patterns show up here."
          : `${remaining} more ${remaining === 1 ? "check-in" : "check-ins"} to see what moves your ${metricName.toLowerCase()}.`,
      askPrompt: `How should I use daily ${metricName.toLowerCase()} check-ins to spot patterns?`,
      checkedInToday,
      days,
    };
  }

  const topActivity = findings.find(
    (row) =>
      row.difference !== null && Math.abs(row.difference) >= CLEAR_DIFFERENCE,
  );
  const strongSleep =
    sleep?.comparable &&
    sleep.difference !== null &&
    Math.abs(sleep.difference) >= CLEAR_DIFFERENCE
      ? sleep
      : null;

  if (
    strongSleep &&
    (!topActivity ||
      Math.abs(strongSleep.difference!) >= Math.abs(topActivity.difference!))
  ) {
    const pct = Math.round(Math.abs(strongSleep.difference!) * 100);
    const direction = strongSleep.difference! >= 0 ? "higher" : "lower";
    const diffText =
      strongSleep.higherAverage !== null && strongSleep.lowerAverage !== null
        ? `Nights scoring 80+ average ${strongSleep.higherAverage.toFixed(1)} ${metricName.toLowerCase()} vs ${strongSleep.lowerAverage.toFixed(1)} on other nights.`
        : `${metricName} averages ${pct}% ${direction} after better sleep nights.`;
    return {
      badge: "Pattern spotted",
      message: diffText,
      askPrompt: `My ${metricName} changes with sleep (${diffText}). What should I adjust this week?`,
      checkedInToday,
      days,
    };
  }

  if (topActivity) {
    const pct = Math.round(Math.abs(topActivity.difference!) * 100);
    const sign = topActivity.difference! >= 0 ? "+" : "–";
    const direction = topActivity.difference! >= 0 ? "higher" : "lower";
    const message = `${metricName} averages ${sign}${pct}% ${direction} on days you log ${topActivity.activity.title}.`;
    return {
      badge: "Pattern spotted",
      message,
      askPrompt: `Let's look at why ${topActivity.activity.title} pairs with ${sign}${pct}% ${direction} ${metricName}.`,
      checkedInToday,
      days,
    };
  }

  return {
    badge: checkedInToday ? "Checked in today" : "Daily check-in",
    message: checkedInToday
      ? `${loggedThisWeek} of 7 days logged this week.`
      : `Rate how today feels — powers your trends and ${coachName}'s feedback.`,
    askPrompt: `Review my recent ${metricName.toLowerCase()} check-ins and tell me what stands out.`,
    checkedInToday,
    days,
  };
}
