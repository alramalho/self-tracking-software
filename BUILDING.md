# Native iPhone builds

Read [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md) before building an iPhone test release.

User preference (updated December 4, 2026): always ship iPhone releases to **TestFlight** using a local Mac production build (`pnpm build:testflight`, validate with `altool`, upload to TestFlight, set What to Test, attach `Friends & Family` and submit beta review). Use production services. Do not spend Expo cloud build quota by default.

The latest TestFlight release is **build 314** (December 9, 2026, main `ce942b19`): unified voice-to-schedule constraint engine across Coach, Log Activity, Plans, and Home two-week calendars (added floating `VoiceMicButton` + `VoiceLogDrawer` onto the Coach tab; conservative `scheduleConstraints` extraction in `voice-log` with deterministic confidence/horizon/span gates so under-extraction beats false positives; persisted `FollowThroughState.unavailableDays` with `POST`/`DELETE` endpoints; automatic `TIMES_PER_WEEK` rebalancing off blocked days and `SPECIFIC` conflict tagging in `plan-week`, `home-todo`, `pace`, and `coach-inbox`; dashed muted blocked-day tiles with tap-to-clear detail banner on iPhone and web; calm `CoachReprocessingBanner` while async `reprocessScheduleChange` updates coach state). Backend deployed live on Hetzner (`deploy hetzner` run `48286390117`); web deployed on Vercel (`Deploy all to Production` run `48286390112`). Live in TestFlight (`APPROVED`, `IN_BETA_TESTING` for both internal testers and `Friends & Family`). See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#testflight-build-314--unified-voice-schedule-constraints-coach-tab-mic-and-unavailable-day-rebalancing-december-9-2026).

Earlier TestFlight release: **build 313** (December 8, 2026, main `a0039e0c`): unified coach accountability across past and current weeks (retired legacy `planPace` shadowing in `coach-inbox.ts` so `off_track` plans surface on both the Plan banner and Coach tab alongside unaddressed `missedLastWeek` failures; bundled multiple slipped/failed plans into one `"N off track · M missed"` check-in row with per-plan status tags; kept `keep-going` scoped to last week's miss without silencing current-week accountability; enriched Talk to Coach with live `thisWeek` + `missedLastWeek` context; fixed the uncollapsible `VoiceLogDrawer` trap in `CoachItemDrawer`). Backend deployed live on Hetzner (`deploy hetzner` run `47849339536`); web deployed on Vercel (`Deploy all to Production` run `47849339422`). Live in TestFlight (`IN_BETA_TESTING` for both internal testers and `Friends & Family`). See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#testflight-build-313--unified-coach-accountability-and-voice-drawer-close-fix-december-8-2026).

Earlier TestFlight release: **build 312** (December 7, 2026, main `aab13e6d`): bundled `"N plans have gone quiet"` Coach tab row with a pre-checked plan checklist so one check-in covers multiple quiet plans together (iPhone and web), `"Sick or injured"` reason replacing `"Tired or sick"`, real sickness-period assessment with a tangible `OfferCard` pause that defaults to **Private** (redacted from other viewers on public profiles) with a one-tap toggle to **Public pause** + editable short note, and honest bullshit-exposing accountability rules in Talk to Coach (calling out weak excuses against `quietDays` / `history` and checking which plans are actually blocked). Backend deployed live on Hetzner (`ghcr.io/alramalho/tracking-so-backend:aab13e6d...`, GitHub Actions run `47796965050` with automatic Postgres backup & smoke test); web deployed on Vercel. Live in TestFlight (`IN_BETA_TESTING` for both internal testers and `Friends & Family`). See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#testflight-build-312--bundled-quiet-plans-privatepublic-pauses-and-honest-accountability-december-7-2026).

Earlier TestFlight release: **build 311** (December 6, 2026, main `aca64106`): profile polish building on 309 with compact 2-up translucent `Check-ins` and `Health` private tiles (visually differentiated from public Plan cards while keeping `Activity` visible above the tab bar), fixed top-right `⋮` settings icon status-bar inset, smooth Reanimated/Framer Motion fade-in/out and staggered transitions when filtering the `Activity` grid or switching tabs/legend/day details (respecting Reduce Motion), and `Activity` heatmap always scrolled so today is visible on initial load, async data arrival, and plan filter changes (iPhone and web). Live in TestFlight (`IN_BETA_TESTING` for both internal testers and `Friends & Family`). See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#testflight-build-311--profile-2-up-private-tiles-smooth-transitions-and-grid-today-scroll-december-6-2026).

Earlier TestFlight release: **build 309** (December 4, 2026, main `a38f23bd`): redesigned Profile screen with compact weekly-pace plan cards (preserving Habit/Lifestyle halos), one unified `Activity` heatmap (tap a plan card to filter), clean pill `Overview | History` tabs, full-width `Message` / `Add Friend` buttons, and staggered fade-in reveals on `History`. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#testflight-build-309--outcome-oriented-profile-and-unified-activity-grid-december-4-2026).

The Safari-install fallback command is `pnpm --filter frontend-expo build:iphone`. It runs a local EAS build, verifies the signed IPA, and publishes an expiring installer link to private S3 storage. It never falls back to cloud builds. Build 159 is verified and hosted with existing phone/Watch signing. It adds offline logging, workout graphs and delayed-photo notifications while preserving build 156. See the frontend build document for hosting status and exact artifacts. Build 145 used a now-revoked certificate; failed attempts 147 and 153 produced no IPA. See `apps/frontend-expo/BUILDING.md` for the artifact, verification and installation commands. Run local device builds sequentially: concurrent EAS jobs share provisioning-profile files.

The current TestFlight release is **build 248** (November 8, 2026): build 247 plus one line per plan under the Today card on the homepage (see [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#testflight-build-248--plan-lines-on-the-soon-card-november-8-2026)). Build 247 was main plus the plan-change review sheet, replacing build 244, which crashed at launch because it shipped without our native modules (see [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#testflight-build-247--launch-crash-fix-on-main-plus-the-plan-change-sheet-november-8-2026)). Builds 231, 244 and 245 (the old build-191 lineage) all have this crash; do not ship from that lineage. Build scripts now refuse an IPA missing a `modules/*/ios` module. The previous working TestFlight release was build 235.

This preference also applies to `~/workspace/verycheapaudiobooks`, with that project's own identifiers, environment, signing, and storage. The proposed shared Codex rule is in [docs/local-ios-global-rule.md](docs/local-ios-global-rule.md). The shared preference is installed in `~/.codex/AGENTS.md`.

## Standalone 3D onboarding — September 30, 2026

The selected `tracking-circles` onboarding uses the original 3D artwork without colored backplates and the original target Lottie on Welcome and Goal. “I’m ready!” fades the Welcome body into a second part asking for age with the weekly-frequency number control. Continue saves age before Goal, so matching can reuse it. The requested introduction, overview cards, commitment and **I'm ready!** CTA remain. The target loops gently on both screens; Reduce Motion shows its static target. Every screen change uses quick progressive fades from top to bottom. The [real-screenshot HTML walkthrough](docs/reviews/onboarding-2d/index.html) compares all 16 steps in light/dark (62 captures; the new age step has no original equivalent), plus actual light/dark motion recordings, with the earlier emoji/Lucide report preserved beside it. Local build 184 failed at archive signing because the app's phone/Watch profiles do not include the selected certificate. No new IPA or installer exists for this source update. See the frontend build document for checks and signing recovery.

## Latest Safari-install release — build 308, December 4, 2026

Main `a38f23bd` (build 306 plus this): redesigned Profile screen across iPhone and web (`packages/prisma/profile-pace/`, `ProfilePlanCard.tsx`, `ProfileScreen.tsx`, `ProfileHeader.tsx`, `Heatmap.tsx`, `AchievementGlow.tsx`, `profile.$username.tsx`, `ActivityGridRenderer.tsx`) with compact outcome-first plan cards showing each plan's rolling weekly pace (past 4 weeks, elapsed days since `createdAt` for newer plans, or `this wk` for plans under 7 days) while keeping the Habit/Lifestyle moving glimmer halo, one unified `Activity` heatmap merging all planned and non-plan activities (tap a plan card to filter, with `Open`/`All` controls), modern pill segmented control (`Overview | History`), full-width `Message` / `Add Friend` action buttons, and staggered fade-in reveals on `History`. No backend change needed; web deploys from `main` on Vercel. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-308--outcome-oriented-profile-and-unified-activity-grid-december-4-2026). Link expires December 11, 2026.

## Earlier Safari-install release — build 306, December 3, 2026

Main `5e81f605` (build 304 plus this): more visual voice note review sheet (`ReviewCards.tsx`, `review-model.ts`, `VoiceLogDrawer.tsx`) hiding the empty `What I extracted` heading, collapsing repeated transcript `Private note` into a single compact lock row, and replacing verbose `Not included` paragraphs with scannable activity cards (matched emoji, day badge, concise reason pills like `Need minutes` and `Unclear if done`, details on tap) plus crisp pill rows for extracted activities and metrics; offline and bad-internet resilience (`cachedSession.ts`, `auth/provider.tsx`, `_layout.tsx`, `connectivity.tsx`, `OfflineBanner.tsx`, `api.ts`, `data/provider.tsx`, `CoachScreen.tsx`, `VoiceLogDrawer.tsx`) replacing the black-screen boot state with a themed boot screen and fast cached-session fallback when Clerk stalls, faster 15s default API timeout, persisted `plan` and `follow-through` queries, and calm disabled states for Coach, coach chat, and voice notes when offline while keeping Home, Plans, and offline Activity logging working. No backend change needed. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-306--visual-voice-note-review-and-offline-mode-december-3-2026). Link expires December 10, 2026.

## Earlier Safari-install release — build 304, December 3, 2026

Main `6b82ebeb` (build 303 plus this): `🔥` emoji replacing the Lucide flame icon across Home (`HomeProgress`), Plans (`PlanProgressStrip`), and `CelebrationOverlay` (iPhone and web); inline Coach shortcut banner directly above `PlanProgressStrip` when a plan is `at_risk` or `off_track` opening `CoachItemDrawer` in place with `Adjust with <Coach>`, Log, Pause, and Archive (no redundant "Open plan" action); animated `🔥` row with sound & haptics on the Coach tab (`CoachFireRow`) when all active plans are on track (auto-plays once per day, replays on tap, respects Reduce Motion). No backend change needed (`local/tracking-so-backend:at-risk-plans-20261202` remains live); web deployed on Vercel (`tracking-software-vite-13jls5ejz`). See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-304--fire-emoji-inline-plan-coach-banner-and-coach-fire-row-december-3-2026). Link expires December 10, 2026.

## Earlier Safari-install release — build 303, December 2, 2026

Main `88548b7c` (build 302 plus this): at-risk (`TriangleAlert`, amber) and off-track (`CircleX`, red) weekly plan status on Home (`Soon` → `HomeProgress`) and Plans (`PlanTile` corner + `PlanProgressStrip`) on iPhone and web, with creation-week protection and same-day log clearing; batched at-risk coach card with curated human motivation lines and non-pushy actions (log, pause, archive); backend batched at-risk push and zero-activity escalation ladder (week 1 ask to pause → week 2 auto-pause → 14 untouched days auto-archive), live on Hetzner as `local/tracking-so-backend:at-risk-plans-20261202` and web on Vercel (`tracking-software-vite-7a6e6uccv`). See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-303--at-risk-plans-batched-coach-warnings-and-inactivity-escalation-december-2-2026). Link expires December 9, 2026.

## Earlier Safari-install release — build 234, November 6, 2026

Main `13ea4175`: Settings grouped like iOS Settings on iPhone and web: a profile card, then Coach, App, Privacy & safety / help, and Log out; theme and colour share one Appearance screen. No backend change; the web deployed from main on Vercel. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-234--settings-grouped-like-ios-settings-november-6-2026). Link expires November 13, 2026. Build 228 is recorded only in that document.

## Earlier Safari-install release — build 226, November 6, 2026

Main `6a79ef07`: build 225 (Talk to coach) plus a photo prompt after logging a Watch workout that ended in the last three hours. The backend part is live on Hetzner as `6a79ef07c9ba` since November 6, about 16:17 UTC. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-226--photo-after-a-fresh-watch-workout-november-6-2026). Link expires November 13, 2026. Builds 223 and 225 are recorded only in that document.

## Earlier Safari-install release — build 222, October 30, 2026

Main `e0242c09`: a missed week's reason on the Coach tab leads to picking this week's days instead of sending a chat message; no eye icon or Assess in the chat; Coach settings on the Coach tab without the Weekly recap switch. Built through the standard local EAS wrapper (signing works again). The backend part is live on Hetzner as `e0242c0973d2` since October 30, 20:15 UTC. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-222--missed-week-picks-this-weeks-days-october-30-2026). Link expires November 6, 2026.

## Earlier Safari-install release — build 220, October 28, 2026

Main `1104e462`: build 219's homepage with clearer day tiles (a done day is a green square with a tick, an open weekly slot a dashed box, a session shows its amount) and only the two weeks: circle cards leave the homepage on iPhone and web. Built and signed by hand like 219. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-220--clearer-day-tiles-october-28-2026). Link expires November 4, 2026.

## Earlier Safari-install release — build 219, October 27, 2026

Main `e948b278`: the homepage shows the next two weeks across every plan, a Today list with Log, and one coach note from the Coach tab only when it matters. Plan cards and "Up next" leave the homepage. Web and app share the rules in `packages/prisma/home-todo`; the web deploys from main on Vercel. No backend change. Signed by hand like build 218. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-219--two-weeks-on-the-homepage-october-27-2026). Link expires November 3, 2026.

## Earlier Safari-install release — build 218, October 19, 2026

Everything from October 19's parallel sessions on main `adad6b93`: build 212's one card per plan, the native Coach tab (Metrics moves to Profile → Check-ins), the floating coach chat, App Store consent and privacy (no App Group, approximate location, honest permission strings), duplicate-activity merge, and the web's native onboarding. The backend `release-20261019` is live with it. Xcode's account check wrongly rejected the signing profiles, so 218 was compiled unsigned and signed by hand with build 212's certificate and profiles. Builds 213–217 produced no IPA. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-218--the-october-19-release-october-19-2026). Link expires October 26, 2026.

## Earlier Safari-install release — build 212, October 19, 2026

Build 211 plus one home card per plan: a plan's circle shows as faces on its plan card instead of a second card. From branch `home-one-card-per-plan` (`6a6105be`, on main `6e4f090c`). Xcode's export step wrongly rejected the ad hoc profiles, so the signed archive was packaged directly and verified by the wrapper. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-212--one-home-card-per-plan-october-19-2026). Link expires October 26, 2026.

## Earlier Safari-install release — build 211, October 15, 2026

Cleaner activity cards (no circle tag or week chip). See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-211--cleaner-activity-cards-october-15-2026).

## Earlier Safari-install release — build 210, October 15, 2026

Build 208 plus the plan confidence step ("how sure are you?" before the paywall), from branch `plan-confidence`. Needs backend `plan-confidence-20261015` (live). See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-210--how-sure-are-you-before-the-plan-starts-october-15-2026). Link expires October 22, 2026.

## Earlier Safari-install release — build 205, October 2, 2026

Build 205 from main `d3bf7bf9` has everything on main: the streak explainer, dictation feedback and languages, the missed-week sheet, the smooth heart-rate chart, account switching and the Metrics redesign. Verified and hosted; the link expires October 9. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-205--everything-on-main-plus-the-streak-explainer-october-2-2026).

## Earlier Safari-install release — build 188, September 30, 2026

Circle encouragement is deployed on the web and backend, and local signed iPhone/Watch build 188 is verified and hosted. Source `9cce3691` combines the approved encouragement change `0022291e` with existing main `eda9fab9`; opening the member hand opens a personal composer, and sending explicitly delivers a private message. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#safari-install-build-188--circle-encouragement-september-30-2026) for exact commands, artifacts and verification. This is a Safari test release; the recorded TestFlight release remains 177.

## Latest TestFlight release — build 206, October 2, 2026

Build 206 from main `6e0fb61b` matches main: build 204 plus the Metrics refinement (folded too-early rows, one row of metric pills). See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#current-testflight-release--build-206-october-2-2026).

## Previous TestFlight release — build 204, October 2, 2026

Build 204 from main `d3bf7bf9` is build 203 plus the streak explainer: tapping a flame under a plan's grid opens a short visual drawer on how a week moves the streak, with the plan's own last weeks. The same commit is hosted as Safari-install build 205. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#previous-testflight-release--build-204-october-2-2026).

## Previous TestFlight release — build 203, October 2, 2026

Build 203 from main `eb879929` is the first build with all of October 2's work together: the smooth heart-rate chart, account switching, the Metrics redesign and the dictation feedback from the merged `voice-feedback` branch. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#previous-testflight-release--build-203-october-2-2026). Builds 198 to 202 each lacked something and are superseded.

## Metrics redesign — on main, on the web and in TestFlight build 203, October 2, 2026

The Metrics page now states what it found in one sentence from the coach, with same-day findings, real percentage differences and signal strength. It is on main, live on the web app, and in TestFlight from build 203. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#metrics-redesign--on-main-and-on-the-web-in-testflight-from-build-203-october-2-2026).

## TestFlight build 200 — account switching, October 2, 2026

Build 200 from main `dfaa222b` adds account switching (Settings → Accounts) to build 197. It lacks the dictation features of build 199, which was built from the unmerged `voice-feedback` branch; build 201 combines both and is validated but not uploaded. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#testflight-builds-200-and-201--account-switching-october-2-2026).

## TestFlight build 199 — dictation feedback, October 2, 2026

Build 199 from `cead058d` (main `f64f0e68` merged with branch `voice-feedback`) adds the dictation feedback banner, the languages people speak, the explained missed-week sheet and the clay coach figures, and keeps build 197's smooth heart-rate chart. It needs the `voice-languages-20261002` backend, which is live. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#current-testflight-release--build-199-october-2-2026). Build 198 was uploaded an hour earlier without the heart-rate chart and is superseded; build 197 (smooth heart-rate chart) and 195 (circle momentum, in-app invites, drawers) came before.

## Earlier TestFlight release — build 192, October 1, 2026

Coached outcome plans (outcome/consistency goals, two routes by Helly and Oli, two reviewed weeks, paywall table) are live on the backend (`plan-design-20261001`) and uploaded to TestFlight as build 192 from `a30dc209`. See [apps/frontend-expo/BUILDING.md](apps/frontend-expo/BUILDING.md#current-testflight-release--build-192-october-1-2026). The Vite web app is unchanged by this release.
