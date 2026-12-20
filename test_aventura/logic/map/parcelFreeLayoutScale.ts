/**
 * test_aventura/logic/map/parcelFreeLayoutScale.ts
 *
 * CANONICAL REGIONAL SCALE CONFIGURATIONS FOR PARCEL-FIRST ("CAJAS") GENERATOR
 *
 * Defines the single source of truth for supported Parcel-First world dimensions (256, 400),
 * parameterized N×M asymmetric macro-sector layouts for 256x256 (4x4) and 400x400 (6x6),
 * and mandatory regional city/gym invariants (>=8 eligible cities, exactly 8 gyms).
 */

export const PARCEL_SIZE_MEDIUM = 256 as const;
const PARCEL_SIZE_LARGE = 400 as const;

export const REQUIRED_REGIONAL_GYM_COUNT = 8 as const;
export const MIN_ELIGIBLE_REGIONAL_CITIES = REQUIRED_REGIONAL_GYM_COUNT;
export const MIN_TOTAL_REGIONAL_SETTLEMENTS = MIN_ELIGIBLE_REGIONAL_CITIES + 2;

export const PARCEL_BOX_WORLD_SIZES = [PARCEL_SIZE_MEDIUM, PARCEL_SIZE_LARGE] as const;
export type ParcelBoxWorldSize = (typeof PARCEL_BOX_WORLD_SIZES)[number];

export interface RegionalSettlementLike {
  readonly id: string;
  readonly poiType: string;
  readonly personality: string;
  readonly hasGym: boolean;
}

export function isEligibleRegionalGymCity(city: RegionalSettlementLike): boolean {
  return (
    city.personality !== 'starter' &&
    city.personality !== 'league_sanctuary' &&
    city.poiType !== 'pokemon_league'
  );
}

/**
 * Fail-loud invariant check ensuring every Continent Studio region has:
 *   - At least 8 eligible cities/islands (excluding Starter Town & Pokémon League)
 *   - Exactly 8 gyms (1 per city, never on Starter Town or Pokémon League)
 */
export function assertRegionalSettlementAndGymInvariants(
  cities: readonly RegionalSettlementLike[],
  contextLabel: string
): void {
  const eligibleCities = cities.filter((city) => isEligibleRegionalGymCity(city));
  if (eligibleCities.length < MIN_ELIGIBLE_REGIONAL_CITIES) {
    throw new Error(
      `[regionalInvariants] ${contextLabel} has only ${eligibleCities.length} eligible cities; minimum required is ${MIN_ELIGIBLE_REGIONAL_CITIES}.`
    );
  }

  const invalidGymHost = cities.find((city) => city.hasGym && !isEligibleRegionalGymCity(city));
  if (invalidGymHost) {
    throw new Error(
      `[regionalInvariants] ${contextLabel} assigns a gym to non-eligible settlement "${invalidGymHost.id}".`
    );
  }

  const gymCount = cities.filter((city) => city.hasGym).length;
  if (gymCount !== REQUIRED_REGIONAL_GYM_COUNT) {
    throw new Error(
      `[regionalInvariants] ${contextLabel} has ${gymCount} gyms; exactly ${REQUIRED_REGIONAL_GYM_COUNT} gyms are required.`
    );
  }
}

export interface FreeLayoutScaleConfig {
  readonly size: ParcelBoxWorldSize;
  readonly gridCols: number;
  readonly gridRows: number;
  readonly bandOrigin: number;
  readonly targetSpan: number;
  readonly bandMinSize: number;
  readonly bandMaxSize: number;
  readonly bandRawBase: number;
  readonly bandRawJitter: number;
  readonly minMainlandCities: number;
  readonly maxMainlandCities: number;
  readonly maxMetropolisCount: number;
  readonly maxRusticTownCount: number;
  readonly maxRouteGates: number;
  readonly maxVertGates: number;
  readonly maxHorizGates: number;
  readonly defaultExtraLoops: number;
  readonly extraBayCount: number;
  readonly minSurfIslands: 1 | 2;
  readonly maxSurfIslands: 1 | 2 | 3;
  readonly maxCoastalBridges: number;
  readonly maxMountainTunnels: number;
  readonly maxSectorMassifsBonus: number;
  readonly maxSectorLakesCap: number;
  readonly extraRiversBonus: number;
  readonly routeDistanceEstimate: number;
}

const SCALE_256_VALUES = {
  size: 256,
  gridCols: 4,
  gridRows: 4,
  bandOrigin: 18,
  targetSpan: 216,
  bandMinSize: 46,
  bandMaxSize: 62,
  bandRawBase: 48,
  bandRawJitter: 14,
  minMainlandCities: 8,
  maxMainlandCities: 11,
  maxMetropolisCount: 2,
  maxRusticTownCount: 2,
  maxRouteGates: 3,
  maxVertGates: 2,
  maxHorizGates: 2,
  defaultExtraLoops: 3,
  extraBayCount: 1,
  minSurfIslands: 1,
  maxSurfIslands: 2,
  maxCoastalBridges: 1,
  maxMountainTunnels: 2,
  maxSectorMassifsBonus: 0,
  maxSectorLakesCap: 6,
  extraRiversBonus: 0,
  routeDistanceEstimate: 28
} as const satisfies FreeLayoutScaleConfig;

const SCALE_400_VALUES = {
  size: 400,
  gridCols: 6,
  gridRows: 6,
  bandOrigin: 20,
  targetSpan: 360,
  bandMinSize: 52,
  bandMaxSize: 68,
  bandRawBase: 54,
  bandRawJitter: 14,
  minMainlandCities: 10,
  maxMainlandCities: 18,
  maxMetropolisCount: 4,
  maxRusticTownCount: 4,
  maxRouteGates: 6,
  maxVertGates: 3,
  maxHorizGates: 3,
  defaultExtraLoops: 6,
  extraBayCount: 2,
  minSurfIslands: 2,
  maxSurfIslands: 2,
  maxCoastalBridges: 2,
  maxMountainTunnels: 3,
  maxSectorMassifsBonus: 3,
  maxSectorLakesCap: 8,
  extraRiversBonus: 1,
  routeDistanceEstimate: 36
} as const satisfies FreeLayoutScaleConfig;

export const FREE_LAYOUT_SCALE_CONFIGS: Readonly<
  Record<ParcelBoxWorldSize, FreeLayoutScaleConfig>
> = {
  256: SCALE_256_VALUES,
  400: SCALE_400_VALUES
};

export function normalizeParcelWorldSize(raw: number): ParcelBoxWorldSize {
  if (raw === PARCEL_SIZE_LARGE) return PARCEL_SIZE_LARGE;
  return PARCEL_SIZE_MEDIUM;
}
