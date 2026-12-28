<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';
import type { MapRouteId } from '@/data/world/map-assets';
import {
  MAX_WEEKLY_DEFENSE_WAR_COINS,
  WAR_COINS_PER_DEFENSE_WIN
} from '@/logic/war/warDefendersLogic';
import { DAILY_MAP_CAP } from '@/logic/war/warEngine';

interface FreeSlotItem {
  mapId: MapRouteId;
  name: string;
  free: number;
}

interface Props {
  title: string;
  showDetails?: boolean;
  deployedCount: number;
  totalWins: number;
  defenseCoinsEarned: number;
  defenseCapPct: number;
  freeSlotsByRoute: FreeSlotItem[];
  showEmptyHint?: boolean;
}

withDefaults(defineProps<Props>(), {
  showDetails: false,
  showEmptyHint: false
});
</script>

<template>
  <div class="defenders-summary-card is-dominance">
    <div class="def-summary-top">
      <div>
        <div class="def-title">{{ title }}</div>
        <div class="def-sub">
          <template v-if="showDetails">
            Para colocar o retirar defensores, viajá a la <strong>bandera</strong> de cada ruta.
            Recompensa: +{{ WAR_COINS_PER_DEFENSE_WIN }} por defensa ganada (tope
            {{ MAX_WEEKLY_DEFENSE_WAR_COINS }}/sem). Tope de ruta: {{ DAILY_MAP_CAP }} PT/día.
          </template>
          <template v-else>
            {{ deployedCount }} desplegados · {{ totalWins }} combates ganados. Para colocar o
            retirar, andá a la <strong>bandera</strong> de cada ruta.
          </template>
        </div>
      </div>
      <div class="def-coins">
        <PVIcon name="bolt" :size="14" />{{ defenseCoinsEarned }}/{{ MAX_WEEKLY_DEFENSE_WAR_COINS }}
        sem
      </div>
    </div>

    <div class="mini-progress-bar">
      <div class="mini-fill" :style="{ width: defenseCapPct + '%' }" />
    </div>

    <div v-if="freeSlotsByRoute.length > 0" class="free-slots-row">
      <span class="free-slots-label">Slots libres (ir a bandera):</span>
      <span v-for="item in freeSlotsByRoute" :key="item.mapId" class="free-slot-chip">
        {{ item.name }} ({{ item.free }} {{ item.free === 1 ? 'libre' : 'libres' }})
      </span>
    </div>
    <div v-else-if="showEmptyHint" class="def-sub muted">
      No te quedan slots libres en tus rutas conquistadas.
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.defenders-summary-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: 12px 14px;
  border: 1px solid Rgb(74 222 128 / 35%);
  border-radius: $radius-xl;
  background: Rgb(255 255 255 / 4%);
}

.def-summary-top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: $spacing-sm;
}

.def-title {
  @include pixelated;

  color: var(--white);
  font-size: var(--font-9);
  margin-bottom: 4px;
}

.def-sub {
  color: var(--gray);
  font-size: var(--font-10);
  line-height: 1.4;

  strong {
    color: var(--white);
  }
}

.def-coins {
  @include pixelated;

  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  color: var(--yellow);
  font-size: var(--font-9);
  white-space: nowrap;
}

.mini-progress-bar {
  height: 6px;
  border-radius: $radius-full;
  background: Rgb(0 0 0 / 45%);
  overflow: hidden;

  .mini-fill {
    height: 100%;
    background: var(--yellow);
  }
}

.free-slots-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-xs;
  font-size: var(--font-9);
}

.free-slots-label {
  color: var(--gray);
}

.free-slot-chip {
  padding: 2px 8px;
  border: 1px dashed Rgb(250 204 21 / 60%);
  border-radius: $radius-md;
  background: Rgb(250 204 21 / 8%);
  color: var(--yellow);
  font-weight: $font-weight-semibold;
}
</style>
