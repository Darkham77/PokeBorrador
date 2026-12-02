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

import {
  getCanonicalAssetFlip,
  resolveCanonicalAssetUrl
} from '../../logic/map/canonicalAssetsRegistry.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { RouteEdge } from '../../types/map/poiTypes.ts';
import RegionalLocalMapModal from './RegionalLocalMapModal.vue';

const store = useRegionalContinentStudioStore();
const showLocalMapModal = ref<boolean>(false);
const inputX = ref<number>(0);
const inputY = ref<number>(0);
const poiNameInput = ref<string>('');

const entity = computed(() => store.selectedEntity);
const currentPoi = computed(() => store.selectedPOI);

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
    poiNameInput.value = poi?.name ?? '';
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

function getDestinationName(edge: RouteEdge): string {
  if (!currentPoi.value) return '';
  const targetId = edge.fromNodeId === currentPoi.value.id ? edge.toNodeId : edge.fromNodeId;
  return store.pois.find((p) => p.id === targetId)?.name ?? targetId;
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
      <span class="block-label">Asentamiento / POI Activo</span>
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

      <div v-if="incidentRoutes.length > 0" class="routes-section">
        <span class="block-label">Conexiones ({{ incidentRoutes.length }})</span>
        <ul class="route-list">
          <li v-for="edge in incidentRoutes" :key="edge.id" class="route-row">
            <span class="route-dest">→ {{ getDestinationName(edge) }}</span>
            <button
              :id="`btn-inspector-del-route-${edge.id}`"
              type="button"
              class="route-del-btn"
              title="Desconectar ruta"
              @click="store.deleteRouteById(edge.id)"
            >
              ✕
            </button>
          </li>
        </ul>
      </div>

      <button
        id="btn-inspector-local-map"
        type="button"
        class="insp-btn full-width"
        @click="showLocalMapModal = true"
      >
        <span class="emoji">🔍</span> Ver Croquis Local
      </button>
    </div>

    <RegionalLocalMapModal
      v-if="showLocalMapModal && currentPoi"
      :poi="currentPoi"
      :regional-seed="store.seed"
      @close="showLocalMapModal = false"
    />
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

  &.active {
    background: Rgb(56 189 248 / 20%);
    color: var(--sky);
    border-color: var(--sky);
  }

  &.danger {
    background: Rgb(239 68 68 / 18%);
    color: var(--red-300);
    border-color: var(--red-light);
  }

  &.full-width {
    width: 100%;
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

.route-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  margin: 0;
  padding: 0;
  list-style: none;
}

.route-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: $spacing-xs $spacing-xs;
  border-radius: $radius-sm;
  background: var(--dark);
  color: var(--slate-300);
  font-size: var(--font-11);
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

@media (width <= 768px) {
  .insp-btn {
    min-height: 36px;
  }
}
</style>
