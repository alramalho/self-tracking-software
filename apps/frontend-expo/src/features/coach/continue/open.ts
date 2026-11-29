import { router } from "expo-router";
import type { QueryClient } from "@tanstack/react-query";
import { continuationQuery } from "./service";

interface Continuable {
  kind: string;
  planIds: string[];
  primaryAction: { prompt: string };
}

/** Dated sessions running out are continued full screen; a plan past its end date is a talk instead. */
export const canContinue = (item: Continuable) => item.kind !== "PLAN_PAST_END_DATE" && !!item.planIds[0];

export const openPlanContinue = (item: Continuable) =>
  router.push({ pathname: "/plan-continue", params: { planId: item.planIds[0]!, prompt: item.primaryAction.prompt } });

/** Starts the design as soon as the drawer shows the item, so the full screen mostly finds it ready. */
export const prefetchContinuation = (client: QueryClient, item: Continuable) => {
  if (canContinue(item)) void client.prefetchQuery(continuationQuery(item.planIds[0]!));
};
