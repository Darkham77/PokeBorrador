<script setup lang="ts">
import { gsap } from 'gsap';
import { ref, onMounted, onUnmounted, computed } from 'vue';

import { gameBus } from '@/logic/events/gameBus';

const DIG_TILE_SCALE_IN = 0.9;
const DIG_TILE_ENTRY_DURATION_SEC = 0.15;
const DIG_FOSSIL_COUNTER_SCALE = 1.2;
const DIG_FOSSIL_COUNTER_DURATION_SEC = 0.3;
const DIG_FOSSIL_TILE_FLASH_DURATION_SEC = 0.2;
const DIG_OUTCOME_ANIM_DURATION_SEC = 0.5;
const DIG_PARTICLE_BASE_SCALE_OUT = 0.5;
const DEFAULT_ARCHAEOLOGY_GRID_SIZE = 5 as const;
const DEFAULT_ARCHAEOLOGY_MAX_ENERGY = 12 as const;
const DEFAULT_TOTAL_FOSSIL_PARTS = 3 as const;
const OUTCOME_CLOSE_DELAY_SEC = 1.2 as const;
const FAIL_GRID_OPACITY = 0.5 as const;
const DUST_PARTICLES_COUNT = 6 as const;
const DUST_DURATION_VARIANCE_SEC = 0.3 as const;
import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import type { Pokemon } from '@/types/pokemon/pokemon';

const fossilSprite = computed(() => {
  const idStr = String(props.pokemon?.id || '').toLowerCase();
  if (idStr === 'kabuto' || idStr === 'kabutops')
    return getAssetUrl(ASSET_TYPES.ITEM, 'domefossil');
  if (idStr === 'omanyte' || idStr === 'omastar')
    return getAssetUrl(ASSET_TYPES.ITEM, 'helixfossil');
  if (idStr === 'aerodactyl') return getAssetUrl(ASSET_TYPES.ITEM, 'oldamber');
  return getAssetUrl(ASSET_TYPES.ITEM, 'helixfossil'); // Fallback
});

import type { MinigameDifficulty } from '@/types/battle/battle';

interface Props {
  show?: boolean;
  pokemon: Pokemon;
  rarity?: number;
  difficulty?: MinigameDifficulty | null;
  onWin?: ((difficulty: MinigameDifficulty) => void) | null;
  onFail?: (() => void) | null;
  onCloseCallback?: (() => void) | null;
}

const props = withDefaults(defineProps<Props>(), {
  show: false,
  rarity: 0,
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

import {
  ARCHAEOLOGY_DIFFICULTIES,
  DEFAULT_ARCHAEOLOGY_RARITY,
  calculateArchaeologyDifficulty,
  generateArchaeologyGrid,
  getDistanceToNearestFossil,
  type ArchaeologyTile
} from './archaeologyGameHelper.ts';

// State
const difficulty = computed<MinigameDifficulty>(() => {
  if (props.difficulty && props.difficulty in ARCHAEOLOGY_DIFFICULTIES) {
    return props.difficulty;
  }
  return calculateArchaeologyDifficulty(props.rarity || DEFAULT_ARCHAEOLOGY_RARITY);
});

const gridSize = ref<number>(DEFAULT_ARCHAEOLOGY_GRID_SIZE);
const maxEnergy = ref<number>(DEFAULT_ARCHAEOLOGY_MAX_ENERGY);
const totalFossilParts = ref<number>(DEFAULT_TOTAL_FOSSIL_PARTS);

type Tile = ArchaeologyTile;

// State
const gridRef = ref<HTMLElement | null>(null);
const energyCounterRef = ref<HTMLElement | null>(null);
const grid = ref<Tile[]>([]);
const energy = ref<number>(DEFAULT_ARCHAEOLOGY_MAX_ENERGY);
const fossilsFound = ref(0);
const gameActive = ref(true);
const feedback = ref('¡Excavá las rocas con cuidado!');
const isFailed = ref(false);

function scheduleGameplayDelay(delaySec: number, callback: () => void): gsap.core.Tween {
  const tween = gsap.delayedCall(delaySec, callback);
  const globalScale = gsap.globalTimeline.timeScale();
  if (globalScale > 0) tween.timeScale(1 / globalScale);
  return tween;
}

// Initialize Game
function initGame(): void {
  const config = ARCHAEOLOGY_DIFFICULTIES[difficulty.value];
  gridSize.value = config.grid;
  maxEnergy.value = config.energy;
  totalFossilParts.value = config.parts;

  grid.value = generateArchaeologyGrid(gridSize.value, totalFossilParts.value);
  energy.value = maxEnergy.value;
  fossilsFound.value = 0;
  gameActive.value = true;
  isFailed.value = false;
  feedback.value = '¡Excavá las rocas con cuidado!';
}

// Handle Tile Dig
function handleTileClick(tile: Tile): void {
  if (!gameActive.value || tile.isDug) return;

  tile.isDug = true;
  if (!tile.isFossil) {
    energy.value--;
  }

  const GRID_SHAKE_OFFSET_PX = 3;
  const GRID_SHAKE_STEP_SEC = 0.05;
  const GRID_SHAKE_REPEAT_COUNT = 5;
  // Click Animation: Shake Grid slightly
  if (gridRef.value) {
    gsap.fromTo(
      gridRef.value,
      { x: -GRID_SHAKE_OFFSET_PX },
      {
        x: GRID_SHAKE_OFFSET_PX,
        duration: GRID_SHAKE_STEP_SEC,
        repeat: GRID_SHAKE_REPEAT_COUNT,
        yoyo: true,
        ease: 'none',
        onComplete: () => {
          if (gridRef.value) gsap.set(gridRef.value, { x: 0 });
        }
      }
    );
  }

  // Dig Animation on tile
  const tileEl = document.querySelector(`.tile[data-coord="${tile.r},${tile.c}"]`);
  if (tileEl) {
    gsap.fromTo(
      tileEl,
      { scale: DIG_TILE_SCALE_IN },
      { scale: 1, duration: DIG_TILE_ENTRY_DURATION_SEC, ease: 'power1.out' }
    );
    createDustParticles(tileEl);
  }

  if (tile.isFossil) {
    fossilsFound.value++;
    feedback.value = '¡Encontraste una pieza de fósil!';
    if (energyCounterRef.value) {
      gsap.fromTo(
        energyCounterRef.value,
        { scale: DIG_FOSSIL_COUNTER_SCALE },
        { scale: 1, duration: DIG_FOSSIL_COUNTER_DURATION_SEC }
      );
    }

    // Sparkle Animation on hit
    if (tileEl) {
      gsap.to(tileEl, {
        backgroundColor: '#fef08a',
        duration: DIG_FOSSIL_TILE_FLASH_DURATION_SEC,
        yoyo: true,
        repeat: 1
      });
    }

    if (fossilsFound.value >= totalFossilParts.value) {
      win();
      return;
    }
  } else {
    // Clue
    const dist = getDistanceToNearestFossil(grid.value, tile.r, tile.c);
    if (dist <= 1) {
      tile.clue = 'HOT';
      feedback.value = '¡Muy caliente! Hay un fósil cerca.';
    } else {
      tile.clue = 'COLD';
      feedback.value = 'Frío. Sigue buscando.';
    }
  }

  // Out of Energy Check
  if (energy.value <= 0 && fossilsFound.value < totalFossilParts.value) {
    fail();
  }
}

// Win sequence
function win(): void {
  gameActive.value = false;
  feedback.value = '¡FÓSIL EXCAVADO CON ÉXITO!';

  // Confetti / glow animation
  if (gridRef.value) {
    gsap.to(gridRef.value, {
      boxShadow: '0 0 40px rgba(234, 179, 8, 0.8)',
      duration: DIG_OUTCOME_ANIM_DURATION_SEC
    });
  }

  scheduleGameplayDelay(OUTCOME_CLOSE_DELAY_SEC, () => {
    gameBus.emit('MINIGAME_COMPLETED', { minigameId: 'archaeology', success: true });
    emit('win', difficulty.value);
    emit('close');
  });
}

// Fail sequence
function fail(): void {
  gameActive.value = false;
  isFailed.value = true;
  feedback.value = 'El fósil se ha desmoronado...';

  // Crack grid animation
  if (gridRef.value) {
    gsap.to(gridRef.value, {
      opacity: FAIL_GRID_OPACITY,
      filter: 'grayscale(1)',
      duration: DIG_OUTCOME_ANIM_DURATION_SEC
    });
  }

  scheduleGameplayDelay(OUTCOME_CLOSE_DELAY_SEC, () => {
    gameBus.emit('MINIGAME_COMPLETED', { minigameId: 'archaeology', success: false });
    emit('fail');
    emit('close');
  });
}

// Sparkle/Dust Generator
function createDustParticles(target: Element): void {
  const rect = target.getBoundingClientRect();
  const parent = target.parentElement;
  if (!parent) return;

  for (let i = 0; i < DUST_PARTICLES_COUNT; i++) {
    const DUST_PARTICLE_BORDER_RADIUS_PERCENT = 50;

    const particle = document.createElement('div');
    particle.className = 'dust-particle';
    particle.style.cssText = `
      position: absolute;
      width: 4px;
      height: 4px;
      background: var(--amber-dark);
      border-radius: ${DUST_PARTICLE_BORDER_RADIUS_PERCENT}%;
      pointer-events: none;
      left: ${rect.left - parent.getBoundingClientRect().left + rect.width / 2}px;
      top: ${rect.top - parent.getBoundingClientRect().top + rect.height / 2}px;
      z-index: var(--z-hud);
    `;
    parent.appendChild(particle);

    const DUST_VELOCITY_BASE = 20;
    const DUST_VELOCITY_VARIANCE = 40;
    const DUST_PARTICLE_TOP_OFFSET_PX = 20;
    const angle = Math.random() * Math.PI * 2;
    const velocity = DUST_VELOCITY_BASE + Math.random() * DUST_VELOCITY_VARIANCE;

    gsap.to(particle, {
      x: Math.cos(angle) * velocity,
      y: Math.sin(angle) * velocity - DUST_PARTICLE_TOP_OFFSET_PX, // push up slightly
      opacity: 0,
      scale: DIG_PARTICLE_BASE_SCALE_OUT,
      duration: DIG_OUTCOME_ANIM_DURATION_SEC + Math.random() * DUST_DURATION_VARIANCE_SEC,
      ease: 'power2.out',
      onComplete: () => particle.remove()
    });
  }
}

onMounted(() => {
  initGame();
});

onUnmounted(() => {
  gameActive.value = false;
});

const handleCloseModal = (): void => {
  emit('close');
  props.onCloseCallback?.();
};
</script>

<template>
  <BaseModal
    id="archaeology-modal"
    :show="show"
    title="EXCAVACIÓN ARQUEOLÓGICA"
    title-color="#eab308"
    header-background="rgba(43, 29, 14, 0.95)"
    variant="retro"
    overlay="dark"
    max-width="420px"
    @close="handleCloseModal"
  >
    <template #header-icon> <PVIcon name="fossil" :size="16" />&nbsp; </template>
    <div class="archaeology-container" :class="{ fail: isFailed }">
      <div class="archaeology-header">
        <p>Encontrá el fósil de <span>{{ totalFossilParts }} piezas</span> oculto en las rocas.</p>
      </div>

      <div class="stats-row">
        <div
          class="stat-pill difficulty-pill"
          :style="{
            borderColor: ARCHAEOLOGY_DIFFICULTIES[difficulty].color,
            color: ARCHAEOLOGY_DIFFICULTIES[difficulty].color
          }"
        >
          {{ ARCHAEOLOGY_DIFFICULTIES[difficulty].label.toUpperCase() }}
        </div>
        <div ref="energyCounterRef" class="stat-pill energy-counter">ENERGÍA: {{ energy }}</div>
        <div class="stat-pill">PIEZAS: {{ fossilsFound }} / {{ totalFossilParts }}</div>
      </div>

      <div
        id="archaeology-grid"
        ref="gridRef"
        class="archaeology-grid"
        :style="{
          gridTemplateColumns: `repeat(${gridSize}, 1fr)`,
          gridTemplateRows: `repeat(${gridSize}, 1fr)`
        }"
      >
        <div
          v-for="tile in grid"
          :key="`${tile.r}-${tile.c}`"
          class="tile"
          :class="{
            'is-dug': tile.isDug,
            'is-fossil': tile.isDug && tile.isFossil,
            'is-empty': tile.isDug && !tile.isFossil,
            'clue-hot': tile.isDug && tile.clue === 'HOT',
            'clue-cold': tile.isDug && tile.clue === 'COLD'
          }"
          :data-coord="`${tile.r},${tile.c}`"
          @mousedown.stop="handleTileClick(tile)"
        >
          <template v-if="tile.isDug">
            <img
              v-if="tile.isFossil"
              :src="fossilSprite"
              class="fossil-sprite pixelated"
              alt="Fósil"
              width="32"
              height="32"
            />
            <PVIcon
              v-else-if="tile.clue === 'HOT'"
              name="type_fire"
              :size="16"
              class="clue-tag hot"
            />
            <PVIcon
              v-else-if="tile.clue === 'COLD'"
              name="type_ice"
              :size="16"
              class="clue-tag cold"
            />
          </template>
          <template v-else>
            <div class="rock-texture" />
          </template>
        </div>
      </div>

      <div class="game-feedback pixel-text">
        {{ feedback }}
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.archaeology-container {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  padding: 12px 8px 16px;
}

.archaeology-header {
  text-align: center;
  margin-bottom: 16px;
  pointer-events: none;

  h3 {
    @include pixelated;

    color: var(--amber-dark);
    font-size: var(--font-14);
    margin-bottom: 8px;
    text-shadow: 0 0 10px Rgb(234 179 8 / 40%);
  }

  p {
    color: var(--amber-300);
    font-size: var(--font-12);
    span {
      color: var(--yellow-light);
      font-weight: bold;
    }
  }
}

.stats-row {
  display: flex;
  flex-wrap: nowrap;
  justify-content: center;
  gap: $spacing-sm;
  width: 100%;
  margin-bottom: 20px;
}

.stat-pill {
  @include pixelated;

  padding: 6px 10px;
  border: 1px solid Rgb(234 179 8 / 30%);
  border-radius: $radius-xl;
  background: Rgb(255 255 255 / 5%);
  color: var(--white);
  font-size: var(--font-8);
  white-space: nowrap;
}

.archaeology-grid {
  position: relative;
  display: grid;
  gap: $spacing-sm-alt;
  grid-template-columns: repeat(5, 1fr);
  grid-template-rows: repeat(5, 1fr);
  width: 300px;
  height: 300px;
  padding: 8px;
  border: 2px solid var(--amber-dark);
  border-radius: $radius-2xl;
  background: Rgb(24 15 6 / 50%);
}

.tile {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  border: 1px solid #451a03;
  border-radius: $radius-lg;
  background: var(--amber-dark);
  cursor: pointer;
  overflow: hidden;

  &:hover:not(.is-dug) {
    background: var(--amber-dark);
  }

  .rock-texture {
    position: absolute;
    border: 1px solid var(--amber-dark);
    border-radius: $radius-sm;
    background: var(--amber-dark);
    inset: 4px;
  }

  &.is-dug {
    background: var(--darker);
    border-color: var(--dark);
    cursor: default;
  }

  &.is-fossil {
    background: var(--yellow-light);
    box-shadow: var(--shadow-inset-md);
    .fossil-sprite {
      @include sprite-render;

      width: 32px;
      height: 32px;
      object-fit: contain;
    }
  }

  .clue-tag {
    @include pixelated;

    font-size: var(--font-10);
    font-weight: bold;

    &.hot {
      color: var(--rose);
    }

    &.cold {
      color: var(--blue-400);
    }
  }
}

.game-feedback {
  min-height: 20px;
  color: var(--amber-300);
  font-size: var(--font-11);
  text-align: center;
  margin-top: 20px;
}
</style>
