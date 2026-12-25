import { translateType, type PokemonType } from '@/data/battle/types';
import {
  ACTION_STREAK_TABLE,
  DAILY_QUEST_POOL,
  DAILY_QUEST_TEMPLATES_BY_ID,
  DAILY_STAMP_CYCLE_LENGTH,
  FREE_REROLLS_PER_DAY,
  KANTO_ABUNDANT_CATCH_TYPES,
  MAX_DAILY_REROLLS,
  PAID_REROLL_COST_MONEY
} from '@/data/quests/dailyLoginData';
import { hashString, mulberry32 } from '@/logic/utils/math';
import { GAME_TIMEZONE, getGMT3Date } from '@/logic/utils/timeUtils';
import {
  DAILY_CHEST_BREEDING_POOL,
  DAILY_QUEST_CATEGORIES,
  type DailyChestBreedingItemId,
  type DailyQuestCategory,
  type DailyQuestEligibility,
  type DailyQuestSlot,
  type DailyQuestTemplate,
  type DailyStampState
} from '@/types/quests/dailyQuests';

export interface QuestProgressEvent {
  readonly kind:
    | 'POKEMON_CAUGHT'
    | 'BATTLE_ENDED'
    | 'EGG_HATCHED'
    | 'ITEM_BOUGHT'
    | 'MINIGAME_COMPLETED';
  readonly result?: 'win' | 'loss';
  readonly opponentType?: string;
  readonly isSuperEffective?: boolean;
  readonly types?: readonly PokemonType[];
  readonly qty?: number;
  readonly minigameId?: string;
  readonly success?: boolean;
}

export function formatDailyQuestDescription(slot: DailyQuestSlot): string {
  const tpl = getQuestTemplate(slot);
  if (slot.targetType) {
    return `${tpl.description} (Tipo: ${translateType(slot.targetType)})`;
  }
  return tpl.description;
}

export function createDefaultDailyStampState(): DailyStampState {
  return {
    currentStampDay: 0,
    lastStampDate: null,
    totalCyclesCompleted: 0,
    actionStreakDays: 0,
    lastActionDate: null,
    firstCaptureDate: null,
    firstWinDate: null,
    day7BonusClaimedDate: null
  };
}

export function getGMT3DateKey(instant?: Temporal.Instant): string {
  const zdt = instant ? instant.toZonedDateTimeISO(GAME_TIMEZONE) : getGMT3Date();
  return zdt.toPlainDate().toString();
}

export function computeDaysBetweenGMT3(prevDateKey: string, currentDateKey: string): number {
  const prev = Temporal.PlainDate.from(prevDateKey);
  const curr = Temporal.PlainDate.from(currentDateKey);
  return prev.until(curr, { largestUnit: 'days' }).days;
}

/**
 * Advances the friendly 7-day Daily Login Stamp card.
 * Missing days NEVER resets `currentStampDay`; only completing Day 7 cycles back to 0.
 */
export function resolveNextStampState(state: DailyStampState, todayKey: string): DailyStampState {
  if (state.lastStampDate === todayKey) {
    return state;
  }
  const claimedDay = state.currentStampDay + 1;
  const completedCycle = claimedDay >= DAILY_STAMP_CYCLE_LENGTH;
  return {
    ...state,
    currentStampDay: completedCycle ? 0 : claimedDay,
    lastStampDate: todayKey,
    totalCyclesCompleted: completedCycle
      ? state.totalCyclesCompleted + 1
      : state.totalCyclesCompleted
  };
}

/**
 * Advances the strict 7-day Action Streak (First Capture / First Win).
 * Missing more than 1 GMT-3 calendar day resets `actionStreakDays` back to 1.
 */
export function resolveActionStreak(state: DailyStampState, todayKey: string): DailyStampState {
  if (!state.lastActionDate) {
    return { ...state, actionStreakDays: 1, lastActionDate: todayKey };
  }
  const diff = computeDaysBetweenGMT3(state.lastActionDate, todayKey);
  if (diff <= 0) {
    return state;
  }
  if (diff === 1) {
    return { ...state, actionStreakDays: state.actionStreakDays + 1, lastActionDate: todayKey };
  }
  return { ...state, actionStreakDays: 1, lastActionDate: todayKey };
}

export function getActionStreakEntry(streakDays: number): (typeof ACTION_STREAK_TABLE)[number] {
  const clampedDay = Math.max(1, Math.min(DAILY_STAMP_CYCLE_LENGTH, Math.floor(streakDays || 1)));
  return ACTION_STREAK_TABLE[clampedDay - 1] ?? ACTION_STREAK_TABLE[0]!;
}

/**
 * Computes the Daily Streak money multiplier respecting Plan 06 (`0 ₽` on wild battles).
 */
export function computeStreakMoneyGain(
  baseMoney: number,
  streakDays: number,
  isWild: boolean
): number {
  if (isWild || baseMoney <= 0) return 0;
  const entry = getActionStreakEntry(streakDays);
  return Math.round(baseMoney * entry.moneyMult);
}

export function getRerollCost(rerollsUsedToday: number): number | null {
  if (rerollsUsedToday >= MAX_DAILY_REROLLS) return null;
  return rerollsUsedToday < FREE_REROLLS_PER_DAY ? 0 : PAID_REROLL_COST_MONEY;
}

function getEligibleTemplatesForCategory(
  category: DailyQuestCategory,
  eligibility: DailyQuestEligibility
): DailyQuestTemplate[] {
  return DAILY_QUEST_POOL.filter((t) => {
    if (t.category !== category) return false;
    if (t.requiresMinBadges !== undefined && eligibility.badges < t.requiresMinBadges) {
      return false;
    }
    if (t.requiresArchaeology && !eligibility.hasArchaeologyAccess) {
      return false;
    }
    return true;
  });
}

function buildQuestSlot(template: DailyQuestTemplate, rng: () => number): DailyQuestSlot {
  const targetType = template.usesTargetType
    ? KANTO_ABUNDANT_CATCH_TYPES[Math.floor(rng() * KANTO_ABUNDANT_CATCH_TYPES.length)]
    : undefined;
  return {
    templateId: template.id,
    category: template.category,
    ...(targetType ? { targetType } : {}),
    progress: 0,
    target: template.target,
    claimed: false
  };
}

export function generateDailyQuests(
  userId: string,
  todayKey: string,
  eligibility: DailyQuestEligibility,
  rerollSeed = 0
): DailyQuestSlot[] {
  const rng = mulberry32(hashString(`${userId}:${todayKey}:${rerollSeed}`));
  return DAILY_QUEST_CATEGORIES.map((category) => {
    const pool = getEligibleTemplatesForCategory(category, eligibility);
    const picked = pool[Math.floor(rng() * pool.length)] ?? pool[0]!;
    return buildQuestSlot(picked, rng);
  });
}

export function rerollSingleQuest(
  quests: readonly DailyQuestSlot[],
  slotIndex: number,
  userId: string,
  todayKey: string,
  eligibility: DailyQuestEligibility,
  nextRerollCount: number
): DailyQuestSlot[] {
  const current = quests[slotIndex];
  if (!current || current.claimed || current.progress >= current.target) {
    return quests.slice();
  }
  const pool = getEligibleTemplatesForCategory(current.category, eligibility);
  const alternatives = pool.filter((t) => t.id !== current.templateId);
  const candidates = alternatives.length > 0 ? alternatives : pool;
  const rng = mulberry32(
    hashString(`${userId}:${todayKey}:reroll:${slotIndex}:${nextRerollCount}`)
  );
  const picked = candidates[Math.floor(rng() * candidates.length)] ?? candidates[0]!;
  const nextSlot = buildQuestSlot(picked, rng);
  return quests.map((q, idx) => (idx === slotIndex ? nextSlot : q));
}

export function pickDailyChestBreedingItem(
  userId: string,
  todayKey: string
): DailyChestBreedingItemId {
  const rng = mulberry32(hashString(`${userId}:${todayKey}:chest`));
  return (
    DAILY_CHEST_BREEDING_POOL[Math.floor(rng() * DAILY_CHEST_BREEDING_POOL.length)] ?? 'everstone'
  );
}

function getDeltaForQuest(slot: DailyQuestSlot, event: QuestProgressEvent): number {
  switch (slot.templateId) {
    case 'win_battles_3':
      return event.kind === 'BATTLE_ENDED' && event.result === 'win' ? 1 : 0;
    case 'win_supereffective_3':
      return event.kind === 'BATTLE_ENDED' && event.result === 'win' && event.isSuperEffective
        ? 1
        : 0;
    case 'win_trainer_1':
      return event.kind === 'BATTLE_ENDED' &&
        event.result === 'win' &&
        event.opponentType !== undefined &&
        event.opponentType !== 'wild'
        ? 1
        : 0;
    case 'catch_pokemon_3':
      return event.kind === 'POKEMON_CAUGHT' ? 1 : 0;
    case 'catch_typed_2':
      return event.kind === 'POKEMON_CAUGHT' &&
        slot.targetType !== undefined &&
        Boolean(event.types?.includes(slot.targetType))
        ? 1
        : 0;
    case 'hatch_egg_1':
      return event.kind === 'EGG_HATCHED' ? 1 : 0;
    case 'play_fishing_2':
      return event.kind === 'MINIGAME_COMPLETED' && event.minigameId === 'fishing' && event.success
        ? 1
        : 0;
    case 'play_archaeology_1':
      return event.kind === 'MINIGAME_COMPLETED' &&
        event.minigameId === 'archaeology' &&
        event.success
        ? 1
        : 0;
    case 'buy_shop_items_3':
      return event.kind === 'ITEM_BOUGHT' ? Math.max(1, event.qty ?? 1) : 0;
  }
}

export function applyEventToQuests(
  quests: readonly DailyQuestSlot[],
  event: QuestProgressEvent
): DailyQuestSlot[] {
  return quests.map((slot) => {
    if (slot.claimed || slot.progress >= slot.target) return slot;
    const delta = getDeltaForQuest(slot, event);
    if (delta <= 0) return slot;
    return {
      ...slot,
      progress: Math.min(slot.target, slot.progress + delta)
    };
  });
}

export function getQuestTemplate(slot: DailyQuestSlot): DailyQuestTemplate {
  return DAILY_QUEST_TEMPLATES_BY_ID[slot.templateId];
}
