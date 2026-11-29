import { router } from "expo-router";
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/(tabs)");
}

// Someone else's profile always opens on top of your own in the Profile tab,
// so tapping the tab again pops back to you instead of staying on them.
export function openProfile(username: string | null | undefined) {
  if (!username) return;
  router.push(`/profile/${encodeURIComponent(username)}`, { withAnchor: true });
}

// For links that may point at a profile (notifications, push taps).
export function openRoute(path: string) {
  router.push(path as never, { withAnchor: path.startsWith("/profile/") });
}
