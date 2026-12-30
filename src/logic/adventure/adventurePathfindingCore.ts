import { tileKey } from '@/logic/adventure/wildHuntReachability';
import {
  NAV_FLAG_LEDGE_LATERAL,
  NAV_FLAG_LEDGE_SOUTH,
  type WorldNavigationGrid
} from '@/logic/adventure/worldNavigationGrid';
import type { FishingOverrideMode } from '@/types/world/continentAdventureTypes';
import type { POINode, ParcelBoxRect, RouteWaypoint } from '@/types/world/poiTypes';

export const CARDINAL_OFFSETS: readonly (readonly [number, number])[] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0]
];

export const ROAD_CENTER_JUNCTION_HALF_SPAN = 2;
const MAX_CORRIDOR_ROAD_VISITED = 24000;
const ROAD_CORRIDOR_MARGIN_TILES = 24;
const BRIDGE_TILE_TRAVERSAL_COST = 0.5;
const ROAD_TILE_TRAVERSAL_COST = 1;
const ROAD_SHOULDER_PENALTY_COST = 2.4;
const ROAD_MEDIAL_ASYMMETRY_PENALTY = 0.25;
const MAX_ROAD_CLEARANCE_SCAN = 3;
const ROAD_TURN_PENALTY_COST = 1.5;
export const OFF_STREET_BEACH_TRAVERSAL_COST = 4.5;
const OFF_STREET_WATER_TRAVERSAL_COST = 7;
const SEA_CHANNEL_WATER_TRAVERSAL_COST = 2;
export const NPC_AVOIDANCE_PENALTY_COST = 18;
export const ANCHOR_UNBLOCKED_SCAN_RADIUS = 10;
const WIDE_FALLBACK_CORRIDOR_MARGIN_TILES = 96;
const MAX_WIDE_FALLBACK_VISITED = 48000;
const WIDE_FALLBACK_HEURISTIC_WEIGHT = 2.5;
const BFS_UNVISITED_PARENT = -2;
const PATH_STATE_DIR_SLOTS = 5;
const START_DIRECTION_SLOT = 4;

export interface CorridorTileBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export type LedgeTraversalMode = 'bidirectional' | 'forward_only';

export interface ObstacleFallbackOptions {
  readonly allowWater: boolean;
  readonly ledgeMode: LedgeTraversalMode;
  readonly blockNpcs: boolean;
  readonly allowHmGate?: boolean;
  readonly blockedTileKeys?: ReadonlySet<number>;
}

export interface NavGridDimensionsContext {
  readonly navGrid: WorldNavigationGrid;
  readonly widthTiles: number;
  readonly heightTiles: number;
}

export function getPoiMosaicBoxes(
  poi: Pick<POINode, 'parcelBox' | 'parcelBoxes'>
): readonly ParcelBoxRect[] {
  if (poi.parcelBoxes && poi.parcelBoxes.length > 0) return poi.parcelBoxes;
  if (poi.parcelBox) return [poi.parcelBox];
  return [];
}

export function buildAdjacentFallbackWaterTile(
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

export function forEachOrthogonalStep(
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

export function isLedgeTile(navGrid: WorldNavigationGrid, x: number, y: number): boolean {
  if (!navGrid.isInBounds(x, y)) return false;
  return (
    (navGrid.flags[y * navGrid.width + x]! & (NAV_FLAG_LEDGE_SOUTH | NAV_FLAG_LEDGE_LATERAL)) !== 0
  );
}

export function isBidirectionalLedgeSafe(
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

export function isStepAllowedByLedgeMode(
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

export function isWaypointsReverseLedgeSafe(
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

function findBestCellInRing(
  pt: RouteWaypoint,
  radius: number,
  isCleanCell: (x: number, y: number) => boolean,
  navGrid: WorldNavigationGrid
): {
  readonly street: RouteWaypoint | null;
  readonly open: RouteWaypoint | null;
  readonly openDist: number;
} {
  let bestStreet: RouteWaypoint | null = null;
  let bestStreetDist = Infinity;
  let ringOpen: RouteWaypoint | null = null;
  let ringOpenDist = Infinity;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
      const nx = pt.x + dx;
      const ny = pt.y + dy;
      if (!isCleanCell(nx, ny)) continue;
      const d = Math.hypot(dx, dy);
      if (navGrid.isStreet(nx, ny) && d < bestStreetDist) {
        bestStreetDist = d;
        bestStreet = { x: nx, y: ny };
      } else if (d < ringOpenDist) {
        ringOpenDist = d;
        ringOpen = { x: nx, y: ny };
      }
    }
  }
  return { street: bestStreet, open: ringOpen, openDist: ringOpenDist };
}

export function snapPointToNavigableCell(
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

  const scanRadius = allowWater
    ? Math.max(ANCHOR_UNBLOCKED_SCAN_RADIUS, 16)
    : ANCHOR_UNBLOCKED_SCAN_RADIUS;
  for (const allowNpcFallback of [false, true]) {
    let bestOpen: RouteWaypoint | null = null;
    let bestOpenDist = Infinity;
    for (let r = 1; r <= scanRadius; r++) {
      const hit = findBestCellInRing(pt, r, (x, y) => isCleanCell(x, y, allowNpcFallback), navGrid);
      if (hit.street) return hit.street;
      if (hit.open && hit.openDist < bestOpenDist) {
        bestOpenDist = hit.openDist;
        bestOpen = hit.open;
      }
    }
    if (bestOpen) return bestOpen;
  }
  return pt;
}

export function computeEdgeCorridorBounds(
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

export function isSafeCenterlineStreetCell(
  navGrid: WorldNavigationGrid,
  x: number,
  y: number
): boolean {
  return (
    (navGrid.isStreet(x, y) || navGrid.isBridge(x, y) || navGrid.isGatePortal(x, y)) &&
    !navGrid.isSolidBlocked(x, y) &&
    !navGrid.hasNpc(x, y) &&
    !isLedgeTile(navGrid, x, y)
  );
}

export function countDirectionalAxisMatch(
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

export function computeRoadStepCost(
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

export function runDirectionalCorridorDijkstra(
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

export function findPaintedRoadBridgePath(
  start: RouteWaypoint,
  end: RouteWaypoint,
  bounds: CorridorTileBounds,
  ctx: Pick<NavGridDimensionsContext, 'widthTiles' | 'navGrid'>,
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

export function appendUniqueWaypoints(
  target: RouteWaypoint[],
  points: readonly RouteWaypoint[]
): void {
  for (const pt of points) {
    const last = target[target.length - 1];
    if (!last || last.x !== pt.x || last.y !== pt.y) {
      target.push(pt);
    }
  }
}

export function pruneBacktrackLoops(points: readonly RouteWaypoint[]): readonly RouteWaypoint[] {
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

export function densifyOrthogonalChain(points: readonly RouteWaypoint[]): readonly RouteWaypoint[] {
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

export function stitchTwoPaths(
  first: readonly RouteWaypoint[],
  second: readonly RouteWaypoint[]
): readonly RouteWaypoint[] {
  const combined: RouteWaypoint[] = [];
  appendUniqueWaypoints(combined, first);
  appendUniqueWaypoints(combined, second);
  return pruneBacktrackLoops(combined);
}

export function isTileBlockedByNavigation(
  navGrid: WorldNavigationGrid,
  x: number,
  y: number,
  allowHmGate: boolean
): boolean {
  return allowHmGate ? navGrid.isSolidExceptHmGate(x, y) : navGrid.isSolidBlocked(x, y);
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

export function tryFindBuildingSafeConnectorPath(
  start: RouteWaypoint,
  end: RouteWaypoint,
  ctx: NavGridDimensionsContext,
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

export function findDirectedOrBidirectionalConnectorPath(
  start: RouteWaypoint,
  end: RouteWaypoint,
  ctx: NavGridDimensionsContext,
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

export function findBuildingSafeConnectorPath(
  start: RouteWaypoint,
  end: RouteWaypoint,
  ctx: NavGridDimensionsContext,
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

export function resolveWaterHuntWithOverride(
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
