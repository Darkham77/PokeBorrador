import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { requireMapRouteId, type MapRouteId } from '@/data/world/map-assets';
import { CLASS_BONUS_MIN_LEVEL } from '@/logic/constants/gameplay';
import { generateEncounter } from '@/logic/encounters/encounters';
import { requireDayPhase, getDayCycle } from '@/logic/utils/timeUtils';
import { resolveCurrentWeather } from '@/logic/weather/weatherRegistry';
import { useEventStore } from '@/stores/events';
import { useWarStore } from '@/stores/war';
import type { BattleContext } from '@/types/battle/battleContext';
import type { Encounter, EncounterOptions } from '@/types/pokemon/encounters';

const BUG_ATTRACT_SPECIES: readonly PokemonSpeciesId[] = ['scyther', 'pinsir'];
const CAZABICHOS_SPECIAL_ENCOUNTER_CHANCE = 0.005;
const CAZABICHOS_SAFARI_AROMA_CHANCE = 0.1;

function getDebugMultiplier(key: string): number {
  if (typeof globalThis.window === 'undefined') return 1;
  const mults = globalThis.__VITE_DEBUG__?.multipliers; // open-record: Generic key-value data dictionary container
  return mults?.[key] ?? 1;
}

function resolveMultiplier(globalVal: number | undefined, debugKey: string): number {
  const base = globalVal ?? 1;
  return base * getDebugMultiplier(debugKey);
}

function buildSearchEncounterOptions(
  eventStore: ReturnType<typeof useEventStore>,
  warStore: ReturnType<typeof useWarStore>
): EncounterOptions {
  const globalMultipliers = eventStore.globalMultipliers;
  return {
    activeEvents: eventStore.activeEvents,
    dominanceData: warStore.mapDominance,
    shinyMultiplier: getDebugMultiplier('shiny'),
    eventTrainerBonus: resolveMultiplier(globalMultipliers?.trainer, 'trainer'),
    eventFishingBonus: resolveMultiplier(globalMultipliers?.fishing, 'fishing'),
    eventRivalBonus: resolveMultiplier(globalMultipliers?.rival, 'rival'),
    weather: resolveCurrentWeather(),
    cycle: requireDayPhase(getDayCycle()),
    getSpeciesBonus: (id) => eventStore.getSpeciesBonuses(id)?.rate ?? 1
  };
}

async function tryGenerateCazabichosEncounter(
  ctx: BattleContext,
  routeId: MapRouteId
): Promise<Encounter | null> {
  const aromaChance =
    routeId === 'safari_zone'
      ? CAZABICHOS_SAFARI_AROMA_CHANCE
      : CAZABICHOS_SPECIAL_ENCOUNTER_CHANCE;
  if (
    ctx.gs.state.playerClass !== 'cazabichos' ||
    (ctx.gs.state.classLevel ?? 1) < CLASS_BONUS_MIN_LEVEL.cazabichos.aroma ||
    Math.random() >= aromaChance
  ) {
    return null;
  }
  const { makePokemon } = await import('@/logic/pokemon/pokemonFactory');
  const { pokemonDataProvider } = await import('@/logic/providers/pokemonDataProvider');
  const mapsList = pokemonDataProvider.getMaps();
  const currentMapData = mapsList.find((m) => m.id === routeId);
  const minLv = currentMapData?.lv?.[0] ?? 5;
  const maxLv = currentMapData?.lv?.[1] ?? minLv;
  const level = Math.floor(Math.random() * (maxLv - minLv + 1)) + minLv;
  const chosenBug = BUG_ATTRACT_SPECIES[Math.floor(Math.random() * BUG_ATTRACT_SPECIES.length)]!;
  const generatedBug = makePokemon(chosenBug, level, {
    shinyMultiplier: resolveMultiplier(useEventStore().globalMultipliers?.shiny, 'shiny')
  });
  if (generatedBug) {
    ctx.uiStore.notify(`¡Aroma Atractivo atrajo a un ${generatedBug.name} salvaje!`, '🐝');
    return { type: 'wild', pokemon: generatedBug };
  }
  return null;
}

export async function generateSearchLoopEncounter(
  ctx: BattleContext,
  locId: MapRouteId
): Promise<Encounter | null> {
  const routeId = requireMapRouteId(locId);
  const cazabichosEncounter = await tryGenerateCazabichosEncounter(ctx, routeId);
  if (cazabichosEncounter) {
    return cazabichosEncounter;
  }

  const eventStore = useEventStore();
  const warStore = useWarStore();
  const encounterOptions = buildSearchEncounterOptions(eventStore, warStore);
  return await generateEncounter(routeId, ctx.gs.state, encounterOptions);
}
