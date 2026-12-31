const ENCOUNTER_INITIAL_CUMULATIVE_RATE = 0;
const FIRST_POOL_INDEX = 0;

import { GAME_RATIOS } from '@/data/system/constants';
import type { MapRouteId } from '@/data/world/map-assets';
import {
  DEBUG_TRAINER_CHANCE_PERCENT,
  PERCENTAGE_MULTIPLIER_FACTOR,
  REPELLENT_MAX_ATTEMPTS,
  DEFAULT_WILD_MIN_LEVEL,
  DEFAULT_WILD_MAX_LEVEL,
  DEFAULT_ARCHAEOLOGY_MIN_LEVEL,
  DEFAULT_ARCHAEOLOGY_MAX_LEVEL,
  RAINY_WEATHER_FISHING_MULTIPLIER,
  GROUND_ENCOUNTER_BASE_WEIGHT,
  FISHING_WEIGHT_SCALE,
  EQUIPPED_TOOL_ENCOUNTER_BONUS_WEIGHT,
  CAVE_ARCHAEOLOGY_WEIGHT,
  MOUNTAIN_ARCHAEOLOGY_WEIGHT,
  VISITOR_WEIGHT_REPLACEMENT_VALUE,
  DEFAULT_WEATHER_MULTIPLIER_NORMAL
} from '@/logic/constants/encounters';
import { getGlobalMultipliers, type Event as GameEvent } from '@/logic/events/eventEngine';
import { devolveForLevel } from '@/logic/evolution/evolutionLogic';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import {
  getEffectiveLeaderAbility,
  getEncounterRateMultiplier,
  getFishingWeightMultiplier
} from '@/logic/pokemon/pokemonFieldAbilities';
import type { DayPhase } from '@/logic/utils/timeUtils';
import type { WeatherId } from '@/logic/weather/weatherRegistry';
import { useRoamingBirdStore } from '@/stores/roamingBird';
import type {
  MapLocation,
  Encounter,
  EncounterOptions,
  EncounterState
} from '@/types/pokemon/encounters';
import type { Pokemon } from '@/types/pokemon/pokemon';

import {
  getSpeciesEntries,
  getEncounterPool,
  clampLegendaryRates,
  getFinalGroundRates,
  applyAtmosphericStatus,
  getMapSpawnPoolData
} from './routeSpawnMath.ts';
import {
  checkDebugForcedEncounter,
  checkRivalSpecialEncounter,
  checkDefenderSpecialEncounter,
  checkGuardianSpecialEncounter,
  type ViteDebugEncounterConfig
} from './specialEncounterCheckers.ts';

const RAINY_WEATHER_IDS = [
  'rain',
  'heavy_rain',
  'storm',
  'thunderstorm'
] as const satisfies readonly WeatherId[];
type RainyWeatherId = (typeof RAINY_WEATHER_IDS)[number];
const RAINY_WEATHERS_SET: ReadonlySet<RainyWeatherId> = new Set<RainyWeatherId>(RAINY_WEATHER_IDS);

export {
  getSpeciesEntries,
  getEncounterPool,
  clampLegendaryRates,
  getFinalGroundRates,
  applyAtmosphericStatus,
  getMapSpawnPoolData
};

/**
 * Selects a random Pokémon ID from a pool using weights.
 */
export function selectFromPool<T extends string>(pool: readonly T[], rates: number[]): T {
  if (!pool.length)
    throw new Error('[encounterHelpers] Cannot select from an empty encounter pool');
  const totalRate = rates.reduce((a, b) => a + b, ENCOUNTER_INITIAL_CUMULATIVE_RATE);
  const rand = Math.random() * totalRate;
  let cumulative = ENCOUNTER_INITIAL_CUMULATIVE_RATE;

  for (let i = FIRST_POOL_INDEX; i < pool.length; i++) {
    cumulative += rates[i] || ENCOUNTER_INITIAL_CUMULATIVE_RATE;
    const selected = pool[i];
    if (selected && rand <= cumulative) return selected;
  }
  const first = pool[FIRST_POOL_INDEX];
  if (!first) throw new Error('[encounterHelpers] Encounter pool became empty during selection');
  return first;
}

/**
 * Checks for special, non-wild override encounters (debug overrides, rival, defender battles, guardians).
 */
export async function checkSpecialEncounters(
  locId: MapRouteId,
  state: EncounterState,
  options: EncounterOptions,
  allMapIds: MapRouteId[]
): Promise<Encounter | null> {
  const win = (typeof globalThis.window !== 'undefined' ? globalThis : null) as
    | (Window & {
        __VITE_DEBUG__?: ViteDebugEncounterConfig;
      })
    | null;
  const debug = win?.__VITE_DEBUG__;

  const forced = checkDebugForcedEncounter(debug);
  if (forced) return forced;

  const hasTrainerOverride =
    debug?.trainerChancePct !== undefined && debug?.trainerChancePct !== null;
  const trainerOverrideChance = hasTrainerOverride
    ? debug.trainerChancePct! / 100
    : debug?.trainerChance50
      ? DEBUG_TRAINER_CHANCE_PERCENT / 100
      : null;
  if (!options.forceEncounter && trainerOverrideChance !== null) {
    if (Math.random() < trainerOverrideChance) {
      return { type: 'trainer' };
    }
  }

  const rival = checkRivalSpecialEncounter(debug, state, options);
  if (rival) return rival;

  const defender = await checkDefenderSpecialEncounter(debug, locId, state, options);
  if (defender) return defender;

  const guardian = checkGuardianSpecialEncounter(debug, locId, state, options, allMapIds);
  if (guardian) return guardian;

  return null;
}

/**
 * Handles repel filters and normalizes repellent encounter rules.
 */
export function handleRepellentEncounter(
  loc: MapLocation,
  cycle: DayPhase,
  state: EncounterState,
  options: EncounterOptions,
  activeEvents: GameEvent[]
): Encounter | null {
  if (Math.random() < GAME_RATIOS.encounters.trainerRepel) {
    return { type: 'trainer' };
  }

  const weather = options.weather || 'clear';
  const activeBird = useRoamingBirdStore().activeBird;
  const { pool, rates: rawRates } = getEncounterPool(loc, cycle, weather, activeEvents, {
    articunoTicketSecs: state.articunoTicketSecs,
    mewtwoTicketSecs: state.mewtwoTicketSecs,
    activeRoamingBird: activeBird
      ? { speciesId: activeBird.speciesId, routeId: activeBird.routeId }
      : undefined
  });
  const rates = rawRates.map((r) => (r === -1 ? VISITOR_WEIGHT_REPLACEMENT_VALUE : r));
  clampLegendaryRates(pool, rates);

  const firstPokemon = state.team?.[0];

  for (let attempt = 0; attempt < REPELLENT_MAX_ATTEMPTS; attempt++) {
    const selectedId = selectFromPool(pool, rates);
    const minLv = loc.lv[0] || DEFAULT_WILD_MIN_LEVEL;
    const maxLv = loc.lv[1] || DEFAULT_WILD_MAX_LEVEL;
    const level = Math.floor(Math.random() * (maxLv - minLv + 1)) + minLv;

    if (!firstPokemon || level >= firstPokemon.level) {
      return {
        type: 'wild',
        pokemon: makePokemon(devolveForLevel(selectedId, level), level, {
          shinyMultiplier:
            (options.shinyMultiplier ?? 1) * (getGlobalMultipliers(activeEvents).shiny || 1)
        }) as Pokemon
      };
    }
  }
  return { type: 'trainer' };
}

/**
 * Handles archaeology node drops and details.
 */
export function generateArchaeologyEncounter(
  loc: MapLocation,
  options: EncounterOptions
): Encounter | null {
  if (!loc.archaeology) return null;
  const archPool = loc.archaeology.pool;
  const archRates = loc.archaeology.rates;
  const selectedId = selectFromPool(archPool, archRates);
  const minLv = loc.archaeology.lv[0] || DEFAULT_ARCHAEOLOGY_MIN_LEVEL;
  const maxLv = loc.archaeology.lv[1] || DEFAULT_ARCHAEOLOGY_MAX_LEVEL;
  const level = Math.floor(Math.random() * (maxLv - minLv + 1)) + minLv;
  const totalRate = archRates.reduce((a: number, b: number) => a + b, 0);
  const rateIdx = archPool.indexOf(selectedId);
  const rateVal = archRates[rateIdx];
  const rarity =
    ((rateVal !== undefined ? rateVal : 0) / (totalRate || 1)) * PERCENTAGE_MULTIPLIER_FACTOR;

  return {
    type: 'archaeology',
    pokemon: makePokemon(devolveForLevel(selectedId, level), level, {
      shinyMultiplier:
        (options.shinyMultiplier ?? 1) *
        (getGlobalMultipliers(options.activeEvents ?? []).shiny || 1)
    }) as Pokemon,
    rarity
  };
}

function calculateFishingWeight(
  loc: MapLocation,
  debugChancePct: number | null | undefined,
  fishingBonus: number,
  state: EncounterState
): number {
  if (!loc.fishing) return 0;
  const hasFishingOverride = debugChancePct !== undefined && debugChancePct !== null;
  const baseFishing = hasFishingOverride
    ? debugChancePct / PERCENTAGE_MULTIPLIER_FACTOR
    : GAME_RATIOS.encounters.fishing;
  let fishingWeight = baseFishing * FISHING_WEIGHT_SCALE * fishingBonus;
  if (state.equippedFishingRod) {
    fishingWeight += EQUIPPED_TOOL_ENCOUNTER_BONUS_WEIGHT;
  }
  return fishingWeight;
}

function calculateArchaeologyWeight(
  loc: MapLocation,
  debugChancePct: number | null | undefined,
  state: EncounterState
): number {
  if (!loc.archaeology) return 0;
  const hasArchOverride = debugChancePct !== undefined && debugChancePct !== null;
  let archWeight = 0;
  if (hasArchOverride) {
    archWeight = (debugChancePct / PERCENTAGE_MULTIPLIER_FACTOR) * FISHING_WEIGHT_SCALE;
  } else if (loc.isCave) {
    archWeight = CAVE_ARCHAEOLOGY_WEIGHT;
  } else if (loc.isMountain) {
    archWeight = MOUNTAIN_ARCHAEOLOGY_WEIGHT;
  }
  if ((state.pickaxeSecs || 0) > 0 || (state.brushSecs || 0) > 0) {
    archWeight += EQUIPPED_TOOL_ENCOUNTER_BONUS_WEIGHT;
  }
  return archWeight;
}

export function calculateEncounterTypeWeights(
  loc: MapLocation,
  weather: WeatherId,
  state: EncounterState,
  options: EncounterOptions
): { groundWeight: number; fishingWeight: number; archWeight: number; totalWeight: number } {
  const win = (typeof globalThis.window !== 'undefined' ? globalThis : null) as
    | (Window & {
        __VITE_DEBUG__?: {
          fishingChancePct?: number | null;
          archaeologyChancePct?: number | null;
        };
      })
    | null;
  const debug = win?.__VITE_DEBUG__;

  const leaderAbility = getEffectiveLeaderAbility(state.team);
  const encounterRateMult = getEncounterRateMultiplier(leaderAbility, weather);
  const abilityFishingMult = getFishingWeightMultiplier(leaderAbility);

  const isRainy = RAINY_WEATHERS_SET.has(weather as RainyWeatherId);
  const climateFishingMultiplier = isRainy
    ? RAINY_WEATHER_FISHING_MULTIPLIER
    : DEFAULT_WEATHER_MULTIPLIER_NORMAL;
  const fishingBonus =
    (options.eventFishingBonus || 1) * climateFishingMultiplier * abilityFishingMult;

  const groundWeight = GROUND_ENCOUNTER_BASE_WEIGHT * encounterRateMult;
  const fishingWeight = calculateFishingWeight(loc, debug?.fishingChancePct, fishingBonus, state);
  const archWeight = calculateArchaeologyWeight(loc, debug?.archaeologyChancePct, state);

  return {
    groundWeight,
    fishingWeight,
    archWeight,
    totalWeight: groundWeight + fishingWeight + archWeight
  };
}

function hasWildSpawns(wild?: MapLocation['wild']): boolean {
  if (!wild) return false;
  if (Array.isArray(wild)) return wild.length > 0;
  return Object.values(wild).some((pool) => Array.isArray(pool) && pool.length > 0);
}

function hasWeatherConfigSpawns(weather?: MapLocation['weather']): boolean {
  if (!weather) return false;
  return Object.values(weather).some((w) => {
    if (!w) return false;
    const vCount = Array.isArray(w.visitors)
      ? w.visitors.length
      : Object.keys(w.visitors || {}).length;
    const eCount = Array.isArray(w.exclusive)
      ? w.exclusive.length
      : Object.keys(w.exclusive || {}).length;
    return vCount > 0 || eCount > 0;
  });
}

/**
 * Checks whether a map location possesses any wild Pokémon spawn pools across any cycle, weather, or minigame.
 * Locations without encounter tables (such as generic stadium arenas) return false.
 */
export function hasMapEncounterSpawns(loc: MapLocation): boolean {
  if (hasWildSpawns(loc.wild)) return true;
  if (loc.surf?.pool?.length) return true;
  if (loc.fishing) return true;
  if (loc.archaeology?.pool?.length) return true;
  return hasWeatherConfigSpawns(loc.weather);
}

/**
 * Determines whether a map should be rendered in the world map wild exploration tab.
 * A map is hidden if visibleInWorldMap is explicitly false or if its Pokémon encounter pool is completely empty across all cycles and weathers.
 */
export function isMapVisibleInWorld(loc: MapLocation): boolean {
  if (loc.visibleInWorldMap === false) return false;
  if (loc.isLeagueHub) return true;
  return hasMapEncounterSpawns(loc);
}
