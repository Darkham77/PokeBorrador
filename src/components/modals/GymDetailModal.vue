<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import GymCard from '@/components/gyms/GymCard.vue';
import { getGymById, type GymId } from '@/data/world/gyms';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { useBattleStore } from '@/stores/battle/battle';
import { useGameStore } from '@/stores/game';
import { useGymsStore } from '@/stores/gyms';
import { BATTLE_DIFFICULTIES, type BattleDifficulty } from '@/types/battle/battle';

interface Props {
  show?: boolean;
  gymId: GymId;
}

const props = withDefaults(defineProps<Props>(), {
  show: false
});

const emit = defineEmits<{
  close: [];
}>();

const gymsStore = useGymsStore();
const gameStore = useGameStore();
const battleStore = useBattleStore();

const gym = computed(() => getGymById(props.gymId));
const isLocked = computed(() => (gameStore.state.badges ?? 0) < gym.value.badgesRequired);
const isBadgeEarned = computed(() => gymsStore.isGymDefeated(props.gymId));
const badgeUrl = computed(() => getAssetUrl(ASSET_TYPES.BADGE, props.gymId));

function pickInitialDifficulty(gymId: GymId): BattleDifficulty {
  return BATTLE_DIFFICULTIES.find((diff) => !gymsStore.isDifficultyDefeated(gymId, diff)) ?? 'easy';
}

const selectedDifficulty = ref<BattleDifficulty>(pickInitialDifficulty(props.gymId));

watch(
  () => props.gymId,
  (nextGymId) => {
    selectedDifficulty.value = pickInitialDifficulty(nextGymId);
  }
);

watch(
  () => battleStore.isBattleActive,
  (isActive) => {
    if (isActive && props.show) {
      emit('close');
    }
  }
);
</script>

<template>
  <BaseModal
    :show="show"
    type="center"
    max-width="440px"
    padding="raw"
    variant="retro"
    :accent-color="gym.typeColor"
    @close="emit('close')"
  >
    <template #header>
      <div id="gym-detail-modal-header" class="gym-modal-header">
        <img
          :src="badgeUrl"
          :alt="gym.badgeName"
          width="28"
          height="28"
          class="gym-modal-badge"
          :class="{ 'is-earned': isBadgeEarned }"
        />
        <div class="gym-modal-titles">
          <span class="gym-modal-name">{{ gym.name }}</span>
          <span class="gym-modal-city">{{ gym.city }}</span>
        </div>
      </div>
    </template>

    <div id="gym-detail-modal-body" class="gym-modal-body">
      <GymCard
        v-model:difficulty="selectedDifficulty"
        :gym="gym"
        :is-defeated="gymsStore.isDifficultyDefeated(props.gymId, selectedDifficulty)"
        :is-locked="isLocked"
      />
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.gym-modal-header {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}

.gym-modal-badge {
  width: 28px;
  height: 28px;
  object-fit: contain;
  image-rendering: pixelated;
  filter: Grayscale(1) Opacity(0.45);

  &.is-earned {
    filter: none;
  }
}

.gym-modal-titles {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
}

.gym-modal-name {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-12);
  line-height: 1.2;
}

.gym-modal-city {
  color: $gray;
  font-size: var(--font-10);
  line-height: 1.2;
}

.gym-modal-body {
  display: flex;
  justify-content: center;
  padding: $spacing-md;
}
</style>
