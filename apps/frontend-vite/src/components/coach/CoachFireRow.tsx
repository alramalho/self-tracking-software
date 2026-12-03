import { useCallback, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

interface CoachFireRowProps {
  planCount: number;
  allCompleted: boolean;
  bestStreak: number;
}

function playWarmChime(allCompleted: boolean) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = allCompleted ? [523.25, 659.25, 783.99] : [587.33, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.06;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.25);
    });
  } catch {}
}

/** Shown in Coach → Recent when every active plan is on track: animated 🔥 with sound on tap. */
export function CoachFireRow({ planCount, allCompleted, bestStreak }: CoachFireRowProps) {
  const reduced = useReducedMotion();
  const [pulseKey, setPulseKey] = useState(0);

  const trigger = useCallback(() => {
    setPulseKey((k) => k + 1);
    playWarmChime(allCompleted);
  }, [allCompleted]);

  const title = allCompleted ? "Every plan done this week" : "All plans on track";
  const detail = [
    `${planCount} ${planCount === 1 ? "plan" : "plans"} on pace`,
    bestStreak > 0 ? `${bestStreak}w best streak` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <button
      type="button"
      data-testid="coach-fire-row"
      onClick={trigger}
      className="flex min-h-16 w-full items-center gap-3 border-t border-border py-2.5 text-left transition-opacity hover:opacity-80"
    >
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center">
        <motion.span
          key={pulseKey}
          initial={reduced ? false : { scale: 0.78, rotate: -10 }}
          animate={reduced ? { scale: 1, rotate: 0 } : { scale: [0.78, 1.24, 1], rotate: [-10, 7, 0] }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          className="text-[24px] leading-none"
        >
          🔥
        </motion.span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{title}</span>
        <span className="block truncate text-[13px] text-muted-foreground">{detail}</span>
      </span>
    </button>
  );
}
