<script setup lang="ts">
import { computed } from 'vue';

import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { type MapRouteId } from '@/data/world/map-assets';
import { requireWeatherSeasonId } from '@/data/world/weather-tables';
import { getMapSpawnPoolData, isMapVisibleInWorld } from '@/logic/encounters/encounterHelpers';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { type DayPhase } from '@/logic/utils/timeUtils';
import { getGuardianData } from '@/logic/war/guardianEngine';
import type { ActiveRoamingBirdOption } from '@/logic/war/roamingBirdEngine';
import { requireWeatherId, type WeatherId } from '@/logic/weather/weatherRegistry';
import { getRouteWeather } from '@/logic/weather/weatherUtils';
import { useEventStore } from '@/stores/events';
import { useMapStore } from '@/stores/map';
import { useWarStore } from '@/stores/war';
import type { MapLocation } from '@/types/pokemon/encounters';
import type { DominanceInfo } from '@/types/system/stores';

import MapCard from './MapCard.vue';

const ROCKET_EXTORT_DURATION_MS = 24 * 3600 * 1000;
const TRAINER_OFFICIAL_DURATION_MS = 30 * 60 * 1000;

interface Props {
  maps: MapLocation[];
  badgeCount?: number;
  cycle?: DayPhase;
  weather?: WeatherId;
  playerClass?: string;
  classData?: Record<string, unknown>;
  safariTicketSecs?: number;
  isCeruleanLocked?: boolean;
  activeRoamingBird?: ActiveRoamingBirdOption | null;
  dominanceData?: Partial<Record<MapRouteId, DominanceInfo>>;
  dailyGuardianCaptures?: MapRouteId[];
}

const props = withDefaults(defineProps<Props>(), {
  badgeCount: 0,
  cycle: 'day',
  weather: undefined,
  playerClass: 'trainer',
  classData: () => ({}),
  safariTicketSecs: 0,
  isCeruleanLocked: false,
  activeRoamingBird: null,
  dominanceData: () => ({}),
  dailyGuardianCaptures: () => []
});

const emit = defineEmits<(e: 'navigate', loc: MapLocation) => void>();

const eventStore = useEventStore();
const mapStore = useMapStore();

interface SpawnPoolData {
  generic: PokemonSpeciesId[];
  specific: PokemonSpeciesId[];
  rates: Partial<Record<PokemonSpeciesId, number>>;
  weather: WeatherId | null | undefined;
}

const visibleMaps = computed(() => props.maps.filter(isMapVisibleInWorld));

const getMapData = (loc: MapLocation): SpawnPoolData => {
  if (!loc.wild) return { generic: [], specific: [], rates: {}, weather: 'clear' };

  const activeEvents = eventStore.activeEvents || [];

  // Determine weather: Forced weather (props.weather) takes absolute priority if not undefined
  const activeWeather =
    props.weather !== undefined
      ? requireWeatherId(props.weather)
      : getRouteWeather(
          loc.id,
          requireWeatherSeasonId(mapStore.currentSeason.id),
          mapStore.currentEpochHour,
          props.cycle
        );

  const {
    generic,
    specific,
    rates: ratesMap
  } = getMapSpawnPoolData(loc, props.cycle || 'day', activeWeather || 'clear', activeEvents);

  return { generic, specific, rates: ratesMap, weather: activeWeather };
};

const isMapLocked = (loc: MapLocation): boolean => {
  if (loc.id === 'safari_zone') return props.safariTicketSecs <= 0;
  if (loc.id === 'cerulean_cave' && props.isCeruleanLocked) return true;
  return (props.badgeCount || 0) < (loc.badges || 0);
};

const getDominanceForMap = (mapId: MapRouteId): DominanceInfo => {
  const warStore = useWarStore();
  const data = props.dominanceData?.[mapId];
  const activeSpawn = warStore.activeGuardian;
  const captured = activeSpawn
    ? warStore.claimedGuardianSpawnIds.includes(activeSpawn.id)
    : (props.dailyGuardianCaptures || []).includes(mapId);

  const allMaps = pokemonDataProvider.getMaps();
  const guardianData = getGuardianData(
    mapId,
    allMaps.map((m) => m.id),
    undefined,
    activeSpawn
  );

  let guardian = null;
  if (guardianData) {
    guardian = { id: guardianData.id, captured };
  }

  return {
    winner: data?.winner ?? null,
    guardian
  };
};

const isRocketExtorted = (loc: MapLocation): boolean => {
  if (!props.classData) return false;
  const now = Temporal.Now.instant().epochMilliseconds;
  if (props.playerClass === 'rocket' && props.classData.extortedRouteId === loc.id) {
    const timestamp = Number(props.classData.extortedRouteTimestamp || 0);
    return now - timestamp <= ROCKET_EXTORT_DURATION_MS;
  }
  if (props.playerClass === 'entrenador' && props.classData.officialRouteId === loc.id) {
    const timestamp = Number(props.classData.officialRouteTimestamp || 0);
    return now - timestamp <= TRAINER_OFFICIAL_DURATION_MS;
  }
  return false;
};
</script>

<template>
  <div class="map-grid">
    <MapCard
      v-for="loc in visibleMaps"
      :key="loc.id"
      :map="loc"
      :is-locked="isMapLocked(loc)"
      :is-safari-locked="loc.id === 'safari_zone' && safariTicketSecs <= 0"
      :is-cerulean-locked="loc.id === 'cerulean_cave' && isCeruleanLocked"
      :has-roaming-bird="Boolean(activeRoamingBird && activeRoamingBird.routeId === loc.id)"
      :cycle="cycle"
      :weather="weather"
      :forced-weather="getMapData(loc).weather"
      :badge-count="badgeCount"
      :dominance="getDominanceForMap(loc.id)"
      :is-rocket-extorted="isRocketExtorted(loc)"
      :spawn-pool="getMapData(loc)"
      @navigate="emit('navigate', $event)"
    />
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.map-grid {
  display: grid;
  gap: $spacing-md-15;
  grid-template-columns: repeat(3, 1fr);
  padding: 5px;
}

@media (width <= 940px) {
  .map-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (width <= 660px) {
  .map-grid {
    grid-template-columns: 1fr;
  }
}
</style>
