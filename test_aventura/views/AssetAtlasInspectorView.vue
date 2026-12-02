<script setup lang="ts">
/**
 * src/views/studio/AssetAtlasInspectorView.vue
 *
 * GBA ASSET ATLAS INSPECTOR VIEW (/studio/assets)
 *
 * Side-by-side interactive inspector for Kanto GBA spritesheets:
 *   - Panel A: MasterSheetCanvas (Pan/Zoom, 16px Grid snapping, Green overlay, JSON generator).
 *   - Panel B: AssetGalleryPanel (Registered assets gallery, filters, bidirectional focus).
 */

import { ref, nextTick } from 'vue';

import AssetGalleryPanel from '../components/studio/AssetGalleryPanel.vue';
import MasterSheetCanvas from '../components/studio/MasterSheetCanvas.vue';
import { useAssetAtlas } from '../composables/studio/useAssetAtlas.ts';
import type { CanonicalAssetEntry } from '../logic/map/canonicalAssetsRegistry.ts';
import type { AdventureSuiteToolId } from '../types/map/studioNavigationTypes.ts';

const emit = defineEmits<{
  (e: 'navigate', tool: AdventureSuiteToolId): void;
}>();

const atlas = useAssetAtlas();

const masterCanvasRef = ref<InstanceType<typeof MasterSheetCanvas> | null>(null);

async function handleSelectRegisteredAsset(asset: CanonicalAssetEntry): Promise<void> {
  atlas.selectRegisteredAsset(asset);
  await nextTick();
  const rectToCenter = atlas.selectedRect.value ?? asset.sourceRect;
  if (rectToCenter) {
    masterCanvasRef.value?.centerOnRect(rectToCenter);
  }
}

function handleSheetChange(event: Event): void {
  const target = event.target as HTMLSelectElement;
  atlas.selectSheet(target.value);
  atlas.setSelection(null);
  masterCanvasRef.value?.resetZoom();
}
</script>

<template>
  <div class="asset-inspector-view">
    <!-- Top Global Studio Navigation Bar -->
    <header class="inspector-navbar">
      <div class="nav-brand-group">
        <h1 class="brand-title"><span class="emoji">🎨</span> GBA Asset Atlas Inspector</h1>
        <span class="version-tag">
          {{ atlas.catalogStats.value.used }} en uso / {{ atlas.catalogStats.value.total }} canon
        </span>
      </div>

      <!-- Sheet Selector & Grid Controls -->
      <div class="nav-controls-group">
        <div class="control-item control-sheet">
          <label for="sheet-select" class="control-label">Hoja Maestra:</label>
          <select
            id="sheet-select"
            :value="atlas.activeSheetId.value"
            class="sheet-dropdown"
            @change="handleSheetChange"
          >
            <optgroup
              v-for="bucket in atlas.groupedSheets"
              :key="bucket.group"
              :label="`${bucket.label} (${bucket.sheets.length})`"
            >
              <option v-for="sheet in bucket.sheets" :key="sheet.id" :value="sheet.id">
                {{ sheet.label }} ({{ sheet.filename }})
              </option>
            </optgroup>
          </select>
        </div>

        <div class="control-item">
          <label for="grid-select" class="control-label">Baldosa:</label>
          <select
            id="grid-select"
            v-model.number="atlas.currentGrid.value.tileSize"
            class="grid-dropdown"
          >
            <option :value="16">16px (Nativo)</option>
            <option :value="32">32px (2x)</option>
            <option :value="8">8px (Sub-tile)</option>
          </select>
        </div>

        <div class="control-item">
          <span class="control-label">Margen:</span>
          <span class="grid-badge"
            >X:{{ atlas.currentGrid.value.marginX }}, Y:{{ atlas.currentGrid.value.marginY }}</span
          >
        </div>

        <div class="control-item">
          <span class="control-label">Espaciado:</span>
          <span class="grid-badge"
            >X:{{ atlas.currentGrid.value.spacingX }}, Y:{{
              atlas.currentGrid.value.spacingY
            }}</span
          >
        </div>

        <div class="control-item">
          <button
            id="btn-atlas-toggle-grid"
            type="button"
            class="grid-toggle-btn"
            :class="{ active: atlas.showGrid.value }"
            @click="atlas.showGrid.value = !atlas.showGrid.value"
          >
            <i
              :class="atlas.showGrid.value ? 'fas fa-border-all' : 'fas fa-border-none'"
              aria-hidden="true"
            />
            <span>{{ atlas.showGrid.value ? 'Visible' : 'Oculta' }}</span>
          </button>
        </div>
      </div>

      <!-- Navigation Links to other Studio tools -->
      <nav class="studio-links">
        <button
          id="btn-atlas-link-continent"
          type="button"
          class="nav-link-btn"
          @click="emit('navigate', 'continent')"
        >
          <span class="emoji">🌍</span>
          <span>Continent Studio</span>
        </button>
        <button
          id="btn-atlas-link-autotile"
          type="button"
          class="nav-link-btn"
          @click="emit('navigate', 'autotile')"
        >
          <span class="emoji">🧩</span>
          <span>Autotile Studio</span>
        </button>
      </nav>
    </header>

    <!-- Side-by-Side Main Workspace Layout -->
    <main class="inspector-workspace">
      <!-- Left Panel A: Master Spritesheet Interactive Canvas -->
      <section class="panel-master-canvas">
        <MasterSheetCanvas
          ref="masterCanvasRef"
          :sheet-url="atlas.activeSheetUrl.value"
          :sheet-filename="atlas.activeSheet.value.filename"
          :registered-entries="atlas.currentSheetEntries.value"
          :selected-rect="atlas.selectedRect.value"
          :selected-asset-id="atlas.selectedAssetId.value"
          :sheet-grid="atlas.currentGrid.value"
          :show-grid="atlas.showGrid.value"
          @select-rect="atlas.setSelection"
          @select-registered-entry="handleSelectRegisteredAsset"
        />
      </section>

      <!-- Right Panel B: Registered Assets Gallery & Inspector -->
      <section class="panel-asset-gallery">
        <AssetGalleryPanel
          :entries="atlas.allManifestEntries.value"
          :selected-asset-id="atlas.selectedAssetId.value"
          @select-asset="handleSelectRegisteredAsset"
        />
      </section>
    </main>
  </div>
</template>

<style scoped lang="scss">
.asset-inspector-view {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background: var(--slate-900);
  color: var(--slate-50);
  overflow: hidden;
}

.inspector-navbar {
  z-index: var(--z-navigation);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm $spacing-lg;
  min-height: 52px;
  padding: 8px 16px;
  background: var(--slate-900);
  border-bottom: 1px solid Rgb(255 255 255 / 12%);
  flex-shrink: 0;

  @media (width <= 768px) {
    gap: $spacing-xs $spacing-sm;
    padding: 8px 10px;
  }
}

.nav-brand-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-sm;
  min-width: 0;
}

.brand-title {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  margin: 0;
  color: var(--slate-50);
  font-size: var(--font-15);
  font-weight: $font-weight-extrabold;
  letter-spacing: 0.5px;
  white-space: nowrap;

  @media (width <= 768px) {
    font-size: var(--font-13);
  }
}

.version-tag {
  padding: 2px 6px;
  border-radius: $radius-sm;
  background: var(--sky-dark);
  color: var(--white);
  font-family: monospace;
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  white-space: nowrap;
  flex-shrink: 0;
}

.nav-controls-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-sm $spacing-md;
  min-width: 0;
  max-width: 100%;

  @media (width <= 768px) {
    flex-wrap: nowrap;
    width: 100%;
    padding-block: 2px;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }
}

.control-item {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  flex-shrink: 0;
}

.control-label {
  color: var(--slate-400);
  font-size: var(--font-11);
  font-weight: $font-weight-semibold;
  white-space: nowrap;
}

.sheet-dropdown {
  max-width: 320px;
  padding: 5px 10px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-md;
  background: var(--slate-800);
  color: var(--slate-50);
  font-size: var(--font-12);
  font-weight: $font-weight-semibold;

  @media (width <= 768px) {
    max-width: 190px;
    min-height: 36px;
  }

  &:focus {
    outline: none;
    border-color: var(--sky);
  }
}

.grid-dropdown {
  padding: 5px 8px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-md;
  background: var(--slate-800);
  color: var(--slate-50);
  font-size: var(--font-12);

  @media (width <= 768px) {
    min-height: 36px;
  }

  &:focus {
    outline: none;
    border-color: var(--sky);
  }
}

.grid-badge {
  padding: 3px 6px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--sky);
  font-family: monospace;
  font-size: var(--font-11);
  white-space: nowrap;
}

.grid-toggle-btn {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  padding: 4px 10px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-md;
  background: var(--slate-800);
  color: var(--slate-400);
  font-size: var(--font-11);
  font-weight: $font-weight-semibold;
  cursor: pointer;
  white-space: nowrap;

  @media (width <= 768px) {
    min-height: 36px;
    padding: 6px 12px;
  }

  &:hover {
    background: var(--slate-700);
  }

  &.active {
    background: var(--sky-dark);
    color: var(--white);
    border-color: var(--sky);
  }
}

.studio-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-sm;
}

.nav-link-btn {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  padding: 5px 12px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-md;
  background: var(--slate-800);
  color: var(--slate-200);
  font-size: var(--font-11);
  font-weight: $font-weight-semibold;
  cursor: pointer;
  white-space: nowrap;

  @media (width <= 768px) {
    min-height: 36px;
    padding: 6px 12px;
  }

  &:hover {
    background: var(--slate-700);
    color: var(--white);
    border-color: var(--slate-600);
  }
}

.inspector-workspace {
  display: flex;
  width: 100%;
  min-height: 0;
  flex: 1;

  @media (width <= 900px) {
    flex-direction: column;
  }
}

.panel-master-canvas {
  position: relative;
  min-width: 0;
  height: 100%;
  min-height: 0;
  flex: 1;
  overflow: hidden;

  @media (width <= 900px) {
    width: 100%;
    height: auto;
    min-height: 220px;
    flex: 1 1 55%;
  }
}

.panel-asset-gallery {
  position: relative;
  width: 380px;
  height: 100%;
  min-height: 0;
  flex-shrink: 0;
  overflow: hidden;

  @media (width <= 900px) {
    width: 100%;
    height: auto;
    min-height: 200px;
    border-top: 1px solid var(--slate-800);
    flex: 1 1 45%;
  }
}
</style>
