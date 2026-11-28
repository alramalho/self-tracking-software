import type { AppNotification } from "@/features/social/types";

export interface NotificationRowProps {
  notification: AppNotification;
}

export interface NotificationAvatarProps extends NotificationRowProps {
  emoji?: string;
}
