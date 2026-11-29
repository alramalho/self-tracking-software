import { logger } from "../utils/logger";
import { prisma } from "../utils/prisma";
import { concludeResolvedAutonomousCoachNotifications } from "./autonomousCoachNotificationService";
import { resolveCoachConversation } from "./coach/monitoring/requests";

/**
 * The coach keeps one live suggestion per plan. When it suggests a new change to a plan, any older card for that
 * plan still waiting in the chat is marked "replaced"; when it decides the change is no longer needed, "withdrawn".
 * Either way the old card can no longer be accepted (the accept route refuses any proposal with a status).
 */
export async function settleOpenPlanChanges(
  chatId: string,
  settle: { replaced?: string[]; withdrawn?: string[] },
  exceptMessageIds: string[] = [],
): Promise<number> {
  return (await settleCards(chatId, settle, exceptMessageIds)).length;
}

/**
 * Changes to one plan bundle: accepting one (the Sunday "next two weeks", a continuation, a chat suggestion)
 * replaces every other change still waiting for that plan, and clears their Coach tab items and notifications
 * at once, so nothing is left to open about a plan that was just updated.
 */
export async function settleAfterAccept(userId: string, chatId: string, planId: string, acceptedMessageId: string) {
  const messageIds = await settleCards(chatId, { replaced: [planId] }, [acceptedMessageId]);
  for (const messageId of messageIds) {
    await resolveCoachConversation(userId, undefined, messageId);
    await concludeResolvedAutonomousCoachNotifications(userId, chatId, messageId);
  }
  return messageIds;
}

/** Marks the waiting cards and returns the messages that changed. */
async function settleCards(
  chatId: string,
  settle: { replaced?: string[]; withdrawn?: string[] },
  exceptMessageIds: string[],
): Promise<string[]> {
  const statusFor = new Map<string, "replaced" | "withdrawn">([
    ...(settle.withdrawn ?? []).map((id) => [id, "withdrawn"] as const),
    ...(settle.replaced ?? []).map((id) => [id, "replaced"] as const),
  ]);
  if (!statusFor.size) return [];
  const messages = await prisma.message.findMany({
    where: { chatId, role: "COACH", ...(exceptMessageIds.length ? { id: { notIn: exceptMessageIds } } : {}) },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, metadata: true },
  });
  const settledAt = new Date().toISOString();
  let count = 0;
  const changedIds: string[] = [];
  for (const message of messages) {
    const metadata = message.metadata as any;
    const proposals = metadata?.planProposals;
    if (!Array.isArray(proposals)) continue;
    let changed = false;
    const next = proposals.map((proposal: any) => {
      const status = statusFor.get(proposal?.planId);
      if (!status || proposal?.status) return proposal;
      changed = true;
      count++;
      return { ...proposal, status, settledAt };
    });
    if (changed) {
      await prisma.message.update({ where: { id: message.id }, data: { metadata: { ...metadata, planProposals: next } } });
      changedIds.push(message.id);
    }
  }
  if (count) logger.info(`Settled ${count} open plan change(s) in chat ${chatId}`);
  return changedIds;
}
