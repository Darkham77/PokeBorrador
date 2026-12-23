<script setup lang="ts">
/**
 * src/views/adventure/CroquisKantoEmbed.vue
 *
 * Mounts the EXACT real Croquis Kanto (`test_aventura/views/KantoAdventureView.vue`)
 * locked to `kanto_official` in `'organic'` mode with `productionMode` enabled so
 * sandbox chrome (red header, map selector, Equipo cheats, floating bug button) is
 * hidden from players and exposed inside the global DEBUG panel instead.
 */

import { onBeforeMount, onMounted, onUnmounted, ref, watch } from 'vue';

import DungeonGauntletModal from '@/components/adventure/DungeonGauntletModal.vue';
import KantoMmoHudOverlay from '@/components/adventure/KantoMmoHudOverlay.vue';
import KantoQuestLogHud from '@/components/adventure/KantoQuestLogHud.vue';
import PreTravelModal from '@/components/adventure/PreTravelModal.vue';
import { useCroquisProductionAdapter } from '@/composables/adventure/useCroquisProductionAdapter';
import { resolveCroquisNodeToMapRouteId } from '@/data/world/adventureNodeMap';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import { STATIC_OVERWORLD_ENCOUNTERS } from '@/data/world/staticEncounters';
import {
  activeStaticEncounterId,
  clearCroquisDebugBridge,
  kantoBattleContext,
  kantoBattleSurface,
  kantoCancelTravelSignal,
  kantoStopHuntSignal,
  kantoTuning,
  registerCroquisDebugBridge
} from '@/logic/adventure/croquisDebugBridge';
import { QUEST_IDS_BY_STATIC_ENCOUNTER_ID } from '@/logic/adventure/kantoQuestEngine';
import { emitKantoQuestToast } from '@/logic/adventure/kantoQuestEvents';
import {
  shouldTriggerTransitEncounter,
  type TravelTransportMode
} from '@/logic/adventure/transitEncounterEngine';
import { devolveForLevel } from '@/logic/evolution/evolutionLogic';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { useBattleStore } from '@/stores/battle/battle';
import { useGameStore } from '@/stores/game';
import { useGauntletStore } from '@/stores/gauntlet';
import { useMapStore } from '@/stores/map';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';
import { EMPTY_KANTO_PROGRESS } from '@/types/world/adventure';
import KantoMmoViewModal from '@/views/adventure/KantoMmoViewModal.vue';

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
const gauntletStore = useGauntletStore();
const mapStore = useMapStore();
const modalStore = useModalStore();
const uiStore = useUIStore();
const adapter = useCroquisProductionAdapter();

const isGauntletBattleInFlight = ref(false);
const lastGauntletWinner = ref<'player' | 'enemy' | 'tie' | null>(null);
const lastStaticEncounterWinner = ref<'player' | 'enemy' | 'tie' | null>(null);
const lastStaticEncounterCaptured = ref(false);

async function handleStartGauntletFloor(): Promise<void> {
  const def = gauntletStore.activeDefinition;
  const floor = gauntletStore.currentFloor;
  if (!def || !floor || battleStore.isBattleActive) return;
  if (!adapter.hasHealthyTeam.value) {
    uiStore.notify('Necesitás al menos 1 Pokémon sano para enfrentar este piso.', '🏥');
    return;
  }

  const enemyTeam: Pokemon[] = [];
  for (const spec of floor.team) {
    const resolvedSpecies = devolveForLevel(spec.speciesId, spec.level);
    const mon = makePokemon(resolvedSpecies, spec.level);
    if (mon) enemyTeam.push(mon);
  }
  const lead = enemyTeam[0];
  if (!lead) return;

  gauntletStore.closeModal();
  kantoBattleSurface.value = 'grass';
  isGauntletBattleInFlight.value = true;
  lastGauntletWinner.value = null;

  if (floor.kind === 'wild_boss') {
    await battleStore.startBattle(lead, {
      isTrainer: false,
      isGauntlet: true,
      uncatchable: Boolean(floor.uncatchable),
      cannotEscape: true,
      wasSearching: false,
      locationId: def.battleLocationId
    });
    return;
  }

  await battleStore.startBattle(lead, {
    isTrainer: true,
    isGauntlet: true,
    cannotEscape: true,
    wasSearching: false,
    trainerName: floor.trainerName,
    trainerSprite: floor.spriteId,
    trainerQuote: floor.quote,
    enemyTeam,
    locationId: def.battleLocationId
  });
}

const REPEL_DURATION_SECS = 300;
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
      gameStore.state.repelSecs = (gameStore.state.repelSecs ?? 0) + REPEL_DURATION_SECS;
      gameStore.scheduleSave();
    }
  }
  pendingPreTravel.value = null;
  kantoViewRef.value?.executePendingTravel(payload.mode);
}

function handleCancelPreTravel(): void {
  pendingPreTravel.value = null;
  kantoViewRef.value?.cancelPendingTravel();
}

function handleTransitNodeEntered(event: TransitNodeStepEvent): void {
  if (battleStore.isBattleActive || !adapter.hasHealthyTeam.value) return;
  const mode = event.isFly
    ? 'fly'
    : (activeTransitMode.value ??
      (event.terrain === 'water' ? 'surf' : adapter.inventory.value.Bicicleta ? 'bike' : 'walk'));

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
  const surface = event.terrain === 'water' ? 'water' : 'grass';
  kantoBattleSurface.value = surface;
  void mapStore.navigate(routeId, { surface });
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
  executePendingTravel: (preferredMode?: TravelTransportMode) => void;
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
  () => battleStore.state?.winnerResult,
  (winner) => {
    if (isGauntletBattleInFlight.value && winner) {
      lastGauntletWinner.value = winner;
    }
    if (activeStaticEncounterId.value && winner) {
      lastStaticEncounterWinner.value = winner;
    }
  }
);

watch(
  () => Boolean(battleStore.state?.enemy?.caught),
  (caught) => {
    if (activeStaticEncounterId.value && caught) {
      lastStaticEncounterCaptured.value = true;
    }
  }
);

watch(
  () => battleStore.isBattleActive,
  (isActive, wasActive) => {
    if (wasActive && !isActive) {
      if (isGauntletBattleInFlight.value) {
        const didWin = lastGauntletWinner.value === 'player' && adapter.hasHealthyTeam.value;
        isGauntletBattleInFlight.value = false;
        lastGauntletWinner.value = null;
        if (didWin) {
          gauntletStore.markFloorWon();
          return;
        }
        gauntletStore.markRunExited('defeated');
      }
      if (activeStaticEncounterId.value) {
        const encounterId = activeStaticEncounterId.value;
        const didClear =
          (lastStaticEncounterWinner.value === 'player' || lastStaticEncounterCaptured.value) &&
          adapter.hasHealthyTeam.value;
        activeStaticEncounterId.value = null;
        lastStaticEncounterWinner.value = null;
        lastStaticEncounterCaptured.value = false;
        if (didClear) {
          const cur = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
          const nextCleared = [...new Set([...(cur.clearedStaticEncounters ?? []), encounterId])];
          const linkedQuestIds = QUEST_IDS_BY_STATIC_ENCOUNTER_ID[encounterId];
          const nextCompletedQuests = [...new Set([...cur.completedQuests, ...linkedQuestIds])];
          const nextActiveQuests = cur.activeQuests.filter((id) => !linkedQuestIds.includes(id));
          gameStore.state.kantoProgress = {
            ...cur,
            completedQuests: nextCompletedQuests,
            activeQuests: nextActiveQuests,
            clearedStaticEncounters: nextCleared
          };
          gameStore.scheduleSave();
          const firstQuestId = linkedQuestIds[0];
          if (firstQuestId) {
            const quest = KANTO_QUESTS[firstQuestId];
            emitKantoQuestToast(
              'quest_completed',
              `¡Misión completada: ${quest.title}!`,
              quest.giverLabel,
              firstQuestId
            );
          }
          const def = STATIC_OVERWORLD_ENCOUNTERS[encounterId];
          uiStore.notify(
            `¡Despertaste y superaste a ${def.name}! El camino quedó despejado.`,
            '🎵'
          );
        }
      }
      if (!adapter.hasHealthyTeam.value) {
        recoverFromWhiteoutIfNeeded();
      }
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
  () =>
    [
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
      :paused="battleStore.isBattleActive || modalStore.isOpen('Fishing')"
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
    >
      <template #view-modal="{ viewId, close }">
        <KantoMmoViewModal :view-id="viewId" @close="close" />
      </template>
    </KantoMmoHudOverlay>
    <KantoQuestLogHud v-else />
    <DungeonGauntletModal @start-floor="handleStartGauntletFloor" />
  </div>
</template>

<style scoped lang="scss">
.croquis-kanto-embed {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: clamp(560px, 78dvh, 840px);
  border-radius: $radius-xl;

  /* Creates a containing block so Croquis's position:fixed HUD stays neatly inside the map frame */
  transform: Translatez(0);
  overflow: hidden;
  contain: layout paint;

  &.is-fullscreen-hud {
    position: fixed;
    z-index: calc(var(--z-base) + 1);
    width: 100%;
    height: 100dvh;
    border-radius: 0;
    inset: 0;

    :deep(.adventure-viewport-zoom-controls) {
      inset: auto 12px 84px auto;
    }

    @media (width <= 640px) {
      :deep(.adventure-viewport-zoom-controls) {
        right: 118px;
        bottom: 12px;
        flex-direction: row;
        gap: $spacing-sm-alt;
      }

      :deep(.adventure-location-hud) {
        right: 8px;
        bottom: 66px;
        left: 8px;
        gap: $spacing-sm-alt;
        width: auto;
        max-width: calc(100% - 16px);
        padding: 8px 10px;
        transform: none;
      }

      :deep(.adventure-hud-identity) {
        width: 100%;
      }

      :deep(.adventure-hud-actions) {
        display: flex;
        flex-wrap: nowrap;
        gap: $spacing-sm-alt;
        width: 100%;
        overflow-x: auto;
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
