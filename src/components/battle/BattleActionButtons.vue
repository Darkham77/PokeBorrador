<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';
import type { ItemId } from '@/data/inventory/items';
import { isPokemonLocked } from '@/logic/pokemon/pokemonUtils';
import { useBattleStore } from '@/stores/battle/battle';

import BattleBallPicker from './BattleBallPicker.vue';

interface Props {
  isFinishing?: boolean;
  kbSelectedActionIndex?: number | null;
}

const props = withDefaults(defineProps<Props>(), {
  isFinishing: false,
  kbSelectedActionIndex: null
});

const emit = defineEmits<{
  (e: 'switch'): void;
  (e: 'bag'): void;
  (e: 'catch'): void;
  (e: 'select-ball', ballId: ItemId): void;
}>();

import { computed, useTemplateRef } from 'vue';

import { getHealthyBenchCombatants } from '@/logic/battle/battleTeamCoordinator.ts';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useLivePvPStore } from '@/stores/livePvP';
import { useUIStore } from '@/stores/ui';

const battleStore = useBattleStore();
const livePvP = useLivePvPStore();
const hudLayout = useHudLayoutStore();
const uiStore = useUIStore();

const formatBind = (key: string | undefined): string => {
  if (!key) return '';
  return key === ' ' ? 'ESP' : key.toUpperCase();
};
const switchKeyLabel = computed(() => formatBind(hudLayout.keybinds.battle_switch));
const bagKeyLabel = computed(() => formatBind(hudLayout.keybinds.battle_bag));
const ballPickerRef = useTemplateRef<{ toggleBallMenu: () => void }>('ballPickerRef');

defineExpose({
  toggleBallPicker: () => ballPickerRef.value?.toggleBallMenu()
});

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
        :class="{ 'is-kb-selected': !uiStore.isTouchDevice && props.kbSelectedActionIndex === 0 }"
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
        <kbd v-if="!uiStore.isTouchDevice" class="battle-action-keycap" aria-hidden="true">{{
          switchKeyLabel
        }}</kbd>
      </button>

      <BattleBallPicker
        ref="ballPickerRef"
        :is-finishing="props.isFinishing"
        :is-kb-selected="!uiStore.isTouchDevice && props.kbSelectedActionIndex === 1"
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
        :class="{ 'is-kb-selected': !uiStore.isTouchDevice && props.kbSelectedActionIndex === 2 }"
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
        <kbd v-if="!uiStore.isTouchDevice" class="battle-action-keycap" aria-hidden="true">{{
          bagKeyLabel
        }}</kbd>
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

    &.is-kb-selected {
      outline: 2px solid var(--yellow);
      outline-offset: 2px;
    }
  }
}

.battle-action-keycap {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  padding: 1px 4px;
  border: 1px solid Rgb(148 163 184 / 55%);
  border-radius: $radius-sm;
  background: Rgb(15 23 42 / 85%);
  color: var(--yellow);
  font-family: inherit;
  font-size: var(--font-8);
  font-weight: $font-weight-bold;
  line-height: 1.1;
  min-inline-size: 16px;

  @media (hover: none) and (pointer: coarse) {
    display: none;
  }
}
</style>
