import type { PokemonType } from '@/data/battle/types';
import type { ItemId } from '@/data/inventory/items';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { GAME_RATIOS } from '@/data/system/constants';
import { requireMapRouteId, type MapRouteId } from '@/data/world/map-assets';
import { getMapLocationById } from '@/data/world/maps';
import type { Event as GameEvent } from '@/logic/events/eventEngine';
import { devolveForLevel } from '@/logic/evolution/evolutionLogic';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { getDayCycle, requireDayPhase } from '@/logic/utils/timeUtils';
import { applyEncounterBonuses } from '@/logic/war/bonusEngine';
import type { ActiveRoamingBirdOption } from '@/logic/war/roamingBirdEngine';
import { requireWeatherId, type WeatherId } from '@/logic/weather/weatherRegistry';
import { useEventStore } from '@/stores/events';
import { useRoamingBirdStore } from '@/stores/roamingBird';
import type {
  MapLocation,
  Encounter,
  EncounterOptions,
  EncounterState
} from '@/types/pokemon/encounters';
import type { Pokemon } from '@/types/pokemon/pokemon';

import {
  getEncounterPool,
  selectFromPool,
  checkSpecialEncounters,
  handleRepellentEncounter,
  generateArchaeologyEncounter,
  calculateEncounterTypeWeights,
  clampLegendaryRates,
  getFinalGroundRates,
  getSpeciesEntries,
  applyAtmosphericStatus,
  hasMapEncounterSpawns
} from './encounterHelpers.ts';
import { generateFishingEncounter } from './fishingEncounterHelper.ts';

export {
  getEncounterPool,
  selectFromPool,
  clampLegendaryRates,
  getFinalGroundRates,
  getSpeciesEntries
};

import {
  getCazabichosSpeciesShinyMultiplier,
  resolveFieldEncounterModifiers
} from '@/logic/rules/fieldRulesCoordinator';

const ROAMING_BIRD_SURF_PROB = 0.015;

function getActiveRoamingBirdOption(): ActiveRoamingBirdOption | undefined {
  const activeBird = useRoamingBirdStore().activeBird;
  return activeBird ? { speciesId: activeBird.speciesId, routeId: activeBird.routeId } : undefined;
}

function generateGroundEncounter(
  loc: MapLocation,
  cycle: ReturnType<typeof requireDayPhase>,
  weather: WeatherId,
  state: EncounterState,
  options: EncounterOptions,
  activeEvents: GameEvent[],
  locId: MapRouteId
): Encounter | null {
  let { pool, rates } = getFinalGroundRates(loc, cycle, weather, activeEvents, {
    articunoTicketSecs: state.articunoTicketSecs,
    mewtwoTicketSecs: state.mewtwoTicketSecs,
    activeRoamingBird: getActiveRoamingBirdOption()
  });

  const modifiers = resolveFieldEncounterModifiers({
    team: state.team,
    mapId: locId,
    loc,
    weather,
    dayPhase: cycle,
    repelSecs: state.repelSecs,
    shinyBoostSecs: state.shinyBoostSecs,
    incenseSecs: state.incenseSecs,
    incenseType: state.incenseType,
    playerClass: state.playerClass,
    classData: state.classData,
    faction: state.faction,
    dominanceData: options.dominanceData,
    activeEvents,
    options
  });

  const INCENSE_TO_TYPE: Partial<Record<ItemId, PokemonType>> = {
    incensefire: 'fire',
    incensewater: 'water',
    incensegrass: 'grass',
    incensenormal: 'normal',
    incenseghost: 'ghost',
    incensepsychic: 'psychic'
  };

  const targetType =
    modifiers.attractionType ||
    (state.incenseSecs && state.incenseSecs > 0 && state.incenseType
      ? INCENSE_TO_TYPE[state.incenseType]
      : null);
  if (targetType) {
    const typeIndices = pool
      .map((id, idx) => {
        const pData = pokemonDataProvider.getPokemonData(id);
        return pData && (pData.type === targetType || pData.type2 === targetType) ? idx : -1;
      })
      .filter((idx) => idx !== -1);

    if (typeIndices.length > 0) {
      pool = typeIndices
        .map((idx) => pool[idx])
        .filter((id): id is PokemonSpeciesId => id !== undefined);
      rates = typeIndices.map((idx) => rates[idx]).filter((r): r is number => r !== undefined);
    }
  }

  if (!pool.length) return null;
  clampLegendaryRates(pool, rates);
  const selectedId = selectFromPool(pool, rates);
  const minLv = loc.lv[0] || 2;
  const maxLv = loc.lv[1] || 5;
  let level = modifiers.forceMaxLevel
    ? maxLv
    : Math.floor(Math.random() * (maxLv - minLv + 1)) + minLv;
  if (modifiers.shouldAvoidLowLevel(level)) {
    level = Math.max(level, maxLv);
  }

  const legalSpeciesId = devolveForLevel(selectedId, level);
  const bugShinyMult = getCazabichosSpeciesShinyMultiplier(
    state.playerClass,
    state.classData?.captureStreak,
    legalSpeciesId
  );
  const pokemon = makePokemon(legalSpeciesId, level, {
    nature: modifiers.natureOverride ?? undefined,
    gender: modifiers.genderOverride ?? undefined,
    heldItemRates: modifiers.heldItemRates,
    shinyMultiplier: modifiers.shinyMultiplier * bugShinyMult,
    ivFloor: modifiers.ivFloor,
    mapId: locId
  }) as Pokemon;
  if (!pokemon) return null;

  applyAtmosphericStatus(pokemon, loc, weather, legalSpeciesId);

  return {
    type: 'wild',
    pokemon: applyEncounterBonuses(pokemon, locId, state.faction, options.dominanceData)
  };
}

async function checkTrainerEncounter(
  state: EncounterState,
  options: EncounterOptions
): Promise<boolean> {
  if (options.forceEncounter) return false;
  const trainerBonus = options.eventTrainerBonus || 1;
  const criminality = state.classData?.criminality || 0;
  const isRocketMaxCrim = state.playerClass === 'rocket' && criminality >= 100;

  const { calculatePoliceEncounterChance } = await import('@/logic/player/classMath');
  const tChance = isRocketMaxCrim
    ? calculatePoliceEncounterChance(criminality, trainerBonus)
    : Math.min(
        state.trainerChance || GAME_RATIOS.encounters.trainerBase,
        GAME_RATIOS.encounters.trainerMax
      ) * trainerBonus;

  return Math.random() * 100 < tChance;
}

function resolveActivityEncounter(
  loc: MapLocation,
  weather: WeatherId,
  state: EncounterState,
  options: EncounterOptions
): Encounter | null {
  const { fishingWeight, archWeight, totalWeight } = calculateEncounterTypeWeights(
    loc,
    weather,
    state,
    options
  );
  const roll = Math.random() * totalWeight;

  if (loc.fishing && roll < fishingWeight) {
    return generateFishingEncounter(loc, weather, state, options);
  }
  if (loc.archaeology && roll < fishingWeight + archWeight) {
    return generateArchaeologyEncounter(loc, options);
  }
  return null;
}

function generateSurfEncounter(
  loc: MapLocation,
  weather: WeatherId,
  state: EncounterState,
  options: EncounterOptions
): Encounter | null {
  if (!loc.surf || loc.surf.pool.length === 0) return null;
  const activeBird = getActiveRoamingBirdOption();
  const isBirdRoll =
    Boolean(activeBird && loc.id === activeBird.routeId && (state.articunoTicketSecs ?? 0) > 0) &&
    Math.random() < ROAMING_BIRD_SURF_PROB;
  const speciesId =
    isBirdRoll && activeBird ? activeBird.speciesId : selectFromPool(loc.surf.pool, loc.surf.rates);
  const minLv = loc.surf.lv[0] ?? loc.lv[0] ?? 5;
  const maxLv = loc.surf.lv[1] ?? loc.lv[1] ?? minLv;
  const lv = minLv + Math.floor(Math.random() * Math.max(1, maxLv - minLv + 1));
  const legalSpeciesId = devolveForLevel(speciesId, lv);
  const modifiers = resolveFieldEncounterModifiers({
    team: state.team,
    mapId: loc.id,
    loc,
    weather,
    playerClass: state.playerClass,
    classData: state.classData,
    faction: state.faction,
    dominanceData: options.dominanceData,
    activeEvents: options.activeEvents,
    options
  });
  const bugShinyMult = getCazabichosSpeciesShinyMultiplier(
    state.playerClass,
    state.classData?.captureStreak,
    legalSpeciesId
  );
  const pokemon = makePokemon(legalSpeciesId, lv, {
    nature: modifiers.natureOverride ?? undefined,
    gender: modifiers.genderOverride ?? undefined,
    heldItemRates: modifiers.heldItemRates,
    shinyMultiplier: modifiers.shinyMultiplier * bugShinyMult,
    ivFloor: modifiers.ivFloor,
    mapId: loc.id
  });
  if (!pokemon) return null;
  return {
    type: 'wild',
    pokemon: applyEncounterBonuses(pokemon, loc.id, state.faction, options.dominanceData)
  };
}

/**
 * Main logic to generate a wild encounter.
 * Decomposes complex logic flows into single-responsibility utilities.
 */
export async function generateEncounter(
  locId: MapRouteId,
  state: EncounterState,
  options: EncounterOptions = {}
): Promise<Encounter | null> {
  const routeId = requireMapRouteId(locId);
  const maps = pokemonDataProvider.getMaps();
  const loc = maps.find((l) => l.id === routeId) || getMapLocationById(routeId);
  if (!loc || !hasMapEncounterSpawns(loc)) return null;

  const cycle = requireDayPhase(options.cycle || getDayCycle());
  const eventStore = useEventStore() as { activeEvents: GameEvent[] };
  const activeEvents = options.activeEvents ?? eventStore.activeEvents ?? [];
  const resolvedOptions: EncounterOptions =
    options.activeEvents !== undefined ? options : { ...options, activeEvents };
  const allMapIds = maps.map((m) => requireMapRouteId(m.id));

  // 1. Check special overrides (debug, rival, defender, guardian)
  const specialEncounter = await checkSpecialEncounters(routeId, state, resolvedOptions, allMapIds);
  if (specialEncounter) return specialEncounter;

  // 2. Repellent logic
  if ((state.repelSecs || 0) > 0 && !resolvedOptions.forceEncounter) {
    return handleRepellentEncounter(loc, cycle, state, resolvedOptions, activeEvents);
  }

  // 3. Base Trainer Chance (never interrupt fishing encounters)
  if (
    resolvedOptions.surface !== 'fishing' &&
    (await checkTrainerEncounter(state, resolvedOptions))
  ) {
    return { type: 'trainer' };
  }

  // 4. Explicit surface override (2D map Grass / Surf / Fishing) or weighted roll
  const weather = requireWeatherId(resolvedOptions.weather || 'clear');
  if (resolvedOptions.surface === 'water') {
    const surfEnc = generateSurfEncounter(loc, weather, state, resolvedOptions);
    if (surfEnc) return surfEnc;
    if (loc.fishing) {
      return generateFishingEncounter(loc, weather, state, resolvedOptions);
    }
  } else if (resolvedOptions.surface === 'fishing') {
    if (loc.fishing) {
      return generateFishingEncounter(loc, weather, state, resolvedOptions);
    }
  } else if (resolvedOptions.surface !== 'grass') {
    const activityEncounter = resolveActivityEncounter(loc, weather, state, resolvedOptions);
    if (activityEncounter) return activityEncounter;
  }

  // 5. Water-only routes (e.g., Route 19, Route 20) fall back to surf table instead of returning null
  if (!loc.wild && loc.surf) {
    return generateSurfEncounter(loc, weather, state, resolvedOptions);
  }

  // 6. Wild Pokemon Pool Selection (Normal)
  return generateGroundEncounter(
    loc,
    cycle,
    weather,
    state,
    resolvedOptions,
    activeEvents,
    routeId
  );
}
