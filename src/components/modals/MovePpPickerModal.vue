<script setup lang="ts">
import { computed } from 'vue';

import BattleMoveSlot from '@/components/battle/BattleMoveSlot.vue';
import BaseModal from '@/components/common/BaseModal.vue';
import type { ItemId } from '@/data/inventory/itemIds';
import { ETHER_PP_RESTORE } from '@/logic/constants/items';
import { useGameStore } from '@/stores/game';
import { useInventoryStore } from '@/stores/inventory/inventory';
import { useUIStore } from '@/stores/ui';
import type { Move, Pokemon } from '@/types/pokemon/pokemon';

interface Props {
  id?: string;
  show?: boolean;
  pokemon?: Pokemon | null;
  restoreAmount?: number;
  itemId?: ItemId | null;
}

const props = withDefaults(defineProps<Props>(), {
  id: 'move-pp-picker-modal',
  show: true,
  pokemon: null,
  restoreAmount: ETHER_PP_RESTORE,
  itemId: 'ether'
});

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'select', moveIndex: number): void;
}>();

const uiStore = useUIStore();
const gameStore = useGameStore();
const inventoryStore = useInventoryStore();

const targetPokemon = computed(() => props.pokemon);

const isMoveFull = (move: Move | null | undefined): boolean => {
  if (!move) return true;
  const maxPP = move.maxPP ?? 0;
  return maxPP <= 0 || move.pp >= maxPP;
};

const handleSelectMove = (moveIndex: number): void => {
  const pokemon = targetPokemon.value;
  if (!pokemon) return;
  const move = pokemon.moves[moveIndex];
  if (!move || isMoveFull(move)) {
    uiStore.notify('Ese movimiento ya tiene todos sus PP.', '⚠️');
    return;
  }

  const maxPP = move.maxPP ?? move.pp;
  move.pp = Math.min(maxPP, move.pp + props.restoreAmount);
  if (move.pp > 0) {
    move.disabled = false;
  }

  if (props.itemId) {
    inventoryStore.removeItem(props.itemId, 1);
  }
  uiStore.notify(`¡${move.name} recuperó PP!`, '✨');
  emit('select', moveIndex);
  emit('close');
  gameStore.save();
};
</script>

<template>
  <BaseModal
    :id="id"
    :show="show"
    title="RESTAURAR PP"
    title-color="rgba(96, 165, 250, 1)"
    header-background="rgba(26, 26, 46, 1)"
    max-width="560px"
    variant="retro"
    @close="emit('close')"
  >
    <div class="pp-picker-inner">
      <p class="target-info">
        ¿A qué movimiento de <strong>{{ targetPokemon?.name || 'Pokémon' }}</strong> querés
        restaurarle +{{ restoreAmount }} PP?
      </p>

      <div class="move-list">
        <div
          v-for="(m, i) in targetPokemon?.moves"
          :key="i"
          class="move-slot-row"
          :class="{ full: isMoveFull(m) }"
        >
          <div v-if="m" class="move-slot-wrap">
            <BattleMoveSlot
              :id="'move-pp-picker-slot-' + i"
              :move="m"
              :move-index="i"
              :disabled="isMoveFull(m)"
              @click="handleSelectMove(i)"
            />
          </div>
          <button
            v-if="m"
            :id="`move-pp-picker-btn-${i}`"
            type="button"
            class="restore-btn"
            :disabled="isMoveFull(m)"
            @click="handleSelectMove(i)"
          >
            {{ isMoveFull(m) ? 'LLENO' : `+${restoreAmount} PP` }}
          </button>
        </div>
      </div>

      <div class="footer-actions">
        <button
          id="move-pp-picker-btn-cancel"
          type="button"
          class="btn-vicio-secondary"
          @click="emit('close')"
        >
          CANCELAR
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.pp-picker-inner {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: $spacing-md;
}

.target-info {
  @include pixelated;

  color: var(--white);
  font-size: var(--font-11);
  line-height: 1.4;
  text-align: center;
}

.move-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: 6px 10px;
}

.move-slot-row {
  display: flex;
  align-items: center;
  gap: $spacing-lg;

  &.full {
    opacity: 0.5;
  }
}

.move-slot-wrap {
  min-width: 0;
  flex: 1;
}

.restore-btn {
  @include pixelated;

  padding: 8px 12px;
  border: 1px solid var(--blue);
  border-radius: $radius-sm;
  background: var(--dark);
  color: var(--yellow);
  font-size: var(--font-10);
  white-space: nowrap;
  cursor: pointer;

  &:disabled {
    color: $gray;
    border-color: $gray;
    cursor: not-allowed;
  }
}

.footer-actions {
  display: flex;
  justify-content: flex-end;
}
</style>
