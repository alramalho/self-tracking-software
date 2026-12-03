import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const API = `http://127.0.0.1:${process.env.E2E_API_PORT || "4317"}`;

async function installFakeMicrophone(page: Page) {
  await page.addInitScript(() => {
    const track = {
      stop() {},
      getSettings() {
        return { deviceId: "fake-microphone" };
      },
    };
    const stream = {
      getTracks: () => [track],
      getAudioTracks: () => [track],
    };
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => stream,
        enumerateDevices: async () => [
          { kind: "audioinput", deviceId: "fake-microphone", label: "Fake microphone" },
        ],
        addEventListener() {},
        removeEventListener() {},
      },
    });

    class FakeMediaRecorder {
      static isTypeSupported() {
        return true;
      }

      state = "inactive";
      private listeners = new Map<string, Array<(event: any) => void>>();

      constructor(_stream: unknown, _options?: unknown) {}

      addEventListener(name: string, listener: (event: any) => void) {
        this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
      }

      start() {
        this.state = "recording";
        this.emit("start", {});
      }

      stop() {
        this.state = "inactive";
        this.emit("stop", {});
        this.emit("dataavailable", {
          data: new Blob(["fake voice recording"], { type: "audio/webm" }),
        });
      }

      private emit(name: string, event: any) {
        for (const listener of this.listeners.get(name) ?? []) listener(event);
      }
    }

    Object.assign(window, { MediaRecorder: FakeMediaRecorder });
  });
}

for (const theme of ["DARK", "LIGHT"]) {
  test(`visual voice note review with only unresolved items (${theme})`, async ({
    page,
    request,
  }) => {
    await installFakeMicrophone(page);
    await request.post(`${API}/__reset`);
    await request.patch(`${API}/users/user`, {
      headers: { Authorization: "Bearer local-e2e-token" },
      data: { themeMode: theme, themeBaseColor: "AMBER" },
    });

    const transcript =
      "I think it was Sunday and Monday because I did do Chinese practice and meditation.";
    const date = new Date().toISOString().slice(0, 10);

    await page.route("**/activities", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const response = await route.fetch();
      const existing = await response.json();
      await route.fulfill({
        json: [
          ...existing,
          { id: "chinese", title: "Chinese practice", emoji: "🇨🇳", measure: "minutes" },
          { id: "meditation", title: "Meditation", emoji: "🧘", measure: "minutes" },
        ],
      });
    });

    await page.route("**/voice-logs/preview", async (route) => {
      const clientRequestId =
        /name="client_request_id"\r\n\r\n([^\r]+)/.exec(
          route.request().postData() ?? "",
        )?.[1] ?? "req-visual-1";
      await route.fulfill({
        json: {
          clientRequestId,
          transcript,
          transcriptModel: "gpt-4o-mini-transcribe",
          transcriptLanguage: "en",
          activities: [],
          metrics: [],
          note: { title: "Voice note", text: transcript, date, confidence: 0.9 },
          unresolved: [
            {
              text: "Chinese practice on Sunday and Monday in the past week",
              reason:
                "It's unclear whether these are days you did or didn't do Chinese practice, and no duration was given; this activity is measured in minutes.",
            },
            {
              text: "Meditation on Sunday and Monday in the past week",
              reason:
                "It's unclear whether these are days you did or didn't meditate, and no duration was given; this activity is measured in minutes.",
            },
          ],
          planMatches: [],
        },
      });
    });

    await page.goto("/add");
    await page.getByTestId("voice-mic").click();
    const drawer = page.getByTestId("voice-log-drawer");
    await drawer.getByRole("button", { name: "Stop recording", exact: true }).click();
    await expect(drawer.getByTestId("voice-log-review")).toBeVisible();
    // Empty "What I extracted" is hidden.
    await expect(drawer.getByTestId("voice-log-extracted")).toHaveCount(0);
    // Compact private note pill is shown instead of a tall card.
    await expect(drawer.getByTestId("voice-log-private-note")).toContainText("Private note · saved for");
    // Visual unresolved rows show concise pills without the boilerplate paragraph.
    await expect(drawer.getByTestId("voice-log-not-included")).toBeVisible();
    await expect(drawer.getByText("We left these out because they were not clear enough to log.")).toHaveCount(0);
    await expect(drawer.getByText("Need minutes").first()).toBeVisible();
    await expect(drawer.getByText("Unclear if done").first()).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/voice-visual-unresolved-${theme}.png` });

    // Tapping an unresolved card reveals full details on demand.
    await drawer.getByRole("button", { name: /Chinese practice/ }).click();
    await expect(drawer.getByText(/no duration was given/i)).toBeVisible();
    await page.screenshot({ path: `test-results/voice-visual-unresolved-expanded-${theme}.png` });
  });

  test(`offline mode disables coach and voice recording cleanly (${theme})`, async ({
    page,
    request,
  }) => {
    await request.post(`${API}/__reset`);
    await request.patch(`${API}/users/user`, {
      headers: { Authorization: "Bearer local-e2e-token" },
      data: { themeMode: theme, themeBaseColor: "AMBER" },
    });

    // Warm the cache online first.
    await page.goto("/");
    await expect(page.getByTestId("home-feed")).toBeVisible();
    await page.getByRole("tab", { name: "Add" }).click();
    await expect(page.getByTestId("activity-card").first()).toBeVisible();

    // Simulate losing connection to the API while the local app bundle stays running.
    await page.route(`${API}/**`, (route) => route.abort("internetdisconnected"));
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));

    await expect(page.getByText("Offline · logs save on this phone and sync later")).toBeVisible();
    await page.getByTestId("voice-mic").click();
    await expect(page.getByTestId("voice-log-offline")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/voice-log-offline-${theme}.png` });
    await page.getByRole("button", { name: "Log manually instead" }).click();
    await expect(page.getByTestId("voice-log-drawer")).toBeHidden();

    await page.getByRole("tab", { name: "Coach" }).click();
    await expect(page.getByTestId("coach-offline-card")).toBeVisible();
    await expect(page.getByTestId("coach-messages")).toHaveCount(0);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/coach-offline-${theme}.png` });

    await page.getByRole("tab", { name: "Home" }).click();
    await expect(page.getByTestId("offline-banner").first()).toBeVisible();
    await expect(page.getByTestId("home-feed")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/home-offline-${theme}.png` });
  });
}
