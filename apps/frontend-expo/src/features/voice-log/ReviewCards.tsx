import { useState } from "react";
import { Pressable, View } from "react-native";
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  HelpCircle,
  Tag,
} from "lucide-react-native";
import { Text } from "@/components/typography/Text";
import { useColors } from "@/components/ui";
import type {
  ExtractedItemRowProps,
  ReviewPillProps,
  UnresolvedItemRowProps,
} from "./types";

export function ReviewPill({ pill }: ReviewPillProps) {
  const c = useColors();
  const isAccent = pill.kind === "accent";
  const color = isAccent ? c.accent : c.muted;
  const Icon =
    pill.kind === "duration"
      ? Clock
      : pill.kind === "unclear"
        ? HelpCircle
        : pill.kind === "date"
          ? Calendar
          : pill.kind === "match"
            ? Tag
            : null;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: isAccent ? c.accent + "1a" : c.card,
      }}
    >
      {Icon && <Icon size={12} color={color} strokeWidth={2} />}
      <Text
        style={{
          color: isAccent ? c.accent : c.muted,
          fontSize: 12,
          fontWeight: isAccent ? "600" : "500",
        }}
      >
        {pill.label}
      </Text>
    </View>
  );
}

export function ExtractedItemRow({
  emoji,
  title,
  pills,
  note,
  label,
  selected,
  disabled,
  first,
  onPress,
}: ExtractedItemRowProps) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      aria-pressed={selected}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 62,
        paddingVertical: 13,
        paddingHorizontal: 14,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderTopWidth: first ? 0 : 1,
        borderColor: c.border,
        opacity: disabled ? 0.5 : pressed ? 0.65 : selected ? 1 : 0.55,
      })}
    >
      <Text style={{ fontSize: 26, width: 32, textAlign: "center" }}>{emoji}</Text>
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <Text
          numberOfLines={1}
          style={{ color: c.text, fontSize: 16, fontWeight: "600" }}
        >
          {title}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {pills.map((pill) => (
            <ReviewPill key={`${pill.kind}-${pill.label}`} pill={pill} />
          ))}
        </View>
        {!!note && (
          <Text
            numberOfLines={1}
            style={{ color: c.muted, fontSize: 12, lineHeight: 17 }}
          >
            {note}
          </Text>
        )}
      </View>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: selected ? c.accent : "transparent",
          borderWidth: selected ? 0 : 1.5,
          borderColor: c.inputBorder,
        }}
      >
        {selected && <Check size={14} color="white" strokeWidth={2.6} />}
      </View>
    </Pressable>
  );
}

export function UnresolvedItemRow({ summary, first }: UnresolvedItemRowProps) {
  const c = useColors();
  const [expanded, setExpanded] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${summary.title}. ${expanded ? "Hide details" : "Show details"}`}
      accessibilityState={{ expanded }}
      onPress={() => setExpanded((value) => !value)}
      style={({ pressed }) => ({
        paddingVertical: 13,
        paddingHorizontal: 14,
        gap: 8,
        borderTopWidth: first ? 0 : 1,
        borderColor: c.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {summary.emoji ? (
          <Text style={{ fontSize: 24, width: 30, textAlign: "center" }}>
            {summary.emoji}
          </Text>
        ) : (
          <View style={{ width: 30, alignItems: "center" }}>
            <HelpCircle size={20} color={c.muted} strokeWidth={1.8} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 6,
            }}
          >
            <Text
              numberOfLines={1}
              style={{ color: c.text, fontSize: 15, fontWeight: "600" }}
            >
              {summary.title}
            </Text>
            {!!summary.when && (
              <Text style={{ color: c.muted, fontSize: 12, fontWeight: "500" }}>
                · {summary.when}
              </Text>
            )}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {summary.reasons.map((pill) => (
              <ReviewPill key={`${pill.kind}-${pill.label}`} pill={pill} />
            ))}
          </View>
        </View>
        {expanded ? (
          <ChevronUp size={16} color={c.muted} />
        ) : (
          <ChevronDown size={16} color={c.muted} />
        )}
      </View>
      {expanded && (
        <View
          style={{
            marginLeft: 42,
            paddingTop: 4,
            gap: 4,
          }}
        >
          <Text style={{ color: c.text, fontSize: 13, lineHeight: 19 }}>
            “{summary.quote}”
          </Text>
          <Text style={{ color: c.muted, fontSize: 12, lineHeight: 18 }}>
            {summary.detail}
          </Text>
        </View>
      )}
    </Pressable>
  );
}
