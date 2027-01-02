import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import { KANTO_GAUNTLETS, type GauntletId } from '@/data/world/kantoGauntlets';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import {
  INITIAL_GAUNTLET_RUN_STATE,
  canEnterGauntlet,
  getActiveGauntletDefinition,
  getCurrentGauntletFloor,
  resetGauntletRunOnExit,
  resolveGauntletFloorVictory,
  startGauntletRun,
  type GauntletRunState
} from '@/logic/adventure/gauntletEngine';
import {
  QUEST_IDS_BY_GAUNTLET_ID,
  getHmInventoryItemsForHms
} from '@/logic/adventure/kantoQuestEngine';
import { emitKantoQuestToast } from '@/logic/adventure/kantoQuestEvents';
import { formatCurrency } from '@/logic/utils/formatters';
import { useGameStore } from '@/stores/game';
import { useUIStore } from '@/stores/ui';
import { EMPTY_KANTO_PROGRESS } from '@/types/world/adventure';

export const useGauntletStore = defineStore('gauntlet', () => {
  const gameStore = useGameStore();
  const uiStore = useUIStore();

  const runState = ref<GauntletRunState>({ ...INITIAL_GAUNTLET_RUN_STATE });
  const isModalOpen = ref(false);

  const completedIds = computed<ReadonlySet<GauntletId>>(
    () => new Set(gameStore.state.kantoProgress?.completedGauntlets ?? [])
  );

  const activeDefinition = computed(() => getActiveGauntletDefinition(runState.value));
  const currentFloor = computed(() => getCurrentGauntletFloor(runState.value));

  function openGauntlet(gauntletId: GauntletId): boolean {
    const progress = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
    const access = canEnterGauntlet(
      gauntletId,
      progress,
      completedIds.value,
      Boolean(gameStore.state.hasChampionTitle)
    );
    if (!access.allowed) {
      uiStore.notify(access.reason || 'No podés entrar todavía.', '🔒');
      return false;
    }

    runState.value = startGauntletRun(gauntletId);
    isModalOpen.value = true;
    return true;
  }

  function closeModal(): void {
    isModalOpen.value = false;
  }

  function markFloorWon(): void {
    const result = resolveGauntletFloorVictory(runState.value);
    runState.value = result.nextState;

    if (result.rewardGranted && result.completedGauntletId) {
      const r = result.rewardGranted;
      gameStore.state.money = (gameStore.state.money ?? 0) + r.money;
      if (!gameStore.state.inventory) gameStore.state.inventory = {};
      for (const item of r.items) {
        gameStore.state.inventory[item.itemId] =
          (gameStore.state.inventory[item.itemId] ?? 0) + item.quantity;
      }

      if (r.hms?.length) {
        for (const entry of getHmInventoryItemsForHms(r.hms)) {
          gameStore.state.inventory[entry.itemId] = Math.max(
            gameStore.state.inventory[entry.itemId] ?? 0,
            entry.qty
          );
        }
      }

      const currentProgress = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
      const nextCompletedGauntlets = [
        ...new Set([...(currentProgress.completedGauntlets ?? []), result.completedGauntletId])
      ];
      const linkedQuestIds = QUEST_IDS_BY_GAUNTLET_ID[result.completedGauntletId];
      const nextCompletedQuests = [
        ...new Set([...currentProgress.completedQuests, ...linkedQuestIds])
      ];
      const nextActiveQuests = currentProgress.activeQuests.filter(
        (id) => !linkedQuestIds.includes(id)
      );
      gameStore.state.kantoProgress = {
        ...currentProgress,
        hms: r.hms?.length ? [...new Set([...currentProgress.hms, ...r.hms])] : currentProgress.hms,
        keyItems: r.keyItems?.length
          ? [...new Set([...currentProgress.keyItems, ...r.keyItems])]
          : currentProgress.keyItems,
        storyFlags: r.storyFlags?.length
          ? [...new Set([...currentProgress.storyFlags, ...r.storyFlags])]
          : currentProgress.storyFlags,
        completedQuests: nextCompletedQuests,
        activeQuests: nextActiveQuests,
        completedGauntlets: nextCompletedGauntlets
      };
      gameStore.scheduleSave();

      for (const linkedQuestId of linkedQuestIds) {
        const quest = KANTO_QUESTS[linkedQuestId];
        emitKantoQuestToast(
          'quest_completed',
          `¡Misión completada: ${quest.title}!`,
          quest.giverLabel,
          linkedQuestId
        );
      }

      uiStore.notify(
        `¡Mazmorra completada! Recibiste ${formatCurrency(r.money)} y recompensas.`,
        '🏆'
      );
      isModalOpen.value = true;
      return;
    }

    isModalOpen.value = true;
  }

  function markRunExited(reason: 'defeated' | 'abandoned'): void {
    runState.value = resetGauntletRunOnExit(runState.value, reason);
    isModalOpen.value = false;
  }

  function restoreRunState(gauntletId: GauntletId, floorIndex: number): boolean {
    const def = KANTO_GAUNTLETS[gauntletId];
    if (
      !def ||
      !Number.isInteger(floorIndex) ||
      floorIndex < 0 ||
      floorIndex >= def.floors.length
    ) {
      return false;
    }
    runState.value = {
      gauntletId,
      currentFloorIndex: floorIndex,
      status: 'active'
    };
    isModalOpen.value = false;
    return true;
  }

  function resetCompletedGauntlets(): void {
    const currentProgress = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
    gameStore.state.kantoProgress = {
      ...currentProgress,
      completedGauntlets: []
    };
    gameStore.scheduleSave();
  }

  return {
    runState,
    isModalOpen,
    completedIds,
    activeDefinition,
    currentFloor,
    openGauntlet,
    closeModal,
    markFloorWon,
    markRunExited,
    restoreRunState,
    resetCompletedGauntlets
  };
});
