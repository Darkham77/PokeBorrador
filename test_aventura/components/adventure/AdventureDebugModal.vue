<script setup lang="ts">
import BaseModal from '@/components/common/BaseModal.vue';

import { useMapLensStore } from '../../stores/mapLens.ts';
import { MAP_LENSES } from '../../types/map/mapLenses.ts';

const props = defineProps<{
  show: boolean;
}>();

const mapLensStore = useMapLensStore();

const emit = defineEmits<{
  (e: 'unlockAll'): void;
  (e: 'giveAllMOs'): void;
  (e: 'triggerSwarm'): void;
  (e: 'hardReset'): void;
  (e: 'close'): void;
}>();
</script>

<template>
  <BaseModal
    id="adv-debug-modal"
    :show="props.show"
    emoji="🐛"
    title="MENÚ DE DESARROLLO"
    max-width="400px"
    padding="raw"
    header-background="linear-gradient(180deg, var(--purple-500, #a855f7), var(--purple-700, #7e22ce))"
    title-color="var(--white)"
    accent-color="var(--purple-400)"
    @close="emit('close')"
  >
    <div class="debug-body">
      <p class="debug-section-label">Herramientas de Testeo</p>

      <div class="lens-section">
        <span class="lens-title">Capa / Lente Activa</span>
        <div class="lens-grid">
          <button
            v-for="lens in MAP_LENSES"
            :id="`adventure-debug-modal-btn-lens-${lens}`"
            :key="lens"
            v-gsap-hover="'button'"
            type="button"
            class="lens-btn"
            :class="{ 'is-active': mapLensStore.activeLens === lens }"
            @click="mapLensStore.setLens(lens)"
          >
            {{ lens }}
          </button>
        </div>
      </div>

      <button
        id="adventure-debug-modal-btn-descubrir-todo-kanto"
        v-gsap-hover="'button'"
        type="button"
        class="debug-action-btn"
        @click="emit('unlockAll')"
      >
        <span class="emoji debug-icon">🗺️</span>
        <span>Descubrir todo Kanto</span>
      </button>
      <button
        id="adventure-debug-modal-btn-obtener-todas-las-mos"
        v-gsap-hover="'button'"
        type="button"
        class="debug-action-btn"
        @click="emit('giveAllMOs')"
      >
        <span class="emoji debug-icon">🎒</span>
        <span>Obtener todas las MOs</span>
      </button>
      <button
        id="adventure-debug-modal-btn-forzar-enjambre"
        v-gsap-hover="'button'"
        type="button"
        class="debug-action-btn"
        @click="emit('triggerSwarm')"
      >
        <span class="emoji debug-icon">🔴</span>
        <span>Forzar Enjambre</span>
      </button>
      <button
        id="adventure-debug-modal-btn-borrar-partida"
        v-gsap-hover="'button'"
        type="button"
        class="debug-action-btn is-danger"
        @click="emit('hardReset')"
      >
        <span class="emoji debug-icon">🗑️</span>
        <span>BORRAR PARTIDA</span>
      </button>
    </div>

    <template #footer>
      <button
        id="adventure-debug-modal-btn-cerrar-debug"
        v-gsap-hover="'button'"
        type="button"
        class="debug-close-btn"
        @click="emit('close')"
      >
        Cerrar Debug
      </button>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.debug-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: $spacing-lg;
  background: var(--slate-900);
  color: var(--white);
}

.debug-section-label {
  margin: 0 0 $spacing-xs;
  color: var(--slate-400);
  font-size: var(--font-11);
  font-weight: $font-weight-bold;
  text-align: center;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.lens-section {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  padding-bottom: $spacing-sm;
  border-bottom: 1px solid var(--slate-700);
}

.lens-title {
  color: var(--slate-400);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  text-transform: uppercase;
}

.lens-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(3, 1fr);
}

.lens-btn {
  min-height: 36px;
  padding: $spacing-xs;
  border: 1px solid var(--slate-600);
  border-radius: $radius-md;
  background: var(--slate-800);
  color: var(--slate-200);
  font-size: var(--font-11);
  font-weight: $font-weight-bold;
  text-align: center;
  cursor: pointer;

  &:hover {
    background: var(--slate-700);
  }

  &.is-active {
    background: var(--purple-600);
    color: var(--white);
    border-color: var(--purple-400);
  }
}

.debug-action-btn {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  width: 100%;
  min-height: 44px;
  padding: $spacing-sm $spacing-md;
  border: 1px solid var(--slate-600);
  border-radius: $radius-lg;
  background: var(--slate-800);
  color: var(--white);
  font-size: var(--font-13);
  font-weight: $font-weight-bold;
  cursor: pointer;

  &:hover {
    background: var(--slate-700);
  }

  &.is-danger {
    background: Rgb(127 29 29 / 50%);
    color: var(--red-300);
    font-weight: $font-weight-black;
    margin-top: $spacing-xs;
    border-color: var(--red-800, #991b1b);

    &:hover {
      background: Rgb(153 27 27 / 75%);
    }
  }
}

.debug-icon {
  font-size: var(--font-20);
}

.debug-close-btn {
  width: 100%;
  min-height: 44px;
  padding: $spacing-sm $spacing-md;
  border: 1px solid var(--purple-400);
  border-radius: $radius-lg;
  background: var(--purple-600);
  color: var(--white);
  font-size: var(--font-14);
  font-weight: $font-weight-bold;
  cursor: pointer;

  &:hover {
    background: var(--purple-700, #7e22ce);
  }
}
</style>
