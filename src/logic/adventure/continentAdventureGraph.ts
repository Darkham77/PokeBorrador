/**
 * src/logic/adventure/continentAdventureGraph.ts
 *
 * PURE DOMAIN ENGINE FOR WORLD ADVENTURE NAVIGATION
 *
 * Responsibilities:
 *   1. Compute K-shortest ground/water routes + Fly alternatives with HM progression gates.
 *   2. Compile bidirectional route waypoints into orthogonal GSAP travel legs (walk/bike/surf/fly/cave_warp).
 *   3. Compile continuous tall-grass & water hunt entry, next-step patrol, and return-to-road plans.
 *   4. Extract clickable urban building hotspots and persist per-map progress in safeStorage.
 */

import type { DisplayText } from '@francogp/auditor';

import {
  BUILDING_HOTSPOT_META,
  stripLandmarkRouteParenSuffix
} from '@/logic/adventure/adventureGraphConsolidation';
import {
  buildAdjacentFallbackWaterTile,
  CARDINAL_OFFSETS,
  countDirectionalAxisMatch,
  findDirectedOrBidirectionalConnectorPath,
  forEachOrthogonalStep,
  getPoiMosaicBoxes,
  isBidirectionalLedgeSafe,
  isLedgeTile,
  isSafeCenterlineStreetCell,
  isTileBlockedByNavigation,
  resolveWaterHuntWithOverride,
  ROAD_CENTER_JUNCTION_HALF_SPAN,
  tryFindBuildingSafeConnectorPath
} from '@/logic/adventure/adventurePathfindingCore';
import { isCaveOrMountainNode } from '@/logic/adventure/poiLabelScale';
import { buildDefaultGateContext, evaluateRouteGate } from '@/logic/adventure/routeGateEvaluator';
import {
  buildActiveObstacleBlockedTileKeys,
  buildActiveObstacleByTileKey,
  type DynamicGateObstacle
} from '@/logic/adventure/routeGateObstacleResolver';
import { detectReachableWildHuntPatches, tileKey } from '@/logic/adventure/wildHuntReachability';
import { type WorldNavigationGrid } from '@/logic/adventure/worldNavigationGrid';
import { CANVAS_TILE_SIZE } from '@/logic/constants/worldMap';
import { safeStorage } from '@/logic/utils/storage';
import type { AdventureCardinalDirection } from '@/types/world/adventure';
import {
  ADVENTURE_LEG_KINDS,
  type AdventureAdjacentButtonInfo,
  type AdventureCompiledTravelPlan,
  type AdventureInventoryState,
  type AdventureLegKind,
  type AdventureMapProgressSnapshot,
  type AdventurePlannedRoute,
  type AdventureRouteSearchResult,
  type AdventureTravelLeg,
  type AdventureWorldEdge,
  type AdventureWorldGraph,
  type AdventureWorldNode,
  type ContinentAdventureBuildingHotspot,
  type ContinentAdventureHmId,
  type ContinentAdventureHuntSurface
} from '@/types/world/continentAdventureTypes';
import type {
  ParcelBoxRect,
  POINode,
  RouteEdge,
  RouteWaypoint,
  SpriteFacingDirection,
  TravelTerrainMode
} from '@/types/world/poiTypes';
import type { AdventureGateContext } from '@/types/world/routeGateTypes';
import type { CanonicalPresetId } from '@/types/world/worldRuntimeTypes';

const HALF_TILE_PX = CANVAS_TILE_SIZE / 2;

export const TRAVEL_LEG_SPEED_PX_PER_SEC: Readonly<Record<AdventureLegKind, number>> = {
  walk: 340,
  bike: 620,
  surf: 360,
  fly: 1600,
  cave_warp: 1200,
  gate_pass: 520
};

const travelSpeedOverrides: Partial<Record<AdventureLegKind, number>> = {};

export function setTravelSpeedOverrides(
  overrides: Partial<Record<AdventureLegKind, number>>
): void {
  for (const kind of ADVENTURE_LEG_KINDS) {
    delete travelSpeedOverrides[kind];
  }
  Object.assign(travelSpeedOverrides, overrides);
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
const MAX_CENTER_SHIFT_TILES = 1.5;
const PIXEL_EPSILON = 0.01;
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

export interface ExteriorWaterHuntSanitizeInput {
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

export function sanitizeExteriorWaterHuntState(input: ExteriorWaterHuntSanitizeInput): {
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

export function resolveCenteredRoadPointPixel(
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
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return fallback;
    }
    const rawCurrentId = 'currentNodeId' in parsed ? parsed.currentNodeId : undefined;
    const validCurrent =
      typeof rawCurrentId === 'string' && graph.nodesById.has(rawCurrentId)
        ? rawCurrentId
        : graph.startNodeId;

    const validDiscovered = new Set<DisplayText>();
    if (validCurrent) validDiscovered.add(validCurrent);
    const rawDiscovered = 'discoveredNodeIds' in parsed ? parsed.discoveredNodeIds : undefined;
    if (Array.isArray(rawDiscovered)) {
      for (const id of rawDiscovered) {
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
    const rects = getPoiMosaicBoxes(poi);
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

export interface EvaluateRouteNodeEntryParams {
  readonly nodeIds: readonly string[];
  readonly isFly: boolean;
  readonly getNodeEntryBlockReason?: (nodeId: string) => string | null;
}

/**
 * Evaluates whether a planned route may start moving, returning a block reason or null.
 * Flying directly onto an uncompleted gauntlet entry node is blocked, while
 * walking allows reaching the destination POI so its arrival hook triggers upon arrival.
 */
export function evaluateRouteNodeEntry(params: EvaluateRouteNodeEntryParams): string | null {
  const { nodeIds, isFly, getNodeEntryBlockReason } = params;
  if (!getNodeEntryBlockReason) return null;

  const endExclusive = isFly ? nodeIds.length : Math.max(1, nodeIds.length - 1);
  for (let idx = 1; idx < endExclusive; idx += 1) {
    const nodeId = nodeIds[idx];
    if (!nodeId) continue;
    const reason = getNodeEntryBlockReason(nodeId);
    if (reason) return reason;
  }
  return null;
}
