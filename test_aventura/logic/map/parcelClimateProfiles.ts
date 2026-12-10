/**
 * test_aventura/logic/map/parcelClimateProfiles.ts
 *
 * SEED-DRIVEN REGIONAL ECOLOGICAL & GEOGRAPHIC PROFILE SYNTHESIZER
 *
 * Eliminates rigid "every map looks the same" generation by giving each seed a genuinely distinct,
 * realistic continental geography while allowing Studio sliders to override/bias any axis on demand:
 *   - 'alpine_cordillera': Towering continuous 1-3 tier mountain ranges walling entire routes & valleys
 *   - 'emerald_woodland':  Lush dense forests (emerald oak, autumn golden, or pine taiga), minimal rock
 *   - 'archipelago_coast': Deep ocean fjords, tight coastal routes, multi-axis rivers & Surf islands
 *   - 'river_lakelands':   Rich freshwater basins (rivers-only, lakes-only, or rivers+lakes confluences)
 *   - 'foothill_crags':    Scattered compact 1-tier rocky mesas & crags mixed with woods and meadows
 *   - 'grand_mosaic':      Balanced classic Pokémon region combining mountains, rivers, lakes, coast & forest
 */

import {
  MIN_ELIGIBLE_REGIONAL_CITIES,
  MIN_TOTAL_REGIONAL_SETTLEMENTS,
  PARCEL_SIZE_MEDIUM,
  type FreeLayoutScaleConfig
} from './parcelFreeLayoutScale.ts';
import { createParcelRng } from './parcelRegionLayouts.ts';

export const REGION_CLIMATE_ARCHETYPES = [
  'alpine_cordillera',
  'emerald_woodland',
  'archipelago_coast',
  'river_lakelands',
  'foothill_crags',
  'grand_mosaic'
] as const;
export type RegionClimateArchetype = (typeof REGION_CLIMATE_ARCHETYPES)[number];

export type ClimateArchetypeSelection = 'auto' | RegionClimateArchetype;

const FOREST_BIOME_STYLES = ['emerald_oak', 'autumn_golden', 'pine_taiga', 'mixed_woods'] as const;
export type ForestBiomeStyle = (typeof FOREST_BIOME_STYLES)[number];

const HYDRO_DRAINAGE_STYLES = [
  'dry_highland',
  'rivers_only',
  'lakes_only',
  'rivers_and_lakes',
  'delta_floodplain'
] as const;
export type HydroDrainageStyle = (typeof HYDRO_DRAINAGE_STYLES)[number];

const MOUNTAIN_PALETTE_MODES = ['mixed', 'mostly_gray', 'mostly_brown'] as const;
export type MountainPaletteMode = (typeof MOUNTAIN_PALETTE_MODES)[number];

export interface ParcelSliderOverrides {
  readonly oceanWaterPercentage?: number;
  readonly mountainPercentage?: number;
  readonly lakeCount?: number;
  readonly poiTargetCount?: number;
  readonly allowBridges?: boolean;
  readonly climateArchetype?: RegionClimateArchetype;
}

export interface RegionalClimateProfile {
  readonly archetype: RegionClimateArchetype;
  readonly forestStyle: ForestBiomeStyle;
  readonly hydroStyle: HydroDrainageStyle;
  readonly mountainPaletteMode: MountainPaletteMode;
  readonly continentAngle: number;
  /** Target fraction (0..0.80) of non-playable exterior land covered by continuous mountain ranges. */
  readonly mountainCoverage: number;
  /** Maximum mountain elevation tier (0 = flat/no mountains, 1 = small crags, 2 = highland ridges, 3 = alpine peaks). */
  readonly maxMountainTier: 0 | 1 | 2 | 3;
  /** Number of dedicated sector cave massifs (0..4). */
  readonly maxSectorMassifs: number;
  /** Coastal tightness (0.15 = broad inland continent, 0.65 = deep fjords & tight coastal routes). */
  readonly coastalWaterLevel: number;
  /** Maximum multi-axis regional rivers (0..3). */
  readonly maxRivers: number;
  /** Target interior & lakeside freshwater lakes (0..8). */
  readonly targetLakeCount: number;
  /** Target Badge 5+ Surf Islands (1..2). */
  readonly surfIslandCount: 1 | 2;
  /** Target mainland cities on the 4x4 sector lattice (6..11). */
  readonly targetMainlandCities: number;
  /** Noise frequency for mountain formations (higher = smaller scattered crags; lower = huge sweeping cordilleras). */
  readonly mountainFrequency: number;
}

const DEFAULT_STUDIO_OCEAN_PCT = 0.35 as const;
const DEFAULT_STUDIO_MOUNTAIN_PCT = 0.22 as const;
const DEFAULT_STUDIO_LAKE_COUNT = 3 as const;
const SLIDER_EPSILON = 0.015 as const;

const CLIMATE_TUNING = {
  alpineMountainBase: 0.62,
  alpineMountainRange: 0.16,
  alpineCoastBase: 0.24,
  alpineCoastRange: 0.1,
  alpineMountainFreq: 0.013,
  woodlandMountainBase: 0.24,
  woodlandMountainRange: 0.1,
  woodlandCoastBase: 0.22,
  woodlandCoastRange: 0.1,
  woodlandMountainFreq: 0.024,
  archipelagoMountainBase: 0.3,
  archipelagoMountainRange: 0.12,
  archipelagoTier2Prob: 0.35,
  archipelagoMassifProb: 0.4,
  archipelagoCoastRange: 0.12,
  archipelagoMountainFreq: 0.022,
  lakelandsMountainBase: 0.28,
  lakelandsMountainRange: 0.14,
  lakelandsTierProb: 0.4,
  lakelandsCoastBase: 0.36,
  lakelandsCoastRange: 0.12,
  lakelandsMaxLakes: 6,
  lakelandsSurfProb: 0.4,
  lakelandsMountainFreq: 0.02,
  foothillMountainBase: 0.34,
  foothillMountainRange: 0.16,
  foothillCoastBase: 0.3,
  foothillCoastRange: 0.14,
  foothillMountainFreq: 0.032,
  mosaicMountainBase: 0.36,
  mosaicMountainRange: 0.14,
  mosaicCoastBase: 0.35,
  mosaicCoastRange: 0.1,
  mosaicMountainFreq: 0.017,
  sliderMountainScale: 1.45,
  sliderMountainMaxCov: 0.8,
  sliderMountainZeroCutoff: 0.04,
  sliderMountainTier1Cutoff: 0.14,
  sliderMountainTier2Cutoff: 0.28,
  sliderMassif1Cutoff: 0.16,
  sliderMassif3Cutoff: 0.3,
  sliderOceanDryCutoff: 0.2,
  sliderOceanLowCutoff: 0.3,
  sliderOceanMidCutoff: 0.44,
  sliderOceanDualSurfCutoff: 0.4,
  sliderMaxLakes: 8
} as const;

function pickOne<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length) % items.length]!;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function isNonDefaultSlider(value: number | undefined, defaultVal: number): value is number {
  return value !== undefined && Math.abs(value - defaultVal) > SLIDER_EPSILON;
}

/**
 * Resolves a seed-unique RegionalClimateProfile.
 * When Studio sliders remain at defaults, the seed freely explores the entire ecological space
 * (pure alpine mountains, pure woodland, water archipelago, rivers-only, lakes-only, small crags, grand mosaic).
 * When the user explicitly adjusts Studio sliders, those sliders directly reshape the resulting geography.
 */
export function resolveRegionalClimateProfile(
  seed: number,
  overrides: ParcelSliderOverrides = {}
): RegionalClimateProfile {
  const rng = createParcelRng(seed * 65537 + 17389);
  const archetype: RegionClimateArchetype =
    overrides.climateArchetype ??
    REGION_CLIMATE_ARCHETYPES[
      Math.abs(seed * 7 + Math.trunc(seed / 11)) % REGION_CLIMATE_ARCHETYPES.length
    ]!;

  const continentAngle = rng() * Math.PI * 2;
  let forestStyle: ForestBiomeStyle;
  let hydroStyle: HydroDrainageStyle;
  let mountainPaletteMode: MountainPaletteMode = pickOne(MOUNTAIN_PALETTE_MODES, rng);

  let mountainCoverage: number;
  let maxMountainTier: 0 | 1 | 2 | 3;
  let maxSectorMassifs: number;
  let coastalWaterLevel: number;
  let maxRivers: number;
  let targetLakeCount: number;
  let surfIslandCount: 1 | 2;
  let mountainFrequency: number;

  if (archetype === 'alpine_cordillera') {
    // Pure / Heavy Mountain Region: continuous 2-3 tier rock ranges walling entire routes & valleys!
    mountainCoverage =
      CLIMATE_TUNING.alpineMountainBase + rng() * CLIMATE_TUNING.alpineMountainRange;
    maxMountainTier = 3;
    maxSectorMassifs = 4;
    coastalWaterLevel = CLIMATE_TUNING.alpineCoastBase + rng() * CLIMATE_TUNING.alpineCoastRange;
    hydroStyle = pickOne<HydroDrainageStyle>(['dry_highland', 'rivers_only', 'lakes_only'], rng);
    maxRivers = hydroStyle === 'rivers_only' ? 1 : 0;
    targetLakeCount = hydroStyle === 'lakes_only' ? 2 + Math.floor(rng() * 2) : 0;
    forestStyle = pickOne<ForestBiomeStyle>(['pine_taiga', 'autumn_golden', 'mixed_woods'], rng);
    mountainPaletteMode = pickOne<MountainPaletteMode>(
      ['mostly_gray', 'mixed', 'mostly_brown'],
      rng
    );
    surfIslandCount = 1;
    mountainFrequency = CLIMATE_TUNING.alpineMountainFreq;
  } else if (archetype === 'emerald_woodland') {
    // Woodland / Forest Region: sprawling emerald or autumn woods framed by compact 1-tier rocky foothills
    mountainCoverage =
      CLIMATE_TUNING.woodlandMountainBase + rng() * CLIMATE_TUNING.woodlandMountainRange;
    maxMountainTier = 1;
    maxSectorMassifs = rng() > 0.5 ? 2 : 1;
    coastalWaterLevel =
      CLIMATE_TUNING.woodlandCoastBase + rng() * CLIMATE_TUNING.woodlandCoastRange;
    hydroStyle = pickOne<HydroDrainageStyle>(['dry_highland', 'lakes_only', 'rivers_only'], rng);
    maxRivers = hydroStyle === 'rivers_only' ? 1 : 0;
    targetLakeCount = hydroStyle === 'lakes_only' ? 2 + Math.floor(rng() * 3) : rng() > 0.5 ? 1 : 0;
    forestStyle = pickOne<ForestBiomeStyle>(['emerald_oak', 'autumn_golden', 'mixed_woods'], rng);
    surfIslandCount = 1;
    mountainFrequency = CLIMATE_TUNING.woodlandMountainFreq;
  } else if (archetype === 'archipelago_coast') {
    // Coastal Fjords & Peninsulas Region: deep ocean bays framed by coastal headlands, rivers & Surf islands
    mountainCoverage =
      CLIMATE_TUNING.archipelagoMountainBase + rng() * CLIMATE_TUNING.archipelagoMountainRange;
    maxMountainTier = rng() > CLIMATE_TUNING.archipelagoTier2Prob ? 2 : 1;
    maxSectorMassifs = rng() > CLIMATE_TUNING.archipelagoMassifProb ? 2 : 1;
    coastalWaterLevel = 0.5 + rng() * CLIMATE_TUNING.archipelagoCoastRange;
    hydroStyle = pickOne<HydroDrainageStyle>(
      ['rivers_and_lakes', 'delta_floodplain', 'rivers_only'],
      rng
    );
    maxRivers = hydroStyle === 'delta_floodplain' ? 3 : 2;
    targetLakeCount = hydroStyle === 'rivers_only' ? 0 : 3 + Math.floor(rng() * 3);
    forestStyle = pickOne<ForestBiomeStyle>(['emerald_oak', 'mixed_woods'], rng);
    surfIslandCount = 2;
    mountainFrequency = CLIMATE_TUNING.archipelagoMountainFreq;
  } else if (archetype === 'river_lakelands') {
    // Freshwater Basin Region: dramatic rivers-only, lakes-only, or rich rivers + lakes confluences!
    mountainCoverage =
      CLIMATE_TUNING.lakelandsMountainBase + rng() * CLIMATE_TUNING.lakelandsMountainRange;
    maxMountainTier = rng() > CLIMATE_TUNING.lakelandsTierProb ? 2 : 1;
    maxSectorMassifs = 2;
    coastalWaterLevel =
      CLIMATE_TUNING.lakelandsCoastBase + rng() * CLIMATE_TUNING.lakelandsCoastRange;
    hydroStyle = pickOne<HydroDrainageStyle>(
      ['rivers_only', 'lakes_only', 'rivers_and_lakes', 'delta_floodplain'],
      rng
    );
    maxRivers = hydroStyle === 'lakes_only' ? 0 : hydroStyle === 'delta_floodplain' ? 3 : 2;
    targetLakeCount =
      hydroStyle === 'rivers_only'
        ? 0
        : hydroStyle === 'lakes_only'
          ? CLIMATE_TUNING.lakelandsMaxLakes
          : 4;
    forestStyle = pickOne<ForestBiomeStyle>(['emerald_oak', 'mixed_woods', 'autumn_golden'], rng);
    surfIslandCount = rng() > CLIMATE_TUNING.lakelandsSurfProb ? 2 : 1;
    mountainFrequency = CLIMATE_TUNING.lakelandsMountainFreq;
  } else if (archetype === 'foothill_crags') {
    // Small Crags & Rocky Mesas Region: compact 1-tier rocky hills scattered everywhere, never giant peaks!
    mountainCoverage =
      CLIMATE_TUNING.foothillMountainBase + rng() * CLIMATE_TUNING.foothillMountainRange;
    maxMountainTier = 1;
    maxSectorMassifs = 3;
    coastalWaterLevel =
      CLIMATE_TUNING.foothillCoastBase + rng() * CLIMATE_TUNING.foothillCoastRange;
    hydroStyle = pickOne<HydroDrainageStyle>(
      ['rivers_only', 'lakes_only', 'rivers_and_lakes'],
      rng
    );
    maxRivers = hydroStyle === 'lakes_only' ? 0 : 1 + Math.floor(rng() * 2);
    targetLakeCount = hydroStyle === 'rivers_only' ? 0 : 2 + Math.floor(rng() * 3);
    forestStyle = pickOne<ForestBiomeStyle>(['autumn_golden', 'pine_taiga', 'mixed_woods'], rng);
    mountainPaletteMode = pickOne<MountainPaletteMode>(['mostly_brown', 'mixed'], rng);
    surfIslandCount = 1;
    mountainFrequency = CLIMATE_TUNING.foothillMountainFreq;
  } else {
    // 'grand_mosaic': Classic full-spectrum Pokémon continent with all biomes represented cleanly
    mountainCoverage =
      CLIMATE_TUNING.mosaicMountainBase + rng() * CLIMATE_TUNING.mosaicMountainRange;
    maxMountainTier = 3;
    maxSectorMassifs = 3;
    coastalWaterLevel = CLIMATE_TUNING.mosaicCoastBase + rng() * CLIMATE_TUNING.mosaicCoastRange;
    hydroStyle = 'rivers_and_lakes';
    maxRivers = 2;
    targetLakeCount = 3 + Math.floor(rng() * 2);
    forestStyle = 'mixed_woods';
    mountainPaletteMode = 'mixed';
    surfIslandCount = 2;
    mountainFrequency = CLIMATE_TUNING.mosaicMountainFreq;
  }

  // Apply explicit Studio slider overrides cleanly when the user adjusts them!
  if (isNonDefaultSlider(overrides.mountainPercentage, DEFAULT_STUDIO_MOUNTAIN_PCT)) {
    const mp = clamp(overrides.mountainPercentage, 0.0, 0.65);
    mountainCoverage = clamp(
      mp * CLIMATE_TUNING.sliderMountainScale,
      0,
      CLIMATE_TUNING.sliderMountainMaxCov
    );
    maxMountainTier =
      mp <= CLIMATE_TUNING.sliderMountainZeroCutoff
        ? 0
        : mp <= CLIMATE_TUNING.sliderMountainTier1Cutoff
          ? 1
          : mp <= CLIMATE_TUNING.sliderMountainTier2Cutoff
            ? 2
            : 3;
    maxSectorMassifs =
      mp <= CLIMATE_TUNING.sliderMountainZeroCutoff
        ? 0
        : mp <= CLIMATE_TUNING.sliderMassif1Cutoff
          ? 1
          : mp <= CLIMATE_TUNING.sliderMassif3Cutoff
            ? 3
            : 4;
  }

  if (isNonDefaultSlider(overrides.oceanWaterPercentage, DEFAULT_STUDIO_OCEAN_PCT)) {
    const wp = clamp(overrides.oceanWaterPercentage, 0.15, 0.65);
    coastalWaterLevel = wp;
    maxRivers =
      wp <= CLIMATE_TUNING.sliderOceanDryCutoff
        ? 0
        : wp <= CLIMATE_TUNING.sliderOceanLowCutoff
          ? 1
          : wp <= CLIMATE_TUNING.sliderOceanMidCutoff
            ? 2
            : 3;
    surfIslandCount = wp >= CLIMATE_TUNING.sliderOceanDualSurfCutoff ? 2 : 1;
  }

  if (overrides.lakeCount !== undefined && overrides.lakeCount !== DEFAULT_STUDIO_LAKE_COUNT) {
    targetLakeCount = clamp(Math.round(overrides.lakeCount), 0, CLIMATE_TUNING.sliderMaxLakes);
  }

  if (overrides.allowBridges === false) {
    maxRivers = 0;
  }

  const targetMainlandCities =
    overrides.poiTargetCount !== undefined
      ? clamp(Math.round(overrides.poiTargetCount), MIN_ELIGIBLE_REGIONAL_CITIES, 11)
      : 8 + (rng() > 0.5 ? 1 : 0);

  return {
    archetype,
    forestStyle,
    hydroStyle,
    mountainPaletteMode,
    continentAngle,
    mountainCoverage,
    maxMountainTier,
    maxSectorMassifs,
    coastalWaterLevel,
    maxRivers,
    targetLakeCount,
    surfIslandCount,
    targetMainlandCities,
    mountainFrequency
  };
}

export interface ScaledClimateTargets {
  readonly targetMainlandCities: number;
  readonly surfIslandCount: 1 | 2 | 3;
  readonly maxSectorMassifs: number;
  readonly maxRivers: number;
  readonly maxSectorLakes: number;
}

const SCALED_CLIMATE_TUNING = {
  poiSliderMin: 10,
  poiSliderMax: 26,
  defaultLargeMainlandBase: 14,
  smallMapCityBias: 8
} as const;

export function resolveScaledClimateTargets(
  profile: RegionalClimateProfile,
  scale: FreeLayoutScaleConfig,
  overrides: ParcelSliderOverrides,
  availableMainlandCount: number
): ScaledClimateTargets {
  const surfIslandCount: 1 | 2 | 3 =
    profile.surfIslandCount < scale.minSurfIslands
      ? scale.minSurfIslands
      : profile.surfIslandCount > scale.maxSurfIslands
        ? scale.maxSurfIslands
        : profile.surfIslandCount;

  const minRequiredMainland = Math.max(
    scale.minMainlandCities,
    MIN_TOTAL_REGIONAL_SETTLEMENTS - surfIslandCount
  );
  const maxAllowedCities = Math.min(
    scale.maxMainlandCities,
    Math.max(minRequiredMainland, availableMainlandCount - 2)
  );
  let desiredCities: number;
  if (scale.size === PARCEL_SIZE_MEDIUM) {
    desiredCities = profile.targetMainlandCities;
  } else if (overrides.poiTargetCount !== undefined) {
    const t = clamp(
      (overrides.poiTargetCount - SCALED_CLIMATE_TUNING.poiSliderMin) /
        (SCALED_CLIMATE_TUNING.poiSliderMax - SCALED_CLIMATE_TUNING.poiSliderMin),
      0,
      1
    );
    desiredCities = Math.round(
      minRequiredMainland + t * (scale.maxMainlandCities - minRequiredMainland)
    );
  } else {
    const seedDelta = profile.targetMainlandCities - SCALED_CLIMATE_TUNING.smallMapCityBias;
    desiredCities = SCALED_CLIMATE_TUNING.defaultLargeMainlandBase + seedDelta;
  }

  const targetMainlandCities = clamp(desiredCities, minRequiredMainland, maxAllowedCities);

  const maxSectorMassifs =
    profile.maxMountainTier === 0 ? 0 : profile.maxSectorMassifs + scale.maxSectorMassifsBonus;
  const maxRivers =
    overrides.allowBridges === false || profile.maxRivers === 0
      ? 0
      : profile.maxRivers + scale.extraRiversBonus;
  const maxSectorLakes = Math.min(scale.maxSectorLakesCap, profile.targetLakeCount);

  return {
    targetMainlandCities,
    surfIslandCount,
    maxSectorMassifs,
    maxRivers,
    maxSectorLakes
  };
}
