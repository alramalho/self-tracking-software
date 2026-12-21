import { LoggingDrawer } from "../activities/logging/LoggingDrawer";
import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/typography/Text";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Copy, Field, Status, useColors } from "@/components/ui";
import { useMetrics } from "@/data/queries";
import { dayKey } from "@/core/dates";
import { api } from "@/data/api";
import type { MetricLoggerProps } from "./types";

const DEFAULT_RATING = 4;

export function MetricLogger({ onClose, title }: MetricLoggerProps) {
  const metrics = useMetrics();
  const client = useQueryClient();
  const c = useColors();
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");
  // A partial batch retry only sends unsaved ratings. The backend creates a new row on every POST.
  const saved = useRef(new Set<string>());

  useEffect(() => {
    if (!metrics.data?.length) return;
    setRatings((previous) => {
      let changed = false;
      const next = { ...previous };
      for (const metric of metrics.data!) {
        if (next[metric.id] === undefined) {
          next[metric.id] = DEFAULT_RATING;
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [metrics.data]);

  const action = useMutation({
    mutationFn: async () => {
      for (const [metricId, rating] of Object.entries(ratings)) {
        if (saved.current.has(metricId)) continue;
        await api.post("/metrics/entries", {
          metricId,
          rating,
          date: `${dayKey(new Date())}T00:00:00.000Z`,
          description: note.trim() || undefined,
          descriptionSkipped: !note.trim(),
        });
        saved.current.add(metricId);
      }
      if (saved.current.size && note.trim())
        await api.patch("/metrics/entries/today-note", {
          note: note.trim(),
          skip: false,
        });
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["metric-entries"] });
      onClose();
    },
  });

  const dismiss = () => {
    if (!action.isPending) onClose();
  };

  const save = () => {
    if (!action.isPending && Object.keys(ratings).length) action.mutate();
  };

  return (
    <LoggingDrawer contentPadding={32} keyboardToolbar onClose={dismiss}>
      <View testID="metrics-follow-up" style={{ gap: 18 }}>
        <View style={{ gap: 2, paddingRight: 44 }}>
          <Text style={{ fontSize: 20, fontWeight: "700", color: c.text }}>
            {title ?? "Daily Check-in"}
          </Text>
          <Text style={{ fontSize: 13, color: c.muted }}>
            Prefilled at {DEFAULT_RATING} — tap any number to adjust
          </Text>
        </View>

        <Status
          loading={metrics.isPending}
          error={metrics.error}
          retry={() => void metrics.refetch()}
        />

        {metrics.data?.length === 0 && (
          <Copy>
            No metrics configured yet. Add a metric from the Metrics page.
          </Copy>
        )}

        <View style={{ gap: 2 }}>
          {metrics.data?.map((metric, index) => {
            const value = ratings[metric.id] ?? DEFAULT_RATING;
            return (
              <View
                key={metric.id}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  paddingVertical: 11,
                  borderTopWidth: index ? 1 : 0,
                  borderTopColor: c.border,
                }}
              >
                <View
                  style={{
                    flex: 1,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    minWidth: 0,
                  }}
                >
                  <Text style={{ fontSize: 20 }}>{metric.emoji}</Text>
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      fontSize: 15,
                      fontWeight: "600",
                      color: c.text,
                    }}
                  >
                    {metric.title}
                  </Text>
                </View>

                <View style={{ flexDirection: "row", gap: 6 }}>
                  {[1, 2, 3, 4, 5].map((rating) => {
                    const selected = value === rating;
                    return (
                      <Pressable
                        key={rating}
                        accessibilityRole="button"
                        accessibilityLabel={`${metric.title} rating ${rating}`}
                        accessibilityState={{
                          selected,
                          disabled:
                            action.isPending || saved.current.has(metric.id),
                        }}
                        disabled={
                          action.isPending || saved.current.has(metric.id)
                        }
                        onPress={() =>
                          setRatings((previous) => ({
                            ...previous,
                            [metric.id]: rating,
                          }))
                        }
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 18,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: selected ? c.accent : c.soft,
                        }}
                      >
                        <Text
                          style={{
                            fontWeight: "600",
                            fontSize: 14,
                            color: selected ? "white" : c.text,
                          }}
                        >
                          {rating}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>

        {!!metrics.data?.length && (
          <Field
            label="Optional note"
            placeholder="Anything worth remembering about today..."
            multiline
            value={note}
            onChangeText={setNote}
            editable={!action.isPending}
            style={{ minHeight: 68 }}
          />
        )}

        <Status error={action.error} />

        <View style={{ gap: 8 }}>
          <Button
            busy={action.isPending}
            disabled={!Object.keys(ratings).length}
            onPress={save}
          >
            Save Check-in
          </Button>
          <Button secondary disabled={action.isPending} onPress={dismiss}>
            Cancel
          </Button>
        </View>
      </View>
    </LoggingDrawer>
  );
}
