/**
 * test_aventura/logic/map/parcelCityComposer.ts
 *
 * PROCEDURAL CITY STREET-PATTERN & MICRO-DISTRICT COMPOSER
 *
 * Builds unique, non-repeating Pokémon towns and cities inside any even-aligned
 * City Parcel Box, strictly enforcing WorldOccupancyBoard non-overlap invariants:
 *   - 5 street layouts ('cross', 't_junction', 'h_avenue', 'plaza_ring', 'stepped_l')
 *   - 13 verified canonical residential house prefabs shuffled per city & seed
 *   - Reusable micro-modules: Fountain Plaza, White-Picket Flower Garden, Park Bench Nook,
 *     Street Lamps (with 1x3 upward overhang verification), Mailboxes & Signposts
 *   - Seamless pixel-to-pixel gateways & unbroken Harbor Promenade down to the port gate
 */

import type { AssetUri, DisplayText } from '@francogp/auditor';

const CITY_GRID = {
  offset6: 6,
  offset7: 7,
  offset8: 8,
  offset9: 9,
  offset11: 11,
  offset12: 12,
  offset13: 13,
  offset14: 14,
  offset15: 15,
  offset16: 16,
  minGardenTallH: 20,
  minSurfWideW: 22,
  minGrandAvenueW: 26,
  minStarterWideW: 28,
  minLargeTownW: 30,
  minMetropolisLargeW: 34,
  minStonePlazaAnchorCount: 40,
  plazaFountainProb: 0.5,
  plazaParkProb: 0.78,
  fountainHeartProb: 0.45,
  staggerPlazaProb: 0.4
} as const;

import type {
  POIGateway,
  POINode,
  SettlementLayoutResult,
  UrbanBuildingPlacement,
  UrbanBuildingType,
  UrbanPropPlacement
} from '../../types/map/poiTypes.ts';
import { getBuildingPrefabMeta } from './canonicalAssetsRegistry.ts';
import {
  composeUrbanGrove,
  dressBoulevardFurniture,
  dressEmptyUrbanLots,
  dressUrbanPondPark,
  packCompactBuildingRow,
  promoteUrbanStoneAvenues,
  softenCityPerimeterEdges,
  trimDeadEndStreetStubs,
  tryPlaceUrbanTree,
  type CompactBuildingSpec
} from './parcelCityDistricts.ts';
import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { CityParcelBlueprint } from './parcelRegionLayouts.ts';
import { pickFrom, shuffleDeterministic, snapEven } from './parcelRngUtils.ts';
import { computeUrbanCurbs } from './urbanPavingEngine.ts';
import type { TreePlacement } from './wildernessVegetationEngine.ts';

const WHITE_FENCE_TL = 'poke_fence_white_corner_tl.png' as AssetUri;
const WHITE_FENCE_TR = 'poke_fence_white_corner_tr.png' as AssetUri;
const WHITE_FENCE_BL = 'poke_fence_white_corner_bl.png' as AssetUri;
const WHITE_FENCE_BR = 'poke_fence_white_corner_br.png' as AssetUri;
const WHITE_FENCE_H = 'poke_fence_white_h_mid.png' as AssetUri;
const WHITE_FENCE_V_L = 'poke_fence_white_v_left.png' as AssetUri;
const WHITE_FENCE_V_R = 'poke_fence_white_v_right.png' as AssetUri;

const COMPACT_HOUSE_PREFABS = [
  'house_cerulean_orange',
  'house_wood_brown',
  'house_orange',
  'house_gray_small'
] as const;

const MEDIUM_HOUSE_PREFABS = [
  'house_pallet_blue',
  'house_wood_flowers',
  'house_green_plain',
  'house_lavender_purple',
  'house_purple',
  'house_blue'
] as const;

const TALL_HOUSE_PREFABS = [
  'house_pallet_red',
  'house_celadon_brick_2story',
  'house_twostory_red',
  'house_celadon_condo',
  'house_pewter_slate'
] as const;

const HOUSE_WHITE_MAILBOX_PROB = 0.35 as const;

export interface RegionalUniqueLandmarkFlags {
  powerPlantPlaced: boolean;
  metropolisCounter?: number;
  townCounter?: number;
}

const METROPOLIS_ARCHETYPES = [
  'celadon_ring',
  'cerulean_staggered',
  'central_park_metropolis',
  'grand_boulevard_terrace'
] as const;
type MetropolisArchetype = (typeof METROPOLIS_ARCHETYPES)[number];

const TOWN_ARCHETYPES = ['crossroads_town', 'stepped_terrace_town', 'village_green_loop'] as const;
type TownArchetype = (typeof TOWN_ARCHETYPES)[number];

const COASTAL_HOUSE_PREFABS = [
  'house_vermilion_ranch',
  'house_green_plain',
  'house_pallet_blue',
  'house_wood_flowers'
] as const;

const CITY_FENCE_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor'
]);
const CITY_FLOWER_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor'
]);
const PLAZA_OR_GRASS_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor',
  'plaza'
]);

interface MutableCityLayout {
  readonly buildings: UrbanBuildingPlacement[];
  readonly props: UrbanPropPlacement[];
  readonly streets: { readonly x: number; readonly y: number }[];
  readonly streetKeys: Set<string>;
  readonly plazas: { readonly x: number; readonly y: number }[];
  readonly plazaKeys: Set<string>;
  readonly internalTrees: TreePlacement[];
}

function createEmptyCityLayout(): MutableCityLayout {
  return {
    buildings: [],
    props: [],
    streets: [],
    streetKeys: new Set<string>(),
    plazas: [],
    plazaKeys: new Set<string>(),
    internalTrees: []
  };
}

const PAINTABLE_STREET_OWNERS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor',
  'road',
  'doorstep',
  'plaza'
]);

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
    cur === 'forest_tree'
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

function paintStreetRect(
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

function paintPlazaRect(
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

function placeCanonicalBuilding(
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

  if (!board.tryClaimBuilding(x, y, meta.width, meta.height, doorX, doorY)) {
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

/**
 * Places a canonical building flush against `streetY` (`y = streetY - meta.height`)
 * so its doorway opens directly onto the sidewalk/avenue with zero driveway stem.
 */
function placeCanonicalBuildingFlush(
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

function placeUrbanProp(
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
  layout.props.push({
    type,
    x,
    y,
    prefabFile: prefabFile
  });
  return true;
}

function placeWhiteFenceGarden(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  x: number,
  y: number,
  w: number,
  h: number,
  fillFlowers: boolean
): boolean {
  if (w < 4 || h < 3) return false;
  if (!board.canClaim(x, y, w, h, CITY_FENCE_ALLOWED)) return false;

  for (let cy = y - 1; cy <= y + h; cy++) {
    for (let cx = x - 1; cx <= x + w; cx++) {
      const owner = board.getOwner(cx, cy);
      if (owner === 'building' || owner === 'prop') return false;
    }
  }

  const hasBottomGate = w >= 6;
  const gateStart = Math.floor((w - 2) / 2);

  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const cx = x + dx;
      const cy = y + dy;
      const isTop = dy === 0;
      const isBot = dy === h - 1;
      const isLeft = dx === 0;
      const isRight = dx === w - 1;

      if (hasBottomGate && isBot && (dx === gateStart || dx === gateStart + 1)) {
        continue;
      }

      if (!isTop && !isBot && !isLeft && !isRight) {
        if (fillFlowers && board.tryClaimProp(cx, cy, 1, 1, 0, 'flower', CITY_FLOWER_ALLOWED)) {
          layout.props.push({
            type: 'flower',
            x: cx,
            y: cy,
            prefabFile: 'poke_flowers_red.png'
          });
        }
        continue;
      }

      let sprite: AssetUri = WHITE_FENCE_H;
      let propType: 'fence_h' | 'fence_v' = 'fence_h';
      if (isTop && isLeft) sprite = WHITE_FENCE_TL;
      else if (isTop && isRight) sprite = WHITE_FENCE_TR;
      else if (isBot && isLeft) sprite = WHITE_FENCE_BL;
      else if (isBot && isRight) sprite = WHITE_FENCE_BR;
      else if (isLeft) {
        sprite = WHITE_FENCE_V_L;
        propType = 'fence_v';
      } else if (isRight) {
        sprite = WHITE_FENCE_V_R;
        propType = 'fence_v';
      }

      if (board.tryClaimProp(cx, cy, 1, 1, 0, 'fence', CITY_FENCE_ALLOWED)) {
        layout.props.push({ type: propType, x: cx, y: cy, prefabFile: sprite });
      }
    }
  }
  return true;
}

/**
 * Connects every declared cardinal gateway on the City Box edge straight into the main street spine
 * so mirrored or rotated macro-archetypes ALWAYS link 100% seamlessly to every incident route.
 */
function wireCityGateways(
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

/**
 * Connects all declared gateways cleanly onto a split-level stepped avenue pair
 * (`westY` left of `splitX`, `eastY` right of `splitX`) without cutting across courtyards.
 */
function wireSteppedCityGateways(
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

function composeStarterTown(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  rng: () => number
): MutableCityLayout {
  const layout = createEmptyCityLayout();
  const { x, y, w } = bp.box;
  const flipLabLeft = rng() > 0.5;
  const spineX = x + (bp.gateways.north ?? bp.gateways.south ?? 8);
  const spineY = y + 7;

  paintStreetRect(board, layout, pathGrid, x + 2, spineY, w - 4, 2);
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);

  const playerHouse = pickFrom(TALL_HOUSE_PREFABS, rng);
  const rivalHouse = pickFrom(MEDIUM_HOUSE_PREFABS, rng);

  // Place North homes cleanly flanking the north gateway if present
  const northGateX = bp.gateways.north !== undefined ? x + bp.gateways.north : spineX;
  const leftHomeX = Math.min(x + 2, northGateX - 6);
  const rightHomeX = Math.max(northGateX + 3, x + 12);

  placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    'starter_house_player',
    'house',
    playerHouse,
    Math.max(x + 1, leftHomeX),
    spineY
  );
  placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    'starter_house_rival',
    'house',
    rivalHouse,
    Math.min(x + w - CITY_GRID.offset6, rightHomeX),
    spineY
  );

  // Oak's Lab on South-East or South-West (varies by seed, never blocked by a south gateway or coastal edge!)
  const southGateX = bp.gateways.south !== undefined ? x + bp.gateways.south : undefined;
  const labStreetY = bp.box.h >= 20 ? y + 16 : y + 15;
  let labPlaced: boolean;
  let gardenCandidate: {
    readonly gx: number;
    readonly gy: number;
    readonly gw: number;
    readonly gh: number;
  } | null;
  if (flipLabLeft && southGateX === undefined) {
    paintStreetRect(
      board,
      layout,
      pathGrid,
      x + 10,
      y + CITY_GRID.offset9,
      2,
      labStreetY - (y + CITY_GRID.offset9) + 2
    );
    paintStreetRect(board, layout, pathGrid, x + 2, labStreetY, 10, 2);
    labPlaced = placeCanonicalBuildingFlush(
      board,
      layout,
      pathGrid,
      bp.box,
      'starter_lab_oak',
      'lab',
      'lab_oak',
      x + 2,
      labStreetY
    );
    if (!labPlaced) {
      labPlaced = placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        'starter_lab_oak',
        'lab',
        'lab_oak',
        x + 2,
        y + CITY_GRID.offset9,
        labStreetY
      );
    }
    gardenCandidate = {
      gx: x + CITY_GRID.offset14,
      gy: y + CITY_GRID.offset11,
      gw: 5,
      gh: 4
    };
  } else {
    const labStreetX = southGateX !== undefined ? southGateX : Math.min(spineX, x + 8);
    const labXRight = labStreetX + 3;
    const labXLeft = labStreetX - 8;
    const placeRight = labXRight + 7 <= x + w - 1;
    const labX = placeRight ? labXRight : Math.max(x + 2, labXLeft);
    paintStreetRect(
      board,
      layout,
      pathGrid,
      labStreetX,
      y + CITY_GRID.offset9,
      2,
      labStreetY - (y + CITY_GRID.offset9) + 2
    );
    if (placeRight) {
      paintStreetRect(
        board,
        layout,
        pathGrid,
        labStreetX + 2,
        labStreetY,
        Math.min(CITY_GRID.offset8, x + w - 2 - (labStreetX + 2)),
        2
      );
    } else {
      paintStreetRect(board, layout, pathGrid, labX, labStreetY, labStreetX - labX, 2);
    }
    labPlaced =
      placeCanonicalBuildingFlush(
        board,
        layout,
        pathGrid,
        bp.box,
        'starter_lab_oak',
        'lab',
        'lab_oak',
        labX,
        labStreetY
      ) ||
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        'starter_lab_oak',
        'lab',
        'lab_oak',
        labX,
        y + CITY_GRID.offset9,
        labStreetY
      );
    gardenCandidate = placeRight
      ? { gx: x + 2, gy: y + CITY_GRID.offset11, gw: Math.min(5, labStreetX - (x + 3)), gh: 4 }
      : { gx: labStreetX + 3, gy: y + CITY_GRID.offset11, gw: 5, gh: 4 };
  }

  // Fallback scan inside Starter Town BEFORE decorative gardens so Oak's Lab is ALWAYS guaranteed!
  if (!labPlaced) {
    const fallbackYs =
      bp.box.h >= 20 ? [y + 10, y + 11, y + 12, y + 13, y + 9] : [y + 10, y + 9, y + 11];
    for (const cy of fallbackYs) {
      for (let cx = x + 2; cx <= x + w - CITY_GRID.offset8 && !labPlaced; cx++) {
        labPlaced = placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          'starter_lab_oak',
          'lab',
          'lab_oak',
          cx,
          cy,
          Math.max(labStreetY, cy + CITY_GRID.offset6)
        );
      }
    }
  }

  if (gardenCandidate) {
    placeWhiteFenceGarden(
      board,
      layout,
      gardenCandidate.gx,
      gardenCandidate.gy,
      gardenCandidate.gw,
      gardenCandidate.gh,
      true
    );
  }

  placeUrbanProp(
    board,
    layout,
    'signpost',
    'poke_signpost_wood.png',
    spineX - 1,
    spineY - 1,
    1,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'mailbox',
    'poke_mailbox.png',
    x + CITY_GRID.offset7,
    y + 5,
    1,
    1,
    1
  );
  placeUrbanProp(board, layout, 'mailbox', 'poke_mailbox.png', x + w - 4, y + 5, 1, 1, 1);

  if (w >= CITY_GRID.minStarterWideW) {
    placeCanonicalBuildingFlush(
      board,
      layout,
      pathGrid,
      bp.box,
      'starter_cottage_east',
      'house',
      'house_wood_flowers',
      x + w - CITY_GRID.offset6,
      spineY
    );
    placeWhiteFenceGarden(
      board,
      layout,
      x + w - CITY_GRID.offset8,
      y + CITY_GRID.offset11,
      CITY_GRID.offset6,
      4,
      true
    );
  }

  trimDeadEndStreetStubs(board, bp, layout, pathGrid, spineY);
  return layout;
}

function buildMetropolisNorthSpecs(
  bp: CityParcelBlueprint,
  gymStyle: string,
  houseA: string,
  houseB: string,
  rng: () => number
): CompactBuildingSpec[] {
  const pcSpec: CompactBuildingSpec = {
    id: `${bp.id}_pc` as DisplayText,
    type: 'pokecenter',
    metaId: 'pokecenter'
  };
  const gymSpec: CompactBuildingSpec = {
    id: `${bp.id}_gym` as DisplayText,
    type: 'gym',
    metaId: gymStyle
  };
  const martSpec: CompactBuildingSpec = {
    id: `${bp.id}_mart` as DisplayText,
    type: 'pokemart',
    metaId: 'pokemart'
  };

  // Procedurally shuffle civic building order per city so no two skylines repeat
  const coreCivic = shuffleDeterministic([pcSpec, gymSpec, martSpec], rng);
  const specs: CompactBuildingSpec[] = [...coreCivic];

  if (bp.box.w >= CITY_GRID.minMetropolisLargeW && bp.box.h >= 24) {
    const northWingLandmark =
      rng() > 0.5 ? 'poke_dojo' : rng() > 0.5 ? 'poke_bike_shop' : 'house_pewter_slate';
    const northWingType: UrbanBuildingType =
      northWingLandmark === 'poke_dojo'
        ? 'dojo'
        : northWingLandmark === 'poke_bike_shop'
          ? 'bike_shop'
          : 'house';
    const extras = shuffleDeterministic<CompactBuildingSpec>(
      [
        {
          id: `${bp.id}_north_landmark` as DisplayText,
          type: northWingType,
          metaId: northWingLandmark
        },
        { id: `${bp.id}_north_east_home` as DisplayText, type: 'condo', metaId: houseB },
        { id: `${bp.id}_north_infill` as DisplayText, type: 'house', metaId: houseA }
      ],
      rng
    );
    specs.push(...extras, {
      id: `${bp.id}_north_infill_b` as DisplayText,
      type: 'house',
      metaId: 'house_cerulean_orange'
    });
  } else {
    specs.push(
      { id: `${bp.id}_north_house_a` as DisplayText, type: 'house', metaId: houseA },
      { id: `${bp.id}_north_house_b` as DisplayText, type: 'condo', metaId: houseB }
    );
  }
  return specs;
}

function composeMetropolisFountainPlaza(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  plazaX: number,
  plazaY: number
): void {
  paintPlazaRect(board, layout, plazaX, plazaY, CITY_GRID.offset7, CITY_GRID.offset6);
  placeUrbanProp(board, layout, 'fountain', 'poke_fountain.png', plazaX + 2, plazaY + 1, 3, 3, 0);
  placeUrbanProp(
    board,
    layout,
    'flower',
    'poke_flower_pot_circular.png',
    plazaX + 1,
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
    plazaX + 5,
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
    plazaX + CITY_GRID.offset6,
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
    plazaX + CITY_GRID.offset6,
    plazaY + 2,
    1,
    1,
    2
  );
}

function composeMetropolisSouthCenterpiece(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  bp: CityParcelBlueprint,
  plazaX: number,
  plazaY: number,
  centerpieceRoll: number,
  urbanPond?: RectBox
): void {
  const { x, y, w, h } = bp.box;
  if (urbanPond) {
    dressUrbanPondPark(board, layout, urbanPond);
    return;
  }
  const plazaMaxBottom = w >= CITY_GRID.minMetropolisLargeW && h >= 24 ? y + h - 5 : y + h - 1;
  if (plazaX + CITY_GRID.offset7 > x + w - 1 || plazaY + CITY_GRID.offset6 > plazaMaxBottom) {
    return;
  }

  if (centerpieceRoll < CITY_GRID.plazaFountainProb) {
    composeMetropolisFountainPlaza(board, layout, plazaX, plazaY);
  } else if (centerpieceRoll < CITY_GRID.plazaParkProb) {
    const placedGrove = composeUrbanGrove(board, layout, {
      x: plazaX,
      y: plazaY,
      w: CITY_GRID.offset7,
      h: CITY_GRID.offset6
    });
    if (!placedGrove) {
      placeWhiteFenceGarden(board, layout, plazaX, plazaY + 1, CITY_GRID.offset7, 4, true);
    }
  } else {
    // Anchor promenade benches & lamps flush against the north avenue, with open-entry garden behind them
    placeUrbanProp(board, layout, 'bench', 'poke_bench.png', plazaX + 1, plazaY, 2, 1, 0);
    placeUrbanProp(board, layout, 'bench', 'poke_bench.png', plazaX + 4, plazaY, 2, 1, 0);
    placeUrbanProp(board, layout, 'lamp', 'poke_street_lamp.png', plazaX, plazaY, 1, 1, 2);
    placeUrbanProp(
      board,
      layout,
      'lamp',
      'poke_street_lamp_left.png',
      plazaX + CITY_GRID.offset6,
      plazaY,
      1,
      1,
      2
    );
    placeWhiteFenceGarden(board, layout, plazaX, plazaY + 1, CITY_GRID.offset7, 4, true);
  }
}

function resolveSouthAvenueRange(
  bp: CityParcelBlueprint,
  urbanPond?: RectBox
): { readonly minX: number; readonly maxX: number } {
  const { x, y, w, h } = bp.box;
  let minX = x + 2;
  let maxX = x + w - 3;
  const southWalkY = y + h - 3;
  if (urbanPond && urbanPond.y + urbanPond.h + 3 >= southWalkY) {
    const cityMidX = x + Math.floor(w / 2);
    const southGateX = bp.gateways.south !== undefined ? x + bp.gateways.south : undefined;
    if (urbanPond.x < cityMidX) {
      const clampedMin = Math.max(minX, urbanPond.x + urbanPond.w + 1);
      minX = southGateX !== undefined ? Math.min(clampedMin, southGateX) : clampedMin;
    } else {
      const clampedMax = Math.min(maxX, urbanPond.x - 1);
      maxX = southGateX !== undefined ? Math.max(clampedMax, southGateX + 1) : clampedMax;
    }
  }
  return { minX, maxX };
}

interface BoundedRingResult {
  readonly southMinX: number;
  readonly southMaxX: number;
}

function minManhattanDistToBuildings(
  buildings: readonly UrbanBuildingPlacement[],
  px: number,
  py: number
): number {
  let best = Number.POSITIVE_INFINITY;
  for (const b of buildings) {
    const dx = px < b.x ? b.x - px : px >= b.x + b.width ? px - (b.x + b.width - 1) : 0;
    const dy = py < b.y ? b.y - py : py >= b.y + b.height ? py - (b.y + b.height - 1) : 0;
    const d = dx + dy;
    if (d < best) best = d;
  }
  return best;
}

/**
 * Paints a bounded North + South avenue plus central vertical spine so connectivity is 100%
 * intact while deferring outer West/East ring flanks until interior buildings anchor them.
 */
function paintBoundedCityRing(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  bp: CityParcelBlueprint,
  spineX: number,
  spineY: number,
  walkY: number,
  urbanPond?: RectBox
): BoundedRingResult {
  const { x, w } = bp.box;
  const { minX: southMinX, maxX: southMaxX } = resolveSouthAvenueRange(bp, urbanPond);

  paintStreetRect(board, layout, pathGrid, x + 2, spineY, w - 4, 2);
  if (southMaxX > southMinX + 3) {
    paintStreetRect(board, layout, pathGrid, southMinX, walkY, southMaxX - southMinX + 1, 2);
  }
  paintStreetRect(board, layout, pathGrid, spineX, spineY, 2, walkY - spineY + 2);
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);
  return { southMinX, southMaxX };
}

/**
 * Closes optional West / East ring boulevards ONLY when clear of ponds, unobstructed, and every
 * cell along the flank sits within Manhattan distance <= 6 of an anchored building (zero yellow dirt breaks!).
 */
function paintAnchoredRingFlanks(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  bp: CityParcelBlueprint,
  spineX: number,
  spineY: number,
  walkY: number,
  southMinX: number,
  southMaxX: number,
  urbanPond?: RectBox
): void {
  const { x, w } = bp.box;
  const pondOnWestEdge = urbanPond !== undefined && urbanPond.x <= x + 6;
  const pondOnEastEdge = urbanPond !== undefined && urbanPond.x + urbanPond.w >= x + w - 6;
  const candidates: readonly (readonly [number, boolean])[] = [
    [x + 2, !pondOnWestEdge && southMinX <= x + 4],
    [x + w - 4, !pondOnEastEdge && southMaxX >= x + w - 5]
  ];
  const innerH = walkY - (spineY + 2);
  if (innerH <= 0) return;

  for (const [flankX, allowed] of candidates) {
    if (!allowed || Math.abs(flankX - spineX) < CITY_GRID.offset6) continue;
    if (!canPaintUnobstructedStreetRect(board, flankX, spineY + 2, 2, innerH)) continue;
    let allAnchored = true;
    for (let ry = spineY + 2; ry <= walkY + 1 && allAnchored; ry++) {
      if (
        minManhattanDistToBuildings(layout.buildings, flankX, ry) > CITY_GRID.offset6 ||
        minManhattanDistToBuildings(layout.buildings, flankX + 1, ry) > CITY_GRID.offset6
      ) {
        allAnchored = false;
      }
    }
    if (allAnchored) {
      paintStreetRect(board, layout, pathGrid, flankX, spineY, 2, walkY - spineY + 2);
    }
  }
}

interface InteriorBlockLaneOptions {
  readonly board: WorldOccupancyBoard;
  readonly layout: MutableCityLayout;
  readonly pathGrid: boolean[][];
  readonly cityBox: RectBox;
  readonly anchorX: number;
  readonly direction: 'left' | 'right';
  readonly limitX: number;
  readonly streetY: number;
  readonly specs: readonly CompactBuildingSpec[];
}

/**
 * Stamps a genuine GBA interior mid-city street & building row outward from an anchored vertical
 * spine (`anchorX`), painting ONLY the exact road span needed to serve placed buildings
 * (zero empty stub lanes, zero autotile pinches, zero unanchored cobblestone gaps).
 */
function canPaintCleanBranchSegment(
  board: WorldOccupancyBoard,
  segX: number,
  streetY: number,
  segW: number,
  anchorX: number
): boolean {
  if (!canPaintUnobstructedStreetRect(board, segX, streetY, segW, 2)) return false;
  // Check 1-tile padded horizontal span so branch tips NEVER form a 2x2 diagonal path pinch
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

function paintInteriorMidBlockLane(opts: InteriorBlockLaneOptions): number {
  const { board, layout, pathGrid, cityBox, anchorX, direction, limitX, streetY, specs } = opts;
  const minBoundX = cityBox.x + 2;
  const maxBoundX = cityBox.x + cityBox.w - 2;
  let cursorX = direction === 'left' ? anchorX : anchorX + 2;
  let placedCount = 0;

  for (const spec of specs) {
    const meta = getBuildingPrefabMeta(spec.metaId);
    const by = streetY - meta.height;
    if (by < cityBox.y + 2) continue;

    if (direction === 'left') {
      const startCand = Math.min(cursorX - meta.width, maxBoundX - meta.width);
      const stopCand = Math.max(minBoundX, limitX);
      for (let bx = startCand; bx >= stopCand; bx--) {
        if (!board.canClaim(bx, by, meta.width, meta.height, CITY_FENCE_ALLOWED)) continue;
        const laneW = anchorX - bx + 2;
        if (!canPaintCleanBranchSegment(board, bx, streetY, laneW, anchorX)) continue;
        paintStreetRect(board, layout, pathGrid, bx, streetY, laneW, 2);
        if (
          placeCanonicalBuilding(
            board,
            layout,
            pathGrid,
            spec.id,
            spec.type,
            spec.metaId,
            bx,
            by,
            streetY
          )
        ) {
          cursorX = bx - 1;
          placedCount++;
          break;
        }
      }
    } else {
      const startCand = Math.max(cursorX, minBoundX);
      const stopCand = Math.min(maxBoundX, limitX) - meta.width;
      for (let bx = startCand; bx <= stopCand; bx++) {
        if (!board.canClaim(bx, by, meta.width, meta.height, CITY_FENCE_ALLOWED)) continue;
        const laneW = bx + meta.width - anchorX;
        if (!canPaintCleanBranchSegment(board, anchorX, streetY, laneW, anchorX)) continue;
        paintStreetRect(board, layout, pathGrid, anchorX, streetY, laneW, 2);
        if (
          placeCanonicalBuilding(
            board,
            layout,
            pathGrid,
            spec.id,
            spec.type,
            spec.metaId,
            bx,
            by,
            streetY
          )
        ) {
          cursorX = bx + meta.width + 1;
          placedCount++;
          break;
        }
      }
    }
  }
  return placedCount;
}

interface LargeSouthDistrictContext {
  readonly board: WorldOccupancyBoard;
  readonly layout: MutableCityLayout;
  readonly pathGrid: boolean[][];
  readonly bp: CityParcelBlueprint;
  readonly spineY: number;
  readonly southSpineX: number;
  readonly plazaOnRight: boolean;
  readonly plazaX: number;
  readonly reserveEastTowerWing: boolean;
  readonly houseA: string;
  readonly houseB: string;
  readonly rng: () => number;
  readonly regionalFlags?: RegionalUniqueLandmarkFlags;
  readonly urbanPond?: RectBox;
}

function composeMetropolisLargeSouthDistrict(ctx: LargeSouthDistrictContext): void {
  const {
    board,
    layout,
    pathGrid,
    bp,
    spineY,
    southSpineX,
    plazaOnRight,
    plazaX,
    reserveEastTowerWing,
    houseA,
    houseB,
    rng,
    regionalFlags,
    urbanPond
  } = ctx;
  const { x, y, w, h } = bp.box;
  const houseC = pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const houseD = pickFrom(COMPACT_HOUSE_PREFABS, rng);
  const walkY = y + h - 3;
  const { minX: southMinX, maxX: southMaxX } = resolveSouthAvenueRange(bp, urbanPond);

  paintStreetRect(board, layout, pathGrid, southSpineX, spineY + 2, 2, walkY - (spineY + 2) + 2);
  if (southMaxX > southMinX + 4) {
    paintStreetRect(board, layout, pathGrid, southMinX, walkY, southMaxX - southMinX + 1, 2);
  }

  const rawEastBlockX = Math.max(southSpineX + 3, plazaOnRight ? plazaX + 8 : southSpineX + 3);
  const eastBlockX =
    rawEastBlockX + 9 <= southMaxX ? rawEastBlockX : Math.max(southMinX, southSpineX - 10);

  if (
    bp.streetPattern === 'h_avenue' ||
    (bp.streetPattern === 'plaza_ring' && bp.progressionIndex % 3 === 0)
  ) {
    const placedPowerPlant = tryPlacePowerPlantOnSouthAvenue(
      board,
      layout,
      pathGrid,
      bp,
      walkY,
      southMinX,
      southMaxX,
      regionalFlags
    );
    const placedMuseum =
      !placedPowerPlant &&
      placeCanonicalBuildingFlush(
        board,
        layout,
        pathGrid,
        bp.box,
        `${bp.id}_museum`,
        'museum',
        'poke_museum',
        eastBlockX,
        walkY
      );
    if (!placedPowerPlant && !placedMuseum) {
      placeCanonicalBuildingFlush(
        board,
        layout,
        pathGrid,
        bp.box,
        `${bp.id}_monument_tower`,
        'corp_tower',
        'poke_corp_tower',
        eastBlockX,
        walkY
      );
    }
  } else if (bp.streetPattern === 'plaza_ring') {
    placeCanonicalBuildingFlush(
      board,
      layout,
      pathGrid,
      bp.box,
      `${bp.id}_condo_block`,
      'condo',
      'poke_condo_block',
      eastBlockX,
      walkY
    );
    placeCanonicalBuildingFlush(
      board,
      layout,
      pathGrid,
      bp.box,
      `${bp.id}_game_corner`,
      'game_corner',
      'poke_game_corner',
      eastBlockX + CITY_GRID.offset8,
      walkY
    );
  } else {
    const placedTower =
      reserveEastTowerWing &&
      placeCanonicalBuildingFlush(
        board,
        layout,
        pathGrid,
        bp.box,
        `${bp.id}_pokemon_tower`,
        'tower',
        'poke_pokemon_tower',
        x + w - 9,
        walkY
      );
    if (!placedTower) {
      const placedPlantCross = tryPlacePowerPlantOnSouthAvenue(
        board,
        layout,
        pathGrid,
        bp,
        walkY,
        southMinX,
        southMaxX,
        regionalFlags
      );
      if (
        !placedPlantCross &&
        !placeCanonicalBuildingFlush(
          board,
          layout,
          pathGrid,
          bp.box,
          `${bp.id}_dept_store`,
          'dept_store',
          'poke_dept_store',
          eastBlockX,
          walkY
        )
      ) {
        placeCanonicalBuildingFlush(
          board,
          layout,
          pathGrid,
          bp.box,
          `${bp.id}_corp_tower`,
          'corp_tower',
          'poke_corp_tower',
          eastBlockX,
          walkY
        );
      }
    }
  }

  // Pack compact south residential blocks flush along all remaining south avenue frontage
  const southSpecs: CompactBuildingSpec[] = [
    { id: `${bp.id}_south_house_c` as DisplayText, type: 'house', metaId: houseC },
    { id: `${bp.id}_south_house_d` as DisplayText, type: 'house', metaId: houseD },
    { id: `${bp.id}_south_house_a` as DisplayText, type: 'house', metaId: houseA },
    { id: `${bp.id}_south_house_b` as DisplayText, type: 'condo', metaId: houseB },
    {
      id: `${bp.id}_south_house_e` as DisplayText,
      type: 'house',
      metaId: pickFrom(COMPACT_HOUSE_PREFABS, rng)
    }
  ];
  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: southMinX,
    endX: southMaxX + 1,
    streetY: walkY,
    specs: southSpecs,
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) =>
      placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
  });
}

function tryPlacePowerPlantOnSouthAvenue(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  bp: CityParcelBlueprint,
  walkY: number,
  minX: number,
  maxX: number,
  regionalFlags?: RegionalUniqueLandmarkFlags
): boolean {
  if (!regionalFlags || regionalFlags.powerPlantPlaced) return false;
  const plantWidth = 11;
  const startX = Math.max(bp.box.x + 2, minX);
  const limitX = Math.min(bp.box.x + bp.box.w - 2, maxX);
  for (let candX = startX; candX + plantWidth <= limitX + 1; candX++) {
    if (
      placeCanonicalBuildingFlush(
        board,
        layout,
        pathGrid,
        bp.box,
        `${bp.id}_power_plant`,
        'corp_tower',
        'power_plant',
        candX,
        walkY
      )
    ) {
      regionalFlags.powerPlantPlaced = true;
      return true;
    }
  }
  return false;
}

function nextMetropolisArchetype(
  bp: CityParcelBlueprint,
  regionalFlags?: RegionalUniqueLandmarkFlags
): MetropolisArchetype {
  const idx =
    regionalFlags?.metropolisCounter !== undefined
      ? regionalFlags.metropolisCounter++
      : bp.progressionIndex;
  return METROPOLIS_ARCHETYPES[idx % METROPOLIS_ARCHETYPES.length]!;
}

/**
 * Archetype 1 — Celadon Ring: 4-sided cobblestone boulevard ring framing a lively central
 * park/plaza/mid-tier cottage island, surrounded by dense outer blocks & a monumental south wing.
 */
function composeCeladonRingMetropolis(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  rng: () => number,
  regionalFlags?: RegionalUniqueLandmarkFlags,
  urbanPond?: RectBox
): MutableCityLayout {
  const layout = createEmptyCityLayout();
  const { x, y, w, h } = bp.box;
  const spineX = x + (bp.gateways.north ?? bp.gateways.south ?? snapEven(Math.floor(w / 2)));
  const spineY = snapEven(
    Math.max(y + 6, Math.min(y + 8, y + (bp.gateways.east ?? bp.gateways.west ?? 6)))
  );
  const walkY = y + h - 3;

  const { southMinX, southMaxX } = paintBoundedCityRing(
    board,
    layout,
    pathGrid,
    bp,
    spineX,
    spineY,
    walkY,
    urbanPond
  );

  const gymStyle = rng() > 0.65 ? 'gym_gold' : 'gym';
  const houseA = pickFrom(COMPACT_HOUSE_PREFABS, rng);
  const houseB = pickFrom(TALL_HOUSE_PREFABS, rng);
  const houseC = pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const houseD = pickFrom(COMPACT_HOUSE_PREFABS, rng);

  // North boulevard skyline
  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: x + 2,
    endX: x + w - 1,
    streetY: spineY,
    specs: buildMetropolisNorthSpecs(bp, gymStyle, houseA, houseB, rng),
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) =>
      placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
  });

  // South ring wing FIRST so monumental landmark claims its south frontage before mid-city infill
  const monX = Math.max(southMinX + 2, Math.min(southMaxX - 11, x + Math.floor(w / 2) - 5));
  const placedPlant = tryPlacePowerPlantOnSouthAvenue(
    board,
    layout,
    pathGrid,
    bp,
    walkY,
    Math.max(x + 4, southMinX),
    Math.min(x + w - 5, southMaxX),
    regionalFlags
  );
  if (!placedPlant) {
    const monRoll = rng();
    const monMeta =
      monRoll < 0.35 ? 'poke_dept_store' : monRoll < 0.7 ? 'poke_condo_block' : 'poke_corp_tower';
    const monType: UrbanBuildingType =
      monMeta === 'poke_dept_store'
        ? 'dept_store'
        : monMeta === 'poke_condo_block'
          ? 'condo'
          : 'corp_tower';
    placeCanonicalBuildingFlush(
      board,
      layout,
      pathGrid,
      bp.box,
      `${bp.id}_ring_monument`,
      monType,
      monMeta,
      monX,
      walkY
    );
  }

  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: southMinX,
    endX: southMaxX + 1,
    streetY: walkY,
    specs: shuffleDeterministic<CompactBuildingSpec>(
      [
        { id: `${bp.id}_ring_s1` as DisplayText, type: 'house', metaId: houseC },
        { id: `${bp.id}_ring_s2` as DisplayText, type: 'house', metaId: houseD },
        { id: `${bp.id}_ring_s3` as DisplayText, type: 'condo', metaId: houseB },
        { id: `${bp.id}_ring_s4` as DisplayText, type: 'house', metaId: houseA }
      ],
      rng
    ),
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) =>
      placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
  });

  // Authentic GBA Interior City Blocks (Saffron / Celadon heart) + Urban Pond / Fountain Plaza!
  const midY = snapEven(Math.min(walkY - CITY_GRID.offset7, spineY + CITY_GRID.offset8));
  if (urbanPond) {
    dressUrbanPondPark(board, layout, urbanPond);
  }

  const pondOnLeft = urbanPond !== undefined && urbanPond.x < x + Math.floor(w / 2);
  const midRightLimit =
    urbanPond !== undefined && !pondOnLeft ? Math.min(x + w - 4, urbanPond.x - 1) : x + w - 4;
  const midLeftStart =
    urbanPond !== undefined && pondOnLeft ? Math.max(x + 4, urbanPond.x + urbanPond.w + 1) : x + 4;

  // Build genuine interior mid-city blocks outward from spineX on BOTH flanks!
  paintInteriorMidBlockLane({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    anchorX: spineX,
    direction: 'left',
    limitX: midLeftStart,
    streetY: midY,
    specs: [
      { id: `${bp.id}_ring_mid_w1` as DisplayText, type: 'house', metaId: houseC },
      { id: `${bp.id}_ring_mid_w2` as DisplayText, type: 'house', metaId: houseD }
    ]
  });

  const placedEastMid = paintInteriorMidBlockLane({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    anchorX: spineX,
    direction: 'right',
    limitX: midRightLimit,
    streetY: midY,
    specs: [
      { id: `${bp.id}_ring_mid_e1` as DisplayText, type: 'house', metaId: houseA },
      { id: `${bp.id}_ring_mid_e2` as DisplayText, type: 'house', metaId: houseD }
    ]
  });

  // Close West/East ring flanks ONLY where anchored by placed buildings (0 mid-avenue dirt gaps!)
  paintAnchoredRingFlanks(
    board,
    layout,
    pathGrid,
    bp,
    spineX,
    spineY,
    walkY,
    southMinX,
    southMaxX,
    urbanPond
  );

  // Tuck a compact Fountain Plaza or Open-Entry Grove cleanly into remaining central heart if free
  const heartX = placedEastMid === 0 ? spineX + 3 : x + Math.floor(w / 2) - 3;
  if (
    !urbanPond &&
    heartX >= x + 4 &&
    heartX + CITY_GRID.offset7 <= x + w - 4 &&
    spineY + 2 + CITY_GRID.offset6 < walkY - 4
  ) {
    if (rng() > CITY_GRID.fountainHeartProb) {
      composeMetropolisFountainPlaza(board, layout, heartX, spineY + 2);
    } else {
      composeUrbanGrove(board, layout, {
        x: heartX,
        y: spineY + 2,
        w: CITY_GRID.offset7,
        h: CITY_GRID.offset6
      });
    }
  }

  trimDeadEndStreetStubs(board, bp, layout, pathGrid, spineY);
  promoteUrbanStoneAvenues(bp, layout);
  return layout;
}

/**
 * Archetype 2 — Cerulean Staggered Terraces: Split-level asymmetric West/East avenues
 * stepped 4 tiles apart vertically + South monumental avenue -> 3 distinct staggered tiers!
 */
function composeCeruleanStaggeredMetropolis(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  rng: () => number,
  regionalFlags?: RegionalUniqueLandmarkFlags,
  urbanPond?: RectBox
): MutableCityLayout {
  const layout = createEmptyCityLayout();
  const { x, y, w, h } = bp.box;
  const westHigh =
    bp.gateways.east !== undefined && bp.gateways.east >= CITY_GRID.offset9
      ? true
      : bp.gateways.west !== undefined && bp.gateways.west >= CITY_GRID.offset9
        ? false
        : rng() > 0.5;
  const highY = y + 6;
  const midY = y + 10;
  const westY = westHigh ? highY : midY;
  const eastY = westHigh ? midY : highY;
  const walkY = y + h - 3;
  const splitX = snapEven(
    Math.max(
      x + 12,
      Math.min(x + w - 14, x + (bp.gateways.south ?? bp.gateways.north ?? Math.floor(w / 2)))
    )
  );

  // Stepped West/East avenues joined at even-aligned splitX + south avenue
  paintStreetRect(board, layout, pathGrid, x + 2, westY, splitX - (x + 2) + 2, 2);
  paintStreetRect(board, layout, pathGrid, splitX, eastY, x + w - 2 - splitX, 2);
  paintStreetRect(board, layout, pathGrid, splitX, highY, 2, walkY - highY + 2);
  const { minX: southMinX, maxX: southMaxX } = resolveSouthAvenueRange(bp, urbanPond);
  if (southMaxX > southMinX + 4) {
    paintStreetRect(board, layout, pathGrid, southMinX, walkY, southMaxX - southMinX + 1, 2);
  }
  wireSteppedCityGateways(board, layout, pathGrid, bp, splitX, westY, eastY);

  const gymStyle = rng() > 0.65 ? 'gym_gold' : 'gym';
  const houseA = pickFrom(COMPACT_HOUSE_PREFABS, rng);
  const houseB = pickFrom(TALL_HOUSE_PREFABS, rng);
  const houseC = pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const houseD = pickFrom(COMPACT_HOUSE_PREFABS, rng);
  const allTopSpecs = buildMetropolisNorthSpecs(bp, gymStyle, houseA, houseB, rng);

  // Pack West staggered tier first, then pass EVERY unplaced civic/home spec into East tier!
  const placedTopIds = new Set<string>();
  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: x + 2,
    endX: splitX,
    streetY: westY,
    specs: [
      ...allTopSpecs,
      { id: `${bp.id}_w_extra` as DisplayText, type: 'house', metaId: houseD }
    ],
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) => {
      const ok = placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY);
      if (ok) placedTopIds.add(id);
      return ok;
    }
  });
  const remainingTopSpecs = allTopSpecs.filter((s) => !placedTopIds.has(s.id));
  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: splitX + 2,
    endX: x + w - 1,
    streetY: eastY,
    specs: [
      ...remainingTopSpecs,
      { id: `${bp.id}_e_extra` as DisplayText, type: 'house', metaId: houseC },
      { id: `${bp.id}_e_extra2` as DisplayText, type: 'house', metaId: houseA }
    ],
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) =>
      placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
  });

  // Tuck interior mid-block cottages on BOTH highY and lowY flanks BEFORE optional plaza so splitX stays dense!
  const highCourtY = Math.min(walkY - CITY_GRID.offset6, highY + CITY_GRID.offset6);
  const lowCourtY = Math.min(walkY - CITY_GRID.offset6, midY + CITY_GRID.offset6);
  const westCourtY = westHigh ? highCourtY : lowCourtY;
  const eastCourtY = westHigh ? lowCourtY : highCourtY;

  paintInteriorMidBlockLane({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    anchorX: splitX,
    direction: 'left',
    limitX: x + 3,
    streetY: westCourtY,
    specs: [
      { id: `${bp.id}_court_0_a` as DisplayText, type: 'house', metaId: houseA },
      { id: `${bp.id}_court_0_b` as DisplayText, type: 'house', metaId: houseD }
    ]
  });
  paintInteriorMidBlockLane({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    anchorX: splitX,
    direction: 'right',
    limitX: x + w - 3,
    streetY: eastCourtY,
    specs: [
      { id: `${bp.id}_court_1_a` as DisplayText, type: 'house', metaId: houseA },
      { id: `${bp.id}_court_1_b` as DisplayText, type: 'house', metaId: houseD }
    ]
  });

  // Dress urban pond or tuck a Fountain Plaza / Open-Entry Grove into open remaining high-tier space
  if (urbanPond) {
    dressUrbanPondPark(board, layout, urbanPond);
  } else {
    const plazaX = westHigh ? x + 3 : splitX + 3;
    const plazaY = highY + 3;
    if (
      plazaX + CITY_GRID.offset7 <= x + w - 2 &&
      plazaY + CITY_GRID.offset6 <= walkY - 4 &&
      board.canClaim(plazaX, plazaY, CITY_GRID.offset7, CITY_GRID.offset6, CITY_FENCE_ALLOWED)
    ) {
      if (rng() > CITY_GRID.staggerPlazaProb) {
        composeMetropolisFountainPlaza(board, layout, plazaX, plazaY);
      } else {
        composeUrbanGrove(board, layout, {
          x: plazaX,
          y: plazaY,
          w: CITY_GRID.offset7,
          h: CITY_GRID.offset6
        });
      }
    }
  }

  // South monumental tier: place Power Plant if still unplaced, otherwise pack landmark + houses tightly
  const placedPlant = tryPlacePowerPlantOnSouthAvenue(
    board,
    layout,
    pathGrid,
    bp,
    walkY,
    southMinX,
    southMaxX,
    regionalFlags
  );
  const useGameCorner = urbanPond !== undefined || rng() > 0.45;
  const southLandmarkSpec: readonly CompactBuildingSpec[] = placedPlant
    ? []
    : [
        {
          id: `${bp.id}_stagger_landmark` as DisplayText,
          type: useGameCorner ? 'game_corner' : 'corp_tower',
          metaId: useGameCorner ? 'poke_game_corner' : 'poke_corp_tower'
        }
      ];

  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: southMinX,
    endX: southMaxX + 1,
    streetY: walkY,
    specs: [
      ...southLandmarkSpec,
      { id: `${bp.id}_st_s1` as DisplayText, type: 'house', metaId: houseD },
      { id: `${bp.id}_st_s2` as DisplayText, type: 'house', metaId: houseA },
      ...shuffleDeterministic<CompactBuildingSpec>(
        [
          { id: `${bp.id}_st_s3` as DisplayText, type: 'house', metaId: houseC },
          { id: `${bp.id}_st_s4` as DisplayText, type: 'condo', metaId: houseB },
          {
            id: `${bp.id}_st_s5` as DisplayText,
            type: 'house',
            metaId: pickFrom(COMPACT_HOUSE_PREFABS, rng)
          }
        ],
        rng
      )
    ],
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) =>
      placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
  });

  trimDeadEndStreetStubs(board, bp, layout, pathGrid, highY);
  promoteUrbanStoneAvenues(bp, layout);
  return layout;
}

function composeMetropolisCity(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  rng: () => number,
  regionalFlags?: RegionalUniqueLandmarkFlags,
  urbanPond?: RectBox
): MutableCityLayout {
  const { x, y, w } = bp.box;
  if (w >= CITY_GRID.minMetropolisLargeW && bp.box.h >= 24) {
    const archetype = nextMetropolisArchetype(bp, regionalFlags);
    if (archetype === 'celadon_ring') {
      return composeCeladonRingMetropolis(board, bp, pathGrid, rng, regionalFlags, urbanPond);
    }
    if (archetype === 'cerulean_staggered') {
      return composeCeruleanStaggeredMetropolis(board, bp, pathGrid, rng, regionalFlags, urbanPond);
    }
  }

  const layout = createEmptyCityLayout();
  const spineX = x + (bp.gateways.north ?? bp.gateways.south ?? 8);
  const spineY = y + (bp.gateways.east ?? bp.gateways.west ?? 8);
  const mainAvenueH = 2;

  const reserveEastTowerWing =
    w >= CITY_GRID.minMetropolisLargeW &&
    bp.box.h >= 24 &&
    bp.gateways.east === undefined &&
    bp.streetPattern === 'cross' &&
    bp.progressionIndex % 2 === 1;

  // Main horizontal boulevard (3 tiles tall in grand Metropolises) + all declared gateways wired cleanly
  paintStreetRect(
    board,
    layout,
    pathGrid,
    x + 2,
    spineY,
    reserveEastTowerWing ? w - CITY_GRID.offset12 : w - 4,
    mainAvenueH
  );
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);

  const gymStyle = rng() > 0.65 ? 'gym_gold' : 'gym';
  const houseA = pickFrom(COMPACT_HOUSE_PREFABS, rng);
  const houseB = pickFrom(TALL_HOUSE_PREFABS, rng);

  // North district: compact Game Freak block packing flush onto spineY (1-tile spacing, 0 driveway stems)
  const northSpecs = buildMetropolisNorthSpecs(bp, gymStyle, houseA, houseB, rng);
  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: x + 2,
    endX: reserveEastTowerWing ? x + w - 10 : x + w - 1,
    streetY: spineY,
    specs: northSpecs,
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) =>
      placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
  });

  // South district centerpiece: Fountain Plaza, Viridian Urban Grove, or Closed Flower Garden + Pond Park
  const pondOnLeft = urbanPond !== undefined && urbanPond.x < x + Math.floor(w / 2);
  const plazaOnRight = urbanPond !== undefined ? pondOnLeft : spineX <= x + 10;
  const plazaX = plazaOnRight ? Math.max(spineX + 3, x + 11) : x + 2;
  const plazaY = spineY + mainAvenueH;
  composeMetropolisSouthCenterpiece(board, layout, bp, plazaX, plazaY, rng(), urbanPond);

  const southSpineX = x + (bp.gateways.south ?? bp.gateways.north ?? 10);
  if (w < CITY_GRID.minMetropolisLargeW || bp.box.h < 24) {
    // Compact 128x128 Metropolis south residential blocks flush onto secondary lane
    const walkY = plazaY + 5;
    if (plazaOnRight) {
      paintStreetRect(board, layout, pathGrid, x + 2, walkY - 1, spineX - (x + 2) + 2, 2);
      placeCanonicalBuildingFlush(
        board,
        layout,
        pathGrid,
        bp.box,
        `${bp.id}_house_a`,
        'house',
        houseA,
        x + 3,
        walkY - 1
      );
      const sideStreetX = plazaX + CITY_GRID.offset7;
      if (sideStreetX + CITY_GRID.offset6 <= x + w) {
        paintStreetRect(
          board,
          layout,
          pathGrid,
          sideStreetX,
          spineY + 2,
          2,
          walkY - (spineY + 2) + 2
        );
        paintStreetRect(board, layout, pathGrid, sideStreetX, walkY, x + w - 2 - sideStreetX, 2);
        placeCanonicalBuildingFlush(
          board,
          layout,
          pathGrid,
          bp.box,
          `${bp.id}_house_b`,
          'condo',
          houseB,
          sideStreetX + 2,
          walkY
        );
      }
    } else {
      const rightStartX = Math.max(southSpineX + 3, x + CITY_GRID.offset15);
      paintStreetRect(
        board,
        layout,
        pathGrid,
        southSpineX,
        spineY + 2,
        2,
        walkY - (spineY + 2) + 2
      );
      paintStreetRect(board, layout, pathGrid, southSpineX, walkY, x + w - 2 - southSpineX, 2);
      if (rightStartX + 4 <= x + w - 1) {
        placeCanonicalBuildingFlush(
          board,
          layout,
          pathGrid,
          bp.box,
          `${bp.id}_house_a`,
          'house',
          houseA,
          rightStartX,
          walkY
        );
      }
      if (southSpineX - (plazaX + CITY_GRID.offset7) >= 5) {
        placeCanonicalBuildingFlush(
          board,
          layout,
          pathGrid,
          bp.box,
          `${bp.id}_house_b`,
          'condo',
          houseB,
          plazaX + CITY_GRID.offset8,
          walkY
        );
      }
    }
  } else {
    composeMetropolisLargeSouthDistrict({
      board,
      layout,
      pathGrid,
      bp,
      spineY,
      southSpineX,
      plazaOnRight,
      plazaX,
      reserveEastTowerWing,
      houseA,
      houseB,
      rng,
      regionalFlags,
      urbanPond
    });

    // Mid-block GBA interior residential lanes outward from southSpineX (after south monument claims!)
    const walkY = y + bp.box.h - 3;
    const minMidY = spineY + mainAvenueH + 4;
    const maxMidY = walkY - 6;
    const midLaneY = Math.min(maxMidY, Math.max(minMidY, snapEven(minMidY)));
    if (midLaneY >= minMidY && midLaneY <= maxMidY) {
      const rightLimit = reserveEastTowerWing ? x + w - 10 : x + w - 3;
      const dirs: readonly (readonly ['left' | 'right', number])[] = plazaOnRight
        ? [
            ['left', x + 3],
            ['right', rightLimit]
          ]
        : [
            ['right', rightLimit],
            ['left', x + 3]
          ];
      for (const [fIdx, [dir, limX]] of dirs.entries()) {
        paintInteriorMidBlockLane({
          board,
          layout,
          pathGrid,
          cityBox: bp.box,
          anchorX: southSpineX,
          direction: dir,
          limitX: limX,
          streetY: midLaneY,
          specs: [
            {
              id: `${bp.id}_mid_cottage_${fIdx}_a` as DisplayText,
              type: 'house',
              metaId: pickFrom(COMPACT_HOUSE_PREFABS, rng)
            },
            {
              id: `${bp.id}_mid_cottage_${fIdx}_b` as DisplayText,
              type: 'house',
              metaId: pickFrom(COMPACT_HOUSE_PREFABS, rng)
            }
          ]
        });
      }
    }
  }

  placeUrbanProp(
    board,
    layout,
    'signpost',
    'poke_signpost_wood.png',
    spineX - 1,
    spineY + mainAvenueH,
    1,
    1,
    0
  );

  trimDeadEndStreetStubs(board, bp, layout, pathGrid, spineY);
  promoteUrbanStoneAvenues(bp, layout);
  return layout;
}

function buildGardenNorthSpecs(
  bp: CityParcelBlueprint,
  houseA: string,
  houseB: string,
  rng: () => number
): CompactBuildingSpec[] {
  const core: CompactBuildingSpec[] = [
    { id: `${bp.id}_pc` as DisplayText, type: 'pokecenter', metaId: 'pokecenter' },
    {
      id: `${bp.id}_secondary` as DisplayText,
      type: bp.hasGym ? 'gym' : 'pokemart',
      metaId: bp.hasGym ? 'gym' : 'pokemart'
    }
  ];

  if (bp.box.w >= CITY_GRID.minLargeTownW && bp.box.h >= CITY_GRID.minGardenTallH) {
    const isDirtTown = bp.poiType === 'town';
    const eastLandmarkMeta = isDirtTown
      ? 'poke_daycare'
      : bp.progressionIndex % 3 === 0
        ? 'poke_bike_shop'
        : bp.progressionIndex % 3 === 1
          ? 'poke_dojo'
          : 'poke_fan_club';
    const eastLandmarkType: UrbanBuildingType = isDirtTown
      ? 'daycare'
      : bp.progressionIndex % 3 === 0
        ? 'bike_shop'
        : bp.progressionIndex % 3 === 1
          ? 'dojo'
          : 'fan_club';
    core.push({
      id: `${bp.id}_east_landmark` as DisplayText,
      type: eastLandmarkType,
      metaId: eastLandmarkMeta
    });
  }

  return [
    ...shuffleDeterministic(core, rng),
    ...shuffleDeterministic<CompactBuildingSpec>(
      [
        { id: `${bp.id}_house_a` as DisplayText, type: 'house', metaId: houseA },
        { id: `${bp.id}_house_b` as DisplayText, type: 'house', metaId: houseB }
      ],
      rng
    )
  ];
}

function nextTownArchetype(
  bp: CityParcelBlueprint,
  regionalFlags?: RegionalUniqueLandmarkFlags
): TownArchetype {
  const idx =
    regionalFlags?.townCounter !== undefined ? regionalFlags.townCounter++ : bp.progressionIndex;
  return TOWN_ARCHETYPES[idx % TOWN_ARCHETYPES.length]!;
}

function packShuffledSouthCottages(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  bp: CityParcelBlueprint,
  prefix: string,
  southMinX: number,
  southMaxX: number,
  southWalkY: number,
  houses: readonly [string, string, string, string],
  rng: () => number
): void {
  const [houseC, houseD, houseB, houseA] = houses;
  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: southMinX,
    endX: southMaxX + 1,
    streetY: southWalkY,
    specs: shuffleDeterministic<CompactBuildingSpec>(
      [
        { id: `${bp.id}_${prefix}_a` as DisplayText, type: 'house', metaId: houseC },
        { id: `${bp.id}_${prefix}_b` as DisplayText, type: 'house', metaId: houseD },
        { id: `${bp.id}_${prefix}_c` as DisplayText, type: 'house', metaId: houseB },
        { id: `${bp.id}_${prefix}_d` as DisplayText, type: 'house', metaId: houseA }
      ],
      rng
    ),
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) =>
      placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
  });
}

/**
 * Town Archetype 2 — Stepped Terrace Town: Split-level asymmetric West/East lanes
 * offset 3 tiles vertically + south cottage terrace (3 staggered tiers, zero grid mold).
 */
function composeSteppedTerraceTown(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  rng: () => number,
  urbanPond?: RectBox
): MutableCityLayout {
  const layout = createEmptyCityLayout();
  const { x, y, w, h } = bp.box;
  const westHigh =
    bp.gateways.east !== undefined && bp.gateways.east >= CITY_GRID.offset9
      ? true
      : bp.gateways.west !== undefined && bp.gateways.west >= CITY_GRID.offset9
        ? false
        : rng() > 0.5;
  const highY = y + 6;
  const lowY = y + 10;
  const westY = westHigh ? highY : lowY;
  const eastY = westHigh ? lowY : highY;
  const splitX = snapEven(
    Math.max(
      x + 10,
      Math.min(x + w - 12, x + (bp.gateways.south ?? bp.gateways.north ?? Math.floor(w / 2)))
    )
  );
  const southWalkY = y + h - 3;

  paintStreetRect(board, layout, pathGrid, x + 2, westY, splitX - (x + 2) + 2, 2);
  paintStreetRect(board, layout, pathGrid, splitX, eastY, x + w - 2 - splitX, 2);
  paintStreetRect(board, layout, pathGrid, splitX, highY, 2, southWalkY - highY + 2);
  const { minX: southMinX, maxX: southMaxX } = resolveSouthAvenueRange(bp, urbanPond);
  if (southMaxX > southMinX + 4) {
    paintStreetRect(board, layout, pathGrid, southMinX, southWalkY, southMaxX - southMinX + 1, 2);
  }
  wireSteppedCityGateways(board, layout, pathGrid, bp, splitX, westY, eastY);

  const houseA = pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const houseB = pickFrom(COMPACT_HOUSE_PREFABS, rng);
  const houseC = pickFrom(TALL_HOUSE_PREFABS, rng);
  const houseD = pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const topSpecs = buildGardenNorthSpecs(bp, houseA, houseB, rng);
  const placedTopIds = new Set<string>();

  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: x + 2,
    endX: splitX,
    streetY: westY,
    specs: topSpecs,
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) => {
      const ok = placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY);
      if (ok) placedTopIds.add(id);
      return ok;
    }
  });
  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: splitX + 2,
    endX: x + w - 1,
    streetY: eastY,
    specs: topSpecs.filter((s) => !placedTopIds.has(s.id)),
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) =>
      placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
  });

  packShuffledSouthCottages(
    board,
    layout,
    pathGrid,
    bp,
    'st_south',
    southMinX,
    southMaxX,
    southWalkY,
    [houseC, houseD, houseB, houseA],
    rng
  );

  if (urbanPond) {
    dressUrbanPondPark(board, layout, urbanPond);
  } else {
    const groveX = westHigh ? x + 2 : splitX + 3;
    const groveY = highY + 3;
    if (
      !composeUrbanGrove(board, layout, {
        x: groveX,
        y: groveY,
        w: CITY_GRID.offset7,
        h: CITY_GRID.offset6
      })
    ) {
      placeWhiteFenceGarden(board, layout, groveX, groveY, CITY_GRID.offset7, 4, true);
    }
  }

  // On tall Stepped Terrace towns (southWalkY - highY >= 13), add interior mid-block cottage(s) outward from splitX
  if (southWalkY - highY >= CITY_GRID.offset13) {
    const highMidY = Math.min(southWalkY - CITY_GRID.offset6, highY + CITY_GRID.offset6);
    const lowMidY = Math.min(southWalkY - CITY_GRID.offset6, lowY + CITY_GRID.offset6);
    paintInteriorMidBlockLane({
      board,
      layout,
      pathGrid,
      cityBox: bp.box,
      anchorX: splitX,
      direction: 'left',
      limitX: x + 3,
      streetY: westHigh ? highMidY : lowMidY,
      specs: [
        {
          id: `${bp.id}_st_mid_0` as DisplayText,
          type: 'house',
          metaId: pickFrom(COMPACT_HOUSE_PREFABS, rng)
        }
      ]
    });
    paintInteriorMidBlockLane({
      board,
      layout,
      pathGrid,
      cityBox: bp.box,
      anchorX: splitX,
      direction: 'right',
      limitX: x + w - 3,
      streetY: westHigh ? lowMidY : highMidY,
      specs: [
        {
          id: `${bp.id}_st_mid_1` as DisplayText,
          type: 'house',
          metaId: pickFrom(COMPACT_HOUSE_PREFABS, rng)
        }
      ]
    });
  }

  placeUrbanProp(
    board,
    layout,
    'signpost',
    'poke_signpost_wood.png',
    splitX - 1,
    lowY + 2,
    1,
    1,
    0
  );
  trimDeadEndStreetStubs(board, bp, layout, pathGrid, highY);
  promoteUrbanStoneAvenues(bp, layout);
  return layout;
}

function populateGardenNorthRowAndPond(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  bp: CityParcelBlueprint,
  spineY: number,
  houseA: string,
  houseB: string,
  rng: () => number,
  urbanPond?: RectBox
): void {
  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: bp.box.x + 2,
    endX: bp.box.x + bp.box.w - 1,
    streetY: spineY,
    specs: buildGardenNorthSpecs(bp, houseA, houseB, rng),
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) =>
      placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
  });

  if (urbanPond) {
    dressUrbanPondPark(board, layout, urbanPond);
  }
}

/**
 * Town Archetype 3 — Village Green Loop: 4-sided compact perimeter lane wrapping a lush
 * central Village Green (fenced pine grove or flower garden + benches + lamps).
 */
function composeVillageGreenLoopTown(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  rng: () => number,
  urbanPond?: RectBox
): MutableCityLayout {
  const layout = createEmptyCityLayout();
  const { x, y, w, h } = bp.box;
  const spineX = x + (bp.gateways.south ?? bp.gateways.north ?? snapEven(Math.floor(w / 2)));
  const spineY = snapEven(
    Math.max(
      y + CITY_GRID.offset6,
      Math.min(
        y + CITY_GRID.offset8,
        y + (bp.gateways.east ?? bp.gateways.west ?? CITY_GRID.offset6)
      )
    )
  );
  const southWalkY = y + h - 3;

  const { southMinX, southMaxX } = paintBoundedCityRing(
    board,
    layout,
    pathGrid,
    bp,
    spineX,
    spineY,
    southWalkY,
    urbanPond
  );

  const houseA = pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const houseB = pickFrom(COMPACT_HOUSE_PREFABS, rng);
  const houseC = pickFrom(TALL_HOUSE_PREFABS, rng);
  const houseD = pickFrom(MEDIUM_HOUSE_PREFABS, rng);

  populateGardenNorthRowAndPond(
    board,
    layout,
    pathGrid,
    bp,
    spineY,
    houseA,
    houseB,
    rng,
    urbanPond
  );

  packShuffledSouthCottages(
    board,
    layout,
    pathGrid,
    bp,
    'vg_south',
    southMinX,
    southMaxX,
    southWalkY,
    [houseC, houseD, houseB, houseA],
    rng
  );

  // Authentic GBA interior residential blocks + open-entry Village Green (never a hollow pasture!)
  const pondOnLeft = urbanPond !== undefined && urbanPond.x < x + Math.floor(w / 2);
  const midLeftStart =
    urbanPond !== undefined && pondOnLeft ? Math.max(x + 4, urbanPond.x + urbanPond.w + 1) : x + 4;
  const midRightLimit =
    urbanPond !== undefined && !pondOnLeft ? Math.min(x + w - 4, urbanPond.x - 1) : x + w - 4;

  if (southWalkY - spineY >= CITY_GRID.offset13) {
    const midY = Math.min(southWalkY - CITY_GRID.offset6, spineY + CITY_GRID.offset8);
    paintInteriorMidBlockLane({
      board,
      layout,
      pathGrid,
      cityBox: bp.box,
      anchorX: spineX,
      direction: 'left',
      limitX: midLeftStart,
      streetY: midY,
      specs: [
        { id: `${bp.id}_vg_mid_w1` as DisplayText, type: 'house', metaId: houseB },
        { id: `${bp.id}_vg_mid_w2` as DisplayText, type: 'house', metaId: houseD }
      ]
    });
    paintInteriorMidBlockLane({
      board,
      layout,
      pathGrid,
      cityBox: bp.box,
      anchorX: spineX,
      direction: 'right',
      limitX: midRightLimit,
      streetY: midY,
      specs: [
        { id: `${bp.id}_vg_mid_e1` as DisplayText, type: 'house', metaId: houseA },
        { id: `${bp.id}_vg_mid_e2` as DisplayText, type: 'house', metaId: houseB }
      ]
    });
  }

  paintAnchoredRingFlanks(
    board,
    layout,
    pathGrid,
    bp,
    spineX,
    spineY,
    southWalkY,
    southMinX,
    southMaxX,
    urbanPond
  );

  // Tuck the open-entry Village Green grove or Fountain Plaza into remaining central heart if free
  const greenX = x + Math.max(5, Math.floor((w - CITY_GRID.offset7) / 2));
  const greenY = spineY + 3;
  if (
    bp.poiType === 'city' &&
    rng() > CITY_GRID.fountainHeartProb &&
    greenY + CITY_GRID.offset6 <= southWalkY - 4
  ) {
    composeMetropolisFountainPlaza(board, layout, greenX, greenY);
  } else if (
    !composeUrbanGrove(board, layout, {
      x: greenX,
      y: greenY,
      w: CITY_GRID.offset7,
      h: CITY_GRID.offset6
    })
  ) {
    placeWhiteFenceGarden(board, layout, greenX, greenY, CITY_GRID.offset7, 4, true);
  }

  trimDeadEndStreetStubs(board, bp, layout, pathGrid, spineY);
  promoteUrbanStoneAvenues(bp, layout);
  return layout;
}

function composeGardenTown(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  rng: () => number,
  urbanPond?: RectBox,
  regionalFlags?: RegionalUniqueLandmarkFlags
): MutableCityLayout {
  const { x, y, w, h } = bp.box;
  if (w >= CITY_GRID.minGrandAvenueW && h >= CITY_GRID.minGardenTallH) {
    const archetype = nextTownArchetype(bp, regionalFlags);
    if (archetype === 'stepped_terrace_town') {
      return composeSteppedTerraceTown(board, bp, pathGrid, rng, urbanPond);
    }
    if (archetype === 'village_green_loop') {
      return composeVillageGreenLoopTown(board, bp, pathGrid, rng, urbanPond);
    }
  }

  const layout = createEmptyCityLayout();
  const spineX = x + (bp.gateways.south ?? bp.gateways.north ?? CITY_GRID.offset8);
  const spineY = y + (bp.gateways.east ?? bp.gateways.west ?? CITY_GRID.offset7);

  paintStreetRect(board, layout, pathGrid, x + 2, spineY, w - 4, 2);
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);

  const houseA = pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const houseB = pickFrom(COMPACT_HOUSE_PREFABS, rng);

  // North district: compact flush row along spineY + urban pond dressing
  populateGardenNorthRowAndPond(
    board,
    layout,
    pathGrid,
    bp,
    spineY,
    houseA,
    houseB,
    rng,
    urbanPond
  );

  // South lawn: Viridian-style fenced urban pine grove OR open-entry white-picket flower garden
  // Strictly stay above southWalkY when a south avenue is planned so fences never slice the south road!
  const hasSouthDistrict = w >= CITY_GRID.minLargeTownW && h >= CITY_GRID.minGardenTallH;
  const plannedSouthY = bp.streetPattern === 'stepped_l' ? y + h - 4 : y + h - 3;
  const maxGardenEndY = hasSouthDistrict ? plannedSouthY - 1 : y + h - 1;
  const pondOnLeft = urbanPond !== undefined && urbanPond.x < x + Math.floor(w / 2);
  const gardenOnRight = urbanPond !== undefined ? pondOnLeft : spineX < x + 10;
  const gardenX = gardenOnRight ? x + 11 : x + 2;
  const availGardenH = maxGardenEndY - (spineY + 3);
  const gardenH = Math.min(4, availGardenH);
  const placedGrove =
    h >= CITY_GRID.minGardenTallH &&
    availGardenH >= CITY_GRID.offset6 &&
    rng() < 0.55 &&
    composeUrbanGrove(board, layout, {
      x: gardenX,
      y: spineY + 3,
      w: CITY_GRID.offset7,
      h: CITY_GRID.offset6
    });
  if (!placedGrove && gardenH >= 3) {
    placeWhiteFenceGarden(board, layout, gardenX, spineY + 3, CITY_GRID.offset7, gardenH, true);
  }

  const nookX = gardenOnRight ? x + 3 : x + CITY_GRID.offset14;
  placeUrbanProp(board, layout, 'bench', 'poke_bench.png', nookX, spineY + 2, 2, 1, 0);
  placeUrbanProp(
    board,
    layout,
    'signpost',
    'poke_signpost_wood.png',
    spineX - 1,
    spineY + 2,
    1,
    1,
    0
  );

  // On GBA-scale Garden/Gym Towns (w >= 30, h >= 20), vary south street silhouette & pack flush homes!
  if (w >= CITY_GRID.minLargeTownW && h >= CITY_GRID.minGardenTallH) {
    const houseC = pickFrom(TALL_HOUSE_PREFABS, rng);
    const houseD = pickFrom(MEDIUM_HOUSE_PREFABS, rng);
    const isDirtTown = bp.poiType === 'town';
    const southWalkY = bp.streetPattern === 'stepped_l' ? y + h - 4 : y + h - 3;
    const { minX: southMinX, maxX: southMaxX } = resolveSouthAvenueRange(bp, urbanPond);

    paintStreetRect(board, layout, pathGrid, spineX, spineY + 2, 2, southWalkY - (spineY + 2) + 2);

    let laneStartX = southMinX;
    let laneEndX = southMaxX;
    if (w < CITY_GRID.minMetropolisLargeW) {
      if (bp.streetPattern === 't_junction') {
        laneStartX = Math.max(southMinX, spineX);
      } else if (bp.streetPattern === 'stepped_l') {
        laneEndX = Math.min(southMaxX, spineX + 1);
        placeWhiteFenceGarden(
          board,
          layout,
          x + w - CITY_GRID.offset11,
          spineY + 4,
          CITY_GRID.offset7,
          4,
          true
        );
      } else {
        laneStartX = Math.max(southMinX, spineX - 4);
        laneEndX = Math.min(southMaxX, spineX + 10);
      }
    }

    if (laneEndX > laneStartX + 3) {
      paintStreetRect(
        board,
        layout,
        pathGrid,
        laneStartX,
        southWalkY,
        laneEndX - laneStartX + 1,
        2
      );
      const southSpecs: CompactBuildingSpec[] = [
        {
          id: `${bp.id}_south_home_a` as DisplayText,
          type: isDirtTown && bp.streetPattern === 'stepped_l' ? 'daycare' : 'house',
          metaId: isDirtTown && bp.streetPattern === 'stepped_l' ? 'poke_daycare' : houseD
        },
        { id: `${bp.id}_south_home_b` as DisplayText, type: 'house', metaId: houseB },
        { id: `${bp.id}_south_home_c` as DisplayText, type: 'house', metaId: houseC },
        { id: `${bp.id}_south_home_d` as DisplayText, type: 'house', metaId: houseA }
      ];
      packCompactBuildingRow({
        board,
        layout,
        pathGrid,
        cityBox: bp.box,
        startX: laneStartX,
        endX: laneEndX + 1,
        streetY: southWalkY,
        specs: southSpecs,
        rng,
        placeBuilding: (id, type, metaId, bx, by, streetY) =>
          placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
      });
    }

    // On tall Garden/Gym Cities (southWalkY - spineY >= 12), add interior mid-block cottage(s) outward from spineX
    if (southWalkY - spineY >= CITY_GRID.offset12) {
      const midY = Math.min(southWalkY - CITY_GRID.offset6, spineY + CITY_GRID.offset7);
      paintInteriorMidBlockLane({
        board,
        layout,
        pathGrid,
        cityBox: bp.box,
        anchorX: spineX,
        direction: 'left',
        limitX: x + 3,
        streetY: midY,
        specs: [{ id: `${bp.id}_gt_mid_w` as DisplayText, type: 'house', metaId: houseB }]
      });
      paintInteriorMidBlockLane({
        board,
        layout,
        pathGrid,
        cityBox: bp.box,
        anchorX: spineX,
        direction: 'right',
        limitX: x + w - 3,
        streetY: midY,
        specs: [{ id: `${bp.id}_gt_mid_e` as DisplayText, type: 'house', metaId: houseD }]
      });
    }

    if (bp.streetPattern === 'cross') {
      placeUrbanProp(
        board,
        layout,
        'lamp',
        'poke_street_lamp.png',
        spineX - 1,
        southWalkY - 1,
        1,
        1,
        2
      );
      placeUrbanProp(
        board,
        layout,
        'lamp',
        'poke_street_lamp_left.png',
        spineX + 2,
        southWalkY - 1,
        1,
        1,
        2
      );
    }
  }

  // Optional crisp urban pine accent placed AFTER all street paving so trunks never clip terrace lanes
  if (h >= CITY_GRID.offset16) {
    const pineX = gardenOnRight ? x + 2 : x + w - 4;
    const pineY = y + h - 3;
    tryPlaceUrbanTree(board, layout, pineX, pineY, 'pine');
  }

  trimDeadEndStreetStubs(board, bp, layout, pathGrid, spineY);
  promoteUrbanStoneAvenues(bp, layout);
  return layout;
}

function composeHarborCity(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  portDockOrigin: { readonly x: number; readonly y: number },
  rng: () => number
): MutableCityLayout {
  const layout = createEmptyCityLayout();
  const { x, y, w } = bp.box;
  const spineX = portDockOrigin.x + 2;
  const spineY = y + 6;

  // Main horizontal avenue + unbroken vertical Harbor Promenade ALL THE WAY to the covered port roof!
  paintStreetRect(board, layout, pathGrid, x + 2, spineY, w - 4, 2);
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);
  // Extend dirt promenade down into the 3-tile-wide Vermilion port dock archway (gx+2..gx+4, gy+3) — ZERO grass gap!
  paintStreetRect(board, layout, pathGrid, spineX, spineY, 2, portDockOrigin.y + 4 - spineY);
  paintStreetRect(
    board,
    layout,
    pathGrid,
    spineX,
    Math.max(spineY, portDockOrigin.y - 2),
    3,
    portDockOrigin.y + 4 - Math.max(spineY, portDockOrigin.y - 2)
  );

  const coastalHouse = pickFrom(COASTAL_HOUSE_PREFABS, rng);
  const coastalHouseAlt = pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const gymOrHouse = bp.hasGym ? 'gym' : pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const gymOrHouseType: UrbanBuildingType = bp.hasGym ? 'gym' : 'house';

  // North harbor district packed flush along spineY
  const northSpecs: CompactBuildingSpec[] = [
    { id: `${bp.id}_pc` as DisplayText, type: 'pokecenter', metaId: 'pokecenter' },
    ...(w >= CITY_GRID.minLargeTownW
      ? [
          {
            id: `${bp.id}_harbor_fan_club` as DisplayText,
            type: 'fan_club' as const,
            metaId: 'poke_fan_club'
          }
        ]
      : []),
    { id: `${bp.id}_ne` as DisplayText, type: gymOrHouseType, metaId: gymOrHouse },
    { id: `${bp.id}_north_cottage` as DisplayText, type: 'house', metaId: coastalHouseAlt }
  ];
  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: x + 2,
    endX: x + w - 1,
    streetY: spineY,
    specs: northSpecs,
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) =>
      placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
  });

  // South harbor promenade district packed flush along y + 13
  const southWalkY = y + CITY_GRID.offset13;
  paintStreetRect(board, layout, pathGrid, x + 2, southWalkY, w - 4, 2);
  const southSpecs: CompactBuildingSpec[] = [
    { id: `${bp.id}_ranch` as DisplayText, type: 'house', metaId: coastalHouse },
    { id: `${bp.id}_mart` as DisplayText, type: 'pokemart', metaId: 'pokemart' },
    ...(w >= CITY_GRID.minLargeTownW
      ? [
          {
            id: `${bp.id}_harbor_cottage_s` as DisplayText,
            type: 'condo' as const,
            metaId: 'house_celadon_condo'
          },
          {
            id: `${bp.id}_harbor_cottage_s2` as DisplayText,
            type: 'house' as const,
            metaId: pickFrom(COMPACT_HOUSE_PREFABS, rng)
          }
        ]
      : [])
  ];
  packCompactBuildingRow({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    startX: x + 2,
    endX: x + w - 1,
    streetY: southWalkY,
    specs: southSpecs,
    rng,
    placeBuilding: (id, type, metaId, bx, by, streetY) =>
      placeCanonicalBuilding(board, layout, pathGrid, id, type, metaId, bx, by, streetY)
  });

  // Harbormaster / Port Ticket Cottage along the lower Harbor Promenade (anchors cobblestone to the dock!)
  const dockLaneY = Math.min(bp.box.y + bp.box.h - 3, portDockOrigin.y - 1);
  if (dockLaneY >= southWalkY + CITY_GRID.offset6) {
    const placedEastOffice = paintInteriorMidBlockLane({
      board,
      layout,
      pathGrid,
      cityBox: bp.box,
      anchorX: spineX + 1,
      direction: 'right',
      limitX: x + w - 3,
      streetY: dockLaneY,
      specs: [
        {
          id: `${bp.id}_harbormaster` as DisplayText,
          type: 'house',
          metaId: 'house_gray_small'
        }
      ]
    });
    if (placedEastOffice === 0) {
      paintInteriorMidBlockLane({
        board,
        layout,
        pathGrid,
        cityBox: bp.box,
        anchorX: spineX,
        direction: 'left',
        limitX: x + 3,
        streetY: dockLaneY,
        specs: [
          {
            id: `${bp.id}_harbormaster` as DisplayText,
            type: 'house',
            metaId: 'house_gray_small'
          }
        ]
      });
    }
  }

  // Harbor Cargo Market props cleanly on open harbor esplanade flanks (zero building overlap!)
  placeUrbanProp(
    board,
    layout,
    'crates',
    'poke_crate_wood_single.png',
    spineX - 4,
    portDockOrigin.y - 1,
    1,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'crates',
    'poke_crate_wood_single.png',
    spineX - 3,
    portDockOrigin.y - 1,
    1,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'bench',
    'poke_bench.png',
    spineX - 5,
    y + CITY_GRID.offset15,
    2,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'signpost',
    'poke_signpost_wood.png',
    spineX - 1,
    spineY + 2,
    1,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'lamp',
    'poke_street_lamp_left.png',
    spineX + 2,
    y + CITY_GRID.offset12,
    1,
    1,
    2
  );
  placeUrbanProp(
    board,
    layout,
    'lamp',
    'poke_street_lamp.png',
    spineX - 1,
    portDockOrigin.y - 1,
    1,
    1,
    2
  );
  placeUrbanProp(
    board,
    layout,
    'lamp',
    'poke_street_lamp_left.png',
    spineX + 3,
    portDockOrigin.y - 1,
    1,
    1,
    2
  );

  if (w >= CITY_GRID.minLargeTownW) {
    placeWhiteFenceGarden(board, layout, x + 2, y + CITY_GRID.offset16, CITY_GRID.offset6, 4, true);
  }

  trimDeadEndStreetStubs(board, bp, layout, pathGrid, spineY);
  promoteUrbanStoneAvenues(bp, layout);
  return layout;
}

function composeLeagueSanctuary(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][]
): MutableCityLayout {
  const layout = createEmptyCityLayout();
  const { x, y, w, h } = bp.box;

  const promoteCourtyardStreetsToPlaza = (): void => {
    for (const s of layout.streets) {
      if (s.x >= x + 2 && s.x < x + w - 2 && s.y >= y + 2 && s.y < y + h - 2) {
        const key = `${s.x}_${s.y}`;
        if (!layout.plazaKeys.has(key)) {
          layout.plazaKeys.add(key);
          layout.plazas.push({ x: s.x, y: s.y });
        }
      }
    }
  };

  if (bp.gateways.north !== undefined) {
    // North-approached League Sanctuary: route the north entrance cleanly along the top & west flank
    // around the 12x8 Pokémon League Palace down into its front ceremonial plaza (NEVER slicing the palace!)
    const ngX = x + bp.gateways.north;
    const flankX = x + 2;
    const palaceX = Math.max(x + 6, Math.min(x + w - 13, x + Math.floor((w - 12) / 2)));
    const palaceY = y + 3;
    const frontY = palaceY + 8; // y + 11
    const promY = Math.min(y + h - 3, frontY + 2); // y + 13

    // Collector road along top edge from north gateway to west ceremonial avenue -> south to front promenade
    const minTopX = Math.min(flankX, ngX);
    const maxTopX = Math.max(flankX, ngX);
    paintStreetRect(board, layout, pathGrid, minTopX, y, maxTopX - minTopX + 2, 2);
    paintStreetRect(board, layout, pathGrid, flankX, y, 2, promY - y + 2);
    paintStreetRect(
      board,
      layout,
      pathGrid,
      flankX,
      promY,
      palaceX + CITY_GRID.offset8 - flankX,
      2
    );

    if (bp.gateways.south !== undefined) {
      const sgX = x + bp.gateways.south;
      paintStreetRect(board, layout, pathGrid, sgX, promY, 2, y + h - promY);
    }
    if (bp.gateways.west !== undefined) {
      const wgY = y + bp.gateways.west;
      paintStreetRect(board, layout, pathGrid, x, wgY, flankX - x + 2, 2);
    }
    if (bp.gateways.east !== undefined) {
      const egY = y + bp.gateways.east;
      const eastFlankX = Math.max(palaceX + CITY_GRID.offset12, x + w - 2);
      if (egY >= frontY) {
        paintStreetRect(
          board,
          layout,
          pathGrid,
          palaceX + CITY_GRID.offset6,
          egY,
          x + w - (palaceX + CITY_GRID.offset6),
          2
        );
      } else {
        // Route east gateway cleanly down along the east flank to promY without slicing the 12x8 palace!
        paintStreetRect(board, layout, pathGrid, eastFlankX, egY, x + w - eastFlankX, 2);
        paintStreetRect(board, layout, pathGrid, eastFlankX, egY, 2, promY - egY + 2);
        paintStreetRect(
          board,
          layout,
          pathGrid,
          palaceX + CITY_GRID.offset6,
          promY,
          eastFlankX - (palaceX + CITY_GRID.offset6) + 2,
          2
        );
      }
    }

    paintPlazaRect(
      board,
      layout,
      palaceX - 1,
      frontY,
      CITY_GRID.offset14,
      Math.min(5, y + h - frontY)
    );
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      'pokemon_league_palace',
      'pokemon_league',
      'pokemon_league',
      palaceX,
      palaceY,
      promY
    );

    placeUrbanProp(board, layout, 'lamp', 'poke_street_lamp.png', palaceX, frontY + 2, 1, 1, 2);
    placeUrbanProp(
      board,
      layout,
      'lamp',
      'poke_street_lamp_left.png',
      palaceX + CITY_GRID.offset11,
      frontY + 2,
      1,
      1,
      2
    );
    if (
      board.canClaim(palaceX - 2, palaceY + 5, 1, 2, PLAZA_OR_GRASS_ALLOWED) &&
      board.canClaim(palaceX + CITY_GRID.offset13, palaceY + 5, 1, 2, PLAZA_OR_GRASS_ALLOWED)
    ) {
      placeUrbanProp(
        board,
        layout,
        'statue',
        'poke_statue_gym.png',
        palaceX - 2,
        palaceY + CITY_GRID.offset6,
        1,
        1,
        1
      );
      placeUrbanProp(
        board,
        layout,
        'statue',
        'poke_statue_gym.png',
        palaceX + CITY_GRID.offset13,
        palaceY + CITY_GRID.offset6,
        1,
        1,
        1
      );
    }
    placeUrbanProp(
      board,
      layout,
      'flower',
      'poke_pot_clay_urn.png',
      palaceX + 1,
      frontY + 2,
      1,
      1,
      0
    );
    placeUrbanProp(
      board,
      layout,
      'flower',
      'poke_pot_clay_urn.png',
      palaceX + 10,
      frontY + 2,
      1,
      1,
      0
    );
    promoteCourtyardStreetsToPlaza();
    return layout;
  }

  const spineX = x + (bp.gateways.south ?? Math.floor(w / 2));
  const spineY = y + 10;
  const palaceX = Math.max(x + 2, Math.min(x + w - 14, spineX - 5));

  paintPlazaRect(board, layout, palaceX - 1, y + CITY_GRID.offset9, CITY_GRID.offset14, 5);
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);

  placeCanonicalBuilding(
    board,
    layout,
    pathGrid,
    'pokemon_league_palace',
    'pokemon_league',
    'pokemon_league',
    palaceX,
    y + 1,
    y + CITY_GRID.offset9
  );

  // Twin ceremonial street lamps (inward-facing!), symmetric flanking statues & flower borders
  placeUrbanProp(
    board,
    layout,
    'lamp',
    'poke_street_lamp.png',
    palaceX,
    y + CITY_GRID.offset12,
    1,
    1,
    2
  );
  placeUrbanProp(
    board,
    layout,
    'lamp',
    'poke_street_lamp_left.png',
    palaceX + CITY_GRID.offset11,
    y + CITY_GRID.offset12,
    1,
    1,
    2
  );
  if (
    board.canClaim(palaceX - 2, y + CITY_GRID.offset6, 1, 2, PLAZA_OR_GRASS_ALLOWED) &&
    board.canClaim(
      palaceX + CITY_GRID.offset13,
      y + CITY_GRID.offset6,
      1,
      2,
      PLAZA_OR_GRASS_ALLOWED
    )
  ) {
    placeUrbanProp(
      board,
      layout,
      'statue',
      'poke_statue_gym.png',
      palaceX - 2,
      y + CITY_GRID.offset7,
      1,
      1,
      1
    );
    placeUrbanProp(
      board,
      layout,
      'statue',
      'poke_statue_gym.png',
      palaceX + CITY_GRID.offset13,
      y + CITY_GRID.offset7,
      1,
      1,
      1
    );
  }
  placeUrbanProp(
    board,
    layout,
    'flower',
    'poke_pot_clay_urn.png',
    palaceX + 3,
    y + CITY_GRID.offset13,
    1,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'flower',
    'poke_pot_clay_urn.png',
    palaceX + CITY_GRID.offset8,
    y + CITY_GRID.offset13,
    1,
    1,
    0
  );
  for (let fx = palaceX; fx <= palaceX + 2; fx++) {
    placeUrbanProp(
      board,
      layout,
      'flower',
      'poke_flowers_red.png',
      fx,
      y + CITY_GRID.offset13,
      1,
      1,
      0
    );
  }
  for (let fx = palaceX + CITY_GRID.offset9; fx <= palaceX + CITY_GRID.offset11; fx++) {
    placeUrbanProp(
      board,
      layout,
      'flower',
      'poke_flowers_red.png',
      fx,
      y + CITY_GRID.offset13,
      1,
      1,
      0
    );
  }

  promoteCourtyardStreetsToPlaza();
  return layout;
}

function composeSurfIslandTown(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  rng: () => number
): MutableCityLayout {
  const layout = createEmptyCityLayout();
  const { x, y, w, h } = bp.box;
  const southGateRel = bp.gateways.south ?? 10;
  const spineX = x + southGateRel;
  const spineY = y + 7;

  paintStreetRect(board, layout, pathGrid, x + 2, spineY, w - 4, 2);
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);
  if (
    bp.gateways.south === undefined &&
    bp.gateways.east === undefined &&
    bp.gateways.west === undefined
  ) {
    paintStreetRect(
      board,
      layout,
      pathGrid,
      spineX,
      y + CITY_GRID.offset9,
      2,
      h - CITY_GRID.offset9
    );
  }

  const useGoldGym = rng() > 0.35;
  const rightMeta = useGoldGym ? 'gym_gold' : pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const rightType: UrbanBuildingType = useGoldGym ? 'gym' : 'house';

  placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 2,
    spineY
  );
  placeCanonicalBuildingFlush(
    board,
    layout,
    pathGrid,
    bp.box,
    `${bp.id}_right`,
    rightType,
    rightMeta,
    x + CITY_GRID.offset9,
    spineY
  );
  if (w >= CITY_GRID.minSurfWideW) {
    placeCanonicalBuildingFlush(
      board,
      layout,
      pathGrid,
      bp.box,
      `${bp.id}_cottage_e`,
      'house',
      'house_vermilion_ranch',
      x + CITY_GRID.offset16,
      spineY
    );
  }

  placeWhiteFenceGarden(board, layout, x + 2, y + 10, 5, 3, true);
  placeUrbanProp(
    board,
    layout,
    'bench',
    'poke_bench.png',
    x + southGateRel + 3,
    y + CITY_GRID.offset9,
    2,
    1,
    0
  );
  placeUrbanProp(
    board,
    layout,
    'signpost',
    'poke_signpost_wood.png',
    x + southGateRel + 2,
    y + CITY_GRID.offset9,
    1,
    1,
    0
  );

  return layout;
}

export interface ComposedCityResult {
  readonly poi: POINode;
  readonly internalTrees: readonly TreePlacement[];
}

function tryPlaceFlushAnchorCottage(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  streetCell: { readonly x: number; readonly y: number },
  cottageId: string,
  metaId: string
): boolean {
  const { x, y, w, h } = bp.box;
  const minX = x + 2;
  const meta = getBuildingPrefabMeta(metaId);
  const doorDx = meta.doorOffsets[0]?.dx ?? Math.floor(meta.width / 2);

  for (const sy of [
    streetCell.y,
    streetCell.y - 1,
    streetCell.y + 1,
    streetCell.y + 2,
    streetCell.y - 2
  ]) {
    const by = sy - meta.height;
    if (by < y + 1 || sy > y + h - 2) continue;
    for (let bx = streetCell.x - meta.width - 3; bx <= streetCell.x + 4; bx++) {
      if (bx < minX || bx + meta.width > x + w - 1) continue;
      const doorX = bx + doorDx;
      if (!layout.streetKeys.has(`${doorX}_${sy}`)) continue;
      if (!board.canClaim(bx, by, meta.width, meta.height, CITY_FENCE_ALLOWED)) continue;
      if (placeCanonicalBuilding(board, layout, pathGrid, cottageId, 'house', metaId, bx, by, sy)) {
        return true;
      }
    }
  }
  return false;
}

function tryBranchVerticalAnchorCottage(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableCityLayout,
  pathGrid: boolean[][],
  streetCell: { readonly x: number; readonly y: number },
  cottageId: string,
  metaId: string
): boolean {
  const { x, y, w, h } = bp.box;
  const isVerticalSpine =
    layout.streetKeys.has(`${streetCell.x}_${streetCell.y - 1}`) &&
    layout.streetKeys.has(`${streetCell.x}_${streetCell.y + 1}`);
  if (!isVerticalSpine) return false;

  const anchorX = layout.streetKeys.has(`${streetCell.x - 1}_${streetCell.y}`)
    ? streetCell.x - 1
    : streetCell.x;
  const branchY = Math.min(y + h - 4, Math.max(y + CITY_GRID.offset6, streetCell.y));
  const spec = [{ id: cottageId as DisplayText, type: 'house' as const, metaId }];

  const placedLeft = paintInteriorMidBlockLane({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    anchorX,
    direction: 'left',
    limitX: x + 3,
    streetY: branchY,
    specs: spec
  });
  if (placedLeft > 0) return true;

  const placedRight = paintInteriorMidBlockLane({
    board,
    layout,
    pathGrid,
    cityBox: bp.box,
    anchorX,
    direction: 'right',
    limitX: x + w - 3,
    streetY: branchY,
    specs: spec
  });
  return placedRight > 0;
}

/**
 * Guarantees 100% seamless cobblestone continuity inside paved cities by tucking a compact
 * 4x4 FireRed cottage flush onto any interior avenue stretch that ended up > 6 tiles from
 * every placed building (zero new road tiles painted, zero Golden Rule 4 violations).
 */
function anchorUnservedStoneAvenueSegments(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableCityLayout,
  pathGrid: boolean[][]
): void {
  if (layout.plazas.length < CITY_GRID.minStonePlazaAnchorCount) return;
  const { x, y, w, h } = bp.box;
  const minX = x + 2;
  const maxX = x + w - 3;
  const minY = y + 2;
  const maxY = y + h - 2;
  const metaId = 'house_cerulean_orange';
  let extraIdx = 0;

  for (const s of layout.streets) {
    if (s.x < minX || s.x > maxX || s.y < minY || s.y > maxY) continue;
    if (minManhattanDistToBuildings(layout.buildings, s.x, s.y) <= CITY_GRID.offset6) continue;

    const cottageId = `${bp.id}_stone_anchor_${extraIdx}`;
    const anchored =
      tryPlaceFlushAnchorCottage(board, bp, layout, pathGrid, s, cottageId, metaId) ||
      tryBranchVerticalAnchorCottage(board, bp, layout, pathGrid, s, cottageId, metaId);
    if (anchored) extraIdx++;
  }
  if (extraIdx > 0) {
    promoteUrbanStoneAvenues(bp, layout);
  }
}

/**
 * Procedurally composes a complete settlement inside its Parcel Box using its assigned
 * personality, street pattern, and seed-shuffled canonical buildings & micro-modules.
 */
export function composeParcelCity(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  portDockOrigin: { readonly x: number; readonly y: number },
  rng: () => number,
  regionalFlags?: RegionalUniqueLandmarkFlags,
  urbanPond?: RectBox
): ComposedCityResult {
  let layout: MutableCityLayout;
  if (bp.personality === 'starter') {
    layout = composeStarterTown(board, bp, pathGrid, rng);
  } else if (bp.personality === 'metropolis_square') {
    layout = composeMetropolisCity(board, bp, pathGrid, rng, regionalFlags, urbanPond);
  } else if (bp.personality === 'garden_town') {
    layout = composeGardenTown(board, bp, pathGrid, rng, urbanPond, regionalFlags);
  } else if (bp.personality === 'harbor_city') {
    layout = composeHarborCity(board, bp, pathGrid, portDockOrigin, rng);
  } else if (bp.personality === 'league_sanctuary') {
    layout = composeLeagueSanctuary(board, bp, pathGrid);
  } else {
    layout = composeSurfIslandTown(board, bp, pathGrid, rng);
  }

  anchorUnservedStoneAvenueSegments(board, bp, layout, pathGrid);

  // Post-building accent pass: Gym signs, ceremonial clay urns, and residential white mailboxes
  for (const b of layout.buildings) {
    if (b.type === 'gym') {
      const placedLeft = placeUrbanProp(
        board,
        layout,
        'signpost',
        'poke_gym_sign.png',
        b.x - 1,
        b.doorY,
        1,
        1,
        1,
        CITY_FENCE_ALLOWED
      );
      if (!placedLeft) {
        placeUrbanProp(
          board,
          layout,
          'signpost',
          'poke_gym_sign.png',
          b.x + b.width,
          b.doorY,
          1,
          1,
          1,
          CITY_FENCE_ALLOWED
        );
      }
      continue;
    }

    if (b.type === 'museum' || b.type === 'dojo') {
      placeUrbanProp(
        board,
        layout,
        'flower',
        'poke_pot_clay_urn.png',
        b.x - 1,
        b.doorY,
        1,
        1,
        0,
        PLAZA_OR_GRASS_ALLOWED
      );
      placeUrbanProp(
        board,
        layout,
        'flower',
        'poke_pot_clay_urn.png',
        b.x + b.width,
        b.doorY,
        1,
        1,
        0,
        PLAZA_OR_GRASS_ALLOWED
      );
      continue;
    }

    if (b.type === 'house' && rng() < HOUSE_WHITE_MAILBOX_PROB) {
      const placedLeft = placeUrbanProp(
        board,
        layout,
        'mailbox',
        'poke_mailbox.png',
        b.x - 1,
        b.doorY,
        1,
        1,
        1,
        CITY_FENCE_ALLOWED
      );
      if (!placedLeft) {
        placeUrbanProp(
          board,
          layout,
          'mailbox',
          'poke_mailbox.png',
          b.x + b.width,
          b.doorY,
          1,
          1,
          1,
          CITY_FENCE_ALLOWED
        );
      }
    }
  }

  // Universal Block 4A.2 Urban Polish Pass: boulevard furniture, barren-lot infill & organic forest edges
  if (
    bp.personality === 'metropolis_square' ||
    bp.personality === 'garden_town' ||
    bp.personality === 'harbor_city'
  ) {
    dressBoulevardFurniture(board, bp, layout, rng);
    dressEmptyUrbanLots(board, bp, layout, rng);
  }
  if (
    bp.personality === 'metropolis_square' ||
    bp.personality === 'garden_town' ||
    bp.personality === 'starter'
  ) {
    softenCityPerimeterEdges(board, bp, layout, rng);
  }

  const reservedClearance = new Set<string>();
  for (const b of layout.buildings) {
    reservedClearance.add(`${b.doorX}_${b.doorY + 1}`);
    reservedClearance.add(`${b.doorX}_${b.doorY + 2}`);
  }
  const maxPlazaDistToBuilding = 6 as const;
  const validPlazas =
    layout.buildings.length === 0
      ? layout.plazas
      : layout.plazas.filter((cell) => {
          for (const b of layout.buildings) {
            const dx =
              cell.x < b.x
                ? b.x - cell.x
                : cell.x >= b.x + b.width
                  ? cell.x - (b.x + b.width - 1)
                  : 0;
            const dy =
              cell.y < b.y
                ? b.y - cell.y
                : cell.y >= b.y + b.height
                  ? cell.y - (b.y + b.height - 1)
                  : 0;
            if (dx + dy <= maxPlazaDistToBuilding) return true;
          }
          return false;
        });

  const curbs =
    bp.roadMaterial === 'dirt'
      ? []
      : computeUrbanCurbs({
          pavedPlazaCells: validPlazas,
          internalStreets: layout.streets,
          reservedClearance,
          crosswalkKeys: new Set<string>()
        });

  const urbanLayout: SettlementLayoutResult = {
    nodeId: bp.id,
    buildings: layout.buildings,
    props: layout.props,
    internalStreets: layout.streets,
    pavedPlazaCells: validPlazas,
    curbs,
    roadMaterial: bp.roadMaterial
  };

  const poiGateways: POIGateway[] = [];
  const { x, y, w, h } = bp.box;
  if (bp.gateways.north !== undefined) {
    const gx = x + bp.gateways.north;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx <= 1; dx++) {
        poiGateways.push({ x: gx + dx, y: y + dy, direction: 'north' });
      }
    }
  }
  if (bp.gateways.south !== undefined) {
    const gx = x + bp.gateways.south;
    for (let dy = 1; dy <= 2; dy++) {
      for (let dx = 0; dx <= 1; dx++) {
        poiGateways.push({ x: gx + dx, y: y + h - dy, direction: 'south' });
      }
    }
  }
  if (bp.gateways.west !== undefined) {
    const gy = y + bp.gateways.west;
    for (let dx = 0; dx <= 1; dx++) {
      for (let dy = 0; dy <= 1; dy++) {
        poiGateways.push({ x: x + dx, y: gy + dy, direction: 'west' });
      }
    }
  }
  if (bp.gateways.east !== undefined) {
    const gy = y + bp.gateways.east;
    for (let dx = 1; dx <= 2; dx++) {
      for (let dy = 0; dy <= 1; dy++) {
        poiGateways.push({ x: x + w - dx, y: gy + dy, direction: 'east' });
      }
    }
  }

  const poi: POINode = {
    id: bp.id,
    name: bp.name,
    type: bp.poiType,
    footprint: { width: bp.box.w, height: bp.box.h },
    terrainPreference: bp.elevation > 0 ? 'mountain_plateau' : 'flat_grass',
    gridX: bp.box.x,
    gridY: bp.box.y,
    elevation: bp.elevation,
    hasGym: bp.hasGym,
    hasPort: bp.hasPort,
    roadMaterial: bp.roadMaterial,
    tier: bp.tier,
    progressionIndex: bp.progressionIndex,
    gateways: poiGateways,
    urbanLayout
  };

  return { poi, internalTrees: layout.internalTrees };
}
