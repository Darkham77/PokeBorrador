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
  encodeOfficialRasterTileKey,
  type OfficialKantoRasterLayers
} from '../../data/map/officialKantoTileSemantics.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import { compileGeologicalAutotiling } from './geologicalAutotilingEngine.ts';
import {
  synthesizeMacroBiomes,
  type MacroBiome,
  type MacroBiomeResult
} from './macroBiomeSynthesizer.ts';
import { sealCoastalSeaWithMaritimeRocks } from './maritimeBarrierEngine.ts';
import { SimplexNoise, createMulberry32, fbm2DNormalized } from './noise/simplexNoise.ts';
import { synthesizeFillerLayout } from './officialKantoFillerLayout.ts';
import {
  continueForestsPastFrame,
  stitchOfficialForests,
  type ForestStitchInput
} from './officialKantoForestStitch.ts';
import { synthesizeMarginLand } from './officialKantoMarginLand.ts';
import {
  STITCH_WORLD_ZONE,
  buildStitchEraseMask,
  computeGridBfsDistance,
  computeGridChebyshevDistance
} from './officialKantoStitchMask.ts';
import {
  TERRACE_LEVEL_NONE,
  readOfficialLandLevels,
  readOfficialTerraceLevels
} from './officialKantoTerraceLevels.ts';
import type { MaritimeRockObstacle } from './routeNetworkEngine.ts';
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
  /**
   * 1 where an official FireRed tile is drawn (kept, or a stitched forest piece): the beach and
   * gap passes never turn these into sand, so the autotiler's terrain matches what is on screen
   * and every engine beach closes with its rounded sand edge against them.
   */
  readonly officialDrawn: Uint8Array;
  /** 1 on engine mountain tiles (their cliffs, not sand, meet the beach). */
  readonly mountainMask: Uint8Array;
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
    // FireRed pieces drawn in the water (sea rocks, banks seen from the sea) are sea for the
    // engine: read as land they made the engine water beside them draw a shore edge.
    return input.materials[idx] === OFFICIAL_TILE_MATERIAL_CODES.water ? 'water_deep' : 'grass';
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
function closeNarrowGrassGaps(terrain: WaterTerrainKind[][], officialDrawn: Uint8Array): void {
  for (let pass = 0; pass < NARROW_GAP_MAX_PASSES; pass++) {
    let changed = 0;
    for (let y = 1; y < H - 1; y++) {
      const row = terrain[y]!;
      for (let x = 1; x < W - 1; x++) {
        if (row[x] !== 'grass' || officialDrawn[y * W + x] === 1) continue;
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
  const { officialDrawn, coastNoise } = input;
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
      if (officialDrawn[idx] === 1 || row[x] !== 'grass') continue;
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

  ensureSandBackingBehindShore(terrain, input);
  closeNarrowGrassGaps(terrain, officialDrawn);
  bulgeBeachPastGrassCorners(terrain, officialDrawn);
  backCliffRimsWithSand(terrain, input);
  return terrain;
}

/**
 * Cliff rim pieces are see-through around their rounded corners: the ground under an engine
 * mountain tile that touches the beach is beach too, so no green square shows on the sand.
 */
function backCliffRimsWithSand(terrain: WaterTerrainKind[][], input: TerrainSynthesisInput): void {
  const isSand = (kind: WaterTerrainKind): boolean => kind === 'sand';
  const rims: number[] = [];
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const idx = y * W + x;
      if (input.mountainMask[idx] !== 1 || input.officialDrawn[idx] === 1) continue;
      if (terrain[y]![x] === 'grass' && touchesKind(terrain, x, y, isSand)) rims.push(idx);
    }
  }
  for (const idx of rims) terrain[Math.floor(idx / W)]![idx % W] = 'sand';
}

/** Water connected to the backdrop border through water (the sealer's own notion of ocean). */
function floodOceanFromBackdropBorder(
  terrain: readonly (readonly WaterTerrainKind[])[]
): Uint8Array {
  const ocean = new Uint8Array(BACKDROP_TOTAL_TILES);
  const isWater = (idx: number): boolean => {
    const kind = terrain[Math.floor(idx / W)]![idx % W];
    return kind === 'water' || kind === 'water_deep';
  };
  const queue: number[] = [];
  const visit = (idx: number): void => {
    if (ocean[idx] === 1 || !isWater(idx)) return;
    ocean[idx] = 1;
    queue.push(idx);
  };
  for (let x = 0; x < W; x++) {
    visit(x);
    visit((H - 1) * W + x);
  }
  for (let y = 0; y < H; y++) {
    visit(y * W);
    visit(y * W + W - 1);
  }
  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head]!;
    const x = idx % W;
    if (x > 0) visit(idx - 1);
    if (x < W - 1) visit(idx + 1);
    if (idx >= W) visit(idx - W);
    if (idx < BACKDROP_TOTAL_TILES - W) visit(idx + W);
  }
  return ocean;
}

/** Wider than Continent's widest shelf plus its rock cordon. */
const FIRERED_SEA_DEEP_REACH_TILES = 12 as const;

/**
 * Continent Studio's own coast (`sealCoastalSeaWithMaritimeRocks`), run as is over the engine sea:
 * a surfable shelf along the shore, the sea-rock cordon, then the dark deep ocean. FireRed tiles
 * (kept raster and frame decals) keep their own water and never receive a rock.
 */
function sealEngineSeaLikeContinent(
  terrain: WaterTerrainKind[][],
  officialDrawn: Uint8Array,
  seed: number
): WildernessPropPlacement[] {
  // The sealer deepens shallow ocean: the whole engine sea starts as surfable water.
  const shelf: WaterTerrainKind[][] = terrain.map((row) =>
    row.map((kind) => (kind === 'water_deep' ? 'water' : kind))
  );
  const rocks: MaritimeRockObstacle[] = [];
  const { deepWaterCells } = sealCoastalSeaWithMaritimeRocks({
    terrainMatrix: shelf,
    bridgeGrid: [],
    maritimeRockObstacles: rocks,
    seed,
    width: W,
    height: H
  });
  const deep = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (const cell of deepWaterCells) deep[cell.y * W + cell.x] = 1;
  // FireRed draws its whole sea in the deep tone: engine water around kept FireRed deep sea stays
  // deep, so the light shelf only follows the coasts the engine itself made.
  const keptWater = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    const kind = terrain[Math.floor(i / W)]![i % W];
    keptWater[i] = officialDrawn[i] === 1 && kind === 'water_deep' ? 1 : 0;
  }
  const toKeptWater = computeBfsDistanceField(keptWater, FIRERED_SEA_DEEP_REACH_TILES);
  const ocean = floodOceanFromBackdropBorder(terrain);
  const besideFireRedSea = (idx: number): boolean =>
    toKeptWater[idx]! <= FIRERED_SEA_DEEP_REACH_TILES;
  for (let y = 0; y < H; y++) {
    const row = terrain[y]!;
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      if (officialDrawn[idx] === 1 || (row[x] !== 'water' && row[x] !== 'water_deep')) continue;
      // Water the open ocean does not reach is a FireRed inland sea: it keeps its own tone.
      if (ocean[idx] !== 1) continue;
      row[x] = deep[idx] === 1 || besideFireRedSea(idx) ? 'water_deep' : 'water';
    }
  }
  return rocks
    .filter((rock) => {
      const idx = rock.y * W + rock.x;
      return officialDrawn[idx] !== 1 && !besideFireRedSea(idx);
    })
    .map((rock) => ({
      type: 'boulder' as const,
      x: rock.x,
      y: rock.y,
      prefabFile: rock.prefabFile
    }));
}

/** A beach grown along a FireRed forest edge advances one row per pass; it stops on its own. */
const BEACH_BULGE_MAX_PASSES = 64 as const;
const CARDINAL_STEPS: readonly (readonly [number, number])[] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0]
];

/**
 * No piece rounds a grass side and a water side of one sand tile. Where a sand tile still has
 * both (the beach starts against FireRed land the backing cannot turn to sand), the beach grows
 * into the engine sea: a 2x2 sand block for perpendicular sides, like Continent's
 * `tryFillBestSand2x2Square`, so the water touches that tile only on a corner and its grass side
 * keeps the rounded piece; one more tile for opposite sides, so no one-tile strip is left for the
 * healer to erase.
 */
function bulgeBeachPastGrassCorners(
  terrain: WaterTerrainKind[][],
  officialDrawn: Uint8Array
): void {
  for (let pass = 0; pass < BEACH_BULGE_MAX_PASSES; pass++) {
    const toSand = new Set<number>();
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (terrain[y]![x] !== 'sand' || officialDrawn[y * W + x] === 1) continue;
        collectBulgeCells(terrain, officialDrawn, x, y, toSand);
      }
    }
    if (toSand.size === 0) return;
    for (const idx of toSand) terrain[Math.floor(idx / W)]![idx % W] = 'sand';
  }
}

function collectBulgeCells(
  terrain: readonly (readonly WaterTerrainKind[])[],
  officialDrawn: Uint8Array,
  x: number,
  y: number,
  out: Set<number>
): void {
  const kindAt = (dx: number, dy: number): WaterTerrainKind | undefined =>
    terrain[y + dy]?.[x + dx];
  for (const [gx, gy] of CARDINAL_STEPS) {
    if (kindAt(gx, gy) !== 'grass') continue;
    // Grass and water on opposite sides: a one-tile sand strip the healer would erase. The
    // strip widens into the sea instead.
    if (isWaterKind(kindAt(-gx, -gy))) addEngineWater(terrain, officialDrawn, x - gx, y - gy, out);
    for (const [wx, wy] of CARDINAL_STEPS) {
      // Perpendicular sides: grass on one, water on the other.
      if (wx * gx + wy * gy !== 0 || !isWaterKind(kindAt(wx, wy))) continue;
      // The 2x2 block grows seaward and away from the grass.
      for (const [bx, by] of [
        [wx, wy],
        [-gx, -gy],
        [wx - gx, wy - gy]
      ] as const) {
        addEngineWater(terrain, officialDrawn, x + bx, y + by, out);
      }
    }
  }
}

function addEngineWater(
  terrain: readonly (readonly WaterTerrainKind[])[],
  officialDrawn: Uint8Array,
  x: number,
  y: number,
  out: Set<number>
): void {
  if (x < 0 || y < 0 || x >= W || y >= H || officialDrawn[y * W + x] === 1) return;
  if (isWaterKind(terrain[y]![x])) out.add(y * W + x);
}

function isWaterKind(kind: WaterTerrainKind | undefined): boolean {
  return kind === 'water' || kind === 'water_deep';
}

const SHORE_BACKING_MAX_PASSES = 4 as const;
/**
 * Reach of an engine beach from the sea (beach width, its noisy widening, then its backing):
 * FireRed plain-grass pieces this close to the engine sea are painted by the engine instead (same
 * look), so the beach can grow its sand backing and round its joint with the grass.
 */
const SHORE_GRASS_RELEASE_TILES = 4 as const;

/** 1 on erased world tiles within the beach reach of the engine sea. */
function markShoreGrassPieces(layout: Uint8Array, erase: Uint8Array): Uint8Array {
  const sea = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (erase[i] === 1 && layout[i] === OFFICIAL_TILE_MATERIAL_CODES.water) sea[i] = 1;
  }
  const dist = computeGridChebyshevDistance(
    sea,
    OFFICIAL_KANTO_GRID_WIDTH,
    OFFICIAL_KANTO_GRID_HEIGHT,
    SHORE_GRASS_RELEASE_TILES
  );
  const out = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (erase[i] === 1 && sea[i] === 0 && dist[i]! <= SHORE_GRASS_RELEASE_TILES) out[i] = 1;
  }
  return out;
}

function touchesKind(
  terrain: readonly (readonly WaterTerrainKind[])[],
  x: number,
  y: number,
  test: (kind: WaterTerrainKind) => boolean
): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const kind = terrain[y + dy]?.[x + dx];
      if ((dx !== 0 || dy !== 0) && kind !== undefined && test(kind)) return true;
    }
  }
  return false;
}

/**
 * Continent's sand backing (`ensureCoastalSand2x2Backing`): the autotiler draws a sand tile with
 * water anywhere around it (diagonals too) as a pure shore piece, so grass beside such a tile meets
 * it with a hard straight seam instead of the rounded sand edge. Engine grass in the 8-neighbourhood
 * of a shore sand tile turns to sand, so every grass/sand joint gets its rounded piece.
 */
function ensureSandBackingBehindShore(
  terrain: WaterTerrainKind[][],
  input: TerrainSynthesisInput
): void {
  const isWater = (kind: WaterTerrainKind): boolean => kind === 'water' || kind === 'water_deep';
  for (let pass = 0; pass < SHORE_BACKING_MAX_PASSES; pass++) {
    const toSand: number[] = [];
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (terrain[y]![x] !== 'sand' || !touchesKind(terrain, x, y, isWater)) continue;
        collectBackingGrass(terrain, input, x, y, toSand);
      }
    }
    if (toSand.length === 0) return;
    for (const idx of toSand) terrain[Math.floor(idx / W)]![idx % W] = 'sand';
  }
}

function collectBackingGrass(
  terrain: readonly (readonly WaterTerrainKind[])[],
  input: TerrainSynthesisInput,
  x: number,
  y: number,
  out: number[]
): void {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const idx = (y + dy) * W + x + dx;
      if (terrain[y + dy]![x + dx] !== 'grass' || input.officialDrawn[idx] === 1) continue;
      if (input.mountainMask[idx] === 1) continue;
      out.push(idx);
    }
  }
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
  mountainNoise: SimplexNoise,
  terraces: OfficialTerraces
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
  // Tier 1 meets kept FireRed grass, forest or water as engine art on both sides; only the plateau
  // continuing a kept FireRed mountain (the seam) must keep its exact outline.
  const keptMountain = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    keptMountain[i] =
      erase[i] !== 1 && materials[i] === OFFICIAL_TILE_MATERIAL_CODES.mountain ? 1 : 0;
  }
  const keptMountainDist = computeBfsDistanceField(keptMountain, SEAM_TIER1_ONLY_TILES + 1);
  const rectifiable = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    if (erase[i] === 1 && keptMountainDist[i]! > SEAM_TIER1_ONLY_TILES) rectifiable[i] = 1;
  }
  for (let pass = 0; pass < TERRACE_RECTIFY_MAX_PASSES; pass++) {
    const walls = rectifyTerraceSouthWalls(heightmap, rectifiable);
    const bands = enforceTerraceFloorBands(heightmap);
    if (!walls && !bands) break;
    enforceSingleStepTerraces(heightmap);
  }
  continueOfficialTerraces(heightmap, erase, keptMountain, terraces);
  return heightmap;
}

/**
 * Tiles a plateau continuing elevated FireRed land keeps at that land's floor past the frame: the
 * frame forest continues 4 tiles on top of it, and the rim starts right after.
 */
const ELEVATED_PLATEAU_TILES = 5 as const;
/** Lowland and beach (tiles) the rock grown behind a frame terrace leaves before the sea. */
const GROWN_ROCK_SHORE_GAP_TILES = 5 as const;

/** Kept FireRed terraces the engine continues, on the backdrop grid. */
interface OfficialTerraces {
  /** FireRed level of every mountain tile and of the elevated land (`TERRACE_LEVEL_NONE` elsewhere). */
  readonly levels: Int8Array;
  /** Kept FireRed land (not rock) standing on an upper terrace, near the world frame. */
  readonly elevatedLand: Uint8Array;
}

/**
 * Kept FireRed land standing on an upper terrace within a floor band of the
 * world frame; its level is written into `terraceLevels` (capped at the engine's highest tier).
 */
function collectElevatedFrameLand(
  landLevels: Int8Array,
  officialDrawn: Uint8Array,
  terraceLevels: Int8Array
): Uint8Array {
  const elevated = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let y = 0; y < OFFICIAL_KANTO_GRID_HEIGHT; y++) {
    for (let x = 0; x < OFFICIAL_KANTO_GRID_WIDTH; x++) {
      const frameDist = Math.min(
        x,
        y,
        OFFICIAL_KANTO_GRID_WIDTH - 1 - x,
        OFFICIAL_KANTO_GRID_HEIGHT - 1 - y
      );
      const idx = (y + M) * W + x + M;
      if (frameDist >= TERRACE_SOUTH_BAND_TILES || officialDrawn[idx] !== 1) continue;
      if (landLevels[idx]! < MOUNTAIN_UPPER_TIER) continue;
      elevated[idx] = 1;
      terraceLevels[idx] = Math.min(MOUNTAIN_MAX_TIER, landLevels[idx]!);
    }
  }
  return elevated;
}

/** Engine floor for a FireRed level: faces and ground-level rock read as the first floor. */
function clampTerraceLevel(level: number): number {
  if (level === TERRACE_LEVEL_NONE) return 1;
  return Math.min(MOUNTAIN_MAX_TIER, Math.max(1, level));
}

/** FireRed terrace levels on the backdrop grid (`TERRACE_LEVEL_NONE` outside the world). */
function padTerraceLevels(worldLevels: Int8Array): Int8Array {
  const padded = new Int8Array(BACKDROP_TOTAL_TILES).fill(TERRACE_LEVEL_NONE);
  for (let y = 0; y < OFFICIAL_KANTO_GRID_HEIGHT; y++) {
    const rowStart = (y + M) * W + M;
    for (let x = 0; x < OFFICIAL_KANTO_GRID_WIDTH; x++) {
      padded[rowStart + x] = worldLevels[y * OFFICIAL_KANTO_GRID_WIDTH + x]!;
    }
  }
  return padded;
}

/**
 * 8-neighbour steps: floors spread with square corners, the shape of FireRed terraces (4-neighbour
 * spreading turns every corner into a diagonal staircase).
 */
const TERRACE_SPREAD_STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1]
];

/**
 * Floor each engine tile inherits from the kept FireRed mountain it grows out of: the level of the
 * nearest kept mountain tile (through engine tiles only), one level less per floor band walked.
 * `0` where no kept mountain is within reach.
 */
function inheritTerraceFloors(
  isEngineTile: (idx: number) => boolean,
  keptMountain: Uint8Array,
  terraceLevels: Int8Array,
  bandTiles: number
): Uint8Array {
  const floor = new Uint8Array(BACKDROP_TOTAL_TILES);
  const source = new Uint8Array(BACKDROP_TOTAL_TILES);
  const dist = new Uint16Array(BACKDROP_TOTAL_TILES);
  const queue = new Int32Array(BACKDROP_TOTAL_TILES);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    if (keptMountain[i] !== 1) continue;
    source[i] = clampTerraceLevel(terraceLevels[i]!);
    queue[tail++] = i;
  }
  const reach = MOUNTAIN_MAX_TIER * bandTiles;
  while (head < tail) {
    const idx = queue[head++]!;
    if (dist[idx]! >= reach) continue;
    const x = idx % W;
    const y = Math.floor(idx / W);
    for (const [dx, dy] of TERRACE_SPREAD_STEPS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      if (source[n] !== 0 || !isEngineTile(n)) continue;
      source[n] = source[idx]!;
      dist[n] = dist[idx]! + 1;
      const steps = Math.floor((dist[n] - 1) / bandTiles);
      floor[n] = Math.max(0, source[n] - steps);
      queue[tail++] = n;
    }
  }
  return floor;
}

/**
 * A FireRed terrace that reaches the world frame needs rock outside to close its outline: margin
 * land right behind an upper frame terrace becomes engine mountain (one tile per level), so the
 * terrace can step down to the ground before the coast.
 */
function growMarginMountainBehindFrameTerraces(
  erase: Uint8Array,
  materials: Uint8Array,
  terraceLevels: Int8Array,
  elevatedLand: Uint8Array
): void {
  const water = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    water[i] = materials[i] === OFFICIAL_TILE_MATERIAL_CODES.water ? 1 : 0;
  }
  const distToWater = computeBfsDistanceField(water, GROWN_ROCK_SHORE_GAP_TILES);
  const isMarginLand = (idx: number): boolean => {
    const x = (idx % W) - M;
    const y = Math.floor(idx / W) - M;
    const outside =
      x < 0 || y < 0 || x >= OFFICIAL_KANTO_GRID_WIDTH || y >= OFFICIAL_KANTO_GRID_HEIGHT;
    return outside && distToWater[idx]! >= GROWN_ROCK_SHORE_GAP_TILES;
  };
  const keptMountain = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    // Drawn as FireRed mountain: a mountain tile the layout turned into grass is not a terrace.
    const kept =
      erase[i] !== 1 &&
      materials[i] === OFFICIAL_TILE_MATERIAL_CODES.mountain &&
      terraceLevels[i] !== TERRACE_LEVEL_NONE;
    keptMountain[i] = kept ? 1 : 0;
  }
  // Only right behind the terrace itself (or round a world corner): never in front of the
  // ground-level FireRed land beside it, whose forest and grass continue into the margin.
  const isBehindTerrace = (idx: number): boolean => {
    const x = (idx % W) - M;
    const y = Math.floor(idx / W) - M;
    const fx = Math.min(OFFICIAL_KANTO_GRID_WIDTH - 1, Math.max(0, x));
    const fy = Math.min(OFFICIAL_KANTO_GRID_HEIGHT - 1, Math.max(0, y));
    if (fx !== x && fy !== y) return isMarginLand(idx);
    const frame = (fy + M) * W + fx + M;
    return isMarginLand(idx) && (keptMountain[frame] === 1 || elevatedLand[frame] === 1);
  };
  const floor = inheritTerraceFloors(isBehindTerrace, keptMountain, terraceLevels, 1);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    // Only the rock an upper floor needs to step down: the first floor already meets the margin.
    if (floor[i]! < MOUNTAIN_UPPER_TIER || erase[i] === 1) continue;
    erase[i] = 1;
    materials[i] = OFFICIAL_TILE_MATERIAL_CODES.mountain;
  }
  // Elevated land continues as a whole plateau (wide enough for its forest to end whole on
  // top) and then steps down to the first floor.
  const plateau = inheritTerraceFloors(
    isBehindTerrace,
    elevatedLand,
    terraceLevels,
    ELEVATED_PLATEAU_TILES
  );
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    if (plateau[i] === 0 || erase[i] === 1) continue;
    erase[i] = 1;
    materials[i] = OFFICIAL_TILE_MATERIAL_CODES.mountain;
  }
}

/**
 * Continues every kept FireRed terrace into the engine mountain at its own floor (levels from
 * `officialKantoTerraceLevels.ts`): the kept seam takes FireRed's level, and each engine tile
 * inherits the floor of the kept mountain it grows out of, stepping down one level per floor band.
 * Terraces therefore close with their whole outline instead of stopping at the seam or the frame.
 */
function continueOfficialTerraces(
  heightmap: number[][],
  erase: Uint8Array,
  keptMountain: Uint8Array,
  terraces: OfficialTerraces
): void {
  const terraceLevels = terraces.levels;
  const keptTerrace = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    keptTerrace[i] = keptMountain[i]! | terraces.elevatedLand[i]!;
    // Elevated FireRed land is ground on top of a terrace: the engine sees it at that floor.
    if (terraces.elevatedLand[i] === 1) heightmap[Math.floor(i / W)]![i % W] = terraceLevels[i]!;
  }
  const floor = inheritTerraceFloors(
    (idx) => erase[idx] === 1,
    keptTerrace,
    terraceLevels,
    TERRACE_SOUTH_BAND_TILES
  );
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    const row = heightmap[Math.floor(i / W)]!;
    const x = i % W;
    if (row[x] === 0) continue;
    if (erase[i] === 1) row[x] = Math.max(row[x]!, floor[i]!);
    else if (keptMountain[i] === 1) row[x] = clampTerraceLevel(terraceLevels[i]!);
  }
  // Tiles touching a kept FireRed mountain stand on its floor, whatever else asks otherwise.
  const seamPinned = new Uint8Array(BACKDROP_TOTAL_TILES);
  const pinned = new Uint8Array(BACKDROP_TOTAL_TILES);
  // The plateau continuing elevated land keeps that floor whole, however close the coast is.
  const plateauFloor = inheritTerraceFloors(
    (idx) => erase[idx] === 1,
    terraces.elevatedLand,
    terraceLevels,
    ELEVATED_PLATEAU_TILES
  );
  const plateauDist = computeGridChebyshevDistance(
    terraces.elevatedLand,
    W,
    H,
    ELEVATED_PLATEAU_TILES
  );
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    if (erase[i] !== 1) continue;
    const seamFloor = keptFloorBeside(keptMountain, terraceLevels, i);
    if (seamFloor > 0) {
      // The floor of the kept tile it touches side by side, not of one met across a corner.
      heightmap[Math.floor(i / W)]![i % W] = seamFloor;
      seamPinned[i] = 1;
      pinned[i] = 1;
    } else if (plateauFloor[i]! > 0 && plateauDist[i]! <= ELEVATED_PLATEAU_TILES) {
      heightmap[Math.floor(i / W)]![i % W] = plateauFloor[i]!;
      pinned[i] = 1;
    } else if (touchesKeptMountain(keptTerrace, i)) {
      pinned[i] = 1;
    }
  }
  enforceFloorBandsAmongEngineTiles(heightmap, erase, keptTerrace, pinned);
  capEngineTilesAroundSeam(heightmap, erase, seamPinned);
  stepDownFromHigherEngineTiles(heightmap, erase, seamPinned);
  fillOneTileTerraceSlots(heightmap, erase);
  lowerOneTileTerraceKnobs(heightmap, erase, seamPinned);
  trimOneTileMountainThreads(heightmap, erase, pinned);
}

/** Floor of the kept FireRed mountain tile touching `idx` side by side (`0` when none does). */
function keptFloorBeside(keptMountain: Uint8Array, terraceLevels: Int8Array, idx: number): number {
  const x = idx % W;
  const y = Math.floor(idx / W);
  for (const [dx, dy] of CARDINAL_STEPS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const n = ny * W + nx;
    if (keptMountain[n] === 1) return clampTerraceLevel(terraceLevels[n]!);
  }
  return 0;
}

/**
 * First-floor engine mountain one tile thick (open ground on both sides of a row or a column)
 * cannot be drawn as a closed cliff: it goes back to open ground.
 */
function trimOneTileMountainThreads(
  heightmap: number[][],
  erase: Uint8Array,
  pinned: Uint8Array
): void {
  for (let pass = 0; pass < TERRACE_KNOB_MAX_PASSES; pass++) {
    let changed = false;
    for (let y = 1; y < H - 1; y++) {
      const row = heightmap[y]!;
      for (let x = 1; x < W - 1; x++) {
        const idx = y * W + x;
        if (row[x] !== 1 || erase[idx] !== 1 || pinned[idx] === 1) continue;
        const thinInRow = row[x - 1] === 0 && row[x + 1] === 0;
        const thinInColumn = heightmap[y - 1]![x] === 0 && heightmap[y + 1]![x] === 0;
        if (!thinInRow && !thinInColumn) continue;
        row[x] = 0;
        changed = true;
      }
    }
    if (!changed) return;
  }
}

/** Passes of the knob cleanup: a one-tile finger erodes one tile per pass from its tip. */
const TERRACE_KNOB_MAX_PASSES = 64 as const;

/**
 * An upper-tier engine tile standing alone above both neighbours of a row or a column (a one-tile
 * knob or finger) drops one level, unless a higher tile beside it needs it as a step. A knob
 * pinned to a kept FireRed floor cannot drop: the two tiles beside it rise to its level instead.
 */
function lowerOneTileTerraceKnobs(
  heightmap: number[][],
  erase: Uint8Array,
  seamPinned: Uint8Array
): void {
  for (let pass = 0; pass < TERRACE_KNOB_MAX_PASSES; pass++) {
    let changed = false;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const idx = y * W + x;
        const height = heightmap[y]![x]!;
        if (height < MOUNTAIN_UPPER_TIER || erase[idx] !== 1) continue;
        const knobInRow = heightmap[y]![x - 1]! < height && heightmap[y]![x + 1]! < height;
        const knobInColumn = heightmap[y - 1]![x]! < height && heightmap[y + 1]![x]! < height;
        if (!knobInRow && !knobInColumn) continue;
        if (seamPinned[idx] === 1) {
          const sides = knobInRow ? [idx - 1, idx + 1] : [idx - W, idx + W];
          changed = widenPinnedKnob(heightmap, { erase, seamPinned }, sides, height) || changed;
        } else if (!hasNeighborAbove(heightmap, x, y, height)) {
          heightmap[y]![x] = height - 1;
          changed = true;
        }
      }
    }
    if (!changed) return;
  }
}

/** Raises the engine tiles in `sides` to `height` when that leaves no two-level drop around them. */
function widenPinnedKnob(
  heightmap: number[][],
  masks: { readonly erase: Uint8Array; readonly seamPinned: Uint8Array },
  sides: readonly number[],
  height: number
): boolean {
  // Both sides must be the engine's own: beside a kept FireRed tile the step is FireRed's.
  if (sides.some((side) => masks.erase[side] !== 1)) return false;
  let changed = false;
  for (const side of sides) {
    const x = side % W;
    const y = Math.floor(side / W);
    if (masks.erase[side] !== 1 || masks.seamPinned[side] === 1) continue;
    if (heightmap[y]![x]! >= height || hasNeighborBelow(heightmap, x, y, height - 1)) continue;
    heightmap[y]![x] = height;
    changed = true;
  }
  return changed;
}

function hasNeighborAbove(
  heightmap: readonly (readonly number[])[],
  x: number,
  y: number,
  height: number
): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (heightmap[y + dy]![x + dx]! > height) return true;
    }
  }
  return false;
}

/**
 * An engine tile squeezed between two higher tiles (a one-tile slot no cliff piece can draw) rises
 * to the lower of the two, unless that would leave a two-level drop beside it.
 */
function fillOneTileTerraceSlots(heightmap: number[][], erase: Uint8Array): void {
  for (let y = 1; y < H - 1; y++) {
    const row = heightmap[y]!;
    for (let x = 1; x < W - 1; x++) {
      if (erase[y * W + x] !== 1) continue;
      const acrossRow = Math.min(row[x - 1]!, row[x + 1]!);
      const acrossColumn = Math.min(heightmap[y - 1]![x]!, heightmap[y + 1]![x]!);
      const raised = Math.max(acrossRow, acrossColumn);
      if (raised > row[x]! && !hasNeighborBelow(heightmap, x, y, raised - 1)) row[x] = raised;
    }
  }
}

/** True when the tile and its 8 neighbours share one height (plain plateau floor, no cliff). */
/**
 * FireRed's elevated land is grass on top (the Indigo Plateau): the flat engine plateau right
 * behind it, in a straight line from the frame, is grass too, not bare rock.
 */
function collectPlateauGrassTiles(
  heightmap: readonly (readonly number[])[],
  elevatedLand: Uint8Array,
  officialDrawn: Uint8Array
): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    if (elevatedLand[i] !== 1) continue;
    const x = i % W;
    const y = Math.floor(i / W);
    const height = heightmap[y]![x]!;
    for (const [dx, dy] of CARDINAL_STEPS) {
      for (let step = 1; step <= ELEVATED_PLATEAU_TILES; step++) {
        const nx = x + dx * step;
        const ny = y + dy * step;
        if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= H - 1) break;
        const idx = ny * W + nx;
        if (elevatedLand[idx] === 1 || heightmap[ny]![nx] !== height) break;
        if (!isPlateauTopOrSouthLip(heightmap, nx, ny)) break;
        if (officialDrawn[idx] !== 1 && !seen.has(idx)) {
          seen.add(idx);
          out.push(idx);
        }
      }
    }
  }
  return out;
}

/**
 * Flat top, or the lip above a south face: the face itself is drawn on the row below, so the lip
 * can be grass up to the edge like FireRed's own plateau. Side and back walls sit on their tile.
 */
function isPlateauTopOrSouthLip(
  heightmap: readonly (readonly number[])[],
  bx: number,
  by: number
): boolean {
  const height = heightmap[by]![bx]!;
  for (let dy = -1; dy <= 0; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (heightmap[by + dy]?.[bx + dx] !== height) return false;
    }
  }
  return true;
}

function isFlatPlateauTile(
  heightmap: readonly (readonly number[])[],
  bx: number,
  by: number
): boolean {
  const height = heightmap[by]![bx]!;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (heightmap[by + dy]?.[bx + dx] !== height) return false;
    }
  }
  return true;
}

function touchesKeptMountain(keptMountain: Uint8Array, idx: number): boolean {
  const x = idx % W;
  const y = Math.floor(idx / W);
  for (const [dx, dy] of CARDINAL_STEPS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    if (keptMountain[ny * W + nx] === 1) return true;
  }
  return false;
}

/**
 * Every engine tile of a tier keeps the floor band of the tier below around it. Kept FireRed
 * mountain does not count (the raster draws its own terraces there) and tiles touching it stay
 * pinned at its floor: a mismatch there would be a terrace edge nobody draws.
 */
function enforceFloorBandsAmongEngineTiles(
  heightmap: number[][],
  erase: Uint8Array,
  keptMountain: Uint8Array,
  pinned: Uint8Array
): void {
  for (let pass = 0; pass < MOUNTAIN_MAX_TIER; pass++) {
    let changed = false;
    for (let y = 0; y < H; y++) {
      const row = heightmap[y]!;
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const tier = row[x]!;
        if (tier < 2 || erase[idx] !== 1 || pinned[idx] === 1) continue;
        if (!hasEngineTileBelowInBand(heightmap, keptMountain, x, y, tier - 1)) continue;
        row[x] = tier - 1;
        changed = true;
      }
    }
    if (!changed) return;
  }
}

/**
 * Where a pinned terrace has no room for full floor bands, the engine still steps down one level
 * per tile (as FireRed does on its own tight terraces) instead of dropping two levels at once.
 */
function stepDownFromHigherEngineTiles(
  heightmap: number[][],
  erase: Uint8Array,
  seamPinned: Uint8Array
): void {
  for (let tier = MOUNTAIN_MAX_TIER; tier > 2; tier--) {
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (erase[y * W + x] !== 1 || heightmap[y]![x] !== tier) continue;
        raiseEngineNeighbors(heightmap, { erase, seamPinned }, x, y, tier - 1);
      }
    }
  }
}

/**
 * No engine tile stands more than one level per tile above a seam-pinned one: the floor a kept
 * FireRed mountain fixes at the seam wins over a plateau or a terrace rising beside it.
 */
function capEngineTilesAroundSeam(
  heightmap: number[][],
  erase: Uint8Array,
  seamPinned: Uint8Array
): void {
  const cap = new Uint8Array(BACKDROP_TOTAL_TILES).fill(MOUNTAIN_MAX_TIER);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    if (seamPinned[i] === 1) cap[i] = heightmap[Math.floor(i / W)]![i % W]!;
  }
  for (let pass = 0; pass < MOUNTAIN_MAX_TIER; pass++) {
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const idx = y * W + x;
        if (erase[idx] !== 1 || seamPinned[idx] === 1) continue;
        cap[idx] = Math.min(cap[idx]!, lowestCapAround(cap, erase, idx) + 1);
      }
    }
  }
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    if (erase[i] !== 1) continue;
    const row = heightmap[Math.floor(i / W)]!;
    if (row[i % W]! > cap[i]!) row[i % W] = cap[i]!;
  }
}

function lowestCapAround(cap: Uint8Array, erase: Uint8Array, idx: number): number {
  let lowest: number = MOUNTAIN_MAX_TIER;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const n = idx + dy * W + dx;
      if (erase[n] === 1) lowest = Math.min(lowest, cap[n]!);
    }
  }
  return lowest;
}

/** Raises the engine tiles around (x, y) that sit below `floor` up to it. */
function raiseEngineNeighbors(
  heightmap: number[][],
  masks: { readonly erase: Uint8Array; readonly seamPinned: Uint8Array },
  x: number,
  y: number,
  floor: number
): void {
  for (let dy = -1; dy <= 1; dy++) {
    const row = heightmap[y + dy]!;
    for (let dx = -1; dx <= 1; dx++) {
      const idx = (y + dy) * W + x + dx;
      if (masks.erase[idx] !== 1 || masks.seamPinned[idx] === 1) continue;
      if (row[x + dx]! < floor) row[x + dx] = floor;
    }
  }
}

function hasEngineTileBelowInBand(
  heightmap: readonly (readonly number[])[],
  keptMountain: Uint8Array,
  x: number,
  y: number,
  tier: number
): boolean {
  const band = TERRACE_MIN_BAND_TILES;
  for (let ny = Math.max(0, y - band); ny <= Math.min(H - 1, y + TERRACE_SOUTH_BAND_TILES); ny++) {
    for (let nx = Math.max(0, x - band); nx <= Math.min(W - 1, x + band); nx++) {
      if (keptMountain[ny * W + nx] !== 1 && heightmap[ny]![nx]! < tier) return true;
    }
  }
  return false;
}

/** Shortest south cliff run Continent allows (`rectifyHeightmap`): longer runs, no 1-tile stairs. */
const TERRACE_MIN_SOUTH_WALL_RUN = 3 as const;
/** Summit tiers may keep 2-tile south walls, as in Continent. */
const TERRACE_SUMMIT_MIN_SOUTH_WALL_RUN = 2 as const;
const TERRACE_SUMMIT_TIER = 4 as const;
const TERRACE_RECTIFY_MAX_PASSES = 8 as const;

/**
 * Continent's south wall rule on the engine terraces: a south cliff shorter than the minimum run
 * (a diagonal drawn as 1-tile stairs) is lowered one tier, so terrace edges read as straight runs.
 * Only tiles inside `allowed` change: the seam band and every kept tile stay as they are.
 */
function rectifyTerraceSouthWalls(heightmap: number[][], allowed: Uint8Array): boolean {
  let changed = false;
  for (let tier = MOUNTAIN_MAX_TIER; tier >= 1; tier--) {
    const minRun =
      tier >= TERRACE_SUMMIT_TIER ? TERRACE_SUMMIT_MIN_SOUTH_WALL_RUN : TERRACE_MIN_SOUTH_WALL_RUN;
    // Bottom-up: lowering a wall exposes the tile above it, which is checked next.
    for (let y = H - 2; y >= 1; y--) {
      if (lowerShortSouthWallsInRow(heightmap, y, tier, minRun, allowed)) changed = true;
    }
  }
  return changed;
}

function lowerShortSouthWallsInRow(
  heightmap: number[][],
  y: number,
  tier: number,
  minRun: number,
  allowed: Uint8Array
): boolean {
  const row = heightmap[y]!;
  const below = heightmap[y + 1]!;
  let changed = false;
  let start = -1;
  for (let x = 0; x <= W; x++) {
    if (x < W && row[x]! >= tier && below[x]! < tier) {
      if (start === -1) start = x;
      continue;
    }
    if (start !== -1 && x - start < minRun) {
      for (let k = start; k < x; k++) {
        if (row[k] !== tier || allowed[y * W + k] !== 1) continue;
        row[k] = tier - 1;
        changed = true;
      }
    }
    start = -1;
  }
  return changed;
}

/**
 * Re-applies the floor band of `refineTerraces` after walls moved: every Tier 2+ tile keeps the
 * full band of the tier below around it, or drops one tier (no cramped double cliffs).
 */
function enforceTerraceFloorBands(heightmap: number[][]): boolean {
  let changed = false;
  for (let tier = MOUNTAIN_UPPER_TIER; tier <= MOUNTAIN_MAX_TIER; tier++) {
    const lower = new Uint8Array(BACKDROP_TOTAL_TILES);
    for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
      if (heightmap[Math.floor(i / W)]![i % W]! >= tier - 1) lower[i] = 1;
    }
    const fits = erodeWindow(lower, TERRACE_MIN_BAND_TILES, TERRACE_SOUTH_BAND_TILES);
    for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
      const row = heightmap[Math.floor(i / W)]!;
      if (row[i % W]! < tier || fits[i] === 1) continue;
      row[i % W] = tier - 1;
      changed = true;
    }
  }
  return changed;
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

  // Pass A: Main organic filler forests (2x2 trunk stride with organic jitter + sunlit clearings).
  // Oaks go first: placed row by row together, the narrower pines took the room every 3-wide oak
  // needed and most oaks fell back to pines. Pines then fill the slots left.
  const slotFilled = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (const oaksOnly of [true, false]) placeTreeSlots(oaksOnly);

  function placeTreeSlots(oaksOnly: boolean): void {
    for (let y = 1; y < H - TREE_CANOPY_H; y += 2) {
      for (let x = 1; x < W - TREE_CANOPY_W; x += 2) {
        if (slotFilled[y * W + x] === 1) continue;
        const jitterX =
          forestNoise.noise2D(x * JITTER_NOISE_SCALE, y * JITTER_NOISE_SCALE) >
          TREE_JITTER_THRESHOLD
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
          if (tryPlaceFillerTree(px, py, oaksOnly)) {
            slotFilled[y * W + x] = 1;
            break;
          }
        }
      }
    }
  }

  /**
   * Places one filler tree on the 2x2 slot whose canopy top is (px, py); false when rejected.
   * `oaksOnly` (first pass) places only trees whose preferred species is an oak.
   * Like the continent engine: each species keeps its real sprite size (oak 3x4, pine 2x3), the
   * stored `y` is the trunk row the renderer anchors to, trunks (base and shadow) never overlap,
   * and the whole drawn sprite stays off official tiles and play.
   */
  function tryPlaceFillerTree(px: number, py: number, oaksOnly: boolean): boolean {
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
    if (oaksOnly && preferred === PREFAB_TREE_PINE) return false;
    // An oak that does not fit even after the oak pass falls back to a pine (like the engine's
    // dense forests).
    const candidates =
      oaksOnly || preferred === PREFAB_TREE_PINE ? [preferred] : [preferred, PREFAB_TREE_PINE];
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
  const forestInput: ForestStitchInput = {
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
  };
  const forest = stitchOfficialForests(forestInput);
  const shoreGrass = markShoreGrassPieces(layoutWorld, eraseWorld);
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
    if (shoreGrass[i] === 1 && layers.tileIds[rasterTileRemap[i]!] === forest.plainGrass) {
      rasterTileRemap[i] = -1;
    }
    officialDrawnWorld[i] = rasterTileRemap[i] === -1 ? 0 : 1;
  }
  // The ocean margin is engine-painted too (padding with 0 = not preserved).
  const preservationMask = padWorldLayer(preservationWorld, 0);
  const officialDrawn = padWorldLayer(officialDrawnWorld, 0);
  // The margin continues what is drawn at the frame: kept tiles show their original material,
  // whatever the regenerated layout planned for them.
  const drawnLayoutWorld = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    drawnLayoutWorld[i] = eraseWorld[i] === 1 ? layoutWorld[i]! : layers.materialBytes[i]!;
  }
  const marginLand = synthesizeMarginLand({
    margin: M,
    layout: drawnLayoutWorld,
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
  // Floor of every kept FireRed mountain tile, read from the raster's own cliff pieces: the engine
  // continues each terrace from that floor instead of from a flat plateau.
  const terraceInput = { tileIds: layers.tileIds, materials: layers.materialBytes };
  const rockLevels = readOfficialTerraceLevels(terraceInput).levels;
  const terraceLevels = padTerraceLevels(rockLevels);
  // FireRed land standing on a terrace (the Indigo Plateau is grass on a cliff) is cut by the
  // frame too: the margin continues it at its level and closes it with its own cliffs.
  const elevatedLand = collectElevatedFrameLand(
    padTerraceLevels(readOfficialLandLevels(terraceInput, rockLevels)),
    officialDrawn,
    terraceLevels
  );
  growMarginMountainBehindFrameTerraces(erase, materials, terraceLevels, elevatedLand);
  keepMountainsOffShore(erase, materials, preservationMask);
  keepCliffFeetOffFillerPieces(erase, materials, officialDrawn, preservationMask);

  const heightmap = synthesizeStitchedMountains(erase, materials, mountainNoise, {
    levels: terraceLevels,
    elevatedLand
  });
  const mountainMask = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    mountainMask[i] = heightmap[Math.floor(i / W)]![i % W]! > 0 ? 1 : 0;
  }
  const rawTerrain = synthesizeTerrainCoastAndWater({
    gridBytes,
    materials,
    preservationMask,
    officialDrawn,
    mountainMask,
    coastNoise
  });

  const seaRocks = sealEngineSeaLikeContinent(rawTerrain, officialDrawn, normalizedSeed);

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

  // FireRed's map ends mid-forest: the walls cut by the world frame continue into the margin with
  // FireRed's own pieces (ground decals), then the engine grows its trees beyond them.
  const terrainGrid = geo.sanitizedWaterMatrix;
  const elevatedPlateauDist = computeGridChebyshevDistance(
    elevatedLand,
    W,
    H,
    ELEVATED_PLATEAU_TILES
  );
  const frameDecals: WildernessPropPlacement[] = continueForestsPastFrame({
    ...forestInput,
    drawnRemap: rasterTileRemap,
    needsGrassUnderForest: (x, y) => (heightmap[y + M]?.[x + M] ?? 0) > 0,
    isMarginLand: (x, y) => {
      const bx = x + M;
      const by = y + M;
      if (bx < 0 || by < 0 || bx >= W || by >= H) return false;
      // Open grass only, and never the row under an engine cliff (its south face is drawn there).
      // ...or the flat top of the plateau that continues elevated FireRed land past the frame.
      if (heightmap[by]![bx]! > 0) {
        return (
          elevatedPlateauDist[by * W + bx]! <= ELEVATED_PLATEAU_TILES &&
          isFlatPlateauTile(heightmap, bx, by)
        );
      }
      const underCliff = by > 0 && heightmap[by - 1]![bx]! > 0;
      return terrainGrid[by]![bx] === 'grass' && !underCliff;
    }
  }).map(({ x, y, sourceIndex }) => ({
    type: 'flower',
    x: x + M,
    y: y + M,
    prefabFile: encodeOfficialRasterTileKey(sourceIndex)
  }));
  for (const decal of frameDecals) officialDrawn[decal.y * W + decal.x] = 1;
  const plainGrassSource = layers.tileIds.indexOf(forest.plainGrass);
  for (const idx of collectPlateauGrassTiles(heightmap, elevatedLand, officialDrawn)) {
    if (plainGrassSource < 0) break;
    frameDecals.push({
      type: 'flower',
      x: idx % W,
      y: Math.floor(idx / W),
      prefabFile: encodeOfficialRasterTileKey(plainGrassSource)
    });
    officialDrawn[idx] = 1;
  }

  const keptForest = new Uint8Array(BACKDROP_TOTAL_TILES);
  for (let i = 0; i < BACKDROP_TOTAL_TILES; i++) {
    const official = preservationMask[i] === 1 || officialDrawn[i] === 1;
    keptForest[i] = official && materials[i] === OFFICIAL_TILE_MATERIAL_CODES.forest ? 1 : 0;
  }
  const {
    trees,
    props: engineProps,
    canopyMask
  } = synthesizeFillerTreesAndProps({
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

  const props = [...frameDecals, ...engineProps, ...seaRocks];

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

/**
 * An engine cliff draws its south face on the row below the plateau. Where that row is painted
 * with a stitched FireRed piece (forest or grass continued from the seam), the piece would hide
 * the face and leave the plateau without a south wall: the plateau gives up its last row there, so
 * the face lands on engine-painted ground. Kept FireRed tiles are the seam and stay untouched.
 */
function keepCliffFeetOffFillerPieces(
  erase: Uint8Array,
  materials: Uint8Array,
  officialDrawn: Uint8Array,
  preservationMask: Uint8Array
): void {
  const lowered: number[] = [];
  for (let y = 0; y < H - 1; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      const south = idx + W;
      if (erase[idx] !== 1 || erase[south] === 1) continue;
      if (officialDrawn[south] === 1 && preservationMask[south] !== 1) lowered.push(idx);
    }
  }
  for (const idx of lowered) {
    erase[idx] = 0;
    materials[idx] = OFFICIAL_TILE_MATERIAL_CODES.grass;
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
