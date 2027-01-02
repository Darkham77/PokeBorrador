# Purpose

Manage the logic and assets of unit.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- **Default Node Environment & Explicit JSDOM Directive**: `tests/unit/` runs with `environment: 'node'` by default to eliminate JSDOM CPU overhead for pure math and logic tests. Any file that mounts Vue components (`mount`, `shallowMount`), tests Vue templates, or accesses `window`, `document`, or browser APIs MUST explicitly declare `// @vitest-environment jsdom` at line 1.
- **Prohibition on Heavy Node CLI & DB Migrations**: `tests/unit/` is strictly for frontend unit testing. Tests parsing full production backup JSON files, executing 84 database migrations, or running Node CLI scripts belong strictly in `tests/node/system/`.
- **Global Stub Lifecycle Cleanup**: Any test using `vi.stubGlobal()` (e.g. `Worker`, `localStorage`) MUST register `afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); })` to prevent cross-suite contamination.
- **Resilient Seasonal & Temporal Test Assertions Mandate**: Unit tests validating calendar-dependent features (e.g. ranked PvP monthly themes, seasonal rewards, time-gated events) MUST derive the expected theme dynamically via canonical calculation helpers (`getSeasonalThemeForMonth(Temporal.Now.zonedDateTimeISO(GAME_TIMEZONE).month)`) or test with parameterized temporal mocks. Hardcoding a static month or seasonal theme name in assertions is strictly forbidden, as it causes automated test regressions when the calendar month rolls over.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- [auth/](./auth/AGENTS.md): Domain module documentation for auth.
- [audio/](./audio/AGENTS.md): Unit tests for the audio Pinia store and BGM player.
- [battle/](./battle/AGENTS.md): Domain module documentation for battle.
- [breeding/](./breeding/AGENTS.md): Unit tests for the guided MMO breeding planner.
- [components/](./components/AGENTS.md): Domain module documentation for components.
- [composables/](./composables/AGENTS.md): Domain module documentation for composables.
- [data/](./data/AGENTS.md): Domain module documentation for data catalogs and O(1) dictionaries.
- [debug/](./debug/AGENTS.md): Domain module documentation for debug.
- [dev/](./dev/AGENTS.md): Domain module documentation for dev tool unit tests.
- [encounters/](./encounters/AGENTS.md): Domain module documentation for encounters.
- [events/](./events/AGENTS.md): Domain module documentation for events.
- [inventory/](./inventory/AGENTS.md): Domain module documentation for inventory.
- [items/](./items/AGENTS.md): Unit tests for healing consumables and item effects parity.
- [league/](./league/AGENTS.md): Unit tests for the Kanto Pokémon League engine and teams.
- [logic/](./logic/AGENTS.md): Unit tests for pure domain logic modules under `src/logic/`.
- [loaders/](./loaders/AGENTS.md): Domain module documentation for route data loaders.
- [maintenance/](./maintenance/AGENTS.md): Domain module documentation for maintenance.
- [market/](./market/AGENTS.md): Domain module documentation for market.
- [modals/](./modals/AGENTS.md): Domain module documentation for modals.
- [network/](./network/AGENTS.md): Domain module documentation for network.
- [player/](./player/AGENTS.md): Domain module documentation for player.
- [pokemon/](./pokemon/AGENTS.md): Domain module documentation for pokemon.
- [pvp/](./pvp/AGENTS.md): Domain module documentation for pvp.
- [quests/](./quests/AGENTS.md): Unit tests for daily login stamps, streaks, and atomic quests.
- [radio/](./radio/AGENTS.md): Unit tests for radio broadcast formatting, cooldown, and deduplication.
- [services/](./services/AGENTS.md): Domain module documentation for services.
- [stores/](./stores/AGENTS.md): Domain module documentation for Pinia stores.
- [system/](./system/AGENTS.md): Domain module documentation for system.
- [ui/](./ui/AGENTS.md): Unit tests for UI hotkeys and modal navigation.
- [views/](./views/AGENTS.md): Domain module documentation for views.
- [adventure/](./adventure/AGENTS.md): Unit test suites covering adventure engines, dungeon gauntlets, and Kanto progression mechanics.
- [auditors/](./auditors/AGENTS.md): Static and AST-level auditor regression tests for Vue templates and frontend contracts.
- [world/](./world/AGENTS.md): Domain module documentation for world.
