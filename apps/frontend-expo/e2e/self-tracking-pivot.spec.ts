import { test, expect } from "@playwright/test";

const API = "http://127.0.0.1:4317";
const OUT = "/Users/alramalho/.gemini/antigravity/brain/c7b402be-0a47-4714-801a-2e69e9591c36/scratch/main";

for (const theme of ["DARK", "LIGHT"] as const) {
  test(`restored Plans + Add tabs with polished Metrics, Coach MCP, and Profile (${theme})`, async ({ page, request }) => {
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

    // 1. Plans tab (restored clean Plans screen)
    await page.goto("/plans");
    await expect(page.getByTestId("plans-screen")).toBeVisible();
    await expect(page.getByTestId("nav-plans")).toBeVisible();
    await expect(page.getByTestId("nav-add")).toBeVisible();
    await expect(page.getByTestId("recent-activities-rail")).toHaveCount(0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/plans-restored-${theme}.png` });

    // 2. Add (Log Activity) tab in the center
    await page.getByTestId("nav-add").click();
    await expect(page.getByText("Log Activity", { exact: true })).toBeVisible();
    await expect(page.getByTestId("activity-card").first()).toBeVisible();
    await expect(page.getByTestId("voice-mic")).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/add-restored-${theme}.png` });

    // 3. Coach tab (inbox + BYO Coach MCP card at bottom)
    await page.getByTestId("nav-coach").click();
    await expect(page.getByTestId("coach-screen")).toBeVisible();
    await page.getByTestId("coach-mcp-card").scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/coach-mcp-${theme}.png` });

    // 4. Profile tab (verified badge + restored Check-ins & Health tiles)
    await page.getByTestId("nav-profile").click();
    await expect(page.getByTestId("profile-screen")).toBeVisible();
    await expect(page.getByTestId("profile-header")).toBeVisible();
    await expect(page.getByText("Check-ins", { exact: true })).toBeVisible();
    await expect(page.getByText("Health", { exact: true })).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/profile-restored-${theme}.png` });

    // 5. Metrics stack route opened from Profile -> Check-ins (with Back button, soft-shadow check-in card, default 3, Sleep card)
    await page.getByText("Check-ins", { exact: true }).click();
    await expect(page.getByTestId("metrics-screen")).toBeVisible();
    await expect(page.getByTestId("metrics-coach-banner")).toBeVisible();
    await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
    await expect(page.getByTestId("sleep-metric")).toBeVisible();
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${OUT}/metrics-stack-${theme}.png` });
  });
}
