/**
 * test_aventura/logic/adventure/playerSpriteAnimator.ts
 *
 * PURE PLAYER SPRITESHEET ANIMATION, UV CROPPING & LAZY PRELOAD SSoT FOR CROQUIS KANTO
 *
 * Centralizes valid frame cycles, idle poses, cumulative distance-locked step animation,
 * percentage-based GPU spritesheet cropping, and lazy per-skin preloading for all 4 traversal
 * modes (walk, bike, surf, fly) across all 4 cardinal directions (down, up, left, right).
 *
 * Sheet contract (uniform across every skin folder in `test_aventura/assets/sprites/trainers/<id>/`):
 *   - `walk.png`: 3 cols x 4 rows (48x48 cells; rows = down, up, left, right; cols = stepL, idle, stepR)
 *   - `bike.png`: 3 cols x 4 rows (64x64 cells; rows = down, up, left, right; cols = pedal frames)
 *   - `surf.png`: 4 cols x 1 row  (64x64 cells; cols = down, up, left, right; seated rider pose)
 *   - `fly` reuses `surf.png` so future flying/water/bike mounts can render cleanly underneath.
 */

import {
  DEFAULT_PLAYER_SKIN_ID,
  PLAYER_SKIN_CATALOG,
  type PlayerSkinId
} from '../../data/adventure/playerSkins.ts';
import type { SpriteFacingDirection } from '../../types/map/poiTypes.ts';

export type PlayerMotionMode = 'walk' | 'bike' | 'surf' | 'fly';
export type PlayerSheetKind = 'walk' | 'bike' | 'surf';
export type SpriteFrameIndex = 0 | 1 | 2;

export interface PlayerMotionModeInput {
  readonly isHunting: boolean;
  readonly isMoving: boolean;
  readonly isFlying: boolean;
  readonly isSurfing: boolean;
  readonly hasBike: boolean;
}

export interface SpritesheetLayout {
  readonly sheetKind: PlayerSheetKind;
  readonly cols: number;
  readonly rows: number;
  readonly cellWidthPx: number;
  readonly cellHeightPx: number;
  readonly directionAxis: 'row' | 'col';
}

export interface ResolvedPlayerSpriteFrame {
  readonly sheetUrl: string;
  readonly sheetKind: PlayerSheetKind;
  readonly cols: number;
  readonly rows: number;
  readonly col: number;
  readonly row: number;
  readonly viewportWidthPx: number;
  readonly viewportHeightPx: number;
  readonly offsetXPercent: number;
  readonly offsetYPercent: number;
  readonly visualScale: number;
  readonly riderOffsetYPx: number;
}

/**
 * Global overworld texel scale matching NPC sprites 1:1 (1 art pixel = 1 world pixel).
 * Every traversal mode renders its native cell dimensions (`48x48` walk, `64x64` bike/surf/fly)
 * so the trainer's head and body stay 100% identical to NPCs across all modes.
 */
export const OVERWORLD_PIXEL_SCALE = 1;

const PERCENT_FULL = 100;
const WALK_SHEET_COLS = 3;
const WALK_SHEET_ROWS = 4;
const WALK_CELL_PX = 48;
const BIKE_SHEET_COLS = 3;
const BIKE_SHEET_ROWS = 4;
const BIKE_CELL_PX = 64;
const SURF_SHEET_COLS = 4;
const SURF_SHEET_ROWS = 1;
const SURF_CELL_PX = 64;
const SKIN_SHEET_EXT = '.png';

const PLAYER_SHEET_KINDS: readonly PlayerSheetKind[] = ['walk', 'bike', 'surf'];

const DIRECTION_INDEX_MAP: Readonly<Record<SpriteFacingDirection, number>> = {
  down: 0,
  up: 1,
  left: 2,
  right: 3
};

const MODE_SHEET_LAYOUTS: Readonly<Record<PlayerMotionMode, SpritesheetLayout>> = {
  walk: {
    sheetKind: 'walk',
    cols: WALK_SHEET_COLS,
    rows: WALK_SHEET_ROWS,
    cellWidthPx: WALK_CELL_PX,
    cellHeightPx: WALK_CELL_PX,
    directionAxis: 'row'
  },
  bike: {
    sheetKind: 'bike',
    cols: BIKE_SHEET_COLS,
    rows: BIKE_SHEET_ROWS,
    cellWidthPx: BIKE_CELL_PX,
    cellHeightPx: BIKE_CELL_PX,
    directionAxis: 'row'
  },
  surf: {
    sheetKind: 'surf',
    cols: SURF_SHEET_COLS,
    rows: SURF_SHEET_ROWS,
    cellWidthPx: SURF_CELL_PX,
    cellHeightPx: SURF_CELL_PX,
    directionAxis: 'col'
  },
  fly: {
    sheetKind: 'surf',
    cols: SURF_SHEET_COLS,
    rows: SURF_SHEET_ROWS,
    cellWidthPx: SURF_CELL_PX,
    cellHeightPx: SURF_CELL_PX,
    directionAxis: 'col'
  }
};

const MOTION_FRAME_CYCLES: Readonly<Record<PlayerMotionMode, readonly SpriteFrameIndex[]>> = {
  walk: [1, 0, 1, 2],
  bike: [1, 0, 1, 2],
  surf: [0],
  fly: [0]
};

const MOTION_IDLE_FRAMES: Readonly<Record<PlayerMotionMode, SpriteFrameIndex>> = {
  walk: 1,
  bike: 1,
  surf: 0,
  fly: 0
};

/**
 * Pixels of travel per sprite animation frame transition.
 * Tuned for 32px/tile GBA cadence so the trainer steps once per ~half-tile while walking
 * and pedals smoothly without sliding or hyper-flickering.
 */
const MOTION_STRIDE_PX: Readonly<Record<PlayerMotionMode, number>> = {
  walk: 18,
  bike: 24,
  surf: 26,
  fly: 64
};

/**
 * Per-mode visual scale multiplier. Unified at 1.0 across all modes because every mode
 * renders at its native texel cell size (`OVERWORLD_PIXEL_SCALE = 1`), guaranteeing 1:1
 * parity with overworld NPCs and zero distortion.
 */
export const PLAYER_SPRITE_SCALE_BY_MODE: Readonly<Record<PlayerMotionMode, number>> = {
  walk: OVERWORLD_PIXEL_SCALE,
  bike: OVERWORLD_PIXEL_SCALE,
  surf: OVERWORLD_PIXEL_SCALE,
  fly: OVERWORLD_PIXEL_SCALE
};

/**
 * Vertical rider offset seam reserved for future mount layers rendered beneath seated poses.
 */
const RIDER_OFFSET_Y_BY_MODE: Readonly<Record<PlayerMotionMode, number>> = {
  walk: 0,
  bike: 0,
  surf: 0,
  fly: 0
};

const SPRITES_BASE_URL = '/test_aventura/assets/sprites/trainers';

const preloadedImageCache = new Map<string, HTMLImageElement>();
const skinPreloadPromises = new Map<PlayerSkinId, Promise<void>>();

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
 * Returns the visual scale multiplier for the trainer sprite in the given motion mode.
 */
export function resolvePlayerSpriteScale(mode: PlayerMotionMode): number {
  return PLAYER_SPRITE_SCALE_BY_MODE[mode];
}

/**
 * Resolves the active animation frame from cumulative travel distance (in world pixels).
 * Monotonic distance input ensures the stride continues smoothly across 1-tile corners.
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
 * Builds the static URL for a specific skin's spritesheet (`walk`, `bike`, or `surf`).
 */
function resolvePlayerSheetUrl(skinId: PlayerSkinId, sheetKind: PlayerSheetKind): string {
  const skin = PLAYER_SKIN_CATALOG[skinId];
  return `${SPRITES_BASE_URL}/${skin.folder}/${sheetKind}${SKIN_SHEET_EXT}`;
}

/**
 * Resolves the complete GPU spritesheet crop frame for a `(skin, mode, direction, frame)` tuple.
 */
export function resolvePlayerSpriteFrame(
  skinId: PlayerSkinId,
  mode: PlayerMotionMode,
  direction: SpriteFacingDirection,
  frame: SpriteFrameIndex
): ResolvedPlayerSpriteFrame {
  const layout = MODE_SHEET_LAYOUTS[mode];
  const dirIndex = DIRECTION_INDEX_MAP[direction];
  const col = layout.directionAxis === 'col' ? dirIndex : Math.min(frame, layout.cols - 1);
  const row = layout.directionAxis === 'row' ? dirIndex : 0;

  return {
    sheetUrl: resolvePlayerSheetUrl(skinId, layout.sheetKind),
    sheetKind: layout.sheetKind,
    cols: layout.cols,
    rows: layout.rows,
    col,
    row,
    viewportWidthPx: layout.cellWidthPx * OVERWORLD_PIXEL_SCALE,
    viewportHeightPx: layout.cellHeightPx * OVERWORLD_PIXEL_SCALE,
    offsetXPercent: col === 0 ? 0 : -(col / layout.cols) * PERCENT_FULL,
    offsetYPercent: row === 0 ? 0 : -(row / layout.rows) * PERCENT_FULL,
    visualScale: PLAYER_SPRITE_SCALE_BY_MODE[mode],
    riderOffsetYPx: RIDER_OFFSET_Y_BY_MODE[mode]
  };
}

/**
 * Resolves the idle front-facing preview frame for a skin (reuses `walk.png`, zero extra thumbnails).
 */
export function resolvePlayerSkinPreviewFrame(skinId: PlayerSkinId): ResolvedPlayerSpriteFrame {
  return resolvePlayerSpriteFrame(skinId, 'walk', 'down', MOTION_IDLE_FRAMES.walk);
}

/**
 * Builds the GPU-composited inline style for rendering a `ResolvedPlayerSpriteFrame`
 * inside a square `overflow: hidden` viewport box.
 */
export function buildSpritesheetImgStyle(frame: ResolvedPlayerSpriteFrame): {
  readonly width: string;
  readonly height: string;
  readonly transform: string;
} {
  return {
    width: `${frame.cols * PERCENT_FULL}%`,
    height: `${frame.rows * PERCENT_FULL}%`,
    transform: `translate3d(${frame.offsetXPercent}%, ${frame.offsetYPercent}%, 0)`
  };
}

/**
 * Lists the 3 sheet URLs (`walk`, `bike`, `surf`) belonging to a single skin.
 */
export function listPlayerSkinSheetUrls(skinId: PlayerSkinId): readonly string[] {
  return PLAYER_SHEET_KINDS.map((kind) => resolvePlayerSheetUrl(skinId, kind));
}

function preloadSingleSheetUrl(url: string): Promise<void> {
  if (typeof globalThis.Image !== 'function' || preloadedImageCache.has(url)) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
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
  });
}

/**
 * Lazily preloads and decodes the 3 spritesheets for a single skin once.
 * Eliminates network latency on mode/direction turns without loading unselected skins at boot.
 */
export function preloadPlayerSkinSprites(
  skinId: PlayerSkinId = DEFAULT_PLAYER_SKIN_ID
): Promise<void> {
  const existing = skinPreloadPromises.get(skinId);
  if (existing) return existing;

  const urls = listPlayerSkinSheetUrls(skinId);
  const promise = Promise.all(urls.map(preloadSingleSheetUrl)).then(() => undefined);
  skinPreloadPromises.set(skinId, promise);
  return promise;
}
