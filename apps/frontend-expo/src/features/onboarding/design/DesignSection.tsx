import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, AppState, Image, Pressable, TextInput, View } from "react-native";
import axios from "axios";
import { CalendarCheck, Check } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { EditorButton } from "@/features/activities/editor/controls";
import type { DesignOption, DesignProgress, DesignStageState, PlanDesign, SubgoalQuestion } from "@tsw/prisma/follow-through";
import { Status, useColors } from "@/components/ui";
import { Text } from "@/components/typography/Text";
import { errorMessage } from "@/data/api";
import { InterviewFrame } from "../interview/Frame";
import { NumberPicker } from "../interview/NumberPicker";
import { OnboardingArt } from "../interview/OnboardingArt";
import { OnboardingButton } from "../interview/OnboardingButton";
import { StepSequence } from "../interview/StepReveal";
import { isLearningPlan } from "@tsw/prisma/follow-through/coverage";
import { statedTimesPerWeek, statedTimesPerWeekNote } from "@tsw/prisma/follow-through/weekly-target";
import { designProgress, designRoutes, nextSubgoal } from "./api";
import { RouteCard, days } from "./RouteCard";
import { TwoWeeks } from "./TwoWeeks";
import type { AnsweredSubgoal, DesignSectionProps, DesignStepName, PlanningProps, PlanningStageProps } from "./types";

const DECLINE = "No target in mind";

/** Learning plans ask once whether they follow a course or book, so sessions follow it instead of an invented syllabus. */
const asksCourse = (design: PlanDesign) => isLearningPlan(design);
const COURSE_QUESTION = "Course or book they follow";

/** After the course question (or straight away): the target question for outcome goals, else the days. */
const afterCourse = (design: PlanDesign): DesignStepName =>
  design.orientation === "OUTCOME" && !design.asked.length ? "subgoal" : "days";

// iOS drops a request when the app goes to the background. Once the app is back, ask
// again: the server hands over the design it kept working on.
const droppedConnection = (e: unknown) => axios.isAxiosError(e) && !e.response && e.code !== "ECONNABORTED";
const whenActive = () =>
  new Promise<void>((resolve) => {
    if (AppState.currentState === "active") return resolve();
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      listener.remove();
      resolve();
    });
  });

function firstStep(design: PlanDesign): DesignStepName {
  if (design.selected) return "preview";
  if (design.options.length) return "options";
  if (asksCourse(design) && design.course === undefined) return "course";
  return afterCourse(design);
}

// Section 4, "Your week". Outcome: [one optional question] → days → two routes → the first two weeks.
// Consistency: days only. One simple ask per screen.
export function DesignSection({ design, goal, goalReason, timezone, preview, busy, onChange, onBack, onClose, onDone }: DesignSectionProps) {
  const c = useColors();
  const outcome = design.orientation === "OUTCOME";
  const [step, setStep] = useState<DesignStepName>(() => firstStep(design));
  const [question, setQuestion] = useState<SubgoalQuestion | null>(null);
  const [asking, setAsking] = useState("");
  const [typed, setTyped] = useState("");
  const [typing, setTyping] = useState(false);
  const [course, setCourse] = useState(design.course ?? "");
  const [following, setFollowing] = useState(!!design.course);
  const [error, setError] = useState<unknown>();
  const [working, setWorking] = useState(false);
  const requested = useRef(false);
  // The questions answered in this visit, so Back can show the last one again.
  const answered = useRef<AnsweredSubgoal[]>([]);
  const [revisiting, setRevisiting] = useState<AnsweredSubgoal>();
  // The stages of the design being made, followed while the app waits for it.
  const [progressId, setProgressId] = useState<string>();
  const [stages, setStages] = useState<DesignProgress>();
  useEffect(() => {
    if (!progressId) return;
    let stopped = false;
    const follow = async () => {
      const latest = await designProgress(progressId).catch(() => undefined);
      if (!stopped && latest) setStages(latest);
    };
    void follow();
    const timer = setInterval(() => void follow(), 1200);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [progressId]);
  const activity = design.activities[0];
  const stated = statedTimesPerWeek(design.goalSpec);
  const chosen = design.options.find((o) => o.id === design.selected);

  // The coach may ask one more thing about the goal; most of the time there's nothing to add.
  useEffect(() => {
    if (step !== "subgoal" || question || requested.current) return;
    requested.current = true;
    setWorking(true);
    void nextSubgoal(design, goal, design.baseline.text)
      .then((q) => (q ? setQuestion(q) : setStep("days")))
      .catch((e) => { setError(e); requested.current = false; })
      .finally(() => setWorking(false));
  }, [step, question, design]);

  const save = (next: PlanDesign) => onChange(next);

  async function answerSubgoal(answer: string) {
    if (!question) return;
    const declined = answer === DECLINE || /^(just|no )/i.test(answer);
    // Answering a question again replaces the earlier answer instead of adding one.
    const before = revisiting
      ? { asked: design.asked.slice(0, -1), goalSpec: revisiting.goalSpecBefore }
      : { asked: design.asked, goalSpec: design.goalSpec };
    const next: PlanDesign = {
      ...design,
      asked: [...before.asked, { question: question.title, answer }],
      goalSpec: declined
        ? before.goalSpec
        : { metric: question.kind, value: null, unit: null, text: answer, chosenByUser: true },
    };
    await save(next);
    if (revisiting) answered.current.pop();
    answered.current.push({ question, answer, goalSpecBefore: before.goalSpec });
    setRevisiting(undefined);
    setQuestion(null);
    setTyped("");
    setTyping(false);
    requested.current = false;
    // Ask again only if the coach still needs something and the person hasn't declined.
    setStep(declined || next.asked.length >= 2 ? "days" : "subgoal");
  }

  async function answerCourse(answer: string | null) {
    const next: PlanDesign = { ...design, course: answer?.trim() || null };
    await save(next);
    setStep(afterCourse(next));
  }

  async function generate(from: PlanDesign) {
    setError(undefined);
    if (!outcome) return onDone(from);
    setStep("loading");
    setStages(undefined);
    const id = randomUUID();
    setProgressId(id);
    try {
      // Why it matters is context for the coach's tone, not something to store as an answer twice.
      const context = goalReason ? [...from.asked, { question: "Why does it matter?", answer: goalReason }] : from.asked;
      // The course they follow is the one answer that must reach the designer.
      const asked = from.course ? [...context.slice(-3), { question: COURSE_QUESTION, answer: from.course.slice(0, 300) }] : context.slice(-4);
      const request = () => designRoutes({ ...from, asked }, goal, timezone, id);
      const result = await request().catch(async (e) => {
        if (!droppedConnection(e)) throw e;
        await whenActive();
        return request();
      });
      if (result.status === "ASK" && result.question) {
        setAsking(result.question);
        setStep("ask");
        return;
      }
      if (result.status === "PUSHBACK") {
        await save({ ...from, coachNote: result.coachNote, options: [], selected: null });
        setStep("pushback");
        return;
      }
      const next = { ...from, baseline: result.baseline, options: result.options, startDate: result.startDate, selected: null, coachNote: result.coachNote };
      await save(next);
      setStep("options");
    } catch (e) {
      setError(e);
      setStep("days");
    } finally {
      setProgressId(undefined);
    }
  }

  const progress = {
    current: step === "course" || step === "subgoal" || step === "days" || step === "ask" || step === "loading" ? 4 : step === "options" ? 5 : 6,
    total: 12,
    label: "Your week",
  };
  const back = () => {
    setError(undefined);
    if (step === "preview") return setStep("options");
    if (step === "options") return setStep("days");
    if (step === "ask" || step === "pushback") return setStep("days");
    if (step === "retarget") return setStep("pushback");
    if (step === "days" && outcome && design.asked.length) {
      const last = answered.current.at(-1);
      if (last) {
        // Show the question they answered, with their answer marked, rather than asking anew.
        requested.current = true;
        setQuestion(last.question);
        setRevisiting(last);
      }
      return setStep("subgoal");
    }
    if ((step === "days" || step === "subgoal") && asksCourse(design)) return setStep("course");
    onBack();
  };
  const choose = async (option: DesignOption) => {
    await save({ ...design, selected: option.id });
    setStep("preview");
  };
  const anything = busy || working || step === "loading";

  let body;
  let actions: React.ReactNode = <View />;
  if (step === "course") {
    const choice = (label: string, selected: boolean, onPress: () => void, testID: string) => (
      <Pressable
        testID={testID}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={label}
        disabled={anything}
        onPress={onPress}
        style={({ pressed }) => ({
          minHeight: 58,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 18,
          borderRadius: 16,
          backgroundColor: c.card,
          borderWidth: 2,
          borderColor: selected ? c.accent : "transparent",
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Text style={{ color: c.text, fontSize: 17, fontWeight: "600" }}>{label}</Text>
        {selected && <Check size={20} color={c.accent} />}
      </Pressable>
    );
    body = (
      <StepSequence prefix="design-course" style={{ alignItems: "center", gap: 20 }}>
        <OnboardingArt name="question" size={120} />
        <Text accessibilityRole="header" style={{ color: c.text, fontSize: 30, lineHeight: 36, fontWeight: "700", textAlign: "center", letterSpacing: -0.5 }}>
          Following a course or book?
        </Text>
        <View style={{ alignSelf: "stretch", gap: 12 }}>
          {choice("Yes, I am", following, () => setFollowing(true), "course-yes")}
          {following && (
            <TextInput
              testID="course-name"
              accessibilityLabel="Which one, and where are you?"
              autoFocus
              value={course}
              onChangeText={setCourse}
              onSubmitEditing={() => course.trim() && void answerCourse(course).catch(setError)}
              placeholder="Which one, and where are you?"
              placeholderTextColor={c.muted}
              multiline
              blurOnSubmit
              returnKeyType="done"
              style={{ minHeight: 58, paddingVertical: 16, textAlignVertical: "top", borderRadius: 16, borderWidth: 1, borderColor: c.inputBorder, backgroundColor: c.card, paddingHorizontal: 18, fontSize: 17, color: c.text }}
            />
          )}
          {choice("Make one for me", false, () => void answerCourse(null).catch(setError), "course-none")}
        </View>
      </StepSequence>
    );
    actions = following ? (
      <OnboardingButton label="Continue" disabled={!course.trim() || anything} onPress={() => void answerCourse(course).catch(setError)} />
    ) : <View />;
  } else if (step === "subgoal") {
    body = (
      <StepSequence prefix="design-subgoal" style={{ alignItems: "center", gap: 20 }}>
        <OnboardingArt name="question" size={120} />
        <Text accessibilityRole="header" style={{ color: c.text, fontSize: 30, lineHeight: 36, fontWeight: "700", textAlign: "center", letterSpacing: -0.5 }}>
          {question?.title ?? "One moment…"}
        </Text>
        {question && (
          <View style={{ alignSelf: "stretch", gap: 12 }}>
            {question.choices.map((choice) => (
              <Pressable
                key={choice}
                accessibilityRole="button"
                accessibilityLabel={choice}
                disabled={anything}
                onPress={() => void answerSubgoal(choice).catch(setError)}
                style={({ pressed }) => ({ minHeight: 58, justifyContent: "center", paddingHorizontal: 18, borderRadius: 16, backgroundColor: c.card, opacity: pressed ? 0.6 : 1 })}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Text style={{ flex: 1, color: c.text, fontSize: 17, fontWeight: "600" }}>{choice}</Text>
                  {revisiting?.answer === choice && <Check size={20} color={c.accent} />}
                </View>
              </Pressable>
            ))}
            {typing ? (
              <TextInput
                testID="subgoal-own"
                accessibilityLabel="Your own answer"
                autoFocus
                value={typed}
                onChangeText={setTyped}
                onSubmitEditing={() => typed.trim() && void answerSubgoal(typed.trim()).catch(setError)}
                placeholder="In your own words"
                placeholderTextColor={c.muted}
                returnKeyType="done"
                style={{ minHeight: 58, borderRadius: 16, borderWidth: 1, borderColor: c.inputBorder, backgroundColor: c.card, paddingHorizontal: 18, fontSize: 17, color: c.text }}
              />
            ) : (
              <Pressable accessibilityRole="button" onPress={() => setTyping(true)} style={{ alignItems: "center", paddingVertical: 6 }}>
                <Text style={{ color: c.muted, fontSize: 15, textDecorationLine: "underline" }}>Write my own</Text>
              </Pressable>
            )}
          </View>
        )}
      </StepSequence>
    );
    actions = typing ? (
      <OnboardingButton label="Continue" disabled={!typed.trim() || anything} onPress={() => void answerSubgoal(typed.trim()).catch(setError)} />
    ) : <View />;
  } else if (step === "days") {
    body = (
      <StepSequence prefix="design-days" style={{ alignItems: "center", gap: 12 }}>
        <OnboardingArt name="rhythm" size={150} />
        <Text accessibilityRole="header" style={{ color: c.text, fontSize: 32, lineHeight: 38, fontWeight: "700", textAlign: "center", letterSpacing: -0.5 }}>
          {outcome ? "How many days would you prefer?" : "How many times a week?"}
        </Text>
        <NumberPicker
          value={design.preferredDays}
          onChange={(preferredDays) => void save({ ...design, preferredDays, options: [], selected: null, coachNote: null })}
          disabled={anything}
          min={1}
          max={7}
          unit={outcome ? "training days per week" : "times per week"}
          decreaseLabel="Fewer days"
          increaseLabel="More days"
          valueLabel={`${design.preferredDays} days per week`}
          testID="design-days"
        />
        {outcome ? (
          <Text style={{ color: c.muted, fontSize: 15, lineHeight: 22, textAlign: "center" }}>
            Your coach will check whether this supports your goal.
          </Text>
        ) : (
          <>
            {stated !== null && (
              <Text testID="design-days-stated" style={{ color: c.text, fontSize: 15, lineHeight: 22, textAlign: "center" }}>
                {statedTimesPerWeekNote(stated)}
              </Text>
            )}
            <Text style={{ color: c.muted, fontSize: 15, textAlign: "center" }}>
              {activity.emoji} {activity.title}
            </Text>
          </>
        )}
      </StepSequence>
    );
    actions = <OnboardingButton label={outcome ? "Ask my coach" : "Continue"} disabled={anything} onPress={() => void generate(design)} />;
  } else if (step === "ask") {
    body = (
      <StepSequence prefix="design-ask" style={{ alignItems: "center", gap: 20 }}>
        <OnboardingArt name="rhythm" size={130} />
        <Text accessibilityRole="header" style={{ color: c.text, fontSize: 28, lineHeight: 34, fontWeight: "700", textAlign: "center" }}>{asking}</Text>
        <TextInput
          testID="design-ask-input"
          accessibilityLabel="Your answer"
          value={typed}
          onChangeText={setTyped}
          multiline
          placeholder="In your own words"
          placeholderTextColor={c.muted}
          style={{ alignSelf: "stretch", minHeight: 100, borderRadius: 16, borderWidth: 1, borderColor: c.inputBorder, backgroundColor: c.card, padding: 18, fontSize: 17, color: c.text, textAlignVertical: "top" }}
        />
      </StepSequence>
    );
    actions = (
      <OnboardingButton
        label="Continue"
        disabled={!typed.trim()}
        onPress={() => {
          const next = { ...design, asked: [...design.asked, { question: asking, answer: typed.trim() }] };
          setTyped("");
          void Promise.resolve(save(next)).then(() => generate(next));
        }}
      />
    );
  } else if (step === "pushback") {
    const note = design.coachNote;
    body = (
      <StepSequence prefix="design-pushback" style={{ alignItems: "center", gap: 18 }}>
        <Image source={require("../../../../assets/coaches/helly-3d.png")} style={{ width: 104, height: 104 }} />
        <Text accessibilityRole="header" style={{ color: c.text, fontSize: 28, lineHeight: 34, fontWeight: "700", textAlign: "center", letterSpacing: -0.4 }}>A quick reality check</Text>
        <Text testID="pushback-message" style={{ color: c.muted, fontSize: 17, lineHeight: 25, textAlign: "center" }}>{note?.message}</Text>
      </StepSequence>
    );
    actions = (
      <>
        {note?.suggestedDays ? (
          <OnboardingButton
            label={`Use ${note.suggestedDays} days`}
            disabled={anything}
            onPress={() => {
              const next = { ...design, preferredDays: note.suggestedDays!, coachNote: null };
              void Promise.resolve(save(next)).then(() => generate(next));
            }}
          />
        ) : (
          <OnboardingButton label="Change my days" disabled={anything} onPress={() => setStep("days")} />
        )}
        {note?.targetInvolved && <EditorButton label="Change my target" secondary disabled={anything} onPress={() => { setTyped(""); setStep("retarget"); }} />}
        {note?.suggestedDays ? (
          <Pressable accessibilityRole="button" onPress={() => setStep("days")} style={{ alignItems: "center", paddingVertical: 6 }}>
            <Text style={{ color: c.muted, fontSize: 15, textDecorationLine: "underline" }}>Change my days</Text>
          </Pressable>
        ) : null}
      </>
    );
  } else if (step === "retarget") {
    const apply = (text: string | null) => {
      const next: PlanDesign = {
        ...design,
        coachNote: null,
        asked: [...design.asked, { question: "What would you like to aim for instead?", answer: text ?? "Just finish, no target" }].slice(-4),
        goalSpec: text ? { ...design.goalSpec, text, value: null, unit: null, chosenByUser: true } : { metric: null, value: null, unit: null, text: null, chosenByUser: false },
      };
      void Promise.resolve(save(next)).then(() => generate(next));
    };
    body = (
      <StepSequence prefix="design-retarget" style={{ alignItems: "center", gap: 20 }}>
        <OnboardingArt name="question" size={120} />
        <Text accessibilityRole="header" style={{ color: c.text, fontSize: 30, lineHeight: 36, fontWeight: "700", textAlign: "center", letterSpacing: -0.5 }}>What would you like to aim for?</Text>
        <TextInput
          testID="retarget-input"
          accessibilityLabel="Your new target"
          value={typed}
          onChangeText={setTyped}
          placeholder="In your own words"
          placeholderTextColor={c.muted}
          style={{ alignSelf: "stretch", minHeight: 58, borderRadius: 16, borderWidth: 1, borderColor: c.inputBorder, backgroundColor: c.card, paddingHorizontal: 18, fontSize: 17, color: c.text }}
        />
      </StepSequence>
    );
    actions = (
      <>
        <OnboardingButton label="Ask my coach" disabled={!typed.trim() || anything} onPress={() => apply(typed.trim())} />
        <EditorButton label="Just finish, no target" secondary disabled={anything} onPress={() => apply(null)} />
      </>
    );
  } else if (step === "loading") {
    body = <Planning days={design.preferredDays} stages={stages} />;
  } else if (step === "options") {
    body = (
      <StepSequence prefix="design-options" style={{ gap: 14 }}>
        <View style={{ alignItems: "center", gap: 10, marginBottom: 6 }}>
          <OnboardingArt name="review" size={130} />
          <Text accessibilityRole="header" style={{ color: c.text, fontSize: 32, lineHeight: 38, fontWeight: "700", textAlign: "center", letterSpacing: -0.5 }}>Choose your plan</Text>
          <Text style={{ color: c.muted, fontSize: 16, textAlign: "center" }}>Same goal. Two ways to get there.</Text>
        </View>
        {design.coachNote?.verdict === "ADJUSTED" && design.coachNote.message && (
          <View testID="coach-note" style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 18, backgroundColor: c.card }}>
            <Image source={require("../../../../assets/coaches/helly-3d.png")} style={{ width: 40, height: 40 }} />
            <Text style={{ flex: 1, color: c.text, fontSize: 15, lineHeight: 21 }}>{design.coachNote.message}</Text>
          </View>
        )}
        {design.options.map((option) => (
          <RouteCard key={option.id} option={option} selected={design.selected === option.id} onPress={() => void choose(option)} />
        ))}
        <Pressable accessibilityRole="button" onPress={() => setStep("days")} style={{ alignItems: "center", paddingVertical: 8 }}>
          <Text style={{ color: c.muted, fontSize: 15, textDecorationLine: "underline" }}>More / fewer days</Text>
        </Pressable>
      </StepSequence>
    );
  } else if (chosen) {
    body = (
      <StepSequence prefix="design-preview" style={{ gap: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
          <Check size={18} color={c.accent} />
          <Text accessibilityRole="header" style={{ color: c.text, fontSize: 20, fontWeight: "700" }}>
            {chosen.coach} · {days(chosen)} days per week
          </Text>
        </View>
        <TwoWeeks sessions={chosen.sessions} activity={activity} startDate={design.startDate} />
        <Pressable accessibilityRole="button" onPress={() => setStep("options")} style={{ alignItems: "center", paddingVertical: 8 }}>
          <Text style={{ color: c.muted, fontSize: 15, textDecorationLine: "underline" }}>Choose the other plan</Text>
        </Pressable>
      </StepSequence>
    );
    actions = <OnboardingButton label="Continue" disabled={busy} onPress={() => onDone(design)} />;
  }
  return (
    <InterviewFrame
      stage="rhythm"
      transitionKey={`design-${step}-${design.asked.length}-${design.selected}`}
      progress={progress}
      preview={preview}
      busy={anything}
      onBack={back}
      onClose={onClose}
      onSkip={step === "subgoal" && question ? () => void answerSubgoal(DECLINE).catch(setError) : undefined}
      actions={actions}
    >
      {body}
      <Status error={error ? new Error(errorMessage(error)) : undefined} retry={() => setError(undefined)} />
    </InterviewFrame>
  );
}

const helly = require("../../../../assets/coaches/helly-3d.png");
const oli = require("../../../../assets/coaches/oli-3d.png");

// Helly and Oli at work while the two routes are built, with each real stage ticking off:
// the coach checks the days first, then both routes are written at the same time.
function Planning({ days, stages }: PlanningProps) {
  const c = useColors();
  const pulse = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const now = stages ?? { days: "working", steady: "waiting", focused: "waiting" };
  return (
    <View testID="design-loading" style={{ alignItems: "center", gap: 22 }}>
      <Animated.View style={{ flexDirection: "row", gap: 16, opacity: pulse }}>
        <Image source={helly} style={{ width: 96, height: 96 }} />
        <Image source={oli} style={{ width: 96, height: 96 }} />
      </Animated.View>
      <Text accessibilityRole="header" style={{ color: c.text, fontSize: 28, lineHeight: 34, fontWeight: "700", textAlign: "center" }}>
        Planning your two routes
      </Text>
      <View testID="design-stages" style={{ alignSelf: "stretch", gap: 4, marginTop: 6 }}>
        <PlanningStage
          label={`Checking ${days} ${days === 1 ? "day" : "days"} a week`}
          state={now.days}
          icon={<CalendarCheck size={26} color={c.text} strokeWidth={1.8} />}
        />
        <PlanningStage label="Helly’s steady route" state={now.steady} icon={<Image source={helly} style={{ width: 30, height: 30 }} />} />
        <PlanningStage label="Oli’s focused route" state={now.focused} icon={<Image source={oli} style={{ width: 30, height: 30 }} />} />
      </View>
      <Text style={{ color: c.muted, fontSize: 14, textAlign: "center" }}>Usually under a minute.</Text>
    </View>
  );
}

const stageWords: Record<DesignStageState, string> = { waiting: "waiting", working: "in progress", done: "done" };

function PlanningStage({ label, state, icon }: PlanningStageProps) {
  const c = useColors();
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${stageWords[state]}`}
      testID={`design-stage-${state}`}
      style={{ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 8, opacity: state === "waiting" ? 0.45 : 1 }}
    >
      <View style={{ width: 32, alignItems: "center" }}>{icon}</View>
      <Text style={{ flex: 1, color: c.text, fontSize: 17, fontWeight: state === "working" ? "600" : "400" }}>{label}</Text>
      <View style={{ width: 24, alignItems: "center" }}>
        {state === "working" && <ActivityIndicator color={c.muted} />}
        {state === "done" && <Check size={22} color={c.accent} strokeWidth={2.4} />}
      </View>
    </View>
  );
}
