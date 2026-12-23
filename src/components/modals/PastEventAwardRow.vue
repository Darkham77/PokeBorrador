<script setup lang="ts">
/**
 * src/components/modals/PastEventAwardRow.vue
 *
 * Modular award banner for past event category awards and unmatched prizes.
 */

import PVIcon from '@/components/common/PVIcon.vue';
import RewardPillsGroup from '@/components/shared/RewardPillsGroup.vue';
import type { PendingAward } from '@/types/system/stores.ts';

defineProps<{
  award: PendingAward;
  label: string;
  prize: Record<string, unknown>; // open-record: Generic key-value data dictionary container
  isClaimable: boolean;
  categoryName?: string;
}>();

const emit = defineEmits<{
  (e: 'claim', awardId: string): void;
  (e: 'discard', awardId: string, categoryName?: string): void;
  (e: 'hover', event: MouseEvent, entering: boolean): void;
  (e: 'discardHover', event: MouseEvent, entering: boolean): void;
}>();
</script>

<template>
  <div class="category-user-award">
    <div class="user-award-left">
      <span class="user-award-label pixelated">
        <PVIcon name="gift" :size="16" /> {{ label }}
      </span>
      <div class="award-pills-wrap">
        <RewardPillsGroup :prize="prize" />
      </div>
    </div>

    <div class="user-award-actions">
      <template v-if="award.received_at === null">
        <button
          v-if="isClaimable"
          :id="`claim-cat-award-btn-${award.id}`"
          class="retro-btn claim-btn mini"
          @mouseenter="emit('hover', $event, true)"
          @mouseleave="emit('hover', $event, false)"
          @click.stop="emit('claim', award.id)"
        >
          <PVIcon name="gift" :size="16" /> EN INICIO
        </button>
        <button
          :id="`discard-cat-award-btn-${award.id}`"
          class="retro-btn discard-btn mini"
          :class="{ 'only-action': !isClaimable }"
          @mouseenter="emit('discardHover', $event, true)"
          @mouseleave="emit('discardHover', $event, false)"
          @click.stop="emit('discard', award.id, categoryName)"
        >
          <PVIcon name="trash" :size="16" /> DESCARTAR
        </button>
      </template>
      <div v-else class="claimed-badge mini"><PVIcon name="check" :size="16" /> RECLAMADA</div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/variables' as *;

.category-user-award {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm $spacing-md;
  padding: 6px 10px;
  border: 1px solid Rgb(255 215 0 / 25%);
  border-radius: $radius-md;
  background: Rgb(255 255 255 / 4%);
  margin-top: 4px;

  .user-award-left {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-sm;
    min-width: 0;

    .user-award-label {
      display: inline-flex;
      align-items: center;
      gap: $spacing-xs;
      color: var(--yellow);
      font-size: var(--font-8);
      letter-spacing: 0.5px;
      white-space: nowrap;
    }

    .award-pills-wrap {
      display: inline-flex;
      align-items: center;
      gap: $spacing-sm-alt;
    }
  }

  .user-award-actions {
    display: flex;
    align-items: center;
    gap: $spacing-sm-alt;
    margin-left: auto;
  }
}

.claimed-badge.mini {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: 3px 6px;
  border: 1px solid Rgb(16 185 129 / 40%);
  border-radius: $radius-sm;
  background: Rgb(16 185 129 / 15%);
  color: var(--emerald-400);
  font-size: var(--font-8);
  font-weight: bold;
}
</style>
