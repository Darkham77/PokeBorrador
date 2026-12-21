<script setup lang="ts">
import { computed } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import {
  BOTTLE_CAP_IV_BONUS,
  GOLD_BOTTLE_CAP_IV_BONUS,
  MAX_EFFECTIVE_IV,
  applyBottleCap,
  canApplyBottleCap,
  getEffectiveStatIv,
  type BottleCapItemId,
  type HyperTrainingStatKey
} from '@/logic/pokemon/hyperTrainingMath';
import { recalcPokemonStats } from '@/logic/pokemon/pokemonFactory';
import { useGameStore } from '@/stores/game';
import { useInventoryStore } from '@/stores/inventory/inventory';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';

interface Props {
  id?: string;
  show?: boolean;
  pokemon?: Pokemon | null;
  itemId?: BottleCapItemId;
}

const props = withDefaults(defineProps<Props>(), {
  id: 'bottle-cap-stat-picker-modal',
  show: true,
  pokemon: null,
  itemId: 'bottlecap'
});

const emit = defineEmits<{
  close: [];
  applied: [stat: HyperTrainingStatKey];
}>();

const gameStore = useGameStore();
const inventoryStore = useInventoryStore();
const uiStore = useUIStore();

const STATS: readonly { key: HyperTrainingStatKey; label: string }[] = [
  { key: 'hp', label: 'PS' },
  { key: 'atk', label: 'ATK' },
  { key: 'def', label: 'DEF' },
  { key: 'spa', label: 'SPA' },
  { key: 'spd', label: 'SPD' },
  { key: 'spe', label: 'SPE' }
];

const bonus = computed(() =>
  props.itemId === 'goldbottlecap' ? GOLD_BOTTLE_CAP_IV_BONUS : BOTTLE_CAP_IV_BONUS
);

const titleText = computed(() =>
  props.itemId === 'goldbottlecap'
    ? `CHAPA DORADA (+${GOLD_BOTTLE_CAP_IV_BONUS} IV)`
    : `CHAPA PLATEADA (+${BOTTLE_CAP_IV_BONUS} IV)`
);

const previewNextIv = (stat: HyperTrainingStatKey): number => {
  if (!props.pokemon) return 0;
  return Math.min(MAX_EFFECTIVE_IV, getEffectiveStatIv(props.pokemon, stat) + bonus.value);
};

const handleApply = (stat: HyperTrainingStatKey): void => {
  const pokemon = props.pokemon;
  if (!pokemon || !canApplyBottleCap(pokemon, stat)) return;

  const { appliedBonus, newEffectiveIv } = applyBottleCap(pokemon, stat, props.itemId);
  recalcPokemonStats(pokemon);
  inventoryStore.removeItem(props.itemId, 1);
  uiStore.notify(
    `¡Entrenamiento Extremo! ${stat.toUpperCase()} +${appliedBonus} (efectivo: ${newEffectiveIv})`,
    '⭐'
  );
  emit('applied', stat);
  emit('close');
  gameStore.scheduleSave(0, true);
};
</script>

<template>
  <BaseModal
    :id="id"
    :show="show"
    :title="titleText"
    title-color="var(--yellow)"
    header-background="#161a2e"
    max-width="520px"
    variant="retro"
    @close="emit('close')"
  >
    <div v-if="pokemon" class="cap-picker-body">
      <p class="cap-warning">
        Elegí un stat de <strong>{{ pokemon.name }}</strong>. Solo mejora el rendimiento en combate
        (no se hereda en crianza).
      </p>

      <div class="stat-grid">
        <button
          v-for="st in STATS"
          :id="'bottle-cap-stat-btn-' + st.key"
          :key="st.key"
          type="button"
          class="stat-option"
          :disabled="!canApplyBottleCap(pokemon, st.key)"
          @click="handleApply(st.key)"
        >
          <span class="stat-name">{{ st.label }}</span>
          <span class="stat-values">
            {{ getEffectiveStatIv(pokemon, st.key) }}
            <template v-if="canApplyBottleCap(pokemon, st.key)">
              → {{ previewNextIv(st.key) }}
            </template>
            <template v-else>(MAX)</template>
          </span>
          <span v-if="(pokemon.hyperTrainedIvs?.[st.key] ?? 0) > 0" class="stat-natural">
            Natural: {{ pokemon.ivs[st.key] }} (+{{ pokemon.hyperTrainedIvs?.[st.key] }})
          </span>
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.cap-picker-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: $spacing-md;
}

.cap-warning {
  margin: 0;
  color: $gray;
  font-size: var(--font-9);
  line-height: 1.4;
  text-align: center;
}

.stat-grid {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: repeat(2, 1fr);
}

.stat-option {
  @include pixelated;

  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: 10px 12px;
  border: 1px solid Rgb(250 204 21 / 30%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 90%);
  color: var(--white);
  font-size: var(--font-8);
  cursor: pointer;

  &:disabled {
    background: Rgb(15 23 42 / 55%);
    color: $gray;
    border-color: Rgb(255 255 255 / 10%);
    cursor: not-allowed;
  }
}

.stat-name {
  color: var(--yellow);
  font-size: var(--font-9);
}

.stat-natural {
  color: $gray;
  font-size: var(--font-7);
}
</style>
