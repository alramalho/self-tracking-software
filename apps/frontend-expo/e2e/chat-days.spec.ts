import { test, expect } from "@playwright/test";
const API = process.env.E2E_API_URL ?? "http://127.0.0.1:4317";

const daysAgo = (n: number, hour: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
};

test.beforeEach(async ({ request }) => {
  await request.post(`${API}/__reset`);
});

for (const theme of ["DARK", "LIGHT"])
  test(`thread days read Today, Yesterday, a weekday, then a date in ${theme}`, async ({ page, request }) => {
    await request.patch(`${API}/users/user`, {
      headers: { Authorization: "Bearer local-e2e-token" },
      data: { themeMode: theme },
    });
    await page.route("**/chats/coach-main/messages?**", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      const msg = (id: string, role: "USER" | "COACH", content: string, createdAt: string) => ({ id, chatId: "coach-main", role, status: "SENT", content, createdAt });
      body.messages = [
        msg("d10", "USER", "Started the Chinese plan today.", daysAgo(10, 9)),
        msg("d3", "USER", "Did an hour of conversation practice.", daysAgo(3, 20)),
        msg("d3c", "COACH", "That's substantial practice. Let's get it logged.", daysAgo(3, 20)),
        msg("d1", "USER", "Another hour and a half yesterday.", daysAgo(1, 21)),
        msg("d0", "COACH", "You kept up regular practice, so the next two weeks build on that rhythm.", daysAgo(0, 9)),
      ];
      await route.fulfill({ response, json: body });
    });
    await page.goto("/chat/coach-main");
    await expect(page.getByText("Today", { exact: true })).toBeVisible();
    await expect(page.getByText("Yesterday", { exact: true })).toBeVisible();
    const weekday = new Date(daysAgo(3, 12)).toLocaleDateString("en-US", { weekday: "long" });
    await expect(page.getByText(weekday, { exact: true })).toBeVisible();
    const old = new Date(daysAgo(10, 12));
    const oldLabel = `${old.getDate()} ${old.toLocaleDateString("en-US", { month: "short" })}`;
    await expect(page.getByText(new RegExp(`^${oldLabel}( \\d{4})?$`))).toBeAttached();
    await page.waitForTimeout(900);
    await page.screenshot({ path: `test-results/chat-days-${theme}.png` });
  });
