<script setup lang="ts">
import { onMounted } from 'vue';

import PVHUDButton from '@/components/common/PVHUDButton.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { logger } from '@/logic/utils/logger';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';

const uiStore = useUIStore();
const modalStore = useModalStore();

const preloadHudModals = (): void => {
  import('@/components/modals/ProfileModal.vue').catch((err: unknown) => {
    logger.debug('ActionButtons', 'Prefetch ProfileModal omitido:', err);
  });
  import('@/components/modals/SettingsModal.vue').catch((err: unknown) => {
    logger.debug('ActionButtons', 'Prefetch SettingsModal omitido:', err);
  });
  import('@/components/modals/LibraryModal.vue').catch((err: unknown) => {
    logger.debug('ActionButtons', 'Prefetch LibraryModal omitido:', err);
  });
};

onMounted(() => {
  if (typeof globalThis.window !== 'undefined' && 'requestIdleCallback' in globalThis) {
    globalThis.requestIdleCallback(preloadHudModals);
  } else {
    preloadHudModals();
  }
});
</script>

<template>
  <div class="action-buttons" v-bind="$attrs" @mouseenter="preloadHudModals">
    <PVHUDButton
      id="hud-profile-btn"
      :active="modalStore.isOpen('Profile')"
      @click.stop="uiStore.toggleProfile()"
    >
      <template #icon>
        <PVIcon name="users" :size="16" />
      </template>
      Perfil
    </PVHUDButton>

    <PVHUDButton
      id="hud-settings-btn"
      :active="modalStore.isOpen('Settings')"
      @click.stop="uiStore.toggleSettings()"
    >
      <template #icon>
        <PVIcon name="settings" :size="16" />
      </template>
      Ajustes
    </PVHUDButton>

    <PVHUDButton
      id="hud-library-btn"
      :active="modalStore.isOpen('Library')"
      @click.stop="uiStore.toggleLibrary()"
    >
      <template #icon>
        <PVIcon name="pokedex" :size="16" />
      </template>
      Libro
    </PVHUDButton>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.action-buttons {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}
</style>
