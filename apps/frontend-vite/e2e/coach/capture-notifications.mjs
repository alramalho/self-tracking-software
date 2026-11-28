// Captures the web Notifications list in light and dark from the harness (vite.coach.config.ts on :5196),
// and checks opening it marks the unread ones seen. Run from apps/frontend-expo: node ../frontend-vite/e2e/coach/capture-notifications.mjs <outDir>
import { chromium, devices } from "@playwright/test";

const out = process.argv[2] ?? "notification-screens";
const base = "http://127.0.0.1:5196/e2e/coach/?view=notifications";
const browser = await chromium.launch({ channel: "chrome" });
for (const theme of ["light", "dark"]) {
  const context = await browser.newContext({ ...devices["iPhone 13"], colorScheme: theme, reducedMotion: "reduce" });
  for (const inbox of ["full", "empty"]) {
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${base}&theme=${theme}&inbox=${inbox}`);
    await page.waitForTimeout(1500);
    if (inbox === "full") {
      const marked = await page.evaluate(() => window.__requests.find((r) => r.url === "/notifications/mark-notifications-opened")?.body.notification_ids);
      if (JSON.stringify(marked) !== JSON.stringify(["n-reaction", "n-photo"])) throw new Error(`marked ${JSON.stringify(marked)}`);
      if (await page.getByText("Dismissed notice").count()) throw new Error("dismissed notice shown");
    } else if (!(await page.getByText("You're all caught up").count())) throw new Error("no empty state");
    if (errors.length) throw new Error(errors.join("\n"));
    await page.screenshot({ path: `${out}/web-notifications-${inbox}-${theme}.png` });
    await page.close();
  }
  await context.close();
}
await browser.close();
console.log("captured 4");
