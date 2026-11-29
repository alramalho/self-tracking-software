import type { QueryClient } from "@tanstack/react-query";
import type { Person, Reaction } from "@/core/types";
import type { PendingReaction } from "./types";

/**
 * Returns `value` with `reactions` replaced on every object whose id is `id`. Untouched branches
 * keep their identity, so only the screens that show this entry or post re-render.
 */
export function withReactions<T>(value: T, id: string, reactions: Reaction[], depth = 0): T {
  if (depth > 12 || !value || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const patched = withReactions(item, id, reactions, depth + 1);
      if (patched !== item) changed = true;
      return patched;
    });
    return (changed ? next : value) as T;
  }
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  const record = value as Record<string, unknown>;
  let next: Record<string, unknown> | undefined;
  if (record.id === id && Array.isArray(record.reactions)) {
    next = { ...record, reactions };
  }
  for (const [key, child] of Object.entries(record)) {
    if (key === "reactions" && next) continue;
    const patched = withReactions(child, id, reactions, depth + 1);
    if (patched !== child) {
      next ??= { ...record };
      next[key] = patched;
    }
  }
  return (next ?? value) as T;
}

/** Writes a fresh reaction list into every cached query that holds this entry or post. */
export function patchReactionsInCache(
  client: QueryClient,
  id: string,
  reactions: Reaction[],
) {
  for (const query of client.getQueryCache().getAll()) {
    const data = query.state.data;
    if (data === undefined) continue;
    const patched = withReactions(data, id, reactions);
    if (patched !== data) client.setQueryData(query.queryKey, patched);
  }
}

/** The reactions to show: what the server has, with taps still on their way applied on top. */
export function applyPendingReactions(
  reactions: Reaction[],
  pending: PendingReaction[],
  me?: Person,
): Reaction[] {
  if (!me || !pending.length) return reactions;
  let shown = reactions;
  for (const change of pending) {
    const isMine = (r: Reaction) =>
      r.emoji === change.emoji && (r.user?.id ?? r.userId) === me.id;
    if (change.operation === "remove") {
      shown = shown.filter((r) => !isMine(r));
    } else if (!shown.some(isMine)) {
      shown = [
        ...shown,
        { id: `pending-${change.key}`, emoji: change.emoji, userId: me.id, user: me },
      ];
    }
  }
  return shown;
}
