import { test, expect } from "@playwright/test";

const API = `http://127.0.0.1:${process.env.E2E_API_PORT || "4317"}`;
const headers = { Authorization: "Bearer local-e2e-token" };
const DRAFT_KEY = "tracking.so.pending-voice-log.v1";

/** Upcoming Saturday (or next Saturday if today is already Saturday). */
function upcomingSaturday(): string {
  const d = new Date();
  const diff = (6 - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + diff);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

for (const theme of ["DARK", "LIGHT"] as const) {
  test(`voice schedule constraint flow from Coach tab to Home two-week calendar in ${theme}`, async ({
    page,
    request,
  }) => {
    const saturday = upcomingSaturday();
    await request.post(`${API}/__reset`);
    await request.patch(`${API}/users/user`, { headers, data: { themeMode: theme } });
    await request.post(`${API}/__voice-schedule`, { headers, data: { unavailableDays: [], reprocessing: null } });

    const errors: string[] = [];
    page.on("pageerror", (e) => {
      if (!/play\(\) failed because the user didn't interact/i.test(e.message)) errors.push(e.message);
    });

    // Seed a pending voice note draft once so opening the Coach tab mic jumps straight into the Review sheet.
    const draft = {
      preview: {
        clientRequestId: "11111111-1111-4111-8111-111111111111",
        transcript: "Saturday I won't be here, I'll be flying by the way.",
        activities: [],
        metrics: [],
        note: {
          title: "Flying Saturday",
          text: "Saturday I won't be here, I'll be flying by the way.",
          date: saturday,
          confidence: 0.94,
        },
        unresolved: [],
        planMatches: [],
        scheduleConstraints: [
          {
            fromDate: saturday,
            toDate: saturday,
            label: "Flying",
            scope: "all_plans",
            planIds: [],
            confidence: 0.95,
            evidence: "Saturday I won't be here, I'll be flying",
            plans: [],
            impactCount: 3,
          },
        ],
      },
      selectedActivityKeys: [],
      selectedMetricKeys: [],
      selectedConstraintKeys: [`${saturday}-${saturday}-all_plans-`],
      selectedPlanId: null,
      savedAt: new Date().toISOString(),
    };

    await page.addInitScript(
      ({ key, value }) => {
        if (!window.sessionStorage.getItem("__voice_schedule_seeded")) {
          window.localStorage.setItem(key, value);
          window.sessionStorage.setItem("__voice_schedule_seeded", "1");
        }
      },
      { key: DRAFT_KEY, value: JSON.stringify(draft) },
    );

    // 1. Coach tab has the floating VoiceMicButton.
    await page.goto("/coach");
    const mic = page.getByTestId("voice-mic");
    await expect(mic).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/coach-voice-mic-${theme}.png` });

    // 2. Tap the Coach tab mic -> opens VoiceLogDrawer with the extracted Schedule adjustment card.
    await mic.click();
    await expect(page.getByTestId("voice-log-drawer")).toBeVisible();
    await expect(page.getByTestId("voice-log-schedule-constraints")).toBeVisible();
    await expect(page.getByTestId("voice-log-schedule-constraints")).toContainText("Unavailable · Flying");
    await expect(page.getByTestId("voice-log-schedule-constraints")).toContainText("All plans");
    await expect(page.getByTestId("voice-log-schedule-constraints")).toContainText("3 sessions rebalance");
    await page.waitForTimeout(350);
    await page.screenshot({ path: `test-results/voice-schedule-review-${theme}.png` });

    // 3. Save voice note -> commits the unavailable day, triggers reprocessing, and confirms in Helly's voice.
    await page.getByRole("button", { name: "Save voice note", exact: true }).click();
    await expect(page.getByTestId("voice-log-schedule-saved")).toBeVisible();
    await expect(page.getByTestId("voice-log-schedule-saved")).toContainText("rebalanced your week");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.getByTestId("coach-screen").getByTestId("coach-reprocessing-banner")).toBeVisible();

    // 4. Switch to Home tab -> "Soon" two-week calendar immediately reflects Saturday dashed & muted with "Flying" + reprocessing banner.
    await page.getByRole("tab", { name: "Home", exact: true }).click();
    await expect(page.getByTestId("home-todo").getByTestId("coach-reprocessing-banner")).toBeVisible();
    const satTile = page.getByTestId(`home-day-${saturday}`);
    await expect(satTile).toBeVisible();
    await expect(satTile).toContainText("Flying");

    // Tap Saturday -> detail card shows Unavailable · Flying + Clear action.
    await satTile.click();
    await expect(page.getByTestId("day-blocked-banner")).toBeVisible();
    await expect(page.getByTestId("day-blocked-banner")).toContainText("Unavailable · Flying");
    await expect(page.getByTestId("home-day-detail")).toContainText("rebalanced around this day");
    await page.waitForTimeout(350);
    await page.screenshot({ path: `test-results/home-blocked-day-${theme}.png` });

    // Clear the block -> Saturday returns to normal.
    await page.getByTestId("clear-unavailable-11111111-1111-4111-8111-111111111111:0").click();
    await expect(page.getByTestId("day-blocked-banner")).toHaveCount(0);

    expect(errors).toEqual([]);
  });
}
