/**
 * test_aventura/logic/map/officialKantoFillerLayout.ts
 *
 * Decides what the regenerated filler is made of (mountain, forest, grass or water), continuing
 * the kept ring. Water follows the official coastline shifted by low-frequency noise (bays and
 * headlands, same land/sea balance). On land, every kept land tile on the cut seeds its own
 * material, which grows inward along noisy costs (organic, never square borders). The grown field
 * is then smoothed away from the seam, mountains are squared to 2x2 blocks, and forests keep a
 * grass gap from mountains so trees never touch a cliff.
 *
 * Pure and deterministic; world space (410x400). Visual only.
 */

import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_TILE_MATERIAL_CODES
} from '../../data/map/officialKantoTileSemantics.ts';
import { computeGridBfsDistance, computeGridChebyshevDistance } from './officialKantoStitchMask.ts';

const GW = OFFICIAL_KANTO_GRID_WIDTH;
const GH = OFFICIAL_KANTO_GRID_HEIGHT;
const {
  mountain: MOUNTAIN,
  forest: FOREST,
  grass: GRASS,
  water: WATER
} = OFFICIAL_TILE_MATERIAL_CODES;

/** Extra step cost from noise: borders between grown materials wander instead of running straight. */
const NOISE_STEP_COST = 6;
/** Tiles next to the seam keep the seeded material (continuity with the kept ring). */
const SEAM_LOCK_TILES = 2;
const SMOOTH_RADIUS = 2;
const SMOOTH_PASSES = 3;
/** Grass gap between forests and mountains (trees never touch a cliff). */
const MOUNTAIN_FOREST_GAP_TILES = 2;
const LAYOUT_MATERIALS: readonly number[] = [MOUNTAIN, FOREST, GRASS, WATER];
/** The regenerated coast moves up to this many tiles inland or seaward from the official one. */
const COAST_SHIFT_TILES = 7;
/** Within this distance of the kept ring the official land/water class stays (room for shores). */
const COAST_SEAM_LOCK_TILES = 4;
/**
 * Official land does not turn into water this close to a kept forest: room for the forest's
 * closing band, a grass gap and the engine's own shore (forest-to-water pieces cannot be
 * continued). Official water may stay water there.
 */
const COAST_LAND_BUFFER_TILES = 5;
/** Offset decorrelating the default coast noise from the landscape noise. */
const COAST_NOISE_OFFSET = 977;
/** Seam influence depth, in growth cost (each tile costs 1..1+NOISE_STEP_COST). */
const SEAM_INFLUENCE_MIN_COST = 12;
const SEAM_INFLUENCE_SPAN_COST = 20;
/** Landscape noise levels: mountains above, meadows in between, woods below. */
const LANDSCAPE_MOUNTAIN_LEVEL = 0.6;
const LANDSCAPE_MEADOW_LEVEL = 0.45;
/** Regenerated mountains are decided per 2x2 block (the forest tree lattice size). */
const MOUNTAIN_BLOCK_TILES = 2;
/** Mountain runs and gaps are at least this many blocks wide (no one-block fingers or notches). */
const MOUNTAIN_MIN_WIDTH_BLOCKS = 2;
/** Smaller interior regions are stray pockets and merge into their surroundings. */
const MIN_REGION_TILES = 80;

export interface FillerLayoutInput {
  /** Official material per world tile. */
  readonly materials: Uint8Array;
  /** World-space erase mask from `buildStitchEraseMask`. */
  readonly erase: Uint8Array;
  /** Layout noise in [0, 1] per world tile (wandering borders, seam influence depth). */
  readonly noise: (x: number, y: number) => number;
  /** Low-frequency landscape noise in [0, 1]: decides the free interior beyond the seam influence. */
  readonly landscapeNoise: (x: number, y: number) => number;
  /**
   * Low-frequency coast noise in [0, 1]: shifts the official coastline inland or seaward (bays and
   * headlands). Defaults to the landscape noise sampled elsewhere.
   */
  readonly coastNoise?: (x: number, y: number) => number;
}

function toLayoutMaterial(material: number): number {
  return material === MOUNTAIN || material === FOREST || material === WATER ? material : GRASS;
}

/**
 * Regenerated water: the official coastline shifted by low-frequency noise, up to
 * `COAST_SHIFT_TILES` inland or seaward, so coasts get bays and headlands while the land/sea
 * balance stays FireRed's. Next to the seam the official class is kept (the coast meets the ring).
 */
function resolveRegeneratedWater(input: FillerLayoutInput, seamDist: Uint16Array): Uint8Array {
  const cap = COAST_SHIFT_TILES + 1;
  const isWater = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  const isLand = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    isWater[i] = input.materials[i] === WATER ? 1 : 0;
    isLand[i] = 1 - isWater[i]!;
  }
  // Octagonal distance (mean of Chebyshev and Manhattan): neither square nor diamond iso-lines.
  const roundDistance = (source: Uint8Array): Float32Array => {
    const a = computeGridChebyshevDistance(source, GW, GH, cap);
    const b = computeGridBfsDistance(source, GW, GH, cap);
    const d = new Float32Array(OFFICIAL_KANTO_TOTAL_TILES);
    for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) d[i] = (a[i]! + b[i]!) / 2;
    return d;
  };
  const toLand = roundDistance(isLand);
  const toWater = roundDistance(isWater);
  const keptForest = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    keptForest[i] = input.erase[i] !== 1 && input.materials[i] === FOREST ? 1 : 0;
  }
  const toKeptForest = computeGridChebyshevDistance(keptForest, GW, GH, COAST_LAND_BUFFER_TILES);
  const coastNoise =
    input.coastNoise ??
    ((x: number, y: number): number =>
      input.landscapeNoise(y + COAST_NOISE_OFFSET, x + COAST_NOISE_OFFSET));
  const water = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (input.erase[i] !== 1) continue;
    if (seamDist[i]! <= COAST_SEAM_LOCK_TILES) {
      water[i] = isWater[i]!;
      continue;
    }
    const signed = isWater[i] === 1 ? toLand[i]! : -toWater[i]!;
    const shift = (coastNoise(i % GW, Math.floor(i / GW)) - 0.5) * 2 * COAST_SHIFT_TILES;
    water[i] = signed + shift > 0 ? 1 : 0;
  }
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (isLand[i] === 1 && toKeptForest[i]! < COAST_LAND_BUFFER_TILES) water[i] = 0;
  }
  return water;
}

/** Multi-source Dijkstra (bucket queue) from the kept tiles on the cut, carrying their material. */
function growFromSeam(input: FillerLayoutInput, layout: Uint8Array, water: Uint8Array): Int32Array {
  const { erase } = input;
  const dist = new Int32Array(OFFICIAL_KANTO_TOTAL_TILES).fill(-1);
  const buckets: number[][] = [[]];
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    // Land grows from land seeds only; regenerated water is decided by the shifted coastline.
    if (erase[i] === 1 || layout[i] === WATER) continue;
    const x = i % GW;
    const y = Math.floor(i / GW);
    let onCut = false;
    const neighborCount = 9 as const;
    for (let k = 0; k < neighborCount && !onCut; k++) {
      const nx = x + (k % 3) - 1;
      const ny = y + Math.floor(k / 3) - 1;
      onCut = nx >= 0 && ny >= 0 && nx < GW && ny < GH && erase[ny * GW + nx] === 1;
    }
    if (!onCut) continue;
    dist[i] = 0;
    buckets[0]!.push(i);
  }
  for (let cost = 0; cost < buckets.length; cost++) {
    const bucket = buckets[cost] ?? [];
    for (const i of bucket) {
      if (dist[i] !== cost) continue;
      const x = i % GW;
      const y = Math.floor(i / GW);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        const j = ny * GW + nx;
        if (erase[j] !== 1 || water[j] === 1) continue;
        const next = cost + 1 + Math.floor(input.noise(nx, ny) * NOISE_STEP_COST);
        if (dist[j] !== -1 && dist[j]! <= next) continue;
        dist[j] = next;
        layout[j] = layout[i]!;
        (buckets[next] ??= []).push(j);
      }
    }
  }
  return dist;
}

/** Free interior material from the landscape noise (mountain ranges, meadows, woods). */
function resolveLandscapeMaterial(n: number): number {
  if (n >= LANDSCAPE_MOUNTAIN_LEVEL) return MOUNTAIN;
  if (n >= LANDSCAPE_MEADOW_LEVEL) return GRASS;
  return FOREST;
}

/**
 * Beyond a noisy influence depth the seam stops dictating: the landscape noise takes over, so the
 * filler grows its own ranges, meadows and woods instead of repeating the kept ring's material.
 */
function applyFreeInterior(
  input: FillerLayoutInput,
  layout: Uint8Array,
  cost: Int32Array,
  water: Uint8Array
): void {
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (input.erase[i] !== 1 || water[i] === 1) continue;
    const x = i % GW;
    const y = Math.floor(i / GW);
    const depth = SEAM_INFLUENCE_MIN_COST + input.noise(y, x) * SEAM_INFLUENCE_SPAN_COST;
    if (cost[i]! < depth) continue;
    layout[i] = resolveLandscapeMaterial(input.landscapeNoise(x, y));
  }
}

/** Majority filter over erased tiles away from the seam (rounds off thin fingers and specks). */
function smoothLayout(erase: Uint8Array, layout: Uint8Array, seamDist: Uint16Array): void {
  const votes = new Map<number, number>();
  for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
    const source = layout.slice();
    for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
      if (erase[i] !== 1 || seamDist[i]! <= SEAM_LOCK_TILES) continue;
      const x = i % GW;
      const y = Math.floor(i / GW);
      votes.clear();
      for (let ny = y - SMOOTH_RADIUS; ny <= y + SMOOTH_RADIUS; ny++) {
        // Erased tiles sit at least STITCH_KEEP_BAND_TILES (> SMOOTH_RADIUS) inside the world frame.
        for (let nx = x - SMOOTH_RADIUS; nx <= x + SMOOTH_RADIUS; nx++) {
          const m = source[ny * GW + nx]!;
          votes.set(m, (votes.get(m) ?? 0) + 1);
        }
      }
      let best = source[i]!;
      let bestVotes = votes.get(best) ?? 0;
      for (const m of LAYOUT_MATERIALS) {
        if ((votes.get(m) ?? 0) > bestVotes) {
          best = m;
          bestVotes = votes.get(m)!;
        }
      }
      layout[i] = best;
    }
  }
}

/**
 * Regions smaller than `MIN_REGION_TILES` that do not touch the seam (stray pockets such as a
 * forest pit inside a mountain) take the material that surrounds them.
 */
function mergeSmallRegions(erase: Uint8Array, layout: Uint8Array, seamDist: Uint16Array): void {
  const seen = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let start = 0; start < OFFICIAL_KANTO_TOTAL_TILES; start++) {
    if (erase[start] !== 1 || seen[start] === 1) continue;
    const material = layout[start]!;
    const region: number[] = [];
    const border = new Map<number, number>();
    let touchesSeam = false;
    const stack = [start];
    seen[start] = 1;
    while (stack.length > 0) {
      const i = stack.pop()!;
      region.push(i);
      touchesSeam ||= seamDist[i]! <= SEAM_LOCK_TILES;
      for (const j of [i - 1, i + 1, i - GW, i + GW]) {
        if (layout[j] !== material || erase[j] !== 1) {
          border.set(layout[j]!, (border.get(layout[j]!) ?? 0) + 1);
          continue;
        }
        if (seen[j] === 1) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    if (touchesSeam || region.length >= MIN_REGION_TILES) continue;
    let fill = material;
    let fillCount = 0;
    for (const [m, count] of border) {
      if (count > fillCount && LAYOUT_MATERIALS.includes(m)) {
        fill = m;
        fillCount = count;
      }
    }
    for (const i of region) layout[i] = fill;
  }
}

/**
 * Mountain footprint on a 2x2 block grid: each free block (all four tiles erased, away from the
 * seam) is mountain or not as a whole, then one-block fingers and notches are removed (opening
 * and closing with a 2x2-block square). Outlines run straight and step at least two tiles at a
 * time, like FireRed's own mountains, and line up with the forest blocks next to them.
 */
function regularizeMountainBlocks(
  erase: Uint8Array,
  layout: Uint8Array,
  seamDist: Uint16Array
): void {
  const B = MOUNTAIN_BLOCK_TILES;
  const BW = Math.floor(GW / B);
  const BH = Math.floor(GH / B);
  const free = new Uint8Array(BW * BH);
  const mountain = new Uint8Array(BW * BH);
  const fallback = new Uint8Array(BW * BH).fill(GRASS);
  for (let by = 0; by < BH; by++) {
    for (let bx = 0; bx < BW; bx++) {
      let erased = 0;
      let mountains = 0;
      let forests = 0;
      for (let k = 0; k < B * B; k++) {
        const i = (by * B + Math.floor(k / B)) * GW + bx * B + (k % B);
        if (erase[i] === 1 && seamDist[i]! > SEAM_LOCK_TILES) erased++;
        if (layout[i] === MOUNTAIN) mountains++;
        if (layout[i] === FOREST) forests++;
      }
      const b = by * BW + bx;
      free[b] = erased === B * B ? 1 : 0;
      mountain[b] = mountains * 2 >= B * B ? 1 : 0;
      if (forests * 2 >= B * B) fallback[b] = FOREST;
    }
  }
  const W2 = MOUNTAIN_MIN_WIDTH_BLOCKS;
  /** Opening of `set` with a W2xW2 square, applied only to free blocks. */
  const open = (set: Uint8Array): Uint8Array => {
    const covered = new Uint8Array(BW * BH);
    for (let by = 0; by + W2 <= BH; by++) {
      for (let bx = 0; bx + W2 <= BW; bx++) {
        let full = true;
        for (let k = 0; k < W2 * W2 && full; k++) {
          full = set[(by + Math.floor(k / W2)) * BW + bx + (k % W2)] === 1;
        }
        if (!full) continue;
        for (let k = 0; k < W2 * W2; k++)
          covered[(by + Math.floor(k / W2)) * BW + bx + (k % W2)] = 1;
      }
    }
    const result = set.slice();
    for (let b = 0; b < BW * BH; b++) if (free[b] === 1) result[b] = covered[b]!;
    return result;
  };
  const opened = open(mountain);
  const inverse = new Uint8Array(BW * BH);
  for (let b = 0; b < BW * BH; b++) inverse[b] = opened[b] === 1 ? 0 : 1;
  const closedInverse = open(inverse);
  for (let by = 0; by < BH; by++) {
    for (let bx = 0; bx < BW; bx++) {
      const b = by * BW + bx;
      if (free[b] !== 1) continue;
      const isMountain = closedInverse[b] === 0;
      for (let k = 0; k < B * B; k++) {
        const i = (by * B + Math.floor(k / B)) * GW + bx * B + (k % B);
        if (isMountain) layout[i] = MOUNTAIN;
        else if (layout[i] === MOUNTAIN) layout[i] = fallback[b]!;
      }
    }
  }
}

function separateForestFromMountain(erase: Uint8Array, layout: Uint8Array): void {
  const mountain = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  // Mountains and water alike: trees never touch a cliff or the shore.
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    mountain[i] = layout[i] === MOUNTAIN || (erase[i] === 1 && layout[i] === WATER) ? 1 : 0;
  }
  const nearMountain = computeGridChebyshevDistance(mountain, GW, GH, MOUNTAIN_FOREST_GAP_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (erase[i] === 1 && layout[i] === FOREST && nearMountain[i]! <= MOUNTAIN_FOREST_GAP_TILES) {
      layout[i] = GRASS;
    }
  }
}

/** World material layout: official materials on kept tiles, grown mountain/forest/grass on erased ones. */
export function synthesizeFillerLayout(input: FillerLayoutInput): Uint8Array {
  for (const layer of [input.materials, input.erase]) {
    if (layer.length !== OFFICIAL_KANTO_TOTAL_TILES) {
      throw new Error(
        `[OfficialKantoFillerLayout] Expected ${OFFICIAL_KANTO_TOTAL_TILES}-tile world layers, got ${layer.length}`
      );
    }
  }
  const layout = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    layout[i] = input.erase[i] === 1 ? GRASS : input.materials[i]!;
  }
  const seeded = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    seeded[i] = input.erase[i] === 1 ? GRASS : toLayoutMaterial(input.materials[i]!);
  }
  const kept = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) kept[i] = input.erase[i] === 1 ? 0 : 1;
  const seamDist = computeGridChebyshevDistance(kept, GW, GH, COAST_SEAM_LOCK_TILES + 1);
  const water = resolveRegeneratedWater(input, seamDist);
  const cost = growFromSeam(input, seeded, water);
  applyFreeInterior(input, seeded, cost, water);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) if (water[i] === 1) seeded[i] = WATER;
  smoothLayout(input.erase, seeded, seamDist);
  mergeSmallRegions(input.erase, seeded, seamDist);
  regularizeMountainBlocks(input.erase, seeded, seamDist);
  separateForestFromMountain(input.erase, seeded);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (input.erase[i] === 1) layout[i] = seeded[i]!;
  }
  return layout;
}
