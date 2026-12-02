# Purpose

This directory implements core graph-based pathfinding, route topology, and regional nodes representation for the Kanto adventure prototype.

## Ownership

Game Prototyping / Adventure Suite.

## Local Contracts

- Functions here must remain pure, deterministic, and side-effect free (except browser-guarded image preloading in `playerSpriteAnimator.ts`).
- All land, city, sea-route, and wild-hunt pathfinding operates strictly over the unified `WorldNavigationGrid` bitmask SSoT (`worldNavigationGrid.ts`), which compiles all rendered studio layers (buildings, gate walls, maritime rocks, cliffs, `placedStairs` plateau approaches, trees, all solid props except flowers and `poke_cycling_lane_*` decals, `microVignettes`, `progressionObstacles`, streets, bridges, shallow `water`, impassable `water_deep`, playable mosaic boundaries via `continent.transitableGrid`, static NPCs, and one-way ledges) into a flat `Uint16Array` with solid-obstacle precedence, `NAV_FLAG_HM_CUT_GATE` / `NAV_FLAG_HM_STRENGTH_GATE` Metroidvania gate tracking (automatically annotating `edge.requiresHm`), medial-axis shoulder weighting (`ROAD_SHOULDER_PENALTY_COST`, `ROAD_MEDIAL_ASYMMETRY_PENALTY`), turn-penalized road alignment (`ROAD_TURN_PENALTY_COST`), strict exterior `route_stop` placement outside `urbanLayout` settlement interiors (`resolveExteriorRouteMidpointIndex`), mandatory gatehouse doorway `gate_pass` portal enforcement during gate contraction (`enforceGatePortalTraversal`), NPC-free anchor/path passes, bidirectional ledge safety, safe L-corner sub-tile verification (`resolveSafeCornerMidpoint`, `resolveSafeStepTargetPixel`), collinear hairpin cancellation, and sub-tile road/bridge centerline pixel projection (`resolveCenteredRoutePixelPoints`) keeping Red and `#preview-lines` dead-center on 2/3/4-tile roads.
- Wild hunting supports both `'tall_grass'` (including hybrid sea routes like Route 21 / Route 20 West) and `'water'` (Surf) across route stops and waterfront settlements via `compileWildHuntEntryPlan`, `pickNextWildHuntStep`, and `compileWildHuntReturnPlan`, selecting the closest patch outward from `route_stop` anchors and using Bicycle (`bike` at `620 px/s`) on land roads/bridges when owned before stepping onto grass (`walk` at `210 px/s`).
- Trainer sprite animation must use `playerSpriteAnimator.ts` (distance-locked stride, valid mode frame cycles: `walk` `[1,0,1,2]`, `bike` `[0,1,0,2]`, `surf`/`fly` `[0,1]`; never frame `3`).

## Key Files

- [`adventurePathfinding.ts`](./adventurePathfinding.ts): Dijkstra algorithm implementation for multi-node navigation.
- [`continentAdventureGraph.ts`](./continentAdventureGraph.ts): Pure domain engine compiling Continent Studio worlds into O(1) adventure graphs, K-shortest + Fly routes, bidirectional orthogonal GSAP travel legs, building hotspots, and per-map progress snapshots.
- [`kantoGraph.ts`](./kantoGraph.ts): Static graph topology, connections, and geographical node positions of Kanto.
- [`mapData.ts`](./mapData.ts): Route metadata, encounters hints, and checkpoint definitions.
- [`playerSpriteAnimator.ts`](./playerSpriteAnimator.ts): Pure player sprite mode resolver, distance-locked frame animator, asset URL builder, and eager 40-sprite preloader for walk/bike/surf/fly.
- [`worldNavigationGrid.ts`](./worldNavigationGrid.ts): Unified O(1) `Uint16Array` collision & navigability bitmask SSoT compiling every rendered Continent Studio layer (buildings, gate walls/portals, maritime rocks, cliffs, stairs, trees, solid props, `microVignettes`, `progressionObstacles`, painted streets, bridges, shallow `water` vs blocked `water_deep`, `transitableGrid` box boundaries, NPCs, and one-way ledges).

## Work Guidance

- Ensure graph nodes use strongly-typed identifiers and avoid loose string lookups.

## Verification

- `npm run auditor:dox-integrity`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
