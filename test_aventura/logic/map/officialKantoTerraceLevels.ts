/**
 * @file test_aventura/logic/map/officialKantoTerraceLevels.ts
 * @description Reads the terrace level (floor) of every FireRed mountain tile from the official
 * raster's own cliff pieces.
 *
 * FireRed draws each terrace as a closed outline: south faces (one level per face row), west/east
 * walls, and a thin rim along the back. Two plain floor tiles side by side are always the same
 * level, so plateaus are filled whole first and the cliff pieces only say how much one plateau
 * rises over the next. Every massif is anchored the same way: a face standing on open ground is
 * level 0, the plateau above it level 1. The organic filler uses these levels so the engine
 * continues each FireRed terrace at its own floor instead of a flat plateau.
 */

import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_TILE_MATERIAL_CODES
} from '../../data/map/officialKantoTileSemantics.ts';

const GW = OFFICIAL_KANTO_GRID_WIDTH;
const GH = OFFICIAL_KANTO_GRID_HEIGHT;

/** Level stored where the raster says nothing (not mountain, or a piece with no rock around). */
export const TERRACE_LEVEL_NONE = -128 as const;

/** Wall pieces whose own tile is the high side, with the drop on its west. */
const WEST_WALL_TILES: ReadonlySet<number> = new Set([
  11, 12, 15, 23, 34, 89, 445, 474, 475, 500, 659, 824, 1387, 1408, 1412, 1976
]);
/** Wall pieces whose own tile is the high side, with the drop on its east. */
const EAST_WALL_TILES: ReadonlySet<number> = new Set([6, 8, 13, 49, 91, 92, 472, 509, 1444]);
/** South face pieces (and cave mouths set in a face): the tile is one level below the one above. */
const SOUTH_FACE_TILES: ReadonlySet<number> = new Set([
  14, 24, 25, 26, 35, 48, 85, 111, 396, 452, 484, 682, 762, 1983
]);
/** Back rim pieces: the tile is one level above the one north of it. */
const BACK_RIM_TILES: ReadonlySet<number> = new Set([89, 90, 91, 143, 461, 674, 753, 1444]);
/** Rim corners where a wall coming from the north turns into a rim: no step on their own. */
const RIM_CORNER_TILES: ReadonlySet<number> = new Set([159, 167]);
/** Plain plateau floor and its variants (same art as the floor tile). */
const FLOOR_TILES: ReadonlySet<number> = new Set([
  7, 72, 73, 104, 234, 313, 315, 316, 342, 343, 344, 350, 398, 460, 493, 494, 501, 502, 514, 515,
  749, 750, 751, 756, 787, 806, 834, 835, 836, 837, 1130, 1378, 1386, 1388, 1402, 1404, 1407, 1409,
  1413, 1462, 1473, 1479, 1600, 1603, 1663, 1664, 1699, 1700, 1701, 1703, 1704, 1729, 1730, 1739,
  1748, 1749, 1750, 1942
]);

/** Passes that spread a level onto pieces drawn over the rock (buildings, signs, doors). */
const UNKNOWN_FILL_PASSES = 12 as const;
/** Neighbour order of the reading: east, west, south, north. */
const NEIGHBOR_STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];

export interface TerraceLevelInput {
  readonly tileIds: Uint16Array;
  readonly materials: Uint8Array;
}

export interface TerraceLevelResult {
  /** Row-major level per world tile, `TERRACE_LEVEL_NONE` where the raster says nothing. */
  readonly levels: Int8Array;
  /** Adjacent tile pairs whose cliff pieces disagree with the levels read (art ambiguities). */
  readonly contradictions: number;
}

function isCliffPiece(tile: number): boolean {
  return (
    WEST_WALL_TILES.has(tile) ||
    EAST_WALL_TILES.has(tile) ||
    SOUTH_FACE_TILES.has(tile) ||
    BACK_RIM_TILES.has(tile) ||
    RIM_CORNER_TILES.has(tile) ||
    FLOOR_TILES.has(tile)
  );
}

/** Level of the east tile minus the level of the west tile. */
function horizontalStep(westTile: number, eastTile: number): number {
  let step = 0;
  if (WEST_WALL_TILES.has(eastTile)) step += 1;
  if (EAST_WALL_TILES.has(westTile)) step -= 1;
  return step;
}

/** Level of the south tile minus the level of the north tile; `null` when the pieces do not say. */
function verticalStep(northTile: number, southTile: number): number | null {
  // A rim (or rim corner) right under the end of a wall: the neighbours along the rim decide.
  const underWallEnd = WEST_WALL_TILES.has(northTile) || EAST_WALL_TILES.has(northTile);
  if (underWallEnd && (BACK_RIM_TILES.has(southTile) || RIM_CORNER_TILES.has(southTile))) {
    return null;
  }
  let step = 0;
  if (SOUTH_FACE_TILES.has(southTile)) step -= 1;
  if (BACK_RIM_TILES.has(southTile)) step += 1;
  return step;
}

/** Reads the terrace level of every FireRed mountain tile (see the file description). */
export function readOfficialTerraceLevels(input: TerraceLevelInput): TerraceLevelResult {
  const total = OFFICIAL_KANTO_TOTAL_TILES;
  const mountain = new Uint8Array(total);
  const known = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (input.materials[i] !== OFFICIAL_TILE_MATERIAL_CODES.mountain) continue;
    mountain[i] = 1;
    known[i] = isCliffPiece(input.tileIds[i]!) ? 1 : 0;
  }
  /** Level step from tile `from` to its neighbour `to` (`null` = the pieces do not say). */
  const stepBetween = (from: number, to: number): number | null => {
    if (known[from] !== 1 || known[to] !== 1) return null;
    const a = input.tileIds[from]!;
    const b = input.tileIds[to]!;
    if (to === from + 1) return horizontalStep(a, b);
    if (to === from - 1) return -horizontalStep(b, a);
    if (to === from + GW) return verticalStep(a, b);
    const up = verticalStep(b, a);
    return up === null ? null : -up;
  };

  const raw = new Int32Array(total);
  const visited = new Uint8Array(total);
  const levels = new Int8Array(total).fill(TERRACE_LEVEL_NONE);
  const deque = new Int32Array(total * 2 + 2);
  let contradictions = 0;

  for (let start = 0; start < total; start++) {
    if (known[start] !== 1 || visited[start] === 1) continue;
    const cells: number[] = [];
    contradictions += floodMassif({ start, raw, visited, deque, mountain, stepBetween }, cells);
    const base = resolveMassifBase(cells, raw, mountain, input.tileIds);
    for (const idx of cells) levels[idx] = raw[idx]! - base;
  }

  fillPiecesDrawnOverRock(levels, mountain, known);
  // Every disagreeing pair is met from both of its tiles.
  return { levels, contradictions: contradictions / 2 };
}

interface MassifFlood {
  readonly start: number;
  readonly raw: Int32Array;
  readonly visited: Uint8Array;
  /** Double-ended queue storage (`2 * total + 2` slots, both ends start in the middle). */
  readonly deque: Int32Array;
  readonly mountain: Uint8Array;
  readonly stepBetween: (from: number, to: number) => number | null;
}

/**
 * Gives every tile of the massif holding `start` a raw level relative to it, appends them to
 * `cells`, and returns how many times a cliff piece disagreed with a level already read. Flat
 * neighbours go to the front of the queue so a plateau is filled whole before any wall is
 * crossed: an ambiguous wall then never invents a step across a floor.
 */
function floodMassif(flood: MassifFlood, cells: number[]): number {
  const { raw, visited, deque, mountain } = flood;
  const middle = Math.floor(deque.length / 2);
  let head = middle;
  let tail = middle;
  let disagreements = 0;
  deque[tail++] = flood.start;
  visited[flood.start] = 1;
  raw[flood.start] = 0;
  cells.push(flood.start);
  while (head < tail) {
    const idx = deque[head++]!;
    const x = idx % GW;
    const y = Math.floor(idx / GW);
    for (const [dx, dy] of NEIGHBOR_STEPS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const n = ny * GW + nx;
      const step = mountain[n] === 1 ? flood.stepBetween(idx, n) : null;
      if (step === null) continue;
      const value = raw[idx]! + step;
      if (visited[n] === 1) {
        if (raw[n] !== value) disagreements++;
        continue;
      }
      visited[n] = 1;
      raw[n] = value;
      cells.push(n);
      if (step === 0) deque[--head] = n;
      else deque[tail++] = n;
    }
  }
  return disagreements;
}

/**
 * Raw level that becomes level 0 for one massif: the level of its faces standing on open ground
 * (most common one). A massif with no such face starts at level 1 (or 0 when its lowest tiles are
 * all faces).
 */
function resolveMassifBase(
  cells: readonly number[],
  raw: Int32Array,
  mountain: Uint8Array,
  tileIds: Uint16Array
): number {
  const groundFaces = new Map<number, number>();
  let lowest = Number.POSITIVE_INFINITY;
  for (const idx of cells) {
    lowest = Math.min(lowest, raw[idx]!);
    if (!SOUTH_FACE_TILES.has(tileIds[idx]!)) continue;
    const south = idx + GW;
    if (south < mountain.length && mountain[south] === 1) continue;
    groundFaces.set(raw[idx]!, (groundFaces.get(raw[idx]!) ?? 0) + 1);
  }
  if (groundFaces.size > 0) {
    let best = 0;
    let bestCount = 0;
    for (const [level, count] of groundFaces) {
      if (count > bestCount) {
        best = level;
        bestCount = count;
      }
    }
    return best;
  }
  const lowestAreFaces = cells.every(
    (idx) => raw[idx] !== lowest || SOUTH_FACE_TILES.has(tileIds[idx]!)
  );
  return lowestAreFaces ? lowest : lowest - 1;
}

/** Pieces drawn over the rock take the most common level of the rock (or filled piece) beside. */
function fillPiecesDrawnOverRock(levels: Int8Array, mountain: Uint8Array, known: Uint8Array): void {
  for (let pass = 0; pass < UNKNOWN_FILL_PASSES; pass++) {
    const pending: number[] = [];
    for (let i = 0; i < levels.length; i++) {
      if (mountain[i] === 1 && known[i] !== 1 && levels[i] === TERRACE_LEVEL_NONE) pending.push(i);
    }
    if (pending.length === 0) return;
    for (const idx of pending) {
      const level = mostCommonNeighborLevel(levels, mountain, idx);
      if (level !== null) levels[idx] = level;
    }
  }
}

function mostCommonNeighborLevel(
  levels: Int8Array,
  mountain: Uint8Array,
  idx: number
): number | null {
  const x = idx % GW;
  const y = Math.floor(idx / GW);
  const counts = new Map<number, number>();
  for (const [dx, dy] of NEIGHBOR_STEPS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
    const n = ny * GW + nx;
    if (mountain[n] !== 1 || levels[n] === TERRACE_LEVEL_NONE) continue;
    counts.set(levels[n]!, (counts.get(levels[n]!) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestCount = 0;
  for (const [level, count] of counts) {
    if (count > bestCount) {
      best = level;
      bestCount = count;
    }
  }
  return best;
}

/** How far (tiles) a cliff piece tells the level of the open land around it. */
const LAND_LEVEL_REACH_TILES = 24 as const;

/**
 * Level a cliff piece gives the land tile beside it (`dx`,`dy` from the piece to the land), or
 * `null` when the piece does not say: land south of any piece shares its level, land behind a
 * back rim or outside a wall is one lower, land right above a face is the terrace the face holds.
 */
function landLevelBesidePiece(tile: number, level: number, dx: number, dy: number): number | null {
  if (dy === 1) return level;
  if (dy === -1) {
    if (BACK_RIM_TILES.has(tile)) return level - 1;
    return SOUTH_FACE_TILES.has(tile) ? level + 1 : level;
  }
  if (SOUTH_FACE_TILES.has(tile)) return null;
  const outerWall = dx === -1 ? WEST_WALL_TILES : EAST_WALL_TILES;
  return outerWall.has(tile) ? level - 1 : level;
}

/**
 * Level of the FireRed land that is not rock (grass, forest, man-made): terraces such as the
 * Indigo Plateau are grass standing on a cliff. Each land tile takes the level the nearest cliff
 * piece gives it, up to `LAND_LEVEL_REACH_TILES` away; water and land far from any cliff stay
 * `TERRACE_LEVEL_NONE`.
 */
export function readOfficialLandLevels(input: TerraceLevelInput, rockLevels: Int8Array): Int8Array {
  const total = OFFICIAL_KANTO_TOTAL_TILES;
  const isLand = (idx: number): boolean =>
    input.materials[idx] !== OFFICIAL_TILE_MATERIAL_CODES.mountain &&
    input.materials[idx] !== OFFICIAL_TILE_MATERIAL_CODES.water;
  const votes = new Map<number, number[]>();
  for (let idx = 0; idx < total; idx++) {
    if (rockLevels[idx] === TERRACE_LEVEL_NONE) continue;
    const x = idx % GW;
    const y = Math.floor(idx / GW);
    for (const [dx, dy] of NEIGHBOR_STEPS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || !isLand(ny * GW + nx)) continue;
      const level = landLevelBesidePiece(input.tileIds[idx]!, rockLevels[idx]!, dx, dy);
      if (level === null) continue;
      const list = votes.get(ny * GW + nx) ?? [];
      list.push(level);
      votes.set(ny * GW + nx, list);
    }
  }
  const levels = new Int8Array(total).fill(TERRACE_LEVEL_NONE);
  const dist = new Uint8Array(total);
  const queue = new Int32Array(total);
  let tail = 0;
  for (const [idx, list] of votes) {
    levels[idx] = mostCommonLevel(list);
    queue[tail++] = idx;
  }
  for (let head = 0; head < tail; head++) {
    const idx = queue[head]!;
    if (dist[idx]! >= LAND_LEVEL_REACH_TILES) continue;
    const x = idx % GW;
    const y = Math.floor(idx / GW);
    for (const [dx, dy] of NEIGHBOR_STEPS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const n = ny * GW + nx;
      if (!isLand(n) || levels[n] !== TERRACE_LEVEL_NONE) continue;
      levels[n] = levels[idx]!;
      dist[n] = dist[idx]! + 1;
      queue[tail++] = n;
    }
  }
  return levels;
}

function mostCommonLevel(list: readonly number[]): number {
  const counts = new Map<number, number>();
  let best = list[0]!;
  let bestCount = 0;
  for (const level of list) {
    const count = (counts.get(level) ?? 0) + 1;
    counts.set(level, count);
    if (count > bestCount) {
      best = level;
      bestCount = count;
    }
  }
  return best;
}
