import { defineStore } from 'pinia';
import * as v from 'valibot';
import { computed, ref } from 'vue';

import {
  DAILY_CHEST_REWARD_BC,
  DAILY_CHEST_REWARD_MONEY,
  DAILY_LOGIN_REWARDS,
  DAILY_STAMP_CYCLE_LENGTH
} from '@/data/quests/dailyLoginData';
import { supabase as db } from '@/logic/db/supabase';
import {
  gameBus,
  type BattleEndedPayload,
  type MinigameCompletedPayload,
  type PokemonCaughtPayload
} from '@/logic/events/gameBus';
import {
  applyEventToQuests,
  computeStreakMoneyGain,
  createDefaultDailyStampState,
  generateDailyQuests,
  getActionStreakEntry,
  getGMT3DateKey,
  getQuestTemplate,
  getRerollCost,
  pickDailyChestBreedingItem,
  rerollSingleQuest,
  resolveActionStreak,
  resolveNextStampState,
  type QuestProgressEvent
} from '@/logic/quests/dailyQuestsEngine';
import { logger } from '@/logic/utils/logger';
import { useAuthStore } from '@/stores/auth';
import { useGameStore } from '@/stores/game';
import { useInventoryStore } from '@/stores/inventory/inventory';
import { useUIStore } from '@/stores/ui';
import {
  DailyQuestsArraySchema,
  isValidDay7Choice,
  type DailyQuestEligibility,
  type DailyQuestSlot,
  type DailyStampState,
  type Day7ChoiceItemId
} from '@/types/quests/dailyQuests';

interface DailyStampRow {
  current_stamp_day?: number;
  last_stamp_date?: string | null;
  total_cycles_completed?: number;
  action_streak_days?: number;
  last_action_date?: string | null;
  first_capture_date?: string | null;
  first_win_date?: string | null;
  day7_bonus_claimed_date?: string | null;
}

interface DailyQuestsRow {
  quest_date?: string;
  quests_json?: unknown;
  rerolls_used?: number;
  chest_claimed?: boolean | number;
}

export const useQuestsStore = defineStore('quests', () => {
  const stampState = ref<DailyStampState>(createDefaultDailyStampState());
  const quests = ref<DailyQuestSlot[]>([]);
  const questDate = ref<string>(getGMT3DateKey());
  const rerollsUsed = ref(0);
  const chestClaimed = ref(false);
  const isLoaded = ref(false);

  let busBound = false;
  let inFlightPromise: Promise<void> | null = null;

  const authStore = useAuthStore();
  const gameStore = useGameStore();
  const inventoryStore = useInventoryStore();
  const uiStore = useUIStore();

  const todayKey = computed<string>(() => getGMT3DateKey());

  const nextStampDay = computed<number>(() => {
    const day = (stampState.value.currentStampDay % DAILY_STAMP_CYCLE_LENGTH) + 1;
    return day;
  });

  const canClaimDailyStamp = computed<boolean>(
    () => stampState.value.lastStampDate !== todayKey.value
  );

  const unclaimedQuestsCount = computed<number>(
    () => quests.value.filter((q) => !q.claimed && q.progress >= q.target).length
  );

  const allQuestsClaimed = computed<boolean>(
    () => quests.value.length === 3 && quests.value.every((q) => q.claimed)
  );

  const canClaimDailyChest = computed<boolean>(() => allQuestsClaimed.value && !chestClaimed.value);

  const totalPendingClaims = computed<number>(
    () =>
      (canClaimDailyStamp.value ? 1 : 0) +
      unclaimedQuestsCount.value +
      (canClaimDailyChest.value ? 1 : 0)
  );

  const currentStreakEntry = computed(() =>
    getActionStreakEntry(stampState.value.actionStreakDays)
  );

  const getEligibility = (): DailyQuestEligibility => {
    const inv = gameStore.state.inventory;
    return {
      badges: gameStore.state.badges ?? 0,
      hasArchaeologyAccess: Boolean(
        (inv?.brush ?? 0) > 0 || (inv?.brushgood ?? 0) > 0 || (inv?.brushsuper ?? 0) > 0
      )
    };
  };

  const parseQuestsJson = (raw: unknown): DailyQuestSlot[] | null => {
    try {
      const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const result = v.safeParse(DailyQuestsArraySchema, parsed);
      if (!result.success) return null;
      return result.output as DailyQuestSlot[];
    } catch {
      // Corrupt JSON falls back to regenerating today's deterministic quests
      return null;
    }
  };

  async function persistStamps(): Promise<void> {
    const userId = authStore.currentUserId;
    if (!userId) return;
    const nowIso = Temporal.Now.instant().toString();
    const { error } = await db.from('user_daily_stamps').upsert({
      user_id: userId,
      current_stamp_day: stampState.value.currentStampDay,
      last_stamp_date: stampState.value.lastStampDate,
      total_cycles_completed: stampState.value.totalCyclesCompleted,
      action_streak_days: stampState.value.actionStreakDays,
      last_action_date: stampState.value.lastActionDate,
      first_capture_date: stampState.value.firstCaptureDate,
      first_win_date: stampState.value.firstWinDate,
      day7_bonus_claimed_date: stampState.value.day7BonusClaimedDate,
      updated_at: nowIso
    });
    if (error) {
      logger.warn('QuestsStore', 'Failed to persist user_daily_stamps', { cause: error });
    }
  }

  async function persistQuests(): Promise<void> {
    const userId = authStore.currentUserId;
    if (!userId) return;
    const nowIso = Temporal.Now.instant().toString();
    const { error } = await db.from('user_daily_quests').upsert({
      user_id: userId,
      quest_date: questDate.value,
      quests_json: JSON.stringify(quests.value),
      rerolls_used: rerollsUsed.value,
      chest_claimed: chestClaimed.value,
      updated_at: nowIso
    });
    if (error) {
      logger.warn('QuestsStore', 'Failed to persist user_daily_quests', { cause: error });
    }
  }

  function ensureTodayQuests(): void {
    const today = getGMT3DateKey();
    if (questDate.value !== today || quests.value.length === 0) {
      questDate.value = today;
      quests.value = generateDailyQuests(authStore.currentUserId, today, getEligibility());
      rerollsUsed.value = 0;
      chestClaimed.value = false;
    }
  }

  function applyProgressEvent(event: QuestProgressEvent): void {
    ensureTodayQuests();
    const next = applyEventToQuests(quests.value, event);
    const changed = next.some((q, idx) => q.progress !== quests.value[idx]?.progress);
    if (changed) {
      quests.value = next;
      void persistQuests();
    }

    const today = getGMT3DateKey();
    let stampChanged = false;
    let nextStamp = stampState.value;

    if (event.kind === 'POKEMON_CAUGHT' && nextStamp.firstCaptureDate !== today) {
      nextStamp = { ...resolveActionStreak(nextStamp, today), firstCaptureDate: today };
      stampChanged = true;
    }
    if (
      event.kind === 'BATTLE_ENDED' &&
      event.result === 'win' &&
      nextStamp.firstWinDate !== today
    ) {
      nextStamp = { ...resolveActionStreak(nextStamp, today), firstWinDate: today };
      stampChanged = true;
    }

    if (stampChanged) {
      if (
        nextStamp.actionStreakDays >= DAILY_STAMP_CYCLE_LENGTH &&
        nextStamp.day7BonusClaimedDate !== today
      ) {
        inventoryStore.addItem('rarecandy', 1);
        nextStamp = { ...nextStamp, day7BonusClaimedDate: today };
        uiStore.notify('¡Bonus Racha Día 7! +1 Caramelo Raro', '🍬');
      }
      stampState.value = nextStamp;
      void persistStamps();
    }
  }

  const onPokemonCaught = (e: Event): void => {
    const detail = (e as CustomEvent<PokemonCaughtPayload>).detail;
    applyProgressEvent({ kind: 'POKEMON_CAUGHT', types: detail?.types });
  };
  const onBattleEnded = (e: Event): void => {
    const detail = (e as CustomEvent<BattleEndedPayload>).detail;
    if (!detail) return;
    applyProgressEvent({
      kind: 'BATTLE_ENDED',
      result: detail.result,
      opponentType: detail.opponentType,
      isSuperEffective: detail.isSuperEffective
    });
  };
  const onEggHatched = (): void => {
    applyProgressEvent({ kind: 'EGG_HATCHED' });
  };
  const onItemBought = (e: Event): void => {
    const detail = (e as CustomEvent<{ qty?: number }>).detail;
    applyProgressEvent({ kind: 'ITEM_BOUGHT', qty: detail?.qty ?? 1 });
  };
  const onMinigameCompleted = (e: Event): void => {
    const detail = (e as CustomEvent<MinigameCompletedPayload>).detail;
    if (!detail) return;
    applyProgressEvent({
      kind: 'MINIGAME_COMPLETED',
      minigameId: detail.minigameId,
      success: detail.success
    });
  };

  function bindBusListeners(): void {
    if (busBound) return;
    busBound = true;
    gameBus.on('POKEMON_CAUGHT', onPokemonCaught);
    gameBus.on('BATTLE_ENDED', onBattleEnded);
    gameBus.on('EGG_HATCHED', onEggHatched);
    gameBus.on('ITEM_BOUGHT', onItemBought);
    gameBus.on('MINIGAME_COMPLETED', onMinigameCompleted);
  }

  function unbindBusListeners(): void {
    if (!busBound) return;
    busBound = false;
    gameBus.off('POKEMON_CAUGHT', onPokemonCaught);
    gameBus.off('BATTLE_ENDED', onBattleEnded);
    gameBus.off('EGG_HATCHED', onEggHatched);
    gameBus.off('ITEM_BOUGHT', onItemBought);
    gameBus.off('MINIGAME_COMPLETED', onMinigameCompleted);
  }

  async function loadQuestsData(force = false): Promise<void> {
    if (isLoaded.value && !force) return;
    if (inFlightPromise && !force) return inFlightPromise;

    bindBusListeners();
    inFlightPromise = (async () => {
      const userId = authStore.currentUserId;
      const today = getGMT3DateKey();
      try {
        const [stampsRes, questsRes] = await Promise.all([
          db
            .from('user_daily_stamps')
            .select(
              'user_id, current_stamp_day, last_stamp_date, total_cycles_completed, action_streak_days, last_action_date, first_capture_date, first_win_date, day7_bonus_claimed_date'
            )
            .eq('user_id', userId)
            .maybeSingle(),
          db
            .from('user_daily_quests')
            .select('user_id, quest_date, quests_json, rerolls_used, chest_claimed')
            .eq('user_id', userId)
            .maybeSingle()
        ]);

        const sRow = stampsRes.data as DailyStampRow | null;
        if (sRow) {
          stampState.value = {
            currentStampDay: Number(sRow.current_stamp_day ?? 0),
            lastStampDate: sRow.last_stamp_date ?? null,
            totalCyclesCompleted: Number(sRow.total_cycles_completed ?? 0),
            actionStreakDays: Number(sRow.action_streak_days ?? 0),
            lastActionDate: sRow.last_action_date ?? null,
            firstCaptureDate: sRow.first_capture_date ?? null,
            firstWinDate: sRow.first_win_date ?? null,
            day7BonusClaimedDate: sRow.day7_bonus_claimed_date ?? null
          };
        }

        const qRow = questsRes.data as DailyQuestsRow | null;
        const parsedQuests = qRow?.quest_date === today ? parseQuestsJson(qRow.quests_json) : null;
        if (qRow && qRow.quest_date === today && parsedQuests && parsedQuests.length === 3) {
          questDate.value = today;
          quests.value = parsedQuests;
          rerollsUsed.value = Number(qRow.rerolls_used ?? 0);
          chestClaimed.value = Boolean(qRow.chest_claimed);
        } else {
          questDate.value = today;
          quests.value = generateDailyQuests(userId, today, getEligibility());
          rerollsUsed.value = 0;
          chestClaimed.value = false;
          await persistQuests();
        }
        isLoaded.value = true;
      } catch (e: unknown) {
        logger.warn('QuestsStore', `Failed loading daily quests: ${(e as Error).message}`);
        ensureTodayQuests();
      } finally {
        inFlightPromise = null;
      }
    })();

    return inFlightPromise;
  }

  async function claimDailyStamp(day7Choice?: Day7ChoiceItemId): Promise<boolean> {
    const today = getGMT3DateKey();
    if (stampState.value.lastStampDate === today) {
      uiStore.notify('Ya reclamaste el sello de hoy.', 'ℹ️');
      return false;
    }

    const dayNumber = (stampState.value.currentStampDay % DAILY_STAMP_CYCLE_LENGTH) + 1;
    const reward = DAILY_LOGIN_REWARDS[dayNumber - 1];
    if (!reward) return false;

    const grantedItemId = reward.isPlayerChoice
      ? day7Choice && isValidDay7Choice(day7Choice)
        ? day7Choice
        : 'naturepatch'
      : reward.itemId;

    stampState.value = resolveNextStampState(stampState.value, today);
    gameStore.state.money = (gameStore.state.money ?? 0) + reward.money;
    gameStore.state.battleCoins = (gameStore.state.battleCoins ?? 0) + reward.battleCoins;
    if (grantedItemId && reward.itemQty > 0) {
      inventoryStore.addItem(grantedItemId, reward.itemQty);
    }

    gameBus.emit('PLAY_SOUND', 'levelUp');
    uiStore.notify(`¡Sello Día ${dayNumber} reclamado! +₽${reward.money.toLocaleString()}`, '📅');
    await Promise.all([persistStamps(), gameStore.save(false, true, true)]);
    return true;
  }

  async function claimQuest(slotIndex: number): Promise<boolean> {
    const slot = quests.value[slotIndex];
    if (!slot || slot.claimed || slot.progress < slot.target) return false;

    const tpl = getQuestTemplate(slot);
    quests.value = quests.value.map((q, idx) => (idx === slotIndex ? { ...q, claimed: true } : q));
    gameStore.state.money = (gameStore.state.money ?? 0) + tpl.money;
    gameStore.state.battleCoins = (gameStore.state.battleCoins ?? 0) + tpl.battleCoins;

    gameBus.emit('PLAY_SOUND', 'money');
    uiStore.notify(
      `¡Misión completada! +₽${tpl.money.toLocaleString()} y +${tpl.battleCoins} BC`,
      '🎁'
    );
    await Promise.all([persistQuests(), gameStore.save(false, true, true)]);
    return true;
  }

  async function rerollQuest(slotIndex: number): Promise<boolean> {
    const slot = quests.value[slotIndex];
    if (!slot || slot.claimed || slot.progress >= slot.target) return false;

    const cost = getRerollCost(rerollsUsed.value);
    if (cost === null) {
      uiStore.notify('Alcanzaste el límite de 3 re-sorteos hoy.', '⚠️');
      return false;
    }
    if ((gameStore.state.money ?? 0) < cost) {
      uiStore.notify(`Necesitás ₽${cost.toLocaleString()} para re-sortear.`, '💰');
      return false;
    }

    gameStore.state.money = (gameStore.state.money ?? 0) - cost;
    const nextCount = rerollsUsed.value + 1;
    rerollsUsed.value = nextCount;
    quests.value = rerollSingleQuest(
      quests.value,
      slotIndex,
      authStore.currentUserId,
      getGMT3DateKey(),
      getEligibility(),
      nextCount
    );
    uiStore.notify(
      cost === 0
        ? '¡Misión re-sorteada gratis!'
        : `¡Misión re-sorteada por ₽${cost.toLocaleString()}!`,
      '🎲'
    );
    await Promise.all([persistQuests(), gameStore.save(false, true, true)]);
    return true;
  }

  async function claimDailyChest(): Promise<boolean> {
    if (!canClaimDailyChest.value) return false;
    chestClaimed.value = true;
    const breedingItem = pickDailyChestBreedingItem(authStore.currentUserId, getGMT3DateKey());

    gameStore.state.money = (gameStore.state.money ?? 0) + DAILY_CHEST_REWARD_MONEY;
    gameStore.state.battleCoins = (gameStore.state.battleCoins ?? 0) + DAILY_CHEST_REWARD_BC;
    inventoryStore.addItem(breedingItem, 1);

    gameBus.emit('PLAY_SOUND', 'levelUp');
    uiStore.notify(
      `¡Cofre Diario! +₽${DAILY_CHEST_REWARD_MONEY.toLocaleString()}, +${DAILY_CHEST_REWARD_BC} BC y +1 objeto de crianza`,
      '🧰'
    );
    await Promise.all([persistQuests(), gameStore.save(false, true, true)]);
    return true;
  }

  function peekDailyStreakExpMultiplier(isCapture: boolean): number {
    const today = getGMT3DateKey();
    const eligible = isCapture
      ? stampState.value.firstCaptureDate !== today
      : stampState.value.firstWinDate !== today;
    return eligible ? currentStreakEntry.value.expMult : 1;
  }

  function peekDailyStreakMoneyMultiplier(baseMoney: number, isWild: boolean): number {
    const today = getGMT3DateKey();
    if (isWild || baseMoney <= 0 || stampState.value.firstWinDate === today) return baseMoney;
    return computeStreakMoneyGain(baseMoney, stampState.value.actionStreakDays, isWild);
  }

  return {
    stampState,
    quests,
    questDate,
    todayKey,
    rerollsUsed,
    chestClaimed,
    isLoaded,
    nextStampDay,
    canClaimDailyStamp,
    unclaimedQuestsCount,
    allQuestsClaimed,
    canClaimDailyChest,
    totalPendingClaims,
    currentStreakEntry,
    loadQuestsData,
    claimDailyStamp,
    claimQuest,
    rerollQuest,
    claimDailyChest,
    applyProgressEvent,
    peekDailyStreakExpMultiplier,
    peekDailyStreakMoneyMultiplier,
    unbindBusListeners
  };
});
