/**
 * test_aventura/logic/map/parcelCityGreenSpaces.ts
 *
 * URBAN WATERWAYS, OPEN L/U HOUSE BACKYARDS, BOTANICAL PARKS & ORGANIC FOREST HUG
 *
 * Block 4A.4 Green Space & Silhouette Engine:
 *   1. 5 distinct freshwater urban pond silhouettes (`URBAN_POND_SHAPE_IDS`) including
 *      bridged canal strips for `riverside_canal_village` and central lake strips.
 *   2. Varied waterside park dressing (benches, flower pots, clay urns, saplings, trees).
 *   3. Eliminates sealed 4x3 fence cages in favor of open L/U-shaped residential backyards
 *      anchored beside/behind placed houses (`composeHouseBackyard`).
 *   4. Open Botanical Parks (`composeOpenBotanicalPark`) and deep stepped corner forest hug
 *      (`sculptOrganicCityForestEdge`) respecting regional forest biome styles.
 */

import type { AssetUri, DisplayText } from '@francogp/auditor';

import type {
  UrbanBuildingPlacement,
  UrbanFenceStyle,
  UrbanFloorStyle,
  UrbanPerimeterFrame,
  UrbanPerimeterWallStyle,
  UrbanPropPlacement
} from '../../types/map/poiTypes.ts';
import type { UrbanTypologyId } from './parcelCityPalettes.ts';
import type { RegionalClimateProfile } from './parcelClimateProfiles.ts';
import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { CityParcelBlueprint } from './parcelRegionLayouts.ts';
import type { TreePlacement } from './wildernessVegetationEngine.ts';

const URBAN_POND_SHAPE_IDS = [
  'crescent_l_pond',
  'twin_basin_pond',
  'pocket_square_pond',
  'canal_strip_pond',
  'asym_stepped_lagoon'
] as const;
export type UrbanPondShapeId = (typeof URBAN_POND_SHAPE_IDS)[number];

export interface UrbanPondPlan {
  readonly shape: UrbanPondShapeId;
  readonly bounds: RectBox;
  readonly rects: readonly RectBox[];
  readonly bridgeRect?: RectBox;
}

export interface GreenSpaceLayoutTarget {
  readonly buildings: UrbanBuildingPlacement[];
  readonly props: UrbanPropPlacement[];
  readonly streets: { readonly x: number; readonly y: number }[];
  readonly streetKeys: Set<string>;
  readonly plazas: { readonly x: number; readonly y: number }[];
  readonly plazaKeys: Set<string>;
  readonly parkBedRects?: RectBox[];
  readonly internalTrees: TreePlacement[];
}

interface FenceSpriteSet {
  readonly tl: AssetUri;
  readonly tr: AssetUri;
  readonly bl: AssetUri;
  readonly br: AssetUri;
  readonly h: AssetUri;
  readonly hBot: AssetUri;
  readonly gateL: AssetUri;
  readonly gateR: AssetUri;
  readonly vL: AssetUri;
  readonly vR: AssetUri;
  readonly capL?: AssetUri;
  readonly capR?: AssetUri;
  readonly vTop?: AssetUri;
  readonly vBot?: AssetUri;
}

const WHITE_PICKET_SPRITES: FenceSpriteSet = {
  tl: 'poke_fence_white_corner_tl.png',
  tr: 'poke_fence_white_corner_tr.png',
  bl: 'poke_fence_white_corner_bl.png',
  br: 'poke_fence_white_corner_br.png',
  h: 'poke_fence_white_h_mid.png',
  hBot: 'poke_fence_white_h_bottom.png',
  gateL: 'poke_fence_white_gate_post_l.png',
  gateR: 'poke_fence_white_gate_post_r.png',
  vL: 'poke_fence_white_v_left.png',
  vR: 'poke_fence_white_v_right.png'
};

const WOOD_RAIL_SPRITES: FenceSpriteSet = {
  tl: 'poke_fence_wood_corner_tl.png',
  tr: 'poke_fence_wood_corner_tr.png',
  bl: 'poke_fence_wood_corner_bl.png',
  br: 'poke_fence_wood_corner_br.png',
  h: 'poke_fence_wood_h.png',
  hBot: 'poke_fence_wood_h_bottom.png',
  gateL: 'poke_fence_wood_gate_post_l.png',
  gateR: 'poke_fence_wood_gate_post_r.png',
  vL: 'poke_fence_wood_v_left.png',
  vR: 'poke_fence_wood_v_right.png'
};

const URBAN_HEDGE_SPRITES: FenceSpriteSet = {
  tl: 'poke_hedge_wall_corner_tl.png',
  tr: 'poke_hedge_wall_corner_tr.png',
  bl: 'poke_hedge_wall_corner_bl.png',
  br: 'poke_hedge_wall_corner_br.png',
  h: 'poke_hedge_wall_h.png',
  hBot: 'poke_hedge_wall_h.png',
  gateL: 'poke_hedge_wall_cap_r.png',
  gateR: 'poke_hedge_wall_cap_l.png',
  vL: 'poke_hedge_wall_v.png',
  vR: 'poke_hedge_wall_v.png',
  capL: 'poke_hedge_wall_cap_l.png',
  capR: 'poke_hedge_wall_cap_r.png',
  vTop: 'poke_hedge_wall_v_top.png',
  vBot: 'poke_hedge_wall_v_bot.png'
};

const URBAN_RAILING_SPRITES: FenceSpriteSet = {
  tl: 'poke_steel_rail_corner_tl.png',
  tr: 'poke_steel_rail_corner_tr.png',
  bl: 'poke_steel_rail_corner_bl.png',
  br: 'poke_steel_rail_corner_br.png',
  h: 'poke_steel_rail_h.png',
  hBot: 'poke_steel_rail_h.png',
  gateL: 'poke_steel_rail_cap_r.png',
  gateR: 'poke_steel_rail_cap_l.png',
  vL: 'poke_steel_rail_v_l.png',
  vR: 'poke_steel_rail_v_r.png',
  capL: 'poke_steel_rail_cap_l.png',
  capR: 'poke_steel_rail_cap_r.png'
};

const FENCE_SPRITES_BY_STYLE: Readonly<Record<UrbanFenceStyle, FenceSpriteSet>> = {
  white_picket: WHITE_PICKET_SPRITES,
  wood_rail: WOOD_RAIL_SPRITES
};

const WALL_SPRITES_BY_STYLE: Readonly<Record<UrbanPerimeterWallStyle, FenceSpriteSet>> = {
  white_picket: WHITE_PICKET_SPRITES,
  wood_rail: WOOD_RAIL_SPRITES,
  urban_hedge: URBAN_HEDGE_SPRITES,
  urban_railing: URBAN_RAILING_SPRITES
};

const FLOWER_RED = 'poke_flowers_red.png' as AssetUri;
const FLOWER_POT = 'poke_flower_pot_circular.png' as AssetUri;
const CLAY_URN = 'poke_pot_clay_urn.png' as AssetUri;
const TREE_SAPLING = 'poke_tree_sapling.png' as AssetUri;
const MAX_CLAY_URNS_PER_CITY = 2 as const;

/**
 * Picks a city accent while capping clay urns (`<= 2` per city) and balancing decorative variety
 * so one settlement never spams identical pots or urns.
 */
export function pickVariedCityAccent(
  existingProps: readonly UrbanPropPlacement[],
  options: readonly AssetUri[],
  seedRoll: number
): AssetUri {
  let urnCount = 0;
  const counts = new Map<AssetUri, number>();
  for (const p of existingProps) {
    if (p.prefabFile === CLAY_URN) urnCount++;
    counts.set(p.prefabFile, (counts.get(p.prefabFile) ?? 0) + 1);
  }
  const filtered =
    urnCount >= MAX_CLAY_URNS_PER_CITY ? options.filter((o) => o !== CLAY_URN) : options;
  const pool = filtered.length > 0 ? filtered : options;
  let minCount = Infinity;
  for (const o of pool) {
    const c = counts.get(o) ?? 0;
    if (c < minCount) minCount = c;
  }
  const leastUsed = pool.filter((o) => (counts.get(o) ?? 0) === minCount);
  const idx = Math.abs(Math.floor(seedRoll * leastUsed.length)) % leastUsed.length;
  return leastUsed[idx]!;
}
const OAK_GREEN_FILE = 'poke_tree_oak_clean.png';
const OAK_AUTUMN_FILE = 'poke_tree_oak_yellow.png';
const PINE_FILE = 'poke_tree_pine_small.png';

const GREEN_TUNING = {
  mediumWorldThreshold: 200,
  largeWorldThreshold: 320,
  maxPondsMedium: 3,
  maxPondsLarge: 4,
  minCityW: 26,
  minCityH: 20,
  gateClearance: 3,
  pineW: 2,
  pineH: 3,
  oakW: 3,
  oakH: 4,
  perimeterRimDepth: 4,
  deepForestRimDepth: 5,
  maxPerimeterTreesLarge: 18,
  maxPerimeterTreesSmall: 10,
  deepForestTreesLarge: 28,
  deepForestTreesSmall: 18,
  minGatedGardenW: 5,
  minGatedGardenH: 4,
  minPerimeterFenceSeg: 4,
  canalW: 8,
  canalBridgeW: 10,
  crescentW: 6,
  twinW: 7,
  asymW: 6,
  canalMarginBottom: 7,
  largeMarginMinW: 34,
  mediumPondMinW: 28,
  pondSideCushionLarge: 8,
  pondSideCushionCompact: 5,
  largeMarginMinH: 24,
  maxShoreAccents: 7,
  parkMinW: 7,
  parkMinH: 6,
  southGatePad: 6,
  eastGatePad: 6,
  cityMinLargeW: 30,
  rxMul: 31,
  ryMul: 17,
  idxMul: 13,
  jitterMod: 7,
  cornerKeepProb: 0.94,
  pondNorthMinRow: 9,
  pondSouthClearPad: 9,
  fuchsiaPondShiftX: 3
} as const;

const GRASS_ONLY_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor'
]);

const PLAZA_OR_GRASS_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor',
  'plaza'
]);

type TerrainKind = 'water' | 'water_deep' | 'sand' | 'grass';

function isRectDryGrassClear(
  terrain: readonly (readonly TerrainKind[])[],
  rect: RectBox,
  W: number,
  H: number
): boolean {
  if (rect.x < 4 || rect.y < 4 || rect.x + rect.w >= W - 4 || rect.y + rect.h >= H - 4) {
    return false;
  }
  for (let cy = rect.y - 2; cy <= rect.y + rect.h + 1; cy++) {
    for (let cx = rect.x - 2; cx <= rect.x + rect.w + 1; cx++) {
      if (terrain[cy]?.[cx] !== 'grass') return false;
    }
  }
  return true;
}

function isRectClearOfGateways(city: CityParcelBlueprint, rect: RectBox): boolean {
  const { x, y } = city.box;
  const pad = GREEN_TUNING.gateClearance;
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

function buildPondShapeRects(
  shape: UrbanPondShapeId,
  ox: number,
  oy: number,
  wantBridge: boolean
): UrbanPondPlan {
  if (shape === 'pocket_square_pond') {
    const bounds: RectBox = { x: ox, y: oy, w: 4, h: 4 };
    return { shape, bounds, rects: [bounds] };
  }
  if (shape === 'canal_strip_pond') {
    const w = wantBridge ? GREEN_TUNING.canalBridgeW : GREEN_TUNING.canalW;
    const bounds: RectBox = { x: ox, y: oy, w, h: 3 };
    const bridgeRect = wantBridge
      ? { x: ox + Math.floor(w / 2) - 1, y: oy, w: 2, h: 3 }
      : undefined;
    return { shape, bounds, rects: [bounds], bridgeRect };
  }
  if (shape === 'crescent_l_pond') {
    const rA: RectBox = { x: ox, y: oy, w: GREEN_TUNING.crescentW, h: 3 };
    const rB: RectBox = { x: ox, y: oy, w: 3, h: 5 };
    return { shape, bounds: { x: ox, y: oy, w: GREEN_TUNING.crescentW, h: 5 }, rects: [rA, rB] };
  }
  if (shape === 'twin_basin_pond') {
    const rA: RectBox = { x: ox, y: oy, w: 4, h: 4 };
    const rB: RectBox = { x: ox + 3, y: oy + 1, w: 4, h: 3 };
    return { shape, bounds: { x: ox, y: oy, w: GREEN_TUNING.twinW, h: 4 }, rects: [rA, rB] };
  }
  const rA: RectBox = { x: ox, y: oy, w: 4, h: 3 };
  const rB: RectBox = { x: ox + 2, y: oy + 1, w: 4, h: 3 };
  return { shape, bounds: { x: ox, y: oy, w: GREEN_TUNING.asymW, h: 4 }, rects: [rA, rB] };
}

function tryBuildPondAt(
  terrain: readonly (readonly TerrainKind[])[],
  city: CityParcelBlueprint,
  shape: UrbanPondShapeId,
  ox: number,
  oy: number,
  wantBridge: boolean,
  W: number,
  H: number
): UrbanPondPlan | null {
  const plan = buildPondShapeRects(shape, ox, oy, wantBridge);
  if (
    plan.bounds.x < city.box.x + 3 ||
    plan.bounds.x + plan.bounds.w > city.box.x + city.box.w - 3 ||
    plan.bounds.y < city.box.y + 3 ||
    plan.bounds.y + plan.bounds.h > city.box.y + city.box.h - 3
  ) {
    return null;
  }
  if (!isRectClearOfGateways(city, plan.bounds)) return null;
  for (const r of plan.rects) {
    if (!isRectDryGrassClear(terrain, r, W, H)) return null;
  }
  return plan;
}

function tryCarveTypologyPond(
  terrain: TerrainKind[][],
  city: CityParcelBlueprint,
  typology: UrbanTypologyId | undefined,
  fallbackShape: UrbanPondShapeId,
  W: number,
  H: number,
  rng: () => number
): UrbanPondPlan | null {
  const { x, y, w, h } = city.box;

  if (typology === 'riverside_canal_village') {
    const canalY = Math.max(
      y + GREEN_TUNING.pondNorthMinRow - 1,
      Math.min(y + Math.floor(h / 2) - 1, y + h - GREEN_TUNING.pondSouthClearPad - 2)
    );
    const cx = x + Math.floor((w - GREEN_TUNING.canalBridgeW) / 2);
    const canalXs = [cx, cx + 3, cx - 3, x + 4, x + w - GREEN_TUNING.canalBridgeW - 4];
    for (const tx of canalXs) {
      const cand = tryBuildPondAt(terrain, city, 'canal_strip_pond', tx, canalY, true, W, H);
      if (cand) return cand;
    }
  }

  if (typology === 'celadon_twin_avenue_lake') {
    const midY = y + Math.floor(h / 2) - 2;
    const cx = x + Math.floor((w - GREEN_TUNING.twinW) / 2);
    const shape: UrbanPondShapeId = rng() > 0.5 ? 'twin_basin_pond' : 'asym_stepped_lagoon';
    const cand = tryBuildPondAt(terrain, city, shape, cx, midY, false, W, H);
    if (cand) return cand;
  }

  if (typology === 'fuchsia_botanical_parkway') {
    const midY = y + Math.floor(h / 2) - 2;
    const shape: UrbanPondShapeId = rng() > 0.5 ? 'asym_stepped_lagoon' : 'pocket_square_pond';
    const pw = shape === 'pocket_square_pond' ? 4 : GREEN_TUNING.asymW;
    const cx = x + Math.floor((w - pw) / 2);
    const shiftX = GREEN_TUNING.fuchsiaPondShiftX;
    for (const dx of [0, -shiftX, shiftX]) {
      const cand = tryBuildPondAt(terrain, city, shape, cx + dx, midY, false, W, H);
      if (cand) return cand;
    }
    return null;
  }

  const shapes: readonly UrbanPondShapeId[] = [
    fallbackShape,
    'asym_stepped_lagoon',
    'crescent_l_pond',
    'twin_basin_pond',
    'pocket_square_pond',
    'canal_strip_pond'
  ];
  const marginX =
    w >= GREEN_TUNING.mediumPondMinW
      ? GREEN_TUNING.pondSideCushionLarge
      : GREEN_TUNING.pondSideCushionCompact;
  const marginY = h >= GREEN_TUNING.largeMarginMinH ? GREEN_TUNING.pondSideCushionCompact : 4;
  const allowsSouthEdgePond =
    typology === 'cerulean_stepped_circuit' || typology === 'verdanturf_fork_hamlet';

  for (const shape of shapes) {
    const probePlan = buildPondShapeRects(shape, 0, 0, false);
    const leftX = x + marginX;
    const rightX = x + w - marginX - probePlan.bounds.w;
    const minInteriorY = y + GREEN_TUNING.pondNorthMinRow;
    const maxInteriorY = y + h - GREEN_TUNING.pondSouthClearPad - probePlan.bounds.h;
    const midY = Math.max(
      minInteriorY,
      Math.min(maxInteriorY, y + Math.floor((h - probePlan.bounds.h) / 2))
    );
    const botY = y + h - marginY - probePlan.bounds.h;
    const primaryFirst = rng() > 0.5;
    const coords: [number, number][] = primaryFirst
      ? [
          [leftX, midY],
          [rightX, midY]
        ]
      : [
          [rightX, midY],
          [leftX, midY]
        ];
    if (allowsSouthEdgePond) {
      coords.push(primaryFirst ? [leftX, botY] : [rightX, botY]);
      coords.push(primaryFirst ? [rightX, botY] : [leftX, botY]);
    }
    for (const [ox, oy] of coords) {
      if (
        !allowsSouthEdgePond &&
        oy + probePlan.bounds.h > y + h - GREEN_TUNING.pondSouthClearPad
      ) {
        continue;
      }
      const cand = tryBuildPondAt(terrain, city, shape, ox, oy, false, W, H);
      if (cand) return cand;
    }
  }
  return null;
}

/**
 * Carves varied freshwater urban ponds and canal strips across eligible cities before
 * geological water autotiling, rotating shapes so no two nearby ponds look identical.
 */
export function carveVariedUrbanCityPonds(
  terrain: TerrainKind[][],
  cities: readonly CityParcelBlueprint[],
  typologies: ReadonlyMap<DisplayText, UrbanTypologyId>,
  W: number,
  H: number,
  rng: () => number
): ReadonlyMap<DisplayText, UrbanPondPlan> {
  const pondsByCity = new Map<DisplayText, UrbanPondPlan>();
  const dim = Math.max(W, H);
  const maxPonds =
    dim >= GREEN_TUNING.largeWorldThreshold
      ? GREEN_TUNING.maxPondsLarge
      : dim >= GREEN_TUNING.mediumWorldThreshold
        ? GREEN_TUNING.maxPondsMedium
        : 0;
  if (maxPonds === 0) return pondsByCity;

  const prioritized = [...cities].sort((a, b) => {
    const ta = typologies.get(a.id);
    const tb = typologies.get(b.id);
    const pa = ta === 'riverside_canal_village' || ta === 'celadon_twin_avenue_lake' ? 0 : 1;
    const pb = tb === 'riverside_canal_village' || tb === 'celadon_twin_avenue_lake' ? 0 : 1;
    return pa - pb;
  });

  let shapeIndex = Math.floor(rng() * URBAN_POND_SHAPE_IDS.length);
  for (const city of prioritized) {
    if (pondsByCity.size >= maxPonds) break;
    if (city.elevation > 0 || city.isSurfOnly || city.hasPort) continue;
    if (city.personality !== 'metropolis_square' && city.personality !== 'garden_town') continue;
    if (city.box.w < GREEN_TUNING.minCityW || city.box.h < GREEN_TUNING.minCityH) continue;

    const typology = typologies.get(city.id);
    if (
      typology === 'pewter_elevated_terrace' ||
      typology === 'goldenrod_commercial_boulevard' ||
      typology === 'saffron_monument_hub'
    ) {
      continue;
    }

    const nextShape = URBAN_POND_SHAPE_IDS[shapeIndex % URBAN_POND_SHAPE_IDS.length]!;
    const plan = tryCarveTypologyPond(terrain, city, typology, nextShape, W, H, rng);
    if (!plan) continue;

    for (const r of plan.rects) {
      for (let dy = 0; dy < r.h; dy++) {
        for (let dx = 0; dx < r.w; dx++) {
          terrain[r.y + dy]![r.x + dx] = 'water';
        }
      }
    }
    pondsByCity.set(city.id, plan);
    shapeIndex++;
  }

  return pondsByCity;
}

function isInsidePondPlan(plan: UrbanPondPlan, cx: number, cy: number): boolean {
  for (const r of plan.rects) {
    if (cx >= r.x && cx < r.x + r.w && cy >= r.y && cy < r.y + r.h) return true;
  }
  return false;
}

/**
 * Dresses any multi-rect urban pond bank with varied benches, flower pots, clay urns,
 * saplings, and lamps while keeping bridge approaches and doorways clear.
 */
export function dressVariedUrbanPondPark(
  board: WorldOccupancyBoard,
  layout: GreenSpaceLayoutTarget,
  plan: UrbanPondPlan,
  rng: () => number
): void {
  const b = plan.bounds;
  const br = plan.bridgeRect;
  const isNearBridge = (cx: number, cy: number): boolean =>
    br !== undefined && cx >= br.x - 1 && cx <= br.x + br.w && cy >= br.y - 1 && cy <= br.y + br.h;

  // North or south horizontal bench overlooking water
  const benchY = rng() > 0.35 ? b.y - 1 : b.y + b.h;
  for (let bx = b.x + 1; bx <= b.x + b.w - 2; bx++) {
    if (isNearBridge(bx, benchY) || isNearBridge(bx + 1, benchY)) continue;
    if (
      (isInsidePondPlan(plan, bx, benchY + 1) || isInsidePondPlan(plan, bx, benchY - 1)) &&
      board.tryClaimProp(bx, benchY, 2, 1, 0, 'prop', PLAZA_OR_GRASS_ALLOWED)
    ) {
      layout.props.push({ type: 'bench', x: bx, y: benchY, prefabFile: 'poke_bench.png' });
      break;
    }
  }

  // Optional side vertical bench for larger basins
  if (b.h >= 4 && board.tryClaimProp(b.x - 1, b.y + 1, 1, 2, 0, 'prop', PLAZA_OR_GRASS_ALLOWED)) {
    layout.props.push({
      type: 'bench',
      x: b.x - 1,
      y: b.y + 1,
      prefabFile: 'poke_bench_v_left.png'
    });
  }

  // Waterside lamp on clear corner
  const lampX = b.x - 1;
  const lampY = b.y - 1;
  if (
    !isNearBridge(lampX, lampY) &&
    board.tryClaimProp(lampX, lampY, 1, 1, 2, 'prop', PLAZA_OR_GRASS_ALLOWED)
  ) {
    layout.props.push({ type: 'lamp', x: lampX, y: lampY, prefabFile: 'poke_street_lamp.png' });
  }

  // Varied shoreline flowers, circular pots, urns, and saplings (never cloned rectangles)
  const accentOptions: readonly AssetUri[] = [FLOWER_RED, FLOWER_POT, CLAY_URN, TREE_SAPLING];
  let placedAccents = 0;
  for (let cy = b.y - 1; cy <= b.y + b.h && placedAccents < GREEN_TUNING.maxShoreAccents; cy++) {
    for (let cx = b.x - 1; cx <= b.x + b.w && placedAccents < GREEN_TUNING.maxShoreAccents; cx++) {
      if (isInsidePondPlan(plan, cx, cy) || isNearBridge(cx, cy)) continue;
      const touchesWater =
        isInsidePondPlan(plan, cx + 1, cy) ||
        isInsidePondPlan(plan, cx - 1, cy) ||
        isInsidePondPlan(plan, cx, cy + 1) ||
        isInsidePondPlan(plan, cx, cy - 1);
      if (!touchesWater || (cx + cy) % 2 !== 0) continue;
      const file = pickVariedCityAccent(layout.props, accentOptions, rng());
      const propType: UrbanPropPlacement['type'] = file === TREE_SAPLING ? 'bush' : 'flower';
      if (
        board.tryClaimProp(
          cx,
          cy,
          1,
          1,
          0,
          propType === 'bush' ? 'prop' : 'flower',
          GRASS_ONLY_ALLOWED
        )
      ) {
        layout.props.push({ type: propType, x: cx, y: cy, prefabFile: file });
        placedAccents++;
      }
    }
  }
}

function hasBlockingNeighborAroundYard(
  board: WorldOccupancyBoard,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  for (let cy = ry; cy < ry + rh; cy++) {
    for (let cx = rx; cx < rx + rw; cx++) {
      if (!board.inBounds(cx, cy) || board.getZone(cx, cy) !== 'city_box') return true;
      const owner = board.getOwner(cx, cy);
      if (owner !== 'grass_open') return true;
    }
  }
  return false;
}

function resolveGatedBackyardTile(
  dx: number,
  dy: number,
  w: number,
  h: number,
  sprites: FenceSpriteSet
): { readonly sprite: AssetUri; readonly propType: 'fence_h' | 'fence_v' } | null {
  const isTop = dy === 0;
  const isBot = dy === h - 1;
  const isLeft = dx === 0;
  const isRight = dx === w - 1;
  if (!isTop && !isBot && !isLeft && !isRight) return null;
  const gateCol = Math.floor(w / 2);
  if (isBot && dx === gateCol) return null;

  if (isTop && isLeft) return { sprite: sprites.tl, propType: 'fence_h' };
  if (isTop && isRight) return { sprite: sprites.tr, propType: 'fence_h' };
  if (isBot && isLeft) return { sprite: sprites.bl, propType: 'fence_h' };
  if (isBot && isRight) return { sprite: sprites.br, propType: 'fence_h' };
  if (isBot && dx === gateCol - 1) return { sprite: sprites.gateL, propType: 'fence_h' };
  if (isBot && dx === gateCol + 1) return { sprite: sprites.gateR, propType: 'fence_h' };
  if (isBot) return { sprite: sprites.hBot, propType: 'fence_h' };
  if (isLeft) return { sprite: sprites.vL, propType: 'fence_v' };
  if (isRight) return { sprite: sprites.vR, propType: 'fence_v' };
  return { sprite: sprites.h, propType: 'fence_h' };
}

function isNearAnyDoorstep(
  layout: GreenSpaceLayoutTarget,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  for (const b of layout.buildings) {
    if (
      b.doorX >= rx - 1 &&
      b.doorX <= rx + rw &&
      b.doorY + 1 >= ry - 1 &&
      b.doorY + 1 <= ry + rh
    ) {
      return true;
    }
  }
  return false;
}

function hasAdjacentFenceOverlap(
  board: WorldOccupancyBoard,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  for (let cy = ry - 1; cy <= ry + rh; cy++) {
    for (let cx = rx - 1; cx <= rx + rw; cx++) {
      if (board.getOwner(cx, cy) === 'fence') return true;
    }
  }
  return false;
}

const BACKYARD_W = 5 as const;
const BACKYARD_HEIGHTS = [4, 3] as const;

function tryBuildBackyardVariant(
  board: WorldOccupancyBoard,
  layout: GreenSpaceLayoutTarget,
  cand: { readonly x: number; readonly y: number },
  yardH: number,
  sprites: FenceSpriteSet,
  rng: () => number
): boolean {
  if (hasBlockingNeighborAroundYard(board, cand.x, cand.y, BACKYARD_W, yardH)) return false;
  if (isNearAnyDoorstep(layout, cand.x, cand.y, BACKYARD_W, yardH)) return false;
  if (hasAdjacentFenceOverlap(board, cand.x, cand.y, BACKYARD_W, yardH)) return false;

  const fenceCoords: {
    x: number;
    y: number;
    sprite: AssetUri;
    propType: 'fence_h' | 'fence_v';
  }[] = [];
  for (let dy = 0; dy < yardH; dy++) {
    for (let dx = 0; dx < BACKYARD_W; dx++) {
      const tile = resolveGatedBackyardTile(dx, dy, BACKYARD_W, yardH, sprites);
      if (tile) fenceCoords.push({ x: cand.x + dx, y: cand.y + dy, ...tile });
    }
  }
  if (
    fenceCoords.length < 3 ||
    !fenceCoords.every((f) => board.canClaimProp(f.x, f.y, 1, 1, 0, GRASS_ONLY_ALLOWED))
  ) {
    return false;
  }

  for (const f of fenceCoords) {
    if (board.tryClaimProp(f.x, f.y, 1, 1, 0, 'fence', GRASS_ONLY_ALLOWED)) {
      layout.props.push({ type: f.propType, x: f.x, y: f.y, prefabFile: f.sprite });
    }
  }

  const accentChoices: readonly AssetUri[] = [FLOWER_POT, CLAY_URN, TREE_SAPLING, FLOWER_RED];
  const picked = pickVariedCityAccent(layout.props, accentChoices, rng());
  const fx = cand.x + 1;
  const fy = cand.y + 1;
  if (board.tryClaimProp(fx, fy, 1, 1, 0, 'flower', GRASS_ONLY_ALLOWED)) {
    layout.props.push({ type: 'flower', x: fx, y: fy, prefabFile: picked });
  }
  layout.parkBedRects?.push({ x: cand.x + 1, y: cand.y + 1, w: BACKYARD_W - 2, h: yardH - 1 });
  return true;
}

/**
 * Composes a completely framed 4-sided gated residential backyard (preferring 5x4 so Pokemon can
 * roam beside garden accents, falling back to 5x3) behind or beside a placed house.
 */
export function composeHouseBackyard(
  board: WorldOccupancyBoard,
  layout: GreenSpaceLayoutTarget,
  building: UrbanBuildingPlacement,
  rng: () => number,
  fenceStyle: UrbanFenceStyle = 'white_picket'
): boolean {
  const sprites = FENCE_SPRITES_BY_STYLE[fenceStyle];
  for (const yardH of BACKYARD_HEIGHTS) {
    const candidates: readonly { readonly x: number; readonly y: number }[] = [
      { x: building.x, y: building.y - yardH },
      { x: building.x + building.width, y: building.y + building.height - yardH },
      { x: building.x - BACKYARD_W, y: building.y + building.height - yardH }
    ];
    for (const cand of candidates) {
      if (tryBuildBackyardVariant(board, layout, cand, yardH, sprites, rng)) return true;
    }
  }
  return false;
}

/**
 * Stamps an open, unfenced (or L-corner accented) botanical park featuring spaced oaks,
 * evergreen pines, flower pots, and street-anchored benches — zero prison cages.
 */
export function composeOpenBotanicalPark(
  board: WorldOccupancyBoard,
  layout: GreenSpaceLayoutTarget,
  rect: RectBox,
  placeTree: (tx: number, ty: number, species: 'pine' | 'oak') => boolean,
  rng: () => number,
  fenceStyle: UrbanFenceStyle = 'white_picket'
): boolean {
  if (rect.w < GREEN_TUNING.parkMinW || rect.h < GREEN_TUNING.parkMinH) return false;
  if (!board.canClaimOpenGrass(rect.x, rect.y, rect.w, rect.h)) return false;

  const placedOak = placeTree(rect.x + Math.floor(rect.w / 2) - 1, rect.y + 2, 'oak');
  if (!placedOak) {
    placeTree(rect.x + 1, rect.y + 2, 'pine');
    placeTree(rect.x + rect.w - 3, rect.y + 2, 'pine');
  }

  const sprites = FENCE_SPRITES_BY_STYLE[fenceStyle];
  const cornerFenceCoords: readonly (readonly [number, number, AssetUri, 'fence_h' | 'fence_v'])[] =
    [
      [rect.x, rect.y, sprites.tl, 'fence_h'],
      [rect.x + 1, rect.y, sprites.h, 'fence_h'],
      [rect.x + 2, rect.y, sprites.h, 'fence_h'],
      [rect.x, rect.y + 1, sprites.vL, 'fence_v']
    ];
  for (const [fx, fy, sprite, propType] of cornerFenceCoords) {
    if (board.tryClaimProp(fx, fy, 1, 1, 0, 'fence', GRASS_ONLY_ALLOWED)) {
      layout.props.push({ type: propType, x: fx, y: fy, prefabFile: sprite });
    }
  }

  const accents: readonly AssetUri[] = [FLOWER_RED, FLOWER_POT, CLAY_URN, TREE_SAPLING];
  const baseY = rect.y + rect.h - 2;
  for (let fx = rect.x + 1; fx < rect.x + rect.w - 1; fx += 2) {
    const file = accents[(fx + Math.floor(rng() * accents.length)) % accents.length]!;
    if (board.tryClaimProp(fx, baseY, 1, 1, 0, 'flower', GRASS_ONLY_ALLOWED)) {
      layout.props.push({ type: 'flower', x: fx, y: baseY, prefabFile: file });
    }
  }
  if (
    rect.w >= 5 &&
    hasParkBenchAnchor(board, layout, rect.x + rect.w - 3, rect.y + rect.h - 1) &&
    board.tryClaimProp(
      rect.x + rect.w - 3,
      rect.y + rect.h - 1,
      2,
      1,
      0,
      'prop',
      GRASS_ONLY_ALLOWED
    )
  ) {
    layout.props.push({
      type: 'bench',
      x: rect.x + rect.w - 3,
      y: rect.y + rect.h - 1,
      prefabFile: 'poke_bench.png'
    });
  }
  layout.parkBedRects?.push({ x: rect.x, y: rect.y, w: rect.w, h: rect.h });
  return true;
}

function hasParkBenchAnchor(
  board: WorldOccupancyBoard,
  layout: GreenSpaceLayoutTarget,
  bx: number,
  by: number
): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 2; dx++) {
      const k = `${bx + dx}_${by + dy}`;
      if (
        layout.plazaKeys.has(k) ||
        layout.streetKeys.has(k) ||
        board.getOwner(bx + dx, by + dy) === 'fence'
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Stamps a manicured grassy mini-park (`>= 5x4`) inside paved or gravel urbanized cities
 * so trees always grow on tidy turf bordered by flowers and benches rather than bare stone.
 */
export function composeManicuredUrbanPark(
  board: WorldOccupancyBoard,
  layout: GreenSpaceLayoutTarget,
  rect: RectBox,
  placeTree: (tx: number, ty: number, species: 'pine' | 'oak') => boolean,
  rng: () => number
): boolean {
  if (rect.w < GREEN_TUNING.minGatedGardenW || rect.h < GREEN_TUNING.minGatedGardenH) return false;
  if (!board.canClaimOpenGrass(rect.x, rect.y, rect.w, rect.h)) return false;

  const isWide = rect.w >= 6 && rect.h >= 5;
  const treePlaced = isWide
    ? placeTree(rect.x + Math.floor((rect.w - 3) / 2), rect.y + 2, 'oak')
    : placeTree(rect.x + 1, rect.y + 1, 'pine');
  if (!treePlaced) return false;

  if (board.tryClaimProp(rect.x + rect.w - 2, rect.y + 1, 1, 1, 0, 'flower', GRASS_ONLY_ALLOWED)) {
    layout.props.push({
      type: 'flower',
      x: rect.x + rect.w - 2,
      y: rect.y + 1,
      prefabFile: FLOWER_POT
    });
  }
  if (
    hasParkBenchAnchor(board, layout, rect.x + 1, rect.y + rect.h - 1) &&
    board.tryClaimProp(rect.x + 1, rect.y + rect.h - 1, 2, 1, 0, 'prop', GRASS_ONLY_ALLOWED)
  ) {
    layout.props.push({
      type: 'bench',
      x: rect.x + 1,
      y: rect.y + rect.h - 1,
      prefabFile: 'poke_bench.png'
    });
  } else if (
    board.tryClaimProp(
      rect.x + rect.w - 2,
      rect.y + rect.h - 1,
      1,
      1,
      0,
      'flower',
      GRASS_ONLY_ALLOWED
    )
  ) {
    const file = pickVariedCityAccent(layout.props, [FLOWER_RED, CLAY_URN, FLOWER_POT], rng());
    layout.props.push({
      type: 'flower',
      x: rect.x + rect.w - 2,
      y: rect.y + rect.h - 1,
      prefabFile: file
    });
  }
  layout.parkBedRects?.push({ x: rect.x, y: rect.y, w: rect.w, h: rect.h });
  return true;
}

function isClearOfCityFeaturesForPerimeterTree(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  tx: number,
  ty: number,
  tw: number,
  th: number
): boolean {
  const { x, y, w, h } = bp.box;
  if (tx < x || tx + tw > x + w) return false;
  const g = bp.gateways;
  if (g.north !== undefined && ty <= y + 5 && Math.abs(tx - (x + g.north)) <= 4) return false;
  if (
    g.south !== undefined &&
    ty >= y + h - GREEN_TUNING.southGatePad &&
    Math.abs(tx - (x + g.south)) <= 4
  ) {
    return false;
  }
  if (g.west !== undefined && tx <= x + 5 && Math.abs(ty - (y + g.west)) <= 4) return false;
  if (
    g.east !== undefined &&
    tx >= x + w - GREEN_TUNING.eastGatePad &&
    Math.abs(ty - (y + g.east)) <= 4
  ) {
    return false;
  }

  const overhang = th - 2;
  for (let cy = ty - overhang; cy <= ty + 2; cy++) {
    for (let cx = tx; cx < tx + tw; cx++) {
      if (!board.inBounds(cx, cy)) return false;
      const owner = board.getOwner(cx, cy);
      if (owner !== 'grass_open') {
        return false;
      }
    }
  }
  // Keep 1-tile door / stair breathing room outside the tree trunk
  for (let cy = ty - 1; cy <= ty + 2; cy++) {
    for (let cx = tx - 1; cx <= tx + tw; cx++) {
      if (!board.inBounds(cx, cy)) return false;
      const owner = board.getOwner(cx, cy);
      if (
        owner === 'doorstep' ||
        owner === 'mountain_stair' ||
        owner === 'bridge' ||
        owner === 'ocean'
      ) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Composes a complete 4-sided picket urban garden (`>= 5x4`) with a street-facing walkable
 * entrance gate (`gate_post_l/r`), floral beds, and open grass center suited for Pokemon.
 */
export function composeGatedPokemonGarden(
  board: WorldOccupancyBoard,
  layout: GreenSpaceLayoutTarget,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  rng: () => number,
  fenceStyle: UrbanFenceStyle = 'white_picket'
): boolean {
  if (rw < GREEN_TUNING.minGatedGardenW || rh < GREEN_TUNING.minGatedGardenH) return false;
  if (hasBlockingNeighborAroundYard(board, rx, ry, rw, rh)) return false;
  if (isNearAnyDoorstep(layout, rx, ry, rw, rh)) return false;

  for (let cy = ry - 1; cy <= ry + rh; cy++) {
    for (let cx = rx - 1; cx <= rx + rw; cx++) {
      if (board.getOwner(cx, cy) === 'fence') return false;
    }
  }

  const sprites = FENCE_SPRITES_BY_STYLE[fenceStyle];
  const gateLeft = Math.floor((rw - 2) / 2);
  const gateRight = gateLeft + 1;
  const fenceCoords: {
    readonly x: number;
    readonly y: number;
    readonly sprite: AssetUri;
    readonly propType: 'fence_h' | 'fence_v';
  }[] = [];

  for (let dy = 0; dy < rh; dy++) {
    for (let dx = 0; dx < rw; dx++) {
      const isTop = dy === 0;
      const isBot = dy === rh - 1;
      const isLeft = dx === 0;
      const isRight = dx === rw - 1;
      if (!isTop && !isBot && !isLeft && !isRight) continue;
      if (isBot && (dx === gateLeft || dx === gateRight)) continue;

      let sprite: AssetUri;
      let propType: 'fence_h' | 'fence_v' = 'fence_h';
      if (isTop && isLeft) sprite = sprites.tl;
      else if (isTop && isRight) sprite = sprites.tr;
      else if (isBot && isLeft) sprite = sprites.bl;
      else if (isBot && isRight) sprite = sprites.br;
      else if (isBot && dx === gateLeft - 1) sprite = sprites.gateL;
      else if (isBot && dx === gateRight + 1) sprite = sprites.gateR;
      else if (isBot) sprite = sprites.hBot;
      else if (isLeft) {
        sprite = sprites.vL;
        propType = 'fence_v';
      } else if (isRight) {
        sprite = sprites.vR;
        propType = 'fence_v';
      } else {
        sprite = sprites.h;
      }
      fenceCoords.push({ x: rx + dx, y: ry + dy, sprite, propType });
    }
  }

  if (!fenceCoords.every((f) => board.canClaimProp(f.x, f.y, 1, 1, 0, GRASS_ONLY_ALLOWED))) {
    return false;
  }

  for (const f of fenceCoords) {
    if (board.tryClaimProp(f.x, f.y, 1, 1, 0, 'fence', GRASS_ONLY_ALLOWED)) {
      layout.props.push({ type: f.propType, x: f.x, y: f.y, prefabFile: f.sprite });
    }
  }

  const floral: readonly AssetUri[] = [FLOWER_RED, FLOWER_POT, CLAY_URN, TREE_SAPLING];
  if (board.tryClaimProp(rx + 1, ry + 1, 1, 1, 0, 'flower', GRASS_ONLY_ALLOWED)) {
    layout.props.push({
      type: 'flower',
      x: rx + 1,
      y: ry + 1,
      prefabFile: pickVariedCityAccent(layout.props, floral, rng())
    });
  }
  if (board.tryClaimProp(rx + rw - 2, ry + 1, 1, 1, 0, 'flower', GRASS_ONLY_ALLOWED)) {
    layout.props.push({
      type: 'flower',
      x: rx + rw - 2,
      y: ry + 1,
      prefabFile: pickVariedCityAccent(layout.props, floral, rng())
    });
  }
  layout.parkBedRects?.push({ x: rx + 1, y: ry + 1, w: rw - 2, h: rh - 2 });
  return true;
}

const WALLED_CITY_MIN_WIDTH = 16;
const WALLED_CITY_MIN_HEIGHT = 14;

const URBAN_WALL_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor',
  'plaza'
]);

/**
 * Frames the entire perimeter rim of `walled_perimeter` cities with continuous perimeter
 * walls (white/wood fences on lawns or hedges/steel railings flush on stone cities) and
 * framed gateway portals at every declared route exit.
 */
export function composeWalledCityPerimeter(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  layout: GreenSpaceLayoutTarget,
  wallStyle: UrbanPerimeterWallStyle = 'white_picket',
  pathGrid?: readonly (readonly boolean[])[]
): void {
  const sprites = WALL_SPRITES_BY_STYLE[wallStyle];
  const { x, y, w, h } = bp.box;
  if (w < WALLED_CITY_MIN_WIDTH || h < WALLED_CITY_MIN_HEIGHT) return;
  const g = bp.gateways;
  const minX = x;
  const maxX = x + w - 1;
  const minY = y;
  const maxY = y + h - 1;
  const isUrbanFlushWall = wallStyle === 'urban_hedge' || wallStyle === 'urban_railing';
  const allowedOwners = isUrbanFlushWall ? URBAN_WALL_ALLOWED : GRASS_ONLY_ALLOWED;

  const isPortalCell = (cx: number, cy: number): boolean => {
    if (pathGrid?.[cy]?.[cx]) return true;
    if (g.north !== undefined && cy === minY && cx >= x + g.north && cx <= x + g.north + 1) {
      return true;
    }
    if (g.south !== undefined && cy === maxY && cx >= x + g.south && cx <= x + g.south + 1) {
      return true;
    }
    if (g.west !== undefined && cx === minX && cy >= y + g.west && cy <= y + g.west + 1) {
      return true;
    }
    if (g.east !== undefined && cx === maxX && cy >= y + g.east && cy <= y + g.east + 1) {
      return true;
    }
    return false;
  };

  const canUseCell = (cx: number, cy: number): boolean => {
    if (isPortalCell(cx, cy)) return false;
    if (!board.canClaimProp(cx, cy, 1, 1, 0, allowedOwners)) return false;
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ] as const) {
      const own = board.getOwner(cx + dx, cy + dy);
      if (own === 'ocean' || own === 'beach' || own === 'mountain_stair') {
        return false;
      }
    }
    return true;
  };

  const rimCells: {
    readonly x: number;
    readonly y: number;
    readonly sprite: AssetUri;
    readonly propType: 'fence_h' | 'fence_v';
  }[] = [];

  for (let cx = minX; cx <= maxX; cx++) {
    if (canUseCell(cx, minY)) {
      let sprite = sprites.h;
      if (cx === minX) sprite = sprites.tl;
      else if (cx === maxX) sprite = sprites.tr;
      else if (sprites.capL && !canUseCell(cx - 1, minY)) sprite = sprites.capL;
      else if (sprites.capR && !canUseCell(cx + 1, minY)) sprite = sprites.capR;
      rimCells.push({ x: cx, y: minY, sprite, propType: 'fence_h' });
    }
    if (canUseCell(cx, maxY)) {
      let sprite = sprites.hBot;
      if (cx === minX) sprite = sprites.bl;
      else if (cx === maxX) sprite = sprites.br;
      else if (sprites.capL && !canUseCell(cx - 1, maxY)) sprite = sprites.capL;
      else if (sprites.capR && !canUseCell(cx + 1, maxY)) sprite = sprites.capR;
      rimCells.push({ x: cx, y: maxY, sprite, propType: 'fence_h' });
    }
  }
  for (let cy = minY + 1; cy <= maxY - 1; cy++) {
    if (canUseCell(minX, cy)) {
      const sprite =
        sprites.vTop && isPortalCell(minX, cy - 1)
          ? sprites.vTop
          : sprites.vBot && isPortalCell(minX, cy + 1)
            ? sprites.vBot
            : sprites.vL;
      rimCells.push({ x: minX, y: cy, sprite, propType: 'fence_v' });
    }
    if (canUseCell(maxX, cy)) {
      const sprite =
        sprites.vTop && isPortalCell(maxX, cy - 1)
          ? sprites.vTop
          : sprites.vBot && isPortalCell(maxX, cy + 1)
            ? sprites.vBot
            : sprites.vR;
      rimCells.push({ x: maxX, y: cy, sprite, propType: 'fence_v' });
    }
  }

  // Filter out any isolated components < 4 cells so findOrphanShortFences passes cleanly
  const cellByKey = new Map(rimCells.map((c) => [`${c.x}_${c.y}`, c]));
  const seen = new Set<string>();
  const kept: (typeof rimCells)[number][] = [];
  for (const [k, cell] of cellByKey.entries()) {
    if (seen.has(k)) continue;
    const comp: (typeof rimCells)[number][] = [];
    const q = [cell];
    seen.add(k);
    while (q.length > 0) {
      const cur = q.pop()!;
      comp.push(cur);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ] as const) {
        const nk = `${cur.x + dx}_${cur.y + dy}`;
        const nb = cellByKey.get(nk);
        if (nb && !seen.has(nk)) {
          seen.add(nk);
          q.push(nb);
        }
      }
    }
    if (comp.length >= GREEN_TUNING.minPerimeterFenceSeg) {
      kept.push(...comp);
    }
  }

  for (const f of kept) {
    if (board.tryClaimProp(f.x, f.y, 1, 1, 0, 'fence', allowedOwners)) {
      layout.props.push({ type: f.propType, x: f.x, y: f.y, prefabFile: f.sprite });
    }
  }
}

/**
 * Sculpts an organic, forest-hugged perimeter around every settlement box by stepping
 * oak (3x4) and pine (2x3) clusters unevenly into unused corners and outer margins.
 */
export function sculptOrganicCityForestEdge(
  board: WorldOccupancyBoard,
  bp: CityParcelBlueprint,
  placeTree: (tx: number, ty: number, species: 'pine' | 'oak', oakFile?: string) => boolean,
  profile: RegionalClimateProfile | undefined,
  rng: () => number,
  perimeterFrame?: UrbanPerimeterFrame,
  floorStyle?: UrbanFloorStyle
): void {
  const { x, y, w, h } = bp.box;
  const isCoastalSand = floorStyle === 'coastal_sand_plaza';
  const isUrbanizedFloor = floorStyle === 'full_stone_metropolis' || isCoastalSand;
  const isDeepForest = perimeterFrame === 'deep_forest_enclave';
  const maxTrees = isDeepForest
    ? w >= GREEN_TUNING.cityMinLargeW
      ? GREEN_TUNING.deepForestTreesLarge
      : GREEN_TUNING.deepForestTreesSmall
    : w >= GREEN_TUNING.cityMinLargeW && !isCoastalSand
      ? GREEN_TUNING.maxPerimeterTreesLarge
      : GREEN_TUNING.maxPerimeterTreesSmall;
  const rim = isDeepForest ? GREEN_TUNING.deepForestRimDepth : GREEN_TUNING.perimeterRimDepth;
  const oakFile = profile?.forestStyle === 'autumn_golden' ? OAK_AUTUMN_FILE : OAK_GREEN_FILE;
  const preferPines = profile?.forestStyle === 'pine_taiga';

  const isInsideUrbanizedApron = (tx: number, ty: number, tw: number): boolean => {
    const coreMinX = x + 2;
    const coreMaxX = x + w - 3;
    const coreMinY = y + 2;
    const coreMaxY = y + h - 3;
    return tx <= coreMaxX && tx + tw - 1 >= coreMinX && ty <= coreMaxY && ty + 1 >= coreMinY;
  };

  const candidates: { readonly tx: number; readonly ty: number; readonly cornerWeight: number }[] =
    [];
  for (let ry = 1; ry <= h - 3; ry++) {
    for (let rx = 0; rx <= w - 2; rx++) {
      const distX = Math.min(rx, w - 2 - rx);
      const distY = Math.min(ry, h - 2 - ry);
      if (distX > rim && distY > rim) continue;
      if ((bp.hasPort || isCoastalSand) && ry >= h - 5) continue;

      const cornerScore = rim - Math.min(rim, distX) + (rim - Math.min(rim, distY));
      const jitter =
        ((rx * GREEN_TUNING.rxMul +
          ry * GREEN_TUNING.ryMul +
          bp.progressionIndex * GREEN_TUNING.idxMul) %
          GREEN_TUNING.jitterMod) *
        0.25;
      candidates.push({ tx: x + rx, ty: y + ry, cornerWeight: cornerScore + jitter });
    }
  }

  candidates.sort((a, b) => b.cornerWeight - a.cornerWeight || a.ty - b.ty || a.tx - b.tx);

  let placed = 0;
  for (const cand of candidates) {
    if (placed >= maxTrees) break;
    if (rng() > GREEN_TUNING.cornerKeepProb) continue;

    const tryOak = !preferPines && cand.cornerWeight >= 2.5 && rng() > 0.45;
    const species: 'oak' | 'pine' = tryOak ? 'oak' : 'pine';
    const tw = species === 'oak' ? GREEN_TUNING.oakW : GREEN_TUNING.pineW;
    const th = species === 'oak' ? GREEN_TUNING.oakH : GREEN_TUNING.pineH;

    if (isUrbanizedFloor && isInsideUrbanizedApron(cand.tx, cand.ty, tw)) {
      if (
        !isInsideUrbanizedApron(cand.tx, cand.ty, GREEN_TUNING.pineW) &&
        isClearOfCityFeaturesForPerimeterTree(
          board,
          bp,
          cand.tx,
          cand.ty,
          GREEN_TUNING.pineW,
          GREEN_TUNING.pineH
        ) &&
        placeTree(cand.tx, cand.ty, 'pine')
      ) {
        placed++;
      }
      continue;
    }

    if (!isClearOfCityFeaturesForPerimeterTree(board, bp, cand.tx, cand.ty, tw, th)) {
      if (
        species === 'oak' &&
        isClearOfCityFeaturesForPerimeterTree(
          board,
          bp,
          cand.tx,
          cand.ty,
          GREEN_TUNING.pineW,
          GREEN_TUNING.pineH
        )
      ) {
        if (placeTree(cand.tx, cand.ty, 'pine')) placed++;
      }
      continue;
    }

    if (placeTree(cand.tx, cand.ty, species, species === 'oak' ? oakFile : PINE_FILE)) {
      placed++;
    }
  }
}
