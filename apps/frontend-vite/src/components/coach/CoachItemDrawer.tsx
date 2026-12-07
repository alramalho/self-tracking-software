import { useEffect, useState } from "react";
import { Check, CircleX, Clock } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { alertFact, checkinBatchFact, checkinPlanTag, missedWeekShort } from "@tsw/prisma/follow-through/coach-inbox";
import { useApiWithAuth } from "@/api";
import { ActionDrawer, DrawerButton, DrawerHeader, DrawerOptions } from "@/components/drawer/ActionDrawer";
import type { DrawerOption } from "@/components/drawer/types";
import { startCoachAttentionAction } from "@/contexts/ai/service";
import { useCurrentUser } from "@/contexts/users";
import { getCoachPersonalityConfig } from "@/lib/coachPersonality";
import { coachFace } from "./face";
import { CoverageAnswer } from "./CoverageAnswer";
import { MISS_REASONS } from "./missReasons";
import type { TalkReason } from "./talk/types";
import type { CoachItem, CoachItemDrawerProps } from "./types";

const OUTCOMES = [
  { label: "Done", outcome: "DONE" },
  { label: "Partly", outcome: "PARTLY" },
  { label: "Not this time", outcome: "SKIPPED" },
] as const;

const errorText = (error: unknown) =>
  (error as { response?: { data?: { error?: string } } })?.response?.data?.error ??
  (error instanceof Error ? error.message : null);

/** One coach item, opened: a centred title and one fact, the answers as options, one main button. */
export function CoachItemDrawer({ item, onClose, onCheckIn, hideOpenPlan }: CoachItemDrawerProps) {
  const api = useApiWithAuth();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { currentUser } = useCurrentUser();
  const coach = getCoachPersonalityConfig(currentUser?.coachPersonality);
  const face = coachFace(currentUser?.coachPersonality);
  const post = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => api.post(path, body),
    onSuccess: async () => {
      await client.invalidateQueries();
      onClose();
    },
  });
  const noticeAction = useMutation({
    mutationFn: async ({ path, body, dismissId }: { path?: string; body?: unknown; dismissId: string }) => {
      if (path) await api.post(path, body ?? {});
      await api.post(`/follow-through/inactivity-notices/${encodeURIComponent(dismissId)}/dismiss`, {});
    },
    onSuccess: async () => {
      await client.invalidateQueries();
      onClose();
    },
  });
  const attention = useMutation({
    mutationFn: (dedupeKey: string) => startCoachAttentionAction(api, { dedupeKey }),
    onSuccess: () => {
      onClose();
      navigate({ to: "/message-ai" });
    },
  });
  const openChat = () => {
    onClose();
    navigate({ to: "/message-ai" });
  };
  // Every answer to "What got in the way?" opens Talk to coach, one screen at a time.
  const talkAbout = (planId: string, reason: TalkReason, missed: boolean, planIds?: string[]) => {
    onClose();
    navigate({
      to: "/talk-to-coach",
      search: {
        planId,
        reason,
        missed,
        ...(planIds && planIds.length > 1 ? { planIds: planIds.join(",") } : {}),
      },
    });
  };
  const openPlan = (planId: string) => {
    onClose();
    navigate({ to: "/plans", search: { selectedPlan: planId } });
  };
  // "Done some, just not logged?": yes opens logging (the alert is answered for the week), "Not lately" asks why.
  const [notLately, setNotLately] = useState(false);
  const [selectedBatchPlanId, setSelectedBatchPlanId] = useState<string | null>(null);
  const [selectedCheckinIds, setSelectedCheckinIds] = useState<string[]>([]);
  useEffect(() => {
    setNotLately(false);
    setSelectedBatchPlanId(null);
    setSelectedCheckinIds(item?.kind === "checkin_batch" ? item.plans.map((p) => p.plan.id) : []);
  }, [item?.id]);
  const catchUp = (planId: string, activityId?: string, planIds?: string[]) => {
    void api
      .post(
        `/follow-through/plans/${encodeURIComponent(planId)}/caught-up`,
        planIds && planIds.length > 1 ? { planIds } : {},
      )
      .catch(() => {});
    logActivity(activityId);
  };
  const logActivity = (activityId?: string) => {
    onClose();
    navigate({ to: "/add", search: activityId ? { activityId } : {} });
  };
  if (!item) return null;
  const busy = post.isPending || attention.isPending || noticeAction.isPending;
  const error = errorText(post.error ?? attention.error ?? noticeAction.error);

  const coachNote = (text: string) => (
    <div
      data-testid="coach-motivation-note"
      className="flex items-start gap-3 rounded-2xl bg-muted/60 p-3.5 text-left"
    >
      <img src={face} alt="" className="h-[34px] w-[34px] shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-xs font-semibold text-muted-foreground">{coach.name}</p>
        <p className="text-[15px] leading-[21px] text-foreground">{text}</p>
      </div>
    </div>
  );

  return (
    <ActionDrawer open label={item.title} onClose={onClose}>
      {content(item)}
      {error && <p className="text-center text-sm text-red-600">{error}</p>}
    </ActionDrawer>
  );

  function content(it: CoachItem) {
    switch (it.kind) {
      case "alert": {
        const { alert } = it;
        const plan = alert.plan;
        const activity = plan.activities[0];
        const hasMissed = !!alert.missed;
        if (alert.status === "at_risk") {
          return (
            <>
              <DrawerHeader emoji={activity?.emoji ?? plan.emoji} title={it.title} subtitle={alertFact(alert)} />
              {!!alert.motivation && coachNote(alert.motivation)}
              <DrawerButton
                testId="coach-at-risk-log"
                label={`Log ${activity?.title ?? plan.goal}`}
                disabled={busy}
                onClick={() => logActivity(plan.activities.length === 1 ? activity?.id : undefined)}
              />
              <DrawerOptions
                label="Want to change something?"
                options={[
                  {
                    label: `Adjust with ${coach.name}`,
                    disabled: busy,
                    onClick: () => talkAbout(plan.id, "talk", false),
                  },
                  {
                    label: "Pause this plan",
                    disabled: busy,
                    onClick: () =>
                      post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/pause`, body: { reason: "Paused from coach check-in" } }),
                  },
                  {
                    label: "Archive this plan",
                    disabled: busy,
                    onClick: () => post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/archive`, body: {} }),
                  },
                  ...(hideOpenPlan ? [] : [{ label: "Open plan", onClick: () => openPlan(plan.id) }]),
                ]}
              />
            </>
          );
        }
        // Unified accountability check-in for off_track and/or unaddressed missed last week.
        const note =
          alert.status === "off_track" && alert.missed
            ? `Last week slipped (${missedWeekShort(alert.missed)}) and this week's target is out of reach (${alert.doneDays} of ${alert.target}). Did you do some without logging, or what got in the way?`
            : alert.status === "off_track"
              ? `This week's target is out of reach (${alert.doneDays} of ${alert.target}) — still worth logging what you did, or we can adjust or pause.`
              : alert.weekStatus === "at_risk" && alert.missed
                ? `Last week slipped (${missedWeekShort(alert.missed)}), and this week is cutting it close (${alert.needed} left, ${alert.daysLeft}d to go).`
                : alert.missed?.done === 0
                  ? "Nothing logged all week — no judgment, life happens. Did you do some without logging, or what got in the way?"
                  : null;
        const reasons: DrawerOption[] = [
          ...MISS_REASONS.map((reason) => ({ label: reason.label, onClick: () => talkAbout(plan.id, reason.id, hasMissed) })),
          { label: "Something else", onClick: () => talkAbout(plan.id, "other", hasMissed) },
        ];
        return (
          <>
            <DrawerHeader emoji={activity?.emoji ?? plan.emoji} title={it.title} subtitle={alertFact(alert)} />
            {note && coachNote(note)}
            {notLately ? (
              <DrawerOptions label="What got in the way?" options={reasons} />
            ) : (
              <DrawerOptions
                label="Done some, just not logged?"
                options={[
                  { testId: "coach-item-log", label: "Yes, log it", onClick: () => catchUp(plan.id, activity?.id) },
                  { testId: "coach-item-not-lately", label: "Not lately", onClick: () => setNotLately(true) },
                ]}
              />
            )}
            <DrawerOptions
              options={[
                {
                  testId: alert.status === "off_track" ? "coach-off-track-adjust" : "coach-item-talk",
                  label: alert.status === "off_track" ? `Adjust with ${coach.name}` : `Talk to ${coach.name}`,
                  disabled: busy,
                  onClick: () => talkAbout(plan.id, "talk", hasMissed),
                },
                ...(alert.status === "missed" && alert.weekStatus !== "off_track" && alert.missed?.done === 0
                  ? [
                      {
                        label: "Keep going this week",
                        disabled: busy,
                        onClick: () =>
                          post.mutate({ path: `/follow-through/plans/${encodeURIComponent(plan.id)}/keep-going`, body: {} }),
                      },
                    ]
                  : []),
                {
                  label: "Pause this plan",
                  disabled: busy,
                  onClick: () =>
                    post.mutate({
                      path: `/plans/${encodeURIComponent(plan.id)}/pause`,
                      body: { reason: alert.status === "off_track" ? "Paused after off-track week" : "Paused from coach check-in" },
                    }),
                },
                {
                  label: "Archive this plan",
                  disabled: busy,
                  onClick: () => post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/archive`, body: {} }),
                },
                ...(hideOpenPlan ? [] : [{ label: "Open plan", onClick: () => openPlan(plan.id) }]),
              ]}
            />
          </>
        );
      }
      case "checkin_batch": {
        const allIds = it.plans.map((p) => p.plan.id);
        const pickedIds = selectedCheckinIds.length ? selectedCheckinIds.filter((id) => allIds.includes(id)) : allIds;
        const activeIds = pickedIds.length ? pickedIds : allIds;
        const toggleCheckinPlan = (id: string) => {
          setSelectedCheckinIds((prev) => {
            const current = prev.length ? prev : allIds;
            if (current.includes(id)) return current.length > 1 ? current.filter((x) => x !== id) : current;
            return [...current, id];
          });
        };
        const activeEntries = it.plans.filter((p) => activeIds.includes(p.plan.id));
        const hasMissed = activeEntries.some((p) => !!p.alert.missed);
        const singleSelected = activeEntries.length === 1 ? activeEntries[0].plan : undefined;
        const reasons: DrawerOption[] = [
          ...MISS_REASONS.map((reason) => ({
            label: reason.label,
            onClick: () => talkAbout(activeIds[0], reason.id, hasMissed, activeIds),
          })),
          { label: "Something else", onClick: () => talkAbout(activeIds[0], "other", hasMissed, activeIds) },
        ];
        return (
          <>
            <DrawerHeader
              icon={it.hasOffTrack ? <CircleX className="h-10 w-10 text-red-500" /> : <Clock className="h-10 w-10 text-amber-500" />}
              title={it.title}
              subtitle={checkinBatchFact(it.plans)}
            />
            <DrawerOptions
              label="Applies to"
              options={it.plans.map((entry) => {
                const checked = activeIds.includes(entry.plan.id);
                const isOffTrack = entry.alert.status === "off_track";
                return {
                  testId: `coach-checkin-plan-${entry.plan.id}`,
                  label: `${entry.plan.emoji ?? entry.plan.activities[0]?.emoji ?? "📋"} ${entry.plan.goal}`,
                  trailing: (
                    <span className="flex items-center gap-2">
                      <span className={isOffTrack ? "text-[12px] font-semibold text-red-500" : "text-[12px] text-muted-foreground"}>
                        {checkinPlanTag(entry.alert)}
                      </span>
                      <span
                        className={`flex h-[22px] w-[22px] items-center justify-center rounded-full ${
                          checked ? "bg-primary text-primary-foreground" : "border border-border"
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" strokeWidth={2.8} />}
                      </span>
                    </span>
                  ),
                  onClick: () => toggleCheckinPlan(entry.plan.id),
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
                    testId: "coach-item-log",
                    label: "Yes, log it",
                    onClick: () =>
                      catchUp(
                        activeIds[0],
                        singleSelected && singleSelected.activities.length === 1
                          ? singleSelected.activities[0]?.id
                          : undefined,
                        activeIds,
                      ),
                  },
                  { testId: "coach-item-not-lately", label: "Not lately", onClick: () => setNotLately(true) },
                ]}
              />
            )}
            <DrawerOptions
              options={[
                { label: `Talk to ${coach.name}`, onClick: () => talkAbout(activeIds[0], "talk", hasMissed, activeIds) },
                ...(singleSelected && !hideOpenPlan
                  ? [{ label: "Open plan", onClick: () => openPlan(singleSelected.id) }]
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
                label={`Log ${activity?.title ?? plan.goal}`}
                disabled={busy}
                onClick={() => logActivity(plan.activities.length === 1 ? activity?.id : undefined)}
              />
              <DrawerOptions
                label="Or park it"
                options={[
                  {
                    label: "Pause this plan",
                    disabled: busy,
                    onClick: () =>
                      post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/pause`, body: { reason: "Paused from coach check-in" } }),
                  },
                  {
                    label: "Archive this plan",
                    disabled: busy,
                    onClick: () => post.mutate({ path: `/plans/${encodeURIComponent(plan.id)}/archive`, body: {} }),
                  },
                  { label: "Open plan", onClick: () => openPlan(plan.id) },
                  { label: `Back to all ${it.plans.length}`, onClick: () => setSelectedBatchPlanId(null) },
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
                label: `${entry.plan.emoji ?? entry.plan.activities[0]?.emoji ?? "📋"} ${entry.plan.goal}`,
                trailing: (
                  <span className="text-[13px] text-muted-foreground">
                    {entry.needed} left · {entry.daysLeft}d
                  </span>
                ),
                onClick: () => setSelectedBatchPlanId(entry.plan.id),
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
                        label: "Resume plan",
                        disabled: busy,
                        onClick: () =>
                          noticeAction.mutate({
                            path: `/plans/${encodeURIComponent(notice.planId)}/resume`,
                            dismissId: notice.id,
                          }),
                      },
                      {
                        label: "Archive plan",
                        disabled: busy,
                        onClick: () =>
                          noticeAction.mutate({
                            path: `/plans/${encodeURIComponent(notice.planId)}/archive`,
                            dismissId: notice.id,
                          }),
                      },
                      {
                        label: "Got it, leave it paused",
                        disabled: busy,
                        onClick: () => noticeAction.mutate({ dismissId: notice.id }),
                      },
                    ]
                  : [
                      {
                        label: "Restore plan",
                        disabled: busy,
                        onClick: () =>
                          noticeAction.mutate({
                            path: `/plans/${encodeURIComponent(notice.planId)}/unarchive`,
                            dismissId: notice.id,
                          }),
                      },
                      {
                        label: "Got it",
                        disabled: busy,
                        onClick: () => noticeAction.mutate({ dismissId: notice.id }),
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
                options={OUTCOMES.map(({ label, outcome }) => ({
                  label,
                  disabled: busy,
                  onClick: () => post.mutate({ path: `/follow-through/sessions/${encodeURIComponent(sessionId)}/outcome`, body: { outcome } }),
                }))}
              />
            ) : (
              <DrawerButton label={`Open ${coach.name}'s message`} onClick={openChat} />
            )}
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
                  ? OUTCOMES.map(({ label, outcome }) => ({
                      label,
                      disabled: busy,
                      onClick: () =>
                        post.mutate({ path: `/follow-through/sessions/${encodeURIComponent(check.sessionId!)}/outcome`, body: { outcome } }),
                    }))
                  : [
                      { label: "Keep my plan", disabled: busy, onClick: () => answer("ANSWER") },
                      { label: "Not now", disabled: busy, onClick: () => answer("DISMISS") },
                    ]
              }
            />
          </>
        );
      }
      case "attention":
        return (
          <>
            <DrawerHeader emoji={it.emoji} title={it.attention.title} subtitle={it.attention.planGoal} />
            <DrawerOptions
              options={[
                {
                  label: "Not now",
                  disabled: busy,
                  onClick: () => post.mutate({ path: "/ai/coach/attention/dismiss", body: { dedupeKey: it.attention.dedupeKey } }),
                },
              ]}
            />
            <DrawerButton
              label={`Update with ${coach.name}`}
              busy={attention.isPending}
              onClick={() => attention.mutate(it.attention.dedupeKey)}
            />
          </>
        );
      // The iPhone answers with a voice note; on the web it is typed, and read by the coach the same way.
      case "coverage":
        return (
          <CoverageAnswer
            plan={it.plan}
            entry={it.entry}
            onClose={onClose}
            skipping={busy}
            onSkip={() => post.mutate({ path: `/follow-through/plans/${encodeURIComponent(it.plan.id)}/coverage/skip`, body: {} })}
          />
        );
      case "checkin":
        return (
          <>
            <DrawerHeader
              emoji={it.emoji}
              title={it.title}
              subtitle={it.metrics.map((m) => `${m.emoji} ${m.title}`).join(" · ")}
            />
            <DrawerButton
              testId="coach-checkin"
              label="Check in"
              onClick={() => {
                onClose();
                onCheckIn?.();
              }}
            />
          </>
        );
    }
  }
}
