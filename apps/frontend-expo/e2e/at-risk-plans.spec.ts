import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const API = `http://127.0.0.1:${process.env.E2E_API_PORT || "4317"}`;
const output = path.resolve(process.env.SCREENSHOT_DIR || "../../docs/reviews/at-risk-plans");

for (const theme of ["LIGHT", "DARK"]) {
  test(`at-risk, off-track, fire emoji, Plan Coach banner, and Coach fire row in ${theme}`, async ({ page, request }) => {
    test.setTimeout(120000);
    await request.post(`${API}/__reset`);
    await request.post(`${API}/__at-risk-plans`, { data: { theme } });
    mkdirSync(output, { recursive: true });
    const suffix = theme.toLowerCase();

    // 1. Home: Soon card shows orange warning on Run & Meditate, red cross on Gym, and 🔥 emoji on brand-new Chinese.
    await page.goto("/");
    const summary = page.getByTestId("home-progress");
    await expect(summary).toBeVisible();
    await expect(page.getByTestId("home-progress-status-p-run-at_risk")).toBeVisible();
    await expect(page.getByTestId("home-progress-status-p-calm-at_risk")).toBeVisible();
    await expect(page.getByTestId("home-progress-status-p-gym-off_track")).toBeVisible();
    const chineseStatus = page.getByTestId("home-progress-status-p-zh-on_track");
    await expect(chineseStatus).toBeVisible();
    await expect(chineseStatus).toContainText("🔥");
    await summary.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(output, `home-${suffix}.png`) });

    // 2. Plans tab: PlanTile grid + inline Coach banner right above PlanProgressStrip.
    await page.goto("/plans");
    await expect(page.getByTestId("plans-screen")).toBeVisible();
    await expect(page.getByTestId("plan-tile-status-p-run-at_risk")).toBeVisible();
    await expect(page.getByTestId("plan-tile-status-p-calm-at_risk")).toBeVisible();
    await expect(page.getByTestId("plan-tile-status-p-gym-off_track")).toBeVisible();
    const banner = page.getByTestId("plan-coach-banner-at_risk");
    await expect(banner).toBeVisible();
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(output, `plans-${suffix}.png`) });

    // Tapping the Coach banner opens the warning drawer right in place (with Adjust with Helly option).
    await banner.click();
    await expect(page.getByTestId("coach-motivation-note")).toBeVisible();
    await expect(page.getByTestId("coach-at-risk-adjust")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(output, `plans-banner-drawer-${suffix}.png`) });
  });

  test(`Coach tab displays animated 🔥 row when all plans are on track in ${theme}`, async ({ page, request }) => {
    test.setTimeout(120000);
    await request.post(`${API}/__reset`);
    await request.post(`${API}/__at-risk-plans`, { data: { theme, allOnTrack: true } });
    mkdirSync(output, { recursive: true });
    const suffix = theme.toLowerCase();

    await page.goto("/coach");
    await expect(page.getByTestId("coach-screen")).toBeVisible();
    const fireRow = page.getByTestId("coach-fire-row");
    await expect(fireRow).toBeVisible();
    await expect(fireRow).toContainText("🔥");
    await expect(fireRow).toContainText("All plans on track");
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(output, `coach-fire-${suffix}.png`) });
  });
}
