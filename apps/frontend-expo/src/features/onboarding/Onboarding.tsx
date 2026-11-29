import { useEffect, useRef, useState } from "react";
import { AppState, Keyboard, Pressable, TextInput, View } from "react-native";
import { Sparkles } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  OnboardingDraft,
  InterviewResult,
  InterviewStage,
  InterviewState,
  GoalGuidanceResult,
  OnboardingCircleChoice,
  PlanDesign,
  DesignBaseline,
  SupportPreferences,
} from "@tsw/prisma/follow-through";
import { useColors, Status } from "@/components/ui";
import { Text } from "@/components/typography/Text";
import { StepSequence } from "./interview/StepReveal";
import { EditorButton as BaseEditorButton } from "@/features/activities/editor/controls";
import type { EditorButtonProps } from "@/features/activities/editor/types";
import { defaultPreferences } from "@/features/circles/api";
import { approximateLocation } from "@/features/circles/location";
import { setPendingMatch } from "@/features/circles/pendingMatch";
import type { MatchPreferences, PendingMatch } from "@/features/circles/types";
import { useActivities, useCurrentUser } from "@/data/queries";
import { api } from "@/data/api";
import type { User } from "@/core/types";
import { goBack } from "@/core/navigation";
import { useFollowThrough } from "@/features/follow-through/api";
import { DictationButton } from "@/features/dictation/DictationButton";
import { useTranscriptionFeedback } from "@/features/dictation/TranscriptionFeedback";
import { useAiConsent } from "@/features/ai-consent/AiConsent";
import { useAccessChecklist } from "@/features/access/AccessChecklist";
import { accessRequests, coachNeedsAppleHealth } from "@/features/access/model";
import { useHealth } from "@/features/health/HealthProvider";
import { coachIdentity } from "@/features/messages/coach";
import { draftStillFresh, newDraft } from "./model";
import { InterviewFrame } from "./interview/Frame";
import { OnboardingArt } from "./interview/OnboardingArt";
import { Orbit } from "@/features/circles/Orbit";
import type { OrbitPerson } from "@/features/circles/types";
import { OnboardingButton } from "./interview/OnboardingButton";
import type { OnboardingArtName } from "./interview/types";
import { CircleAsk, CirclePrefs } from "./CircleSteps";
import { DesignSection } from "./design/DesignSection";
import { ConfidenceSection } from "./design/ConfidenceSection";
import { classifyGoal } from "./design/api";
import { designedFacts, initialDesign } from "./design/model";
import { Welcome } from "./Welcome";
import { WeeklyFrequencyPicker } from "./interview/WeeklyFrequencyPicker";
import { PlanSummary } from "./interview/PlanSummary";
import { onboardingPreferences } from "./preferences";
import { CoachingTour, DATA_STEP, TOUR_STEPS } from "./CoachingTour";

/** The coach screens fill three steps of the journey bar, however many there are. */
const tourProgress = (step: number) => Math.floor((step * 3) / TOUR_STEPS);
import { PlanConclusion } from "./PlanConclusion";
import { PlanVisibilityChoices } from "@/features/plans/visibility/PlanVisibility";
import type { PlanVisibilityChoice } from "@/features/plans/visibility/types";
import { Paywall, paywallCta, price, renewalLine } from "./Paywall";
import { appleBilling, buyApplePlan, loadApplePlans, restoreApplePurchases } from "@/features/billing/apple";
import { initialCoaching } from "@/features/plans/coaching/CoachingFields";
import { CoachSuggestion } from "./interview/CoachSuggestion";
import { CoachValidation } from "./interview/CoachValidation";
import { GoalGuidance, guidanceForStage, guidanceStep, initialGoalGuidance } from "./interview/GoalGuidance";
import {
  acceptContext,
  acceptGoal,
  applyFacts,
  normalizeInterviewState,
  nextStage,
  recordTurn,
  reopenInterviewStage,
  stageLabels,
  startInterview,
  stages,
  weeklyFrequencyQuestion,
  isWeeklyFrequencyTitle,
} from "./interview/model";
import type { CoachingOffer, CoachingPlan, OnboardingProps } from "./types";

function frequencyFromAnswer(answer: string | undefined, fallback: number) {
  const count = Number.parseInt(answer || "", 10);
  return Number.isInteger(count) && count >= 1 && count <= 7
    ? count
    : fallback;
}

// Onboarding's one dominant action is the full-width accent button; the rest stay quiet.
function EditorButton(props: EditorButtonProps) {
  return props.secondary || props.destructive ? <BaseEditorButton {...props} /> : <OnboardingButton {...props} />;
}

function circleSummary(circle?: OnboardingCircleChoice) {
  if (!circle) return undefined;
  if (circle.choice === "solo") return "Just me for now";
  if (circle.choice === "invite") return "Invite friends";
  const by = [circle.wantsNearby && "nearby", circle.wantsAge && "similar age"].filter(Boolean);
  return by.length ? `Find one · ${by.join(", ")}` : "Find one";
}

export default function Onboarding({
  preview = false,
  initialGoal,
  flow = "onboarding",
}: OnboardingProps) {
  const c = useColors(),
    client = useQueryClient(),
    user = useCurrentUser(),
    saved = useFollowThrough(!preview);
  const aiConsent = useAiConsent();
  const access = useAccessChecklist();
  const garminConnected = !!useHealth().garmin.status?.connected;
  const activities = useActivities(flow === "create");
  const [draft, setDraft] = useState(() => ({
    ...newDraft(randomUUID()),
    ...(initialGoal?.trim() ? { goal: initialGoal.trim() } : {}),
  }));
  const [state, setState] = useState<InterviewState>(() =>
    startInterview(draft),
  );
  const transcriptionFeedback = useTranscriptionFeedback(
    `${state.stage}-${state.turns.length}`,
  );
  // The activity the new plan will use, if it already exists (the server matches by title too).
  const planActivityIds = (activities.data ?? [])
    .filter((a) =>
      draft.activityId
        ? a.id === draft.activityId
        : a.title.toLowerCase() === draft.activityTitle.trim().toLowerCase() && a.measure === draft.measure,
    )
    .map((a) => a.id);
  const [answer, setAnswer] = useState(initialGoal?.trim() ?? "");
  const [weeklyFrequency, setWeeklyFrequency] = useState(draft.frequency);
  const [candidate, setCandidate] = useState<InterviewResult>();
  const [validation, setValidation] = useState<InterviewResult>();
  const [validationReady, setValidationReady] = useState(false);
  const [goalGuidance, setGoalGuidance] =
    useState<GoalGuidanceResult>(() => initialGoalGuidance("goal"));
  const [goalGuidanceBusy, setGoalGuidanceBusy] = useState(false);
  const [history, setHistory] = useState<InterviewState[]>([]);
  const [paywall, setPaywall] = useState(false),
    [finished, setFinished] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  // "How sure are you?" for a designed plan: after the coach and circle steps, right before the paywall.
  const [rating, setRating] = useState(false);
  // Creating a plan inside the app skips the welcome and the age: the person is already here.
  const [welcome, setWelcome] = useState(flow !== "create");
  // A starting point measured from their own logs, when they have some (in-app creation only).
  const loggedBaseline = useRef<DesignBaseline | null>(null);
  // Non-null while on "Match me by", after choosing "Find me a circle".
  const [circlePrefs, setCirclePrefs] = useState<MatchPreferences | null>(null);
  // "Who sees this plan?" when creating a plan in the app; onboarding plans skip it.
  const [visibilityPick, setVisibilityPick] = useState<PlanVisibilityChoice>("PUBLIC");
  const [locating, setLocating] = useState(false);
  const [locationDenied, setLocationDenied] = useState(false);
  const circleLocation = useRef<PendingMatch["location"] | null>(null);
  const pendingAge = useRef<number | null>(null);
  const [awaitingUpgrade, setAwaitingUpgrade] = useState(false),
    [checking, setChecking] = useState(false);
  // Quarterly is the best value, so it starts selected.
  const [planId, setPlanId] = useState<CoachingPlan["id"]>("quarterly");
  const [error, setError] = useState<unknown>();
  const [dictationBusy, setDictationBusy] = useState(false);
  const upgradeIntent = useRef(false);
  const loaded = useRef(false),
    finishing = useRef(false),
    mounted = useRef(true),
    checkoutOpen = useRef(false),
    guidanceRequest = useRef(0);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  // The interview is run by AI, so ask about AI before it starts.
  const askedAi = useRef(false);
  const askAi = aiConsent.ask;
  useEffect(() => {
    if (!user.data || aiConsent.allowed || askedAi.current) return;
    askedAi.current = true;
    void askAi();
  }, [user.data, aiConsent.allowed, askAi]);
  useEffect(() => {
    if (preview || loaded.current || !saved.data) return;
    loaded.current = true;
    const value = saved.data.state.draft;
    if (!value || value.createdPlanId || !draftStillFresh(value)) return;
    setDraft(value);
    const interview = normalizeInterviewState(
      value.interview || startInterview(value),
    );
    setState(interview);
    setWeeklyFrequency(
      frequencyFromAnswer(
        interview.turns.at(-1)?.stage === "rhythm"
          ? interview.turns.at(-1)?.answer
          : undefined,
        interview.pending?.facts.frequency ?? interview.facts.frequency,
      ),
    );
    // A draft from the old flow could be paused on the now-removed coach
    // validation screen. Let Jev re-check it on the goal screen instead.
    setCandidate(undefined);
    setValidation(undefined);
    setPaywall(value.step === "interview-finish");
    setRating(value.step === "confidence");
    const savedTour = /^coaching-tour-([0-3])$/.exec(value.step);
    setTourStep(savedTour ? Number(savedTour[1]) : null);
    setAwaitingUpgrade(!!value.awaitingUpgrade);
    upgradeIntent.current = !!value.awaitingUpgrade;
    // Old drafts keep their goal, schedule and activity; the coach confirms them in the new interview.
    if ((!value.interview || interview.stage === "goal") && value.goal)
      setAnswer(value.goal);
  }, [saved.data, preview]);
  useEffect(() => {
    if (
      !aiConsent.allowed ||
      !["goal", "baseline", "motivation"].includes(state.stage) ||
      !!candidate ||
      !!validation ||
      paywall ||
      finished
    )
      return;
    const text = answer.trim();
    const requestId = ++guidanceRequest.current;
    if (text.length < 3) {
      setGoalGuidance(initialGoalGuidance(state.stage));
      setGoalGuidanceBusy(false);
      return;
    }
    setGoalGuidanceBusy(true);
    const timer = setTimeout(() => {
      void api
        .post<GoalGuidanceResult>("/follow-through/onboarding/goal-guidance", {
          step: guidanceStep(state.stage),
          answer: text,
          goal: state.facts.goal || undefined,
          activityTitle: state.facts.activityTitle || undefined,
        })
        .then(({ data }) => {
          if (guidanceRequest.current === requestId) setGoalGuidance(guidanceForStage(data, state.stage));
        })
        .catch(() => {
          // Jev is the goal gate now; do not silently treat an unavailable
          // evaluator as approval.
          if (guidanceRequest.current === requestId) {
            setGoalGuidance({
              requirements: initialGoalGuidance(state.stage).requirements.map((item) => ({
                ...item,
                detail: "Couldn’t check this answer. Try again, or skip this optional step.",
              })),
            });
          }
        })
        .finally(() => {
          if (guidanceRequest.current === requestId) setGoalGuidanceBusy(false);
        });
    }, 700);
    return () => {
      clearTimeout(timer);
      if (guidanceRequest.current === requestId) setGoalGuidanceBusy(false);
    };
  }, [
    aiConsent.allowed,
    answer,
    candidate,
    finished,
    paywall,
    state.facts.activityTitle,
    state.facts.goal,
    state.stage,
    validation,
  ]);
  const persist = async (value: OnboardingDraft) => {
    if (!preview) await api.put("/follow-through/onboarding/draft", value);
    setDraft(value);
  };
  async function commitAccepted(
    source: InterviewState,
    baseDraft: OnboardingDraft,
    result: InterviewResult,
    selectedAnswer?: string,
  ): Promise<{ state: InterviewState; draft: OnboardingDraft }> {
    const answered = selectedAnswer === undefined
      ? source
      : recordTurn(source, selectedAnswer, result);
    const next = { ...nextStage(answered, result), pending: undefined };
    const done = source.stage === "review";
    const selectedCoaching = source.stage === "support" && result.facts.wantsCoaching;
    // The coach screens sell coaching; someone who already pays skips them.
    const tour = selectedCoaching && !paid;
    const nextDraft: OnboardingDraft = {
      ...applyFacts(baseDraft, result.facts),
      interview: next,
      answers: answered.turns.map((turn) => ({
        question: turn.question,
        answer: turn.answer,
        use: turn.feedback.slice(0, 400),
      })),
      step: done ? "interview-finish" : tour ? "coaching-tour-0" : "interview",
    };
    if (source.stage === "support") {
      nextDraft.coaching = selectedCoaching
        ? { ...initialCoaching(), role: result.facts.coachingRole ?? "consistency" }
        : initialCoaching();
      nextDraft.preferences = {
        ...onboardingPreferences(baseDraft),
        coaching: selectedCoaching,
        weeklyReview: false,
        // Training plans get a "did it happen?" check after each planned session.
        checkIn: selectedCoaching && result.facts.coachingRole === "training",
      };
    }
    await persist(nextDraft);
    setHistory((h) => [...h, ...(selectedAnswer === undefined ? [] : [source]), answered]);
    setState(next);
    setCandidate(undefined);
    setValidation(undefined);
    setValidationReady(false);
    setAnswer("");
    setPaywall(done);
    if (source.stage === "support") setTourStep(tour ? 0 : null);
    return { state: next, draft: nextDraft };
  }
  // Everyone sees what the coach does; the paywall is where they choose coaching or free tracking.
  async function chooseCoaching(committed: { state: InterviewState; draft: OnboardingDraft }) {
    const answer = "Yes, coach this plan";
    const result = (
      await api.post<InterviewResult>(
        "/follow-through/onboarding/interview",
        { state: { ...committed.state, pending: undefined }, answer, timezone: committed.draft.timezone },
        { timeout: 90000 },
      )
    ).data;
    // If the coach can't accept it, the coaching question shows as before.
    if (result.accepted) await commitAccepted(committed.state, committed.draft, result, answer);
  }
  const welcomeStart = useMutation({
    mutationFn: async (age: number) => {
      if (!Number.isInteger(age) || age < 13 || age > 120) return;
      if (!preview && age !== user.data?.age) {
        await api.patch("/users/user", { age });
        client.setQueryData<User>(["current-user"], current => current ? { ...current, age } : current);
      }
      pendingAge.current = age;
      Keyboard.dismiss();
      setWelcome(false);
    },
  });
  // The route (or weekly target) is chosen: the coach is part of the plan, so go straight to meeting it.
  async function completeDesign(design: PlanDesign) {
    const facts = { ...state.facts, ...designedFacts(design), baseline: design.baseline.text };
    const next: InterviewState = { ...state, stage: "review", question: { title: "Your plan", purpose: "", options: [] }, facts, pending: undefined, confirmed: [...new Set<InterviewStage>([...state.confirmed, "rhythm"])] };
    const role = facts.coachingRole;
    await persist({
      ...applyFacts(draft, facts),
      design,
      interview: next,
      coaching: { ...initialCoaching(), role },
      preferences: { ...onboardingPreferences(draft), coaching: true, weeklyReview: false, checkIn: role === "training" },
      // The coach screens sell coaching; someone who already pays skips them.
      step: paid ? "interview" : "coaching-tour-0",
    });
    setHistory((h) => [...h, state]);
    setState(next);
    setTourStep(paid ? null : 0);
  }
  // A lighter plan taken here changes the weekly target (and, for a route, the finish date and first step).
  async function completeConfidence(design: PlanDesign) {
    const facts = { ...state.facts, ...designedFacts(design), baseline: design.baseline.text };
    const interview: InterviewState = { ...state, facts };
    await persist({ ...applyFacts(draft, facts), design, interview, step: "interview-finish" });
    setState(interview);
    setRating(false);
    setPaywall(true);
  }
  async function askCircleAccess() {
    if (!preview) await access.ask(accessRequests.circle());
  }
  async function chooseCircle(circle: OnboardingCircleChoice) {
    if (circle.choice === "find" && circle.wantsAge && pendingAge.current && pendingAge.current !== user.data?.age && !preview)
      await api.patch("/users/user", { age: pendingAge.current });
    // A designed plan was already reviewed day by day, so the circle choice leads straight to the start.
    if (draft.design) {
      await persist({ ...draft, circle, step: "confidence" });
      setCirclePrefs(null);
      setRating(true);
      return;
    }
    await persist({ ...draft, circle });
    setCirclePrefs(null);
  }
  async function chooseVisibility() {
    await persist({ ...draft, visibility: visibilityPick });
  }
  // Nearby needs a rough location; without it we fall back to time zones.
  async function changeCirclePrefs(next: MatchPreferences) {
    setCirclePrefs(next);
    if (!next.wantsNearby || circlePrefs?.wantsNearby || circleLocation.current || preview) return;
    setLocating(true);
    try {
      await access.ask(accessRequests.nearbyCircle());
      const location = await approximateLocation();
      circleLocation.current = location;
      setLocationDenied(!location);
      if (!location) setCirclePrefs({ ...next, wantsNearby: false });
    } catch {
      setLocationDenied(true);
      setCirclePrefs({ ...next, wantsNearby: false });
    } finally {
      setLocating(false);
    }
  }
  const gate = useMutation({
    mutationFn: async (text: string) => {
      Keyboard.dismiss();
      setError(undefined);
      if (state.stage === "goal") {
        // The coach reads the goal first: outcome or consistency, the activity, and the right first question.
        const classified = await classifyGoal(text.trim());
        // Their logs answer "where are you now?": prefill it so they confirm rather than recall.
        loggedBaseline.current = classified.loggedBaseline ?? null;
        const next = acceptGoal(state, text, classified.baselineQuestion);
        const nextDraft = {
          ...draft,
          emoji: classified.activity.emoji,
          activityTitle: classified.activity.title,
          measure: classified.activity.measure,
          design: initialDesign(classified, "", draft.frequency),
          // The plan is named in a few words; the coach still reads everything they said.
          goal: classified.title?.trim() || text.trim(),
          interview: next,
          step: "interview",
          answers: next.turns.map((turn) => ({
            question: turn.question,
            answer: turn.answer,
            use: turn.feedback.slice(0, 400),
          })),
        };
        await persist(nextDraft);
        setHistory((h) => [...h, state]);
        setState(next);
        setCandidate(undefined);
        setValidation(undefined);
        setValidationReady(false);
        setAnswer(loggedBaseline.current?.text ?? "");
        return;
      }
      if (state.stage === "baseline" || state.stage === "motivation") {
        const next = acceptContext(state, text);
        await persist({
          ...draft,
          ...(draft.design && state.stage === "baseline"
            ? {
                design: {
                  ...draft.design,
                  // Numbers measured from their logs stay attached only while the text is still theirs.
                  baseline: {
                    text: text.trim(),
                    measurements: loggedBaseline.current?.text === text.trim() ? loggedBaseline.current.measurements : [],
                  },
                },
              }
            : {}),
          interview: next,
          step: "interview",
          answers: next.turns.map((turn) => ({
            question: turn.question,
            answer: turn.answer,
            use: turn.feedback.slice(0, 400),
          })),
        });
        setHistory((h) => [...h, state]);
        setState(next);
        setAnswer("");
        return;
      }
      const result = (
        await api.post<InterviewResult>(
          "/follow-through/onboarding/interview",
          {
            state: { ...state, pending: undefined },
            answer: text,
            timezone: draft.timezone,
          },
          { timeout: 90000 },
        )
      ).data;
      if (state.stage === "support" && result.accepted) {
        await commitAccepted(state, draft, result, text);
        return;
      }
      // A clean answer moves straight on; the coach's check only shows when something needs work.
      if (result.accepted && !result.needsImprovement) {
        const committed = await commitAccepted(state, draft, result, text);
        if (state.stage === "rhythm") await chooseCoaching(committed);
        return;
      }
      const next = recordTurn(state, text, result);
      if (result.accepted) next.pending = result;
      await persist({
        ...draft,
        interview: next,
        step: "interview",
        answers: next.turns.map((turn) => ({
          question: turn.question,
          answer: turn.answer,
          use: turn.feedback.slice(0, 400),
        })),
      });
      setHistory((h) => [...h, state]);
      setState(next);
      setCandidate(result.accepted ? result : undefined);
      setValidation(result);
      setValidationReady(false);
      setAnswer("");
    },
  });
  const accept = useMutation({
    mutationFn: async () => {
      if (!candidate?.accepted) return;
      const committed = await commitAccepted(state, draft, candidate);
      if (state.stage === "rhythm") await chooseCoaching(committed);
    },
  });
  async function advanceTour() {
    if (tourStep === null) return;
    // Leaving "You choose what it can see": ask for what the coach needs to reach you.
    if (tourStep === DATA_STEP && !preview) {
      const coaching = draft.coaching ?? initialCoaching();
      const coach = coachIdentity(user.data?.coachPersonality).name;
      await access.ask(accessRequests.coach(coach, coachNeedsAppleHealth(coaching.dataAccess, garminConnected)));
    }
    const next = tourStep + 1;
    await persist({ ...draft, step: next < TOUR_STEPS ? `coaching-tour-${next}` : "interview" });
    setTourStep(next < TOUR_STEPS ? next : null);
  }
  const complete = useMutation({
    mutationFn: async (coaching: boolean) => {
      if (preview) {
        setFinished(true);
        return;
      }
      if (finishing.current) return;
      finishing.current = true;
      try {
        const preferences: SupportPreferences = draft.preferences || {
          coaching,
          reminder: false,
          reminderMinutes: 30,
          dayReminderTime: "09:00",
          checkIn: false,
          checkInTime: "10:00",
          weeklyReview: false,
          reviewDay: 0,
          reviewTime: "18:00",
        };
        const result = (
          await api.post<{ planId: string }>(
            "/follow-through/onboarding/finish",
            {
              draft: {
                ...draft,
                // A new plan from the Plans tab defaults to public; onboarding plans stay private.
                visibility: flow === "create" ? (draft.visibility ?? "PUBLIC") : draft.visibility,
                awaitingUpgrade: false,
                coaching: coaching ? draft.coaching : initialCoaching(),
                wantsCoaching: coaching,
              },
              preferences: {
                ...preferences,
                coaching,
                checkIn: coaching && preferences.checkIn,
                weeklyReview: coaching && preferences.weeklyReview,
              },
            },
          )
        ).data;
        await client.invalidateQueries();
        // A circle needs the plan to exist, so matching happens right after it's created.
        const circle = draft.circle;
        const wantsCircle = !!circle && circle.choice !== "solo";
        if (circle && circle.choice !== "solo")
          setPendingMatch({
            planId: result.planId,
            mode: circle.choice,
            wantsPace: circle.wantsPace,
            wantsNearby: circle.wantsNearby,
            wantsAge: circle.wantsAge,
            location: circleLocation.current ?? undefined,
          });
        if (mounted.current)
          router.replace(
            (wantsCircle
              ? `/circle-match?planId=${result.planId}`
              : `/(tabs)/plans?selectedPlan=${result.planId}`) as never,
          );
      } catch (err) {
        finishing.current = false;
        throw err;
      }
    },
  });
  // The plan's name is the short title from the goal read; their full words stay in the plan's notes.
  const named = { ...state.facts, goal: draft.goal || state.facts.goal };
  const paid =
    !!user.data?.planType && user.data.planType !== "FREE" && !preview;
  // iOS sells coaching through the App Store only (Guideline 3.1.1); web uses Stripe checkout links.
  const offer = useQuery({
    queryKey: ["coaching-offer", appleBilling ? "app-store" : "stripe"],
    enabled: paywall && state.facts.wantsCoaching && !paid,
    queryFn: async (): Promise<CoachingPlan[]> => {
      if (appleBilling) return loadApplePlans();
      const data = (await api.get<CoachingOffer>("/follow-through/onboarding/offer")).data;
      return data.plans ?? [{ ...data, id: "monthly" }];
    },
  });
  const plans = offer.data ?? [];
  const selectedPlan = plans.find((plan) => plan.id === planId) ?? plans[0];
  // The full coaching paywall, while the choice is still open.
  const coachPaywall =
    paywall && state.facts.wantsCoaching && !paid && !awaitingUpgrade && !finished && plans.length > 0;
  // A return from checkout is not payment confirmation. The account entitlement is authoritative.
  const checkUpgrade = useRef(async () => {});
  checkUpgrade.current = async () => {
    if (
      checking ||
      finishing.current ||
      preview ||
      !awaitingUpgrade ||
      checkoutOpen.current
    )
      return;
    setChecking(true);
    try {
      const response = await user.refetch();
      if (response.error) throw response.error;
      if (!mounted.current || !upgradeIntent.current) return;
      if (response.data?.planType && response.data.planType !== "FREE") {
        setAwaitingUpgrade(false);
        complete.mutate(true);
      }
    } catch (err) {
      setError(err);
    } finally {
      if (mounted.current) setChecking(false);
    }
  };
  useEffect(() => {
    if (!awaitingUpgrade || preview || !paywall) return;
    void checkUpgrade.current();
    const started = Date.now();
    const interval = setInterval(() => {
      if (
        Date.now() - started < 120000 &&
        AppState.currentState !== "background"
      )
        void checkUpgrade.current();
    }, 2000);
    const sub = AppState.addEventListener("change", (mode) => {
      if (mode === "active") void checkUpgrade.current();
    });
    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [awaitingUpgrade, preview, paywall]);
  const checkout = useMutation({
    mutationFn: async () => {
      if (preview) {
        setFinished(true);
        return;
      }
      if (!selectedPlan) return;
      // Recheck before charging so an existing/newly confirmed subscription cannot start twice.
      const account = await user.refetch();
      if (account.error) throw account.error;
      if (account.data?.planType && account.data.planType !== "FREE") {
        complete.mutate(true);
        return;
      }
      if (appleBilling) {
        const result = await buyApplePlan(selectedPlan.productId!);
        if (result === "cancelled") return;
        if (result === "purchased") {
          await user.refetch();
          complete.mutate(true);
          return;
        }
        // Ask to Buy: wait here like after a web checkout; the App Store update arrives later.
        await persist({ ...draft, awaitingUpgrade: true });
        upgradeIntent.current = true;
        setAwaitingUpgrade(true);
        return;
      }
      await persist({ ...draft, awaitingUpgrade: true });
      upgradeIntent.current = true;
      setAwaitingUpgrade(true);
      checkoutOpen.current = true;
      try {
        await WebBrowser.openBrowserAsync(selectedPlan.url!);
      } finally {
        checkoutOpen.current = false;
        void checkUpgrade.current();
      }
    },
  });
  // Restore: this Apple ID's App Store subscription (iOS), or one bought on the website.
  const restore = useMutation({
    mutationFn: async () => {
      if (appleBilling) await restoreApplePurchases();
      const account = await user.refetch();
      if (account.error) throw account.error;
      if (account.data?.planType && account.data.planType !== "FREE") complete.mutate(true);
      else throw new Error("No active subscription found for this account.");
    },
  });
  const requestBusy =
    gate.isPending ||
    accept.isPending ||
    complete.isPending ||
    checkout.isPending ||
    restore.isPending;
  const busy = requestBusy || dictationBusy;
  const statusError =
    error ||
    gate.error ||
    accept.error ||
    complete.error ||
    checkout.error ||
    restore.error ||
    (!preview && saved.error) ||
    (paywall && offer.error);
  const askingWeeklyFrequency =
    state.stage === "rhythm" &&
    isWeeklyFrequencyTitle(state.question.title);
  const submittedAnswer = () =>
    askingWeeklyFrequency
      ? `${weeklyFrequency} sessions a week`
      : answer.trim() || "I confirm this plan fits my goal and my week.";
  const retryStatus = () => {
    if (error) {
      setError(undefined);
      return;
    }
    if (gate.error) {
      gate.mutate(submittedAnswer());
    } else if (accept.error && candidate?.accepted) {
      accept.mutate();
    } else if (complete.error) {
      complete.mutate(paid && state.facts.wantsCoaching);
    } else if (checkout.error) {
      checkout.mutate();
    } else if (restore.error) {
      restore.mutate();
    } else if (saved.error) {
      void saved.refetch();
    } else if (offer.error) {
      void offer.refetch();
    }
  };
  async function startOver() {
    Keyboard.dismiss();
    gate.reset();
    accept.reset();
    complete.reset();
    checkout.reset();
    restore.reset();
    setError(undefined);
    const goal = initialGoal?.trim() ?? "";
    const nextDraft = {
      ...newDraft(randomUUID()),
      ...(goal ? { goal } : {}),
    };
    setDraft(nextDraft);
    setState(startInterview(nextDraft));
    setAnswer(goal);
    setWeeklyFrequency(nextDraft.frequency);
    setCandidate(undefined);
    setValidation(undefined);
    setValidationReady(false);
    setGoalGuidance(initialGoalGuidance("goal"));
    setHistory([]);
    setPaywall(false);
    setRating(false);
    setTourStep(null);
    setCirclePrefs(null);
    setFinished(false);
    setAwaitingUpgrade(false);
    upgradeIntent.current = false;
    finishing.current = false;
    try {
      await persist(nextDraft);
    } catch (err) {
      setError(err);
    }
  }
  async function back() {
    if (circlePrefs) {
      setCirclePrefs(null);
      return;
    }
    if (tourStep !== null) {
      if (tourStep > 0) {
        await persist({ ...draft, step: `coaching-tour-${tourStep - 1}` });
        setTourStep(tourStep - 1);
        return;
      }
      setTourStep(null);
    }
    const validationAnswer = validation
      ? state.turns.at(-1)?.answer
      : undefined;
    setError(undefined);
    setValidation(undefined);
    setValidationReady(false);
    gate.reset();
    accept.reset();
    if (rating && flow === "create") {
      await persist({ ...draft, visibility: undefined, step: "interview" });
      setRating(false);
      return;
    }
    if (rating) {
      await persist({ ...draft, circle: undefined, step: "interview" });
      setRating(false);
      return;
    }
    if (paywall && draft.design) {
      await persist({ ...draft, step: "confidence", awaitingUpgrade: false });
      upgradeIntent.current = false;
      setAwaitingUpgrade(false);
      setPaywall(false);
      setRating(true);
      return;
    }
    if (paywall) {
      const reviewStartIndex = history.findLastIndex(
        (entry) => entry.stage === "review" && !entry.turns.some((turn) => turn.stage === "review"),
      );
      const reviewStart = history[reviewStartIndex];
      await persist({
        ...draft,
        interview: reviewStart ?? state,
        step: "interview",
        awaitingUpgrade: false,
      });
      if (reviewStart) {
        setState(reviewStart);
        setHistory((h) => h.slice(0, reviewStartIndex));
      }
      upgradeIntent.current = false;
      setAwaitingUpgrade(false);
      setPaywall(false);
      return;
    }
    if (!validation && tourStep === null && state.stage === "review" && draft.circle && draft.visibility && flow === "create") {
      await persist({ ...draft, visibility: undefined });
      return;
    }
    if (!validation && tourStep === null && state.stage === "review" && draft.circle) {
      await persist({ ...draft, circle: undefined });
      return;
    }
    if (!validation && tourStep === null && state.stage === "review" && state.facts.wantsCoaching && !paid) {
      await persist({ ...draft, step: `coaching-tour-${DATA_STEP}` });
      setTourStep(DATA_STEP);
      return;
    }
    // A completed question produces both pre-answer and accepted snapshots.
    // Reopen the earliest snapshot for that stage so a correction does not
    // carry the previous answer into the next coach request.
    const previousIndex = validation
      ? history.length - 1
      : history.findLastIndex((entry) => entry.stage !== state.stage && entry.stage !== "support");
    const previous = history[previousIndex];
    if (previous) {
      let stageStartIndex = previousIndex;
      while (
        stageStartIndex > 0 &&
        history[stageStartIndex - 1].stage === previous.stage
      )
        stageStartIndex--;
      const editable = reopenInterviewStage(
        history[stageStartIndex],
        previous.stage,
      );
      const priorAnswer =
        validationAnswer ||
        [...state.turns]
          .reverse()
          .find((turn) => turn.stage === previous.stage)?.answer ||
        [...previous.turns]
          .reverse()
          .find((turn) => turn.stage === previous.stage)?.answer;
      await persist({ ...draft, interview: editable });
      setState(editable);
      setCandidate(undefined);
      if (previous.stage === "rhythm")
        setWeeklyFrequency(
          frequencyFromAnswer(
            priorAnswer,
            previous.pending?.facts.frequency ?? previous.facts.frequency,
          ),
        );
      setAnswer(
        priorAnswer ||
          (previous.stage === "goal" ? previous.facts.goal || draft.goal : ""),
      );
      setHistory((h) => h.slice(0, stageStartIndex));
    } else if (state.stage !== "goal") {
      const stage = stages[Math.max(0, stages.indexOf(state.stage) - 1)];
      const prior = [...state.turns]
        .reverse()
        .find((turn) => turn.stage === stage);
      const question =
        stage === "rhythm" &&
        isWeeklyFrequencyTitle(prior?.question)
          ? weeklyFrequencyQuestion
          : {
              title: prior?.question || "What would you like to change?",
              purpose:
                "Your later answers will be checked against this change.",
              options: [],
            };
      const next = reopenInterviewStage(state, stage, question);
      await persist({ ...draft, interview: next });
      setState(next);
      setCandidate(undefined);
      setAnswer(prior?.answer || "");
      if (stage === "rhythm")
        setWeeklyFrequency(
          frequencyFromAnswer(prior?.answer, state.facts.frequency),
        );
    }
  }
  const artName: OnboardingArtName = state.stage;
  const lastTurn = state.turns.at(-1);
  // "Do it with a group?" comes after the coach steps, before the plan review.
  const askingCircle =
    state.stage === "review" &&
    !draft.circle &&
    tourStep === null &&
    !paywall &&
    !finished &&
    !validation &&
    !gate.isPending;
  // Right after the circle, before the confidence dial or the plan review.
  const askingVisibility =
    flow === "create" &&
    state.stage === "review" &&
    !!draft.circle &&
    !draft.visibility &&
    tourStep === null &&
    !paywall &&
    !finished &&
    !validation &&
    !gate.isPending;
  // One line from the first question to the paywall: 4 questions, 3 coach steps,
  // 2 circle steps, the plan, the paywall.
  const questions: InterviewStage[] = ["goal", "baseline", "motivation", "rhythm"];
  const designed = !!draft.design;
  const designedLate = designed && (paywall || tourStep !== null || state.stage === "review");
  const total = designed ? 12 : 11;
  const journeyProgress = designedLate
    ? paywall
      ? { current: 12, total: 12, label: state.facts.wantsCoaching && !paid ? "Your trial" : "Ready to start" }
      : tourStep !== null
        ? { current: 7 + tourProgress(tourStep), total: 12, label: "Your coach" }
        : askingVisibility
          ? { current: 11, total: 12, label: "Who sees it" }
          : { current: circlePrefs ? 11 : 10, total: 12, label: "Your circle" }
    : paywall
    ? { current: 11, total: 11, label: state.facts.wantsCoaching && !paid ? "Your trial" : "Ready to start" }
    : tourStep !== null || state.stage === "support"
      ? { current: 5 + tourProgress(tourStep ?? 0), total: 11, label: "Your coach" }
      : askingVisibility
        ? { current: 9, total: 11, label: "Who sees it" }
      : askingCircle
        ? { current: circlePrefs ? 9 : 8, total: 11, label: "Your circle" }
        : state.stage === "review"
          ? { current: 10, total: 11, label: stageLabels.review }
          : { current: questions.indexOf(state.stage) + 1, total, label: stageLabels[state.stage] };
  const showingValidation =
    (gate.isPending && state.stage !== "goal") || !!validation;
  const stepKey = `${state.stage}-${state.turns.length}-${showingValidation}-${tourStep}-${paywall}-${finished}`;
  const continueValidation = () => {
    if (!validation) return;
    if (validation.accepted) {
      accept.mutate();
      return;
    }
    setValidation(undefined);
    setValidationReady(false);
  };
  const editAnswer = () => {
    setValidation(undefined);
    setValidationReady(false);
    setCandidate(undefined);
    setAnswer(lastTurn?.answer || "");
  };
  const checkingContext = ["goal", "baseline", "motivation"].includes(state.stage);
  const goalGuidanceBlocked = checkingContext &&
    (!goalGuidance.requirements[0]?.passed || goalGuidance.requirements[0]?.key !== guidanceStep(state.stage));
  const action = showingValidation ? (
    gate.isPending || !validation || !validationReady ? (
      <Text style={{ color: c.muted, textAlign: "center", fontSize: 13 }}>
        Checking your answer…
      </Text>
    ) : (
      <>
        {validation.accepted && validation.needsImprovement ? (
          <>
            <EditorButton label="Improve my answer" onPress={editAnswer} />
            <EditorButton
              label="Continue anyway"
              secondary
              disabled={accept.isPending}
              onPress={continueValidation}
            />
          </>
        ) : validation.accepted ? (
          <>
            <EditorButton label="Continue" onPress={continueValidation} />
            <EditorButton
              label="Edit my answer"
              secondary
              disabled={accept.isPending}
              onPress={editAnswer}
            />
          </>
        ) : (
          <EditorButton label="Improve my answer" onPress={editAnswer} />
        )}
      </>
    )
  ) : finished ? (
    <EditorButton label="Back to Settings" onPress={goBack} />
  ) : tourStep !== null ? (
    <EditorButton
      label="Continue"
      busy={busy}
      onPress={() => void advanceTour().catch(setError)}
    />
  ) : paywall ? (
    <>
      {state.facts.wantsCoaching &&
        (paid ? (
          <EditorButton
            label="Start my plan"
            busy={complete.isPending}
            onPress={() => complete.mutate(true)}
          />
        ) : awaitingUpgrade ? (
          <>
            <Text style={{ color: c.muted, textAlign: "center", fontSize: 13 }}>
              {appleBilling
                ? "Your purchase is waiting for approval. We’ll open your plan as soon as the App Store confirms it."
                : "Checking your subscription. We’ll open your plan as soon as access is confirmed."}
            </Text>
            <EditorButton
              label="Check subscription again"
              secondary
              busy={checking || complete.isPending}
              onPress={() => void checkUpgrade.current()}
            />
          </>
        ) : (
          <>
          {selectedPlan && (
            <Text testID="paywall-renewal" style={{ color: c.muted, fontSize: 12, lineHeight: 16, textAlign: "center" }}>
              {renewalLine(selectedPlan)}
            </Text>
          )}
          <EditorButton
            label={paywallCta(selectedPlan)}
            busy={checkout.isPending}
            disabled={!selectedPlan}
            onPress={() => checkout.mutate()}
          />
          </>
        ))}
      {paid && state.facts.wantsCoaching ? null : coachPaywall ? (
        // Free stays available, but quietly: the paywall is about the coach.
        <Pressable
          accessibilityRole="button"
          disabled={complete.isPending || checkout.isPending}
          onPress={() => {
            // One decision on one screen: the table above already showed what the coach adds.
            upgradeIntent.current = false;
            setAwaitingUpgrade(false);
            complete.mutate(false);
          }}
          style={{ alignItems: "center", paddingVertical: 6 }}
        >
          <Text style={{ color: c.muted, fontSize: 15, textDecorationLine: "underline" }}>
            Continue without {draft.design?.selected === "focused" ? "Oli" : draft.design?.selected === "steady" ? "Helly" : "my coach"}
          </Text>
        </Pressable>
      ) : (
        <EditorButton
          label={
            state.facts.wantsCoaching
              ? "Continue with free tracking"
              : "Create my plan"
          }
          secondary={state.facts.wantsCoaching}
          busy={complete.isPending}
          disabled={checkout.isPending}
          onPress={() => {
            upgradeIntent.current = false;
            setAwaitingUpgrade(false);
            complete.mutate(false);
          }}
        />
      )}
      {coachPaywall && (
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 24 }}>
          {[
            ["Terms", () => void WebBrowser.openBrowserAsync("https://tracking.so/terms")],
            ["Restore", () => restore.mutate()],
            ["Privacy", () => void WebBrowser.openBrowserAsync("https://tracking.so/privacy")],
          ].map(([label, onPress]) => (
            <Pressable key={label as string} accessibilityRole="link" onPress={onPress as () => void}>
              <Text style={{ color: c.muted, fontSize: 12 }}>{label as string}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {coachPaywall && appleBilling && (
        <Text style={{ color: c.muted, fontSize: 11, lineHeight: 16, textAlign: "center" }}>
          Payment is charged to your Apple ID. The subscription renews automatically unless you
          cancel it at least 24 hours before the period ends, in your App Store subscriptions.
        </Text>
      )}
    </>
  ) : state.stage === "support" ? (
    <Text style={{ color: c.muted, textAlign: "center", fontSize: 13 }}>
      Choose how you want to use this plan.
    </Text>
  ) : (
    <>
    <EditorButton
      label={
        gate.isPending
          ? "Thinking it through…"
          : state.stage === "review" && !answer.trim()
            ? "This feels right"
            : "Continue"
      }
      busy={gate.isPending}
      disabled={
        busy ||
        goalGuidanceBlocked ||
        goalGuidanceBusy ||
        (state.stage !== "review" &&
          !askingWeeklyFrequency &&
          !answer.trim()) ||
        (!preview && saved.isPending)
      }
      onPress={() => gate.mutate(submittedAnswer())}
    />
    </>
  );
  const actionWithStartOver = finished || tourStep !== null || paywall || state.stage !== "goal" ? (
    action
  ) : (
    <>
      {action}
      {(!!draft.goal || history.length > 0) && (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void startOver()}
          style={{ alignItems: "center", paddingVertical: 8 }}
        >
          <Text style={{ color: c.muted, fontSize: 15 }}>Start over</Text>
        </Pressable>
      )}
    </>
  );
  // A fresh start opens on the welcome screen; resumed drafts and prefilled goals skip it.
  const freshStart =
    (preview || saved.isFetched) &&
    !draft.goal &&
    state.stage === "goal" &&
    !state.turns.length &&
    !history.length &&
    !paywall;
  if (welcome && freshStart)
    return <Welcome age={user.data?.age} preview={preview} busy={welcomeStart.isPending} error={welcomeStart.error} onContinue={age => welcomeStart.mutate(age)} onEdit={() => welcomeStart.reset()} onClose={goBack} />;
  // Without AI consent: explain (under the consent sheet), and offer the manual plan editor.
  if (user.data && !aiConsent.allowed)
    return (
      <InterviewFrame
        stage="goal"
        transitionKey="consent"
        progress={{ current: 1, total: 1, label: "Before we start" }}
        preview={preview}
        busy={false}
        backDisabled
        onBack={() => {}}
        onClose={goBack}
        actions={
          <>
            <EditorButton
              label="Allow AI features"
              onPress={() => void aiConsent.ask()}
            />
            <EditorButton
              label="Create a plan by hand"
              secondary
              onPress={() => router.replace("/create-plan-advanced" as never)}
            />
          </>
        }
      >
        <StepSequence prefix="consent" style={{ alignItems: "center", gap: 24 }}>
          <View style={{ height: 100, justifyContent: "center" }}>
            <Sparkles size={80} strokeWidth={1.4} color={c.accent} />
          </View>
          <Text
            accessibilityRole="header"
            style={{
              color: c.text,
              fontSize: 28,
              lineHeight: 35,
              fontWeight: "700",
              textAlign: "center",
              letterSpacing: -0.5,
            }}
          >
            This setup uses AI
          </Text>
          <Text
            style={{
              color: c.muted,
              fontSize: 16,
              lineHeight: 24,
              textAlign: "center",
            }}
          >
            Your coach asks a few questions and drafts your plan with AI. Allow
            AI features to continue, or create a plan yourself and track it by
            hand.
          </Text>
        </StepSequence>
        {aiConsent.sheet}
      </InterviewFrame>
    );
  const orbitPeople: OrbitPerson[] = [
    { key: "me", label: user.data?.name ?? user.data?.username ?? "You", color: c.accent, picture: user.data?.picture, isMe: true },
    { key: "m1", label: "A", color: "#c77d2e" },
    { key: "e1", label: "", color: "", empty: true },
    { key: "e2", label: "", color: "", empty: true },
  ];
  // Section "Your week" for a designed plan: one ask per screen, two routes, the first two weeks.
  if (state.stage === "rhythm" && draft.design && tourStep === null && !paywall && !finished && !validation && !gate.isPending)
    return (
      <DesignSection
        design={draft.design}
        goal={state.facts.goal}
        goalReason={state.facts.goalReason}
        timezone={draft.timezone}
        preview={preview}
        busy={busy}
        onChange={(design) => persist({ ...draft, design })}
        onBack={() => void back().catch(setError)}
        onClose={goBack}
        onDone={(design) => void completeDesign(design).catch(setError)}
      />
    );
  if (askingVisibility)
    return (
      <InterviewFrame
        stage="review"
        transitionKey="visibility"
        progress={journeyProgress}
        preview={preview}
        busy={busy}
        onBack={() => void persist({ ...draft, circle: undefined }).catch(setError)}
        onClose={goBack}
        actions={
          <EditorButton
            label="Continue"
            disabled={busy}
            onPress={() => void chooseVisibility().catch(setError)}
          />
        }
      >
        <StepSequence prefix="visibility-heading" style={{ alignItems: "center", gap: 16 }}>
          <OnboardingArt name="privacy" size={150} />
          <Text
            accessibilityRole="header"
            style={{ color: c.text, fontSize: 32, lineHeight: 38, fontWeight: "700", textAlign: "center", letterSpacing: -0.6 }}
          >
            Who sees this plan?
          </Text>
          <Text style={{ color: c.muted, fontSize: 17, lineHeight: 24, textAlign: "center" }}>
            On your profile and in friends' feeds.
          </Text>
        </StepSequence>
        <StepSequence start={3} prefix="visibility-options" style={{ gap: 10 }}>
          <PlanVisibilityChoices
            value={visibilityPick}
            onChange={setVisibilityPick}
            activityIds={planActivityIds}
          />
        </StepSequence>
        <Status error={statusError} retry={retryStatus} />
      </InterviewFrame>
    );
  if (rating && draft.design && !paywall && !finished)
    return (
      <ConfidenceSection
        design={draft.design}
        progress={{ current: 11.5, total: 12, label: "Your plan" }}
        preview={preview}
        busy={busy}
        onBack={() => void back().catch(setError)}
        onClose={goBack}
        onDone={(design) => void completeConfidence(design).catch(setError)}
      />
    );
  if (askingCircle)
    return (
      <InterviewFrame
        stage="review"
        transitionKey={circlePrefs ? "circle-match" : "circle"}
        progress={journeyProgress}
        preview={preview}
        busy={busy}
        onBack={() => void back().catch(setError)}
        onClose={goBack}
        actions={
          circlePrefs ? (
            <EditorButton
              label="Continue"
              disabled={busy || locating}
              onPress={() => void chooseCircle({ choice: "find", ...circlePrefs }).catch(setError)}
            />
          ) : (
            <View />
          )
        }
      >
        <StepSequence prefix="circle-heading" style={{ alignItems: "center", gap: 16 }}>
          {circlePrefs ? (
            <OnboardingArt name="match" size={170} />
          ) : (
            // The circle drifting round its dashed orbit: you, one person already in, and open seats.
            <View style={{ marginHorizontal: -28, marginTop: -24, alignItems: "center" }}>
              <Orbit people={orbitPeople} height={190} />
            </View>
          )}
          <Text
            accessibilityRole="header"
            style={{ color: c.text, fontSize: 32, lineHeight: 38, fontWeight: "700", textAlign: "center", letterSpacing: -0.6 }}
          >
            {circlePrefs ? "Match me by" : "Do it with a group?"}
          </Text>
          {!circlePrefs && (
            <Text style={{ color: c.muted, fontSize: 17, lineHeight: 24, textAlign: "center" }}>
              Up to 8 people with a similar goal. You'll see each other's week.
            </Text>
          )}
        </StepSequence>
        {circlePrefs ? (
          <CirclePrefs
            value={circlePrefs}
            onChange={(next) => void changeCirclePrefs(next)}
            place={circleLocation.current?.place ?? null}
            age={pendingAge.current ?? user.data?.age}
            weeklyTarget={state.facts.frequency}
            locating={locating}
            locationDenied={locationDenied}
            onAge={(age) => {
              pendingAge.current = age;
            }}
          />
        ) : (
          <CircleAsk
            busy={busy}
            // A circle reaches people through notifications, so ask when they choose one.
            onFind={() => void askCircleAccess().then(() => setCirclePrefs({ ...defaultPreferences }))}
            onInvite={() => void askCircleAccess().then(() => chooseCircle({ choice: "invite", ...defaultPreferences })).catch(setError)}
            onSolo={() => void chooseCircle({ choice: "solo", ...defaultPreferences }).catch(setError)}
          />
        )}
        <Status error={statusError} retry={retryStatus} />
        {access.sheet}
      </InterviewFrame>
    );
  const canSkip =
    (state.stage === "motivation" || (state.stage === "baseline" && draft.design?.orientation !== "OUTCOME")) &&
    !showingValidation &&
    !paywall &&
    tourStep === null;
  return (
    <InterviewFrame
      stage={state.stage}
      transitionKey={`${stepKey}-${showingValidation ? gate.isPending ? "checking" : "feedback" : "question"}`}
      onSkip={canSkip ? () => gate.mutate("") : undefined}
      progress={journeyProgress}
      preview={preview}
      busy={busy}
      backDisabled={!paywall && !history.length && state.stage === "goal"}
      onBack={() => void back().catch(setError)}
      onClose={goBack}
      actions={actionWithStartOver}
    >
      {showingValidation ? (
        <CoachValidation
          loading={gate.isPending}
          result={validation}
          stage={state.stage}
          strategist={user.data?.coachPersonality === "STRATEGIST"}
          onMessageRendered={() => setValidationReady(true)}
        />
      ) : tourStep !== null ? (
        <CoachingTour
          locked={!!draft.design}
          step={tourStep}
          facts={state.facts}
          coaching={draft.coaching ?? { ...initialCoaching(), role: state.facts.coachingRole ?? "consistency" }}
          preferences={onboardingPreferences(draft)}
          onCoaching={(coaching) => setDraft((current) => ({ ...current, coaching }))}
          onPreferences={(preferences) => setDraft((current) => ({ ...current, preferences }))}
        />
      ) : (
        <>
          {!coachPaywall && <StepSequence prefix="heading" style={{ alignItems: "center", gap: paywall ? 14 : 24 }}>
              {!paywall && (
                <OnboardingArt
                  name={artName}
                  size={["goal", "baseline", "motivation", "review"].includes(state.stage) ? 150 : 160}
                />
              )}
              <Text
                accessibilityRole="header"
                style={{
                  color: c.text,
                  fontSize: paywall ? 26 : 32,
                  lineHeight: paywall ? 32 : 38,
                  fontWeight: "700",
                  textAlign: "center",
                  letterSpacing: -0.5,
                }}
              >
                {finished
                  ? "Your preview is complete"
                  : paywall
                    ? state.facts.wantsCoaching
                      ? paid ? "Your plan is ready." : "Your plan is ready. Your coach is next."
                      : "Your plan is ready."
                    : state.question.title}
              </Text>
              {(finished || paywall || !!state.question.purpose) && (
              <Text
                style={{
                  color: c.muted,
                  fontSize: paywall ? 15 : 16,
                  lineHeight: paywall ? 22 : 24,
                  textAlign: "center",
                }}
              >
                {finished
                  ? "You used the same interview and AI checks as a new member. This preview hasn’t created a plan or started a subscription."
                  : paywall
                    ? state.facts.wantsCoaching
                      ? paid
                        ? `${draft.design?.selected === "focused" ? "Oli" : draft.design?.selected === "steady" ? "Helly" : coachIdentity(user.data?.coachPersonality).name} sets up your first week.`
                        : "Start your trial to set up the first week with your coach. Or keep this plan and track it for free."
                      : "Start tracking your sessions for free. You can add coaching later."
                    : state.question.purpose}
              </Text>
              )}
          </StepSequence>}
          {!finished && (coachPaywall ? (
            <Paywall facts={named} plans={plans} selected={selectedPlan!.id} onSelect={setPlanId} coach={draft.design?.selected === "focused" ? "Oli" : draft.design?.selected === "steady" ? "Helly" : undefined} />
          ) : (
            <StepSequence start={3} prefix="content" style={{ gap: 16 }}>
                {paywall && <PlanConclusion facts={named} coaching={draft.coaching} preferences={draft.preferences} />}
                {state.stage === "review" && !paywall && (
                  <PlanSummary facts={state.facts} circle={circleSummary(draft.circle)} />
                )}

                {!candidate && !paywall && (
                  <>
                    {lastTurn && !lastTurn.accepted && (
                      <CoachSuggestion message={lastTurn.feedback} />
                    )}
                    {askingWeeklyFrequency ? (
                      <WeeklyFrequencyPicker
                        value={weeklyFrequency}
                        onChange={setWeeklyFrequency}
                        disabled={busy}
                      />
                    ) : state.stage === "support" ? (
                      <View style={{ gap: 14 }}>
                        {state.question.options.map((option) => (
                          <Pressable
                            key={option}
                            accessibilityRole="button"
                            accessibilityLabel={option}
                            disabled={busy}
                            onPress={() => gate.mutate(option)}
                            style={({ pressed }) => ({
                              minHeight: 72,
                              padding: 18,
                              borderRadius: 16,
                              backgroundColor: c.card,
                              opacity: pressed || busy ? 0.6 : 1,
                              gap: 5,
                            })}
                          >
                            <Text style={{ color: c.text, fontSize: 17, fontWeight: "600" }}>{option}</Text>
                            <Text style={{ color: c.muted, fontSize: 14, lineHeight: 20 }}>
                              {option.toLowerCase().includes("coach")
                                ? "Get guidance, check-ins and changes to review. Try it free before deciding."
                                : "Keep your plan and progress, without a subscription."}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : (
                      <>
                        {state.question.options.map((option) => (
                          <Pressable
                            key={option}
                            accessibilityRole="button"
                            accessibilityLabel={option}
                            disabled={busy}
                            onPress={() => {
                              setAnswer(option);
                              gate.mutate(option);
                            }}
                            style={({ pressed }) => ({
                              minHeight: 54,
                              padding: 16,
                              borderRadius: 14,
                              borderWidth: 1,
                              borderColor: c.inputBorder,
                              backgroundColor: c.card,
                              opacity: pressed || busy ? 0.6 : 1,
                            })}
                          >
                            <Text
                              style={{
                                color: c.text,
                                fontSize: 15,
                                lineHeight: 21,
                              }}
                            >
                              {option}
                            </Text>
                          </Pressable>
                        ))}
                        <View style={{ position: "relative" }}>
                          <TextInput
                            accessibilityLabel="Your answer"
                            testID="onboarding-answer"
                            value={answer}
                            onChangeText={setAnswer}
                            editable={!busy}
                            multiline
                            placeholder={
                              state.stage === "goal"
                                ? "I’d love to…"
                                : state.stage === "review"
                                  ? "Anything you’d like to change?"
                                  : "In your own words…"
                            }
                            placeholderTextColor={c.muted}
                            style={{
                              minHeight: state.stage === "review" ? 90 : 132,
                              borderRadius: 16,
                              borderWidth: 1,
                              borderColor: c.inputBorder,
                              backgroundColor: c.card,
                              padding: 18,
                              paddingRight: 68,
                              paddingBottom: 58,
                              fontSize: 17,
                              lineHeight: 25,
                              color: c.text,
                              textAlignVertical: "top",
                            }}
                          />
                          <View
                            style={{ position: "absolute", right: 12, bottom: 12 }}
                          >
                            <DictationButton
                              disabled={requestBusy}
                              onBusyChange={setDictationBusy}
                              onError={setError}
                              onTranscript={(transcript) =>
                                setAnswer(
                                  (current) =>
                                    `${current.trimEnd()}${current.trim() ? " " : ""}${transcript}`,
                                )
                              }
                              onTranscription={transcriptionFeedback.ask}
                            />
                          </View>
                        </View>
                        {/* It asks about the words in the box; an empty box has nothing to ask about. */}
                        {answer.trim() ? transcriptionFeedback.banner : null}
                        {checkingContext && answer.trim().length >= 3 && (
                          <GoalGuidance result={goalGuidance} loading={goalGuidanceBusy} />
                        )}
                      </>
                    )}
                  </>
                )}
                {paywall &&
                  state.facts.wantsCoaching &&
                  !paid &&
                  !coachPaywall &&
                  selectedPlan && (
                    <View
                      style={{
                        padding: 16,
                        borderRadius: 16,
                        backgroundColor: c.card,
                        gap: 8,
                      }}
                    >
                      <Text
                        style={{
                          color: c.text,
                          fontWeight: "600",
                          fontSize: 18,
                        }}
                      >
                        {selectedPlan.trialDays
                          ? `${selectedPlan.trialDays} days to try coaching`
                          : "Coaching"}
                      </Text>
                      <Text
                        style={{ color: c.muted, fontSize: 15, lineHeight: 23 }}
                      >
                        {selectedPlan.trialDays ? "Then " : ""}
                        {price(selectedPlan)} /{" "}
                        {selectedPlan.intervalCount > 1
                          ? `${selectedPlan.intervalCount} `
                          : ""}
                        {selectedPlan.interval}.{" "}
                        {appleBilling
                          ? "Cancel in your App Store subscriptions before renewal."
                          : "Cancel through billing before renewal."}
                      </Text>
                    </View>
                  )}
                {preview && paywall && (
                  <Text
                    style={{ color: c.muted, fontSize: 13, lineHeight: 20 }}
                  >
                    {state.facts.wantsCoaching
                      ? "Preview only. No plan or subscription starts here."
                      : "Preview only. No plan is created here."}
                  </Text>
                )}
            </StepSequence>
          ))}
        </>
      )}
      <Status
        loading={!preview && saved.isPending}
        error={statusError}
        retry={retryStatus}
      />
      {access.sheet}
    </InterviewFrame>
  );
}
