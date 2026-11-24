/**
 * test_aventura/logic/map/parcelCityDistricts.ts
 *
 * GAME FREAK COMPACT URBAN DISTRICTS, BLOCK PACKER & STONE AVENUE ENGINE
 *
 * Elevates Parcel-First settlements from sparse open lawns to authentic FireRed
 * urban compositions (Celadon, Cerulean, Viridian, Fuchsia, Vermilion):
 *   1. Flush-to-avenue compact building rows (`packCompactBuildingRow`, 1-tile spacing, 0 driveway stems)
 *   2. Metropolis & large-port stone avenues (`promoteUrbanStoneAvenues`) using CANONICAL_STONE_PLAZA_BRUSH
 *   3. Purposeful urban micro-districts (`urban_grove`, `urban_pond_park`, `patio_garden`, `civic_plaza`)
 *   4. Dead-end secondary street stub trimming (`trimDeadEndStreetStubs`)
 */

import type { AssetUri, DisplayText } from '@francogp/auditor';

import type {
  UrbanBuildingPlacement,
  UrbanBuildingType,
  UrbanPropPlacement
} from '../../types/map/poiTypes.ts';
import { getBuildingPrefabMeta } from './canonicalAssetsRegistry.ts';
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
  groveMinW: 7,
  groveMinH: 6,
  pineW: 2,
  pineH: 3,
  oakW: 3,
  oakH: 4,
  maxTrimPasses: 16,
  pondMinCityW: 26,
  pondMinCityH: 20,
  pondW: 5,
  pondH: 4,
  pondEdgeMargin: 3,
  pondGateClearance: 3,
  maxUrbanPondsSmall: 0,
  maxUrbanPondsMedium: 2,
  maxUrbanPondsLarge: 3,
  mediumWorldThreshold: 200,
  largeWorldThreshold: 320,
  alleyOpenGrassThreshold: 0.34,
  alleyFlowerThreshold: 0.58,
  alleyPotThreshold: 0.78,
  alleySaplingThreshold: 0.9,
  furnitureMinSpacing: 6,
  maxBoulevardFurnitureLarge: 6,
  maxBoulevardFurnitureMedium: 3,
  lotScanW: 4,
  lotScanH: 4,
  lotStride: 1,
  maxLotInfillPerCity: 12,
  perimeterMaxTrees: 6,
  perimeterTreeSkipProb: 0.72,
  perimeterPineProb: 0.4,
  fenceProximityX: 6,
  fenceProximityY: 5
} as const;

const FENCE_TL = 'poke_fence_white_corner_tl.png' as AssetUri;
const FENCE_TR = 'poke_fence_white_corner_tr.png' as AssetUri;
const FENCE_BL = 'poke_fence_white_corner_bl.png' as AssetUri;
const FENCE_BR = 'poke_fence_white_corner_br.png' as AssetUri;
const FENCE_H = 'poke_fence_white_h_mid.png' as AssetUri;
const FENCE_V_L = 'poke_fence_white_v_left.png' as AssetUri;
const FENCE_V_R = 'poke_fence_white_v_right.png' as AssetUri;
const FLOWER_RED = 'poke_flowers_red.png' as AssetUri;
const FLOWER_POT = 'poke_flower_pot_circular.png' as AssetUri;
const CLAY_URN = 'poke_pot_clay_urn.png' as AssetUri;
const TREE_SAPLING = 'poke_tree_sapling.png' as AssetUri;
const SIGN_SMALL = 'poke_signpost_wood_small.png' as AssetUri;
const PINE_FILE = 'poke_tree_pine_small.png';
const OAK_FILE = 'poke_tree_oak_clean.png';

const GRASS_OR_FLOOR_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor'
]);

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
    if (owner === 'road' || owner === 'ocean' || owner === 'building') return true;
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
    if (board.tryClaimProp(fx, fy, 1, 1, 0, 'flower', GRASS_OR_FLOOR_ALLOWED)) {
      layout.props.push({ type: 'flower', x: fx, y: fy, prefabFile: FLOWER_RED });
    }
    return;
  }
  if (roll < DISTRICT_TUNING.alleyPotThreshold) {
    const potFile = roll < 0.68 ? FLOWER_POT : CLAY_URN;
    if (board.tryClaimProp(fx, fy, 1, 1, 0, 'flower', GRASS_OR_FLOOR_ALLOWED)) {
      layout.props.push({ type: 'flower', x: fx, y: fy, prefabFile: potFile });
    }
    return;
  }
  if (roll < DISTRICT_TUNING.alleySaplingThreshold) {
    if (board.tryClaimProp(fx, fy, 1, 1, 0, 'prop', GRASS_OR_FLOOR_ALLOWED)) {
      layout.props.push({ type: 'flower', x: fx, y: fy, prefabFile: TREE_SAPLING });
    }
    return;
  }
  if (board.tryClaimProp(fx, fy, 1, 1, 0, 'prop', GRASS_OR_FLOOR_ALLOWED)) {
    layout.props.push({ type: 'signpost', x: fx, y: fy, prefabFile: SIGN_SMALL });
  }
}

/**
 * Packs a horizontal block of buildings tightly (1-tile gap) with every doorway
 * opening directly onto `streetY` (`y = streetY - meta.height`, zero driveway stems),
 * automatically stepping cleanly around intersecting vertical avenues or ponds.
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

    // Backfill pockets skipped earlier around gateways or monumental landmarks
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

  // Accent narrow 1-tile alleys beside facades with non-repetitive FireRed micro-details
  for (let i = 0; i < placedGapXs.length; i++) {
    const fx = placedGapXs[i]!;
    if (fx >= limitX) continue;
    if (board.getOwner(fx, streetY) !== 'road') continue;
    const roll = rng ? rng() : ((fx * 37 + streetY * 17 + i * 29) % 100) / 100;
    stampVariedAlleyAccent(board, layout, fx, streetY - 1, roll);
  }

  return placedCount;
}

/**
 * Promotes interior streets of large Metropolises, large Gym Cities, and major Harbor Cities
 * to crisp autotiled cobblestone (`CANONICAL_STONE_PLAZA_BRUSH`), leaving a 2-tile dirt apron
 * at city boundaries for seamless transition onto rural dirt routes. Rustic towns stay dirt.
 */
export function promoteUrbanStoneAvenues(
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget
): void {
  const eligibleMetropolis =
    bp.personality === 'metropolis_square' && bp.box.w >= DISTRICT_TUNING.minMetropolisStoneW;
  const eligibleLargeCity =
    bp.poiType === 'city' &&
    (bp.personality === 'harbor_city' || bp.personality === 'garden_town') &&
    bp.box.w >= DISTRICT_TUNING.minHarborStoneW;
  if (!eligibleMetropolis && !eligibleLargeCity) return;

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

function resolveClosedFenceSprite(
  dx: number,
  dy: number,
  w: number,
  h: number
): { readonly sprite: AssetUri; readonly propType: 'fence_h' | 'fence_v' } {
  const isTop = dy === 0;
  const isBot = dy === h - 1;
  const isLeft = dx === 0;
  const isRight = dx === w - 1;
  if (isTop && isLeft) return { sprite: FENCE_TL, propType: 'fence_h' };
  if (isTop && isRight) return { sprite: FENCE_TR, propType: 'fence_h' };
  if (isBot && isLeft) return { sprite: FENCE_BL, propType: 'fence_h' };
  if (isBot && isRight) return { sprite: FENCE_BR, propType: 'fence_h' };
  if (isLeft) return { sprite: FENCE_V_L, propType: 'fence_v' };
  if (isRight) return { sprite: FENCE_V_R, propType: 'fence_v' };
  return { sprite: FENCE_H, propType: 'fence_h' };
}

function isAreaClearOfStructures(board: WorldOccupancyBoard, rect: RectBox): boolean {
  for (let cy = rect.y - 1; cy <= rect.y + rect.h; cy++) {
    for (let cx = rect.x - 1; cx <= rect.x + rect.w; cx++) {
      const owner = board.getOwner(cx, cy);
      if (owner === 'building' || owner === 'prop' || owner === 'doorstep') return false;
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
  species: 'pine' | 'oak'
): boolean {
  const w = species === 'oak' ? DISTRICT_TUNING.oakW : DISTRICT_TUNING.pineW;
  const h = species === 'oak' ? DISTRICT_TUNING.oakH : DISTRICT_TUNING.pineH;
  const topY = ty - (h - 2);
  const botY = ty + 1;
  // Require 1-tile lateral cushion for broad oaks so ground shadows never clip neighbors
  const padX = species === 'oak' ? 1 : 0;
  if (hasVisualOverlapWithUrbanTrees(layout, tx, topY, w, botY, padX)) return false;
  if (hasLampCollisionWithRect(layout, tx, topY, w, botY)) return false;
  if (!board.tryClaimInternalTree(tx, ty, w, h)) return false;

  layout.internalTrees.push({
    x: tx,
    y: ty,
    width: w,
    height: h,
    prefabFile: species === 'oak' ? OAK_FILE : PINE_FILE
  });
  return true;
}

/**
 * Stamps a walkable FireRed Viridian-style fenced urban pine grove (open 2-tile front
 * entrance on the south side so the player can step in — never a sealed prison cage!).
 */
export function composeUrbanGrove(
  board: WorldOccupancyBoard,
  layout: MutableUrbanLayoutTarget,
  rect: RectBox
): boolean {
  if (rect.w < DISTRICT_TUNING.groveMinW || rect.h < DISTRICT_TUNING.groveMinH) return false;
  if (!board.canClaim(rect.x, rect.y, rect.w, rect.h, GRASS_OR_FLOOR_ALLOWED)) return false;
  if (!isAreaClearOfStructures(board, rect)) return false;

  const gateStartDx = Math.floor(rect.w / 2) - 1;
  const gateEndDx = gateStartDx + 1;

  // Stamp walkable white picket frame with a 2-tile central south entrance
  for (let dy = 0; dy < rect.h; dy++) {
    for (let dx = 0; dx < rect.w; dx++) {
      const onEdge = dy === 0 || dy === rect.h - 1 || dx === 0 || dx === rect.w - 1;
      if (!onEdge) continue;
      if (dy === rect.h - 1 && dx >= gateStartDx && dx <= gateEndDx) continue;
      const { sprite, propType } = resolveClosedFenceSprite(dx, dy, rect.w, rect.h);
      if (board.tryClaimProp(rect.x + dx, rect.y + dy, 1, 1, 0, 'fence', GRASS_OR_FLOOR_ALLOWED)) {
        layout.props.push({
          type: propType,
          x: rect.x + dx,
          y: rect.y + dy,
          prefabFile: sprite
        });
      }
    }
  }

  // Pack 2x3 evergreen pines cleanly inside the grove with zero overlap
  const pineY = rect.y + 2;
  for (let tx = rect.x + 1; tx + DISTRICT_TUNING.pineW <= rect.x + rect.w - 1; tx += 2) {
    tryPlaceUrbanTree(board, layout, tx, pineY, 'pine');
  }

  // Line inner flower accents flanking the entrance
  const flowerY = rect.y + rect.h - 2;
  if (flowerY > pineY + 1) {
    for (let fx = rect.x + 1; fx < rect.x + rect.w - 1; fx++) {
      if (fx >= rect.x + gateStartDx && fx <= rect.x + gateEndDx) continue;
      if (board.tryClaimProp(fx, flowerY, 1, 1, 0, 'flower', GRASS_OR_FLOOR_ALLOWED)) {
        layout.props.push({ type: 'flower', x: fx, y: flowerY, prefabFile: FLOWER_RED });
      }
    }
  }

  return true;
}

/**
 * Dresses the banks around a carved freshwater urban pond with benches, flower clusters,
 * and a waterside street lamp (never blocking water or placing floating fence rows).
 */
export function dressUrbanPondPark(
  board: WorldOccupancyBoard,
  layout: MutableUrbanLayoutTarget,
  pond: RectBox
): void {
  // Benches along the north bank overlooking the water
  const northBenchY = pond.y - 1;
  if (board.tryClaimProp(pond.x + 1, northBenchY, 2, 1, 0, 'prop', PLAZA_OR_GRASS_ALLOWED)) {
    layout.props.push({
      type: 'bench',
      x: pond.x + 1,
      y: northBenchY,
      prefabFile: 'poke_bench.png'
    });
  }

  // Rhythmic red flower clusters framing west, east, and south banks
  const flowerSpots: readonly (readonly [number, number])[] = [
    [pond.x - 1, pond.y + 1],
    [pond.x - 1, pond.y + 2],
    [pond.x + pond.w, pond.y + 1],
    [pond.x + pond.w, pond.y + 2],
    [pond.x + 1, pond.y + pond.h],
    [pond.x + 2, pond.y + pond.h],
    [pond.x + 3, pond.y + pond.h]
  ];
  for (const [fx, fy] of flowerSpots) {
    if (board.tryClaimProp(fx, fy, 1, 1, 0, 'flower', GRASS_OR_FLOOR_ALLOWED)) {
      layout.props.push({ type: 'flower', x: fx, y: fy, prefabFile: FLOWER_RED });
    }
  }

  // Single lakeside street lamp on the north-west corner
  if (board.tryClaimProp(pond.x - 1, northBenchY, 1, 1, 2, 'prop', PLAZA_OR_GRASS_ALLOWED)) {
    layout.props.push({
      type: 'lamp',
      x: pond.x - 1,
      y: northBenchY,
      prefabFile: 'poke_street_lamp.png'
    });
  }
}

/**
 * Carves clean 5x4 freshwater urban ponds inside 1-3 eligible large settlements
 * (Viridian / Celadon / Fuchsia style) prior to geological water autotiling.
 */
export function carveUrbanCityPonds(
  terrain: ('water' | 'water_deep' | 'sand' | 'grass')[][],
  cities: readonly CityParcelBlueprint[],
  W: number,
  H: number,
  rng: () => number
): ReadonlyMap<DisplayText, RectBox> {
  const pondsByCity = new Map<DisplayText, RectBox>();
  const dim = Math.max(W, H);
  const maxPonds =
    dim >= DISTRICT_TUNING.largeWorldThreshold
      ? DISTRICT_TUNING.maxUrbanPondsLarge
      : dim >= DISTRICT_TUNING.mediumWorldThreshold
        ? DISTRICT_TUNING.maxUrbanPondsMedium
        : DISTRICT_TUNING.maxUrbanPondsSmall;
  if (maxPonds === 0) return pondsByCity;

  for (const city of cities) {
    if (pondsByCity.size >= maxPonds) break;
    if (city.elevation > 0 || city.isSurfOnly || city.hasPort) continue;
    if (city.personality !== 'metropolis_square' && city.personality !== 'garden_town') continue;
    if (city.box.w < DISTRICT_TUNING.pondMinCityW || city.box.h < DISTRICT_TUNING.pondMinCityH) {
      continue;
    }

    const pondRect = findSafeUrbanPondRect(terrain, city, W, H, rng);
    if (!pondRect) continue;

    for (let dy = 0; dy < pondRect.h; dy++) {
      for (let dx = 0; dx < pondRect.w; dx++) {
        terrain[pondRect.y + dy]![pondRect.x + dx] = 'water';
      }
    }
    pondsByCity.set(city.id, pondRect);
  }

  return pondsByCity;
}

function isPondClearOfGateways(city: CityParcelBlueprint, rect: RectBox): boolean {
  const { x, y } = city.box;
  const pad = DISTRICT_TUNING.pondGateClearance;
  const g = city.gateways;
  if (g.north !== undefined) {
    const gx = x + g.north;
    if (rect.x <= gx + 1 + pad && rect.x + rect.w + pad >= gx) return false;
  }
  if (g.south !== undefined) {
    const gx = x + g.south;
    if (rect.x <= gx + 1 + pad && rect.x + rect.w + pad >= gx) return false;
  }
  if (g.west !== undefined) {
    const gy = y + g.west;
    if (rect.y <= gy + 1 + pad && rect.y + rect.h + pad >= gy) return false;
  }
  if (g.east !== undefined) {
    const gy = y + g.east;
    if (rect.y <= gy + 1 + pad && rect.y + rect.h + pad >= gy) return false;
  }
  return true;
}

function findSafeUrbanPondRect(
  terrain: readonly (readonly ('water' | 'water_deep' | 'sand' | 'grass')[])[],
  city: CityParcelBlueprint,
  W: number,
  H: number,
  rng: () => number
): RectBox | null {
  const { x, y, w, h } = city.box;
  const pw = DISTRICT_TUNING.pondW;
  const ph = DISTRICT_TUNING.pondH;
  const marginX = w >= 34 ? 5 : DISTRICT_TUNING.pondEdgeMargin;
  const marginY = h >= 24 ? 5 : DISTRICT_TUNING.pondEdgeMargin;
  const leftX = x + marginX;
  const rightX = x + w - marginX - pw;
  const botY = y + h - marginY - ph;

  const candidates: readonly RectBox[] =
    rng() > 0.5
      ? [
          { x: leftX, y: botY, w: pw, h: ph },
          { x: rightX, y: botY, w: pw, h: ph }
        ]
      : [
          { x: rightX, y: botY, w: pw, h: ph },
          { x: leftX, y: botY, w: pw, h: ph }
        ];

  for (const cand of candidates) {
    if (cand.x < 4 || cand.x + cand.w >= W - 4 || cand.y < 4 || cand.y + cand.h >= H - 4) {
      continue;
    }
    if (!isPondClearOfGateways(city, cand)) continue;
    let allDryGrass = true;
    for (let cy = cand.y - 2; cy <= cand.y + cand.h + 1 && allDryGrass; cy++) {
      for (let cx = cand.x - 2; cx <= cand.x + cand.w + 1; cx++) {
        if (terrain[cy]?.[cx] !== 'grass') {
          allDryGrass = false;
          break;
        }
      }
    }
    if (allDryGrass) return cand;
  }
  return null;
}

function buildStreetKeepSet(
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget
): ReadonlySet<string> {
  const keep = new Set<string>();
  const { x, y, w, h } = bp.box;

  // Keep outer 1-tile border + declared cardinal gateway aprons (so interior south dead-ends trim cleanly!)
  for (const s of layout.streets) {
    if (s.x <= x || s.x >= x + w - 1 || s.y <= y || s.y >= y + h - 1) {
      keep.add(`${s.x}_${s.y}`);
    }
  }
  if (bp.gateways.south !== undefined) {
    const gx = x + bp.gateways.south;
    for (let dx = -1; dx <= 2; dx++) {
      for (let dy = 1; dy <= 3; dy++) {
        keep.add(`${gx + dx}_${y + h - dy}`);
      }
    }
  }
  if (bp.gateways.north !== undefined) {
    const gx = x + bp.gateways.north;
    for (let dx = -1; dx <= 2; dx++) {
      for (let dy = 0; dy <= 2; dy++) {
        keep.add(`${gx + dx}_${y + dy}`);
      }
    }
  }
  if (bp.gateways.west !== undefined) {
    const gy = y + bp.gateways.west;
    for (let dx = 0; dx <= 3; dx++) {
      for (let dy = -1; dy <= 2; dy++) {
        keep.add(`${x + dx}_${gy + dy}`);
      }
    }
  }
  if (bp.gateways.east !== undefined) {
    const gy = y + bp.gateways.east;
    for (let dx = 1; dx <= 4; dx++) {
      for (let dy = -1; dy <= 2; dy++) {
        keep.add(`${x + w - dx}_${gy + dy}`);
      }
    }
  }
  // Keep every building doorstep (plus 1-tile horizontal flank for 2-wide continuity)
  for (const b of layout.buildings) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = 1; dy <= 2; dy++) {
        keep.add(`${b.doorX + dx}_${b.doorY + dy}`);
      }
    }
  }
  // Keep plaza adjacency
  for (const p of layout.plazas) {
    keep.add(`${p.x}_${p.y}`);
  }
  return keep;
}

function isRemovableDeadEndCell(
  s: { readonly x: number; readonly y: number },
  streetKeys: ReadonlySet<string>,
  keep: ReadonlySet<string>,
  protectedY: number
): boolean {
  if (s.y >= protectedY && s.y <= protectedY + 2) return false;
  if (keep.has(`${s.x}_${s.y}`)) return false;

  const hasN = streetKeys.has(`${s.x}_${s.y - 1}`);
  const hasS = streetKeys.has(`${s.x}_${s.y + 1}`);
  const hasW = streetKeys.has(`${s.x - 1}_${s.y}`);
  const hasE = streetKeys.has(`${s.x + 1}_${s.y}`);

  // Trim only a clean 2-row horizontal dead-end cap where the inward neighbor is also a clean 2-row run
  const isEastTip = !hasE && hasW && hasN !== hasS;
  const isWestTip = !hasW && hasE && hasN !== hasS;
  if (!isEastTip && !isWestTip) return false;

  const partnerY = hasS ? s.y + 1 : s.y - 1;
  if (keep.has(`${s.x}_${partnerY}`)) return false;

  const outX = isEastTip ? s.x + 1 : s.x - 1;
  const inX = isEastTip ? s.x - 1 : s.x + 1;
  if (streetKeys.has(`${outX}_${partnerY}`)) return false;
  if (!streetKeys.has(`${inX}_${partnerY}`)) return false;
  // Never trim right next to a perpendicular vertical branch (prevents 2x2 diagonal pinches)
  const outerY = hasS ? s.y - 1 : s.y + 1;
  const partnerOuterY = hasS ? partnerY + 1 : partnerY - 1;
  if (streetKeys.has(`${inX}_${outerY}`) || streetKeys.has(`${inX}_${partnerOuterY}`)) {
    return false;
  }
  return true;
}

/**
 * Trims unanchored secondary street dead-end tails (such as excess road extending past
 * the last building in a city block) while preserving all 2-wide corridors and gateways.
 */
export function trimDeadEndStreetStubs(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget,
  pathGrid: boolean[][],
  protectedY: number
): void {
  const keep = buildStreetKeepSet(bp, layout);

  for (let pass = 0; pass < DISTRICT_TUNING.maxTrimPasses; pass++) {
    let trimmed = false;
    const toRemove: { x: number; y: number }[] = [];

    for (const s of layout.streets) {
      if (isRemovableDeadEndCell(s, layout.streetKeys, keep, protectedY)) {
        toRemove.push(s);
      }
    }

    if (toRemove.length === 0) break;
    for (const pt of toRemove) {
      const key = `${pt.x}_${pt.y}`;
      if (!layout.streetKeys.has(key)) continue;
      layout.streetKeys.delete(key);
      pathGrid[pt.y]![pt.x] = false;
      if (board.getOwner(pt.x, pt.y) === 'road') {
        board.setOwner(pt.x, pt.y, 'grass_open');
      }
      trimmed = true;
    }
    if (!trimmed) break;

    const remaining = layout.streets.filter((s) => layout.streetKeys.has(`${s.x}_${s.y}`));
    layout.streets.length = 0;
    for (const s of remaining) layout.streets.push(s);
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

/**
 * Adds rhythmic boulevard street lamps (correctly oriented left/right) and sidewalk
 * benches along major avenues of cities and metropolises without obstructing doors or exits.
 */
export function dressBoulevardFurniture(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget,
  rng: () => number
): void {
  if (bp.box.w < DISTRICT_TUNING.minMetropolisStoneW) return;
  const maxAdditions =
    bp.box.w >= 34
      ? DISTRICT_TUNING.maxBoulevardFurnitureLarge
      : DISTRICT_TUNING.maxBoulevardFurnitureMedium;

  const placedPoints: { readonly x: number; readonly y: number }[] = layout.props
    .filter((p) => p.type === 'lamp' || p.type === 'bench')
    .map((p) => ({ x: p.x, y: p.y }));

  const { x, y, w, h } = bp.box;
  const midX = x + Math.floor(w / 2);
  let added = 0;

  // Scan grass/plaza edges immediately south of horizontal street segments
  for (let sy = y + 3; sy <= y + h - 3 && added < maxAdditions; sy++) {
    for (let sx = x + 3; sx <= x + w - 4 && added < maxAdditions; sx++) {
      if (!layout.streetKeys.has(`${sx}_${sy - 1}`)) continue;
      if (layout.streetKeys.has(`${sx}_${sy}`)) continue;
      if (isNearCityDoorstep(layout, sx, sy)) continue;
      if (isNearAnyPoint(placedPoints, sx, sy, DISTRICT_TUNING.furnitureMinSpacing)) continue;

      const placeBench = added % 2 === 1 && rng() > 0.35;
      if (placeBench) {
        // Benches on boulevards MUST sit flush along a paved street (both cells bordering road)
        if (
          layout.streetKeys.has(`${sx + 1}_${sy - 1}`) &&
          !layout.streetKeys.has(`${sx + 1}_${sy}`) &&
          board.tryClaimProp(sx, sy, 2, 1, 0, 'prop', PLAZA_OR_GRASS_ALLOWED)
        ) {
          layout.props.push({ type: 'bench', x: sx, y: sy, prefabFile: 'poke_bench.png' });
          placedPoints.push({ x: sx, y: sy });
          added++;
        }
        continue;
      }

      // Street lamps strictly forbid touching any urban tree canopy or trunk
      if (hasVisualOverlapWithUrbanTrees(layout, sx, sy - 2, 1, sy, 1)) continue;
      const lampFile = sx < midX ? 'poke_street_lamp.png' : 'poke_street_lamp_left.png';
      if (board.tryClaimProp(sx, sy, 1, 1, 2, 'prop', PLAZA_OR_GRASS_ALLOWED)) {
        layout.props.push({ type: 'lamp', x: sx, y: sy, prefabFile: lampFile });
        placedPoints.push({ x: sx, y: sy });
        added++;
      }
    }
  }
}

function stampOpenFlowerGarden(
  board: WorldOccupancyBoard,
  layout: MutableUrbanLayoutTarget,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  if (!board.canClaim(rx, ry, rw, rh, GRASS_OR_FLOOR_ALLOWED)) return false;
  if (!isAreaClearOfStructures(board, { x: rx, y: ry, w: rw, h: rh })) return false;

  const gateDx = Math.floor(rw / 2);
  for (let dy = 0; dy < rh; dy++) {
    for (let dx = 0; dx < rw; dx++) {
      const cx = rx + dx;
      const cy = ry + dy;
      const onEdge = dy === 0 || dy === rh - 1 || dx === 0 || dx === rw - 1;
      if (!onEdge) {
        if (board.tryClaimProp(cx, cy, 1, 1, 0, 'flower', GRASS_OR_FLOOR_ALLOWED)) {
          layout.props.push({ type: 'flower', x: cx, y: cy, prefabFile: FLOWER_RED });
        }
        continue;
      }
      // Leave a walkable opening on the bottom center when wide enough (>= 6)
      if (rw >= DISTRICT_TUNING.groveMinH && dy === rh - 1 && (dx === gateDx - 1 || dx === gateDx))
        continue;
      const { sprite, propType } = resolveClosedFenceSprite(dx, dy, rw, rh);
      if (board.tryClaimProp(cx, cy, 1, 1, 0, 'fence', GRASS_OR_FLOOR_ALLOWED)) {
        layout.props.push({ type: propType, x: cx, y: cy, prefabFile: sprite });
      }
    }
  }
  return true;
}

function stampUrbanTreeAccent(
  board: WorldOccupancyBoard,
  layout: MutableUrbanLayoutTarget,
  lx: number,
  ly: number,
  useOak: boolean
): boolean {
  if (useOak) {
    // Single majestic 3x4 oak (never crammed into overlapping rows!)
    if (!tryPlaceUrbanTree(board, layout, lx, ly + 2, 'oak')) {
      return tryPlaceUrbanTree(board, layout, lx + 1, ly + 1, 'pine');
    }
    if (board.tryClaimProp(lx + 3, ly + 3, 1, 1, 0, 'flower', GRASS_OR_FLOOR_ALLOWED)) {
      layout.props.push({ type: 'flower', x: lx + 3, y: ly + 3, prefabFile: FLOWER_RED });
    }
    return true;
  }

  // Clean pair of 2x3 evergreen pines (exact width 2, zero shadow overlap)
  const first = tryPlaceUrbanTree(board, layout, lx, ly + 1, 'pine');
  const second = tryPlaceUrbanTree(board, layout, lx + 2, ly + 1, 'pine');
  if (!first && !second) return false;
  if (board.tryClaimProp(lx + 1, ly + 3, 1, 1, 0, 'flower', GRASS_OR_FLOOR_ALLOWED)) {
    layout.props.push({ type: 'flower', x: lx + 1, y: ly + 3, prefabFile: FLOWER_RED });
  }
  return true;
}

/**
 * Eliminates barren interior flat-grass lots inside settlements by adding restrained
 * FireRed greenery: single 3x4 oaks, clean 2x3 pine pairs, or at most one fenced flowerbed
 * (NEVER floating benches or lamps in open pasture!).
 */
export function dressEmptyUrbanLots(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget,
  rng: () => number
): void {
  const { x, y, w, h } = bp.box;
  const lotW = DISTRICT_TUNING.lotScanW;
  const lotH = DISTRICT_TUNING.lotScanH;
  let filled = 0;
  let placedMiniGarden = false;
  let styleIdx = Math.floor(rng() * 3);

  const hasNearbyFence = (lx: number, ly: number): boolean =>
    layout.props.some(
      (p) =>
        (p.type === 'fence_h' || p.type === 'fence_v') &&
        Math.abs(p.x - lx) <= DISTRICT_TUNING.fenceProximityX &&
        Math.abs(p.y - ly) <= DISTRICT_TUNING.fenceProximityY
    );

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
      let ok: boolean;
      if (styleIdx % 3 === 2 && !placedMiniGarden && !hasNearbyFence(lx, ly)) {
        ok = stampOpenFlowerGarden(board, layout, lx, ly, 4, 3);
        if (ok) placedMiniGarden = true;
      } else {
        ok = stampUrbanTreeAccent(board, layout, lx, ly, useOak);
      }
      if (!ok) {
        ok = stampUrbanTreeAccent(board, layout, lx, ly, false);
      }
      if (ok) {
        styleIdx++;
        filled++;
      }
    }
  }
}

function isClearOfGatewaysForTree(bp: CityParcelBlueprint, tx: number, ty: number): boolean {
  const { x, y, w, h } = bp.box;
  const g = bp.gateways;
  if (g.north !== undefined && ty <= y + 4 && Math.abs(tx - (x + g.north)) <= 4) return false;
  if (g.south !== undefined && ty >= y + h - 5 && Math.abs(tx - (x + g.south)) <= 4) return false;
  if (g.west !== undefined && tx <= x + 4 && Math.abs(ty - (y + g.west)) <= 4) return false;
  if (g.east !== undefined && tx >= x + w - 5 && Math.abs(ty - (y + g.east)) <= 4) return false;
  return true;
}

/**
 * Softens ruler-straight rectangular City Box edges by tucking organic evergreen pines (2x3)
 * and oaks (3x4) into unused outer corners and behind roofs (strictly clear of gateways and lamps).
 */
export function softenCityPerimeterEdges(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: MutableUrbanLayoutTarget,
  rng: () => number
): void {
  const { x, y, w, h } = bp.box;
  const candidates: readonly (readonly [number, number])[] = [
    [x + 1, y + 2],
    [x + w - 3, y + 2],
    [x + 1, y + h - 3],
    [x + w - 3, y + h - 3],
    [x + 1, y + Math.floor(h / 2)],
    [x + w - 3, y + Math.floor(h / 2)],
    [x + Math.floor(w / 2) - 2, y + 2],
    [x + Math.floor(w / 2) + 2, y + h - 3]
  ];

  let placed = 0;
  for (const [tx, ty] of candidates) {
    if (placed >= DISTRICT_TUNING.perimeterMaxTrees) break;
    if (rng() > DISTRICT_TUNING.perimeterTreeSkipProb) continue;
    if (!isClearOfGatewaysForTree(bp, tx, ty)) continue;
    const species = rng() > DISTRICT_TUNING.perimeterPineProb ? 'pine' : 'oak';
    if (tryPlaceUrbanTree(board, layout, tx, ty, species)) {
      placed++;
    }
  }
}
