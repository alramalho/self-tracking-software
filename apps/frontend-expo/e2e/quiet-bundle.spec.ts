import { test, expect } from "@playwright/test";

const API = `http://127.0.0.1:${process.env.E2E_API_PORT || "4317"}`;
const headers = { Authorization: "Bearer local-e2e-token" };
const checkinBatchRow = /^(1 off track · 2 missed|3 plans missed last week)\./;

for (const theme of ["DARK", "LIGHT"] as const) {
  test(`bundled check-in plans: off-track + missed last week, voice drawer dismiss, sickness pause in ${theme}`, async ({ page, request }) => {
    await request.post(`${API}/__reset`);
    await request.patch(`${API}/users/user`, { headers, data: { themeMode: theme } });
    await request.post(`${API}/__quiet-bundle`, { headers, data: {} });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    // Check Plan page banner on Conversational Chinese shows BOTH last week + this week!
    await page.goto("/plans?selectedPlan=chinese");
    const banner = page.getByTestId("plan-coach-banner-off_track");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Off track again");
    await expect(banner).toContainText("0 last week");
    await page.waitForTimeout(350);
    await page.screenshot({ path: `test-results/plan-off-track-banner-${theme}.png` });

    await page.goto("/coach");
    await expect(page.getByRole("button", { name: checkinBatchRow })).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/coach-quiet-bundle-${theme}.png` });

    // Open the bundled drawer: all 3 plans are pre-checked, Chinese sorted first with "Off track again".
    await page.getByRole("button", { name: checkinBatchRow }).click();
    await expect(page.getByText("Applies to", { exact: true })).toBeVisible();
    await expect(page.getByTestId("coach-checkin-plan-chinese")).toBeVisible();
    await expect(page.getByTestId("coach-checkin-plan-chinese")).toContainText("Off track again");
    await expect(page.getByTestId("coach-checkin-plan-gym")).toBeVisible();
    await expect(page.getByTestId("coach-checkin-plan-meditate")).toBeVisible();

    // Regression: tapping "Yes, log it" opens VoiceLogDrawer and closing it actually dismisses it!
    await page.getByTestId("coach-item-log").click();
    await expect(page.getByTestId("voice-log-drawer")).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByTestId("voice-log-drawer")).toHaveCount(0);

    // Reopen bundled drawer -> Not lately -> Sick or injured.
    await page.getByRole("button", { name: checkinBatchRow }).click();
    await page.getByTestId("coach-item-not-lately").click();
    await expect(page.getByRole("button", { name: "Sick or injured", exact: true })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/coach-quiet-drawer-${theme}.png` });

    // Pick Sick or injured: Helly assesses the real window instead of giving a free pass.
    await page.getByRole("button", { name: "Sick or injured", exact: true }).click();
    await expect(page.getByTestId("talk-say")).toHaveText("Sorry you've been unwell.");
    await page.getByTestId("talk-answer").fill("Bad flu since Thursday, probably back Tuesday");
    await page.getByRole("button", { name: "Send", exact: true }).click();

    // OfferCard defaults to Private with 3 plans.
    await expect(page.getByTestId("talk-pause-offer")).toBeVisible();
    await expect(page.getByText("Pause 3 plans", { exact: true })).toBeVisible();
    await expect(page.getByTestId("talk-pause-visibility")).toContainText("Private");
    await expect(page.getByRole("button", { name: "Pause 3 plans privately", exact: true })).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `test-results/talk-pause-private-${theme}.png` });

    // Toggle to Public pause with editable short note.
    await page.getByTestId("talk-pause-visibility").click();
    await expect(page.getByTestId("talk-pause-visibility")).toContainText("Public pause");
    await expect(page.getByTestId("talk-pause-note")).toHaveValue("Sick");
    await expect(page.getByRole("button", { name: "Pause 3 plans publicly", exact: true })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/talk-pause-public-${theme}.png` });

    // Switch back to Private and accept -> sends visibility: "PRIVATE" and clears the Coach tab.
    await page.getByTestId("talk-pause-visibility").click();
    await page.getByRole("button", { name: "Pause 3 plans privately", exact: true }).click();
    await expect(page.getByTestId("talk-paused")).toContainText("Paused privately");

    const pauses = ((await (await request.get(`${API}/__state`)).json()).requests as any[]).filter(
      (r) => r.method === "POST" && r.path.endsWith("/pause"),
    );
    expect(pauses).toHaveLength(1);
    expect(pauses[0].body).toMatchObject({
      visibility: "PRIVATE",
      planIds: ["chinese", "gym", "meditate"],
    });

    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByTestId("coach-messages")).toBeVisible();
    await expect(page.getByRole("button", { name: checkinBatchRow })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("weak excuse on prolonged silence gets called out instead of a pause", async ({ page, request }) => {
  await request.post(`${API}/__reset`);
  await request.post(`${API}/__quiet-bundle`, { headers, data: {} });
  await page.goto("/coach");
  await page.getByRole("button", { name: checkinBatchRow }).click();
  await page.getByTestId("coach-item-not-lately").click();
  await page.getByRole("button", { name: "Sick or injured", exact: true }).click();
  await expect(page.getByTestId("talk-say")).toHaveText("Sorry you've been unwell.");
  await page.getByTestId("talk-answer").fill("just tired today");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByTestId("talk-say")).toHaveText("One tired day doesn't explain four quiet days.");
  await expect(page.getByTestId("talk-pause-offer")).toHaveCount(0);
  await expect(page.getByTestId("talk-answer")).toBeVisible();
});
