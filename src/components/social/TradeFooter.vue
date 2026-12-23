<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';

interface Props {
  message?: string;
  isGift?: boolean;
  isSending?: boolean;
}

withDefaults(defineProps<Props>(), {
  message: '',
  isGift: false,
  isSending: false
});

const emit = defineEmits<{
  (e: 'update:message', val: string): void;
  (e: 'update:isGift', val: boolean): void;
  (e: 'send'): void;
}>();

const handleMessageInput = (e: Event): void => {
  emit('update:message', (e.target as HTMLTextAreaElement).value);
};

const handleGiftChange = (e: Event): void => {
  emit('update:isGift', (e.target as HTMLInputElement).checked);
};
</script>

<template>
  <div class="trade-footer-controls">
    <div class="message-section">
      <textarea
        id="trade-footer-textarea-escribe-un-mensaje-para-tu-ofe"
        :value="message"
        placeholder="Escribe un mensaje para tu oferta..."
        aria-label="Mensaje para tu oferta"
        class="trade-message-input"
        @input="handleMessageInput"
      />
    </div>

    <div class="action-section">
      <label class="gift-toggle">
        <input
          id="trade-footer-input-giftchange"
          :checked="isGift"
          type="checkbox"
          aria-label="Es un regalo"
          @change="handleGiftChange"
        />
        <span class="toggle-label"><PVIcon name="gift" :size="16" /> Es un regalo</span>
      </label>

      <button
        id="trade-footer-btn-procesando-enviar-oferta"
        class="send-offer-btn"
        :disabled="isSending"
        @click.stop="$emit('send')"
      >
        <span v-if="isSending">PROCESANDO...</span>
        <span v-else>ENVIAR OFERTA</span>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.trade-footer-controls {
  display: flex;
  flex-direction: column;
  gap: $spacing-xl;
  width: 100%;
}

.trade-message-input {
  width: 100%;
  height: 60px;
  padding: 12px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-xl-alt;
  background: Rgb(0 0 0 / 30%);
  color: $white;
  font-size: var(--font-12);
  resize: none;
  outline: none;
  &:focus {
    border-color: var(--purple);
  }
}

.action-section {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xl;

  @media (width <= 480px) {
    flex-direction: column;
    align-items: stretch;
  }
}

.gift-toggle {
  display: flex;
  align-items: center;
  gap: $spacing-md;
  cursor: pointer;
  input {
    width: 20px;
    height: 20px;
    cursor: pointer;
    accent-color: var(--purple);
  }
  .toggle-label {
    @include pixelated;
    color: $white;
    font-size: var(--font-10);
  }
}

.send-offer-btn {
  @include pixelated;

  padding: 16px 32px;
  border: none;
  border-radius: $radius-xl-alt;
  background: Linear-Gradient(135deg, var(--purple), Rgb(142 36 170 / 100%));
  color: $white;
  font-size: var(--font-9);
  font-weight: $font-weight-black;
  cursor: pointer;
  box-shadow: var(--shadow-md);

  &:hover:not(:disabled) {
    transform: Translatey(-2px);
    box-shadow: var(--shadow-card);
    will-change: transform, filter, opacity;
    filter: Brightness(1.1);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    box-shadow: none;
  }
}
</style>
