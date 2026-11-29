import { emojiSections, searchEmojis } from "@tsw/prisma/emoji";

export type EmojiRow =
  | { kind: "header"; key: string; title: string }
  | { kind: "emojis"; key: string; emojis: string[] };

export const EMOJI_COLUMNS = 8;
export const HEADER_HEIGHT = 36;

function chunk(key: string, emojis: readonly string[]): EmojiRow[] {
  const rows: EmojiRow[] = [];
  for (let i = 0; i < emojis.length; i += EMOJI_COLUMNS) {
    rows.push({ kind: "emojis", key: `${key}-${i}`, emojis: emojis.slice(i, i + EMOJI_COLUMNS) });
  }
  return rows;
}

/** The full sheet's list: search results, or Recent followed by every group. */
export function emojiRows(query: string, recent: readonly string[]): EmojiRow[] {
  if (query.trim()) return chunk("search", searchEmojis(query));
  const sections = [
    ...(recent.length ? [{ key: "recent", title: "Recent", emojis: [...recent] }] : []),
    ...emojiSections(),
  ];
  return sections.flatMap((section) => [
    { kind: "header" as const, key: `${section.key}-title`, title: section.title },
    ...chunk(section.key, section.emojis),
  ]);
}

/** Row offsets for FlatList's getItemLayout, so long lists scroll without measuring. */
export function rowLayout(rows: EmojiRow[], cell: number) {
  const offsets: number[] = [];
  let offset = 0;
  for (const row of rows) {
    offsets.push(offset);
    offset += row.kind === "header" ? HEADER_HEIGHT : cell;
  }
  return (_: unknown, index: number) => ({
    index,
    offset: offsets[index] ?? 0,
    length: rows[index]?.kind === "header" ? HEADER_HEIGHT : cell,
  });
}
