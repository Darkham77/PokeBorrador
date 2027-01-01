<script setup lang="ts">
import { computed, watch } from 'vue';

import { useKeyboardRouter } from '@/composables/ui/useKeyboardRouter';
import {
  kantoBattleContext,
  requestCancelKantoTravel,
  requestStopKantoHunt
} from '@/logic/adventure/croquisDebugBridge';
import { getActiveMinigame } from '@/logic/battle/battleMinigames';
import { useBattleStore } from '@/stores/battle/battle';
import { useGameStore } from '@/stores/game';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';

interface Props {
  isRewardsWait: boolean;
}

const props = defineProps<Props>();

const BATTLE_OVERLAY_KEYBOARD_PRIORITY = 10;
const battleStore = useBattleStore();
const gameStore = useGameStore();
const uiStore = useUIStore();
const { registerKeyboardHandler } = useKeyboardRouter();

const shouldShowExitAsPrimary = computed(
  () =>
    !(battleStore.isSearching && battleStore.state?.wasSearching !== false) &&
    (battleStore.isReadyToExit || props.isRewardsWait)
);

registerKeyboardHandler(
  'battle',
  (e: KeyboardEvent): boolean => {
    if (!shouldShowFinishOverlay.value) return false;
    if (e.key !== ' ' && e.key !== 'Enter') return false;

    if (isKanto2DHuntFlow.value && (battleStore.isReadyToExit || props.isRewardsWait)) {
      handleContinueKantoHunt();
      return true;
    }

    if (battleStore.isSearching && battleStore.state?.wasSearching !== false) {
      battleStore.startEncounter();
      return true;
    }

    if (
      battleStore.isReadyToExit ||
      props.isRewardsWait ||
      (battleStore.isSearching &&
        battleStore.state?.wasSearching !== false &&
        battleStore.uiConfig.allowFlee)
    ) {
      battleStore.completeBattleFlow('map');
      return true;
    }

    return false;
  },
  BATTLE_OVERLAY_KEYBOARD_PRIORITY
);

const isKanto2DHuntFlow = computed(() => {
  const returnTab = battleStore.state?.returnTab;
  return (
    uiStore.activeTab === 'map' &&
    !uiStore.useLegacyHud &&
    !battleStore.isPvP &&
    !battleStore.state?.isGym &&
    !battleStore.state?.isGauntlet &&
    returnTab !== 'arena' &&
    returnTab !== 'home' &&
    returnTab !== 'gyms'
  );
});

const hasHealthyTeam = computed(() =>
  ((gameStore.state.team ?? []) as (Pokemon | null)[]).some((p) => Boolean(p && p.hp > 0))
);

const isKantoDefeatWhiteout = computed(
  () =>
    isKanto2DHuntFlow.value &&
    Boolean(battleStore.isReadyToExit || props.isRewardsWait) &&
    !hasHealthyTeam.value
);

// On defeat (0 healthy Pokémon left), skip the hunt finish buttons and return straight to the map
// so CroquisKantoEmbed heals the team and returns the player to the last visited PokéCenter.
watch(
  isKantoDefeatWhiteout,
  (isWhiteout) => {
    if (!isWhiteout) return;
    requestStopKantoHunt();
    battleStore.completeBattleFlow('map');
  },
  { immediate: true }
);

// On the new 2D Kanto map, post-battle SEARCH_PHASE is disabled in `searchLoop.ts`,
// so `isSearching` only happens on the INITIAL wild encounter preview ("???" bush).
// Skip that preview straight into combat while keeping trainer intros and the legacy HUD intact.
watch(
  () =>
    [
      isKanto2DHuntFlow.value,
      battleStore.isSearching,
      Boolean(battleStore.isReadyToExit || props.isRewardsWait),
      Boolean(battleStore.state?.isTrainer),
      Boolean(battleStore.state?.over)
    ] as const,
  ([isKanto, isSearching, isFinished, isTrainer, isOver]) => {
    if (isKanto && isSearching && !isFinished && !isTrainer && !isOver) {
      battleStore.startEncounter();
    }
  },
  { immediate: true }
);

const isFishingFlow = computed(
  () => kantoBattleContext.value === 'fishing' || getActiveMinigame(battleStore.state) === 'fishing'
);
const isTransitFlow = computed(() => kantoBattleContext.value === 'transit');

const continueBtnEmoji = computed(() => {
  if (isTransitFlow.value) return '🚶';
  return isFishingFlow.value ? '🎣' : '🔍';
});

const continueBtnLabel = computed(() => {
  if (isTransitFlow.value) return 'SEGUIR VIAJE';
  return isFishingFlow.value ? 'SEGUIR PESCANDO' : 'SEGUIR CAZANDO';
});

const stopBtnEmoji = computed(() => (isTransitFlow.value ? '✕' : '🛑'));

const stopBtnLabel = computed(() => {
  if (isTransitFlow.value) return 'CANCELAR VIAJE';
  return isFishingFlow.value ? 'DEJAR DE PESCAR' : 'DEJAR DE CAZAR';
});

function handleContinueKantoHunt(): void {
  battleStore.completeBattleFlow('map');
}

function handleStopKantoHunt(): void {
  if (isTransitFlow.value) {
    requestCancelKantoTravel();
  } else {
    requestStopKantoHunt();
  }
  battleStore.completeBattleFlow('map');
}

const encounterBtnEmoji = computed(() => {
  const mg = getActiveMinigame(battleStore.state);
  if (mg === 'fishing') return '🎣';
  if (mg === 'archaeology') return '⛏️';
  return '⚔️';
});

const encounterBtnText = computed(() => {
  const mg = getActiveMinigame(battleStore.state);
  if (mg === 'fishing') return '¡PESCAR!';
  if (mg === 'archaeology') return '¡EXCAVAR!';
  return '¡COMBATIR!';
});

const exitButtonConfig = computed(() => {
  if (battleStore.state?.isGauntlet) {
    return { type: 'map', text: 'VOLVER A LA MAZMORRA', emoji: '⚔️' };
  }
  const returnTab = battleStore.state?.returnTab;
  if (returnTab === 'arena' || battleStore.isPvP) {
    return { type: 'arena', text: 'VOLVER A LA ARENA', emoji: '⚔️' };
  }
  if (returnTab === 'home') {
    return { type: 'home', text: 'VOLVER A CASA', emoji: '🏠' };
  }
  if (returnTab === 'gyms' || battleStore.state?.isGym) {
    if (!uiStore.useLegacyHud && returnTab !== 'gyms') {
      return { type: 'map', text: 'TERMINAR COMBATE', emoji: '🏆' };
    }
    return { type: 'gyms', text: 'VOLVER A GIMNASIOS', emoji: '🏆' };
  }
  return { type: 'map', text: 'VOLVER AL MAPA', emoji: '🗺️' };
});
const shouldShowFinishOverlay = computed(
  () =>
    !isKantoDefeatWhiteout.value &&
    !(
      isKanto2DHuntFlow.value &&
      battleStore.isSearching &&
      !battleStore.isReadyToExit &&
      !props.isRewardsWait &&
      !battleStore.state?.isTrainer &&
      !battleStore.state?.over
    )
);
</script>

<template>
  <div
    v-if="shouldShowFinishOverlay"
    class="battle-finish-overlay"
    :class="{
      'is-search-mode': battleStore.isSearching,
      'is-kanto-hunt-overlay': isKanto2DHuntFlow && (battleStore.isReadyToExit || isRewardsWait)
    }"
  >
    <div
      v-if="isKanto2DHuntFlow && (battleStore.isReadyToExit || isRewardsWait)"
      class="finish-actions-group"
    >
      <button
        id="kanto-continue-hunt-btn"
        class="continue-btn-final fight-btn"
        @click.stop="handleContinueKantoHunt"
      >
        <span class="emoji">{{ continueBtnEmoji }}</span>
        <span class="btn-text">{{ continueBtnLabel }}</span>
        <kbd v-if="!uiStore.isTouchDevice" class="finish-keycap-badge" aria-hidden="true"
          >ESPACIO</kbd
        >
      </button>
      <button
        id="kanto-stop-hunt-btn"
        class="continue-btn-final map-btn"
        @click.stop="handleStopKantoHunt"
      >
        <span class="emoji">{{ stopBtnEmoji }}</span>
        <span class="btn-text">{{ stopBtnLabel }}</span>
      </button>
    </div>
    <div v-else class="finish-actions-group">
      <button
        v-if="battleStore.isSearching && battleStore.state?.wasSearching !== false"
        id="start-encounter-btn"
        class="continue-btn-final fight-btn"
        @click.stop="battleStore.startEncounter()"
      >
        <span class="emoji">{{ encounterBtnEmoji }}</span>
        <span class="btn-text">{{ encounterBtnText }}</span>
        <kbd v-if="!uiStore.isTouchDevice" class="finish-keycap-badge" aria-hidden="true"
          >ESPACIO</kbd
        >
      </button>
      <button
        v-if="
          battleStore.isReadyToExit ||
          isRewardsWait ||
          (battleStore.isSearching &&
            battleStore.state?.wasSearching !== false &&
            battleStore.uiConfig.allowFlee)
        "
        id="exit-battle-btn"
        class="continue-btn-final map-btn"
        @click.stop="battleStore.completeBattleFlow('map')"
      >
        <span class="emoji">{{ exitButtonConfig.emoji }}</span>
        <span class="btn-text">{{ exitButtonConfig.text }}</span>
        <kbd
          v-if="!uiStore.isTouchDevice && shouldShowExitAsPrimary"
          class="finish-keycap-badge"
          aria-hidden="true"
        >
          ESPACIO
        </kbd>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.battle-finish-overlay {
  @include gpu-layer;

  position: absolute;
  z-index: var(--z-overlay);
  display: flex;
  justify-content: center;
  align-items: center;
  background: Rgb(0 0 0 / 70%);
  inset: 0;
  pointer-events: all;
  cursor: pointer;
  -webkit-will-change: transform, opacity;
  will-change: transform, opacity;

  &.is-search-mode {
    align-items: flex-end;
    padding-bottom: 20px;
  }

  &.is-kanto-hunt-overlay {
    background: Rgb(2 6 23 / 88%);
  }
}

.finish-actions-group {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-md;
  width: 100%;
  padding: 20px;
}

.continue-btn-final {
  @include btn-vicio('info', 'md', true);

  z-index: calc(var(--z-overlay) + 1);
  display: flex;
  justify-content: flex-start;
  align-items: center;
  gap: $spacing-lg;
  max-width: 300px;
  text-align: left;
  pointer-events: all;
  cursor: pointer;
  padding-left: 48px;

  &.map-btn {
    @include btn-vicio('success', 'md', true);
  }

  .emoji {
    display: flex;
    justify-content: center;
    align-items: center;
    width: 32px;
    font-size: var(--font-28);
    line-height: 1;
    will-change: transform, filter, opacity;
    filter: Drop-Shadow(0 2px 4px Rgb(0 0 0 / 30%));
    flex-shrink: 0;
  }

  .btn-text {
    display: inline-flex;
    align-items: center;
  }
}

.finish-keycap-badge {
  padding: 2px 6px;
  border: 1px solid Rgb(250 204 21 / 60%);
  border-radius: $radius-sm;
  background: Rgb(15 23 42 / 80%);
  color: var(--yellow);
  font-size: var(--font-9);
  font-weight: $font-weight-bold;
  line-height: 1;
  margin-inline-start: auto;

  @media (hover: none) and (pointer: coarse) {
    display: none;
  }
}
</style>
