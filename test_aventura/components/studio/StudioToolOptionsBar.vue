<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioToolOptionsBar.vue
 *
 * PHOTOSHOP-STYLE CONTEXTUAL OPTIONS BAR
 *
 * Dynamically adapts to the active tool (`select`, `hand`, `brush`, `line`, `fill`,
 * `stamp`, `eraser`, `eyedropper`, `heal`) so the user always sees ONLY the relevant
 * controls in one clean 38px horizontal ribbon.
 */

import { computed, ref, watch, type CSSProperties } from 'vue';

import {
  getCanonicalAssetFlip,
  resolveCanonicalAssetUrl
} from '../../logic/map/canonicalAssetsRegistry.ts';
import type { MountainPalette } from '../../logic/map/mountainAutotileEngine.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import {
  HEALING_DOMAINS as ALL_HEALING_DOMAINS,
  type HealingDomain
} from '../../types/map/autotileHealingTypes.ts';
import {
  BRUSH_SIZE_OPTIONS,
  MOUNTAIN_HEAL_POLICIES,
  type BrushTargetCategory,
  type MountainHealPolicy,
  type TerrainPaintTarget
} from '../../types/map/continentBrushTypes.ts';
import type { StudioToolId } from '../../types/map/studioEditorTypes.ts';

const MOUNTAIN_POLICY_SET: ReadonlySet<string> = new Set(MOUNTAIN_HEAL_POLICIES);
const HEALING_DOMAIN_SET: ReadonlySet<string> = new Set(ALL_HEALING_DOMAINS);

function isMountainHealPolicy(value: string): value is MountainHealPolicy {
  return MOUNTAIN_POLICY_SET.has(value);
}

function isHealingDomain(value: string): value is HealingDomain {
  return HEALING_DOMAIN_SET.has(value);
}

interface TargetOption {
  readonly id: TerrainPaintTarget;
  readonly category: BrushTargetCategory;
  readonly icon: string;
  readonly label: string;
}

const TOOL_TITLES: Readonly<
  Record<StudioToolId, { readonly icon: string; readonly label: string }>
> = {
  select: { icon: '🖱️', label: 'Seleccionar (V)' },
  hand: { icon: '✋', label: 'Mano (H)' },
  brush: { icon: '🖌️', label: 'Pincel (B)' },
  line: { icon: '📏', label: 'Línea (L)' },
  fill: { icon: '🪣', label: 'Balde (G)' },
  stamp: { icon: '📌', label: 'Estampar (S)' },
  eraser: { icon: '🧹', label: 'Borrador (E)' },
  eyedropper: { icon: '💉', label: 'Muestra (I)' },
  heal: { icon: '🩹', label: 'Sanador (J)' }
};

const CATEGORY_TABS: readonly { readonly id: BrushTargetCategory; readonly label: string }[] = [
  { id: 'terrain', label: 'Terreno' },
  { id: 'mountain', label: 'Montaña' },
  { id: 'route', label: 'Rutas' },
  { id: 'wilderness', label: 'Natura' }
] as const;

const PAINT_TARGETS: readonly TargetOption[] = [
  { id: 'terrain_water_deep', category: 'terrain', icon: '🌊', label: 'Océano' },
  { id: 'terrain_water', category: 'terrain', icon: '💧', label: 'Agua' },
  { id: 'terrain_sand', category: 'terrain', icon: '🏖️', label: 'Arena' },
  { id: 'terrain_grass', category: 'terrain', icon: '🟩', label: 'Pasto' },
  { id: 'biome_mint_highland', category: 'terrain', icon: '🌲', label: 'Sierra' },
  { id: 'biome_volcanic_plateau', category: 'terrain', icon: '🌋', label: 'Ceniza' },
  { id: 'elevation_raise', category: 'mountain', icon: '⬆️', label: 'Subir +1' },
  { id: 'elevation_lower', category: 'mountain', icon: '⬇️', label: 'Bajar -1' },
  { id: 'mountain_palette', category: 'mountain', icon: '🎨', label: 'Color Roca' },
  { id: 'mountain_stair', category: 'mountain', icon: '🪜', label: 'Escalera' },
  { id: 'path_dirt', category: 'route', icon: '🛤️', label: 'Camino' },
  { id: 'bridge_wood', category: 'route', icon: '🌉', label: 'Puente' },
  { id: 'wilderness_tall_grass', category: 'wilderness', icon: '🌾', label: 'Hierba' },
  { id: 'wilderness_tree', category: 'wilderness', icon: '🌳', label: 'Árbol' },
  { id: 'wilderness_prop', category: 'wilderness', icon: '🌸', label: 'Adorno' }
] as const;

const HEAL_DOMAINS: readonly { readonly id: HealingDomain; readonly label: string }[] = [
  { id: 'auto', label: 'Todo' },
  { id: 'mountain', label: 'Montaña' },
  { id: 'water', label: 'Agua' },
  { id: 'path', label: 'Camino' },
  { id: 'macro_biome', label: 'Suelo' }
] as const;

const ROCK_PALETTES: readonly {
  readonly id: MountainPalette;
  readonly icon: string;
  readonly label: string;
}[] = [
  { id: 'brown', icon: '🟤', label: 'Café' },
  { id: 'gray', icon: '⚪', label: 'Granito' }
] as const;

const store = useRegionalContinentStudioStore();
const activeCategory = ref<BrushTargetCategory>('terrain');

watch(
  () => store.paintTarget,
  (t) => {
    const found = PAINT_TARGETS.find((opt) => opt.id === t);
    if (found) {
      activeCategory.value = found.category;
    }
  },
  { immediate: true }
);

const isPaintLikeTool = computed<boolean>(
  () => store.activeTool === 'brush' || store.activeTool === 'line' || store.activeTool === 'fill'
);

const visibleTargets = computed<readonly TargetOption[]>(() =>
  PAINT_TARGETS.filter((opt) => opt.category === activeCategory.value)
);

const showRockPalette = computed<boolean>(
  () =>
    isPaintLikeTool.value &&
    (store.paintTarget === 'elevation_raise' || store.paintTarget === 'mountain_palette')
);

const stampThumbUrl = computed<string | null>(() => {
  const spec = store.activeStampAsset;
  return spec ? (resolveCanonicalAssetUrl(spec.filename) ?? null) : null;
});

const stampThumbStyle = computed<CSSProperties>(() => {
  const spec = store.activeStampAsset;
  if (!spec) return {};
  const manifestFlip = getCanonicalAssetFlip(spec.filename);
  const effX = manifestFlip.flipX !== Boolean(spec.flipX);
  const effY = manifestFlip.flipY !== Boolean(spec.flipY);
  const rot = store.stampRotationDeg;
  const parts: string[] = [];
  if (rot !== 0) parts.push(`rotate(${rot}deg)`);
  if (effX || effY) parts.push(`scale(${effX ? -1 : 1}, ${effY ? -1 : 1})`);
  if (parts.length === 0) return {};
  return { transform: parts.join(' ') };
});

function selectCategory(cat: BrushTargetCategory): void {
  activeCategory.value = cat;
  const first = PAINT_TARGETS.find((opt) => opt.category === cat);
  if (first && !visibleTargets.value.some((t) => t.id === store.paintTarget)) {
    store.setPaintTarget(first.id);
  }
}

function handleAutoHealToggle(e: Event): void {
  store.setAutoHealOnPaint((e.target as HTMLInputElement).checked);
}

function handleMountainPolicyChange(e: Event): void {
  const val = (e.target as HTMLSelectElement).value;
  if (!isMountainHealPolicy(val)) return;
  store.setMountainPolicy(val);
}

function handleDefectFilterDomainChange(e: Event): void {
  const val = (e.target as HTMLSelectElement).value;
  if (!isHealingDomain(val)) return;
  store.setDefectFilterDomain(val);
}
</script>

<template>
  <div class="studio-options-bar" role="region" aria-label="Opciones de herramienta activa">
    <div class="tool-badge">
      <span class="emoji">{{ TOOL_TITLES[store.activeTool].icon }}</span>
      <span>{{ TOOL_TITLES[store.activeTool].label }}</span>
    </div>

    <div class="opt-divider" aria-hidden="true" />

    <!-- SELECT TOOL OPTIONS -->
    <template v-if="store.activeTool === 'select'">
      <button
        id="btn-opt-add-poi"
        type="button"
        class="opt-btn"
        :class="{ active: store.isPlacingPoiMode }"
        title="Haz clic en el mapa para crear un nuevo POI / asentamiento"
        @click="store.setPlacingPoiMode(!store.isPlacingPoiMode)"
      >
        <span class="emoji" aria-hidden="true">📍</span> + POI
      </button>
      <template v-if="store.selectedEntity">
        <span class="selection-chip">
          <strong>{{ store.selectedEntity.label }}</strong>
          ({{ store.selectedEntity.x }}, {{ store.selectedEntity.y }})
        </span>
        <button
          id="btn-opt-rotate-entity"
          v-gsap-hover
          type="button"
          class="opt-btn"
          :class="{ active: Boolean(store.selectedEntity.rotationDeg) }"
          title="Rotar orientación (R)"
          @click="store.rotateSelectedEntity()"
        >
          <i class="fas fa-rotate-right" aria-hidden="true" />
          <span>Rotar (R)</span>
          <span v-if="store.selectedEntity.rotationDeg" class="rot-badge"
            >{{ store.selectedEntity.rotationDeg }}°</span
          >
        </button>
        <button
          id="btn-opt-flip-x-entity"
          type="button"
          class="opt-btn"
          :class="{ active: Boolean(store.selectedEntity.flipX) }"
          title="Voltear horizontalmente (X)"
          @click="store.flipSelectedEntity('x')"
        >
          ⇄ Voltear H (X)
        </button>
        <button
          id="btn-opt-flip-y-entity"
          type="button"
          class="opt-btn"
          :class="{ active: Boolean(store.selectedEntity.flipY) }"
          title="Voltear verticalmente (Y)"
          @click="store.flipSelectedEntity('y')"
        >
          ⇅ Voltear V (Y)
        </button>
        <button
          id="btn-opt-duplicate-entity"
          type="button"
          class="opt-btn"
          title="Duplicar objeto seleccionado (Ctrl+D)"
          @click="store.duplicateSelectedEntity()"
        >
          ⧉ Duplicar
        </button>
        <button
          id="btn-opt-delete-entity"
          type="button"
          class="opt-btn danger"
          title="Eliminar objeto seleccionado (Supr)"
          @click="store.deleteSelectedEntity()"
        >
          <span class="emoji">🗑️</span> Eliminar
        </button>
        <button
          id="btn-opt-clear-selection"
          type="button"
          class="opt-btn"
          @click="store.clearEntitySelection()"
        >
          ✕
        </button>
      </template>
      <span v-else-if="store.isPlacingPoiMode" class="opt-hint">
        Haz clic en cualquier punto del mapa para colocar el nuevo POI.
      </span>
      <span v-else class="opt-hint">
        Haz clic en cualquier árbol, edificio, NPC, prop, cerca o desnivel para seleccionarlo y
        arrastrarlo instantáneamente.
      </span>
    </template>

    <!-- HAND TOOL OPTIONS -->
    <template v-else-if="store.activeTool === 'hand'">
      <span class="opt-hint">
        Arrastra para desplazarte · Rueda para zoom · Consejo: mantén <strong>Espacio</strong> con
        cualquier herramienta para mover la cámara temporalmente.
      </span>
    </template>

    <!-- BRUSH / LINE / FILL TOOL OPTIONS -->
    <template v-else-if="isPaintLikeTool">
      <div class="pill-group">
        <button
          v-for="cat in CATEGORY_TABS"
          :id="`btn-opt-cat-${cat.id}`"
          :key="cat.id"
          type="button"
          class="opt-tab"
          :class="{ active: activeCategory === cat.id }"
          @click="selectCategory(cat.id)"
        >
          {{ cat.label }}
        </button>
      </div>

      <div class="opt-divider" aria-hidden="true" />

      <div class="pill-group">
        <button
          v-for="opt in visibleTargets"
          :id="`btn-paint-target-${opt.id}`"
          :key="opt.id"
          type="button"
          class="opt-btn"
          :class="{ active: store.paintTarget === opt.id }"
          @click="store.setPaintTarget(opt.id)"
        >
          <span class="emoji">{{ opt.icon }}</span>
          <span>{{ opt.label }}</span>
        </button>
      </div>

      <template v-if="showRockPalette">
        <div class="opt-divider" aria-hidden="true" />
        <div class="pill-group">
          <button
            v-for="pal in ROCK_PALETTES"
            :id="`btn-opt-rock-palette-${pal.id}`"
            :key="pal.id"
            type="button"
            class="opt-btn"
            :class="{ active: store.mountainPalette === pal.id }"
            @click="store.setMountainPalette(pal.id)"
          >
            <span class="emoji">{{ pal.icon }}</span>
            <span>{{ pal.label }}</span>
          </button>
        </div>
      </template>

      <div class="opt-divider" aria-hidden="true" />

      <div class="pill-group">
        <span class="opt-label">Tam:</span>
        <button
          v-for="sz in BRUSH_SIZE_OPTIONS"
          :id="`btn-opt-brush-size-${sz}`"
          :key="sz"
          type="button"
          class="opt-btn size-btn"
          :class="{ active: store.brushSize === sz }"
          @click="store.setBrushSize(sz)"
        >
          {{ sz }}
        </button>
      </div>

      <div class="pill-group">
        <button
          id="btn-opt-shape-square"
          type="button"
          class="opt-btn"
          :class="{ active: store.brushShape === 'square' }"
          title="Pincel cuadrado"
          @click="store.setBrushShape('square')"
        >
          <span class="emoji">⬜</span>
        </button>
        <button
          id="btn-opt-shape-circle"
          type="button"
          class="opt-btn"
          :class="{ active: store.brushShape === 'circle' }"
          title="Pincel circular"
          @click="store.setBrushShape('circle')"
        >
          <span class="emoji">⚪</span>
        </button>
      </div>

      <label class="opt-checkbox" title="Repara automáticamente bordes y costuras al pintar">
        <input
          id="chk-opt-auto-heal"
          type="checkbox"
          :checked="store.autoHealOnPaint"
          @change="handleAutoHealToggle"
        />
        <span>Auto-sanar</span>
      </label>
    </template>

    <!-- STAMP ASSET TOOL OPTIONS -->
    <template v-else-if="store.activeTool === 'stamp'">
      <template v-if="store.activeStampAsset">
        <div class="stamp-active-pill">
          <img
            v-if="stampThumbUrl"
            :src="stampThumbUrl"
            :alt="store.activeStampAsset.label"
            :style="stampThumbStyle"
            width="20"
            height="20"
            draggable="false"
            class="stamp-thumb"
          />
          <span>
            <strong>{{ store.activeStampAsset.label }}</strong>
            ({{ store.activeStampAsset.widthTiles }}×{{ store.activeStampAsset.heightTiles }})
          </span>
        </div>
        <button
          id="btn-stamp-rotate"
          v-gsap-hover
          type="button"
          class="opt-btn"
          :class="{ active: store.stampRotationDeg !== 0 }"
          title="Rotar 90° antes de estampar (R)"
          @click="store.rotateStampAsset()"
        >
          <i class="fas fa-rotate-right" aria-hidden="true" />
          <span>Rotar (R)</span>
          <span v-if="store.stampRotationDeg !== 0" class="rot-badge"
            >{{ store.stampRotationDeg }}°</span
          >
        </button>
        <button
          id="btn-opt-stamp-flip-x"
          type="button"
          class="opt-btn"
          :class="{ active: Boolean(store.activeStampAsset.flipX) }"
          title="Voltear horizontalmente (X)"
          @click="store.toggleStampFlipX()"
        >
          ⇄ Voltear H (X)
        </button>
        <button
          id="btn-opt-stamp-flip-y"
          type="button"
          class="opt-btn"
          :class="{ active: Boolean(store.activeStampAsset.flipY) }"
          title="Voltear verticalmente (Y)"
          @click="store.toggleStampFlipY()"
        >
          ⇅ Voltear V (Y)
        </button>
        <span class="opt-hint">Haz clic en el mapa para estampar este sprite donde quieras.</span>
      </template>
      <template v-else>
        <span class="opt-hint">
          Elige un edificio, árbol, NPC, Pokémon o prop en la pestaña <strong>Assets</strong> del
          panel derecho.
        </span>
      </template>
      <button
        id="btn-opt-open-assets"
        type="button"
        class="opt-btn primary"
        @click="
          store.activeRightTab = 'assets';
          store.isRightPanelCollapsed = false;
        "
      >
        <span class="emoji">📦</span> Catálogo de Assets
      </button>
    </template>

    <!-- ERASER TOOL OPTIONS -->
    <template v-else-if="store.activeTool === 'eraser'">
      <div class="pill-group">
        <span class="opt-label">Tamaño:</span>
        <button
          v-for="sz in BRUSH_SIZE_OPTIONS"
          :id="`btn-opt-eraser-size-${sz}`"
          :key="sz"
          type="button"
          class="opt-btn size-btn"
          :class="{ active: store.brushSize === sz }"
          @click="store.setBrushSize(sz)"
        >
          {{ sz }}
        </button>
      </div>
      <span class="opt-hint">
        Haz clic sobre un árbol, edificio, NPC o prop para eliminarlo, o arrastra para limpiar
        hierba/caminos.
      </span>
    </template>

    <!-- EYEDROPPER TOOL OPTIONS -->
    <template v-else-if="store.activeTool === 'eyedropper'">
      <span v-if="store.lastBrushSample" class="selection-chip">
        Muestra: <strong>{{ store.lastBrushSample.description }}</strong>
      </span>
      <span class="opt-hint">
        Haz clic sobre cualquier casilla para copiar su terreno o bioma y pasar al Pincel.
      </span>
    </template>

    <!-- HEAL TOOL OPTIONS -->
    <template v-else-if="store.activeTool === 'heal'">
      <div class="pill-group">
        <button
          v-for="dom in HEAL_DOMAINS"
          :id="`btn-opt-heal-domain-${dom.id}`"
          :key="dom.id"
          type="button"
          class="opt-btn"
          :class="{ active: store.healingBrushDomain === dom.id }"
          @click="store.setHealingBrushDomain(dom.id)"
        >
          {{ dom.label }}
        </button>
      </div>
      <div class="opt-divider" aria-hidden="true" />
      <div class="pill-group">
        <span class="opt-label">Tam:</span>
        <button
          v-for="sz in BRUSH_SIZE_OPTIONS"
          :id="`btn-opt-heal-size-${sz}`"
          :key="sz"
          type="button"
          class="opt-btn size-btn"
          :class="{ active: store.brushSize === sz }"
          @click="store.setBrushSize(sz)"
        >
          {{ sz }}
        </button>
      </div>
      <div class="opt-divider" aria-hidden="true" />
      <label class="opt-select-wrap" title="Política de sanación para montañas">
        <span>Montaña:</span>
        <select
          id="select-studio-mountain-policy"
          class="opt-select"
          aria-label="Política de sanación para montañas"
          :value="store.mountainPolicy"
          @change="handleMountainPolicyChange"
        >
          <option value="erode">Erodir</option>
          <option value="fill">Rellenar</option>
        </select>
      </label>
      <label class="opt-select-wrap" title="Filtrar inspección de defectos por dominio">
        <span>Filtro:</span>
        <select
          id="select-defect-filter-domain"
          class="opt-select"
          aria-label="Filtro de defectos por dominio"
          :value="store.defectFilterDomain"
          @change="handleDefectFilterDomainChange"
        >
          <option v-for="dom in HEAL_DOMAINS" :key="dom.id" :value="dom.id">
            {{ dom.label }}
          </option>
        </select>
      </label>
      <button
        v-if="store.detectedDefectCount > 0"
        id="btn-studio-defect-prev"
        type="button"
        class="opt-btn"
        title="Defecto anterior"
        @click="store.stepToDefect(-1)"
      >
        ◀ Ant.
      </button>
      <button
        v-if="store.detectedDefectCount > 0"
        id="btn-opt-next-defect"
        type="button"
        class="opt-btn warn"
        @click="store.stepToDefect(1)"
      >
        <span class="emoji">🔍</span> Sig. ({{ store.detectedDefectCount }})
      </button>
    </template>
  </div>
</template>

<style scoped lang="scss">
.studio-options-bar {
  z-index: calc(var(--z-map-floor) + 13);
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  min-height: 36px;
  padding: $spacing-xs $spacing-md;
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

.tool-badge {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-2xs $spacing-sm;
  border-radius: $radius-sm;
  background: Rgb(56 189 248 / 14%);
  color: var(--sky);
  font-size: var(--font-11);
  font-weight: $font-weight-bold;
  white-space: nowrap;
  flex-shrink: 0;
}

.opt-divider {
  width: 1px;
  height: 18px;
  background: var(--slate-700);
  flex-shrink: 0;
}

.pill-group {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  flex-shrink: 0;
}

.opt-label {
  color: var(--slate-400);
  font-size: var(--font-11);
  font-weight: $font-weight-semibold;
}

.opt-select-wrap {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  color: var(--slate-300);
  font-size: var(--font-11);
  white-space: nowrap;
  flex-shrink: 0;
}

.opt-select {
  padding: $spacing-2xs $spacing-xs;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--slate-50);
  font-size: var(--font-11);
  cursor: pointer;

  &:focus-visible {
    border-color: var(--sky);
    outline: 2px solid var(--sky);
    outline-offset: 1px;
  }
}

.opt-tab {
  padding: $spacing-2xs $spacing-sm;
  border: 1px solid transparent;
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
    border-color: var(--slate-700);
  }
}

.opt-btn {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-2xs $spacing-sm;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--slate-50);
  font-size: var(--font-11);
  font-weight: $font-weight-semibold;
  cursor: pointer;
  white-space: nowrap;

  &:hover {
    background: var(--slate-700);
  }

  &.active {
    background: Rgb(56 189 248 / 20%);
    color: var(--sky);
    border-color: var(--sky);
  }

  &.size-btn {
    justify-content: center;
    min-width: 24px;
    padding: $spacing-2xs $spacing-xs;
    font-family: monospace;
  }

  &.primary {
    background: var(--sky-dark);
    border-color: var(--sky);
  }

  &.danger {
    background: Rgb(239 68 68 / 18%);
    color: var(--red-300);
    border-color: var(--red-light);
  }

  &.warn {
    background: Rgb(245 158 11 / 18%);
    color: var(--amber-300);
    border-color: var(--amber);
  }
}

.opt-checkbox {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  color: var(--slate-300);
  font-size: var(--font-11);
  font-weight: $font-weight-semibold;
  cursor: pointer;
  white-space: nowrap;
}

.selection-chip {
  padding: $spacing-2xs $spacing-sm;
  border: 1px solid Rgb(245 158 11 / 45%);
  border-radius: $radius-sm;
  background: Rgb(245 158 11 / 14%);
  color: var(--amber-300);
  font-size: var(--font-11);
  white-space: nowrap;
}

.stamp-active-pill {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-2xs $spacing-sm;
  border: 1px solid Rgb(16 185 129 / 45%);
  border-radius: $radius-sm;
  background: Rgb(16 185 129 / 14%);
  color: var(--emerald-400);
  font-size: var(--font-11);
  white-space: nowrap;
}

.stamp-thumb {
  width: auto;
  height: 20px;
  aspect-ratio: 1 / 1;
  object-fit: contain;
  image-rendering: pixelated;
}

.opt-hint {
  color: var(--slate-400);
  font-size: var(--font-11);
  white-space: nowrap;
}

.rot-badge {
  padding: 1px 4px;
  border-radius: $radius-xs-alt;
  background: Rgb(56 189 248 / 22%);
  color: var(--sky);
  font-family: monospace;
  font-size: var(--font-10);
  line-height: 1.1;
}

@media (width <= 768px) {
  .opt-btn,
  .opt-tab {
    min-height: 36px;
  }

  .opt-btn.size-btn {
    min-width: 36px;
  }
}
</style>
