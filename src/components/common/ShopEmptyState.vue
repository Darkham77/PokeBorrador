<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';

interface Props {
  readonly title?: string;
  readonly message?: string;
}

withDefaults(defineProps<Props>(), {
  title: 'Sin resultados',
  message: 'Prueba con otros términos de búsqueda en esta sección'
});
</script>

<template>
  <div class="shop-empty-state">
    <PVIcon name="search" :size="32" class="empty-icon" />
    <div class="empty-text">
      <h3>{{ title }}</h3>
      <p>{{ message }}</p>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/components/shop' as *;
</style>
