<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { computed, onMounted } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import {
  DAILY_CHEST_RARE_VIGORCANDY_CHANCE,
  DAILY_CHEST_REWARD_BC,
  DAILY_CHEST_REWARD_MONEY,
  MAX_DAILY_REROLLS
} from '@/data/quests/dailyLoginData';
import {
  formatDailyQuestDescription,
  getQuestTemplate,
  getRerollCost
} from '@/logic/quests/dailyQuestsEngine';
import { useModalStore } from '@/stores/modals';
import { useQuestsStore } from '@/stores/quests';
import type { DailyQuestCategory, DailyQuestSlot } from '@/types/quests/dailyQuests';

const QUEST_CATEGORY_LABELS: Readonly<Record<DailyQuestCategory, string>> = {
  combat: 'COMBATE',
  capture: 'CAPTURA',
  activity: 'ACTIVIDAD'
};

const questsStore = useQuestsStore();
const modalStore = useModalStore();

const {
  quests,
  rerollsUsed,
  chestClaimed,
  canClaimDailyStamp,
  canClaimDailyChest,
  allQuestsClaimed
} = storeToRefs(questsStore);

const claimedCount = computed(() => quests.value.filter((q) => q.claimed).length);

const nextRerollLabel = computed(() => {
  const cost = getRerollCost(rerollsUsed.value);
  if (cost === null) return `Sin re-sorteos (${rerollsUsed.value}/${MAX_DAILY_REROLLS})`;
  if (cost === 0) return '🎲 Gratis';
  return `🎲 ₱${cost.toLocaleString()} (${rerollsUsed.value}/${MAX_DAILY_REROLLS})`;
});

const getProgressPct = (slot: DailyQuestSlot): number => {
  return Math.min(100, Math.round((slot.progress / Math.max(1, slot.target)) * 100));
};

const getQuestTitle = (slot: DailyQuestSlot): string => {
  return getQuestTemplate(slot).label;
};

const getQuestDesc = (slot: DailyQuestSlot): string => {
  return formatDailyQuestDescription(slot);
};

const getQuestRewardText = (slot: DailyQuestSlot): string => {
  const tpl = getQuestTemplate(slot);
  return `₱${tpl.money.toLocaleString()} + ${tpl.battleCoins} BC`;
};

const openDailyLogin = (): void => {
  modalStore.open('DailyLogin');
};

onMounted(() => {
  void questsStore.loadQuestsData();
});
</script>

<template>
  <div class="daily-quests-panel">
    <div class="panel-top-row">
      <div class="panel-title-wrap">
        <span class="panel-title">TAREAS DIARIAS (GMT-3)</span>
        <span class="panel-sub">Completá las 3 tareas para desbloquear el Cofre Diario</span>
      </div>
      <button
        id="open-daily-login-btn"
        type="button"
        class="stamps-open-btn"
        :class="{ 'has-pending': canClaimDailyStamp }"
        @click="openDailyLogin"
      >
        <PVIcon name="calendar" :size="16" />
        <span>{{ canClaimDailyStamp ? 'Sellos (¡Pendiente!)' : 'Sellos' }}</span>
      </button>
    </div>

    <div class="quests-grid">
      <div
        v-for="(slot, index) in quests"
        :id="'daily-quest-card-' + index"
        :key="slot.templateId + '-' + index"
        class="quest-card"
        :class="{
          'is-done': slot.claimed,
          'is-ready': !slot.claimed && slot.progress >= slot.target
        }"
      >
        <div class="quest-header">
          <span class="quest-category">{{ QUEST_CATEGORY_LABELS[slot.category] }}</span>
          <span class="quest-reward">{{ getQuestRewardText(slot) }}</span>
        </div>
        <div class="quest-title">{{ getQuestTitle(slot) }}</div>
        <p class="quest-desc">{{ getQuestDesc(slot) }}</p>

        <div class="quest-progress-bar">
          <div class="quest-progress-fill" :style="{ width: getProgressPct(slot) + '%' }" />
          <span class="quest-progress-text">{{ slot.progress }} / {{ slot.target }}</span>
        </div>

        <div class="quest-actions">
          <button
            :id="'reroll-quest-btn-' + index"
            type="button"
            class="reroll-btn"
            :disabled="
              slot.claimed || slot.progress >= slot.target || rerollsUsed >= MAX_DAILY_REROLLS
            "
            @click="questsStore.rerollQuest(index)"
          >
            {{ nextRerollLabel }}
          </button>
          <button
            :id="'claim-quest-btn-' + index"
            type="button"
            class="claim-quest-btn"
            :disabled="slot.claimed || slot.progress < slot.target"
            @click="questsStore.claimQuest(index)"
          >
            {{ slot.claimed ? 'COBRADA' : 'RECLAMAR' }}
          </button>
        </div>
      </div>
    </div>

    <div class="daily-chest-banner" :class="{ 'is-ready': canClaimDailyChest }">
      <div class="chest-info">
        <span class="emoji chest-icon">🧰</span>
        <div>
          <div class="chest-title">COFRE DIARIO ({{ claimedCount }} / 3)</div>
          <div class="chest-sub">
            ₱{{ DAILY_CHEST_REWARD_MONEY.toLocaleString() }} + {{ DAILY_CHEST_REWARD_BC }} BC + 1x
            Piedra Eterna/Objeto Recio ({{ Math.round(DAILY_CHEST_RARE_VIGORCANDY_CHANCE * 100) }}%
            Caramelo de Vigor)
          </div>
        </div>
      </div>
      <button
        id="claim-daily-chest-btn"
        type="button"
        class="chest-claim-btn"
        :disabled="!canClaimDailyChest"
        @click="questsStore.claimDailyChest"
      >
        {{ chestClaimed ? 'COFRE ABIERTO' : allQuestsClaimed ? 'ABRIR COFRE' : 'BLOQUEADO' }}
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.daily-quests-panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
}

.panel-top-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-md;

  @media (width <= 600px) {
    flex-direction: column;
    align-items: flex-start;
  }
}

.panel-title-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.panel-title {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-10);
}

.panel-sub {
  color: $gray;
  font-size: var(--font-8);
}

.stamps-open-btn {
  @include pixelated;

  display: inline-flex;
  align-items: center;
  gap: $spacing-sm-alt;
  padding: 8px 12px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 90%);
  color: var(--white);
  font-size: var(--font-8);
  cursor: pointer;

  &.has-pending {
    color: var(--yellow);
    border-color: var(--yellow);
  }
}

.quests-grid {
  display: grid;
  gap: $spacing-md;
  grid-template-columns: repeat(3, 1fr);

  @media (width <= 850px) {
    grid-template-columns: 1fr;
  }
}

.quest-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: 12px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 85%);

  &.is-ready {
    border-color: var(--yellow);
  }

  &.is-done {
    opacity: 0.65;
  }
}

.quest-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: var(--font-7);
}

.quest-category {
  @include pixelated;

  color: $gray;
}

.quest-reward {
  color: var(--yellow);
}

.quest-title {
  @include pixelated;

  color: var(--white);
  font-size: var(--font-9);
}

.quest-desc {
  margin: 0;
  color: $gray;
  font-size: var(--font-8);
  line-height: 1.35;
}

.quest-progress-bar {
  position: relative;
  height: 16px;
  border-radius: $radius-sm;
  background: Rgb(0 0 0 / 45%);
  overflow: hidden;
}

.quest-progress-fill {
  height: 100%;
  background: var(--blue);
}

.quest-progress-text {
  position: absolute;
  display: flex;
  justify-content: center;
  align-items: center;
  color: var(--white);
  font-size: var(--font-7);
  inset: 0;
}

.quest-actions {
  display: flex;
  justify-content: space-between;
  gap: $spacing-xs;
  margin-top: auto;
}

.reroll-btn {
  @include pixelated;

  padding: 6px 10px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-sm;
  background: Rgb(0 0 0 / 35%);
  color: $gray;
  font-size: var(--font-7);
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.claim-quest-btn,
.chest-claim-btn {
  @include pixelated;

  padding: 6px 10px;
  border: 1px solid var(--yellow);
  border-radius: $radius-sm;
  background: var(--yellow);
  color: var(--black);
  font-size: var(--font-7);
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.daily-chest-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-md;
  padding: 12px 16px;
  border: 1px solid Rgb(255 255 255 / 12%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 90%);

  &.is-ready {
    background: Rgb(250 204 21 / 12%);
    border-color: var(--yellow);
  }

  @media (width <= 600px) {
    flex-direction: column;
    align-items: stretch;
  }
}

.chest-info {
  display: flex;
  align-items: center;
  gap: $spacing-md;
}

.chest-icon {
  font-size: var(--font-20);
}

.chest-title {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-9);
}

.chest-sub {
  color: $gray;
  font-size: var(--font-8);
}
</style>
