# Build on the Mac, install from a link

## Default workflow

The user primarily works from their iPhone. Build native release IPAs on their Mac and give them a Safari installation link. The phone needs neither a cable, the Mac's Wi-Fi, nor a running Metro server. The Mac must be awake and reachable while building/uploading; once hosted, downloads and the installed app run independently of it.

Prefer local EAS builds. Do not silently consume cloud quota, purchase a plan, submit to stores, or publish OTA updates. `build:iphone:cloud` is an explicit alternative when requested. The build workflow does not deploy the backend or Vite/Capacitor. Build 17 also required a separately verified backend change, documented below.

From the repository root:

```sh
pnpm --filter frontend-expo build:iphone:check
AWS_PROFILE=default pnpm --filter frontend-expo build:iphone
```

The second command builds, verifies, uploads and prints an install link using the working AWS CLI `default` profile. It does not read backend secrets. The old backend `.env` AWS key is invalid; do not use it. `IPHONE_STORAGE_ENV_FILE` remains an optional explicit alternative for a valid AWS key pair, but is not needed on this Mac.

To separate compilation from hosting:

```sh
pnpm --filter frontend-expo build:iphone:local
pnpm --filter frontend-expo build:iphone:publish /absolute/path/to/new-build.ipa
```

`build:iphone:package /absolute/path/to/app.ipa` verifies an existing IPA and writes an **offline installer preview** with deliberately invalid URLs. It does not upload or produce an installable link. It must not be described as a fresh release.

Scripts live in `scripts/iphone/`. All generated artifacts, environment config, verification reports and signed links live in ignored `.release/`, also excluded by the repository's `.easignore`. Never commit those outputs.

## One-time setup

1. Install Xcode **26.4 or later** for Expo SDK 57. Set `DEVELOPER_DIR` to its `Contents/Developer` directory. The script selects `/Applications/Xcode.app/Contents/Developer` when the environment points only to Command Line Tools. Complete Xcode's first launch/license/component installation. Also run `xcodebuild -downloadPlatform iOS` for the selected Xcode: a version check alone can pass while the iOS platform remains unavailable to archive builds. Do not patch Expo dependencies to compensate for old Xcode.
2. Have Node, pnpm, CocoaPods, Fastlane, Python 3, OpenSSL and AWS CLI available. Authenticate with EAS CLI 24.0.0. Local EAS builds still contact Expo for project metadata, remote build numbers and managed signing credentials, but consume no cloud build quota.
3. Put the two production public values in `.release/production.env.json` (mode 600). This file was populated on this Mac from the previously verified release environment, so it no longer depends on a temporary file. On another Mac supply `IPHONE_ENV_FILE=/absolute/path/to/file.json` or recreate it from EAS's production environment:

   ```json
   {
     "EXPO_PUBLIC_BACKEND_URL": "https://api.tracking.so",
     "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY": "pk_live_REPLACE_WITH_EXISTING_PUBLIC_KEY"
   }
   ```

   Never use the Vite `.env` fallback for a release: it may contain localhost/test Clerk configuration. The wrapper whitelists these two values, disables Expo dotenv loading, removes fixture auth, and verifies the actual IPA values after compilation.
4. Use the private S3 bucket `alramalho-native-builds-854257060653`, region `eu-central-1`, prefix `tracking-so/ios`, created and verified September 13, 2026. All four S3 Public Access Block flags are enabled. The uploader reads the flags before upload and never changes policy. The existing production media bucket was left unchanged. Use `IPHONE_BUCKET`/`IPHONE_REGION` only for a deliberately selected alternative. The working credentials are in AWS CLI profile `default`; `codex-admin` currently needs reauthentication. Credentials need `s3:GetBucketPublicAccessBlock`, `s3:PutObject` and `s3:GetObject` on the chosen bucket/prefix.

The upload creates a unique directory containing the IPA, `manifest.plist` and `index.html`. S3 supplies trusted HTTPS. All three URLs are presigned; default expiry is seven days (`IPHONE_LINK_TTL`, 60–604800 seconds). Temporary AWS credentials can expire earlier. Object expiry is separate: uploaded objects remain until removed or covered by an existing storage lifecycle rule. This uses normal storage/transfer billing, not Expo build credits. No bucket policies or lifecycle rules are modified by the script.

## Packaging rule: always build with the root `.easignore`

EAS uses `.easignore` when present and otherwise falls back to `.gitignore`. `apps/frontend-expo/.gitignore` used to ignore `ios/` everywhere, which also removed `modules/*/ios` (the TrackingWatch, TrackingHealth and TrackingMap Swift sources). A preserved release source without the root `.easignore` therefore built an app with none of our native modules, and it aborted 0.5 s after launch with `Cannot find native module 'TrackingWatch'`. Builds 162 and 164 were packaged this way; 165 is not. The ignore rule is now `/ios/`. Before uploading, check the build's `ios/Podfile.lock` lists `TrackingWatch`, `TrackingHealth` and `TrackingMap`.

The same file lists each shared `packages/prisma` module the app imports. When the app starts importing a new `@tsw/prisma/<module>`, add `!/packages/prisma/<module>` there, or the EAS bundle step fails with "Unable to resolve module". Build 216 failed this way on `activity-duplicates.ts`, and a build 220 attempt on `home-todo`. Hand-built releases (218–220) compile the worktree directly and do not catch it.


## TestFlight build 294 — Profile tab returns to you, November 29, 2026

- Main `249249e7` (293 plus this): someone else's profile now always opens on top of your own in the Profile tab (`openProfile`/`openRoute` in `src/core/navigation.ts` push with `withAnchor`, profile stack `unstable_settings.anchor = "index"`), so tapping Profile again pops back to you even when the tab was first opened on them; Home → Profile still returns to where you were. Someone else's profile list now uses automatic content insets, so the last card scrolls clear of the floating tab bar.
- **Checks:** Expo typecheck (only the existing `e2e/server.ts` error). Fixture Debug simulator (iOS 26.3, the 21 Nov dev client with Metro from this commit): Search → Sam → Profile tab goes to Alex, from a fresh launch and after visiting Profile; Home → Profile returns to Sam; Sam's last card ends above the tab bar (`docs/reviews/profile-tab-nav/`). Light only (fixture account pins light). Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-249249e7/tracking.so.ipa` in worktree `tracking-profile-tab-nav` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-249249e7/` after). IPA SHA-256 `d0a7a37be5ba73b3de460f83f89472ff6c71242fa65ac63ca0b5148a6d99ca91`, build 294, no e2e token, production API. Delivery `1843fd7a-da4c-47a2-8899-7a62428abe14` (altool crashed after "UPLOAD SUCCEEDED"). VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING.

## TestFlight build 321 — restore classic Plans and Log tabs while keeping Metrics, Sleep, MCP, and progress sync, December 29, 2026

- **What changed** (main `5501e5e0`, superseding TestFlight build 320 `c9a98456-714b-4cbe-8149-face3ebd04db` / `177452eb`):
  - **Restored classic 5-tab bar & Plans/Log screens (`(tabs)/_layout*.tsx`, `(tabs)/add.tsx`, `PlansScreen.tsx`, `LogScreen.tsx`, `ProfileScreen.tsx`, `metrics.tsx`)**: reverted the `Track` + center `Metrics` tab experiment back to `Home | Plans | Add | Coach | Profile`, restored the original `Plans` and `Log Activity` (`Add`) screens, restored the 2-up `Check-ins` and `Health` private tiles on `Profile`, and restored the `Back` chevron on `/metrics`.
  - **Retained from `177452eb`**: live weekly plan progress bar sync across iPhone (`PlanProgressStrip.tsx`), web (`PlanRendererv2.tsx`, `PlanProgressCard.tsx`), and backend Apple Health / Garmin workout reconciliation (`progressCalculatedAt: null`); elevated soft-shadow Metrics check-in card + horizontal selector pills + real `+ Add metric` (`POST /metrics`) + check-in default `3` (`MetricLogger.tsx`) + compact indigo `Sleep Score` summary card (tap for full breakdown) & 2×2 vitals with slim sparkline bars (`HealthOverview.tsx`); Bring Your Own Coach (MCP) on `CoachScreen.tsx` + 4 self-tracking metric MCP tools (`apps/backend-node/src/routes/mcp.ts`); subtle colored verified level badge on `ProfileHeader.tsx`; and all-free unlocks.
- **Checks:** `backend-node` `tsc --noEmit` (0 errors); `frontend-vite` `tsc --noEmit` (0 errors); `frontend-expo` `tsc --noEmit --skipLibCheck` (0 errors in `src/`), `tests/self-tracking-pivot.test.ts` (1/1), and Playwright `e2e/self-tracking-pivot.spec.ts` (2/2, dark and light captures verified across `Plans`, `Add`, `Coach`, `Profile`, and `Profile → Check-ins → Metrics`). Not yet verified on a physical phone.
- **Built** locally with `pnpm --filter frontend-expo build:testflight .release/testflight-main-5501e5e0/tracking.so.ipa` in worktree `tracking-self-tracking-pivot` on `main` (IPA archived to `tracking-so/apps/frontend-expo/.release/testflight-main-5501e5e0-build-321/tracking.so.ipa`). IPA SHA-256 `f7b53d33e75e06b51ef3375711509ba5b8ea9e8f2ab858d9fbc13132ae0f42fd`, build 321 (phone + Watch, 40.3 MB), production API, native modules (`TrackingWatch`, `TrackingHealth`, `TrackingMap`) verified. Apple `altool --validate-app` succeeded with 0 errors. Delivery UUID / App Store Connect build ID `d382f84f-355e-49d3-ae43-484af3b7f55e` (`VALID`), English What to Test set (`b295bb76-6ba3-46db-b37b-24f4cd7212ce`), attached to `Friends & Family` (`780dedcf-b05a-4142-b634-9eb26d441704`), beta review submitted (`WAITING_FOR_REVIEW`); internal and external both `IN_BETA_TESTING`.

## TestFlight build 314 — unified voice schedule constraints, coach tab mic, and unavailable day rebalancing, December 9, 2026

- **What changed** (main `ce942b19`, building on build 313):
  - **Shared unavailable-day schedule model (`packages/prisma/{follow-through,plan-week,home-todo}`)**: added `UnavailableDayBlock`, `CoachReprocessingState`, `FollowThroughState.unavailableDays`, and `CoachMonitoringState.reprocessing`; updated `plan-week` to exclude unavailable days from `openDays` (automatically rebalancing `TIMES_PER_WEEK` plans around blocked days) and tag colliding `SPECIFIC` sessions with `conflictLabel`; wired `unavailableDays` through `planWeekStatus`, `planAlert`, `homeDays`, and `homeProgress` plus `isReprocessingActive` (60s TTL).
  - **Conservative voice schedule extraction & async coach reprocessing (`apps/backend-node/src/services/{voice-log,coach/schedule}`, `routes/followThrough.ts`, `scripts/voice-log-bench/`)**: added `scheduleConstraints` extraction with active plan context and strict deterministic gates (`confidence ≥ 0.75`, horizon ≤ 21d, span ≤ 14d, no past/unknown-plan/`fillingOneLog` over-extraction), preview `impactCount`, commit persistence to `FollowThroughState.unavailableDays`, `POST /follow-through/unavailable-days` and `DELETE /follow-through/unavailable-days/:blockId`, async `reprocessScheduleChange` (always clearing `monitoring.reprocessing` in `finally`), and 12 positive + hard-negative benchmark cases.
  - **Unified Coach & Home UX (`apps/frontend-expo`, `apps/frontend-vite`)**: added floating `VoiceMicButton` + `VoiceLogDrawer` to `CoachScreen.tsx` matching the Log Activity flow, schedule constraint review cards + coach confirmation in `VoiceLogDrawer.tsx`/`review-model.ts`, dashed muted blocked-day tiles with tap-to-clear detail banner in iPhone and web `Days.tsx`/`HomeTodo.tsx`/`PlanWeeks.tsx`, and calm `CoachReprocessingBanner` with 2.5s polling on `useFollowThrough`.
- **Backend & web:** backend deployed live on Hetzner via GitHub Actions `deploy hetzner` run `48286390117` (Postgres backup + deploy + smoke test passed; no schema migration; `https://api.tracking.so/health` HTTP 200); web deployed from `main` on Vercel (`Deploy all to Production` run `48286390112`).
- **Checks:** backend `tsc --noEmit` (0 errors) + vitest `extract.test.ts` / `reprocess.test.ts` / `accountability.test.ts` / `talk/service.test.ts` (60/60); frontend-vite `tsc --noEmit` + `pnpm build` (0 errors); frontend-expo unit tests (`voice-log-review-model.test.ts`, `coach.test.ts`, `home-todo.test.ts`, `plan-weeks.test.ts`, 32/32) and Playwright `voice-schedule.spec.ts` + `voice-log.spec.ts` (4/4, light and dark screenshots verified). Not yet verified on a physical phone.
- **Built** locally with `pnpm --filter frontend-expo build:testflight .release/testflight-main-ce942b19/tracking.so.ipa` in worktree `tracking-voice-schedule` (IPA archived to `tracking-so/apps/frontend-expo/.release/testflight-main-ce942b19-build-314/tracking.so.ipa`). IPA SHA-256 `0585c5ea949b507603fc8988b6c41fb2487b39920c568cd1bdd5b0365a428285`, build 314 (phone + Watch, 40.3 MB), production API, native modules (`TrackingWatch`, `TrackingHealth`, `TrackingMap`) verified. Apple `altool --validate-app` succeeded with 0 errors. Delivery UUID / App Store Connect build ID `4388502b-6bb9-4be2-8d3f-62b3aeac1eb7` (`VALID`), English What to Test set (`e922fab3-2ba1-4e3b-a40e-630c4e5c13e6`), attached to `Friends & Family` (`780dedcf-b05a-4142-b634-9eb26d441704`), beta review submitted and `APPROVED`; internal and external both `IN_BETA_TESTING`.

## TestFlight build 313 — unified coach accountability and voice drawer close fix, December 8, 2026

- **What changed** (main `a0039e0c`, building on build 312):
  - **Single unified `planAlert` across Coach tab and Plan banner (`packages/prisma/follow-through/coach-inbox.ts`, `PlanCard.tsx`, `PlanRendererv2.tsx`, `CoachScreen.tsx`, `routes/coach.tsx`, `CoachItemDrawer.tsx`)**: retired duplicate `planBannerAlert` and legacy `planPace` `"quiet"` shadowing so `off_track` plans always surface on the Coach tab alongside unaddressed `missedLastWeek` failures, banners/drawers combine both weeks when last week is unaddressed (e.g. `"Off track again · 0 of 7"` / `"0 last week"`), and multiple slipped/failed plans bundle into one `"N off track · M missed"` check-in row with crisp Lucide `CircleX`/`Clock` icons and per-plan status tags (`Off track again`, `0 last wk`).
  - **Live accountability in Talk to Coach & `keep-going` (`apps/backend-node/src/services/coach/talk/{service.ts,prompt.ts,types.ts}`, `routes/followThrough.ts`, `VoiceLogDrawer.tsx`, `HealthProvider.tsx`, `activities/provider.tsx`)**: `talkContext` now computes live `thisWeek` and `missedLastWeek` (with `unaddressed`) straight from DB so Helly always reflects logs made moments ago and never ignores an unaddressed past week; `keep-going` marks last week's miss answered without silencing current-week accountability; logging via voice catch-up, Apple Health, or web immediately refreshes `follow-through`.
  - **Uncollapsible voice catch-up drawer fix (`apps/frontend-expo/src/features/coach/inbox/CoachItemDrawer.tsx`)**: cleared `catchUp` and `voice` state synchronously on close, `done`, and `item?.id` change so closing `VoiceLogDrawer` always dismisses cleanly (even after a voice processing error).
- **Backend & web:** backend deployed live on Hetzner via GitHub Actions `deploy hetzner` run `47849339536` (Postgres backup + deploy + smoke test passed; no schema migration); web deployed from `main` on Vercel (`Deploy all to Production` run `47849339422`).
- **Checks:** backend `tsc --noEmit` (0 errors) + vitest `service.test.ts` / `accountability.test.ts` / `pace.test.ts` / `model.silence.test.ts` (51/51); frontend-vite `tsc -b` + `vite build` (0 errors); frontend-expo `tsc --noEmit` (0 errors in app source), `coach.test.ts` + `home-todo.test.ts` (24/24), and Playwright `quiet-bundle.spec.ts` + `at-risk-plans.spec.ts` (7/7, light and dark screenshots verified including voice drawer close regression). Not yet verified on a physical phone.
- **Built** locally with `pnpm --filter frontend-expo build:testflight .release/testflight-main-a0039e0c/tracking.so.ipa` in worktree `tracking-coach-unified` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-a0039e0c-build-313/tracking.so.ipa`). IPA SHA-256 `3ef2f66d3f7e0790583a3f2f7b0edea7d5e743ad1a7ad8077b1ca8a861079159`, build 313 (phone + Watch, 40.3 MB), production API, native modules (`TrackingWatch`, `TrackingHealth`, `TrackingMap`) verified. Apple `altool --validate-app` succeeded with 0 errors. App Store Connect build ID `e2a9ea63-081d-49a8-bc25-9cc4214631ac` (`VALID`), English What to Test set, attached to `Friends & Family` (`780dedcf-b05a-4142-b634-9eb26d441704`), beta review submitted (`WAITING_FOR_REVIEW`); internal and external both `IN_BETA_TESTING`.

## TestFlight build 312 — bundled quiet plans, private/public pauses, and honest accountability, December 7, 2026

- **What changed** (main `aab13e6d`, building on build 311):
  - **Bundled quiet alerts (`packages/prisma/follow-through/coach-inbox.ts`, `CoachScreen.tsx`, `CoachItemDrawer.tsx`, `routes/coach.tsx`)**: when 2+ coached plans have gone quiet, they bundle into one calm `"N plans have gone quiet"` row (sorted quietest first; 1 quiet plan stays unbundled). Tapping opens a drawer with all quiet plans pre-checked so one check-in applies across them (with checkmarks to exclude any plan).
  - **Private vs. Public pause with note (`packages/prisma/follow-through/coaching.ts`, `talk/{pause.ts,OfferCard.tsx,TalkToCoach.tsx}`, `plan-visibility/visibility.ts`, `routes/users.ts`, `plans/pause.ts`, `ProfilePlanCard.tsx`)**: coach pauses now carry `visibility: "PRIVATE" | "PUBLIC"` (defaulting to `PRIVATE`, redacted from other users on public profiles while keeping the full pause on the owner's own calendar/plans) and an optional short clean `note` (e.g. `"Sick"`, editable on `OfferCard` when toggled to `Public pause`).
  - **Encouragement first, bullshit-exposing too (`talk/{prompt.ts,service.ts,schema.ts}`, `miss-reasons.ts`, `missReasons.ts`)**: renamed `"Tired or sick"` to `"Sick or injured"`, replaced the zero-question sickness free pass with a 1-question period assessment (supporting retroactive start dates up to 14 days back) producing a concrete `OfferCard`, explicitly passed `quietDays` and multi-plan context so Helly calls out weak excuses that contradict prolonged silence, and added cross-plan sanity checks (`pausePlanIds`).
- **Backend & web:** backend deployed live on Hetzner via GitHub Actions `deploy hetzner` run `47796965050` (cleared old unused `tracking-so-backend` images from Hetzner first to restore 9.3 GB free on `/`; Postgres backup + `ghcr.io/alramalho/tracking-so-backend:aab13e6d` deploy + smoke test all passed; no schema migration needed); web deployed from `main` on Vercel (`Deploy all to Production` run `47796965105` succeeded).
- **Checks:** backend `tsc --noEmit` (0 errors) + vitest `service.test.ts` + `visibility.test.ts` (32/32); frontend-vite `tsc --noEmit` + `build` (0 errors); frontend-expo `tsc --noEmit` (0 errors in app source; only pre-existing `e2e/server.ts:811`), `coach.test.ts` (13/13), and 12/12 Playwright tests (`e2e/quiet-bundle.spec.ts` + `e2e/miss-reason.spec.ts`) with light and dark captures verified. Not yet verified on a physical phone.
- **Built** locally with `pnpm --filter frontend-expo build:testflight .release/testflight-main-aab13e6d/tracking.so.ipa` in worktree `tracking-quiet-bundle` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-aab13e6d-build-312/tracking.so.ipa`). IPA SHA-256 `af59d5cc810512e336d59c7db05128cdc1e4c5ba507621e7d1f6eb82d1552810`, build 312 (phone + Watch, 40.3 MB), production API, native modules (`TrackingWatch`, `TrackingHealth`, `TrackingMap`) verified. Apple `altool --validate-app` succeeded with 0 errors. Delivery UUID `27c1a2ff-c456-4f3f-97b2-ec9db7c61b78` (`altool` crashed after `UPLOAD SUCCEEDED`, as before). `VALID`, English What to Test set, attached to `Friends & Family` (`780dedcf-b05a-4142-b634-9eb26d441704`), beta review submitted (`WAITING_FOR_REVIEW`); internal and external both `IN_BETA_TESTING`.

## TestFlight build 311 — profile 2-up private tiles, smooth transitions, and grid today scroll, December 6, 2026

- **What changed** (main `aca64106`, commits `cd86493d` + `aca64106`, building on build 309):
  - **Differentiated private tiles (`PrivateCards.tsx`, `ProfileScreen.tsx`, `CheckinsCard.tsx`)**: `Check-ins` and `Health` now sit side-by-side in a compact 2-up row with a softer translucent surface so they clearly read as private dashboard tiles separate from the public Plan cards below, keeping the sparkline and Sleep/HR readout while pulling the `Activity` grid into view above the tab bar.
  - **Status-bar inset (`ProfileHeader.tsx`)**: increased top padding (`40px` own / `28px` other) and nudged the top-right `⋮` settings button so it clears the iOS battery indicator.
  - **Smooth transitions (`ProfileScreen.tsx`, `Heatmap.tsx`, `profile.$username.tsx`)**: Reanimated `FadeIn` / `FadeOut` / staggered `FadeInDown` / `LinearTransition` (gated by `useReducedMotion()`) on plan-filter grid swaps, tab switches, expanded Legend rows, and day detail drawers on iPhone; Framer Motion `AnimatePresence mode="wait"` cross-fade on web.
  - **Heatmap always shows today (`grid-model.ts`, `Heatmap.tsx`, `BaseHeatmapRenderer.tsx`)**: added `todayScrollOffset` and viewport-measured `FlatList` `scrollToOffset` on mount, content-size changes, async data arrival, and plan filter changes (stopping once the user manually drags); web `BaseHeatmapRenderer` similarly re-scrolls today into view when activities/data change.
- **Backend & web:** no backend change needed (`local/tracking-so-backend:at-risk-plans-20261202` stays live on Hetzner); web updated from `main` on Vercel.
- **Checks:** `frontend-vite` `tsc -b --noEmit` (0 errors); `frontend-expo` `tsc --noEmit` (0 errors in app source; only pre-existing `e2e/server.ts:811`); 21/21 unit tests (`profile-pace.test.ts`, `profile.test.ts`, `grid.test.ts` including `todayScrollOffset`); 5/5 Playwright tests (`e2e/profile-design.spec.ts`) with fresh light and dark 390px/320px screenshots verified. Not yet verified on a physical phone.
- **Built** locally with `pnpm build:testflight .release/testflight-main-aca64106/tracking.so.ipa` in worktree `tracking-profile-polish` (build 310 was cancelled mid-build so `aca64106`'s grid-scroll fix would be included; IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-aca64106-build-311/tracking.so.ipa`). IPA SHA-256 `e922b17e821f33db8aa3f29a01fe601e62c1c787aa5e69b0d216c3d1070b3a72`, build 311 (phone + Watch, 40.3 MB), production API, native modules (`TrackingWatch`, `TrackingHealth`, `TrackingMap`) verified. Standalone `validate:testflight` repeatedly dropped on Wi-Fi (`NSURLErrorDomain Code=-1005`) and was skipped in favor of `submit:testflight` server-side validation. Delivery UUID `29f1aed5-a2c7-4c38-a7b0-f65ca369efa6` (`altool` crashed after `UPLOAD SUCCEEDED`, as before). `VALID`, English What to Test set, attached to `Friends & Family` (`780dedcf-b05a-4142-b634-9eb26d441704`), beta review submitted (`WAITING_FOR_REVIEW`); internal and external both `IN_BETA_TESTING`.

## TestFlight build 309 — outcome-oriented profile and unified activity grid, December 4, 2026

- **What changed** (main `a38f23bd`, same source as Safari build 308): redesigned Profile screen across iPhone and web (`packages/prisma/profile-pace/`, `ProfilePlanCard.tsx`, `ProfileScreen.tsx`, `ProfileHeader.tsx`, `Heatmap.tsx`, `AchievementGlow.tsx`, `profile.$username.tsx`, `ActivityGridRenderer.tsx`) with compact weekly-pace plan cards preserving Habit/Lifestyle halos, one unified `Activity` heatmap (tap a plan card to filter, with `Open`/`All` actions), pill `Overview | History` tabs, full-width `Message` / `Add Friend` buttons, and staggered `History` reveals. User updated default preference on December 4, 2026: always distribute iPhone builds to **TestFlight** (local Mac build, validate, upload, What to Test, attach `Friends & Family`, beta review).
- **Built** locally with `pnpm build:testflight .release/testflight-main-a38f23bd/tracking.so.ipa` in worktree `tracking-testflight-profile` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-a38f23bd-build-309/tracking.so.ipa`). IPA SHA-256 `f8ccae6b45868d1e8be8e9ff341120622e805c2c7c4fe59142f29c903faedda4`, build 309 (phone + Watch, 40.3 MB), production API, native modules verified, Apple `altool --validate-app` succeeded with 0 errors. Delivery UUID `e9987ff7-e0a8-40b2-9c35-403cbfc73db5` (`altool` crashed after `UPLOAD SUCCEEDED`, as before). `VALID`, English What to Test set, attached to `Friends & Family` (`780dedcf-b05a-4142-b634-9eb26d441704`), beta review submitted; internal and external both `IN_BETA_TESTING`.

## Safari-install build 308 — outcome-oriented profile and unified activity grid, December 4, 2026

- **What changed** (main `a38f23bd`, commits `01001aff` + `a38f23bd`): shared weekly-pace and unified activity summary model (`packages/prisma/profile-pace/{index.ts,types.ts}`, whitelisted in `.easignore`); compact outcome-first `ProfilePlanCard` showing actual weekly pace (rolling 28d, elapsed days since `createdAt` for 1–3 week old plans, or `this wk` under 7d, excluding paused unlogged days) while keeping the Habit (lime) / Lifestyle (amber) moving glimmer halo and subtle background photo blend; one unified `Activity` heatmap combining all planned and non-plan activities (tapping a plan card filters the grid with `Open`/`All` actions); modern pill segmented control (`Overview | History`); full-width `Message` / `Add Friend` action buttons on other profiles; and staggered fade-in reveals on `History` (and plan cards) across both iPhone and web (with `bare` unified grid mode in `ActivityGridRenderer.tsx`).
- **Backend & web:** no backend change needed (`local/tracking-so-backend:at-risk-plans-20261202` stays live on Hetzner); web updated from `main` on Vercel.
- **Checks:** `frontend-vite` `tsc -b --noEmit` (0 errors); `frontend-expo` `tsc --noEmit` (0 errors in app source; only existing `e2e/server.ts:811`), 20/20 unit tests (`profile-pace.test.ts`, `profile.test.ts`, `grid.test.ts`), 5/5 mobile-web Playwright tests (`e2e/profile-design.spec.ts`), and light/dark screenshots validated across three real active profiles (`@alex`, `@grace`, `@liocas`). Not yet verified on a physical phone.
- **Built** locally with `AWS_PROFILE=default pnpm --filter frontend-expo build:iphone` in worktree `tracking-profile-redesign` (build 307 failed at Metro bundling before adding `!/packages/prisma/profile-pace` to `.easignore`; IPA moved to `tracking-so/apps/frontend-expo/.release/safari-main-a38f23bd-build-308/tracking.so.ipa`). IPA SHA-256 `f96244535ebb984ce4a1bb485678c19a9c22d5f2fc432d21d982984123196275`, build 308 (phone + Watch), verified (`TrackingWatch`, `TrackingHealth`, `TrackingMap`, production API), hosted on S3 (`308-c2361c54-d59e-4954-97b1-29e597239028`), link expires December 11, 2026.

## Safari-install build 306 — visual voice note review and offline mode, December 3, 2026

- **What changed** (main `5e81f605`): redesigned the voice note review sheet (`src/features/voice-log/{ReviewCards.tsx,review-model.ts,VoiceLogDrawer.tsx}`) to hide empty `What I extracted`, show a single compact lock row when `Private note` repeats the transcript, convert extracted activities/metrics to big-emoji + short-pill cards, and replace verbose `Not included` paragraphs with matched-emoji cards + short reason pills (`Unclear if done`, `Need minutes`) that expand on tap; fixed the bad-internet black screen (`src/auth/{cachedSession.ts,provider.tsx}`, `src/app/_layout.tsx`) with a themed boot screen and 1.5s cached-session fallback when Clerk stalls, lowered default API timeout to 15s (keeping 120s for voice/AI), added connectivity detection (`src/features/offline/{connectivity.tsx,OfflineBanner.tsx}`), persisted `plan` and `follow-through` queries, and cleanly disabled Coach, coach chat, and voice recording when offline while keeping cached Home, Plans, and queued offline Activity logging working.
- **Backend:** no backend change needed (`local/tracking-so-backend:at-risk-plans-20261202` stays live on Hetzner).
- **Checks:** `tsc --noEmit` (zero errors in app source; only existing `e2e/server.ts` and uninstalled sibling packages), 12/12 unit tests (`voice-log-review-model.test.ts`, `offline-boot.test.ts`, `offline-queue.test.ts`), and 4/4 mobile-web Playwright tests (`e2e/voice-visual-offline.spec.ts`) with light and dark screenshots verified. Not yet verified on a physical phone.
- **Built** locally with `AWS_PROFILE=default pnpm --filter frontend-expo build:iphone` in worktree `tracking-voice-offline` (IPA moved to `tracking-so/apps/frontend-expo/.release/safari-main-5e81f605-build-306/tracking.so.ipa`). IPA SHA-256 `287ac060b51618234299223643511bf1c276cdbd8b9ce71ced48eca330a96930`, build 306 (phone + Watch), verified (`TrackingWatch`, `TrackingHealth`, `TrackingMap`, production API), hosted on S3 (`306-1b7c9803-2ba6-46d5-bf54-d58de903bf1d`), link expires December 10, 2026.

## Safari-install build 304 — fire emoji, inline Plan Coach banner, and Coach fire row, December 3, 2026

- **What changed** (main `6b82ebeb`): replaced Lucide `Flame` with the `🔥` emoji across Home (`HomeProgress`), Plans (`PlanProgressStrip`), and `CelebrationOverlay` on iPhone and web; added a compact inline Coach shortcut banner directly above `PlanProgressStrip` whenever a plan is `at_risk` or `off_track` (tapping opens `CoachItemDrawer` in place with `Adjust with <Coach>`, Log, Pause, and Archive, omitting the redundant "Open plan" row); added an animated `🔥` celebration row on the Coach tab (`CoachFireRow`) when all active plans are on track (Reanimated spring pop + tilt + warm glow + `step-4.wav`/`week-done.wav` sound & haptics on iPhone, Framer Motion + Web Audio chime on web; auto-plays once per day via AsyncStorage, replays on tap, respects Reduce Motion).
- **Backend & web:** no backend change needed (`local/tracking-so-backend:at-risk-plans-20261202` stays live on Hetzner); web live on Vercel (`tracking-software-vite-13jls5ejz`).
- **Checks:** backend `tsc --noEmit` + vitest `accountability.test.ts` (5/5); frontend-expo `coach.test.ts` + `home-todo.test.ts` (22/22) + Playwright `at-risk-plans.spec.ts` (4/4 light & dark screenshots in `docs/reviews/at-risk-plans/`); frontend-vite `tsc -b` + `vite build`.
- **Built** locally with `AWS_PROFILE=default pnpm --filter frontend-expo build:iphone` in worktree `tracking-fire-emoji` (IPA moved to `tracking-so/apps/frontend-expo/.release/safari-main-6b82ebeb-build-304/tracking.so.ipa`). IPA SHA-256 `1d98981e5379fa6c2c27627f5bfeddaca5c0cc1cf0012bfb83722b644b8775d8`, build 304, verified (`TrackingWatch`, `TrackingHealth`, `TrackingMap`, production API), hosted on S3 (`304-1be30b40-cf3e-4543-9c94-afd666a5150c`), link expires December 10, 2026.

## Safari-install build 303 — at-risk plans, batched coach warnings, and inactivity escalation, December 2, 2026

- **What changed** (main `88548b7c`): shared `weekPlanStatus` / `planWeekStatus` in `@tsw/prisma/follow-through/pace` drives orange `TriangleAlert` (at risk) and red `CircleX` (off track) icons in Home (`Soon` → `HomeProgress`) and Plans (`PlanTile` corner + `PlanProgressStrip`) on iPhone and web, with creation-week protection (never warns on creation day or impossible partial creation weeks, and clears at-risk for the day once logged). The Coach tab batches multiple at-risk plans into one calm item with a curated human motivation pool (`@tsw/prisma/follow-through/motivation`) and light Log / Pause / Archive actions.
- **Backend:** live on Hetzner as `local/tracking-so-backend:at-risk-plans-20261202` (`FROM talk-log-pause-20261201`, no schema migration, context `/root/workspace/tracking.so/deployment/tracking-at-risk-plans-20261202/` with `backup/deployment.env` and `rollback.sh`; `GET /health` HTTP 200). Adds daily batched at-risk pushes and zero-activity escalation (week 1 ask to pause → week 2 auto-pause with coach notice → 14 untouched days auto-archive). Web live on Vercel (`tracking-software-vite-7a6e6uccv`).
- **Checks:** backend vitest `pace.test.ts` + `accountability.test.ts` (19/19), backend `tsc --noEmit`; frontend-expo `coach.test.ts` + `home-todo.test.ts` (22/22), Playwright `at-risk-plans.spec.ts` + `home-progress.spec.ts` (light & dark screenshots in `docs/reviews/at-risk-plans/`); frontend-vite `tsc -b` + `vite build`.
- **Built** locally with `AWS_PROFILE=default pnpm --filter frontend-expo build:iphone` in worktree `tracking-at-risk` (IPA moved to `tracking-so/apps/frontend-expo/.release/safari-main-88548b7c-build-303/tracking.so.ipa`). IPA SHA-256 `cd51a2593421418ae17561b0395e74e26beafd616622bf65f83efa42a607bd2b`, build 303, verified (`TrackingWatch`, `TrackingHealth`, `TrackingMap`, production API), hosted on S3 (`303-e3edd82c-7238-4803-b281-0a3461a235e6`), link expires December 9, 2026.

## TestFlight build 302 — App Store 1.0.0 candidate: new sign-in, coaching from the Coach tab, December 2, 2026

- **What changed** (main `198c7067`): sign-in rebuilt like Better Groceries: native Sign in with Apple, Google, and email with a code or a password; a finish step asks only for what Clerk is missing (username, name, password); an Apple relay email gets a note pointing to the old sign-in method. Free accounts open the App Store paywall from Coach tab > Coaching > "See plans" (`/coaching`). Apple is hidden on the web sign-in (no Services ID).
- **Built** with `pnpm build:testflight .release/testflight-appstore-7bb309ce/tracking.so.ipa` in worktree `tracking-appstore`. IPA SHA-256 `5d89e48d91fca2eb12f925d5d4012cdc9912b4e772b51c428598890da0e9c1c0`, build 302, glass icon, production API. altool crashed after upload; the build arrived. VALID, What to Test set, Friends & Family; external BETA_APPROVED. Attached to App Store version 1.0.0.

## TestFlight build 301 — log sheet fields readable on glass, December 2, 2026

- **What changed:** fields in the Liquid Glass log sheet (add-photos tile, caption, calendar, quantity buttons and chips, difficulty options) use `logging/fieldColors.ts`: a translucent fill with a visible hairline or dashed edge, in light and dark mode. Before, opaque greys blurred into the glass and the photo tile's dashed border matched its fill.
- **Built** with `pnpm build:testflight .release/testflight-main-14a8a075/tracking.so.ipa` in worktree `tracking-glass-contrast` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-14a8a075/`). IPA SHA-256 `d55454a3fb2a1cbe642776400b3efeb8022e624acccfd39ba272fed4d699de20`, build 301, production API; the new fill colour is in `main.jsbundle`, no e2e token. altool crashed after upload, as before; the build arrived. VALID, What to Test set, Friends & Family; internal and external IN_BETA_TESTING.

## TestFlight build 300 — "How was it?" after a log, December 1, 2026

- Main `49a691f3` (299 plus this): the button under Saved now says "How was it?" instead of "Share more", on the watch and the phone (learning plans keep "What did you cover?"). On the watch the question stays as the heading while it listens, over the how it felt / what it was about / anything else guide. Same on the web app.
- **Checks:** Playwright `share-more` (4, light and dark, now asserts the label); Expo typecheck (only the existing `e2e/server.ts` error). Watch screens checked in a watchOS 26 Ultra 3 simulator harness (patched copy of the watch sources). Not run on a phone or watch.
- **Built** with `pnpm build:testflight .release/testflight-main-49a691f3/tracking.so.ipa` in worktree `tracking-how-was-it` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-49a691f3/`). IPA SHA-256 `65fd5fa59005e4808132a8690b2beb606e06dfccff554e154bafc496f1ab58fe`, build 300, production API; "How was it?" found in both `main.jsbundle` and the watch binary. Delivery `5957f5d5-1631-4748-b371-40207ec06a2d` (altool crashed after "UPLOAD SUCCEEDED", as before). VALID, What to Test set, Friends & Family; internal and external IN_BETA_TESTING.

## TestFlight build 299 — Talk to coach offers the log and the pause together, December 1, 2026

- Main `babe16a5` (298 plus this): one Talk to coach answer can end in both a session to log and days to pause ("gym Monday, a tattoo kept me off Friday to Sunday"); both sit on one card (`talk/OfferCard.tsx`) and "Log it and pause" does both. A pause can cover days already past (only written to the plan's pause history, so the calendar hatches them). Plainly said sessions now reach the card ("once" wording for Jev, re-check of the plain sessions, lower Jev bar when all are plain). Closing the listening sheet while it records or reads now discards the note instead of popping back up. Same on the web app.
- **Checks:** backend talk unit tests (36); live benches inside a copy of the live image: `talk-outcomes` 4/4, `log-from-words` 12/12 with no wrong card, recall 13/13; coach-journeys simulation 16/16; Playwright `coach-catch-up` (10, new log-and-pause case light and dark); Expo and Vite typecheck, Vite build. Not run in the iOS simulator or on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-babe16a5/tracking.so.ipa` in worktree `tracking-talk-acts` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-babe16a5/`). IPA SHA-256 `7fd4b482e80dc361ab1f7ca4a2a9c62ba290d3b27f706af7de47a50f891cd3f4`, build 299, production API; same bundle layout as 298. altool crashed after upload, as before; the build arrived. VALID, What to Test set, Friends & Family; internal and external IN_BETA_TESTING. Backend `talk-log-pause-20261201`.

## TestFlight build 298 — Soon day tiles fit more, December 1, 2026

- Main `7dc2c8c5` (297 plus this): Home → Soon day tiles lay out by rows from the shared `tileRows` (`@tsw/prisma/home-todo`): an item with an amount gets its own row ("🗣 35"), bare icons (open slots, done, amount-less sessions) pair up two per row, up to three rows before "+n". Smaller emoji (11–12pt) and tighter spacing; same on the web app.
- **Checks:** `tests/home-todo.test.ts` (tileRows case); Playwright `soon-tiles` (new crowded four-plan fixture, light and dark, `docs/reviews/soon-tiles/`) and `home-progress`; Expo and Vite typecheck. Not run in the iOS simulator or on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-7dc2c8c5/tracking.so.ipa` in worktree `tracking-soon-icons` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-7dc2c8c5/`). IPA SHA-256 `c9302999cacd05e4e9a42a5ea3176fe88dd5f855f9367cbd0be8e55ea3cd8702`, build 298, production API. `validate:testflight` hung in altool for over an hour and was killed; submit uploaded fine (delivery `df57e090-8b03-471c-8643-c7b76b9bd734`, altool crashed after "UPLOAD SUCCEEDED", as before). VALID, What to Test set, Friends & Family; internal and external IN_BETA_TESTING.

## TestFlight build 297 — native Liquid Glass log sheet, November 30, 2026

- Main `5aaba250` (296 plus this): on iOS 26 the whole log flow (amount, photo, Saved, effort, metrics) sits in one system SwiftUI sheet from `@expo/ui` (`BottomSheet` + `RNHostView`, sized to its content and kept under the full-height detent so it stays glass). Drawers at the sheet's root draw in place (`NativeSheetSlot`); drawers opened from inside get their own modal; the celebration is a modal over the sheet. Log Activity is a pinned footer (also on web and older iOS), Say it instead has no pill, and the timezone moved into the time row. Web/Android/iOS < 26 keep the drawn sheet.
- **Checks:** Expo typecheck; Playwright `logger`, `log-celebration`, `share-more`, `voice-fill-and-session-sheet`, `follow-ups`, `photo-proof` (light and dark). Fixture Debug simulator (iOS 26.3): full log to Nice work! → Saved → effort → metrics → closed; X, swipe-down, number keyboard; light and dark captures in `docs/reviews/log-sheet-glass/`. In Debug builds the Expo dev Tools button covers the X; not in release. Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-5aaba250/tracking.so.ipa` in worktree `tracking-log-sheet-glass` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-5aaba250/`). IPA SHA-256 `5cc30febbecb6d97d4b676e3fdec2f4247988022147e3e069d76c72426c3f0f8`, build 297, production API. altool crashed after uploading, as before. VALID, What to Test set, Friends & Family; internal and external IN_BETA_TESTING.

## TestFlight build 295 — liquid-glass app icon, November 29, 2026

- Main `cf46b4ef` (293 plus this): the app icon (iPhone and Apple Watch) is the liquid-glass "t" from tracking.so's hero, also the web app's favicon/PWA icons, the backend OG icon and the website's favicon. Sources and how to regenerate: `scripts/app-icon/`. Also in it: `249249e7` (Profile tab tapped again returns to your own profile). The Android adaptive icon is on branch `android-port` only; the Play listing icon is not changed (committing a Play edit sends the held closed-test release for review).
- **Checks:** icon checked inside the IPA (`AppIcon60x60@2x.png`). Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-cf46b4ef/tracking.so.ipa` in worktree `tracking-glass-icon` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-cf46b4ef/` after). IPA SHA-256 `d376bc8d54e732ce72a8a524495e321955f9447edbd61f52f84ffbc1103eb7bd`, build 295, no e2e token, production API. Delivery `04394aa6-ff57-4d96-8211-93d4e0a202c7` (altool crashed after "UPLOAD SUCCEEDED", as before). VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING.


## TestFlight build 296 — plan creation fixes, November 29, 2026

- Main `946ac53b` (295 plus this): "How many times a week?" opens at the count from the goal ("4 times a week") with "You said 4 times a week."; the plan keeps the short title from the goal read (applyFacts no longer overwrites it); paid members skip the four coach tour screens and get one "Start my plan" button; the backend no longer scores weeks from before a plan existed as missed (live image `preplan-weeks-20261129`).
- **Checks:** Expo typecheck (only the existing `e2e/server.ts` error); web e2e onboarding-flow, outcome-onboarding, plan-confidence, plan-visibility pass (onboarding-visuals journey already stale); backend unit tests for pre-plan weeks. Not run on a phone or simulator.
- **Built** with `pnpm build:testflight .release/testflight-main-946ac53b/tracking.so.ipa` in worktree `tracking-weekly-prefill`. IPA SHA-256 `d9c9a7210af48d39e78e704ab1c21da2967c7da18a3113365bfd053e6662a290`, build 296, production API. altool crashed after "UPLOAD SUCCEEDED", as before. VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING.
## TestFlight build 293 — chat day labels, plan changes bundle, November 29, 2026

- Main `dc66c5cb` (292 plus this): chat day dividers read Today, Yesterday, the weekday within the last week, then "26 Nov" (year when it differs), shared with the web as `@tsw/prisma/chat-days` (web live from Vercel on `84c4aacb`). Backend only: accepting any plan change marks the other changes still waiting for that plan "replaced" and clears their Coach tab items and notifications (`settleAfterAccept`), image `plan-bundle-20261129` (FROM coach-continue-20261129, context deployment/tracking-plan-bundle-20261129, rollback.sh); the owner's leftover Sunday card was cleared with it.
- **Checks:** `tests/chat-days.test.ts`, Playwright `chat-days` (light, dark), `messages`, `coach-chrome`; backend `planChangeStatusService.test.ts`. Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-dc66c5cb/tracking.so.ipa` in worktree `tracking-chat-days` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-dc66c5cb/` after). IPA SHA-256 `401d19889f996218b531e1d5e0fd9055846aeaa443489bb677d87d7558754417`, build 293, no e2e token, production API. Delivery `9fa3bb00-1148-4ca6-9b76-f09088e25619`. VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING.

## TestFlight build 292 — continue a plan full screen, faster reactions, November 29, 2026

- Main `b0833577` (291 plus this): when a plan's dated sessions run out, "Plan next two weeks" (Coach tab drawer, or the "plan update needs attention" island in Messages, which now opens a drawer) opens `/plan-continue`: the coach designs the next two weeks (`POST /follow-through/plans/:id/continue`, the Sunday-slot designer), shown in the onboarding two-week calendar, Add to my plan in one tap, Change something by voice; the chat only keeps a copy. Messages open at the newest message (inverted list) with the newest 12 rising in one after another. Reactions (`f9e9340b`): the picker opens on the same frame, your reaction shows before the server answers, + opens every emoji with search and Recent. Backend image `coach-continue-20261129` (FROM coach-pause-20261127, context deployment/tracking-coach-continue-20261129, rollback.sh); live = main.
- **Checks:** Playwright `plan-continue` (light, dark, failure, long thread), `coach-chrome`, `messages`, `reactions`, onboarding/miss-reason/catch-up suites; backend coach + plan-design vitest. Live dry run on a real plan: 87 s before, ~48 s after mapping activity titles to ids (the drawer starts the design early). `tests/workout-effort.test.ts` (2) fail with or without this change. Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-b0833577/tracking.so.ipa` in worktree `tracking-coach-flow` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-b0833577/` after). IPA SHA-256 `2e2be1b6a0acf68755908a0797412b1783d028d9e86c0b0179cbd2a76c1c6c64`, build 292, no e2e token, production API. Delivery `fc459150-6191-45da-bb50-a80f99a20c62` (altool crashed after "UPLOAD SUCCEEDED", as before). VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING.

## TestFlight build 291 — notification rules shared with the web, November 28, 2026

- Main `317f69a1` (290 plus this): same screen as 290; its rules (who, line, emoji, time, New/Earlier) moved to `packages/prisma/notifications` (`@tsw/prisma/notifications`, added to `.easignore`) so the web list uses the same code. The web Notifications popover now matches the iPhone (live on app.tracking.so from Vercel deployment `tracking-software-vite-652rvkugc`). The push touched `packages/`, so the Hetzner deploy and "Deploy all to Production" actions started; both were cancelled before deploying anything (docker login / install). An Xcode Cloud "App | Default" run also started on the push and failed; local builds don't use it.
- **Checks:** iPhone `tests/notifications-screen.test.ts` + `notifications.test.ts`, web `npm test`, `tsc -b` and `vite build`; web screenshots from `e2e/coach/capture-notifications.mjs` (harness `?view=notifications`) in `docs/reviews/notifications/`. Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-317f69a1/tracking.so.ipa` in worktree `tracking-web-notifications` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-317f69a1/` after). IPA SHA-256 `38efa4e2f409cb2ef4159ff2539df644ce41e687092e50f18396d7cf9c954e15`, build 291, no e2e token, production API. Delivery `f2d07a5d-050d-4776-803b-6ed9815f396e`. VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING.

## TestFlight build 290 — notifications as avatar rows, November 28, 2026

- Main `9ea85226` (289 plus this): the Notifications screen is one tappable row per notice (the person's photo or initial, the coach's clay face for coach notices, bold @handle, short time, chevron) in iOS-style groups under New and Earlier. A message's closing emoji sits on the avatar ("reacted to your activity" + 🚀). Opening the list marks it seen (`POST /notifications/mark-notifications-opened`); no Open / Mark as read buttons; dismissed notices are hidden. Code in `src/features/notifications/`. No backend change.
- **Checks:** `tests/notifications-screen.test.ts`, Playwright `notifications-design` (light, dark, empty; screenshots in `docs/reviews/notifications/`). Not run in the simulator or on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-9ea85226/tracking.so.ipa` in worktree `tracking-notifications` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-9ea85226/` after). IPA SHA-256 `0160c937af6dec81ac281d0eed75955279c5a67f2b153f7338b2f6e5b6128f4e`, build 290, no e2e token, production API. Delivery `8549bde1-a8c1-418c-b50d-f478b62854ea` (altool crashed after "UPLOAD SUCCEEDED", as before). Apple warns that from April 2027 uploads need the iOS 27 SDK (Xcode 27); this build used iOS 26.5. VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING.

## TestFlight build 289 — the coach acts on what you said, November 27, 2026

- Main `40e3fefe` (288 plus this): Talk to coach offers "Pause until <day>" when your body keeps you from it for days (tattoo, injury); one tap pauses the plan through that day, the card says "paused until …", paused days plan nothing, it resumes by itself. "I did an hour today" shows the session as a card (extractor + Jev, all or nothing) and Log it saves it in one tap. Backend image `coach-pause-20261127` (FROM voice-backfill-20261126, context deployment/tracking-coach-pause-20261127, rollback.sh). Coach journeys when 16/16 (was 14/16), log-from-words 11/11 with no wrong card. Web build fixed in `e3ea44e0` (Vercel had failed since 21c9e125).
- **Built** with `pnpm build:testflight .release/testflight-main-40e3fefe/tracking.so.ipa` in worktree `tracking-coach-pause` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-40e3fefe/` after). IPA SHA-256 `d6a31c9fabad0d949767fd5d5e8c22f181a76dcee8e90b72f8d40c84208644ce`, build 289, no e2e token, production API. Delivery `d0824ba7-ee42-482b-a9b4-b71e1e3df0d3` (altool crashed after "UPLOAD SUCCEEDED", as before). VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING. Not tried on a phone.

## TestFlight build 288 — voice notes: coach on the mic, every missed day filled in, nothing dropped, November 26, 2026

- Main `21c9e125` (build 287 plus this): the Add-tab mic carries the coach's face and records as "<coach> is listening…"; one voice note can fill every day since the last log ("log 90 minutes for every day I didn't log it") using each activity's logged days and plan days; Whisper large-v3 runs beside gpt-4o-transcribe and replaces it when 4o dropped part of the note; a thumbs-down on a transcription goes to Telegram. Backend image `voice-backfill-20261126` (FROM coach-catchup-20261126, context deployment/tracking-voice-backfill-20261126, rollback.sh). Voice-log bench 70/70.
- **Built** with `pnpm build:testflight .release/testflight-main-21c9e125/tracking.so.ipa` in worktree `tracking-voice-feedback-2` (IPA moved to `tracking-so/apps/frontend-expo/.release/testflight-main-21c9e125/` after). IPA SHA-256 `b957d99c2b83e4929d430581a551b85bd05c8afd9f29301ff26819f0d56e2106`, build 288, no e2e token, production API. Delivery `a55f3b11-7de4-47d4-9372-5bd26be17c1f` (altool crashed after "UPLOAD SUCCEEDED", as before; the first submit never ran because macOS has no `timeout`). VALID, What to Test set, Friends & Family, beta review submitted; internal READY_FOR_BETA_TESTING, external IN_BETA_TESTING. Not tried on a phone.

## TestFlight build 287 — "Done some, just not logged?", November 26, 2026

- Main `fc719aeb`: a gone-quiet alert asks "Done some, just not logged?" → Yes, log it opens the voice note in catch-up mode (one card per day, then the coach's week-standing line, alert answered via `POST /follow-through/plans/:id/caught-up`); "Not lately" shows the reasons. Talk to coach ends in "Log it" when they say they did it (talk action `log`). Backend image `coach-catchup-20261126` (FROM voice-fill-20261124, context deployment/tracking-coach-catchup-20261126, rollback.sh). Coach journeys: when 13/13, live (2 journeys) 4/4.
- **Built** with `pnpm build:testflight .release/testflight-main-fc719aeb/tracking.so.ipa` in worktree `tracking-coach-catchup`. IPA SHA-256 `9d40d891cdd3ee3487e837727c12fcd6fd2729db56e472c08fa01312748cad09`, build 287, no e2e token, production API. Delivery `60528692-a86d-458c-b2e5-f07e9ee895b1`. VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING. Not tried on a phone.

## TestFlight build 286 — say it on the log sheet, session as a coach sheet, November 24, 2026

- Main `cc98d2e7`: "Say it instead" on the log sheet fills amount, day/time and what the session was about from one voice note (`/voice-logs/preview` with `focus_activity_id`); planned sessions open as a sheet with the coach's guide. Backend image `voice-fill-20261124` (FROM fair-use-20261124b, context deployment/tracking-voice-fill-20261124, rollback.sh).
- **Built** with `pnpm build:testflight .release/testflight-main-cc98d2e7/tracking.so.ipa` in worktree `tracking-voice-addition`. IPA SHA-256 `eeed0439f7221088a534dfaf018124fb12b32d9162696a586af27352f18cc2bb`, build 286, no e2e token, production API. Delivery `0cdea412-4ff0-4210-a068-15076dd910a6` (altool crashed after "UPLOAD SUCCEEDED", as before). VALID, What to Test set, Friends & Family, beta review submitted; internal READY_FOR_BETA_TESTING, external IN_BETA_TESTING. Not tried on a phone.

## TestFlight build 285 — fair use of AI features, November 24, 2026

**Build 285 is the latest TestFlight build**: everything on main up to `6dde68f5` (build 284 plus this). Every AI request (coach replies, voice logs, dictation, plan setup) counts towards a monthly allowance, 150 free and 600 with Plus, plus 20 a minute (`apps/backend-node/src/utils/fairUse.ts`). Privacy & safety shows "Used this month: X of N"; at the limit the app shows the server's message and tap logging keeps working. Paywalls say what is charged after the free week. The server half is in backend image `fair-use-20261124` (migration `20261124120000_ai_usage`), live since 24 Nov 12:59 UTC.

- **Built** with `pnpm build:testflight .release/testflight-main-6dde68f5/tracking.so.ipa` in worktree `tracking-fair-use`. IPA SHA-256 `989c4ba076fdf9bcb59350efe9ac99eb3581baa932ac72f0329142c4d4627c24`, build 285, no e2e token, production API. Delivery `6d26db92-b490-455a-9e22-82fbdb22b9d3` (altool crashed after "UPLOAD SUCCEEDED", as before). VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING. Not tried on a phone.

## TestFlight build 284 — voice notes show Saved at once, November 23, 2026

**Build 284 was the latest TestFlight build**: everything on main up to `914758ab` (build 283 plus this). A voice note now shows "Saved" as soon as the save lands and refreshes the other screens in the background. Before, it waited for every query to reload (plans 4.1 s, timeline 4.6 s on 23 Nov) after a 48 ms save.

- **Checks:** Playwright `share-more`, `voice-log`, `voice-log-pending`, `voice-log-review` (the "explicit before saving" case and `voice-feedback` dictation fail with or without this change).
- **Built** with `pnpm build:testflight .release/testflight-main-914758ab/tracking.so.ipa` in worktree `tracking-celebration-saved`. IPA SHA-256 `525433e852339cd802e1d8b3dc8793b3ddd753059e59ee169f6ee9fea47d153e`, build 284, no e2e token, production API. Delivery `4f26e8d2-f301-4a68-8e2b-5ab2d0e5025f`. VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING. Not tried on a phone.

## TestFlight build 283 — Habit and Lifestyle moments, November 23, 2026

**Build 283 was the latest TestFlight build**: everything on main up to `8c21239d` (build 282 plus this). When the log that finishes a week takes a plan's streak to 4 weeks (Habit) or 9 (Lifestyle), "Week done" goes straight on to "Habit formed!" (seed) or "It's a lifestyle!" (rocket). Badges earned where the log moment couldn't tell play once on Home when the app opens. The server half (`POST /plans/:id/milestone-celebrated`) is in backend image `milestone-celebration-20261121`, live since 21 Nov.

- **Checks:** Playwright `milestone-celebration` (new, 7 tests, light and dark), `log-celebration`, `share-more`, `learning-coverage`, `follow-ups`, `logger`. Fixture iOS simulator: Habit formed! after the log that finished the 4th week; the Lifestyle recap on opening the app. `home-circle-faces` fails with or without this change.
- **Built** with `pnpm build:testflight .release/testflight-main-8c21239d/tracking.so.ipa` in worktree `tracking-celebration-saved`. IPA SHA-256 `41f02d5c33a7ac992754fa78756d28727825474607a274e55b68483b107a7408`, build 283, no e2e token, production API. The first upload stalled for a day after the Mac lost Wi-Fi; the second went through (delivery `e991b013-173d-44af-8c9e-9dd0037caade`). VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING. Not tried on a phone.

## TestFlight build 282 — the coach keeps its suggestions current, November 21, 2026

**Build 282 was the latest TestFlight build**: everything on main up to `88856880` (build 281 plus this). A plan-change card the coach replaced or took back after a reply now says "Replaced by a newer suggestion" or "No longer needed" and can't be accepted. Failed or cut-off coach chat messages and failed voice notes are reported to `POST /rough-edges` (queued while offline) for the analytics page's Rough edges card. The coach side is in backend image `coach-live-notes-20261121b`.

- **Checks:** Playwright `coach-revised-suggestion` (new, light and dark), `coach-adaptation`, `messages` (failed send now reports `chat_failed`), `voice-log`, `voice-log-pending`. Live replays of the 21 Nov Chinese chat in the production container: the coach replaced or withdrew its stale card 5/5 times.
- **Built** with `pnpm build:testflight .release/testflight-main-88856880/tracking.so.ipa` in worktree `tracking-voice-mic`. IPA SHA-256 `1ee929c9b418f05c65e0393d4b6ced4da5166b8202b5af6c29f3a10808d89d4b`, build 282, no e2e token, production API. Uploaded, VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING. Not tried on a phone.

## TestFlight build 281 — people in a joint activity can react to it, November 20, 2026

**Build 281 was the latest TestFlight build**: everything on main up to `b70dbdf9` (build 279 plus this). A joint card used to send every reaction to its newest entry and hid React on photo cards when that entry was yours, so the people in it couldn't react to each other. The card now shows reactions from every part, and a reaction goes to someone else's part (`src/features/timeline/reactions/target.ts`). Build 280 was taken by a failed archive: two local builds ran at once and one's cleanup removed the shared App Store profile, so run one TestFlight build at a time.

- **Checks:** Playwright `reactions` (new: own joint photo card, light and dark), `reaction-people`, `timeline-design`, `comments`. "reaction island stays anchored" fails at the emoji-picker step on untouched main too. Fixture simulator: React shows on your own joint card and 🍑 went to the other part.
- **Built** with `pnpm build:testflight .release/testflight-main-b70dbdf9/tracking.so.ipa` in worktree `tracking-voice-mic`. IPA SHA-256 `fd2fcb8dfbf6088b4fbcbdeacbe7a07fee93d4243d1202b8072865ad3693a1a0`, build 281, no e2e token, production API. Uploaded (altool crashed after upload, as before), VALID, What to Test set, Friends & Family, beta review submitted; internal and external IN_BETA_TESTING.

## TestFlight build 279 — "Nice work!" fades into Saved, voice notes celebrate too, November 20, 2026

**Build 279 was the latest TestFlight build**: everything on main up to `e0722ed2` (build 278 plus this). "Nice work!" now also plays after a voice note that logs something, closes by itself (a tap still closes it sooner) and fades into a "Saved" sheet. On that sheet "Share more" is one full-width button with a mic; its text is near-black on light accents like amber (white on amber was ~2:1) and white on dark ones. Done goes on to the usual follow-ups (together, how hard, metrics). The celebration is drawn inside the sheet's own modal (`LoggingDrawer` `overlay`): iOS refuses to present a second modal over an open one ("Attempt to present … which is already presenting"), so a separate modal never appeared on iPhone, though every web test passed.

- **Checks:** Expo typecheck; Playwright `share-more` (incl. a new voice-note celebration case), `learning-coverage`, `log-celebration`, `follow-ups`, `logger` in light and dark. Fixture Debug simulator build (iOS 26.3): manual log and voice note both show "Nice work!" over the sheet and fade into Saved; Done → effort → metrics. Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-e0722ed2/tracking.so.ipa` in worktree `tracking-celebration-saved`. IPA SHA-256 `c2cdd6f7fd22d22c1523a3b0c6824de3e0e08578eedd8253b6fe49771edc6906`; bundle has `saved-share-more`, no e2e token. Validated; uploaded (delivery `83241bbf-04ea-4f14-8a74-1bb546d24994`; altool crashed after "UPLOAD SUCCEEDED", as before); VALID, internal + Friends & Family, beta review submitted, external state IN_BETA_TESTING.

## TestFlight build 278 — voice notes start with one tap, November 20, 2026

Build 278 was the latest TestFlight build: everything on main up to `1b5328bf` (build 277 plus this). The Add tab's "Log voice note" card is gone; a round mic in the bottom-right corner (like Better Groceries) opens the voice note already recording. Recording shows a timer, a big round red stop and Discard; the privacy box and explainer copy are removed. A red dot on the mic means a note is waiting, and the tap opens its review. The mic sits at `insets.bottom + 48` because the iOS 26 glass tab bar takes touches in a ~40pt strip above itself.

- **Built** with `pnpm build:testflight .release/testflight-main-1b5328bf/tracking.so.ipa` in worktree `tracking-voice-mic`. IPA SHA-256 `be62b00b62a1dea67accb1c969efe8b960fed54b15866fcac76155f2dcaef0a7`; bundle has "Record voice note", no e2e token. Uploaded (altool crashed after upload, as before); VALID, internal + Friends & Family, beta review submitted, external state IN_BETA_TESTING.

## TestFlight build 277 — new plans read your history, November 19, 2026

Build 277 was the latest TestFlight build: everything on main up to `4d54fe20` (build 276 plus this). The "Did we get that right?" dictation banner in plan creation only shows while the answer box has text, so it never sits under the next, empty question. The history half is server-side and reaches every build: the classify step finds the logged activity the goal is about (name rule, then Jev on the goal's own words in any language, `plan-design/relevantActivity.ts`, main `3118b463`), reuses it, and asks "Your logs say about N a week. Still right?" (backend `plan-history-jev-20261119`).

- **Built** with `pnpm build:testflight .release/testflight-main-4d54fe20/tracking.so.ipa` in worktree `tracking-plan-polish`. IPA SHA-256 `974338289326e8d0bb0d67d82358eaf53845d53b6705e75a71fa184b42285fee`. Validated; uploaded (altool crashed after "UPLOAD SUCCEEDED", as before); VALID, internal + Friends & Family, beta review submitted, external state IN_BETA_TESTING.

## TestFlight build 276 — plan polish and learning plans, November 19, 2026

Build 276 was the latest TestFlight build: everything on main up to `c72a58ec` (build 275 plus branch `plan-polish`). Edit Plan saves from a pinned footer and asks before discarding; the coach tour runs check-in → two weeks (4 of 6, next week 5) → 6 → 5 → data; Review Changes shows the coach's 3D face; new plans get a short name; voice note waiting and saved sheets are shorter. Learning plans (`LEARNING_CATEGORIES` in `packages/prisma/follow-through/coverage.ts`) ask for a course or book while the plan is made, show a full-width "What did you cover?" after a log, let the coach suggest the next sessions when the person is clearly ahead or behind (`POST /voice-logs/coverage`), and ask once a week on the Coach tab when nothing else waits.

- **Backend:** `plan-polish-20261119` (code-only, FROM `pricing-currency-20261118`; context `deployment/tracking-plan-polish-20261119` with `rollback.sh`), live since 09:30 UTC. Replaced files matched main before the change. Live model check: pace right 9/9; the schema's first field `noteLanguage` keeps replies in the note's language.
- **Built** with `pnpm build:testflight .release/testflight-main-c72a58ec/tracking.so.ipa` in worktree `tracking-plan-polish`; native modules check passed. IPA SHA-256 `e0b6b47537878eecc3d0c5fd59f3a3d50c9de702f7eb32672a11370b0d02981d`.
- **Apple:** validated; uploaded (delivery `38084372-1fdf-4a32-879b-8261c3ad21ab`; altool crashed after the upload succeeded, as for 274–275); VALID, internal + Friends & Family, beta review accepted (IN_BETA_TESTING).
- **Checks:** Expo, web and backend typecheck; backend unit tests 101/101; e2e `outcome-onboarding`, `learning-coverage`, `plan-confidence`, `share-more` 34/34 after merging main. Not run on a phone.

## TestFlight build 275 — only weekly and quarterly plans, November 18, 2026

Build 275 was the latest TestFlight build: everything on main up to `f3e71c4d` (build 274 plus `0fc91706`). The paywall offers only `so.tracking.app.quarterly` (€26.99 / $26.99) and `so.tracking.app.weekly` (€3.99 / $3.99), each with a free first week in App Store Connect; monthly and yearly stay in App Store Connect but are no longer offered. The web paywall reads the same two plans from Stripe (`COACHING_PAYMENT_LINKS` on the server).

- **Built** with `pnpm build:testflight .release/testflight-main-f3e71c4d/tracking.so.ipa` in worktree `tracking-pricing`; ExpoHaptics, TrackingHealth, TrackingMap, TrackingWatch installed. IPA SHA-256 `9559011433a4b683f392c7c6dee9c9157137b6f86039a721093435317e9ee159`; the bundle names quarterly and weekly only, no e2e token.
- **Apple:** validated; uploaded (delivery `5959095b-cf29-427d-9f98-10e02a6eea2e`; altool crashed after the upload succeeded, as for 274); VALID, internal + Friends & Family, beta review accepted (IN_BETA_TESTING).

## TestFlight build 274 — the plan design shows its real stages, November 18, 2026

Build 274 was the latest TestFlight build: everything on main up to `c9e08aae` (build 273 plus this). While "Planning your two routes" waits (about 40 s live), three rows tick off as the server reports them: "Checking N days a week", "Helly’s steady route", "Oli’s focused route" (spinner while working, tick when done; "Usually under a minute."). The app sends a `progressId` with `design/options` and polls `GET /follow-through/onboarding/design/progress/:id` every 1.2 s; `designOptions` reports each stage (`plan-design/progress.ts`, kept 15 min in memory). No SSE: polling survives the app going to the background together with the shared design request.

- **Backend:** `plan-progress-20261118` (code-only, FROM `plan-creation-20261118`; context `deployment/tracking-plan-progress-20261118` with `rollback.sh`), live since 13:30 UTC. Replaced files matched main before the change.
- **Checks:** Expo and backend typecheck; plan-design unit tests incl. the stage order; `outcome-onboarding` + `onboarding-flow` 32/32 incl. the stages ticking off (light and dark captures in `output/onboarding-design/screens/planning-stages-*`). Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-c9e08aae/tracking.so.ipa`; IPA SHA-256 `5f6819b3eeefd085a9cca9aff75b5ef422ec0ba50f33a046a67eac6fde2a4791`; bundle has `design-stages`, no e2e token.
- **Apple:** uploaded (altool crashed after "UPLOAD SUCCEEDED"); VALID; What to Test written; internal and `Friends & Family` `IN_BETA_TESTING`, beta review submitted.

## TestFlight build 273 — plan creation survives leaving the app, November 18, 2026

Build 273: everything on main up to `a2239eb3` (build 272 plus these fixes). The owner's plan design failed with "Unable to reach the server": the phone dropped `design/options` after 19.5 s when switching apps (Caddy status 0, closed by the client), the server finished anyway and the retry started over (41 s). Now identical design requests per person share one result for 15 minutes (`plan-design/sharedRequest.ts`), and the app asks again once it is back in the foreground. Also: drafts carry a server `savedAt` and resume only within 3 days; "Did we get that right?" clears when the question changes; the baseline check accepts "pretty much nothing" (hint: "Say where you are now, even “nothing yet”"); Back from "How many days?" shows the coach's question with the answer ticked instead of asking anew.

- **Backend:** `plan-creation-20261118` (code-only, FROM `share-more-20261117`; context `deployment/tracking-plan-creation-20261118` with `rollback.sh`), live since 12:41 UTC. The four replaced files matched main before the change. Live Jev check: "Pretty much nothing…", "None yet" pass; "asdf" and a future-only goal fail.
- **Checks:** Expo and backend typecheck; `sharedRequest.test.ts` (3); `outcome-onboarding.spec.ts` 16/16 incl. Back-to-question and a dropped design request; onboarding-flow and plan-visibility pass; 4 voice-feedback tests fail on stale expectations (Settings "Languages · …" label, coach `/chat/` URL). Foreground retry not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-a2239eb3/tracking.so.ipa`; backend URL api.tracking.so. IPA SHA-256 `8aa04b16285159fdd48aa412bdf7bc996560010d7d79dd5c9892c4ba6857f4f8`; no e2e token.
- **Apple:** uploaded (altool crashed after the upload; ASC lists 273 at 12:53 UTC); VALID; What to Test written; internal and `Friends & Family` `IN_BETA_TESTING`, beta review submitted.

## TestFlight build 272 — the log celebration's step no longer bounces back, November 18, 2026

Build 272: everything on main up to `46d9fa5f` (build 271 plus this fix). On "Nice work!", the plan step that fills was a spring (damping 11) that overshot and pulled the bar back to about 75% before settling; it is now one 420 ms ease-out that stops at full. The card pop and tilt stay. No backend change.

- **Checks:** `celebration-fill.spec.ts` samples the fill every frame (before: full, then down to 0.75; after: grows once to 1.0 and stays); `log-celebration`, `share-more` specs pass; Expo typecheck. Recordings `docs/reviews/log-celebration/*-fill-fixed-dark.mp4` (web build). Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-46d9fa5f/tracking.so.ipa`; backend URL api.tracking.so. IPA SHA-256 `4a1855392697b177fdfa08eef3724c9f9dee9d944e5608e6cf6d17888f350dee`; no e2e token.
- **Apple:** validated and uploaded; VALID; What to Test written; internal and `Friends & Family` `IN_BETA_TESTING`, beta review submitted.

## TestFlight build 271 — Share more, and the first word of watch voice notes, November 17, 2026

Build 271: everything on main up to `dc57a866`. After a save, the watch shows **Share more** under the ✓ Saved, and the phone shows it on "Nice work!" and on the voice note's Saved screen: a voice note guided by "How it felt · What it was about · Anything else". Details go onto the session just saved (its amount never changes), feelings into metrics, the rest into the note. The watch says Listening, with a haptic, only once the mic delivers sound (a clipped start lost "Log" under every prompt). Backend `share-more-20261117` (code-only, context `deployment/tracking-share-more-20261117` with `rollback.sh`) went live first; voice logs prime gpt-4o-transcribe with context and the person's activity names. Voice-note recordings are kept in S3 (`users/<id>/voice-notes/`) since 17 Nov 17:06 UTC: `VOICE_RECORDINGS=store` in the server `.env`, after the privacy policy saying so went live on tracking.so (`rollback-recordings.sh` in the same context turns it off). Account deletion can't remove S3 files yet: the `tracking-so-vps` IAM user lacks `s3:ListBucket`, so `deletePrefix` fails (photos included, before this change too).

- **Checks:** backend unit tests; voice-log bench 63/63 on the new image; live follow-up extraction on 3 notes (EN + PT); Expo typecheck; `share-more.spec.ts` in light and dark (the 4 voice-log-review/logger failures also fail on main); watch sources type-checked and screenshotted in a scratch watchOS harness (`docs/reviews/share-more/`). Not run on a phone or watch.
- **Built** with `pnpm build:testflight .release/testflight-main-dc57a866/tracking.so.ipa`; backend URL api.tracking.so. IPA SHA-256 `ba5b1131b21a5fabf37a6054419380703f11a13f748e6861c82e0e153ba7df88`; the bundle has `voice-log-follow-up-guide`, the watch binary `follow_up_context`, no e2e token.
- **Apple:** validated and uploaded; VALID; What to Test written; internal and `Friends & Family` `IN_BETA_TESTING`, beta review submitted.

## TestFlight build 270 — private plans, November 17, 2026

Build 270: everything on main up to `5462e7d4`. Creating a plan asks "Who sees this plan?" after the circle step: Everyone, Hide the plan (logs still show) or Hide everything. Plan settings on iPhone and web offer the same choices and say when a shared activity keeps its logs visible. Onboarding plans still save as Private. Backend `plan-privacy-20261117` (enum value `LOGS_ONLY`, context `deployment/tracking-plan-privacy-20261117` with `rollback.sh`) went live first.

- **Built** with `pnpm build:testflight .release/testflight-main-5462e7d4/tracking.so.ipa`; ExpoHaptics, TrackingHealth, TrackingMap, TrackingWatch installed; backend URL api.tracking.so. IPA SHA-256 `be27f0fff4158765905a1391376c4a8786a33f9a7d69b47118314627be02d0e2`; the bundle contains "Who sees this plan?" and no e2e token.
- **Apple:** validated and uploaded (delivery `14642886-a7fc-4dcc-99d1-f6809f07d60f`); VALID; What to Test written; internal and `Friends & Family` `IN_BETA_TESTING`, beta review submitted.

## TestFlight build 269 — the coach lives on the Coach tab, November 16, 2026

- **No weekly review and no coach card on Home** (owner: nobody asked for it; coach interactions belong on the Coach tab). Main `5556789f`: review messages and weekly checks are never scheduled, the switches are gone from plan settings, onboarding and paywall, Home's coach note is deleted. Backend `no-weekly-review-20261116` (on `weekly-review-20261116`, which added the dated history and schema-in-prompt fixes). Build 268 went to a build stopped mid-way (it had a review drawer that was then removed).
- **Checks:** Expo typecheck; unit tests (2 heart-rate failures unrelated); Home, coach, onboarding and plan-assistance Playwright specs (3 plan-assistance failures also fail on main before this); backend tests 98/98; coach journeys 12/12. Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-5556789f/tracking.so.ipa`. IPA SHA-256 `200918bd8b069a19a46b76d6d32bde14c209cf7d4f9aeb7a25bd91973db31994`; the bundle has no `home-coach-note`.
- **Apple:** validated and uploaded (delivery `08979ec0-4526-45a0-bdc1-234e1514bb3e`); VALID; What to Test written; internal and `Friends & Family` `IN_BETA_TESTING`, beta review submitted.

## TestFlight build 267 — delete and save close at once, November 15, 2026

- **Delete Entry spun for seconds.** The server deletes in three small queries, but every `useAction` waited for `invalidateQueries()` to refetch every loaded query (plan progress recomputed, since the delete clears it) before the spinner stopped. Main `6b7ab61f` refreshes in the background, so delete, save and the other 36 actions finish when the server answers; account switching and adding an account still wait (`waitForRefresh`).
- **Checks:** Expo typecheck; full Playwright suite: 171 passed, 35 failed, and the same 35 fail with the change reverted. Not timed on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-6b7ab61f/tracking.so.ipa`; ExpoHaptics, TrackingHealth, TrackingMap, TrackingWatch installed. IPA SHA-256 `285988cdbacb7e8f2d25724a0195db5b317a21ba7655fdebe9b9ed1c5f335e87`; the bundle contains `waitForRefresh`.
- **Apple:** validated and uploaded (delivery `93824d1b-3602-4145-a2cb-0a057fa99ea6`); VALID; What to Test written; internal and `Friends & Family` `IN_BETA_TESTING`, beta review submitted.

## TestFlight build 266 — log celebration crash fix, November 15, 2026

- **Builds 263 and 265 crash on every log.** The headline blur's animated style called a plain JS helper on the UI thread (`[Worklets] Tried to synchronously call a Remote Function`), which is fatal in a release build. Expo web runs worklets on the JS thread, so every Playwright test passed. Fixed in main `e74919c6` by inlining the helper.
- **Checks:** reproduced the error, then confirmed the fix, in a fixture Debug simulator build (iOS 26, `EXPO_PUBLIC_E2E=true`): a normal log (1 of 3) and week done (the count was forced to 2 of 3 locally, not committed). Both play to the end and close; recording `docs/reviews/log-celebration/ios-sim-week-done-fixed.mp4`. Not run on a phone; sound and haptics still unverified on a device.
- **Built** with `pnpm build:testflight .release/testflight-main-e74919c6/tracking.so.ipa`. IPA SHA-256 `bf75b44171d19ef5e2bbf1a7c8948e66761ebdbb615c009d100a633ec4bd325d`.
- **Apple:** validated and uploaded; VALID; What to Test written; internal and `Friends & Family` `IN_BETA_TESTING`, beta review submitted.

## TestFlight build 265 — log celebration, November 14–15, 2026

**Build 265 is the latest TestFlight build**: everything on main up to `f1255096`. After a successful log a full-screen "Nice work!" moment plays (designed with the owner from Strava's; prototype and recordings in `docs/reviews/log-celebration/`): accent wave, icon burst, ribbons, a staggered entrance, and the plan's weekly stepper filling the new step with a small pop and tilt, a pitch-rising pop sound (`assets/sounds/step-N.wav`) and a haptic (`expo-haptics`, new native module). Completing the week fuses the bar, bursts and rains confetti, turns the ribbons orange, blurs "Nice work!" into "Week done" with a chord and a success haptic, and adds a streak week. It replaces the "Activity logged!" drawer; offline-queued logs keep "Saved for sync".

- **Build 263** (`1aed47f3`) shipped the first version: ribbons stayed blue on week done and the headline rolled; superseded. Build number 264 went to a build stopped mid-way.
- **Checks:** `tests/celebration.test.ts` (5); `e2e/log-celebration.spec.ts` (log and week done, light and dark, with video); follow-ups, logger and parity specs updated for the new flow; the remaining parity failures fail on main too. Not run on a phone: sound, haptics and native animation are unverified on a device.
- **Built** with `pnpm build:testflight .release/testflight-main-f1255096/tracking.so.ipa`; ExpoHaptics, TrackingHealth, TrackingMap, TrackingWatch installed. IPA SHA-256 `5992d078311b75d0049510e8886747e5f4f91cb644c033a49b4da9bb02db9f70`.
- **Apple:** validated and uploaded; VALID; What to Test written; internal and `Friends & Family` `IN_BETA_TESTING`, beta review submitted.

## TestFlight build 262 — the coach asks less, at the right time, November 13, 2026

Build 262 was the latest TestFlight build: everything on main up to `3ea7ff3d` (build 261 plus the coach changes). The "what got in the way?" drawer only opens when the week needs every remaining day; an answer quiets it for the rest of the week; a missed week already talked through isn't asked about again; after a trip the coach checks in the morning after the return day and nothing else asks for two more days; four sessions then a few quiet days no longer counts as slipping. The rules live in `packages/prisma/follow-through` and also run on the server (backend `coach-journeys-20261113`) and the web app (Vercel, deployed from main).

- **Checks:** `scripts/coach-journeys` (11/11 journeys; live 22/22 and 20/22 coach texts); coach unit tests; `tests/coach.test.ts` (trip tail updated); `e2e/miss-reason.spec.ts` and `e2e/home-progress.spec.ts`. `e2e/voice-feedback.spec.ts` coach case fails on main before this change too (its home-card label no longer exists). Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-3ea7ff3d/tracking.so.ipa` in worktree `tracking-voice-activity-matching`; TrackingHealth, TrackingMap, TrackingWatch installed. IPA SHA-256 `4ed208e51fd08b1797d505ac2fd1935b1c1e53031ca55561e5c2f0bd9747db2d`; the bundle contains `weekOnTheLine` and `quietThrough`.
- **Apple:** validated and uploaded; VALID; What to Test written; internal and `Friends & Family` `IN_BETA_TESTING`, beta review submitted.

## TestFlight build 261 — voice notes estimate amounts, less text on phone and Watch, November 13, 2026

Build 261 was the latest TestFlight build: everything on main up to `e459990f`. An amount said in another unit is logged as an estimate ("Log half an hour of reading" → "≈ 21 pages (from half an hour)", saved as "Estimated from half an hour"); Make changes (the Watch mic) fixes it by voice. The review has less text: no subtitles, no "Nothing is saved…" line, no private-note captions, and no note when it only repeats what was logged. Watch: no "I heard"/"Log these"/"Note" headers, no date for today, Start over as ↺ in the top bar. Backend (estimates, matching, coach history) is live separately and reaches every build.

- **Checks:** Expo typecheck; `e2e/voice-log-review.spec.ts` (new estimate case light/dark; `…makes extracted items explicit…` fails on main too, as for 258). Watch review rendered on the Apple Watch Ultra 3 simulator through a scratch swiftc harness. Not run on a phone or watch.
- **Built** with `pnpm build:testflight .release/testflight-main-e459990f/tracking.so.ipa` in worktree `tracking-voice-activity-matching` (build numbers 259 and 260 went to two builds stopped mid-way for UI changes). Log shows `Installing TrackingHealth`, `TrackingMap`, `TrackingWatch`. IPA SHA-256 `63854aa0076d8c5dc02d11d6156b277785bec6cb47fbf4d918ef3653c29f5e4d`; the bundle contains `estimatedFrom`, the Watch binary "Not logged".
- **Apple:** validated and uploaded; VALID; What to Test written; internal and `Friends & Family` `IN_BETA_TESTING`, beta review submitted.

## TestFlight build 258 — voice notes can be discarded, November 12, 2026

Build 258 was the latest TestFlight build: everything on main up to `8ec8c52a`, so build 257 plus the voice-note discard (`813a4e0d`, `2e5a9cec`) and the activity matching by meaning (`8ec8c52a`). The waiting voice note on Home has Discard and Review buttons (tap the card to review). Inside the voice note, Discard sits next to Start over under Save, and also shows while recording and while processing; it closes the drawer and clears the draft (previews are not stored server-side, so no backend change). Home and Add share the waiting note, so one left on Add shows on Home at once.

- **Checks:** Expo typecheck; voice-log Playwright specs including a new discard case (review and in-flight processing). `voice note review makes extracted items explicit` fails on main too: the fixture's only unresolved item ("next time") is coach context, so "Not included" never shows. Simulator (iOS 26.5, fixture Debug build) light and dark captures in `docs/reviews/voice-note-discard/`; discard from recording, review and the Home card checked there. Not run on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-8ec8c52a/tracking.so.ipa` in worktree `tracking-voice-note-discard`. Log shows `Installing TrackingHealth`, `TrackingMap`, `TrackingWatch`. IPA SHA-256 `3bf05a1c770f38be162f182a0aca9fb4e56547d001b587366a223d34d29be1ab`; the bundle contains "Discard voice note" and no fixture token.
- **Apple:** validation passed; delivery `f9ddba44-9709-4b87-be02-967b731164d6`; VALID; internal IN_BETA_TESTING. Adding to `Friends & Family` returned 500 twice, then 204; beta review APPROVED; external IN_BETA_TESTING.

## TestFlight build 257 — gpt-4o-transcribe and feedback on voice notes, November 12, 2026

Build 257 was the latest TestFlight build: everything on main up to `08ee8c03`. Speech to text moved to `openai/gpt-4o-transcribe` on OpenRouter (backend `stt-gpt4o-20261112`, reaches every build), and the voice-note review now shows "Did we get that right?" under the transcript. The "What went wrong?" sheet has one Done bar instead of two.

- **Built** with `pnpm build:testflight .release/testflight-main-08ee8c03/tracking.so.ipa` in worktree `tracking-stt-upgrade`. IPA SHA-256 `475ce9a7bfd2d7c52d0aab21ac21879579a717dd81bda7b328bb5defeb2f314b`. Validated, uploaded, VALID, internal + Friends & Family, beta review APPROVED.

## TestFlight build 256 — workout trends on Health & workouts and the plan page, November 9, 2026

Build 256 was the latest TestFlight build: everything on main up to `c1d8c307`. Health & workouts opens with an Apple Fitness-style card per activity done twice in the last 8 weeks (this week's km or minutes, 8 weekly bars, recent pace of the last 3 runs against the 3 before), then the 5 most recent workouts with "Show all". The plan page shows the same cards under History for workouts linked to that plan's activities, only when there is a trend.

- **Source:** main `c1d8c307`. App only; no backend change.
- **Checks:** Expo typecheck; `tests/workout-trends.test.ts`; 3 `e2e/workout-trends.spec.ts` cases. Older failures not from this change: `tests/workout-effort.test.ts` and `e2e/health.spec.ts` expect "Apple Health" where the app says "Apple Watch", and the "Manage Apple Health" button no longer exists.
- **Built** with `pnpm build:testflight .release/testflight-main-c1d8c307/tracking.so.ipa` in worktree `tracking-coach-commitment`. IPA SHA-256 `22a6a61c62bc2e18a1f5ff7b2564f861543b982743a81602692855219c6e9537`.
- **Apple:** validation passed; delivery `421ad7be-2743-4c28-acd9-2775ded88322`; processed `VALID`. Internal and `Friends & Family`, beta review `APPROVED`.

## TestFlight build 254 — "Coming up" shows every booked coach push, November 8, 2026

Build 254 was the latest TestFlight build: everything on main up to `68c747c3`. The Coach tab's "Coming up" now lists every push the coach booked: "Check-in …" for named days and trips, "Reminder …" for "remind me tomorrow" and for check-ins booked before build 251 (which had no kind and were hidden). An untagged booking counts as done after a log in the 12 hours before it, like the push.

- **Source:** main `68c747c3` (on `00909318`, so it also has build 252/253's goal-check and baseline changes).
- **Backend:** `deploy hetzner` succeeded, image `tracking-so-backend:68c747c30845`; web on Vercel.
- **Checks:** Expo, Vite and backend typecheck; 9 `e2e/miss-reason.spec.ts` cases.
- **Built** with `pnpm build:testflight .release/testflight-main-68c747c3/tracking.so.ipa` in worktree `tracking-coach-commitment`; TrackingHealth, TrackingMap, TrackingWatch installed. IPA SHA-256 `3aa62568c717b7c7672f864e6e9fb346681dc7dc12da90241cead90b376a6aea`.
- **Apple:** validation passed; delivery `b84a659e-d285-4801-bdc2-0842ea7c616e`; processed `VALID`. Internal and `Friends & Family` `IN_BETA_TESTING`, beta review `APPROVED`.

## TestFlight build 252 — goal check says what's missing, November 8, 2026

Build 252: build 251 plus, from main `51bbec50`: when the onboarding goal check fails, the hint names what is missing (a feeling, too broad, or not a goal) with an example, behind an amber warning icon in full-contrast text. The wording comes from the backend (image `51bbec501068`, live), so older builds get the new text but keep the grey icon.

- **Built** with `pnpm build:testflight .release/testflight-main-51bbec50/tracking.so.ipa` in worktree `tracking-goal-hint`. Log shows `Installing TrackingHealth`, `TrackingMap`, `TrackingWatch`. IPA SHA-256 `ebee24857b7425cc541c44b4d2661825c75b64d934f18c675ccc419650ca4536`; the Hermes bundle contains `TriangleAlert`.
- **Apple:** validated and uploaded; added to internal testers and Friends & Family, beta review submitted (WAITING_FOR_REVIEW).

## TestFlight build 251 — check-ins after the session, "Coming up", Helly's thumbs-up, November 8, 2026

**Build 251**: build 249 plus, from main `48e93c31`: the coach picks the check-in time from the person's words (a little after the time of day they said, else 20:00; today at least 45 minutes away, never after 22:00), the push says it is a check-in and is skipped once they log after booking; the Coach tab lists booked check-ins under "Coming up" (also on the web app); Talk to coach shows a bigger coach face and Helly's clay thumbs-up when you commit to a day.

- **Source:** main `48e93c31` (on `d95e59c3`). Includes `f8b5a497` (Watch mic), unlike 249. Build number 250 was not used by this session.
- **Backend:** live through `deploy hetzner`, image `tracking-so-backend:48e93c317b64` (started 11:16 UTC).
- **Checks:** 49 coach unit tests; 9 `e2e/miss-reason.spec.ts` cases (thumbs-up and the Coming up row asserted, light only); 7 live-model timing cases in `tsw-backend` ("short run today" → 20:00, "tonight after work" → 21:30, "Thursday at lunch" → 15:00, 21:40 "today" → no check). The new `sendDueReminders` integration case needs the local database on port 55432 and was not run.
- **Built** with `pnpm build:testflight .release/testflight-main-48e93c31/tracking.so.ipa` in worktree `tracking-coach-commitment`. Log shows `Installing TrackingHealth`, `TrackingMap`, `TrackingWatch`. IPA SHA-256 `6555b8b9a0853c2b5879ec0ee4b862d1712bb89fc8b8f1636f4798681f423665`; the bundle contains `coach-upcoming` and the thumbs-up webp.
- **Apple:** validation passed; delivery `26d2658d-4bd1-49d4-bae7-11e1a13bb912`; processed `VALID`; export compliance `usesNonExemptEncryption: false`. Internal and `Friends & Family` `IN_BETA_TESTING`, beta review `APPROVED`. What to Test describes the timing, Coming up and how to try it.

## TestFlight build 249 — Talk to coach holds you to the day you name, November 8, 2026

Build 249: build 248 plus the Talk to coach commitment. Naming a day ends the conversation with the coach saying the day back, when it checks in, and one line holding you to it; a check-in push is booked. Finishing the conversation answers the Coach tab alert on the server (every device) and clears the plan's notifications; backing out leaves it. Same on the web app (Vercel, deployed from main).

- **Source:** main `394a3730` (on 248's `19e9b5bb`). It does not have `f8b5a497` (Watch mic), which landed after.
- **Backend:** live through the `deploy hetzner` action, image `tracking-so-backend:394a3730bc8c` (started 10:45 UTC). The coach's wording and check-in pushes are backend-side and reach every build.
- **Checks:** 18 talk unit tests; 9 `e2e/miss-reason.spec.ts` cases including Lost motivation → "today" → alert gone without reload; 9 live-model cases run inside `tsw-backend` (no DB writes). Notification dismissal is not verified on a phone.
- **Built** with `pnpm build:testflight .release/testflight-main-394a3730/tracking.so.ipa` in worktree `tracking-coach-commitment` (branch `coach-commitment`). Log shows `Installing TrackingHealth`, `TrackingMap`, `TrackingWatch`. IPA SHA-256 `cf4b7723b61a23d3e9b814508e695f80d52f965f2aea576ca090f612003c7b69`; the Hermes bundle contains `getPresentedNotificationsAsync`.
- **Apple:** validation passed; delivery `f4047e3b-621c-496f-9fe5-91540b08a804`; processed `VALID`; export compliance `usesNonExemptEncryption: false`. Internal and `Friends & Family` `IN_BETA_TESTING`, beta review `APPROVED` (owner asked for F&F). What to Test describes the commitment flow and how to try it.

## TestFlight build 248 — plan lines on the Soon card, November 8, 2026

Build 248: build 247 plus one line per plan under the Today card in Soon (this week's sessions 🔥, the streak towards the next badge 🌱/🚀; tap opens the plan). Same on the web app (Vercel, deployed from main).

- **Source:** main `19e9b5bb` (`ac056f0e` + `19e9b5bb` on top of 247's `53f63a8c`). Shared rule in `packages/prisma/home-todo` (`homeProgress`, `streakProgress`).
- **Built** with `pnpm build:testflight .release/testflight-main-19e9b5bb/tracking.so.ipa` in worktree `tracking-soon-progress` (branch `soon-plan-progress`). Log shows `Installing TrackingHealth`, `TrackingMap`, `TrackingWatch`; native-module guard passed. IPA SHA-256 `b2ac7a339bfa6b83ca819259536961916c172c0877854806c333929544165345`; the Hermes bundle contains `home-progress`.
- **Apple:** validation passed; delivery `3eb45fcd-e2d6-4849-9039-42b48bc07400`; processed `VALID`; export compliance `usesNonExemptEncryption: false`; internal and `Friends & Family` `IN_BETA_TESTING`, beta review `APPROVED`. What to Test describes the plan lines.
- **Checked:** unit tests (`tests/home-todo.test.ts`), both apps' TypeScript, Playwright `e2e/home-progress.spec.ts` with light/dark captures in `docs/reviews/home-progress/`. The web bundle on app.tracking.so contains it. **Not run on a phone.**
- No backend change, Expo cloud build, OTA, Safari publish or App Store release.

## TestFlight build 247 — launch crash fix on main plus the plan-change sheet, November 8, 2026

Build 247 replaces build 244, which crashed at launch.

- **Why 244 crashed:** builds 231, 244 and 245 were compiled from a preserved source archive (build 191's lineage) that had no root `.easignore`. EAS fell back to that lineage's `apps/frontend-expo/.gitignore`, whose unanchored `ios/` rule dropped `modules/*/ios`. The IPAs had no TrackingWatch, TrackingHealth or TrackingMap pods, and the app aborted on start with `Cannot find native module 'TrackingWatch'` (crash logs pulled from the user's iPhone on November 8). This is the same failure as builds 162 and 164 described above. Apple Health was also silently unavailable in those builds.
- **Guard (new):** `scripts/iphone/nativeModules.ts` reads every `modules/*/ios` module from `expo-module.config.json` and fails when its class name is missing from the app binary. `verifyArtifact` (Safari path) and `testflight.ts` (`build`, `validate`, `submit`) run it. It fails build 244's IPA and passes build 235's.
- **Test install:** build 246 was a local ad-hoc build of 244's exact source with the anchored rule, installed on the user's iPhone with `devicectl` on November 8. It launched and stayed running. It was not hosted or uploaded.
- **Source:** main `c49dafff` (TestFlight build 235) plus `eab75dcc`: the plan-change review sheet ported from `2cb38baf` (plan name under "Review Changes"; sessions per week, end date and goal changes as a big before → after) and the guard. So 247 has everything on main (grouped Settings, plan page day tiles, AI consent, subscriptions, blocked people) plus the sheet. Main has no iOS widgets; nor does 247.
- **Built** with `pnpm build:testflight .release/testflight-main-eab75dcc/tracking.so.ipa` in the worktree `tracking-plan-sheet-main` (branch `plan-sheet-on-main`), release secrets copied from `tracking-so`. The log shows `Installing TrackingHealth`, `TrackingMap` and `TrackingWatch`. IPA SHA-256 `e05e2db72b7eee3df7672377d690a2c2e2b43b56aba63801c5de93845e6f75d2`; the Hermes bundle contains "sessions a week" and "Privacy & safety".
- **Apple:** validation passed; upload delivery `180be40e-39b9-4a6a-a236-ebab48256a3b`. Processed `VALID` on November 8; export compliance `usesNonExemptEncryption: false`. Internal state `IN_BETA_TESTING` (the `internal testers` group receives every build automatically; adding it explicitly returns 422). Added to `Friends & Family` and submitted for beta review; `APPROVED` within minutes, external state `IN_BETA_TESTING`. English What to Test: the launch-crash fix, grouped Settings, plan page day tiles and the at-a-glance plan-change review.
- **Checked:** the guard against 244 and 235 IPAs. The ported sheet files applied cleanly onto main; it was screenshot-checked on November 7 in the old lineage, not on main. **Not run on a phone** (build 246 proves the native fix, not 247's code).
- No Expo cloud build, OTA, Safari publish or App Store release.

## Standalone 3D onboarding — September 30, 2026, not distributed

The selected onboarding uses the original target Lottie on Welcome and Goal, and the original clay assets without blue/tinted circular backplates elsewhere. The original 3D coaches remain. Welcome now has two parts: the requested introduction, cards and commitment end with **I'm ready!**; tapping it fades the body out over 160 ms and progressively reveals **What is your age?** beneath the same target and Welcome title. Age uses the same minus / number / plus control as weekly frequency, bounded to 13–120. It prefills an existing profile age or starts at 25 for the user to adjust and confirm. **Continue** saves the chosen age before advancing to Goal; **Try again** handles save failures. Back returns to the introduction and retains the chosen age. Matching reuses the saved age, and Preview keeps it local.

Every screen change, including back navigation and same-stage coach/circle screens, replays a fast top-to-bottom entrance: each section fades for 240 ms with 55 ms between starts; actions enter last. Typing and changing options do not restart the entrance. The original target animation runs at 0.45× speed (about five seconds per loop). Reduce Motion displays `assets/animations/target-still.png` and completes section fades immediately. Other artwork stays still, apart from the existing coach confirmation gesture.

- Review: [standalone screenshot walkthrough](../../docs/reviews/onboarding-2d/index.html) contains all 16 steps in both themes: 62 actual app screenshots (15 original and 16 new per theme; the added age step has no original equivalent), plus real app journey recordings. These are Expo mobile-web renders at 390 × 664 with fixtures, not iOS simulator captures. Age 29 is example data. The earlier emoji/Lucide report is preserved beside it. Preview captures perform no profile age, plan or subscription writes.
- Checks: frontend TypeScript; the existing full onboarding behavior suite; two-part Welcome, stable header, outgoing body fade, age bounds, back navigation, profile persistence and retry, prefilled age and preview isolation; progressive fade timing, replay on back and stability during typing; light/dark journey captures and age reuse in matching; Reduce Motion still and immediate section visibility. Logs: `/private/tmp/tracking-onboarding-age-step-types.log` and `tracking-onboarding-age-step.log`. Native Maestro age/keyboard journeys are updated; this iteration has not been run in a fresh iOS binary.
- Production **build 184 failed to archive** before this final art selection: the phone and Watch ad hoc profiles do not include the EAS-selected certificate. Bundling and CocoaPods completed; signing failed. The supported local toolchain and production preflight passed. No new IPA or installation link exists for these changes.
- Preserved attempt: `.release/2026-09-30T17-53-05-989Z-e6427fc0/` (no IPA). Private log: `/private/tmp/tracking-onboarding-iphone-build.log`. The app's release folders have no retained `.p12`/credential set. Repair the app's own EAS profile/certificate pairing for **both** `so.tracking.app` and `so.tracking.app.watchkitapp` before retrying. No cloud build quota, OTA or store submission was used.
- Expo Doctor reported SDK patch drift (20/21 checks passed), unrelated to the signing failure. No dependencies were upgraded.

From this frontend directory:

```sh
node node_modules/typescript/bin/tsc --noEmit
CAPTURE_MOTION=1 E2E_WEB_PORT=8094 E2E_API_PORT=4328 DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer caffeinate -i node node_modules/@playwright/test/cli.js test e2e/onboarding-visuals.spec.ts e2e/onboarding-motion.spec.ts e2e/onboarding-flow.spec.ts --timeout=90000 --output=/private/tmp/tracking-onboarding-age-step-results
```

The original baseline is preserved under `screens/current`; the selected version uses `screens/clean-3d`. The old exploratory assets and screenshot variants are not referenced by the selected app. No new image/video API calls were required. From the repository root, regenerate the HTML with `node scripts/onboarding-art/report.cjs`.

After repairing signing, build, verify and host the **actual new artifact and build number**:

```sh
AWS_PROFILE=default NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node --import tsx scripts/iphone/cli.ts build
python3 ../../scripts/onboarding-art/verify-ipa.py /absolute/path/to/new/tracking.so.ipa ACTUAL_BUILD_NUMBER
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish /absolute/path/to/new/tracking.so.ipa
node ../../scripts/onboarding-art/verify-hosted.cjs /absolute/path/to/new/distribution.json
```

The wrapper verifies production config, bundled JS, release signing and device provisioning. The additional verifier checks the target still, original 3D assets, preserved coach artwork and target/age/reveal bundle markers. The hosted verifier checks the full IPA SHA-256, installer build and manifest identity. Keep signed URLs in ignored release outputs.
## Safari-install build 234 — Settings grouped like iOS Settings, November 6, 2026

- **Source:** main `13ea4175` (on `3ea9a86c`, TestFlight build 233's docs). Settings opens with a profile card (name, @username, plan → Account: subscription, switch account, profile fields, delete) and four groups: Coach (coach profile, notifications, languages), App (Appearance = theme mode and colour on one screen, integrations), Privacy & safety (AI features, blocked people, privacy, terms) / Get help / Preview onboarding, and Log out in a native action sheet. The sheet's close button has a solid backing. The web settings popover follows the same groups (Vercel deploy for `13ea4175` succeeded).
- **Built with the standard wrapper**, `build:iphone`, from the worktree `tracking-settings-groups` (branch `settings-groups`), with `EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP=1` and `.release/production.env.json` and `watch-device.json` copied from `tracking-sleep-minutes`.
- **Verified IPA:** `.release/2026-11-06T20-13-13-369Z-3e3ea383/tracking.so.ipa` in that worktree, SHA-256 `a859d2fadcd2b2f0fe2ce8f92b1d06ddab63f48377479363f3b1744169f8df86`; iPhone and Watch 1.0.0 (234). `codesign --verify --deep --strict` passed; the binary references TrackingWatch, TrackingHealth and TrackingMap; the Hermes bundle contains "Privacy & safety", "Switch account" and "Log out of this account?".
- **Hosted:** `distribution.json` beside the IPA; the link expires November 13, 2026. `scripts/iphone/verify-hosted.cjs` verified the installer, the manifest and all 27,198,938 IPA bytes.
- **Checked before the build:** both TypeScript projects; the settings Playwright specs (`settings-drawers`, `settings-accounts`, `drawer-motion`) in light and dark; light/dark screenshots of every new screen on Expo web and the web harness (`e2e/coach/?view=settings`). The iOS Maestro flows were updated for the new labels but not run. Not run on a simulator or a phone.
- **Backend:** none needed. Pushed with `[skip ci]`. Xcode Cloud's "App | Default" check failed on this push, as on the previous main pushes.
- **EAS build counter:** 234. No Expo cloud build, OTA or store submission.

## Safari-install build 228 — rounded sleep on the profile Health card, November 6, 2026

- **Source:** main `b09a542c` (one commit on `c3813538`, build 226's docs). The profile Health card rounded nothing, so a fractional `asleepMinutes` showed as "Sleep 7 h 58.5245000000001". It now rounds first and reads "Sleep 7h 59m", like the Sleep screen.
- **Built with the standard wrapper**, `build:iphone`, from the worktree `tracking-sleep-minutes` (branch `fix-sleep-minutes`), with `EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP=1` and `.release/production.env.json` and `watch-device.json` copied from `tracking-photo-prompt`.
- **Verified IPA:** `.release/2026-11-06T16-35-06-420Z-96e97087/tracking.so.ipa` in that worktree, SHA-256 `de92ec2c00459c3b324c3cd3d3cc532162886f0e2b467bf94c818d22458a42ea`; iPhone 1.0.0 (228).
- **Hosted:** `distribution.json` beside the IPA; the link expires November 13, 2026. `verify-hosted.cjs` verified the installer, the manifest and all 27,198,792 IPA bytes.
- **Checked before the build:** the frontend-expo TypeScript project. Not run on a simulator or a phone.
- **Backend:** none needed. The push ran "Deploy all to Production" (run 42253727015, success).
- **EAS build counter:** 228. No Expo cloud build, OTA or store submission.

## TestFlight build 227 — main with the workout photo prompt, November 6, 2026

- **Build 227 is the current TestFlight release.** Source: main `c3813538`, the same app as Safari-install build 226 (Talk to coach and the photo prompt after a fresh Watch workout). It does not have `84352bde`'s Talk-to-coach wording, which is backend-only and reaches every build once deployed. Since TestFlight build 221 it adds everything from Safari-install builds 222 to 226.
- **Built** with the standard `testflight.ts build` (local EAS, `production` profile, EAS-managed App Store credentials) from the worktree `tracking-photo-prompt`, with `EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP=1`. The first attempt stopped before compiling because the worktree had no `.release/appstore-connect/AuthKey_RRBPAL9WF4.p8`; it was copied from `tracking-testflight-220`.
- **IPA:** `.release/testflight-main-c3813538/tracking.so.ipa` in that worktree, SHA-256 `dce6d2505138e23f0bba4fbc01d699056d72361efb6cac1cb715acde4dfbf113`, with `build.log`, `validate.log` and `submit.log` beside it. iPhone 1.0.0 (227) with the Watch app embedded.
- **Checks:** production API, live Clerk key, `fixtureMode: false`; `codesign --verify --deep --strict` passed with `iPhone Distribution … (7P4CMS849D)`; the Hermes bundle contains `workout-photo-prompt`. Apple validation passed with no errors. Delivery `325550d1-5252-436d-afcb-f88ad4e3bdd0`; `processingState: VALID`; internal state `IN_BETA_TESTING`; external state `READY_FOR_BETA_SUBMISSION`, not submitted for beta review. The build expires February 4, 2027.
- No new tests beyond those recorded for Safari-install build 226. Not run on a phone. No Expo cloud build, OTA or App Store submission.
- **EAS build counter:** 227.

## TestFlight build 235 — plan page uses the homepage's day tiles, November 6, 2026

- **Source:** main `89a0e635` (on build 233's changes). The plan page's two weeks use the homepage's tiles and day rows (`features/timeline/home-todo/Days.tsx`, web `components/home-todo/Days.tsx`): open slots of a multi-activity plan show the plan's emoji, done days show the logged activity, weekday names line up, no week titles. Coach targets and guide stay under a selected session. Next week's open slot says "left next week" (was "this week"). The web app does the same. No backend change.
- **Built with** `build:testflight` from the worktree `tracking-remove-log-clutter`, after waiting for another session's local build to finish.
- **IPA:** `.release/testflight-main-89a0e635/tracking.so.ipa`, SHA-256 `276aba8ef52a4ef3f4adebdc211c19409361340ac2dd110a219e6af1b5486940`; CFBundleVersion 235. The bundle has the `plan-day` tile prefix and the "next week" slot text; "Rest day" remains only from onboarding's schedule.
- **Apple:** `validate:testflight` passed; `submit:testflight` uploaded it (delivery `11308176-cac7-412b-90a4-134b129c31e5`).
- **Checked before the build:** both TypeScript projects; 12 home and plan-week unit tests; the plan-page Playwright tests in `parity.spec.ts` ("done" is now "Done"; the next-week check taps a day with a slot); plan page screenshots in light and dark. Not run on a phone.

## TestFlight build 233 — "Soon" card, plan-level open slots, November 6, 2026

- **Source:** main `cf18d052`. The home card is titled "Soon" with no "This week"/"Next week" labels. An open weekly slot in a plan with several activities shows the plan's emoji and goal instead of its first activity; tapping it opens the logger with a choice. Days the plan pins to an activity, coach practice sessions and logged days keep their activity. The web app does the same. No backend change.
- **Built with** `build:testflight` (local EAS, `production` profile) from the worktree `tracking-remove-log-clutter`, with `EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP=1`. The first attempt failed in Prepare credentials (provisioning profile missing from `~/Library/Developer/Xcode/UserData/Provisioning Profiles`) while another session's local EAS build ran; the retry, once no other build was running, succeeded. Run iPhone builds one at a time on this Mac.
- **IPA:** `.release/testflight-main-cf18d052/tracking.so.ipa`, SHA-256 `dba016e7661977acec8e42b4275bb21273d7a7e12c58d90cae937fa102388fdc`; CFBundleVersion 233. The bundle contains `anyActivity` and no "Next two weeks".
- **Apple:** `validate:testflight` passed; `submit:testflight` uploaded it (delivery `0bb5d639-c249-4742-9d65-5bbcf8ac5084`). Shared through TestFlight, no install link (owner, November 6).
- **Checked before the build:** both TypeScript projects and the backend; 22 home and plan-week unit tests, including two new ones for plan-level slots and pinned or coach-chosen days. The "Soon" card was screenshot on the web harness; the plan-level slot was not, as the fixture has no multi-activity plan. Not run on a phone.
- **EAS build counter:** 233 (230 was started from `c5faca06` and stopped; 231 and 232 were other sessions'). A Safari IPA from `c5faca06` was also built and hosted before the switch to TestFlight; ignore it.

## Safari-install build 226 — photo after a fresh Watch workout, November 6, 2026

- **Source:** main `6a79ef07` (one commit on `4d91ae9d`, build 225's source). Logging a synced Watch workout that ended in the last three hours keeps the review open on "Add a photo?": take or pick up to five photos, attached to the log it just made, or "Not now". Older workouts, and a linked log that already has photos, close as before. The window is `PHOTO_PROMPT_WINDOW_MS` in `src/features/health/workout-model.ts`.
- **Backend:** `POST /health/apple/workouts/reconcile` now also returns `entries` (each workout's log ID and whether it has photos); older apps ignore it, and the app skips the prompt without it. The Hetzner deploy action (run 42250304271) put `ghcr.io/alramalho/tracking-so-backend:6a79ef07c9ba` live and healthy on November 6, about 16:17 UTC, with zero restarts; `/health` 200. No migration.
- **Built with the standard wrapper**, `build:iphone`, from the worktree `tracking-photo-prompt` (branch `workout-photo-prompt`), with `EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP=1` and `.release/production.env.json` and `watch-device.json` copied from `tracking-remove-log-clutter`.
- **Verified IPA:** `.release/2026-11-06T16-13-54-089Z-d3b3e22a/tracking.so.ipa` in that worktree, SHA-256 `49ea8f33a754f61a5ab71355c0e977840d11d124da4e481ea8bed3f4929c8c93`; iPhone 1.0.0 (226). The bundle contains the new prompt.
- **Hosted:** `distribution.json` beside the IPA; the link expires November 13, 2026. `verify-hosted.cjs` verified the installer, the manifest and all 27,199,156 IPA bytes.
- **Checked before the build:** both TypeScript projects; a unit test for the three-hour rule; `e2e/health.spec.ts` workout review journeys (7) including a new one that picks a photo and uploads it to the right log, in light and dark. Two older heart-rate label unit tests and three other health e2e tests already failed before this change. The reconciliation integration tests need a test database and were not run. Not run on a simulator or a phone.
- **EAS build counter:** 226. No Expo cloud build, OTA or store submission.

## Safari-install build 225 — Talk to coach, November 5, 2026

- **Source:** main `6b5f48be`. Every slipping plan alert on the Coach tab asks "What got in the way?"; each answer opens `/talk-to-coach`, one coach-written screen per turn (a line, at most one question answered by text or voice). Travelling asks when you're back and quiets the plan until then (no alert, no nudges; the streak still counts); "Not sure yet" asks again in three days. The missed-week day picker and the chat's auto-send are gone. The web app does the same.
- **Backend:** needs `POST /follow-through/plans/:id/talk` and `DELETE /follow-through/plans/:id/quiet` from `6b5f48be`. The Hetzner deploy action (run 42045447476) put `ghcr.io/alramalho/tracking-so-backend:6b5f48bebe49` live and healthy on November 5, 14:32 UTC. No migration: the quiet window lives in the coaching state JSON.
- **Built with the standard wrapper**, `build:iphone`, from the worktree `tracking-remove-log-clutter`, with `EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP=1`. The EAS counter gave 225 (224 was skipped).
- **Verified IPA:** `.release/2026-11-05T14-29-33-040Z-e6522bc9/tracking.so.ipa` in that worktree, SHA-256 `6e1f1ee5002af42b3558f6e3d35317ff6fea974d55d3047b0f52cf92ca1adccc`; iPhone and Watch 1.0.0 (225).
- **Hosted:** `distribution.json` beside the IPA; the link expires November 12, 2026. `verify-hosted.cjs` verified the installer, the manifest and all 27,191,107 IPA bytes.
- **Checked before the build:** both TypeScript projects; backend coach and follow-through tests (86); `e2e/miss-reason.spec.ts`, `messages.spec.ts` and `onboarding-flow.spec.ts` in light and dark against a scripted coach. The real model's wording was not checked, and nothing was run on a simulator or a phone.

## Safari-install build 223 — no Log buttons on the home and plan day cards, November 5, 2026

- **Source:** main `3bde6a2c` (one commit on `19dd3245`). The home card's day row shows a chevron instead of the orange Log pill (tapping it still opens the logger); the plan page's day detail loses its full-width Log button. The web app does the same. No backend change.
- **Built with the standard wrapper**, `build:iphone` (local EAS, `device-production`, EAS-managed signing), from the worktree `tracking-remove-log-clutter`, with `EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP=1`.
- **Verified IPA:** `.release/2026-11-05T09-37-09-959Z-c41adaa2/tracking.so.ipa` in that worktree, SHA-256 `61c66e492d52a7ee1c3bdbb031423989cbb7df638e1a647b8cea29617ec4a344`; iPhone and Watch 1.0.0 (223).
- **Hosted:** `distribution.json` beside the IPA; the link expires November 12, 2026. `verify-hosted.cjs` verified the installer, the manifest and all 27,191,470 IPA bytes.
- **Checked before the build:** both TypeScript projects. Not run on a simulator or a phone; no screenshots.
- **EAS build counter:** 223. No Expo cloud build, OTA or store submission.

## Safari-install build 222 — missed week picks this week's days, October 30, 2026

- **Source:** main `e0242c09` (one commit on `554f6943`). On the Coach tab, a missed week's reason no longer sends a chat message: it opens a second drawer step with this week's days and one "Plan N days" button, saved through `POST /follow-through/plans/:id/missed-week` for the coach to read. The chat loses its eye icon and Assess; Coach settings move to the Coach tab and lose the Weekly recap switch.
- **Built with the standard wrapper**, `build:iphone` (local EAS, `device-production`, EAS-managed signing), from the worktree `tracking-coach-structured`, with `EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP=1`. Signing worked normally again after the October 28 Apple renewal; no hand signing.
- **Verified IPA:** `.release/2026-10-30T13-31-41-426Z-47e3c112/tracking.so.ipa` in that worktree, SHA-256 `687d74d142e88f0bb1642a6fa95703ba63b2c85fbaa5f9c83daa337164756652`. iPhone and Watch are 1.0.0 (222); both profiles expire September 10, 2027.
- **Hosted:** `distribution.json` beside the IPA; the link expires November 6, 2026. `verify-hosted.cjs` verified the installer, the manifest and all 27,190,027 IPA bytes.
- **Checked before the build:** both TypeScript projects; the miss-reason, coach chrome and messages Playwright specs in light and dark. Not run on a simulator or a phone.
- **Backend:** needs the `missed-week` endpoint from `e0242c09`. Its first Hetzner deploy (run 41063889148) stopped at the disk check (4 GB free, 6 GB required). After removing the unused `ultron-api` images (11 GB free), the rerun passed and production runs `ghcr.io/alramalho/tracking-so-backend:e0242c0973d2` (healthy) since October 30, 20:15 UTC. The rollback image `2c8fc42e0a3e` and the previous `e3b435e3209c` are kept.
- **EAS build counter:** 222. No Expo cloud build, OTA or store submission.

## Safari-install build 220 — clearer day tiles, October 28, 2026

- **Source:** main `1104e462` (`home-tiles`, one commit on `25a71646`). Day tiles return to the first design: done is a green square with a tick, an open weekly slot a dashed box, a session shows its amount; "Next two weeks" titles the section. Circle cards leave the homepage on iPhone and web.
- **Built and signed exactly as build 219**, from a detached worktree `tracking-release-220` at `1104e462` with the same profiles, identity and entitlements; `CFBundleVersion` 220.
- **Verified IPA:** `.release/b220-1104e462/tracking.so.ipa` in that worktree, SHA-256 `99027ea50bcb9e36eab5ab4621d833a7d43760594bfbf66e873b422a8dbcfb24`; the wrapper's checks passed. iPhone and Watch are 1.0.0 (220).
- **Hosted:** `.release/2026-10-28T11-13-22-640Z-d4c64d3f/distribution.json`; the link expires November 4, 2026. `verify-hosted.cjs` verified the installer, the manifest and all 27,207,754 IPA bytes.
- **Checked before the build:** both TypeScript projects, the 7 home-todo tests, and the homepage on the fixture simulator build and the web harness in light and dark. Not run on a phone.
- **EAS build counter:** was 217 remotely at the time; TestFlight builds 220 and 221 have since moved it to 221 (see below).
- No Expo cloud build, OTA, store submission or backend deploy (`[skip ci]`).

## Safari-install build 219 — two weeks on the homepage, October 27, 2026

- **Source:** main `e948b278` (`home-two-weeks`, one commit on `e3b435e3`). Homepage: this week and next across every plan, a Today list with Log (and on iPhone the coach's session time, opening its timer), and one coach note picked from the Coach tab's list by `pickCoachNote`. Plan cards and "Up next" leave the homepage; circle cards stay.
- **Built and signed as build 218 was** (Xcode's account check still applies): `expo prebuild --platform ios --clean` with the wrapper's `buildEnvironment()` plus `EAS_BUILD_PROFILE=device-production`, `CFBundleVersion` 219, `LANG=en_US.UTF-8 pod install`, an unsigned `xcodebuild archive`, then profiles `4ba4af8e…` (phone) and `e0c20787…` (Watch) embedded and each framework, the Watch app and the app signed with the `iPhone Distribution … (7P4CMS849D)` identity and build 218's entitlements. The release source was a detached worktree at `e948b278`, with `.release/production.env.json` and `watch-device.json` copied from `tracking-release-213`.
- **Verified IPA:** `.release/b219-e948b278/tracking.so.ipa` in that worktree, SHA-256 `30e756855cbb86896ffa1cf86327ba84f3fdc5852494eed0a229e5f0e58e4f08`. The wrapper verified production API and live Clerk, fixture auth excluded, strict signatures and phone/Watch provisioning. iPhone and Watch are 1.0.0 (219).
- **Hosted:** `.release/2026-10-27T11-31-54-764Z-a33c78c5/distribution.json`; the link expires November 3, 2026. `verify-hosted.cjs` verified the installer, the manifest and all 27,209,583 IPA bytes.
- **Checked before the build:** both TypeScript projects, 7 new home-todo tests (UTC and Lisbon), and the homepage on a fixture-backed iOS 26.5 simulator build of the same source plus the web component harness, light and dark. The edited `sessions-ios.yaml` Maestro flow was not run. The release IPA itself was not run on a phone.
- **EAS build counter:** the remote iOS counter is still at 217, and 218 and 219 were used locally (see build 220 for the current number).
- No Expo cloud build, OTA or store submission. No backend deploy: this push carries `[skip ci]`; Vercel deploys the web app from main regardless.

## Safari-install build 218 — the October 19 release, October 19, 2026

- **Source:** main `adad6b93`. That is `f3ca1bfe` (the merge of `home-one-card-per-plan`, `web-native-onboarding`, `app-store-consent`, `activity-merge`, `coach-say-hi-first`, `coach-chat-ui` and `coach-tab`) plus the `.easignore` line for `packages/prisma/activity-duplicates.ts`. Without that line, build 216 failed to bundle JavaScript.
- **Signing by hand.** Builds 214, 215 and 217 failed at the archive step. Xcode claimed phone profile `4ba4af8e…` lacks Push Notifications and Sign In with Apple, and Watch profile `e0c20787…` lacks Sign In with Apple, although both profiles contain them. It is the account-side check (`areFeaturesUpToDate: 0`) that already broke build 212's export, and refreshing Xcode → Settings → Accounts did not help (an Apple support case is open). Build 218 was therefore made without Xcode signing:
  1. `expo prebuild --platform ios --clean` with the wrapper's environment (`.release/production.env.json` values, `NODE_ENV=production`, `EXPO_NO_DOTENV=1`, `EXPO_NO_CAPABILITY_SYNC=1`) **and `EAS_BUILD_PROFILE=device-production`**. Without the profile, `with-release-privacy` keeps the dev launcher's `NSLocalNetworkUsageDescription`, and the wrapper rejects the IPA.
  2. Set `CFBundleVersion` to 218, run `LANG=en_US.UTF-8 pod install` (CocoaPods fails under a non-UTF-8 locale), then `xcodebuild archive` (workspace, scheme `trackingso`, Release, `generic/platform=iOS`) with `CODE_SIGNING_ALLOWED=NO CURRENT_PROJECT_VERSION=218 MARKETING_VERSION=1.0.0`.
  3. Embed the installed profiles `4ba4af8e…` (phone) and `e0c20787…` (Watch). Sign each framework, then `Watch/TrackingWatch.app`, then the app, with the existing `iPhone Distribution … (7P4CMS849D)` identity. Entitlements are build 212's minus the App Group (`app-store-consent` dropped it): the phone gets `aps-environment=production`, Sign In with Apple, HealthKit and background delivery; the Watch gets Sign In with Apple.
  4. Zip `Payload/` into the IPA and run `build:iphone:publish <ipa>`. The wrapper's checks are unchanged.
- Bundle layout, `Info.plist` and app config match build 212, apart from this release's intended changes: the permission strings, approximate location, no Face ID string, no App Group.
- **Verified IPA:** `tracking-release-213/apps/frontend-expo/.release/b218-adad6b93/tracking.so.ipa`, SHA-256 `0d764a2ded83648af62fab83712113cc848b2919c23584754f262ba21c69a9da`. iPhone and Watch are 1.0.0 (218), with TrackingWatch, TrackingHealth and TrackingMap.
- **Hosted:** `.release/2026-10-19T13-20-24-184Z-58e3ff9e/distribution.json`; the link expires October 26, 2026. `verify-hosted.cjs` verified the installer, the manifest and all 27,329,463 IPA bytes.
- **Not checked:** it was not run on a simulator or a phone. Every test that fails on `release-213` also fails on clean main; the Coach tab tests were updated in `fccb002b`.
- **EAS build counter:** the remote iOS counter is at 217, but 218 was used locally. Before the next EAS build, run `eas build:version:set -p ios -e device-production` (interactive) and set it to 218, or the next build will also be 218.
- No Expo cloud build, OTA or store submission.

## Safari-install build 212 — one home card per plan, October 19, 2026

- Local production release from branch `home-one-card-per-plan` (`6a6105be`, on main `6e4f090c`): build 211 plus the home grid showing one card per plan. A plan's circle no longer gets a second card; its members appear as faces in the plan card's corner (green ring = on track, a dashed spot while the circle is forming), and tapping the faces opens the circle. A circle whose plan has no home card keeps its own card. The web app does the same. No backend change.
- **Xcode's export step failed, the archive did not.** `xcodebuild -exportArchive` rejected the same ad hoc profiles build 211 shipped with (phone `4ba4af8e…`, Watch `e0c20787…`), saying they lack Push Notifications and Sign In with Apple, although both profiles' entitlements contain them (the distribution log shows `areFeaturesUpToDate: 0`, i.e. Xcode's account view of the App ID, not the profile). The archive `~/Library/Developer/Xcode/Archives/2026-10-19/trackingso 2026-10-19 09.25.11.xcarchive` was signed and passed `codesign --verify --deep --strict`; its `trackingso.app` was zipped as `Payload/` into the IPA and then verified and published by the wrapper (`cli.ts publish`). If export fails like this again, check Xcode → Settings → Accounts for the team first.
- The fresh worktree needed the ignored `.release/production.env.json` and `.release/watch-device.json`, copied from `tracking-clean-feed-card`.
- Verified IPA: `tracking-home-cards/apps/frontend-expo/.release/2026-10-19T08-23-43-085Z-cd7bca19/tracking.so.ipa`, SHA-256 `b62d4d7b31b2e543066e0137ab11142295080f395cb8ecb172a196b1c26373a2`; iPhone and Watch build 212. The binary contains TrackingWatch, TrackingHealth and TrackingMap.
- Hosted: `.release/2026-10-19T08-29-29-096Z-35c6ced1/distribution.json` in the same worktree; the link expires October 26, 2026. `verify-hosted.cjs` (from `tracking-circles`) verified the installer, manifest and all 27,319,063 IPA bytes. Checked as Expo web renders (`e2e/home-circle-faces.spec.ts`, light and dark) and the web card in a render harness; not run on a simulator or phone. No Expo cloud build, OTA or store submission.

## Safari-install build 211 — cleaner activity cards, October 15, 2026

- Local production release from main `324b93ad`: build 210 plus activity cards (home, profile, circle feed) without the circle tag ("💪 train 4 times a week") and the week chip ("2 of 4 this week"); the circle board still shows weekly progress as dots. The web app drops them too. No backend change.
- Verified IPA: `tracking-clean-feed-card/apps/frontend-expo/.release/2026-10-15T17-00-44-659Z-3fe40595/tracking.so.ipa`, SHA-256 `a3a585b9340f89c88ae00cc74a97fd408480ecc0e00d636fb45126941c4e3d1f`; iPhone and Watch build 211. The wrapper's checks passed; the build installed TrackingWatch, TrackingHealth and TrackingMap.
- Hosted: the newest `.release/2026-10-15T17-0*/distribution.json` in the same worktree; the link expires October 22, 2026. `verify-hosted.cjs` verified the installer, manifest and all 27,183,615 IPA bytes. Checked as Expo web renders (`e2e/circle-momentum.spec.ts`, light and dark); not run on a simulator or phone. No Expo cloud build, OTA or store submission.

## Safari-install build 210 — "how sure are you?" before the plan starts, October 15, 2026

- Local production release from branch `plan-confidence` (`67a5bc65` + docs, on main `02315ff3`), so it has everything in build 208 plus the confidence step: after the coach and circle steps and right before the paywall, an animated 1–10 dial about the exact plan, a lighter plan below 7 (Helly's route instead of Oli's, or one time fewer a week for a habit), then "why an 8, and not a 5?" / "what would make it a 7?" typed or dictated. "Plan this with my coach" asks it after the preview.
- Needs the `plan-confidence-20261015` backend, live since October 15 16:30 UTC (see [deployment](../../hetzner/MIGRATION.md)); older builds keep working against it.
- Verified IPA: `tracking-plan-confidence/apps/frontend-expo/.release/2026-10-15T16-31-12-290Z-51a6dfdf/tracking.so.ipa`, SHA-256 `a8ee2feabd353c63d9af8d774d21444c0d0899596eeeece5bb3e409367d08e21`; iPhone and Watch build 210. The wrapper's checks passed; `codesign --verify --deep --strict` passed; the binary contains TrackingWatch, TrackingHealth and TrackingMap; the Hermes bundle contains the dial, the lighter-plan offer and the why screen.
- Hosted: `.release/2026-10-15T16-31-12-290Z-51a6dfdf/distribution.json` in the same worktree; the link expires October 22, 2026. `verify-hosted.cjs` verified the installer, manifest and all 27,184,283 IPA bytes. Screens were checked as Expo web renders (light and dark, `e2e/plan-confidence.spec.ts`); not run on a simulator or phone, and the dial's voice glow is untested. No Expo cloud build, OTA or store submission. TestFlight build 206 remains the current TestFlight release (209 is still blocked by the expired Apple agreement).

## TestFlight build 209 — Apple Watch stays signed in, October 15, 2026: built, NOT uploaded

- Built locally from main `2bb803e8`: TestFlight build 206 plus the watch login fix (see build 208 below). The web-push commit on top touches only the backend and the web app.
- IPA: `.release/testflight-watch-session/tracking.so.ipa` in the `tracking-watch-session` worktree (SHA-256 `7049016725f3dc1848d8e08b2dcb25da6aa38aa0b1978f5ead4b7da581717089`), version 1.0.0 (209), iPhone and Watch, `build.log` beside it. `codesign --verify --deep --strict` passed; `Podfile.lock` lists TrackingWatch, TrackingHealth and TrackingMap; the Watch binary contains the new keychain and refresh code.
- **Not validated or uploaded:** App Store Connect answers every request with `FORBIDDEN.REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED` (altool reports "Cannot determine the Apple ID from Bundle ID"). Once the owner accepts the agreement in App Store Connect, run `testflight.ts validate` and `submit` on this IPA. TestFlight build 206 remains the current release.
- The backend half is live as `watch-auth-20261015` (see [deployment and rollback](../../hetzner/watch-auth-overlay.Dockerfile)).

## Safari-install build 208 — Apple Watch stays signed in, October 15, 2026

- Local production release from branch `watch-session-consistency` (`ae9ff5ff`, on main `e7aae2d3`), so it has everything in TestFlight build 206 plus the watch login fix. The watch had kept returning to the Sign in with Apple screen because: the iPhone told it to sign out on every app launch while Clerk was still loading; the watch saved its login readable only while unlocked, so a background launch off the wrist found nothing; any 401 from an API call signed it out instead of refreshing; and the replayed application context could undo a sign-in made on the watch.
- The backend half (database errors during watch auth answer 500 instead of 401) went live on October 15 as overlay `watch-auth-20261015`; the app fix does not need it.
- Verified IPA: `tracking-watch-session/apps/frontend-expo/.release/2026-10-15T14-08-17-757Z-c507d72d/tracking.so.ipa`, SHA-256 `246414b56c5ff096a9fe2b7d7c91eff2ba1fb90281dc80b2ec75baa814ee3eb3`; iPhone and Watch build 208. The wrapper's checks passed; the Watch binary contains the new keychain and refresh code; `Podfile.lock` lists TrackingWatch, TrackingHealth and TrackingMap.
- Hosted: `.release/2026-10-15T14-12-45-783Z-205fc72b/distribution.json` in the same worktree; the link expires October 22, 2026. `verify-hosted.cjs` verified the installer, manifest and all 27,172,074 IPA bytes. Checks: Swift typecheck for watchOS and the phone module, Expo and backend typecheck. Not run on a simulator or a real watch. No Expo cloud build, OTA or store submission.

## Safari-install build 205 — everything on main plus the streak explainer, October 2, 2026

- Local production release from main `d3bf7bf9`, the same commit as TestFlight build 204: the streak explainer drawer, dictation feedback and languages, the explained missed-week sheet and clay coach figures, the smooth heart-rate chart, account switching and the Metrics redesign. All the backend it needs is live (`voice-languages-20261002`).
- Verified IPA: `tracking-voice-feedback/apps/frontend-expo/.release/2026-10-02T15-47-05-333Z-c3718796/tracking.so.ipa`, SHA-256 `dfb41f0ac4d538afb38fea44e069d7f815ca40bb95f094bafb6dac4f6892fed1`; version 1.0.0, iPhone and Watch build 205. The wrapper's production-config, bundled-JavaScript, signing and device-provisioning checks passed; the bundle contains the explainer, the dictation banner, `heart-rate-line` and the account switch route; `Podfile.lock` lists TrackingWatch, TrackingHealth and TrackingMap.
- Hosted: `.release/2026-10-02T15-56-49-121Z-26942cb2/distribution.json` in the same worktree; the link expires October 9, 2026. `scripts/iphone/verify-hosted.cjs` verified the installer, manifest and all 27,161,323 IPA bytes against the local hash (its first attempt ended in `fetch failed`; the retry passed). Build 196 is superseded. Installation on a physical device has not been observed. No Expo cloud build, OTA or store submission.

## Safari-install build 196 — dictation feedback, languages and the missed-week sheet, October 2, 2026

- Local production release from branch `voice-feedback` (`c71631f0`, on main `539cbb44`). After every dictation a banner asks "Did we get that right?"; thumbs down opens "What went wrong?", and "Wrong language" leads to "Which languages do you speak?" (also Settings → Languages). The "missed last week" sheet shows the server's own count and explains a second one-short week; it, the coach chat header, the inbox row and coach settings use the clay coach figures. The badge explainer prints the shared streak rule.
- Needs the `voice-languages-20261002` backend, which went live at 11:26 UTC the same day (see [deployment and rollback](../../hetzner/MIGRATION.md)); the build was hosted about half an hour before that.
- Verified IPA: `tracking-voice-feedback/apps/frontend-expo/.release/2026-10-02T10-48-34-753Z-b85a0228/tracking.so.ipa`, SHA-256 `e2a6fffe44fd94b1accd533374de1c175124cdcb53c625f6b065ca41bf226dc4`; version 1.0.0, iPhone and Watch build 196; profiles expire September 10, 2027. The wrapper's production-config, bundled-JavaScript, signing and device-provisioning checks passed; the bundle contains the new screen text and both clay figures; `Podfile.lock` lists TrackingWatch, TrackingHealth and TrackingMap.
- Hosted: `.release/2026-10-02T10-53-32-338Z-e8176002/distribution.json` in the same worktree; the link expires October 9, 2026. The publisher's own fetch check failed with `fetch failed` after uploading (as with build 190); `scripts/iphone/verify-hosted.cjs` then verified the installer, manifest and all 27,150,637 IPA bytes against the local hash.
- Checks: Expo typecheck clean; 4 dictation unit cases; 10 browser cases in light and dark (`e2e/voice-feedback.spec.ts`, `e2e/miss-reason.spec.ts`), screens in `docs/reviews/voice-feedback/`. These are Expo mobile-web renders; nothing was run on a simulator or phone, so recording, the banner and the drawers on a real iPhone are not confirmed. `comments`, `messages`, `inline-coach` and `settings-drawers` browser suites fail the same 15 cases on untouched main. Two `workout-effort` unit cases fail and were not checked against main. It predates the smooth heart-rate chart on main and does not have it; TestFlight build 199 has both. No Expo cloud build, OTA or store submission.

```sh
cp -p ../tracking-circle-momentum/apps/frontend-expo/.release/{production.env.json,watch-device.json} apps/frontend-expo/.release/
env -u SDKROOT PATH=/private/tmp/tracking-pnpm-bin:$PATH \
  DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer AWS_PROFILE=default \
  EAS_LOCAL_BUILD_SKIP_CLEANUP=1 EAS_LOCAL_BUILD_WORKINGDIR=/private/tmp/tracking-voice-feedback-device-build \
  pnpm --filter frontend-expo build:iphone:local
AWS_PROFILE=default pnpm --filter frontend-expo build:iphone:publish "$PWD/apps/frontend-expo/.release/2026-10-02T10-48-34-753Z-b85a0228/tracking.so.ipa"
(cd apps/frontend-expo && node scripts/iphone/verify-hosted.cjs .release/2026-10-02T10-53-32-338Z-e8176002/distribution.json)
```

## Safari-install build 194 — circle momentum, in-app invites and native-feeling drawers, October 1, 2026

- Local production release from commit `ee86cd2f`, now on main. On the circle screen: the orbit header, the "Past weeks" row and sheet, the week chip on circle logs, "Turn off Helly's posts" / "Mute notifications", and "Invite to circle" (friends with an Invite button, plus "Share a link"; open spots open it too). The shared drawer (`LoggingDrawer`, used by Settings and about 15 other sheets) now fades its dim in place and slides only the sheet, which follows a downward drag.
- Needs the `circle-momentum-20261001` backend, which is live (see [deployment and rollback](../../hetzner/MIGRATION.md)). Web deployment `tracking-software-vite-7rv3tq0gx` is active at `https://app.tracking.so`; `tracking-software-vite-3on5njybl` is the rollback target. On the live site a circle invite link returns the circle's own preview tags to iMessage and WhatsApp crawlers and the normal app to browsers.
- Verified IPA: `tracking-circle-momentum/apps/frontend-expo/.release/2026-10-01T20-04-55-248Z-21a5437c/tracking.so.ipa`, SHA-256 `54024d06c0e793cc4a8e5498a4fc3ce78f3a797ef6b0d18eaf3b86a9ec17b485`; version 1.0.0, iPhone and Watch build 194; profiles expire September 10, 2027. The wrapper's production-config, bundled-JavaScript, signing and device-provisioning checks passed, and the bundle contains the new screen text. The signed link is in `distribution.json` beside the IPA and expires October 8, 2026. Build 193 (the same without invites and the drawer change) is superseded.
- Checks: Expo and Vite typecheck, 55 backend circle and preview tests, 5 circle model tests, and the browser tests `e2e/circle-momentum.spec.ts` (light and dark, screens in `docs/reviews/circle-momentum/`) and `e2e/drawer-motion.spec.ts`. The drawer's feel on a real iPhone and installation are not confirmed. The same source went to TestFlight as build 195. No Expo cloud build, OTA or store submission was used.

## Safari-install build 188 — circle encouragement, September 30, 2026

- Local production release from `9cce3691`, preserving current main `eda9fab9` and adding encouragement `0022291e`. Tapping the circle hand opens “Motivate Alex” with their avatar and a blank personal message; opening/dismissing sends nothing. Only Send delivers a private message through the ordinary chat notification path. Both circle board and plan entry points use this flow, on Expo and Vite.
- Verified IPA: `/Users/alramalho/workspace/tracking.so/tracking-circles/apps/frontend-expo/.release/circle-encouragement-b188/tracking.so.ipa`. SHA-256 `199142f74141b5719076ec80762d6b6661622450f00d547429446c11748301c7`; version 1.0.0, iPhone and Watch build 188. Strict release signatures, registered phone/Watch provisioning, production API/live Clerk, fixture exclusion and bundled JavaScript passed. TrackingWatch, TrackingHealth and TrackingMap were installed and compiled; the encouragement copy was checked in the exact Hermes bundle.
- Hosted installer record: `.release/2026-09-30T21-43-57-519Z-11c2bded/distribution.json` in the same worktree. Installer, manifest identity and all 28,135,732 hosted IPA bytes passed SHA-256 verification. The seven-day link expires October 7, 2026; the precise expiry and private signed URL remain in the ignored record. Installation on a physical device has not been observed.
- Expo typecheck, Vite production build/typecheck, 17 backend circle integration cases, 3 circle model cases and 2 light/dark phone browser cases passed. The browser suite verifies no request on opening/dismissing, no legacy nudge, retained draft/retry after failure and explicit Send. [Walkthrough and actual app captures](../../docs/reviews/circle-encouragement/index.html) use illustrative members.
- Web deployment `dpl_Dn8gZhBeDshotj5QcgKKYpkP8FsV` is active at `https://app.tracking.so`; complete HTML, JS/CSS and lazy-loaded drawer/circle assets match the local production output. Previous deployment `dpl_9ZsEHWa7DiZ8ZiajUGTaHqkZrYNg` remains the rollback target. The backend is `circle-encouragement-20260930`; see [deployment and rollback](../../hetzner/MIGRATION.md#circle-encouragement--active-since-september-30-2026). No schema migration.
- Build 187 was interrupted before export to rebuild with the newer main commits; it produced no IPA and was never published. Build 188 used the app’s existing matched iPhone/Watch ad hoc credentials downloaded locally, without creating a certificate/profile. No cloud build, OTA or TestFlight publication occurred; build 177 remains the recorded TestFlight release.

The build used a clean integration clone at `/private/tmp/tracking-encouragement-integrated`, with the existing workspace dependencies and production environment copied into ignored paths. Preserve the root `.easignore`. For a local matched-credentials build, run EAS credentials in this app directory, select `device-production` → `credentials.json` → Download → Ad hoc, and use the downloaded `credentials.json`/`credentials/ios` only in the local build source (never track them). Set `build.device-production.credentialsSource` to `local` in that build copy’s `eas.json`; keep the tracked default intact. On this Mac:

```sh
cd /private/tmp/tracking-encouragement-integrated/apps/frontend-expo
PNPM_MANAGE_PACKAGE_MANAGER_VERSIONS=false pnpm dlx eas-cli@24.0.0 credentials --platform ios
EAS_PROJECT_ROOT=/private/tmp/tracking-encouragement-integrated \
PNPM_MANAGE_PACKAGE_MANAGER_VERSIONS=false AWS_PROFILE=default \
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' \
node --import tsx scripts/iphone/cli.ts build
```

Build 188’s source archive, local build profile, build log and `verified.json` are beside the preserved IPA. Publish that exact IPA and check the exact hosted bytes from the original worktree:

```sh
cd /Users/alramalho/workspace/tracking.so/tracking-circles/apps/frontend-expo
AWS_PROFILE=default DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' \
node --import tsx scripts/iphone/cli.ts publish .release/circle-encouragement-b188/tracking.so.ipa
node scripts/iphone/verify-hosted.cjs .release/2026-09-30T21-43-57-519Z-11c2bded/distribution.json
```

The hosted-byte checker GETs the exact installer, follows its manifest, checks build/bundle metadata and hashes the full IPA against the local verification record. Open the returned HTTPS page in Safari and tap **Install on iPhone**. Signed links stay out of tracked docs.

## Safari-install build 176 — Circles and the clay onboarding, September 29, 2026

- Local production build from `fdfc4742` (worktree `tracking-circles`), iPhone and Watch targets, production API and live Clerk, bundled JavaScript. Verified by `build:iphone` and hosted as a Safari install link (7-day presigned link in `.release/2026-09-29T11-17-22-270Z-300bce60/distribution.json`, not written here). IPA SHA-256 `74f529adc92b34cef970d234d16ad68b78fbbc805eee48f9a1004562d9ff61b7`.
- Contains: the welcome screen and redesigned onboarding (clay illustrations, header progress line, one accent button), the circle steps and match screen, circles with photo proof, Search → Circles, circle squares and pills, clay coaches, light default. The `main.jsbundle` strings and the new location purpose text were checked in the exact IPA.
- Needs the `circle-proof-20260929` backend (live). Not a TestFlight upload; build 175 stays the current TestFlight release.

## TestFlight builds 220 and 221 — everything on main, October 28, 2026

- **Build 221 is the current TestFlight release.** Source: main `1104e462` (Safari-install build 220's app: clearer day tiles, "Next two weeks", no circle cards on the homepage) plus `e524cb5f`, which adds `!/packages/prisma/home-todo` to the root `.easignore`. Since TestFlight build 206 it adds the Coach tab (Metrics moves to Profile → Check-ins), the floating coach chat and "coach says hi first", Plans trimmed to the week ahead, the two-week homepage with one coach note, the Apple Watch staying signed in, App Store consent and privacy, duplicate-activity merge and the native onboarding. No backend change.
- **Build 220** is main `e948b278` (Safari-install build 219's app) plus the same `.easignore` line. `1104e462` landed while it was building, so it lacks the clearer day tiles. Safari-install build 220 is a different, hand-signed binary of `1104e462`; the two 220s share only the number.
- **Why TestFlight lagged:** the Apple Developer membership expired on October 11 and the Paid Apps Agreement on October 10, so App Store Connect answered `FORBIDDEN.REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED` and build 209 was never uploaded. Both were renewed on October 28. The lapsed membership is probably also why Xcode rejected the signing profiles for builds 212–220; builds 220 and 221 signed through EAS normally.
- **Built** with the standard `testflight.ts build` (local EAS, `production` profile, EAS-managed App Store credentials) from a detached worktree `tracking-testflight-220`. Two attempts at 220 failed first: `expo doctor` timed out and EAS build-tools then crashed with `kill ESRCH` (avoid it with `EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP=1`); then the JavaScript bundle could not resolve `@tsw/prisma/home-todo` (the `.easignore` line). Each failed attempt used up a remote build number, so the counter was set back to 219 before each retry.
- **IPAs** in that worktree, with `build.log`, `validate.log` and `submit.log` beside each:
  - 221: `.release/testflight-b221/tracking.so.ipa`, SHA-256 `3904113f232a6c6fca4044cb6065b22f0f23e46b201ab714640c362f839088fb`; delivery `61b155af-4692-4e72-b4b7-e246bebeca34`.
  - 220: `.release/testflight-b220/tracking.so.ipa`, SHA-256 `0c9824c94d219d0b34bab131d4c8711e8a8875069b46d04123eaf1244ed127dc`; delivery `2fc5bf0b-00de-4b6f-aec5-feb145d28971`.
- **Checks on both:** iPhone and Watch are 1.0.0 at the build number. Production API, live Clerk key, `fixtureMode: false`. `codesign --verify --deep --strict` passed with `iPhone Distribution … (7P4CMS849D)`; both App Store profiles expire September 10, 2027. `Podfile.lock` lists TrackingWatch, TrackingHealth, TrackingMap, ExpoIap and ExpoSecureStore. The Hermes bundle contains `home-todo`, "Open coach message" and `/auth/switch-tokens`; 221's also contains "Next two weeks". Apple validation `VERIFY SUCCEEDED with no errors`; `processingState: VALID`; internal state `IN_BETA_TESTING` (internal testers group); external state `READY_FOR_BETA_SUBMISSION`, not submitted for beta review.
- Expo typecheck on each release source. No new unit or browser runs: the app source is Safari builds 219 and 220's, whose checks are recorded with them. Not run on a phone. No Expo cloud build, OTA or App Store submission.
- **EAS build counter:** 221. The next EAS build gets 222. A hand-built release should take 222 or later, not reuse a TestFlight number.

```sh
cd apps/frontend-expo
env -u SDKROOT EAS_BUILD_DISABLE_EXPO_DOCTOR_STEP=1 DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 \
  EAS_LOCAL_BUILD_SKIP_CLEANUP=1 EAS_LOCAL_BUILD_WORKINGDIR=/private/tmp/tracking-testflight-221-build \
  node --import tsx scripts/iphone/testflight.ts build .release/testflight-b221/tracking.so.ipa
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node --import tsx scripts/iphone/testflight.ts validate .release/testflight-b221/tracking.so.ipa
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node --import tsx scripts/iphone/testflight.ts submit .release/testflight-b221/tracking.so.ipa
```

## Previous TestFlight release — build 206, October 2, 2026

- Build 204 plus the Metrics refinement from `5b70ccf0` (too-early rows folded into one line, metric pills on one scrolling row, no repeated "Check-ins" heading). Built locally from main `6e0fb61b`, so it matches main: smooth heart-rate chart, account switching, Metrics redesign, dictation feedback and languages, the explained missed-week sheet and the streak explainer. No backend change; `account-switch-20261001` and `voice-languages-20261002` are live.
- IPA: `.release/testflight-main-6e0fb61b/tracking.so.ipa` in the `tracking-heart-rate` worktree (SHA-256 `72cc307dbaf89cbf6bf79d65ab9fde7139abb87b55139d1ec83178084db0baf6`), version 1.0.0 (206), iPhone and Watch, `build.log` and `submit.log` beside it. Embedded config: production API, live Clerk key, `fixtureMode: false`. `codesign --verify --deep --strict` passed; `Podfile.lock` lists TrackingWatch, TrackingHealth, TrackingMap, ExpoIap and ExpoSecureStore; the Hermes bundle contains `findings-more`, `streak-explainer`, `heart-rate-line`, `/auth/switch-tokens` and "Did we get that right?". Apple validation: `VERIFY SUCCEEDED with no errors`. Delivery `4ff71ee5-e887-4e4a-be44-b3551a1e370e`; App Store Connect `build-status: VALID`.
- Checks on `6e0fb61b`: Expo typecheck and 133 of 135 app unit tests (the 2 workout-effort failures already fail on main); the browser cases are the ones listed for builds 203 and 204 and for the refinement. Installation on a phone has not been observed, and which tester groups received the build was not checked. No Safari-install build of this commit (205 lacks the refinement). No cloud build, OTA or App Store submission.

## Previous TestFlight release — build 204, October 2, 2026

- Build 203 plus the streak explainer: tapping a flame under a plan's grid opens a drawer titled with the plan's streak, with one example week per outcome drawn as dots for the plan's own weekly target (completed +1, one session short holds, missed −1), then "Your last weeks" with the server's counts. The wording comes from `packages/prisma/follow-through/streak.ts`. Built locally from main `d3bf7bf9`. App-only; needs no backend beyond the live `voice-languages-20261002`.
- IPA: `.release/testflight-streak-explainer/tracking.so.ipa` in the `tracking-voice-feedback` worktree (SHA-256 `b10f69ca8a6e4344c9624c9b4ddef54aa2ce24c6173b5fe03f3aa57a5ee09a08`), version 1.0.0 (204), iPhone and Watch. Embedded config: production API, live Clerk key, `fixtureMode: false`. `codesign --verify --deep --strict` passed; `Podfile.lock` lists TrackingWatch, TrackingHealth, TrackingMap and ExpoIap; the Hermes bundle contains the explainer, the dictation banner, `heart-rate-line` and the account switch route. Apple validation: `VERIFY SUCCEEDED with no errors`. Delivery `981f1c68-f9f3-479e-bb41-a9039bd998c0`; App Store Connect `build-status: VALID`.
- Checks: Expo typecheck clean; 5 explainer unit cases; 12 browser cases in light and dark (`e2e/streak-explainer.spec.ts`, `e2e/voice-feedback.spec.ts`, `e2e/miss-reason.spec.ts`), screens in `docs/reviews/streak-explainer/`. 133 of 135 unit cases pass; the two `workout-effort` failures are in code this work did not touch. The flame is a 20-point-wide tap target with extra vertical slop; how it feels on a real iPhone, and installation, have not been observed. Which tester groups received the build was not checked. No cloud build, OTA or App Store submission.
- The same commit is hosted as Safari-install build 205 (see below).

```sh
cd apps/frontend-expo
env -u SDKROOT PATH=/private/tmp/tracking-pnpm-bin:$PATH DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
  EAS_LOCAL_BUILD_SKIP_CLEANUP=1 EAS_LOCAL_BUILD_WORKINGDIR=/private/tmp/tracking-streak-explainer-testflight-build \
  node --import tsx scripts/iphone/testflight.ts build .release/testflight-streak-explainer/tracking.so.ipa
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node --import tsx scripts/iphone/testflight.ts validate .release/testflight-streak-explainer/tracking.so.ipa
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node --import tsx scripts/iphone/testflight.ts submit .release/testflight-streak-explainer/tracking.so.ipa
```

## Previous TestFlight release — build 203, October 2, 2026

- The first build with everything that was finished on October 2 in one place: the smooth heart-rate chart (build 197), account switching (build 200), the Metrics redesign (no earlier IPA had it) and the dictation feedback, languages and explained missed-week sheet from build 199. Built locally from main `eb879929`, where the `voice-feedback` branch was merged. Backends it needs are live: `account-switch-20261001` and `voice-languages-20261002` (see [deployment](../../hetzner/MIGRATION.md)).
- IPA: `.release/testflight-everything-20261002/tracking.so.ipa` in the `tracking-heart-rate` worktree (SHA-256 `c0a247612e1265c9782d325abbf9a18faf1091bb97ecceb8f1c33544aed685f4`), version 1.0.0 (203), iPhone and Watch, `build.log` and `submit.log` beside it. Embedded config: production API, live Clerk key, `fixtureMode: false`. `codesign --verify --deep --strict` passed; `Podfile.lock` lists TrackingWatch, TrackingHealth, TrackingMap, ExpoIap and ExpoSecureStore. The Hermes bundle contains `heart-rate-line` (and no `heart-rate-segment-`), `/auth/switch-tokens`, "Add account", "Did we get that right?", "Which languages do you speak?" and the Metrics wording "About the same as last week". Apple validation: `VERIFY SUCCEEDED with no errors`. Delivery `0fd9919e-e024-4674-9d31-00c0465e4138`; App Store Connect `build-status: VALID`.
- Checks on `eb879929`: Expo, backend and Vite typecheck; 128 of 130 app unit tests (the 2 workout-effort failures already fail on main); 17 browser cases in light and dark across `e2e/settings-accounts.spec.ts`, `e2e/voice-feedback.spec.ts`, `e2e/heart-rate-zones.spec.ts` and `e2e/miss-reason.spec.ts`. **Not verified:** installation on a phone, a real account switch, a real dictation against the live backend, and the Metrics page with real data. Which tester groups received the build was not checked. No cloud build, OTA or App Store submission.
- Builds 198 to 202 are superseded: 199 lacks account switching and Metrics, 200 lacks dictation feedback and Metrics, 201 was never uploaded, and 202 was a cancelled build that only used up the number.

## Metrics redesign — on main and on the web, in TestFlight from build 203, October 2, 2026

- **TestFlight build 203 is the first IPA with this change.** It is on main from `cdeced8e` (app), `2df4b386` (web) and `8093c05e` (review screenshots). TestFlight build 200 and every earlier build still show the old Metrics page.
- **In TestFlight from build 206, not in builds 203, 204 or 205:** a refinement from `5b70ccf0`, made after seeing a real account. Past the first, too-early rows fold into one line ("6 more need more days") that opens on tap; the metric pills scroll sideways on one row; the "Check-ins" heading under the Check-ins tab is gone. The web app has the folded rows.
- Captures with a real account's check-ins were made in the simulator's fixture account from a private local export (`E2E_METRICS_FILE`, loaded by `POST /__metrics-file` on the fixture server). The export and those captures stay outside the repository.
- What changed on the Metrics page (Check-ins): the insights card opens with one sentence from the coach ("Your energy tends to be higher on Chess days and lower on Gym days."), then one row per activity with a green or red bar, the difference as a percent, and three small bars for how many days stand behind it. Rows with fewer than five days of either kind are faded and say what they still need. Trend and weekday cards are one line and one shape; details open in a bottom sheet. Metric tiles became pills.
- The calculation changed. A finding now compares the average rating on days an activity was logged with the average on the other rated days, on the check-in's own day (`activityFindings` in `src/features/metrics/model.ts`). Before, it was a Pearson score over the 24 hours before a check-in saved at midnight, so an activity only counted toward the next day's check-in. Sentences live in `src/features/metrics/words.ts`. No backend change.
- The web app has the same cards, numbers and words (`apps/frontend-vite/src/lib/metricFindings.ts`, `metricWords.ts`). Pushing main deployed it: Vercel deployment `tracking-software-vite-4acrbwzjw` is active at `https://app.tracking.so`, and `tracking-software-vite-ljtg4rija` is the rollback target. A `[skip ci]` commit message does not stop this project's Vercel deployments.
- Checks: Expo and Vite typecheck; 21 unit tests for the calculation, the sentences and sleep, plus 2 that hold the web and iPhone calculations to the same answers; browser tests `e2e/polish.spec.ts` (light and dark), the two sleep cases in `e2e/health.spec.ts` and the check-in case in `e2e/parity.spec.ts`. Native light and dark captures from a Debug simulator build with seeded check-ins are in `docs/reviews/metrics-redesign/`. **Not verified:** a real iPhone. `e2e/native/polish-ios.yaml` was updated but not run.
- Already failing on main and unrelated: 2 workout-effort unit tests, and 11 browser cases in `e2e/health.spec.ts` and `e2e/parity.spec.ts` that look for labels the app no longer has ("Manage Apple Health", "Apple Health · … bpm average", the old Settings appearance buttons).
- A fixture simulator run needs `LANG=en_US.UTF-8` for `pod install`, `JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home` for Maestro, and a Debug build made from current main: older Debug builds lack ExpoIap and stop at launch.

## TestFlight builds 200 and 201 — account switching, October 2, 2026

- **Build 200 is uploaded.** Main `dfaa222b`: build 197 plus Settings → Accounts (one Clerk session at a time; other accounts kept in the Keychain as switch tokens that `POST /auth/switch` trades for a 60-second sign-in ticket; Add account; logging out hands over to the next remembered account; web has no switcher). Needs the `account-switch-20261001` backend, live since October 1 and still part of the current image (see [deployment](../../hetzner/MIGRATION.md)). IPA: `.release/testflight-account-switching/tracking.so.ipa` in the `tracking-heart-rate` worktree (SHA-256 `6209ebb9dc19421d7b69054c5af16d58a561f220f05321757b7bf7efc6887eae`), version 1.0.0 (200), iPhone and Watch. Production API, live Clerk key, `fixtureMode: false`; `codesign --verify --deep --strict` passed; `Podfile.lock` lists TrackingWatch, TrackingHealth, TrackingMap, ExpoIap and ExpoSecureStore; the Hermes bundle contains `/auth/switch-tokens`, "Add account" and `heart-rate-line`. Apple validation: `VERIFY SUCCEEDED with no errors`. Delivery `ab4b34ae-4978-4cb3-818a-4bfc7be768be`; App Store Connect `build-status: VALID`.
- **Build 200 does not contain build 199's dictation feedback, languages and missed-week sheet.** Those live on branch `voice-feedback`, which is not on main; 199 in turn has no account switching. Builds 198 and 199 are recorded in that branch's copy of this file.
- **Build 201 was built and validated but never uploaded; build 203 replaces it.** Branch `testflight-voice-and-accounts` (`6100df4f`: main `dfaa222b` merged with `voice-feedback` `45b826ee`, no conflicts) has both. IPA: `.release/testflight-voice-and-accounts/tracking.so.ipa` in the same worktree (SHA-256 `0923ec687b0b6c2eec94897c57c5781dc94f04c091ffc484a683a2fe4966f51b`), version 1.0.0 (201); the same checks passed and the bundle also contains "Did we get that right?" and "Which languages do you speak?". Upload it with `submit:testflight` once the owner approves.
- Checks: Expo and backend typecheck, 6 account-list tests, 5 switch-token service tests, `e2e/settings-accounts.spec.ts` in light and dark; on the combined source also `e2e/voice-feedback.spec.ts` and `e2e/heart-rate-zones.spec.ts` (11 browser cases). **Not verified:** a real switch between two accounts, which has never run on a simulator or phone, and the populated Accounts screen. No cloud build, OTA or App Store submission.

## TestFlight build 199 — dictation feedback, October 2, 2026

- Build 197 (smooth heart-rate chart) plus dictation feedback, languages and the missed-week sheet: the "Did we get that right?" banner after every dictation, "What went wrong?", "Which languages do you speak?", Settings → Languages, the sheet's server count and "one short twice" explanation, the clay coach figures and the shared streak wording. Built locally from `cead058d` (main `f64f0e68` merged into `voice-feedback`). Needs the `voice-languages-20261002` backend (live, see [deployment](../../hetzner/MIGRATION.md)).
- IPA: `.release/testflight-voice-feedback-b199/tracking.so.ipa` in the `tracking-voice-feedback` worktree (SHA-256 `8c140bb0007dc90b90f96fb04bb732fdc8591a5c76284432de2682909d669272`), version 1.0.0 (199), iPhone and Watch. Embedded config: production API, live Clerk key, `fixtureMode: false`. `codesign --verify --deep --strict` passed; `Podfile.lock` lists TrackingWatch, TrackingHealth, TrackingMap and ExpoIap; the Hermes bundle contains the new screen text and `heart-rate-line`, and no `heart-rate-segment-`. Apple validation: `VERIFY SUCCEEDED with no errors`. Delivery `810c0209-c8c4-429c-a856-56e0d96f9b01`; App Store Connect `build-status: VALID`.
- Checks on the merged source: Expo typecheck clean; 15 browser cases in light and dark (`e2e/voice-feedback.spec.ts`, `e2e/miss-reason.spec.ts`, `e2e/heart-rate-zones.spec.ts`); 110 of 112 unit cases (the two `workout-effort` failures are in code identical to main). Which tester groups received the build was not checked. Installation on a physical device, and a real dictation against the live backend, have not been observed. No cloud build, OTA or App Store submission.
- Same commands as build 198 below, with `.release/testflight-voice-feedback-b199/tracking.so.ipa` and build directory `/private/tmp/tracking-voice-feedback-testflight-build-2`.

## TestFlight build 198 — superseded the same day, October 2, 2026

- **Do not treat this as the current release.** It was built from `voice-feedback` before main gained the smooth heart-rate chart (build 197), so it draws the old straight segments with circles. Build 199 replaces it.

- Dictation feedback, languages and the missed-week sheet: the same app changes as Safari-install build 196 (the "Did we get that right?" banner, "What went wrong?", "Which languages do you speak?", Settings → Languages, the sheet's server count and "one short twice" explanation, clay coach figures, shared streak wording). Built locally from branch `voice-feedback` at `34ae881b` (main `539cbb44` plus this work). Needs the `voice-languages-20261002` backend (live, see [deployment](../../hetzner/MIGRATION.md)).
- IPA: `.release/testflight-voice-feedback/tracking.so.ipa` in the `tracking-voice-feedback` worktree (SHA-256 `db89a6ded9b50c43f2362e4309b661cd59986b7b6396a2b0581758adfdea38f3`), version 1.0.0 (198), iPhone and Watch. Embedded config: production API, live Clerk key, `fixtureMode: false`. App Store profile; `codesign --verify --deep --strict` passed; the new screen text is in the Hermes bundle and `Podfile.lock` lists TrackingWatch, TrackingHealth, TrackingMap and ExpoIap. Apple validation: no errors. Delivery `797d64e4-5d38-46ed-9be4-f8f5bbe3c3da`; App Store Connect `build-status: VALID`.
- Checks on this source are the ones listed for build 196. Which tester groups received it was not checked. Installation on a physical device has not been observed. No cloud build, OTA or App Store submission.

```sh
cd apps/frontend-expo
env -u SDKROOT PATH=/private/tmp/tracking-pnpm-bin:$PATH DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
  EAS_LOCAL_BUILD_SKIP_CLEANUP=1 EAS_LOCAL_BUILD_WORKINGDIR=/private/tmp/tracking-voice-feedback-testflight-build \
  node --import tsx scripts/iphone/testflight.ts build .release/testflight-voice-feedback/tracking.so.ipa
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node --import tsx scripts/iphone/testflight.ts validate .release/testflight-voice-feedback/tracking.so.ipa
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node --import tsx scripts/iphone/testflight.ts submit .release/testflight-voice-feedback/tracking.so.ipa
```

## Previous TestFlight release — build 197, October 2, 2026

- Build 195 plus the smooth heart-rate chart: one monotone curve per run of readings, coloured by a zone gradient, zone shading under the curve, no circle per reading; readings up to two minutes apart are joined and longer gaps still break the line. Built locally from main `82993d66`. App-only; no backend change.
- Why it was needed: the smoothing first shipped in build 162 from an isolated release source and was never committed, so builds made from git (177, 192, 195, Safari 188 and 194) drew the old straight segments with circles. It is on main now. Safari-install build 196 (branch `voice-feedback`) predates this commit and does not have it.
- IPA: `.release/testflight-heart-rate-smoothing/tracking.so.ipa` in the `tracking-heart-rate` worktree (SHA-256 `1b6cca1f128321317fc5e7d8535a5a4c888274286642d1eb2c1cdc73695d0769`), version 1.0.0 (197), iPhone and Watch, `build.log` and `submit.log` beside it. Embedded config: production API, live Clerk key, `fixtureMode: false`. `codesign --verify --deep --strict` passed; `Podfile.lock` and the binary contain TrackingWatch, TrackingHealth, TrackingMap and ExpoIap; the Hermes bundle contains `heart-rate-line` and no longer `heart-rate-segment-`. Apple validation: `VERIFY SUCCEEDED with no errors`. Delivery `2060dffc-2504-4a79-8b3f-faaaa9063430`; App Store Connect `build-status: VALID`.
- Checks: Expo typecheck, 7 chart unit tests, and the 5 browser cases in `e2e/heart-rate-zones.spec.ts` (light and dark screenshots inspected). Installation on a physical device has not been observed. No cloud build, OTA or App Store submission.

## Previous TestFlight release — build 195, October 2, 2026

- Circle momentum, in-app invites and native-feeling drawers: the same app changes as Safari-install build 194 (orbit header, "Past weeks" row and sheet, week chip on circle logs, Helly and mute switches, "Invite to circle", and the shared drawer that fades its dim in place). Built locally from main `8db6fedf`. Needs the `circle-momentum-20261001` backend (live, see [deployment](../../hetzner/MIGRATION.md)).
- IPA: `.release/testflight-circle-momentum/tracking.so.ipa` in the `tracking-circle-momentum` worktree (SHA-256 `d6b4b09efea2fa749a5d47ce116185d1820dba1df77abeb60222c9df870642d4`), version 1.0.0 (195), iPhone and Watch. Embedded config: production API, live Clerk key, `fixtureMode: false`. `codesign --verify --deep --strict` passed and the new screen text is in the Hermes bundle. Apple validation: `VERIFY SUCCEEDED with no errors`. Delivery `4bf1ef84-7dc2-4e04-825f-ae72e5361368`; App Store Connect `build-status: VALID`.
- Checks on this source are the ones listed for build 194. Installation on a physical device has not been observed. No cloud build, OTA or App Store submission.

## Previous TestFlight release — build 192, October 1, 2026

- Coached outcome plans: every plan is coached, goals are read as outcome or consistency, the coach checks the preferred days, two routes (Helly moderate, Oli intense) with the first two weeks and measurable session targets, the paywall table, "Plan this with my coach" for existing plans and the in-app create flow. Built locally from `a30dc209` (branch `outcome-onboarding` with main `681c5050` merged in). Needs the `plan-design-20261001` backend (live, see [deployment](../../hetzner/MIGRATION.md#plan-design-coached-outcome-plans--active-since-october-1-2026-1516-utc)).
- IPA: `.release/testflight-plan-design/tracking.so.ipa` in the `tracking-outcome-onboarding` worktree (SHA-256 `80c8ac4aa2e7d6895729e9aac924e8e0f9e896fe7a210e96f0b21fb654ba05df`), version 1.0.0 (192), `source.tar.gz` and `build.log` beside it. Embedded config: production API, live Clerk key, `fixtureMode: false`. The IPA contains the Watch app and the TrackingWatch, TrackingHealth, TrackingMap and ExpoIap modules; `codesign --verify --deep --strict` passed and the new onboarding strings are in the Hermes bundle. Apple validation: no errors. Delivery `bd2f0b03-7f77-4988-95ea-a8ccb76c9950`; App Store Connect `build-status: VALID`.
- Checks on this source: Expo typecheck clean, 24 onboarding browser cases (light and dark) passed, 49 plan-design and generation unit cases and 123 of 127 backend cases against the local test database passed (the 4 "silent nudges" failures are the same on main). Installation on a physical device has not been observed. No cloud build, OTA or App Store submission.

## Previous TestFlight release — build 177, September 29, 2026

- Circles (matching, photo proof, board, nudges, recaps), the clay onboarding with a welcome screen, clay coaches and the light default. Same source as Safari-install build 176 (`94ea8928`). Needs the `circle-proof-20260929` backend (live).
- IPA: `.release/testflight-2026-09-29T13-04-25-601Z/tracking.so.ipa` in the `tracking-circles` worktree (SHA-256 `2104bdba21249f4dd26b14d035f9014a974aab554658a8561b6a69f08b457fb9`), version 1.0.0 (177). The IPA contains the Watch app and the TrackingWatch, TrackingHealth and TrackingMap modules. Apple validation: no errors. Delivery `35ec2561-d9d5-4714-8cff-8cf16961b708`; App Store Connect `processingState: VALID`.

## Previous TestFlight release — build 175, September 28, 2026

- Build 174 plus: held weeks (one session short, streak unchanged) show a small faded flame on the plan grid, the Badges rules explain the hold, and other people's plan grids use the new `gridEntries` full history so they scroll back. Needs the `streak-hold-20260928` backend (live).
- IPA: `.release/testflight-streak-hold-b175/tracking.so.ipa` (SHA-256 `7ff7446a2727bb0021adeb7ea742a4d3c76c25b8ba2d8ae6db7244669b3afc6f`). Delivery `8868b8bf-e0ee-401b-b7e7-d2e3b2b5970b`; `buildUploads` `COMPLETE`, no errors.

## Previous TestFlight release — build 174, September 27, 2026

- Build 173 plus two fixes: reaction taps only dim/spin the tapped emoji (the rest of the tray stays usable), and Messages search opens chats again (it sent `person.id`, but search returns `userId`) with Instagram-style rows.
- IPA: `.release/testflight-fixes-b174/tracking.so.ipa` (SHA-256 `2574ca4f9608b9649576a554f481fe43e2dc7b058fadf3c11fd9fdb83d27a8c5`). Delivery `c2ea0f39-bf8e-47d5-8804-959ce1a0109f`; `buildUploads` `COMPLETE`, no errors.

## Earlier TestFlight release — build 173, September 27, 2026

- Build 171's source plus Apple in-app subscriptions (`expo-iap` 5.8.1, StoreKit 2): the iOS paywall sells `so.tracking.app.{quarterly,monthly,weekly}` through Apple, Restore syncs App Store purchases, renewals are forwarded on launch, and "Manage my subscription" opens Apple's page for Apple subscribers (the Stripe portal is hidden on iOS). iPhone only (`supportsTablet: false`). Needs the `apple-iap-20260927` backend (live).
- IPA: `.release/testflight-apple-iap-b173/tracking.so.ipa` (SHA-256 `bf1f9cc31201c91a8d5bf6b9b133ca69c6fc101e309d4daa86a92582870184fb`), `source.tar.gz` beside it. UIDeviceFamily [1]; ExpoIap, TrackingWatch/Health/Map linked; strict signature, production API, `fixtureMode: false`.
- Delivery `0d855d8d-de7a-4409-8965-519105ad5415`; `buildUploads` state `COMPLETE`, no errors.
- Build 172 failed at `pod install` (`openiap (= 3.6.0)` missing from the local CocoaPods index). Fix: `LANG=en_US.UTF-8 pod repo update trunk`, then rebuild.

## Earlier TestFlight release — build 171, September 26, 2026

- Build 169's source plus the App Store preparation: Report/Block (profiles, messages, comments, feed, circles) and Settings → Blocked people / Get help / Privacy / Terms; the AI consent sheet and Settings → AI features; account deletion that fails safely; Garmin hidden unless the server lists the person as a tester; the 9-step onboarding (auto-advancing clean answers, one progress bar, coach preview for everyone, coach avatar on the coach steps); the new coaching paywall (real members, the person's goal and reason, impact lines, plan choice, Terms · Restore · Privacy) and the free-tracking sheet.
- IPA: `.release/testflight-app-store-prep-b171/tracking.so.ipa` (SHA-256 `7b2c5c6b8505ac97349643e9b4ed84f277925417fc4f8a1ba575f97264df5f0c`), `source.tar.gz` beside it. Phone and Watch build 171; TrackingWatch/Health/Map registered; strict signature, production API and `fixtureMode: false` verified.
- Delivery `ed1bfaaf-a104-4cd8-a9f1-b8289933c764`; App Store Connect shows the build `VALID` and the upload `COMPLETE`.
- **Build 170 was rejected by Apple (ITMS-90683: missing `NSMotionUsageDescription`).** `expo-location` references the motion API, so its purpose string must stay even though the app never asks. `altool` crashed while printing its result, hiding the rejection; check `GET /v1/apps/{id}/buildUploads?filter[cfBundleVersion]=N` after every upload.

## Earlier TestFlight release — build 169, September 25, 2026

- Build 168's source plus: at-risk dots turn slowly; the warning sheet speaks as the coach (avatar, name, big stat tiles); streaks lose a week for every missed week with no buffer, and the lost week shows on the homepage card as a red ring with a centred cross and "−1", with a friendly coach sheet on tap. Needs the `streak-20260925` backend (live).
- IPA: `.release/testflight-streak-b169/tracking.so.ipa` (SHA-256 `bc3bd1f7916aacb518880173f6679236298ae94fac41a9fba31b8f62f91d6089`), `source.tar.gz` beside it. Phone and Watch build 169; TrackingWatch/Health/Map registered; strict signature, production API and `fixtureMode: false` verified; new copy present in the Hermes bundle.
- Apple validation passed; delivery `d1bde7a2-6220-46bf-a0a5-caadeea6732a` processed as `VALID`.

## Earlier TestFlight release — build 168, September 25, 2026

- Build 167's source plus the warning sheet: tapping a homepage plan card with a warning opens the app's native bottom sheet (gone quiet: open the coach's message or log; week at risk: log the activity) with "Open plan" as the second option.
- IPA: `.release/testflight-warning-sheet-b168/tracking.so.ipa` (SHA-256 `093675e2d755607d097eb2e4c8213a73bcdec9995647dd3ca1e6a2653a95a2a0`), `source.tar.gz` beside it. Build 168; TrackingWatch/Health/Map registered; strict signature verified.
- Apple validation passed; delivery `eda6c82b-5862-4c29-a632-2ad0aba50ad5` processed as `VALID`; `IN_BETA_TESTING` for internal testers. Build 167 remains submitted to Friends & Family for beta review.

## Previous TestFlight release — build 167, September 25, 2026

- Build 166's source plus: at-risk weeks on homepage plan cards (dashed amber leftover dots and a warning icon, no ring), the Coaching sheet as icon cards with grouped contact/data options, and a leaner plan page (Plan notes and the dashed Log Activity card removed). App-only; no backend change.
- IPA: `.release/testflight-at-risk-b167/tracking.so.ipa` (SHA-256 `4291b95912fe6eff43d634b8b19ff37eea89160baf3d38cc29efc98558194705`), `source.tar.gz` beside it. Phone and Watch 1.0.0 build 167; TrackingWatch/Health/Map registered; strict signature and production configuration verified.
- Apple validation passed; delivery `45c6e71e-e4d2-45a4-bc29-af7b695b3837` processed as `VALID`; internal testers only.

## Previous TestFlight release — build 166, September 25, 2026

- Build 165's source plus the homepage plan state (green ring on track, pulsing amber ring + warning icon when slipping), the coach's silent nudge with "Remind me tomorrow" / "Let it go", and plan emoji in the Messages filter pills. Requires backend `plan-nudges-20260925` (live).
- IPA: `.release/testflight-plan-nudges-b166/tracking.so.ipa` (SHA-256 `9c64a1a2437ce0ba8ec2acd5b130f2ecd5c52b769db9a1bdb7a6da62f1b9106f`), `source.tar.gz` beside it. Phone and Watch 1.0.0 build 166; TrackingWatch/Health/Map modules registered; strict signature and production configuration verified; new strings present in the bundle.
- Apple validation passed; delivery `e739e75b-fcb5-4989-a471-a37d4ff26ea2` processed as `VALID`; internal testers only.

## Previous TestFlight release — build 165, September 25, 2026

- Same source as build 164 plus the root `.easignore`, so the TrackingWatch, TrackingHealth and TrackingMap native modules are linked again (Podfile.lock lists all three; ExpoModulesProvider registers them; the main binary grew from 21,822,944 to 22,012,624 bytes). Phone and Watch are 1.0.0 build 165; strict signature and production configuration verified.
- IPA: `.release/testflight-coach-garmin-b165/tracking.so.ipa` (SHA-256 `c1f40c62d5d7fbbfa98f9e550bc0345166f4b9adbab4654afbb53b43279082ae`), `source.tar.gz` beside it (includes the module Swift sources).
- Apple validation passed; upload delivery `944f7c46-93ea-4aaa-9e0e-2548ef7c05cf` processed as `VALID`; `IN_BETA_TESTING` for `internal testers`. Not submitted to Friends & Family.
- Build 164 crashed 0.55 s after launch (`Cannot find native module 'TrackingWatch'`) and was expired in TestFlight on September 25.

## Withdrawn — build 164, September 24, 2026

- Build 164 was compiled locally from build 162's exact source (`.release/testflight-heart-rate-b162/source.tar.gz`, which added the thicker colored heart-rate chart on top of build 156's source) with only the coach-role and Garmin webhook-only app changes three-way merged in, so testers keep everything 162 had. Onboarding asks for a starting point and motivation again; the plan page groups Coach/Coaching like Schedule/Reminders; proposed sessions show as date cards; the Garmin screen drops "Sync now" and the Garmin-support email flow.
- App Store IPA: `.release/testflight-coach-garmin-b164/tracking.so.ipa` (SHA-256 `057e9ae4487f3582147f3ea11bdfe1749270d9dbe8372bf94da926aee4159d32`), with `source.tar.gz` beside it. iPhone and Watch are 1.0.0 build 164; strict signature, production API/live Clerk and fixture exclusion verified, and the new strings are present in the Hermes bundle.
- Apple's validator passed; upload delivery `d264f955-592d-42d7-99e6-4147a8f93ae5` processed as `VALID`. Internal state `IN_BETA_TESTING` for the `internal testers` group (access to all builds, auto-notify). Not submitted to Friends & Family.
- Requires backend `coach-garmin-20260924` (hetzner/MIGRATION.md), live since September 24. Build 163 (coach-only) was built and validated but never uploaded. Builds 161/162 are recorded in the original checkout's uncommitted notes.

## TestFlight distribution — build 160, September 23, 2026

TestFlight uses a separate App Store distribution profile and does not use the Safari-install/ad hoc workflow above. The App Store Connect app is `6754610882`, the iPhone bundle is `so.tracking.app`, and the Watch companion is `so.tracking.app.watchkitapp`.

- **Build 160 (version 1.0.0) is the current TestFlight release.** It was built locally from deployed commit `f74c2815` with the iPhone and Watch targets, production API and live Clerk configuration, bundled JavaScript, and fixture mode disabled. The exact store-signed IPA is `.release/testflight-2026-09-23T01-24-37-221Z/tracking.so.ipa`; its SHA-256 is `55b8e2e410bfadc3ab6f3a619273e39c6f67d7979b727f1563ad9a803891099e`. The local verification record is alongside it at `verification.json`. Apple’s archive validator returned `VERIFY SUCCEEDED`, the upload delivery ID is `888378a9-992b-41f1-af6d-053944050bb7`, and App Store Connect reports `processingState: VALID`, `usesNonExemptEncryption: false`, and both internal and external states `IN_BETA_TESTING`.
- Apple approved build 160 for external beta review. The `Friends & Family` group has build 160 attached, feedback enabled, and its public link **disabled**. It has five email-invited testers after four more were added on September 23; all five records currently show `INVITED` until the recipients accept. The internal group contains one of these testers and receives processed builds automatically. Physical installation has not been verified.
- Earlier TestFlight builds 70 and 78 remain in App Store Connect. Build 78’s beta review is `APPROVED`.
- The App Store Connect API key is stored locally at `.release/appstore-connect/AuthKey_RRBPAL9WF4.p8` with mode `600`. `.release/` is ignored by `apps/frontend-expo/.gitignore`; never commit the key or copy its contents into tracked files. `eas.json` stores only the App Store app ID, key ID and issuer ID.
- The direct Apple uploader is `scripts/iphone/testflight.ts`. It reads `.release/production.env.json` for local builds, removes inherited `SDKROOT` when necessary, uses `/Applications/Xcode.app`, and never starts an Expo cloud build.

From this directory, repeat the workflow with:

```sh
pnpm build:testflight
pnpm validate:testflight .release/testflight-YYYY-MM-DDTHH-MM-SS-sssZ/tracking.so.ipa
pnpm submit:testflight .release/testflight-YYYY-MM-DDTHH-MM-SS-sssZ/tracking.so.ipa
```

The build command creates a new remote build number and writes a store-signed IPA under `.release/`. Validate the exact output before submitting it. `submit:testflight` uploads directly with Apple’s Xcode 26.6 `altool` and waits for `VALID`. Pass the IPA path directly to the package scripts; adding a literal `--` forwards it as a path and fails validation. TestFlight group access, review status and invitations are managed in [App Store Connect TestFlight](https://appstoreconnect.apple.com/teams/f2738712-afe4-496a-8317-a78e28ed722c/apps/6754610882/testflight).

## Verification and delivery

The script verifies bundle ID, physical iOS platform, production backend/Clerk, fixture auth disabled, bundled JavaScript, the registered phone in an unexpired profile, release signing, and HealthKit/AppGroup entitlements. It verifies the provisioning CMS signature without Keychain imports; iOS still performs Apple's provisioning trust validation at install. The `codesign --verify --deep --strict` check must pass: do not bypass it.

The publisher uploads the IPA before the manifest, and the manifest before the installer. It GET-checks all three exact signed links before returning success. It does not claim physical installation succeeded until the user actually installs it.

For a new release, also complete checks appropriate to the source changes. Record version/build number, verification report and link expiry. Inspect latest feature markers/screens when needed. Do not publish an older IPA as if it contained current fixes. If an upload needs retrying, pass the new IPA explicitly to `build:iphone:publish` instead of recompiling.

Identity to preserve:

- EAS `@alramalho/tracking-so`, project `45c5e480-d33f-4c91-b692-520122979596`.
- Bundle `so.tracking.app`, Apple team `7P4CMS849D`.
- Registered iPhone `00008140-000148693CC0801C`.
- Profile `device-production`: internal/ad hoc, production environment, remote auto-increment. Do not hardcode the next build number.
- Existing capabilities: HealthKit and `group.so.tracking.app`.

Installing this bundle replaces the installed version on that phone. Ad hoc provisioning/certificates eventually expire; that is distinct from the download link's expiry. New phones need registration and a matching profile.

## Apple Watch companion — Expo migration

The companion now lives in `native/TrackingWatch/`. `plugins/with-watch.cjs` recreates its target and Embed Watch Content phase during clean prebuild, preserving `so.tracking.app.watchkitapp`, the existing Apple team, Apple sign-in and app group. The local Expo module in `modules/tracking-watch/` supplies phone authentication through WatchConnectivity. SwiftUI screens and direct production API calls remain native watchOS code.

The Watch AppIcon catalog uses a universal 1024px source with platform `watchos`. The old `watchOS`/`1024px` role configuration produced no icon. Keep the phone and Watch privacy resources separate; the plugin creates the phone manifest before CocoaPods aggregation. The iPhone target must explicitly depend on `TrackingWatch`. The JavaScript Xcode project library silently skips that dependency if its dependency/proxy sections do not exist; the plugin initializes both sections. A standalone Watch compile is insufficient: also compile the iPhone scheme and check its embedded Watch payload. Do not pass an iPhone-only `-sdk` override to the combined build; let the destination select each target's platform.

Signing was prepared September 15 using the existing distribution certificate and a separate Watch ad hoc profile containing the registered **Apple Watch Ultra 2 and paired iPhone 16 Pro**. EAS's device importer omits Apple Watches; its default generated profile contained only the iPhone and was replaced with the correct Apple-generated profile through `eas credentials` → `credentials.json` → Upload → Adhoc. The regular `device-production` remote credentials workflow is retained. Do not regenerate the Watch profile with only the EAS-listed iPhone.

Private signing files are ignored in `credentials.json`, `credentials/` and `.release/`; do not commit them. `.release/watch-device.json` contains the Watch registration returned by Apple's device API, including `deviceClass: "APPLE_WATCH"` and its `udid`. The artifact verifier requires that device in the Watch's actual embedded distribution profile. Another Mac needs the same verified device metadata, or an explicit `IPHONE_WATCH_DEVICE_FILE` pointing to its private JSON file. Never substitute an iPhone UDID for a Watch UDID.

Local combined compilation (from this frontend directory):

```sh
EXPO_NO_DOTENV=1 pnpm exec expo prebuild --platform ios --no-install
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer pod install --project-directory=ios
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild \
  -workspace ios/trackingso.xcworkspace -scheme trackingso -configuration Debug \
  -destination 'platform=iOS Simulator,id=47C54325-6609-4987-AA27-ACBFA499A1D5' \
  -derivedDataPath /private/tmp/tracking-watch-phone-simulator \
  CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM=7P4CMS849D build
```

Prebuild may clear the ignored native directory, so rerun CocoaPods afterward. For a fixture-backed phone run use the loopback E2E environment documented below; never package fixture authentication in a device release. Watch simulator installed during this task: watchOS 26.5; simulator `AA80F632-92C6-47C7-9B35-DF09D258AF8C`, paired with the iPhone simulator above. Final launch/login-screen evidence is `.release/watch-validation/login-final.png`; complete simulator bundle verification is `.release/watch-validation/simulator.json`. Fresh combined compilation passed in `/private/tmp/tracking-watch-phone-complete.log`, and `/private/tmp/tracking-watch-final-check.log` records the final successful incremental check. Phone and Watch versions match at 1.0.0, the Watch icon compiles to `Assets.car`, and both simulator signatures pass. TypeScript and five release workflow tests pass. EAS builds 24 and 25 were stopped before export to include the metadata/icon corrections; neither was published.

The normal `build:iphone` / `build:iphone:local` / `build:iphone:publish` commands now verify any declared Watch companion's presence, matching phone/watch version and build numbers, watchOS platform, release signature, app identity, Apple sign-in/app-group entitlements and registered Watch provisioning. Installer pages add Watch instructions only when this verification succeeds. Build 23 has **no Watch companion**; do not present its installer as containing the port.

Installation: open the newly verified installer in iPhone Safari, install the phone app and sign in. If the Watch companion does not install automatically, open the iPhone's Watch app → My Watch → Available Apps → tracking.so → Install. Open tracking.so on the Watch with the signed-in phone app open once to synchronize credentials. Subsequent activity listing/logging uses the production API directly. The Mac and Metro are not needed. Physical installation and paired-device synchronization must still be confirmed on the user's devices. [Apple installation instructions](https://support.apple.com/en-au/109023).

The App Store readiness review is [recorded separately](../../docs/expo-store-review-2026-09-15.md). Watch restoration does not resolve the billing, social moderation, privacy/AI consent or deletion findings there.

## Watch activity ordering — live server change, September 15, 2026

The existing Watch activity list now receives activities sorted by most logged first from `/activities/`, matching the phone picker. Deleted logs do not count; ties retain newest-created-first ordering. The response fields are unchanged and the Watch does not download entry history. This backend-only change was deployed as `local/tracking-so-backend:watch-order-20260915` and is retained in the current `local/tracking-so-backend:interview-health-20260915` image; ordering required no IPA or Watch binary change. Relaunch the Watch app to fetch the new order. TypeScript, local database edge cases and independent production count comparisons passed. Deployment and rollback details are in [the backend runbook](../../hetzner/MIGRATION.md).

## Apple Health V0 — included in build 29

The new local `TrackingHealth` module, workout matching drawer and estimated Sleep score are implemented and simulator-tested. See [Health V0 flow and exact validation commands](../../docs/native-health-v0.md). The existing combined iPhone/Watch compile command above builds both native modules. Successful compilation evidence: `/private/tmp/tracking-health-native.log`; native permission/sync/review evidence: `/private/tmp/tracking-health-native-LIGHT-final.log`. The latter uses actual simulator HealthKit authorization and local fixture services, not real Watch records.

The scoped backend is deployed and verified as `local/tracking-so-backend:interview-health-20260915`. Local production build 29 contains the native Health module, permission purpose, workout review and estimated sleep score. The actual IPA and complete hosted download passed verification below. Build 26 lacks this flow. Real workout/sleep import on the paired devices remains for the user to verify.

## Current status — build 159 verified and hosted, September 23, 2026

Feature source commit `4320328d2ad47bcdffdc1a276a6627f5119f92bf` is on `origin/main`. This local production build adds offline activity logging and cached timeline browsing, heart-rate zone shading, timed kilometre splits, and delayed-photo notifications. It preserves runtime fixes already shipped in build 156, including notification navigation, workout privacy and image exports. Original uncommitted work remains in the original checkout.

The publisher successfully GET-verified the exact IPA, manifest and HTTPS installer. The private installer record is `.release/2026-09-23T01-04-43-051Z-e1c492ae/distribution.json`; its link expires September 30, 2026 at 01:05:30 UTC. Signed URLs remain in ignored files. No cloud quota, OTA or store submission was used.

The IPA is `tracking-main-delivery/apps/frontend-expo/.release/2026-09-23T00-59-37-935Z-882a783c/tracking.so.ipa` relative to the workspace wrapper. SHA-256: `eef11415ea06bfbbc80d3c5a9a0fcc8f96fba77a198961d502cafbd4b4ceb45a`. The adjacent `verified.json` records build 159 for both iPhone and Watch and provisioning expiry September 10, 2027. Verification checked production API/live Clerk, fixture authentication disabled, bundled JavaScript, strict release signatures, app identity and registered phone/Watch provisioning. Installation on the user's devices is not claimed. Builds 157/158 were unsuccessful or stopped and were not published.

The exact local build command, from `tracking-main-delivery/apps/frontend-expo`, was:

```sh
PATH=/private/tmp/tracking-pnpm-bin:$PATH \
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
AWS_PROFILE=default \
IPHONE_ENV_FILE=/Users/alramalho/workspace/tracking.so/tracking-so/apps/frontend-expo/.release/production.env.json \
IPHONE_WATCH_DEVICE_FILE=/Users/alramalho/workspace/tracking.so/tracking-so/apps/frontend-expo/.release/watch-device.json \
EAS_LOCAL_BUILD_SKIP_CLEANUP=1 \
EAS_LOCAL_BUILD_WORKINGDIR=/private/tmp/tracking-four-feature-final-build \
node --import tsx scripts/iphone/cli.ts build
```

The temporary pnpm launcher supplies the repository's pnpm 10 version. Build log: `/private/tmp/tracking-four-feature-final-build.log`. To re-verify and publish this exact IPA, use the same existing environment and Watch metadata files:

```sh
AWS_PROFILE=default \
IPHONE_ENV_FILE=/Users/alramalho/workspace/tracking.so/tracking-so/apps/frontend-expo/.release/production.env.json \
IPHONE_WATCH_DEVICE_FILE=/Users/alramalho/workspace/tracking.so/tracking-so/apps/frontend-expo/.release/watch-device.json \
node --import tsx scripts/iphone/cli.ts publish \
  /Users/alramalho/workspace/tracking.so/tracking-main-delivery/apps/frontend-expo/.release/2026-09-23T00-59-37-935Z-882a783c/tracking.so.ipa
```

Independent acceptance included six native graph flows across LIGHT/DARK, cached timeline/log/restart/reconnect in both themes, and a native Photos picker flow proving the staged photo survives restart and uploads once after a lost response. Latest-workout native before/after screenshots were inspected. Backend verification used an isolated PostgreSQL database: 48 photo route/delivery/unit cases plus offline receipt concurrency checks. No production test records or pushes were created. Real Clerk offline cold-start and physical provider import/APNs delivery remain device confirmation. Historical workouts without timed distance samples correctly show splits unavailable.

Photo notification eligibility uses activity completion (`endedAt`, otherwise entry `datetime`), within 12 hours and on the same local day as the photo upload. Durable upload timestamps preserve eligibility during delayed retries. The backend image `local/tracking-so-backend:four-features-4320328d` and four additive migrations are live; public `/health` and deployed source hashes passed. See the backend runbook for activation and rollback.

## Previous status — build 156 verified and hosted, September 23, 2026

- **Fresh local production build 156 is complete, verified and hosted**, version 1.0.0. It adds native notification destinations: activity reactions/comments and achievement notices open highlighted timeline cards; chat, plan and profile notices open their corresponding screens; daily summaries and older pushes without a URL open Notifications. The in-app notification list has an Open action. The backend push URL and iOS-only eligibility changes are deployed as `local/tracking-so-backend:notification-navigation-b156`, a three-file overlay on `reactions-60f9f92e-workout-privacy`. The backend container and public `/health` endpoint passed after activation. No schema migration was needed.
- IPA and verification report: `.release/2026-09-23T00-31-32-556Z-1df5d7fe/tracking.so.ipa` and `verified.json`. IPA SHA-256: `64a350e3623144800fafb6ef6c4314268b3bbefb69fff09324577d61f7dffcb2`; phone and Watch build numbers are both 156. Their embedded profiles provision the registered devices and expire September 10, 2027. Apple's read-only credential check confirmed the existing certificate and both profiles remain active. The Hermes bundle contains the notification target code, and the verified app configuration uses production services.
- The ignored release directory also preserves `source.tar.gz`, the exact isolated EAS source archive (SHA-256 `0b7373ecce52d3dfcdf07449997e253ac0063016a458aaf8d027b9c99ada0563`). It was made from build 152's preserved EAS source with only the notification app files updated; this avoided unrelated in-progress checkout edits. `distribution.json` holds the expiring signed link, which is not written into tracked docs. Light/dark Safari-size installer checks, the manifest, and the complete 26,294,630-byte hosted IPA all returned HTTP 200; the downloaded SHA-256 matched the local IPA. The link expires September 30, 2026, at 00:32:17 UTC.
- The first isolated local attempt failed before compilation because EAS treated the app folder as the workspace root. Setting `EAS_PROJECT_ROOT` to the isolated monorepo root fixed dependency installation. The successful build archived and signed the IPA, but the wrapper stopped before publication because that isolated directory lacked `.release/watch-device.json`. After copying the existing device record, `build:iphone:publish` verified and hosted **that same IPA** without rebuilding. No Expo cloud build quota, OTA publication or App Store submission was used.

Exact build, verification and hosting commands used (the isolated source and exact outputs are preserved in the ignored release directory):

```sh
cd /private/tmp/tracking-notification-release-source/project
pnpm install --frozen-lockfile --prefer-offline
pnpm --filter frontend-expo typecheck
pnpm --filter frontend-expo build:iphone:check
AWS_PROFILE=default EAS_NO_VCS=1 EAS_PROJECT_ROOT=/private/tmp/tracking-notification-release-source/project EAS_LOCAL_BUILD_SKIP_CLEANUP=1 EAS_LOCAL_BUILD_WORKINGDIR=/private/tmp/tracking-notification-build2 pnpm --filter frontend-expo build:iphone
cp -p /Users/alramalho/workspace/tracking.so/tracking-so/apps/frontend-expo/.release/watch-device.json apps/frontend-expo/.release/watch-device.json
AWS_PROFILE=default pnpm --filter frontend-expo build:iphone:publish /private/tmp/tracking-notification-release-source/project/apps/frontend-expo/.release/2026-09-23T00-26-25-749Z-635190d1/tracking.so.ipa
cd /Users/alramalho/workspace/tracking.so/tracking-so/apps/frontend-expo
node .release/verify-hosted.cjs .release/2026-09-23T00-31-32-556Z-1df5d7fe/distribution.json
node .release/startup-signing-repair/verify.cjs
```

The backend rollback environment is `/root/workspace/tracking.so/deployment/.env.before-notification-navigation-b156` on the production host. Its deployment context is `tracking-notification-backend-overlay/`, which contains only the two existing notification services and the new destination helper. Restore that environment file and recreate only `backend` to return to `reactions-60f9f92e-workout-privacy` if necessary.

## Previous status — build 152 verified and hosted, September 23, 2026

- **Fresh local production build 152 is complete, verified and hosted**, version 1.0.0, with the matching Watch companion. EAS now selects an existing active distribution certificate and active phone/Watch profiles. Read-only Apple checks and inspection of the IPA's actual profiles confirm the certificate match and registered devices. No certificate was created or revoked by the startup-validation task.
- Build 152 includes the workout-share PNG fix: the measured card is captured without a scaled parent, and portrait/landscape layouts keep the route, all selected stats and the tracking.so watermark inside the canvas. Fixture-backed iOS exports passed for light/dark themes, 3/6 stats and portrait/landscape; the actual shared PNGs were checked for dimensions, margins, readable stats and visible branding. The browser layout checks cover both themes, both formats and narrow/wide widths. The EAS source allowlist includes `packages/prisma/reactions.ts`, which the current app bundle imports.
- IPA: `.release/2026-09-22T23-50-07-869Z-d4ea4d40/tracking.so.ipa`; SHA-256 `e529cb0901c1a66594a250e1a146f74b683913cedff7491f63183bed60e271bb`. Both app build numbers are 152; profiles expire September 10, 2027 at 15:25:21 UTC. The signed IPA passes strict signature, production API/live Clerk, fixture-disabled, bundled-JavaScript, entitlements and phone/Watch device-provisioning checks.
- Installer metadata is `distribution.json` beside the IPA. Links expire **September 29, 2026, 23:55:29 UTC**. Light/dark mobile browser checks passed with a valid `itms-services:` Install button and no overflow. The manifest and complete 26,293,481-byte hosted IPA returned HTTP 200; the downloaded SHA-256 matches the verified local IPA. Evidence: `browser-check.json` and `installer-light.png` / `installer-dark.png` beside the IPA.
- The refreshed production Release simulator app starts into onboarding and remains running. Evidence: `/private/tmp/tracking-startup-release-final.png`; build log `/private/tmp/tracking-startup-simulator-final.log`. Physical iPhone startup remains for the user to validate. TypeScript and all eight release/reaction tests passed.
- Build 153 failed before compilation because a shared local provisioning-profile file disappeared during concurrent EAS work; it produced no IPA. Build 152 was already compiling locally, completed successfully, and was independently verified for this request. **Serialize local device builds** to avoid profile cleanup collisions. Neither Expo cloud quota nor OTA/store distribution was used.

Successful build/hosting command used for build 152 (from this directory; the working-directory name is historical, not the actual build number):

```sh
PATH=/private/tmp/tracking-pnpm-bin:$PATH DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer AWS_PROFILE=default EAS_LOCAL_BUILD_SKIP_CLEANUP=1 EAS_LOCAL_BUILD_WORKINGDIR=/private/tmp/tracking-share-build150 node --import tsx scripts/iphone/cli.ts release
node .release/startup-signing-repair/verify.cjs
node .release/verify-hosted.cjs .release/2026-09-22T23-50-07-869Z-d4ea4d40/distribution.json
```

The ignored `startup-signing-repair/verify.cjs` is a read-only EAS/Apple check. Reports there also record the independent IPA validation and active-certificate comparison. Signing verification needs macOS trust-service access; a sandbox-only `CSSMERR_TP_NOT_TRUSTED` must be rerun with that access, never bypassed. Signed URLs remain only in ignored release metadata.

If Xcode chooses a revoked identity despite EAS importing the active one, check `security list-keychains -d user` for stale temporary `eas-build-*` keychains. For this release, removing those stale keychains from the user search list with `security list-keychains -d user -s "$HOME/Library/Keychains/login.keychain-db"` left the existing valid identity available; the temporary keychain created by the next EAS run supplied its own signing identity. Do not delete the active certificate or weaken signature verification.

## Investigation — signing blocker resolved, September 23, 2026

- The user reports immediate exit at startup. Fresh local production build **147 failed at signing and produced no IPA or install link**. Xcode rejects the distribution certificate used by both phone and Watch as invalid/revoked. Apple's read-only certificate inventory no longer contains that certificate; the same certificate is embedded in build 145's provisioning profile. The profile's future expiration date does not make a revoked certificate valid.
- The user subsequently approved reuse of a valid existing certificate and matching profiles, without revocation. The EAS setup was found updated during verification and passed the read-only checks above. Preserve both registered devices in the Watch profile in any future repair.
- A fresh **Release simulator build** compiled with the production API/live Clerk configuration, fixture mode disabled, and bundled JavaScript (9,918,722 bytes). It launched successfully into onboarding and remained running. This does not validate physical-device signing or establish that every account-specific startup path works. Evidence: `/private/tmp/tracking-startup-release-20260923.png`; compiler log: `/private/tmp/tracking-startup-simulator-20260923.log`.
- Frontend TypeScript, all five release workflow tests, and `git diff --check` passed. No cloud build, OTA update, backend deployment or store submission was performed.

Exact checks and failed device-build command (from this directory):

```sh
node node_modules/typescript/bin/tsc --noEmit
node --import tsx --test tests/iphone-release.test.ts
PATH=/private/tmp/tracking-pnpm-bin:$PATH DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node --import tsx scripts/iphone/cli.ts check
PATH=/private/tmp/tracking-pnpm-bin:$PATH DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts build > /private/tmp/tracking-startup-build-20260923.log 2>&1
```

The local pnpm shim selects the already installed pnpm executable. The default launcher currently fails its registry-backed version switch in the restricted environment. After approved signing repair, rerun the local build, publish its explicit new IPA path with `AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish /absolute/path/to/new.ipa`, and verify the hosted bytes before sharing a link.

Exact production simulator compilation and startup commands:

```sh
node --import tsx -e 'const {spawnSync}=require("node:child_process");const {buildEnvironment}=require("./scripts/iphone/configuration.ts");const result=spawnSync("xcodebuild",["-quiet","-workspace","ios/trackingso.xcworkspace","-scheme","trackingso","-configuration","Release","-destination","platform=iOS Simulator,id=1E390112-CE48-4DD6-B61B-431D00A8EA55","-derivedDataPath","/private/tmp/tracking-startup-release-simulator","CODE_SIGN_IDENTITY=-","DEVELOPMENT_TEAM=7P4CMS849D","build"],{env:buildEnvironment(),stdio:"inherit"});process.exit(result.status??1)' > /private/tmp/tracking-startup-simulator-20260923.log 2>&1
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun simctl install 1E390112-CE48-4DD6-B61B-431D00A8EA55 /private/tmp/tracking-startup-release-simulator/Build/Products/Release-iphonesimulator/trackingso.app
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun simctl launch --terminate-running-process 1E390112-CE48-4DD6-B61B-431D00A8EA55 so.tracking.app
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun simctl io 1E390112-CE48-4DD6-B61B-431D00A8EA55 screenshot /private/tmp/tracking-startup-release-20260923.png
```

## Previous status — build 145, September 20, 2026

**September 23 correction:** this artifact used a certificate that is now revoked. Its previously successful local signature/hosting checks do not establish current iPhone installability or launchability. Do not return its link as a startup fix.

- **Local production build 145 is complete, verified and hosted**, version 1.0.0. It keeps the Tracking T icon/background watermark on portrait cards, anchors the landscape mark as a fixed bottom-right overlay inside the route/map area, and adds a small landscape route inset so both endpoint dots remain inside the exported canvas for 3- and 6-stat layouts.
- IPA: `.release/2026-09-20T11-25-47-050Z-fd136fc9/tracking.so.ipa`. SHA-256: `95c9d0cc7d2fa958c314bec38f1b403e94aaa4a4fc2bf7ebdb48f1bbd7d702c3`. Phone and embedded Watch companion are both build 145 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 20, 2027.
- Installer metadata: `.release/2026-09-20T11-25-47-050Z-fd136fc9/distribution.json`. Links expire **September 27, 2026, 11:29:57 UTC**. The capture requests the selected canvas width and height explicitly; the hosted installer page, manifest and IPA returned successfully.
- TypeScript, focused mobile-web share-card tests (light/dark) with canvas aspect-ratio, fixed map-overlay bounds and endpoint-marker-in-canvas assertions for both landscape stats counts, native release signing and `git diff --check` passed. No Expo cloud build quota, OTA publication, paid subscription or App Store submission was used.

Exact release command for this artifact:

```sh
cd apps/frontend-expo
PATH=/private/tmp/tracking-pnpm-bin:$PATH DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts release
```

The signed install URL is intentionally not recorded in tracked documentation.

## Previous status — build 119, September 18, 2026

- **Local production build 119 is complete, verified and hosted**, version 1.0.0. It includes the Garmin rolling-history sync status, imported-history totals and explicit backfill outcomes in the Health UI.
- IPA: `.release/2026-09-18T14-01-06-360Z-b12856f6/tracking.so.ipa`. SHA-256: `f6a95ef6fd91b367b7b17412454877323a79d45d39b8424ded42544b5a255ea0`. Phone and embedded Watch companion are both build 119 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-18T14-01-06-360Z-b12856f6/distribution.json`. Links expire **September 25, 2026, 14:05:41 UTC**. The release workflow verified the signed IPA, manifest and installer upload before returning the install link.
- The backend is deployed separately as `local/tracking-so-backend:garmin-rolling-20260918`, with migration `20260918150000_add_garmin_backfill_queue` applied. The live Lia probe refreshed all five Garmin permissions, advanced the rolling cursor through four summary types, and still observed zero imported workouts because Garmin rejected each historical backfill window with HTTP 400; no synthetic workout records were inserted.

Exact release command for this artifact:

```sh
AWS_PROFILE=default pnpm --filter frontend-expo build:iphone
```

The signed install URL is intentionally not recorded in tracked documentation.

## Previous status — build 115, September 18, 2026

- **Local production build 115 is complete, verified and hosted**, version 1.0.0. It includes the final native-validated share-card landscape layout: the route/map is on the left and six stats are on the right in a 3 rows × 2 columns disposition. The landscape content group is explicitly centered vertically with balanced breathing room; portrait remains route-above/stats-below.
- Native Maestro Apple Watch vitals flow passed on iOS 26.5 simulator, including the share-card editor, six stats, Landscape selection, all six stat labels, watermark and final screenshot at `test-results-native-ios/2026-09-18_132922/health-vitals-ios/takeScreenshot/workout-share-landscape.png`. Frontend TypeScript and `git diff --check` passed.
- IPA: `.release/2026-09-18T12-30-57-551Z-79109607/tracking.so.ipa`. SHA-256: `4cf3988ba6754f9e29983407f935b361cd5cd1ae7f041100a3c6a5b5bb003c25`. Phone and embedded Watch companion are both build 115 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-18T12-30-57-551Z-79109607-publish/distribution.json`. Links expire **September 25, 2026, 12:35:34 UTC**. Hosted verification returned HTTP 200 for light/dark installer pages, manifest and IPA, confirmed `itms-services:` links, no horizontal overflow, and matched the hosted IPA SHA-256 to the local artifact. The signed URL is intentionally not recorded here.
- The build was compiled locally with the existing production environment and signing credentials. No Expo cloud quota, OTA publication, paid subscription or App Store submission was used.

Exact release commands for this artifact:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
cd apps/frontend-expo
AWS_PROFILE=default pnpm build:iphone:publish .release/2026-09-18T12-30-57-551Z-79109607/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-18T12-30-57-551Z-79109607-publish/distribution.json
```

## Previous status — build 111, September 18, 2026

- **Local production build 111 is complete, verified and hosted**, version 1.0.0. It includes the native-validated share-card landscape reflow: the route/map is placed beside the stats, with six stats arranged as 3 rows × 2 columns; portrait remains route-above/stats-below. The landscape route is inset so the full path stays inside the exported card.
- Native Maestro Apple Watch vitals flow passed on iOS 26.5 simulator, including the share-card editor, six stats, Landscape selection, all six stat labels, watermark and final screenshot at `test-results-native-ios/2026-09-18_115441/health-vitals-ios/takeScreenshot/workout-share-landscape.png`. Frontend TypeScript and `git diff --check` passed.
- IPA: `.release/2026-09-18T10-56-17-282Z-cdd0b6ed/tracking.so.ipa`. SHA-256: `db3aa0c9b0af628f923a78ced19ba2e72b74c4296418a07e6481954603a473c1`. Phone and embedded Watch companion are both build 111 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-18T10-56-17-282Z-cdd0b6ed-publish/distribution.json`. Links expire **September 25, 2026, 11:01:45 UTC**. Hosted verification returned HTTP 200 for light/dark installer pages, manifest and IPA, confirmed `itms-services:` links, no horizontal overflow, and matched the hosted IPA SHA-256 to the local artifact. The signed URL is intentionally not recorded here.
- The build was compiled locally with the existing production environment and signing credentials. No Expo cloud quota, OTA publication, paid subscription or App Store submission was used.

Exact release commands for this artifact:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
cd apps/frontend-expo
AWS_PROFILE=default pnpm build:iphone:publish .release/2026-09-18T10-56-17-282Z-cdd0b6ed/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-18T10-56-17-282Z-cdd0b6ed-publish/distribution.json
```

## Previous status — build 106, September 18, 2026

- **Local production build 106 is complete, verified and hosted**, version 1.0.0. It supersedes build 104 as the newest Safari-install artifact.
- The onboarding interview now uses DeepSeek V4.1 Flash for coach validation, keeps plan design separate from session generation, and presents compact goal guidance cards with debounced first-pass checks. Only hard requirements block continuation; useful context offers an explicit “Continue anyway” choice and no automatic button timers.
- The build includes the persistent Start over action beneath the create-plan controls and the save-error retry flow. The backend validator route is live in `local/tracking-so-backend:goal-guidance-jev-final-20260918`; its first-pass checks use Jev’s typed evaluator, while conversational coach feedback uses DeepSeek V4.1 Flash.
- IPA: `.release/2026-09-18T09-35-23-274Z-c4abac05/tracking.so.ipa`. SHA-256: `a9591d53dd7182a5203a430fc52938ae8c417176702e70b5078ca66b8d374303`. Phone and embedded Watch companion are both build 106 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-18T11-01-07-087Z-840e6deb/distribution.json`. Links expire **September 25, 2026, 11:01:14 UTC**. The publisher independently verified HTTP 200 for the installer, manifest and hosted IPA; the hosted IPA is 26,233,114 bytes and its SHA-256 matches the local artifact. The signed URL is intentionally not recorded here.
- TypeScript, backend interview tests (16), focused onboarding browser cases and strict local release/parity checks passed. The build was compiled locally with the existing production environment and signing credentials; no Expo cloud quota, OTA publication, paid subscription or App Store submission was used.

Exact release commands for this artifact:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
cd apps/frontend-expo
AWS_PROFILE=default pnpm build:iphone:publish .release/2026-09-18T09-35-23-274Z-c4abac05/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-18T11-01-07-087Z-840e6deb/distribution.json
```

## Previous status — build 104, September 18, 2026

- **Local production build 104 is complete, verified and hosted**, version 1.0.0. It supersedes build 101 as the newest Safari-install artifact.
- Workout elevation now uses a true vertical axis: the chart shows maximum, midpoint and minimum altitude labels in metres on the y-axis. The old distance tick labels and `Distance along route` caption were removed; the horizontal distance remains legible from the profile shape and route range summary.
- The share-card preview now scales the full canvas to the available phone width and sizes its viewport from the selected format, so portrait and landscape previews retain their intended aspect ratio instead of clipping inside a square-ish container. Landscape six-stat cards use a compact two-column grid; the exported PNG remains the full-size canvas with the faded `tracking.so` watermark.
- IPA: `.release/2026-09-18T112000-share-responsive/tracking.so.ipa`. SHA-256: `b879ae0abb2cb2b824445f31558ce4029063edb70eeb3128146e0049acf9a082`. Phone and embedded Watch companion are both build 104 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-18T09-27-35-802Z-348c628e/distribution.json`. Links expire **September 25, 2026, 09:27:43 UTC**. The publisher independently verified HTTP 200 for the light and dark installers, manifest and hosted IPA, `itms-services:` install schemes, no horizontal overflow, and a matching local/hosted SHA-256 for build 104. The signed URL is intentionally not recorded here.
- TypeScript and the focused workout-details/share-card Playwright E2E passed, including explicit viewport-fit assertions. Strict release codesign, iPhone/Watch provisioning CMS, matching phone/Watch bundle metadata and production bundle markers passed. The native iOS Maestro E2E remains blocked because CoreSimulatorService refuses connections on this Mac; no native simulator pass is claimed for this build.
- The build was compiled locally with the existing production environment and signing credentials. No Expo cloud quota, OTA publication, paid subscription or App Store submission was used.

Exact release commands for this artifact:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
cd apps/frontend-expo
CI=1 node node_modules/@playwright/test/cli.js test e2e/workout-vitals.spec.ts --reporter=line --trace=off
AWS_PROFILE=default pnpm build:iphone:publish .release/2026-09-18T112000-share-responsive/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-18T09-27-35-802Z-348c628e/distribution.json
```

## Previous status — build 101, September 18, 2026

- **Local production build 101 is complete, verified and hosted**, version 1.0.0. It includes the onboarding save-error recovery fix: **Try again** resubmits the current clarification, and **Start over** is available as a quiet secondary action that creates a fresh clarification draft.
- The backend acceptance fix is live in production as `local/tracking-so-backend:interview-clarification-20260918` and healthy. The clarification facts remain separate from session generation; the legacy duration field is accepted only as a rollout-compatibility transport field and is stripped before the clarification facts reach the model.
- IPA: `.release/2026-09-18T08-46-46-594Z-3bc10ed5/tracking.so.ipa`. SHA-256: `8eebaed40cecc9703d50d0c70fc3aeb71f9a9c41d35dfc4d6a9bd79c67e94d3d`. Phone and embedded Watch companion are both build 101 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-18T08-51-44-446Z-d70130d9/distribution.json`. The link expires **September 25, 2026, 08:51:50 UTC**. The installer page, manifest and complete hosted IPA returned HTTP 200, and the hosted IPA SHA-256 matches the local artifact. The signed URL is intentionally not recorded here.
- Frontend and backend TypeScript passed; the focused onboarding Playwright tests passed, including the new Start over failure recovery case; the targeted interview backend suite passed (15 tests). Strict release signing, production environment and iPhone/Watch provisioning verification passed. The optional headless Chrome hosted-page check could not run because Chrome aborted on this Mac before loading; direct Safari installer assets were verified instead.
- The build was compiled locally with the existing production environment and signing credentials. No Expo cloud quota, OTA publication, paid subscription or App Store submission was used.

Exact release commands for this artifact:

```sh
python3 .release/check-parity-ipa.py .release/2026-09-18T08-46-46-594Z-3bc10ed5/tracking.so.ipa 101
AWS_PROFILE=default ./node_modules/.bin/tsx scripts/iphone/cli.ts publish .release/2026-09-18T08-46-46-594Z-3bc10ed5/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-18T08-51-44-446Z-d70130d9/distribution.json
```

## Previous status — build 99, September 18, 2026

- **Local production build 99 is complete, verified and hosted**, version 1.0.0. It supersedes build 97 as the newest Safari-install artifact.
- The running share-card export is now deliberately minimal in both portrait and landscape: the image contains only the route and selected workout stats. The previous `Running` / date / Apple Watch header is removed. A small, faded activity icon plus `tracking.so` watermark sits in the lower-right corner of the transparent canvas.
- The share-card editor still supports swipeable controls for route color, three or six stats, and portrait or landscape format. The landscape export places the map and stats side by side; the preview remains horizontally swipeable on a phone when the full canvas is wider than the sheet.
- IPA: `.release/2026-09-18T103000-share-watermark/tracking.so.ipa`. SHA-256: `f07040b9b58067f1e441b493b76b714f5397290880cfb4e73ef9aac03adc7825`. Phone and embedded Watch companion are both build 99 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-18T08-35-08-315Z-dc4a8ea1/distribution.json`. Links expire **September 25, 2026, 08:35:17 UTC**. The publisher independently verified HTTP 200 for the light and dark installers, manifest and hosted IPA, `itms-services:` install schemes, no horizontal overflow, and a matching local/hosted SHA-256 for build 99. The signed URL is intentionally not recorded here.
- TypeScript and the focused Playwright workout-details/share-card E2E passed. Strict release codesign, iPhone/Watch provisioning CMS, matching phone/Watch bundle metadata and production bundle markers passed. The native iOS Maestro E2E remains blocked because CoreSimulatorService refuses connections on this Mac; no native simulator pass is claimed for this build.
- The build was compiled locally with the existing production environment and signing credentials. No Expo cloud quota, OTA publication, paid subscription or App Store submission was used.

Exact release commands for this artifact:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
cd apps/frontend-expo
CI=1 node node_modules/@playwright/test/cli.js test e2e/workout-vitals.spec.ts --reporter=line
AWS_PROFILE=default pnpm build:iphone:publish .release/2026-09-18T103000-share-watermark/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-18T08-35-08-315Z-dc4a8ea1/distribution.json
```

## Previous status — build 97, September 18, 2026

- **Local production build 97 is complete, verified and hosted**, version 1.0.0. It supersedes build 96 as the newest Safari-install artifact.
- Friends now sort by each person's non-deleted activity-entry count, including entries without a linked activity definition. The entry count is no longer displayed in the friends list, and the production backend is running the matching focused overlay `local/tracking-so-backend:friends-entry-count-20260918`.
- Workout details now label the elevation chart's x-axis with route-distance ticks (start, midpoint and finish) plus an explicit “Distance along route” caption, so the profile's rises and falls are easier to read.
- Running workout details now end with a **Create share card** action. The editor previews a transparent PNG route silhouette with start/finish markers and supports swipeable controls for route color (Sunset, Lime, Violet or Ice), three or six stats, and portrait or landscape format. Sharing uses the existing native `react-native-view-shot` + `expo-sharing` path; the captured canvas itself remains transparent.
- IPA: `.release/2026-09-18T08-10-18-989Z-664084d2/tracking.so.ipa`. SHA-256: `52dada2ce996261f37afee28ca1fae6c8e85703f260aeb8ae6635933d2cc7d17`. Phone and embedded Watch companion are both build 97 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-18T08-10-18-989Z-664084d2/distribution.json`. Links expire **September 25, 2026, 08:16:27 UTC**. The publisher independently verified HTTP 200 for the installer and manifest, a ranged hosted IPA download, and a matching local/hosted SHA-256 for build 97. The signed URL is intentionally not recorded here.
- Backend/frontend TypeScript, Vite lint, focused native profile tests (4/4), strict release codesign, iPhone/Watch provisioning CMS, matching phone/Watch bundle metadata and production IPA packaging passed. The existing Expo Doctor warnings remain non-blocking.
- The build was compiled locally with the existing production environment and signing credentials. No Expo cloud quota, OTA publication, paid subscription or App Store submission was used.

Exact release commands for this artifact:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
cd apps/frontend-expo
PATH=/private/tmp/tracking-pnpm-bin:$PATH DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node --import tsx scripts/iphone/cli.ts release
node .release/verify-hosted.cjs .release/2026-09-18T08-10-18-989Z-664084d2/distribution.json
```

## Previous status — build 94, September 18, 2026

- **Local production build 94 is complete, verified and hosted**, version 1.0.0. It supersedes build 92 as the newest Safari-install artifact.
- This release contains the onboarding interview clarification change: weekly cadence is captured independently from session duration, and the clarification layer does not prescribe or generate sessions.
- IPA: `.release/2026-09-18T07-51-49-320Z-5a5580c1/tracking.so.ipa`. SHA-256: `fc0cbe3677cf11cfe7eca7815659293f960b0cdab02fc2d7d2990489b2272720`. Phone and embedded Watch companion are both build 94 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-18T07-58-52-776Z-c261c89d/distribution.json`. Links expire **September 25, 2026, 07:59:02 UTC**. The publisher verified HTTP 200 for the installer, manifest and complete hosted IPA; the hosted IPA is build 94 and its SHA-256 matches the local artifact. The signed URL is intentionally not recorded here.
- The full Playwright light/dark browser check could not run because headless Chrome aborted on this Mac; the publisher's direct hosted-resource checks passed. Physical installation still needs confirmation on the user's iPhone.
- The build was compiled locally with the existing production environment and signing credentials; no Expo cloud quota, OTA publication, paid subscription or App Store submission was used. The build workflow does not deploy the backend; the matching backend interview change remains in the working tree until separately released.

Exact release commands for this artifact:

```sh
python3 .release/check-parity-ipa.py .release/2026-09-18T07-51-49-320Z-5a5580c1/tracking.so.ipa 94
AWS_PROFILE=default ./node_modules/.bin/tsx scripts/iphone/cli.ts publish .release/2026-09-18T07-51-49-320Z-5a5580c1/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-18T07-58-52-776Z-c261c89d/distribution.json
```

## Previous status — build 92, September 18, 2026

- **Local production build 92 is complete, verified and hosted**, version 1.0.0. It supersedes build 91 as the newest Safari-install artifact.
- The Add-page **Log voice note** card and Home **Voice note waiting** card now use the same neutral card surface and border as the activity tiles. Only the larger standalone mic keeps a slight selected-theme tint (60% accent alpha); the card sits above the **Log Activity** header, with a little more horizontal breathing room and no filled mic badge.
- A native iOS 26.5 simulator capture passed in dark amber using the rebuilt current native bundle: `test-results-native-ios/2026-09-18_084800/voice-note-ios/takeScreenshot/native-dark-add-voice-note.png`. The capture confirms the app-native surface, neutral card treatment, card/header ordering and no filled mic badge; the existing PWA capture is not used as native evidence.
- The friends list now sorts by total logged activity count, uses circular profile avatars, and keeps the native profile navigation inside the persistent tab layout.
- IPA: `.release/2026-09-18T07-48-43-030Z-0f14c4a0/tracking.so.ipa`. SHA-256: `421cd077db29f6872daa1c03d6eaa20d3a9c122511f92d955aebdaf5c163a765`. Phone and embedded Watch companion are both build 92 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-18T07-53-28-796Z-53c4a11c/distribution.json`. Links expire **September 25, 2026, 07:53:38 UTC**. The publisher verified HTTP 200 for the installer, manifest and complete hosted IPA; the hosted IPA is build 92 and its SHA-256 matches the local artifact. The signed URL is intentionally not recorded here.
- The production backend overlay `local/tracking-so-backend:health-workout-graphs-20260918` is live and healthy, based on the active Garmin-backed image. It adds the Apple Health HR-series and route serializers while retaining elevation/zones. No database migration was required; rollback is preserved as `.env.before-health-workout-graphs-20260918` on the server.
- The build was compiled locally with the existing production environment and signing credentials; no Expo cloud quota, OTA publication, paid subscription or App Store submission was used. Expo Doctor still reports the pre-existing workspace-module gitignore warning and SDK patch-version drift; those did not prevent the signed archive. The same frontend source passed the DARK native iOS Maestro E2E in the preceding build, including the real MapKit route, elevation profile, HR chart, zones and colored icons; build 89 contains the same native markers.

Exact release commands from the repository root unless otherwise noted:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
cd apps/frontend-expo
CI=1 node node_modules/@playwright/test/cli.js test e2e/voice-log.spec.ts --reporter=line
pnpm build:iphone:local
node --import tsx scripts/iphone/cli.ts package .release/2026-09-18T07-48-43-030Z-0f14c4a0/tracking.so.ipa
AWS_PROFILE=default pnpm build:iphone:publish .release/2026-09-18T07-48-43-030Z-0f14c4a0/tracking.so.ipa
```

## Previous release — build 83, September 17, 2026

- **Local production build 83 is complete, verified and hosted**, version 1.0.0. It supersedes build 80 as the newest Safari-install artifact.
- The voice-note review now compares extracted activities with the user's existing same-day entries before selection. A matching activity such as Running is shown under **Already logged** and excluded from the commit by default, so a voice note cannot count the same session twice. Exact-time notes still require an exact local-time match; day-only notes use the existing local-day entry.
- Future intention language is separated from completed logs. In the screenshot's wording, “I want to play every day…” is linked to the most recently mentioned Guitar activity even though the intention does not repeat the word guitar. The review drawer shows a restrained highlighted **This could become a plan** card with the extracted cadence/duration and two safe next steps: **Start a plan conversation** (the existing coach-led onboarding, prefilled with the voice goal) or **Ask coach instead** (opens the coach composer with context; it does not send automatically).
- An uncommitted review draft is persisted locally with AsyncStorage until the user saves or dismisses it. Home now shows a top-level blue **Voice note waiting** card with **Review note** and **Dismiss** actions. Leaving for plan onboarding and returning Home therefore preserves the review instead of losing it; dismissing or saving clears it.
- Add keeps **Log voice note** as a quieter blue secondary card. The principled drawer continues to show the transcript, selectable extracted activities/metrics, private note, unresolved items, and explicit final confirmation before any save.
- New focused browser coverage passes for the entry point, review/deduplication, pending draft/navigation/dismissal, and light/dark review screenshots. Existing Add-page logger and activity-editor regression coverage also passes.
- IPA: `.release/2026-09-17T22-42-28-691Z-voice-note-smart-pending/tracking.so.ipa`. SHA-256: `412aea5fe0a983291e965b2a26d2619ce80db8046c8a0665a44064e087e1dd4c`. Phone and embedded Watch companion are both build 83 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-17T22-47-22-116Z-3e010cca/distribution.json`. Links expire **September 24, 2026, 22:47:32 UTC**. The publisher verified HTTP 200 for the installer, manifest and complete hosted IPA, and the hosted IPA hash matches the local artifact. The signed URL is intentionally not recorded here.
- The build was compiled locally with the existing production environment and signing credentials; no Expo cloud quota, OTA publication, paid subscription, backend deployment or App Store submission was used. Expo Doctor still reports the pre-existing workspace-module gitignore warning and SDK patch-version drift; those did not prevent the signed archive.

Exact release commands from the repository root unless otherwise noted:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
cd apps/frontend-expo
CI=1 node node_modules/@playwright/test/cli.js test e2e/voice-log.spec.ts e2e/voice-log-review.spec.ts e2e/voice-log-pending.spec.ts --reporter=line
CI=1 node node_modules/@playwright/test/cli.js test e2e/logger.spec.ts e2e/activity-editor.spec.ts --reporter=line
pnpm build:iphone:local
node --import tsx scripts/iphone/cli.ts package .release/2026-09-17T22-42-28-691Z-voice-note-smart-pending/tracking.so.ipa
AWS_PROFILE=default pnpm build:iphone:publish .release/2026-09-17T22-42-28-691Z-voice-note-smart-pending/tracking.so.ipa
```

## Previous release — build 80, September 17, 2026

- **Local production build 80 is complete, verified and hosted**, version 1.0.0. It is the newest published artifact and the one to install.
- Build 80 makes the Check-ins insights **Sleep score** row compact, so sleep reads as one more row beside the activity correlations instead of a block of its own. The row is now the 🛌 emoji and `Sleep score`, the reliability dot, the same green/red correlation bar the activity rows draw, the signed percentage, and a disclosure chevron. The three Good/Fair/Poor band bars and the explanatory copy moved behind that chevron, which uses `accessibilityState={{ expanded }}` and swaps lucide `ChevronDown`/`ChevronUp`. Collapsed, the row is visually indistinguishable in structure from gym, Chess and running.
- This reverses build 71's lucide **Moon** icon decision for the insights row only: rows there use the `{emoji} {title}` convention that the activity rows already follow, so the row now carries the 🛌 emoji and `sleepActivity.emoji` changed from 😴 to 🛌 in `src/features/metrics/model.ts`. The Health-tab card is unchanged.
- The bands are 8px inside the expanded detail instead of 12px, so the detail reads as secondary to the row rather than competing with it.
- Everything build 78 established about the sleep numbers is retained: a learning night is estimated from its computed components rather than scored zero, bands render from the first paired night, and the percentage and band averages still require the three paired nights a correlation needs.
- Build 71 adds the **Sleep score** row to the Check-ins insights island so sleep reads as one more contributor alongside activities. The row was previously missing entirely for an account whose synced nights are all still `learning`.
- Build 71 also fixes an out-of-range check-in bug found by querying the production database: the user's Happiness check-in on September 17 has a rating of 8, and the sleep bands are drawn against a 1–5 scale, so that average would have rendered a bar at 110% of its track. The sleep bands now use the same valid-rating filter as the heatmap, while the activity correlations keep their complete numeric history as before. With the filter applied the user's current data has two paired nights per metric, so the row renders with `—` until one more night pairs.
- Build 80 carries forward the workout elevation/heart-rate-zone and Health-tab Sleep score work described below, the Apple Watch voice-note refinement flow, and the Apple Health transient-failure recovery fix.
- The reported Health-screen 502s were an infrastructure interruption rather than an Apple Watch payload problem. Caddy logged `connect: connection refused` to the backend at `2026-09-17T15:15Z` for workouts, reconciliation preview, sleep and sync endpoints at the same time as unrelated API routes; the backend recovered and is currently healthy. No Health schema or Watch binary change was required for that incident.
- Apple Health 502/503/504 and network failures are now presented as temporary unavailability, retry automatically with bounded backoff, retry again when the app returns to the foreground, and expose a **Try again** action in both the workout-history and Apple Health sections. Existing workout data remains visible while a refresh fails.
- The Watch review screen now has **Save voice note**, **Make changes**, and **Start over**. Make changes records an incremental correction, sends the original transcript plus the current draft and follow-up transcript to the backend, and returns a new review draft. Examples include “change Energy to five out of five”, “remove the run”, or “scratch all the logs but keep the note”. Start over keeps the original full re-record behavior.
- Investigation of the reported delay found a 7.57-second preview request: speech-to-text completed after roughly 3.2 seconds and extraction used most of the remaining time. Existing logs did not expose a thinking-token breakdown, so the voice-log Luna request now uses **xhigh** reasoning (instead of max) and emits separate STT/model/total timing fields for future checks.
- The workout-details view now includes a route-derived elevation profile, a heart-rate chart, and a five-bar heart-rate-zone chart for running, with colored metric icons. On iOS, the route section uses a native Apple MapKit view with Apple map tiles, a yellow route polyline, and start/finish markers. HealthKit reads workout routes and the sync re-reads the full 30-day imported window so existing workouts can be enriched after an app update.
- Existing Apple Health connections now re-run authorization for the expanded read set, including workout routes. The upload sends the native requested-data list to the backend instead of the old workout/sleep-only list.
- The carried-forward production backend overlay `local/tracking-so-backend:health-elevation-20260917` remains live and healthy for Health elevation/zones. The HR-series/route backend overlay is prepared locally but has not been deployed to production yet. No database migration was required.
- This build gives the Health-tab **Sleep score** card the bar treatment the user expected: each component (Duration, Consistency, Interruptions) draws a bar against its own fixed point budget (50/30/20), and each night in the strip draws a bar for time asleep against the same 8-hour reference the Duration component scores against. A component still being learned shows an empty track with its `—/30` value instead of reading as a zero, and every recorded night keeps its bar even before a total exists.
- Build 65 fixed the bars on the Health-tab card. Build 71 extends the same treatment to the Check-ins insights row, which now renders even while every night is still learning.
- The bundled JavaScript contains the `Sleep score details` expander, the `correlation-sleep-score` row, `Good nights`, `Sleep pairs each check-in`, `Nights compared`, `estimated from their measured components`, `Time asleep on` and `8-hour reference` markers; all parity markers pass.
- IPA: `.release/2026-09-17T22-13-28-796Z-bdf8266d/tracking.so.ipa`. SHA-256: `0e5e6d0886059091cad5f7c43486bad437fc8c0a924113ccebf6f44c612bd9dc`. Phone and embedded Watch companion are both build 80 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-17T22-20-28-212Z-c4994cdb/distribution.json`. Links expire **September 24, 2026, 22:20:38 UTC**. The installer page, manifest and complete hosted IPA (26,209,878 bytes) all returned HTTP 200 in both light and dark, the Install link stayed `itms-services:`, neither theme overflowed horizontally, and the hosted IPA hash matches the local artifact.
- Both sleep insights browser cases pass, along with the sleep-correlation model tests and the repo-wide TypeScript check. The row's collapsed and expanded states were inspected in light and dark.
- The native iOS Maestro E2E passed in DARK, including workout details, elevation profile, heart-rate chart, real Apple MapKit route map, heart-rate zones and colored icons. Screenshots are under `test-results-native-ios/2026-09-17_224322/health-vitals-ios/takeScreenshot/`; the map screenshot was visually inspected for Apple map tiles and labels.
- The focused native verification passed. The repo-wide frontend TypeScript check still reports unrelated pre-existing `VoiceLogDrawer.tsx` errors. The build was compiled locally; no Expo cloud quota, OTA publication or App Store submission was used. The publisher’s build verification confirmed the production bundle, release signature, registered iPhone/Watch provisioning and both native app identities.
- The working tree is shared, so this build also carries the concurrent Apple Watch metrics changes present when it compiled.
- This build retains the Apple Watch **Log voice note** flow and fixes the recorder startup failure shown on-device (`OSStatus -50`). The Watch now uses a watchOS-compatible default recording mode instead of combining the record-only category with the playback-only spoken-audio mode. The flow still records up to 90 seconds, uses the existing Parakeet speech-to-text path, extracts activities/metrics/private notes with GPT-5.6 Luna at xhigh reasoning effort, and requires review before saving.
- The production backend overlay is live as `local/tracking-so-backend:voice-log-refinement-20260917c`, healthy at `https://api.tracking.so/health`, and the voice-log route remains protected by authentication. No database migration was required.
- Concurrent local builds for different apps share `~/Library/MobileDevice/Provisioning Profiles` and clobber it during export; do not run two EAS local builds at once.

Exact release commands from the repository root unless otherwise noted:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
cd apps/frontend-expo
npx playwright test e2e/health.spec.ts e2e/polish.spec.ts --reporter=line
node --import tsx --test tests/*.test.ts
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-17T22-13-28-796Z-bdf8266d/tracking.so.ipa 80
AWS_PROFILE=default ./node_modules/.bin/tsx scripts/iphone/cli.ts publish .release/2026-09-17T22-13-28-796Z-bdf8266d/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-17T22-20-28-212Z-c4994cdb/distribution.json
```

## Previous release — build 78, September 17, 2026

- **Local production build 78 is complete, verified and hosted**, version 1.0.0.
- IPA: `.release/2026-09-17T21-50-42-936Z-689d80e5/tracking.so.ipa`. SHA-256: `287bd8ceb5a50f4e3e55646542a53f3c5943ceb25529b28303227bbf7cd05fda`.
- Installer metadata: `.release/2026-09-17T21-56-52-352Z-380ab450/distribution.json`.
- Build 78 introduced the estimated-night quality, the lucide **Moon** insights icon and the Health-tab bar treatment; build 80 replaces the insights row with the compact emoji row and one correlation bar.

## Previous release — build 66, September 17, 2026

- **Local production build 66 is complete, verified and hosted**, version 1.0.0.
- IPA: `.release/2026-09-17T15-52-15-548Z-9668a5d7/tracking.so.ipa`. SHA-256: `8cb27e5268a53a76bc948ba0a1bcff191d02b743f14ae90484ece3a0cb5f867e`.
- Installer metadata: `.release/2026-09-17T18-10-48-771Z-8705f45b/distribution.json`.
- Build 66 added the Check-ins sleep row but still let an out-of-range check-in stretch a band bar; build 71 replaces it.

## Previous release — build 65, September 17, 2026

- **Local production build 65 is complete, verified and hosted**, version 1.0.0.
- IPA: `.release/2026-09-17T16-35-00-000Z-health-sync-retry/tracking.so.ipa`. SHA-256: `21b0ea716deba0a41642f853b6dc565d860e28228e751e5bb4bed0db3655b46f`. Both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-17T15-43-52-810Z-6a8b4a5d/distribution.json`.
- Build 65 gave the Health-tab Sleep score card its component and night bars, but the Check-ins insights island still showed no sleep row while every synced night was still learning.

## Previous release — build 57, September 17, 2026

- **Local production build 57 is complete, verified and hosted**, version 1.0.0.
- IPA: `.release/2026-09-17T15-25-00-000Z-voice-log-fix/tracking.so.ipa`. SHA-256: `0042358190e39e7a9453195d78eade5bd4f40102811f2d30a307229e52832a01`. Phone and embedded Watch companion are both build 57 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Build 57 does not contain the Sleep score card bars.

## Previous release — build 49, September 17, 2026

- **Local production build 49 is complete, verified and hosted**, version 1.0.0.
- IPA: `.release/2026-09-17T10-26-50-130Z-8a544750/tracking.so.ipa`. SHA-256: `84239f3fede585d9cb6189b2a693b4fe0d240ee744aeab38d2f043e1c1fdfe90`. Phone and embedded Watch companion are both build 49 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027. The phone profile contains 1 provisioned device and the Watch profile 2 (iPhone 16 Pro `00008140-000148693CC0801C` and Apple Watch Ultra 2 `00008310-0013233126D9A01E`).
- Installer metadata: `.release/2026-09-17T10-31-57-136Z-00284cd6/distribution.json`. Links expire **September 24, 2026, 10:32:03 UTC**. The installer page and manifest returned HTTP 200 and the complete hosted IPA (26,021,525 bytes) returned HTTP 200 with its SHA-256 matching the local artifact. The full light/dark Playwright installer check could not run headless in the sandbox (Chrome refused to launch), so the installer was validated by fetching the page, the `itms-services` manifest and the IPA directly; the earlier published build 47 retains its complete browser-check evidence.
- The onboarding gate fix that accompanied this build is **backend-only** and ships separately as production image `local/tracking-so-backend:onboarding-luna-20260917`; it changes no frontend code. See [the onboarding guide](../../docs/native-onboarding-interview.md).
- Backend TypeScript passed, the focused follow-through unit suite passed (27 tests), and no database migration was required. Build 49 was compiled locally; no Expo cloud quota, OTA publication or App Store submission was used.

Exact release commands from the repository root unless otherwise noted:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
pnpm --filter backend-node exec tsc --noEmit
cd apps/frontend-expo
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-17T10-26-50-130Z-8a544750/tracking.so.ipa 49
node --import tsx scripts/iphone/cli.ts publish .release/2026-09-17T10-26-50-130Z-8a544750/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-17T10-31-57-136Z-00284cd6/distribution.json
```

## Previous release — build 43, September 16, 2026

- **Local production build 43 is complete, verified and hosted**, version 1.0.0. Profile → History now receives linked Apple Watch metadata through the activity-entry endpoint, so the owner's history cards show the same compact Apple Watch row and focused vitals detail as Timeline. The backend maps the reconciliation once and removes the join data before returning the response.
- Watch-derived values remain private by default. The existing explicit **Share with activity** choice controls what other viewers can see. No database migration was required; production image `local/tracking-so-backend:health-vitals-20260916d` is live and healthy.
- IPA: `.release/2026-09-16T19-45-52-509Z-c47914e6/tracking.so.ipa`. SHA-256: `de6b941e5f1b51d7bf1f978a566352ca42db5451377079c197a0cb5efcbd52ee`. Phone and embedded Watch companion are both build 43 (`so.tracking.app` and `so.tracking.app.watchkitapp`); both profiles expire September 10, 2027.
- Installer metadata: `.release/2026-09-16T19-51-31-742Z-df62ab8c/distribution.json`. Links expire **September 23, 2026, 19:51:38 UTC**. The installer, manifest and complete hosted IPA returned HTTP 200; the downloaded IPA is 25,997,843 bytes and its SHA-256 matches the local artifact. Light/dark mobile installer checks passed with the native Install scheme and no horizontal overflow.
- Frontend and backend TypeScript passed. The Health/vitals Playwright cases and release marker checks passed; build 43 was compiled locally with Xcode 26.6. No Expo cloud quota, OTA publication or App Store submission was used.

Exact release commands from the repository root unless otherwise noted:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
pnpm --filter backend-node exec tsc --noEmit
cd apps/frontend-expo
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-16T19-45-52-509Z-c47914e6/tracking.so.ipa 43
python3 .release/check-health-effort-ipa.py .release/2026-09-16T19-45-52-509Z-c47914e6/tracking.so.ipa 43
node --import tsx scripts/iphone/cli.ts publish .release/2026-09-16T19-45-52-509Z-c47914e6/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-16T19-51-31-742Z-df62ab8c/distribution.json
```

## Previous release — build 39, September 16, 2026

- **Local production build 39 is complete, verified and hosted**, version 1.0.0. Apple Watch vitals now belong to the tracking.so activity: the owner's profile/timeline card shows one compact Apple Watch row with the most useful available signals, and tapping it opens a focused detail screen headed by the linked activity and amount. Missing Health values are omitted instead of rendering empty fields.
- Watch data is private by default. During reconciliation the user can explicitly choose **Share with activity**; only then does the compact Watch summary appear to other people wherever that activity is rendered. Existing linked workouts have no share flag and remain private. The backend strips Watch-derived exact times, duration and distance from non-owner responses when the workout is private.
- The Health inbox uses one dominant review action and continues through pending workouts as a batch. Resolved workouts open their vitals. The native Health module registers a workout observer, requests immediate background delivery and can show **Workout detected** when notification permission already exists; app activation remains the reliable sync fallback because iOS controls background scheduling and access to protected Health data.
- IPA: `.release/2026-09-16T12-59-18-262Z-9b5a4b42/tracking.so.ipa`. SHA-256: `97243edb36c07cff8ea7cd80f45bb0da381b78408a72b99f12a3bc7f71cb1238`. Release reports verify build 39, production configuration, bundled JavaScript, release signatures, registered phone/Watch provisioning, and the native Health/Watch modules. The actual embedded phone profile contains both HealthKit and HealthKit background-delivery entitlements.
- Installer metadata and signed URL: `.release/2026-09-16T12-59-18-262Z-9b5a4b42/distribution.json`. Links expire **September 23, 2026, 13:03:46 UTC**. The installer, manifest and complete hosted IPA returned HTTP 200; downloaded size is 26,035,389 bytes and SHA-256 matches the local artifact. Mobile-width installer checks passed in light and dark, with the native Install scheme and no horizontal overflow.
- Phone and Watch are both build 39; both profiles expire September 10, 2027. Installing from Safari replaces the prior build and keeps app data. Physical installation and real locked-phone HealthKit background timing remain for the user to confirm.
- Frontend and backend TypeScript passed. All 57 frontend unit tests, 14 focused backend reconciliation/schema tests, and the final ten Health/vitals Playwright cases passed. The focused browser screenshots for workout review and the activity-linked vitals screen were inspected. Backend integration tests could not start because the local PostgreSQL test service at `127.0.0.1:55322` was not running; the deployed production health endpoint and unauthenticated route enforcement were checked separately.
- Backend image `local/tracking-so-backend:health-vitals-20260916c` is live and healthy with no database migration. Build 38 was stopped before export for the final detail-header polish and was never published. Build 39 was compiled locally on Xcode 26.6. No Expo cloud quota, OTA publication or App Store submission was used.

Exact release commands from the repository root unless otherwise noted:

```sh
pnpm --filter frontend-expo exec tsc --noEmit
pnpm --filter backend-node exec tsc --noEmit
pnpm --filter frontend-expo test
pnpm --filter backend-node exec node --import tsx --test src/services/health/apple/reconciliation/service.test.ts src/services/health/apple/schemas.test.ts
cd apps/frontend-expo
CI=1 node node_modules/@playwright/test/cli.js test e2e/health.spec.ts e2e/workout-vitals.spec.ts
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-16T12-59-18-262Z-9b5a4b42/tracking.so.ipa 39
python3 .release/check-health-effort-ipa.py .release/2026-09-16T12-59-18-262Z-9b5a4b42/tracking.so.ipa 39
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-16T12-59-18-262Z-9b5a4b42/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-16T12-59-18-262Z-9b5a4b42/distribution.json
```

## Previous release — build 37, September 16, 2026

- **Local production build 37 is complete, verified and hosted**, version 1.0.0. A workout with one plausible existing log now opens with that strongest candidate already selected, including when Apple Health and the manual log use different quantities. The user can link immediately or open **Change workout match**. Build 36's compact Home prompt, continuous batch review, explicit heart-rate provenance and all earlier onboarding/Watch behavior are retained.
- Ambiguous, possible-duplicate and unit-incompatible results do not receive a silent default. They open the existing **Choose a match** view directly with the conflict reason and require a deliberate selection before the single **Link workout** action appears. Backend candidates remain limited to semantically compatible logs on the workout's local day; no extra conflict flow was added.
- IPA: `.release/2026-09-16T12-29-51-136Z-22afb6cc/tracking.so.ipa`. SHA-256: `028fd9ac5c8086c8a562e82ad1155d40f01f56f8244d6773d09c9516fc48eddf`. Release reports verify build 37, production configuration, release signatures, registered phone/Watch provisioning, retained native Health/Watch/ExpoAudio modules and all previous feature markers. `auto-match-markers.json` verifies the new selection and conflict-gate functions in the IPA's actual bundled JavaScript.
- Installer metadata and signed URL: `.release/2026-09-16T12-34-51-758Z-8e3a6d63/distribution.json`. Links expire **September 23, 2026, 12:34:59 UTC**. The installer, manifest and complete hosted IPA returned HTTP 200; downloaded size is 26,025,901 bytes and SHA-256 matches the local artifact. Mobile-width installer checks passed in light and dark, with the native Install scheme and no horizontal overflow.
- Phone and Watch are both build 37; both profiles expire September 10, 2027. Installing from Safari replaces the prior build and keeps app data. Physical installation remains for the user to confirm.
- Frontend TypeScript, seven focused effort/date/matching model tests and all nine Health browser cases passed. The browser conflict case opens the chooser directly; the native fixture sets `recommendedAction` to null with a value mismatch and still verifies the best existing log is selected without the extra chooser step. Full native iOS Health flows passed in DARK and LIGHT, including amount/match/create paths, two-workout batch transition, sleep screens and simulator Health authorization/sync. Screenshots were inspected at `test-results-native-ios/2026-09-16_132757/health-ios/takeScreenshot/` and `2026-09-16_132855/health-ios/takeScreenshot/`.
- Compiled locally on Xcode 26.6. No Expo cloud quota, OTA publication, backend deployment or App Store submission was used. Logs: `/private/tmp/tracking-health-auto-match-build.log`, `/private/tmp/tracking-health-auto-match-publish.log`, `/private/tmp/tracking-health-auto-match-hosted.log`, `/private/tmp/tracking-health-auto-match-native-DARK.log` and `/private/tmp/tracking-health-auto-match-native-LIGHT.log`. The publication log contains the private signed URL.

Exact release commands from this frontend directory:

```sh
pnpm exec tsc --noEmit
node --import tsx --test tests/workout-effort.test.ts tests/workout-review-date.test.ts
CI=1 DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node node_modules/@playwright/test/cli.js test e2e/health.spec.ts
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-16T12-29-51-136Z-22afb6cc/tracking.so.ipa 37
python3 .release/check-follow-through-ipa.py .release/2026-09-16T12-29-51-136Z-22afb6cc/tracking.so.ipa 37
python3 .release/check-weekly-profile-ipa.py .release/2026-09-16T12-29-51-136Z-22afb6cc/tracking.so.ipa 37
python3 .release/check-assistance-ipa.py .release/2026-09-16T12-29-51-136Z-22afb6cc/tracking.so.ipa 37
python3 .release/check-interview-ipa.py .release/2026-09-16T12-29-51-136Z-22afb6cc/tracking.so.ipa 37
python3 .release/check-health-effort-ipa.py .release/2026-09-16T12-29-51-136Z-22afb6cc/tracking.so.ipa 37
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-16T12-29-51-136Z-22afb6cc/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-16T12-34-51-758Z-8e3a6d63/distribution.json
```

## Previous release — build 35, September 16, 2026

- **Local production build 35 is complete, verified and hosted**, version 1.0.0. Native onboarding now restores microphone dictation through the authenticated production STT route. Transcripts append to existing typed text. Each semantic answer now passes through a dedicated coach validation screen with the coach avatar, stable word-by-word fade-in, a Continue action revealed after the message, and a twelve-second growing automatic-continue bar. Rejected answers return to the same question with a concrete-answer help card.
- Production speech-to-text is configured server-side through OpenRouter model `nvidia/parakeet-tdt-0.6b-v3`; no provider credential is bundled in the app. The deployed backend selected Parakeet at startup and accurately transcribed a synthetic M4A request through the live STT service. OpenRouter lists this model at `$0.0015/minute`; the request path remains the authenticated `/ai/transcribe` route.
- IPA: `.release/2026-09-16T08-26-01-601Z-a820a0cf/tracking.so.ipa`. SHA-256: `1d961ccff47e4317375b4c4f4514c94d6611bf02587dfc6a3ad32af7b75e4710`. The release reports verify build 35, production configuration, release signatures, registered phone/Watch provisioning, the microphone purpose, statically linked ExpoAudio implementation, all new dictation/coach markers, and retained Health/effort markers.
- Installer metadata and signed URL: `.release/2026-09-16T08-31-56-623Z-6e1d7f59/distribution.json`. Links expire **September 23, 2026, 08:32:02 UTC**. The installer, manifest and complete hosted IPA returned HTTP 200; downloaded size is 26,023,654 bytes and SHA-256 matches the local artifact. Mobile-width installer checks and screenshot inspection passed in light and dark, with the native Install scheme and no horizontal overflow.
- Phone and Watch are both build 35; both profiles expire September 10, 2027. Installing from Safari replaces the prior build and keeps the app's data. Physical installation and real-device microphone capture remain for the user to confirm.
- Frontend/backend TypeScript and the focused backend STT configuration tests passed. The final onboarding browser suite passed all eight cases, including timed automatic continuation. Full native DARK/LIGHT onboarding flows passed, and a native dictation flow verified a non-empty recorded M4A upload plus append-not-replace behavior. Native compilation included ExpoAudio 57.0.5 and the release IPA contains its implementation.
- Build 34 was stopped before export so `expo-asset` could be made an explicit dependency; it was never published. Build 35 was compiled locally on Xcode 26.6. No Expo cloud quota, OTA publication or App Store submission was used. Logs: `/private/tmp/tracking-dictation-release-build.log`, `/private/tmp/tracking-dictation-release-publish.log` and `/private/tmp/tracking-dictation-release-hosted.log`; the publication log contains the private signed URL.

Exact release commands from this frontend directory:

```sh
pnpm exec tsc --noEmit
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node node_modules/@playwright/test/cli.js test e2e/onboarding-flow.spec.ts
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-16T08-26-01-601Z-a820a0cf/tracking.so.ipa 35
python3 .release/check-follow-through-ipa.py .release/2026-09-16T08-26-01-601Z-a820a0cf/tracking.so.ipa 35
python3 .release/check-weekly-profile-ipa.py .release/2026-09-16T08-26-01-601Z-a820a0cf/tracking.so.ipa 35
python3 .release/check-assistance-ipa.py .release/2026-09-16T08-26-01-601Z-a820a0cf/tracking.so.ipa 35
python3 .release/check-interview-ipa.py .release/2026-09-16T08-26-01-601Z-a820a0cf/tracking.so.ipa 35
python3 .release/check-health-effort-ipa.py .release/2026-09-16T08-26-01-601Z-a820a0cf/tracking.so.ipa 35
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-16T08-26-01-601Z-a820a0cf/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-16T08-31-56-623Z-6e1d7f59/distribution.json
```

## Previous release — build 33, September 16, 2026

- **Local production build 33 is complete, verified and hosted**, version 1.0.0. Apple Health workout reconciliation now prefers the user's Apple effort rating, falls back to Apple's estimated effort and maps the 1–10 value into the existing five difficulty choices. It fills only an unanswered difficulty; a value already selected in tracking.so is preserved. Average/maximum workout heart rate is retained as private workout metadata, while the review UI shows one quiet summary such as **Watch estimate · Moderate · 151 bpm avg**. Heart rate alone does not invent a difficulty. Manual integer logging and build 32's precise connected measurement display remain unchanged.
- IPA: `.release/2026-09-16T08-16-31-819Z-329e1522/tracking.so.ipa`. SHA-256: `78d1a4afe150a9aa9967ca58bea3fccb283ca59d4a0ef8b6f1d5439c783aa59a`. The release report verifies build 33, production configuration, release signatures and registered phone/Watch provisioning. The dedicated Health report verifies the bundled effort UI, `HKWorkoutEffortRelationshipQuery`, Apple user/estimated effort identifiers, heart-rate import and the updated Health purpose string in the actual IPA.
- Installer metadata and signed URL: `.release/2026-09-16T08-24-27-326Z-c3007e1e/distribution.json`. Links expire **September 23, 2026, 08:24:37 UTC**. The installer, manifest and complete hosted IPA returned HTTP 200; downloaded size is 26,023,671 bytes and SHA-256 matches the local artifact. Mobile-width installer checks passed in light and dark, with the native Install scheme and no horizontal overflow.
- Phone and Watch are both build 33; both profiles expire September 10, 2027. Installing from Safari replaces build 32 and keeps the app's data. Physical installation and a real workout with Apple effort/heart-rate availability remain for the user to confirm.
- Backend and frontend TypeScript passed. Seventeen backend schema/effort/persistence tests and nine frontend effort/date tests passed. The focused DARK workout review passed in Playwright; the LIGHT flow completed and its screenshot was inspected, though Playwright later hit a trace-file cleanup error. Native simulator compilation passed against the iOS 26.5 SDK. The production backend effort overlay is deployed and healthy; no database migration was needed.
- Compiled locally on Xcode 26.6. No Expo cloud quota, OTA publication or App Store submission was used. Logs: `/private/tmp/tracking-health-effort-build33.log`, `/private/tmp/tracking-health-effort-publish33.log` and `/private/tmp/tracking-health-effort-hosted33.log`; the publication log contains the private signed URL.

Exact release commands from this frontend directory:

```sh
pnpm exec tsc --noEmit
node --import tsx --test tests/workout-effort.test.ts tests/workout-review-date.test.ts
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-16T08-16-31-819Z-329e1522/tracking.so.ipa 33
python3 .release/check-follow-through-ipa.py .release/2026-09-16T08-16-31-819Z-329e1522/tracking.so.ipa 33
python3 .release/check-weekly-profile-ipa.py .release/2026-09-16T08-16-31-819Z-329e1522/tracking.so.ipa 33
python3 .release/check-assistance-ipa.py .release/2026-09-16T08-16-31-819Z-329e1522/tracking.so.ipa 33
python3 .release/check-interview-ipa.py .release/2026-09-16T08-16-31-819Z-329e1522/tracking.so.ipa 33
python3 .release/check-health-effort-ipa.py .release/2026-09-16T08-16-31-819Z-329e1522/tracking.so.ipa 33
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-16T08-16-31-819Z-329e1522/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-16T08-24-27-326Z-c3007e1e/distribution.json
```

## Previous release — build 30, September 15, 2026

- **Local production build 30 is complete, verified and hosted**, version 1.0.0. It adds the simplified workout-matching drawer: one dominant commit action, compact workout summary, editable match/amount rows, focused checkmarked choice views, activity-specific icons, quiet Skip, and a keyboard-safe create-activity path. Build 29's coach onboarding, settings/activity-editor parity, Apple Health V0 and Watch companion are retained.
- IPA: `.release/2026-09-15T18-36-22-665Z-183f28fd/tracking.so.ipa`. SHA-256: `8a0792c78545e1733d90540b18f8da892c2254d5431b4d33456327eb2e471a90`. The reports beside it verify release signing, production configuration, registered iPhone/Watch provisioning and all retained feature markers; explicit bundle markers verify **Link workout**, **Change workout match**, **Which amount?**, **Create and log workout**, and the final count-once copy.
- Installer metadata and signed URL: `.release/2026-09-15T18-41-09-779Z-54b53667/distribution.json`. Links expire **September 22, 2026, 18:41:15 UTC**. The installer, manifest and complete hosted IPA returned HTTP 200; downloaded size is 25,893,623 bytes and SHA-256 matches the local artifact. Mobile-width installer checks passed in light and dark, with the native Install scheme and no horizontal overflow.
- Phone and Watch are both build 30, bundle IDs `so.tracking.app` and `so.tracking.app.watchkitapp`; both provisioning profiles expire September 10, 2027. Physical installation of build 30 remains for the user to confirm.
- Before compilation, TypeScript, eight browser Health cases, and native DARK/LIGHT flows passed. They cover create/choose/skip, ambiguous matches, failed-save retry, measurement changes staying unwritten until the final action, create-input keyboard handling, Health authorization/sync and sleep-score regression. The before/after hierarchy and screenshots were independently reviewed before the concise interface rules were retained in AGENTS.md.
- Compiled locally on Xcode 26.6. No Expo cloud quota, OTA publication or App Store submission. Logs: `/private/tmp/tracking-workout-build30.log`, `tracking-workout-build30-publish.log`, and `tracking-workout-build30-hosted.log`. The publish log contains a signed URL and must remain private.

Exact release commands from this frontend directory:

```sh
pnpm exec tsc --noEmit
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-15T18-36-22-665Z-183f28fd/tracking.so.ipa 30
python3 .release/check-follow-through-ipa.py .release/2026-09-15T18-36-22-665Z-183f28fd/tracking.so.ipa 30
python3 .release/check-weekly-profile-ipa.py .release/2026-09-15T18-36-22-665Z-183f28fd/tracking.so.ipa 30
python3 .release/check-assistance-ipa.py .release/2026-09-15T18-36-22-665Z-183f28fd/tracking.so.ipa 30
python3 .release/check-interview-ipa.py .release/2026-09-15T18-36-22-665Z-183f28fd/tracking.so.ipa 30
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-15T18-36-22-665Z-183f28fd/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-15T18-41-09-779Z-54b53667/distribution.json
```

## Previous release — build 29, September 15, 2026

- **Local production build 29 is complete, verified and hosted**, version 1.0.0. Includes the coach-style AI onboarding, five-section progress, extraction/confirmation and tailored clarifications, preview sharing the real component/endpoint, Home reveals, final keyboard fixes, settings subdrawer parity, activity editor parity and Apple Health V0. Watch companion and previous features are retained.
- Preview intercepts account writes and payment. Real onboarding persists progress and resumes a pending upgrade; verified backend entitlement immediately completes/opens the plan. **Apple StoreKit purchase/restore is still unfinished; the current checkout is web-based.** No real subscription was purchased in validation.
- IPA: `.release/2026-09-15T16-33-41-465Z-e6348c67/tracking.so.ipa`. Reports beside it: `verified.json`, `parity-markers.json`, `follow-through-markers.json`, `weekly-profile-markers.json`, `assistance-markers.json`, `interview-health-editor-markers.json`. SHA-256: `0b0318a60a8cf940cc4366312966912cd7f5fdfe769e1088c05ee02447c42caf`.
- Installer metadata and signed URL: `.release/2026-09-15T16-40-08-907Z-b8890ba2/distribution.json`. Links expire **September 22, 2026, 16:40:16 UTC**. Republish this exact verified IPA to renew without compiling. Never commit signed URLs.
- Actual IPA passed production API/live Clerk, fixture-disabled configuration, bundled JS (9,629,386 bytes), strict release signatures, registered iPhone and Watch provisioning, matching version/build and native Health/Watch modules. Both profiles expire September 10, 2027. Physical installation of this new build remains for the user to confirm; the user reported the previous Watch companion working.
- Hosted installer, manifest and complete IPA returned HTTP 200. Downloaded IPA is 25,889,886 bytes and SHA-256 matches the local artifact. Mobile-width installer checks passed in light/dark modes, including native Install scheme and no horizontal overflow. Evidence: `browser-check.json`, `installer-light.png`, `installer-dark.png` beside distribution metadata.
- Frontend/backend TypeScript passed. Eight main browser cases plus the rejected-refinement persistence regression passed. Full native DARK/LIGHT onboarding/settings flows and final targeted keyboard checks passed; screenshots were inspected. Backend: 39 unit cases, five isolated Health persistence cases and six actual-model synthetic checks passed. See [onboarding validation](../../docs/native-onboarding-interview.md) and [activity editor validation](../../docs/native-activity-editor.md) for commands and limits.
- Backend image `local/tracking-so-backend:interview-health-20260915` is live and healthy: 19 source hashes match, health returns 200 and authenticated interview/Health/activity routes return 401 without credentials. Deployment and rollback are in [the backend runbook](../../hetzner/MIGRATION.md). No migration or production test-data writes.
- Builds 27 and 28 were compiled but never published: 27 lacks settings/interview changes; 28 lacks final keyboard/refinement corrections. Build 29 supersedes hosted build 26. Compiled locally on Xcode 26.6; no Expo cloud quota, OTA or App Store submission.
- Logs: `/private/tmp/tracking-onboarding-production-final-build.log`, `/private/tmp/tracking-onboarding-production-publish.log`, `/private/tmp/tracking-onboarding-hosted.log`. Publication log contains a signed URL and must remain private. Source remains uncommitted and must be retained.

Exact commands from this frontend directory:

```sh
pnpm exec tsc --noEmit
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-15T16-33-41-465Z-e6348c67/tracking.so.ipa 29
python3 .release/check-follow-through-ipa.py .release/2026-09-15T16-33-41-465Z-e6348c67/tracking.so.ipa 29
python3 .release/check-weekly-profile-ipa.py .release/2026-09-15T16-33-41-465Z-e6348c67/tracking.so.ipa 29
python3 .release/check-assistance-ipa.py .release/2026-09-15T16-33-41-465Z-e6348c67/tracking.so.ipa 29
python3 .release/check-interview-ipa.py .release/2026-09-15T16-33-41-465Z-e6348c67/tracking.so.ipa 29
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-15T16-33-41-465Z-e6348c67/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-15T16-40-08-907Z-b8890ba2/distribution.json
```

Build/publish commands create new timestamped paths. The paths above identify this completed release; read the actual output for future releases. The `.release` audit scripts are ignored local verification helpers.

## Previous release — build 26, September 15, 2026

### Production notification transport audit — September 15, 2026

- Expo uses `getDevicePushTokenAsync()` and the unchanged backend sends directly to APNs; never replace the stored token with an Expo push token. Build 26 has the production `aps-environment` entitlement, bundle `so.tracking.app` and Apple team `7P4CMS849D`.
- The Hetzner backend now mounts the existing Apple `.p8` as a read-only runtime secret and logs `APNs provider initialized (production)`. The key is excluded from Git/Docker images. A live send reached Apple but the most recently stored pre-Expo token was rejected as `BadDeviceToken`, proving credentials/transport are live while that device registration is stale.
- Source after build 26 automatically reconciles a previously enabled account with the current device's raw APNs token on launch/foreground, preserves an explicit local opt-out and unregisters the server token before logout. The backend now clears Apple rejection reasons `BadDeviceToken`, `DeviceTokenNotForTopic` and `Unregistered` rather than retrying stale tokens.
- **Build 26 does not contain automatic reconciliation.** To refresh it immediately, open Settings, toggle Push Notifications off and on, and accept permission if asked. Do not claim physical notification delivery until a subsequent test succeeds. A future IPA must include and verify the reconciliation source before describing this as automatic.
- Operational Telegram is independent of the Expo client. Production `@trackingso_bot` now sends routine product activity to the original private chat and high-priority 5xx, billing/upgrade, important bug/account and CI events to the dedicated **Important App Alerts** group. A live group message passed.

Repeatable source and production checks:

```sh
pnpm --filter frontend-expo typecheck
pnpm --filter frontend-expo test
pnpm --filter backend-node exec tsc --noEmit
pnpm --filter backend-node exec vitest run src/services/telegram/service.test.ts src/services/apns/model.test.ts
ssh -i ~/.ssh/hetzner_ed25519 root@89.167.84.67 \
  'docker exec tsw-backend pnpm check-telegram -- --require-dedicated-alerts'
```

The Telegram check prints masked destination identities only. Verify the actual release entitlement by extracting the new IPA and running `codesign -d --entitlements :-` against its phone `.app`; the normal release verifier remains authoritative for bundle, signing, production config and provisioning.

**Historical user follow-up (subsequently reported working):** after updating the iPhone, the Watch now prompts for Developer Mode when launching the app. The previous transfer failure appears cleared; launch and authentication remain unconfirmed. For this internal test build, enable Developer Mode directly on the Watch under Settings → Privacy & Security, restart and confirm. iOS 27 is not required by build 26.

**Historical physical Watch installation issue (subsequently reported working):** the user received “This app could not be installed at this time” on September 15. Static IPA/signature and hosted checks passed, but Watch installation is not confirmed. Captured iPhone logs show `ACXErrorDomain Code=8` / IdentityServices Code 20, “Socket open timed out”, during preparation of the transfer after approximately 64 seconds (14:44 and 14:45 local). iPhone runs iOS 26.5.2; Ultra 2 runs watchOS 26.6. This matches the Apple-acknowledged likely regression discussed at https://developer.apple.com/forums/thread/827053. One community report with the same mixed OS versions resolved it after updating both devices to 26.6; that remedy is not yet verified here. No packaging rebuild is justified by these transport errors. Evidence: `/private/tmp/tracking-watch-install-diagnosis/20260915-144906/install.txt`. Do not describe the companion as physically validated.

- **Local production build 26 is complete, verified and hosted**, version 1.0.0. Includes the compact Schedule / Reminders / Weekly review controls, separate icon-led native sheets and the restored Apple Watch companion. All prior parity, onboarding and weekly/profile corrections are retained. No backend change is required for these controls.
- IPA: `.release/2026-09-15T13-30-14-866Z-4cbe83cf/tracking.so.ipa`. Reports beside it: `verified.json`, `parity-markers.json`, `follow-through-markers.json`, `weekly-profile-markers.json`, `assistance-markers.json`, `watch-audit.json`. SHA-256: `c00efd9fc5c2aaa4a92526d8daf7309c34f809df751fe5c8af51e78dc201f1c8`.
- Installer metadata and signed URL: `.release/2026-09-15T13-35-02-155Z-93039d53/distribution.json`. Links expire **September 22, 2026, 13:35:08 UTC**. Republish this exact IPA to renew without compiling; do not commit signed URLs.
- Actual IPA passed production API/live Clerk, fixture-disabled configuration, bundled JS (9,554,241 bytes), strict release signatures, both device profiles and entitlements. Embedded Watch has matching version/build, physical watchOS binary, compiled AppIcon and registered Watch provisioning. Both profiles expire September 10, 2027.
- Hosted installer, manifest and complete IPA returned HTTP 200; downloaded IPA is 25,818,282 bytes and its SHA-256 matches. Mobile-width installer checks and visual inspection passed in light/dark modes, including Safari Install scheme and Watch instructions. Evidence: `browser-check.json`, `installer-light.png`, `installer-dark.png` beside distribution metadata. Physical installation and paired-device synchronization remain for the user to confirm.
- Assistance TypeScript, four browser scenarios and DARK/LIGHT native flows passed. Full DARK flow also passed with the actual compiled Watch module. See [assistance validation](../../docs/native-plan-assistance.md). Fresh combined native compilation and Watch packaging checks passed before release.
- Builds 24 and 25 were intentionally interrupted before export for Watch version/icon corrections. Neither was published. Build 26 supersedes hosted build 23.
- Logs: `/private/tmp/tracking-assistance-watch-release-build.log`, `tracking-assistance-watch-release-publish.log`, `tracking-assistance-watch-release-hosted.log`. Compiled locally on Xcode 26.6. No Expo cloud quota, OTA or store submission. Source remains uncommitted and must be retained.

Exact release commands from this frontend directory:

```sh
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-15T13-30-14-866Z-4cbe83cf/tracking.so.ipa 26
python3 .release/check-follow-through-ipa.py .release/2026-09-15T13-30-14-866Z-4cbe83cf/tracking.so.ipa 26
python3 .release/check-weekly-profile-ipa.py .release/2026-09-15T13-30-14-866Z-4cbe83cf/tracking.so.ipa 26
python3 .release/check-assistance-ipa.py .release/2026-09-15T13-30-14-866Z-4cbe83cf/tracking.so.ipa 26
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-15T13-30-14-866Z-4cbe83cf/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-15T13-35-02-155Z-93039d53/distribution.json
```

## Previous release — build 23, September 15, 2026

- **Local production build 23 is complete, verified and hosted**, version 1.0.0. Includes default first-plan selection, pill progress with plus overflow, ordinary logging for flexible weekly targets, compact This week, simpler scheduled-session controls and profile glimmer/tighter grid/fire markers. Flexible onboarding skips session-only questions. All build-22 and earlier parity features are retained.
- IPA: `.release/2026-09-15T10-59-35-202Z-b0333009/tracking.so.ipa`. Verification reports: `verified.json`, `parity-markers.json`, `follow-through-markers.json`, `weekly-profile-markers.json` beside it. SHA-256: `1b957f00239c3c8b3678b990ff2973027e011122a64674efe9996aeca6778c0c`.
- Installer metadata and signed URL: `.release/2026-09-15T11-04-16-834Z-e342347b/distribution.json`. Links expire **September 22, 2026, 11:04:25 UTC**. Republish this exact IPA to renew without recompiling.
- Actual IPA passed production API/live Clerk, fixture disabled, bundled JS (9,540,029 bytes), strict release signing, registered iPhone provisioning and entitlements. Calendar/Clipboard native implementations and all retained/new feature markers passed. Profile expires September 10, 2027.
- Hosted installer, manifest and complete IPA returned HTTP 200. Download is 24,632,690 bytes and SHA-256 matches local. Light/dark Safari installer checks passed and screenshots were inspected. Evidence: `browser-check.json`, `installer-light.png`, `installer-dark.png` beside installer metadata. Physical installation remains for the user to confirm.
- Backend corrections are deployed and healthy as `local/tracking-so-backend:weekly-profile-20260915`; no migration required. All five deployed source hashes match local. Backend TypeScript plus 21 follow-through/Wrapped/search tests passed. Prior dark/light native flexible/profile and scheduled timer/calendar tests, browser cases and PostgreSQL checks are recorded in [the correction notes](../../docs/native-weekly-profile-polish.md), with deployment and rollback commands.
- Logs: `/private/tmp/tracking-weekly-profile-build.log`, `tracking-weekly-profile-publish.log`, `tracking-weekly-profile-hosted.log`. Compiled locally using Xcode 26.6/iOS 26.5. No Expo cloud quota, OTA or App Store submission. Source remains uncommitted and must be retained in future source deployments.

Exact commands from this directory (use actual next paths/build number for subsequent releases):

```sh
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-15T10-59-35-202Z-b0333009/tracking.so.ipa 23
python3 .release/check-follow-through-ipa.py .release/2026-09-15T10-59-35-202Z-b0333009/tracking.so.ipa 23
python3 .release/check-weekly-profile-ipa.py .release/2026-09-15T10-59-35-202Z-b0333009/tracking.so.ipa 23
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-15T10-59-35-202Z-b0333009/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-15T11-04-16-834Z-e342347b/distribution.json
```

## Previous release — build 22, September 15, 2026

- **Local production build 22 is complete, verified and hosted**, version 1.0.0. Includes revised single-input onboarding, saved coaching answers, late free/trial choice, safe onboarding preview, faithful Settings drawer, compact Home checks/Up next, Plans This week, session timers/logging/resources/move/skip, opt-in reminders and quiet coach reach-outs, calendar connection, optional circles and corrected Lifestyle/circular streak overflow. Existing Add, chat and previous parity fixes remain.
- IPA: `.release/2026-09-15T10-02-06-017Z-72738bf4/tracking.so.ipa`. Reports: `verified.json`, `parity-markers.json`, `follow-through-markers.json` beside it. SHA-256: `a7134990d4ed84ac21c81e3a1f1b3b9a58be307534a96daa027faab06b057272`.
- Installer metadata and signed URL: `.release/2026-09-15T10-06-25-897Z-5e28c425/distribution.json`. Links expire **September 22, 2026, 10:06:31 UTC**. Republish that exact IPA to renew without compiling.
- Actual IPA passed production API/live Clerk, fixture disabled, bundled JS (9,533,842 bytes), strict release signing, registered iPhone provisioning and entitlements. New/retained feature markers, compiled ExpoCalendar/ExpoClipboard and calendar permission purpose passed. Profile expires September 10, 2027.
- Hosted installer, manifest and complete IPA returned HTTP 200. Download is 24,628,642 bytes and its SHA-256 matches local. Both installer themes passed mobile width and Safari Install-button checks; screenshots inspected. Evidence: `browser-check.json`, `installer-light.png`, `installer-dark.png` beside distribution metadata. Physical installation remains for the user to confirm.
- Backend deployed with two additive migrations; production health verified. Detailed scope, limitations, deployment and rollback: [native follow-through runbook](../../docs/native-follow-through.md). Source remains uncommitted and must be retained in the next normal source deployment.
- Backend/native TypeScript, 17 backend tests, 9 native model tests, isolated real PostgreSQL concurrency/ownership tests, 33 distinct browser scenarios across final runs, native onboarding/session flows in DARK and LIGHT, and actual iOS Calendar persistence passed. Final native calendar run: `test-results-native-ios/2026-09-15_110432/sessions-ios/`; future session persisted exactly once and skipped session absent. Gateway smoke checks used three user-relevant scenarios, six actual calls; no multi-model benchmark claimed.
- Build log `/private/tmp/tracking-followthrough-production-build-final.log`; publication log `/private/tmp/tracking-followthrough-production-publish.log`; hosted checks `/private/tmp/tracking-followthrough-hosted-verification.log`. Xcode 26.6/iOS 26.5, local Mac compile. No Expo cloud build quota, OTA or App Store submission.
- Build 21 was intentionally interrupted before a final artifact for the Back-button correction. It was not published and must not be offered as this release.

On the phone, open Profile → Settings → **Preview onboarding**. It starts a fresh labelled flow using the real question generator and offer, without saving answers, creating plans or starting billing. Actual signup/checkout testing needs a separate account; existing accounts are never reset. Preview is visible and not an admin/entitlement bypass. Store review and new public-circle moderation requirements remain separate from this ad hoc test build.

Exact release commands from this directory:

```sh
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-15T10-02-06-017Z-72738bf4/tracking.so.ipa 22
python3 .release/check-follow-through-ipa.py .release/2026-09-15T10-02-06-017Z-72738bf4/tracking.so.ipa 22
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-15T10-02-06-017Z-72738bf4/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-15T10-06-25-897Z-5e28c425/distribution.json
```

The build command auto-increments; for subsequent releases use its actual new artifact/build number. The explicit paths above reproduce verification/hosting of build 22 only. Keep all signed links in ignored `.release/` metadata.

## Previous release — build 20, September 14, 2026

- **Local production build 20 is complete, verified and hosted**, version 1.0.0. Conversation now has a centered down-arrow above the composer when scrolled away from recent messages. It jumps to the latest message, hides near the bottom and respects Reduce Motion. All build-19 drawer fixes and earlier annual Wrapped/search/photo/glass changes are retained.
- IPA: `.release/2026-09-14T19-21-33-834Z-1b0ca03a/tracking.so.ipa`; `verified.json` and `parity-markers.json` are beside it. SHA-256: `b28bd2acc08a6b880084d45ee8a14e78207d25f254e06abe3c8282c9748a99af`.
- Installer metadata and signed URL: `.release/2026-09-14T19-26-18-016Z-fe2ee70a/distribution.json`. Links expire **September 21, 2026, 19:26:23 UTC**. Republish this exact verified IPA to renew them without recompiling.
- The actual IPA passed production API/live Clerk, fixture-disabled, bundled JavaScript (9,320,365 bytes), strict release signature, registered iPhone provisioning and entitlement checks. The `Scroll to latest message` marker and all retained parity markers passed. The profile expires September 10, 2027.
- Installer, manifest and full IPA returned HTTP 200. The hosted IPA is 24,408,305 bytes and its SHA-256 matches the local artifact. Light/dark installers passed mobile-width and native Install-button checks and were visually inspected. Evidence is in `browser-check.json` and `installer-light.png` / `installer-dark.png` beside distribution metadata. Physical installation remains for the user to confirm.
- TypeScript passed (`/private/tmp/tracking-chat-arrow-types.log`). All five existing chat browser E2E cases passed again (`/private/tmp/tracking-chat-arrow-messages.log`), covering both themes, proposals/feedback/retry/direct messages, editing/settings/new conversation and image attachments. Manual mobile-browser checks with a 40-message fixture passed in dark/light (light with Reduce Motion): the arrow appears when scrolled up, is centered, returns within 100px of the bottom and hides, without page errors. Captures: `/private/tmp/tracking-chat-arrow-DARK.png` and `/private/tmp/tracking-chat-arrow-LIGHT.png`. No arrow-specific native simulator run is claimed; the unchanged build-19 native drawer checks remain recorded below.
- Build log `/private/tmp/tracking-chat-arrow-build.log`; private publication log `/private/tmp/tracking-chat-arrow-publish.log`. Compiled on the Mac using Xcode 26.6 and iOS 26.5 components. No cloud quota, OTA, store submission or backend deployment; backend/PWA source unchanged for this release.

Exact verification and release commands from this directory:

```sh
pnpm exec tsc --noEmit
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node node_modules/@playwright/test/cli.js test e2e/messages.spec.ts
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-14T19-21-33-834Z-1b0ca03a/tracking.so.ipa 20
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-14T19-21-33-834Z-1b0ca03a/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-14T19-26-18-016Z-fe2ee70a/distribution.json
```

## Previous release — build 19, September 14, 2026

- **Local production build 19 is complete, verified and hosted**, version 1.0.0. It restores the PWA post-log difficulty and metrics layouts, spring/fade entrances, pulsing check-in indicators, selected effort/reflection flow and compact Skip/Done actions. Note fields remain visible with the keyboard open and have a working keyboard Done bar. Build-17 annual Wrapped/search and prior photo/glass fixes are retained.
- IPA: `.release/2026-09-14T17-46-31-084Z-9ca81eca/tracking.so.ipa`; `verified.json` and `parity-markers.json` are beside it. SHA-256: `221fe07022c7801819cc0514d43114939c9b896fdfe19e1471499411bd6b454f`.
- Installer metadata and signed URL: `.release/2026-09-14T17-51-07-982Z-a2c82dd5/distribution.json`. Links expire **September 21, 2026, 17:51:15 UTC**. Republish this exact verified IPA to renew them without recompiling.
- The actual IPA passed production API/live Clerk, fixture-disabled, bundled JS, strict release signature, registered iPhone provisioning and entitlement checks. Feature markers include both follow-up drawers, reflection reasons and the final keyboard toolbar. The profile expires September 10, 2027.
- Installer, manifest and full IPA returned HTTP 200. The hosted IPA is 24,407,756 bytes and its SHA-256 matches the local artifact. Both installer themes passed mobile-width/Install-button checks and were visually inspected; evidence is in `browser-check.json` and `installer-light.png` / `installer-dark.png` beside distribution metadata. Physical installation remains for the user to confirm.
- TypeScript and nine browser E2E cases passed, covering save/retry, no duplicate metric entries, partial-close saving, Reduce Motion and logging regressions. Full native iOS DARK and LIGHT follow-up flows passed with exact persisted note/rating assertions. See Post-log follow-up drawer validation below and [the reference notes](../../docs/native-logging-follow-ups.md).
- Build log `/private/tmp/tracking-followups-build-final.log`; private publication log `/private/tmp/tracking-followups-publish.log`. Compiled on the Mac using Xcode 26.6 and iOS 26.5 components; no cloud quota, OTA or store submission. No backend deployment was needed for this change.
- Build 18 was an unpublished intermediate artifact without the final keyboard correction. Do not publish it as this release.

Exact release commands from this directory:

```sh
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-14T17-46-31-084Z-9ca81eca/tracking.so.ipa 19
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-14T17-46-31-084Z-9ca81eca/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-14T17-51-07-982Z-a2c82dd5/distribution.json
```

## Previous release — build 17, September 14, 2026

- **Local production build 17 is complete, verified and hosted**, version 1.0.0. It adds name/typo search with selectable results and persistent Back navigation, and corrects Wrapped to annual 2025 totals throughout. The previous glass/photo/reveal fixes are retained. Build 16's lifetime ranking is superseded.
- IPA: `.release/2026-09-14T16-35-01-071Z-0e75eb5d/tracking.so.ipa`. Reports: `verified.json` and `parity-markers.json` beside it. SHA-256: `e300506ff9b54f34cda018f77494b8a9e179e3069bd78908fa6f4e1216e845bc`.
- Installer metadata and signed URL: `.release/2026-09-14T16-40-10-724Z-a9b25cb0/distribution.json`. Hosted links expire **September 21, 2026, 16:40:18 UTC**. Republish this exact verified IPA to renew them without rebuilding.
- Production API/live Clerk, fixture-disabled configuration, bundled JavaScript and feature markers, strict release signature, registered iPhone provisioning and entitlements passed. The provisioning profile expires September 10, 2027.
- Installer and manifest returned HTTP 200; the entire hosted IPA (24,402,565 bytes) returned 200 and matches the local SHA-256. Both installer themes were inspected at iPhone width and passed Install-button/overflow checks. Evidence: `browser-check.json`, `installer-light.png` and `installer-dark.png` beside distribution metadata. Physical installation remains for the user to confirm.
- Backend annual aggregates and fuzzy accepted-connection search are deployed. Production read-only verification found @liocas has 345 eligible 2025 activities plus dated 25/100-point awards, totaling 470 points. Scope, UTC year boundaries, historical-data limits and deployment/rollback commands are in [the backend/search runbook](../../docs/wrapped-2025-search.md). The backend source remains uncommitted and must be included in the next normal source deployment.
- Both TypeScript checks, seven backend tests, four Wrapped model tests and eight browser E2E cases passed. Native iOS DARK and LIGHT search/keyboard/profile/back/empty results and annual Wrapped/share flows passed; see Annual Wrapped / people search validation below.
- Build log `/private/tmp/tracking-year-search-build.log`; private publication log `/private/tmp/tracking-year-search-publish.log`. Compiled locally using Xcode 26.6 and iOS 26.5 components; no cloud build quota, OTA or store submission.

Exact release commands from this directory:

```sh
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-14T16-35-01-071Z-0e75eb5d/tracking.so.ipa 17
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-14T16-35-01-071Z-0e75eb5d/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-14T16-40-10-724Z-a9b25cb0/distribution.json
```

## Previous release — build 16, September 14, 2026

- **Local production build 16 is complete, verified and hosted**, version 1.0.0. It fixes native glass reactions after reveals, restores the PWA photo-proof layout and upload flow, uses complete account totals for Wrapped rankings, and restores story/podium/ranking animations with Reduce Motion support. Rankings are explicitly all-time; no year-only point calculation is claimed. The backend and PWA were unchanged.
- IPA: `.release/2026-09-14T13-13-34-607Z-e35f7806/tracking.so.ipa`. Reports: `verified.json` and `parity-markers.json` beside it. SHA-256: `15ada7fd6dc1fa1f71e10619d1be36b37c55db949f91c6e3ffc2a871b3b7dbbc`.
- Installer metadata and signed URL: `.release/2026-09-14T13-19-32-109Z-f413bd83/distribution.json`. Hosted links expire **September 21, 2026, 13:19:39 UTC**. Republish this exact verified IPA to renew them without rebuilding.
- Production API/live Clerk, fixture-disabled configuration, release signature, registered iPhone provisioning, profile expiry, bundled JavaScript and entitlements passed verification. New photo/Wrapped and retained feature markers are present in the actual IPA.
- The installer, manifest and complete IPA returned HTTP 200. The full hosted IPA hash matches the local artifact. Both installer themes passed mobile-width/Install-button checks; evidence is in `browser-check.json` and `installer-light.png` / `installer-dark.png` beside distribution metadata. **Physical installation remains for the user to confirm.**
- Final validation: TypeScript, four Wrapped model tests, seven photo/Wrapped browser cases, nine logger/reaction regression cases, plus native logging, glass/viewers and Wrapped flows in DARK and LIGHT. See the verification section below for exact commands, limits and evidence.
- Build log: `/private/tmp/tracking-photo-glass-wrapped-build.log`. Private publication log: `/private/tmp/tracking-photo-glass-wrapped-publish.log`. Compiled on the Mac using Xcode 26.6 and iOS 26.5 components; no Expo cloud quota, OTA or store submission used.

Exact release verification/publication commands, from this directory:

```sh
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-parity-ipa.py .release/2026-09-14T13-13-34-607Z-e35f7806/tracking.so.ipa 16
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-14T13-13-34-607Z-e35f7806/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-14T13-19-32-109Z-f413bd83/distribution.json
```

## Previous release — build 15

- **Local build 15 is complete and hosted.** Version 1.0.0, compiled locally on Xcode 26.6 (17F113) with iOS 26.5 components. It restores the original logging drawer's centered title/emoji, inline calendar, compact time editor, quantity presets and content-sized sheet; fixes keyboard sizing; and retains selected friends across Back/Next. Build-14 reveals/Plans/Metrics polish and earlier features are retained. No Expo cloud quota was consumed.
- IPA: `.release/2026-09-14T12-26-32-329Z-998f7de6/tracking.so.ipa`; verification report beside it in `verified.json`, bundled feature checks in `logger-markers.json`.
- Installation metadata, signed URL, manifest, browser check and light/dark screenshots: `.release/2026-09-14T12-32-16-720Z-6987ef86/`. Read `distribution.json` for the actual URL; never commit signed links.
- Hosted links expire September 21, 2026 at approximately 12:32 UTC. Use `build:iphone:publish` with this same verified IPA to renew links without rebuilding.
- The actual IPA passed production API/live Clerk, fixture-disabled, release signature, bundled JavaScript, registered iPhone, profile expiry and HealthKit/AppGroup checks. Logger/calendar/keypad markers are present, alongside retained Plans/Metrics/Home/Wrapped markers.
- All three signed downloads returned success. The full hosted IPA SHA-256 matches the local verified artifact (`e12823557320a6dfa9a5dd63cbba274c4d1168df7392d0b54b3c56b97437a860`). The installer was inspected at iPhone width in both themes, with the matching build-15 manifest and native install scheme. **Physical installation of build 15 remains for the user to confirm.**
- TypeScript and three browser E2E cases passed, including presets, date/time retention, friend retention, API payload and the timeline/profile logging regression. Full native iOS 26.5 DARK and LIGHT logging flows passed. A final light status-bar/dismissal check passed; screenshots were inspected. See Activity logger validation below for exact commands and evidence paths.
- Build log `/private/tmp/tracking-logger-production-build.log`; publication log `/private/tmp/tracking-logger-publish.log` contains a signed URL and must remain private. Expo Doctor's existing SDK patch-alignment recommendation is nonfatal; tested dependencies were retained.
- AWS account `854257060653` / IAM user `alex` and its ownership of the existing installer bucket were confirmed with read-only STS/ListBuckets checks after automatic approval review requested ownership evidence. All four public-access block flags remain enabled. The same upload was then approved; no policy changes were made.
- Build 14 is the previous hosted release. Build 13 added Wrapped/streak/Home; 12 added reactions; 11 was the first successful local release. Do not present these older artifacts as containing the logger fix.
- One-time Xcode setup required `xcodebuild -downloadPlatform iOS` and restarting stale `ibtoold` services after upgrading. The wrapper compiles an Expo asset catalog before requesting an EAS build to catch missing/stale iOS runtime setup early.
- AWS CLI profile `default` works with the private build bucket. The old backend `.env` key is invalid; `codex-admin` needs reauthentication. Production media permissions were not changed.
- EAS free iOS cloud quota was reported exhausted until October 1; no paid plan was purchased or cloud build used for this release.
- The global preference is installed in `~/.codex/AGENTS.md`, and both tracking.so and verycheapaudiobooks have BUILDING.md/AGENTS.md guidance. The other app's release command/verification still needs adaptation when a build is requested there; no verycheapaudiobooks binary was produced by this task.
- EAS Update is **not configured**. This workflow installs full native builds; no OTA/store submission was performed.


## References

- [Expo local EAS builds](https://docs.expo.dev/build-reference/local-builds/)
- [Apple's over-the-air installation export](https://help.apple.com/xcode/mac/current/en.lproj/dev23ea8b877.html)
- [Expo internal/ad hoc distribution](https://docs.expo.dev/build/internal-distribution/)

## Other apps

The global preference is installed in `~/.codex/AGENTS.md`, and both repositories now have BUILDING.md guidance. Each app keeps its own identity and executable configuration. See the prepared [global rule](../../docs/local-ios-global-rule.md) and [verycheapaudiobooks handoff](../../docs/verycheapaudiobooks-building.md). Do not copy tracking.so's hardcoded verifier, Clerk key, HealthKit entitlements, bucket or bundle identity into another app.

## Wrapped / badge / Home validation

Run the isolated browser fixtures with `pnpm exec playwright test e2e/wrapped.spec.ts`; model checks are `node --import tsx --test tests/wrapped.test.ts`. The native flow is `node e2e/native/run.cjs --ios --wrapped`, using `JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home`, `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`, `MAESTRO_BIN=/private/tmp/tracking-expo-maestro/maestro/bin/maestro` , `E2E_IOS_DEVICE=47C54325-6609-4987-AA27-ACBFA499A1D5` (iOS 26.5) and `E2E_IOS_APP=/private/tmp/tracking-wrapped-simulator/Build/Products/Debug-iphonesimulator/trackingso.app` on this Mac.

After adding native dependencies, regenerate the fixture simulator binary before running the native flow:

```sh
EXPO_PUBLIC_E2E=true EXPO_PUBLIC_BACKEND_URL=http://127.0.0.1:4319 pnpm exec expo prebuild --platform ios --no-install
(cd ios && pod install)
EXPO_PUBLIC_E2E=true EXPO_PUBLIC_BACKEND_URL=http://127.0.0.1:4319 DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild -quiet -workspace ios/trackingso.xcworkspace -scheme trackingso -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath /private/tmp/tracking-wrapped-simulator CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM=7P4CMS849D build
```

Keep simulator signing enabled: an unsigned app lacked simulated Keychain entitlements and caused expo-notifications to fail. This binary is fixture-only; it is never distributed. The release wrapper separately generates a clean native project with production settings. Do not run simultaneous Metro exports and fixture servers against the same project.

Run the wrapped native flow twice with `E2E_THEME=DARK` and `E2E_THEME=LIGHT`; the runner seeds the chosen theme before launching, so cached Home queries cannot miss the fixture data. The iOS 26.5 simulator above is the validated runtime and includes working emoji fonts. Retain the YAML screenshot-settling waits: taps immediately after capture were unreliable in Maestro, while direct taps and settled single-tap runs passed.

## Plans / Metrics polish validation

Browser: `pnpm exec playwright test e2e/polish.spec.ts`. Models: `node --import tsx --test tests/metric-correlations.test.ts`. TypeScript: `pnpm exec tsc --noEmit`.

Native: use the same fixture simulator app and environment documented above, with `node e2e/native/run.cjs --ios --polish` and separate `E2E_THEME=DARK` / `E2E_THEME=LIGHT` runs. The runner seeds `/__polish` before the app starts caching data and verifies notes remain unchanged after cancellation. This change adds no native dependencies, so the already signed fixture simulator app can load the new JS through the local test Metro server. Do not use it as an iPhone release.

The native tab bar minimizes after scrolling. In the test flow, tap the currently selected tab to expand it before choosing another tab. Notes preview may put Cancel below the fold; scroll it into view. Keep screenshot-settling waits and the explicit native tap settling values. Final evidence: `test-results-native-ios/2026-09-14_100537/polish-ios/` and `test-results-native-ios/2026-09-14_100713/polish-ios/`.

## Activity logger validation

The logger follows Vite's `ActivityLoggerPopover` calendar/quantity layout and keeps the native upload/shared/difficulty/metrics flow. It has a content-sized bottom drawer, safe close control, keyboard resizing, number-pad Done accessory and native time wheels. Light-mode status-bar contrast is restored correctly after dismissal.

```sh
node node_modules/typescript/bin/tsc --noEmit
node node_modules/@playwright/test/cli.js test e2e/logger.spec.ts e2e/parity.spec.ts -g 'logging drawer|logs activity'
JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home \
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
E2E_THEME=DARK \
E2E_IOS_DEVICE=47C54325-6609-4987-AA27-ACBFA499A1D5 \
MAESTRO_BIN=/private/tmp/tracking-expo-maestro/maestro/bin/maestro \
E2E_IOS_APP=/private/tmp/tracking-wrapped-simulator/Build/Products/Debug-iphonesimulator/trackingso.app \
node e2e/native/run.cjs --ios --logger
```

Repeat the native command with `E2E_THEME=LIGHT`; `--logger-appearance` checks the light status bar and its restoration on close. Native full flows passed September 14 in DARK (`test-results-native-ios/2026-09-14_132334/logger-ios`) and LIGHT (`2026-09-14_132444/logger-ios`). The final light appearance check passed in `2026-09-14_132617/logger-appearance-ios`. Screenshots were inspected. Tests use fixture services, never production user-data writes. The friend-search fixture matches the backend's `userId` response field.


Build-15 commands (from `apps/frontend-expo`):

```sh
NODE_OPTIONS='--dns-result-order=ipv4first --network-family-autoselection-attempt-timeout=3000' node --import tsx scripts/iphone/cli.ts build
python3 .release/check-logger-ipa.py .release/2026-09-14T12-26-32-329Z-998f7de6/tracking.so.ipa
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish .release/2026-09-14T12-26-32-329Z-998f7de6/tracking.so.ipa
node .release/verify-hosted.cjs .release/2026-09-14T12-32-16-720Z-6987ef86/distribution.json
```

The last two `.release` helpers are local verification utilities. The hosted check verifies both installer themes, the actual manifest identity and the complete hosted IPA checksum without printing signed URLs. Use the new artifact/output paths for subsequent releases.

## Photo proof / reaction glass / Wrapped verification

The photo step follows Vite's `ActivityPhotoUploader` and `MultiPhotoUploader`: proof heading, upload tile, ten-photo limit, removable previews, caption, seven-day visibility notice and one upload/skip-photo action. Native source selection uses the iOS photo/camera action sheet. Additional native logging options remain under More options. Failed uploads preserve the caption and photos.

UIKit glass should mount only after an ancestor reveal's opacity animation finishes. `RevealSettledContext` gates the reaction `GlassView`; otherwise iOS may permanently render only the outline after an initially transparent mount. Verify emoji, neutral frost, selected accent and reaction viewers on **iOS 26.5**, in both themes.

Build 16 used complete lifetime `accountStats` to avoid the 40-entry profile preview. **That scoring is superseded by build 17:** Wrapped must request `/users/wrapped?year=2025` and use annual values, with no preview or lifetime fallback. See Annual Wrapped / people search validation below. Story transitions, spring podiums and staggered ranking rows still respect Reduce Motion; sharing waits for reveals to finish.

```sh
node node_modules/typescript/bin/tsc --noEmit
node --import tsx --test tests/wrapped.test.ts
node node_modules/@playwright/test/cli.js test e2e/photo-proof.spec.ts e2e/wrapped.spec.ts
node node_modules/@playwright/test/cli.js test e2e/logger.spec.ts e2e/parity.spec.ts e2e/reaction-people.spec.ts -g 'logging drawer|logs activity|reaction viewers'
```

Using the native simulator environment documented above, run `node e2e/native/run.cjs --ios --logger`, `--reaction-glass` and `--wrapped`, each with `E2E_THEME=DARK` and `LIGHT`. Photo tests verify ten selections, removal, multipart image bytes and recovery after an upload failure. Native logger checks the photo-source menu, caption keyboard, cancellation and completion. Browser upload tests use fixture images; simulator checks never write activities to production. Keep a settling wait after every Maestro screenshot before tapping a story control.

Before hosting a subsequent build, run the local marker utility with the **actual** new build number:

```sh
python3 .release/check-parity-ipa.py /absolute/path/to/new/tracking.so.ipa ACTUAL_BUILD_NUMBER
AWS_PROFILE=default node --import tsx scripts/iphone/cli.ts publish /absolute/path/to/new/tracking.so.ipa
node .release/verify-hosted.cjs /absolute/path/to/new/distribution.json
```

The ignored local utility verifies new photo, Wrapped and retained feature markers against the verified IPA hash and Info.plist build number. The host utility downloads the entire IPA and checks its hash, manifest and both installer themes. These utilities must not print credentials or commit signed URLs.

September 14 validation evidence for the photo/glass/Wrapped fixes:

- TypeScript and all four Wrapped model tests passed. The complete-totals regression covers a 40-entry preview, authoritative points, complete activity-count fallback and explicit zero points.
- Final browser photo/Wrapped suite: 7 passed (`/private/tmp/tracking-final-browser.log`). Earlier logger/reaction regression suite: 9 passed (`/private/tmp/tracking-proof-glass-browser.log`). Screenshots are in `test-results/`.
- Native photo/logging: DARK `test-results-native-ios/2026-09-14_140657/logger-ios/`, LIGHT `2026-09-14_140824/logger-ios/`.
- Native glass/viewers: DARK `2026-09-14_134855/reaction-glass-ios/`, LIGHT `2026-09-14_140924/reaction-glass-ios/`. The pre-fix native capture is `2026-09-14_134749/reaction-glass-ios/`.
- Final native Wrapped stories, full ranking totals, badge drawer, Home retap and native share sheet: DARK `2026-09-14_141255/wrapped-ios/`, LIGHT `2026-09-14_141502/wrapped-ios/`. Both passed. The first dark run exposed a missing Maestro settle after the newly added ranking screenshot; the corrected flow passed in both themes. This was not bypassed by removing the streak assertion.
- Native light/dark photo and glass captures, browser selected-photo previews, and final native ranking captures were inspected. No production activity writes were used for these tests; no exact production friend's new score is claimed from fixture evidence.


## Annual Wrapped / people search validation — build 17

From the repository root:

```sh
pnpm --filter backend-node exec tsc --noEmit
pnpm --filter backend-node exec vitest run src/services/wrapped/model.test.ts src/services/wrapped/service.test.ts src/services/people/rank.test.ts
pnpm --filter frontend-expo exec tsc --noEmit
```

From this frontend directory:

```sh
node --import tsx --test tests/wrapped.test.ts
node node_modules/@playwright/test/cli.js test e2e/wrapped.spec.ts e2e/people-search.spec.ts
JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home \
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
E2E_IOS_DEVICE=47C54325-6609-4987-AA27-ACBFA499A1D5 \
MAESTRO_BIN=/private/tmp/tracking-expo-maestro/maestro/bin/maestro \
E2E_IOS_APP=/private/tmp/tracking-wrapped-simulator/Build/Products/Debug-iphonesimulator/trackingso.app \
E2E_THEME=DARK node e2e/native/run.cjs --ios --year-search
```

Repeat with `E2E_THEME=LIGHT`. Both passed: DARK `test-results-native-ios/2026-09-14_173053/year-search-ios/`, LIGHT `test-results-native-ios/2026-09-14_173356/year-search-ios/`. Search and annual ranking screenshots were inspected. Native logs are `/private/tmp/tracking-year-search-native-DARK.log` and `...-LIGHT.log`; browser log `/private/tmp/tracking-year-search-browser.log` (8 passed). Backend unit log `/private/tmp/tracking-year-search-unit.log` (7 passed). Four Wrapped model tests also passed.

Tests cover names/typos, profile Back with query retention, keyboard and empty results; browser cases additionally cover unavailable search and missing-profile Back. Annual fixtures intentionally differ from both the capped preview and lifetime totals. They check 470 annual points, annual streaks and awards, story navigation, reduced motion, error handling and native sharing. Fixtures never write production data. The production count was separately verified inside an explicit READ ONLY database transaction; see the backend runbook. No native dependencies changed, so the existing signed fixture simulator app was reused with current JS, while the distributed IPA was compiled separately with production configuration.

## Post-log follow-up drawer validation

The difficulty and metric follow-ups now match the PWA layout and motion. See [the implementation/reference notes](../../docs/native-logging-follow-ups.md) for the source components, measurements, animation timings and save behavior. No backend or PWA source was changed for these drawers.

```sh
node node_modules/typescript/bin/tsc --noEmit
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node node_modules/@playwright/test/cli.js test e2e/follow-ups.spec.ts e2e/logger.spec.ts e2e/parity.spec.ts -g 'post-log effort|Reduce Motion|logging drawer|logs activity|metric|partial check-in'
JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home \
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
E2E_IOS_DEVICE=47C54325-6609-4987-AA27-ACBFA499A1D5 \
MAESTRO_BIN=/private/tmp/tracking-expo-maestro/maestro/bin/maestro \
E2E_IOS_APP=/private/tmp/tracking-wrapped-simulator/Build/Products/Debug-iphonesimulator/trackingso.app \
E2E_THEME=DARK node e2e/native/run.cjs --ios --follow-ups
```

Repeat with `E2E_THEME=LIGHT`. Final TypeScript and all nine browser cases passed (`/private/tmp/tracking-followups-types.log`, `/private/tmp/tracking-followups-browser-final.log`). Native iOS DARK passed in `test-results-native-ios/2026-09-14_184511/follow-ups-ios/`; LIGHT passed in `2026-09-14_184714/follow-ups-ios/`. Logs: `/private/tmp/tracking-followups-native-DARK-final.log` and `...-LIGHT-final.log`. The native runner verifies exact reflection text, difficulty, three metric writes and the daily note. Dark/light drawer screenshots and light keyboard captures were inspected.

Native testing caught a real keyboard issue: a focused reflection could be clipped after the drawer shrank, and the input accessory did not appear for the multiline field. The final implementation scrolls the follow-up content when its keyboard layout changes and uses a fixed Done bar above the keyboard. The tests verify visible focused fields and exact saved text. Keep escaped question marks in Maestro selectors and screenshot-settling waits.

Build 18 (`.release/2026-09-14T17-41-19-969Z-d3c07d6e/tracking.so.ipa`) was compiled before this final keyboard correction. It was **not uploaded** and must not be offered as the completed drawer fix. The following build includes the correction; consult Current status above for the verified hosted release. No Expo cloud quota was used for either compilation.

## Activity editor parity — included in build 29

The edit/add activity drawer now follows the PWA layout, stepped color palette and separate measure/delete confirmations. [Comparison and exact checks](../../docs/native-activity-editor.md) include the reference renders, six browser scenarios and native DARK/LIGHT keyboard/conversion flows. The current simulator development bundle was reused with new JavaScript; no native dependency changed. This drawer update is exported, verified and hosted in build 29; build 26 lacks it.

## Workout matching hierarchy — included in build 30

The workout review now has one primary commit action, editable match/amount summary rows, focused choice views and a quiet Skip. The independent PWA/native design comparison supported four concise AGENTS.md rules. TypeScript, eight Health browser cases and native DARK/LIGHT checks passed, including create-input keyboard handling. See [Health validation notes](../../docs/native-health-v0.md#workout-drawer-hierarchy-follow-up--september-15-after-build-29) for evidence and reproduction commands. This source change is included in verified and hosted build 30; build 29 does not contain it. No OTA was published.

## Workout PNG export regression checks

The share card lays out at the measured preview width without a transformed ancestor. Its route, stat cells and watermark share the same scale; landscape content stays centered inside the canvas. iOS exports the complete layer tree at native bounds using `useRenderInContext`. Keep `textShadowOffset` explicit: React Native's iOS text renderer ignores the shadow color/radius without an offset, making white text disappear when a transparent PNG is displayed on white.

From this frontend directory:

```sh
node node_modules/typescript/bin/tsc --noEmit
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node node_modules/@playwright/test/cli.js test e2e/workout-vitals.spec.ts
JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home \
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
E2E_IOS_DEVICE=1E390112-CE48-4DD6-B61B-431D00A8EA55 \
MAESTRO_BIN=/opt/homebrew/bin/maestro \
E2E_IOS_APP=/private/tmp/tracking-share-responsive-simulator/Build/Products/Debug-iphonesimulator/trackingso.app \
E2E_THEME=LIGHT node e2e/native/run.cjs --ios --workout-share
```

Repeat the native command with `E2E_THEME=DARK`. Use an available booted iOS 26.5 simulator and a simulator build containing the current native dependencies. The browser suite checks both edges of every stat, route endpoint and watermark against the canvas and preview, in both formats, with 3/6 stats, at 320/390px phone widths. Run browser and native fixture servers sequentially to avoid conflicting Metro environments.

The focused native flow opens all four formats and invokes the real iOS share sheet. The runner preserves the **actual shared temporary PNGs** before `releaseCapture` removes them, under `test-results-native-ios/workout-exports-THEME-TIMESTAMP/`. It checks native resolution, selected aspect ratio, transparent margins, route pixels, and OCR of every fixture statistic and the watermark on dark, plus pixel contrast in those text regions on white. These are fixture-only tests. Simulator Photos saving is not relied on as evidence; `1.png`–`4.png` are the actual export bytes, and `*.white.png` / `*.dark.png` are QA composites only.

Standalone verification of a captured export:

```sh
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer swift -module-cache-path /private/tmp/tracking-share-swift-cache e2e/native/verify-workout-share.swift /absolute/path/to/4.png landscape 6
```

The native OCR check needs access to macOS Vision services. Run it with the same host permissions as native simulator tests. Read the latest Current status above before distributing; test outputs are not an IPA.

## Integrated workout graph fixture validation — September 23, 2026

This section records the independently completed **simulator and fixture** graph checks at integration commit `16593ac8` in the `tracking-feature-validation` worktree. The release status earlier in this file belongs to this worktree's older snapshot; the original `tracking-so` checkout now documents the unrelated verified build 152. These checks produced no IPA or install link. They do not verify a physical-device Apple/Garmin import or constitute a new production release.

The integration contains the app's **tracked** `modules/tracking-health/ios/` Swift sources and podspec. They must be present before prebuild; an Expo module directory containing only `package.json` cannot compile or ingest workout samples. The ignored `tracking-map/ios/` and `tracking-watch/ios/` sources were copied from the original checkout **only when absent**. Never overwrite tracked TrackingHealth sources. The validation worktree reused the original checkout's root `node_modules` through a **read-only** link and copied package-level `node_modules` trees with local `@tsw` workspace links redirected to this worktree. A fresh dependency install in this worktree is an alternative. Do not modify the original checkout's installed packages. From `apps/frontend-expo` in the integration worktree, reproduce the native source setup and fixture simulator binary with:

```sh
python3 - <<'PY'
from pathlib import Path
import shutil
source = Path('/Users/alramalho/workspace/tracking.so/tracking-so/apps/frontend-expo/modules')
for name in ('tracking-map', 'tracking-watch'):
    original = source / name / 'ios'
    target = Path('modules') / name / 'ios'
    if original.exists() and not target.exists():
        shutil.copytree(original, target)
PY
EXPO_NO_DOTENV=1 EXPO_PUBLIC_E2E=true EXPO_PUBLIC_BACKEND_URL=http://127.0.0.1:4319 node node_modules/expo/bin/cli prebuild --platform ios --no-install
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer pod install --project-directory=ios
EXPO_PUBLIC_E2E=true EXPO_PUBLIC_BACKEND_URL=http://127.0.0.1:4319 DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild \
  -workspace ios/trackingso.xcworkspace -scheme trackingso -configuration Debug \
  -destination 'platform=iOS Simulator,id=1E390112-CE48-4DD6-B61B-431D00A8EA55' \
  -derivedDataPath /private/tmp/tracking-feature-validation-simulator \
  CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM=7P4CMS849D build
```

The fresh app is `/private/tmp/tracking-feature-validation-simulator/Build/Products/Debug-iphonesimulator/trackingso.app`. Pod installation completed with 131 pods in `/private/tmp/tracking-feature-validation-pods.log`; the Xcode build exited successfully with the app at that path (`/private/tmp/tracking-feature-validation-build.log`). The build includes the tracked TrackingHealth source and ExpoFileSystem 57.0.6. It is a fixture development client, never a production release.

Prebuild invoked the repository-local Expo CLI directly because this Mac's pnpm 11 launcher does not match the repository's pnpm 10 `packageManager` setting.

Run browser/model checks separately from native flows because the fixture servers use different ports:

```sh
node node_modules/typescript/bin/tsc --noEmit
node --import tsx --test tests/kilometre-splits.test.ts tests/heart-rate-chart.test.ts
E2E_API_PORT=4321 E2E_WEB_PORT=8087 node node_modules/@playwright/test/cli.js test --config playwright.heart-rate-zones.config.ts
E2E_API_PORT=44317 E2E_WEB_PORT=48083 DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer node node_modules/@playwright/test/cli.js test e2e/workout-vitals.spec.ts -g 'distance trace|linked workout privacy'
```

From `apps/backend-node`, the focused provider check was:

```sh
node node_modules/vitest/vitest.mjs run src/services/health/apple/schemas.test.ts src/services/health/apple/effort.test.ts src/services/health/garmin/normalization.test.ts
```

The independent checks passed 13 frontend graph model cases, 24 Apple/Garmin provider cases, 5 heart-rate browser cases and 4 workout-vitals browser cases. Browser logs are `/private/tmp/tracking-feature-validation-hr-browser.log` and `/private/tmp/tracking-feature-validation-splits-browser.log`; inspected split captures are in sibling `tracking-feature-validation-evidence/browser-splits/`. The model cases cover sparse traces, gaps, exact zone boundaries and post-pause heart-rate samples. These results use fixtures and do not prove that every historical provider record contains timed samples.

The native runner starts its own fixture API on 4319 and Metro on 8085, installs the **fresh app above**, and writes screenshots under `test-results-native-ios/`. Run one flow at a time on the iPhone 17 simulator (`1E390112-CE48-4DD6-B61B-431D00A8EA55`, iOS 26.5):

```sh
for flow in --splits --splits-missing --health-vitals; do
  for theme in DARK LIGHT; do
    JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home \
    DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
    MAESTRO_BIN=/opt/homebrew/bin/maestro \
    E2E_IOS_DEVICE=1E390112-CE48-4DD6-B61B-431D00A8EA55 \
    E2E_IOS_APP=/private/tmp/tracking-feature-validation-simulator/Build/Products/Debug-iphonesimulator/trackingso.app \
    E2E_THEME="$theme" node e2e/native/run.cjs --ios "$flow"
  done
done
```

The coordinating task ran all six combinations and inspected their screenshots. All passed:

| Flow | DARK log and captures | LIGHT log and captures |
| --- | --- | --- |
| Timed splits | `/private/tmp/tracking-feature-validation-native-splits-DARK.log`; `test-results-native-ios/2026-09-23_011417/` | `/private/tmp/tracking-feature-validation-native-splits-LIGHT.log`; `test-results-native-ios/2026-09-23_011438/` |
| Unavailable splits | `/private/tmp/tracking-feature-validation-native-splits-missing-DARK.log`; `test-results-native-ios/2026-09-23_011459/` | `/private/tmp/tracking-feature-validation-native-splits-missing-LIGHT.log`; `test-results-native-ios/2026-09-23_011519/` |
| Heart-rate vitals | `/private/tmp/tracking-feature-validation-native-health-vitals-DARK.log`; `test-results-native-ios/2026-09-23_011539/` | `/private/tmp/tracking-feature-validation-native-health-vitals-LIGHT.log`; `test-results-native-ios/2026-09-23_011703/` |

An earlier DARK attempt failed on an overly narrow Maestro text selector (`/private/tmp/tracking-feature-validation-native-hr-DARK.log`); the corrected combined-label matcher is in commit `42b0a462` and both final theme runs passed. These fixtures verify graph rendering, gaps and unavailable states; historical provider data may still lack timed samples.

## Offline activity logging validation — native checks completed

The native app persists the loaded timeline and activity picker per signed-in account. It stores each log and any selected photos locally before posting; the backend migration adds separate idempotency receipts for activity and photo requests. Deploy the migration before distributing a build with this queue. Clerk's experimental resource cache is enabled for native signed-in offline bootstrap. The fixture session does not prove a real Clerk session can cold start offline; verify that separately with a signed-in test account and the network disabled before app relaunch.

From the repository root, run the focused checks:

```sh
pnpm --filter @tsw/prisma db:generate
pnpm --filter frontend-expo typecheck
pnpm --filter backend-node exec tsc --noEmit
cd apps/frontend-expo
node --import tsx --test tests/offline-queue.test.ts
```

The route concurrency test requires a disposable PostgreSQL cluster. Its script refuses any database other than `tracking_offline_test` on the exact Unix socket below. S3 is mocked in process; it sends no production media or notifications. From the repository root:

```sh
mkdir -p /private/tmp/tracking-offline-pg-sock
initdb -D /private/tmp/tracking-offline-pg-data --no-instructions --auth=trust
pg_ctl -D /private/tmp/tracking-offline-pg-data -o "-c listen_addresses= -c unix_socket_directories=/private/tmp/tracking-offline-pg-sock -p 55432" -l /private/tmp/tracking-offline-pg.log start
createdb -h /private/tmp/tracking-offline-pg-sock -p 55432 tracking_offline_test
DATABASE_URL='postgresql://alramalho@localhost:55432/tracking_offline_test?host=/private/tmp/tracking-offline-pg-sock' DIRECT_URL='postgresql://alramalho@localhost:55432/tracking_offline_test?host=/private/tmp/tracking-offline-pg-sock' pnpm --filter @tsw/prisma exec prisma db push --schema schema.prisma --accept-data-loss
psql -h /private/tmp/tracking-offline-pg-sock -p 55432 -d tracking_offline_test -v ON_ERROR_STOP=1 -c 'DROP TABLE public.activity_photo_requests, public.activity_log_requests'
psql -h /private/tmp/tracking-offline-pg-sock -p 55432 -d tracking_offline_test -v ON_ERROR_STOP=1 -f packages/prisma/migrations/20260923090000_activity_log_requests/migration.sql
cd apps/backend-node
DATABASE_URL='postgresql://alramalho@localhost:55432/tracking_offline_test?host=/private/tmp/tracking-offline-pg-sock' DIRECT_URL='postgresql://alramalho@localhost:55432/tracking_offline_test?host=/private/tmp/tracking-offline-pg-sock' NODE_ENV=test AI_GATEWAY_API_KEY=local-fixture-only node --import tsx --test scripts/offline-idempotency.test.ts
pg_ctl -D /private/tmp/tracking-offline-pg-data stop -m immediate
```

Replace `alramalho` in the disposable database URLs with the current macOS username on another Mac. Reinitialize or remove the temporary data directory before repeating the setup. The test checks concurrent duplicate log requests, the same request ID under two accounts, concurrent distinct photo uploads, and photo replay without another S3 write.

Because offline photo staging adds `expo-file-system`, make a fresh fixture simulator app before the native flow. From `apps/frontend-expo`, with a booted iOS simulator and Xcode 26.4 or later:

```sh
EXPO_PUBLIC_E2E=true EXPO_PUBLIC_BACKEND_URL=http://127.0.0.1:4319 pnpm exec expo prebuild --platform ios --no-install
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer pod install --project-directory=ios
EXPO_PUBLIC_E2E=true EXPO_PUBLIC_BACKEND_URL=http://127.0.0.1:4319 DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild -workspace ios/trackingso.xcworkspace -scheme trackingso -configuration Debug -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' -derivedDataPath /private/tmp/tracking-offline-simulator CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM=7P4CMS849D build
E2E_IOS_DEVICE=47C54325-6609-4987-AA27-ACBFA499A1D5 E2E_IOS_APP=/private/tmp/tracking-offline-simulator/Build/Products/Debug-iphonesimulator/trackingso.app MAESTRO_BIN=/opt/homebrew/bin/maestro E2E_THEME=DARK node e2e/native/run.cjs --ios --offline
```

Repeat the last command in `LIGHT`. The fixture runner alone owns ports 4319/8085 and its simulator. It caches Home and Add online, disconnects the fixture API, logs and restarts offline, then restores the API while losing the first successful response. It requires one final server entry and the same request ID on replay. This simulator bundle is fixture-only. The completed DARK/LIGHT offline flows and DARK native photo staging/restart/replay flow are recorded in the current release section. Actual Clerk offline cold-start remains a physical-device confirmation; the user requested delivery without expanding validation further.
