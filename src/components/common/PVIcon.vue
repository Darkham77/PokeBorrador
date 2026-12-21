<script setup lang="ts">
import { computed } from 'vue';

import { resolveUiIconSrc, type UiIconId } from '@/data/ui/uiIcons';

interface Props {
  name: UiIconId;
  size?: number;
  alt?: string;
  decorative?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  size: 20,
  alt: '',
  decorative: true
});

const iconSrc = computed(() => resolveUiIconSrc(props.name));
</script>

<template>
  <img
    :src="iconSrc"
    :width="props.size"
    :height="props.size"
    :alt="props.decorative ? '' : props.alt"
    :aria-hidden="props.decorative ? 'true' : undefined"
    class="pv-icon"
    draggable="false"
  />
</template>

<style scoped lang="scss">
.pv-icon {
  display: inline-block;
  flex-shrink: 0;
  object-fit: contain;
  vertical-align: middle;
  image-rendering: pixelated;
}
</style>
