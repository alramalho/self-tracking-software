import { router } from "expo-router";

interface Continuable {
  kind: string;
  planIds: string[];
  primaryAction: { prompt: string };
}

/** Dated sessions running out are continued full screen; a plan past its end date is a talk instead. */
export const canContinue = (item: Continuable) => item.kind !== "PLAN_PAST_END_DATE" && !!item.planIds[0];

export const openPlanContinue = (item: Continuable) =>
  router.push({ pathname: "/plan-continue", params: { planId: item.planIds[0]!, prompt: item.primaryAction.prompt } });
