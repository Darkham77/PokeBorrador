<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue';

import HomeBreedingWidget from '@/components/home/HomeBreedingWidget.vue';
import MapGrid from '@/components/map/MapGrid.vue';
import MapPokemonCenterBanner from '@/components/map/MapPokemonCenterBanner.vue';
import { ENABLE_KANTO_2D_MAP } from '@/data/system/constants';
import type { MapRouteId } from '@/data/world/map-assets';

const CroquisKantoEmbed = defineAsyncComponent(
  () => import('@/views/adventure/CroquisKantoEmbed.vue')
);
import { EGG_POLLER_INTERVAL_SEC } from '@/logic/constants/gameplay';
import {
  getExtortionConfirmMessage,
  getOfficialRouteConfirmMessage
} from '@/logic/map/mapCardHelper';
import { evaluateMapNavigation } from '@/logic/map/mapNavigationGuard';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { useGameStore } from '@/stores/game';
import { useMapStore } from '@/stores/map';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { MapLocation } from '@/types/pokemon/encounters';

const gameStore = useGameStore();
const mapStore = useMapStore();
const uiStore = useUIStore();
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
    isConfirmModalOpen: modalStore.isOpen('Confirm'),
    nowMs: now,
    extortedRouteTimestamp: classData.extortedRouteTimestamp,
    officialRouteTimestamp: classData.officialRouteTimestamp
  });

  switch (decision.kind) {
    case 'blocked_modal_open':
      return;
    case 'open_gym_tab':
      uiStore.activeTab = 'gyms';
      return;
    case 'open_league_hub':
      modalStore.open('IndigoPlateau');
      return;
    case 'confirm_rocket_extortion':
      modalStore.open('Confirm', {
        title: '🏴‍☠️ RUTA DE EXTORSISÓN',
        message: getExtortionConfirmMessage(decision.mapName),
        confirmText: 'EXTORSIONAR',
        cancelText: 'IGNORAR',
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
          gameStore.state.classData.extortedRouteId = decision.routeId;
          gameStore.state.classData.extortedRouteTimestamp = String(now);
          uiStore.notify(`¡Has tomado control y extorsionado la ${decision.mapName}!`, '💰');
          await gameStore.save(false);
          mapStore.navigate(decision.routeId);
        },
        onCancel: () => {
          mapStore.navigate(decision.routeId);
        }
      });
      return;
    case 'confirm_official_route':
      modalStore.open('Confirm', {
        title: '📍 RUTA OFICIAL',
        message: getOfficialRouteConfirmMessage(decision.mapName),
        confirmText: 'ESTABLECER',
        cancelText: 'IGNORAR',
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
          gameStore.state.classData.officialRouteId = decision.routeId;
          gameStore.state.classData.officialRouteTimestamp = String(now);
          uiStore.notify(`¡Estableciste la ${decision.mapName} como tu Ruta Oficial!`, '📍');
          await gameStore.save(false);
          mapStore.navigate(decision.routeId);
        },
        onCancel: () => {
          mapStore.navigate(decision.routeId);
        }
      });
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
      :cerulean-ticket-secs="gameStore.state.ceruleanTicketSecs || 0"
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
