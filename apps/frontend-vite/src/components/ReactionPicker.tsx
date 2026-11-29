import React from "react";
import { Plus, Smile } from "lucide-react";
import { useState } from "react";
import { motion } from "framer-motion";
import { useCurrentUser } from "@/contexts/users";
import { normalizeReactionEmojis } from "@tsw/prisma/reactions";
import { getThemeVariants } from "@/utils/theme";
import { useThemeColors } from "@/hooks/useThemeColors";
import ReactionEmojiDrawer from "./ReactionEmojiDrawer";
import ReactionEmojiSheet from "./ReactionEmojiSheet";

interface ReactionPickerProps {
  show: boolean;
  onToggle: () => void;
  onSelect: (emoji: string) => void;
  variant?: "overlay" | "inline";
  selectedEmojis?: string[];
}

/** Your own tray of emojis plus + for every emoji. Same as the iPhone tray. */
const ReactionPicker: React.FC<ReactionPickerProps> = ({
  show,
  onToggle,
  onSelect,
  variant = "inline",
  selectedEmojis = [],
}) => {
  const themeColors = useThemeColors();
  const variants = getThemeVariants(themeColors.raw);
  const isOverlay = variant === "overlay";
  const { currentUser } = useCurrentUser();
  const [allOpen, setAllOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const reactionEmojis = normalizeReactionEmojis(currentUser?.reactionEmojis);

  const sheets = (
    <>
      <ReactionEmojiSheet
        open={allOpen}
        onOpenChange={setAllOpen}
        selectedEmojis={selectedEmojis}
        onPick={onSelect}
        onEditTray={() => {
          setAllOpen(false);
          // Let the emoji sheet slide away before the tray editor comes up.
          window.setTimeout(() => setCustomizeOpen(true), 300);
        }}
      />
      <ReactionEmojiDrawer
        open={customizeOpen}
        onOpenChange={setCustomizeOpen}
      />
    </>
  );

  if (show) {
    return (
      <>
        <motion.div
          data-testid="reaction-tray"
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", stiffness: 520, damping: 30, mass: 0.6 }}
          style={{
            transformOrigin: "right bottom",
            width: (reactionEmojis.length + 1) * 40 + 4,
            gridTemplateColumns: `repeat(${reactionEmojis.length + 1}, minmax(0, 1fr))`,
          }}
          className={`inline-grid max-w-[calc(100vw-1rem)] items-center rounded-full border p-[2px] shadow-md ${
            isOverlay
              ? "border-white/40 bg-white/85 backdrop-blur-sm"
              : "border-muted-foreground/20 bg-background"
          }`}
        >
          {reactionEmojis.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={`React with ${emoji}`}
              aria-pressed={selectedEmojis.includes(emoji)}
              onClick={(event) => {
                event.stopPropagation();
                onSelect(emoji);
              }}
              className={`flex h-11 w-full min-w-0 items-center justify-center rounded-full text-2xl transition-transform hover:scale-125 active:scale-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                selectedEmojis.includes(emoji) ? "bg-slate-950/15" : "bg-transparent"
              }`}
            >
              {emoji}
            </button>
          ))}
          <button
            type="button"
            aria-label="More emojis"
            title="More emojis"
            onClick={(event) => {
              event.stopPropagation();
              setAllOpen(true);
            }}
            className="flex h-11 w-full min-w-0 items-center justify-center rounded-full bg-transparent transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-slate-950/10 text-slate-950">
              <Plus className="h-[18px] w-[18px]" strokeWidth={2.75} />
            </span>
          </button>
        </motion.div>
        {sheets}
      </>
    );
  }

  if (isOverlay) {
    return (
      <>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          aria-label="React"
          className={`inline-flex ${variants.card.glassBg} border border-white/20 backdrop-blur-sm items-center space-x-1 rounded-full p-2 transition-all shadow-md`}
        >
          <Smile className={`h-6 w-6 text-foreground`} />
        </button>
        {sheets}
      </>
    );
  }

  return (
    <>
      <button
        onClick={onToggle}
        className="text-muted-foreground hover:text-foreground text-sm flex items-center gap-1 mb-3"
      >
        <Smile className="h-4 w-4" />
        Add reaction
      </button>
      {sheets}
    </>
  );
};

export default ReactionPicker;
