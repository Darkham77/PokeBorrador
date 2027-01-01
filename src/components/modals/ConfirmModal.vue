<script setup lang="ts">
import { inject, ref, watch, type Ref } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import { useKeyboardRouter } from '@/composables/ui/useKeyboardRouter';
import { useUIStore } from '@/stores/ui';

interface Props {
  show?: boolean;
  title?: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  type?: string;
  variant?: string;
  dismissOnlyOnClose?: boolean;
  onConfirm?: () => void;
  onCancel?: () => void;
}

const props = withDefaults(defineProps<Props>(), {
  show: false,
  title: '¿ESTÁS SEGURO?',
  message: '',
  confirmText: 'ACEPTAR',
  cancelText: 'CANCELAR',
  type: 'primary',
  variant: 'modern',
  dismissOnlyOnClose: false,
  onConfirm: undefined,
  onCancel: undefined
});

const emit = defineEmits<{
  (e: 'confirm'): void;
  (e: 'cancel'): void;
  (e: 'close'): void;
}>();

const clicked = ref(false);

const handleConfirm = (): void => {
  if (clicked.value) return;
  clicked.value = true;
  emit('confirm');
  emit('close');
};

const handleCancel = (): void => {
  emit('cancel');
  emit('close');
};

const handleModalClose = (dismissOnly: boolean): void => {
  if (dismissOnly) {
    emit('close');
    return;
  }
  handleCancel();
};

const uiStore = useUIStore();
const isModalTop = inject<Ref<boolean>>('isModalTop', ref(false));
const selectedAction = ref<'cancel' | 'confirm'>('confirm');
const CONFIRM_KEYBOARD_PRIORITY = 10;
const { registerKeyboardHandler } = useKeyboardRouter();

watch(
  () => props.show,
  (isOpen) => {
    if (isOpen) {
      selectedAction.value = 'confirm';
      clicked.value = false;
    }
  }
);

registerKeyboardHandler(
  'modal',
  (e: KeyboardEvent): boolean => {
    if (!props.show || !isModalTop.value) return false;

    if (e.key === 'ArrowLeft') {
      selectedAction.value = 'cancel';
      return true;
    }
    if (e.key === 'ArrowRight') {
      selectedAction.value = 'confirm';
      return true;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('#cancel-modal-btn, #confirm-modal-btn') !== null
      ) {
        return false;
      }
      if (selectedAction.value === 'cancel') {
        handleCancel();
      } else {
        handleConfirm();
      }
      return true;
    }
    return false;
  },
  CONFIRM_KEYBOARD_PRIORITY
);
</script>

<template>
  <BaseModal
    :show="show"
    :title="title"
    max-width="400px"
    :variant="variant"
    padding="raw"
    @close="handleModalClose(dismissOnlyOnClose)"
  >
    <div class="confirm-body">
      <p>{{ message }}</p>
    </div>

    <template #footer>
      <div class="confirm-footer">
        <button
          id="cancel-modal-btn"
          class="btn-cancel"
          :class="{ 'is-kb-selected': !uiStore.isTouchDevice && selectedAction === 'cancel' }"
          @click.stop="handleCancel"
        >
          {{ cancelText }}
        </button>
        <button
          id="confirm-modal-btn"
          class="btn-confirm"
          :class="{
            'is-danger': type === 'danger',
            'is-kb-selected': !uiStore.isTouchDevice && selectedAction === 'confirm'
          }"
          :disabled="clicked"
          @click.stop="handleConfirm"
        >
          {{ confirmText }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use 'sass:math';
@use '@/styles/core/tools' as *;

.confirm-body {
  padding: 24px;

  p {
    @include pixelated;

    margin: 0;
    color: Rgb(255 255 255 / 88%);
    font-size: var(--font-11);
    line-height: 1.6;
    text-align: center;
  }
}

// Retro Yellow Variant Styles
:deep(.variant-retro) {
  .confirm-body p {
    @include pixelated;

    color: $coin-gold; // Gold/Yellow text for retro
    font-size: var(--font-12);
    text-shadow: 2px 2px 0 Rgb(0 0 0 / 50%);
  }

  .confirm-footer {
    .btn-cancel {
      border: 2px solid var(--gray);
      background: var(--card-dark);
      color: var(--muted);
    }
    .btn-confirm {
      border: 2px solid var(--black);
      background: Linear-Gradient(135deg, $coin-gold, #b8860b);
      color: $black;
      box-shadow: var(--shadow-card);

      &:hover {
        background: Linear-Gradient(135deg, $white, $coin-gold);

        // Handled by GSAP
      }
    }
  }
}

.confirm-footer {
  display: flex;
  gap: $spacing-md;

  button {
    @include pixelated;

    padding: 14px;
    border: none;
    border-radius: $radius-xl;
    font-size: var(--font-10);
    flex: 1;
    cursor: pointer;

    &:active {
      // Handled by GSAP
    }
  }

  .btn-cancel {
    background: Rgb(255 255 255 / 6%);
    color: $gray;
    &:hover {
      background: Rgb(255 255 255 / 12%);
      color: var(--white);
    }
  }

  .btn-confirm {
    @include btn-vicio-primary;

    padding: 14px;

    &.is-danger {
      background: Linear-Gradient(135deg, var(--red), var(--red-600));
      box-shadow: var(--shadow-md);
      &:hover {
        background: Linear-Gradient(135deg, var(--red-light), var(--red-600));
        box-shadow: var(--shadow-card);
      }
    }
  }

  button.is-kb-selected {
    outline: 2px solid var(--yellow);
    outline-offset: 2px;
  }
}
</style>
