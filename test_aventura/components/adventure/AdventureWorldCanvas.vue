<script setup lang="ts">
import type { DisplayText } from '@francogp/auditor';
import { computed, ref } from 'vue';

import CoreAdventureWorldCanvas from '@/components/adventure/AdventureWorldCanvas.vue';
import type { HudCameraState } from '@/logic/adventure/hudOrbitPosition';
import type { DynamicGateObstacle } from '@/logic/adventure/routeGateObstacleResolver';
import type { ChunkedMapViewportEngine } from '@/logic/map/canvasChunkedViewport';
import type { BuildingInteractionEvent } from '@/types/world/continentAdventureTypes';
import type { AdventureQuestBeacon } from '@/types/world/poiMarkerTypes';

import { ChunkedMapViewportEngine as StudioChunkedMapViewportEngine } from '../../logic/map/canvasChunkedViewport.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';

defineOptions({ inheritAttrs: false });

const emit = defineEmits<{
  (e: 'select-poi', poiId: DisplayText): void;
  (e: 'building-interact', payload: BuildingInteractionEvent): void;
  (e: 'gate-obstacle-click', obstacle: DynamicGateObstacle): void;
  (e: 'quest-beacon-click', beacon: AdventureQuestBeacon): void;
  (e: 'territory-flag-click', routeId: string): void;
  (e: 'focus-player'): void;
  (e: 'user-pan-start'): void;
  (e: 'camera-change', state: HudCameraState): void;
  (e: 'prewarm-ready'): void;
}>();

const store = useRegionalContinentStudioStore();
const innerRef = ref<InstanceType<typeof CoreAdventureWorldCanvas> | null>(null);

const studioWorldSource = computed(() => store);

function createStudioViewportEngine(onImagesReady: () => void): ChunkedMapViewportEngine {
  return new StudioChunkedMapViewportEngine({ onImagesReady });
}

defineExpose({
  centerCameraOn: (worldX: number, worldY: number, animate?: boolean, targetZoom?: number | null) =>
    innerRef.value?.centerCameraOn(worldX, worldY, animate, targetZoom),
  followWorldPoint: (worldX: number, worldY: number) =>
    innerRef.value?.followWorldPoint(worldX, worldY),
  prewarmRoute: (worldPoints: readonly { readonly x: number; readonly y: number }[]) =>
    innerRef.value?.prewarmRoute(worldPoints),
  frameRoutePoints: (worldPoints: readonly { readonly x: number; readonly y: number }[]) =>
    innerRef.value?.frameRoutePoints(worldPoints),
  zoomIn: () => innerRef.value?.zoomIn(),
  zoomOut: () => innerRef.value?.zoomOut(),
  getCurrentZoom: () => innerRef.value?.getCurrentZoom() ?? 1
});
</script>

<template>
  <CoreAdventureWorldCanvas
    ref="innerRef"
    v-bind="$attrs"
    :world-source="studioWorldSource"
    :viewport-engine-factory="createStudioViewportEngine"
    @select-poi="emit('select-poi', $event)"
    @building-interact="emit('building-interact', $event)"
    @gate-obstacle-click="emit('gate-obstacle-click', $event)"
    @quest-beacon-click="emit('quest-beacon-click', $event)"
    @territory-flag-click="emit('territory-flag-click', $event)"
    @focus-player="emit('focus-player')"
    @user-pan-start="emit('user-pan-start')"
    @camera-change="emit('camera-change', $event)"
    @prewarm-ready="emit('prewarm-ready')"
  />
</template>
