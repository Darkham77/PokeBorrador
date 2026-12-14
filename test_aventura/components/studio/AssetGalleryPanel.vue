<script setup lang="ts">
/**
 * test_aventura/components/studio/AssetGalleryPanel.vue
 *
 * PANEL B: REGISTERED CANONICAL ASSETS GALLERY (SSoT)
 * Displays 100% of compiled canonical assets across all 11 categories,
 * with live generator usage status filters, search, and bidirectional focus.
 */

import { ref, computed, type CSSProperties } from 'vue';

import { getCanonicalAssetFlip } from '../../logic/map/canonicalAssetsRegistry.ts';
import type { AssetUsageStatus, CanonicalAssetEntry } from '../../types/map/canonicalAssetTypes.ts';

type UsageFilter = 'all' | AssetUsageStatus;

const props = defineProps<{
  entries: readonly CanonicalAssetEntry[];
  selectedAssetId: string | null;
}>();

const emit = defineEmits<{
  (e: 'select-asset', entry: CanonicalAssetEntry): void;
}>();

const searchQuery = ref<string>('');
const selectedCategory = ref<string>('all');
const selectedUsage = ref<UsageFilter>('all');

const categoryPills = [
  { id: 'all', label: 'Todos' },
  { id: 'buildings', label: 'Edificios' },
  { id: 'elevation', label: 'Riscos & Montañas' },
  { id: 'water', label: 'Aguas & Costas' },
  { id: 'terrain', label: 'Terreno & Suelo' },
  { id: 'roads_curbs', label: 'Calzadas & Cordones' },
  { id: 'infrastructure', label: 'Infraestructura' },
  { id: 'nature', label: 'Naturaleza (Flora)' },
  { id: 'props', label: 'Mobiliario (Props)' },
  { id: 'npcs', label: 'NPCs' },
  { id: 'pokemon', label: 'Pokémon' }
] as const;

const usagePills: readonly { readonly id: UsageFilter; readonly label: string }[] = [
  { id: 'all', label: 'Todos los estados' },
  { id: 'used', label: 'En uso' },
  { id: 'unused', label: 'Sin usar' },
  { id: 'blacklisted', label: 'Blacklist' }
];

function matchesCategory(entry: CanonicalAssetEntry, cat: string): boolean {
  if (cat === 'all') return true;
  if (cat === 'roads_curbs') return entry.category === 'roads' || entry.category === 'curbs';
  if (cat === 'nature') {
    return (
      entry.category === 'vegetation' ||
      entry.id.includes('tree') ||
      entry.id.includes('flower') ||
      entry.id.includes('bush')
    );
  }
  return entry.category === cat;
}

interface RenderedAssetGalleryItem {
  readonly entry: CanonicalAssetEntry;
  readonly assetUrl: string;
  readonly previewStyle: CSSProperties;
  readonly usageLabel: string;
  readonly usageTooltip: string;
  readonly searchIdLower: string;
  readonly searchNameLower: string;
  readonly searchSrcLower: string;
}

const indexedEntries = computed<readonly RenderedAssetGalleryItem[]>(() =>
  props.entries.map((entry) => ({
    entry,
    assetUrl: `/test_aventura/assets/${entry.runtimePath}`,
    previewStyle: getPreviewTransformStyle(entry),
    usageLabel: getUsageLabel(entry),
    usageTooltip: getUsageTooltip(entry),
    searchIdLower: entry.id.toLowerCase(),
    searchNameLower: entry.name.toLowerCase(),
    searchSrcLower: (entry.sourceImage ?? entry.runtimePath).toLowerCase()
  }))
);

const filteredEntries = computed<readonly RenderedAssetGalleryItem[]>(() => {
  const q = searchQuery.value.trim().toLowerCase();
  const cat = selectedCategory.value;
  const usage = selectedUsage.value;

  return indexedEntries.value.filter((item) => {
    if (!matchesCategory(item.entry, cat)) return false;
    if (usage !== 'all' && item.entry.usageStatus !== usage) return false;
    if (q) {
      if (
        !item.searchIdLower.includes(q) &&
        !item.searchNameLower.includes(q) &&
        !item.searchSrcLower.includes(q)
      ) {
        return false;
      }
    }
    return true;
  });
});

function getPreviewTransformStyle(entry: CanonicalAssetEntry): CSSProperties {
  const flip = getCanonicalAssetFlip(entry.id);
  if (!flip.flipX && !flip.flipY) return {};
  return { transform: `scale(${flip.flipX ? -1 : 1}, ${flip.flipY ? -1 : 1})` };
}

function getUsageLabel(entry: CanonicalAssetEntry): string {
  if (entry.usageStatus === 'used') return `En uso (${entry.referencedIn.length})`;
  if (entry.usageStatus === 'blacklisted') return 'Blacklist';
  return 'Disponible';
}

function getUsageTooltip(entry: CanonicalAssetEntry): string {
  if (entry.usageStatus === 'blacklisted') {
    return entry.blacklistedReason ?? 'Sprite excluido por QA visual';
  }
  if (entry.referencedIn.length > 0) {
    return `Usado en:\n${entry.referencedIn.join('\n')}`;
  }
  return 'Registrado en canon/ sin referencia directa detectada';
}
</script>

<template>
  <aside class="asset-gallery-panel">
    <!-- Header & Search -->
    <header class="gallery-header">
      <div class="header-top">
        <h2 class="gallery-title">Assets Canónicos (SSoT)</h2>
        <span class="gallery-count-badge">{{ filteredEntries.length }} / {{ entries.length }}</span>
      </div>

      <div class="search-box">
        <input
          id="input-gallery-search"
          v-model="searchQuery"
          type="search"
          aria-label="Buscar assets por ID, nombre o fuente"
          placeholder="Buscar por ID, nombre o fuente..."
          class="gallery-search-input"
        />
      </div>

      <!-- Usage Status Filter Pills -->
      <nav class="usage-pills" aria-label="Filtrar por estado de uso en generador">
        <button
          v-for="pill in usagePills"
          :id="'btn-gallery-usage-' + pill.id"
          :key="pill.id"
          type="button"
          class="usage-pill-btn"
          :class="[pill.id, { active: selectedUsage === pill.id }]"
          @click="selectedUsage = pill.id"
        >
          {{ pill.label }}
        </button>
      </nav>

      <!-- Category Filter Pills -->
      <nav class="category-pills" aria-label="Filtrar por categoría canónica">
        <button
          v-for="pill in categoryPills"
          :id="'btn-gallery-cat-' + pill.id"
          :key="pill.id"
          type="button"
          class="category-pill-btn"
          :class="{ active: selectedCategory === pill.id }"
          @click="selectedCategory = pill.id"
        >
          {{ pill.label }}
        </button>
      </nav>
    </header>

    <!-- Cards Scrollable Grid -->
    <div class="cards-container">
      <div v-if="filteredEntries.length === 0" class="empty-state">
        <span class="emoji empty-icon">🔍</span>
        <p>No se encontraron assets con este filtro.</p>
      </div>

      <div v-else class="cards-grid">
        <article
          v-for="item in filteredEntries"
          :id="'card-asset-' + item.entry.id"
          :key="item.entry.id"
          role="button"
          tabindex="0"
          class="asset-card"
          :class="{ selected: selectedAssetId === item.entry.id }"
          @click="emit('select-asset', item.entry)"
          @keydown.enter.prevent="emit('select-asset', item.entry)"
          @keydown.space.prevent="emit('select-asset', item.entry)"
        >
          <!-- Checkered Sprite Preview Frame -->
          <div class="preview-frame">
            <img
              :src="item.assetUrl"
              :alt="item.entry.name"
              :style="item.previewStyle"
              class="preview-img"
              loading="lazy"
              decoding="async"
              draggable="false"
              width="32"
              height="32"
            />
          </div>

          <!-- Meta Info -->
          <div class="card-info">
            <div class="card-header-row">
              <div class="tag-group">
                <span class="category-tag" :class="item.entry.category">{{
                  item.entry.category
                }}</span>
                <span
                  class="usage-badge"
                  :class="item.entry.usageStatus"
                  :title="item.usageTooltip"
                >
                  {{ item.usageLabel }}
                </span>
              </div>
              <span class="dimensions-tag"
                >{{ item.entry.tileDimensions.w }}×{{ item.entry.tileDimensions.h }}t</span
              >
            </div>

            <h3 class="asset-id" :title="item.entry.id">
              {{ item.entry.id }}
            </h3>
            <p class="asset-name" :title="item.entry.name">
              {{ item.entry.name }}
            </p>

            <div class="card-footer-row">
              <span
                class="sheet-source-tag"
                :title="item.entry.sourceImage ?? item.entry.runtimePath"
              >
                <span class="emoji icon">📄</span>
                {{ item.entry.sourceImage ?? item.entry.runtimePath }}
              </span>
              <span class="pixel-dims-tag">
                {{ item.entry.pixelDimensions.w }}×{{ item.entry.pixelDimensions.h }}px
              </span>
            </div>
          </div>
        </article>
      </div>
    </div>
  </aside>
</template>

<style scoped lang="scss">
.asset-gallery-panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background: var(--slate-900);
  border-left: 1px solid Rgb(255 255 255 / 12%);
  overflow: hidden;
}

.gallery-header {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: 12px 14px;
  background: var(--slate-900);
  border-bottom: 1px solid Rgb(255 255 255 / 8%);
}

.header-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.gallery-title {
  margin: 0;
  color: var(--slate-50);
  font-size: var(--font-13);
  font-weight: $font-weight-extrabold;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.gallery-count-badge {
  padding: 2px 8px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-xl;
  background: var(--slate-800);
  color: var(--sky);
  font-family: monospace;
  font-size: var(--font-11);
  font-weight: $font-weight-bold;
}

.gallery-search-input {
  width: 100%;
  padding: 7px 11px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-md;
  background: var(--slate-800);
  color: var(--slate-50);
  font-size: var(--font-12);

  &:focus {
    outline: none;
    border-color: var(--sky);
  }

  &::placeholder {
    color: var(--slate-400);
  }
}

.usage-pills,
.category-pills {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.usage-pill-btn,
.category-pill-btn {
  padding: 3px 8px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-xl;
  background: var(--slate-800);
  color: var(--slate-400);
  font-size: var(--font-10);
  font-weight: $font-weight-semibold;
  cursor: pointer;

  &:hover {
    background: var(--slate-700);
    color: var(--slate-50);
  }

  &.active {
    background: var(--sky-dark);
    color: var(--white);
    font-weight: $font-weight-bold;
    border-color: var(--sky);
  }
}

.usage-pill-btn.used.active {
  background: var(--emerald-700, var(--emerald-600));
  border-color: var(--emerald-400);
}

.usage-pill-btn.blacklisted.active {
  background: var(--red-700, var(--red-600));
  border-color: var(--red-400);
}

.cards-container {
  padding: 14px 12px;
  flex: 1;
  overflow-y: auto;
}

.cards-grid {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.asset-card {
  display: flex;
  gap: $spacing-md;
  padding: 8px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-lg;
  background: var(--slate-800);
  cursor: pointer;

  &:hover {
    background: var(--slate-700);
    border-color: var(--slate-600);
  }

  &:nth-child(n + 13) {
    content-visibility: auto;
    contain-intrinsic-size: auto 86px;
  }

  &.selected {
    background: var(--slate-800);
    border-color: var(--sky);
    box-shadow: var(--shadow-card);
  }
}

.preview-frame {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 68px;
  min-width: 68px;
  height: 68px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-md;
  background-color: var(--slate-900);
  overflow: hidden;
  background-image:
    linear-gradient(45deg, #1e293b 25%, transparent 25%),
    linear-gradient(-45deg, #1e293b 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #1e293b 75%),
    linear-gradient(-45deg, transparent 75%, #1e293b 75%);
  background-size: 16px 16px;
  background-position:
    0 0,
    0 8px,
    8px -8px,
    -8px 0;
}

.preview-img {
  max-width: 90%;
  max-height: 90%;
  object-fit: contain;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  pointer-events: none;
  user-select: none;
  -webkit-user-drag: none;
}

.card-info {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  flex: 1;
}

.card-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
}

.tag-group {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  min-width: 0;
}

.category-tag {
  padding: 1px 6px;
  border-radius: $radius-sm;
  background: var(--slate-700);
  color: var(--slate-200);
  font-size: var(--font-9);
  font-weight: $font-weight-bold;
  text-transform: uppercase;

  &.buildings {
    background: var(--slate-900);
    color: var(--blue-300);
  }

  &.npcs,
  &.pokemon {
    background: var(--slate-900);
    color: var(--yellow-400);
  }

  &.infrastructure {
    background: var(--slate-900);
    color: var(--sky);
  }
}

.usage-badge {
  padding: 1px 5px;
  border-radius: $radius-sm;
  font-size: var(--font-9);
  font-weight: $font-weight-bold;
  white-space: nowrap;

  &.used {
    background: Rgb(16 185 129 / 18%);
    color: var(--emerald-400);
  }

  &.unused {
    background: Rgb(148 163 184 / 16%);
    color: var(--slate-400);
  }

  &.blacklisted {
    background: Rgb(239 68 68 / 20%);
    color: var(--red-400);
  }
}

.dimensions-tag {
  color: var(--slate-400);
  font-family: monospace;
  font-size: var(--font-10);
}

.asset-id {
  margin: 2px 0 0;
  color: var(--sky);
  font-family: monospace;
  font-size: var(--font-12);
  font-weight: $font-weight-bold;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.asset-name {
  margin: 0;
  color: var(--slate-300);
  font-size: var(--font-11);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-footer-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: var(--slate-400);
  font-family: monospace;
  font-size: var(--font-9);
  margin-top: 4px;
}

.sheet-source-tag {
  max-width: 155px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.empty-state {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: $spacing-sm;
  padding: 40px 16px;
  color: var(--slate-400);
  text-align: center;

  .empty-icon {
    font-size: var(--font-28);
  }
}
</style>
