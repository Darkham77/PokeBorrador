<script setup lang="ts">
import { gsap } from 'gsap';
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import PVTooltip from '@/components/common/PVTooltip.vue';

import { CLASS_DASHBOARD_HOVER_DURATION_SEC } from './classSelectionTypes';

const props = withDefaults(
  defineProps<{
    penalty: string;
    technicalPenalty?: string;
  }>(),
  {
    technicalPenalty: ''
  }
);

const tooltipText = computed(() => props.technicalPenalty || 'Información no disponible.');

const onMouseEnter = (event: MouseEvent): void => {
  const target = event.currentTarget as HTMLElement;
  gsap.to(target, {
    backgroundColor: 'rgba(30, 41, 59, 0.6)',
    duration: CLASS_DASHBOARD_HOVER_DURATION_SEC,
    ease: 'power2.out',
    overwrite: 'auto'
  });
};

const onMouseLeave = (event: MouseEvent): void => {
  const target = event.currentTarget as HTMLElement;
  gsap.to(target, {
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    duration: CLASS_DASHBOARD_HOVER_DURATION_SEC,
    ease: 'power2.out',
    overwrite: 'auto'
  });
};
</script>

<template>
  <div class="ability-item limitation" @mouseenter="onMouseEnter" @mouseleave="onMouseLeave">
    <div class="ability-checkbox">
      <PVIcon name="error" :size="16" />
    </div>
    <div class="ability-content">
      <p>{{ penalty }}</p>
    </div>
    <PVTooltip :description="tooltipText" position="top" :delay="100" style="cursor: help">
      <span class="ability-help"><PVIcon name="info" :size="16" /></span>
    </PVTooltip>
  </div>
</template>

<style src="./ClassDashboard.styles.scss" scoped lang="scss"></style>
