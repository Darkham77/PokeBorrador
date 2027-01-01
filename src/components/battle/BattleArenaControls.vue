<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, ref, watch, toValue, onWatcherCleanup, useTemplateRef } from 'vue';

import { useKeyboardRouter } from '@/composables/ui/useKeyboardRouter';
import { AUTO_BATTLE_NPC_DIALOG_DELAY_SEC } from '@/data/system/constants.ts';
import {
  getActiveCombatTeam,
  getHealthyBenchCombatants
} from '@/logic/battle/battleTeamCoordinator.ts';
import { isPokemonLocked } from '@/logic/pokemon/pokemonUtils.ts';
import { useBattleStore } from '@/stores/battle/battle';
import { useGameStore } from '@/stores/game';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useLivePvPStore } from '@/stores/livePvP';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';

import BattleActionButtons from './BattleActionButtons.vue';
import BattleFinishOverlay from './BattleFinishOverlay.vue';
import BattleMovesGrid from './BattleMovesGrid.vue';
import BattleQuickBag from './BattleQuickBag.vue';
import BattleQuickTeam from './BattleQuickTeam.vue';
import StruggleOverlay from './StruggleOverlay.vue';

// Debug tools are now handled by BattleArena sidebar

const battleStore = useBattleStore();
const uiStore = useUIStore();
const gameStore = useGameStore();
const modalStore = useModalStore();
const livePvP = useLivePvPStore();
const hudLayout = useHudLayoutStore();
const actionButtonsRef = useTemplateRef<{ toggleBallPicker: () => void }>('actionButtonsRef');

import {
  isControlsDisabledState,
  isAutoBattleSubstate,
  isFinishOverlaySearchSubstate,
  resolveForcedMoveIndex
} from './battleArenaControlsHelper.ts';
import { isBattleMoveDisabled, isBattleStruggleMode } from './battleMoveSlotHelpers.ts';

const battle = computed(() => battleStore.state);
const player = computed(() => battle.value?.player);
const gs = computed(() => gameStore.state);

const isControlsDisabled = computed(() => {
  const s = toValue(battleStore.currentFsmState);
  return !!(
    battleStore.isProcessing ||
    battleStore.isIntroAnimating ||
    battleStore.isFinishing ||
    battleStore.isSearching ||
    battle.value?.over ||
    isControlsDisabledState(s)
  );
});

const isRewardsWait = computed(
  () =>
    toValue(battleStore.currentFsmState) === 'REWARDS_PHASE' &&
    toValue(battleStore.currentSubState) === 'EMPTY_WAIT'
);

const isFinishOverlayVisible = computed(() => {
  if (battleStore.isProcessing) return false;
  const sub = String(battleStore.currentSubState);
  const isSearchValid = battleStore.isSearching && isFinishOverlaySearchSubstate(sub);
  return isSearchValid || battleStore.isReadyToExit || isRewardsWait.value;
});

const execShowBattleSwitch = (): void => {
  const isForced = uiStore.isBattleSwitchForced;
  uiStore.isBattleSwitchForced = false;

  if (!isForced && (battleStore.isPlayerTrapped || isPokemonLocked(player.value))) {
    uiStore.notify('¡No puedes cambiar de Pokémon ahora! (Atrapado)', '🚫');
    return;
  }

  const team = getActiveCombatTeam(battleStore.getContext());
  const hasBenchPokemon = getHealthyBenchCombatants(battleStore.getContext()).length > 0;

  if (!hasBenchPokemon) {
    uiStore.notify('No hay Pokémon disponibles para cambiar', '⚠️');
    return;
  }

  modalStore.open('PokemonSelection', {
    title: '⚡ CAMBIAR POKÉMON',
    isBattleSwitch: true,
    battleMode: battleStore.isPvP ? 'pvp' : 'wild',
    customList: team,
    includeTeam: true,
    preventClose: isForced,
    activePokemonUid: player.value?.uid,
    onConfirm: (pokes: Pokemon[]) => {
      if (pokes.length > 0 && pokes[0]) {
        const selectedUid = pokes[0].uid;
        const index = team.findIndex((p) => p && p.uid === selectedUid);
        if (index !== -1) {
          if (livePvP.battleState.active) {
            livePvP._commitPick({
              type: 'switch',
              switchIndex: index,
              choiceString: `switch ${index + 1}`
            });
          } else {
            battleStore.executeSwitch(selectedUid || index, isForced);
          }
        }
      }
    }
  });
};

const execTryCatch = (): void => {
  const inventory = gs.value.inventory || {};
  const balls = Object.keys(inventory).filter((n) => n.toLowerCase().includes('ball'));
  if (balls.length === 0) {
    uiStore.notify('¡No tienes Poké Balls!', '🚫');
    return;
  }

  modalStore.open('Inventory', {
    battleMode: true,
    initialCategory: 'pokeballs'
  });
};

const execShowBattleBag = (): void => {
  modalStore.open('Inventory', {
    battleMode: true,
    initialCategory: 'potions'
  });
};

const BATTLE_SWITCH_RECHECK_DELAY_SEC = 0.1;

const kbCursorZone = ref<'moves' | 'actions'>('moves');
const kbCursorIndex = ref<number>(0);

const isStruggleMode = computed(() =>
  isBattleStruggleMode(player.value, isPokemonLocked(player.value))
);

const canUseMoveSlot = (idx: number): boolean => {
  const move = (player.value?.moves || [])[idx] ?? null;
  if (!move) return false;
  return !isBattleMoveDisabled(
    move,
    isControlsDisabled.value,
    player.value ?? null,
    battleStore.showdownRequest ?? undefined
  );
};

const canUseActionSlot = (idx: number): boolean => {
  const locked = isPokemonLocked(player.value);
  if (idx === 0) {
    const hasBench = getHealthyBenchCombatants(battleStore.getContext()).length > 0;
    const isInputReady = battleStore.isPvP
      ? livePvP.battleState.phase === 'choosing' || battleStore.currentSubState === 'WAIT_INPUT'
      : battleStore.currentSubState === 'WAIT_INPUT';
    return (
      !battleStore.isPlayerTrapped &&
      !locked &&
      hasBench &&
      toValue(battleStore.currentFsmState) !== 'REORDER_TEAM' &&
      isInputReady
    );
  }
  if (idx === 1) return !locked && battleStore.uiConfig.allowCatch;
  if (idx === 2) return !locked && battleStore.uiConfig.allowBag;
  return false;
};

const triggerBattleMove = (idx: number): boolean => {
  if (isStruggleMode.value) {
    battleStore.executeStruggle();
    return true;
  }
  if (!canUseMoveSlot(idx)) return false;
  battleStore.executeMove(idx);
  return true;
};

const triggerBattleAction = (idx: number): boolean => {
  if (!canUseActionSlot(idx)) return false;
  if (idx === 0) {
    execShowBattleSwitch();
    return true;
  }
  if (idx === 1) {
    actionButtonsRef.value?.toggleBallPicker?.();
    return true;
  }
  if (idx === 2) {
    execShowBattleBag();
    return true;
  }
  return false;
};

const { registerKeyboardHandler } = useKeyboardRouter();

registerKeyboardHandler('battle', (e: KeyboardEvent): boolean => {
  if (isControlsDisabled.value) return false;

  const action = hudLayout.resolveKeybindAction(e.key, 'battle');
  if (action === 'battle_move_1') return triggerBattleMove(0);
  if (action === 'battle_move_2') return triggerBattleMove(1);
  if (action === 'battle_move_3') return triggerBattleMove(2);
  if (action === 'battle_move_4') return triggerBattleMove(3);
  if (action === 'battle_switch') return triggerBattleAction(0);
  if (action === 'battle_ball') return triggerBattleAction(1);
  if (action === 'battle_bag') return triggerBattleAction(2);
  if (action === 'battle_flee') {
    if (!battleStore.uiConfig.allowFlee) return false;
    battleStore.flee();
    return true;
  }

  if (e.key === 'ArrowLeft') {
    if (kbCursorZone.value === 'moves') {
      if (kbCursorIndex.value === 1 || kbCursorIndex.value === 3) kbCursorIndex.value -= 1;
    } else if (kbCursorIndex.value > 0) {
      kbCursorIndex.value -= 1;
    }
    return true;
  }

  if (e.key === 'ArrowRight') {
    if (kbCursorZone.value === 'moves') {
      if (kbCursorIndex.value === 0 || kbCursorIndex.value === 2) kbCursorIndex.value += 1;
    } else if (kbCursorIndex.value < 2) {
      kbCursorIndex.value += 1;
    }
    return true;
  }

  if (e.key === 'ArrowUp') {
    if (kbCursorZone.value === 'moves') {
      if (kbCursorIndex.value >= 2) kbCursorIndex.value -= 2;
    } else {
      kbCursorZone.value = 'moves';
      kbCursorIndex.value = kbCursorIndex.value === 2 ? 3 : 2;
    }
    return true;
  }

  if (e.key === 'ArrowDown') {
    if (kbCursorZone.value === 'moves') {
      if (kbCursorIndex.value < 2) {
        kbCursorIndex.value += 2;
      } else {
        kbCursorZone.value = 'actions';
        kbCursorIndex.value = kbCursorIndex.value === 3 ? 2 : 0;
      }
    }
    return true;
  }

  if (e.key === ' ') {
    if (kbCursorZone.value === 'moves') {
      triggerBattleMove(kbCursorIndex.value);
    } else {
      triggerBattleAction(kbCursorIndex.value);
    }
    return true;
  }

  return false;
});

watch(
  () => uiStore.isBattleSwitchForced,
  (val) => {
    if (val) {
      if (battleStore.isProcessing) {
        const checkReady = (): void => {
          if (!battleStore.isProcessing) {
            execShowBattleSwitch();
          } else {
            gsap.delayedCall(BATTLE_SWITCH_RECHECK_DELAY_SEC, checkReady);
          }
        };
        gsap.delayedCall(BATTLE_SWITCH_RECHECK_DELAY_SEC, checkReady);
      } else {
        execShowBattleSwitch();
      }
    }
  }
);

watch(
  () => battleStore.currentSubState,
  (subState) => {
    if (subState === 'SWITCH_MENU' && !uiStore.isBattleSwitchForced) {
      uiStore.isBattleSwitchForced = true;
    }
  },
  { immediate: true }
);

// Auto-battle: Automatically start encounter if enabled
watch(
  () =>
    [
      battleStore.isSearching,
      battleStore.currentSubState,
      battleStore.isIntroAnimating,
      battleStore.isProcessing,
      uiStore.autoBattle,
      battle.value?.isTrainer,
      battle.value?.isGym
    ] as const,
  ([isSearching, subState, isIntroAnimating, isProcessing, autoBattle, isTrainer, isGym]) => {
    if (
      autoBattle &&
      isSearching &&
      !isIntroAnimating &&
      !isProcessing &&
      isAutoBattleSubstate(String(subState))
    ) {
      const isNpcEncounter = Boolean(isTrainer || isGym);
      const delay = isNpcEncounter ? AUTO_BATTLE_NPC_DIALOG_DELAY_SEC : 0;

      if (delay > 0) {
        const autoBattleDelayedCall = gsap.delayedCall(delay, () => {
          if (
            uiStore.autoBattle &&
            battleStore.isSearching &&
            !battleStore.isIntroAnimating &&
            !battleStore.isProcessing &&
            isAutoBattleSubstate(String(toValue(battleStore.currentSubState)))
          ) {
            battleStore.startEncounter();
          }
        });
        onWatcherCleanup(() => {
          autoBattleDelayedCall.kill();
        });
      } else {
        battleStore.startEncounter();
      }
    }
  },
  { immediate: true }
);

// Auto-execution for forced and locked turns
watch(
  () =>
    [
      battleStore.currentSubState,
      battleStore.isProcessing,
      player.value?.volatileCounters?.['lockedmove'],
      player.value?.volatileCounters?.['twoturnmove'],
      player.value?.volatileCounters?.['mustrecharge'],
      player.value?.thrashTurns,
      player.value?.lastMove?.id,
      battleStore.state?.playerRequest?.active?.[0]?.moves
    ] as const,
  ([subState, isProcessing, , , , , , reqMoves]) => {
    const forcedIdx = resolveForcedMoveIndex(subState, isProcessing, player.value, reqMoves);
    if (forcedIdx !== null) {
      battleStore.executeMove(forcedIdx);
    }
  }
);

const GSAP_ARENA_CONTROLS_INITIAL_Y_OFFSET_PX = 30;
const GSAP_ARENA_CONTROLS_INITIAL_SCALE = 0.95;

// GSAP Transition Hooks
const onEnter = (el: Element, done: () => void): void => {
  gsap.fromTo(
    el,
    {
      opacity: 0,
      y: GSAP_ARENA_CONTROLS_INITIAL_Y_OFFSET_PX,
      scale: GSAP_ARENA_CONTROLS_INITIAL_SCALE
    },
    {
      opacity: 1,
      y: 0,
      scale: 1,
      duration: 0.5,
      ease: 'back.out(1.7)',
      onComplete: done
    }
  );
};
</script>

<template>
  <div id="move-panel">
    <Transition :css="false" appear @enter="onEnter">
      <div class="battle-controls-layout" :class="{ 'is-ui-locked': isControlsDisabled }">
        <!-- Zona 1: Equipo Rápido (Izquierda) -->
        <aside class="quick-shortcut-zone zone-team">
          <BattleQuickTeam />
        </aside>

        <div class="controls-content">
          <!-- Tools moved to sidebar -->
          <!-- Wrapper relativo para poder superponer la tarjeta de Forcejeo -->
          <div class="moves-wrapper">
            <BattleMovesGrid
              class="is-compact"
              :moves="player?.moves || []"
              :is-processing="isControlsDisabled"
              :player-info="player"
              :kb-selected-move-index="kbCursorZone === 'moves' ? kbCursorIndex : null"
              @use-move="(idx: number) => battleStore.executeMove(idx)"
            />
            <!-- Forcejeo: se superpone al grid cuando todos los PP = 0 -->
            <StruggleOverlay />
          </div>

          <BattleActionButtons
            ref="actionButtonsRef"
            :is-finishing="isControlsDisabled"
            :kb-selected-action-index="kbCursorZone === 'actions' ? kbCursorIndex : null"
            @switch="execShowBattleSwitch"
            @bag="execShowBattleBag"
            @catch="execTryCatch"
            @select-ball="(id) => battleStore.useItemInBattle(id)"
          />
        </div>

        <!-- Zona 2: Mochila Rápida (Derecha) -->
        <aside v-if="battleStore.uiConfig.allowBag" class="quick-shortcut-zone zone-bag">
          <BattleQuickBag />
        </aside>
        <div v-else class="quick-shortcut-zone zone-spacer" aria-hidden="true" />
      </div>
    </Transition>

    <!-- Overlay de Finalización / Búsqueda (Cubre TODO el move-panel) -->
    <BattleFinishOverlay v-if="isFinishOverlayVisible" :is-rewards-wait="isRewardsWait" />
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

#move-panel {
  --move-card-max-width: 200px;
  --move-panel-gap: #{$spacing-md};
  --info-zone-width: 16px;
  --move-panel-max-width: calc(
    ((var(--move-card-max-width) + var(--info-zone-width)) * 2) + var(--move-panel-gap)
  );
  --shortcut-zone-width: 160px;

  position: relative;
  z-index: var(--z-hud);
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 0 !important;
  overflow: visible !important;

  @media (width <= 959px) {
    padding: 0;
    flex-shrink: 0;
    margin-bottom: -2px;
  }

  @media (width <= 420px) {
    padding: 0 !important;
  }
}

.battle-controls-layout {
  @include shell-premium(#141824, 0);

  display: flex;
  justify-content: flex-start;
  align-items: stretch; // Estirar para coincidir con la altura del centro
  gap: $spacing-xs-5; // Gap mínimo entre zonas
  width: 100%;
  max-width: 100%;
  margin: 0;
  border: none;
  border-radius: 0 !important;
  border-top: 1px solid Rgb(255 255 255 / 20%);

  &.is-ui-locked {
    opacity: 0.6;
    will-change: transform, filter, opacity;
    filter: Grayscale(1);
    pointer-events: none;
  }

  @media (width <= 775px) {
    justify-content: center;
    .quick-shortcut-zone {
      display: none !important;
    }

    .controls-content {
      width: 100%;
      max-width: var(--move-panel-max-width);
      flex: 1 1 auto;
    }
  }
}

.quick-shortcut-zone {
  display: flex;
  flex-direction: column;
  height: 0; // No contribuye a la altura del move-panel; esa la define controls-content
  min-height: 100%; // Se estira al alto del contenedor vía align-items: stretch del padre
  overflow-y: auto; // Scrollbar cuando Pokémon o items no caben
  overflow-x: hidden !important;
  border-left: 1px solid Rgb(255 255 255 / 5%);
  border-right: 1px solid Rgb(255 255 255 / 5%);

  &::-webkit-scrollbar:horizontal {
    display: none !important;
    height: 0 !important;
  }

  &.zone-team {
    min-width: 120px;
    max-width: 745px;

    // 6×115px (tarjetas) + 5×6px (gaps) + 8px (padding grid) + 17px (scrollbar) = 745px
    flex: 0 1 745px;
  }
  &.zone-bag {
    min-width: 90px;
    flex: 1 1 90px; // Crece para rellenar el espacio vacío que zone-team no ocupa
  }
  &.zone-spacer {
    min-width: 0;
    border: none;
    flex: 1 1 0;
    pointer-events: none;
  }
}

.controls-content {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: 0;
  width: var(--move-panel-max-width);
  margin: 0 !important; // Junto a la zona de Pokémon, sin márgenes extra
  padding: 0 !important;
  flex: 0 0 var(--move-panel-max-width); // El panel de movimientos es rígido y no se puede achicar ni deformar
}

:deep(.moves-grid-vicio) {
  margin: 0 !important;
  padding: 0 !important;
}

// Wrapper del grid de movimientos: mantiene el layout intacto
.moves-wrapper {
  position: relative;
  width: 100%;
}
</style>
