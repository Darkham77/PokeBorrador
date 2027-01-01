<script setup lang="ts">
import { computed, inject, ref, useTemplateRef, type Ref } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import PVLoadingOverlay from '@/components/common/PVLoadingOverlay.vue';
import { useGsapTransition } from '@/composables/ui/useGsapTransition';
import { useModalSpatialNav } from '@/composables/ui/useModalSpatialNav';
import { useAuthStore } from '@/stores/auth';

interface Props {
  show?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  show: false
});

defineOptions({
  inheritAttrs: false
});

defineEmits<(e: 'close') => void>();

const authStore = useAuthStore();
const { beforeEnter, enter, leave } = useGsapTransition({ type: 'fade' });
const dialogRef = useTemplateRef<HTMLElement>('dialogRef');
const isModalTop = inject<Ref<boolean>>('isModalTop', ref(true));

useModalSpatialNav({
  panelRef: dialogRef,
  isActive: computed(() => props.show && isModalTop.value)
});

function handleReconnect(): void {
  globalThis.location.reload();
}

async function handleLogout(): Promise<void> {
  await authStore.logout();
}
</script>

<template>
  <Teleport to="body">
    <Transition :css="false" @before-enter="beforeEnter" @enter="enter" @leave="leave">
      <div
        v-if="props.show"
        ref="dialogRef"
        role="dialog"
        aria-modal="true"
        aria-label="Sesión abierta en otro lugar"
        data-modal-spatial-root="true"
      >
        <PVLoadingOverlay
          theme="warning"
          title="SESIÓN ABIERTA EN OTRO LUGAR"
          message="Parece que abriste el juego en otra pestaña o navegador. Para jugar aquí, debés cerrar las otras instancias."
          icon="⚠️"
          :show-spinner="false"
          :critical="true"
        >
          <template #actions>
            <button
              id="session-conflict-reclaim-btn"
              class="action-btn reclaim-btn"
              @click.stop="handleReconnect"
            >
              <PVIcon name="play" :size="16" /> USAR AQUÍ
            </button>
            <button
              id="session-conflict-logout-btn"
              class="action-btn danger-btn"
              @click.stop="handleLogout"
            >
              CERRAR SESIÓN
            </button>
          </template>

          <template #footer>
            ID de sesión: <code>{{ authStore.sessionId.substring(0, 8) }}</code>
          </template>
        </PVLoadingOverlay>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.action-btn {
  width: 100%;
  padding: 16px;
  border: none;
  border-radius: $radius-2xl;
  background: Rgb(255 255 255 / 10%);
  font-family: var(--font-pixel);
  font-size: var(--font-11);
  font-weight: $font-weight-black;
  cursor: pointer;
  box-shadow: $shadow-retro-btn;

  &.reclaim-btn {
    border: 1px solid Rgb(255 255 255 / 20%);
    background: var(--yellow);
    color: var(--black);
    box-shadow: var(--shadow-card);

    &:hover {
      background: $white;
      transform: Translatey(-2px);
      box-shadow: var(--shadow-card);
    }
  }

  &.danger-btn {
    border: 1px solid Rgb(255 59 59 / 30%);
    background: Rgb(255 59 59 / 10%);
    color: var(--red);

    &:hover {
      background: var(--red);
      color: $white;
      transform: Translatey(-2px);
      box-shadow: var(--shadow-card);
    }
  }
}

code {
  color: $purple;
}
</style>
