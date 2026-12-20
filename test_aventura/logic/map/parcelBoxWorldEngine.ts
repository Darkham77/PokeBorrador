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

import type {
  CanonicalCityOverride,
  CanonicalRegionSpec
} from '../../types/map/canonicalPresetTypes.ts';
import {
  PORT_LAYOUT_VARIANTS,
  type ParcelBoxRect,
  type POINode,
  type PortLayoutVariant,
  type RouteEdge,
  type RouteType,
  type RouteWaypoint
} from '../../types/map/poiTypes.ts';
import type {
  GroundItemPlacement,
  RouteInternalReliefSpec,
  RoutePersonality,
  SurfRoutePlan
} from '../../types/map/routeDesignTypes.ts';
import {
  buildBuildingProtectionMask,
  isBlockedPathElevationCell
} from './autotileDefectScanner.ts';
import {
  buildZeroCopyPreviewBuffer,
  type RegionalGenerationPipelineResult
} from './canvasTileRenderer.ts';
import {
  applyCanonicalCityOverrides,
  buildCanonicalSeaRouteEdges,
  carveCanonicalHydrography,
  sculptCanonicalSeaRoutePlans
} from './continent/canonicalCompilerHelpers.ts';
import {
  applyKantoTerrainAndPropFeatures,
  populateKantoIconicNpcs
} from './continent/canonicalKantoFeatures.ts';
import { carveOrganicLake, carveRiverSystem } from './continent/riverHydrographyEngine.ts';
import type { ContinentMapResult, MountainStairLocation } from './continentGenerator.ts';
import { isElongatedThinSliver } from './continentMountainEngine.ts';
import {
  distributeGeographicVariableBeach,
  reclaimInteriorSandToGrass
} from './continentSculptingEngine.ts';
import { compileGeologicalAutotiling } from './geologicalAutotilingEngine.ts';
import { clusterMountainMassifs } from './geologicalClusterEngine.ts';
import type { MacroBiome, MacroBiomeResult } from './macroBiomeSynthesizer.ts';
import {
  applyDeepWaterCellsToContinent,
  sealCoastalSeaWithMaritimeRocks,
  type SurfChannelProfile
} from './maritimeBarrierEngine.ts';
import type { MicroVignette, VignetteProp } from './microVignetteEngine.ts';
import { resolveMountainMapGrid } from './mountainAutotileEngine.ts';
import { SimplexNoise } from './noise/simplexNoise.ts';
import { findStairCandidates } from './organicMountainGenerator.ts';
import {
  assignMosaicRouteColorSlots,
  eliminateMosaicBoxOverlaps,
  getPoiMosaicRects,
  normalizeCaveRouteBoxes,
  orientAndOrthogonalizeWaypoints,
  resolveObstacleFreeSeaRoutePlan,
  snapRouteBoxesToGateSeam,
  splitWaypointsAcrossSeaLegs
} from './parcelBoxMosaicEngine.ts';
import {
  eliminateEnclosedMountainCourtyards,
  stampAsymmetricCaveMassif
} from './parcelCaveMassifShapes.ts';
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
  assertRegionalSettlementAndGymInvariants,
  FREE_LAYOUT_SCALE_CONFIGS,
  normalizeParcelWorldSize,
  PARCEL_SIZE_MEDIUM,
  type ParcelBoxWorldSize
} from './parcelFreeLayoutScale.ts';
import { composeParcelWorldNpcs } from './parcelNpcComposer.ts';
import { type OccupancyOwner, type RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import {
  buildOceanicIsletLandmarkPois,
  dressSecondaryOceanicIslets,
  raiseVolcanicCragIsletRelief,
  sculptSecondaryOceanicIslets
} from './parcelOceanicIslets.ts';
import {
  createParcelRng,
  PARCEL_LEAGUE_STYLES,
  REGION_MACRO_ARCHETYPES,
  type CityParcelBlueprint,
  type ParcelLeagueStyle,
  type ParcelRegionBlueprint,
  type RegionMacroArchetype
} from './parcelRegionLayouts.ts';
import { composeParcelRoute, stampParcelRoutePath } from './parcelRouteComposer.ts';
import { placeRouteGroundItems } from './parcelRouteEncounters.ts';
import {
  enforcePostForestLedgeAnchorsAndHmSeals,
  evaluateMetroidvaniaHmGateRoute,
  findMetroidvaniaHmGateRoutePlans,
  tryStampNaturalRouteHmGate,
  tryStampOffRoadHmShortcut
} from './parcelRouteHygiene.ts';
import {
  buildMaritimeRouteBoxes,
  composeSeaRouteInterior,
  dressSurfRestingIslets,
  formatSeaRouteName,
  getMaritimeSplitThreshold,
  planAndSculptSurfFeatures,
  resolveLocalSurfDepartureAnchor,
  stampMixedBridgeIsletPier,
  stampSurfSandbarShoals
} from './parcelRouteMarineEngine.ts';
import type { ProgressionObstacle } from './progressionObstacleEngine.ts';
import type { LedgeRun } from './routeLedgeEngine.ts';
import type { MaritimeRockObstacle, ResolvedRouteNetworkResult } from './routeNetworkEngine.ts';
import {
  resolveWaterCoastInBounds,
  sanitizeWaterTerrainMatrix,
  type WaterTerrainKind
} from './waterAutotileEngine.ts';
import type {
  TallGrassPatch,
  TreePlacement,
  WildernessLayerResult,
  WildernessPropPlacement
} from './wildernessVegetationEngine.ts';

export { PARCEL_LEAGUE_STYLES, REGION_CLIMATE_ARCHETYPES, REGION_MACRO_ARCHETYPES };
export type { ParcelLeagueStyle, RegionClimateArchetype, RegionMacroArchetype };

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
  oceanSeedSearchMaxR: 26,
  minSeaSplitWaypoints: 6,
  portDockW: 7,
  portDockH: 6,
  portGateLandH: 8,
  portMaritimeZoneH: 15,
  portBeachApronWestPad: 3,
  portBeachApronEastOffset: 9,
  portBeachApronStartDy: 4,
  portBeachApronEndDy: 5,
  silenceShoreDirectSteps: 5,
  silenceShoreMaxGrassScan: 8,
  silenceShoreRoadSearchRadius: 16,
  caveTrailSearchRadius: 14,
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
        if (isCellProtectedFromBayCarve(x, y, baseProtectedBoxes, 1)) continue;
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

function connectLeaguePlateauStairApproaches(
  board: WorldOccupancyBoard,
  bp: ParcelRegionBlueprint,
  placedStairs: readonly MountainStairLocation[],
  pathGrid: boolean[][]
): void {
  const H = pathGrid.length;
  const W = H > 0 ? pathGrid[0]!.length : 0;
  for (const m of bp.massifs) {
    if (!m.isLeaguePlateau) continue;
    const city = bp.cities.find(
      (c) =>
        c.box.x >= m.box.x &&
        c.box.y >= m.box.y &&
        c.box.x + c.box.w <= m.box.x + m.box.w &&
        c.box.y + c.box.h <= m.box.y + m.box.h
    );
    if (!city) continue;
    const stair = placedStairs.find(
      (st) => st.x >= m.box.x && st.x < m.box.x + m.box.w && st.y === m.box.y + m.box.h - 1
    );
    if (!stair) continue;

    const topY = city.box.y + city.box.h - 1;
    const botY = stair.y;
    board.markZone({ x: stair.x - 1, y: topY, w: 4, h: botY - topY + 1 }, 'route_box');
    for (let y = topY; y <= botY; y++) {
      for (let dx = 0; dx <= 1; dx++) {
        const px = stair.x + dx;
        if (px < 0 || px >= W || y < 0 || y >= H) continue;
        if (y < botY) {
          pathGrid[y]![px] = true;
          board.setOwner(px, y, 'road');
        } else {
          board.setOwner(px, y, 'mountain_stair');
        }
      }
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

const COASTAL_SAND_PATCH_MIN_DIM = 4 as const;
const COASTAL_SAND_WATER_CLEAR_R = 3 as const;
const COASTAL_SAND_OCEAN_PROXIMITY_R = 8 as const;
const COASTAL_SAND_PATCH_STEP = 6 as const;
const COASTAL_SAND_EDGE_INSET = 3 as const;

function isNearWaterWithinRadius(
  matrix: readonly (readonly WaterTerrainKind[])[],
  x: number,
  y: number,
  radius: number
): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const nt = matrix[y + dy]?.[x + dx];
      if (nt === 'water' || nt === 'water_deep') return true;
    }
  }
  return false;
}

function isCleanCoastalRouteSandCell(
  matrix: readonly (readonly WaterTerrainKind[])[],
  sandBlockedBoxes: readonly RectBox[],
  x: number,
  y: number,
  W: number,
  H: number
): boolean {
  if (x < COASTAL_SAND_PATCH_MIN_DIM || x >= W - COASTAL_SAND_PATCH_MIN_DIM) return false;
  if (y < COASTAL_SAND_PATCH_MIN_DIM || y >= H - COASTAL_SAND_PATCH_MIN_DIM) return false;
  if (matrix[y]?.[x] !== 'grass') return false;
  for (const b of sandBlockedBoxes) {
    if (x >= b.x - 1 && x <= b.x + b.w && y >= b.y - 1 && y <= b.y + b.h) return false;
  }
  if (isNearWaterWithinRadius(matrix, x, y, COASTAL_SAND_WATER_CLEAR_R)) return false;
  return isNearWaterWithinRadius(matrix, x, y, COASTAL_SAND_OCEAN_PROXIMITY_R);
}

function canStampCoastalSandRect(
  matrix: readonly (readonly WaterTerrainKind[])[],
  sandBlockedBoxes: readonly RectBox[],
  px: number,
  py: number,
  size: number,
  W: number,
  H: number
): boolean {
  // Keep 1-tile grass gap around the 4x4 patch so separate dunes never merge into large inland sand blobs
  for (let dy = -1; dy <= size; dy++) {
    for (let dx = -1; dx <= size; dx++) {
      const cx = px + dx;
      const cy = py + dy;
      if (dx >= 0 && dx < size && dy >= 0 && dy < size) {
        if (!isCleanCoastalRouteSandCell(matrix, sandBlockedBoxes, cx, cy, W, H)) return false;
      } else if (matrix[cy]?.[cx] === 'sand') {
        return false;
      }
    }
  }
  return true;
}

function stampCoastalSandSquare(
  matrix: WaterTerrainKind[][],
  px: number,
  py: number,
  size: number
): void {
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      matrix[py + dy]![px + dx] = 'sand';
    }
  }
}

function paintCoastalSegmentSandDunes(
  matrix: WaterTerrainKind[][],
  sandBlockedBoxes: readonly RectBox[],
  seg: RectBox,
  W: number,
  H: number
): void {
  const size = COASTAL_SAND_PATCH_MIN_DIM;
  const maxX = seg.x + seg.w - COASTAL_SAND_EDGE_INSET - size;
  const maxY = seg.y + seg.h - COASTAL_SAND_EDGE_INSET - size;
  for (let py = seg.y + COASTAL_SAND_EDGE_INSET; py <= maxY; py += COASTAL_SAND_PATCH_STEP) {
    for (let px = seg.x + COASTAL_SAND_EDGE_INSET; px <= maxX; px += COASTAL_SAND_PATCH_STEP) {
      if (canStampCoastalSandRect(matrix, sandBlockedBoxes, px, py, size, W, H)) {
        stampCoastalSandSquare(matrix, px, py, size);
      }
    }
  }
}

function paintCoastalRouteSandPatches(
  matrix: WaterTerrainKind[][],
  routes: readonly ParcelRegionBlueprint['routes'][number][],
  sandBlockedBoxes: readonly RectBox[],
  W: number,
  H: number
): void {
  for (const r of routes) {
    if (r.personality !== 'coastal_breeze' || r.coastalBridge !== undefined || r.riverChannel) {
      continue;
    }
    for (const seg of r.segments) {
      paintCoastalSegmentSandDunes(matrix, sandBlockedBoxes, seg, W, H);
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

const PARCEL_SLIVER_MIN_LEN = 2 as const;
const PARCEL_SLIVER_MAX_THICKNESS = 4 as const;

const COASTAL_SPIT_PRUNE_TUNING = {
  protectedBoxPad: 2,
  maxSpitWidth: 6,
  minSpitRunPreBeach: 10,
  minSpitRunPostBeach: 11,
  minDetachedLandCells: 30,
  maxDetachedAspect: 2.4,
  maxSkinnyShortDim: 8,
  mainlandSkipCells: 3000,
  borderMargin: 2
} as const;

const COASTAL_CARDINAL_DELTAS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;

function buildProtectedLandMask(
  boxes: readonly RectBox[],
  W: number,
  H: number,
  pad: number
): Uint8Array {
  const mask = new Uint8Array(W * H);
  for (const b of boxes) {
    const x0 = Math.max(0, b.x - pad);
    const y0 = Math.max(0, b.y - pad);
    const x1 = Math.min(W - 1, b.x + b.w - 1 + pad);
    const y1 = Math.min(H - 1, b.y + b.h - 1 + pad);
    for (let y = y0; y <= y1; y++) {
      const rowOff = y * W;
      for (let x = x0; x <= x1; x++) {
        mask[rowOff + x] = 1;
      }
    }
  }
  return mask;
}

function isDryTerrainCell(t: WaterTerrainKind | undefined): boolean {
  return t === 'grass' || t === 'sand';
}

function clearDrySpanRow(
  matrix: WaterTerrainKind[][],
  ry: number,
  leftX: number,
  rightX: number
): boolean {
  let changed = false;
  for (let cx = leftX; cx <= rightX; cx++) {
    if (isDryTerrainCell(matrix[ry]?.[cx])) {
      matrix[ry]![cx] = 'water';
      changed = true;
    }
  }
  return changed;
}

function clearDrySpanCol(
  matrix: WaterTerrainKind[][],
  rx: number,
  topY: number,
  botY: number
): boolean {
  let changed = false;
  for (let cy = topY; cy <= botY; cy++) {
    if (isDryTerrainCell(matrix[cy]?.[rx])) {
      matrix[cy]![rx] = 'water';
      changed = true;
    }
  }
  return changed;
}

function erodeSkinnyVerticalSpits(
  matrix: WaterTerrainKind[][],
  protectedMask: Uint8Array,
  W: number,
  H: number,
  minRun: number
): boolean {
  const maxW = COASTAL_SPIT_PRUNE_TUNING.maxSpitWidth;
  const thinMask = new Uint8Array(W * H);
  const spanLeft = new Int16Array(W * H);
  const spanRight = new Int16Array(W * H);

  for (
    let y = COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    y < H - COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    y++
  ) {
    let x = COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    while (x < W - COASTAL_SPIT_PRUNE_TUNING.borderMargin) {
      if (!isDryTerrainCell(matrix[y]?.[x])) {
        x++;
        continue;
      }
      const lx = x;
      let hasProtected = false;
      while (x < W - 1 && isDryTerrainCell(matrix[y]?.[x])) {
        if (protectedMask[y * W + x]) hasProtected = true;
        x++;
      }
      const rx = x - 1;
      if (!hasProtected && rx - lx + 1 <= maxW) {
        const rowOff = y * W;
        for (let cx = lx; cx <= rx; cx++) {
          thinMask[rowOff + cx] = 1;
          spanLeft[rowOff + cx] = lx;
          spanRight[rowOff + cx] = rx;
        }
      }
    }
  }

  let changed = false;
  for (
    let x = COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    x < W - COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    x++
  ) {
    let y = COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    while (y < H - COASTAL_SPIT_PRUNE_TUNING.borderMargin) {
      if (!thinMask[y * W + x]) {
        y++;
        continue;
      }
      const startY = y;
      while (y < H - 1 && thinMask[y * W + x]) y++;
      if (y - startY < minRun) continue;
      for (let ry = startY; ry < y; ry++) {
        const idx = ry * W + x;
        if (clearDrySpanRow(matrix, ry, spanLeft[idx]!, spanRight[idx]!)) {
          changed = true;
        }
      }
    }
  }
  return changed;
}

function erodeSkinnyHorizontalSpits(
  matrix: WaterTerrainKind[][],
  protectedMask: Uint8Array,
  W: number,
  H: number,
  minRun: number
): boolean {
  const maxH = COASTAL_SPIT_PRUNE_TUNING.maxSpitWidth;
  const thinMask = new Uint8Array(W * H);
  const spanTop = new Int16Array(W * H);
  const spanBot = new Int16Array(W * H);

  for (
    let x = COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    x < W - COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    x++
  ) {
    let y = COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    while (y < H - COASTAL_SPIT_PRUNE_TUNING.borderMargin) {
      if (!isDryTerrainCell(matrix[y]?.[x])) {
        y++;
        continue;
      }
      const ty = y;
      let hasProtected = false;
      while (y < H - 1 && isDryTerrainCell(matrix[y]?.[x])) {
        if (protectedMask[y * W + x]) hasProtected = true;
        y++;
      }
      const by = y - 1;
      if (!hasProtected && by - ty + 1 <= maxH) {
        for (let cy = ty; cy <= by; cy++) {
          const idx = cy * W + x;
          thinMask[idx] = 1;
          spanTop[idx] = ty;
          spanBot[idx] = by;
        }
      }
    }
  }

  let changed = false;
  for (
    let y = COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    y < H - COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    y++
  ) {
    let x = COASTAL_SPIT_PRUNE_TUNING.borderMargin;
    while (x < W - COASTAL_SPIT_PRUNE_TUNING.borderMargin) {
      if (!thinMask[y * W + x]) {
        x++;
        continue;
      }
      const startX = x;
      while (x < W - 1 && thinMask[y * W + x]) x++;
      if (x - startX < minRun) continue;
      for (let rx = startX; rx < x; rx++) {
        const idx = y * W + rx;
        if (clearDrySpanCol(matrix, rx, spanTop[idx]!, spanBot[idx]!)) {
          changed = true;
        }
      }
    }
  }
  return changed;
}

interface DryLandComponentStats {
  readonly cells: readonly number[];
  readonly touchesProtected: boolean;
  readonly bw: number;
  readonly bh: number;
}

function collectDryLandComponent(
  matrix: WaterTerrainKind[][],
  protectedMask: Uint8Array,
  vis: Uint8Array,
  W: number,
  H: number,
  sx: number,
  sy: number
): DryLandComponentStats {
  const startIdx = sy * W + sx;
  const q: number[] = [startIdx];
  vis[startIdx] = 1;
  let touchesProtected = Boolean(protectedMask[startIdx]);
  let minX = sx;
  let maxX = sx;
  let minY = sy;
  let maxY = sy;

  for (let head = 0; head < q.length; head++) {
    const cur = q[head]!;
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    if (cx < minX) minX = cx;
    if (cx > maxX) maxX = cx;
    if (cy < minY) minY = cy;
    if (cy > maxY) maxY = cy;
    for (const [dx, dy] of COASTAL_CARDINAL_DELTAS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const ni = ny * W + nx;
      if (vis[ni] || !isDryTerrainCell(matrix[ny]?.[nx])) continue;
      vis[ni] = 1;
      if (protectedMask[ni]) touchesProtected = true;
      q.push(ni);
    }
  }
  return { cells: q, touchesProtected, bw: maxX - minX + 1, bh: maxY - minY + 1 };
}

function pruneUnprotectedOrphanAndPencilIslands(
  matrix: WaterTerrainKind[][],
  protectedMask: Uint8Array,
  W: number,
  H: number,
  pruneAllUnprotected: boolean
): boolean {
  const vis = new Uint8Array(W * H);
  let changed = false;

  for (let sy = 0; sy < H; sy++) {
    for (let sx = 0; sx < W; sx++) {
      if (vis[sy * W + sx] || !isDryTerrainCell(matrix[sy]?.[sx])) continue;
      const comp = collectDryLandComponent(matrix, protectedMask, vis, W, H, sx, sy);
      if (comp.cells.length >= COASTAL_SPIT_PRUNE_TUNING.mainlandSkipCells) continue;
      if (comp.touchesProtected) continue;

      const shortDim = Math.min(comp.bw, comp.bh);
      const longDim = Math.max(comp.bw, comp.bh);
      const aspect = longDim / Math.max(1, shortDim);
      const isTinySpeck = comp.cells.length < COASTAL_SPIT_PRUNE_TUNING.minDetachedLandCells;
      const isPencil =
        aspect >= COASTAL_SPIT_PRUNE_TUNING.maxDetachedAspect &&
        shortDim <= COASTAL_SPIT_PRUNE_TUNING.maxSkinnyShortDim;

      if (pruneAllUnprotected || isTinySpeck || isPencil) {
        for (const idx of comp.cells) {
          matrix[Math.floor(idx / W)]![idx % W] = 'water';
        }
        changed = true;
      }
    }
  }
  return changed;
}

function sculptOrganicRegionTerrain(
  bp: ParcelRegionBlueprint,
  profile: RegionalClimateProfile,
  cityAssignments: ReadonlyMap<DisplayText, CityDesignAssignment>,
  allowBridges: boolean,
  canonicalSpec?: CanonicalRegionSpec
): {
  readonly terrainMatrix: WaterTerrainKind[][];
  readonly heightmap: number[][];
  readonly placedStairs: MountainStairLocation[];
  readonly caveSites: readonly SculptedCaveSite[];
  readonly urbanPondsByCity: ReadonlyMap<DisplayText, UrbanPondPlan>;
  readonly surfRoutePlans: readonly SurfRoutePlan[];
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
    ...(bp.forestLakes ?? []),
    ...(canonicalSpec?.terrainOverrides.explicitLandFillRects ?? [])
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

  // 4b. Prune ALL unintentional detached land fragments/pencil strips left by bay cutout noise jitter
  //     before intentional Surf islets & secondary oceanic islands are sculpted!
  const preIsletProtectedBoxes: readonly RectBox[] = [
    ...mainlandCities.map((c) => c.box),
    ...surfCities.map((s) => s.box),
    ...routes.filter((r) => !r.coastalBridge).flatMap((r) => r.segments),
    ...massifs.map((m) => m.box),
    {
      x: portDockOrigin.x,
      y: portDockOrigin.y - 4,
      w: PARCEL_ENGINE_TUNING.portDockW,
      h: PARCEL_ENGINE_TUNING.portGateLandH
    }
  ];
  const preIsletMask = buildProtectedLandMask(preIsletProtectedBoxes, W, H, 0);
  pruneUnprotectedOrphanAndPencilIslands(terrainMatrix, preIsletMask, W, H, true);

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

  // 4d. Sculpt distinct Surf-route resting islets & varied secondary oceanic islands before beaches
  const surfRoutePlans =
    canonicalSpec && canonicalSpec.seaRoutes.length > 0
      ? sculptCanonicalSeaRoutePlans(terrainMatrix, canonicalSpec.seaRoutes, W, H)
      : planAndSculptSurfFeatures({
          terrainMatrix,
          bp,
          seed,
          allowBridges
        });
  sculptSecondaryOceanicIslets({
    islets: bp.oceanicIslets ?? [],
    terrainMatrix,
    width: W,
    height: H
  });

  // 4e. Erode skinny unprotected vertical/horizontal coastal spits before beach generation
  const allIslandAndMainlandProtectedBoxes: readonly RectBox[] = [
    ...preIsletProtectedBoxes,
    ...(bp.oceanicIslets ?? []).map((isl) => isl.box),
    ...surfRoutePlans.flatMap((plan) => plan.islets.map((f) => f.box))
  ];
  const spitProtectedMask = buildProtectedLandMask(
    allIslandAndMainlandProtectedBoxes,
    W,
    H,
    COASTAL_SPIT_PRUNE_TUNING.protectedBoxPad
  );
  erodeSkinnyVerticalSpits(
    terrainMatrix,
    spitProtectedMask,
    W,
    H,
    COASTAL_SPIT_PRUNE_TUNING.minSpitRunPreBeach
  );
  erodeSkinnyHorizontalSpits(
    terrainMatrix,
    spitProtectedMask,
    W,
    H,
    COASTAL_SPIT_PRUNE_TUNING.minSpitRunPreBeach
  );
  pruneUnprotectedOrphanAndPencilIslands(terrainMatrix, spitProtectedMask, W, H, false);

  // 5. Sanitize ocean coastlines & paint variable geographic beaches BEFORE freshwater rivers
  const sanitizedOcean = sanitizeWaterTerrainMatrix(terrainMatrix);
  const mutableTerrain = sanitizedOcean.map((row) => [...row]);
  distributeGeographicVariableBeach(mutableTerrain, 3, seed);
  stampSurfSandbarShoals(mutableTerrain, surfRoutePlans);

  const portGateBox: RectBox = {
    x: portDockOrigin.x,
    y: portDockOrigin.y - 4,
    w: PARCEL_ENGINE_TUNING.portDockW,
    h: PARCEL_ENGINE_TUNING.portGateLandH
  };
  const nonBridgeMainlandBoxes: readonly RectBox[] = [
    ...mainlandCities.map((c) => c.box),
    ...routes.filter((r) => !r.coastalBridge).flatMap((r) => r.segments),
    ...massifs.map((m) => m.box)
  ];
  const allRouteRoadBoxes: RectBox[] = routes.flatMap((r) => {
    if (r.coastalBridge) return [];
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
  const volcanicCragIsletBoxes: readonly RectBox[] = (bp.oceanicIslets ?? [])
    .filter((isl) => isl.archetype === 'volcanic_crag')
    .map((isl) => isl.box);
  const hardLandBoxes: readonly RectBox[] = [
    ...mainlandCities.map((c) => c.box),
    ...surfCities.map((s) => s.box),
    ...massifs.map((m) => m.box),
    ...volcanicCragIsletBoxes,
    portGateBox
  ];
  const sandBlockedBoxes: readonly RectBox[] = [...hardLandBoxes, ...allRouteRoadBoxes];
  const coastalProtectedBoxes: readonly RectBox[] = [
    ...nonBridgeMainlandBoxes,
    ...surfCities.map((s) => s.box),
    ...volcanicCragIsletBoxes,
    portGateBox
  ];

  // Keep all City Boxes, land Route Boxes, Massifs, Volcanic Crag Islets & Port Gate strictly pure grass
  for (const box of [
    ...nonBridgeMainlandBoxes,
    ...surfCities.map((s) => s.box),
    ...volcanicCragIsletBoxes,
    portGateBox
  ]) {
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
  // Guarantee continuous clean beach sand directly beneath the Vermilion Port Gate's south pier shoulders (gy+4..gy+5)
  for (
    let y = portDockOrigin.y + PARCEL_ENGINE_TUNING.portBeachApronStartDy;
    y <= portDockOrigin.y + PARCEL_ENGINE_TUNING.portBeachApronEndDy;
    y++
  ) {
    for (
      let x = portDockOrigin.x - PARCEL_ENGINE_TUNING.portBeachApronWestPad;
      x <= portDockOrigin.x + PARCEL_ENGINE_TUNING.portBeachApronEastOffset;
      x++
    ) {
      if (mutableTerrain[y]?.[x] === 'grass') {
        mutableTerrain[y]![x] = 'sand';
      }
    }
  }
  reclaimInteriorSandToGrass(mutableTerrain, PARCEL_ENGINE_TUNING.maxVariableBeachReclaim);
  sanitizeCoastalSandAndGrass(
    mutableTerrain,
    coastalProtectedBoxes,
    W,
    H,
    hardLandBoxes,
    sandBlockedBoxes
  );
  paintCoastalRouteSandPatches(mutableTerrain, routes, sandBlockedBoxes, W, H);

  // 5b. Post-beach cleanup: eliminate any remaining narrow sandbar spits or detached coastal specks
  const postBeachChangedV = erodeSkinnyVerticalSpits(
    mutableTerrain,
    spitProtectedMask,
    W,
    H,
    COASTAL_SPIT_PRUNE_TUNING.minSpitRunPostBeach
  );
  const postBeachChangedH = erodeSkinnyHorizontalSpits(
    mutableTerrain,
    spitProtectedMask,
    W,
    H,
    COASTAL_SPIT_PRUNE_TUNING.minSpitRunPostBeach
  );
  const postBeachPruned = pruneUnprotectedOrphanAndPencilIslands(
    mutableTerrain,
    spitProtectedMask,
    W,
    H,
    false
  );
  if (postBeachChangedV || postBeachChangedH || postBeachPruned) {
    const resanitized = sanitizeWaterTerrainMatrix(mutableTerrain);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        mutableTerrain[y]![x] = resanitized[y]![x]!;
      }
    }
    sanitizeCoastalSandAndGrass(
      mutableTerrain,
      coastalProtectedBoxes,
      W,
      H,
      hardLandBoxes,
      sandBlockedBoxes
    );
  }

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
    for (const isl of bp.oceanicIslets ?? []) {
      if (
        x >= isl.box.x - 4 &&
        x < isl.box.x + isl.box.w + 4 &&
        y >= isl.box.y - 4 &&
        y < isl.box.y + isl.box.h + 4
      ) {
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

      const riverCollarMaxDrift = 6 as const;
      const crossingYs = route.pathWaypoints
        .filter(
          (wp) =>
            Math.abs(wp.x - rc.coord) <= 4 && Math.abs(wp.y - rc.bridgeCoord) <= riverCollarMaxDrift
        )
        .map((wp) => wp.y);
      const minBridgeY = Math.min(rc.bridgeCoord, ...crossingYs);
      const maxBridgeY = Math.max(rc.bridgeCoord, ...crossingYs);
      const flatStartY = Math.max(4, minBridgeY - 3);
      const flatEndY = Math.min(H - 5, maxBridgeY + 4);
      const applyVerticalRiverScratch = (): void => {
        const band = PARCEL_ENGINE_TUNING.riverScratchBand;
        for (let y = Math.max(4, minReachY - 5); y <= Math.min(H - 5, maxReachY + 5); y++) {
          if (y >= flatStartY + 1 && y <= flatEndY - 1) continue;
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

      // Rectilinear 2-tile bridge crossing + smooth transition collar across crossing span
      for (let y = flatStartY; y <= flatEndY; y++) {
        if (
          mutableTerrain[y]?.[rc.coord] !== undefined &&
          !isProtectedFromFreshwater(rc.coord, y, route.id)
        ) {
          mutableTerrain[y]![rc.coord] = 'water';
        }
        if (
          mutableTerrain[y]?.[rc.coord + 1] !== undefined &&
          !isProtectedFromFreshwater(rc.coord + 1, y, route.id)
        ) {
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

      const riverCollarMaxDriftH = 6 as const;
      const crossingXs = route.pathWaypoints
        .filter(
          (wp) =>
            Math.abs(wp.y - rc.coord) <= 4 &&
            Math.abs(wp.x - rc.bridgeCoord) <= riverCollarMaxDriftH
        )
        .map((wp) => wp.x);
      const minBridgeX = Math.min(rc.bridgeCoord, ...crossingXs);
      const maxBridgeX = Math.max(rc.bridgeCoord, ...crossingXs);
      const flatStartX = Math.max(4, minBridgeX - 3);
      const flatEndX = Math.min(W - 5, maxBridgeX + 4);
      const applyHorizontalRiverScratch = (): void => {
        const band = PARCEL_ENGINE_TUNING.riverScratchBand;
        for (let y = Math.max(4, rc.coord - band); y <= Math.min(H - 5, rc.coord + band); y++) {
          for (let x = Math.max(4, minReachX - 5); x <= Math.min(W - 5, maxReachX + 5); x++) {
            if (x >= flatStartX + 1 && x <= flatEndX - 1) continue;
            if (riverScratch[y]?.[x] !== 'water' || isProtectedFromFreshwater(x, y, route.id))
              continue;
            if (mutableTerrain[y]?.[x] === 'grass') {
              mutableTerrain[y]![x] = 'water';
            }
          }
        }
      };
      applyHorizontalRiverScratch();

      // Rectilinear 2-tile horizontal channel across crossing span for clean vertical bridge crossing!
      for (let x = flatStartX; x <= flatEndX; x++) {
        if (
          mutableTerrain[rc.coord]?.[x] !== undefined &&
          !isProtectedFromFreshwater(x, rc.coord, route.id)
        ) {
          mutableTerrain[rc.coord]![x] = 'water';
        }
        if (
          mutableTerrain[rc.coord + 1]?.[x] !== undefined &&
          !isProtectedFromFreshwater(x, rc.coord + 1, route.id)
        ) {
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

  const isStrictCanonical = canonicalSpec?.terrainOverrides.strictCanonicalGeography === true;

  if (isLarge256 && !isStrictCanonical && carvedLakes < targetLakeCount) {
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
  const maxRandomPonds = isLarge256 || isStrictCanonical ? 0 : 2;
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

  // 6c. Carve flanking organic waterfront_moat lagoons for eligible Block 4A.5 cities (never straight 1-2 tile ditches)
  const isDryGrassMoatCell = (
    cx: number,
    cy: number,
    scratch: readonly (readonly WaterTerrainKind[])[]
  ): boolean => {
    if (cx < 6 || cx >= W - 6 || cy < 6 || cy >= H - 6) return false;
    if (isProtectedFromFreshwater(cx, cy)) return false;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ny = cy + dy;
        const nx = cx + dx;
        if (mutableTerrain[ny]?.[nx] !== 'grass' && scratch[ny]?.[nx] !== 'water') return false;
      }
    }
    return true;
  };
  const isSideFacingSurfIsland = (cityBox: RectBox, side: 'west' | 'east'): boolean =>
    surfCities.some((sc) => {
      const overlapY =
        Math.min(cityBox.y + cityBox.h, sc.box.y + sc.box.h) - Math.max(cityBox.y, sc.box.y);
      if (overlapY < 6) return false;
      if (side === 'west') {
        const gap = cityBox.x - (sc.box.x + sc.box.w);
        return gap >= 0 && gap <= 48;
      }
      const gap = sc.box.x - (cityBox.x + cityBox.w);
      return gap >= 0 && gap <= 48;
    });

  let moatIdx = 0;
  for (const city of cities) {
    if (city.elevation > 0 || city.hasPort || city.isSurfOnly) continue;
    if (cityAssignments.get(city.id)?.genome.perimeterFrame !== 'waterfront_moat') continue;
    const { x, y, w, h } = city.box;
    const westGate = city.gateways.west !== undefined ? y + city.gateways.west : undefined;
    const eastGate = city.gateways.east !== undefined ? y + city.gateways.east : undefined;
    const skipWestMoatForSurf = isSideFacingSurfIsland(city.box, 'west');
    const skipEastMoatForSurf = isSideFacingSurfIsland(city.box, 'east');
    const tryPaintOrganicMoatLagoon = (
      centerX: number,
      minY: number,
      maxY: number,
      seedOffset: number
    ): void => {
      const spanY = maxY - minY + 1;
      if (spanY < 6) return;
      const moatScratch: WaterTerrainKind[][] = Array.from({ length: H }, () =>
        Array<WaterTerrainKind>(W).fill('grass')
      );
      const midY = Math.floor((minY + maxY) / 2);
      const radius = Math.min(4.2, Math.max(3.1, spanY * 0.28));
      carveOrganicLake(
        moatScratch,
        centerX,
        midY - (spanY >= 12 ? 2 : 0),
        radius,
        PARCEL_ENGINE_TUNING.riverRoughnessB,
        seed + 911 + seedOffset * 53
      );
      if (spanY >= 12) {
        carveOrganicLake(
          moatScratch,
          centerX + (seedOffset % 2 === 0 ? 1.2 : -1.2),
          midY + 2.5,
          radius * 0.9,
          PARCEL_ENGINE_TUNING.riverRoughnessB,
          seed + 977 + seedOffset * 67
        );
      }
      const candidates: [number, number][] = [];
      for (let cy = Math.max(6, minY); cy <= Math.min(H - 7, maxY); cy++) {
        for (
          let cx = Math.max(6, Math.floor(centerX) - 5);
          cx <= Math.min(W - 7, Math.ceil(centerX) + 5);
          cx++
        ) {
          if (moatScratch[cy]?.[cx] !== 'water') continue;
          if (isDryGrassMoatCell(cx, cy, moatScratch)) {
            candidates.push([cx, cy]);
          }
        }
      }
      if (candidates.length < 16) return;
      // Validate candidate bbox is not a thin straight ditch before committing
      let cMinX = W;
      let cMaxX = 0;
      let cMinY = H;
      let cMaxY = 0;
      for (const [cx, cy] of candidates) {
        if (cx < cMinX) cMinX = cx;
        if (cx > cMaxX) cMaxX = cx;
        if (cy < cMinY) cMinY = cy;
        if (cy > cMaxY) cMaxY = cy;
      }
      const bw = cMaxX - cMinX + 1;
      const bh = cMaxY - cMinY + 1;
      if (bw < 4 || bh < 4) return;
      for (const [cx, cy] of candidates) {
        mutableTerrain[cy]![cx] = 'water';
      }
    };
    const wTopEnd = westGate !== undefined ? westGate - 3 : y + h - 3;
    if (!skipWestMoatForSurf && wTopEnd >= y + 2) {
      tryPaintOrganicMoatLagoon(x - 5, y + 1, wTopEnd, moatIdx++);
    }
    const eTopEnd = eastGate !== undefined ? eastGate - 3 : y + h - 3;
    if (!skipEastMoatForSurf && eTopEnd >= y + 2) {
      tryPaintOrganicMoatLagoon(x + w + 4, y + 1, eTopEnd, moatIdx++);
    }
  }

  if (canonicalSpec) {
    carveCanonicalHydrography(
      mutableTerrain,
      canonicalSpec.terrainOverrides,
      (x, y) => isProtectedFromFreshwater(x, y),
      W,
      H,
      seed
    );
  }

  const cityTypologies = new Map<DisplayText, UrbanTypologyId>();
  for (const [id, assign] of cityAssignments) {
    cityTypologies.set(id, assign.typology);
  }
  const eligiblePondCities = canonicalSpec
    ? cities.filter((c) => canonicalSpec.cityOverrides.get(c.id)?.urbanPondOverride !== 'none')
    : cities;
  const urbanPondsByCity = carveVariedUrbanCityPonds(
    mutableTerrain,
    eligiblePondCities,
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

  const stampSplitTunnelExitRidge = (exitX: number, exitY: number): void => {
    const exitRidgePad = 4 as const;
    const minCy = Math.max(exitRidgePad, exitY - exitRidgePad);
    const minCx = Math.max(exitRidgePad, exitX - exitRidgePad);
    const maxCx = Math.min(W - exitRidgePad - 1, exitX + exitRidgePad);
    for (let cy = minCy; cy <= exitY; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        finalWaterSanitized[cy]![cx] = 'grass';
        heightmap[cy]![cx] = 1;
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
      // Dual-mouth mountain tunnel piercing an asymmetric massif (5 archetypes) with central divider spur!
      const t = m.tunnel;
      stampAsymmetricCaveMassif({
        massif: m,
        massifIndex: caveIndex,
        seed,
        maxMountainTier: profile.maxMountainTier,
        terrainMatrix: finalWaterSanitized,
        heightmap,
        width: W,
        height: H
      });

      // Support split distant tunnel cliffs (e.g. Kanto Rock Tunnel & Diglett's Cave)
      if (t.exit.y > maxY || t.exit.y < minY || t.exit.x < minX || t.exit.x > maxX) {
        stampSplitTunnelExitRidge(t.exit.x, t.exit.y);
      }

      // Dual-mouth mountain tunnels deliberately omit climbable stairs on their divider massif
      // so the player must genuinely traverse the cave tunnel rather than climbing over the roof.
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

    // Non-League scenic mountains: 5 asymmetric CaveMassifArchetype silhouettes + 1-3 elevation tiers!
    const stairX = Math.max(minX + 5, Math.min(maxX - 4, maxX - 5));
    const caveX = Math.max(minX + 4, stairX - 4);
    const gateMinX = Math.max(minX, caveX - 2);
    const gateMaxX = Math.min(maxX, stairX + 3);
    const westWingW = gateMinX - minX;
    const eastWingW = maxX - gateMaxX;
    const westBotInset = westWingW >= 4 ? 2 + (caveIndex % 2) : 0;
    const eastBotInset = eastWingW >= 4 ? 2 + ((caveIndex + 1) % 2) : 0;

    stampAsymmetricCaveMassif({
      massif: m,
      massifIndex: caveIndex,
      seed,
      maxMountainTier: profile.maxMountainTier,
      terrainMatrix: finalWaterSanitized,
      heightmap,
      width: W,
      height: H,
      protectSouthBandX: { minX: gateMinX, maxX: gateMaxX },
      westBotInset,
      eastBotInset
    });

    if (!m.omitStairs) {
      placedStairs.push({ x: stairX, y: maxY, tier: 1 });
    }
    caveIndex++;
    const caveNames = ['Cueva de la Sierra', 'Túnel Rocoso', 'Gruta Granito'] as const;
    caveSites.push({
      id: m.caveId,
      x: m.caveX ?? caveX,
      y: maxY,
      name: m.caveName ?? caveNames[(caveIndex - 1) % caveNames.length]!
    });
  }

  // 7a-1. Prune any 1-tile-wide freshwater slivers accidentally created by coastal or mountain land stamps
  for (let pass = 0; pass < 4; pass++) {
    let pruned = false;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (outerOcean[y]?.[x]) continue;
        const t = finalWaterSanitized[y]?.[x];
        if (t !== 'water' && t !== 'water_deep') continue;
        const leftW =
          finalWaterSanitized[y]?.[x - 1] === 'water' ||
          finalWaterSanitized[y]?.[x - 1] === 'water_deep';
        const rightW =
          finalWaterSanitized[y]?.[x + 1] === 'water' ||
          finalWaterSanitized[y]?.[x + 1] === 'water_deep';
        const upW =
          finalWaterSanitized[y - 1]?.[x] === 'water' ||
          finalWaterSanitized[y - 1]?.[x] === 'water_deep';
        const downW =
          finalWaterSanitized[y + 1]?.[x] === 'water' ||
          finalWaterSanitized[y + 1]?.[x] === 'water_deep';
        if ((!leftW && !rightW) || (!upW && !downW)) {
          finalWaterSanitized[y]![x] = 'grass';
          pruned = true;
        }
      }
    }
    if (!pruned) break;
  }

  // 7a-2. Raise internal mountain cliff reliefs inside wide mountain_pass / league_approach routes
  const stampInternalRelief = (rel: RouteInternalReliefSpec): void => {
    if (rel.box.w < 5 || rel.box.h < 5) return;
    const rMinX = rel.box.x;
    const rMaxX = rel.box.x + rel.box.w - 1;
    const rMinY = rel.box.y;
    const rMaxY = rel.box.y + rel.box.h - 1;
    for (let ry = rMinY; ry <= rMaxY; ry++) {
      for (let rx = rMinX; rx <= rMaxX; rx++) {
        if (finalWaterSanitized[ry]?.[rx] === 'grass') {
          heightmap[ry]![rx] = rel.tier;
        }
      }
    }
    if (rel.stairX !== undefined) {
      placedStairs.push({ x: rel.stairX, y: rMaxY, tier: rel.tier });
    }
  };

  for (const r of routes) {
    for (const rel of r.internalReliefs ?? []) {
      stampInternalRelief(rel);
    }
  }

  // 7b. On 256x256, Continuous Quantile Field-Driven Mountain Fill across ALL safe exterior wilderness!
  //     Replaces fixed small blocks with true sweeping mountain ranges & rock canyons that can wall
  //     BOTH sides of entire routes (when mountainCoverage is high) or vanish completely (pure woodland)!
  const maxSurfLaunchApronSpan = 86 as const;
  const groundLeagueCliffClearance = 4 as const;
  const surfLaunchAprons: RectBox[] = [];
  for (const surf of surfCities) {
    const nearestMainland = mainlandCities
      .filter((c) => c.poiType !== 'pokemon_league')
      .sort((a, b) => {
        const da = Math.hypot(
          a.box.x + a.box.w / 2 - (surf.box.x + surf.box.w / 2),
          a.box.y + a.box.h / 2 - (surf.box.y + surf.box.h / 2)
        );
        const db = Math.hypot(
          b.box.x + b.box.w / 2 - (surf.box.x + surf.box.w / 2),
          b.box.y + b.box.h / 2 - (surf.box.y + surf.box.h / 2)
        );
        return da - db;
      })[0];
    if (!nearestMainland) continue;
    const cBox = nearestMainland.box;
    const sBox = surf.box;
    const minX = Math.max(0, Math.min(cBox.x, sBox.x) - 2);
    const minY = Math.max(0, Math.min(cBox.y, sBox.y) - 2);
    const maxX = Math.min(W, Math.max(cBox.x + cBox.w, sBox.x + sBox.w) + 2);
    const maxY = Math.min(H, Math.max(cBox.y + cBox.h, sBox.y + sBox.h) + 2);
    if (maxX - minX <= maxSurfLaunchApronSpan && maxY - minY <= maxSurfLaunchApronSpan) {
      surfLaunchAprons.push({ x: minX, y: minY, w: maxX - minX, h: maxY - minY });
    }
  }

  if (
    isLarge256 &&
    !isStrictCanonical &&
    profile.mountainCoverage >= PARCEL_ENGINE_TUNING.mountainMinCoverage &&
    profile.maxMountainTier >= 1
  ) {
    const blockedBoxes: RectBox[] = [
      ...mainlandCities.map((c) =>
        c.poiType === 'pokemon_league' && c.elevation === 0
          ? {
              x: c.box.x - groundLeagueCliffClearance,
              y: c.box.y - groundLeagueCliffClearance,
              w: c.box.w + groundLeagueCliffClearance * 2,
              h: c.box.h + groundLeagueCliffClearance * 2
            }
          : c.box
      ),
      ...surfCities.map((c) => c.box),
      ...surfLaunchAprons,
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
      })),
      ...(bp.oceanicIslets ?? []).map((isl) => ({
        x: isl.box.x - 2,
        y: isl.box.y - 2,
        w: isl.box.w + 4,
        h: isl.box.h + 4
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
      if (
        city.elevation > 0 ||
        city.hasPort ||
        city.isSurfOnly ||
        city.personality === 'league_sanctuary'
      ) {
        continue;
      }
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

      // North crown behind the city + flanking west/east cliff walls (>= 5-tile thick massifs)
      const amphOuterSpan = 6 as const;
      const amphSideSpan = 5 as const;
      raiseAmphSpan(x - amphSideSpan, x + w + 4, y - amphOuterSpan, y - 2);
      raiseAmphSpan(x - amphOuterSpan, x - 2, y - 2, y + h - 4);
      raiseAmphSpan(x + w + 1, x + w + amphSideSpan, y - 2, y + h - 4);
    }
  }

  // 7e. Raise volcanic_crag secondary island cliffs & eliminate enclosed inaccessible mountain courtyards (Block 10D)
  raiseVolcanicCragIsletRelief({
    islets: bp.oceanicIslets ?? [],
    terrainMatrix: finalWaterSanitized,
    heightmap,
    width: W,
    height: H
  });
  eliminateEnclosedMountainCourtyards(
    heightmap,
    finalWaterSanitized,
    [
      ...mainlandCities.map((c) => c.box),
      ...surfCities.map((c) => c.box),
      ...routes.flatMap((r) => r.segments),
      bp.portEsplanadeBox,
      ...caveSites.map((cs) => ({ x: cs.x - 2, y: cs.y, w: 5, h: 4 }))
    ],
    W,
    H
  );

  const leagueMassifRect = massifs.find((m) => m.isLeaguePlateau)?.box;
  const isInsideLeagueMassif = (px: number, py: number): boolean =>
    Boolean(
      leagueMassifRect &&
      px >= leagueMassifRect.x &&
      px < leagueMassifRect.x + leagueMassifRect.w &&
      py >= leagueMassifRect.y &&
      py < leagueMassifRect.y + leagueMassifRect.h
    );

  const MIN_MOUNTAIN_SPAN_TILES = 4 as const;
  const hasThinCrossSpanAtTier = (cx: number, cy: number, tier: number): boolean => {
    let hRun = 1;
    for (
      let lx = cx - 1;
      lx >= 0 && (heightmap[cy]?.[lx] ?? 0) >= tier && hRun < MIN_MOUNTAIN_SPAN_TILES;
      lx--
    )
      hRun++;
    for (
      let rx = cx + 1;
      rx < W && (heightmap[cy]?.[rx] ?? 0) >= tier && hRun < MIN_MOUNTAIN_SPAN_TILES;
      rx++
    )
      hRun++;
    if (hRun < MIN_MOUNTAIN_SPAN_TILES) return true;
    let vRun = 1;
    for (
      let uy = cy - 1;
      uy >= 0 && (heightmap[uy]?.[cx] ?? 0) >= tier && vRun < MIN_MOUNTAIN_SPAN_TILES;
      uy--
    )
      vRun++;
    for (
      let dy = cy + 1;
      dy < H && (heightmap[dy]?.[cx] ?? 0) >= tier && vRun < MIN_MOUNTAIN_SPAN_TILES;
      dy++
    )
      vRun++;
    return vRun < MIN_MOUNTAIN_SPAN_TILES;
  };

  // Sanitize all elevation tiers (L = 3, 2, 1) against thin ridges (<=4), south jags, steep drops & 2x2 diagonal pinches!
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
        const isThinWallSliver =
          !isInsideLeagueMassif(x, y) &&
          (hasThinCrossSpanAtTier(x, y, tier) ||
            isElongatedThinSliver(
              heightmap,
              x,
              y,
              tier,
              W,
              H,
              true,
              PARCEL_SLIVER_MIN_LEN,
              PARCEL_SLIVER_MAX_THICKNESS
            ) ||
            isElongatedThinSliver(
              heightmap,
              x,
              y,
              tier,
              W,
              H,
              false,
              PARCEL_SLIVER_MIN_LEN,
              PARCEL_SLIVER_MAX_THICKNESS
            ));

        if (
          isOneTileRidgeOrPeak ||
          isSingleColSouthJag ||
          isSingleRowSouthJag ||
          isSteepDrop ||
          isDiagPinch ||
          isThinWallSliver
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
  const tunnelMassifBoxes: readonly RectBox[] = massifs
    .filter((m) => Boolean(m.tunnel))
    .map((m) => m.box);
  const isInsideTunnelMassif = (sx: number, sy: number): boolean =>
    tunnelMassifBoxes.some(
      (box) =>
        sx >= box.x - 2 && sx <= box.x + box.w + 2 && sy >= box.y - 2 && sy <= box.y + box.h + 8
    );
  const hasClearGrassLanding = (sx: number, sy: number): boolean => {
    for (let dy = 1; dy <= 2; dy++) {
      for (let dx = 0; dx <= 1; dx++) {
        if (
          finalWaterSanitized[sy + dy]?.[sx + dx] !== 'grass' ||
          (heightmap[sy + dy]?.[sx + dx] ?? 0) !== 0
        ) {
          return false;
        }
      }
    }
    return true;
  };
  const validStairs: MountainStairLocation[] = placedStairs.filter((st) => {
    if (isInsideTunnelMassif(st.x, st.y)) return false;
    const cL = initialMtnResolved.cellDetails[st.y]?.[st.x];
    const cR = initialMtnResolved.cellDetails[st.y]?.[st.x + 1];
    if (cL?.role !== 'edge_south_top' || cR?.role !== 'edge_south_top') return false;
    return (st.tier ?? 1) > 1 || hasClearGrassLanding(st.x, st.y);
  });
  placedStairs.length = 0;
  placedStairs.push(...validStairs);

  // Re-anchor every cave entrance onto a solid south-facing cliff wall (prevents 1-tile detached caves after mountain pruning)
  const CAVE_WALL_SNAP_MAX_NORTH_DY = 10 as const;
  const CAVE_WALL_SNAP_DX_OFFSETS = [0, -1, 1, -2, 2] as const;
  const isSolidSouthCaveWall = (cx: number, cy: number): boolean => {
    if (cx < 2 || cx >= W - 2 || cy < 2 || cy >= H - 2) return false;
    return (
      (heightmap[cy]?.[cx] ?? 0) >= 1 &&
      (heightmap[cy - 1]?.[cx] ?? 0) >= 1 &&
      (heightmap[cy]?.[cx - 1] ?? 0) >= 1 &&
      (heightmap[cy]?.[cx + 1] ?? 0) >= 1 &&
      (heightmap[cy + 1]?.[cx] ?? 0) === 0 &&
      initialMtnResolved.cellDetails[cy]?.[cx]?.role === 'edge_south_top'
    );
  };
  const anchoredCaveSites: SculptedCaveSite[] = [];
  for (const site of caveSites) {
    if (isSolidSouthCaveWall(site.x, site.y)) {
      anchoredCaveSites.push(site);
      continue;
    }
    let snapped: { readonly x: number; readonly y: number } | null = null;
    for (let stepY = 1; stepY <= CAVE_WALL_SNAP_MAX_NORTH_DY && !snapped; stepY++) {
      for (const dx of CAVE_WALL_SNAP_DX_OFFSETS) {
        const tx = site.x + dx;
        const ty = site.y - stepY;
        if (isSolidSouthCaveWall(tx, ty)) {
          snapped = { x: tx, y: ty };
          break;
        }
      }
    }
    if (snapped) {
      anchoredCaveSites.push({ ...site, x: snapped.x, y: snapped.y });
    }
  }
  caveSites.length = 0;
  caveSites.push(...anchoredCaveSites);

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
      if (isInsideTunnelMassif(st.x, st.y)) continue;
      placedStairs.push({ x: st.x, y: st.y, tier });
    }
  }

  return {
    terrainMatrix: finalWaterSanitized,
    heightmap,
    placedStairs,
    caveSites,
    urbanPondsByCity,
    surfRoutePlans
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
  const cityBoxes = bp.cities.map((c) => c.box);

  const isInsideAnyCity = (x: number, y: number): boolean => {
    for (const b of cityBoxes) {
      if (x >= b.x - 1 && x <= b.x + b.w && y >= b.y - 1 && y <= b.y + b.h) return true;
    }
    return false;
  };

  // Authentic FireRed Ground Discipline (Option A):
  //   - Uniform classic 'temperate_meadow' (poke_grass_plain.png) across standard towns, routes & Pokemon League
  //     (so stone plaza borders sit cleanly on grass without a clashing gravel rectangle underneath)
  //   - 'viridian_forest' (poke_grass_meadow_* soft light meadow) ONLY in open route/forest clearings
  const biomeGrid: MacroBiome[][] = Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x): MacroBiome => {
      if ((heightmap[y]?.[x] ?? 0) > 0) return 'temperate_meadow';
      if (terrainMatrix[y]?.[x] !== 'grass') return 'temperate_meadow';
      if (!isLarge256) return 'temperate_meadow';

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

function doesTreeOverlapMountainFoot(
  tree: TreePlacement,
  occupiedFootCells: readonly (readonly boolean[])[]
): boolean {
  for (let dy = 0; dy < tree.height; dy++) {
    for (let dx = 0; dx < tree.width; dx++) {
      if (occupiedFootCells[tree.y + dy]?.[tree.x + dx]) {
        return true;
      }
    }
  }
  return false;
}

function pruneOverlappingInternalTrees(
  board: WorldOccupancyBoard,
  extraInternalTrees: readonly TreePlacement[],
  pathGrid: readonly (readonly boolean[])[],
  occupiedFootCells: readonly (readonly boolean[])[]
): TreePlacement[] {
  const valid: TreePlacement[] = [];
  for (const t of extraInternalTrees) {
    if (doesTreeOverlapPath(t, pathGrid) || doesTreeOverlapMountainFoot(t, occupiedFootCells)) {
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
  const trees: TreePlacement[] = pruneOverlappingInternalTrees(
    board,
    extraInternalTrees,
    pathGrid,
    continent.resolvedMountain.occupiedFootCells
  );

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
      // Block 10D.4: allow mixed 3x4 Emerald/Autumn Oaks up to 1 tile outside playable boxes
      // (breaking up robotic military | | | | pine walls around Leagues and routes while keeping zero intrusion!)
      if (isNearPlayableBox(tx + 1, ty, 1)) continue;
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

  // Pass 2b: Organic noise-staggered 2x3 Pines across exterior wilderness (prevents robotic military stripes — 10D.4)
  const pineStaggerFreq = 0.14 as const;
  for (let ty = 2; ty < H - 3; ty += 2) {
    for (let tx = 2; tx < W - 3; tx += 2) {
      const microShift =
        (Math.floor(ty / 2) +
          (edgeNoise.noise2D(tx * pineStaggerFreq, ty * pineStaggerFreq) > 0 ? 1 : 0)) %
        2;
      const sx = tx + microShift;
      if (sx >= W - 3) continue;
      if (!board.tryClaimTree(sx, ty, PINE_W, PINE_H)) continue;
      trees.push({ x: sx, y: ty, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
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

const WALKABLE_PARCEL_OWNERS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'beach',
  'road',
  'plaza',
  'bridge',
  'doorstep',
  'tall_grass',
  'ledge',
  'flower',
  'mountain_stair',
  'grass_open',
  'mountain_floor'
]);

function buildTransitableGrid(
  board: WorldOccupancyBoard,
  playableBoxes: readonly ParcelBoxRect[]
): boolean[][] {
  const W = board.width;
  const H = board.height;
  const inPlayableBox = new Uint8Array(W * H);

  for (const b of playableBoxes) {
    const x0 = Math.max(0, b.x);
    const y0 = Math.max(0, b.y);
    const x1 = Math.min(W, b.x + b.w);
    const y1 = Math.min(H, b.y + b.h);
    for (let y = y0; y < y1; y++) {
      const rowOff = y * W;
      for (let x = x0; x < x1; x++) {
        inPlayableBox[rowOff + x] = 1;
      }
    }
  }

  return Array.from({ length: H }, (_, y) => {
    const rowOff = y * W;
    return Array.from({ length: W }, (_, x) => {
      if (inPlayableBox[rowOff + x] !== 1) return false;
      return WALKABLE_PARCEL_OWNERS.has(board.getOwner(x, y));
    });
  });
}

const PARCEL_OPEN_GRASS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>(['grass_open']);

/**
 * Step 3b: Stamps authentic Game Freak off-road HM Cut/Strength shortcut alcoves (framed organically
 * by interlocking Viridian pines or connected wooden fences — ZERO main-road blocks, ZERO boulder walls!)
 * and clean Route Micro-Vignettes (Berry Seedling Gardens & Explorer Camps — 0 broken sprites!).
 */
function placeParcelObstaclesAndVignettes(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  bp: ParcelRegionBlueprint,
  pathGrid: boolean[][],
  gatedRouteNumbers: ReadonlySet<number>,
  internalTrees: TreePlacement[],
  wildernessProps: WildernessPropPlacement[],
  rng: () => number,
  skipProceduralRouteGates = false
): {
  readonly progressionObstacles: readonly ProgressionObstacle[];
  readonly microVignettes: readonly MicroVignette[];
  readonly hmBlockedRouteIds: ReadonlySet<string>;
} {
  const progressionObstacles: ProgressionObstacle[] = [];
  const microVignettes: MicroVignette[] = [];
  const isXLarge400 = bp.width >= PARCEL_ENGINE_TUNING.xlargeMapSize;
  const isLarge256 = bp.width >= PARCEL_ENGINE_TUNING.largeMapSize;
  const maxRouteGates = skipProceduralRouteGates ? 0 : isXLarge400 ? 2 : 1;
  const maxSecretAlcoves = isXLarge400 ? 2 : isLarge256 ? 2 : 1;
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
  let routeGateCount = 0;
  const hmBlockedRouteIds = new Set<string>();

  // Pass 1: Authentic Game Freak Metroidvania Region-Gating Branch Routes (MO01 Cut + MO04 Strength)
  // framed naturally by interlocking pines + connected wooden fence wings — ZERO gray boulder walls!
  const cityProgById = new Map<string, number>(bp.cities.map((c) => [c.id, c.progressionIndex]));
  const gateCandidates = [...bp.routes]
    .filter((r) => r.fromId !== r.toId && r.coastalBridge === undefined)
    .sort((a, b) => {
      const aLeague = a.fromId === 'pokemon_league' || a.toId === 'pokemon_league' ? 0 : 1;
      const bLeague = b.fromId === 'pokemon_league' || b.toId === 'pokemon_league' ? 0 : 1;
      if (aLeague !== bLeague) return aLeague - bLeague;
      const aNoGate = gatedRouteNumbers.has(a.routeNumber) ? 1 : 0;
      const bNoGate = gatedRouteNumbers.has(b.routeNumber) ? 1 : 0;
      if (aNoGate !== bNoGate) return aNoGate - bNoGate;
      const aProg = Math.max(cityProgById.get(a.fromId) ?? 0, cityProgById.get(a.toId) ?? 0);
      const bProg = Math.max(cityProgById.get(b.fromId) ?? 0, cityProgById.get(b.toId) ?? 0);
      return bProg - aProg;
    });

  const tryStampGateOnRoute = (
    rSpec: ParcelRegionBlueprint['routes'][number],
    wantStrength: boolean,
    obstacleId: string
  ): boolean =>
    rSpec.segments.some((candSeg) =>
      tryStampNaturalRouteHmGate({
        board,
        continent,
        bp,
        route: rSpec,
        seg: candSeg,
        pathGrid,
        wantStrength,
        obstacleId,
        rng,
        internalTrees,
        wildernessProps,
        progressionObstacles
      })
    );

  // Try ranked Metroidvania plans (single cut-edge routes first, then 2-route late-game wing pairs)
  // until one real mainland zone/wing is cleanly sealed by natural pine + wooden-fence HM gates!
  const metroidvaniaPlans =
    maxRouteGates > 0
      ? findMetroidvaniaHmGateRoutePlans({
          bp,
          eligibleRoutes: gateCandidates
        })
      : [];
  let gatedWingComplete = false;
  for (const plan of metroidvaniaPlans) {
    if (gatedWingComplete || routeGateCount >= maxRouteGates) break;
    if (plan.length > maxRouteGates - routeGateCount) continue;
    const snapObsLen = progressionObstacles.length;
    const snapTreeLen = internalTrees.length;
    const snapPropLen = wildernessProps.length;
    const snapGateCount = routeGateCount;
    const snapCutCount = cutCount;
    const snapStrengthCount = strengthCount;
    const snapBlockedIds = new Set(hmBlockedRouteIds);
    let planHits = 0;
    for (const step of plan) {
      if (hmBlockedRouteIds.has(step.route.id)) {
        planHits++;
        continue;
      }
      const wantStrength = step.requiredBadge === 4;
      const obstacleId = wantStrength
        ? `hm_strength_${strengthCount + 1}`
        : `hm_cut_${cutCount + 1}`;
      if (tryStampGateOnRoute(step.route, wantStrength, obstacleId)) {
        hmBlockedRouteIds.add(step.route.id);
        routeGateCount++;
        planHits++;
        if (wantStrength) strengthCount++;
        else cutCount++;
      } else {
        break;
      }
    }
    if (planHits === plan.length) {
      gatedWingComplete = true;
    } else {
      progressionObstacles.length = snapObsLen;
      internalTrees.length = snapTreeLen;
      wildernessProps.length = snapPropLen;
      routeGateCount = snapGateCount;
      cutCount = snapCutCount;
      strengthCount = snapStrengthCount;
      hmBlockedRouteIds.clear();
      for (const id of snapBlockedIds) hmBlockedRouteIds.add(id);
    }
  }

  for (const requireCityGating of [true, false] as const) {
    if (!requireCityGating && gatedWingComplete) break;
    if (routeGateCount >= maxRouteGates) break;
    for (const rSpec of gateCandidates) {
      if (routeGateCount >= maxRouteGates) break;
      if (hmBlockedRouteIds.has(rSpec.id)) continue;
      const isLeagueRoute = rSpec.fromId === 'pokemon_league' || rSpec.toId === 'pokemon_league';
      const wantStrength = isLeagueRoute || (cutCount > 0 && strengthCount === 0);
      const reqBadge: 2 | 4 = wantStrength ? 4 : 2;
      const verdict = evaluateMetroidvaniaHmGateRoute({
        bp,
        alreadyBlockedRouteIds: hmBlockedRouteIds,
        candidate: rSpec,
        requiredBadge: reqBadge,
        requireCityGating
      });
      if (!verdict.safe) continue;

      const obstacleId = wantStrength
        ? `hm_strength_${strengthCount + 1}`
        : `hm_cut_${cutCount + 1}`;
      if (tryStampGateOnRoute(rSpec, wantStrength, obstacleId)) {
        hmBlockedRouteIds.add(rSpec.id);
        routeGateCount++;
        if (wantStrength) strengthCount++;
        else cutCount++;
      }
    }
  }

  // Pass 2: Secret off-road HM treasure alcoves (fenced meadows & forest-edge pine hideouts) for hidden Poké Balls!
  let secretCount = 0;
  const alcoveCandidates = [...bp.routes]
    .filter(
      (r) =>
        !hmBlockedRouteIds.has(r.id) &&
        !gatedRouteNumbers.has(r.routeNumber) &&
        r.coastalBridge === undefined
    )
    .sort((a, b) => {
      const aArea = a.segments.reduce((acc, s) => acc + s.w * s.h, 0);
      const bArea = b.segments.reduce((acc, s) => acc + s.w * s.h, 0);
      return bArea - aArea;
    });

  for (const rSpec of alcoveCandidates) {
    if (secretCount >= maxSecretAlcoves) break;
    const wantStrength = cutCount > strengthCount && strengthCount < 2;
    const obstacleId = wantStrength ? `hm_strength_${strengthCount + 1}` : `hm_cut_${cutCount + 1}`;
    const preferFencedStyle = !wantStrength;
    for (const candSeg of rSpec.segments) {
      const placed = tryStampOffRoadHmShortcut({
        board,
        continent,
        seg: candSeg,
        pathGrid,
        personality: rSpec.personality,
        wantStrength,
        preferFencedStyle,
        obstacleId,
        rng,
        internalTrees,
        wildernessProps,
        progressionObstacles
      });
      if (placed) {
        secretCount++;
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

  return { progressionObstacles, microVignettes, hmBlockedRouteIds };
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

const SEA_BOX_LAUNCH_PAD = 2 as const;
const SEA_BOX_WALK_BFS_PAD = 4 as const;
const PORT_PIER_LAUNCH_X_OFFSET = 3 as const;
const PORT_PIER_LAUNCH_Y_OFFSET = 10 as const;

function pointInsideParcelRects(
  x: number,
  y: number,
  rects: readonly ParcelBoxRect[],
  pad: number
): boolean {
  for (const r of rects) {
    if (x >= r.x - pad && x < r.x + r.w + pad && y >= r.y - pad && y < r.y + r.h + pad) {
      return true;
    }
  }
  return false;
}

function isOceanWaterTile(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  x: number,
  y: number,
  W: number,
  H: number
): boolean {
  const margin = 4;
  if (x < margin || x >= W - margin || y < margin || y >= H - margin) return false;
  if (bridgeGrid[y]?.[x]) return false;
  const t = terrainMatrix[y]?.[x];
  return t === 'water' || t === 'water_deep';
}

interface CoastalLaunchSearchOptions {
  readonly poi: POINode;
  readonly seaBoxes: readonly ParcelBoxRect[];
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly heightmap: readonly (readonly number[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly buildingMask: Uint8Array;
  readonly portDockOrigin: { readonly x: number; readonly y: number };
  readonly width: number;
  readonly height: number;
}

function findCoastalLaunchPointForPoi(
  opts: CoastalLaunchSearchOptions
): { readonly x: number; readonly y: number } | null {
  const {
    poi,
    seaBoxes,
    terrainMatrix,
    heightmap,
    bridgeGrid,
    buildingMask,
    portDockOrigin,
    width: W,
    height: H
  } = opts;

  if (poi.hasPort) {
    const pierX = portDockOrigin.x + PORT_PIER_LAUNCH_X_OFFSET;
    const pierY = portDockOrigin.y + PORT_PIER_LAUNCH_Y_OFFSET;
    if (
      pointInsideParcelRects(pierX, pierY, seaBoxes, SEA_BOX_LAUNCH_PAD) &&
      isOceanWaterTile(terrainMatrix, bridgeGrid, pierX, pierY, W, H)
    ) {
      return { x: pierX, y: pierY };
    }
  }

  const poiRects = getPoiMosaicRects(poi);
  const walkZones: readonly ParcelBoxRect[] = [...poiRects, ...seaBoxes];
  const visited = new Uint8Array(W * H);
  const queue: number[] = [];

  const x0 = Math.max(0, poi.gridX);
  const x1 = Math.min(W - 1, poi.gridX + poi.footprint.width - 1);
  const y0 = Math.max(0, poi.gridY);
  const y1 = Math.min(H - 1, poi.gridY + poi.footprint.height - 1);

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const idx = y * W + x;
      if (buildingMask[idx] || (heightmap[y]?.[x] ?? 0) > 0) continue;
      const t = terrainMatrix[y]?.[x];
      if (t === 'water' || t === 'water_deep') continue;
      visited[idx] = 1;
      queue.push(idx);
    }
  }

  const deltas = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ] as const;

  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head]!;
    const cx = cur % W;
    const cy = Math.floor(cur / W);

    for (const [dx, dy] of deltas) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      if (
        isOceanWaterTile(terrainMatrix, bridgeGrid, nx, ny, W, H) &&
        pointInsideParcelRects(nx, ny, seaBoxes, SEA_BOX_LAUNCH_PAD)
      ) {
        return { x: nx, y: ny };
      }
      const nIdx = ny * W + nx;
      if (visited[nIdx] || buildingMask[nIdx]) continue;
      if ((heightmap[ny]?.[nx] ?? 0) > 0) continue;
      const terr = terrainMatrix[ny]?.[nx];
      const isBridge = Boolean(bridgeGrid[ny]?.[nx]);
      if ((terr === 'water' || terr === 'water_deep') && !isBridge) continue;
      if (!pointInsideParcelRects(nx, ny, walkZones, SEA_BOX_WALK_BFS_PAD)) continue;
      visited[nIdx] = 1;
      queue.push(nIdx);
    }
  }

  return null;
}

interface TraceOceanSurfOptions {
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly start: { readonly x: number; readonly y: number };
  readonly islandBox: RectBox;
  readonly width: number;
  readonly height: number;
  readonly allowedBoxes?: readonly ParcelBoxRect[];
}

/**
 * Traces a continuous navigable shallow-ocean Surf channel via BFS over open ocean water
 * from the departure launch point to any Badge 5+ Surf Island coast (North, South, East, or West).
 * When `allowedBoxes` is provided, keeps the BFS path strictly inside the maritime boxes.
 */
function traceOceanSurfWaypoints(
  opts: TraceOceanSurfOptions
): readonly { readonly x: number; readonly y: number }[] {
  const { terrainMatrix, bridgeGrid, start, islandBox, width: W, height: H, allowedBoxes } = opts;
  const margin = 4;
  const isNavigableOcean = (x: number, y: number): boolean => {
    if (x < margin || x >= W - margin || y < margin || y >= H - margin) return false;
    if (bridgeGrid[y]?.[x]) return false;
    const t = terrainMatrix[y]?.[x];
    if (t !== 'water' && t !== 'water_deep') return false;
    if (allowedBoxes && allowedBoxes.length > 0) {
      return pointInsideParcelRects(x, y, allowedBoxes, 1);
    }
    return true;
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
      const isSilence = silenceBridgeKeys.has(`${x}_${y}`);
      const hSliverGrazesShore =
        !isSilence && !bN && !bS && (!isWater(x, y - 1) || !isWater(x, y + 1));
      const vSliverGrazesShore =
        !isSilence && !bW && !bE && (!isWater(x - 1, y) || !isWater(x + 1, y));
      const extended =
        !hSliverGrazesShore &&
        !vSliverGrazesShore &&
        ((!bN &&
          !bS &&
          (tryExtendBridge(x, y - 1, isSilence) || tryExtendBridge(x, y + 1, isSilence))) ||
          (!bW &&
            !bE &&
            (tryExtendBridge(x - 1, y, isSilence) || tryExtendBridge(x + 1, y, isSilence))));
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

function isAllBridge3x3BoxAt(
  bridgeGrid: readonly (readonly boolean[])[],
  rx: number,
  ry: number
): boolean {
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 3; dx++) {
      if (!bridgeGrid[ry + dy]?.[rx + dx]) return false;
    }
  }
  return true;
}

function isBridgeCellIn3x3Deck(
  bridgeGrid: readonly (readonly boolean[])[],
  cx: number,
  cy: number
): boolean {
  for (let ry = cy - 2; ry <= cy; ry++) {
    for (let rx = cx - 2; rx <= cx; rx++) {
      if (isAllBridge3x3BoxAt(bridgeGrid, rx, ry)) return true;
    }
  }
  return false;
}

function findDeadEndSilenceCapPair(
  bridgeGrid: readonly (readonly boolean[])[],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  x: number,
  y: number
): readonly [number, number] | null {
  const isWater = (cx: number, cy: number): boolean => {
    const t = terrainMatrix[cy]?.[cx];
    return t === 'water' || t === 'water_deep';
  };
  const isFreeWater = (cx: number, cy: number): boolean => !bridgeGrid[cy]?.[cx] && isWater(cx, cy);

  if (bridgeGrid[y]?.[x + 1] && !isBridgeCellIn3x3Deck(bridgeGrid, x + 1, y)) {
    const flanksOpen = isFreeWater(x - 1, y) && isFreeWater(x + 2, y);
    if (
      flanksOpen &&
      isFreeWater(x, y + 1) &&
      isFreeWater(x + 1, y + 1) &&
      bridgeGrid[y - 1]?.[x] &&
      bridgeGrid[y - 1]?.[x + 1]
    ) {
      return [x + 1, y];
    }
    if (
      flanksOpen &&
      isFreeWater(x, y - 1) &&
      isFreeWater(x + 1, y - 1) &&
      bridgeGrid[y + 1]?.[x] &&
      bridgeGrid[y + 1]?.[x + 1]
    ) {
      return [x + 1, y];
    }
  }

  if (bridgeGrid[y + 1]?.[x] && !isBridgeCellIn3x3Deck(bridgeGrid, x, y + 1)) {
    const flanksOpen = isFreeWater(x, y - 1) && isFreeWater(x, y + 2);
    if (
      flanksOpen &&
      isFreeWater(x + 1, y) &&
      isFreeWater(x + 1, y + 1) &&
      bridgeGrid[y]?.[x - 1] &&
      bridgeGrid[y + 1]?.[x - 1]
    ) {
      return [x, y + 1];
    }
    if (
      flanksOpen &&
      isFreeWater(x - 1, y) &&
      isFreeWater(x - 1, y + 1) &&
      bridgeGrid[y]?.[x + 1] &&
      bridgeGrid[y + 1]?.[x + 1]
    ) {
      return [x, y + 1];
    }
  }
  return null;
}

function pruneDeadEndSilenceBridgeCapsOnce(
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  bridgeGrid: boolean[][],
  continent: ContinentMapResult,
  portDockBridgeKeys: ReadonlySet<string>,
  silenceBridgeKeys: Set<string>
): boolean {
  const { width: W, height: H, terrainMatrix } = continent;
  let changed = false;
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const key = `${x}_${y}`;
      if (!bridgeGrid[y]?.[x] || !silenceBridgeKeys.has(key) || portDockBridgeKeys.has(key)) {
        continue;
      }
      if (isBridgeCellIn3x3Deck(bridgeGrid, x, y)) continue;
      const partner = findDeadEndSilenceCapPair(bridgeGrid, terrainMatrix, x, y);
      if (!partner) continue;
      const [px, py] = partner;
      const pKey = `${px}_${py}`;
      if (portDockBridgeKeys.has(pKey)) continue;
      bridgeGrid[y]![x] = false;
      pathGrid[y]![x] = false;
      silenceBridgeKeys.delete(key);
      board.setOwner(x, y, 'ocean');
      bridgeGrid[py]![px] = false;
      pathGrid[py]![px] = false;
      silenceBridgeKeys.delete(pKey);
      board.setOwner(px, py, 'ocean');
      changed = true;
    }
  }
  return changed;
}

interface InlandBridgeComponentInfo {
  readonly cells: readonly number[];
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly landN: number;
  readonly landS: number;
  readonly landW: number;
  readonly landE: number;
  readonly isSpecial: boolean;
}

function collectInlandBridgeComponent(
  start: number,
  bridgeGrid: readonly (readonly boolean[])[],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  portDockBridgeKeys: ReadonlySet<string>,
  silenceBridgeKeys: ReadonlySet<string>,
  W: number,
  H: number,
  seen: Uint8Array
): InlandBridgeComponentInfo {
  const isWater = (cx: number, cy: number): boolean => {
    const t = terrainMatrix[cy]?.[cx];
    return t === 'water' || t === 'water_deep';
  };
  const isDryLand = (cx: number, cy: number): boolean =>
    cx >= 0 && cx < W && cy >= 0 && cy < H && !bridgeGrid[cy]?.[cx] && !isWater(cx, cy);

  const cells: number[] = [start];
  seen[start] = 1;
  let isSpecial = false;
  let minX = start % W;
  let maxX = minX;
  let minY = Math.floor(start / W);
  let maxY = minY;

  for (let i = 0; i < cells.length; i++) {
    const cur = cells[i]!;
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    const key = `${cx}_${cy}`;
    if (portDockBridgeKeys.has(key) || silenceBridgeKeys.has(key)) isSpecial = true;
    if (cx < minX) minX = cx;
    if (cx > maxX) maxX = cx;
    if (cy < minY) minY = cy;
    if (cy > maxY) maxY = cy;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx >= 0 && nx < W && ny >= 0 && ny < H && bridgeGrid[ny]?.[nx] && !seen[ny * W + nx]) {
        seen[ny * W + nx] = 1;
        cells.push(ny * W + nx);
      }
    }
  }

  let landN = 0;
  let landS = 0;
  let landW = 0;
  let landE = 0;
  for (const cur of cells) {
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    if (isDryLand(cx, cy - 1)) landN++;
    if (isDryLand(cx, cy + 1)) landS++;
    if (isDryLand(cx - 1, cy)) landW++;
    if (isDryLand(cx + 1, cy)) landE++;
  }

  return { cells, minX, maxX, minY, maxY, landN, landS, landW, landE, isSpecial };
}

function resolveShoreGrazingInlandDir(
  info: InlandBridgeComponentInfo
): readonly [number, number] | null {
  if (info.isSpecial) return null;
  const bw = info.maxX - info.minX + 1;
  const bh = info.maxY - info.minY + 1;
  const horizBroadside =
    bw >= bh &&
    bw >= 3 &&
    ((info.landN >= Math.ceil(bw * 0.5) && info.landS === 0) ||
      (info.landS >= Math.ceil(bw * 0.5) && info.landN === 0));
  if (horizBroadside) {
    return info.landS > info.landN ? [0, 1] : [0, -1];
  }
  const vertBroadside =
    bh > bw &&
    bh >= 3 &&
    ((info.landW >= Math.ceil(bh * 0.5) && info.landE === 0) ||
      (info.landE >= Math.ceil(bh * 0.5) && info.landW === 0));
  if (vertBroadside) {
    return info.landE > info.landW ? [1, 0] : [-1, 0];
  }
  const cornerNibble =
    bw <= 2 &&
    bh <= 2 &&
    !(info.landN > 0 && info.landS > 0) &&
    !(info.landW > 0 && info.landE > 0) &&
    (info.landN > 0 || info.landS > 0) &&
    (info.landW > 0 || info.landE > 0);
  if (cornerNibble) {
    return info.landS > info.landN ? [0, 1] : [0, -1];
  }
  return null;
}

function stampInlandDryBypassForGrazedBridge(
  info: InlandBridgeComponentInfo,
  inlandDir: readonly [number, number],
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  bridgeGrid: readonly (readonly boolean[])[],
  continent: ContinentMapResult,
  buildingMask: readonly (readonly boolean[])[],
  stairBottomSet: ReadonlySet<string>
): void {
  const { width: W, height: H, terrainMatrix, heightmap } = continent;
  const [dx, dy] = inlandDir;
  const tryMarkDryRoad = (rx: number, ry: number): void => {
    if (rx <= 1 || rx >= W - 2 || ry <= 1 || ry >= H - 2) return;
    if (terrainMatrix[ry]?.[rx] !== 'grass' || bridgeGrid[ry]?.[rx] || buildingMask[ry]?.[rx]) {
      return;
    }
    if (isBlockedPathElevationCell(heightmap, stairBottomSet, rx, ry)) return;
    const owner = board.getOwner(rx, ry);
    if (owner === 'building' || owner === 'mountain_cliff' || owner === 'mountain_stair') return;
    pathGrid[ry]![rx] = true;
    board.setOwner(rx, ry, 'road');
  };

  for (const cur of info.cells) {
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    const nx = cx + dx;
    const ny = cy + dy;
    if (terrainMatrix[ny]?.[nx] !== 'grass') continue;
    tryMarkDryRoad(nx, ny);
    tryMarkDryRoad(nx + dx, ny + dy);
  }
}

function pruneShoreGrazingInlandBridges(
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  bridgeGrid: boolean[][],
  continent: ContinentMapResult,
  portDockBridgeKeys: ReadonlySet<string>,
  silenceBridgeKeys: ReadonlySet<string>,
  buildingMask: readonly (readonly boolean[])[],
  stairBottomSet: ReadonlySet<string>
): void {
  const { width: W, height: H, terrainMatrix } = continent;
  const seen = new Uint8Array(W * H);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const start = y * W + x;
      if (!bridgeGrid[y]?.[x] || seen[start]) continue;
      const info = collectInlandBridgeComponent(
        start,
        bridgeGrid,
        terrainMatrix,
        portDockBridgeKeys,
        silenceBridgeKeys,
        W,
        H,
        seen
      );
      const inlandDir = resolveShoreGrazingInlandDir(info);
      if (!inlandDir) continue;
      for (const cur of info.cells) {
        const cx = cur % W;
        const cy = Math.floor(cur / W);
        bridgeGrid[cy]![cx] = false;
        pathGrid[cy]![cx] = false;
        board.setOwner(cx, cy, 'ocean');
      }
      stampInlandDryBypassForGrazedBridge(
        info,
        inlandDir,
        board,
        pathGrid,
        bridgeGrid,
        continent,
        buildingMask,
        stairBottomSet
      );
    }
  }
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
  // Sub-pass A: Resolve invalid non-grass cells & 1-tile slivers FIRST across the whole grid so a
  // single protruding cell against diagonal sand (e.g. a bridge landing) never triggers a reverse
  // `droppedInner` cascade on its healthy 2-wide neighbor before the sliver is trimmed.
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
      if (!isVertSliver && !isHorizSliver) continue;
      const touchesLateralSandVert =
        terrainMatrix[y]?.[x - 1] === 'sand' || terrainMatrix[y]?.[x + 1] === 'sand';
      const touchesLateralSandHoriz =
        terrainMatrix[y - 1]?.[x] === 'sand' || terrainMatrix[y + 1]?.[x] === 'sand';
      const widenedSliver =
        (isVertSliver && !touchesLateralSandVert && (tryWiden(x - 1, y) || tryWiden(x + 1, y))) ||
        (isHorizSliver && !touchesLateralSandHoriz && (tryWiden(x, y - 1) || tryWiden(x, y + 1)));
      if (widenedSliver) {
        changed = true;
        continue;
      }
      clearCell(x, y);
      changed = true;
    }
  }
  if (changed) return true;

  // Sub-pass B: Resolve diagonal pinches & dropped inner corners only once all 1-tile slivers are gone.
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (!pathGrid[y]?.[x] || bridgeGrid[y]?.[x] || buildingMask[y]?.[x]) continue;
      const n = isNeighborConnectedPath(x, y - 1);
      const s = isNeighborConnectedPath(x, y + 1);
      const w = isNeighborConnectedPath(x - 1, y);
      const e = isNeighborConnectedPath(x + 1, y);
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
      const filledPinch =
        pinch &&
        ((se && !e && !s && (tryWiden(x + 1, y) || tryWiden(x, y + 1))) ||
          (sw && !w && !s && (tryWiden(x - 1, y) || tryWiden(x, y + 1))) ||
          (nw && !w && !n && (tryWiden(x - 1, y) || tryWiden(x, y - 1))) ||
          (ne && !e && !n && (tryWiden(x + 1, y) || tryWiden(x, y - 1))));
      if (filledPinch) {
        changed = true;
        continue;
      }
      if (pinch || droppedInner) {
        clearCell(x, y);
        changed = true;
      }
    }
  }
  return changed;
}

const MIN_CONNECTED_DIRT_PATH_CELLS = 8 as const;

function collectDirtPathComponent(
  startX: number,
  startY: number,
  pathGrid: readonly (readonly boolean[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  visited: Uint8Array,
  width: number,
  height: number
): { readonly comp: readonly number[]; readonly touchesBridge: boolean } {
  const start = startY * width + startX;
  const comp: number[] = [start];
  visited[start] = 1;
  let touchesBridge = false;
  for (let i = 0; i < comp.length; i++) {
    const ci = comp[i]!;
    const cx = ci % width;
    const cy = Math.floor(ci / width);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      if (bridgeGrid[ny]?.[nx]) {
        touchesBridge = true;
        continue;
      }
      const ni = ny * width + nx;
      if (!visited[ni] && pathGrid[ny]?.[nx]) {
        visited[ni] = 1;
        comp.push(ni);
      }
    }
  }
  return { comp, touchesBridge };
}

function pruneOrphanDirtPathBlotches(
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  bridgeGrid: readonly (readonly boolean[])[],
  width: number,
  height: number
): void {
  const visited = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (visited[y * width + x] || !pathGrid[y]?.[x] || bridgeGrid[y]?.[x]) continue;
      const { comp, touchesBridge } = collectDirtPathComponent(
        x,
        y,
        pathGrid,
        bridgeGrid,
        visited,
        width,
        height
      );
      if (touchesBridge || comp.length >= MIN_CONNECTED_DIRT_PATH_CELLS) continue;
      for (const ci of comp) {
        const cx = ci % width;
        const cy = Math.floor(ci / width);
        pathGrid[cy]![cx] = false;
        if (board.getOwner(cx, cy) === 'road') {
          board.setOwner(cx, cy, 'grass_open');
        }
      }
    }
  }
}

const ABUTMENT_SMOOTH_RADIUS = 4 as const;
const ABUTMENT_MAX_RECLAIM_PASSES = 6 as const;

function isWaterCellCleanAfterReclaim(
  isWaterAfter: (x: number, y: number) => boolean,
  cx: number,
  cy: number
): boolean {
  const n = isWaterAfter(cx, cy - 1);
  const s = isWaterAfter(cx, cy + 1);
  const w = isWaterAfter(cx - 1, cy);
  const e = isWaterAfter(cx + 1, cy);
  if ((!n && !s) || (!w && !e)) return false;
  const nw = isWaterAfter(cx - 1, cy - 1);
  const ne = isWaterAfter(cx + 1, cy - 1);
  const sw = isWaterAfter(cx - 1, cy + 1);
  const se = isWaterAfter(cx + 1, cy + 1);
  if ((se && !e && !s) || (sw && !w && !s) || (nw && !w && !n) || (ne && !e && !n)) return false;
  const isEdge = !n || !s || !w || !e;
  const missingDiags =
    (n && w && !nw ? 1 : 0) +
    (n && e && !ne ? 1 : 0) +
    (s && w && !sw ? 1 : 0) +
    (s && e && !se ? 1 : 0);
  return !(isEdge && missingDiags >= 1) && missingDiags < 2;
}

function tryReclaimBridgeAbutmentBank(opts: {
  readonly continent: ContinentMapResult;
  readonly board: WorldOccupancyBoard;
  readonly pathGrid: boolean[][];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly wx: number;
  readonly wy: number;
  readonly partnerX: number;
  readonly partnerY: number;
}): {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
} | null {
  const { continent, board, pathGrid, bridgeGrid, wx, wy, partnerX, partnerY } = opts;
  const { width: W, height: H, terrainMatrix, heightmap } = continent;
  if (wx < 3 || wx >= W - 3 || wy < 3 || wy >= H - 3) return null;
  if (
    terrainMatrix[wy]?.[wx] !== 'water' ||
    bridgeGrid[wy]?.[wx] ||
    (heightmap[wy]?.[wx] ?? 0) > 0
  ) {
    return null;
  }

  const reclaim = new Map<string, readonly [number, number]>([[`${wx}_${wy}`, [wx, wy]]]);
  const isWaterAfter = (cx: number, cy: number): boolean => {
    if (cx < 0 || cx >= W || cy < 0 || cy >= H) return false;
    if (reclaim.has(`${cx}_${cy}`)) return false;
    const t = terrainMatrix[cy]?.[cx];
    return t === 'water' || t === 'water_deep';
  };

  for (let pass = 0; pass < ABUTMENT_MAX_RECLAIM_PASSES; pass++) {
    let added = false;
    for (
      let cy = Math.max(2, wy - ABUTMENT_SMOOTH_RADIUS);
      cy <= Math.min(H - 3, wy + ABUTMENT_SMOOTH_RADIUS);
      cy++
    ) {
      for (
        let cx = Math.max(2, wx - ABUTMENT_SMOOTH_RADIUS);
        cx <= Math.min(W - 3, wx + ABUTMENT_SMOOTH_RADIUS);
        cx++
      ) {
        if (!isWaterAfter(cx, cy)) continue;
        if (isWaterCellCleanAfterReclaim(isWaterAfter, cx, cy)) continue;
        if (
          terrainMatrix[cy]?.[cx] !== 'water' ||
          bridgeGrid[cy]?.[cx] ||
          (heightmap[cy]?.[cx] ?? 0) > 0
        ) {
          return null;
        }
        reclaim.set(`${cx}_${cy}`, [cx, cy]);
        added = true;
      }
    }
    if (!added) break;
  }

  for (
    let cy = Math.max(2, wy - ABUTMENT_SMOOTH_RADIUS);
    cy <= Math.min(H - 3, wy + ABUTMENT_SMOOTH_RADIUS);
    cy++
  ) {
    for (
      let cx = Math.max(2, wx - ABUTMENT_SMOOTH_RADIUS);
      cx <= Math.min(W - 3, wx + ABUTMENT_SMOOTH_RADIUS);
      cx++
    ) {
      if (isWaterAfter(cx, cy) && !isWaterCellCleanAfterReclaim(isWaterAfter, cx, cy)) {
        return null;
      }
    }
  }

  const targetTerrain: WaterTerrainKind =
    terrainMatrix[partnerY]?.[partnerX] === 'sand' && !pathGrid[partnerY]?.[partnerX]
      ? 'sand'
      : 'grass';
  let minX = wx;
  let maxX = wx;
  let minY = wy;
  let maxY = wy;
  const nextMatrix: WaterTerrainKind[][] = terrainMatrix.map((row) => [...row]);

  for (const [cx, cy] of reclaim.values()) {
    nextMatrix[cy]![cx] = targetTerrain;
    board.setOwner(cx, cy, targetTerrain === 'sand' ? 'beach' : 'grass_open');
    if (cx < minX) minX = cx;
    if (cx > maxX) maxX = cx;
    if (cy < minY) minY = cy;
    if (cy > maxY) maxY = cy;
  }

  const nextCells = continent.cells.map((row, y) => {
    if (y < minY || y > maxY) return row;
    return row.map((cell, x) => {
      if (!reclaim.has(`${x}_${y}`)) return cell;
      return {
        ...cell,
        terrain: targetTerrain,
        isWalkable: true,
        waterRole: undefined
      };
    });
  });

  const mutableContinent = continent as {
    terrainMatrix: ContinentMapResult['terrainMatrix'];
    cells: ContinentMapResult['cells'];
  };
  mutableContinent.terrainMatrix = nextMatrix;
  mutableContinent.cells = nextCells;

  if (targetTerrain === 'grass' && pathGrid[partnerY]?.[partnerX]) {
    pathGrid[wy]![wx] = true;
    board.setOwner(wx, wy, 'road');
  }

  return { minX, minY, maxX, maxY };
}

function alignBridgeAbutmentsWithBank(
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  bridgeGrid: boolean[][],
  continent: ContinentMapResult,
  portDockBridgeKeys: ReadonlySet<string>
): void {
  const { width: W, height: H, terrainMatrix } = continent;
  const isWater = (x: number, y: number): boolean => {
    const t = terrainMatrix[y]?.[x];
    return t === 'water' || t === 'water_deep';
  };
  let dirtyMinX = W;
  let dirtyMinY = H;
  let dirtyMaxX = -1;
  let dirtyMaxY = -1;

  const tryAlignEnd = (ax: number, ay: number, bx: number, by: number): void => {
    const wA = isWater(ax, ay);
    const wB = isWater(bx, by);
    if (wA === wB) return;
    const wx = wA ? ax : bx;
    const wy = wA ? ay : by;
    const px = wA ? bx : ax;
    const py = wA ? by : ay;
    const bounds = tryReclaimBridgeAbutmentBank({
      continent,
      board,
      pathGrid,
      bridgeGrid,
      wx,
      wy,
      partnerX: px,
      partnerY: py
    });
    if (!bounds) return;
    if (bounds.minX < dirtyMinX) dirtyMinX = bounds.minX;
    if (bounds.minY < dirtyMinY) dirtyMinY = bounds.minY;
    if (bounds.maxX > dirtyMaxX) dirtyMaxX = bounds.maxX;
    if (bounds.maxY > dirtyMaxY) dirtyMaxY = bounds.maxY;
  };

  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      if (!bridgeGrid[y]?.[x] || portDockBridgeKeys.has(`${x}_${y}`)) continue;
      const bN = Boolean(bridgeGrid[y - 1]?.[x]);
      const bS = Boolean(bridgeGrid[y + 1]?.[x]);
      const bW = Boolean(bridgeGrid[y]?.[x - 1]);
      const bE = Boolean(bridgeGrid[y]?.[x + 1]);

      if (bE && !bW && !bridgeGrid[y]?.[x + 2]) {
        if (!bN && !bridgeGrid[y - 1]?.[x + 1] && bS && bridgeGrid[y + 1]?.[x + 1]) {
          tryAlignEnd(x, y - 1, x + 1, y - 1);
        }
        if (!bS && !bridgeGrid[y + 1]?.[x + 1] && bN && bridgeGrid[y - 1]?.[x + 1]) {
          tryAlignEnd(x, y + 1, x + 1, y + 1);
        }
      }
      if (bS && !bN && !bridgeGrid[y + 2]?.[x]) {
        if (!bW && !bridgeGrid[y + 1]?.[x - 1] && bE && bridgeGrid[y + 1]?.[x + 1]) {
          tryAlignEnd(x - 1, y, x - 1, y + 1);
        }
        if (!bE && !bridgeGrid[y + 1]?.[x + 1] && bW && bridgeGrid[y + 1]?.[x - 1]) {
          tryAlignEnd(x + 1, y, x + 1, y + 1);
        }
      }
    }
  }

  if (dirtyMaxX >= dirtyMinX && dirtyMaxY >= dirtyMinY) {
    const nextResolvedWater = resolveWaterCoastInBounds(
      continent.resolvedWater,
      continent.terrainMatrix,
      {
        minX: Math.max(0, dirtyMinX - 1),
        minY: Math.max(0, dirtyMinY - 1),
        maxX: Math.min(W - 1, dirtyMaxX + 1),
        maxY: Math.min(H - 1, dirtyMaxY + 1)
      },
      bridgeGrid
    );
    (continent as { resolvedWater: ContinentMapResult['resolvedWater'] }).resolvedWater =
      nextResolvedWater;
  }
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
    const fixedSliver = sanitizeBridgeSliversOnce(
      board,
      pathGrid,
      bridgeGrid,
      continent,
      portDockBridgeKeys,
      silenceBridgeKeys
    );
    const prunedCap = pruneDeadEndSilenceBridgeCapsOnce(
      board,
      pathGrid,
      bridgeGrid,
      continent,
      portDockBridgeKeys,
      silenceBridgeKeys
    );
    if (!fixedSliver && !prunedCap) {
      break;
    }
  }
  pruneShoreGrazingInlandBridges(
    board,
    pathGrid,
    bridgeGrid,
    continent,
    portDockBridgeKeys,
    silenceBridgeKeys,
    buildingMask,
    stairBottomSet
  );
  alignBridgeAbutmentsWithBank(board, pathGrid, bridgeGrid, continent, portDockBridgeKeys);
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
  pruneOrphanDirtPathBlotches(board, pathGrid, bridgeGrid, continent.width, continent.height);
}

const SEAGALLOP_SHIP_W = 5 as const;
const SEAGALLOP_SHIP_H = 3 as const;
const SEAGALLOP_HALO_PAD = 2 as const;
const SEAGALLOP_TERMINAL_RIGHT_DX = 7 as const;
const SEAGALLOP_TERMINAL_WEST_DX = -5 as const;
const SEAGALLOP_TERMINAL_BASE_DY = 10 as const;
const SEAGALLOP_TERMINAL_ALT_DY_N = 9 as const;
const SEAGALLOP_TERMINAL_ALT_DY_S = 11 as const;
const SEAGALLOP_SMALL_WORLD_DY = 7 as const;
const SEAGALLOP_SMALL_WORLD_EAST_DX = 8 as const;
const SEAGALLOP_SMALL_WORLD_WEST_DX = -6 as const;

interface SeagallopCandidate {
  readonly x: number;
  readonly y: number;
  readonly side: 'east' | 'west';
  readonly file: string;
}

function canAnchorSeagallopAt(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  cand: SeagallopCandidate,
  W: number,
  H: number
): boolean {
  if (
    cand.x < 4 ||
    cand.x + SEAGALLOP_SHIP_W >= W - 4 ||
    cand.y < 4 ||
    cand.y + SEAGALLOP_SHIP_H >= H - 4
  ) {
    return false;
  }
  // Check hull + 1-tile open-sea margin strictly on outward sides (never inward into Ferry Terminal!)
  const minDx = cand.side === 'east' ? 0 : -1;
  const maxDx = cand.side === 'east' ? SEAGALLOP_SHIP_W : SEAGALLOP_SHIP_W - 1;
  for (let dy = 0; dy <= SEAGALLOP_SHIP_H; dy++) {
    for (let dx = minDx; dx <= maxDx; dx++) {
      const cx = cand.x + dx;
      const cy = cand.y + dy;
      const t = terrainMatrix[cy]?.[cx];
      if ((t !== 'water' && t !== 'water_deep') || bridgeGrid[cy]?.[cx]) {
        return false;
      }
    }
  }
  return true;
}

function tryAnchorHarborSeagallopShip(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  portDockOrigin: { readonly x: number; readonly y: number },
  portVariant: PortLayoutVariant,
  W: number,
  H: number,
  shipOccupiedKeys: Set<string>,
  surfWaypoints: { readonly x: number; readonly y: number }[],
  microVignettes: MicroVignette[],
  isLargeWorld: boolean
): void {
  const eastCandidates: readonly SeagallopCandidate[] = isLargeWorld
    ? [
        {
          x: portDockOrigin.x + SEAGALLOP_TERMINAL_RIGHT_DX,
          y: portDockOrigin.y + SEAGALLOP_TERMINAL_BASE_DY,
          side: 'east',
          file: 'poke_ship_seagallop_east.png'
        },
        {
          x: portDockOrigin.x + SEAGALLOP_TERMINAL_RIGHT_DX,
          y: portDockOrigin.y + SEAGALLOP_TERMINAL_ALT_DY_N,
          side: 'east',
          file: 'poke_ship_seagallop_east.png'
        },
        {
          x: portDockOrigin.x + SEAGALLOP_TERMINAL_RIGHT_DX,
          y: portDockOrigin.y + SEAGALLOP_TERMINAL_ALT_DY_S,
          side: 'east',
          file: 'poke_ship_seagallop_east.png'
        }
      ]
    : [
        {
          x: portDockOrigin.x + SEAGALLOP_SMALL_WORLD_EAST_DX,
          y: portDockOrigin.y + SEAGALLOP_SMALL_WORLD_DY,
          side: 'east',
          file: 'poke_ship_seagallop_east.png'
        }
      ];
  const westCandidates: readonly SeagallopCandidate[] = isLargeWorld
    ? [
        {
          x: portDockOrigin.x + SEAGALLOP_TERMINAL_WEST_DX,
          y: portDockOrigin.y + SEAGALLOP_TERMINAL_BASE_DY,
          side: 'west',
          file: 'poke_ship_seagallop_west.png'
        },
        {
          x: portDockOrigin.x + SEAGALLOP_TERMINAL_WEST_DX,
          y: portDockOrigin.y + SEAGALLOP_TERMINAL_ALT_DY_N,
          side: 'west',
          file: 'poke_ship_seagallop_west.png'
        },
        {
          x: portDockOrigin.x + SEAGALLOP_TERMINAL_WEST_DX,
          y: portDockOrigin.y + SEAGALLOP_TERMINAL_ALT_DY_S,
          side: 'west',
          file: 'poke_ship_seagallop_west.png'
        }
      ]
    : [
        {
          x: portDockOrigin.x + SEAGALLOP_SMALL_WORLD_WEST_DX,
          y: portDockOrigin.y + SEAGALLOP_SMALL_WORLD_DY,
          side: 'west',
          file: 'poke_ship_seagallop_west.png'
        }
      ];
  const candidates =
    portVariant === 'lighthouse_harbor'
      ? [...westCandidates, ...eastCandidates]
      : [...eastCandidates, ...westCandidates];

  const haloPad = isLargeWorld ? SEAGALLOP_HALO_PAD : 1;
  for (const cand of candidates) {
    if (!canAnchorSeagallopAt(terrainMatrix, bridgeGrid, cand, W, H)) continue;

    for (let dy = -haloPad; dy < SEAGALLOP_SHIP_H + haloPad; dy++) {
      for (let dx = -haloPad; dx < SEAGALLOP_SHIP_W + haloPad; dx++) {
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

function canPaintTrailCell(
  board: WorldOccupancyBoard,
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  x: number,
  y: number
): boolean {
  if (!board.inBounds(x, y)) return false;
  const terr = terrainMatrix[y]?.[x];
  if (terr !== 'grass') return false;
  const own = board.getOwner(x, y);
  return (
    own === 'grass_open' ||
    own === 'road' ||
    own === 'doorstep' ||
    own === 'plaza' ||
    own === 'tall_grass' ||
    own === 'flower'
  );
}

function markEmptyRouteHalo(board: WorldOccupancyBoard, px: number, py: number): void {
  for (let zy = py - 1; zy <= py + 1; zy++) {
    for (let zx = px - 1; zx <= px + 1; zx++) {
      if (board.inBounds(zx, zy) && board.getZone(zx, zy) === 'none') {
        board.markZone({ x: zx, y: zy, w: 1, h: 1 }, 'route_box');
      }
    }
  }
}

function stampTwoWideGrassConnector(
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): void {
  const stamp2x2 = (cx: number, cy: number): void => {
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx <= 1; dx++) {
        const px = cx + dx;
        const py = cy + dy;
        if (!canPaintTrailCell(board, terrainMatrix, px, py)) continue;
        pathGrid[py]![px] = true;
        if (board.getOwner(px, py) !== 'plaza' && board.getOwner(px, py) !== 'doorstep') {
          board.setOwner(px, py, 'road');
        }
        markEmptyRouteHalo(board, px, py);
      }
    }
  };
  let cx = fromX;
  let cy = fromY;
  stamp2x2(cx, cy);
  while (cx !== toX) {
    cx += cx < toX ? 1 : -1;
    stamp2x2(cx, cy);
  }
  while (cy !== toY) {
    cy += cy < toY ? 1 : -1;
    stamp2x2(cx, cy);
  }
}

function findNearestRoadTarget(
  board: WorldOccupancyBoard,
  pathGrid: readonly (readonly boolean[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  originX: number,
  originY: number,
  maxRadius: number
): { readonly x: number; readonly y: number } | null {
  let best: { x: number; y: number; dist: number } | null = null;
  for (let dy = -maxRadius; dy <= maxRadius; dy++) {
    for (let dx = -maxRadius; dx <= maxRadius; dx++) {
      const tx = originX + dx;
      const ty = originY + dy;
      if (!board.inBounds(tx, ty)) continue;
      if (!pathGrid[ty]?.[tx] || bridgeGrid[ty]?.[tx]) continue;
      const dist = Math.abs(dx) + Math.abs(dy);
      if (dist === 0) continue;
      if (!best || dist < best.dist) {
        best = { x: tx, y: ty, dist };
      }
    }
  }
  return best;
}

function connectSilenceBridgeShoreHeads(
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  bridgeGrid: readonly (readonly boolean[])[],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  silenceBridgeKeys: ReadonlySet<string>
): boolean {
  let stampedAny = false;
  const cardinals: readonly (readonly [number, number])[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];
  for (const key of silenceBridgeKeys) {
    const [xs, ys] = key.split('_');
    const bx = Number(xs);
    const by = Number(ys);
    for (const [dx, dy] of cardinals) {
      const nx = bx + dx;
      const ny = by + dy;
      const terr = terrainMatrix[ny]?.[nx];
      if (!terr || terr === 'water' || terr === 'water_deep' || bridgeGrid[ny]?.[nx]) continue;

      let alreadyLinked = false;
      for (let step = 1; step <= PARCEL_ENGINE_TUNING.silenceShoreDirectSteps; step++) {
        if (pathGrid[by + dy * step]?.[bx + dx * step]) {
          alreadyLinked = true;
          break;
        }
      }
      if (alreadyLinked) continue;

      let grassLanding: { x: number; y: number } | null = null;
      const perpDx = dy !== 0 ? (silenceBridgeKeys.has(`${bx + 1}_${by}`) ? 1 : -1) : 0;
      const perpDy = dx !== 0 ? (silenceBridgeKeys.has(`${bx}_${by + 1}`) ? 1 : -1) : 0;
      for (let step = 1; step <= PARCEL_ENGINE_TUNING.silenceShoreMaxGrassScan; step++) {
        const sx = bx + dx * step;
        const sy = by + dy * step;
        if (!board.inBounds(sx, sy)) break;
        const ax = dx < 0 ? sx - 1 : Math.min(sx, sx + perpDx);
        const ay = dy < 0 ? sy - 1 : Math.min(sy, sy + perpDy);
        if (
          canPaintTrailCell(board, terrainMatrix, ax, ay) &&
          canPaintTrailCell(board, terrainMatrix, ax + 1, ay) &&
          canPaintTrailCell(board, terrainMatrix, ax, ay + 1) &&
          canPaintTrailCell(board, terrainMatrix, ax + 1, ay + 1)
        ) {
          grassLanding = { x: ax, y: ay };
          break;
        }
      }
      if (!grassLanding) {
        if (board.inBounds(nx, ny)) {
          pathGrid[ny]![nx] = true;
          stampedAny = true;
        }
        continue;
      }

      const target = findNearestRoadTarget(
        board,
        pathGrid,
        bridgeGrid,
        grassLanding.x,
        grassLanding.y,
        PARCEL_ENGINE_TUNING.silenceShoreRoadSearchRadius
      );
      if (target) {
        stampTwoWideGrassConnector(
          board,
          pathGrid,
          terrainMatrix,
          grassLanding.x,
          grassLanding.y,
          target.x,
          target.y
        );
      } else {
        stampTwoWideGrassConnector(
          board,
          pathGrid,
          terrainMatrix,
          grassLanding.x,
          grassLanding.y,
          grassLanding.x,
          grassLanding.y
        );
      }
      stampedAny = true;
    }
  }
  return stampedAny;
}

function ensureCaveMouthRoadAlignment(
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  bridgeGrid: readonly (readonly boolean[])[],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  caveSites: readonly SculptedCaveSite[]
): void {
  for (const site of caveSites) {
    const landingX = site.x;
    const landingY = site.y + 2;
    if (!canPaintTrailCell(board, terrainMatrix, landingX, landingY)) continue;
    const target = findNearestRoadTarget(
      board,
      pathGrid,
      bridgeGrid,
      landingX,
      landingY,
      PARCEL_ENGINE_TUNING.caveTrailSearchRadius
    );
    if (target) {
      stampTwoWideGrassConnector(
        board,
        pathGrid,
        terrainMatrix,
        landingX,
        landingY,
        target.x,
        target.y
      );
    }
  }
}

const HARBOR_PIER_WING_EXTRA_H_LARGE = 4 as const;
const MOSAIC_OVERLAP_MIN_DIM_LARGE = 10 as const;

function buildHarborPortWingBox(
  cityBox: RectBox,
  portDockOrigin: { readonly x: number; readonly y: number }
): ParcelBoxRect {
  return {
    x: portDockOrigin.x - 2,
    y: cityBox.y + cityBox.h,
    w: PARCEL_ENGINE_TUNING.portDockW + 4,
    h:
      portDockOrigin.y +
      PARCEL_ENGINE_TUNING.portDockH +
      HARBOR_PIER_WING_EXTRA_H_LARGE -
      (cityBox.y + cityBox.h)
  };
}

function buildCaveEntrancePoi(
  site: SculptedCaveSite,
  index: number,
  massifs: ParcelRegionBlueprint['massifs']
): POINode {
  const caveId = site.id ?? (`cave_mountain_${index + 1}` as DisplayText);
  const matchedMassif = massifs.find(
    (m) =>
      !m.isLeaguePlateau &&
      site.x >= m.box.x - 2 &&
      site.x <= m.box.x + m.box.w + 2 &&
      site.y >= m.box.y - 2 &&
      site.y <= m.box.y + m.box.h + 2
  );
  return {
    id: caveId,
    name: site.name,
    type: 'cave_entrance',
    footprint: { width: 1, height: 2 },
    terrainPreference: 'mountain_wall',
    gridX: site.x,
    gridY: site.y,
    elevation: 0,
    facing: 'south',
    parcelBox: matchedMassif?.box,
    transitPairId: site.transitPairId,
    isTransitCaveEntry: site.isTransitCaveEntry,
    isTransitCaveExit: site.isTransitCaveExit,
    transitTargetId: site.transitTargetId
  };
}

function resolveCaveRouteTargetNodeId(
  rSpec: ParcelRegionBlueprint['routes'][number],
  cavePois: readonly POINode[]
): DisplayText {
  if (rSpec.fromId !== rSpec.toId || cavePois.length === 0 || rSpec.pathWaypoints.length === 0) {
    return rSpec.toId;
  }
  const firstWp = rSpec.pathWaypoints[0]!;
  const lastWp = rSpec.pathWaypoints[rSpec.pathWaypoints.length - 1]!;
  let bestCave: POINode | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const cp of cavePois) {
    const d = Math.min(
      Math.hypot(cp.gridX - firstWp.x, cp.gridY - firstWp.y),
      Math.hypot(cp.gridX - lastWp.x, cp.gridY - lastWp.y)
    );
    if (d < bestDist) {
      bestDist = d;
      bestCave = cp;
    }
  }
  return bestCave ? bestCave.id : rSpec.toId;
}

function preNormalizeBlueprintLandRoutes(
  bp: ParcelRegionBlueprint,
  caveSites: readonly SculptedCaveSite[]
): readonly ParcelRegionBlueprint['routes'][number][] {
  const W = bp.width;
  const H = bp.height;
  const minDim = MOSAIC_OVERLAP_MIN_DIM_LARGE;

  const stubPois: POINode[] = [];
  for (const c of bp.cities) {
    const wing = c.hasPort ? buildHarborPortWingBox(c.box, bp.portDockOrigin) : undefined;
    stubPois.push({
      id: c.id,
      name: c.name,
      type: c.poiType,
      footprint: { width: c.box.w, height: c.box.h },
      terrainPreference: 'flat_grass',
      gridX: c.box.x,
      gridY: c.box.y,
      elevation: 0,
      hasPort: c.hasPort,
      parcelBox: c.box,
      parcelBoxes: wing ? [c.box, wing] : undefined
    });
  }
  for (const g of bp.routeGates ?? []) {
    stubPois.push({
      id: g.id,
      name: g.name,
      type: 'route_gate',
      footprint: { width: g.width, height: g.height },
      terrainPreference: 'flat_grass',
      gridX: g.x,
      gridY: g.y,
      elevation: 0
    });
  }
  for (const j of bp.routeJunctions ?? []) {
    stubPois.push({
      id: j.id,
      name: j.name,
      type: 'route_junction',
      footprint: { width: 2, height: 2 },
      terrainPreference: 'flat_grass',
      gridX: j.x,
      gridY: j.y,
      elevation: 0
    });
  }

  const stubCavePois: POINode[] = caveSites.map((site, i) =>
    buildCaveEntrancePoi(site, i, bp.massifs)
  );
  stubPois.push(...stubCavePois);

  const stubEdges: RouteEdge[] = bp.routes.map((rSpec) => {
    const resolvedToNodeId = resolveCaveRouteTargetNodeId(rSpec, stubCavePois);
    let boxes: readonly ParcelBoxRect[] = rSpec.segments;
    for (const gate of bp.routeGates ?? []) {
      if (rSpec.fromId === gate.id || resolvedToNodeId === gate.id) {
        boxes = snapRouteBoxesToGateSeam(boxes, gate);
      }
    }
    const targetCavePoi = stubCavePois.find((cp) => cp.id === resolvedToNodeId);
    if (targetCavePoi?.parcelBox) {
      boxes = normalizeCaveRouteBoxes(boxes, targetCavePoi.parcelBox, minDim, W, H);
    }
    return {
      id: rSpec.id,
      name: rSpec.id,
      fromNodeId: rSpec.fromId,
      toNodeId: resolvedToNodeId,
      routeType: 'road',
      distance: 1,
      waypoints: rSpec.pathWaypoints,
      parcelBoxes: boxes,
      routeNumber: rSpec.routeNumber
    };
  });

  const disjointStubs = eliminateMosaicBoxOverlaps(stubEdges, stubPois, minDim);
  const byId = new Map<string, readonly ParcelBoxRect[]>(
    disjointStubs.map((e) => [e.id, e.parcelBoxes ?? []])
  );
  return bp.routes.map((rSpec) => {
    const nextSegs = byId.get(rSpec.id);
    if (!nextSegs || nextSegs.length === 0) return rSpec;
    return { ...rSpec, segments: nextSegs };
  });
}

function buildUrbanBuildingObstacleMask(
  pois: readonly POINode[],
  width: number,
  height: number
): Uint8Array {
  const mask = new Uint8Array(width * height);
  for (const p of pois) {
    for (const b of p.urbanLayout?.buildings ?? []) {
      const x0 = Math.max(0, b.x);
      const y0 = Math.max(0, b.y);
      const x1 = Math.min(width, b.x + b.width);
      const y1 = Math.min(height, b.y + b.height);
      for (let y = y0; y < y1; y++) {
        const rowOff = y * width;
        for (let x = x0; x < x1; x++) {
          mask[rowOff + x] = 1;
        }
      }
    }
  }
  return mask;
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
  const size: ParcelBoxWorldSize = normalizeParcelWorldSize(options.size ?? PARCEL_SIZE_MEDIUM);
  const seed = options.seed ?? 100;

  // Step 1: Resolve Seed-Driven Regional Climate Profile & Build Free-Form Blueprint
  const profile = resolveRegionalClimateProfile(seed, options);
  const bp = buildFreeParcelRegion({
    size,
    seed,
    explicitLeagueStyle: options.leagueStyle,
    params: options,
    precomputedProfile: profile
  });

  return compileParcelBoxWorld(bp, profile, size, seed, options.allowBridges !== false);
}

/**
 * Unified Parcel-First ("Cajas") world compiler shared by procedural seeds and canonical
 * Kanto & Johto presets. When `canonicalSpec` is omitted, behavior is bit-for-bit procedural.
 */
export function compileParcelBoxWorld(
  bp: ParcelRegionBlueprint,
  profile: RegionalClimateProfile,
  size: ParcelBoxWorldSize,
  seed: number,
  allowBridges: boolean,
  canonicalSpec?: CanonicalRegionSpec
): RegionalGenerationPipelineResult {
  assertRegionalSettlementAndGymInvariants(
    bp.cities,
    canonicalSpec
      ? `Preset "${canonicalSpec.meta.id}"`
      : `ParcelBoxWorld ${size}x${size} (seed=${seed})`
  );
  const W = size;
  const H = size;
  const rng = createParcelRng(seed * 3571 + 909);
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
  const rawCityAssignments = applyCanonicalCityOverrides(
    assignRegionalCityTypologies(bp.cities, createParcelRng(seed * 4129 + 17), coastalCityIds),
    canonicalSpec?.cityOverrides
  );
  const sculpted = sculptOrganicRegionTerrain(
    bp,
    profile,
    rawCityAssignments,
    allowBridges,
    canonicalSpec
  );
  const cityAssignments = reconcileCoastalSandAssignments(
    bp.cities,
    sculpted.terrainMatrix,
    rawCityAssignments,
    canonicalSpec?.cityOverrides
  );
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
    seed,
    mergeProximityRadius: 4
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

  // Pre-normalize land route boxes BEFORE board registration & route composition so every
  // tall-grass patch, ledge, trainer, prop, and exterior forest border matches the final mosaic 1:1.
  const canonicalLandRoutes = preNormalizeBlueprintLandRoutes(bp, sculpted.caveSites);
  const canonicalBp: ParcelRegionBlueprint = { ...bp, routes: canonicalLandRoutes };

  // Initialize Single Master Occupancy Board & register all City, Route & Port Zones
  const board = new WorldOccupancyBoard(W, H);
  hydrateBoardFromContinent(board, baseContinent);

  // Reserve a clean 2x2 flat doorstep landing below every Tier-1 mountain stair so forest trees never block it
  for (const st of sculpted.placedStairs) {
    if (st.tier !== 1) continue;
    board.markZone({ x: st.x, y: st.y + 1, w: 2, h: 2 }, 'port_box');
    for (let dy = 1; dy <= 2; dy++) {
      for (let dx = 0; dx <= 1; dx++) {
        const lx = st.x + dx;
        const ly = st.y + dy;
        if (board.inBounds(lx, ly) && board.getOwner(lx, ly) === 'grass_open') {
          board.setOwner(lx, ly, 'doorstep');
        }
      }
    }
  }

  for (const city of canonicalBp.cities) {
    board.markZone(city.box, 'city_box');
  }
  for (const route of canonicalBp.routes) {
    for (const seg of route.segments) {
      board.markZone(seg, 'route_box');
    }
  }
  for (const gate of canonicalBp.routeGates ?? []) {
    if (gate.flankBox) {
      board.markZone(gate.flankBox, 'route_box');
    }
  }
  board.markZone(canonicalBp.portEsplanadeBox, 'port_box');

  const pathGrid: boolean[][] = Array.from({ length: H }, () => Array(W).fill(false));
  const bridgeGrid: boolean[][] = Array.from({ length: H }, () => Array(W).fill(false));
  const tallGrassGrid: boolean[][] = Array.from({ length: H }, () => Array(W).fill(false));
  const tallGrassPatches: TallGrassPatch[] = [];
  const wildernessProps: WildernessPropPlacement[] = [];
  const ledges: LedgeRun[] = [];
  const internalTrees: TreePlacement[] = [];

  // Step 2: Procedurally compose every City Parcel Box
  const harborCity = bp.cities.find((c) => c.hasPort);
  const harborCityOverride = harborCity
    ? canonicalSpec?.cityOverrides.get(harborCity.id)
    : undefined;
  const portVariant: PortLayoutVariant =
    harborCityOverride?.portVariant ??
    PORT_LAYOUT_VARIANTS[Math.abs(seed) % PORT_LAYOUT_VARIANTS.length]!;
  const pois: POINode[] = [];
  const regionalFlags: RegionalUniqueLandmarkFlags = {
    powerPlantPlaced: Boolean(canonicalSpec?.terrainOverrides.strictCanonicalGeography),
    metropolisCounter: Math.floor(rng() * 4),
    townCounter: Math.floor(rng() * 3)
  };
  for (const cityBp of bp.cities) {
    const assignment = cityAssignments.get(cityBp.id)!;
    const cityOverride = canonicalSpec?.cityOverrides.get(cityBp.id);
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
      profile,
      portVariant: cityBp.hasPort ? portVariant : undefined,
      pinnedLandmarks: cityOverride?.pinnedLandmarks,
      canonicalLayout: cityOverride?.canonicalLayout,
      omitPokeMart: cityOverride?.omitPokeMart,
      strictCanonicalRoster:
        cityOverride?.strictCanonicalRoster ??
        Boolean(canonicalSpec?.terrainOverrides.strictCanonicalGeography)
    });
    const harborPortWingBox: ParcelBoxRect | undefined = cityBp.hasPort
      ? buildHarborPortWingBox(cityBp.box, bp.portDockOrigin)
      : undefined;
    const buildingGates = cityOverride?.buildingGates;
    const urbanLayoutWithGates =
      buildingGates && composed.poi.urbanLayout
        ? {
            ...composed.poi.urbanLayout,
            buildings: composed.poi.urbanLayout.buildings.map((b) => {
              const bGate = buildingGates[b.type];
              return bGate ? { ...b, gate: bGate } : b;
            })
          }
        : composed.poi.urbanLayout;
    pois.push({
      ...composed.poi,
      urbanLayout: urbanLayoutWithGates,
      parcelBox: cityBp.box,
      parcelBoxes: harborPortWingBox ? [cityBp.box, harborPortWingBox] : undefined,
      ...(cityOverride?.fishingOverride ? { fishingOverride: cityOverride.fishingOverride } : {})
    });
    internalTrees.push(...composed.internalTrees);
  }
  openSurfIslandBeachExits(board, bp.cities, baseContinent, pathGrid);
  connectLeaguePlateauStairApproaches(board, bp, baseContinent.placedStairs, pathGrid);

  // Harbor Port Dock landmark (canonical 7x6 Vermilion Gate) merged into harbor_city orthogonal polygon
  const portDockPoi: POINode = {
    id: 'port_harbor_dock',
    name: canonicalSpec?.portDisplayName ?? 'Muelle del Puerto',
    type: 'port_dock',
    footprint: { width: 7, height: 6 },
    terrainPreference: 'coast_water',
    gridX: bp.portDockOrigin.x,
    gridY: bp.portDockOrigin.y,
    elevation: 0,
    facing: 'south',
    portVariant
  };
  pois.push(portDockPoi);

  // Real FireRed Mountain Cave Entrances (single scenic caves + paired Dual-Mouth Tunnel Caves!)
  const tunnelEdges: RouteEdge[] = [];
  const tunnelEntryByPair = new Map<DisplayText, SculptedCaveSite>();
  const cavePois: POINode[] = [];
  for (let i = 0; i < sculpted.caveSites.length; i++) {
    const site = sculpted.caveSites[i]!;
    const cavePoi = buildCaveEntrancePoi(site, i, bp.massifs);
    const caveId = cavePoi.id;
    pois.push(cavePoi);
    cavePois.push(cavePoi);
    if (site.transitPairId && site.isTransitCaveEntry) {
      tunnelEntryByPair.set(site.transitPairId, { ...site, id: caveId });
    } else if (site.transitPairId && site.isTransitCaveExit) {
      const entry = tunnelEntryByPair.get(site.transitPairId);
      if (entry?.id) {
        tunnelEdges.push({
          id: `edge_${site.transitPairId}` as DisplayText,
          name: site.name,
          fromNodeId: entry.id,
          toNodeId: caveId,
          routeType: 'mountain_pass',
          routeTheme: 'mountain_tunnel',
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
    const CAVE_COASTAL_WATER_SCAN_ROWS = 7 as const;
    let waterLineY: number | null = null;
    for (let sy = site.y + 1; sy <= Math.min(H - 1, site.y + CAVE_COASTAL_WATER_SCAN_ROWS); sy++) {
      if (baseContinent.terrainMatrix[sy]?.[site.x] === 'water') {
        waterLineY = sy;
        break;
      }
    }
    const apronH = waterLineY !== null ? Math.max(4, waterLineY - (site.y + 1)) : 4;
    const apronBox = site.transitPairId
      ? { x: site.x - 2, y: site.y + 1, w: 5, h: apronH }
      : { x: site.x - 3, y: site.y + 1, w: 9, h: apronH };
    board.markZone(apronBox, 'port_box');
    if (waterLineY !== null) {
      for (let sy = site.y + 1; sy < waterLineY; sy++) {
        if (baseContinent.terrainMatrix[sy]?.[site.x] !== 'water_deep') {
          board.setOwner(site.x, sy, 'road');
          pathGrid[sy]![site.x] = true;
        }
      }
    }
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
  // Keep small 3x3 dry shoreline flanks open for variant port props (Dock Truck, Cargo Stack, Lighthouse Beacon)
  const PORT_FLANK_WEST_PAD = 3 as const;
  const PORT_FLANK_EAST_OFFSET = 8 as const;
  const PORT_FLANK_W = 3 as const;
  const PORT_FLANK_H = 3 as const;
  for (const flankX of [
    bp.portDockOrigin.x - PORT_FLANK_WEST_PAD,
    bp.portDockOrigin.x + PORT_FLANK_EAST_OFFSET
  ]) {
    board.markZone(
      { x: flankX, y: bp.portDockOrigin.y - 1, w: PORT_FLANK_W, h: PORT_FLANK_H },
      'port_box'
    );
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = 0; dx < PORT_FLANK_W; dx++) {
        const fx = flankX + dx;
        const fy = bp.portDockOrigin.y + dy;
        if (board.inBounds(fx, fy) && board.getOwner(fx, fy) === 'grass_open') {
          board.setOwner(fx, fy, 'doorstep');
        }
      }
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
  for (const rSpec of bp.routes) {
    if (rSpec.fromId.startsWith('gate_route_') || rSpec.toId.startsWith('gate_route_')) {
      gatedRouteNumbers.add(rSpec.routeNumber);
    }
  }
  const ROUTE_PERSONALITY_LABELS: Readonly<Record<RoutePersonality, string>> = {
    classic_meadow: 'Pradera',
    cascading_ledges: 'Terrazas',
    forest_fork: 'Bosque',
    river_crossing: 'Valle Fluvial',
    flower_gardens: 'Jardines',
    mountain_pass: 'Montaña',
    coastal_breeze: 'Costa'
  };
  const ROUTE_PERSONALITY_TYPES: Readonly<Record<RoutePersonality, RouteType>> = {
    classic_meadow: 'road',
    cascading_ledges: 'road',
    forest_fork: 'forest_path',
    river_crossing: 'road',
    flower_gardens: 'road',
    mountain_pass: 'mountain_pass',
    coastal_breeze: 'road'
  };
  const silenceBridgeKeys = new Set<string>();
  const edges: RouteEdge[] = [...tunnelEdges];
  let maxLandRouteNumber = 0;
  for (const rSpec of canonicalBp.routes) {
    const actualWaypoints = stampParcelRoutePath(
      board,
      rSpec,
      pathGrid,
      bridgeGrid,
      baseContinent.terrainMatrix,
      rng,
      gatedRouteNumbers.has(rSpec.routeNumber) ||
        rSpec.coastalBridge !== undefined ||
        (rSpec.internalReliefs?.length ?? 0) > 0,
      silenceBridgeKeys
    );
    if (rSpec.routeNumber > maxLandRouteNumber) {
      maxLandRouteNumber = rSpec.routeNumber;
    }
    const resolvedToNodeId = resolveCaveRouteTargetNodeId(rSpec, cavePois);
    const routeName =
      canonicalSpec?.routeDisplayNames.get(rSpec.id) ??
      (rSpec.coastalBridge
        ? (`Ruta ${rSpec.routeNumber} · Puente Costero` as DisplayText)
        : (`Ruta ${rSpec.routeNumber} · ${ROUTE_PERSONALITY_LABELS[rSpec.personality]}` as DisplayText));
    let edgeParcelBoxes: readonly ParcelBoxRect[] =
      rSpec.segments.length > 0
        ? rSpec.segments
        : buildMaritimeRouteBoxes({
            waypoints: actualWaypoints,
            islets: [],
            mapWidth: W,
            mapHeight: H
          });
    for (const gate of bp.routeGates ?? []) {
      if (rSpec.fromId === gate.id || resolvedToNodeId === gate.id) {
        edgeParcelBoxes = snapRouteBoxesToGateSeam(edgeParcelBoxes, gate);
      }
    }
    const targetCavePoi = cavePois.find((cp) => cp.id === resolvedToNodeId);
    if (targetCavePoi?.parcelBox) {
      const caveRouteMinDimLarge = 10 as const;
      edgeParcelBoxes = normalizeCaveRouteBoxes(
        edgeParcelBoxes,
        targetCavePoi.parcelBox,
        caveRouteMinDimLarge,
        W,
        H
      );
    }
    edges.push({
      id: rSpec.id,
      name: routeName,
      fromNodeId: rSpec.fromId,
      toNodeId: resolvedToNodeId,
      routeType: rSpec.coastalBridge
        ? 'water_crossing'
        : ROUTE_PERSONALITY_TYPES[rSpec.personality],
      distance: FREE_LAYOUT_SCALE_CONFIGS[size].routeDistanceEstimate,
      waypoints: actualWaypoints,
      branchWaypoints: rSpec.branchWaypoints,
      parcelBoxes: edgeParcelBoxes,
      routeTheme: rSpec.personality,
      isWaterCrossing: Boolean(rSpec.coastalBridge),
      routeNumber: rSpec.routeNumber,
      ...(rSpec.gate ? { gate: rSpec.gate } : {}),
      ...(rSpec.fishingOverride ? { fishingOverride: rSpec.fishingOverride } : {})
    });
  }

  stampMixedBridgeIsletPier({
    board,
    plans: sculpted.surfRoutePlans,
    terrainMatrix: baseContinent.terrainMatrix,
    pathGrid,
    bridgeGrid
  });

  ensureCaveMouthRoadAlignment(
    board,
    pathGrid,
    bridgeGrid,
    baseContinent.terrainMatrix,
    sculpted.caveSites
  );

  sanitizePathGridSlivers(
    board,
    pathGrid,
    bridgeGrid,
    baseContinent,
    portDockBridgeKeys,
    silenceBridgeKeys,
    pois
  );

  if (
    connectSilenceBridgeShoreHeads(
      board,
      pathGrid,
      bridgeGrid,
      baseContinent.terrainMatrix,
      silenceBridgeKeys
    )
  ) {
    sanitizePathGridSlivers(
      board,
      pathGrid,
      bridgeGrid,
      baseContinent,
      portDockBridgeKeys,
      silenceBridgeKeys,
      pois
    );
  }

  const activeBaseContinent = enforceBridgeMountainClearance(
    baseContinent,
    sculpted.heightmap,
    bridgeGrid,
    board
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

  for (const junction of bp.routeJunctions ?? []) {
    pois.push({
      id: junction.id,
      name: junction.name,
      type: 'route_junction',
      footprint: { width: 2, height: 2 },
      terrainPreference: 'flat_grass',
      gridX: junction.x,
      gridY: junction.y,
      elevation: 0
    });
  }

  // Authentic FireRed Route Gatehouses (boundary seam landmark without detached tiny parcelBox)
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

  // Step 3b: Place Verified Off-Road HM Shortcuts & Clean Route Micro-Vignettes BEFORE tall grass scatter
  //          so Berry Seedling Gardens, Explorer Camps & HM Alcoves claim clean off-road clearings!
  const {
    progressionObstacles,
    microVignettes: baseVignettes,
    hmBlockedRouteIds
  } = placeParcelObstaclesAndVignettes(
    board,
    activeBaseContinent,
    canonicalBp,
    pathGrid,
    gatedRouteNumbers,
    internalTrees,
    wildernessProps,
    rng,
    canonicalSpec?.terrainOverrides.strictCanonicalGeography === true
  );
  const microVignettes: MicroVignette[] = [...baseVignettes];

  const vignetteSignCoords = baseVignettes.flatMap((v) =>
    v.props.filter((vp) => vp.type === 'signpost' || vp.prefabFile.includes('signpost'))
  );

  for (const rSpec of canonicalBp.routes) {
    const hasVignetteSign = vignetteSignCoords.some((vp) =>
      rSpec.segments.some(
        (seg) => vp.x >= seg.x && vp.x < seg.x + seg.w && vp.y >= seg.y && vp.y < seg.y + seg.h
      )
    );
    const routeOut = composeParcelRoute(
      board,
      rSpec,
      tallGrassGrid,
      tallGrassPatches,
      wildernessProps,
      ledges,
      rng,
      hasVignetteSign,
      baseContinent.macroBiomes?.biomeGrid
    );
    internalTrees.push(...routeOut.internalTrees);
  }

  // Protect secondary oceanic islands from bulk exterior pine fill so each archetype dresses cleanly
  for (const isl of bp.oceanicIslets ?? []) {
    board.markZone(isl.box, 'port_box');
  }

  // Step 4: Ecological Interlocking FireRed Forest Fill outside boxes (ZERO round-bush spam!)
  const baseTrees = fillWildernessWithEcologicalForest(
    board,
    activeBaseContinent,
    seed,
    internalTrees,
    profile,
    pathGrid
  );
  const trees: TreePlacement[] = [...baseTrees];

  // Step 5: Authentic GBA Maritime Rock Frontier + Box-First Navigable Surf Channels to EVERY Surf Island
  const finalContinent: ContinentMapResult = {
    ...activeBaseContinent
  };

  const goldenBridgeKeys = new Set<string>();
  if (canonicalSpec?.meta.id === 'kanto') {
    applyKantoTerrainAndPropFeatures({
      bp: canonicalBp,
      continent: finalContinent,
      pois,
      edges,
      ledges,
      pathGrid,
      bridgeGrid,
      goldenBridgeKeys,
      tallGrassGrid,
      trees,
      wildernessProps,
      microVignettes
    });
  }

  const maritimeRockObstacles: MaritimeRockObstacle[] = [];
  const surfWaypoints: { readonly x: number; readonly y: number }[] = [];
  const surfChannelProfiles: SurfChannelProfile[] = [];
  const seaRouteBoxes: ParcelBoxRect[] = [];
  const existingMosaicBoxes: RectBox[] = [
    ...pois.flatMap((p) => getPoiMosaicRects(p)),
    ...edges.filter((e) => !e.isTransitCaveWarp).flatMap((e) => e.parcelBoxes ?? [])
  ];
  pois.push(...buildOceanicIsletLandmarkPois(bp.oceanicIslets ?? [], existingMosaicBoxes));

  const surfCities = bp.cities.filter((c) => c.isSurfOnly);
  const splitThreshold = getMaritimeSplitThreshold();
  const urbanBuildingMask = buildUrbanBuildingObstacleMask(pois, W, H);
  const isOceanWaterAt = (x: number, y: number): boolean =>
    isOceanWaterTile(finalContinent.terrainMatrix, bridgeGrid, x, y, W, H);
  let seaNumber = maxLandRouteNumber + 1;

  if (canonicalSpec && canonicalSpec.seaRoutes.length > 0) {
    buildCanonicalSeaRouteEdges({
      seaRoutes: canonicalSpec.seaRoutes,
      terrainMatrix: finalContinent.terrainMatrix,
      bridgeGrid,
      surfChannelProfiles,
      seaRouteBoxes,
      edges,
      distanceEstimate: FREE_LAYOUT_SCALE_CONFIGS[400].routeDistanceEstimate
    });
  } else {
    for (let i = 0; i < surfCities.length; i++) {
      const surf = surfCities[i]!;
      const plan = sculpted.surfRoutePlans.find((p) => p.targetCityId === surf.id);
      const anchor = resolveLocalSurfDepartureAnchor(bp, surf, {
        terrainMatrix: finalContinent.terrainMatrix,
        heightmap: finalContinent.heightmap,
        bridgeGrid
      });
      const seaArchetype = plan?.archetype ?? 'rock_channel_slalom';
      const islets = plan?.islets ?? [];

      const mainlandCandidatePois = pois.filter(
        (p) =>
          p.type !== 'pokemon_league' &&
          p.type !== 'cave_entrance' &&
          p.type !== 'route_gate' &&
          p.type !== 'route_junction' &&
          p.type !== 'port_dock' &&
          p.type !== 'water_landmark' &&
          !surfCities.some((sc) => sc.id === p.id) &&
          getPoiMosaicRects(p).length > 0
      );
      const defaultAnchorPoi =
        anchor.fromNodeId === 'port_harbor_dock'
          ? (mainlandCandidatePois.find((p) => p.hasPort) ?? mainlandCandidatePois[0]!)
          : (mainlandCandidatePois.find((p) => p.id === anchor.fromNodeId) ??
            mainlandCandidatePois[0]!);
      const allStaticBoxes: ParcelBoxRect[] = [
        ...pois.flatMap((p) => getPoiMosaicRects(p)),
        ...edges.filter((e) => !e.isTransitCaveWarp).flatMap((e) => e.parcelBoxes ?? []),
        ...seaRouteBoxes
      ];
      const approxSpan = Math.hypot(
        surf.box.x + surf.box.w / 2 - anchor.startX,
        surf.box.y + surf.box.h / 2 - anchor.startY
      );
      const largeSeaMinWidth = 14 as const;
      const resolvedSea = resolveObstacleFreeSeaRoutePlan({
        defaultAnchorId: defaultAnchorPoi.id,
        defaultFromNodeId: anchor.fromNodeId,
        candidatePois: mainlandCandidatePois,
        toBox: surf.box,
        waypoints: [],
        islets,
        allStaticBoxes,
        mapWidth: W,
        mapHeight: H,
        splitIntoTwoLegs: approxSpan >= splitThreshold,
        minWidth: largeSeaMinWidth,
        isWaterCell: isOceanWaterAt,
        canDepartFromPoi: (cand, boxes) => {
          const launch = findCoastalLaunchPointForPoi({
            poi: cand,
            seaBoxes: boxes,
            terrainMatrix: finalContinent.terrainMatrix,
            heightmap: finalContinent.heightmap,
            bridgeGrid,
            buildingMask: urbanBuildingMask,
            portDockOrigin: bp.portDockOrigin,
            width: W,
            height: H
          });
          if (!launch) return false;
          return (
            traceOceanSurfWaypoints({
              terrainMatrix: finalContinent.terrainMatrix,
              bridgeGrid,
              start: launch,
              islandBox: surf.box,
              width: W,
              height: H,
              allowedBoxes: boxes
            }).length > 0
          );
        }
      });
      const resolvedSeaFromNodeId = resolvedSea.fromNodeId;
      const flushSea = resolvedSea.boxes;
      const resolvedAllSeaBoxes: readonly ParcelBoxRect[] = flushSea.leg2Boxes
        ? [...flushSea.leg1Boxes, ...flushSea.leg2Boxes]
        : flushSea.leg1Boxes;
      const resolvedAnchorPoi =
        mainlandCandidatePois.find((p) => p.id === resolvedSea.anchorPoiId) ?? defaultAnchorPoi;
      const verifiedLaunch = findCoastalLaunchPointForPoi({
        poi: resolvedAnchorPoi,
        seaBoxes: resolvedAllSeaBoxes,
        terrainMatrix: finalContinent.terrainMatrix,
        heightmap: finalContinent.heightmap,
        bridgeGrid,
        buildingMask: urbanBuildingMask,
        portDockOrigin: bp.portDockOrigin,
        width: W,
        height: H
      });
      const launchPoint = verifiedLaunch ?? { x: anchor.startX, y: anchor.startY };

      const tracedInBox = traceOceanSurfWaypoints({
        terrainMatrix: finalContinent.terrainMatrix,
        bridgeGrid,
        start: launchPoint,
        islandBox: surf.box,
        width: W,
        height: H,
        allowedBoxes: resolvedAllSeaBoxes
      });
      const traced =
        tracedInBox.length > 0
          ? tracedInBox
          : traceOceanSurfWaypoints({
              terrainMatrix: finalContinent.terrainMatrix,
              bridgeGrid,
              start: launchPoint,
              islandBox: surf.box,
              width: W,
              height: H
            });
      const channelWps =
        traced.length > 0
          ? traced
          : [
              launchPoint,
              {
                x: surf.box.x + Math.floor(surf.box.w / 2),
                y: surf.box.y + Math.floor(surf.box.h / 2)
              }
            ];
      const boxSafeChannelWps = channelWps.filter((wp) =>
        pointInsideParcelRects(wp.x, wp.y, resolvedAllSeaBoxes, SEA_BOX_LAUNCH_PAD)
      );
      if (plan) {
        surfChannelProfiles.push({ archetype: plan.archetype, waypoints: boxSafeChannelWps });
      } else {
        surfWaypoints.push(...boxSafeChannelWps);
      }

      const firstWp = channelWps[0]!;
      const lastWp = channelWps[channelWps.length - 1]!;
      const crossingSpan = Math.hypot(lastWp.x - firstWp.x, lastWp.y - firstWp.y);
      const wantsSeaSplit =
        crossingSpan >= splitThreshold &&
        channelWps.length >= PARCEL_ENGINE_TUNING.minSeaSplitWaypoints;

      // If an oceanic strait spans >= threshold and transitions cleanly across the seam,
      // chain 2 wide flush maritime routes (Route 19 -> Route 20 style)
      const splitResult =
        wantsSeaSplit && flushSea.leg2Boxes && flushSea.leg2Boxes.length > 0
          ? splitWaypointsAcrossSeaLegs(channelWps, flushSea.leg1Boxes, flushSea.leg2Boxes)
          : null;
      if (splitResult?.isCleanSplit && flushSea.leg2Boxes && flushSea.leg2Boxes.length > 0) {
        const midWp = splitResult.splitPoint;
        const seaJunctionId = `junction_sea_${surf.id}` as DisplayText;
        pois.push({
          id: seaJunctionId,
          name: `Estrecho ${seaNumber}-${seaNumber + 1}` as DisplayText,
          type: 'route_junction',
          footprint: { width: 2, height: 2 },
          terrainPreference: 'coast_water',
          gridX: midWp.x,
          gridY: midWp.y,
          elevation: 0
        });

        const leg1Wps = splitResult.leg1Waypoints;
        const leg2Wps = splitResult.leg2Waypoints;
        seaRouteBoxes.push(...flushSea.leg1Boxes, ...flushSea.leg2Boxes);

        const firstNum = seaNumber++;
        const secondNum = seaNumber++;
        edges.push(
          {
            id: `${plan?.id ?? `surf_route_${i + 1}`}_a` as DisplayText,
            name: formatSeaRouteName(firstNum, seaArchetype),
            fromNodeId: resolvedSeaFromNodeId,
            toNodeId: seaJunctionId,
            routeType: 'water_crossing',
            distance: FREE_LAYOUT_SCALE_CONFIGS[size].routeDistanceEstimate,
            waypoints: leg1Wps,
            parcelBoxes: flushSea.leg1Boxes,
            routeTheme: seaArchetype,
            isWaterCrossing: true,
            isSeaRoute: true,
            routeNumber: firstNum
          },
          {
            id: `${plan?.id ?? `surf_route_${i + 1}`}_b` as DisplayText,
            name: formatSeaRouteName(secondNum, seaArchetype),
            fromNodeId: seaJunctionId,
            toNodeId: surf.id,
            routeType: 'water_crossing',
            distance: FREE_LAYOUT_SCALE_CONFIGS[size].routeDistanceEstimate,
            waypoints: leg2Wps,
            parcelBoxes: flushSea.leg2Boxes,
            routeTheme: seaArchetype,
            isWaterCrossing: true,
            isSeaRoute: true,
            routeNumber: secondNum
          }
        );
        continue;
      }

      const currentSeaNum = seaNumber++;
      const combinedSeaBoxes: readonly ParcelBoxRect[] = flushSea.leg2Boxes
        ? [...flushSea.leg1Boxes, ...flushSea.leg2Boxes]
        : flushSea.leg1Boxes;
      seaRouteBoxes.push(...combinedSeaBoxes);
      edges.push({
        id: plan?.id ?? (`surf_route_${i + 1}` as DisplayText),
        name: formatSeaRouteName(currentSeaNum, seaArchetype),
        fromNodeId: resolvedSeaFromNodeId,
        toNodeId: surf.id,
        routeType: 'water_crossing',
        distance: FREE_LAYOUT_SCALE_CONFIGS[size].routeDistanceEstimate,
        waypoints: channelWps,
        parcelBoxes: combinedSeaBoxes,
        routeTheme: seaArchetype,
        isWaterCrossing: true,
        isSeaRoute: true,
        routeNumber: currentSeaNum
      });
    }
  }

  const isletTrees: TreePlacement[] = [];
  const oceanicGroundItems: GroundItemPlacement[] = [];
  dressSurfRestingIslets({
    board,
    plans: sculpted.surfRoutePlans,
    wildernessProps,
    internalTrees: isletTrees,
    microVignettes,
    tallGrassGrid,
    allowedSeaBoxes: seaRouteBoxes
  });
  dressSecondaryOceanicIslets({
    islets: bp.oceanicIslets ?? [],
    board,
    terrainMatrix: finalContinent.terrainMatrix,
    heightmap: finalContinent.heightmap,
    pathGrid,
    tallGrassGrid,
    tallGrassPatches,
    pois,
    wildernessProps,
    trees: isletTrees,
    microVignettes,
    groundItems: oceanicGroundItems,
    seed
  });
  if (isletTrees.length > 0) {
    trees.push(...isletTrees);
    trees.sort((a, b) => a.y - b.y || a.x - b.x);
  }

  // Open a WIDE, natural coastal bay box bridging every surf_treasure_isle to its adjacent mainland coast
  // (ZERO skinny 2-tile shallow-water laser pipes across deep ocean!)
  const surfCityBoxes = surfCities.map((sc) => sc.box);
  const allIsletBoxes = (bp.oceanicIslets ?? []).map((o) => o.box);
  const isExcludedIslandLand = (tx: number, ty: number): boolean =>
    allIsletBoxes.some(
      (b) => tx >= b.x - 2 && tx < b.x + b.w + 2 && ty >= b.y - 2 && ty < b.y + b.h + 2
    ) ||
    surfCityBoxes.some(
      (b) => tx >= b.x - 2 && tx < b.x + b.w + 2 && ty >= b.y - 2 && ty < b.y + b.h + 2
    );

  for (const isl of bp.oceanicIslets ?? []) {
    if (!isl.requiresSurfChannel) continue;
    const islCx = Math.floor(isl.box.x + isl.box.w / 2);
    const islCy = Math.floor(isl.box.y + isl.box.h / 2);
    const scanMax = 52 as const;
    const coastScanMarginMin = 6 as const;
    const coastScanMarginMax = 7 as const;
    let bestCoastX = -1;
    let bestCoastY = -1;
    let bestDistSq = Number.POSITIVE_INFINITY;
    for (
      let y = Math.max(coastScanMarginMin, islCy - scanMax);
      y <= Math.min(H - coastScanMarginMax, islCy + scanMax);
      y += 2
    ) {
      for (
        let x = Math.max(coastScanMarginMin, islCx - scanMax);
        x <= Math.min(W - coastScanMarginMax, islCx + scanMax);
        x += 2
      ) {
        const terr = finalContinent.terrainMatrix[y]?.[x];
        if (terr !== 'grass' && terr !== 'sand') continue;
        if (isExcludedIslandLand(x, y)) continue;
        const dSq = (x - islCx) * (x - islCx) + (y - islCy) * (y - islCy);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestCoastX = x;
          bestCoastY = y;
        }
      }
    }
    if (bestCoastX >= 0) {
      const bayPad = 4 as const;
      const minBaySpan = 16 as const;
      let x0 = Math.min(isl.box.x - bayPad, bestCoastX - bayPad);
      let x1 = Math.max(isl.box.x + isl.box.w + bayPad, bestCoastX + bayPad);
      let y0 = Math.min(isl.box.y - bayPad, bestCoastY - bayPad);
      let y1 = Math.max(isl.box.y + isl.box.h + bayPad, bestCoastY + bayPad);
      if (x1 - x0 < minBaySpan) {
        const extra = Math.ceil((minBaySpan - (x1 - x0)) / 2);
        x0 -= extra;
        x1 += extra;
      }
      if (y1 - y0 < minBaySpan) {
        const extra = Math.ceil((minBaySpan - (y1 - y0)) / 2);
        y0 -= extra;
        y1 += extra;
      }
      x0 = Math.max(4, x0);
      y0 = Math.max(4, y0);
      x1 = Math.min(W - 4, x1);
      y1 = Math.min(H - 4, y1);
      seaRouteBoxes.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    }
  }

  // Sanitize pines on sand & mountain south-foot overlaps before HM/ledge seals & NPC placement
  const sanitizedTrees: TreePlacement[] = filterPinesOnSand(
    trees,
    finalContinent.terrainMatrix,
    pois
  ).filter(
    (t) => !doesTreeOverlapMountainFoot(t, finalContinent.resolvedMountain.occupiedFootCells)
  );
  const mutableProgressionObstacles = [...progressionObstacles];
  enforcePostForestLedgeAnchorsAndHmSeals({
    board,
    continent: finalContinent,
    bp: canonicalBp,
    hmBlockedRouteIds,
    pois,
    pathGrid,
    bridgeGrid,
    tallGrassGrid,
    trees: sanitizedTrees,
    ledges,
    progressionObstacles: mutableProgressionObstacles,
    wildernessProps
  });
  for (let i = sanitizedTrees.length - 1; i >= 0; i--) {
    if (
      doesTreeOverlapMountainFoot(
        sanitizedTrees[i]!,
        finalContinent.resolvedMountain.occupiedFootCells
      )
    ) {
      sanitizedTrees.splice(i, 1);
    }
  }
  const urbanFencePts: { readonly x: number; readonly y: number }[] = [];
  const allFenceKeys = new Set<string>();
  for (const poi of pois) {
    if (poi.type === 'route_gate') continue;
    for (const p of poi.urbanLayout?.props ?? []) {
      if (p.type === 'fence_h' || p.type === 'fence_v' || p.prefabFile.includes('fence')) {
        urbanFencePts.push({ x: p.x, y: p.y });
        allFenceKeys.add(`${p.x}_${p.y}`);
      }
    }
  }
  for (let i = wildernessProps.length - 1; i >= 0; i--) {
    const wp = wildernessProps[i]!;
    if (wp.type !== 'fence_h' && wp.type !== 'fence_v' && !wp.prefabFile.includes('fence'))
      continue;
    if (wp.prefabFile.startsWith('poke_fence_white_')) {
      allFenceKeys.add(`${wp.x}_${wp.y}`);
      continue;
    }
    if (urbanFencePts.some((u) => Math.abs(u.x - wp.x) <= 3 && Math.abs(u.y - wp.y) <= 3)) {
      wildernessProps.splice(i, 1);
    } else {
      allFenceKeys.add(`${wp.x}_${wp.y}`);
    }
  }
  for (let i = sanitizedTrees.length - 1; i >= 0; i--) {
    const t = sanitizedTrees[i]!;
    const overhang = Math.max(0, t.height - 2);
    let hitsFence = false;
    for (let cy = t.y - overhang; cy <= t.y + 1 && !hitsFence; cy++) {
      for (let cx = t.x; cx < t.x + t.width; cx++) {
        if (allFenceKeys.has(`${cx}_${cy}`)) {
          hitsFence = true;
          break;
        }
      }
    }
    if (hitsFence) sanitizedTrees.splice(i, 1);
  }

  const shipOccupiedKeys = new Set<string>();
  const isLargeWorld = true;
  tryAnchorHarborSeagallopShip(
    finalContinent.terrainMatrix,
    bridgeGrid,
    bp.portDockOrigin,
    portVariant,
    W,
    H,
    shipOccupiedKeys,
    surfWaypoints,
    microVignettes,
    isLargeWorld
  );

  const allSeaChannelWaypoints: RouteWaypoint[] = [
    ...surfWaypoints,
    ...surfChannelProfiles.flatMap((p) => p.waypoints)
  ];
  composeSeaRouteInterior({
    seaRouteBoxes,
    waypoints: allSeaChannelWaypoints,
    terrainMatrix: finalContinent.terrainMatrix,
    bridgeGrid,
    maritimeRockObstacles,
    occupiedKeys: shipOccupiedKeys,
    seed,
    width: W,
    height: H
  });

  const maritimeSealing = sealCoastalSeaWithMaritimeRocks({
    terrainMatrix: finalContinent.terrainMatrix,
    bridgeGrid,
    maritimeRockObstacles,
    surfWaypoints,
    surfChannelProfiles,
    seaRouteBoxes,
    occupiedKeys: shipOccupiedKeys,
    portZones: [
      {
        x: bp.portDockOrigin.x,
        y: bp.portDockOrigin.y,
        width: PARCEL_ENGINE_TUNING.portDockW,
        height: isLargeWorld
          ? PARCEL_ENGINE_TUNING.portMaritimeZoneH
          : PARCEL_ENGINE_TUNING.portDockH
      }
    ],
    seed,
    width: W,
    height: H
  });
  applyDeepWaterCellsToContinent(finalContinent, maritimeSealing.deepWaterCells, bridgeGrid);

  const poiLookup = new Map<string, POINode>(pois.map((p) => [p.id, p]));
  const orientedEdges = edges.map((edge) => {
    if (edge.isTransitCaveWarp) return edge;
    const orientedWps = orientAndOrthogonalizeWaypoints(
      edge.waypoints,
      poiLookup.get(edge.fromNodeId),
      poiLookup.get(edge.toNodeId),
      !edge.isSeaRoute
    );
    return orientedWps === edge.waypoints ? edge : { ...edge, waypoints: orientedWps };
  });
  const overlapMinDim = MOSAIC_OVERLAP_MIN_DIM_LARGE;
  const disjointEdges = eliminateMosaicBoxOverlaps(orientedEdges, pois, overlapMinDim);
  const coloredEdges = assignMosaicRouteColorSlots(disjointEdges);
  const allPlayableMosaicBoxes: ParcelBoxRect[] = [
    ...pois.flatMap((p) => getPoiMosaicRects(p)),
    ...coloredEdges.filter((e) => !e.isTransitCaveWarp).flatMap((e) => e.parcelBoxes ?? [])
  ];

  // Step 6: Context-Aware Oriented Overworld Trainers & NPCs (100% reachable + canopy/ledge/alley-safe)
  const npcs = composeParcelWorldNpcs({
    board,
    continent: finalContinent,
    blueprint: bp,
    pois,
    pathGrid,
    bridgeGrid,
    silenceBridgeKeys,
    tallGrassGrid,
    ledges,
    surfRoutePlans: sculpted.surfRoutePlans,
    seaRouteBoxes,
    maritimeRockObstacles,
    microVignettes,
    progressionObstacles: mutableProgressionObstacles,
    trees: sanitizedTrees,
    wildernessProps,
    playableBoxes: allPlayableMosaicBoxes,
    rng
  });

  ensureNonEmptySeaRouteLegs(coloredEdges, finalContinent, bridgeGrid, maritimeRockObstacles, npcs);
  const finalNpcs = [...npcs];
  if (canonicalSpec?.meta.id === 'kanto') {
    populateKantoIconicNpcs({
      bp: canonicalBp,
      continent: finalContinent,
      pois,
      pathGrid,
      bridgeGrid,
      npcs: finalNpcs
    });
  }

  // Step 6b: BFS-Verified Off-Road & Surf Exploration Ground Item Rewards (Block 4C)
  const routeGroundItems = placeRouteGroundItems({
    board,
    continent: finalContinent,
    blueprint: bp,
    pois,
    pathGrid,
    bridgeGrid,
    ledges,
    progressionObstacles: mutableProgressionObstacles,
    surfRoutePlans: sculpted.surfRoutePlans,
    npcs: finalNpcs,
    rng
  });
  const groundItems: readonly GroundItemPlacement[] = [...routeGroundItems, ...oceanicGroundItems];
  const finalizedContinent: ContinentMapResult = {
    ...finalContinent,
    transitableGrid: buildTransitableGrid(board, allPlayableMosaicBoxes)
  };
  const routeNetwork: ResolvedRouteNetworkResult = {
    nodes: pois,
    edges: coloredEdges,
    pathGrid,
    bridgeGrid,
    portDockBridgeKeys,
    silenceBridgeKeys: silenceBridgeKeys.size > 0 ? silenceBridgeKeys : undefined,
    goldenBridgeKeys: goldenBridgeKeys.size > 0 ? goldenBridgeKeys : undefined,
    maritimeRockObstacles
  };

  const wilderness: WildernessLayerResult = {
    tallGrassGrid,
    tallGrassPatches,
    trees: sanitizedTrees,
    props: wildernessProps
  };

  const rawBuffer = buildZeroCopyPreviewBuffer(finalizedContinent, pathGrid);

  return {
    continent: finalizedContinent,
    pois,
    routeNetwork,
    wilderness,
    ledges,
    progressionObstacles: mutableProgressionObstacles,
    microVignettes,
    npcs: finalNpcs,
    groundItems,
    rawBuffer
  };
}

const COASTAL_SAND_OCEAN_SCAN_DIST = 4 as const;

function cityBoxBordersOpenWater(
  box: RectBox,
  terrainMatrix: ContinentMapResult['terrainMatrix']
): boolean {
  const H = terrainMatrix.length;
  const W = terrainMatrix[0]?.length ?? 0;
  const minX = Math.max(0, box.x - COASTAL_SAND_OCEAN_SCAN_DIST);
  const maxX = Math.min(W - 1, box.x + box.w - 1 + COASTAL_SAND_OCEAN_SCAN_DIST);
  const minY = Math.max(0, box.y - COASTAL_SAND_OCEAN_SCAN_DIST);
  const maxY = Math.min(H - 1, box.y + box.h - 1 + COASTAL_SAND_OCEAN_SCAN_DIST);

  for (let x = minX; x <= maxX; x++) {
    const north = terrainMatrix[minY]?.[x];
    const south = terrainMatrix[maxY]?.[x];
    if (
      north === 'water' ||
      north === 'water_deep' ||
      south === 'water' ||
      south === 'water_deep'
    ) {
      return true;
    }
  }
  for (let y = minY; y <= maxY; y++) {
    const west = terrainMatrix[y]?.[minX];
    const east = terrainMatrix[y]?.[maxX];
    if (west === 'water' || west === 'water_deep' || east === 'water' || east === 'water_deep') {
      return true;
    }
  }
  return false;
}

/**
 * Post-terrain guard (Phase 10C.4): ensures `coastal_sand_plaza` is strictly retained only on
 * cities whose parcel box genuinely borders open ocean water (downgrading inland forest cities).
 */
function reconcileCoastalSandAssignments(
  cities: readonly CityParcelBlueprint[],
  terrainMatrix: ContinentMapResult['terrainMatrix'],
  assignments: ReadonlyMap<DisplayText, CityDesignAssignment>,
  canonicalOverrides?: ReadonlyMap<DisplayText, CanonicalCityOverride>
): ReadonlyMap<DisplayText, CityDesignAssignment> {
  if (canonicalOverrides && canonicalOverrides.size > 0) {
    return assignments;
  }
  const reconciled = new Map<DisplayText, CityDesignAssignment>(assignments);
  let activeCoastalSandCount = 0;

  for (const city of cities) {
    const cur = reconciled.get(city.id);
    if (!cur || cur.genome.floorStyle !== 'coastal_sand_plaza') continue;
    if (city.hasPort) continue;
    if (city.isSurfOnly || !cityBoxBordersOpenWater(city.box, terrainMatrix)) {
      reconciled.set(city.id, {
        ...cur,
        genome: {
          ...cur.genome,
          floorStyle: 'classic_lawn'
        }
      });
    } else {
      activeCoastalSandCount++;
    }
  }

  // If no genuinely coastal sand town exists yet, promote 1 real ocean-fronting non-port city
  // (e.g., Cianwood / Dewford style) so genuine beachfront settlements retain coastal sand variety.
  if (activeCoastalSandCount === 0) {
    for (const city of cities) {
      if (
        city.hasPort ||
        city.isSurfOnly ||
        city.elevation > 0 ||
        city.personality === 'starter' ||
        city.personality === 'league_sanctuary'
      ) {
        continue;
      }
      const cur = reconciled.get(city.id);
      if (
        !cur ||
        cur.typology === 'pewter_elevated_terrace' ||
        cur.terrace !== undefined ||
        cur.genome.floorStyle !== 'classic_lawn'
      ) {
        continue;
      }
      if (cityBoxBordersOpenWater(city.box, terrainMatrix)) {
        reconciled.set(city.id, {
          ...cur,
          genome: {
            ...cur.genome,
            floorStyle: 'coastal_sand_plaza',
            perimeterFrame: 'open_natural'
          }
        });
        break;
      }
    }
  }

  return reconciled;
}

/**
 * Post-vegetation guard (Phase 10C.4): strips any pine tree planted on sand terrain or inside a
 * `coastal_sand_plaza` district so evergreens grow strictly on grass.
 */
function filterPinesOnSand(
  trees: readonly TreePlacement[],
  terrainMatrix: ContinentMapResult['terrainMatrix'],
  pois: readonly POINode[]
): readonly TreePlacement[] {
  const sandPlazaSet = new Set<string>();
  for (const poi of pois) {
    if (poi.urbanGenome?.floorStyle !== 'coastal_sand_plaza') continue;
    for (const c of poi.urbanLayout?.pavedPlazaCells ?? []) {
      sandPlazaSet.add(`${c.x}_${c.y}`);
    }
  }
  return trees.filter((t) => {
    if (!t.prefabFile.includes('pine')) return true;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < t.width; dx++) {
        const cx = t.x + dx;
        const cy = t.y + dy;
        if (terrainMatrix[cy]?.[cx] === 'sand' || sandPlazaSet.has(`${cx}_${cy}`)) {
          return false;
        }
      }
    }
    return true;
  });
}

const BRIDGE_CLEAR_CARDINAL_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;
const BRIDGE_CLEAR_PRUNE_MAX_PASSES = 12 as const;

function demoteMountainCellToGrass(
  hm: number[][],
  board: WorldOccupancyBoard,
  cx: number,
  cy: number,
  targetElev: number,
  nextOwner: OccupancyOwner
): void {
  hm[cy]![cx] = targetElev;
  if (
    targetElev === 0 &&
    (board.getOwner(cx, cy) === 'mountain_cliff' || board.getOwner(cx, cy) === 'mountain_floor')
  ) {
    board.setOwner(cx, cy, nextOwner);
  }
}

function clearSingleWaterBridgeCardinals(
  hm: number[][],
  bridgeX: number,
  bridgeY: number,
  board: WorldOccupancyBoard
): boolean {
  let cleared = false;
  for (const [dx, dy] of BRIDGE_CLEAR_CARDINAL_DIRS) {
    const nx = bridgeX + dx;
    const ny = bridgeY + dy;
    if ((hm[ny]?.[nx] ?? 0) > 0) {
      demoteMountainCellToGrass(hm, board, nx, ny, 0, 'grass_open');
      cleared = true;
    }
  }
  return cleared;
}

function pruneBridgeSideSliverPass(
  hm: number[][],
  W: number,
  H: number,
  board: WorldOccupancyBoard
): boolean {
  let changed = false;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const cur = hm[y]?.[x] ?? 0;
      if (cur <= 0) continue;
      const hasN = (hm[y - 1]?.[x] ?? 0) >= cur;
      const hasS = (hm[y + 1]?.[x] ?? 0) >= cur;
      const hasW = (hm[y]?.[x - 1] ?? 0) >= cur;
      const hasE = (hm[y]?.[x + 1] ?? 0) >= cur;
      const isSliver =
        (!hasN && !hasS) ||
        (!hasW && !hasE) ||
        isElongatedThinSliver(
          hm,
          x,
          y,
          cur,
          W,
          H,
          true,
          PARCEL_SLIVER_MIN_LEN,
          PARCEL_SLIVER_MAX_THICKNESS
        ) ||
        isElongatedThinSliver(
          hm,
          x,
          y,
          cur,
          W,
          H,
          false,
          PARCEL_SLIVER_MIN_LEN,
          PARCEL_SLIVER_MAX_THICKNESS
        );
      if (isSliver) {
        demoteMountainCellToGrass(hm, board, x, y, cur - 1, 'grass_open');
        changed = true;
      }
    }
  }
  return changed;
}

function enforceBridgeMountainClearance(
  baseContinent: ContinentMapResult,
  hm: number[][],
  bridgeGrid: readonly (readonly boolean[])[],
  board: WorldOccupancyBoard
): ContinentMapResult {
  const { width: W, height: H, terrainMatrix: tm } = baseContinent;
  let mtnChanged = false;

  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (!bridgeGrid[y]?.[x]) continue;
      if ((hm[y]?.[x] ?? 0) > 0) {
        demoteMountainCellToGrass(hm, board, x, y, 0, 'bridge');
        mtnChanged = true;
      }
      const terr = tm[y]?.[x];
      if (
        (terr === 'water' || terr === 'water_deep') &&
        clearSingleWaterBridgeCardinals(hm, x, y, board)
      ) {
        mtnChanged = true;
      }
    }
  }

  if (!mtnChanged) return baseContinent;

  for (let pass = 0; pass < BRIDGE_CLEAR_PRUNE_MAX_PASSES; pass++) {
    if (!pruneBridgeSideSliverPass(hm, W, H, board)) break;
  }

  return {
    ...baseContinent,
    resolvedMountain: resolveMountainMapGrid(hm, {
      paletteMatrix: baseContinent.geologicalClusters?.paletteMatrix,
      stairs: baseContinent.placedStairs
    })
  };
}

function boxContainsAnySeaFeature(
  box: ParcelBoxRect,
  rocks: readonly MaritimeRockObstacle[],
  npcs: readonly { readonly x: number; readonly y: number }[]
): boolean {
  const inBox = (pt: { readonly x: number; readonly y: number }): boolean =>
    pt.x >= box.x && pt.x < box.x + box.w && pt.y >= box.y && pt.y < box.y + box.h;
  return rocks.some(inBox) || npcs.some(inBox);
}

function populateEmptySeaLegRocks(
  edge: RouteEdge,
  box: ParcelBoxRect,
  continent: ContinentMapResult,
  bridgeGrid: readonly (readonly boolean[])[],
  existingRockKeys: Set<string>,
  maritimeRockObstacles: MaritimeRockObstacle[]
): void {
  const maxFallbackRocksPerEmptyLeg = 3 as const;
  const rockClearanceFromRoute = 3.5 as const;
  let added = 0;
  for (let y = box.y + 3; y < box.y + box.h - 3 && added < maxFallbackRocksPerEmptyLeg; y += 3) {
    for (let x = box.x + 3; x < box.x + box.w - 3 && added < maxFallbackRocksPerEmptyLeg; x += 4) {
      const key = `${x}_${y}`;
      if (
        existingRockKeys.has(key) ||
        existingRockKeys.has(`${x - 1}_${y}`) ||
        existingRockKeys.has(`${x + 1}_${y}`) ||
        existingRockKeys.has(`${x}_${y - 1}`) ||
        existingRockKeys.has(`${x}_${y + 1}`) ||
        bridgeGrid[y]?.[x]
      ) {
        continue;
      }
      const terr = continent.terrainMatrix[y]?.[x];
      if (terr !== 'water' && terr !== 'water_deep') continue;
      if (edge.waypoints.some((w) => Math.hypot(w.x - x, w.y - y) < rockClearanceFromRoute)) {
        continue;
      }
      existingRockKeys.add(key);
      maritimeRockObstacles.push({
        x,
        y,
        prefabFile: 'poke_water_rocks_calm.png'
      });
      added++;
    }
  }
}

function ensureNonEmptySeaRouteLegs(
  edges: readonly RouteEdge[],
  continent: ContinentMapResult,
  bridgeGrid: readonly (readonly boolean[])[],
  maritimeRockObstacles: MaritimeRockObstacle[],
  npcs: readonly { readonly x: number; readonly y: number }[]
): void {
  const existingRockKeys = new Set<string>(maritimeRockObstacles.map((r) => `${r.x}_${r.y}`));
  for (const edge of edges) {
    if (!edge.isSeaRoute || !edge.parcelBoxes || edge.parcelBoxes.length === 0) continue;
    const hasFeature = edge.parcelBoxes.some((box) =>
      boxContainsAnySeaFeature(box, maritimeRockObstacles, npcs)
    );
    if (!hasFeature) {
      populateEmptySeaLegRocks(
        edge,
        edge.parcelBoxes[0]!,
        continent,
        bridgeGrid,
        existingRockKeys,
        maritimeRockObstacles
      );
    }
  }
}
