<script setup lang="ts">
import { gsap } from 'gsap';
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import {
  calculateFishingDifficulty,
  FISHING_DIFFICULTIES
} from '@/components/modals/fishingGameHelper';
import { MILLISECONDS_PER_SECOND } from '@/logic/constants/visuals';
import { gameBus } from '@/logic/events/gameBus';
import type { MinigameDifficulty } from '@/types/battle/battle';
import type { Pokemon } from '@/types/pokemon/pokemon';

const MINIGAME_SPAWN_PADDING_PX = 60;
const MINIGAME_MIN_DISTANCE_PX = 85;
const MINIGAME_MAX_POSITION_ATTEMPTS = 15;
const MINIGAME_FAIL_TIMER_BUFFER_MS = 150;
const MINIGAME_CONTAINER_SIZE_PX = 380;

const INITIAL_RING_SCALE = 3.0;
const RING_FADE_OUT_DURATION_SEC = 0.1;
const SUCCESS_SCALE_DURATION_SEC = 0.1;
const REMOVE_NOTE_DELAY_SEC = 0.1;
const FAIL_FEEDBACK_DELAY_SEC = 1;
const INITIAL_SPAWN_DELAY_SEC = 0.8;
const ICON_BOUNCE_Y_PX = -10;
const ICON_BOUNCE_DURATION_SEC = 1;
const DEFAULT_WILD_FISHING_LEVEL = 10 as const;

const DEFAULT_RARITY = 50;

interface Props {
  show?: boolean;
  pokemon: Pokemon;
  rarity?: number; // 1-100
  difficulty?: MinigameDifficulty | null;
  onWin?: ((difficulty: MinigameDifficulty) => void) | null;
  onFail?: (() => void) | null;
  onCloseCallback?: (() => void) | null;
}

const props = withDefaults(defineProps<Props>(), {
  show: false,
  rarity: DEFAULT_RARITY,
  difficulty: null,
  onWin: null,
  onFail: null,
  onCloseCallback: null
});

const emit = defineEmits<{
  (e: 'win', difficulty: MinigameDifficulty): void;
  (e: 'fail'): void;
  (e: 'close'): void;
}>();

const gameActive = ref(true);
const feedback = ref('');

let gameCall: gsap.core.Tween | null = null;
let iconTween: gsap.core.Tween | null = null;

const difficulty = computed<MinigameDifficulty>(() => {
  if (props.difficulty && props.difficulty in FISHING_DIFFICULTIES) {
    return props.difficulty;
  }
  return calculateFishingDifficulty(
    props.rarity || DEFAULT_RARITY,
    props.pokemon?.level || DEFAULT_WILD_FISHING_LEVEL
  );
});

const diffConfig = computed(() => FISHING_DIFFICULTIES[difficulty.value]);
const totalNotes = computed(() => diffConfig.value.notes);
const speedBase = computed(() => diffConfig.value.speedBase);
const hitWindow = computed(() => diffConfig.value.hitWindow);
const spawnInterval = computed(() => diffConfig.value.spawnInterval);

interface Note {
  id: number;
  x: number; // in px
  y: number; // in px
  startTime: number;
  clicked: boolean;
}

const activeNotes = ref<Note[]>([]);
const clickedNotesCount = ref(0);
const spawnedNotesCount = ref(0);
const activePositions = ref<{ x: number; y: number }[]>([]);
const activeTweens = new Map<number, gsap.core.Tween[]>();
const fishingIconRef = ref<HTMLElement | null>(null);

function getAnimationClockMs(): number {
  return performance.now();
}

function createGameplayTween(target: gsap.TweenTarget, vars: gsap.TweenVars): gsap.core.Tween {
  const tween = gsap.to(target, vars);
  const globalScale = gsap.globalTimeline.timeScale();
  if (globalScale > 0) tween.timeScale(1 / globalScale);
  return tween;
}

function scheduleGameplayDelay(delaySec: number, callback: () => void): gsap.core.Tween {
  const tween = gsap.delayedCall(delaySec, callback);
  const globalScale = gsap.globalTimeline.timeScale();
  if (globalScale > 0) tween.timeScale(1 / globalScale);
  return tween;
}

const spawnNext = async (): Promise<void> => {
  if (!gameActive.value || spawnedNotesCount.value >= totalNotes.value) return;

  spawnedNotesCount.value++;
  const noteId = spawnedNotesCount.value;

  // Anti-overlapping logic in pixels (380x380 container)
  const padding = MINIGAME_SPAWN_PADDING_PX;
  const minDistance = MINIGAME_MIN_DISTANCE_PX;
  let x: number;
  let y: number;
  let tooClose: boolean;
  let attempts = 0;

  do {
    tooClose = false;
    x = padding + Math.random() * (MINIGAME_CONTAINER_SIZE_PX - padding * 2);
    y = padding + Math.random() * (MINIGAME_CONTAINER_SIZE_PX - padding * 2);

    for (const pos of activePositions.value) {
      const dist = Math.sqrt((x - pos.x) ** 2 + (y - pos.y) ** 2);
      if (dist < minDistance) {
        tooClose = true;
        break;
      }
    }
    attempts++;
  } while (tooClose && attempts < MINIGAME_MAX_POSITION_ATTEMPTS);

  const myPos = { x, y };
  activePositions.value.push(myPos);

  const note: Note = {
    id: noteId,
    x,
    y,
    startTime: getAnimationClockMs(),
    clicked: false
  };

  activeNotes.value.push(note);

  // Fail timer if not clicked
  const failCall = scheduleGameplayDelay(
    (speedBase.value + MINIGAME_FAIL_TIMER_BUFFER_MS) / MILLISECONDS_PER_SECOND,
    () => {
      if (!note.clicked && gameActive.value) {
        activePositions.value = activePositions.value.filter((p) => p !== myPos);
        failGame('¡Perdiste el ritmo!');
      }
    }
  );

  // Visual Ring Animation
  await nextTick();
  const el = document.querySelector(`.rhythm-note[data-note-id="${noteId}"] .rhythm-ring`);
  if (el) {
    gsap.set(el, { scale: INITIAL_RING_SCALE, opacity: 0 });
    const ringAnim = createGameplayTween(el, {
      scale: 1.0,
      opacity: 1,
      duration: speedBase.value / MILLISECONDS_PER_SECOND,
      ease: 'none',
      onComplete: () => {
        gsap.to(el, { opacity: 0, duration: RING_FADE_OUT_DURATION_SEC });
      }
    });
    activeTweens.set(noteId, [failCall, ringAnim]);
  }

  gameCall = scheduleGameplayDelay(spawnInterval.value / MILLISECONDS_PER_SECOND, spawnNext);
};

const handleNoteClick = (note: Note): void => {
  if (note.clicked || !gameActive.value) return;

  if (note.id !== clickedNotesCount.value + 1) {
    failGame('¡Orden equivocado!');
    return;
  }

  const elapsed = getAnimationClockMs() - note.startTime;
  const accuracy = Math.abs(elapsed - speedBase.value);

  if (accuracy < hitWindow.value) {
    note.clicked = true;
    clickedNotesCount.value++;

    // Clear from active positions
    activePositions.value = activePositions.value.filter((p) => p.x !== note.x || p.y !== note.y);

    // Kill the fail timer and ring animation
    const tweens = activeTweens.get(note.id);
    if (tweens) {
      tweens.forEach((t) => t.kill());
      activeTweens.delete(note.id);
    }

    // Success animation
    const noteEl = document.querySelector(`.rhythm-note[data-note-id="${note.id}"]`);
    if (noteEl) {
      gsap.to(noteEl, { scale: 1.2, duration: SUCCESS_SCALE_DURATION_SEC, yoyo: true, repeat: 1 });
    }

    gsap.delayedCall(REMOVE_NOTE_DELAY_SEC, () => {
      activeNotes.value = activeNotes.value.filter((n) => n.id !== note.id);
      if (clickedNotesCount.value >= totalNotes.value) {
        finishGame(true);
      }
    });
  } else {
    failGame(accuracy < speedBase.value ? '¡Muy pronto!' : '¡Muy tarde!');
  }
};

const failGame = (msg: string): void => {
  if (!gameActive.value) return;
  gameActive.value = false;
  feedback.value = msg;
  gsap.delayedCall(FAIL_FEEDBACK_DELAY_SEC, () => finishGame(false));
};

const isFinished = ref(false);

const finishGame = (success: boolean): void => {
  if (isFinished.value) return;
  isFinished.value = true;
  gameActive.value = false;
  if (gameCall) gameCall.kill();
  activeTweens.forEach((tweens) => tweens.forEach((t) => t.kill()));
  activeTweens.clear();
  activePositions.value = [];

  gameBus.emit('MINIGAME_COMPLETED', { minigameId: 'fishing', success });
  if (success) {
    emit('win', difficulty.value);
  } else {
    emit('fail');
  }
  emit('close');
};

onMounted(async () => {
  gameCall = scheduleGameplayDelay(INITIAL_SPAWN_DELAY_SEC, spawnNext);

  await nextTick();
  if (fishingIconRef.value) {
    iconTween = gsap.to(fishingIconRef.value, {
      y: ICON_BOUNCE_Y_PX,
      duration: ICON_BOUNCE_DURATION_SEC,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut'
    });
  }
});

onUnmounted(() => {
  if (gameCall) gameCall.kill();
  if (iconTween) iconTween.kill();
  activeTweens.forEach((tweens) => tweens.forEach((t) => t.kill()));
  activeTweens.clear();
});

const handleCloseModal = (): void => {
  emit('close');
  props.onCloseCallback?.();
};
</script>

<template>
  <BaseModal
    id="fishing-modal"
    :show="show"
    title="RITMO DE PESCA"
    title-color="var(--yellow)"
    header-background="rgba(18, 19, 26, 0.95)"
    variant="retro"
    overlay="dark"
    max-width="440px"
    @close="handleCloseModal"
  >
    <template #header-icon>
      <span ref="fishingIconRef" class="fishing-icon"><PVIcon name="fishing" :size="16" /></span
      >&nbsp;
    </template>
    <div id="rhythm-container" class="rhythm-container">
      <!-- Background / Hint -->
      <div class="fishing-hint">
        <div class="fishing-text">
          <p>¡Algo picó el anzuelo! Hacé clic en orden <span>1, 2, 3...</span></p>
        </div>
      </div>

      <!-- Stats / Difficulty Row -->
      <div class="stats-row">
        <div
          class="stat-pill difficulty-pill"
          :style="{ borderColor: diffConfig.color, color: diffConfig.color }"
        >
          {{ diffConfig.label.toUpperCase() }}
        </div>
        <div class="stat-pill rhythm-counter pixel-text">
          NOTAS: {{ clickedNotesCount }} / {{ totalNotes }}
        </div>
      </div>

      <!-- Game Area (Fija 380x380 px) -->
      <div class="game-area">
        <div
          v-for="note in activeNotes"
          :key="note.id"
          class="rhythm-note"
          :class="{ success: note.clicked }"
          :style="{ left: `${note.x}px`, top: `${note.y}px` }"
          :data-note-id="note.id"
          @mousedown.stop="handleNoteClick(note)"
          @touchstart.prevent.stop="handleNoteClick(note)"
        >
          <div class="rhythm-circle">
            {{ note.id }}
          </div>
          <div class="rhythm-ring" />
        </div>
      </div>

      <!-- Feedback -->
      <div v-if="feedback" class="game-feedback pixel-text">
        {{ feedback }}
      </div>
    </div>
  </BaseModal>
</template>

<style lang="scss" scoped>
@use '@/styles/core/_mixins' as *;

.rhythm-container {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  padding: 12px 8px 16px;
}

.fishing-hint {
  display: flex;
  align-items: center;
  gap: $spacing-lg;
  width: 100%;
  padding: 10px 16px;
  border: 1px solid Rgb(10 132 255 / 20%);
  border-radius: $radius-2xl;
  background: Rgb(10 132 255 / 10%);
  margin-bottom: 12px;

  .fishing-text {
    width: 100%;
    text-align: center;
    p {
      margin: 0;
      color: var(--amber-300);
      font-size: var(--font-11);
      span {
        color: var(--yellow-light);
        font-weight: bold;
      }
    }
  }
}

.stats-row {
  display: flex;
  flex-wrap: nowrap;
  justify-content: center;
  gap: $spacing-sm;
  width: 100%;
  margin-bottom: 16px;
}

.stat-pill {
  @include pixelated;

  padding: 6px 12px;
  border: 1px solid Rgb(10 132 255 / 30%);
  border-radius: $radius-xl;
  background: Rgb(255 255 255 / 5%);
  color: var(--white);
  font-size: var(--font-9);
  white-space: nowrap;
}

.rhythm-counter {
  color: var(--white);
  font-size: var(--font-9);
  text-align: center;
  letter-spacing: 1px;
}

.game-area {
  position: relative;
  width: 380px;
  height: 380px;
  border: 2px solid Rgb(10 132 255 / 20%);
  border-radius: $radius-3xl;
  background: Rgb(0 0 0 / 40%);
  overflow: hidden;
  box-shadow: var(--shadow-2xl);
}

.rhythm-note {
  position: absolute;
  width: 70px;
  height: 70px;
  transform: Translate(-50%, -50%);
  cursor: pointer;
  user-select: none;
  touch-action: none;

  .rhythm-circle {
    @include pixelated;

    position: relative;
    z-index: calc(var(--z-map-floor) + 1);
    display: flex;
    justify-content: center;
    align-items: center;
    width: 100%;
    height: 100%;
    border: 3px solid var(--blue, #0a84ff);
    border-radius: 50%;
    background: Rgb(10 132 255 / 20%);
    color: var(--white);
    font-size: var(--font-16);
    box-shadow: var(--shadow-glow-amber);
  }

  .rhythm-ring {
    position: absolute;
    border: 4px solid Rgb(10 132 255 / 80%);
    border-radius: 50%;
    opacity: 0;
    inset: 0;
    pointer-events: none;
  }

  &.success .rhythm-circle {
    background: Rgb(34 197 94 / 20%);
    transform: Scale(1.2);
    border-color: var(--emerald);
    box-shadow: var(--shadow-glow-amber-lg);
  }
}

.game-feedback {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: var(--z-map-spawns);
  padding: 12px 24px;
  border: 1px solid Rgb(255 77 77 / 30%);
  border-radius: $radius-xl;
  background: Rgb(0 0 0 / 90%);
  color: var(--tag-breed);
  font-size: var(--font-14);
  text-align: center;
  transform: Translate(-50%, -50%);
  text-shadow: 0 0 10px Rgb(255 77 77 / 50%);
  box-shadow: var(--shadow-card);
}
</style>
