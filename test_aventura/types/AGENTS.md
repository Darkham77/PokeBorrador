# Purpose

This directory provides TypeScript contracts, data models, and type definitions for map data, procedural biomes, and editor states.

## Ownership

Game Prototyping / Adventure Suite.

## Local Contracts

- Sandbox-specific editor and procedural map types in this subtree remain scoped to `test_aventura/`, while shared world/time domain unions (`POI_TYPES`, `URBAN_BUILDING_TYPES`, `FISHING_OVERRIDE_MODES`, `ROUTE_GATE_CONDITION_KINDS`, `DAY_PHASES`, `SpriteFacingDirection`, `AdventureNodeRole`, `AdventureBuildingActionKind`, `RegionGateLogicMode`, `RegionGateScope`) are consumed one-way from `src/types/` (`@/types/world/regionPackage` and `@/types/system/time`).
- **No Renamed 1:1 Passthrough Type Aliases (`noRedundantAliases`)**: When migrating shared unions into `src/types/`, consume canonical identifiers directly (e.g., `DayPhase`, `RegionGateLogicMode`, `RegionGateScope`) or re-export identical names temporarily; never declare renamed 1:1 passthrough aliases.

## Key Files

(No top-level code files)

## Work Guidance

- Derive specific unions from canonical definitions where possible.

## Verification

- `npm run auditor:dox-integrity`

## Child DOX Index

- [adventure/AGENTS.md](./adventure/AGENTS.md): Domain contracts for generated continent adventure navigation and building hotspots.
- [map/AGENTS.md](./map/AGENTS.md): Continental, regional, and procedural map domain type contracts.
