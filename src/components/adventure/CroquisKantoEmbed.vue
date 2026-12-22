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
import { useCroquisProductionAdapter } from '@/composables/adventure/useCroquisProductionAdapter';
import {
  clearCroquisDebugBridge,
  kantoStopHuntSignal,
  registerCroquisDebugBridge
} from '@/logic/adventure/croquisDebugBridge';
import { useBattleStore } from '@/stores/battle/battle';
import { useUIStore } from '@/stores/ui';

import { useRegionalContinentStudioStore } from '../../../test_aventura/stores/continentStudioStore.ts';

import '../../../test_aventura/styles/animations.scss';
import KantoAdventureView from '../../../test_aventura/views/KantoAdventureView.vue';

const studioStore = useRegionalContinentStudioStore();
const battleStore = useBattleStore();
const uiStore = useUIStore();
const adapter = useCroquisProductionAdapter();
const kantoViewRef = ref<{
  openDebugModal: () => void;
  openInventoryModal: () => void;
  stopHuntImmediate: () => void;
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
  kantoViewRef.value?.stopHuntImmediate();
});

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
    />
    <KantoMmoHudOverlay v-if="!uiStore.useLegacyHud" />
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
    height: 100dvh;
    border-radius: 0;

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
