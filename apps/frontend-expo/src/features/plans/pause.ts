import type { Plan } from "@/core/types";

const INTERNAL_REASONS = new Set(["coach", "coach_inactivity"]);

/** Clean user-facing pause note (never internal markers like "coach"). */
export function pauseNote(plan: Pick<Plan, "pauseHistory" | "pauseReason">): string | null {
  const last = plan.pauseHistory?.at(-1);
  const candidate = last?.note?.trim() || (plan.pauseReason && !INTERNAL_REASONS.has(plan.pauseReason) ? plan.pauseReason.trim() : "");
  return candidate || null;
}

export function isPrivatePause(plan: Pick<Plan, "pauseHistory">): boolean {
  return plan.pauseHistory?.at(-1)?.visibility === "PRIVATE";
}

/** "paused until Mon 30 Nov · Sick" or "paused privately until Mon 30 Nov" or "paused". */
export function pausedLabel(plan: Pick<Plan, "pauseHistory" | "pauseReason">) {
  const last = plan.pauseHistory?.at(-1);
  const until = last?.until;
  const priv = last?.visibility === "PRIVATE";
  const note = pauseNote(plan);
  const base = until
    ? `${priv ? "paused privately" : "paused"} until ${new Date(`${until}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`
    : priv
      ? "paused privately"
      : "paused";
  return note ? `${base} · ${note}` : base;
}
