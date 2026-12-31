<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue';

import { ENABLE_KANTO_2D_MAP } from '@/data/system/constants';
import type { MapRouteId } from '@/data/world/map-assets';
import { defineResilientAsyncComponent } from '@/logic/utils/resilientComponent';

const HomeBreedingWidget = defineResilientAsyncComponent(
  () => import('@/components/home/HomeBreedingWidget.vue')
);
const MapGrid = defineResilientAsyncComponent(() => import('@/components/map/MapGrid.vue'));
const MapPokemonCenterBanner = defineResilientAsyncComponent(
  () => import('@/components/map/MapPokemonCenterBanner.vue')
);
const CroquisKantoEmbed = defineAsyncComponent(
  () => import('@/views/adventure/CroquisKantoEmbed.vue')
);
import { EGG_POLLER_INTERVAL_SEC } from '@/logic/constants/gameplay';
import { isClassRouteDecision, promptClassRouteAction } from '@/logic/map/classRouteActions';
import { evaluateMapNavigation } from '@/logic/map/mapNavigationGuard';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { useGameStore } from '@/stores/game';
import { useMapStore } from '@/stores/map';
import { useModalStore } from '@/stores/modals';
import { useRoamingBirdStore } from '@/stores/roamingBird';
import { useUIStore } from '@/stores/ui';
import type { MapLocation } from '@/types/pokemon/encounters';

const gameStore = useGameStore();
const mapStore = useMapStore();
const roamingBirdStore = useRoamingBirdStore();
const uiStore = useUIStore();

void roamingBirdStore.refreshActiveRoamingBird(true);
const modalStore = useModalStore();
const useKanto2DView = ref<boolean>(!uiStore.useLegacyHud || ENABLE_KANTO_2D_MAP);
const isFullscreenKantoHud = computed(() => useKanto2DView.value && !uiStore.useLegacyHud);

let expirationTicker: gsap.core.Tween | null = null;

const tickExpirations = (): void => {
  gameStore.checkRouteExpirations();
  expirationTicker = gsap.delayedCall(EGG_POLLER_INTERVAL_SEC, tickExpirations);
};

onMounted(() => {
  tickExpirations();
});

onUnmounted(() => {
  if (expirationTicker) {
    expirationTicker.kill();
  }
});

const navigateToMap = async (loc: MapLocation | MapRouteId): Promise<void> => {
  const id = typeof loc === 'object' ? loc.id : loc;
  const maps = pokemonDataProvider.getMaps();
  const targetMap = maps.find((m) => m.id === id);
  const now = Temporal.Now.instant().epochMilliseconds;
  const classData = gameStore.state.classData || {};

  const decision = evaluateMapNavigation({
    targetRouteId: id,
    targetMap,
    playerClass: gameStore.state.playerClass,
    classLevel: gameStore.state.classLevel ?? 1,
    isConfirmModalOpen: modalStore.isOpen('Confirm'),
    nowMs: now,
    extortedRouteTimestamp: classData.extortedRouteTimestamp,
    officialRouteTimestamp: classData.officialRouteTimestamp
  });

  if (isClassRouteDecision(decision)) {
    promptClassRouteAction(decision, now, {
      openConfirm: (options) => modalStore.open('Confirm', options),
      getClassData: () => gameStore.state.classData,
      setClassData: (next) => {
        gameStore.state.classData = next;
      },
      notify: (msg, icon) => uiStore.notify(msg, icon),
      save: async () => {
        await gameStore.save(false);
      },
      navigate: (routeId) => {
        void mapStore.navigate(routeId);
      }
    });
    return;
  }

  switch (decision.kind) {
    case 'blocked_modal_open':
      return;
    case 'open_gym_tab':
      uiStore.activeTab = 'gyms';
      return;
    case 'open_league_hub':
      uiStore.activeTab = 'gyms';
      uiStore.notify('Acercate a Meseta Añil en el mapa 2D para desafiar la Liga.', '🏆');
      return;
    case 'navigate':
      mapStore.navigate(decision.routeId);
      return;
  }
};
</script>

<template>
  <div
    class="map-view-container legacy-ui"
    :class="{ 'is-fullscreen-kanto': isFullscreenKantoHud }"
  >
    <!-- Barra Superior: Centro Pokémon a la izquierda, Huevos a la derecha -->
    <div v-if="!isFullscreenKantoHud" class="map-top-bar">
      <MapPokemonCenterBanner />
      <HomeBreedingWidget :columns="3" />
    </div>

    <!-- Localizaciones (Grilla de Mapas / Mapa 2D Kanto) -->
    <div v-if="!isFullscreenKantoHud" class="legacy-divider">
      <span class="divider-text">REGIÓN DE KANTO</span>
      <button
        id="toggle-kanto-2d-map-btn"
        type="button"
        class="map-mode-toggle-btn"
        @click="useKanto2DView = !useKanto2DView"
      >
        {{ useKanto2DView ? 'Ver tarjetas' : 'Mapa 2D (Beta)' }}
      </button>
    </div>

    <CroquisKantoEmbed v-if="useKanto2DView" />

    <MapGrid
      v-else
      :maps="mapStore.maps"
      :badge-count="gameStore.state.badges || 0"
      :cycle="mapStore.currentCycle"
      :weather="mapStore.globalWeather || undefined"
      :player-class="gameStore.state.playerClass || undefined"
      :class-data="gameStore.state.classData"
      :safari-ticket-secs="gameStore.state.safariTicketSecs || 0"
      :is-cerulean-locked="
        !gameStore.state.kantoProgress.storyFlags.includes('cerulean_cave_unlocked')
      "
      :active-roaming-bird="
        roamingBirdStore.activeBird
          ? {
              speciesId: roamingBirdStore.activeBird.speciesId,
              routeId: roamingBirdStore.activeBird.routeId
            }
          : null
      "
      :dominance-data="mapStore.mapWinners"
      :daily-guardian-captures="gameStore.dailyGuardianCaptures"
      @navigate="navigateToMap"
    />
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.map-view-container {
  width: 100%;
  padding: 0 0 40px;
  box-sizing: border-box;

  &.is-fullscreen-kanto {
    height: 100%;
    padding: 0;
    overflow: hidden;
  }
}

.map-top-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: stretch;
  gap: $spacing-lg;
  margin-bottom: 12px;
}

.legacy-divider {
  display: flex;
  align-items: center;
  gap: $spacing-xl;
  margin: 16px 0;
}

.legacy-divider::before,
.legacy-divider::after {
  height: 4px;
  background: Rgb(255 255 255 / 10%);
  content: '';
  flex: 1;
}

.divider-text {
  @include pixelated;

  color: var(--gray, var(--slate-400));
  font-size: var(--font-10);
  letter-spacing: 2px;
}

.map-mode-toggle-btn {
  @include pixelated;

  padding: 5px 10px;
  border: 1px solid Rgb(250 204 21 / 35%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 85%);
  color: var(--yellow);
  font-size: var(--font-7);
  white-space: nowrap;
  cursor: pointer;
}
</style>
