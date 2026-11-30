import type { NativeSheetProps } from "./nativeSheetContext";

// Web and Android keep the drawn sheet (LoggingDrawer's own modal).
export const nativeSheetAvailable = false;

export function NativeSheet({ onClose, children }: NativeSheetProps) {
  return <>{children(onClose)}</>;
}
