<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioAssetCatalogTab.vue
 *
 * VISUAL CANONICAL ASSET STAMPER CATALOG
 *
 * Reads directly from `CANONICAL_ASSETS_MANIFEST` (SSoT) and lets the user search,
 * filter by category, and click any building, tree, prop, NPC, or Pokémon sprite
 * to activate the Stamp (`S`) tool with live grid preview.
 */

import { computed, ref } from 'vue';

import { CANONICAL_ASSETS_MANIFEST } from '../../data/map/canonicalAssetsManifest.ts';
import { resolveCanonicalAssetUrl } from '../../logic/map/canonicalAssetsRegistry.ts';
import { resolveStampSpecFromManifestEntry } from '../../logic/map/continentEntityEditorEngine.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { CanonicalAssetCategory } from '../../types/map/canonicalAssetTypes.ts';
import type { StampAssetSpec } from '../../types/map/studioEditorTypes.ts';

type StampFilterCategory = 'all' | 'buildings' | 'vegetation' | 'props' | 'npcs' | 'pokemon';

interface StampCatalogItem {
  readonly spec: StampAssetSpec;
  readonly url: string;
}

const FILTER_TABS: readonly {
  readonly id: StampFilterCategory;
  readonly icon?: string;
  readonly label: string;
}[] = [
  { id: 'buildings', icon: '🏠', label: 'Edificios' },
  { id: 'vegetation', icon: '🌳', label: 'Árboles' },
  { id: 'props', icon: '🪑', label: 'Props' },
  { id: 'npcs', icon: '🧑', label: 'NPCs' },
  { id: 'pokemon', icon: '⚡', label: 'Pokémon' },
  { id: 'all', label: 'Todos' }
] as const;

const STAMPABLE_CATEGORY_LIST: readonly CanonicalAssetCategory[] = [
  'buildings',
  'vegetation',
  'props',
  'npcs',
  'pokemon',
  'infrastructure'
] as const;

const STAMPABLE_CATEGORIES: ReadonlySet<CanonicalAssetCategory> = new Set<CanonicalAssetCategory>(
  STAMPABLE_CATEGORY_LIST
);

const store = useRegionalContinentStudioStore();
const searchQuery = ref<string>('');
const activeFilter = ref<StampFilterCategory>('buildings');

const allStampItems: readonly StampCatalogItem[] = (() => {
  const items: StampCatalogItem[] = [];
  for (const entry of CANONICAL_ASSETS_MANIFEST) {
    if (
      entry.usageStatus === 'blacklisted' ||
      Boolean(entry.sourceAssetId) ||
      !STAMPABLE_CATEGORIES.has(entry.category)
    ) {
      continue;
    }
    const spec = resolveStampSpecFromManifestEntry(entry);
    if (!spec) continue;
    const url = resolveCanonicalAssetUrl(spec.filename);
    if (!url) continue;
    items.push({ spec, url });
  }
  return items;
})();

const filteredItems = computed<readonly StampCatalogItem[]>(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return allStampItems.filter((item) => {
    if (activeFilter.value !== 'all') {
      if (activeFilter.value === 'props') {
        if (item.spec.category !== 'props' && item.spec.category !== 'infrastructure') return false;
      } else if (item.spec.category !== activeFilter.value) {
        return false;
      }
    }
    if (!q) return true;
    return (
      item.spec.label.toLowerCase().includes(q) ||
      item.spec.assetId.toLowerCase().includes(q) ||
      item.spec.filename.toLowerCase().includes(q)
    );
  });
});

function pickAsset(item: StampCatalogItem): void {
  store.selectStampAsset(item.spec);
}
</script>

<template>
  <section class="assets-tab" aria-label="Catálogo visual de assets para estampar">
    <input
      id="input-studio-asset-search"
      v-model="searchQuery"
      type="search"
      class="asset-search-input"
      placeholder="Buscar edificio, árbol, NPC, cartel..."
      aria-label="Buscar assets por nombre"
    />

    <div class="filter-pills">
      <button
        v-for="tab in FILTER_TABS"
        :id="`btn-asset-filter-${tab.id}`"
        :key="tab.id"
        type="button"
        class="filter-btn"
        :class="{ active: activeFilter === tab.id }"
        @click="activeFilter = tab.id"
      >
        <span v-if="tab.icon" class="emoji">{{ tab.icon }}</span>
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <div class="catalog-meta">
      <span>{{ filteredItems.length }} sprites disponibles</span>
      <span v-if="store.activeStampAsset" class="active-hint">Clic en mapa para estampar</span>
    </div>

    <div class="asset-grid">
      <button
        v-for="item in filteredItems"
        :id="`btn-stamp-asset-${item.spec.assetId}`"
        :key="item.spec.assetId"
        type="button"
        class="asset-card"
        :class="{ active: store.activeStampAsset?.assetId === item.spec.assetId }"
        :title="`${item.spec.label} (${item.spec.widthTiles}×${item.spec.heightTiles} tiles)`"
        @click="pickAsset(item)"
      >
        <span class="thumb-box">
          <img
            :src="item.url"
            :alt="item.spec.label"
            width="40"
            height="40"
            loading="lazy"
            draggable="false"
            class="asset-img"
          />
        </span>
        <span class="asset-name">{{ item.spec.label }}</span>
        <span class="asset-size">{{ item.spec.widthTiles }}×{{ item.spec.heightTiles }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped lang="scss">
.assets-tab {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  height: 100%;
  min-height: 0;
  padding: $spacing-sm $spacing-md;
}

.asset-search-input {
  width: 100%;
  padding: $spacing-xs $spacing-sm;
  border: 1px solid var(--slate-700);
  border-radius: $radius-md;
  background: var(--dark);
  color: var(--slate-50);
  font-size: var(--font-12);
  outline: none;

  &:focus {
    border-color: var(--sky);
  }
}

.filter-pills {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.filter-btn {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  padding: $spacing-2xs $spacing-xs;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--slate-400);
  font-size: var(--font-10);
  font-weight: $font-weight-semibold;
  cursor: pointer;

  @media (width <= 768px) {
    min-height: 36px;
    padding: $spacing-xs $spacing-sm;
  }

  &:hover {
    color: var(--slate-50);
  }

  &.active {
    background: Rgb(56 189 248 / 18%);
    color: var(--sky);
    border-color: var(--sky);
  }
}

.catalog-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: var(--slate-400);
  font-size: var(--font-10);

  .active-hint {
    color: var(--emerald-400);
    font-weight: $font-weight-semibold;
  }
}

.asset-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  overflow-y: auto;
  padding-block-end: $spacing-sm;
}

.asset-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-xs $spacing-2xs;
  border: 1px solid var(--slate-800);
  border-radius: $radius-md;
  background: var(--slate-800);
  color: var(--slate-50);
  cursor: pointer;

  &:hover {
    background: var(--slate-700);
    border-color: var(--slate-600);
  }

  &.active {
    background: Rgb(16 185 129 / 16%);
    border-color: var(--emerald-400);
  }
}

.thumb-box {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 48px;
  height: 48px;
  border-radius: $radius-sm;
  background: var(--dark);
  overflow: hidden;
}

.asset-img {
  width: auto;
  max-width: 44px;
  height: 40px;
  aspect-ratio: 1 / 1;
  object-fit: contain;
  image-rendering: pixelated;
  pointer-events: none;
  user-select: none;
  -webkit-user-drag: none;
}

.asset-name {
  width: 100%;
  color: var(--slate-300);
  font-size: var(--font-10);
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.asset-size {
  position: absolute;
  top: 4px;
  right: 4px;
  padding: $spacing-2xs $spacing-2xs;
  border-radius: $radius-sm;
  background: Rgb(15 23 42 / 90%);
  color: var(--slate-400);
  font-family: monospace;
  font-size: var(--font-9);
}
</style>
