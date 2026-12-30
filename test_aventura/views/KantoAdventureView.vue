<script setup lang="ts">
import type { DisplayText } from '@francogp/auditor';
import { computed, ref } from 'vue';

import type { ChunkedMapViewportEngine } from '@/logic/map/canvasChunkedViewport';
import type {
  AdventureMapSelectionPayload,
  AdventureWorldGraph,
  TransitNodeStepEvent,
  WildHuntEncounterEvent
} from '@/types/world/continentAdventureTypes';
import type { AdventureQuestBeacon } from '@/types/world/poiMarkerTypes';
import type { KantoViewWorldRuntime } from '@/types/world/worldRuntimeTypes';
import CoreKantoAdventureView from '@/views/adventure/KantoAdventureView.vue';

import AdventureDebugModal from '../components/adventure/AdventureDebugModal.vue';
import AdventureInventoryModal from '../components/adventure/AdventureInventoryModal.vue';
import AdventureMapSelector from '../components/adventure/AdventureMapSelector.vue';
import {
  buildAdventureWorldGraph,
  resolveAdventureMapKey
} from '../logic/adventure/continentAdventureGraph.ts';
import { buildOfficialKantoZoneGrid } from '../logic/adventure/zoneGrid.ts';
import { ChunkedMapViewportEngine as StudioChunkedMapViewportEngine } from '../logic/map/canvasChunkedViewport.ts';
import { useRegionalContinentStudioStore } from '../stores/continentStudioStore.ts';
import {
  createSandboxAdventurePlayerAdapter,
  type AdventurePlayerAdapter
} from '../types/adventure/adventurePlayerAdapter.ts';

defineOptions({ inheritAttrs: false });

const props = defineProps<{
  readonly adapter?: AdventurePlayerAdapter;
}>();

const emit = defineEmits<{
  (e: 'wild-hunt-encounter', payload: WildHuntEncounterEvent): void;
  (e: 'transit-node-entered', payload: TransitNodeStepEvent): void;
  (e: 'steps-walked', stepCount: number): void;
  (e: 'territory-flag-click', routeId: string): void;
  (e: 'quest-beacon-click', beacon: AdventureQuestBeacon): void;
  (e: 'prewarm-ready'): void;
  (e: 'dock-pointer-down', event: PointerEvent): void;
}>();

const store = useRegionalContinentStudioStore();
const innerRef = ref<InstanceType<typeof CoreKantoAdventureView> | null>(null);

const sandboxAdapter = createSandboxAdventurePlayerAdapter({
  onFeedback: (msg) => {
    globalThis.console?.info('[KantoAdventureSandbox]', msg);
  }
});

const effectiveAdapter = computed<AdventurePlayerAdapter>(() => props.adapter ?? sandboxAdapter);

let cachedGraph: AdventureWorldGraph | null = null;
let cachedGraphKey = '';

const studioGraph = computed<AdventureWorldGraph | null>(() => {
  const continent = store.continentMap;
  if (!continent) {
    cachedGraph = null;
    cachedGraphKey = '';
    return null;
  }
  const mapKey = resolveAdventureMapKey({
    canonicalPresetId: store.activeCanonicalPresetId,
    seed: continent.seed,
    dimension: continent.width,
    projectName: store.projectName
  });
  const cacheSig = `${mapKey}:${store.fullRenderVersion}:${store.layerRenderVersion}`;
  if (cachedGraph && cachedGraphKey === cacheSig) {
    return cachedGraph;
  }
  cachedGraphKey = cacheSig;
  cachedGraph = buildAdventureWorldGraph({
    mapKey,
    continent,
    pois: store.pois,
    routes: store.routes,
    bridgeGrid: store.bridgeGrid,
    pathGrid: store.pathGrid,
    manualPathGrid: store.manualPathGrid,
    maritimeRockObstacles: store.maritimeRockObstacles,
    wilderness: store.wilderness,
    ledges: store.ledges,
    progressionObstacles: store.progressionObstacles,
    microVignettes: store.microVignettes,
    npcs: store.npcs
  });
  return cachedGraph;
});

const studioZoneGrid = computed(() =>
  store.activeCanonicalPresetId === 'kanto_official' ? buildOfficialKantoZoneGrid() : null
);

const studioMapTitle = computed<string>(() => {
  if (store.projectName.trim().length > 0) return store.projectName.toUpperCase();
  if (store.activeCanonicalPresetId === 'johto') return 'JOHTO';
  return 'KANTO';
});

async function handleSelectMap(payload: AdventureMapSelectionPayload): Promise<void> {
  if (payload.sourceKind === 'canonical_preset' && payload.presetId) {
    store.loadCanonicalPreset(payload.presetId);
    return;
  }
  if (payload.sourceKind === 'saved_profile' && payload.profileId) {
    await store.loadProject(payload.profileId);
    return;
  }
  if (payload.sourceKind === 'imported_json' && payload.jsonContent) {
    store.importProjectJson(payload.jsonContent);
  }
}

function ensureInitialized(): void {
  if (!store.continentMap && !store.isGenerating) {
    store.loadCanonicalPreset('kanto');
  }
}

const studioWorldRuntime = computed<KantoViewWorldRuntime>(() => ({
  worldSource: store,
  graph: studioGraph.value,
  zoneGrid: studioZoneGrid.value,
  mapTitle: studioMapTitle.value,
  canonicalPresetId: store.activeCanonicalPresetId,
  selectMap: handleSelectMap,
  ensureInitialized
}));

function createStudioViewportEngine(onImagesReady: () => void): ChunkedMapViewportEngine {
  return new StudioChunkedMapViewportEngine({ onImagesReady });
}

defineExpose({
  openDebugModal: () => innerRef.value?.openDebugModal(),
  openInventoryModal: () => innerRef.value?.openInventoryModal(),
  openRadarModal: () => innerRef.value?.openRadarModal(),
  toggleOverviewMap: () => innerRef.value?.toggleOverviewMap(),
  isParked: computed(() => innerRef.value?.isParked ?? true),
  stopHuntImmediate: () => innerRef.value?.stopHuntImmediate(),
  stopHuntAndReturn: () => innerRef.value?.stopHuntAndReturn(),
  abortActiveTravel: () => innerRef.value?.abortActiveTravel(),
  cancelActiveTravelAndReturn: () => innerRef.value?.cancelActiveTravelAndReturn(),
  teleportToNode: (nodeId: DisplayText) => innerRef.value?.teleportToNode(nodeId),
  planTravel: (targetNodeId: DisplayText) => innerRef.value?.planTravel(targetNodeId),
  planTravelToQuestBeacon: (beacon: AdventureQuestBeacon) =>
    innerRef.value?.planTravelToQuestBeacon(beacon)
});
</script>

<template>
  <CoreKantoAdventureView
    ref="innerRef"
    v-bind="$attrs"
    :adapter="effectiveAdapter"
    :world-runtime="studioWorldRuntime"
    :viewport-engine-factory="createStudioViewportEngine"
    @wild-hunt-encounter="emit('wild-hunt-encounter', $event)"
    @transit-node-entered="emit('transit-node-entered', $event)"
    @steps-walked="emit('steps-walked', $event)"
    @territory-flag-click="emit('territory-flag-click', $event)"
    @quest-beacon-click="emit('quest-beacon-click', $event)"
    @prewarm-ready="emit('prewarm-ready')"
    @dock-pointer-down="emit('dock-pointer-down', $event)"
  >
    <template #header-selector="{ disabled, selectMap }">
      <AdventureMapSelector :disabled="disabled" @select-map="selectMap" />
    </template>

    <template
      #sandbox-modals="{
        showInventory,
        showDebug,
        activeSkin,
        activeCompanion,
        playerInventory,
        badgeCount,
        keyItems,
        storyFlags,
        setSkin,
        setCompanion,
        updateInventory,
        setBadgeCount,
        toggleKeyItem,
        toggleStoryFlag,
        toggleInventory,
        toggleDebug,
        debugUnlockAll,
        debugGiveAllMos,
        debugTriggerSwarm,
        debugHardReset
      }"
    >
      <AdventureInventoryModal
        :show="showInventory"
        :active-skin="activeSkin"
        :active-companion="activeCompanion"
        :player-inventory="playerInventory"
        :badge-count="badgeCount"
        :key-items="keyItems"
        :story-flags="storyFlags"
        @update-skin="setSkin"
        @update-companion="setCompanion"
        @update-inventory="updateInventory"
        @update-badge-count="setBadgeCount"
        @toggle-key-item="toggleKeyItem"
        @toggle-story-flag="toggleStoryFlag"
        @close="toggleInventory"
      />

      <AdventureDebugModal
        :show="showDebug"
        @unlock-all="debugUnlockAll"
        @give-all-m-os="debugGiveAllMos"
        @trigger-swarm="debugTriggerSwarm"
        @hard-reset="debugHardReset"
        @close="toggleDebug"
      />
    </template>
  </CoreKantoAdventureView>
</template>
