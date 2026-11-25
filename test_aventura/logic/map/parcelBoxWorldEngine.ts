/**
 * test_aventura/logic/map/parcelBoxWorldEngine.ts
 *
 * PARCEL-FIRST ("CAJAS") 128x128 PROCEDURAL WORLD ORCHESTRATOR (v2 — FULL VARIETY)
 *
 * Clean 4-step architectural pipeline built around ONE Single Master Occupancy Board:
 *   Step 1: Build seed-unique Region Blueprint (4 Macro-Archetypes × Horizontal Mirroring ×
 *           3 League Entrance Styles × 5 City Street Patterns × 7 Route Personalities) and
 *           sculpt organic landmass + bays + meandering rivers + rounded mountain massifs +
 *           1-2 Badge 5+ Surf Islands with 0 autotile defects.
 *   Step 2: Compose every even-aligned (2*k) City Parcel Box procedurally (13 canonical
 *           house prefabs, micro-modules, seamless gateways & unbroken harbor promenade).
 *   Step 3: Compose every even-aligned (2*k) Route Parcel Box with organic winding roads
 *           and 7 distinct route personalities (classic meadow, cascading ledges, forest
 *           fork, river crossing, flower gardens, mountain pass, coastal breeze).
 *   Step 4: Fill ALL remaining non-playable dry grass outside boxes with ecological
 *           interlocking FireRed forest biomes (emerald oak woods, golden autumn groves,
 *           alpine pine belts, and flush 2x3 perimeter walls). ZERO round-bush spam.
 */

import type { DisplayText } from '@francogp/auditor';

import type { POINode, RouteEdge } from '../../types/map/poiTypes.ts';
import {
  buildBuildingProtectionMask,
  isBlockedPathElevationCell
} from './autotileDefectScanner.ts';
import { isValidFishingBalcony } from './canonicalBridgeEngine.ts';
import {
  buildZeroCopyPreviewBuffer,
  type RegionalGenerationPipelineResult
} from './canvasTileRenderer.ts';
import { carveOrganicLake, carveRiverSystem } from './continent/riverHydrographyEngine.ts';
import type { ContinentMapResult, MountainStairLocation } from './continentGenerator.ts';
import {
  distributeGeographicVariableBeach,
  reclaimInteriorSandToGrass
} from './continentSculptingEngine.ts';
import { compileGeologicalAutotiling } from './geologicalAutotilingEngine.ts';
import { clusterMountainMassifs } from './geologicalClusterEngine.ts';
import type { MacroBiome, MacroBiomeResult } from './macroBiomeSynthesizer.ts';
import {
  applyDeepWaterCellsToContinent,
  sealCoastalSeaWithMaritimeRocks
} from './maritimeBarrierEngine.ts';
import type { MicroVignette, VignetteProp } from './microVignetteEngine.ts';
import { resolveMountainMapGrid } from './mountainAutotileEngine.ts';
import { SimplexNoise } from './noise/simplexNoise.ts';
import { findStairCandidates } from './organicMountainGenerator.ts';
import { composeParcelCity, type RegionalUniqueLandmarkFlags } from './parcelCityComposer.ts';
import { carveVariedUrbanCityPonds, type UrbanPondPlan } from './parcelCityGreenSpaces.ts';
import {
  assignRegionalCityTypologies,
  type CityDesignAssignment,
  type UrbanTypologyId
} from './parcelCityPalettes.ts';
import {
  REGION_CLIMATE_ARCHETYPES,
  resolveRegionalClimateProfile,
  type ParcelSliderOverrides,
  type RegionClimateArchetype,
  type RegionalClimateProfile
} from './parcelClimateProfiles.ts';
import { buildFreeParcelRegion } from './parcelFreeLayout256.ts';
import {
  FREE_LAYOUT_SCALE_CONFIGS,
  isFreeLayoutWorldSize,
  type ParcelBoxWorldSize
} from './parcelFreeLayoutScale.ts';
import { composeParcelWorldNpcs } from './parcelNpcComposer.ts';
import { type OccupancyOwner, type RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import {
  buildParcelRegionBlueprint,
  createParcelRng,
  PARCEL_LEAGUE_STYLES,
  REGION_MACRO_ARCHETYPES,
  type CityParcelBlueprint,
  type ParcelLeagueStyle,
  type ParcelRegionBlueprint,
  type RegionMacroArchetype
} from './parcelRegionLayouts.ts';
import { forEachOrthogonalWaypointStep } from './parcelRngUtils.ts';
import { composeParcelRoute, stampParcelRoutePath } from './parcelRouteComposer.ts';
import type { ProgressionObstacle, ProgressionObstacleFlank } from './progressionObstacleEngine.ts';
import type { LedgeRun } from './routeLedgeEngine.ts';
import type { MaritimeRockObstacle, ResolvedRouteNetworkResult } from './routeNetworkEngine.ts';
import { sanitizeWaterTerrainMatrix, type WaterTerrainKind } from './waterAutotileEngine.ts';
import type {
  TallGrassPatch,
  TreePlacement,
  WildernessLayerResult,
  WildernessPropPlacement
} from './wildernessVegetationEngine.ts';

export { PARCEL_LEAGUE_STYLES, REGION_CLIMATE_ARCHETYPES, REGION_MACRO_ARCHETYPES };
export type { ParcelLeagueStyle, RegionClimateArchetype, RegionMacroArchetype };

const PARCEL_BOX_DEFAULT_SIZE: ParcelBoxWorldSize = 128;

export interface ParcelBoxWorldOptions extends ParcelSliderOverrides {
  readonly seed?: number;
  readonly size?: ParcelBoxWorldSize;
  readonly leagueStyle?: ParcelLeagueStyle;
  readonly archetype?: RegionMacroArchetype;
}

const PARCEL_ENGINE_TUNING = {
  surfExitZoneSize: 6,
  sanitizerMaxPasses: 40,
  smallIslandRadialThreshold: 0.98,
  portShieldW: 18,
  portShieldH: 11,
  portSeaMinYOffset: 6,
  portSeaMaxYOffset: 18,
  portSeaWestPad: 6,
  portSeaEastPad: 12,
  surfMoatPad: 8,
  surfHullThreshold: 1.12,
  minLandSpeckCells: 48,
  riverHeadLakeRadius: 3.8,
  riverTailLakeRadius: 4.1,
  riverRoughnessA: 0.28,
  riverRoughnessB: 0.3,
  riverRoughnessC: 0.32,
  riverChannelWidth: 2.6,
  riverScratchBand: 12,
  seedOffsetRiverN: 401,
  seedStepRiverN: 31,
  seedOffsetRiverUp: 409,
  seedStepRiverUp: 37,
  seedOffsetRiverLo: 419,
  seedStepRiverLo: 41,
  seedOffsetRiverS: 431,
  seedStepRiverS: 43,
  seedOffsetRiverW: 443,
  seedOffsetRiverWL: 449,
  seedOffsetRiverEL: 457,
  seedOffsetRiverE: 461,
  forestLakeOffsetA: 1.2,
  forestLakeSeedA: 503,
  forestLakeStepA: 137,
  forestLakeDualMinW: 14,
  forestLakeOffsetB: 2.2,
  forestLakeRadiusScaleB: 0.82,
  forestLakeSeedB: 571,
  forestLakeStepB: 173,
  forestLakeEdgeMargin: 8,
  flankLakeMargin: 18,
  flankLakeMinScore: -0.25,
  flankLakeScanYMin: -4,
  flankLakeScanXMin: -5,
  flankLakeSeed: 677,
  flankLakeSeedStep: 97,
  flankLakePaintY: 7,
  flankLakePaintX: 8,
  flankLakeMinCells: 16,
  pondStartCoord: 16,
  pondEndMargin: 22,
  pondStepY: 12,
  pondStepX: 14,
  pondW: 6,
  tunnelTier3PadX: 6,
  tier2MinW: 20,
  tier2MinH: 14,
  tier3MinW: 26,
  tier3MinH: 17,
  tier3Pad: 6,
  mountainMinCoverage: 0.03,
  mtnScanPadX: 12,
  mtnScanPadYBottom: 14,
  mtnFillPadX: 13,
  mtnFillPadYBottom: 15,
  mtnTier2PadX: 15,
  mtnTier2PadYBottom: 17,
  mtnTier2BiasDelta: 0.04,
  mtnTier3PadX: 17,
  mtnTier3PadYBottom: 19,
  mtnTier3BiasDelta: 0.14,
  forestEdgeNoiseFreq: 0.17,
  forestEdgeNoiseMin: -0.15,
  taigaNoiseFreq: 0.06,
  taigaNoiseMin: -0.45,
  mtnForestNoiseFreq: 0.08,
  mtnForestNoiseMin: -0.25,
  hmMinLongSpan: 8,
  hmMinShortSpan: 6,
  vignetteMinSegW: 12,
  vignetteScanRightPad: 6,
  oceanSeedSearchMaxR: 12,
  portDockW: 7,
  portDockH: 6,
  xlargeMapSize: 400,
  largeMapSize: 256,
  largeVignetteMax: 6,
  xlargeVignetteMax: 10,
  smallRouteDist: 16,
  gateFlankScanNeg: 18,
  gateFlankScanPosH: 16,
  gateFlankScanPosV: 17,
  maxVariableBeachReclaim: 9
} as const;

const PINE_FILE = 'poke_tree_pine_small.png';
const OAK_GREEN_FILE = 'poke_tree_oak_clean.png';
const OAK_AUTUMN_FILE = 'poke_tree_oak_yellow.png';

const PINE_W = 2 as const;
const PINE_H = 3 as const;
const OAK_W = 3 as const;
const OAK_H = 4 as const;

function paintBoxLandShield(
  terrain: WaterTerrainKind[][],
  box: RectBox,
  padX: number,
  padY: number,
  W: number,
  H: number
): void {
  const minY = Math.max(4, box.y - padY);
  const maxY = Math.min(H - 5, box.y + box.h + padY - 1);
  const minX = Math.max(4, box.x - padX);
  const maxX = Math.min(W - 5, box.x + box.w + padX - 1);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      terrain[y]![x] = 'grass';
    }
  }
}

interface SculptedCaveSite {
  readonly id?: DisplayText;
  readonly x: number;
  readonly y: number;
  readonly name: DisplayText;
  readonly transitPairId?: DisplayText;
  readonly isTransitCaveEntry?: boolean;
  readonly isTransitCaveExit?: boolean;
  readonly transitTargetId?: DisplayText;
}

function clearCoastalBridgeAbutmentSand(
  terrain: WaterTerrainKind[][],
  routes: readonly ParcelRegionBlueprint['routes'][number][],
  W: number,
  H: number
): void {
  const clearGrassIfSand = (x: number, y: number): void => {
    if (x >= 1 && x < W - 1 && y >= 1 && y < H - 1 && terrain[y]?.[x] === 'sand') {
      terrain[y][x] = 'grass';
    }
  };
  for (const r of routes) {
    const cb = r.coastalBridge;
    if (!cb) continue;
    // Clear sand strictly along the 2-tile-wide road trail approaching both ends of the Silence Bridge
    forEachOrthogonalWaypointStep(r.pathWaypoints, (cx, cy) => {
      clearGrassIfSand(cx, cy);
      clearGrassIfSand(cx + 1, cy);
      clearGrassIfSand(cx, cy + 1);
      clearGrassIfSand(cx + 1, cy + 1);
    });
  }
}

function isCellProtectedFromBayCarve(
  x: number,
  y: number,
  protectedBoxes: readonly RectBox[],
  pad: number
): boolean {
  for (const box of protectedBoxes) {
    if (
      x >= box.x - pad &&
      x < box.x + box.w + pad &&
      y >= box.y - pad &&
      y < box.y + box.h + pad
    ) {
      return true;
    }
  }
  return false;
}

function carveHorizontalBayInlet(
  terrainMatrix: WaterTerrainKind[][],
  flank: 'west' | 'east',
  core: {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
  },
  protectedBoxes: readonly RectBox[],
  noise: SimplexNoise,
  W: number,
  H: number
): void {
  const startX = flank === 'west' ? 0 : core.maxX + 1;
  const endX = flank === 'west' ? core.minX - 1 : W - 1;
  for (let x = startX; x <= endX; x++) {
    const dist = flank === 'west' ? core.minX - x : x - core.maxX;
    const flare = Math.min(10, Math.floor(dist * 0.32));
    const topJitter = Math.round(
      noise.noise2D(x * 0.085, core.minY * 0.085) * 3.4 +
        noise.noise2D(x * 0.19, core.minY * 0.19) * 1.4
    );
    const botJitter = Math.round(
      noise.noise2D(x * 0.085 + 17.3, core.maxY * 0.085) * 3.4 +
        noise.noise2D(x * 0.19 + 17.3, core.maxY * 0.19) * 1.4
    );
    const rowMinY = Math.max(4, core.minY - flare + topJitter);
    const rowMaxY = Math.min(H - 5, core.maxY + flare + botJitter);
    for (let y = rowMinY; y <= rowMaxY; y++) {
      const isGuaranteedChannel = y >= core.minY + 1 && y <= core.maxY - 1;
      if (!isGuaranteedChannel && isCellProtectedFromBayCarve(x, y, protectedBoxes, 4)) {
        continue;
      }
      terrainMatrix[y]![x] = 'water';
    }
  }
}

function carveVerticalBayInlet(
  terrainMatrix: WaterTerrainKind[][],
  flank: 'north' | 'south',
  core: {
    readonly minX: number;
    readonly maxX: number;
    readonly minY: number;
    readonly maxY: number;
  },
  protectedBoxes: readonly RectBox[],
  noise: SimplexNoise,
  W: number,
  H: number
): void {
  const startY = flank === 'north' ? 0 : core.maxY + 1;
  const endY = flank === 'north' ? core.minY - 1 : H - 1;
  for (let y = startY; y <= endY; y++) {
    const dist = flank === 'north' ? core.minY - y : y - core.maxY;
    const flare = Math.min(10, Math.floor(dist * 0.32));
    const leftJitter = Math.round(
      noise.noise2D(core.minX * 0.085, y * 0.085) * 3.4 +
        noise.noise2D(core.minX * 0.19, y * 0.19) * 1.4
    );
    const rightJitter = Math.round(
      noise.noise2D(core.maxX * 0.085 + 23.1, y * 0.085) * 3.4 +
        noise.noise2D(core.maxX * 0.19 + 23.1, y * 0.19) * 1.4
    );
    const colMinX = Math.max(4, core.minX - flare + leftJitter);
    const colMaxX = Math.min(W - 5, core.maxX + flare + rightJitter);
    for (let x = colMinX; x <= colMaxX; x++) {
      const isGuaranteedChannel = x >= core.minX + 1 && x <= core.maxX - 1;
      if (!isGuaranteedChannel && isCellProtectedFromBayCarve(x, y, protectedBoxes, 4)) {
        continue;
      }
      terrainMatrix[y]![x] = 'water';
    }
  }
}

function carveCoastalBridgeBays(
  terrainMatrix: WaterTerrainKind[][],
  bp: ParcelRegionBlueprint,
  noise: SimplexNoise
): void {
  const { width: W, height: H, routes, cities, massifs, portEsplanadeBox } = bp;
  const baseProtectedBoxes: readonly RectBox[] = [
    ...cities.map((c) => c.box),
    ...massifs.map((m) => m.box),
    portEsplanadeBox
  ];

  for (const r of routes) {
    const cb = r.coastalBridge;
    if (!cb) continue;
    const wb = cb.waterBox;
    const otherRouteBoxes = routes.filter((o) => o.id !== r.id).flatMap((o) => o.segments);
    const protectedBoxes: readonly RectBox[] = [...baseProtectedBoxes, ...otherRouteBoxes];

    const core = {
      minX: Math.max(4, wb.x),
      maxX: Math.min(W - 5, wb.x + wb.w - 1),
      minY: Math.max(4, wb.y),
      maxY: Math.min(H - 5, wb.y + wb.h - 1)
    };
    for (let y = core.minY; y <= core.maxY; y++) {
      for (let x = core.minX; x <= core.maxX; x++) {
        terrainMatrix[y]![x] = 'water';
      }
    }

    if (cb.oceanFlank === 'west' || cb.oceanFlank === 'east') {
      carveHorizontalBayInlet(terrainMatrix, cb.oceanFlank, core, protectedBoxes, noise, W, H);
    } else {
      carveVerticalBayInlet(terrainMatrix, cb.oceanFlank, core, protectedBoxes, noise, W, H);
    }
  }
}

function openSurfIslandBeachExits(
  board: WorldOccupancyBoard,
  cities: readonly CityParcelBlueprint[],
  continent: ContinentMapResult,
  pathGrid: boolean[][]
): void {
  const W = board.width;
  const H = board.height;
  const isOpenFlatGrass = (x: number, y: number): boolean =>
    x >= 2 &&
    x < W - 2 &&
    y >= 2 &&
    y < H - 2 &&
    continent.terrainMatrix[y]?.[x] === 'grass' &&
    (continent.heightmap[y]?.[x] ?? 0) === 0 &&
    board.getOwner(x, y) === 'grass_open';

  for (const city of cities) {
    if (!city.isSurfOnly) continue;
    const b = city.box;

    const exitSz = PARCEL_ENGINE_TUNING.surfExitZoneSize;
    if (city.gateways.west !== undefined) {
      const gy = b.y + city.gateways.west;
      board.markZone({ x: Math.max(2, b.x - exitSz), y: gy - 2, w: exitSz, h: exitSz }, 'port_box');
      for (let step = 1; step <= 5; step++) {
        const px = b.x - step;
        if (!isOpenFlatGrass(px, gy) || !isOpenFlatGrass(px, gy + 1)) break;
        pathGrid[gy]![px] = true;
        pathGrid[gy + 1]![px] = true;
        board.setOwner(px, gy, 'road');
        board.setOwner(px, gy + 1, 'road');
      }
    }

    if (city.gateways.east !== undefined) {
      const gy = b.y + city.gateways.east;
      board.markZone({ x: b.x + b.w, y: gy - 2, w: exitSz, h: exitSz }, 'port_box');
      for (let step = 0; step < 5; step++) {
        const px = b.x + b.w + step;
        if (!isOpenFlatGrass(px, gy) || !isOpenFlatGrass(px, gy + 1)) break;
        pathGrid[gy]![px] = true;
        pathGrid[gy + 1]![px] = true;
        board.setOwner(px, gy, 'road');
        board.setOwner(px, gy + 1, 'road');
      }
    }

    if (city.gateways.south !== undefined) {
      const gx = b.x + city.gateways.south;
      board.markZone({ x: gx - 2, y: b.y + b.h, w: exitSz, h: exitSz }, 'port_box');
      for (let step = 0; step < 5; step++) {
        const py = b.y + b.h + step;
        if (!isOpenFlatGrass(gx, py) || !isOpenFlatGrass(gx + 1, py)) break;
        pathGrid[py]![gx] = true;
        pathGrid[py]![gx + 1] = true;
        board.setOwner(gx, py, 'road');
        board.setOwner(gx + 1, py, 'road');
      }
    }

    if (city.gateways.north !== undefined) {
      const gx = b.x + city.gateways.north;
      board.markZone({ x: gx - 2, y: Math.max(2, b.y - exitSz), w: exitSz, h: exitSz }, 'port_box');
      for (let step = 1; step <= 5; step++) {
        const py = b.y - step;
        if (!isOpenFlatGrass(gx, py) || !isOpenFlatGrass(gx + 1, py)) break;
        pathGrid[py]![gx] = true;
        pathGrid[py]![gx + 1] = true;
        board.setOwner(gx, py, 'road');
        board.setOwner(gx + 1, py, 'road');
      }
    }
  }
}

function sanitizeCoastalSandAndGrass(
  matrix: WaterTerrainKind[][],
  _protectedBoxes: readonly RectBox[],
  W: number,
  H: number,
  hardLandBoxes: readonly RectBox[] = _protectedBoxes,
  sandBlockedBoxes: readonly RectBox[] = hardLandBoxes
): void {
  const isWater = (t: WaterTerrainKind | undefined): boolean => t === 'water' || t === 'water_deep';
  const isInBoxes = (boxes: readonly RectBox[], x: number, y: number): boolean => {
    for (const b of boxes) {
      if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return true;
    }
    return false;
  };
  const isHardLand = (x: number, y: number): boolean => isInBoxes(hardLandBoxes, x, y);
  const isSandBlocked = (x: number, y: number): boolean => isInBoxes(sandBlockedBoxes, x, y);

  const trySealCoastalTripleJunction = (x: number, y: number): boolean => {
    let sealed = false;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (matrix[ny]?.[nx] !== 'grass') continue;
      const nWaterN = isWater(matrix[ny - 1]?.[nx]);
      const nWaterS = isWater(matrix[ny + 1]?.[nx]);
      const nWaterW = isWater(matrix[ny]?.[nx - 1]);
      const nWaterE = isWater(matrix[ny]?.[nx + 1]);
      if (!nWaterN && !nWaterS && !nWaterW && !nWaterE) continue;
      const inDx = nWaterW ? 1 : nWaterE ? -1 : 0;
      const inDy = nWaterN ? 1 : nWaterS ? -1 : 0;
      if (isSandBlocked(nx, ny)) {
        // Road/city cell must stay grass: push ocean 2 tiles seaward into solid sand beach instead!
        const s1x = nx - inDx;
        const s1y = ny - inDy;
        const s2x = nx - inDx * 2;
        const s2y = ny - inDy * 2;
        const c1x = x - inDx;
        const c1y = y - inDy;
        const c2x = x - inDx * 2;
        const c2y = y - inDy * 2;
        if (
          s2x >= 4 &&
          s2x < W - 4 &&
          s2y >= 4 &&
          s2y < H - 4 &&
          c2x >= 4 &&
          c2x < W - 4 &&
          c2y >= 4 &&
          c2y < H - 4 &&
          isWater(matrix[s1y]?.[s1x]) &&
          isWater(matrix[s2y]?.[s2x]) &&
          !isSandBlocked(s1x, s1y) &&
          !isSandBlocked(s2x, s2y)
        ) {
          matrix[s1y]![s1x] = 'sand';
          matrix[s2y]![s2x] = 'sand';
          if (isWater(matrix[c1y]?.[c1x])) matrix[c1y]![c1x] = 'sand';
          if (isWater(matrix[c2y]?.[c2x])) matrix[c2y]![c2x] = 'sand';
          sealed = true;
        }
        continue;
      }
      const inX = nx + inDx;
      const inY = ny + inDy;
      const cornerX = x + inDx;
      const cornerY = y + inDy;
      const inlandCell = matrix[inY]?.[inX];
      const cornerCell = matrix[cornerY]?.[cornerX];
      const canUseInland =
        inlandCell === 'sand' || (inlandCell === 'grass' && !isSandBlocked(inX, inY));
      const canUseCorner =
        cornerCell === 'sand' || (cornerCell === 'grass' && !isSandBlocked(cornerX, cornerY));
      if (canUseInland && canUseCorner) {
        matrix[ny][nx] = 'sand';
        if (inlandCell === 'grass') matrix[inY]![inX] = 'sand';
        if (cornerCell === 'grass') matrix[cornerY]![cornerX] = 'sand';
        sealed = true;
        continue;
      }
      const outX = nx - inDx;
      const outY = ny - inDy;
      const outCornerX = x - inDx;
      const outCornerY = y - inDy;
      if (
        outX >= 4 &&
        outX < W - 4 &&
        outY >= 4 &&
        outY < H - 4 &&
        matrix[outY]?.[outX] === 'water' &&
        matrix[outCornerY]?.[outCornerX] === 'water' &&
        !isSandBlocked(outX, outY) &&
        !isSandBlocked(outCornerX, outCornerY)
      ) {
        matrix[ny][nx] = 'sand';
        matrix[outY][outX] = 'sand';
        matrix[outCornerY][outCornerX] = 'sand';
        sealed = true;
      }
    }
    return sealed;
  };

  for (let pass = 0; pass < PARCEL_ENGINE_TUNING.sanitizerMaxPasses; pass++) {
    let changed = false;

    // 1. Clean 1-tile sand slivers & water/grass sand pinches: seaward tips become 'water' (never orphan grass!)
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (matrix[y]![x] !== 'sand') continue;
        const n = matrix[y - 1]![x]!;
        const s = matrix[y + 1]![x]!;
        const wCell = matrix[y]![x - 1]!;
        const eCell = matrix[y]![x + 1]!;
        const isSliver = (n !== 'sand' && s !== 'sand') || (wCell !== 'sand' && eCell !== 'sand');
        const isWaterN = isWater(n);
        const isWaterS = isWater(s);
        const isWaterW = isWater(wCell);
        const isWaterE = isWater(eCell);
        const waterCount =
          (isWaterN ? 1 : 0) + (isWaterS ? 1 : 0) + (isWaterW ? 1 : 0) + (isWaterE ? 1 : 0);
        const isPinched =
          (isWaterN && s === 'grass') ||
          (isWaterS && n === 'grass') ||
          (isWaterW && eCell === 'grass') ||
          (isWaterE && wCell === 'grass');
        if (isSliver || isPinched) {
          matrix[y]![x] = waterCount >= 2 ? 'water' : 'grass';
          changed = true;
        }
      }
    }

    // 2. Break 2x2 diagonal sand checkerboard pinches (seaward tips become water, inland tips become grass)
    for (let y = 1; y < H - 2; y++) {
      for (let x = 1; x < W - 2; x++) {
        const tl = matrix[y]![x] === 'sand';
        const tr = matrix[y]![x + 1] === 'sand';
        const bl = matrix[y + 1]![x] === 'sand';
        const br = matrix[y + 1]![x + 1] === 'sand';
        if (tl && br && !tr && !bl) {
          const wCnt =
            (isWater(matrix[y - 1]![x]) ? 1 : 0) +
            (isWater(matrix[y + 1]![x]) ? 1 : 0) +
            (isWater(matrix[y]![x - 1]) ? 1 : 0) +
            (isWater(matrix[y]![x + 1]) ? 1 : 0);
          matrix[y]![x] = wCnt >= 2 ? 'water' : 'grass';
          changed = true;
        } else if (tr && bl && !tl && !br) {
          const wCnt =
            (isWater(matrix[y - 1]![x + 1]) ? 1 : 0) +
            (isWater(matrix[y + 1]![x + 1]) ? 1 : 0) +
            (isWater(matrix[y]![x]) ? 1 : 0) +
            (isWater(matrix[y]![x + 2]) ? 1 : 0);
          matrix[y]![x + 1] = wCnt >= 2 ? 'water' : 'grass';
          changed = true;
        }
      }
    }

    // 3. Remove orphan 1-tile grass capes/peninsulas jutting into ocean/river water (never inside cities/massifs/port)
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (matrix[y]![x] !== 'grass' || isHardLand(x, y)) continue;
        const n = matrix[y - 1]![x]!;
        const s = matrix[y + 1]![x]!;
        const wCell = matrix[y]![x - 1]!;
        const eCell = matrix[y]![x + 1]!;
        const wN = isWater(n);
        const wS = isWater(s);
        const wW = isWater(wCell);
        const wE = isWater(eCell);
        const waterCount = (wN ? 1 : 0) + (wS ? 1 : 0) + (wW ? 1 : 0) + (wE ? 1 : 0);
        const grassCount =
          (n === 'grass' ? 1 : 0) +
          (s === 'grass' ? 1 : 0) +
          (wCell === 'grass' ? 1 : 0) +
          (eCell === 'grass' ? 1 : 0);
        if (waterCount >= 3 || (wN && wS) || (wW && wE) || (waterCount >= 2 && grassCount === 0)) {
          matrix[y]![x] = 'water';
          changed = true;
        }
      }
    }

    // 4. Smooth abrupt grass|sand coastal triple-junctions by promoting unprotected coastal grass to sand (2-deep)
    for (let y = 2; y < H - 2; y++) {
      for (let x = 2; x < W - 2; x++) {
        if (matrix[y]![x] !== 'sand') continue;
        const touchesWater =
          isWater(matrix[y - 1]![x]) ||
          isWater(matrix[y + 1]![x]) ||
          isWater(matrix[y]![x - 1]) ||
          isWater(matrix[y]![x + 1]);
        if (!touchesWater) continue;
        if (trySealCoastalTripleJunction(x, y)) {
          changed = true;
        }
      }
    }

    if (!changed) break;
  }
}

function sculptOrganicRegionTerrain(
  bp: ParcelRegionBlueprint,
  profile: RegionalClimateProfile,
  cityAssignments: ReadonlyMap<DisplayText, CityDesignAssignment>
): {
  readonly terrainMatrix: WaterTerrainKind[][];
  readonly heightmap: number[][];
  readonly placedStairs: MountainStairLocation[];
  readonly caveSites: readonly SculptedCaveSite[];
  readonly urbanPondsByCity: ReadonlyMap<DisplayText, UrbanPondPlan>;
} {
  const { width: W, height: H, seed, cities, routes, portDockOrigin, massifs, bayCutouts } = bp;
  const oceanPct = profile.coastalWaterLevel;
  const targetLakeCount = profile.targetLakeCount;

  // Seed-rotated geographic compass & continuous macro-fields driven by RegionalClimateProfile!
  const cosA = Math.cos(profile.continentAngle);
  const sinA = Math.sin(profile.continentAngle);
  const noise = new SimplexNoise(seed + 101);
  const mountainFieldNoise = new SimplexNoise(seed + 257);
  const hydroFieldNoise = new SimplexNoise(seed + 419);

  const sampleCoastalBias = (x: number, y: number): number => {
    const nx = (x - W * 0.5) / (W * 0.5);
    const ny = (y - H * 0.5) / (H * 0.5);
    const directional = nx * cosA + ny * sinA;
    const fbm =
      noise.noise2D(x * 0.018, y * 0.018) * 0.65 + noise.noise2D(x * 0.045, y * 0.045) * 0.35;
    return directional * 0.45 + fbm * 0.55 + (oceanPct - 0.35) * 1.45;
  };

  const sampleMountainBias = (x: number, y: number): number => {
    const nx = (x - W * 0.5) / (W * 0.5);
    const ny = (y - H * 0.5) / (H * 0.5);
    const mf = profile.mountainFrequency;
    const directional = -(nx * cosA + ny * sinA);
    const ridge = 1 - Math.abs(mountainFieldNoise.noise2D(x * mf, y * mf));
    const secondary = mountainFieldNoise.noise2D(x * mf * 2.2, y * mf * 2.2) * 0.28;
    return directional * 0.25 + ridge * 0.62 + secondary;
  };

  const sampleHydroBias = (x: number, y: number): number => {
    const fbm =
      hydroFieldNoise.noise2D(x * 0.022, y * 0.022) * 0.7 +
      hydroFieldNoise.noise2D(x * 0.055, y * 0.055) * 0.3;
    return fbm + (oceanPct - 0.35) * 0.7;
  };

  const terrainMatrix: WaterTerrainKind[][] = Array.from({ length: H }, () =>
    Array.from({ length: W }, (): WaterTerrainKind => 'water')
  );
  const heightmap: number[][] = Array.from({ length: H }, () => Array(W).fill(0));
  const placedStairs: MountainStairLocation[] = [];
  const caveSites: SculptedCaveSite[] = [];

  const mainlandCities = cities.filter((c) => !c.isSurfOnly);
  const surfCities = cities.filter((c) => c.isSurfOnly);
  const mainlandBoxes: RectBox[] = [
    ...mainlandCities.map((c) => c.box),
    ...routes.flatMap((r) => r.segments),
    ...massifs.map((m) => m.box),
    ...(bp.forestLakes ?? [])
  ];

  // 1. Sculpt organic mainland silhouette:
  //    - On 256x256: dynamic coastMargin modulated by seed-rotated coastalBias & oceanWaterPercentage!
  //      Where coastalBias is high, ocean & beach kiss the outer rim of coastal routes/cities (5.5..8.5 tiles);
  //      where coastalBias is low, deep forest & mountain ranges expand (16..22 tiles)!
  //    - On 128x128: compact island ellipse modulated by FBM coastline noise.
  const isLarge256 = W >= 256;
  const borderPad = isLarge256 ? 12 : 9;

  const minDistToBoxes = (anchors: readonly RectBox[], x: number, y: number): number => {
    let best = Infinity;
    for (const b of anchors) {
      const dx = Math.max(0, b.x - x, x - (b.x + b.w - 1));
      const dy = Math.max(0, b.y - y, y - (b.y + b.h - 1));
      const d = Math.hypot(dx, dy);
      if (d < best) best = d;
    }
    return best;
  };

  if (isLarge256) {
    const continentAnchors: readonly RectBox[] = [...mainlandBoxes, bp.portEsplanadeBox];
    for (let y = borderPad; y < H - borderPad; y++) {
      for (let x = borderPad; x < W - borderPad; x++) {
        const minBoxDist = minDistToBoxes(continentAnchors, x, y);
        const cBias = sampleCoastalBias(x, y);
        // High coastalBias -> tight 5.5..9 tile coastal rim (seaside routes & bays!)
        // Low coastalBias -> generous 16..22 tile inland wilderness (deep forest & mountain ridges!)
        const baseMargin = Math.max(5.5, Math.min(22.5, 14.5 - cBias * 10.5));
        const coastMargin =
          baseMargin +
          noise.noise2D(x * 0.036, y * 0.036) * 3.8 +
          noise.noise2D(x * 0.082, y * 0.082) * 1.6;
        if (minBoxDist <= coastMargin) {
          terrainMatrix[y]![x] = 'grass';
        }
      }
    }
  } else {
    const cxMain = W * 0.48;
    const cyMain = bp.archetype === 'peninsula_archipelago' ? H * 0.36 : H * 0.45;
    const rxMain = W * 0.4;
    const ryMain = bp.archetype === 'peninsula_archipelago' ? H * 0.3 : H * 0.39;
    for (let y = borderPad; y < H - borderPad; y++) {
      for (let x = borderPad; x < W - borderPad; x++) {
        const dx = (x - cxMain) / rxMain;
        const dy = (y - cyMain) / ryMain;
        const radial = Math.hypot(dx, dy);
        const warp =
          noise.noise2D(x * 0.045, y * 0.045) * 0.22 + noise.noise2D(x * 0.1, y * 0.1) * 0.08;
        if (radial + warp < PARCEL_ENGINE_TUNING.smallIslandRadialThreshold) {
          terrainMatrix[y]![x] = 'grass';
        }
      }
    }
  }

  // 2. Apply archetype-specific oceanic bay cutouts (crescent bay, southern archipelago sea, coastal harbors)
  for (const bay of bayCutouts) {
    for (let y = Math.max(0, bay.minY); y <= Math.min(H - 1, bay.maxY); y++) {
      for (let x = Math.max(0, bay.minX); x <= Math.min(W - 1, bay.maxX); x++) {
        const edgeJitter = noise.noise2D(x * 0.09, y * 0.09) * 2.2;
        if (
          y >= bay.minY + edgeJitter &&
          x >= bay.minX + edgeJitter &&
          x <= bay.maxX + edgeJitter
        ) {
          terrainMatrix[y]![x] = 'water';
        }
      }
    }
  }

  // 3. Guarantee dry grass envelope under every mainland City Box, Route Box, Massif & Port Esplanade
  //    Keep a 4-tile coastal shield so 3-tile golden beaches wrap cleanly without parcels biting the shoreline!
  const boxShieldPad = 4;
  for (const box of [...mainlandCities.map((c) => c.box), ...routes.flatMap((r) => r.segments)]) {
    paintBoxLandShield(terrainMatrix, box, boxShieldPad, boxShieldPad, W, H);
  }
  for (const box of [...massifs.map((m) => m.box), ...(bp.forestLakes ?? [])]) {
    paintBoxLandShield(terrainMatrix, box, isLarge256 ? 5 : 4, isLarge256 ? 5 : 4, W, H);
  }
  paintBoxLandShield(
    terrainMatrix,
    {
      x: portDockOrigin.x - 5,
      y: portDockOrigin.y - 5,
      w: PARCEL_ENGINE_TUNING.portShieldW,
      h: PARCEL_ENGINE_TUNING.portShieldH
    },
    0,
    0,
    W,
    H
  );

  // Force clean open ocean directly south of the port dock (y >= portDockOrigin.y + 6)
  for (
    let y = portDockOrigin.y + PARCEL_ENGINE_TUNING.portSeaMinYOffset;
    y <= Math.min(H - 1, portDockOrigin.y + PARCEL_ENGINE_TUNING.portSeaMaxYOffset);
    y++
  ) {
    for (
      let x = Math.max(0, portDockOrigin.x - PARCEL_ENGINE_TUNING.portSeaWestPad);
      x <= Math.min(W - 1, portDockOrigin.x + PARCEL_ENGINE_TUNING.portSeaEastPad);
      x++
    ) {
      terrainMatrix[y]![x] = 'water';
    }
  }

  // 3b. Carve organic coastal ocean bay inlets around Long Coastal Silence Bridges!
  carveCoastalBridgeBays(terrainMatrix, bp, noise);

  // 4. Sculpt every Badge 5+ Surf Island strictly isolated by open ocean water
  const moatPad = PARCEL_ENGINE_TUNING.surfMoatPad;
  for (const surf of surfCities) {
    const sBox = surf.box;
    const scx = sBox.x + sBox.w / 2;
    const scy = sBox.y + sBox.h / 2;

    // Clear 8-tile ocean moat around the island so mainland never accidentally bridges to it
    for (
      let y = Math.max(0, sBox.y - moatPad);
      y <= Math.min(H - 1, sBox.y + sBox.h + moatPad);
      y++
    ) {
      for (
        let x = Math.max(0, sBox.x - moatPad);
        x <= Math.min(W - 1, sBox.x + sBox.w + moatPad);
        x++
      ) {
        terrainMatrix[y]![x] = 'water';
      }
    }
    // Raise generous organic island hull with 4-tile beach cushion on all 4 sides
    for (let y = sBox.y - 5; y <= sBox.y + sBox.h + 5; y++) {
      for (let x = sBox.x - 5; x <= sBox.x + sBox.w + 5; x++) {
        if (y < 5 || y >= H - 5 || x < 5 || x >= W - 5) continue;
        const ndx = (x - scx) / (sBox.w * 0.72);
        const ndy = (y - scy) / (sBox.h * 0.76);
        const wNoise = noise.noise2D(x * 0.14, y * 0.14) * 0.14;
        if (Math.hypot(ndx, ndy) + wNoise < PARCEL_ENGINE_TUNING.surfHullThreshold) {
          terrainMatrix[y]![x] = 'grass';
        }
      }
    }
    paintBoxLandShield(terrainMatrix, sBox, 3, 3, W, H);
  }

  // 4b. Prune tiny accidental ocean sand specks (< 48 tiles) left by bay cutout noise jitter
  const visitedLand = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
  const collectGrassComp = (startX: number, startY: number): [number, number][] => {
    const comp: [number, number][] = [[startX, startY]];
    visitedLand[startY]![startX] = true;
    for (let head = 0; head < comp.length; head++) {
      const [cx, cy] = comp[head]!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
        if (visitedLand[ny]![nx] || terrainMatrix[ny]![nx] !== 'grass') continue;
        visitedLand[ny]![nx] = true;
        comp.push([nx, ny]);
      }
    }
    return comp;
  };
  for (let sy = 0; sy < H; sy++) {
    for (let sx = 0; sx < W; sx++) {
      if (visitedLand[sy]![sx] || terrainMatrix[sy]![sx] !== 'grass') continue;
      const comp = collectGrassComp(sx, sy);
      if (comp.length < PARCEL_ENGINE_TUNING.minLandSpeckCells) {
        for (const [cx, cy] of comp) {
          terrainMatrix[cy]![cx] = 'water';
        }
      }
    }
  }

  // 4c. Seal any enclosed interior water pockets not connected to outer ocean (0,0) before beach distribution
  const outerOcean = Array.from({ length: H }, () => Array<boolean>(W).fill(false));
  const oceanQueue: [number, number][] = [[0, 0]];
  outerOcean[0]![0] = true;
  let oHead = 0;
  while (oHead < oceanQueue.length) {
    const [cx, cy] = oceanQueue[oHead++]!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      if (outerOcean[ny]![nx] || terrainMatrix[ny]![nx] !== 'water') continue;
      outerOcean[ny]![nx] = true;
      oceanQueue.push([nx, ny]);
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (terrainMatrix[y]![x] === 'water' && !outerOcean[y]![x]) {
        terrainMatrix[y]![x] = 'grass';
      }
    }
  }

  // 5. Sanitize ocean coastlines & paint variable geographic beaches BEFORE freshwater rivers
  const sanitizedOcean = sanitizeWaterTerrainMatrix(terrainMatrix);
  const mutableTerrain = sanitizedOcean.map((row) => [...row]);
  distributeGeographicVariableBeach(mutableTerrain, 3, seed);

  const portGateBox: RectBox = {
    x: portDockOrigin.x,
    y: portDockOrigin.y - 4,
    w: 7,
    h: 10
  };
  const bridgeAbutmentBoxes: RectBox[] = routes.flatMap((r) => {
    if (!r.coastalBridge) return [];
    const boxes: RectBox[] = [];
    for (let i = 0; i < r.pathWaypoints.length - 1; i++) {
      const a = r.pathWaypoints[i]!;
      const b = r.pathWaypoints[i + 1]!;
      const minX = Math.min(a.x, b.x);
      const minY = Math.min(a.y, b.y);
      boxes.push({
        x: minX,
        y: minY,
        w: Math.abs(b.x - a.x) + 2,
        h: Math.abs(b.y - a.y) + 2
      });
    }
    return boxes;
  });
  const nonBridgeMainlandBoxes: readonly RectBox[] = [
    ...mainlandCities.map((c) => c.box),
    ...routes.filter((r) => !r.coastalBridge).flatMap((r) => r.segments),
    ...massifs.map((m) => m.box)
  ];
  const allRouteRoadBoxes: RectBox[] = routes.flatMap((r) => {
    const boxes: RectBox[] = [];
    for (let i = 0; i < r.pathWaypoints.length - 1; i++) {
      const a = r.pathWaypoints[i]!;
      const b = r.pathWaypoints[i + 1]!;
      boxes.push({
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        w: Math.abs(b.x - a.x) + 2,
        h: Math.abs(b.y - a.y) + 2
      });
    }
    return boxes;
  });
  const hardLandBoxes: readonly RectBox[] = [
    ...mainlandCities.map((c) => c.box),
    ...surfCities.map((s) => s.box),
    ...massifs.map((m) => m.box),
    portGateBox
  ];
  const sandBlockedBoxes: readonly RectBox[] = [
    ...hardLandBoxes,
    ...bridgeAbutmentBoxes,
    ...allRouteRoadBoxes
  ];
  const coastalProtectedBoxes: readonly RectBox[] = [
    ...nonBridgeMainlandBoxes,
    ...surfCities.map((s) => s.box),
    portGateBox,
    ...bridgeAbutmentBoxes
  ];

  // Keep all City Boxes, land Route Boxes, Massifs & Port Gate structure strictly pure grass
  // (Coastal Silence-Bridge routes keep beach sand flanking their 2-tile bridge abutments!)
  for (const box of [...nonBridgeMainlandBoxes, ...surfCities.map((s) => s.box), portGateBox]) {
    for (let y = box.y; y < box.y + box.h; y++) {
      for (let x = box.x; x < box.x + box.w; x++) {
        if (mutableTerrain[y]?.[x] === 'sand') {
          mutableTerrain[y]![x] = 'grass';
        }
      }
    }
  }
  // Keep inland rear esplanade above the port gate pure grass without slicing lateral coastal beaches
  for (let y = portDockOrigin.y - 4; y <= portDockOrigin.y + 1; y++) {
    for (let x = portDockOrigin.x - 4; x <= portDockOrigin.x + 10; x++) {
      if (mutableTerrain[y]?.[x] === 'sand') {
        mutableTerrain[y]![x] = 'grass';
      }
    }
  }
  // Keep both dry-land shore abutments of every Long Coastal Silence Bridge pure grass (0 pinched sand!)
  clearCoastalBridgeAbutmentSand(mutableTerrain, routes, W, H);
  reclaimInteriorSandToGrass(mutableTerrain, PARCEL_ENGINE_TUNING.maxVariableBeachReclaim);
  sanitizeCoastalSandAndGrass(
    mutableTerrain,
    coastalProtectedBoxes,
    W,
    H,
    hardLandBoxes,
    sandBlockedBoxes
  );

  // 6. Carve meandering freshwater river channels & organic lakes using riverHydrographyEngine!
  const isProtectedFromFreshwater = (x: number, y: number, allowRouteId?: string): boolean => {
    if (x < 8 || x >= W - 8 || y < 8 || y >= H - 8) return true;
    // Never let freshwater rivers/lakes slice through coastal sand beaches (prevents abrupt grass|sand|water triple-junctions!)
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (mutableTerrain[y + dy]?.[x + dx] === 'sand' || outerOcean[y + dy]?.[x + dx]) {
          return true;
        }
      }
    }
    for (const c of [...mainlandCities, ...surfCities]) {
      if (
        x >= c.box.x - 2 &&
        x < c.box.x + c.box.w + 2 &&
        y >= c.box.y - 2 &&
        y < c.box.y + c.box.h + 2
      ) {
        return true;
      }
    }
    for (const m of massifs) {
      if (
        x >= m.box.x - 2 &&
        x < m.box.x + m.box.w + 2 &&
        y >= m.box.y - 2 &&
        y < m.box.y + m.box.h + 2
      ) {
        return true;
      }
    }
    const pBox = bp.portEsplanadeBox;
    if (x >= pBox.x - 2 && x < pBox.x + pBox.w + 2 && y >= pBox.y - 2 && y < pBox.y + pBox.h + 2) {
      return true;
    }
    for (const g of bp.routeGates ?? []) {
      if (x >= g.x - 2 && x < g.x + g.width + 2 && y >= g.y - 2 && y < g.y + g.height + 2) {
        return true;
      }
    }
    for (const r of routes) {
      if (r.id === allowRouteId) continue;
      if (r.coastalBridge) {
        const wb = r.coastalBridge.waterBox;
        if (x >= wb.x - 3 && x < wb.x + wb.w + 3 && y >= wb.y - 3 && y < wb.y + wb.h + 3) {
          return true;
        }
      }
      for (const seg of r.segments) {
        if (x >= seg.x - 1 && x < seg.x + seg.w + 1 && y >= seg.y - 1 && y < seg.y + seg.h + 1) {
          return true;
        }
      }
    }
    return false;
  };

  const isRiverStopBlocked = (x: number, y: number, allowRouteId: string): boolean => {
    if (x < 6 || x >= W - 6 || y < 6 || y >= H - 6) return true;
    return isProtectedFromFreshwater(x, y, allowRouteId);
  };

  let riverIdx = 0;
  for (const route of routes) {
    const rc = route.riverChannel;
    if (!rc) continue;
    riverIdx++;

    const riverScratch: WaterTerrainKind[][] = Array.from({ length: H }, () =>
      Array<WaterTerrainKind>(W).fill('grass')
    );
    const sway = (seed + riverIdx) % 2 === 0 ? 3 : -3;

    if (rc.axis === 'vertical') {
      // Trace north & south from bridgeCoord until hitting open ocean OR a protected box!
      let minReachY = rc.bridgeCoord - 3;
      let reachesNorthOcean = false;
      for (let y = rc.bridgeCoord - 4; y >= rc.spanMin; y--) {
        if (outerOcean[y]?.[rc.coord] || outerOcean[y]?.[rc.coord + 1]) {
          minReachY = Math.max(4, y - 2);
          reachesNorthOcean = true;
          break;
        }
        if (
          isRiverStopBlocked(rc.coord, y, route.id) ||
          isRiverStopBlocked(rc.coord + 1, y, route.id)
        ) {
          break;
        }
        minReachY = y;
      }

      let maxReachY = rc.bridgeCoord + 4;
      let reachesSouthOcean = false;
      for (let y = rc.bridgeCoord + 5; y <= rc.spanMax; y++) {
        if (outerOcean[y]?.[rc.coord] || outerOcean[y]?.[rc.coord + 1]) {
          maxReachY = Math.min(H - 5, y + 2);
          reachesSouthOcean = true;
          break;
        }
        if (
          isRiverStopBlocked(rc.coord, y, route.id) ||
          isRiverStopBlocked(rc.coord + 1, y, route.id)
        ) {
          break;
        }
        maxReachY = y;
      }

      const upperMidY = Math.floor((minReachY + rc.bridgeCoord - 3) / 2);
      const lowerMidY = Math.floor((rc.bridgeCoord + 4 + maxReachY) / 2);

      if (!reachesNorthOcean && rc.bridgeCoord - 3 - minReachY >= 4) {
        carveOrganicLake(
          riverScratch,
          rc.coord,
          minReachY + 2,
          PARCEL_ENGINE_TUNING.riverHeadLakeRadius,
          PARCEL_ENGINE_TUNING.riverRoughnessB,
          seed +
            PARCEL_ENGINE_TUNING.seedOffsetRiverN +
            riverIdx * PARCEL_ENGINE_TUNING.seedStepRiverN
        );
      }
      if (rc.bridgeCoord - 3 > minReachY) {
        carveRiverSystem(
          riverScratch,
          {
            id: `${route.id}_upper`,
            name: 'Río Regional Norte',
            points: [
              { x: rc.coord + 0.5, y: minReachY },
              { x: rc.coord + sway, y: upperMidY },
              { x: rc.coord + 0.5, y: rc.bridgeCoord - 3 }
            ],
            width: PARCEL_ENGINE_TUNING.riverChannelWidth,
            meanderRoughness: PARCEL_ENGINE_TUNING.riverRoughnessA
          },
          seed +
            PARCEL_ENGINE_TUNING.seedOffsetRiverUp +
            riverIdx * PARCEL_ENGINE_TUNING.seedStepRiverUp
        );
      }
      if (maxReachY > rc.bridgeCoord + 4) {
        carveRiverSystem(
          riverScratch,
          {
            id: `${route.id}_lower`,
            name: 'Río Regional Sur',
            points: [
              { x: rc.coord + 0.5, y: rc.bridgeCoord + 4 },
              { x: rc.coord - sway, y: lowerMidY },
              { x: rc.coord + 0.5, y: maxReachY }
            ],
            width: PARCEL_ENGINE_TUNING.riverChannelWidth,
            meanderRoughness: PARCEL_ENGINE_TUNING.riverRoughnessB
          },
          seed +
            PARCEL_ENGINE_TUNING.seedOffsetRiverLo +
            riverIdx * PARCEL_ENGINE_TUNING.seedStepRiverLo
        );
      }
      if (!reachesSouthOcean && maxReachY - (rc.bridgeCoord + 4) >= 4) {
        carveOrganicLake(
          riverScratch,
          rc.coord + 1,
          maxReachY - 1,
          PARCEL_ENGINE_TUNING.riverTailLakeRadius,
          PARCEL_ENGINE_TUNING.riverRoughnessC,
          seed +
            PARCEL_ENGINE_TUNING.seedOffsetRiverS +
            riverIdx * PARCEL_ENGINE_TUNING.seedStepRiverS
        );
      }

      const applyVerticalRiverScratch = (): void => {
        const band = PARCEL_ENGINE_TUNING.riverScratchBand;
        for (let y = Math.max(4, minReachY - 5); y <= Math.min(H - 5, maxReachY + 5); y++) {
          if (y >= rc.bridgeCoord - 2 && y <= rc.bridgeCoord + 3) continue;
          for (let x = Math.max(4, rc.coord - band); x <= Math.min(W - 5, rc.coord + band); x++) {
            if (riverScratch[y]?.[x] !== 'water' || isProtectedFromFreshwater(x, y, route.id))
              continue;
            if (mutableTerrain[y]?.[x] === 'grass') {
              mutableTerrain[y]![x] = 'water';
            }
          }
        }
      };
      applyVerticalRiverScratch();

      // Rectilinear 2-tile bridge crossing + smooth transition collar
      for (let y = rc.bridgeCoord - 3; y <= rc.bridgeCoord + 4; y++) {
        if (mutableTerrain[y]?.[rc.coord] !== undefined) mutableTerrain[y]![rc.coord] = 'water';
        if (mutableTerrain[y]?.[rc.coord + 1] !== undefined) {
          mutableTerrain[y]![rc.coord + 1] = 'water';
        }
      }
    } else {
      // Horizontal river (West <-> East) crossing a vertical Route Box with a clean vertical wooden bridge!
      let minReachX = rc.bridgeCoord - 3;
      let reachesWestOcean = false;
      for (let x = rc.bridgeCoord - 4; x >= rc.spanMin; x--) {
        if (outerOcean[rc.coord]?.[x] || outerOcean[rc.coord + 1]?.[x]) {
          minReachX = Math.max(4, x - 2);
          reachesWestOcean = true;
          break;
        }
        if (
          isRiverStopBlocked(x, rc.coord, route.id) ||
          isRiverStopBlocked(x, rc.coord + 1, route.id)
        ) {
          break;
        }
        minReachX = x;
      }

      let maxReachX = rc.bridgeCoord + 4;
      let reachesEastOcean = false;
      for (let x = rc.bridgeCoord + 5; x <= rc.spanMax; x++) {
        if (outerOcean[rc.coord]?.[x] || outerOcean[rc.coord + 1]?.[x]) {
          maxReachX = Math.min(W - 5, x + 2);
          reachesEastOcean = true;
          break;
        }
        if (
          isRiverStopBlocked(x, rc.coord, route.id) ||
          isRiverStopBlocked(x, rc.coord + 1, route.id)
        ) {
          break;
        }
        maxReachX = x;
      }

      const westMidX = Math.floor((minReachX + rc.bridgeCoord - 3) / 2);
      const eastMidX = Math.floor((rc.bridgeCoord + 4 + maxReachX) / 2);

      if (!reachesWestOcean && rc.bridgeCoord - 3 - minReachX >= 4) {
        carveOrganicLake(
          riverScratch,
          minReachX + 2,
          rc.coord + 0.5,
          PARCEL_ENGINE_TUNING.riverHeadLakeRadius,
          PARCEL_ENGINE_TUNING.riverRoughnessB,
          seed +
            PARCEL_ENGINE_TUNING.seedOffsetRiverW +
            riverIdx * PARCEL_ENGINE_TUNING.seedStepRiverN
        );
      }
      if (rc.bridgeCoord - 3 > minReachX) {
        carveRiverSystem(
          riverScratch,
          {
            id: `${route.id}_west`,
            name: 'Río Regional Oeste',
            points: [
              { x: minReachX, y: rc.coord + 0.5 },
              { x: westMidX, y: rc.coord + sway },
              { x: rc.bridgeCoord - 3, y: rc.coord + 0.5 }
            ],
            width: PARCEL_ENGINE_TUNING.riverChannelWidth,
            meanderRoughness: PARCEL_ENGINE_TUNING.riverRoughnessA
          },
          seed +
            PARCEL_ENGINE_TUNING.seedOffsetRiverWL +
            riverIdx * PARCEL_ENGINE_TUNING.seedStepRiverUp
        );
      }
      if (maxReachX > rc.bridgeCoord + 4) {
        carveRiverSystem(
          riverScratch,
          {
            id: `${route.id}_east`,
            name: 'Río Regional Este',
            points: [
              { x: rc.bridgeCoord + 4, y: rc.coord + 0.5 },
              { x: eastMidX, y: rc.coord - sway },
              { x: maxReachX, y: rc.coord + 0.5 }
            ],
            width: PARCEL_ENGINE_TUNING.riverChannelWidth,
            meanderRoughness: PARCEL_ENGINE_TUNING.riverRoughnessB
          },
          seed +
            PARCEL_ENGINE_TUNING.seedOffsetRiverEL +
            riverIdx * PARCEL_ENGINE_TUNING.seedStepRiverLo
        );
      }
      if (!reachesEastOcean && maxReachX - (rc.bridgeCoord + 4) >= 4) {
        carveOrganicLake(
          riverScratch,
          maxReachX - 1,
          rc.coord + 0.5,
          4.0,
          PARCEL_ENGINE_TUNING.riverRoughnessC,
          seed +
            PARCEL_ENGINE_TUNING.seedOffsetRiverE +
            riverIdx * PARCEL_ENGINE_TUNING.seedStepRiverS
        );
      }

      const applyHorizontalRiverScratch = (): void => {
        const band = PARCEL_ENGINE_TUNING.riverScratchBand;
        for (let y = Math.max(4, rc.coord - band); y <= Math.min(H - 5, rc.coord + band); y++) {
          for (let x = Math.max(4, minReachX - 5); x <= Math.min(W - 5, maxReachX + 5); x++) {
            if (x >= rc.bridgeCoord - 2 && x <= rc.bridgeCoord + 3) continue;
            if (riverScratch[y]?.[x] !== 'water' || isProtectedFromFreshwater(x, y, route.id))
              continue;
            if (mutableTerrain[y]?.[x] === 'grass') {
              mutableTerrain[y]![x] = 'water';
            }
          }
        }
      };
      applyHorizontalRiverScratch();

      // Rectilinear 2-tile horizontal channel for clean vertical bridge crossing!
      for (let x = rc.bridgeCoord - 3; x <= rc.bridgeCoord + 4; x++) {
        if (mutableTerrain[rc.coord]?.[x] !== undefined) mutableTerrain[rc.coord]![x] = 'water';
        if (mutableTerrain[rc.coord + 1]?.[x] !== undefined) {
          mutableTerrain[rc.coord + 1]![x] = 'water';
        }
      }
    }
  }

  // 6a-2. Carve varied organic deep-forest lakes via carveOrganicLake (riverHydrographyEngine.ts)
  const forestLakes = bp.forestLakes ?? [];
  let carvedLakes = 0;
  for (let i = 0; i < forestLakes.length; i++) {
    const lake = forestLakes[i]!;
    const lakeScratch: WaterTerrainKind[][] = Array.from({ length: H }, () =>
      Array<WaterTerrainKind>(W).fill('grass')
    );
    const cx = lake.x + lake.w * 0.5;
    const cy = lake.y + lake.h * 0.5;
    const rMain = Math.min(lake.w, lake.h) * (0.42 + (i % 3) * 0.05);
    const roughness = 0.28 + (i % 3) * 0.05;

    carveOrganicLake(
      lakeScratch,
      cx - PARCEL_ENGINE_TUNING.forestLakeOffsetA,
      cy,
      rMain,
      roughness,
      seed + PARCEL_ENGINE_TUNING.forestLakeSeedA + i * PARCEL_ENGINE_TUNING.forestLakeStepA
    );
    if (lake.w >= PARCEL_ENGINE_TUNING.forestLakeDualMinW) {
      carveOrganicLake(
        lakeScratch,
        cx + PARCEL_ENGINE_TUNING.forestLakeOffsetB,
        cy + (i % 2 === 0 ? 1.0 : -1.0),
        rMain * PARCEL_ENGINE_TUNING.forestLakeRadiusScaleB,
        roughness,
        seed + PARCEL_ENGINE_TUNING.forestLakeSeedB + i * PARCEL_ENGINE_TUNING.forestLakeStepB
      );
    }

    const pad = 4;
    const lakeEdge = PARCEL_ENGINE_TUNING.forestLakeEdgeMargin;
    let paintedAny = false;
    for (
      let y = Math.max(lakeEdge, lake.y - pad);
      y < Math.min(H - lakeEdge, lake.y + lake.h + pad);
      y++
    ) {
      for (
        let x = Math.max(lakeEdge, lake.x - pad);
        x < Math.min(W - lakeEdge, lake.x + lake.w + pad);
        x++
      ) {
        if (lakeScratch[y]?.[x] !== 'water') continue;
        if (isProtectedFromFreshwater(x, y)) continue;
        if (mutableTerrain[y]?.[x] === 'grass') {
          mutableTerrain[y]![x] = 'water';
          paintedAny = true;
        }
      }
    }
    if (paintedAny) carvedLakes++;
  }

  // 6a-3. On 256x256, carve lakeside basins directly hugging open Route/City flanks where hydroField is high!
  const isClearFlankPocket = (cx: number, cy: number): boolean => {
    for (let dy = PARCEL_ENGINE_TUNING.flankLakeScanYMin; dy <= 4; dy++) {
      for (let dx = PARCEL_ENGINE_TUNING.flankLakeScanXMin; dx <= 5; dx++) {
        const tx = cx + dx;
        const ty = cy + dy;
        if (mutableTerrain[ty]?.[tx] !== 'grass' || isProtectedFromFreshwater(tx, ty)) {
          return false;
        }
      }
    }
    return true;
  };
  const paintFlankLakeScratch = (
    lakeScratch: readonly (readonly WaterTerrainKind[])[],
    cx: number,
    cy: number
  ): number => {
    let cells = 0;
    const py = PARCEL_ENGINE_TUNING.flankLakePaintY;
    const px = PARCEL_ENGINE_TUNING.flankLakePaintX;
    for (let y = cy - py; y <= cy + py; y++) {
      for (let x = cx - px; x <= cx + px; x++) {
        if (lakeScratch[y]?.[x] !== 'water' || isProtectedFromFreshwater(x, y)) continue;
        if (mutableTerrain[y]?.[x] === 'grass') {
          mutableTerrain[y]![x] = 'water';
          cells++;
        }
      }
    }
    return cells;
  };

  if (isLarge256 && carvedLakes < targetLakeCount) {
    const flankLakeCandidates: {
      readonly cx: number;
      readonly cy: number;
      readonly score: number;
    }[] = [];
    const flankMargin = PARCEL_ENGINE_TUNING.flankLakeMargin;
    for (const r of routes) {
      const seg = r.segments[0];
      if (!seg || r.riverChannel) continue;
      const isHoriz = seg.w >= seg.h;
      const probes = isHoriz
        ? [
            { cx: seg.x + Math.floor(seg.w * 0.5), cy: seg.y - 7 },
            { cx: seg.x + Math.floor(seg.w * 0.5), cy: seg.y + seg.h + 6 }
          ]
        : [
            { cx: seg.x - 7, cy: seg.y + Math.floor(seg.h * 0.5) },
            { cx: seg.x + seg.w + 6, cy: seg.y + Math.floor(seg.h * 0.5) }
          ];
      for (const p of probes) {
        if (
          p.cx < flankMargin ||
          p.cx >= W - flankMargin ||
          p.cy < flankMargin ||
          p.cy >= H - flankMargin
        ) {
          continue;
        }
        const hScore = sampleHydroBias(p.cx, p.cy) - sampleMountainBias(p.cx, p.cy) * 0.5;
        flankLakeCandidates.push({ cx: p.cx, cy: p.cy, score: hScore });
      }
    }
    flankLakeCandidates.sort((a, b) => b.score - a.score);

    for (let idx = 0; idx < flankLakeCandidates.length && carvedLakes < targetLakeCount; idx++) {
      const cand = flankLakeCandidates[idx]!;
      if (cand.score < PARCEL_ENGINE_TUNING.flankLakeMinScore) break;
      if (!isClearFlankPocket(cand.cx, cand.cy)) continue;

      const lakeScratch: WaterTerrainKind[][] = Array.from({ length: H }, () =>
        Array<WaterTerrainKind>(W).fill('grass')
      );
      const radius = 3.8 + (idx % 3) * 0.85;
      carveOrganicLake(
        lakeScratch,
        cand.cx,
        cand.cy,
        radius,
        PARCEL_ENGINE_TUNING.riverRoughnessB,
        seed + PARCEL_ENGINE_TUNING.flankLakeSeed + idx * PARCEL_ENGINE_TUNING.flankLakeSeedStep
      );
      const cells = paintFlankLakeScratch(lakeScratch, cand.cx, cand.cy);
      if (cells >= PARCEL_ENGINE_TUNING.flankLakeMinCells) carvedLakes++;
    }
  }

  // 6b. Carve 1-2 hidden organic freshwater ponds inside deep wilderness clearings (>= 6 tiles from all boxes/beaches)
  const isDeepWildernessSpot = (px: number, py: number, pw: number, ph: number): boolean => {
    for (let y = py - 5; y <= py + ph + 4; y++) {
      for (let x = px - 5; x <= px + pw + 4; x++) {
        if (y < 8 || y >= H - 8 || x < 8 || x >= W - 8) return false;
        if (mutableTerrain[y]?.[x] !== 'grass') return false;
      }
    }
    for (const box of [...mainlandBoxes, ...surfCities.map((s) => s.box), bp.portEsplanadeBox]) {
      if (
        px + pw + 3 >= box.x &&
        px - 3 <= box.x + box.w &&
        py + ph + 3 >= box.y &&
        py - 3 <= box.y + box.h
      ) {
        return false;
      }
    }
    return true;
  };

  let pondsCarved = 0;
  const maxRandomPonds = isLarge256 ? 0 : 2;
  const pondStart = PARCEL_ENGINE_TUNING.pondStartCoord;
  const pondEnd = PARCEL_ENGINE_TUNING.pondEndMargin;
  for (
    let py = pondStart;
    py < H - pondEnd && pondsCarved < maxRandomPonds;
    py += PARCEL_ENGINE_TUNING.pondStepY
  ) {
    for (
      let px = pondStart;
      px < W - pondEnd && pondsCarved < maxRandomPonds;
      px += PARCEL_ENGINE_TUNING.pondStepX
    ) {
      if (!isDeepWildernessSpot(px, py, PARCEL_ENGINE_TUNING.pondW, 5)) continue;
      // Organic stepped pond shape (every cell >= 2 tiles wide -> 0 water slivers!)
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 5; dx++) {
          mutableTerrain[py + dy]![px + dx] = 'water';
        }
      }
      for (let dy = 1; dy < 5; dy++) {
        for (let dx = 2; dx < PARCEL_ENGINE_TUNING.pondW; dx++) {
          mutableTerrain[py + dy]![px + dx] = 'water';
        }
      }
      pondsCarved++;
    }
  }

  // 6c. Carve flanking waterfront_moat perimeter canals for eligible Block 4A.5 cities (clear of gateways & sand)
  const isDryGrassMoatPad = (
    cx: number,
    cy: number,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number
  ): boolean => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ny = cy + dy;
        const nx = cx + dx;
        const insideSpan = ny >= minY && ny <= maxY && nx >= minX && nx <= maxX;
        if (mutableTerrain[ny]?.[nx] !== 'grass' && !insideSpan) return false;
      }
    }
    return true;
  };
  for (const city of cities) {
    if (city.elevation > 0 || city.hasPort || city.isSurfOnly) continue;
    if (cityAssignments.get(city.id)?.genome.perimeterFrame !== 'waterfront_moat') continue;
    const { x, y, w, h } = city.box;
    const westGate = city.gateways.west !== undefined ? y + city.gateways.west : undefined;
    const eastGate = city.gateways.east !== undefined ? y + city.gateways.east : undefined;
    const tryPaintMoatSpan = (minX: number, maxX: number, minY: number, maxY: number): void => {
      if (maxX - minX + 1 < 3 || maxY - minY + 1 < 3) return;
      for (let cy = minY; cy <= maxY; cy++) {
        for (let cx = minX; cx <= maxX; cx++) {
          if (isProtectedFromFreshwater(cx, cy)) continue;
          if (isDryGrassMoatPad(cx, cy, minX, maxX, minY, maxY)) {
            mutableTerrain[cy]![cx] = 'water';
          }
        }
      }
    };
    const wTopEnd = westGate !== undefined ? westGate - 3 : y + h - 3;
    if (wTopEnd >= y + 2) tryPaintMoatSpan(x - 4, x - 2, y + 1, wTopEnd);
    const eTopEnd = eastGate !== undefined ? eastGate - 3 : y + h - 3;
    if (eTopEnd >= y + 2) tryPaintMoatSpan(x + w + 1, x + w + 3, y + 1, eTopEnd);
  }

  const cityTypologies = new Map<DisplayText, UrbanTypologyId>();
  for (const [id, assign] of cityAssignments) {
    cityTypologies.set(id, assign.typology);
  }
  const urbanPondsByCity = carveVariedUrbanCityPonds(
    mutableTerrain,
    cities,
    cityTypologies,
    W,
    H,
    createParcelRng(seed * 2029 + 73)
  );

  let finalWaterSanitized = sanitizeWaterTerrainMatrix(mutableTerrain).map((r) => [...r]);
  for (let round = 0; round < 3; round++) {
    sanitizeCoastalSandAndGrass(
      finalWaterSanitized,
      coastalProtectedBoxes,
      W,
      H,
      hardLandBoxes,
      sandBlockedBoxes
    );
    finalWaterSanitized = sanitizeWaterTerrainMatrix(finalWaterSanitized).map((r) => [...r]);
  }
  sanitizeCoastalSandAndGrass(
    finalWaterSanitized,
    coastalProtectedBoxes,
    W,
    H,
    hardLandBoxes,
    sandBlockedBoxes
  );

  // 7. Raise every rocky Mountain Massif with organic FBM multi-tier silhouettes (1-3 tiers) & real Cave Entrances!
  const stampLeaguePlateauRect = (minX: number, maxX: number, minY: number, maxY: number): void => {
    const cut = 2;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const isCornerCut =
          (x - minX < cut && y - minY < cut) ||
          (maxX - x < cut && y - minY < cut) ||
          (x - minX < cut && maxY - y < cut) ||
          (maxX - x < cut && maxY - y < cut);
        if (isCornerCut) continue;
        finalWaterSanitized[y]![x] = 'grass';
        heightmap[y]![x] = 1;
      }
    }
  };
  const raiseElevatedMassifSpan = (
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    reqElev: number,
    newElev: number,
    hasSupport: (cx: number, cy: number, req: number) => boolean
  ): void => {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (hasSupport(x, y, reqElev)) heightmap[y]![x] = newElev;
      }
    }
  };

  let caveIndex = 0;
  for (const m of massifs) {
    const minX = m.box.x;
    const maxX = m.box.x + m.box.w - 1;
    const minY = m.box.y;
    const maxY = m.box.y + m.box.h - 1;

    if (m.isLeaguePlateau) {
      stampLeaguePlateauRect(minX, maxX, minY, maxY);
      const clampedStairX = Math.max(minX + 3, Math.min(maxX - 4, m.stairX));
      placedStairs.push({ x: clampedStairX, y: maxY, tier: 1 });
      continue;
    }

    if (m.tunnel) {
      // Dual-mouth mountain tunnel piercing a shared massif with a southward central rock divider spur!
      const t = m.tunnel;
      const mtnNoise = new SimplexNoise(seed + 613 + caveIndex * 151);
      const stampTunnelBase = (): void => {
        for (let y = minY; y <= maxY; y++) {
          const rowChunk = Math.floor((y - minY) / 4);
          const isSouthBand = y >= maxY - 3;
          const leftInset = isSouthBand
            ? 0
            : Math.max(
                0,
                Math.min(2, Math.round((mtnNoise.noise2D(0.2, rowChunk * 0.75) + 0.3) * 1.5))
              );
          const rightInset = isSouthBand
            ? 0
            : Math.max(
                0,
                Math.min(2, Math.round((mtnNoise.noise2D(2.7, rowChunk * 0.75) + 0.3) * 1.5))
              );
          for (let x = minX + leftInset; x <= maxX - rightInset; x++) {
            const colChunk = Math.floor((x - minX) / 4);
            const topInset = Math.max(
              0,
              Math.min(2, Math.round((mtnNoise.noise2D(colChunk * 0.75, 0.5) + 0.3) * 1.5))
            );
            if (y < minY + topInset) continue;
            finalWaterSanitized[y]![x] = 'grass';
            heightmap[y]![x] = 1;
          }
        }
      };
      stampTunnelBase();
      // Project a solid >=6-tile-wide southward rock divider spur between entry & exit valleys!
      const spurMaxY = Math.min(H - 6, maxY + 6);
      const stampTunnelSpur = (): void => {
        for (let y = maxY + 1; y <= spurMaxY; y++) {
          for (let x = t.dividerMinX; x <= t.dividerMaxX; x++) {
            if (finalWaterSanitized[y]?.[x] === undefined) continue;
            finalWaterSanitized[y]![x] = 'grass';
            heightmap[y]![x] = 1;
          }
        }
      };
      stampTunnelSpur();
      // Raise organic Tier 2 / Tier 3 ridge along the upper massif spine
      const hasTunnelSupport = (cx: number, cy: number, reqElev: number): boolean => {
        for (let dy = -2; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            if ((heightmap[cy + dy]?.[cx + dx] ?? 0) < reqElev) return false;
          }
        }
        return true;
      };
      if (profile.maxMountainTier >= 2) {
        raiseElevatedMassifSpan(minX + 3, maxX - 3, minY + 2, maxY - 3, 1, 2, hasTunnelSupport);
      }
      if (profile.maxMountainTier >= 3) {
        const t3Pad = PARCEL_ENGINE_TUNING.tunnelTier3PadX;
        raiseElevatedMassifSpan(
          minX + t3Pad,
          maxX - t3Pad,
          minY + 4,
          maxY - 5,
          2,
          3,
          hasTunnelSupport
        );
      }

      const clampedSpurStairX = Math.max(t.dividerMinX + 2, Math.min(t.dividerMaxX - 3, m.stairX));
      placedStairs.push({ x: clampedSpurStairX, y: spurMaxY, tier: 1 });
      const entryId = `${t.pairId}_entry` as DisplayText;
      const exitId = `${t.pairId}_exit` as DisplayText;
      caveSites.push(
        {
          id: entryId,
          x: t.entry.x,
          y: t.entry.y,
          name: t.entry.label,
          transitPairId: t.pairId,
          isTransitCaveEntry: true,
          transitTargetId: exitId
        },
        {
          id: exitId,
          x: t.exit.x,
          y: t.exit.y,
          name: t.exit.label,
          transitPairId: t.pairId,
          isTransitCaveExit: true,
          transitTargetId: entryId
        }
      );
      caveIndex += 2;
      continue;
    }

    // Non-League scenic mountains: organic 4-tile stepped FBM contour + 1, 2, or 3 elevation tiers!
    const mtnNoise = new SimplexNoise(seed + 613 + caveIndex * 151);
    const stairX = Math.max(minX + 5, Math.min(maxX - 4, maxX - 5));
    const caveX = Math.max(minX + 4, stairX - 4);
    const gateMinX = Math.max(minX, caveX - 2);
    const gateMaxX = Math.min(maxX, stairX + 3);
    const westWingW = gateMinX - minX;
    const eastWingW = maxX - gateMaxX;
    const westBotInset = westWingW >= 4 ? 2 + (caveIndex % 2) : 0;
    const eastBotInset = eastWingW >= 4 ? 2 + ((caveIndex + 1) % 2) : 0;

    for (let y = minY; y <= maxY; y++) {
      const rowChunk = Math.floor((y - minY) / 4);
      const isSouthBand = y >= maxY - 3;
      const leftInset = isSouthBand
        ? 0
        : Math.max(0, Math.min(3, Math.round((mtnNoise.noise2D(0.2, rowChunk * 0.75) + 0.35) * 2)));
      const rightInset = isSouthBand
        ? 0
        : Math.max(0, Math.min(3, Math.round((mtnNoise.noise2D(2.7, rowChunk * 0.75) + 0.35) * 2)));

      for (let x = minX + leftInset; x <= maxX - rightInset; x++) {
        const colChunk = Math.floor((x - minX) / 4);
        const topInset = Math.max(
          0,
          Math.min(3, Math.round((mtnNoise.noise2D(colChunk * 0.75, 0.5) + 0.35) * 2))
        );
        const botInset = x < gateMinX ? westBotInset : x > gateMaxX ? eastBotInset : 0;
        if (y < minY + topInset || y > maxY - botInset) continue;
        finalWaterSanitized[y]![x] = 'grass';
        heightmap[y]![x] = 1;
      }
    }

    const hasFullLowerSupport = (cx: number, cy: number, reqElev: number): boolean => {
      for (let dy = -2; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          if ((heightmap[cy + dy]?.[cx + dx] ?? 0) < reqElev) return false;
        }
      }
      return true;
    };

    // Medium (w >= 20, h >= 14) & Grand (w >= 26, h >= 17) mountains get an organic Tier 2 plateau
    // (while compact 16x12 crags or maxMountainTier <= 1 seeds remain 1-tier rocky outcrops!)
    if (
      profile.maxMountainTier >= 2 &&
      m.box.w >= PARCEL_ENGINE_TUNING.tier2MinW &&
      m.box.h >= PARCEL_ENGINE_TUNING.tier2MinH
    ) {
      const shiftDir = caveIndex % 3; // 0 = west-heavy, 1 = east-heavy, 2 = full ridge
      const t2MinX = minX + 3 + (shiftDir === 1 ? 2 : 0);
      const t2MaxX = maxX - 3 - (shiftDir === 0 ? 2 : 0);
      raiseElevatedMassifSpan(t2MinX, t2MaxX, minY + 2, maxY - 3, 1, 2, hasFullLowerSupport);
    }

    // Grand Cordillera (w >= 26, h >= 17) rises to a 3rd high-alpine summit peak (height = 3)!
    if (
      profile.maxMountainTier >= 3 &&
      m.box.w >= PARCEL_ENGINE_TUNING.tier3MinW &&
      m.box.h >= PARCEL_ENGINE_TUNING.tier3MinH
    ) {
      const t3Pad = PARCEL_ENGINE_TUNING.tier3Pad;
      raiseElevatedMassifSpan(
        minX + t3Pad,
        maxX - t3Pad,
        minY + 4,
        maxY - t3Pad,
        2,
        3,
        hasFullLowerSupport
      );
    }

    placedStairs.push({ x: stairX, y: maxY, tier: 1 });
    caveIndex++;
    const caveNames = ['Cueva de la Sierra', 'Túnel Rocoso', 'Gruta Granito'] as const;
    caveSites.push({
      x: caveX,
      y: maxY,
      name: caveNames[(caveIndex - 1) % caveNames.length]!
    });
  }

  // 7b. On 256x256, Continuous Quantile Field-Driven Mountain Fill across ALL safe exterior wilderness!
  //     Replaces fixed small blocks with true sweeping mountain ranges & rock canyons that can wall
  //     BOTH sides of entire routes (when mountainCoverage is high) or vanish completely (pure woodland)!
  if (
    isLarge256 &&
    profile.mountainCoverage >= PARCEL_ENGINE_TUNING.mountainMinCoverage &&
    profile.maxMountainTier >= 1
  ) {
    const blockedBoxes: RectBox[] = [
      ...mainlandCities.map((c) => c.box),
      ...surfCities.map((c) => c.box),
      ...routes.flatMap((r) =>
        r.segments.map((s) => ({ x: s.x - 1, y: s.y - 1, w: s.w + 2, h: s.h + 2 }))
      ),
      bp.portEsplanadeBox,
      ...caveSites.map((cs) =>
        cs.transitPairId
          ? { x: cs.x - 2, y: cs.y + 1, w: 5, h: 5 }
          : { x: cs.x - 4, y: cs.y, w: 12, h: 6 }
      ),
      ...placedStairs.map((st) => ({ x: st.x - 3, y: st.y + 1, w: 8, h: 5 })),
      ...(bp.routeGates ?? []).map((g) => ({
        x: g.x - 2,
        y: g.y - 2,
        w: g.width + 4,
        h: g.height + 4
      }))
    ];

    const isSafeMountainCell = (cx: number, cy: number): boolean => {
      if (
        cx < PARCEL_ENGINE_TUNING.mtnScanPadX ||
        cx >= W - PARCEL_ENGINE_TUNING.mtnScanPadX ||
        cy < PARCEL_ENGINE_TUNING.mtnScanPadX ||
        cy >= H - PARCEL_ENGINE_TUNING.mtnScanPadYBottom
      ) {
        return false;
      }
      // Keep >= 2-tile grass collar from water/sand (and 3 tiles south for projected south cliff foot!)
      for (let dy = -2; dy <= 3; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (finalWaterSanitized[cy + dy]?.[cx + dx] !== 'grass') return false;
        }
      }
      // Stay strictly outside every playable City Box, Route Box, Port, Cave Apron & Gatehouse
      // (and keep projected south cliff foot cy + 1 outside playable boxes too!)
      for (const b of blockedBoxes) {
        if (cx >= b.x && cx < b.x + b.w && cy >= b.y && cy < b.y + b.h) return false;
        if (cx >= b.x && cx < b.x + b.w && cy + 1 >= b.y && cy + 1 < b.y + b.h) return false;
      }
      return true;
    };

    // Sample continuous mountain field on all safe exterior grass cells & compute exact quantile threshold!
    const safeCells: { readonly x: number; readonly y: number; readonly score: number }[] = [];
    for (
      let y = PARCEL_ENGINE_TUNING.mtnScanPadX;
      y < H - PARCEL_ENGINE_TUNING.mtnScanPadYBottom;
      y++
    ) {
      for (
        let x = PARCEL_ENGINE_TUNING.mtnScanPadX;
        x < W - PARCEL_ENGINE_TUNING.mtnScanPadX;
        x++
      ) {
        if ((heightmap[y]?.[x] ?? 0) > 0) continue;
        if (!isSafeMountainCell(x, y)) continue;
        safeCells.push({ x, y, score: sampleMountainBias(x, y) });
      }
    }

    const fillMountainPinholes = (): void => {
      for (let pass = 0; pass < 2; pass++) {
        for (
          let y = PARCEL_ENGINE_TUNING.mtnFillPadX;
          y < H - PARCEL_ENGINE_TUNING.mtnFillPadYBottom;
          y++
        ) {
          for (
            let x = PARCEL_ENGINE_TUNING.mtnFillPadX;
            x < W - PARCEL_ENGINE_TUNING.mtnFillPadX;
            x++
          ) {
            if ((heightmap[y]?.[x] ?? 0) !== 0 || !isSafeMountainCell(x, y)) continue;
            const mtnNb =
              ((heightmap[y - 1]?.[x] ?? 0) >= 1 ? 1 : 0) +
              ((heightmap[y + 1]?.[x] ?? 0) >= 1 ? 1 : 0) +
              ((heightmap[y]?.[x - 1] ?? 0) >= 1 ? 1 : 0) +
              ((heightmap[y]?.[x + 1] ?? 0) >= 1 ? 1 : 0);
            if (mtnNb >= 3) heightmap[y]![x] = 1;
          }
        }
      }
    };

    const hasBroadSupport = (
      cx: number,
      cy: number,
      reqElev: number,
      padX: number,
      padN: number,
      padS: number
    ): boolean => {
      for (let dy = -padN; dy <= padS; dy++) {
        for (let dx = -padX; dx <= padX; dx++) {
          if ((heightmap[cy + dy]?.[cx + dx] ?? 0) < reqElev) return false;
        }
      }
      return true;
    };

    const raiseQuantileSummitTier = (
      padX: number,
      padYBottom: number,
      reqElev: number,
      newElev: number,
      minBias: number
    ): void => {
      for (let y = padX; y < H - padYBottom; y++) {
        for (let x = padX; x < W - padX; x++) {
          if (
            (heightmap[y]?.[x] ?? 0) === reqElev &&
            hasBroadSupport(x, y, reqElev, 3, 2, 3) &&
            sampleMountainBias(x, y) >= minBias
          ) {
            heightmap[y]![x] = newElev;
          }
        }
      }
    };

    if (safeCells.length > 0) {
      const sortedScores = safeCells.map((c) => c.score).sort((a, b) => a - b);
      const qIdx = Math.max(
        0,
        Math.min(
          sortedScores.length - 1,
          Math.floor((1 - profile.mountainCoverage) * sortedScores.length)
        )
      );
      const quantileThreshold = sortedScores[qIdx]!;

      for (const cell of safeCells) {
        if (cell.score >= quantileThreshold) {
          heightmap[cell.y]![cell.x] = 1;
        }
      }

      fillMountainPinholes();

      if (profile.maxMountainTier >= 2) {
        raiseQuantileSummitTier(
          PARCEL_ENGINE_TUNING.mtnTier2PadX,
          PARCEL_ENGINE_TUNING.mtnTier2PadYBottom,
          1,
          2,
          quantileThreshold + PARCEL_ENGINE_TUNING.mtnTier2BiasDelta
        );
      }

      if (profile.maxMountainTier >= 3) {
        raiseQuantileSummitTier(
          PARCEL_ENGINE_TUNING.mtnTier3PadX,
          PARCEL_ENGINE_TUNING.mtnTier3PadYBottom,
          2,
          3,
          quantileThreshold + PARCEL_ENGINE_TUNING.mtnTier3BiasDelta
        );
      }
    }
  }

  // 7c. Raise Pewter-style elevated Tier-1 city terraces + double stone stairs inside eligible City Boxes
  for (const [, assignment] of cityAssignments) {
    const terrace = assignment.terrace;
    if (!terrace) continue;
    const tb = terrace.box;
    let allClear = true;
    for (let cy = tb.y - 1; cy <= tb.y + tb.h + 1 && allClear; cy++) {
      for (let cx = tb.x - 1; cx <= tb.x + tb.w; cx++) {
        if (finalWaterSanitized[cy]?.[cx] !== 'grass' || (heightmap[cy]?.[cx] ?? 0) !== 0) {
          allClear = false;
          break;
        }
      }
    }
    if (!allClear) continue;
    for (let cy = tb.y; cy < tb.y + tb.h; cy++) {
      for (let cx = tb.x; cx < tb.x + tb.w; cx++) {
        heightmap[cy]![cx] = 1;
      }
    }
    placedStairs.push({ x: terrace.stairX, y: tb.y + tb.h - 1, tier: 1 });
  }

  // 7d. Carve U-shaped Tier-1 Mountain Amphitheater rims hugging cities with perimeterFrame === 'mountain_amphitheater'
  if (isLarge256) {
    for (const city of cities) {
      if (city.elevation > 0 || city.hasPort || city.isSurfOnly) continue;
      if (cityAssignments.get(city.id)?.genome.perimeterFrame !== 'mountain_amphitheater') continue;
      const { x, y, w, h } = city.box;
      const gNorth = city.gateways.north !== undefined ? x + city.gateways.north : undefined;
      const gWest = city.gateways.west !== undefined ? y + city.gateways.west : undefined;
      const gEast = city.gateways.east !== undefined ? y + city.gateways.east : undefined;

      const isAmphCellSafe = (cx: number, cy: number): boolean => {
        if (cx < 6 || cx >= W - 6 || cy < 6 || cy >= H - 8) return false;
        if (gNorth !== undefined && Math.abs(cx - gNorth) <= 3 && cy <= y + 2) return false;
        if (gWest !== undefined && Math.abs(cy - gWest) <= 3 && cx <= x + 2) return false;
        if (gEast !== undefined && Math.abs(cy - gEast) <= 3 && cx >= x + w - 3) return false;
        for (let dy = -2; dy <= 3; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (finalWaterSanitized[cy + dy]?.[cx + dx] !== 'grass') return false;
          }
        }
        for (const r of routes) {
          for (const seg of r.segments) {
            if (
              cx >= seg.x - 1 &&
              cx < seg.x + seg.w + 1 &&
              cy + 1 >= seg.y - 1 &&
              cy <= seg.y + seg.h + 1
            ) {
              return false;
            }
          }
        }
        for (const other of cities) {
          if (other.id === city.id) continue;
          if (
            cx >= other.box.x - 1 &&
            cx < other.box.x + other.box.w + 1 &&
            cy + 1 >= other.box.y - 1 &&
            cy <= other.box.y + other.box.h + 1
          ) {
            return false;
          }
        }
        return true;
      };

      const raiseAmphSpan = (minX: number, maxX: number, minY: number, maxY: number): void => {
        for (let cy = minY; cy <= maxY; cy++) {
          for (let cx = minX; cx <= maxX; cx++) {
            if (isAmphCellSafe(cx, cy)) heightmap[cy]![cx] = 1;
          }
        }
      };

      // North crown behind the city + flanking west/east cliff walls
      raiseAmphSpan(x - 3, x + w + 2, y - 4, y - 2);
      raiseAmphSpan(x - 4, x - 2, y - 2, y + h - 4);
      raiseAmphSpan(x + w + 1, x + w + 3, y - 2, y + h - 4);
    }
  }

  // Sanitize all elevation tiers (L = 3, 2, 1) against thin ridges, south jags, steep drops & 2x2 diagonal pinches!
  const sanitizeMountainTierPass = (tier: 1 | 2 | 3): boolean => {
    let changed = false;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if ((heightmap[y]?.[x] ?? 0) < tier) continue;
        const hasN = (heightmap[y - 1]?.[x] ?? 0) >= tier;
        const hasS = (heightmap[y + 1]?.[x] ?? 0) >= tier;
        const hasW = (heightmap[y]?.[x - 1] ?? 0) >= tier;
        const hasE = (heightmap[y]?.[x + 1] ?? 0) >= tier;
        const hasNW = (heightmap[y - 1]?.[x - 1] ?? 0) >= tier;
        const hasNE = (heightmap[y - 1]?.[x + 1] ?? 0) >= tier;
        const hasSE = (heightmap[y + 1]?.[x + 1] ?? 0) >= tier;
        const hasSW = (heightmap[y + 1]?.[x - 1] ?? 0) >= tier;

        const isOneTileRidgeOrPeak = (!hasN && !hasS) || (!hasW && !hasE);
        const isSingleColSouthJag =
          (!hasW && !hasS && hasE && hasSE) || (!hasE && !hasS && hasW && hasSW);
        const isSingleRowSouthJag =
          (!hasW && !hasS && hasN && hasNW) || (!hasE && !hasS && hasN && hasNE);
        const isSteepDrop =
          tier >= 2 &&
          ((heightmap[y - 1]?.[x] ?? 0) < tier - 1 ||
            (heightmap[y + 1]?.[x] ?? 0) < tier - 1 ||
            (heightmap[y]?.[x - 1] ?? 0) < tier - 1 ||
            (heightmap[y]?.[x + 1] ?? 0) < tier - 1);
        const isDiagPinch =
          (!hasN && !hasW && hasNW) ||
          (!hasN && !hasE && hasNE) ||
          (!hasS && !hasW && hasSW) ||
          (!hasS && !hasE && hasSE);

        if (
          isOneTileRidgeOrPeak ||
          isSingleColSouthJag ||
          isSingleRowSouthJag ||
          isSteepDrop ||
          isDiagPinch
        ) {
          heightmap[y]![x] = tier - 1;
          changed = true;
        }
      }
    }
    return changed;
  };

  for (let globalPass = 0; globalPass < 4; globalPass++) {
    let globalChanged = false;
    for (const tier of [3, 2, 1] as const) {
      for (let pass = 0; pass < PARCEL_ENGINE_TUNING.sanitizerMaxPasses; pass++) {
        if (!sanitizeMountainTierPass(tier)) break;
        globalChanged = true;
      }
    }

    // Exact 2x2 cross-elevation diagonal pinch sweep matching autotileDefectScanner.ts
    for (let y = 1; y < H - 2; y++) {
      for (let x = 1; x < W - 2; x++) {
        const tl = heightmap[y]![x]!;
        const tr = heightmap[y]![x + 1]!;
        const bl = heightmap[y + 1]![x]!;
        const br = heightmap[y + 1]![x + 1]!;
        const maxOff1 = Math.max(tr, bl);
        const maxOff2 = Math.max(tl, br);
        if (tl > maxOff1 && br > maxOff1) {
          heightmap[y]![x] = maxOff1;
          globalChanged = true;
        } else if (tr > maxOff2 && bl > maxOff2) {
          heightmap[y]![x + 1] = maxOff2;
          globalChanged = true;
        }
      }
    }

    if (!globalChanged) break;
  }

  // Validate Tier-1 stairs against final sanitized mountain geometry & embed upper-tier (elevation 2 & 3) stairs!
  const initialMtnResolved = resolveMountainMapGrid(heightmap);
  const validStairs: MountainStairLocation[] = placedStairs.filter((st) => {
    const cL = initialMtnResolved.cellDetails[st.y]?.[st.x];
    const cR = initialMtnResolved.cellDetails[st.y]?.[st.x + 1];
    return cL?.role === 'edge_south_top' && cR?.role === 'edge_south_top';
  });
  placedStairs.length = 0;
  placedStairs.push(...validStairs);

  for (const tier of [2, 3] as const) {
    const upperStairs = findStairCandidates(
      heightmap,
      initialMtnResolved,
      tier,
      tier - 1,
      2,
      placedStairs
    );
    for (const st of upperStairs) {
      placedStairs.push({ x: st.x, y: st.y, tier });
    }
  }

  return {
    terrainMatrix: finalWaterSanitized,
    heightmap,
    placedStairs,
    caveSites,
    urbanPondsByCity
  };
}

function isNearElevatedCell(
  heightmap: readonly (readonly number[])[],
  x: number,
  y: number,
  radius: number
): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if ((heightmap[y + dy]?.[x + dx] ?? 0) > 0) return true;
    }
  }
  return false;
}

function isNearWaterOrSandCell(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  cx: number,
  cy: number,
  radius = 1
): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const nt = terrainMatrix[cy + dy]?.[cx + dx];
      if (nt === 'water' || nt === 'water_deep' || nt === 'sand') return true;
    }
  }
  return false;
}

function computeMacroBiomeStats(
  grid: readonly (readonly MacroBiome[])[],
  W: number,
  H: number
): Record<MacroBiome, number> {
  const stats: Record<MacroBiome, number> = {
    temperate_meadow: 0,
    mint_highland: 0,
    viridian_forest: 0,
    arid_desert: 0,
    volcanic_plateau: 0
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      stats[grid[y]![x]!]++;
    }
  }
  return stats;
}

function shouldPruneFlatBiomeCell(
  biomeGrid: readonly (readonly MacroBiome[])[],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  x: number,
  y: number,
  W: number,
  H: number
): boolean {
  const b = biomeGrid[y]![x]!;
  const isSame = (cx: number, cy: number): boolean => {
    if (cx < 0 || cx >= W || cy < 0 || cy >= H) return true;
    return terrainMatrix[cy]?.[cx] === 'grass' && biomeGrid[cy]?.[cx] === b;
  };
  const sameN = isSame(x, y - 1);
  const sameS = isSame(x, y + 1);
  const sameW = isSame(x - 1, y);
  const sameE = isSame(x + 1, y);
  const sameNW = isSame(x - 1, y - 1);
  const sameNE = isSame(x + 1, y - 1);
  const sameSW = isSame(x - 1, y + 1);
  const sameSE = isSame(x + 1, y + 1);

  const isSliver = (!sameN && !sameS) || (!sameW && !sameE);
  const sePinch = sameSE && !sameE && !sameS;
  const swPinch = sameSW && !sameW && !sameS;
  const nwPinch = sameNW && !sameW && !sameN;
  const nePinch = sameNE && !sameE && !sameN;

  const isEdge = !sameN || !sameS || !sameW || !sameE;
  const missingDiags =
    (sameN && sameW && !sameNW ? 1 : 0) +
    (sameN && sameE && !sameNE ? 1 : 0) +
    (sameS && sameW && !sameSW ? 1 : 0) +
    (sameS && sameE && !sameSE ? 1 : 0);
  const droppedInner = (isEdge && missingDiags >= 1) || missingDiags >= 2;
  return isSliver || sePinch || swPinch || nwPinch || nePinch || droppedInner;
}

function sanitizeFlatMacroBiomeGrid(
  biomeGrid: MacroBiome[][],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  heightmap: readonly (readonly number[])[],
  W: number,
  H: number
): void {
  for (let pass = 0; pass < PARCEL_ENGINE_TUNING.sanitizerMaxPasses; pass++) {
    let changed = false;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if ((heightmap[y]?.[x] ?? 0) > 0) continue;
        if (terrainMatrix[y]?.[x] !== 'grass') continue;
        if (biomeGrid[y]![x] === 'temperate_meadow') continue;
        if (shouldPruneFlatBiomeCell(biomeGrid, terrainMatrix, x, y, W, H)) {
          biomeGrid[y]![x] = 'temperate_meadow';
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
}

function buildMacroBiomeResult(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  heightmap: readonly (readonly number[])[],
  W: number,
  H: number,
  seed: number,
  bp: ParcelRegionBlueprint
): MacroBiomeResult {
  const isLarge256 = W >= 256;
  const noiseA = new SimplexNoise(seed + 303);
  const leagueCity = bp.cities.find((c) => c.personality === 'league_sanctuary');
  const cityBoxes = bp.cities.map((c) => c.box);

  const isInsideAnyCity = (x: number, y: number): boolean => {
    for (const b of cityBoxes) {
      if (x >= b.x - 1 && x <= b.x + b.w && y >= b.y - 1 && y <= b.y + b.h) return true;
    }
    return false;
  };

  // Authentic FireRed Ground Discipline (Option A):
  //   - Uniform classic 'temperate_meadow' (poke_grass_plain.png) across standard towns & routes
  //   - 'volcanic_plateau' gravel at Indigo Plateau & post-compose Highland Gravel courtyards
  //   - 'viridian_forest' (poke_grass_meadow_* soft light meadow) ONLY in open route/forest clearings
  const biomeGrid: MacroBiome[][] = Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x): MacroBiome => {
      if ((heightmap[y]?.[x] ?? 0) > 0) return 'temperate_meadow';
      if (terrainMatrix[y]?.[x] !== 'grass') return 'temperate_meadow';
      if (!isLarge256) return 'temperate_meadow';

      if (
        leagueCity &&
        x >= leagueCity.box.x + 2 &&
        x < leagueCity.box.x + leagueCity.box.w - 2 &&
        y >= leagueCity.box.y + 2 &&
        y < leagueCity.box.y + leagueCity.box.h - 2 &&
        !isNearElevatedCell(heightmap, x, y, 1)
      ) {
        return 'volcanic_plateau';
      }

      if (
        isInsideAnyCity(x, y) ||
        isNearElevatedCell(heightmap, x, y, 2) ||
        isNearWaterOrSandCell(terrainMatrix, x, y, 2)
      ) {
        return 'temperate_meadow';
      }
      const sx = Math.floor(x / 2) * 2;
      const sy = Math.floor(y / 2) * 2;
      return noiseA.noise2D(sx * 0.028, sy * 0.028) > 0.32 ? 'viridian_forest' : 'temperate_meadow';
    })
  );

  sanitizeFlatMacroBiomeGrid(biomeGrid, terrainMatrix, heightmap, W, H);

  const transitionBufferGrid: boolean[][] = Array.from({ length: H }, () =>
    Array.from({ length: W }, () => false)
  );
  const stats = computeMacroBiomeStats(biomeGrid, W, H);
  return {
    biomeGrid,
    transitionBufferGrid,
    temperatureMap: new Float32Array(W * H),
    moistureMap: new Float32Array(W * H),
    stats
  };
}

function hydrateBoardFromContinent(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult
): void {
  const { width: W, height: H, terrainMatrix, heightmap, resolvedMountain } = continent;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const terr = terrainMatrix[y]![x]!;
      const elev = heightmap[y]![x] ?? 0;
      const mCell = resolvedMountain.cellDetails[y]?.[x];

      if (terr === 'water' || terr === 'water_deep') {
        board.setOwner(x, y, 'ocean');
      } else if (terr === 'sand') {
        board.setOwner(x, y, 'beach');
      } else if (mCell && (mCell.role === 'stairs_l' || mCell.role === 'stairs_r')) {
        board.setOwner(x, y, 'mountain_stair');
      } else if (resolvedMountain.occupiedFootCells[y]?.[x]) {
        board.setOwner(x, y, 'mountain_cliff');
      } else if (elev > 0) {
        board.setOwner(x, y, mCell?.role === 'floor_center' ? 'mountain_floor' : 'mountain_cliff');
      } else {
        board.setOwner(x, y, 'grass_open');
      }
    }
  }
}

/**
 * Step 4: Ecological Interlocking FireRed Forest Fill.
 *   - Uses ONLY real FireRed forest trees (ZERO poke_bush_round.png walls!).
 *   - Segregates lush green oak woods, golden autumn oak groves, and alpine pine belts via Simplex noise.
 *   - Seals every City & Route Box perimeter cleanly with flush 2x3 evergreen pines.
 */
function doesTreeOverlapPath(t: TreePlacement, pathGrid: readonly (readonly boolean[])[]): boolean {
  const overhang = t.height - 2;
  for (let dy = -overhang; dy <= 1; dy++) {
    for (let dx = 0; dx < t.width; dx++) {
      if (pathGrid[t.y + dy]?.[t.x + dx]) return true;
    }
  }
  return false;
}

function clearOverlappingTreeTrunk(board: WorldOccupancyBoard, t: TreePlacement): void {
  for (let dy = 0; dy <= 1; dy++) {
    for (let dx = 0; dx < t.width; dx++) {
      if (board.getOwner(t.x + dx, t.y + dy) === 'forest_tree') {
        board.setOwner(t.x + dx, t.y + dy, 'grass_open');
      }
    }
  }
}

function pruneOverlappingInternalTrees(
  board: WorldOccupancyBoard,
  extraInternalTrees: readonly TreePlacement[],
  pathGrid: readonly (readonly boolean[])[]
): TreePlacement[] {
  const valid: TreePlacement[] = [];
  for (const t of extraInternalTrees) {
    if (doesTreeOverlapPath(t, pathGrid)) {
      clearOverlappingTreeTrunk(board, t);
      continue;
    }
    valid.push(t);
  }
  return valid;
}

function fillWildernessWithEcologicalForest(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  seed: number,
  extraInternalTrees: readonly TreePlacement[],
  profile: RegionalClimateProfile,
  pathGrid: readonly (readonly boolean[])[]
): readonly TreePlacement[] {
  const W = board.width;
  const H = board.height;
  const autumnNoise = new SimplexNoise(seed + 777);
  const alpineNoise = new SimplexNoise(seed + 911);
  const trees: TreePlacement[] = pruneOverlappingInternalTrees(board, extraInternalTrees, pathGrid);

  const isNearPlayableBox = (x: number, y: number, radius: number): boolean => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (board.getZone(x + dx, y + dy) !== 'none') return true;
      }
    }
    return false;
  };

  const isNearMountain = (x: number, y: number, radius: number): boolean => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if ((continent.heightmap[y + dy]?.[x + dx] ?? 0) > 0) return true;
      }
    }
    return false;
  };

  const isNearWaterOrBeach = (x: number, y: number, radius: number): boolean => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const t = continent.terrainMatrix[y + dy]?.[x + dx];
        if (t === 'water' || t === 'water_deep' || t === 'sand') return true;
      }
    }
    return false;
  };

  // Pass 0: Organic Box-Edge Sculpting ("Bite-In") — softly step evergreen pines into unused empty
  //         corners & margins ONLY where forest borders the box (NEVER hiding mountain cliffs or beaches!)
  const edgeNoise = new SimplexNoise(seed + 523);
  const isSafeBoxBiteSpot = (tx: number, ty: number): boolean => {
    // Must sit on the outer 2-tile rim of a city_box or route_box (touching exterior 'none' within 2 tiles)
    const zone = board.getZone(tx, ty);
    if (zone !== 'city_box' && zone !== 'route_box') return false;
    if (isNearMountain(tx + 1, ty + 1, 3) || isNearWaterOrBeach(tx + 1, ty + 1, 3)) return false;
    let nearOutside = false;
    const outerScanPad = zone === 'city_box' ? 3 : 2;
    for (let dy = -outerScanPad; dy <= outerScanPad + 1; dy++) {
      for (let dx = -outerScanPad; dx <= outerScanPad + 1; dx++) {
        if (board.getZone(tx + dx, ty + dy) === 'none') nearOutside = true;
      }
    }
    if (!nearOutside) return false;
    // Strict >= 2-tile clearance around the 2x3 tree from EVERY active gameplay/urban feature
    for (let dy = -2; dy <= 3; dy++) {
      for (let dx = -2; dx <= 3; dx++) {
        const owner = board.getOwner(tx + dx, ty + dy);
        if (
          owner === 'building' ||
          owner === 'doorstep' ||
          owner === 'road' ||
          owner === 'plaza' ||
          owner === 'bridge' ||
          owner === 'tall_grass' ||
          owner === 'ledge' ||
          owner === 'fence' ||
          owner === 'flower' ||
          owner === 'prop' ||
          owner === 'mountain_stair' ||
          owner === 'mountain_cliff' ||
          (zone === 'city_box' && owner === 'forest_tree')
        ) {
          return false;
        }
      }
    }
    return true;
  };

  for (let ty = 4; ty < H - 4; ty += 2) {
    for (let tx = 4; tx < W - 4; tx += 2) {
      if (!isSafeBoxBiteSpot(tx, ty)) continue;
      if (
        edgeNoise.noise2D(
          tx * PARCEL_ENGINE_TUNING.forestEdgeNoiseFreq,
          ty * PARCEL_ENGINE_TUNING.forestEdgeNoiseFreq
        ) < PARCEL_ENGINE_TUNING.forestEdgeNoiseMin
      ) {
        continue;
      }
      if (board.tryClaimInternalTree(tx, ty, PINE_W, PINE_H)) {
        trees.push({ x: tx, y: ty, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
      }
    }
  }

  // Pass 1: Deep wilderness interior -> Regional Forest Style (emerald_oak | autumn_golden | pine_taiga | mixed_woods)
  const skipOaksForTaiga = profile.forestStyle === 'pine_taiga';
  const autumnThreshold =
    profile.forestStyle === 'autumn_golden'
      ? -0.28
      : profile.forestStyle === 'emerald_oak'
        ? 0.68
        : 0.28;

  for (let ty = 4; ty < H - 4; ty += 2) {
    const rowStagger = (ty / 2) % 2 === 0 ? 0 : 1;
    for (let tx = 4 + rowStagger; tx < W - 5; tx += 3) {
      if (isNearPlayableBox(tx + 1, ty, 3)) continue;
      if (
        skipOaksForTaiga &&
        alpineNoise.noise2D(
          tx * PARCEL_ENGINE_TUNING.taigaNoiseFreq,
          ty * PARCEL_ENGINE_TUNING.taigaNoiseFreq
        ) > PARCEL_ENGINE_TUNING.taigaNoiseMin
      ) {
        continue;
      }
      if (
        isNearMountain(tx + 1, ty, 3) &&
        alpineNoise.noise2D(
          tx * PARCEL_ENGINE_TUNING.mtnForestNoiseFreq,
          ty * PARCEL_ENGINE_TUNING.mtnForestNoiseFreq
        ) > PARCEL_ENGINE_TUNING.mtnForestNoiseMin
      ) {
        continue;
      }
      if (!board.tryClaimTree(tx, ty, OAK_W, OAK_H)) continue;

      const groveVal = autumnNoise.noise2D(tx * 0.038, ty * 0.038);
      const file = groveVal > autumnThreshold ? OAK_AUTUMN_FILE : OAK_GREEN_FILE;
      trees.push({ x: tx, y: ty, width: OAK_W, height: OAK_H, prefabFile: file });
    }
  }

  const treeAnchorsLedge = (tx: number, ty: number): boolean => {
    for (let dy = 0; dy < PINE_H; dy++) {
      for (let dx = -1; dx <= PINE_W; dx++) {
        if (board.getOwner(tx + dx, ty + dy) === 'ledge') return true;
      }
    }
    return false;
  };

  // Pass 2a: Flush 2x3 Evergreen Pines directly anchoring any Route Box jumpable ledge outer flank
  for (let ty = 2; ty < H - 3; ty += 2) {
    for (let tx = 2; tx < W - 3; tx += 2) {
      if (!treeAnchorsLedge(tx, ty)) continue;
      if (!board.tryClaimTree(tx, ty, PINE_W, PINE_H)) continue;
      trees.push({ x: tx, y: ty, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
    }
  }

  // Pass 2b: Organic brick-staggered 2x3 Pines across exterior wilderness (prevents robotic vertical columns — Rule 11)
  for (let ty = 2; ty < H - 3; ty += 2) {
    const rowShift = (ty / 2) % 2 === 0 ? 0 : 1;
    for (let tx = 2 + rowShift; tx < W - 3; tx += 2) {
      if (!board.tryClaimTree(tx, ty, PINE_W, PINE_H)) continue;
      trees.push({ x: tx, y: ty, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
    }
  }

  // Pass 3: Odd-offset 2x3 pine sweep catching any 2x2 pocket left between staggered 3x4 oaks
  for (let ty = 2; ty < H - 3; ty += 1) {
    for (let tx = 2; tx < W - 3; tx += 1) {
      if (!board.tryClaimTree(tx, ty, PINE_W, PINE_H)) continue;
      trees.push({ x: tx, y: ty, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
    }
  }

  trees.sort((a, b) => a.y - b.y || a.x - b.x);
  return trees;
}

function buildTransitableGrid(board: WorldOccupancyBoard): boolean[][] {
  return Array.from({ length: board.height }, (_, y) =>
    Array.from({ length: board.width }, (_, x) => {
      const owner = board.getOwner(x, y);
      if (
        owner === 'beach' ||
        owner === 'road' ||
        owner === 'plaza' ||
        owner === 'bridge' ||
        owner === 'doorstep' ||
        owner === 'tall_grass' ||
        owner === 'ledge' ||
        owner === 'flower' ||
        owner === 'mountain_stair'
      ) {
        return true;
      }
      return (
        (owner === 'grass_open' || owner === 'mountain_floor') && board.getZone(x, y) !== 'none'
      );
    })
  );
}

const PARCEL_OPEN_GRASS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>(['grass_open']);
const HM_FLANK_ROCK_FILE = 'poke_rock_boulder_mossy_1.png' as const;

function isSafeHmRoadblockRoute(
  bp: ParcelRegionBlueprint,
  alreadyBlockedRouteIds: ReadonlySet<string>,
  candidate: ParcelRegionBlueprint['routes'][number],
  requiredBadge: 2 | 4
): boolean {
  // Cave / tunnel approach trails (fromId === toId) are natural HM Strength / Cut chokepoints (never softlock cities!)
  if (candidate.fromId === candidate.toId) return true;

  const mainlandCities = bp.cities.filter((c) => !c.isSurfOnly);
  if (mainlandCities.length < 2) return false;

  const adj = new Map<string, string[]>();
  for (const c of mainlandCities) adj.set(c.id, []);
  for (const r of bp.routes) {
    if (r.fromId === r.toId) continue;
    if (r.id === candidate.id || alreadyBlockedRouteIds.has(r.id)) continue;
    adj.get(r.fromId)?.push(r.toId);
    adj.get(r.toId)?.push(r.fromId);
  }

  const starterId =
    mainlandCities.find((c) => c.id === 'town_starter')?.id ?? mainlandCities[0]!.id;
  const visited = new Set<string>([starterId]);
  const queue = [starterId];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }

  // Case 1: Pure cycle shortcut — ALL mainland cities stay reachable without HMs!
  if (visited.size === mainlandCities.length) return true;

  // Case 2: Authentic mid/late-game progression gate (e.g. Route 9 Cut or Victory Road / League Strength):
  // Never block Starter Town, Harbor Port, or early-game towns (progressionIndex <= 3), and keep >= 4 cities open!
  const minEarlyOpen = Math.min(4, Math.max(2, Math.floor(mainlandCities.length / 2)));
  if (visited.size < minEarlyOpen) return false;
  const minGatedProgression = requiredBadge === 4 ? 4 : 3;
  for (const city of mainlandCities) {
    if (visited.has(city.id)) continue;
    if (city.id === 'town_starter' || city.id === 'town_harbor') return false;
    if (city.id !== 'pokemon_league' && city.progressionIndex < minGatedProgression) return false;
  }
  return true;
}

function isPinePocketOpenOutsideZones(board: WorldOccupancyBoard, tx: number, ty: number): boolean {
  if (tx < 2 || ty < 2 || tx + 2 > board.width - 2 || ty + 3 > board.height - 2) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      if (
        board.getZone(tx + dx, ty + dy) !== 'none' ||
        board.getOwner(tx + dx, ty + dy) !== 'grass_open'
      ) {
        return false;
      }
    }
  }
  return true;
}

function isOuterWallHermeticAt(board: WorldOccupancyBoard, x: number, y: number): boolean {
  const owner = board.getOwner(x, y);
  if (owner === 'mountain_cliff' || owner === 'ocean' || owner === 'forest_tree') return true;
  if (board.getZone(x, y) !== 'none' || owner !== 'grass_open') return false;
  // Pass 2 & Pass 3 of fillWildernessWithEcologicalForest seal any 2x3 grass pocket in zone === 'none'
  for (const tx of [x, x - 1]) {
    for (const ty of [y, y - 1]) {
      if (isPinePocketOpenOutsideZones(board, tx, ty)) return true;
    }
  }
  return false;
}

function isCellInsideOtherRouteSegment(
  routes: readonly ParcelRegionBlueprint['routes'][number][],
  currentRouteId: string,
  x: number,
  y: number
): boolean {
  for (const r of routes) {
    if (r.id === currentRouteId) continue;
    for (const seg of r.segments) {
      if (x >= seg.x - 1 && x < seg.x + seg.w + 1 && y >= seg.y - 1 && y < seg.y + seg.h + 1) {
        return true;
      }
    }
  }
  return false;
}

interface RouteHmRoadblockInput {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly bp: ParcelRegionBlueprint;
  readonly routeId: string;
  readonly seg: RectBox;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly wantStrength: boolean;
  readonly obstacleId: string;
  readonly rng: () => number;
  readonly internalTrees: TreePlacement[];
  readonly progressionObstacles: ProgressionObstacle[];
}

function buildHmObstacleRecord(
  continent: ContinentMapResult,
  x: number,
  y: number,
  wantStrength: boolean,
  obstacleId: string,
  rng: () => number,
  flankingProps: readonly ProgressionObstacleFlank[]
): ProgressionObstacle {
  if (wantStrength) {
    const isGrayZone = continent.cells[y]?.[x]?.mountainPalette === 'gray' || rng() > 0.65;
    return {
      id: obstacleId,
      type: 'strength_boulder',
      x,
      y,
      width: 1,
      height: 1,
      prefabFile: isGrayZone ? 'poke_cave_boulder_rock.png' : 'poke_rock_boulder_brown_large.png',
      requiredGymBadge: 4,
      flankingProps
    };
  }
  return {
    id: obstacleId,
    type: 'cut_tree',
    x,
    y,
    width: 1,
    height: 1,
    prefabFile: 'poke_tree_cuttable.png',
    requiredGymBadge: 2,
    flankingProps
  };
}

function tryStampVerticalHmRoadblock(input: RouteHmRoadblockInput): boolean {
  const {
    board,
    continent,
    bp,
    routeId,
    seg,
    pathGrid,
    wantStrength,
    obstacleId,
    rng,
    internalTrees,
    progressionObstacles
  } = input;
  if (seg.h < PARCEL_ENGINE_TUNING.hmMinLongSpan || seg.w < PARCEL_ENGINE_TUNING.hmMinShortSpan) {
    return false;
  }

  const midY = Math.floor(seg.y + seg.h / 2);
  const candidateRows: number[] = [];
  for (let offset = 0; offset <= Math.floor(seg.h / 2) - 2; offset++) {
    candidateRows.push(midY + offset);
    if (offset > 0) candidateRows.push(midY - offset);
  }

  for (const ly of candidateRows) {
    if (ly < seg.y + 2 || ly > seg.y + seg.h - 3) continue;
    if (
      !isOuterWallHermeticAt(board, seg.x - 1, ly) ||
      !isOuterWallHermeticAt(board, seg.x + seg.w, ly)
    ) {
      continue;
    }

    // Locate the single 2-tile-wide road span crossing row ly cleanly (straight north & south!)
    const roadXs: number[] = [];
    let rowValid = true;
    for (let x = seg.x; x < seg.x + seg.w; x++) {
      if (pathGrid[ly]?.[x]) {
        if (board.getOwner(x, ly) !== 'road') {
          rowValid = false;
          break;
        }
        roadXs.push(x);
      } else if (board.getOwner(x, ly) !== 'grass_open') {
        rowValid = false;
        break;
      }
    }
    if (!rowValid || roadXs.length !== 2 || roadXs[1]! !== roadXs[0]! + 1) continue;
    const roadX = roadXs[0]!;
    if (
      isCellInsideOtherRouteSegment(bp.routes, routeId, roadX, ly) ||
      isCellInsideOtherRouteSegment(bp.routes, routeId, roadX + 1, ly)
    ) {
      continue;
    }
    // Ensure straight walkable approach above (ly-1) and below (ly+1) AND clear canopy clearance in flanks
    // (avoids road bends in ly-2 that would block pine placement and cause long flat boulder rows!)
    if (
      !pathGrid[ly - 1]?.[roadX] ||
      !pathGrid[ly + 1]?.[roadX] ||
      board.getOwner(roadX, ly - 1) !== 'road' ||
      board.getOwner(roadX, ly + 1) !== 'road'
    ) {
      continue;
    }
    let flanksClearForPines = true;
    for (let fx = seg.x; fx < seg.x + seg.w && flanksClearForPines; fx++) {
      if (fx === roadX || fx === roadX + 1) continue;
      if (
        board.getOwner(fx, ly - 2) !== 'grass_open' ||
        board.getOwner(fx, ly - 1) !== 'grass_open'
      ) {
        flanksClearForPines = false;
      }
    }
    if (!flanksClearForPines) continue;

    const flankingProps: ProgressionObstacleFlank[] = [];
    // Seal left flank (seg.x .. roadX - 1) with flush 2x3 pines first, then <= 1 rock on any odd 1-tile gap
    let x = seg.x;
    while (x + 1 < roadX) {
      if (board.tryClaimInternalTree(x, ly - 1, PINE_W, PINE_H)) {
        internalTrees.push({ x, y: ly - 1, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
        x += 2;
      } else {
        break;
      }
    }
    while (x < roadX) {
      board.setOwner(x, ly, 'prop');
      flankingProps.push({ x, y: ly, prefabFile: HM_FLANK_ROCK_FILE });
      x += 1;
    }
    // Seal right flank (roadX + 2 .. seg.x + seg.w - 1) from outer edge inward with 2x3 pines, then <= 1 rock gap
    let rx = seg.x + seg.w - 2;
    while (rx >= roadX + 2) {
      if (board.tryClaimInternalTree(rx, ly - 1, PINE_W, PINE_H)) {
        internalTrees.push({
          x: rx,
          y: ly - 1,
          width: PINE_W,
          height: PINE_H,
          prefabFile: PINE_FILE
        });
        rx -= 2;
      } else {
        break;
      }
    }
    for (let gx = roadX + 2; gx <= rx + 1; gx++) {
      if (board.getOwner(gx, ly) === 'grass_open') {
        board.setOwner(gx, ly, 'prop');
        flankingProps.push({ x: gx, y: ly, prefabFile: HM_FLANK_ROCK_FILE });
      }
    }

    // Narrow the 2-tile road to a 1-tile HM choke point: rock on roadX+1, Cut Tree / Strength Boulder on roadX!
    board.setOwner(roadX + 1, ly, 'prop');
    flankingProps.push({ x: roadX + 1, y: ly, prefabFile: HM_FLANK_ROCK_FILE });
    board.setOwner(roadX, ly, 'prop');
    progressionObstacles.push(
      buildHmObstacleRecord(continent, roadX, ly, wantStrength, obstacleId, rng, flankingProps)
    );
    return true;
  }
  return false;
}

function tryStampHorizontalHmRoadblock(input: RouteHmRoadblockInput): boolean {
  const {
    board,
    continent,
    bp,
    routeId,
    seg,
    pathGrid,
    wantStrength,
    obstacleId,
    rng,
    internalTrees,
    progressionObstacles
  } = input;
  if (seg.w < PARCEL_ENGINE_TUNING.hmMinLongSpan || seg.h < PARCEL_ENGINE_TUNING.hmMinShortSpan) {
    return false;
  }

  const midX = Math.floor(seg.x + seg.w / 2);
  const candidateCols: number[] = [];
  for (let offset = 0; offset <= Math.floor(seg.w / 2) - 2; offset++) {
    candidateCols.push(midX + offset);
    if (offset > 0) candidateCols.push(midX - offset);
  }

  for (const lx of candidateCols) {
    if (lx < seg.x + 2 || lx > seg.x + seg.w - 3) continue;
    const southOuterDirect = isOuterWallHermeticAt(board, lx, seg.y + seg.h);
    const southOuterOneStep =
      !southOuterDirect &&
      board.getOwner(lx, seg.y + seg.h) === 'grass_open' &&
      isOuterWallHermeticAt(board, lx, seg.y + seg.h + 1);
    if (!isOuterWallHermeticAt(board, lx, seg.y - 1) || (!southOuterDirect && !southOuterOneStep)) {
      continue;
    }

    const roadYs: number[] = [];
    let colValid = true;
    for (let y = seg.y; y < seg.y + seg.h; y++) {
      if (pathGrid[y]?.[lx]) {
        if (board.getOwner(lx, y) !== 'road') {
          colValid = false;
          break;
        }
        roadYs.push(y);
      } else if (board.getOwner(lx, y) !== 'grass_open') {
        colValid = false;
        break;
      }
    }
    if (!colValid || roadYs.length !== 2 || roadYs[1]! !== roadYs[0]! + 1) continue;
    const roadY = roadYs[0]!;
    if (
      isCellInsideOtherRouteSegment(bp.routes, routeId, lx, roadY) ||
      isCellInsideOtherRouteSegment(bp.routes, routeId, lx, roadY + 1)
    ) {
      continue;
    }
    if (
      !pathGrid[roadY]?.[lx - 1] ||
      !pathGrid[roadY]?.[lx + 1] ||
      board.getOwner(lx - 1, roadY) !== 'road' ||
      board.getOwner(lx + 1, roadY) !== 'road'
    ) {
      continue;
    }

    const flankingProps: ProgressionObstacleFlank[] = [];
    // Seal north flank (seg.y .. roadY - 1) with 2x3 pines first, then <= 1 rock on any 1-tile gap
    let ny = seg.y;
    while (ny + 1 < roadY) {
      if (board.tryClaimInternalTree(lx, ny, PINE_W, PINE_H)) {
        internalTrees.push({ x: lx, y: ny, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
        ny += 2;
      } else {
        break;
      }
    }
    while (ny < roadY) {
      if (board.getOwner(lx, ny) === 'grass_open') {
        board.setOwner(lx, ny, 'prop');
        flankingProps.push({ x: lx, y: ny, prefabFile: HM_FLANK_ROCK_FILE });
      }
      ny += 1;
    }
    // Seal south flank (roadY + 2 .. seg.y + seg.h - 1) from OUTER south edge UPWARD with 2x3 pines FIRST
    // so canopy overhang (dy=-1) never gets blocked by a premature boulder at roadY+2!
    let sy = seg.y + seg.h - 2;
    while (sy >= roadY + 3) {
      if (board.tryClaimInternalTree(lx, sy, PINE_W, PINE_H)) {
        internalTrees.push({ x: lx, y: sy, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
        sy -= 2;
      } else {
        break;
      }
    }
    for (let gy = roadY + 2; gy <= sy + 1; gy++) {
      if (gy < seg.y + seg.h && board.getOwner(lx, gy) === 'grass_open') {
        board.setOwner(lx, gy, 'prop');
        flankingProps.push({ x: lx, y: gy, prefabFile: HM_FLANK_ROCK_FILE });
      }
    }
    if (southOuterOneStep) {
      board.setOwner(lx, seg.y + seg.h, 'prop');
      flankingProps.push({ x: lx, y: seg.y + seg.h, prefabFile: HM_FLANK_ROCK_FILE });
    }

    board.setOwner(lx, roadY + 1, 'prop');
    flankingProps.push({ x: lx, y: roadY + 1, prefabFile: HM_FLANK_ROCK_FILE });
    board.setOwner(lx, roadY, 'prop');
    progressionObstacles.push(
      buildHmObstacleRecord(continent, lx, roadY, wantStrength, obstacleId, rng, flankingProps)
    );
    return true;
  }
  return false;
}

/**
 * Step 3b: Stamps real wall-to-wall HM Progression Roadblocks on regional cycle shortcut routes
 * (MO01 Cut trees & MO04 Strength boulders physically blocking real route corridors — 0 softlocks, 0 empty pens!)
 * and clean Route Micro-Vignettes (Berry Seedling Gardens & Explorer Camps — 0 broken sprites!).
 */
function placeParcelObstaclesAndVignettes(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  bp: ParcelRegionBlueprint,
  pathGrid: readonly (readonly boolean[])[],
  gatedRouteNumbers: ReadonlySet<number>,
  internalTrees: TreePlacement[],
  rng: () => number
): {
  readonly progressionObstacles: readonly ProgressionObstacle[];
  readonly microVignettes: readonly MicroVignette[];
} {
  const progressionObstacles: ProgressionObstacle[] = [];
  const microVignettes: MicroVignette[] = [];
  const isXLarge400 = bp.width >= PARCEL_ENGINE_TUNING.xlargeMapSize;
  const isLarge256 = bp.width >= PARCEL_ENGINE_TUNING.largeMapSize;
  const maxCut = isXLarge400 ? 3 : isLarge256 ? 2 : 1;
  const maxStrength = isXLarge400 ? 3 : isLarge256 ? 2 : 1;
  const maxVignettes = isXLarge400
    ? PARCEL_ENGINE_TUNING.xlargeVignetteMax
    : isLarge256
      ? PARCEL_ENGINE_TUNING.largeVignetteMax
      : 2;

  const isOffRoadRouteAlcove = (cx: number, cy: number, w: number, h: number): boolean => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = cx + dx;
        const ty = cy + dy;
        if (board.getZone(tx, ty) !== 'route_box') return false;
        const owner = board.getOwner(tx, ty);
        if (owner !== 'grass_open') return false;
      }
    }
    // Guarantee >= 1-tile clear grass halo from any road/bridge/doorstep/building/cliff so NEVER blocks progression!
    for (let dy = -1; dy <= h; dy++) {
      for (let dx = -1; dx <= w; dx++) {
        const owner = board.getOwner(cx + dx, cy + dy);
        if (
          owner === 'road' ||
          owner === 'bridge' ||
          owner === 'building' ||
          owner === 'doorstep' ||
          owner === 'mountain_stair'
        ) {
          return false;
        }
      }
    }
    return true;
  };

  let cutCount = 0;
  let strengthCount = 0;
  const hmBlockedRouteIds = new Set<string>();

  // Sort candidate routes: cycle shortcuts & late-game / League routes first, cave foothills last
  const orderedHmCandidates = [...bp.routes].sort((a, b) => {
    const aCave = a.fromId === a.toId ? 1 : 0;
    const bCave = b.fromId === b.toId ? 1 : 0;
    if (aCave !== bCave) return aCave - bCave;
    const aLeague = a.fromId === 'pokemon_league' || a.toId === 'pokemon_league' ? 0 : 1;
    const bLeague = b.fromId === 'pokemon_league' || b.toId === 'pokemon_league' ? 0 : 1;
    return aLeague - bLeague;
  });

  // Pass 1: Place REAL wall-to-wall HM Roadblocks (Cut Tree / Strength Boulder) on progression & shortcut routes!
  for (const rSpec of orderedHmCandidates) {
    if (cutCount >= maxCut && strengthCount >= maxStrength) break;
    if (gatedRouteNumbers.has(rSpec.routeNumber) || rSpec.coastalBridge !== undefined) continue;

    const isLeagueRoute = rSpec.fromId === 'pokemon_league' || rSpec.toId === 'pokemon_league';
    const isLeagueOrMountain =
      isLeagueRoute ||
      rSpec.fromId === rSpec.toId ||
      rSpec.personality === 'mountain_pass' ||
      rSpec.personality === 'cascading_ledges';
    const needFirstCut = cutCount === 0 && strengthCount >= 1 && !isLeagueRoute;
    const wantStrength =
      !needFirstCut &&
      strengthCount < maxStrength &&
      (isLeagueOrMountain || cutCount > strengthCount);
    const wantCut = !wantStrength && cutCount < maxCut;
    if (!wantCut && !wantStrength) continue;

    const reqBadge: 2 | 4 = wantStrength ? 4 : 2;
    if (!isSafeHmRoadblockRoute(bp, hmBlockedRouteIds, rSpec, reqBadge)) continue;

    const obstacleId = wantStrength ? `hm_strength_${strengthCount + 1}` : `hm_cut_${cutCount + 1}`;
    for (const candSeg of rSpec.segments) {
      const roadblockInput: RouteHmRoadblockInput = {
        board,
        continent,
        bp,
        routeId: rSpec.id,
        seg: candSeg,
        pathGrid,
        wantStrength,
        obstacleId,
        rng,
        internalTrees,
        progressionObstacles
      };
      const isHorizontalSeg = candSeg.w >= candSeg.h;
      const placed = isHorizontalSeg
        ? tryStampHorizontalHmRoadblock(roadblockInput) ||
          tryStampVerticalHmRoadblock(roadblockInput)
        : tryStampVerticalHmRoadblock(roadblockInput) ||
          tryStampHorizontalHmRoadblock(roadblockInput);
      if (placed) {
        hmBlockedRouteIds.add(rSpec.id);
        if (wantStrength) strengthCount++;
        else cutCount++;
        break;
      }
    }
  }

  const tryPlaceRouteVignetteAt = (x: number, y: number, isBerry: boolean): boolean => {
    const props: VignetteProp[] = [];
    if (isBerry) {
      if (
        !board.tryClaimProp(x + 1, y + 1, 2, 1, 0, 'prop', PARCEL_OPEN_GRASS) ||
        !board.tryClaimProp(x + 1, y + 2, 2, 1, 0, 'prop', PARCEL_OPEN_GRASS)
      ) {
        return false;
      }
      props.push(
        {
          type: 'crate_double',
          x: x + 1,
          y: y + 1,
          prefabFile: 'poke_port_cargo_crates_double.png'
        },
        {
          type: 'crate_double',
          x: x + 1,
          y: y + 2,
          prefabFile: 'poke_port_cargo_crates_double.png'
        }
      );
      if (board.tryClaimProp(x, y + 1, 1, 1, 0, 'flower', PARCEL_OPEN_GRASS)) {
        props.push({ type: 'flower', x, y: y + 1, prefabFile: 'poke_flower_pot_circular.png' });
      }
      if (board.tryClaimProp(x + 3, y + 1, 1, 1, 0, 'flower', PARCEL_OPEN_GRASS)) {
        props.push({ type: 'bush', x: x + 3, y: y + 1, prefabFile: 'poke_tree_sapling.png' });
      }
      if (board.tryClaimProp(x + 3, y + 2, 1, 1, 0, 'prop', PARCEL_OPEN_GRASS)) {
        props.push({
          type: 'signpost',
          x: x + 3,
          y: y + 2,
          prefabFile: 'poke_trainer_tips_sign.png'
        });
      }
      if (board.tryClaimProp(x, y + 2, 1, 1, 0, 'flower', PARCEL_OPEN_GRASS)) {
        props.push({ type: 'flower', x, y: y + 2, prefabFile: 'poke_flowers_red.png' });
      }
      for (let dy = 0; dy < 3; dy++) {
        for (let dx = 0; dx < 4; dx++) {
          if (board.getOwner(x + dx, y + dy) === 'grass_open') {
            board.setOwner(x + dx, y + dy, 'doorstep');
          }
        }
      }
      microVignettes.push({
        id: `parcel_vignette_${microVignettes.length + 1}`,
        kind: 'berry_orchard',
        bounds: { x, y, w: 4, h: 3 },
        props
      });
      return true;
    }

    if (
      !board.tryClaimProp(x + 1, y + 1, 1, 1, 0, 'prop', PARCEL_OPEN_GRASS) ||
      !board.tryClaimProp(x + 2, y + 1, 1, 1, 0, 'prop', PARCEL_OPEN_GRASS) ||
      !board.tryClaimProp(x + 1, y + 2, 2, 1, 0, 'prop', PARCEL_OPEN_GRASS)
    ) {
      return false;
    }
    props.push(
      { type: 'crate', x: x + 1, y: y + 1, prefabFile: 'poke_crate_wood_single.png' },
      { type: 'crate', x: x + 2, y: y + 1, prefabFile: 'poke_crate_wood_lidded.png' },
      { type: 'bench', x: x + 1, y: y + 2, prefabFile: 'poke_bench.png' }
    );
    if (board.tryClaimProp(x + 3, y + 2, 1, 1, 0, 'prop', PARCEL_OPEN_GRASS)) {
      props.push({
        type: 'signpost',
        x: x + 3,
        y: y + 2,
        prefabFile: 'poke_trainer_tips_sign.png'
      });
    }
    if (board.tryClaimProp(x, y + 2, 1, 1, 0, 'flower', PARCEL_OPEN_GRASS)) {
      props.push({ type: 'flower', x, y: y + 2, prefabFile: 'poke_flower_pot_circular.png' });
    }
    for (let dy = 0; dy < 3; dy++) {
      for (let dx = 0; dx < 4; dx++) {
        if (board.getOwner(x + dx, y + dy) === 'grass_open') {
          board.setOwner(x + dx, y + dy, 'doorstep');
        }
      }
    }
    microVignettes.push({
      id: `parcel_vignette_${microVignettes.length + 1}`,
      kind: 'explorer_camp',
      bounds: { x, y, w: 4, h: 3 },
      props
    });
    return true;
  };

  // Pass 2: Place clean scenic Route Micro-Vignettes (Berry Seedling Gardens & Explorer Rest Camps)
  for (const rSpec of bp.routes) {
    if (rSpec.fromId === rSpec.toId) continue; // keep cave foothills clean
    const seg = rSpec.segments[0];
    if (!seg) continue;

    // Try placing ONE clean vignette (Berry Seedling Garden OR Explorer Rest Camp) in a 4x3 clearing
    if (
      microVignettes.length >= maxVignettes ||
      seg.w < PARCEL_ENGINE_TUNING.vignetteMinSegW ||
      seg.h < 10
    ) {
      continue;
    }
    let placedVig = false;
    for (let y = seg.y + 2; y <= seg.y + seg.h - 5 && !placedVig; y += 2) {
      for (
        let x = seg.x + 2;
        x <= seg.x + seg.w - PARCEL_ENGINE_TUNING.vignetteScanRightPad && !placedVig;
        x += 2
      ) {
        if (!isOffRoadRouteAlcove(x, y, 4, 3)) continue;
        placedVig = tryPlaceRouteVignetteAt(x, y, microVignettes.length % 2 === 0);
      }
    }
  }

  return { progressionObstacles, microVignettes };
}

function findNearestNavigableOceanSeed(
  start: { readonly x: number; readonly y: number },
  isNavigableOcean: (x: number, y: number) => boolean
): { readonly x: number; readonly y: number } | null {
  if (isNavigableOcean(start.x, start.y)) return start;
  for (let r = 1; r <= PARCEL_ENGINE_TUNING.oceanSeedSearchMaxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (isNavigableOcean(start.x + dx, start.y + dy)) {
          return { x: start.x + dx, y: start.y + dy };
        }
      }
    }
  }
  return null;
}

/**
 * Traces a continuous navigable shallow-ocean Surf channel via BFS over open ocean water
 * from the Harbor Port exit to any Badge 5+ Surf Island coast (North, South, East, or West).
 */
function traceOceanSurfWaypoints(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  start: { readonly x: number; readonly y: number },
  islandBox: RectBox,
  W: number,
  H: number
): readonly { readonly x: number; readonly y: number }[] {
  const margin = 5;
  const isNavigableOcean = (x: number, y: number): boolean => {
    if (x < margin || x >= W - margin || y < margin || y >= H - margin) return false;
    if (bridgeGrid[y]?.[x]) return false;
    const t = terrainMatrix[y]?.[x];
    return t === 'water' || t === 'water_deep';
  };

  const oceanSeed = findNearestNavigableOceanSeed(start, isNavigableOcean);
  if (!oceanSeed) return [];

  const targetMinX = islandBox.x - 7;
  const targetMaxX = islandBox.x + islandBox.w + 6;
  const targetMinY = islandBox.y - 7;
  const targetMaxY = islandBox.y + islandBox.h + 6;
  const isIslandCoastWater = (x: number, y: number): boolean => {
    if (x < targetMinX || x > targetMaxX || y < targetMinY || y > targetMaxY) return false;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nt = terrainMatrix[y + dy]?.[x + dx];
        if (nt === 'sand' || nt === 'grass') return true;
      }
    }
    return false;
  };

  const total = W * H;
  const parent = new Int32Array(total).fill(-1);
  const visited = new Uint8Array(total);
  const startIdx = oceanSeed.y * W + oceanSeed.x;
  visited[startIdx] = 1;
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  queue[tail++] = startIdx;

  let goalIdx = -1;
  const dirs = [1, -1, W, -W] as const;
  while (head < tail) {
    const cur = queue[head++]!;
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    if (cur !== startIdx && isIslandCoastWater(cx, cy)) {
      goalIdx = cur;
      break;
    }
    for (const d of dirs) {
      const next = cur + d;
      if (next < 0 || next >= total || visited[next]) continue;
      const nx = next % W;
      const ny = Math.floor(next / W);
      if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) continue;
      if (!isNavigableOcean(nx, ny)) continue;
      visited[next] = 1;
      parent[next] = cur;
      queue[tail++] = next;
    }
  }

  if (goalIdx === -1) return [];
  const fullPath: { readonly x: number; readonly y: number }[] = [];
  for (let cur = goalIdx; cur !== -1; cur = parent[cur]!) {
    fullPath.push({ x: cur % W, y: Math.floor(cur / W) });
  }
  fullPath.reverse();

  const sampled: { readonly x: number; readonly y: number }[] = [];
  for (let i = 0; i < fullPath.length; i += 3) {
    sampled.push(fullPath[i]!);
  }
  const last = fullPath[fullPath.length - 1];
  if (last && sampled[sampled.length - 1] !== last) {
    sampled.push(last);
  }
  return sampled;
}

function sanitizeBridgeSliversOnce(
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  bridgeGrid: boolean[][],
  continent: ContinentMapResult,
  portDockBridgeKeys: ReadonlySet<string>,
  silenceBridgeKeys: Set<string>
): boolean {
  const { width: W, height: H, terrainMatrix } = continent;
  const isWater = (x: number, y: number): boolean => {
    const t = terrainMatrix[y]?.[x];
    return t === 'water' || t === 'water_deep';
  };
  const bridgeLookup = {
    isBridge: (x: number, y: number): boolean => Boolean(bridgeGrid[y]?.[x]),
    isWater: (x: number, y: number): boolean => x < 0 || x >= W || y < 0 || y >= H || isWater(x, y)
  };
  const tryExtendBridge = (x: number, y: number, isSilence: boolean): boolean => {
    if (x <= 1 || x >= W - 2 || y <= 1 || y >= H - 2) return false;
    if (bridgeGrid[y]?.[x] || !isWater(x, y)) return false;
    bridgeGrid[y]![x] = true;
    pathGrid[y]![x] = true;
    board.setOwner(x, y, 'bridge');
    if (isSilence) silenceBridgeKeys.add(`${x}_${y}`);
    return true;
  };

  let changed = false;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (!bridgeGrid[y]?.[x] || !isWater(x, y)) continue;
      if (portDockBridgeKeys.has(`${x}_${y}`)) continue;
      const bN = Boolean(bridgeGrid[y - 1]?.[x]);
      const bS = Boolean(bridgeGrid[y + 1]?.[x]);
      const bW = Boolean(bridgeGrid[y]?.[x - 1]);
      const bE = Boolean(bridgeGrid[y]?.[x + 1]);
      if ((bN || bS) && (bW || bE)) continue;
      if (isValidFishingBalcony(bridgeLookup, x, y)) continue;
      const isSilence = silenceBridgeKeys.has(`${x}_${y}`);
      const extended =
        (!bN &&
          !bS &&
          (tryExtendBridge(x, y - 1, isSilence) || tryExtendBridge(x, y + 1, isSilence))) ||
        (!bW &&
          !bE &&
          (tryExtendBridge(x - 1, y, isSilence) || tryExtendBridge(x + 1, y, isSilence)));
      if (extended) {
        changed = true;
        continue;
      }
      bridgeGrid[y]![x] = false;
      pathGrid[y]![x] = false;
      silenceBridgeKeys.delete(`${x}_${y}`);
      board.setOwner(x, y, 'ocean');
      changed = true;
    }
  }
  return changed;
}

function sanitizeDirtPathSliversOnce(
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  bridgeGrid: readonly (readonly boolean[])[],
  continent: ContinentMapResult,
  buildingMask: readonly (readonly boolean[])[],
  stairBottomSet: ReadonlySet<string>,
  clearedCells: Set<string>
): boolean {
  const { width: W, height: H, terrainMatrix, heightmap } = continent;
  const isDirtPath = (x: number, y: number): boolean => {
    if (x < 0 || x >= W || y < 0 || y >= H) return false;
    if (!pathGrid[y]?.[x] || bridgeGrid[y]?.[x] || buildingMask[y]?.[x]) return false;
    if (terrainMatrix[y]?.[x] !== 'grass') return false;
    return !isBlockedPathElevationCell(heightmap, stairBottomSet, x, y);
  };
  const isNeighborConnectedPath = (x: number, y: number): boolean => {
    if (x < 0 || x >= W || y < 0 || y >= H) return false;
    if (bridgeGrid[y]?.[x]) return true;
    if (buildingMask[y]?.[x]) return false;
    return isDirtPath(x, y);
  };
  const tryWiden = (x: number, y: number): boolean => {
    if (x <= 1 || x >= W - 2 || y <= 1 || y >= H - 2) return false;
    if (clearedCells.has(`${x}_${y}`)) return false;
    if (
      pathGrid[y]?.[x] ||
      bridgeGrid[y]?.[x] ||
      buildingMask[y]?.[x] ||
      board.getZone(x, y) === 'none'
    ) {
      return false;
    }
    if (terrainMatrix[y]?.[x] !== 'grass') return false;
    if (isBlockedPathElevationCell(heightmap, stairBottomSet, x, y)) return false;
    if (board.getOwner(x, y) !== 'grass_open') return false;
    pathGrid[y]![x] = true;
    board.setOwner(x, y, 'road');
    return true;
  };
  const clearCell = (x: number, y: number): void => {
    pathGrid[y]![x] = false;
    clearedCells.add(`${x}_${y}`);
    if (board.getOwner(x, y) === 'road') board.setOwner(x, y, 'grass_open');
  };

  let changed = false;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (!pathGrid[y]?.[x] || bridgeGrid[y]?.[x] || buildingMask[y]?.[x]) continue;
      if (!isDirtPath(x, y)) {
        clearCell(x, y);
        changed = true;
        continue;
      }
      const n = isNeighborConnectedPath(x, y - 1);
      const s = isNeighborConnectedPath(x, y + 1);
      const w = isNeighborConnectedPath(x - 1, y);
      const e = isNeighborConnectedPath(x + 1, y);
      const isVertSliver = !w && !e;
      const isHorizSliver = !n && !s;
      const widenedSliver =
        (isVertSliver && (tryWiden(x - 1, y) || tryWiden(x + 1, y))) ||
        (isHorizSliver && (tryWiden(x, y - 1) || tryWiden(x, y + 1)));
      if (widenedSliver) {
        changed = true;
        continue;
      }
      const nw = isNeighborConnectedPath(x - 1, y - 1);
      const ne = isNeighborConnectedPath(x + 1, y - 1);
      const sw = isNeighborConnectedPath(x - 1, y + 1);
      const se = isNeighborConnectedPath(x + 1, y + 1);
      const isEdge = !n || !s || !w || !e;
      const missingDiags =
        (n && w && !nw ? 1 : 0) +
        (n && e && !ne ? 1 : 0) +
        (s && w && !sw ? 1 : 0) +
        (s && e && !se ? 1 : 0);
      const droppedInner = (isEdge && missingDiags >= 1) || missingDiags >= 2;
      const filledCorner =
        droppedInner &&
        ((n && w && !nw && tryWiden(x - 1, y - 1)) ||
          (n && e && !ne && tryWiden(x + 1, y - 1)) ||
          (s && w && !sw && tryWiden(x - 1, y + 1)) ||
          (s && e && !se && tryWiden(x + 1, y + 1)));
      if (filledCorner) {
        changed = true;
        continue;
      }
      const pinch = (se && !e && !s) || (sw && !w && !s) || (nw && !w && !n) || (ne && !e && !n);
      if (isVertSliver || isHorizSliver || pinch || droppedInner) {
        clearCell(x, y);
        changed = true;
      }
    }
  }
  return changed;
}

/**
 * Repairs any 1-cell bridge stub or dirt path sliver/S-bend pinch caused when a route grazes water/cliffs.
 */
function sanitizePathGridSlivers(
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  bridgeGrid: boolean[][],
  continent: ContinentMapResult,
  portDockBridgeKeys: ReadonlySet<string>,
  silenceBridgeKeys: Set<string>,
  pois: readonly POINode[]
): void {
  const buildingMask = buildBuildingProtectionMask(continent.width, continent.height, pois);
  const stairBottomSet = new Set<string>();
  for (const st of continent.placedStairs) {
    stairBottomSet.add(`${st.x}_${st.y + 1}`);
    stairBottomSet.add(`${st.x + 1}_${st.y + 1}`);
  }
  for (let pass = 0; pass < PARCEL_ENGINE_TUNING.sanitizerMaxPasses; pass++) {
    if (
      !sanitizeBridgeSliversOnce(
        board,
        pathGrid,
        bridgeGrid,
        continent,
        portDockBridgeKeys,
        silenceBridgeKeys
      )
    ) {
      break;
    }
  }
  const clearedCells = new Set<string>();
  for (let pass = 0; pass < PARCEL_ENGINE_TUNING.sanitizerMaxPasses; pass++) {
    if (
      !sanitizeDirtPathSliversOnce(
        board,
        pathGrid,
        bridgeGrid,
        continent,
        buildingMask,
        stairBottomSet,
        clearedCells
      )
    ) {
      break;
    }
  }
}

const SEAGALLOP_SHIP_W = 5 as const;
const SEAGALLOP_SHIP_H = 3 as const;

function tryAnchorHarborSeagallopShip(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  portDockOrigin: { readonly x: number; readonly y: number },
  W: number,
  H: number,
  shipOccupiedKeys: Set<string>,
  surfWaypoints: { readonly x: number; readonly y: number }[],
  microVignettes: MicroVignette[]
): void {
  const candidates: readonly { readonly x: number; readonly y: number; readonly file: string }[] = [
    {
      x: portDockOrigin.x + 8,
      y: portDockOrigin.y + 7,
      file: 'poke_ship_seagallop_east.png'
    },
    {
      x: portDockOrigin.x - 6,
      y: portDockOrigin.y + 7,
      file: 'poke_ship_seagallop_west.png'
    },
    {
      x: portDockOrigin.x + 9,
      y: portDockOrigin.y + 9,
      file: 'poke_ship_seagallop_east.png'
    },
    {
      x: portDockOrigin.x - 7,
      y: portDockOrigin.y + 9,
      file: 'poke_ship_seagallop_west.png'
    }
  ];

  for (const cand of candidates) {
    if (
      cand.x < 4 ||
      cand.x + SEAGALLOP_SHIP_W >= W - 4 ||
      cand.y < 4 ||
      cand.y + SEAGALLOP_SHIP_H >= H - 4
    ) {
      continue;
    }
    let allOpenWater = true;
    for (let dy = -1; dy <= SEAGALLOP_SHIP_H && allOpenWater; dy++) {
      for (let dx = -1; dx <= SEAGALLOP_SHIP_W; dx++) {
        const cx = cand.x + dx;
        const cy = cand.y + dy;
        const t = terrainMatrix[cy]?.[cx];
        if ((t !== 'water' && t !== 'water_deep') || bridgeGrid[cy]?.[cx]) {
          allOpenWater = false;
          break;
        }
      }
    }
    if (!allOpenWater) continue;

    for (let dy = -1; dy <= SEAGALLOP_SHIP_H; dy++) {
      for (let dx = -1; dx <= SEAGALLOP_SHIP_W; dx++) {
        shipOccupiedKeys.add(`${cand.x + dx}_${cand.y + dy}`);
      }
    }
    surfWaypoints.push({ x: cand.x + 2, y: cand.y + 1 });
    microVignettes.push({
      id: 'harbor_seagallop_catamaran',
      kind: 'explorer_camp',
      bounds: { x: cand.x, y: cand.y, w: SEAGALLOP_SHIP_W, h: SEAGALLOP_SHIP_H },
      props: [{ type: 'ship', x: cand.x, y: cand.y, prefabFile: cand.file }]
    });
    return;
  }
}

/**
 * Generates a unique, non-repeating 128x128, 256x256, or 400x400 Parcel-First ("Cajas") regional map guaranteed to have:
 *   - Zero entity overlaps (single WorldOccupancyBoard)
 *   - Zero poke_bush_round.png border walls (flush 2x2 interlocking FireRed forest)
 *   - Zero autotile defects
 *   - 4 macro-region archetypes × horizontal mirroring × 3 League styles × 5 city street patterns × 7 route personalities
 */
export function generateParcelBoxWorld(
  options: ParcelBoxWorldOptions = {}
): RegionalGenerationPipelineResult {
  const size: ParcelBoxWorldSize = options.size ?? PARCEL_BOX_DEFAULT_SIZE;
  const W = size;
  const H = size;
  const seed = options.seed ?? 100;
  const rng = createParcelRng(seed * 3571 + 909);

  // Step 1: Resolve Seed-Driven Regional Climate Profile & Build Free-Form Blueprint
  const profile = resolveRegionalClimateProfile(seed, options);
  const bp = isFreeLayoutWorldSize(size)
    ? buildFreeParcelRegion({
        size,
        seed,
        explicitLeagueStyle: options.leagueStyle,
        params: options,
        precomputedProfile: profile
      })
    : buildParcelRegionBlueprint(W, H, seed, options.leagueStyle, options.archetype, {
        allowBridges: options.allowBridges,
        climateArchetype: options.climateArchetype
      });
  const coastalCityIds = new Set<DisplayText>();
  const cityById = new Map(bp.cities.map((c) => [c.id, c]));
  const maxCoastalBridgeBoxDist = 14;
  for (const c of bp.cities) {
    if (c.hasPort || c.isSurfOnly) coastalCityIds.add(c.id);
  }
  for (const r of bp.routes) {
    const wb = r.coastalBridge?.waterBox;
    if (!wb) continue;
    for (const endId of [r.fromId, r.toId]) {
      const city = cityById.get(endId);
      if (!city) continue;
      const dx = Math.max(0, city.box.x - (wb.x + wb.w), wb.x - (city.box.x + city.box.w));
      const dy = Math.max(0, city.box.y - (wb.y + wb.h), wb.y - (city.box.y + city.box.h));
      if (dx + dy <= maxCoastalBridgeBoxDist) {
        coastalCityIds.add(endId);
      }
    }
  }
  const cityAssignments = assignRegionalCityTypologies(
    bp.cities,
    createParcelRng(seed * 4129 + 17),
    coastalCityIds
  );
  const sculpted = sculptOrganicRegionTerrain(bp, profile, cityAssignments);
  const macroBiomes = buildMacroBiomeResult(
    sculpted.terrainMatrix,
    sculpted.heightmap,
    W,
    H,
    seed,
    bp
  );
  const clusterBiomeHintVal: MacroBiome =
    profile.mountainPaletteMode === 'mostly_gray'
      ? 'mint_highland'
      : profile.mountainPaletteMode === 'mostly_brown'
        ? 'arid_desert'
        : 'temperate_meadow';
  const clusterBiomeHint: MacroBiome[][] = Array.from({ length: H }, () =>
    Array<MacroBiome>(W).fill(clusterBiomeHintVal)
  );
  const geologicalClusters = clusterMountainMassifs({
    elevationMatrix: sculpted.heightmap,
    macroBiomeGrid: clusterBiomeHint,
    seed
  });
  const geo = compileGeologicalAutotiling(sculpted.terrainMatrix, sculpted.heightmap, macroBiomes, {
    seed,
    mountainPalette: 'brown',
    paletteMatrix: geologicalClusters.paletteMatrix,
    placedStairs: sculpted.placedStairs
  });

  const baseContinent: ContinentMapResult = {
    width: W,
    height: H,
    seed,
    terrainMatrix: geo.sanitizedWaterMatrix,
    heightmap: sculpted.heightmap,
    resolvedWater: geo.resolvedWater,
    resolvedMountain: geo.resolvedMountain,
    placedStairs: sculpted.placedStairs,
    cells: geo.cells,
    mountainPalette: 'brown',
    macroBiomes,
    resolvedMacroBiomes: geo.resolvedMacroBiomes,
    geologicalClusters
  };

  // Initialize Single Master Occupancy Board & register all City, Route & Port Zones
  const board = new WorldOccupancyBoard(W, H);
  hydrateBoardFromContinent(board, baseContinent);

  for (const city of bp.cities) {
    board.markZone(city.box, 'city_box');
  }
  for (const route of bp.routes) {
    for (const seg of route.segments) {
      board.markZone(seg, 'route_box');
    }
  }
  board.markZone(bp.portEsplanadeBox, 'port_box');

  const pathGrid: boolean[][] = Array.from({ length: H }, () => Array(W).fill(false));
  const bridgeGrid: boolean[][] = Array.from({ length: H }, () => Array(W).fill(false));
  const tallGrassGrid: boolean[][] = Array.from({ length: H }, () => Array(W).fill(false));
  const tallGrassPatches: TallGrassPatch[] = [];
  const wildernessProps: WildernessPropPlacement[] = [];
  const ledges: LedgeRun[] = [];
  const internalTrees: TreePlacement[] = [];

  // Step 2: Procedurally compose every City Parcel Box
  const pois: POINode[] = [];
  const regionalFlags: RegionalUniqueLandmarkFlags = {
    powerPlantPlaced: false,
    metropolisCounter: Math.floor(rng() * 4),
    townCounter: Math.floor(rng() * 3)
  };
  for (const cityBp of bp.cities) {
    const assignment = cityAssignments.get(cityBp.id)!;
    const composed = composeParcelCity({
      board,
      bp: cityBp,
      pathGrid,
      bridgeGrid,
      portDockOrigin: bp.portDockOrigin,
      rng,
      assignment,
      regionalFlags,
      urbanPond: sculpted.urbanPondsByCity.get(cityBp.id),
      profile
    });
    pois.push(composed.poi);
    internalTrees.push(...composed.internalTrees);
  }
  openSurfIslandBeachExits(board, bp.cities, baseContinent, pathGrid);

  // Harbor Port Dock landmark (canonical 7x6 Vermilion Gate) + seamless 3-cell wide south stone pier into open water
  const portDockPoi: POINode = {
    id: 'port_harbor_dock',
    name: 'Muelle del Puerto',
    type: 'port_dock',
    footprint: { width: 7, height: 6 },
    terrainPreference: 'coast_water',
    gridX: bp.portDockOrigin.x,
    gridY: bp.portDockOrigin.y,
    elevation: 0,
    facing: 'south'
  };
  pois.push(portDockPoi);

  // Real FireRed Mountain Cave Entrances (single scenic caves + paired Dual-Mouth Tunnel Caves!)
  const tunnelEdges: RouteEdge[] = [];
  const tunnelEntryByPair = new Map<DisplayText, SculptedCaveSite>();
  for (let i = 0; i < sculpted.caveSites.length; i++) {
    const site = sculpted.caveSites[i]!;
    const caveId = site.id ?? (`cave_mountain_${i + 1}` as DisplayText);
    pois.push({
      id: caveId,
      name: site.name,
      type: 'cave_entrance',
      footprint: { width: 1, height: 2 },
      terrainPreference: 'mountain_wall',
      gridX: site.x,
      gridY: site.y,
      elevation: 0,
      facing: 'south',
      transitPairId: site.transitPairId,
      isTransitCaveEntry: site.isTransitCaveEntry,
      isTransitCaveExit: site.isTransitCaveExit,
      transitTargetId: site.transitTargetId
    });
    if (site.transitPairId && site.isTransitCaveEntry) {
      tunnelEntryByPair.set(site.transitPairId, { ...site, id: caveId });
    } else if (site.transitPairId && site.isTransitCaveExit) {
      const entry = tunnelEntryByPair.get(site.transitPairId);
      if (entry?.id) {
        tunnelEdges.push({
          id: `edge_${site.transitPairId}` as DisplayText,
          fromNodeId: entry.id,
          toNodeId: caveId,
          routeType: 'mountain_pass',
          distance: Math.abs(site.x - entry.x) + Math.abs(site.y - entry.y),
          waypoints: [
            { x: entry.x, y: entry.y + 2 },
            { x: site.x, y: site.y + 2 }
          ],
          isTransitCaveWarp: true
        });
      }
    }
    // Reserve clean open grassy cave glade (for tunnel caves keep apron tight so central rock spur stays intact)
    const apronBox = site.transitPairId
      ? { x: site.x - 2, y: site.y + 1, w: 5, h: 4 }
      : { x: site.x - 3, y: site.y + 1, w: 9, h: 4 };
    board.markZone(apronBox, 'port_box');
  }

  // Reserve canonical 7x6 dock gate flanks while keeping the central 3-cell walkway (gx+2..gx+4, gy..gy+3) open
  for (let dy = 0; dy < PARCEL_ENGINE_TUNING.portDockH; dy++) {
    for (let dx = 0; dx < PARCEL_ENGINE_TUNING.portDockW; dx++) {
      const cx = bp.portDockOrigin.x + dx;
      const cy = bp.portDockOrigin.y + dy;
      if (dx >= 2 && dx <= 4 && dy <= 3) continue;
      board.setOwner(cx, cy, 'building');
    }
  }

  const portDockBridgeKeys = new Set<string>();
  for (
    let py = bp.portDockOrigin.y + PARCEL_ENGINE_TUNING.portDockH;
    py < bp.portDockOrigin.y + 10;
    py++
  ) {
    for (let px = bp.portDockOrigin.x + 2; px <= bp.portDockOrigin.x + 4; px++) {
      board.setOwner(px, py, 'bridge');
      bridgeGrid[py]![px] = true;
      pathGrid[py]![px] = true;
      portDockBridgeKeys.add(`${px}_${py}`);
    }
  }

  // Step 3: Stamp Organic Winding Route Paths, Long Silence Bridges, Route Gatehouses & Decorate by Personality
  const gatedRouteNumbers = new Set<number>(
    (bp.routeGates ?? []).map((g) => Number(g.id.replace('gate_route_', '')))
  );
  const silenceBridgeKeys = new Set<string>();
  const edges: RouteEdge[] = [...tunnelEdges];
  for (const rSpec of bp.routes) {
    const actualWaypoints = stampParcelRoutePath(
      board,
      rSpec,
      pathGrid,
      bridgeGrid,
      baseContinent.terrainMatrix,
      rng,
      gatedRouteNumbers.has(rSpec.routeNumber) || rSpec.coastalBridge !== undefined,
      silenceBridgeKeys
    );
    edges.push({
      id: rSpec.id,
      fromNodeId: rSpec.fromId,
      toNodeId: rSpec.toId,
      routeType: rSpec.coastalBridge ? 'water_crossing' : 'road',
      distance: isFreeLayoutWorldSize(size)
        ? FREE_LAYOUT_SCALE_CONFIGS[size].routeDistanceEstimate
        : PARCEL_ENGINE_TUNING.smallRouteDist,
      waypoints: actualWaypoints,
      isWaterCrossing: Boolean(rSpec.coastalBridge),
      routeNumber: rSpec.routeNumber
    });
  }

  sanitizePathGridSlivers(
    board,
    pathGrid,
    bridgeGrid,
    baseContinent,
    portDockBridgeKeys,
    silenceBridgeKeys,
    pois
  );

  // Claim canonical cave scenery props AFTER route path stamping so cave trails never bite into signposts/boulders
  for (const site of sculpted.caveSites) {
    if (board.getOwner(site.x - 2, site.y + 2) === 'grass_open') {
      board.setOwner(site.x - 2, site.y + 2, 'prop');
    }
    if (board.getOwner(site.x + 2, site.y + 2) === 'grass_open') {
      board.setOwner(site.x + 2, site.y + 2, 'prop');
    }
    if (board.getOwner(site.x - 1, site.y + 3) === 'grass_open') {
      board.setOwner(site.x - 1, site.y + 3, 'prop');
    }
  }

  const gateFlankStepNeg = -2 as const;
  const sealGateFlankRow = (startX: number, endX: number, stepX: number, ty: number): void => {
    for (let tx = startX; stepX > 0 ? tx <= endX : tx >= endX; tx += stepX) {
      if (board.getZone(tx, ty) !== 'route_box') break;
      if (board.tryClaimInternalTree(tx, ty, PINE_W, PINE_H)) {
        internalTrees.push({ x: tx, y: ty, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
      }
    }
  };
  const sealGateFlankCol = (tx: number, startY: number, endY: number, stepY: number): void => {
    for (let ty = startY; stepY > 0 ? ty <= endY : ty >= endY; ty += stepY) {
      if (board.getZone(tx, ty) !== 'route_box') break;
      if (board.tryClaimInternalTree(tx, ty, PINE_W, PINE_H)) {
        internalTrees.push({ x: tx, y: ty, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
      }
    }
  };

  // Authentic FireRed Route Gatehouses (claiming footprint + clearing road inside building so zero props clip!)
  for (const gate of bp.routeGates ?? []) {
    pois.push({
      id: gate.id,
      name: gate.name,
      type: 'route_gate',
      footprint: { width: gate.width, height: gate.height },
      terrainPreference: 'flat_grass',
      gridX: gate.x,
      gridY: gate.y,
      elevation: 0,
      facing: gate.facing
    });
    for (let dy = 0; dy < gate.height; dy++) {
      for (let dx = 0; dx < gate.width; dx++) {
        const cx = gate.x + dx;
        const cy = gate.y + dy;
        board.setOwner(cx, cy, 'building');
      }
    }
    // Keep 2-tile doorway apron clear of tall grass/ledges/props on both ends of the gatehouse
    // AND seal the lateral flanks inside the Route Box with flush 2x3 evergreen pines (zero bypass!)
    if (gate.facing === 'south') {
      for (let dx = 1; dx <= 4; dx++) {
        if (board.getOwner(gate.x + dx, gate.y - 1) === 'grass_open') {
          board.setOwner(gate.x + dx, gate.y - 1, 'doorstep');
        }
        if (board.getOwner(gate.x + dx, gate.y + gate.height) === 'grass_open') {
          board.setOwner(gate.x + dx, gate.y + gate.height, 'doorstep');
        }
      }
      // Seal left & right flanks of vertical gatehouse with dense interlocking evergreen pines
      for (let ty = gate.y + 1; ty <= gate.y + gate.height - 2; ty += 2) {
        sealGateFlankRow(
          gate.x - 2,
          gate.x - PARCEL_ENGINE_TUNING.gateFlankScanNeg,
          gateFlankStepNeg,
          ty
        );
        sealGateFlankRow(
          gate.x + gate.width,
          gate.x + gate.width + PARCEL_ENGINE_TUNING.gateFlankScanPosH,
          2,
          ty
        );
      }
    } else {
      for (let dy = 1; dy <= 3; dy++) {
        if (board.getOwner(gate.x - 1, gate.y + dy) === 'grass_open') {
          board.setOwner(gate.x - 1, gate.y + dy, 'doorstep');
        }
        if (board.getOwner(gate.x + gate.width, gate.y + dy) === 'grass_open') {
          board.setOwner(gate.x + gate.width, gate.y + dy, 'doorstep');
        }
      }
      // Seal north & south flanks of horizontal gatehouse with dense interlocking evergreen pines
      for (let tx = gate.x; tx <= gate.x + gate.width - 2; tx += 2) {
        sealGateFlankCol(
          tx,
          gate.y - 2,
          gate.y - PARCEL_ENGINE_TUNING.gateFlankScanNeg,
          gateFlankStepNeg
        );
        sealGateFlankCol(
          tx,
          gate.y + gate.height + 1,
          gate.y + gate.height + PARCEL_ENGINE_TUNING.gateFlankScanPosV,
          2
        );
      }
    }
  }

  // Step 3b: Place Verified HM Obstacles & Clean Route Micro-Vignettes BEFORE tall grass scatter
  //          so Berry Seedling Gardens & Explorer Camps always claim clean off-road clearings!
  const { progressionObstacles, microVignettes: baseVignettes } = placeParcelObstaclesAndVignettes(
    board,
    baseContinent,
    bp,
    pathGrid,
    gatedRouteNumbers,
    internalTrees,
    rng
  );
  const microVignettes: MicroVignette[] = [...baseVignettes];

  for (const rSpec of bp.routes) {
    const routeOut = composeParcelRoute(
      board,
      rSpec,
      tallGrassGrid,
      tallGrassPatches,
      wildernessProps,
      ledges,
      rng
    );
    internalTrees.push(...routeOut.internalTrees);
  }

  // Step 4: Ecological Interlocking FireRed Forest Fill outside boxes (ZERO round-bush spam!)
  const trees = fillWildernessWithEcologicalForest(
    board,
    baseContinent,
    seed,
    internalTrees,
    profile,
    pathGrid
  );

  // Step 5: Authentic GBA Maritime Rock Frontier + Navigable Surf Channels to EVERY Surf Island (Any Coast!)
  const transitableGrid = buildTransitableGrid(board);
  const finalContinent: ContinentMapResult = {
    ...baseContinent,
    transitableGrid
  };

  const maritimeRockObstacles: MaritimeRockObstacle[] = [];
  const surfWaypoints: { readonly x: number; readonly y: number }[] = [];
  const surfCities = bp.cities.filter((c) => c.isSurfOnly);
  const portSeaStart = { x: bp.portDockOrigin.x + 2, y: bp.portDockOrigin.y + 10 };
  for (const surf of surfCities) {
    const traced = traceOceanSurfWaypoints(
      finalContinent.terrainMatrix,
      bridgeGrid,
      portSeaStart,
      surf.box,
      W,
      H
    );
    if (traced.length > 0) {
      surfWaypoints.push(...traced);
    } else {
      surfWaypoints.push(portSeaStart, {
        x: surf.box.x + Math.floor(surf.box.w / 2),
        y: surf.box.y - 2
      });
    }
  }

  const shipOccupiedKeys = new Set<string>();
  tryAnchorHarborSeagallopShip(
    finalContinent.terrainMatrix,
    bridgeGrid,
    bp.portDockOrigin,
    W,
    H,
    shipOccupiedKeys,
    surfWaypoints,
    microVignettes
  );

  const maritimeSealing = sealCoastalSeaWithMaritimeRocks({
    terrainMatrix: finalContinent.terrainMatrix,
    bridgeGrid,
    maritimeRockObstacles,
    surfWaypoints,
    occupiedKeys: shipOccupiedKeys,
    portZones: [
      {
        x: bp.portDockOrigin.x,
        y: bp.portDockOrigin.y,
        width: PARCEL_ENGINE_TUNING.portDockW,
        height: PARCEL_ENGINE_TUNING.portDockH
      }
    ],
    seed,
    width: W,
    height: H
  });
  applyDeepWaterCellsToContinent(finalContinent, maritimeSealing.deepWaterCells, bridgeGrid);

  // Step 6: Context-Aware Oriented Overworld Trainers & NPCs
  const npcs = composeParcelWorldNpcs({
    board,
    continent: finalContinent,
    blueprint: bp,
    pois,
    pathGrid,
    bridgeGrid,
    silenceBridgeKeys,
    tallGrassGrid,
    microVignettes,
    progressionObstacles,
    rng
  });

  const routeNetwork: ResolvedRouteNetworkResult = {
    nodes: pois,
    edges,
    pathGrid,
    bridgeGrid,
    portDockBridgeKeys,
    silenceBridgeKeys: silenceBridgeKeys.size > 0 ? silenceBridgeKeys : undefined,
    maritimeRockObstacles
  };

  const wilderness: WildernessLayerResult = {
    tallGrassGrid,
    tallGrassPatches,
    trees,
    props: wildernessProps
  };

  const rawBuffer = buildZeroCopyPreviewBuffer(finalContinent, pathGrid);

  return {
    continent: finalContinent,
    pois,
    routeNetwork,
    wilderness,
    ledges,
    progressionObstacles,
    microVignettes,
    npcs,
    rawBuffer
  };
}
