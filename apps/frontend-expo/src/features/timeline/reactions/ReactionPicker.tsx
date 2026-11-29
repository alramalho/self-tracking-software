import { useEffect, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, { ZoomIn, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Plus, Smile } from "lucide-react-native";
import { useCurrentUser } from "@/data/queries";
import { useColors } from "@/components/theme";
import { EmojiPanel } from "./EmojiPanel";
import { ReactionEmojiSheet } from "./ReactionEmojiSheet";
import { MAX_REACTION_EMOJIS, normalizeReactionEmojis } from "./types";
import type { ReactionAnchor, ReactionPickerProps } from "./types";

const reactionButtonSize = 40;
const pickerPadding = 2;
const pickerWidth =
  (MAX_REACTION_EMOJIS + 1) * reactionButtonSize + pickerPadding * 2;
const pickerHeight = 48;
const gap = 8;

type Open = { kind: "tray"; anchor: ReactionAnchor } | { kind: "all" };

function tick() {
  if (Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {});
}

/**
 * The smile button and its tray: your own emojis plus + for every emoji. It opens on the next
 * frame (no system fade) and closes the moment you pick; the card shows the reaction at once.
 */
export function ReactionPicker({
  overlay = false,
  disabled,
  onSelect,
  selectedEmojis = [],
}: ReactionPickerProps) {
  const c = useColors();
  const user = useCurrentUser();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reduced = useReducedMotion();
  const trigger = useRef<View>(null);
  const [open, setOpen] = useState<Open>();
  const [customizing, setCustomizing] = useState(false);
  // iOS presents the customize sheet only once this modal has gone.
  const editAfterClose = useRef(false);
  const reactions = normalizeReactionEmojis(user.data?.reactionEmojis);
  const close = () => setOpen(undefined);
  useEffect(() => setOpen(undefined), [window.width, window.height]);

  const pick = (emoji: string) => {
    tick();
    close();
    onSelect(emoji);
  };
  const editTray = () => {
    if (Platform.OS === "ios") editAfterClose.current = true;
    else setCustomizing(true);
    close();
  };

  const anchor = open?.kind === "tray" ? open.anchor : undefined;
  const width = Math.min(
    pickerWidth,
    window.width - insets.left - insets.right - 16,
  );
  const buttonWidth = (width - pickerPadding * 2 - 2) / (MAX_REACTION_EMOJIS + 1);
  const left = anchor
    ? Math.max(
        insets.left + 8,
        Math.min(
          anchor.x + anchor.width - width,
          window.width - insets.right - width - 8,
        ),
      )
    : 0;
  const above = !!anchor && anchor.y - pickerHeight - gap >= insets.top + gap;
  const top = anchor
    ? above
      ? anchor.y - pickerHeight - gap
      : Math.min(
          anchor.y + anchor.height + gap,
          window.height - insets.bottom - pickerHeight - gap,
        )
    : 0;

  return (
    <>
      <Pressable
        ref={trigger}
        collapsable={false}
        accessibilityRole="button"
        accessibilityLabel="React"
        accessibilityState={{ expanded: !!open, disabled }}
        disabled={disabled}
        onPressIn={tick}
        onPress={() =>
          trigger.current?.measureInWindow((x, y, width, height) =>
            setOpen({ kind: "tray", anchor: { x, y, width, height } }),
          )
        }
        style={[
          styles.trigger,
          overlay && {
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.2)",
            backgroundColor: c.dark
              ? "rgba(39,39,42,0.7)"
              : "rgba(250,250,250,0.7)",
          },
        ]}
      >
        <Smile size={24} color={c.text} />
      </Pressable>
      <Modal
        visible={!!open}
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
        onDismiss={() => {
          if (!editAfterClose.current) return;
          editAfterClose.current = false;
          setCustomizing(true);
        }}
      >
        {open?.kind === "all" ? (
          <EmojiPanel
            selectedEmojis={selectedEmojis}
            onPick={pick}
            onEditTray={editTray}
            onClose={close}
          />
        ) : (
          <View
            style={styles.screen}
            accessibilityViewIsModal
            onAccessibilityEscape={close}
          >
            <Pressable
              testID="reaction-picker-backdrop"
              accessibilityRole="button"
              accessibilityLabel="Dismiss reactions"
              onPress={close}
              style={StyleSheet.absoluteFill}
            />
            {anchor && (
              <Animated.View
                testID="reaction-picker"
                entering={
                  reduced
                    ? undefined
                    : ZoomIn.springify().damping(18).stiffness(420).mass(0.6)
                }
                style={[
                  styles.picker,
                  {
                    left,
                    top,
                    width,
                    transformOrigin: above ? "right bottom" : "right top",
                    backgroundColor: overlay ? "rgba(255,255,255,0.86)" : "#fff",
                    borderColor: overlay
                      ? "rgba(255,255,255,0.2)"
                      : "rgba(128,128,128,0.2)",
                  },
                ]}
              >
                <View style={styles.pickerRow}>
                  {reactions.map((emoji) => {
                    const selected = selectedEmojis.includes(emoji);
                    return (
                      <Pressable
                        key={emoji}
                        accessibilityRole="button"
                        accessibilityLabel={emoji}
                        accessibilityState={{ selected }}
                        onPress={() => pick(emoji)}
                        style={({ pressed }) => [
                          styles.emojiButton,
                          {
                            width: buttonWidth,
                            borderRadius: 22,
                            backgroundColor: selected
                              ? `${c.accent}40`
                              : "transparent",
                            transform: [{ scale: pressed ? 1.25 : 1 }],
                          },
                        ]}
                      >
                        <Text style={styles.emoji}>{emoji}</Text>
                      </Pressable>
                    );
                  })}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="More emojis"
                    onPress={() => {
                      tick();
                      setOpen({ kind: "all" });
                    }}
                    style={({ pressed }) => [
                      styles.emojiButton,
                      { width: buttonWidth, opacity: pressed ? 0.6 : 1 },
                    ]}
                  >
                    <View style={styles.more}>
                      <Plus size={18} color="#111827" strokeWidth={2.75} />
                    </View>
                  </Pressable>
                </View>
              </Animated.View>
            )}
          </View>
        )}
      </Modal>
      <ReactionEmojiSheet
        visible={customizing}
        onClose={() => setCustomizing(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  trigger: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 50,
  },
  picker: {
    position: "absolute",
    alignItems: "center",
    height: pickerHeight,
    padding: 2,
    borderRadius: 50,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 5,
  },
  pickerRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  emojiButton: {
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  more: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(17,24,39,0.08)",
  },
  emoji: { fontSize: 24, lineHeight: 32 },
});
