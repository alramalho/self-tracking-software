import type { AxiosInstance } from "axios";
import type { PauseSubmission, PauseVisibility, TalkLogDraft, TalkReason, TalkRequest, TalkTurn } from "./types";

// Same calls and opening questions as the iPhone app (features/coach/talk/service.ts).
export const nextTurn = async (api: AxiosInstance, planId: string, request: TalkRequest) =>
  (await api.post<TalkTurn>(`/follow-through/plans/${encodeURIComponent(planId)}/talk`, request)).data;

/** The coach's pause, accepted: pauses one or several plans privately or publicly with a note. */
export const pausePlan = async (api: AxiosInstance, planId: string, pause: PauseSubmission) =>
  (
    await api.post<{ from: string; until: string; backOn: string; visibility?: PauseVisibility; note?: string | null; planIds?: string[] }>(
      `/follow-through/plans/${encodeURIComponent(planId)}/pause`,
      pause,
    )
  ).data;

/** Today's yyyy-MM-dd in this browser. */
export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "Log it" on the coach's card: saved like a voice note, and the plan's alert is answered. */
export async function saveLogDraft(api: AxiosInstance, planId: string, draft: TalkLogDraft, planIds?: string[]) {
  await api.post("/voice-logs/commit", {
    clientRequestId: draft.clientRequestId,
    transcript: draft.transcript,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    activities: draft.activities.map(({ confidence: _c, title: _t, emoji: _e, measure: _m, ...activity }) => activity),
    metrics: [],
    note: draft.note,
  });
  await api.post(
    `/follow-through/plans/${encodeURIComponent(planId)}/caught-up`,
    planIds && planIds.length > 1 ? { planIds } : {},
  );
}

/** "Mon 30 Nov" for a yyyy-MM-dd day. */
export const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** "Keep nudging me". */
export const endQuiet = (api: AxiosInstance, planId: string, planIds?: string[]) =>
  api.delete(`/follow-through/plans/${encodeURIComponent(planId)}/quiet`, {
    params: planIds && planIds.length > 1 ? { planIds: planIds.join(",") } : undefined,
  });

/** "Something else" and "Talk to …" start with the person's words, so their first screen needs no call. */
export const openingQuestion = (reason: TalkReason): TalkTurn | null =>
  reason === "other" || reason === "talk"
    ? {
        say: reason === "other" ? "What got in the way?" : "What's on your mind?",
        detail: "",
        ask: "text",
        placeholder: reason === "other" ? "In a sentence" : "In your own words",
        quietUntil: null,
      }
    : null;

export const TALK_REASONS: TalkReason[] = ["busy", "sick", "travel", "motivation", "other", "talk"];
