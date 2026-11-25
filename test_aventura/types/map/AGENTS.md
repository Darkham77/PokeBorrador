# Purpose

TypeScript type definitions and domain contracts for the Poké Vicio map engine, world exploration, and map lenses.

## Ownership

Frontend Engineers / Map Systems Architects.

## Local Contracts

- Strict adherence to Domain-Type-First governance.
- Union types derived from canonical arrays (`as const`).
- Provide type guards (`isMapLens`) and fail-loud assertions (`requireMapLens`).
- Zero-any, zero-unknown casts, and zero runtime fallbacks.

### Reference Manuals

- [src/types/AGENTS.md](../AGENTS.md): TypeScript contracts, domain governance, and zero-any mandates.

## Key Files

- [`adventureWorldTypes.ts`](./adventureWorldTypes.ts): Module implementation.
- [`autotileHealingTypes.ts`](./autotileHealingTypes.ts): Strict domain contracts and data models for autotile healing brush engine.
- [`autotileStudioTypes.ts`](./autotileStudioTypes.ts): Module implementation.
- [`continentBrushTypes.ts`](./continentBrushTypes.ts): Strict domain contracts for creative brush modes/targets, `DirtyRectHistoryDelta` snapshots, eyedropper samples, and sparse manual edit patches.
- [`continentTypes.ts`](./continentTypes.ts): Module implementation.
- [`kantoGridModel.ts`](./kantoGridModel.ts): Grid coordinates and spatial model contracts for Kanto regional map.
- [`kantoTileEngineTypes.ts`](./kantoTileEngineTypes.ts): Canonical type contracts and interfaces for Kanto tile rendering, autotile layouts, and prefabs.
- [`mapLenses.ts`](./mapLenses.ts): Module implementation.
- [`poiTypes.ts`](./poiTypes.ts): POI nodes, gateways, urban layout contracts, and composable `UrbanGenome` domain unions (`UrbanFloorStyle`, `UrbanPerimeterFrame`, `UrbanGardenFocus`, `UrbanFenceStyle`, `UrbanPerimeterWallStyle`).
- [`pokemonGraphTypes.ts`](./pokemonGraphTypes.ts): Module implementation.
- [`proceduralMapTypes.ts`](./proceduralMapTypes.ts): Canonical type contracts for procedural map generation, tiles, layers, collision matrices, spawns, and warps.

## Work Guidance

- Define domain contracts for map layers, perspective lenses (`adventure`, `war`, `pokedex`), waypoint nodes, and routing states.

## Verification

- `npm run auditor:type-check` must pass with 0 errors.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
