import { defineStore } from 'pinia';
import * as v from 'valibot';
import { computed, ref } from 'vue';

import type { ItemId } from '@/data/inventory/items';
import {
  DAILY_CHEST_REWARD_BC,
  DAILY_CHEST_REWARD_MONEY,
  DAILY_STAMP_CYCLE_LENGTH
} from '@/data/quests/dailyLoginData';
import { getOwnedFishingRods } from '@/logic/adventure/fishingRodHelpers';
import { setLatestCommittedSaveId } from '@/logic/auth/saveService';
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
  type QuestProgressEvent
} from '@/logic/quests/dailyQuestsEngine';
import { logger } from '@/logic/utils/logger';
import { getServerInstant } from '@/logic/utils/timeUtils';
import { useAuthStore } from '@/stores/auth';
import { useGameStore } from '@/stores/game';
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

interface DailyRpcResponse {
  ok?: boolean;
  error?: string;
  updated?: boolean;
  day?: number;
  total_cycles_completed?: number;
  last_stamp_date?: string;
  action_streak_days?: number;
  bonus_item?: string | null;
  quests?: unknown;
  rerolls_used?: number;
  cost?: number;
  item_id?: string;
  money?: number;
  battleCoins?: number;
  inventory?: Partial<Record<ItemId, number>>;
  last_save_id?: string;
}

export const useQuestsStore = defineStore('quests', () => {
  const stampState = ref<DailyStampState>(createDefaultDailyStampState());
  const quests = ref<DailyQuestSlot[]>([]);
  const questDate = ref<string>(getGMT3DateKey(getServerInstant()));
  const todayKey = ref<string>(getGMT3DateKey(getServerInstant()));
  const rerollsUsed = ref(0);
  const chestClaimed = ref(false);
  const isLoaded = ref(false);

  let busBound = false;
  let loadedUserId: string | null = null;
  let inFlightPromise: Promise<void> | null = null;

  const authStore = useAuthStore();
  const gameStore = useGameStore();
  const uiStore = useUIStore();

  const nextStampDay = computed<number>(
    () => (stampState.value.currentStampDay % DAILY_STAMP_CYCLE_LENGTH) + 1
  );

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
        (inv?.brush ?? 0) > 0 ||
        (inv?.brushgood ?? 0) > 0 ||
        (inv?.brushsuper ?? 0) > 0 ||
        (gameStore.state.brushSecs ?? 0) > 0
      ),
      hasFishingRodAccess: getOwnedFishingRods(gameStore.state.kantoProgress).length > 0
    };
  };

  const parseQuestsJson = (raw: unknown): DailyQuestSlot[] | null => {
    try {
      const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const result = v.safeParse(DailyQuestsArraySchema, parsed);
      if (!result.success) return null;
      return result.output as DailyQuestSlot[];
    } catch {
      return null;
    }
  };

  function applyEconomyPatch(res: DailyRpcResponse): void {
    if (typeof res.money === 'number') gameStore.state.money = res.money;
    if (typeof res.battleCoins === 'number') gameStore.state.battleCoins = res.battleCoins;
    if (res.inventory) gameStore.state.inventory = { ...res.inventory };
    if (res.last_save_id) setLatestCommittedSaveId(res.last_save_id);
  }

  async function persistQuests(): Promise<void> {
    const userId = authStore.currentUserId;
    if (!userId) return;
    const nowIso = getServerInstant().toString();
    const { error } = await db.from('user_daily_quests').upsert({
      user_id: userId,
      quest_date: questDate.value,
      quests_json: quests.value,
      rerolls_used: rerollsUsed.value,
      chest_claimed: chestClaimed.value,
      updated_at: nowIso
    });
    if (error) {
      logger.warn('QuestsStore', 'Failed to persist user_daily_quests', { cause: error });
    }
  }

  function ensureTodayQuests(): void {
    const today = getGMT3DateKey(getServerInstant());
    todayKey.value = today;
    if (questDate.value !== today || quests.value.length === 0) {
      questDate.value = today;
      quests.value = generateDailyQuests(authStore.currentUserId, today, getEligibility());
      rerollsUsed.value = 0;
      chestClaimed.value = false;
    }
  }

  let sessionEpoch = 0;

  async function recordStreakActionRpc(
    action: 'record_capture' | 'record_win',
    expectedUserId: string,
    expectedEpoch: number
  ): Promise<void> {
    if (
      sessionEpoch !== expectedEpoch ||
      !expectedUserId ||
      authStore.currentUserId !== expectedUserId ||
      loadedUserId !== expectedUserId
    ) {
      return;
    }
    const today = getGMT3DateKey(getServerInstant());
    const { data, error } = await db.rpc('daily_rewards_action', { p_action: action });
    if (error) {
      logger.warn('QuestsStore', `${action} RPC failed`, { cause: error });
      return;
    }
    if (
      sessionEpoch !== expectedEpoch ||
      !authStore.currentUserId ||
      authStore.currentUserId !== expectedUserId ||
      loadedUserId !== expectedUserId
    ) {
      return;
    }
    const res = data as DailyRpcResponse | null;
    if (!res?.ok || !res.updated) return;

    applyEconomyPatch(res);
    stampState.value = {
      ...stampState.value,
      actionStreakDays: Number(res.action_streak_days ?? stampState.value.actionStreakDays),
      lastActionDate: today,
      firstCaptureDate: action === 'record_capture' ? today : stampState.value.firstCaptureDate,
      firstWinDate: action === 'record_win' ? today : stampState.value.firstWinDate,
      day7BonusClaimedDate: res.bonus_item ? today : stampState.value.day7BonusClaimedDate
    };
    if (res.bonus_item) {
      uiStore.notify('¡Bonus Racha Día 7! +1 Caramelo Raro', '🍬');
    }
  }

  let streakQueue: Promise<void> = Promise.resolve();

  function applyProgressEvent(event: QuestProgressEvent): void {
    ensureTodayQuests();
    const next = applyEventToQuests(quests.value, event);
    const changed = next.some((q, idx) => q.progress !== quests.value[idx]?.progress);
    if (changed) {
      quests.value = next;
      void persistQuests();
    }

    const today = todayKey.value;
    const enqueuedUserId = authStore.currentUserId;
    const enqueuedEpoch = sessionEpoch;
    if (!enqueuedUserId) return;
    if (event.kind === 'POKEMON_CAUGHT' && stampState.value.firstCaptureDate !== today) {
      streakQueue = streakQueue
        .then(() => recordStreakActionRpc('record_capture', enqueuedUserId, enqueuedEpoch))
        .catch((err) => logger.warn('QuestsStore', 'record_capture streak failed', err));
    }
    if (
      event.kind === 'BATTLE_ENDED' &&
      event.result === 'win' &&
      stampState.value.firstWinDate !== today
    ) {
      streakQueue = streakQueue
        .then(() => recordStreakActionRpc('record_win', enqueuedUserId, enqueuedEpoch))
        .catch((err) => logger.warn('QuestsStore', 'record_win streak failed', err));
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
  const onCycleTick = (): void => {
    const nextDay = getGMT3DateKey(getServerInstant());
    if (nextDay !== todayKey.value) {
      todayKey.value = nextDay;
      void loadQuestsData(true);
    }
  };

  function bindBusListeners(): void {
    if (busBound) return;
    busBound = true;
    gameBus.on('POKEMON_CAUGHT', onPokemonCaught);
    gameBus.on('BATTLE_ENDED', onBattleEnded);
    gameBus.on('EGG_HATCHED', onEggHatched);
    gameBus.on('ITEM_BOUGHT', onItemBought);
    gameBus.on('MINIGAME_COMPLETED', onMinigameCompleted);
    gameBus.on('GAME_CYCLE_TICK', onCycleTick);
    gameBus.on('AUTH_LOGOUT', resetAndUnbind);
  }

  function unbindBusListeners(): void {
    if (!busBound) return;
    busBound = false;
    gameBus.off('POKEMON_CAUGHT', onPokemonCaught);
    gameBus.off('BATTLE_ENDED', onBattleEnded);
    gameBus.off('EGG_HATCHED', onEggHatched);
    gameBus.off('ITEM_BOUGHT', onItemBought);
    gameBus.off('MINIGAME_COMPLETED', onMinigameCompleted);
    gameBus.off('GAME_CYCLE_TICK', onCycleTick);
    gameBus.off('AUTH_LOGOUT', resetAndUnbind);
  }

  function resetAndUnbind(): void {
    sessionEpoch += 1;
    unbindBusListeners();
    stampState.value = createDefaultDailyStampState();
    quests.value = [];
    rerollsUsed.value = 0;
    chestClaimed.value = false;
    isLoaded.value = false;
    loadedUserId = null;
    inFlightPromise = null;
  }

  async function loadQuestsData(force = false): Promise<void> {
    const userId = authStore.currentUserId;
    if (!userId) return;
    if (isLoaded.value && !force && loadedUserId === userId) return;
    if (inFlightPromise && !force && loadedUserId === userId) return inFlightPromise;

    bindBusListeners();
    loadedUserId = userId;
    const expectedEpoch = sessionEpoch;
    let currentPromise: Promise<void> | null = null;
    currentPromise = (async () => {
      const today = getGMT3DateKey(getServerInstant());
      todayKey.value = today;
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

        if (
          sessionEpoch !== expectedEpoch ||
          authStore.currentUserId !== userId ||
          loadedUserId !== userId
        ) {
          return;
        }
        if (stampsRes.error || questsRes.error) {
          logger.warn('QuestsStore', 'Skipping overwrite due to DB error loading dailies', {
            stampsError: stampsRes.error,
            questsError: questsRes.error
          });
          return;
        }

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
          if (
            sessionEpoch !== expectedEpoch ||
            authStore.currentUserId !== userId ||
            loadedUserId !== userId
          ) {
            return;
          }
        }
        isLoaded.value = true;
      } catch (e: unknown) {
        logger.warn('QuestsStore', `Failed loading daily quests: ${(e as Error).message}`);
      } finally {
        if (inFlightPromise === currentPromise) {
          inFlightPromise = null;
        }
      }
    })();

    inFlightPromise = currentPromise;
    return currentPromise;
  }

  async function claimDailyStamp(day7Choice?: Day7ChoiceItemId): Promise<boolean> {
    const expectedEpoch = sessionEpoch;
    const expectedUserId = authStore.currentUserId;
    if (!expectedUserId) return false;
    const choice = day7Choice && isValidDay7Choice(day7Choice) ? day7Choice : 'naturepatch';
    const { data, error } = await db.rpc('daily_rewards_action', {
      p_action: 'claim_stamp',
      p_choice: choice
    });
    if (sessionEpoch !== expectedEpoch || authStore.currentUserId !== expectedUserId) return false;
    const res = data as DailyRpcResponse | null;
    if (error || !res?.ok) {
      uiStore.notify(res?.error || 'No se pudo reclamar el sello diario.', 'ℹ️');
      return false;
    }

    applyEconomyPatch(res);
    const claimedDay = Number(res.day ?? nextStampDay.value);
    stampState.value = {
      ...stampState.value,
      currentStampDay: claimedDay,
      lastStampDate: res.last_stamp_date ?? todayKey.value,
      totalCyclesCompleted: Number(
        res.total_cycles_completed ?? stampState.value.totalCyclesCompleted
      )
    };
    gameBus.emit('PLAY_SOUND', 'levelUp');
    uiStore.notify(`¡Sello Día ${claimedDay} reclamado!`, '📅');
    return true;
  }

  async function claimQuest(slotIndex: number): Promise<boolean> {
    const expectedEpoch = sessionEpoch;
    const expectedUserId = authStore.currentUserId;
    const slot = quests.value[slotIndex];
    if (!expectedUserId || !slot || slot.claimed || slot.progress < slot.target) return false;

    const { data, error } = await db.rpc('daily_rewards_action', {
      p_action: 'claim_quest',
      p_slot_index: slotIndex
    });
    if (sessionEpoch !== expectedEpoch || authStore.currentUserId !== expectedUserId) return false;
    const res = data as DailyRpcResponse | null;
    if (error || !res?.ok) {
      uiStore.notify(res?.error || 'No se pudo reclamar la misión.', '⚠️');
      return false;
    }

    applyEconomyPatch(res);
    const parsed = parseQuestsJson(res.quests);
    if (parsed) quests.value = parsed;
    const tpl = getQuestTemplate(slot);
    gameBus.emit('PLAY_SOUND', 'money');
    uiStore.notify(
      `¡Misión completada! +₽${tpl.money.toLocaleString()} y +${tpl.battleCoins} BC`,
      '🎁'
    );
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

    const expectedEpoch = sessionEpoch;
    const expectedUserId = authStore.currentUserId;
    if (!expectedUserId) return false;
    const { data, error } = await db.rpc('daily_rewards_action', {
      p_action: 'reroll_quest',
      p_slot_index: slotIndex
    });
    if (sessionEpoch !== expectedEpoch || authStore.currentUserId !== expectedUserId) return false;
    const res = data as DailyRpcResponse | null;
    if (error || !res?.ok) {
      uiStore.notify(res?.error || 'No se pudo re-sortear la misión.', '⚠️');
      return false;
    }

    applyEconomyPatch(res);
    const parsed = parseQuestsJson(res.quests);
    if (parsed) quests.value = parsed;
    rerollsUsed.value = Number(res.rerolls_used ?? rerollsUsed.value + 1);
    uiStore.notify(
      Number(res.cost ?? cost) === 0
        ? '¡Misión re-sorteada gratis!'
        : `¡Misión re-sorteada por ₽${Number(res.cost ?? cost).toLocaleString()}!`,
      '🎲'
    );
    return true;
  }

  async function claimDailyChest(): Promise<boolean> {
    const expectedEpoch = sessionEpoch;
    const expectedUserId = authStore.currentUserId;
    if (!expectedUserId || !canClaimDailyChest.value) return false;
    const { data, error } = await db.rpc('daily_rewards_action', {
      p_action: 'claim_chest'
    });
    if (sessionEpoch !== expectedEpoch || authStore.currentUserId !== expectedUserId) return false;
    const res = data as DailyRpcResponse | null;
    if (error || !res?.ok) {
      uiStore.notify(res?.error || 'No se pudo abrir el Cofre Diario.', '⚠️');
      return false;
    }

    chestClaimed.value = true;
    applyEconomyPatch(res);
    gameBus.emit('PLAY_SOUND', 'levelUp');
    uiStore.notify(
      `¡Cofre Diario! +₽${DAILY_CHEST_REWARD_MONEY.toLocaleString()}, +${DAILY_CHEST_REWARD_BC} BC y +1 objeto de crianza`,
      '🧰'
    );
    return true;
  }

  function peekDailyStreakExpMultiplier(isCapture: boolean): number {
    const today = todayKey.value;
    const eligible = isCapture
      ? stampState.value.firstCaptureDate !== today
      : stampState.value.firstWinDate !== today;
    return eligible ? currentStreakEntry.value.expMult : 1;
  }

  function peekDailyStreakMoneyMultiplier(baseMoney: number, isWild: boolean): number {
    const today = todayKey.value;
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
    unbindBusListeners,
    resetAndUnbind
  };
});
