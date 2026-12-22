# Purpose

Pure runtime engines for the promoted official Kanto 2D map.

## Ownership

World Exploration & Map Integration Team.

## Local Contracts

- Zero imports from `test_aventura/` or `continentStudioStore`.
- All route gate IDs are strict canonical English Kanto unions from `src/types/world/adventure.ts`.

## Key Files

- [`routeGateEvaluator.ts`](./routeGateEvaluator.ts): Canonical Kanto route gate evaluator with explicit deferred-gate override.

## Verification

- `npm run auditor`
- `npm run test`
