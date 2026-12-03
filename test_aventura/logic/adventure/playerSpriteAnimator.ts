/**
 * test_aventura/logic/adventure/playerSpriteAnimator.ts
 *
 * PURE PLAYER SPRITE ANIMATION & PRELOAD SSoT FOR CROQUIS KANTO
 *
 * Centralizes valid frame cycles, idle poses, cumulative distance-locked step animation,
 * asset URL resolution, and eager in-memory preloading for all 4 traversal modes
 * (walk, bike, surf, fly) across all 4 cardinal directions (up, down, left, right).
 *
 * Guarantees:
 *   - Zero invalid frame indices (never requests non-existent frame 3).
 *   - Surf & Fly strictly cycle riding frames [0, 1], never frame 2 (dismount pose).
 *   - Distance-locked phase never resets at leg corners (zero ice-skating / sliding).
 *   - All 40 valid trainer PNGs are preloaded & decoded in memory for 0ms turns on 5G.
 */

import type { SpriteFacingDirection } from '../../types/map/poiTypes.ts';

export type PlayerMotionMode = 'walk' | 'bike' | 'surf' | 'fly';
export type SpriteFrameIndex = 0 | 1 | 2;

export interface PlayerMotionModeInput {
  readonly isHunting: boolean;
  readonly isMoving: boolean;
  readonly isFlying: boolean;
  readonly isSurfing: boolean;
  readonly hasBike: boolean;
}

const CARDINAL_DIRECTIONS: readonly SpriteFacingDirection[] = ['up', 'down', 'left', 'right'];

const MOTION_FRAME_CYCLES: Readonly<Record<PlayerMotionMode, readonly SpriteFrameIndex[]>> = {
  walk: [1, 0, 1, 2],
  bike: [0, 1, 0, 2],
  surf: [0, 1],
  fly: [0, 1]
};

const MOTION_IDLE_FRAMES: Readonly<Record<PlayerMotionMode, SpriteFrameIndex>> = {
  walk: 1,
  bike: 0,
  surf: 0,
  fly: 0
};

/**
 * Pixels of travel per sprite animation frame transition.
 * Tuned for 32px/tile GBA cadence so Red steps once per ~half-tile while walking
 * and pedals/bobs smoothly without sliding or hyper-flickering.
 */
const MOTION_STRIDE_PX: Readonly<Record<PlayerMotionMode, number>> = {
  walk: 18,
  bike: 24,
  surf: 26,
  fly: 64
};

/**
 * Per-mode visual scale factor so Red's character height on the bicycle matches
 * walking 1:1 (the 96x108 bike PNGs include wheels below/beside Red, shrinking his
 * head and torso by ~15-18% inside the shared 44px sprite box).
 */
export const PLAYER_SPRITE_SCALE_BY_MODE: Readonly<Record<PlayerMotionMode, number>> = {
  walk: 1,
  bike: 1.18,
  surf: 1,
  fly: 1
};

const SPRITES_BASE_URL = '/test_aventura/assets/sprites/trainers';

const preloadedImageCache = new Map<string, HTMLImageElement>();
let preloadPromise: Promise<void> | null = null;

/**
 * Resolves the active traversal sprite mode with strict priority:
 * flying > surfing (incl. aquatic hunting) > hunting on foot > biking > walking.
 */
export function resolvePlayerMotionMode(input: PlayerMotionModeInput): PlayerMotionMode {
  if (input.isMoving && input.isFlying) return 'fly';
  if (input.isSurfing) return 'surf';
  if (input.isHunting) return 'walk';
  if (input.hasBike) return 'bike';
  return 'walk';
}

/**
 * Returns the canonical resting/idle frame index for a motion mode.
 */
export function resolvePlayerIdleFrame(mode: PlayerMotionMode): SpriteFrameIndex {
  return MOTION_IDLE_FRAMES[mode];
}

/**
 * Returns the visual scale multiplier for Red's sprite in the given motion mode.
 */
export function resolvePlayerSpriteScale(mode: PlayerMotionMode): number {
  return PLAYER_SPRITE_SCALE_BY_MODE[mode];
}

/**
 * Resolves the active animation frame from cumulative travel distance (in world pixels).
 * Monotonic distance input ensures Red's stride continues smoothly across 1-tile corners.
 */
export function resolvePlayerStepFrame(
  mode: PlayerMotionMode,
  cumulativeDistancePx: number
): SpriteFrameIndex {
  const cycle = MOTION_FRAME_CYCLES[mode];
  const stride = MOTION_STRIDE_PX[mode];
  const safeDist = Number.isFinite(cumulativeDistancePx) ? Math.max(0, cumulativeDistancePx) : 0;
  const stepIndex = Math.floor(safeDist / stride) % cycle.length;
  return cycle[stepIndex]!;
}

/**
 * Builds the exact static asset URL for a valid (mode, direction, frame) tuple.
 */
export function resolvePlayerSpriteUrl(
  mode: PlayerMotionMode,
  direction: SpriteFacingDirection,
  frame: SpriteFrameIndex
): string {
  if (mode === 'walk') {
    return `${SPRITES_BASE_URL}/red_walk_${direction}_${frame}.png`;
  }
  return `${SPRITES_BASE_URL}/red_${mode}_${direction}_${frame}_v3.png`;
}

/**
 * Enumerates every valid sprite URL used by the animator (12 walk + 12 bike + 8 surf + 8 fly = 40).
 */
export function listAllValidPlayerSpriteUrls(): readonly string[] {
  const urls: string[] = [];
  const modes: readonly PlayerMotionMode[] = ['walk', 'bike', 'surf', 'fly'];
  for (const mode of modes) {
    const uniqueFrames = new Set<SpriteFrameIndex>([
      MOTION_IDLE_FRAMES[mode],
      ...MOTION_FRAME_CYCLES[mode]
    ]);
    for (const dir of CARDINAL_DIRECTIONS) {
      for (const frame of uniqueFrames) {
        urls.push(resolvePlayerSpriteUrl(mode, dir, frame));
      }
    }
  }
  return urls;
}

/**
 * Preloads and decodes all 40 valid trainer sprites into browser memory once.
 * Eliminates 5G network latency when Red turns corners so old-direction sprites never linger.
 */
export function preloadAllPlayerSprites(): Promise<void> {
  if (typeof globalThis.Image !== 'function') {
    return Promise.resolve();
  }
  if (preloadPromise) return preloadPromise;

  const urls = listAllValidPlayerSpriteUrls();
  preloadPromise = Promise.all(
    urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          if (preloadedImageCache.has(url)) {
            resolve();
            return;
          }
          const img = new globalThis.Image();
          img.decoding = 'async';
          const finish = (): void => {
            preloadedImageCache.set(url, img);
            resolve();
          };
          img.onload = () => {
            if (typeof img.decode === 'function') {
              void img.decode().then(finish).catch(finish);
            } else {
              finish();
            }
          };
          img.onerror = finish;
          img.src = url;
        })
    )
  ).then(() => undefined);

  return preloadPromise;
}
