import { useLocalSearchParams } from "expo-router";
import { TalkToCoach } from "@/features/coach/talk/TalkToCoach";
import type { TalkReason } from "@/features/coach/talk/types";

export default function TalkToCoachRoute() {
  const { planId, planIds, reason, missed } = useLocalSearchParams<{
    planId: string;
    planIds?: string;
    reason?: TalkReason;
    missed?: string;
  }>();
  const parsedIds = planIds ? planIds.split(",").filter(Boolean) : undefined;
  return <TalkToCoach planId={planId} planIds={parsedIds} reason={reason ?? "talk"} missed={missed === "1"} />;
}
