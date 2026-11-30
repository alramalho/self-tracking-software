import {
  InputAccessoryView,
  Keyboard,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useContext, useEffect, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { X } from "lucide-react-native";
import { StatusBar } from "expo-status-bar";
import { Text } from "@/components/typography/Text";
import { IconButton, useColors } from "@/components/ui";
import type { LoggingDrawerProps } from "./types";
import { NativeSheetSlot } from "./nativeSheetContext";

// The curve iOS sheets use: quick out of the gate, long soft landing.
const SHEET_IN = Easing.bezier(0.32, 0.72, 0, 1);

// The "Done" bar over the number pad, for inputs that name it.
function DoneBar() {
  const c = useColors();
  if (Platform.OS !== "ios") return null;
  return (
    <InputAccessoryView nativeID="logging-input-done" backgroundColor={c.bg}>
      <View
        style={{
          alignItems: "flex-end",
          borderTopWidth: 1,
          borderColor: c.inputBorder,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Done editing input"
          onPress={Keyboard.dismiss}
          style={{
            minHeight: 44,
            paddingHorizontal: 20,
            justifyContent: "center",
          }}
        >
          <Text style={{ color: c.accent, fontWeight: "600" }}>Done</Text>
        </Pressable>
      </View>
    </InputAccessoryView>
  );
}

// Inside a native (Liquid Glass) sheet: draw in place on the glass. The sheet brings its own
// grabber, drag and keyboard handling; drawers opened from in here get their own modal again.
function InSheet({
  slot,
  title,
  testID,
  titleAlign,
  contentPadding,
  onClose,
  children,
  footer,
  overlay,
}: LoggingDrawerProps & { slot: NativeSheetSlot; contentPadding: number }) {
  const c = useColors();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  useEffect(() => slot.setOnSwipe(onClose));
  return (
    <NativeSheetSlot.Provider value={null}>
      <View testID={testID} accessibilityViewIsModal // Kept under the full-height detent, where iOS swaps the glass for an opaque sheet.
        style={{ maxHeight: height - insets.top - 56 }}
      >
        <ScrollView
          style={{ flexShrink: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: contentPadding,
            paddingTop: 20,
            paddingBottom: footer ? 8 : 28,
            gap: 18,
          }}
        >
          {/* In the flow, not absolute: touches reach it inside the hosted sheet. */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginRight: -12,
              marginBottom: title ? 0 : -44,
              zIndex: 1,
            }}
          >
            {title && titleAlign === "center" && <View style={{ width: 32 }} />}
            <Text
              accessibilityRole={title ? "header" : undefined}
              style={{
                flex: 1,
                color: c.text,
                fontSize: 24,
                fontWeight: "700",
                textAlign: titleAlign,
              }}
            >
              {title ?? ""}
            </Text>
            <IconButton label="Close" icon={X} onPress={onClose} />
          </View>
          {children}
        </ScrollView>
        {footer && (
          <View style={{ paddingHorizontal: contentPadding, paddingTop: 8, paddingBottom: 12 }}>
            {footer}
          </View>
        )}
        <DoneBar />
      </View>
      {/* Over everything (the celebration), presented from the sheet. */}
      {overlay && (
        <Modal transparent visible animationType={reduced ? "none" : "fade"} statusBarTranslucent>
          {overlay}
        </Modal>
      )}
    </NativeSheetSlot.Provider>
  );
}

// A content-sized bottom sheet that behaves like a native one: the dim fades in place while
// only the sheet slides, the sheet follows a downward drag, and it slides away before closing.
export function LoggingDrawer(props: LoggingDrawerProps) {
  const slot = useContext(NativeSheetSlot);
  if (slot)
    return (
      <InSheet
        {...props}
        slot={slot}
        titleAlign={props.titleAlign ?? "center"}
        contentPadding={props.contentPadding ?? 24}
        testID={props.testID ?? "activity-logging-drawer"}
      />
    );
  return <DrawnSheet {...props} />;
}

function DrawnSheet({
  title,
  testID = "activity-logging-drawer",
  dismissLabel = "Dismiss activity logger",
  titleAlign = "center",
  contentPadding = 24,
  keyboardToolbar = false,
  scrollToEndOnKeyboard = true,
  onClose,
  children,
  footer,
  overlay,
}: LoggingDrawerProps) {
  const c = useColors();
  const reduced = useReducedMotion();
  const scroll = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const availableHeight = height - keyboardHeight;
  const drawerMaxHeight =
    keyboardHeight > 0
      ? Math.max(120, availableHeight - insets.top - 12)
      : Math.max(120, height * 0.88);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const change = Keyboard.addListener("keyboardWillChangeFrame", (event) => {
      setKeyboardHeight(Math.max(0, height - event.endCoordinates.screenY));
    });
    const hide = Keyboard.addListener("keyboardWillHide", () =>
      setKeyboardHeight(0),
    );
    return () => {
      change.remove();
      hide.remove();
    };
  }, [height]);
  // 0 = off screen, 1 = resting. `travel` is the sheet's own height once measured.
  const shown = useSharedValue(reduced ? 1 : 0);
  const dragged = useSharedValue(0);
  const travel = useSharedValue(height);
  const mounted = useRef(true);
  const closing = useRef(false);
  useEffect(() => {
    shown.value = withTiming(1, { duration: 420, easing: SHEET_IN });
    return () => {
      mounted.current = false;
    };
  }, [shown]);
  // The parent may refuse to close (a save in progress): then the sheet comes back up.
  const finishClose = () => {
    onClose();
    setTimeout(() => {
      if (!mounted.current) return;
      closing.current = false;
      dragged.value = 0;
      shown.value = withTiming(1, { duration: 420, easing: SHEET_IN });
    }, 200);
  };
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (reduced) {
      finishClose();
      return;
    }
    shown.value = withTiming(0, { duration: 220, easing: Easing.in(Easing.cubic) }, (finished) => {
      if (finished) runOnJS(finishClose)();
    });
  };
  const drag = PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) =>
      gesture.dy > 8 && Math.abs(gesture.dx) < gesture.dy,
    onPanResponderMove: (_, gesture) => {
      dragged.value = Math.max(0, gesture.dy);
    },
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy > 48 || gesture.vy > 0.7) close();
      else dragged.value = withSpring(0, { damping: 30, stiffness: 320 });
    },
    onPanResponderTerminate: () => {
      dragged.value = withSpring(0, { damping: 30, stiffness: 320 });
    },
  });
  const dim = useAnimatedStyle(() => ({ opacity: shown.value }));
  const sheet = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - shown.value) * travel.value + dragged.value }],
  }));
  return (
    <Modal
      transparent
      visible
      // The modal itself only fades; the sheet's slide is animated below, so the dim never moves.
      animationType={reduced ? "none" : "fade"}
      statusBarTranslucent
      onRequestClose={close}
    >
      <StatusBar style={c.dark ? "light" : "dark"} />
      <View
        style={{
          flex: 1,
          justifyContent: "flex-end",
          paddingBottom: keyboardHeight,
        }}
      >
        <Animated.View style={[StyleSheet.absoluteFill, dim]}>
          <Pressable
            accessibilityLabel={dismissLabel}
            onPress={close}
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: "rgba(0,0,0,0.5)" },
            ]}
          />
        </Animated.View>
        <Animated.View
          testID={testID}
          accessibilityViewIsModal
          onLayout={(event) => {
            travel.value = event.nativeEvent.layout.height;
          }}
          style={[
            {
              flexShrink: 1,
              width: "100%",
              maxWidth: 540,
              alignSelf: "center",
              maxHeight: drawerMaxHeight,
              backgroundColor: c.bg,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              overflow: "hidden",
            },
            sheet,
          ]}
        >
          <View
            {...drag.panHandlers}
            style={{
              height: 24,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View
              style={{
                width: 50,
                height: 5,
                borderRadius: 3,
                backgroundColor: c.muted,
                opacity: 0.2,
              }}
            />
          </View>
          <ScrollView
            ref={scroll}
            onLayout={() => {
              if (
                keyboardToolbar &&
                scrollToEndOnKeyboard &&
                keyboardHeight > 0
              )
                scroll.current?.scrollToEnd({ animated: !reduced });
            }}
            style={{ flexShrink: 1 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: contentPadding,
              paddingTop: 12,
              paddingBottom: footer ? 12 : Math.max(insets.bottom, 16) + 16,
              gap: 20,
            }}
          >
            {title && (
              <Text
                accessibilityRole="header"
                style={{
                  color: c.text,
                  fontSize: 24,
                  fontWeight: "700",
                  textAlign: titleAlign,
                  paddingLeft: titleAlign === "center" ? 32 : 0,
                  paddingRight: 32,
                }}
              >
                {title}
              </Text>
            )}
            {children}
          </ScrollView>
          {/* Pinned under the scroll: the main action never ends up below the fold. */}
          {footer && (
            <View
              style={{
                paddingHorizontal: contentPadding,
                paddingTop: 8,
                paddingBottom: Math.max(insets.bottom, 16) + 8,
              }}
            >
              {footer}
            </View>
          )}
          {keyboardToolbar && keyboardHeight > 0 && (
            <View
              style={{
                borderTopWidth: 1,
                borderColor: c.inputBorder,
                alignItems: "flex-end",
                backgroundColor: c.bg,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Done editing input"
                onPress={Keyboard.dismiss}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 20,
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: c.accent, fontWeight: "600" }}>Done</Text>
              </Pressable>
            </View>
          )}
          {/* Solid backing so content scrolling underneath never shows through the close button. */}
          <View
            style={{
              position: "absolute",
              top: 20,
              right: 12,
              borderRadius: 22,
              backgroundColor: c.bg,
            }}
          >
            <IconButton label="Close" icon={X} onPress={close} />
          </View>
        </Animated.View>
        <DoneBar />
      </View>
      {overlay}
    </Modal>
  );
}
