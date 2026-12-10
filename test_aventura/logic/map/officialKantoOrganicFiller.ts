/**
 * test_aventura/logic/map/officialKantoOrganicFiller.ts
 *
 * PURE DETERMINISTIC STITCHED VISUAL FILLER FOR OFFICIAL 410x400 FIRERED KANTO
 *
 * The original FireRed raster stays verbatim everywhere except the erased filler decided by
 * `officialKantoStitchMask.ts` (non-playable filler far from routes, structures and the frame, cut
 * only through plain fill tiles). The continent engine repaints that region continuing the
 * original landscape from the seam, never mutating gameplay walkability, routes, POIs, NPCs, or
 * progression gates:
 *   0. Padded Ocean Backdrop: synthesis runs on the 410x400 grid surrounded by an
 *      `OFFICIAL_KANTO_OCEAN_MARGIN_TILES` open-ocean margin (open-ocean islets).
 *   1. Stitched mountains: the plateau keeps the original level across the seam (the engine floor
 *      is the identical FireRed plateau tile) and Tier 2..3 terraces rise only deeper inside.
 *   2. Lush Kanto macro-biomes, vegetation and props only on engine-painted tiles.
 *   3. Blended RGBA preview buffers (padded backdrop + cropped 410x400 world) for macro zoom.
 */

import { RGBA_ALPHA_OPAQUE, RGBA_CHANNEL_COUNT } from '../../config/continentWorkerConfig.ts';
import { OFFICIAL_KANTO_METADATA } from '../../data/map/officialKantoMetadata.ts';
import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_TILE_MATERIAL_CODES,
  OFFICIAL_TILE_SEMANTIC_CODES,
  decodeOfficialTileCode,
  type OfficialKantoRasterLayers
} from '../../data/map/officialKantoTileSemantics.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import { compileGeologicalAutotiling } from './geologicalAutotilingEngine.ts';
import {
  synthesizeMacroBiomes,
  type MacroBiome,
  type MacroBiomeResult
} from './macroBiomeSynthesizer.ts';
import { SimplexNoise, createMulberry32, fbm2DNormalized } from './noise/simplexNoise.ts';
import { synthesizeFillerLayout } from './officialKantoFillerLayout.ts';
import { stitchOfficialForests } from './officialKantoForestStitch.ts';
import { synthesizeMarginLand } from './officialKantoMarginLand.ts';
import {
  STITCH_WORLD_ZONE,
  buildStitchEraseMask,
  computeGridBfsDistance,
  computeGridChebyshevDistance
} from './officialKantoStitchMask.ts';
import type { WaterTerrainKind } from './waterAutotileEngine.ts';
import type { TreePlacement, WildernessPropPlacement } from './wildernessVegetationEngine.ts';

/** Open-ocean margin (tiles) synthesized around the 410x400 world so the continent closes on a coast. */
export const OFFICIAL_KANTO_OCEAN_MARGIN_TILES = 36 as const;

const M = OFFICIAL_KANTO_OCEAN_MARGIN_TILES;
const W = OFFICIAL_KANTO_GRID_WIDTH + 2 * M;
const H = OFFICIAL_KANTO_GRID_HEIGHT + 2 * M;
const BACKDROP_TOTAL_TILES = W * H;
const DEFAULT_FILLER_SEED = 151 as const;
const MAX_DIST_SENTINEL = 65535 as const;

const STRUCTURE_PAD_TILES = 2 as const;
const CAVE_PAD_TILES = 3 as const;

const COAST_NOISE_SEED_OFFSET = 211 as const;
const MOUNTAIN_NOISE_SEED_OFFSET = 307 as const;
const FOREST_NOISE_SEED_OFFSET = 409 as const;
const PROP_PRNG_SEED_OFFSET = 521 as const;

/** Engine tree canopies keep this clearance from the closed raster. */
const TREE_RASTER_SETBACK = 0 as const;
const BEACH_NOISE_SCALE = 0.11 as const;
const BEACH_WIDE_THRESHOLD = 0.54 as const;

const MOUNTAIN_TIER_NOISE_SCALE = 0.06 as const;
const MOUNTAIN_TIER_NOISE_AMP = 3.5 as const;
const MOUNTAIN_TIER_NOISE_OFFSET = 97 as const;
/** Minimum depth (tiles from the mountain edge) where Tier 2 / Tier 3 terraces start. */
const MOUNTAIN_TIER_DEPTHS: readonly number[] = [0, 1, 4, 8, 12];
const MOUNTAIN_MAX_TIER = 4 as const;
const MOUNTAIN_UPPER_TIER = 2 as const;

const TREE_CANOPY_W = 2 as const;
const TREE_CANOPY_H = 3 as const;
const SAPLING_SIZE = 1 as const;
/** Trunk rows at the bottom of every tree sprite (base and ground shadow). */
const TREE_TRUNK_ROWS = 2 as const;
const GROVE_NOISE_SCALE = 0.065 as const;
const CLEARING_NOISE_SCALE = 0.032 as const;
const AUTUMN_NOISE_SCALE = 0.075 as const;
const JITTER_NOISE_SCALE = 0.37 as const;
const GROVE_DENSITY_THRESHOLD = 0.36 as const;
const CLEARING_CUTOFF = 0.28 as const;
const FOREST_CLEARING_CUTOFF = 0.16 as const;
const FOREST_CONIFER_THRESHOLD = 0.68 as const;
/** Autumn oaks are a rare accent (Kanto is evergreen), never inside a forest edge. */
const AUTUMN_OAK_THRESHOLD = 0.8 as const;
/**
 * Engine forest within this distance of a kept FireRed forest has no clearings: the dense wall
 * continues as dense woodland instead of opening straight into parkland.
 */
const DENSE_FOREST_BAND_TILES = 8 as const;
/** Engine trees this close to a kept FireRed forest are pines (the FireRed tree); mixed beyond. */
const PINE_EDGE_BAND_TILES = 4 as const;
/** Between the pine band and this distance, pines thin out into the mixed woodland. */
const PINE_FADE_BAND_TILES = 10 as const;
const ISLET_TREE_THRESHOLD = 0.56 as const;
const MOUNTAIN_PINE_SEARCH_RADIUS = 5 as const;
const PROP_FLOWER_THRESHOLD = 0.78 as const;
const PROP_BUSH_THRESHOLD = 0.84 as const;
const PROP_SAPLING_THRESHOLD = 0.88 as const;
const PROP_BOULDER_THRESHOLD = 0.87 as const;
/** Boulders keep at least this distance (Chebyshev) from each other. */
const PROP_BOULDER_SPACING_TILES = 6 as const;
const PROP_BOULDER_ALT_THRESHOLD = 0.9 as const;
const PROP_BOULDER_BROWN_THRESHOLD = 0.94 as const;
const TREE_JITTER_THRESHOLD = 0.25 as const;

const PREFAB_TREE_OAK = 'poke_tree_oak_clean.png' as const;
const PREFAB_TREE_OAK_YELLOW = 'poke_tree_oak_yellow.png' as const;
const PREFAB_TREE_PINE = 'poke_tree_pine_small.png' as const;
const PREFAB_TREE_SAPLING = 'poke_tree_sapling.png' as const;
/** Real sprite size in tiles (96x128 oaks, 64x96 pines): the footprint every tree reserves. */
const FILLER_TREE_SIZES: ReadonlyMap<string, { readonly width: number; readonly height: number }> =
  new Map([
    [PREFAB_TREE_OAK, { width: 3, height: 4 }],
    [PREFAB_TREE_OAK_YELLOW, { width: 3, height: 4 }],
    [PREFAB_TREE_PINE, { width: 2, height: 3 }]
  ]);
const PREFAB_PROP_FLOWER = 'poke_flowers_red.png' as const;
const PREFAB_PROP_BUSH = 'poke_bush_round.png' as const;
const PREFAB_PROP_BOULDER_MOSS_PRIMARY = 'poke_rock_boulder_mossy_1.png' as const;
const PREFAB_PROP_BOULDER_MOSS_ALT = 'poke_rock_boulder_mossy_2.png' as const;
const PREFAB_PROP_BOULDER_BROWN = 'poke_rock_boulder_brown_large.png' as const;

type RgbTriplet = readonly [number, number, number];

const PREVIEW_COLOR_KEYS = [
  'deepWater',
  'shallowWater',
  'sand',
  'meadow',
  'viridian',
  'mint',
  'canopyDark',
  'mountainTier1',
  'mountainTier2',
  'preservedRoad',
  'preservedGrass',
  'preservedBridge',
  'preservedSolid'
] as const;
type PreviewColorKey = (typeof PREVIEW_COLOR_KEYS)[number];

const PREVIEW_COLORS: Readonly<Record<PreviewColorKey, RgbTriplet>> = {
  deepWater: [24, 62, 128],
  shallowWater: [58, 134, 214],
  sand: [232, 212, 152],
  meadow: [116, 194, 108],
  viridian: [74, 150, 80],
  mint: [104, 184, 138],
  canopyDark: [44, 106, 56],
  mountainTier1: [164, 122, 82],
  mountainTier2: [128, 90, 56],
  preservedRoad: [224, 206, 146],
  preservedGrass: [54, 138, 66],
  preservedBridge: [182, 136, 82],
  preservedSolid: [68, 92, 64]
};

/**
 * Padded visual backdrop surrounding the 410x400 world. World tile `(x, y)` sits at backdrop
 * tile `(x + originOffsetTiles, y + originOffsetTiles)`. Purely visual: never read by gameplay.
 */
export interface OfficialKantoVisualBackdrop {
  readonly originOffsetTiles: number;
  readonly continent: ContinentMapResult;
  readonly trees: readonly TreePlacement[];
  readonly props: readonly WildernessPropPlacement[];
  readonly previewBuffer: ArrayBuffer;
  /** World-space official tile index to copy per world tile (`-1` where the engine paints). */
  readonly rasterTileRemap: Int32Array;
}

export interface OfficialKantoOrganicFillerResult {
  readonly seed: number;
  /** World-space (410x400) mask of tiles drawn from the FireRed raster (core region + closure ring). */
  readonly preservationMask: Uint8Array;
  readonly backdrop: OfficialKantoVisualBackdrop;
  /** World-space filler trees/props inside the 410x400 bounds (Y-sorted with NPCs on top of the raster). */
  readonly fillerTrees: readonly TreePlacement[];
  readonly fillerProps: readonly WildernessPropPlacement[];
  /** World-space (410x400) blended RGBA preview. */
  readonly rawPreviewBuffer: ArrayBuffer;
}

function isInBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < W && y < H;
}

/** Marks a world-space rect (translated into backdrop space) expanded by `pad` tiles. */
function markPaddedRect(
  mask: Uint8Array,
  x: number,
  y: number,
  w: number,
  h: number,
  pad: number
): void {
  const minX = Math.max(0, x + M - pad);
  const maxX = Math.min(W - 1, x + M + w - 1 + pad);
  const minY = Math.max(0, y + M - pad);
  const maxY = Math.min(H - 1, y + M + h - 1 + pad);
  for (let cy = minY; cy <= maxY; cy++) {
    const rowOff = cy * W;
    for (let cx = minX; cx <= maxX; cx++) {
      mask[rowOff + cx] = 1;
    }
  }
}

function computeBfsDistanceField(sourceMask: Uint8Array, maxRadius: number): Uint16Array {
  return computeGridBfsDistance(sourceMask, W, H, maxRadius);
}

function computePlayableDistanceField(gridBytes: Uint8Array): Uint16Array {
  const playableMask = new Uint8Array(BACKDROP_TOTAL_TILES);
  const solidCode = OFFICIAL_TILE_SEMANTIC_CODES.solid;
  const deepCode = OFFICIAL_TILE_SEMANTIC_CODES.deep_water;

  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    const code = gridBytes[i]!;
    if (code !== solidCode && code !== deepCode) {
      playableMask[i] = 1;
    }
  }

  return computeBfsDistanceField(playableMask, MAX_DIST_SENTINEL - 1);
}

function buildStructureProtectionMask(): Uint8Array {
  const mask = new Uint8Array(BACKDROP_TOTAL_TILES);
  const meta = OFFICIAL_KANTO_METADATA;

  for (const s of meta.settlements) {
    for (const b of s.buildings) {
      markPaddedRect(mask, b.x, b.y, b.width, b.height, STRUCTURE_PAD_TILES);
    }
  }
  for (const g of meta.gatehouses) {
    markPaddedRect(mask, g.x, g.y, g.width, g.height, STRUCTURE_PAD_TILES);
  }
  for (const p of meta.undergroundPortals) {
    const b = p.building;
    markPaddedRect(mask, b.x, b.y, b.width, b.height, STRUCTURE_PAD_TILES);
  }
  for (const lm of meta.roadsideLandmarks) {
    if (lm.building) {
      const b = lm.building;
      markPaddedRect(mask, b.x, b.y, b.width, b.height, STRUCTURE_PAD_TILES);
    } else {
      markPaddedRect(mask, lm.anchor.x, lm.anchor.y, 1, 1, STRUCTURE_PAD_TILES);
    }
  }
  for (const c of meta.caves) {
    markPaddedRect(mask, c.entry.doorwayX, c.entry.doorwayY, 1, 1, CAVE_PAD_TILES);
    markPaddedRect(mask, c.entry.mouthX, c.entry.mouthY, 1, 1, CAVE_PAD_TILES);
    if (c.exit) {
      markPaddedRect(mask, c.exit.doorwayX, c.exit.doorwayY, 1, 1, CAVE_PAD_TILES);
      markPaddedRect(mask, c.exit.mouthX, c.exit.mouthY, 1, 1, CAVE_PAD_TILES);
    }
  }

  return mask;
}

interface TerrainSynthesisInput {
  readonly gridBytes: Uint8Array;
  /** Final padded materials from `synthesizeContinentMaterialMap`. */
  readonly materials: Uint8Array;
  readonly preservationMask: Uint8Array;
  readonly coastNoise: SimplexNoise;
}

function resolveBaseTerrainKind(input: TerrainSynthesisInput, idx: number): WaterTerrainKind {
  const code = input.gridBytes[idx]!;
  if (input.preservationMask[idx] === 1) {
    if (code === OFFICIAL_TILE_SEMANTIC_CODES.deep_water) return 'water_deep';
    if (
      code === OFFICIAL_TILE_SEMANTIC_CODES.water ||
      code === OFFICIAL_TILE_SEMANTIC_CODES.bridge
    ) {
      return 'water';
    }
    return 'grass';
  }
  if (input.materials[idx] !== OFFICIAL_TILE_MATERIAL_CODES.water) return 'grass';
  // Regenerated water is open sea (surfable water is playable, hence always kept).
  return code === OFFICIAL_TILE_SEMANTIC_CODES.water ? 'water' : 'water_deep';
}

const NARROW_GAP_MAX_PASSES = 4 as const;

function isShoreKind(kind: WaterTerrainKind | undefined): boolean {
  return kind === 'sand' || kind === 'water' || kind === 'water_deep';
}

/**
 * A one-tile grass strip squeezed between beach or water on opposite sides has no shore piece:
 * the autotiler draws it as a broken tongue. Engine grass like that becomes beach.
 */
function closeNarrowGrassGaps(terrain: WaterTerrainKind[][], preservationMask: Uint8Array): void {
  for (let pass = 0; pass < NARROW_GAP_MAX_PASSES; pass++) {
    let changed = 0;
    for (let y = 1; y < H - 1; y++) {
      const row = terrain[y]!;
      for (let x = 1; x < W - 1; x++) {
        if (row[x] !== 'grass' || preservationMask[y * W + x] === 1) continue;
        const squeezedX = isShoreKind(row[x - 1]) && isShoreKind(row[x + 1]);
        const squeezedY = isShoreKind(terrain[y - 1]![x]) && isShoreKind(terrain[y + 1]![x]);
        if (!squeezedX && !squeezedY) continue;
        row[x] = 'sand';
        changed++;
      }
    }
    if (changed === 0) return;
  }
}

function synthesizeTerrainCoastAndWater(input: TerrainSynthesisInput): WaterTerrainKind[][] {
  const { preservationMask, coastNoise } = input;
  const terrain: WaterTerrainKind[][] = [];

  // 1. Material-faithful base terrain (coast already shaped by the continent material map)
  for (let y = 0; y < H; y++) {
    const row: WaterTerrainKind[] = [];
    const rowOff = y * W;
    for (let x = 0; x < W; x++) {
      row.push(resolveBaseTerrainKind(input, rowOff + x));
    }
    terrain.push(row);
  }

  // 2. Paint natural curved sandy beaches along filler land bordering open ocean (`water_deep`)
  const waterMask = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let y = 0; y < H; y++) {
    const row = terrain[y]!;
    const rowOff = y * W;
    for (let x = 0; x < W; x++) {
      if (row[x] === 'water_deep') {
        waterMask[rowOff + x] = 1;
      }
    }
  }
  const distToOcean = computeBfsDistanceField(waterMask, 3);
  for (let y = 0; y < H; y++) {
    const row = terrain[y]!;
    const rowOff = y * W;
    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      if (preservationMask[idx] === 1 || row[x] !== 'grass') continue;
      const dOcean = distToOcean[idx]!;
      // At least two tiles wide: a one-tile strip is cleaned away by the autotiler, leaving dots.
      if (dOcean <= 2) {
        row[x] = 'sand';
      } else if (dOcean === 3) {
        const n = fbm2DNormalized(coastNoise, x, y, { octaves: 2, scale: BEACH_NOISE_SCALE });
        if (n > BEACH_WIDE_THRESHOLD) {
          row[x] = 'sand';
        }
      }
    }
  }

  closeNarrowGrassGaps(terrain, preservationMask);
  return terrain;
}

function dilateMaskChebyshev(sourceMask: Uint8Array, radius: number): Uint8Array {
  // Separable O(W*H) horizontal + vertical box dilation for exact Chebyshev clearance
  const horiz = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let y = 0; y < H; y++) {
    const rowOff = y * W;
    let count = 0;
    for (let x = 0; x <= radius && x < W; x++) {
      count += sourceMask[rowOff + x]!;
    }
    for (let x = 0; x < W; x++) {
      if (count > 0) horiz[rowOff + x] = 1;
      const outX = x - radius;
      if (outX >= 0) count -= sourceMask[rowOff + outX]!;
      const inX = x + radius + 1;
      if (inX < W) count += sourceMask[rowOff + inX]!;
    }
  }

  const out = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let x = 0; x < W; x++) {
    let count = 0;
    for (let y = 0; y <= radius && y < H; y++) {
      count += horiz[y * W + x]!;
    }
    for (let y = 0; y < H; y++) {
      if (count > 0) out[y * W + x] = 1;
      const outY = y - radius;
      if (outY >= 0) count -= horiz[outY * W + x]!;
      const inY = y + radius + 1;
      if (inY < H) count += horiz[inY * W + x]!;
    }
  }
  return out;
}

/**
 * Tier from the depth inside the erased mountain, pushed by low-frequency noise per tier: terraces
 * swell into lobes and pinch into saddles instead of repeating the seam's outline as rings.
 */
function resolveOrganicTier(noise: SimplexNoise, x: number, y: number, depth: number): number {
  let tier = 1;
  for (let t = 2; t <= MOUNTAIN_MAX_TIER; t++) {
    const n = fbm2DNormalized(noise, x + MOUNTAIN_TIER_NOISE_OFFSET * t, y, {
      octaves: 3,
      scale: MOUNTAIN_TIER_NOISE_SCALE
    });
    if (depth + (n - 0.5) * 2 * MOUNTAIN_TIER_NOISE_AMP >= MOUNTAIN_TIER_DEPTHS[t]!) tier = t;
  }
  return tier;
}

/** Caps every cell at one tier above its lowest 8-neighbour (no multi-step sheer drops). */
function enforceSingleStepTerraces(heightmap: number[][]): void {
  for (let tier = MOUNTAIN_MAX_TIER; tier >= 2; tier--) {
    for (let y = 1; y < H - 1; y++) {
      const row = heightmap[y]!;
      for (let x = 1; x < W - 1; x++) {
        if (row[x]! >= tier && hasNeighborBelow(heightmap, x, y, tier - 1)) {
          row[x] = tier - 1;
        }
      }
    }
  }
}

function hasNeighborBelow(
  heightmap: readonly (readonly number[])[],
  x: number,
  y: number,
  tier: number
): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    const nRow = heightmap[y + dy]!;
    for (let dx = -1; dx <= 1; dx++) {
      if (nRow[x + dx]! < tier) return true;
    }
  }
  return false;
}

/**
 * Original filler materials the engine regenerates (everything but man-made tiles). Water is
 * included: surfable water is playable and always kept, so only open sea far from play is redrawn.
 */
const STITCH_ERASABLE_MATERIALS: ReadonlySet<number> = new Set([
  OFFICIAL_TILE_MATERIAL_CODES.mountain,
  OFFICIAL_TILE_MATERIAL_CODES.forest,
  OFFICIAL_TILE_MATERIAL_CODES.grass,
  OFFICIAL_TILE_MATERIAL_CODES.water
]);
const LAYOUT_NOISE_SCALE = 0.09 as const;
const LAYOUT_NOISE_OFFSET = 389 as const;
const LANDSCAPE_NOISE_SCALE = 0.04 as const;
const FOREST_CLEARING_NOISE_SCALE = 0.05 as const;
const FOREST_CLEARING_NOISE_OFFSET = 613 as const;
/** Margin land: coast depth wanders slowly; projection offsets a bit faster. */
const MARGIN_COAST_NOISE_SCALE = 0.035 as const;
const MARGIN_PROJECTION_NOISE_SCALE = 0.06 as const;
const MARGIN_NOISE_OFFSET = 1499 as const;
/** Kept mountain tiles this close to the erased region are raised under the raster (seam plateau). */
const SEAM_PLATEAU_TILES = 2 as const;
/** Erased tiles this close to the seam stay on the original plateau level (Tier 1). */
const SEAM_TIER1_ONLY_TILES = 3 as const;
const STITCH_SEAM_DIST_CAP = 32 as const;

/**
 * Continues the original mountain into the erased region: the plateau stays at the original level
 * across the seam (identical FireRed floor tile on both sides) and higher terraces rise only deeper
 * inside, so every engine cliff is drawn well away from the original tiles.
 */
function synthesizeStitchedMountains(
  erase: Uint8Array,
  materials: Uint8Array,
  mountainNoise: SimplexNoise
): number[][] {
  const heightmap: number[][] = Array.from({ length: H }, () => Array.from({ length: W }, () => 0));
  const kept = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) kept[i] = erase[i] === 1 ? 0 : 1;
  const seamDist = computeGridChebyshevDistance(kept, W, H, STITCH_SEAM_DIST_CAP);
  const distToErase = computeBfsDistanceField(erase, SEAM_PLATEAU_TILES);

  for (let y = 0; y < H; y++) {
    const row = heightmap[y]!;
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      if (erase[idx] === 1) {
        row[x] = resolveOrganicTier(mountainNoise, x, y, seamDist[idx]!);
      } else if (
        distToErase[idx]! <= SEAM_PLATEAU_TILES &&
        materials[idx] === OFFICIAL_TILE_MATERIAL_CODES.mountain
      ) {
        row[x] = 1;
      }
    }
  }

  const tier1Base = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    if (erase[i] === 1 && seamDist[i]! > SEAM_TIER1_ONLY_TILES) tier1Base[i] = 1;
  }
  refineTerraces(heightmap, tier1Base);
  enforceSingleStepTerraces(heightmap);
  return heightmap;
}

/** Visible lower-tier floor kept around every terrace (north, west, east). */
const TERRACE_MIN_BAND_TILES = 3 as const;
/** Extra floor south of a terrace: its cliff foot covers the first tile. */
const TERRACE_SOUTH_BAND_TILES = 4 as const;
/** Terrace edges are smoothed by a majority vote of this radius, this many times. */
const TERRACE_SMOOTH_RADIUS = 2 as const;
const TERRACE_SMOOTH_PASSES = 2 as const;
/** Terraces smaller than this read as stray knobs and are flattened. */
const TERRACE_MIN_AREA_TILES = 36 as const;

/**
 * Game Freak terrace shapes: each tier sits inside the one below with a visible floor band on all
 * sides, has no 1-2 tile fingers, and no stray knobs. `base` marks where Tier 2 may start.
 */
function refineTerraces(heightmap: number[][], base: Uint8Array): void {
  let allowedBase = base;
  for (let tier = MOUNTAIN_UPPER_TIER; tier <= MOUNTAIN_MAX_TIER; tier++) {
    const allowed =
      tier === MOUNTAIN_UPPER_TIER
        ? allowedBase
        : erodeWindow(allowedBase, TERRACE_MIN_BAND_TILES, TERRACE_SOUTH_BAND_TILES);
    const region = new Uint8Array(BACKDROP_TOTAL_TILES);
    for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
      if (allowed[i] === 1 && heightmap[Math.floor(i / W)]![i % W]! >= tier) region[i] = 1;
    }
    for (let pass = 0; pass < TERRACE_SMOOTH_PASSES; pass++) smoothTerraceRegion(region, allowed);
    const opened = dilateWindow(erodeWindow(region, 1, 1), 1);
    for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) opened[i] = opened[i]! & region[i]!;
    dropSmallRegions(opened, TERRACE_MIN_AREA_TILES);
    for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
      const row = heightmap[Math.floor(i / W)]!;
      if (row[i % W]! >= tier && opened[i] !== 1) row[i % W] = tier - 1;
      // Smoothing also fills notches: one tier up, never past the floor band of the tier below.
      else if (row[i % W] === tier - 1 && opened[i] === 1) row[i % W] = tier;
    }
    allowedBase = opened;
  }
}

/** Majority vote over a (2r+1)^2 window: removes 1-tile teeth and notches along terrace edges. */
function smoothTerraceRegion(region: Uint8Array, allowed: Uint8Array): void {
  const r = TERRACE_SMOOTH_RADIUS;
  const area = (2 * r + 1) * (2 * r + 1);
  const src = region.slice();
  for (let y = r; y < H - r; y++) {
    for (let x = r; x < W - r; x++) {
      const i = y * W + x;
      if (allowed[i] !== 1) continue;
      let sum = 0;
      for (let dy = -r; dy <= r; dy++) {
        const rowStart = (y + dy) * W + x;
        for (let dx = -r; dx <= r; dx++) sum += src[rowStart + dx]!;
      }
      region[i] = sum * 2 > area ? 1 : 0;
    }
  }
}

/** 1 where the whole window (`band` west/east/north, `southBand` south) lies inside `mask`. */
function erodeWindow(mask: Uint8Array, band: number, southBand: number): Uint8Array {
  const sat = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      sat[(y + 1) * (W + 1) + x + 1] =
        mask[y * W + x]! +
        sat[y * (W + 1) + x + 1]! +
        sat[(y + 1) * (W + 1) + x]! -
        sat[y * (W + 1) + x]!;
    }
  }
  const out = new Uint8Array(BACKDROP_TOTAL_TILES);
  const area = (2 * band + 1) * (band + southBand + 1);
  for (let y = band; y < H - southBand; y++) {
    for (let x = band; x < W - band; x++) {
      const x0 = x - band;
      const x1 = x + band + 1;
      const y0 = y - band;
      const y1 = y + southBand + 1;
      const sum =
        sat[y1 * (W + 1) + x1]! -
        sat[y0 * (W + 1) + x1]! -
        sat[y1 * (W + 1) + x0]! +
        sat[y0 * (W + 1) + x0]!;
      if (sum === area) out[y * W + x] = 1;
    }
  }
  return out;
}

function dilateWindow(mask: Uint8Array, radius: number): Uint8Array {
  const out = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    if (mask[i] !== 1) continue;
    const x = i % W;
    const y = Math.floor(i / W);
    for (let ny = Math.max(0, y - radius); ny <= Math.min(H - 1, y + radius); ny++) {
      out.fill(1, ny * W + Math.max(0, x - radius), ny * W + Math.min(W - 1, x + radius) + 1);
    }
  }
  return out;
}

function dropSmallRegions(mask: Uint8Array, minArea: number): void {
  const seen = new Uint8Array(BACKDROP_TOTAL_TILES);
  const stack = new Int32Array(BACKDROP_TOTAL_TILES);
  for (let start = 0; start < BACKDROP_TOTAL_TILES; start++) {
    if (mask[start] !== 1 || seen[start] === 1) continue;
    const component: number[] = [];
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top > 0) {
      const i = stack[--top]!;
      component.push(i);
      const x = i % W;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j < 0 || j >= BACKDROP_TOTAL_TILES || mask[j] !== 1 || seen[j] === 1) continue;
        seen[j] = 1;
        stack[top++] = j;
      }
    }
    if (component.length < minArea) for (const i of component) mask[i] = 0;
  }
}

function clampMacroBiomesToLushKanto(
  raw: MacroBiomeResult,
  heightmap: readonly (readonly number[])[]
): MacroBiomeResult {
  const stats: Record<MacroBiome, number> = {
    temperate_meadow: 0,
    mint_highland: 0,
    viridian_forest: 0,
    arid_desert: 0,
    volcanic_plateau: 0
  };
  const biomeGrid: MacroBiome[][] = [];

  for (let y = 0; y < H; y++) {
    const srcRow = raw.biomeGrid[y]!;
    const hRow = heightmap[y]!;
    const dstRow: MacroBiome[] = [];
    for (let x = 0; x < W; x++) {
      let b = srcRow[x]!;
      if (hRow[x] === 0) {
        // FireRed has a single lowland grass: every flat tile (clearings included) is meadow.
        b = 'temperate_meadow';
      } else if (b === 'arid_desert' || b === 'volcanic_plateau') {
        b = hRow[x]! > 0 ? 'mint_highland' : 'temperate_meadow';
      } else if (hRow[x]! > 0 && b === 'viridian_forest') {
        b = 'mint_highland';
      }
      dstRow.push(b);
      stats[b] += 1;
    }
    biomeGrid.push(dstRow);
  }

  return {
    biomeGrid,
    transitionBufferGrid: raw.transitionBufferGrid,
    temperatureMap: raw.temperatureMap,
    moistureMap: raw.moistureMap,
    stats
  };
}

function buildMountainProximityMask(heightmap: readonly (readonly number[])[]): Uint16Array {
  const mtnMask = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let y = 0; y < H; y++) {
    const row = heightmap[y]!;
    const rowOff = y * W;
    for (let x = 0; x < W; x++) {
      if (row[x]! > 0) {
        mtnMask[rowOff + x] = 1;
      }
    }
  }
  return computeBfsDistanceField(mtnMask, MOUNTAIN_PINE_SEARCH_RADIUS);
}

function isTreeFootprintClear(
  occupied: Uint8Array,
  terrain: readonly (readonly WaterTerrainKind[])[],
  heightmap: readonly (readonly number[])[],
  rasterBlockMask: Uint8Array,
  x: number,
  y: number,
  width: number,
  height: number
): boolean {
  const trunkTopY = y + height - 2;
  const trunkBottomY = y + height - 1;
  if (x < 1 || y < 1 || x + width >= W - 1 || trunkBottomY >= H - 1) return false;
  // The whole canopy stays off the closed official raster (no engine tree over FireRed tiles).
  for (let cy = y; cy <= trunkBottomY; cy++) {
    for (let cx = x; cx < x + width; cx++) {
      if (rasterBlockMask[cy * W + cx] === 1) return false;
    }
  }

  for (let ty = trunkTopY; ty <= trunkBottomY; ty++) {
    const rowOff = ty * W;
    const tRow = terrain[ty]!;
    const hRow = heightmap[ty]!;
    const northHRow = heightmap[ty - 1]!;
    for (let tx = x; tx < x + width; tx++) {
      const idx = rowOff + tx;
      if (occupied[idx] === 1) return false;
      if (tRow[tx] !== 'grass') return false;
      if (hRow[tx]! > 0 || northHRow[tx]! > 0) return false;
    }
  }

  return true;
}

function markTreeFootprintOccupied(
  occupied: Uint8Array,
  x: number,
  y: number,
  width: number,
  height: number
): void {
  const trunkTopY = Math.max(0, y + height - 2);
  const trunkBottomY = Math.min(H - 1, y + height - 1);
  for (let ty = trunkTopY; ty <= trunkBottomY; ty++) {
    const rowOff = ty * W;
    for (let tx = x; tx < x + width; tx++) {
      occupied[rowOff + tx] = 1;
    }
  }
}

interface TreeSiteContext {
  readonly biome: MacroBiome;
  readonly nearMountain: boolean;
  readonly isOfficialForest: boolean;
  /** Distance to the nearest kept FireRed forest tile (capped). */
  readonly keptForestDist: number;
}

function pickFillerTreePrefab(
  x: number,
  y: number,
  { biome, nearMountain, isOfficialForest, keptForestDist }: TreeSiteContext,
  forestNoise: SimplexNoise
): string {
  if (keptForestDist <= PINE_EDGE_BAND_TILES) return PREFAB_TREE_PINE;
  if (keptForestDist < PINE_FADE_BAND_TILES) {
    // Pine share falls linearly from 1 at the pine band to 0 at the fade band.
    const pineShare =
      (PINE_FADE_BAND_TILES - keptForestDist) / (PINE_FADE_BAND_TILES - PINE_EDGE_BAND_TILES);
    const roll = fbm2DNormalized(forestNoise, x + 409, y + 211, { octaves: 1, scale: 0.9 });
    if (roll < pineShare) return PREFAB_TREE_PINE;
  }
  if (isOfficialForest) {
    // Dense broadleaf woodland with scattered conifer stands (never a pine-only thicket).
    const conifer = fbm2DNormalized(forestNoise, x + 271, y + 149, {
      octaves: 2,
      scale: AUTUMN_NOISE_SCALE
    });
    if (conifer > FOREST_CONIFER_THRESHOLD) return PREFAB_TREE_PINE;
  } else if (nearMountain || biome === 'mint_highland') {
    return PREFAB_TREE_PINE;
  }
  const autumn = fbm2DNormalized(forestNoise, x + 131, y + 67, {
    octaves: 2,
    scale: AUTUMN_NOISE_SCALE
  });
  const inForestEdge = keptForestDist < PINE_FADE_BAND_TILES;
  if (
    !inForestEdge &&
    (isOfficialForest || biome === 'temperate_meadow') &&
    autumn > AUTUMN_OAK_THRESHOLD
  ) {
    return PREFAB_TREE_OAK_YELLOW;
  }
  return PREFAB_TREE_OAK;
}

interface VegetationSynthesisInput {
  readonly gridBytes: Uint8Array;
  readonly materials: Uint8Array;
  readonly playableDist: Uint16Array;
  readonly structureProtected: Uint8Array;
  readonly preservationMask: Uint8Array;
  readonly terrain: readonly (readonly WaterTerrainKind[])[];
  readonly heightmap: readonly (readonly number[])[];
  readonly biomeGrid: readonly (readonly MacroBiome[])[];
  /** Backdrop distance to the nearest kept FireRed forest tile. */
  readonly keptForestDist: Uint16Array;
  readonly forestNoise: SimplexNoise;
  readonly prng: () => number;
}

function isFullCanopySafeForPlacement(
  gridBytes: Uint8Array,
  playableDist: Uint16Array,
  structureProtected: Uint8Array,
  x: number,
  y: number,
  width: number,
  height: number
): boolean {
  const solidCode = OFFICIAL_TILE_SEMANTIC_CODES.solid;
  const deepCode = OFFICIAL_TILE_SEMANTIC_CODES.deep_water;
  for (let cy = y; cy < y + height; cy++) {
    const rowOff = cy * W;
    for (let cx = x; cx < x + width; cx++) {
      const idx = rowOff + cx;
      const code = gridBytes[idx]!;
      if (code !== solidCode && code !== deepCode) {
        return false;
      }
      if (structureProtected[idx] === 1 || playableDist[idx]! < 1) {
        return false;
      }
    }
  }
  return true;
}

/** Any 8-neighbour that is not grass (with `waterOnly`, any water) next to (x, y). */
function isNearWaterOrSand(
  terrain: readonly (readonly WaterTerrainKind[])[],
  x: number,
  y: number,
  waterOnly = false
): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    const row = terrain[y + dy];
    if (!row) continue;
    for (let dx = -1; dx <= 1; dx++) {
      const t = row[x + dx];
      if (!t) continue;
      if (waterOnly ? t === 'water' || t === 'water_deep' : t !== 'grass') return true;
    }
  }
  return false;
}

function synthesizeFillerTreesAndProps(input: VegetationSynthesisInput): {
  readonly trees: readonly TreePlacement[];
  readonly props: readonly WildernessPropPlacement[];
  readonly canopyMask: Uint8Array;
} {
  const {
    gridBytes,
    materials,
    playableDist,
    structureProtected,
    preservationMask,
    terrain,
    heightmap,
    biomeGrid,
    keptForestDist,
    forestNoise,
    prng
  } = input;

  const occupied = new Uint8Array(BACKDROP_TOTAL_TILES);
  const canopyMask = new Uint8Array(BACKDROP_TOTAL_TILES);
  const mountainDist = buildMountainProximityMask(heightmap);
  const trees: TreePlacement[] = [];
  const props: WildernessPropPlacement[] = [];
  /** Species whose trunk rows (base and shadow) or canopy rows cover each backdrop tile. */
  const trunkSpecies: (string | undefined)[] = Array.from({ length: BACKDROP_TOTAL_TILES });
  const canopySpecies: (string | undefined)[] = Array.from({ length: BACKDROP_TOTAL_TILES });

  // Pass A: Main organic filler forests (2x2 trunk stride with organic jitter + sunlit clearings)
  for (let y = 1; y < H - TREE_CANOPY_H; y += 2) {
    for (let x = 1; x < W - TREE_CANOPY_W; x += 2) {
      const jitterX =
        forestNoise.noise2D(x * JITTER_NOISE_SCALE, y * JITTER_NOISE_SCALE) > TREE_JITTER_THRESHOLD
          ? 1
          : 0;
      const jitterY =
        forestNoise.noise2D((x + 53) * JITTER_NOISE_SCALE, (y + 29) * JITTER_NOISE_SCALE) >
        TREE_JITTER_THRESHOLD
          ? 1
          : 0;
      // Next to a kept FireRed forest the trees keep the FireRed 2x2 lattice (no jitter): every
      // slot is filled, so the dense wall continues without gaps. Elsewhere a jittered tree that
      // collides with a neighbour falls back to its own grid slot.
      const slotIdx = Math.min(H - 1, y + TREE_CANOPY_H - 1) * W + x;
      const lattice =
        materials[slotIdx] === OFFICIAL_TILE_MATERIAL_CODES.forest &&
        keptForestDist[slotIdx]! <= DENSE_FOREST_BAND_TILES;
      const slots: readonly (readonly [number, number])[] =
        !lattice && jitterX + jitterY > 0
          ? [
              [x + jitterX, y + jitterY],
              [x, y]
            ]
          : [[x, y]];
      for (const [px, py] of slots) {
        if (tryPlaceFillerTree(px, py)) break;
      }
    }
  }

  /**
   * Places one filler tree on the 2x2 slot whose canopy top is (px, py); false when rejected.
   * Like the continent engine: each species keeps its real sprite size (oak 3x4, pine 2x3), the
   * stored `y` is the trunk row the renderer anchors to, trunks (base and shadow) never overlap,
   * and the whole drawn sprite stays off official tiles and play.
   */
  function tryPlaceFillerTree(px: number, py: number): boolean {
    const trunkTop = py + TREE_CANOPY_H - TREE_TRUNK_ROWS;
    const trunkY = trunkTop + TREE_TRUNK_ROWS - 1;
    if (!isInBounds(px, trunkY)) return false;

    const idx = trunkY * W + px;
    if (preservationMask[idx] === 1) return false;

    // Official forest tiles become dense multi-species woodland; elsewhere sparse groves.
    const isOfficialForest = materials[idx] === OFFICIAL_TILE_MATERIAL_CODES.forest;
    const clearing = fbm2DNormalized(forestNoise, px, trunkY, {
      octaves: 2,
      scale: CLEARING_NOISE_SCALE
    });
    const forestDist = keptForestDist[idx]!;
    const denseEdge = isOfficialForest && forestDist <= DENSE_FOREST_BAND_TILES;
    if (!denseEdge && clearing < (isOfficialForest ? FOREST_CLEARING_CUTOFF : CLEARING_CUTOFF)) {
      return false;
    }

    if (!isOfficialForest) {
      const grove = fbm2DNormalized(forestNoise, px + 19, trunkY + 37, {
        octaves: 3,
        scale: GROVE_NOISE_SCALE
      });
      const isDeepWaterIslet = gridBytes[idx] === OFFICIAL_TILE_SEMANTIC_CODES.deep_water;
      const threshold = isDeepWaterIslet ? ISLET_TREE_THRESHOLD : GROVE_DENSITY_THRESHOLD;
      if (grove < threshold) return false;
    }

    const biome = biomeGrid[trunkY]![px]!;
    const nearMtn = mountainDist[idx]! <= MOUNTAIN_PINE_SEARCH_RADIUS;
    const preferred = pickFillerTreePrefab(
      px,
      trunkY,
      { biome, nearMountain: nearMtn, isOfficialForest, keptForestDist: forestDist },
      forestNoise
    );
    // An oak that does not fit falls back to a pine (like the engine's dense forests).
    const candidates = preferred === PREFAB_TREE_PINE ? [preferred] : [preferred, PREFAB_TREE_PINE];
    for (const prefabFile of candidates) {
      const { width, height } = FILLER_TREE_SIZES.get(prefabFile)!;
      if (!canPlaceFillerTreeSprite(px, trunkTop, width, height)) continue;
      if (coversForeignTree(px, trunkTop, width, height, prefabFile)) continue;
      markTreeFootprintOccupied(occupied, px, trunkTop, width, TREE_TRUNK_ROWS);
      markTreeFootprintOccupied(canopyMask, px, trunkTop, width, TREE_TRUNK_ROWS);
      recordTreeSpecies(px, trunkTop, width, height, prefabFile);
      trees.push({ x: px, y: trunkTop, width, height, prefabFile });
      return true;
    }
    return false;
  }

  /**
   * A canopy may hide another tree's base only for the same species (FireRed's dense pine wall):
   * an oak over a pine's base and shadow (or the reverse) reads as two trees pasted together.
   */
  function coversForeignTree(
    x: number,
    trunkTop: number,
    width: number,
    height: number,
    species: string
  ): boolean {
    const drawTop = trunkTop - (height - TREE_TRUNK_ROWS);
    for (let cy = drawTop; cy < trunkTop + TREE_TRUNK_ROWS; cy++) {
      for (let cx = x; cx < x + width; cx++) {
        const i = cy * W + cx;
        const isTrunkRow = cy >= trunkTop;
        // Our canopy over a foreign base, or our base under a foreign canopy.
        const other = isTrunkRow ? canopySpecies[i] : trunkSpecies[i];
        if (other !== undefined && other !== species) return true;
        if (!isTrunkRow && trunkSpecies[i] !== undefined && trunkSpecies[i] !== species)
          return true;
      }
    }
    return false;
  }

  function recordTreeSpecies(
    x: number,
    trunkTop: number,
    width: number,
    height: number,
    species: string
  ): void {
    const drawTop = trunkTop - (height - TREE_TRUNK_ROWS);
    for (let cy = drawTop; cy < trunkTop + TREE_TRUNK_ROWS; cy++) {
      for (let cx = x; cx < x + width; cx++) {
        const i = cy * W + cx;
        if (cy >= trunkTop) trunkSpecies[i] = species;
        else canopySpecies[i] = species;
      }
    }
  }

  /** The whole sprite (canopy rows above the trunk, trunk rows) fits at trunk row `trunkTop`. */
  function canPlaceFillerTreeSprite(
    x: number,
    trunkTop: number,
    width: number,
    height: number
  ): boolean {
    const drawTop = trunkTop - (height - TREE_TRUNK_ROWS);
    if (drawTop < 1 || x + width >= W - 1) return false;
    for (let dx = 0; dx < width; dx++) {
      if (isNearWaterOrSand(terrain, x + dx, trunkTop + TREE_TRUNK_ROWS - 1)) return false;
    }
    return (
      isFullCanopySafeForPlacement(
        gridBytes,
        playableDist,
        structureProtected,
        x,
        drawTop,
        width,
        height
      ) &&
      isTreeFootprintClear(
        occupied,
        terrain,
        heightmap,
        preservationMask,
        x,
        drawTop,
        width,
        height
      )
    );
  }

  // Pass C: Decorative filler props & saplings strictly on `preservationMask === 0` open clearings
  /** 1 within `PROP_BOULDER_SPACING_TILES` of a placed boulder (no rows of rocks). */
  const nearBoulder = new Uint8Array(BACKDROP_TOTAL_TILES);
  const placeBoulder = (x: number, y: number, prefabFile: string): void => {
    occupied[y * W + x] = 1;
    props.push({ type: 'boulder', x, y, prefabFile });
    const r = PROP_BOULDER_SPACING_TILES;
    for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++) {
      for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++)
        nearBoulder[yy * W + xx] = 1;
    }
  };
  for (let cellY = 2; cellY < H - 3; cellY += 2) {
    for (let cellX = 2; cellX < W - 3; cellX += 2) {
      // One candidate per 2x2 cell, at a random spot inside it (no grid-aligned props).
      const jitter = prng();
      const x = cellX + (jitter < 0.5 ? 0 : 1);
      const y = cellY + (jitter % 0.5 < 0.25 ? 0 : 1);
      const idx = y * W + x;
      if (preservationMask[idx] === 1 || occupied[idx] === 1) continue;
      // Never under any part of a tree (canopy or base): no prop peeking through foliage.
      if (canopySpecies[idx] !== undefined || trunkSpecies[idx] !== undefined) continue;
      if (heightmap[y]![x]! > 0 || heightmap[y - 1]![x]! > 0) continue;

      const kind = terrain[y]![x]!;
      if (kind !== 'grass' && kind !== 'sand') continue;

      const roll = prng();
      const nearMtn = mountainDist[idx]! <= MOUNTAIN_PINE_SEARCH_RADIUS;
      if (kind === 'sand') {
        // Beach rocks sit on dry sand, never on the waterline.
        if (isNearWaterOrSand(terrain, x, y, true)) continue;
        if (roll > PROP_BOULDER_THRESHOLD && nearBoulder[idx] !== 1) {
          placeBoulder(x, y, PREFAB_PROP_BOULDER_BROWN);
        }
        continue;
      }

      if (nearMtn && roll > PROP_BOULDER_THRESHOLD) {
        if (nearBoulder[idx] === 1) continue;
        const prefabFile =
          roll > PROP_BOULDER_BROWN_THRESHOLD
            ? PREFAB_PROP_BOULDER_BROWN
            : roll > PROP_BOULDER_ALT_THRESHOLD
              ? PREFAB_PROP_BOULDER_MOSS_ALT
              : PREFAB_PROP_BOULDER_MOSS_PRIMARY;
        placeBoulder(x, y, prefabFile);
      } else if (roll > PROP_BUSH_THRESHOLD) {
        occupied[idx] = 1;
        if (roll > PROP_SAPLING_THRESHOLD) {
          // The renderer draws a tree `height - TREE_TRUNK_ROWS` rows above its stored `y`:
          // anchor the 1-tile sapling so it is drawn on its own reserved tile.
          trees.push({
            x,
            y: y + SAPLING_SIZE - TREE_TRUNK_ROWS,
            width: SAPLING_SIZE,
            height: SAPLING_SIZE,
            prefabFile: PREFAB_TREE_SAPLING
          });
        } else {
          props.push({ type: 'bush', x, y, prefabFile: PREFAB_PROP_BUSH });
        }
      } else if (roll > PROP_FLOWER_THRESHOLD) {
        occupied[idx] = 1;
        props.push({ type: 'flower', x, y, prefabFile: PREFAB_PROP_FLOWER });
      }
    }
  }

  trees.sort((a, b) => a.y + a.height - (b.y + b.height) || a.x - b.x);
  props.sort((a, b) => a.y - b.y || a.x - b.x);

  return { trees, props, canopyMask };
}

function resolvePreservedPreviewRgb(code: number): RgbTriplet {
  const kind = decodeOfficialTileCode(code);
  if (kind === 'deep_water') return PREVIEW_COLORS.deepWater;
  if (kind === 'water') return PREVIEW_COLORS.shallowWater;
  if (kind === 'bridge') return PREVIEW_COLORS.preservedBridge;
  if (kind === 'road' || kind === 'gate_portal') return PREVIEW_COLORS.preservedRoad;
  if (kind === 'tall_grass') return PREVIEW_COLORS.preservedGrass;
  if (kind === 'solid') return PREVIEW_COLORS.preservedSolid;
  return PREVIEW_COLORS.meadow;
}

function resolveOrganicFillerPreviewRgb(
  terrain: WaterTerrainKind,
  elev: number,
  biome: MacroBiome,
  hasCanopy: boolean
): RgbTriplet {
  if (terrain === 'water_deep') return PREVIEW_COLORS.deepWater;
  if (terrain === 'water') return PREVIEW_COLORS.shallowWater;
  if (terrain === 'sand') return PREVIEW_COLORS.sand;
  if (elev >= MOUNTAIN_UPPER_TIER) return PREVIEW_COLORS.mountainTier2;
  if (elev > 0) return PREVIEW_COLORS.mountainTier1;
  if (hasCanopy) return PREVIEW_COLORS.canopyDark;
  if (biome === 'viridian_forest') return PREVIEW_COLORS.viridian;
  if (biome === 'mint_highland') return PREVIEW_COLORS.mint;
  return PREVIEW_COLORS.meadow;
}

function buildBlendedPreviewBuffer(
  gridBytes: Uint8Array,
  preservationMask: Uint8Array,
  terrain: readonly (readonly WaterTerrainKind[])[],
  heightmap: readonly (readonly number[])[],
  biomeGrid: readonly (readonly MacroBiome[])[],
  canopyMask: Uint8Array
): ArrayBuffer {
  const rgba = new Uint8ClampedArray(BACKDROP_TOTAL_TILES * RGBA_CHANNEL_COUNT);

  for (let y = 0; y < H; y++) {
    const tRow = terrain[y]!;
    const hRow = heightmap[y]!;
    const bRow = biomeGrid[y]!;
    const rowOff = y * W;

    for (let x = 0; x < W; x++) {
      const idx = rowOff + x;
      const rgb =
        preservationMask[idx] === 1
          ? resolvePreservedPreviewRgb(gridBytes[idx]!)
          : resolveOrganicFillerPreviewRgb(tRow[x]!, hRow[x]!, bRow[x]!, canopyMask[idx] === 1);
      const off = idx * RGBA_CHANNEL_COUNT;
      rgba[off] = rgb[0];
      rgba[off + 1] = rgb[1];
      rgba[off + 2] = rgb[2];
      rgba[off + 3] = RGBA_ALPHA_OPAQUE;
    }
  }

  return rgba.buffer;
}

/**
 * Pure deterministic stitched filler for the official 410x400 FireRed Kanto map: the original
 * raster stays verbatim except the erased filler (`officialKantoStitchMask.ts`), which the
 * continent engine repaints continuing the original landscape from the seam.
 * Never mutates gameplay terrain, walkability, routes, POIs, NPCs, or progression gates.
 */
export function synthesizeOfficialKantoOrganicFiller(
  layers: OfficialKantoRasterLayers,
  seed: number = DEFAULT_FILLER_SEED
): OfficialKantoOrganicFillerResult {
  for (const [name, bytes] of [
    ['grid', layers.gridBytes],
    ['material', layers.materialBytes],
    ['tile id', layers.tileIds]
  ] as const) {
    if (bytes.length !== OFFICIAL_KANTO_TOTAL_TILES) {
      throw new Error(
        `[OfficialKantoOrganicFiller] Expected ${OFFICIAL_KANTO_TOTAL_TILES} bytes for ${OFFICIAL_KANTO_GRID_WIDTH}x${OFFICIAL_KANTO_GRID_HEIGHT} ${name} layer, received ${bytes.length}`
      );
    }
  }

  const gridBytes = padWorldLayer(layers.gridBytes, OFFICIAL_TILE_SEMANTIC_CODES.deep_water);
  const normalizedSeed = Math.trunc(seed) || DEFAULT_FILLER_SEED;
  const coastNoise = new SimplexNoise(normalizedSeed + COAST_NOISE_SEED_OFFSET);
  const mountainNoise = new SimplexNoise(normalizedSeed + MOUNTAIN_NOISE_SEED_OFFSET);
  const forestNoise = new SimplexNoise(normalizedSeed + FOREST_NOISE_SEED_OFFSET);
  const propPrng = createMulberry32(normalizedSeed + PROP_PRNG_SEED_OFFSET);

  const playableDist = computePlayableDistanceField(gridBytes);
  const structureProtected = buildStructureProtectionMask();
  const eraseWorld = buildStitchEraseMask({
    gridBytes: layers.gridBytes,
    materials: layers.materialBytes,
    tileIds: layers.tileIds,
    structureMask: cropBackdropToWorld(structureProtected, 1),
    erasableMaterials: STITCH_ERASABLE_MATERIALS,
    zone: STITCH_WORLD_ZONE,
    // The land continues past the frame (margin land), so the frame is cut like any filler.
    keepWorldFrame: false
  });
  const layoutWorld = synthesizeFillerLayout({
    materials: layers.materialBytes,
    erase: eraseWorld,
    noise: (x, y) =>
      fbm2DNormalized(coastNoise, x + LAYOUT_NOISE_OFFSET, y, {
        octaves: 3,
        scale: LAYOUT_NOISE_SCALE
      }),
    landscapeNoise: (x, y) =>
      fbm2DNormalized(mountainNoise, x + LAYOUT_NOISE_OFFSET, y + LAYOUT_NOISE_OFFSET, {
        octaves: 3,
        scale: LANDSCAPE_NOISE_SCALE
      })
  });
  const forest = stitchOfficialForests({
    tileIds: layers.tileIds,
    materials: layers.materialBytes,
    gridBytes: layers.gridBytes,
    erase: eraseWorld,
    layout: layoutWorld,
    engineInterior: true,
    clearingNoise: (x, y) =>
      fbm2DNormalized(forestNoise, x + FOREST_CLEARING_NOISE_OFFSET, y, {
        octaves: 2,
        scale: FOREST_CLEARING_NOISE_SCALE
      })
  });
  const preservationWorld = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  const mountainEraseWorld = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  const rasterTileRemap = new Int32Array(OFFICIAL_KANTO_TOTAL_TILES);
  /** 1 where an official tile is drawn (kept or forest piece): engine trees stay off. */
  const officialDrawnWorld = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    const erased = eraseWorld[i] === 1;
    const isMountain = layoutWorld[i] === OFFICIAL_TILE_MATERIAL_CODES.mountain;
    preservationWorld[i] = erased ? 0 : 1;
    mountainEraseWorld[i] = erased && isMountain ? 1 : 0;
    rasterTileRemap[i] = erased ? (isMountain ? -1 : forest.tileRemap[i]!) : i;
    officialDrawnWorld[i] = rasterTileRemap[i] === -1 ? 0 : 1;
  }
  // The ocean margin is engine-painted too (padding with 0 = not preserved).
  const preservationMask = padWorldLayer(preservationWorld, 0);
  const officialDrawn = padWorldLayer(officialDrawnWorld, 0);
  const marginLand = synthesizeMarginLand({
    margin: M,
    layout: layoutWorld,
    erase: eraseWorld,
    coastNoise: (x, y) =>
      fbm2DNormalized(coastNoise, x + MARGIN_NOISE_OFFSET, y, {
        octaves: 3,
        scale: MARGIN_COAST_NOISE_SCALE
      }),
    projectionNoise: (x, y) =>
      fbm2DNormalized(forestNoise, x, y + MARGIN_NOISE_OFFSET, {
        octaves: 2,
        scale: MARGIN_PROJECTION_NOISE_SCALE
      })
  });
  const materials = marginLand.materials;
  const erase = padWorldLayer(mountainEraseWorld, 0);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) erase[i] = erase[i]! | marginLand.mountain[i]!;
  keepMountainsOffShore(erase, materials, preservationMask);

  const rawTerrain = synthesizeTerrainCoastAndWater({
    gridBytes,
    materials,
    preservationMask,
    coastNoise
  });
  const heightmap = synthesizeStitchedMountains(erase, materials, mountainNoise);

  const rawMacroBiomes = synthesizeMacroBiomes({
    width: W,
    height: H,
    seed: normalizedSeed,
    terrainMatrix: rawTerrain,
    heightmap
  });
  const macroBiomes = clampMacroBiomesToLushKanto(rawMacroBiomes, heightmap);

  const geo = compileGeologicalAutotiling(rawTerrain, heightmap, macroBiomes, {
    seed: normalizedSeed,
    mountainPalette: 'brown'
  });

  const keptForest = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    const official = preservationMask[i] === 1 || officialDrawn[i] === 1;
    keptForest[i] = official && materials[i] === OFFICIAL_TILE_MATERIAL_CODES.forest ? 1 : 0;
  }
  const { trees, props, canopyMask } = synthesizeFillerTreesAndProps({
    gridBytes,
    materials,
    playableDist,
    structureProtected,
    preservationMask: dilateMaskChebyshev(officialDrawn, TREE_RASTER_SETBACK),
    terrain: geo.sanitizedWaterMatrix,
    heightmap,
    biomeGrid: macroBiomes.biomeGrid,
    keptForestDist: computeBfsDistanceField(keptForest, PINE_FADE_BAND_TILES),
    forestNoise,
    prng: propPrng
  });

  const backdropContinent: ContinentMapResult = {
    width: W,
    height: H,
    seed: normalizedSeed,
    terrainMatrix: geo.sanitizedWaterMatrix,
    heightmap,
    resolvedWater: geo.resolvedWater,
    resolvedMountain: geo.resolvedMountain,
    placedStairs: [],
    cells: geo.cells,
    mountainPalette: 'brown',
    macroBiomes,
    resolvedMacroBiomes: geo.resolvedMacroBiomes
  };

  const backdropPreviewBuffer = buildBlendedPreviewBuffer(
    gridBytes,
    preservationMask,
    geo.sanitizedWaterMatrix,
    heightmap,
    macroBiomes.biomeGrid,
    canopyMask
  );

  return {
    seed: normalizedSeed,
    preservationMask: preservationWorld,
    backdrop: {
      originOffsetTiles: M,
      continent: backdropContinent,
      trees,
      props,
      previewBuffer: backdropPreviewBuffer,
      rasterTileRemap
    },
    fillerTrees: translatePlacementsToWorld(trees),
    fillerProps: translatePlacementsToWorld(props),
    rawPreviewBuffer: cropBackdropToWorld(new Uint8Array(backdropPreviewBuffer), RGBA_CHANNEL_COUNT)
      .buffer
  };
}

/** Engine mountains leave at least this much lowland (beach or grass) before any water. */
const MOUNTAIN_SHORE_GAP_TILES = 2 as const;

/**
 * No engine cliff rises straight out of the water: engine mountain within
 * `MOUNTAIN_SHORE_GAP_TILES` of water becomes lowland, except where it continues a kept official
 * plateau at the seam (there the plateau level must cross the seam unchanged).
 */
function keepMountainsOffShore(
  erase: Uint8Array,
  materials: Uint8Array,
  preservationMask: Uint8Array
): void {
  const water = new Uint8Array(BACKDROP_TOTAL_TILES);
  const keptMountain = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    water[i] = materials[i] === OFFICIAL_TILE_MATERIAL_CODES.water ? 1 : 0;
    keptMountain[i] =
      preservationMask[i] === 1 && materials[i] === OFFICIAL_TILE_MATERIAL_CODES.mountain ? 1 : 0;
  }
  const toWater = computeBfsDistanceField(water, MOUNTAIN_SHORE_GAP_TILES + 1);
  const toKept = computeBfsDistanceField(keptMountain, SEAM_PLATEAU_TILES + 1);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    if (erase[i] !== 1 || toWater[i]! > MOUNTAIN_SHORE_GAP_TILES) continue;
    if (toKept[i]! <= SEAM_PLATEAU_TILES) continue;
    erase[i] = 0;
    materials[i] = OFFICIAL_TILE_MATERIAL_CODES.grass;
  }
}

/** Surrounds a 410x400 world layer with `M` tiles of `oceanCode` on every side. */
function padWorldLayer(worldBytes: Uint8Array, oceanCode: number): Uint8Array {
  const padded = new Uint8Array(BACKDROP_TOTAL_TILES).fill(oceanCode);
  for (let y = 0; y < OFFICIAL_KANTO_GRID_HEIGHT; y++) {
    padded.set(
      worldBytes.subarray(y * OFFICIAL_KANTO_GRID_WIDTH, (y + 1) * OFFICIAL_KANTO_GRID_WIDTH),
      (y + M) * W + M
    );
  }
  return padded;
}

/** Crops a row-major backdrop buffer (`channels` bytes per tile) to the 410x400 world window. */
function cropBackdropToWorld(source: Uint8Array, channels: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES * channels);
  const rowBytes = OFFICIAL_KANTO_GRID_WIDTH * channels;
  for (let y = 0; y < OFFICIAL_KANTO_GRID_HEIGHT; y++) {
    const srcStart = ((y + M) * W + M) * channels;
    out.set(source.subarray(srcStart, srcStart + rowBytes), y * rowBytes);
  }
  return out;
}

/** Translates backdrop-space placements into world space, keeping only those anchored inside the world. */
function translatePlacementsToWorld<T extends { readonly x: number; readonly y: number }>(
  placements: readonly T[]
): T[] {
  const out: T[] = [];
  for (const p of placements) {
    const x = p.x - M;
    const y = p.y - M;
    if (x >= 0 && y >= 0 && x < OFFICIAL_KANTO_GRID_WIDTH && y < OFFICIAL_KANTO_GRID_HEIGHT) {
      out.push({ ...p, x, y });
    }
  }
  return out;
}
