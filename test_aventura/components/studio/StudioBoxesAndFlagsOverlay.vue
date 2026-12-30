<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioBoxesAndFlagsOverlay.vue
 *
 * INTERACTIVE PARCEL BOXES & DECIMAL TERRITORY FLAGPIN EDITOR OVERLAY
 *
 * Replaces the legacy `KantoBoxesFlagsEditorView.vue` with a unified multi-region
 * layer synchronized inside `Continent Studio`'s 32px world coordinate stage:
 *   - Drag-move and 4-corner resize (`nw`, `ne`, `sw`, `se`, minimum `2x2` integer tiles)
 *     across POI `parcelBoxes` (syncing `POINode.parcelBox`) and Route `parcelBoxes`.
 *   - Drag decimal `TerritoryFlagEntry` pins with sub-tile precision.
 *   - Undo/Redo commits execute once on `pointerup` with smooth 60 FPS live preview.
 */

import type { DisplayText } from '@francogp/auditor';
import { computed, onUnmounted, ref, type CSSProperties } from 'vue';

import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import {
  resolvePoiParcelBoxes,
  resolvePoiTerritoryFlagTargetId
} from '../../logic/map/continentEntityEditorEngine.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { ParcelBoxRect, RouteWaypoint } from '../../types/map/poiTypes.ts';
import type { TerritoryFlagTargetKind } from '../../types/map/studioEditorTypes.ts';

const props = defineProps<{
  resolveFloatTile: (clientX: number, clientY: number) => RouteWaypoint | null;
}>();

const store = useRegionalContinentStudioStore();

const BOX_RESIZE_CORNERS = ['nw', 'ne', 'sw', 'se'] as const;
type BoxResizeCorner = (typeof BOX_RESIZE_CORNERS)[number];

const MIN_BOX_SIDE_TILES = 2 as const;

interface RenderedEditableBox {
  readonly kind: TerritoryFlagTargetKind;
  readonly ownerId: DisplayText;
  readonly label: DisplayText;
  readonly boxIndex: number;
  readonly box: ParcelBoxRect;
}

type ActiveBoxDrag =
  | {
      readonly pointerId: number;
      readonly mode: 'move';
      readonly kind: TerritoryFlagTargetKind;
      readonly ownerId: DisplayText;
      readonly boxIndex: number;
      readonly originTileX: number;
      readonly originTileY: number;
      readonly startBox: ParcelBoxRect;
      readonly allBoxes: readonly ParcelBoxRect[];
    }
  | {
      readonly pointerId: number;
      readonly mode: 'resize';
      readonly corner: BoxResizeCorner;
      readonly kind: TerritoryFlagTargetKind;
      readonly ownerId: DisplayText;
      readonly boxIndex: number;
      readonly startBox: ParcelBoxRect;
      readonly allBoxes: readonly ParcelBoxRect[];
    };

interface ActiveFlagDrag {
  readonly pointerId: number;
  readonly targetKind: TerritoryFlagTargetKind;
  readonly targetId: DisplayText;
  readonly startTile: RouteWaypoint;
}

const activeBoxDrag = ref<ActiveBoxDrag | null>(null);
const previewBoxRect = ref<ParcelBoxRect | null>(null);
const activeFlagDrag = ref<ActiveFlagDrag | null>(null);
const previewFlagTile = ref<RouteWaypoint | null>(null);

function getPoiEditableBoxes(poiId: string): readonly ParcelBoxRect[] {
  const poi = store.pois.find((p) => p.id === poiId);
  return poi ? resolvePoiParcelBoxes(poi) : [];
}

const editableBoxes = computed<readonly RenderedEditableBox[]>(() => {
  const list: RenderedEditableBox[] = [];
  for (const poi of store.pois) {
    const boxes = resolvePoiParcelBoxes(poi);
    for (let idx = 0; idx < boxes.length; idx += 1) {
      list.push({
        kind: 'poi',
        ownerId: poi.id,
        label: poi.name,
        boxIndex: idx,
        box: boxes[idx]!
      });
    }
  }
  for (const edge of store.routes) {
    const boxes = edge.parcelBoxes ?? [];
    for (let idx = 0; idx < boxes.length; idx += 1) {
      list.push({
        kind: 'route',
        ownerId: edge.id,
        label: edge.name ?? edge.id,
        boxIndex: idx,
        box: boxes[idx]!
      });
    }
  }
  return list;
});

function getEffectiveBox(item: RenderedEditableBox): ParcelBoxRect {
  const cur = activeBoxDrag.value;
  if (
    cur &&
    previewBoxRect.value &&
    cur.kind === item.kind &&
    cur.ownerId === item.ownerId &&
    cur.boxIndex === item.boxIndex
  ) {
    return previewBoxRect.value;
  }
  return item.box;
}

function getBoxStyle(item: RenderedEditableBox): CSSProperties {
  const box = getEffectiveBox(item);
  return {
    left: `${box.x * CANVAS_TILE_SIZE}px`,
    top: `${box.y * CANVAS_TILE_SIZE}px`,
    width: `${box.w * CANVAS_TILE_SIZE}px`,
    height: `${box.h * CANVAS_TILE_SIZE}px`
  };
}

function isBoxSelected(item: RenderedEditableBox): boolean {
  if (item.kind === 'poi') return store.selectedPOIId === item.ownerId;
  return store.selectedRouteId === item.ownerId;
}

function clampBoxMove(
  startBox: ParcelBoxRect,
  dx: number,
  dy: number,
  worldW: number,
  worldH: number
): ParcelBoxRect {
  const maxX = Math.max(0, worldW - startBox.w);
  const maxY = Math.max(0, worldH - startBox.h);
  return {
    x: Math.max(0, Math.min(maxX, Math.round(startBox.x + dx))),
    y: Math.max(0, Math.min(maxY, Math.round(startBox.y + dy))),
    w: startBox.w,
    h: startBox.h
  };
}

function clampBoxResize(
  startBox: ParcelBoxRect,
  corner: BoxResizeCorner,
  pointerX: number,
  pointerY: number,
  worldW: number,
  worldH: number
): ParcelBoxRect {
  const right = startBox.x + startBox.w;
  const bottom = startBox.y + startBox.h;
  let x1 = startBox.x;
  let y1 = startBox.y;
  let x2 = right;
  let y2 = bottom;

  const snapX = Math.max(0, Math.min(worldW, Math.round(pointerX)));
  const snapY = Math.max(0, Math.min(worldH, Math.round(pointerY)));

  if (corner === 'nw' || corner === 'sw') {
    x1 = Math.min(snapX, x2 - MIN_BOX_SIDE_TILES);
  } else {
    x2 = Math.max(snapX, x1 + MIN_BOX_SIDE_TILES);
  }

  if (corner === 'nw' || corner === 'ne') {
    y1 = Math.min(snapY, y2 - MIN_BOX_SIDE_TILES);
  } else {
    y2 = Math.max(snapY, y1 + MIN_BOX_SIDE_TILES);
  }

  return {
    x: x1,
    y: y1,
    w: Math.max(MIN_BOX_SIDE_TILES, x2 - x1),
    h: Math.max(MIN_BOX_SIDE_TILES, y2 - y1)
  };
}

function detachBoxDragListeners(): void {
  globalThis.removeEventListener('pointermove', onBoxDragMove);
  globalThis.removeEventListener('pointerup', onBoxDragEnd);
  globalThis.removeEventListener('pointercancel', onBoxDragCancel);
}

function onBoxDragMove(e: PointerEvent): void {
  const cur = activeBoxDrag.value;
  const cont = store.continentMap;
  if (!cur || !cont || e.pointerId !== cur.pointerId) return;
  const pt = props.resolveFloatTile(e.clientX, e.clientY);
  if (!pt) return;

  if (cur.mode === 'move') {
    previewBoxRect.value = clampBoxMove(
      cur.startBox,
      pt.x - cur.originTileX,
      pt.y - cur.originTileY,
      cont.width,
      cont.height
    );
  } else {
    previewBoxRect.value = clampBoxResize(
      cur.startBox,
      cur.corner,
      pt.x,
      pt.y,
      cont.width,
      cont.height
    );
  }
}

function onBoxDragEnd(e: PointerEvent): void {
  const cur = activeBoxDrag.value;
  const finalRect = previewBoxRect.value;
  if (!cur || e.pointerId !== cur.pointerId) return;
  activeBoxDrag.value = null;
  previewBoxRect.value = null;
  detachBoxDragListeners();

  if (
    !finalRect ||
    (finalRect.x === cur.startBox.x &&
      finalRect.y === cur.startBox.y &&
      finalRect.w === cur.startBox.w &&
      finalRect.h === cur.startBox.h)
  ) {
    return;
  }

  const nextBoxes = cur.allBoxes.map((b, idx) => (idx === cur.boxIndex ? finalRect : b));
  if (cur.kind === 'poi') {
    store.updatePoiParcelBoxes(cur.ownerId, nextBoxes, nextBoxes[0]);
  } else {
    store.updateRouteParcelBoxes(cur.ownerId, nextBoxes);
  }
}

function onBoxDragCancel(): void {
  activeBoxDrag.value = null;
  previewBoxRect.value = null;
  detachBoxDragListeners();
}

function handleBoxPointerDown(item: RenderedEditableBox, e: PointerEvent): void {
  if (e.button !== 0) return;
  e.stopPropagation();
  const pt = props.resolveFloatTile(e.clientX, e.clientY);
  if (!pt) return;

  if (item.kind === 'poi') {
    store.selectPOI(item.ownerId);
  } else {
    store.selectRoute(item.ownerId);
  }

  const allBoxes =
    item.kind === 'poi'
      ? getPoiEditableBoxes(item.ownerId)
      : (store.routes.find((r) => r.id === item.ownerId)?.parcelBoxes ?? []);

  activeBoxDrag.value = {
    pointerId: e.pointerId,
    mode: 'move',
    kind: item.kind,
    ownerId: item.ownerId,
    boxIndex: item.boxIndex,
    originTileX: pt.x,
    originTileY: pt.y,
    startBox: item.box,
    allBoxes
  };
  previewBoxRect.value = item.box;
  globalThis.addEventListener('pointermove', onBoxDragMove);
  globalThis.addEventListener('pointerup', onBoxDragEnd);
  globalThis.addEventListener('pointercancel', onBoxDragCancel);
}

function handleResizePointerDown(
  item: RenderedEditableBox,
  corner: BoxResizeCorner,
  e: PointerEvent
): void {
  if (e.button !== 0) return;
  e.stopPropagation();

  if (item.kind === 'poi') {
    store.selectPOI(item.ownerId);
  } else {
    store.selectRoute(item.ownerId);
  }

  const allBoxes =
    item.kind === 'poi'
      ? getPoiEditableBoxes(item.ownerId)
      : (store.routes.find((r) => r.id === item.ownerId)?.parcelBoxes ?? []);

  activeBoxDrag.value = {
    pointerId: e.pointerId,
    mode: 'resize',
    corner,
    kind: item.kind,
    ownerId: item.ownerId,
    boxIndex: item.boxIndex,
    startBox: item.box,
    allBoxes
  };
  previewBoxRect.value = item.box;
  globalThis.addEventListener('pointermove', onBoxDragMove);
  globalThis.addEventListener('pointerup', onBoxDragEnd);
  globalThis.addEventListener('pointercancel', onBoxDragCancel);
}

function detachFlagDragListeners(): void {
  globalThis.removeEventListener('pointermove', onFlagDragMove);
  globalThis.removeEventListener('pointerup', onFlagDragEnd);
  globalThis.removeEventListener('pointercancel', onFlagDragCancel);
}

function onFlagDragMove(e: PointerEvent): void {
  const cur = activeFlagDrag.value;
  if (!cur || e.pointerId !== cur.pointerId) return;
  const pt = props.resolveFloatTile(e.clientX, e.clientY);
  if (pt) {
    previewFlagTile.value = pt;
  }
}

function onFlagDragEnd(e: PointerEvent): void {
  const cur = activeFlagDrag.value;
  const finalTile = previewFlagTile.value;
  if (!cur || e.pointerId !== cur.pointerId) return;
  activeFlagDrag.value = null;
  previewFlagTile.value = null;
  detachFlagDragListeners();
  if (!finalTile || (finalTile.x === cur.startTile.x && finalTile.y === cur.startTile.y)) {
    return;
  }
  store.upsertTerritoryFlag(cur.targetKind, cur.targetId, finalTile);
}

function onFlagDragCancel(): void {
  activeFlagDrag.value = null;
  previewFlagTile.value = null;
  detachFlagDragListeners();
}

function selectOwnerForFlag(targetKind: TerritoryFlagTargetKind, targetId: DisplayText): void {
  if (targetKind === 'route') {
    store.selectRoute(targetId);
    return;
  }
  const directPoi = store.pois.find((p) => p.id === targetId);
  if (directPoi) {
    store.selectPOI(directPoi.id);
    return;
  }
  const pairedPoi = store.pois.find((p) => resolvePoiTerritoryFlagTargetId(p) === targetId);
  if (pairedPoi) {
    store.selectPOI(pairedPoi.id);
  }
}

function handleFlagPointerDown(
  targetKind: TerritoryFlagTargetKind,
  targetId: DisplayText,
  tile: RouteWaypoint,
  e: PointerEvent
): void {
  if (e.button !== 0) return;
  e.stopPropagation();
  selectOwnerForFlag(targetKind, targetId);

  activeFlagDrag.value = {
    pointerId: e.pointerId,
    targetKind,
    targetId,
    startTile: tile
  };
  previewFlagTile.value = tile;
  globalThis.addEventListener('pointermove', onFlagDragMove);
  globalThis.addEventListener('pointerup', onFlagDragEnd);
  globalThis.addEventListener('pointercancel', onFlagDragCancel);
}

function getFlagStyle(
  targetKind: TerritoryFlagTargetKind,
  targetId: DisplayText,
  tile: RouteWaypoint
): CSSProperties {
  const cur = activeFlagDrag.value;
  const eff =
    cur && previewFlagTile.value && cur.targetKind === targetKind && cur.targetId === targetId
      ? previewFlagTile.value
      : tile;
  return {
    left: `${eff.x * CANVAS_TILE_SIZE}px`,
    top: `${eff.y * CANVAS_TILE_SIZE}px`
  };
}

onUnmounted(() => {
  detachBoxDragListeners();
  detachFlagDragListeners();
});
</script>

<template>
  <div class="studio-boxes-flags-overlay">
    <div
      v-for="item in editableBoxes"
      :id="`studio-box-${item.kind}-${item.ownerId}-${item.boxIndex}`"
      :key="`${item.kind}_${item.ownerId}_${item.boxIndex}`"
      class="studio-box-rect"
      :class="[`kind-${item.kind}`, { 'is-selected': isBoxSelected(item) }]"
      :style="getBoxStyle(item)"
      @pointerdown="handleBoxPointerDown(item, $event)"
    >
      <span class="box-tag">{{ item.label }} #{{ item.boxIndex + 1 }}</span>
      <span
        v-for="corner in BOX_RESIZE_CORNERS"
        :id="`studio-box-handle-${item.kind}-${item.ownerId}-${item.boxIndex}-${corner}`"
        :key="corner"
        class="studio-box-handle"
        :class="`corner-${corner}`"
        @pointerdown.stop="handleResizePointerDown(item, corner, $event)"
      />
    </div>

    <button
      v-for="flag in store.regionMetadata.territoryFlags"
      :id="`studio-flag-${flag.targetKind}-${flag.targetId}`"
      :key="`${flag.targetKind}_${flag.targetId}`"
      type="button"
      class="studio-territory-flag-pin"
      :class="`target-${flag.targetKind}`"
      :style="getFlagStyle(flag.targetKind, flag.targetId, flag.tile)"
      :title="`Bandera ${flag.targetId} (${flag.tile.x}, ${flag.tile.y})`"
      @pointerdown="handleFlagPointerDown(flag.targetKind, flag.targetId, flag.tile, $event)"
    >
      <span class="flag-glyph" aria-hidden="true">🚩</span>
      <span class="flag-lbl">{{ flag.targetId }}</span>
    </button>
  </div>
</template>

<style scoped lang="scss">
.studio-boxes-flags-overlay {
  position: absolute;
  z-index: calc(var(--z-map-floor) + 6);
  inset: 0;
  pointer-events: none;
}

.studio-box-rect {
  position: absolute;
  border: 2px dashed var(--sky);
  background: Rgb(56 189 248 / 12%);
  pointer-events: auto;
  cursor: move;
  box-sizing: border-box;

  &.kind-route {
    background: Rgb(250 204 21 / 12%);
    border-color: var(--gold);
  }

  &.is-selected {
    background: Rgb(56 189 248 / 22%);
    border-style: solid;
  }
}

.box-tag {
  position: absolute;
  padding: $spacing-2xs $spacing-xs;
  border-radius: $radius-sm;
  background: Rgb(15 23 42 / 85%);
  color: var(--slate-100);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  inset-block-start: $spacing-2xs;
  inset-inline-start: $spacing-xs;
  pointer-events: none;
  white-space: nowrap;
}

.studio-box-handle {
  position: absolute;
  width: 12px;
  height: 12px;
  border: 2px solid var(--slate-900);
  border-radius: $radius-sm;
  background: var(--slate-50);
  pointer-events: auto;

  &.corner-nw {
    inset-block-start: -6px;
    inset-inline-start: -6px;
    cursor: nwse-resize;
  }

  &.corner-ne {
    inset-block-start: -6px;
    inset-inline-end: -6px;
    cursor: nesw-resize;
  }

  &.corner-sw {
    inset-block-end: -6px;
    inset-inline-start: -6px;
    cursor: nesw-resize;
  }

  &.corner-se {
    inset-block-end: -6px;
    inset-inline-end: -6px;
    cursor: nwse-resize;
  }
}

.studio-territory-flag-pin {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  padding: $spacing-2xs $spacing-xs;
  border: 2px solid var(--slate-900);
  border-radius: $radius-full;
  background: var(--amber-400);
  color: var(--slate-950);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  transform: translate(-50%, -100%);
  pointer-events: auto;
  cursor: grab;
  white-space: nowrap;

  &:active {
    cursor: grabbing;
  }

  &.target-poi {
    background: var(--sky-300);
  }
}

.flag-glyph {
  line-height: 1;
}

.flag-lbl {
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
