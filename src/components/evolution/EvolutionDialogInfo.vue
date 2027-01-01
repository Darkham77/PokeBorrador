<script setup lang="ts">
import { computed, inject, ref, type Ref } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { useKeyboardRouter } from '@/composables/ui/useKeyboardRouter';

import type { EvolutionStep } from './evolutionTypes';

const props = withDefaults(
  defineProps<{
    step: EvolutionStep;
    oldName?: string;
    newName?: string;
    isCancelable?: boolean;
  }>(),
  {
    oldName: '',
    newName: '',
    isCancelable: true
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'cancel'): void;
}>();

const isProgressing = computed(() => props.step === 'intro' || props.step === 'flashing');
const isModalTop = inject<Ref<boolean>>('isModalTop', ref(true));
const EVOLUTION_KEYBOARD_PRIORITY = 10;
const { registerKeyboardHandler } = useKeyboardRouter();

registerKeyboardHandler(
  'modal',
  (e: KeyboardEvent): boolean => {
    if (!isModalTop.value) return false;
    if (props.step !== 'final' && props.step !== 'cancelled') return false;
    if (e.key !== ' ' && e.key !== 'Enter') return false;
    emit('close');
    return true;
  },
  EVOLUTION_KEYBOARD_PRIORITY
);
</script>

<template>
  <div class="evolution-info">
    <p v-if="isProgressing" class="status-text">¡{{ oldName }} está evolucionando!</p>

    <div v-if="step === 'cancelled'" class="result-text">
      <p class="status-text">¿Eh? ¡{{ oldName }} ha dejado de evolucionar!</p>
      <button id="btn-evolution-confirm-cancel" class="btn-confirm" @click.stop="emit('close')">
        CONTINUAR
      </button>
    </div>

    <div v-if="step === 'final'" class="result-text">
      <p>¡{{ oldName }} evolucionó a <span class="highlight">{{ newName }}</span>!</p>
      <button id="btn-evolution-confirm" class="btn-confirm" @click.stop="emit('close')">
        CONTINUAR
      </button>
    </div>

    <!-- Botón de cancelar evolución premium respetando el estándar -->
    <div v-if="isProgressing && isCancelable" class="cancel-container">
      <button id="btn-evolution-cancel" class="btn-vicio-secondary" @click.stop="emit('cancel')">
        <PVIcon name="error" :size="16" /> CANCELAR EVOLUCIÓN
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/components/_evolution-scene.scss' as *;
</style>
