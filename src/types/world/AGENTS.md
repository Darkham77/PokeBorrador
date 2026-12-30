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
- [`regionPackage.ts`](./regionPackage.ts): Pluggable JSON-serializable `RegionPackage` contract, hydrated $O(1)$ runtime types, world-placement coordinates, and inter-region link contracts.

## Work Guidance

- Keep all world domain contracts pure, strict English unions, and free of runtime logic.

## Verification

- `npm run auditor`
- `npm run test`
