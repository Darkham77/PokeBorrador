# Purpose

This directory implements core graph-based pathfinding, route topology, and regional nodes representation for the Kanto adventure prototype.

## Ownership

Game Prototyping / Adventure Suite.

## Local Contracts

- Functions here must remain pure, deterministic, and side-effect free (except browser-guarded image preloading in `playerSpriteAnimator.ts`).
- All land, city, sea-route, and wild-hunt pathfinding operates strictly over the unified `WorldNavigationGrid` bitmask SSoT (`worldNavigationGrid.ts`), which compiles all rendered studio layers (buildings, gate walls, maritime rocks, cliffs, `placedStairs` plateau approaches, trees, all solid props except flowers and `poke_cycling_lane_*` decals, `microVignettes`, `progressionObstacles`, streets, bridges, shallow `water`, impassable `water_deep`, playable mosaic boundaries via `continent.transitableGrid`, static NPCs, and one-way ledges) into a flat `Uint16Array` with solid-obstacle precedence, `NAV_FLAG_HM_CUT_GATE` / `NAV_FLAG_HM_STRENGTH_GATE` Metroidvania gate tracking (automatically annotating `edge.requiresHm`), medial-axis shoulder weighting (`ROAD_SHOULDER_PENALTY_COST`, `ROAD_MEDIAL_ASYMMETRY_PENALTY`), turn-penalized road alignment (`ROAD_TURN_PENALTY_COST`), strict exterior `route_stop` placement outside `urbanLayout` settlement interiors (`resolveExteriorRouteMidpointIndex`), mandatory gatehouse doorway `gate_pass` portal enforcement during gate contraction (`enforceGatePortalTraversal`), NPC-free anchor/path passes, bidirectional ledge safety, safe L-corner sub-tile verification (`resolveSafeCornerMidpoint`, `resolveSafeStepTargetPixel`), collinear hairpin cancellation, and sub-tile road/bridge centerline pixel projection (`resolveCenteredRoutePixelPoints`) keeping Red and `#preview-lines` dead-center on 2/3/4-tile roads.
- Wild hunting supports both `'tall_grass'` (including hybrid sea routes like Route 21 / Route 20 West) and `'water'` (Surf) across route stops and waterfront settlements via `detectReachableWildHuntPatches` (`wildHuntReachability.ts`), `compileWildHuntEntryPlan`, `pickNextWildHuntStep`, and `compileWildHuntReturnPlan`, running bounded O(box area) BFS flood-fills over `WorldNavigationGrid` within each node's parcel box(es) (allowing surf-to-shore transitions onto resting islets on maritime/surf routes while strictly rejecting tall grass or water sealed behind trees, cliffs, fences, or moats) and sharing 1:1 movement speed (`TRAVEL_LEG_SPEED_PX_PER_SEC` / `computeTravelLegDurationSec`) and continuous stride animation with route-to-route travel.
- Trainer sprite animation must use `playerSpriteAnimator.ts` (distance-locked stride, valid mode frame cycles: `walk` `[1,0,1,2]`, `bike` `[0,1,0,2]`, `surf`/`fly` `[0,1]`; never frame `3`, and `PLAYER_SPRITE_SCALE_BY_MODE` with `bike: 1.18` bottom-anchored via `--adventure-sprite-mode-scale` so Red's visual height matches walking 1:1).
- **2-Layer Adventure POI Hierarchy, Mountain-Anchored Caves & 3-Part Underground Warps (`adventureGraphConsolidation.ts`, `continentAdventureGraph.ts`)**: All regions (canonical Kanto/Johto/future regions and procedural worlds) MUST compile into a clean 2-layer navigation graph:
  1. **Layer 1 (Map POIs)**: Exactly 1 node per settlement, 1 node per route, and 1 unified node per dual-portal cave (`isUnifiedCaveMassif: true`, stripping `(Oeste)/(Este)/(Norte)/(Sur)` duplicates) with O(1) `portalAnchorsByNeighbor` mouth mapping. Unified cave pins MUST anchor on real mountain rock (`heightmap > 0`) `>= 10` tiles clear of settlements/buildings (and on the northern entry massif rock when portals exceed `55` tiles apart), NEVER over cities or buildings (e.g., Power Plant or Celadon City).
  2. **Layer 2 (Contextual Sub-Hotspots)**: Roadside `water_landmark` buildings (Daycares, Route PokéCenters, Secret Fly House with `requiresHm: 'Corte'`, Moomoo Farm, etc.) and Saffron Underground Path portals (`R5↔R6`, `R7↔R8`) MUST be absorbed into their host route's `routeHotspots` with zero standalone map labels and zero dead-end `Acceso Vía Subterránea` stops. Crossing an Underground Path (via hotspot click or A* multi-hop) MUST compile the full 3-part sequence (`compileUndergroundTransitSegments`: navGrid walk to entry door facing `'up'` → door-to-door `cave_warp` → `'down'` exit step + navGrid walk to destination stop).
  3. **Canonical Cave Hunting & Dry-Path Precedence**: All cave/dungeon nodes enable in-cave wild hunting (`hasTallGrass: true` via GSAP pulse loop when no exterior patch exists), while interior Surf hunting (`hasWaterHunt: true`) is enabled exclusively on caves with canonical navigable interior water (Kanto: `seafoam_islands`, `cerulean_cave`; Johto: `union_cave`, `dark_cave`, `mt_mortar`, `whirl_islands`, `slowpoke_well`, `dragons_den`, `tohjo_falls`). Walkable road decals (`poke_cycling_lane_*`) MUST stamp `NAV_FLAG_STREET`, and `!isSeaRoute` edges MUST attempt dry/bridge pathfinding before falling back to Surf so non-sea routes never detour or park on unbridged water.
- **Standalone Landmark Underground Shortcuts & Triangle-Inequality Weighting (`adventureGraphConsolidation.ts`, `continentAdventureGraph.ts`)**: Whenever a standalone roadside `landmark` (such as Route 5 Daycare `kanto_r5_daycare`) remains unabsorbed directly adjacent to an absorbed Underground Path portal, `attachStandaloneLandmarkUndergroundShortcuts` MUST attach both the clickable `underground_warp` hotspot and a one-way forward `isTransitCaveWarp` edge (`isOneWayForward: true`) to that landmark, weighted with `Math.max(warpDistance, directHostDist)` so strict triangle inequality prevents Dijkstra from bouncing down-and-up the Underground Path between nodes on the same route, while `findUndergroundHotspot` resolves the partner portal exit door cleanly.

## Key Files

- [`adventureGraphConsolidation.ts`](./adventureGraphConsolidation.ts): Pure Layer 1 & Layer 2 macro graph consolidation passes merging dual-portal caves into single massif POIs (`isUnifiedCaveMassif`, `portalAnchorsByNeighbor`) and absorbing roadside `water_landmark` buildings & Saffron Underground Path portals into host route `routeHotspots`.
- [`adventurePathfinding.ts`](./adventurePathfinding.ts): Dijkstra algorithm implementation for multi-node navigation.
- [`continentAdventureGraph.ts`](./continentAdventureGraph.ts): Pure domain engine compiling Continent Studio worlds into O(1) adventure graphs, K-shortest + Fly routes, bidirectional orthogonal GSAP travel legs, building hotspots, and per-map progress snapshots.
- [`dayNightCycle.ts`](./dayNightCycle.ts): Pure canonical 8-hour server day/night phase resolver and overlay tint palette mirroring `src/logic/utils/timeUtils.ts#getDayCycle`.
- [`hudOrbitPosition.ts`](./hudOrbitPosition.ts): Pure world-to-screen projection and viewport-clamped close-orbit positioning math for the 4 directional Pokédex tactile plates around Red.
- [`kantoGraph.ts`](./kantoGraph.ts): Static graph topology, connections, and geographical node positions of Kanto.
- [`mapData.ts`](./mapData.ts): Route metadata, encounters hints, and checkpoint definitions.
- [`offscreenPlayerPointer.ts`](./offscreenPlayerPointer.ts): Pure viewport-edge projection math computing the clamped edge coordinate and rotation angle for the off-screen Red compass indicator when Red pans outside the camera viewport.
- [`playerSpriteAnimator.ts`](./playerSpriteAnimator.ts): Pure player spritesheet animator, percentage GPU UV crop engine, unified 1:1 overworld texel scale, and lazy per-skin preloader for walk/bike/surf/fly.
- [`poiLabelScale.ts`](./poiLabelScale.ts): Pure zoom counter-scaling (`computePoiLabelZoomScale`) keeping POI/route labels legible across regional/continent zoom levels and cave/mountain node predicate (`isCaveOrMountainNode`) for Red's circular beacon badge.
- [`routeGateEvaluator.ts`](./routeGateEvaluator.ts): Pure composable route gate evaluator (`evaluateRouteGate`) checking HMs, gym badge thresholds, key items, story flags, and day phases against `AdventureGateContext`.
- [`routeGateObstacleResolver.ts`](./routeGateObstacleResolver.ts): Pure dynamic visual obstacle resolver (`resolveActiveRouteGateObstacles`) mapping locked `AdventureWorldEdge.gate` rules to world-positioned canonical sprites that disappear live when unlocked.
- [`wildHuntReachability.ts`](./wildHuntReachability.ts): Bounded per-box BFS reachability engine detecting Red-accessible tall grass (including resting islets on sea routes) and navigable Surf water patches across any generated map.
- [`worldNavigationGrid.ts`](./worldNavigationGrid.ts): Unified O(1) `Uint16Array` collision & navigability bitmask SSoT compiling every rendered Continent Studio layer (buildings, gate walls/portals, maritime rocks, cliffs, stairs, trees, solid props, `microVignettes`, `progressionObstacles`, painted streets, bridges, shallow `water` vs blocked `water_deep`, `transitableGrid` box boundaries with tall-grass coastal shore preservation, NPCs, and one-way ledges).
- [`zoneGrid.ts`](./zoneGrid.ts): O(1) GBA-style 410x400 per-tile zone ownership grid (`Uint8Array`) compiled from `OFFICIAL_KANTO_METADATA` parcel boxes with safe-zone precedence and cross-route overlap auditing.

## Work Guidance

- Ensure graph nodes use strongly-typed identifiers and avoid loose string lookups.
- Keep `KantoAdventureView.vue` performance axes orthogonal (`occluded` hides visual chrome and freezes background compositing/prewarms after a brief enter delay without pausing online travel/wild-hunt loops; `lowPower` limits DPR, LRU budget, and CSS filters).
- Resolve day/night phase via the canonical 8-hour server cycle (`dayNightCycle.ts` mirroring `mapStore.currentCycle`), never local `Temporal.Now.plainTimeISO()`.
- Resolve official Kanto transit encounter ownership via the O(1) `zoneGrid` (`410x400` `Uint8Array`) with zero cross-route overlaps verified by `tests/unit/world/kantoFireRedParityAudit.spec.ts`.

## Verification

- `npm run auditor:dox-integrity`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
