<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioTopBar.vue
 *
 * CLEAN TOP APPLICATION HEADER BAR FOR PHOTOSHOP-STYLE CONTINENT STUDIO
 *
 * Houses project/presets, Undo/Redo, display modes, defect auto-heal, zoom controls,
 * and PNG/JSON export in one non-overlapping horizontal strip.
 */

import { computed, ref, useTemplateRef, watch } from 'vue';

import { PERCENT_BASE_MULTIPLIER } from '@/logic/constants/gameplay';

import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { ContinentRenderMode } from '../../types/map/continentTypes.ts';
import type { AdventureSuiteToolId } from '../../types/map/studioNavigationTypes.ts';

const props = defineProps<{
  zoom: number;
}>();

const emit = defineEmits<{
  (e: 'zoom-in'): void;
  (e: 'zoom-out'): void;
  (e: 'reset-view'): void;
  (e: 'export-png'): void;
  (e: 'navigate', tool: AdventureSuiteToolId): void;
}>();

const store = useRegionalContinentStudioStore();
const jsonInputRef = useTemplateRef<HTMLInputElement>('jsonInputRef');
const draftProjectName = ref<string>(store.projectName);

watch(
  () => store.projectName,
  (next) => {
    draftProjectName.value = next;
  }
);

const zoomPercent = computed<number>(() => Math.round(props.zoom * PERCENT_BASE_MULTIPLIER));

const DISPLAY_MODE_ITEMS: readonly { readonly id: ContinentRenderMode; readonly label: string }[] =
  [
    { id: 'tiles_only', label: 'Tiles' },
    { id: 'hybrid', label: 'Híbrido' },
    { id: 'boxes_only', label: 'Cajas' },
    { id: 'pokégear', label: 'Pokégear' }
  ] as const;

async function handleProfileChange(e: Event): Promise<void> {
  const select = e.target as HTMLSelectElement;
  if (!select.value) return;
  const loaded = await store.loadProject(select.value);
  if (!loaded) {
    store.lastHealedReport = 'Error: no se pudo cargar el proyecto seleccionado.';
  }
}

async function handleProjectNameCommit(): Promise<void> {
  const trimmed = draftProjectName.value.trim();
  if (trimmed.length === 0) {
    draftProjectName.value = store.projectName;
    return;
  }
  if (trimmed === store.projectName) return;

  store.setProjectName(trimmed);
  if (store.activeProjectId) {
    const res = await store.renameSavedProject(store.activeProjectId, trimmed);
    store.lastHealedReport = res.ok
      ? `Proyecto renombrado a "${trimmed}"`
      : (res.errorMessage ?? 'Error al renombrar el proyecto');
  }
}

async function handleSaveProject(): Promise<void> {
  const nextName = draftProjectName.value.trim() || store.projectName;
  const res = await store.saveCurrentProject({ name: nextName });
  store.lastHealedReport = res.ok
    ? `Proyecto "${store.projectName}" guardado`
    : (res.errorMessage ?? 'Error al guardar el proyecto');
}

async function handleSaveProjectAsCopy(): Promise<void> {
  const baseName = draftProjectName.value.trim() || store.projectName;
  const res = await store.saveCurrentProject({ saveAsNew: true, name: `${baseName} (Copia)` });
  store.lastHealedReport = res.ok
    ? `Copia "${store.projectName}" guardada`
    : (res.errorMessage ?? 'Error al guardar copia del proyecto');
}

async function handleDeleteActiveProject(): Promise<void> {
  if (!store.activeProjectId) return;
  const removedName = store.projectName;
  const res = await store.deleteSavedProject(store.activeProjectId);
  store.lastHealedReport = res.ok
    ? `Proyecto "${removedName}" eliminado`
    : (res.errorMessage ?? 'Error al eliminar el proyecto');
}

function toggleOfficialFillerMode(): void {
  store.setOfficialFillerMode(store.officialFillerMode === 'organic' ? 'original' : 'organic');
}

function handleExportJson(): void {
  const jsonStr = store.exportProjectJson();
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${store.projectName || 'region'}_proyecto.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function handleJsonImport(e: Event): void {
  const target = e.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const content = ev.target?.result;
    if (typeof content === 'string') {
      const ok = store.importProjectJson(content);
      store.lastHealedReport = ok ? 'Proyecto JSON cargado' : 'Error: JSON inválido';
    }
  };
  reader.readAsText(file);
  target.value = '';
}

function handleExportRegionPackage(): void {
  const res = store.exportRegionPackageJson();
  if (res.status !== 'ok') {
    store.lastHealedReport = `Error RegionPackage: ${res.errorMessage}`;
    return;
  }
  const blob = new Blob([res.json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = res.filename;
  a.click();
  URL.revokeObjectURL(url);
  store.lastHealedReport = `RegionPackage exportado: ${res.filename}`;
}
</script>

<template>
  <header class="studio-top-bar">
    <!-- Left: Region identity & quick presets -->
    <div class="bar-group">
      <button
        id="btn-regional-new-blank"
        type="button"
        class="bar-btn"
        title="Crear mapa en blanco para dibujar una nueva región desde cero"
        @click="store.createBlankProject()"
      >
        <span class="emoji" aria-hidden="true">📄</span> Nuevo
      </button>
      <label for="input-studio-project-name" class="sr-only-label">Nombre del proyecto</label>
      <div class="project-name-box">
        <span class="emoji" aria-hidden="true">🗺️</span>
        <input
          id="input-studio-project-name"
          v-model="draftProjectName"
          type="text"
          class="project-name-input"
          maxlength="48"
          placeholder="Nombre del mapa..."
          title="Editar nombre del mapa antes o después de guardar"
          @blur="handleProjectNameCommit"
          @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
        />
      </div>
      <span class="dim-badge"
        >{{ store.continentMap?.width ?? store.mapDimension }}×{{
          store.continentMap?.height ?? store.mapDimension
        }}</span
      >

      <div class="preset-pills">
        <button
          id="btn-topbar-preset-kanto-official"
          type="button"
          class="bar-btn"
          :class="{ active: store.activeCanonicalPresetId === 'kanto_official' }"
          title="Cargar Kanto Oficial FireRed (410×400)"
          @click="store.loadCanonicalPreset('kanto_official')"
        >
          FireRed
        </button>
        <button
          id="btn-topbar-preset-kanto"
          type="button"
          class="bar-btn"
          :class="{ active: store.activeCanonicalPresetId === 'kanto' }"
          title="Cargar mapa canónico de Kanto"
          @click="store.loadCanonicalPreset('kanto')"
        >
          Kanto
        </button>
        <button
          id="btn-topbar-preset-johto"
          type="button"
          class="bar-btn"
          :class="{ active: store.activeCanonicalPresetId === 'johto' }"
          title="Cargar mapa canónico de Johto"
          @click="store.loadCanonicalPreset('johto')"
        >
          Johto
        </button>
      </div>

      <div v-if="store.activeCanonicalPresetId === 'kanto_official'" class="preset-pills">
        <button
          id="btn-topbar-filler-mode"
          type="button"
          class="bar-btn"
          :class="{ active: store.officialFillerMode === 'organic' }"
          :disabled="store.isGenerating"
          :title="
            store.officialFillerMode === 'organic'
              ? 'Cambiar entorno exterior a FireRed Original'
              : 'Cambiar entorno exterior a Kanto Orgánico'
          "
          @click="toggleOfficialFillerMode"
        >
          <span class="emoji" aria-hidden="true">{{
            store.officialFillerMode === 'organic' ? '🌿' : '🗺️'
          }}</span>
          {{ store.officialFillerMode === 'organic' ? 'Orgánico' : 'Original' }}
        </button>
        <button
          v-if="store.officialFillerMode === 'organic'"
          id="btn-topbar-filler-reroll"
          type="button"
          class="bar-btn"
          :disabled="store.isGenerating"
          aria-label="Nueva semilla de entorno orgánico"
          :title="`Regenerar paisaje orgánico (semilla #${store.officialFillerSeed})`"
          @click="store.rerollOfficialFillerSeed()"
        >
          🎲
        </button>
      </div>

      <template v-if="store.savedProfiles.length > 0">
        <label for="select-regional-profile" class="sr-only-label">Proyectos</label>
        <select
          id="select-regional-profile"
          class="bar-select"
          aria-label="Perfil regional guardado"
          title="Perfil regional guardado"
          :value="store.activeProjectId ?? ''"
          @change="handleProfileChange"
        >
          <option value="" disabled>Proyectos...</option>
          <option v-for="p in store.savedProfiles" :key="p.id" :value="p.id">
            {{ p.name }}
          </option>
        </select>
      </template>
    </div>

    <!-- Center: History & Display Modes -->
    <div class="bar-group">
      <button
        id="btn-regional-undo"
        type="button"
        class="bar-btn"
        :disabled="!store.canUndo"
        title="Deshacer (Ctrl+Z)"
        @click="store.undo()"
      >
        ↶
      </button>
      <button
        id="btn-regional-redo"
        type="button"
        class="bar-btn"
        :disabled="!store.canRedo"
        title="Rehacer (Ctrl+Y)"
        @click="store.redo()"
      >
        ↷
      </button>

      <div class="segmented-modes" role="group" aria-label="Modo de visualización">
        <button
          v-for="m in DISPLAY_MODE_ITEMS"
          :id="`btn-display-${m.id}`"
          :key="m.id"
          type="button"
          class="seg-btn"
          :class="{ active: store.displayMode === m.id }"
          @click="store.setDisplayMode(m.id)"
        >
          {{ m.label }}
        </button>
      </div>

      <label
        v-if="store.displayMode === 'boxes_only'"
        class="boxes-overlay-chk"
        title="Mostrar líneas y pines de red sobre cajas"
      >
        <input
          id="chk-boxes-network-overlay"
          v-model="store.showBoxModeNetworkOverlay"
          type="checkbox"
        />
        <span>Red</span>
      </label>

      <button
        id="btn-regional-toggle-boxes-flags"
        type="button"
        class="bar-btn"
        :class="{ active: store.isEditingBoxesAndFlags }"
        title="Editar cajas (parcelBoxes) y pines de banderas territoriales"
        @click="store.toggleBoxesAndFlags()"
      >
        <span class="emoji" aria-hidden="true">📦</span> Cajas/Banderas
      </button>

      <button
        id="btn-regional-heal-all"
        type="button"
        class="bar-btn"
        :class="store.detectedDefectCount > 0 ? 'warn' : 'success'"
        :disabled="store.isBusy"
        title="Auto-sanar todos los defectos de autotile del continente"
        @click="store.healEntireMapDefects()"
      >
        <span class="emoji">✨</span> Auto-Sanar ({{ store.detectedDefectCount }})
      </button>
    </div>

    <!-- Right: Zoom, Save & Export -->
    <div class="bar-group bar-right">
      <div class="zoom-cluster">
        <button
          id="btn-topbar-zoom-out"
          type="button"
          class="bar-btn compact"
          title="Alejar"
          @click="emit('zoom-out')"
        >
          −
        </button>
        <button
          id="btn-regional-center-view"
          type="button"
          class="bar-btn zoom-readout"
          title="Centrar vista"
          @click="emit('reset-view')"
        >
          {{ zoomPercent }}%
        </button>
        <button
          id="btn-topbar-zoom-in"
          type="button"
          class="bar-btn compact"
          title="Acercar"
          @click="emit('zoom-in')"
        >
          +
        </button>
      </div>

      <button
        id="btn-regional-save"
        type="button"
        class="bar-btn primary"
        title="Guardar proyecto localmente"
        @click="handleSaveProject"
      >
        <span class="emoji">💾</span> Guardar
      </button>
      <button
        v-if="store.activeProjectId"
        id="btn-regional-save-as"
        type="button"
        class="bar-btn"
        title="Guardar como copia nueva"
        @click="handleSaveProjectAsCopy"
      >
        <span class="emoji">💾</span>+
      </button>
      <button
        v-if="store.activeProjectId"
        id="btn-regional-delete-project"
        type="button"
        class="bar-btn warn"
        title="Eliminar proyecto guardado actual"
        @click="handleDeleteActiveProject"
      >
        <span class="emoji">🗑️</span>
      </button>
      <button
        id="btn-regional-import-json"
        type="button"
        class="bar-btn"
        title="Importar JSON"
        @click="jsonInputRef?.click()"
      >
        <span class="emoji">📥</span> JSON
      </button>
      <button
        id="btn-regional-export-json"
        type="button"
        class="bar-btn"
        title="Exportar proyecto JSON"
        @click="handleExportJson"
      >
        <span class="emoji">📤</span> JSON
      </button>
      <button
        id="btn-regional-export-package"
        type="button"
        class="bar-btn primary"
        title="Compilar y descargar RegionPackage validado para producción"
        @click="handleExportRegionPackage"
      >
        <span class="emoji" aria-hidden="true">📦</span> RegionPackage
      </button>
      <button
        id="btn-regional-export-png"
        type="button"
        class="bar-btn success"
        title="Exportar imagen PNG a resolución nativa"
        @click="emit('export-png')"
      >
        <span class="emoji">🖼️</span> PNG
      </button>
      <button
        id="btn-regional-nav-assets"
        type="button"
        class="bar-btn"
        title="Abrir Inspector de Atlas"
        @click="emit('navigate', 'atlas')"
      >
        <span class="emoji">🎨</span> Atlas
      </button>
    </div>

    <input
      id="studio-topbar-input-json"
      ref="jsonInputRef"
      type="file"
      accept=".json"
      aria-label="Importar archivo JSON"
      class="hidden-file-input"
      @change="handleJsonImport"
    />
  </header>
</template>

<style scoped lang="scss">
.studio-top-bar {
  z-index: calc(var(--z-map-floor) + 14);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-2xs $spacing-sm;
  min-height: 40px;
  padding: $spacing-xs $spacing-sm;
  background: var(--slate-900);
  border-block-end: 1px solid var(--slate-800);
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  @media (width <= 768px) {
    padding-inline-end: $spacing-xl;
    mask-image: linear-gradient(to right, #000 92%, transparent 100%);
  }
}

.bar-group {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  flex-shrink: 0;
}

.project-name-box {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  padding: 2px $spacing-xs;
  border: 1px solid var(--slate-700);
  border-radius: $radius-md;
  background-color: var(--slate-800);

  &:focus-within {
    border-color: var(--sky);
  }
}

.project-name-input {
  padding: 0;
  border: none;
  background: transparent;
  color: var(--sky);
  font-size: var(--font-13);
  font-weight: $font-weight-bold;
  inline-size: clamp(7.5rem, 12dvw, 11.5rem);
  outline: none;

  &::placeholder {
    color: var(--slate-400);
  }
}

.dim-badge {
  padding: $spacing-2xs $spacing-xs;
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--slate-400);
  font-family: monospace;
  font-size: var(--font-11);
}

.preset-pills,
.segmented-modes,
.zoom-cluster {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  padding: $spacing-2xs;
  border: 1px solid var(--slate-800);
  border-radius: $radius-md;
  background: var(--dark);
}

.seg-btn {
  padding: $spacing-2xs $spacing-sm;
  border: none;
  border-radius: $radius-sm;
  background: transparent;
  color: var(--slate-400);
  font-size: var(--font-11);
  font-weight: $font-weight-semibold;
  cursor: pointer;

  &:hover {
    color: var(--slate-50);
  }

  &.active {
    background: var(--slate-800);
    color: var(--sky);
  }
}

.bar-select {
  padding: $spacing-2xs $spacing-sm;
  border: 1px solid var(--slate-700);
  border-radius: $radius-md;
  background: var(--slate-800);
  color: var(--slate-50);
  font-size: var(--font-11);
  outline: none;
  cursor: pointer;
}

.bar-btn {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-xs $spacing-sm;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--slate-50);
  font-size: var(--font-11);
  font-weight: $font-weight-semibold;
  cursor: pointer;
  white-space: nowrap;

  &:hover:not(:disabled) {
    background: var(--slate-700);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  &.compact {
    justify-content: center;
    min-width: 24px;
    min-height: 24px;
    padding: $spacing-2xs $spacing-xs;
    background: transparent;
    border-color: transparent;
  }

  &.zoom-readout {
    justify-content: center;
    min-width: 48px;
    padding: $spacing-2xs $spacing-xs;
    background: transparent;
    color: var(--slate-300);
    font-family: monospace;
    border-color: transparent;
  }

  &.active {
    color: var(--sky);
    border-color: var(--sky);
  }

  &.primary {
    background: color-mix(in oklch, var(--sky-dark) 78%, var(--dark));
    border-color: var(--sky);
  }

  &.success {
    background: var(--emerald-500);
    color: var(--dark);
    border-color: var(--emerald-400);
  }

  &.warn {
    background: Rgb(245 158 11 / 18%);
    color: var(--amber-300);
    border-color: var(--amber);
  }
}

.boxes-overlay-chk {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  color: var(--slate-300);
  font-size: var(--font-11);
  cursor: pointer;
  white-space: nowrap;
}

.hidden-file-input {
  display: none;
}

.sr-only-label {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip-path: Inset(50%);
  white-space: nowrap;
}

@media (width <= 768px) {
  .bar-btn,
  .seg-btn,
  .bar-select {
    min-height: 36px;
  }
}
</style>
