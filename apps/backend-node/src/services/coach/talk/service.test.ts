import { describe, expect, it } from "vitest";
import { endOfWeek, pauseOffer, settleTurn } from "./service";
import { talkPauseRequestSchema, talkRequestSchema } from "./schema";
import type { CoachTurn } from "./types";

const TODAY = "2026-11-05"; // a Thursday
const WEEK_END = "2026-11-07";
const turn = (over: Partial<CoachTurn> = {}): CoachTurn => ({
  say: "When are you back?",
  detail: "",
  ask: "text",
  placeholder: "Sunday night",
  action: "none",
  until: "",
  checkAt: "",
  pauseFrom: "",
  pauseNote: "",
  pausePlanIds: [],
  didSessions: false,
  ...over,
});
const request = (over: object = {}) => talkRequestSchema.parse({ reason: "travel", ...over });

describe("endOfWeek", () => {
  it("is the Saturday of the plan week", () => {
    expect(endOfWeek("2026-11-05")).toBe("2026-11-07");
    expect(endOfWeek("2026-11-07")).toBe("2026-11-07");
    expect(endOfWeek("2026-11-08")).toBe("2026-11-14");
  });
});

describe("settleTurn", () => {
  it("did it but didn't log: no question, the app opens logging, the alert is answered for the week", () => {
    const said = [{ say: "What got in the way?", answer: "I've been doing it" }];
    const { shown, quiet, over } = settleTurn(
      turn({ say: "Then let's get it on the board. When's next?", ask: "text", action: "log" }),
      request({ reason: "other", turns: said }),
      TODAY,
    );
    expect(over).toBe(true);
    expect(shown).toMatchObject({ ask: "none", logIt: true, commitment: null, quietUntil: null });
    expect(shown.say).not.toContain("?");
    expect(quiet).toEqual({ until: WEEK_END, why: "answered" });
  });

  it("a pause is only offered: nothing changes until they accept, and the alert is answered for the week", () => {
    const said = [{ say: "What got in the way?", answer: "Fresh tattoo yesterday, I can't sweat for a few days." }];
    const { shown, quiet, over } = settleTurn(
      turn({ say: "Let the tattoo heal.", detail: "Want me to pause it until Monday?", ask: "text", action: "pause", until: "2026-11-09" }),
      request({ reason: "other", turns: said }),
      TODAY,
    );
    expect(over).toBe(true);
    expect(shown).toMatchObject({
      ask: "none",
      pause: { from: TODAY, until: "2026-11-09" },
      pauseUntil: "2026-11-09",
      quietUntil: null,
      commitment: null,
      logIt: false,
    });
    expect(shown.detail).not.toContain("?");
    expect(quiet).toEqual({ until: WEEK_END, why: "answered" });
  });

  it("no pause offer for today only, in the past, or beyond two weeks", () => {
    for (const until of [TODAY, "2026-11-01", "2026-11-20", "monday"]) {
      const { shown } = settleTurn(turn({ ask: "none", action: "pause", until }), request({ reason: "sick" }), TODAY);
      expect(shown.pauseUntil).toBeNull();
    }
  });

  it("did a session and couldn't train for days: offers the log and the pause together (owner, 1 Dec 2026)", () => {
    const said = [{ say: "What's on your mind?", answer: "Gym on Monday. Tattoo Thursday, so no training Friday to Sunday." }];
    const { shown, quiet, over } = settleTurn(
      turn({ say: "Good, Monday counts.", detail: "I'll log Monday and pause Friday to Sunday.", ask: "none", action: "pause", pauseFrom: "2026-11-27", until: "2026-11-29", didSessions: true }),
      request({ reason: "talk", turns: said }),
      "2026-12-01",
    );
    expect(over).toBe(true);
    expect(shown).toMatchObject({ ask: "none", logIt: true, pause: { from: "2026-11-27", until: "2026-11-29" }, pauseUntil: null });
    expect(quiet).toEqual({ until: "2026-12-05", why: "answered" });
  });

  it("'not sure yet' never logs", () => {
    const { shown } = settleTurn(turn({ ask: "none", action: "log", didSessions: true }), request({ notSure: true }), TODAY);
    expect(shown.logIt).toBe(false);
  });

  it("lets the coach ask its first question", () => {
    const { shown, quiet } = settleTurn(turn(), request(), TODAY);
    expect(shown).toMatchObject({ ask: "text", placeholder: "Sunday night", quietUntil: null });
    expect(quiet).toBeNull();
  });

  it("never asks a third question", () => {
    const asked = [
      { say: "When are you back?", answer: "not sure" },
      { say: "Roughly which day?", answer: "maybe Monday" },
    ];
    const { shown } = settleTurn(turn(), request({ turns: asked }), TODAY);
    expect(shown.ask).toBe("none");
    expect(shown.placeholder).toBe("");
  });

  it("quiets the plan until the return day the coach read", () => {
    const { shown, quiet } = settleTurn(
      turn({ say: "Quiet until Monday.", ask: "none", action: "quiet", until: "2026-11-09" }),
      request({ turns: [{ say: "When are you back?", answer: "back sunday night" }] }),
      TODAY,
    );
    expect(shown.quietUntil).toBe("2026-11-09");
    expect(quiet).toEqual({ until: "2026-11-09", why: "away" });
  });

  it("drops a quiet day in the past or beyond a month, so the alert is answered for the rest of the week", () => {
    for (const until of ["2026-11-01", "2027-01-30", "monday"]) {
      const { shown, quiet } = settleTurn(turn({ ask: "none", action: "quiet", until }), request(), TODAY);
      expect(quiet).toEqual({ until: WEEK_END, why: "answered" });
      expect(shown.quietUntil).toBeNull();
    }
  });

  it("a named day ends the conversation with a commitment the coach checks on", () => {
    const { shown, quiet, commitDay, over } = settleTurn(
      turn({ say: "Today then.", ask: "text", action: "commit", until: TODAY }),
      request({ reason: "motivation", turns: [{ say: "When's the next one?", answer: "today" }] }),
      TODAY,
    );
    expect(over).toBe(true);
    expect(shown.ask).toBe("none");
    expect(shown.quietUntil).toBeNull();
    expect(commitDay).toBe(TODAY);
    expect(quiet).toEqual({ until: TODAY, why: "committed" });
  });

  it("a commitment books the time the coach picked, and the screen says the booked time", () => {
    const times = { earliestToday: "12:30", latest: "22:00", usual: "20:00" };
    const said = settleTurn(
      turn({ say: "Today then. I'll check in at 21:30.", ask: "none", action: "commit", until: TODAY, checkAt: "21:30" }),
      request({ reason: "motivation" }),
      TODAY,
      times,
    );
    expect(said.shown.commitment).toEqual({ day: TODAY, checkAt: "21:30" });
    const moved = settleTurn(
      turn({ say: "Today then. I'll check in at 12:00.", ask: "none", action: "commit", until: TODAY, checkAt: "12:00" }),
      request({ reason: "motivation" }),
      TODAY,
      times,
    );
    expect(moved.shown).toMatchObject({ say: "Today then. I'll check in at 12:30.", commitment: { day: TODAY, checkAt: "12:30" } });
  });

  it("a commitment more than a week out is not kept", () => {
    const { commitDay, quiet } = settleTurn(turn({ ask: "none", action: "commit", until: "2026-11-20" }), request(), TODAY);
    expect(commitDay).toBeNull();
    expect(quiet).toEqual({ until: WEEK_END, why: "answered" });
  });

  it("a conversation that ends without a day answers the alert for the rest of the week", () => {
    const { quiet, over } = settleTurn(turn({ say: "Got it.", ask: "none" }), request({ reason: "busy" }), TODAY);
    expect(over).toBe(true);
    expect(quiet).toEqual({ until: WEEK_END, why: "answered" });
  });

  it("doesn't add a second \"ask again\" when the coach already named the day", () => {
    const { shown } = settleTurn(turn({ say: "Okay.", detail: "We'll revisit this Sunday.", ask: "none", action: "ask_again", until: "2026-11-08" }), request({ notSure: true }), TODAY);
    expect(shown.detail).toBe("We'll revisit this Sunday.");
  });

  it("the last screen never asks a question", () => {
    const { shown } = settleTurn(
      turn({ say: "Travel can disrupt the routine. When are you back?", detail: "", ask: "text" }),
      request({ notSure: true }),
      TODAY,
    );
    expect(shown).toMatchObject({ say: "Travel can disrupt the routine.", ask: "none" });
    const onlyQuestion = settleTurn(turn({ say: "When are you back?", detail: "I'll ask again Sunday." }), request({ notSure: true }), TODAY);
    expect(onlyQuestion.shown).toMatchObject({ say: "I'll ask again Sunday.", detail: "" });
  });

  it("'Not sure yet' always says when the coach asks again", () => {
    const { shown } = settleTurn(turn({ say: "Travel can shift the rhythm.", detail: "Counting on you." }), request({ notSure: true }), TODAY);
    expect(shown.detail).toBe("Counting on you. I'll ask again Sunday.");
  });

  it("a question keeps the conversation open", () => {
    expect(settleTurn(turn(), request(), TODAY).over).toBe(false);
  });

  it("'Not sure yet' always ends with asking again in three days", () => {
    const { shown, quiet } = settleTurn(turn({ ask: "text", action: "none" }), request({ notSure: true }), TODAY);
    expect(shown.ask).toBe("none");
    expect(quiet).toEqual({ until: "2026-11-08", why: "not_sure" });
    expect(shown.quietUntil).toBeNull();
  });

  it("keeps lines short", () => {
    const long = Array.from({ length: 40 }, (_, i) => `w${i}`).join(" ");
    const { shown } = settleTurn(turn({ say: long, detail: long }), request(), TODAY);
    expect(shown.say.split(" ")).toHaveLength(12);
    expect(shown.detail.split(" ")).toHaveLength(30);
  });

  it("turns semicolons into full stops", () => {
    const { shown } = settleTurn(turn({ say: "Motivation slipped; when is your next session?" }), request(), TODAY);
    expect(shown.say).toBe("Motivation slipped. When is your next session?");
  });

  it("carries a clean pauseNote and validates pausePlanIds against bundled plans", () => {
    const bundled = ["gym", "meditate", "chinese"];
    // Physical injury blocks only gym: coach selects only gym.
    const injury = settleTurn(
      turn({
        say: "Rest that shoulder.",
        detail: "I'll pause gym until Monday. Meditation and Chinese are still on.",
        ask: "none",
        action: "pause",
        pauseFrom: TODAY,
        until: "2026-11-09",
        pauseNote: "Shoulder injury",
        pausePlanIds: ["gym", "unknown-id"],
      }),
      request({ reason: "sick", planIds: bundled }),
      TODAY,
      undefined,
      bundled,
    );
    expect(injury.shown.pause).toEqual({
      from: TODAY,
      until: "2026-11-09",
      note: "Shoulder injury",
      planIds: ["gym"],
    });

    // Flu knocks out everything: empty pausePlanIds defaults to all bundled plans, empty note falls back to Recovering.
    const flu = settleTurn(
      turn({
        say: "Rest up.",
        detail: "I can pause all three until Monday.",
        ask: "none",
        action: "pause",
        pauseFrom: TODAY,
        until: "2026-11-09",
        pauseNote: "",
        pausePlanIds: [],
      }),
      request({ reason: "sick", planIds: bundled }),
      TODAY,
      undefined,
      bundled,
    );
    expect(flu.shown.pause).toEqual({
      from: TODAY,
      until: "2026-11-09",
      note: "Recovering",
      planIds: bundled,
    });
  });

  it("defaults coach pause visibility to PRIVATE and allows PUBLIC with note", () => {
    expect(talkPauseRequestSchema.parse({ until: "2026-11-09" })).toEqual({
      until: "2026-11-09",
      visibility: "PRIVATE",
    });
    expect(
      talkPauseRequestSchema.parse({
        from: "2026-11-05",
        until: "2026-11-09",
        visibility: "PUBLIC",
        note: "Sick",
        planIds: ["gym", "meditate"],
      }),
    ).toEqual({
      from: "2026-11-05",
      until: "2026-11-09",
      visibility: "PUBLIC",
      note: "Sick",
      planIds: ["gym", "meditate"],
    });
  });
});

describe("pauseOffer", () => {
  const today = "2026-12-01";
  it("a stretch already over, a stretch still going, and one from today", () => {
    expect(pauseOffer({ pauseFrom: "2026-11-27", until: "2026-11-29" }, today)).toEqual({ from: "2026-11-27", until: "2026-11-29" });
    expect(pauseOffer({ pauseFrom: "2026-11-29", until: "2026-12-04" }, today)).toEqual({ from: "2026-11-29", until: "2026-12-04" });
    expect(pauseOffer({ pauseFrom: "", until: "2026-12-04" }, today)).toEqual({ from: today, until: "2026-12-04" });
  });

  it("a start after today starts today; a start after the end, or a single past day, is no offer", () => {
    expect(pauseOffer({ pauseFrom: "2026-12-03", until: "2026-12-06" }, today)).toEqual({ from: today, until: "2026-12-06" });
    expect(pauseOffer({ pauseFrom: "2026-11-29", until: "2026-11-28" }, today)).toBeNull();
    expect(pauseOffer({ pauseFrom: "2026-11-29", until: "2026-11-29" }, today)).toBeNull();
    expect(pauseOffer({ pauseFrom: today, until: today }, today)).toBeNull();
    expect(pauseOffer({ pauseFrom: "", until: "2026-11-29" }, today)).toBeNull();
  });

  it("never more than two weeks either side", () => {
    expect(pauseOffer({ pauseFrom: "2026-11-10", until: "2026-11-20" }, today)).toBeNull();
    expect(pauseOffer({ pauseFrom: today, until: "2026-12-20" }, today)).toBeNull();
  });
});
