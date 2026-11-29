// Captures the web reaction tray and the full emoji sheet in light and dark from the harness
// (vite.coach.config.ts on :5196), and checks + → search → pick reacts and lands in Recent.
// Run from apps/frontend-expo: node ../frontend-vite/e2e/coach/capture-reactions.mjs <outDir>
import { chromium, devices } from "@playwright/test";

const out = process.argv[2] ?? "reaction-screens";
const base = "http://127.0.0.1:5196/e2e/coach/?view=reactions";
const browser = await chromium.launch({ channel: "chrome" });
for (const theme of ["light", "dark"]) {
  const context = await browser.newContext({ ...devices["iPhone 13"], colorScheme: theme });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}&theme=${theme}`);
  const tray = page.getByTestId("reaction-tray");
  await tray.waitFor();
  await page.waitForTimeout(500);
  const labels = await tray.getByRole("button").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  if (labels.at(-1) !== "More emojis" || labels.length !== 4) throw new Error(`tray ${labels}`);
  await page.screenshot({ path: `${out}/web-reaction-tray-${theme}.png` });
  await tray.getByRole("button", { name: "More emojis" }).click();
  await page.getByText("Smileys", { exact: true }).waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/web-emoji-sheet-${theme}.png` });
  await page.getByLabel("Search emoji").fill("muscle");
  await page.waitForTimeout(200);
  const found = await page.getByRole("button", { name: /^React with / }).count();
  if (found !== 1) throw new Error(`search found ${found}`);
  await page.screenshot({ path: `${out}/web-emoji-search-${theme}.png` });
  await page.getByRole("button", { name: "React with flexed biceps" }).click();
  await page.waitForTimeout(500);
  const picked = await page.evaluate(() => window.__picked);
  if (JSON.stringify(picked) !== JSON.stringify(["💪"])) throw new Error(`picked ${JSON.stringify(picked)}`);
  if (!(await page.getByTestId("badges").getByText("💪 1").count())) throw new Error("no badge");
  await page.getByRole("button", { name: "React", exact: true }).click();
  await page.getByTestId("reaction-tray").getByRole("button", { name: "More emojis" }).click();
  await page.getByText("Recent", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Edit your reaction tray" }).click();
  await page.getByText("Customize reactions", { exact: true }).waitFor();
  if (errors.length) throw new Error(errors.join("\n"));
  await context.close();
}
await browser.close();
console.log("captured 6");
