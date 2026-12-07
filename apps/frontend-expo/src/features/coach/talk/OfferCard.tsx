import { Pressable, TextInput, View } from "react-native";
import { Globe, Lock, Pause } from "lucide-react-native";
import { Text } from "@/components/typography/Text";
import { Panel, useColors } from "@/components/ui";
import type { Plan } from "@/core/types";
import type { VoiceLogPreview } from "@/features/voice-log/types";
import { dayLabel, todayKey } from "./service";
import type { PauseOffer, PauseVisibility } from "./types";

const MAX_ROWS = 4;

const when = (day: string) => {
  const today = todayKey();
  const yesterday = todayKey(new Date(Date.now() - 86_400_000));
  return day === today ? "Today" : day === yesterday ? "Yesterday" : dayLabel(day);
};

/** "Fri 27 Nov – Sun 29 Nov", or "until Mon 7 Dec" when it starts today. */
export const pauseDays = (pause: PauseOffer) =>
  pause.from === todayKey() ? `Until ${dayLabel(pause.until)}` : `${dayLabel(pause.from)} – ${dayLabel(pause.until)}`;

function Row({ icon, title, line, first, trailing }: { icon: React.ReactNode; title: string; line: string; first: boolean; trailing?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }}>
      <View style={{ width: 36, alignItems: "center" }}>{icon}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: c.text, fontSize: 17, fontWeight: "700" }} numberOfLines={1}>
          {title}
        </Text>
        <Text style={{ color: c.muted, fontSize: 15 }} numberOfLines={2}>
          {line}
        </Text>
      </View>
      {trailing}
    </View>
  );
}

export interface OfferCardProps {
  draft: VoiceLogPreview | null;
  pause: PauseOffer | null;
  pausePlans?: Plan[];
  coachName?: string;
  showVisibility?: boolean;
  visibility?: PauseVisibility;
  onVisibilityChange?: (next: PauseVisibility) => void;
  note?: string;
  onNoteChange?: (text: string) => void;
}

/**
 * What the coach is about to do from their words, ready to accept in one tap: the sessions it read (one row each,
 * like a log card), the days it would pause the plan(s) for, and whether that pause stays private or shows a short note publicly.
 */
export function OfferCard({
  draft,
  pause,
  pausePlans = [],
  coachName = "your coach",
  showVisibility = false,
  visibility = "PRIVATE",
  onVisibilityChange,
  note = "",
  onNoteChange,
}: OfferCardProps) {
  const c = useColors();
  const rows = [...(draft?.activities ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const shown = rows.length > MAX_ROWS ? rows.slice(-MAX_ROWS) : rows;
  const planSummary =
    pausePlans.length > 1
      ? pausePlans.map((p) => p.emoji ?? "📋").join(" ")
      : pausePlans[0]
        ? `${pausePlans[0].emoji ?? ""} ${pausePlans[0].goal}`.trim()
        : null;
  const pauseTitle = pausePlans.length > 1 ? `Pause ${pausePlans.length} plans` : "Pause the plan";
  const pauseLine = planSummary ? `${pauseDays(pause!)} · ${planSummary}` : pause ? pauseDays(pause) : "";
  const isPublic = visibility === "PUBLIC";
  return (
    <Panel testID="talk-offer" style={{ alignSelf: "stretch", paddingVertical: 6, paddingHorizontal: 16 }}>
      {shown.length > 0 && (
        <View testID="talk-log-draft">
          {shown.map((a, i) => (
            <Row
              key={`${a.activityId}-${a.date}`}
              first={i === 0}
              icon={<Text style={{ fontSize: 30 }}>{a.emoji}</Text>}
              title={a.title}
              line={`${a.quantity} ${a.measure} · ${when(a.date)}`}
            />
          ))}
          {rows.length > shown.length && (
            <Text style={{ color: c.muted, fontSize: 14, paddingBottom: 10 }}>+{rows.length - shown.length} earlier days</Text>
          )}
        </View>
      )}
      {pause && (
        <View testID="talk-pause-offer">
          <Row first={!shown.length} icon={<Pause size={28} color={c.text} strokeWidth={2.2} />} title={pauseTitle} line={pauseLine} />
          {showVisibility && onVisibilityChange && (
            <View style={{ borderTopWidth: 1, borderTopColor: c.border }}>
              <Pressable
                testID="talk-pause-visibility"
                accessibilityRole="button"
                accessibilityLabel={isPublic ? "Public pause with note. Tap to make private." : "Private pause. Tap to share publicly with a note."}
                onPress={() => onVisibilityChange(isPublic ? "PRIVATE" : "PUBLIC")}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 14,
                  paddingVertical: 12,
                  opacity: pressed ? 0.65 : 1,
                })}
              >
                <View style={{ width: 36, alignItems: "center" }}>
                  {isPublic ? <Globe size={22} color={c.accent} strokeWidth={2} /> : <Lock size={22} color={c.muted} strokeWidth={2} />}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: c.text, fontSize: 16, fontWeight: "600" }} numberOfLines={1}>
                    {isPublic ? "Public pause" : "Private"}
                  </Text>
                  <Text style={{ color: c.muted, fontSize: 14 }} numberOfLines={1}>
                    {isPublic ? "Shown on your profile" : `Just you and ${coachName}`}
                  </Text>
                </View>
                <Text style={{ color: c.accent, fontSize: 14, fontWeight: "600" }}>
                  {isPublic ? "Make private" : "Share note"}
                </Text>
              </Pressable>
              {isPublic && onNoteChange && (
                <View style={{ paddingBottom: 12 }}>
                  <TextInput
                    testID="talk-pause-note"
                    accessibilityLabel="Public pause note"
                    value={note}
                    onChangeText={onNoteChange}
                    maxLength={60}
                    placeholder="Short public note (e.g. Sick)"
                    placeholderTextColor={c.muted}
                    style={{
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: c.inputBorder,
                      backgroundColor: c.soft,
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      fontSize: 15,
                      color: c.text,
                    }}
                  />
                </View>
              )}
            </View>
          )}
        </View>
      )}
    </Panel>
  );
}
