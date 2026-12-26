<script setup lang="ts">
import { onMounted, computed } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import EventMissions from '@/components/events/EventMissions.vue';
import { useBreedingStore } from '@/stores/breeding';
import { useUIStore } from '@/stores/ui';

interface Props {
  show?: boolean;
}

withDefaults(defineProps<Props>(), {
  show: false
});

const breedingStore = useBreedingStore();

const ui = useUIStore();
const isSmallScreen = computed(() => ui.isSmallScreen);

const emit = defineEmits<{
  close: [];
}>();

onMounted(() => {
  breedingStore.loadDaycare();
  breedingStore.checkDailyReset();
});
</script>

<template>
  <BaseModal
    :show="show"
    :type="isSmallScreen ? 'fullscreen' : 'center'"
    :max-width="isSmallScreen ? '100dvw' : '850px'"
    :height="isSmallScreen ? '100dvh' : 'auto'"
    :disable-auto-grow="true"
    variant="retro"
    padding="raw"
    accent-color="var(--pokecenter-pink)"
    @close="emit('close')"
  >
    <!-- Premium Header Slot -->
    <template #header>
      <div class="missions-modal-header">
        <div class="missions-title-group">
          <PVIcon name="scroll" :size="16" />
          <div class="title-text-wrap">
            <span class="main-title">MISIONES</span>
            <span class="sub-title">EVENTOS</span>
          </div>
        </div>
      </div>
    </template>

    <div class="missions-modal-content-inner custom-scrollbar">
      <EventMissions />
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.missions-modal-header {
  @include shop-header;

  .missions-title-group {
    @include shop-header-title(var(--pokecenter-pink));
  }

  .header-stats {
    display: flex;
    gap: $spacing-2xl;

    .stat-node {
      @include shop-header-stat(var(--pokecenter-pink));
    }
  }
}

.missions-modal-content-inner {
  height: 100%;
  padding: 20px;
  overflow-y: auto;
  box-sizing: border-box;
}
</style>
