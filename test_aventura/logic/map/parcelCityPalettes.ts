/**
 * test_aventura/logic/map/parcelCityPalettes.ts
 *
 * URBAN TYPOLOGY DECK, ARCHITECTURAL PALETTES & VISUAL HOUSE ROSTER SSoT
 *
 * Governs Block 4A.4 urban variety:
 *   1. 10 structurally distinct GBA/Johto/Hoenn urban typologies (`URBAN_TYPOLOGY_IDS`)
 *      with deterministic non-repeating regional deck allocation (`assignRegionalCityTypologies`).
 *   2. 5 per-city architectural roof palettes (`URBAN_PALETTE_IDS`).
 *   3. Visual-group deduplication (`VISUAL_HOUSE_GROUP_BY_PREFAB`) & `HouseRosterTracker`
 *      enforcing strict house repetition caps and zero identical adjacent houses.
 */

import type { DisplayText } from '@francogp/auditor';

import {
  URBAN_FLOOR_STYLES,
  URBAN_GARDEN_FOCUSES,
  URBAN_PERIMETER_FRAMES,
  type UrbanFenceStyle,
  type UrbanFloorStyle,
  type UrbanGardenFocus,
  type UrbanGenome,
  type UrbanPerimeterFrame,
  type UrbanPerimeterWallStyle
} from '../../types/map/poiTypes.ts';
import type { RectBox } from './parcelOccupancyBoard.ts';
import type { CityParcelBlueprint } from './parcelRegionLayouts.ts';
import { pickFrom, shuffleDeterministic } from './parcelRngUtils.ts';

const PALETTE_TUNING = {
  maxHouseWidthDefault: 6,
  terraceH: 9,
  terraceMinW: 16,
  terraceMaxW: 24,
  terraceGateClearance: 3,
  terraceMinCityW: 28,
  terraceMinCityH: 22,
  eastGateEdgePad: 6,
  minCityW30: 30,
  minCityW28: 28,
  minCityW26: 26,
  minCityW20: 20,
  minCityH26: 26,
  minCityH22: 22,
  minCityH20: 20,
  minCityH14: 14
} as const;

const URBAN_TYPOLOGY_IDS = [
  'saffron_monument_hub',
  'celadon_twin_avenue_lake',
  'pewter_elevated_terrace',
  'cerulean_stepped_circuit',
  'fuchsia_botanical_parkway',
  'lavender_sacred_enclave',
  'goldenrod_commercial_boulevard',
  'slateport_split_market',
  'riverside_canal_village',
  'verdanturf_fork_hamlet'
] as const;
export type UrbanTypologyId = (typeof URBAN_TYPOLOGY_IDS)[number];

const URBAN_PALETTE_IDS = [
  'slate_granite',
  'terracotta_warm',
  'botanical_emerald',
  'coastal_azure',
  'twilight_lavender'
] as const;
export type UrbanPaletteId = (typeof URBAN_PALETTE_IDS)[number];

const VISUAL_HOUSE_GROUP_IDS = [
  'orange_cottage',
  'wood_cottage',
  'gray_small',
  'green_condo',
  'pallet_blue',
  'wood_flowers',
  'green_plain',
  'purple_villa',
  'red_twostory',
  'pewter_slate',
  'blue_ranch'
] as const;
export type VisualHouseGroupId = (typeof VISUAL_HOUSE_GROUP_IDS)[number];

const DISTINCT_HOUSE_META_IDS = [
  'house_cerulean_orange',
  'house_wood_brown',
  'house_gray_small',
  'house_celadon_condo',
  'house_pallet_blue',
  'house_wood_flowers',
  'house_green_plain',
  'house_lavender_purple',
  'house_pallet_red',
  'house_pewter_slate',
  'house_vermilion_ranch'
] as const;
type DistinctHouseMetaId = (typeof DISTINCT_HOUSE_META_IDS)[number];

interface HouseCatalogSpec {
  readonly metaId: DistinctHouseMetaId;
  readonly group: VisualHouseGroupId;
  readonly width: 4 | 5 | 6;
  readonly height: 4 | 5;
}

const DISTINCT_HOUSE_SPECS: Readonly<Record<DistinctHouseMetaId, HouseCatalogSpec>> = {
  house_cerulean_orange: {
    metaId: 'house_cerulean_orange',
    group: 'orange_cottage',
    width: 4,
    height: 4
  },
  house_wood_brown: { metaId: 'house_wood_brown', group: 'wood_cottage', width: 4, height: 4 },
  house_gray_small: { metaId: 'house_gray_small', group: 'gray_small', width: 4, height: 4 },
  house_celadon_condo: { metaId: 'house_celadon_condo', group: 'green_condo', width: 4, height: 5 },
  house_pallet_blue: { metaId: 'house_pallet_blue', group: 'pallet_blue', width: 5, height: 4 },
  house_wood_flowers: { metaId: 'house_wood_flowers', group: 'wood_flowers', width: 5, height: 4 },
  house_green_plain: { metaId: 'house_green_plain', group: 'green_plain', width: 5, height: 4 },
  house_lavender_purple: {
    metaId: 'house_lavender_purple',
    group: 'purple_villa',
    width: 5,
    height: 4
  },
  house_pallet_red: { metaId: 'house_pallet_red', group: 'red_twostory', width: 5, height: 5 },
  house_pewter_slate: { metaId: 'house_pewter_slate', group: 'pewter_slate', width: 5, height: 5 },
  house_vermilion_ranch: {
    metaId: 'house_vermilion_ranch',
    group: 'blue_ranch',
    width: 6,
    height: 4
  }
};

const VISUAL_HOUSE_GROUP_MAP: ReadonlyMap<string, VisualHouseGroupId> = new Map<
  string,
  VisualHouseGroupId
>([
  ['house_cerulean_orange', 'orange_cottage'],
  ['house_cerulean_orange', 'orange_cottage'],
  ['house_cerulean_orange.png', 'orange_cottage'],
  ['house_cerulean_orange.png', 'orange_cottage'],
  ['house_wood_brown', 'wood_cottage'],
  ['house_wood_brown.png', 'wood_cottage'],
  ['house_gray_small', 'gray_small'],
  ['house_gray_small.png', 'gray_small'],
  ['house_celadon_condo', 'green_condo'],
  ['house_celadon_brick_2story', 'green_condo'],
  ['house_celadon_condo.png', 'green_condo'],
  ['house_celadon_brick_2story.png', 'green_condo'],
  ['house_pallet_blue', 'pallet_blue'],
  ['house_pallet_blue.png', 'pallet_blue'],
  ['house_wood_flowers', 'wood_flowers'],
  ['house_wood_flowers.png', 'wood_flowers'],
  ['house_green_plain', 'green_plain'],
  ['house_green_plain.png', 'green_plain'],
  ['house_lavender_purple', 'purple_villa'],
  ['house_lavender_purple', 'purple_villa'],
  ['house_lavender_purple.png', 'purple_villa'],
  ['house_lavender_purple.png', 'purple_villa'],
  ['house_pallet_red', 'red_twostory'],
  ['house_pallet_red', 'red_twostory'],
  ['house_pallet_red.png', 'red_twostory'],
  ['house_pallet_red.png', 'red_twostory'],
  ['house_pewter_slate', 'pewter_slate'],
  ['house_pewter_slate.png', 'pewter_slate'],
  ['house_vermilion_ranch', 'blue_ranch'],
  ['house_vermilion_ranch', 'blue_ranch'],
  ['house_vermilion_ranch.png', 'blue_ranch'],
  ['house_vermilion_ranch.png', 'blue_ranch']
]);

export function resolveVisualHouseGroup(key: string): VisualHouseGroupId {
  return VISUAL_HOUSE_GROUP_MAP.get(key) ?? 'wood_cottage';
}

/**
 * Unifies visually twin roof families (`wood_flowers`+`green_plain` green chimneys,
 * `wood_cottage`+`orange_cottage`+`gray_small` ribbed orange roofs, `pallet_blue`+`pewter_slate`
 * dark slate) so they never spawn side-by-side in the same city block while keeping all 11 sprites.
 */
export function resolveAdjacentHouseRoofFamily(key: string): string {
  const group = resolveVisualHouseGroup(key);
  if (group === 'wood_flowers' || group === 'green_plain') return 'green_chimney_roof';
  if (group === 'wood_cottage' || group === 'orange_cottage' || group === 'gray_small') {
    return 'orange_ribbed_roof';
  }
  if (group === 'pallet_blue' || group === 'pewter_slate') return 'slate_red_door_roof';
  return group;
}

const PALETTE_HOUSE_POOLS: Readonly<Record<UrbanPaletteId, readonly DistinctHouseMetaId[]>> = {
  slate_granite: [
    'house_pewter_slate',
    'house_gray_small',
    'house_pallet_blue',
    'house_wood_brown',
    'house_celadon_condo',
    'house_green_plain'
  ],
  terracotta_warm: [
    'house_cerulean_orange',
    'house_pallet_red',
    'house_wood_flowers',
    'house_vermilion_ranch',
    'house_wood_brown',
    'house_pallet_blue'
  ],
  botanical_emerald: [
    'house_celadon_condo',
    'house_green_plain',
    'house_wood_flowers',
    'house_pallet_blue',
    'house_wood_brown',
    'house_gray_small'
  ],
  coastal_azure: [
    'house_vermilion_ranch',
    'house_pallet_blue',
    'house_green_plain',
    'house_gray_small',
    'house_wood_flowers',
    'house_celadon_condo'
  ],
  twilight_lavender: [
    'house_lavender_purple',
    'house_pewter_slate',
    'house_wood_brown',
    'house_pallet_red',
    'house_gray_small',
    'house_celadon_condo'
  ]
};

const PALETTE_BY_TYPOLOGY: Readonly<Record<UrbanTypologyId, readonly UrbanPaletteId[]>> = {
  saffron_monument_hub: ['terracotta_warm', 'slate_granite', 'twilight_lavender'],
  celadon_twin_avenue_lake: ['botanical_emerald', 'coastal_azure', 'terracotta_warm'],
  pewter_elevated_terrace: ['slate_granite', 'twilight_lavender'],
  cerulean_stepped_circuit: ['coastal_azure', 'terracotta_warm', 'botanical_emerald'],
  fuchsia_botanical_parkway: ['botanical_emerald', 'terracotta_warm'],
  lavender_sacred_enclave: ['twilight_lavender', 'slate_granite'],
  goldenrod_commercial_boulevard: ['terracotta_warm', 'botanical_emerald', 'coastal_azure'],
  slateport_split_market: ['coastal_azure', 'terracotta_warm', 'slate_granite'],
  riverside_canal_village: ['botanical_emerald', 'coastal_azure', 'terracotta_warm'],
  verdanturf_fork_hamlet: ['botanical_emerald', 'terracotta_warm', 'twilight_lavender']
};

export interface PickHouseOptions {
  readonly maxWidth?: number;
  readonly maxHeight?: number;
  readonly excludeGroups?: ReadonlySet<VisualHouseGroupId>;
  readonly maxRepeatsPerGroup?: number;
}

/**
 * Per-city stateful roster tracker enforcing architectural palette harmony,
 * zero adjacent duplicate house sprites, and strict repetition caps.
 */
export class HouseRosterTracker {
  private readonly primaryPool: readonly DistinctHouseMetaId[];
  private readonly fallbackPool: readonly DistinctHouseMetaId[];
  private readonly rng: () => number;
  private readonly counts = new Map<VisualHouseGroupId, number>();
  private totalPlaced = 0;

  public constructor(palette: UrbanPaletteId, rng: () => number) {
    this.rng = rng;
    this.primaryPool = shuffleDeterministic(PALETTE_HOUSE_POOLS[palette], rng);
    const primarySet = new Set<DistinctHouseMetaId>(this.primaryPool);
    const remaining = DISTINCT_HOUSE_META_IDS.filter((id) => !primarySet.has(id));
    this.fallbackPool = shuffleDeterministic(remaining, rng);
  }

  public getPlacedCount(): number {
    return this.totalPlaced;
  }

  public getGroupCount(metaId: string): number {
    return this.counts.get(resolveVisualHouseGroup(metaId)) ?? 0;
  }

  public recordPlaced(metaId: string): void {
    const group = resolveVisualHouseGroup(metaId);
    this.counts.set(group, (this.counts.get(group) ?? 0) + 1);
    this.totalPlaced++;
  }

  public pickHouse(opts: PickHouseOptions = {}): DistinctHouseMetaId {
    const maxW = opts.maxWidth ?? PALETTE_TUNING.maxHouseWidthDefault;
    const maxH = opts.maxHeight ?? 5;
    const maxCap = opts.maxRepeatsPerGroup ?? 2;
    const excluded = opts.excludeGroups;

    const fits = (id: DistinctHouseMetaId, cap: number, respectExclude: boolean): boolean => {
      const spec = DISTINCT_HOUSE_SPECS[id];
      if (spec.width > maxW || spec.height > maxH) return false;
      if (respectExclude && excluded?.has(spec.group)) return false;
      return (this.counts.get(spec.group) ?? 0) < cap;
    };

    // Pass 1: unique in primary palette -> Pass 2: unique in all 11 distinct sprites
    for (const pool of [this.primaryPool, this.fallbackPool]) {
      const zeroMatches = pool.filter((id) => fits(id, 1, true));
      if (zeroMatches.length > 0) return zeroMatches[0]!;
    }
    // Pass 3: relax excludeGroups for unique sprites before repeating any sprite
    for (const pool of [this.primaryPool, this.fallbackPool]) {
      const uniqueAny = pool.filter((id) => fits(id, 1, false));
      if (uniqueAny.length > 0) return uniqueAny[0]!;
    }
    // Pass 4: allow up to maxCap (2) only after exhausting unique fits
    for (const pool of [this.primaryPool, this.fallbackPool]) {
      const capped = pool.filter((id) => fits(id, maxCap, true));
      if (capped.length > 0) return capped[0]!;
    }
    const ordered = [...this.primaryPool, ...this.fallbackPool].sort(
      (a, b) => this.getGroupCount(a) - this.getGroupCount(b)
    );
    return ordered[0] ?? pickFrom(DISTINCT_HOUSE_META_IDS, this.rng);
  }
}

export interface CityTerraceSpec {
  readonly box: RectBox;
  readonly stairX: number;
  readonly terraceStreetY: number;
}

export interface CityDesignAssignment {
  readonly typology: UrbanTypologyId;
  readonly palette: UrbanPaletteId;
  readonly genome: UrbanGenome;
  readonly terrace?: CityTerraceSpec;
}

/**
 * Computes a collision-free Tier-1 northern plateau + double stone staircase inside `cityBp`
 * for `pewter_elevated_terrace`, returning null if cardinal gateways make a terrace unsafe.
 */
function computePewterCityTerrace(bp: CityParcelBlueprint): CityTerraceSpec | null {
  const { x, y, w, h } = bp.box;
  if (bp.elevation > 0 || bp.hasPort || bp.isSurfOnly) return null;
  if (w < PALETTE_TUNING.terraceMinCityW || h < PALETTE_TUNING.terraceMinCityH) return null;

  const ty = y + 2;
  const maxFootY = ty + PALETTE_TUNING.terraceH; // projected cliff foot row
  const westGateY = bp.gateways.west !== undefined ? y + bp.gateways.west : undefined;
  const eastGateY = bp.gateways.east !== undefined ? y + bp.gateways.east : undefined;
  const westOverlaps = westGateY !== undefined && westGateY >= ty - 2 && westGateY <= maxFootY + 2;
  const eastOverlaps = eastGateY !== undefined && eastGateY >= ty - 2 && eastGateY <= maxFootY + 2;

  let minX = westOverlaps ? x + 5 : x + 3;
  let maxX = eastOverlaps ? x + w - PALETTE_TUNING.eastGateEdgePad : x + w - 4;

  if (bp.gateways.north !== undefined) {
    const ngX = x + bp.gateways.north;
    const leftSpan = ngX - PALETTE_TUNING.terraceGateClearance - minX + 1;
    const rightSpan = maxX - (ngX + 2 + PALETTE_TUNING.terraceGateClearance) + 1;
    if (leftSpan >= PALETTE_TUNING.terraceMinW && leftSpan >= rightSpan) {
      maxX = ngX - PALETTE_TUNING.terraceGateClearance;
    } else if (rightSpan >= PALETTE_TUNING.terraceMinW) {
      minX = ngX + 2 + PALETTE_TUNING.terraceGateClearance;
    } else {
      return null;
    }
  }

  const availW = maxX - minX + 1;
  if (availW < PALETTE_TUNING.terraceMinW) return null;
  const tw = Math.min(PALETTE_TUNING.terraceMaxW, availW);
  const tx = minX + Math.floor((availW - tw) / 2);
  const stairX = tx + Math.floor(tw / 2) - 1;
  const terraceStreetY = ty + PALETTE_TUNING.terraceH - 3;

  return {
    box: { x: tx, y: ty, w: tw, h: PALETTE_TUNING.terraceH },
    stairX,
    terraceStreetY
  };
}

function isTypologyEligible(bp: CityParcelBlueprint, t: UrbanTypologyId): boolean {
  const { w, h } = bp.box;
  if (bp.personality === 'harbor_city') {
    return t === 'slateport_split_market';
  }
  if (bp.personality !== 'metropolis_square' && bp.personality !== 'garden_town') {
    return false;
  }

  switch (t) {
    case 'saffron_monument_hub':
      return w >= PALETTE_TUNING.minCityW30 && h >= PALETTE_TUNING.minCityH26;
    case 'celadon_twin_avenue_lake':
      return w >= PALETTE_TUNING.minCityW30 && h >= PALETTE_TUNING.minCityH22 && bp.elevation === 0;
    case 'pewter_elevated_terrace':
      return computePewterCityTerrace(bp) !== null;
    case 'cerulean_stepped_circuit':
      return w >= PALETTE_TUNING.minCityW26 && h >= PALETTE_TUNING.minCityH20;
    case 'fuchsia_botanical_parkway':
      return w >= PALETTE_TUNING.minCityW30 && h >= PALETTE_TUNING.minCityH22;
    case 'lavender_sacred_enclave':
      return w >= PALETTE_TUNING.minCityW28 && h >= PALETTE_TUNING.minCityH20;
    case 'goldenrod_commercial_boulevard':
      return w >= PALETTE_TUNING.minCityW28 && h >= PALETTE_TUNING.minCityH26;
    case 'slateport_split_market':
      return w >= PALETTE_TUNING.minCityW28 && h >= PALETTE_TUNING.minCityH20;
    case 'riverside_canal_village':
      return (
        w >= PALETTE_TUNING.minCityW28 &&
        h >= PALETTE_TUNING.minCityH20 &&
        bp.elevation === 0 &&
        !bp.hasPort
      );
    case 'verdanturf_fork_hamlet':
      return w >= PALETTE_TUNING.minCityW20 && h >= PALETTE_TUNING.minCityH14;
  }
}

function scoreTypologyAffinity(bp: CityParcelBlueprint, t: UrbanTypologyId): number {
  let score = 0;
  if (bp.personality === 'metropolis_square') {
    if (
      t === 'saffron_monument_hub' ||
      t === 'celadon_twin_avenue_lake' ||
      t === 'goldenrod_commercial_boulevard' ||
      t === 'fuchsia_botanical_parkway'
    ) {
      score += 2;
    }
  } else if (bp.personality === 'garden_town') {
    if (
      t === 'riverside_canal_village' ||
      t === 'verdanturf_fork_hamlet' ||
      t === 'lavender_sacred_enclave' ||
      t === 'pewter_elevated_terrace'
    ) {
      score += 2;
    }
  }
  if (bp.poiType === 'town' && t === 'verdanturf_fork_hamlet') score += 3;
  if (bp.hasPort && t === 'slateport_split_market') score += 4;
  return score;
}

const FULL_STONE_ELIGIBLE_TYPOLOGIES: ReadonlySet<UrbanTypologyId> = new Set<UrbanTypologyId>([
  'saffron_monument_hub',
  'goldenrod_commercial_boulevard',
  'celadon_twin_avenue_lake',
  'fuchsia_botanical_parkway'
]);

const MODERN_CHIC_TYPOLOGIES: ReadonlySet<UrbanTypologyId> = new Set<UrbanTypologyId>([
  'saffron_monument_hub',
  'goldenrod_commercial_boulevard',
  'celadon_twin_avenue_lake',
  'fuchsia_botanical_parkway'
]);

const STARTER_WHITE_FENCE_PROB = 0.45 as const;

function isFloorStyleEligible(
  city: CityParcelBlueprint,
  typology: UrbanTypologyId,
  floor: UrbanFloorStyle,
  coastalCityIds?: ReadonlySet<DisplayText>
): boolean {
  if (floor === 'full_stone_metropolis') {
    return (
      city.box.w >= PALETTE_TUNING.minCityW28 &&
      !city.hasPort &&
      !city.isSurfOnly &&
      FULL_STONE_ELIGIBLE_TYPOLOGIES.has(typology)
    );
  }
  if (floor === 'coastal_sand_plaza') {
    return (
      typology !== 'pewter_elevated_terrace' &&
      computePewterCityTerrace(city) === null &&
      !city.hasPort &&
      city.personality !== 'surf_island' &&
      Boolean(coastalCityIds?.has(city.id))
    );
  }
  return true;
}

function isPerimeterFrameEligible(
  city: CityParcelBlueprint,
  typology: UrbanTypologyId,
  frame: UrbanPerimeterFrame,
  floorStyle?: UrbanFloorStyle
): boolean {
  if (floorStyle === 'coastal_sand_plaza') {
    return frame === 'open_natural';
  }
  if (frame === 'mountain_amphitheater') {
    return (
      city.elevation === 0 &&
      !city.hasPort &&
      !city.isSurfOnly &&
      typology !== 'pewter_elevated_terrace' &&
      city.box.w >= PALETTE_TUNING.minCityW26
    );
  }
  if (frame === 'waterfront_moat') {
    return (
      city.elevation === 0 &&
      !city.hasPort &&
      !city.isSurfOnly &&
      typology !== 'pewter_elevated_terrace' &&
      city.box.w >= PALETTE_TUNING.minCityW26
    );
  }
  if (frame === 'walled_perimeter') {
    return !city.hasPort && !city.isSurfOnly && city.box.w >= PALETTE_TUNING.minCityW20;
  }
  if (frame === 'deep_forest_enclave') {
    return !city.hasPort && !city.isSurfOnly;
  }
  return true;
}

function resolveGardenFocus(typology: UrbanTypologyId, index: number): UrbanGardenFocus {
  if (typology === 'slateport_split_market') return 'market_crates';
  if (typology === 'riverside_canal_village' || typology === 'celadon_twin_avenue_lake') {
    return index % 2 === 0 ? 'pond_sanctuary' : 'fountain_plaza';
  }
  if (typology === 'fuchsia_botanical_parkway' || typology === 'verdanturf_fork_hamlet') {
    return 'gated_pokemon_park';
  }
  return URBAN_GARDEN_FOCUSES[index % URBAN_GARDEN_FOCUSES.length] ?? 'enclosed_house_yards';
}

function resolveFenceStyle(
  typology: UrbanTypologyId,
  floorStyle: UrbanFloorStyle,
  _perimeterFrame: UrbanPerimeterFrame,
  index: number
): UrbanFenceStyle {
  // Chic / stone metropolis settlements never mix rustic wood logs; always use sleek white/metal picket
  if (floorStyle === 'full_stone_metropolis' || MODERN_CHIC_TYPOLOGIES.has(typology)) {
    return 'white_picket';
  }
  // Rural, coastal & garden towns rotate cleanly between white picket (parks/yards) and rustic wood rail
  return index % 2 === 0 ? 'white_picket' : 'wood_rail';
}

function resolvePerimeterWallStyle(
  typology: UrbanTypologyId,
  floorStyle: UrbanFloorStyle,
  perimeterFrame: UrbanPerimeterFrame,
  fenceStyle: UrbanFenceStyle,
  wallIndex: number
): UrbanPerimeterWallStyle {
  if (floorStyle === 'full_stone_metropolis') {
    return wallIndex % 2 === 0 ? 'urban_hedge' : 'urban_railing';
  }
  if (
    fenceStyle === 'wood_rail' &&
    (typology === 'pewter_elevated_terrace' || perimeterFrame === 'deep_forest_enclave')
  ) {
    return 'wood_post';
  }
  return fenceStyle;
}

/**
 * Assigns structurally distinct urban typologies, architectural palettes, and composable
 * UrbanGenome traits across all cities in a region without early repetition.
 */
export function assignRegionalCityTypologies(
  cities: readonly CityParcelBlueprint[],
  rng: () => number,
  coastalCityIds?: ReadonlySet<DisplayText>
): ReadonlyMap<DisplayText, CityDesignAssignment> {
  const assignments = new Map<DisplayText, CityDesignAssignment>();
  const usedInCycle = new Set<UrbanTypologyId>();
  const usedFloors = new Set<UrbanFloorStyle>();
  const usedFrames = new Set<UrbanPerimeterFrame>();
  const deckBase = shuffleDeterministic(URBAN_TYPOLOGY_IDS, rng);
  const floorDeck = shuffleDeterministic(URBAN_FLOOR_STYLES, rng);
  const frameDeck = shuffleDeterministic(URBAN_PERIMETER_FRAMES, rng);

  // Preserve natural bp.cities progression order so early cities exhaust the 10-typology deck
  // without premature repeats, while reserving starter/harbor typologies up front.
  if (cities.some((c) => c.personality === 'starter')) {
    usedInCycle.add('verdanturf_fork_hamlet');
  }
  if (cities.some((c) => c.personality === 'harbor_city')) {
    usedInCycle.add('slateport_split_market');
  }
  const ordered = [...cities];

  let cityCounter = 0;
  let stoneWallCounter = 0;
  for (const city of ordered) {
    if (
      city.personality === 'starter' ||
      city.personality === 'league_sanctuary' ||
      city.personality === 'surf_island'
    ) {
      const defaultTypology: UrbanTypologyId =
        city.personality === 'starter' ? 'verdanturf_fork_hamlet' : 'slateport_split_market';
      if (city.personality === 'starter') {
        usedInCycle.add(defaultTypology);
      }
      const palette = pickFrom(URBAN_PALETTE_IDS, rng);
      const starterFence: UrbanFenceStyle =
        rng() < STARTER_WHITE_FENCE_PROB ? 'white_picket' : 'wood_rail';
      const surfFence: UrbanFenceStyle = rng() < 0.5 ? 'white_picket' : 'wood_rail';
      const genome: UrbanGenome =
        city.personality === 'starter'
          ? {
              floorStyle: 'classic_lawn',
              perimeterFrame: 'deep_forest_enclave',
              gardenFocus: 'enclosed_house_yards',
              fenceStyle: starterFence,
              perimeterWallStyle: starterFence
            }
          : city.personality === 'league_sanctuary'
            ? {
                floorStyle: 'classic_lawn',
                perimeterFrame: 'open_natural',
                gardenFocus: 'fountain_plaza',
                fenceStyle: 'white_picket',
                perimeterWallStyle: 'white_picket'
              }
            : {
                floorStyle: 'classic_lawn',
                perimeterFrame: 'open_natural',
                gardenFocus: 'fountain_plaza',
                fenceStyle: surfFence,
                perimeterWallStyle: surfFence
              };
      assignments.set(city.id, { typology: defaultTypology, palette, genome });
      continue;
    }

    let chosen: UrbanTypologyId;
    if (city.personality === 'harbor_city') {
      chosen = 'slateport_split_market';
      usedInCycle.add(chosen);
    } else {
      let freshEligible = deckBase.filter(
        (t) => !usedInCycle.has(t) && isTypologyEligible(city, t)
      );
      if (freshEligible.length === 0) {
        usedInCycle.clear();
        freshEligible = deckBase.filter((t) => isTypologyEligible(city, t));
      }

      const bestPool = freshEligible.toSorted(
        (a, b) => scoreTypologyAffinity(city, b) - scoreTypologyAffinity(city, a)
      );
      chosen = bestPool[0] ?? 'cerulean_stepped_circuit';
      usedInCycle.add(chosen);
    }

    let eligibleFloors = floorDeck.filter(
      (f) => !usedFloors.has(f) && isFloorStyleEligible(city, chosen, f, coastalCityIds)
    );
    if (eligibleFloors.length === 0) {
      usedFloors.clear();
      eligibleFloors = floorDeck.filter((f) =>
        isFloorStyleEligible(city, chosen, f, coastalCityIds)
      );
    }
    const floorStyle =
      eligibleFloors.find((f) => f !== 'classic_lawn') ?? eligibleFloors[0] ?? 'classic_lawn';
    usedFloors.add(floorStyle);

    let eligibleFrames = frameDeck.filter(
      (fr) => !usedFrames.has(fr) && isPerimeterFrameEligible(city, chosen, fr, floorStyle)
    );
    if (eligibleFrames.length === 0) {
      usedFrames.clear();
      eligibleFrames = frameDeck.filter((fr) =>
        isPerimeterFrameEligible(city, chosen, fr, floorStyle)
      );
    }
    const perimeterFrame =
      floorStyle === 'coastal_sand_plaza'
        ? 'open_natural'
        : (eligibleFrames.find((fr) => fr !== 'open_natural') ??
          eligibleFrames[0] ??
          'open_natural');
    usedFrames.add(perimeterFrame);

    const gardenFocus = resolveGardenFocus(chosen, cityCounter);
    const fenceStyle = resolveFenceStyle(chosen, floorStyle, perimeterFrame, cityCounter);
    const perimeterWallStyle = resolvePerimeterWallStyle(
      chosen,
      floorStyle,
      perimeterFrame,
      fenceStyle,
      floorStyle === 'full_stone_metropolis' && perimeterFrame === 'walled_perimeter'
        ? stoneWallCounter++
        : cityCounter
    );
    cityCounter++;
    const genome: UrbanGenome = {
      floorStyle,
      perimeterFrame,
      gardenFocus,
      fenceStyle,
      perimeterWallStyle
    };

    const paletteChoices = PALETTE_BY_TYPOLOGY[chosen];
    const palette = pickFrom(paletteChoices, rng);
    const terrace =
      chosen === 'pewter_elevated_terrace'
        ? (computePewterCityTerrace(city) ?? undefined)
        : undefined;

    assignments.set(city.id, { typology: chosen, palette, genome, terrace });
  }

  return assignments;
}
