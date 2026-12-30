<script setup lang="ts">
/**
 * test_aventura/views/RegionalContinentStudioView.vue
 *
 * PHOTOSHOP-STYLE REGIONAL CONTINENT STUDIO WORKSPACE (60 FPS CHUNKED ENGINE)
 *
 * 4-Zone Pro Workspace Architecture:
 *   1. Top Dual Bar: StudioTopBar (file/presets/zoom/export) + StudioToolOptionsBar (contextual).
 *   2. Left Vertical Tool Rail: StudioToolRail (`V/H/B/L/G/S/E/I/J`).
 *   3. Center Viewport: Viewport-sized 60 FPS Chunked Canvas + synchronized SVG Overlays.
 *   4. Right Tabbed Panel: StudioRightPanel (`Capas`, `Assets`, `Inspector`, `Generador`) + StudioStatusBar.
 */

import gsap from 'gsap';
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue';

import RegionalNetworkSvgOverlay from '../components/studio/RegionalNetworkSvgOverlay.vue';
import StudioBoxesAndFlagsOverlay from '../components/studio/StudioBoxesAndFlagsOverlay.vue';
import StudioEntitySelectionOverlay from '../components/studio/StudioEntitySelectionOverlay.vue';
import StudioRightPanel from '../components/studio/StudioRightPanel.vue';
import StudioRouteGateObstaclesOverlay from '../components/studio/StudioRouteGateObstaclesOverlay.vue';
import StudioStatusBar from '../components/studio/StudioStatusBar.vue';
import StudioToolOptionsBar from '../components/studio/StudioToolOptionsBar.vue';
import StudioToolRail from '../components/studio/StudioToolRail.vue';
import StudioTopBar from '../components/studio/StudioTopBar.vue';
import { CAMERA_FOCUS_ANIM_SEC } from '../config/brushConfig.ts';
import {
  CANVAS_TILE_SIZE,
  STUDIO_MOBILE_BREAKPOINT_PX,
  STUDIO_TILE_SIZE,
  VIEWPORT_ZOOM_IN_STEP,
  VIEWPORT_ZOOM_OUT_STEP
} from '../config/studioConstants.ts';
import { ChunkedMapViewportEngine } from '../logic/map/canvasChunkedViewport.ts';
import { computeContinentFitZoom } from '../logic/map/canvasLodTileRasterizer.ts';
import {
  buildAdventureRenderLayers,
  createOfficialRasterImageLoader
} from '../logic/map/canvasViewportBlitter.ts';
import { clampFloatCoord } from '../logic/map/continentEntityEditorEngine.ts';
import { bresenhamLinePoints, brushSizeToRadius } from '../logic/utils/gridGeometryUtils.ts';
import {
  clampViewportPan,
  computeAnchoredViewportZoom,
  createViewportRectCache
} from '../logic/utils/svgCoordinateUtils.ts';
import { useRegionalContinentStudioStore } from '../stores/continentStudioStore.ts';
import type { GridPoint2D } from '../types/map/continentBrushTypes.ts';
import type { RouteWaypoint } from '../types/map/poiTypes.ts';
import type { EditableEntityKind, StudioToolId } from '../types/map/studioEditorTypes.ts';
import type { AdventureSuiteToolId } from '../types/map/studioNavigationTypes.ts';

const emit = defineEmits<(e: 'navigate', tool: AdventureSuiteToolId) => void>();

const MIN_CONTINENT_STUDIO_ZOOM = 0.15;
const MAX_CONTINENT_STUDIO_ZOOM = 4.0;
const PIXEL_ART_CANVAS_DPR = 1;
const FALLBACK_STUDIO_VP_W = 1280;
const FALLBACK_STUDIO_VP_H = 720;
const MOBILE_INITIAL_VIEWPORT_ZOOM = 0.35;
const VIEWPORT_BUTTON_ZOOM_STEP = 1.25;
const KEYBOARD_PAN_TAP_STEP_PX = 48;
const KEYBOARD_PAN_TICK_SPEED_PX = 12;
const MAX_KEYBOARD_PAN_DELTA_RATIO = 3;
const RESET_VIEWPORT_ZOOM = 0.85;
const RESET_VIEWPORT_PAN_X = 80;
const RESET_VIEWPORT_PAN_Y = 40;

type KeyboardPanAxis = 'up' | 'down' | 'left' | 'right';
type StudioToolShortcutKey = 'v' | 'h' | 'b' | 'l' | 'g' | 's' | 'e' | 'i' | 'j';

const KEY_TO_STUDIO_TOOL: Readonly<Record<StudioToolShortcutKey, StudioToolId>> = {
  v: 'select',
  h: 'hand',
  b: 'brush',
  l: 'line',
  g: 'fill',
  s: 'stamp',
  e: 'eraser',
  i: 'eyedropper',
  j: 'heal'
};

function isStudioToolShortcutKey(key: string): key is StudioToolShortcutKey {
  return Object.hasOwn(KEY_TO_STUDIO_TOOL, key);
}

function resolveArrowPanAxis(lowerKey: string): KeyboardPanAxis | null {
  switch (lowerKey) {
    case 'arrowup':
      return 'up';
    case 'arrowdown':
      return 'down';
    case 'arrowleft':
      return 'left';
    case 'arrowright':
      return 'right';
    default:
      return null;
  }
}

const store = useRegionalContinentStudioStore();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const viewportContainerRef = ref<HTMLDivElement | null>(null);
const viewportWidth = ref<number>(0);
const viewportHeight = ref<number>(0);

function getInitialViewportZoom(): number {
  if (
    typeof globalThis.window !== 'undefined' &&
    globalThis.window.innerWidth > 0 &&
    globalThis.window.innerWidth <= STUDIO_MOBILE_BREAKPOINT_PX
  ) {
    return MOBILE_INITIAL_VIEWPORT_ZOOM;
  }
  return 1.0;
}

const zoom = ref<number>(getInitialViewportZoom());
const panX = ref<number>(0);
const panY = ref<number>(0);
const isPanning = ref<boolean>(false);
const isSpacePanDown = ref<boolean>(false);
const panStart = ref<{ x: number; y: number }>({ x: 0, y: 0 });

const activePointers = new Map<number, { x: number; y: number }>();
let initialPinchDistance = 0;
let initialPinchZoom = 1.0;
let initialPinchWorldX = 0;
let initialPinchWorldY = 0;
let activeCameraTween: gsap.core.Tween | null = null;
let viewportResizeObserver: ResizeObserver | null = null;
let pendingCompositeRafId: number | null = null;
let isStudioViewActive = true;
let skipNextActivatedSync = false;
let globalKeyboardListenersAttached = false;

const transformStyle = computed(() => ({
  transform: `translate3d(${panX.value}px, ${panY.value}px, 0) scale(${zoom.value})`,
  transformOrigin: '0 0'
}));

const viewportCursorClass = computed<string>(() => {
  if (isSpacePanDown.value || store.activeTool === 'hand') {
    return isPanning.value ? 'cursor-grabbing' : 'cursor-grab';
  }
  if (store.activeTool === 'select') return 'cursor-select';
  if (store.activeTool === 'stamp') return 'cursor-stamp';
  return 'cursor-crosshair';
});

function refreshStudioRasterCanvas(): void {
  if (!isStudioViewActive || !store.continentMap) return;
  chunkEngine.updateLayers(
    store.continentMap,
    buildAdventureRenderLayers(store, officialRasterLoader),
    store.rawPreviewBuffer
  );
  chunkEngine.clearCache();
  scheduleViewportComposite();
}

const officialRasterLoader = createOfficialRasterImageLoader(refreshStudioRasterCanvas);

function cancelScheduledComposite(): void {
  if (pendingCompositeRafId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(pendingCompositeRafId);
  }
  pendingCompositeRafId = null;
}

const chunkEngine = new ChunkedMapViewportEngine({
  onImagesReady: () => {
    scheduleViewportComposite();
  }
});

const viewportRectCache = createViewportRectCache(
  () => viewportContainerRef.value,
  (w, h) => {
    viewportWidth.value = w;
    viewportHeight.value = h;
  }
);

function measureViewportSize(): void {
  viewportRectCache.measure();
}

function compositeViewportNow(): void {
  if (!isStudioViewActive) return;
  const canvas = canvasRef.value;
  if (!canvas || !store.continentMap) {
    store.finishTileRender();
    return;
  }

  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) {
    measureViewportSize();
  }
  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) {
    return;
  }

  const stats = chunkEngine.renderViewport(
    canvas,
    {
      panX: panX.value,
      panY: panY.value,
      zoom: zoom.value,
      viewportWidth: viewportWidth.value,
      viewportHeight: viewportHeight.value
    },
    PIXEL_ART_CANVAS_DPR
  );

  if (stats.pendingChunks > 0) {
    const doneRatio =
      stats.visibleChunks > 0
        ? Math.round(((stats.visibleChunks - stats.pendingChunks) / stats.visibleChunks) * 100)
        : 100;
    if (store.isRenderingTiles) {
      store.updateRenderProgress(doneRatio);
    }
    if (!stats.loadingImages) {
      scheduleViewportComposite();
    }
    return;
  }

  if (!stats.loadingImages && store.isRenderingTiles) {
    store.finishTileRender();
  }
}

function scheduleViewportComposite(): void {
  if (!isStudioViewActive || pendingCompositeRafId !== null) return;
  if (typeof globalThis.requestAnimationFrame === 'function') {
    pendingCompositeRafId = globalThis.requestAnimationFrame(() => {
      pendingCompositeRafId = null;
      compositeViewportNow();
    });
    return;
  }
  compositeViewportNow();
}

function syncFullMapIntoChunkEngine(): void {
  const continent = store.continentMap;
  if (!continent) {
    store.finishTileRender();
    return;
  }
  store.beginTileRender();
  chunkEngine.setMapData(
    continent,
    buildAdventureRenderLayers(store, officialRasterLoader),
    store.rawPreviewBuffer
  );
  scheduleViewportComposite();
}

function applyAnchoredZoom(targetZoom: number, anchorX?: number, anchorY?: number): void {
  activeCameraTween?.kill();
  activeCameraTween = null;

  const rect = viewportRectCache.get();
  const vpW = rect && rect.width > 0 ? rect.width : 0;
  const vpH = rect && rect.height > 0 ? rect.height : 0;
  const resolvedAnchorX = anchorX ?? vpW / 2;
  const resolvedAnchorY = anchorY ?? vpH / 2;

  const cont = store.continentMap;
  const minStudioZoom = cont
    ? Math.min(
        MIN_CONTINENT_STUDIO_ZOOM,
        computeContinentFitZoom(
          vpW || FALLBACK_STUDIO_VP_W,
          vpH || FALLBACK_STUDIO_VP_H,
          cont.width,
          cont.height
        )
      )
    : MIN_CONTINENT_STUDIO_ZOOM;

  const next = computeAnchoredViewportZoom({
    currentZoom: zoom.value,
    targetZoom,
    currentPanX: panX.value,
    currentPanY: panY.value,
    anchorX: resolvedAnchorX,
    anchorY: resolvedAnchorY,
    viewportWidth: vpW,
    viewportHeight: vpH,
    worldWidth: store.widthPx,
    worldHeight: store.heightPx,
    minZoom: minStudioZoom,
    maxZoom: MAX_CONTINENT_STUDIO_ZOOM
  });

  zoom.value = next.zoom;
  panX.value = next.panX;
  panY.value = next.panY;
  refreshHoverTileFromLastPointer();
}

function zoomIn(): void {
  applyAnchoredZoom(zoom.value * VIEWPORT_BUTTON_ZOOM_STEP);
}

function zoomOut(): void {
  applyAnchoredZoom(zoom.value / VIEWPORT_BUTTON_ZOOM_STEP);
}

function resetView(): void {
  activeCameraTween?.kill();
  activeCameraTween = null;
  const z = RESET_VIEWPORT_ZOOM;
  zoom.value = z;
  const continent = store.continentMap;
  const rect = viewportRectCache.get();
  if (rect && continent && rect.width > 0 && rect.height > 0) {
    panX.value = Math.round(rect.width / 2 - (continent.width * CANVAS_TILE_SIZE * z) / 2);
    panY.value = Math.round(rect.height / 2 - (continent.height * CANVAS_TILE_SIZE * z) / 2);
    return;
  }
  panX.value = RESET_VIEWPORT_PAN_X;
  panY.value = RESET_VIEWPORT_PAN_Y;
}

let lastCenteredSignature = '';
watch(
  () => store.officialRasterImageUrl,
  (url) => {
    if (!isStudioViewActive) return;
    officialRasterLoader.loadUrl(url);
    refreshStudioRasterCanvas();
  }
);

watch(
  () => store.fullRenderVersion,
  () => {
    if (!isStudioViewActive) return;
    const continent = store.continentMap;
    if (continent) {
      const sig = `${continent.width}x${continent.height}:${store.projectName}`;
      if (sig !== lastCenteredSignature) {
        lastCenteredSignature = sig;
        resetView();
      }
    }
    syncFullMapIntoChunkEngine();
  }
);

watch(
  () => store.lastDirtyRectUpdate,
  (update) => {
    if (!isStudioViewActive || !update || !store.continentMap) return;
    chunkEngine.updateLayers(
      store.continentMap,
      buildAdventureRenderLayers(store, officialRasterLoader),
      store.rawPreviewBuffer
    );
    chunkEngine.invalidateTileBounds(update.bounds);
    scheduleViewportComposite();
  }
);

watch(
  () => store.layerRenderVersion,
  () => {
    if (!isStudioViewActive || !store.continentMap) return;
    chunkEngine.updateLayers(
      store.continentMap,
      buildAdventureRenderLayers(store, officialRasterLoader),
      store.rawPreviewBuffer
    );
    chunkEngine.clearCache();
    scheduleViewportComposite();
  }
);

watch([panX, panY, zoom, viewportWidth, viewportHeight], () => {
  if (!isStudioViewActive) return;
  scheduleViewportComposite();
});

watch(
  () => store.cameraFocusRequest,
  (req) => {
    if (!isStudioViewActive || !req) return;
    const rect = viewportRectCache.get();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const targetZoom = Math.min(MAX_CONTINENT_STUDIO_ZOOM, Math.max(zoom.value, req.minZoom));
    const worldCenterX = req.gridX * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE;
    const worldCenterY = req.gridY * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE;
    const targetPanX = rect.width / 2 - worldCenterX * targetZoom;
    const targetPanY = rect.height / 2 - worldCenterY * targetZoom;

    activeCameraTween?.kill();
    const proxy = { x: panX.value, y: panY.value, z: zoom.value };
    activeCameraTween = gsap.to(proxy, {
      x: targetPanX,
      y: targetPanY,
      z: targetZoom,
      duration: CAMERA_FOCUS_ANIM_SEC,
      ease: 'power2.out',
      onUpdate: () => {
        panX.value = proxy.x;
        panY.value = proxy.y;
        zoom.value = proxy.z;
      },
      onComplete: () => {
        activeCameraTween = null;
      }
    });
  }
);

// ---------------------------------------------------------------------------
// Hover Coordinates, Brush Reticle & Universal Entity Drag State
// ---------------------------------------------------------------------------
const isShiftKeyDown = ref<boolean>(false);
const hoverViewportTile = ref<GridPoint2D | null>(null);
const lineAnchorTile = ref<GridPoint2D | null>(null);
const entityDragPreviewPos = ref<GridPoint2D | null>(null);

let isHealingDrag = false;
let lastDraggedTile: GridPoint2D | null = null;
let activeBrushPointer: { readonly pointerId: number; x: number; y: number } | null = null;
let activeEntityDrag: {
  readonly pointerId: number;
  readonly entityKind: EditableEntityKind;
  readonly offsetTilesX: number;
  readonly offsetTilesY: number;
  readonly startX: number;
  readonly startY: number;
} | null = null;
let lastViewportPointer: { x: number; y: number; pointerType?: string } | null = null;

const activePanAxes = new Set<KeyboardPanAxis>();
let isKeyboardPanTickerAttached = false;

function resolveViewportFloatTileCoords(clientX: number, clientY: number): RouteWaypoint | null {
  if (!viewportContainerRef.value || !store.continentMap) return null;
  const rect = viewportRectCache.get();
  if (!rect) return null;
  const worldX = (clientX - rect.left - panX.value) / zoom.value;
  const worldY = (clientY - rect.top - panY.value) / zoom.value;
  const x = worldX / CANVAS_TILE_SIZE;
  const y = worldY / CANVAS_TILE_SIZE;
  if (x < 0 || x > store.continentMap.width || y < 0 || y > store.continentMap.height) {
    return null;
  }
  return {
    x: clampFloatCoord(x, 0, store.continentMap.width),
    y: clampFloatCoord(y, 0, store.continentMap.height)
  };
}

function resolveViewportTileCoords(clientX: number, clientY: number): GridPoint2D | null {
  if (!viewportContainerRef.value || !store.continentMap) return null;
  const rect = viewportRectCache.get();
  if (!rect) return null;
  const worldX = (clientX - rect.left - panX.value) / zoom.value;
  const worldY = (clientY - rect.top - panY.value) / zoom.value;
  const x = Math.floor(worldX / CANVAS_TILE_SIZE);
  const y = Math.floor(worldY / CANVAS_TILE_SIZE);
  if (x < 0 || x >= store.continentMap.width || y < 0 || y >= store.continentMap.height) {
    return null;
  }
  return { x, y };
}

function setHoverViewportTileIfChanged(next: GridPoint2D | null): void {
  const prev = hoverViewportTile.value;
  if (prev === next) return;
  if (prev && next && prev.x === next.x && prev.y === next.y) return;
  hoverViewportTile.value = next;
}

function refreshHoverTileFromLastPointer(): void {
  if (!lastViewportPointer || isHealingDrag) return;
  setHoverViewportTileIfChanged(
    resolveViewportTileCoords(lastViewportPointer.x, lastViewportPointer.y)
  );
}

const linePreviewCoords = computed(() => {
  if (!store.isHealingBrushActive || !hoverViewportTile.value) return null;
  let start: GridPoint2D | null = null;
  if (lineAnchorTile.value) {
    start = lineAnchorTile.value;
  } else if (
    isShiftKeyDown.value &&
    store.lastStrokeEndPoint &&
    (store.brushMode === 'paint' || store.brushMode === 'line')
  ) {
    start = store.lastStrokeEndPoint;
  }
  if (!start) return null;
  return {
    x1: start.x * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE,
    y1: start.y * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE,
    x2: hoverViewportTile.value.x * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE,
    y2: hoverViewportTile.value.y * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE
  };
});

const reticleRadius = computed<number>(() => brushSizeToRadius(store.brushSize));
const reticleStyle = computed(() => {
  const tile = hoverViewportTile.value;
  if (!tile) return {};
  const r = reticleRadius.value;
  return {
    transform: `translate3d(${(tile.x - r) * CANVAS_TILE_SIZE}px, ${(tile.y - r) * CANVAS_TILE_SIZE}px, 0)`,
    width: `${store.brushSize * CANVAS_TILE_SIZE}px`,
    height: `${store.brushSize * CANVAS_TILE_SIZE}px`
  };
});

const lineAnchorStyle = computed(() => {
  const tile = lineAnchorTile.value;
  if (!tile) return {};
  const r = reticleRadius.value;
  return {
    transform: `translate3d(${(tile.x - r) * CANVAS_TILE_SIZE}px, ${(tile.y - r) * CANVAS_TILE_SIZE}px, 0)`,
    width: `${store.brushSize * CANVAS_TILE_SIZE}px`,
    height: `${store.brushSize * CANVAS_TILE_SIZE}px`
  };
});

watch([() => store.activeTool, () => store.brushMode, () => store.paintTarget], () => {
  lineAnchorTile.value = null;
});

// ---------------------------------------------------------------------------
// Keyboard Navigation & Photoshop Tool Shortcuts
// ---------------------------------------------------------------------------
function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function applyKeyboardPanStep(stepPx: number): void {
  let dx = 0;
  let dy = 0;
  if (activePanAxes.has('left')) dx += stepPx;
  if (activePanAxes.has('right')) dx -= stepPx;
  if (activePanAxes.has('up')) dy += stepPx;
  if (activePanAxes.has('down')) dy -= stepPx;
  if (dx === 0 && dy === 0) return;

  activeCameraTween?.kill();
  activeCameraTween = null;
  panX.value += dx;
  panY.value += dy;
  refreshHoverTileFromLastPointer();
}

function stopKeyboardPanTicker(): void {
  if (!isKeyboardPanTickerAttached) return;
  isKeyboardPanTickerAttached = false;
  gsap.ticker.remove(onKeyboardPanTick);
}

function onKeyboardPanTick(): void {
  if (activePanAxes.size === 0) {
    stopKeyboardPanTicker();
    return;
  }
  const ratio = Math.min(MAX_KEYBOARD_PAN_DELTA_RATIO, gsap.ticker.deltaRatio(60) || 1);
  applyKeyboardPanStep(KEYBOARD_PAN_TICK_SPEED_PX * ratio);
}

function startKeyboardPanTicker(): void {
  if (isKeyboardPanTickerAttached) return;
  isKeyboardPanTickerAttached = true;
  gsap.ticker.add(onKeyboardPanTick);
}

function clearKeyboardPanState(): void {
  activePanAxes.clear();
  stopKeyboardPanTicker();
}

function handleKeyDown(e: KeyboardEvent): void {
  isShiftKeyDown.value = e.shiftKey;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) store.redo();
    else store.undo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    store.redo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
    if (store.selectedEntity) {
      e.preventDefault();
      store.duplicateSelectedEntity();
    }
    return;
  }

  if (isEditableKeyboardTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) {
    return;
  }

  if (e.code === 'Space') {
    e.preventDefault();
    isSpacePanDown.value = true;
    return;
  }

  if (e.key === 'Escape') {
    if (lineAnchorTile.value) {
      e.preventDefault();
      onHealingPointerCancel();
    } else if (store.selectedEntity) {
      e.preventDefault();
      store.clearEntitySelection();
    }
    return;
  }

  if ((e.key === 'Delete' || e.key === 'Backspace') && store.selectedEntity) {
    e.preventDefault();
    store.deleteSelectedEntity();
    return;
  }

  const lower = e.key.toLowerCase();
  if (lower === 'r') {
    if (store.activeTool === 'stamp' && store.activeStampAsset) {
      e.preventDefault();
      store.rotateStampAsset();
      return;
    }
    if (store.selectedEntity) {
      e.preventDefault();
      store.rotateSelectedEntity();
      return;
    }
  }

  if (lower === 'x') {
    if (store.activeTool === 'stamp' && store.activeStampAsset) {
      e.preventDefault();
      store.toggleStampFlipX();
      return;
    }
    if (store.selectedEntity) {
      e.preventDefault();
      store.flipSelectedEntity('x');
      return;
    }
  }

  if (lower === 'y') {
    if (store.activeTool === 'stamp' && store.activeStampAsset) {
      e.preventDefault();
      store.toggleStampFlipY();
      return;
    }
    if (store.selectedEntity) {
      e.preventDefault();
      store.flipSelectedEntity('y');
      return;
    }
  }

  if (isStudioToolShortcutKey(lower)) {
    e.preventDefault();
    store.setActiveTool(KEY_TO_STUDIO_TOOL[lower]);
    return;
  }

  const panAxis = resolveArrowPanAxis(lower);
  if (panAxis) {
    e.preventDefault();
    const isNewPress = !activePanAxes.has(panAxis);
    activePanAxes.add(panAxis);
    if (isNewPress) {
      applyKeyboardPanStep(KEYBOARD_PAN_TAP_STEP_PX);
    }
    startKeyboardPanTicker();
    return;
  }

  if (e.key === '[') {
    e.preventDefault();
    store.stepBrushSize(-1);
  } else if (e.key === ']') {
    e.preventDefault();
    store.stepBrushSize(1);
  }
}

function handleKeyUp(e: KeyboardEvent): void {
  isShiftKeyDown.value = e.shiftKey;
  if (e.code === 'Space') {
    isSpacePanDown.value = false;
  }
  const panAxis = resolveArrowPanAxis(e.key.toLowerCase());
  if (panAxis) {
    activePanAxes.delete(panAxis);
    if (activePanAxes.size === 0) {
      stopKeyboardPanTicker();
    }
  }
}

function handleWindowBlur(): void {
  isShiftKeyDown.value = false;
  isSpacePanDown.value = false;
  clearKeyboardPanState();
}

// ---------------------------------------------------------------------------
// Viewport Pan, Pinch & Universal Entity Dragging
// ---------------------------------------------------------------------------
function handleWheel(e: WheelEvent): void {
  e.preventDefault();
  const rect = viewportRectCache.get();
  if (!rect) return;
  const zoomFactor = e.deltaY < 0 ? VIEWPORT_ZOOM_IN_STEP : VIEWPORT_ZOOM_OUT_STEP;
  applyAnchoredZoom(zoom.value * zoomFactor, e.clientX - rect.left, e.clientY - rect.top);
}

function initPinchGesture(
  p1: { readonly x: number; readonly y: number },
  p2: { readonly x: number; readonly y: number }
): void {
  activeCameraTween?.kill();
  activeCameraTween = null;
  initialPinchDistance = Math.hypot(p1.x - p2.x, p1.y - p2.y);
  initialPinchZoom = zoom.value;
  const rect = viewportRectCache.get();
  const midX = (p1.x + p2.x) / 2 - (rect?.left ?? 0);
  const midY = (p1.y + p2.y) / 2 - (rect?.top ?? 0);
  const safeZoom = zoom.value > 0 ? zoom.value : 1;
  initialPinchWorldX = (midX - panX.value) / safeZoom;
  initialPinchWorldY = (midY - panY.value) / safeZoom;
}

function onWindowPointerMove(e: PointerEvent): void {
  if (activePointers.has(e.pointerId)) {
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  if (activePointers.size === 2 && initialPinchDistance > 0) {
    const pts = Array.from(activePointers.values());
    const p1 = pts[0];
    const p2 = pts[1];
    if (p1 && p2) {
      const currentDistance = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const factor = currentDistance / initialPinchDistance;
      const rect = viewportRectCache.get();
      const cont = store.continentMap;
      const minStudioZoom = cont
        ? Math.min(
            MIN_CONTINENT_STUDIO_ZOOM,
            computeContinentFitZoom(
              rect?.width || FALLBACK_STUDIO_VP_W,
              rect?.height || FALLBACK_STUDIO_VP_H,
              cont.width,
              cont.height
            )
          )
        : MIN_CONTINENT_STUDIO_ZOOM;
      const nextZoom = Math.max(
        minStudioZoom,
        Math.min(MAX_CONTINENT_STUDIO_ZOOM, initialPinchZoom * factor)
      );
      const midX = (p1.x + p2.x) / 2 - (rect?.left ?? 0);
      const midY = (p1.y + p2.y) / 2 - (rect?.top ?? 0);
      const clamped = clampViewportPan(
        midX - initialPinchWorldX * nextZoom,
        midY - initialPinchWorldY * nextZoom,
        nextZoom,
        {
          viewportWidth: rect && rect.width > 0 ? rect.width : 0,
          viewportHeight: rect && rect.height > 0 ? rect.height : 0,
          worldWidth: store.widthPx,
          worldHeight: store.heightPx
        }
      );
      zoom.value = nextZoom;
      panX.value = clamped.panX;
      panY.value = clamped.panY;
    }
  } else if (isPanning.value && activePointers.size === 1) {
    panX.value = e.clientX - panStart.value.x;
    panY.value = e.clientY - panStart.value.y;
  }
}

function onWindowPointerUp(e: PointerEvent): void {
  activePointers.delete(e.pointerId);
  if (activePointers.size === 1) {
    const remaining = Array.from(activePointers.values())[0];
    if (remaining) {
      isPanning.value = true;
      panStart.value = { x: remaining.x - panX.value, y: remaining.y - panY.value };
    }
  } else if (activePointers.size === 0) {
    stopPanning();
  }
}

function stopPanning(): void {
  isPanning.value = false;
  activePointers.clear();
  initialPinchDistance = 0;
  globalThis.removeEventListener('pointermove', onWindowPointerMove);
  globalThis.removeEventListener('pointerup', onWindowPointerUp);
  globalThis.removeEventListener('pointercancel', onWindowPointerUp);
}

function startViewportPanOrPinch(e: PointerEvent): void {
  activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (activePointers.size === 1) {
    activeCameraTween?.kill();
    activeCameraTween = null;
    isPanning.value = true;
    panStart.value = { x: e.clientX - panX.value, y: e.clientY - panY.value };
  } else if (activePointers.size === 2) {
    isPanning.value = false;
    const pts = Array.from(activePointers.values());
    if (pts[0] && pts[1]) initPinchGesture(pts[0], pts[1]);
  }
  globalThis.addEventListener('pointermove', onWindowPointerMove);
  globalThis.addEventListener('pointerup', onWindowPointerUp);
  globalThis.addEventListener('pointercancel', onWindowPointerUp);
}

function detachEntityDragListeners(): void {
  globalThis.removeEventListener('pointermove', onEntityDragMove);
  globalThis.removeEventListener('pointerup', onEntityDragEnd);
  globalThis.removeEventListener('pointercancel', onEntityDragCancel);
}

function onEntityDragMove(e: PointerEvent): void {
  if (!activeEntityDrag || e.pointerId !== activeEntityDrag.pointerId) return;
  if (activeEntityDrag.entityKind === 'territory_flag') {
    const floatPt = resolveViewportFloatTileCoords(e.clientX, e.clientY);
    if (!floatPt) return;
    setHoverViewportTileIfChanged({ x: Math.floor(floatPt.x), y: Math.floor(floatPt.y) });
    const maxW = store.continentMap?.width ?? floatPt.x;
    const maxH = store.continentMap?.height ?? floatPt.y;
    const nextX = clampFloatCoord(floatPt.x - activeEntityDrag.offsetTilesX, 0, maxW);
    const nextY = clampFloatCoord(floatPt.y - activeEntityDrag.offsetTilesY, 0, maxH);
    entityDragPreviewPos.value = { x: nextX, y: nextY };
    return;
  }
  const coords = resolveViewportTileCoords(e.clientX, e.clientY);
  if (!coords) return;
  setHoverViewportTileIfChanged(coords);
  const nextX = coords.x - activeEntityDrag.offsetTilesX;
  const nextY = coords.y - activeEntityDrag.offsetTilesY;
  const prev = entityDragPreviewPos.value;
  if (prev && prev.x === nextX && prev.y === nextY) return;
  entityDragPreviewPos.value = { x: nextX, y: nextY };
}

function onEntityDragEnd(e: PointerEvent): void {
  if (!activeEntityDrag || e.pointerId !== activeEntityDrag.pointerId) return;
  const preview = entityDragPreviewPos.value;
  const { startX, startY } = activeEntityDrag;
  activeEntityDrag = null;
  entityDragPreviewPos.value = null;
  detachEntityDragListeners();
  if (preview && (preview.x !== startX || preview.y !== startY)) {
    store.moveSelectedEntityTo(preview.x, preview.y);
  }
}

function onEntityDragCancel(): void {
  activeEntityDrag = null;
  entityDragPreviewPos.value = null;
  detachEntityDragListeners();
}

// ---------------------------------------------------------------------------
// Brush / Eraser / Stamp Stroke Handling
// ---------------------------------------------------------------------------
function applyBrushStrokeSegment(from: GridPoint2D | null, to: GridPoint2D): void {
  const applyAtPoint = (x: number, y: number): void => {
    if (store.activeTool === 'eraser') {
      store.eraseEntityOrOverlayAt(x, y);
    } else {
      store.applyBrushToolAt(x, y);
    }
  };

  if (!from || (from.x === to.x && from.y === to.y)) {
    applyAtPoint(to.x, to.y);
  } else {
    const pts = bresenhamLinePoints(from.x, from.y, to.x, to.y);
    for (let i = 1; i < pts.length; i++) {
      const pt = pts[i]!;
      applyAtPoint(pt.x, pt.y);
    }
  }
  lastDraggedTile = to;
  if (store.brushMode !== 'heal' && store.brushMode !== 'eyedropper') {
    store.lastStrokeEndPoint = to;
  }
}

function detachBrushWindowListeners(): void {
  globalThis.removeEventListener('pointermove', onHealingPointerMove);
  globalThis.removeEventListener('pointerup', onHealingPointerUp);
  globalThis.removeEventListener('pointercancel', onHealingPointerCancel);
}

function cancelBrushDragAndStartPinch(secondEvent: PointerEvent): void {
  const firstPointer = activeBrushPointer;
  detachBrushWindowListeners();
  isHealingDrag = false;
  lastDraggedTile = null;
  lineAnchorTile.value = null;
  activeBrushPointer = null;
  store.cancelActiveBrushStroke();

  if (!firstPointer) return;
  activePointers.clear();
  const p1 = { x: firstPointer.x, y: firstPointer.y };
  const p2 = { x: secondEvent.clientX, y: secondEvent.clientY };
  activePointers.set(firstPointer.pointerId, p1);
  activePointers.set(secondEvent.pointerId, p2);
  isPanning.value = false;
  initPinchGesture(p1, p2);
  globalThis.addEventListener('pointermove', onWindowPointerMove);
  globalThis.addEventListener('pointerup', onWindowPointerUp);
  globalThis.addEventListener('pointercancel', onWindowPointerUp);
}

let pendingBrushTarget: GridPoint2D | null = null;
let pendingBrushRafId: number | null = null;

function flushPendingBrushStroke(): void {
  if (pendingBrushRafId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(pendingBrushRafId);
  }
  pendingBrushRafId = null;
  const target = pendingBrushTarget;
  pendingBrushTarget = null;
  if (!target) return;
  if (lastDraggedTile && lastDraggedTile.x === target.x && lastDraggedTile.y === target.y) {
    return;
  }
  applyBrushStrokeSegment(lastDraggedTile, target);
}

function onHealingPointerMove(e: PointerEvent): void {
  if (!isHealingDrag || (activeBrushPointer && e.pointerId !== activeBrushPointer.pointerId)) {
    return;
  }
  activeBrushPointer = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
  const coords = resolveViewportTileCoords(e.clientX, e.clientY);
  setHoverViewportTileIfChanged(coords);
  if (!coords || lineAnchorTile.value) return;
  if (lastDraggedTile && lastDraggedTile.x === coords.x && lastDraggedTile.y === coords.y) {
    return;
  }
  pendingBrushTarget = coords;
  if (pendingBrushRafId === null) {
    if (typeof globalThis.requestAnimationFrame === 'function') {
      pendingBrushRafId = globalThis.requestAnimationFrame(() => {
        pendingBrushRafId = null;
        flushPendingBrushStroke();
      });
    } else {
      flushPendingBrushStroke();
    }
  }
}

function onHealingPointerUp(): void {
  flushPendingBrushStroke();
  if (lineAnchorTile.value) {
    const start = lineAnchorTile.value;
    const end = hoverViewportTile.value ?? start;
    isHealingDrag = false;
    lastDraggedTile = null;
    activeBrushPointer = null;
    detachBrushWindowListeners();
    if (start.x !== end.x || start.y !== end.y) {
      lineAnchorTile.value = null;
      store.paintLine(start, end);
    }
    return;
  }
  isHealingDrag = false;
  lastDraggedTile = null;
  activeBrushPointer = null;
  store.endHealingStroke();
  detachBrushWindowListeners();
}

function onHealingPointerCancel(): void {
  if (pendingBrushRafId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(pendingBrushRafId);
  }
  pendingBrushRafId = null;
  pendingBrushTarget = null;
  isHealingDrag = false;
  lastDraggedTile = null;
  lineAnchorTile.value = null;
  activeBrushPointer = null;
  store.cancelActiveBrushStroke();
  detachBrushWindowListeners();
}

function attachBrushWindowListeners(): void {
  globalThis.addEventListener('pointermove', onHealingPointerMove);
  globalThis.addEventListener('pointerup', onHealingPointerUp);
  globalThis.addEventListener('pointercancel', onHealingPointerCancel);
}

function handleActiveBrushPointerDown(e: PointerEvent, coords: GridPoint2D): void {
  hoverViewportTile.value = coords;

  if (e.altKey || store.brushMode === 'eyedropper') {
    store.eyedropAt(coords.x, coords.y);
    return;
  }
  if (store.brushMode === 'fill') {
    store.floodFillAt(coords.x, coords.y);
    return;
  }
  if (
    e.shiftKey &&
    store.lastStrokeEndPoint &&
    (store.brushMode === 'paint' || store.brushMode === 'line')
  ) {
    store.paintLine(store.lastStrokeEndPoint, coords);
    return;
  }
  if (store.brushMode === 'line') {
    if (lineAnchorTile.value) {
      const start = lineAnchorTile.value;
      lineAnchorTile.value = null;
      isHealingDrag = false;
      lastDraggedTile = null;
      activeBrushPointer = null;
      detachBrushWindowListeners();
      store.paintLine(start, coords);
      return;
    }
    lineAnchorTile.value = coords;
    isHealingDrag = true;
    lastDraggedTile = null;
    activeBrushPointer = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
    attachBrushWindowListeners();
    return;
  }

  isHealingDrag = true;
  lastDraggedTile = null;
  activeBrushPointer = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
  store.beginHealingStroke();
  applyBrushStrokeSegment(null, coords);
  attachBrushWindowListeners();
}

function handleViewportPointerMove(e: PointerEvent): void {
  lastViewportPointer = { x: e.clientX, y: e.clientY, pointerType: e.pointerType };
  if (!isHealingDrag && !activeEntityDrag) {
    setHoverViewportTileIfChanged(resolveViewportTileCoords(e.clientX, e.clientY));
  }
}

function shouldIgnoreViewportPointerDown(target: HTMLElement | null): boolean {
  return Boolean(
    target?.closest('.viewport-fab-controls') ||
    target?.closest('.poi-node-item') ||
    target?.closest('.studio-gate-obstacle-btn') ||
    target?.closest('.studio-box-rect') ||
    target?.closest('.studio-box-handle') ||
    target?.closest('.studio-territory-flag-pin') ||
    target?.closest('.route-waypoint-handle') ||
    target?.closest('.route-waypoint-insert-btn') ||
    (!store.isHealingBrushActive && target?.closest('.defect-marker-item')) ||
    target?.closest('.line-mode-hud-banner')
  );
}

function handlePointerDown(e: PointerEvent): void {
  viewportRectCache.measure();

  if (activeEntityDrag && e.pointerType === 'touch' && e.pointerId !== activeEntityDrag.pointerId) {
    onEntityDragCancel();
    startViewportPanOrPinch(e);
    return;
  }

  if (
    isHealingDrag &&
    e.pointerType === 'touch' &&
    activeBrushPointer &&
    e.pointerId !== activeBrushPointer.pointerId
  ) {
    cancelBrushDragAndStartPinch(e);
    return;
  }

  if (shouldIgnoreViewportPointerDown(e.target as HTMLElement | null)) {
    return;
  }

  // Middle click, Space-pan, or Hand tool always pans
  if (e.button === 1 || isSpacePanDown.value || store.activeTool === 'hand') {
    startViewportPanOrPinch(e);
    return;
  }

  const isPrimary = e.button === 0 || e.pointerType === 'touch';
  if (!isPrimary) return;

  const coords = resolveViewportTileCoords(e.clientX, e.clientY);
  if (!coords) {
    startViewportPanOrPinch(e);
    return;
  }

  if (e.altKey) {
    store.eyedropAt(coords.x, coords.y);
    return;
  }

  // Universal Select / Drag Tool (`V`)
  if (store.activeTool === 'select') {
    if (store.isPlacingPoiMode) {
      store.createPoiAt(coords.x, coords.y);
      return;
    }
    const hit = store.selectEntityAt(coords.x, coords.y);
    if (hit) {
      const dragAnchor =
        hit.kind === 'territory_flag'
          ? (resolveViewportFloatTileCoords(e.clientX, e.clientY) ?? coords)
          : coords;
      activeEntityDrag = {
        pointerId: e.pointerId,
        entityKind: hit.kind,
        offsetTilesX: dragAnchor.x - hit.x,
        offsetTilesY: dragAnchor.y - hit.y,
        startX: hit.x,
        startY: hit.y
      };
      entityDragPreviewPos.value = { x: hit.x, y: hit.y };
      globalThis.addEventListener('pointermove', onEntityDragMove);
      globalThis.addEventListener('pointerup', onEntityDragEnd);
      globalThis.addEventListener('pointercancel', onEntityDragCancel);
      return;
    }
    store.clearEntitySelection();
    startViewportPanOrPinch(e);
    return;
  }

  // Canonical Asset Stamper (`S`)
  if (store.activeTool === 'stamp') {
    if (store.activeStampAsset) {
      store.stampActiveAssetAt(coords.x, coords.y);
    } else {
      store.activeRightTab = 'assets';
      store.isRightPanelCollapsed = false;
    }
    return;
  }

  // Brush / Line / Fill / Eyedropper / Heal / Eraser
  if (store.isHealingBrushActive || store.activeTool === 'eraser') {
    handleActiveBrushPointerDown(e, coords);
    return;
  }

  startViewportPanOrPinch(e);
}

async function exportPng(): Promise<void> {
  const blob = await chunkEngine.exportFullMapToBlob();
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `region_${store.seed}_${Temporal.Now.instant().epochMilliseconds}.png`;
  a.click();
  URL.revokeObjectURL(url);
}

function attachGlobalKeyboardListeners(): void {
  if (globalKeyboardListenersAttached) return;
  globalKeyboardListenersAttached = true;
  globalThis.addEventListener('keydown', handleKeyDown);
  globalThis.addEventListener('keyup', handleKeyUp);
  globalThis.addEventListener('blur', handleWindowBlur);
}

function detachGlobalKeyboardListeners(): void {
  if (!globalKeyboardListenersAttached) return;
  globalKeyboardListenersAttached = false;
  globalThis.removeEventListener('keydown', handleKeyDown);
  globalThis.removeEventListener('keyup', handleKeyUp);
  globalThis.removeEventListener('blur', handleWindowBlur);
}

function handleStudioVisibilityChange(): void {
  if (typeof document === 'undefined') return;
  if (document.hidden) {
    cancelScheduledComposite();
    clearKeyboardPanState();
    return;
  }
  if (isStudioViewActive && store.continentMap) {
    scheduleViewportComposite();
  }
}

onMounted(() => {
  isStudioViewActive = true;
  skipNextActivatedSync = true;
  attachGlobalKeyboardListeners();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleStudioVisibilityChange);
  }
  if (typeof ResizeObserver !== 'undefined' && viewportContainerRef.value) {
    viewportResizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && entry.contentRect.width > 0 && entry.contentRect.height > 0) {
        viewportRectCache.setObservedSize(entry.contentRect.width, entry.contentRect.height);
        return;
      }
      measureViewportSize();
    });
    viewportResizeObserver.observe(viewportContainerRef.value);
  } else {
    measureViewportSize();
  }
  officialRasterLoader.loadUrl(store.officialRasterImageUrl);
  if (!store.continentMap) {
    store.executeGenerationNow();
  } else {
    syncFullMapIntoChunkEngine();
  }
});

onActivated(() => {
  isStudioViewActive = true;
  attachGlobalKeyboardListeners();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleStudioVisibilityChange);
  }
  if (skipNextActivatedSync) {
    skipNextActivatedSync = false;
    return;
  }
  measureViewportSize();
  officialRasterLoader.loadUrl(store.officialRasterImageUrl);
  if (store.continentMap) {
    syncFullMapIntoChunkEngine();
  }
});

onDeactivated(() => {
  isStudioViewActive = false;
  skipNextActivatedSync = false;
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleStudioVisibilityChange);
  }
  officialRasterLoader.clear();
  cancelScheduledComposite();
  chunkEngine.clearCache();
  if (canvasRef.value) {
    canvasRef.value.width = 0;
    canvasRef.value.height = 0;
  }
  activeCameraTween?.kill();
  activeCameraTween = null;
  clearKeyboardPanState();
  detachGlobalKeyboardListeners();
  stopPanning();
  onHealingPointerCancel();
  onEntityDragCancel();
});

onUnmounted(() => {
  isStudioViewActive = false;
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleStudioVisibilityChange);
  }
  officialRasterLoader.clear();
  cancelScheduledComposite();
  chunkEngine.dispose();
  viewportResizeObserver?.disconnect();
  viewportResizeObserver = null;
  viewportRectCache.clear();
  activeCameraTween?.kill();
  activeCameraTween = null;
  clearKeyboardPanState();
  detachGlobalKeyboardListeners();
  stopPanning();
  onHealingPointerCancel();
  onEntityDragCancel();
});
</script>

<template>
  <div class="regional-studio-container">
    <!-- Top Photoshop Dual Header -->
    <StudioTopBar
      :zoom="zoom"
      @zoom-in="zoomIn"
      @zoom-out="zoomOut"
      @reset-view="resetView"
      @export-png="exportPng"
      @navigate="(tool) => emit('navigate', tool)"
    />
    <StudioToolOptionsBar />

    <!-- Main 3-Column Photoshop Workspace -->
    <div class="studio-workspace-body">
      <!-- Left Vertical Tool Rail -->
      <StudioToolRail />

      <!-- Center Maximum-Area Map Canvas Viewport -->
      <main
        ref="viewportContainerRef"
        class="studio-viewport-container"
        :class="[viewportCursorClass, { 'is-healing-active': store.isHealingBrushActive }]"
        @wheel="handleWheel"
        @pointerdown="handlePointerDown"
        @pointermove="handleViewportPointerMove"
        @pointerleave="hoverViewportTile = null"
      >
        <div class="viewport-world-stage">
          <!-- Layer 1: Viewport-Sized 60 FPS Chunked Pixel-Art Canvas (~4 MB) -->
          <canvas
            v-show="store.displayMode !== 'pokégear' && store.displayMode !== 'boxes_only'"
            id="canvas-continent-terrain"
            ref="canvasRef"
            class="viewport-terrain-canvas"
          />

          <div class="transformed-world-layer" :style="transformStyle">
            <!-- Layer 2: Interactive SVG Route & POI Network Overlay -->
            <RegionalNetworkSvgOverlay
              v-if="store.layerVisibility.network"
              class="world-svg-overlay"
              :style="{
                width: `${store.widthPx}px`,
                height: `${store.heightPx}px`
              }"
            />

            <!-- Layer 3: Universal Photoshop Entity Selection, Drag Ghost & Stamp Preview -->
            <StudioEntitySelectionOverlay
              :hover-tile="hoverViewportTile"
              :drag-preview-pos="entityDragPreviewPos"
            />

            <!-- Layer 3b: Draggable Route-Gate Obstacles Overlay -->
            <StudioRouteGateObstaclesOverlay
              v-if="store.layerVisibility.network"
              :resolve-tile-from-client="resolveViewportTileCoords"
            />

            <!-- Layer 3c: Interactive Parcel Boxes & Territory Flag Pins -->
            <StudioBoxesAndFlagsOverlay
              v-if="store.isEditingBoxesAndFlags && store.layerVisibility.network"
              :resolve-float-tile="resolveViewportFloatTileCoords"
            />

            <!-- Layer 4: Brush Line Preview & Visual Reticle -->
            <svg
              v-if="linePreviewCoords"
              aria-hidden="true"
              class="brush-line-preview-svg"
              :viewBox="`0 0 ${store.widthPx} ${store.heightPx}`"
              :style="{
                width: `${store.widthPx}px`,
                height: `${store.heightPx}px`
              }"
            >
              <line
                :x1="linePreviewCoords.x1"
                :y1="linePreviewCoords.y1"
                :x2="linePreviewCoords.x2"
                :y2="linePreviewCoords.y2"
                :stroke-width="store.brushSize * CANVAS_TILE_SIZE"
                class="brush-line-preview-band"
              />
              <line
                :x1="linePreviewCoords.x1"
                :y1="linePreviewCoords.y1"
                :x2="linePreviewCoords.x2"
                :y2="linePreviewCoords.y2"
                class="brush-line-preview-stroke"
              />
            </svg>

            <div
              v-if="store.isHealingBrushActive && lineAnchorTile"
              id="line-anchor-reticle"
              class="healing-brush-anchor-reticle"
              :class="{ 'is-circle': store.brushShape === 'circle' }"
              :style="lineAnchorStyle"
            >
              <span class="anchor-badge"><span class="emoji">📍</span> 1</span>
            </div>

            <div
              v-if="store.isHealingBrushActive && hoverViewportTile"
              class="healing-brush-reticle"
              :class="{
                'is-circle': store.brushShape === 'circle',
                'is-paint': store.brushMode !== 'heal' && store.brushMode !== 'eyedropper',
                'is-eyedropper': store.brushMode === 'eyedropper'
              }"
              :style="reticleStyle"
            />
          </div>
        </div>

        <!-- Step-by-Step Banner when Line Mode is Active -->
        <div
          v-if="store.isHealingBrushActive && store.brushMode === 'line'"
          id="line-mode-hud-banner"
          class="line-mode-hud-banner"
          :class="{ 'has-anchor': Boolean(lineAnchorTile) }"
          @pointerdown.stop
        >
          <template v-if="lineAnchorTile">
            <span
              ><span class="emoji">📍</span> Punto 1 ({{ lineAnchorTile.x }},
              {{ lineAnchorTile.y }}): haz clic en el Punto 2.</span
            >
            <button
              id="btn-cancel-line-anchor"
              type="button"
              class="line-cancel-btn"
              @click="onHealingPointerCancel"
            >
              Cancelar (Esc)
            </button>
          </template>
          <template v-else>
            <span
              ><span class="emoji">📏</span> Modo Línea: haz clic en Punto 1 y luego Punto 2 (o
              arrastra).</span
            >
          </template>
        </div>

        <!-- Non-Blocking Async Progress Pill -->
        <div v-if="store.isBusy" id="viewport-async-status" class="viewport-async-pill">
          <span v-gsap-loop="{ effect: 'pulse', active: store.isBusy }" class="status-dot" />
          <span class="status-text">{{ store.statusLabel }}</span>
        </div>

        <!-- Compact Corner Zoom Controls (Touch & Quick Access) -->
        <aside class="viewport-fab-controls">
          <button
            id="btn-viewport-zoom-in"
            type="button"
            class="ctrl-fab"
            aria-label="Acercar mapa"
            title="Acercar"
            @click="zoomIn"
          >
            <span class="emoji">➕</span>
          </button>
          <button
            id="btn-viewport-zoom-out"
            type="button"
            class="ctrl-fab"
            aria-label="Alejar mapa"
            title="Alejar"
            @click="zoomOut"
          >
            <span class="emoji">➖</span>
          </button>
          <button
            id="btn-viewport-reset"
            type="button"
            class="ctrl-fab"
            aria-label="Centrar vista"
            title="Centrar vista"
            @click="resetView"
          >
            <span class="emoji">🎯</span>
          </button>
        </aside>
      </main>

      <!-- Right Collapsible Tabbed Panel (Capas / Assets / Propiedades / Generador) -->
      <StudioRightPanel />
    </div>

    <!-- Bottom Thin Photoshop Status Bar -->
    <StudioStatusBar :hover-tile="hoverViewportTile" :zoom="zoom" />
  </div>
</template>

<style scoped lang="scss">
.regional-studio-container {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background: var(--slate-900);
  color: var(--slate-50);
  overflow: hidden;
  user-select: none;
}

.studio-workspace-body {
  position: relative;
  display: flex;
  min-height: 0;
  flex: 1;
  overflow: hidden;
}

.studio-viewport-container {
  position: relative;
  min-width: 0;
  height: 100%;
  background: var(--slate-900);
  flex: 1;
  overflow: clip;
  user-select: none;
  touch-action: none;

  &.cursor-grab {
    cursor: grab;
  }

  &.cursor-grabbing {
    cursor: grabbing;
  }

  &.cursor-select {
    cursor: default;
  }

  &.cursor-stamp {
    cursor: copy;
  }

  &.cursor-crosshair {
    cursor: crosshair;
  }
}

.viewport-world-stage {
  position: absolute;
  overflow: clip;
  inset: 0;
  contain: strict;
  pointer-events: none;
}

.viewport-terrain-canvas {
  position: absolute;
  width: 100%;
  height: 100%;
  inset: 0;
  image-rendering: crisp-edges;
  image-rendering: pixelated;
  pointer-events: none;
}

.transformed-world-layer {
  position: absolute;
  top: 0;
  left: 0;
  contain: layout style;
  pointer-events: none;

  .world-svg-overlay {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
  }

  .brush-line-preview-svg {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;

    .brush-line-preview-band {
      opacity: 0.28;
      stroke: var(--sky);
      stroke-linecap: square;
    }

    .brush-line-preview-stroke {
      opacity: 0.95;
      stroke: var(--amber);
      stroke-width: 6;
      stroke-linecap: round;
      stroke-dasharray: 12 8;
    }
  }

  .healing-brush-anchor-reticle {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    border: 3px solid var(--amber);
    border-radius: $radius-sm;
    background: Rgb(251 191 36 / 28%);
    pointer-events: none;

    &.is-circle {
      border-radius: $radius-full;
    }

    .anchor-badge {
      padding: $spacing-2xs $spacing-xs;
      border-radius: $radius-full;
      background: var(--slate-900);
      color: var(--amber);
      font-size: var(--font-11);
      font-weight: $font-weight-bold;
      transform: Translatey(-110%);
      white-space: nowrap;
    }
  }

  .healing-brush-reticle {
    position: absolute;
    top: 0;
    left: 0;
    border: 2px dashed var(--emerald-400);
    border-radius: $radius-sm;
    background: Rgb(16 185 129 / 14%);
    pointer-events: none;

    &.is-paint {
      background: Rgb(56 189 248 / 16%);
      border-color: var(--sky);
    }

    &.is-eyedropper {
      background: Rgb(251 191 36 / 16%);
      border-color: var(--amber);
    }

    &.is-circle {
      border-radius: $radius-full;
    }
  }
}

.viewport-fab-controls {
  position: absolute;
  right: $spacing-md;
  bottom: $spacing-md;
  z-index: calc(var(--z-map-floor) + 15);
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;

  .ctrl-fab {
    display: flex;
    justify-content: center;
    align-items: center;
    width: 34px;
    height: 34px;
    border: 1px solid var(--slate-700);
    border-radius: $radius-md;
    background: var(--slate-900);
    color: var(--white);
    font-size: var(--font-13);
    cursor: pointer;

    @media (width <= 768px) {
      width: 44px;
      height: 44px;
      font-size: var(--font-16);
    }

    &:hover {
      background: var(--slate-800);
      border-color: var(--sky);
    }
  }
}

.line-mode-hud-banner {
  position: absolute;
  top: $spacing-md;
  left: 50%;
  z-index: calc(var(--z-map-floor) + 18);
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: $spacing-xs;
  max-width: calc(100% - 24px);
  padding: $spacing-xs $spacing-md;
  border: 1px solid var(--sky);
  border-radius: $radius-lg;
  background: var(--slate-900);
  color: var(--slate-50);
  font-size: var(--font-11);
  text-align: center;
  transform: Translatex(-50%);

  &.has-anchor {
    border-color: var(--amber);
  }

  .line-cancel-btn {
    padding: $spacing-2xs $spacing-xs;
    border: 1px solid var(--amber);
    border-radius: $radius-sm;
    background: Rgb(251 191 36 / 18%);
    color: var(--amber);
    font-size: var(--font-10);
    font-weight: $font-weight-bold;
    cursor: pointer;
  }
}

.viewport-async-pill {
  position: absolute;
  bottom: $spacing-md;
  left: $spacing-md;
  z-index: calc(var(--z-map-floor) + 15);
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-xs $spacing-sm;
  border: 1px solid var(--sky);
  border-radius: $radius-full;
  background: var(--slate-900);
  color: var(--slate-50);
  font-size: var(--font-11);
  font-weight: $font-weight-bold;
  pointer-events: none;

  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: $radius-full;
    background: var(--sky);
    flex-shrink: 0;
  }
}
</style>
