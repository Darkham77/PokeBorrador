<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioRegionTab.vue
 *
 * REGIONAL METADATA & INTER-REGION LINK AUTHORING PANEL
 *
 * Configures `regionId`, `displayName`, `startNodeId`, `worldPlacement` (`offsetX/Y`),
 * multi-region border/ferry/magnet-train connectors (`interRegionLinks` with `StudioRouteGateEditor`),
 * and live pre-export `RegionPackage` validation.
 */

import { computed, ref } from 'vue';

import {
  INTER_REGION_LINK_KINDS,
  REGION_IDS,
  SPRITE_FACING_DIRECTIONS,
  type InterRegionLinkKind,
  type RegionId,
  type SpriteFacingDirection
} from '@/types/world/regionPackage';

import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { RouteGateRule } from '../../types/adventure/routeGateTypes.ts';
import type { StudioInterRegionLinkDraft } from '../../types/map/canonicalPresetTypes.ts';
import StudioRouteGateEditor from './StudioRouteGateEditor.vue';

const REGION_ID_SET: ReadonlySet<string> = new Set(REGION_IDS);
const SPRITE_FACING_SET: ReadonlySet<string> = new Set(SPRITE_FACING_DIRECTIONS);

function isRegionId(value: string): value is RegionId {
  return REGION_ID_SET.has(value);
}

function isSpriteFacingDirection(value: string): value is SpriteFacingDirection {
  return SPRITE_FACING_SET.has(value);
}

const store = useRegionalContinentStudioStore();

const LINK_KIND_LABELS: Readonly<Record<InterRegionLinkKind, string>> = {
  route_border: 'Frontera de Ruta',
  cave_transit: 'Cueva Compartida',
  ferry: 'Ferry Marítimo',
  magnet_train: 'Tren Magneto'
};

const FACING_LABELS: Readonly<Record<SpriteFacingDirection, string>> = {
  down: 'Abajo (Sur)',
  up: 'Arriba (Norte)',
  left: 'Izquierda (Oeste)',
  right: 'Derecha (Este)'
};

const validationMessage = ref<string>('');
const validationOk = ref<boolean>(true);
const editingLinkId = ref<string | null>(null);
const draftLink = ref<StudioInterRegionLinkDraft | null>(null);

const meta = computed(() => store.regionMetadata);
const targetRegions = computed<readonly RegionId[]>(() =>
  REGION_IDS.filter((r) => r !== meta.value.regionId)
);

function startNewLink(): void {
  const defaultTargetRegion = targetRegions.value[0] ?? 'kanto';
  const defaultFromNode = meta.value.startNodeId || store.pois[0]?.id || 'start_town';
  const uniqueId = `link_${meta.value.regionId}_${defaultTargetRegion}_${Temporal.Now.instant().epochMilliseconds}`;
  editingLinkId.value = null;
  draftLink.value = {
    id: uniqueId,
    label: `Conexión ${meta.value.regionId} ↔ ${defaultTargetRegion}`,
    kind: 'route_border',
    fromNodeId: defaultFromNode,
    toRegionId: defaultTargetRegion,
    toNodeId: '',
    bidirectional: true,
    distance: 1,
    arrivalFacing: 'down'
  };
}

function startEditLink(link: StudioInterRegionLinkDraft): void {
  editingLinkId.value = link.id;
  draftLink.value = { ...link };
}

function cancelLinkDraft(): void {
  editingLinkId.value = null;
  draftLink.value = null;
}

function commitLinkDraft(): void {
  const cur = draftLink.value;
  if (!cur) return;
  const trimmedId = cur.id.trim();
  const trimmedLabel = cur.label.trim();
  const trimmedTo = cur.toNodeId.trim();
  if (!trimmedId || !trimmedLabel || !cur.fromNodeId || !trimmedTo) {
    validationOk.value = false;
    validationMessage.value =
      'Completa ID, etiqueta, nodo origen y nodo destino del enlace interregional.';
    return;
  }
  const previousId = editingLinkId.value;
  if (
    previousId !== trimmedId &&
    meta.value.interRegionLinks.some((link) => link.id === trimmedId)
  ) {
    validationOk.value = false;
    validationMessage.value = `Ya existe otro enlace interregional con ID "${trimmedId}".`;
    return;
  }
  if (previousId && previousId !== trimmedId) {
    store.deleteInterRegionLink(previousId);
  }
  store.upsertInterRegionLink({
    ...cur,
    id: trimmedId,
    label: trimmedLabel,
    toNodeId: trimmedTo,
    distance: Math.max(1, cur.distance)
  });
  editingLinkId.value = null;
  draftLink.value = null;
}

function updateDraftLinkGate(gate: RouteGateRule | undefined): void {
  if (!draftLink.value) return;
  const { gate: _prevGate, ...rest } = draftLink.value;
  draftLink.value = gate ? { ...rest, gate } : rest;
}

function handleValidatePackage(): void {
  try {
    const pkg = store.compileCurrentRegionPackage();
    validationOk.value = true;
    validationMessage.value = `Válido · ${pkg.nodes.length} nodos · ${pkg.edges.length} rutas · ${pkg.interRegionLinks.length} enlaces`;
  } catch (err) {
    validationOk.value = false;
    validationMessage.value = err instanceof Error ? err.message : String(err);
  }
}

function handleRegionIdChange(e: Event): void {
  const val = (e.target as HTMLSelectElement).value;
  if (!isRegionId(val)) return;
  store.updateRegionSettings({ regionId: val });
}

function handleArrivalFacingChange(e: Event): void {
  if (!draftLink.value) return;
  const val = (e.target as HTMLSelectElement).value;
  if (!isSpriteFacingDirection(val)) return;
  draftLink.value.arrivalFacing = val;
}

function handleDisplayNameChange(e: Event): void {
  store.updateRegionSettings({ displayName: (e.target as HTMLInputElement).value });
}

function handleStartNodeChange(e: Event): void {
  store.updateRegionSettings({ startNodeId: (e.target as HTMLSelectElement).value });
}

function handleOffsetXChange(e: Event): void {
  const offsetX = Number((e.target as HTMLInputElement).value);
  if (!Number.isFinite(offsetX)) return;
  store.updateRegionSettings({
    worldPlacement: { offsetX, offsetY: meta.value.worldPlacement.offsetY }
  });
}

function handleOffsetYChange(e: Event): void {
  const offsetY = Number((e.target as HTMLInputElement).value);
  if (!Number.isFinite(offsetY)) return;
  store.updateRegionSettings({
    worldPlacement: { offsetX: meta.value.worldPlacement.offsetX, offsetY }
  });
}
</script>

<template>
  <section class="region-tab">
    <div class="region-block">
      <span class="block-label">Identidad de Región</span>

      <label class="field-label">
        <span>Region ID</span>
        <select
          id="select-region-id"
          aria-label="ID de región"
          class="reg-select"
          :value="meta.regionId"
          @change="handleRegionIdChange"
        >
          <option v-for="rid in REGION_IDS" :key="rid" :value="rid">{{ rid }}</option>
        </select>
      </label>

      <label class="field-label">
        <span>Nombre visible</span>
        <input
          id="input-region-display-name"
          type="text"
          aria-label="Nombre visible de región"
          class="reg-input"
          :value="meta.displayName"
          @change="handleDisplayNameChange"
        />
      </label>

      <label class="field-label">
        <span>Nodo Inicial (Start)</span>
        <select
          id="select-region-start-node"
          aria-label="Nodo inicial de región"
          class="reg-select"
          :value="meta.startNodeId"
          @change="handleStartNodeChange"
        >
          <option v-for="poi in store.pois" :key="poi.id" :value="poi.id">
            {{ poi.name }} ({{ poi.id }})
          </option>
        </select>
      </label>

      <div class="offset-grid">
        <label class="field-label">
          <span>World Offset X</span>
          <input
            id="input-region-offset-x"
            type="number"
            aria-label="Desplazamiento global X"
            class="reg-input"
            :value="meta.worldPlacement.offsetX"
            @change="handleOffsetXChange"
          />
        </label>
        <label class="field-label">
          <span>World Offset Y</span>
          <input
            id="input-region-offset-y"
            type="number"
            aria-label="Desplazamiento global Y"
            class="reg-input"
            :value="meta.worldPlacement.offsetY"
            @change="handleOffsetYChange"
          />
        </label>
      </div>
    </div>

    <div class="region-block">
      <div class="block-header">
        <span class="block-label"
          >Enlaces Interregionales ({{ meta.interRegionLinks.length }})</span
        >
        <button
          id="btn-region-link-add"
          type="button"
          class="reg-btn primary"
          @click="startNewLink"
        >
          + Enlace
        </button>
      </div>

      <div v-if="draftLink" class="link-form">
        <input
          id="input-link-id"
          v-model="draftLink.id"
          type="text"
          class="reg-input"
          placeholder="ID del enlace"
          aria-label="ID del enlace interregional"
        />
        <input
          id="input-link-label"
          v-model="draftLink.label"
          type="text"
          class="reg-input"
          placeholder="Etiqueta visible"
          aria-label="Etiqueta del enlace interregional"
        />
        <select
          id="select-link-kind"
          v-model="draftLink.kind"
          class="reg-select"
          aria-label="Tipo de enlace interregional"
        >
          <option v-for="k in INTER_REGION_LINK_KINDS" :key="k" :value="k">
            {{ LINK_KIND_LABELS[k] }}
          </option>
        </select>
        <select
          id="select-link-from-node"
          v-model="draftLink.fromNodeId"
          class="reg-select"
          aria-label="Nodo origen"
        >
          <option v-for="poi in store.pois" :key="poi.id" :value="poi.id">
            Desde: {{ poi.name }} ({{ poi.id }})
          </option>
        </select>
        <select
          id="select-link-to-region"
          v-model="draftLink.toRegionId"
          class="reg-select"
          aria-label="Región destino"
        >
          <option v-for="r in targetRegions" :key="r" :value="r">Hacia región: {{ r }}</option>
        </select>
        <input
          id="input-link-to-node"
          v-model="draftLink.toNodeId"
          type="text"
          class="reg-input"
          placeholder="Nodo destino (ej: vermilion)"
          aria-label="Nodo destino interregional"
        />
        <div class="offset-grid">
          <label class="field-label">
            <span>Distancia</span>
            <input
              id="input-link-distance"
              v-model.number="draftLink.distance"
              type="number"
              min="1"
              aria-label="Distancia del enlace"
              class="reg-input"
            />
          </label>
          <label class="field-label">
            <span>Orientación llegada</span>
            <select
              id="select-link-arrival-facing"
              :value="draftLink.arrivalFacing ?? 'down'"
              aria-label="Orientación de llegada"
              class="reg-select"
              @change="handleArrivalFacingChange"
            >
              <option v-for="f in SPRITE_FACING_DIRECTIONS" :key="f" :value="f">
                {{ FACING_LABELS[f] }}
              </option>
            </select>
          </label>
        </div>
        <label class="chk-row">
          <input
            id="chk-link-bidirectional"
            v-model="draftLink.bidirectional"
            type="checkbox"
            aria-label="Enlace bidireccional"
          />
          <span>Enlace bidireccional</span>
        </label>
        <StudioRouteGateEditor
          :route-id="draftLink.id"
          :route-label="draftLink.label"
          :from-node-label="draftLink.fromNodeId"
          :to-node-label="`${draftLink.toRegionId}:${draftLink.toNodeId}`"
          default-scope="from_to_route"
          :gate="draftLink.gate"
          @update="updateDraftLinkGate"
        />
        <div class="form-actions">
          <button
            id="btn-region-link-save"
            type="button"
            class="reg-btn primary"
            @click="commitLinkDraft"
          >
            Guardar Enlace
          </button>
          <button
            id="btn-region-link-cancel"
            type="button"
            class="reg-btn"
            @click="cancelLinkDraft"
          >
            Cancelar
          </button>
        </div>
      </div>

      <ul v-if="meta.interRegionLinks.length > 0" class="link-list">
        <li v-for="link in meta.interRegionLinks" :key="link.id" class="link-item">
          <button
            :id="`btn-link-edit-${link.id}`"
            type="button"
            class="link-summary"
            @click="startEditLink(link)"
          >
            <strong>{{ link.label }}</strong>
            <span>{{ link.fromNodeId }} → {{ link.toRegionId }}:{{ link.toNodeId }}</span>
          </button>
          <button
            :id="`btn-link-del-${link.id}`"
            type="button"
            class="del-btn"
            title="Eliminar enlace"
            @click="store.deleteInterRegionLink(link.id)"
          >
            ✕
          </button>
        </li>
      </ul>
      <p v-else class="empty-msg">Sin enlaces interregionales definidos.</p>
    </div>

    <div class="region-block">
      <button
        id="btn-region-validate"
        type="button"
        class="reg-btn primary"
        @click="handleValidatePackage"
      >
        ✓ Validar RegionPackage
      </button>
      <p
        v-if="validationMessage"
        id="region-validation-status"
        class="validation-status"
        :class="validationOk ? 'is-ok' : 'is-error'"
      >
        {{ validationMessage }}
      </p>
    </div>
  </section>
</template>

<style scoped lang="scss">
.region-tab {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: $spacing-md;
  overflow-y: auto;
}

.region-block {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: $spacing-sm;
  border: 1px solid var(--slate-800);
  border-radius: $radius-md;
  background: var(--slate-800);
}

.block-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
}

.block-label {
  color: var(--slate-400);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.field-label {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  color: var(--slate-300);
  font-size: var(--font-11);
}

.reg-input,
.reg-select {
  width: 100%;
  padding: $spacing-xs $spacing-sm;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--dark);
  color: var(--slate-50);
  font-size: var(--font-12);

  &:focus-visible {
    border-color: var(--sky);
    outline: 2px solid var(--sky);
    outline-offset: 1px;
  }
}

.offset-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: 1fr 1fr;
}

.chk-row {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  color: var(--slate-200);
  font-size: var(--font-11);
  cursor: pointer;
}

.link-form {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  padding: $spacing-xs;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--dark);
}

.form-actions {
  display: flex;
  gap: $spacing-xs;
}

.reg-btn {
  padding: $spacing-xs $spacing-sm;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--slate-900);
  color: var(--slate-50);
  font-size: var(--font-11);
  font-weight: $font-weight-semibold;
  cursor: pointer;

  &.primary {
    background: color-mix(in oklch, var(--sky-dark) 78%, var(--dark));
    border-color: var(--sky);
  }
}

.link-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  margin: 0;
  padding: 0;
  list-style: none;
}

.link-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-xs;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--dark);
}

.link-summary {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--slate-300);
  font-size: var(--font-11);
  text-align: start;
  cursor: pointer;
}

.del-btn {
  min-width: 28px;
  min-height: 28px;
  border: none;
  background: transparent;
  color: var(--slate-400);
  cursor: pointer;

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      color: var(--red-light);
    }
  }
}

.empty-msg {
  margin: 0;
  color: var(--slate-400);
  font-size: var(--font-11);
}

.validation-status {
  margin: 0;
  font-size: var(--font-11);
  line-height: 1.4;

  &.is-ok {
    color: var(--emerald-400);
  }

  &.is-error {
    color: var(--red-light);
  }
}
</style>
