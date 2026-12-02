<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioLayersTab.vue
 *
 * PHOTOSHOP-STYLE MAP LAYERS PANEL
 *
 * Allows toggling visibility (eye) and edit lock (padlock) for every semantic layer
 * with live entity counts and instant chunk cache refresh.
 */

import { computed } from 'vue';

import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { MapLayerId } from '../../types/map/studioEditorTypes.ts';

interface LayerRowMeta {
  readonly id: MapLayerId;
  readonly icon: string;
  readonly label: string;
  readonly description: string;
}

const LAYER_ROWS: readonly LayerRowMeta[] = [
  {
    id: 'network',
    icon: '🗺️',
    label: 'Red y Cajas',
    description: 'Cajas de rutas, pines y conexiones'
  },
  { id: 'npcs', icon: '🧑', label: 'NPCs y Pokémon', description: 'Entrenadores y compañeros' },
  {
    id: 'props',
    icon: '🪑',
    label: 'Props y Cercas',
    description: 'Bancos, carteles, vallas, rocas'
  },
  { id: 'trees', icon: '🌳', label: 'Árboles y Hierba', description: 'Bosques y hierba alta' },
  {
    id: 'buildings',
    icon: '🏠',
    label: 'Edificios',
    description: 'Casas, Gimnasios, Centros Pokémon'
  },
  {
    id: 'paths',
    icon: '🛤️',
    label: 'Caminos y Desniveles',
    description: 'Senderos, puentes y ledges'
  },
  { id: 'cliffs', icon: '⛰️', label: 'Montañas', description: 'Acantilados, mesetas y escaleras' },
  { id: 'terrain', icon: '🌊', label: 'Terreno Base', description: 'Pasto, agua, océano y playas' }
] as const;

const store = useRegionalContinentStudioStore();

const countsByLayer = computed<Readonly<Record<MapLayerId, number | null>>>(() => {
  let buildingsCount = 0;
  let urbanPropsCount = 0;
  for (const poi of store.pois) {
    if (poi.urbanLayout) {
      buildingsCount += poi.urbanLayout.buildings.length;
      urbanPropsCount += poi.urbanLayout.props.length;
    }
  }
  return {
    network: store.pois.length + store.routes.length,
    npcs: store.npcs.length,
    props:
      urbanPropsCount +
      (store.wilderness?.props.length ?? 0) +
      store.maritimeRockObstacles.length +
      store.microVignettes.length,
    trees: store.wilderness?.trees.length ?? 0,
    buildings: buildingsCount,
    paths: store.ledges.length,
    cliffs: store.continentMap?.placedStairs.length ?? 0,
    terrain: null
  };
});
</script>

<template>
  <section class="layers-tab" aria-label="Capas del mapa">
    <p class="tab-intro">
      Oculta capas con <span class="emoji">👁️</span> o bloquéalas con
      <span class="emoji">🔒</span> para editar con precisión sin mover otros elementos.
    </p>

    <ul class="layer-list">
      <li
        v-for="row in LAYER_ROWS"
        :key="row.id"
        class="layer-item"
        :class="{
          'is-hidden': !store.layerConfigs[row.id].visible,
          'is-locked': store.layerConfigs[row.id].locked
        }"
      >
        <button
          :id="`btn-layer-vis-${row.id}`"
          type="button"
          class="layer-icon-btn"
          :class="{ active: store.layerConfigs[row.id].visible }"
          :title="store.layerConfigs[row.id].visible ? 'Ocultar capa' : 'Mostrar capa'"
          @click="store.toggleLayerVisible(row.id)"
        >
          <span class="emoji">{{ store.layerConfigs[row.id].visible ? '👁️' : '🚫' }}</span>
        </button>

        <button
          :id="`btn-layer-lock-${row.id}`"
          type="button"
          class="layer-icon-btn"
          :class="{ locked: store.layerConfigs[row.id].locked }"
          :title="store.layerConfigs[row.id].locked ? 'Desbloquear capa' : 'Bloquear selección'"
          @click="store.toggleLayerLocked(row.id)"
        >
          <span class="emoji">{{ store.layerConfigs[row.id].locked ? '🔒' : '🔓' }}</span>
        </button>

        <div class="layer-meta">
          <span class="layer-name">
            <span class="emoji">{{ row.icon }}</span>
            <span>{{ row.label }}</span>
          </span>
          <span class="layer-desc">{{ row.description }}</span>
        </div>

        <span v-if="countsByLayer[row.id] !== null" class="layer-count">
          {{ countsByLayer[row.id] }}
        </span>
      </li>
    </ul>
  </section>
</template>

<style scoped lang="scss">
.layers-tab {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: $spacing-md;
}

.tab-intro {
  margin: 0;
  color: var(--slate-400);
  font-size: var(--font-11);
  line-height: 1.45;
}

.layer-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  margin: 0;
  padding: 0;
  list-style: none;
}

.layer-item {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  padding: $spacing-xs $spacing-sm;
  border: 1px solid var(--slate-800);
  border-radius: $radius-md;
  background: var(--slate-800);

  &.is-hidden {
    opacity: 0.55;
  }

  &.is-locked {
    border-color: Rgb(245 158 11 / 35%);
  }
}

.layer-icon-btn {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 26px;
  height: 26px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-sm;
  background: var(--slate-900);
  font-size: var(--font-12);
  cursor: pointer;
  flex-shrink: 0;

  &:hover {
    background: var(--slate-700);
  }

  &.locked {
    background: Rgb(245 158 11 / 18%);
    border-color: var(--amber);
  }

  @media (width <= 768px) {
    width: 36px;
    height: 36px;
  }
}

.layer-meta {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  min-width: 0;
  flex: 1;
}

.layer-name {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  color: var(--slate-50);
  font-size: var(--font-12);
  font-weight: $font-weight-semibold;
}

.layer-desc {
  color: var(--slate-400);
  font-size: var(--font-10);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.layer-count {
  padding: $spacing-2xs $spacing-xs;
  border-radius: $radius-sm;
  background: var(--slate-900);
  color: var(--slate-400);
  font-family: monospace;
  font-size: var(--font-10);
  flex-shrink: 0;
}
</style>
