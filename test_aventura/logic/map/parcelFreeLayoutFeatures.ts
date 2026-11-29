/**
 * test_aventura/logic/map/parcelFreeLayoutFeatures.ts
 *
 * BLOCK 2 GEOMETRIC & TOPOLOGICAL FEATURE BUILDERS FOR 256x256 PARCEL-FIRST REGIONS
 *
 * Encapsulates:
 *   1. Asymmetric band & staggered diagonal city coordinates (breaking 4x4 grid symmetry).
 *   2. Multi-coast Badge 5+ Surf Island placement across North, South, East, and West ocean flanks.
 *   3. Long Silence-Bridge coastal bay crossings over open ocean inlets/straits.
 *   4. Dual-mouth mountain tunnel caves piercing a shared massif between distinct valleys.
 */

import type { DisplayText } from '@francogp/auditor';

import { GEO_CARDINAL_DIRECTIONS, type CardinalDirection } from '../../types/map/poiTypes.ts';
import { FREE_LAYOUT_SCALE_CONFIGS, type FreeLayoutScaleConfig } from './parcelFreeLayoutScale.ts';
import type { RectBox } from './parcelOccupancyBoard.ts';
import type {
  BayCutoutSpec,
  BridgeRestingDeckSpec,
  CityParcelBlueprint,
  CityPersonality,
  CityStreetPattern,
  CoastalBridgeMorphology,
  CoastalBridgeSpec,
  MountainMassifSpec,
  RouteParcelBlueprint
} from './parcelRegionLayouts.ts';
import { pickFrom, sectorKey, snapEven, type GridWaypoint } from './parcelRngUtils.ts';

export const FREE_LAYOUT_SHAPES = [
  'organic_arc',
  'twin_valleys',
  'diagonal_sweep',
  'coastal_peninsula',
  'grand_ring'
] as const;
export type FreeLayoutShape = (typeof FREE_LAYOUT_SHAPES)[number];

export interface SectorCoord {
  readonly col: number;
  readonly row: number;
}

export interface PlacedSectorCity {
  readonly col: number;
  readonly row: number;
  readonly key: string;
  readonly id: DisplayText;
  readonly name: DisplayText;
  readonly personality: CityPersonality;
  readonly poiType: 'town' | 'city' | 'pokemon_league';
  readonly streetPattern: CityStreetPattern;
  readonly roadMaterial: 'dirt' | 'paved' | 'stone';
  readonly box: RectBox;
  readonly elevation: number;
  readonly hasGym: boolean;
  readonly hasPort: boolean;
  readonly progressionIndex: number;
  readonly tier: number;
  readonly gateways: { north?: number; south?: number; east?: number; west?: number };
}

export interface IrregularBandLayout {
  readonly colOrigins: readonly number[];
  readonly colSizes: readonly number[];
  readonly rowOrigins: readonly number[];
  readonly rowSizes: readonly number[];
  readonly staggerX: number;
  readonly staggerY: number;
}

export interface SurfIslandPlacementPlan {
  readonly coord: SectorCoord;
  readonly coast: CardinalDirection;
  readonly box: RectBox;
  readonly gateways: { north?: number; south?: number; east?: number; west?: number };
  readonly bayCutout: BayCutoutSpec;
}

export function rectsOverlapWithPad(a: RectBox, b: RectBox, pad: number): boolean {
  return (
    a.x - pad < b.x + b.w && a.x + a.w + pad > b.x && a.y - pad < b.y + b.h && a.y + a.h + pad > b.y
  );
}

/**
 * Generates non-uniform column and row band widths summing to scale.targetSpan
 * plus diagonal brick-stagger amplitudes so city centers never fall on a rigid N×M grid.
 */
export function buildIrregularBandLayout(
  rng: () => number,
  scale: FreeLayoutScaleConfig = FREE_LAYOUT_SCALE_CONFIGS[256]
): IrregularBandLayout {
  const buildAxis = (count: number, origin: number): { origins: number[]; sizes: number[] } => {
    const raw: number[] = [];
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const value = scale.bandRawBase + Math.floor(rng() * scale.bandRawJitter);
      raw.push(value);
      sum += value;
    }
    const sizes = raw.map((v) =>
      Math.max(
        scale.bandMinSize,
        Math.min(scale.bandMaxSize, snapEven((v / sum) * scale.targetSpan))
      )
    );
    let total = 0;
    for (const sz of sizes) total += sz;
    const diff = scale.targetSpan - total;
    const adjustIdx = Math.min(1, count - 1);
    sizes[adjustIdx] = Math.max(
      scale.bandMinSize,
      Math.min(scale.bandMaxSize, sizes[adjustIdx]! + snapEven(diff))
    );
    const origins: number[] = [];
    let cursor = origin;
    for (const sz of sizes) {
      origins.push(cursor);
      cursor += sz;
    }
    return { origins, sizes };
  };

  const xAxis = buildAxis(scale.gridCols, scale.bandOrigin);
  const yAxis = buildAxis(scale.gridRows, scale.bandOrigin);
  const staggerHigh = 6 as const;
  const staggerX = rng() > 0.5 ? staggerHigh : 4;
  const staggerY = rng() > 0.5 ? staggerHigh : 4;

  return {
    colOrigins: xAxis.origins,
    colSizes: xAxis.sizes,
    rowOrigins: yAxis.origins,
    rowSizes: yAxis.sizes,
    staggerX,
    staggerY
  };
}

const FEATURE_TUNING = {
  cityPlacementAttempts: 12,
  twinValleyCorePenalty: -1.4,
  twinValleyEdgeBonus: 0.3,
  twinValleyOuterBonus: 1.5,
  diagSweepMatchBonus: 1.6,
  diagSweepMissPenalty: -0.9,
  peninsulaRimBonus: 1.2,
  peninsulaInteriorPenalty: -0.7,
  organicArcRadiusThreshold: 1.2,
  organicArcInnerPenalty: -0.4,
  organicArcScaledCutoff: 0.8,
  twinValleyMinNorm: 0.25,
  twinValleyMaxNorm: 0.75,
  diagThresholdMargin: 0.05,
  bayApproxPad: 8,
  bayCutoutOverlapPad: 6,
  surfCoastEdgeOffset: 18,
  surfBayLateralPad: 8,
  surfBayDepthPad: 7,
  surfEastWestGateRel: 7,
  bridgeMinTotalSpan: 18,
  bridgeMinStraightSpan: 16,
  tunnelMinFlankGap: 6,
  tunnelMinSouthSpan: 8,
  tunnelMinLowerSegW: 6,
  tunnelLowerSegH: 8,
  harborSideGateRel: 6,
  defaultSideGateRel: 8,
  northGateMinRel: 8,
  northGateMaxRel: 14
} as const;

export interface AsymmetricCityBoxOptions {
  readonly col: number;
  readonly row: number;
  readonly w: number;
  readonly h: number;
  readonly isHarbor: boolean;
  readonly bands: IrregularBandLayout;
  readonly existingBoxes: readonly RectBox[];
  readonly surfBoxes: readonly RectBox[];
  readonly rng: () => number;
  readonly mapW: number;
  readonly mapH: number;
}

/**
 * Computes an organic, non-grid-aligned city box inside its irregular band with diagonal stagger
 * and wide random jitter, clamped safely against map margins and existing boxes.
 */
export function computeAsymmetricCityBox(opts: AsymmetricCityBoxOptions): RectBox {
  const { col, row, w, h, isHarbor, bands, existingBoxes, surfBoxes, rng, mapW, mapH } = opts;
  const bandX = bands.colOrigins[col]!;
  const bandW = bands.colSizes[col]!;
  const bandY = bands.rowOrigins[row]!;
  const bandH = bands.rowSizes[row]!;

  const baseCenterX = bandX + Math.floor((bandW - w) / 2);
  const baseCenterY = bandY + Math.floor((bandH - h) / 2);
  const dirX = row % 2 === 0 ? -1 : 1;
  const dirY = col % 2 === 0 ? -1 : 1;

  const minWorldX = 18;
  const maxWorldX = mapW - w - 18;
  const minWorldY = 18;
  const maxWorldY = isHarbor ? mapH - h - 32 : mapH - h - 20;

  // Allow wide offset inside the band plus slight controlled bleed to break strict 4x4 alignment
  const minBandX = Math.max(minWorldX, bandX - 2);
  const maxBandX = Math.min(maxWorldX, bandX + bandW - w + 2);
  const minBandY = Math.max(minWorldY, bandY - 2);
  const maxBandY = Math.min(maxWorldY, bandY + bandH - h + 2);

  const isClear = (cand: RectBox): boolean => {
    for (const other of existingBoxes) {
      if (rectsOverlapWithPad(cand, other, 10)) return false;
    }
    for (const sBox of surfBoxes) {
      if (rectsOverlapWithPad(cand, sBox, 14)) return false;
    }
    return true;
  };
  const ROW_BAND_HALF_H = 18 as const;
  const countRowBandPeers = (cand: RectBox): number => {
    const cy = cand.y + cand.h / 2;
    let peers = 0;
    for (const other of existingBoxes) {
      if (Math.abs(other.y + other.h / 2 - cy) <= ROW_BAND_HALF_H) peers++;
    }
    return peers;
  };

  const extendedMinY = Math.max(minWorldY, minBandY - 6);
  const extendedMaxY = Math.min(maxWorldY, maxBandY + 6);
  let bestFallback: RectBox | null = null;
  let bestFallbackPeers = Number.POSITIVE_INFINITY;
  for (let attempt = 0; attempt < FEATURE_TUNING.cityPlacementAttempts; attempt++) {
    const scale = attempt < 8 ? 1 : 0.45;
    const rawJx =
      Math.round((rng() * 2 - 1) * 10 * scale) + Math.round(dirX * bands.staggerX * scale);
    const verticalWave = Math.round(dirY * (bands.staggerY + 4) * scale);
    const rawJy = isHarbor
      ? -4 + Math.round((rng() * 2 - 1) * 6 * scale)
      : Math.round((rng() * 2 - 1) * 14 * scale) + verticalWave;
    const cx = snapEven(Math.max(minBandX, Math.min(maxBandX, baseCenterX + rawJx)));
    const cy = snapEven(Math.max(extendedMinY, Math.min(extendedMaxY, baseCenterY + rawJy)));
    const cand: RectBox = { x: cx, y: cy, w, h };
    if (!isClear(cand)) continue;
    const peers = countRowBandPeers(cand);
    if (peers < 3) return cand;
    if (peers < bestFallbackPeers) {
      bestFallbackPeers = peers;
      bestFallback = cand;
    }
  }
  if (bestFallback) return bestFallback;

  return {
    x: snapEven(Math.max(minWorldX, Math.min(maxWorldX, baseCenterX))),
    y: snapEven(Math.max(minWorldY, Math.min(maxWorldY, baseCenterY))),
    w,
    h
  };
}

/**
 * Scores a candidate frontier sector according to the seed's asymmetric macro-silhouette.
 */
export function scoreShapeSectorBias(
  shape: FreeLayoutShape,
  col: number,
  row: number,
  seedParity: number,
  gridCols = 4,
  gridRows = 4
): number {
  const maxCol = Math.max(1, gridCols - 1);
  const maxRow = Math.max(1, gridRows - 1);
  const normX = col / maxCol;
  const normY = row / maxRow;
  const diagThreshold = 1 / maxCol + FEATURE_TUNING.diagThresholdMargin;

  if (shape === 'twin_valleys') {
    const isCenterCol =
      normX > FEATURE_TUNING.twinValleyMinNorm && normX < FEATURE_TUNING.twinValleyMaxNorm;
    const isCenterRow =
      normY > FEATURE_TUNING.twinValleyMinNorm && normY < FEATURE_TUNING.twinValleyMaxNorm;
    return isCenterCol
      ? isCenterRow
        ? FEATURE_TUNING.twinValleyCorePenalty
        : FEATURE_TUNING.twinValleyEdgeBonus
      : FEATURE_TUNING.twinValleyOuterBonus;
  }
  if (shape === 'diagonal_sweep') {
    const diagDist = seedParity === 0 ? Math.abs(normX - normY) : Math.abs(normX - (1 - normY));
    return diagDist <= diagThreshold
      ? FEATURE_TUNING.diagSweepMatchBonus
      : FEATURE_TUNING.diagSweepMissPenalty;
  }
  if (shape === 'coastal_peninsula') {
    const isOuterRim = col === 0 || col === maxCol || row === 0 || row === maxRow;
    return isOuterRim ? FEATURE_TUNING.peninsulaRimBonus : FEATURE_TUNING.peninsulaInteriorPenalty;
  }
  if (shape === 'organic_arc') {
    const centerX = maxCol / 2;
    const centerY = maxRow / 2;
    const scaledDist = Math.hypot((col - centerX) / centerX, (row - centerY) / centerY);
    return scaledDist >= FEATURE_TUNING.organicArcScaledCutoff
      ? 1.0
      : FEATURE_TUNING.organicArcInnerPenalty;
  }
  return 0;
}

function buildCoastSectorCandidates(
  coast: CardinalDirection,
  gridCols: number,
  gridRows: number
): readonly SectorCoord[] {
  const maxCol = gridCols - 1;
  const maxRow = gridRows - 1;
  if (coast === 'north' || coast === 'south') {
    const row = coast === 'north' ? 0 : maxRow;
    const res: SectorCoord[] = [
      { col: 0, row },
      { col: maxCol, row }
    ];
    for (let c = 1; c < maxCol; c++) {
      res.push({ col: c, row });
    }
    return res;
  }
  const col = coast === 'west' ? 0 : maxCol;
  const res: SectorCoord[] = [];
  for (let r = 1; r < maxRow; r++) {
    res.push({ col, row: r });
  }
  res.push({ col, row: 0 }, { col, row: maxRow });
  return res;
}

export interface PlanMultiCoastSurfIslandsOptions {
  readonly surfCount: 1 | 2 | 3;
  readonly seed: number;
  readonly bands: IrregularBandLayout;
  readonly rng: () => number;
  readonly mapW: number;
  readonly mapH: number;
  readonly gridCols?: number;
  readonly gridRows?: number;
}

/**
 * Selects 1 to 3 Badge 5+ Surf Islands distributed freely across North, South, East, or West ocean coasts.
 */
export function planMultiCoastSurfIslands(
  opts: PlanMultiCoastSurfIslandsOptions
): readonly SurfIslandPlacementPlan[] {
  const { surfCount, seed, bands, rng, mapW, mapH } = opts;
  const gridCols = opts.gridCols ?? bands.colOrigins.length;
  const gridRows = opts.gridRows ?? bands.rowOrigins.length;
  const sw = 22 as const;
  const sh = 16 as const;
  const surfSeedDivisor = 7 as const;

  // Deterministic rotation across all 4 ocean coasts so seeds explore North, East, West & South evenly
  const primaryCoastIndex =
    Math.abs(seed * 3 + Math.trunc(seed / surfSeedDivisor)) % GEO_CARDINAL_DIRECTIONS.length;
  const primaryCoast = GEO_CARDINAL_DIRECTIONS[primaryCoastIndex]!;
  const otherCoasts = GEO_CARDINAL_DIRECTIONS.filter((c) => c !== primaryCoast);
  const secondaryCoast = pickFrom(otherCoasts, rng);
  const remainingCoasts = otherCoasts.filter((c) => c !== secondaryCoast);
  const tertiaryCoast = pickFrom(remainingCoasts, rng);

  const chosenCoasts: readonly CardinalDirection[] =
    surfCount === 3
      ? [primaryCoast, secondaryCoast, tertiaryCoast]
      : surfCount === 2
        ? [primaryCoast, secondaryCoast]
        : [primaryCoast];

  const plans: SurfIslandPlacementPlan[] = [];
  const usedCoords: SectorCoord[] = [];

  for (const coast of chosenCoasts) {
    const allCandidates = buildCoastSectorCandidates(coast, gridCols, gridRows);
    const candidates = allCandidates.filter((cand) =>
      usedCoords.every((u) => Math.abs(u.col - cand.col) + Math.abs(u.row - cand.row) >= 2)
    );
    const coord = pickFrom(candidates.length > 0 ? candidates : allCandidates, rng);
    usedCoords.push(coord);

    const bx = bands.colOrigins[coord.col]!;
    const bw = bands.colSizes[coord.col]!;
    const by = bands.rowOrigins[coord.row]!;
    const bh = bands.rowSizes[coord.row]!;

    let sx = snapEven(bx + Math.floor((bw - sw) / 2));
    let sy = snapEven(by + Math.floor((bh - sh) / 2));
    let gateways: { north?: number; south?: number; east?: number; west?: number };
    let bayCutout: BayCutoutSpec;

    if (coast === 'north') {
      sy = FEATURE_TUNING.surfCoastEdgeOffset;
      gateways = { south: 10 };
      bayCutout = {
        minX: Math.max(0, sx - FEATURE_TUNING.surfBayLateralPad),
        maxX: Math.min(mapW - 1, sx + sw + FEATURE_TUNING.surfBayLateralPad),
        minY: 0,
        maxY: sy + sh + FEATURE_TUNING.surfBayDepthPad
      };
    } else if (coast === 'south') {
      sy = snapEven(mapH - sh - FEATURE_TUNING.surfCoastEdgeOffset);
      gateways = { south: 10 };
      bayCutout = {
        minX: Math.max(0, sx - FEATURE_TUNING.surfBayLateralPad),
        maxX: Math.min(mapW - 1, sx + sw + FEATURE_TUNING.surfBayLateralPad),
        minY: sy - FEATURE_TUNING.surfBayDepthPad,
        maxY: mapH - 1
      };
    } else if (coast === 'west') {
      sx = FEATURE_TUNING.surfCoastEdgeOffset;
      gateways = { east: FEATURE_TUNING.surfEastWestGateRel };
      bayCutout = {
        minX: 0,
        maxX: sx + sw + FEATURE_TUNING.surfBayDepthPad,
        minY: Math.max(0, sy - FEATURE_TUNING.surfBayLateralPad),
        maxY: Math.min(mapH - 1, sy + sh + FEATURE_TUNING.surfBayLateralPad)
      };
    } else {
      sx = snapEven(mapW - sw - FEATURE_TUNING.surfCoastEdgeOffset);
      gateways = { west: FEATURE_TUNING.surfEastWestGateRel };
      bayCutout = {
        minX: sx - FEATURE_TUNING.surfBayDepthPad,
        maxX: mapW - 1,
        minY: Math.max(0, sy - FEATURE_TUNING.surfBayLateralPad),
        maxY: Math.min(mapH - 1, sy + sh + FEATURE_TUNING.surfBayLateralPad)
      };
    }

    plans.push({
      coord,
      coast,
      box: { x: sx, y: sy, w: sw, h: sh },
      gateways,
      bayCutout
    });
  }

  return plans;
}

interface CoastalBridgeAttemptInput {
  readonly routes: RouteParcelBlueprint[];
  readonly cityByKey: ReadonlyMap<string, PlacedSectorCity>;
  readonly allCityBoxes: readonly RectBox[];
  readonly surfBoxes: readonly RectBox[];
  readonly portEsplanadeBox: RectBox;
  readonly portDockOrigin: { readonly x: number; readonly y: number };
  readonly gatedRouteNumbers: ReadonlySet<number>;
  readonly mapW: number;
  readonly mapH: number;
  readonly rng: () => number;
}

function isBayCorridorClear(
  bayRect: RectBox,
  ignoreCityBoxes: readonly RectBox[],
  allCityBoxes: readonly RectBox[],
  surfBoxes: readonly RectBox[],
  otherRouteBoxes: readonly RectBox[],
  portEsplanadeBox: RectBox,
  portSeaLane: RectBox
): boolean {
  if (rectsOverlapWithPad(bayRect, portEsplanadeBox, 4)) return false;
  if (rectsOverlapWithPad(bayRect, portSeaLane, 4)) return false;
  for (const sBox of surfBoxes) {
    if (rectsOverlapWithPad(bayRect, sBox, 4)) return false;
  }
  for (const cBox of allCityBoxes) {
    const isIgnored = ignoreCityBoxes.some((ig) => ig.x === cBox.x && ig.y === cBox.y);
    if (isIgnored) {
      if (rectsOverlapWithPad(bayRect, cBox, 3)) return false;
    } else if (rectsOverlapWithPad(bayRect, cBox, 5)) {
      return false;
    }
  }
  for (const rBox of otherRouteBoxes) {
    if (rectsOverlapWithPad(bayRect, rBox, 4)) return false;
  }
  return true;
}

function computeRouteBoundingSeg(segments: readonly RectBox[]): RectBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of segments) {
    if (s.x < minX) minX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.x + s.w > maxX) maxX = s.x + s.w;
    if (s.y + s.h > maxY) maxY = s.y + s.h;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

interface MultiShapeBridgePlan {
  readonly morphology: CoastalBridgeMorphology;
  readonly mainWaypoints: readonly GridWaypoint[];
  readonly branchBridgeWaypoints?: readonly GridWaypoint[];
  readonly restingDecks: readonly BridgeRestingDeckSpec[];
  readonly waterBox: RectBox;
}

const DECK_WIDTH = 4 as const;
const DECK_HEIGHT_ATTACHED = 3 as const;
const DECK_HEIGHT_PIER = 4 as const;
const BRIDGE_WATER_CLEAR_PAD = 3 as const;
const MIN_L_BEND_WATER_SPAN = 12 as const;

function assembleBuiltCoastalBridgeRoute(input: {
  readonly route: RouteParcelBlueprint;
  readonly orientation: 'horizontal' | 'vertical';
  readonly seg: RectBox;
  readonly bayRect: RectBox;
  readonly flank: CardinalDirection;
  readonly fallbackWaypoints: readonly GridWaypoint[];
  readonly plan: MultiShapeBridgePlan;
}): { readonly updatedRoute: RouteParcelBlueprint; readonly bayCutout: BayCutoutSpec } {
  const { route, orientation, seg, bayRect, flank, fallbackWaypoints, plan } = input;
  const updatedWaypoints =
    fallbackWaypoints.length > 2 && plan.morphology !== 'l_bend'
      ? [fallbackWaypoints[0]!, ...plan.mainWaypoints.slice(1)]
      : plan.mainWaypoints;
  const expandedSeg: RectBox =
    orientation === 'horizontal'
      ? {
          x: seg.x,
          y: Math.min(seg.y, plan.waterBox.y - 2),
          w: seg.w,
          h:
            Math.max(seg.y + seg.h, plan.waterBox.y + plan.waterBox.h + 2) -
            Math.min(seg.y, plan.waterBox.y - 2)
        }
      : {
          x: Math.min(seg.x, plan.waterBox.x - 2),
          y: seg.y,
          w:
            Math.max(seg.x + seg.w, plan.waterBox.x + plan.waterBox.w + 2) -
            Math.min(seg.x, plan.waterBox.x - 2),
          h: seg.h
        };
  const coastalBridge: CoastalBridgeSpec = {
    orientation,
    morphology: plan.morphology,
    waterBox: plan.waterBox,
    oceanFlank: flank,
    bridgeStyle: 'silence_wood',
    restingDecks: plan.restingDecks,
    branchBridgeWaypoints: plan.branchBridgeWaypoints
  };
  const bayCutout: BayCutoutSpec = {
    minX: bayRect.x,
    maxX: bayRect.x + bayRect.w - 1,
    minY: bayRect.y,
    maxY: bayRect.y + bayRect.h - 1
  };
  return {
    updatedRoute: {
      ...route,
      personality: 'coastal_breeze',
      segments: [expandedSeg],
      pathWaypoints: updatedWaypoints,
      branchWaypoints: plan.branchBridgeWaypoints,
      internalReliefs: undefined,
      genome: route.genome
        ? { ...route.genome, corridorShape: 'coastal_promenade', topoRole: 'coastal_corridor' }
        : undefined,
      coastalBridge
    },
    bayCutout
  };
}

function planMultiShapeCoastalBridge(input: {
  readonly routeNumber: number;
  readonly orientation: 'horizontal' | 'vertical';
  readonly a: GridWaypoint;
  readonly b: GridWaypoint;
  readonly baseWaterBox: RectBox;
  readonly flank: CardinalDirection;
  readonly mapW: number;
  readonly mapH: number;
}): MultiShapeBridgePlan {
  const { routeNumber, orientation, a, b, baseWaterBox, flank, mapW, mapH } = input;
  const minSafeX = 2;
  const maxSafeX = mapW - 3;
  const minSafeY = 2;
  const maxSafeY = mapH - 3;

  if (orientation === 'horizontal') {
    const waterX = baseWaterBox.x;
    const waterW = baseWaterBox.w;
    const midX = snapEven(waterX + Math.floor(waterW / 2));
    const flankSign = flank === 'south' ? 1 : -1;
    const deckAnchor: CardinalDirection = flank === 'south' ? 'north' : 'south';

    // When endpoints differ across Y by >= 4 tiles, place a clean 90-degree L-bend with a side-attached 4x3 deck on the longer straight leg
    if (Math.abs(a.y - b.y) >= 4 && waterW >= MIN_L_BEND_WATER_SPAN) {
      const minY = Math.min(a.y, b.y);
      const maxY = Math.max(a.y, b.y);
      const turnX = midX;
      const westArmSpan = turnX - waterX;
      const eastArmSpan = waterX + waterW - (turnX + 2);
      const useWestArm = westArmSpan >= eastArmSpan;
      const armY = useWestArm ? (a.x <= b.x ? a.y : b.y) : a.x <= b.x ? b.y : a.y;
      const armStart = useWestArm ? waterX + 1 : turnX + 3;
      const armEnd = useWestArm ? turnX - 2 : waterX + waterW - 2;
      const canAttachArmDeck = armEnd - armStart + 1 >= DECK_WIDTH;
      const deckX = Math.max(
        armStart,
        Math.min(armEnd - DECK_WIDTH + 1, Math.floor((armStart + armEnd - DECK_WIDTH) / 2))
      );
      const deckOnSouth = armY >= Math.max(a.y, b.y);
      const deckY = deckOnSouth ? armY + 2 : armY - DECK_HEIGHT_ATTACHED;
      const deckFitsBounds = deckY >= minSafeY + 1 && deckY + DECK_HEIGHT_ATTACHED <= maxSafeY - 1;
      const restingDecks: BridgeRestingDeckSpec[] =
        canAttachArmDeck && deckFitsBounds
          ? [
              {
                x: deckX,
                y: deckY,
                w: DECK_WIDTH,
                h: DECK_HEIGHT_ATTACHED,
                kind: 'resting_deck',
                anchorSide: deckOnSouth ? 'north' : 'south'
              }
            ]
          : [];
      const wbMinY = Math.max(
        minSafeY,
        Math.min(
          baseWaterBox.y,
          minY - 4,
          restingDecks.length > 0 ? deckY - BRIDGE_WATER_CLEAR_PAD : minY - 4
        )
      );
      const wbMaxY = Math.min(
        maxSafeY,
        Math.max(
          baseWaterBox.y + baseWaterBox.h,
          maxY + 5,
          restingDecks.length > 0 ? deckY + DECK_HEIGHT_ATTACHED + BRIDGE_WATER_CLEAR_PAD : maxY + 5
        )
      );
      return {
        morphology: 'l_bend',
        mainWaypoints: [a, { x: turnX, y: a.y }, { x: turnX, y: b.y }, b],
        restingDecks,
        waterBox: { x: waterX, y: wbMinY, w: waterW, h: wbMaxY - wbMinY }
      };
    }

    const baseY = b.y;
    const approachX =
      a.x <= b.x
        ? Math.max(minSafeX, Math.min(a.x, waterX - 2))
        : Math.min(maxSafeX, Math.max(a.x, waterX + waterW + 1));
    const levelMainWaypoints: readonly GridWaypoint[] =
      a.y === baseY ? [a, b] : [a, { x: approachX, y: a.y }, { x: approachX, y: baseY }, b];
    const canSteppedOrFork = waterW >= 16;
    const shapeRoll = routeNumber % 3;

    if (canSteppedOrFork && shapeRoll === 0) {
      // Z-stepped Silence Bridge jog inside bay water: guaranteed >= 4 tile vertical separation from BOTH a.y and b.y
      // so opposing horizontal legs NEVER stack into a 4-row overlap or leave a dangling stub at leg1X.
      const shiftMag = 4;
      const targetShiftY =
        flank === 'south' ? Math.max(a.y, b.y) + shiftMag : Math.min(a.y, b.y) - shiftMag;
      const shiftedY = Math.max(minSafeY + 3, Math.min(maxSafeY - 5, targetShiftY));
      const leg1X = snapEven(waterX + Math.floor(waterW * 0.24));
      const leg2X = snapEven(waterX + Math.floor(waterW * 0.76));
      const validLegs = leg1X >= waterX + 2 && leg2X >= leg1X + 8 && leg2X <= waterX + waterW - 4;
      const clearOfBothEnds = Math.abs(shiftedY - a.y) >= 4 && Math.abs(shiftedY - b.y) >= 4;
      if (validLegs && clearOfBothEnds) {
        const deckX = Math.max(
          leg1X + 3,
          Math.min(leg2X - DECK_WIDTH - 1, snapEven(Math.floor((leg1X + 2 + leg2X) / 2)) - 2)
        );
        const deckY = flank === 'south' ? shiftedY + 2 : shiftedY - DECK_HEIGHT_ATTACHED;
        const deckFitsX = deckX >= leg1X + 3 && deckX + DECK_WIDTH <= leg2X - 1;
        const deckFitsY = deckY >= minSafeY + 1 && deckY + DECK_HEIGHT_ATTACHED <= maxSafeY - 1;
        const minSpanY = Math.min(a.y, b.y, shiftedY);
        const maxSpanY = Math.max(a.y, b.y, shiftedY);
        const wbMinY = Math.max(
          minSafeY,
          Math.min(
            baseWaterBox.y,
            minSpanY - 4,
            deckFitsX && deckFitsY ? deckY - BRIDGE_WATER_CLEAR_PAD : minSpanY - 4
          )
        );
        const wbMaxY = Math.min(
          maxSafeY,
          Math.max(
            baseWaterBox.y + baseWaterBox.h,
            maxSpanY + 5,
            deckFitsX && deckFitsY
              ? deckY + DECK_HEIGHT_ATTACHED + BRIDGE_WATER_CLEAR_PAD
              : maxSpanY + 5
          )
        );
        return {
          morphology: 'zig_zag_stepped',
          mainWaypoints: [
            a,
            { x: leg1X, y: a.y },
            { x: leg1X, y: shiftedY },
            { x: leg2X, y: shiftedY },
            { x: leg2X, y: b.y },
            b
          ],
          restingDecks:
            deckFitsX && deckFitsY
              ? [
                  {
                    x: deckX,
                    y: deckY,
                    w: DECK_WIDTH,
                    h: DECK_HEIGHT_ATTACHED,
                    kind: 'resting_deck',
                    anchorSide: deckAnchor
                  }
                ]
              : [],
          waterBox: { x: waterX, y: wbMinY, w: waterW, h: wbMaxY - wbMinY }
        };
      }
    }

    if (canSteppedOrFork && shapeRoll === 1) {
      // Route 12 south-of-Lavender motif: T-spur over bay leading to a 4x4 wide resting pier deck
      const spurLen = 4;
      const spurX = snapEven(midX);
      const spurTipY = Math.max(
        minSafeY + 4,
        Math.min(maxSafeY - 6, baseY + flankSign * (2 + spurLen))
      );
      const deckX = Math.max(waterX + 2, Math.min(waterX + waterW - DECK_WIDTH - 2, spurX - 1));
      const deckY = flank === 'south' ? spurTipY + 1 : spurTipY - DECK_HEIGHT_PIER;
      const wbMinY = Math.max(minSafeY, Math.min(baseWaterBox.y, deckY - BRIDGE_WATER_CLEAR_PAD));
      const wbMaxY = Math.min(
        maxSafeY,
        Math.max(baseWaterBox.y + baseWaterBox.h, deckY + DECK_HEIGHT_PIER + BRIDGE_WATER_CLEAR_PAD)
      );
      return {
        morphology: 'lavender_fork_t',
        mainWaypoints: levelMainWaypoints,
        branchBridgeWaypoints: [
          { x: spurX, y: baseY },
          { x: spurX, y: flank === 'south' ? deckY - 1 : deckY + DECK_HEIGHT_PIER - 1 }
        ],
        restingDecks: [
          {
            x: deckX,
            y: deckY,
            w: DECK_WIDTH,
            h: DECK_HEIGHT_PIER,
            kind: 'islet_dock',
            anchorSide: deckAnchor
          }
        ],
        waterBox: { x: waterX, y: wbMinY, w: waterW, h: wbMaxY - wbMinY }
      };
    }

    // Straight bridge with clean 4x3 attached resting deck
    const deckX = Math.max(waterX + 2, Math.min(waterX + waterW - DECK_WIDTH - 2, midX - 1));
    const deckY = flank === 'south' ? baseY + 2 : baseY - DECK_HEIGHT_ATTACHED;
    const wbMinY = Math.max(minSafeY, Math.min(baseWaterBox.y, deckY - BRIDGE_WATER_CLEAR_PAD));
    const wbMaxY = Math.min(
      maxSafeY,
      Math.max(
        baseWaterBox.y + baseWaterBox.h,
        deckY + DECK_HEIGHT_ATTACHED + BRIDGE_WATER_CLEAR_PAD
      )
    );
    return {
      morphology: 'straight_deck',
      mainWaypoints: levelMainWaypoints,
      restingDecks: [
        {
          x: deckX,
          y: deckY,
          w: DECK_WIDTH,
          h: DECK_HEIGHT_ATTACHED,
          kind: 'resting_deck',
          anchorSide: deckAnchor
        }
      ],
      waterBox: { x: waterX, y: wbMinY, w: waterW, h: wbMaxY - wbMinY }
    };
  }

  // Vertical bridge branch (symmetric horizontal shifts & spurs)
  const waterY = baseWaterBox.y;
  const waterH = baseWaterBox.h;
  const midY = snapEven(waterY + Math.floor(waterH / 2));
  const flankSign = flank === 'east' ? 1 : -1;
  const deckAnchor: CardinalDirection = flank === 'east' ? 'west' : 'east';

  if (Math.abs(a.x - b.x) >= 4 && waterH >= MIN_L_BEND_WATER_SPAN) {
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const turnY = midY;
    const northArmSpan = turnY - waterY;
    const southArmSpan = waterY + waterH - (turnY + 2);
    const useNorthArm = northArmSpan >= southArmSpan;
    const armX = useNorthArm ? (a.y <= b.y ? a.x : b.x) : a.y <= b.y ? b.x : a.x;
    const armStart = useNorthArm ? waterY + 1 : turnY + 3;
    const armEnd = useNorthArm ? turnY - 2 : waterY + waterH - 2;
    const canAttachArmDeck = armEnd - armStart + 1 >= DECK_WIDTH;
    const deckY = Math.max(
      armStart,
      Math.min(armEnd - DECK_WIDTH + 1, Math.floor((armStart + armEnd - DECK_WIDTH) / 2))
    );
    const deckOnEast = armX >= Math.max(a.x, b.x);
    const deckX = deckOnEast ? armX + 2 : armX - DECK_HEIGHT_ATTACHED;
    const deckFitsBounds = deckX >= minSafeX + 1 && deckX + DECK_HEIGHT_ATTACHED <= maxSafeX - 1;
    const restingDecks: BridgeRestingDeckSpec[] =
      canAttachArmDeck && deckFitsBounds
        ? [
            {
              x: deckX,
              y: deckY,
              w: DECK_HEIGHT_ATTACHED,
              h: DECK_WIDTH,
              kind: 'resting_deck',
              anchorSide: deckOnEast ? 'west' : 'east'
            }
          ]
        : [];
    const wbMinX = Math.max(
      minSafeX,
      Math.min(
        baseWaterBox.x,
        minX - 4,
        restingDecks.length > 0 ? deckX - BRIDGE_WATER_CLEAR_PAD : minX - 4
      )
    );
    const wbMaxX = Math.min(
      maxSafeX,
      Math.max(
        baseWaterBox.x + baseWaterBox.w,
        maxX + 5,
        restingDecks.length > 0 ? deckX + DECK_HEIGHT_ATTACHED + BRIDGE_WATER_CLEAR_PAD : maxX + 5
      )
    );
    return {
      morphology: 'l_bend',
      mainWaypoints: [a, { x: a.x, y: turnY }, { x: b.x, y: turnY }, b],
      restingDecks,
      waterBox: { x: wbMinX, y: waterY, w: wbMaxX - wbMinX, h: waterH }
    };
  }

  const baseX = b.x;
  const approachY =
    a.y <= b.y
      ? Math.max(minSafeY, Math.min(a.y, waterY - 2))
      : Math.min(maxSafeY, Math.max(a.y, waterY + waterH + 1));
  const levelMainWaypoints: readonly GridWaypoint[] =
    a.x === baseX ? [a, b] : [a, { x: a.x, y: approachY }, { x: baseX, y: approachY }, b];
  const canSteppedOrFork = waterH >= 16;
  const shapeRoll = routeNumber % 3;

  if (canSteppedOrFork && shapeRoll === 0) {
    const shiftMag = 4;
    const targetShiftX =
      flank === 'east' ? Math.max(a.x, b.x) + shiftMag : Math.min(a.x, b.x) - shiftMag;
    const shiftedX = Math.max(minSafeX + 3, Math.min(maxSafeX - 5, targetShiftX));
    const leg1Y = snapEven(waterY + Math.floor(waterH * 0.24));
    const leg2Y = snapEven(waterY + Math.floor(waterH * 0.76));
    const validLegs = leg1Y >= waterY + 2 && leg2Y >= leg1Y + 8 && leg2Y <= waterY + waterH - 4;
    const clearOfBothEnds = Math.abs(shiftedX - a.x) >= 4 && Math.abs(shiftedX - b.x) >= 4;
    if (validLegs && clearOfBothEnds) {
      const deckY = Math.max(
        leg1Y + 3,
        Math.min(leg2Y - DECK_WIDTH - 1, snapEven(Math.floor((leg1Y + 2 + leg2Y) / 2)) - 2)
      );
      const deckX = flank === 'east' ? shiftedX + 2 : shiftedX - DECK_HEIGHT_ATTACHED;
      const deckFitsY = deckY >= leg1Y + 3 && deckY + DECK_WIDTH <= leg2Y - 1;
      const deckFitsX = deckX >= minSafeX + 1 && deckX + DECK_HEIGHT_ATTACHED <= maxSafeX - 1;
      const minSpanX = Math.min(a.x, b.x, shiftedX);
      const maxSpanX = Math.max(a.x, b.x, shiftedX);
      const wbMinX = Math.max(
        minSafeX,
        Math.min(
          baseWaterBox.x,
          minSpanX - 4,
          deckFitsX && deckFitsY ? deckX - BRIDGE_WATER_CLEAR_PAD : minSpanX - 4
        )
      );
      const wbMaxX = Math.min(
        maxSafeX,
        Math.max(
          baseWaterBox.x + baseWaterBox.w,
          maxSpanX + 5,
          deckFitsX && deckFitsY
            ? deckX + DECK_HEIGHT_ATTACHED + BRIDGE_WATER_CLEAR_PAD
            : maxSpanX + 5
        )
      );
      return {
        morphology: 'zig_zag_stepped',
        mainWaypoints: [
          a,
          { x: a.x, y: leg1Y },
          { x: shiftedX, y: leg1Y },
          { x: shiftedX, y: leg2Y },
          { x: b.x, y: leg2Y },
          b
        ],
        restingDecks:
          deckFitsX && deckFitsY
            ? [
                {
                  x: deckX,
                  y: deckY,
                  w: DECK_HEIGHT_ATTACHED,
                  h: DECK_WIDTH,
                  kind: 'resting_deck',
                  anchorSide: deckAnchor
                }
              ]
            : [],
        waterBox: { x: wbMinX, y: waterY, w: wbMaxX - wbMinX, h: waterH }
      };
    }
  }

  if (canSteppedOrFork && shapeRoll === 1) {
    const spurLen = 4;
    const spurY = snapEven(midY);
    const spurTipX = Math.max(
      minSafeX + 4,
      Math.min(maxSafeX - 6, baseX + flankSign * (2 + spurLen))
    );
    const deckY = Math.max(waterY + 2, Math.min(waterY + waterH - DECK_WIDTH - 2, spurY - 1));
    const deckX = flank === 'east' ? spurTipX + 1 : spurTipX - DECK_HEIGHT_PIER;
    const wbMinX = Math.max(minSafeX, Math.min(baseWaterBox.x, deckX - BRIDGE_WATER_CLEAR_PAD));
    const wbMaxX = Math.min(
      maxSafeX,
      Math.max(baseWaterBox.x + baseWaterBox.w, deckX + DECK_HEIGHT_PIER + BRIDGE_WATER_CLEAR_PAD)
    );
    return {
      morphology: 'lavender_fork_t',
      mainWaypoints: levelMainWaypoints,
      branchBridgeWaypoints: [
        { x: baseX, y: spurY },
        { x: flank === 'east' ? deckX - 1 : deckX + DECK_HEIGHT_PIER - 1, y: spurY }
      ],
      restingDecks: [
        {
          x: deckX,
          y: deckY,
          w: DECK_HEIGHT_PIER,
          h: DECK_WIDTH,
          kind: 'islet_dock',
          anchorSide: deckAnchor
        }
      ],
      waterBox: { x: wbMinX, y: waterY, w: wbMaxX - wbMinX, h: waterH }
    };
  }

  const deckY = Math.max(waterY + 2, Math.min(waterY + waterH - DECK_WIDTH - 2, midY - 1));
  const deckX = flank === 'east' ? baseX + 2 : baseX - DECK_HEIGHT_ATTACHED;
  const wbMinX = Math.max(minSafeX, Math.min(baseWaterBox.x, deckX - BRIDGE_WATER_CLEAR_PAD));
  const wbMaxX = Math.min(
    maxSafeX,
    Math.max(baseWaterBox.x + baseWaterBox.w, deckX + DECK_HEIGHT_ATTACHED + BRIDGE_WATER_CLEAR_PAD)
  );
  return {
    morphology: 'straight_deck',
    mainWaypoints: levelMainWaypoints,
    restingDecks: [
      {
        x: deckX,
        y: deckY,
        w: DECK_HEIGHT_ATTACHED,
        h: DECK_WIDTH,
        kind: 'resting_deck',
        anchorSide: deckAnchor
      }
    ],
    waterBox: { x: wbMinX, y: waterY, w: wbMaxX - wbMinX, h: waterH }
  };
}

function buildCoastalBridgeForRoute(
  route: RouteParcelBlueprint,
  cityById: ReadonlyMap<DisplayText, PlacedSectorCity>,
  input: CoastalBridgeAttemptInput
): { readonly updatedRoute: RouteParcelBlueprint; readonly bayCutout: BayCutoutSpec } | null {
  if (route.fromId === route.toId || route.riverChannel !== undefined) return null;
  if (input.gatedRouteNumbers.has(route.routeNumber)) return null;
  if (route.segments.length === 0) return null;

  const fromCity = cityById.get(route.fromId);
  const toCity = cityById.get(route.toId);
  if (!fromCity || !toCity) return null;
  if (fromCity.personality === 'league_sanctuary' || toCity.personality === 'league_sanctuary') {
    return null;
  }

  const a = route.pathWaypoints[0]!;
  const b = route.pathWaypoints[route.pathWaypoints.length - 1]!;
  const seg =
    route.segments.length === 1 ? route.segments[0]! : computeRouteBoundingSeg(route.segments);
  const isHoriz = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);

  const portSeaLane: RectBox = {
    x: input.portDockOrigin.x - 10,
    y: input.portDockOrigin.y + 4,
    w: 28,
    h: input.mapH - (input.portDockOrigin.y + 4)
  };
  const otherRouteBoxes = input.routes.filter((r) => r.id !== route.id).flatMap((r) => r.segments);

  if (isHoriz) {
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const spanW = maxX - minX;
    if (spanW < FEATURE_TUNING.bridgeMinTotalSpan) return null;

    // If endpoints have a Y offset >= 4, prefer bending directly inside bay water rather than on land
    const bendOffset = a.y === b.y || Math.abs(b.y - a.y) >= 4 ? 0 : 4;
    const bridgeY = b.y;
    const straightStart = minX + bendOffset;
    const straightSpan = maxX - straightStart;
    if (straightSpan < FEATURE_TUNING.bridgeMinStraightSpan) return null;

    const waterW = snapEven(Math.max(10, Math.min(20, straightSpan - 6)));
    const waterX = snapEven(straightStart + Math.floor((straightSpan - waterW) / 2));
    const flanks: readonly CardinalDirection[] =
      bridgeY < input.mapH / 2 ? ['north', 'south'] : ['south', 'north'];

    for (const flank of flanks) {
      const bayRect: RectBox =
        flank === 'north'
          ? { x: waterX, y: 0, w: waterW, h: Math.max(a.y, b.y) + 6 }
          : {
              x: waterX,
              y: Math.min(a.y, b.y) - 4,
              w: waterW,
              h: input.mapH - (Math.min(a.y, b.y) - 4)
            };
      if (
        !isBayCorridorClear(
          bayRect,
          [fromCity.box, toCity.box],
          input.allCityBoxes,
          input.surfBoxes,
          otherRouteBoxes,
          input.portEsplanadeBox,
          portSeaLane
        )
      ) {
        continue;
      }

      const baseWaterBox: RectBox = {
        x: waterX,
        y: Math.max(4, bridgeY - 4),
        w: waterW,
        h: 10
      };
      const fallbackWaypoints =
        a.y === b.y || bendOffset === 0
          ? [a, b]
          : [a, { x: snapEven(minX + 3), y: a.y }, { x: snapEven(minX + 3), y: b.y }, b];
      const plan = planMultiShapeCoastalBridge({
        routeNumber: route.routeNumber,
        orientation: 'horizontal',
        a: fallbackWaypoints[0]!,
        b: fallbackWaypoints[fallbackWaypoints.length - 1]!,
        baseWaterBox,
        flank,
        mapW: input.mapW,
        mapH: input.mapH
      });
      return assembleBuiltCoastalBridgeRoute({
        route,
        orientation: 'horizontal',
        seg,
        bayRect,
        flank,
        fallbackWaypoints,
        plan
      });
    }
    return null;
  }

  // Vertical multi-shape coastal bay bridge
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  const spanH = maxY - minY;
  if (spanH < FEATURE_TUNING.bridgeMinTotalSpan) return null;

  const bendOffset = a.x === b.x || Math.abs(b.x - a.x) >= 4 ? 0 : 4;
  const bridgeX = b.x;
  const straightStart = minY + bendOffset;
  const straightSpan = maxY - straightStart;
  if (straightSpan < FEATURE_TUNING.bridgeMinStraightSpan) return null;

  const waterH = snapEven(Math.max(10, Math.min(20, straightSpan - 6)));
  const waterY = snapEven(straightStart + Math.floor((straightSpan - waterH) / 2));
  const flanks: readonly CardinalDirection[] =
    bridgeX < input.mapW / 2 ? ['west', 'east'] : ['east', 'west'];

  for (const flank of flanks) {
    const bayRect: RectBox =
      flank === 'west'
        ? { x: 0, y: waterY, w: Math.max(a.x, b.x) + 6, h: waterH }
        : {
            x: Math.min(a.x, b.x) - 4,
            y: waterY,
            w: input.mapW - (Math.min(a.x, b.x) - 4),
            h: waterH
          };
    if (
      !isBayCorridorClear(
        bayRect,
        [fromCity.box, toCity.box],
        input.allCityBoxes,
        input.surfBoxes,
        otherRouteBoxes,
        input.portEsplanadeBox,
        portSeaLane
      )
    ) {
      continue;
    }

    const baseWaterBox: RectBox = {
      x: Math.max(4, bridgeX - 4),
      y: waterY,
      w: 10,
      h: waterH
    };
    const fallbackWaypoints =
      a.x === b.x || bendOffset === 0
        ? [a, b]
        : [a, { x: a.x, y: snapEven(minY + 3) }, { x: b.x, y: snapEven(minY + 3) }, b];
    const plan = planMultiShapeCoastalBridge({
      routeNumber: route.routeNumber,
      orientation: 'vertical',
      a: fallbackWaypoints[0]!,
      b: fallbackWaypoints[fallbackWaypoints.length - 1]!,
      baseWaterBox,
      flank,
      mapW: input.mapW,
      mapH: input.mapH
    });
    return assembleBuiltCoastalBridgeRoute({
      route,
      orientation: 'vertical',
      seg,
      bayRect,
      flank,
      fallbackWaypoints,
      plan
    });
  }
  return null;
}

interface SpanningBayBridgeInput {
  readonly emptyBayCoords: readonly SectorCoord[];
  readonly cityByKey: ReadonlyMap<string, PlacedSectorCity>;
  readonly allCityBoxes: readonly RectBox[];
  readonly surfBoxes: readonly RectBox[];
  readonly routes: RouteParcelBlueprint[];
  readonly portEsplanadeBox: RectBox;
  readonly portDockOrigin: { readonly x: number; readonly y: number };
  readonly routeNumber: number;
  readonly mapW: number;
  readonly mapH: number;
  readonly gridCols: number;
  readonly gridRows: number;
}

function trySpanHorizontalBay(
  bay: SectorCoord,
  input: SpanningBayBridgeInput,
  portSeaLane: RectBox,
  existingRouteBoxes: readonly RectBox[]
): { readonly route: RouteParcelBlueprint; readonly bayCutout: BayCutoutSpec } | null {
  const leftCity = input.cityByKey.get(sectorKey(bay.col - 1, bay.row));
  const rightCity = input.cityByKey.get(sectorKey(bay.col + 1, bay.row));
  if (!leftCity || !rightCity) return null;
  if (leftCity.personality === 'league_sanctuary' || rightCity.personality === 'league_sanctuary') {
    return null;
  }
  if (leftCity.gateways.east !== undefined || rightCity.gateways.west !== undefined) return null;

  const minSharedY = Math.max(leftCity.box.y + 6, rightCity.box.y + 6);
  const maxSharedY = Math.min(
    leftCity.box.y + leftCity.box.h - 8,
    rightCity.box.y + rightCity.box.h - 8
  );
  if (maxSharedY < minSharedY) return null;

  const bridgeY = snapEven(Math.floor((minSharedY + maxSharedY) / 2));
  const startX = leftCity.box.x + leftCity.box.w;
  const endX = rightCity.box.x;
  const spanW = endX - startX;
  if (spanW < 24) return null;

  const waterW = snapEven(Math.max(16, Math.min(34, spanW - 10)));
  const waterX = snapEven(startX + Math.floor((spanW - waterW) / 2));
  const flank: CardinalDirection = bay.row === 0 ? 'north' : 'south';
  const bayRect: RectBox =
    flank === 'north'
      ? { x: waterX, y: 0, w: waterW, h: bridgeY + 6 }
      : { x: waterX, y: bridgeY - 4, w: waterW, h: input.mapH - (bridgeY - 4) };
  const corridorSeg: RectBox = { x: startX, y: bridgeY - 6, w: spanW, h: 14 };
  const ignored = [leftCity.box, rightCity.box];
  if (
    !isBayCorridorClear(
      bayRect,
      ignored,
      input.allCityBoxes,
      input.surfBoxes,
      existingRouteBoxes,
      input.portEsplanadeBox,
      portSeaLane
    ) ||
    !isBayCorridorClear(
      corridorSeg,
      ignored,
      input.allCityBoxes,
      input.surfBoxes,
      existingRouteBoxes,
      input.portEsplanadeBox,
      portSeaLane
    )
  ) {
    return null;
  }

  leftCity.gateways.east = bridgeY - leftCity.box.y;
  rightCity.gateways.west = bridgeY - rightCity.box.y;
  const plan = planMultiShapeCoastalBridge({
    routeNumber: input.routeNumber,
    orientation: 'horizontal',
    a: { x: startX - 1, y: bridgeY },
    b: { x: endX, y: bridgeY },
    baseWaterBox: { x: waterX, y: Math.max(4, bridgeY - 4), w: waterW, h: 10 },
    flank,
    mapW: input.mapW,
    mapH: input.mapH
  });
  const expandedSeg: RectBox = {
    x: corridorSeg.x,
    y: Math.min(corridorSeg.y, plan.waterBox.y - 2),
    w: corridorSeg.w,
    h:
      Math.max(corridorSeg.y + corridorSeg.h, plan.waterBox.y + plan.waterBox.h + 2) -
      Math.min(corridorSeg.y, plan.waterBox.y - 2)
  };

  return {
    route: {
      id: `route_${input.routeNumber}` as DisplayText,
      fromId: leftCity.id,
      toId: rightCity.id,
      routeNumber: input.routeNumber,
      personality: 'coastal_breeze',
      segments: [expandedSeg],
      pathWaypoints: plan.mainWaypoints,
      branchWaypoints: plan.branchBridgeWaypoints,
      coastalBridge: {
        orientation: 'horizontal',
        morphology: plan.morphology,
        waterBox: plan.waterBox,
        oceanFlank: flank,
        bridgeStyle: 'silence_wood',
        restingDecks: plan.restingDecks,
        branchBridgeWaypoints: plan.branchBridgeWaypoints
      }
    },
    bayCutout: {
      minX: bayRect.x,
      maxX: bayRect.x + bayRect.w - 1,
      minY: bayRect.y,
      maxY: bayRect.y + bayRect.h - 1
    }
  };
}

function trySpanVerticalBay(
  bay: SectorCoord,
  input: SpanningBayBridgeInput,
  portSeaLane: RectBox,
  existingRouteBoxes: readonly RectBox[]
): { readonly route: RouteParcelBlueprint; readonly bayCutout: BayCutoutSpec } | null {
  const topCity = input.cityByKey.get(sectorKey(bay.col, bay.row - 1));
  const botCity = input.cityByKey.get(sectorKey(bay.col, bay.row + 1));
  if (!topCity || !botCity) return null;
  if (
    topCity.personality === 'league_sanctuary' ||
    botCity.personality === 'league_sanctuary' ||
    topCity.personality === 'harbor_city'
  ) {
    return null;
  }
  if (topCity.gateways.south !== undefined || botCity.gateways.north !== undefined) return null;

  const minSharedX = Math.max(topCity.box.x + 8, botCity.box.x + 8);
  const maxSharedX = Math.min(topCity.box.x + topCity.box.w - 8, botCity.box.x + botCity.box.w - 8);
  if (maxSharedX < minSharedX) return null;

  const bridgeX = snapEven(Math.floor((minSharedX + maxSharedX) / 2));
  const startY = topCity.box.y + topCity.box.h;
  const endY = botCity.box.y;
  const spanH = endY - startY;
  if (spanH < 24) return null;

  const waterH = snapEven(Math.max(16, Math.min(34, spanH - 10)));
  const waterY = snapEven(startY + Math.floor((spanH - waterH) / 2));
  const flank: CardinalDirection = bay.col === 0 ? 'west' : 'east';
  const bayRect: RectBox =
    flank === 'west'
      ? { x: 0, y: waterY, w: bridgeX + 6, h: waterH }
      : { x: bridgeX - 4, y: waterY, w: input.mapW - (bridgeX - 4), h: waterH };
  const corridorSeg: RectBox = { x: bridgeX - 6, y: startY, w: 14, h: spanH };
  const ignored = [topCity.box, botCity.box];
  if (
    !isBayCorridorClear(
      bayRect,
      ignored,
      input.allCityBoxes,
      input.surfBoxes,
      existingRouteBoxes,
      input.portEsplanadeBox,
      portSeaLane
    ) ||
    !isBayCorridorClear(
      corridorSeg,
      ignored,
      input.allCityBoxes,
      input.surfBoxes,
      existingRouteBoxes,
      input.portEsplanadeBox,
      portSeaLane
    )
  ) {
    return null;
  }

  topCity.gateways.south = bridgeX - topCity.box.x;
  botCity.gateways.north = bridgeX - botCity.box.x;
  const plan = planMultiShapeCoastalBridge({
    routeNumber: input.routeNumber,
    orientation: 'vertical',
    a: { x: bridgeX, y: startY - 1 },
    b: { x: bridgeX, y: endY },
    baseWaterBox: { x: Math.max(4, bridgeX - 4), y: waterY, w: 10, h: waterH },
    flank,
    mapW: input.mapW,
    mapH: input.mapH
  });
  const expandedSeg: RectBox = {
    x: Math.min(corridorSeg.x, plan.waterBox.x - 2),
    y: corridorSeg.y,
    w:
      Math.max(corridorSeg.x + corridorSeg.w, plan.waterBox.x + plan.waterBox.w + 2) -
      Math.min(corridorSeg.x, plan.waterBox.x - 2),
    h: corridorSeg.h
  };

  return {
    route: {
      id: `route_${input.routeNumber}` as DisplayText,
      fromId: topCity.id,
      toId: botCity.id,
      routeNumber: input.routeNumber,
      personality: 'coastal_breeze',
      segments: [expandedSeg],
      pathWaypoints: plan.mainWaypoints,
      branchWaypoints: plan.branchBridgeWaypoints,
      coastalBridge: {
        orientation: 'vertical',
        morphology: plan.morphology,
        waterBox: plan.waterBox,
        oceanFlank: flank,
        bridgeStyle: 'silence_wood',
        restingDecks: plan.restingDecks,
        branchBridgeWaypoints: plan.branchBridgeWaypoints
      }
    },
    bayCutout: {
      minX: bayRect.x,
      maxX: bayRect.x + bayRect.w - 1,
      minY: bayRect.y,
      maxY: bayRect.y + bayRect.h - 1
    }
  };
}

function tryBuildSpanningBayBridge(input: SpanningBayBridgeInput): {
  readonly route: RouteParcelBlueprint;
  readonly bayCutout: BayCutoutSpec;
} | null {
  const portSeaLane: RectBox = {
    x: input.portDockOrigin.x - 10,
    y: input.portDockOrigin.y + 4,
    w: 28,
    h: input.mapH - (input.portDockOrigin.y + 4)
  };
  const existingRouteBoxes = input.routes.flatMap((r) => r.segments);
  const maxRow = input.gridRows - 1;
  const maxCol = input.gridCols - 1;

  for (const bay of input.emptyBayCoords) {
    if (bay.row === 0 || bay.row === maxRow) {
      const horiz = trySpanHorizontalBay(bay, input, portSeaLane, existingRouteBoxes);
      if (horiz) return horiz;
    }
    if (bay.col === 0 || bay.col === maxCol) {
      const vert = trySpanVerticalBay(bay, input, portSeaLane, existingRouteBoxes);
      if (vert) return vert;
    }
  }
  return null;
}

export interface AttachCoastalBayBridgeOptions extends CoastalBridgeAttemptInput {
  readonly emptyBayCoords?: readonly SectorCoord[];
  readonly nextRouteNumber?: number;
  readonly gridCols?: number;
  readonly gridRows?: number;
  readonly maxBridges?: number;
}

/**
 * Upgrades eligible coastal routes (or spans empty coastal bay sectors) into iconic
 * Silence-Bridge crossings over open ocean bays/straits.
 */
export function tryAttachCoastalBayBridge(input: AttachCoastalBayBridgeOptions): {
  readonly bayCutouts: readonly BayCutoutSpec[];
  readonly attachedCount: number;
  readonly nextRouteNumber: number;
} {
  let nextRouteNumber = input.nextRouteNumber ?? input.routes.length + 1;
  const gridCols = input.gridCols ?? 4;
  const gridRows = input.gridRows ?? 4;
  const maxBridges = Math.max(1, input.maxBridges ?? 1);
  const addedCutouts: BayCutoutSpec[] = [];

  // Priority 1: Long Silence-Bridge spanning empty coastal bays between peninsular cities!
  if (input.emptyBayCoords && input.emptyBayCoords.length > 0) {
    let remainingBays = [...input.emptyBayCoords];
    while (addedCutouts.length < maxBridges && remainingBays.length > 0) {
      const spanning = tryBuildSpanningBayBridge({
        emptyBayCoords: remainingBays,
        cityByKey: input.cityByKey,
        allCityBoxes: input.allCityBoxes,
        surfBoxes: input.surfBoxes,
        routes: input.routes,
        portEsplanadeBox: input.portEsplanadeBox,
        portDockOrigin: input.portDockOrigin,
        routeNumber: nextRouteNumber,
        mapW: input.mapW,
        mapH: input.mapH,
        gridCols,
        gridRows
      });
      if (!spanning) break;
      input.routes.push(spanning.route);
      addedCutouts.push(spanning.bayCutout);
      nextRouteNumber++;
      const usedBox: RectBox = {
        x: spanning.bayCutout.minX,
        y: spanning.bayCutout.minY,
        w: spanning.bayCutout.maxX - spanning.bayCutout.minX + 1,
        h: spanning.bayCutout.maxY - spanning.bayCutout.minY + 1
      };
      remainingBays = remainingBays.filter((b) => {
        const approxX = Math.floor(((b.col + 0.5) / gridCols) * input.mapW);
        const approxY = Math.floor(((b.row + 0.5) / gridRows) * input.mapH);
        return !rectsOverlapWithPad(
          {
            x: approxX - 4,
            y: approxY - 4,
            w: FEATURE_TUNING.bayApproxPad,
            h: FEATURE_TUNING.bayApproxPad
          },
          usedBox,
          FEATURE_TUNING.bayApproxPad
        );
      });
    }
  }

  if (addedCutouts.length >= maxBridges) {
    return { bayCutouts: addedCutouts, attachedCount: addedCutouts.length, nextRouteNumber };
  }

  // Priority 2: Upgrade the longest eligible outer coastal route(s) with an open bay strait!
  const cityById = new Map<DisplayText, PlacedSectorCity>();
  for (const c of input.cityByKey.values()) {
    cityById.set(c.id, c);
  }

  const straightBonusVal = 20 as const;
  const rankedIndices = input.routes
    .map((r, idx) => {
      const a = r.pathWaypoints[0];
      const b = r.pathWaypoints[r.pathWaypoints.length - 1];
      const span = a && b ? Math.abs(b.x - a.x) + Math.abs(b.y - a.y) : 0;
      const straightBonus = a && b && (a.x === b.x || a.y === b.y) ? straightBonusVal : 0;
      return { idx, score: span + straightBonus };
    })
    .sort((a, b) => b.score - a.score);

  for (const item of rankedIndices) {
    if (addedCutouts.length >= maxBridges) break;
    const route = input.routes[item.idx]!;
    if (route.coastalBridge) continue;
    const built = buildCoastalBridgeForRoute(route, cityById, input);
    if (!built) continue;
    const candBox: RectBox = {
      x: built.bayCutout.minX,
      y: built.bayCutout.minY,
      w: built.bayCutout.maxX - built.bayCutout.minX + 1,
      h: built.bayCutout.maxY - built.bayCutout.minY + 1
    };
    const overlapsExistingCutout = addedCutouts.some((existing) =>
      rectsOverlapWithPad(
        candBox,
        {
          x: existing.minX,
          y: existing.minY,
          w: existing.maxX - existing.minX + 1,
          h: existing.maxY - existing.minY + 1
        },
        FEATURE_TUNING.bayCutoutOverlapPad
      )
    );
    if (overlapsExistingCutout) continue;
    input.routes[item.idx] = built.updatedRoute;
    addedCutouts.push(built.bayCutout);
  }

  return { bayCutouts: addedCutouts, attachedCount: addedCutouts.length, nextRouteNumber };
}

export interface TunnelAttemptInput {
  readonly sector: SectorCoord;
  readonly bands: IrregularBandLayout;
  readonly adjCities: readonly { readonly coord: SectorCoord; readonly city: PlacedSectorCity }[];
  readonly allCityBoxes: readonly RectBox[];
  readonly existingRouteBoxes: readonly RectBox[];
  readonly existingMassifBoxes: readonly RectBox[];
  readonly bayCutouts: readonly BayCutoutSpec[];
  readonly portEsplanadeBox: RectBox;
  readonly tunnelIndex: number;
  readonly startRouteNumber: number;
}

export interface BuiltMountainTunnel {
  readonly massif: MountainMassifSpec;
  readonly routes: readonly RouteParcelBlueprint[];
  readonly nextRouteNumber: number;
}

function isBoxFreeOfObstacles(
  box: RectBox,
  obstacles: readonly RectBox[],
  bayCutouts: readonly BayCutoutSpec[],
  pad: number
): boolean {
  for (const ob of obstacles) {
    if (rectsOverlapWithPad(box, ob, pad)) return false;
  }
  for (const bay of bayCutouts) {
    const bayBox: RectBox = {
      x: bay.minX,
      y: bay.minY,
      w: bay.maxX - bay.minX + 1,
      h: bay.maxY - bay.minY + 1
    };
    if (rectsOverlapWithPad(box, bayBox, pad)) return false;
  }
  return true;
}

function buildValleyFoothillRoute(opts: {
  readonly city: PlacedSectorCity;
  readonly cityCoord: SectorCoord;
  readonly sector: SectorCoord;
  readonly caveX: number;
  readonly caveY: number;
  readonly massifBox: RectBox;
  readonly routeNumber: number;
  readonly side: 'west' | 'east';
}): RouteParcelBlueprint | null {
  const { city, cityCoord, sector, caveX, caveY, massifBox, routeNumber, side } = opts;
  const trailY = caveY + 2;
  const southBandY = caveY + 1;

  if (cityCoord.col === sector.col - 1 && side === 'west') {
    const gateRel =
      city.gateways.east ?? city.gateways.west ?? (city.personality === 'harbor_city' ? 6 : 8);
    const gateY = city.box.y + gateRel;
    const startX = city.box.x + city.box.w;
    const flankGap = massifBox.x - startX;
    if (flankGap < FEATURE_TUNING.tunnelMinFlankGap) return null;

    const bendX = snapEven(startX + Math.max(2, Math.floor(flankGap / 2) - 1));
    const vertMinY = snapEven(Math.min(gateY, trailY) - 2);
    const vertMaxY = snapEven(Math.max(gateY, trailY) + 4);
    const segs: RectBox[] =
      gateY >= southBandY
        ? [
            {
              x: startX,
              y: southBandY,
              w: snapEven(caveX + 4 - startX),
              h: Math.max(8, vertMaxY - southBandY)
            }
          ]
        : [
            { x: startX, y: vertMinY, w: flankGap, h: Math.max(8, vertMaxY - vertMinY) },
            { x: startX, y: southBandY, w: snapEven(caveX + 4 - startX), h: 8 }
          ];
    return {
      id: `route_${routeNumber}` as DisplayText,
      fromId: city.id,
      toId: city.id,
      routeNumber,
      personality: 'mountain_pass',
      segments: segs,
      pathWaypoints:
        gateY === trailY
          ? [
              { x: startX - 1, y: gateY },
              { x: caveX, y: caveY + 2 }
            ]
          : [
              { x: startX - 1, y: gateY },
              { x: bendX, y: gateY },
              { x: bendX, y: trailY },
              { x: caveX, y: caveY + 2 }
            ]
    };
  }

  if (cityCoord.col === sector.col + 1 && side === 'east') {
    const gateRel =
      city.gateways.west ?? city.gateways.east ?? (city.personality === 'harbor_city' ? 6 : 8);
    const gateY = city.box.y + gateRel;
    const massifRight = massifBox.x + massifBox.w;
    const endX = city.box.x;
    const flankGap = endX - massifRight;
    if (flankGap < FEATURE_TUNING.tunnelMinFlankGap) return null;

    const bendX = snapEven(massifRight + Math.max(2, Math.floor(flankGap / 2) - 1));
    const vertMinY = snapEven(Math.min(gateY, trailY) - 2);
    const vertMaxY = snapEven(Math.max(gateY, trailY) + 4);
    const lowerX = snapEven(caveX - 2);
    const segs: RectBox[] =
      gateY >= southBandY
        ? [
            {
              x: lowerX,
              y: southBandY,
              w: snapEven(endX - lowerX),
              h: Math.max(8, vertMaxY - southBandY)
            }
          ]
        : [
            { x: massifRight, y: vertMinY, w: flankGap, h: Math.max(8, vertMaxY - vertMinY) },
            { x: lowerX, y: southBandY, w: snapEven(endX - lowerX), h: 8 }
          ];
    return {
      id: `route_${routeNumber}` as DisplayText,
      fromId: city.id,
      toId: city.id,
      routeNumber,
      personality: 'mountain_pass',
      segments: segs,
      pathWaypoints:
        gateY === trailY
          ? [
              { x: caveX, y: caveY + 2 },
              { x: endX, y: gateY }
            ]
          : [
              { x: caveX, y: caveY + 2 },
              { x: bendX, y: trailY },
              { x: bendX, y: gateY },
              { x: endX, y: gateY }
            ]
    };
  }

  if (cityCoord.row === sector.row + 1) {
    const desiredRel = snapEven(Math.max(8, Math.min(14, caveX - city.box.x)));
    const gateRel = city.gateways.north ?? city.gateways.south ?? desiredRel;
    const gateX = city.box.x + gateRel;
    const startY = southBandY;
    const endY = city.box.y;
    if (endY - startY < FEATURE_TUNING.tunnelMinSouthSpan) return null;

    const spurEndY = southBandY + 6;
    if (gateX === caveX || Math.abs(gateX - caveX) <= 2) {
      const fBoxX = snapEven(Math.min(caveX, gateX) - 2);
      const fBoxW = snapEven(Math.max(6, Math.max(caveX, gateX) + 4 - fBoxX));
      const midY = snapEven(Math.max(spurEndY, startY + Math.floor((endY - startY) / 2)));
      return {
        id: `route_${routeNumber}` as DisplayText,
        fromId: city.id,
        toId: city.id,
        routeNumber,
        personality: 'mountain_pass',
        segments: [{ x: fBoxX, y: startY, w: fBoxW, h: endY - startY }],
        pathWaypoints:
          caveX === gateX
            ? [
                { x: caveX, y: caveY + 2 },
                { x: gateX, y: endY }
              ]
            : [
                { x: caveX, y: caveY + 2 },
                { x: caveX, y: midY },
                { x: gateX, y: midY },
                { x: gateX, y: endY }
              ]
      };
    }

    // Drop vertically beside the central spur, then bend horizontally below the spur to reach the city gate!
    if (endY < spurEndY + 4) return null;
    const bendY = snapEven(spurEndY + Math.floor((endY - spurEndY) / 2));
    const upperSeg: RectBox = { x: snapEven(caveX - 2), y: startY, w: 6, h: bendY - startY + 2 };
    const lowerMinX = snapEven(Math.min(caveX, gateX) - 2);
    const lowerMaxX = snapEven(Math.max(caveX, gateX) + 4);
    const lowerSeg: RectBox = {
      x: lowerMinX,
      y: bendY - 2,
      w: lowerMaxX - lowerMinX,
      h: endY - (bendY - 2)
    };
    return {
      id: `route_${routeNumber}` as DisplayText,
      fromId: city.id,
      toId: city.id,
      routeNumber,
      personality: 'mountain_pass',
      segments: [upperSeg, lowerSeg],
      pathWaypoints: [
        { x: caveX, y: caveY + 2 },
        { x: caveX, y: bendY },
        { x: gateX, y: bendY },
        { x: gateX, y: endY }
      ]
    };
  }

  if (cityCoord.row === sector.row - 1) {
    const gateRel = city.gateways.south ?? 10;
    const gateX = city.box.x + gateRel;
    const startY = city.box.y + city.box.h;
    const flankX =
      side === 'west' ? snapEven(massifBox.x - 4) : snapEven(massifBox.x + massifBox.w + 2);
    const topBandH = Math.max(4, massifBox.y - startY);
    if (topBandH < 4 || trailY - startY < 10) return null;

    const topMinX = snapEven(Math.min(gateX, flankX) - 2);
    const topMaxX = snapEven(Math.max(gateX, flankX) + 4);
    const topSeg: RectBox = { x: topMinX, y: startY, w: topMaxX - topMinX, h: topBandH };
    const sideSegX = side === 'west' ? snapEven(flankX - 2) : massifBox.x + massifBox.w;
    const sideSegW = side === 'west' ? massifBox.x - sideSegX : snapEven(flankX + 4 - sideSegX);
    if (sideSegW < 4) return null;
    const sideSeg: RectBox = {
      x: sideSegX,
      y: startY,
      w: sideSegW,
      h: snapEven(trailY + 4 - startY)
    };
    const lowerSegX = side === 'west' ? sideSegX : snapEven(caveX - 2);
    const lowerSegW =
      side === 'west' ? snapEven(caveX + 4 - lowerSegX) : snapEven(sideSegX + sideSegW - lowerSegX);
    if (lowerSegW < FEATURE_TUNING.tunnelMinLowerSegW) return null;

    return {
      id: `route_${routeNumber}` as DisplayText,
      fromId: city.id,
      toId: city.id,
      routeNumber,
      personality: 'mountain_pass',
      segments: [
        topSeg,
        sideSeg,
        { x: lowerSegX, y: southBandY, w: lowerSegW, h: FEATURE_TUNING.tunnelLowerSegH }
      ],
      pathWaypoints: [
        { x: gateX, y: startY - 1 },
        { x: gateX, y: snapEven(startY + 2) },
        { x: flankX, y: snapEven(startY + 2) },
        { x: flankX, y: trailY },
        { x: caveX, y: caveY + 2 }
      ]
    };
  }

  return null;
}

const TUNNEL_NAMES = ['Túnel de la Sierra', 'Paso de Roca', 'Gruta de los Valles'] as const;

function commitValleyGateway(
  city: PlacedSectorCity,
  cityCoord: SectorCoord,
  sector: SectorCoord,
  caveX: number
): void {
  if (cityCoord.col === sector.col - 1 && city.gateways.east === undefined) {
    city.gateways.east =
      city.gateways.west ??
      (city.personality === 'harbor_city'
        ? FEATURE_TUNING.harborSideGateRel
        : FEATURE_TUNING.defaultSideGateRel);
  } else if (cityCoord.col === sector.col + 1 && city.gateways.west === undefined) {
    city.gateways.west =
      city.gateways.east ??
      (city.personality === 'harbor_city'
        ? FEATURE_TUNING.harborSideGateRel
        : FEATURE_TUNING.defaultSideGateRel);
  } else if (cityCoord.row === sector.row + 1 && city.gateways.north === undefined) {
    city.gateways.north =
      city.gateways.south ??
      snapEven(
        Math.max(
          FEATURE_TUNING.northGateMinRel,
          Math.min(FEATURE_TUNING.northGateMaxRel, caveX - city.box.x)
        )
      );
  } else if (cityCoord.row === sector.row - 1 && city.gateways.south === undefined) {
    city.gateways.south = city.gateways.north ?? 10;
  }
}

/**
 * Attempts to place a dual-mouth mountain tunnel piercing a wide massif with a central
 * rock divider spur between two distinct valley cities adjacent to the unused sector.
 */
export function tryBuildDualMouthMountainTunnel(
  input: TunnelAttemptInput
): BuiltMountainTunnel | null {
  const { sector, bands, adjCities } = input;
  if (adjCities.length < 2) return null;

  const westNb = adjCities.find((a) => a.coord.col === sector.col - 1);
  const eastNb = adjCities.find((a) => a.coord.col === sector.col + 1);
  const southNb = adjCities.find((a) => a.coord.row === sector.row + 1);
  const northNb = adjCities.find((a) => a.coord.row === sector.row - 1);

  // Build candidate valley pairs (prefer West<->East, then West/East<->South, West/East<->North, North<->South)
  const pairs: {
    readonly west: { readonly coord: SectorCoord; readonly city: PlacedSectorCity };
    readonly east: { readonly coord: SectorCoord; readonly city: PlacedSectorCity };
  }[] = [];
  if (westNb && eastNb) pairs.push({ west: westNb, east: eastNb });
  if (westNb && southNb) pairs.push({ west: westNb, east: southNb });
  if (southNb && eastNb) pairs.push({ west: southNb, east: eastNb });
  if (westNb && northNb) pairs.push({ west: westNb, east: northNb });
  if (northNb && eastNb) pairs.push({ west: northNb, east: eastNb });
  if (northNb && southNb) pairs.push({ west: northNb, east: southNb });

  const bandX = bands.colOrigins[sector.col]!;
  const bandW = bands.colSizes[sector.col]!;
  const bandY = bands.rowOrigins[sector.row]!;
  const bandH = bands.rowSizes[sector.row]!;

  const mw = 24;
  const mh = 12;
  const mx = snapEven(bandX + Math.floor((bandW - mw) / 2));
  const my = snapEven(bandY + Math.max(6, Math.floor((bandH - mh) / 2) - 4));
  const massifBox: RectBox = { x: mx, y: my, w: mw, h: mh };

  // Central rock divider spur (>=6 tiles wide, 6 tiles south) physically separating both valley trails
  const dividerMinX = mx + 9;
  const dividerMaxX = mx + 14;
  const spurBox: RectBox = {
    x: dividerMinX,
    y: my + mh,
    w: dividerMaxX - dividerMinX + 1,
    h: 6
  };
  const massifObstacles: readonly RectBox[] = [
    ...input.allCityBoxes,
    ...input.existingRouteBoxes,
    ...input.existingMassifBoxes,
    input.portEsplanadeBox
  ];

  if (
    !isBoxFreeOfObstacles(massifBox, massifObstacles, input.bayCutouts, 4) ||
    !isBoxFreeOfObstacles(spurBox, massifObstacles, input.bayCutouts, 3)
  ) {
    return null;
  }

  const caveY = my + mh - 1;
  const entryX = snapEven(mx + 4);
  const exitX = snapEven(mx + mw - 6);

  const checkSegs = (
    segs: readonly RectBox[],
    blockedCities: readonly RectBox[],
    otherSegs: readonly RectBox[]
  ): boolean => {
    for (const seg of segs) {
      if (seg.w < 4 || seg.h < 4) return false;
      if (rectsOverlapWithPad(seg, massifBox, 0)) return false;
      if (rectsOverlapWithPad(seg, spurBox, 0)) return false;
      if (rectsOverlapWithPad(seg, input.portEsplanadeBox, 2)) return false;
      for (const c of blockedCities) {
        if (rectsOverlapWithPad(seg, c, 2)) return false;
      }
      for (const o of otherSegs) {
        if (rectsOverlapWithPad(seg, o, 1)) return false;
      }
      for (const bay of input.bayCutouts) {
        const bayBox: RectBox = {
          x: bay.minX,
          y: bay.minY,
          w: bay.maxX - bay.minX + 1,
          h: bay.maxY - bay.minY + 1
        };
        if (rectsOverlapWithPad(seg, bayBox, 2)) return false;
      }
    }
    return true;
  };

  for (const { west: westSide, east: eastSide } of pairs) {
    if (westSide.city.id === eastSide.city.id) continue;

    const routeA = buildValleyFoothillRoute({
      city: westSide.city,
      cityCoord: westSide.coord,
      sector,
      caveX: entryX,
      caveY,
      massifBox,
      routeNumber: input.startRouteNumber,
      side: 'west'
    });
    if (!routeA) continue;

    const routeB = buildValleyFoothillRoute({
      city: eastSide.city,
      cityCoord: eastSide.coord,
      sector,
      caveX: exitX,
      caveY,
      massifBox,
      routeNumber: input.startRouteNumber + 1,
      side: 'east'
    });
    if (!routeB) continue;

    const nonOwnerBoxesA = input.allCityBoxes.filter((b) => b !== westSide.city.box);
    const nonOwnerBoxesB = input.allCityBoxes.filter((b) => b !== eastSide.city.box);
    if (
      !checkSegs(routeA.segments, nonOwnerBoxesA, [
        ...input.existingRouteBoxes,
        ...routeB.segments
      ]) ||
      !checkSegs(routeB.segments, nonOwnerBoxesB, [...input.existingRouteBoxes, ...routeA.segments])
    ) {
      continue;
    }

    commitValleyGateway(westSide.city, westSide.coord, sector, entryX);
    commitValleyGateway(eastSide.city, eastSide.coord, sector, exitX);

    const tunnelName = TUNNEL_NAMES[input.tunnelIndex % TUNNEL_NAMES.length]!;
    const pairId = `tunnel_pass_${input.tunnelIndex + 1}` as DisplayText;
    const stairX = snapEven(Math.floor((dividerMinX + dividerMaxX) / 2));

    return {
      massif: {
        box: massifBox,
        stairX,
        isLeaguePlateau: false,
        tunnel: {
          pairId,
          entry: {
            x: entryX,
            y: caveY,
            cityId: westSide.city.id,
            label: `${tunnelName} (Acceso Oeste)` as DisplayText
          },
          exit: {
            x: exitX,
            y: caveY,
            cityId: eastSide.city.id,
            label: `${tunnelName} (Salida Este)` as DisplayText
          },
          dividerMinX,
          dividerMaxX
        }
      },
      routes: [routeA, routeB],
      nextRouteNumber: input.startRouteNumber + 2
    };
  }

  return null;
}

const SURF_REANCHOR_TUNING = {
  minAcceptableStraitGap: 20,
  maxAcceptableStraitGap: 48,
  borderMargin: 10,
  minObstacleClearance: 18,
  directCorridorObstaclePad: 2,
  minStraitHullWidth: 14,
  portLanePad: 6,
  portLaneWidth: 14,
  portLaneClearH: 22,
  straitGapOffsets: [22, 28, 34, 40, 46] as const
} as const;

function boxEdgeGap(a: RectBox, b: RectBox): number {
  const dx = Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w));
  const dy = Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h));
  return Math.max(dx, dy);
}

function buildConnectingStraitHull(cityBox: RectBox, islandBox: RectBox): RectBox {
  const minHullW = SURF_REANCHOR_TUNING.minStraitHullWidth;
  const minX = Math.min(cityBox.x, islandBox.x);
  const minY = Math.min(cityBox.y, islandBox.y);
  const maxX = Math.max(cityBox.x + cityBox.w, islandBox.x + islandBox.w);
  const maxY = Math.max(cityBox.y + cityBox.h, islandBox.y + islandBox.h);
  const horizGap = Math.max(
    0,
    islandBox.x - (cityBox.x + cityBox.w),
    cityBox.x - (islandBox.x + islandBox.w)
  );
  const vertGap = Math.max(
    0,
    islandBox.y - (cityBox.y + cityBox.h),
    cityBox.y - (islandBox.y + islandBox.h)
  );
  if (vertGap >= horizGap) {
    const y0 = Math.min(cityBox.y + cityBox.h, islandBox.y + islandBox.h);
    const y1 = Math.max(cityBox.y, islandBox.y);
    const x0 = Math.max(minX, Math.min(cityBox.x + cityBox.w - minHullW, islandBox.x));
    const x1 = Math.min(maxX, Math.max(cityBox.x + minHullW, islandBox.x + islandBox.w));
    return { x: x0, y: y0, w: Math.max(minHullW, x1 - x0), h: Math.max(1, y1 - y0) };
  }
  const x0 = Math.min(cityBox.x + cityBox.w, islandBox.x + islandBox.w);
  const x1 = Math.max(cityBox.x, islandBox.x);
  const y0 = Math.max(minY, Math.min(cityBox.y + cityBox.h - minHullW, islandBox.y));
  const y1 = Math.min(maxY, Math.max(cityBox.y + minHullW, islandBox.y + islandBox.h));
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(minHullW, y1 - y0) };
}

function hasClearDirectStraitToCity(
  islandBox: RectBox,
  cityBox: RectBox,
  obstacles: readonly RectBox[],
  portSeaLane: RectBox
): boolean {
  const hull = buildConnectingStraitHull(cityBox, islandBox);
  if (rectsOverlapWithPad(hull, portSeaLane, SURF_REANCHOR_TUNING.directCorridorObstaclePad)) {
    return false;
  }
  return obstacles.every((ob) => {
    if (ob.x === cityBox.x && ob.y === cityBox.y && ob.w === cityBox.w && ob.h === cityBox.h) {
      return true;
    }
    if (
      ob.x === islandBox.x &&
      ob.y === islandBox.y &&
      ob.w === islandBox.w &&
      ob.h === islandBox.h
    ) {
      return true;
    }
    return !rectsOverlapWithPad(hull, ob, SURF_REANCHOR_TUNING.directCorridorObstaclePad);
  });
}

function isCityAlignedWithSurfCoast(
  islandBox: RectBox,
  cityBox: RectBox,
  coast: CardinalDirection
): boolean {
  const overlapX =
    Math.min(islandBox.x + islandBox.w, cityBox.x + cityBox.w) - Math.max(islandBox.x, cityBox.x);
  const overlapY =
    Math.min(islandBox.y + islandBox.h, cityBox.y + cityBox.h) - Math.max(islandBox.y, cityBox.y);
  const minOverlap = 12 as const;
  if (coast === 'north') return islandBox.y + islandBox.h <= cityBox.y && overlapX >= minOverlap;
  if (coast === 'south') return cityBox.y + cityBox.h <= islandBox.y && overlapX >= minOverlap;
  if (coast === 'west') return islandBox.x + islandBox.w <= cityBox.x && overlapY >= minOverlap;
  return cityBox.x + cityBox.w <= islandBox.x && overlapY >= minOverlap;
}

function buildBayCutoutForSurfBox(
  box: RectBox,
  coast: CardinalDirection,
  mapW: number,
  mapH: number,
  anchorCityBox?: RectBox
): BayCutoutSpec {
  const anchorPad = 3 as const;
  if (coast === 'north') {
    const maxY = anchorCityBox
      ? Math.max(box.y + box.h + FEATURE_TUNING.surfBayDepthPad, anchorCityBox.y - anchorPad)
      : box.y + box.h + FEATURE_TUNING.surfBayDepthPad;
    return {
      minX: Math.max(0, box.x - FEATURE_TUNING.surfBayLateralPad),
      maxX: Math.min(mapW - 1, box.x + box.w + FEATURE_TUNING.surfBayLateralPad),
      minY: 0,
      maxY: Math.min(mapH - 1, maxY)
    };
  }
  if (coast === 'south') {
    const minY = anchorCityBox
      ? Math.min(
          box.y - FEATURE_TUNING.surfBayDepthPad,
          anchorCityBox.y + anchorCityBox.h + anchorPad
        )
      : box.y - FEATURE_TUNING.surfBayDepthPad;
    return {
      minX: Math.max(0, box.x - FEATURE_TUNING.surfBayLateralPad),
      maxX: Math.min(mapW - 1, box.x + box.w + FEATURE_TUNING.surfBayLateralPad),
      minY: Math.max(0, minY),
      maxY: mapH - 1
    };
  }
  if (coast === 'west') {
    const maxX = anchorCityBox
      ? Math.max(box.x + box.w + FEATURE_TUNING.surfBayDepthPad, anchorCityBox.x - anchorPad)
      : box.x + box.w + FEATURE_TUNING.surfBayDepthPad;
    return {
      minX: 0,
      maxX: Math.min(mapW - 1, maxX),
      minY: Math.max(0, box.y - FEATURE_TUNING.surfBayLateralPad),
      maxY: Math.min(mapH - 1, box.y + box.h + FEATURE_TUNING.surfBayLateralPad)
    };
  }
  const minX = anchorCityBox
    ? Math.min(
        box.x - FEATURE_TUNING.surfBayDepthPad,
        anchorCityBox.x + anchorCityBox.w + anchorPad
      )
    : box.x - FEATURE_TUNING.surfBayDepthPad;
  return {
    minX: Math.max(0, minX),
    maxX: mapW - 1,
    minY: Math.max(0, box.y - FEATURE_TUNING.surfBayLateralPad),
    maxY: Math.min(mapH - 1, box.y + box.h + FEATURE_TUNING.surfBayLateralPad)
  };
}

function buildGatewaysForSurfCoast(coast: CardinalDirection): {
  north?: number;
  south?: number;
  east?: number;
  west?: number;
} {
  if (coast === 'north') return { south: 10 };
  if (coast === 'south') return { north: 10 };
  if (coast === 'west') return { east: FEATURE_TUNING.surfEastWestGateRel };
  return { west: FEATURE_TUNING.surfEastWestGateRel };
}

function computeSurfCandidateBox(
  anchor: RectBox,
  coast: CardinalDirection,
  gap: number,
  sw: number,
  sh: number
): RectBox {
  const cx = snapEven(anchor.x + Math.floor((anchor.w - sw) / 2));
  const cy = snapEven(anchor.y + Math.floor((anchor.h - sh) / 2));
  if (coast === 'north') return { x: cx, y: snapEven(anchor.y - gap - sh), w: sw, h: sh };
  if (coast === 'south') return { x: cx, y: snapEven(anchor.y + anchor.h + gap), w: sw, h: sh };
  if (coast === 'west') return { x: snapEven(anchor.x - gap - sw), y: cy, w: sw, h: sh };
  return { x: snapEven(anchor.x + anchor.w + gap), y: cy, w: sw, h: sh };
}

function isSurfReanchorCandidateClear(
  cand: RectBox,
  obstacles: readonly RectBox[],
  portSeaLane: RectBox,
  mapW: number,
  mapH: number
): boolean {
  const m = SURF_REANCHOR_TUNING.borderMargin;
  if (cand.x < m || cand.y < m || cand.x + cand.w > mapW - m || cand.y + cand.h > mapH - m) {
    return false;
  }
  if (rectsOverlapWithPad(cand, portSeaLane, SURF_REANCHOR_TUNING.portLanePad)) return false;
  return obstacles.every(
    (ob) => !rectsOverlapWithPad(cand, ob, SURF_REANCHOR_TUNING.minObstacleClearance)
  );
}

export interface ReanchorSurfIslandsOptions {
  readonly surfPlans: readonly SurfIslandPlacementPlan[];
  readonly mainlandCities: readonly CityParcelBlueprint[];
  readonly routes: readonly RouteParcelBlueprint[];
  readonly massifs: readonly MountainMassifSpec[];
  readonly forestLakes: readonly RectBox[];
  readonly portEsplanadeBox: RectBox;
  readonly portDockOrigin: { readonly x: number; readonly y: number };
  readonly mapW: number;
  readonly mapH: number;
}

const SURF_DIST_TIEBREAK_WEIGHT = 0.01 as const;

function findBestReanchoredPlanOnCoast(opts: {
  readonly plan: SurfIslandPlacementPlan;
  readonly islandIndex: number;
  readonly tryCoast: CardinalDirection;
  readonly cities: readonly CityParcelBlueprint[];
  readonly obstacles: readonly RectBox[];
  readonly portSeaLane: RectBox;
  readonly mapW: number;
  readonly mapH: number;
}): SurfIslandPlacementPlan | null {
  const { plan, islandIndex, tryCoast, cities, obstacles, portSeaLane, mapW, mapH } = opts;
  let bestPlan: SurfIslandPlacementPlan | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  const baseGaps = SURF_REANCHOR_TUNING.straitGapOffsets;
  const startIdx = Math.abs(plan.box.x * 31 + plan.box.y * 17 + islandIndex * 13) % baseGaps.length;
  const rotatedGaps = [...baseGaps.slice(startIdx), ...baseGaps.slice(0, startIdx)];

  for (const gap of rotatedGaps) {
    for (const city of cities) {
      const cand = computeSurfCandidateBox(city.box, tryCoast, gap, plan.box.w, plan.box.h);
      if (!isSurfReanchorCandidateClear(cand, obstacles, portSeaLane, mapW, mapH)) continue;
      if (!hasClearDirectStraitToCity(cand, city.box, obstacles, portSeaLane)) continue;
      const distToPlan = Math.hypot(cand.x - plan.box.x, cand.y - plan.box.y);
      const score = gap + distToPlan * SURF_DIST_TIEBREAK_WEIGHT;
      if (score < bestScore) {
        bestScore = score;
        bestPlan = {
          coord: plan.coord,
          coast: tryCoast,
          box: cand,
          gateways: buildGatewaysForSurfCoast(tryCoast),
          bayCutout: buildBayCutoutForSurfBox(cand, tryCoast, mapW, mapH, city.box)
        };
      }
    }
    if (bestPlan) return bestPlan;
  }

  return null;
}

/**
 * Pulls any Surf island stranded far from the mainland (> 42 tiles), jammed too tight (< 14 tiles),
 * or lacking a clear obstacle-free strait to a nearby coastal mainland city inward so every
 * Badge 5+ island sits across a natural Game Freak coastal strait (18–38 tiles) off
 * a real coastal mainland city while preserving multi-coast N/S/E/W variety.
 */
export function reanchorSurfIslandsNearMainland(
  opts: ReanchorSurfIslandsOptions
): readonly SurfIslandPlacementPlan[] {
  const {
    surfPlans,
    mainlandCities,
    routes,
    massifs,
    forestLakes,
    portEsplanadeBox,
    portDockOrigin,
    mapW,
    mapH
  } = opts;
  const nonLeagueCities = mainlandCities.filter((c) => c.poiType !== 'pokemon_league');
  if (nonLeagueCities.length === 0) return surfPlans;

  const baseObstacles: readonly RectBox[] = [
    ...mainlandCities.map((c) => c.box),
    ...routes.flatMap((r) => r.segments),
    ...massifs.map((m) => m.box),
    ...forestLakes,
    portEsplanadeBox
  ];
  const portSeaLane: RectBox = {
    x: portDockOrigin.x - 3,
    y: portDockOrigin.y + 4,
    w: SURF_REANCHOR_TUNING.portLaneWidth,
    h: SURF_REANCHOR_TUNING.portLaneClearH
  };

  const result: SurfIslandPlacementPlan[] = [];
  for (let i = 0; i < surfPlans.length; i++) {
    const plan = surfPlans[i]!;
    const otherSurfBoxes = [
      ...result.map((p) => p.box),
      ...surfPlans.slice(i + 1).map((p) => p.box)
    ];
    const allObstacles: readonly RectBox[] = [...baseObstacles, ...otherSurfBoxes];
    const alignedAnchor = nonLeagueCities.find((c) => {
      const gap = boxEdgeGap(plan.box, c.box);
      return (
        gap >= SURF_REANCHOR_TUNING.minAcceptableStraitGap &&
        gap <= SURF_REANCHOR_TUNING.maxAcceptableStraitGap &&
        isCityAlignedWithSurfCoast(plan.box, c.box, plan.coast) &&
        hasClearDirectStraitToCity(plan.box, c.box, allObstacles, portSeaLane)
      );
    });
    if (alignedAnchor) {
      result.push({
        ...plan,
        bayCutout: buildBayCutoutForSurfBox(plan.box, plan.coast, mapW, mapH, alignedAnchor.box)
      });
      continue;
    }

    const coastsToTry: readonly CardinalDirection[] = [
      plan.coast,
      ...GEO_CARDINAL_DIRECTIONS.filter((d) => d !== plan.coast)
    ];

    let chosen: SurfIslandPlacementPlan = plan;
    for (const tryCoast of coastsToTry) {
      const candidate = findBestReanchoredPlanOnCoast({
        plan,
        islandIndex: i,
        tryCoast,
        cities: nonLeagueCities,
        obstacles: allObstacles,
        portSeaLane,
        mapW,
        mapH
      });
      if (candidate) {
        chosen = candidate;
        break;
      }
    }
    result.push(chosen);
  }

  return result;
}

export function buildSurfCityBlueprints(
  plans: readonly SurfIslandPlacementPlan[],
  names: readonly DisplayText[],
  baseProgressionIndex: number
): readonly CityParcelBlueprint[] {
  return plans.map((plan, i) => ({
    id: (i === 0 ? 'town_surf_isle' : `town_surf_isle_${i + 1}`) as DisplayText,
    name: names[i] ?? 'Isla Surf (Medalla 5+)',
    box: plan.box,
    poiType: 'city',
    personality: 'surf_island',
    streetPattern: 't_junction',
    roadMaterial: 'dirt',
    elevation: 0,
    hasGym: true,
    hasPort: false,
    isSurfOnly: true,
    surfCoast: plan.coast,
    progressionIndex: baseProgressionIndex + i,
    tier: baseProgressionIndex + i + 1,
    gateways: plan.gateways
  }));
}
