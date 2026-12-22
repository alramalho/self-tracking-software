import { test, expect } from "@playwright/test";

const API = "http://127.0.0.1:4317";
const OUT = "/Users/alramalho/.gemini/antigravity/brain/c7b402be-0a47-4714-801a-2e69e9591c36/scratch/main";

for (const theme of ["DARK", "LIGHT"] as const) {
  test(`self-tracking pivot on main (${theme})`, async ({ page, request }) => {
    await request.post(`${API}/__reset`);
    await request.post(`${API}/__profile-design`);
    await request.post(`${API}/__health`, {
      headers: { Authorization: "Bearer local-e2e-token" },
      data: {},
    });
    await request.patch(`${API}/users/user`, {
      headers: { Authorization: "Bearer local-e2e-token" },
      data: { themeMode: theme },
    });
    await page.setViewportSize({ width: 390, height: 844 });

    // 1. Track tab
    await page.goto("/plans");
    await expect(page.getByTestId("plans-screen")).toBeVisible();
    await expect(page.getByTestId("recent-activities-rail")).toBeVisible();
    await expect(page.getByTestId("quick-track-fab")).toBeVisible();
    await expect(page.getByTestId("voice-mic")).toHaveCount(0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/track-${theme}.png` });

    // 1b. Tap principal '+' button -> QuickTrackDrawer with Voice note top-level option & manual activities
    await page.getByTestId("quick-track-fab").click();
    await expect(page.getByTestId("quick-track-drawer")).toBeVisible();
    await expect(page.getByTestId("quick-track-voice-note")).toBeVisible();
    await expect(page.getByTestId("quick-track-checkin")).toBeVisible();
    await expect(page.getByTestId("quick-track-new-activity")).toBeVisible();
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${OUT}/quick-track-${theme}.png` });

    // 1c. Tapping a manual activity opens the manual Logger drawer
    await page.locator('[data-testid^="quick-track-activity-"]').first().click();
    await expect(page.getByTestId("activity-logging-drawer")).toBeVisible();
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByTestId("activity-logging-drawer")).toHaveCount(0);

    // 2. Metrics tab (Coach banner + 2-col metrics + inline Apple Health)
    await page.getByTestId("nav-metrics").click();
    await expect(page.getByTestId("metrics-screen")).toBeVisible();
    await expect(page.getByTestId("metrics-coach-banner")).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/metrics-${theme}.png` });

    // 2b. Check-in popup (4 preselected)
    await page.getByTestId("metrics-checkin-button").click();
    await expect(page.getByTestId("metrics-follow-up")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/checkin-${theme}.png` });
    await page.getByRole("button", { name: "Cancel" }).click();

    // 2c. Scrolled inline Body & Sleep (connected Sleep Score + 2x2 vitals)
    await expect(page.getByTestId("sleep-metric")).toBeVisible();
    await expect(page.getByTestId("health-vitals")).toBeVisible();
    await page.getByTestId("metrics-health-view").scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/metrics-health-${theme}.png` });

    // 3. Coach tab (origin/main inbox + BYO Coach MCP card at bottom)
    await page.getByTestId("nav-coach").click();
    await expect(page.getByTestId("coach-screen")).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/coach-${theme}.png` });
    await page.getByTestId("coach-mcp-card").scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/coach-mcp-${theme}.png` });

    // 4. Profile tab (verified level seal + Lottie fire/habit/lifestyle badges + real profile-pace + unified grid)
    await page.getByTestId("nav-profile").click();
    await expect(page.getByTestId("profile-screen")).toBeVisible();
    await expect(page.getByTestId("profile-header")).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/profile-${theme}.png` });

    // 5. Home tab (Soon / TwoWeeks card preserved)
    await page.getByTestId("nav-home").click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/home-${theme}.png` });
  });
}
