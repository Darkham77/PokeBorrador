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
- Validate the 15 Map Golden Rules + Block 10 Rules 24–26 across procedural and canonical Kanto/Johto presets (`mapGoldenRulesJudge.test.ts`, enforcing bounded walled-stone city paving in Rule 4, single-palette mountain proximity & port exclusion zone in Rule 24, urban pine/flower/bench hygiene in Rule 25, and zero enclosed mountain courtyards & overlay-clean NPCs in Rule 26).
- Validate Block 10 ("Game Freak 10/10 Overworld Polish") across all 20 canonical `400x400` audit seeds (`block10GameFreakPolish.test.ts`): Phase 10A zero missing assets, compact Surf corridors, single-palette mountains, `>= 4%` relief floor; Phase 10B FireRed classic separated dirt↔cobblestone transitions, connected Silence Bridges, unobstructed caves/stairs, 3-variant Vermilion Harbor Port; Phase 10C Option B `wood_rail` fences, `<= 2` accessible yards, clean fountains/overhangs/anti-clone houses/League, organic ponds, zero inland sand cities or pines on sand; Phase 10D zero cloned ocean donuts, `>= 5` scenic oceanic island archetypes with Surf treasures, zero enclosed mountain courtyards, vertical balance & anti-row-trains, 100% BFS-reachable overlay-clean NPCs, both-end anchored ledges, and BFS-sealed HM roadblocks.
- Validate Block 6–8 visual polish and bridge/path/cave invariants (`block6VisualAndBridge.test.ts`, `block7QualityAndNoClip.test.ts`, `block8VisualPolishIntegrity.test.ts`): organic `>= 2`-wide lakes, continuous `poke_bridge_h_bot.png` planks, full-bleed `32x32` Silence Bridge deck borders, 100% homogeneous bridge styles, Route 12 intact corridors with zero dead-end stubs or shore-grazing inland shelves, solid-wall cave anchors, clean Pokémon League courtyard, rounded 1-tile gate bushes, seamless dirt↔sand merging, and conditional flat-grass `#b8e0a0` dirt halos.
- Validate Block 9 continuous orthogonal box mosaic & 1:1 playable box truth invariants (`parcelBoxMosaicIntegrity.test.ts`): zero tiny glue boxes (`route_gate`/`port_dock`), unified harbor T-polygon, 0-gap flush boundary adjacency across all scales (`128²`/`256²`/`400²`), seamless single-loop L/T/Z orthogonal SVG polygon compilation, collision-free route graph coloring (`mosaicColorSlot`), zero interior overlap between any distinct route boxes or route↔settlement/cave pairs (`9.5`–`9.6`), strictly orthogonal `fromNode -> toNode` walkable land polylines (`9.7`), box-governed navigable shallow-water sea corridors with zero `water_deep` dead routes and box-contained waypoints (`9.8`), strict 1:1 playable containment with zero transitable cells, tall grass, or ledges leaking outside mosaic boxes (`9.9`), coastal Surf island proximity, compact sea-box width, organic undulating reef borders, populated internal reef/swimmer density (`9.10`), Vermilion City coastal stepping-stone rock aesthetic (`poke_water_rocks_calm.png` on `'water_deep'`, zero 4-connected rock walls, zero lake/river rocks, `9.11`), and shore-to-shore-only islet bridges (zero dead-end islet stubs into open ocean) plus stratified Swimmer density across long sea corridors (`9.12`).

## Verification

- `npm run test:node test_aventura/tests/map/` must pass 100% with exit code 0.

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
