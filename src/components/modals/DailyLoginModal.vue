<script setup lang="ts">
import { gsap } from 'gsap';
import { storeToRefs } from 'pinia';
import { computed, onMounted, ref } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { getItemById } from '@/data/inventory/items';
import { DAILY_LOGIN_REWARDS, DAILY_STAMP_CYCLE_LENGTH } from '@/data/quests/dailyLoginData';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { useQuestsStore } from '@/stores/quests';
import type { Day7ChoiceItemId } from '@/types/quests/dailyQuests';

interface Props {
  id?: string;
  show?: boolean;
}

withDefaults(defineProps<Props>(), {
  id: 'daily-login-modal',
  show: true
});

const emit = defineEmits<{
  close: [];
}>();

const questsStore = useQuestsStore();
const { stampState, nextStampDay, canClaimDailyStamp, currentStreakEntry, todayKey } =
  storeToRefs(questsStore);

const selectedDay7Item = ref<Day7ChoiceItemId>('naturepatch');
const isClaiming = ref(false);

const day7Reward = computed(() => DAILY_LOGIN_REWARDS[6]!);
const regularRewards = computed(() => DAILY_LOGIN_REWARDS.slice(0, 6));

const isDayClaimed = (day: number): boolean => {
  if (
    stampState.value.currentStampDay >= DAILY_STAMP_CYCLE_LENGTH &&
    stampState.value.lastStampDate !== todayKey.value
  ) {
    return false;
  }
  return day <= stampState.value.currentStampDay;
};
const isDayCurrent = (day: number): boolean =>
  canClaimDailyStamp.value && day === nextStampDay.value;

const getItemLabel = (itemId: string | null): string => {
  if (!itemId) return '';
  const item = getItemById(itemId);
  if (!item) {
    throw new Error(`[DailyLoginModal] Unknown reward item id: ${itemId}`);
  }
  return item.name;
};

const handleClaim = async (): Promise<void> => {
  if (!canClaimDailyStamp.value || isClaiming.value) return;
  isClaiming.value = true;
  try {
    const ok = await questsStore.claimDailyStamp(selectedDay7Item.value);
    if (ok) {
      gsap.fromTo(
        '.stamp-card.is-claimed',
        { scale: 1.08 },
        { scale: 1, duration: 0.45, ease: 'elastic.out(1, 0.5)' }
      );
    }
  } finally {
    isClaiming.value = false;
  }
};

onMounted(() => {
  void questsStore.loadQuestsData();
});
</script>

<template>
  <BaseModal
    :id="id"
    :show="show"
    title="LOGIN DIARIO"
    title-color="var(--yellow)"
    header-background="#161a2e"
    max-width="760px"
    variant="retro"
    @close="emit('close')"
  >
    <div class="daily-login-body">
      <p class="daily-subtitle">
        Reclamá tu sello diario cada día GMT-3. Si faltás algún día, tu tarjeta NO se reinicia.
      </p>

      <div class="stamps-grid">
        <div
          v-for="reward in regularRewards"
          :id="'daily-stamp-card-' + reward.day"
          :key="reward.day"
          class="stamp-card"
          :class="{
            'is-claimed': isDayClaimed(reward.day),
            'is-current': isDayCurrent(reward.day)
          }"
        >
          <span class="stamp-day">DÍA {{ reward.day }}</span>
          <img
            v-if="reward.itemId"
            :src="getAssetUrl(ASSET_TYPES.ITEM, reward.itemId)"
            :alt="getItemLabel(reward.itemId)"
            class="stamp-item-icon"
            width="32"
            height="32"
            decoding="async"
          />
          <span class="stamp-money">₽{{ reward.money.toLocaleString() }}</span>
          <span v-if="reward.battleCoins > 0" class="stamp-bc">+{{ reward.battleCoins }} BC</span>
          <span class="stamp-item-label">
            {{ reward.itemQty }}x {{ getItemLabel(reward.itemId) }}
          </span>
          <PVIcon v-if="isDayClaimed(reward.day)" name="check" :size="16" class="stamp-check" />
        </div>

        <div
          id="daily-stamp-card-7"
          class="stamp-card stamp-card-day7"
          :class="{
            'is-claimed': isDayClaimed(7),
            'is-current': isDayCurrent(7)
          }"
        >
          <div class="day7-info">
            <span class="stamp-day">DÍA 7 - GRAN PREMIO</span>
            <span class="stamp-money"
              >₽{{ day7Reward.money.toLocaleString() }} + {{ day7Reward.battleCoins }} BC</span
            >
            <span class="stamp-note">Elegí tu recompensa especial:</span>
          </div>
          <div class="day7-choices">
            <button
              id="day7-choice-naturepatch"
              type="button"
              class="choice-btn"
              :class="{ active: selectedDay7Item === 'naturepatch' }"
              @click="selectedDay7Item = 'naturepatch'"
            >
              <img
                :src="getAssetUrl(ASSET_TYPES.ITEM, 'naturepatch')"
                alt="Parche de Naturaleza"
                width="24"
                height="24"
                decoding="async"
              />
              <span>Parche Naturaleza</span>
            </button>
            <button
              id="day7-choice-abilitypill"
              type="button"
              class="choice-btn"
              :class="{ active: selectedDay7Item === 'abilitypill' }"
              @click="selectedDay7Item = 'abilitypill'"
            >
              <img
                :src="getAssetUrl(ASSET_TYPES.ITEM, 'abilitypill')"
                alt="Píldora de Habilidad"
                width="24"
                height="24"
                decoding="async"
              />
              <span>Píldora Habilidad</span>
            </button>
          </div>
        </div>
      </div>

      <div class="streak-bar">
        <div class="streak-title">
          <PVIcon name="type_fire" :size="16" />
          <span>RACHA DE ACCIÓN: {{ stampState.actionStreakDays }} / 7 DÍAS</span>
        </div>
        <div class="streak-bonuses">
          <span>EXP x{{ currentStreakEntry.expMult.toFixed(2) }}</span>
          <span>Dinero x{{ currentStreakEntry.moneyMult.toFixed(2) }} (solo NPC/Gym)</span>
        </div>
      </div>

      <div class="daily-actions">
        <button
          id="claim-daily-stamp-btn"
          type="button"
          class="claim-btn"
          :disabled="!canClaimDailyStamp || isClaiming"
          @click="handleClaim"
        >
          {{ canClaimDailyStamp ? `RECLAMAR DÍA ${nextStampDay}` : 'SELLO DE HOY RECLAMADO' }}
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.daily-login-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: $spacing-md;
}

.daily-subtitle {
  margin: 0;
  color: $gray;
  font-size: var(--font-9);
  text-align: center;
}

.stamps-grid {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: repeat(3, 1fr);

  @media (width <= 600px) {
    grid-template-columns: repeat(2, 1fr);
  }
}

.stamp-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: 10px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 80%);
  text-align: center;

  &.is-current {
    background: Rgb(250 204 21 / 12%);
    border-color: var(--yellow);
  }

  &.is-claimed {
    opacity: 0.65;
  }
}

.stamp-card-day7 {
  display: flex;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-md;
  grid-column: 1 / -1;

  @media (width <= 600px) {
    flex-direction: column;
  }
}

.day7-info {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: $spacing-xs;
}

.day7-choices {
  display: flex;
  gap: $spacing-sm;
}

.choice-btn {
  @include pixelated;

  display: flex;
  align-items: center;
  gap: $spacing-sm-alt;
  padding: 6px 10px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 35%);
  color: $gray;
  font-size: var(--font-8);
  cursor: pointer;

  &.active {
    background: Rgb(250 204 21 / 15%);
    color: var(--yellow);
    border-color: var(--yellow);
  }
}

.stamp-day {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-8);
}

.stamp-money {
  color: var(--white);
  font-size: var(--font-9);
}

.stamp-bc {
  color: var(--purple);
  font-size: var(--font-8);
}

.stamp-item-label,
.stamp-note {
  color: $gray;
  font-size: var(--font-8);
}

.stamp-check {
  position: absolute;
  top: 6px;
  right: 8px;
}

.streak-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  border: 1px solid Rgb(250 204 21 / 25%);
  border-radius: $radius-lg;
  background: Rgb(250 204 21 / 8%);
  font-size: var(--font-8);

  @media (width <= 600px) {
    flex-direction: column;
    gap: $spacing-sm-alt;
  }
}

.streak-title {
  @include pixelated;

  display: flex;
  align-items: center;
  gap: $spacing-sm-alt;
  color: var(--yellow);
}

.streak-bonuses {
  display: flex;
  gap: $spacing-md;
  color: $gray;
}

.daily-actions {
  display: flex;
  justify-content: center;
}

.claim-btn {
  @include pixelated;

  padding: 12px 24px;
  border: none;
  border-radius: $radius-md;
  background: var(--yellow);
  color: var(--black);
  font-size: var(--font-10);
  cursor: pointer;

  &:disabled {
    background: Rgb(148 163 184 / 30%);
    color: $gray;
    cursor: not-allowed;
  }
}
</style>
