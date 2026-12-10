/**
 * scripts/assets/compile_official_kanto_map.ts
 *
 * Offline binary grid compiler for the official FireRed Kanto overworld map.
 * Compiles `test_aventura/assets/raw/kanto_full_official.png` +
 * `test_aventura/data/map/officialKantoTileSemantics.ts` into:
 *   1. `test_aventura/data/map/official_kanto/kanto_official_grid.bin`
 *      (flat 410x400 Uint8Array = 164,000 bytes, row-major y * 410 + x)
 *   2. `test_aventura/data/map/official_kanto/kanto_official_material.bin`
 *      (same layout; per-tile visual material code from `classifyOfficialTileMaterial`)
 *   3. `test_aventura/data/map/official_kanto/kanto_official_tile_ids.bin`
 *      (same layout as little-endian Uint16; unique 16x16 tile id per cell, first-occurrence order)
 *   4. `scratch/kanto_official_collision_debug.png`
 *      (2x color-coded collision audit map: green=walkable, lime=road,
 *      yellow=tall_grass, blue=water, cyan=bridge, orange=ledge,
 *      magenta=gate_portal, dark-red=solid)
 */

import fs from 'node:fs';
import path from 'node:path';

import { isMainModule } from '@francogp/auditor';
import { defineCommand, runMain } from 'citty';
import sharp from 'sharp';

import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TILE_SIZE_PX,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_TILE_SEMANTIC_CODES,
  OFFICIAL_TILE_MATERIAL_CODES,
  OFFICIAL_TILE_SEMANTIC_KINDS,
  classifyOfficialTileMaterial,
  resolveOfficialTileSemantic,
  type OfficialTileMeanRgb,
  type OfficialTileSemanticKind
} from '../../test_aventura/data/map/officialKantoTileSemantics.ts';

const EXPECTED_WIDTH_PX = OFFICIAL_KANTO_GRID_WIDTH * OFFICIAL_KANTO_TILE_SIZE_PX;
const EXPECTED_HEIGHT_PX = OFFICIAL_KANTO_GRID_HEIGHT * OFFICIAL_KANTO_TILE_SIZE_PX;
const RGB_CHANNELS = 3;
const DEBUG_SCALE = 2;
const PERCENT_MULTIPLIER = 100;
const HASH_HEX_LENGTH = 16;

const FNV_OFFSET_BASIS = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const HASH_WORD_MASK = 0xffffffffffffffffn;

const CROP_SOLID_OVERLAY_ALPHA = 0.38;
const CROP_PASSABLE_OVERLAY_ALPHA = 0.45;
const CROP_GRID_BORDER_IMAGE_WEIGHT = 0.4;
const CROP_GRID_BORDER_COLOR_WEIGHT = 0.6;
const AUDIT_SHEET_COLS = 14;
const AUDIT_SHEET_ZOOM = 3;
const AUDIT_CELL_LABEL_H = 14;
const AUDIT_CELL_PAD = 4;
const AUDIT_CELL_BG_RGB: readonly [number, number, number] = [24, 28, 36];
const AUDIT_LABEL_RGB: readonly [number, number, number] = [255, 245, 130];
const AUDIT_DIGIT_ADVANCE = 4;

const AUDIT_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
type AuditDigit = (typeof AUDIT_DIGITS)[number];

const AUDIT_DIGIT_GLYPHS: Readonly<Record<AuditDigit, readonly string[]>> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '001', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111']
};

const SEMANTIC_DEBUG_RGB: Readonly<
  Record<OfficialTileSemanticKind, readonly [number, number, number]>
> = {
  solid: [153, 27, 27],
  walkable: [34, 197, 94],
  road: [134, 239, 172],
  tall_grass: [250, 204, 21],
  water: [37, 99, 235],
  bridge: [6, 182, 212],
  ledge_south: [249, 115, 22],
  ledge_east: [251, 146, 60],
  ledge_west: [234, 88, 12],
  gate_portal: [236, 72, 153],
  deep_water: [15, 23, 82]
};

interface CorridorCheck {
  readonly label: string;
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly allowWater: boolean;
}

const CORRIDOR_CHECKS: readonly CorridorCheck[] = [
  { label: 'Pallet <-> Viridian (via Route 1)', from: [72, 266], to: [72, 200], allowWater: false },
  { label: 'Viridian <-> Route 22', from: [72, 200], to: [25, 202], allowWater: false },
  {
    label: 'Viridian <-> Viridian Forest South Gate',
    from: [72, 200],
    to: [65, 152],
    allowWater: false
  },
  {
    label: 'Viridian Forest North Gate <-> Pewter <-> Route 3 <-> Mt Moon W',
    from: [65, 112],
    to: [173, 57],
    allowWater: false
  },
  {
    label: 'Mt Moon E <-> Route 4 <-> Cerulean',
    from: [200, 56],
    to: [287, 60],
    allowWater: false
  },
  {
    label: 'Cerulean <-> Nugget Bridge <-> Route 25 (Bill House)',
    from: [287, 60],
    to: [350, 10],
    allowWater: false
  },
  {
    label: 'Cerulean <-> Route 5 <-> Saffron North Gate',
    from: [287, 60],
    to: [288, 111],
    allowWater: false
  },
  {
    label: 'Cerulean <-> Route 9 <-> Route 10 (Rock Tunnel N)',
    from: [287, 60],
    to: [396, 75],
    allowWater: false
  },
  {
    label: 'Route 10 N <-> Power Plant (via Surf)',
    from: [396, 75],
    to: [390, 96],
    allowWater: true
  },
  { label: 'Saffron N Gate <-> S Gate', from: [288, 121], to: [288, 157], allowWater: false },
  { label: 'Saffron W Gate <-> E Gate', from: [264, 140], to: [310, 140], allowWater: false },
  {
    label: 'Saffron S Gate <-> Route 6 <-> Vermilion <-> SS Anne Pier',
    from: [288, 168],
    to: [287, 250],
    allowWater: false
  },
  {
    label: 'Vermilion <-> Route 11 <-> R11/R12 Gate',
    from: [287, 212],
    to: [368, 220],
    allowWater: false
  },
  {
    label: 'Saffron W Gate <-> Route 7 <-> Celadon <-> R16 Gate',
    from: [253, 140],
    to: [161, 142],
    allowWater: false
  },
  {
    label: 'Cycling Road R16 W <-> R18 W Gate',
    from: [150, 142],
    to: [171, 319],
    allowWater: false
  },
  {
    label: 'R18 E Gate <-> Fuchsia <-> R15 W Gate',
    from: [182, 319],
    to: [247, 320],
    allowWater: false
  },
  {
    label: 'Fuchsia <-> Route 19 Beach (southbound)',
    from: [215, 336],
    to: [215, 350],
    allowWater: false
  },
  {
    label: 'Route 19 Beach -> Fuchsia (northbound)',
    from: [215, 350],
    to: [215, 336],
    allowWater: false
  },
  {
    label: 'Fuchsia <-> Route 19 <-> Route 20 E <-> Seafoam East Beach (Surf)',
    from: [215, 336],
    to: [161, 384],
    allowWater: true
  },
  {
    label: 'Seafoam East Beach -> Fuchsia (northbound Surf)',
    from: [161, 384],
    to: [215, 336],
    allowWater: true
  },
  {
    label: 'Seafoam West/South Beach <-> Route 20 W <-> Cinnabar <-> Route 21 <-> Pallet (Surf)',
    from: [156, 395],
    to: [72, 266],
    allowWater: true
  },
  {
    label: 'Pallet <-> Route 21 <-> Cinnabar <-> Seafoam West/South Beach (Surf)',
    from: [72, 266],
    to: [156, 395],
    allowWater: true
  },
  {
    label: 'Saffron E Gate <-> Route 8 <-> Lavender <-> Rock Tunnel S',
    from: [321, 140],
    to: [395, 118],
    allowWater: false
  },
  {
    label: 'Lavender <-> Silence Bridge North Gate (R12 N)',
    from: [395, 152],
    to: [398, 165],
    allowWater: false
  },
  {
    label: 'Silence Bridge South Gate (R12) <-> R13 <-> R14 <-> R15 E Gate',
    from: [398, 172],
    to: [258, 320],
    allowWater: false
  },
  {
    label: 'Route 23 Reception N <-> Victory Road S (Surf)',
    from: [8, 182],
    to: [8, 60],
    allowWater: true
  },
  {
    label: 'Victory Road N <-> Indigo Plateau Entrance',
    from: [11, 34],
    to: [11, 17],
    allowWater: false
  }
];

interface AuditCropRegion {
  readonly name: string;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const AUDIT_CROP_REGIONS: readonly AuditCropRegion[] = [
  { name: 'silence_bridge', x0: 368, y0: 125, x1: 410, y1: 292 },
  { name: 'route23_indigo', x0: 0, y0: 0, x1: 44, y1: 222 },
  { name: 'celadon_cycling_north', x0: 128, y0: 120, x1: 265, y1: 205 },
  { name: 'fuchsia_cycling_south', x0: 128, y0: 278, x1: 260, y1: 356 },
  { name: 'cerulean_r9_r10', x0: 252, y0: 0, x1: 410, y1: 122 },
  { name: 'saffron_vermilion', x0: 252, y0: 110, x1: 342, y1: 272 },
  { name: 'cinnabar_seafoam', x0: 54, y0: 342, x1: 235, y1: 400 },
  { name: 'west_kanto_north', x0: 45, y0: 45, x1: 195, y1: 188 },
  { name: 'west_kanto_south', x0: 45, y0: 185, x1: 110, y1: 290 },
  { name: 'routes_13_14_15', x0: 250, y0: 275, x1: 410, y1: 345 },
  { name: 'route4_mtmoon_east', x0: 175, y0: 45, x1: 275, y1: 82 },
  { name: 'route10_rock_tunnel', x0: 382, y0: 62, x1: 408, y1: 86 }
];

interface PlayableWaterSeed {
  readonly label: string;
  readonly x: number;
  readonly y: number;
}

/**
 * Playable FireRed Kanto water anchors inside sea-rock barriers, rivers, canals,
 * and accessible city/route ponds. Any `'water'` cell unreachable from these seeds
 * via 4-neighbor open-water flood-fill is demoted to impassable `'deep_water'` (code 10).
 */
const PLAYABLE_WATER_SEEDS: readonly PlayableWaterSeed[] = [
  // Sea routes inside sea-rock barriers
  { label: 'route19_route20_east_sea', x: 215, y: 355 },
  { label: 'route20_west_route21_sea', x: 72, y: 300 },
  // Vermilion City enclosed harbor bay (inside sea-rock enclosure)
  { label: 'vermilion_harbor_west_cove', x: 270, y: 218 },
  { label: 'vermilion_harbor_dock_north', x: 295, y: 226 },
  // Route 10 river & Power Plant channel
  { label: 'route10_power_plant_river', x: 404, y: 70 },
  // Cerulean Cave canal (west of Nugget Bridge)
  { label: 'cerulean_cave_canal', x: 283, y: 25 },
  // Route 23 river channels (linked through both water badge archways)
  { label: 'route23_river', x: 8, y: 114 },
  // Route 12 Silence Bridge & Route 13 enclosed coastal water pockets (inside sea rocks)
  { label: 'route12_north_west_pocket', x: 393, y: 158 },
  { label: 'route12_gate_west_pocket', x: 393, y: 164 },
  { label: 'route12_mid_upper_pocket', x: 395, y: 180 },
  { label: 'route12_mid_center_pocket', x: 394, y: 195 },
  { label: 'route12_mid_lower_pocket', x: 395, y: 205 },
  { label: 'route12_r11_north_pocket', x: 395, y: 216 },
  { label: 'route12_r11_south_pocket', x: 395, y: 226 },
  { label: 'route12_south_upper_pocket', x: 395, y: 245 },
  { label: 'route12_south_mid_pocket', x: 395, y: 258 },
  { label: 'route12_south_lower_pocket', x: 400, y: 272 },
  // Accessible urban & route ponds
  { label: 'viridian_pond', x: 61, y: 208 },
  { label: 'route22_pond', x: 25, y: 200 },
  { label: 'route6_pond', x: 282, y: 185 },
  { label: 'celadon_pond', x: 206, y: 142 },
  { label: 'fuchsia_pond_sw', x: 204, y: 320 },
  { label: 'fuchsia_pond_se', x: 228, y: 325 },
  { label: 'route25_pond_west', x: 345, y: 10 },
  { label: 'route25_pond_east', x: 356, y: 10 }
];

const DEEP_OCEAN_SENTINELS: readonly (readonly [string, number, number])[] = [
  ['northeast_outer_ocean', 405, 10],
  ['central_filler_bay', 200, 200],
  ['southwest_outer_ocean', 10, 350],
  ['southeast_outer_ocean', 400, 350]
];

function demoteUnnavigableOceanToDeepWater(grid: Uint8Array): {
  readonly navigableWaterTiles: number;
  readonly demotedDeepWaterTiles: number;
} {
  const reachable = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  const queueX = new Int16Array(OFFICIAL_KANTO_TOTAL_TILES);
  const queueY = new Int16Array(OFFICIAL_KANTO_TOTAL_TILES);
  let head = 0;
  let tail = 0;

  const invalidSeeds: string[] = [];
  for (const seed of PLAYABLE_WATER_SEEDS) {
    const idx = seed.y * OFFICIAL_KANTO_GRID_WIDTH + seed.x;
    if (grid[idx] !== OFFICIAL_TILE_SEMANTIC_CODES.water) {
      const actualKind = OFFICIAL_TILE_SEMANTIC_KINDS[grid[idx] ?? 0] ?? 'solid';
      invalidSeeds.push(`${seed.label}@(${seed.x},${seed.y})=${actualKind}`);
      continue;
    }
    if (reachable[idx] === 1) continue;
    reachable[idx] = 1;
    queueX[tail] = seed.x;
    queueY[tail] = seed.y;
    tail++;
  }
  if (invalidSeeds.length > 0) {
    throw new Error(`Invalid playable water seeds: ${invalidSeeds.join(', ')}`);
  }

  while (head < tail) {
    const cx = queueX[head]!;
    const cy = queueY[head]!;
    head++;
    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= OFFICIAL_KANTO_GRID_WIDTH || ny >= OFFICIAL_KANTO_GRID_HEIGHT) {
        continue;
      }
      const nIdx = ny * OFFICIAL_KANTO_GRID_WIDTH + nx;
      if (reachable[nIdx] === 1) continue;
      if (grid[nIdx] !== OFFICIAL_TILE_SEMANTIC_CODES.water) continue;
      reachable[nIdx] = 1;
      queueX[tail] = nx;
      queueY[tail] = ny;
      tail++;
    }
  }

  let navigableWaterTiles = 0;
  let demotedDeepWaterTiles = 0;
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (grid[i] !== OFFICIAL_TILE_SEMANTIC_CODES.water) continue;
    if (reachable[i] === 1) {
      navigableWaterTiles++;
    } else {
      grid[i] = OFFICIAL_TILE_SEMANTIC_CODES.deep_water;
      demotedDeepWaterTiles++;
    }
  }

  for (const [label, sx, sy] of DEEP_OCEAN_SENTINELS) {
    const sIdx = sy * OFFICIAL_KANTO_GRID_WIDTH + sx;
    if (grid[sIdx] !== OFFICIAL_TILE_SEMANTIC_CODES.deep_water) {
      // Identify which playable water seeds leaked into this deep-ocean sentinel
      const sentinelVisited = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
      const sqx = new Int16Array(OFFICIAL_KANTO_TOTAL_TILES);
      const sqy = new Int16Array(OFFICIAL_KANTO_TOTAL_TILES);
      let sh = 0;
      let st = 0;
      sentinelVisited[sIdx] = 1;
      sqx[st] = sx;
      sqy[st] = sy;
      st++;
      while (sh < st) {
        const cx = sqx[sh]!;
        const cy = sqy[sh]!;
        sh++;
        for (const [dx, dy] of CARDINAL_DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (
            nx < 0 ||
            ny < 0 ||
            nx >= OFFICIAL_KANTO_GRID_WIDTH ||
            ny >= OFFICIAL_KANTO_GRID_HEIGHT
          ) {
            continue;
          }
          const nIdx = ny * OFFICIAL_KANTO_GRID_WIDTH + nx;
          if (sentinelVisited[nIdx] === 1 || grid[nIdx] !== OFFICIAL_TILE_SEMANTIC_CODES.water)
            continue;
          sentinelVisited[nIdx] = 1;
          sqx[st] = nx;
          sqy[st] = ny;
          st++;
        }
      }
      const leakingSeeds = PLAYABLE_WATER_SEEDS.filter(
        (seed) => sentinelVisited[seed.y * OFFICIAL_KANTO_GRID_WIDTH + seed.x] === 1
      ).map((s) => `${s.label}@(${s.x},${s.y})`);
      throw new Error(
        `Playable water flood-fill leaked into deep ocean sentinel '${label}' (${sx},${sy}) from seeds: [${leakingSeeds.join(', ')}]`
      );
    }
  }

  return { navigableWaterTiles, demotedDeepWaterTiles };
}

const MAX_UINT16_TILE_ID = 0xffff;

const CARDINAL_DIRS: readonly (readonly [number, number])[] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0]
];

function hashTileRgb(
  rawPixels: Uint8Array,
  imageWidthPx: number,
  tileX: number,
  tileY: number
): string {
  let hash = FNV_OFFSET_BASIS;
  const startX = tileX * OFFICIAL_KANTO_TILE_SIZE_PX;
  const startY = tileY * OFFICIAL_KANTO_TILE_SIZE_PX;
  const rowBytes = OFFICIAL_KANTO_TILE_SIZE_PX * RGB_CHANNELS;

  for (let py = 0; py < OFFICIAL_KANTO_TILE_SIZE_PX; py++) {
    const rowOffset = ((startY + py) * imageWidthPx + startX) * RGB_CHANNELS;
    for (let b = 0; b < rowBytes; b++) {
      hash ^= BigInt(rawPixels[rowOffset + b] ?? 0);
      hash = (hash * FNV_PRIME) & HASH_WORD_MASK;
    }
  }

  return hash.toString(16).padStart(HASH_HEX_LENGTH, '0');
}

function meanTileRgb(
  rawPixels: Uint8Array,
  imageWidthPx: number,
  tileX: number,
  tileY: number
): OfficialTileMeanRgb {
  let r = 0;
  let g = 0;
  let b = 0;
  const startX = tileX * OFFICIAL_KANTO_TILE_SIZE_PX;
  const startY = tileY * OFFICIAL_KANTO_TILE_SIZE_PX;
  for (let py = 0; py < OFFICIAL_KANTO_TILE_SIZE_PX; py++) {
    const rowOffset = ((startY + py) * imageWidthPx + startX) * RGB_CHANNELS;
    for (let px = 0; px < OFFICIAL_KANTO_TILE_SIZE_PX; px++) {
      const o = rowOffset + px * RGB_CHANNELS;
      r += rawPixels[o] ?? 0;
      g += rawPixels[o + 1] ?? 0;
      b += rawPixels[o + 2] ?? 0;
    }
  }
  const pixelCount = OFFICIAL_KANTO_TILE_SIZE_PX * OFFICIAL_KANTO_TILE_SIZE_PX;
  return [r / pixelCount, g / pixelCount, b / pixelCount];
}

function compileMaterialGrid(
  rawPixels: Uint8Array,
  imageWidthPx: number,
  grid: Uint8Array
): Uint8Array {
  const materials = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let ty = 0; ty < OFFICIAL_KANTO_GRID_HEIGHT; ty++) {
    for (let tx = 0; tx < OFFICIAL_KANTO_GRID_WIDTH; tx++) {
      const cellIndex = ty * OFFICIAL_KANTO_GRID_WIDTH + tx;
      const semantic = OFFICIAL_TILE_SEMANTIC_KINDS[grid[cellIndex] ?? 0] ?? 'solid';
      const material = classifyOfficialTileMaterial(
        semantic,
        meanTileRgb(rawPixels, imageWidthPx, tx, ty)
      );
      materials[cellIndex] = OFFICIAL_TILE_MATERIAL_CODES[material];
    }
  }
  return materials;
}

/** Numbers unique tile hashes in first-occurrence order (the raster closure's tile alphabet). */
function isLittleEndianHost(): boolean {
  return new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
}

function compileTileIdGrid(hashGrid: readonly string[]): Uint16Array {
  const ids = new Uint16Array(OFFICIAL_KANTO_TOTAL_TILES);
  const idByHash = new Map<string, number>();
  hashGrid.forEach((hash, cellIndex) => {
    let id = idByHash.get(hash);
    if (id === undefined) {
      id = idByHash.size;
      if (id > MAX_UINT16_TILE_ID) {
        throw new Error(`Official Kanto map exceeds ${MAX_UINT16_TILE_ID + 1} unique tiles`);
      }
      idByHash.set(hash, id);
    }
    ids[cellIndex] = id;
  });
  return ids;
}

function isStepWalkable(
  grid: Uint8Array,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  allowWater: boolean
): boolean {
  if (toX < 0 || toY < 0 || toX >= OFFICIAL_KANTO_GRID_WIDTH || toY >= OFFICIAL_KANTO_GRID_HEIGHT) {
    return false;
  }
  const code = grid[toY * OFFICIAL_KANTO_GRID_WIDTH + toX] ?? 0;
  if (
    code === OFFICIAL_TILE_SEMANTIC_CODES.solid ||
    code === OFFICIAL_TILE_SEMANTIC_CODES.deep_water
  ) {
    return false;
  }
  if (code === OFFICIAL_TILE_SEMANTIC_CODES.water) return allowWater;
  if (code === OFFICIAL_TILE_SEMANTIC_CODES.ledge_south) return toY > fromY;
  if (code === OFFICIAL_TILE_SEMANTIC_CODES.ledge_east) return toX > fromX;
  if (code === OFFICIAL_TILE_SEMANTIC_CODES.ledge_west) return toX < fromX;
  return true;
}

interface BfsAuditResult {
  readonly steps: number;
  readonly startKind: OfficialTileSemanticKind;
  readonly goalKind: OfficialTileSemanticKind;
  readonly closestX: number;
  readonly closestY: number;
  readonly visitedCount: number;
}

function verifyBfsPath(grid: Uint8Array, check: CorridorCheck): BfsAuditResult {
  const [sx, sy] = check.from;
  const [gx, gy] = check.to;
  const startIdx = sy * OFFICIAL_KANTO_GRID_WIDTH + sx;
  const goalIdx = gy * OFFICIAL_KANTO_GRID_WIDTH + gx;
  const startKind = OFFICIAL_TILE_SEMANTIC_KINDS[grid[startIdx] ?? 0] ?? 'solid';
  const goalKind = OFFICIAL_TILE_SEMANTIC_KINDS[grid[goalIdx] ?? 0] ?? 'solid';

  const visited = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  const queueX = new Int16Array(OFFICIAL_KANTO_TOTAL_TILES);
  const queueY = new Int16Array(OFFICIAL_KANTO_TOTAL_TILES);
  const dist = new Int32Array(OFFICIAL_KANTO_TOTAL_TILES);
  let head = 0;
  let tail = 0;
  visited[startIdx] = 1;
  queueX[tail] = sx;
  queueY[tail] = sy;
  dist[tail] = 0;
  tail++;

  let closestX = sx;
  let closestY = sy;
  let closestManh = Math.abs(sx - gx) + Math.abs(sy - gy);

  while (head < tail) {
    const cx = queueX[head]!;
    const cy = queueY[head]!;
    const cd = dist[head]!;
    head++;
    const manh = Math.abs(cx - gx) + Math.abs(cy - gy);
    if (manh < closestManh) {
      closestManh = manh;
      closestX = cx;
      closestY = cy;
    }
    if (cx === gx && cy === gy) {
      return { steps: cd, startKind, goalKind, closestX: cx, closestY: cy, visitedCount: tail };
    }

    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!isStepWalkable(grid, cx, cy, nx, ny, check.allowWater)) continue;
      const nIdx = ny * OFFICIAL_KANTO_GRID_WIDTH + nx;
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;
      queueX[tail] = nx;
      queueY[tail] = ny;
      dist[tail] = cd + 1;
      tail++;
    }
  }
  return { steps: -1, startKind, goalKind, closestX, closestY, visitedCount: tail };
}

async function writeBlendedAuditCrops(
  rawPixels: Uint8Array,
  imageWidthPx: number,
  grid: Uint8Array,
  scratchDir: string
): Promise<void> {
  for (const region of AUDIT_CROP_REGIONS) {
    const tilesW = region.x1 - region.x0;
    const tilesH = region.y1 - region.y0;
    const outW = tilesW * OFFICIAL_KANTO_TILE_SIZE_PX;
    const outH = tilesH * OFFICIAL_KANTO_TILE_SIZE_PX;
    const buf = new Uint8Array(outW * outH * RGB_CHANNELS);

    for (let ty = 0; ty < tilesH; ty++) {
      const mapTy = region.y0 + ty;
      for (let tx = 0; tx < tilesW; tx++) {
        const mapTx = region.x0 + tx;
        const code = grid[mapTy * OFFICIAL_KANTO_GRID_WIDTH + mapTx] ?? 0;
        const kind = OFFICIAL_TILE_SEMANTIC_KINDS[code] ?? 'solid';
        const [cr, cg, cb] = SEMANTIC_DEBUG_RGB[kind];
        const alpha = kind === 'solid' ? CROP_SOLID_OVERLAY_ALPHA : CROP_PASSABLE_OVERLAY_ALPHA;

        for (let py = 0; py < OFFICIAL_KANTO_TILE_SIZE_PX; py++) {
          const srcY = mapTy * OFFICIAL_KANTO_TILE_SIZE_PX + py;
          const dstY = ty * OFFICIAL_KANTO_TILE_SIZE_PX + py;
          for (let px = 0; px < OFFICIAL_KANTO_TILE_SIZE_PX; px++) {
            const srcX = mapTx * OFFICIAL_KANTO_TILE_SIZE_PX + px;
            const dstX = tx * OFFICIAL_KANTO_TILE_SIZE_PX + px;
            const srcIdx = (srcY * imageWidthPx + srcX) * RGB_CHANNELS;
            const dstIdx = (dstY * outW + dstX) * RGB_CHANNELS;
            const isGridBorder = px === 0 || py === 0;
            const r = rawPixels[srcIdx] ?? 0;
            const g = rawPixels[srcIdx + 1] ?? 0;
            const b = rawPixels[srcIdx + 2] ?? 0;
            if (isGridBorder && kind !== 'solid') {
              buf[dstIdx] = Math.round(
                r * CROP_GRID_BORDER_IMAGE_WEIGHT + cr * CROP_GRID_BORDER_COLOR_WEIGHT
              );
              buf[dstIdx + 1] = Math.round(
                g * CROP_GRID_BORDER_IMAGE_WEIGHT + cg * CROP_GRID_BORDER_COLOR_WEIGHT
              );
              buf[dstIdx + 2] = Math.round(
                b * CROP_GRID_BORDER_IMAGE_WEIGHT + cb * CROP_GRID_BORDER_COLOR_WEIGHT
              );
            } else {
              buf[dstIdx] = Math.round(r * (1 - alpha) + cr * alpha);
              buf[dstIdx + 1] = Math.round(g * (1 - alpha) + cg * alpha);
              buf[dstIdx + 2] = Math.round(b * (1 - alpha) + cb * alpha);
            }
          }
        }
      }
    }

    const cropPath = path.join(scratchDir, `audit_crop_${region.name}.png`);
    await sharp(buf, { raw: { width: outW, height: outH, channels: RGB_CHANNELS } })
      .png()
      .toFile(cropPath);
  }
}

function isAuditDigit(ch: string): ch is AuditDigit {
  return ch >= '0' && ch <= '9' && ch.length === 1;
}

function drawAuditDigits(
  buf: Uint8Array,
  bufW: number,
  originX: number,
  originY: number,
  text: string
): void {
  const [lr, lg, lb] = AUDIT_LABEL_RGB;
  let cx = originX;
  for (const ch of text) {
    if (!isAuditDigit(ch)) {
      cx += AUDIT_DIGIT_ADVANCE;
      continue;
    }
    const glyph = AUDIT_DIGIT_GLYPHS[ch];
    for (let gy = 0; gy < glyph.length; gy++) {
      const row = glyph[gy];
      if (!row) continue;
      for (let gx = 0; gx < row.length; gx++) {
        if (row[gx] !== '1') continue;
        const idx = ((originY + gy) * bufW + (cx + gx)) * RGB_CHANNELS;
        buf[idx] = lr;
        buf[idx + 1] = lg;
        buf[idx + 2] = lb;
      }
    }
    cx += AUDIT_DIGIT_ADVANCE;
  }
}

async function writeClassifiedAuditSheet(
  rawPixels: Uint8Array,
  imageWidthPx: number,
  hashGrid: readonly string[],
  grid: Uint8Array,
  scratchDir: string
): Promise<void> {
  interface ClassifiedTileSample {
    readonly hash: string;
    readonly kind: OfficialTileSemanticKind;
    readonly firstX: number;
    readonly firstY: number;
    count: number;
    readonly samples: string[];
  }
  const byHash = new Map<string, ClassifiedTileSample>();
  for (let ty = 0; ty < OFFICIAL_KANTO_GRID_HEIGHT; ty++) {
    for (let tx = 0; tx < OFFICIAL_KANTO_GRID_WIDTH; tx++) {
      const idx = ty * OFFICIAL_KANTO_GRID_WIDTH + tx;
      const code = grid[idx] ?? 0;
      if (code === OFFICIAL_TILE_SEMANTIC_CODES.solid) continue;
      const hash = hashGrid[idx] ?? '';
      const kind = OFFICIAL_TILE_SEMANTIC_KINDS[code] ?? 'solid';
      const existing = byHash.get(hash);
      if (existing) {
        existing.count += 1;
        if (existing.samples.length < AUDIT_DIGIT_ADVANCE) {
          existing.samples.push(`(${tx},${ty})`);
        }
      } else {
        byHash.set(hash, {
          hash,
          kind,
          firstX: tx,
          firstY: ty,
          count: 1,
          samples: [`(${tx},${ty})`]
        });
      }
    }
  }

  const ordered = [...byHash.values()].sort((a, b) => {
    const ka = OFFICIAL_TILE_SEMANTIC_CODES[a.kind];
    const kb = OFFICIAL_TILE_SEMANTIC_CODES[b.kind];
    if (ka !== kb) return ka - kb;
    return b.count - a.count;
  });

  const zoomedPx = OFFICIAL_KANTO_TILE_SIZE_PX * AUDIT_SHEET_ZOOM;
  const cellW = zoomedPx + AUDIT_CELL_PAD * 2;
  const cellH = zoomedPx + AUDIT_CELL_LABEL_H + AUDIT_CELL_PAD * 2;
  const rows = Math.ceil(ordered.length / AUDIT_SHEET_COLS);
  const sheetW = AUDIT_SHEET_COLS * cellW;
  const sheetH = Math.max(1, rows) * cellH;
  const buf = new Uint8Array(sheetW * sheetH * RGB_CHANNELS);
  const [bgr, bgg, bgb] = AUDIT_CELL_BG_RGB;
  for (let i = 0; i < buf.length; i += RGB_CHANNELS) {
    buf[i] = bgr;
    buf[i + 1] = bgg;
    buf[i + 2] = bgb;
  }

  const manifestLines: string[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    if (!item) continue;
    manifestLines.push(
      `${String(i).padStart(3)} | ${item.kind.padEnd(11)} | ${item.hash} | ${String(item.count).padStart(5)} | ${item.samples.join(' ')}`
    );
    const col = i % AUDIT_SHEET_COLS;
    const row = Math.floor(i / AUDIT_SHEET_COLS);
    const cx = col * cellW;
    const cy = row * cellH;
    const [cr, cg, cb] = SEMANTIC_DEBUG_RGB[item.kind];

    // Colored header bar matching semantic kind
    for (let y = cy + 1; y < cy + AUDIT_CELL_LABEL_H; y++) {
      for (let x = cx + 1; x < cx + cellW - 1; x++) {
        const idx = (y * sheetW + x) * RGB_CHANNELS;
        buf[idx] = Math.round(cr * CROP_GRID_BORDER_IMAGE_WEIGHT);
        buf[idx + 1] = Math.round(cg * CROP_GRID_BORDER_IMAGE_WEIGHT);
        buf[idx + 2] = Math.round(cb * CROP_GRID_BORDER_IMAGE_WEIGHT);
      }
    }
    drawAuditDigits(buf, sheetW, cx + AUDIT_CELL_PAD, cy + AUDIT_CELL_PAD, String(i));

    const srcStartX = item.firstX * OFFICIAL_KANTO_TILE_SIZE_PX;
    const srcStartY = item.firstY * OFFICIAL_KANTO_TILE_SIZE_PX;
    const dstStartX = cx + AUDIT_CELL_PAD;
    const dstStartY = cy + AUDIT_CELL_LABEL_H + AUDIT_CELL_PAD;
    for (let py = 0; py < OFFICIAL_KANTO_TILE_SIZE_PX; py++) {
      for (let px = 0; px < OFFICIAL_KANTO_TILE_SIZE_PX; px++) {
        const sIdx = ((srcStartY + py) * imageWidthPx + (srcStartX + px)) * RGB_CHANNELS;
        const r = rawPixels[sIdx] ?? 0;
        const g = rawPixels[sIdx + 1] ?? 0;
        const b = rawPixels[sIdx + 2] ?? 0;
        for (let zy = 0; zy < AUDIT_SHEET_ZOOM; zy++) {
          for (let zx = 0; zx < AUDIT_SHEET_ZOOM; zx++) {
            const dIdx =
              ((dstStartY + py * AUDIT_SHEET_ZOOM + zy) * sheetW +
                (dstStartX + px * AUDIT_SHEET_ZOOM + zx)) *
              RGB_CHANNELS;
            buf[dIdx] = r;
            buf[dIdx + 1] = g;
            buf[dIdx + 2] = b;
          }
        }
      }
    }
  }

  await sharp(buf, { raw: { width: sheetW, height: sheetH, channels: RGB_CHANNELS } })
    .png()
    .toFile(path.join(scratchDir, 'kanto_classified_audit_sheet.png'));
  fs.writeFileSync(
    path.join(scratchDir, 'kanto_classified_audit_manifest.txt'),
    manifestLines.join('\n'),
    'utf8'
  );
  console.log(`  Wrote 3x classified audit sheet (${ordered.length} non-solid hashes) to scratch/`);
}

interface CompileMapOptions {
  readonly emitCrops: boolean;
  readonly emitAuditSheet: boolean;
}

async function runMapCompiler({ emitCrops, emitAuditSheet }: CompileMapOptions): Promise<void> {
  const repoRoot = process.cwd();
  const sourcePath = path.join(
    repoRoot,
    'test_aventura',
    'assets',
    'raw',
    'kanto_full_official.png'
  );
  const binOutPath = path.join(
    repoRoot,
    'test_aventura',
    'data',
    'map',
    'official_kanto',
    'kanto_official_grid.bin'
  );
  const materialOutPath = path.join(path.dirname(binOutPath), 'kanto_official_material.bin');
  const tileIdsOutPath = path.join(path.dirname(binOutPath), 'kanto_official_tile_ids.bin');
  const debugOutPath = path.join(repoRoot, 'scratch', 'kanto_official_collision_debug.png');

  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Official Kanto map not found at ${sourcePath}`);
  }

  fs.mkdirSync(path.dirname(binOutPath), { recursive: true });
  fs.mkdirSync(path.dirname(debugOutPath), { recursive: true });

  const { data: rawPixels, info } = await sharp(sourcePath)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (info.width !== EXPECTED_WIDTH_PX || info.height !== EXPECTED_HEIGHT_PX) {
    throw new Error(
      `Expected ${EXPECTED_WIDTH_PX}x${EXPECTED_HEIGHT_PX} image, got ${info.width}x${info.height}`
    );
  }

  const grid = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  const hashGrid: string[] = Array.from<string>({ length: OFFICIAL_KANTO_TOTAL_TILES });
  const counts: Record<OfficialTileSemanticKind, number> = {
    solid: 0,
    walkable: 0,
    road: 0,
    tall_grass: 0,
    water: 0,
    bridge: 0,
    ledge_south: 0,
    ledge_east: 0,
    ledge_west: 0,
    gate_portal: 0,
    deep_water: 0
  };

  for (let ty = 0; ty < OFFICIAL_KANTO_GRID_HEIGHT; ty++) {
    for (let tx = 0; tx < OFFICIAL_KANTO_GRID_WIDTH; tx++) {
      const cellIndex = ty * OFFICIAL_KANTO_GRID_WIDTH + tx;
      const hash = hashTileRgb(rawPixels, info.width, tx, ty);
      hashGrid[cellIndex] = hash;

      const kind: OfficialTileSemanticKind = resolveOfficialTileSemantic(hash);
      grid[cellIndex] = OFFICIAL_TILE_SEMANTIC_CODES[kind];
    }
  }

  const waterFlood = demoteUnnavigableOceanToDeepWater(grid);
  console.log(
    `[compile_official_kanto_map] Water flood-fill: ${waterFlood.navigableWaterTiles} navigable water, ` +
      `${waterFlood.demotedDeepWaterTiles} demoted to deep_water (code ${OFFICIAL_TILE_SEMANTIC_CODES.deep_water}).`
  );

  const debugWidth = OFFICIAL_KANTO_GRID_WIDTH * DEBUG_SCALE;
  const debugHeight = OFFICIAL_KANTO_GRID_HEIGHT * DEBUG_SCALE;
  const debugRgb = new Uint8Array(debugWidth * debugHeight * RGB_CHANNELS);

  for (let ty = 0; ty < OFFICIAL_KANTO_GRID_HEIGHT; ty++) {
    for (let tx = 0; tx < OFFICIAL_KANTO_GRID_WIDTH; tx++) {
      const cellIndex = ty * OFFICIAL_KANTO_GRID_WIDTH + tx;
      const kind: OfficialTileSemanticKind =
        OFFICIAL_TILE_SEMANTIC_KINDS[grid[cellIndex] ?? 0] ?? 'solid';
      counts[kind] += 1;

      const [r, g, b] = SEMANTIC_DEBUG_RGB[kind];
      for (let sy = 0; sy < DEBUG_SCALE; sy++) {
        for (let sx = 0; sx < DEBUG_SCALE; sx++) {
          const px = tx * DEBUG_SCALE + sx;
          const py = ty * DEBUG_SCALE + sy;
          const dstIdx = (py * debugWidth + px) * RGB_CHANNELS;
          debugRgb[dstIdx] = r;
          debugRgb[dstIdx + 1] = g;
          debugRgb[dstIdx + 2] = b;
        }
      }
    }
  }

  fs.writeFileSync(binOutPath, grid);
  fs.writeFileSync(materialOutPath, compileMaterialGrid(rawPixels, info.width, grid));
  const tileIds = compileTileIdGrid(hashGrid);
  if (!isLittleEndianHost())
    throw new Error('Tile id grid must be written on a little-endian host');
  fs.writeFileSync(tileIdsOutPath, new Uint8Array(tileIds.buffer));

  await sharp(debugRgb, {
    raw: { width: debugWidth, height: debugHeight, channels: RGB_CHANNELS }
  })
    .png()
    .toFile(debugOutPath);

  console.log(
    `[compile_official_kanto_map] Compiled ${OFFICIAL_KANTO_TOTAL_TILES} tiles -> ${binOutPath} + ${materialOutPath} + ${tileIdsOutPath}`
  );
  for (const kind of OFFICIAL_TILE_SEMANTIC_KINDS) {
    const count = counts[kind];
    const pct = ((count / OFFICIAL_KANTO_TOTAL_TILES) * PERCENT_MULTIPLIER).toFixed(2);
    console.log(`  ${kind.padEnd(12)}: ${String(count).padStart(6)} (${pct}%)`);
  }

  console.log('\n[audit] Directed BFS corridor reachability checks:');
  let failedCorridors = 0;
  for (const check of CORRIDOR_CHECKS) {
    const res = verifyBfsPath(grid, check);
    if (res.steps >= 0) {
      console.log(`  [PASS] ${check.label} -> OK (${res.steps} tiles)`);
    } else {
      failedCorridors++;
      const blockers: string[] = [];
      for (const [dx, dy] of CARDINAL_DIRS) {
        const bx = res.closestX + dx;
        const by = res.closestY + dy;
        if (
          bx < 0 ||
          by < 0 ||
          bx >= OFFICIAL_KANTO_GRID_WIDTH ||
          by >= OFFICIAL_KANTO_GRID_HEIGHT
        ) {
          continue;
        }
        const bIdx = by * OFFICIAL_KANTO_GRID_WIDTH + bx;
        const bk = OFFICIAL_TILE_SEMANTIC_KINDS[grid[bIdx] ?? 0] ?? 'solid';
        if (bk === 'solid' || bk.startsWith('ledge_')) {
          blockers.push(`(${bx},${by}):${bk}:${hashGrid[bIdx]}`);
        }
      }
      console.log(
        `  [FAIL] ${check.label} | start=(${check.from[0]},${check.from[1]})(${res.startKind}) ` +
          `goal=(${check.to[0]},${check.to[1]})(${res.goalKind}) visited=${res.visitedCount} ` +
          `closest=(${res.closestX},${res.closestY}) blockers=[${blockers.join(', ')}]`
      );
    }
  }
  console.log(`  Debug PNG: ${debugOutPath}`);

  if (emitCrops) {
    await writeBlendedAuditCrops(rawPixels, info.width, grid, path.join(repoRoot, 'scratch'));
    console.log(`  Wrote ${AUDIT_CROP_REGIONS.length} blended audit crops to scratch/`);
  }

  if (emitAuditSheet) {
    await writeClassifiedAuditSheet(
      rawPixels,
      info.width,
      hashGrid,
      grid,
      path.join(repoRoot, 'scratch')
    );
  }

  if (failedCorridors > 0) {
    throw new Error(
      `Official Kanto collision audit failed: ${failedCorridors} unreachable corridors.`
    );
  }
}

const command = defineCommand({
  meta: {
    name: 'compile-official-kanto-map',
    description:
      'Compiles kanto_full_official.png into kanto_official_grid.bin + kanto_official_material.bin + kanto_official_tile_ids.bin and verifies directed BFS corridor connectivity'
  },
  args: {
    crops: {
      type: 'boolean',
      default: false,
      description: 'Also emit blended region audit crops into scratch/'
    },
    auditSheet: {
      type: 'boolean',
      default: false,
      description: 'Emit 3x zoomed contact sheet of every classified non-solid tile into scratch/'
    }
  },
  async run({ args }) {
    await runMapCompiler({
      emitCrops: Boolean(args.crops),
      emitAuditSheet: Boolean(args.auditSheet)
    });
  }
});

if (isMainModule(import.meta.url)) {
  void runMain(command);
}
