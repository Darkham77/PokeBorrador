# Purpose

Overworld adventure, map exploration, and pathfinding views.

## Ownership

Poké Vicio Development Team.

## Local Contracts

- Follow repository architecture, clean code standards, and strict domain typing.
- **One-Way Sandbox Decoupling**: Zero imports from `test_aventura/` (enforced by `tests/unit/world/kantoOfficialWorldLoader.spec.ts`); sandbox views under `test_aventura/` wrap promoted `src/` modules one-way.
- **SFC Script-Setup Type Separation**: Never export runtime types or interfaces from `<script setup>` blocks in `.vue` files; declare shared runtime event contracts under `src/types/world/`.
- **Faithful Read-Only Adapter Defaults**: Fallback read-only world adapters (`fallbackReadonlyAdapter`) MUST use `DEFAULT_PLAYER_SKIN_ID`, reflect true team health, and never synthesize debug state or side-effects.

## Key Files

- [`CroquisKantoEmbed.vue`](./CroquisKantoEmbed.vue): View host embedding `KantoAdventureView.vue` with `useOfficialKantoWorld()` and the production MMO HUD.
- [`KantoAdventureView.vue`](./KantoAdventureView.vue): Core 2D world adventure orchestrator driven by `KantoViewWorldRuntime` and optional sandbox slots.
- [`KantoMmoViewModal.vue`](./KantoMmoViewModal.vue): Modal host rendering `home`, `box`, `pokedex`, and `gyms` views over the Kanto 2D map.

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
