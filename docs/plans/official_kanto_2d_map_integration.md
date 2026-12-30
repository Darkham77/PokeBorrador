# Official Kanto 2D Runtime Map Integration

- **Author:** Rodrigo Amarante
- **Status:** Approved
- **Date:** 2026-12-21

---

## Overview

This document defines the architecture and phased migration plan to promote the official Kanto 2D map runtime from the hermetic `test_aventura/` sandbox into `src/` and `public/assets/`. It connects the 2D Kanto map to live game state (Pinia stores, battles, Pokémon Center, shops, Daycare, gyms, League modal, weather, day cycle, Rocket extortion, Official Route, and faction war dominance) while coexisting behind a feature flag with the current `MapGrid` / `MapCard` view until verification is complete.

## The Problem

1. **Disjointed world exploration:** The production game renders Kanto as a flat grid of `MapCard` tiles (`src/components/map/MapGrid.vue`). A working 2D tile-based Kanto map exists inside `test_aventura/`, but it lives behind a hermetic sandbox boundary (`test_aventura/AGENTS.md`) and reads fake local state (`createSandboxAdventurePlayerAdapter`).
2. **Tight coupling to studio tooling:** `test_aventura/views/KantoAdventureView.vue` (2,334 lines) and `test_aventura/components/adventure/AdventureWorldCanvas.vue` (2,236 lines) directly import `useRegionalContinentStudioStore` (2,450 lines), which transitively pulls in map editors, autotile defect scanners, procedural generators, and Johto assets.
3. **Incompatible identifiers and assets:** Prototype files use Spanish HM/item/flag IDs, mix in Johto-only entries, use `DisplayText` as node IDs, and hardcode `/test_aventura/...` asset paths. Meanwhile, `src/data/world/map-assets.ts` leaks 10 `/test_aventura/imagenes/*_FRLG.png` URLs, and `src/logic/services/assetService.ts:311-319` still carries a `/test_aventura/` passthrough bypass.
4. **No durable player position:** `GameState.map` only stores `{ currentMap, region, lastNavigateAt }`, defaulting `currentMap` to `'route1'` in `src/stores/gameInitialState.ts:26`, `src/logic/auth/saveSerializer.ts:17`, and `src/stores/map.ts:25`. It does not track an adventure node ID or start players at Pallet Town.
5. **Existing boundary breach:** `src/views/adventure/AdventureTestView.vue` (registered on `/test-aventura` in `src/router/index.ts:53-59`) already imports `../../../test_aventura/logic/adventure/kantoGraph.ts`.

## Goals

- **G1 - Static Kanto Runtime Promotion:** Pre-bake the official Kanto map graph, navigation grid, tile semantics, and building hotspots into a static artifact and promote only pure runtime consumers and referenced Kanto assets (converted to `.webp` or resolved through explicit `.png` support) into `src/` and `public/assets/`.
- **G2 - Strict Kanto-Only English Contracts:** Define canonical `as const` English unions for `AdventureNodeId` (with a total `O(1)` lookup to `MapRouteId | null`), `AdventureHmId`, `KantoKeyItemId`, and `KantoStoryFlagId`, stripping all Johto entries and removing `DisplayText` as an ID type.
- **G3 - Decoupled Read-Only Port:** Expose a read-only `AdventurePlayerPort` consumed by the 2D Kanto runtime and returned by `useProductionAdventureAdapter()` in `src/`, eliminating sandbox cheat mutators and direct `safeStorage` writes from production.
- **G4 - Durable Position Persistence:** Start new players (and unmigrated saves) at Pallet Town (`pallet` / `pallet_town`), persist `adventureNodeId` inside the existing `game_saves.save_data` JSON payload via `saveSerializer.ts` + 2-tier `SaveCoordinator` (zero SQL schema migration required), and keep `gameStore.state.map.currentMap` set to a valid `MapRouteId` so rollback to `MapGrid` stays valid.
- **G5 - Decoupled MMO HUD Overlays:** Present weather, `DayPhase`, Rocket extortion, Official Route, and faction war dominance/guardians as sibling HUD pills (`MmoWorldHudPills.vue`) alongside `AdventureLocationHud.vue` (888 lines).
- **G6 - Safe Coexistence & Cutover:** Gate the 2D Kanto view behind `ENABLE_KANTO_2D_MAP` inside `MapView.vue`, sharing pre-navigation confirmation guards with `MapGrid` until all user journeys pass verification.

## Non-Goals

- Promoting `RegionalContinentStudioView`, `AutotileStudioView`, `AssetAtlasInspectorView`, `continentStudioStore`, procedural continent generators, or autotiling engines into `src/`.
- Promoting Johto maps, Johto key items, or Johto story flags.
- Implementing the quests, NPCs, or shops that grant HMs, key items, and story flags (covered in a dedicated follow-up plan).
- Deleting `MapGrid` / `MapCard` or `AdventureTestView.vue` during Slices 1-4 (deletion happens only in Slice 5 after verification).
- Persisting raw sub-tile pixel coordinates on every movement step.
- Adding dedicated SQL columns for adventure node position (stored inside the existing `save_data` JSON blob).

## Critical User Journeys (CUJs)

### CUJ 1: First-Time Load & Pallet Town Spawn

- **Given**: A player enters the game with `ENABLE_KANTO_2D_MAP = true` and no prior `adventureNodeId` persisted.
- **When**: The Map tab loads.
- **Then**: The player spawns at Pallet Town (`AdventureNodeId: 'pallet'`, `MapRouteId: 'pallet_town'`), the 2D map canvas and `AdventureLocationHud.vue` render using `public/assets/` URLs resolved via `getAssetUrl`, and zero imports or network requests reference `/test_aventura/`.

### CUJ 2: Travel, Position Persistence & Reload Continuity

- **Given**: A player starts at Pallet Town (`'pallet'`) and travels north to Route 1 (`'route1'`) and Viridian City (`'viridian'`).
- **When**: The player reloads the page (offline SQLite or online Supabase) or switches devices (online Supabase only; offline SQLite is device-local).
- **Then**: The player spawns directly in Viridian City (`'viridian'`), and `gameStore.state.map.currentMap` matches `'viridian_city'` without triggering per-step DB writes.

### CUJ 3: Shared MMO Guards & Building Interactions

- **Given**: The player stands on a route or city in the 2D Kanto map.
- **When**: The player triggers exploration, wild hunt, fishing, archaeology, a Pokémon Center, a shop, a gym, or the League hub (`modalStore.open('IndigoPlateau')`).
- **Then**: The same canonical modals and pre-navigation guards (Rocket extortion, Official Route, `IndigoPlateau` modal) fire as in `MapGrid`, and sibling HUD pills display live weather, `DayPhase`, dominance, and guardian status.

### CUJ 4: Safe Feature-Flag Rollback to `MapGrid`

- **Given**: The player moved across several nodes in the 2D Kanto map, including nodes that have no standalone `MapRouteId` (`null` entries).
- **When**: `ENABLE_KANTO_2D_MAP` is set to `false` to roll back to `MapGrid`.
- **Then**: `MapGrid` renders cleanly using the last valid `MapRouteId` retained in `gameStore.state.map.currentMap` with zero save errors or `requireMapRouteId` throws.

## Technical Plan (Architecture)

The architecture separates **build-time world baking** (stays in `test_aventura/`), **pure runtime consumption** (promoted into `src/logic/adventure/`), **read-only host state injection** (`AdventurePlayerPort` via `useProductionAdventureAdapter`), and **UI presentation** (lazy-loaded 2D viewport + sibling MMO HUD pills).

```text
+-----------------------------------------------------------------------+
| BUILD-TIME (historical Slice 1; retired in Phase 2 in favor of RegionPackage) |
|   officialKantoMetadata + officialKantoWorld -> bake script           |
|   outputs (historical; superseded by RegionPackage):                  |
|     1. baked Kanto JSON (nodes, edges, navGrid)                       |
|     2. public/assets/world/kanto/* (referenced Kanto sprites + cities)|
+----------------------------------+------------------------------------+
                                   | static JSON + getAssetUrl()
                                   v
+-----------------------------------------------------------------------+
| PRODUCTION RUNTIME (src/)                                             |
|                                                                       |
|  MapView.vue (feature flag: ENABLE_KANTO_2D_MAP)                      |
|   ├── Shared pre-navigation guard (mapNavigationGuard.ts)             |
|   ├── [flag OFF] MapGrid.vue / MapCard.vue  <-- rollback surface      |
|   └── [flag ON]  KantoMapRuntimeView.vue (lazy-loaded)                |
|         ├── AdventureWorldCanvas.vue (read-only baked world prop)     |
|         ├── AdventureLocationHud.vue (orbit plates + dock + buildings)|
|         └── MmoWorldHudPills.vue (weather, DayPhase, extortion,       |
|               Official Route, war winners, daily guardian captures)   |
|                                                                       |
|  AdventurePlayerPort (read-only interface)                            |
|   └── useProductionAdventureAdapter()                                 |
|         ├── gameStore (team, money, badges, tickets,                  |
|         │     dailyGuardianCaptures, map.currentMap, adventureNodeId) |
|         ├── mapStore (currentCycle DayPhase, currentWeather,          |
|         │     mapWinners)                                             |
|         └── modalStore (open('IndigoPlateau'), Confirm, etc.)         |
|                                                                       |
|  Persistence (SSoT: saveSerializer.ts + DBRouter, JSON save_data)     |
|   └── GameState.map = { currentMap, region, lastNavigateAt,           |
|         adventureNodeId? }  (flushed on semantic checkpoints only)    |
+-----------------------------------------------------------------------+
```

### 1. Canonical Kanto-Only Domain Contracts

- **`AdventureNodeId`** (`as const` tuple/union in `src/types/world/adventure.ts`): replaces `DisplayText` across all runtime nodes, edges, and hotspots. Uses the canonical short Kanto prototype node keys (`'pallet'`, `'viridian'`, `'route1'`, `'digletts_cave'`, etc.).
- **Total `O(1)` Lookup Table (Not Bijective):** `ADVENTURE_NODE_TO_MAP_ROUTE: Readonly<Record<AdventureNodeId, MapRouteId | null>>` maps each `AdventureNodeId` to its corresponding `MapRouteId` (`'pallet'` -> `'pallet_town'`, `'viridian'` -> `'viridian_city'`, `'digletts_cave'` -> `'diglett_cave'`), or `null` for transitional connector/interior nodes without a `MapCard` entry.
  - **Null-node sync rule:** On arrival at a node whose mapped value is non-null, update both `map.adventureNodeId` and `map.currentMap`. On arrival at a `null`-mapped node, update `map.adventureNodeId` and **retain the previous valid `map.currentMap`** so `useMapStore.currentMap` (`requireMapRouteId`) never throws.
- **Kanto-Only Gates (English IDs):** `AdventureHmId` (`cut`, `surf`, `strength`, `flash`, `fly`, `bicycle`), `KantoKeyItemId` (`fishing_rod`, `pokeflute`, `ss_anne_ticket`, `silph_scope`, `safari_pass`, `secret_key`, `card_key`), `KantoStoryFlagId` (`snorlax_awake`, `saffron_guard_drink`, `pokemon_tower_cleared`, `silph_co_cleared`, `league_unlocked`). Legacy Spanish prototype Johto IDs (`regadera`, `pocion_secreta`, `ticket_ss_aqua`, `tarjeta_radio`, `campeon_johto`, etc.) are excluded.
- **Shared `DayPhase` & Timezone:** Import `DayPhase` canonically from `src/types/system/time.ts` (re-exported by `src/logic/utils/timeUtils.ts`) and evaluate clock boundaries using `GAME_TIMEZONE` from `src/logic/utils/timeUtils.ts` instead of `RouteGateDayPhase`.

### 2. Pre-Baked World Data & Asset Pipeline

- An offline Node script (originally `bake_official_kanto`, later retired in Phase 2 in favor of [regionPackage.ts](../../src/types/world/regionPackage.ts)) reads the official Kanto output inside `test_aventura/` and emits:
  - Baked Kanto JSON (originally `kantoWorldBaked`, superseded in Phase 2 by `RegionPackage`): frozen nodes, edges, building hotspots, tile semantics, and navigation grid serialized as a base64-encoded `Uint16Array` bitmask.
  - An explicit Kanto-only allowlist of images converted to `.webp` (or explicitly typed `.png` entries) copied into `public/assets/world/kanto/` (including `kanto_full_official`, the 10 city images moved out of `test_aventura/imagenes/`, and trainer `walk`/`bike`/`surf` sheets).
- In `src/logic/services/assetService.ts`:
  - Remove the hardcoded `/test_aventura/` and `/test aventura/` passthrough bypass (`assetService.ts:311-319`) once `src/data/world/map-assets.ts` drops all `/test_aventura/` URLs.
  - Because `getAssetUrl` strips `.png` and forces `.webp` (`assetService.ts:328-331`), convert baked Kanto raster assets to `.webp` inside `bake_official_kanto.ts` (or register an explicit `.png` resolver overload for `ASSET_TYPES.WORLD_KANTO`). Preferred default: convert to `.webp` during bake to stay aligned with `assetService.ts` and shrink payload size.
- `KantoMapRuntimeView.vue` and the baked world payload (now superseded by `RegionPackage`) are loaded dynamically (`defineAsyncComponent` / dynamic `import()`) so main app TTI/LCP and PWA precache budgets remain bounded.

### 3. Feature Flag (`ENABLE_KANTO_2D_MAP`)

- Defined in `src/data/system/constants.ts` as a boolean derived from `import.meta.env.VITE_KANTO_2D_MAP === 'true'` (default `false` in production builds until Slice 5 cutover, overridable via `.env.local` for dev/QA).

### 4. Read-Only `AdventurePlayerPort` & Production Adapter

- Split the prototype `AdventurePlayerAdapter` into:
  - **`AdventurePlayerPort`** (read-only `ComputedRef`/`Ref` state + semantic callbacks: `onExploreZone`, `onWildHuntEncounter`, `onBuildingInteract`, `onNodeArrived`).
  - **`SandboxDebugMutators`** (remains strictly inside `test_aventura/` — exposes `setInventoryFlag`, `setBadgeCount`, `toggleKeyItem`, `toggleStoryFlag`).
- `useProductionAdventureAdapter()` reads live state exclusively via verified store owners:
  - `badges`, `team`, `money`, `tickets`, `dailyGuardianCaptures`, `map` from `useGameStore`.
  - `currentCycle` (`DayPhase`), `currentWeather` (live weather, not forced-only `globalWeather`), `mapWinners` from `useMapStore`.
  - Modal opening (`IndigoPlateau`, `Confirm`, Center, Shop, Daycare) via `useModalStore`.
- Adds in-flight re-entrancy guards on travel/hunt callbacks, GSAP teardown on modal open/battle start/tab switch, and structured `logger` diagnostics (zero silent `catch {}` blocks, zero direct `safeStorage` writes).

### 5. Minimal Durable Position Persistence (JSON `save_data`, Zero SQL Migration)

- `game_saves.save_data` is already an opaque JSON blob in both SQLite and Supabase (`src/logic/db/schema.ts:14`). Slice 2 stores `adventureNodeId?: AdventureNodeId` inside `GameState.map` — **no SQL migration is required**.
- Update all three `'route1'` defaults to `'pallet_town'`:
  - `src/stores/gameInitialState.ts:26`
  - `src/logic/auth/saveSerializer.ts:17` (`serializeMapData`) and line `332` (`serializeSessionState` closed return type)
  - `src/stores/map.ts:25` (`useMapStore.currentMap`)
- Add `adventureNodeId: optional(string())` (validated against `isAdventureNodeId` with logged fallback to `'pallet'`) in `src/logic/validation/schemas.ts:144-150`. Note: `AssertSaveSchemaParity` (`schemas.ts:284-288`) only checks top-level keys, so unit tests in `system_save_and_persistence_suite.spec.ts` must explicitly verify nested `map.adventureNodeId` round-trip serialization.
- Flush updates via `gameStore.scheduleSave()` on semantic checkpoints only (node arrival, battle end, modal open, `pagehide`) — never per tile step.

### 6. Shared Pre-Navigation Guards & Sibling MMO HUD

- Extract navigation gating from `src/views/game/MapView.vue:44-138` into `src/logic/map/mapNavigationGuard.ts` returning a discriminated action union (`navigate` | `open_gym_tab` | `open_league_hub` | `confirm_rocket_extortion` | `confirm_official_route` | `blocked_modal_open`) so side effects stay in the caller.
- Reconcile the existing Official Route duration mismatch explicitly: `OFFICIAL_ROUTE_DURATION_MIN = 30` (active bonus) vs `OFFICIAL_ROUTE_COOLDOWN_HOURS = 24` (re-selection cooldown) per `src/logic/map/mapCardHelper.ts:77-78` (fixing `MapView.vue:103` vs `MapGrid.vue:21`).
- Keep `test_aventura/components/adventure/AdventureLocationHud.vue` focused on 4-way orbiting travel plates, local dock actions, and building shortcuts.
- Render weather (`mapStore.currentWeather`), `DayPhase`, Rocket extortion, Official Route, `mapStore.mapWinners`, and `gameStore.dailyGuardianCaptures` inside `MmoWorldHudPills.vue` (removed orphan) (collapsed compactly below `640px`, explicit `--z-*` tokens).

### 7. Route Gates & Deferred-Gate Override (Slice 4)

- When Slice 4 lands, `routeGateEvaluator.ts` runs using canonical English Kanto IDs and removes the legacy Spanish `pokeflauta`/`Flauta` dual-source shortcut (`test_aventura/logic/adventure/routeGateEvaluator.ts:41`).
- **Committed policy:** `ENFORCE_DEFERRED_KANTO_GATES` (`src/data/world/deferredKantoGates.ts`, derived from `import.meta.env.VITE_ENFORCE_DEFERRED_GATES === 'true'`, default `false`) governs gates whose acquisition quest does not yet exist in `src/`. When `false`, entries in `DEFERRED_KANTO_GATES` evaluate as open with a dev-only indicator (`import.meta.env.DEV`). A BFS unit test verifies zero unreachable Kanto nodes under default config.

## Alternatives Considered

### Alternative A: Direct Copy of `KantoAdventureView.vue` + `continentStudioStore.ts`

- **Pros**: Shortest initial copy step; preserves identical sandbox behavior immediately.
- **Cons**: `continentStudioStore.ts` (2,450 lines) transitively pulls in editors, autotilers, workers, and generators, breaking `test_aventura/AGENTS.md` and bundle budgets.
- **Reason for Rejection**: Architecture review — violates hermetic sandbox boundary.

### Alternative B: Copy All of `test_aventura/assets/canon/` into `public/assets/`

- **Pros**: Avoids building a Kanto-only allowlist.
- **Cons**: Ships Johto and studio-only tiles, inflating CDN egress and PWA precache size.
- **Reason for Rejection**: Author decision — only official Kanto runtime assets belong in `public/assets/`.

### Alternative C: Immediate Cutover (Delete `MapGrid` / `MapCard` in Slice 1)

- **Pros**: Eliminates dual-UI coexistence immediately.
- **Cons**: Leaves no fallback if building shortcuts, hunts, or mobile layouts fail verification.
- **Reason for Rejection**: Author decision — keep `MapGrid` behind `ENABLE_KANTO_2D_MAP` until verified.

### Alternative D: Persist Raw Sub-Tile `(x, y)` Coordinates on Every Step

- **Pros**: Restores exact pixel position mid-route.
- **Cons**: Causes write amplification in `SaveCoordinator` and ties saves to pixel tile coordinates.
- **Reason for Rejection**: Architecture review — persist quantized `adventureNodeId` on semantic checkpoints only.

### Alternative E: Implement Full HM/Key-Item Acquisition Quests Inside Map Promotion

- **Pros**: Removes need for `DEFERRED_KANTO_GATES`.
- **Cons**: Couples map migration with NPC scripting and economy balancing, stalling rollout.
- **Reason for Rejection**: Author decision — deferred to a dedicated follow-up quest plan.

---

## Non-Functional Requirements

- **Performance & Bundle Budget:** `KantoMapRuntimeView.vue` and the baked world payload MUST be lazy-loaded. `kanto_full_official` and trainer sprite sheets MUST be served statically from `public/assets/world/kanto/`, never inlined into JS chunks.
- **Rollout & Rollback:** Controlled by `ENABLE_KANTO_2D_MAP` (`VITE_KANTO_2D_MAP`). Disabling it immediately restores `MapGrid` using the last valid `gameStore.state.map.currentMap`.
- **Observability:** Log invalid/missing node IDs, pallet fallback hydrations, gate blocks, and `currentMap` vs `adventureNodeId` mismatches via structured `logger` (zero silent `catch {}`).

---

## Detailed Implementation Plan

### Slice 1 - Pre-Bake & Pure Runtime Core (Zero DB Migration)

#### 1. Official Kanto Bake Script (Create) & `package.json` (Modify)

- **Proposed Changes**: Add `world:bake-kanto` script (retired in Phase 2 in favor of `RegionPackage`) reading official Kanto data inside `test_aventura/`, writing baked JSON (base64 `Uint16Array` nav grid), and converting/copying only referenced Kanto images to `.webp` under `public/assets/world/kanto/`.

#### 2. `src/types/world/adventure.ts` (Create)

- **Proposed Changes**: Define Kanto-only `as const` unions (`AdventureNodeId`, `AdventureHmId`, `KantoKeyItemId`, `KantoStoryFlagId`) and read-only `AdventurePlayerPort` interface (explicit `Ref`/`ComputedRef` fields + action callback signatures). (Initial `BakedKantoWorld` schema was later replaced in Phase 2 by `RegionPackage` in `src/types/world/regionPackage.ts`). Import `DayPhase` from `src/types/system/time.ts`.

#### 3. `src/data/world/adventureNodeMap.ts` (Create)

- **Proposed Changes**: Total `O(1)` lookup `ADVENTURE_NODE_TO_MAP_ROUTE: Readonly<Record<AdventureNodeId, MapRouteId | null>>`, reverse helper, and `isAdventureNodeId` guard.

#### 4. `src/logic/services/assetService.ts`, `src/data/world/map-assets.ts`, `src/data/system/constants.ts` (Modify)

- **Proposed Changes**: Add `ASSET_TYPES.WORLD_KANTO` resolver overload, remove `/test_aventura/` passthrough bypass (`assetService.ts:311-319`), replace all 10 `/test_aventura/imagenes/*_FRLG.png` leaks in `map-assets.ts`, and export `ENABLE_KANTO_2D_MAP`.

#### 5. `src/logic/adventure/` pure runtime modules (Create + `AGENTS.md`)

- **Proposed Changes**: Promote decoupled runtime consumers without `continentStudioStore` imports: `adventurePathfinding.ts`, `playerSpriteAnimator.ts`, `hudOrbitPosition.ts`, `offscreenPlayerPointer.ts`, `poiLabelScale.ts`, and `chunkedMapViewportEngine.ts`.

#### 6. `src/composables/adventure/useProductionAdventureAdapter.ts` (Create)

- **Proposed Changes**: Implements `AdventurePlayerPort` using `useGameStore`, `useMapStore`, and `useModalStore` (`storeToRefs`), with in-flight re-entrancy guards, GSAP teardown, and structured `logger` calls.

#### 7. Planned `AdventureWorldCanvas.vue`, `AdventureLocationHud.vue`, `KantoMapRuntimeView.vue` (Create) & `src/views/game/MapView.vue` (Modify)

- **Proposed Changes**: Decouple canvas/HUD from `continentStudioStore` to accept baked world props and `AdventurePlayerPort`. Mount `KantoMapRuntimeView.vue` lazily in `MapView.vue` behind `ENABLE_KANTO_2D_MAP`, retaining `MapGrid.vue` as rollback surface.

### Slice 2 - Canonical Position Persistence (JSON `save_data`)

#### 8. `src/types/system/game.ts`, `src/stores/gameInitialState.ts`, `src/stores/map.ts`, `src/logic/auth/saveSerializer.ts`, `src/logic/validation/schemas.ts` (Modify)

- **Proposed Changes**: Add `adventureNodeId?: AdventureNodeId` to `GameState.map`, `serializeMapData()`, `serializeSessionState()` return type (`:332`), and `saveDataSchema.map`. Change all three `'route1'` defaults to `'pallet_town'`. Persist on semantic checkpoints only via `gameStore.scheduleSave()`; retain previous valid `map.currentMap` on `null`-mapped nodes.

### Slice 3 - Shared Pre-Navigation Guards & Sibling MMO HUD Pills

#### 9. `src/logic/map/mapNavigationGuard.ts` (Create) & `src/views/game/MapView.vue` (Modify)

- **Proposed Changes**: Pure guard returning a discriminated action union (`navigate`, `open_gym_tab`, `open_league_hub`, `confirm_rocket_extortion`, `confirm_official_route`, `blocked_modal_open`), reconciling Official Route 30m active vs 24h cooldown constants (`mapCardHelper.ts:77-78`).

#### 10. `MmoWorldHudPills.vue` (removed orphan) (Create)

- **Proposed Changes**: Displays `mapStore.currentWeather`, `DayPhase` (`GAME_TIMEZONE`), Rocket extortion, Official Route, `mapStore.mapWinners`, and `gameStore.dailyGuardianCaptures` with explicit `--z-*` tokens and `<640px` compact collapse.

### Slice 4 - Route Gates & Reachability Invariant

#### 11. `src/logic/adventure/routeGateEvaluator.ts` & `src/data/world/deferredKantoGates.ts` (Create)

- **Proposed Changes**: Canonical English Kanto gate evaluator (removing `pokeflauta`/`Flauta` shortcut from `test_aventura/logic/adventure/routeGateEvaluator.ts:41`) + `DEFERRED_KANTO_GATES` manifest and `ENFORCE_DEFERRED_KANTO_GATES` env flag (default `false`).

### Slice 5 - Cleanup & Cutover

#### 12. `src/components/map/MapGrid.vue`, `src/components/map/MapCard.vue`, `src/views/adventure/AdventureTestView.vue`, `src/router/index.ts` (Remove / Modify after verification)

- **Proposed Changes**: Remove legacy card grid and `AdventureTestView.vue` plus its `/test-aventura` route entry in `src/router/index.ts:53-59` once Slices 1-4 pass verification.

### Verification Plan

- **Unit Tests:**
  - `tests/unit/world/adventureNodeMap.test.ts`: exhaustive `AdventureNodeId` -> `MapRouteId | null` coverage, zero Johto leakage, and `null`-node retention of previous `currentMap`.
  - `tests/unit/world/kantoReachability.test.ts`: BFS reachability confirming zero unreachable Kanto nodes under `DEFERRED_KANTO_GATES` (both flag `false` and `true` modes).
  - `tests/unit/world/mapNavigationGuard.test.ts`: extortion, Official Route (30m active / 24h cooldown), Gym tab, `IndigoPlateau`, and modal-open blocking.
  - `tests/unit/system/system_save_and_persistence_suite.spec.ts`: nested `map.adventureNodeId` round-trip serialization, Pallet Town default, and zero per-step DB write amplification.
- **Static Analysis & Build:** `npm run auditor` (confirm zero `test_aventura/` imports in `src/`, clean `oxlint`/`stylelint`/`dox-integrity`) and `vp build` (confirm world JSON and `kanto_full_official` are not inlined into main chunk).
- **Live Browser QA:** Verify Pallet Town spawn, Route 1 -> Viridian travel, reload persistence, MMO HUD pills, building modals, and `ENABLE_KANTO_2D_MAP` rollback on `https://localhost:5173` (or active dev server URL) with 0 console errors and screenshots.
- **Dual-DB Tests (with Docker):** `npm run test` (ensuring existing persistence suites stay green with `'pallet_town'` default).
