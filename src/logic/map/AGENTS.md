# Purpose

Manage the logic and assets of map.

## Ownership

Frontend Developers / Systems Engineers.

## Local Contracts

- Follow standard repository modularity guidelines.
- Keep `territoryEligibility.ts` pure over `MapLocation` without importing `encounterHelpers.ts`, preventing circular dependencies with `useWarStore`.
- In PostgreSQL migrations, wrap `REVOKE EXECUTE ON FUNCTION` for legacy signatures inside `IF to_regprocedure(...) IS NOT NULL THEN ... END IF;` so replays stay idempotent.

- [`canvasChunkedViewport.ts`](./canvasChunkedViewport.ts): 60 FPS LRU offscreen chunked viewport renderer for Official Kanto rasters and optional procedural hooks.
- [`canvasImageLoader.ts`](./canvasImageLoader.ts): Canonical sprite loader, transform baker, and mipmap cache with pluggable sandbox resolver hooks.
- [`canvasLodTileRasterizer.ts`](./canvasLodTileRasterizer.ts): 3-tier spatial LOD selector (`detail`, `regional`, `continent`), player beacon scale, and regional downsampler.
- [`canvasViewportBlitter.ts`](./canvasViewportBlitter.ts): Shared `DirtyRectRenderLayers` builder and token-guarded `OfficialRasterImageLoader`.
- [`classRouteActions.ts`](./classRouteActions.ts): Shared handler for Rocket extortion and Entrenador official route confirmation modals.
- [`territoryEligibility.ts`](./territoryEligibility.ts): Single source of truth for territory flag, war points, and guardian spawn eligibility.
- [`mapNavigationGuard.ts`](./mapNavigationGuard.ts): Module implementation.
- `mapCardHelper.ts`: Module implementation.

## Work Guidance

- Ensure clean decoupling and zero-warning type safety.

## Verification

- Run standard validation scripts.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
