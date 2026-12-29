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

import { isCaveOrMountainNode } from '@/logic/adventure/poiLabelScale';
import { safeStorage } from '@/logic/utils/storage';
import type { AdventureCardinalDirection } from '@/types/world/adventure';

import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import type {
  AdventureAdjacentButtonInfo,
  AdventureAdjacencyEntry,
  ContinentAdventureBuildingHotspot,
  AdventureCompiledTravelPlan,
  ContinentAdventureHmId,
  ContinentAdventureHuntSurface,
  AdventureInventoryState,
  AdventureLegKind,
  AdventureMapProgressSnapshot,
  AdventureNodeRole,
  AdventurePlannedRoute,
  AdventureRouteSearchResult,
  AdventureTravelLeg,
  AdventureWorldEdge,
  AdventureWorldGraph,
  AdventureWorldNode,
  FishingOverrideMode
} from '../../types/adventure/continentAdventureTypes.ts';
import type { AdventureGateContext, RouteGateRule } from '../../types/adventure/routeGateTypes.ts';
import type { CanonicalPresetId } from '../../types/map/canonicalPresetTypes.ts';
import {
  isPrimaryNode,
  type ParcelBoxRect,
  type POINode,
  type RouteEdge,
  type RouteWaypoint,
  type SettlementLayoutResult,
  type SpriteFacingDirection,
  type TravelTerrainMode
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
  BUILDING_HOTSPOT_META,
  collapseDualPortalCaves,
  stripLandmarkRouteParenSuffix
} from './adventureGraphConsolidation.ts';
import { buildDefaultGateContext, evaluateRouteGate } from './routeGateEvaluator.ts';
import {
  buildActiveObstacleBlockedTileKeys,
  buildActiveObstacleByTileKey,
  type DynamicGateObstacle
} from './routeGateObstacleResolver.ts';
import { detectReachableWildHuntPatches, tileKey } from './wildHuntReachability.ts';
import {
  buildWorldNavigationGrid,
  NAV_FLAG_BLOCKED_SOLID,
  NAV_FLAG_LEDGE_LATERAL,
  NAV_FLAG_LEDGE_SOUTH,
  NAV_FLAG_STREET,
  type WorldNavigationGrid
} from './worldNavigationGrid.ts';

const HALF_TILE_PX = CANVAS_TILE_SIZE / 2;

export const TRAVEL_LEG_SPEED_PX_PER_SEC: Readonly<Record<AdventureLegKind, number>> = {
  walk: 340,
  bike: 620,
  surf: 360,
  fly: 1600,
  cave_warp: 1200,
  gate_pass: 520
};

let travelSpeedOverrides: Partial<Record<AdventureLegKind, number>> = {};

export function setTravelSpeedOverrides(
  overrides: Partial<Record<AdventureLegKind, number>>
): void {
  travelSpeedOverrides = { ...overrides };
}

const MIN_LEG_DURATION_SEC = 0.04;
const CAVE_WARP_DURATION_SEC = 0.55;
const FLY_MIN_DURATION_SEC = 0.45;

/**
 * Computes the canonical GSAP duration (seconds) for a travel or wild-hunt step
 * so route-to-route travel and wild-hunt entry/patrol/return share identical px/sec speed.
 */
export function computeTravelLegDurationSec(lengthPx: number, kind: AdventureLegKind): number {
  if (kind === 'cave_warp') return CAVE_WARP_DURATION_SEC;
  const speed = travelSpeedOverrides[kind] ?? TRAVEL_LEG_SPEED_PX_PER_SEC[kind];
  const safeSpeed = Math.max(20, speed);
  if (kind === 'fly') {
    return Math.max(FLY_MIN_DURATION_SEC, lengthPx / safeSpeed);
  }
  return Math.max(MIN_LEG_DURATION_SEC, lengthPx / safeSpeed);
}
const FLY_COST_DISTANCE_FACTOR = 0.35;
const MAX_ALTERNATIVE_ROUTES = 3;
const PROGRESS_STORAGE_PREFIX = 'poke_vicio_adventure_progress_';

const CARDINAL_OFFSETS: readonly (readonly [number, number])[] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0]
];

const MAX_CORRIDOR_ROAD_VISITED = 24000;
const ROAD_CORRIDOR_MARGIN_TILES = 24;
const BRIDGE_TILE_TRAVERSAL_COST = 0.5;
const ROAD_TILE_TRAVERSAL_COST = 1;
const ROAD_SHOULDER_PENALTY_COST = 2.4;
const ROAD_MEDIAL_ASYMMETRY_PENALTY = 0.25;
const MAX_ROAD_CLEARANCE_SCAN = 3;
const ROAD_CENTER_JUNCTION_HALF_SPAN = 2;
const MAX_CENTER_SHIFT_TILES = 1.5;
const PIXEL_EPSILON = 0.01;
const ROAD_TURN_PENALTY_COST = 1.5;
const OFF_STREET_BEACH_TRAVERSAL_COST = 4.5;
const OFF_STREET_WATER_TRAVERSAL_COST = 7;
const SEA_CHANNEL_WATER_TRAVERSAL_COST = 2;
const NPC_AVOIDANCE_PENALTY_COST = 18;
const ANCHOR_UNBLOCKED_SCAN_RADIUS = 10;
const WIDE_FALLBACK_CORRIDOR_MARGIN_TILES = 96;
const MAX_WIDE_FALLBACK_VISITED = 48000;
const WIDE_FALLBACK_HEURISTIC_WEIGHT = 2.5;
const BFS_UNVISITED_PARENT = -2;
const PATH_STATE_DIR_SLOTS = 5;
const START_DIRECTION_SLOT = 4;
const INTERSECTION_SCORE_BONUS = 3.5;
const SHORT_GATE_LINK_MAX_TILES = 14;
const MIN_ROUTE_STOP_PROMOTION_TILES = 6;
const HASH_STEP_PRIME_A = 73856093;
const HASH_STEP_PRIME_B = 19349663;
const HASH_STEP_PRIME_C = 83492791;

export interface ResolveAdventureMapKeyInput {
  readonly canonicalPresetId?: CanonicalPresetId | null;
  readonly seed: number;
  readonly dimension: number;
  readonly projectName?: string;
}

export interface AdventurePixelPoint {
  readonly x: number;
  readonly y: number;
}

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

export interface WildHuntEntryPlanResult {
  readonly surface: ContinentAdventureHuntSurface;
  readonly targetTile: RouteWaypoint;
  readonly waterTile?: RouteWaypoint;
  readonly facing?: SpriteFacingDirection;
  readonly legs: readonly AdventureTravelLeg[];
  readonly totalDurationSec: number;
}

export interface WildHuntPlanOptions {
  readonly allowSurf: boolean;
  readonly hasBike?: boolean;
  readonly blockedTileKeys?: ReadonlySet<number>;
  readonly tallGrassTilesOverride?: readonly RouteWaypoint[];
  readonly waterHuntTilesOverride?: readonly RouteWaypoint[];
}

export interface LiveNodeWildHuntState {
  readonly tallGrassTiles: readonly RouteWaypoint[];
  readonly waterHuntTiles: readonly RouteWaypoint[];
  readonly hasTallGrass: boolean;
  readonly hasWaterHunt: boolean;
  readonly blockedTallGrassReason: DisplayText | null;
  readonly blockedWaterReason: DisplayText | null;
}

export interface LiveNodeWildHuntOptions {
  readonly allowSurf?: boolean;
}

export interface PickNextWildHuntStepOptions {
  readonly blockedTileKeys?: ReadonlySet<number>;
  readonly widthTiles?: number;
  readonly tilesOverride?: readonly RouteWaypoint[];
}

interface RawTravelSegment {
  readonly kind: AdventureLegKind;
  readonly terrain: TravelTerrainMode;
  readonly direction: SpriteFacingDirection;
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
  readonly startNodeId: DisplayText;
  readonly targetNodeId: DisplayText;
}

interface DijkstraPathResult {
  readonly nodeIds: readonly DisplayText[];
  readonly edgeIds: readonly DisplayText[];
  readonly totalCost: number;
}

interface CorridorTileBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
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

function buildAdjacentFallbackWaterTile(
  anchor: RouteWaypoint,
  widthTiles: number,
  heightTiles: number,
  navGrid?: WorldNavigationGrid
): RouteWaypoint {
  const candidates: readonly RouteWaypoint[] = [
    { x: anchor.x, y: anchor.y + 1 },
    { x: anchor.x, y: anchor.y - 1 },
    { x: anchor.x + 1, y: anchor.y },
    { x: anchor.x - 1, y: anchor.y }
  ];
  for (const cand of candidates) {
    if (cand.x < 0 || cand.y < 0 || cand.x >= widthTiles || cand.y >= heightTiles) continue;
    if (navGrid && (navGrid.isSolidBlocked(cand.x, cand.y) || navGrid.hasNpc(cand.x, cand.y))) {
      continue;
    }
    return cand;
  }
  return anchor;
}

interface ExteriorWaterHuntSanitizeInput {
  readonly waterState: {
    readonly hasWaterHunt: boolean;
    readonly waterHuntTiles: readonly RouteWaypoint[];
  };
  readonly anchor: RouteWaypoint;
  readonly anchorOnWater: boolean;
  readonly isCaveNode: boolean;
  readonly hasManualFishingOverride: boolean;
  readonly navGrid: WorldNavigationGrid;
  readonly blockedTileKeys?: ReadonlySet<number>;
}

function sanitizeExteriorWaterHuntState(input: ExteriorWaterHuntSanitizeInput): {
  readonly hasWaterHunt: boolean;
  readonly waterHuntTiles: readonly RouteWaypoint[];
} {
  const {
    waterState,
    anchor,
    anchorOnWater,
    isCaveNode,
    hasManualFishingOverride,
    navGrid,
    blockedTileKeys
  } = input;
  if (!waterState.hasWaterHunt || anchorOnWater || isCaveNode || hasManualFishingOverride) {
    return waterState;
  }
  const dryDistByKey = computeDryWalkDistancesFromAnchor(navGrid, anchor, blockedTileKeys);
  const reachableShore =
    findReachableShoreMatchForWaterTiles(
      navGrid,
      waterState.waterHuntTiles,
      dryDistByKey,
      blockedTileKeys
    ) ?? findAnyReachableDryShoreMatch(navGrid, dryDistByKey, blockedTileKeys);
  if (!reachableShore) {
    return { hasWaterHunt: false, waterHuntTiles: [] };
  }
  return waterState;
}

function resolveWaterHuntWithOverride(
  detectedTiles: readonly RouteWaypoint[],
  override: FishingOverrideMode | undefined,
  anchor: RouteWaypoint,
  widthTiles: number,
  heightTiles: number,
  navGrid: WorldNavigationGrid
): { readonly hasWaterHunt: boolean; readonly waterHuntTiles: readonly RouteWaypoint[] } {
  if (override === 'deny') {
    return { hasWaterHunt: false, waterHuntTiles: [] };
  }
  if (override === 'allow') {
    const tiles =
      detectedTiles.length > 0
        ? detectedTiles
        : [buildAdjacentFallbackWaterTile(anchor, widthTiles, heightTiles, navGrid)];
    return { hasWaterHunt: true, waterHuntTiles: tiles };
  }
  return { hasWaterHunt: detectedTiles.length > 0, waterHuntTiles: detectedTiles };
}

function forEachOrthogonalStep(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  visit: (gx: number, gy: number) => void
): void {
  let cx = x0;
  let cy = y0;
  visit(cx, cy);
  const stepX = x1 > cx ? 1 : x1 < cx ? -1 : 0;
  while (cx !== x1) {
    cx += stepX;
    visit(cx, cy);
  }
  const stepY = y1 > cy ? 1 : y1 < cy ? -1 : 0;
  while (cy !== y1) {
    cy += stepY;
    visit(cx, cy);
  }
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

function isLedgeTile(navGrid: WorldNavigationGrid, x: number, y: number): boolean {
  if (!navGrid.isInBounds(x, y)) return false;
  return (
    (navGrid.flags[y * navGrid.width + x]! & (NAV_FLAG_LEDGE_SOUTH | NAV_FLAG_LEDGE_LATERAL)) !== 0
  );
}

function snapPointToNavigableCell(
  pt: RouteWaypoint,
  navGrid: WorldNavigationGrid,
  allowWater: boolean
): RouteWaypoint {
  const isCleanCell = (x: number, y: number, allowNpcFallback: boolean): boolean =>
    !navGrid.isSolidBlocked(x, y) &&
    !isLedgeTile(navGrid, x, y) &&
    (allowWater || !navGrid.isOpenWater(x, y)) &&
    (allowNpcFallback || !navGrid.hasNpc(x, y));

  if (isCleanCell(pt.x, pt.y, false)) {
    return pt;
  }
  interface NavRingSearchParams {
    readonly pt: RouteWaypoint;
    readonly r: number;
    readonly navGrid: WorldNavigationGrid;
    readonly isCleanCell: (x: number, y: number, allowNpc: boolean) => boolean;
    readonly allowNpc: boolean;
  }

  function searchNavRingClosest(params: NavRingSearchParams): {
    readonly street: RouteWaypoint | null;
    readonly open: RouteWaypoint | null;
    readonly openDist: number;
  } {
    const { pt, r, navGrid, isCleanCell, allowNpc } = params;
    let bestStreet: RouteWaypoint | null = null;
    let bestStreetDist = Infinity;
    let bestOpen: RouteWaypoint | null = null;
    let bestOpenDist = Infinity;

    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = pt.x + dx;
        const ny = pt.y + dy;
        if (!isCleanCell(nx, ny, allowNpc)) continue;
        const d = Math.hypot(dx, dy);
        if (navGrid.isStreet(nx, ny) && d < bestStreetDist) {
          bestStreetDist = d;
          bestStreet = { x: nx, y: ny };
        } else if (d < bestOpenDist) {
          bestOpenDist = d;
          bestOpen = { x: nx, y: ny };
        }
      }
    }
    return { street: bestStreet, open: bestOpen, openDist: bestOpenDist };
  }

  const scanRadius = allowWater
    ? Math.max(ANCHOR_UNBLOCKED_SCAN_RADIUS, 16)
    : ANCHOR_UNBLOCKED_SCAN_RADIUS;
  for (const allowNpcFallback of [false, true]) {
    let bestOpen: RouteWaypoint | null = null;
    let bestOpenDist = Infinity;
    for (let r = 1; r <= scanRadius; r++) {
      const ring = searchNavRingClosest({
        pt,
        r,
        navGrid,
        isCleanCell,
        allowNpc: allowNpcFallback
      });
      if (ring.street) return ring.street;
      if (ring.open && ring.openDist < bestOpenDist) {
        bestOpenDist = ring.openDist;
        bestOpen = ring.open;
      }
    }
    if (bestOpen) return bestOpen;
  }
  return pt;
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

function computeEdgeCorridorBounds(
  fromPt: RouteWaypoint,
  toPt: RouteWaypoint,
  waypoints: readonly RouteWaypoint[],
  widthTiles: number,
  heightTiles: number
): CorridorTileBounds {
  let minX = Math.min(fromPt.x, toPt.x);
  let maxX = Math.max(fromPt.x, toPt.x);
  let minY = Math.min(fromPt.y, toPt.y);
  let maxY = Math.max(fromPt.y, toPt.y);
  for (const wp of waypoints) {
    if (wp.x < minX) minX = wp.x;
    if (wp.x > maxX) maxX = wp.x;
    if (wp.y < minY) minY = wp.y;
    if (wp.y > maxY) maxY = wp.y;
  }
  return {
    minX: Math.max(0, minX - ROAD_CORRIDOR_MARGIN_TILES),
    maxX: Math.min(widthTiles - 1, maxX + ROAD_CORRIDOR_MARGIN_TILES),
    minY: Math.max(0, minY - ROAD_CORRIDOR_MARGIN_TILES),
    maxY: Math.min(heightTiles - 1, maxY + ROAD_CORRIDOR_MARGIN_TILES)
  };
}

function isSafeCenterlineStreetCell(navGrid: WorldNavigationGrid, x: number, y: number): boolean {
  return (
    (navGrid.isStreet(x, y) || navGrid.isBridge(x, y) || navGrid.isGatePortal(x, y)) &&
    !navGrid.isSolidBlocked(x, y) &&
    !navGrid.hasNpc(x, y) &&
    !isLedgeTile(navGrid, x, y)
  );
}

function countDirectionalAxisMatch(
  x: number,
  y: number,
  dx: number,
  dy: number,
  predicate: (tx: number, ty: number) => boolean
): number {
  let count = 0;
  for (let s = 1; s <= MAX_ROAD_CLEARANCE_SCAN; s++) {
    if (!predicate(x + dx * s, y + dy * s)) break;
    count++;
  }
  return count;
}

function computeRoadStepCost(
  nx: number,
  ny: number,
  dy: number,
  navGrid: WorldNavigationGrid
): number {
  const npcCost = navGrid.hasNpc(nx, ny) ? NPC_AVOIDANCE_PENALTY_COST : 0;
  if (navGrid.isBridge(nx, ny) || navGrid.isGatePortal(nx, ny)) {
    return BRIDGE_TILE_TRAVERSAL_COST + npcCost;
  }
  const pdx = dy !== 0 ? 1 : 0;
  const pdy = dy !== 0 ? 0 : 1;
  const clearNeg = countDirectionalAxisMatch(nx, ny, -pdx, -pdy, (tx, ty) =>
    isSafeCenterlineStreetCell(navGrid, tx, ty)
  );
  const clearPos = countDirectionalAxisMatch(nx, ny, pdx, pdy, (tx, ty) =>
    isSafeCenterlineStreetCell(navGrid, tx, ty)
  );
  if (clearNeg === 0 || clearPos === 0) {
    return ROAD_TILE_TRAVERSAL_COST + ROAD_SHOULDER_PENALTY_COST + npcCost;
  }
  const medialAsymmetry = Math.abs(clearNeg - clearPos) * ROAD_MEDIAL_ASYMMETRY_PENALTY;
  return ROAD_TILE_TRAVERSAL_COST + medialAsymmetry + npcCost;
}

function runDirectionalCorridorDijkstra(
  start: RouteWaypoint,
  end: RouteWaypoint,
  bounds: CorridorTileBounds,
  widthTiles: number,
  evaluateStepCost: (
    cx: number,
    cy: number,
    nx: number,
    ny: number,
    dy: number,
    nKey: number,
    endKey: number
  ) => number | null
): readonly RouteWaypoint[] | null {
  const startKey = tileKey(start.x, start.y, widthTiles);
  const endKey = tileKey(end.x, end.y, widthTiles);
  if (startKey === endKey) return [start];

  const startState = startKey * PATH_STATE_DIR_SLOTS + START_DIRECTION_SLOT;
  const dist = new Map<number, number>([[startState, 0]]);
  const parent = new Map<number, number>([[startState, -1]]);
  const priorityQueue: Array<{ readonly state: number; readonly cost: number }> = [
    { state: startState, cost: 0 }
  ];
  let visitedCount = 0;

  while (priorityQueue.length > 0 && visitedCount < MAX_CORRIDOR_ROAD_VISITED) {
    let bestIdx = 0;
    for (let i = 1; i < priorityQueue.length; i++) {
      if (priorityQueue[i]!.cost < priorityQueue[bestIdx]!.cost) bestIdx = i;
    }
    const current = priorityQueue[bestIdx]!;
    priorityQueue[bestIdx] = priorityQueue[priorityQueue.length - 1]!;
    priorityQueue.pop();

    if (current.cost > (dist.get(current.state) ?? Infinity)) continue;
    visitedCount++;

    const currentTileKey = Math.floor(current.state / PATH_STATE_DIR_SLOTS);
    const currentDirSlot = current.state % PATH_STATE_DIR_SLOTS;

    if (currentTileKey === endKey) {
      const traced: RouteWaypoint[] = [];
      let cursor = current.state;
      while (cursor !== -1) {
        const tKey = Math.floor(cursor / PATH_STATE_DIR_SLOTS);
        traced.push({ x: tKey % widthTiles, y: Math.floor(tKey / widthTiles) });
        cursor = parent.get(cursor) ?? -1;
      }
      traced.reverse();
      return traced;
    }

    const cx = currentTileKey % widthTiles;
    const cy = Math.floor(currentTileKey / widthTiles);

    for (let dirSlot = 0; dirSlot < CARDINAL_OFFSETS.length; dirSlot++) {
      const [dx, dy] = CARDINAL_OFFSETS[dirSlot]!;
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < bounds.minX || nx > bounds.maxX || ny < bounds.minY || ny > bounds.maxY) continue;
      const nKey = tileKey(nx, ny, widthTiles);
      const stepCost = evaluateStepCost(cx, cy, nx, ny, dy, nKey, endKey);
      if (stepCost === null) continue;
      const turnPenalty =
        currentDirSlot !== START_DIRECTION_SLOT && currentDirSlot !== dirSlot
          ? ROAD_TURN_PENALTY_COST
          : 0;
      const nextState = nKey * PATH_STATE_DIR_SLOTS + dirSlot;
      const nextCost = current.cost + stepCost + turnPenalty;
      if (nextCost < (dist.get(nextState) ?? Infinity)) {
        dist.set(nextState, nextCost);
        parent.set(nextState, current.state);
        priorityQueue.push({ state: nextState, cost: nextCost });
      }
    }
  }

  return null;
}

type LedgeTraversalMode = 'bidirectional' | 'forward_only';

function isBidirectionalLedgeSafe(
  navGrid: WorldNavigationGrid,
  cx: number,
  cy: number,
  nx: number,
  ny: number
): boolean {
  return (
    navGrid.isStepAllowedByLedge(cx, cy, nx, ny) && navGrid.isStepAllowedByLedge(nx, ny, cx, cy)
  );
}

function isStepAllowedByLedgeMode(
  navGrid: WorldNavigationGrid,
  cx: number,
  cy: number,
  nx: number,
  ny: number,
  ledgeMode: LedgeTraversalMode
): boolean {
  return ledgeMode === 'forward_only'
    ? navGrid.isStepAllowedByLedge(cx, cy, nx, ny)
    : isBidirectionalLedgeSafe(navGrid, cx, cy, nx, ny);
}

function isWaypointsReverseLedgeSafe(
  waypoints: readonly RouteWaypoint[],
  navGrid: WorldNavigationGrid
): boolean {
  if (waypoints.length < 2) return true;
  let prev = waypoints[waypoints.length - 1]!;
  for (let i = waypoints.length - 2; i >= 0; i--) {
    const target = waypoints[i]!;
    let safe = true;
    forEachOrthogonalStep(prev.x, prev.y, target.x, target.y, (gx, gy) => {
      if (!safe || (gx === prev.x && gy === prev.y)) return;
      if (!navGrid.isStepAllowedByLedge(prev.x, prev.y, gx, gy)) {
        safe = false;
      }
      prev = { x: gx, y: gy };
    });
    if (!safe) return false;
  }
  return true;
}

function findPaintedRoadBridgePath(
  start: RouteWaypoint,
  end: RouteWaypoint,
  bounds: CorridorTileBounds,
  ctx: Pick<TopologyCompilationContext, 'widthTiles' | 'navGrid'>,
  ledgeMode: LedgeTraversalMode = 'bidirectional'
): readonly RouteWaypoint[] | null {
  const { navGrid } = ctx;
  for (const blockNpcs of [true, false]) {
    const path = runDirectionalCorridorDijkstra(
      start,
      end,
      bounds,
      ctx.widthTiles,
      (cx, cy, nx, ny, dy, nKey, endKey) => {
        if (!isStepAllowedByLedgeMode(navGrid, cx, cy, nx, ny, ledgeMode)) return null;
        if (nKey !== endKey) {
          if (navGrid.isSolidBlocked(nx, ny)) return null;
          if (navGrid.isOpenWater(nx, ny)) return null;
          if (!navGrid.isStreet(nx, ny)) return null;
          if (blockNpcs && navGrid.hasNpc(nx, ny)) return null;
        }
        return computeRoadStepCost(nx, ny, dy, navGrid);
      }
    );
    if (path) return path;
  }
  return null;
}

function appendUniqueWaypoints(target: RouteWaypoint[], points: readonly RouteWaypoint[]): void {
  for (const pt of points) {
    const last = target[target.length - 1];
    if (!last || last.x !== pt.x || last.y !== pt.y) {
      target.push(pt);
    }
  }
}

/**
 * Eliminates any self-intersecting backtrack loops or 180-degree dead-end spurs
 * (e.g. A -> B -> A) from a dense orthogonal waypoint chain so Red never walks backwards.
 */
function pruneBacktrackLoops(points: readonly RouteWaypoint[]): readonly RouteWaypoint[] {
  if (points.length <= 2) return points;
  const stack: RouteWaypoint[] = [];
  const indexByCoord = new Map<string, number>();

  for (const pt of points) {
    const key = `${pt.x}_${pt.y}`;
    const existingIdx = indexByCoord.get(key);
    if (existingIdx !== undefined) {
      while (stack.length > existingIdx + 1) {
        const popped = stack.pop()!;
        indexByCoord.delete(`${popped.x}_${popped.y}`);
      }
      continue;
    }
    indexByCoord.set(key, stack.length);
    stack.push(pt);
  }
  return stack;
}

function densifyOrthogonalChain(points: readonly RouteWaypoint[]): readonly RouteWaypoint[] {
  if (points.length <= 1) return points;
  const dense: RouteWaypoint[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    forEachOrthogonalStep(a.x, a.y, b.x, b.y, (gx, gy) => {
      const last = dense[dense.length - 1];
      if (!last || last.x !== gx || last.y !== gy) {
        dense.push({ x: gx, y: gy });
      }
    });
  }
  return pruneBacktrackLoops(dense);
}

function stitchTwoPaths(
  first: readonly RouteWaypoint[],
  second: readonly RouteWaypoint[]
): readonly RouteWaypoint[] {
  const combined: RouteWaypoint[] = [];
  appendUniqueWaypoints(combined, first);
  appendUniqueWaypoints(combined, second);
  return pruneBacktrackLoops(combined);
}

/**
 * Obstacle-safe weighted Dijkstra connector on WorldNavigationGrid.
 * Strongly prefers cobblestone streets & painted roads (1.0 + centerline shoulder),
 * permits flat open beach sand (4.5) and open water (when allowWater=true), avoids
 * NPCs (+18), respects one-way ledges, and strictly blocks buildings, maritime rocks,
 * gatehouse walls, trees, and cliffs.
 */
interface ObstacleFallbackOptions {
  readonly allowWater: boolean;
  readonly ledgeMode: LedgeTraversalMode;
  readonly blockNpcs: boolean;
  readonly allowHmGate?: boolean;
  readonly blockedTileKeys?: ReadonlySet<number>;
}

function isTileBlockedByNavigation(
  navGrid: WorldNavigationGrid,
  x: number,
  y: number,
  allowHmGate: boolean
): boolean {
  return allowHmGate ? navGrid.isSolidExceptHmGate(x, y) : navGrid.isSolidBlocked(x, y);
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

function findWideObstacleSafeFallbackPath(
  start: RouteWaypoint,
  end: RouteWaypoint,
  navGrid: WorldNavigationGrid,
  options: ObstacleFallbackOptions
): readonly RouteWaypoint[] | null {
  const { allowWater, ledgeMode, blockNpcs } = options;
  const widthTiles = navGrid.width;
  const heightTiles = navGrid.height;
  const minX = Math.max(0, Math.min(start.x, end.x) - WIDE_FALLBACK_CORRIDOR_MARGIN_TILES);
  const maxX = Math.min(
    widthTiles - 1,
    Math.max(start.x, end.x) + WIDE_FALLBACK_CORRIDOR_MARGIN_TILES
  );
  const minY = Math.max(0, Math.min(start.y, end.y) - WIDE_FALLBACK_CORRIDOR_MARGIN_TILES);
  const maxY = Math.min(
    heightTiles - 1,
    Math.max(start.y, end.y) + WIDE_FALLBACK_CORRIDOR_MARGIN_TILES
  );

  const startKey = tileKey(start.x, start.y, widthTiles);
  const endKey = tileKey(end.x, end.y, widthTiles);
  const gScore = new Map<number, number>([[startKey, 0]]);
  const parent = new Map<number, number>([[startKey, -1]]);
  const open: Array<{ readonly key: number; readonly f: number; readonly g: number }> = [
    { key: startKey, f: Math.abs(end.x - start.x) + Math.abs(end.y - start.y), g: 0 }
  ];
  let visited = 0;

  while (open.length > 0 && visited < MAX_WIDE_FALLBACK_VISITED) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i]!.f < open[bestIdx]!.f) bestIdx = i;
    }
    const cur = open[bestIdx]!;
    open[bestIdx] = open[open.length - 1]!;
    open.pop();

    if (cur.g > (gScore.get(cur.key) ?? Infinity)) continue;
    visited++;

    if (cur.key === endKey) {
      const traced: RouteWaypoint[] = [];
      let cursor = endKey;
      while (cursor !== -1) {
        traced.push({ x: cursor % widthTiles, y: Math.floor(cursor / widthTiles) });
        cursor = parent.get(cursor) ?? -1;
      }
      traced.reverse();
      return traced;
    }
    const cx = cur.key % widthTiles;
    const cy = Math.floor(cur.key / widthTiles);
    for (const [dx, dy] of CARDINAL_OFFSETS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      const nKey = tileKey(nx, ny, widthTiles);
      if (options.blockedTileKeys?.has(nKey)) continue;
      if (!isStepAllowedByLedgeMode(navGrid, cx, cy, nx, ny, ledgeMode)) continue;
      if (nKey !== endKey) {
        if (isTileBlockedByNavigation(navGrid, nx, ny, Boolean(options.allowHmGate))) continue;
        if (blockNpcs && navGrid.hasNpc(nx, ny)) continue;
        if (!allowWater && navGrid.isOpenWater(nx, ny)) continue;
      }
      const stepCost = navGrid.isStreet(nx, ny) ? 1 : 2.5;
      const nextG = cur.g + stepCost;
      if (nextG < (gScore.get(nKey) ?? Infinity)) {
        gScore.set(nKey, nextG);
        parent.set(nKey, cur.key);
        const h = (Math.abs(end.x - nx) + Math.abs(end.y - ny)) * WIDE_FALLBACK_HEURISTIC_WEIGHT;
        open.push({ key: nKey, f: nextG + h, g: nextG });
      }
    }
  }
  return null;
}

function findGlobalObstacleFreeBfsPath(
  start: RouteWaypoint,
  end: RouteWaypoint,
  navGrid: WorldNavigationGrid,
  options: ObstacleFallbackOptions
): readonly RouteWaypoint[] | null {
  const { allowWater, ledgeMode, blockNpcs } = options;
  const w = navGrid.width;
  const h = navGrid.height;
  const total = w * h;
  const startKey = tileKey(start.x, start.y, w);
  const endKey = tileKey(end.x, end.y, w);
  if (startKey === endKey) return [start];

  const parent = new Int32Array(total).fill(BFS_UNVISITED_PARENT);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  parent[startKey] = -1;
  queue[tail++] = startKey;

  while (head < tail) {
    const curKey = queue[head++]!;
    if (curKey === endKey) {
      const traced: RouteWaypoint[] = [];
      let cursor = endKey;
      while (cursor !== -1) {
        traced.push({ x: cursor % w, y: Math.floor(cursor / w) });
        cursor = parent[cursor]!;
      }
      traced.reverse();
      return traced;
    }
    const cx = curKey % w;
    const cy = Math.floor(curKey / w);
    for (const [dx, dy] of CARDINAL_OFFSETS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nKey = ny * w + nx;
      if (parent[nKey] !== BFS_UNVISITED_PARENT) continue;
      if (options.blockedTileKeys?.has(nKey)) continue;
      if (!isStepAllowedByLedgeMode(navGrid, cx, cy, nx, ny, ledgeMode)) continue;
      if (nKey !== endKey) {
        if (isTileBlockedByNavigation(navGrid, nx, ny, Boolean(options.allowHmGate))) continue;
        if (blockNpcs && navGrid.hasNpc(nx, ny)) continue;
        if (!allowWater && navGrid.isOpenWater(nx, ny)) continue;
      }
      parent[nKey] = curKey;
      queue[tail++] = nKey;
    }
  }
  return null;
}

function tryFindBuildingSafeConnectorPath(
  start: RouteWaypoint,
  end: RouteWaypoint,
  ctx: Pick<TopologyCompilationContext, 'navGrid' | 'widthTiles' | 'heightTiles'>,
  allowWater: boolean,
  preferSeaChannel = false,
  ledgeMode: LedgeTraversalMode = 'bidirectional',
  blockedTileKeys?: ReadonlySet<number>
): readonly RouteWaypoint[] | null {
  const { navGrid } = ctx;
  const safeStart = snapPointToNavigableCell(start, navGrid, allowWater);
  const safeEnd = snapPointToNavigableCell(end, navGrid, allowWater);
  if (blockedTileKeys?.has(tileKey(safeEnd.x, safeEnd.y, ctx.widthTiles))) {
    return null;
  }
  const bounds = computeEdgeCorridorBounds(safeStart, safeEnd, [], ctx.widthTiles, ctx.heightTiles);
  const waterCost = preferSeaChannel
    ? SEA_CHANNEL_WATER_TRAVERSAL_COST
    : OFF_STREET_WATER_TRAVERSAL_COST;

  for (const allowHmGate of [false, true]) {
    for (const blockNpcs of [true, false]) {
      const path = runDirectionalCorridorDijkstra(
        safeStart,
        safeEnd,
        bounds,
        ctx.widthTiles,
        (cx, cy, nx, ny, dy, nKey, endKey) => {
          if (blockedTileKeys?.has(nKey)) return null;
          if (!isStepAllowedByLedgeMode(navGrid, cx, cy, nx, ny, ledgeMode)) return null;
          if (nKey !== endKey) {
            if (isTileBlockedByNavigation(navGrid, nx, ny, allowHmGate)) return null;
            if (blockNpcs && navGrid.hasNpc(nx, ny)) return null;
            if (!allowWater && navGrid.isOpenWater(nx, ny)) return null;
          }
          const npcCost = navGrid.hasNpc(nx, ny) ? NPC_AVOIDANCE_PENALTY_COST : 0;
          if (navGrid.isStreet(nx, ny)) return computeRoadStepCost(nx, ny, dy, navGrid);
          if (navGrid.isOpenWater(nx, ny)) return waterCost + npcCost;
          return OFF_STREET_BEACH_TRAVERSAL_COST + npcCost;
        }
      );
      if (path) return path;

      const fallback =
        findWideObstacleSafeFallbackPath(safeStart, safeEnd, navGrid, {
          allowWater,
          ledgeMode,
          blockNpcs,
          allowHmGate,
          blockedTileKeys
        }) ??
        findGlobalObstacleFreeBfsPath(safeStart, safeEnd, navGrid, {
          allowWater,
          ledgeMode,
          blockNpcs,
          allowHmGate,
          blockedTileKeys
        });
      if (fallback) return fallback;
    }
  }

  return null;
}

function findDirectedOrBidirectionalConnectorPath(
  start: RouteWaypoint,
  end: RouteWaypoint,
  ctx: Pick<TopologyCompilationContext, 'navGrid' | 'widthTiles' | 'heightTiles'>,
  allowWater: boolean
): readonly RouteWaypoint[] {
  const resolved =
    tryFindBuildingSafeConnectorPath(start, end, ctx, allowWater, false, 'bidirectional') ??
    tryFindBuildingSafeConnectorPath(start, end, ctx, allowWater, false, 'forward_only');
  if (resolved) return resolved;
  const safeStart = snapPointToNavigableCell(start, ctx.navGrid, allowWater);
  const safeEnd = snapPointToNavigableCell(end, ctx.navGrid, allowWater);
  return [safeStart, safeEnd];
}

function findBuildingSafeConnectorPath(
  start: RouteWaypoint,
  end: RouteWaypoint,
  ctx: Pick<TopologyCompilationContext, 'navGrid' | 'widthTiles' | 'heightTiles'>,
  allowWater: boolean,
  preferSeaChannel = false,
  ledgeMode: LedgeTraversalMode = 'bidirectional'
): readonly RouteWaypoint[] {
  const resolved = tryFindBuildingSafeConnectorPath(
    start,
    end,
    ctx,
    allowWater,
    preferSeaChannel,
    ledgeMode
  );
  if (resolved) return resolved;
  const safeStart = snapPointToNavigableCell(start, ctx.navGrid, allowWater);
  const safeEnd = snapPointToNavigableCell(end, ctx.navGrid, allowWater);
  return [safeStart, safeEnd];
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
export function resolveAdventureMapKey(input: ResolveAdventureMapKeyInput): DisplayText {
  const safeName = (input.projectName ?? 'world')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  if (input.canonicalPresetId) {
    return `preset_${input.canonicalPresetId}_${input.dimension}_${input.seed}`;
  }
  return `proc_${input.seed}_${input.dimension}_${safeName || 'continent'}`;
}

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
    const role = classifyPoiNodeRole(poi);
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
      urbanLayout: poi.urbanLayout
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

function isEdgeAllowed(
  edge: AdventureWorldEdge,
  gateCtx: AdventureGateContext,
  ignoreHm: boolean
): boolean {
  if (ignoreHm) return true;
  if (edge.requiresHm !== null && !gateCtx.inventory[edge.requiresHm]) return false;
  if (edge.gate && !evaluateRouteGate(edge.gate, gateCtx).allowed) return false;
  return true;
}

function runShortestPathDijkstra(
  graph: AdventureWorldGraph,
  fromId: DisplayText,
  toId: DisplayText,
  gateCtx: AdventureGateContext,
  excludedEdgeIds: ReadonlySet<DisplayText>,
  excludedNodeIds: ReadonlySet<DisplayText>,
  ignoreHm: boolean
): DijkstraPathResult | null {
  const dist = new Map<DisplayText, number>();
  const prevNode = new Map<DisplayText, DisplayText>();
  const prevEdge = new Map<DisplayText, DisplayText>();
  const visited = new Set<DisplayText>();

  dist.set(fromId, 0);

  while (true) {
    let currentId: DisplayText | null = null;
    let bestDist = Infinity;

    for (const [nodeId, d] of dist) {
      if (!visited.has(nodeId) && d < bestDist) {
        bestDist = d;
        currentId = nodeId;
      }
    }

    if (currentId === null || bestDist === Infinity) return null;
    if (currentId === toId) break;
    visited.add(currentId);

    const neighbors = graph.adjacency.get(currentId);
    if (!neighbors) continue;

    for (const entry of neighbors) {
      if (visited.has(entry.neighborId)) continue;
      if (excludedEdgeIds.has(entry.edgeId)) continue;
      if (entry.neighborId !== toId && excludedNodeIds.has(entry.neighborId)) continue;

      const edge = graph.edgesById.get(entry.edgeId);
      if (!edge || !isEdgeAllowed(edge, gateCtx, ignoreHm)) continue;

      const candidateCost = bestDist + entry.cost;
      const existingCost = dist.get(entry.neighborId) ?? Infinity;
      if (candidateCost < existingCost) {
        dist.set(entry.neighborId, candidateCost);
        prevNode.set(entry.neighborId, currentId);
        prevEdge.set(entry.neighborId, entry.edgeId);
      }
    }
  }

  const nodeIds: DisplayText[] = [];
  const edgeIds: DisplayText[] = [];
  let cursor: DisplayText | undefined = toId;

  while (cursor !== undefined) {
    nodeIds.push(cursor);
    const viaEdge = prevEdge.get(cursor);
    if (viaEdge !== undefined) edgeIds.push(viaEdge);
    if (cursor === fromId) break;
    cursor = prevNode.get(cursor);
  }

  nodeIds.reverse();
  edgeIds.reverse();

  return {
    nodeIds,
    edgeIds,
    totalCost: dist.get(toId) ?? 0
  };
}

function orientEdgeWaypoints(
  edge: AdventureWorldEdge,
  stepFromId: DisplayText
): readonly RouteWaypoint[] {
  if (edge.fromNodeId === stepFromId) return edge.waypoints;
  if (edge.reverseWaypoints && edge.reverseWaypoints.length >= 2) {
    return edge.reverseWaypoints;
  }
  return edge.waypoints.toReversed();
}

function buildPlannedRoute(
  graph: AdventureWorldGraph,
  path: DijkstraPathResult
): AdventurePlannedRoute {
  const waypoints: RouteWaypoint[] = [];
  let waterWaypoints = 0;
  let totalWaypoints = 0;
  let caveCount = 0;

  for (let i = 0; i < path.edgeIds.length; i++) {
    const edgeId = path.edgeIds[i]!;
    const stepFromId = path.nodeIds[i]!;
    const stepToId = path.nodeIds[i + 1]!;
    const edge = graph.edgesById.get(edgeId);
    const fromNode = graph.nodesById.get(stepFromId);
    const toNode = graph.nodesById.get(stepToId);
    if (!edge || !fromNode || !toNode) continue;

    if (edge.isTransitCaveWarp) {
      caveCount++;
      waypoints.push({ x: fromNode.gridX, y: fromNode.gridY });
      waypoints.push({ x: toNode.gridX, y: toNode.gridY });
      continue;
    }

    if (toNode.isUnifiedCaveMassif) {
      caveCount++;
    }

    const segmentPoints = orientEdgeWaypoints(edge, stepFromId);
    for (let idx = 0; idx < segmentPoints.length; idx++) {
      const wp = segmentPoints[idx]!;
      const last = waypoints[waypoints.length - 1];
      if (!last || last.x !== wp.x || last.y !== wp.y) {
        waypoints.push(wp);
      }
      if (idx > 0) {
        const prevWp = segmentPoints[idx - 1]!;
        forEachOrthogonalStep(prevWp.x, prevWp.y, wp.x, wp.y, (gx, gy) => {
          totalWaypoints++;
          if (graph.unbridgedWaterTileIds.has(tileKey(gx, gy, graph.widthTiles))) {
            waterWaypoints++;
          }
        });
      }
    }
  }

  return {
    nodeIds: path.nodeIds,
    edgeIds: path.edgeIds,
    waypoints,
    totalCost: path.totalCost,
    isFly: false,
    waterRatio: totalWaypoints > 0 ? waterWaypoints / totalWaypoints : 0,
    caveCount,
    edgeCount: path.edgeIds.length
  };
}

function findKShortestGroundRoutes(
  graph: AdventureWorldGraph,
  fromId: DisplayText,
  toId: DisplayText,
  gateCtx: AdventureGateContext
): AdventurePlannedRoute[] {
  const emptySet: ReadonlySet<DisplayText> = new Set();
  const first = runShortestPathDijkstra(graph, fromId, toId, gateCtx, emptySet, emptySet, false);
  if (!first) return [];

  const accepted: DijkstraPathResult[] = [first];
  const acceptedKeys = new Set<string>([first.nodeIds.join('>')]);
  const candidates: DijkstraPathResult[] = [];
  const candidateKeys = new Set<string>();

  for (let k = 1; k < MAX_ALTERNATIVE_ROUTES; k++) {
    const prev = accepted[k - 1]!;
    for (let spurIdx = 0; spurIdx < prev.edgeIds.length; spurIdx++) {
      const spurNodeId = prev.nodeIds[spurIdx]!;
      const rootNodeIds = prev.nodeIds.slice(0, spurIdx + 1);
      const rootEdgeIds = prev.edgeIds.slice(0, spurIdx);

      const excludedEdges = new Set<DisplayText>();
      for (const existing of accepted) {
        const sharesRoot =
          existing.nodeIds.length > spurIdx &&
          rootNodeIds.every((id, idx) => existing.nodeIds[idx] === id);
        if (sharesRoot && existing.edgeIds[spurIdx]) {
          excludedEdges.add(existing.edgeIds[spurIdx]!);
        }
      }

      const excludedNodes = new Set<DisplayText>(rootNodeIds.slice(0, -1));
      const spurPath = runShortestPathDijkstra(
        graph,
        spurNodeId,
        toId,
        gateCtx,
        excludedEdges,
        excludedNodes,
        false
      );
      if (!spurPath) continue;

      const combinedNodes = [...rootNodeIds.slice(0, -1), ...spurPath.nodeIds];
      const combinedEdges = [...rootEdgeIds, ...spurPath.edgeIds];
      const signature = combinedNodes.join('>');
      if (acceptedKeys.has(signature) || candidateKeys.has(signature)) continue;

      let rootCost = 0;
      for (const reId of rootEdgeIds) {
        rootCost += graph.edgesById.get(reId)?.distance ?? 1;
      }

      candidates.push({
        nodeIds: combinedNodes,
        edgeIds: combinedEdges,
        totalCost: rootCost + spurPath.totalCost
      });
      candidateKeys.add(signature);
    }

    if (candidates.length === 0) break;
    candidates.sort((a, b) => a.totalCost - b.totalCost);
    const nextBest = candidates.shift()!;
    accepted.push(nextBest);
    acceptedKeys.add(nextBest.nodeIds.join('>'));
  }

  return accepted.map((p) => buildPlannedRoute(graph, p));
}

function diagnoseBlockingHm(
  graph: AdventureWorldGraph,
  fromId: DisplayText,
  toId: DisplayText,
  gateCtx: AdventureGateContext
): {
  readonly blockedByHm: ContinentAdventureHmId | null;
  readonly blockReason: DisplayText | null;
} {
  const emptySet: ReadonlySet<DisplayText> = new Set();
  const unconstrained = runShortestPathDijkstra(
    graph,
    fromId,
    toId,
    gateCtx,
    emptySet,
    emptySet,
    true
  );
  if (!unconstrained) {
    return { blockedByHm: null, blockReason: 'No existe un camino conectado hasta este destino' };
  }

  for (const edgeId of unconstrained.edgeIds) {
    const edge = graph.edgesById.get(edgeId);
    if (!edge) continue;
    if (edge.requiresHm && !gateCtx.inventory[edge.requiresHm]) {
      return {
        blockedByHm: edge.requiresHm,
        blockReason: edge.blockMsg ?? `Requiere ${edge.requiresHm} para continuar`
      };
    }
    if (edge.gate) {
      const gateResult = evaluateRouteGate(edge.gate, gateCtx);
      if (!gateResult.allowed) {
        const failedHm = gateResult.failedConditions.find((c) => c.kind === 'hm');
        return {
          blockedByHm: failedHm ? failedHm.hmId : null,
          blockReason: gateResult.reason ?? 'Camino bloqueado por requisitos.'
        };
      }
    }
  }
  return { blockedByHm: null, blockReason: null };
}

/**
 * Finds up to 3 ground/water routes plus an optional Fly route when unlocked and discovered.
 */
export function findAdventureRoutes(
  graph: AdventureWorldGraph,
  fromId: DisplayText,
  toId: DisplayText,
  inventory: AdventureInventoryState,
  discoveredSet: ReadonlySet<DisplayText>,
  gateContext?: AdventureGateContext,
  options?: { readonly bypassFlyDiscovery?: boolean }
): AdventureRouteSearchResult {
  if (fromId === toId) {
    return { routes: [], blockedByHm: null, blockReason: null };
  }
  const fromNode = graph.nodesById.get(fromId);
  const toNode = graph.nodesById.get(toId);
  if (!fromNode || !toNode) {
    return { routes: [], blockedByHm: null, blockReason: 'Destino inválido' };
  }

  const effectiveGateCtx = gateContext ?? buildDefaultGateContext(inventory);
  const routes = findKShortestGroundRoutes(graph, fromId, toId, effectiveGateCtx);

  if (
    inventory.Vuelo &&
    toNode.isFlyable &&
    (discoveredSet.has(toId) || options?.bypassFlyDiscovery === true)
  ) {
    const dx = toNode.gridX - fromNode.gridX;
    const dy = toNode.gridY - fromNode.gridY;
    routes.push({
      nodeIds: [fromId, toId],
      edgeIds: [],
      waypoints: [
        { x: fromNode.gridX, y: fromNode.gridY },
        { x: toNode.gridX, y: toNode.gridY }
      ],
      totalCost: Math.max(1, Math.round(Math.hypot(dx, dy) * FLY_COST_DISTANCE_FACTOR)),
      isFly: true,
      waterRatio: 0,
      caveCount: 0,
      edgeCount: 1
    });
  }

  if (routes.length === 0) {
    const diagnosis = diagnoseBlockingHm(graph, fromId, toId, effectiveGateCtx);
    return {
      routes: [],
      blockedByHm: diagnosis.blockedByHm,
      blockReason: diagnosis.blockReason
    };
  }

  return { routes, blockedByHm: null, blockReason: null };
}

function resolveSpriteDirection(dx: number, dy: number): SpriteFacingDirection {
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'down' : 'up';
}

function appendOrthogonalRawSegments(
  target: RawTravelSegment[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  kind: AdventureLegKind,
  terrain: TravelTerrainMode,
  startNodeId: DisplayText,
  targetNodeId: DisplayText
): void {
  if (x0 === x1 && y0 === y1) return;

  if (x0 !== x1 && y0 !== y1) {
    target.push({
      kind,
      terrain,
      direction: resolveSpriteDirection(x1 - x0, 0),
      startX: x0,
      startY: y0,
      endX: x1,
      endY: y0,
      startNodeId,
      targetNodeId
    });
    target.push({
      kind,
      terrain,
      direction: resolveSpriteDirection(0, y1 - y0),
      startX: x1,
      startY: y0,
      endX: x1,
      endY: y1,
      startNodeId,
      targetNodeId
    });
    return;
  }

  target.push({
    kind,
    terrain,
    direction: resolveSpriteDirection(x1 - x0, y1 - y0),
    startX: x0,
    startY: y0,
    endX: x1,
    endY: y1,
    startNodeId,
    targetNodeId
  });
}

const OPPOSITE_SPRITE_DIRECTION: Readonly<Record<SpriteFacingDirection, SpriteFacingDirection>> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left'
};

function coalesceRawSegments(rawSegments: readonly RawTravelSegment[]): RawTravelSegment[] {
  const merged: RawTravelSegment[] = [];
  for (const seg of rawSegments) {
    let curSeg: RawTravelSegment | null = seg;
    while (curSeg !== null && merged.length > 0) {
      const active: RawTravelSegment = curSeg;
      const prev = merged[merged.length - 1]!;
      const sameSpan =
        prev.kind === active.kind &&
        prev.terrain === active.terrain &&
        prev.startNodeId === active.startNodeId &&
        prev.targetNodeId === active.targetNodeId &&
        Math.abs(prev.endX - active.startX) < PIXEL_EPSILON &&
        Math.abs(prev.endY - active.startY) < PIXEL_EPSILON;
      const canMerge =
        sameSpan &&
        active.kind !== 'cave_warp' &&
        active.kind !== 'fly' &&
        (active.kind === 'gate_pass' || prev.direction === active.direction);
      if (canMerge) {
        merged[merged.length - 1] = {
          ...prev,
          endX: active.endX,
          endY: active.endY
        };
        curSeg = null;
        break;
      }

      const isCollinearReversal =
        sameSpan &&
        active.kind !== 'cave_warp' &&
        active.kind !== 'fly' &&
        active.kind !== 'gate_pass' &&
        OPPOSITE_SPRITE_DIRECTION[prev.direction] === active.direction;
      if (isCollinearReversal) {
        merged.pop();
        const netDx: number = active.endX - prev.startX;
        const netDy: number = active.endY - prev.startY;
        if (Math.abs(netDx) < PIXEL_EPSILON && Math.abs(netDy) < PIXEL_EPSILON) {
          curSeg = null;
        } else {
          curSeg = {
            ...prev,
            endX: active.endX,
            endY: active.endY,
            direction: resolveSpriteDirection(netDx, netDy)
          };
        }
        continue;
      }
      break;
    }
    if (curSeg !== null) {
      merged.push(curSeg);
    }
  }
  return merged;
}

function buildFinalTravelPlan(segments: readonly RawTravelSegment[]): AdventureCompiledTravelPlan {
  if (segments.length === 0) {
    return {
      legs: [],
      totalDurationSec: 0,
      initialDirection: 'down',
      initialTerrain: 'land'
    };
  }

  let elapsedSec = 0;
  const timedEntries = segments.map((seg) => {
    const lengthPx = Math.hypot(seg.endX - seg.startX, seg.endY - seg.startY);
    const durationSec = computeTravelLegDurationSec(lengthPx, seg.kind);
    const startTimeSec = elapsedSec;
    elapsedSec += durationSec;
    return { seg, lengthPx, durationSec, startTimeSec, endTimeSec: elapsedSec };
  });

  const totalDurationSec = elapsedSec;
  const legs: AdventureTravelLeg[] = timedEntries.map((entry) => ({
    kind: entry.seg.kind,
    terrain: entry.seg.terrain,
    direction: entry.seg.direction,
    startX: entry.seg.startX,
    startY: entry.seg.startY,
    endX: entry.seg.endX,
    endY: entry.seg.endY,
    lengthPx: entry.lengthPx,
    durationSec: entry.durationSec,
    startTimeSec: entry.startTimeSec,
    endTimeSec: entry.endTimeSec,
    startNodeId: entry.seg.startNodeId,
    targetNodeId: entry.seg.targetNodeId,
    progressPct:
      totalDurationSec > 0 ? Math.round((entry.endTimeSec / totalDurationSec) * 100) : 100
  }));

  const firstLeg = legs[0]!;
  return {
    legs,
    totalDurationSec,
    initialDirection: firstLeg.direction,
    initialTerrain: firstLeg.terrain
  };
}

interface CenterAxisSample {
  readonly kind: 'center' | 'junction' | 'none';
  readonly coord: number;
}

interface OrthogonalTileRun {
  readonly isVertical: boolean;
  readonly dirSign: 1 | -1;
  readonly startIdx: number;
  readonly endIdx: number;
}

function resolveTileAxisSample(
  gx: number,
  gy: number,
  isVertical: boolean,
  navGrid: WorldNavigationGrid
): CenterAxisSample {
  const baseCoord = isVertical ? gx : gy;
  const pdx = isVertical ? 1 : 0;
  const pdy = isVertical ? 0 : 1;

  if (navGrid.isGatePortal(gx, gy)) {
    const neg = countDirectionalAxisMatch(gx, gy, -pdx, -pdy, (tx, ty) =>
      navGrid.isGatePortal(tx, ty)
    );
    const pos = countDirectionalAxisMatch(gx, gy, pdx, pdy, (tx, ty) =>
      navGrid.isGatePortal(tx, ty)
    );
    return { kind: 'center', coord: baseCoord + (pos - neg) / 2 };
  }

  if (navGrid.isStreet(gx, gy) || navGrid.isBridge(gx, gy)) {
    const neg = countDirectionalAxisMatch(gx, gy, -pdx, -pdy, (tx, ty) =>
      isSafeCenterlineStreetCell(navGrid, tx, ty)
    );
    const pos = countDirectionalAxisMatch(gx, gy, pdx, pdy, (tx, ty) =>
      isSafeCenterlineStreetCell(navGrid, tx, ty)
    );
    if (neg > ROAD_CENTER_JUNCTION_HALF_SPAN || pos > ROAD_CENTER_JUNCTION_HALF_SPAN) {
      return { kind: 'junction', coord: baseCoord };
    }
    return { kind: 'center', coord: baseCoord + (pos - neg) / 2 };
  }

  return { kind: 'none', coord: baseCoord };
}

function isTileCleanForCenteredPixel(
  navGrid: WorldNavigationGrid,
  gx: number,
  gy: number,
  allowWater: boolean,
  allowHmGate = false
): boolean {
  if (!navGrid.isInBounds(gx, gy)) return false;
  if (
    isTileBlockedByNavigation(navGrid, gx, gy, allowHmGate) ||
    navGrid.hasNpc(gx, gy) ||
    isLedgeTile(navGrid, gx, gy)
  ) {
    return false;
  }
  if (!allowWater && navGrid.isOpenWater(gx, gy)) {
    return false;
  }
  return true;
}

function resolveTileSpanFromPixel(px: number): {
  readonly minTile: number;
  readonly maxTile: number;
} {
  const tileCoord = (px - HALF_TILE_PX) / CANVAS_TILE_SIZE;
  const lo = Math.floor(tileCoord + 1e-6);
  const hi = Math.ceil(tileCoord - 1e-6);
  return { minTile: Math.min(lo, hi), maxTile: Math.max(lo, hi) };
}

function isPixelPointNavigable(
  navGrid: WorldNavigationGrid,
  px: number,
  py: number,
  allowWater: boolean,
  allowHmGate = false
): boolean {
  const xr = resolveTileSpanFromPixel(px);
  const yr = resolveTileSpanFromPixel(py);
  for (let ty = yr.minTile; ty <= yr.maxTile; ty++) {
    for (let tx = xr.minTile; tx <= xr.maxTile; tx++) {
      if (!isTileCleanForCenteredPixel(navGrid, tx, ty, allowWater, allowHmGate)) return false;
    }
  }
  return true;
}

function isOrthogonalPixelSegmentSafe(
  navGrid: WorldNavigationGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  allowWater: boolean,
  allowHmGate = false
): boolean {
  const rx0 = resolveTileSpanFromPixel(x0);
  const rx1 = resolveTileSpanFromPixel(x1);
  const ry0 = resolveTileSpanFromPixel(y0);
  const ry1 = resolveTileSpanFromPixel(y1);
  const minX = Math.min(rx0.minTile, rx1.minTile);
  const maxX = Math.max(rx0.maxTile, rx1.maxTile);
  const minY = Math.min(ry0.minTile, ry1.minTile);
  const maxY = Math.max(ry0.maxTile, ry1.maxTile);
  if (Math.abs(y1 - y0) >= PIXEL_EPSILON && Math.abs(x1 - x0) >= PIXEL_EPSILON) {
    return false;
  }
  for (let ty = minY; ty <= maxY; ty++) {
    for (let tx = minX; tx <= maxX; tx++) {
      if (!isTileCleanForCenteredPixel(navGrid, tx, ty, allowWater, allowHmGate)) return false;
    }
  }
  return true;
}

function hasAnySafeLPath(
  navGrid: WorldNavigationGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  allowWater: boolean,
  allowHmGate = false
): boolean {
  if (Math.abs(x1 - x0) < PIXEL_EPSILON || Math.abs(y1 - y0) < PIXEL_EPSILON) {
    return isOrthogonalPixelSegmentSafe(navGrid, x0, y0, x1, y1, allowWater, allowHmGate);
  }
  return (
    (isOrthogonalPixelSegmentSafe(navGrid, x0, y0, x1, y0, allowWater, allowHmGate) &&
      isOrthogonalPixelSegmentSafe(navGrid, x1, y0, x1, y1, allowWater, allowHmGate)) ||
    (isOrthogonalPixelSegmentSafe(navGrid, x0, y0, x0, y1, allowWater, allowHmGate) &&
      isOrthogonalPixelSegmentSafe(navGrid, x0, y1, x1, y1, allowWater, allowHmGate))
  );
}

function isCenteredCoordSafe(
  tile: RouteWaypoint,
  centeredCoord: number,
  isVertical: boolean,
  navGrid: WorldNavigationGrid
): boolean {
  const orig = isVertical ? tile.x : tile.y;
  if (Math.abs(centeredCoord - orig) > MAX_CENTER_SHIFT_TILES) return false;
  const lo = Math.floor(centeredCoord);
  const hi = Math.ceil(centeredCoord);
  const minCheck = Math.min(orig, lo);
  const maxCheck = Math.max(orig, hi);
  const allowWater = navGrid.isOpenWater(tile.x, tile.y);

  for (let c = minCheck; c <= maxCheck; c++) {
    const tx = isVertical ? c : tile.x;
    const ty = isVertical ? tile.y : c;
    if (!isTileCleanForCenteredPixel(navGrid, tx, ty, allowWater)) {
      return false;
    }
  }
  return true;
}

function resolveCenteredRoadPointPixel(
  tile: RouteWaypoint,
  prevTile: RouteWaypoint,
  nextTile: RouteWaypoint,
  navGrid: WorldNavigationGrid
): AdventurePixelPoint {
  const isVertical = Math.abs(nextTile.y - prevTile.y) >= Math.abs(nextTile.x - prevTile.x);
  const sample = resolveTileAxisSample(tile.x, tile.y, isVertical, navGrid);
  if (sample.kind === 'center' && isCenteredCoordSafe(tile, sample.coord, isVertical, navGrid)) {
    const gx = isVertical ? sample.coord : tile.x;
    const gy = isVertical ? tile.y : sample.coord;
    return {
      x: gx * CANVAS_TILE_SIZE + HALF_TILE_PX,
      y: gy * CANVAS_TILE_SIZE + HALF_TILE_PX
    };
  }
  return {
    x: tile.x * CANVAS_TILE_SIZE + HALF_TILE_PX,
    y: tile.y * CANVAS_TILE_SIZE + HALF_TILE_PX
  };
}

function expandDenseOrthogonalTiles(waypoints: readonly RouteWaypoint[]): RouteWaypoint[] {
  const dense: RouteWaypoint[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]!;
    const b = waypoints[i + 1]!;
    forEachOrthogonalStep(a.x, a.y, b.x, b.y, (gx, gy) => {
      const last = dense[dense.length - 1];
      if (!last || last.x !== gx || last.y !== gy) {
        dense.push({ x: gx, y: gy });
      }
    });
  }
  return dense;
}

function partitionTilesIntoRuns(tiles: readonly RouteWaypoint[]): OrthogonalTileRun[] {
  const runs: OrthogonalTileRun[] = [];
  let i = 0;
  while (i < tiles.length - 1) {
    const a = tiles[i]!;
    const b = tiles[i + 1]!;
    const isVertical = Math.abs(b.y - a.y) >= Math.abs(b.x - a.x);
    const delta = isVertical ? b.y - a.y : b.x - a.x;
    const dirSign: 1 | -1 = delta >= 0 ? 1 : -1;
    let j = i + 1;
    while (j + 1 < tiles.length) {
      const cur = tiles[j]!;
      const nxt = tiles[j + 1]!;
      const nxtVert = Math.abs(nxt.y - cur.y) >= Math.abs(nxt.x - cur.x);
      const nxtDelta = nxtVert ? nxt.y - cur.y : nxt.x - cur.x;
      const nxtSign: 1 | -1 = nxtDelta >= 0 ? 1 : -1;
      if (nxtVert !== isVertical || nxtSign !== dirSign) break;
      j++;
    }
    runs.push({ isVertical, dirSign, startIdx: i, endIdx: j });
    i = j;
  }
  return runs;
}

function collapseMonotonicCenterRamps(
  coords: number[],
  tiles: readonly RouteWaypoint[],
  run: OrthogonalTileRun,
  navGrid: WorldNavigationGrid,
  nextTurnDir: -1 | 0 | 1
): void {
  for (let k = 1; k < coords.length - 1; k++) {
    const prev = coords[k - 1]!;
    const cur = coords[k]!;
    const next = coords[k + 1]!;
    const d1 = cur - prev;
    const d2 = next - cur;
    if (d1 === 0 || d2 === 0 || Math.sign(d1) !== Math.sign(d2)) continue;
    const tile = tiles[run.startIdx + k]!;
    if (isCenteredCoordSafe(tile, next, run.isVertical, navGrid)) {
      coords[k] = next;
    } else if (isCenteredCoordSafe(tile, prev, run.isVertical, navGrid)) {
      coords[k] = prev;
    }
  }

  // Collapse a 1-tile pre-corner monotonic half-step into the perpendicular turn itself
  const lastIdx = coords.length - 1;
  if (nextTurnDir !== 0 && lastIdx >= 1) {
    const dLast = coords[lastIdx]! - coords[lastIdx - 1]!;
    if (dLast !== 0 && Math.sign(dLast) === nextTurnDir) {
      const lastTile = tiles[run.endIdx]!;
      if (isCenteredCoordSafe(lastTile, coords[lastIdx - 1]!, run.isVertical, navGrid)) {
        coords[lastIdx] = coords[lastIdx - 1]!;
      }
    }
  }
}

function resolveRunCenteredCoords(
  tiles: readonly RouteWaypoint[],
  run: OrthogonalTileRun,
  navGrid: WorldNavigationGrid,
  nextTurnDir: -1 | 0 | 1 = 0
): number[] {
  const len = run.endIdx - run.startIdx + 1;
  if (run.endIdx - run.startIdx < 2) {
    return Array.from({ length: len }, (_, k) => {
      const tile = tiles[run.startIdx + k]!;
      return run.isVertical ? tile.x : tile.y;
    });
  }

  const samples: CenterAxisSample[] = [];
  const freq = new Map<number, number>();

  for (let idx = run.startIdx; idx <= run.endIdx; idx++) {
    const t = tiles[idx]!;
    const s = resolveTileAxisSample(t.x, t.y, run.isVertical, navGrid);
    samples.push(s);
    if (s.kind === 'center') {
      freq.set(s.coord, (freq.get(s.coord) ?? 0) + 1);
    }
  }

  let consensusCoord: number | null = null;
  let bestCount = -1;
  for (const [coord, count] of freq) {
    if (count > bestCount) {
      bestCount = count;
      consensusCoord = coord;
    }
  }

  const coords = samples.map((s, k) => {
    const tile = tiles[run.startIdx + k]!;
    const base = run.isVertical ? tile.x : tile.y;
    if (s.kind === 'center') return s.coord;
    if (s.kind === 'junction' && consensusCoord !== null) return consensusCoord;
    return base;
  });

  // Suppress brief 1-2 tile mid-run width dips (e.g. corner aprons) when consensusCoord is safe
  if (consensusCoord !== null) {
    for (let k = 0; k < coords.length; k++) {
      if (coords[k] === consensusCoord) continue;
      let matchLen = 1;
      while (k + matchLen < coords.length && coords[k + matchLen] === coords[k]) {
        matchLen++;
      }
      if (matchLen <= 2) {
        for (let m = 0; m < matchLen; m++) {
          coords[k + m] = consensusCoord;
        }
      }
      k += matchLen - 1;
    }
  }

  collapseMonotonicCenterRamps(coords, tiles, run, navGrid, nextTurnDir);

  for (let k = 0; k < coords.length; k++) {
    const tile = tiles[run.startIdx + k]!;
    if (!isCenteredCoordSafe(tile, coords[k]!, run.isVertical, navGrid)) {
      coords[k] = run.isVertical ? tile.x : tile.y;
    }
  }

  // Eliminate 1-2 tile shifted islands adjacent to unshifted tiles (e.g. lamp/obstacle avoidance)
  // so Red aligns smoothly once instead of taking a 16px sub-tile jog before the obstacle.
  for (let k = 0; k < coords.length; k++) {
    const tile = tiles[run.startIdx + k]!;
    const base = run.isVertical ? tile.x : tile.y;
    if (coords[k] === base) continue;
    let spanLen = 1;
    while (k + spanLen < coords.length && coords[k + spanLen] === coords[k]) {
      spanLen++;
    }
    const prevBase =
      k > 0 &&
      coords[k - 1] ===
        (run.isVertical ? tiles[run.startIdx + k - 1]!.x : tiles[run.startIdx + k - 1]!.y);
    const nextIdx = k + spanLen;
    const nextBase =
      nextIdx < coords.length &&
      coords[nextIdx] ===
        (run.isVertical ? tiles[run.startIdx + nextIdx]!.x : tiles[run.startIdx + nextIdx]!.y);
    if (spanLen <= 2 && (prevBase || nextBase)) {
      for (let m = 0; m < spanLen; m++) {
        const mt = tiles[run.startIdx + k + m]!;
        coords[k + m] = run.isVertical ? mt.x : mt.y;
      }
    }
    k += spanLen - 1;
  }

  return coords;
}

function resolveStepKindAndTerrain(
  graph: AdventureWorldGraph,
  prevTile: RouteWaypoint,
  curTile: RouteWaypoint,
  landKind: AdventureLegKind
): { readonly kind: AdventureLegKind; readonly terrain: TravelTerrainMode } {
  const prevKey = tileKey(prevTile.x, prevTile.y, graph.widthTiles);
  const stepKey = tileKey(curTile.x, curTile.y, graph.widthTiles);
  const insideGate =
    graph.gateInteriorTileIds.has(stepKey) || graph.gateInteriorTileIds.has(prevKey);
  const onWater =
    !insideGate &&
    (graph.unbridgedWaterTileIds.has(stepKey) || graph.unbridgedWaterTileIds.has(prevKey));
  return {
    kind: insideGate ? 'gate_pass' : onWater ? 'surf' : landKind,
    terrain: onWater ? 'water' : 'land'
  };
}

interface AlignedPixelStepParams {
  readonly rawSegments: RawTravelSegment[];
  readonly navGrid: WorldNavigationGrid;
  readonly curX: number;
  readonly curY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly isVertRun: boolean;
  readonly isShortStartCorner: boolean;
  readonly kind: AdventureLegKind;
  readonly terrain: TravelTerrainMode;
  readonly startNodeId: DisplayText;
  readonly targetNodeId: DisplayText;
}

function hasHmGateAtPixel(navGrid: WorldNavigationGrid, px: number, py: number): boolean {
  const xr = resolveTileSpanFromPixel(px);
  const yr = resolveTileSpanFromPixel(py);
  for (let ty = yr.minTile; ty <= yr.maxTile; ty++) {
    for (let tx = xr.minTile; tx <= xr.maxTile; tx++) {
      if (navGrid.getHmGateKind(tx, ty) !== null) return true;
    }
  }
  return false;
}

interface SafeCornerMidpointParams {
  readonly navGrid: WorldNavigationGrid;
  readonly curX: number;
  readonly curY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly isVertRun: boolean;
  readonly isShortStartCorner: boolean;
  readonly allowWater: boolean;
}

function resolveSafeCornerMidpoint(params: SafeCornerMidpointParams): AdventurePixelPoint {
  const { navGrid, curX, curY, targetX, targetY, isVertRun, isShortStartCorner, allowWater } =
    params;
  const allowHm =
    hasHmGateAtPixel(navGrid, curX, curY) || hasHmGateAtPixel(navGrid, targetX, targetY);
  const stepPerpFirst = !isShortStartCorner;
  const primaryX = isVertRun ? (stepPerpFirst ? targetX : curX) : stepPerpFirst ? curX : targetX;
  const primaryY = isVertRun ? (stepPerpFirst ? curY : targetY) : stepPerpFirst ? targetY : curY;
  const primarySafe =
    isOrthogonalPixelSegmentSafe(navGrid, curX, curY, primaryX, primaryY, allowWater, allowHm) &&
    isOrthogonalPixelSegmentSafe(
      navGrid,
      primaryX,
      primaryY,
      targetX,
      targetY,
      allowWater,
      allowHm
    );
  if (primarySafe) {
    return { x: primaryX, y: primaryY };
  }

  const altX = primaryX === curX ? targetX : curX;
  const altY = primaryY === curY ? targetY : curY;
  const altSafe =
    isOrthogonalPixelSegmentSafe(navGrid, curX, curY, altX, altY, allowWater, allowHm) &&
    isOrthogonalPixelSegmentSafe(navGrid, altX, altY, targetX, targetY, allowWater, allowHm);
  if (altSafe) {
    return { x: altX, y: altY };
  }
  // When both L-corners touch a directional ledge tile, align perpendicular BEFORE
  // advancing along the run axis so Red never steps sideways onto a ledge.
  const perpFirstX = isVertRun ? targetX : curX;
  const perpFirstY = isVertRun ? curY : targetY;
  return { x: perpFirstX, y: perpFirstY };
}

function appendAlignedPixelStep(params: AlignedPixelStepParams): void {
  const {
    rawSegments,
    navGrid,
    curX,
    curY,
    targetX,
    targetY,
    isVertRun,
    isShortStartCorner,
    kind,
    terrain,
    startNodeId,
    targetNodeId
  } = params;
  if (Math.abs(targetX - curX) < PIXEL_EPSILON && Math.abs(targetY - curY) < PIXEL_EPSILON) return;
  if (Math.abs(targetX - curX) >= PIXEL_EPSILON && Math.abs(targetY - curY) >= PIXEL_EPSILON) {
    const mid = resolveSafeCornerMidpoint({
      navGrid,
      curX,
      curY,
      targetX,
      targetY,
      isVertRun,
      isShortStartCorner,
      allowWater: terrain === 'water'
    });
    appendOrthogonalRawSegments(
      rawSegments,
      curX,
      curY,
      mid.x,
      mid.y,
      kind,
      terrain,
      startNodeId,
      targetNodeId
    );
    appendOrthogonalRawSegments(
      rawSegments,
      mid.x,
      mid.y,
      targetX,
      targetY,
      kind,
      terrain,
      startNodeId,
      targetNodeId
    );
    return;
  }
  appendOrthogonalRawSegments(
    rawSegments,
    curX,
    curY,
    targetX,
    targetY,
    kind,
    terrain,
    startNodeId,
    targetNodeId
  );
}

interface SafeStepTargetInput {
  readonly navGrid: WorldNavigationGrid;
  readonly curX: number;
  readonly curY: number;
  readonly curTile: RouteWaypoint;
  readonly perpPx: number;
  readonly rawAlongPx: number;
  readonly extendedAlongPx: number | null;
  readonly isVertical: boolean;
  readonly allowWater: boolean;
}

function resolveSafeStepTargetPixel(input: SafeStepTargetInput): AdventurePixelPoint {
  const {
    navGrid,
    curX,
    curY,
    curTile,
    perpPx,
    rawAlongPx,
    extendedAlongPx,
    isVertical,
    allowWater
  } = input;
  const allowCurHmGate = hasHmGateAtPixel(navGrid, curX, curY);
  const toPt = (p: number, a: number): AdventurePixelPoint =>
    isVertical ? { x: p, y: a } : { x: a, y: p };
  const isCandidateSafe = (pt: AdventurePixelPoint): boolean => {
    const allowPtHmGate = allowCurHmGate || navGrid.getHmGateKind(curTile.x, curTile.y) !== null;
    return (
      isPixelPointNavigable(
        navGrid,
        pt.x,
        pt.y,
        allowWater,
        navGrid.getHmGateKind(curTile.x, curTile.y) !== null
      ) && hasAnySafeLPath(navGrid, curX, curY, pt.x, pt.y, allowWater, allowPtHmGate)
    );
  };

  if (extendedAlongPx !== null) {
    const extPt = toPt(perpPx, extendedAlongPx);
    if (isCandidateSafe(extPt)) return extPt;
  }

  const centeredPt = toPt(perpPx, rawAlongPx);
  if (isCandidateSafe(centeredPt)) return centeredPt;

  const rawPerpPx = (isVertical ? curTile.x : curTile.y) * CANVAS_TILE_SIZE + HALF_TILE_PX;
  return toPt(rawPerpPx, rawAlongPx);
}

function compileCenteredEdgeRawSegments(
  graph: AdventureWorldGraph,
  edge: AdventureWorldEdge,
  stepFromId: DisplayText,
  stepToId: DisplayText,
  fromNode: AdventureWorldNode,
  toNode: AdventureWorldNode,
  landKind: AdventureLegKind,
  rawSegments: RawTravelSegment[]
): void {
  const tiles = expandDenseOrthogonalTiles(orientEdgeWaypoints(edge, stepFromId));
  if (tiles.length < 2) {
    appendOrthogonalRawSegments(
      rawSegments,
      fromNode.pixelX,
      fromNode.pixelY,
      toNode.pixelX,
      toNode.pixelY,
      landKind,
      'land',
      stepFromId,
      stepToId
    );
    return;
  }

  const runs = partitionTilesIntoRuns(tiles);
  const runCenters = runs.map((run, idx) => {
    const nextRun = runs[idx + 1];
    const nextTurnDir: -1 | 0 | 1 =
      nextRun && nextRun.isVertical !== run.isVertical ? nextRun.dirSign : 0;
    return resolveRunCenteredCoords(tiles, run, graph.navGrid, nextTurnDir);
  });

  let curX = fromNode.pixelX;
  let curY = fromNode.pixelY;
  let lastMeta: { readonly kind: AdventureLegKind; readonly terrain: TravelTerrainMode } = {
    kind: landKind,
    terrain: 'land'
  };

  for (let r = 0; r < runs.length; r++) {
    const run = runs[r]!;
    const centers = runCenters[r]!;
    const nextRunAxisPx =
      r + 1 < runs.length ? runCenters[r + 1]![0]! * CANVAS_TILE_SIZE + HALF_TILE_PX : null;

    for (let k = 1; k < centers.length; k++) {
      const tileIdx = run.startIdx + k;
      const prevTile = tiles[tileIdx - 1]!;
      const curTile = tiles[tileIdx]!;
      lastMeta = resolveStepKindAndTerrain(graph, prevTile, curTile, landKind);

      const perpPx = centers[k]! * CANVAS_TILE_SIZE + HALF_TILE_PX;
      const curAlong = run.isVertical ? curY : curX;
      const rawAlongPx = (run.isVertical ? curTile.y : curTile.x) * CANVAS_TILE_SIZE + HALF_TILE_PX;
      const isCorner = k === centers.length - 1 && nextRunAxisPx !== null;
      const isFinalTile = r === runs.length - 1 && k === centers.length - 1;

      let extendedAlongPx: number | null = null;
      if (isCorner && (nextRunAxisPx - curAlong) * run.dirSign >= 0) {
        extendedAlongPx = nextRunAxisPx;
      } else if (isFinalTile) {
        const endCoordPx = run.isVertical ? toNode.pixelY : toNode.pixelX;
        if ((endCoordPx - curAlong) * run.dirSign >= 0) {
          extendedAlongPx = endCoordPx;
        }
      }

      const target = resolveSafeStepTargetPixel({
        navGrid: graph.navGrid,
        curX,
        curY,
        curTile,
        perpPx,
        rawAlongPx,
        extendedAlongPx,
        isVertical: run.isVertical,
        allowWater: lastMeta.terrain === 'water'
      });
      const isShortStartCorner = r === 0 && k === 1 && centers.length === 2 && isCorner;

      appendAlignedPixelStep({
        rawSegments,
        navGrid: graph.navGrid,
        curX,
        curY,
        targetX: target.x,
        targetY: target.y,
        isVertRun: run.isVertical,
        isShortStartCorner,
        kind: lastMeta.kind,
        terrain: lastMeta.terrain,
        startNodeId: stepFromId,
        targetNodeId: stepToId
      });
      curX = target.x;
      curY = target.y;
    }
  }

  if (
    Math.abs(curX - toNode.pixelX) > PIXEL_EPSILON ||
    Math.abs(curY - toNode.pixelY) > PIXEL_EPSILON
  ) {
    appendAlignedPixelStep({
      rawSegments,
      navGrid: graph.navGrid,
      curX,
      curY,
      targetX: toNode.pixelX,
      targetY: toNode.pixelY,
      isVertRun: Math.abs(toNode.pixelY - curY) >= Math.abs(toNode.pixelX - curX),
      isShortStartCorner: false,
      kind: lastMeta.kind,
      terrain: lastMeta.terrain,
      startNodeId: stepFromId,
      targetNodeId: stepToId
    });
  }
}

function findUndergroundHotspot(
  node: AdventureWorldNode,
  targetNodeId: DisplayText
): ContinentAdventureBuildingHotspot | undefined {
  const exact = node.routeHotspots?.find(
    (h) => h.actionKind === 'underground_warp' && h.warpTargetNodeId === targetNodeId
  );
  if (exact) return exact;
  const undergroundHotspots = node.routeHotspots?.filter(
    (h) => h.actionKind === 'underground_warp'
  );
  return undergroundHotspots?.length === 1 ? undergroundHotspots[0] : undefined;
}

function appendTilePathRawSegments(
  rawSegments: RawTravelSegment[],
  path: readonly RouteWaypoint[],
  startPixel: AdventurePixelPoint,
  endPixel: AdventurePixelPoint,
  kind: AdventureLegKind,
  startNodeId: DisplayText,
  targetNodeId: DisplayText
): void {
  let curX = startPixel.x;
  let curY = startPixel.y;
  for (let i = 1; i < path.length; i++) {
    const tile = path[i]!;
    const isLast = i === path.length - 1;
    const nextX = isLast ? endPixel.x : tile.x * CANVAS_TILE_SIZE + HALF_TILE_PX;
    const nextY = isLast ? endPixel.y : tile.y * CANVAS_TILE_SIZE + HALF_TILE_PX;
    appendOrthogonalRawSegments(
      rawSegments,
      curX,
      curY,
      nextX,
      nextY,
      kind,
      'land',
      startNodeId,
      targetNodeId
    );
    curX = nextX;
    curY = nextY;
  }
  if (Math.abs(curX - endPixel.x) > PIXEL_EPSILON || Math.abs(curY - endPixel.y) > PIXEL_EPSILON) {
    appendOrthogonalRawSegments(
      rawSegments,
      curX,
      curY,
      endPixel.x,
      endPixel.y,
      kind,
      'land',
      startNodeId,
      targetNodeId
    );
  }
}

function compileUndergroundTransitSegments(
  graph: AdventureWorldGraph,
  fromNode: AdventureWorldNode,
  toNode: AdventureWorldNode,
  stepFromId: DisplayText,
  stepToId: DisplayText,
  landKind: AdventureLegKind,
  rawSegments: RawTravelSegment[]
): void {
  const entryHotspot = findUndergroundHotspot(fromNode, stepToId);
  const exitHotspot = findUndergroundHotspot(toNode, stepFromId);

  if (!entryHotspot || !exitHotspot) {
    rawSegments.push({
      kind: 'cave_warp',
      terrain: 'land',
      direction: resolveSpriteDirection(
        toNode.pixelX - fromNode.pixelX,
        toNode.pixelY - fromNode.pixelY
      ),
      startX: fromNode.pixelX,
      startY: fromNode.pixelY,
      endX: toNode.pixelX,
      endY: toNode.pixelY,
      startNodeId: stepFromId,
      targetNodeId: stepToId
    });
    return;
  }

  const navCtx = {
    navGrid: graph.navGrid,
    widthTiles: graph.widthTiles,
    heightTiles: graph.heightTiles
  };

  const entryDoorX = Math.floor(entryHotspot.doorPixelX / CANVAS_TILE_SIZE);
  const entryDoorY = Math.floor(entryHotspot.doorPixelY / CANVAS_TILE_SIZE);
  const entryDoorstep: RouteWaypoint = {
    x: entryDoorX,
    y: Math.min(graph.heightTiles - 1, entryDoorY + 1)
  };
  const entryDoorstepPixel: AdventurePixelPoint = {
    x: entryDoorstep.x * CANVAS_TILE_SIZE + HALF_TILE_PX,
    y: entryDoorstep.y * CANVAS_TILE_SIZE + HALF_TILE_PX
  };

  const exitDoorX = Math.floor(exitHotspot.doorPixelX / CANVAS_TILE_SIZE);
  const exitDoorY = Math.floor(exitHotspot.doorPixelY / CANVAS_TILE_SIZE);
  const exitDoorstep: RouteWaypoint = {
    x: exitDoorX,
    y: Math.min(graph.heightTiles - 1, exitDoorY + 1)
  };
  const exitDoorstepPixel: AdventurePixelPoint = {
    x: exitDoorstep.x * CANVAS_TILE_SIZE + HALF_TILE_PX,
    y: exitDoorstep.y * CANVAS_TILE_SIZE + HALF_TILE_PX
  };

  // 1. Walk along navGrid from route node to entry doorstep, then step north into entry door
  const entryPath = findDirectedOrBidirectionalConnectorPath(
    { x: fromNode.gridX, y: fromNode.gridY },
    entryDoorstep,
    navCtx,
    false
  );
  appendTilePathRawSegments(
    rawSegments,
    entryPath,
    { x: fromNode.pixelX, y: fromNode.pixelY },
    entryDoorstepPixel,
    landKind,
    stepFromId,
    stepToId
  );
  appendOrthogonalRawSegments(
    rawSegments,
    entryDoorstepPixel.x,
    entryDoorstepPixel.y,
    entryHotspot.doorPixelX,
    entryHotspot.doorPixelY,
    landKind,
    'land',
    stepFromId,
    stepToId
  );

  // 2. Underground glide (cave_warp) from entry door to exit door
  rawSegments.push({
    kind: 'cave_warp',
    terrain: 'land',
    direction: resolveSpriteDirection(
      exitHotspot.doorPixelX - entryHotspot.doorPixelX,
      exitHotspot.doorPixelY - entryHotspot.doorPixelY
    ),
    startX: entryHotspot.doorPixelX,
    startY: entryHotspot.doorPixelY,
    endX: exitHotspot.doorPixelX,
    endY: exitHotspot.doorPixelY,
    startNodeId: stepFromId,
    targetNodeId: stepToId
  });

  // 3. Step south out of exit door onto exit doorstep, then walk along navGrid to destination node
  appendOrthogonalRawSegments(
    rawSegments,
    exitHotspot.doorPixelX,
    exitHotspot.doorPixelY,
    exitDoorstepPixel.x,
    exitDoorstepPixel.y,
    landKind,
    'land',
    stepFromId,
    stepToId
  );
  const exitPath = findDirectedOrBidirectionalConnectorPath(
    exitDoorstep,
    { x: toNode.gridX, y: toNode.gridY },
    navCtx,
    false
  );
  appendTilePathRawSegments(
    rawSegments,
    exitPath,
    exitDoorstepPixel,
    { x: toNode.pixelX, y: toNode.pixelY },
    landKind,
    stepFromId,
    stepToId
  );
}

/**
 * Compiles a planned adventure route into orthogonal, timed GSAP travel legs
 * aligned along the true centerline of roads, bridges, and gatehouse portals.
 */
export function compileAdventureTravelLegs(
  graph: AdventureWorldGraph,
  route: AdventurePlannedRoute,
  isBike: boolean
): AdventureCompiledTravelPlan {
  const fromId = route.nodeIds[0];
  const toId = route.nodeIds[route.nodeIds.length - 1];
  if (!fromId || !toId) {
    return buildFinalTravelPlan([]);
  }

  if (route.isFly) {
    const fromNode = graph.nodesById.get(fromId);
    const toNode = graph.nodesById.get(toId);
    if (!fromNode || !toNode) return buildFinalTravelPlan([]);
    return buildFinalTravelPlan([
      {
        kind: 'fly',
        terrain: 'land',
        direction: resolveSpriteDirection(
          toNode.pixelX - fromNode.pixelX,
          toNode.pixelY - fromNode.pixelY
        ),
        startX: fromNode.pixelX,
        startY: fromNode.pixelY,
        endX: toNode.pixelX,
        endY: toNode.pixelY,
        startNodeId: fromId,
        targetNodeId: toId
      }
    ]);
  }

  const landKind: AdventureLegKind = isBike ? 'bike' : 'walk';
  const rawSegments: RawTravelSegment[] = [];

  for (let i = 0; i < route.edgeIds.length; i++) {
    const edgeId = route.edgeIds[i]!;
    const stepFromId = route.nodeIds[i]!;
    const stepToId = route.nodeIds[i + 1]!;
    const edge = graph.edgesById.get(edgeId);
    const fromNode = graph.nodesById.get(stepFromId);
    const toNode = graph.nodesById.get(stepToId);
    if (!edge || !fromNode || !toNode) continue;

    if (edge.isTransitCaveWarp) {
      compileUndergroundTransitSegments(
        graph,
        fromNode,
        toNode,
        stepFromId,
        stepToId,
        landKind,
        rawSegments
      );
      continue;
    }

    const fromExitAnchor = fromNode.isUnifiedCaveMassif
      ? fromNode.portalAnchorsByNeighbor?.[stepToId]
      : undefined;
    const toEntryAnchor = toNode.isUnifiedCaveMassif
      ? toNode.portalAnchorsByNeighbor?.[stepFromId]
      : undefined;

    if (fromExitAnchor) {
      rawSegments.push({
        kind: 'cave_warp',
        terrain: 'land',
        direction: resolveSpriteDirection(
          fromExitAnchor.mouthPixelX - fromNode.pixelX,
          fromExitAnchor.mouthPixelY - fromNode.pixelY
        ),
        startX: fromNode.pixelX,
        startY: fromNode.pixelY,
        endX: fromExitAnchor.mouthPixelX,
        endY: fromExitAnchor.mouthPixelY,
        startNodeId: stepFromId,
        targetNodeId: stepToId
      });
    }

    const effectiveFromNode: AdventureWorldNode = fromExitAnchor
      ? {
          ...fromNode,
          gridX: fromExitAnchor.mouthX,
          gridY: fromExitAnchor.mouthY,
          pixelX: fromExitAnchor.mouthPixelX,
          pixelY: fromExitAnchor.mouthPixelY
        }
      : fromNode;

    const effectiveToNode: AdventureWorldNode = toEntryAnchor
      ? {
          ...toNode,
          gridX: toEntryAnchor.mouthX,
          gridY: toEntryAnchor.mouthY,
          pixelX: toEntryAnchor.mouthPixelX,
          pixelY: toEntryAnchor.mouthPixelY
        }
      : toNode;

    compileCenteredEdgeRawSegments(
      graph,
      edge,
      stepFromId,
      stepToId,
      effectiveFromNode,
      effectiveToNode,
      landKind,
      rawSegments
    );

    if (toEntryAnchor) {
      rawSegments.push({
        kind: 'cave_warp',
        terrain: 'land',
        direction: resolveSpriteDirection(
          toNode.pixelX - toEntryAnchor.mouthPixelX,
          toNode.pixelY - toEntryAnchor.mouthPixelY
        ),
        startX: toEntryAnchor.mouthPixelX,
        startY: toEntryAnchor.mouthPixelY,
        endX: toNode.pixelX,
        endY: toNode.pixelY,
        startNodeId: stepFromId,
        targetNodeId: stepToId
      });
    }
  }

  return buildFinalTravelPlan(coalesceRawSegments(rawSegments));
}

/**
 * Resolves exact centerline world-pixel vertices for rendering `#preview-lines`
 * and viewport prewarming in exact 1:1 parity with compiled travel legs.
 */
export function resolveCenteredRoutePixelPoints(
  graph: AdventureWorldGraph,
  route: AdventurePlannedRoute
): readonly AdventurePixelPoint[] {
  const plan = compileAdventureTravelLegs(graph, route, false);
  if (plan.legs.length === 0) return [];
  const points: AdventurePixelPoint[] = [{ x: plan.legs[0]!.startX, y: plan.legs[0]!.startY }];
  for (const leg of plan.legs) {
    points.push({ x: leg.endX, y: leg.endY });
  }
  return points;
}

function findObstacleSafeHuntPath(
  graph: AdventureWorldGraph,
  start: RouteWaypoint,
  end: RouteWaypoint,
  allowSurf: boolean,
  blockedTileKeys?: ReadonlySet<number>
): readonly RouteWaypoint[] | null {
  if (start.x === end.x && start.y === end.y) return [start];
  const ctx = {
    navGrid: graph.navGrid,
    widthTiles: graph.widthTiles,
    heightTiles: graph.heightTiles
  };
  if (blockedTileKeys && blockedTileKeys.size > 0) {
    if (blockedTileKeys.has(tileKey(end.x, end.y, graph.widthTiles))) {
      return null;
    }
    return (
      tryFindBuildingSafeConnectorPath(
        start,
        end,
        ctx,
        allowSurf,
        false,
        'bidirectional',
        blockedTileKeys
      ) ??
      tryFindBuildingSafeConnectorPath(
        start,
        end,
        ctx,
        allowSurf,
        false,
        'forward_only',
        blockedTileKeys
      )
    );
  }
  return findDirectedOrBidirectionalConnectorPath(start, end, ctx, allowSurf);
}

function compileHuntPathToLegs(
  graph: AdventureWorldGraph,
  path: readonly RouteWaypoint[],
  nodeId: DisplayText,
  hasBike: boolean,
  endpoints?: {
    readonly startPixel?: AdventurePixelPoint;
    readonly endPixel?: AdventurePixelPoint;
  }
): AdventureCompiledTravelPlan {
  const rawSegments: RawTravelSegment[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]!;
    const b = path[i + 1]!;
    const prevKey = tileKey(a.x, a.y, graph.widthTiles);
    const stepKey = tileKey(b.x, b.y, graph.widthTiles);
    const onWater = graph.navGrid.isOpenWater(b.x, b.y);
    const touchesGrass = graph.tallGrassTileIds.has(stepKey) || graph.tallGrassTileIds.has(prevKey);
    const kind: AdventureLegKind = onWater ? 'surf' : hasBike && !touchesGrass ? 'bike' : 'walk';
    const terrain: TravelTerrainMode = onWater ? 'water' : 'land';
    const startX =
      i === 0 && endpoints?.startPixel
        ? endpoints.startPixel.x
        : a.x * CANVAS_TILE_SIZE + HALF_TILE_PX;
    const startY =
      i === 0 && endpoints?.startPixel
        ? endpoints.startPixel.y
        : a.y * CANVAS_TILE_SIZE + HALF_TILE_PX;
    const endX =
      i === path.length - 2 && endpoints?.endPixel
        ? endpoints.endPixel.x
        : b.x * CANVAS_TILE_SIZE + HALF_TILE_PX;
    const endY =
      i === path.length - 2 && endpoints?.endPixel
        ? endpoints.endPixel.y
        : b.y * CANVAS_TILE_SIZE + HALF_TILE_PX;
    appendOrthogonalRawSegments(
      rawSegments,
      startX,
      startY,
      endX,
      endY,
      kind,
      terrain,
      nodeId,
      nodeId
    );
  }
  return buildFinalTravelPlan(coalesceRawSegments(rawSegments));
}

const MAX_FISHING_SHORE_BFS_VISITED = 12000 as const;
const MAX_FISHING_SHORE_SEARCH_RADIUS_TILES = 48 as const;

interface FishingSpotMatch {
  readonly standTile: RouteWaypoint;
  readonly waterTile: RouteWaypoint;
  readonly facing: SpriteFacingDirection;
}

function computeDryWalkDistancesFromAnchor(
  navGrid: WorldNavigationGrid,
  anchor: RouteWaypoint,
  blockedTileKeys?: ReadonlySet<number>
): ReadonlyMap<number, number> {
  const distByKey = new Map<number, number>();
  if (!navGrid.isInBounds(anchor.x, anchor.y) || navGrid.isSolidBlocked(anchor.x, anchor.y)) {
    return distByKey;
  }

  const startKey = tileKey(anchor.x, anchor.y, navGrid.width);
  const queue: number[] = [startKey];
  distByKey.set(startKey, 0);
  let head = 0;

  while (head < queue.length && distByKey.size < MAX_FISHING_SHORE_BFS_VISITED) {
    const curKey = queue[head++]!;
    const cx = curKey % navGrid.width;
    const cy = Math.floor(curKey / navGrid.width);
    const curDist = distByKey.get(curKey)!;

    for (const [dx, dy] of CARDINAL_OFFSETS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!navGrid.isInBounds(nx, ny)) continue;
      if (
        Math.abs(nx - anchor.x) > MAX_FISHING_SHORE_SEARCH_RADIUS_TILES ||
        Math.abs(ny - anchor.y) > MAX_FISHING_SHORE_SEARCH_RADIUS_TILES
      ) {
        continue;
      }
      const nKey = tileKey(nx, ny, navGrid.width);
      if (distByKey.has(nKey)) continue;
      if (blockedTileKeys?.has(nKey)) continue;
      if (navGrid.isSolidBlocked(nx, ny) || navGrid.isOpenWater(nx, ny) || navGrid.hasNpc(nx, ny)) {
        continue;
      }
      if (!isBidirectionalLedgeSafe(navGrid, cx, cy, nx, ny)) continue;
      distByKey.set(nKey, curDist + 1);
      queue.push(nKey);
    }
  }

  return distByKey;
}

function isDryStandableShoreCell(
  navGrid: WorldNavigationGrid,
  x: number,
  y: number,
  blockedTileKeys?: ReadonlySet<number>
): boolean {
  return (
    navGrid.isInBounds(x, y) &&
    !navGrid.isSolidBlocked(x, y) &&
    !navGrid.isOpenWater(x, y) &&
    !navGrid.hasNpc(x, y) &&
    !isLedgeTile(navGrid, x, y) &&
    !blockedTileKeys?.has(tileKey(x, y, navGrid.width))
  );
}

function findReachableShoreMatchForWaterTiles(
  navGrid: WorldNavigationGrid,
  waterTiles: readonly RouteWaypoint[],
  dryDistByKey: ReadonlyMap<number, number>,
  blockedTileKeys?: ReadonlySet<number>
): FishingSpotMatch | null {
  let best: FishingSpotMatch | null = null;
  let bestDist = Infinity;

  for (const waterTile of waterTiles) {
    if (!navGrid.isOpenWater(waterTile.x, waterTile.y)) continue;
    if (blockedTileKeys?.has(tileKey(waterTile.x, waterTile.y, navGrid.width))) continue;
    for (const [dx, dy] of CARDINAL_OFFSETS) {
      const sx = waterTile.x + dx;
      const sy = waterTile.y + dy;
      if (!isDryStandableShoreCell(navGrid, sx, sy, blockedTileKeys)) continue;
      const walkDist = dryDistByKey.get(tileKey(sx, sy, navGrid.width));
      if (walkDist === undefined || walkDist >= bestDist) continue;
      bestDist = walkDist;
      best = {
        standTile: { x: sx, y: sy },
        waterTile,
        facing: resolveSpriteDirection(waterTile.x - sx, waterTile.y - sy)
      };
    }
  }

  return best;
}

function findAnyReachableDryShoreMatch(
  navGrid: WorldNavigationGrid,
  dryDistByKey: ReadonlyMap<number, number>,
  blockedTileKeys?: ReadonlySet<number>
): FishingSpotMatch | null {
  let best: FishingSpotMatch | null = null;
  let bestDist = Infinity;

  for (const [standKey, walkDist] of dryDistByKey) {
    if (walkDist >= bestDist) continue;
    const sx = standKey % navGrid.width;
    const sy = Math.floor(standKey / navGrid.width);
    if (!isDryStandableShoreCell(navGrid, sx, sy, blockedTileKeys)) continue;
    for (const [dx, dy] of CARDINAL_OFFSETS) {
      const wx = sx + dx;
      const wy = sy + dy;
      if (!navGrid.isOpenWater(wx, wy) || navGrid.isSolidBlocked(wx, wy)) continue;
      if (blockedTileKeys?.has(tileKey(wx, wy, navGrid.width))) continue;
      bestDist = walkDist;
      best = {
        standTile: { x: sx, y: sy },
        waterTile: { x: wx, y: wy },
        facing: resolveSpriteDirection(dx, dy)
      };
      break;
    }
  }

  return best;
}

function resolveNearestFishingSpot(
  graph: AdventureWorldGraph,
  node: AdventureWorldNode,
  waterTilesOverride?: readonly RouteWaypoint[],
  blockedTileKeys?: ReadonlySet<number>
): FishingSpotMatch | null {
  const waterTiles = waterTilesOverride ?? node.waterHuntTiles;
  if (waterTiles.length === 0) return null;

  if (node.isOnWater) {
    const standTile: RouteWaypoint = { x: node.gridX, y: node.gridY };
    for (const [dx, dy] of CARDINAL_OFFSETS) {
      const wx = node.gridX + dx;
      const wy = node.gridY + dy;
      if (
        graph.navGrid.isOpenWater(wx, wy) &&
        !blockedTileKeys?.has(tileKey(wx, wy, graph.widthTiles))
      ) {
        return {
          standTile,
          waterTile: { x: wx, y: wy },
          facing: resolveSpriteDirection(dx, dy)
        };
      }
    }
    const fallbackWater = waterTiles[0]!;
    return {
      standTile,
      waterTile: fallbackWater,
      facing: resolveSpriteDirection(fallbackWater.x - node.gridX, fallbackWater.y - node.gridY)
    };
  }

  const dryDistByKey = computeDryWalkDistancesFromAnchor(
    graph.navGrid,
    { x: node.gridX, y: node.gridY },
    blockedTileKeys
  );

  const directMatch = findReachableShoreMatchForWaterTiles(
    graph.navGrid,
    waterTiles,
    dryDistByKey,
    blockedTileKeys
  );
  if (directMatch) return directMatch;

  const nearbyShoreMatch = findAnyReachableDryShoreMatch(
    graph.navGrid,
    dryDistByKey,
    blockedTileKeys
  );
  if (nearbyShoreMatch) return nearbyShoreMatch;

  // In-place fallback is strictly restricted to indoor caves / unified cave massifs
  // (or explicit Studio manual fishingOverride:'allow'), NEVER casting onto dry exterior streets.
  if (!isCaveOrMountainNode(node) && !node.hasManualFishingOverride) {
    return null;
  }

  const standTile: RouteWaypoint = { x: node.gridX, y: node.gridY };
  const candidateWater = waterTiles[0]!;
  const isAdjacent =
    Math.abs(candidateWater.x - standTile.x) + Math.abs(candidateWater.y - standTile.y) === 1;
  const waterTile = isAdjacent
    ? candidateWater
    : buildAdjacentFallbackWaterTile(standTile, graph.widthTiles, graph.heightTiles, graph.navGrid);
  return {
    standTile,
    waterTile,
    facing: resolveSpriteDirection(waterTile.x - standTile.x, waterTile.y - standTile.y)
  };
}

function resolveClosestBlockingObstacleReason(
  touchedKeys: ReadonlySet<number> | undefined,
  obstacleByTileKey: ReadonlyMap<number, DynamicGateObstacle>,
  targetTiles: readonly RouteWaypoint[]
): DisplayText | null {
  if (!touchedKeys || touchedKeys.size === 0) return null;
  let bestObstacle: DynamicGateObstacle | null = null;
  let bestDist = Infinity;

  for (const key of touchedKeys) {
    const obs = obstacleByTileKey.get(key);
    if (!obs) continue;
    if (targetTiles.length === 0) {
      return obs.reason;
    }
    for (const tile of targetTiles) {
      const dist = Math.hypot(tile.x - obs.gridX, tile.y - obs.gridY);
      if (dist < bestDist) {
        bestDist = dist;
        bestObstacle = obs;
      }
    }
  }

  return bestObstacle?.reason ?? null;
}

/**
 * Evaluates live wild-hunting reachability (tall grass & navigable water/fishing) at `node`
 * against currently active dynamic gate obstacles (`activeObstacles`) in <0.2ms, returning
 * live reachable tiles and exact blocking reasons whenever an active obstacle seals the patch.
 */
export function resolveLiveNodeWildHuntState(
  graph: AdventureWorldGraph,
  node: AdventureWorldNode,
  activeObstacles: readonly DynamicGateObstacle[],
  options?: LiveNodeWildHuntOptions
): LiveNodeWildHuntState {
  const staticState: LiveNodeWildHuntState = {
    tallGrassTiles: node.tallGrassTiles,
    waterHuntTiles: node.waterHuntTiles,
    hasTallGrass: node.hasTallGrass,
    hasWaterHunt: node.hasWaterHunt,
    blockedTallGrassReason: null,
    blockedWaterReason: null
  };

  if (
    isCaveOrMountainNode(node) ||
    activeObstacles.length === 0 ||
    (!node.hasTallGrass && !node.hasWaterHunt)
  ) {
    return staticState;
  }

  const blockedTileKeys = buildActiveObstacleBlockedTileKeys(
    activeObstacles,
    graph.widthTiles,
    graph.heightTiles
  );
  if (blockedTileKeys.size === 0) return staticState;

  const obstacleByTileKey = buildActiveObstacleByTileKey(
    activeObstacles,
    graph.widthTiles,
    graph.heightTiles
  );
  const allowCoastalWaterMargin = Boolean(node.huntAllowCoastalWaterMargin);
  const anchor: RouteWaypoint = { x: node.gridX, y: node.gridY };

  const livePatches = detectReachableWildHuntPatches({
    anchor,
    boxes: node.huntParcelBoxes ?? [],
    routeWaypoints: node.huntRouteWaypoints,
    navGrid: graph.navGrid,
    tallGrassTileIds: graph.tallGrassTileIds,
    settlementInteriorKeys: allowCoastalWaterMargin ? undefined : graph.settlementInteriorKeys,
    blockedTileKeys,
    allowSurfForGrass: Boolean(node.huntAllowSurfForGrass || options?.allowSurf || node.isOnWater),
    allowCoastalWaterMargin
  });

  const rawWaterState = resolveWaterHuntWithOverride(
    livePatches.waterHuntTiles,
    node.fishingOverride,
    anchor,
    graph.widthTiles,
    graph.heightTiles,
    graph.navGrid
  );
  const waterState = sanitizeExteriorWaterHuntState({
    waterState: rawWaterState,
    anchor,
    anchorOnWater: node.isOnWater,
    isCaveNode: false,
    hasManualFishingOverride: Boolean(node.hasManualFishingOverride),
    navGrid: graph.navGrid,
    blockedTileKeys
  });

  const liveHasGrass = livePatches.tallGrassTiles.length > 0;
  const blockedTallGrassReason =
    node.hasTallGrass && !liveHasGrass
      ? resolveClosestBlockingObstacleReason(
          livePatches.touchedBlockedGrassKeys,
          obstacleByTileKey,
          node.tallGrassTiles
        )
      : null;

  const blockedWaterReason =
    node.hasWaterHunt && !waterState.hasWaterHunt
      ? resolveClosestBlockingObstacleReason(
          livePatches.touchedBlockedWaterKeys,
          obstacleByTileKey,
          node.waterHuntTiles
        )
      : null;

  return {
    tallGrassTiles: livePatches.tallGrassTiles,
    waterHuntTiles: waterState.waterHuntTiles,
    hasTallGrass: liveHasGrass,
    hasWaterHunt: waterState.hasWaterHunt,
    blockedTallGrassReason,
    blockedWaterReason
  };
}

/**
 * Compiles the orthogonal approach from a node's parked anchor into the closest cell
 * of its bound tall-grass, open-water, or shoreline fishing spot (using Bicycle on roads/bridges
 * when owned, dismounting to walk upon entering tall grass, and supporting hybrid Surf <-> Walk).
 */
export function compileWildHuntEntryPlan(
  graph: AdventureWorldGraph,
  node: AdventureWorldNode,
  surface: ContinentAdventureHuntSurface,
  options: WildHuntPlanOptions
): WildHuntEntryPlanResult | null {
  const {
    allowSurf,
    hasBike = false,
    blockedTileKeys,
    tallGrassTilesOverride,
    waterHuntTilesOverride
  } = options;

  if (surface === 'fishing') {
    const waterTiles = waterHuntTilesOverride ?? node.waterHuntTiles;
    const hasWater = waterHuntTilesOverride ? waterTiles.length > 0 : node.hasWaterHunt;
    if (!hasWater && !node.isOnWater) return null;
    const spot = resolveNearestFishingSpot(graph, node, waterTiles, blockedTileKeys);
    if (!spot) return null;

    const canCrossWater = node.isOnWater;
    const approachPath = findObstacleSafeHuntPath(
      graph,
      { x: node.gridX, y: node.gridY },
      spot.standTile,
      canCrossWater,
      blockedTileKeys
    );
    if (!approachPath) return null;
    const compiled = compileHuntPathToLegs(graph, approachPath, node.id, hasBike, {
      startPixel: { x: node.pixelX, y: node.pixelY }
    });
    return {
      surface: 'fishing',
      targetTile: spot.standTile,
      waterTile: spot.waterTile,
      facing: spot.facing,
      legs: compiled.legs,
      totalDurationSec: compiled.totalDurationSec
    };
  }

  const tiles =
    surface === 'water'
      ? (waterHuntTilesOverride ?? node.waterHuntTiles)
      : (tallGrassTilesOverride ?? node.tallGrassTiles);
  const available =
    surface === 'water'
      ? (waterHuntTilesOverride ? tiles.length > 0 : node.hasWaterHunt) && allowSurf
      : tallGrassTilesOverride
        ? tiles.length > 0
        : node.hasTallGrass;
  if (!available || tiles.length === 0) return null;

  let nearest = tiles[0]!;
  let nearestDist = Infinity;
  for (const tile of tiles) {
    const d = Math.hypot(tile.x - node.gridX, tile.y - node.gridY);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = tile;
    }
  }

  const canCrossWater = allowSurf || surface === 'water' || node.isOnWater;
  const approachPath = findObstacleSafeHuntPath(
    graph,
    { x: node.gridX, y: node.gridY },
    nearest,
    canCrossWater,
    blockedTileKeys
  );
  if (!approachPath) return null;
  const compiled = compileHuntPathToLegs(graph, approachPath, node.id, hasBike, {
    startPixel: { x: node.pixelX, y: node.pixelY }
  });
  return {
    surface,
    targetTile: nearest,
    legs: compiled.legs,
    totalDurationSec: compiled.totalDurationSec
  };
}

/**
 * Picks the next adjacent orthogonal tile inside the active hunting patch (tall grass or water)
 * for continuous wild patrols, avoiding immediate backtracking and active dynamic obstacles.
 */
export function pickNextWildHuntStep(
  node: AdventureWorldNode,
  surface: ContinentAdventureHuntSurface,
  currentTile: RouteWaypoint,
  previousTile: RouteWaypoint | null,
  stepIndex: number,
  options?: PickNextWildHuntStepOptions
): RouteWaypoint | null {
  const tiles =
    options?.tilesOverride ?? (surface === 'water' ? node.waterHuntTiles : node.tallGrassTiles);
  if (tiles.length <= 1) return null;

  const blockedKeys = options?.blockedTileKeys;
  const widthTiles = options?.widthTiles;
  const tileByCoords = new Map<string, RouteWaypoint>();
  for (const t of tiles) {
    if (blockedKeys && widthTiles !== undefined && blockedKeys.has(tileKey(t.x, t.y, widthTiles))) {
      continue;
    }
    tileByCoords.set(`${t.x}_${t.y}`, t);
  }

  const neighbors: RouteWaypoint[] = [];
  for (const [dx, dy] of CARDINAL_OFFSETS) {
    const candidate = tileByCoords.get(`${currentTile.x + dx}_${currentTile.y + dy}`);
    if (candidate) neighbors.push(candidate);
  }
  if (neighbors.length === 0) return null;

  const nonBacktrack = previousTile
    ? neighbors.filter((n) => n.x !== previousTile.x || n.y !== previousTile.y)
    : neighbors;
  const pool = nonBacktrack.length > 0 ? nonBacktrack : neighbors;
  const hash = Math.abs(
    currentTile.x * HASH_STEP_PRIME_A +
      currentTile.y * HASH_STEP_PRIME_B +
      (stepIndex + 1) * HASH_STEP_PRIME_C
  );
  return pool[hash % pool.length]!;
}

/**
 * Compiles the orthogonal return path from Red's current hunting tile (grass or water)
 * back to the parked anchor of the current node when "Detener Caza" is pressed.
 */
export function compileWildHuntReturnPlan(
  graph: AdventureWorldGraph,
  node: AdventureWorldNode,
  currentHuntTile: RouteWaypoint,
  options: WildHuntPlanOptions
): AdventureCompiledTravelPlan {
  const { allowSurf, hasBike = false, blockedTileKeys } = options;
  const canCrossWater = allowSurf || node.isOnWater;
  const returnPath = findObstacleSafeHuntPath(
    graph,
    currentHuntTile,
    { x: node.gridX, y: node.gridY },
    canCrossWater,
    blockedTileKeys
  ) ??
    findObstacleSafeHuntPath(
      graph,
      currentHuntTile,
      { x: node.gridX, y: node.gridY },
      canCrossWater
    ) ?? [currentHuntTile, { x: node.gridX, y: node.gridY }];
  return compileHuntPathToLegs(graph, returnPath, node.id, hasBike, {
    endPixel: { x: node.pixelX, y: node.pixelY }
  });
}

/**
 * Extracts clickable urban building hotspots for a city/town POI node
 * as well as absorbed roadside/underground hotspots (`node.routeHotspots`).
 */
export function extractCityBuildingHotspots(
  node: AdventureWorldNode
): ContinentAdventureBuildingHotspot[] {
  const hotspots: ContinentAdventureBuildingHotspot[] = [];
  const layout = node.urbanLayout;
  if (layout && layout.buildings.length > 0) {
    for (const b of layout.buildings) {
      const meta = BUILDING_HOTSPOT_META[b.type];
      if (!meta) continue;

      const isNamedLandmarkHouse = node.type === 'water_landmark' && b.type === 'fan_club';
      const label = isNamedLandmarkHouse
        ? stripLandmarkRouteParenSuffix(node.name) || meta.label
        : meta.label;
      const icon = isNamedLandmarkHouse ? '🏠' : meta.icon;

      hotspots.push({
        id: b.id,
        poiId: node.id,
        buildingType: b.type,
        actionKind: meta.actionKind,
        label,
        icon,
        pixelX: b.x * CANVAS_TILE_SIZE + (b.pixelOffsetX ?? 0),
        pixelY: b.y * CANVAS_TILE_SIZE + (b.pixelOffsetY ?? 0),
        pixelW: b.width * CANVAS_TILE_SIZE,
        pixelH: b.height * CANVAS_TILE_SIZE,
        doorPixelX: b.doorX * CANVAS_TILE_SIZE + HALF_TILE_PX,
        doorPixelY: b.doorY * CANVAS_TILE_SIZE + HALF_TILE_PX,
        ...(b.gate ? { gate: b.gate } : {})
      });
    }
  }
  if (node.routeHotspots && node.routeHotspots.length > 0) {
    hotspots.push(...node.routeHotspots);
  }
  return hotspots;
}

const ADJACENT_EXIT_LOOKAHEAD_TILES = 12 as const;
const ADJACENT_EXIT_VECTOR_WEIGHT = 0.45 as const;
const ADJACENT_DEST_VECTOR_WEIGHT = 0.55 as const;
const ADJACENT_SORT_EPSILON = 1e-4 as const;
const CARDINAL_DIRECTION_SORT_ORDER: Readonly<Record<AdventureCardinalDirection, number>> = {
  N: 0,
  S: 1,
  W: 2,
  E: 3
};

interface AdjacentDirectionVector {
  readonly dirX: number;
  readonly dirY: number;
  readonly destDx: number;
  readonly destDy: number;
}

function resolveCardinalDirection(dx: number, dy: number): AdventureCardinalDirection {
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'E' : 'W';
  }
  return dy >= 0 ? 'S' : 'N';
}

function resolveOrientedEdgeExitPoint(
  edge: AdventureWorldEdge,
  current: AdventureWorldNode,
  neighbor: AdventureWorldNode
): RouteWaypoint {
  const isForward = edge.fromNodeId === current.id;
  const rawWps =
    !isForward && edge.reverseWaypoints && edge.reverseWaypoints.length >= 2
      ? edge.reverseWaypoints
      : isForward
        ? edge.waypoints
        : edge.waypoints.toReversed();
  if (rawWps.length < 2 || edge.isTransitCaveWarp) {
    return { x: neighbor.gridX, y: neighbor.gridY };
  }

  let walked = 0;
  for (let i = 1; i < rawWps.length; i++) {
    const prev = rawWps[i - 1]!;
    const cur = rawWps[i]!;
    walked += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    if (walked >= ADJACENT_EXIT_LOOKAHEAD_TILES) {
      return cur;
    }
  }
  return rawWps[rawWps.length - 1]!;
}

function resolveAdjacentDirectionVector(
  edge: AdventureWorldEdge,
  current: AdventureWorldNode,
  neighbor: AdventureWorldNode
): AdjacentDirectionVector {
  const destDx = neighbor.gridX - current.gridX;
  const destDy = neighbor.gridY - current.gridY;
  const destLen = Math.hypot(destDx, destDy);
  const uDestX = destLen > 0 ? destDx / destLen : 0;
  const uDestY = destLen > 0 ? destDy / destLen : 0;

  const exitPt = resolveOrientedEdgeExitPoint(edge, current, neighbor);
  const exitDx = exitPt.x - current.gridX;
  const exitDy = exitPt.y - current.gridY;
  const exitLen = Math.hypot(exitDx, exitDy);
  const uExitX = exitLen > 0 ? exitDx / exitLen : uDestX;
  const uExitY = exitLen > 0 ? exitDy / exitLen : uDestY;

  const blendX = uExitX * ADJACENT_EXIT_VECTOR_WEIGHT + uDestX * ADJACENT_DEST_VECTOR_WEIGHT;
  const blendY = uExitY * ADJACENT_EXIT_VECTOR_WEIGHT + uDestY * ADJACENT_DEST_VECTOR_WEIGHT;
  const blendLen = Math.hypot(blendX, blendY);
  return {
    dirX: blendLen > 0 ? blendX / blendLen : uDestX,
    dirY: blendLen > 0 ? blendY / blendLen : uDestY,
    destDx,
    destDy
  };
}

function compareAdjacentButtonEntries(
  a: { readonly btn: AdventureAdjacentButtonInfo; readonly vec: AdjacentDirectionVector },
  b: { readonly btn: AdventureAdjacentButtonInfo; readonly vec: AdjacentDirectionVector }
): number {
  const dirDiff =
    CARDINAL_DIRECTION_SORT_ORDER[a.btn.direction] - CARDINAL_DIRECTION_SORT_ORDER[b.btn.direction];
  if (dirDiff !== 0) return dirDiff;

  const isVerticalStack = a.btn.direction === 'W' || a.btn.direction === 'E';
  if (isVerticalStack) {
    if (Math.abs(a.vec.dirY - b.vec.dirY) > ADJACENT_SORT_EPSILON) {
      return a.vec.dirY - b.vec.dirY;
    }
    if (a.vec.destDy !== b.vec.destDy) {
      return a.vec.destDy - b.vec.destDy;
    }
  } else {
    if (Math.abs(a.vec.dirX - b.vec.dirX) > ADJACENT_SORT_EPSILON) {
      return a.vec.dirX - b.vec.dirX;
    }
    if (a.vec.destDx !== b.vec.destDx) {
      return a.vec.destDx - b.vec.destDx;
    }
  }

  return a.btn.name.localeCompare(b.btn.name);
}

/**
 * Computes adjacent directional HUD navigation buttons for the player's current node,
 * oriented using both local exit waypoints and destination geometry and sorted strictly
 * by visual screen geometry within every cardinal group (top-to-bottom in W/E, left-to-right in N/S).
 */
export function getAdjacentAdventureButtons(
  graph: AdventureWorldGraph,
  currentNodeId: DisplayText,
  discoveredSet: ReadonlySet<DisplayText>,
  inventory: AdventureInventoryState,
  gateContext?: AdventureGateContext
): AdventureAdjacentButtonInfo[] {
  const current = graph.nodesById.get(currentNodeId);
  const neighbors = graph.adjacency.get(currentNodeId);
  if (!current || !neighbors) return [];

  const effectiveGateCtx = gateContext ?? buildDefaultGateContext(inventory);
  const seenNeighbors = new Set<DisplayText>();
  const entries: Array<{
    readonly btn: AdventureAdjacentButtonInfo;
    readonly vec: AdjacentDirectionVector;
  }> = [];

  for (const entry of neighbors) {
    if (seenNeighbors.has(entry.neighborId)) continue;
    const neighbor = graph.nodesById.get(entry.neighborId);
    const edge = graph.edgesById.get(entry.edgeId);
    if (!neighbor || !edge) continue;

    seenNeighbors.add(entry.neighborId);
    const isLocked = !isEdgeAllowed(edge, effectiveGateCtx, false);
    const vec = resolveAdjacentDirectionVector(edge, current, neighbor);
    entries.push({
      vec,
      btn: {
        id: neighbor.id,
        name: neighbor.name,
        direction: resolveCardinalDirection(vec.dirX, vec.dirY),
        discovered: discoveredSet.has(neighbor.id),
        isSeaRoute: edge.isSeaRoute,
        isLocked,
        requiresHm: edge.requiresHm
      }
    });
  }

  entries.sort(compareAdjacentButtonEntries);
  return entries.map((e) => e.btn);
}

/**
 * Loads per-map player location and discovered node set from safeStorage,
 * safely clamping invalid or stale IDs against the current graph.
 */
export function loadAdventureProgress(graph: AdventureWorldGraph): AdventureMapProgressSnapshot {
  const fallback: AdventureMapProgressSnapshot = {
    currentNodeId: graph.startNodeId,
    discoveredNodeIds: graph.startNodeId ? [graph.startNodeId] : []
  };

  let raw: string | null;
  try {
    raw = safeStorage.getItem(`${PROGRESS_STORAGE_PREFIX}${graph.mapKey}`);
  } catch {
    return fallback;
  }
  if (!raw) return fallback;

  try {
    const parsed = JSON.parse(raw) as Partial<AdventureMapProgressSnapshot>;
    const validCurrent =
      typeof parsed.currentNodeId === 'string' && graph.nodesById.has(parsed.currentNodeId)
        ? parsed.currentNodeId
        : graph.startNodeId;

    const validDiscovered = new Set<DisplayText>();
    if (validCurrent) validDiscovered.add(validCurrent);
    if (Array.isArray(parsed.discoveredNodeIds)) {
      for (const id of parsed.discoveredNodeIds) {
        if (typeof id === 'string' && graph.nodesById.has(id)) {
          validDiscovered.add(id);
        }
      }
    }

    return {
      currentNodeId: validCurrent,
      discoveredNodeIds: [...validDiscovered]
    };
  } catch {
    return fallback;
  }
}

/**
 * Persists per-map player location and discovered node IDs into safeStorage.
 */
export function saveAdventureProgress(
  mapKey: DisplayText,
  snapshot: AdventureMapProgressSnapshot
): void {
  try {
    safeStorage.setItem(`${PROGRESS_STORAGE_PREFIX}${mapKey}`, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors in private browsing mode
  }
}

export interface ResolveNodeLocationBoxesInput {
  readonly node: AdventureWorldNode | null;
  readonly pois: readonly POINode[];
  readonly routes: readonly RouteEdge[];
}

const FALLBACK_BOX_HALF_SPAN_TILES = 3 as const;

function isTileInsideRect(x: number, y: number, rect: ParcelBoxRect): boolean {
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}

/**
 * Resolves the playable parcel boxes (`ParcelBoxRect[]`) owning `node` so zooming out
 * lets the player click anywhere inside Red's current city or route box to recenter.
 */
export function resolveAdventureNodeLocationBoxes(
  input: ResolveNodeLocationBoxesInput
): readonly ParcelBoxRect[] {
  const { node, pois, routes } = input;
  if (!node) return [];

  const poi = pois.find((p) => p.id === node.id);
  if (poi) {
    const rects = getPoiMosaicRects(poi);
    if (rects.length > 0) return rects;
    return [
      {
        x: poi.gridX,
        y: poi.gridY,
        w: Math.max(1, poi.footprint.width),
        h: Math.max(1, poi.footprint.height)
      }
    ];
  }

  if (node.role === 'route_stop') {
    const baseEdgeId = node.id.startsWith('route_') ? node.id.slice('route_'.length) : node.id;
    const exactRoute = routes.find((r) => r.id === baseEdgeId && (r.parcelBoxes?.length ?? 0) > 0);
    if (exactRoute?.parcelBoxes) {
      return exactRoute.parcelBoxes;
    }

    const containingRouteBoxes: ParcelBoxRect[] = [];
    for (const r of routes) {
      if (!r.parcelBoxes || r.parcelBoxes.length === 0) continue;
      if (r.parcelBoxes.some((box) => isTileInsideRect(node.gridX, node.gridY, box))) {
        containingRouteBoxes.push(...r.parcelBoxes);
      }
    }
    if (containingRouteBoxes.length > 0) {
      return containingRouteBoxes;
    }
  }

  return [
    {
      x: Math.max(0, node.gridX - FALLBACK_BOX_HALF_SPAN_TILES),
      y: Math.max(0, node.gridY - FALLBACK_BOX_HALF_SPAN_TILES),
      w: FALLBACK_BOX_HALF_SPAN_TILES * 2 + 1,
      h: FALLBACK_BOX_HALF_SPAN_TILES * 2 + 1
    }
  ];
}
