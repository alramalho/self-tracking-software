import { prisma } from "../../../utils/prisma";
import { FollowThroughInputError } from "../../follow-through/errors";
import { extendWindow } from "../../plan-design/service";
import { readPermittedCoachContext } from "../monitoring/context";
import { planProposalBasis } from "../monitoring/proposal-basis";
import { outlineOf, windowInput, windowMessage } from "../monitoring/generation/window";
import type { ScheduledCoachInput } from "../monitoring/generation/types";
import type { ContinuationRequest, PlanContinuation } from "./types";

type CoachPlan = ScheduledCoachInput["plans"][number];

/**
 * "Continue my plan": the coach designs the plan's next two weeks from what really happened, the same
 * designer the Sunday slot uses, and keeps it on a coach message for the person to accept or change.
 */
export async function designContinuation(
  userId: string,
  planId: string,
  request: ContinuationRequest,
): Promise<PlanContinuation> {
  const now = new Date();
  const [user, found] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId } }),
    prisma.plan.findFirst({
      where: { id: planId, userId, deletedAt: null, archivedAt: null },
      include: { activities: true, sessions: true, milestones: true, curriculumFiles: true },
    }),
  ]);
  if (!found) throw new FollowThroughInputError("Plan not found");
  const outline = outlineOf(found, true);
  if (!outline) throw new FollowThroughInputError("This plan has no dated sessions to continue");
  const plan = { ...found, outline } as unknown as CoachPlan;
  const entries = await prisma.activityEntry.findMany({
    where: {
      userId,
      deletedAt: null,
      activityId: { in: found.activities.map((a) => a.id) },
      datetime: { gte: new Date(now.getTime() - 60 * 86_400_000) },
    },
    orderBy: { datetime: "asc" },
  });
  const input = { user, now, entries } as unknown as ScheduledCoachInput;
  const health = await readPermittedCoachContext(userId, [planId]);
  const feedback = request.feedback?.trim() || null;
  const result = await extendWindow({
    ...windowInput(plan, input, health.text || null, feedback),
    replaceUpcoming: false,
  });
  if (!result.sessions.length) throw new Error("The coach designed no sessions");
  const draft = windowMessage(plan, result);

  const message = await prisma.$transaction(async (tx) => {
    let chat = await tx.chat.findFirst({ where: { userId, type: "COACH" }, orderBy: { updatedAt: "desc" } });
    if (!chat) {
      const coach =
        (await tx.coach.findFirst({ where: { ownerId: userId, type: "AI" } })) ??
        (await tx.coach.create({ data: { ownerId: userId, type: "AI" } }));
      chat = await tx.chat.create({ data: { userId, type: "COACH", coachId: coach.id } });
    }
    if (request.replaces) await rejectReplaced(tx, chat.id, request.replaces);
    const created = await tx.message.create({
      data: {
        chatId: chat.id,
        role: "COACH",
        content: draft.content,
        planId,
        metadata: JSON.parse(
          JSON.stringify({
            ...draft,
            content: undefined,
            source: "plan_continuation",
            planIds: [planId],
            requiresReply: false,
            healthDataAccess: health.healthDataAccess,
            planBasis: { [planId]: planProposalBasis(found) },
          }),
        ),
      },
    });
    await tx.chat.update({ where: { id: chat.id }, data: { updatedAt: now } });
    return created;
  });

  const activity = new Map(found.activities.map((a) => [a.id, a]));
  return {
    messageId: message.id,
    summary: result.summary,
    designedThrough: result.designedThrough,
    replacing: result.replaceSessionIds.length,
    sessions: [...result.sessions]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((s) => ({
        date: s.date,
        activityId: s.activityId,
        activityTitle: activity.get(s.activityId)?.title ?? "",
        emoji: activity.get(s.activityId)?.emoji ?? "📋",
        measure: activity.get(s.activityId)?.measure ?? "",
        quantity: s.quantity,
        title: s.title,
        descriptiveGuide: s.descriptiveGuide,
        targets: s.targets,
      })),
  };
}

/** "Change something" asked for a new design: the old one stays in the chat, marked rejected. */
async function rejectReplaced(
  tx: Pick<typeof prisma, "message">,
  chatId: string,
  messageId: string,
) {
  const old = await tx.message.findFirst({ where: { id: messageId, chatId } });
  const metadata = old?.metadata as { source?: string; planProposals?: { status: string | null }[] } | null;
  if (!old || metadata?.source !== "plan_continuation" || !metadata.planProposals?.length) return;
  for (const proposal of metadata.planProposals) proposal.status ??= "rejected";
  await tx.message.update({ where: { id: old.id }, data: { metadata: JSON.parse(JSON.stringify(metadata)) } });
}
