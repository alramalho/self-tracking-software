import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Status } from "@/components/ui";
import { Drawer, DrawerButton, DrawerHeader, DrawerOptions } from "@/components/drawer/Drawer";
import { api } from "@/data/api";
import { useCurrentUser } from "@/data/queries";
import { coachIdentity } from "@/features/messages/coach";
import type { CoachAttentionItem } from "@/features/messages/types";
import { canContinue, openPlanContinue, prefetchContinuation } from "./open";
import type { AttentionDrawerProps } from "./drawer-types";

/**
 * The thread's "plan update needs attention" island, opened: which plan, and one button that continues
 * it full screen. Asking in this chat stays as the second option.
 */
export function AttentionDrawer({ items, visible, onClose, onAskHere }: AttentionDrawerProps) {
  const client = useQueryClient();
  const coach = coachIdentity(useCurrentUser().data?.coachPersonality);
  const [picked, setPicked] = useState<CoachAttentionItem>();
  useEffect(() => {
    if (!visible) setPicked(undefined);
  }, [visible]);
  const dismiss = useMutation({
    mutationFn: (item: CoachAttentionItem) => api.post("/ai/coach/attention/dismiss", { dedupeKey: item.dedupeKey }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["coach-attention"] });
      onClose();
    },
  });
  const item = picked ?? (items.length === 1 ? items[0] : undefined);
  useEffect(() => {
    if (visible && item) prefetchContinuation(client, item);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, item?.dedupeKey]);
  const go = (it: CoachAttentionItem) => {
    onClose();
    if (canContinue(it)) openPlanContinue(it);
    else onAskHere(it.primaryAction.prompt);
  };
  return (
    <Drawer visible={visible} label={item?.title ?? "Plans that need you"} onClose={onClose}>
      {item ? (
        <>
          <DrawerHeader emoji={item.planEmoji ?? "📋"} title={item.title} subtitle={item.planGoal} />
          <DrawerOptions
            options={[
              ...(canContinue(item)
                ? [{ testID: "attention-ask-here", label: `Ask ${coach.name} here instead`, emoji: "💬", onPress: () => { onClose(); onAskHere(item.primaryAction.prompt); } }]
                : []),
              { label: "Not now", emoji: "🕓", disabled: dismiss.isPending, onPress: () => dismiss.mutate(item) },
            ]}
          />
          <DrawerButton
            testID="attention-continue"
            label={canContinue(item) ? "Plan next two weeks" : `Talk it over with ${coach.name}`}
            onPress={() => go(item)}
          />
        </>
      ) : (
        <>
          <DrawerHeader emoji="📋" title="Plans that need you" subtitle={`${items.length} plans need their next steps`} />
          <DrawerOptions
            options={items.map((it) => ({ label: it.title, emoji: it.planEmoji ?? "📋", onPress: () => setPicked(it) }))}
          />
        </>
      )}
      <Status error={dismiss.error} />
    </Drawer>
  );
}
