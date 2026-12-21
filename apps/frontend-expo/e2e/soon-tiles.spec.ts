import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const API = `http://127.0.0.1:${process.env.E2E_API_PORT || "4317"}`;
const output = path.resolve(process.env.SCREENSHOT_DIR || "../../docs/reviews/soon-tiles");

for (const theme of ["LIGHT", "DARK"]) {
  test(`a busy day tile pairs bare icons on a row, then "+n", in ${theme}`, async ({ page, request }) => {
    test.setTimeout(120000);
    await request.post(`${API}/__reset`);
    await request.post(`${API}/__home-todo`, { data: { theme, withoutCoachNote: true, crowded: true } });

    await page.goto("/");
    const grid = page.getByTestId("home-todo");
    await expect(grid).toBeVisible();
    const scroller = page.getByTestId("home-day-weeks-scroller");
    await expect(scroller).toBeVisible();
    // Every day has Chinese practice, plus training, meditation and reading on some: up to four things.
    // The bare icons (open slots, done) pair up on a row, so all four fit and nothing hides behind "+n".
    const tiles = page.locator('[data-testid^="home-day-2"]');
    expect(await tiles.count()).toBeGreaterThanOrEqual(14);
    // Exactly two complete week rows (14 tiles) sit inside the scroller viewport with no half-clipped rows.
    const visibleCount = await scroller.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll('[data-testid^="home-day-2"]')).filter((tile) => {
        const r = tile.getBoundingClientRect();
        return r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
      }).length;
    });
    expect(visibleCount).toBe(14);
    const texts = await tiles.allInnerTexts();
    expect(texts.filter((text) => text.includes("+"))).toEqual([]);
    const today = tiles.filter({ hasText: "35" }).first();
    await expect(today).toContainText("🧘");
    await expect(today).toContainText("📚");
    const heights = await tiles.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(Math.max(...heights)).toBeLessThan(115);

    mkdirSync(output, { recursive: true });
    await page.getByTestId("home-day-detail").evaluate((el) => el.scrollIntoView({ block: "end" }));
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(output, `soon-${theme.toLowerCase()}.png`) });
  });
}
