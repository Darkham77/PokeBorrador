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
  CityParcelBlueprint,
  CityPersonality,
  CityStreetPattern,
  CoastalBridgeSpec,
  MountainMassifSpec,
  RouteParcelBlueprint
} from './parcelRegionLayouts.ts';
import { pickFrom, sectorKey, snapEven } from './parcelRngUtils.ts';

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

  for (let attempt = 0; attempt < FEATURE_TUNING.cityPlacementAttempts; attempt++) {
    const scale = attempt < 6 ? 1 : 0.45;
    const rawJx =
      Math.round((rng() * 2 - 1) * 10 * scale) + Math.round(dirX * bands.staggerX * scale);
    const rawJy = isHarbor
      ? -4 + Math.round((rng() * 2 - 1) * 4 * scale)
      : Math.round((rng() * 2 - 1) * 10 * scale) + Math.round(dirY * bands.staggerY * scale);
    const cx = snapEven(Math.max(minBandX, Math.min(maxBandX, baseCenterX + rawJx)));
    const cy = snapEven(Math.max(minBandY, Math.min(maxBandY, baseCenterY + rawJy)));
    const cand: RectBox = { x: cx, y: cy, w, h };
    if (isClear(cand)) return cand;
  }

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

function buildCoastalBridgeForRoute(
  route: RouteParcelBlueprint,
  cityById: ReadonlyMap<DisplayText, PlacedSectorCity>,
  input: CoastalBridgeAttemptInput
): { readonly updatedRoute: RouteParcelBlueprint; readonly bayCutout: BayCutoutSpec } | null {
  if (route.fromId === route.toId || route.riverChannel !== undefined) return null;
  if (input.gatedRouteNumbers.has(route.routeNumber)) return null;
  if (route.segments.length !== 1) return null;

  const fromCity = cityById.get(route.fromId);
  const toCity = cityById.get(route.toId);
  if (!fromCity || !toCity) return null;
  if (fromCity.personality === 'league_sanctuary' || toCity.personality === 'league_sanctuary') {
    return null;
  }

  const a = route.pathWaypoints[0]!;
  const b = route.pathWaypoints[route.pathWaypoints.length - 1]!;
  const seg = route.segments[0]!;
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

    // If endpoints have a Y offset, bend early on dry land near startX so the bridge itself is 100% straight
    const bendOffset = a.y === b.y ? 0 : 4;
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
          ? { x: waterX, y: 0, w: waterW, h: bridgeY + 6 }
          : { x: waterX, y: bridgeY - 4, w: waterW, h: input.mapH - (bridgeY - 4) };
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

      const waterBox: RectBox = {
        x: waterX,
        y: Math.max(4, bridgeY - 4),
        w: waterW,
        h: 10
      };
      const midX = snapEven(waterX + Math.floor(waterW / 2));
      const balconies =
        waterW >= 12 ? [{ x: midX, y: flank === 'south' ? bridgeY + 2 : bridgeY - 1 }] : [];
      const coastalBridge: CoastalBridgeSpec = {
        orientation: 'horizontal',
        waterBox,
        oceanFlank: flank,
        bridgeStyle: 'silence_wood',
        fishingBalconies: balconies
      };
      const bayCutout: BayCutoutSpec = {
        minX: bayRect.x,
        maxX: bayRect.x + bayRect.w - 1,
        minY: bayRect.y,
        maxY: bayRect.y + bayRect.h - 1
      };
      const updatedWaypoints =
        a.y === b.y
          ? [a, b]
          : [a, { x: snapEven(minX + 3), y: a.y }, { x: snapEven(minX + 3), y: b.y }, b];
      return {
        updatedRoute: {
          ...route,
          personality: 'coastal_breeze',
          segments: [seg],
          pathWaypoints: updatedWaypoints,
          coastalBridge
        },
        bayCutout
      };
    }
    return null;
  }

  // Vertical straight coastal bay bridge
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  const spanH = maxY - minY;
  if (spanH < FEATURE_TUNING.bridgeMinTotalSpan) return null;

  const bendOffset = a.x === b.x ? 0 : 4;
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
        ? { x: 0, y: waterY, w: bridgeX + 6, h: waterH }
        : { x: bridgeX - 4, y: waterY, w: input.mapW - (bridgeX - 4), h: waterH };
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

    const waterBox: RectBox = {
      x: Math.max(4, bridgeX - 4),
      y: waterY,
      w: 10,
      h: waterH
    };
    const midY = snapEven(waterY + Math.floor(waterH / 2));
    const balconies =
      waterH >= 12 ? [{ x: flank === 'east' ? bridgeX + 2 : bridgeX - 1, y: midY }] : [];
    const coastalBridge: CoastalBridgeSpec = {
      orientation: 'vertical',
      waterBox,
      oceanFlank: flank,
      bridgeStyle: 'silence_wood',
      fishingBalconies: balconies
    };
    const bayCutout: BayCutoutSpec = {
      minX: bayRect.x,
      maxX: bayRect.x + bayRect.w - 1,
      minY: bayRect.y,
      maxY: bayRect.y + bayRect.h - 1
    };
    const updatedWaypoints =
      a.x === b.x
        ? [a, b]
        : [a, { x: a.x, y: snapEven(minY + 3) }, { x: b.x, y: snapEven(minY + 3) }, b];
    return {
      updatedRoute: {
        ...route,
        personality: 'coastal_breeze',
        segments: [seg],
        pathWaypoints: updatedWaypoints,
        coastalBridge
      },
      bayCutout
    };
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
  const balcY = flank === 'south' ? bridgeY + 2 : bridgeY - 1;
  const fishingBalconies =
    waterW >= 20
      ? [
          { x: snapEven(waterX + Math.floor(waterW * 0.35)), y: balcY },
          { x: snapEven(waterX + Math.floor(waterW * 0.65)), y: balcY }
        ]
      : [{ x: snapEven(waterX + Math.floor(waterW / 2)), y: balcY }];

  return {
    route: {
      id: `route_${input.routeNumber}` as DisplayText,
      fromId: leftCity.id,
      toId: rightCity.id,
      routeNumber: input.routeNumber,
      personality: 'coastal_breeze',
      segments: [corridorSeg],
      pathWaypoints: [
        { x: startX - 1, y: bridgeY },
        { x: endX, y: bridgeY }
      ],
      coastalBridge: {
        orientation: 'horizontal',
        waterBox: { x: waterX, y: Math.max(4, bridgeY - 4), w: waterW, h: 10 },
        oceanFlank: flank,
        bridgeStyle: 'silence_wood',
        fishingBalconies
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
  const balcX = flank === 'east' ? bridgeX + 2 : bridgeX - 1;
  const fishingBalconies =
    waterH >= 20
      ? [
          { x: balcX, y: snapEven(waterY + Math.floor(waterH * 0.35)) },
          { x: balcX, y: snapEven(waterY + Math.floor(waterH * 0.65)) }
        ]
      : [{ x: balcX, y: snapEven(waterY + Math.floor(waterH / 2)) }];

  return {
    route: {
      id: `route_${input.routeNumber}` as DisplayText,
      fromId: topCity.id,
      toId: botCity.id,
      routeNumber: input.routeNumber,
      personality: 'coastal_breeze',
      segments: [corridorSeg],
      pathWaypoints: [
        { x: bridgeX, y: startY - 1 },
        { x: bridgeX, y: endY }
      ],
      coastalBridge: {
        orientation: 'vertical',
        waterBox: { x: Math.max(4, bridgeX - 4), y: waterY, w: 10, h: waterH },
        oceanFlank: flank,
        bridgeStyle: 'silence_wood',
        fishingBalconies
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
