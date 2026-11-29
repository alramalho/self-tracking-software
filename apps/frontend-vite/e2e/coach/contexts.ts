// Stand-ins for the app's data contexts and API, so the real components render without signing in.
import axios from "axios";
import { activities, activityEntries, followThrough, metricEntries, metrics, plans } from "./data";

export const requests: { method: string; url: string; body: unknown }[] = [];
(window as unknown as { __requests: typeof requests }).__requests = requests;

const api = axios.create();
api.defaults.adapter = async (config) => {
  const url = config.url ?? "";
  const body = config.data ? JSON.parse(config.data as string) : undefined;
  requests.push({ method: (config.method ?? "get").toUpperCase(), url, body });
  let data: unknown = {};
  if (url === "/follow-through") data = structuredClone(followThrough);
  else if (url === "/follow-through/reach-outs") {
    followThrough.state.pausedAt = body.enabled ? null : new Date().toISOString();
    followThrough.state.monitoring.outreachPaused = !body.enabled;
  } else if (url.endsWith("/coverage/skip")) {
    const state = followThrough.state as { coverage?: Record<string, unknown> };
    state.coverage = { ...state.coverage, [url.split("/")[3]]: { skips: 1, skippedAt: new Date().toISOString() } };
  } else if (url.startsWith("/follow-through/plans/")) {
    followThrough.state.supports[url.split("/").at(-1)!] = body;
  } else if (url.startsWith("/follow-through/nudges/")) {
    for (const r of followThrough.state.monitoring.requests) if (r.messageId === url.split("/").at(-1)) r.resolvedAt = new Date().toISOString();
  } else if (url === "/ai/coach/attention") data = { attentionItems: [] };
  else if (url === "/voice-logs/coverage")
    data = {
      coverage: /week 3/i.test(body.said)
        ? { pace: "AHEAD", covered: body.said, suggestion: { message: "You're past numbers already. Thursday moves on to ordering food.", chatId: "coach", messageId: "coverage-1" } }
        : { pace: "ON_TRACK", covered: body.said, suggestion: null },
    };
  else if (url === "/circles/mine") data = [];
  return { data, status: 200, statusText: "OK", headers: {}, config };
};
export const useApiWithAuth = () => api;

export const usePlans = () => ({
  plans,
  isLoadingPlans: false,
  pausePlan: async () => {},
  resumePlan: async () => {},
  archivePlan: async () => {},
  unarchivePlan: async () => {},
  deletePlan: async () => {},
});
export const useActivities = () => ({
  activities,
  activityEntries,
  isLoadingActivityEntries: false,
  upsertActivityEntry: async ({ entry }: { entry: { id: string; description?: string } }) => {
    requests.push({ method: "PUT", url: `/activities/activity-entries/${entry.id}`, body: entry });
  },
});
export const useMetrics = () => ({ metrics, entries: metricEntries });
const dark = new URLSearchParams(location.search).get("theme") === "dark";
// One object for every render, like react-query gives, so effects keyed on it settle.
const currentUserValue = {
  currentUser: {
    username: "alex",
    name: "Alex",
    coachPersonality: "CHAMPION",
    planType: "PLUS",
    preferredCoachingHour: 20,
    themeBaseColor: "AMBER",
    reactionEmojis: ["🔥", "💪", "❤️"],
    aiConsentGrantedAt: new Date().toISOString(),
  },
  isAdmin: false,
  updateUser: async () => {},
  isUpdatingUser: false,
  deleteAccount: async () => {},
  isDeletingAccount: false,
};
export const useCurrentUser = () => currentUserValue;
export const useTheme = () => ({
  effectiveTheme: "blue",
  themeMode: dark ? "dark" : "light",
  updateTheme: async () => {},
  updateThemeMode: async () => {},
});
export const useNotifications = () => ({
  notificationCount: 0,
  isPushGranted: true,
  setIsPushGranted: () => {},
  requestPermission: async () => true,
});
export const useAuth = () => ({ signOut: async () => {} });
export const useSession = () => ({});
export const useUser = () => ({});
export const useDemoAchievement = () => ({ setDemoAchievementType: () => {} });
export const useUpgrade = () => ({ setShowUpgradePopover: () => {} });

// A realistic inbox: two unread (reaction, photo), three seen (coach, comment, older reaction), one dismissed.
const ago = (minutes: number) => new Date(Date.now() - minutes * 60000);
const face = "/images/coaches/helly/01_neutral.png";
const inbox = [
  { id: "n-reaction", type: "INFO", status: "PROCESSED", title: "", message: "@liocas reacted to your activity with 🚀", createdAt: ago(4), relatedData: { activityEntryId: "e1", reactorPicture: face, reactorName: "Lia Borges", reactorUsername: "liocas" } },
  { id: "n-photo", type: "INFO", status: "PROCESSED", title: "hey Alex 👋", message: "@liocas added photos to 🏋️ gym strength training 📸", createdAt: ago(95), relatedData: { activityEntryId: "e1", userPicture: face, userName: "Lia Borges", userUsername: "liocas" } },
  { id: "n-coach", type: "COACH", status: "OPENED", title: "", message: "Two runs left this week — Thursday still works?", createdAt: ago(60 * 20), relatedData: null },
  { id: "n-comment", type: "INFO", status: "OPENED", title: "", message: '@sam commented on your 🏃 Running: "Great pace!"', createdAt: ago(60 * 50), relatedData: { activityEntryId: "e1", commenterName: "Sam", commenterUsername: "sam" } },
  { id: "n-old", type: "INFO", status: "OPENED", title: "", message: "@liocas reacted to your activity with 🔥", createdAt: ago(60 * 24 * 9), relatedData: { activityEntryId: "e1", reactorPicture: face, reactorName: "Lia Borges", reactorUsername: "liocas" } },
  { id: "n-dismissed", type: "INFO", status: "CONCLUDED", title: "", message: "Dismissed notice", createdAt: ago(10), relatedData: null },
];
const markNotificationAsOpened = async (ids: string[]) => {
  requests.push({ method: "POST", url: "/notifications/mark-notifications-opened", body: { notification_ids: ids } });
};
export const useDataNotifications = () => ({
  notifications: new URLSearchParams(location.search).get("inbox") === "empty" ? [] : inbox,
  isLoadingNotifications: false,
  markNotificationAsOpened,
});
