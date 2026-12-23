<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';
import { useBattleStore } from '@/stores/battle/battle';
import { useUIStore } from '@/stores/ui';

const MAX_ZOOM_LEVEL = 1.0;
const DEFAULT_MIN_ZOOM_LEVEL = 0.5;
const ZOOM_INCREMENT = 0.1;
const ZOOM_DECIMALS_FACTOR = 10;

const props = withDefaults(
  defineProps<{
    minZoom?: number;
  }>(),
  {
    minZoom: DEFAULT_MIN_ZOOM_LEVEL
  }
);

const battleStore = useBattleStore();
const uiStore = useUIStore();

const zoomIn = (): void => {
  const current = battleStore.debugZoom;
  if (current < MAX_ZOOM_LEVEL) {
    const nextZoom = Math.min(
      MAX_ZOOM_LEVEL,
      Math.round((current + ZOOM_INCREMENT) * ZOOM_DECIMALS_FACTOR) / ZOOM_DECIMALS_FACTOR
    );
    battleStore.debugZoom = nextZoom;
  }
};

const zoomOut = (): void => {
  const current = battleStore.debugZoom;
  const minAllowed = props.minZoom;
  if (current > minAllowed) {
    const nextZoom = Math.max(
      minAllowed,
      Math.round((current - ZOOM_INCREMENT) * ZOOM_DECIMALS_FACTOR) / ZOOM_DECIMALS_FACTOR
    );
    battleStore.debugZoom = nextZoom;
  }
};

const copyReplay = async (): Promise<void> => {
  const payload = battleStore.getCombatReplayPayload();
  if (!payload) {
    uiStore.notify('No hay combate activo para exportar', '⚠️');
    return;
  }
  const text = JSON.stringify(payload, null, 2);
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    }
    uiStore.notify('Replay de combate copiado al portapapeles', '📋');
  } catch (err) {
    console.error('Failed to copy replay to clipboard:', err);
  }
};
</script>

<template>
  <div class="camera-zoom-controls">
    <button
      id="camera-zoom-controls-btn-acercar-c-mara"
      class="zoom-btn"
      :disabled="battleStore.debugZoom >= MAX_ZOOM_LEVEL"
      title="Acercar cámara"
      @click.stop="zoomIn"
    >
      +
    </button>
    <button
      id="camera-zoom-controls-btn-alejar-c-mara"
      class="zoom-btn"
      :disabled="battleStore.debugZoom <= props.minZoom"
      title="Alejar cámara"
      @click.stop="zoomOut"
    >
      -
    </button>
    <button
      id="camera-zoom-controls-btn-copiar-replay-de-combate"
      class="zoom-btn"
      title="Copiar Replay de Combate"
      aria-label="Copiar replay de combate"
      @click.stop="copyReplay"
    >
      <PVIcon name="clipboard" :size="16" />
    </button>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.camera-zoom-controls {
  @include pixelated;

  position: absolute;
  bottom: 12px;
  left: 12px;
  z-index: calc(var(--z-base) + 40);
  display: flex;
  gap: $spacing-sm;
  pointer-events: auto;
}

.zoom-btn {
  @include btn-vicio('neutral', 'sm');

  display: flex;
  justify-content: center;
  align-items: center;
  width: 28px !important;
  height: 28px !important;
  padding: 0 !important;
  border-radius: $radius-sm;
  font-size: var(--font-10) !important;

  .emoji {
    font-size: var(--font-12);
    line-height: 1;
  }
}
</style>
