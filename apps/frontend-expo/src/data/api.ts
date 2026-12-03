import axios from "axios";
import Constants from "expo-constants";
import { Platform } from "react-native";
export const backendUrl: string =
  Constants.expoConfig?.extra?.backendUrl || "http://localhost:3000";
// Keep normal reads snappy on bad mobile connections; long AI/upload requests pass their own timeout.
export const api = axios.create({ baseURL: backendUrl, timeout: 15000 });
type NetworkOutcomeListener = (online: boolean) => void;
const networkListeners = new Set<NetworkOutcomeListener>();
export function subscribeNetworkOutcome(listener: NetworkOutcomeListener) {
  networkListeners.add(listener);
  return () => {
    networkListeners.delete(listener);
  };
}
function emitNetworkOutcome(online: boolean) {
  for (const listener of networkListeners) listener(online);
}
let tokenProvider: () => Promise<string | null> = async () => null;
export function setTokenProvider(provider: typeof tokenProvider) {
  tokenProvider = provider;
}
export const getAuthToken = () => tokenProvider();
// The server answers 403 AI_CONSENT_REQUIRED when AI features are off; the
// AI consent gate (features/ai-consent) registers the handler that asks again.
let aiConsentRequired = () => {};
export function setAiConsentRequiredHandler(handler: () => void) {
  aiConsentRequired = handler;
}
api.interceptors.response.use(
  (response) => {
    emitNetworkOutcome(true);
    return response;
  },
  (error) => {
    if (axios.isAxiosError(error)) {
      if (error.response) emitNetworkOutcome(true);
      else if (error.code !== "ERR_CANCELED") emitNetworkOutcome(false);
    }
    if (
      axios.isAxiosError(error) &&
      error.response?.status === 403 &&
      error.response.data?.code === "AI_CONSENT_REQUIRED"
    )
      aiConsentRequired();
    return Promise.reject(error);
  },
);
api.interceptors.request.use(async (config) => {
  // Axios otherwise defaults native FormData POSTs to urlencoded. React Native
  // supplies the multipart boundary when given the correct media type.
  if (Platform.OS !== "web" && config.data instanceof FormData)
    config.headers.setContentType("multipart/form-data");
  const token = await tokenProvider();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.error ?? error.response?.data?.message;
    if (typeof detail === "string") return detail;
    if (detail && typeof detail.message === "string") return detail.message;
    return error.response
      ? `Request failed (${error.response.status}). Please try again.`
      : "Unable to reach the server. Check your connection and try again.";
  }
  if (
    error &&
    typeof error === "object" &&
    "errors" in error &&
    Array.isArray(error.errors)
  ) {
    const detail = error.errors[0]?.longMessage ?? error.errors[0]?.message;
    if (typeof detail === "string") return detail;
  }
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}
