import { useEffect, useState } from "react";
import { Image, View } from "react-native";
import { Check } from "lucide-react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Text } from "@/components/typography/Text";
import { Status, useColors } from "@/components/ui";
import { Drawer, DrawerButton, DrawerHeader, DrawerOptions } from "@/components/drawer/Drawer";
import type { DrawerOption } from "@/components/drawer/types";
import { api } from "@/data/api";
import { useCurrentUser } from "@/data/queries";
import { coachIdentity } from "@/features/messages/coach";
import { coachAvatar } from "../avatar";
import { latestCoachChat } from "@/features/messages/service";
import { dayKey } from "@/core/dates";
import { VoiceLogDrawer } from "@/features/voice-log/VoiceLogDrawer";
import type { VoiceLogCatchUp, VoiceLogFollowUp } from "@/features/voice-log/types";
import { MISS_REASONS } from "@/features/timeline/home-cards/miss-reasons";
import type { TalkReason } from "../talk/types";
import { alertFact, quietBatchFact } from "../model";
import { canContinue, openPlanContinue, prefetchContinuation } from "../continue/open";
import type { CoachChatOpening, CoachItem, CoachItemDrawerProps } from "../types";

/** One coach item, opened: a centered title and one fact, the answers as options, one main button. */
export function CoachItemDrawer({ item, onClose, onCheckIn, hideOpenPlan }: CoachItemDrawerProps) {
  const c = useColors();
  const client = useQueryClient();
  const user = useCurrentUser().data;
  const coach = coachIdentity(user?.coachPersonality);
  const done = async () => {
    await client.invalidateQueries();
    onClose();
  };
  const talk = useMutation({
    mutationFn: async ({ prompt, planId }: CoachChatOpening) => {
      const chat = await latestCoachChat();
      onClose();
      router.push({
        pathname: "/chat/[id]",
        params: { id: chat.id, type: "COACH", ...(planId ? { planId } : {}), ...(prompt ? { prompt } : {}) },
      });
    },
  });
  // Every answer to "What got in the way?" opens Talk to coach, one screen at a time. The alert is
  // answered only when that conversation ends, on the server.
  const talkAbout = (planId: string, reason: TalkReason, missed: boolean, planIds?: string[]) => {
    onClose();
    router.push({
      pathname: "/talk-to-coach",
      params: {
        planId,
        reason,
        ...(missed ? { missed: "1" } : {}),
        ...(planIds && planIds.length > 1 ? { planIds: planIds.join(",") } : {}),
      },
    });
  };
  const post = useMutation({
    mutationFn: async ({ path, body }: { path: string; body: unknown }) => api.post(path, body),
    onSuccess: done,
  });
  const noticeAction = useMutation({
    mutationFn: async ({ path, body, dismissId }: { path?: string; body?: unknown; dismissId: string }) => {
      if (path) await api.post(path, body ?? {});
      await api.post(`/follow-through/inactivity-notices/${encodeURIComponent(dismissId)}/dismiss`, {});
    },
    onSuccess: done,
  });
  const openPlan = (planId: string) => {
    onClose();
    router.push({ pathname: "/(tabs)/plans", params: { selectedPlan: planId } });
  };
  const logPlan = (activityId?: string) => {
    onClose();
    router.push({ pathname: "/(tabs)/add", params: activityId ? { activityId } : {} });
  };
  const openChat = (chatId: string, messageId: string, planId?: string) => {
    onClose();
    router.push({ pathname: "/chat/[id]", params: { id: chatId, messageId, type: "COACH", ...(planId ? { planId } : {}) } });
  };
  // "What did you cover?" is answered with the Share more voice note, opened here.
  const [voice, setVoice] = useState<VoiceLogFollowUp>();
  // "Yes, log it": they did it but didn't log it. "Not lately" shows what got in the way.
  const [catchUp, setCatchUp] = useState<VoiceLogCatchUp>();
  const [notLately, setNotLately] = useState(false);
  const [selectedBatchPlanId, setSelectedBatchPlanId] = useState<string | null>(null);
  const [selectedQuietIds, setSelectedQuietIds] = useState<string[]>([]);
  useEffect(() => {
    setNotLately(false);
    setSelectedBatchPlanId(null);
    setSelectedQuietIds(item?.kind === "quiet_batch" ? item.plans.map((p) => p.plan.id) : []);
  }, [item?.id]);
  if (voice) return <VoiceLogDrawer followUp={voice} onClose={onClose} />;
  if (catchUp) return <VoiceLogDrawer catchUp={catchUp} onClose={() => void done()} />;
  if (!item) return null;
  const busy = talk.isPending || post.isPending || noticeAction.isPending;

  const coachNote = (text: string) => (
    <View
      testID="coach-motivation-note"
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 12,
        padding: 14,
        borderRadius: 16,
        backgroundColor: c.soft,
      }}
    >
      <Image source={coachAvatar(user?.coachPersonality === "STRATEGIST")} style={{ width: 34, height: 34 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: c.muted, fontSize: 12, fontWeight: "600" }}>{coach.name}</Text>
        <Text style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>{text}</Text>
      </View>
    </View>
  );

  return (
    <Drawer visible label={item.title} onClose={onClose}>
      {content(item)}
      <Status error={talk.error ?? post.error ?? noticeAction.error} />
    </Drawer>
  );

  function content(it: CoachItem) {
    switch (it.kind) {
      case "alert": {
        const { alert } = it;
        const plan = alert.plan;
        const activity = plan.activities[0];
        const missed = alert.status === "missed";
        if (alert.status === "at_risk") {
          return (
            <>
              <DrawerHeader emoji={activity?.emoji ?? plan.emoji} title={it.title} subtitle={alertFact(alert)} />
              {!!alert.motivation && coachNote(alert.motivation)}
              <DrawerButton
                testID="coach-at-risk-log"
                label={`Log ${activity?.title ?? plan.goal}`}
                disabled={busy}
                onPress={() => logPlan(plan.activities.length === 1 ? activity?.id : undefined)}
              />
              <DrawerOptions
                label="Want to change something?"
                options={[
                  {
                    testID: "coach-at-risk-adjust",
                    label: `Adjust with ${coach.name}`,
                    disabled: busy,
                    onPress: () => void talkAbout(plan.id, "talk", false),
                  },
                  {
                    testID: "coach-at-risk-pause",
                    label: "Pause this plan",
                    disabled: busy,
                    onPress: () =>
                      post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/pause`, body: { reason: "Paused from coach check-in" } }),
                  },
                  {
                    testID: "coach-at-risk-archive",
                    label: "Archive this plan",
                    disabled: busy,
                    onPress: () => post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/archive`, body: {} }),
                  },
                  ...(hideOpenPlan ? [] : [{ label: "Open plan", onPress: () => openPlan(plan.id) }]),
                ]}
              />
            </>
          );
        }
        if (alert.status === "off_track") {
          return (
            <>
              <DrawerHeader emoji={activity?.emoji ?? plan.emoji} title={it.title} subtitle={alertFact(alert)} />
              {coachNote("This week's target is out of reach — still worth logging what you can, or we can dial the target back or pause it.")}
              <DrawerButton
                testID="coach-off-track-adjust"
                label={`Adjust with ${coach.name}`}
                disabled={busy}
                onPress={() => void talkAbout(plan.id, "talk", false)}
              />
              <DrawerOptions
                label="Or"
                options={[
                  {
                    testID: "coach-off-track-log",
                    label: `Log ${activity?.title ?? plan.goal} anyway`,
                    disabled: busy,
                    onPress: () => logPlan(plan.activities.length === 1 ? activity?.id : undefined),
                  },
                  {
                    testID: "coach-off-track-pause",
                    label: "Pause this plan",
                    disabled: busy,
                    onPress: () =>
                      post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/pause`, body: { reason: "Paused after off-track week" } }),
                  },
                  {
                    testID: "coach-off-track-archive",
                    label: "Archive this plan",
                    disabled: busy,
                    onPress: () => post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/archive`, body: {} }),
                  },
                ]}
              />
            </>
          );
        }
        if (missed && alert.missed?.done === 0) {
          return (
            <>
              <DrawerHeader emoji={activity?.emoji ?? plan.emoji} title={it.title} subtitle={alertFact(alert)} />
              {coachNote("Nothing logged all week — no judgment, life happens. Pause it for now, or keep it active this week?")}
              <DrawerOptions
                options={[
                  {
                    testID: "coach-item-log",
                    label: "Yes, I did some — log it",
                    emoji: "✅",
                    onPress: () =>
                      setCatchUp({ planId: plan.id, activityId: plan.activities.length === 1 ? activity?.id : undefined }),
                  },
                  {
                    testID: "coach-missed-pause",
                    label: "Pause this plan",
                    emoji: "⏸️",
                    disabled: busy,
                    onPress: () =>
                      post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/pause`, body: { reason: "Paused after quiet week" } }),
                  },
                  {
                    testID: "coach-missed-keep",
                    label: "Keep going this week",
                    emoji: "💪",
                    disabled: busy,
                    onPress: () =>
                      post.mutate({ path: `/follow-through/plans/${encodeURIComponent(plan.id)}/keep-going`, body: {} }),
                  },
                  {
                    testID: "coach-missed-archive",
                    label: "Archive this plan",
                    disabled: busy,
                    onPress: () => post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/archive`, body: {} }),
                  },
                ]}
              />
            </>
          );
        }
        const reasons: DrawerOption[] = [
          ...MISS_REASONS.map((r) => ({ label: r.label, emoji: r.emoji, onPress: () => void talkAbout(plan.id, r.id, missed) })),
          { label: "Something else", emoji: "💬", onPress: () => void talkAbout(plan.id, "other", missed) },
        ];
        return (
          <>
            <DrawerHeader emoji={activity?.emoji ?? plan.emoji} title={it.title} subtitle={alertFact(alert)} />
            {notLately ? (
              <DrawerOptions label="What got in the way?" options={reasons} />
            ) : (
              <DrawerOptions
                label="Done some, just not logged?"
                options={[
                  {
                    testID: "coach-item-log",
                    label: "Yes, log it",
                    emoji: "✅",
                    onPress: () =>
                      setCatchUp({ planId: plan.id, activityId: plan.activities.length === 1 ? activity?.id : undefined }),
                  },
                  { testID: "coach-item-not-lately", label: "Not lately", emoji: "🙈", onPress: () => setNotLately(true) },
                ]}
              />
            )}
            <DrawerOptions
              options={[
                { label: `Talk to ${coach.name}`, onPress: () => void talkAbout(plan.id, "talk", missed) },
                { label: "Open plan", onPress: () => openPlan(plan.id) },
              ]}
            />
          </>
        );
      }
      case "quiet_batch": {
        const allIds = it.plans.map((p) => p.plan.id);
        const pickedIds = selectedQuietIds.length ? selectedQuietIds.filter((id) => allIds.includes(id)) : allIds;
        const activeIds = pickedIds.length ? pickedIds : allIds;
        const toggleQuietPlan = (id: string) => {
          setSelectedQuietIds((prev) => {
            const current = prev.length ? prev : allIds;
            if (current.includes(id)) return current.length > 1 ? current.filter((x) => x !== id) : current;
            return [...current, id];
          });
        };
        const singleSelected = activeIds.length === 1 ? it.plans.find((p) => p.plan.id === activeIds[0])?.plan : undefined;
        const reasons: DrawerOption[] = [
          ...MISS_REASONS.map((r) => ({
            label: r.label,
            emoji: r.emoji,
            onPress: () => void talkAbout(activeIds[0], r.id, false, activeIds),
          })),
          { label: "Something else", emoji: "💬", onPress: () => void talkAbout(activeIds[0], "other", false, activeIds) },
        ];
        return (
          <>
            <DrawerHeader emoji="⏳" title={it.title} subtitle={quietBatchFact(it.plans)} />
            <DrawerOptions
              label="Applies to"
              options={it.plans.map((entry) => {
                const checked = activeIds.includes(entry.plan.id);
                return {
                  testID: `coach-quiet-plan-${entry.plan.id}`,
                  emoji: entry.plan.emoji ?? entry.plan.activities[0]?.emoji ?? "📋",
                  label: entry.plan.goal,
                  trailing: (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={{ color: c.muted, fontSize: 13 }}>{entry.quietDays}d</Text>
                      <View
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: 11,
                          alignItems: "center",
                          justifyContent: "center",
                          backgroundColor: checked ? c.accent : "transparent",
                          borderWidth: checked ? 0 : 1.5,
                          borderColor: c.border,
                        }}
                      >
                        {checked && <Check size={14} color="#ffffff" strokeWidth={2.8} />}
                      </View>
                    </View>
                  ),
                  onPress: () => toggleQuietPlan(entry.plan.id),
                };
              })}
            />
            {notLately ? (
              <DrawerOptions label="What got in the way?" options={reasons} />
            ) : (
              <DrawerOptions
                label="Done some, just not logged?"
                options={[
                  {
                    testID: "coach-item-log",
                    label: "Yes, log it",
                    emoji: "✅",
                    onPress: () =>
                      setCatchUp({
                        planId: activeIds[0],
                        planIds: activeIds,
                        activityId:
                          singleSelected && singleSelected.activities.length === 1
                            ? singleSelected.activities[0]?.id
                            : undefined,
                      }),
                  },
                  { testID: "coach-item-not-lately", label: "Not lately", emoji: "🙈", onPress: () => setNotLately(true) },
                ]}
              />
            )}
            <DrawerOptions
              options={[
                { label: `Talk to ${coach.name}`, onPress: () => void talkAbout(activeIds[0], "talk", false, activeIds) },
                ...(singleSelected && !hideOpenPlan
                  ? [{ label: "Open plan", onPress: () => openPlan(singleSelected.id) }]
                  : []),
              ]}
            />
          </>
        );
      }
      case "at_risk_batch": {
        const picked = selectedBatchPlanId ? it.plans.find((p) => p.plan.id === selectedBatchPlanId) : undefined;
        if (picked) {
          const plan = picked.plan;
          const activity = plan.activities[0];
          return (
            <>
              <DrawerHeader
                emoji={activity?.emoji ?? plan.emoji}
                title={plan.goal}
                subtitle={`${picked.needed} ${picked.needed === 1 ? "session" : "sessions"} left · ${picked.daysLeft} ${picked.daysLeft === 1 ? "day" : "days"} to go`}
              />
              <DrawerButton
                testID="coach-batch-log"
                label={`Log ${activity?.title ?? plan.goal}`}
                disabled={busy}
                onPress={() => logPlan(plan.activities.length === 1 ? activity?.id : undefined)}
              />
              <DrawerOptions
                label="Or park it"
                options={[
                  {
                    testID: "coach-batch-pause",
                    label: "Pause this plan",
                    disabled: busy,
                    onPress: () =>
                      post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/pause`, body: { reason: "Paused from coach check-in" } }),
                  },
                  {
                    testID: "coach-batch-archive",
                    label: "Archive this plan",
                    disabled: busy,
                    onPress: () => post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/archive`, body: {} }),
                  },
                  { label: "Open plan", onPress: () => openPlan(plan.id) },
                  { label: `Back to all ${it.plans.length}`, onPress: () => setSelectedBatchPlanId(null) },
                ]}
              />
            </>
          );
        }
        return (
          <>
            <DrawerHeader
              emoji="⚠️"
              title={it.title}
              subtitle="Do one to clear the warning, or pause what isn't realistic."
            />
            {coachNote(it.motivation)}
            <DrawerOptions
              label="Cutting it close"
              options={it.plans.map((entry) => ({
                testID: `coach-batch-plan-${entry.plan.id}`,
                emoji: entry.plan.emoji ?? entry.plan.activities[0]?.emoji ?? "📋",
                label: entry.plan.goal,
                trailing: (
                  <Text style={{ color: c.muted, fontSize: 13 }}>
                    {entry.needed} left · {entry.daysLeft}d
                  </Text>
                ),
                onPress: () => setSelectedBatchPlanId(entry.plan.id),
              }))}
            />
          </>
        );
      }
      case "inactivity": {
        const { notice } = it;
        const paused = notice.action === "paused";
        return (
          <>
            <DrawerHeader emoji={it.emoji} title={it.title} subtitle={it.label} />
            {coachNote(
              paused
                ? "I paused this because there were no logs for two weeks in a row without a heads-up. Keeping your list honest."
                : "I archived this after two quiet weeks on pause so your active list stays clean. You can bring it back anytime.",
            )}
            <DrawerOptions
              options={
                paused
                  ? [
                      {
                        testID: "coach-inactivity-resume",
                        label: "Resume plan",
                        disabled: busy,
                        onPress: () =>
                          noticeAction.mutate({
                            path: `/plans/${encodeURIComponent(notice.planId)}/resume`,
                            dismissId: notice.id,
                          }),
                      },
                      {
                        testID: "coach-inactivity-archive",
                        label: "Archive plan",
                        disabled: busy,
                        onPress: () =>
                          noticeAction.mutate({
                            path: `/plans/${encodeURIComponent(notice.planId)}/archive`,
                            dismissId: notice.id,
                          }),
                      },
                      {
                        testID: "coach-inactivity-dismiss",
                        label: "Got it, leave it paused",
                        disabled: busy,
                        onPress: () => noticeAction.mutate({ dismissId: notice.id }),
                      },
                    ]
                  : [
                      {
                        testID: "coach-inactivity-restore",
                        label: "Restore plan",
                        disabled: busy,
                        onPress: () =>
                          noticeAction.mutate({
                            path: `/plans/${encodeURIComponent(notice.planId)}/unarchive`,
                            dismissId: notice.id,
                          }),
                      },
                      {
                        testID: "coach-inactivity-dismiss",
                        label: "Got it",
                        disabled: busy,
                        onPress: () => noticeAction.mutate({ dismissId: notice.id }),
                      },
                    ]
              }
            />
          </>
        );
      }
      case "request": {
        const { request, plan } = it;
        const sessionId = request.kind === "session" ? request.sessionId : undefined;
        return (
          <>
            <DrawerHeader emoji={it.emoji} title={it.title} subtitle={plan?.goal} />
            {sessionId ? (
              <DrawerOptions
                options={(["DONE", "PARTLY", "SKIPPED"] as const).map((outcome) => ({
                  label: outcome === "DONE" ? "Done" : outcome === "PARTLY" ? "Partly" : "Not this time",
                  disabled: busy,
                  onPress: () => post.mutate({ path: `/follow-through/sessions/${encodeURIComponent(sessionId)}/outcome`, body: { outcome } }),
                }))}
              />
            ) : request.chatId && request.messageId ? (
              <DrawerButton label={`Open ${coach.name}'s message`} onPress={() => openChat(request.chatId!, request.messageId!, plan?.id)} />
            ) : null}
          </>
        );
      }
      case "check": {
        const { check } = it;
        const answer = (action: "ANSWER" | "DISMISS") =>
          post.mutate({ path: `/follow-through/checks/${encodeURIComponent(check.id)}`, body: { action } });
        return (
          <>
            <DrawerHeader emoji={it.emoji} title={check.message} subtitle={it.plan?.goal} />
            <DrawerOptions
              options={
                check.sessionId
                  ? (["DONE", "PARTLY", "SKIPPED"] as const).map((outcome) => ({
                      label: outcome === "DONE" ? "Done" : outcome === "PARTLY" ? "Partly" : "Not this time",
                      disabled: busy,
                      onPress: () =>
                        post.mutate({
                          path: `/follow-through/sessions/${encodeURIComponent(check.sessionId!)}/outcome`,
                          body: { outcome },
                        }),
                    }))
                  : [
                      { label: "Keep my plan", disabled: busy, onPress: () => answer("ANSWER") },
                      { label: "Not now", disabled: busy, onPress: () => answer("DISMISS") },
                    ]
              }
            />
          </>
        );
      }
      case "attention": {
        const { attention } = it;
        // A design takes the coach a while: it starts now, while they read the drawer.
        prefetchContinuation(client, attention);
        return (
          <>
            <DrawerHeader emoji={it.emoji} title={attention.title} subtitle={attention.planGoal} />
            <DrawerOptions
              options={[
                {
                  label: "Not now",
                  disabled: busy,
                  onPress: () => post.mutate({ path: "/ai/coach/attention/dismiss", body: { dedupeKey: attention.dedupeKey } }),
                },
              ]}
            />
            {canContinue(attention) ? (
              // Continued full screen, like Talk to coach; the chat keeps a copy as the backup.
              <DrawerButton
                testID="coach-continue-plan"
                label="Plan next two weeks"
                onPress={() => {
                  onClose();
                  openPlanContinue(attention);
                }}
              />
            ) : (
              <DrawerButton
                label={`Update with ${coach.name}`}
                busy={talk.isPending}
                onPress={() => talk.mutate({ prompt: attention.primaryAction.prompt, planId: attention.planIds[0] })}
              />
            )}
          </>
        );
      }
      case "coverage": {
        const { plan, entry } = it;
        const activity = plan.activities.find((a) => a.id === entry.activityId);
        return (
          <>
            <DrawerHeader
              emoji={it.emoji}
              title={it.title}
              subtitle={`${plan.goal}${activity && entry.quantity ? ` · ${entry.quantity} ${activity.measure}` : ""}`}
            />
            <DrawerOptions
              options={[
                {
                  label: "Not now",
                  disabled: busy,
                  onPress: () => post.mutate({ path: `/follow-through/plans/${encodeURIComponent(plan.id)}/coverage/skip`, body: {} }),
                },
              ]}
            />
            <DrawerButton
              testID="coach-coverage-answer"
              label={`Tell ${coach.name}`}
              onPress={() =>
                setVoice({
                  logged: [{ activityId: entry.activityId!, date: dayKey(new Date(entry.datetime)), quantity: entry.quantity ?? 1 }],
                })
              }
            />
          </>
        );
      }
      case "checkin":
        return (
          <>
            <DrawerHeader
              emoji={it.emoji}
              title={it.title}
              subtitle={it.metrics.map((m) => `${m.emoji} ${m.title}`).join(" · ")}
            />
            <DrawerButton
              testID="coach-checkin"
              label="Check in"
              onPress={() => {
                onClose();
                onCheckIn?.();
              }}
            />
          </>
        );
    }
  }
}
