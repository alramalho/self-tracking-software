import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { enterWelcomeAge } from "./onboarding-welcome";
import { commit } from "./plan-confidence";

const API = `http://127.0.0.1:${process.env.E2E_API_PORT || "4317"}`;
const headers = { Authorization: "Bearer local-e2e-token" };
const output = path.resolve("../../../output/onboarding-design/screens");
mkdirSync(output, { recursive: true });
const shots = !!process.env.CAPTURE_DESIGN;

async function capture(page: Page, name: string) {
  if (!shots) return;
  await page.waitForTimeout(700);
  // Hide Expo's dev badge, which is not part of the app.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const box = el.getBoundingClientRect();
      if (getComputedStyle(el).position === "fixed" && box.width < 120 && box.height < 120 && box.left < 80 && box.bottom > innerHeight - 120) el.style.display = "none";
    }
  });
  await page.screenshot({ path: path.join(output, `${name}.png`) });
}
const next = (page: Page, name = "Continue") => page.getByRole("button", { name, exact: true }).click();

async function start(page: Page, request: any, theme: string) {
  await request.post(`${API}/__reset`);
  await request.patch(`${API}/users/user`, { headers, data: { themeMode: theme, themeBaseColor: "AMBER" } });
  await page.goto("/onboarding?preview=1");
  await enterWelcomeAge(page);
  await next(page);
}
async function answer(page: Page, heading: string | RegExp, text: string) {
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  await page.getByRole("textbox", { name: "Your answer" }).fill(text);
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
}
const steps = (page: Page) => page.getByRole("progressbar", { name: "Onboarding progress" });

for (const theme of ["LIGHT", "DARK"])
  test(`outcome goal: one ask per screen, two routes, the first two weeks (${theme})`, async ({ page, request }) => {
    test.setTimeout(120000);
    await start(page, request, theme);
    await expect(page.getByRole("heading", { name: "What's your goal?" })).toBeVisible();
    await page.getByRole("textbox", { name: "Your answer" }).fill("Finish my first half marathon");
    await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
    await capture(page, `half-marathon-01-goal-${theme}`);
    await next(page);

    await answer(page, "How much do you run now?", "Twice a week, about 5 km each. My easy 5 km takes 35–37 minutes. Longest run was 7 km.");
    await capture(page, `half-marathon-02-baseline-${theme}`);
    await next(page);

    await expect(page.getByRole("heading", { name: "Why does it matter?" })).toBeVisible();
    await page.getByRole("textbox", { name: "Your answer" }).fill("I want to finish it with my friends");
    await capture(page, `half-marathon-03-why-${theme}`);
    await next(page);

    // The coach's one extra question: a finish time is the runner's to choose, and they can decline.
    await expect(page.getByRole("heading", { name: "Do you have a finish time in mind?" })).toBeVisible();
    await capture(page, `half-marathon-04-target-${theme}`);
    await page.getByRole("button", { name: "No target in mind" }).click();

    await expect(page.getByRole("heading", { name: "How many days would you prefer?" })).toBeVisible();
    await page.getByRole("button", { name: "More days" }).click();
    await expect(page.getByTestId("design-days-value")).toHaveText("4");
    await capture(page, `half-marathon-05-days-${theme}`);
    await page.route("**/design/options", async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
    await next(page, "Ask my coach");
    await expect(page.getByTestId("design-loading")).toBeVisible();
    await capture(page, `half-marathon-06-planning-${theme}`);

    await expect(page.getByRole("heading", { name: "Choose your plan" })).toBeVisible();
    await expect(page.getByTestId("route-steady")).toContainText("Helly · Moderate");
    await expect(page.getByTestId("route-steady")).toContainText("3–4 days per week");
    await expect(page.getByTestId("route-focused")).toContainText("Oli · Intense");
    await expect(page.getByTestId("route-focused")).toContainText("4–5 days per week");
    await capture(page, `half-marathon-07-routes-${theme}`);

    await page.getByTestId("route-focused").click();
    await expect(page.getByTestId("two-weeks")).toBeVisible();
    await expect(page.getByTestId("session-detail")).toContainText("7:00–7:24 /km");
    await capture(page, `half-marathon-08-oli-first-day-${theme}`);
    await page.getByTestId("day-2026-10-06").click();
    await capture(page, `half-marathon-09-oli-day-${theme}`);
    await page.getByTestId("day-2026-10-07").click(); // a rest day opens too
    await expect(page.getByTestId("rest-day")).toBeVisible();
    await capture(page, `half-marathon-10-rest-day-${theme}`);
    await page.getByRole("button", { name: "Choose the other plan" }).click();
    await page.getByTestId("route-steady").click();
    await expect(page.getByRole("heading", { name: "Helly · 3–4 days per week" })).toBeVisible();
    await page.getByTestId("day-2026-10-10").click();
    await capture(page, `half-marathon-11-helly-long-run-${theme}`);
    await next(page);

    // The plan decides what the coach does, so there is no coaching question and no role to pick.
    await expect(page.getByTestId("coach-tour-contact")).toBeVisible();
    await expect(page.getByTestId("lock-screen-preview")).toBeVisible();
    await capture(page, `half-marathon-12-coach-check-in-${theme}`);
    await next(page);
    await expect(page.getByTestId("adapting-weeks")).toBeVisible();
    await capture(page, `half-marathon-12a-coach-weeks-${theme}`);
    await next(page);
    await expect(page.getByTestId("coach-tour-adapts")).toBeVisible();
    await expect(page.getByText("What help do you want?")).toHaveCount(0);
    await expect(page.getByText(/coach this plan/i)).toHaveCount(0);
    await expect(page.getByTestId("adaptation-preview")).toBeVisible();
    await capture(page, `half-marathon-12b-coach-adapts-${theme}`);
    await next(page);
    await expect(page.getByTestId("coach-tour-data")).toBeVisible();
    await capture(page, `half-marathon-12c-coach-data-${theme}`);
    await next(page, "Continue").catch(() => {});
    await expect(page.getByRole("heading", { name: "Do it with a group?" })).toBeVisible();
    await expect(page.getByLabel(/people in this circle/)).toBeVisible();
    await capture(page, `half-marathon-12d-circle-${theme}`);
    await page.getByRole("button", { name: "Just me for now" }).click();
    await commit(page);
    await expect(page.getByTestId("coaching-paywall")).toBeVisible();
    await capture(page, `half-marathon-13-paywall-${theme}`);

    const state = await (await request.get(`${API}/__state`)).json();
    const options = state.requests.find((r: any) => r.path.endsWith("/design/options"));
    expect(options.body).toMatchObject({ preferredDays: 4, fixedDate: null, baseline: expect.stringContaining("35–37") });
    // A declined target stays declined: nothing is sent as a chosen goal spec.
    expect(options.body.goalSpec.chosenByUser).toBe(false);
    expect(options.body.asked[0]).toMatchObject({ answer: "No target in mind" });
    expect(state.requests.filter((r: any) => r.path.endsWith("/interview"))).toHaveLength(0);
    void steps;
  });

for (const theme of ["LIGHT", "DARK"])
  test(`consistency goal: no routes, no dates, just the weekly target (${theme})`, async ({ page, request }) => {
    test.setTimeout(90000);
    await start(page, request, theme);
    await page.getByRole("textbox", { name: "Your answer" }).fill("Train 4x a week");
    await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
    await next(page);
    await answer(page, "How often do you train now?", "Two sessions a week, 40 minutes each.");
    await next(page);
    await expect(page.getByRole("heading", { name: "Why does it matter?" })).toBeVisible();
    await page.getByRole("button", { name: "Skip this question" }).click();
    await expect(page.getByRole("heading", { name: "How many times a week?" })).toBeVisible();
    // "Train 4x a week": the picker opens at what they said, and says so.
    await expect(page.getByTestId("design-days-value")).toHaveText("4");
    await expect(page.getByTestId("design-days-stated")).toHaveText("You said 4 times a week.");
    await capture(page, `consistency-01-times-${theme}`);
    await next(page);
    await expect(page.getByTestId("coach-tour-contact")).toBeVisible();
    await capture(page, `consistency-02-coach-${theme}`);
    const state = await (await request.get(`${API}/__state`)).json();
    expect(state.requests.filter((r: any) => r.path.endsWith("/design/options"))).toHaveLength(0);
    expect(state.requests.filter((r: any) => r.path.endsWith("/design/subgoal"))).toHaveLength(0);
  });

// The same screens for goals that are not running: loads and reps, a declined number, a skill.
const others = [
  { id: "bench", goal: "Bench press 80 kg for 5 reps", baselineHeading: "What do you bench now?", baseline: "60 kg for 5 reps, 3 sets. I lift 3 days a week, with a rack and a spotter.", target: null, days: 3, route: "route-steady", detail: "Bench day" },
  { id: "cutting", goal: "Lose fat while keeping my strength", baselineHeading: "What do you do now?", baseline: "I lift twice a week. Bench press 60 kg for 5 reps. I track my meals.", target: "How clothes fit", days: 2, route: "route-steady", detail: "Full body A" },
  { id: "guitar", goal: "Play a complete song smoothly", baselineHeading: "What can you play now?", baseline: "I know G, C, D and Em but change slowly. I practise twice a week for 15 minutes.", target: "My own song", days: 5, route: "route-focused", detail: "Chord changes" },
];
for (const theme of ["LIGHT", "DARK"])
  for (const o of others)
    test(`${o.id}: the same screens, measurable sessions (${theme})`, async ({ page, request }) => {
      test.setTimeout(90000);
      await start(page, request, theme);
      await page.getByRole("textbox", { name: "Your answer" }).fill(o.goal);
      await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
      await next(page);
      await answer(page, o.baselineHeading, o.baseline);
      await next(page);
      await expect(page.getByRole("heading", { name: "Why does it matter?" })).toBeVisible();
      await page.getByRole("button", { name: "Skip this question" }).click();
      // A learning goal asks about a course first; these screens let the coach make one.
      if (o.id === "guitar") await page.getByTestId("course-none").click();
      if (o.target) {
        await expect(page.getByTestId("onboarding-art-question")).toBeVisible();
        await capture(page, `${o.id}-01-target-${theme}`);
        await page.getByRole("button", { name: o.target }).click();
      }
      await expect(page.getByRole("heading", { name: "How many days would you prefer?" })).toBeVisible();
      const value = page.getByTestId("design-days-value");
      while (Number(await value.textContent()) !== o.days) await page.getByRole("button", { name: Number(await value.textContent()) < o.days ? "More days" : "Fewer days" }).click();
      await next(page, "Ask my coach");
      await expect(page.getByRole("heading", { name: "Choose your plan" })).toBeVisible();
      await capture(page, `${o.id}-02-routes-${theme}`);
      await page.getByTestId(o.route).click();
      await expect(page.getByTestId("session-detail")).toContainText(o.detail);
      await capture(page, `${o.id}-03-first-day-${theme}`);
    });

// The coach does not bend a plan without limit: it can adjust the days, or say no and explain.
async function toDays(page: Page, goal: string, baseline: string, baselineHeading: RegExp | string, theme: string) {
  await page.getByRole("textbox", { name: "Your answer" }).fill(goal);
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled();
  await next(page);
  await answer(page, baselineHeading, baseline);
  await next(page);
  await expect(page.getByRole("heading", { name: "Why does it matter?" })).toBeVisible();
  await page.getByRole("button", { name: "Skip this question" }).click();
  await page.getByRole("button", { name: "No target in mind" }).click();
  await expect(page.getByRole("heading", { name: "How many days would you prefer?" })).toBeVisible();
  void theme;
}
for (const theme of ["LIGHT", "DARK"]) {
  test(`reality check: one day a week for a first half marathon under 1:30 is pushed back (${theme})`, async ({ page, request }) => {
    test.setTimeout(90000);
    await start(page, request, theme);
    await toDays(page, "Finish a half marathon in under 1:30", "I have never run. I can't jog for more than a minute.", "How much do you run now?", theme);
    await page.getByRole("button", { name: "Fewer days" }).click();
    await page.getByRole("button", { name: "Fewer days" }).click();
    await expect(page.getByTestId("design-days-value")).toHaveText("1");
    await capture(page, `reality-01-one-day-${theme}`);
    await next(page, "Ask my coach");
    await expect(page.getByTestId("pushback-message")).toContainText("Three days is the least that could work");
    await expect(page.getByRole("heading", { name: "Choose your plan" })).toHaveCount(0);
    await capture(page, `reality-02-pushback-${theme}`);
    await page.getByRole("button", { name: "Change my target" }).click();
    await expect(page.getByRole("heading", { name: "What would you like to aim for?" })).toBeVisible();
    await capture(page, `reality-03-retarget-${theme}`);
    await page.getByRole("button", { name: "Previous question" }).click();
    await page.getByRole("button", { name: "Use 3 days" }).click();
    await expect(page.getByRole("heading", { name: "Choose your plan" })).toBeVisible();
    await expect(page.getByTestId("route-steady")).toContainText("2–3 days per week");
    await expect(page.getByTestId("route-focused")).toContainText("3–4 days per week");
    const state = await (await request.get(`${API}/__state`)).json();
    const asks = state.requests.filter((r: any) => r.path.endsWith("/design/options"));
    expect(asks.map((r: any) => r.body.preferredDays)).toEqual([1, 3]);
  });

  test(`reality check: the coach adjusts the days and says why (${theme})`, async ({ page, request }) => {
    test.setTimeout(90000);
    await start(page, request, theme);
    await toDays(page, "Finish my first half marathon", "I run 3 km once a week at an easy pace.", "How much do you run now?", theme);
    await page.getByRole("button", { name: "Fewer days" }).click();
    await page.getByRole("button", { name: "Fewer days" }).click();
    await next(page, "Ask my coach");
    await expect(page.getByTestId("coach-note")).toContainText("at least 3 runs a week");
    await expect(page.getByTestId("route-steady")).toContainText("3 days per week");
    await expect(page.getByTestId("route-focused")).toContainText("3–4 days per week");
    await capture(page, `reality-04-adjusted-${theme}`);
  });
}

test("going back from the days shows the coach's question again, with the answer marked", async ({ page, request }) => {
  test.setTimeout(90000);
  await start(page, request, "DARK");
  await page.getByRole("textbox", { name: "Your answer" }).fill("Finish my first half marathon");
  await next(page);
  await answer(page, "How much do you run now?", "Twice a week, about 5 km each.");
  await next(page);
  await expect(page.getByRole("heading", { name: "Why does it matter?" })).toBeVisible();
  await page.getByRole("textbox", { name: "Your answer" }).fill("I want to finish it with my friends");
  await next(page);
  const question = page.getByRole("heading", { name: "Do you have a finish time in mind?" });
  await expect(question).toBeVisible();
  await page.getByRole("button", { name: "Under 2:30", exact: true }).click();
  await expect(page.getByRole("heading", { name: "How many days would you prefer?" })).toBeVisible();
  const subgoalAsks = async () =>
    (await request.get(`${API}/__state`).then((r) => r.json())).requests.filter((r: any) => r.path.endsWith("/design/subgoal")).length;
  const before = await subgoalAsks();

  await page.getByRole("button", { name: "Previous question" }).click();
  await expect(question).toBeVisible();
  await expect(page.getByRole("button", { name: "Under 2:30", exact: true })).toBeVisible();
  // Shown from memory, not asked anew.
  expect(await subgoalAsks()).toBe(before);
  await capture(page, "back-to-question-DARK");

  await page.getByRole("button", { name: "No target in mind" }).click();
  await expect(page.getByRole("heading", { name: "How many days would you prefer?" })).toBeVisible();
});

test("a dropped design request is asked again and the routes still arrive", async ({ page, request }) => {
  test.setTimeout(90000);
  await start(page, request, "LIGHT");
  await page.getByRole("textbox", { name: "Your answer" }).fill("Finish my first half marathon");
  await next(page);
  await answer(page, "How much do you run now?", "Twice a week, about 5 km each.");
  await next(page);
  await expect(page.getByRole("heading", { name: "Why does it matter?" })).toBeVisible();
  await page.getByRole("textbox", { name: "Your answer" }).fill("I want to finish it with my friends");
  await next(page);
  await page.getByRole("button", { name: "No target in mind" }).click();
  await expect(page.getByRole("heading", { name: "How many days would you prefer?" })).toBeVisible();
  let dropped = false;
  await page.route("**/design/options", async (route) => {
    if (dropped) return route.continue();
    dropped = true;
    await route.abort("connectionreset");
  });
  await next(page, "Ask my coach");
  await expect(page.getByRole("heading", { name: "Choose your plan" })).toBeVisible();
  await expect(page.getByText("Unable to reach the server")).toHaveCount(0);
});

for (const theme of ["LIGHT", "DARK"])
  test(`while the coach plans, each stage ticks off (${theme})`, async ({ page, request }) => {
    test.setTimeout(90000);
    await start(page, request, theme);
    await page.getByRole("textbox", { name: "Your answer" }).fill("Finish my first half marathon");
    await next(page);
    await answer(page, "How much do you run now?", "Twice a week, about 5 km each.");
    await next(page);
    await expect(page.getByRole("heading", { name: "Why does it matter?" })).toBeVisible();
    await page.getByRole("textbox", { name: "Your answer" }).fill("I want to finish it with my friends");
    await next(page);
    await page.getByRole("button", { name: "No target in mind" }).click();
    await expect(page.getByRole("heading", { name: "How many days would you prefer?" })).toBeVisible();
    // The design takes a while; the stages are followed meanwhile.
    await page.route("**/design/options", async (route) => {
      const response = await route.fetch();
      await new Promise((r) => setTimeout(r, 5000));
      await route.fulfill({ response });
    });
    await next(page, "Ask my coach");
    const stages = page.getByTestId("design-stages");
    const stage = (label: string) => stages.locator(`[aria-label="${label}"]`);
    await expect(stage("Checking 3 days a week, in progress")).toBeVisible();
    await expect(stage("Helly’s steady route, in progress")).toBeVisible();
    await capture(page, `planning-stages-working-${theme}`);
    await expect(stage("Helly’s steady route, done")).toBeVisible();
    await expect(stage("Oli’s focused route, in progress")).toBeVisible();
    await capture(page, `planning-stages-steady-done-${theme}`);
    await expect(page.getByRole("heading", { name: "Choose your plan" })).toBeVisible();
  });
