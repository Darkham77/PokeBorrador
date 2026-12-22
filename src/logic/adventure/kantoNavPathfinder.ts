import type { BakedKantoWaypoint } from '@/types/world/adventure';

export const KANTO_TILE_CODE = {
  SOLID: 0,
  WALKABLE: 1,
  ROAD: 2,
  TALL_GRASS: 3,
  WATER: 4,
  BRIDGE: 5,
  LEDGE_SOUTH: 6,
  LEDGE_EAST: 7,
  LEDGE_WEST: 8,
  GATE_PORTAL: 9,
  DEEP_WATER: 10
} as const;

export interface DecodedKantoNavGrid {
  readonly width: number;
  readonly height: number;
  readonly cells: Uint8Array;
}

export function decodeNavGridBase64(
  base64: string,
  width: number,
  height: number
): DecodedKantoNavGrid {
  const binary = atob(base64);
  const cells = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    cells[i] = binary.charCodeAt(i);
  }
  return { width, height, cells };
}

export function isWaterTileCode(code: number): boolean {
  return code === KANTO_TILE_CODE.WATER || code === KANTO_TILE_CODE.DEEP_WATER;
}

function getTileCost(code: number, allowSurf: boolean): number {
  if (code === KANTO_TILE_CODE.SOLID) return Infinity;
  if (isWaterTileCode(code)) return allowSurf ? 1.2 : Infinity;
  if (code === KANTO_TILE_CODE.ROAD || code === KANTO_TILE_CODE.BRIDGE) return 0.85;
  if (code === KANTO_TILE_CODE.GATE_PORTAL) return 1.0;
  if (code === KANTO_TILE_CODE.WALKABLE) return 1.0;
  if (code === KANTO_TILE_CODE.TALL_GRASS) return 1.35;
  if (
    code === KANTO_TILE_CODE.LEDGE_SOUTH ||
    code === KANTO_TILE_CODE.LEDGE_EAST ||
    code === KANTO_TILE_CODE.LEDGE_WEST
  ) {
    return 1.2;
  }
  return Infinity;
}

function findNearestPassableTile(
  grid: DecodedKantoNavGrid,
  tx: number,
  ty: number,
  allowSurf: boolean
): BakedKantoWaypoint {
  const cx = Math.max(0, Math.min(grid.width - 1, Math.round(tx)));
  const cy = Math.max(0, Math.min(grid.height - 1, Math.round(ty)));
  const startCode = grid.cells[cy * grid.width + cx] ?? 0;
  if (Number.isFinite(getTileCost(startCode, allowSurf))) {
    return { x: cx, y: cy };
  }

  const maxRadius = 10;
  for (let r = 1; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= grid.width || ny >= grid.height) continue;
        const code = grid.cells[ny * grid.width + nx] ?? 0;
        if (Number.isFinite(getTileCost(code, allowSurf))) {
          return { x: nx, y: ny };
        }
      }
    }
  }
  return { x: cx, y: cy };
}

function simplifyCollinearPath(path: readonly BakedKantoWaypoint[]): readonly BakedKantoWaypoint[] {
  if (path.length <= 2) return path;
  const out: BakedKantoWaypoint[] = [path[0]!];
  for (let i = 1; i < path.length - 1; i++) {
    const prev = out.at(-1)!;
    const curr = path[i]!;
    const next = path[i + 1]!;
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    if (dx1 * dy2 !== dy1 * dx2) {
      out.push(curr);
    }
  }
  out.push(path.at(-1)!);
  return out;
}

const NEIGHBOR_DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0]
];

/**
 * Bounded obstacle-avoiding A* pathfinder on the official 410x400 Kanto semantic grid.
 * Prefers roads/bridges, avoids solids/trees, and restricts water tiles to Surf mode.
 */
export function findKantoGridPath(
  grid: DecodedKantoNavGrid,
  startRaw: BakedKantoWaypoint,
  goalRaw: BakedKantoWaypoint,
  allowSurf: boolean,
  maxExpanded = 18_000
): BakedKantoWaypoint[] | null {
  const start = findNearestPassableTile(grid, startRaw.x, startRaw.y, allowSurf);
  const goal = findNearestPassableTile(grid, goalRaw.x, goalRaw.y, allowSurf);
  if (start.x === goal.x && start.y === goal.y) return [start];

  const total = grid.width * grid.height;
  const gScore = new Float32Array(total);
  gScore.fill(Infinity);
  const parent = new Int32Array(total);
  parent.fill(-1);
  const closed = new Uint8Array(total);

  const w = grid.width;
  const startIdx = start.y * w + start.x;
  const goalIdx = goal.y * w + goal.x;
  gScore[startIdx] = 0;

  // Compact binary min-heap for O(log n) pops
  const heapIdx: number[] = [startIdx];
  const heapF: number[] = [Math.abs(goal.x - start.x) + Math.abs(goal.y - start.y)];

  const heapPush = (idx: number, f: number): void => {
    let i = heapIdx.length;
    heapIdx.push(idx);
    heapF.push(f);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((heapF[p] ?? Infinity) <= (heapF[i] ?? Infinity)) break;
      const ti = heapIdx[p]!;
      heapIdx[p] = heapIdx[i]!;
      heapIdx[i] = ti;
      const tf = heapF[p]!;
      heapF[p] = heapF[i]!;
      heapF[i] = tf;
      i = p;
    }
  };

  const heapPop = (): number => {
    const top = heapIdx[0]!;
    const lastIdx = heapIdx.pop()!;
    const lastF = heapF.pop()!;
    if (heapIdx.length > 0) {
      heapIdx[0] = lastIdx;
      heapF[0] = lastF;
      let i = 0;
      const n = heapIdx.length;
      while (true) {
        let s = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && (heapF[l] ?? Infinity) < (heapF[s] ?? Infinity)) s = l;
        if (r < n && (heapF[r] ?? Infinity) < (heapF[s] ?? Infinity)) s = r;
        if (s === i) break;
        const ti = heapIdx[s]!;
        heapIdx[s] = heapIdx[i]!;
        heapIdx[i] = ti;
        const tf = heapF[s]!;
        heapF[s] = heapF[i]!;
        heapF[i] = tf;
        i = s;
      }
    }
    return top;
  };

  let expanded = 0;
  while (heapIdx.length > 0 && expanded < maxExpanded) {
    const cur = heapPop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    expanded++;

    if (cur === goalIdx) {
      const rev: BakedKantoWaypoint[] = [];
      let p = cur;
      while (p !== -1) {
        rev.push({ x: p % w, y: Math.floor(p / w) });
        p = parent[p] ?? -1;
      }
      rev.reverse();
      return simplifyCollinearPath(rev);
    }

    const cx = cur % w;
    const cy = Math.floor(cur / w);
    const curG = gScore[cur] ?? Infinity;

    for (const [dx, dy] of NEIGHBOR_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= grid.height) continue;
      const nIdx = ny * w + nx;
      if (closed[nIdx]) continue;
      const stepCost = getTileCost(grid.cells[nIdx] ?? 0, allowSurf);
      if (!Number.isFinite(stepCost)) continue;
      const tentative = curG + stepCost;
      if (tentative < (gScore[nIdx] ?? Infinity)) {
        gScore[nIdx] = tentative;
        parent[nIdx] = cur;
        const h = (Math.abs(goal.x - nx) + Math.abs(goal.y - ny)) * 0.85;
        heapPush(nIdx, tentative + h);
      }
    }
  }

  return null;
}
