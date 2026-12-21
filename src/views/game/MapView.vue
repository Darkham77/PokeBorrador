<script setup lang="ts">
import { gsap } from 'gsap';
import { onMounted, onUnmounted } from 'vue';

import HomeBreedingWidget from '@/components/home/HomeBreedingWidget.vue';
import MapGrid from '@/components/map/MapGrid.vue';
import MapPokemonCenterBanner from '@/components/map/MapPokemonCenterBanner.vue';
import type { MapRouteId } from '@/data/world/map-assets';
import { EGG_POLLER_INTERVAL_SEC } from '@/logic/constants/gameplay';
import {
  isMapExtortable,
  getExtortionConfirmMessage,
  getOfficialRouteConfirmMessage
} from '@/logic/map/mapCardHelper';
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
  if (modalStore.isOpen('Confirm')) return;
  const id = typeof loc === 'object' ? loc.id : loc;
  if (id === 'stadium' || id === 'gym') {
    uiStore.activeTab = 'gyms';
    return;
  }
  const maps = pokemonDataProvider.getMaps();
  const targetMap = maps.find((m) => m.id === id);
  if (targetMap?.isLeagueHub) {
    modalStore.open('IndigoPlateau');
    return;
  }
  const mapDisplayName = targetMap ? targetMap.name : id;

  // Team Rocket extortion logic
  if (gameStore.state.playerClass === 'rocket' && isMapExtortable(targetMap)) {
    const classData = gameStore.state.classData || {};
    const now = Temporal.Now.instant().epochMilliseconds;
    const extTimestamp = Number(classData.extortedRouteTimestamp || 0);
    const isExpired = !extTimestamp || now - extTimestamp > 24 * 3600 * 1000;

    if (isExpired) {
      modalStore.open('Confirm', {
        title: '🏴‍☠️ RUTA DE EXTORSISÓN',
        message: getExtortionConfirmMessage(mapDisplayName),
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
          gameStore.state.classData.extortedRouteId = id;
          gameStore.state.classData.extortedRouteTimestamp = String(now);
          uiStore.notify(`¡Has tomado control y extorsionado la ${mapDisplayName}!`, '💰');
          await gameStore.save(false);
          mapStore.navigate(id);
        },
        onCancel: () => {
          mapStore.navigate(id);
        }
      });
      return;
    }
  }

  // Trainer Official Route logic
  if (gameStore.state.playerClass === 'entrenador' && isMapExtortable(targetMap)) {
    const classData = gameStore.state.classData || {};
    const now = Temporal.Now.instant().epochMilliseconds;
    const offTimestamp = Number(classData.officialRouteTimestamp || 0);
    const isExpired = !offTimestamp || now - offTimestamp > 24 * 3600 * 1000;

    if (isExpired) {
      modalStore.open('Confirm', {
        title: '📍 RUTA OFICIAL',
        message: getOfficialRouteConfirmMessage(mapDisplayName),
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
          gameStore.state.classData.officialRouteId = id;
          gameStore.state.classData.officialRouteTimestamp = String(now);
          uiStore.notify(`¡Estableciste la ${mapDisplayName} como tu Ruta Oficial!`, '📍');
          await gameStore.save(false);
          mapStore.navigate(id);
        },
        onCancel: () => {
          mapStore.navigate(id);
        }
      });
      return;
    }
  }

  mapStore.navigate(id);
};
</script>

<template>
  <div class="map-view-container legacy-ui">
    <!-- Barra Superior: Centro Pokémon a la izquierda, Huevos a la derecha -->
    <div class="map-top-bar">
      <MapPokemonCenterBanner />
      <HomeBreedingWidget :columns="3" />
    </div>

    <!-- Localizaciones (Grilla de Mapas) -->
    <div class="legacy-divider">
      <span class="divider-text">REGIÓN DE KANTO</span>
    </div>

    <MapGrid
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
</style>
