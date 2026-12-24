/**
 * test_aventura/logic/adventure/wildHuntReachability.ts
 *
 * PER-BOX RED REACHABILITY ENGINE FOR TALL GRASS & NAVIGABLE WATER HUNTING
 *
 * Runs bounded O(box area) BFS flood-fills over the unified WorldNavigationGrid SSoT
 * from a node's anchor within its parcel box(es) so every generated map (canonical Kanto,
 * Johto, or any procedural seed/size) accurately knows whether:
 *   1. Tall grass is actually reachable by Red (including resting islets in sea route boxes
 *      via surf-to-shore transitions, while rejecting grass sealed behind walls/trees/cliffs/water).
 *   2. Navigable open water is actually reachable by Red (rejecting fenced/cliff-sealed ponds).
 */

import type { ParcelBoxRect, RouteWaypoint } from '../../types/map/poiTypes.ts';
import type { WorldNavigationGrid } from './worldNavigationGrid.ts';

const MAX_TALL_GRASS_PATCH_TILES = 64 as const;
const MIN_TALL_GRASS_PATCH_TILES = 2 as const;
const MAX_WATER_HUNT_PATCH_TILES = 64 as const;
const MIN_WATER_HUNT_PATCH_TILES = 4 as const;
const MAX_BOX_REACHABILITY_VISITED = 12000 as const;
const ROUTE_FALLBACK_BOX_PAD_TILES = 14 as const;
const POI_COASTAL_WATER_MARGIN_TILES = 8 as const;
const BOX_BORDER_SHORE_PAD_TILES = 2 as const;
const WAYPOINT_CORRIDOR_PAD_TILES = 6 as const;

const CARDINAL_OFFSETS: readonly (readonly [number, number])[] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0]
];

interface SearchBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface BoxHuntReachabilityInput {
  readonly anchor: RouteWaypoint;
  readonly boxes: readonly ParcelBoxRect[];
  readonly routeWaypoints?: readonly RouteWaypoint[];
  readonly navGrid: WorldNavigationGrid;
  readonly tallGrassGrid?: readonly (readonly boolean[])[];
  readonly tallGrassTileIds?: ReadonlySet<number>;
  readonly settlementInteriorKeys?: ReadonlySet<number>;
  readonly blockedTileKeys?: ReadonlySet<number>;
  readonly allowSurfForGrass: boolean;
  readonly allowCoastalWaterMargin?: boolean;
}

export interface BoxHuntReachabilityResult {
  readonly tallGrassTiles: readonly RouteWaypoint[];
  readonly waterHuntTiles: readonly RouteWaypoint[];
  readonly touchedBlockedGrassKeys?: ReadonlySet<number>;
  readonly touchedBlockedWaterKeys?: ReadonlySet<number>;
}

export function tileKey(x: number, y: number, widthTiles: number): number {
  return y * widthTiles + x;
}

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

function isTallGrassAt(
  x: number,
  y: number,
  widthTiles: number,
  tallGrassGrid: readonly (readonly boolean[])[] | undefined,
  tallGrassTileIds: ReadonlySet<number> | undefined
): boolean {
  if (tallGrassGrid) return Boolean(tallGrassGrid[y]?.[x]);
  if (tallGrassTileIds) return tallGrassTileIds.has(tileKey(x, y, widthTiles));
  return false;
}

function isCleanHuntGroundTile(
  x: number,
  y: number,
  tallGrassGrid: readonly (readonly boolean[])[] | undefined,
  tallGrassTileIds: ReadonlySet<number> | undefined,
  navGrid: WorldNavigationGrid,
  blockedTileKeys: ReadonlySet<number> | undefined
): boolean {
  if (blockedTileKeys?.has(tileKey(x, y, navGrid.width))) return false;
  return (
    isTallGrassAt(x, y, navGrid.width, tallGrassGrid, tallGrassTileIds) &&
    !navGrid.isSolidBlocked(x, y) &&
    !navGrid.hasNpc(x, y)
  );
}

function isCleanWaterHuntCell(
  x: number,
  y: number,
  navGrid: WorldNavigationGrid,
  blockedTileKeys: ReadonlySet<number> | undefined
): boolean {
  if (blockedTileKeys?.has(tileKey(x, y, navGrid.width))) return false;
  return navGrid.isOpenWater(x, y) && !navGrid.isSolidBlocked(x, y) && !navGrid.hasNpc(x, y);
}

function isInsideAnyBox(
  x: number,
  y: number,
  boxes: readonly ParcelBoxRect[],
  padTiles: number
): boolean {
  for (const box of boxes) {
    if (
      x >= box.x - padTiles &&
      x < box.x + box.w + padTiles &&
      y >= box.y - padTiles &&
      y < box.y + box.h + padTiles
    ) {
      return true;
    }
  }
  return false;
}

function resolveSearchBounds(
  anchor: RouteWaypoint,
  boxes: readonly ParcelBoxRect[],
  routeWaypoints: readonly RouteWaypoint[] | undefined,
  settlementInteriorKeys: ReadonlySet<number> | undefined,
  widthTiles: number,
  heightTiles: number,
  padTiles: number
): SearchBounds {
  let minX = anchor.x;
  let maxX = anchor.x;
  let minY = anchor.y;
  let maxY = anchor.y;

  for (const box of boxes) {
    if (box.x < minX) minX = box.x;
    if (box.x + box.w - 1 > maxX) maxX = box.x + box.w - 1;
    if (box.y < minY) minY = box.y;
    if (box.y + box.h - 1 > maxY) maxY = box.y + box.h - 1;
  }

  if (routeWaypoints) {
    for (const wp of routeWaypoints) {
      if (settlementInteriorKeys?.has(tileKey(wp.x, wp.y, widthTiles))) continue;
      if (wp.x < minX) minX = wp.x;
      if (wp.x > maxX) maxX = wp.x;
      if (wp.y < minY) minY = wp.y;
      if (wp.y > maxY) maxY = wp.y;
    }
  }

  const effectivePad =
    boxes.length > 0
      ? Math.max(padTiles, routeWaypoints ? WAYPOINT_CORRIDOR_PAD_TILES : 0)
      : ROUTE_FALLBACK_BOX_PAD_TILES;
  return {
    minX: Math.max(0, minX - effectivePad),
    maxX: Math.min(widthTiles - 1, maxX + effectivePad),
    minY: Math.max(0, minY - effectivePad),
    maxY: Math.min(heightTiles - 1, maxY + effectivePad)
  };
}

function floodFillPatchInBounds(
  seed: RouteWaypoint,
  bounds: SearchBounds,
  maxTiles: number,
  widthTiles: number,
  isEligible: (x: number, y: number) => boolean,
  checkedKeys: Set<number>
): RouteWaypoint[] {
  const startKey = tileKey(seed.x, seed.y, widthTiles);
  if (checkedKeys.has(startKey) || !isEligible(seed.x, seed.y)) return [];

  const queue: number[] = [startKey];
  checkedKeys.add(startKey);
  const patch: RouteWaypoint[] = [];
  let head = 0;

  while (head < queue.length && patch.length < maxTiles) {
    const curKey = queue[head++]!;
    const cx = curKey % widthTiles;
    const cy = Math.floor(curKey / widthTiles);
    patch.push({ x: cx, y: cy });

    for (const [dx, dy] of CARDINAL_OFFSETS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < bounds.minX || nx > bounds.maxX || ny < bounds.minY || ny > bounds.maxY) continue;
      const nKey = tileKey(nx, ny, widthTiles);
      if (checkedKeys.has(nKey) || !isEligible(nx, ny)) continue;
      checkedKeys.add(nKey);
      queue.push(nKey);
    }
  }

  return patch;
}

interface BoundedBfsPatchSearchParams {
  readonly anchor: RouteWaypoint;
  readonly bounds: SearchBounds;
  readonly navGrid: WorldNavigationGrid;
  readonly canTraverseTile: (cx: number, cy: number, nx: number, ny: number) => boolean;
  readonly isTargetTile: (x: number, y: number) => boolean;
  readonly minPatchTiles: number;
  readonly maxPatchTiles: number;
  readonly blockedTileKeys?: ReadonlySet<number>;
  readonly touchedBlockedOut?: Set<number>;
}

function computeMinDistanceToAnchor(
  patch: readonly RouteWaypoint[],
  anchor: RouteWaypoint
): number {
  let minDist = Infinity;
  for (const tile of patch) {
    const d = Math.hypot(tile.x - anchor.x, tile.y - anchor.y);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function runBoundedBfsPatchSearch(params: BoundedBfsPatchSearchParams): RouteWaypoint[] {
  const {
    anchor,
    bounds,
    navGrid,
    canTraverseTile,
    isTargetTile,
    minPatchTiles,
    maxPatchTiles,
    blockedTileKeys,
    touchedBlockedOut
  } = params;
  const spanW = bounds.maxX - bounds.minX + 1;
  const spanH = bounds.maxY - bounds.minY + 1;
  const totalCells = spanW * spanH;
  if (totalCells <= 0) return [];

  const visited = new Uint8Array(totalCells);
  const queue = new Int32Array(Math.min(totalCells, MAX_BOX_REACHABILITY_VISITED) + 1);
  const checkedPatchKeys = new Set<number>();

  const startLocalX = anchor.x - bounds.minX;
  const startLocalY = anchor.y - bounds.minY;
  if (startLocalX < 0 || startLocalY < 0 || startLocalX >= spanW || startLocalY >= spanH) {
    return [];
  }

  const startLocalIdx = startLocalY * spanW + startLocalX;
  visited[startLocalIdx] = 1;
  let head = 0;
  let tail = 0;
  queue[tail++] = startLocalIdx;
  let visitedCount = 1;
  let bestPatch: RouteWaypoint[] = [];
  let bestDist = Infinity;

  while (head < tail) {
    const curLocal = queue[head++]!;
    const cx = bounds.minX + (curLocal % spanW);
    const cy = bounds.minY + Math.floor(curLocal / spanW);

    if (isTargetTile(cx, cy)) {
      const patch = floodFillPatchInBounds(
        { x: cx, y: cy },
        bounds,
        maxPatchTiles,
        navGrid.width,
        isTargetTile,
        checkedPatchKeys
      );
      if (patch.length >= minPatchTiles) {
        const dist = computeMinDistanceToAnchor(patch, anchor);
        if (dist < bestDist) {
          bestDist = dist;
          bestPatch = patch;
        }
      }
    }

    for (const [dx, dy] of CARDINAL_OFFSETS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < bounds.minX || nx > bounds.maxX || ny < bounds.minY || ny > bounds.maxY) continue;
      const nLocal = (ny - bounds.minY) * spanW + (nx - bounds.minX);
      if (visited[nLocal] !== 0) continue;
      if (!canTraverseTile(cx, cy, nx, ny)) continue;
      const nKey = tileKey(nx, ny, navGrid.width);
      if (blockedTileKeys?.has(nKey)) {
        touchedBlockedOut?.add(nKey);
        continue;
      }
      if (visitedCount >= MAX_BOX_REACHABILITY_VISITED) continue;
      visited[nLocal] = 1;
      visitedCount++;
      queue[tail++] = nLocal;
    }
  }

  return bestPatch;
}

function buildRouteWaypointMask(
  routeWaypoints: readonly RouteWaypoint[] | undefined,
  settlementInteriorKeys: ReadonlySet<number> | undefined,
  widthTiles: number
): ReadonlySet<number> | null {
  if (!routeWaypoints || routeWaypoints.length === 0) return null;
  const keys = new Set<number>();
  for (const wp of routeWaypoints) {
    const k = tileKey(wp.x, wp.y, widthTiles);
    if (settlementInteriorKeys?.has(k)) continue;
    keys.add(k);
  }
  return keys;
}

function isNearRouteWaypoint(
  x: number,
  y: number,
  waypointKeys: ReadonlySet<number> | null,
  widthTiles: number
): boolean {
  if (!waypointKeys) return false;
  for (let dy = -WAYPOINT_CORRIDOR_PAD_TILES; dy <= WAYPOINT_CORRIDOR_PAD_TILES; dy++) {
    for (let dx = -WAYPOINT_CORRIDOR_PAD_TILES; dx <= WAYPOINT_CORRIDOR_PAD_TILES; dx++) {
      if (waypointKeys.has(tileKey(x + dx, y + dy, widthTiles))) return true;
    }
  }
  return false;
}

function findReachableTallGrassInBox(
  input: BoxHuntReachabilityInput,
  waypointKeys: ReadonlySet<number> | null,
  touchedBlockedOut?: Set<number>
): RouteWaypoint[] {
  const {
    anchor,
    boxes,
    routeWaypoints,
    navGrid,
    tallGrassGrid,
    tallGrassTileIds,
    settlementInteriorKeys,
    blockedTileKeys
  } = input;
  if (!tallGrassGrid && !tallGrassTileIds) return [];

  const isPoi = Boolean(input.allowCoastalWaterMargin);
  if (isPoi && boxes.length === 0) return [];

  const pad = isPoi ? 0 : BOX_BORDER_SHORE_PAD_TILES;
  const bounds = resolveSearchBounds(
    anchor,
    boxes,
    routeWaypoints,
    settlementInteriorKeys,
    navGrid.width,
    navGrid.height,
    pad
  );

  const isInsideScope = (x: number, y: number): boolean => {
    if (settlementInteriorKeys?.has(tileKey(x, y, navGrid.width))) return false;
    if (boxes.length === 0) return true;
    return (
      isInsideAnyBox(x, y, boxes, pad) ||
      (!isPoi && isNearRouteWaypoint(x, y, waypointKeys, navGrid.width))
    );
  };

  return runBoundedBfsPatchSearch({
    anchor,
    bounds,
    navGrid,
    minPatchTiles: MIN_TALL_GRASS_PATCH_TILES,
    maxPatchTiles: MAX_TALL_GRASS_PATCH_TILES,
    blockedTileKeys,
    touchedBlockedOut,
    canTraverseTile: (cx, cy, nx, ny) => {
      if (!isInsideScope(nx, ny)) return false;
      if (navGrid.isSolidBlocked(nx, ny) || navGrid.hasNpc(nx, ny)) return false;
      if (!isBidirectionalLedgeSafe(navGrid, cx, cy, nx, ny)) return false;
      if (!input.allowSurfForGrass && navGrid.isOpenWater(nx, ny)) return false;
      return true;
    },
    isTargetTile: (x, y) =>
      isInsideScope(x, y) &&
      isCleanHuntGroundTile(x, y, tallGrassGrid, tallGrassTileIds, navGrid, blockedTileKeys)
  });
}

function findReachableWaterInBox(
  input: BoxHuntReachabilityInput,
  waypointKeys: ReadonlySet<number> | null,
  touchedBlockedOut?: Set<number>
): RouteWaypoint[] {
  const { anchor, boxes, routeWaypoints, navGrid, settlementInteriorKeys, blockedTileKeys } = input;
  const isPoi = Boolean(input.allowCoastalWaterMargin);
  const pad = isPoi ? POI_COASTAL_WATER_MARGIN_TILES : BOX_BORDER_SHORE_PAD_TILES;
  const bounds = resolveSearchBounds(
    anchor,
    boxes,
    routeWaypoints,
    settlementInteriorKeys,
    navGrid.width,
    navGrid.height,
    pad
  );

  const isInsideScope = (x: number, y: number): boolean => {
    if (!isPoi && settlementInteriorKeys?.has(tileKey(x, y, navGrid.width))) return false;
    if (boxes.length === 0) return true;
    return (
      isInsideAnyBox(x, y, boxes, pad) ||
      (!isPoi && isNearRouteWaypoint(x, y, waypointKeys, navGrid.width))
    );
  };

  return runBoundedBfsPatchSearch({
    anchor,
    bounds,
    navGrid,
    minPatchTiles: MIN_WATER_HUNT_PATCH_TILES,
    maxPatchTiles: MAX_WATER_HUNT_PATCH_TILES,
    blockedTileKeys,
    touchedBlockedOut,
    canTraverseTile: (cx, cy, nx, ny) => {
      if (!isInsideScope(nx, ny)) return false;
      if (navGrid.isSolidBlocked(nx, ny) || navGrid.hasNpc(nx, ny)) return false;
      if (!isBidirectionalLedgeSafe(navGrid, cx, cy, nx, ny)) return false;
      return true;
    },
    isTargetTile: (x, y) =>
      isInsideScope(x, y) && isCleanWaterHuntCell(x, y, navGrid, blockedTileKeys)
  });
}

/**
 * Computes Red-reachable tall grass and navigable water patches strictly within a node's box(es).
 */
export function detectReachableWildHuntPatches(
  input: BoxHuntReachabilityInput
): BoxHuntReachabilityResult {
  const waypointKeys = buildRouteWaypointMask(
    input.routeWaypoints,
    input.settlementInteriorKeys,
    input.navGrid.width
  );
  const trackBlocked = Boolean(input.blockedTileKeys && input.blockedTileKeys.size > 0);
  const touchedBlockedGrassKeys = trackBlocked ? new Set<number>() : undefined;
  const touchedBlockedWaterKeys = trackBlocked ? new Set<number>() : undefined;

  return {
    tallGrassTiles: findReachableTallGrassInBox(input, waypointKeys, touchedBlockedGrassKeys),
    waterHuntTiles: findReachableWaterInBox(input, waypointKeys, touchedBlockedWaterKeys),
    ...(touchedBlockedGrassKeys ? { touchedBlockedGrassKeys } : {}),
    ...(touchedBlockedWaterKeys ? { touchedBlockedWaterKeys } : {})
  };
}
