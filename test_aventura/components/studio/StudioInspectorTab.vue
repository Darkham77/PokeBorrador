<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioInspectorTab.vue
 *
 * UNIVERSAL ENTITY & POI PROPERTY INSPECTOR
 *
 * Edits coordinates (X/Y), rotation, duplication, deletion, POI renaming,
 * and connected route inspection for any selected entity on the continent map.
 */

import { computed, ref, watch, type CSSProperties } from 'vue';

import { isMapRouteId, MAP_ROUTE_MAPPING, type MapRouteId } from '@/data/world/map-assets';
import {
  ADVENTURE_NODE_ROLES,
  POI_TYPES,
  type AdventureNodeRole,
  type POIType,
  type RegionGateScope
} from '@/types/world/regionPackage';

import {
  getCanonicalAssetFlip,
  resolveCanonicalAssetUrl
} from '../../logic/map/canonicalAssetsRegistry.ts';
import {
  resolvePoiParcelBoxes,
  resolvePoiTerritoryFlagTargetId
} from '../../logic/map/continentEntityEditorEngine.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { FishingOverrideMode } from '../../types/adventure/continentAdventureTypes.ts';
import {
  ROUTE_TYPES,
  type ParcelBoxRect,
  type POINode,
  type RouteEdge,
  type RouteType,
  type RouteWaypoint
} from '../../types/map/poiTypes.ts';
import type { TerritoryFlagTargetKind } from '../../types/map/studioEditorTypes.ts';
import StudioRouteGateEditor from './StudioRouteGateEditor.vue';

const POI_TYPE_SET: ReadonlySet<string> = new Set(POI_TYPES);
const ROLE_SET: ReadonlySet<string> = new Set(ADVENTURE_NODE_ROLES);
const ROUTE_TYPE_SET: ReadonlySet<string> = new Set(ROUTE_TYPES);

function isPoiType(value: string): value is POIType {
  return POI_TYPE_SET.has(value);
}

function isAdventureNodeRole(value: string): value is AdventureNodeRole {
  return ROLE_SET.has(value);
}

function isRouteType(value: string): value is RouteType {
  return ROUTE_TYPE_SET.has(value);
}

const MAP_ROUTE_KEYS = Object.keys(MAP_ROUTE_MAPPING) as readonly MapRouteId[];

const ROLE_LABELS: Readonly<Record<AdventureNodeRole, string>> = {
  settlement: 'Asentamiento',
  route_stop: 'Parada de Ruta',
  landmark: 'Hito / Punto de Interés',
  cave: 'Cueva / Mazmorra'
};

const store = useRegionalContinentStudioStore();
const inputX = ref<number>(0);
const inputY = ref<number>(0);
const poiIdInput = ref<string>('');
const poiNameInput = ref<string>('');
const expandedGateRouteId = ref<string | null>(null);
const showAddRouteForm = ref<boolean>(false);
const newRouteTargetId = ref<string>('');
const newRouteName = ref<string>('');
const newRouteType = ref<RouteType>('road');

const ROUTE_TYPE_LABELS: Readonly<Record<RouteType, string>> = {
  road: 'Camino',
  forest_path: 'Senda Bosque',
  mountain_pass: 'Paso Montaña',
  water_crossing: 'Ruta Marítima',
  trail: 'Sendero',
  secondary: 'Secundaria'
};

function toggleGateEditor(routeId: string): void {
  expandedGateRouteId.value = expandedGateRouteId.value === routeId ? null : routeId;
}

const entity = computed(() => store.selectedEntity);
const currentPoi = computed(() => store.selectedPOI);
const activeRoute = computed(() => store.selectedRoute);

const currentPoiBoxes = computed<readonly ParcelBoxRect[]>(() =>
  currentPoi.value ? resolvePoiParcelBoxes(currentPoi.value) : []
);

const currentPoiFlagTargetId = computed<string | null>(() => {
  const poi = currentPoi.value;
  return poi ? resolvePoiTerritoryFlagTargetId(poi) : null;
});

const currentPoiFlag = computed(() => {
  const targetId = currentPoiFlagTargetId.value;
  if (!targetId) return null;
  return (
    store.regionMetadata.territoryFlags.find(
      (f) => f.targetKind === 'poi' && f.targetId === targetId
    ) ?? null
  );
});

const activeRouteFlag = computed(() => {
  const edge = activeRoute.value;
  if (!edge) return null;
  return (
    store.regionMetadata.territoryFlags.find(
      (f) => f.targetKind === 'route' && f.targetId === edge.id
    ) ?? null
  );
});

const entityThumbUrl = computed<string | null>(() => {
  if (!entity.value) return null;
  return resolveCanonicalAssetUrl(entity.value.prefabFile) ?? null;
});

const entityThumbStyle = computed<CSSProperties>(() => {
  if (!entity.value) return {};
  const manifestFlip = getCanonicalAssetFlip(entity.value.prefabFile);
  const effX = manifestFlip.flipX !== Boolean(entity.value.flipX);
  const effY = manifestFlip.flipY !== Boolean(entity.value.flipY);
  const rot = entity.value.rotationDeg ?? 0;
  const parts: string[] = [];
  if (rot !== 0) parts.push(`rotate(${rot}deg)`);
  if (effX || effY) parts.push(`scale(${effX ? -1 : 1}, ${effY ? -1 : 1})`);
  if (parts.length === 0) return {};
  return { transform: parts.join(' ') };
});

const incidentRoutes = computed<readonly RouteEdge[]>(() => {
  if (!currentPoi.value) return [];
  const id = currentPoi.value.id;
  return store.routes.filter((r) => r.fromNodeId === id || r.toNodeId === id);
});

const connectablePois = computed<readonly POINode[]>(() => {
  if (!currentPoi.value) return [];
  const currentId = currentPoi.value.id;
  const connectedIds = new Set<string>([currentId]);
  for (const edge of incidentRoutes.value) {
    connectedIds.add(edge.fromNodeId);
    connectedIds.add(edge.toNodeId);
  }
  return store.pois.filter((poi) => !connectedIds.has(poi.id));
});

function toggleAddRouteForm(): void {
  showAddRouteForm.value = !showAddRouteForm.value;
  if (!showAddRouteForm.value) {
    newRouteTargetId.value = '';
    newRouteName.value = '';
    newRouteType.value = 'road';
  }
}

function submitAddRoute(): void {
  if (!currentPoi.value || !newRouteTargetId.value) return;
  const created = store.addRouteConnection(currentPoi.value.id, newRouteTargetId.value, {
    name: newRouteName.value,
    routeType: newRouteType.value
  });
  if (created) {
    newRouteTargetId.value = '';
    newRouteName.value = '';
    newRouteType.value = 'road';
    showAddRouteForm.value = false;
  }
}

watch(
  entity,
  (sel) => {
    if (sel) {
      inputX.value = sel.x;
      inputY.value = sel.y;
    }
  },
  { immediate: true }
);

watch(
  currentPoi,
  (poi) => {
    poiIdInput.value = poi?.id ?? '';
    poiNameInput.value = poi?.name ?? '';
    showAddRouteForm.value = false;
    newRouteTargetId.value = '';
    newRouteName.value = '';
    newRouteType.value = 'road';
  },
  { immediate: true }
);

function applyExactPosition(): void {
  if (!entity.value) return;
  store.moveSelectedEntityTo(inputX.value, inputY.value);
}

function applyPoiRename(): void {
  if (!currentPoi.value) return;
  store.renameSelectedPoi(poiNameInput.value);
}

function applyPoiIdChange(): void {
  if (!currentPoi.value) return;
  const trimmed = poiIdInput.value.trim();
  if (!trimmed || trimmed === currentPoi.value.id) {
    poiIdInput.value = currentPoi.value.id;
    return;
  }
  const res = store.updatePoiMetadata(currentPoi.value.id, { id: trimmed });
  if (res.status !== 'ok') {
    poiIdInput.value = currentPoi.value.id;
  }
}

function handlePoiTypeChange(e: Event): void {
  if (!currentPoi.value) return;
  const val = (e.target as HTMLSelectElement).value;
  if (!isPoiType(val)) return;
  store.updatePoiMetadata(currentPoi.value.id, { type: val });
}

function handlePoiRoleOverrideChange(e: Event): void {
  if (!currentPoi.value) return;
  const val = (e.target as HTMLSelectElement).value;
  if (!val) {
    store.updatePoiMetadata(currentPoi.value.id, { clearRoleOverride: true });
    return;
  }
  if (!isAdventureNodeRole(val)) return;
  store.updatePoiMetadata(currentPoi.value.id, { roleOverride: val });
}

function handlePoiMapRouteOverrideChange(e: Event): void {
  if (!currentPoi.value) return;
  const val = (e.target as HTMLSelectElement).value;
  if (val === '__auto__') {
    store.updatePoiMetadata(currentPoi.value.id, { clearMapRouteIdOverride: true });
  } else if (val === '__none__') {
    store.updatePoiMetadata(currentPoi.value.id, { mapRouteIdOverride: null });
  } else if (isMapRouteId(val)) {
    store.updatePoiMetadata(currentPoi.value.id, { mapRouteIdOverride: val });
  }
}

function getPoiMapRouteSelectValue(poi: POINode): string {
  if (poi.mapRouteIdOverride === undefined) return '__auto__';
  if (poi.mapRouteIdOverride === null) return '__none__';
  return poi.mapRouteIdOverride;
}

function handlePoiAddBox(): void {
  if (!currentPoi.value) return;
  const newBox: ParcelBoxRect = {
    x: currentPoi.value.gridX,
    y: currentPoi.value.gridY,
    w: Math.max(4, currentPoi.value.footprint.width),
    h: Math.max(4, currentPoi.value.footprint.height)
  };
  store.updatePoiParcelBoxes(currentPoi.value.id, [...currentPoiBoxes.value, newBox]);
}

function handlePoiDeleteBox(idx: number): void {
  if (!currentPoi.value) return;
  const nextBoxes = currentPoiBoxes.value.filter((_, i) => i !== idx);
  store.updatePoiParcelBoxes(currentPoi.value.id, nextBoxes, nextBoxes[0]);
}

function togglePoiFlag(): void {
  const poi = currentPoi.value;
  const targetId = currentPoiFlagTargetId.value;
  if (!poi || !targetId) return;
  if (currentPoiFlag.value) {
    store.removeTerritoryFlag('poi', targetId);
  } else {
    store.upsertTerritoryFlag('poi', targetId, { x: poi.gridX + 0.5, y: poi.gridY + 0.5 });
  }
}

function updateEntityFlagCoord(
  targetKind: TerritoryFlagTargetKind,
  targetId: string | null,
  existingTile: RouteWaypoint | null,
  axis: 'x' | 'y',
  e: Event
): void {
  const val = Number((e.target as HTMLInputElement).value);
  if (!targetId || !existingTile || !Number.isFinite(val)) return;
  store.upsertTerritoryFlag(targetKind, targetId, {
    x: axis === 'x' ? val : existingTile.x,
    y: axis === 'y' ? val : existingTile.y
  });
}

function handleQuickRouteSelect(e: Event): void {
  const val = (e.target as HTMLSelectElement).value || null;
  store.selectRoute(val);
}

function handleRouteTypeChange(e: Event): void {
  if (!activeRoute.value) return;
  const val = (e.target as HTMLSelectElement).value;
  if (!isRouteType(val)) return;
  store.updateRouteMetadata(activeRoute.value.id, { routeType: val });
}

function handleRouteNumberChange(e: Event): void {
  if (!activeRoute.value) return;
  const raw = (e.target as HTMLInputElement).value.trim();
  const num = raw.length === 0 ? undefined : Number(raw);
  store.updateRouteMetadata(activeRoute.value.id, {
    routeNumber: num !== undefined && Number.isFinite(num) ? num : undefined
  });
}

function getEdgeMidpoint(edge: RouteEdge): RouteWaypoint {
  const wps = edge.waypoints;
  if (wps.length >= 2) {
    const mid = wps[Math.floor(wps.length / 2)]!;
    return { x: mid.x, y: mid.y };
  }
  const worldDim = store.continentMap?.width ?? store.mapDimension;
  return { x: Math.floor(worldDim / 2), y: Math.floor(worldDim / 2) };
}

function handleRouteAddWaypoint(): void {
  const edge = activeRoute.value;
  if (!edge || edge.waypoints.length === 0) return;
  const wps = edge.waypoints;
  const last = wps[wps.length - 1]!;
  const prev = wps.length >= 2 ? wps[wps.length - 2]! : null;
  const newWp: RouteWaypoint = prev
    ? { x: Math.round((prev.x + last.x) / 2), y: Math.round((prev.y + last.y) / 2) }
    : { x: last.x + 2, y: last.y };
  const nextWps = prev ? [...wps.slice(0, -1), newWp, last] : [...wps, newWp];
  store.updateRouteWaypoints(edge.id, nextWps);
}

function handleRouteDeleteWaypoint(idx: number): void {
  const edge = activeRoute.value;
  if (!edge || edge.waypoints.length <= 2) return;
  store.updateRouteWaypoints(
    edge.id,
    edge.waypoints.filter((_, i) => i !== idx)
  );
}

function handleRouteAddBox(): void {
  const edge = activeRoute.value;
  if (!edge) return;
  const worldW = store.continentMap?.width ?? store.mapDimension;
  const worldH = store.continentMap?.height ?? store.mapDimension;
  const mid = getEdgeMidpoint(edge);
  const boxSize = 8;
  const bx = Math.max(0, Math.min(worldW - boxSize, Math.round(mid.x - boxSize / 2)));
  const by = Math.max(0, Math.min(worldH - boxSize, Math.round(mid.y - boxSize / 2)));
  const newBox: ParcelBoxRect = { x: bx, y: by, w: boxSize, h: boxSize };
  store.updateRouteParcelBoxes(edge.id, [...(edge.parcelBoxes ?? []), newBox]);
}

function handleRouteDeleteBox(idx: number): void {
  const edge = activeRoute.value;
  if (!edge) return;
  store.updateRouteParcelBoxes(
    edge.id,
    (edge.parcelBoxes ?? []).filter((_, i) => i !== idx)
  );
}

function toggleRouteFlag(): void {
  const edge = activeRoute.value;
  if (!edge) return;
  if (activeRouteFlag.value) {
    store.removeTerritoryFlag('route', edge.id);
  } else {
    store.upsertTerritoryFlag('route', edge.id, getEdgeMidpoint(edge));
  }
}

function handlePoiFishingOverrideChange(e: Event): void {
  if (!currentPoi.value) return;
  const raw = (e.target as HTMLSelectElement).value;
  const mode: FishingOverrideMode | undefined = raw === 'allow' || raw === 'deny' ? raw : undefined;
  store.updatePoiFishingOverride(currentPoi.value.id, mode);
}

const POI_FOCUS_MIN_ZOOM = 1.1;

function handleCityDropdown(e: Event): void {
  const id = (e.target as HTMLSelectElement).value || null;
  store.selectPOI(id);
  if (id) {
    const poi = store.pois.find((p) => p.id === id);
    if (poi) {
      store.requestFocusOnGrid(
        poi.gridX + Math.floor(poi.footprint.width / 2),
        poi.gridY + Math.floor(poi.footprint.height / 2),
        POI_FOCUS_MIN_ZOOM
      );
    }
  }
}

interface RouteConnectionDisplay {
  readonly arrow: string;
  readonly primaryLabel: string;
  readonly destinationLabel: string | null;
  readonly fromNodeLabel: string;
  readonly toNodeLabel: string;
  readonly defaultScope: RegionGateScope;
}

const poisByIdMap = computed<ReadonlyMap<string, (typeof store.pois)[number]>>(() => {
  const map = new Map<string, (typeof store.pois)[number]>();
  for (const poi of store.pois) {
    map.set(poi.id, poi);
  }
  return map;
});

function getRouteDisplayInfo(edge: RouteEdge): RouteConnectionDisplay {
  const routeName =
    edge.name?.trim() || (edge.routeNumber !== undefined ? `Ruta ${edge.routeNumber}` : '');
  const fromPoi = poisByIdMap.value.get(edge.fromNodeId);
  const toPoi = poisByIdMap.value.get(edge.toNodeId);
  const fromNodeLabel = fromPoi ? fromPoi.name : 'Origen';
  const toNodeLabel = toPoi ? toPoi.name : 'Destino';

  if (!currentPoi.value) {
    return {
      arrow: '→',
      primaryLabel: routeName || 'Conexión',
      destinationLabel: null,
      fromNodeLabel,
      toNodeLabel,
      defaultScope: 'from_to_route'
    };
  }
  const isFromCurrent = edge.fromNodeId === currentPoi.value.id;
  const targetPoi = isFromCurrent ? toPoi : fromPoi;
  const destName = targetPoi ? targetPoi.name : '';
  const defaultScope: RegionGateScope = isFromCurrent ? 'from_to_route' : 'route_to_to';

  let arrow = '→';
  if (targetPoi) {
    const dx = targetPoi.gridX - currentPoi.value.gridX;
    const dy = targetPoi.gridY - currentPoi.value.gridY;
    if (Math.abs(dx) >= Math.abs(dy)) {
      arrow = dx >= 0 ? '→' : '←';
    } else {
      arrow = dy >= 0 ? '↓' : '↑';
    }
  }

  if (routeName) {
    return {
      arrow,
      primaryLabel: routeName,
      destinationLabel: destName || null,
      fromNodeLabel,
      toNodeLabel,
      defaultScope
    };
  }
  return {
    arrow,
    primaryLabel: destName || 'Conexión',
    destinationLabel: null,
    fromNodeLabel,
    toNodeLabel,
    defaultScope
  };
}
</script>

<template>
  <section class="inspector-tab" aria-label="Inspector de propiedades">
    <!-- Quick POI Jump Selector -->
    <div class="inspector-block">
      <label for="select-city-editor" class="block-label">Ir a Ciudad / POI</label>
      <select
        id="select-city-editor"
        class="inspector-select"
        :value="store.selectedPOIId ?? ''"
        @change="handleCityDropdown"
      >
        <option value="">-- Seleccionar POI --</option>
        <option v-for="poi in store.pois" :key="poi.id" :value="poi.id">
          {{ poi.name }} ({{ poi.type }})
        </option>
      </select>
      <label for="select-inspector-route" class="block-label">Ir a Ruta</label>
      <select
        id="select-inspector-route"
        class="inspector-select"
        :value="store.selectedRouteId ?? ''"
        @change="handleQuickRouteSelect"
      >
        <option value="">-- Seleccionar Ruta --</option>
        <option v-for="edge in store.routes" :key="edge.id" :value="edge.id">
          {{ edge.name || edge.id }} ({{ edge.fromNodeId }} ↔ {{ edge.toNodeId }})
        </option>
      </select>
    </div>

    <!-- Active Selected Entity -->
    <div v-if="entity" class="inspector-block">
      <div class="entity-header">
        <div class="entity-thumb-box">
          <img
            v-if="entityThumbUrl"
            :src="entityThumbUrl"
            :alt="entity.label"
            :style="entityThumbStyle"
            width="40"
            height="40"
            draggable="false"
            class="entity-thumb"
          />
        </div>
        <div class="entity-title-meta">
          <span class="entity-kind-tag">{{ entity.kind }}</span>
          <strong class="entity-label">{{ entity.label }}</strong>
          <span class="entity-file">{{ entity.prefabFile }}</span>
        </div>
      </div>

      <div class="coords-form">
        <label class="coord-field">
          <span>X</span>
          <input
            id="input-inspector-x"
            v-model.number="inputX"
            type="number"
            aria-label="Coordenada X"
            class="coord-input"
            @change="applyExactPosition"
          />
        </label>
        <label class="coord-field">
          <span>Y</span>
          <input
            id="input-inspector-y"
            v-model.number="inputY"
            type="number"
            aria-label="Coordenada Y"
            class="coord-input"
            @change="applyExactPosition"
          />
        </label>
        <div class="coord-field">
          <span>Tamaño</span>
          <span class="coord-static">{{ entity.width }}×{{ entity.height }}</span>
        </div>
      </div>

      <div class="flip-action-row">
        <button
          id="btn-inspector-flip-x"
          type="button"
          class="insp-btn"
          :class="{ active: Boolean(entity.flipX) }"
          title="Voltear horizontalmente (X)"
          @click="store.flipSelectedEntity('x')"
        >
          ⇄ Voltear H (X)
        </button>
        <button
          id="btn-inspector-flip-y"
          type="button"
          class="insp-btn"
          :class="{ active: Boolean(entity.flipY) }"
          title="Voltear verticalmente (Y)"
          @click="store.flipSelectedEntity('y')"
        >
          ⇅ Voltear V (Y)
        </button>
      </div>

      <div class="action-grid">
        <button
          id="btn-inspector-rotate"
          type="button"
          class="insp-btn"
          :class="{ active: Boolean(entity.rotationDeg) }"
          title="Rotar 90° (R)"
          @click="store.rotateSelectedEntity()"
        >
          <i class="fas fa-rotate-right" aria-hidden="true" />
          <span>Rotar</span>
          <span v-if="entity.rotationDeg" class="rot-angle">{{ entity.rotationDeg }}°</span>
        </button>
        <button
          id="btn-inspector-duplicate"
          type="button"
          class="insp-btn"
          @click="store.duplicateSelectedEntity()"
        >
          ⧉ Duplicar
        </button>
        <button
          id="btn-inspector-delete"
          type="button"
          class="insp-btn danger"
          @click="store.deleteSelectedEntity()"
        >
          <span class="emoji">🗑️</span> Eliminar
        </button>
      </div>
    </div>

    <p v-else class="empty-hint">
      Usa la herramienta <strong>Seleccionar (V)</strong> y haz clic sobre cualquier árbol,
      edificio, NPC, prop o desnivel del mapa para ver y editar sus propiedades aquí.
    </p>

    <!-- Selected POI Metadata & Routes -->
    <div v-if="currentPoi" class="inspector-block">
      <div class="block-header-row">
        <span class="block-label">Asentamiento / POI Activo</span>
        <div class="poi-top-actions">
          <button
            id="btn-poi-set-start"
            type="button"
            class="insp-btn compact-btn"
            :class="{ active: store.regionMetadata.startNodeId === currentPoi.id }"
            title="Marcar como nodo inicial de la región"
            @click="store.updateRegionSettings({ startNodeId: currentPoi.id })"
          >
            {{ store.regionMetadata.startNodeId === currentPoi.id ? '★ Inicio' : '☆ Inicio' }}
          </button>
          <button
            id="btn-poi-delete"
            type="button"
            class="insp-btn compact-btn danger"
            :disabled="store.pois.length <= 1"
            title="Eliminar POI y sus rutas incidentes"
            @click="store.deletePoiById(currentPoi.id)"
          >
            🗑️
          </button>
        </div>
      </div>

      <label class="field-label">
        <span>POI ID</span>
        <input
          id="input-poi-id"
          v-model="poiIdInput"
          type="text"
          aria-label="ID del POI"
          class="inspector-input"
          @change="applyPoiIdChange"
          @keydown.enter="applyPoiIdChange"
        />
      </label>

      <div class="rename-row">
        <input
          id="input-inspector-poi-name"
          v-model="poiNameInput"
          type="text"
          class="inspector-input"
          aria-label="Nombre del POI"
          @keydown.enter="applyPoiRename"
        />
        <button
          id="btn-inspector-poi-rename"
          type="button"
          class="insp-btn"
          @click="applyPoiRename"
        >
          OK
        </button>
      </div>

      <div class="poi-stats">
        <span>Grid: ({{ currentPoi.gridX }}, {{ currentPoi.gridY }})</span>
        <span>Huella: {{ currentPoi.footprint.width }}×{{ currentPoi.footprint.height }}</span>
        <span>Edificios: {{ currentPoi.urbanLayout?.buildings.length ?? 0 }}</span>
      </div>

      <label class="field-label">
        <span>Tipo de POI</span>
        <select
          id="select-poi-type"
          aria-label="Tipo de POI"
          class="inspector-select"
          :value="currentPoi.type"
          @change="handlePoiTypeChange"
        >
          <option v-for="t in POI_TYPES" :key="t" :value="t">{{ t }}</option>
        </select>
      </label>

      <label class="field-label">
        <span>Rol en grafo</span>
        <select
          id="select-poi-role-override"
          aria-label="Rol en grafo"
          class="inspector-select"
          :value="currentPoi.roleOverride ?? ''"
          @change="handlePoiRoleOverrideChange"
        >
          <option value="">Auto</option>
          <option v-for="role in ADVENTURE_NODE_ROLES" :key="role" :value="role">
            {{ ROLE_LABELS[role] }}
          </option>
        </select>
      </label>

      <label class="field-label">
        <span>Fondo de batalla (MapRouteId)</span>
        <select
          id="select-poi-map-route-override"
          aria-label="Fondo de batalla"
          class="inspector-select"
          :value="getPoiMapRouteSelectValue(currentPoi)"
          @change="handlePoiMapRouteOverrideChange"
        >
          <option value="__auto__">Auto</option>
          <option value="__none__">Sin mapa (null)</option>
          <option v-for="mk in MAP_ROUTE_KEYS" :key="mk" :value="mk">{{ mk }}</option>
        </select>
      </label>

      <div class="poi-flags-checks">
        <label class="chk-inline">
          <input
            id="chk-poi-gym"
            type="checkbox"
            aria-label="POI tiene gimnasio"
            :checked="Boolean(currentPoi.hasGym)"
            @change="
              store.updatePoiMetadata(currentPoi.id, {
                hasGym: ($event.target as HTMLInputElement).checked
              })
            "
          />
          <span>Gimnasio</span>
        </label>
        <label class="chk-inline">
          <input
            id="chk-poi-port"
            type="checkbox"
            aria-label="POI tiene puerto"
            :checked="Boolean(currentPoi.hasPort)"
            @change="
              store.updatePoiMetadata(currentPoi.id, {
                hasPort: ($event.target as HTMLInputElement).checked
              })
            "
          />
          <span>Puerto</span>
        </label>
      </div>

      <div class="poi-fishing-row">
        <label for="select-inspector-poi-fishing" class="block-label">🎣 Pesca en POI</label>
        <select
          id="select-inspector-poi-fishing"
          class="inspector-select"
          :value="currentPoi.fishingOverride ?? ''"
          aria-label="Política de pesca en POI"
          @change="handlePoiFishingOverrideChange"
        >
          <option value="">Auto (según agua cercana)</option>
          <option value="allow">Permitir pesca</option>
          <option value="deny">Bloquear pesca</option>
        </select>
      </div>

      <div class="sub-box-section">
        <div class="routes-header">
          <span class="block-label">Cajas POI ({{ currentPoiBoxes.length }})</span>
          <button
            id="btn-poi-box-add"
            type="button"
            class="route-add-toggle-btn"
            @click="handlePoiAddBox"
          >
            + Caja
          </button>
        </div>
        <div v-for="(box, idx) in currentPoiBoxes" :key="`poi_box_${idx}`" class="box-chip-row">
          <span>({{ box.x }}, {{ box.y }}) {{ box.w }}×{{ box.h }}</span>
          <button
            :id="`btn-poi-box-del-${idx}`"
            type="button"
            class="route-del-btn"
            @click="handlePoiDeleteBox(idx)"
          >
            ✕
          </button>
        </div>
      </div>

      <div class="sub-box-section">
        <div class="routes-header">
          <span class="block-label">Bandera Territorial ({{ currentPoiFlagTargetId }})</span>
          <button
            id="btn-poi-flag-toggle"
            type="button"
            class="route-add-toggle-btn"
            @click="togglePoiFlag"
          >
            {{ currentPoiFlag ? 'Quitar' : '+ Bandera' }}
          </button>
        </div>
        <div v-if="currentPoiFlag" class="coords-two">
          <label class="coord-field">
            <span>X</span>
            <input
              id="input-poi-flag-x"
              type="number"
              step="0.01"
              aria-label="Coordenada X de bandera de POI"
              class="coord-input"
              :value="currentPoiFlag.tile.x"
              @change="
                updateEntityFlagCoord(
                  'poi',
                  currentPoiFlagTargetId,
                  currentPoiFlag.tile,
                  'x',
                  $event
                )
              "
            />
          </label>
          <label class="coord-field">
            <span>Y</span>
            <input
              id="input-poi-flag-y"
              type="number"
              step="0.01"
              aria-label="Coordenada Y de bandera de POI"
              class="coord-input"
              :value="currentPoiFlag.tile.y"
              @change="
                updateEntityFlagCoord(
                  'poi',
                  currentPoiFlagTargetId,
                  currentPoiFlag.tile,
                  'y',
                  $event
                )
              "
            />
          </label>
        </div>
      </div>

      <div class="routes-section">
        <div class="routes-header">
          <span class="block-label">Conexiones ({{ incidentRoutes.length }})</span>
          <button
            v-if="connectablePois.length > 0"
            id="btn-inspector-toggle-add-route"
            type="button"
            class="route-add-toggle-btn"
            :class="{ active: showAddRouteForm }"
            @click="toggleAddRouteForm"
          >
            {{ showAddRouteForm ? 'Cancelar' : '+ Conectar' }}
          </button>
        </div>

        <div v-if="showAddRouteForm" class="add-route-form">
          <select
            id="select-inspector-new-route-target"
            v-model="newRouteTargetId"
            class="inspector-select"
            aria-label="POI de destino"
          >
            <option value="">-- Elegir destino --</option>
            <option v-for="poi in connectablePois" :key="poi.id" :value="poi.id">
              {{ poi.name }} ({{ poi.type }})
            </option>
          </select>
          <input
            id="input-inspector-new-route-name"
            v-model="newRouteName"
            type="text"
            class="inspector-input"
            placeholder="Nombre de ruta (opcional)"
            aria-label="Nombre de la nueva ruta"
            @keydown.enter="submitAddRoute"
          />
          <div class="add-route-footer">
            <select
              id="select-inspector-new-route-type"
              v-model="newRouteType"
              class="inspector-select"
              aria-label="Tipo de ruta"
            >
              <option v-for="rt in ROUTE_TYPES" :key="rt" :value="rt">
                {{ ROUTE_TYPE_LABELS[rt] }}
              </option>
            </select>
            <button
              id="btn-inspector-add-route"
              type="button"
              class="insp-btn primary"
              :disabled="!newRouteTargetId"
              @click="submitAddRoute"
            >
              Agregar
            </button>
          </div>
        </div>

        <ul v-if="incidentRoutes.length > 0" class="route-list">
          <li v-for="edge in incidentRoutes" :key="edge.id" class="route-item">
            <div class="route-row">
              <div class="route-info">
                <span class="route-dest">
                  <span class="route-dir-arrow">{{ getRouteDisplayInfo(edge).arrow }}</span>
                  {{ getRouteDisplayInfo(edge).primaryLabel }}
                </span>
                <span v-if="getRouteDisplayInfo(edge).destinationLabel" class="route-sub-dest">
                  hacia {{ getRouteDisplayInfo(edge).destinationLabel }}
                </span>
              </div>
              <div class="route-actions">
                <button
                  :id="`btn-inspector-select-route-${edge.id}`"
                  type="button"
                  class="route-gate-btn"
                  :class="{ 'has-gate': store.selectedRouteId === edge.id }"
                  title="Editar ruta, waypoints y cajas"
                  @click="store.selectRoute(edge.id)"
                >
                  ✎
                </button>
                <button
                  :id="`btn-inspector-gate-route-${edge.id}`"
                  type="button"
                  class="route-gate-btn"
                  :class="{ 'has-gate': Boolean(edge.gate?.conditions.length) }"
                  title="Configurar bloqueos de esta ruta"
                  @click="toggleGateEditor(edge.id)"
                >
                  <span class="emoji">🔒</span>
                  <span v-if="edge.gate?.conditions.length" class="route-gate-count">{{
                    edge.gate.conditions.length
                  }}</span>
                </button>
                <button
                  :id="`btn-inspector-del-route-${edge.id}`"
                  type="button"
                  class="route-del-btn"
                  title="Desconectar ruta (deshacer con Ctrl+Z)"
                  @click="store.deleteRouteById(edge.id)"
                >
                  ✕
                </button>
              </div>
            </div>
            <StudioRouteGateEditor
              v-if="expandedGateRouteId === edge.id"
              :route-id="edge.id"
              :route-label="getRouteDisplayInfo(edge).primaryLabel"
              :from-node-label="getRouteDisplayInfo(edge).fromNodeLabel"
              :to-node-label="getRouteDisplayInfo(edge).toNodeLabel"
              :default-scope="getRouteDisplayInfo(edge).defaultScope"
              :gate="edge.gate"
              @update="store.updateRouteGate(edge.id, $event)"
            />
          </li>
        </ul>
        <p v-else class="routes-empty-hint">Sin conexiones activas.</p>
      </div>
    </div>

    <!-- Standalone Route Inspector Panel -->
    <div v-if="activeRoute" id="inspector-route-panel" class="inspector-block">
      <div class="block-header-row">
        <span class="block-label">Ruta Seleccionada ({{ activeRoute.id }})</span>
        <button
          id="btn-route-panel-close"
          type="button"
          class="insp-btn compact-btn"
          title="Cerrar inspector de ruta"
          @click="store.selectRoute(null)"
        >
          ✕
        </button>
      </div>

      <label class="field-label">
        <span>Nombre de ruta</span>
        <input
          id="input-route-name"
          type="text"
          aria-label="Nombre de ruta"
          class="inspector-input"
          :value="activeRoute.name ?? ''"
          @change="
            store.updateRouteMetadata(activeRoute.id, {
              name: ($event.target as HTMLInputElement).value
            })
          "
        />
      </label>

      <div class="coords-two">
        <label class="field-label">
          <span>Tipo</span>
          <select
            id="select-route-type"
            aria-label="Tipo de ruta"
            class="inspector-select"
            :value="activeRoute.routeType"
            @change="handleRouteTypeChange"
          >
            <option v-for="rt in ROUTE_TYPES" :key="rt" :value="rt">
              {{ ROUTE_TYPE_LABELS[rt] }}
            </option>
          </select>
        </label>

        <label class="field-label">
          <span>Nº Ruta (ZoneCode)</span>
          <input
            id="input-route-number"
            type="number"
            min="1"
            max="254"
            aria-label="Número de ruta"
            class="inspector-input"
            :value="activeRoute.routeNumber ?? ''"
            @change="handleRouteNumberChange"
          />
        </label>
      </div>

      <div class="poi-flags-checks">
        <label class="chk-inline">
          <input
            id="chk-route-sea"
            type="checkbox"
            aria-label="Ruta marítima"
            :checked="Boolean(activeRoute.isSeaRoute)"
            @change="
              store.updateRouteMetadata(activeRoute.id, {
                isSeaRoute: ($event.target as HTMLInputElement).checked
              })
            "
          />
          <span>Ruta Marítima</span>
        </label>
        <label class="chk-inline">
          <input
            id="chk-route-water-crossing"
            type="checkbox"
            aria-label="Cruce de agua"
            :checked="Boolean(activeRoute.isWaterCrossing)"
            @change="
              store.updateRouteMetadata(activeRoute.id, {
                isWaterCrossing: ($event.target as HTMLInputElement).checked
              })
            "
          />
          <span>Cruce de Agua</span>
        </label>
        <label class="chk-inline">
          <input
            id="chk-route-one-way"
            type="checkbox"
            aria-label="Ruta en un solo sentido"
            :checked="Boolean(activeRoute.isOneWayForward)"
            @change="
              store.updateRouteMetadata(activeRoute.id, {
                isOneWayForward: ($event.target as HTMLInputElement).checked
              })
            "
          />
          <span>Un solo sentido</span>
        </label>
      </div>

      <div class="sub-box-section">
        <div class="routes-header">
          <span class="block-label">Waypoints ({{ activeRoute.waypoints.length }})</span>
          <button
            id="btn-route-wp-add"
            type="button"
            class="route-add-toggle-btn"
            @click="handleRouteAddWaypoint"
          >
            + Waypoint
          </button>
        </div>
        <div v-for="(wp, idx) in activeRoute.waypoints" :key="`wp_${idx}`" class="box-chip-row">
          <span>#{{ idx + 1 }}: ({{ wp.x }}, {{ wp.y }})</span>
          <button
            :id="`btn-route-wp-del-${idx}`"
            type="button"
            class="route-del-btn"
            :disabled="activeRoute.waypoints.length <= 2"
            @click="handleRouteDeleteWaypoint(idx)"
          >
            ✕
          </button>
        </div>
      </div>

      <div class="sub-box-section">
        <div class="routes-header">
          <span class="block-label"
            >Cajas de Ruta ({{ activeRoute.parcelBoxes?.length ?? 0 }})</span
          >
          <button
            id="btn-route-box-add"
            type="button"
            class="route-add-toggle-btn"
            @click="handleRouteAddBox"
          >
            + Caja
          </button>
        </div>
        <div
          v-for="(box, idx) in activeRoute.parcelBoxes ?? []"
          :key="`rbox_${idx}`"
          class="box-chip-row"
        >
          <span>({{ box.x }}, {{ box.y }}) {{ box.w }}×{{ box.h }}</span>
          <button
            :id="`btn-route-box-del-${idx}`"
            type="button"
            class="route-del-btn"
            @click="handleRouteDeleteBox(idx)"
          >
            ✕
          </button>
        </div>
      </div>

      <div class="sub-box-section">
        <div class="routes-header">
          <span class="block-label">Bandera de Ruta</span>
          <button
            id="btn-route-flag-toggle"
            type="button"
            class="route-add-toggle-btn"
            @click="toggleRouteFlag"
          >
            {{ activeRouteFlag ? 'Quitar' : '+ Bandera' }}
          </button>
        </div>
        <div v-if="activeRouteFlag" class="coords-two">
          <label class="coord-field">
            <span>X</span>
            <input
              id="input-route-flag-x"
              type="number"
              step="0.01"
              aria-label="Coordenada X de bandera de ruta"
              class="coord-input"
              :value="activeRouteFlag.tile.x"
              @change="
                updateEntityFlagCoord('route', activeRoute.id, activeRouteFlag.tile, 'x', $event)
              "
            />
          </label>
          <label class="coord-field">
            <span>Y</span>
            <input
              id="input-route-flag-y"
              type="number"
              step="0.01"
              aria-label="Coordenada Y de bandera de ruta"
              class="coord-input"
              :value="activeRouteFlag.tile.y"
              @change="
                updateEntityFlagCoord('route', activeRoute.id, activeRouteFlag.tile, 'y', $event)
              "
            />
          </label>
        </div>
      </div>

      <StudioRouteGateEditor
        :route-id="activeRoute.id"
        :route-label="activeRoute.name ?? activeRoute.id"
        :from-node-label="activeRoute.fromNodeId"
        :to-node-label="activeRoute.toNodeId"
        default-scope="from_to_route"
        :gate="activeRoute.gate"
        @update="store.updateRouteGate(activeRoute.id, $event)"
      />
    </div>
  </section>
</template>

<style scoped lang="scss">
.inspector-tab {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: $spacing-md;
  overflow-y: auto;
}

.inspector-block {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: $spacing-sm;
  border: 1px solid var(--slate-800);
  border-radius: $radius-md;
  background: var(--slate-800);
}

.block-label {
  color: var(--slate-400);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.inspector-select,
.inspector-input,
.coord-input {
  width: 100%;
  padding: $spacing-xs $spacing-sm;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--dark);
  color: var(--slate-50);
  font-size: var(--font-12);
  outline: none;

  &:focus {
    border-color: var(--sky);
  }
}

.entity-header {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}

.entity-thumb-box {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 48px;
  height: 48px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--dark);
  flex-shrink: 0;
}

.entity-thumb {
  width: auto;
  max-width: 44px;
  height: 40px;
  aspect-ratio: 1 / 1;
  object-fit: contain;
  image-rendering: pixelated;
}

.entity-title-meta {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  min-width: 0;
}

.entity-kind-tag {
  color: var(--amber);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  text-transform: uppercase;
}

.entity-label {
  color: var(--white);
  font-size: var(--font-13);
}

.entity-file {
  color: var(--slate-400);
  font-family: monospace;
  font-size: var(--font-10);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.coords-form {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(3, 1fr);
}

.coord-field {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  color: var(--slate-400);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
}

.coord-static {
  padding: $spacing-xs $spacing-xs;
  border-radius: $radius-sm;
  background: var(--dark);
  color: var(--slate-300);
  font-family: monospace;
  font-size: var(--font-12);
  text-align: center;
}

.flip-action-row {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(2, 1fr);
}

.action-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(3, 1fr);
}

.rename-row {
  display: flex;
  gap: $spacing-xs;
}

.insp-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-2xs;
  padding: $spacing-xs $spacing-sm;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--slate-900);
  color: var(--slate-50);
  font-size: var(--font-11);
  font-weight: $font-weight-semibold;
  cursor: pointer;

  &:hover {
    background: var(--slate-700);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &.active {
    background: Rgb(56 189 248 / 20%);
    color: var(--sky);
    border-color: var(--sky);
  }

  &.primary {
    background: color-mix(in sRGB, var(--sky) 22%, var(--slate-900));
    color: var(--sky);
    border-color: var(--sky);
  }

  &.danger {
    background: Rgb(239 68 68 / 18%);
    color: var(--red-300);
    border-color: var(--red-light);
  }
}

.poi-stats {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm;
  color: var(--slate-400);
  font-family: monospace;
  font-size: var(--font-10);
}

.poi-fishing-row {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
}

.routes-section {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.routes-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
}

.route-add-toggle-btn {
  padding: $spacing-2xs $spacing-xs;
  border: 1px solid var(--sky);
  border-radius: $radius-sm;
  background: color-mix(in sRGB, var(--sky) 15%, var(--dark));
  color: var(--sky);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  cursor: pointer;

  &.active {
    background: var(--dark);
    color: var(--slate-300);
    border-color: var(--slate-700);
  }
}

.add-route-form {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  padding: $spacing-xs;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--slate-900);
}

.add-route-footer {
  display: grid;
  align-items: center;
  gap: $spacing-xs;
  grid-template-columns: 1fr auto;
}

.routes-empty-hint {
  margin: 0;
  color: var(--slate-400);
  font-size: var(--font-10);
}

.route-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  margin: 0;
  padding: 0;
  list-style: none;
}

.route-item {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
}

.route-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-xs $spacing-xs;
  border-radius: $radius-sm;
  background: var(--dark);
  color: var(--slate-300);
  font-size: var(--font-11);
}

.route-info {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  min-inline-size: 0;
}

.route-dest {
  color: var(--slate-100);
  font-weight: $font-weight-bold;
}

.route-dir-arrow {
  color: var(--sky);
}

.route-sub-dest {
  color: var(--slate-400);
  font-size: var(--font-10);
}

.route-actions {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
}

.route-gate-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-2xs;
  padding: 0 $spacing-2xs;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--slate-300);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  min-inline-size: 28px;
  min-block-size: 28px;
  cursor: pointer;

  &.has-gate {
    background: color-mix(in sRGB, var(--amber-400) 20%, var(--slate-800));
    color: var(--amber-300);
    border-color: var(--amber-400);
  }
}

.route-gate-count {
  font-size: var(--font-10);
}

.route-del-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  min-width: 28px;
  min-height: 28px;
  border: none;
  background: transparent;
  color: var(--slate-400);
  cursor: pointer;

  &:hover {
    color: var(--red-light);
  }

  @media (width <= 768px) {
    min-width: 36px;
    min-height: 36px;
  }
}

.empty-hint {
  margin: 0;
  padding: $spacing-md;
  border: 1px dashed var(--slate-700);
  border-radius: $radius-md;
  color: var(--slate-400);
  font-size: var(--font-11);
  line-height: 1.5;
}

.rot-angle {
  color: var(--sky);
  font-family: monospace;
  font-size: var(--font-10);
}

.block-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
}

.poi-top-actions {
  display: inline-flex;
  gap: $spacing-2xs;
}

.compact-btn {
  padding: $spacing-2xs $spacing-xs;
  font-size: var(--font-10);
}

.field-label {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  color: var(--slate-300);
  font-size: var(--font-11);
}

.poi-flags-checks {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm;
}

.chk-inline {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  color: var(--slate-200);
  font-size: var(--font-11);
  cursor: pointer;
}

.sub-box-section {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  padding-block-start: $spacing-xs;
  border-block-start: 1px solid var(--slate-700);
}

.box-chip-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: $spacing-2xs $spacing-xs;
  border-radius: $radius-sm;
  background: var(--dark);
  color: var(--slate-300);
  font-family: monospace;
  font-size: var(--font-10);
}

.coords-two {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: 1fr 1fr;
}

@media (width <= 768px) {
  .insp-btn {
    min-height: 36px;
  }
}
</style>
