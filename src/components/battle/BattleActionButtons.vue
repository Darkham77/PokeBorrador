<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';
import type { ItemId } from '@/data/inventory/items';
import { isPokemonLocked } from '@/logic/pokemon/pokemonUtils';
import { useBattleStore } from '@/stores/battle/battle';

import BattleBallPicker from './BattleBallPicker.vue';

interface Props {
  isFinishing?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  isFinishing: false
});

const emit = defineEmits<{
  (e: 'switch'): void;
  (e: 'bag'): void;
  (e: 'catch'): void;
  (e: 'select-ball', ballId: ItemId): void;
}>();

import { computed } from 'vue';

import { getHealthyBenchCombatants } from '@/logic/battle/battleTeamCoordinator.ts';
import { useLivePvPStore } from '@/stores/livePvP';

const battleStore = useBattleStore();
const livePvP = useLivePvPStore();

const isLocked = computed(() => {
  return isPokemonLocked(battleStore.player);
});

const hasAvailableBenchPokemon = computed(() => {
  return getHealthyBenchCombatants(battleStore.getContext()).length > 0;
});

const isInputReady = computed(() => {
  if (battleStore.isPvP) {
    return livePvP.battleState.phase === 'choosing' || battleStore.currentSubState === 'WAIT_INPUT';
  }
  return battleStore.currentSubState === 'WAIT_INPUT';
});

// Remove manual onHoverBtn to rely on native btn-vicio mixin states
</script>

<template>
  <div class="actions-container" :class="{ 'intro-fade': battleStore.isIntroAnimating }">
    <div class="action-row-complex">
      <button
        id="battle-switch-btn"
        class="action-btn switch-btn"
        :disabled="
          battleStore.isProcessing ||
          props.isFinishing ||
          battleStore.isIntroAnimating ||
          battleStore.isPlayerTrapped ||
          isLocked ||
          !hasAvailableBenchPokemon ||
          battleStore.currentFsmState === 'REORDER_TEAM' ||
          !isInputReady
        "
        @click.stop="emit('switch')"
      >
        <PVIcon name="refresh" :size="16" /> <span class="text">CAMBIAR</span>
      </button>

      <BattleBallPicker
        :is-finishing="props.isFinishing"
        :disabled="
          battleStore.isProcessing ||
          props.isFinishing ||
          battleStore.isIntroAnimating ||
          isLocked ||
          !battleStore.uiConfig.allowCatch
        "
        @select-ball="(id: ItemId) => emit('select-ball', id)"
        @catch="emit('catch')"
      />

      <button
        id="battle-bag-btn"
        class="action-btn bag-btn"
        :disabled="
          battleStore.isProcessing ||
          props.isFinishing ||
          battleStore.isIntroAnimating ||
          isLocked ||
          !battleStore.uiConfig.allowBag
        "
        @click.stop="emit('bag')"
      >
        <PVIcon name="bag" :size="16" /> <span class="text">MOCHILA</span>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.actions-container {
  position: relative;
  z-index: var(--z-low);
  display: flex;
  flex-direction: column;
  gap: 0;
  overflow: visible;

  &.intro-fade {
    opacity: 0.1;
    pointer-events: none;
  }
}

.action-row-complex {
  display: grid;
  align-items: center;
  gap: var(--move-panel-gap, 12px);
  grid-template-columns: 1fr auto 1fr;
  overflow: visible;

  .action-btn {
    flex: 1;

    .text {
      @include pixelated;

      font-size: var(--font-8);
    }

    &.switch-btn {
      @include btn-vicio('secondary', 'sm');
    }

    &.bag-btn {
      @include btn-vicio('success', 'sm');
    }
  }
}
</style>
