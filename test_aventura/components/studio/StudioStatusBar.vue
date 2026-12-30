<script setup lang="ts">
/**
 * test_aventura/components/studio/StudioStatusBar.vue
 *
 * THIN PHOTOSHOP-STYLE BOTTOM STATUS BAR
 *
 * Displays live grid coordinates, terrain/biome readout under cursor, last action feedback,
 * worker progress pill, and zoom readout.
 */

import { computed } from 'vue';

import {
  getZoneCodeAtTile,
  ZONE_CODE_SAFE,
  ZONE_CODE_UNASSIGNED
} from '@/logic/adventure/zoneGrid';
import { PERCENT_BASE_MULTIPLIER } from '@/logic/constants/gameplay';

import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import type { GridPoint2D } from '../../types/map/continentBrushTypes.ts';

const props = defineProps<{
  hoverTile: GridPoint2D | null;
  zoom: number;
}>();

const store = useRegionalContinentStudioStore();

const cursorTerrainLabel = computed<string>(() => {
  const tile = props.hoverTile;
  const cont = store.continentMap;
  if (!tile || !cont) return '—';
  const elev = cont.heightmap[tile.y]?.[tile.x] ?? 0;
  if (elev > 0) return `Montaña Z${elev}`;
  const t = cont.terrainMatrix[tile.y]?.[tile.x] ?? 'grass';
  if (store.bridgeGrid[tile.y]?.[tile.x]) return 'Puente';
  if (store.pathGrid[tile.y]?.[tile.x]) return 'Camino';
  if (t === 'water_deep') return 'Océano';
  if (t === 'water') return 'Agua';
  if (t === 'sand') return 'Arena';
  return 'Pasto';
});

const cursorZoneLabel = computed<string | null>(() => {
  const tile = props.hoverTile;
  const zg = store.activeZoneGrid;
  if (!tile || !zg) return null;
  const code = getZoneCodeAtTile(zg, tile.x, tile.y);
  if (code === ZONE_CODE_SAFE) return 'Segura';
  if (code === ZONE_CODE_UNASSIGNED) return 'Sin zona';
  return `Zona #${code}`;
});

const zoomPercent = computed<number>(() => Math.round(props.zoom * PERCENT_BASE_MULTIPLIER));
</script>

<template>
  <footer class="studio-status-bar">
    <div class="status-left">
      <span class="coord-chip">
        XY:
        <strong>{{ hoverTile ? `${hoverTile.x}, ${hoverTile.y}` : '—, —' }}</strong>
      </span>
      <span class="terrain-chip">{{ cursorTerrainLabel }}</span>
      <span v-if="cursorZoneLabel" id="status-bar-zone-chip" class="zone-chip">
        {{ cursorZoneLabel }}
      </span>
      <span v-if="store.lastHealedReport" class="action-chip" :title="store.lastHealedReport">
        {{ store.lastHealedReport }}
      </span>
    </div>

    <div class="status-right">
      <div
        id="status-bar-continent-generator"
        class="worker-status"
        :class="{ 'is-busy': store.isBusy }"
      >
        <span v-gsap-loop="{ effect: 'pulse', active: store.isBusy }" class="dot" />
        <span class="text">{{ store.statusLabel }}</span>
      </div>
      <span class="meta-chip">{{ store.pois.length }} POIs</span>
      <span class="meta-chip">{{ store.wilderness?.trees.length ?? 0 }} árboles</span>
      <span class="meta-chip">{{ store.npcs.length }} NPCs</span>
      <span class="meta-chip">{{ zoomPercent }}%</span>
    </div>
  </footer>
</template>

<style scoped lang="scss">
.studio-status-bar {
  z-index: calc(var(--z-map-floor) + 12);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-md;
  height: 26px;
  padding: 0 $spacing-md;
  background: var(--dark);
  color: var(--slate-400);
  font-size: var(--font-11);
  border-block-start: 1px solid var(--slate-800);
  flex-shrink: 0;
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  @media (width <= 768px) {
    gap: $spacing-sm;
    height: auto;
    min-height: 28px;
    padding: 2px $spacing-sm;
  }
}

.status-left,
.status-right {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  min-width: 0;
  flex-shrink: 0;
}

.coord-chip {
  color: var(--slate-300);
  font-family: monospace;
  white-space: nowrap;
}

.terrain-chip {
  padding: $spacing-2xs $spacing-xs;
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--sky);
  font-weight: $font-weight-semibold;
  white-space: nowrap;
}

.zone-chip {
  padding: $spacing-2xs $spacing-xs;
  border-radius: $radius-sm;
  background: var(--slate-800);
  color: var(--amber);
  font-weight: $font-weight-semibold;
  white-space: nowrap;
}

.action-chip {
  max-width: 340px;
  color: var(--emerald-400);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  @media (width <= 768px) {
    max-width: 180px;
  }
}

.worker-status {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  color: var(--emerald-400);
  font-weight: $font-weight-semibold;

  .dot {
    width: 7px;
    height: 7px;
    border-radius: $radius-full;
    background: var(--emerald-400);
  }

  &.is-busy {
    color: var(--sky);

    .dot {
      background: var(--sky);
    }
  }
}

.meta-chip {
  color: var(--slate-400);
  font-family: monospace;
  white-space: nowrap;
}
</style>
