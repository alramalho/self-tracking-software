import { Loader2 } from "lucide-react";
import { useCurrentUser } from "@/contexts/users";
import { getCoachPersonalityConfig } from "@/lib/coachPersonality";
import { coachFace } from "./face";
import type { CoachReprocessingBannerProps } from "./types";

/** Subtle coach-framed status row shown while plans rebalance around newly reported unavailable days. */
export function CoachReprocessingBanner({ reason }: CoachReprocessingBannerProps) {
  const { currentUser } = useCurrentUser();
  const coach = getCoachPersonalityConfig(currentUser?.coachPersonality);
  const face = coachFace(currentUser?.coachPersonality);
  return (
    <div
      data-testid="coach-reprocessing-banner"
      role="status"
      aria-label={`${coach.name} is adjusting your week around ${reason}`}
      className="flex items-center gap-2.5 rounded-2xl bg-muted/70 px-3.5 py-2.5"
    >
      <img src={face} alt="" className="h-7 w-7 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold">{coach.name} is updating your week</p>
        <p className="truncate text-xs text-muted-foreground">Adjusting around {reason}</p>
      </div>
      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" />
    </div>
  );
}
