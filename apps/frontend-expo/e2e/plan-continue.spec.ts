import { test, expect } from "@playwright/test";
const API = process.env.E2E_API_URL ?? "http://127.0.0.1:4317";

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

const attentionItem = {
  dedupeKey: "fitness-ending",
  kind: "SPECIFIC_SCHEDULE_ENDING",
  severity: "warning",
  planIds: ["fitness"],
  planGoal: "Exercise regularly",
  planEmoji: "💪",
  title: "💪 Exercise regularly runs out this week",
  message: "Your plan has no sessions after this week.",
  facts: [],
  primaryAction: { type: "START_PLAN_UPDATE", prompt: "Please adapt my plan \"Exercise regularly\"." },
  generatedAt: new Date().toISOString(),
};

const session = (offset: number, title: string, quantity: number) => ({
  date: day(offset),
  activityId: "run",
  activityTitle: "Running",
  emoji: "🏃",
  measure: "minutes",
  quantity,
  title,
  descriptiveGuide: "Easy pace, you can hold a conversation the whole way.",
  targets: {},
});

const design = (messageId: string, summary: string) => ({
  messageId,
  summary,
  designedThrough: day(14),
  replacing: 0,
  sessions: [session(1, "Easy run", 30), session(3, "Strides", 25), session(6, "Long run", 50), session(9, "Easy run", 30), session(13, "Long run", 55)],
});

test.beforeEach(async ({ request }) => {
  await request.post(`${API}/__reset`);
});

for (const theme of ["LIGHT", "DARK"])
  test(`the island continues a plan full screen, never through the chat, in ${theme}`, async ({ page, request }) => {
    await request.patch(`${API}/users/user`, {
      headers: { Authorization: "Bearer local-e2e-token" },
      data: { themeMode: theme },
    });
    await page.route("**/ai/coach/attention", (route) => route.fulfill({ json: { attentionItems: [attentionItem] } }));
    const designs: unknown[] = [];
    await page.route("**/follow-through/plans/fitness/continue", async (route) => {
      const body = route.request().postDataJSON();
      designs.push(body);
      // Long enough that the screen opens before the prefetched design lands.
      await new Promise((r) => setTimeout(r, 2500));
      await route.fulfill({
        json: body.feedback
          ? design("design-2", "Shorter weekday runs, the long one stays on Saturday.")
          : design("design-1", "Three runs a week, building the long run by five minutes."),
      });
    });
    const accepted: string[] = [];
    await page.route("**/ai/messages/*/accept-proposal", async (route) => {
      accepted.push(route.request().url());
      await route.fulfill({ json: { success: true, changes: [] } });
    });

    await page.goto("/chat/coach-main");
    await page.getByRole("button", { name: /1 plan update needs attention/ }).click();
    await page.getByTestId("attention-continue").click();

    await expect(page.getByText("Planning your next two weeks")).toBeVisible();
    await expect(page.getByText("Your next two weeks")).toBeVisible();
    await expect(page.getByText("Three runs a week", { exact: false })).toBeVisible();
    await expect(page.getByTestId("two-weeks")).toBeVisible();
    expect(designs[0]).toEqual({});
    await page.waitForTimeout(900);
    await page.screenshot({ path: `test-results/plan-continue-${theme}.png` });

    await page.getByRole("button", { name: "Change something" }).click();
    await page.getByLabel("What should change").fill("Shorter runs on weekdays");
    await page.getByRole("button", { name: "Redesign" }).click();
    await expect(page.getByText("Shorter weekday runs", { exact: false })).toBeVisible();
    expect(designs[1]).toEqual({ feedback: "Shorter runs on weekdays", replaces: "design-1" });

    await page.getByRole("button", { name: "Add to my plan" }).click();
    await expect(page.getByText("Added to your plan")).toBeVisible();
    expect(accepted).toHaveLength(1);
    expect(accepted[0]).toContain("/ai/messages/design-2/accept-proposal");
    await page.waitForTimeout(900);
    await page.screenshot({ path: `test-results/plan-continue-added-${theme}.png` });
    // The chat composer never got the prompt.
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByLabel("Message", { exact: true })).toHaveValue("");
  });

test("a failed design offers the chat as the backup", async ({ page }) => {
  await page.route("**/follow-through/plans/fitness/continue", (route) =>
    route.fulfill({ status: 400, json: { error: "This plan has no dated sessions to continue" } }),
  );
  await page.goto(`/plan-continue?planId=fitness&prompt=${encodeURIComponent("Please adapt my plan.")}`);
  await expect(page.getByText("That didn't work")).toBeVisible();
  await page.getByRole("button", { name: /in chat instead/ }).click();
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue("Please adapt my plan.");
});

test("a long thread opens at its newest message", async ({ page }) => {
  await page.route("**/chats/coach-main/messages?**", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const start = Date.now() - 40 * 60000;
    body.messages = Array.from({ length: 40 }, (_, i) => ({
      id: `long-${i}`,
      chatId: "coach-main",
      role: i % 2 ? "COACH" : "USER",
      status: "SENT",
      content: `Message number ${i + 1}. ${"Some words to give it height. ".repeat(3)}`,
      createdAt: new Date(start + i * 60000).toISOString(),
    }));
    await route.fulfill({ response, json: body });
  });
  await page.goto("/chat/coach-main");
  const newest = page.getByText("Message number 40.", { exact: false });
  await expect(newest).toBeVisible();
  await expect(page.getByText("Message number 1.", { exact: false })).not.toBeInViewport();
  await expect
    .poll(async () => {
      const last = await newest.boundingBox();
      const composer = await page.getByLabel("Message", { exact: true }).boundingBox();
      return !!last && !!composer && last.y + last.height <= composer.y && last.y > 0;
    })
    .toBeTruthy();
  // It stays put: no late jump once everything has measured (the fade-in rises 25px, then rests).
  const ys: number[] = [];
  for (let i = 0; i < 12; i++) {
    ys.push(Math.round((await newest.boundingBox())!.y));
    await page.waitForTimeout(150);
  }
  console.log("newest y over time", ys.join(" "));
  const settled = ys.slice(-6);
  expect(Math.max(...settled) - Math.min(...settled)).toBeLessThan(2);
});
