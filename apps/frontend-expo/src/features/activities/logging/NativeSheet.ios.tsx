import { useEffect, useMemo, useRef, useState } from "react";
import { Platform, View, useWindowDimensions } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { BottomSheet, Group, Host, RNHostView } from "@expo/ui/swift-ui";
import { environment, presentationDragIndicator } from "@expo/ui/swift-ui/modifiers";
import { useColors } from "@/components/ui";
import { NativeSheetSlot, type NativeSheetProps } from "./nativeSheetContext";

// iOS 26 draws a content-sized system sheet in Liquid Glass; older iOS keeps the drawn sheet.
export const nativeSheetAvailable =
  Number.parseInt(String(Platform.Version), 10) >= 26 &&
  !!requireOptionalNativeModule("ExpoUI");

// A system (SwiftUI) sheet sized to its content. The drawers inside draw in place (see
// LoggingDrawer). The parent unmounts only after the sheet has slid away, so iOS is never left
// with a sheet whose presenter is gone.
export function NativeSheet({ onClose, children }: NativeSheetProps) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const [presented, setPresented] = useState(true);
  const shown = useRef(true);
  const closing = useRef(false);
  const mounted = useRef(true);
  const onSwipe = useRef<() => void>(undefined);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const show = (value: boolean) => {
    shown.current = value;
    setPresented(value);
  };
  const close = () => {
    closing.current = true;
    if (shown.current) show(false);
    else onClose();
  };
  const slot = useMemo<NativeSheetSlot>(
    () => ({
      setOnSwipe: (fn) => {
        onSwipe.current = fn;
      },
    }),
    [],
  );
  return (
    <Host style={{ position: "absolute", width: 0, height: 0 }}>
      <BottomSheet
        isPresented={presented}
        fitToContents
        onIsPresentedChange={(value) => {
          if (!value) shown.current = false;
          setPresented(value);
        }}
        onDismiss={() => {
          if (closing.current) return onClose();
          // Swiped away: the drawer decides. A refusal (a save in progress) brings it back.
          onSwipe.current?.();
          setTimeout(() => {
            if (mounted.current && !closing.current) show(true);
          }, 350);
        }}
      >
        <Group
          modifiers={[
            presentationDragIndicator("visible"),
            environment("colorScheme", c.dark ? "dark" : "light"),
          ]}
        >
          <RNHostView matchContents>
            <View style={{ width }}>
              <NativeSheetSlot.Provider value={slot}>{children(close)}</NativeSheetSlot.Provider>
            </View>
          </RNHostView>
        </Group>
      </BottomSheet>
    </Host>
  );
}
