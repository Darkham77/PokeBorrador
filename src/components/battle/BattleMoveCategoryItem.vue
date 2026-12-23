<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';
import type { Move } from '@/types/pokemon/pokemon';

defineProps<{
  move: Move;
  moveData: Move | null;
}>();
</script>

<template>
  <div class="detail-item">
    <span class="d-label pixelated">CAT:</span>
    <span class="d-val pixelated">
      <span class="cat-full">
        <PVIcon v-if="moveData?.cat === 'physical'" name="battle" :size="16" />
        <PVIcon v-else-if="moveData?.cat === 'special'" name="shiny" :size="16" />
        <PVIcon v-else name="psychic" :size="16" />
        {{
          moveData?.cat === 'physical'
            ? 'Físico'
            : moveData?.cat === 'special'
              ? 'Especial'
              : 'Estado'
        }}</span
      >
      <span class="cat-short">
        <PVIcon v-if="moveData?.cat === 'physical'" name="battle" :size="16" />
        <PVIcon v-else-if="moveData?.cat === 'special'" name="shiny" :size="16" />
        <PVIcon v-else name="psychic" :size="16" />
        {{
          moveData?.cat === 'physical' ? 'FIS' : moveData?.cat === 'special' ? 'ESP' : 'EST'
        }}</span
      >
    </span>
  </div>
  <div class="mv-pp-wrap">
    <span class="mv-pp-label pixelated">PP</span>
    <span class="mv-pp-val pixelated">
      <span v-if="move.id === 'struggle'" class="emoji">♾️</span>
      <template v-else>{{ move.pp }}/{{ move.maxPP }}</template>
    </span>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;
@use '@/styles/tokens/colors' as *;
@use '@/styles/components/_move-detail-item.scss' as *;

.detail-item {
  @include move-detail-item;

  .cat-short {
    display: none;

    @media (width <= 560px) {
      display: inline;
    }
  }
  .cat-full {
    display: inline;

    @media (width <= 560px) {
      display: none;
    }
  }
}

.mv-pp-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: $spacing-2xs;

  .mv-pp-label {
    color: var(--yellow);
    font-size: var(--font-6);
    opacity: 0.7;

    @media (width <= 560px) {
      min-width: 25px;
      font-size: var(--font-5);
      opacity: 0.6;
    }
  }
  .mv-pp-val {
    color: $white;
    font-size: var(--font-7);
    font-weight: $font-weight-black;

    @media (width <= 560px) {
      font-size: var(--font-6);
    }
  }

  @media (width <= 560px) {
    flex-direction: row;
    align-items: flex-start;
    gap: $spacing-xs;
    margin-top: 4px;
  }
}
</style>
