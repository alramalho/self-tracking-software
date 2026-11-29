import { Stack } from "expo-router";

// Your own profile is the bottom of this tab's stack, even when the tab is
// first opened on someone else's profile (see openProfile).
export const unstable_settings = { anchor: "index" };

export default function ProfileLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
