# Purpose

This directory provides interactive adventure modal dialogs and overlays for Kanto exploration prototyping.

## Ownership

Game Prototyping / Adventure Suite.

## Local Contracts

- Modules here are local to `test_aventura` and decoupled from production modals.
- All interactive controls must specify descriptive HTML ID attributes.
- **Close-Orbit Pokédex Plates, Direct Click-on-Red, Off-Screen Pointer & Zoom-Out Labels (`AdventureLocationHud.vue`, `AdventureWorldCanvas.vue`)**:
  1. **Close-Orbit Responsive Directional Plates**: All 4 cardinal travel groups (`N/S/E/O`) orbit closely around Red's live screen coordinates with crisp inline SVG chevrons (zero Unicode arrow emojis), live `#adventure-location-hud` height measurement via `ResizeObserver` (`useTemplateRef`), and automatic `'normal' | 'compact' | 'xs'` sizing so all 4 buttons stay 100% visible above the dock on every screen size.
  2. **Click-on-Red Focus, Cave Beacon & Off-Screen Triangle**: Do NOT render a clickable zone-highlight box around Red's current route; re-centering triggers directly via Red's clickable sprite (`#btn-focus-red-sprite`) or the off-screen red SVG triangle (`#btn-offscreen-player-pointer`) hugging the viewport edge whenever Red pans out of view. Whenever Red is parked inside a cave/mountain (`isCaveOrMountainNode`), ALWAYS render Red's circular `is-continent-beacon` badge (even at 1:1 zoom).
  3. **Legible Zoom-Out POI Labels (GSAP-Only)**: Apply `--poi-label-zoom-scale` counter-scaling so POI names stay legible at continental zoom, and enlarge individual label cards smoothly with GSAP on desktop hover (`scale: 1.4`) and mobile long-press (`gsap.delayedCall(0.18)` to `scale: 1.45`, zero `setTimeout`, zero CSS transitions/raw hex).
- **Imperative 60 FPS Camera & Player Transform Ownership (`AdventureWorldCanvas.vue`, `KantoAdventureView.vue`)**: During active travel and GSAP tweens, `#world-container` (`transform`) and `#player-token` (`transform`, `opacity`) MUST be driven exclusively through imperative DOM synchronization (`followWorldPoint`, `syncWorldTransform`, `syncPlayerTokenTransform`) and NEVER bound via reactive Vue `:style` `transform`/`opacity` bindings, preventing reactive re-renders from overwriting the GPU matrix mid-flight and causing city-label flicker or mobile jank. Background chunk prewarming (`prewarmTick` / `requestIdleCallback`) MUST stay paused while `isMoving` or `isHunting` is true.
- **Deferred Boot Prewarm & Parked Resize Re-Centering (`AdventureWorldCanvas.vue`, `KantoAdventureView.vue`)**: When `store.officialRasterImageUrl` is set before `store.continentMap` resolves asynchronously, boot prewarming MUST route through the idempotent `ensureBootPrewarmScheduled()` helper invoked from `onMounted()`, `onActivated()`, and `watch([() => store.fullRenderVersion, () => store.continentMap])` so `prewarm-ready` is never missed. While `isParked && !isMoving && !isHunting`, `ResizeObserver` MUST re-center the camera on `(playerPixelX, playerPixelY)` after viewport size changes, and `handleCameraChange` MUST re-apply `enterParkedMode(false)` whenever resizing crosses `MOBILE_VIEWPORT_WIDTH_PX` (`768px`).

## Key Files

- [`AdventureDebugModal.vue`](./AdventureDebugModal.vue): Developer debugging and teleportation modal.
- [`AdventureInventoryModal.vue`](./AdventureInventoryModal.vue): Adventure inventory and item inspection modal.
- [`AdventureLocationHud.vue`](../../../src/components/adventure/AdventureLocationHud.vue): Promoted bottom location/hunt dock now owned by `src/components/adventure/`.
- [`AdventureOrbitNav.vue`](../../../src/components/adventure/AdventureOrbitNav.vue): Promoted fixed orbital directional plates now owned by `src/components/adventure/`.
- [`AdventureMapSelector.vue`](./AdventureMapSelector.vue): Header map switcher for active Continent Studio maps, saved profiles, canonical Kanto/Johto presets, and JSON imports.
- [`AdventureWorldCanvas.vue`](./AdventureWorldCanvas.vue): One-way Continent Studio wrapper delegating to `src/components/adventure/AdventureWorldCanvas.vue` (32px/tile GBA world renderer backed by `ChunkedMapViewportEngine` with SVG GPS previews, compact POI pins, clickable building hotspots, Red + companion token, and `onDeactivated` VRAM disposal).

## Work Guidance

- Keep UI styling self-contained or inherit from the suite theme.

## Verification

- `npm run auditor:dox-integrity`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
