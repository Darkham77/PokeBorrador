<script setup lang="ts">
import { computed, ref, watch } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { getItemName } from '@/data/inventory/items';
import {
  DAYCARE_BERRY_IDS,
  DAYCARE_BERRY_REDUCTION_RATIO,
  type DaycareBerryId
} from '@/logic/breeding/breedingData';
import { MINUTES_PER_HOUR, SECONDS_PER_MINUTE } from '@/logic/constants/gameplay';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { useBreedingStore } from '@/stores/breeding';
import { useGameStore } from '@/stores/game';

const MILLISECONDS_PER_MINUTE = SECONDS_PER_MINUTE * 1000;

const breedingStore = useBreedingStore();
const gameStore = useGameStore();

const showBerryPicker = ref(false);

watch(
  () => breedingStore.hasActiveBerry || breedingStore.isWarehouseFull,
  (shouldClose) => {
    if (shouldClose) {
      showBerryPicker.value = false;
    }
  }
);

const berryOptions = computed(() =>
  DAYCARE_BERRY_IDS.map((berryId) => {
    const qty = gameStore.state.inventory[berryId] ?? 0;
    const pct = Math.round(DAYCARE_BERRY_REDUCTION_RATIO[berryId] * 100);
    return {
      id: berryId,
      name: getItemName(berryId),
      pct,
      qty,
      sprite: getAssetUrl(ASSET_TYPES.ITEM, berryId)
    };
  })
);

const totalOwnedBerries = computed(() =>
  berryOptions.value.reduce((acc, item) => acc + item.qty, 0)
);

const formattedBerryBonus = computed(() => {
  const effectiveMs =
    breedingStore.effectiveBerryReductionMs || breedingStore.activeBerryReductionMs;
  const totalMinutes = Math.max(1, Math.round(effectiveMs / MILLISECONDS_PER_MINUTE));
  if (totalMinutes >= MINUTES_PER_HOUR) {
    const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
    const mins = totalMinutes % MINUTES_PER_HOUR;
    return mins > 0 ? `-${hours}h ${mins}m` : `-${hours}h`;
  }
  return `-${totalMinutes} min`;
});

const handleApplyBerry = async (berryId: DaycareBerryId): Promise<void> => {
  const applied = await breedingStore.applyDaycareBerry(berryId);
  if (applied) {
    showBerryPicker.value = false;
  }
};
</script>

<template>
  <div id="daycare-berry-control" class="berry-control">
    <div
      v-if="breedingStore.hasActiveBerry"
      id="daycare-berry-active-badge"
      class="berry-active-badge"
    >
      <PVIcon name="bolt" :size="16" />
      <span>Baya activa ({{ formattedBerryBonus }})</span>
    </div>
    <button
      v-else
      id="daycare-berry-open-btn"
      type="button"
      class="berry-trigger-btn"
      :aria-expanded="showBerryPicker"
      @click="showBerryPicker = !showBerryPicker"
    >
      <PVIcon name="bolt" :size="16" />
      <span>Acelerar con Baya</span>
      <span class="berry-stock-pill">x{{ totalOwnedBerries }}</span>
    </button>

    <div
      v-if="showBerryPicker && !breedingStore.hasActiveBerry"
      id="daycare-berry-picker"
      class="berry-picker"
    >
      <button
        v-for="berry in berryOptions"
        :id="'daycare-berry-btn-' + berry.id"
        :key="berry.id"
        type="button"
        class="berry-option-btn"
        :disabled="berry.qty <= 0"
        @click="handleApplyBerry(berry.id)"
      >
        <img
          :src="berry.sprite"
          :alt="berry.name"
          width="24"
          height="24"
          draggable="false"
          class="berry-option-sprite"
        />
        <span class="berry-option-copy">
          <span class="berry-option-name">{{ berry.name }}</span>
          <span class="berry-option-meta">-{{ berry.pct }}% · x{{ berry.qty }}</span>
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.berry-control {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: $spacing-xs;
  inline-size: 100%;
}

.berry-active-badge {
  @include pixelated;

  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-xs;
  border: 1px solid color-mix(in oklch, var(--green-light) 45%, transparent);
  border-radius: $radius-md;
  background: color-mix(in oklch, var(--green-light) 12%, transparent);
  color: var(--green-light);
  font-size: var(--font-8);
  line-height: 1.4;
  padding-block: $spacing-xs;
  padding-inline: $spacing-sm;
}

.berry-trigger-btn {
  @include pixelated;

  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-xs;
  border: 1px solid color-mix(in oklch, var(--yellow) 45%, transparent);
  border-radius: $radius-md;
  background: color-mix(in oklch, var(--yellow) 12%, transparent);
  color: var(--yellow);
  font-size: var(--font-8);
  line-height: 1.4;
  padding-block: $spacing-xs;
  padding-inline: $spacing-sm;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--yellow);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in oklch, var(--yellow) 22%, transparent);
    }
  }
}

.berry-stock-pill {
  border-radius: $radius-sm;
  background: color-mix(in oklch, var(--dark) 65%, transparent);
  color: $white;
  font-size: var(--font-7);
  padding-block: 1px;
  padding-inline: 5px;
}

.berry-picker {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  padding: $spacing-xs;
  border: 1px solid color-mix(in oklch, var(--yellow) 30%, transparent);
  border-radius: $radius-md;
  background: color-mix(in oklch, $slate-900 92%, transparent);
}

.berry-option-btn {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  border: 1px solid color-mix(in oklch, $white 12%, transparent);
  border-radius: $radius-sm;
  background: color-mix(in oklch, $slate-800 85%, transparent);
  color: $white;
  text-align: start;
  padding-block: $spacing-xs;
  padding-inline: $spacing-sm;
  cursor: pointer;

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  &:focus-visible {
    outline: 2px solid var(--yellow);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      border-color: var(--yellow);
    }
  }
}

.berry-option-sprite {
  flex-shrink: 0;
  image-rendering: pixelated;
  user-select: none;
  -webkit-user-drag: none;
}

.berry-option-copy {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  min-inline-size: 0;
}

.berry-option-name {
  @include pixelated;

  color: $white;
  font-size: var(--font-9);
  line-height: 1.4;
}

.berry-option-meta {
  color: $gray;
  font-size: var(--font-8);
  line-height: 1.35;
}
</style>
