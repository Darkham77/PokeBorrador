import type { DisplayText } from '@francogp/auditor';
import { computed, ref, watch, type ComputedRef, type Ref } from 'vue';

import { ACTIVE_GENERATION } from '@/data/system/constants';
import { getOwnedFishingRods, resolveActiveFishingRod } from '@/logic/adventure/fishingRodHelpers';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import type { RouteSpawnMappedItem } from '@/logic/utils/routeSpawnHelpers';
import { type DayPhase } from '@/logic/utils/timeUtils';
import { getWeatherCombatDescription } from '@/logic/weather/weatherCombatDescriptions.ts';
import {
  getMechanicalWeather,
  WEATHER_UI_METADATA,
  WEATHER_VISUAL_METADATA,
  WEATHER_REGISTRY
} from '@/logic/weather/weatherRegistry';
import { type WeatherId } from '@/logic/weather/weatherRegistry';
import { getNpcEncounterChances, type NpcChanceInfo } from '@/logic/weather/weatherUtils';
import { useEventStore } from '@/stores/events';
import { useGameStore } from '@/stores/game';
import type { MapLocation } from '@/types/pokemon/encounters';
import type { FishingRodTier } from '@/types/world/adventure';

import {
  computeActiveWeights,
  parseWeatherDescription,
  formatTerrainTags,
  type RouteSpawnWeights,
  type ParsedWeatherDescriptionLine
} from './routeSpawnsCalculationHelper.ts';
import {
  useRouteSpawnsArchaeology,
  type ArchaeologyRewardData
} from './useRouteSpawnsArchaeology.ts';
import { useRouteSpawnsFishing } from './useRouteSpawnsFishing.ts';
import { useRouteSpawnsWild } from './useRouteSpawnsWild.ts';

export interface RouteSpawnsProps {
  map: MapLocation;
  weather: WeatherId;
  cycle: DayPhase;
}

export interface UseRouteSpawnsCalculationReturn {
  weatherEmoji: ComputedRef<string>;
  weatherLabel: ComputedRef<string>;
  weatherDetails: ComputedRef<Record<string, unknown> | null>;
  parsedDescriptionLines: ComputedRef<ParsedWeatherDescriptionLine[]>;
  getStatusTooltip: (type: string) => { title: string; desc: string };
  wildSpawns: ComputedRef<RouteSpawnMappedItem[]>;
  fishingSpawns: ComputedRef<RouteSpawnMappedItem[]>;
  ownedFishingRods: ComputedRef<readonly FishingRodTier[]>;
  selectedFishingRodTier: Ref<FishingRodTier>;
  terrainTags: ComputedRef<string>;
  activeWeights: ComputedRef<RouteSpawnWeights>;
  activeFishingChance: ComputedRef<number>;
  baseFishingChance: ComputedRef<number>;
  activeArchaeologyChance: ComputedRef<number>;
  baseArchaeologyChance: ComputedRef<number>;
  activeTerrestrialChance: ComputedRef<number>;
  baseTerrestrialChance: ComputedRef<number>;
  eventFishingMultiplier: ComputedRef<number>;
  eventArchaeologyMultiplier: ComputedRef<number>;
  getProbClass: (active: number, base: number) => string;
  getCategoryTooltip: (type: string) => { title: string; desc: string };
  archaeologyRewards: ComputedRef<ArchaeologyRewardData[]>;
  getWildSpawnTooltip: (poke: RouteSpawnMappedItem) => { title: string; description: string };
  getFishingSpawnTooltip: (poke: RouteSpawnMappedItem) => { title: string; description: string };
  getArchaeologySpawnTooltip: (item: ArchaeologyRewardData) => {
    title: string;
    description: string;
  };
  npcSpawns: ComputedRef<NpcChanceInfo[]>;
}

export function useRouteSpawnsCalculation(
  props: RouteSpawnsProps
): UseRouteSpawnsCalculationReturn {
  const gameStore = useGameStore();
  const eventStore = useEventStore();

  const ownedFishingRods = computed<readonly FishingRodTier[]>(() =>
    getOwnedFishingRods(gameStore.state.kantoProgress)
  );
  const selectedFishingRodTier = ref<FishingRodTier>(
    resolveActiveFishingRod(gameStore.state.equippedFishingRod, gameStore.state.kantoProgress) ??
      'old'
  );
  watch(
    () => props.map.id,
    () => {
      selectedFishingRodTier.value =
        resolveActiveFishingRod(
          gameStore.state.equippedFishingRod,
          gameStore.state.kantoProgress
        ) ?? 'old';
    }
  );

  const { wildSpawns, getWildSpawnTooltip } = useRouteSpawnsWild(props);
  const { fishingSpawns, getFishingSpawnTooltip } = useRouteSpawnsFishing(
    props,
    selectedFishingRodTier
  );
  const { archaeologyRewards, getArchaeologySpawnTooltip } = useRouteSpawnsArchaeology(props);

  const weatherEmoji = computed(() => {
    const visual = WEATHER_VISUAL_METADATA[props.weather];
    if (visual) return visual.icon;
    const mech = getMechanicalWeather(props.weather);
    return WEATHER_UI_METADATA[mech]?.icon || '';
  });

  const weatherLabel = computed(() => {
    const visual = WEATHER_VISUAL_METADATA[props.weather];
    if (visual) return visual.label;
    const mech = getMechanicalWeather(props.weather);
    return WEATHER_UI_METADATA[mech]?.label || 'Normal';
  });

  const weatherDetails = computed(() => {
    const raw = WEATHER_REGISTRY[props.weather] || null;
    if (!raw) return null;
    return {
      ...raw,
      description: getWeatherCombatDescription(props.weather, ACTIVE_GENERATION)
    };
  });

  const parsedDescriptionLines = computed(() => {
    const desc = weatherDetails.value?.description || '';
    return parseWeatherDescription(desc);
  });

  const getStatusTooltip = (type: string): { title: string; desc: string } => {
    const weatherName = weatherLabel.value || 'el clima actual';
    // open-record: Spawn status display tooltips dictionary
    const tooltips: Record<DisplayText, { title: string; desc: string }> = {
      Común: {
        title: 'Común',
        desc: 'Aparición habitual en esta zona durante este ciclo de tiempo.'
      },
      Visitante: {
        title: 'Visitante Climático',
        desc: `Pokémon que no habita esta zona normalmente, pero es atraído por el clima actual (${weatherName}).`
      },
      Exclusivo: {
        title: 'Exclusivo Climático',
        desc: `Pokémon que solo puede aparecer en esta zona bajo las condiciones del clima actual (${weatherName}).`
      },
      Bloqueado: {
        title: 'Bloqueado por Clima',
        desc: `El clima actual (${weatherName}) impide que este Pokémon aparezca en la zona.`
      },
      'Fuera de hora': {
        title: 'Fuera de Hora',
        desc: 'Este Pokémon no está activo en esta ruta durante este ciclo horario.'
      },
      Potenciado: {
        title: `Potenciado por clima (${weatherName})`,
        desc: `La probabilidad de aparición de este Pokémon ha sido aumentada por el clima actual: ${weatherName}.`
      },
      Debilitado: {
        title: `Debilitado por clima (${weatherName})`,
        desc: `La probabilidad de aparición de este Pokémon ha sido reducida por el clima actual: ${weatherName}.`
      },
      Pesca: {
        title: 'Encuentro de Pesca',
        desc: 'Pokémon que solo puede encontrarse pescando en el agua.'
      }
    };
    return tooltips[type] || { title: type, desc: '' };
  };

  const terrainTags = computed(() => {
    return formatTerrainTags(props.map);
  });

  const activeWeights = computed(() => {
    const hasFishingRod =
      resolveActiveFishingRod(gameStore.state.equippedFishingRod, gameStore.state.kantoProgress) !==
      null;
    const hasPickaxeOrBrush =
      (gameStore.state.pickaxeSecs ?? 0) > 0 || (gameStore.state.brushSecs ?? 0) > 0;
    const eventFishingBonus = eventStore.globalMultipliers?.fishing ?? 1;

    return computeActiveWeights(props.map, props.weather, {
      hasFishingRod,
      hasPickaxeOrBrush,
      eventFishingBonus
    });
  });

  const activeFishingChance = computed(() => {
    const w = activeWeights.value;
    if (w.total === 0 || !props.map.fishing) return 0;
    return Math.round((w.fishing / w.total) * 100);
  });

  const baseFishingChance = computed(() => {
    const w = activeWeights.value;
    if (w.baseTotal === 0 || !props.map.fishing) return 0;
    return Math.round((w.baseFishing / w.baseTotal) * 100);
  });

  const activeArchaeologyChance = computed(() => {
    const w = activeWeights.value;
    if (w.total === 0 || !props.map.archaeology) return 0;
    return Math.round((w.archaeology / w.total) * 100);
  });

  const baseArchaeologyChance = computed(() => {
    const w = activeWeights.value;
    if (w.baseTotal === 0 || !props.map.archaeology) return 0;
    return Math.round((w.baseArchaeology / w.baseTotal) * 100);
  });

  const activeTerrestrialChance = computed(() => {
    const w = activeWeights.value;
    if (w.total === 0) return 0;
    return Math.round((w.ground / w.total) * 100);
  });

  const baseTerrestrialChance = computed(() => {
    const w = activeWeights.value;
    if (w.baseTotal === 0) return 0;
    return Math.round((w.baseGround / w.baseTotal) * 100);
  });

  const getProbClass = (active: number, base: number): string => {
    if (active > base) return 'bonus-text';
    if (active < base) return 'penalty-text';
    return '';
  };

  const getCategoryTooltip = (type: string): { title: string; desc: string } => {
    switch (type) {
      case 'Fósil':
        return {
          title: 'Fósil Ancestral',
          desc: 'Fósil desenterrable que puede ser clonado en el Daycare para obtener Pokémon ancestrales.'
        };
      case 'Evolución':
        return {
          title: 'Piedra de Evolución',
          desc: 'Piedras especiales utilizadas para evolucionar ciertas especies de Pokémon.'
        };
      case 'Mineral':
        return {
          title: 'Mineral Común',
          desc: 'Material básico útil para vender en la tienda o refinar.'
        };
      case 'Valioso':
        return {
          title: 'Gemas y Metales Raros',
          desc: 'Objetos y gemas de alta rareza de gran valor comercial.'
        };
      default:
        return {
          title: 'Objeto de Arqueología',
          desc: 'Recompensa obtenible mediante la excavación en zonas de arqueología.'
        };
    }
  };

  const npcSpawns = computed(() => {
    const maps = pokemonDataProvider.getMaps(); // domain-ok: Open dynamic text or non-domain string payload
    const mapIds = maps.map((m) => m.id);
    return getNpcEncounterChances(props.map.id, gameStore.state, {}, mapIds);
  });

  const eventFishingMultiplier = computed(() => {
    return eventStore.globalMultipliers?.fishing || 1;
  });

  const eventArchaeologyMultiplier = computed(() => {
    return eventStore.globalMultipliers?.archaeology || 1;
  });

  return {
    weatherEmoji,
    weatherLabel,
    weatherDetails,
    parsedDescriptionLines,
    getStatusTooltip,
    wildSpawns,
    fishingSpawns,
    ownedFishingRods,
    selectedFishingRodTier,
    terrainTags,
    activeWeights,
    activeFishingChance,
    baseFishingChance,
    activeArchaeologyChance,
    baseArchaeologyChance,
    activeTerrestrialChance,
    baseTerrestrialChance,
    eventFishingMultiplier,
    eventArchaeologyMultiplier,
    getProbClass,
    getCategoryTooltip,
    archaeologyRewards,
    getWildSpawnTooltip,
    getFishingSpawnTooltip,
    getArchaeologySpawnTooltip,
    npcSpawns
  };
}
