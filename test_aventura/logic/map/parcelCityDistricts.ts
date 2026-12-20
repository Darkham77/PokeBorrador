/**
 * test_aventura/logic/map/parcelCityDistricts.ts
 *
 * GAME FREAK COMPACT URBAN DISTRICTS, BLOCK PACKER, STONE AVENUES & DEAD-END CLOSER
 *
 * Block 4A.4 District Operations:
 *   1. Flush-to-avenue compact building rows (`packCompactBuildingRow`, 1-tile spacing, 0 driveway stems)
 *   2. Metropolis & large-city cobblestone avenues (`promoteUrbanStoneAvenues`)
 *   3. Exact 3x4 oak / 2x3 pine placement guard (`tryPlaceUrbanTree`) forbidding canopy/lamp collisions
 *   4. Bidirectional (H & V) amputated street stub pruning (`closeOrPruneDeadEndStreets`)
 *   5. Boulevard furniture (`dressBoulevardFurniture`) & barren-lot infill with open L/U house yards
 *      (`dressEmptyUrbanLots`, zero sealed 4x3 fence cages)
 */

import type { AssetUri, DisplayText } from '@francogp/auditor';

import type {
  UrbanBuildingPlacement,
  UrbanBuildingType,
  UrbanFenceStyle,
  UrbanFloorStyle,
  UrbanGardenFocus,
  UrbanPropPlacement
} from '../../types/map/poiTypes.ts';
import { getBuildingPrefabMeta } from './canonicalAssetsRegistry.ts';
import {
  composeGatedPokemonGarden,
  composeHouseBackyard,
  composeManicuredUrbanPark,
  pickVariedCityAccent
} from './parcelCityGreenSpaces.ts';
import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { CityParcelBlueprint } from './parcelRegionLayouts.ts';
import type { TreePlacement } from './wildernessVegetationEngine.ts';

export interface MutableUrbanLayoutTarget {
  readonly buildings: UrbanBuildingPlacement[];
  readonly props: UrbanPropPlacement[];
  readonly streets: { readonly x: number; readonly y: number }[];
  readonly streetKeys: Set<string>;
  readonly plazas: { readonly x: number; readonly y: number }[];
  readonly plazaKeys: Set<string>;
  readonly parkBedRects?: RectBox[];
  readonly internalTrees: TreePlacement[];
}

export interface CompactBuildingSpec {
  readonly id: DisplayText;
  readonly type: UrbanBuildingType;
  readonly metaId: string;
}

export interface CompactRowPackOptions {
  readonly board: WorldOccupancyBoard;
  readonly layout: MutableUrbanLayoutTarget;
  readonly pathGrid: boolean[][];
  readonly cityBox: RectBox;
  readonly startX: number;
  readonly endX: number;
  readonly streetY: number;
  readonly specs: readonly CompactBuildingSpec[];
  readonly rng?: () => number;
  readonly placeBuilding: (
    id: string,
    type: UrbanBuildingType,
    metaId: string,
    x: number,
    y: number,
    connectStreetY?: number
  ) => boolean;
}

const DISTRICT_TUNING = {
  minMetropolisStoneW: 26,
  minHarborStoneW: 30,
  stoneBorderInset: 2,
  stoneSouthInset: 1,
  pineW: 2,
  pineH: 3,
  oakW: 3,
  oakH: 4,
  maxTrimPasses: 20,
  alleyOpenGrassThreshold: 0.34,
  alleyFlowerThreshold: 0.58,
  alleyPotThreshold: 0.78,
  alleySaplingThreshold: 0.9,
  alleyPotVariantThreshold: 0.68,
  alleyHashMulX: 37,
  alleyHashMulY: 17,
  alleyHashMulIdx: 29,
  alleyHashMod: 100,
  furnitureMinSpacing: 6,
  lampMinSpacing: 8,
  furnitureLargeCityW: 34,
  maxBoulevardFurnitureLarge: 8,
  maxBoulevardFurnitureMedium: 4,
  gatedGardenMaxPerCity: 2,
  gatedGardenW: 6,
  gatedGardenCompactW: 5,
  gatedGardenH: 4,
  enclosedBackyardKeepProb: 0.92,
  lotScanW: 4,
  lotScanH: 4,
  lotStride: 1,
  maxLotInfillPerCity: 36,
  maxBackyardsPerCity: 2,
  propHaloRadius: 2,
  backyardKeepProb: 0.65
} as const;

const FLOWER_RED = 'poke_flowers_red.png' as AssetUri;
const FLOWER_POT = 'poke_flower_pot_circular.png' as AssetUri;
const CLAY_URN = 'poke_pot_clay_urn.png' as AssetUri;
const TREE_SAPLING = 'poke_tree_sapling.png' as AssetUri;
const SIGN_SMALL = 'poke_signpost_wood_small.png' as AssetUri;
const PINE_FILE = 'poke_tree_pine_small.png';
const OAK_FILE = 'poke_tree_oak_clean.png';

const GRASS_OPEN_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>(['grass_open']);

const PLAZA_OR_GRASS_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor',
  'plaza'
]);

function isRoadColumnInRowBand(
  board: WorldOccupancyBoard,
  x: number,
  minY: number,
  maxY: number
): boolean {
  for (let y = minY; y <= maxY; y++) {
    const owner = board.getOwner(x, y);
    if (
      owner === 'road' ||
      owner === 'ocean' ||
      owner === 'building' ||
      owner === 'mountain_cliff'
    ) {
      return true;
    }
  }
  return false;
}

function stampVariedAlleyAccent(
  board: WorldOccupancyBoard,
  layout: MutableUrbanLayoutTarget,
  fx: number,
  fy: number,
  roll: number
): void {
  if (roll < DISTRICT_TUNING.alleyOpenGrassThreshold) return;
  if (roll < DISTRICT_TUNING.alleyFlowerThreshold) {
    if (board.tryClaimProp(fx, fy, 1, 1, 0, 'flower', GRASS_OPEN_ALLOWED)) {
      layout.props.push({ type: 'flower', x: fx, y: fy, prefabFile: FLOWER_RED });
    }
    return;
  }
  if (roll < DISTRICT_TUNING.alleyPotThreshold) {
    const potFile = pickVariedCityAccent(layout.props, [FLOWER_POT, CLAY_URN, FLOWER_RED], roll);
    if (board.tryClaimProp(fx, fy, 1, 1, 0, 'flower', GRASS_OPEN_ALLOWED)) {
      layout.props.push({ type: 'flower', x: fx, y: fy, prefabFile: potFile });
    }
    return;
  }
  if (roll < DISTRICT_TUNING.alleySaplingThreshold) {
    if (board.tryClaimProp(fx, fy, 1, 1, 0, 'prop', GRASS_OPEN_ALLOWED)) {
      layout.props.push({ type: 'flower', x: fx, y: fy, prefabFile: TREE_SAPLING });
    }
    return;
  }
  if (board.tryClaimProp(fx, fy, 1, 1, 0, 'prop', GRASS_OPEN_ALLOWED)) {
    layout.props.push({ type: 'signpost', x: fx, y: fy, prefabFile: SIGN_SMALL });
  }
}

/**
 * Packs a horizontal block of buildings tightly (1-tile gap) with every doorway
 * opening directly onto `streetY` (`y = streetY - meta.height`, zero driveway stems).
 */
export function packCompactBuildingRow(opts: CompactRowPackOptions): number {
  const { board, layout, cityBox, startX, endX, streetY, specs, rng, placeBuilding } = opts;
  const minX = Math.max(cityBox.x + 2, startX);
  let curX = minX;
  const limitX = Math.min(cityBox.x + cityBox.w - 2, endX);
  let placedCount = 0;

  const placedGapXs: number[] = [];

  for (const spec of specs) {
    const meta = getBuildingPrefabMeta(spec.metaId);
    const by = streetY - meta.height;
    if (by < cityBox.y + 1) continue;

    let placed = false;
    for (let tryX = curX; tryX + meta.width <= limitX; tryX++) {
      if (isRoadColumnInRowBand(board, tryX, by, streetY - 1)) continue;
      if (placeBuilding(spec.id, spec.type, spec.metaId, tryX, by, streetY)) {
        placedGapXs.push(tryX + meta.width);
        curX = tryX + meta.width + 1;
        placedCount++;
        placed = true;
        break;
      }
    }

    if (!placed && curX > minX) {
      for (let tryX = minX; tryX + meta.width <= Math.min(curX - 1, limitX); tryX++) {
        if (isRoadColumnInRowBand(board, tryX, by, streetY - 1)) continue;
        if (placeBuilding(spec.id, spec.type, spec.metaId, tryX, by, streetY)) {
          placedGapXs.push(tryX + meta.width);
          placedCount++;
          break;
        }
      }
    }
  }

  for (let i = 0; i < placedGapXs.length; i++) {
    const fx = placedGapXs[i]!;
    if (fx >= limitX) continue;
    if (board.getOwner(fx, streetY) !== 'road') continue;
    const roll = rng
      ? rng()
      : ((fx * DISTRICT_TUNING.alleyHashMulX +
          streetY * DISTRICT_TUNING.alleyHashMulY +
          i * DISTRICT_TUNING.alleyHashMulIdx) %
          DISTRICT_TUNING.alleyHashMod) /
        DISTRICT_TUNING.alleyHashMod;
    stampVariedAlleyAccent(board, layout, fx, streetY - 1, roll);
  }

  return placedCount;
}

/**
 * Promotes interior streets of large Metropolises, large Gym Cities, and major Harbor Cities
 * to crisp autotiled cobblestone (`CANONICAL_STONE_PLAZA_BRUSH`), leaving a 2-tile dirt apron
 * at city boundaries for seamless transition onto rural dirt routes.
 */
export function promoteUrbanStoneAvenues(
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget,
  floorStyle?: UrbanFloorStyle
): void {
  if (
    bp.personality === 'starter' ||
    bp.personality === 'league_sanctuary' ||
    bp.personality === 'surf_island' ||
    bp.box.w < DISTRICT_TUNING.minMetropolisStoneW
  ) {
    return;
  }
  const isUniformFloor = floorStyle === 'full_stone_metropolis';
  const eligibleMetropolis =
    bp.personality === 'metropolis_square' && bp.box.w >= DISTRICT_TUNING.minMetropolisStoneW;
  const eligibleLargeCity =
    bp.poiType === 'city' &&
    (bp.personality === 'harbor_city' || bp.personality === 'garden_town') &&
    bp.box.w >= DISTRICT_TUNING.minHarborStoneW;
  if (!isUniformFloor && !eligibleMetropolis && !eligibleLargeCity) return;

  const inset = DISTRICT_TUNING.stoneBorderInset;
  const minX = bp.box.x + inset;
  const maxX = bp.box.x + bp.box.w - 1 - inset;
  const minY = bp.box.y + inset;
  const maxY = bp.box.y + bp.box.h - 1 - DISTRICT_TUNING.stoneSouthInset;

  for (const s of layout.streets) {
    if (s.x < minX || s.x > maxX || s.y < minY || s.y > maxY) continue;
    const key = `${s.x}_${s.y}`;
    if (!layout.plazaKeys.has(key)) {
      layout.plazaKeys.add(key);
      layout.plazas.push({ x: s.x, y: s.y });
    }
  }
}

function isAreaClearOfStructures(board: WorldOccupancyBoard, rect: RectBox): boolean {
  for (let cy = rect.y - 1; cy <= rect.y + rect.h; cy++) {
    for (let cx = rect.x - 1; cx <= rect.x + rect.w; cx++) {
      const owner = board.getOwner(cx, cy);
      if (owner === 'doorstep') return false;
      if (
        cx >= rect.x &&
        cx < rect.x + rect.w &&
        cy >= rect.y &&
        cy < rect.y + rect.h &&
        (owner === 'building' || owner === 'prop')
      ) {
        return false;
      }
    }
  }
  return true;
}

function hasVisualOverlapWithUrbanTrees(
  layout: MutableUrbanLayoutTarget,
  x: number,
  topY: number,
  w: number,
  botY: number,
  padX = 0
): boolean {
  for (const t of layout.internalTrees) {
    const tTop = t.y - (t.height - 2);
    const tBot = t.y + 1;
    const hitX = x - padX < t.x + t.width && x + w + padX > t.x;
    const hitY = topY <= tBot && botY >= tTop;
    if (hitX && hitY) return true;
  }
  return false;
}

function hasLampCollisionWithRect(
  layout: MutableUrbanLayoutTarget,
  x: number,
  topY: number,
  w: number,
  botY: number
): boolean {
  for (const p of layout.props) {
    if (p.type !== 'lamp') continue;
    const lampTop = p.y - 2;
    const lampBot = p.y;
    const hitX = p.x >= x && p.x < x + w;
    const hitY = lampTop <= botY && lampBot >= topY;
    if (hitX && hitY) return true;
  }
  return false;
}

/**
 * Places a single urban tree using its exact sprite dimensions (`2x3` pine or `3x4` oak),
 * strictly forbidding canopy/shadow overlap with any other urban tree or street lamp.
 */
export function tryPlaceUrbanTree(
  board: WorldOccupancyBoard,
  layout: MutableUrbanLayoutTarget,
  tx: number,
  ty: number,
  species: 'pine' | 'oak',
  oakFileOverride?: string
): boolean {
  const w = species === 'oak' ? DISTRICT_TUNING.oakW : DISTRICT_TUNING.pineW;
  const h = species === 'oak' ? DISTRICT_TUNING.oakH : DISTRICT_TUNING.pineH;
  const topY = ty - (h - 2);
  const botY = ty + 1;
  const padX = species === 'oak' ? 1 : 0;
  if (hasVisualOverlapWithUrbanTrees(layout, tx, topY, w, botY, padX)) return false;
  if (hasLampCollisionWithRect(layout, tx, topY, w, botY)) return false;
  if (!board.tryClaimInternalTree(tx, ty, w, h)) return false;

  layout.internalTrees.push({
    x: tx,
    y: ty,
    width: w,
    height: h,
    prefabFile: species === 'oak' ? (oakFileOverride ?? OAK_FILE) : PINE_FILE
  });
  return true;
}

function buildStreetKeepSet(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget,
  bridgeGrid?: readonly (readonly boolean[])[]
): ReadonlySet<string> {
  const keep = new Set<string>();
  const { x, y, w, h } = bp.box;

  for (const s of layout.streets) {
    if (s.x <= x || s.x >= x + w - 1 || s.y <= y || s.y >= y + h - 1) {
      keep.add(`${s.x}_${s.y}`);
    }
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (bridgeGrid?.[s.y + dy]?.[s.x + dx]) {
          keep.add(`${s.x}_${s.y}`);
        }
        if ((dx === 0 || dy === 0) && board.getOwner(s.x + dx, s.y + dy) === 'mountain_stair') {
          keep.add(`${s.x}_${s.y}`);
        }
      }
    }
  }
  if (bp.gateways.south !== undefined) {
    const gx = x + bp.gateways.south;
    for (let dx = -1; dx <= 2; dx++) {
      for (let dy = 1; dy <= 3; dy++) keep.add(`${gx + dx}_${y + h - dy}`);
    }
  }
  if (bp.gateways.north !== undefined) {
    const gx = x + bp.gateways.north;
    for (let dx = -1; dx <= 2; dx++) {
      for (let dy = 0; dy <= 2; dy++) keep.add(`${gx + dx}_${y + dy}`);
    }
  }
  if (bp.gateways.west !== undefined) {
    const gy = y + bp.gateways.west;
    for (let dx = 0; dx <= 3; dx++) {
      for (let dy = -1; dy <= 2; dy++) keep.add(`${x + dx}_${gy + dy}`);
    }
  }
  if (bp.gateways.east !== undefined) {
    const gy = y + bp.gateways.east;
    for (let dx = 1; dx <= 4; dx++) {
      for (let dy = -1; dy <= 2; dy++) keep.add(`${x + w - dx}_${gy + dy}`);
    }
  }
  for (const b of layout.buildings) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = 1; dy <= 2; dy++) keep.add(`${b.doorX + dx}_${b.doorY + dy}`);
    }
  }
  for (const p of layout.plazas) {
    if (board.getOwner(p.x, p.y) === 'plaza') {
      keep.add(`${p.x}_${p.y}`);
    }
  }
  for (const pr of layout.props) {
    if (pr.type === 'fountain' || pr.type === 'crates') {
      const r = DISTRICT_TUNING.propHaloRadius;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) keep.add(`${pr.x + dx}_${pr.y + dy}`);
      }
    }
  }
  return keep;
}

function isRemovableHorizontalCap(
  s: { readonly x: number; readonly y: number },
  streetKeys: ReadonlySet<string>,
  keep: ReadonlySet<string>
): boolean {
  const hasN = streetKeys.has(`${s.x}_${s.y - 1}`);
  const hasS = streetKeys.has(`${s.x}_${s.y + 1}`);
  const hasW = streetKeys.has(`${s.x - 1}_${s.y}`);
  const hasE = streetKeys.has(`${s.x + 1}_${s.y}`);

  const isEastTip = !hasE && hasW && hasN !== hasS;
  const isWestTip = !hasW && hasE && hasN !== hasS;
  if (!isEastTip && !isWestTip) return false;

  const partnerY = hasS ? s.y + 1 : s.y - 1;
  if (keep.has(`${s.x}_${partnerY}`)) return false;

  const outX = isEastTip ? s.x + 1 : s.x - 1;
  const inX = isEastTip ? s.x - 1 : s.x + 1;
  if (streetKeys.has(`${outX}_${partnerY}`) || !streetKeys.has(`${inX}_${partnerY}`)) return false;

  const outerY = hasS ? s.y - 1 : s.y + 1;
  const partnerOuterY = hasS ? partnerY + 1 : partnerY - 1;
  return !streetKeys.has(`${inX}_${outerY}`) && !streetKeys.has(`${inX}_${partnerOuterY}`);
}

function isRemovableVerticalCap(
  s: { readonly x: number; readonly y: number },
  streetKeys: ReadonlySet<string>,
  keep: ReadonlySet<string>
): boolean {
  const hasN = streetKeys.has(`${s.x}_${s.y - 1}`);
  const hasS = streetKeys.has(`${s.x}_${s.y + 1}`);
  const hasW = streetKeys.has(`${s.x - 1}_${s.y}`);
  const hasE = streetKeys.has(`${s.x + 1}_${s.y}`);

  const isSouthTip = !hasS && hasN && hasW !== hasE;
  const isNorthTip = !hasN && hasS && hasW !== hasE;
  if (!isSouthTip && !isNorthTip) return false;

  const partnerX = hasE ? s.x + 1 : s.x - 1;
  if (keep.has(`${partnerX}_${s.y}`)) return false;

  const outY = isSouthTip ? s.y + 1 : s.y - 1;
  const inY = isSouthTip ? s.y - 1 : s.y + 1;
  if (streetKeys.has(`${partnerX}_${outY}`) || !streetKeys.has(`${partnerX}_${inY}`)) return false;

  const outerX = hasE ? s.x - 1 : s.x + 1;
  const partnerOuterX = hasE ? partnerX + 1 : partnerX - 1;
  return !streetKeys.has(`${outerX}_${inY}`) && !streetKeys.has(`${partnerOuterX}_${inY}`);
}

/**
 * Bidirectionally prunes any horizontal or vertical amputated dead-end street tail
 * extending beyond the last anchored doorway, plaza, bridge, stair, or gateway.
 */
export function closeOrPruneDeadEndStreets(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget,
  pathGrid: boolean[][],
  bridgeGrid?: readonly (readonly boolean[])[]
): void {
  const keep = buildStreetKeepSet(board, bp, layout, bridgeGrid);

  for (let pass = 0; pass < DISTRICT_TUNING.maxTrimPasses; pass++) {
    const toRemove: { readonly x: number; readonly y: number }[] = [];

    for (const s of layout.streets) {
      if (keep.has(`${s.x}_${s.y}`)) continue;
      if (
        isRemovableHorizontalCap(s, layout.streetKeys, keep) ||
        isRemovableVerticalCap(s, layout.streetKeys, keep)
      ) {
        toRemove.push(s);
      }
    }

    if (toRemove.length === 0) break;
    for (const pt of toRemove) {
      const key = `${pt.x}_${pt.y}`;
      if (!layout.streetKeys.has(key)) continue;
      layout.streetKeys.delete(key);
      layout.plazaKeys.delete(key);
      pathGrid[pt.y]![pt.x] = false;
      if (board.getOwner(pt.x, pt.y) === 'road') {
        board.setOwner(pt.x, pt.y, 'grass_open');
      }
    }

    const remaining = layout.streets.filter((s) => layout.streetKeys.has(`${s.x}_${s.y}`));
    layout.streets.length = 0;
    for (const s of remaining) layout.streets.push(s);
    const remainingPlazas = layout.plazas.filter((p) => layout.plazaKeys.has(`${p.x}_${p.y}`));
    layout.plazas.length = 0;
    for (const p of remainingPlazas) layout.plazas.push(p);
  }
}

function isNearAnyPoint(
  points: readonly { readonly x: number; readonly y: number }[],
  x: number,
  y: number,
  minCheb: number
): boolean {
  for (const pt of points) {
    if (Math.max(Math.abs(pt.x - x), Math.abs(pt.y - y)) < minCheb) return true;
  }
  return false;
}

function isNearCityDoorstep(layout: MutableUrbanLayoutTarget, x: number, y: number): boolean {
  for (const b of layout.buildings) {
    if (Math.abs(b.doorX - x) <= 2 && Math.abs(b.doorY + 1 - y) <= 2) return true;
  }
  return false;
}

interface QuadrantFurnitureState {
  readonly board: WorldOccupancyBoard;
  readonly layout: MutableUrbanLayoutTarget;
  readonly midX: number;
  readonly rng: () => number;
  readonly placedLamps: { readonly x: number; readonly y: number }[];
  readonly placedBenches: { readonly x: number; readonly y: number }[];
}

const BENCH_FRONT_WALKABLE: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor',
  'plaza',
  'road',
  'doorstep'
]);

function isBenchNearAnchorStructure(
  layout: MutableUrbanLayoutTarget,
  sx: number,
  sy: number
): boolean {
  const maxAnchorDist = 3 as const;
  for (const b of layout.buildings) {
    const dx = sx < b.x ? b.x - sx : sx >= b.x + b.width ? sx - (b.x + b.width - 1) : 0;
    const dy = sy < b.y ? b.y - sy : sy >= b.y + b.height ? sy - (b.y + b.height - 1) : 0;
    if (dx + dy <= maxAnchorDist) return true;
  }
  for (const r of layout.parkBedRects ?? []) {
    const dx = sx < r.x ? r.x - sx : sx >= r.x + r.w ? sx - (r.x + r.w - 1) : 0;
    const dy = sy < r.y ? r.y - sy : sy >= r.y + r.h ? sy - (r.y + r.h - 1) : 0;
    if (dx + dy <= 2) return true;
  }
  return false;
}

function tryPlaceBoulevardSlot(
  state: QuadrantFurnitureState,
  slot: { readonly sx: number; readonly sy: number },
  added: number
): boolean {
  const { sx, sy } = slot;
  const { board, layout, midX, rng, placedLamps, placedBenches } = state;
  if (
    isNearAnyPoint([...placedLamps, ...placedBenches], sx, sy, DISTRICT_TUNING.furnitureMinSpacing)
  ) {
    return false;
  }

  const wantBench = added % 2 === 1 && rng() > 0.3;
  if (wantBench) {
    const touchesFence =
      board.getOwner(sx, sy - 1) === 'fence' ||
      board.getOwner(sx + 1, sy - 1) === 'fence' ||
      board.getOwner(sx, sy + 1) === 'fence' ||
      board.getOwner(sx + 1, sy + 1) === 'fence';
    const frontOpen =
      BENCH_FRONT_WALKABLE.has(board.getOwner(sx, sy + 1)) &&
      BENCH_FRONT_WALKABLE.has(board.getOwner(sx + 1, sy + 1));
    if (
      !touchesFence &&
      frontOpen &&
      isBenchNearAnchorStructure(layout, sx, sy) &&
      layout.streetKeys.has(`${sx + 1}_${sy - 1}`) &&
      !layout.streetKeys.has(`${sx + 1}_${sy}`) &&
      board.tryClaimProp(sx, sy, 2, 1, 0, 'prop', PLAZA_OR_GRASS_ALLOWED)
    ) {
      layout.props.push({ type: 'bench', x: sx, y: sy, prefabFile: 'poke_bench.png' });
      placedBenches.push({ x: sx, y: sy });
      return true;
    }
  }

  if (isNearAnyPoint(placedLamps, sx, sy, DISTRICT_TUNING.lampMinSpacing)) return false;
  if (hasVisualOverlapWithUrbanTrees(layout, sx, sy - 2, 1, sy, 1)) return false;
  const lampFile = sx < midX ? 'poke_street_lamp.png' : 'poke_street_lamp_left.png';
  if (!board.tryClaimProp(sx, sy, 1, 1, 2, 'prop', PLAZA_OR_GRASS_ALLOWED)) return false;
  layout.props.push({ type: 'lamp', x: sx, y: sy, prefabFile: lampFile });
  placedLamps.push({ x: sx, y: sy });
  return true;
}

/**
 * Adds boulevard street lamps and anchored sidewalk benches balanced across all 4 spatial
 * quadrants (NW/NE/SW/SE) so one end of town never hoards every streetlamp.
 */
export function dressBoulevardFurniture(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget,
  rng: () => number
): void {
  if (bp.box.w < DISTRICT_TUNING.minMetropolisStoneW) return;
  const maxAdditions =
    bp.box.w >= DISTRICT_TUNING.furnitureLargeCityW
      ? DISTRICT_TUNING.maxBoulevardFurnitureLarge
      : DISTRICT_TUNING.maxBoulevardFurnitureMedium;

  const placedLamps: { readonly x: number; readonly y: number }[] = layout.props
    .filter((p) => p.type === 'lamp')
    .map((p) => ({ x: p.x, y: p.y }));
  const placedBenches: { readonly x: number; readonly y: number }[] = layout.props
    .filter((p) => p.type === 'bench')
    .map((p) => ({ x: p.x, y: p.y }));

  const { x, y, w, h } = bp.box;
  const midX = x + Math.floor(w / 2);
  const midY = y + Math.floor(h / 2);

  const quadrants: { readonly sx: number; readonly sy: number }[][] = [[], [], [], []];
  for (let sy = y + 3; sy <= y + h - 3; sy++) {
    for (let sx = x + 3; sx <= x + w - 4; sx++) {
      if (!layout.streetKeys.has(`${sx}_${sy - 1}`)) continue;
      if (layout.streetKeys.has(`${sx}_${sy}`)) continue;
      if (isNearCityDoorstep(layout, sx, sy)) continue;
      const qIdx = (sy < midY ? 0 : 2) + (sx < midX ? 0 : 1);
      quadrants[qIdx]!.push({ sx, sy });
    }
  }

  // Round-robin quadrants in seeded order so NW, NE, SW, SE each receive balanced lighting & benches
  const qOrder = [0, 1, 2, 3].sort(() => rng() - 0.5);
  const pointers = [0, 0, 0, 0];
  const state: QuadrantFurnitureState = { board, layout, midX, rng, placedLamps, placedBenches };
  let added = 0;
  let progressed = true;

  while (added < maxAdditions && progressed) {
    progressed = false;
    for (const qIdx of qOrder) {
      if (added >= maxAdditions) break;
      const slots = quadrants[qIdx]!;
      while (pointers[qIdx]! < slots.length) {
        const slot = slots[pointers[qIdx]!]!;
        pointers[qIdx]!++;
        if (tryPlaceBoulevardSlot(state, slot, added)) {
          added++;
          progressed = true;
          break;
        }
      }
    }
  }
}

function stampUrbanTreeAccent(
  board: WorldOccupancyBoard,
  layout: MutableUrbanLayoutTarget,
  lx: number,
  ly: number,
  useOak: boolean
): boolean {
  if (useOak) {
    if (!tryPlaceUrbanTree(board, layout, lx, ly + 2, 'oak')) {
      return tryPlaceUrbanTree(board, layout, lx + 1, ly + 1, 'pine');
    }
    if (board.tryClaimProp(lx + 3, ly + 3, 1, 1, 0, 'flower', GRASS_OPEN_ALLOWED)) {
      layout.props.push({ type: 'flower', x: lx + 3, y: ly + 3, prefabFile: FLOWER_RED });
    }
    return true;
  }

  const first = tryPlaceUrbanTree(board, layout, lx, ly + 1, 'pine');
  const second = tryPlaceUrbanTree(board, layout, lx + 2, ly + 1, 'pine');
  if (!first && !second) return false;
  if (board.tryClaimProp(lx + 1, ly + 3, 1, 1, 0, 'flower', GRASS_OPEN_ALLOWED)) {
    layout.props.push({ type: 'flower', x: lx + 1, y: ly + 3, prefabFile: FLOWER_RED });
  }
  return true;
}

function tryPlaceGatedUrbanGardens(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget,
  rng: () => number,
  maxGardens: number,
  fenceStyle: UrbanFenceStyle
): void {
  const { x, y, w, h } = bp.box;
  let gardensPlaced = 0;
  for (const gw of [DISTRICT_TUNING.gatedGardenW, DISTRICT_TUNING.gatedGardenCompactW] as const) {
    for (
      let ly = y + 3;
      ly + DISTRICT_TUNING.gatedGardenH <= y + h - 3 && gardensPlaced < maxGardens;
      ly++
    ) {
      for (let lx = x + 3; lx + gw <= x + w - 3 && gardensPlaced < maxGardens; lx++) {
        if (
          composeGatedPokemonGarden(
            board,
            layout,
            lx,
            ly,
            gw,
            DISTRICT_TUNING.gatedGardenH,
            rng,
            fenceStyle
          )
        ) {
          gardensPlaced++;
        }
      }
    }
  }
}

function dressUrbanizedPlazaLots(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget,
  rng: () => number,
  floorStyle?: UrbanFloorStyle
): number {
  const { x, y, w, h } = bp.box;
  let parksPlaced = 0;
  let filled = 0;
  const parkDims: readonly (readonly [number, number])[] = [
    [6, 5],
    [5, 4]
  ];

  for (const [pw, ph] of parkDims) {
    for (let ly = y + 2; ly + ph <= y + h - 2 && parksPlaced < 2; ly += 2) {
      for (let lx = x + 2; lx + pw <= x + w - 2 && parksPlaced < 2; lx += 2) {
        if (!isAreaClearOfStructures(board, { x: lx, y: ly, w: pw, h: ph })) continue;
        const ok = composeManicuredUrbanPark(
          board,
          layout,
          { x: lx, y: ly, w: pw, h: ph },
          (tx, ty, sp) => tryPlaceUrbanTree(board, layout, tx, ty, sp),
          rng,
          floorStyle
        );
        if (ok) {
          parksPlaced++;
          filled++;
        }
      }
    }
  }

  // Remaining tight pockets on stone/sand receive tidy potted plants/urns only (zero wild flowers or bare trees)
  const urbanAccents: readonly AssetUri[] = [FLOWER_POT, CLAY_URN];
  for (
    let ly = y + 2;
    ly + 3 <= y + h - 2 && filled < DISTRICT_TUNING.maxLotInfillPerCity;
    ly += 2
  ) {
    for (
      let lx = x + 2;
      lx + 3 <= x + w - 2 && filled < DISTRICT_TUNING.maxLotInfillPerCity;
      lx += 3
    ) {
      if (!board.canClaimOpenGrass(lx, ly, 3, 3)) continue;
      if (!isAreaClearOfStructures(board, { x: lx, y: ly, w: 3, h: 3 })) continue;
      const asset = pickVariedCityAccent(layout.props, urbanAccents, rng());
      if (board.tryClaimProp(lx + 1, ly + 1, 1, 1, 0, 'flower', GRASS_OPEN_ALLOWED)) {
        layout.props.push({ type: 'flower', x: lx + 1, y: ly + 1, prefabFile: asset });
        filled++;
      }
    }
  }
  return filled;
}

/**
 * Eliminates barren interior flat-grass lots inside settlements by attaching house-anchored
 * enclosed side yards (capped at <=2 total fenced enclosures per city), complete gated gardens,
 * and either manicured grassy tree parks + flower pots (urbanized floors) or natural tree clusters.
 */
export function dressEmptyUrbanLots(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget,
  rng: () => number,
  gardenFocus?: UrbanGardenFocus,
  fenceStyle: UrbanFenceStyle = 'white_picket',
  floorStyle?: UrbanFloorStyle
): void {
  const existingYards = layout.props.filter((p) => p.prefabFile.includes('gate_post_l')).length;
  const yardProb =
    gardenFocus === 'enclosed_house_yards'
      ? DISTRICT_TUNING.enclosedBackyardKeepProb
      : DISTRICT_TUNING.backyardKeepProb;
  const reservedForGardens = gardenFocus === 'gated_pokemon_park' ? 1 : 0;
  const maxHouseYards = Math.max(
    existingYards,
    DISTRICT_TUNING.maxBackyardsPerCity - reservedForGardens
  );
  let yardsPlaced = existingYards;
  for (const b of layout.buildings) {
    if (yardsPlaced >= maxHouseYards) break;
    if (b.type !== 'house' && b.type !== 'condo') continue;
    if (rng() > yardProb) continue;
    if (composeHouseBackyard(board, layout, b, rng, fenceStyle)) {
      yardsPlaced++;
    }
  }

  const remainingFencedSlots = Math.max(0, DISTRICT_TUNING.maxBackyardsPerCity - yardsPlaced);
  const desiredGardens =
    gardenFocus === 'gated_pokemon_park' ? DISTRICT_TUNING.gatedGardenMaxPerCity : 1;
  const maxGardens = Math.min(desiredGardens, remainingFencedSlots);
  if (maxGardens > 0) {
    tryPlaceGatedUrbanGardens(board, bp, layout, rng, maxGardens, fenceStyle);
  }

  if (floorStyle === 'full_stone_metropolis' || floorStyle === 'coastal_sand_plaza') {
    dressUrbanizedPlazaLots(board, bp, layout, rng, floorStyle);
    return;
  }

  const { x, y, w, h } = bp.box;
  const lotW = DISTRICT_TUNING.lotScanW;
  const lotH = DISTRICT_TUNING.lotScanH;
  let filled = 0;
  let styleIdx = Math.floor(rng() * 3);

  for (
    let ly = y + 2;
    ly + lotH <= y + h - 2 && filled < DISTRICT_TUNING.maxLotInfillPerCity;
    ly += DISTRICT_TUNING.lotStride
  ) {
    for (
      let lx = x + 2;
      lx + lotW <= x + w - 2 && filled < DISTRICT_TUNING.maxLotInfillPerCity;
      lx += DISTRICT_TUNING.lotStride
    ) {
      if (!board.canClaimOpenGrass(lx, ly, lotW, lotH)) continue;
      if (!isAreaClearOfStructures(board, { x: lx, y: ly, w: lotW, h: lotH })) continue;

      const useOak = styleIdx % 2 === 0 && rng() > 0.35;
      const ok =
        stampUrbanTreeAccent(board, layout, lx, ly, useOak) ||
        stampUrbanTreeAccent(board, layout, lx, ly, false);
      if (ok) {
        styleIdx++;
        filled++;
      }
    }
  }

  // Fallback compact 3x3 pine/flower sweep catching any tight leftover grassy interior pocket
  for (let ly = y + 2; ly + 3 <= y + h - 2 && filled < DISTRICT_TUNING.maxLotInfillPerCity; ly++) {
    for (
      let lx = x + 2;
      lx + 3 <= x + w - 2 && filled < DISTRICT_TUNING.maxLotInfillPerCity;
      lx++
    ) {
      if (!board.canClaimOpenGrass(lx, ly, 3, 3)) continue;
      if (!isAreaClearOfStructures(board, { x: lx, y: ly, w: 3, h: 3 })) continue;
      const pineOk = tryPlaceUrbanTree(board, layout, lx, ly + 1, 'pine');
      const accentFile = filled % 2 === 0 ? FLOWER_POT : TREE_SAPLING;
      const flowerOk = board.tryClaimProp(lx + 1, ly + 2, 1, 1, 0, 'flower', GRASS_OPEN_ALLOWED);
      if (flowerOk) {
        layout.props.push({ type: 'flower', x: lx + 1, y: ly + 2, prefabFile: accentFile });
      }
      if (pineOk || flowerOk) filled++;
    }
  }

  // Plateau / open surface garden sweep: dress empty mountain_floor pockets with pots, urns & saplings
  const plateauGardenAssets: readonly AssetUri[] = [FLOWER_POT, CLAY_URN, TREE_SAPLING, FLOWER_RED];
  for (
    let ly = y + 2;
    ly + 3 <= y + h - 2 && filled < DISTRICT_TUNING.maxLotInfillPerCity;
    ly += DISTRICT_TUNING.lotStride
  ) {
    for (
      let lx = x + 2;
      lx + 3 <= x + w - 2 && filled < DISTRICT_TUNING.maxLotInfillPerCity;
      lx += DISTRICT_TUNING.lotStride
    ) {
      if (!board.canClaimOpenSurface(lx, ly, 3, 3)) continue;
      if (!isAreaClearOfStructures(board, { x: lx, y: ly, w: 3, h: 3 })) continue;
      const asset = pickVariedCityAccent(layout.props, plateauGardenAssets, rng());
      const pType: UrbanPropPlacement['type'] = asset === TREE_SAPLING ? 'bush' : 'flower';
      if (
        board.tryClaimProp(
          lx + 1,
          ly + 1,
          1,
          1,
          0,
          pType === 'bush' ? 'prop' : 'flower',
          PLAZA_OR_GRASS_ALLOWED
        )
      ) {
        layout.props.push({ type: pType, x: lx + 1, y: ly + 1, prefabFile: asset });
        styleIdx++;
        filled++;
      }
    }
  }
}
