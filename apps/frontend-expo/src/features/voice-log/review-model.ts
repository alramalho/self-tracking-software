import type {
  UnresolvedSummary,
  VoiceLogActivity,
  VoiceLogActivitySummarySource,
  VoiceLogMetric,
  VoiceLogPreview,
  VoiceLogReviewPill,
  VoiceLogScheduleConstraint,
  VoiceLogUnresolved,
} from "./types";

const WEEKDAYS: [RegExp, string][] = [
  [/\bmonday\b/i, "Mon"],
  [/\btuesday\b/i, "Tue"],
  [/\bwednesday\b/i, "Wed"],
  [/\bthursday\b/i, "Thu"],
  [/\bfriday\b/i, "Fri"],
  [/\bsaturday\b/i, "Sat"],
  [/\bsunday\b/i, "Sun"],
];

export function hasExtractedItems(preview: VoiceLogPreview): boolean {
  return Boolean(
    preview.activities.length ||
      preview.alreadyLogged?.length ||
      preview.metrics.length ||
      preview.scheduleConstraints?.length,
  );
}

export function scheduleConstraintEmoji(label: string): string {
  if (/\b(?:fly|flying|flight|plane|airport|voo|voar)\b/i.test(label)) return "✈️";
  if (/\b(?:travel|travelling|traveling|trip|away|vacation|holiday|viagem|viajar)\b/i.test(label)) return "🧳";
  if (/\b(?:sick|fever|flu|ill|injur|ankle|knee|pain|doctor|surgery|recover|doente)\b/i.test(label)) return "🤒";
  return "📅";
}

export function scheduleConstraintDateLabel(fromDate: string, toDate: string): string {
  const fmt = (date: string) => {
    const value = new Date(`${date}T12:00:00`);
    return Number.isNaN(value.getTime())
      ? date
      : new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(value);
  };
  return fromDate === toDate ? fmt(fromDate) : `${fmt(fromDate)} – ${fmt(toDate)}`;
}

export function scheduleConstraintPills(constraint: VoiceLogScheduleConstraint): VoiceLogReviewPill[] {
  const pills: VoiceLogReviewPill[] = [
    { kind: "date", label: scheduleConstraintDateLabel(constraint.fromDate, constraint.toDate) },
    {
      kind: "neutral",
      label:
        constraint.scope === "all_plans"
          ? "All plans"
          : constraint.plans?.length
            ? constraint.plans.map((p) => `${p.emoji ? `${p.emoji} ` : ""}${p.goal}`).join(", ")
            : `${constraint.planIds.length} ${constraint.planIds.length === 1 ? "plan" : "plans"}`,
    },
  ];
  if ((constraint.impactCount ?? 0) > 0) {
    pills.push({
      kind: "accent",
      label: `${constraint.impactCount} ${constraint.impactCount === 1 ? "session" : "sessions"} rebalance`,
    });
  }
  return pills;
}

export function shortDateLabel(date: string, time?: string | null): string {
  const value = new Date(`${date}T${time ?? "12:00"}:00`);
  const formatted = Number.isNaN(value.getTime())
    ? date
    : new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
      }).format(value);
  return time ? `${formatted} · ${time}` : formatted;
}

export function activityAmountLabel(activity: VoiceLogActivity): string {
  return activity.estimatedFrom
    ? `≈ ${activity.quantity} ${activity.measure} (from ${activity.estimatedFrom})`
    : `${activity.quantity} ${activity.measure}`;
}

function formatEffort(difficulty?: string | null): string | undefined {
  if (!difficulty) return undefined;
  const label = difficulty.replaceAll("_", " ").trim();
  return label ? label[0].toUpperCase() + label.slice(1) : undefined;
}

export function activityPills(activity: VoiceLogActivity): VoiceLogReviewPill[] {
  const pills: VoiceLogReviewPill[] = [];
  if (activity.detailsOnly) {
    pills.push({ kind: "accent", label: "Added to today" });
  } else {
    pills.push({ kind: "accent", label: activityAmountLabel(activity) });
    pills.push({ kind: "date", label: shortDateLabel(activity.date, activity.time) });
  }
  const effort = formatEffort(activity.difficulty);
  if (effort) pills.push({ kind: "neutral", label: effort });
  return pills;
}

export function metricPills(metric: VoiceLogMetric): VoiceLogReviewPill[] {
  return [
    { kind: "accent", label: `${metric.rating}/5` },
    { kind: "date", label: shortDateLabel(metric.date) },
  ];
}

function extractWhenLabel(text: string): string | undefined {
  const days = WEEKDAYS.map(([pattern, short]) => {
    const match = pattern.exec(text);
    return match ? { index: match.index, short } : null;
  })
    .filter((item): item is { index: number; short: string } => item !== null)
    .sort((a, b) => a.index - b.index)
    .map((item) => item.short);
  if (days.length) return days.join(" · ");
  if (/\byesterday\b/i.test(text)) return "Yesterday";
  if (/\btoday\b/i.test(text)) return "Today";
  if (/\b(?:past|last)\s+week\b/i.test(text)) return "Past week";
  return undefined;
}

function matchActivity(
  item: VoiceLogUnresolved,
  activities: VoiceLogActivitySummarySource[],
): VoiceLogActivitySummarySource | undefined {
  const haystackText = item.text.toLocaleLowerCase();
  const haystackReason = item.reason.toLocaleLowerCase();
  const candidates = [...activities]
    .filter((a) => a.title.trim().length >= 3)
    .sort((a, b) => b.title.length - a.title.length);
  const direct = candidates.find((a) =>
    haystackText.includes(a.title.trim().toLocaleLowerCase()),
  );
  if (direct) return direct;
  return candidates.find((a) =>
    haystackReason.includes(a.title.trim().toLocaleLowerCase()),
  );
}

function extractUnitFromReason(reason: string): string | undefined {
  const match = reason.match(/\bmeasured in ([a-z]+)\b/i);
  return match ? match[1].toLocaleLowerCase() : undefined;
}

function cleanFallbackTitle(text: string): string {
  const stripped = text
    .replace(/\s+in the past week\b/gi, "")
    .replace(/\s+on\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?:\s*(?:,|and)\s*(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))*/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return stripped || text.trim();
}

export function summarizeUnresolvedItem(
  item: VoiceLogUnresolved,
  activities: VoiceLogActivitySummarySource[] = [],
): UnresolvedSummary {
  const matched = matchActivity(item, activities);
  const when = extractWhenLabel(item.text);
  const reasons: VoiceLogReviewPill[] = [];
  const reasonText = item.reason;

  if (/\b(?:unclear|did or didn't|didn't do|ambiguous|not sure|whether)\b/i.test(reasonText)) {
    reasons.push({ kind: "unclear", label: "Unclear if done" });
  }
  if (/\b(?:no duration|duration|measured in|how long|how many|no amount|quantity|no count)\b/i.test(reasonText)) {
    const unit = matched?.measure?.trim() || extractUnitFromReason(reasonText);
    reasons.push({
      kind: "duration",
      label: unit ? `Need ${unit}` : "No duration",
    });
  }
  if (/\b(?:which day|no date|missing date|when it happened|date was not)\b/i.test(reasonText)) {
    reasons.push({ kind: "date", label: "No date" });
  }
  if (/\b(?:no matching|unknown activity|not in your activities|doesn't match|not tracked)\b/i.test(reasonText)) {
    reasons.push({ kind: "match", label: "No matching activity" });
  }
  if (!reasons.length) {
    const short = reasonText.split(/[.;]/)[0]?.trim() ?? "";
    reasons.push({
      kind: "detail",
      label: short.length > 0 && short.length <= 28 ? short : "Needs details",
    });
  }

  return {
    emoji: matched?.emoji || undefined,
    title: matched?.title || cleanFallbackTitle(item.text),
    when,
    reasons,
    quote: item.text,
    detail: item.reason,
  };
}
