# Purpose

Offline map baking and world-data build scripts for Poké Vicio.

## Ownership

World Exploration & Map Integration Team.

## Local Contracts

- Scripts run strictly via Node.js >=26 and emit deterministic JSON artifacts consumed by `src/data/world/`.

## Key Files

- [`bake_official_kanto.ts`](./bake_official_kanto.ts): Offline script that bakes the official Kanto map data into JSON.

## Work Guidance

- Keep generators idempotent and avoid hardcoded host-specific paths.

## Verification

- `npm run auditor`
