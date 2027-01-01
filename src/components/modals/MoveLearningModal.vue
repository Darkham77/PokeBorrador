<script setup lang="ts">
import { computed, inject, ref, watch, type Ref } from 'vue';

import BattleMoveSlot from '@/components/battle/BattleMoveSlot.vue';
import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { useKeyboardRouter } from '@/composables/ui/useKeyboardRouter';
import { useUIStore, type LearnItem } from '@/stores/ui';
import type { Pokemon, Move } from '@/types/pokemon/pokemon';

interface Props {
  show?: boolean;
  id?: string;
}

const props = defineProps<Props>();

const uiStore = useUIStore();
const isModalTop = inject<Ref<boolean>>('isModalTop', ref(false));
const selectedSlot = ref(0);

const currentData = computed(() => uiStore.currentMoveToLearn);
const lastData = ref<LearnItem | null>(currentData.value);

watch(
  currentData,
  (next) => {
    if (next) {
      lastData.value = next;
    }
  },
  { immediate: true }
);

const displayData = computed(() => currentData.value ?? lastData.value);
const pokemon = computed<Pokemon | null>(() => displayData.value?.pokemon ?? null);
const newMove = computed<Move | null>(() => displayData.value?.move ?? null);

const handleReplace = (slotIndex: number): void => {
  if (!currentData.value || !pokemon.value || !newMove.value) return;

  const oldMove = pokemon.value.moves[slotIndex];
  const oldMoveName = oldMove ? oldMove.name : '???';
  pokemon.value.moves[slotIndex] = { ...newMove.value };

  uiStore.notify(
    `¡${pokemon.value.name} olvidó ${oldMoveName} y aprendió ${newMove.value.name}!`,
    '📖'
  );

  if (currentData.value?.onComplete) {
    currentData.value.onComplete();
  }
  uiStore.finishMoveLearning();
};

const handleForget = (): void => {
  if (!currentData.value || !pokemon.value || !newMove.value) return;
  uiStore.notify(`¡${pokemon.value.name} no aprendió ${newMove.value.name}!`, '📖');

  if (currentData.value?.onCancel) {
    currentData.value.onCancel();
  }
  uiStore.finishMoveLearning();
};

const MOVE_LEARN_KEYBOARD_PRIORITY = 10;
const CANCEL_SLOT_INDEX = 4;
const { registerKeyboardHandler } = useKeyboardRouter();

watch(currentData, () => {
  selectedSlot.value = 0;
});

registerKeyboardHandler(
  'modal',
  (e: KeyboardEvent): boolean => {
    if (!props.show || !currentData.value || !isModalTop.value) return false;

    if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
      handleReplace(Number(e.key) - 1);
      return true;
    }

    if (e.key === 'ArrowLeft') {
      if (selectedSlot.value === 1 || selectedSlot.value === 3) selectedSlot.value -= 1;
      return true;
    }
    if (e.key === 'ArrowRight') {
      if (selectedSlot.value === 0 || selectedSlot.value === 2) selectedSlot.value += 1;
      return true;
    }
    if (e.key === 'ArrowUp') {
      if (selectedSlot.value === CANCEL_SLOT_INDEX) {
        selectedSlot.value = 2;
      } else if (selectedSlot.value >= 2) {
        selectedSlot.value -= 2;
      }
      return true;
    }
    if (e.key === 'ArrowDown') {
      if (selectedSlot.value < 2) {
        selectedSlot.value += 2;
      } else if (selectedSlot.value < CANCEL_SLOT_INDEX) {
        selectedSlot.value = CANCEL_SLOT_INDEX;
      }
      return true;
    }

    if (e.key === ' ' || e.key === 'Enter') {
      if (selectedSlot.value === CANCEL_SLOT_INDEX) {
        handleForget();
      } else {
        handleReplace(selectedSlot.value);
      }
      return true;
    }

    return false;
  },
  MOVE_LEARN_KEYBOARD_PRIORITY
);
</script>

<template>
  <BaseModal
    :id="id || 'move-learning-modal'"
    :show="show && !!currentData"
    title="NUEVO MOVIMIENTO"
    max-width="640px"
    variant="retro"
    :prevent-close="true"
    :show-close-button="false"
    @close="handleForget"
  >
    <div class="learning-card-body">
      <header class="card-header">
        <p>
          <strong>{{ pokemon?.name }}</strong> quiere aprender
          <span class="highlight">{{ newMove?.name }}</span>.
        </p>
      </header>

      <div class="new-move-display">
        <div class="new-move-title">TÉCNICA NUEVA</div>
        <div class="new-move-slot-wrapper">
          <BattleMoveSlot :move="newMove ?? null" :index="4" :is-processing="false" />
        </div>
      </div>

      <div class="instruction">
        ¿Qué movimiento debería olvidar? (Hacé clic en uno para reemplazarlo)
      </div>

      <div class="moves-list">
        <BattleMoveSlot
          v-for="(m, index) in pokemon?.moves ?? []"
          :key="index"
          :move="m ?? null"
          :index="Number(index)"
          :player-info="pokemon ?? null"
          :is-kb-selected="!uiStore.isTouchDevice && selectedSlot === Number(index)"
          @use-move="handleReplace"
        />
      </div>

      <div class="actions-footer">
        <button
          id="btn-move-learn-cancel"
          class="forget-btn"
          :class="{
            'is-kb-selected': !uiStore.isTouchDevice && selectedSlot === CANCEL_SLOT_INDEX
          }"
          @click.stop="handleForget"
        >
          <PVIcon name="error" :size="16" /> CANCELAR Y NO APRENDER
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.learning-card-body {
  padding: 16px;
}

.card-header {
  text-align: center;
  margin-bottom: 16px;

  p {
    margin: 0;
    color: var(--gray);
    font-size: var(--font-13);
    line-height: 1.5;
    .highlight {
      color: var(--yellow);
      font-weight: $font-weight-extrabold;
    }
  }
}

.new-move-display {
  padding: 12px;
  border: 1px dashed Rgb(255 255 255 / 10%);
  border-radius: $radius-xl;
  background: Rgb(255 255 255 / 2%);
  margin-bottom: 24px;

  .new-move-title {
    @include pixelated;

    color: var(--yellow);
    font-size: var(--font-8);
    text-align: center;
    margin-bottom: 8px;
    text-transform: uppercase;
  }

  .new-move-slot-wrapper {
    max-width: 270px;
    margin: 0 auto;
  }
}

.instruction {
  @include pixelated;

  color: var(--gray);
  font-size: var(--font-8);
  line-height: 1.8;
  text-align: center;
  margin-bottom: 16px;
  text-transform: uppercase;
  letter-spacing: 1px;
}

.moves-list {
  display: grid;
  gap: $spacing-md;
  grid-template-columns: 1fr 1fr;
  margin-bottom: 24px;
}

.actions-footer {
  max-width: 270px;
  margin: 0 auto;
}

.forget-btn {
  @include pixelated;

  width: 100%;
  padding: 16px;
  border: 1px solid Rgb(255 255 255 / 6%);
  border-radius: $radius-xl-alt;
  background: Rgb(255 255 255 / 3%);
  color: var(--gray);
  font-size: var(--font-9);
  cursor: pointer;

  &:hover {
    background: Rgb(239 68 68 / 10%);
    color: Rgb(248 113 113 / 100%);
    border-color: Rgb(239 68 68 / 100%);
  }

  &.is-kb-selected {
    outline: 2px solid var(--yellow);
    outline-offset: 2px;
  }
}
</style>
