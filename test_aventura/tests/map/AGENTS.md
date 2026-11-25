# Purpose

Node-level unit and integration tests for map tile registries, coordinate translations, autotiling, and world generation mechanics.

## Ownership

Testing / QA Engineers.

## Local Contracts

- Vitest tests must run cleanly under Node.js 26+ native runner (`npm run test:node`).
- Deterministic, self-contained assertions with zero external network or filesystem mutation side-effects.
- 100% type-safe imports with explicit `.ts` relative extensions.

### Reference Manuals

- [test_aventura/AGENTS.md](../../AGENTS.md): Test Aventura governance and scoping rules.

## Work Guidance

- Test tile mapping validity, coordinate boundaries, elevation constants, and sprite registry lookups.
- Validate autotile healing engine domain detection, 8-neighbor bitmask resolution, and 3x3 cascade neighbor propagation (`autotileHealingEngine.test.ts`).
- Validate zero-copy `Int32Array` binary tile compilation parity, off-main-thread Worker preset/healing handlers, and `AbortController` cancellation on frame-sliced blitting (`continentAsyncPipeline.test.ts`).
- Validate canonical building and prefab assets integrity, dimensions, and zero unkeyed chroma backgrounds (`buildingPrefabsIntegrity.test.ts`).
- Validate canonical 2D GBA bridge autotiling, corridor span detection, and water crossings (`canonicalBridgeEngine.test.ts`).
- Validate natural islet sculpting, zero ocean water blitting over land, and landing-to-doorway route connectivity for water landmarks (`waterLandmarkIsletBridge.test.ts`).
- Validate coastal sand autotiling and bridge shore landing outer corner integrity (`coastBridgeCornerIntegrity.test.ts`).
- Validate alpha transparency blending for paths on macro biomes and ground terrain under mountain outer corners (`macroBiomePathAndMountainCorners.test.ts`).
- Validate highland vegetation and decorative rock props consistency (`mintHighlandVegetationAndProps.test.ts`).
- Validate creative Continent Map brush targets, open-field `manualPathGrid` visibility, bridge masking, Bresenham lines, flood-fill caps, eyedropper priority, delta Undo/Redo, and sparse JSON persistence (`continentPaintEngine.test.ts`).
- Validate Parcel-First ("Cajas") 128x128, 256x256, and 400x400 world invariants (`parcelBoxWorldEngine.test.ts`): 0 autotile defects, 6 regional climate archetypes, Studio slider sensitivity, FireRed Option A ground discipline, banned sprite blacklist, Oak's Lab & Pokémon League placement, Surf Island isolation, Block 4A.4–4A.6 10-typology cities, composable `UrbanGenome` (`full_stone_metropolis` walled perimeter flush stone paving, `coastal_sand_plaza` proximity, `wood_rail` vs `white_picket` coherence, `urban_hedge`/`urban_railing`), anti-repetition caps, and Option 3 `merrp` overworld Pokémon.
- Validate the 15 Map Golden Rules across procedural and canonical Kanto/Johto presets (`mapGoldenRulesJudge.test.ts`, enforcing bounded walled-stone city paving in Rule 4).

## Verification

- `npm run test:node test_aventura/tests/map/` must pass 100% with exit code 0.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
