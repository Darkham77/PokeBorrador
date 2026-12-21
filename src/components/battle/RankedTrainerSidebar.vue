<script setup lang="ts">
import { gsap } from 'gsap';
import { onMounted, onUnmounted, ref } from 'vue';

import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';

export type TeamSlotStatus = 'alive' | 'status' | 'fainted' | 'empty';

interface Props {
  side: 'player' | 'enemy';
  trainerName: string;
  spriteId: string;
  eloRating?: number;
  teamStatus: readonly TeamSlotStatus[];
}

const props = withDefaults(defineProps<Props>(), {
  eloRating: undefined
});

const rootRef = ref<HTMLElement | null>(null);

onMounted(() => {
  if (!rootRef.value) return;
  const fromX = props.side === 'player' ? -24 : 24;
  gsap.fromTo(
    rootRef.value,
    { x: fromX, opacity: 0 },
    { x: 0, opacity: 1, duration: 0.35, ease: 'power2.out' }
  );
});

onUnmounted(() => {
  if (rootRef.value) {
    gsap.killTweensOf(rootRef.value);
  }
});
</script>

<template>
  <aside
    ref="rootRef"
    :id="`ranked-sidebar-${props.side}`"
    class="ranked-trainer-sidebar"
    :class="`side-${props.side}`"
  >
    <div class="sidebar-avatar-wrap">
      <img
        :src="getAssetUrl(ASSET_TYPES.TRAINER, props.spriteId)"
        :alt="props.trainerName"
        class="sidebar-avatar"
        width="64"
        height="64"
      />
    </div>
    <div class="sidebar-name">{{ props.trainerName }}</div>
    <div v-if="props.eloRating !== undefined" class="sidebar-elo">ELO {{ props.eloRating }}</div>
    <div class="sidebar-balls">
      <span
        v-for="(st, idx) in props.teamStatus"
        :key="idx"
        class="ball-dot"
        :class="`status-${st}`"
      />
    </div>
  </aside>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.ranked-trainer-sidebar {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-sm;
  width: 148px;
  padding: 12px;
  border: 1px solid Rgb(250 204 21 / 30%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 90%);

  @media (width < 1024px) {
    display: none;
  }
}

.sidebar-avatar-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 72px;
  height: 72px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-lg;
  background: Rgb(0 0 0 / 35%);
}

.sidebar-avatar {
  object-fit: contain;
  image-rendering: pixelated;
}

.sidebar-name {
  @include pixelated;

  color: var(--white);
  font-size: var(--font-8);
  text-align: center;
}

.sidebar-elo {
  color: var(--yellow);
  font-size: var(--font-8);
}

.sidebar-balls {
  display: grid;
  gap: $spacing-sm-alt;
  grid-template-columns: repeat(3, 1fr);
}

.ball-dot {
  width: 12px;
  height: 12px;
  border: 1px solid Rgb(255 255 255 / 30%);
  border-radius: 50%;

  &.status-alive {
    background: var(--red);
  }

  &.status-status {
    background: var(--yellow);
  }

  &.status-fainted {
    background: Rgb(100 116 139 / 40%);
  }

  &.status-empty {
    background: transparent;
  }
}
</style>
