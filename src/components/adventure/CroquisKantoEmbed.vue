<script setup lang="ts">
/**
 * src/components/adventure/CroquisKantoEmbed.vue
 *
 * Mounts the EXACT real Croquis Kanto (`test_aventura/views/KantoAdventureView.vue`)
 * locked to `kanto_official` in `'organic'` mode with `productionMode` enabled so
 * sandbox chrome (red header, map selector, Equipo cheats, floating bug button) is
 * hidden from players and exposed inside the global DEBUG panel instead.
 */

import { onBeforeMount, onMounted, onUnmounted, ref } from 'vue';

import KantoQuestLogHud from '@/components/adventure/KantoQuestLogHud.vue';
import { useCroquisProductionAdapter } from '@/composables/adventure/useCroquisProductionAdapter';
import {
  clearCroquisDebugBridge,
  registerCroquisDebugBridge
} from '@/logic/adventure/croquisDebugBridge';

import { useRegionalContinentStudioStore } from '../../../test_aventura/stores/continentStudioStore.ts';

import '../../../test_aventura/styles/animations.scss';
import KantoAdventureView from '../../../test_aventura/views/KantoAdventureView.vue';

const studioStore = useRegionalContinentStudioStore();
const adapter = useCroquisProductionAdapter();
const kantoViewRef = ref<{
  openDebugModal: () => void;
  openInventoryModal: () => void;
} | null>(null);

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
  <div class="croquis-kanto-embed">
    <KantoAdventureView ref="kantoViewRef" :adapter="adapter" :production-mode="true" />
    <KantoQuestLogHud />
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
}
</style>
