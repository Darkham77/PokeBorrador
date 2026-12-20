/**
 * src/logic/map/macroBiomeSynthesizer.ts
 *
 * MACRO BIOME SYNTHESIZER (PHASE 1)
 *
 * Synthesizes broad, ecologically coherent macro-regions across continental landmasses:
 *   1. Low-frequency Simplex FBM noise (scale ~0.018) for Temperature and Moisture fields.
 *   2. Classifies 5 canonical macro biomes:
 *      - 'temperate_meadow': Standard green plains (Kanto central lowlands).
 *      - 'mint_highland': Cool alpine meadows (Indigo plateau / Northern slopes).
 *      - 'viridian_forest': Moisture-rich dense woodland (Viridian / Berry Forest).
 *      - 'arid_desert': High temperature, low moisture dunes & sand trails.
 *      - 'volcanic_plateau': Geothermal scorched plateau (Mt. Ember / Tanoby Ruins).
 *   3. Minimum Region Size Enforcement (>= 16 cells) via morphological relaxation,
 *      eradicating small patchwork anomalies.
 *   4. Mandatory Containment Barriers: Desert and Volcanic borders touching flat plains
 *      without mountain/water barriers receive a 2-cell transitional dirt buffer.
 */

import type { DirtyTileBounds } from '../../types/map/autotileHealingTypes.ts';
import type { RegionMacroArchetype } from '../../types/map/pokemonGraphTypes.ts';
import { clampDirtyBounds } from '../utils/gridGeometryUtils.ts';
import { SimplexNoise, fbm2DNormalized } from './noise/simplexNoise.ts';
import type { WaterTerrainKind } from './waterAutotileEngine.ts';

export const MACRO_BIOMES = [
  'temperate_meadow',
  'mint_highland',
  'viridian_forest',
  'arid_desert',
  'volcanic_plateau'
] as const;

export type MacroBiome = (typeof MACRO_BIOMES)[number];

export interface MacroBiomeSynthesizerOptions {
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly heightmap?: readonly (readonly number[])[];
  readonly temperatureScale?: number;
  readonly moistureScale?: number;
  readonly macroArchetype?: RegionMacroArchetype;
}

export interface MacroBiomeResult {
  readonly biomeGrid: readonly (readonly MacroBiome[])[];
  readonly transitionBufferGrid: readonly (readonly boolean[])[];
  readonly temperatureMap: Float32Array;
  readonly moistureMap: Float32Array;
  readonly stats: Readonly<Record<MacroBiome, number>>;
}

const DEFAULT_TEMP_SCALE = 0.018;
const DEFAULT_MOIST_SCALE = 0.018;
const MIN_CLUSTER_SIZE = 16;
const BIOME_MIN_CLUSTER_AREA_RATIO = 0.0012;
const NON_VOLCANIC_DESERT_MIN_AREA_RATIO = 0.008;
const VOLCANIC_CENTER_TEMP_BOOST = 0.22;
const VOLCANIC_CORE_RADIUS = 0.45;
const VOLCANIC_RADIAL_GAIN = 2.2;
const ARCHIPELAGO_MOISTURE_BOOST = 0.08;
const VALLEY_EAST_WEST_CONTRAST = 0.14;

const BIOME_THRESHOLDS = {
  DESERT_TEMP_MIN: 0.62,
  DESERT_MOIST_MAX: 0.35,
  VOLCANIC_TEMP_MIN: 0.74,
  VOLCANIC_MOIST_MIN: 0.35,
  VOLCANIC_MOIST_MAX: 0.55,
  FOREST_MOIST_MIN: 0.62,
  HIGHLAND_TEMP_MAX: 0.38,
  CONTAINMENT_BUFFER_RADIUS: 2
} as const;

/**
 * Classifies raw temperature and moisture values into a macro biome.
 */
function classifyMacroBiome(temperature: number, moisture: number): MacroBiome {
  // Arid Desert: Hot and very dry
  if (
    temperature > BIOME_THRESHOLDS.DESERT_TEMP_MIN &&
    moisture < BIOME_THRESHOLDS.DESERT_MOIST_MAX
  ) {
    return 'arid_desert';
  }
  // Volcanic Plateau: Very hot, dry-to-moderate
  if (
    temperature > BIOME_THRESHOLDS.VOLCANIC_TEMP_MIN &&
    moisture >= BIOME_THRESHOLDS.VOLCANIC_MOIST_MIN &&
    moisture < BIOME_THRESHOLDS.VOLCANIC_MOIST_MAX
  ) {
    return 'volcanic_plateau';
  }
  // Viridian Forest: High moisture
  if (moisture > BIOME_THRESHOLDS.FOREST_MOIST_MIN) {
    return 'viridian_forest';
  }
  // Mint Highland: Cool temperature
  if (temperature < BIOME_THRESHOLDS.HIGHLAND_TEMP_MAX) {
    return 'mint_highland';
  }
  // Default: Temperate Meadow Plains
  return 'temperate_meadow';
}

function visitClusterNeighbor(
  nx: number,
  ny: number,
  currentBiome: MacroBiome,
  grid: MacroBiome[][],
  visited: boolean[][],
  queue: { x: number; y: number }[],
  neighborCounts: Map<MacroBiome, number>,
  isLand: (x: number, y: number) => boolean,
  width: number,
  height: number
): void {
  if (nx < 0 || nx >= width || ny < 0 || ny >= height || !isLand(nx, ny)) return;
  const nBiome = grid[ny]![nx]!;
  if (nBiome === currentBiome) {
    if (!visited[ny]![nx]) {
      visited[ny]![nx] = true;
      queue.push({ x: nx, y: ny });
    }
  } else {
    neighborCounts.set(nBiome, (neighborCounts.get(nBiome) ?? 0) + 1);
  }
}

function findDominantNeighborBiome(
  counts: ReadonlyMap<MacroBiome, number>,
  fallback: MacroBiome
): MacroBiome {
  let dominant = fallback;
  let maxCount = -1;
  for (const [b, count] of counts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      dominant = b;
    }
  }
  return dominant;
}

function checkExtremeTouchesPlain(
  x: number,
  y: number,
  radius: number,
  width: number,
  height: number,
  grid: readonly (readonly MacroBiome[])[],
  isBarrier: (x: number, y: number) => boolean,
  isLand: (x: number, y: number) => boolean
): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      if (!isLand(nx, ny) || isBarrier(nx, ny)) continue;

      const nBiome = grid[ny]![nx]!;
      if (nBiome === 'temperate_meadow' || nBiome === 'mint_highland') {
        return true;
      }
    }
  }
  return false;
}

/**
 * Eradicates small patchwork clusters (< MIN_CLUSTER_SIZE cells) by absorbing them
 * into their most common neighboring biome.
 */
function absorbSmallClusters(
  grid: MacroBiome[][],
  width: number,
  height: number,
  isLand: (x: number, y: number) => boolean,
  minClusterSize: number = MIN_CLUSTER_SIZE,
  minDesertClusterSize: number = minClusterSize
): void {
  const visited: boolean[][] = Array.from({ length: height }, () => Array(width).fill(false));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (visited[y]![x] || !isLand(x, y)) continue;

      const currentBiome = grid[y]![x]!;
      const component: { x: number; y: number }[] = [];
      const queue: { x: number; y: number }[] = [{ x, y }];
      visited[y]![x] = true;

      const neighborBiomeCounts = new Map<MacroBiome, number>();

      while (queue.length > 0) {
        const curr = queue.shift()!;
        component.push(curr);

        visitClusterNeighbor(
          curr.x + 1,
          curr.y,
          currentBiome,
          grid,
          visited,
          queue,
          neighborBiomeCounts,
          isLand,
          width,
          height
        );
        visitClusterNeighbor(
          curr.x - 1,
          curr.y,
          currentBiome,
          grid,
          visited,
          queue,
          neighborBiomeCounts,
          isLand,
          width,
          height
        );
        visitClusterNeighbor(
          curr.x,
          curr.y + 1,
          currentBiome,
          grid,
          visited,
          queue,
          neighborBiomeCounts,
          isLand,
          width,
          height
        );
        visitClusterNeighbor(
          curr.x,
          curr.y - 1,
          currentBiome,
          grid,
          visited,
          queue,
          neighborBiomeCounts,
          isLand,
          width,
          height
        );
      }

      // If cluster is smaller than effective minimum size, absorb into dominant neighbor
      const requiredSize =
        currentBiome === 'arid_desert'
          ? Math.max(minClusterSize, minDesertClusterSize)
          : minClusterSize;
      if (component.length < requiredSize && neighborBiomeCounts.size > 0) {
        const dominantBiome = findDominantNeighborBiome(neighborBiomeCounts, currentBiome);
        for (const cell of component) {
          grid[cell.y]![cell.x] = dominantBiome;
        }
      }
    }
  }
}

/**
 * Computes a 2-cell transition buffer along boundaries where desert or volcanic biomes
 * directly contact flat meadow/highland plains without natural mountain or water barriers.
 */
function computeContainmentBuffer(
  grid: readonly (readonly MacroBiome[])[],
  width: number,
  height: number,
  isBarrier: (x: number, y: number) => boolean,
  isLand: (x: number, y: number) => boolean
): boolean[][] {
  const buffer: boolean[][] = Array.from({ length: height }, () => Array(width).fill(false));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isLand(x, y)) continue;

      const current = grid[y]![x]!;
      const isExtreme = current === 'arid_desert' || current === 'volcanic_plateau';
      if (!isExtreme) continue;

      // Check Chebyshev distance <= 2 for flat plains contact without barriers
      const radius = BIOME_THRESHOLDS.CONTAINMENT_BUFFER_RADIUS;
      if (checkExtremeTouchesPlain(x, y, radius, width, height, grid, isBarrier, isLand)) {
        buffer[y]![x] = true;
      }
    }
  }

  return buffer;
}

/**
 * Recomputes `transitionBufferGrid` exclusively inside `bounds` via row Copy-on-Write.
 */
export function updateContainmentBufferInBounds(
  baseBuffer: readonly (readonly boolean[])[],
  grid: readonly (readonly MacroBiome[])[],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  bounds: DirtyTileBounds,
  heightmap?: readonly (readonly number[])[]
): boolean[][] {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  if (height === 0 || width === 0) return [];

  const clamped = clampDirtyBounds(bounds, width, height);
  const nextBuffer: boolean[][] = Array.from({ length: height }, (_, y) =>
    baseBuffer[y] ? (baseBuffer[y] as boolean[]) : Array<boolean>(width).fill(false)
  );

  const isLand = (x: number, y: number): boolean => {
    const t = terrainMatrix[y]?.[x];
    return t !== 'water' && t !== 'water_deep';
  };
  const isBarrier = (x: number, y: number): boolean => {
    const t = terrainMatrix[y]?.[x];
    if (t === 'water' || t === 'water_deep') return true;
    return (heightmap?.[y]?.[x] ?? 0) >= 1;
  };
  const radius = BIOME_THRESHOLDS.CONTAINMENT_BUFFER_RADIUS;

  for (let y = clamped.minY; y <= clamped.maxY; y++) {
    const row = [...(nextBuffer[y] ?? Array<boolean>(width).fill(false))];
    for (let x = clamped.minX; x <= clamped.maxX; x++) {
      const current = grid[y]?.[x];
      const isExtreme = current === 'arid_desert' || current === 'volcanic_plateau';
      row[x] =
        Boolean(isExtreme && isLand(x, y)) &&
        checkExtremeTouchesPlain(x, y, radius, width, height, grid, isBarrier, isLand);
    }
    nextBuffer[y] = row;
  }

  return nextBuffer;
}

/**
 * Master synthesizer generating macro-region biomes across continental terrain.
 */
export function synthesizeMacroBiomes(options: MacroBiomeSynthesizerOptions): MacroBiomeResult {
  const { width, height, seed, terrainMatrix, heightmap, macroArchetype } = options;
  const tempScale = options.temperatureScale ?? DEFAULT_TEMP_SCALE;
  const moistScale = options.moistureScale ?? DEFAULT_MOIST_SCALE;
  const minClusterSize = Math.max(
    MIN_CLUSTER_SIZE,
    Math.floor(width * height * BIOME_MIN_CLUSTER_AREA_RATIO)
  );

  const tempNoise = new SimplexNoise(seed + 512);
  const moistNoise = new SimplexNoise(seed + 1024);

  const totalCells = width * height;
  const temperatureMap = new Float32Array(totalCells);
  const moistureMap = new Float32Array(totalCells);

  const isLand = (x: number, y: number): boolean => {
    const t = terrainMatrix[y]?.[x];
    return t !== 'water' && t !== 'water_deep';
  };

  const isBarrier = (x: number, y: number): boolean => {
    const t = terrainMatrix[y]?.[x];
    if (t === 'water' || t === 'water_deep') return true;
    const elev = heightmap?.[y]?.[x] ?? 0;
    return elev >= 1; // Mountains act as natural barriers
  };

  const rawBiomeGrid: MacroBiome[][] = Array.from({ length: height }, () =>
    Array<MacroBiome>(width).fill('temperate_meadow')
  );

  // 1. Compute Temperature & Moisture fields with latitude gradient
  for (let y = 0; y < height; y++) {
    // Latitude gradient: north is cooler (0.0), south is warmer (1.0)
    const latitudeGrad = y / Math.max(1, height - 1);

    for (let x = 0; x < width; x++) {
      const idx = y * width + x;

      const tFbm = fbm2DNormalized(tempNoise, x, y, {
        scale: tempScale,
        octaves: 3,
        lacunarity: 2.0,
        persistence: 0.5
      });
      const mFbm = fbm2DNormalized(moistNoise, x, y, {
        scale: moistScale,
        octaves: 3,
        lacunarity: 2.0,
        persistence: 0.5
      });

      // Composite temperature & moisture with macro-archetype climatic coherence
      const normX = x / Math.max(1, width - 1);
      const centerDist = Math.hypot(normX - 0.5, latitudeGrad - 0.5);
      let tempBias = 0;
      let moistBias = 0;
      if (macroArchetype === 'volcanic_horseshoe') {
        tempBias =
          Math.max(0, VOLCANIC_CORE_RADIUS - centerDist) *
          VOLCANIC_CENTER_TEMP_BOOST *
          VOLCANIC_RADIAL_GAIN;
      } else if (macroArchetype === 'divided_valley') {
        tempBias = (normX - 0.5) * VALLEY_EAST_WEST_CONTRAST;
      } else if (macroArchetype === 'oceanic_archipelago') {
        moistBias = ARCHIPELAGO_MOISTURE_BOOST;
      }

      const effectiveTemp = Math.max(
        0.0,
        Math.min(1.0, tFbm * 0.65 + latitudeGrad * 0.35 + tempBias)
      );
      const effectiveMoist = Math.max(0.0, Math.min(1.0, mFbm + moistBias));

      temperatureMap[idx] = effectiveTemp;
      moistureMap[idx] = effectiveMoist;

      rawBiomeGrid[y]![x] = classifyMacroBiome(effectiveTemp, effectiveMoist);
    }
  }

  // 2. Eradicate small patchwork clusters scaled to world size (and tiny bald desert dots outside volcanic archetypes)
  const minDesertSize =
    macroArchetype === 'volcanic_horseshoe'
      ? minClusterSize
      : Math.max(minClusterSize, Math.round(width * height * NON_VOLCANIC_DESERT_MIN_AREA_RATIO));
  absorbSmallClusters(rawBiomeGrid, width, height, isLand, minClusterSize, minDesertSize);

  // 3. Compute 2-cell containment buffers for desert/volcanic borders touching plains
  const transitionBufferGrid = computeContainmentBuffer(
    rawBiomeGrid,
    width,
    height,
    isBarrier,
    isLand
  );

  // 4. Compute biome stats
  const stats: Record<MacroBiome, number> = {
    temperate_meadow: 0,
    mint_highland: 0,
    viridian_forest: 0,
    arid_desert: 0,
    volcanic_plateau: 0
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isLand(x, y)) {
        stats[rawBiomeGrid[y]![x]!] = (stats[rawBiomeGrid[y]![x]!] ?? 0) + 1;
      }
    }
  }

  return {
    biomeGrid: rawBiomeGrid,
    transitionBufferGrid,
    temperatureMap,
    moistureMap,
    stats
  };
}
