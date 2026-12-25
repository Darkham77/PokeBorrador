# Purpose

Manage the logic and assets of adventure.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- **Adventure Modular Controls (`AdventureDirectionPad.vue`, `AdventureDirectionButton.vue`, `AdventureCheatPanel.vue`, `AdventureCheatTeamCard.vue`, `AdventureManualSidebar.vue`)**: Components encapsulate directional travel controls, sandbox item injection, team passives, active field moves, and event logs for adventure test simulations. `AdventureDirectionButton.vue` isolates directional buttons, icons, and HM requirement badges across all 4 movement columns. `AdventureCheatTeamCard.vue` encapsulates active team Pokémon metrics and move slots.
- **Kanto MMO HUD Mobile Layout, Copy & Modal Stacking (`KantoMmoHudOverlay.vue`, `ToastNotification.vue`, `LocalDebugPanel.vue`)**:
  - **Mobile Layering & Clearance (`<= 640px`)**: Toggle `.is-menu-open` (`z-index: calc(var(--z-low) + 20)`) on `.kanto-mmo-hud-root` while `#kanto-mmo-menu-drawer` is open so map pins and bottom cards never cover it; dismiss the drawer on `Escape`. Position `.mmo-team-rail` at `top: 136px` to clear `Diarias 0/3`. Render `#debug-trigger-btn` as a `40×40px` circular icon preserving its `aria-label`. Keep `#btn-exit-free-map` visible whenever `!props.isMapOverviewParked`.
  - **Toast Positioning**: Keep mobile idle map toasts at `inset: auto 12px 186px`, and switch to `inset: auto 12px 12px` under `.is-fullscreen-toast` or `.is-modal-open` so toasts never cover bottom actions in `DailyLoginModal` or slots in `TeamManagementModal`.
  - **Copy & Localization**: Player-facing HUD and modal strings use Argentine voseo, resolve canonical localized location/item names (`getMapLocationById`, `getItemById` failing loudly if missing), format daily quest featured types in Spanish via `formatDailyQuestDescription`, and mask synthetic local email suffixes (`@local`, `@test.local`) as `Cuenta local`.

- [`DungeonGauntletModal.vue`](./DungeonGauntletModal.vue): Module implementation.
- [`KantoMmoHudOverlay.vue`](./KantoMmoHudOverlay.vue): Module implementation.
- [`KantoQuestLogHud.vue`](./KantoQuestLogHud.vue): Module implementation.
- `AdventureEventModal.vue`: Module implementation.
- `PreTravelModal.vue`: Module implementation.
- `adventureDirectionTypes.ts`: Module implementation.
- [`AdventureCheatPanel.vue`](./AdventureCheatPanel.vue): Module implementation.
- [`AdventureCheatTeamCard.vue`](./AdventureCheatTeamCard.vue): Module implementation.
- [`AdventureDirectionButton.vue`](./AdventureDirectionButton.vue): Module implementation.
- [`AdventureDirectionPad.vue`](./AdventureDirectionPad.vue): Module implementation.
- [`AdventureManualSidebar.vue`](./AdventureManualSidebar.vue): Module implementation.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
