import type { ReactNode } from "react";
import type { HomeDay, HomeDayItem } from "@tsw/prisma/home-todo";

export interface HomeTileItemProps {
  item: HomeDayItem;
}

export interface HomeDayTileProps {
  day: HomeDay;
  selected: boolean;
  onClick: () => void;
  testPrefix: string;
}

export interface TwoWeeksProps {
  weeks: HomeDay[][];
  selectedKey: string;
  onSelect: (key: string) => void;
  testPrefix?: string;
  todayKey?: string;
  header?: ReactNode;
  resetKey?: string;
}

export interface HomeDayDetailProps {
  day: HomeDay;
  todayKey: string;
  testId?: string;
  onClearUnavailable?: (blockId: string) => void;
  clearingBlockId?: string | null;
  children?: ReactNode;
}

export interface HomeItemRowProps {
  item: HomeDayItem;
  canLog: boolean;
}

export interface HomeProgressProps {
  rows: import("@tsw/prisma/home-todo").HomeProgressRow[];
}

export interface HomeStepsProps {
  value: number;
  target: number;
  /** Tailwind background class for a filled step. */
  color: string;
  label: string;
}
