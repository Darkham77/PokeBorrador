# Purpose

Canonical TypeScript domain contracts for the promoted official Kanto 2D runtime map.

## Ownership

World Exploration & Map Integration Team.

## Local Contracts

- All Kanto-specific progression IDs (`AdventureNodeId`, `AdventureHmId`, `KantoKeyItemId`, `KantoStoryFlagId`) are strict English `as const` unions scoped to Kanto in [`adventure.ts`](./adventure.ts).
- Pluggable multi-region world package contracts (`RegionPackage`, `HydratedRegionRuntime`, `InterRegionLink`, `RegionGateRule`, 12-bit `REGION_NAV_FLAGS`, and shared `test_aventura` domain tuples) live in [`regionPackage.ts`](./regionPackage.ts) using nominal `Brand` IDs and `DisplayText` from `@francogp/auditor`.
- `AdventurePlayerPort` exposes read-only reactive state and semantic callbacks only; sandbox debug mutators belong strictly inside `test_aventura/`.
- `DayPhase` is imported canonically from `src/types/system/time.ts`.

## Key Files

- [`adventure.ts`](./adventure.ts): Kanto-only node, gate, building hotspot, and read-only `AdventurePlayerPort` contracts.
- [`adventurePlayerAdapter.ts`](./adventurePlayerAdapter.ts): `AdventurePlayerAdapter`, `AdventureLandMountId`, and `AdventureFishingRodTier` runtime adapter contracts.
- [`continentAdventureTypes.ts`](./continentAdventureTypes.ts): World navigation graph, planned routes, compiled travel legs, building hotspots, wild-hunt contracts, and per-node `territoryFlagTile` / `mapRouteIdOverride` authoring overrides.
- [`poiMarkerTypes.ts`](./poiMarkerTypes.ts): POI marker badge and quest beacon (`!`) display contracts.
- [`poiTypes.ts`](./poiTypes.ts): Canonical POI node, route edge, settlement building, travel terrain contracts, and studio overrides (`territoryFlagTile`, `roleOverride`, `mapRouteIdOverride`).
- [`regionPackage.ts`](./regionPackage.ts): Pluggable JSON-serializable `RegionPackage` contract (including optional `RegionNode.territoryFlagTile`), hydrated $O(1)$ runtime types, world-placement coordinates, and inter-region link contracts.
- [`routeGateTypes.ts`](./routeGateTypes.ts): HM/badge/key-item/story-flag/time-of-day route gate catalog and evaluation contracts.
- [`worldRuntimeTypes.ts`](./worldRuntimeTypes.ts): Pure `AdventureCanvasWorldSource`, `KantoViewWorldRuntime`, `ViewportCameraState`, and `OfficialZoneGrid` runtime interfaces.

## Work Guidance

- Keep all world domain contracts pure, strict English unions, and free of runtime logic.

## Verification

- `npm run auditor`
- `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
