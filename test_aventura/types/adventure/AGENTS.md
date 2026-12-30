# Purpose

This directory defines Domain-Type-First contracts for navigating generated Continent Studio worlds inside Croquis Kanto (adventure graph, planned routes, GSAP travel legs, building hotspots, and per-map progress snapshots).

## Ownership

Game Prototyping / Adventure Suite.

## Local Contracts

- All finite domains MUST be declared as `as const` tuples and derived union types.
- Shared navigation/gate domain types and tuples are consumed one-way from `src/types/` (`@/types/world/regionPackage` and `@/types/system/time`), while sandbox-only adapter/quest/HM schemas remain isolated to `test_aventura`.
- **Prototype Export Collision Prevention**: Prototype types whose names collide with production schemas in `src/types/world/adventure.ts` (English IDs) use the `Continent*` prefix (`CONTINENT_ADVENTURE_HM_IDS`, `ContinentAdventureHmId`, `ContinentAdventureBuildingHotspot`, `ContinentAdventureHuntSurface`) to prevent `duplicate-export` errors in `fallow`.

## Key Files

- [`adventurePlayerAdapter.ts`](./adventurePlayerAdapter.ts): Re-exports `AdventurePlayerAdapter` from `@/types/world/adventurePlayerAdapter` and defines the sandbox-only `createSandboxAdventurePlayerAdapter` (`safeStorage`) implementation for Croquis Kanto.
- [`continentAdventureTypes.ts`](./continentAdventureTypes.ts): One-way re-export of `@/types/world/continentAdventureTypes` (adventure graph, waypoint travel plan, map selection, and building interaction event contracts).
- [`poiMarkerTypes.ts`](../../../src/types/world/poiMarkerTypes.ts): Promoted POI marker contracts for guardians, faction dominance flags, and class route overlays now owned by `src/types/world/`.
- [`routeGateTypes.ts`](./routeGateTypes.ts): One-way re-export of `@/types/world/routeGateTypes` (Domain-Type-First contracts and O(1) catalogs for composable route gate conditions).

## Work Guidance

- Keep building interaction payloads decoupled so future main-game integration can subscribe without altering sandbox views.

## Verification

- `npm run auditor:dox-integrity`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
