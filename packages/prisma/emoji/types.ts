export interface EmojiInfo {
  emoji: string;
  group: number;
  label: string;
  /** Label and keywords, lowercased, for search. */
  words: string;
}

export interface EmojiSection {
  key: string;
  title: string;
  emojis: string[];
}
