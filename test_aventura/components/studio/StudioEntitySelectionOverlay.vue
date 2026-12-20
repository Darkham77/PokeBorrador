<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioEntitySelectionOverlay.vue
 *
 * 60 FPS PHOTOSHOP SELECTION BOUNDING BOX, DRAG GHOST & STAMP PREVIEW OVERLAY
 *
 * Renders in unified world pixel coordinates (`viewBox="0 0 widthPx heightPx"`):
 *   1. Crisp amber selection marquee + corner handles around any selected map entity.
 *   2. Live 60 FPS ghost rectangle while dragging an entity before pointerup commit.
 *   3. Live 60 FPS sprite ghost preview under the cursor when the Stamp (`S`) tool is active.
 */

import { computed } from 'vue';

import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import {
  getCanonicalAssetFlip,
  resolveCanonicalAssetUrl
} from '../../logic/map/canonicalAssetsRegistry.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { GridPoint2D } from '../../types/map/continentBrushTypes.ts';

const props = defineProps<{
  hoverTile: GridPoint2D | null;
  dragPreviewPos: GridPoint2D | null;
}>();

const store = useRegionalContinentStudioStore();

const selectionBox = computed(() => {
  const ent = store.selectedEntity;
  if (!ent) return null;
  const gx = props.dragPreviewPos ? props.dragPreviewPos.x : ent.x;
  const gy = props.dragPreviewPos ? props.dragPreviewPos.y : ent.y;
  const topY = ent.kind === 'tree' ? gy - Math.max(0, ent.height - 2) : gy;
  const boxH = ent.kind === 'tree' ? ent.height : ent.height;
  return {
    x: gx * CANVAS_TILE_SIZE,
    y: topY * CANVAS_TILE_SIZE,
    w: ent.width * CANVAS_TILE_SIZE,
    h: boxH * CANVAS_TILE_SIZE,
    label: `${ent.label} (${gx}, ${gy})`,
    isDragging: props.dragPreviewPos !== null
  };
});

const stampPreview = computed(() => {
  if (store.activeTool !== 'stamp' || !store.activeStampAsset || !props.hoverTile) return null;
  const spec = store.activeStampAsset;
  const url = resolveCanonicalAssetUrl(spec.filename);
  if (!url) return null;
  const gx = props.hoverTile.x;
  const gy = props.hoverTile.y;
  const topY = spec.stampKind === 'tree' ? gy - Math.max(0, spec.heightTiles - 2) : gy;
  const x = gx * CANVAS_TILE_SIZE;
  const y = topY * CANVAS_TILE_SIZE;
  const w = spec.widthTiles * CANVAS_TILE_SIZE;
  const h = spec.heightTiles * CANVAS_TILE_SIZE;
  const manifestFlip = getCanonicalAssetFlip(spec.filename);
  const effX = manifestFlip.flipX !== Boolean(spec.flipX);
  const effY = manifestFlip.flipY !== Boolean(spec.flipY);
  const rot = store.stampRotationDeg;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const transformParts: string[] = [];
  if (rot !== 0) {
    transformParts.push(`rotate(${rot} ${cx} ${cy})`);
  }
  if (effX || effY) {
    transformParts.push(
      `translate(${effX ? x * 2 + w : 0} ${effY ? y * 2 + h : 0}) scale(${effX ? -1 : 1} ${effY ? -1 : 1})`
    );
  }
  const transform = transformParts.length > 0 ? transformParts.join(' ') : undefined;
  return {
    url,
    x,
    y,
    w,
    h,
    rot,
    transform
  };
});
</script>

<template>
  <svg
    v-if="selectionBox || stampPreview"
    class="studio-selection-overlay"
    :viewBox="`0 0 ${store.widthPx} ${store.heightPx}`"
    :width="store.widthPx"
    :height="store.heightPx"
    aria-hidden="true"
  >
    <!-- Active Selected Entity Bounding Box -->
    <g v-if="selectionBox" :class="{ 'is-dragging': selectionBox.isDragging }">
      <rect
        :x="selectionBox.x"
        :y="selectionBox.y"
        :width="selectionBox.w"
        :height="selectionBox.h"
        rx="4"
        class="selection-rect"
      />
      <rect :x="selectionBox.x - 4" :y="selectionBox.y - 4" width="8" height="8" class="handle" />
      <rect
        :x="selectionBox.x + selectionBox.w - 4"
        :y="selectionBox.y - 4"
        width="8"
        height="8"
        class="handle"
      />
      <rect
        :x="selectionBox.x - 4"
        :y="selectionBox.y + selectionBox.h - 4"
        width="8"
        height="8"
        class="handle"
      />
      <rect
        :x="selectionBox.x + selectionBox.w - 4"
        :y="selectionBox.y + selectionBox.h - 4"
        width="8"
        height="8"
        class="handle"
      />
      <text :x="selectionBox.x" :y="Math.max(16, selectionBox.y - 8)" class="selection-label">
        {{ selectionBox.label }}
      </text>
    </g>

    <!-- Live Ghost Preview for Asset Stamper -->
    <g v-if="stampPreview" class="stamp-ghost-group">
      <rect
        :x="stampPreview.x"
        :y="stampPreview.y"
        :width="stampPreview.w"
        :height="stampPreview.h"
        rx="3"
        class="stamp-rect"
      />
      <image
        :href="stampPreview.url"
        :x="stampPreview.x"
        :y="stampPreview.y"
        :width="stampPreview.w"
        :height="stampPreview.h"
        :transform="stampPreview.transform"
        preserveAspectRatio="xMidYMax meet"
        class="stamp-image"
      />
      <text
        v-if="stampPreview.rot !== 0"
        :x="stampPreview.x"
        :y="Math.max(16, stampPreview.y - 6)"
        class="selection-label"
      >
        {{ stampPreview.rot }}°
      </text>
    </g>
  </svg>
</template>

<style scoped lang="scss">
.studio-selection-overlay {
  position: absolute;
  top: 0;
  left: 0;
  z-index: calc(var(--z-map-floor) + 8);
  pointer-events: none;
}

.selection-rect {
  fill: Rgb(245 158 11 / 14%);
  stroke: var(--amber);
  stroke-width: 2.5;
  stroke-dasharray: 6 3;
}

.is-dragging .selection-rect {
  fill: Rgb(16 185 129 / 22%);
  stroke: var(--emerald-400);
  stroke-dasharray: none;
}

.handle {
  fill: var(--white);
  stroke: var(--amber);
  stroke-width: 1.5;
}

.selection-label {
  font-size: var(--font-13);
  font-weight: $font-weight-bold;
  fill: var(--amber-300);
  paint-order: stroke;
  stroke: var(--dark);
  stroke-width: 4px;
}

.stamp-rect {
  fill: Rgb(16 185 129 / 16%);
  stroke: var(--emerald-400);
  stroke-width: 2;
  stroke-dasharray: 4 3;
}

.stamp-image {
  opacity: 0.78;
  image-rendering: pixelated;
}
</style>
