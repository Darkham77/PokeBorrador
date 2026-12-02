# Purpose

This directory provides interactive adventure modal dialogs and overlays for Kanto exploration prototyping.

## Ownership

Game Prototyping / Adventure Suite.

## Local Contracts

- Modules here are local to `test_aventura` and decoupled from production modals.
- All interactive controls must specify descriptive HTML ID attributes.

## Key Files

- [`AdventureDebugModal.vue`](./AdventureDebugModal.vue): Developer debugging and teleportation modal.
- [`AdventureInventoryModal.vue`](./AdventureInventoryModal.vue): Adventure inventory and item inspection modal.
- [`AdventureLocationHud.vue`](./AdventureLocationHud.vue): Compact bottom HUD displaying current zone details, Explore action, building shortcuts, and directional adjacent route chips.
- [`AdventureMapSelector.vue`](./AdventureMapSelector.vue): Header map switcher for active Continent Studio maps, saved profiles, canonical Kanto/Johto presets, and JSON imports.
- [`AdventureModal.vue`](./AdventureModal.vue): Main adventure exploration interface container and orchestration modal.
- [`AdventureWorldCanvas.vue`](./AdventureWorldCanvas.vue): Full-viewport 32px/tile GBA world renderer backed by `ChunkedMapViewportEngine` with SVG GPS previews, compact POI pins, clickable building hotspots, Red + companion token, and `onDeactivated` VRAM disposal.

## Work Guidance

- Keep UI styling self-contained or inherit from the suite theme.

## Verification

- `npm run auditor:dox-integrity`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
