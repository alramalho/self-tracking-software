// The web Notifications list, same as the iPhone screen: avatar rows under New and Earlier, the row opens the notice.
import { useDataNotifications } from "@/contexts/notifications";
import { useCurrentUser } from "@/contexts/users";
import { getCoachPersonalityConfig } from "@/lib/coachPersonality";
import { SettingsGroup } from "@/components/profile/SettingsGroup";
import { useNavigate } from "@tanstack/react-router";
import { type Notification } from "@tsw/prisma";
import {
  isUnread,
  notificationActor,
  notificationText,
  shownNotifications,
  splitSections,
  timeAgo,
} from "@tsw/prisma/notifications";
import { Bell, ChevronRight } from "lucide-react";
import React, { useEffect, useState } from "react";
import { Skeleton } from "./ui/skeleton";

interface NotificationsProps {
  onClose?: () => void;
}

interface NotificationRowProps {
  notification: Notification;
  onClose?: () => void;
}

interface NotificationAvatarProps {
  notification: Notification;
  emoji?: string;
}

type Destination =
  | { to: "/"; search: { activityEntryId: string } }
  | { to: "/profile/$username"; params: { username: string } }
  | { to: "/join-plan/$invitationId"; params: { invitationId: string } }
  | { to: "/coach" };

/** Where tapping a notice goes on the web: the activity, the plan invite, the coach or the person. */
function destination(notification: Notification): Destination | null {
  const data = (notification.relatedData ?? {}) as Record<string, unknown>;
  if (typeof data.activityEntryId === "string")
    return { to: "/", search: { activityEntryId: data.activityEntryId } };
  if (notification.type === "PLAN_INVITATION" && notification.relatedId)
    return { to: "/join-plan/$invitationId", params: { invitationId: notification.relatedId } };
  if (notification.type === "COACH") return { to: "/coach" };
  const username = [data.username, data.userUsername, data.reactorUsername, data.commenterUsername].find(
    (value): value is string => typeof value === "string" && !!value,
  );
  return username ? { to: "/profile/$username", params: { username } } : null;
}

const Notifications: React.FC<NotificationsProps> = ({ onClose }) => {
  const { notifications, isLoadingNotifications, markNotificationAsOpened } = useDataNotifications();
  // Opening the list counts as seeing it. What was unread stays under New for this visit.
  const [freshIds, setFreshIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!notifications || freshIds) return;
    const unread = notifications.filter(isUnread).map((n) => n.id);
    setFreshIds(new Set(unread));
    if (unread.length) void markNotificationAsOpened(unread);
  }, [notifications, freshIds, markNotificationAsOpened]);

  if (isLoadingNotifications) {
    return (
      <div className="rounded-[20px] bg-card px-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="flex items-center gap-3 py-3">
            <Skeleton className="h-11 w-11 rounded-full" />
            <Skeleton className="h-4 flex-1" />
          </div>
        ))}
      </div>
    );
  }

  const shown = shownNotifications(notifications ?? []);
  if (shown.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2.5 py-16 text-center">
        <Bell size={40} strokeWidth={1.5} className="text-muted-foreground" />
        <h2 className="text-[17px] font-semibold text-foreground">You're all caught up</h2>
        <p className="text-muted-foreground">Reactions, comments and photos from friends show up here.</p>
      </div>
    );
  }

  const { fresh, earlier } = splitSections(shown, freshIds ?? new Set());
  return (
    <div className="flex flex-col gap-4">
      <SettingsGroup title={fresh.length ? "New" : undefined}>
        {fresh.map((n) => (
          <NotificationRow key={n.id} notification={n} onClose={onClose} />
        ))}
      </SettingsGroup>
      <SettingsGroup title={fresh.length ? "Earlier" : undefined}>
        {earlier.map((n) => (
          <NotificationRow key={n.id} notification={n} onClose={onClose} />
        ))}
      </SettingsGroup>
    </div>
  );
};

function NotificationRow({ notification, onClose }: NotificationRowProps) {
  const navigate = useNavigate();
  const target = destination(notification);
  const { handle, rest, emoji } = notificationText(notification);
  const when = timeAgo(notification.createdAt);
  return (
    <button
      type="button"
      disabled={!target}
      aria-label={[handle, rest, emoji, when].filter(Boolean).join(" ")}
      onClick={() => {
        if (!target) return;
        onClose?.();
        navigate(target as never);
      }}
      className="flex w-full items-center gap-3 py-3 text-left active:opacity-60 disabled:cursor-default"
    >
      <NotificationAvatar notification={notification} emoji={emoji} />
      <p className="line-clamp-3 flex-1 text-[15px] leading-5 text-foreground">
        {handle && <span className="font-bold">{handle}</span>}
        {rest}
        {when && <span className="ml-1.5 text-muted-foreground">{when}</span>}
      </p>
      {target && <ChevronRight size={18} className="shrink-0 text-muted-foreground" />}
    </button>
  );
}

function NotificationAvatar({ notification, emoji }: NotificationAvatarProps) {
  const { currentUser } = useCurrentUser();
  const actor = notificationActor(notification);
  return (
    <div className="relative h-11 w-11 shrink-0">
      {notification.type === "COACH" ? (
        <img
          src={getCoachPersonalityConfig(currentUser?.coachPersonality).avatar}
          alt=""
          className="h-11 w-11 object-contain"
        />
      ) : actor?.picture ? (
        <img src={actor.picture} alt="" className="h-11 w-11 rounded-full bg-muted object-cover" />
      ) : (
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted">
          {actor?.name ? (
            <span className="text-[17px] font-semibold text-foreground">{actor.name.slice(0, 1).toUpperCase()}</span>
          ) : (
            <Bell size={20} strokeWidth={1.8} className="text-muted-foreground" />
          )}
        </div>
      )}
      {emoji && (
        <span className="absolute -bottom-1 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-card text-sm leading-none">
          {emoji}
        </span>
      )}
    </div>
  );
}

export default Notifications;
