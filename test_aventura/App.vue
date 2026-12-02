<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue';

import {
  ADVENTURE_SUITE_TOOLS,
  type AdventureSuiteToolId
} from './types/map/studioNavigationTypes.ts';

const AssetAtlasInspectorView = defineAsyncComponent(
  () => import('./views/AssetAtlasInspectorView.vue')
);
const AutotileStudioView = defineAsyncComponent(() => import('./views/AutotileStudioView.vue'));
const KantoAdventureView = defineAsyncComponent(() => import('./views/KantoAdventureView.vue'));
const RegionalContinentStudioView = defineAsyncComponent(
  () => import('./views/RegionalContinentStudioView.vue')
);

const VALID_TOOLS = new Set<AdventureSuiteToolId>(ADVENTURE_SUITE_TOOLS);

function getInitialTool(): AdventureSuiteToolId {
  if (typeof globalThis.location === 'undefined') return 'kanto';
  const param =
    new URLSearchParams(globalThis.location.search).get('tool') ||
    globalThis.location.hash.replace('#', '');
  return VALID_TOOLS.has(param as AdventureSuiteToolId) ? (param as AdventureSuiteToolId) : 'kanto';
}

const currentTool = ref<AdventureSuiteToolId>(getInitialTool());

function navigateToTool(tool: AdventureSuiteToolId): void {
  currentTool.value = tool;
}

const tabs: readonly { readonly id: AdventureSuiteToolId; readonly label: string }[] = [
  { id: 'kanto', label: '🗺️ Croquis Kanto' },
  { id: 'continent', label: '🌍 Continent Studio' },
  { id: 'autotile', label: '🧩 Autotile Studio' },
  { id: 'atlas', label: '🖼️ Atlas Inspector' }
];
</script>

<template>
  <div
    class="adventure-suite-container font-sans text-white h-screen w-screen overflow-hidden flex flex-col bg-slate-950"
  >
    <!-- Barra Superior de Navegación del Sandbox -->
    <header class="suite-header">
      <div class="suite-title">
        <span class="icon">🎮</span>
        <span class="title-full">POKÉ VICIO: ADVENTURE &amp; STUDIO SUITE</span>
        <span class="title-mobile">POKÉ VICIO</span>
      </div>
      <nav class="suite-tabs">
        <button
          v-for="tab in tabs"
          :id="`tab-${tab.id}`"
          :key="tab.id"
          :class="[currentTool === tab.id ? 'is-active' : 'is-inactive']"
          class="tab-btn"
          @click="navigateToTool(tab.id)"
        >
          {{ tab.label }}
        </button>
      </nav>
    </header>

    <!-- Área de Visualización -->
    <main class="suite-main">
      <KeepAlive>
        <KantoAdventureView v-if="currentTool === 'kanto'" />
        <RegionalContinentStudioView
          v-else-if="currentTool === 'continent'"
          @navigate="navigateToTool"
        />
        <AutotileStudioView v-else-if="currentTool === 'autotile'" @navigate="navigateToTool" />
        <AssetAtlasInspectorView v-else-if="currentTool === 'atlas'" @navigate="navigateToTool" />
      </KeepAlive>
    </main>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.adventure-suite-container {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100dvh;
  overflow: hidden;
  user-select: none;
}

.suite-main {
  position: relative;
  min-height: 0;
  background: var(--slate-950);
  flex: 1;
  overflow: hidden;
}

.suite-header {
  z-index: calc(var(--z-modal) + 10);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  height: var(--header-height, 48px);
  padding: 0 12px;
  background: var(--slate-900);
  border-bottom: 1px solid var(--slate-800);
  flex-shrink: 0;
}

.suite-title {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  color: var(--yellow-400);
  font-size: var(--font-11);
  font-weight: $font-weight-black;
  letter-spacing: 0.05em;
  white-space: nowrap;
  flex-shrink: 0;

  .icon {
    font-size: var(--font-14);
  }

  .title-mobile {
    display: none;
  }

  @media (width <= 768px) {
    .title-full {
      display: none;
    }

    .title-mobile {
      display: inline;
    }
  }
}

.suite-tabs {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  max-width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  .tab-btn {
    padding: 6px 10px;
    border: 1px solid transparent;
    border-radius: $radius-md;
    font-size: var(--font-11);
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;

    &.is-active {
      background: var(--blue-600);
      color: var(--white);
      font-weight: $font-weight-bold;
      box-shadow: var(--shadow-sm);
    }

    &.is-inactive {
      background: Rgb(255 255 255 / 4%);
      color: var(--slate-400);

      &:hover {
        background: var(--slate-800);
        color: var(--white);
      }
    }
  }
}
</style>
