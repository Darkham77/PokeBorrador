/**
 * test_aventura/logic/map/officialKantoStitchMask.ts
 *
 * Decides which official FireRed filler tiles the continent engine regenerates ("erases"): every
 * non-playable filler tile of an erasable material at least `STITCH_KEEP_BAND_TILES` away from
 * anything playable, any structure and the world frame. The engine redraws the whole filler,
 * including mountain silhouettes and forest shapes, continuing from the kept ring:
 *   1. The ring keeps play and its surroundings verbatim.
 *   2. Seam rule: the cut moves outward (anywhere: near play, the world frame or kept pockets) so the kept tiles touching
 *      it are plain fill tiles (plateau, dense forest, plain grass), never a cliff edge or tree half.
 *   3. Thin fingers and small pockets are not erased.
 *
 * Pure and deterministic; world space (410x400). Visual only.
 */

import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_TILE_MATERIAL_CODES,
  OFFICIAL_TILE_SEMANTIC_CODES
} from '../../data/map/officialKantoTileSemantics.ts';

const GW = OFFICIAL_KANTO_GRID_WIDTH;
const GH = OFFICIAL_KANTO_GRID_HEIGHT;

/** Original tiles always kept around anything playable, any structure and the world frame. */
export const STITCH_KEEP_BAND_TILES = 6 as const;
const MIN_ERASE_COMPONENT_TILES = 64;
/**
 * Away from cliffs (forest edges, shore pieces), the cut moves at most this far from where it
 * started: those are continued piece by piece, and a bound keeps the cut from following a whole
 * coastline. A cut cliff always moves it, without bound.
 */
const SEAM_MAX_SHIFT_TILES = 6;
/** Erased filler keeps this clearance from non-erasable materials (water: later coast stage). */
const STITCH_OTHER_CLEARANCE_TILES = 3;
const SEAM_FIX_MAX_PASSES = 64;
/** A tile counts as plain fill when at least this share as frequent as its material's top tile. */
const FILL_TILE_SHARE = 0.5;

export interface StitchZone {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** The whole official world. */
export const STITCH_WORLD_ZONE: StitchZone = { minX: 0, minY: 0, maxX: GW - 1, maxY: GH - 1 };

export interface StitchMaskInput {
  readonly gridBytes: Uint8Array;
  readonly materials: Uint8Array;
  readonly tileIds: Uint16Array;
  /** World-space mask of buildings, gatehouses, caves and landmarks (already padded). */
  readonly structureMask: Uint8Array;
  /** Material codes the engine may repaint. */
  readonly erasableMaterials: ReadonlySet<number>;
  readonly zone: StitchZone;
  /**
   * Keep the band along the world frame (default). Off when the engine continues the land past
   * the frame, so the frame is cut like any other filler.
   */
  readonly keepWorldFrame?: boolean;
}

const MOORE: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1]
];

const VON_NEUMANN: readonly (readonly [number, number])[] = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1]
];

function bfsDistance(
  sourceMask: Uint8Array,
  width: number,
  height: number,
  maxRadius: number,
  offsets: readonly (readonly [number, number])[]
): Uint16Array {
  const total = width * height;
  const dist = new Uint16Array(total).fill(maxRadius + 1);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < total; i++) {
    if (sourceMask[i] === 1) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++]!;
    const next = dist[i]! + 1;
    if (next > maxRadius) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    for (const [dx, dy] of offsets) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (dist[j]! <= next) continue;
      dist[j] = next;
      queue[tail++] = j;
    }
  }
  return dist;
}

/** 4-neighbour (Manhattan) BFS distance from `sourceMask`, capped at `maxRadius + 1` (unreached). */
export function computeGridBfsDistance(
  sourceMask: Uint8Array,
  width: number,
  height: number,
  maxRadius: number
): Uint16Array {
  return bfsDistance(sourceMask, width, height, maxRadius, VON_NEUMANN);
}

/**
 * 8-neighbour (Chebyshev) BFS distance: its iso-lines run parallel to the source edges with
 * square corners, the shape of FireRed terraces (Manhattan iso-lines give diagonal staircases).
 */
export function computeGridChebyshevDistance(
  sourceMask: Uint8Array,
  width: number,
  height: number,
  maxRadius: number
): Uint16Array {
  return bfsDistance(sourceMask, width, height, maxRadius, MOORE);
}

function dilateChebyshev(mask: Uint8Array, radius: number): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] !== 1) continue;
    const x = i % GW;
    const y = Math.floor(i / GW);
    for (let ny = Math.max(0, y - radius); ny <= Math.min(GH - 1, y + radius); ny++) {
      out.fill(1, ny * GW + Math.max(0, x - radius), ny * GW + Math.min(GW - 1, x + radius) + 1);
    }
  }
  return out;
}

/**
 * Plain fill tiles per material: every tile at least `FILL_TILE_SHARE` as frequent as the
 * material's most frequent tile (mountain plateau; the 4 tiles of the dense forest pattern).
 */
function resolveFillTiles(
  materials: Uint8Array,
  tileIds: Uint16Array
): ReadonlyMap<number, ReadonlySet<number>> {
  const counts = new Map<number, Map<number, number>>();
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    const m = materials[i]!;
    let perTile = counts.get(m);
    if (!perTile) {
      perTile = new Map<number, number>();
      counts.set(m, perTile);
    }
    perTile.set(tileIds[i]!, (perTile.get(tileIds[i]!) ?? 0) + 1);
  }
  const fill = new Map<number, ReadonlySet<number>>();
  for (const [m, perTile] of counts) {
    const top = Math.max(...perTile.values());
    const tiles = new Set<number>();
    for (const [tile, count] of perTile) if (count >= top * FILL_TILE_SHARE) tiles.add(tile);
    fill.set(m, tiles);
  }
  return fill;
}

/** Chebyshev distance from anything playable or structural (capped at the keep band). */
function computeKeepDistance(input: StitchMaskInput): Uint16Array {
  const keep = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    const code = input.gridBytes[i]!;
    const playable =
      code !== OFFICIAL_TILE_SEMANTIC_CODES.solid &&
      code !== OFFICIAL_TILE_SEMANTIC_CODES.deep_water;
    if (playable || input.structureMask[i] === 1) keep[i] = 1;
  }
  return computeGridChebyshevDistance(keep, GW, GH, STITCH_KEEP_BAND_TILES);
}

function buildCandidates(input: StitchMaskInput, keepDist: Uint16Array): Uint8Array {
  const { materials, erasableMaterials, zone } = input;
  const frameBand = input.keepWorldFrame === false ? 0 : STITCH_KEEP_BAND_TILES;
  const other = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (!erasableMaterials.has(materials[i]!)) other[i] = 1;
  }
  const nearOther = dilateChebyshev(other, STITCH_OTHER_CLEARANCE_TILES);
  const candidates = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let y = zone.minY; y <= zone.maxY; y++) {
    for (let x = zone.minX; x <= zone.maxX; x++) {
      const i = y * GW + x;
      const frameDist = Math.min(x, y, GW - 1 - x, GH - 1 - y);
      if (frameDist < frameBand || keepDist[i]! < STITCH_KEEP_BAND_TILES) continue;
      if (nearOther[i] !== 1) candidates[i] = 1;
    }
  }
  return candidates;
}

/**
 * Moves the cut outward until every kept tile touching the erased region is a plain fill tile of
 * its own material (plateau, dense forest, plain grass), so the engine continues simple ground
 * instead of cutting a cliff or a tree. This applies everywhere (next to play, along the world
 * frame, around kept pockets), up to `SEAM_MAX_SHIFT_TILES` from where the cut started.
 */
function enforceFillSeam(
  erase: Uint8Array,
  input: StitchMaskInput,
  fillTiles: ReadonlyMap<number, ReadonlySet<number>>
): void {
  const { materials, tileIds } = input;
  const startKept = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) startKept[i] = erase[i] === 1 ? 0 : 1;
  const shift = computeGridChebyshevDistance(startKept, GW, GH, SEAM_MAX_SHIFT_TILES + 1);
  for (let pass = 0; pass < SEAM_FIX_MAX_PASSES; pass++) {
    let changed = 0;
    for (let j = 0; j < OFFICIAL_KANTO_TOTAL_TILES; j++) {
      if (erase[j] !== 1) continue;
      const bounded = shift[j]! > SEAM_MAX_SHIFT_TILES;
      const x = j % GW;
      const y = Math.floor(j / GW);
      for (const [dx, dy] of MOORE) {
        const i = (y + dy) * GW + x + dx;
        if (erase[i] === 1 || fillTiles.get(materials[i]!)?.has(tileIds[i]!)) continue;
        // Forest edges and shores are continued piece by piece (forest stitch, engine shore);
        // only an official cliff has no engine continuation, so it always moves the cut.
        if (bounded && materials[i] !== OFFICIAL_TILE_MATERIAL_CODES.mountain) continue;
        erase[j] = 0;
        changed++;
        break;
      }
    }
    if (changed === 0) return;
  }
}

/** Morphological opening (erode then dilate by 1) so the erased region has no 1-2 tile fingers. */
function openMask(erase: Uint8Array): void {
  const kept = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) kept[i] = erase[i] === 1 ? 0 : 1;
  const eroded = dilateChebyshev(kept, 1);
  const core = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) core[i] = eroded[i] === 1 ? 0 : 1;
  const opened = dilateChebyshev(core, 1);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (opened[i] !== 1) erase[i] = 0;
  }
}

function dropSmallComponents(erase: Uint8Array): void {
  const seen = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  const stack = new Int32Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let start = 0; start < OFFICIAL_KANTO_TOTAL_TILES; start++) {
    if (erase[start] !== 1 || seen[start] === 1) continue;
    const component: number[] = [];
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top > 0) {
      const i = stack[--top]!;
      component.push(i);
      const x = i % GW;
      const y = Math.floor(i / GW);
      for (const [dx, dy] of MOORE) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        const j = ny * GW + nx;
        if (erase[j] !== 1 || seen[j] === 1) continue;
        seen[j] = 1;
        stack[top++] = j;
      }
    }
    if (component.length < MIN_ERASE_COMPONENT_TILES) for (const i of component) erase[i] = 0;
  }
}

/** World-space mask (1 = the engine repaints this tile; 0 = the original FireRed tile stays). */
export function buildStitchEraseMask(input: StitchMaskInput): Uint8Array {
  for (const layer of [input.gridBytes, input.materials, input.tileIds, input.structureMask]) {
    if (layer.length !== OFFICIAL_KANTO_TOTAL_TILES) {
      throw new Error(
        `[OfficialKantoStitchMask] Expected ${OFFICIAL_KANTO_TOTAL_TILES}-tile world layers, got ${layer.length}`
      );
    }
  }
  const fillTiles = resolveFillTiles(input.materials, input.tileIds);
  const keepDist = computeKeepDistance(input);
  const erase = buildCandidates(input, keepDist);
  enforceFillSeam(erase, input, fillTiles);
  openMask(erase);
  enforceFillSeam(erase, input, fillTiles);
  dropSmallComponents(erase);
  return erase;
}
