<script setup lang="ts">
import { useClipboard } from '@vueuse/core';
import { gsap } from 'gsap';
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import type { ITacticalReplayEngine } from '@/logic/battle/replay/tacticalReplayEngine.ts';
import { CLIPBOARD_COPIED_DUR_MS } from '@/logic/constants/visuals';

const props = defineProps<{
  engine: ITacticalReplayEngine;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'turn-change', turn: number): void;
}>();

const replayerBarRef = ref<HTMLElement | null>(null);
const copyIndicatorRef = ref<HTMLElement | null>(null);
const { copy, copied } = useClipboard({ copiedDuring: CLIPBOARD_COPIED_DUR_MS });
let autoPlayTween: gsap.core.Tween | null = null;

watch(copied, async (isCopied) => {
  if (isCopied) {
    await nextTick();
    if (copyIndicatorRef.value) {
      gsap.fromTo(
        copyIndicatorRef.value,
        { scale: 0.8, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.2 }
      );
    }
  }
});

const currentTurn = ref(props.engine.getCurrentTurn());
const totalTurns = computed(() => props.engine.getTotalTurns());
const isPlaying = ref(props.engine.isPlaying());
const isOver = computed(() => props.engine.isOver());
const battleCode = computed(() => props.engine.getRecord().battleCode);
const themeTitle = computed(() =>
  props.engine.getRecord().themeId.replace(/_/g, ' ').toUpperCase()
);

const turnLabel = computed(() => {
  const cur = String(currentTurn.value).padStart(2, '0');
  const tot = String(totalTurns.value).padStart(2, '0');
  return `TURNO ${cur} / ${tot}`;
});

function updateState(): void {
  currentTurn.value = props.engine.getCurrentTurn();
  isPlaying.value = props.engine.isPlaying();
  emit('turn-change', currentTurn.value);
}

function handleNextTurn(): void {
  const advanced = props.engine.nextTurn();
  updateState();
  if (!advanced && autoPlayTween) {
    stopAutoPlay();
  }
}

function handleRestart(): void {
  stopAutoPlay();
  props.engine.restart();
  updateState();
}

function startAutoPlay(): void {
  isPlaying.value = true;
  props.engine.play();

  autoPlayTween = gsap.to(
    {},
    {
      duration: 1.8,
      repeat: -1,
      onRepeat: () => {
        const advanced = props.engine.nextTurn();
        updateState();
        if (!advanced) {
          stopAutoPlay();
        }
      }
    }
  );
}

function stopAutoPlay(): void {
  isPlaying.value = false;
  props.engine.pause();
  if (autoPlayTween) {
    autoPlayTween.kill();
    autoPlayTween = null;
  }
}

function togglePlayPause(): void {
  if (isPlaying.value) {
    stopAutoPlay();
  } else {
    if (isOver.value) {
      props.engine.restart();
      updateState();
    }
    startAutoPlay();
  }
}

async function copyCode(): Promise<void> {
  await copy(battleCode.value);
}

function handleClose(): void {
  stopAutoPlay();
  emit('close');
}

onMounted(() => {
  if (replayerBarRef.value) {
    const REPLAYER_BAR_ENTRANCE_Y_PX = 40 as const;
    gsap.from(replayerBarRef.value, {
      y: REPLAYER_BAR_ENTRANCE_Y_PX,
      opacity: 0,
      duration: 0.4,
      ease: 'back.out(1.4)'
    });
  }
});

onUnmounted(() => {
  stopAutoPlay();
});
</script>

<template>
  <div id="battle-tactical-replayer-bar" ref="replayerBarRef" class="tactical-replayer-bar">
    <!-- Left Section: Match Info & Fog Badge -->
    <div class="replayer-info-section">
      <span class="theater-badge"><span class="emoji">🎭</span> TEATRO PVP</span>
      <span class="theme-badge">{{ themeTitle }}</span>
      <span class="fog-badge" title="Movimientos y objetos solo visibles una vez usados">
        <span class="emoji">🌫️</span> NIEBLA ACTIVA
      </span>
    </div>

    <!-- Center Section: Turn Stepper Controls -->
    <div class="replayer-controls-section">
      <button
        id="btn-replayer-restart"
        v-gsap-hover="'button'"
        class="ctrl-btn secondary"
        title="Reiniciar Repetición"
        @click="handleRestart"
      >
        <span class="emoji">↺</span> REINICIAR
      </button>

      <button
        id="btn-replayer-play-pause"
        v-gsap-hover="'button'"
        class="ctrl-btn primary"
        :title="isPlaying ? 'Pausar' : 'Reproducir'"
        @click="togglePlayPause"
      >
        <span v-if="isPlaying" class="emoji">⏸</span>
        <span v-else-if="isOver" class="emoji">↺</span>
        <PVIcon v-else name="play" :size="16" />
        {{ isPlaying ? 'PAUSA' : isOver ? 'REPETIR' : 'PLAY' }}
      </button>

      <button
        id="btn-replayer-next-turn"
        v-gsap-hover="'button'"
        class="ctrl-btn action"
        :disabled="isOver"
        title="Avanzar Siguiente Turno"
        @click="handleNextTurn"
      >
        SIGUIENTE <PVIcon name="play" :size="16" />
      </button>

      <div class="turn-counter">
        <span class="turn-val">{{ turnLabel }}</span>
      </div>
    </div>

    <!-- Right Section: Battle Code & Exit -->
    <div class="replayer-actions-section">
      <button
        id="btn-replayer-copy-code"
        v-gsap-hover="'button'"
        class="copy-code-btn"
        title="Copiar Battle Code"
        @click="copyCode"
      >
        <span class="code-lbl">{{ battleCode }}</span>
        <PVIcon name="clipboard" :size="16" class="copy-icon" />
        <span v-if="copied" ref="copyIndicatorRef" class="copy-indicator">¡COPIADO!</span>
      </button>

      <button
        id="btn-replayer-exit"
        v-gsap-hover="'button'"
        class="exit-btn"
        title="Salir del Teatro"
        @click="handleClose"
      >
        <span class="emoji">✕</span> SALIR
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.tactical-replayer-bar {
  position: absolute;
  bottom: 12px;
  left: 50%;
  z-index: var(--z-hud);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-lg;
  width: calc(100% - 32px);
  max-width: 1050px;
  padding: 10px 18px;
  border: 2px solid Rgb(234 179 8 / 50%);
  border-radius: $radius-xl;
  background: Rgb(15 23 42 / 94%);
  color: var(--slate-50);
  font-family: $font-family-pixel;
  transform: Translatex(-50%);
  backdrop-filter: Blur(8px);
  box-shadow: var(--shadow-card-elevated);
}

.replayer-info-section {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-sm;

  .theater-badge {
    padding: 4px 8px;
    border: 1px solid var(--amber-dark);
    border-radius: $radius-sm;
    background: var(--amber-dark);
    color: var(--yellow-light);
    font-size: var(--font-10);
  }

  .theme-badge {
    padding: 4px 8px;
    border: 1px solid var(--slate-700);
    border-radius: $radius-sm;
    background: var(--slate-800);
    color: var(--slate-400);
    font-size: var(--font-10);
  }

  .fog-badge {
    padding: 4px 8px;
    border: 1px dashed var(--slate-500);
    border-radius: $radius-sm;
    background: Rgb(71 85 105 / 60%);
    color: var(--slate-300);
    font-size: var(--font-10);
  }
}

.replayer-controls-section {
  display: flex;
  align-items: center;
  gap: $spacing-md-alt;

  .ctrl-btn {
    padding: 8px 14px;
    border: 1px solid transparent;
    border-radius: $radius-md;
    font-family: inherit;
    font-size: var(--font-11);
    font-weight: bold;
    cursor: pointer;

    &.primary {
      background: Linear-Gradient(180deg, var(--blue-500), var(--blue-500));
      color: var(--white);
      border-color: var(--blue-400);
    }

    &.action {
      background: Linear-Gradient(180deg, var(--emerald-500), var(--emerald-500));
      color: var(--white);
      border-color: var(--emerald-400);

      &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
    }

    &.secondary {
      background: var(--slate-700);
      color: var(--slate-300);
      border-color: var(--slate-600);
    }
  }

  .turn-counter {
    padding: 6px 12px;
    border: 1px solid var(--slate-800);
    border-radius: $radius-md;
    background: var(--slate-900);

    .turn-val {
      color: var(--amber-400);
      font-size: var(--font-11);
      letter-spacing: 1px;
    }
  }
}

.replayer-actions-section {
  display: flex;
  align-items: center;
  gap: $spacing-md-alt;

  .copy-code-btn {
    position: relative;
    display: flex;
    align-items: center;
    gap: $spacing-sm-alt;
    padding: 6px 12px;
    border: 1px solid var(--amber-dark);
    border-radius: $radius-md;
    background: var(--slate-900);
    color: var(--yellow-light);
    font-family: inherit;
    font-size: var(--font-10);
    cursor: pointer;

    .copy-indicator {
      position: absolute;
      top: -24px;
      right: 0;
      padding: 2px 6px;
      border-radius: $radius-sm;
      background: var(--emerald);
      color: var(--white);
      font-size: var(--font-9);
      box-shadow: var(--shadow-subtle);
    }
  }

  .exit-btn {
    padding: 6px 12px;
    border: 1px solid var(--rose);
    border-radius: $radius-md;
    background: var(--red-light);
    color: var(--white);
    font-family: inherit;
    font-size: var(--font-10);
    font-weight: bold;
    cursor: pointer;
  }
}

@media (width <= 768px) {
  .tactical-replayer-bar {
    flex-direction: column;
    gap: $spacing-md-alt;
  }
}
</style>
