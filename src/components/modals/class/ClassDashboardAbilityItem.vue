<script setup lang="ts">
import { gsap } from 'gsap';
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import PVTooltip from '@/components/common/PVTooltip.vue';

import { CLASS_DASHBOARD_HOVER_DURATION_SEC } from './classSelectionTypes';

const props = withDefaults(
  defineProps<{
    bonus: string;
    technicalBonus?: string;
    reqLevel?: number;
    classLevel: number;
  }>(),
  {
    technicalBonus: '',
    reqLevel: 1
  }
);

const DEFAULT_REQ_LEVEL = 1;

const effectiveReqLevel = computed(() => props.reqLevel || DEFAULT_REQ_LEVEL);
const isLocked = computed(() => effectiveReqLevel.value > props.classLevel);
const showLevelBadge = computed(() => effectiveReqLevel.value > DEFAULT_REQ_LEVEL);
const tooltipText = computed(() => props.technicalBonus || 'Información no disponible.');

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
  <div
    class="ability-item"
    :class="{ locked: isLocked }"
    @mouseenter="onMouseEnter"
    @mouseleave="onMouseLeave"
  >
    <div class="ability-checkbox">
      <PVIcon :name="!isLocked ? 'check' : 'lock'" :size="16" />
    </div>
    <div class="ability-content">
      <p :class="{ 'text-locked': isLocked }">
        {{ bonus }}
      </p>
      <span v-if="isLocked" class="req-hint">
        Requiere Nivel de Clase {{ effectiveReqLevel }}
      </span>
    </div>
    <div v-if="showLevelBadge" class="lv-badge">NV. {{ effectiveReqLevel }}</div>
    <PVTooltip :description="tooltipText" position="top" :delay="100" style="cursor: help">
      <span class="ability-help"><PVIcon name="info" :size="16" /></span>
    </PVTooltip>
  </div>
</template>

<style src="./ClassDashboard.styles.scss" scoped lang="scss"></style>
