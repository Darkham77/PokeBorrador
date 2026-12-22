<script setup lang="ts">
/**
 * src/components/adventure/PreTravelModal.vue
 *
 * Pre-travel confirmation sheet shown for multi-leg Kanto 2D journeys (>1 route)
 * when `uiStore.autoTravel` is disabled. Displays only unlocked transport modes
 * and quick Repel status before launching travel.
 */

import { computed, ref, watch } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import {
  getAvailableTransportOptions,
  pickFastestTransportMode,
  type TransitCapabilities,
  type TravelTransportMode
} from '@/logic/adventure/transitEncounterEngine';

const props = defineProps<{
  readonly show: boolean;
  readonly destinationName: string;
  readonly legCount: number;
  readonly capabilities: TransitCapabilities;
  readonly allowFly: boolean;
  readonly repelSecs: number;
  readonly repelOwnedCount: number;
}>();

const emit = defineEmits<{
  (e: 'confirm', payload: { readonly mode: TravelTransportMode; readonly useRepel: boolean }): void;
  (e: 'cancel'): void;
}>();

const options = computed(() =>
  getAvailableTransportOptions(props.capabilities, { allowFly: props.allowFly })
);

const selectedMode = ref<TravelTransportMode>('walk');
const useRepel = ref(false);

watch(
  () => props.show,
  (isOpen) => {
    if (!isOpen) return;
    selectedMode.value = pickFastestTransportMode(props.capabilities, props.allowFly);
    useRepel.value = false;
  },
  { immediate: true }
);

const canToggleRepel = computed(() => props.repelSecs <= 0 && props.repelOwnedCount > 0);

function handleConfirm(): void {
  emit('confirm', { mode: selectedMode.value, useRepel: useRepel.value });
}
</script>

<template>
  <BaseModal
    id="kanto-pre-travel-modal"
    :show="props.show"
    title="Planificar viaje"
    emoji="🧭"
    max-width="440px"
    padding="compact"
    @close="emit('cancel')"
  >
    <div class="pre-travel-body">
      <div class="pre-travel-summary">
        <span class="pre-travel-dest">📍 {{ props.destinationName }}</span>
        <span class="pre-travel-legs">{{ props.legCount }} tramos</span>
      </div>

      <div class="pre-travel-section">
        <p class="pre-travel-label">Modo de transporte</p>
        <div class="pre-travel-modes">
          <button
            v-for="opt in options"
            :key="opt.mode"
            :id="`btn-pre-travel-mode-${opt.mode}`"
            type="button"
            class="pre-travel-mode-btn"
            :class="{ 'is-selected': selectedMode === opt.mode }"
            @click.stop="selectedMode = opt.mode"
          >
            <span class="pre-travel-mode-top">
              <span class="emoji">{{ opt.emoji }}</span>
              <span class="pre-travel-mode-name">{{ opt.label }}</span>
            </span>
            <span class="pre-travel-mode-hint">{{ opt.hint }}</span>
          </button>
        </div>
      </div>

      <div v-if="props.repelSecs > 0" class="pre-travel-buff-active">
        🛡️ Repelente activo ({{ Math.ceil(props.repelSecs / 60) }}m) — sin encuentros salvajes.
      </div>
      <label v-else-if="canToggleRepel" class="pre-travel-repel-toggle">
        <input v-model="useRepel" type="checkbox" />
        <span>🛡️ Usar Repelente en el camino (disponibles: {{ props.repelOwnedCount }})</span>
      </label>

      <div class="pre-travel-actions">
        <button
          id="btn-pre-travel-cancel"
          type="button"
          class="pre-travel-btn is-cancel"
          @click.stop="emit('cancel')"
        >
          Cancelar
        </button>
        <button
          id="btn-pre-travel-confirm"
          type="button"
          class="pre-travel-btn is-confirm"
          @click.stop="handleConfirm"
        >
          Iniciar viaje
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
.pre-travel-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: var(--white, #fff);
}

.pre-travel-summary {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  border-radius: 10px;
  background: #1e293b;
  border: 1px solid Rgb(148 163 184 / 25%);
}

.pre-travel-dest {
  font-weight: 800;
  font-size: 0.9rem;
}

.pre-travel-legs {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--amber-300, #fcd34d);
}

.pre-travel-label {
  margin: 0 0 6px;
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--gray, #94a3b8);
}

.pre-travel-modes {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pre-travel-mode-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  padding: 8px 11px;
  border-radius: 10px;
  border: 1px solid Rgb(148 163 184 / 28%);
  background: #0f172a;
  color: var(--white, #fff);
  text-align: left;
  cursor: pointer;

  &.is-selected {
    border-color: var(--amber-300, #fcd34d);
    background: #1e293b;
  }
}

.pre-travel-mode-top {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 800;
  font-size: 0.82rem;
}

.pre-travel-mode-hint {
  font-size: 0.7rem;
  color: var(--gray, #94a3b8);
}

.pre-travel-buff-active {
  padding: 7px 10px;
  border-radius: 8px;
  background: Rgb(16 185 129 / 15%);
  border: 1px solid Rgb(52 211 153 / 45%);
  font-size: 0.74rem;
  color: #a7f3d0;
}

.pre-travel-repel-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #1e293b;
  font-size: 0.76rem;
  cursor: pointer;
}

.pre-travel-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
}

.pre-travel-btn {
  padding: 8px 14px;
  border-radius: 10px;
  border: none;
  font-size: 0.8rem;
  font-weight: 800;
  cursor: pointer;

  &.is-cancel {
    background: #334155;
    color: var(--white, #fff);
  }

  &.is-confirm {
    background: #f59e0b;
    color: #020617;
  }
}
</style>
