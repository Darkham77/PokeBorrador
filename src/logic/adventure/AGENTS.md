# Purpose

Pure runtime engines for the promoted official Kanto 2D map.

## Ownership

World Exploration & Map Integration Team.

## Local Contracts

- Zero imports from `test_aventura/` or `continentStudioStore`. All English-to-Spanish gate translations live strictly inside `src/composables/adventure/useCroquisProductionAdapter.ts`.
- All route gate IDs are strict canonical English Kanto unions from `src/types/world/adventure.ts`.
- Every quest in `src/data/world/kantoQuests.ts` MUST declare an explicit `trigger: KantoQuestTrigger` (`building`, `gate_obstacle`, `gauntlet`, `static_encounter`, or `automatic_milestone`). No `if (event.poiId === ...)` fallback routing is allowed in `onBuildingInteract`.
- Multi-quest buildings (e.g. `vermilion_fan_club`, `fuchsia_safari_gate`) evaluate eligibility with `canCompleteKantoQuest` and pick the first eligible quest in canonical declaration order.
- Reusable HMs (`hm01`–`hm05`) live in `src/logic/items/helpers/hmItems.ts`, validate via `canLearnMove`, are protected in `PROTECTED_ITEM_IDS`, and are NEVER consumed upon use.
- **Pluggable `RegionPackage` Grid & Wire Invariants (`regionPackage.ts`)**: Regional packages store world placement in unified logical tile coordinates (`worldPlacement: { offsetX, offsetY }`) independent of raster pixel dimensions (`rasterWidthPx`, `rasterHeightPx`), serialize `navGridBase64` as little-endian 16-bit `REGION_NAV_FLAGS` (decoded via `DataView.prototype.getUint16(..., true)`) and `zoneGridBase64` as `Uint8Array` (`0` unassigned, `255` safe, `1..254` bound via `zoneBindings`), and reject asymmetric `bidirectional` declarations in `composeMultiRegionLinks`.
- **New-Region Progression Checklist**:
  1. Declare every quest with an explicit typed `trigger` matched against real compiled building/route IDs.
  2. Never attach a `gate` or `buildingGates` rule requiring a key item or story flag to the same building that grants it.
  3. Sync gauntlet completions and static encounters to `completedQuests` via O(1) lookup dictionaries (`QUEST_IDS_BY_GAUNTLET_ID`, `QUEST_IDS_BY_STATIC_ENCOUNTER_ID`).
  4. Ship both a **Contract Validator** (matching triggers & zero circular gates) and a **Fixed-Point BFS Reachability Simulator** evaluating edge gates AND `buildingGates` from the starting node through all 8 badges and the Pokémon League.
- **Standalone Gauntlet POI Walk-and-Open Contract (`questBeaconRouting.ts`, `continentAdventureGraph.ts`, `useCroquisProductionAdapter.ts`)**: Standalone gauntlet POIs (`vermilion_port`, `cerulean_cave`) allow walking toward them via `evaluateRouteNodeEntry` while blocking direct `isFly` onto incomplete gauntlet nodes. Arrival hooks invoke `onArrivedAtNode(nodeId)` backed by `tryOpenIncompleteNodeGauntlet` to open the gauntlet upon arrival.

## Key Files

- [`adventureGraphConsolidation.ts`](./adventureGraphConsolidation.ts): Route landmark absorption, dual-portal cave consolidation, and building hotspot metadata.
- [`adventurePathfindingCore.ts`](./adventurePathfindingCore.ts): Pure $O(1)$-grid corridor Dijkstra, connector stitching, and ledge/water pathfinding primitives.
- [`continentAdventureGraph.ts`](./continentAdventureGraph.ts): K-shortest route search, GSAP travel leg compiler, continuous wild-hunt patrol planner, and adjacent navigation helpers.
- [`croquisDebugBridge.ts`](./croquisDebugBridge.ts): Module implementation.
- [`dayNightCycle.ts`](./dayNightCycle.ts): Canonical 8-hour day/night overlay color resolver synced to server cycle phases.
- [`fishingRodHelpers.ts`](./fishingRodHelpers.ts): Permanent fishing rod catalog metadata, `getOwnedFishingRods` (SSoT over `kantoProgress.keyItems`), `resolveActiveFishingRod`, and `resolveRodAfterUnlock`.
- [`gauntletEngine.ts`](./gauntletEngine.ts): Module implementation.
- [`hudOrbitPosition.ts`](./hudOrbitPosition.ts): Pure world-to-screen projection and viewport-clamped close-orbit positioning math for the 4 directional tactile plates around Red.
- [`kantoMapMarkers.ts`](./kantoMapMarkers.ts): Pure O(1) resolver for daily guardians, faction dominance, and active class route markers on the Kanto 2D map.
- [`kantoNavPathfinder.ts`](./kantoNavPathfinder.ts): Module implementation.
- [`kantoOfficialWorldLoader.ts`](./kantoOfficialWorldLoader.ts): Hydrates pre-baked Official Kanto `RegionPackage` and visual manifest into runtime graph, zone grid, and WebP layer state; `hydrateAdventureNode` excludes `pkg.buildings` entries whose `id` already exists in `extras.urbanLayout.buildings` before populating `routeHotspots` so city buildings never duplicate.
- [`kantoQuestEvents.ts`](./kantoQuestEvents.ts): Module implementation.
- [`kantoSpriteAnimator.ts`](./kantoSpriteAnimator.ts): Module implementation.
- [`offscreenPlayerPointer.ts`](./offscreenPlayerPointer.ts): Screen-edge indicator math keeping off-screen player markers clamped within safe HUD margins.
- [`playerSpriteAnimator.ts`](./playerSpriteAnimator.ts): Spritesheet walk/bike/surf frame selector and preloader resolving WebP trainer sheets via `getAssetUrl`.
- [`poiLabelScale.ts`](./poiLabelScale.ts): Pure zoom counter-scaling (`computePoiLabelZoomScale`) keeping POI/route labels legible across zoom levels and cave/mountain node predicate (`isCaveOrMountainNode`).
- [`questBeaconRouting.ts`](./questBeaconRouting.ts): Pure quest beacon navigation resolver (`resolveQuestBeaconNavigation`) distinguishing intra-city buildings from standalone POI nodes.
- [`regionPackage.ts`](./regionPackage.ts): Valibot parser (`assertCoordInBounds` validating waypoints and optional decimal `territoryFlagTile`), strict referential integrity & base64 LE/zone grid decoder (`parseRegionPackage`), $O(1)$ `hydrateRegionPackage`, `projectRegionPointToWorld`, and `composeMultiRegionLinks`.
- [`routeGateGeometry.ts`](./routeGateGeometry.ts): Route gatehouse footprint and interior door portal geometry helpers.
- [`routeGateObstacleResolver.ts`](./routeGateObstacleResolver.ts): Active overworld gate obstacle placement and blocked tile set builder.
- [`transitEncounterEngine.ts`](./transitEncounterEngine.ts): Module implementation.
- [`routeGateEvaluator.ts`](./routeGateEvaluator.ts): Canonical Kanto route gate evaluator with explicit deferred-gate override.
- [`kantoQuestEngine.ts`](./kantoQuestEngine.ts): Pure quest eligibility, completion, trigger resolution, automatic milestone evaluator, and O(1) gauntlet/static-encounter lookups.
- [`viewportCameraUtils.ts`](./viewportCameraUtils.ts): World viewport pan clamping, anchored zoom math, and rect cache utilities.
- [`visionRadiusEngine.ts`](./visionRadiusEngine.ts): Pure world-space vision radius calculator (day phase, season, weather, cave) and screen-pixel floor clamp for the Kanto 2D fog-of-war circle.
- [`wildHuntReachability.ts`](./wildHuntReachability.ts): BFS reachability detector for exterior tall grass and coastal water hunt patches.
- [`worldNavigationGrid.ts`](./worldNavigationGrid.ts): 12-bit $O(1)$ world collision, road, bridge, portal, water, and ledge bitmask grid constructor.
- [`zoneGrid.ts`](./zoneGrid.ts): $O(1)$ per-tile zone ownership lookup helpers (`getZoneCodeAtTile`, `getZoneCodeAtPixel`, `ZONE_CODE_SAFE`, `ZONE_CODE_UNASSIGNED`).

## Work Guidance

- Keep all pure runtime engines decoupled from Vue, Pinia, and `test_aventura/`.
- Pair every new region quest dataset with both a contract test and a fixed-point BFS reachability test.

## Verification

- `npm run auditor`
- `npm run test`

## Child DOX Index

- _This directory contains specialized domain logic and files with no subdirectories._
