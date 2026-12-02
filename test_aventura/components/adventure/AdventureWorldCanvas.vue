<script setup lang="ts">
/**
 * test_aventura/components/adventure/AdventureWorldCanvas.vue
 *
 * FULL-VIEWPORT 32PX/TILE GBA WORLD RENDERER FOR CROQUIS KANTO
 *
 * Shares the live Continent Studio Pinia SSoT (`useRegionalContinentStudioStore`) and
 * renders the generated world at 60 FPS using `ChunkedMapViewportEngine` (16x16-tile LRU chunks).
 * Overlays synchronized world-space layers:
 *   1. SVG GPS planned route preview along real generated road/sea waypoints.
 *   2. Compact POI pins (`#node-<id>`) preserving E2E selector compatibility.
 *   3. Clickable city building hotspots (PokéCenter, Gym, Shop, Lab, Landmarks) when parked.
 *   4. GPU-accelerated Red + Companion sprite token (`#player-token`).
 *   5. Day/Night + Fog atmospheric overlays and `onDeactivated` VRAM disposal.
 */

import type { DisplayText } from '@francogp/auditor';
import { gsap } from 'gsap';
import {
  computed,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  ref,
  useTemplateRef,
  watch
} from 'vue';

import {
  CANVAS_TILE_SIZE,
  VIEWPORT_ZOOM_IN_STEP,
  VIEWPORT_ZOOM_OUT_STEP
} from '../../config/studioConstants.ts';
import { resolveCenteredRoutePixelPoints } from '../../logic/adventure/continentAdventureGraph.ts';
import {
  resolvePlayerMotionMode,
  resolvePlayerSpriteUrl,
  type SpriteFrameIndex
} from '../../logic/adventure/playerSpriteAnimator.ts';
import { ChunkedMapViewportEngine } from '../../logic/map/canvasChunkedViewport.ts';
import {
  computeContinentFitZoom,
  computePlayerBeaconScale,
  selectViewportLodTier
} from '../../logic/map/canvasLodTileRasterizer.ts';
import {
  buildStudioRenderLayers,
  type DirtyRectRenderLayers
} from '../../logic/map/canvasViewportBlitter.ts';
import {
  clampViewportPan,
  computeAnchoredViewportZoom,
  createViewportRectCache
} from '../../logic/utils/svgCoordinateUtils.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type {
  AdventureBuildingHotspot,
  AdventurePlannedRoute,
  AdventureWorldGraph,
  AdventureWorldNode,
  BuildingInteractionEvent
} from '../../types/adventure/continentAdventureTypes.ts';
import type { ParcelBoxRect, SpriteFacingDirection } from '../../types/map/poiTypes.ts';

const HALF_TILE_PX = CANVAS_TILE_SIZE / 2;
const MIN_ADVENTURE_ZOOM = 0.12;
const MAX_ADVENTURE_ZOOM = 2.5;
const BUTTON_ZOOM_FACTOR = 1.25;
const CAMERA_TWEEN_DURATION_SEC = 0.45;
const DRAG_CLICK_THRESHOLD_PX = 8;
const PIXEL_ART_CANVAS_DPR = 1;
const BACKGROUND_PREWARM_DELAY_SEC = 0.06;
const BACKGROUND_PREWARM_BUDGET_MS = 3.5;
const PREWARM_OVERSCAN_CHUNKS = 1;
const FALLBACK_VIEWPORT_WIDTH_PX = 1280;
const FALLBACK_VIEWPORT_HEIGHT_PX = 720;
const BASE_PLAYER_SPRITE_PX = 44;
const MAX_PIN_INVERSE_SCALE = 4.5;
const MIN_PIN_INVERSE_SCALE = 1;

const props = defineProps<{
  readonly graph: AdventureWorldGraph | null;
  readonly currentNodeId: DisplayText;
  readonly discoveredSet: ReadonlySet<DisplayText>;
  readonly currentSwarmNodeId: DisplayText | null;
  readonly isMoving: boolean;
  readonly isHunting: boolean;
  readonly isParked: boolean;
  readonly isPlanning: boolean;
  readonly isFlying: boolean;
  readonly isSurfing: boolean;
  readonly hasBike: boolean;
  readonly playerDirection: SpriteFacingDirection;
  readonly walkFrame: SpriteFrameIndex;
  readonly playerPixelX: number;
  readonly playerPixelY: number;
  readonly playerOpacity: number;
  readonly activeCompanion: string;
  readonly companionSpriteUrl: string;
  readonly plannedRoutes: readonly AdventurePlannedRoute[];
  readonly selectedPlanIndex: number;
  readonly buildingHotspots: readonly AdventureBuildingHotspot[];
  readonly currentLocationBoxes: readonly ParcelBoxRect[];
  readonly dayNightOverlayColor: string;
  readonly isFogActive: boolean;
}>();

const emit = defineEmits<{
  (e: 'select-poi', poiId: DisplayText): void;
  (e: 'building-interact', payload: BuildingInteractionEvent): void;
  (e: 'user-pan-start'): void;
}>();

const store = useRegionalContinentStudioStore();

const viewportRef = useTemplateRef<HTMLElement>('viewportRef');
const canvasRef = useTemplateRef<HTMLCanvasElement>('canvasRef');
const worldOverlayRef = useTemplateRef<HTMLElement>('worldOverlayRef');
const playerTokenRef = useTemplateRef<HTMLElement>('playerTokenRef');
const playerSpriteImgRef = useTemplateRef<HTMLImageElement>('playerSpriteImgRef');
const viewportWidth = ref<number>(0);
const viewportHeight = ref<number>(0);

const zoom = ref<number>(1.0);
const panX = ref<number>(0);
const panY = ref<number>(0);
const isPanning = ref<boolean>(false);

let isViewActive = true;
let activeCameraTween: gsap.core.Tween | null = null;
let backgroundPrewarmTimer: gsap.core.Tween | null = null;
let activeRoutePrewarmPoints: readonly { readonly x: number; readonly y: number }[] = [];
let suppressNextCameraWatchComposite = false;
let viewportResizeObserver: ResizeObserver | null = null;
let pendingCompositeRafId: number | null = null;
let didDragMove = false;
let suppressNextBoxClick = false;
let dragOriginX = 0;
let dragOriginY = 0;
let panOriginX = 0;
let panOriginY = 0;

const activePointers = new Map<number, { x: number; y: number }>();
let initialPinchDistance = 0;
let initialPinchZoom = 1.0;
let initialPinchWorldX = 0;
let initialPinchWorldY = 0;

const worldWidthPx = computed<number>(() => props.graph?.widthPx ?? store.widthPx);
const worldHeightPx = computed<number>(() => props.graph?.heightPx ?? store.heightPx);

const effectiveMinZoom = computed<number>(() => {
  const vpW = viewportWidth.value || FALLBACK_VIEWPORT_WIDTH_PX;
  const vpH = viewportHeight.value || FALLBACK_VIEWPORT_HEIGHT_PX;
  const tilesW =
    store.continentMap?.width ?? Math.max(1, Math.round(worldWidthPx.value / CANVAS_TILE_SIZE));
  const tilesH =
    store.continentMap?.height ?? Math.max(1, Math.round(worldHeightPx.value / CANVAS_TILE_SIZE));
  return Math.min(MIN_ADVENTURE_ZOOM, computeContinentFitZoom(vpW, vpH, tilesW, tilesH));
});

const playerBeaconScale = computed<number>(() =>
  computePlayerBeaconScale(zoom.value, BASE_PLAYER_SPRITE_PX)
);

const isOrbitBeaconActive = computed<boolean>(
  () => !props.isParked && selectViewportLodTier(zoom.value) !== 'detail'
);

const pinInverseScale = computed<number>(() => {
  const safeZoom = Math.max(zoom.value, effectiveMinZoom.value);
  return Math.min(Math.max(1 / safeZoom, MIN_PIN_INVERSE_SCALE), MAX_PIN_INVERSE_SCALE);
});

const worldTransformStyle = computed(() => ({
  width: `${worldWidthPx.value}px`,
  height: `${worldHeightPx.value}px`,
  transform: `translate3d(${panX.value}px, ${panY.value}px, 0) scale(${zoom.value})`,
  '--adventure-pin-scale': String(pinInverseScale.value),
  '--adventure-player-scale': String(playerBeaconScale.value)
}));

const playerTokenStyle = computed(() => ({
  transform: `translate3d(${props.playerPixelX}px, ${props.playerPixelY}px, 0) translate3d(-50%, -65%, 0)`,
  opacity: props.playerOpacity
}));

const playerSpriteSrc = computed<string>(() => {
  const mode = resolvePlayerMotionMode({
    isHunting: props.isHunting,
    isMoving: props.isMoving,
    isFlying: props.isFlying,
    isSurfing: props.isSurfing,
    hasBike: props.hasBike
  });
  return resolvePlayerSpriteUrl(mode, props.playerDirection, props.walkFrame);
});

const playerSpriteAlt = computed<string>(() => {
  if (props.isHunting) return 'Cazando';
  if (props.isMoving && props.isFlying) return 'Volando';
  if (props.isSurfing) return 'Surf';
  if (props.hasBike) return 'Bici';
  return 'Caminando';
});

const visibleBuildingHotspots = computed<readonly AdventureBuildingHotspot[]>(() => {
  if (props.isMoving || props.isHunting || props.isPlanning) return [];
  return props.buildingHotspots;
});

function buildCurrentRenderLayers(): DirtyRectRenderLayers {
  return buildStudioRenderLayers(store);
}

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
  () => viewportRef.value,
  (w, h) => {
    viewportWidth.value = w;
    viewportHeight.value = h;
  }
);

function measureViewportSize(): void {
  viewportRectCache.measure();
}

function cancelScheduledPrewarm(): void {
  backgroundPrewarmTimer?.kill();
  backgroundPrewarmTimer = null;
}

function scheduleBackgroundPrewarm(): void {
  if (!isViewActive || backgroundPrewarmTimer !== null || !store.continentMap) return;
  backgroundPrewarmTimer = gsap.delayedCall(BACKGROUND_PREWARM_DELAY_SEC, () => {
    backgroundPrewarmTimer = null;
    if (!isViewActive || !store.continentMap) return;

    let remainingCold = 0;
    if (activeRoutePrewarmPoints.length > 0) {
      remainingCold += chunkEngine.prewarmWorldPoints(
        activeRoutePrewarmPoints,
        BACKGROUND_PREWARM_BUDGET_MS
      );
    }
    if (viewportWidth.value > 0 && viewportHeight.value > 0) {
      remainingCold += chunkEngine.prewarmVisibleOverscan(
        {
          panX: panX.value,
          panY: panY.value,
          zoom: zoom.value,
          viewportWidth: viewportWidth.value,
          viewportHeight: viewportHeight.value
        },
        PREWARM_OVERSCAN_CHUNKS,
        BACKGROUND_PREWARM_BUDGET_MS
      );
    }
    if (remainingCold > 0) {
      scheduleBackgroundPrewarm();
    }
  });
}

function compositeViewportNow(): void {
  if (!isViewActive) return;
  const canvas = canvasRef.value;
  if (!canvas || !store.continentMap) return;

  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) {
    measureViewportSize();
  }
  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) return;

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

  if (stats.pendingChunks > 0 && !stats.loadingImages) {
    scheduleViewportComposite();
  } else if (stats.pendingChunks === 0 && !stats.loadingImages) {
    scheduleBackgroundPrewarm();
  }
}

function scheduleViewportComposite(): void {
  if (!isViewActive || pendingCompositeRafId !== null) return;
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
  if (!isViewActive) return;
  const continent = store.continentMap;
  if (!continent) return;
  cancelScheduledPrewarm();
  chunkEngine.setMapData(continent, buildCurrentRenderLayers(), store.rawPreviewBuffer);
  scheduleViewportComposite();
}

function releaseCanvasVram(): void {
  cancelScheduledComposite();
  cancelScheduledPrewarm();
  chunkEngine.dispose();
  const canvas = canvasRef.value;
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function clampPanForZoom(
  rawPanX: number,
  rawPanY: number,
  targetZoom: number
): { readonly panX: number; readonly panY: number } {
  return clampViewportPan(rawPanX, rawPanY, targetZoom, {
    viewportWidth: viewportWidth.value || FALLBACK_VIEWPORT_WIDTH_PX,
    viewportHeight: viewportHeight.value || FALLBACK_VIEWPORT_HEIGHT_PX,
    worldWidth: worldWidthPx.value,
    worldHeight: worldHeightPx.value
  });
}

function computeCenteredCamera(
  worldX: number,
  worldY: number,
  targetZoom: number
): { readonly panX: number; readonly panY: number; readonly zoom: number } {
  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) {
    measureViewportSize();
  }
  const vpW = viewportWidth.value || FALLBACK_VIEWPORT_WIDTH_PX;
  const vpH = viewportHeight.value || FALLBACK_VIEWPORT_HEIGHT_PX;
  const clampedZoom = Math.min(Math.max(targetZoom, effectiveMinZoom.value), MAX_ADVENTURE_ZOOM);
  const rawPanX = vpW / 2 - worldX * clampedZoom;
  const rawPanY = vpH / 2 - worldY * clampedZoom;
  const clamped = clampPanForZoom(rawPanX, rawPanY, clampedZoom);
  return { panX: clamped.panX, panY: clamped.panY, zoom: clampedZoom };
}

/**
 * Zero-reflow 60 FPS camera-follow tick used by GSAP during travel.
 * Synchronizes canvas blit + overlay transform + player token transform in the same frame.
 */
function followWorldPoint(
  worldX: number,
  worldY: number,
  playerOpacity?: number,
  spriteSrc?: string
): void {
  const dest = computeCenteredCamera(worldX, worldY, zoom.value);
  suppressNextCameraWatchComposite = true;
  panX.value = dest.panX;
  panY.value = dest.panY;

  if (worldOverlayRef.value) {
    worldOverlayRef.value.style.transform = `translate3d(${dest.panX}px, ${dest.panY}px, 0) scale(${zoom.value})`;
  }
  if (playerTokenRef.value) {
    playerTokenRef.value.style.transform = `translate3d(${worldX}px, ${worldY}px, 0) translate3d(-50%, -65%, 0)`;
    if (playerOpacity !== undefined) {
      playerTokenRef.value.style.opacity = String(playerOpacity);
    }
  }
  if (
    spriteSrc &&
    playerSpriteImgRef.value &&
    playerSpriteImgRef.value.getAttribute('src') !== spriteSrc
  ) {
    playerSpriteImgRef.value.src = spriteSrc;
  }

  cancelScheduledComposite();
  compositeViewportNow();
}

function prewarmRoute(points: readonly { readonly x: number; readonly y: number }[]): void {
  activeRoutePrewarmPoints = points;
  if (!isViewActive || !store.continentMap || points.length === 0) return;
  const remaining = chunkEngine.prewarmWorldPoints(points, BACKGROUND_PREWARM_BUDGET_MS);
  if (remaining > 0) {
    scheduleBackgroundPrewarm();
  }
}

function centerCameraOn(worldX: number, worldY: number, animate = true, targetZoom?: number): void {
  activeCameraTween?.kill();
  activeCameraTween = null;

  const dest = computeCenteredCamera(worldX, worldY, targetZoom ?? zoom.value);
  if (!animate) {
    zoom.value = dest.zoom;
    panX.value = dest.panX;
    panY.value = dest.panY;
    scheduleViewportComposite();
    return;
  }

  const cameraProxy = { panX: panX.value, panY: panY.value, zoom: zoom.value };
  activeCameraTween = gsap.to(cameraProxy, {
    panX: dest.panX,
    panY: dest.panY,
    zoom: dest.zoom,
    duration: CAMERA_TWEEN_DURATION_SEC,
    ease: 'power2.out',
    onUpdate: () => {
      panX.value = cameraProxy.panX;
      panY.value = cameraProxy.panY;
      zoom.value = cameraProxy.zoom;
    },
    onComplete: () => {
      activeCameraTween = null;
    }
  });
}

function frameRoutePoints(
  points: readonly { readonly x: number; readonly y: number }[],
  animate = true
): void {
  if (points.length === 0) return;
  measureViewportSize();
  const vpW = viewportWidth.value || FALLBACK_VIEWPORT_WIDTH_PX;
  const vpH = viewportHeight.value || FALLBACK_VIEWPORT_HEIGHT_PX;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const padPx = 220;
  const spanX = Math.max(320, maxX - minX + padPx * 2);
  const spanY = Math.max(320, maxY - minY + padPx * 2);
  const usableW = Math.max(240, vpW - 80);
  const usableH = Math.max(240, vpH - 260);
  const fitZoom = Math.min(usableW / spanX, usableH / spanY, 1.15);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  centerCameraOn(centerX, centerY, animate, Math.max(fitZoom, effectiveMinZoom.value));
}

function applyAnchoredZoom(targetZoom: number, anchorX?: number, anchorY?: number): void {
  activeCameraTween?.kill();
  activeCameraTween = null;
  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) {
    measureViewportSize();
  }

  const next = computeAnchoredViewportZoom({
    currentZoom: zoom.value,
    targetZoom,
    currentPanX: panX.value,
    currentPanY: panY.value,
    anchorX: anchorX ?? viewportWidth.value / 2,
    anchorY: anchorY ?? viewportHeight.value / 2,
    viewportWidth: viewportWidth.value,
    viewportHeight: viewportHeight.value,
    worldWidth: worldWidthPx.value,
    worldHeight: worldHeightPx.value,
    minZoom: effectiveMinZoom.value,
    maxZoom: MAX_ADVENTURE_ZOOM
  });
  zoom.value = next.zoom;
  panX.value = next.panX;
  panY.value = next.panY;
}

function zoomIn(): void {
  if (props.isMoving || props.isHunting) return;
  applyAnchoredZoom(zoom.value * BUTTON_ZOOM_FACTOR);
}

function zoomOut(): void {
  if (props.isMoving || props.isHunting) return;
  emit('user-pan-start');
  applyAnchoredZoom(zoom.value / BUTTON_ZOOM_FACTOR);
}

function handleWheel(event: WheelEvent): void {
  if (props.isMoving || props.isHunting) return;
  event.preventDefault();
  const rect = viewportRectCache.get();
  const anchorX = rect ? event.clientX - rect.left : viewportWidth.value / 2;
  const anchorY = rect ? event.clientY - rect.top : viewportHeight.value / 2;
  const isZoomingOut = event.deltaY > 0;
  if (isZoomingOut) {
    emit('user-pan-start');
  }
  const factor = isZoomingOut ? VIEWPORT_ZOOM_OUT_STEP : VIEWPORT_ZOOM_IN_STEP;
  applyAnchoredZoom(zoom.value * factor, anchorX, anchorY);
}

function handlePointerDown(event: PointerEvent): void {
  didDragMove = false;
  suppressNextBoxClick = false;
  if (props.isMoving || props.isHunting) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('button') || target?.closest('#player-token')) return;

  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

  if (activePointers.size === 2) {
    viewportRef.value?.setPointerCapture?.(event.pointerId);
    const pts = [...activePointers.values()];
    const p0 = pts[0]!;
    const p1 = pts[1]!;
    initialPinchDistance = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    initialPinchZoom = zoom.value;
    const rect = viewportRef.value?.getBoundingClientRect();
    const midX = (p0.x + p1.x) / 2 - (rect?.left ?? 0);
    const midY = (p0.y + p1.y) / 2 - (rect?.top ?? 0);
    initialPinchWorldX = (midX - panX.value) / zoom.value;
    initialPinchWorldY = (midY - panY.value) / zoom.value;
    isPanning.value = false;
    emit('user-pan-start');
    return;
  }

  activeCameraTween?.kill();
  activeCameraTween = null;
  isPanning.value = true;
  dragOriginX = event.clientX;
  dragOriginY = event.clientY;
  panOriginX = panX.value;
  panOriginY = panY.value;
}

function handlePointerMove(event: PointerEvent): void {
  if (!activePointers.has(event.pointerId)) return;
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

  if (activePointers.size === 2 && initialPinchDistance > 0) {
    const pts = [...activePointers.values()];
    const p0 = pts[0]!;
    const p1 = pts[1]!;
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const nextZoom = Math.min(
      Math.max(initialPinchZoom * (dist / initialPinchDistance), effectiveMinZoom.value),
      MAX_ADVENTURE_ZOOM
    );
    const rect = viewportRef.value?.getBoundingClientRect();
    const midX = (p0.x + p1.x) / 2 - (rect?.left ?? 0);
    const midY = (p0.y + p1.y) / 2 - (rect?.top ?? 0);
    const clamped = clampPanForZoom(
      midX - initialPinchWorldX * nextZoom,
      midY - initialPinchWorldY * nextZoom,
      nextZoom
    );
    zoom.value = nextZoom;
    panX.value = clamped.panX;
    panY.value = clamped.panY;
    return;
  }

  if (!isPanning.value) return;
  const dx = event.clientX - dragOriginX;
  const dy = event.clientY - dragOriginY;
  if (!didDragMove && Math.hypot(dx, dy) > DRAG_CLICK_THRESHOLD_PX) {
    didDragMove = true;
    viewportRef.value?.setPointerCapture?.(event.pointerId);
    emit('user-pan-start');
  }
  const clamped = clampPanForZoom(panOriginX + dx, panOriginY + dy, zoom.value);
  panX.value = clamped.panX;
  panY.value = clamped.panY;
}

function handlePointerUp(event: PointerEvent): void {
  activePointers.delete(event.pointerId);
  if (activePointers.size < 2) {
    initialPinchDistance = 0;
  }
  if (activePointers.size === 0) {
    isPanning.value = false;
    if (didDragMove) {
      suppressNextBoxClick = true;
      queueMicrotask(() => {
        didDragMove = false;
      });
    }
  }
}

function handlePoiClick(poiId: DisplayText): void {
  if (didDragMove || props.isMoving || props.isHunting) return;
  emit('select-poi', poiId);
}

function handlePlayerTokenClick(): void {
  if (didDragMove || props.isMoving || props.isHunting || !props.currentNodeId) return;
  emit('select-poi', props.currentNodeId);
}

function handleCurrentLocationBoxClick(): void {
  const wasDrag = didDragMove || suppressNextBoxClick;
  suppressNextBoxClick = false;
  if (wasDrag || props.isMoving || props.isHunting || props.isParked || !props.currentNodeId) {
    return;
  }
  emit('select-poi', props.currentNodeId);
}

function handleBuildingHotspotClick(hotspot: AdventureBuildingHotspot): void {
  if (didDragMove || props.isMoving || props.isHunting) return;
  const poi = props.graph?.nodesById.get(hotspot.poiId);
  if (!poi) return;
  emit('building-interact', {
    poiId: poi.id,
    poiName: poi.name,
    buildingId: hotspot.id,
    buildingType: hotspot.buildingType,
    actionKind: hotspot.actionKind,
    label: hotspot.label
  });
}

function formatRoutePolyline(route: AdventurePlannedRoute): string {
  const pts = props.graph
    ? resolveCenteredRoutePixelPoints(props.graph, route)
    : route.waypoints.map((wp) => ({
        x: wp.x * CANVAS_TILE_SIZE + HALF_TILE_PX,
        y: wp.y * CANVAS_TILE_SIZE + HALF_TILE_PX
      }));
  return pts.map((pt) => `${pt.x},${pt.y}`).join(' ');
}

interface AdventurePoiPinClassMap {
  readonly 'is-primary': boolean;
  readonly 'is-route-stop': boolean;
  readonly 'is-league': boolean;
  readonly 'is-cave': boolean;
  readonly 'is-current': boolean;
  readonly 'is-undiscovered': boolean;
  readonly 'is-swarm': boolean;
}

interface AdventureHotspotClassMap {
  readonly 'is-heal': boolean;
  readonly 'is-gym_battle': boolean;
  readonly 'is-league_challenge': boolean;
  readonly 'is-shop': boolean;
}

function getHotspotClass(hotspot: AdventureBuildingHotspot): AdventureHotspotClassMap {
  return {
    'is-heal': hotspot.actionKind === 'heal',
    'is-gym_battle': hotspot.actionKind === 'gym_battle',
    'is-league_challenge': hotspot.actionKind === 'league_challenge',
    'is-shop': hotspot.actionKind === 'shop'
  };
}

function getPinClass(node: AdventureWorldNode): AdventurePoiPinClassMap {
  return {
    'is-primary': node.isPrimary && node.type !== 'pokemon_league',
    'is-route-stop': node.role === 'route_stop',
    'is-league': node.type === 'pokemon_league',
    'is-cave': node.type === 'cave_entrance',
    'is-current': props.currentNodeId === node.id,
    'is-undiscovered': !props.discoveredSet.has(node.id),
    'is-swarm': props.currentSwarmNodeId === node.id
  };
}

watch([panX, panY, zoom, viewportWidth, viewportHeight], () => {
  if (suppressNextCameraWatchComposite) {
    suppressNextCameraWatchComposite = false;
    return;
  }
  scheduleViewportComposite();
});

watch([() => store.fullRenderVersion, () => store.continentMap], () => {
  syncFullMapIntoChunkEngine();
});

watch(
  () => store.lastDirtyRectUpdate,
  (update) => {
    if (!isViewActive || !update || !store.continentMap) return;
    chunkEngine.updateLayers(
      store.continentMap,
      buildCurrentRenderLayers(),
      store.rawPreviewBuffer
    );
    chunkEngine.invalidateTileBounds(update.bounds);
    scheduleViewportComposite();
  }
);

watch(
  () => store.layerRenderVersion,
  () => {
    if (!isViewActive || !store.continentMap) return;
    chunkEngine.updateLayers(
      store.continentMap,
      buildCurrentRenderLayers(),
      store.rawPreviewBuffer
    );
    chunkEngine.clearCache();
    scheduleViewportComposite();
  }
);

onMounted(() => {
  isViewActive = true;
  measureViewportSize();
  if (typeof globalThis.ResizeObserver === 'function' && viewportRef.value) {
    viewportResizeObserver = new globalThis.ResizeObserver(() => {
      measureViewportSize();
      scheduleViewportComposite();
    });
    viewportResizeObserver.observe(viewportRef.value);
  }
  syncFullMapIntoChunkEngine();
});

onActivated(() => {
  isViewActive = true;
  measureViewportSize();
  syncFullMapIntoChunkEngine();
});

onDeactivated(() => {
  isViewActive = false;
  activeCameraTween?.kill();
  activeCameraTween = null;
  releaseCanvasVram();
});

onUnmounted(() => {
  isViewActive = false;
  activeCameraTween?.kill();
  activeCameraTween = null;
  viewportResizeObserver?.disconnect();
  viewportResizeObserver = null;
  releaseCanvasVram();
});

defineExpose({
  centerCameraOn,
  followWorldPoint,
  prewarmRoute,
  frameRoutePoints,
  zoomIn,
  zoomOut,
  getCurrentZoom: () => zoom.value
});
</script>

<template>
  <main
    id="map-viewport"
    ref="viewportRef"
    class="adventure-world-viewport"
    :class="{ 'is-panning': isPanning }"
    @wheel.prevent="handleWheel"
    @pointerdown="handlePointerDown"
    @pointermove="handlePointerMove"
    @pointerup="handlePointerUp"
    @pointercancel="handlePointerUp"
  >
    <!-- 60 FPS Chunked 32px/tile GBA World Canvas -->
    <canvas id="canvas-adventure-world" ref="canvasRef" class="adventure-tilemap-canvas" />

    <!-- Synchronized World-Space Interactive Overlay -->
    <div
      id="world-container"
      ref="worldOverlayRef"
      class="adventure-world-overlay"
      :style="worldTransformStyle"
    >
      <!-- GPS Route Preview Polyline (Shown Strictly During Route Planning) -->
      <svg
        v-if="props.isPlanning && props.plannedRoutes.length > 0"
        id="preview-lines"
        class="adventure-gps-svg"
        :viewBox="`0 0 ${worldWidthPx} ${worldHeightPx}`"
        aria-hidden="true"
      >
        <template v-for="(route, idx) in props.plannedRoutes" :key="idx">
          <polyline
            v-if="idx !== props.selectedPlanIndex && route.waypoints.length >= 2"
            :points="formatRoutePolyline(route)"
            fill="none"
            stroke="rgba(148, 163, 184, 0.55)"
            stroke-width="10"
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-dasharray="16 14"
          />
        </template>
        <template v-if="props.plannedRoutes[props.selectedPlanIndex]">
          <polyline
            :points="formatRoutePolyline(props.plannedRoutes[props.selectedPlanIndex]!)"
            fill="none"
            stroke="rgba(15, 23, 42, 0.85)"
            stroke-width="18"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <polyline
            :points="formatRoutePolyline(props.plannedRoutes[props.selectedPlanIndex]!)"
            fill="none"
            :stroke="
              props.plannedRoutes[props.selectedPlanIndex]!.isFly
                ? '#38bdf8'
                : props.plannedRoutes[props.selectedPlanIndex]!.waterRatio > 0
                  ? '#60a5fa'
                  : '#facc15'
            "
            stroke-width="10"
            stroke-linecap="round"
            stroke-linejoin="round"
            :stroke-dasharray="props.plannedRoutes[props.selectedPlanIndex]!.isFly ? '22 14' : ''"
          />
        </template>
      </svg>

      <!-- Clickable Current City / Route Box Hitbox When Zoomed Out -->
      <div
        v-if="
          !props.isParked &&
          !props.isMoving &&
          !props.isHunting &&
          props.currentLocationBoxes.length > 0
        "
        class="adventure-current-box-layer"
      >
        <div
          v-for="(box, boxIdx) in props.currentLocationBoxes"
          :id="`current-location-box-${boxIdx}`"
          :key="`cur-box-${boxIdx}-${box.x}-${box.y}`"
          role="button"
          tabindex="0"
          data-gsap-custom-hover="true"
          class="adventure-current-box-hitbox"
          :style="{
            left: `${box.x * CANVAS_TILE_SIZE}px`,
            top: `${box.y * CANVAS_TILE_SIZE}px`,
            width: `${box.w * CANVAS_TILE_SIZE}px`,
            height: `${box.h * CANVAS_TILE_SIZE}px`
          }"
          aria-label="Volver a centrar en la ubicación actual de Red"
          title="Tocar para centrar en la ubicación actual"
          @click="handleCurrentLocationBoxClick"
          @keydown.enter.prevent="handleCurrentLocationBoxClick"
          @keydown.space.prevent="handleCurrentLocationBoxClick"
        />
      </div>

      <!-- Compact POI Pins -->
      <div id="nodes-container" class="adventure-poi-layer">
        <button
          v-for="node in props.graph?.nodes ?? []"
          v-show="!(props.isParked && props.currentNodeId === node.id)"
          :id="`node-${node.id}`"
          :key="node.id"
          type="button"
          data-gsap-custom-hover="true"
          class="adventure-poi-pin"
          :class="getPinClass(node)"
          :style="{ left: `${node.pixelX}px`, top: `${node.pixelY}px` }"
          @click.stop="handlePoiClick(node.id)"
        >
          <span>{{ props.discoveredSet.has(node.id) ? node.name : '???' }}</span>
          <span
            v-if="props.discoveredSet.has(node.id) && (node.hasPokecenter || node.hasGym)"
            class="adventure-poi-pin-services"
          >
            <span v-if="node.hasPokecenter" class="emoji" title="Centro Pokémon">🏥</span>
            <span v-if="node.hasGym" class="emoji" title="Gimnasio">🏟️</span>
          </span>
        </button>
      </div>

      <!-- Clickable Building Hotspots on Parked City -->
      <div class="adventure-building-layer">
        <button
          v-for="hotspot in visibleBuildingHotspots"
          :id="`building-hotspot-${hotspot.id}`"
          :key="hotspot.id"
          v-gsap-hover="'card'"
          type="button"
          class="adventure-building-hotspot"
          :class="getHotspotClass(hotspot)"
          :style="{
            left: `${hotspot.pixelX}px`,
            top: `${hotspot.pixelY}px`,
            width: `${hotspot.pixelW}px`,
            height: `${hotspot.pixelH}px`
          }"
          :title="`Entrar a ${hotspot.label}`"
          @click.stop="handleBuildingHotspotClick(hotspot)"
        >
          <span class="adventure-building-badge">
            <span class="emoji">{{ hotspot.icon }}</span>
            <span>{{ hotspot.label }}</span>
          </span>
        </button>
      </div>

      <!-- Player & Companion Token -->
      <div
        id="player-token"
        ref="playerTokenRef"
        class="adventure-player-token"
        :class="{ 'is-recenter-clickable': !props.isMoving && !props.isHunting && !props.isParked }"
        :style="playerTokenStyle"
        @click.stop="handlePlayerTokenClick"
      >
        <div
          class="adventure-player-scaler"
          :class="{ 'is-continent-beacon': isOrbitBeaconActive }"
        >
          <div
            v-if="props.activeCompanion !== 'none'"
            id="companion-token"
            class="adventure-companion-token"
          >
            <img
              :src="props.companionSpriteUrl"
              alt="Companion"
              class="adventure-sprite-img is-companion"
              width="30"
              height="30"
              draggable="false"
            />
          </div>
          <div id="player-sprite">
            <img
              ref="playerSpriteImgRef"
              :src="playerSpriteSrc"
              :alt="playerSpriteAlt"
              class="adventure-sprite-img"
              width="44"
              height="44"
              draggable="false"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Atmospheric Overlays -->
    <div
      id="day-night-overlay"
      class="adventure-day-night-layer"
      :style="{ backgroundColor: props.dayNightOverlayColor }"
    />
    <div
      id="weather-overlay"
      class="adventure-weather-layer"
      :class="{ 'is-fog-active': props.isFogActive }"
    />

    <!-- Zoom Controls -->
    <div class="adventure-viewport-zoom-controls">
      <button
        id="btn-adventure-zoom-in"
        v-gsap-hover="'button'"
        type="button"
        class="adventure-zoom-btn"
        title="Acercar mapa"
        @click="zoomIn"
      >
        +
      </button>
      <button
        id="btn-adventure-zoom-out"
        v-gsap-hover="'button'"
        type="button"
        class="adventure-zoom-btn"
        title="Alejar mapa"
        @click="zoomOut"
      >
        −
      </button>
    </div>

    <!-- Generation Loading Overlay -->
    <div v-if="store.isGenerating || !store.continentMap" class="adventure-viewport-loading">
      <span class="adventure-loading-label">
        <span class="emoji">🗺️</span>
        <span>{{ store.generationStatusMessage || 'Generando continente...' }}</span>
      </span>
      <span v-if="store.generationProgress > 0">{{ store.generationProgress }}%</span>
    </div>
  </main>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.adventure-world-viewport {
  position: relative;
  background-color: var(--darker);
  flex: 1 1 0;
  inline-size: 100%;
  min-block-size: 0;
  block-size: 100%;
  overflow: clip;
  touch-action: none;
  cursor: grab;

  &.is-panning {
    cursor: grabbing;
  }
}

.adventure-tilemap-canvas {
  position: absolute;
  display: block;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  pointer-events: none;
  image-rendering: pixelated;
}

.adventure-world-overlay {
  position: absolute;
  inset-block-start: 0;
  inset-inline-start: 0;
  transform-origin: 0 0;
  pointer-events: none;
  backface-visibility: hidden;
  will-change: transform;
}

.adventure-gps-svg {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  overflow: visible;
  pointer-events: none;
}

.adventure-current-box-layer {
  position: absolute;
  z-index: calc(var(--z-map-floor) + 1);
  inset: 0;
  pointer-events: none;
}

.adventure-current-box-hitbox {
  position: absolute;
  border: 3px dashed color-mix(in sRGB, var(--amber-400) 70%, transparent);
  border-radius: $radius-lg;
  background-color: color-mix(in sRGB, var(--amber-400) 10%, transparent);
  pointer-events: auto;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    background-color: color-mix(in sRGB, var(--amber-400) 20%, transparent);
    border-color: var(--amber-300);
    outline: none;
  }
}

.adventure-poi-layer {
  position: absolute;
  z-index: calc(var(--z-map-floor) + 2);
  inset: 0;
  pointer-events: none;
}

.adventure-poi-pin {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  padding: $spacing-2xs $spacing-xs;
  border: 2px solid var(--slate-900);
  border-radius: $radius-full;
  background-color: var(--slate-800);
  color: var(--white);
  font-size: var(--font-12);
  font-weight: $font-weight-extrabold;
  transform: translate3d(-50%, -195%, 0) Scale(var(--adventure-pin-scale, 1));
  transform-origin: center bottom;
  letter-spacing: 0.02em;
  white-space: nowrap;
  pointer-events: auto;
  cursor: pointer;
  box-shadow: var(--shadow-card);

  &:hover,
  &:focus-visible {
    z-index: calc(var(--z-base) + 5);
    filter: Brightness(1.14);
    border-color: var(--amber-300);
    outline: none;
  }

  &.is-primary {
    background-color: var(--blue-500);
    border-color: var(--blue-300);
  }

  &.is-route-stop {
    padding: 2px $spacing-xs;
    background-color: color-mix(in sRGB, var(--slate-900) 88%, transparent);
    font-size: var(--font-10);
    transform: translate3d(-50%, -165%, 0) Scale(calc(var(--adventure-pin-scale, 1) * 0.8));
    border-color: var(--emerald-400);
  }

  &.is-league {
    background-color: var(--amber-dark);
    border-color: var(--amber-400);
  }

  &.is-cave {
    background-color: var(--purple-600);
    border-color: var(--purple-400);
  }

  &.is-current {
    border-color: var(--amber-300);
    box-shadow: var(--shadow-2xl);
  }

  &.is-undiscovered {
    background-color: var(--slate-800);
    color: var(--gray);
    border-color: var(--slate-600);
  }

  &.is-swarm {
    border-color: var(--red-light);
  }
}

.adventure-poi-pin-services {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  font-size: var(--font-11);
}

.adventure-building-layer {
  position: absolute;
  z-index: calc(var(--z-map-floor) + 6);
  inset: 0;
  pointer-events: none;
}

.adventure-building-hotspot {
  position: absolute;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: center;
  padding: 0;
  border: 2px solid var(--amber-400);
  border-radius: $radius-md;
  background-color: color-mix(in sRGB, var(--amber-400) 16%, transparent);
  pointer-events: auto;
  cursor: pointer;
  box-shadow: var(--shadow-card);

  &:focus-visible {
    outline: 3px solid var(--white);
    outline-offset: 2px;
  }

  &.is-heal {
    background-color: color-mix(in sRGB, var(--pokecenter-pink) 20%, transparent);
    border-color: var(--pokecenter-pink);
  }

  &.is-gym_battle,
  &.is-league_challenge {
    background-color: color-mix(in sRGB, var(--amber-300) 20%, transparent);
    border-color: var(--amber-300);
  }

  &.is-shop {
    background-color: color-mix(in sRGB, var(--sky) 20%, transparent);
    border-color: var(--sky);
  }
}

.adventure-building-badge {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  padding: 2px $spacing-xs;
  border: 1px solid var(--slate-900);
  border-radius: $radius-full;
  background-color: var(--slate-900);
  color: var(--white);
  font-size: var(--font-10);
  font-weight: $font-weight-extrabold;
  white-space: nowrap;
  margin-block-start: -1.35rem;
  box-shadow: var(--shadow-card);
}

.adventure-viewport-loading {
  position: absolute;
  z-index: var(--z-low);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: $spacing-xs;
  background-color: color-mix(in sRGB, var(--darker) 82%, transparent);
  color: var(--white);
  font-weight: $font-weight-bold;
  inset: 0;
  backdrop-filter: Blur(4px);
}

.adventure-viewport-zoom-controls {
  position: absolute;
  z-index: var(--z-map-ui);
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  inset-block-start: $spacing-sm;
  inset-inline-start: $spacing-sm;
}

.adventure-zoom-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  border: 2px solid color-mix(in sRGB, var(--slate-400) 45%, transparent);
  border-radius: $radius-lg;
  background-color: color-mix(in sRGB, var(--slate-900) 86%, transparent);
  color: var(--white);
  font-size: var(--font-16);
  font-weight: $font-weight-black;
  inline-size: 2.25rem;
  block-size: 2.25rem;
  cursor: pointer;
}

.adventure-player-token {
  position: absolute;
  z-index: var(--z-map-ui);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  transform: translate3d(-50%, -65%, 0);
  pointer-events: none;
  will-change: transform;

  &.is-recenter-clickable {
    pointer-events: auto;
    cursor: pointer;
  }
}

.adventure-player-scaler {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  border-radius: $radius-full;
  transform: Scale(var(--adventure-player-scale, 1));
  transform-origin: center 65%;

  &.is-continent-beacon {
    padding: $spacing-2xs;
    border: 2px solid var(--amber-300);
    background-color: color-mix(in sRGB, var(--slate-900) 80%, transparent);
    box-shadow: var(--shadow-2xl);
  }
}

.adventure-companion-token {
  position: absolute;
  inset-inline-start: -24px;
  inset-block-end: 2px;
  pointer-events: none;
}

.adventure-loading-label {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
}

.adventure-sprite-img {
  display: block;
  inline-size: auto;
  block-size: 44px;
  aspect-ratio: 1 / 1;
  object-fit: contain;
  image-rendering: pixelated;
  user-select: none;
  -webkit-user-drag: none;

  &.is-companion {
    block-size: 30px;
  }
}

.adventure-day-night-layer {
  position: absolute;
  z-index: var(--z-map-overlay);
  inset: 0;
  pointer-events: none;
}

.adventure-weather-layer {
  position: absolute;
  z-index: var(--z-map-weather);
  opacity: 0;
  inset: 0;
  pointer-events: none;

  &.is-fog-active {
    background-color: color-mix(in sRGB, var(--purple-600) 24%, transparent);
    opacity: 1;
  }
}
</style>
