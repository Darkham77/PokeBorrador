<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, onMounted, onUnmounted, useTemplateRef } from 'vue';

import { WORLD_CONSTANTS } from '@/logic/combat/spatialCoordinator';

import VirtualEntity from './VirtualEntity.vue';

const RIPPLE_OUTER_DURATION_SEC = 2.6;
const RIPPLE_INNER_DELAY_SEC = 1.3;
const FOAM_PULSE_DURATION_SEC = 2.2;
const DEFAULT_GROUND_RATIO = 0.92;
const PLAYER_ROCK_VIRTUAL_W = 340;
const PLAYER_ROCK_VIRTUAL_H = 88;
const PLAYER_ROCK_CENTER_X_FACTOR = 0.47;
const PLAYER_ROCK_TOP_SURFACE_RATIO = 0.44;
const ENEMY_RIPPLE_VIRTUAL_W = 150;
const ENEMY_RIPPLE_VIRTUAL_H = 54;
const ENEMY_RIPPLE_CENTER_RATIO = 0.5;
const PLAYER_TRAINER_ROCK_VIRTUAL_W = 150;
const PLAYER_TRAINER_ROCK_VIRTUAL_H = 54;
const PLAYER_TRAINER_ROCK_OFFSET_X_PX = -368;
const PLAYER_TRAINER_ROCK_OFFSET_Y_PX = 52;
const ENEMY_TRAINER_ROCK_VIRTUAL_W = 130;
const ENEMY_TRAINER_ROCK_VIRTUAL_H = 50;
const ENEMY_TRAINER_ROCK_OFFSET_X_PX = 295;
const ENEMY_TRAINER_ROCK_OFFSET_Y_PX = -38;

interface Props {
  p1Pos: { x: number; y: number };
  p2Pos: { x: number; y: number };
  playerBaseSize: number;
  enemyBaseSize: number;
  playerGroundY: string | number;
  enemyGroundY: string | number;
  showPlayerTrainerRock?: boolean;
  showEnemyTrainerRock?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  showPlayerTrainerRock: false,
  showEnemyTrainerRock: false
});

const foamRef = useTemplateRef<SVGElement>('foamRef');
const rippleOuterRef = useTemplateRef<SVGElement>('rippleOuterRef');
const rippleInnerRef = useTemplateRef<SVGElement>('rippleInnerRef');

const activeTweens: gsap.core.Tween[] = [];

function parseGroundRatio(value: string | number): number {
  const num = typeof value === 'number' ? value : parseFloat(value);
  if (!Number.isFinite(num)) return DEFAULT_GROUND_RATIO;
  return num > 1 ? num / 100 : num;
}

const scale = WORLD_CONSTANTS.OBJECT_SCALE;
const playerEntitySizePx = computed(() => props.playerBaseSize * scale);
const enemyEntitySizePx = computed(() => props.enemyBaseSize * scale);

const playerRockWidth = PLAYER_ROCK_VIRTUAL_W;
const playerRockHeight = PLAYER_ROCK_VIRTUAL_H;
const playerRockX = computed(
  () =>
    props.p1Pos.x +
    playerEntitySizePx.value * PLAYER_ROCK_CENTER_X_FACTOR -
    (playerRockWidth * scale) / 2
);
const playerRockY = computed(() => {
  const feetY = props.p1Pos.y + playerEntitySizePx.value * parseGroundRatio(props.playerGroundY);
  return feetY - playerRockHeight * scale * PLAYER_ROCK_TOP_SURFACE_RATIO;
});

const playerTrainerRockWidth = PLAYER_TRAINER_ROCK_VIRTUAL_W;
const playerTrainerRockHeight = PLAYER_TRAINER_ROCK_VIRTUAL_H;
const playerTrainerRockX = computed(
  () =>
    props.p1Pos.x +
    playerEntitySizePx.value * PLAYER_ROCK_CENTER_X_FACTOR +
    PLAYER_TRAINER_ROCK_OFFSET_X_PX -
    (playerTrainerRockWidth * scale) / 2
);
const playerTrainerRockY = computed(() => {
  const feetY =
    props.p1Pos.y +
    playerEntitySizePx.value * parseGroundRatio(props.playerGroundY) +
    PLAYER_TRAINER_ROCK_OFFSET_Y_PX;
  return feetY - playerTrainerRockHeight * scale * PLAYER_ROCK_TOP_SURFACE_RATIO;
});

const enemyRippleWidth = ENEMY_RIPPLE_VIRTUAL_W;
const enemyRippleHeight = ENEMY_RIPPLE_VIRTUAL_H;
const enemyRippleX = computed(
  () => props.p2Pos.x + enemyEntitySizePx.value / 2 - (enemyRippleWidth * scale) / 2
);
const enemyRippleY = computed(() => {
  const feetY = props.p2Pos.y + enemyEntitySizePx.value * parseGroundRatio(props.enemyGroundY);
  return feetY - enemyRippleHeight * scale * ENEMY_RIPPLE_CENTER_RATIO;
});

const enemyTrainerRockWidth = ENEMY_TRAINER_ROCK_VIRTUAL_W;
const enemyTrainerRockHeight = ENEMY_TRAINER_ROCK_VIRTUAL_H;
const enemyTrainerRockX = computed(
  () =>
    props.p2Pos.x +
    enemyEntitySizePx.value / 2 +
    ENEMY_TRAINER_ROCK_OFFSET_X_PX -
    (enemyTrainerRockWidth * scale) / 2
);
const enemyTrainerRockY = computed(() => {
  const feetY =
    props.p2Pos.y +
    enemyEntitySizePx.value * parseGroundRatio(props.enemyGroundY) +
    ENEMY_TRAINER_ROCK_OFFSET_Y_PX;
  return feetY - enemyTrainerRockHeight * scale * PLAYER_ROCK_TOP_SURFACE_RATIO;
});

onMounted(() => {
  if (foamRef.value) {
    activeTweens.push(
      gsap.to(foamRef.value, {
        scaleX: 1.04,
        scaleY: 1.07,
        opacity: 0.72,
        duration: FOAM_PULSE_DURATION_SEC,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
        transformOrigin: '50% 50%'
      })
    );
  }

  if (rippleOuterRef.value) {
    activeTweens.push(
      gsap.fromTo(
        rippleOuterRef.value,
        { scale: 0.65, opacity: 0.9, transformOrigin: '50% 50%' },
        {
          scale: 1.25,
          opacity: 0,
          duration: RIPPLE_OUTER_DURATION_SEC,
          repeat: -1,
          ease: 'power1.out'
        }
      )
    );
  }

  if (rippleInnerRef.value) {
    activeTweens.push(
      gsap.fromTo(
        rippleInnerRef.value,
        { scale: 0.65, opacity: 0.9, transformOrigin: '50% 50%' },
        {
          scale: 1.25,
          opacity: 0,
          duration: RIPPLE_OUTER_DURATION_SEC,
          delay: RIPPLE_INNER_DELAY_SEC,
          repeat: -1,
          ease: 'power1.out'
        }
      )
    );
  }
});

onUnmounted(() => {
  for (const tween of activeTweens) {
    tween.kill();
  }
  activeTweens.length = 0;
});
</script>

<template>
  <div class="water-battle-platforms">
    <!-- Rival: anillos de ondas y espuma en el agua -->
    <VirtualEntity
      class="enemy-water-ripple-entity"
      :z-index="'calc(var(--z-base) + 1)'"
      :x="enemyRippleX"
      :y="enemyRippleY"
      :w="enemyRippleWidth"
      :h="enemyRippleHeight"
    >
      <svg class="water-ripple-svg" viewBox="0 0 200 72" fill="none" aria-hidden="true">
        <ellipse
          cx="100"
          cy="38"
          rx="62"
          ry="18"
          fill="rgba(12, 74, 110, 0.28)"
          stroke="rgba(224, 242, 254, 0.72)"
          stroke-width="2.5"
        />
        <ellipse
          ref="rippleOuterRef"
          cx="100"
          cy="38"
          rx="76"
          ry="24"
          stroke="rgba(240, 249, 255, 0.9)"
          stroke-width="3"
        />
        <ellipse
          ref="rippleInnerRef"
          cx="100"
          cy="38"
          rx="76"
          ry="24"
          stroke="rgba(186, 230, 253, 0.85)"
          stroke-width="2.5"
        />
      </svg>
    </VirtualEntity>

    <!-- Entrenador rival (cuando hay NPC de pie): piedra plana semi-sumergida -->
    <VirtualEntity
      v-if="showEnemyTrainerRock"
      class="enemy-trainer-water-rock-entity"
      :z-index="'calc(var(--z-base) + 1)'"
      :x="enemyTrainerRockX"
      :y="enemyTrainerRockY"
      :w="enemyTrainerRockWidth"
      :h="enemyTrainerRockHeight"
    >
      <svg class="water-rock-svg" viewBox="0 0 360 128" fill="none" aria-hidden="true">
        <path
          d="M16 74 C12 96, 56 116, 178 118 C302 120, 348 100, 344 74 C341 56, 290 42, 180 42 C70 42, 20 54, 16 74 Z"
          fill="rgba(240, 249, 255, 0.5)"
          stroke="rgba(224, 242, 254, 0.9)"
          stroke-width="4"
        />
        <path
          d="M36 62 L32 82 C36 98, 96 110, 180 110 C264 110, 326 98, 328 80 L324 60 Z"
          fill="#475569"
          stroke="#1e293b"
          stroke-width="4"
          stroke-linejoin="round"
        />
        <path
          d="M36 62 C34 40, 96 24, 180 24 C264 24, 326 40, 324 60 C322 79, 264 89, 180 89 C96 89, 38 79, 36 62 Z"
          fill="#94a3b8"
          stroke="#1e293b"
          stroke-width="4"
          stroke-linejoin="round"
        />
        <path
          d="M66 56 C70 42, 118 32, 180 32 C238 32, 282 40, 292 52 C264 46, 224 44, 178 44 C126 44, 88 48, 66 56 Z"
          fill="#cbd5e1"
        />
      </svg>
    </VirtualEntity>

    <!-- Tu entrenador (cuando está de pie): piedra plana semi-sumergida -->
    <VirtualEntity
      v-if="showPlayerTrainerRock"
      class="player-trainer-water-rock-entity"
      :z-index="'calc(var(--z-base) + 1)'"
      :x="playerTrainerRockX"
      :y="playerTrainerRockY"
      :w="playerTrainerRockWidth"
      :h="playerTrainerRockHeight"
    >
      <svg class="water-rock-svg" viewBox="0 0 360 128" fill="none" aria-hidden="true">
        <path
          d="M16 74 C12 96, 56 116, 178 118 C302 120, 348 100, 344 74 C341 56, 290 42, 180 42 C70 42, 20 54, 16 74 Z"
          fill="rgba(240, 249, 255, 0.5)"
          stroke="rgba(224, 242, 254, 0.9)"
          stroke-width="4"
        />
        <path
          d="M36 62 L32 82 C36 98, 96 110, 180 110 C264 110, 326 98, 328 80 L324 60 Z"
          fill="#475569"
          stroke="#1e293b"
          stroke-width="4"
          stroke-linejoin="round"
        />
        <path
          d="M36 62 C34 40, 96 24, 180 24 C264 24, 326 40, 324 60 C322 79, 264 89, 180 89 C96 89, 38 79, 36 62 Z"
          fill="#94a3b8"
          stroke="#1e293b"
          stroke-width="4"
          stroke-linejoin="round"
        />
        <path
          d="M66 56 C70 42, 118 32, 180 32 C238 32, 282 40, 292 52 C264 46, 224 44, 178 44 C126 44, 88 48, 66 56 Z"
          fill="#cbd5e1"
        />
      </svg>
    </VirtualEntity>

    <!-- Jugador (entrenador + Pokémon): piedra plana semi-sumergida con espuma -->
    <VirtualEntity
      class="player-water-rock-entity"
      :z-index="'calc(var(--z-base) + 1)'"
      :x="playerRockX"
      :y="playerRockY"
      :w="playerRockWidth"
      :h="playerRockHeight"
    >
      <svg class="water-rock-svg" viewBox="0 0 360 128" fill="none" aria-hidden="true">
        <g ref="foamRef">
          <path
            d="M16 74C12 96 56 116 178 118C302 120 348 100 344 74C341 56 290 42 180 42C70 42 20 54 16 74Z"
            fill="rgba(240,249,255,.55)"
            stroke="rgba(224,242,254,.92)"
            stroke-width="4"
          />
          <ellipse cx="78" cy="108" rx="28" ry="6" fill="rgba(255,255,255,.65)" />
          <ellipse cx="268" cy="106" rx="34" ry="7" fill="rgba(255,255,255,.6)" />
        </g>
        <path
          d="M36 62L32 82C36 98 96 110 180 110C264 110 326 98 328 80L324 60Z"
          fill="#475569"
          stroke="#1e293b"
          stroke-width="4"
          stroke-linejoin="round"
        />
        <path
          d="M92 78L98 105M162 84L158 109M238 82L246 106M294 74L300 94"
          stroke="#334155"
          stroke-width="3"
        />
        <path
          d="M36 62C34 40 96 24 180 24C264 24 326 40 324 60C322 79 264 89 180 89C96 89 38 79 36 62Z"
          fill="#94a3b8"
          stroke="#1e293b"
          stroke-width="4"
          stroke-linejoin="round"
        />
        <path
          d="M66 56C70 42 118 32 180 32C238 32 282 40 292 52C264 46 224 44 178 44C126 44 88 48 66 56Z"
          fill="#cbd5e1"
        />
        <path
          d="M114 64L138 58L152 62M224 66L246 60L262 64"
          stroke="#64748b"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </VirtualEntity>
  </div>
</template>

<style scoped lang="scss">
.water-battle-platforms {
  position: absolute;
  z-index: calc(var(--z-base) + 1);
  inset: 0;
  pointer-events: none;
}

.water-ripple-svg,
.water-rock-svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}
</style>
