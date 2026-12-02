import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const API = `http://127.0.0.1:${process.env.E2E_API_PORT || "4317"}`;
const output = path.resolve(process.env.SCREENSHOT_DIR || "../../docs/reviews/at-risk-plans");

for (const theme of ["LIGHT", "DARK"]) {
  test(`at-risk, off-track, creation-week grace, and batched coach warnings in ${theme}`, async ({ page, request }) => {
    test.setTimeout(120000);
    await request.post(`${API}/__reset`);
    await request.post(`${API}/__at-risk-plans`, { data: { theme } });
    mkdirSync(output, { recursive: true });
    const suffix = theme.toLowerCase();

    // 1. Home: Soon card shows orange warning on Run & Meditate, red cross on Gym, and neutral flame on brand-new Chinese.
    await page.goto("/");
    const summary = page.getByTestId("home-progress");
    await expect(summary).toBeVisible();
    await expect(page.getByTestId("home-progress-status-p-run-at_risk")).toBeVisible();
    await expect(page.getByTestId("home-progress-status-p-calm-at_risk")).toBeVisible();
    await expect(page.getByTestId("home-progress-status-p-gym-off_track")).toBeVisible();
    await expect(page.getByTestId("home-progress-status-p-zh-on_track")).toBeVisible();
    await summary.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(output, `home-${suffix}.png`) });

    // 2. Plans tab: PlanTile grid shows corner orange/red icons + progress strip matches.
    await page.goto("/plans");
    await expect(page.getByTestId("plans-screen")).toBeVisible();
    await expect(page.getByTestId("plan-tile-status-p-run-at_risk")).toBeVisible();
    await expect(page.getByTestId("plan-tile-status-p-calm-at_risk")).toBeVisible();
    await expect(page.getByTestId("plan-tile-status-p-gym-off_track")).toBeVisible();
    await expect(page.getByTestId("plan-tile-status-p-zh-at_risk")).toHaveCount(0);
    await expect(page.getByTestId("plan-tile-status-p-zh-off_track")).toHaveCount(0);
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(output, `plans-${suffix}.png`) });

    // 3. Coach tab: multiple at-risk plans batch into ONE calm item, plus the auto-paused inactivity notice.
    await page.goto("/coach");
    await expect(page.getByTestId("coach-screen")).toBeVisible();
    const batchRow = page.locator('[data-testid^="coach-item-at-risk-batch:"]');
    await expect(batchRow).toBeVisible();
    await expect(batchRow).toContainText("2 plans are at risk this week");
    const pausedRow = page.getByTestId("coach-item-inactivity:paused:p-guitar:2026-11-29");
    await expect(pausedRow).toBeVisible();
    await expect(pausedRow).toContainText("Paused Guitar");
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(output, `coach-${suffix}.png`) });

    // 4. Open batched at-risk drawer: shows coach face, curated motivation note, and the two plans.
    await batchRow.click();
    await expect(page.getByTestId("coach-motivation-note")).toBeVisible();
    await expect(page.getByTestId("coach-batch-plan-p-run")).toBeVisible();
    await expect(page.getByTestId("coach-batch-plan-p-calm")).toBeVisible();
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(output, `coach-drawer-${suffix}.png`) });
  });
}
