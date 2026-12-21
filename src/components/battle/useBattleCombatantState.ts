import gsap from 'gsap';
import { ref, computed, watch, onMounted, onUnmounted, type Ref, type ComputedRef } from 'vue';

import type { ItemId } from '@/data/inventory/items';
import type {
  AnimatedVariationId,
  AnimatedSpriteData
} from '@/data/pokemon/animatedSpriteDatabase';
import { WORLD_CONSTANTS } from '@/logic/combat/spatialCoordinator';
import {
  POKEBALL_SHADOW_CANVAS_WIDTH_PX,
  POKEBALL_SHADOW_CANVAS_HEIGHT_PX,
  SMOKE_PARTICLE_BURST_COUNT,
  SMOKE_PARTICLE_FADE_RATE,
  SMOKE_PARTICLE_EXPANSION_RATE,
  FLEE_SLIDE_DISTANCE_PX
} from '@/logic/constants/animations';
import { gameBus } from '@/logic/events/gameBus';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { useBattleStore } from '@/stores/battle/battle';
import { useCombatShadowStore } from '@/stores/battle/combatShadows';
import {
  type BattleCombatantProps,
  type BattleEscapeType,
  BATTLE_SEAT_SPECIAL_STATES,
  type BattleSeatSpecialState
} from '@/types/battle/battle';
import type { Pokemon } from '@/types/pokemon/pokemon';

import { animateCombatantTransform } from './helpers/combatantFeedbackAnims.ts';
import {
  resolveCombatantFeetPoints,
  type ResolvedFeetPoints
} from './helpers/combatantFeetHelper.ts';
import { useCombatantVisualSprite } from './useCombatantVisualSprite.ts';

const SMOKE_BASE_SPEED = 1.5;
const SMOKE_SPEED_VARIANCE = 3;
const SMOKE_INITIAL_Y_OFFSET_PX = -10;
const SMOKE_VY_UPWARD_BIAS = 1.5;
const SMOKE_BASE_SCALE = 1.0;
const SMOKE_SCALE_VARIANCE = 1.5;
const SMOKE_INITIAL_OPACITY = 0.9;
export const DEFAULT_FX_RADIUS_PX = 25;
export const FX_RADIUS_BOUND_MIN = 10;
export const FX_RADIUS_BOUND_MAX = 80;
export const FX_RADIUS_MULTIPLIER = 1.25;
const FLEE_SLIDE_DURATION_SEC = 0.45;

interface SmokeParticle {
  id: string | number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  scale: number;
  opacity: number;
}

// Persistent cache for Pokéball coordinates and raw coordinates
const pokeballCoordsCache = new Map<string, { top: string; left: string }>();
const rawCoordsCache = new Map<string, { x: number; y: number }>();

const BALL_VISIBLE_ANIM_STATES: ReadonlySet<BattleSeatSpecialState> =
  new Set<BattleSeatSpecialState>(BATTLE_SEAT_SPECIAL_STATES);

export interface UseBattleCombatantStateReturn {
  naturalSize: Ref<{ w: number; h: number }>;
  cacheKey: ComputedRef<string>;
  isFloating: ComputedRef<boolean>;
  isPlayer: ComputedRef<boolean>;
  isEnemy: ComputedRef<boolean>;
  imageUrl: ComputedRef<string>;
  getAttackAnimClass: ComputedRef<string>;
  pokeballShadowUrl: ComputedRef<string>;
  localGroundY: ComputedRef<string>;
  fxScale: ComputedRef<number>;
  fxRadius: ComputedRef<number>;
  debugShowPokeRadius: ComputedRef<boolean>;
  pokeballSize: ComputedRef<number>;
  isBallVisible: ComputedRef<boolean>;
  wasCaptured: Ref<boolean>;
  internalBallId: Ref<ItemId>;
  memorizedBallCoords: Ref<{ top: string; left: string }>;
  getSpriteFeetOrigin: () => string;
  getBallTargetCoords: () => { x: number; y: number };
  rawCoordsCache: Map<string, { x: number; y: number }>;
  handleImageError: (e: Event) => void;
  handleBallError: () => void;
  handleLoad: (e: Event) => void;
  smokeParticles: Ref<SmokeParticle[]>;
  isAnimated: ComputedRef<boolean>;
  frames: ComputedRef<number>;
  frameSize: ComputedRef<number>;
  scaleFactor: ComputedRef<number>;
  speciesSizeScale: ComputedRef<number>;
  displaySize: ComputedRef<number>;
  currentShadow: ComputedRef<unknown>;
  feetPoints: ComputedRef<ResolvedFeetPoints>;
  idleKey: ComputedRef<string | null>;
  variationKey: ComputedRef<AnimatedVariationId | null>;
  variationMeta: ComputedRef<AnimatedSpriteData | null>;
  runEscapeAnimation: (type: BattleEscapeType) => void;
}

export function useBattleCombatantState(
  props: BattleCombatantProps,
  emit: (e: 'load', size: { w: number; h: number }) => void,
  spriteRef: { value: HTMLElement | null }
): UseBattleCombatantStateReturn {
  const naturalSize = ref({ w: 0, h: 0 });
  const seatKey = computed(() => `${props.side}-${props.position.x}-${props.position.y}`);
  const cacheKey = computed(() => {
    if (props.pokemon?.uid) {
      return `${seatKey.value}-${props.pokemon.uid}`;
    }
    return `${seatKey.value}-${props.pokemon?.id || 'empty'}`;
  });

  const {
    isFloating,
    isPlayer,
    isEnemy,
    idleKey,
    variationKey,
    isAnimated,
    animatedMeta,
    variationMeta,
    frames,
    frameSize,
    scaleFactor,
    speciesSizeScale,
    displaySize,
    imageUrl
  } = useCombatantVisualSprite(props);

  const feetPoints = computed(() =>
    resolveCombatantFeetPoints(imageUrl.value, isAnimated.value, animatedMeta.value)
  );

  const resolvedIsFloating = computed(() => {
    if (feetPoints.value.isFlying !== undefined) {
      return feetPoints.value.isFlying;
    }
    return isFloating.value;
  });

  const getAttackAnimClass = computed(() => {
    if (!props.isAttacking || !props.activeMove) return '';
    const move = props.activeMove;
    if (move.side !== props.side) return '';
    if (move.cat === 'physical') return 'atk-physical';
    if (move.cat === 'special') return 'atk-special';
    if (move.cat === 'status') return 'atk-status';
    return 'atk-default';
  });

  const pokeballShadowUrl = computed(() => {
    if (typeof document === 'undefined') return '';
    const w = POKEBALL_SHADOW_CANVAS_WIDTH_PX,
      h = POKEBALL_SHADOW_CANVAS_HEIGHT_PX;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.fill();
    return `url(${canvas.toDataURL('image/png')})`;
  });

  const shadowStore = useCombatShadowStore();
  const battleStore = useBattleStore();
  const currentShadow = computed(() =>
    props.shadowKey ? shadowStore.activeShadows.get(props.shadowKey) : null
  );

  const localGroundY = computed(() => {
    // Ground line is fixed at 75% from top (= 25% from bottom of the entity box).
    // feetY from the DB is only used to ALIGN the sprite vertically (offset in the top calc).
    // It must NOT define where the ground line itself lives inside the entity box.
    const DEFAULT_GROUND_LINE_FALLBACK_PERCENT = '75%';

    const cached = pokeballCoordsCache.get(cacheKey.value);
    if (cached) return cached.top;
    return props.groundY || DEFAULT_GROUND_LINE_FALLBACK_PERCENT;
  });

  const fxScale = computed(() => props.baseSize / 100);

  const fxRadius = computed(() => {
    if (!animatedMeta.value) {
      return DEFAULT_FX_RADIUS_PX;
    }
    if (animatedMeta.value.bodyRadius === undefined) {
      throw new Error(
        `[useBattleCombatantState] bodyRadius is not defined in animated database for: ${props.pokemon?.id}`
      );
    }
    // bodyRadius [0-1] = half the body occupancy relative to the sprite frame.
    // The pokemon-atmosphere-wrapper has size displaySize * 2 px.
    // Radius as % of the wrapper = bodyRadius * 100 (so diameter = bodyRadius * 200%).
    return Math.max(
      FX_RADIUS_BOUND_MIN,
      Math.min(FX_RADIUS_BOUND_MAX, animatedMeta.value.bodyRadius * 100)
    );
  });

  // Exposed so the BattleCombatant template can show/hide the inline poke-radius debug guide
  // without importing battleStore directly in the component.
  const debugShowPokeRadius = computed(() => battleStore.debugShowPokeRadius);

  const stickyCoords = computed(() => {
    return { top: localGroundY.value, left: '50%' };
  });

  const isBallVisible = computed(() => {
    return (
      (props.animState !== undefined &&
        props.animState !== null &&
        BALL_VISIBLE_ANIM_STATES.has(props.animState)) ||
      !!props.isCaptureSuccess
    );
  });

  const wasCaptured = ref(false);
  const internalBallId = ref<ItemId>('pokeball');
  const memorizedBallCoords = ref({ top: '90%', left: '50%' });

  const pokeballSize = computed(() => {
    return isPlayer.value
      ? WORLD_CONSTANTS.POKEBALL_SIZE_PLAYER
      : WORLD_CONSTANTS.POKEBALL_SIZE_ENEMY;
  });

  const getSpriteFeetOrigin = (): string => {
    return `50% ${localGroundY.value}`;
  };

  const BALL_TARGET_Y_OFFSET_RATIO = 0.35;

  const getBallTargetCoords = (): { x: number; y: number } => {
    const ballHeight = pokeballSize.value;
    const targetX = 0;
    const targetY = -ballHeight * BALL_TARGET_Y_OFFSET_RATIO;

    return { x: targetX, y: targetY };
  };

  watch(
    () => [isBallVisible.value, stickyCoords.value] as const,
    ([visible]) => {
      if (visible) {
        internalBallId.value = props.ballId || 'pokeball';
        const newCoords = { ...stickyCoords.value };
        memorizedBallCoords.value = newCoords;
        pokeballCoordsCache.set(cacheKey.value, newCoords);
        rawCoordsCache.set(cacheKey.value, getBallTargetCoords());
      } else {
        const cached = pokeballCoordsCache.get(cacheKey.value);
        if (cached) {
          memorizedBallCoords.value = { ...cached };
        }
      }
    },
    { immediate: true, deep: true }
  );

  const handleImageError = (e: Event): void => {
    (e.target as HTMLImageElement).src = getAssetUrl(ASSET_TYPES.ENVIRONMENT, 'bush-1');
  };

  const handleBallError = (): void => {
    throw new Error(
      `[BattleCombatant] Failed to load Pokeball image asset for ID: ${props.ballId}`
    );
  };

  const handleLoad = (e: Event): void => {
    const target = e.target as HTMLImageElement;
    naturalSize.value = { w: target.naturalWidth, h: target.naturalHeight };
    emit('load', naturalSize.value);
  };

  // Escape Smoke Particles
  const smokeParticles = ref<SmokeParticle[]>([]);
  let activeSmokeTicker: (() => void) | null = null;

  const GSAP_TELEPORT_SCALEY_TARGET = 2.0;
  const GSAP_TELEPORT_SCALEX_TARGET = 0.1;
  const GSAP_TELEPORT_DURATION_SEC = 0.4;
  const GSAP_WHIRLWIND_ROTATION_DEG = 720;
  const GSAP_WHIRLWIND_Y_OFFSET_PX = -180;
  const GSAP_WHIRLWIND_X_OFFSET_PX = 200;
  const GSAP_WHIRLWIND_SCALE_TARGET = 0.1;
  const GSAP_WHIRLWIND_DURATION_SEC = 0.55;
  const GSAP_KNOCKBACK_SCALE_TARGET = 0.5;
  const GSAP_KNOCKBACK_DURATION_SEC = 0.35;
  const GSAP_FLEE_SCALE_TARGET = 0.7;

  const runEscapeAnimation = (type: BattleEscapeType): void => {
    if (!spriteRef.value) return;

    if (type === 'teleport') {
      gameBus.emit('PLAY_SOUND', 'flee');

      const tl = gsap.timeline();
      const tween = tl.to(spriteRef.value, {
        scaleY: GSAP_TELEPORT_SCALEY_TARGET,
        scaleX: GSAP_TELEPORT_SCALEX_TARGET,
        opacity: 0,
        filter: 'brightness(3) contrast(1.5)',
        duration: GSAP_TELEPORT_DURATION_SEC,
        ease: 'power3.in',
        onComplete: () => {
          if (spriteRef.value) {
            gsap.set(spriteRef.value, { clearProps: 'scale,transform,filter' });
          }
        }
      });
      const animKey = `escape-${props.side}`;
      gameBus.emit('REGISTER_TWEEN', { key: animKey, tween });
    } else if (type === 'whirlwind') {
      gameBus.emit('PLAY_SOUND', 'flee');

      const slideX =
        props.side === 'player' ? -GSAP_WHIRLWIND_X_OFFSET_PX : GSAP_WHIRLWIND_X_OFFSET_PX;
      const tween = gsap.to(spriteRef.value, {
        x: slideX,
        y: GSAP_WHIRLWIND_Y_OFFSET_PX,
        rotation: GSAP_WHIRLWIND_ROTATION_DEG,
        opacity: 0,
        scale: GSAP_WHIRLWIND_SCALE_TARGET,
        duration: GSAP_WHIRLWIND_DURATION_SEC,
        ease: 'power2.in',
        onComplete: () => {
          if (spriteRef.value) {
            gsap.set(spriteRef.value, { clearProps: 'scale,transform,x,y,rotation' });
          }
        }
      });
      const animKey = `escape-${props.side}`;
      gameBus.emit('REGISTER_TWEEN', { key: animKey, tween });
    } else if (type === 'knockback') {
      gameBus.emit('PLAY_SOUND', 'hitNormal');

      const slideX = props.side === 'player' ? -FLEE_SLIDE_DISTANCE_PX : FLEE_SLIDE_DISTANCE_PX;
      const tween = gsap.to(spriteRef.value, {
        x: slideX,
        scale: GSAP_KNOCKBACK_SCALE_TARGET,
        opacity: 0,
        duration: GSAP_KNOCKBACK_DURATION_SEC,
        ease: 'back.in(1.7)',
        onComplete: () => {
          if (spriteRef.value) {
            gsap.set(spriteRef.value, { clearProps: 'scale,transform,x' });
          }
        }
      });
      const animKey = `escape-${props.side}`;
      gameBus.emit('REGISTER_TWEEN', { key: animKey, tween });
    } else {
      gameBus.emit('PLAY_SOUND', 'flee');

      const count = SMOKE_PARTICLE_BURST_COUNT;
      const list: SmokeParticle[] = [];
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = SMOKE_BASE_SPEED + Math.random() * SMOKE_SPEED_VARIANCE;
        list.push({
          id: `smoke-${Temporal.Now.instant().epochMilliseconds}-${i}-${Math.random()}`,
          x: 0,
          y: SMOKE_INITIAL_Y_OFFSET_PX,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - SMOKE_VY_UPWARD_BIAS,
          scale: SMOKE_BASE_SCALE + Math.random() * SMOKE_SCALE_VARIANCE,
          opacity: SMOKE_INITIAL_OPACITY
        });
      }
      smokeParticles.value = list;

      const updateTicker = (): void => {
        let active = false;
        smokeParticles.value.forEach((p) => {
          p.x += p.vx;
          p.y += p.vy;
          p.opacity -= SMOKE_PARTICLE_FADE_RATE;
          p.scale += SMOKE_PARTICLE_EXPANSION_RATE;
          if (p.opacity > 0) active = true;
        });

        if (!active) {
          if (activeSmokeTicker && gsap?.ticker) {
            gsap.ticker.remove(activeSmokeTicker);
            activeSmokeTicker = null;
          }
          smokeParticles.value = [];
        }
      };
      activeSmokeTicker = updateTicker;
      if (gsap?.ticker) {
        gsap.ticker.add(updateTicker);
      }

      const slideX = props.side === 'player' ? -FLEE_SLIDE_DISTANCE_PX : FLEE_SLIDE_DISTANCE_PX;
      const tween = gsap.to(spriteRef.value, {
        x: slideX,
        opacity: 0,
        scale: GSAP_FLEE_SCALE_TARGET,
        duration: FLEE_SLIDE_DURATION_SEC,
        ease: 'power2.in',
        onComplete: () => {
          if (spriteRef.value) {
            gsap.set(spriteRef.value, { clearProps: 'scale,transform,x' });
          }
        }
      });
      const animKey = `escape-${props.side}`;
      gameBus.emit('REGISTER_TWEEN', { key: animKey, tween });
    }
  };

  const handleEscapeEvent = (e: Event): void => {
    const data = (e as CustomEvent).detail as
      | { side: string; pokemon?: Pokemon | null; type: BattleEscapeType }
      | undefined;
    if (
      data &&
      data.side === props.side &&
      (!data.pokemon || data.pokemon.uid === props.pokemon?.uid)
    ) {
      runEscapeAnimation(data.type || 'flee');
    }
  };

  const handleTransformEvent = (e: Event): void => {
    const data = (e as CustomEvent).detail as { side?: string } | undefined;
    if (data && data.side === props.side && spriteRef.value) {
      animateCombatantTransform(spriteRef.value);
    }
  };

  onMounted(() => {
    gameBus.on('TRIGGER_COMBATANT_ESCAPE', handleEscapeEvent);
    gameBus.on('PLAY_TRANSFORM', handleTransformEvent);
  });

  onUnmounted(() => {
    if (activeSmokeTicker && gsap?.ticker) {
      gsap.ticker.remove(activeSmokeTicker);
      activeSmokeTicker = null;
    }
    gameBus.off('TRIGGER_COMBATANT_ESCAPE', handleEscapeEvent);
    gameBus.off('PLAY_TRANSFORM', handleTransformEvent);
  });

  return {
    naturalSize,
    cacheKey,
    isFloating: resolvedIsFloating,
    isPlayer,
    isEnemy,
    imageUrl,
    getAttackAnimClass,
    pokeballShadowUrl,
    localGroundY,
    fxScale,
    fxRadius,
    debugShowPokeRadius,
    pokeballSize,
    isBallVisible,
    wasCaptured,
    internalBallId,
    memorizedBallCoords,
    getSpriteFeetOrigin,
    getBallTargetCoords,
    rawCoordsCache,
    handleImageError,
    handleBallError,
    handleLoad,
    smokeParticles,
    isAnimated,
    frames,
    frameSize,
    scaleFactor,
    speciesSizeScale,
    displaySize,
    currentShadow,
    feetPoints,
    idleKey,
    variationKey,
    variationMeta,
    runEscapeAnimation
  };
}
