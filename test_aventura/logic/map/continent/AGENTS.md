# Purpose

Orchestrates large-scale continental terrain generation, connecting regional settlement graphs, carving biomes and highways, translating SVG route layouts, and serializing continental studio projects.

## Ownership

Poké Vicio Development Team.

## Local Contracts

### Architectural Mandates & Guidelines

- **Decoupled Architecture**: Logic in this directory must remain isolated from direct Vue reactivity; communicate via pure functions and domain data contracts.
- **RMXP Autotiling Parity**: Terrain calculations and bitmask evaluations must conform to 48-subtile autotile specifications (`autotileEngine.ts`).
- **Vector-to-Grid Fidelity**: Path adapters (`svgRouteAdapter.ts`) must translate continuous Bezier/polyline paths into rasterized grid footprints with appropriate clearance invariants.
- **Canonical Region Reference Parity & Visual 1:1 QA**: Official regional presets (`canonicalKantoBlueprint.ts`, `canonicalJohtoBlueprint.ts`, `canonicalKantoFeatures.ts`) compile exclusively through `compileParcelBoxWorld()` with `Auto-Sanar (0)`. Iconic Surf-gated landmarks MUST obey official FireRed/GSC geography and gating (e.g. Pallet Town's Route 21 North tall grass strictly Surf-only behind a continuous white fence; Route 10 & Power Plant sculpted as an inland north-to-south canyon with a U-shaped Surf river and split Rock Tunnel mouths, never a detached ocean island), verified via 1:1 native 32px/tile visual crops against `test_aventura/assets/raw/firered_leafgreen/`.
- **Elevated Mountain Terrain & Bridge Orientation Invariants**: Every elevated cliff cell (`heightmap > 0`) MUST retain `terrainMatrix = 'grass'` (placing `'sand'` strictly on flat `heightmap === 0` aprons) so `autotileHealingEngine.ts` never flattens island massifs such as Seafoam Islands. Horizontal bridge-span rules in `canonicalBridgeEngine.ts` (`curH >= 3`) MUST require `curH > curV` so 3-wide vertical bridges (Nugget Bridge) select vertical golden plank tiles (`vLeft`/`vMid`/`vRight`). Custom canonical `LedgeRun` additions MUST anchor both endpoints to solid props/trees and keep `>= 6` tile spacing.

## Key Files

- `continentalEngine.ts`: Core orchestrator for continental terrain synthesis, flood-filled border `oceanMask` isolation (excluding inland freshwater lakes from `filteredMaritimeRocks`), biome masks, urban clearances, and the master `generatePokemonContinentalWorld` pipeline.
- [`continentalCorridorCarver.ts`](./continentalCorridorCarver.ts): Terrain-aware route, path, bridge, and harbor pier carving sub-engine for parametric continents.
- [`continentalSettlementCompiler.ts`](./continentalSettlementCompiler.ts): Procedural POI, urban settlement layout compilation, and route gate placement sub-engine for parametric continents.
- [`continentTopologyValidator.ts`](./continentTopologyValidator.ts): Pure post-generation topology, maritime sealing, gate doorway alignment, and autotile defect validator.
- `parametricContinentGenerator.ts`: Parametric continent generator computing Simplex elevation/moisture grids, biome distribution, urban node placement, and Kruskal MST roads.
- `routeGatePlacementEngine.ts`: Procedural route gatehouse checkpoint locator, clearance validator, and corridor splicing engine for regional highways.
- `autotileEngine.ts`: Bitmask calculation and tile selection for contiguous terrain boundaries.
- `svgRouteAdapter.ts`: Adapter translating SVG route path definitions into rasterized map grids and exporting full semantic Pokémon topology SVGs via `exportPokemonTopologyToSvg`.
- [`canonicalCompilerHelpers.ts`](./canonicalCompilerHelpers.ts): SRP helpers bridging canonical regional overrides (city assignments, explicit rivers/lakes with center islets, canonical sea route edges, and route genomes) into `compileParcelBoxWorld()`.
- [`canonicalKantoFeatures.ts`](./canonicalKantoFeatures.ts): Kanto-exclusive FireRed landmark & sub-zone dresser handling Pallet south Surf canal + Surf-only Route 21 North fenced tall grass, zero-tree Cinnabar coast, twin-peak Seafoam Islands on golden sand, Fuchsia Route 19 ledges + beach, Silence Bridge concave islets + Fisherman's Cottage + spaced fishermen + Sleeping Snorlax, inland north-to-south Route 10 canyon (U-shaped Surf river, Route 10 PokéCenter, Surf-only Power Plant, split Rock Tunnel cliffs), 19-tile golden Nugget Bridge + canal/rail/bay + 5 trainers + Rocket boss, and open-sea Cycling Road viaduct + Bikers + Route 18 land entry.
- [`canonicalKantoLandmarks.ts`](./canonicalKantoLandmarks.ts): Companion Kanto SRP dresser for Cerulean Cave's NW U-shaped Surf canal & isolated landing pad, Diglett's Cave twin brown rocky ridges (Route 2 & Route 11), Route 4 PokéCenter outside Mt. Moon West, Route 5 Pokémon Daycare with twin side lanes, Fuchsia Safari Zone Entrance Gate (`poke_safari_zone_gate.png`) with twin exhibition pens, and Routes 13/15 fence & ledge details.
- [`canonicalRegionPresets.ts`](./canonicalRegionPresets.ts): Unified 400x400 Kanto & Johto preset orchestrator validating specs via `canonicalSpecValidator.ts` and compiling directly through `compileParcelBoxWorld()`.
- [`canonicalSpecValidator.ts`](./canonicalSpecValidator.ts): Fail-loud O(1) boundary validator verifying preset IDs, bounds, even alignment, zero city overlaps, and route endpoint referential integrity.
- [`coastalFractalEngine.ts`](./coastalFractalEngine.ts): Module implementation.
- [`continentHistoryDelta.ts`](./continentHistoryDelta.ts): Pure row Copy-on-Write Undo/Redo `DirtyRectHistoryDelta` builder/applier and bounded defect inspector synchronization helpers.
- [`continentProjectSchema.ts`](./continentProjectSchema.ts): Tree-shakable Valibot runtime schema (`parseContinentProjectPayload`) validating Continent Studio JSON exports, `studio_custom_buildings`, `manualMapEdits`, and `entityOverrides` (`rotationDeg`, `flipX`, `flipY`, `isManual`).
- [`corridorSignatureFeatures.ts`](./corridorSignatureFeatures.ts): Active `RouteDesignSignature` terrain feature stamper carving organic `2x2`/`3x2` shallow rain puddles flanking `wetland_puddle_marsh` and `highland_river_gorge` corridors safely clear of paths, bridges, cliffs, and settlements.
- [`regionalPersistenceHelper.ts`](./regionalPersistenceHelper.ts): Module implementation.
- [`regionalScaleProfile.ts`](./regionalScaleProfile.ts): Dimension-aware regional scale profiles (`128`, `256`, `400`) governing graph complexity, clearances, and route gate spacing.
- [`riverHydrographyEngine.ts`](./riverHydrographyEngine.ts): Downhill gradient river drainage with regional turn inertia and orthogonal staircase jag smoothing (`smoothRiverOrthogonalJags`).

## Work Guidance

- Adhere to domain-type-first contracts without loose any/unknown or naked strings.
- Maintain high cohesion, low complexity, and test coverage across all module modifications.

## Verification

- Run fast lint suite: `npm run lint`
- Run automated tests: `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
