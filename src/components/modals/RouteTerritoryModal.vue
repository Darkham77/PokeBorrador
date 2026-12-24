<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { computed, onMounted, watch } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import type { MapRouteId } from '@/data/world/map-assets';
import { MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import { calculateMapBonuses } from '@/logic/war/warEngine';
import { useGameStore } from '@/stores/game';
import { useWarStore } from '@/stores/war';

const props = withDefaults(
  defineProps<{
    id?: string;
    show?: boolean;
    routeId: MapRouteId;
  }>(),
  {
    id: undefined,
    show: true
  }
);

const emit = defineEmits<(e: 'close') => void>();

const warStore = useWarStore();
const { isDisputeActive: isDispute, mapDominance } = storeToRefs(warStore);
const gameStore = useGameStore();

const routeName = computed(() => MAPS_BY_ROUTE_ID[props.routeId]?.name ?? props.routeId);
const domInfo = computed(
  () => mapDominance.value[props.routeId] ?? { union: 0, poder: 0, winner: null }
);
const totalPoints = computed(() => domInfo.value.union + domInfo.value.poder);
const unionPct = computed(() =>
  totalPoints.value > 0 ? Math.round((domInfo.value.union / totalPoints.value) * 100) : 50
);
const poderPct = computed(() => (totalPoints.value > 0 ? 100 - unionPct.value : 50));

const controllingFaction = computed(() => {
  if (!isDispute.value) return domInfo.value.winner;
  if (domInfo.value.union > domInfo.value.poder) return 'union';
  if (domInfo.value.poder > domInfo.value.union) return 'poder';
  return null;
});

const controllingLabel = computed(() => {
  if (controllingFaction.value === 'union') return 'Team Unión';
  if (controllingFaction.value === 'poder') return 'Team Poder';
  return 'Territorio Neutral';
});

const isPlayerBonusActive = computed(
  () =>
    !isDispute.value &&
    Boolean(domInfo.value.winner) &&
    domInfo.value.winner === gameStore.state.faction
);

const bonuses = computed(() => calculateMapBonuses(true));
const bonusShinyPct = computed(() => Math.round((bonuses.value.shinyMult - 1) * 100));
const bonusExpPct = computed(() => Math.round((bonuses.value.expMult - 1) * 100));

onMounted(() => {
  void warStore.fetchMapDominance(false);
});

watch(
  () => props.show,
  (isOpen) => {
    if (isOpen) {
      void warStore.fetchMapDominance(false);
    }
  }
);
</script>

<template>
  <BaseModal
    :id="props.id"
    :show="props.show"
    :title="routeName"
    max-width="440px"
    @close="emit('close')"
  >
    <div class="territory-modal-body">
      <div class="territory-status-row">
        <span class="territory-phase-pill" :class="isDispute ? 'is-dispute' : 'is-dominance'">
          {{ isDispute ? 'Disputa (Lun–Vie)' : 'Dominio (Sáb–Dom)' }}
        </span>
        <span class="territory-leader" :class="`is-${controllingFaction ?? 'neutral'}`">
          {{ controllingLabel }}
        </span>
      </div>

      <div class="territory-scores">
        <div class="score-box is-union">
          <span class="score-name">Unión</span>
          <span class="score-val">{{ domInfo.union }} PT</span>
        </div>
        <div class="score-box is-poder">
          <span class="score-name">Poder</span>
          <span class="score-val">{{ domInfo.poder }} PT</span>
        </div>
      </div>

      <div class="territory-bar" role="img" aria-label="Balance territorial">
        <div class="bar-union" :style="{ width: `${unionPct}%` }" />
        <div class="bar-poder" :style="{ width: `${poderPct}%` }" />
      </div>

      <div class="territory-bonus-box" :class="{ 'is-active': isPlayerBonusActive }">
        <div class="bonus-title">
          {{
            isDispute
              ? 'Bonus de fin de semana (si domina tu facción)'
              : isPlayerBonusActive
                ? 'Bonus de dominio ACTIVO en esta ruta'
                : 'Bonus de dominio (solo para la facción ganadora)'
          }}
        </div>
        <div class="bonus-items">
          <span>+{{ bonusExpPct }}% EXP</span>
          <span>+{{ bonusShinyPct }}% Shiny</span>
          <span>+{{ bonuses.ivBoost }} IV</span>
        </div>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
.territory-modal-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
}

.territory-status-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.territory-phase-pill {
  padding: $spacing-xs $spacing-sm;
  border-radius: $radius-full;
  font-size: var(--font-9);
  font-weight: $font-weight-bold;
  text-transform: uppercase;
  letter-spacing: 0.04em;

  &.is-dispute {
    border: 1px solid color-mix(in sRGB, var(--yellow) 40%, transparent);
    background: color-mix(in sRGB, var(--yellow) 16%, transparent);
    color: var(--yellow);
  }

  &.is-dominance {
    border: 1px solid color-mix(in sRGB, var(--blue) 40%, transparent);
    background: color-mix(in sRGB, var(--blue) 16%, transparent);
    color: var(--blue);
  }
}

.territory-leader {
  font-size: var(--font-11);
  font-weight: $font-weight-extrabold;

  &.is-union {
    color: var(--blue);
  }

  &.is-poder {
    color: var(--red);
  }

  &.is-neutral {
    color: $gray;
  }
}

.territory-scores {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: 1fr 1fr;
}

.score-box {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  padding: $spacing-sm $spacing-md;
  border: 1px solid color-mix(in sRGB, var(--white) 10%, transparent);
  border-radius: $radius-md;
  background: color-mix(in sRGB, $slate-900 75%, transparent);

  &.is-union {
    border-color: color-mix(in sRGB, var(--blue) 45%, transparent);
  }

  &.is-poder {
    border-color: color-mix(in sRGB, var(--red) 45%, transparent);
  }
}

.score-name {
  color: $gray;
  font-size: var(--font-8);
  text-transform: uppercase;
}

.score-val {
  color: var(--white);
  font-size: var(--font-14);
  font-weight: $font-weight-extrabold;
}

.territory-bar {
  display: flex;
  height: $spacing-sm;
  border-radius: $radius-full;
  background: color-mix(in sRGB, $slate-900 90%, transparent);
  overflow: hidden;
}

.bar-union {
  background: var(--blue);
}

.bar-poder {
  background: var(--red);
}

.territory-bonus-box {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: $spacing-sm $spacing-md;
  border: 1px solid color-mix(in sRGB, var(--white) 10%, transparent);
  border-radius: $radius-md;
  background: color-mix(in sRGB, $slate-900 65%, transparent);

  &.is-active {
    background: color-mix(in sRGB, var(--green) 24%, transparent);
    border-color: color-mix(in sRGB, var(--green) 55%, transparent);
  }
}

.bonus-title {
  color: $gray;
  font-size: var(--font-9);
}

.bonus-items {
  display: flex;
  justify-content: space-between;
  color: var(--white);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
}
</style>
