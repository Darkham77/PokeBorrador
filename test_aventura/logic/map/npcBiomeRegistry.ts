/**
 * test_aventura/logic/map/npcBiomeRegistry.ts
 *
 * DATA-DRIVEN OVERWORLD NPC BIOME & HABITAT REGISTRY (SSoT)
 *
 * Single Source of Truth for all overworld NPC archetypes, their ecological
 * MacroBiome weights, RoutePersonality affinities, and habitat roles.
 *
 * Adding a new overworld NPC in the future requires only:
 *   1. Adding `npc_<id>_{south,east,north}.png` to `test_aventura/assets/canon/npcs/`
 *      and running `npm run studio:index-assets`.
 *   2. Appending `<id>` to `WORLD_NPC_ARCHETYPES` and declaring its single profile
 *      entry in `NPC_ARCHETYPE_REGISTRY` (enforced exhaustively at compile time).
 */

import type { RoutePersonality } from '../../types/map/routeDesignTypes.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import type { MacroBiome } from './macroBiomeSynthesizer.ts';

export const WORLD_NPC_ARCHETYPES = [
  'fisherman',
  'hiker',
  'bug_catcher',
  'biker',
  'sailor',
  'swimmer',
  'camper',
  'picnicker',
  'blackbelt',
  'ace_trainer',
  'youngster',
  'lass',
  'scientist',
  'pokemon_companion'
] as const;

export type WorldNpcArchetype = (typeof WORLD_NPC_ARCHETYPES)[number];

export type NpcHabitatRole =
  | 'waterfront'
  | 'beach'
  | 'mountain'
  | 'harbor'
  | 'coastal_road'
  | 'science'
  | 'elite'
  | 'forest'
  | 'meadow'
  | 'urban_citizen'
  | 'islet_shore'
  | 'route_tactical'
  | 'companion';

export interface NpcArchetypeProfile {
  readonly archetype: WorldNpcArchetype;
  readonly roles: readonly NpcHabitatRole[];
  readonly biomeWeights: Readonly<Record<MacroBiome, number>>;
  readonly routePersonalityWeights: Readonly<Partial<Record<RoutePersonality, number>>>;
  readonly requiresWaterFacing: boolean;
  readonly requiresMountainProximity?: boolean;
  readonly mountainAffinityBonus: number;
}

export interface NpcBiomeSelectionContext {
  readonly biome: MacroBiome;
  readonly personality?: RoutePersonality;
  readonly nearMountain?: boolean;
  readonly hasWaterFacing?: boolean;
}

const REGISTRY_WEIGHTS = {
  zero: 0,
  veryLow: 0.25,
  low: 0.5,
  medium: 0.75,
  neutral: 1,
  favored: 1.5,
  high: 2.2,
  dominant: 3,
  waterFacingBoost: 2.4
} as const;

export const NPC_ARCHETYPE_REGISTRY: Readonly<Record<WorldNpcArchetype, NpcArchetypeProfile>> = {
  fisherman: {
    archetype: 'fisherman',
    roles: ['waterfront', 'islet_shore', 'route_tactical'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.favored,
      mint_highland: REGISTRY_WEIGHTS.neutral,
      viridian_forest: REGISTRY_WEIGHTS.medium,
      arid_desert: REGISTRY_WEIGHTS.veryLow,
      volcanic_plateau: REGISTRY_WEIGHTS.veryLow
    },
    routePersonalityWeights: {
      river_crossing: REGISTRY_WEIGHTS.dominant,
      coastal_breeze: REGISTRY_WEIGHTS.dominant,
      classic_meadow: REGISTRY_WEIGHTS.favored
    },
    requiresWaterFacing: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.zero
  },
  hiker: {
    archetype: 'hiker',
    roles: ['mountain', 'urban_citizen', 'route_tactical'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.low,
      mint_highland: REGISTRY_WEIGHTS.dominant,
      viridian_forest: REGISTRY_WEIGHTS.low,
      arid_desert: REGISTRY_WEIGHTS.high,
      volcanic_plateau: REGISTRY_WEIGHTS.dominant
    },
    routePersonalityWeights: {
      mountain_pass: REGISTRY_WEIGHTS.dominant,
      cascading_ledges: REGISTRY_WEIGHTS.high
    },
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.high
  },
  bug_catcher: {
    archetype: 'bug_catcher',
    roles: ['forest', 'urban_citizen', 'route_tactical'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.neutral,
      mint_highland: REGISTRY_WEIGHTS.low,
      viridian_forest: REGISTRY_WEIGHTS.dominant,
      arid_desert: REGISTRY_WEIGHTS.zero,
      volcanic_plateau: REGISTRY_WEIGHTS.zero
    },
    routePersonalityWeights: {
      forest_fork: REGISTRY_WEIGHTS.dominant,
      flower_gardens: REGISTRY_WEIGHTS.favored,
      classic_meadow: REGISTRY_WEIGHTS.neutral
    },
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.zero
  },
  biker: {
    archetype: 'biker',
    roles: ['coastal_road'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.neutral,
      mint_highland: REGISTRY_WEIGHTS.low,
      viridian_forest: REGISTRY_WEIGHTS.low,
      arid_desert: REGISTRY_WEIGHTS.favored,
      volcanic_plateau: REGISTRY_WEIGHTS.favored
    },
    routePersonalityWeights: {
      coastal_breeze: REGISTRY_WEIGHTS.dominant
    },
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.zero
  },
  sailor: {
    archetype: 'sailor',
    roles: ['harbor', 'islet_shore', 'route_tactical'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.neutral,
      mint_highland: REGISTRY_WEIGHTS.low,
      viridian_forest: REGISTRY_WEIGHTS.low,
      arid_desert: REGISTRY_WEIGHTS.medium,
      volcanic_plateau: REGISTRY_WEIGHTS.medium
    },
    routePersonalityWeights: {
      coastal_breeze: REGISTRY_WEIGHTS.high,
      river_crossing: REGISTRY_WEIGHTS.favored
    },
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.zero
  },
  swimmer: {
    archetype: 'swimmer',
    roles: ['beach'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.favored,
      mint_highland: REGISTRY_WEIGHTS.veryLow,
      viridian_forest: REGISTRY_WEIGHTS.low,
      arid_desert: REGISTRY_WEIGHTS.neutral,
      volcanic_plateau: REGISTRY_WEIGHTS.veryLow
    },
    routePersonalityWeights: {
      coastal_breeze: REGISTRY_WEIGHTS.dominant
    },
    requiresWaterFacing: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.zero
  },
  camper: {
    archetype: 'camper',
    roles: ['meadow', 'urban_citizen', 'islet_shore', 'route_tactical'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.favored,
      mint_highland: REGISTRY_WEIGHTS.favored,
      viridian_forest: REGISTRY_WEIGHTS.high,
      arid_desert: REGISTRY_WEIGHTS.favored,
      volcanic_plateau: REGISTRY_WEIGHTS.medium
    },
    routePersonalityWeights: {
      forest_fork: REGISTRY_WEIGHTS.high,
      cascading_ledges: REGISTRY_WEIGHTS.favored,
      mountain_pass: REGISTRY_WEIGHTS.favored,
      classic_meadow: REGISTRY_WEIGHTS.favored
    },
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.medium
  },
  picnicker: {
    archetype: 'picnicker',
    roles: ['meadow', 'urban_citizen', 'islet_shore', 'route_tactical'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.high,
      mint_highland: REGISTRY_WEIGHTS.medium,
      viridian_forest: REGISTRY_WEIGHTS.favored,
      arid_desert: REGISTRY_WEIGHTS.veryLow,
      volcanic_plateau: REGISTRY_WEIGHTS.zero
    },
    routePersonalityWeights: {
      flower_gardens: REGISTRY_WEIGHTS.dominant,
      classic_meadow: REGISTRY_WEIGHTS.favored,
      river_crossing: REGISTRY_WEIGHTS.favored
    },
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.zero
  },
  blackbelt: {
    archetype: 'blackbelt',
    roles: ['elite', 'urban_citizen', 'route_tactical'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.veryLow,
      mint_highland: REGISTRY_WEIGHTS.high,
      viridian_forest: REGISTRY_WEIGHTS.veryLow,
      arid_desert: REGISTRY_WEIGHTS.favored,
      volcanic_plateau: REGISTRY_WEIGHTS.high
    },
    routePersonalityWeights: {
      mountain_pass: REGISTRY_WEIGHTS.high,
      cascading_ledges: REGISTRY_WEIGHTS.favored
    },
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.favored
  },
  ace_trainer: {
    archetype: 'ace_trainer',
    roles: ['elite', 'route_tactical'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.veryLow,
      mint_highland: REGISTRY_WEIGHTS.favored,
      viridian_forest: REGISTRY_WEIGHTS.veryLow,
      arid_desert: REGISTRY_WEIGHTS.high,
      volcanic_plateau: REGISTRY_WEIGHTS.high
    },
    routePersonalityWeights: {
      mountain_pass: REGISTRY_WEIGHTS.favored,
      cascading_ledges: REGISTRY_WEIGHTS.favored
    },
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.neutral
  },
  youngster: {
    archetype: 'youngster',
    roles: ['meadow', 'urban_citizen', 'islet_shore', 'route_tactical'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.high,
      mint_highland: REGISTRY_WEIGHTS.low,
      viridian_forest: REGISTRY_WEIGHTS.medium,
      arid_desert: REGISTRY_WEIGHTS.low,
      volcanic_plateau: REGISTRY_WEIGHTS.veryLow
    },
    routePersonalityWeights: {
      classic_meadow: REGISTRY_WEIGHTS.high,
      flower_gardens: REGISTRY_WEIGHTS.favored,
      coastal_breeze: REGISTRY_WEIGHTS.neutral
    },
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.zero
  },
  lass: {
    archetype: 'lass',
    roles: ['meadow', 'urban_citizen', 'islet_shore', 'route_tactical'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.high,
      mint_highland: REGISTRY_WEIGHTS.low,
      viridian_forest: REGISTRY_WEIGHTS.medium,
      arid_desert: REGISTRY_WEIGHTS.low,
      volcanic_plateau: REGISTRY_WEIGHTS.veryLow
    },
    routePersonalityWeights: {
      flower_gardens: REGISTRY_WEIGHTS.high,
      classic_meadow: REGISTRY_WEIGHTS.high,
      coastal_breeze: REGISTRY_WEIGHTS.favored
    },
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.zero
  },
  scientist: {
    archetype: 'scientist',
    roles: ['science'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.neutral,
      mint_highland: REGISTRY_WEIGHTS.neutral,
      viridian_forest: REGISTRY_WEIGHTS.low,
      arid_desert: REGISTRY_WEIGHTS.favored,
      volcanic_plateau: REGISTRY_WEIGHTS.high
    },
    routePersonalityWeights: {},
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.zero
  },
  pokemon_companion: {
    archetype: 'pokemon_companion',
    roles: ['companion'],
    biomeWeights: {
      temperate_meadow: REGISTRY_WEIGHTS.neutral,
      mint_highland: REGISTRY_WEIGHTS.neutral,
      viridian_forest: REGISTRY_WEIGHTS.neutral,
      arid_desert: REGISTRY_WEIGHTS.neutral,
      volcanic_plateau: REGISTRY_WEIGHTS.neutral
    },
    routePersonalityWeights: {},
    requiresWaterFacing: false,
    requiresMountainProximity: true,
    mountainAffinityBonus: REGISTRY_WEIGHTS.zero
  }
} as const;

const ROLE_ARCHETYPE_POOL_CACHE: Readonly<Record<NpcHabitatRole, readonly WorldNpcArchetype[]>> = {
  waterfront: buildRolePool('waterfront'),
  beach: buildRolePool('beach'),
  mountain: buildRolePool('mountain'),
  harbor: buildRolePool('harbor'),
  coastal_road: buildRolePool('coastal_road'),
  science: buildRolePool('science'),
  elite: buildRolePool('elite'),
  forest: buildRolePool('forest'),
  meadow: buildRolePool('meadow'),
  urban_citizen: buildRolePool('urban_citizen'),
  islet_shore: buildRolePool('islet_shore'),
  route_tactical: buildRolePool('route_tactical'),
  companion: buildRolePool('companion')
};

const QUOTA_BIOME_SCALING = {
  minScale: 0.75,
  maxScale: 1.5,
  baselineShare: 0.25,
  scaleSlope: 1
} as const;

function buildRolePool(role: NpcHabitatRole): readonly WorldNpcArchetype[] {
  return WORLD_NPC_ARCHETYPES.filter((arch) => NPC_ARCHETYPE_REGISTRY[arch].roles.includes(role));
}

export function resolveMacroBiomeAt(
  continent: ContinentMapResult,
  x: number,
  y: number
): MacroBiome {
  return continent.macroBiomes?.biomeGrid[y]?.[x] ?? 'temperate_meadow';
}

/**
 * Computes a clamped quota multiplier (`0.75`..`1.5`) reflecting how strongly
 * the target MacroBiomes are represented across the continent's land area.
 */
export function resolveBiomeQuotaMultiplier(
  continent: ContinentMapResult,
  targetBiomes: readonly MacroBiome[]
): number {
  const stats = continent.macroBiomes?.stats;
  if (!stats || targetBiomes.length === 0) return REGISTRY_WEIGHTS.neutral;

  let totalLand = 0;
  for (const count of Object.values(stats)) {
    totalLand += count;
  }
  if (totalLand <= 0) return REGISTRY_WEIGHTS.neutral;

  let targetCount = 0;
  for (const b of targetBiomes) {
    targetCount += stats[b] ?? 0;
  }
  const share = targetCount / totalLand;
  const raw =
    REGISTRY_WEIGHTS.neutral +
    (share - QUOTA_BIOME_SCALING.baselineShare) * QUOTA_BIOME_SCALING.scaleSlope;
  return Math.max(QUOTA_BIOME_SCALING.minScale, Math.min(QUOTA_BIOME_SCALING.maxScale, raw));
}

function computeCandidateWeight(
  profile: NpcArchetypeProfile,
  context: NpcBiomeSelectionContext
): number {
  if (profile.requiresWaterFacing && !context.hasWaterFacing) {
    return REGISTRY_WEIGHTS.zero;
  }
  if (profile.requiresMountainProximity && !context.nearMountain) {
    return REGISTRY_WEIGHTS.zero;
  }

  let weight = profile.biomeWeights[context.biome];
  if (weight <= REGISTRY_WEIGHTS.zero) return REGISTRY_WEIGHTS.zero;

  if (context.personality) {
    const personalityMult = profile.routePersonalityWeights[context.personality];
    if (personalityMult !== undefined) {
      weight *= personalityMult;
    }
  }

  if (context.nearMountain && profile.mountainAffinityBonus > REGISTRY_WEIGHTS.zero) {
    weight *= REGISTRY_WEIGHTS.neutral + profile.mountainAffinityBonus;
  }

  if (context.hasWaterFacing && profile.requiresWaterFacing) {
    weight *= REGISTRY_WEIGHTS.waterFacingBoost;
  }

  return weight;
}

/**
 * Picks a deterministic NPC archetype from a habitat role pool weighted by
 * MacroBiome, RoutePersonality, mountain proximity, and adjacent water.
 */
export function pickBiomeWeightedNpcArchetype(
  role: NpcHabitatRole,
  context: NpcBiomeSelectionContext,
  rng: () => number,
  fallback: WorldNpcArchetype = 'youngster'
): WorldNpcArchetype {
  const pool = ROLE_ARCHETYPE_POOL_CACHE[role];
  let totalWeight = 0;
  const weighted: { readonly archetype: WorldNpcArchetype; readonly weight: number }[] = [];

  for (const archetype of pool) {
    const w = computeCandidateWeight(NPC_ARCHETYPE_REGISTRY[archetype], context);
    if (w > REGISTRY_WEIGHTS.zero) {
      weighted.push({ archetype, weight: w });
      totalWeight += w;
    }
  }

  if (weighted.length === 0 || totalWeight <= REGISTRY_WEIGHTS.zero) {
    return fallback;
  }

  let cursor = rng() * totalWeight;
  for (const entry of weighted) {
    cursor -= entry.weight;
    if (cursor <= 0) return entry.archetype;
  }

  return weighted[weighted.length - 1]!.archetype;
}
