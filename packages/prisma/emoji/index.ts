import { EMOJI_ROWS } from "./data";
import type { EmojiInfo, EmojiSection } from "./types";

export type { EmojiInfo, EmojiSection } from "./types";

/** Device storage key for the emojis someone reacted with from the full sheet, newest first. */
export const RECENT_REACTION_EMOJIS_KEY = "tracking.recentReactionEmojis";
export const MAX_RECENT_EMOJIS = 16;

const GROUP_NAMES: Record<number, string> = {
  0: "Smileys",
  1: "People",
  3: "Animals & nature",
  4: "Food & drink",
  5: "Travel & places",
  6: "Activities",
  7: "Objects",
  8: "Symbols",
  9: "Flags",
};

// Common reactions rank first among equal matches ("heart" → ❤️, "run" → 🏃).
const POPULAR = new Set([
  "❤️", "😂", "🤣", "🔥", "👍", "🙏", "😍", "🥰", "💪", "🎉", "👏", "😭", "💯", "🙌",
  "😮", "🚀", "🏃", "🍑", "😅", "🥳", "😎", "🤩", "👀", "✨", "🫶", "😢", "🤯", "🏆",
]);

let cache: EmojiInfo[] | undefined;
let sectionsCache: EmojiSection[] | undefined;

/** Every emoji the full sheet offers, in Unicode order. Parsed on first use. */
export function allEmojis(): EmojiInfo[] {
  if (cache) return cache;
  cache = EMOJI_ROWS.split("\n").map((row) => {
    const [emoji, group, label, tags] = row.split("\t");
    return {
      emoji: emoji!,
      group: Number(group),
      label: label!,
      words: `${label} ${tags ?? ""}`.toLowerCase(),
    };
  });
  return cache;
}

/** The full sheet's sections, one per Unicode group. */
export function emojiSections(): EmojiSection[] {
  if (sectionsCache) return sectionsCache;
  const byGroup = new Map<number, string[]>();
  for (const info of allEmojis()) {
    const list = byGroup.get(info.group) ?? [];
    list.push(info.emoji);
    byGroup.set(info.group, list);
  }
  sectionsCache = [...byGroup.entries()]
    .filter(([group]) => GROUP_NAMES[group])
    .map(([group, emojis]) => ({
      key: `group-${group}`,
      title: GROUP_NAMES[group]!,
      emojis,
    }));
  return sectionsCache;
}

let labels: Map<string, string> | undefined;

export function emojiLabel(emoji: string): string {
  labels ??= new Map(allEmojis().map((info) => [info.emoji, info.label]));
  return labels.get(emoji) ?? emoji;
}

/**
 * Emojis whose name or keywords match every word typed. Name matches come before keyword
 * matches, and words that start a name before words inside it ("heart" finds ❤️ before 😍).
 */
export function searchEmojis(query: string, limit = 120): string[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const scored: { emoji: string; score: number; index: number }[] = [];
  allEmojis().forEach((info, index) => {
    if (info.emoji === query.trim()) {
      scored.push({ emoji: info.emoji, score: 100, index });
      return;
    }
    let score = 0;
    const label = info.label.toLowerCase();
    for (const word of words) {
      const boundary = new RegExp(`(^|[\\s:-])${escape(word)}`);
      if (label === word) score += 8;
      else if (label.startsWith(word)) score += 6;
      else if (boundary.test(label)) score += 4;
      else if (boundary.test(info.words)) score += 2;
      else if (info.words.includes(word)) score += 1;
      else return;
    }
    if (POPULAR.has(info.emoji)) score += 3;
    scored.push({ emoji: info.emoji, score, index });
  });
  return scored
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((row) => row.emoji);
}

/** Puts an emoji at the front of the recent list, once. */
export function rememberEmoji(
  recent: readonly string[],
  emoji: string,
  max = MAX_RECENT_EMOJIS,
): string[] {
  return [emoji, ...recent.filter((item) => item !== emoji)].slice(0, max);
}

/** Reads a stored recent list, ignoring anything that isn't a list of strings. */
export function parseRecentEmojis(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const list: unknown = JSON.parse(value);
    return Array.isArray(list)
      ? list.filter((item): item is string => typeof item === "string").slice(0, MAX_RECENT_EMOJIS)
      : [];
  } catch {
    return [];
  }
}

function escape(word: string) {
  return word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
