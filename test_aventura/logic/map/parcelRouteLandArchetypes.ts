/**
 * test_aventura/logic/map/parcelRouteLandArchetypes.ts
 *
 * MODULAR LAND ROUTE ARCHETYPE COMPOSERS (BLOCK 4B)
 *
 * Implements distinct Game Freak route mechanics on top of WorldOccupancyBoard:
 *   1. BFS-verified Viridian-style forest labyrinths with internal pine ribs & alcoves
 *   2. Coherent fenced berry/flower gardens & capped roadside rails (zero floating fences)
 *   3. Table-driven personality tall-grass belts replacing uniform checkerboards
 */

import type { RouteFenceTheme, RoutePersonality } from '../../types/map/routeDesignTypes.ts';
import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { RouteParcelBlueprint } from './parcelRegionLayouts.ts';
import type {
  TallGrassPatch,
  TreePlacement,
  WildernessPropPlacement
} from './wildernessVegetationEngine.ts';

const PINE_TREE_FILE = 'poke_tree_pine_small.png' as const;
const OAK_GREEN_FILE = 'poke_tree_oak_clean.png' as const;
const OAK_AUTUMN_FILE = 'poke_tree_oak_yellow.png' as const;
const FLOWER_RED_FILE = 'poke_flowers_red.png' as const;
const SAPLING_FILE = 'poke_tree_sapling.png' as const;
const PINE_W = 2 as const;
const PINE_H = 3 as const;
const OAK_W = 3 as const;
const OAK_H = 4 as const;

const ROUTE_DECOR_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>(['grass_open']);
const BFS_WALKABLE_OWNERS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'road',
  'bridge',
  'doorstep',
  'grass_open',
  'tall_grass',
  'flower',
  'mountain_floor',
  'mountain_stair',
  'beach'
]);

interface FenceTilePalette {
  readonly cornerTL: string;
  readonly cornerTR: string;
  readonly cornerBL: string;
  readonly cornerBR: string;
  readonly hTop: string;
  readonly hBot: string;
  readonly vLeft: string;
  readonly vRight: string;
  readonly gatePostL: string;
  readonly gatePostR: string;
  readonly capL: string;
  readonly capR: string;
}

const ROUTE_FENCE_PALETTES: Readonly<Record<Exclude<RouteFenceTheme, 'none'>, FenceTilePalette>> = {
  wood_post: {
    cornerTL: 'poke_fence_wood_corner_tl.png',
    cornerTR: 'poke_fence_wood_corner_tr.png',
    cornerBL: 'poke_fence_wood_corner_bl.png',
    cornerBR: 'poke_fence_wood_corner_br.png',
    hTop: 'poke_fence_wood_h.png',
    hBot: 'poke_fence_wood_h_bottom.png',
    vLeft: 'poke_fence_wood_v_left.png',
    vRight: 'poke_fence_wood_v_right.png',
    gatePostL: 'poke_fence_wood_gate_post_l.png',
    gatePostR: 'poke_fence_wood_gate_post_r.png',
    capL: 'poke_fence_wood_gate_post_r.png',
    capR: 'poke_fence_wood_gate_post_l.png'
  },
  wood_rail: {
    cornerTL: 'poke_fence_wood_rail_corner_tl.png',
    cornerTR: 'poke_fence_wood_rail_corner_tr.png',
    cornerBL: 'poke_fence_wood_rail_corner_bl.png',
    cornerBR: 'poke_fence_wood_rail_corner_br.png',
    hTop: 'poke_fence_wood_rail_h.png',
    hBot: 'poke_fence_wood_rail_h_bottom.png',
    vLeft: 'poke_fence_wood_rail_v_left.png',
    vRight: 'poke_fence_wood_rail_v_right.png',
    gatePostL: 'poke_fence_wood_rail_gate_post_l.png',
    gatePostR: 'poke_fence_wood_rail_gate_post_r.png',
    capL: 'poke_fence_wood_rail_gate_post_r.png',
    capR: 'poke_fence_wood_rail_gate_post_l.png'
  },
  white_picket: {
    cornerTL: 'poke_fence_white_corner_tl.png',
    cornerTR: 'poke_fence_white_corner_tr.png',
    cornerBL: 'poke_fence_white_corner_bl.png',
    cornerBR: 'poke_fence_white_corner_br.png',
    hTop: 'poke_fence_white_h_mid.png',
    hBot: 'poke_fence_white_h_bottom.png',
    vLeft: 'poke_fence_white_v_left.png',
    vRight: 'poke_fence_white_v_right.png',
    gatePostL: 'poke_fence_white_gate_post_l.png',
    gatePostR: 'poke_fence_white_gate_post_r.png',
    capL: 'poke_fence_white_gate_post_r.png',
    capR: 'poke_fence_white_gate_post_l.png'
  }
};

function isNearBeachOrOcean(board: WorldOccupancyBoard, x: number, y: number, pad = 1): boolean {
  for (let dy = -pad; dy <= pad; dy++) {
    for (let dx = -pad; dx <= pad; dx++) {
      const owner = board.getOwner(x + dx, y + dy);
      if (owner === 'beach' || owner === 'ocean') return true;
    }
  }
  return false;
}

function isNearCityBox(
  board: WorldOccupancyBoard,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  pad = 4
): boolean {
  for (let y = ry - pad; y < ry + rh + pad; y++) {
    for (let x = rx - pad; x < rx + rw + pad; x++) {
      if (board.getZone(x, y) === 'city_box') return true;
    }
  }
  return false;
}

function isRectSafeFromWaterAndRoads(
  board: WorldOccupancyBoard,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  if (!board.canClaimOpenGrass(rx, ry, rw, rh)) return false;
  if (isNearCityBox(board, rx, ry, rw, rh, 4)) return false;
  for (let y = ry - 1; y <= ry + rh; y++) {
    for (let x = rx - 1; x <= rx + rw; x++) {
      const owner = board.getOwner(x, y);
      if (owner === 'beach' || owner === 'ocean' || owner === 'fence' || owner === 'doorstep') {
        return false;
      }
      if (x >= rx && x < rx + rw && y >= ry && y < ry + rh && owner !== 'grass_open') {
        return false;
      }
    }
  }
  return true;
}

function isRouteConnectedWithoutRect(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  blockedX: number,
  blockedY: number,
  blockedW: number,
  blockedH: number
): boolean {
  if (spec.pathWaypoints.length < 2 || spec.segments.length === 0) return true;
  const start = spec.pathWaypoints[0]!;
  const goal = spec.pathWaypoints[spec.pathWaypoints.length - 1]!;

  let minX = Math.min(start.x, goal.x);
  let minY = Math.min(start.y, goal.y);
  let maxX = Math.max(start.x, goal.x);
  let maxY = Math.max(start.y, goal.y);
  for (const seg of spec.segments) {
    if (seg.x < minX) minX = seg.x;
    if (seg.y < minY) minY = seg.y;
    if (seg.x + seg.w - 1 > maxX) maxX = seg.x + seg.w - 1;
    if (seg.y + seg.h - 1 > maxY) maxY = seg.y + seg.h - 1;
  }
  minX = Math.max(0, minX - 1);
  minY = Math.max(0, minY - 1);
  maxX = Math.min(board.width - 1, maxX + 1);
  maxY = Math.min(board.height - 1, maxY + 1);

  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const visited = new Uint8Array(w * h);

  const isPassable = (x: number, y: number): boolean => {
    if (x < minX || x > maxX || y < minY || y > maxY) return false;
    if (x >= blockedX && x < blockedX + blockedW && y >= blockedY && y < blockedY + blockedH) {
      return false;
    }
    return BFS_WALKABLE_OWNERS.has(board.getOwner(x, y));
  };

  const resolveEndpoint = (pt: {
    readonly x: number;
    readonly y: number;
  }): { readonly x: number; readonly y: number } | null => {
    if (isPassable(pt.x, pt.y)) return pt;
    const maxSearchR = 4 as const;
    for (let r = 1; r <= maxSearchR; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) + Math.abs(dy) !== r) continue;
          if (isPassable(pt.x + dx, pt.y + dy)) return { x: pt.x + dx, y: pt.y + dy };
        }
      }
    }
    return null;
  };

  const resolvedStart = resolveEndpoint(start);
  const resolvedGoal = resolveEndpoint(goal);
  if (!resolvedStart || !resolvedGoal) return false;
  const queue: number[] = [(resolvedStart.y - minY) * w + (resolvedStart.x - minX)];
  visited[queue[0]!] = 1;

  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head]!;
    const cx = minX + (idx % w);
    const cy = minY + Math.floor(idx / w);
    if (Math.abs(cx - resolvedGoal.x) <= 1 && Math.abs(cy - resolvedGoal.y) <= 1) return true;

    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!isPassable(nx, ny)) continue;
      const nIdx = (ny - minY) * w + (nx - minX);
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;
      queue.push(nIdx);
    }
  }
  return false;
}

function isTreeFootprintClearOfRoadAndHazards(
  board: WorldOccupancyBoard,
  seg: RectBox,
  tx: number,
  ty: number,
  tw: number,
  th: number,
  roadPad: number
): boolean {
  if (tx < seg.x || tx + tw > seg.x + seg.w) return false;
  if (ty < seg.y + (th - 2) || ty + 2 > seg.y + seg.h) return false;
  const canopyTop = -(th - 2);
  for (let dy = canopyTop - roadPad; dy <= 1 + roadPad; dy++) {
    for (let dx = -roadPad; dx < tw + roadPad; dx++) {
      const owner = board.getOwner(tx + dx, ty + dy);
      if (
        owner === 'road' ||
        owner === 'bridge' ||
        owner === 'doorstep' ||
        owner === 'building' ||
        owner === 'mountain_stair' ||
        owner === 'ledge' ||
        owner === 'beach' ||
        owner === 'ocean'
      ) {
        return false;
      }
    }
  }
  return true;
}

const FOREST_LABYRINTH_TUNING = {
  minSegmentW: 10,
  minSegmentH: 10,
  areaDivisor: 7,
  minTrees: 24,
  maxTreesCap: 96,
  stepX: 2,
  stepY: 2,
  bafflePitch: 6,
  baffleLenFrac: 0.58,
  gapSkipProb: 0.08,
  oakAccentMod: 7,
  clearingMod: 17
} as const;

const VIRIDIAN_GLADE_TUNING = {
  minDim: 10,
  wideAreaThreshold: 420,
  mediumAreaThreshold: 300,
  tinyAreaThreshold: 200,
  gladeCountWide: 4,
  gladeCountMedium: 3,
  gladeCountCompact: 2,
  gladeCountTiny: 2,
  maxPreGladeAreaFrac: 0.12,
  minPreGrassTilesTiny: 10,
  minPreGrassTilesCompact: 12,
  minPreGrassTilesWide: 22,
  scanStep: 1,
  wideShapes: [
    [5, 4],
    [4, 4],
    [5, 3],
    [4, 3],
    [3, 4],
    [3, 3],
    [3, 2],
    [2, 3]
  ] as const,
  compactShapes: [
    [3, 2],
    [2, 3],
    [3, 3]
  ] as const,
  tinyShapes: [
    [2, 2],
    [3, 2],
    [2, 3]
  ] as const
} as const;

const ROUTE_GRASS_GUARANTEE_TUNING = {
  minSubstantialArea: 180,
  minViridianTiles: 24,
  minViridianClusters: 2,
  minStandardTiles: 16,
  scanStep: 1,
  fallbackShapes: [
    [4, 3],
    [3, 4],
    [3, 3],
    [4, 2],
    [3, 2],
    [2, 3],
    [2, 2]
  ] as const
} as const;

const ROUTE_FENCE_TUNING = {
  maxGardensPerRoute: 1,
  meadowGardenSpawnProb: 0.45,
  maxRailsPerSegment: 2,
  minRailChebyshevSpacing: 9,
  gardenOffsetRange: 5
} as const;

const CARDINAL_DELTAS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

function floodFillTallGrassComponent(
  tallGrassGrid: readonly (readonly boolean[])[],
  seg: RectBox,
  visited: Uint8Array,
  startIdx: number
): void {
  visited[startIdx] = 1;
  const q: number[] = [startIdx];
  for (let head = 0; head < q.length; head++) {
    const cur = q[head]!;
    const cx = cur % seg.w;
    const cy = Math.floor(cur / seg.w);
    for (const [ox, oy] of CARDINAL_DELTAS) {
      const nx = cx + ox;
      const ny = cy + oy;
      if (nx < 0 || nx >= seg.w || ny < 0 || ny >= seg.h) continue;
      const nIdx = ny * seg.w + nx;
      if (visited[nIdx] || !tallGrassGrid[seg.y + ny]?.[seg.x + nx]) continue;
      visited[nIdx] = 1;
      q.push(nIdx);
    }
  }
}

function countTallGrassStatsInBox(
  tallGrassGrid: readonly (readonly boolean[])[],
  seg: RectBox
): { readonly tiles: number; readonly clusters: number } {
  const visited = new Uint8Array(seg.w * seg.h);
  let tiles = 0;
  let clusters = 0;
  for (let dy = 0; dy < seg.h; dy++) {
    for (let dx = 0; dx < seg.w; dx++) {
      if (!tallGrassGrid[seg.y + dy]?.[seg.x + dx]) continue;
      tiles++;
      const idx = dy * seg.w + dx;
      if (visited[idx]) continue;
      clusters++;
      floodFillTallGrassComponent(tallGrassGrid, seg, visited, idx);
    }
  }
  return { tiles, clusters };
}

function hasAdjacentTallGrass(
  board: WorldOccupancyBoard,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  for (let y = ry - 1; y <= ry + rh; y++) {
    for (let x = rx - 1; x <= rx + rw; x++) {
      if (board.getOwner(x, y) === 'tall_grass') return true;
    }
  }
  return false;
}

function tryPlaceGladeInBand(opts: {
  readonly board: WorldOccupancyBoard;
  readonly band: RectBox;
  readonly preferSecondHalf: boolean;
  readonly shapes: readonly (readonly [number, number])[];
  readonly shapeOffset: number;
  readonly tallGrassGrid: boolean[][];
  readonly tallGrassPatches: TallGrassPatch[];
  readonly rng: () => number;
  readonly tryPlaceCluster: TallGrassClusterPlacer;
}): boolean {
  const {
    board,
    band,
    preferSecondHalf,
    shapes,
    shapeOffset,
    tallGrassGrid,
    tallGrassPatches,
    rng,
    tryPlaceCluster
  } = opts;
  for (let s = 0; s < shapes.length; s++) {
    const [pw, ph] = shapes[(shapeOffset + s) % shapes.length]!;
    const maxX = band.x + band.w - pw;
    const maxY = band.y + band.h - ph;
    if (maxX < band.x || maxY < band.y) continue;

    const xs: number[] = [];
    for (let x = band.x; x <= maxX; x += VIRIDIAN_GLADE_TUNING.scanStep) xs.push(x);
    if (preferSecondHalf) xs.reverse();

    for (let y = band.y; y <= maxY; y += VIRIDIAN_GLADE_TUNING.scanStep) {
      for (const x of xs) {
        if (hasAdjacentTallGrass(board, x, y, pw, ph)) continue;
        if (tryPlaceCluster(board, x, y, pw, ph, tallGrassGrid, tallGrassPatches, rng)) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Carves authentic Viridian Forest / Petalburg Woods tall-grass ambush clearings along BOTH flanks
 * of a `forest_fork` segment BEFORE dense interlocking pine baffles wrap around them.
 */
export function composeViridianForestTallGrassGlades(opts: {
  readonly board: WorldOccupancyBoard;
  readonly seg: RectBox;
  readonly tallGrassGrid: boolean[][];
  readonly tallGrassPatches: TallGrassPatch[];
  readonly rng: () => number;
  readonly tryPlaceCluster: TallGrassClusterPlacer;
}): void {
  const { board, seg, tallGrassGrid, tallGrassPatches, rng, tryPlaceCluster } = opts;
  if (seg.w < VIRIDIAN_GLADE_TUNING.minDim || seg.h < VIRIDIAN_GLADE_TUNING.minDim) return;

  const area = seg.w * seg.h;
  const isTiny = area < VIRIDIAN_GLADE_TUNING.tinyAreaThreshold;
  const isCompact = area < VIRIDIAN_GLADE_TUNING.mediumAreaThreshold;
  const gladeCount = isTiny
    ? VIRIDIAN_GLADE_TUNING.gladeCountTiny
    : area >= VIRIDIAN_GLADE_TUNING.wideAreaThreshold
      ? VIRIDIAN_GLADE_TUNING.gladeCountWide
      : !isCompact
        ? VIRIDIAN_GLADE_TUNING.gladeCountMedium
        : VIRIDIAN_GLADE_TUNING.gladeCountCompact;
  const shapes = isTiny
    ? VIRIDIAN_GLADE_TUNING.tinyShapes
    : isCompact
      ? VIRIDIAN_GLADE_TUNING.compactShapes
      : VIRIDIAN_GLADE_TUNING.wideShapes;

  const innerX = isTiny ? seg.x + 1 : seg.x + 2;
  const innerY = isTiny ? seg.y + 1 : seg.y + 2;
  const innerW = Math.max(4, seg.w - (isTiny ? 2 : 4));
  const innerH = Math.max(4, seg.h - (isTiny ? 2 : 4));
  const isVertical = seg.h >= seg.w;
  const minPreFloor = isTiny
    ? VIRIDIAN_GLADE_TUNING.minPreGrassTilesTiny
    : isCompact
      ? VIRIDIAN_GLADE_TUNING.minPreGrassTilesCompact
      : VIRIDIAN_GLADE_TUNING.minPreGrassTilesWide;
  const maxPreGrassTiles = Math.max(
    minPreFloor,
    Math.floor(area * VIRIDIAN_GLADE_TUNING.maxPreGladeAreaFrac)
  );

  for (let i = 0; i < gladeCount; i++) {
    const curStats = countTallGrassStatsInBox(tallGrassGrid, seg);
    if (curStats.tiles >= maxPreGrassTiles && curStats.clusters >= 2) break;
    const band: RectBox = isVertical
      ? {
          x: innerX,
          y: innerY + Math.floor((i * innerH) / gladeCount),
          w: innerW,
          h: Math.max(4, Math.ceil(innerH / gladeCount))
        }
      : {
          x: innerX + Math.floor((i * innerW) / gladeCount),
          y: innerY,
          w: Math.max(4, Math.ceil(innerW / gladeCount)),
          h: innerH
        };
    if (isTiny) {
      // Reserve crisp non-bloated 2x2 / 3x2 pocket directly so tiny 12x12 forests keep room for >=14 pines
      tryPlaceTinyViridianPocket(board, band, i % 2 === 1, tallGrassGrid, tallGrassPatches);
      continue;
    }
    tryPlaceGladeInBand({
      board,
      band,
      preferSecondHalf: i % 2 === 1,
      shapes,
      shapeOffset: i,
      tallGrassGrid,
      tallGrassPatches,
      rng,
      tryPlaceCluster
    });
  }
}

function tryFillRouteTallGrassPass(opts: {
  readonly board: WorldOccupancyBoard;
  readonly seg: RectBox;
  readonly tallGrassGrid: boolean[][];
  readonly tallGrassPatches: TallGrassPatch[];
  readonly rng: () => number;
  readonly tryPlaceCluster: TallGrassClusterPlacer;
  readonly targetTiles: number;
  readonly minClusters: number;
  readonly requireSeparateCluster: boolean;
}): void {
  const {
    board,
    seg,
    tallGrassGrid,
    tallGrassPatches,
    rng,
    tryPlaceCluster,
    targetTiles,
    minClusters,
    requireSeparateCluster
  } = opts;
  const minX = seg.x + 1;
  const maxX = seg.x + seg.w - 2;
  const minY = seg.y + 1;
  const maxY = seg.y + seg.h - 2;
  let stats = countTallGrassStatsInBox(tallGrassGrid, seg);

  for (const [pw, ph] of ROUTE_GRASS_GUARANTEE_TUNING.fallbackShapes) {
    if (stats.tiles >= targetTiles && stats.clusters >= minClusters) return;
    for (
      let py = minY;
      py <= maxY - ph + 1 && (stats.tiles < targetTiles || stats.clusters < minClusters);
      py += ROUTE_GRASS_GUARANTEE_TUNING.scanStep
    ) {
      for (
        let px = minX;
        px <= maxX - pw + 1 && (stats.tiles < targetTiles || stats.clusters < minClusters);
        px += ROUTE_GRASS_GUARANTEE_TUNING.scanStep
      ) {
        if (requireSeparateCluster && hasAdjacentTallGrass(board, px, py, pw, ph)) continue;
        if (tryPlaceCluster(board, px, py, pw, ph, tallGrassGrid, tallGrassPatches, rng)) {
          stats = countTallGrassStatsInBox(tallGrassGrid, seg);
        }
      }
    }
  }
}

export function paintTallGrassRect(
  board: WorldOccupancyBoard,
  tallGrassGrid: boolean[][],
  tallGrassPatches: TallGrassPatch[],
  x: number,
  y: number,
  pw: number,
  ph: number
): void {
  board.claim(x, y, pw, ph, 'tall_grass');
  for (let dy = 0; dy < ph; dy++) {
    for (let dx = 0; dx < pw; dx++) {
      if (tallGrassGrid[y + dy]) tallGrassGrid[y + dy]![x + dx] = true;
    }
  }
  tallGrassPatches.push({ x, y, width: pw, height: ph });
}

function tryPlaceTinyViridianPocket(
  board: WorldOccupancyBoard,
  band: RectBox,
  preferSecondHalf: boolean,
  tallGrassGrid: boolean[][],
  tallGrassPatches: TallGrassPatch[]
): boolean {
  for (const [pw, ph] of VIRIDIAN_GLADE_TUNING.tinyShapes) {
    const maxX = band.x + band.w - pw;
    const maxY = band.y + band.h - ph;
    if (maxX < band.x || maxY < band.y) continue;
    const xs: number[] = [];
    for (let x = band.x; x <= maxX; x++) xs.push(x);
    if (preferSecondHalf) xs.reverse();
    for (let y = band.y; y <= maxY; y++) {
      for (const x of xs) {
        if (hasAdjacentTallGrass(board, x, y, pw, ph)) continue;
        if (!board.canClaimOpenGrass(x, y, pw, ph)) continue;
        paintTallGrassRect(board, tallGrassGrid, tallGrassPatches, x, y, pw, ph);
        return true;
      }
    }
  }
  return false;
}

function isGrowableTallGrassEdgeCell(board: WorldOccupancyBoard, x: number, y: number): boolean {
  if (board.getOwner(x, y) !== 'grass_open' || board.hasPropOverhang(x, y)) return false;
  let adjGrass = 0;
  for (const [dx, dy] of CARDINAL_DELTAS) {
    const own = board.getOwner(x + dx, y + dy);
    if (own === 'ledge') return false;
    if (own === 'tall_grass') adjGrass++;
  }
  return adjGrass >= 1;
}

function collectTallGrassEdgeCandidates(
  board: WorldOccupancyBoard,
  seg: RectBox
): readonly (readonly [number, number])[] {
  const candidates: [number, number][] = [];
  for (let y = seg.y; y < seg.y + seg.h; y++) {
    for (let x = seg.x; x < seg.x + seg.w; x++) {
      if (isGrowableTallGrassEdgeCell(board, x, y)) candidates.push([x, y]);
    }
  }
  return candidates;
}

function growExistingTallGrassEdges(
  board: WorldOccupancyBoard,
  seg: RectBox,
  tallGrassGrid: boolean[][],
  targetTiles: number,
  minClusters: number
): void {
  const maxGrowPasses = 6 as const;
  let stats = countTallGrassStatsInBox(tallGrassGrid, seg);
  for (let pass = 0; pass < maxGrowPasses && stats.tiles < targetTiles; pass++) {
    const candidates = collectTallGrassEdgeCandidates(board, seg);
    if (candidates.length === 0) break;
    let addedInPass = 0;
    for (const [gx, gy] of candidates) {
      if (stats.tiles >= targetTiles) break;
      const row = tallGrassGrid[gy];
      if (!row) continue;
      row[gx] = true;
      const nextStats = countTallGrassStatsInBox(tallGrassGrid, seg);
      if (nextStats.clusters < Math.min(stats.clusters, minClusters)) {
        row[gx] = false;
        continue;
      }
      board.setOwner(gx, gy, 'tall_grass');
      stats = nextStats;
      addedInPass++;
    }
    if (addedInPass === 0) break;
  }
}

/**
 * Guarantees every substantial non-bridge land route (and every Viridian Forest labyrinth) contains
 * multiple varied tall-grass ambush patches even when terrain curves or gardens tighten coarse grids.
 */
export function ensureRouteHasVariedTallGrass(opts: {
  readonly board: WorldOccupancyBoard;
  readonly spec: RouteParcelBlueprint;
  readonly seg: RectBox;
  readonly tallGrassGrid: boolean[][];
  readonly tallGrassPatches: TallGrassPatch[];
  readonly rng: () => number;
  readonly tryPlaceCluster: TallGrassClusterPlacer;
}): void {
  const { board, spec, seg, tallGrassGrid, tallGrassPatches, rng, tryPlaceCluster } = opts;
  const area = seg.w * seg.h;
  const isViridian = spec.personality === 'forest_fork';
  if (!isViridian && area < ROUTE_GRASS_GUARANTEE_TUNING.minSubstantialArea) {
    return;
  }
  const targetTiles = isViridian
    ? ROUTE_GRASS_GUARANTEE_TUNING.minViridianTiles
    : ROUTE_GRASS_GUARANTEE_TUNING.minStandardTiles;
  const minClusters = isViridian ? ROUTE_GRASS_GUARANTEE_TUNING.minViridianClusters : 1;

  const initial = countTallGrassStatsInBox(tallGrassGrid, seg);
  if (initial.tiles >= targetTiles && initial.clusters >= minClusters) return;

  // Pass 1: Prefer strictly separated distinct patches first
  tryFillRouteTallGrassPass({
    board,
    seg,
    tallGrassGrid,
    tallGrassPatches,
    rng,
    tryPlaceCluster,
    targetTiles,
    minClusters,
    requireSeparateCluster: true
  });

  // Pass 2: If still below tile quota in a tight canyon, allow adjacent organic extensions
  const afterSeparate = countTallGrassStatsInBox(tallGrassGrid, seg);
  if (afterSeparate.tiles < targetTiles) {
    tryFillRouteTallGrassPass({
      board,
      seg,
      tallGrassGrid,
      tallGrassPatches,
      rng,
      tryPlaceCluster,
      targetTiles,
      minClusters: 1,
      requireSeparateCluster: false
    });
  }

  // Pass 3: Tight forest pockets — gently grow existing glade rims without fusing distinct clusters
  const afterPass2 = countTallGrassStatsInBox(tallGrassGrid, seg);
  if (afterPass2.tiles < targetTiles) {
    growExistingTallGrassEdges(board, seg, tallGrassGrid, targetTiles, minClusters);
  }
}

function tryClaimVerifiedRouteTree(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  seg: RectBox,
  tx: number,
  ty: number,
  tw: number,
  th: number,
  prefabFile: string,
  roadPad: number,
  internalTrees: TreePlacement[]
): boolean {
  if (!isTreeFootprintClearOfRoadAndHazards(board, seg, tx, ty, tw, th, roadPad)) return false;
  if (!isRouteConnectedWithoutRect(board, spec, tx, ty, tw, 2)) return false;
  if (!board.tryClaimInternalTree(tx, ty, tw, th)) return false;
  internalTrees.push({ x: tx, y: ty, width: tw, height: th, prefabFile });
  return true;
}

/**
 * Composes a TRUE Viridian Forest / Petalburg Woods interlocking pine-and-oak labyrinth inside
 * `forest_fork` macro-boxes: alternating serpentine baffle walls (`stepY = 2`) plus lush woodland
 * alcoves, BFS-verified before every tree so the trail stays 100% smoothly navigable.
 */
export function composeForestLabyrinthSegment(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  seg: RectBox,
  internalTrees: TreePlacement[],
  rng: () => number
): void {
  if (seg.w < FOREST_LABYRINTH_TUNING.minSegmentW || seg.h < FOREST_LABYRINTH_TUNING.minSegmentH) {
    return;
  }
  const segArea = seg.w * seg.h;
  const tinyTreeCap = 15 as const;
  const maxRibTrees =
    segArea < VIRIDIAN_GLADE_TUNING.tinyAreaThreshold
      ? tinyTreeCap
      : Math.min(
          FOREST_LABYRINTH_TUNING.maxTreesCap,
          Math.max(
            FOREST_LABYRINTH_TUNING.minTrees,
            Math.floor(segArea / FOREST_LABYRINTH_TUNING.areaDivisor)
          )
        );
  const isVertical = seg.h >= seg.w;
  let placed = 0;

  // Pass 1: Alternating Viridian-style interlocking serpentine baffle ribs protruding from opposite walls
  if (isVertical) {
    let ribIdx = 0;
    const baffleW = Math.max(4, Math.floor(seg.w * FOREST_LABYRINTH_TUNING.baffleLenFrac));
    for (
      let ty = seg.y + 2;
      ty <= seg.y + seg.h - PINE_H - 1 && placed < maxRibTrees;
      ty += FOREST_LABYRINTH_TUNING.bafflePitch
    ) {
      const fromLeft = ribIdx % 2 === 0;
      const startX = fromLeft ? seg.x : seg.x + seg.w - baffleW;
      const endX = fromLeft ? seg.x + baffleW - PINE_W : seg.x + seg.w - PINE_W;
      for (
        let tx = startX;
        tx <= endX && placed < maxRibTrees;
        tx += FOREST_LABYRINTH_TUNING.stepX
      ) {
        if (
          tryClaimVerifiedRouteTree(
            board,
            spec,
            seg,
            tx,
            ty,
            PINE_W,
            PINE_H,
            PINE_TREE_FILE,
            0,
            internalTrees
          )
        ) {
          placed++;
        }
      }
      ribIdx++;
    }
  } else {
    let ribIdx = 0;
    const baffleH = Math.max(4, Math.floor(seg.h * FOREST_LABYRINTH_TUNING.baffleLenFrac));
    for (
      let tx = seg.x + 2;
      tx <= seg.x + seg.w - PINE_W - 1 && placed < maxRibTrees;
      tx += FOREST_LABYRINTH_TUNING.bafflePitch
    ) {
      const fromTop = ribIdx % 2 === 0;
      const startY = fromTop ? seg.y + 1 : seg.y + seg.h - baffleH;
      const endY = fromTop ? seg.y + baffleH - 2 : seg.y + seg.h - 2;
      for (
        let ty = startY;
        ty <= endY && placed < maxRibTrees;
        ty += FOREST_LABYRINTH_TUNING.stepY
      ) {
        if (
          tryClaimVerifiedRouteTree(
            board,
            spec,
            seg,
            tx,
            ty,
            PINE_W,
            PINE_H,
            PINE_TREE_FILE,
            0,
            internalTrees
          )
        ) {
          placed++;
        }
      }
      ribIdx++;
    }
  }

  // Pass 2: Interlocking perimeter woodland copses & emerald oak clearings framing winding corridors
  let bandIndex = 0;
  for (
    let ty = seg.y + 1;
    ty <= seg.y + seg.h - 2 && placed < maxRibTrees;
    ty += FOREST_LABYRINTH_TUNING.stepY
  ) {
    for (
      let tx = seg.x;
      tx <= seg.x + seg.w - PINE_W && placed < maxRibTrees;
      tx += FOREST_LABYRINTH_TUNING.stepX
    ) {
      if (
        placed >= FOREST_LABYRINTH_TUNING.minTrees &&
        ((tx + ty * 3 + bandIndex) % FOREST_LABYRINTH_TUNING.clearingMod === 0 ||
          rng() < FOREST_LABYRINTH_TUNING.gapSkipProb)
      ) {
        continue;
      }
      const tryOak = (tx + ty) % FOREST_LABYRINTH_TUNING.oakAccentMod === 0 && rng() < 0.35;
      if (
        tryOak &&
        tryClaimVerifiedRouteTree(
          board,
          spec,
          seg,
          tx,
          ty,
          OAK_W,
          OAK_H,
          OAK_GREEN_FILE,
          0,
          internalTrees
        )
      ) {
        placed++;
        continue;
      }
      if (
        tryClaimVerifiedRouteTree(
          board,
          spec,
          seg,
          tx,
          ty,
          PINE_W,
          PINE_H,
          PINE_TREE_FILE,
          0,
          internalTrees
        )
      ) {
        placed++;
      }
    }
    bandIndex++;
  }

  // Pass 3: Tight-alignment pine fill for compact forest segments so tall-grass glades stay framed by >= minTrees
  for (
    let ty = seg.y + 1;
    ty <= seg.y + seg.h - 2 && placed < FOREST_LABYRINTH_TUNING.minTrees;
    ty++
  ) {
    for (
      let tx = seg.x;
      tx <= seg.x + seg.w - PINE_W && placed < FOREST_LABYRINTH_TUNING.minTrees;
      tx++
    ) {
      if (
        tryClaimVerifiedRouteTree(
          board,
          spec,
          seg,
          tx,
          ty,
          PINE_W,
          PINE_H,
          PINE_TREE_FILE,
          0,
          internalTrees
        )
      ) {
        placed++;
      }
    }
  }
}

const ROUTE_WOODLAND_BUDGET_BY_PERSONALITY: Readonly<Record<RoutePersonality, number>> = {
  classic_meadow: 12,
  cascading_ledges: 10,
  forest_fork: 0,
  river_crossing: 10,
  flower_gardens: 10,
  mountain_pass: 13,
  coastal_breeze: 8
};

const ROUTE_WOODLAND_MIN_DIM = 12 as const;
const ROUTE_WOODLAND_SKIP_PROB = 0.28 as const;
const ROUTE_WOODLAND_OAK_PROB = 0.55 as const;
const ROUTE_WOODLAND_TILES_PER_TREE = 28 as const;
const ROUTE_WOODLAND_MAX_AREA_TREES = 26 as const;
const ROUTE_WOODLAND_COPSE_MIN_DIM = 16 as const;
const ROUTE_WOODLAND_COPSE_STEP = 5 as const;
const ROUTE_WOODLAND_COPSE_SKIP_PROB = 0.35 as const;

function tryStampWoodlandTreeUnit(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  seg: RectBox,
  tx: number,
  ty: number,
  preferOak: boolean,
  oakFile: string,
  internalTrees: TreePlacement[],
  rng: () => number
): number {
  const allowPine = spec.personality !== 'coastal_breeze';
  if (
    (preferOak || !allowPine) &&
    rng() < ROUTE_WOODLAND_OAK_PROB &&
    tryClaimVerifiedRouteTree(board, spec, seg, tx, ty, OAK_W, OAK_H, oakFile, 1, internalTrees)
  ) {
    return 1;
  }
  if (
    allowPine &&
    tryClaimVerifiedRouteTree(
      board,
      spec,
      seg,
      tx,
      ty,
      PINE_W,
      PINE_H,
      PINE_TREE_FILE,
      1,
      internalTrees
    )
  ) {
    return 1;
  }
  if (
    !allowPine &&
    tryClaimVerifiedRouteTree(board, spec, seg, tx, ty, OAK_W, OAK_H, oakFile, 1, internalTrees)
  ) {
    return 1;
  }
  return 0;
}

/**
 * Sculpts organic woodland border encroachment and multi-tree interior divider copses inside wide
 * non-forest route parcels so large routes feel hand-crafted with rich natural sightline blockers
 * instead of giant empty grass lawns.
 */
export function composeRouteLandscapeWoodlands(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  seg: RectBox,
  internalTrees: TreePlacement[],
  rng: () => number
): void {
  const baseBudget = ROUTE_WOODLAND_BUDGET_BY_PERSONALITY[spec.personality];
  if (baseBudget <= 0 || seg.w < ROUTE_WOODLAND_MIN_DIM || seg.h < ROUTE_WOODLAND_MIN_DIM) return;

  const areaBudget = Math.floor((seg.w * seg.h) / ROUTE_WOODLAND_TILES_PER_TREE);
  const maxTrees = Math.min(ROUTE_WOODLAND_MAX_AREA_TREES, Math.max(baseBudget, areaBudget));
  const useOakFirst =
    spec.personality === 'flower_gardens' ||
    spec.personality === 'river_crossing' ||
    spec.personality === 'coastal_breeze';
  const oakFile =
    spec.personality === 'coastal_breeze' || spec.personality === 'mountain_pass'
      ? OAK_AUTUMN_FILE
      : OAK_GREEN_FILE;
  let placed = 0;

  // 1. Organic border encroachment lobes jutting 2-4 tiles inward from opposite outer walls
  for (let ty = seg.y + 1; ty <= seg.y + seg.h - 2 && placed < maxTrees; ty += 3) {
    for (let tx = seg.x; tx <= seg.x + seg.w - PINE_W && placed < maxTrees; tx += 3) {
      const distEdge = Math.min(
        tx - seg.x,
        seg.x + seg.w - (tx + PINE_W),
        ty - seg.y,
        seg.y + seg.h - (ty + 2)
      );
      if (distEdge > 2 || rng() < ROUTE_WOODLAND_SKIP_PROB) continue;

      const added = tryStampWoodlandTreeUnit(
        board,
        spec,
        seg,
        tx,
        ty,
        useOakFirst,
        oakFile,
        internalTrees,
        rng
      );
      if (added === 0) continue;
      placed += added;
      const companionX = tx + PINE_W;
      if (
        placed < maxTrees &&
        spec.personality !== 'coastal_breeze' &&
        companionX <= seg.x + seg.w - PINE_W &&
        tryClaimVerifiedRouteTree(
          board,
          spec,
          seg,
          companionX,
          ty,
          PINE_W,
          PINE_H,
          PINE_TREE_FILE,
          1,
          internalTrees
        )
      ) {
        placed++;
      }
    }
  }

  // 2. Interior multi-tree divider copses on wide routes (>= 16x16) to break up open grass fields
  if (seg.w < ROUTE_WOODLAND_COPSE_MIN_DIM || seg.h < ROUTE_WOODLAND_COPSE_MIN_DIM) return;
  for (
    let ty = seg.y + 4;
    ty <= seg.y + seg.h - 4 && placed < maxTrees;
    ty += ROUTE_WOODLAND_COPSE_STEP
  ) {
    for (
      let tx = seg.x + 3;
      tx <= seg.x + seg.w - 5 && placed < maxTrees;
      tx += ROUTE_WOODLAND_COPSE_STEP
    ) {
      if (rng() < ROUTE_WOODLAND_COPSE_SKIP_PROB) continue;
      const added = tryStampWoodlandTreeUnit(
        board,
        spec,
        seg,
        tx,
        ty,
        true,
        oakFile,
        internalTrees,
        rng
      );
      if (added === 0) continue;
      placed += added;
      if (placed < maxTrees && spec.personality !== 'coastal_breeze') {
        const pairX = tx + PINE_W;
        if (
          tryClaimVerifiedRouteTree(
            board,
            spec,
            seg,
            pairX,
            ty + 1,
            PINE_W,
            PINE_H,
            PINE_TREE_FILE,
            1,
            internalTrees
          )
        ) {
          placed++;
        }
      }
    }
  }
}

const ANTI_BARREN_SCAN_DIM = 6 as const;
const ANTI_BARREN_SCAN_STEP = 2 as const;

/**
 * Final pass over a route segment: detects any remaining >= 7x7 barren blank open-grass lawn
 * and stamps a cozy natural landmark (oak/pine copse, tall-grass clearing, or wildflower meadow).
 */
export function fillRemainingRouteEmptyLawns(opts: {
  readonly board: WorldOccupancyBoard;
  readonly spec: RouteParcelBlueprint;
  readonly seg: RectBox;
  readonly tallGrassGrid: boolean[][];
  readonly tallGrassPatches: TallGrassPatch[];
  readonly internalTrees: TreePlacement[];
  readonly wildernessProps: WildernessPropPlacement[];
  readonly rng: () => number;
  readonly tryPlaceCluster: TallGrassClusterPlacer;
}): void {
  const {
    board,
    spec,
    seg,
    tallGrassGrid,
    tallGrassPatches,
    internalTrees,
    wildernessProps,
    rng,
    tryPlaceCluster
  } = opts;
  if (seg.w < ANTI_BARREN_SCAN_DIM + 2 || seg.h < ANTI_BARREN_SCAN_DIM + 2) return;

  for (
    let sy = seg.y + 1;
    sy <= seg.y + seg.h - 1 - ANTI_BARREN_SCAN_DIM;
    sy += ANTI_BARREN_SCAN_STEP
  ) {
    for (
      let sx = seg.x + 1;
      sx <= seg.x + seg.w - 1 - ANTI_BARREN_SCAN_DIM;
      sx += ANTI_BARREN_SCAN_STEP
    ) {
      if (!board.canClaimOpenGrass(sx, sy, ANTI_BARREN_SCAN_DIM, ANTI_BARREN_SCAN_DIM)) continue;
      const cx = sx + 2;
      const cy = sy + 2;

      if (tryPlaceCluster(board, cx, cy, 4, 3, tallGrassGrid, tallGrassPatches, rng)) {
        continue;
      }
      const oakFile =
        spec.personality === 'mountain_pass' || spec.personality === 'coastal_breeze'
          ? OAK_AUTUMN_FILE
          : OAK_GREEN_FILE;
      if (
        tryClaimVerifiedRouteTree(
          board,
          spec,
          seg,
          cx,
          cy + 1,
          OAK_W,
          OAK_H,
          oakFile,
          1,
          internalTrees
        ) ||
        (spec.personality !== 'coastal_breeze' &&
          tryClaimVerifiedRouteTree(
            board,
            spec,
            seg,
            cx,
            cy + 1,
            PINE_W,
            PINE_H,
            PINE_TREE_FILE,
            1,
            internalTrees
          ))
      ) {
        continue;
      }
      if (board.tryClaimProp(cx, cy, 1, 1, 0, 'flower', ROUTE_DECOR_ALLOWED)) {
        wildernessProps.push({ type: 'flower', x: cx, y: cy, prefabFile: FLOWER_RED_FILE });
      }
      if (board.tryClaimProp(cx + 2, cy + 1, 1, 1, 0, 'prop', ROUTE_DECOR_ALLOWED)) {
        wildernessProps.push({ type: 'sapling', x: cx + 2, y: cy + 1, prefabFile: SAPLING_FILE });
      }
    }
  }
}

function stampGardenEnclosure(
  board: WorldOccupancyBoard,
  gx: number,
  gy: number,
  gw: number,
  gh: number,
  palette: FenceTilePalette,
  wildernessProps: WildernessPropPlacement[],
  rng: () => number
): boolean {
  if (!isRectSafeFromWaterAndRoads(board, gx, gy, gw, gh)) return false;
  for (let y = gy - 1; y <= gy + gh; y++) {
    for (let x = gx - 1; x <= gx + gw; x++) {
      const owner = board.getOwner(x, y);
      if (owner === 'road' || owner === 'bridge') return false;
    }
  }

  const gateLeftX = gx + Math.floor(gw / 2) - 1;
  const gateRightX = gateLeftX + 1;
  const maxX = gx + gw - 1;
  const maxY = gy + gh - 1;

  for (let x = gx; x <= maxX; x++) {
    const topFile = x === gx ? palette.cornerTL : x === maxX ? palette.cornerTR : palette.hTop;
    if (board.tryClaimProp(x, gy, 1, 1, 0, 'fence', ROUTE_DECOR_ALLOWED)) {
      wildernessProps.push({ type: 'fence_h', x, y: gy, prefabFile: topFile });
    }
    if (x === gateLeftX || x === gateRightX) continue;
    const botFile =
      x === gx
        ? palette.cornerBL
        : x === maxX
          ? palette.cornerBR
          : x === gateLeftX - 1
            ? palette.gatePostL
            : x === gateRightX + 1
              ? palette.gatePostR
              : palette.hBot;
    if (board.tryClaimProp(x, maxY, 1, 1, 0, 'fence', ROUTE_DECOR_ALLOWED)) {
      wildernessProps.push({ type: 'fence_h', x, y: maxY, prefabFile: botFile });
    }
  }

  for (let y = gy + 1; y < maxY; y++) {
    if (board.tryClaimProp(gx, y, 1, 1, 0, 'fence', ROUTE_DECOR_ALLOWED)) {
      wildernessProps.push({ type: 'fence_v', x: gx, y, prefabFile: palette.vLeft });
    }
    if (board.tryClaimProp(maxX, y, 1, 1, 0, 'fence', ROUTE_DECOR_ALLOWED)) {
      wildernessProps.push({ type: 'fence_v', x: maxX, y, prefabFile: palette.vRight });
    }
  }

  // Fill interior with coherent flowers / sapling / berry seedling crates
  const midY = gy + 1;
  const useBerryBed = gw >= 7 && rng() > 0.45;
  for (let ix = gx + 1; ix <= maxX - 1; ix++) {
    if (
      useBerryBed &&
      ix === gx + 2 &&
      board.tryClaimProp(ix, midY, 2, 1, 0, 'prop', ROUTE_DECOR_ALLOWED)
    ) {
      wildernessProps.push({
        type: 'log',
        x: ix,
        y: midY,
        prefabFile: 'poke_port_cargo_crates_double.png'
      });
      ix++;
      continue;
    }
    if (board.tryClaimProp(ix, midY, 1, 1, 0, 'flower', ROUTE_DECOR_ALLOWED)) {
      wildernessProps.push({
        type: ix % 2 === 0 ? 'flower' : 'sapling',
        x: ix,
        y: midY,
        prefabFile: ix % 2 === 0 ? 'poke_flowers_red.png' : 'poke_tree_sapling.png'
      });
    }
  }

  return true;
}

function stampCappedRoadsideRail(
  board: WorldOccupancyBoard,
  fx: number,
  fy: number,
  length: number,
  palette: FenceTilePalette,
  wildernessProps: WildernessPropPlacement[]
): boolean {
  if (!isRectSafeFromWaterAndRoads(board, fx, fy, length, 2)) return false;
  let touchesRoadNorth = false;
  let touchesRoadSouth = false;
  for (let i = 0; i < length; i++) {
    if (board.getOwner(fx + i, fy - 1) === 'road') touchesRoadNorth = true;
    if (board.getOwner(fx + i, fy + 1) === 'road') touchesRoadSouth = true;
  }
  if (!touchesRoadNorth && !touchesRoadSouth) return false;
  if (touchesRoadNorth && touchesRoadSouth) return false;

  const flowerY = touchesRoadNorth ? fy + 1 : fy - 1;
  if (!isRectSafeFromWaterAndRoads(board, fx + 1, flowerY, length - 2, 1)) return false;

  for (let i = 0; i < length; i++) {
    const file = i === 0 ? palette.capL : i === length - 1 ? palette.capR : palette.hTop;
    if (board.tryClaimProp(fx + i, fy, 1, 1, 0, 'fence', ROUTE_DECOR_ALLOWED)) {
      wildernessProps.push({ type: 'fence_h', x: fx + i, y: fy, prefabFile: file });
    }
  }
  for (let i = 1; i < length - 1; i++) {
    if (board.tryClaimProp(fx + i, flowerY, 1, 1, 0, 'flower', ROUTE_DECOR_ALLOWED)) {
      wildernessProps.push({
        type: 'flower',
        x: fx + i,
        y: flowerY,
        prefabFile: 'poke_flowers_red.png'
      });
    }
  }
  return true;
}

function tryStampSingleGardenInRange(opts: {
  readonly board: WorldOccupancyBoard;
  readonly startX: number;
  readonly startY: number;
  readonly maxGx: number;
  readonly maxGy: number;
  readonly gardenW: number;
  readonly gardenH: number;
  readonly palette: FenceTilePalette;
  readonly wildernessProps: WildernessPropPlacement[];
  readonly rng: () => number;
}): boolean {
  const { board, startX, startY, maxGx, maxGy, gardenW, gardenH, palette, wildernessProps, rng } =
    opts;
  for (let gy = startY; gy <= maxGy; gy += 2) {
    for (let gx = startX; gx <= maxGx; gx += 2) {
      if (isNearBeachOrOcean(board, gx + 2, gy + 2, 2)) continue;
      if (stampGardenEnclosure(board, gx, gy, gardenW, gardenH, palette, wildernessProps, rng)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Replaces isolated floating fence strips with AT MOST ONE focal gated flower/berry garden per route
 * and well-spaced road-anchored capped guardrails. Zero repeated fenced cages, zero fences on sand.
 */
export function composeCoherentRouteFences(
  board: WorldOccupancyBoard,
  fenceTheme: RouteFenceTheme,
  seg: RectBox,
  wildernessProps: WildernessPropPlacement[],
  rng: () => number,
  opts?: { readonly allowGarden?: boolean; readonly personality?: RoutePersonality }
): boolean {
  if (fenceTheme === 'none') return false;
  const palette = ROUTE_FENCE_PALETTES[fenceTheme];

  const gardenW = seg.w >= 16 ? 7 : 6;
  const gardenH = 4;
  const shouldAttemptGarden =
    (opts?.allowGarden ?? true) &&
    (opts?.personality !== 'classic_meadow' || rng() < ROUTE_FENCE_TUNING.meadowGardenSpawnProb);
  let placedGarden = false;

  if (shouldAttemptGarden) {
    const startOffY = Math.floor(rng() * ROUTE_FENCE_TUNING.gardenOffsetRange);
    const startOffX = Math.floor(rng() * ROUTE_FENCE_TUNING.gardenOffsetRange);
    const maxGy = seg.y + seg.h - gardenH - 1;
    const maxGx = seg.x + seg.w - gardenW - 1;
    placedGarden =
      tryStampSingleGardenInRange({
        board,
        startX: seg.x + 1 + startOffX,
        startY: seg.y + 1 + startOffY,
        maxGx,
        maxGy,
        gardenW,
        gardenH,
        palette,
        wildernessProps,
        rng
      }) ||
      tryStampSingleGardenInRange({
        board,
        startX: seg.x + 1,
        startY: seg.y + 1,
        maxGx,
        maxGy,
        gardenW,
        gardenH,
        palette,
        wildernessProps,
        rng
      });
  }

  const placedRailAnchors: { readonly x: number; readonly y: number }[] = [];
  for (
    let fy = seg.y + 1;
    fy <= seg.y + seg.h - 3 && placedRailAnchors.length < ROUTE_FENCE_TUNING.maxRailsPerSegment;
    fy += 3
  ) {
    for (
      let fx = seg.x + 1;
      fx <= seg.x + seg.w - 5 && placedRailAnchors.length < ROUTE_FENCE_TUNING.maxRailsPerSegment;
      fx += 3
    ) {
      if (isNearBeachOrOcean(board, fx + 2, fy, 2)) continue;
      const tooCloseToPeer = placedRailAnchors.some(
        (r) =>
          Math.max(Math.abs(r.x - fx), Math.abs(r.y - fy)) <
          ROUTE_FENCE_TUNING.minRailChebyshevSpacing
      );
      if (tooCloseToPeer) continue;
      if (stampCappedRoadsideRail(board, fx, fy, 4, palette, wildernessProps)) {
        placedRailAnchors.push({ x: fx, y: fy });
      }
    }
  }
  return placedGarden;
}

interface TallGrassRhythm {
  readonly patchW: number;
  readonly patchH: number;
  readonly stepX: number;
  readonly stepY: number;
  readonly spawnProb: number;
}

const TALL_GRASS_RHYTHM_BY_PERSONALITY: Readonly<Record<RoutePersonality, TallGrassRhythm>> = {
  classic_meadow: { patchW: 5, patchH: 4, stepX: 5, stepY: 4, spawnProb: 0.85 },
  cascading_ledges: { patchW: 5, patchH: 4, stepX: 5, stepY: 5, spawnProb: 0.84 },
  forest_fork: { patchW: 4, patchH: 4, stepX: 4, stepY: 4, spawnProb: 0.9 },
  river_crossing: { patchW: 5, patchH: 3, stepX: 6, stepY: 4, spawnProb: 0.82 },
  flower_gardens: { patchW: 4, patchH: 3, stepX: 5, stepY: 5, spawnProb: 0.78 },
  mountain_pass: { patchW: 4, patchH: 4, stepX: 5, stepY: 5, spawnProb: 0.8 },
  coastal_breeze: { patchW: 5, patchH: 4, stepX: 6, stepY: 4, spawnProb: 0.85 }
};

export type TallGrassClusterPlacer = (
  board: WorldOccupancyBoard,
  px: number,
  py: number,
  baseW: number,
  baseH: number,
  tallGrassGrid: boolean[][],
  tallGrassPatches: TallGrassPatch[],
  rng: () => number
) => boolean;

/**
 * Places biome-authentic tall grass belts/clearings instead of a uniform rectangular grid.
 */
export function composeVariedTallGrassBelts(opts: {
  readonly board: WorldOccupancyBoard;
  readonly spec: RouteParcelBlueprint;
  readonly seg: RectBox;
  readonly tallGrassGrid: boolean[][];
  readonly tallGrassPatches: TallGrassPatch[];
  readonly rng: () => number;
  readonly tryPlaceCluster: TallGrassClusterPlacer;
}): void {
  const { board, spec, seg, tallGrassGrid, tallGrassPatches, rng, tryPlaceCluster } = opts;
  const rhythm = TALL_GRASS_RHYTHM_BY_PERSONALITY[spec.personality];
  const isHorizontal = seg.w >= seg.h;
  const baseW = isHorizontal ? rhythm.patchW : rhythm.patchH;
  const baseH = isHorizontal ? rhythm.patchH : rhythm.patchW;
  const innerMinX = seg.x + 1;
  const innerMaxX = seg.x + seg.w - 2;
  const innerMinY = seg.y + 1;
  const innerMaxY = seg.y + seg.h - 2;
  const isWide = seg.w >= 16 && seg.h >= 14;

  let rowIndex = 0;
  for (let py = innerMinY; py <= innerMaxY - baseH + 1; py += rhythm.stepY) {
    const staggerX = isWide ? (rowIndex % 2 === 1 ? 2 : 0) + (rng() > 0.5 ? 1 : 0) : rowIndex % 2;
    for (let px = innerMinX + staggerX; px <= innerMaxX - baseW + 1; px += rhythm.stepX) {
      if (rng() > rhythm.spawnProb && tallGrassPatches.length > 0) continue;
      const pw = isWide && rng() > 0.6 ? Math.min(5, baseW + 1) : baseW;
      const ph = isWide && rng() > 0.6 ? Math.min(5, baseH + 1) : baseH;
      const jitterY = isWide && rng() > 0.65 && py + 1 + ph <= innerMaxY + 1 ? py + 1 : py;
      tryPlaceCluster(board, px, jitterY, pw, ph, tallGrassGrid, tallGrassPatches, rng);
    }
    rowIndex++;
  }
}
