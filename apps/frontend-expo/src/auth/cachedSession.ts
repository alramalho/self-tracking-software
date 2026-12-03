import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SessionBootInput, SessionBootState } from "./types";

const KEY = "trackingso:last-session-user-id";

export async function loadCachedSessionUserId(): Promise<string | null> {
  try {
    const value = await AsyncStorage.getItem(KEY);
    return value?.trim() || null;
  } catch {
    return null;
  }
}

export async function saveCachedSessionUserId(userId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, userId);
  } catch {
    // Non-fatal: online auth still works normally.
  }
}

export async function clearCachedSessionUserId(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // Non-fatal.
  }
}

/**
 * Resolves the active session during cold start.
 * On bad internet, Clerk's initial network fetch can hang for 30-60s before falling back to
 * its resource cache; if this device already has a signed-in userId, we open immediately into
 * cached offline mode after a short grace window while Clerk finishes loading in the background.
 */
export function resolveSessionBoot(input: SessionBootInput): SessionBootState {
  if (input.switchingTo) {
    return {
      isLoaded: false,
      isSignedIn: false,
      userId: null,
      isOfflineAuth: false,
    };
  }
  if (input.clerkLoaded && input.rememberedLoaded) {
    return {
      isLoaded: true,
      isSignedIn: input.clerkSignedIn,
      userId: input.clerkUserId,
      isOfflineAuth: false,
    };
  }
  if (
    !input.clerkLoaded &&
    input.bootTimedOut &&
    input.cachedLoaded &&
    input.cachedUserId
  ) {
    return {
      isLoaded: true,
      isSignedIn: true,
      userId: input.cachedUserId,
      isOfflineAuth: true,
    };
  }
  return {
    isLoaded: false,
    isSignedIn: false,
    userId: null,
    isOfflineAuth: false,
  };
}
