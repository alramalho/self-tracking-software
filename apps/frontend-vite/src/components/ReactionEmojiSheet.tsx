import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  RECENT_REACTION_EMOJIS_KEY,
  emojiLabel,
  emojiSections,
  parseRecentEmojis,
  rememberEmoji,
  searchEmojis,
} from "@tsw/prisma/emoji";
import { Search, Settings2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

interface ReactionEmojiSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (emoji: string) => void;
  onEditTray: () => void;
  selectedEmojis?: string[];
}

function readRecent(): string[] {
  try {
    return parseRecentEmojis(localStorage.getItem(RECENT_REACTION_EMOJIS_KEY));
  } catch {
    return [];
  }
}

/** Every emoji, searchable, with the ones you used from here first. Same list as the iPhone. */
export default function ReactionEmojiSheet({
  open,
  onOpenChange,
  onPick,
  onEditTray,
  selectedEmojis = [],
}: ReactionEmojiSheetProps) {
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setRecent(readRecent());
  }, [open]);

  const sections = useMemo(() => {
    if (query.trim()) {
      return [{ key: "search", title: "", emojis: searchEmojis(query) }];
    }
    return [
      ...(recent.length ? [{ key: "recent", title: "Recent", emojis: recent }] : []),
      ...emojiSections(),
    ];
  }, [query, recent]);

  const pick = (emoji: string) => {
    const next = rememberEmoji(readRecent(), emoji);
    try {
      localStorage.setItem(RECENT_REACTION_EMOJIS_KEY, JSON.stringify(next));
    } catch {
      // Private mode: the reaction still goes through.
    }
    onPick(emoji);
    onOpenChange(false);
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        className="mx-auto h-[75vh] max-w-2xl px-3 pb-3"
        onClick={(event) => event.stopPropagation()}
      >
        <DrawerHeader className="sr-only">
          <DrawerTitle>All emojis</DrawerTitle>
          <DrawerDescription>Search or pick any emoji to react with.</DrawerDescription>
        </DrawerHeader>
        <div className="flex items-center gap-2 pt-2 pb-1">
          <label className="flex h-10 flex-1 items-center gap-2 rounded-xl bg-muted px-3">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              aria-label="Search emoji"
              placeholder="Search emoji"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
              className="h-full w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
            />
          </label>
          <button
            type="button"
            aria-label="Edit your reaction tray"
            title="Edit your reaction tray"
            onClick={onEditTray}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-muted"
          >
            <Settings2 className="h-5 w-5" />
          </button>
        </div>
        <div className="-mx-1 flex-1 overflow-y-auto overscroll-contain px-1">
          {sections.map((section) => (
            <section
              key={section.key}
              className="[content-visibility:auto] [contain-intrinsic-size:auto_400px]"
            >
              {section.title && (
                <h3 className="px-1 pt-3 pb-1.5 text-[13px] font-semibold text-muted-foreground">
                  {section.title}
                </h3>
              )}
              <div className="grid grid-cols-8 sm:grid-cols-10">
                {section.emojis.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    aria-label={`React with ${emojiLabel(emoji)}`}
                    aria-pressed={selectedEmojis.includes(emoji)}
                    onClick={() => pick(emoji)}
                    className={`flex aspect-square items-center justify-center rounded-xl text-[28px] leading-none transition-transform hover:scale-110 hover:bg-muted ${
                      selectedEmojis.includes(emoji) ? "bg-primary/25" : ""
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </section>
          ))}
          {query.trim() && !sections[0]?.emojis.length && (
            <p className="pt-8 text-center text-sm text-muted-foreground">
              No emoji for “{query.trim()}”
            </p>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
