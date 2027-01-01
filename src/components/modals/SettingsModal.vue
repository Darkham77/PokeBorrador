<script setup lang="ts">
import { computed, inject, onUnmounted, ref, useTemplateRef, watch, type Ref } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import { useModalChromeKeyboard } from '@/composables/ui/useModalChromeKeyboard';
import { useAudioStore } from '@/stores/audio';
import { useHudLayoutStore } from '@/stores/hudLayout';
import { useUIStore } from '@/stores/ui';
import {
  HUD_LAYOUT_PRESET_IDS,
  HUD_LAYOUT_PRESET_LABELS,
  HUD_WIDGET_IDS,
  HUD_WIDGET_LABELS,
  KEYBIND_ACTION_CONTEXT,
  KEYBIND_ACTION_IDS,
  KEYBIND_ACTION_LABELS,
  MENU_COLUMN_OPTIONS,
  SETTINGS_TAB_IDS,
  type KeybindActionId,
  type SettingsTabId
} from '@/types/ui/hudLayout';

interface Props {
  show?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  show: false
});

const emit = defineEmits<(e: 'close') => void>();

const uiStore = useUIStore();
const audioStore = useAudioStore();
const hudLayout = useHudLayoutStore();

const activeTab = ref<SettingsTabId>('general');
watch(
  () => uiStore.isTouchDevice,
  (isTouch) => {
    if (isTouch && activeTab.value === 'controls') {
      activeTab.value = 'general';
    }
  },
  { immediate: true }
);
const capturingAction = ref<KeybindActionId | null>(null);
const keybindConflictWarning = ref<string | null>(null);

const isModalTop = inject<Ref<boolean>>('isModalTop', ref(false));
const modalContainerRef = useTemplateRef<HTMLElement>('modalContainerRef');
const isChromeActive = computed(
  () => props.show && isModalTop.value && capturingAction.value === null
);
const visibleTabs = computed<readonly SettingsTabId[]>(() =>
  SETTINGS_TAB_IDS.filter((tab) => !uiStore.isTouchDevice || tab !== 'controls')
);

const cycleSettingsTab = (delta: 1 | -1): void => {
  const tabs = visibleTabs.value;
  if (tabs.length === 0) return;
  const idx = tabs.indexOf(activeTab.value);
  const baseIdx = idx === -1 ? 0 : idx;
  const nextTab = tabs[(baseIdx + delta + tabs.length) % tabs.length];
  if (nextTab) activeTab.value = nextTab;
};

useModalChromeKeyboard({
  isActive: isChromeActive,
  containerRef: modalContainerRef,
  onPrevTab: () => cycleSettingsTab(-1),
  onNextTab: () => cycleSettingsTab(1)
});

const overworldKeybindActions = KEYBIND_ACTION_IDS.filter(
  (id) => KEYBIND_ACTION_CONTEXT[id] !== 'battle'
);
const battleKeybindActions = KEYBIND_ACTION_IDS.filter(
  (id) => KEYBIND_ACTION_CONTEXT[id] === 'battle'
);

const sfxPct = computed(() => Math.round(audioStore.sfxVolume * 100));
const bgmPct = computed(() => Math.round(audioStore.bgmVolume * 100));
const currentZoom = computed(() => Math.round(uiStore.appZoom * 100));
const hudGlobalScalePct = computed(() => Math.round(hudLayout.globalScale * 100));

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

const handleGlobalHudScaleInput = (e: Event): void => {
  if (e.target) {
    hudLayout.setGlobalScale(Number((e.target as HTMLInputElement).value) / 100);
  }
};

const startHudEditMode = (): void => {
  hudLayout.setEditMode(true);
  emit('close');
};

const stopCapturing = (): void => {
  capturingAction.value = null;
  globalThis.removeEventListener('keydown', onCaptureKeyDown, true);
};

const onCaptureKeyDown = (e: KeyboardEvent): void => {
  if (!capturingAction.value) return;
  e.preventDefault();
  e.stopPropagation();

  if (e.key === 'Escape') {
    keybindConflictWarning.value = null;
    stopCapturing();
    return;
  }

  const normalized = e.key.trim().toLowerCase();
  if (!normalized) return;

  const targetContext = KEYBIND_ACTION_CONTEXT[capturingAction.value];
  const conflictingAction = KEYBIND_ACTION_IDS.find((actionId) => {
    if (actionId === capturingAction.value) return false;
    const ctx = KEYBIND_ACTION_CONTEXT[actionId];
    const sameScope = ctx === targetContext || ctx === 'global' || targetContext === 'global';
    return sameScope && hudLayout.keybinds[actionId] === normalized;
  });

  if (conflictingAction) {
    keybindConflictWarning.value = `La tecla "${formatKeyLabel(normalized)}" ya está asignada a "${KEYBIND_ACTION_LABELS[conflictingAction]}".`;
    return;
  }

  keybindConflictWarning.value = null;
  hudLayout.setKeybind(capturingAction.value, e.key);
  stopCapturing();
};

const startCapturing = (action: KeybindActionId): void => {
  keybindConflictWarning.value = null;
  stopCapturing();
  capturingAction.value = action;
  globalThis.addEventListener('keydown', onCaptureKeyDown, true);
};

onUnmounted(() => {
  stopCapturing();
});

const formatKeyLabel = (key: string): string => {
  if (key === ' ') return 'ESPACIO';
  return key.toUpperCase();
};
</script>

<template>
  <BaseModal
    :show="show"
    title="CONFIGURACIÓN"
    title-color="var(--yellow)"
    max-width="500px"
    variant="retro"
    @close="
      stopCapturing();
      emit('close');
    "
  >
    <div ref="modalContainerRef" class="settings-container">
      <!-- Tabs -->
      <div class="settings-tabs-row">
        <kbd v-if="!uiStore.isTouchDevice" class="modal-tab-keycap" aria-hidden="true">Q</kbd>
        <div
          class="settings-tabs"
          :class="{ 'is-touch-compact': uiStore.isTouchDevice }"
          role="tablist"
          aria-label="Secciones de configuración"
        >
          <button
            id="settings-tab-general"
            type="button"
            class="settings-tab-btn"
            :class="{ 'is-active': activeTab === 'general' }"
            @click="activeTab = 'general'"
          >
            General
          </button>
          <button
            id="settings-tab-hud"
            type="button"
            class="settings-tab-btn"
            :class="{ 'is-active': activeTab === 'hud' }"
            @click="activeTab = 'hud'"
          >
            HUD
          </button>
          <button
            id="settings-tab-audio"
            type="button"
            class="settings-tab-btn"
            :class="{ 'is-active': activeTab === 'audio' }"
            @click="activeTab = 'audio'"
          >
            Audio
          </button>
          <button
            v-if="!uiStore.isTouchDevice"
            id="settings-tab-controls"
            type="button"
            class="settings-tab-btn"
            :class="{ 'is-active': activeTab === 'controls' }"
            @click="activeTab = 'controls'"
          >
            Controles
          </button>
        </div>
        <kbd v-if="!uiStore.isTouchDevice" class="modal-tab-keycap" aria-hidden="true">E</kbd>
      </div>

      <!-- TAB: GENERAL -->
      <div v-if="activeTab === 'general'" class="tab-panel">
        <div class="zoom-section">
          <label for="settings-modal-input-1" class="zoom-label">
            Zoom de Modales / Vista Clásica: <span class="zoom-value">{{ currentZoom }}%</span>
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

        <div class="setting-section">
          <label class="setting-label">Modo Bajo Consumo:</label>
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
              :class="
                uiStore.lowPowerMode === 'enabled' ? 'btn-vicio-primary' : 'btn-vicio-neutral'
              "
              @click="uiStore.setLowPowerMode('enabled')"
            >
              ACTIVADO
            </button>
            <button
              id="settings-modal-btn-desactivado"
              type="button"
              class="btn-vicio-sm"
              :class="
                uiStore.lowPowerMode === 'disabled' ? 'btn-vicio-primary' : 'btn-vicio-neutral'
              "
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
            <span v-else>Efectos visuales y resolución completa en todas las pantallas.</span>
          </p>
        </div>

        <div class="setting-section">
          <label class="setting-label">Ocultar Pokémon en Mapa:</label>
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
        </div>

        <div class="setting-section">
          <label class="setting-label">Auto-combatir:</label>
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
        </div>
      </div>

      <!-- TAB: HUD Y DISEÑO -->
      <div v-else-if="activeTab === 'hud'" class="tab-panel">
        <div class="zoom-section">
          <label for="settings-hud-global-scale" class="zoom-label">
            Escala Global del HUD: <span class="zoom-value">{{ hudGlobalScalePct }}%</span>
          </label>
          <input
            id="settings-hud-global-scale"
            type="range"
            :value="hudGlobalScalePct"
            min="70"
            max="150"
            step="5"
            aria-label="Escala global del HUD"
            class="zoom-slider"
            @input="handleGlobalHudScaleInput"
          />
          <div class="zoom-labels">
            <span>70%</span>
            <span>100%</span>
            <span>150%</span>
          </div>
        </div>

        <div class="hud-edit-actions">
          <div class="setting-section">
            <label class="setting-label">Columnas del Menú:</label>
            <div class="power-buttons">
              <button
                v-for="cols in MENU_COLUMN_OPTIONS"
                :key="cols"
                :id="`settings-menu-cols-${cols}`"
                type="button"
                class="btn-vicio-sm"
                :class="hudLayout.menuColumns === cols ? 'btn-vicio-primary' : 'btn-vicio-neutral'"
                @click.stop="hudLayout.setMenuColumns(cols)"
              >
                {{ cols }} {{ cols === 1 ? 'Columna' : 'Columnas' }}
              </button>
            </div>
          </div>

          <button
            id="settings-hud-edit-mode-btn"
            type="button"
            class="btn-vicio-primary btn-vicio-full"
            @click.stop="startHudEditMode"
          >
            ✋ EDITAR DISEÑO DEL HUD (ARRASTRAR)
          </button>

          <div class="power-buttons">
            <button
              v-for="presetId in HUD_LAYOUT_PRESET_IDS"
              :key="presetId"
              :id="`settings-hud-preset-${presetId}`"
              type="button"
              class="btn-vicio-sm btn-vicio-neutral"
              @click.stop="hudLayout.applyPreset(presetId)"
            >
              {{ HUD_LAYOUT_PRESET_LABELS[presetId] }}
            </button>
          </div>
        </div>

        <div class="hud-widgets-list">
          <div v-for="widgetId in HUD_WIDGET_IDS" :key="widgetId" class="hud-widget-row">
            <div class="hud-widget-head">
              <label class="hud-widget-toggle">
                <input
                  :id="`settings-hud-visible-${widgetId}`"
                  type="checkbox"
                  :aria-label="`Mostrar ${HUD_WIDGET_LABELS[widgetId]}`"
                  :checked="hudLayout.widgets[widgetId].visible"
                  @change="
                    hudLayout.setWidgetVisible(
                      widgetId,
                      ($event.target as HTMLInputElement).checked
                    )
                  "
                />
                <span>{{ HUD_WIDGET_LABELS[widgetId] }}</span>
              </label>
              <span class="hud-widget-meta">
                {{ Math.round(hudLayout.widgets[widgetId].scale * 100) }}% ·
                {{ Math.round(hudLayout.widgets[widgetId].opacity * 100) }}%
              </span>
            </div>

            <div class="hud-widget-sliders">
              <label class="mini-slider-label">
                <span>Escala</span>
                <input
                  :id="`settings-hud-scale-${widgetId}`"
                  type="range"
                  min="70"
                  max="150"
                  step="5"
                  :aria-label="`Escala de ${HUD_WIDGET_LABELS[widgetId]}`"
                  :value="Math.round(hudLayout.widgets[widgetId].scale * 100)"
                  @input="
                    hudLayout.setWidgetScale(
                      widgetId,
                      Number(($event.target as HTMLInputElement).value) / 100
                    )
                  "
                />
              </label>
              <label class="mini-slider-label">
                <span>Opacidad</span>
                <input
                  :id="`settings-hud-opacity-${widgetId}`"
                  type="range"
                  min="40"
                  max="100"
                  step="5"
                  :aria-label="`Opacidad de ${HUD_WIDGET_LABELS[widgetId]}`"
                  :value="Math.round(hudLayout.widgets[widgetId].opacity * 100)"
                  @input="
                    hudLayout.setWidgetOpacity(
                      widgetId,
                      Number(($event.target as HTMLInputElement).value) / 100
                    )
                  "
                />
              </label>
            </div>
          </div>
        </div>

        <button
          id="settings-hud-reset-btn"
          type="button"
          class="btn-vicio-sm btn-vicio-neutral btn-vicio-full"
          @click.stop="hudLayout.resetLayout()"
        >
          RESTABLECER POSICIONES Y ESCALAS
        </button>
      </div>

      <!-- TAB: AUDIO -->
      <div v-else-if="activeTab === 'audio'" class="tab-panel">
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
      </div>

      <!-- TAB: CONTROLES -->
      <div v-else-if="!uiStore.isTouchDevice && activeTab === 'controls'" class="tab-panel">
        <p class="power-desc controls-intro">
          Hacé click en una tecla y presioná la nueva combinación (<strong>Esc</strong> para
          cancelar).
        </p>

        <p v-show="keybindConflictWarning" class="keybind-conflict-warning" role="alert">
          {{ keybindConflictWarning ?? '' }}
        </p>

        <div class="keybinds-group-title">Overworld / HUD</div>
        <div class="keybinds-list">
          <div v-for="actionId in overworldKeybindActions" :key="actionId" class="keybind-row">
            <span class="keybind-label">{{ KEYBIND_ACTION_LABELS[actionId] }}</span>
            <button
              :id="`settings-keybind-${actionId}`"
              type="button"
              class="keybind-btn"
              :class="{ 'is-capturing': capturingAction === actionId }"
              @click.stop="startCapturing(actionId)"
            >
              {{
                capturingAction === actionId
                  ? 'PRESIONÁ TECLA...'
                  : formatKeyLabel(hudLayout.keybinds[actionId])
              }}
            </button>
          </div>
        </div>

        <div class="keybinds-group-title">Combate</div>
        <div class="keybinds-list">
          <div v-for="actionId in battleKeybindActions" :key="actionId" class="keybind-row">
            <span class="keybind-label">{{ KEYBIND_ACTION_LABELS[actionId] }}</span>
            <button
              :id="`settings-keybind-${actionId}`"
              type="button"
              class="keybind-btn"
              :class="{ 'is-capturing': capturingAction === actionId }"
              @click.stop="startCapturing(actionId)"
            >
              {{
                capturingAction === actionId
                  ? 'PRESIONÁ TECLA...'
                  : formatKeyLabel(hudLayout.keybinds[actionId])
              }}
            </button>
          </div>
        </div>

        <button
          id="settings-keybinds-reset-btn"
          type="button"
          class="btn-vicio-sm btn-vicio-neutral btn-vicio-full"
          @click.stop="hudLayout.resetKeybinds()"
        >
          RESTABLECER TECLAS
        </button>
      </div>

      <div class="settings-actions">
        <button
          id="settings-save-close-btn"
          class="btn-vicio-primary btn-vicio-full"
          @click.stop="
            stopCapturing();
            emit('close');
          "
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

.settings-container {
  padding: 8px 16px 16px;
}

.settings-tabs-row {
  display: flex;
  align-items: center;
  gap: $spacing-sm-alt;
  margin-block-end: 16px;
}

.settings-tabs {
  display: grid;
  gap: $spacing-sm-alt;
  grid-template-columns: repeat(4, 1fr);
  flex: 1;

  &.is-touch-compact {
    grid-template-columns: repeat(3, 1fr);
  }
}

.settings-tab-btn {
  padding: 7px 6px;
  border: 1px solid Rgb(148 163 184 / 35%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 80%);
  color: var(--gray, #94a3b8);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  cursor: pointer;

  &.is-active {
    background: Rgb(250 204 21 / 16%);
    color: var(--yellow);
    border-color: var(--yellow);
  }
}

.tab-panel {
  max-height: 56dvh;
  overflow-y: auto;
  padding-right: 4px;
  margin-bottom: 14px;
}

.audio-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.bgm-label {
  margin-top: $spacing-sm;
}

.zoom-section {
  margin-bottom: 20px;
}

.zoom-label {
  display: block;
  color: var(--white);
  font-size: var(--font-12);
  font-weight: $font-weight-bold;
  line-height: 1.45;
  margin-bottom: 12px;
}

.zoom-value {
  color: var(--yellow);
  font-weight: $font-weight-extrabold;
}

.zoom-slider {
  width: 100%;
  height: 12px;
  margin: 6px 0;
  cursor: pointer;
  accent-color: var(--yellow);
}

.zoom-labels {
  @include pixelated;

  display: flex;
  justify-content: space-between;
  color: $gray;
  font-size: var(--font-8);
  margin-top: 6px;
}

.setting-section {
  margin-bottom: 20px;
}

.setting-label {
  display: block;
  color: var(--white);
  font-size: var(--font-12);
  font-weight: $font-weight-bold;
  margin-bottom: 8px;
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
  margin: 8px 0 0;
  color: $gray;
  font-size: var(--font-9);
  line-height: 1.35;
}

.hud-edit-actions {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  margin-bottom: 14px;
}

.hud-widgets-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  margin-bottom: 12px;
}

.hud-widget-row {
  padding: 8px 10px;
  border: 1px solid Rgb(148 163 184 / 25%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 75%);
}

.hud-widget-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: var(--white);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
  margin-bottom: 6px;
}

.hud-widget-toggle {
  display: inline-flex;
  align-items: center;
  gap: $spacing-sm-alt;
  cursor: pointer;
}

.hud-widget-meta {
  color: var(--yellow);
  font-size: var(--font-9);
}

.hud-widget-sliders {
  display: grid;
  gap: $spacing-md-alt;
  grid-template-columns: 1fr 1fr;
}

.mini-slider-label {
  display: flex;
  align-items: center;
  gap: $spacing-sm-alt;
  color: var(--gray, #94a3b8);
  font-size: var(--font-9);

  input {
    width: 100%;
    accent-color: var(--yellow);
  }
}

.controls-intro {
  margin: 0 0 12px;
}

.keybinds-group-title {
  color: var(--yellow);
  font-size: var(--font-9);
  font-weight: $font-weight-bold;
  margin-block: 10px 6px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.keybind-conflict-warning {
  padding: 6px 10px;
  border: 1px solid var(--red);
  border-radius: $radius-md;
  background: Rgb(239 68 68 / 15%);
  color: var(--white);
  font-size: var(--font-9);
  margin-block: 0 10px;
}

.keybinds-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
  margin-bottom: 12px;
}

.keybind-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 10px;
  border: 1px solid Rgb(148 163 184 / 22%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 75%);
}

.keybind-label {
  color: var(--white);
  font-size: var(--font-10);
  font-weight: $font-weight-bold;
}

.keybind-btn {
  min-width: 106px;
  padding: 5px 10px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-md;
  background: $slate-800;
  color: var(--yellow);
  font-size: var(--font-9);
  font-weight: $font-weight-extrabold;
  cursor: pointer;

  &.is-capturing {
    background: Rgb(16 185 129 / 20%);
    color: $emerald-400;
    border-color: $emerald-500;
  }
}

.settings-actions {
  margin-top: 8px;
}
</style>
