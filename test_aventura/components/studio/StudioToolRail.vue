<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioToolRail.vue
 *
 * PHOTOSHOP-STYLE VERTICAL LEFT TOOL RAIL
 *
 * Provides one-click access to all 9 map editing tools with keyboard shortcut badges
 * and clear Spanish usage tooltips.
 */

import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { StudioToolId } from '../../types/map/studioEditorTypes.ts';

interface ToolRailItem {
  readonly id: StudioToolId;
  readonly icon: string;
  readonly label: string;
  readonly shortcut: string;
  readonly tooltip: string;
  readonly dividerAfter?: boolean;
}

const TOOL_RAIL_ITEMS: readonly ToolRailItem[] = [
  {
    id: 'select',
    icon: '🖱️',
    label: 'Seleccionar y Mover',
    shortcut: 'V',
    tooltip:
      'Seleccionar / Mover (V): Haz clic y arrastra cualquier árbol, edificio, NPC, prop, cerca o desnivel'
  },
  {
    id: 'hand',
    icon: '✋',
    label: 'Mano (Cámara)',
    shortcut: 'H',
    tooltip: 'Mano (H o mantener Espacio): Arrastra para moverte por el mapa sin editar nada',
    dividerAfter: true
  },
  {
    id: 'brush',
    icon: '🖌️',
    label: 'Pincel',
    shortcut: 'B',
    tooltip: 'Pincel (B): Pinta terreno, agua, playas, montañas, caminos, puentes y naturaleza'
  },
  {
    id: 'line',
    icon: '📏',
    label: 'Línea Recta',
    shortcut: 'L',
    tooltip: 'Línea Recta (L): Une dos puntos con un trazo recto de camino, puente, río o montaña'
  },
  {
    id: 'fill',
    icon: '🪣',
    label: 'Balde de Relleno',
    shortcut: 'G',
    tooltip: 'Balde (G): Rellena de golpe toda un área conectada del mismo suelo'
  },
  {
    id: 'eyedropper',
    icon: '💉',
    label: 'Cuentagotas',
    shortcut: 'I',
    tooltip: 'Cuentagotas (I o Alt+clic): Copia el terreno o bioma debajo del cursor',
    dividerAfter: true
  },
  {
    id: 'stamp',
    icon: '📌',
    label: 'Estampar Asset',
    shortcut: 'S',
    tooltip:
      'Estampar Asset (S): Coloca libremente cualquier edificio, árbol, NPC, Pokémon o prop del catálogo'
  },
  {
    id: 'eraser',
    icon: '🧹',
    label: 'Borrador',
    shortcut: 'E',
    tooltip:
      'Borrador (E): Elimina objetos, árboles, NPCs, props, caminos o hierba sin romper el suelo'
  },
  {
    id: 'heal',
    icon: '🩹',
    label: 'Sanador de Bordes',
    shortcut: 'J',
    tooltip: 'Sanador (J): Repara automáticamente bordes rotos de acantilados, costas o caminos'
  }
] as const;

const store = useRegionalContinentStudioStore();
</script>

<template>
  <nav class="studio-tool-rail" aria-label="Herramientas de edición de mapa">
    <template v-for="item in TOOL_RAIL_ITEMS" :key="item.id">
      <button
        :id="`btn-studio-tool-${item.id}`"
        type="button"
        class="rail-tool-btn"
        :class="{ active: store.activeTool === item.id }"
        :aria-label="`${item.label} (${item.shortcut})`"
        :title="item.tooltip"
        @click="store.setActiveTool(item.id)"
      >
        <span class="emoji tool-icon">{{ item.icon }}</span>
        <span class="tool-key">{{ item.shortcut }}</span>
      </button>
      <div v-if="item.dividerAfter" class="rail-divider" aria-hidden="true" />
    </template>
  </nav>
</template>

<style scoped lang="scss">
.studio-tool-rail {
  z-index: calc(var(--z-map-floor) + 12);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  width: 50px;
  padding: $spacing-sm $spacing-xs;
  background: var(--slate-900);
  border-inline-end: 1px solid var(--slate-800);
  flex-shrink: 0;
  overflow-y: auto;
}

.rail-tool-btn {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid transparent;
  border-radius: $radius-md;
  background: transparent;
  color: var(--slate-300);
  cursor: pointer;

  &:hover {
    background: var(--slate-800);
    color: var(--white);
    border-color: var(--slate-700);
  }

  &.active {
    background: Rgb(56 189 248 / 18%);
    color: var(--white);
    border-color: var(--sky);
  }

  .tool-icon {
    font-size: var(--font-16);
    line-height: 1;
  }

  .tool-key {
    position: absolute;
    right: 3px;
    bottom: 2px;
    color: var(--slate-400);
    font-family: monospace;
    font-size: var(--font-9);
    font-weight: $font-weight-bold;
    line-height: 1;
  }

  &.active .tool-key {
    color: var(--sky);
  }
}

.rail-divider {
  width: 26px;
  height: 1px;
  background: var(--slate-800);
  margin-block: $spacing-2xs;
}

@media (width <= 768px) {
  .rail-tool-btn {
    width: 42px;
    height: 42px;
  }
}
</style>
