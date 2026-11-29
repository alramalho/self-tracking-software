import { useMemo, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, { FadeIn, SlideInDown, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Search, Settings2, X } from "lucide-react-native";
import { emojiLabel } from "@tsw/prisma/emoji";
import { Text } from "@/components/typography/Text";
import { useColors } from "@/components/theme";
import { useRecentEmojis } from "./recent";
import { EMOJI_COLUMNS, HEADER_HEIGHT, emojiRows, rowLayout } from "./rows";
import type { EmojiRow } from "./rows";
import type { EmojiPanelProps } from "./types";

const sidePadding = 12;

/** Every emoji, searchable, as a bottom panel inside the picker's own modal. */
export function EmojiPanel({ selectedEmojis, onPick, onEditTray, onClose }: EmojiPanelProps) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reduced = useReducedMotion();
  const { recent, remember } = useRecentEmojis();
  const [query, setQuery] = useState("");
  const rows = useMemo(() => emojiRows(query, recent), [query, recent]);
  const width = Math.min(window.width, 672);
  const cell = Math.floor((width - sidePadding * 2) / EMOJI_COLUMNS);
  const getItemLayout = useMemo(() => rowLayout(rows, cell), [rows, cell]);

  const pick = (emoji: string) => {
    remember(emoji);
    onPick(emoji);
  };

  const renderRow = ({ item }: { item: EmojiRow }) =>
    item.kind === "header" ? (
      <View
        style={{
          height: HEADER_HEIGHT,
          justifyContent: "flex-end",
          paddingBottom: 6,
          paddingHorizontal: sidePadding + 4,
        }}
      >
        <Text style={{ color: c.muted, fontSize: 13, fontWeight: "600" }}>{item.title}</Text>
      </View>
    ) : (
      <View style={{ flexDirection: "row", height: cell, paddingHorizontal: sidePadding }}>
        {item.emojis.map((emoji) => {
          const selected = selectedEmojis.includes(emoji);
          return (
            <Pressable
              key={emoji}
              accessibilityRole="button"
              accessibilityLabel={`React with ${emojiLabel(emoji)}`}
              accessibilityState={{ selected }}
              onPress={() => pick(emoji)}
              style={({ pressed }) => ({
                width: cell,
                height: cell,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 12,
                backgroundColor: selected
                  ? `${c.accent}40`
                  : pressed
                    ? c.soft
                    : "transparent",
              })}
            >
              <Text style={{ fontSize: Math.min(30, cell * 0.62), lineHeight: cell * 0.8 }}>
                {emoji}
              </Text>
            </Pressable>
          );
        })}
      </View>
    );

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View
        entering={reduced ? undefined : FadeIn.duration(150)}
        style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.35)" }]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close emoji list"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <KeyboardAvoidingView
        pointerEvents="box-none"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1, justifyContent: "flex-end" }}
      >
        <Animated.View
          testID="emoji-panel"
          entering={reduced ? undefined : SlideInDown.duration(220)}
          style={{
            width,
            alignSelf: "center",
            height: Math.round(window.height * 0.7),
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            backgroundColor: c.bg,
            paddingTop: 8,
            shadowColor: "#000",
            shadowOpacity: 0.2,
            shadowRadius: 16,
            elevation: 12,
          }}
        >
          <View
            style={{
              alignSelf: "center",
              width: 36,
              height: 5,
              borderRadius: 3,
              backgroundColor: c.soft,
              marginBottom: 8,
            }}
          />
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: sidePadding,
              paddingBottom: 4,
            }}
          >
            <View
              style={{
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                height: 40,
                borderRadius: 12,
                paddingHorizontal: 12,
                backgroundColor: c.soft,
              }}
            >
              <Search size={16} color={c.muted} />
              <TextInput
                accessibilityLabel="Search emoji"
                value={query}
                onChangeText={setQuery}
                placeholder="Search emoji"
                placeholderTextColor={c.muted}
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing"
                returnKeyType="search"
                style={{ flex: 1, color: c.text, fontSize: 16, paddingVertical: 0 }}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit your reaction tray"
              onPress={onEditTray}
              hitSlop={4}
              style={styles.iconButton}
            >
              <Settings2 size={20} color={c.text} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close emoji list"
              onPress={onClose}
              hitSlop={4}
              style={styles.iconButton}
            >
              <X size={20} color={c.text} />
            </Pressable>
          </View>
          <FlatList
            data={rows}
            keyExtractor={(row) => row.key}
            renderItem={renderRow}
            getItemLayout={getItemLayout}
            initialNumToRender={14}
            maxToRenderPerBatch={12}
            windowSize={9}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
            ListEmptyComponent={
              <Text style={{ color: c.muted, textAlign: "center", marginTop: 32 }}>
                No emoji for “{query.trim()}”
              </Text>
            }
          />
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  iconButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 20,
  },
});
