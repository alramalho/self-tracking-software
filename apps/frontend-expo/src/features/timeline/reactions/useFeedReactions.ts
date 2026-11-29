import { useRef, useState } from "react";
import { Alert } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/data/api";
import { useCurrentUser } from "@/data/queries";
import type { Reaction } from "@/core/types";
import type { FeedItem } from "../types";
import { applyPendingReactions, patchReactionsInCache } from "./cache";
import { entryReactions } from "./target";
import type { PendingReaction } from "./types";

let nextKey = 0;

/**
 * A card's reactions with taps shown at once. Saves run one after another per card, and each
 * server reply is written into every cached copy of the entry, so nothing else refetches.
 */
export function useFeedReactions(item: FeedItem) {
  const client = useQueryClient();
  const me = useCurrentUser();
  const meId = me.data?.id;
  const [pending, setPending] = useState<PendingReaction[]>([]);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const entry = item.entry;
  const post = item.achievement;
  const entryReacts = entry ? entryReactions(item, meId) : undefined;
  const serverReactions: Reaction[] = entryReacts?.reactions ?? post?.reactions ?? [];
  const reactions = applyPendingReactions(serverReactions, pending, me.data);
  const selectedEmojis = reactions
    .filter((r) => (r.user?.id ?? r.userId) === meId)
    .map((r) => r.emoji);

  const save = async (emoji: string, operation: "add" | "remove") => {
    const body = { reactions: [{ emoji, operation }] };
    if (!entryReacts) {
      const res = await api.post<{ reactions: Reaction[] }>(
        `/achievements/${post!.id}/modify-reactions`,
        body,
      );
      patchReactionsInCache(client, post!.id, res.data.reactions);
      return;
    }
    // A remove goes to every part holding my reaction. If the add is still on its way, that
    // part is the target the add went to.
    const mine = entryReacts.mine(emoji);
    const targets =
      operation === "remove" && mine.length ? mine : [entryReacts.target!];
    await Promise.all(
      targets.map(async (target) => {
        const res = await api.post<{ reactions: Reaction[] }>(
          `/activities/activity-entries/${target.id}/modify-reactions`,
          body,
        );
        patchReactionsInCache(client, target.id, res.data.reactions);
      }),
    );
  };

  const react = (emoji: string) => {
    const operation = selectedEmojis.includes(emoji) ? "remove" : "add";
    const change: PendingReaction = { key: ++nextKey, emoji, operation };
    setPending((list) => [...list, change]);
    queue.current = queue.current
      .then(() => save(emoji, operation))
      .catch((error) => {
        Alert.alert("Couldn't save your reaction", errorMessage(error));
      })
      .finally(() =>
        setPending((list) => list.filter((item) => item.key !== change.key)),
      );
  };

  return { reactions, selectedEmojis, react };
}
