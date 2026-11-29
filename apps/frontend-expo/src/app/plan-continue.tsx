import { useLocalSearchParams } from "expo-router";
import { PlanContinue } from "@/features/coach/continue/PlanContinue";

export default function PlanContinueRoute() {
  const { planId, prompt } = useLocalSearchParams<{ planId: string; prompt?: string }>();
  return <PlanContinue planId={planId} prompt={prompt} />;
}
