/**
 * test_aventura/logic/adventure/continentAdventureGraph.ts
 *
 * PURE DOMAIN ENGINE FOR GENERATED CONTINENT ADVENTURE NAVIGATION
 *
 * Responsibilities:
 *   1. Build an O(1)-indexed AdventureWorldGraph from Continent Studio pipeline outputs:
 *      - Contracts technical `route_gate` and `route_junction` helper POIs as passthroughs.
 *      - Promotes real routes into playable `route_stop` nodes at their 50% painted-road midpoint.
 *      - Binds adjacent tall-grass encounter patches (`wilderness.tallGrassGrid`) to route stops.
 *   2. Compute K-shortest ground/water routes + Fly alternatives with HM progression gates.
 *   3. Compile bidirectional route waypoints into orthogonal GSAP travel legs (walk/bike/surf/fly/cave_warp).
 *   4. Compile continuous tall-grass hunt entry, next-step patrol, and return-to-road plans.
 *   5. Extract clickable urban building hotspots and persist per-map progress in safeStorage.
 */

import type { DisplayText } from '@francogp/auditor';

import {
  ANCHOR_UNBLOCKED_SCAN_RADIUS,
  appendUniqueWaypoints,
  CARDINAL_OFFSETS,
  computeEdgeCorridorBounds,
  computeRoadStepCost,
  type CorridorTileBounds,
  densifyOrthogonalChain,
  findBuildingSafeConnectorPath,
  findPaintedRoadBridgePath,
  isLedgeTile,
  isStepAllowedByLedgeMode,
  isTileBlockedByNavigation,
  isWaypointsReverseLedgeSafe,
  type LedgeTraversalMode,
  NPC_AVOIDANCE_PENALTY_COST,
  OFF_STREET_BEACH_TRAVERSAL_COST,
  pruneBacktrackLoops,
  resolveWaterHuntWithOverride,
  runDirectionalCorridorDijkstra,
  snapPointToNavigableCell,
  stitchTwoPaths,
  tryFindBuildingSafeConnectorPath
} from '@/logic/adventure/adventurePathfindingCore';
import {
  resolveCenteredRoadPointPixel,
  sanitizeExteriorWaterHuntState
} from '@/logic/adventure/continentAdventureGraph';

import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import type {
  AdventureAdjacencyEntry,
  AdventureNodeRole,
  AdventureWorldEdge,
  AdventureWorldGraph,
  AdventureWorldNode,
  ContinentAdventureHmId,
  FishingOverrideMode
} from '../../types/adventure/continentAdventureTypes.ts';
import type { RouteGateRule } from '../../types/adventure/routeGateTypes.ts';
import {
  isPrimaryNode,
  type ParcelBoxRect,
  type POINode,
  type RouteEdge,
  type RouteWaypoint,
  type SettlementLayoutResult
} from '../../types/map/poiTypes.ts';
import {
  resolveRouteGatePortalGeometry,
  resolveSolidCaveAnchorY
} from '../map/canvasLandmarkRenderer.ts';
import type { ContinentMapResult } from '../map/continentGenerator.ts';
import type { MicroVignette } from '../map/microVignetteEngine.ts';
import { getPoiMosaicRects } from '../map/parcelBoxMosaicEngine.ts';
import type { WorldNpcPlacement } from '../map/parcelNpcComposer.ts';
import type { ProgressionObstacle } from '../map/progressionObstacleEngine.ts';
import type { LedgeRun } from '../map/routeLedgeEngine.ts';
import type { MaritimeRockObstacle } from '../map/routeNetworkEngine.ts';
import type { WildernessLayerResult } from '../map/wildernessVegetationEngine.ts';
import {
  absorbRouteLandmarksAndUnderground,
  collapseDualPortalCaves
} from './adventureGraphConsolidation.ts';
import { detectReachableWildHuntPatches, tileKey } from './wildHuntReachability.ts';
import {
  buildWorldNavigationGrid,
  NAV_FLAG_BLOCKED_SOLID,
  NAV_FLAG_STREET,
  type WorldNavigationGrid
} from './worldNavigationGrid.ts';

export {
  type AdventurePixelPoint,
  type LiveNodeWildHuntOptions,
  type LiveNodeWildHuntState,
  type PickNextWildHuntStepOptions,
  type ResolveAdventureMapKeyInput,
  type ResolveNodeLocationBoxesInput,
  type WildHuntEntryPlanResult,
  type WildHuntPlanOptions,
  TRAVEL_LEG_SPEED_PX_PER_SEC,
  compileAdventureTravelLegs,
  compileWildHuntEntryPlan,
  compileWildHuntReturnPlan,
  computeTravelLegDurationSec,
  extractCityBuildingHotspots,
  findAdventureRoutes,
  getAdjacentAdventureButtons,
  loadAdventureProgress,
  pickNextWildHuntStep,
  resolveAdventureMapKey,
  resolveAdventureNodeLocationBoxes,
  resolveLiveNodeWildHuntState,
  saveAdventureProgress
} from '@/logic/adventure/continentAdventureGraph';

const HALF_TILE_PX = CANVAS_TILE_SIZE / 2;
const SHORT_GATE_LINK_MAX_TILES = 14;
const MIN_ROUTE_STOP_PROMOTION_TILES = 6;
const INTERSECTION_SCORE_BONUS = 3.5;

export interface BuildAdventureWorldGraphInput {
  readonly mapKey: DisplayText;
  readonly continent: Pick<
    ContinentMapResult,
    'width' | 'height' | 'terrainMatrix' | 'heightmap'
  > & {
    readonly placedStairs?: readonly { readonly x: number; readonly y: number }[];
    readonly transitableGrid?: ContinentMapResult['transitableGrid'];
    readonly strictTransitableMask?: ContinentMapResult['strictTransitableMask'];
  };
  readonly pois: readonly POINode[];
  readonly routes: readonly RouteEdge[];
  readonly bridgeGrid?: readonly (readonly boolean[])[];
  readonly pathGrid?: readonly (readonly boolean[])[];
  readonly manualPathGrid?: readonly (readonly boolean[])[];
  readonly maritimeRockObstacles?: readonly MaritimeRockObstacle[];
  readonly wilderness?: WildernessLayerResult | null;
  readonly ledges?: readonly LedgeRun[];
  readonly progressionObstacles?: readonly ProgressionObstacle[];
  readonly microVignettes?: readonly MicroVignette[];
  readonly npcs?: readonly WorldNpcPlacement[];
}

interface MutableWorkingEdge {
  readonly id: DisplayText;
  readonly name: DisplayText;
  readonly fromNodeId: DisplayText;
  readonly toNodeId: DisplayText;
  readonly anchor?: RouteWaypoint;
  readonly waypoints: readonly RouteWaypoint[];
  readonly parcelBoxes?: readonly ParcelBoxRect[];
  readonly distance: number;
  readonly routeNumber?: number;
  readonly isSeaRoute: boolean;
  readonly isWaterCrossing: boolean;
  readonly isTransitCaveWarp: boolean;
  readonly isOneWayForward?: boolean;
  readonly requiresHm: ContinentAdventureHmId | null;
  readonly blockMsg: DisplayText | null;
  readonly gate?: RouteGateRule;
  readonly isCompositeStitchedGate?: boolean;
  readonly fishingOverride?: FishingOverrideMode;
}

interface TopologyCompilationContext {
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly navGrid: WorldNavigationGrid;
  readonly tallGrassTileIds: Set<number>;
  readonly settlementInteriorKeys: ReadonlySet<number>;
  readonly gateGeometryById: ReadonlyMap<
    DisplayText,
    ReturnType<typeof resolveRouteGatePortalGeometry>
  >;
  readonly unbridgedWaterTileIds: Set<number>;
  readonly tallGrassGrid: readonly (readonly boolean[])[] | undefined;
  readonly undergroundPortalIds: ReadonlySet<DisplayText>;
  readonly strictTransitableMask: boolean;
}

function resolveCaveMouthStandingAnchor(
  poi: POINode,
  heightmap: readonly (readonly number[])[]
): { readonly gridX: number; readonly gridY: number } {
  const snappedY = resolveSolidCaveAnchorY(heightmap, poi.gridX, poi.gridY);
  if (snappedY !== null) {
    return { gridX: poi.gridX, gridY: snappedY + 1 };
  }
  let scanY = poi.gridY;
  while (scanY + 1 < heightmap.length && (heightmap[scanY]?.[poi.gridX] ?? 0) > 0) {
    scanY++;
  }
  return { gridX: poi.gridX, gridY: scanY };
}

function resolveSettlementTargetCenter(poi: POINode): { readonly x: number; readonly y: number } {
  if (poi.parcelBox) {
    return {
      x: poi.parcelBox.x + poi.parcelBox.w / 2,
      y: poi.parcelBox.y + poi.parcelBox.h / 2
    };
  }
  const buildings = poi.urbanLayout?.buildings;
  if (buildings && buildings.length > 0) {
    let sumX = 0;
    let sumY = 0;
    for (const b of buildings) {
      sumX += b.doorX;
      sumY += b.doorY;
    }
    return { x: sumX / buildings.length, y: sumY / buildings.length };
  }
  return { x: poi.gridX, y: poi.gridY };
}

function resolveWalkablePoiAnchor(
  poi: POINode,
  widthTiles: number,
  heightmap: readonly (readonly number[])[],
  navGrid: WorldNavigationGrid
): { readonly gridX: number; readonly gridY: number } {
  if (poi.type === 'cave_entrance') {
    const cavePt = resolveCaveMouthStandingAnchor(poi, heightmap);
    const snapped = snapPointToNavigableCell({ x: cavePt.gridX, y: cavePt.gridY }, navGrid, false);
    return { gridX: snapped.x, gridY: snapped.y };
  }
  if (poi.type === 'route_gate') {
    const portal = resolveRouteGatePortalGeometry(poi);
    return { gridX: portal.anchorTile.x, gridY: portal.anchorTile.y };
  }
  if (poi.type === 'route_junction') {
    const junctionPt: RouteWaypoint = { x: poi.gridX, y: poi.gridY };
    if (
      navGrid.isStreet(junctionPt.x, junctionPt.y) &&
      !navGrid.isSolidBlocked(junctionPt.x, junctionPt.y) &&
      !isLedgeTile(navGrid, junctionPt.x, junctionPt.y)
    ) {
      return { gridX: junctionPt.x, gridY: junctionPt.y };
    }
    const nearestRoad = scanNearestPredicateTile(
      junctionPt,
      ANCHOR_UNBLOCKED_SCAN_RADIUS,
      navGrid.width,
      navGrid.height,
      (x, y) =>
        navGrid.isStreet(x, y) && !navGrid.isSolidBlocked(x, y) && !isLedgeTile(navGrid, x, y)
    );
    if (nearestRoad) {
      return { gridX: nearestRoad.x, gridY: nearestRoad.y };
    }
    const snapped = snapPointToNavigableCell(junctionPt, navGrid, false);
    return { gridX: snapped.x, gridY: snapped.y };
  }
  const layout = poi.urbanLayout;
  const rawCandidates =
    layout && layout.internalStreets.length > 0
      ? layout.internalStreets
      : layout && layout.pavedPlazaCells.length > 0
        ? layout.pavedPlazaCells
        : null;
  const candidateCells = rawCandidates
    ? rawCandidates.filter(
        (c) =>
          !navGrid.isSolidBlocked(c.x, c.y) &&
          !isLedgeTile(navGrid, c.x, c.y) &&
          !navGrid.hasNpc(c.x, c.y)
      )
    : null;

  if (!candidateCells || candidateCells.length === 0) {
    const fallbackPt = poi.parcelBox
      ? {
          x: Math.round(poi.parcelBox.x + poi.parcelBox.w / 2),
          y: Math.round(poi.parcelBox.y + poi.parcelBox.h / 2)
        }
      : { x: poi.gridX, y: poi.gridY };
    const snapped = snapPointToNavigableCell(fallbackPt, navGrid, poi.type === 'water_landmark');
    return { gridX: snapped.x, gridY: snapped.y };
  }

  const target = resolveSettlementTargetCenter(poi);
  const cellKeySet = new Set<number>();
  for (const c of candidateCells) {
    cellKeySet.add(tileKey(c.x, c.y, widthTiles));
  }

  let bestCell = candidateCells[0]!;
  let bestScore = Infinity;

  for (const c of candidateCells) {
    const dist = Math.hypot(c.x - target.x, c.y - target.y);
    let neighborCount = 0;
    for (const [dx, dy] of CARDINAL_OFFSETS) {
      if (cellKeySet.has(tileKey(c.x + dx, c.y + dy, widthTiles))) {
        neighborCount++;
      }
    }
    const score = dist - (neighborCount >= 3 ? INTERSECTION_SCORE_BONUS : 0);
    if (score < bestScore) {
      bestScore = score;
      bestCell = c;
    }
  }

  return { gridX: bestCell.x, gridY: bestCell.y };
}

function resolveHmRequirementFromEdgeWaypoints(
  working: MutableWorkingEdge,
  navGrid: WorldNavigationGrid
): { readonly requiresHm: ContinentAdventureHmId | null; readonly blockMsg: DisplayText | null } {
  if (working.requiresHm !== null) {
    return { requiresHm: working.requiresHm, blockMsg: working.blockMsg };
  }
  let detectedHm: ContinentAdventureHmId | null = null;
  for (const wp of working.waypoints) {
    const gateKind = navGrid.getHmGateKind(wp.x, wp.y);
    if (gateKind === 'strength') {
      return {
        requiresHm: 'Medallas',
        blockMsg:
          working.blockMsg ?? 'Se requieren Medallas y MO04 Fuerza para despejar la roca del paso.'
      };
    }
    if (gateKind === 'cut') {
      detectedHm = 'Corte';
    }
  }
  if (detectedHm === 'Corte') {
    return {
      requiresHm: 'Corte',
      blockMsg: working.blockMsg ?? 'Se requiere MO01 Corte para despejar el paso.'
    };
  }
  return { requiresHm: null, blockMsg: working.blockMsg };
}

function tryStitchGuideChainWithLedgeMode(
  guideChain: readonly RouteWaypoint[],
  ctx: TopologyCompilationContext,
  allowWater: boolean,
  ledgeMode: LedgeTraversalMode
): readonly RouteWaypoint[] | null {
  const stitched: RouteWaypoint[] = [];
  for (let i = 0; i < guideChain.length - 1; i++) {
    const segStart = guideChain[i]!;
    const segEnd = guideChain[i + 1]!;
    const isInteriorSeaLeg = allowWater && i > 0 && i < guideChain.length - 2;
    const segment = tryFindBuildingSafeConnectorPath(
      segStart,
      segEnd,
      ctx,
      allowWater,
      isInteriorSeaLeg,
      ledgeMode
    );
    if (!segment) return null;
    appendUniqueWaypoints(stitched, segment);
  }
  return stitched.length >= 2 ? densifyOrthogonalChain(stitched) : null;
}

function stitchConnectorGuideChain(
  fromPt: RouteWaypoint,
  guideWaypoints: readonly RouteWaypoint[],
  toPt: RouteWaypoint,
  ctx: TopologyCompilationContext,
  allowWater: boolean,
  ledgeMode: LedgeTraversalMode = 'bidirectional'
): readonly RouteWaypoint[] {
  const guideChain: RouteWaypoint[] = [fromPt];
  for (const wp of guideWaypoints) {
    guideChain.push(snapPointToNavigableCell(wp, ctx.navGrid, allowWater));
  }
  guideChain.push(toPt);

  const primary = tryStitchGuideChainWithLedgeMode(guideChain, ctx, allowWater, ledgeMode);
  if (primary) return primary;

  // Authentic FireRed asymmetric ledge loops (e.g. R5, R9, R22) jump downhill ledges in
  // the forward direction and use an alternate return lane in reverse.
  if (ctx.strictTransitableMask && ledgeMode === 'bidirectional') {
    const forwardGuide = tryStitchGuideChainWithLedgeMode(
      guideChain,
      ctx,
      allowWater,
      'forward_only'
    );
    if (forwardGuide) return forwardGuide;
  }

  // Discard broken intermediate guide waypoints and compute a clean direct obstacle-free
  // path between endpoints (trying bidirectional first, then directed forward on strict rasters).
  const direct =
    tryFindBuildingSafeConnectorPath(fromPt, toPt, ctx, allowWater, false, ledgeMode) ??
    (ctx.strictTransitableMask && ledgeMode === 'bidirectional'
      ? tryFindBuildingSafeConnectorPath(fromPt, toPt, ctx, allowWater, false, 'forward_only')
      : null);
  if (direct) return densifyOrthogonalChain(direct);

  return densifyOrthogonalChain(
    findBuildingSafeConnectorPath(fromPt, toPt, ctx, allowWater, false, ledgeMode)
  );
}

function tryFindDryCorridorConnectorPath(
  start: RouteWaypoint,
  end: RouteWaypoint,
  bounds: CorridorTileBounds,
  ctx: Pick<TopologyCompilationContext, 'widthTiles' | 'navGrid'>,
  ledgeMode: LedgeTraversalMode = 'bidirectional'
): readonly RouteWaypoint[] | null {
  const { navGrid } = ctx;
  if (navGrid.isOpenWater(start.x, start.y) || navGrid.isOpenWater(end.x, end.y)) {
    return null;
  }
  for (const allowHmGate of [false, true]) {
    for (const blockNpcs of [true, false]) {
      const path = runDirectionalCorridorDijkstra(
        start,
        end,
        bounds,
        ctx.widthTiles,
        (cx, cy, nx, ny, dy, nKey, endKey) => {
          if (!isStepAllowedByLedgeMode(navGrid, cx, cy, nx, ny, ledgeMode)) return null;
          if (nKey !== endKey) {
            if (isTileBlockedByNavigation(navGrid, nx, ny, allowHmGate)) return null;
            if (blockNpcs && navGrid.hasNpc(nx, ny)) return null;
            if (navGrid.isOpenWater(nx, ny)) return null;
          }
          const npcCost = navGrid.hasNpc(nx, ny) ? NPC_AVOIDANCE_PENALTY_COST : 0;
          if (navGrid.isStreet(nx, ny)) return computeRoadStepCost(nx, ny, dy, navGrid);
          return OFF_STREET_BEACH_TRAVERSAL_COST + npcCost;
        }
      );
      if (path && path.length >= 2) return path;
    }
  }
  return null;
}

function resolveRawEdgePaintedPath(
  route: RouteEdge,
  fromNode: AdventureWorldNode,
  toNode: AdventureWorldNode,
  ctx: TopologyCompilationContext
): readonly RouteWaypoint[] {
  const fromPt: RouteWaypoint = { x: fromNode.gridX, y: fromNode.gridY };
  const toPt: RouteWaypoint = { x: toNode.gridX, y: toNode.gridY };
  const ledgeMode: LedgeTraversalMode = route.isOneWayForward ? 'forward_only' : 'bidirectional';

  if (route.isTransitCaveWarp) {
    return [fromPt, toPt];
  }

  if (!route.isSeaRoute) {
    if (!route.isWaterCrossing && ctx.strictTransitableMask && route.waypoints.length >= 2) {
      return stitchConnectorGuideChain(fromPt, route.waypoints, toPt, ctx, false, ledgeMode);
    }
    const corridor = computeEdgeCorridorBounds(
      fromPt,
      toPt,
      route.waypoints,
      ctx.widthTiles,
      ctx.heightTiles
    );
    const painted = findPaintedRoadBridgePath(fromPt, toPt, corridor, ctx, ledgeMode);
    if (painted && painted.length >= 2) {
      return painted;
    }
    if (!route.isWaterCrossing) {
      if (route.waypoints.length >= 2) {
        return stitchConnectorGuideChain(fromPt, route.waypoints, toPt, ctx, false, ledgeMode);
      }
      return densifyOrthogonalChain(
        findBuildingSafeConnectorPath(fromPt, toPt, ctx, false, false, ledgeMode)
      );
    }
    // Bridged corridors (e.g. coastal bridges, cycling viaducts) also carry isWaterCrossing=true:
    // prefer a continuous dry road/bridge path inside the route corridor before allowing Surf water.
    const dryCorridorPath = tryFindDryCorridorConnectorPath(fromPt, toPt, corridor, ctx, ledgeMode);
    if (dryCorridorPath) {
      return dryCorridorPath;
    }
  }

  // Sea routes & inland Surf rivers: route EVERY consecutive pair (from -> wp[0] -> ... -> to)
  // through WorldNavigationGrid so maritime rocks, islets, deep ocean, and city buildings are ALWAYS avoided.
  return stitchConnectorGuideChain(fromPt, route.waypoints, toPt, ctx, true, ledgeMode);
}

function scanAndIndexUnbridgedWater(
  path: readonly RouteWaypoint[],
  ctx: TopologyCompilationContext
): number {
  let unbridgedCount = 0;
  for (const wp of path) {
    if (ctx.navGrid.isOpenWater(wp.x, wp.y)) {
      unbridgedCount++;
      ctx.unbridgedWaterTileIds.add(tileKey(wp.x, wp.y, ctx.widthTiles));
    }
  }
  return unbridgedCount;
}

function orientWorkingEdgeWaypoints(
  edge: Pick<MutableWorkingEdge, 'fromNodeId' | 'waypoints'>,
  fromId: DisplayText
): readonly RouteWaypoint[] {
  if (edge.fromNodeId === fromId) return edge.waypoints;
  return edge.waypoints.toReversed();
}

function scanNearestPredicateTile(
  center: RouteWaypoint,
  radius: number,
  widthTiles: number,
  heightTiles: number,
  isEligible: (x: number, y: number) => boolean
): RouteWaypoint | null {
  let bestSeed: RouteWaypoint | null = null;
  let bestDist = Infinity;
  const minY = Math.max(0, center.y - radius);
  const maxY = Math.min(heightTiles - 1, center.y + radius);
  const minX = Math.max(0, center.x - radius);
  const maxX = Math.min(widthTiles - 1, center.x + radius);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!isEligible(x, y)) continue;
      const d = Math.hypot(x - center.x, y - center.y);
      if (d < bestDist) {
        bestDist = d;
        bestSeed = { x, y };
      }
    }
  }
  return bestSeed;
}

function detectSettlementFlags(layout: SettlementLayoutResult | undefined): {
  readonly hasPokecenter: boolean;
  readonly hasGym: boolean;
  readonly hasShop: boolean;
} {
  let hasPokecenter = false;
  let hasGym = false;
  let hasShop = false;
  if (!layout) return { hasPokecenter, hasGym, hasShop };

  for (const building of layout.buildings) {
    if (building.type === 'pokecenter') hasPokecenter = true;
    else if (building.type === 'gym' || building.type === 'dojo') hasGym = true;
    else if (building.type === 'pokemart' || building.type === 'dept_store') hasShop = true;
  }
  return { hasPokecenter, hasGym, hasShop };
}

function classifyPoiNodeRole(poi: POINode): AdventureNodeRole {
  if (isPrimaryNode(poi)) return 'settlement';
  if (poi.type === 'cave_entrance') return 'cave';
  return 'landmark';
}

function resolveStartNodeId(nodes: readonly AdventureWorldNode[]): DisplayText {
  if (nodes.length === 0) return '';
  const pallet = nodes.find((n) => n.id === 'pallet');
  if (pallet) return pallet.id;

  const primaries = nodes.filter((n) => n.isPrimary);
  const candidates = primaries.length > 0 ? primaries : nodes;
  let best = candidates[0]!;
  for (const candidate of candidates) {
    if (candidate.progressionIndex < best.progressionIndex) {
      best = candidate;
    }
  }
  return best.id;
}

function isShortGateAccessEdge(edge: MutableWorkingEdge): boolean {
  return (
    edge.waypoints.length <= SHORT_GATE_LINK_MAX_TILES ||
    edge.id.includes('gate_link') ||
    edge.name.startsWith('Acceso')
  );
}

function mergeShortGateLinkEdges(
  nodesById: Map<DisplayText, AdventureWorldNode>,
  workingEdges: MutableWorkingEdge[]
): MutableWorkingEdge[] {
  let edges = [...workingEdges];
  const gateNodes = [...nodesById.values()].filter((n) => n.type === 'route_gate');

  for (const gate of gateNodes) {
    const incident = edges.filter((e) => e.fromNodeId === gate.id || e.toNodeId === gate.id);
    if (incident.length !== 2) continue;

    const eA = incident[0]!;
    const eB = incident[1]!;
    if (eA.isTransitCaveWarp || eB.isTransitCaveWarp) continue;

    const aIsShort = isShortGateAccessEdge(eA);
    const bIsShort = isShortGateAccessEdge(eB);
    const sameNumber =
      eA.routeNumber !== undefined &&
      eB.routeNumber !== undefined &&
      eA.routeNumber === eB.routeNumber;
    if (!aIsShort && !bIsShort && !sameNumber) continue;

    const primaryEdge = aIsShort && !bIsShort ? eB : eA;
    const otherA = eA.fromNodeId === gate.id ? eA.toNodeId : eA.fromNodeId;
    const otherB = eB.fromNodeId === gate.id ? eB.toNodeId : eB.fromNodeId;
    if (otherA === otherB) continue;

    const pathA = orientWorkingEdgeWaypoints(eA, otherA);
    const pathB = orientWorkingEdgeWaypoints(eB, gate.id);
    const mergedWaypoints = stitchTwoPaths(pathA, pathB);
    const requiresHm = eA.requiresHm ?? eB.requiresHm;

    const combinedBoxes = [...(eA.parcelBoxes ?? []), ...(eB.parcelBoxes ?? [])];
    const merged: MutableWorkingEdge = {
      id: primaryEdge.id,
      name: primaryEdge.name,
      fromNodeId: otherA,
      toNodeId: otherB,
      anchor: primaryEdge.anchor ?? eA.anchor ?? eB.anchor,
      waypoints: mergedWaypoints,
      parcelBoxes: combinedBoxes.length > 0 ? combinedBoxes : undefined,
      distance: eA.distance + eB.distance,
      routeNumber: primaryEdge.routeNumber,
      isSeaRoute: eA.isSeaRoute || eB.isSeaRoute,
      isWaterCrossing: eA.isWaterCrossing || eB.isWaterCrossing,
      isTransitCaveWarp: false,
      ...(eA.isOneWayForward || eB.isOneWayForward ? { isOneWayForward: true } : {}),
      requiresHm,
      blockMsg: primaryEdge.blockMsg ?? eA.blockMsg ?? eB.blockMsg,
      gate: primaryEdge.gate ?? eA.gate ?? eB.gate,
      fishingOverride: primaryEdge.fishingOverride ?? eA.fishingOverride ?? eB.fishingOverride
    };

    edges = edges.filter((e) => e.id !== eA.id && e.id !== eB.id);
    edges.push(merged);
    nodesById.delete(gate.id);
  }

  return edges;
}

function pickClosestIndexToAnchor(
  indices: readonly number[],
  waypoints: readonly RouteWaypoint[],
  anchor: RouteWaypoint
): number {
  let bestIdx = indices[0]!;
  let bestDist = Infinity;
  for (const idx of indices) {
    const wp = waypoints[idx]!;
    const dist = Math.hypot(wp.x - anchor.x, wp.y - anchor.y);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = idx;
    }
  }
  return bestIdx;
}

function resolveExteriorRouteMidpointIndex(
  waypoints: readonly RouteWaypoint[],
  preferDryRoad: boolean,
  ctx: Pick<TopologyCompilationContext, 'widthTiles' | 'navGrid' | 'settlementInteriorKeys'>,
  preferredAnchor?: RouteWaypoint
): number | null {
  const exteriorIndices: number[] = [];
  const dryIndices: number[] = [];
  const dryRoadIndices: number[] = [];
  for (let i = 1; i < waypoints.length - 1; i++) {
    const wp = waypoints[i]!;
    const key = tileKey(wp.x, wp.y, ctx.widthTiles);
    if (ctx.settlementInteriorKeys.has(key) || ctx.navGrid.gateInteriorTileIds.has(key)) {
      continue;
    }
    exteriorIndices.push(i);
    if (
      preferDryRoad &&
      !ctx.navGrid.isOpenWater(wp.x, wp.y) &&
      !ctx.navGrid.isSolidBlocked(wp.x, wp.y)
    ) {
      dryIndices.push(i);
      if (ctx.navGrid.isStreet(wp.x, wp.y) || ctx.navGrid.isBridge(wp.x, wp.y)) {
        dryRoadIndices.push(i);
      }
    }
  }
  if (preferredAnchor) {
    const anchorPool = preferDryRoad && dryIndices.length > 0 ? dryIndices : exteriorIndices;
    if (anchorPool.length > 0) {
      return pickClosestIndexToAnchor(anchorPool, waypoints, preferredAnchor);
    }
  }
  if (preferDryRoad && dryRoadIndices.length > 0) {
    return dryRoadIndices[Math.floor(dryRoadIndices.length / 2)]!;
  }
  if (preferDryRoad && dryIndices.length > 0) {
    return dryIndices[Math.floor(dryIndices.length / 2)]!;
  }
  if (exteriorIndices.length > 0) {
    return exteriorIndices[Math.floor(exteriorIndices.length / 2)]!;
  }
  return null;
}

function promoteRoutesToMidpointStops(
  nodesById: Map<DisplayText, AdventureWorldNode>,
  workingEdges: readonly MutableWorkingEdge[],
  ctx: TopologyCompilationContext
): MutableWorkingEdge[] {
  const outputEdges: MutableWorkingEdge[] = [];

  for (const edge of workingEdges) {
    const isUndergroundAccessSpur =
      ctx.undergroundPortalIds.has(edge.fromNodeId) || ctx.undergroundPortalIds.has(edge.toNodeId);
    const isAuxiliaryLandmarkLink =
      edge.id.endsWith('_link') &&
      (nodesById.get(edge.fromNodeId)?.role === 'landmark' ||
        nodesById.get(edge.toNodeId)?.role === 'landmark');
    const canPromote =
      !edge.isTransitCaveWarp &&
      !isUndergroundAccessSpur &&
      !isAuxiliaryLandmarkLink &&
      edge.waypoints.length >= MIN_ROUTE_STOP_PROMOTION_TILES;
    const preferDryRoad = !edge.isSeaRoute && edge.requiresHm !== 'Surf';
    const midIndex = canPromote
      ? resolveExteriorRouteMidpointIndex(edge.waypoints, preferDryRoad, ctx, edge.anchor)
      : null;
    if (midIndex === null) {
      outputEdges.push(edge);
      continue;
    }
    const midWp = edge.waypoints[midIndex]!;
    const prevWp = edge.waypoints[Math.max(0, midIndex - 1)]!;
    const nextWp = edge.waypoints[Math.min(edge.waypoints.length - 1, midIndex + 1)]!;
    const routeStopId = `route_${edge.id}` as DisplayText;
    const anchorOnWater = ctx.navGrid.isOpenWater(midWp.x, midWp.y);
    const huntPatches = detectReachableWildHuntPatches({
      anchor: midWp,
      boxes: edge.parcelBoxes ?? [],
      routeWaypoints: edge.waypoints,
      navGrid: ctx.navGrid,
      tallGrassGrid: ctx.tallGrassGrid,
      settlementInteriorKeys: ctx.settlementInteriorKeys,
      allowSurfForGrass: edge.isSeaRoute || edge.isWaterCrossing || anchorOnWater,
      allowCoastalWaterMargin: false
    });
    const grassTiles = huntPatches.tallGrassTiles;
    const rawWaterState = resolveWaterHuntWithOverride(
      huntPatches.waterHuntTiles,
      edge.fishingOverride,
      midWp,
      ctx.widthTiles,
      ctx.heightTiles,
      ctx.navGrid
    );
    const waterState = sanitizeExteriorWaterHuntState({
      waterState: rawWaterState,
      anchor: midWp,
      anchorOnWater,
      isCaveNode: false,
      hasManualFishingOverride: edge.fishingOverride === 'allow',
      navGrid: ctx.navGrid
    });
    const centeredAnchorPx = resolveCenteredRoadPointPixel(midWp, prevWp, nextWp, ctx.navGrid);

    const routeStopNode: AdventureWorldNode = {
      id: routeStopId,
      name: edge.name,
      type: edge.isSeaRoute ? 'water_landmark' : 'dungeon_forest',
      role: 'route_stop',
      gridX: midWp.x,
      gridY: midWp.y,
      pixelX: centeredAnchorPx.x,
      pixelY: centeredAnchorPx.y,
      elevation: 0,
      tier: 0,
      progressionIndex: 500,
      isPrimary: false,
      isFlyable: false,
      hasPokecenter: false,
      hasGym: false,
      hasShop: false,
      hasPort: false,
      isOnWater: anchorOnWater,
      hasTallGrass: grassTiles.length > 0,
      tallGrassTiles: grassTiles,
      hasWaterHunt: waterState.hasWaterHunt,
      waterHuntTiles: waterState.waterHuntTiles,
      ...(edge.fishingOverride === 'allow' ? { hasManualFishingOverride: true } : {}),
      ...(edge.fishingOverride ? { fishingOverride: edge.fishingOverride } : {}),
      ...(edge.parcelBoxes && edge.parcelBoxes.length > 0
        ? { huntParcelBoxes: edge.parcelBoxes }
        : {}),
      huntRouteWaypoints: edge.waypoints,
      huntAllowSurfForGrass: edge.isSeaRoute || edge.isWaterCrossing || anchorOnWater,
      huntAllowCoastalWaterMargin: false
    };
    nodesById.set(routeStopId, routeStopNode);

    const firstHalfWps = edge.waypoints.slice(0, midIndex + 1);
    const secondHalfWps = edge.waypoints.slice(midIndex);
    const halfDist = Math.max(1, Math.round(edge.distance / 2));

    const firstWater = scanAndIndexUnbridgedWater(firstHalfWps, ctx);
    const secondWater = scanAndIndexUnbridgedWater(secondHalfWps, ctx);
    const firstNeedsSurf = firstWater > 0 || (edge.isSeaRoute && edge.requiresHm === 'Surf');
    const secondNeedsSurf = secondWater > 0 || (edge.isSeaRoute && edge.requiresHm === 'Surf');
    const firstOneWay =
      Boolean(edge.isOneWayForward) && !isWaypointsReverseLedgeSafe(firstHalfWps, ctx.navGrid);
    const secondOneWay =
      Boolean(edge.isOneWayForward) && !isWaypointsReverseLedgeSafe(secondHalfWps, ctx.navGrid);
    const gateScope = edge.gate?.scope ?? 'both';
    const firstHalfGate =
      edge.gate && (gateScope === 'both' || gateScope === 'from_to_route') ? edge.gate : undefined;
    const secondHalfGate =
      edge.gate && (gateScope === 'both' || gateScope === 'route_to_to') ? edge.gate : undefined;

    outputEdges.push(
      {
        id: `${edge.id}_a` as DisplayText,
        name: edge.name,
        fromNodeId: edge.fromNodeId,
        toNodeId: routeStopId,
        waypoints: firstHalfWps,
        distance: halfDist,
        routeNumber: edge.routeNumber,
        isSeaRoute: edge.isSeaRoute,
        isWaterCrossing: edge.isWaterCrossing || firstWater > 0,
        isTransitCaveWarp: false,
        ...(firstOneWay ? { isOneWayForward: true } : {}),
        requiresHm: firstNeedsSurf ? 'Surf' : null,
        blockMsg: firstNeedsSurf ? 'Requiere MO Surf para navegar por el agua' : null,
        gate: firstHalfGate
      },
      {
        id: `${edge.id}_b` as DisplayText,
        name: edge.name,
        fromNodeId: routeStopId,
        toNodeId: edge.toNodeId,
        waypoints: secondHalfWps,
        distance: halfDist,
        routeNumber: edge.routeNumber,
        isSeaRoute: edge.isSeaRoute,
        isWaterCrossing: edge.isWaterCrossing || secondWater > 0,
        isTransitCaveWarp: false,
        ...(secondOneWay ? { isOneWayForward: true } : {}),
        requiresHm: secondNeedsSurf ? 'Surf' : null,
        blockMsg: secondNeedsSurf ? 'Requiere MO Surf para navegar por el agua' : null,
        gate: secondHalfGate
      }
    );
  }

  return outputEdges;
}

function orientWorkingEdgeLedgeSafe(
  edge: MutableWorkingEdge,
  fromId: DisplayText,
  ctx: TopologyCompilationContext
): readonly RouteWaypoint[] {
  if (edge.fromNodeId === fromId || edge.isTransitCaveWarp || edge.waypoints.length < 2) {
    return orientWorkingEdgeWaypoints(edge, fromId);
  }
  if (isWaypointsReverseLedgeSafe(edge.waypoints, ctx.navGrid)) {
    return edge.waypoints.toReversed();
  }
  const revStart = edge.waypoints[edge.waypoints.length - 1]!;
  const revEnd = edge.waypoints[0]!;
  const revPath = tryFindBuildingSafeConnectorPath(
    revStart,
    revEnd,
    ctx,
    edge.isSeaRoute || edge.isWaterCrossing,
    false,
    'forward_only'
  );
  return revPath && revPath.length >= 2
    ? densifyOrthogonalChain(revPath)
    : edge.waypoints.toReversed();
}

function resolvePortalConnectorSegment(
  start: RouteWaypoint,
  end: RouteWaypoint,
  ctx: TopologyCompilationContext
): readonly RouteWaypoint[] | null {
  return (
    tryFindBuildingSafeConnectorPath(start, end, ctx, false, false, 'bidirectional') ??
    (ctx.strictTransitableMask
      ? tryFindBuildingSafeConnectorPath(start, end, ctx, false, false, 'forward_only')
      : null)
  );
}

function enforceGatePortalTraversal(
  gateId: DisplayText,
  pathA: readonly RouteWaypoint[],
  pathB: readonly RouteWaypoint[],
  stitched: readonly RouteWaypoint[],
  ctx: TopologyCompilationContext
): readonly RouteWaypoint[] {
  const portal = ctx.gateGeometryById.get(gateId);
  if (!portal || pathA.length < 2 || pathB.length < 2) return stitched;

  const portalKeySet = new Set(portal.portalTiles.map((pt) => tileKey(pt.x, pt.y, ctx.widthTiles)));
  if (stitched.some((wp) => portalKeySet.has(tileKey(wp.x, wp.y, ctx.widthTiles)))) {
    return stitched;
  }

  const startWp = pathA[0]!;
  const endWp = pathB[pathB.length - 1]!;
  const firstExteriorA =
    pathA.findLast((w) => !portalKeySet.has(tileKey(w.x, w.y, ctx.widthTiles))) ?? startWp;
  const firstExteriorB =
    pathB.find((w) => !portalKeySet.has(tileKey(w.x, w.y, ctx.widthTiles))) ?? endWp;

  const orderedDoorsteps = portal.doorstepTiles.toSorted(
    (a, b) =>
      Math.hypot(a.x - firstExteriorA.x, a.y - firstExteriorA.y) -
      Math.hypot(b.x - firstExteriorA.x, b.y - firstExteriorA.y)
  );
  const entryDoor = orderedDoorsteps[0];
  const exitDoor = [...portal.doorstepTiles]
    .filter((d) =>
      portal.orientation === 'horizontal'
        ? Math.sign(d.x - portal.anchorTile.x) !==
          Math.sign((entryDoor?.x ?? portal.anchorTile.x) - portal.anchorTile.x)
        : Math.sign(d.y - portal.anchorTile.y) !==
          Math.sign((entryDoor?.y ?? portal.anchorTile.y) - portal.anchorTile.y)
    )
    .sort(
      (a, b) =>
        Math.hypot(a.x - firstExteriorB.x, a.y - firstExteriorB.y) -
        Math.hypot(b.x - firstExteriorB.x, b.y - firstExteriorB.y)
    )[0];

  if (!entryDoor || !exitDoor) return stitched;

  const prePortal = resolvePortalConnectorSegment(startWp, entryDoor, ctx);
  const throughPortal = resolvePortalConnectorSegment(entryDoor, exitDoor, ctx);
  const postPortal = resolvePortalConnectorSegment(exitDoor, endWp, ctx);
  if (!prePortal || !throughPortal || !postPortal) {
    return stitched;
  }
  return pruneBacktrackLoops([...prePortal, ...throughPortal, ...postPortal]);
}

function mergeStitchedGateRules(
  gateA: RouteGateRule | undefined,
  gateB: RouteGateRule | undefined
): { readonly gate?: RouteGateRule; readonly isComposite: boolean } {
  if (!gateA) return { gate: gateB, isComposite: false };
  if (!gateB || gateA === gateB) return { gate: gateA, isComposite: false };
  if (gateA.mode === 'any' || gateB.mode === 'any' || gateA.allOf || gateB.allOf) {
    const subA = gateA.allOf ?? [gateA];
    const subB = gateB.allOf ?? [gateB];
    return {
      isComposite: true,
      gate: {
        mode: 'all',
        conditions: [...gateA.conditions, ...gateB.conditions],
        allOf: [...subA, ...subB],
        ...(gateA.blockMessage ? { blockMessage: gateA.blockMessage } : {}),
        ...(gateA.obstaclePosition ? { obstaclePosition: gateA.obstaclePosition } : {})
      }
    };
  }
  return {
    isComposite: true,
    gate: {
      mode: 'all',
      conditions: [...gateA.conditions, ...gateB.conditions],
      ...(gateA.blockMessage ? { blockMessage: gateA.blockMessage } : {}),
      ...(gateA.obstaclePosition ? { obstaclePosition: gateA.obstaclePosition } : {})
    }
  };
}

function contractPassthroughHelpers(
  nodesById: Map<DisplayText, AdventureWorldNode>,
  workingEdges: readonly MutableWorkingEdge[],
  ctx: TopologyCompilationContext
): MutableWorkingEdge[] {
  let edges = [...workingEdges];
  const passthroughNodes = [...nodesById.values()].filter(
    (n) => n.type === 'route_gate' || n.type === 'route_junction'
  );

  for (const helper of passthroughNodes) {
    const incident = edges.filter((e) => e.fromNodeId === helper.id || e.toNodeId === helper.id);
    edges = edges.filter((e) => e.fromNodeId !== helper.id && e.toNodeId !== helper.id);

    for (let i = 0; i < incident.length; i++) {
      for (let j = i + 1; j < incident.length; j++) {
        const eA = incident[i]!;
        const eB = incident[j]!;
        const otherA = eA.fromNodeId === helper.id ? eA.toNodeId : eA.fromNodeId;
        const otherB = eB.fromNodeId === helper.id ? eB.toNodeId : eB.fromNodeId;
        if (otherA === otherB) continue;

        const pathA = orientWorkingEdgeLedgeSafe(eA, otherA, ctx);
        const pathB = orientWorkingEdgeLedgeSafe(eB, helper.id, ctx);
        const rawStitched = stitchTwoPaths(pathA, pathB);
        const stitchedWaypoints =
          helper.type === 'route_gate'
            ? enforceGatePortalTraversal(helper.id, pathA, pathB, rawStitched, ctx)
            : rawStitched;
        const requiresHm = eA.requiresHm ?? eB.requiresHm;
        const mergedGate = mergeStitchedGateRules(eA.gate, eB.gate);

        edges.push({
          id: `stitched_${helper.id}_${i}_${j}` as DisplayText,
          name: `${eA.name} · ${eB.name}` as DisplayText,
          fromNodeId: otherA,
          toNodeId: otherB,
          waypoints: stitchedWaypoints,
          distance: eA.distance + eB.distance,
          routeNumber: eA.routeNumber ?? eB.routeNumber,
          isSeaRoute: eA.isSeaRoute || eB.isSeaRoute,
          isWaterCrossing: eA.isWaterCrossing || eB.isWaterCrossing,
          isTransitCaveWarp: false,
          ...(eA.isOneWayForward || eB.isOneWayForward ? { isOneWayForward: true } : {}),
          requiresHm,
          blockMsg: eA.blockMsg ?? eB.blockMsg,
          gate: mergedGate.gate,
          ...(mergedGate.isComposite && incident.length >= 3
            ? { isCompositeStitchedGate: true }
            : {}),
          fishingOverride: eA.fishingOverride ?? eB.fishingOverride
        });
      }
    }

    nodesById.delete(helper.id);
  }

  return edges;
}

/**
 * Produces a deterministic storage key scoping local adventure progress to a specific map.
 */

/**
 * Compiles Continent Studio pipeline outputs into an O(1)-indexed AdventureWorldGraph
 * backed by the unified WorldNavigationGrid collision bitmask (SSoT).
 */
export function buildAdventureWorldGraph(
  input: BuildAdventureWorldGraphInput
): AdventureWorldGraph {
  const { mapKey, continent, pois, routes, wilderness } = input;
  const widthTiles = continent.width;
  const heightTiles = continent.height;

  const navGrid = buildWorldNavigationGrid({
    continent: input.continent,
    pois: input.pois,
    pathGrid: input.pathGrid,
    manualPathGrid: input.manualPathGrid,
    bridgeGrid: input.bridgeGrid,
    maritimeRockObstacles: input.maritimeRockObstacles,
    wilderness: input.wilderness,
    ledges: input.ledges,
    progressionObstacles: input.progressionObstacles,
    microVignettes: input.microVignettes,
    npcs: input.npcs
  });
  const tallGrassTileIds = new Set<number>();
  if (wilderness?.tallGrassGrid) {
    for (let y = 0; y < heightTiles; y++) {
      const row = wilderness.tallGrassGrid[y];
      if (!row) continue;
      for (let x = 0; x < widthTiles; x++) {
        if (row[x]) tallGrassTileIds.add(y * widthTiles + x);
      }
    }
  }

  const settlementInteriorKeys = new Set<number>();
  const gateGeometryById = new Map<
    DisplayText,
    ReturnType<typeof resolveRouteGatePortalGeometry>
  >();
  for (const poi of pois) {
    if (poi.type === 'route_gate') {
      gateGeometryById.set(poi.id, resolveRouteGatePortalGeometry(poi));
      continue;
    }
    if (!poi.urbanLayout) continue;
    if (poi.parcelBox) {
      const maxY = Math.min(heightTiles - 1, poi.parcelBox.y + poi.parcelBox.h - 1);
      const maxX = Math.min(widthTiles - 1, poi.parcelBox.x + poi.parcelBox.w - 1);
      for (let y = Math.max(0, poi.parcelBox.y); y <= maxY; y++) {
        for (let x = Math.max(0, poi.parcelBox.x); x <= maxX; x++) {
          settlementInteriorKeys.add(y * widthTiles + x);
        }
      }
    }
    for (const c of poi.urbanLayout.internalStreets) {
      settlementInteriorKeys.add(c.y * widthTiles + c.x);
    }
    for (const c of poi.urbanLayout.pavedPlazaCells) {
      settlementInteriorKeys.add(c.y * widthTiles + c.x);
    }
  }

  const unbridgedWaterTileIds = new Set<number>();
  const undergroundPortalIds = new Set<DisplayText>();
  for (const poi of pois) {
    if (poi.transitPairId?.startsWith('underground_')) {
      undergroundPortalIds.add(poi.id);
    }
  }

  const ctx: TopologyCompilationContext = {
    widthTiles,
    heightTiles,
    navGrid,
    tallGrassTileIds,
    settlementInteriorKeys,
    gateGeometryById,
    unbridgedWaterTileIds,
    tallGrassGrid: wilderness?.tallGrassGrid,
    undergroundPortalIds,
    strictTransitableMask: Boolean(continent.strictTransitableMask)
  };

  const nodesById = new Map<DisplayText, AdventureWorldNode>();
  for (let i = 0; i < pois.length; i++) {
    const poi = pois[i]!;
    const primary = isPrimaryNode(poi);
    const flags = detectSettlementFlags(poi.urbanLayout);
    const anchor = resolveWalkablePoiAnchor(poi, widthTiles, continent.heightmap, navGrid);
    const anchorIdx = anchor.gridY * widthTiles + anchor.gridX;
    if ((navGrid.flags[anchorIdx]! & NAV_FLAG_BLOCKED_SOLID) === 0) {
      navGrid.flags[anchorIdx] = navGrid.flags[anchorIdx]! | NAV_FLAG_STREET;
    }
    const role = poi.roleOverride ?? classifyPoiNodeRole(poi);
    const isPlayablePoi = poi.type !== 'route_gate' && poi.type !== 'route_junction';
    const anchorOnWater = navGrid.isOpenWater(anchor.gridX, anchor.gridY);
    const huntPatches = isPlayablePoi
      ? detectReachableWildHuntPatches({
          anchor: { x: anchor.gridX, y: anchor.gridY },
          boxes: getPoiMosaicRects(poi),
          navGrid,
          tallGrassGrid: wilderness?.tallGrassGrid,
          allowSurfForGrass: anchorOnWater,
          allowCoastalWaterMargin: true
        })
      : { tallGrassTiles: [], waterHuntTiles: [] };
    const rawWaterState = resolveWaterHuntWithOverride(
      huntPatches.waterHuntTiles,
      poi.fishingOverride,
      { x: anchor.gridX, y: anchor.gridY },
      widthTiles,
      heightTiles,
      navGrid
    );
    const isCavePoi = role === 'cave' || poi.type === 'cave_entrance';
    const waterState = sanitizeExteriorWaterHuntState({
      waterState: rawWaterState,
      anchor: { x: anchor.gridX, y: anchor.gridY },
      anchorOnWater,
      isCaveNode: isCavePoi,
      hasManualFishingOverride: poi.fishingOverride === 'allow',
      navGrid
    });
    const node: AdventureWorldNode = {
      id: poi.id,
      name: poi.name,
      type: poi.type,
      role,
      gridX: anchor.gridX,
      gridY: anchor.gridY,
      pixelX: anchor.gridX * CANVAS_TILE_SIZE + HALF_TILE_PX,
      pixelY: anchor.gridY * CANVAS_TILE_SIZE + HALF_TILE_PX,
      elevation: poi.elevation,
      tier: poi.tier ?? 0,
      progressionIndex: poi.progressionIndex ?? i + 1,
      isPrimary: primary,
      isFlyable: primary && poi.type !== 'cave_entrance',
      hasPokecenter: flags.hasPokecenter,
      hasGym: Boolean(poi.hasGym) || flags.hasGym,
      hasShop: flags.hasShop,
      hasPort: Boolean(poi.hasPort) || poi.type === 'port_dock',
      isOnWater: anchorOnWater,
      hasTallGrass: huntPatches.tallGrassTiles.length > 0,
      tallGrassTiles: huntPatches.tallGrassTiles,
      hasWaterHunt: waterState.hasWaterHunt,
      waterHuntTiles: waterState.waterHuntTiles,
      ...(poi.fishingOverride === 'allow' ? { hasManualFishingOverride: true } : {}),
      ...(poi.fishingOverride ? { fishingOverride: poi.fishingOverride } : {}),
      ...(isPlayablePoi ? { huntParcelBoxes: getPoiMosaicRects(poi) } : {}),
      huntAllowSurfForGrass: anchorOnWater,
      huntAllowCoastalWaterMargin: true,
      urbanLayout: poi.urbanLayout,
      ...(poi.territoryFlagTile ? { territoryFlagTile: poi.territoryFlagTile } : {}),
      ...(poi.mapRouteIdOverride !== undefined
        ? { mapRouteIdOverride: poi.mapRouteIdOverride }
        : {})
    };
    nodesById.set(node.id, node);
  }

  // 1. Resolve painted paths for all raw Continent Studio edges
  const initialEdges: MutableWorkingEdge[] = [];
  for (const route of routes) {
    const fromNode = nodesById.get(route.fromNodeId);
    const toNode = nodesById.get(route.toNodeId);
    if (!fromNode || !toNode) continue;

    const paintedPath = resolveRawEdgePaintedPath(route, fromNode, toNode, ctx);
    const isTransitCaveWarp = Boolean(route.isTransitCaveWarp);
    const isSeaRoute = Boolean(route.isSeaRoute);
    const unbridgedCount = isTransitCaveWarp ? 0 : scanAndIndexUnbridgedWater(paintedPath, ctx);
    const requiresSurf =
      !isTransitCaveWarp && (unbridgedCount > 0 || (isSeaRoute && paintedPath.length === 0));

    initialEdges.push({
      id: route.id,
      name: route.name ?? (route.routeNumber ? `Ruta ${route.routeNumber}` : route.id),
      fromNodeId: route.fromNodeId,
      toNodeId: route.toNodeId,
      anchor: route.anchor,
      waypoints: paintedPath,
      parcelBoxes: route.parcelBoxes,
      distance: Math.max(1, route.distance || paintedPath.length || 1),
      routeNumber: route.routeNumber,
      isSeaRoute,
      isWaterCrossing: Boolean(route.isWaterCrossing) || unbridgedCount > 0,
      isTransitCaveWarp,
      ...(route.isOneWayForward ? { isOneWayForward: true } : {}),
      requiresHm: requiresSurf ? 'Surf' : null,
      blockMsg: requiresSurf ? 'Requiere MO Surf para navegar por el agua' : null,
      gate: route.gate,
      fishingOverride: route.fishingOverride
    });
  }

  // 2. Contract short gate access links -> 3. Promote route midpoints -> 4. Contract remaining gates/junctions
  const gateMergedEdges = mergeShortGateLinkEdges(nodesById, initialEdges);
  const promotedEdges = promoteRoutesToMidpointStops(nodesById, gateMergedEdges, ctx);
  const finalWorkingEdges = contractPassthroughHelpers(nodesById, promotedEdges, ctx);

  // 5. Build initial edges & run Layer 1 (Dual-Portal Caves) + Layer 2 (Route Landmarks & Underground) consolidation
  const rawEdges: AdventureWorldEdge[] = [];
  for (const working of finalWorkingEdges) {
    if (!nodesById.has(working.fromNodeId) || !nodesById.has(working.toNodeId)) continue;
    const hmMeta = resolveHmRequirementFromEdgeWaypoints(working, navGrid);
    rawEdges.push({
      id: working.id,
      name: working.name,
      fromNodeId: working.fromNodeId,
      toNodeId: working.toNodeId,
      waypoints: working.waypoints,
      distance: working.distance,
      routeNumber: working.routeNumber,
      isSeaRoute: working.isSeaRoute,
      isWaterCrossing: working.isWaterCrossing,
      isTransitCaveWarp: working.isTransitCaveWarp,
      ...(working.isOneWayForward ? { isOneWayForward: true } : {}),
      requiresHm: hmMeta.requiresHm,
      blockMsg: hmMeta.blockMsg,
      gate: working.gate ?? null,
      ...(working.isCompositeStitchedGate ? { isCompositeStitchedGate: true } : {})
    });
  }

  const rawPoisById = new Map<DisplayText, POINode>();
  for (const poi of pois) {
    rawPoisById.set(poi.id, poi);
  }
  const afterCaveCollapse = collapseDualPortalCaves({
    nodesById,
    edges: rawEdges,
    rawPoisById,
    heightmap: continent.heightmap,
    navGrid
  });
  const consolidated = absorbRouteLandmarksAndUnderground({
    nodesById: afterCaveCollapse.nodesById,
    edges: afterCaveCollapse.edges,
    rawPoisById
  });

  // 6. Build final O(1) indexed AdventureWorldGraph
  const finalNodesById = consolidated.nodesById;
  const nodes = [...finalNodesById.values()];
  const adjacencyMutable = new Map<DisplayText, AdventureAdjacencyEntry[]>();
  for (const node of nodes) {
    adjacencyMutable.set(node.id, []);
  }

  const edges: AdventureWorldEdge[] = [];
  const edgesById = new Map<DisplayText, AdventureWorldEdge>();

  for (const edge of consolidated.edges) {
    const fromNode = finalNodesById.get(edge.fromNodeId);
    const toNode = finalNodesById.get(edge.toNodeId);
    if (!fromNode || !toNode) continue;

    let finalEdge = edge;
    let allowReverse = false;
    if (edge.isTransitCaveWarp) {
      allowReverse = !edge.isOneWayForward;
    } else if (!edge.isOneWayForward) {
      if (isWaypointsReverseLedgeSafe(edge.waypoints, navGrid)) {
        allowReverse = true;
      } else {
        const revStart = edge.waypoints[edge.waypoints.length - 1] ?? {
          x: toNode.gridX,
          y: toNode.gridY
        };
        const revEnd = edge.waypoints[0] ?? { x: fromNode.gridX, y: fromNode.gridY };
        const revPath = tryFindBuildingSafeConnectorPath(
          revStart,
          revEnd,
          ctx,
          edge.isSeaRoute || edge.isWaterCrossing,
          false,
          'forward_only'
        );
        if (revPath && revPath.length >= 2) {
          finalEdge = { ...edge, reverseWaypoints: densifyOrthogonalChain(revPath) };
          allowReverse = true;
        }
      }
    }

    edges.push(finalEdge);
    edgesById.set(finalEdge.id, finalEdge);
    adjacencyMutable.get(finalEdge.fromNodeId)!.push({
      neighborId: finalEdge.toNodeId,
      edgeId: finalEdge.id,
      cost: finalEdge.distance
    });
    if (allowReverse) {
      adjacencyMutable.get(finalEdge.toNodeId)!.push({
        neighborId: finalEdge.fromNodeId,
        edgeId: finalEdge.id,
        cost: finalEdge.distance
      });
    }
  }

  return {
    mapKey,
    widthTiles,
    heightTiles,
    widthPx: widthTiles * CANVAS_TILE_SIZE,
    heightPx: heightTiles * CANVAS_TILE_SIZE,
    nodes,
    edges,
    nodesById: finalNodesById,
    edgesById,
    adjacency: adjacencyMutable,
    navGrid,
    tallGrassTileIds,
    unbridgedWaterTileIds,
    gateInteriorTileIds: navGrid.gateInteriorTileIds,
    settlementInteriorKeys,
    startNodeId: resolveStartNodeId(nodes)
  };
}
