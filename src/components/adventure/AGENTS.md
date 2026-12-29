# Purpose

Manage the logic and assets of adventure.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- **Adventure Modular Controls (`AdventureDirectionPad.vue`, `AdventureDirectionButton.vue`, `AdventureCheatPanel.vue`, `AdventureCheatTeamCard.vue`, `AdventureManualSidebar.vue`)**: Components encapsulate directional travel controls, sandbox item injection, team passives, active field moves, and event logs for adventure test simulations. `AdventureDirectionButton.vue` isolates directional buttons, icons, and HM requirement badges across all 4 movement columns. `AdventureCheatTeamCard.vue` encapsulates active team Pokémon metrics and move slots.
- **Kanto MMO HUD Mobile Layout, Copy & Modal Stacking (`KantoMmoHudOverlay.vue`, `ToastNotification.vue`, `LocalDebugPanel.vue`)**:
  - **Mobile Layering & Clearance (`<= 640px`)**: Toggle `.is-menu-open` (`z-index: calc(var(--z-low) + 20)`) on `.kanto-mmo-hud-root` while `#kanto-mmo-menu-drawer` is open so map pins and bottom cards never cover it; dismiss the drawer on `Escape`. Position `.mmo-team-rail` at `top: 136px` to clear `Diarias 0/3`. Render `#debug-trigger-btn` as a `40×40px` circular icon preserving its `aria-label`. Keep `#btn-exit-free-map` visible whenever `!props.isMapOverviewParked`.
  - **HUD Edit Mode Lock & Visual QA**: Elevate `.kanto-mmo-hud-root.is-hud-edit-mode` to `z-index: var(--z-critical)`, close open popovers on entering edit mode, and render `#mmo-hud-edit-backdrop` (`position: fixed; inset: 0; pointer-events: auto; touch-action: none;`) blocking pointer/wheel/touch events without a redundant `@click` handler on the decorative `<div>` (WCAG 2.1.1). Keep the `Arrastrá el HUD` banner prominent (`$font-size-32` on desktop) and verify HUD layout changes with desktop + mobile E2E screenshot inspection (`kanto_mmo_hud_tour`, `kanto_mmo_hud_resize`).
  - **Permanent Quick-Gear Slots (`quick_gear`)**: Renders 3 separate square slots (`#btn-quick-land-mount`, `#btn-quick-surf-mount`, `#btn-quick-fishing-rod`) using `<PVIcon />` / `getAssetUrl(ASSET_TYPES.ITEM, ...)` with zero template emojis. Desktop sits bottom-right (`bottom: 14px; right: 16px`); mobile (`<= 640px`) stacks vertically above `.mmo-map-tools` (`right: 8px; bottom: 268px`) and hides locked Surf/Rod slots. Click handlers guard on `!hudLayout.isEditMode`; rod picker integrates with `closeAllHudPopovers`, `Escape`, and `hasOpenHudPopover`.
  - **Notifications Ownership**: Do not mount `#btn-mmo-notifications` inside `menu_cluster`; notification bell, history popover, and toasts are owned exclusively by `ToastNotification.vue` (see `src/components/ui/AGENTS.md`).
  - **Icon Parity**: Render mapped UI emojis via `<PVIcon />` instead of `<span class="emoji">` (`tests/node/assets/no_template_emojis.test.ts`).
  - **Copy & Localization**: Player-facing HUD and modal strings use Argentine voseo, resolve canonical localized location/item names (`getMapLocationById`, `getItemById` failing loudly if missing), format daily quest featured types in Spanish via `formatDailyQuestDescription`, and mask synthetic local email suffixes (`@local`, `@test.local`) as `Cuenta local`.

- [`DungeonGauntletModal.vue`](./DungeonGauntletModal.vue): Module implementation.
- [`KantoMmoHudOverlay.vue`](./KantoMmoHudOverlay.vue): Module implementation.
- [`KantoNotificationsPopover.vue`](./KantoNotificationsPopover.vue): Scrollable notification history popover rendered inside `ToastNotification.vue` (`#notification-stack`) with directional `alignX`/`alignY` anchoring.
- [`KantoQuestLogHud.vue`](./KantoQuestLogHud.vue): Module implementation.
- [`KantoVisionWeatherOverlay.vue`](./KantoVisionWeatherOverlay.vue): Persistent dual-slot A/B `AtmosphereLayer.vue` crossfade overlay clipped strictly to the Kanto 2D vision circle.
- [`QuestBeaconPopover.vue`](./QuestBeaconPopover.vue): Screen-space quest detail popover opened from map `!` beacons with route navigation action.
- `AdventureEventModal.vue`: Module implementation.
- `adventureDirectionTypes.ts`: Module implementation.
- [`AdventureCheatPanel.vue`](./AdventureCheatPanel.vue): Module implementation.
- [`AdventureCheatTeamCard.vue`](./AdventureCheatTeamCard.vue): Module implementation.
- [`AdventureDirectionButton.vue`](./AdventureDirectionButton.vue): Module implementation.
- [`AdventureDirectionPad.vue`](./AdventureDirectionPad.vue): Module implementation.
- [`AdventureLocationHud.vue`](./AdventureLocationHud.vue): Compact bottom location and active-hunt dock with optional `hudLayout` integration (`location_hud`) for Settings -> HUD repositioning, scaling, opacity, visibility, and edit-mode preview.
- [`AdventureManualSidebar.vue`](./AdventureManualSidebar.vue): Module implementation.
- [`AdventureOrbitNav.vue`](./AdventureOrbitNav.vue): Fixed directional travel plates orbiting tightly around Red's live screen coordinates with pure CSS chevrons (non-editable in Settings -> HUD).

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
