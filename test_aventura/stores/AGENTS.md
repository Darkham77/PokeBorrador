# Purpose

This directory provides Pinia reactive state stores for continental map generation, autotile/creative brush editing, and adventure camera lens state.

## Ownership

Game Prototyping / Adventure Suite.

## Local Contracts

- Stores in this subtree belong strictly to the `test_aventura` sandbox.
- Mutations must follow standard Pinia Composition API action patterns.
- Undo/redo stacks in `continentStudioStore.ts` use compact `DirtyRectHistoryDelta` snapshots.
- **Continent Studio Safe Default Tool (`continentStudioStore.ts`)**: `activeTool` MUST initialize to `'hand'` (`Mano (H)`) rather than `'select'` so opening or panning a map never accidentally drags tiles or trees.

## Key Files

- [`continentStudioStore.ts`](./continentStudioStore.ts): Modular store orchestrating Continent Map generation, blank region creation (`createBlankProject`), POI/route/box/territory-flag/inter-region-link authoring with Undo/Redo, memoized `activeZoneGrid`, `RegionPackage` compilation/export (`compileCurrentRegionPackage`, `exportRegionPackageJson`), heal/creative brush strokes, compact `DirtyRectHistoryDelta` undo/redo stacks, defect inspector camera requests, and sparse manual edit serialization.
- [`mapLens.ts`](./mapLens.ts): Camera viewport zoom, pan, and transform state.

## Work Guidance

- Prefer refs and computed properties inside `defineStore` setup functions.

## Verification

- `npm run auditor:dox-integrity`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
