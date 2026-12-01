import { View } from "react-native";
import { Pause } from "lucide-react-native";
import { Text } from "@/components/typography/Text";
import { Panel, useColors } from "@/components/ui";
import type { VoiceLogPreview } from "@/features/voice-log/types";
import { dayLabel, todayKey } from "./service";
import type { PauseOffer } from "./types";

const MAX_ROWS = 4;

const when = (day: string) => {
  const today = todayKey();
  const yesterday = todayKey(new Date(Date.now() - 86_400_000));
  return day === today ? "Today" : day === yesterday ? "Yesterday" : dayLabel(day);
};

/** "Fri 27 Nov – Sun 29 Nov", or "until Mon 7 Dec" when it starts today. */
export const pauseDays = (pause: PauseOffer) =>
  pause.from === todayKey() ? `Until ${dayLabel(pause.until)}` : `${dayLabel(pause.from)} – ${dayLabel(pause.until)}`;

function Row({ icon, title, line, first }: { icon: React.ReactNode; title: string; line: string; first: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }}>
      <View style={{ width: 36, alignItems: "center" }}>{icon}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: c.text, fontSize: 17, fontWeight: "700" }} numberOfLines={1}>
          {title}
        </Text>
        <Text style={{ color: c.muted, fontSize: 15 }}>{line}</Text>
      </View>
    </View>
  );
}

/**
 * What the coach is about to do from their words, ready to accept in one tap: the sessions it read (one row each,
 * like a log card) and the days it would pause the plan for.
 */
export function OfferCard({ draft, pause }: { draft: VoiceLogPreview | null; pause: PauseOffer | null }) {
  const c = useColors();
  const rows = [...(draft?.activities ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const shown = rows.length > MAX_ROWS ? rows.slice(-MAX_ROWS) : rows;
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
          <Row first={!shown.length} icon={<Pause size={28} color={c.text} strokeWidth={2.2} />} title="Pause the plan" line={pauseDays(pause)} />
        </View>
      )}
    </Panel>
  );
}
