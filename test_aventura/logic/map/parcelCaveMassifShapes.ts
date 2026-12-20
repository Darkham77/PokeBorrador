/**
 * test_aventura/logic/map/parcelCaveMassifShapes.ts
 *
 * ASYMMETRIC CAVE MASSIF SILHOUETTES (5 ARCHETYPES) & ENCLOSED MOUNTAIN COURTYARD SEALER
 *
 * Block 10D.1 & 10D.3:
 *   - Replaces the single symmetrical inverted-"T" tunnel/cave massif mold with 5 distinct
 *     organic Game Freak mountain silhouettes (`diagonal_ridge`, `crescent_amphitheater`,
 *     `west_spur`, `east_spur`, `stepped_plateau`) while keeping south cave walls and central
 *     tunnel dividers 100% solid and autotile-safe.
 *   - Eliminates enclosed inaccessible height=0 mountain courtyards (e.g. square mountain boxes)
 *     by filling dry interior pockets or opening clean southern valley passes before sanitization.
 */

import {
  CAVE_MASSIF_ARCHETYPES,
  type CaveMassifArchetype
} from '../../types/map/routeDesignTypes.ts';
import { SimplexNoise } from './noise/simplexNoise.ts';
import type { RectBox } from './parcelOccupancyBoard.ts';
import type { MountainMassifSpec } from './parcelRegionLayouts.ts';
import type { WaterTerrainKind } from './waterAutotileEngine.ts';

const MASSIF_SHAPE_TUNING = {
  noiseBiasOffset: 0.35,
  noiseScale: 1.4,
  saddleCenterLimit: 0.45,
  westSpurCutoff: 0.58,
  eastSpurCutoff: 0.42,
  noiseSeedBase: 613,
  noiseSeedStep: 151,
  chunkNoiseStep: 0.8,
  rowNoiseX: 0.4,
  colNoiseY: 0.7,
  tier3TunnelPad: 6,
  tier3ScenicPad: 5,
  canyonBreachWidth: 4,
  minTier2W: 20,
  minTier2H: 14,
  minTier3W: 26,
  minTier3H: 17,
  spurMaxDepth: 6
} as const;

function resolveCaveMassifArchetype(
  seed: number,
  massifIndex: number,
  explicit?: CaveMassifArchetype
): CaveMassifArchetype {
  if (explicit) return explicit;
  const idx = Math.abs(seed * 7 + massifIndex * 3) % CAVE_MASSIF_ARCHETYPES.length;
  return CAVE_MASSIF_ARCHETYPES[idx]!;
}

interface ArchetypeInsets {
  readonly leftInset: number;
  readonly rightInset: number;
  readonly topInset: number;
}

function computeArchetypeCellInsets(
  archetype: CaveMassifArchetype,
  dx: number,
  dy: number,
  w: number,
  h: number,
  isSouthBand: boolean,
  noiseVal: number
): ArchetypeInsets {
  const normX = w > 1 ? dx / (w - 1) : 0.5;
  const normY = h > 1 ? dy / (h - 1) : 0.5;
  const jitter = Math.max(
    0,
    Math.min(
      2,
      Math.round((noiseVal + MASSIF_SHAPE_TUNING.noiseBiasOffset) * MASSIF_SHAPE_TUNING.noiseScale)
    )
  );

  if (archetype === 'diagonal_ridge') {
    const slopeLeft = isSouthBand ? 0 : Math.round((1 - normY) * 4);
    const slopeRight = isSouthBand ? 0 : Math.round(normY * 2);
    const topSlope = Math.round(normX * 3);
    return {
      leftInset: Math.min(5, slopeLeft + jitter),
      rightInset: Math.min(4, slopeRight + (jitter > 1 ? 1 : 0)),
      topInset: Math.min(4, topSlope + (jitter > 0 ? 1 : 0))
    };
  }
  if (archetype === 'crescent_amphitheater') {
    const centerDist = Math.abs(normX - 0.5) * 2;
    const saddleTop = centerDist < MASSIF_SHAPE_TUNING.saddleCenterLimit ? 3 : 0;
    const edgeRound = isSouthBand ? 0 : Math.round((1 - normY) * 2);
    return {
      leftInset: Math.min(3, edgeRound + (jitter > 1 ? 1 : 0)),
      rightInset: Math.min(3, edgeRound + (jitter > 1 ? 1 : 0)),
      topInset: Math.min(4, saddleTop + jitter)
    };
  }
  if (archetype === 'west_spur') {
    const eastDrop = normX > MASSIF_SHAPE_TUNING.westSpurCutoff ? 3 : 0;
    const rightTrim = isSouthBand ? 0 : normY < 0.5 ? 4 : 1;
    return {
      leftInset: isSouthBand ? 0 : jitter > 1 ? 1 : 0,
      rightInset: Math.min(5, rightTrim + (jitter > 1 ? 1 : 0)),
      topInset: Math.min(4, eastDrop + (jitter > 1 ? 1 : 0))
    };
  }
  if (archetype === 'east_spur') {
    const westDrop = normX < MASSIF_SHAPE_TUNING.eastSpurCutoff ? 3 : 0;
    const leftTrim = isSouthBand ? 0 : normY < 0.5 ? 4 : 1;
    return {
      leftInset: Math.min(5, leftTrim + (jitter > 1 ? 1 : 0)),
      rightInset: isSouthBand ? 0 : jitter > 1 ? 1 : 0,
      topInset: Math.min(4, westDrop + (jitter > 1 ? 1 : 0))
    };
  }
  // stepped_plateau
  const stepLeft = isSouthBand ? 0 : dy < 4 ? 3 : dy < 7 ? 1 : 0;
  const stepRight = isSouthBand ? 0 : dy < 3 ? 2 : dy < 6 ? 1 : 0;
  const stepTop = dx < 5 || dx > w - 6 ? 2 : 0;
  return {
    leftInset: Math.min(4, stepLeft + (jitter > 1 ? 1 : 0)),
    rightInset: Math.min(4, stepRight + (jitter > 1 ? 1 : 0)),
    topInset: Math.min(3, stepTop + (jitter > 0 ? 1 : 0))
  };
}

function resolveTier2HorizontalSpan(
  archetype: CaveMassifArchetype,
  minX: number,
  maxX: number
): { readonly t2MinX: number; readonly t2MaxX: number } {
  if (archetype === 'west_spur' || archetype === 'diagonal_ridge') {
    return { t2MinX: minX + 2, t2MaxX: maxX - 5 };
  }
  if (archetype === 'east_spur') {
    return { t2MinX: minX + 5, t2MaxX: maxX - 2 };
  }
  if (archetype === 'crescent_amphitheater') {
    return { t2MinX: minX + 3, t2MaxX: maxX - 3 };
  }
  return { t2MinX: minX + 4, t2MaxX: maxX - 4 };
}

export interface StampAsymmetricMassifOptions {
  readonly massif: MountainMassifSpec;
  readonly massifIndex: number;
  readonly seed: number;
  readonly maxMountainTier: number;
  readonly terrainMatrix: WaterTerrainKind[][];
  readonly heightmap: number[][];
  readonly width: number;
  readonly height: number;
  readonly protectSouthBandX?: { readonly minX: number; readonly maxX: number };
  readonly westBotInset?: number;
  readonly eastBotInset?: number;
}

/**
 * Stamps an asymmetric 1-to-3 tier mountain massif with guaranteed solid south cave walls.
 */
export function stampAsymmetricCaveMassif(opts: StampAsymmetricMassifOptions): CaveMassifArchetype {
  const {
    massif,
    massifIndex,
    seed,
    maxMountainTier,
    terrainMatrix,
    heightmap,
    height: H,
    protectSouthBandX,
    westBotInset = 0,
    eastBotInset = 0
  } = opts;
  const archetype = resolveCaveMassifArchetype(seed, massifIndex, massif.massifArchetype);
  const { x: minX, y: minY, w, h } = massif.box;
  const maxX = minX + w - 1;
  const maxY = minY + h - 1;
  const mtnNoise = new SimplexNoise(
    seed + MASSIF_SHAPE_TUNING.noiseSeedBase + massifIndex * MASSIF_SHAPE_TUNING.noiseSeedStep
  );

  for (let y = minY; y <= maxY; y++) {
    const dy = y - minY;
    const isSouthBand = y >= maxY - 3;
    const rowChunk = Math.floor(dy / 4);
    const nRow = mtnNoise.noise2D(
      MASSIF_SHAPE_TUNING.rowNoiseX,
      rowChunk * MASSIF_SHAPE_TUNING.chunkNoiseStep
    );

    for (let x = minX; x <= maxX; x++) {
      const dx = x - minX;
      const colChunk = Math.floor(dx / 4);
      const nCol = mtnNoise.noise2D(
        colChunk * MASSIF_SHAPE_TUNING.chunkNoiseStep,
        MASSIF_SHAPE_TUNING.colNoiseY
      );
      const insets = computeArchetypeCellInsets(
        archetype,
        dx,
        dy,
        w,
        h,
        isSouthBand,
        (nRow + nCol) * 0.5
      );
      if (x < minX + insets.leftInset || x > maxX - insets.rightInset) continue;
      if (y < minY + insets.topInset) continue;
      if (protectSouthBandX) {
        const botInset =
          x < protectSouthBandX.minX ? westBotInset : x > protectSouthBandX.maxX ? eastBotInset : 0;
        if (y > maxY - botInset) continue;
      }
      if (terrainMatrix[y]?.[x] === undefined) continue;
      terrainMatrix[y]![x] = 'grass';
      heightmap[y]![x] = 1;
    }
  }

  // Dual-mouth tunnel divider spur (skipped for split distant tunnels where dividerMinX > dividerMaxX)
  if (massif.tunnel && massif.tunnel.dividerMinX <= massif.tunnel.dividerMaxX) {
    const t = massif.tunnel;
    const spurMaxY = Math.min(H - 6, maxY + 6);
    const extraWest = archetype === 'west_spur' ? 1 : 0;
    const extraEast = archetype === 'east_spur' ? 1 : 0;
    for (let y = maxY + 1; y <= spurMaxY; y++) {
      const taper = y >= spurMaxY - 1 ? 0 : 1;
      const sx0 = t.dividerMinX - (taper ? extraWest : 0);
      const sx1 = t.dividerMaxX + (taper ? extraEast : 0);
      for (let x = sx0; x <= sx1; x++) {
        if (terrainMatrix[y]?.[x] === undefined) continue;
        terrainMatrix[y]![x] = 'grass';
        heightmap[y]![x] = 1;
      }
    }
  }

  const hasSupport = (cx: number, cy: number, reqElev: number): boolean => {
    for (let sdy = -2; sdy <= 3; sdy++) {
      for (let sdx = -3; sdx <= 3; sdx++) {
        if ((heightmap[cy + sdy]?.[cx + sdx] ?? 0) < reqElev) return false;
      }
    }
    return true;
  };

  const canTier2 =
    maxMountainTier >= 2 &&
    (Boolean(massif.tunnel) ||
      (w >= MASSIF_SHAPE_TUNING.minTier2W && h >= MASSIF_SHAPE_TUNING.minTier2H));
  if (canTier2) {
    const { t2MinX, t2MaxX } = resolveTier2HorizontalSpan(archetype, minX, maxX);
    const t2MinY = minY + 2;
    const t2MaxY = maxY - 3;
    for (let y = t2MinY; y <= t2MaxY; y++) {
      for (let x = t2MinX; x <= t2MaxX; x++) {
        if (
          archetype === 'crescent_amphitheater' &&
          y <= minY + 4 &&
          Math.abs(x - (minX + w / 2)) <= 2
        ) {
          continue;
        }
        if (hasSupport(x, y, 1)) heightmap[y]![x] = 2;
      }
    }
  }

  const canTier3 =
    maxMountainTier >= 3 &&
    (Boolean(massif.tunnel) ||
      (w >= MASSIF_SHAPE_TUNING.minTier3W && h >= MASSIF_SHAPE_TUNING.minTier3H));
  if (canTier3) {
    const t3Pad = massif.tunnel
      ? MASSIF_SHAPE_TUNING.tier3TunnelPad
      : MASSIF_SHAPE_TUNING.tier3ScenicPad;
    const shiftX = archetype === 'west_spur' ? -2 : archetype === 'east_spur' ? 2 : 0;
    const t3MinX = Math.max(minX + 4, minX + t3Pad + shiftX);
    const t3MaxX = Math.min(maxX - 4, maxX - t3Pad + shiftX);
    for (let y = minY + 4; y <= maxY - t3Pad; y++) {
      for (let x = t3MinX; x <= t3MaxX; x++) {
        if (hasSupport(x, y, 2)) heightmap[y]![x] = 3;
      }
    }
  }

  return archetype;
}

const COURTYARD_CARDINALS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;

const MAX_FILLABLE_COURTYARD_CELLS = 220 as const;

function pointInsideAnyBox(x: number, y: number, boxes: readonly RectBox[], pad: number): boolean {
  for (const b of boxes) {
    if (x >= b.x - pad && x < b.x + b.w + pad && y >= b.y - pad && y < b.y + b.h + pad) {
      return true;
    }
  }
  return false;
}

function floodExteriorFlatTerrain(
  heightmap: readonly (readonly number[])[],
  width: number,
  height: number
): Uint8Array {
  const visited = new Uint8Array(width * height);
  const queue: number[] = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const onBorder = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      if (!onBorder || (heightmap[y]?.[x] ?? 0) !== 0) continue;
      const idx = y * width + x;
      visited[idx] = 1;
      queue.push(idx);
    }
  }

  for (let head = 0; head < queue.length; head++) {
    const idx = queue[head]!;
    const cx = idx % width;
    const cy = Math.floor(idx / width);
    for (const [dx, dy] of COURTYARD_CARDINALS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const ni = ny * width + nx;
      if (visited[ni] || (heightmap[ny]?.[nx] ?? 0) !== 0) continue;
      visited[ni] = 1;
      queue.push(ni);
    }
  }
  return visited;
}

interface CourtyardFloodResult {
  readonly comp: readonly number[];
  readonly canFillSolid: boolean;
  readonly maxCy: number;
  readonly avgXAtMaxY: number;
}

function floodEnclosedCourtyard(opts: {
  readonly startX: number;
  readonly startY: number;
  readonly visited: Uint8Array;
  readonly heightmap: readonly (readonly number[])[];
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly protectedBoxes: readonly RectBox[];
  readonly width: number;
  readonly height: number;
}): CourtyardFloodResult {
  const { startX, startY, visited, heightmap, terrainMatrix, protectedBoxes, width, height } = opts;
  const start = startY * width + startX;
  const comp: number[] = [start];
  visited[start] = 1;
  let canFillSolid = true;
  let maxCy = startY;
  let sumXAtMaxY = 0;
  let countAtMaxY = 0;

  for (let i = 0; i < comp.length; i++) {
    const ci = comp[i]!;
    const cx = ci % width;
    const cy = Math.floor(ci / width);
    if (cy > maxCy) {
      maxCy = cy;
      sumXAtMaxY = cx;
      countAtMaxY = 1;
    } else if (cy === maxCy) {
      sumXAtMaxY += cx;
      countAtMaxY++;
    }
    if (terrainMatrix[cy]?.[cx] !== 'grass' || pointInsideAnyBox(cx, cy, protectedBoxes, 1)) {
      canFillSolid = false;
    }
    for (const [dx, dy] of COURTYARD_CARDINALS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const ni = ny * width + nx;
      if (visited[ni] || (heightmap[ny]?.[nx] ?? 0) !== 0) continue;
      visited[ni] = 1;
      comp.push(ni);
    }
  }

  return {
    comp,
    canFillSolid,
    maxCy,
    avgXAtMaxY: Math.round(sumXAtMaxY / Math.max(1, countAtMaxY))
  };
}

function carveSouthCanyonBreach(
  heightmap: number[][],
  breachX: number,
  startY: number,
  height: number
): void {
  for (let by = startY; by < height - 3; by++) {
    let hitOpenExterior = true;
    for (let dx = 0; dx < MASSIF_SHAPE_TUNING.canyonBreachWidth; dx++) {
      const bx = breachX + dx;
      if ((heightmap[by]?.[bx] ?? 0) > 0) {
        heightmap[by]![bx] = 0;
        hitOpenExterior = false;
      }
    }
    if (hitOpenExterior) break;
  }
}

/**
 * Detects any interior `heightmap === 0` pockets completely enclosed by `heightmap > 0` mountain
 * rings (e.g. inaccessible square mountain courtyards) and either fills them solidly to Tier 1
 * or carves a clean 4-tile southern canyon exit to the exterior valley.
 */
export function eliminateEnclosedMountainCourtyards(
  heightmap: number[][],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  protectedBoxes: readonly RectBox[],
  width: number,
  height: number
): number {
  const visited = floodExteriorFlatTerrain(heightmap, width, height);
  let resolvedCount = 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const start = y * width + x;
      if ((heightmap[y]?.[x] ?? 0) !== 0 || visited[start]) continue;

      const flood = floodEnclosedCourtyard({
        startX: x,
        startY: y,
        visited,
        heightmap,
        terrainMatrix,
        protectedBoxes,
        width,
        height
      });

      if (flood.canFillSolid && flood.comp.length <= MAX_FILLABLE_COURTYARD_CELLS) {
        for (const ci of flood.comp) {
          heightmap[Math.floor(ci / width)]![ci % width] = 1;
        }
      } else {
        const breachX = Math.max(3, Math.min(width - 6, flood.avgXAtMaxY - 1));
        carveSouthCanyonBreach(heightmap, breachX, flood.maxCy + 1, height);
      }
      resolvedCount++;
    }
  }

  return resolvedCount;
}
