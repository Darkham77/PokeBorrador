# Purpose

Modal-related scenario simulations verifying lifecycle, hierarchy, Fast Mode (Modo Rápido) background suspension, and DOM cleanup across the browser.

## Ownership

QA / Automation Engineers.

## Local Contracts

- Modal simulations verify that opening obscuring modals immediately triggers Modo Rápido (`isFastMode`) on background layers.
- Closing all modals cleanly restores animations and DOM elements.
- Uses ID-based locators and standard timeouts under 10 seconds per action.
- **Segmented Kanto MMO HUD Visual Tour Suite (`hudTourShared.ts`, `kanto_mmo_hud_*.simulation.ts`)**: Shared modal-tour helpers (`rotateReportDirectory`, `waitAnimationFrames`, `waitForImagesDecoded`, `dismissDailyLoginIfOpen`, `closeActiveOverlays`) MUST reside in `hudTourShared.ts` (Playwright forbids importing one `*.simulation.ts` from another). `Spec 1` rotates `current/` to `previous/` without touching `baseline_iter0/`, enforces zero `world-canvas-prewarm` warning allowlists, and asserts hard `expect()` checks on `errorSteps`, `consoleErrors`, `failedRequests`, and `#player-token` horizontal centering. `Spec 3` asserts live resize continuity (`1920×1080` → `1280×720` → `768×1024` → `390×844`) without reload, keeping `#player-token` centered (`playerCenterRatio` in `[0.15, 0.85]`). `Spec 4` physically verifies SQLite cleanup before seeding `TEST_INVENTORY` (reused from `scripts/maintenance/populate_inventory.ts`) and checks enabled Box release + masked local email in Profile.

## Key Files

- [`hudTourShared.ts`](./hudTourShared.ts): Shared helpers for Kanto MMO HUD visual/UX simulation specs.
- [`kanto_mmo_hud_tour.simulation.ts`](./kanto_mmo_hud_tour.simulation.ts): Desktop and mobile HUD smoke tour, daily login/quests ratchets, and telemetry.
- [`kanto_mmo_hud_scroll_tabs.simulation.ts`](./kanto_mmo_hud_scroll_tabs.simulation.ts): Modal vertical scroll and sub-tab matrix verification.
- [`kanto_mmo_hud_resize.simulation.ts`](./kanto_mmo_hud_resize.simulation.ts): Live 4-viewport dynamic resize sweep without reload.
- [`kanto_mmo_hud_populated.simulation.ts`](./kanto_mmo_hud_populated.simulation.ts): Populated account tour seeding `TEST_INVENTORY`, full team, and PC box Pokémon.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
