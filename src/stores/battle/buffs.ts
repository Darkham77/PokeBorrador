import { gsap } from 'gsap';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import { isItemId, BUFF_FIELDS, type ItemId } from '@/data/inventory/items';
import { getServerTime, getServerInstant, getGMT3Date } from '@/logic/utils/timeUtils';
import { useEventStore } from '@/stores/events.ts';
import { useGameStore } from '@/stores/game.ts';
import type { GatheringToolTier } from '@/types/pokemon/encounters';
import type { GameState } from '@/types/system/game';

import {
  buildActiveEventBuffs,
  buildActivePlayerItemBuffs,
  type ActiveBuffItem
} from './buffsHelper.ts';

export { type ActiveBuffItem };

const BUFF_TICK_INTERVAL_SEC = 1;
const BUFF_AUTOSAVE_INTERVAL_SECS = 30;

function decrementActiveBuffs(s: GameState): boolean {
  let changed = false;

  for (const k of BUFF_FIELDS) {
    if (s[k] > 0) {
      s[k]--;
      changed = true;
    }
  }

  if (s.fishingRodSecs <= 0 && s.fishingRodType !== null) {
    s.fishingRodType = null;
    changed = true;
  }
  if (s.pickaxeSecs <= 0 && s.pickaxeType !== null) {
    s.pickaxeType = null;
    changed = true;
  }
  if (s.brushSecs <= 0 && s.brushType !== null) {
    s.brushType = null;
    changed = true;
  }
  if (s.incenseSecs <= 0 && s.incenseType !== null) {
    s.incenseType = null;
    changed = true;
  }

  return changed;
}

function shouldAutoSaveBuffTimers(s: GameState): boolean {
  return BUFF_FIELDS.some((k) => s[k] > 0 && s[k] % BUFF_AUTOSAVE_INTERVAL_SECS === 0);
}

const CUMULATIVE_BUFF_NAMES = [
  'repel',
  'shiny',
  'amulet',
  'lucky-egg',
  'safari',
  'cerulean',
  'articuno',
  'mewtwo'
] as const;

export type CumulativeBuffName = (typeof CUMULATIVE_BUFF_NAMES)[number];

type StateCumulativeBuffField =
  | 'repelSecs'
  | 'shinyBoostSecs'
  | 'amuletCoinSecs'
  | 'luckyEggSecs'
  | 'safariTicketSecs'
  | 'ceruleanTicketSecs'
  | 'articunoTicketSecs'
  | 'mewtwoTicketSecs';

const CUMULATIVE_BUFF_FIELDS: Readonly<Record<CumulativeBuffName, StateCumulativeBuffField>> = {
  repel: 'repelSecs',
  shiny: 'shinyBoostSecs',
  amulet: 'amuletCoinSecs',
  'lucky-egg': 'luckyEggSecs',
  safari: 'safariTicketSecs',
  cerulean: 'ceruleanTicketSecs',
  articuno: 'articunoTicketSecs',
  mewtwo: 'mewtwoTicketSecs'
};

function applyCumulativeBuff(s: GameState, buffName: string, seconds: number): boolean {
  const field = CUMULATIVE_BUFF_FIELDS[buffName as CumulativeBuffName];
  if (field) {
    s[field] = (s[field] || 0) + seconds;
    return true;
  }
  return false;
}

function applyToolBuff(
  s: GameState,
  buffName: string,
  seconds: number,
  extraData: string | null
): boolean {
  const tier = (extraData as GatheringToolTier | null) || 'standard';
  if (buffName === 'fishing-rod') {
    s.fishingRodSecs = seconds;
    s.fishingRodType = tier;
    return true;
  }
  if (buffName === 'pickaxe') {
    s.pickaxeSecs = seconds;
    s.pickaxeType = tier;
    s.brushSecs = 0;
    s.brushType = null;
    return true;
  }
  if (buffName === 'brush') {
    s.brushSecs = seconds;
    s.brushType = tier;
    s.pickaxeSecs = 0;
    s.pickaxeType = null;
    return true;
  }
  return false;
}

function applySpecialBuff(
  s: GameState,
  buffName: string,
  seconds: number,
  extraData: string | null
): void {
  if (buffName === 'iv-scanner') {
    s.ivScannerSecs = seconds;
  } else if (buffName === 'incense') {
    s.incenseSecs = (s.incenseSecs || 0) + seconds;
    if (extraData) s.incenseType = isItemId(extraData) ? extraData : null;
  }
}

export const useBuffsStore = defineStore('buffs', () => {
  const gameStore = useGameStore();
  const eventStore = useEventStore();

  const currentTick = ref(0);
  let tickInterval: gsap.core.Tween | null = null;

  function initTick(): void {
    if (tickInterval) tickInterval.kill();

    const tick = (): void => {
      currentTick.value++;
      // Pause timers if player is in an active battle
      if (gameStore.state.battle && !gameStore.state.battle.over) {
        tickInterval = gsap.delayedCall(BUFF_TICK_INTERVAL_SEC, tick);
        return;
      }

      const s = gameStore.state;
      const changed = decrementActiveBuffs(s);

      if (changed && shouldAutoSaveBuffTimers(s)) {
        gameStore.scheduleSave();
      }

      tickInterval = gsap.delayedCall(BUFF_TICK_INTERVAL_SEC, tick);
    };

    tickInterval = gsap.delayedCall(BUFF_TICK_INTERVAL_SEC, tick);
  }

  function addBuff(
    buffName: string,
    seconds: number,
    extraData: ItemId | GatheringToolTier | null = null
  ): void {
    const s = gameStore.state;
    if (
      !applyCumulativeBuff(s, buffName, seconds) &&
      !applyToolBuff(s, buffName, seconds, extraData)
    ) {
      applySpecialBuff(s, buffName, seconds, extraData);
    }
    gameStore.scheduleSave();
  }

  const activeBuffs = computed<ActiveBuffItem[]>(() => {
    if (currentTick.value < 0) return [];
    const nowMs = getServerTime();
    const nowInstant = getServerInstant();
    const zdt = getGMT3Date();

    const eventBuffs = buildActiveEventBuffs(eventStore.activeEvents, nowMs, nowInstant, zdt);
    const itemBuffs = buildActivePlayerItemBuffs(gameStore.state);

    return [...eventBuffs, ...itemBuffs];
  });

  return { initTick, addBuff, activeBuffs };
});
