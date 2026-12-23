# Purpose

Canonical TypeScript domain contracts for the promoted official Kanto 2D runtime map.

## Ownership

World Exploration & Map Integration Team.

## Local Contracts

- All IDs (`AdventureNodeId`, `AdventureHmId`, `KantoKeyItemId`, `KantoStoryFlagId`) are strict English `as const` unions scoped strictly to Kanto.
- `AdventurePlayerPort` exposes read-only reactive state and semantic callbacks only; sandbox debug mutators belong strictly inside `test_aventura/`.
- `DayPhase` is imported canonically from `src/types/system/time.ts`.

## Key Files

- [`adventure.ts`](./adventure.ts): Kanto-only node, gate, baked world, and read-only `AdventurePlayerPort` contracts.

## Work Guidance

- Keep all world domain contracts pure, strict English unions, and free of runtime logic.

## Verification

- `npm run auditor`
- `npm run test`
