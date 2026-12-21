import type { Activity, ActivityEntry } from "@/core/types";
export interface LogScreenProps {
  showBack?: boolean;
}
export interface RecentActivitiesRailProps {
  activities: Activity[];
  entries: ActivityEntry[];
  onSelect: (activity: Activity) => void;
  onEdit: (activity: Activity) => void;
  onCreate: () => void;
  onSeeAll: () => void;
}
export interface LoggerProps {
  activity: Activity;
  initialDate?: Date;
  initialQuantity?: number;
  onLogged?: (entry: import("@/core/types").ActivityEntry) => void;
  onClose: () => void;
}
export type LogStep =
  | "quantity"
  | "photos"
  | "shared"
  | "difficulty"
  | "metrics"
  | "queued"
  | "saved"
  | "done";
export interface FriendResult {
  userId: string;
  username: string;
  name?: string | null;
  picture?: string | null;
}
export interface FriendPickerProps {
  value?: FriendResult;
  onChange: (friend: FriendResult | undefined) => void;
}
