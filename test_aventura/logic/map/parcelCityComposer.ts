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

import type { AssetUri } from '@francogp/auditor';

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
  minStarterWideW: 28,
  minLargeTownW: 30,
  minMetropolisLargeW: 34,
  plazaFountainProb: 0.65,
  plazaParkProb: 0.78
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
import type { OccupancyOwner, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { CityParcelBlueprint } from './parcelRegionLayouts.ts';
import { pickFrom } from './parcelRngUtils.ts';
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
}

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

  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const cx = x + dx;
      const cy = y + dy;
      const isTop = dy === 0;
      const isBot = dy === h - 1;
      const isLeft = dx === 0;
      const isRight = dx === w - 1;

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

function placeWhiteFenceRow(
  board: WorldOccupancyBoard,
  layout: MutableCityLayout,
  x: number,
  y: number,
  length: number
): boolean {
  if (length < 3) return false;
  if (!board.canClaim(x, y, length, 1, CITY_FENCE_ALLOWED)) return false;
  for (let cx = x - 1; cx <= x + length; cx++) {
    if (board.getOwner(cx, y - 1) === 'building' || board.getOwner(cx, y + 1) === 'building') {
      return false;
    }
  }
  for (let i = 0; i < length; i++) {
    const cx = x + i;
    if (board.tryClaimProp(cx, y, 1, 1, 0, 'fence', CITY_FENCE_ALLOWED)) {
      layout.props.push({ type: 'fence_h', x: cx, y, prefabFile: WHITE_FENCE_H });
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

  placeCanonicalBuilding(
    board,
    layout,
    pathGrid,
    'starter_house_player',
    'house',
    playerHouse,
    Math.max(x + 1, leftHomeX),
    y + 1,
    spineY
  );
  placeCanonicalBuilding(
    board,
    layout,
    pathGrid,
    'starter_house_rival',
    'house',
    rivalHouse,
    Math.min(x + w - CITY_GRID.offset6, rightHomeX),
    y + 2,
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
    labPlaced = placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      'starter_lab_oak',
      'lab',
      'lab_oak',
      x + 2,
      labStreetY - CITY_GRID.offset6,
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
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        'starter_lab_oak',
        'lab',
        'lab_oak',
        labX,
        labStreetY - CITY_GRID.offset6,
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
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      'starter_cottage_east',
      'house',
      'house_wood_flowers',
      x + w - CITY_GRID.offset6,
      y + 2,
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

  return layout;
}

function composeMetropolisCity(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  rng: () => number,
  regionalFlags?: RegionalUniqueLandmarkFlags
): MutableCityLayout {
  const layout = createEmptyCityLayout();
  const { x, y, w } = bp.box;
  const spineX = x + (bp.gateways.north ?? bp.gateways.south ?? 8);
  const spineY = y + (bp.gateways.east ?? bp.gateways.west ?? 8);

  const reserveEastTowerWing =
    w >= 34 &&
    bp.box.h >= 24 &&
    bp.gateways.east === undefined &&
    bp.streetPattern === 'cross' &&
    bp.progressionIndex % 2 === 1;

  // Main horizontal avenue + all declared gateways wired cleanly to spine
  paintStreetRect(
    board,
    layout,
    pathGrid,
    x + 2,
    spineY,
    reserveEastTowerWing ? w - CITY_GRID.offset12 : w - 4,
    2
  );
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);

  const gymStyle = rng() > 0.65 ? 'gym_gold' : 'gym';
  const houseA = pickFrom(COMPACT_HOUSE_PREFABS, rng);
  const houseB = pickFrom(TALL_HOUSE_PREFABS, rng);

  // North district: strictly position PokéCenter (5x5), Gym (6x5), PokéMart (4x4) around north gateway!
  const nY = Math.max(y + 1, spineY - 6);
  const swapCenterGym = rng() > 0.5;
  const northGateRel = bp.gateways.north;

  if (northGateRel !== undefined && northGateRel >= 10 && northGateRel <= CITY_GRID.offset14) {
    // North street runs near center (x+10..x+14) -> place Gym/Center on Left, Center/Mart on Right!
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_left`,
      swapCenterGym ? 'gym' : 'pokecenter',
      swapCenterGym ? gymStyle : 'pokecenter',
      x + 2,
      nY,
      spineY
    );
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_right_a`,
      swapCenterGym ? 'pokecenter' : 'gym',
      swapCenterGym ? 'pokecenter' : gymStyle,
      spineX + 3,
      nY,
      spineY
    );
    if (spineX + 10 + 4 <= x + w - 1) {
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_mart`,
        'pokemart',
        'pokemart',
        x + w - 5,
        nY + 1,
        spineY
      );
    }
  } else if (northGateRel !== undefined && northGateRel > CITY_GRID.offset14) {
    // North street on right -> pack PokéCenter + Gym on wide left wing, Mart on far right
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_pc`,
      'pokecenter',
      'pokecenter',
      x + 2,
      nY,
      spineY
    );
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_gym`,
      'gym',
      gymStyle,
      x + CITY_GRID.offset8,
      nY,
      spineY
    );
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_mart`,
      'pokemart',
      'pokemart',
      spineX + 3,
      nY + 1,
      spineY
    );
  } else {
    // Classic left-of-center vertical spine (x+6..x+9)
    const leftX = x + 2;
    const midX = Math.max(spineX + 3, x + 11);
    const rightX = x + w - 6;
    if (swapCenterGym) {
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_gym`,
        'gym',
        gymStyle,
        midX,
        nY,
        spineY
      );
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_pc`,
        'pokecenter',
        'pokecenter',
        leftX,
        nY,
        spineY
      );
    } else {
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_pc`,
        'pokecenter',
        'pokecenter',
        midX,
        nY,
        spineY
      );
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_gym`,
        'gym',
        gymStyle,
        leftX,
        nY,
        spineY
      );
    }
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_mart`,
      'pokemart',
      'pokemart',
      rightX,
      nY + 1,
      spineY
    );
  }

  // South district: Varied Urban Centerpiece (Fountain Plaza / Shaded Pine Park / Twin Flower Court)
  const plazaOnRight = spineX <= x + 10;
  const plazaX = plazaOnRight ? Math.max(spineX + 3, x + 11) : x + 2;
  const plazaY = spineY + 3;
  const centerpieceRoll = rng();

  const plazaMaxBottom = w >= 34 && bp.box.h >= 24 ? y + bp.box.h - 4 : y + bp.box.h - 1;
  if (plazaX + CITY_GRID.offset7 <= x + w - 1 && plazaY + CITY_GRID.offset6 <= plazaMaxBottom) {
    if (centerpieceRoll < CITY_GRID.plazaFountainProb) {
      // Centerpiece A: Classic Cobblestone Fountain Plaza with circular flower pots & vertical benches
      paintPlazaRect(board, layout, plazaX, plazaY, CITY_GRID.offset7, CITY_GRID.offset6);
      placeUrbanProp(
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
      placeWhiteFenceRow(board, layout, plazaX, plazaY + CITY_GRID.offset7, CITY_GRID.offset7);
    } else if (centerpieceRoll < CITY_GRID.plazaParkProb) {
      // Centerpiece B: Shaded Urban Tree Park with central stone walkway, benches & flowers
      paintPlazaRect(board, layout, plazaX + 2, plazaY, 3, CITY_GRID.offset6);
      placeUrbanProp(board, layout, 'bench', 'poke_bench.png', plazaX + 2, plazaY + 5, 2, 1, 0);
      placeUrbanProp(
        board,
        layout,
        'lamp',
        'poke_street_lamp_left.png',
        plazaX + 4,
        plazaY + 2,
        1,
        1,
        2
      );
      if (board.tryClaimInternalTree(plazaX, plazaY + 2, 2, 3)) {
        layout.internalTrees.push({
          x: plazaX,
          y: plazaY + 2,
          width: 2,
          height: 3,
          prefabFile: 'poke_tree_pine_small.png'
        });
      }
      if (board.tryClaimInternalTree(plazaX + 5, plazaY + 2, 2, 3)) {
        layout.internalTrees.push({
          x: plazaX + 5,
          y: plazaY + 2,
          width: 2,
          height: 3,
          prefabFile: 'poke_tree_pine_small.png'
        });
      }
      placeUrbanProp(board, layout, 'flower', 'poke_flowers_red.png', plazaX, plazaY + 5, 1, 1, 0);
      placeUrbanProp(
        board,
        layout,
        'flower',
        'poke_flowers_red.png',
        plazaX + 1,
        plazaY + 5,
        1,
        1,
        0
      );
      placeUrbanProp(
        board,
        layout,
        'flower',
        'poke_flowers_red.png',
        plazaX + 5,
        plazaY + 5,
        1,
        1,
        0
      );
      placeUrbanProp(
        board,
        layout,
        'flower',
        'poke_flowers_red.png',
        plazaX + CITY_GRID.offset6,
        plazaY + 5,
        1,
        1,
        0
      );
      placeWhiteFenceRow(board, layout, plazaX, plazaY + CITY_GRID.offset7, CITY_GRID.offset7);
    } else {
      // Centerpiece C: Twin White-Picket Flower Gardens & Bench Promenade
      placeWhiteFenceGarden(board, layout, plazaX, plazaY + 1, CITY_GRID.offset7, 4, true);
      placeUrbanProp(
        board,
        layout,
        'bench',
        'poke_bench.png',
        plazaX + 1,
        plazaY + CITY_GRID.offset6,
        2,
        1,
        0
      );
      placeUrbanProp(
        board,
        layout,
        'bench',
        'poke_bench.png',
        plazaX + 4,
        plazaY + CITY_GRID.offset6,
        2,
        1,
        0
      );
      placeUrbanProp(
        board,
        layout,
        'lamp',
        'poke_street_lamp.png',
        plazaX,
        plazaY + CITY_GRID.offset6,
        1,
        1,
        2
      );
      placeUrbanProp(
        board,
        layout,
        'lamp',
        'poke_street_lamp_left.png',
        plazaX + CITY_GRID.offset6,
        plazaY + CITY_GRID.offset6,
        1,
        1,
        2
      );
    }
  }

  // Secondary vertical street & residential/landmark blocks:
  // On 128x128 (compact 24x18 box), use walkY = plazaY + 5;
  // On 256x256 GBA-scale Metropolises (w >= 34, h >= 24), keep the 13-row south block open for monumental landmarks!
  const southSpineX = x + (bp.gateways.south ?? bp.gateways.north ?? 10);
  const walkY = plazaY + 5;
  if (w < CITY_GRID.minMetropolisLargeW || bp.box.h < 24) {
    if (plazaOnRight) {
      paintStreetRect(board, layout, pathGrid, x + 2, walkY - 1, spineX - (x + 2) + 2, 2);
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_house_a`,
        'house',
        houseA,
        x + 3,
        plazaY,
        walkY - 1
      );
      placeWhiteFenceRow(board, layout, x + 2, plazaY + CITY_GRID.offset7, 5);

      const sideStreetX = plazaX + 7;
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
        placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          `${bp.id}_house_b`,
          'condo',
          houseB,
          sideStreetX + 2,
          plazaY,
          walkY
        );
      }
    } else {
      const rightStartX = Math.max(southSpineX + 3, x + 15);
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
        placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          `${bp.id}_house_a`,
          'house',
          houseA,
          rightStartX,
          plazaY,
          walkY
        );
        placeWhiteFenceRow(board, layout, rightStartX, plazaY + CITY_GRID.offset7, 5);
      }
      if (southSpineX - (plazaX + CITY_GRID.offset7) >= 5) {
        placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          `${bp.id}_house_b`,
          'condo',
          houseB,
          plazaX + CITY_GRID.offset8,
          plazaY,
          walkY
        );
      }
    }
  }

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

  // On real GBA-scale 256x256 Metropolises (w >= 34, h >= 24), vary south street geometry & monumental landmarks!
  if (w >= CITY_GRID.minMetropolisLargeW && bp.box.h >= 24) {
    const houseC = pickFrom(MEDIUM_HOUSE_PREFABS, rng);
    const houseD = pickFrom(COMPACT_HOUSE_PREFABS, rng);

    // Fill the spacious North-East avenue wing with a Dojo (6x4) or Pewter Slate House (5x5) so there is no empty grass corner
    const northWingLandmark = bp.progressionIndex % 2 === 0 ? 'poke_dojo' : 'house_pewter_slate';
    const northWingType: UrbanBuildingType = bp.progressionIndex % 2 === 0 ? 'dojo' : 'house';
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_north_landmark`,
      northWingType,
      northWingLandmark,
      x + w - CITY_GRID.offset14,
      bp.progressionIndex % 2 === 0 ? nY + 1 : nY,
      spineY
    );
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_north_east_home`,
      'condo',
      houseB,
      x + w - CITY_GRID.offset6,
      nY,
      spineY
    );

    const southWalkY = y + bp.box.h - 4;
    const rawEastBlockX = Math.max(southSpineX + 3, plazaOnRight ? plazaX + 8 : southSpineX + 3);
    const eastBlockX =
      rawEastBlockX + 9 <= x + w - 1 ? rawEastBlockX : Math.max(x + 2, southSpineX - 10);
    paintStreetRect(
      board,
      layout,
      pathGrid,
      southSpineX,
      spineY + 2,
      2,
      southWalkY - (spineY + 2) + 2
    );

    if (
      bp.streetPattern === 'h_avenue' ||
      (bp.streetPattern === 'plaza_ring' && bp.progressionIndex % 3 === 0)
    ) {
      // H-Avenue (or Cultural Plaza-Ring): Power Plant (10x7, max 1/region), Museum (16x8), or Corp Tower (9x7)!
      paintStreetRect(board, layout, pathGrid, southSpineX, southWalkY, x + w - 3 - southSpineX, 2);
      const placedPowerPlant =
        regionalFlags !== undefined &&
        !regionalFlags.powerPlantPlaced &&
        placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          `${bp.id}_power_plant`,
          'corp_tower',
          'power_plant',
          eastBlockX,
          southWalkY - CITY_GRID.offset7,
          southWalkY
        );
      if (placedPowerPlant && regionalFlags) {
        regionalFlags.powerPlantPlaced = true;
      }
      const placedMuseum =
        !placedPowerPlant &&
        placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          `${bp.id}_museum`,
          'museum',
          'poke_museum',
          eastBlockX,
          southWalkY - 8,
          southWalkY
        );
      if (!placedPowerPlant && !placedMuseum) {
        placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          `${bp.id}_monument_tower`,
          'corp_tower',
          'poke_corp_tower',
          eastBlockX,
          southWalkY - CITY_GRID.offset7,
          southWalkY
        );
        placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          `${bp.id}_south_house_d`,
          'house',
          houseD,
          eastBlockX + CITY_GRID.offset11,
          southWalkY - 4,
          southWalkY
        );
      }
    } else if (bp.streetPattern === 'plaza_ring') {
      // Plaza-Ring: East entertainment district with Celadon Mansion Condo Block (7x8) + Game Corner (7x5)!
      paintStreetRect(board, layout, pathGrid, southSpineX, southWalkY, x + w - 3 - southSpineX, 2);
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_condo_block`,
        'condo',
        'poke_condo_block',
        eastBlockX,
        southWalkY - CITY_GRID.offset8,
        southWalkY
      );
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_game_corner`,
        'game_corner',
        'poke_game_corner',
        eastBlockX + CITY_GRID.offset9,
        southWalkY - 5,
        southWalkY
      );
    } else {
      // Cross: Pokémon Tower (7x15) on dedicated East wing, OR Grand Dept Store (9x10) / Corp Tower (9x7)!
      const towerWalkY = y + bp.box.h - 3;
      paintStreetRect(board, layout, pathGrid, southSpineX, towerWalkY, x + w - 3 - southSpineX, 2);
      const placedTower =
        reserveEastTowerWing &&
        placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          `${bp.id}_pokemon_tower`,
          'tower',
          'poke_pokemon_tower',
          x + w - 9,
          towerWalkY - 15,
          towerWalkY
        );
      if (placedTower) {
        placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          `${bp.id}_south_house_c`,
          'house',
          houseC,
          eastBlockX,
          towerWalkY - 4,
          towerWalkY
        );
      } else {
        const placedPlantCross =
          regionalFlags !== undefined &&
          !regionalFlags.powerPlantPlaced &&
          placeCanonicalBuilding(
            board,
            layout,
            pathGrid,
            `${bp.id}_power_plant`,
            'corp_tower',
            'power_plant',
            eastBlockX,
            towerWalkY - CITY_GRID.offset7,
            towerWalkY
          );
        if (placedPlantCross && regionalFlags) {
          regionalFlags.powerPlantPlaced = true;
        }
        if (
          !placedPlantCross &&
          !placeCanonicalBuilding(
            board,
            layout,
            pathGrid,
            `${bp.id}_dept_store`,
            'dept_store',
            'poke_dept_store',
            eastBlockX,
            towerWalkY - 10,
            towerWalkY
          )
        ) {
          placeCanonicalBuilding(
            board,
            layout,
            pathGrid,
            `${bp.id}_corp_tower`,
            'corp_tower',
            'poke_corp_tower',
            eastBlockX,
            towerWalkY - CITY_GRID.offset7,
            towerWalkY
          );
        }
        placeCanonicalBuilding(
          board,
          layout,
          pathGrid,
          `${bp.id}_south_house_c`,
          'house',
          houseC,
          eastBlockX + CITY_GRID.offset11,
          towerWalkY - 4,
          towerWalkY
        );
      }
    }
  }

  return layout;
}

function composeGardenTown(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  pathGrid: boolean[][],
  rng: () => number
): MutableCityLayout {
  const layout = createEmptyCityLayout();
  const { x, y, w, h } = bp.box;
  const spineX = x + (bp.gateways.south ?? bp.gateways.north ?? 8);
  const spineY = y + (bp.gateways.east ?? bp.gateways.west ?? 7);

  paintStreetRect(board, layout, pathGrid, x + 2, spineY, w - 4, 2);
  wireCityGateways(board, layout, pathGrid, bp, spineX, spineY);

  const houseA = pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const houseB = pickFrom(COMPACT_HOUSE_PREFABS, rng);

  // North buildings respecting any north gateway
  const hasNorthGate = bp.gateways.north !== undefined;
  if (hasNorthGate) {
    const ng = x + bp.gateways.north;
    if (ng - x >= CITY_GRID.offset8) {
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_pc`,
        'pokecenter',
        'pokecenter',
        x + 2,
        y + 1,
        spineY
      );
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_secondary`,
        bp.hasGym ? 'gym' : 'pokemart',
        bp.hasGym ? 'gym' : 'pokemart',
        Math.min(x + w - CITY_GRID.offset7, ng + 3),
        y + 1,
        spineY
      );
    } else {
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_pc`,
        'pokecenter',
        'pokecenter',
        ng + 3,
        y + 1,
        spineY
      );
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_house_a`,
        'house',
        houseB,
        ng + CITY_GRID.offset9,
        y + 2,
        spineY
      );
    }
  } else {
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_pc`,
      'pokecenter',
      'pokecenter',
      x + 2,
      y + 1,
      spineY
    );
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_mid`,
      bp.hasGym ? 'gym' : 'pokemart',
      bp.hasGym ? 'gym' : 'pokemart',
      x + CITY_GRID.offset9,
      bp.hasGym ? y + 1 : y + 2,
      spineY
    );
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_house_a`,
      'house',
      houseA,
      x + CITY_GRID.offset16,
      y + 2,
      spineY
    );
  }

  // South lawn: White-picket garden, park bench, signpost, or urban pine grove!
  const gardenOnRight = spineX < x + 10;
  const gardenX = gardenOnRight ? x + 11 : x + 2;
  const gardenH = Math.min(4, Math.max(3, y + h - (spineY + 3)));
  placeWhiteFenceGarden(board, layout, gardenX, spineY + 3, CITY_GRID.offset7, gardenH, true);

  const nookX = gardenOnRight ? x + 3 : x + 14;
  placeUrbanProp(board, layout, 'bench', 'poke_bench.png', nookX, spineY + 3, 2, 1, 0);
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

  // On real GBA-scale 256x256 Garden/Gym Cities (w >= 30, h >= 20), vary street silhouette & signature landmarks!
  if (w >= CITY_GRID.minLargeTownW && h >= CITY_GRID.minGardenTallH) {
    const houseC = pickFrom(TALL_HOUSE_PREFABS, rng);
    const houseD = pickFrom(MEDIUM_HOUSE_PREFABS, rng);

    // Assign a distinct signature landmark building per town (Daycare for rustic towns, Bike Shop / Dojo / Fan Club for cities!)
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

    if (
      !placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_east_landmark`,
        eastLandmarkType,
        eastLandmarkMeta,
        x + w - CITY_GRID.offset7,
        y + 1,
        spineY
      )
    ) {
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_east_wing`,
        'house',
        houseC,
        x + w - CITY_GRID.offset6,
        y + 1,
        spineY
      );
    }
    const southWalkY = y + h - 3;

    if (bp.streetPattern === 't_junction') {
      // T-Junction: East-only residential cul-de-sac spur (West half stays a natural garden park!)
      paintStreetRect(
        board,
        layout,
        pathGrid,
        spineX,
        spineY + 2,
        2,
        southWalkY - (spineY + 2) + 2
      );
      paintStreetRect(board, layout, pathGrid, spineX, southWalkY, x + w - 3 - spineX, 2);
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_south_home_a`,
        'house',
        houseD,
        x + w - CITY_GRID.offset14,
        southWalkY - 5,
        southWalkY
      );
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_south_home_b`,
        'house',
        houseB,
        x + w - CITY_GRID.offset7,
        southWalkY - 5,
        southWalkY
      );
    } else if (bp.streetPattern === 'stepped_l') {
      // Stepped-L: West-only staggered terrace lane at y + h - 4 + East pine & flower grove
      const westTerraceY = y + h - 4;
      paintStreetRect(
        board,
        layout,
        pathGrid,
        spineX,
        spineY + 2,
        2,
        westTerraceY - (spineY + 2) + 2
      );
      paintStreetRect(board, layout, pathGrid, x + 3, westTerraceY, spineX - (x + 3) + 2, 2);
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_south_home_a`,
        isDirtTown ? 'daycare' : 'house',
        isDirtTown ? 'poke_daycare' : houseD,
        x + 3,
        westTerraceY - 5,
        westTerraceY
      );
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
      // Cross: Compact central court with signature building flanked by inward-facing street lamps
      const courtX = Math.max(x + 4, spineX - 4);
      paintStreetRect(
        board,
        layout,
        pathGrid,
        spineX,
        spineY + 2,
        2,
        southWalkY - (spineY + 2) + 2
      );
      paintStreetRect(board, layout, pathGrid, courtX, southWalkY, 10, 2);
      placeCanonicalBuilding(
        board,
        layout,
        pathGrid,
        `${bp.id}_south_home_a`,
        'house',
        houseD,
        spineX + 3,
        southWalkY - 5,
        southWalkY
      );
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
    if (board.tryClaimInternalTree(pineX, pineY, 2, 3)) {
      layout.internalTrees.push({
        x: pineX,
        y: pineY,
        width: 2,
        height: 3,
        prefabFile: 'poke_tree_pine_small.png'
      });
    }
  }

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
  const gymOrHouse = bp.hasGym ? 'gym' : pickFrom(MEDIUM_HOUSE_PREFABS, rng);
  const gymOrHouseType: UrbanBuildingType = bp.hasGym ? 'gym' : 'house';

  // North harbor district
  placeCanonicalBuilding(
    board,
    layout,
    pathGrid,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 2,
    y + 1,
    spineY
  );
  placeCanonicalBuilding(
    board,
    layout,
    pathGrid,
    `${bp.id}_ne`,
    gymOrHouseType,
    gymOrHouse,
    x + w - CITY_GRID.offset8,
    y + 1,
    spineY
  );

  // South harbor promenade district
  paintStreetRect(board, layout, pathGrid, x + 2, y + CITY_GRID.offset13, w - 4, 2);
  placeCanonicalBuilding(
    board,
    layout,
    pathGrid,
    `${bp.id}_ranch`,
    'house',
    coastalHouse,
    x + 2,
    y + CITY_GRID.offset9,
    y + CITY_GRID.offset13
  );
  placeCanonicalBuilding(
    board,
    layout,
    pathGrid,
    `${bp.id}_mart`,
    'pokemart',
    'pokemart',
    x + w - CITY_GRID.offset7,
    y + CITY_GRID.offset9,
    y + CITY_GRID.offset13
  );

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
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_harbor_fan_club`,
      'fan_club',
      'poke_fan_club',
      x + CITY_GRID.offset9,
      y + 1,
      spineY
    );
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_harbor_cottage_s`,
      'condo',
      'house_celadon_condo',
      x + w - CITY_GRID.offset13,
      y + CITY_GRID.offset8,
      y + CITY_GRID.offset13
    );
    placeWhiteFenceGarden(board, layout, x + 2, y + CITY_GRID.offset16, CITY_GRID.offset6, 4, true);
  }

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

  placeCanonicalBuilding(
    board,
    layout,
    pathGrid,
    `${bp.id}_pc`,
    'pokecenter',
    'pokecenter',
    x + 2,
    y + 1,
    y + CITY_GRID.offset7
  );
  placeCanonicalBuilding(
    board,
    layout,
    pathGrid,
    `${bp.id}_right`,
    rightType,
    rightMeta,
    x + CITY_GRID.offset9,
    y + 1,
    y + CITY_GRID.offset7
  );
  if (w >= CITY_GRID.minSurfWideW) {
    placeCanonicalBuilding(
      board,
      layout,
      pathGrid,
      `${bp.id}_cottage_e`,
      'house',
      'house_vermilion_ranch',
      x + CITY_GRID.offset16,
      y + 2,
      y + CITY_GRID.offset7
    );
  }

  placeWhiteFenceGarden(board, layout, x + 2, y + 10, 5, 3, true);
  placeUrbanProp(board, layout, 'bench', 'poke_bench.png', x + southGateRel + 3, y + 10, 2, 1, 0);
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
  regionalFlags?: RegionalUniqueLandmarkFlags
): ComposedCityResult {
  let layout: MutableCityLayout;
  if (bp.personality === 'starter') {
    layout = composeStarterTown(board, bp, pathGrid, rng);
  } else if (bp.personality === 'metropolis_square') {
    layout = composeMetropolisCity(board, bp, pathGrid, rng, regionalFlags);
  } else if (bp.personality === 'garden_town') {
    layout = composeGardenTown(board, bp, pathGrid, rng);
  } else if (bp.personality === 'harbor_city') {
    layout = composeHarborCity(board, bp, pathGrid, portDockOrigin, rng);
  } else if (bp.personality === 'league_sanctuary') {
    layout = composeLeagueSanctuary(board, bp, pathGrid);
  } else {
    layout = composeSurfIslandTown(board, bp, pathGrid, rng);
  }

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
