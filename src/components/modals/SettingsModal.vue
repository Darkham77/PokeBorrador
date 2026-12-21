<script setup lang="ts">
import { computed } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import { useAudioStore } from '@/stores/audio';
import { useUIStore } from '@/stores/ui';

interface Props {
  show?: boolean;
}

withDefaults(defineProps<Props>(), {
  show: false
});

const emit = defineEmits<(e: 'close') => void>();

const uiStore = useUIStore();
const audioStore = useAudioStore();

const sfxPct = computed(() => Math.round(audioStore.sfxVolume * 100));
const bgmPct = computed(() => Math.round(audioStore.bgmVolume * 100));

const handleSfxInput = (e: Event): void => {
  if (e.target) {
    audioStore.setSfxVolume(Number((e.target as HTMLInputElement).value) / 100);
  }
};

const handleBgmInput = (e: Event): void => {
  if (e.target) {
    audioStore.setBgmVolume(Number((e.target as HTMLInputElement).value) / 100);
  }
};

const currentZoom = computed(() => {
  return Math.round(uiStore.appZoom * 100);
});

const updateZoom = (val: number): void => {
  const zoomVal = val / 100;
  const fn = Reflect.get(uiStore, 'setZoom') as ((v: number) => void) | undefined;
  if (typeof fn === 'function') fn(zoomVal);
  const winFn = Reflect.get(globalThis, 'updateZoom') as ((v: number) => void) | undefined;
  if (typeof winFn === 'function') winFn(val);
};

const handleZoomInput = (e: Event): void => {
  if (e.target) {
    updateZoom(Number((e.target as HTMLInputElement).value));
  }
};
</script>

<template>
  <BaseModal
    :show="show"
    title="CONFIGURACIÓN"
    title-color="var(--yellow)"
    header-background="Rgba(26, 28, 46, 1)"
    max-width="440px"
    variant="retro"
    @close="emit('close')"
  >
    <div class="settings-container">
      <div class="zoom-section">
        <label for="settings-modal-input-1" class="zoom-label">
          Zoom de la Interfaz: <span class="zoom-value">{{ currentZoom }}%</span>
        </label>

        <input
          id="settings-modal-input-1"
          type="range"
          :value="currentZoom"
          min="50"
          max="150"
          step="5"
          aria-label="Zoom de la interfaz"
          class="zoom-slider"
          @input="handleZoomInput"
        />

        <div class="zoom-labels">
          <span>50%</span>
          <span>100%</span>
          <span>150%</span>
        </div>
      </div>

      <div class="zoom-section">
        <div class="audio-header-row">
          <label for="settings-sfx-volume-slider" class="zoom-label">
            Efectos y Gritos: <span class="zoom-value">{{ sfxPct }}%</span>
          </label>
          <button
            id="settings-audio-mute-btn"
            type="button"
            class="btn-vicio-sm"
            :class="audioStore.isMuted ? 'btn-vicio-neutral' : 'btn-vicio-primary'"
            @click="audioStore.toggleMute()"
          >
            {{ audioStore.isMuted ? '🔇 SILENCIADO' : '🔊 AUDIO ON' }}
          </button>
        </div>

        <input
          id="settings-sfx-volume-slider"
          type="range"
          :value="sfxPct"
          min="0"
          max="100"
          step="5"
          aria-label="Volumen de efectos y gritos"
          class="zoom-slider"
          @input="handleSfxInput"
        />

        <label for="settings-bgm-volume-slider" class="zoom-label bgm-label">
          Música (BGM): <span class="zoom-value">{{ bgmPct }}%</span>
        </label>

        <input
          id="settings-bgm-volume-slider"
          type="range"
          :value="bgmPct"
          min="0"
          max="100"
          step="5"
          aria-label="Volumen de música"
          class="zoom-slider"
          @input="handleBgmInput"
        />
      </div>

      <div class="setting-section">
        <label class="setting-label"> Modo Bajo Consumo: </label>
        <div class="power-buttons">
          <button
            id="settings-auto-battle-on-btn"
            type="button"
            class="btn-vicio-sm"
            :class="uiStore.lowPowerMode === 'auto' ? 'btn-vicio-primary' : 'btn-vicio-neutral'"
            @click="uiStore.setLowPowerMode('auto')"
          >
            AUTO
          </button>
          <button
            id="settings-auto-battle-off-btn"
            type="button"
            class="btn-vicio-sm"
            :class="uiStore.lowPowerMode === 'enabled' ? 'btn-vicio-primary' : 'btn-vicio-neutral'"
            @click="uiStore.setLowPowerMode('enabled')"
          >
            ACTIVADO
          </button>
          <button
            id="settings-modal-btn-desactivado"
            type="button"
            class="btn-vicio-sm"
            :class="uiStore.lowPowerMode === 'disabled' ? 'btn-vicio-primary' : 'btn-vicio-neutral'"
            @click="uiStore.setLowPowerMode('disabled')"
          >
            DESACTIVADO
          </button>
        </div>
        <p class="power-desc">
          <span v-if="uiStore.lowPowerMode === 'auto'">
            Activo automáticamente si el ancho de pantalla es menor a 768px (Móviles).
          </span>
          <span v-else-if="uiStore.lowPowerMode === 'enabled'">
            Optimización forzada (Reduce resolución y simplifica efectos visuales).
          </span>
          <span v-else> Efectos visuales y resolución completa en todas las pantallas. </span>
        </p>
      </div>

      <div class="setting-section">
        <label class="setting-label"> Ocultar Pokémon en Mapa: </label>
        <div class="power-buttons">
          <button
            id="settings-modal-btn-activado"
            type="button"
            class="btn-vicio-sm"
            :class="uiStore.hideMapPokemon ? 'btn-vicio-primary' : 'btn-vicio-neutral'"
            @click="uiStore.setHideMapPokemon(true)"
          >
            ACTIVADO
          </button>
          <button
            id="settings-modal-btn-desactivado-2"
            type="button"
            class="btn-vicio-sm"
            :class="!uiStore.hideMapPokemon ? 'btn-vicio-primary' : 'btn-vicio-neutral'"
            @click="uiStore.setHideMapPokemon(false)"
          >
            DESACTIVADO
          </button>
        </div>
        <p class="power-desc">
          <span v-if="uiStore.hideMapPokemon">
            Oculta los Pokémon salvajes del mapa. Solo podrás verlos en el reporte de encuentros
            (botón Poké Ball).
          </span>
          <span v-else> Los Pokémon salvajes se muestran directamente sobre el mapa. </span>
        </p>
      </div>

      <div class="setting-section">
        <label class="setting-label"> Auto-combatir: </label>
        <div class="power-buttons">
          <button
            id="settings-modal-btn-activado-2"
            type="button"
            class="btn-vicio-sm"
            :class="uiStore.autoBattle ? 'btn-vicio-primary' : 'btn-vicio-neutral'"
            @click="uiStore.setAutoBattle(true)"
          >
            ACTIVADO
          </button>
          <button
            id="settings-modal-btn-desactivado-3"
            type="button"
            class="btn-vicio-sm"
            :class="!uiStore.autoBattle ? 'btn-vicio-primary' : 'btn-vicio-neutral'"
            @click="uiStore.setAutoBattle(false)"
          >
            DESACTIVADO
          </button>
        </div>
        <p class="power-desc">
          <span v-if="uiStore.autoBattle">
            Los encuentros salvajes iniciarán el combate automáticamente sin preguntar si deseas
            combatir o volver al mapa.
          </span>
          <span v-else>
            Pregunta si deseas combatir o volver al mapa al encontrar un Pokémon salvaje.
          </span>
        </p>
      </div>

      <div class="settings-actions">
        <button
          id="settings-save-close-btn"
          class="btn-vicio-primary btn-vicio-full"
          @click.stop="emit('close')"
        >
          GUARDAR Y CERRAR
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.audio-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.bgm-label {
  margin-top: $spacing-sm;
}

.settings-container {
  padding: 8px 16px 16px;
}

.zoom-section {
  margin-bottom: 24px;
}

.zoom-label {
  display: block;
  color: var(--white);
  font-size: var(--font-14);
  font-weight: $font-weight-bold;
  margin-bottom: 20px;
}

.zoom-value {
  color: var(--yellow);
  font-weight: $font-weight-extrabold;
}

.zoom-slider {
  width: 100%;
  height: 12px;
  margin: 10px 0;
  cursor: pointer;
  accent-color: var(--yellow);
}

.zoom-labels {
  @include pixelated;

  display: flex;
  justify-content: space-between;
  color: Rgb(255 255 255 / 20%);
  font-size: var(--font-8);
  margin-top: 16px;
}

.setting-section {
  margin-bottom: 32px;
}

.setting-label {
  display: block;
  color: var(--white);
  font-size: var(--font-14);
  font-weight: $font-weight-bold;
  margin-bottom: 12px;
}

.power-buttons {
  display: flex;
  gap: $spacing-sm;
  width: 100%;

  button {
    flex: 1;
  }
}

.power-desc {
  min-height: 26px;
  color: Rgb(255 255 255 / 50%);
  font-size: var(--font-9);
  line-height: 1.4;
  margin-top: 12px;
}
</style>
