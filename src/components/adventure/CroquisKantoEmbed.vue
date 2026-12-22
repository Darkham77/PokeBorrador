<script setup lang="ts">
/**
 * src/components/adventure/CroquisKantoEmbed.vue
 *
 * Mounts the EXACT real Croquis Kanto (`test_aventura/views/KantoAdventureView.vue`)
 * locked to `kanto_official` in `'organic'` mode with `productionMode` enabled so
 * sandbox chrome (red header, map selector, Equipo cheats, floating bug button) is
 * hidden from players and exposed inside the global DEBUG panel instead.
 */

import { onBeforeMount, onMounted, onUnmounted, ref, watch } from 'vue';

import KantoMmoHudOverlay from '@/components/adventure/KantoMmoHudOverlay.vue';
import KantoQuestLogHud from '@/components/adventure/KantoQuestLogHud.vue';
import PreTravelModal from '@/components/adventure/PreTravelModal.vue';
import { useCroquisProductionAdapter } from '@/composables/adventure/useCroquisProductionAdapter';
import { resolveCroquisNodeToMapRouteId } from '@/data/world/adventureNodeMap';
import {
  clearCroquisDebugBridge,
  kantoBattleContext,
  kantoCancelTravelSignal,
  kantoStopHuntSignal,
  kantoTuning,
  registerCroquisDebugBridge
} from '@/logic/adventure/croquisDebugBridge';
import {
  shouldTriggerTransitEncounter,
  type TravelTransportMode
} from '@/logic/adventure/transitEncounterEngine';
import { useBattleStore } from '@/stores/battle/battle';
import { useGameStore } from '@/stores/game';
import { useMapStore } from '@/stores/map';
import { useUIStore } from '@/stores/ui';

import { setTravelSpeedOverrides } from '../../../test_aventura/logic/adventure/continentAdventureGraph.ts';
import { useRegionalContinentStudioStore } from '../../../test_aventura/stores/continentStudioStore.ts';

import '../../../test_aventura/styles/animations.scss';
import KantoAdventureView, {
  type PreTravelRequestEvent,
  type TransitNodeStepEvent
} from '../../../test_aventura/views/KantoAdventureView.vue';

const studioStore = useRegionalContinentStudioStore();
const battleStore = useBattleStore();
const gameStore = useGameStore();
const mapStore = useMapStore();
const uiStore = useUIStore();
const adapter = useCroquisProductionAdapter();

const pendingPreTravel = ref<PreTravelRequestEvent | null>(null);
const activeTransitMode = ref<TravelTransportMode | null>(null);

const ownedRepelCount = ref(0);
function refreshRepelCount(): void {
  ownedRepelCount.value = gameStore.state.inventory?.repel ?? 0;
}

function handleRequestPreTravel(payload: PreTravelRequestEvent): void {
  if (uiStore.autoTravel) {
    kantoViewRef.value?.executePendingTravel();
    return;
  }
  refreshRepelCount();
  pendingPreTravel.value = payload;
}

function handleConfirmPreTravel(payload: {
  readonly mode: TravelTransportMode;
  readonly useRepel: boolean;
}): void {
  activeTransitMode.value = payload.mode;
  if (payload.useRepel && gameStore.state.inventory) {
    const qty = gameStore.state.inventory.repel ?? 0;
    if (qty > 0) {
      gameStore.state.inventory.repel = qty - 1;
      gameStore.state.repelSecs = (gameStore.state.repelSecs ?? 0) + 300;
      gameStore.scheduleSave();
    }
  }
  pendingPreTravel.value = null;
  kantoViewRef.value?.executePendingTravel();
}

function handleCancelPreTravel(): void {
  pendingPreTravel.value = null;
  kantoViewRef.value?.cancelPendingTravel();
}

function handleTransitNodeEntered(event: TransitNodeStepEvent): void {
  if (battleStore.isBattleActive || !adapter.hasHealthyTeam.value) return;
  const mode = event.isFly
    ? 'fly'
    : activeTransitMode.value ??
      (event.terrain === 'water'
        ? 'surf'
        : adapter.inventory.value.Bicicleta
          ? 'bike'
          : 'walk');

  const shouldFight = shouldTriggerTransitEncounter({
    mode,
    isSettlementNode: event.isSettlement,
    repelActive: (gameStore.state.repelSecs ?? 0) > 0,
    incenseActive: (gameStore.state.incenseSecs ?? 0) > 0,
    weather: mapStore.currentWeather,
    baseChanceOverride: kantoTuning.transitEncounterPct / 100
  });
  if (!shouldFight) return;

  const routeId = resolveCroquisNodeToMapRouteId(event.nodeId);
  if (!routeId) return;

  kantoBattleContext.value = 'transit';
  void mapStore.navigate(routeId, { surface: event.terrain === 'water' ? 'water' : 'grass' });
}
const kantoViewRef = ref<{
  openDebugModal: () => void;
  openInventoryModal: () => void;
  openRadarModal: () => void;
  toggleOverviewMap: () => void;
  isParked: boolean;
  stopHuntImmediate: () => void;
  stopHuntAndReturn: () => void;
  abortActiveTravel: () => void;
  cancelActiveTravelAndReturn: () => void;
  executePendingTravel: () => void;
  cancelPendingTravel: () => void;
  teleportToNode: (nodeId: string) => void;
} | null>(null);

function recoverFromWhiteoutIfNeeded(): void {
  const recoveryNodeId = adapter.handleWhiteoutIfNeeded();
  if (recoveryNodeId) {
    kantoViewRef.value?.stopHuntImmediate();
    kantoViewRef.value?.teleportToNode(recoveryNodeId);
  }
}

watch(
  () => battleStore.isBattleActive,
  (isActive, wasActive) => {
    if (wasActive && !isActive && !adapter.hasHealthyTeam.value) {
      recoverFromWhiteoutIfNeeded();
    }
  }
);

watch(
  () => adapter.hasHealthyTeam.value,
  (isHealthy) => {
    if (!isHealthy && !battleStore.isBattleActive) {
      recoverFromWhiteoutIfNeeded();
    }
  }
);

watch(kantoStopHuntSignal, () => {
  kantoViewRef.value?.stopHuntAndReturn();
});

watch(kantoCancelTravelSignal, () => {
  kantoViewRef.value?.cancelActiveTravelAndReturn();
});

watch(
  () => [
    kantoTuning.walkSpeedPx,
    kantoTuning.bikeSpeedPx,
    kantoTuning.surfSpeedPx,
    kantoTuning.flySpeedPx
  ] as const,
  ([walk, bike, surf, fly]) => {
    setTravelSpeedOverrides({ walk, bike, surf, fly });
  },
  { immediate: true }
);

onBeforeMount(() => {
  studioStore.setOfficialFillerMode('organic');
  if (studioStore.activeCanonicalPresetId !== 'kanto_official' || !studioStore.continentMap) {
    studioStore.loadCanonicalPreset('kanto_official');
  }
});

onMounted(() => {
  registerCroquisDebugBridge({
    openDebug: () => kantoViewRef.value?.openDebugModal(),
    openInventory: () => kantoViewRef.value?.openInventoryModal()
  });
});

onUnmounted(() => {
  clearCroquisDebugBridge();
});
</script>

<template>
  <div class="croquis-kanto-embed" :class="{ 'is-fullscreen-hud': !uiStore.useLegacyHud }">
    <KantoAdventureView
      ref="kantoViewRef"
      :adapter="adapter"
      :production-mode="true"
      :paused="battleStore.isBattleActive"
      @transit-node-entered="handleTransitNodeEntered"
      @request-pre-travel="handleRequestPreTravel"
    />
    <PreTravelModal
      :show="pendingPreTravel !== null"
      :destination-name="pendingPreTravel?.destinationName ?? ''"
      :leg-count="pendingPreTravel?.legCount ?? 0"
      :capabilities="{
        hasBike: adapter.inventory.value.Bicicleta,
        hasSurf: adapter.inventory.value.Surf,
        hasFly: adapter.inventory.value.Vuelo
      }"
      :allow-fly="Boolean(pendingPreTravel?.allowFly)"
      :repel-secs="gameStore.state.repelSecs ?? 0"
      :repel-owned-count="ownedRepelCount"
      @confirm="handleConfirmPreTravel"
      @cancel="handleCancelPreTravel"
    />
    <KantoMmoHudOverlay
      v-if="!uiStore.useLegacyHud"
      :is-map-overview-parked="Boolean(kantoViewRef?.isParked)"
      @toggle-overview-map="kantoViewRef?.toggleOverviewMap()"
      @open-radar="kantoViewRef?.openRadarModal()"
    />
    <KantoQuestLogHud v-else />
  </div>
</template>

<style scoped lang="scss">
.croquis-kanto-embed {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: clamp(560px, 78dvh, 840px);
  border-radius: 12px;

  /* Creates a containing block so Croquis's position:fixed HUD stays neatly inside the map frame */
  transform: Translatez(0);
  overflow: hidden;
  contain: layout paint;

  &.is-fullscreen-hud {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100dvh;
    border-radius: 0;
    z-index: 1;

    :deep(.adventure-viewport-zoom-controls) {
      top: auto;
      left: auto;
      right: 12px;
      bottom: 84px;
    }

    @media (width <= 640px) {
      :deep(.adventure-viewport-zoom-controls) {
        flex-direction: row;
        right: 118px;
        bottom: 12px;
        gap: 6px;
      }

      :deep(.adventure-location-hud) {
        bottom: 66px;
        left: 8px;
        right: 8px;
        width: auto;
        max-width: calc(100% - 16px);
        transform: none;
        padding: 8px 10px;
        gap: 6px;
      }

      :deep(.adventure-hud-identity) {
        width: 100%;
      }

      :deep(.adventure-hud-actions) {
        display: flex;
        flex-wrap: nowrap;
        overflow-x: auto;
        gap: 6px;
        width: 100%;
        padding-bottom: 2px;
        scrollbar-width: none;
      }

      :deep(.adventure-hud-actions > button) {
        flex: 0 0 auto;
        white-space: nowrap;
      }
    }
  }
}
</style>
