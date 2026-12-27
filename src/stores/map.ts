import { gsap } from 'gsap';
import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';

import type { MapRouteId } from '@/data/world/map-assets';
import { requireMapRouteId } from '@/data/world/map-assets';
import { VISIBLE_WORLD_MAPS } from '@/data/world/maps';
import { requireWeatherSeasonId } from '@/data/world/weather-tables';
import { ONE_HOUR_MS } from '@/logic/constants/items.ts';
import type { Event } from '@/logic/events/eventEngine';
import { gameBus } from '@/logic/events/gameBus';
import { logger } from '@/logic/utils/logger';
import { getDayCycle, getSeason, getServerTime } from '@/logic/utils/timeUtils';
import type { DayPhase, Season } from '@/logic/utils/timeUtils';
import { registerWeatherResolver, type WeatherId } from '@/logic/weather/weatherRegistry';
import { getRouteWeather } from '@/logic/weather/weatherUtils';
import { useGameStore } from '@/stores/game.ts';
import { useWarStore } from '@/stores/war.ts';
import type { DominanceInfo } from '@/types/system/stores';

const TIME_TICK_SAMPLE_INTERVAL_SEC = 10 as const;

export const useMapStore = defineStore('map', () => {
  const gs = useGameStore();
  const currentMap = computed<MapRouteId>({
    get: () => requireMapRouteId(gs.state.map?.currentMap || 'pallet_town'),
    set: (val: MapRouteId) => {
      if (gs.state.map) gs.state.map.currentMap = val;
    }
  });

  const globalWeather = ref<WeatherId | null>(null); // If forced, overrides deterministic weather
  const forcedCycle = ref<DayPhase | null>(null);
  const forcedSeason = ref<Season | null>(null);
  const isTimeTickerFrozen = ref(false);
  const currentEpochHour = ref(Math.floor(Temporal.Now.instant().epochMilliseconds / ONE_HOUR_MS));

  // Reactive Epoch Hour computation on demand & time-sync-update events (Zero-Timer Event-Driven Architecture)
  const updateEpochHour = (): void => {
    currentEpochHour.value = Math.floor(getServerTime() / ONE_HOUR_MS);
  };

  const setFreezeClock = (freeze: boolean): void => {
    isTimeTickerFrozen.value = freeze;
    if (import.meta.env.DEV && typeof globalThis.window !== 'undefined') {
      if (!globalThis.__VITE_DEBUG__) {
        globalThis.__VITE_DEBUG__ = {};
      }
      globalThis.__VITE_DEBUG__.freezeClock = freeze;
    }
  };

  if (typeof globalThis.window !== 'undefined') {
    globalThis.addEventListener('time-sync-update', () => {
      logger.info('MapStore', 'Time sync detected');
      updateEpochHour();
    });

    let lastCheckedSec = 0;
    const onTimeTick = (time: number): void => {
      // Sample every 10 seconds of GSAP timeline execution
      if (time - lastCheckedSec < TIME_TICK_SAMPLE_INTERVAL_SEC) return;
      lastCheckedSec = time;

      const isFrozen =
        isTimeTickerFrozen.value ||
        Boolean(
          globalThis.__VITE_DEBUG__?.freezeClock ||
          globalThis.__VITE_DEBUG__?.isScriptedReplayMode ||
          globalThis.__VITE_DEBUG__?.isDeterministicSimulation
        );

      if (isFrozen) return;

      const newEpochHour = Math.floor(getServerTime() / ONE_HOUR_MS);
      if (newEpochHour !== currentEpochHour.value) {
        logger.info(
          'MapStore',
          `Real-time hour changed: ${currentEpochHour.value} -> ${newEpochHour}`
        );
        currentEpochHour.value = newEpochHour;
      }
    };

    if (gsap && gsap.ticker && typeof gsap.ticker.add === 'function') {
      gsap.ticker.add(onTimeTick);
    }
  }

  const currentCycle = computed(() => {
    if (forcedCycle.value) return forcedCycle.value;
    return getDayCycle(currentEpochHour.value * ONE_HOUR_MS);
  });

  const currentSeason = computed(() => {
    if (forcedSeason.value) return forcedSeason.value;
    return getSeason(currentEpochHour.value * ONE_HOUR_MS);
  });

  const currentWeather = computed<WeatherId>(() => {
    if (globalWeather.value) return globalWeather.value;
    return getRouteWeather(
      currentMap.value,
      requireWeatherSeasonId(currentSeason.value.id),
      currentEpochHour.value,
      currentCycle.value
    );
  });

  registerWeatherResolver(() => currentWeather.value);

  watch(
    currentWeather,
    (weather) => {
      gameBus.emit('MAP_WEATHER_CHANGED', { weather, mapId: currentMap.value });
    },
    { immediate: true }
  );

  watch(currentEpochHour, (newHour, oldHour) => {
    if (newHour !== oldHour) {
      gameBus.emit('GAME_CYCLE_TICK', { epochHour: newHour });
    }
  });

  // Sync time on store init (safer than onMounted in a store)
  // syncServerTime() -- DEFERRED to game initialization
  const maps = ref([...VISIBLE_WORLD_MAPS]);
  const activeEvents = ref<Event[]>([]);
  const lastNavigateTime = ref(0);
  const lastTrainerChanceIncrementAt = ref(Temporal.Now.instant().epochMilliseconds);
  const warStore = useWarStore();
  const mapWinners = computed<Partial<Record<MapRouteId, DominanceInfo>>>(
    () => warStore.mapDominance
  );

  const setGlobalSeason = (s: string | null): void => {
    if (!s) {
      forcedSeason.value = null;
      return;
    }
    const seasons: Season[] = [
      { id: 'spring', label: 'Primavera', icon: '🌸' },
      { id: 'summer', label: 'Verano', icon: '🌻' },
      { id: 'autumn', label: 'Otoño', icon: '🍂' },
      { id: 'winter', label: 'Invierno', icon: '⛄' }
    ];
    forcedSeason.value = seasons.find((sea) => sea.id === s) || null;
  };

  const setGlobalWeather = (w: WeatherId | null): void => {
    globalWeather.value = w;
  };
  const setGlobalCycle = (c: DayPhase | null): void => {
    forcedCycle.value = c;
  };

  const navigate = async (
    locId: MapRouteId,
    options?: { readonly surface?: 'grass' | 'water' | 'fishing' }
  ): Promise<void> => {
    const targetWeather = globalWeather.value
      ? globalWeather.value
      : getRouteWeather(
          locId,
          requireWeatherSeasonId(currentSeason.value.id),
          currentEpochHour.value,
          currentCycle.value
        );

    const { executeNavigation } = await import('./mapActions');
    await executeNavigation(
      locId,
      {
        currentMap: currentMap.value,
        currentEpochHour: currentEpochHour.value,
        lastNavigateTime: lastNavigateTime.value,
        lastTrainerChanceIncrementAt: lastTrainerChanceIncrementAt.value,
        currentWeather: targetWeather,
        currentCycle: currentCycle.value,
        activeEvents: activeEvents.value,
        mapWinners: mapWinners.value,
        ...(options?.surface ? { surface: options.surface } : {})
      },
      {
        setCurrentMap: (val: MapRouteId) => {
          currentMap.value = val;
        },
        setCurrentEpochHour: (val: number) => {
          currentEpochHour.value = val;
        },
        setLastNavigateTime: (val: number) => {
          lastNavigateTime.value = val;
        },
        setLastTrainerChanceIncrementAt: (val: number) => {
          lastTrainerChanceIncrementAt.value = val;
        }
      }
    );
  };

  const triggerArchaeologyRewards = async (
    locId: MapRouteId,
    difficulty?: string
  ): Promise<void> => {
    const { executeArchaeologyRewards } = await import('./mapActions');
    await executeArchaeologyRewards(locId, gs, difficulty);
  };

  return {
    currentMap,
    currentEpochHour,
    currentCycle,
    currentSeason,
    currentWeather,
    globalWeather,
    forcedCycle,
    forcedSeason,
    isTimeTickerFrozen,
    setFreezeClock,
    maps,
    activeEvents,
    mapWinners,
    setGlobalWeather,
    setGlobalCycle,
    setGlobalSeason,
    navigate,
    // fallow-ignore-next-line unused-store-member
    triggerArchaeologyRewards
  };
});

if (import.meta.env.DEV && typeof globalThis.window !== 'undefined') {
  globalThis.window.__VITE_DEBUG_MAP_STORE_RESOLVER__ = () => useMapStore();
}
