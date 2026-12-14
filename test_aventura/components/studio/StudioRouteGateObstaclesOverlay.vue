<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioRouteGateObstaclesOverlay.vue
 *
 * INTERACTIVE DRAG-AND-DROP OVERLAY FOR ROUTE-GATE OBSTACLES IN CONTINENT STUDIO
 *
 * Renders every gated route's obstacle sprite at exact world tile coordinates and lets
 * the user drag-and-drop any Cut bush, Snorlax, boulder, guard, or whirlpool to an
 * exact integer tile `(x, y)` saved verbatim to `RouteEdge.gate.obstaclePosition`.
 */

import { computed, onDeactivated, onUnmounted, ref } from 'vue';

import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import {
  buildSpritesheetImgStyle,
  resolvePlayerSkinPreviewFrame
} from '../../logic/adventure/playerSpriteAnimator.ts';
import {
  isObstacleInsideStructure,
  resolveStudioRouteGateObstacles,
  type StudioGateObstacle
} from '../../logic/adventure/routeGateObstacleResolver.ts';
import { resolveCanonicalAssetUrl } from '../../logic/map/canonicalAssetsRegistry.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type {
  RouteGateObstaclePosition,
  RouteGateRule
} from '../../types/adventure/routeGateTypes.ts';
import type { GridPoint2D } from '../../types/map/continentBrushTypes.ts';

const HALF_TILE_PX = CANVAS_TILE_SIZE / 2;

const props = defineProps<{
  readonly resolveTileFromClient: (clientX: number, clientY: number) => GridPoint2D | null;
}>();

const store = useRegionalContinentStudioStore();

const draggingObstacle = ref<StudioGateObstacle | null>(null);
const dragPreviewTile = ref<GridPoint2D | null>(null);
let activePointerId: number | null = null;

const baseObstacles = computed(() =>
  resolveStudioRouteGateObstacles(store.routes, store.pois)
    .map((obs) => {
      const footOffset = obs.trainerSkinId || obs.prefabFile.startsWith('npc_') ? 8 : 0;
      const skinFrame = obs.trainerSkinId ? resolvePlayerSkinPreviewFrame(obs.trainerSkinId) : null;
      return {
        ...obs,
        footOffset,
        pixelX: obs.gridX * CANVAS_TILE_SIZE + HALF_TILE_PX,
        pixelY: obs.gridY * CANVAS_TILE_SIZE + HALF_TILE_PX - footOffset,
        spriteUrl: resolveCanonicalAssetUrl(obs.prefabFile) ?? '',
        skinSheetUrl: skinFrame?.sheetUrl ?? '',
        skinImgStyle: skinFrame ? buildSpritesheetImgStyle(skinFrame) : null
      };
    })
    .filter((obs) => obs.skinSheetUrl.length > 0 || obs.spriteUrl.length > 0)
);

const renderedObstacles = computed(() => {
  const dragging = draggingObstacle.value;
  const preview = dragPreviewTile.value;
  if (!dragging || !preview) {
    return baseObstacles.value.map((obs) => ({ ...obs, isDragging: false }));
  }
  return baseObstacles.value.map((obs) => {
    if (obs.id !== dragging.id) {
      return { ...obs, isDragging: false };
    }
    const gridX = preview.x;
    const gridY = preview.y;
    return {
      ...obs,
      gridX,
      gridY,
      pixelX: gridX * CANVAS_TILE_SIZE + HALF_TILE_PX,
      pixelY: gridY * CANVAS_TILE_SIZE + HALF_TILE_PX - obs.footOffset,
      isInsideStructure: isObstacleInsideStructure(gridX, gridY, store.pois),
      isDragging: true
    };
  });
});

function cleanupWindowListeners(): void {
  globalThis.removeEventListener('pointermove', onWindowPointerMove);
  globalThis.removeEventListener('pointerup', onWindowPointerUp);
  globalThis.removeEventListener('pointercancel', onWindowPointerCancel);
}

function onWindowPointerMove(e: PointerEvent): void {
  if (activePointerId === null || e.pointerId !== activePointerId) return;
  const tile = props.resolveTileFromClient(e.clientX, e.clientY);
  if (tile) {
    const prev = dragPreviewTile.value;
    if (prev && prev.x === tile.x && prev.y === tile.y) return;
    dragPreviewTile.value = tile;
  }
}

function buildUpdatedGateWithObstaclePosition(
  gate: RouteGateRule,
  nextPos: RouteGateObstaclePosition,
  extraObstacleIndex?: number
): RouteGateRule {
  if (extraObstacleIndex === undefined) {
    return { ...gate, obstaclePosition: nextPos };
  }
  const existing = gate.extraObstaclePositions ?? [];
  const nextExtras = existing.map((pos, idx) => (idx === extraObstacleIndex ? nextPos : pos));
  return { ...gate, extraObstaclePositions: nextExtras };
}

function onWindowPointerUp(e: PointerEvent): void {
  if (activePointerId === null || e.pointerId !== activePointerId) return;
  const dragged = draggingObstacle.value;
  const targetTile = props.resolveTileFromClient(e.clientX, e.clientY) ?? dragPreviewTile.value;

  cleanupWindowListeners();
  activePointerId = null;
  draggingObstacle.value = null;
  dragPreviewTile.value = null;

  if (!dragged || !targetTile) return;
  const nextPos = { x: targetTile.x, y: targetTile.y };

  if (dragged.targetKind === 'building' && dragged.poiId && dragged.buildingId) {
    const poi = store.pois.find((p) => p.id === dragged.poiId);
    const building = poi?.urbanLayout?.buildings.find((b) => b.id === dragged.buildingId);
    if (!building?.gate) return;
    store.updateBuildingGate(
      dragged.poiId,
      dragged.buildingId,
      buildUpdatedGateWithObstaclePosition(building.gate, nextPos, dragged.extraObstacleIndex)
    );
    return;
  }

  const edge = store.routes.find((r) => r.id === dragged.routeId);
  if (!edge?.gate) return;

  store.updateRouteGate(
    dragged.routeId,
    buildUpdatedGateWithObstaclePosition(edge.gate, nextPos, dragged.extraObstacleIndex)
  );
}

function onWindowPointerCancel(e: PointerEvent): void {
  if (activePointerId === null || e.pointerId !== activePointerId) return;
  cleanupWindowListeners();
  activePointerId = null;
  draggingObstacle.value = null;
  dragPreviewTile.value = null;
}

function handleObstaclePointerDown(e: PointerEvent, obs: StudioGateObstacle): void {
  if (e.button !== 0 && e.pointerType !== 'touch') return;
  e.stopPropagation();
  e.preventDefault();

  activePointerId = e.pointerId;
  draggingObstacle.value = obs;
  dragPreviewTile.value = { x: obs.gridX, y: obs.gridY };

  globalThis.addEventListener('pointermove', onWindowPointerMove);
  globalThis.addEventListener('pointerup', onWindowPointerUp);
  globalThis.addEventListener('pointercancel', onWindowPointerCancel);
}

onDeactivated(() => {
  cleanupWindowListeners();
  activePointerId = null;
  draggingObstacle.value = null;
  dragPreviewTile.value = null;
});

onUnmounted(() => {
  cleanupWindowListeners();
});
</script>

<template>
  <div
    v-if="renderedObstacles.length > 0"
    id="studio-gate-obstacles-overlay"
    class="studio-gate-obstacles-layer"
    :style="{
      width: `${store.widthPx}px`,
      height: `${store.heightPx}px`
    }"
  >
    <button
      v-for="obs in renderedObstacles"
      :id="
        obs.extraObstacleIndex !== undefined
          ? `studio-gate-obstacle-${obs.routeId}__extra_${obs.extraObstacleIndex}`
          : `studio-gate-obstacle-${obs.routeId}`
      "
      :key="obs.id"
      type="button"
      class="studio-gate-obstacle-btn"
      :class="{
        'studio-gate-obstacle-btn--indoor': obs.isInsideStructure,
        'is-dragging': obs.isDragging,
        'is-manual': obs.isManual
      }"
      :style="{ left: `${obs.pixelX}px`, top: `${obs.pixelY}px` }"
      :title="`Arrastra para mover · ${obs.routeName} (${obs.gridX}, ${obs.gridY}) · ${obs.label}`"
      :aria-label="`Obstáculo de ${obs.routeName} en (${obs.gridX}, ${obs.gridY})`"
      @pointerdown="handleObstaclePointerDown($event, obs)"
    >
      <span
        v-if="obs.skinImgStyle"
        class="studio-gate-trainer-box"
        :style="{ height: `${obs.sizePx}px` }"
      >
        <img
          :src="obs.skinSheetUrl"
          :style="obs.skinImgStyle"
          :alt="obs.label"
          class="studio-gate-trainer-sheet"
          width="144"
          height="192"
          decoding="async"
          draggable="false"
        />
      </span>
      <img
        v-else
        :src="obs.spriteUrl"
        :alt="obs.label"
        class="studio-gate-obstacle-img"
        :style="{ height: `${obs.sizePx}px` }"
        :width="obs.sizePx"
        :height="obs.sizePx"
        decoding="async"
        draggable="false"
      />
      <span v-if="obs.isDragging" class="studio-gate-coord-pill">
        {{ obs.gridX }}, {{ obs.gridY }}
      </span>
    </button>
  </div>
</template>

<style scoped lang="scss">
.studio-gate-obstacles-layer {
  position: absolute;
  z-index: calc(var(--z-map-floor) - 3);
  inset: 0;
  pointer-events: none;
}

.studio-gate-obstacle-btn {
  position: absolute;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  padding: 0;
  border: 2px solid transparent;
  border-radius: $radius-sm;
  background: transparent;
  transform: Translate(-50%, -50%);
  cursor: grab;
  pointer-events: auto;

  &:hover {
    background: Rgb(251 191 36 / 18%);
    border-color: var(--amber-300);
  }

  &.is-manual {
    border-color: Rgb(56 189 248 / 75%);
  }

  &--indoor {
    width: 54px;
    height: 54px;
    border: 2px solid Rgb(186 230 253 / 95%);
    border-radius: $radius-full;
    background: Radial-Gradient(circle at 35% 30%, Rgb(56 189 248 / 90%), Rgb(29 78 216 / 92%));
    box-shadow: var(--shadow-card);
  }

  &.is-dragging {
    z-index: calc(var(--z-map-floor) - 1);
    background: Rgb(251 191 36 / 28%);
    border-color: var(--amber);
    cursor: grabbing;
  }
}

.studio-gate-obstacle-img {
  display: block;
  width: auto;
  height: 32px;
  object-fit: contain;
  image-rendering: pixelated;
  filter: Drop-Shadow(0 2px 3px Rgb(0 0 0 / 60%));
}

.studio-gate-trainer-box {
  position: relative;
  display: block;
  width: 32px;
  height: 48px;
  overflow: hidden;
  filter: Drop-Shadow(0 2px 3px Rgb(0 0 0 / 60%));
}

.studio-gate-trainer-sheet {
  position: absolute;
  top: 0;
  left: 0;
  max-width: none;
  max-height: none;
  image-rendering: pixelated;
  pointer-events: none;
}

.studio-gate-coord-pill {
  position: absolute;
  top: -18px;
  left: 50%;
  padding: 1px $spacing-2xs;
  border: 1px solid var(--amber);
  border-radius: $radius-sm;
  background: var(--slate-950);
  color: var(--amber-300);
  font-family: monospace;
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  transform: Translatex(-50%);
  white-space: nowrap;
  pointer-events: none;
}
</style>
