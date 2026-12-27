/**
 * src/composables/modals/useRoutePerks.ts
 *
 * Manages Route perks (Rocket extortion and Entrenador official route buffs, timers, and actions).
 */

import { gsap } from 'gsap';
import { ref, computed, onMounted, onUnmounted, type Ref, type ComputedRef } from 'vue';

import { isMapRouteId, type MapRouteId } from '@/data/world/map-assets';
import { CLASS_BONUS_MIN_LEVEL } from '@/logic/constants/gameplay';
import {
  BUFF_DURATION_30_MIN_MS,
  DURATION_24_HOURS_MS,
  ONE_HOUR_MS,
  ONE_MINUTE_MS,
  ONE_SECOND_MS
} from '@/logic/constants/items';
import {
  isMapExtortable,
  getExtortionConfirmMessage,
  getOfficialRouteConfirmMessage
} from '@/logic/map/mapCardHelper';
import { useGameStore } from '@/stores/game';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { MapLocation } from '@/types/pokemon/encounters';

export interface UseRoutePerksParams {
  map: Ref<MapLocation>;
}

export interface UseRoutePerksReturn {
  readonly playerClass: ComputedRef<string | null>;
  readonly isOfficialRouteActive: ComputedRef<boolean>;
  readonly isExtortedRouteActive: ComputedRef<boolean>;
  readonly activeExtortedRouteId: ComputedRef<MapRouteId | null>;
  readonly isOfficialRouteOnCooldown: ComputedRef<boolean>;
  readonly cooldownRemainingText: ComputedRef<string>;
  readonly timeRemainingText: Ref<string>;
  readonly toggleExtortion: () => void;
  readonly toggleOfficialRoute: () => void;
}

export function useRoutePerks(params: UseRoutePerksParams): UseRoutePerksReturn {
  const { map } = params;
  const modalStore = useModalStore();
  const gameStore = useGameStore();
  const uiStore = useUIStore();

  const playerClass = computed<string | null>(() => gameStore.state.playerClass ?? null);
  const classLevel = computed<number>(() => gameStore.state.classLevel ?? 1);

  const isOfficialRouteActive = computed(() => {
    if (playerClass.value !== 'entrenador') return false;
    if (classLevel.value < CLASS_BONUS_MIN_LEVEL.entrenador.officialRoute) return false;
    if (!isMapExtortable(map.value)) return false;
    const classData = gameStore.state.classData || {};
    if (classData.officialRouteId !== map.value.id) return false;
    const now = Temporal.Now.instant().epochMilliseconds;
    const timestamp = Number(classData.officialRouteTimestamp || 0);
    return now - timestamp <= BUFF_DURATION_30_MIN_MS;
  });

  const isExtortedRouteActive = computed(() => {
    if (playerClass.value !== 'rocket') return false;
    if (classLevel.value < CLASS_BONUS_MIN_LEVEL.rocket.extortion) return false;
    if (!isMapExtortable(map.value)) return false;
    const classData = gameStore.state.classData || {};
    if (classData.extortedRouteId !== map.value.id) return false;
    const now = Temporal.Now.instant().epochMilliseconds;
    const timestamp = Number(classData.extortedRouteTimestamp || 0);
    return now - timestamp <= DURATION_24_HOURS_MS;
  });

  const activeExtortedRouteId = computed<MapRouteId | null>(() => {
    if (playerClass.value !== 'rocket') return null;
    const classData = gameStore.state.classData || {};
    if (!classData.extortedRouteId) return null;
    const now = Temporal.Now.instant().epochMilliseconds;
    const timestamp = Number(classData.extortedRouteTimestamp || 0);
    if (now - timestamp > DURATION_24_HOURS_MS) return null;
    const routeId = String(classData.extortedRouteId);
    return isMapRouteId(routeId) ? routeId : null;
  });

  const isOfficialRouteOnCooldown = computed(() => {
    if (playerClass.value !== 'entrenador') return false;
    const classData = gameStore.state.classData || {};
    const timestamp = Number(classData.officialRouteTimestamp || 0);
    if (!timestamp) return false;
    const now = Temporal.Now.instant().epochMilliseconds;
    return now - timestamp <= DURATION_24_HOURS_MS;
  });

  const cooldownRemainingText = computed(() => {
    if (!isOfficialRouteOnCooldown.value) return '';
    const classData = gameStore.state.classData || {};
    const timestamp = Number(classData.officialRouteTimestamp || 0);
    const now = Temporal.Now.instant().epochMilliseconds;
    const diff = DURATION_24_HOURS_MS - (now - timestamp);
    if (diff <= 0) return '';
    const hours = Math.floor(diff / ONE_HOUR_MS);
    const mins = Math.floor((diff % ONE_HOUR_MS) / ONE_MINUTE_MS);
    return `${hours}h ${mins}m`;
  });

  const timeRemainingText = ref('');
  let timerTween: gsap.core.Tween | null = null;

  const tickTime = (): void => {
    const classData = gameStore.state.classData || {};
    const now = Temporal.Now.instant().epochMilliseconds;
    let expired = false;

    if (playerClass.value === 'rocket' && classData.extortedRouteId === map.value.id) {
      const timestamp = Number(classData.extortedRouteTimestamp || 0);
      const diff = DURATION_24_HOURS_MS - (now - timestamp);
      if (diff > 0) {
        const hours = Math.floor(diff / ONE_HOUR_MS);
        const mins = Math.floor((diff % ONE_HOUR_MS) / ONE_MINUTE_MS);
        const secs = Math.floor((diff % ONE_MINUTE_MS) / ONE_SECOND_MS);
        timeRemainingText.value = `${hours}h ${mins}m ${secs}s`;
      } else {
        timeRemainingText.value = '';
        expired = true;
      }
    } else if (playerClass.value === 'entrenador' && classData.officialRouteId === map.value.id) {
      const timestamp = Number(classData.officialRouteTimestamp || 0);
      const diff = BUFF_DURATION_30_MIN_MS - (now - timestamp);
      if (diff > 0) {
        const mins = Math.floor(diff / ONE_MINUTE_MS);
        const secs = Math.floor((diff % ONE_MINUTE_MS) / ONE_SECOND_MS);
        timeRemainingText.value = `${mins}m ${secs}s`;
      } else {
        timeRemainingText.value = '';
        expired = true;
      }
    } else {
      timeRemainingText.value = '';
    }

    if (expired) {
      gameStore.checkRouteExpirations();
    }

    const PERK_TICK_INTERVAL_SEC = 1;
    timerTween = gsap.delayedCall(PERK_TICK_INTERVAL_SEC, tickTime);
  };

  onMounted(() => {
    gameStore.checkRouteExpirations();
    tickTime();
  });

  onUnmounted(() => {
    if (timerTween) {
      timerTween.kill();
    }
  });

  const toggleExtortion = (): void => {
    if (modalStore.isOpen('Confirm')) return;
    const id = map.value.id;
    const now = Temporal.Now.instant().epochMilliseconds;

    modalStore.open('Confirm', {
      title: '🏴‍☠️ RUTA DE EXTORSIÓN',
      message: getExtortionConfirmMessage(map.value.name),
      confirmText: 'EXTORSIONAR',
      cancelText: 'CANCELAR',
      variant: 'retro',
      onConfirm: async () => {
        if (!gameStore.state.classData) {
          gameStore.state.classData = {
            captureStreak: 0,
            longestStreak: 0,
            reputation: 0,
            blackMarketSales: 0,
            criminality: 0,
            blackMarketDaily: { date: '', items: [], purchased: [] }
          };
        }
        gameStore.state.classData.extortedRouteId = id;
        gameStore.state.classData.extortedRouteTimestamp = String(now);
        uiStore.notify(`¡Has tomado control y extorsionado la ${map.value.name}!`, '💰');
        await gameStore.save(false);
        tickTime();
      }
    });
  };

  const toggleOfficialRoute = (): void => {
    if (modalStore.isOpen('Confirm')) return;
    const id = map.value.id;
    const now = Temporal.Now.instant().epochMilliseconds;

    modalStore.open('Confirm', {
      title: '📍 RUTA OFICIAL',
      message: getOfficialRouteConfirmMessage(map.value.name),
      confirmText: 'ESTABLECER',
      cancelText: 'CANCELAR',
      variant: 'retro',
      onConfirm: async () => {
        if (!gameStore.state.classData) {
          gameStore.state.classData = {
            captureStreak: 0,
            longestStreak: 0,
            reputation: 0,
            blackMarketSales: 0,
            criminality: 0,
            blackMarketDaily: { date: '', items: [], purchased: [] }
          };
        }
        gameStore.state.classData.officialRouteId = id;
        gameStore.state.classData.officialRouteTimestamp = String(now);
        uiStore.notify(`¡Estableciste la ${map.value.name} como tu Ruta Oficial!`, '📍');
        await gameStore.save(false);
        tickTime();
      }
    });
  };

  return {
    playerClass,
    isOfficialRouteActive,
    isExtortedRouteActive,
    activeExtortedRouteId,
    isOfficialRouteOnCooldown,
    cooldownRemainingText,
    timeRemainingText,
    toggleExtortion,
    toggleOfficialRoute
  };
}
