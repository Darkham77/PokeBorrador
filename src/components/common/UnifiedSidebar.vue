<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue';

import { useHorizontalScrollFade } from '@/composables/ui/useHorizontalScrollFade';
import {
  getOrderedSidebarCategories,
  isSidebarCategoryId
} from '@/logic/inventory/sidebarCategories';
import type { BagMainTab } from '@/types/inventory/items';

interface Props {
  activeCategory: string;
  mainTab: BagMainTab;
  availableCategories?: string[];
  accentColor?: string;
}

const props = withDefaults(defineProps<Props>(), {
  availableCategories: undefined,
  accentColor: 'var(--yellow)'
});

const emit = defineEmits<(e: 'update:activeCategory', category: string) => void>();

const categories = computed(() =>
  getOrderedSidebarCategories(props.mainTab, props.availableCategories?.filter(isSidebarCategoryId))
);

const setCategory = (id: string): void => {
  emit('update:activeCategory', id);
};

// Ensure active category is always valid when changing main tabs
watch(
  () => categories.value,
  (newCats) => {
    if (!newCats.some((c) => c.id === props.activeCategory)) {
      emit('update:activeCategory', 'todos');
    }
  },
  { immediate: true }
);

const SIDEBAR_BORDER_COLOR_MIX_PERCENT = 15;

const sidebarBorderColor = computed(() => {
  return `color-mix(in srgb, ${props.accentColor} ${SIDEBAR_BORDER_COLOR_MIX_PERCENT}%, transparent)`;
});

const sidebarRef = useTemplateRef<HTMLElement>('sidebarRef');
const { hasMoreStart, hasMoreEnd } = useHorizontalScrollFade(
  sidebarRef,
  () => categories.value.length
);
</script>

<template>
  <aside
    ref="sidebarRef"
    class="unified-sidebar custom-scrollbar"
    :class="{ 'has-fade-start': hasMoreStart, 'has-fade-end': hasMoreEnd }"
  >
    <button
      v-for="cat in categories"
      id="unified-sidebar-btn-1"
      :key="cat.id"
      class="cat-btn"
      :class="{ active: activeCategory === cat.id }"
      @click.stop="setCategory(cat.id)"
    >
      <span class="cat-icon-frame">
        <span class="emoji cat-icon">{{ cat.icon }}</span>
      </span>
      <span class="cat-label">{{ cat.label }}</span>

      <span class="active-indicator" />
    </button>
  </aside>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.unified-sidebar {
  @include shop-sidebar(v-bind('sidebarBorderColor'));

  scrollbar-width: thin;

  @include responsive(950px) {
    &.has-fade-end:not(.has-fade-start) {
      mask: Linear-Gradient(to right, black calc(100% - 2.25rem), transparent 100%);
    }

    &.has-fade-start:not(.has-fade-end) {
      mask: Linear-Gradient(to right, transparent 0%, black 2.25rem);
    }

    &.has-fade-start.has-fade-end {
      mask: Linear-Gradient(
        to right,
        transparent 0%,
        black 2.25rem,
        black calc(100% - 2.25rem),
        transparent 100%
      );
    }
  }
}

.cat-btn {
  @include shop-sidebar-button(v-bind('props.accentColor'));
}
</style>
