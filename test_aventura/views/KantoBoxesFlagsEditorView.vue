<script setup lang="ts">
/**
 * test_aventura/views/KantoBoxesFlagsEditorView.vue
 *
 * TEMPORARY VISUAL EDITOR FOR OFFICIAL KANTO PARCEL BOXES & WAR TERRITORY FLAGS
 *
 * Displays the real `kanto_full_official.png` (410x400 tiles) with zero game HUD/logic:
 *   - All real `parcelBox` / `parcelBoxes` / `corridorRect` from `OFFICIAL_KANTO_METADATA`.
 *   - All real war territory flags from `FLAG_WORLD_OFFSET_BY_ROUTE` (converted from 32px/tile).
 * Supports drag-to-move, 4-corner resize on boxes, layer toggles, zoom/pan, and JSON diff export.
 */

import type { CSSProperties } from 'vue';
import { computed, onMounted, onUnmounted, ref } from 'vue';

import flagNeutralUrl from '../../src/assets/ui/flags/flag-neutral.svg';
import kantoOfficialPng from '../assets/raw/kanto_full_official.png';
import { CANVAS_TILE_SIZE } from '../config/studioConstants.ts';
import {
  OFFICIAL_KANTO_HEIGHT,
  OFFICIAL_KANTO_METADATA,
  OFFICIAL_KANTO_WIDTH
} from '../data/map/officialKantoMetadata.ts';

type EditableBoxKind = 'settlement' | 'route' | 'gatehouse';
type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

interface FlagOffsetEntry {
  readonly dx: number;
  readonly dy: number;
}

interface EditableBox {
  readonly key: string;
  readonly kind: EditableBoxKind;
  readonly sourceId: string;
  readonly boxIndex: number;
  readonly label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  readonly origX: number;
  readonly origY: number;
  readonly origW: number;
  readonly origH: number;
}

interface EditableFlag {
  readonly routeId: string;
  readonly label: string;
  readonly anchorTileX: number;
  readonly anchorTileY: number;
  dx: number;
  dy: number;
  readonly origDx: number;
  readonly origDy: number;
}

const TILE_PX = 16;
const WORLD_W = OFFICIAL_KANTO_WIDTH * TILE_PX;
const WORLD_H = OFFICIAL_KANTO_HEIGHT * TILE_PX;
const PX_SCALE_TO_GAME = CANVAS_TILE_SIZE / TILE_PX;
const MIN_BOX_TILES = 2;
const MIN_ZOOM = 0.12;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 1.18;

const DEFAULT_FLAG_OFFSET: FlagOffsetEntry = { dx: -76, dy: 18 };
const FLAG_OFFSET_MAP = new Map<string, FlagOffsetEntry>([
  ['route1', { dx: -308, dy: 81 }],
  ['route2', { dx: 252, dy: 131 }],
  ['route3', { dx: -27, dy: 82 }],
  ['route4', { dx: 0, dy: -64 }],
  ['route5', { dx: -199, dy: 707 }],
  ['route6', { dx: -67, dy: 973 }],
  ['route7', { dx: 279, dy: 319 }],
  ['route8', { dx: 0, dy: -68 }],
  ['route9', { dx: 43, dy: 365 }],
  ['route10', { dx: -454, dy: -1624 }],
  ['route11', { dx: 0, dy: -64 }],
  ['route12', { dx: 88, dy: 0 }],
  ['route13', { dx: 0, dy: -68 }],
  ['route14', { dx: 130, dy: 127 }],
  ['route15', { dx: 0, dy: -68 }],
  ['route16', { dx: -491, dy: -8 }],
  ['route17', { dx: 146, dy: -730 }],
  ['route18', { dx: 40, dy: 22 }],
  ['route19', { dx: 119, dy: -404 }],
  ['route20', { dx: -641, dy: -59 }],
  ['route21', { dx: 80, dy: 0 }],
  ['route22', { dx: -206, dy: -173 }],
  ['route23', { dx: -124, dy: -1290 }],
  ['route24', { dx: -186, dy: -528 }],
  ['route25', { dx: -40, dy: -37 }]
]);

function buildInitialBoxes(): EditableBox[] {
  const out: EditableBox[] = [];

  for (const s of OFFICIAL_KANTO_METADATA.settlements) {
    out.push({
      key: `settlement:${s.id}`,
      kind: 'settlement',
      sourceId: s.id,
      boxIndex: 0,
      label: s.name,
      x: s.parcelBox.x,
      y: s.parcelBox.y,
      w: s.parcelBox.w,
      h: s.parcelBox.h,
      origX: s.parcelBox.x,
      origY: s.parcelBox.y,
      origW: s.parcelBox.w,
      origH: s.parcelBox.h
    });
  }

  for (const r of OFFICIAL_KANTO_METADATA.routes) {
    r.parcelBoxes.forEach((box, idx) => {
      out.push({
        key: `route:${r.id}:${idx}`,
        kind: 'route',
        sourceId: r.id,
        boxIndex: idx,
        label: r.parcelBoxes.length > 1 ? `${r.name} [${idx}]` : r.name,
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        origX: box.x,
        origY: box.y,
        origW: box.w,
        origH: box.h
      });
    });
  }

  for (const g of OFFICIAL_KANTO_METADATA.gatehouses) {
    out.push({
      key: `gatehouse:${g.id}`,
      kind: 'gatehouse',
      sourceId: g.id,
      boxIndex: 0,
      label: g.name,
      x: g.corridorRect.x,
      y: g.corridorRect.y,
      w: g.corridorRect.w,
      h: g.corridorRect.h,
      origX: g.corridorRect.x,
      origY: g.corridorRect.y,
      origW: g.corridorRect.w,
      origH: g.corridorRect.h
    });
  }

  return out;
}

function buildInitialFlags(): EditableFlag[] {
  const seen = new Set<string>();
  const out: EditableFlag[] = [];

  for (const r of OFFICIAL_KANTO_METADATA.routes) {
    const routeId = `route${r.routeNumber}`;
    if (seen.has(routeId)) continue;
    seen.add(routeId);
    const offset = FLAG_OFFSET_MAP.get(routeId) ?? DEFAULT_FLAG_OFFSET;
    out.push({
      routeId,
      label: `Ruta ${r.routeNumber}`,
      anchorTileX: r.anchor.x,
      anchorTileY: r.anchor.y,
      dx: offset.dx,
      dy: offset.dy,
      origDx: offset.dx,
      origDy: offset.dy
    });
  }

  return out.sort(
    (a, b) => Number(a.routeId.replace('route', '')) - Number(b.routeId.replace('route', ''))
  );
}

const boxes = ref<EditableBox[]>(buildInitialBoxes());
const flags = ref<EditableFlag[]>(buildInitialFlags());

const showSettlements = ref(true);
const showRoutes = ref(true);
const showGatehouses = ref(true);
const showFlags = ref(true);
const showLabels = ref(true);

const selectedKey = ref<string | null>(null);
const selectedFlagId = ref<string | null>(null);
const copiedNotice = ref('');

const viewportRef = ref<HTMLElement | null>(null);
const zoom = ref(0.28);
const panX = ref(40);
const panY = ref(20);

interface DragState {
  readonly mode: 'pan' | 'move_box' | 'resize_box' | 'move_flag';
  readonly startClientX: number;
  readonly startClientY: number;
  readonly startPanX: number;
  readonly startPanY: number;
  readonly boxKey?: string;
  readonly corner?: ResizeCorner;
  readonly flagId?: string;
  readonly origX?: number;
  readonly origY?: number;
  readonly origW?: number;
  readonly origH?: number;
}

let activeDrag: DragState | null = null;

const visibleBoxes = computed(() =>
  boxes.value.filter((b) => {
    if (b.kind === 'settlement') return showSettlements.value;
    if (b.kind === 'route') return showRoutes.value;
    return showGatehouses.value;
  })
);

const modifiedBoxes = computed(() =>
  boxes.value.filter(
    (b) => b.x !== b.origX || b.y !== b.origY || b.w !== b.origW || b.h !== b.origH
  )
);

const modifiedFlags = computed(() =>
  flags.value.filter((f) => f.dx !== f.origDx || f.dy !== f.origDy)
);

const selectedInfo = computed(() => {
  if (selectedFlagId.value) {
    const f = flags.value.find((item) => item.routeId === selectedFlagId.value);
    if (!f) return null;
    return {
      title: `🚩 ${f.label} (${f.routeId})`,
      detail: `anchor=(${f.anchorTileX}, ${f.anchorTileY}) · offset dx=${f.dx}px, dy=${f.dy}px`
    };
  }
  if (selectedKey.value) {
    const b = boxes.value.find((item) => item.key === selectedKey.value);
    if (!b) return null;
    return {
      title: `${b.kind.toUpperCase()}: ${b.label}`,
      detail: `id=${b.sourceId} · x=${b.x}, y=${b.y}, w=${b.w}, h=${b.h}`
    };
  }
  return null;
});

function boxStyle(b: EditableBox): CSSProperties {
  return {
    left: `${b.x * TILE_PX}px`,
    top: `${b.y * TILE_PX}px`,
    width: `${b.w * TILE_PX}px`,
    height: `${b.h * TILE_PX}px`
  };
}

function flagStyle(f: EditableFlag): CSSProperties {
  const pxX = f.anchorTileX * TILE_PX + f.dx / PX_SCALE_TO_GAME;
  const pxY = f.anchorTileY * TILE_PX + f.dy / PX_SCALE_TO_GAME;
  return {
    left: `${pxX}px`,
    top: `${pxY}px`
  };
}

function isBoxModified(b: EditableBox): boolean {
  return b.x !== b.origX || b.y !== b.origY || b.w !== b.origW || b.h !== b.origH;
}

function isFlagModified(f: EditableFlag): boolean {
  return f.dx !== f.origDx || f.dy !== f.origDy;
}

function startPan(e: PointerEvent): void {
  if (e.button !== 0) return;
  selectedKey.value = null;
  selectedFlagId.value = null;
  activeDrag = {
    mode: 'pan',
    startClientX: e.clientX,
    startClientY: e.clientY,
    startPanX: panX.value,
    startPanY: panY.value
  };
}

function startMoveBox(b: EditableBox, e: PointerEvent): void {
  e.stopPropagation();
  selectedFlagId.value = null;
  selectedKey.value = b.key;
  activeDrag = {
    mode: 'move_box',
    startClientX: e.clientX,
    startClientY: e.clientY,
    startPanX: panX.value,
    startPanY: panY.value,
    boxKey: b.key,
    origX: b.x,
    origY: b.y,
    origW: b.w,
    origH: b.h
  };
}

function startResizeBox(b: EditableBox, corner: ResizeCorner, e: PointerEvent): void {
  e.stopPropagation();
  selectedFlagId.value = null;
  selectedKey.value = b.key;
  activeDrag = {
    mode: 'resize_box',
    startClientX: e.clientX,
    startClientY: e.clientY,
    startPanX: panX.value,
    startPanY: panY.value,
    boxKey: b.key,
    corner,
    origX: b.x,
    origY: b.y,
    origW: b.w,
    origH: b.h
  };
}

function startMoveFlag(f: EditableFlag, e: PointerEvent): void {
  e.stopPropagation();
  selectedKey.value = null;
  selectedFlagId.value = f.routeId;
  activeDrag = {
    mode: 'move_flag',
    startClientX: e.clientX,
    startClientY: e.clientY,
    startPanX: panX.value,
    startPanY: panY.value,
    flagId: f.routeId,
    origX: f.dx,
    origY: f.dy
  };
}

function applyBoxResize(b: EditableBox, drag: DragState, dxTiles: number, dyTiles: number): void {
  const ox = drag.origX ?? b.x;
  const oy = drag.origY ?? b.y;
  const ow = drag.origW ?? b.w;
  const oh = drag.origH ?? b.h;
  let nx = ox;
  let ny = oy;
  let nw = ow;
  let nh = oh;
  if (drag.corner === 'se') {
    nw = Math.max(MIN_BOX_TILES, ow + dxTiles);
    nh = Math.max(MIN_BOX_TILES, oh + dyTiles);
  } else if (drag.corner === 'sw') {
    nw = Math.max(MIN_BOX_TILES, ow - dxTiles);
    nx = ox + (ow - nw);
    nh = Math.max(MIN_BOX_TILES, oh + dyTiles);
  } else if (drag.corner === 'ne') {
    nw = Math.max(MIN_BOX_TILES, ow + dxTiles);
    nh = Math.max(MIN_BOX_TILES, oh - dyTiles);
    ny = oy + (oh - nh);
  } else if (drag.corner === 'nw') {
    nw = Math.max(MIN_BOX_TILES, ow - dxTiles);
    nx = ox + (ow - nw);
    nh = Math.max(MIN_BOX_TILES, oh - dyTiles);
    ny = oy + (oh - nh);
  }
  b.x = Math.max(0, nx);
  b.y = Math.max(0, ny);
  b.w = Math.min(OFFICIAL_KANTO_WIDTH - b.x, nw);
  b.h = Math.min(OFFICIAL_KANTO_HEIGHT - b.y, nh);
}

function onPointerMove(e: PointerEvent): void {
  if (!activeDrag) return;
  const dxScreen = e.clientX - activeDrag.startClientX;
  const dyScreen = e.clientY - activeDrag.startClientY;

  if (activeDrag.mode === 'pan') {
    panX.value = activeDrag.startPanX + dxScreen;
    panY.value = activeDrag.startPanY + dyScreen;
    return;
  }

  const dxWorldPx = dxScreen / zoom.value;
  const dyWorldPx = dyScreen / zoom.value;

  if (activeDrag.mode === 'move_flag' && activeDrag.flagId) {
    const f = flags.value.find((item) => item.routeId === activeDrag?.flagId);
    if (!f) return;
    f.dx = Math.round((activeDrag.origX ?? 0) + dxWorldPx * PX_SCALE_TO_GAME);
    f.dy = Math.round((activeDrag.origY ?? 0) + dyWorldPx * PX_SCALE_TO_GAME);
    return;
  }

  const b = boxes.value.find((item) => item.key === activeDrag?.boxKey);
  if (!b) return;
  const dxTiles = Math.round(dxWorldPx / TILE_PX);
  const dyTiles = Math.round(dyWorldPx / TILE_PX);

  if (activeDrag.mode === 'move_box') {
    b.x = Math.max(0, Math.min(OFFICIAL_KANTO_WIDTH - b.w, (activeDrag.origX ?? b.x) + dxTiles));
    b.y = Math.max(0, Math.min(OFFICIAL_KANTO_HEIGHT - b.h, (activeDrag.origY ?? b.y) + dyTiles));
    return;
  }

  if (activeDrag.mode === 'resize_box') {
    applyBoxResize(b, activeDrag, dxTiles, dyTiles);
  }
}

function stopDrag(): void {
  activeDrag = null;
}

function onWheel(e: WheelEvent): void {
  const el = viewportRef.value;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;
  const worldX = (mouseX - panX.value) / zoom.value;
  const worldY = (mouseY - panY.value) / zoom.value;
  const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
  const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom.value * factor));
  zoom.value = nextZoom;
  panX.value = mouseX - worldX * nextZoom;
  panY.value = mouseY - worldY * nextZoom;
}

function resetAll(): void {
  boxes.value = buildInitialBoxes();
  flags.value = buildInitialFlags();
  copiedNotice.value = 'Todo restablecido';
}

async function copyChangesJson(): Promise<void> {
  const payload = {
    boxes: modifiedBoxes.value.map((b) => ({
      kind: b.kind,
      id: b.sourceId,
      boxIndex: b.boxIndex,
      label: b.label,
      parcelBox: { x: b.x, y: b.y, w: b.w, h: b.h }
    })),
    flags: modifiedFlags.value.map((f) => ({
      routeId: f.routeId,
      dx: f.dx,
      dy: f.dy
    }))
  };
  const text = JSON.stringify(payload, null, 2);
  try {
    await navigator.clipboard.writeText(text);
    copiedNotice.value = `Copiado (${payload.boxes.length} cajas, ${payload.flags.length} banderas)`;
  } catch {
    copiedNotice.value = 'No se pudo copiar al portapapeles';
  }
}

onMounted(() => {
  globalThis.addEventListener('pointermove', onPointerMove);
  globalThis.addEventListener('pointerup', stopDrag);
});

onUnmounted(() => {
  globalThis.removeEventListener('pointermove', onPointerMove);
  globalThis.removeEventListener('pointerup', stopDrag);
});
</script>

<template>
  <div class="boxes-editor-root">
    <aside class="editor-toolbar">
      <div class="toolbar-row">
        <label>
          <input
            id="chk-editor-settlements"
            v-model="showSettlements"
            type="checkbox"
            aria-label="Mostrar ciudades"
          />
          Ciudades
        </label>
        <label>
          <input
            id="chk-editor-routes"
            v-model="showRoutes"
            type="checkbox"
            aria-label="Mostrar rutas"
          />
          Rutas
        </label>
        <label>
          <input
            id="chk-editor-gatehouses"
            v-model="showGatehouses"
            type="checkbox"
            aria-label="Mostrar gatehouses"
          />
          Gatehouses
        </label>
        <label>
          <input
            id="chk-editor-flags"
            v-model="showFlags"
            type="checkbox"
            aria-label="Mostrar banderas"
          />
          Banderas
        </label>
        <label>
          <input
            id="chk-editor-labels"
            v-model="showLabels"
            type="checkbox"
            aria-label="Mostrar etiquetas"
          />
          Etiquetas
        </label>
      </div>
      <div class="toolbar-row">
        <span class="toolbar-stat">
          Cambios: {{ modifiedBoxes.length }} cajas · {{ modifiedFlags.length }} banderas
        </span>
        <button id="btn-editor-copy-json" type="button" class="btn-export" @click="copyChangesJson">
          📋 Copiar JSON
        </button>
        <button id="btn-editor-reset" type="button" class="btn-reset" @click="resetAll">
          ↺ Reset
        </button>
        <span v-if="copiedNotice" class="toolbar-notice">{{ copiedNotice }}</span>
      </div>
      <div v-if="selectedInfo" class="toolbar-selected">
        <strong>{{ selectedInfo.title }}</strong> — {{ selectedInfo.detail }}
      </div>
    </aside>

    <div ref="viewportRef" class="editor-viewport" @pointerdown="startPan" @wheel.prevent="onWheel">
      <div
        class="editor-world"
        :style="{
          width: `${WORLD_W}px`,
          height: `${WORLD_H}px`,
          transform: `translate3d(${panX}px, ${panY}px, 0) scale(${zoom})`
        }"
      >
        <img
          :src="kantoOfficialPng"
          alt="Kanto Oficial"
          class="editor-map-img"
          :width="WORLD_W"
          :height="WORLD_H"
          draggable="false"
        />

        <div
          v-for="b in visibleBoxes"
          :key="b.key"
          class="editor-box"
          :class="[
            `is-${b.kind}`,
            { 'is-selected': selectedKey === b.key, 'is-modified': isBoxModified(b) }
          ]"
          :style="boxStyle(b)"
          @pointerdown="startMoveBox(b, $event)"
        >
          <span v-if="showLabels" class="editor-box-label">{{ b.label }}</span>
          <span class="resize-handle is-nw" @pointerdown="startResizeBox(b, 'nw', $event)" />
          <span class="resize-handle is-ne" @pointerdown="startResizeBox(b, 'ne', $event)" />
          <span class="resize-handle is-sw" @pointerdown="startResizeBox(b, 'sw', $event)" />
          <span class="resize-handle is-se" @pointerdown="startResizeBox(b, 'se', $event)" />
        </div>

        <template v-if="showFlags">
          <div
            v-for="f in flags"
            :key="f.routeId"
            class="editor-flag"
            :class="{
              'is-selected': selectedFlagId === f.routeId,
              'is-modified': isFlagModified(f)
            }"
            :style="flagStyle(f)"
            @pointerdown="startMoveFlag(f, $event)"
          >
            <img
              :src="flagNeutralUrl"
              :alt="f.label"
              class="editor-flag-img"
              width="44"
              height="66"
              draggable="false"
            />
            <span v-if="showLabels" class="editor-flag-label">{{ f.routeId }}</span>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.boxes-editor-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background: var(--slate-950);
  color: var(--white);
}

.editor-toolbar {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  padding: $spacing-sm $spacing-md;
  background: var(--slate-900);
  font-size: var(--font-13);
  border-bottom: 1px solid var(--slate-700);
}

.toolbar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-md;

  label {
    display: inline-flex;
    align-items: center;
    gap: $spacing-2xs;
    cursor: pointer;
  }
}

.toolbar-stat {
  color: var(--gray);
}

.toolbar-notice {
  color: var(--emerald-400);
  font-weight: $font-weight-bold;
}

.toolbar-selected {
  color: var(--yellow);
  font-size: var(--font-12);
}

.btn-reset {
  padding: $spacing-2xs $spacing-sm;
  border: 1px solid var(--slate-600);
  border-radius: $radius-md;
  background: var(--slate-800);
  color: var(--white);
  font-weight: $font-weight-bold;
  cursor: pointer;
}

.btn-export {
  padding: $spacing-2xs $spacing-sm;
  border: 1px solid var(--amber-400);
  border-radius: $radius-md;
  background: var(--slate-800);
  color: var(--yellow);
  font-weight: $font-weight-bold;
  cursor: pointer;
}

.editor-viewport {
  position: relative;
  flex: 1;
  overflow: hidden;
  cursor: grab;
  user-select: none;

  &:active {
    cursor: grabbing;
  }
}

.editor-world {
  position: relative;
  transform-origin: 0 0;
}

.editor-map-img {
  display: block;
  image-rendering: pixelated;
  pointer-events: none;
}

.editor-box {
  position: absolute;
  border: 2px solid var(--sky);
  background: color-mix(in sRGB, var(--sky) 18%, transparent);
  box-sizing: border-box;
  cursor: move;

  &.is-settlement {
    background: color-mix(in sRGB, var(--yellow) 18%, transparent);
    border-color: var(--yellow);
  }

  &.is-gatehouse {
    background: color-mix(in sRGB, var(--purple-400) 22%, transparent);
    border-color: var(--purple-400);
  }

  &.is-modified {
    border-style: dashed;
    border-width: 3px;
  }

  &.is-selected {
    z-index: var(--z-low);
    border-color: var(--white);
    box-shadow: var(--shadow-card);
  }
}

.editor-box-label {
  position: absolute;
  top: 2px;
  left: 4px;
  padding: 1px $spacing-2xs;
  border-radius: $radius-xs;
  background: color-mix(in sRGB, var(--slate-900) 85%, transparent);
  color: var(--white);
  font-size: var(--font-16);
  font-weight: $font-weight-extrabold;
  white-space: nowrap;
  pointer-events: none;
}

.resize-handle {
  position: absolute;
  width: 18px;
  height: 18px;
  border: 2px solid var(--slate-900);
  border-radius: $radius-xs;
  background: var(--white);

  &.is-nw {
    top: -9px;
    left: -9px;
    cursor: nwse-resize;
  }

  &.is-ne {
    top: -9px;
    right: -9px;
    cursor: nesw-resize;
  }

  &.is-sw {
    bottom: -9px;
    left: -9px;
    cursor: nesw-resize;
  }

  &.is-se {
    right: -9px;
    bottom: -9px;
    cursor: nwse-resize;
  }
}

.editor-flag {
  position: absolute;
  z-index: var(--z-map-ui);
  display: flex;
  flex-direction: column;
  align-items: center;
  transform: translate3d(-50%, -100%, 0);
  cursor: move;

  &.is-modified .editor-flag-label {
    background: var(--emerald);
  }

  &.is-selected .editor-flag-img {
    box-shadow: var(--shadow-card);
  }
}

.editor-flag-img {
  width: 44px;
  height: 66px;
  pointer-events: none;
}

.editor-flag-label {
  padding: 2px $spacing-xs;
  border-radius: $radius-sm;
  background: var(--red);
  color: var(--white);
  font-size: var(--font-16);
  font-weight: $font-weight-extrabold;
  white-space: nowrap;
  pointer-events: none;
}
</style>
