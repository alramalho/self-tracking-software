import { createContext, type ReactNode } from "react";

/** Set inside a native sheet: the drawer at its root draws in place instead of opening its own modal. */
export interface NativeSheetSlot {
  /** What a swipe-down means for the drawer showing now (its own close). */
  setOnSwipe(close: () => void): void;
}

export const NativeSheetSlot = createContext<NativeSheetSlot | null>(null);

export interface NativeSheetProps {
  onClose: () => void;
  /** Gets the close to use inside: it slides the sheet away, then calls `onClose`. */
  children: (close: () => void) => ReactNode;
}
