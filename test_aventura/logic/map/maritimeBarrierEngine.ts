/**
 * test_aventura/logic/map/maritimeBarrierEngine.ts
 *
 * FIRERED MARITIME BARRIER, ROUTE CHANNELING & DEEP OCEAN ENGINE
 *
 * Implements authentic Pokémon FireRed (Route 19/20/21 / Sevii) ocean boundaries:
 * 1. Flood-fills true ocean water from map borders so inland freshwater lakes
 *    NEVER receive deep ocean trenches or maritime sea rocks.
 * 2. Keeps navigable shallow `'water'` (bright blue) strictly confined to bounded
 *    organic coastal shelves, harbor exits, bridges, and Surf route corridors.
 * 3. Fills outer non-navigable seas and map borders (`>= 3` tiles deep) with
 *    impassable dark-blue `'water_deep'` (with rounded transition edges).
 * 4. Lines exposed channel/coastal frontiers with thin staggered 8-connected sea-rock
 *    chains (with dark `'water_deep'` halos) and verifies via 4-way BFS that players
 *    can NEVER bypass limits or reach the map perimeter.
 */

import type { DirtyTileBounds } from '../../types/map/autotileHealingTypes.ts';
import type { ParcelBoxRect, RouteWaypoint } from '../../types/map/poiTypes.ts';
import type { SurfRouteArchetype } from '../../types/map/routeDesignTypes.ts';
import { computeGridDistanceField, floodFillGrid, type GridPoint } from '../utils/gridBfsUtils.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import { fbm2DNormalized, SimplexNoise } from './noise/simplexNoise.ts';
import type { MaritimeRockObstacle } from './routeNetworkEngine.ts';
import {
  resolveWaterCoastInBounds,
  type ResolvedWaterMapResult,
  type WaterTerrainKind,
  type WaterTerrainMatrix
} from './waterAutotileEngine.ts';

const CANONICAL_WATER_ROCK_OBSTACLE = 'poke_water_rocks_calm.png' as const;
const DEEP_WATER_TILE_NAME = 'poke_water_deep.png' as const;

const OCEAN_OUTER_BORDER_CLEARANCE = 3 as const;
const STRICT_ESCAPE_RING_CLEARANCE = 2 as const;
const MIN_SHALLOW_SHORE_PROTECTION = 2 as const;
const MIN_DEEP_WATER_LAND_DISTANCE = 2 as const;

const LARGE_MAP_SURF_BAND_THRESHOLD = 320 as const;
const MEDIUM_MAP_SURF_BAND_THRESHOLD = 200 as const;
const SHELF_BASE_LARGE = 4 as const;
const SHELF_EXTRA_LARGE = 4 as const;
const SHELF_BASE_MEDIUM = 3 as const;
const SHELF_EXTRA_MEDIUM = 3 as const;
const SHELF_BASE_SMALL = 2 as const;
const SHELF_EXTRA_SMALL = 3 as const;

const SURF_CORRIDOR_MIN_RADIUS = 2 as const;
const SURF_CORRIDOR_MAX_RADIUS = 5 as const;
const SURF_CHANNEL_NOISE_SCALE = 0.065 as const;
const SURF_SHOAL_BLOOM_SCALE = 0.045 as const;
const SURF_CHANNEL_SEED_OFFSET = 313 as const;
const BRIDGE_PROTECTED_RADIUS = 2 as const;
const PORT_EXIT_CLEARANCE_TILES = 4 as const;

const DEEP_SHELF_NOISE_SEED_OFFSET = 109 as const;
const REEF_CLUSTER_NOISE_SEED_OFFSET = 271 as const;
const DEEP_SHELF_NOISE_SCALE = 0.045 as const;
const DEEP_SHELF_NOISE_OCTAVES = 3 as const;
const REEF_NOISE_OCTAVES = 2 as const;

const DEEP_SHELF_TRENCH_THRESHOLD = 0.74 as const;
const DEEP_SHELF_NOISE_MIDPOINT = 0.4 as const;
const DEEP_SHELF_MIN_ORTHO_NEIGHBORS = 2 as const;

const MIN_CONTIGUOUS_REEF_CLUSTER_SIZE = 5 as const;
const REEF_PRUNE_NEIGHBOR_RADIUS = 2 as const;
const SURF_WAYPOINT_CURVE_JITTER_GAIN = 5 as const;

const CARDINAL_OFFSETS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0]
] as const;

const EIGHT_DIRECTION_OFFSETS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1]
] as const;

export interface PortZoneRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SurfChannelProfile {
  readonly archetype: SurfRouteArchetype;
  readonly waypoints: readonly RouteWaypoint[];
}

export interface CoastalMaritimeSealingOptions {
  readonly terrainMatrix: WaterTerrainMatrix;
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly maritimeRockObstacles: MaritimeRockObstacle[];
  readonly surfWaypoints?: readonly RouteWaypoint[];
  readonly surfChannelProfiles?: readonly SurfChannelProfile[];
  readonly seaRouteBoxes?: readonly ParcelBoxRect[];
  readonly portZones?: readonly PortZoneRect[];
  readonly occupiedKeys?: Set<string>;
  readonly seed: number;
  readonly width: number;
  readonly height: number;
}

export interface MaritimeSealingResult {
  readonly deepWaterCells: readonly GridPoint[];
}

function isWaterTerrain(t: WaterTerrainKind | undefined): boolean {
  return t === 'water' || t === 'water_deep';
}

function isWithinMarginRing(
  x: number,
  y: number,
  width: number,
  height: number,
  margin: number
): boolean {
  return x < margin || x >= width - margin || y < margin || y >= height - margin;
}

function touchesGrass8(
  terrainMatrix: WaterTerrainMatrix,
  x: number,
  y: number,
  width: number,
  height: number
): boolean {
  for (const [dx, dy] of EIGHT_DIRECTION_OFFSETS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
    if (terrainMatrix[ny]?.[nx] === 'grass') return true;
  }
  return false;
}

export function computeOceanMask(
  terrainMatrix: WaterTerrainMatrix,
  width: number,
  height: number
): boolean[][] {
  const oceanMask: boolean[][] = Array.from({ length: height }, () =>
    Array<boolean>(width).fill(false)
  );
  const seeds: GridPoint[] = [];

  const trySeed = (x: number, y: number): void => {
    const row = oceanMask[y];
    if (!row || row[x]) return;
    if (isWaterTerrain(terrainMatrix[y]?.[x])) {
      row[x] = true;
      seeds.push({ x, y });
    }
  };

  for (let x = 0; x < width; x++) {
    trySeed(x, 0);
    trySeed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    trySeed(0, y);
    trySeed(width - 1, y);
  }

  floodFillGrid(seeds, oceanMask, width, height, (nx, ny) =>
    isWaterTerrain(terrainMatrix[ny]?.[nx])
  );
  return oceanMask;
}

function computeLandDistanceField(
  terrainMatrix: WaterTerrainMatrix,
  width: number,
  height: number
): number[][] {
  const landDist: number[][] = Array.from({ length: height }, () =>
    Array<number>(width).fill(Infinity)
  );
  const queue: { x: number; y: number; d: number }[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isWaterTerrain(terrainMatrix[y]?.[x])) {
        landDist[y]![x] = 0;
        queue.push({ x, y, d: 0 });
      }
    }
  }

  computeGridDistanceField(queue, landDist, width, height);
  return landDist;
}

function markCircleMask(
  mask: boolean[][],
  cx: number,
  cy: number,
  radius: number,
  width: number,
  height: number
): void {
  for (let dy = -radius; dy <= radius; dy++) {
    const ny = cy + dy;
    if (ny < 0 || ny >= height) continue;
    for (let dx = -radius; dx <= radius; dx++) {
      const nx = cx + dx;
      if (nx < 0 || nx >= width) continue;
      mask[ny]![nx] = true;
    }
  }
}

function markPortExitMask(
  mask: boolean[][],
  port: PortZoneRect,
  margin: number,
  width: number,
  height: number
): void {
  const minY = Math.max(0, port.y - margin);
  const maxY = Math.min(height - 1, port.y + port.height - 1 + margin);
  const minX = Math.max(0, port.x - margin);
  const maxX = Math.min(width - 1, port.x + port.width - 1 + margin);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      mask[y]![x] = true;
    }
  }
}

/**
 * Protects shallow navigable waters along immediate coasts, bridges, port docks, and Surf channels.
 */
function stampSurfProtectedDisk(
  protectedGrid: boolean[][],
  cx: number,
  cy: number,
  radius: number,
  width: number,
  height: number
): void {
  const radiusSqLimit = radius * radius + 1;
  for (let dy = -radius; dy <= radius; dy++) {
    const ny = cy + dy;
    if (ny < 0 || ny >= height) continue;
    for (let dx = -radius; dx <= radius; dx++) {
      const nx = cx + dx;
      if (nx < 0 || nx >= width) continue;
      if (dx * dx + dy * dy > radiusSqLimit) continue;
      if (isWithinMarginRing(nx, ny, width, height, STRICT_ESCAPE_RING_CLEARANCE)) continue;
      protectedGrid[ny]![nx] = true;
    }
  }
}

interface SurfChannelProtectionGrids {
  readonly protectedGrid: boolean[][];
  readonly coreGrid: boolean[][];
}

function computeSurfProtectedGrid(
  opts: CoastalMaritimeSealingOptions,
  landDist: readonly (readonly number[])[]
): SurfChannelProtectionGrids {
  const { bridgeGrid, surfWaypoints, portZones, seed, width, height } = opts;
  const protectedGrid: boolean[][] = Array.from({ length: height }, () =>
    Array<boolean>(width).fill(false)
  );
  const coreGrid: boolean[][] = Array.from({ length: height }, () =>
    Array<boolean>(width).fill(false)
  );
  const channelNoise = new SimplexNoise(seed + SURF_CHANNEL_SEED_OFFSET);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (
        (landDist[y]?.[x] ?? Infinity) <= MIN_SHALLOW_SHORE_PROTECTION &&
        !isWithinMarginRing(x, y, width, height, STRICT_ESCAPE_RING_CLEARANCE)
      ) {
        protectedGrid[y]![x] = true;
        coreGrid[y]![x] = true;
      }
      if (!bridgeGrid[y]?.[x]) continue;
      markCircleMask(protectedGrid, x, y, BRIDGE_PROTECTED_RADIUS, width, height);
      markCircleMask(coreGrid, x, y, BRIDGE_PROTECTED_RADIUS, width, height);
    }
  }

  if (portZones) {
    for (const port of portZones) {
      markPortExitMask(protectedGrid, port, PORT_EXIT_CLEARANCE_TILES, width, height);
      markPortExitMask(coreGrid, port, PORT_EXIT_CLEARANCE_TILES, width, height);
    }
  }

  const hasExplicitSeaBoxes = Boolean(
    opts.seaRouteBoxes &&
    opts.seaRouteBoxes.length > 0 &&
    Math.min(width, height) >= MEDIUM_MAP_SURF_BAND_THRESHOLD
  );
  const stampProfileWaypoint = (
    wp: RouteWaypoint,
    channelNoiseVal: number,
    bloomNoiseVal: number,
    archetype?: SurfRouteArchetype
  ): void => {
    if (hasExplicitSeaBoxes) {
      stampSurfProtectedDisk(protectedGrid, wp.x, wp.y, SURF_CORRIDOR_MIN_RADIUS, width, height);
      stampSurfProtectedDisk(coreGrid, wp.x, wp.y, 1, width, height);
      return;
    }
    const radiusSpan = SURF_CORRIDOR_MAX_RADIUS - SURF_CORRIDOR_MIN_RADIUS;
    const rawRadius =
      archetype === 'rock_channel_slalom'
        ? SURF_CORRIDOR_MIN_RADIUS + 1
        : archetype === 'stepping_stone_islets' || archetype === 'sandbar_shoals'
          ? Math.max(4, Math.round(SURF_CORRIDOR_MIN_RADIUS + 1 + channelNoiseVal * radiusSpan))
          : Math.max(
              SURF_CORRIDOR_MIN_RADIUS + 1,
              Math.round(SURF_CORRIDOR_MIN_RADIUS + channelNoiseVal * radiusSpan)
            );
    const jitterGain = archetype === 'rock_channel_slalom' ? 2 : SURF_WAYPOINT_CURVE_JITTER_GAIN;
    const jitterX = Math.round((bloomNoiseVal - 0.5) * jitterGain);
    const jitterY = Math.round((channelNoiseVal - 0.5) * jitterGain);
    stampSurfProtectedDisk(
      protectedGrid,
      Math.max(
        STRICT_ESCAPE_RING_CLEARANCE,
        Math.min(width - 1 - STRICT_ESCAPE_RING_CLEARANCE, wp.x + jitterX)
      ),
      Math.max(
        STRICT_ESCAPE_RING_CLEARANCE,
        Math.min(height - 1 - STRICT_ESCAPE_RING_CLEARANCE, wp.y + jitterY)
      ),
      rawRadius,
      width,
      height
    );
    stampSurfProtectedDisk(protectedGrid, wp.x, wp.y, SURF_CORRIDOR_MIN_RADIUS + 1, width, height);
    stampSurfProtectedDisk(coreGrid, wp.x, wp.y, SURF_CORRIDOR_MIN_RADIUS, width, height);
  };

  if (surfWaypoints || opts.surfChannelProfiles) {
    const bloomNoise = new SimplexNoise(seed + REEF_CLUSTER_NOISE_SEED_OFFSET);
    for (const wp of surfWaypoints ?? []) {
      const nVal = fbm2DNormalized(channelNoise, wp.x, wp.y, {
        scale: SURF_CHANNEL_NOISE_SCALE,
        octaves: REEF_NOISE_OCTAVES
      });
      const bVal = fbm2DNormalized(bloomNoise, wp.x, wp.y, {
        scale: SURF_SHOAL_BLOOM_SCALE,
        octaves: REEF_NOISE_OCTAVES
      });
      stampProfileWaypoint(wp, nVal, bVal);
    }
    for (const profile of opts.surfChannelProfiles ?? []) {
      for (const wp of profile.waypoints) {
        const nVal = fbm2DNormalized(channelNoise, wp.x, wp.y, {
          scale: SURF_CHANNEL_NOISE_SCALE,
          octaves: REEF_NOISE_OCTAVES
        });
        const bVal = fbm2DNormalized(bloomNoise, wp.x, wp.y, {
          scale: SURF_SHOAL_BLOOM_SCALE,
          octaves: REEF_NOISE_OCTAVES
        });
        stampProfileWaypoint(wp, nVal, bVal, profile.archetype);
      }
    }
  }

  if (opts.seaRouteBoxes && opts.seaRouteBoxes.length > 0) {
    stampSeaRouteBoxesProtection({
      seaRouteBoxes: opts.seaRouteBoxes,
      protectedGrid,
      coreGrid,
      landDist,
      seed,
      width,
      height
    });
  }

  return { protectedGrid, coreGrid };
}

const SEA_BOX_BITE_SEED_OFFSET = 619 as const;
const SEA_BOX_BITE_NOISE_SCALE = 0.085 as const;
const SEA_BOX_BITE_MAX_DEPTH = 4 as const;
const SEA_BOX_BITE_LAND_CLEARANCE = 3 as const;

interface SeaBoxProtectionOptions {
  readonly seaRouteBoxes: readonly ParcelBoxRect[];
  readonly protectedGrid: boolean[][];
  readonly coreGrid: boolean[][];
  readonly landDist: readonly (readonly number[])[];
  readonly seed: number;
  readonly width: number;
  readonly height: number;
}

function computeSeaBoxOuterEdgeDistance(
  boxMask: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const maxDist = SEA_BOX_BITE_MAX_DEPTH + 2;
  const dist = new Uint8Array(width * height).fill(maxDist);
  const queue: number[] = [];

  for (let y = STRICT_ESCAPE_RING_CLEARANCE; y < height - STRICT_ESCAPE_RING_CLEARANCE; y++) {
    const rowOff = y * width;
    for (let x = STRICT_ESCAPE_RING_CLEARANCE; x < width - STRICT_ESCAPE_RING_CLEARANCE; x++) {
      const idx = rowOff + x;
      if (boxMask[idx] !== 1) continue;
      const touchesOut =
        boxMask[idx - 1] !== 1 ||
        boxMask[idx + 1] !== 1 ||
        boxMask[idx - width] !== 1 ||
        boxMask[idx + width] !== 1;
      if (touchesOut) {
        dist[idx] = 0;
        queue.push(idx);
      }
    }
  }

  const stepOffsets = [-1, 1, -width, width] as const;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head]!;
    const nextD = dist[cur]! + 1;
    if (nextD > SEA_BOX_BITE_MAX_DEPTH) continue;
    for (const off of stepOffsets) {
      const nIdx = cur + off;
      if (boxMask[nIdx] === 1 && dist[nIdx]! > nextD) {
        dist[nIdx] = nextD;
        queue.push(nIdx);
      }
    }
  }

  return dist;
}

function stampSeaRouteBoxesProtection(opts: SeaBoxProtectionOptions): void {
  const { seaRouteBoxes, protectedGrid, coreGrid, landDist, seed, width, height } = opts;
  if (seaRouteBoxes.length === 0) return;

  const boxMask = new Uint8Array(width * height);
  for (const box of seaRouteBoxes) {
    const x0 = Math.max(STRICT_ESCAPE_RING_CLEARANCE, box.x);
    const y0 = Math.max(STRICT_ESCAPE_RING_CLEARANCE, box.y);
    const x1 = Math.min(width - STRICT_ESCAPE_RING_CLEARANCE, box.x + box.w);
    const y1 = Math.min(height - STRICT_ESCAPE_RING_CLEARANCE, box.y + box.h);
    for (let y = y0; y < y1; y++) {
      const rowOff = y * width;
      for (let x = x0; x < x1; x++) {
        boxMask[rowOff + x] = 1;
      }
    }
  }

  const edgeDist = computeSeaBoxOuterEdgeDistance(boxMask, width, height);
  const biteNoise = new SimplexNoise(seed + SEA_BOX_BITE_SEED_OFFSET);
  const carvedMask = new Uint8Array(width * height);

  const maxBite =
    Math.min(width, height) >= MEDIUM_MAP_SURF_BAND_THRESHOLD ? SEA_BOX_BITE_MAX_DEPTH : 0;
  // Carve organic coves & reef indentations along exposed outer box rims
  // while strictly protecting the navigable waypoint spine (coreGrid) and immediate land coasts.
  for (let y = STRICT_ESCAPE_RING_CLEARANCE; y < height - STRICT_ESCAPE_RING_CLEARANCE; y++) {
    const rowOff = y * width;
    for (let x = STRICT_ESCAPE_RING_CLEARANCE; x < width - STRICT_ESCAPE_RING_CLEARANCE; x++) {
      const idx = rowOff + x;
      if (boxMask[idx] !== 1) continue;
      const nVal = fbm2DNormalized(biteNoise, x, y, {
        scale: SEA_BOX_BITE_NOISE_SCALE,
        octaves: REEF_NOISE_OCTAVES
      });
      const biteDepth = Math.round(nVal * maxBite);
      const isProtectedSpine = Boolean(coreGrid[y]?.[x]);
      const nearLand = (landDist[y]?.[x] ?? Infinity) <= SEA_BOX_BITE_LAND_CLEARANCE;
      if (!isProtectedSpine && !nearLand && edgeDist[idx]! < biteDepth) {
        protectedGrid[y]![x] = false;
        continue;
      }
      carvedMask[idx] = 1;
      protectedGrid[y]![x] = true;
    }
  }

  // Interior cells inside the organic carved channel stay 100% navigable shallow water;
  // only the undulating 1-tile rim stays outside coreGrid so staggered sea-rock chains frame it naturally.
  for (let y = STRICT_ESCAPE_RING_CLEARANCE; y < height - STRICT_ESCAPE_RING_CLEARANCE; y++) {
    const rowOff = y * width;
    for (let x = STRICT_ESCAPE_RING_CLEARANCE; x < width - STRICT_ESCAPE_RING_CLEARANCE; x++) {
      const idx = rowOff + x;
      if (carvedMask[idx] !== 1) continue;
      const allInside =
        carvedMask[idx - 1] === 1 &&
        carvedMask[idx + 1] === 1 &&
        carvedMask[idx - width] === 1 &&
        carvedMask[idx + width] === 1;
      if (allInside) {
        coreGrid[y]![x] = true;
      } else if ((landDist[y]?.[x] ?? Infinity) > SEA_BOX_BITE_LAND_CLEARANCE) {
        coreGrid[y]![x] = false;
      }
    }
  }
}

function resolveShelfRange(width: number, height: number): { base: number; extra: number } {
  const minDim = Math.min(width, height);
  if (minDim >= LARGE_MAP_SURF_BAND_THRESHOLD) {
    return { base: SHELF_BASE_LARGE, extra: SHELF_EXTRA_LARGE };
  }
  if (minDim >= MEDIUM_MAP_SURF_BAND_THRESHOLD) {
    return { base: SHELF_BASE_MEDIUM, extra: SHELF_EXTRA_MEDIUM };
  }
  return { base: SHELF_BASE_SMALL, extra: SHELF_EXTRA_SMALL };
}

function computeOrganicShelfDepth(
  noise: SimplexNoise,
  x: number,
  y: number,
  base: number,
  extra: number
): number {
  const nVal = fbm2DNormalized(noise, x, y, {
    scale: DEEP_SHELF_NOISE_SCALE,
    octaves: DEEP_SHELF_NOISE_OCTAVES
  });
  if (nVal >= DEEP_SHELF_TRENCH_THRESHOLD) {
    return MIN_DEEP_WATER_LAND_DISTANCE;
  }
  return Math.max(
    MIN_DEEP_WATER_LAND_DISTANCE,
    base + Math.round((nVal - DEEP_SHELF_NOISE_MIDPOINT) * extra)
  );
}

/**
 * Fills all outer oceanic basins and map boundary buffers with impassable `'water_deep'`.
 */
function buildOrganicDeepOceanMask(
  opts: CoastalMaritimeSealingOptions,
  oceanMask: readonly (readonly boolean[])[],
  landDist: readonly (readonly number[])[],
  surfProtectedGrid: readonly (readonly boolean[])[]
): boolean[][] {
  const { terrainMatrix, bridgeGrid, seed, width, height } = opts;
  const shelfNoise = new SimplexNoise(seed + DEEP_SHELF_NOISE_SEED_OFFSET);
  const { base, extra } = resolveShelfRange(width, height);

  const deepMask: boolean[][] = Array.from({ length: height }, () =>
    Array<boolean>(width).fill(false)
  );

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!oceanMask[y]?.[x] || bridgeGrid[y]?.[x]) continue;
      if (touchesGrass8(terrainMatrix, x, y, width, height)) continue;

      const dist = landDist[y]?.[x] ?? Infinity;
      if (dist < MIN_DEEP_WATER_LAND_DISTANCE) continue;

      if (isWithinMarginRing(x, y, width, height, OCEAN_OUTER_BORDER_CLEARANCE)) {
        deepMask[y]![x] = true;
        continue;
      }

      if (surfProtectedGrid[y]?.[x]) continue;

      const shelfDepth = computeOrganicShelfDepth(shelfNoise, x, y, base, extra);
      if (dist > shelfDepth) {
        deepMask[y]![x] = true;
      }
    }
  }

  smoothDeepOceanMask(deepMask, width, height);
  return deepMask;
}

function smoothDeepOceanMask(deepMask: boolean[][], width: number, height: number): void {
  const toClear: GridPoint[] = [];
  for (let y = OCEAN_OUTER_BORDER_CLEARANCE; y < height - OCEAN_OUTER_BORDER_CLEARANCE; y++) {
    for (let x = OCEAN_OUTER_BORDER_CLEARANCE; x < width - OCEAN_OUTER_BORDER_CLEARANCE; x++) {
      if (!deepMask[y]?.[x]) continue;
      let orthoCount = 0;
      for (const [dx, dy] of CARDINAL_OFFSETS) {
        if (deepMask[y + dy]?.[x + dx]) orthoCount++;
      }
      if (orthoCount < DEEP_SHELF_MIN_ORTHO_NEIGHBORS) {
        toClear.push({ x, y });
      }
    }
  }
  for (const pt of toClear) {
    deepMask[pt.y]![pt.x] = false;
  }
}

function touchesRockCardinal(rockKeys: ReadonlySet<string>, x: number, y: number): boolean {
  return (
    rockKeys.has(`${x - 1}_${y}`) ||
    rockKeys.has(`${x + 1}_${y}`) ||
    rockKeys.has(`${x}_${y - 1}`) ||
    rockKeys.has(`${x}_${y + 1}`)
  );
}

function touchesDeepMaskCardinal(
  deepMask: readonly (readonly boolean[])[],
  x: number,
  y: number,
  width: number,
  height: number
): boolean {
  for (const [dx, dy] of CARDINAL_OFFSETS) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
    if (deepMask[ny]?.[nx]) return true;
  }
  return false;
}

function addDeepHalosUnderExistingChannelRocks(
  opts: CoastalMaritimeSealingOptions,
  oceanMask: readonly (readonly boolean[])[],
  deepMask: boolean[][],
  landDist: readonly (readonly number[])[]
): void {
  const { terrainMatrix, bridgeGrid, maritimeRockObstacles, width, height } = opts;
  for (const rock of maritimeRockObstacles) {
    const { x, y } = rock;
    if (!oceanMask[y]?.[x] || deepMask[y]?.[x] || bridgeGrid[y]?.[x]) continue;
    if ((landDist[y]?.[x] ?? 0) < MIN_DEEP_WATER_LAND_DISTANCE) continue;
    if (touchesGrass8(terrainMatrix, x, y, width, height)) continue;
    deepMask[y]![x] = true;
  }
}

interface VermilionFrontierOptions {
  readonly opts: CoastalMaritimeSealingOptions;
  readonly oceanMask: readonly (readonly boolean[])[];
  readonly baseDeepMask: readonly (readonly boolean[])[];
  readonly deepMask: boolean[][];
  readonly landDist: readonly (readonly number[])[];
  readonly surfProtectedGrid: readonly (readonly boolean[])[];
  readonly surfCoreGrid: readonly (readonly boolean[])[];
  readonly rockKeys: Set<string>;
}

/**
 * Places the iconic Vermilion City (Ciudad Carmín) stepping-stone sea-rock cordon continuously
 * around the ENTIRE oceanic continent coastline and both flanks of every Surf corridor:
 * - Strictly 1 tile inside the real deep-ocean frontier (`baseDeepMask`)
 * - Strictly spaced without 4-connected orthogonal rock clumps (`!touchesRockCardinal`)
 * - Rounded `'water_deep'` tile directly underneath each clean `poke_water_rocks_calm.png` boulder
 * - Zero rocks in inland freshwater lakes or rivers (`oceanMask === false`)
 */
function lineOceanFrontierWithVermilionCordon(ctx: VermilionFrontierOptions): void {
  const {
    opts,
    oceanMask,
    baseDeepMask,
    deepMask,
    landDist,
    surfProtectedGrid,
    surfCoreGrid,
    rockKeys
  } = ctx;
  const { terrainMatrix, bridgeGrid, maritimeRockObstacles, width, height } = opts;

  for (let y = STRICT_ESCAPE_RING_CLEARANCE; y < height - STRICT_ESCAPE_RING_CLEARANCE; y++) {
    for (let x = STRICT_ESCAPE_RING_CLEARANCE; x < width - STRICT_ESCAPE_RING_CLEARANCE; x++) {
      if (!oceanMask[y]?.[x] || baseDeepMask[y]?.[x] || bridgeGrid[y]?.[x]) continue;
      if (surfProtectedGrid[y]?.[x] && surfCoreGrid[y]?.[x]) continue;
      if ((landDist[y]?.[x] ?? 0) < MIN_DEEP_WATER_LAND_DISTANCE) continue;
      if (touchesGrass8(terrainMatrix, x, y, width, height)) continue;
      if (!touchesDeepMaskCardinal(baseDeepMask, x, y, width, height)) continue;

      const key = `${x}_${y}`;
      if (rockKeys.has(key) || touchesRockCardinal(rockKeys, x, y)) continue;

      deepMask[y]![x] = true;
      rockKeys.add(key);
      maritimeRockObstacles.push({
        x,
        y,
        prefabFile: CANONICAL_WATER_ROCK_OBSTACLE
      });
    }
  }
}

/**
 * Verifies via 4-way BFS from every coastal shallow water tile that NO reachable `'water'`
 * cell can reach the outer 2-tile map boundary; plugs any residual leak hermetically.
 */
function enforceZeroBorderEscapeBFS(
  opts: CoastalMaritimeSealingOptions,
  oceanMask: readonly (readonly boolean[])[],
  deepMask: boolean[][],
  landDist: readonly (readonly number[])[],
  rockKeys: Set<string>
): void {
  const { terrainMatrix, bridgeGrid, maritimeRockObstacles, width, height } = opts;

  const isPassableShallow = (x: number, y: number): boolean =>
    Boolean(oceanMask[y]?.[x]) &&
    !deepMask[y]?.[x] &&
    !rockKeys.has(`${x}_${y}`) &&
    !bridgeGrid[y]?.[x];

  // Seal any shallow water directly inside the strict 2-tile perimeter first
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isWithinMarginRing(x, y, width, height, STRICT_ESCAPE_RING_CLEARANCE)) continue;
      if (!isPassableShallow(x, y)) continue;

      if (
        (landDist[y]?.[x] ?? Infinity) >= MIN_DEEP_WATER_LAND_DISTANCE &&
        !touchesGrass8(terrainMatrix, x, y, width, height)
      ) {
        deepMask[y]![x] = true;
      } else {
        const key = `${x}_${y}`;
        rockKeys.add(key);
        maritimeRockObstacles.push({
          x,
          y,
          prefabFile: CANONICAL_WATER_ROCK_OBSTACLE
        });
      }
    }
  }

  // Verify via 4-way BFS from all coastal shallow seeds that outer rim stays unreachable
  const visited: boolean[][] = Array.from({ length: height }, () =>
    Array<boolean>(width).fill(false)
  );
  const queue: GridPoint[] = [];

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (!isPassableShallow(x, y)) continue;
      const touchesShore =
        !oceanMask[y - 1]?.[x] ||
        !oceanMask[y + 1]?.[x] ||
        !oceanMask[y]?.[x - 1] ||
        !oceanMask[y]?.[x + 1];
      if (touchesShore) {
        visited[y]![x] = true;
        queue.push({ x, y });
      }
    }
  }

  if (queue.length === 0) return;
  floodFillGrid(queue, visited, width, height, isPassableShallow);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!visited[y]?.[x]) continue;
      if (!isWithinMarginRing(x, y, width, height, 1)) continue;
      const key = `${x}_${y}`;
      if (rockKeys.has(key)) continue;
      rockKeys.add(key);
      maritimeRockObstacles.push({
        x,
        y,
        prefabFile: CANONICAL_WATER_ROCK_OBSTACLE
      });
    }
  }
}

/**
 * Prunes tiny isolated 1-4 rock confetti specks floating disconnected from continuous
 * FireRed reef chains so coastal barriers read as cohesive rock formations.
 */
function pruneDetachedMaritimeSpecks(
  maritimeRockObstacles: MaritimeRockObstacle[],
  rockKeys: Set<string>,
  deepMask: boolean[][],
  baseDeepMask: readonly (readonly boolean[])[]
): void {
  if (maritimeRockObstacles.length === 0) return;

  const coordSet = new Set<string>(maritimeRockObstacles.map((r) => `${r.x}_${r.y}`));
  const visited = new Set<string>();
  const keptKeys = new Set<string>();

  const collectReefComponent = (startX: number, startY: number): string[] => {
    const queue: GridPoint[] = [{ x: startX, y: startY }];
    const component: string[] = [];
    visited.add(`${startX}_${startY}`);
    while (queue.length > 0) {
      const cur = queue.pop()!;
      component.push(`${cur.x}_${cur.y}`);
      for (let dy = -REEF_PRUNE_NEIGHBOR_RADIUS; dy <= REEF_PRUNE_NEIGHBOR_RADIUS; dy++) {
        for (let dx = -REEF_PRUNE_NEIGHBOR_RADIUS; dx <= REEF_PRUNE_NEIGHBOR_RADIUS; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nk = `${cur.x + dx}_${cur.y + dy}`;
          if (coordSet.has(nk) && !visited.has(nk)) {
            visited.add(nk);
            queue.push({ x: cur.x + dx, y: cur.y + dy });
          }
        }
      }
    }
    return component;
  };

  for (const rock of maritimeRockObstacles) {
    const startKey = `${rock.x}_${rock.y}`;
    if (visited.has(startKey)) continue;
    const component = collectReefComponent(rock.x, rock.y);
    if (component.length >= MIN_CONTIGUOUS_REEF_CLUSTER_SIZE) {
      for (const k of component) keptKeys.add(k);
    }
  }

  // Keep rocks that belong to continuous reef chains; restore baseDeepMask if a stray speck is pruned
  const filtered = maritimeRockObstacles.filter((r) => {
    const k = `${r.x}_${r.y}`;
    if (keptKeys.has(k)) return true;
    deepMask[r.y]![r.x] = Boolean(baseDeepMask[r.y]?.[r.x]);
    rockKeys.delete(k);
    return false;
  });

  maritimeRockObstacles.length = 0;
  for (const r of filtered) {
    maritimeRockObstacles.push(r);
  }
}

const MIN_ISOLATED_DEEP_WATER_POCKET = 20 as const;
const DEEP_HOLE_FILL_PASSES = 2 as const;

function fillSingleCellShallowHolesInDeepMask(
  deepMask: boolean[][],
  opts: CoastalMaritimeSealingOptions,
  oceanMask: readonly (readonly boolean[])[],
  landDist: readonly (readonly number[])[]
): void {
  const { terrainMatrix, bridgeGrid, width, height } = opts;
  for (let pass = 0; pass < DEEP_HOLE_FILL_PASSES; pass++) {
    const toFill: GridPoint[] = [];
    for (let y = OCEAN_OUTER_BORDER_CLEARANCE; y < height - OCEAN_OUTER_BORDER_CLEARANCE; y++) {
      for (let x = OCEAN_OUTER_BORDER_CLEARANCE; x < width - OCEAN_OUTER_BORDER_CLEARANCE; x++) {
        if (!oceanMask[y]?.[x] || deepMask[y]?.[x] || bridgeGrid[y]?.[x]) continue;
        if ((landDist[y]?.[x] ?? 0) < MIN_DEEP_WATER_LAND_DISTANCE) continue;
        if (touchesGrass8(terrainMatrix, x, y, width, height)) continue;
        if (
          deepMask[y - 1]?.[x] &&
          deepMask[y + 1]?.[x] &&
          deepMask[y]?.[x - 1] &&
          deepMask[y]?.[x + 1]
        ) {
          toFill.push({ x, y });
        }
      }
    }
    if (toFill.length === 0) break;
    for (const pt of toFill) {
      deepMask[pt.y]![pt.x] = true;
    }
  }
}

function collectDeepWaterComponent(
  startIdx: number,
  deepMask: readonly (readonly boolean[])[],
  rockKeys: ReadonlySet<string>,
  visited: Uint8Array,
  width: number,
  height: number
): {
  readonly cells: readonly number[];
  readonly touchesBorder: boolean;
  readonly hasRock: boolean;
} {
  const queue = [startIdx];
  visited[startIdx] = 1;
  let touchesBorder = false;
  let hasRock = false;

  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head]!;
    const cx = cur % width;
    const cy = Math.floor(cur / width);
    if (isWithinMarginRing(cx, cy, width, height, OCEAN_OUTER_BORDER_CLEARANCE)) {
      touchesBorder = true;
    }
    if (rockKeys.has(`${cx}_${cy}`)) {
      hasRock = true;
    }
    for (const [dx, dy] of CARDINAL_OFFSETS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const nk = ny * width + nx;
      if (!visited[nk] && deepMask[ny]?.[nx]) {
        visited[nk] = 1;
        queue.push(nk);
      }
    }
  }
  return { cells: queue, touchesBorder, hasRock };
}

function cleanDeepWaterMorphology(
  deepMask: boolean[][],
  opts: CoastalMaritimeSealingOptions,
  oceanMask: readonly (readonly boolean[])[],
  landDist: readonly (readonly number[])[],
  rockKeys: ReadonlySet<string>
): void {
  const { width, height } = opts;
  fillSingleCellShallowHolesInDeepMask(deepMask, opts, oceanMask, landDist);

  const visited = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const startIdx = y * width + x;
      if (!deepMask[y]?.[x] || visited[startIdx]) continue;
      const comp = collectDeepWaterComponent(startIdx, deepMask, rockKeys, visited, width, height);
      if (
        !comp.touchesBorder &&
        !comp.hasRock &&
        comp.cells.length < MIN_ISOLATED_DEEP_WATER_POCKET
      ) {
        for (const idx of comp.cells) {
          deepMask[Math.floor(idx / width)]![idx % width] = false;
        }
      }
    }
  }
}

/**
 * Seals all navigable coastal waters and Surf routes using impassable `'water_deep'` ocean basins
 * and Vermilion City diagonal stepping-stone sea-rock cordons. Returns newly designated `'water_deep'` grid points.
 */
export function sealCoastalSeaWithMaritimeRocks(
  opts: CoastalMaritimeSealingOptions
): MaritimeSealingResult {
  const { terrainMatrix, width, height } = opts;
  const rockKeys: Set<string> = new Set<string>(opts.occupiedKeys);
  for (const r of opts.maritimeRockObstacles) {
    rockKeys.add(`${r.x}_${r.y}`);
  }
  const oceanMask = computeOceanMask(terrainMatrix, width, height);
  const landDist = computeLandDistanceField(terrainMatrix, width, height);
  const { protectedGrid: surfProtectedGrid, coreGrid: surfCoreGrid } = computeSurfProtectedGrid(
    opts,
    landDist
  );

  const deepMask = buildOrganicDeepOceanMask(opts, oceanMask, landDist, surfProtectedGrid);
  const baseDeepMask = deepMask.map((row) => [...row]);

  addDeepHalosUnderExistingChannelRocks(opts, oceanMask, deepMask, landDist);
  lineOceanFrontierWithVermilionCordon({
    opts,
    oceanMask,
    baseDeepMask,
    deepMask,
    landDist,
    surfProtectedGrid,
    surfCoreGrid,
    rockKeys
  });
  pruneDetachedMaritimeSpecks(opts.maritimeRockObstacles, rockKeys, deepMask, baseDeepMask);
  enforceZeroBorderEscapeBFS(opts, oceanMask, deepMask, landDist, rockKeys);
  addDeepHalosUnderExistingChannelRocks(opts, oceanMask, deepMask, landDist);
  cleanDeepWaterMorphology(deepMask, opts, oceanMask, landDist, rockKeys);

  const deepWaterCells: GridPoint[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (deepMask[y]?.[x] && terrainMatrix[y]?.[x] !== 'water_deep') {
        deepWaterCells.push({ x, y });
      }
    }
  }

  return { deepWaterCells };
}

/**
 * Synchronizes newly stamped `'water_deep'` cells across `continent.terrainMatrix`,
 * `continent.resolvedWater`, and `continent.cells` preserving rounded transition overlays.
 */
export function applyDeepWaterCellsToContinent(
  continent: ContinentMapResult,
  deepWaterCells: readonly GridPoint[],
  bridgeGrid?: readonly (readonly boolean[])[]
): void {
  if (deepWaterCells.length === 0) return;

  const { width, height } = continent;
  const nextMatrix: WaterTerrainKind[][] = continent.terrainMatrix.map((row) => [...row]);
  let minX = width - 1;
  let minY = height - 1;
  let maxX = 0;
  let maxY = 0;

  for (const pt of deepWaterCells) {
    const row = nextMatrix[pt.y];
    if (!row) continue;
    row[pt.x] = 'water_deep';
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }

  // Eliminate 1x1 shallow checkerboard speckles inside both ocean trenches and inland deep lakes
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (nextMatrix[y]?.[x] !== 'water' || bridgeGrid?.[y]?.[x]) continue;
      if (
        nextMatrix[y - 1]?.[x] === 'water_deep' &&
        nextMatrix[y + 1]?.[x] === 'water_deep' &&
        nextMatrix[y]?.[x - 1] === 'water_deep' &&
        nextMatrix[y]?.[x + 1] === 'water_deep'
      ) {
        nextMatrix[y]![x] = 'water_deep';
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  const expandedBounds: DirtyTileBounds = {
    minX: Math.max(0, minX - 1),
    minY: Math.max(0, minY - 1),
    maxX: Math.min(width - 1, maxX + 1),
    maxY: Math.min(height - 1, maxY + 1)
  };

  const nextResolvedWater: ResolvedWaterMapResult = resolveWaterCoastInBounds(
    continent.resolvedWater,
    nextMatrix,
    expandedBounds,
    bridgeGrid
  );

  const nextCells = continent.cells.map((row, y) => {
    if (y < expandedBounds.minY || y > expandedBounds.maxY) return row;
    return row.map((cell, x) => {
      if (x < expandedBounds.minX || x > expandedBounds.maxX) return cell;
      const waterDetail = nextResolvedWater.cellDetails[y]?.[x];
      const terrain = nextMatrix[y]?.[x];
      if (!terrain || !isWaterTerrain(terrain)) return cell;

      return {
        ...cell,
        terrain,
        isWalkable: false,
        waterRole: waterDetail?.role,
        layerStack:
          waterDetail?.layerStack ??
          (terrain === 'water_deep' ? [DEEP_WATER_TILE_NAME] : cell.layerStack)
      };
    });
  });

  const mutableContinent = continent as {
    terrainMatrix: WaterTerrainMatrix;
    resolvedWater: ResolvedWaterMapResult;
    cells: ContinentMapResult['cells'];
  };
  mutableContinent.terrainMatrix = nextMatrix;
  mutableContinent.resolvedWater = nextResolvedWater;
  mutableContinent.cells = nextCells;
}
