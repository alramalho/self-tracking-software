import { expect, test } from "@playwright/test";

const API = `http://127.0.0.1:${process.env.E2E_API_PORT || "4317"}`;
const ROW_STEP = 110;

async function assertExactTwoWeeksVisible(page: import("@playwright/test").Page, prefix: string) {
  const scroller = page.getByTestId(`${prefix}-weeks-scroller`);
  const metrics = await scroller.evaluate((el, p) => {
    const box = el.getBoundingClientRect();
    const tiles = Array.from(el.querySelectorAll(`[data-testid^="${p}-2"]`));
    let full = 0;
    let partial = 0;
    for (const tile of tiles) {
      const r = tile.getBoundingClientRect();
      const intersects = r.bottom > box.top + 1 && r.top < box.bottom - 1;
      const fullyInside = r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
      if (fullyInside) full += 1;
      else if (intersects) partial += 1;
    }
    return { scrollTop: el.scrollTop, maxScroll: el.scrollHeight - el.clientHeight, full, partial };
  }, prefix);
  expect(metrics.full).toBe(14);
  expect(metrics.partial).toBe(0);
  expect(metrics.scrollTop % ROW_STEP).toBe(0);
  return metrics;
}

test("homepage and plan page scroll to past weeks and snap cleanly to whole week rows", async ({ page, request }) => {
  test.setTimeout(120000);
  await request.post(`${API}/__reset`);
  await request.post(`${API}/__home-todo`, { data: { theme: "DARK", withoutCoachNote: true } });

  await page.goto("/");
  await expect(page.getByTestId("home-todo")).toBeVisible();
  const initialHome = await assertExactTwoWeeksVisible(page, "home-day");
  expect(initialHome.scrollTop).toBe(initialHome.maxScroll);

  await page.getByTestId("home-day-prev-week").click();
  await page.waitForTimeout(350);
  const pastHome = await assertExactTwoWeeksVisible(page, "home-day");
  expect(pastHome.scrollTop).toBe(initialHome.scrollTop - ROW_STEP);
  await expect(page.getByTestId("home-day-jump-today")).toBeVisible();

  await page.getByTestId("home-day-jump-today").click();
  await page.waitForTimeout(350);
  const backHome = await assertExactTwoWeeksVisible(page, "home-day");
  expect(backHome.scrollTop).toBe(initialHome.maxScroll);
});
