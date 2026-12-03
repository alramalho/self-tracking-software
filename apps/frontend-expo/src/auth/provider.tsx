import { ClerkProvider, useAuth, useClerk, useUser } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { resourceCache } from "@clerk/expo/resource-cache";
import axios from "axios";
import Constants from "expo-constants";
import { createContext, useContext, useEffect, useState } from "react";
import { Platform } from "react-native";
import { api, setTokenProvider } from "@/data/api";
import type { ChildrenProps } from "@/core/types";
import type { RememberedAccount, Session } from "./types";
import { forget, listAccounts, remember, toAccount } from "./accounts";
import {
  loadRememberedAccounts,
  saveRememberedAccounts,
} from "./rememberedAccounts";
import {
  clearCachedSessionUserId,
  loadCachedSessionUserId,
  resolveSessionBoot,
  saveCachedSessionUserId,
} from "./cachedSession";
import { watchBridge } from "@/native/watch/bridge";
import { unregisterIosNotificationsForLogout } from "@/native/notifications";
const Context = createContext<Session | null>(null);
const OFFLINE_BOOT_GRACE_MS = 1500;
const BOOT_STALL_MS = 6000;
const TOKEN_TIMEOUT_MS = 5000;

async function tokenWithTimeout(
  getToken: () => Promise<string | null>,
): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      getToken().catch(() => null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), TOKEN_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
/** Detaches this device from the active account before another one takes over. */
function leaveActiveAccount() {
  return Promise.allSettled([
    watchBridge.setAccount(null),
    unregisterIosNotificationsForLogout(),
  ]);
}
// Clerk holds one session at a time. The other accounts on this device are
// remembered as switch tokens, which the backend trades for a sign-in ticket.
function ClerkSession({ children }: ChildrenProps) {
  const auth = useAuth({ treatPendingAsSignedOut: false });
  const clerk = useClerk();
  const { user } = useUser();
  const [ready, setReady] = useState(false);
  const [remembered, setRemembered] = useState<RememberedAccount[] | null>(null);
  const [cachedUserId, setCachedUserId] = useState<string | null>(null);
  const [cachedLoaded, setCachedLoaded] = useState(false);
  const [bootTimedOut, setBootTimedOut] = useState(false);
  const [bootStalled, setBootStalled] = useState(false);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const active = user ? toAccount(user) : null;
  const clerkSignedIn = !!auth.isSignedIn;
  useEffect(() => {
    setTokenProvider(() =>
      auth.isLoaded ? tokenWithTimeout(() => auth.getToken()) : Promise.resolve(null),
    );
    setReady(auth.isLoaded);
    return () => setTokenProvider(async () => null);
  }, [auth.getToken, auth.isLoaded]);
  useEffect(() => {
    void loadRememberedAccounts().then(setRemembered);
    void loadCachedSessionUserId().then((id) => {
      setCachedUserId(id);
      setCachedLoaded(true);
    });
  }, []);
  useEffect(() => {
    if (auth.isLoaded) return;
    const grace = setTimeout(() => setBootTimedOut(true), OFFLINE_BOOT_GRACE_MS);
    const stall = setTimeout(() => setBootStalled(true), BOOT_STALL_MS);
    return () => {
      clearTimeout(grace);
      clearTimeout(stall);
    };
  }, [auth.isLoaded]);
  useEffect(() => {
    if (!auth.isLoaded) return;
    if (auth.isSignedIn && auth.userId) {
      setCachedUserId(auth.userId);
      void saveCachedSessionUserId(auth.userId);
    } else if (!auth.isSignedIn && !switchingTo) {
      setCachedUserId(null);
      void clearCachedSessionUserId();
    }
  }, [auth.isLoaded, auth.isSignedIn, auth.userId, switchingTo]);

  const boot = resolveSessionBoot({
    clerkLoaded: ready,
    clerkSignedIn,
    clerkUserId: auth.userId ?? null,
    cachedUserId,
    cachedLoaded,
    bootTimedOut,
    rememberedLoaded: remembered !== null,
    switchingTo,
  });
  const isSignedIn = boot.isSignedIn;

  const updateRemembered = async (
    change: (accounts: RememberedAccount[]) => RememberedAccount[],
  ) => {
    const next = change(await loadRememberedAccounts());
    await saveRememberedAccounts(next);
    setRemembered(next);
    return next;
  };
  /** Keeps the active account on this device, so it can be switched back to. */
  const rememberActive = async () => {
    if (!active) return;
    const stored = (await loadRememberedAccounts()).find(
      (account) => account.userId === active.userId,
    );
    const switchToken: string =
      stored?.switchToken ??
      (await api.post("/auth/switch-tokens")).data.switchToken;
    await updateRemembered((accounts) =>
      remember(accounts, { ...active, switchToken }),
    );
  };
  const logOut = async () => {
    setCachedUserId(null);
    await clearCachedSessionUserId();
    await leaveActiveAccount();
    await auth.signOut();
  };
  /** Signs this device into a remembered account, replacing whoever is active. */
  const activate = async (account: RememberedAccount) => {
    const ticket: string = await api
      .post("/auth/switch", { switchToken: account.switchToken })
      .then((response) => response.data.ticket)
      .catch(async (error) => {
        // The server no longer accepts this token; the account needs a real sign-in.
        if (axios.isAxiosError(error) && error.response?.status === 401)
          await updateRemembered((accounts) => forget(accounts, account.userId));
        throw error;
      });
    setSwitchingTo(account.userId);
    try {
      await logOut();
      const signIn = await clerk.client!.signIn.create({
        strategy: "ticket",
        ticket,
      });
      // Accounts that need a second factor cannot be switched to silently.
      if (!signIn.createdSessionId)
        throw new Error(`Sign in to ${account.name} again.`);
      await clerk.setActive({ session: signIn.createdSessionId });
    } catch (error) {
      setSwitchingTo(null);
      throw error;
    }
  };

  // Once this device holds more than one account, each one that signs in is remembered.
  useEffect(() => {
    if (isSignedIn && remembered?.length) void rememberActive().catch(() => {});
  }, [isSignedIn, active?.userId, remembered === null]);
  // Clerk's native layer hears about a switch a moment after JS does, so the
  // loading screen stays up until it has, instead of flashing the sign-in screen.
  useEffect(() => {
    if (!switchingTo) return;
    if (isSignedIn && auth.userId === switchingTo) return setSwitchingTo(null);
    const giveUp = setTimeout(() => setSwitchingTo(null), 10000);
    return () => clearTimeout(giveUp);
  }, [switchingTo, isSignedIn, auth.userId]);

  return (
    <Context.Provider
      value={{
        userId: boot.userId,
        isLoaded: boot.isLoaded,
        isSignedIn: boot.isSignedIn,
        isOfflineAuth: boot.isOfflineAuth,
        bootStalled: !boot.isLoaded && bootStalled,
        accounts: listAccounts(active, remembered ?? []),
        switchAccount: async (userId) => {
          const target = remembered?.find((account) => account.userId === userId);
          if (!target || userId === auth.userId) return;
          await rememberActive();
          await activate(target);
        },
        addAccount: async () => {
          await rememberActive();
          await logOut();
        },
        signOut: async () => {
          const leaving = remembered?.find(
            (account) => account.userId === auth.userId,
          );
          const [next] = await updateRemembered((accounts) =>
            forget(accounts, auth.userId ?? null),
          );
          if (leaving)
            await api
              .post("/auth/switch-tokens/revoke", {
                switchToken: leaving.switchToken,
              })
              .catch(() => {});
          // If the next account cannot take over, this is still a plain logout.
          if (next) await activate(next).catch(logOut);
          else await logOut();
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
function FixtureSession({ children }: ChildrenProps) {
  setTokenProvider(async () => "local-e2e-token");
  return (
    <Context.Provider
      value={{
        userId: "test-user",
        isLoaded: true,
        isSignedIn: true,
        accounts: [],
        switchAccount: async () => {},
        addAccount: async () => {},
        signOut: async () => {},
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function AuthProvider({ children }: ChildrenProps) {
  if (__DEV__ && Constants.expoConfig?.extra?.fixtureMode)
    return <FixtureSession>{children}</FixtureSession>;
  return (
    <ClerkProvider
      publishableKey={Constants.expoConfig?.extra?.clerkPublishableKey}
      tokenCache={tokenCache}
      __experimental_resourceCache={Platform.OS === "web" ? undefined : resourceCache}
    >
      <ClerkSession>{children}</ClerkSession>
    </ClerkProvider>
  );
}
export function useSession() {
  const context = useContext(Context);
  if (!context) throw new Error("Session provider is missing");
  return context;
}
