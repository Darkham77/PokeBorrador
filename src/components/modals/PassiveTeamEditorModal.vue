<script setup lang="ts">
import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';

interface Props {
  show?: boolean;
}

withDefaults(defineProps<Props>(), {
  show: false
});

const emit = defineEmits<(e: 'close') => void>();

const closeEditor = (): void => {
  emit('close');
};

const confirmSave = (): void => {
  (Reflect.get(globalThis, 'confirmPassiveTeamEdit') as (() => void) | undefined)?.();
};

// Shim for legacy code - we keep this but use the prop as source of truth
if (typeof globalThis.window !== 'undefined') {
  Reflect.set(globalThis, 'openPassiveTeamEditor', async () => {
    // This is now managed by the store/host, but we keep the shim for event-based calls
    const m = await import('@/stores/modals');
    m.useModalStore().open('PassiveTeamEditor');
  });
}
</script>

<template>
  <BaseModal
    :show="show"
    emoji="🛡️"
    title="ARMADOR PASIVO"
    max-width="440px"
    variant="retro"
    @close="closeEditor"
  >
    <div class="passive-editor-inner">
      <p class="editor-help-text">
        Elegí tus mejores defensores. Estos Pokémon protegerán tus rutas conquistadas
        automáticamente.
      </p>

      <div id="passive-editor-body" class="editor-body-container">
        <!-- Contenido inyectado por el sistema de defensa legado -->
        <div class="loading-placeholder">Cargando configuración de defensa...</div>
      </div>
    </div>

    <template #footer>
      <button
        id="passive-team-editor-save-btn"
        class="btn-vicio-success btn-vicio-full"
        @click.stop="confirmSave"
      >
        <PVIcon name="save" :size="16" /> GUARDAR CONFIGURACIÓN
      </button>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.passive-editor-inner {
  padding: 8px 0;
}

.editor-help-text {
  color: Rgb(255 255 255 / 50%);
  font-size: var(--font-11);
  line-height: 1.5;
  margin-bottom: 24px;
}

.editor-body-container {
  min-height: 200px;
}

.loading-placeholder {
  @include pixelated;

  padding: 40px;
  color: var(--gray);
  font-size: var(--font-10);
  text-align: center;
}

// Global injections styles (Legacy)
:deep(.passive-poke-slot) {
  display: flex;
  align-items: center;
  gap: $spacing-md;
  padding: 12px;
  border: 1px solid Rgb(255 255 255 / 5%);
  border-radius: $radius-xl;
  background: Rgb(0 0 0 / 30%);
  margin-bottom: 8px;

  &.empty {
    opacity: 0.5;
    border-style: dashed;
  }
}
</style>
