<script setup lang="ts">
/**
 * test_aventura/components/studio/RegionalNetworkSvgOverlay.vue
 *
 * INTERACTIVE BIDIRECTIONAL SVG ROUTE & POI OVERLAY
 *
 * Enforces User Directives:
 *   1. Unified Coordinate Space: Shares exact viewBox with canvas pixel resolution (viewBox="0 0 widthPx heightPx").
 *      POIs anchor at (gridX * 32 + footprintWidth * 16, gridY * 32 + footprintHeight * 16) for geometric centering.
 *   2. Route Waypoint Editing: Drag selected route waypoints cleanly at 60 FPS with a single store commit on pointerup.
 *   3. Optimized Drag & Drop: 60 FPS transient visual repositioning on pointermove,
 *      dispatches targeted incident A* recomputation only on pointerup.
 */

import type { DisplayText } from '@francogp/auditor';
import { ref, computed, onUnmounted, useTemplateRef } from 'vue';

import { CANVAS_TILE_SIZE, STUDIO_TILE_SIZE } from '../../config/studioConstants.ts';
import {
  compileOrthogonalPolygon,
  getPoiMosaicRects,
  type OrthogonalPolygonData
} from '../../logic/map/parcelBoxMosaicEngine.ts';
import { screenToSvgCoords as transformScreenToSvg } from '../../logic/utils/svgCoordinateUtils.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { AutotileDefectRecord } from '../../types/map/autotileHealingTypes.ts';
import {
  MOSAIC_ROUTE_COLOR_SLOTS,
  type MosaicRouteColorSlot,
  type POINode,
  type RouteEdge,
  type RouteWaypoint
} from '../../types/map/poiTypes.ts';

const SCHEMATIC_CURVE_BOW_FACTOR = 0.08;
const DEFAULT_CONTINENT_GRID_DIMENSION = 128;
const MAX_VISIBLE_DEFECT_MARKERS = 150 as const;
const ROUTE_LABEL_HEIGHT = 30 as const;
const ROUTE_LABEL_HALF_HEIGHT = 15 as const;
const ROUTE_LABEL_CHAR_PX = 8.4;
const ROUTE_LABEL_PAD_PX = 26 as const;
const ROUTE_LABEL_MIN_W = 84 as const;
const ROUTE_LABEL_RADIUS = 8 as const;
const CITY_BOX_LABEL_HEIGHT = 32 as const;
const CITY_BOX_LABEL_HALF_HEIGHT = 16 as const;
const CITY_BOX_LABEL_MIN_W = 112 as const;
const GATE_SEAM_PILL_HALF_W = 18 as const;
const GATE_SEAM_PILL_HALF_H = 12 as const;
const HALF_DIVISOR = 2 as const;

const MOSAIC_NODE_KINDS = ['settlement', 'surf_island', 'league', 'cave_massif'] as const;
type MosaicNodeKind = (typeof MOSAIC_NODE_KINDS)[number];

interface MosaicRoutePolygonItem {
  readonly edge: RouteEdge;
  readonly polygon: OrthogonalPolygonData;
  readonly colorSlot: MosaicRouteColorSlot;
  readonly label: string;
  readonly labelWidth: number;
}

interface MosaicNodePolygonItem {
  readonly poi: POINode;
  readonly polygon: OrthogonalPolygonData;
  readonly nodeKind: MosaicNodeKind;
  readonly labelWidth: number;
}

interface MosaicGateSeamMarker {
  readonly id: DisplayText;
  readonly x: number;
  readonly y: number;
  readonly isHorizontal: boolean;
}

const LARGE_MAP_PX_THRESHOLD = 10000 as const;
const MEDIUM_MAP_PX_THRESHOLD = 6000 as const;
const MOSAIC_LABEL_SCALE_LARGE = 2.6;
const MOSAIC_LABEL_SCALE_MEDIUM = 1.9;
const MOSAIC_LABEL_SCALE_SMALL = 1.3;
const COMPACT_ROUTE_LABEL_MAX_CHARS = 10 as const;

const store = useRegionalContinentStudioStore();
const svgRef = useTemplateRef<SVGSVGElement>('svgRef');
const poiByIdMap = computed<ReadonlyMap<string, POINode>>(() => {
  const map = new Map<string, POINode>();
  for (const poi of store.pois) {
    map.set(poi.id, poi);
  }
  return map;
});
const visiblePois = computed(() => store.pois.filter((p) => p.type !== 'route_junction'));
const isBoxesOnlyMode = computed<boolean>(() => store.displayMode === 'boxes_only');
const showBoxesLayer = computed<boolean>(
  () => store.displayMode === 'hybrid' || store.displayMode === 'boxes_only'
);
const showNetworkEdgesAndPins = computed<boolean>(
  () =>
    store.displayMode === 'hybrid' ||
    store.displayMode === 'pokégear' ||
    (store.displayMode === 'boxes_only' && store.showBoxModeNetworkOverlay)
);
const showMosaicCenterLabels = computed<boolean>(() => showBoxesLayer.value);
const mosaicLabelScale = computed<number>(() => {
  if (store.widthPx >= LARGE_MAP_PX_THRESHOLD) {
    return isBoxesOnlyMode.value ? MOSAIC_LABEL_SCALE_LARGE : MOSAIC_LABEL_SCALE_MEDIUM;
  }
  if (store.widthPx >= MEDIUM_MAP_PX_THRESHOLD) {
    return isBoxesOnlyMode.value ? MOSAIC_LABEL_SCALE_MEDIUM : MOSAIC_LABEL_SCALE_SMALL;
  }
  return MOSAIC_LABEL_SCALE_SMALL;
});

// Local dragging state
const isDragging = ref<boolean>(false);
const activeDragNodeId = ref<string | null>(null);
const dragPointerOffset = ref<{ x: number; y: number }>({ x: 0, y: 0 });

interface WaypointDragState {
  readonly pointerId: number;
  readonly routeId: DisplayText;
  readonly waypointIndex: number;
  readonly originalWaypoints: readonly RouteWaypoint[];
}

const activeWaypointDrag = ref<WaypointDragState | null>(null);
const previewWaypoints = ref<readonly RouteWaypoint[] | null>(null);

function resolveEffectiveWaypoints(edge: RouteEdge): readonly RouteWaypoint[] {
  if (
    activeWaypointDrag.value &&
    activeWaypointDrag.value.routeId === edge.id &&
    previewWaypoints.value
  ) {
    return previewWaypoints.value;
  }
  return edge.waypoints;
}

function detachWaypointDragListeners(): void {
  globalThis.removeEventListener('pointermove', onWaypointDragMove);
  globalThis.removeEventListener('pointerup', onWaypointDragEnd);
  globalThis.removeEventListener('pointercancel', onWaypointDragCancel);
}

function onWaypointDragMove(e: PointerEvent): void {
  const drag = activeWaypointDrag.value;
  if (!drag || e.pointerId !== drag.pointerId) return;
  const svgPt = screenToSvgCoords(e);
  const cont = store.continentMap;
  const maxW = cont?.width ?? store.mapDimension;
  const maxH = cont?.height ?? store.mapDimension;
  const tileX = Math.max(
    0,
    Math.min(maxW - 1, Math.round((svgPt.x - STUDIO_TILE_SIZE) / CANVAS_TILE_SIZE))
  );
  const tileY = Math.max(
    0,
    Math.min(maxH - 1, Math.round((svgPt.y - STUDIO_TILE_SIZE) / CANVAS_TILE_SIZE))
  );
  previewWaypoints.value = drag.originalWaypoints.map((wp, i) =>
    i === drag.waypointIndex ? { x: tileX, y: tileY } : wp
  );
}

function onWaypointDragEnd(e: PointerEvent): void {
  const drag = activeWaypointDrag.value;
  const nextWps = previewWaypoints.value;
  if (!drag || e.pointerId !== drag.pointerId) return;
  activeWaypointDrag.value = null;
  previewWaypoints.value = null;
  detachWaypointDragListeners();
  if (!nextWps) return;
  const unchanged =
    nextWps.length === drag.originalWaypoints.length &&
    nextWps.every(
      (wp, i) => wp.x === drag.originalWaypoints[i]?.x && wp.y === drag.originalWaypoints[i]?.y
    );
  if (!unchanged) {
    store.updateRouteWaypoints(drag.routeId, nextWps);
  }
}

function onWaypointDragCancel(): void {
  activeWaypointDrag.value = null;
  previewWaypoints.value = null;
  detachWaypointDragListeners();
}

function handleWaypointPointerDown(edge: RouteEdge, idx: number, e: PointerEvent): void {
  if (e.button !== 0 || store.isHealingBrushActive) return;
  e.stopPropagation();
  activeWaypointDrag.value = {
    pointerId: e.pointerId,
    routeId: edge.id,
    waypointIndex: idx,
    originalWaypoints: edge.waypoints
  };
  previewWaypoints.value = [...edge.waypoints];
  globalThis.addEventListener('pointermove', onWaypointDragMove);
  globalThis.addEventListener('pointerup', onWaypointDragEnd);
  globalThis.addEventListener('pointercancel', onWaypointDragCancel);
}

function handleInsertWaypointMidpoint(edge: RouteEdge, segmentIdx: number, e: MouseEvent): void {
  if (store.isHealingBrushActive) return;
  e.stopPropagation();
  const a = edge.waypoints[segmentIdx];
  const b = edge.waypoints[segmentIdx + 1];
  if (!a || !b) return;
  const mid: RouteWaypoint = {
    x: Math.round((a.x + b.x) / 2),
    y: Math.round((a.y + b.y) / 2)
  };
  const nextWps = [
    ...edge.waypoints.slice(0, segmentIdx + 1),
    mid,
    ...edge.waypoints.slice(segmentIdx + 1)
  ];
  store.updateRouteWaypoints(edge.id, nextWps);
}

interface MidpointInsertMarker {
  readonly index: number;
  readonly x: number;
  readonly y: number;
}

const selectedRouteEdge = computed<RouteEdge | null>(() => {
  if (!store.selectedRouteId || store.isHealingBrushActive) return null;
  return store.routes.find((r) => r.id === store.selectedRouteId) ?? null;
});

const selectedRouteWaypoints = computed<readonly RouteWaypoint[]>(() => {
  const edge = selectedRouteEdge.value;
  if (!edge) return [];
  return resolveEffectiveWaypoints(edge);
});

const selectedRouteMidpoints = computed<readonly MidpointInsertMarker[]>(() => {
  const wps = selectedRouteWaypoints.value;
  if (wps.length < 2) return [];
  const items: MidpointInsertMarker[] = [];
  for (let i = 0; i < wps.length - 1; i += 1) {
    const a = wps[i]!;
    const b = wps[i + 1]!;
    items.push({
      index: i,
      x: ((a.x + b.x) / 2) * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE,
      y: ((a.y + b.y) / 2) * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE
    });
  }
  return items;
});

onUnmounted(() => {
  detachWaypointDragListeners();
});

/**
 * Computes exact center coordinates in SVG pixel space for a POI node.
 * Directiva 1: (gridX * 32 + footprintWidth * 16, gridY * 32 + footprintHeight * 16)
 */
function getNodeCenter(node: POINode): { x: number; y: number } {
  // If actively being dragged, return transient 60 FPS visual position
  const override = store.dragVisualPositions[node.id];
  if (override) {
    return override;
  }
  return {
    x: node.gridX * CANVAS_TILE_SIZE + node.footprint.width * STUDIO_TILE_SIZE,
    y: node.gridY * CANVAS_TILE_SIZE + node.footprint.height * STUDIO_TILE_SIZE
  };
}

/**
 * Transforms screen client coordinates into SVG viewBox pixel coordinates.
 */
function screenToSvgCoords(e: PointerEvent): { x: number; y: number } {
  return transformScreenToSvg(e, svgRef.value, { width: store.widthPx, height: store.heightPx });
}

/**
 * Generates an SVG path data string for a route edge.
 */
function getRoutePathD(edge: RouteEdge): string {
  if (
    store.displayMode === 'pokégear' ||
    edge.isTransitCaveWarp ||
    edge.waypoints.length < HALF_DIVISOR
  ) {
    const nodeA = poiByIdMap.value.get(edge.fromNodeId);
    const nodeB = poiByIdMap.value.get(edge.toNodeId);
    if (!nodeA || !nodeB) return '';
    const centerA = getNodeCenter(nodeA);
    const centerB = getNodeCenter(nodeB);
    // Schematic curve for Pokégear or direct cave-tunnel warp link between distant cave mouths
    const midX = (centerA.x + centerB.x) / 2;
    const midY = (centerA.y + centerB.y) / 2;
    const dx = centerB.x - centerA.x;
    const dy = centerB.y - centerA.y;
    const ctrlX = midX - dy * SCHEMATIC_CURVE_BOW_FACTOR;
    const ctrlY = midY + dx * SCHEMATIC_CURVE_BOW_FACTOR;
    return `M ${centerA.x.toFixed(1)} ${centerA.y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${centerB.x.toFixed(1)} ${centerB.y.toFixed(1)}`;
  }

  // Hybrid / Boxes mode: follow ONLY the real walked waypoints (zero fake diagonals to city centers)
  const wps = resolveEffectiveWaypoints(edge);
  const pts: DisplayText[] = [];
  for (let i = 0; i < wps.length; i++) {
    const wp = wps[i]!;
    const cmd = i === 0 ? 'M' : 'L';
    pts.push(
      `${cmd} ${(wp.x * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE).toFixed(1)} ${(wp.y * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE).toFixed(1)}` as DisplayText
    );
  }
  return pts.join(' ');
}

function getRouteBranchPathD(edge: RouteEdge): string {
  const wps = edge.branchWaypoints;
  if (!wps || wps.length < HALF_DIVISOR || store.displayMode === 'pokégear') return '';
  const pts: DisplayText[] = [];
  for (let i = 0; i < wps.length; i++) {
    const wp = wps[i]!;
    const cmd = i === 0 ? 'M' : 'L';
    pts.push(
      `${cmd} ${(wp.x * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE).toFixed(1)} ${(wp.y * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE).toFixed(1)}` as DisplayText
    );
  }
  return pts.join(' ');
}

const routePathsById = computed<
  ReadonlyMap<string, { readonly mainD: string; readonly branchD: string }>
>(() => {
  const map = new Map<string, { readonly mainD: string; readonly branchD: string }>();
  for (const edge of store.routes) {
    map.set(edge.id, {
      mainD: getRoutePathD(edge),
      branchD: getRouteBranchPathD(edge)
    });
  }
  return map;
});

function getRouteLabelPoint(edge: RouteEdge): { readonly x: number; readonly y: number } {
  if (store.displayMode !== 'pokégear' && edge.waypoints.length > 0) {
    const midWp = edge.waypoints[Math.floor(edge.waypoints.length / HALF_DIVISOR)]!;
    return {
      x: midWp.x * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE,
      y: midWp.y * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE
    };
  }
  if (edge.parcelBoxes && edge.parcelBoxes.length > 0) {
    const mainBox = edge.parcelBoxes[Math.floor(edge.parcelBoxes.length / HALF_DIVISOR)]!;
    return {
      x: (mainBox.x + mainBox.w / HALF_DIVISOR) * CANVAS_TILE_SIZE,
      y: (mainBox.y + mainBox.h / HALF_DIVISOR) * CANVAS_TILE_SIZE
    };
  }
  const nodeA = poiByIdMap.value.get(edge.fromNodeId);
  const nodeB = poiByIdMap.value.get(edge.toNodeId);
  if (!nodeA || !nodeB) return { x: 0, y: 0 };
  const cA = getNodeCenter(nodeA);
  const cB = getNodeCenter(nodeB);
  return { x: (cA.x + cB.x) / HALF_DIVISOR, y: (cA.y + cB.y) / HALF_DIVISOR };
}

function getRouteDisplayLabel(edge: RouteEdge): string {
  if (edge.name) return edge.name;
  if (edge.routeNumber !== undefined) {
    return edge.isSeaRoute ? `Ruta Marítima ${edge.routeNumber}` : `Ruta ${edge.routeNumber}`;
  }
  return edge.id;
}

function getRouteLabelBoxWidth(edge: RouteEdge): number {
  return Math.max(
    ROUTE_LABEL_MIN_W,
    Math.round(getRouteDisplayLabel(edge).length * ROUTE_LABEL_CHAR_PX + ROUTE_LABEL_PAD_PX)
  );
}

function resolveMosaicNodeKind(poi: POINode): MosaicNodeKind {
  if (poi.type === 'pokemon_league') return 'league';
  if (poi.type === 'cave_entrance') return 'cave_massif';
  if (poi.terrainPreference === 'coast_water' && poi.type !== 'port_dock') return 'surf_island';
  return 'settlement';
}

function formatCompactMosaicRouteLabel(edge: RouteEdge): string {
  if (edge.routeNumber !== undefined) {
    return edge.isSeaRoute ? `Mar ${edge.routeNumber}` : `Ruta ${edge.routeNumber}`;
  }
  const full = getRouteDisplayLabel(edge);
  return full.length > COMPACT_ROUTE_LABEL_MAX_CHARS
    ? full.slice(0, COMPACT_ROUTE_LABEL_MAX_CHARS)
    : full;
}

const mosaicRoutePolygons = computed<readonly MosaicRoutePolygonItem[]>(() => {
  const items: MosaicRoutePolygonItem[] = [];
  for (let i = 0; i < store.routes.length; i++) {
    const edge = store.routes[i]!;
    if (edge.isTransitCaveWarp || !edge.parcelBoxes || edge.parcelBoxes.length === 0) continue;
    const polygon = compileOrthogonalPolygon(edge.parcelBoxes, CANVAS_TILE_SIZE);
    if (!polygon.pathD) continue;
    const label = isBoxesOnlyMode.value
      ? formatCompactMosaicRouteLabel(edge)
      : getRouteDisplayLabel(edge);
    const colorSlot: MosaicRouteColorSlot =
      edge.mosaicColorSlot ?? MOSAIC_ROUTE_COLOR_SLOTS[i % MOSAIC_ROUTE_COLOR_SLOTS.length]!;
    items.push({
      edge,
      polygon,
      colorSlot,
      label,
      labelWidth: Math.max(
        ROUTE_LABEL_MIN_W,
        Math.round(label.length * ROUTE_LABEL_CHAR_PX + ROUTE_LABEL_PAD_PX)
      )
    });
  }
  return items;
});

const mosaicNodePolygons = computed<readonly MosaicNodePolygonItem[]>(() => {
  const items: MosaicNodePolygonItem[] = [];
  const seenMassifKeys = new Set<string>();
  for (const poi of visiblePois.value) {
    if (poi.type === 'route_gate' || poi.type === 'port_dock') continue;
    const rects = getPoiMosaicRects(poi);
    if (rects.length === 0) continue;
    if (poi.type === 'cave_entrance') {
      const box = rects[0]!;
      const key = poi.transitPairId ?? `${box.x}_${box.y}_${box.w}_${box.h}`;
      if (seenMassifKeys.has(key)) continue;
      seenMassifKeys.add(key);
    }
    const polygon = compileOrthogonalPolygon(rects, CANVAS_TILE_SIZE);
    if (!polygon.pathD) continue;
    items.push({
      poi,
      polygon,
      nodeKind: resolveMosaicNodeKind(poi),
      labelWidth: Math.max(
        CITY_BOX_LABEL_MIN_W,
        Math.round(poi.name.length * ROUTE_LABEL_CHAR_PX + ROUTE_LABEL_PAD_PX)
      )
    });
  }
  return items;
});

const mosaicGateSeamMarkers = computed<readonly MosaicGateSeamMarker[]>(() =>
  visiblePois.value
    .filter((p) => p.type === 'route_gate')
    .map((gate) => ({
      id: gate.id,
      x: gate.gridX * CANVAS_TILE_SIZE + gate.footprint.width * STUDIO_TILE_SIZE,
      y: gate.gridY * CANVAS_TILE_SIZE + gate.footprint.height * STUDIO_TILE_SIZE,
      isHorizontal: gate.facing === 'east' || gate.facing === 'west'
    }))
);

const POI_BADGE_RADII = {
  METROPOLIS: 26,
  CITY: 20,
  TOWN: 16,
  CAVE_ENTRANCE: 15,
  PORT_DOCK: 15,
  ROUTE_GATE: 13,
  DUNGEON_FOREST: 17,
  WATER_LANDMARK: 16,
  DEFAULT: 14
} as const;

/**
 * Returns distinct badge styling for each heterogeneous POI type.
 */
function getPoiBadgeTheme(type: string): { color: string; radius: number; label: string } {
  switch (type) {
    case 'metropolis':
      return { color: '#f59e0b', radius: POI_BADGE_RADII.METROPOLIS, label: '★' };
    case 'city':
      return { color: '#ef4444', radius: POI_BADGE_RADII.CITY, label: '◆' };
    case 'town':
      return { color: '#3b82f6', radius: POI_BADGE_RADII.TOWN, label: '●' };
    case 'cave_entrance':
      return { color: '#8b5cf6', radius: POI_BADGE_RADII.CAVE_ENTRANCE, label: '▲' };
    case 'port_dock':
      return { color: '#06b6d4', radius: POI_BADGE_RADII.PORT_DOCK, label: '⚓' };
    case 'route_gate':
      return { color: '#64748b', radius: POI_BADGE_RADII.ROUTE_GATE, label: '▮' };
    case 'dungeon_forest':
      return { color: '#10b981', radius: POI_BADGE_RADII.DUNGEON_FOREST, label: '♣' };
    case 'water_landmark':
      return { color: '#6366f1', radius: POI_BADGE_RADII.WATER_LANDMARK, label: '✦' };
    default:
      return { color: '#94a3b8', radius: POI_BADGE_RADII.DEFAULT, label: '•' };
  }
}

// ---------------------------------------------------------------------------
// Pointer Drag & Drop Event Handlers (Directive 3)
// ---------------------------------------------------------------------------
function handlePointerDown(poi: POINode, e: PointerEvent): void {
  e.stopPropagation();
  (e.target as Element).setPointerCapture(e.pointerId);

  isDragging.value = true;
  activeDragNodeId.value = poi.id;
  store.draggedNodeId = poi.id;
  store.selectPOI(poi.id);

  const center = getNodeCenter(poi);
  const clickSvg = screenToSvgCoords(e);
  dragPointerOffset.value = {
    x: clickSvg.x - center.x,
    y: clickSvg.y - center.y
  };
}

function handlePointerMove(e: PointerEvent): void {
  if (!isDragging.value || !activeDragNodeId.value) return;

  const currentSvg = screenToSvgCoords(e);
  const rawX = currentSvg.x - dragPointerOffset.value.x;
  const rawY = currentSvg.y - dragPointerOffset.value.y;

  // Directiva 3: 60 FPS transient visual update without heavy computation
  store.updateNodeDragVisualPosition(activeDragNodeId.value, rawX, rawY);
}

function handlePointerUp(poi: POINode, e: PointerEvent): void {
  if (!isDragging.value || activeDragNodeId.value !== poi.id) return;
  try {
    (e.target as Element).releasePointerCapture(e.pointerId);
  } catch (err) {
    console.warn('Handled controlled exception:', err);
  }

  isDragging.value = false;
  const currentSvg = screenToSvgCoords(e);
  const targetX = currentSvg.x - dragPointerOffset.value.x;
  const targetY = currentSvg.y - dragPointerOffset.value.y;

  // Convert SVG pixel coordinates back to grid coordinates
  const newGridX = Math.max(
    2,
    Math.min(
      (store.continentMap?.width ?? DEFAULT_CONTINENT_GRID_DIMENSION) - poi.footprint.width - 2,
      Math.round((targetX - poi.footprint.width * STUDIO_TILE_SIZE) / CANVAS_TILE_SIZE)
    )
  );
  const newGridY = Math.max(
    2,
    Math.min(
      (store.continentMap?.height ?? DEFAULT_CONTINENT_GRID_DIMENSION) - poi.footprint.height - 2,
      Math.round((targetY - poi.footprint.height * STUDIO_TILE_SIZE) / CANVAS_TILE_SIZE)
    )
  );

  // Directiva 3: Dispatches targeted incident A* recalculation on pointerup
  store.handleNodeDragEnd(poi.id, newGridX, newGridY);
  activeDragNodeId.value = null;
}

const viewBoxAttr = computed(() => `0 0 ${store.widthPx} ${store.heightPx}`);

const showDefectMarkers = computed<boolean>(
  () =>
    store.isHealingBrushActive ||
    store.defectFilterDomain !== 'auto' ||
    store.activeDefectIndex >= 0
);

interface VisibleDefectMarker {
  readonly record: AutotileDefectRecord;
  readonly filterIndex: number;
}

const visibleDefectMarkers = computed<readonly VisibleDefectMarker[]>(() => {
  const list = store.filteredDefectRecords;
  if (list.length === 0) return [];
  const items: VisibleDefectMarker[] = [];
  const cap = Math.min(list.length, MAX_VISIBLE_DEFECT_MARKERS);
  for (let i = 0; i < cap; i++) {
    items.push({ record: list[i]!, filterIndex: i });
  }
  const activeIdx = store.activeDefectIndex;
  if (activeIdx >= cap && activeIdx < list.length) {
    items.push({ record: list[activeIdx]!, filterIndex: activeIdx });
  }
  return items;
});

function handleDefectMarkerPointerDown(e: PointerEvent): void {
  if (!store.isHealingBrushActive) {
    e.stopPropagation();
  }
}

function handleDefectMarkerClick(filterIndex: number, e: Event): void {
  if (store.isHealingBrushActive) return;
  e.stopPropagation();
  store.selectDefectByIndex(filterIndex, true);
}
</script>

<template>
  <svg
    ref="svgRef"
    class="regional-network-svg"
    :viewBox="viewBoxAttr"
    preserveAspectRatio="xMidYMid meet"
    @pointermove="handlePointerMove"
  >
    <!-- Background grid in Pokégear mode -->
    <defs>
      <pattern id="pokegear-grid" width="64" height="64" patternUnits="userSpaceOnUse">
        <path
          d="M 64 0 L 0 0 0 64"
          fill="none"
          stroke="rgba(56, 189, 248, 0.08)"
          stroke-width="1"
        />
      </pattern>
    </defs>

    <rect
      v-if="store.displayMode === 'pokégear' || isBoxesOnlyMode"
      width="100%"
      height="100%"
      fill="#0c1322"
    />
    <rect
      v-if="store.displayMode === 'pokégear' || isBoxesOnlyMode"
      width="100%"
      height="100%"
      fill="url(#pokegear-grid)"
    />

    <!-- Unified Orthogonal Box Mosaic Layer (Zero Interior Seams, Flush Edge-to-Edge) -->
    <g
      v-if="showBoxesLayer"
      class="parcel-boxes-layer"
      :class="{ 'is-boxes-only': isBoxesOnlyMode }"
    >
      <g
        v-for="item in mosaicRoutePolygons"
        :id="`mosaic-route-${item.edge.id}`"
        :key="`mosaic_route_${item.edge.id}`"
        class="parcel-route-box-group"
        :class="[
          `slot-${item.colorSlot}`,
          {
            'is-sea-route': Boolean(item.edge.isSeaRoute),
            'is-selected': store.selectedRouteId === item.edge.id
          }
        ]"
        @click="store.selectRoute(item.edge.id)"
      >
        <path class="parcel-route-path" :d="item.polygon.pathD" />
      </g>

      <g
        v-for="item in mosaicNodePolygons"
        :id="`mosaic-node-${item.poi.id}`"
        :key="`mosaic_node_${item.poi.id}`"
        class="parcel-city-box-group"
        :class="[`kind-${item.nodeKind}`, { 'is-selected': store.selectedPOIId === item.poi.id }]"
        @click="store.selectPOI(item.poi.id)"
      >
        <path class="parcel-city-path" :d="item.polygon.pathD" />
      </g>

      <!-- Route Gate Seam Markers (mounted cleanly on shared route boundary, zero tiny boxes) -->
      <g
        v-for="gate in mosaicGateSeamMarkers"
        :key="`gate_seam_${gate.id}`"
        class="parcel-gate-seam-marker"
        :transform="`translate(${gate.x}, ${gate.y})`"
      >
        <rect
          class="gate-seam-pill"
          :x="-GATE_SEAM_PILL_HALF_W"
          :y="-GATE_SEAM_PILL_HALF_H"
          :width="GATE_SEAM_PILL_HALF_W * HALF_DIVISOR"
          :height="GATE_SEAM_PILL_HALF_H * HALF_DIVISOR"
          rx="6"
        />
        <text class="gate-seam-glyph" text-anchor="middle" dominant-baseline="central">
          {{ gate.isHorizontal ? '⇔' : '⇕' }}
        </text>
      </g>
    </g>

    <!-- Route Edges Group -->
    <g
      v-if="showNetworkEdgesAndPins"
      class="route-edges-layer"
      :class="{ 'is-interactive': !store.isHealingBrushActive }"
    >
      <g
        v-for="edge in store.routes"
        :id="`route-edge-${edge.id}`"
        :key="edge.id"
        class="route-edge-item"
        :class="{
          'is-active': store.selectedRouteId === edge.id,
          'is-incident':
            store.selectedPOIId === edge.fromNodeId || store.selectedPOIId === edge.toNodeId,
          'is-sea-route': Boolean(edge.isSeaRoute)
        }"
        @click="store.selectRoute(edge.id)"
      >
        <!-- Route outline/shadow for high visibility -->
        <path
          :d="routePathsById.get(edge.id)?.mainD ?? ''"
          class="route-halo"
          fill="none"
          stroke="rgba(15, 23, 42, 0.85)"
          stroke-width="12"
          stroke-linecap="round"
          stroke-linejoin="round"
        />

        <!-- Primary Route Stroke -->
        <path
          :d="routePathsById.get(edge.id)?.mainD ?? ''"
          class="route-stroke"
          :class="[edge.routeType, { 'is-sea-route': Boolean(edge.isSeaRoute) }]"
          fill="none"
          stroke-linecap="round"
          stroke-linejoin="round"
        />

        <!-- Optional Dual-Lane Branch Stroke -->
        <path
          v-if="routePathsById.get(edge.id)?.branchD"
          :d="routePathsById.get(edge.id)!.branchD"
          class="route-branch-stroke"
          fill="none"
          stroke-linecap="round"
          stroke-linejoin="round"
        />

        <!-- Route Number & Name Pill (Pokégear mode only; hybrid & boxes_only render centered inside each box) -->
        <g
          v-if="store.displayMode === 'pokégear'"
          class="route-label-group"
          :transform="`translate(${getRouteLabelPoint(edge).x}, ${getRouteLabelPoint(edge).y})`"
        >
          <rect
            class="route-label-bg"
            :class="{ 'is-sea-route': Boolean(edge.isSeaRoute) }"
            :x="-getRouteLabelBoxWidth(edge) / HALF_DIVISOR"
            :y="-ROUTE_LABEL_HALF_HEIGHT"
            :width="getRouteLabelBoxWidth(edge)"
            :height="ROUTE_LABEL_HEIGHT"
            :rx="ROUTE_LABEL_RADIUS"
          />
          <text class="route-label-text" text-anchor="middle" dominant-baseline="central">
            {{ getRouteDisplayLabel(edge) }}
          </text>
        </g>
      </g>
    </g>

    <!-- POI Nodes Group -->
    <g v-if="showNetworkEdgesAndPins" class="poi-nodes-layer">
      <g
        v-for="poi in visiblePois"
        :key="poi.id"
        class="poi-node-item"
        :class="{
          'is-selected': store.selectedPOIId === poi.id,
          'is-hovered': store.hoveredPOIId === poi.id,
          'is-dragged': activeDragNodeId === poi.id
        }"
        :transform="`translate(${getNodeCenter(poi).x}, ${getNodeCenter(poi).y})`"
        @pointerdown="(e) => handlePointerDown(poi, e)"
        @pointerup="(e) => handlePointerUp(poi, e)"
        @pointercancel="(e) => handlePointerUp(poi, e)"
        @mouseenter="store.setHoveredPOI(poi.id)"
        @mouseleave="store.setHoveredPOI(null)"
      >
        <!-- Outer Glowing Ring -->
        <circle
          v-gsap-loop="{
            effect: 'pulse',
            active:
              store.selectedPOIId === poi.id ||
              store.hoveredPOIId === poi.id ||
              activeDragNodeId === poi.id
          }"
          class="poi-pulse-ring"
          r="32"
          :fill="getPoiBadgeTheme(poi.type).color"
          fill-opacity="0.25"
        />

        <!-- Soft Vector Halo (replaces CPU feGaussianBlur filter for 60 FPS zoom/pan) -->
        <circle
          class="poi-pin-halo"
          :r="getPoiBadgeTheme(poi.type).radius + 5"
          :fill="getPoiBadgeTheme(poi.type).color"
          fill-opacity="0.28"
        />

        <!-- Base Pin Circle -->
        <circle
          class="poi-pin-badge"
          :r="getPoiBadgeTheme(poi.type).radius"
          :fill="getPoiBadgeTheme(poi.type).color"
          stroke="#ffffff"
          stroke-width="3.5"
        />

        <!-- Center Icon/Symbol -->
        <text
          class="poi-symbol"
          text-anchor="middle"
          dominant-baseline="central"
          fill="#ffffff"
          font-weight="bold"
          font-size="14"
        >
          {{ getPoiBadgeTheme(poi.type).label }}
        </text>

        <!-- Settlement Name Pill (Pokégear or non-box landmarks only; boxed cities/routes center inside their box) -->
        <g
          v-if="
            store.displayMode === 'pokégear' ||
            poi.type === 'route_gate' ||
            poi.type === 'port_dock'
          "
          class="poi-label-group"
          :transform="`translate(0, ${-getPoiBadgeTheme(poi.type).radius - 20})`"
        >
          <rect
            class="poi-label-bg"
            x="-75"
            y="-14"
            width="150"
            height="24"
            rx="6"
            fill="#0f172a"
            fill-opacity="0.9"
            stroke="rgba(255, 255, 255, 0.2)"
            stroke-width="1.5"
          />
          <text
            class="poi-label-text"
            text-anchor="middle"
            dominant-baseline="central"
            fill="#f8fafc"
          >
            {{ poi.name }}
          </text>
        </g>
      </g>
    </g>

    <!-- Centered Box Labels Layer (Always on top in Hybrid and Solo Cajas modes) -->
    <g v-if="showMosaicCenterLabels" class="parcel-mosaic-labels-layer">
      <g
        v-for="item in mosaicRoutePolygons"
        :key="`mosaic_route_lbl_${item.edge.id}`"
        class="mosaic-route-label"
        :class="[`slot-${item.colorSlot}`, { 'is-sea-route': Boolean(item.edge.isSeaRoute) }]"
        :transform="`translate(${item.polygon.labelX}, ${item.polygon.labelY}) scale(${mosaicLabelScale})`"
      >
        <rect
          class="mosaic-label-bg"
          :x="-item.labelWidth / HALF_DIVISOR"
          :y="-ROUTE_LABEL_HALF_HEIGHT"
          :width="item.labelWidth"
          :height="ROUTE_LABEL_HEIGHT"
          :rx="ROUTE_LABEL_RADIUS"
        />
        <text class="mosaic-label-text" text-anchor="middle" dominant-baseline="central">
          {{ item.label }}
        </text>
      </g>

      <g
        v-for="item in mosaicNodePolygons"
        :key="`mosaic_node_lbl_${item.poi.id}`"
        class="mosaic-node-label"
        :class="`kind-${item.nodeKind}`"
        :transform="`translate(${item.polygon.labelX}, ${item.polygon.labelY}) scale(${mosaicLabelScale})`"
      >
        <rect
          class="mosaic-node-label-bg"
          :x="-item.labelWidth / HALF_DIVISOR"
          :y="-CITY_BOX_LABEL_HALF_HEIGHT"
          :width="item.labelWidth"
          :height="CITY_BOX_LABEL_HEIGHT"
          :rx="ROUTE_LABEL_RADIUS"
        />
        <text class="mosaic-node-label-text" text-anchor="middle" dominant-baseline="central">
          {{ item.poi.name }}
        </text>
      </g>
    </g>

    <!-- Autotile Defect Inspector Markers Layer -->
    <g
      v-if="showDefectMarkers"
      class="autotile-defect-markers"
      :class="{ 'is-brush-passthrough': store.isHealingBrushActive }"
    >
      <g
        v-for="item in visibleDefectMarkers"
        :id="`btn-defect-marker-${item.record.x}-${item.record.y}-${item.record.kind}`"
        :key="`${item.record.x}_${item.record.y}_${item.record.kind}`"
        class="defect-marker-item"
        :class="[
          `domain-${item.record.domain}`,
          { 'is-active': item.filterIndex === store.activeDefectIndex }
        ]"
        :transform="`translate(${item.record.x * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE}, ${item.record.y * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE})`"
        role="button"
        :tabindex="store.isHealingBrushActive ? -1 : 0"
        :aria-label="`Defecto en (${item.record.x}, ${item.record.y})`"
        @pointerdown="handleDefectMarkerPointerDown($event)"
        @click="handleDefectMarkerClick(item.filterIndex, $event)"
        @keydown.enter="handleDefectMarkerClick(item.filterIndex, $event)"
      >
        <circle class="defect-marker-ring" r="14" />
        <circle class="defect-marker-dot" r="7" />
        <text class="defect-marker-glyph" text-anchor="middle" dominant-baseline="central">!</text>
      </g>
    </g>

    <!-- Selected Route Editable Waypoint Handles & Midpoint Inserters -->
    <g v-if="selectedRouteEdge && showNetworkEdgesAndPins" class="route-waypoints-edit-layer">
      <circle
        v-for="mid in selectedRouteMidpoints"
        :id="`route-wp-insert-${mid.index}`"
        :key="`wp_insert_${mid.index}`"
        class="route-waypoint-insert-btn"
        :cx="mid.x"
        :cy="mid.y"
        r="7"
        @pointerdown.stop
        @click="handleInsertWaypointMidpoint(selectedRouteEdge, mid.index, $event)"
      />
      <circle
        v-for="(wp, idx) in selectedRouteWaypoints"
        :id="`route-wp-handle-${idx}`"
        :key="`wp_handle_${idx}`"
        class="route-waypoint-handle"
        :cx="wp.x * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE"
        :cy="wp.y * CANVAS_TILE_SIZE + STUDIO_TILE_SIZE"
        r="10"
        @pointerdown="handleWaypointPointerDown(selectedRouteEdge, idx, $event)"
      />
    </g>
  </svg>
</template>

<style scoped lang="scss">
.regional-network-svg {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  user-select: none;
  touch-action: none;
}

.parcel-boxes-layer {
  --mosaic-route-fill-pct: 22%;
  --mosaic-city-fill-pct: 24%;

  pointer-events: none;

  &.is-boxes-only {
    --mosaic-route-fill-pct: 42%;
    --mosaic-city-fill-pct: 52%;
  }
}

.parcel-city-box-group {
  pointer-events: auto;
  cursor: pointer;

  .parcel-city-path {
    fill: color-mix(in sRGB, $amber var(--mosaic-city-fill-pct), transparent);
    stroke: $amber;
    stroke-width: 3.5;
    stroke-linejoin: miter;
    vector-effect: non-scaling-stroke;
  }

  &.kind-surf_island .parcel-city-path {
    fill: color-mix(in sRGB, $cyan var(--mosaic-city-fill-pct), transparent);
    stroke: $cyan;
  }

  &.kind-league .parcel-city-path {
    fill: color-mix(in sRGB, var(--red) var(--mosaic-city-fill-pct), transparent);
    stroke: var(--red);
  }

  &.kind-cave_massif .parcel-city-path {
    fill: color-mix(in sRGB, var(--bronze) var(--mosaic-city-fill-pct), transparent);
    stroke: $slate-50;
  }

  &.is-selected .parcel-city-path {
    stroke: $slate-50;
    stroke-width: 5;
  }
}

.parcel-route-box-group {
  pointer-events: auto;
  cursor: pointer;

  .parcel-route-path {
    fill: color-mix(in sRGB, $purple-400 var(--mosaic-route-fill-pct), transparent);
    stroke: $purple-400;
    stroke-width: 3;
    stroke-linejoin: miter;
    vector-effect: non-scaling-stroke;
  }

  &.slot-0 .parcel-route-path {
    fill: color-mix(in sRGB, $purple-400 var(--mosaic-route-fill-pct), transparent);
    stroke: $purple-400;
  }

  &.slot-1 .parcel-route-path {
    fill: color-mix(in sRGB, var(--emerald-400) var(--mosaic-route-fill-pct), transparent);
    stroke: var(--emerald-400);
  }

  &.slot-2 .parcel-route-path {
    fill: color-mix(in sRGB, $orange-400 var(--mosaic-route-fill-pct), transparent);
    stroke: $orange-400;
  }

  &.slot-3 .parcel-route-path {
    fill: color-mix(in sRGB, $type-psychic var(--mosaic-route-fill-pct), transparent);
    stroke: $type-psychic;
  }

  &.slot-4 .parcel-route-path {
    fill: color-mix(in sRGB, $type-electric var(--mosaic-route-fill-pct), transparent);
    stroke: $type-electric;
  }

  &.slot-5 .parcel-route-path {
    fill: color-mix(in sRGB, $blue-400 var(--mosaic-route-fill-pct), transparent);
    stroke: $blue-400;
  }

  &.is-sea-route .parcel-route-path {
    fill: color-mix(in sRGB, $sky var(--mosaic-route-fill-pct), transparent);
    stroke: $sky;
    stroke-dasharray: 14 6;
  }

  &.is-sea-route.slot-1 .parcel-route-path,
  &.is-sea-route.slot-3 .parcel-route-path,
  &.is-sea-route.slot-5 .parcel-route-path {
    fill: color-mix(in sRGB, $cyan var(--mosaic-route-fill-pct), transparent);
    stroke: $cyan;
  }

  &.is-selected .parcel-route-path {
    stroke: $slate-50;
    stroke-width: 4.5;
  }
}

.parcel-gate-seam-marker {
  pointer-events: none;

  .gate-seam-pill {
    fill: $slate-900;
    stroke: $slate-50;
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
  }

  .gate-seam-glyph {
    font-size: $font-size-14;
    font-weight: $font-weight-bold;
    fill: $slate-50;
  }
}

.parcel-mosaic-labels-layer {
  pointer-events: none;
}

.mosaic-route-label {
  .mosaic-label-bg {
    fill: color-mix(in sRGB, $slate-900 94%, transparent);
    stroke: $purple-400;
    stroke-width: 2;
  }

  &.slot-1 .mosaic-label-bg {
    stroke: var(--emerald-400);
  }

  &.slot-2 .mosaic-label-bg {
    stroke: $orange-400;
  }

  &.slot-3 .mosaic-label-bg {
    stroke: $type-psychic;
  }

  &.slot-4 .mosaic-label-bg {
    stroke: $type-electric;
  }

  &.slot-5 .mosaic-label-bg {
    stroke: $blue-400;
  }

  &.is-sea-route .mosaic-label-bg {
    fill: color-mix(in sRGB, $sky-dark 84%, $slate-900);
    stroke: $sky;
  }

  .mosaic-label-text {
    font-family: inherit;
    font-size: $font-size-14;
    font-weight: $font-weight-bold;
    fill: $slate-50;
    letter-spacing: 0.4px;
  }
}

.mosaic-node-label {
  .mosaic-node-label-bg {
    fill: color-mix(in sRGB, $slate-900 95%, transparent);
    stroke: $amber;
    stroke-width: 2;
  }

  &.kind-surf_island .mosaic-node-label-bg {
    stroke: $cyan;
  }

  &.kind-league .mosaic-node-label-bg {
    stroke: var(--red);
  }

  &.kind-cave_massif .mosaic-node-label-bg {
    stroke: $slate-50;
  }

  .mosaic-node-label-text {
    font-family: inherit;
    font-size: $font-size-14;
    font-weight: $font-weight-bold;
    fill: $slate-50;
    letter-spacing: 0.4px;
  }
}

.route-edges-layer.is-interactive {
  .route-halo,
  .route-stroke,
  .route-label-group {
    pointer-events: auto;
    cursor: pointer;
  }
}

.route-waypoint-handle {
  fill: var(--gold);
  stroke: var(--slate-950);
  stroke-width: 2.5;
  pointer-events: auto;
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
}

.route-waypoint-insert-btn {
  fill: var(--sky);
  fill-opacity: 0.75;
  stroke: var(--slate-950);
  stroke-width: 2;
  pointer-events: auto;
  cursor: copy;
}

.route-edge-item {
  pointer-events: none;

  &:hover,
  &.is-active,
  &.is-incident {
    .route-halo {
      stroke: Rgb(255 255 255 / 40%);
      stroke-width: 16;
    }
    .route-stroke {
      stroke-width: 9;
    }
  }

  .route-stroke {
    stroke-width: 6;

    &.road {
      stroke: var(--gold);
    }
    &.mountain_pass {
      stroke: var(--bronze);
      stroke-dasharray: 8, 6;
    }
    &.water_crossing {
      stroke: var(--cyan);
    }
    &.is-sea-route {
      stroke: $sky;
      stroke-dasharray: 14 8;
    }
    &.forest_path {
      stroke: var(--green);
    }
  }

  .route-branch-stroke {
    stroke: color-mix(in sRGB, $amber-300 85%, transparent);
    stroke-width: 4;
    stroke-dasharray: 8 6;
  }

  .route-label-bg {
    fill: color-mix(in sRGB, $slate-900 90%, transparent);
    stroke: color-mix(in sRGB, $slate-50 32%, transparent);
    stroke-width: 1.5;

    &.is-sea-route {
      fill: color-mix(in sRGB, $sky-dark 75%, $slate-900);
      stroke: color-mix(in sRGB, $sky 75%, transparent);
    }
  }

  .route-label-text {
    font-family: inherit;
    font-size: $font-size-14;
    font-weight: $font-weight-bold;
    fill: $slate-50;
    letter-spacing: 0.4px;
    pointer-events: none;
  }
}

.poi-node-item {
  pointer-events: auto;
  cursor: grab;

  &:active {
    cursor: grabbing;
  }

  &:hover {
    .poi-pulse-ring {
      opacity: 1;
    }
  }

  &.is-selected {
    .poi-pulse-ring {
      opacity: 1;
    }
  }

  &.is-dragged {
    cursor: grabbing;

    .poi-pulse-ring {
      opacity: 1;
    }
  }

  .poi-pulse-ring {
    opacity: 0;
  }

  .poi-label-group,
  .poi-label-bg,
  .poi-label-text {
    font-family: inherit;
    font-size: var(--font-11);
    font-weight: $font-weight-bold;
    letter-spacing: 0.5px;
    text-shadow: 0 1px 2px Rgb(0 0 0 / 80%);
    pointer-events: none !important;
  }
}

.autotile-defect-markers.is-brush-passthrough {
  pointer-events: none;

  .defect-marker-item {
    pointer-events: none;
    cursor: inherit;
  }
}

.defect-marker-item {
  pointer-events: auto;
  cursor: pointer;

  .defect-marker-ring {
    fill: Rgb(239 68 68 / 18%);
    stroke: var(--red);
    stroke-width: 2;
  }

  .defect-marker-dot {
    fill: var(--red);
    stroke: var(--white);
    stroke-width: 1.5;
  }

  .defect-marker-glyph {
    font-size: var(--font-11);
    font-weight: $font-weight-bold;
    fill: var(--white);
    pointer-events: none;
  }

  &.domain-mountain {
    .defect-marker-ring {
      stroke: var(--amber);
    }

    .defect-marker-dot {
      fill: var(--amber);
      stroke: var(--amber);
    }
  }

  &.domain-water {
    .defect-marker-ring {
      stroke: var(--sky);
    }

    .defect-marker-dot {
      fill: var(--sky);
      stroke: var(--sky);
    }
  }

  &.domain-macro_biome {
    .defect-marker-ring {
      stroke: var(--emerald);
    }

    .defect-marker-dot {
      fill: var(--emerald);
      stroke: var(--emerald);
    }
  }

  &.is-active {
    .defect-marker-ring {
      fill: Rgb(250 204 21 / 32%);
      stroke: var(--gold);
      stroke-width: 3;
    }

    .defect-marker-dot {
      fill: var(--gold);
    }
  }
}
</style>
