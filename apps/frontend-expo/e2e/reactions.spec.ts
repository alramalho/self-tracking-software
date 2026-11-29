import { test, expect } from "@playwright/test";
const API = `http://127.0.0.1:${process.env.E2E_API_PORT || "4317"}`;

for (const theme of ["DARK", "LIGHT"]) {
  test(`reaction island stays anchored and adds/removes the joint reaction in ${theme}`, async ({
    page,
    request,
  }) => {
    await request.post(`${API}/__reset`);
    await request.patch(`${API}/users/user`, {
      headers: { Authorization: "Bearer local-e2e-token" },
      data: { themeMode: theme },
    });
    await request.post(`${API}/__timeline-design`);
    await page.goto("/?activityEntryId=joint-b");
    const card = page.getByTestId("feed-card");
    const trigger = card.getByRole("button", { name: "React", exact: true });
    await trigger.scrollIntoViewIfNeeded();
    const before = await trigger.boundingBox();
    await trigger.click();
    const picker = page.getByTestId("reaction-picker");
    await expect(picker).toBeVisible();
    await expect(picker.getByRole("button")).toHaveText([
      "🔥",
      "🚀",
      "♥️",
      "😂",
      "😮‍💨",
      "🍑",
      "",
    ]);
    await picker.getByRole("button", { name: "More emojis" }).click();
    await page.getByRole("button", { name: "Edit your reaction tray" }).click();
    await expect(
      page.getByText("Customize reactions", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Remove 🔥" }).click();
    await page.getByRole("button", { name: "Open emoji picker" }).click();
    await page.getByRole("button", { name: "Choose 😀" }).click();
    await expect(page.getByLabel("Add a reaction emoji")).toHaveValue("😀");
    await page.getByLabel("Add a reaction emoji").fill("😀😀");
    await expect(page.getByLabel("Add a reaction emoji")).toHaveValue("😀");
    await page.getByLabel("Add a reaction emoji").pressSequentially("😀");
    await expect(page.getByLabel("Add a reaction emoji")).toHaveValue("😀");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("button", { name: "Remove 😀" })).toBeVisible();
    await page.getByRole("button", { name: "Close Customize reactions" }).click();
    await expect(picker).not.toBeVisible();
    await trigger.click();
    await expect(picker).toBeVisible();
    await page.waitForTimeout(500); // let the tray finish springing in
    const island = (await picker.boundingBox())!;
    expect(island.height).toBe(48);
    expect(island.width).toBe(284);
    expect(island.y + island.height).toBeLessThanOrEqual(before!.y);
    expect(
      Math.abs(island.x + island.width - before!.x - before!.width),
    ).toBeLessThan(2);
    expect(island.x).toBeGreaterThanOrEqual(8);
    await page.screenshot({
      path: `test-results/reaction-island-${theme.toLowerCase()}.png`,
    });
    await page
      .getByTestId("reaction-picker-backdrop")
      .click({ position: { x: 8, y: 8 } });
    await expect(picker).not.toBeVisible();
    let state = await (await request.get(`${API}/__state`)).json();
    expect(
      state.requests.filter((r: any) => r.path.endsWith("modify-reactions")),
    ).toHaveLength(0);
    await trigger.click();
    await picker.getByRole("button", { name: "🔥", exact: true }).click();
    await expect(picker).not.toBeVisible();
    await expect(
      card.getByRole("button", { name: "🔥 2", exact: true }),
    ).toBeVisible();
    await trigger.click();
    await picker.getByRole("button", { name: "🔥", exact: true }).click();
    await expect(picker).not.toBeVisible();
    await expect(
      card.getByRole("button", { name: "🔥 1", exact: true }),
    ).toBeVisible();
    state = await (await request.get(`${API}/__state`)).json();
    const mutations = state.requests.filter((r: any) =>
      r.path.endsWith("modify-reactions"),
    );
    expect(mutations.map((r: any) => r.path)).toEqual([
      "/activities/activity-entries/joint-b/modify-reactions",
      "/activities/activity-entries/joint-b/modify-reactions",
    ]);
    expect(mutations.map((r: any) => r.body.reactions[0].operation)).toEqual([
      "add",
      "remove",
    ]);
  });
}

test("narrow picker stays on screen and retries a failed reaction without a drawer", async ({
  page,
  request,
}) => {
  await request.post(`${API}/__reset`);
  await request.post(`${API}/__timeline-design`);
  await page.setViewportSize({ width: 260, height: 844 });
  await page.goto("/?activityEntryId=joint-b");
  const trigger = page.getByRole("button", { name: "React", exact: true });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const picker = page.getByTestId("reaction-picker");
  await expect(picker).toBeVisible();
  await page.waitForTimeout(500); // let the tray finish springing in
  const bounds = (await picker.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(8);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(252);
  for (const button of await picker.getByRole("button").all()) {
    const buttonBounds = (await button.boundingBox())!;
    expect(buttonBounds.x).toBeGreaterThanOrEqual(bounds.x);
    expect(buttonBounds.x + buttonBounds.width).toBeLessThanOrEqual(bounds.x + bounds.width);
    expect(buttonBounds.y + buttonBounds.height).toBeLessThanOrEqual(bounds.y + bounds.height + 1);
  }
  await page.route(
    "**/activities/activity-entries/joint-b/modify-reactions",
    (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ message: "Please try again" }),
      }),
    { times: 1 },
  );
  const card = page.getByTestId("feed-card");
  await picker.getByRole("button", { name: "🔥", exact: true }).click();
  await expect(picker).not.toBeVisible();
  // The failed save undoes the reaction it showed.
  await expect(card.getByRole("button", { name: "🔥 1", exact: true })).toBeVisible();
  await trigger.click();
  await picker.getByRole("button", { name: "🔥", exact: true }).click();
  await expect(card.getByRole("button", { name: "🔥 2", exact: true })).toBeVisible();
  await trigger.click();
  await expect(picker).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).not.toBeVisible();
});

test("custom reactions save and appear in the next reaction tray", async ({ page, request }) => {
  await request.post(`${API}/__reset`);
  await request.post(`${API}/__timeline-design`);
  await page.goto("/?activityEntryId=joint-b");
  const trigger = page.getByTestId("feed-card").getByRole("button", { name: "React", exact: true });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  await page.getByRole("button", { name: "More emojis" }).click();
  await page.getByRole("button", { name: "Edit your reaction tray" }).click();
  await page.getByRole("button", { name: "Remove 🔥" }).click();
  const input = page.getByLabel("Add a reaction emoji");
  await input.fill("👍🏽👍🏽");
  await expect(input).toHaveValue("👍🏽");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("button", { name: "Save reactions" }).click();
  await expect(page.getByText("Customize reactions", { exact: true })).not.toBeVisible();
  await trigger.click();
  const picker = page.getByTestId("reaction-picker");
  await expect(picker.getByRole("button", { name: "👍🏽", exact: true })).toBeVisible();
  await expect(picker.getByRole("button", { name: "🔥", exact: true })).toHaveCount(0);
  const state = await (await request.get(`${API}/__state`)).json();
  expect(state.user.reactionEmojis).toEqual(["🚀", "♥️", "😂", "😮‍💨", "🍑", "👍🏽"]);
});

for (const theme of ["DARK", "LIGHT"]) {
  test(`people in a joint activity can react to each other on a photo card in ${theme}`, async ({
    page,
    request,
  }) => {
    await request.post(`${API}/__reset`);
    await request.patch(`${API}/users/user`, {
      headers: { Authorization: "Bearer local-e2e-token" },
      data: { themeMode: theme },
    });
    await request.post(`${API}/__timeline-design`, { data: { mineFirst: true } });
    await page.goto("/?activityEntryId=joint-a");
    const card = page.getByTestId("feed-card");
    await expect(card.getByText("JOINT ACTIVITY", { exact: true })).toBeVisible();
    const trigger = card.getByRole("button", { name: "React", exact: true });
    await expect(trigger).toBeVisible();
    await trigger.click();
    await page
      .getByTestId("reaction-picker")
      .getByRole("button", { name: "🍑", exact: true })
      .click();
    await expect(card.getByRole("button", { name: "🍑 1", exact: true })).toBeVisible();
    await page.screenshot({ path: `test-results/joint-reaction-${theme.toLowerCase()}.png` });
    await trigger.click();
    await page
      .getByTestId("reaction-picker")
      .getByRole("button", { name: "🍑", exact: true })
      .click();
    await expect(card.getByRole("button", { name: "🍑 1", exact: true })).toHaveCount(0);
    const state = await (await request.get(`${API}/__state`)).json();
    expect(
      state.requests
        .filter((r: any) => r.path.endsWith("modify-reactions"))
        .map((r: any) => [r.path, r.body.reactions[0].operation]),
    ).toEqual([
      ["/activities/activity-entries/joint-b/modify-reactions", "add"],
      ["/activities/activity-entries/joint-b/modify-reactions", "remove"],
    ]);
  });
}

for (const theme of ["DARK", "LIGHT"]) {
  test(`any emoji from the full list shows on the card before the server answers in ${theme}`, async ({
    page,
    request,
  }) => {
    await request.post(`${API}/__reset`);
    await request.patch(`${API}/users/user`, {
      headers: { Authorization: "Bearer local-e2e-token" },
      data: { themeMode: theme },
    });
    await request.post(`${API}/__timeline-design`);
    await page.goto("/?activityEntryId=joint-b");
    const card = page.getByTestId("feed-card");
    const trigger = card.getByRole("button", { name: "React", exact: true });
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    await page.screenshot({ path: `test-results/reaction-tray-${theme.toLowerCase()}.png` });
    await page.getByTestId("reaction-picker").getByRole("button", { name: "More emojis" }).click();
    const panel = page.getByTestId("emoji-panel");
    await expect(panel.getByText("Smileys", { exact: true })).toBeVisible();
    await expect(panel.getByText("Recent", { exact: true })).toHaveCount(0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/emoji-panel-${theme.toLowerCase()}.png` });
    await panel.getByLabel("Search emoji").fill("muscle");
    await expect(panel.getByRole("button", { name: /^React with / })).toHaveCount(1);

    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(
      "**/activities/activity-entries/joint-b/modify-reactions",
      async (route) => {
        await held;
        await route.continue();
      },
      { times: 1 },
    );
    await panel.getByRole("button", { name: "React with flexed biceps" }).click();
    await expect(panel).not.toBeVisible();
    // Shown while the save is still held back.
    await expect(card.getByRole("button", { name: "💪 1", exact: true })).toBeVisible();
    release();
    await expect.poll(async () => {
      const state = await (await request.get(`${API}/__state`)).json();
      return state.requests
        .filter((r: any) => r.path.endsWith("modify-reactions"))
        .map((r: any) => [r.body.reactions[0].emoji, r.body.reactions[0].operation]);
    }).toEqual([["💪", "add"]]);
    await expect(card.getByRole("button", { name: "💪 1", exact: true })).toBeVisible();

    await trigger.click();
    await page.getByTestId("reaction-picker").getByRole("button", { name: "More emojis" }).click();
    await expect(panel.getByText("Recent", { exact: true })).toBeVisible();
    await expect(panel.getByRole("button", { name: "React with flexed biceps" })).toHaveCount(2);
    await panel.getByLabel("Search emoji").fill("zzzqq");
    await expect(panel.getByText("No emoji for “zzzqq”")).toBeVisible();
    await panel.getByRole("button", { name: "Close emoji list" }).last().click();
    await expect(panel).not.toBeVisible();
  });
}
