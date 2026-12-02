/**
 * test_aventura/logic/map/parcelCityPrimitives.ts
 *
 * SHARED URBAN COMPOSITION PRIMITIVES FOR PARCEL-FIRST TYPOLOGIES
 *
 * Centralizes street/plaza painting, canonical building placement, gateway wiring,
 * interior mid-block lanes, fountain plazas, and palette-aware house packing so all
 * 10 urban typologies reuse one DRY, Fallow-clean foundation.
 */

import type { DisplayText } from '@francogp/auditor';

import type {
  PortLayoutVariant,
  UrbanBuildingPlacement,
  UrbanBuildingType,
  UrbanPropPlacement
} from '../../types/map/poiTypes.ts';
import { getBuildingPrefabMeta } from './canonicalAssetsRegistry.ts';
import {
  packCompactBuildingRow,
  tryPlaceUrbanTree,
  type CompactBuildingSpec
} from './parcelCityDistricts.ts';
import { dressVariedUrbanPondPark, type UrbanPondPlan } from './parcelCityGreenSpaces.ts';
import {
  resolveAdjacentHouseRoofFamily,
  resolveVisualHouseGroup,
  type CityDesignAssignment,
  type HouseRosterTracker,
  type VisualHouseGroupId
} from './parcelCityPalettes.ts';
import {
  getBuildingVisualOverhang,
  type OccupancyOwner,
  type RectBox,
  type WorldOccupancyBoard
} from './parcelOccupancyBoard.ts';
import type { CityParcelBlueprint } from './parcelRegionLayouts.ts';
import { shuffleDeterministic } from './parcelRngUtils.ts';
import type { TreePlacement } from './wildernessVegetationEngine.ts';

export interface MutableCityLayout {
  readonly buildings: UrbanBuildingPlacement[];
  readonly props: UrbanPropPlacement[];
  readonly streets: { readonly x: number; readonly y: number }[];
  readonly streetKeys: Set<string>;
  readonly plazas: { readonly x: number; readonly y: number }[];
  readonly plazaKeys: Set<string>;
  readonly parkBedRects: RectBox[];
  readonly internalTrees: TreePlacement[];
}

export interface RegionalUniqueLandmarkFlags {
  powerPlantPlaced: boolean;
  metropolisCounter?: number;
  townCounter?: number;
}

export interface TypologyCompositionContext {
  readonly board: WorldOccupancyBoard;
  readonly bp: CityParcelBlueprint;
  readonly layout: MutableCityLayout;
  readonly pathGrid: boolean[][];
  readonly bridgeGrid: boolean[][];
  readonly rng: () => number;
  readonly roster: HouseRosterTracker;
  readonly assignment: CityDesignAssignment;
  readonly regionalFlags?: RegionalUniqueLandmarkFlags;
  readonly urbanPond?: UrbanPondPlan;
  readonly portVariant?: PortLayoutVariant;
  readonly pinnedLandmarks?: readonly UrbanBuildingType[];
  readonly canonicalLayout?: 'bills_house';
  readonly omitPokeMart?: boolean;
  readonly strictCanonicalRoster?: boolean;
}

const CITY_GRASS_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor'
]);

const PRIM_TUNING = {
  fountainPlazaW: 7,
  fountainPlazaH: 6,
  fountainEastXOffset: 6,
  defaultNorthStreetY: 6
} as const;

const PLAZA_OR_GRASS_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor',
  'plaza'
]);

const PAINTABLE_STREET_OWNERS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor',
  'road',
  'doorstep',
  'plaza'
]);

export function createEmptyCityLayout(): MutableCityLayout {
  return {
    buildings: [],
    props: [],
    streets: [],
    streetKeys: new Set<string>(),
    plazas: [],
    plazaKeys: new Set<string>(),
    parkBedRects: [],
    internalTrees: []
  };
}

function canPaintUnobstructedStreetRect(
  board: WorldOccupancyBoard,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  if (w <= 0 || h <= 0) return false;
  return board.canClaim(x, y, w, h, PAINTABLE_STREET_OWNERS);
}

function addStreetCell(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  x: number,
  y: number
): void {
  if (!board.inBounds(x, y)) return;
  const cur = board.getOwner(x, y);
  if (
    cur === 'ocean' ||
    cur === 'mountain_cliff' ||
    cur === 'mountain_stair' ||
    cur === 'building' ||
    cur === 'fence' ||
    cur === 'prop' ||
    cur === 'flower' ||
    cur === 'forest_tree' ||
    cur === 'bridge'
  ) {
    return;
  }
  board.setOwner(x, y, 'road');
  pathGrid[y]![x] = true;
  const key = `${x}_${y}`;
  if (!layout.streetKeys.has(key)) {
    layout.streetKeys.add(key);
    layout.streets.push({ x, y });
  }
}

export function paintStreetRect(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  x: number,
  y: number,
  w: number,
  h: number
): void {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      addStreetCell(board, layout, pathGrid, x + dx, y + dy);
    }
  }
}

export function paintPlazaRect(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const cx = x + dx;
      const cy = y + dy;
      if (!board.inBounds(cx, cy)) continue;
      const cur = board.getOwner(cx, cy);
      if (cur !== 'grass_open' && cur !== 'mountain_floor') continue;
      board.setOwner(cx, cy, 'plaza');
      const key = `${cx}_${cy}`;
      if (!layout.plazaKeys.has(key)) {
        layout.plazaKeys.add(key);
        layout.plazas.push({ x: cx, y: cy });
      }
    }
  }
}

export function placeCanonicalBuilding(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  id: string,
  type: UrbanBuildingType,
  metaId: string,
  x: number,
  y: number,
  connectStreetY?: number
): boolean {
  const meta = getBuildingPrefabMeta(metaId);
  const doorOffset = meta.doorOffsets[0] ?? {
    dx: Math.floor(meta.width / 2),
    dy: meta.height - 1
  };
  const doorX = x + doorOffset.dx;
  const doorY = y + doorOffset.dy;

  const overhang = getBuildingVisualOverhang(meta.prefabFile);
  if (!board.tryClaimBuilding(x, y, meta.width, meta.height, doorX, doorY, overhang)) {
    return false;
  }

  layout.buildings.push({
    id: id,
    type,
    x,
    y,
    width: meta.width,
    height: meta.height,
    doorX,
    doorY,
    prefabFile: meta.prefabFile
  });

  const targetY = connectStreetY ?? doorY + 1;
  const minY = Math.min(doorY + 1, targetY);
  let maxY = Math.max(doorY + 1, targetY);
  if (
    minY === maxY &&
    (pathGrid[maxY + 1]?.[doorX] ||
      pathGrid[maxY + 1]?.[doorX + 1] ||
      pathGrid[maxY + 1]?.[doorX - 1])
  ) {
    maxY = maxY + 1;
  }
  const isPaintableColumn = (px: number): boolean => {
    for (let sy = minY; sy <= maxY; sy++) {
      if (!board.inBounds(px, sy)) return false;
      const cur = board.getOwner(px, sy);
      if (
        cur === 'ocean' ||
        cur === 'mountain_cliff' ||
        cur === 'mountain_stair' ||
        cur === 'building' ||
        cur === 'fence' ||
        cur === 'prop' ||
        cur === 'forest_tree'
      ) {
        return false;
      }
    }
    return true;
  };
  const rightOk = doorX + 1 < x + meta.width && isPaintableColumn(doorX + 1);
  const leftOk = doorX - 1 >= x && isPaintableColumn(doorX - 1);
  const pairX =
    rightOk && pathGrid[targetY]?.[doorX + 1]
      ? doorX + 1
      : leftOk && pathGrid[targetY]?.[doorX - 1]
        ? doorX - 1
        : rightOk
          ? doorX + 1
          : leftOk
            ? doorX - 1
            : null;
  for (let sy = minY; sy <= maxY; sy++) {
    addStreetCell(board, layout, pathGrid, doorX, sy);
    if (pairX !== null) {
      addStreetCell(board, layout, pathGrid, pairX, sy);
    }
  }
  return true;
}

export function placeCanonicalBuildingFlush(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  cityBox: RectBox,
  id: string,
  type: UrbanBuildingType,
  metaId: string,
  x: number,
  streetY: number
): boolean {
  const meta = getBuildingPrefabMeta(metaId);
  const by = Math.max(cityBox.y + 1, streetY - meta.height);
  return placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, x, by, streetY);
}

export function placeUrbanProp(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  type: UrbanPropPlacement['type'],
  prefabFile: string,
  x: number,
  y: number,
  w: number,
  h: number,
  upwardOverhang: number,
  allowedBase: ReadonlySet<OccupancyOwner> = PLAZA_OR_GRASS_ALLOWED
): boolean {
  const owner: OccupancyOwner = type === 'flower' ? 'flower' : 'prop';
  if (!board.tryClaimProp(x, y, w, h, upwardOverhang, owner, allowedBase)) {
    return false;
  }
  layout.props.push({ type, x, y, prefabFile });
  return true;
}

export function wireCityGateways(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  bp: CityParcelBlueprint,
  spineX: number,
  spineY: number
): void {
  const { x, y, w, h } = bp.box;
  const g = bp.gateways;

  if (g.north !== undefined) {
    const gx = x + g.north;
    paintStreetRect(board, layout, pathGrid, gx, y, 2, spineY - y + 2);
  }
  if (g.south !== undefined) {
    const gx = x + g.south;
    paintStreetRect(board, layout, pathGrid, gx, spineY, 2, y + h - spineY);
  }
  if (g.west !== undefined) {
    const gy = y + g.west;
    paintStreetRect(board, layout, pathGrid, x, gy, spineX - x + 2, 2);
  }
  if (g.east !== undefined) {
    const gy = y + g.east;
    paintStreetRect(board, layout, pathGrid, spineX, gy, x + w - spineX, 2);
  }
}

export function wireSteppedCityGateways(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  bp: CityParcelBlueprint,
  splitX: number,
  westY: number,
  eastY: number
): void {
  const { x, y, w, h } = bp.box;
  const g = bp.gateways;

  if (g.north !== undefined) {
    const gx = x + g.north;
    const targetY = gx < splitX ? westY : eastY;
    paintStreetRect(board, layout, pathGrid, gx, y, 2, targetY - y + 2);
  }
  if (g.south !== undefined) {
    const gx = x + g.south;
    const targetY = gx < splitX ? westY : eastY;
    paintStreetRect(board, layout, pathGrid, gx, targetY, 2, y + h - targetY);
  }
  if (g.west !== undefined) {
    const gy = y + g.west;
    paintStreetRect(board, layout, pathGrid, x, gy, 4, 2);
    const minY = Math.min(gy, westY);
    const maxY = Math.max(gy, westY);
    paintStreetRect(board, layout, pathGrid, x + 2, minY, 2, maxY - minY + 2);
  }
  if (g.east !== undefined) {
    const gy = y + g.east;
    paintStreetRect(board, layout, pathGrid, x + w - 4, gy, 4, 2);
    const minY = Math.min(gy, eastY);
    const maxY = Math.max(gy, eastY);
    paintStreetRect(board, layout, pathGrid, x + w - 4, minY, 2, maxY - minY + 2);
  }
}

/**
 * Connects declared gateways straight into a closed perimeter ring (`northY`, `southY`, `westX`, `eastX`)
 * without carving an artificial cross through the center monument or lake.
 */
export function wirePerimeterRingGateways(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  bp: CityParcelBlueprint,
  ring: {
    readonly westX: number;
    readonly eastX: number;
    readonly northY: number;
    readonly southY: number;
  }
): void {
  const { x, y, w, h } = bp.box;
  const g = bp.gateways;

  if (g.north !== undefined) {
    const gx = x + g.north;
    paintStreetRect(board, layout, pathGrid, gx, y, 2, ring.northY - y + 2);
  }
  if (g.south !== undefined) {
    const gx = x + g.south;
    paintStreetRect(board, layout, pathGrid, gx, ring.southY, 2, y + h - ring.southY);
  }
  if (g.west !== undefined) {
    const gy = y + g.west;
    paintStreetRect(board, layout, pathGrid, x, gy, ring.westX - x + 2, 2);
    if (gy < ring.northY) {
      paintStreetRect(board, layout, pathGrid, ring.westX, gy, 2, ring.northY - gy + 2);
    } else if (gy > ring.southY) {
      paintStreetRect(board, layout, pathGrid, ring.westX, ring.southY, 2, gy - ring.southY + 2);
    }
  }
  if (g.east !== undefined) {
    const gy = y + g.east;
    paintStreetRect(board, layout, pathGrid, ring.eastX, gy, x + w - ring.eastX, 2);
    if (gy < ring.northY) {
      paintStreetRect(board, layout, pathGrid, ring.eastX, gy, 2, ring.northY - gy + 2);
    } else if (gy > ring.southY) {
      paintStreetRect(board, layout, pathGrid, ring.eastX, ring.southY, 2, gy - ring.southY + 2);
    }
  }
}

interface PerimeterRingMetrics {
  readonly westX: number;
  readonly eastX: number;
  readonly northY: number;
  readonly southY: number;
  readonly midX: number;
}

/**
 * Paints a closed 4-sided urban perimeter avenue ring and wires all cardinal gateways
 * into it cleanly, eliminating repeated ring setup across ring-based city typologies.
 */
export function paintClosedPerimeterRingAvenues(
  ctx: TypologyCompositionContext,
  northOffset = PRIM_TUNING.defaultNorthStreetY
): PerimeterRingMetrics {
  const { board, bp, layout, pathGrid } = ctx;
  const { x, y, w, h } = bp.box;
  const northY = y + northOffset;
  const southY = y + h - 3;
  const westX = x + 2;
  const eastX = x + w - 4;
  const midX = x + Math.floor(w / 2);

  paintStreetRect(board, layout, pathGrid, westX, northY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, westX, southY, w - 4, 2);
  paintStreetRect(board, layout, pathGrid, westX, northY, 2, southY - northY + 2);
  paintStreetRect(board, layout, pathGrid, eastX, northY, 2, southY - northY + 2);
  wirePerimeterRingGateways(board, layout, pathGrid, bp, { westX, eastX, northY, southY });
  return { westX, eastX, northY, southY, midX };
}

export function resolveSouthAvenueRange(
  bp: CityParcelBlueprint,
  urbanPond?: UrbanPondPlan
): { readonly minX: number; readonly maxX: number } {
  const { x, y, w, h } = bp.box;
  let minX = x + 2;
  let maxX = x + w - 3;
  const southWalkY = y + h - 3;
  if (urbanPond && urbanPond.bounds.y + urbanPond.bounds.h + 3 >= southWalkY) {
    const pb = urbanPond.bounds;
    const cityMidX = x + Math.floor(w / 2);
    const southGateX = bp.gateways.south !== undefined ? x + bp.gateways.south : undefined;
    if (pb.x < cityMidX) {
      const clampedMin = Math.max(minX, pb.x + pb.w + 1);
      minX = southGateX !== undefined ? Math.min(clampedMin, southGateX) : clampedMin;
    } else {
      const clampedMax = Math.min(maxX, pb.x - 1);
      maxX = southGateX !== undefined ? Math.max(clampedMax, southGateX + 1) : clampedMax;
    }
  }
  return { minX, maxX };
}

export function composeMetropolisFountainPlaza(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  plazaX: number,
  plazaY: number
): void {
  const fountainPlaced = placeUrbanProp(
    board,
    layout,
    'fountain',
    'poke_fountain.png',
    plazaX + 2,
    plazaY + 1,
    3,
    3,
    0
  );
  if (!fountainPlaced) return;
  paintPlazaRect(
    board,
    layout,
    plazaX,
    plazaY,
    PRIM_TUNING.fountainPlazaW,
    PRIM_TUNING.fountainPlazaH
  );
  // Ensure the 3x3 fountain footprint itself is also in pavedPlazaCells (never green lawn underneath)
  for (let dy = 1; dy <= 3; dy++) {
    for (let dx = 2; dx <= 4; dx++) {
      const cx = plazaX + dx;
      const cy = plazaY + dy;
      const key = `${cx}_${cy}`;
      if (!layout.plazaKeys.has(key)) {
        layout.plazaKeys.add(key);
        layout.plazas.push({ x: cx, y: cy });
      }
    }
  }
  placeUrbanProp(
    board,
    layout,
    'flower',
    'poke_flower_pot_circular.png',
    plazaX + 2,
    plazaY,
    1,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'flower',
    'poke_flower_pot_circular.png',
    plazaX + 4,
    plazaY,
    1,
    1,
    0
  );
  placeUrbanProp(board, layout, 'bench', 'poke_bench_v_left.png', plazaX, plazaY + 3, 1, 2, 0);
  placeUrbanProp(
    board,
    layout,
    'bench',
    'poke_bench_v_right.png',
    plazaX + PRIM_TUNING.fountainEastXOffset,
    plazaY + 3,
    1,
    2,
    0
  );
  placeUrbanProp(board, layout, 'bench', 'poke_bench.png', plazaX + 1, plazaY + 5, 2, 1, 0);
  placeUrbanProp(board, layout, 'bench', 'poke_bench.png', plazaX + 4, plazaY + 5, 2, 1, 0);
  placeUrbanProp(board, layout, 'lamp', 'poke_street_lamp.png', plazaX, plazaY + 2, 1, 1, 2);
  placeUrbanProp(
    board,
    layout,
    'lamp',
    'poke_street_lamp_left.png',
    plazaX + PRIM_TUNING.fountainEastXOffset,
    plazaY + 2,
    1,
    1,
    2
  );
}

export function dressOptionalCityPond(ctx: TypologyCompositionContext): void {
  if (ctx.urbanPond) {
    dressVariedUrbanPondPark(ctx.board, ctx.layout, ctx.urbanPond, ctx.rng);
  }
}

const ADJACENT_CLONE_GAP_LIMIT = 3 as const;

export function hasAdjacentSameVisualHouse(
  layout: MutableCityLayout,
  metaId: string,
  bx: number,
  by: number,
  width: number,
  height: number
): boolean {
  const targetFamily = resolveAdjacentHouseRoofFamily(metaId);
  for (const b of layout.buildings) {
    if (b.type !== 'house' && b.type !== 'condo') continue;
    if (resolveAdjacentHouseRoofFamily(b.prefabFile) !== targetFamily) continue;
    const overlapY = by <= b.y + b.height && by + height >= b.y;
    const horizGap = Math.max(b.x - (bx + width), bx - (b.x + b.width));
    if (overlapY && horizGap <= ADJACENT_CLONE_GAP_LIMIT) return true;
  }
  return false;
}

/**
 * Packs a compact building row flush onto `streetY` while dynamically drawing non-repeating,
 * non-adjacent residential houses from `ctx.roster` and recording successful placements.
 */
export function packDistrictRowWithRoster(
  ctx: TypologyCompositionContext,
  startX: number,
  endX: number,
  streetY: number,
  fixedSpecs: readonly CompactBuildingSpec[],
  houseCount: number,
  idPrefix: string,
  maxHouseHeight = 5
): number {
  const specs: CompactBuildingSpec[] = [...fixedSpecs];
  const usedInBatch = new Set<VisualHouseGroupId>();
  let lastPickedGroup: VisualHouseGroupId | null = null;

  for (let i = 0; i < houseCount; i++) {
    const exclude = new Set<VisualHouseGroupId>(usedInBatch);
    if (lastPickedGroup) exclude.add(lastPickedGroup);
    const metaId = ctx.roster.pickHouse({ maxHeight: maxHouseHeight, excludeGroups: exclude });
    const group = resolveVisualHouseGroup(metaId);
    lastPickedGroup = group;
    usedInBatch.add(group);
    specs.push({
      id: `${ctx.bp.id}_${idPrefix}_h${i}` as DisplayText,
      type: 'house',
      metaId
    });
  }

  const orderedSpecs = shuffleDeterministic(specs, ctx.rng);
  return packCompactBuildingRow({
    board: ctx.board,
    layout: ctx.layout,
    pathGrid: ctx.pathGrid,
    cityBox: ctx.bp.box,
    startX,
    endX,
    streetY,
    specs: orderedSpecs,
    rng: ctx.rng,
    placeBuilding: (id, type, metaId, bx, by, sy) => {
      if (type === 'house' || type === 'condo') {
        const meta = getBuildingPrefabMeta(metaId);
        if (hasAdjacentSameVisualHouse(ctx.layout, metaId, bx, by, meta.width, meta.height)) {
          return false;
        }
      }
      const ok = placeCanonicalBuilding(
        ctx.board,
        ctx.layout,
        ctx.pathGrid,
        id,
        type,
        metaId,
        bx,
        by,
        sy
      );
      if (ok && (type === 'house' || type === 'condo')) {
        ctx.roster.recordPlaced(metaId);
      }
      return ok;
    }
  });
}

/**
 * Places a single priority building (PokéCenter, Gym, PokéMart, Monument) scanning across
 * `[minX..maxX]` flush onto `streetY`, guaranteeing placement even around gateways/ponds.
 */
export function placeSingleBuildingOnStreet(
  ctx: TypologyCompositionContext,
  id: string,
  type: UrbanBuildingType,
  metaId: string,
  preferredX: number,
  minX: number,
  maxX: number,
  streetY: number
): boolean {
  const meta = getBuildingPrefabMeta(metaId);
  const by = streetY - meta.height;
  if (by < ctx.bp.box.y + 1) return false;
  const clampedStart = Math.max(minX, Math.min(maxX - meta.width, preferredX));

  for (let offset = 0; offset <= maxX - minX; offset++) {
    for (const dir of [0, 1, -1] as const) {
      if (offset === 0 && dir !== 0) continue;
      if (offset > 0 && dir === 0) continue;
      const cx = clampedStart + offset * dir;
      if (cx < minX || cx + meta.width > maxX) continue;
      if (
        (type === 'house' || type === 'condo') &&
        hasAdjacentSameVisualHouse(ctx.layout, metaId, cx, by, meta.width, meta.height)
      ) {
        continue;
      }
      if (
        placeCanonicalBuilding(
          ctx.board,
          ctx.layout,
          ctx.pathGrid,
          id,
          type,
          metaId,
          cx,
          by,
          streetY
        )
      ) {
        if (type === 'house' || type === 'condo') ctx.roster.recordPlaced(metaId);
        return true;
      }
    }
  }
  return false;
}

export function tryPlacePowerPlantOnStreet(
  ctx: TypologyCompositionContext,
  walkY: number,
  minX: number,
  maxX: number
): boolean {
  if (!ctx.regionalFlags || ctx.regionalFlags.powerPlantPlaced) return false;
  const ok = placeSingleBuildingOnStreet(
    ctx,
    `${ctx.bp.id}_power_plant`,
    'corp_tower',
    'power_plant',
    minX + 2,
    minX,
    maxX,
    walkY
  );
  if (ok) ctx.regionalFlags.powerPlantPlaced = true;
  return ok;
}

function canPaintCleanBranchSegment(
  board: WorldOccupancyBoard,
  segX: number,
  streetY: number,
  segW: number,
  anchorX: number
): boolean {
  if (!canPaintUnobstructedStreetRect(board, segX, streetY, segW, 2)) return false;
  for (let cx = segX - 1; cx <= segX + segW; cx++) {
    if (cx === anchorX || cx === anchorX + 1) continue;
    if (board.getOwner(cx, streetY - 1) === 'road') return false;
    if (board.getOwner(cx, streetY + 2) === 'road') return false;
    if (cx === segX - 1 || cx === segX + segW) {
      if (board.getOwner(cx, streetY) === 'road') return false;
      if (board.getOwner(cx, streetY + 1) === 'road') return false;
    }
  }
  return true;
}

const DEFAULT_MID_BLOCK_MAX_HOUSE_DIM = 5;

export function paintInteriorMidBlockLane(opts: {
  readonly ctx: TypologyCompositionContext;
  readonly anchorX: number;
  readonly direction: 'left' | 'right';
  readonly limitX: number;
  readonly streetY: number;
  readonly idPrefix: string;
  readonly count: number;
  readonly maxHouseWidth?: number;
  readonly maxHouseHeight?: number;
}): number {
  const {
    ctx,
    anchorX,
    direction,
    limitX,
    streetY,
    idPrefix,
    count,
    maxHouseWidth = DEFAULT_MID_BLOCK_MAX_HOUSE_DIM,
    maxHouseHeight = DEFAULT_MID_BLOCK_MAX_HOUSE_DIM
  } = opts;
  const minBoundX = ctx.bp.box.x + 2;
  const maxBoundX = ctx.bp.box.x + ctx.bp.box.w - 2;
  let cursorX = direction === 'left' ? anchorX : anchorX + 2;
  let placedCount = 0;

  for (let idx = 0; idx < count; idx++) {
    const metaId = ctx.roster.pickHouse({ maxWidth: maxHouseWidth, maxHeight: maxHouseHeight });
    const meta = getBuildingPrefabMeta(metaId);
    const by = streetY - meta.height;
    if (by < ctx.bp.box.y + 2) continue;

    if (direction === 'left') {
      const startCand = Math.min(cursorX - meta.width, maxBoundX - meta.width);
      const stopCand = Math.max(minBoundX, limitX);
      for (let bx = startCand; bx >= stopCand; bx--) {
        if (hasAdjacentSameVisualHouse(ctx.layout, metaId, bx, by, meta.width, meta.height)) {
          continue;
        }
        if (!ctx.board.canClaim(bx, by, meta.width, meta.height, CITY_GRASS_ALLOWED)) continue;
        const laneW = anchorX - bx + 2;
        if (!canPaintCleanBranchSegment(ctx.board, bx, streetY, laneW, anchorX)) continue;
        paintStreetRect(ctx.board, ctx.layout, ctx.pathGrid, bx, streetY, laneW, 2);
        if (
          placeCanonicalBuilding(
            ctx.board,
            ctx.layout,
            ctx.pathGrid,
            `${ctx.bp.id}_${idPrefix}_${idx}`,
            'house',
            metaId,
            bx,
            by,
            streetY
          )
        ) {
          ctx.roster.recordPlaced(metaId);
          cursorX = bx - 1;
          placedCount++;
          break;
        }
      }
    } else {
      const startCand = Math.max(cursorX, minBoundX);
      const stopCand = Math.min(maxBoundX, limitX) - meta.width;
      for (let bx = startCand; bx <= stopCand; bx++) {
        if (hasAdjacentSameVisualHouse(ctx.layout, metaId, bx, by, meta.width, meta.height)) {
          continue;
        }
        if (!ctx.board.canClaim(bx, by, meta.width, meta.height, CITY_GRASS_ALLOWED)) continue;
        const laneW = bx + meta.width - anchorX;
        if (!canPaintCleanBranchSegment(ctx.board, anchorX, streetY, laneW, anchorX)) continue;
        paintStreetRect(ctx.board, ctx.layout, ctx.pathGrid, anchorX, streetY, laneW, 2);
        if (
          placeCanonicalBuilding(
            ctx.board,
            ctx.layout,
            ctx.pathGrid,
            `${ctx.bp.id}_${idPrefix}_${idx}`,
            'house',
            metaId,
            bx,
            by,
            streetY
          )
        ) {
          ctx.roster.recordPlaced(metaId);
          cursorX = bx + meta.width + 1;
          placedCount++;
          break;
        }
      }
    }
  }
  return placedCount;
}

export function placeCityTree(
  ctx: TypologyCompositionContext,
  tx: number,
  ty: number,
  species: 'pine' | 'oak'
): boolean {
  return tryPlaceUrbanTree(ctx.board, ctx.layout, tx, ty, species);
}
