<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioRightPanel.vue
 *
 * COLLAPSIBLE PHOTOSHOP-STYLE RIGHT WORKSPACE DOCK
 *
 * Consolidates 5 focused tabs (`Capas`, `Assets`, `Propiedades`, `Región`, `Generador`) into a
 * single 296px right column that collapses to a slim 36px tab rail to maximize canvas space.
 */

import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { RightPanelTabId } from '../../types/map/studioEditorTypes.ts';
import ContinentStudioControls from './ContinentStudioControls.vue';
import StudioAssetCatalogTab from './StudioAssetCatalogTab.vue';
import StudioInspectorTab from './StudioInspectorTab.vue';
import StudioLayersTab from './StudioLayersTab.vue';
import StudioRegionTab from './StudioRegionTab.vue';

const PANEL_TABS: readonly {
  readonly id: RightPanelTabId;
  readonly icon: string;
  readonly label: string;
}[] = [
  { id: 'layers', icon: '📚', label: 'Capas' },
  { id: 'assets', icon: '📦', label: 'Assets' },
  { id: 'inspector', icon: '🔎', label: 'Propiedades' },
  { id: 'region', icon: '🌐', label: 'Región' },
  { id: 'generator', icon: '⚙️', label: 'Generador' }
] as const;

const store = useRegionalContinentStudioStore();
</script>

<template>
  <div
    v-if="!store.isRightPanelCollapsed"
    id="studio-right-panel-mobile-backdrop"
    class="mobile-drawer-backdrop"
    role="button"
    tabindex="-1"
    aria-label="Cerrar panel lateral"
    @click="store.isRightPanelCollapsed = true"
  />
  <aside
    class="studio-right-panel"
    :class="{ 'is-collapsed': store.isRightPanelCollapsed }"
    aria-label="Panel lateral de propiedades, capas y generador"
  >
    <!-- Compact Vertical Tab Strip when collapsed -->
    <div v-if="store.isRightPanelCollapsed" class="collapsed-rail">
      <button
        v-for="tab in PANEL_TABS"
        :id="`btn-right-tab-${tab.id}`"
        :key="tab.id"
        type="button"
        class="rail-tab-btn"
        :title="`Abrir ${tab.label}`"
        @click="store.setActiveRightTab(tab.id)"
      >
        <span class="emoji">{{ tab.icon }}</span>
      </button>
    </div>

    <!-- Expanded Tabbed Panel -->
    <template v-else>
      <header class="panel-tab-bar">
        <button
          v-for="tab in PANEL_TABS"
          :id="`btn-right-tab-${tab.id}`"
          :key="tab.id"
          type="button"
          class="panel-tab-btn"
          :class="{ active: store.activeRightTab === tab.id }"
          :title="tab.label"
          @click="store.activeRightTab = tab.id"
        >
          <span class="emoji tab-icon">{{ tab.icon }}</span>
          <span class="tab-lbl">{{ tab.label }}</span>
        </button>
        <button
          id="btn-collapse-right-panel"
          type="button"
          class="collapse-btn"
          aria-label="Ocultar panel derecho"
          title="Ocultar panel derecho"
          @click="store.isRightPanelCollapsed = true"
        >
          <i class="fas fa-chevron-right" aria-hidden="true" />
        </button>
      </header>

      <div class="panel-body">
        <StudioLayersTab v-if="store.activeRightTab === 'layers'" />
        <StudioAssetCatalogTab v-else-if="store.activeRightTab === 'assets'" />
        <StudioInspectorTab v-else-if="store.activeRightTab === 'inspector'" />
        <StudioRegionTab v-else-if="store.activeRightTab === 'region'" />
        <div v-else class="generator-tab-wrap">
          <ContinentStudioControls />
        </div>
      </div>
    </template>
  </aside>
</template>

<style scoped lang="scss">
.mobile-drawer-backdrop {
  display: none;

  @media (width <= 768px) {
    position: fixed;
    z-index: calc(var(--z-map-floor) + 29);
    display: block;
    background: Rgb(0 0 0 / 50%);
    inset-block: var(--header-height, 48px) 0;
    inset-inline: 0;
  }
}

.studio-right-panel {
  z-index: calc(var(--z-map-floor) + 12);
  display: flex;
  flex-direction: column;
  width: 296px;
  height: 100%;
  background: var(--slate-900);
  border-inline-start: 1px solid var(--slate-800);
  flex-shrink: 0;
  overflow: hidden;

  &.is-collapsed {
    width: 42px;
  }

  @media (width <= 768px) {
    &:not(.is-collapsed) {
      position: fixed;
      z-index: calc(var(--z-map-floor) + 30);
      width: min(320px, calc(100dvw - 50px));
      height: auto;
      inset-block: var(--header-height, 48px) 0;
      inset-inline-end: 0;
      box-shadow: var(--shadow-2xl);
    }

    &.is-collapsed {
      width: 46px;
    }
  }
}

.collapsed-rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-sm $spacing-xs;
}

.rail-tab-btn {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--slate-800);
  border-radius: $radius-sm;
  background: var(--slate-800);
  font-size: var(--font-14);
  cursor: pointer;

  &:hover {
    background: var(--slate-700);
    border-color: var(--sky);
  }
}

.panel-tab-bar {
  display: flex;
  align-items: stretch;
  background: var(--dark);
  border-block-end: 1px solid var(--slate-800);
  flex-shrink: 0;
}

.panel-tab-btn {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: $spacing-2xs;
  padding: $spacing-xs $spacing-2xs;
  border: none;
  background: transparent;
  color: var(--slate-400);
  font-size: var(--font-10);
  font-weight: $font-weight-semibold;
  border-block-end: 2px solid transparent;
  cursor: pointer;
  flex: 1;

  &:hover {
    color: var(--slate-50);
  }

  &.active {
    background: var(--slate-900);
    color: var(--sky);
    border-block-end-color: var(--sky);
  }

  .tab-icon {
    font-size: var(--font-13);
    line-height: 1;
  }
}

.collapse-btn {
  width: 28px;
  border: none;
  background: transparent;
  color: var(--slate-400);
  font-size: var(--font-14);
  border-inline-start: 1px solid var(--slate-800);
  cursor: pointer;

  &:hover {
    background: var(--slate-800);
    color: var(--white);
  }
}

.panel-body {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  overflow-y: auto;
}

.generator-tab-wrap {
  display: flex;
  flex-direction: column;
  width: 100%;

  :deep(.continent-studio-controls) {
    width: 100%;
    padding: $spacing-md;
    background: transparent;
    border-right: none;
    backdrop-filter: none;
  }
}

@media (width <= 768px) {
  .rail-tab-btn {
    width: 38px;
    height: 38px;
  }

  .panel-tab-btn {
    min-height: 44px;
  }

  .collapse-btn {
    width: 38px;
    min-height: 44px;
  }
}
</style>
