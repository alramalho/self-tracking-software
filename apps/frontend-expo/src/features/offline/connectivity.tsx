import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { onlineManager, useQueryClient } from "@tanstack/react-query";
import { backendUrl, subscribeNetworkOutcome } from "@/data/api";
import { useSession } from "@/auth/provider";
import type { ChildrenProps } from "@/core/types";
import type { ConnectivityContextValue } from "./types";

const PROBE_TIMEOUT_MS = 4500;
const RETRY_INTERVAL_MS = 12000;

const Context = createContext<ConnectivityContextValue>({
  isOffline: false,
  checking: false,
  checkNow: async () => true,
});

async function probeServer(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    // Any HTTP response (even 404 on a fixture server) proves the network path is up.
    await fetch(`${url}/health`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function ConnectivityProvider({ children }: ChildrenProps) {
  const session = useSession();
  const client = useQueryClient();
  const [isOffline, setIsOffline] = useState(() => {
    if (session.isOfflineAuth) return true;
    if (Platform.OS === "web" && typeof navigator !== "undefined") {
      return navigator.onLine === false;
    }
    return false;
  });
  const [checking, setChecking] = useState(false);
  const wasOfflineRef = useRef(isOffline);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (session.isOfflineAuth) setIsOffline(true);
  }, [session.isOfflineAuth]);

  const checkNow = useCallback(async () => {
    if (mountedRef.current) setChecking(true);
    try {
      const reachable = await probeServer(backendUrl);
      if (mountedRef.current) setIsOffline(!reachable);
      return reachable;
    } finally {
      if (mountedRef.current) setChecking(false);
    }
  }, []);

  useEffect(() => {
    onlineManager.setOnline(!isOffline);
    if (wasOfflineRef.current && !isOffline) {
      void client.invalidateQueries();
    }
    wasOfflineRef.current = isOffline;
  }, [isOffline, client]);

  useEffect(() => {
    return subscribeNetworkOutcome((online) => {
      if (mountedRef.current) setIsOffline(!online);
    });
  }, []);

  useEffect(() => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      const onOffline = () => setIsOffline(true);
      const onOnline = () => void checkNow();
      window.addEventListener("offline", onOffline);
      window.addEventListener("online", onOnline);
      return () => {
        window.removeEventListener("offline", onOffline);
        window.removeEventListener("online", onOnline);
      };
    }
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && wasOfflineRef.current) void checkNow();
    });
    return () => sub.remove();
  }, [checkNow]);

  useEffect(() => {
    if (!isOffline) return;
    const timer = setInterval(() => {
      if (Platform.OS === "web" || AppState.currentState === "active") {
        void checkNow();
      }
    }, RETRY_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isOffline, checkNow]);

  return (
    <Context.Provider value={{ isOffline, checking, checkNow }}>
      {children}
    </Context.Provider>
  );
}

export function useConnectivity(): ConnectivityContextValue {
  return useContext(Context);
}
