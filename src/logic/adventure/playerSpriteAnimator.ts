import {
  DEFAULT_PLAYER_SKIN_ID,
  PLAYER_SKIN_CATALOG,
  type PlayerSkinId
} from '@/data/world/playerSkins';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import type { SpriteFacingDirection } from '@/types/world/regionPackage';

const PLAYER_MOTION_MODES = ['walk', 'bike', 'surf', 'fly'] as const;
export type PlayerMotionMode = (typeof PLAYER_MOTION_MODES)[number];
const PLAYER_SHEET_KINDS = ['walk', 'bike', 'surf'] as const;
export type PlayerSheetKind = (typeof PLAYER_SHEET_KINDS)[number];
export type SpriteFrameIndex = 0 | 1 | 2;

export interface PlayerMotionModeInput {
  readonly isHunting: boolean;
  readonly isMoving: boolean;
  readonly isFlying: boolean;
  readonly isSurfing: boolean;
  readonly hasBike: boolean;
}

interface SpritesheetLayout {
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

export const SPRITE_DIRECTION_INDEX: Readonly<Record<SpriteFacingDirection, number>> = {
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

const MOTION_STRIDE_PX: Readonly<Record<PlayerMotionMode, number>> = {
  walk: 18,
  bike: 24,
  surf: 26,
  fly: 64
};

export const PLAYER_SPRITE_SCALE_BY_MODE: Readonly<Record<PlayerMotionMode, number>> = {
  walk: OVERWORLD_PIXEL_SCALE,
  bike: OVERWORLD_PIXEL_SCALE,
  surf: OVERWORLD_PIXEL_SCALE,
  fly: OVERWORLD_PIXEL_SCALE
};

const RIDER_OFFSET_Y_BY_MODE: Readonly<Record<PlayerMotionMode, number>> = {
  walk: 0,
  bike: 0,
  surf: 0,
  fly: 0
};

const preloadedImageCache = new Map<string, HTMLImageElement>();
const skinPreloadPromises = new Map<PlayerSkinId, Promise<void>>();

export function resolvePlayerMotionMode(input: PlayerMotionModeInput): PlayerMotionMode {
  if (input.isMoving && input.isFlying) return 'fly';
  if (input.isSurfing) return 'surf';
  if (input.isHunting) return 'walk';
  if (input.hasBike) return 'bike';
  return 'walk';
}

export function resolvePlayerIdleFrame(mode: PlayerMotionMode): SpriteFrameIndex {
  return MOTION_IDLE_FRAMES[mode];
}

export function resolvePlayerSpriteScale(mode: PlayerMotionMode): number {
  return PLAYER_SPRITE_SCALE_BY_MODE[mode];
}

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

function resolvePlayerSheetUrl(skinId: PlayerSkinId, sheetKind: PlayerSheetKind): string {
  const skin = PLAYER_SKIN_CATALOG[skinId];
  return getAssetUrl(ASSET_TYPES.WORLD_KANTO, `trainers/${skin.folder}/${sheetKind}`);
}

export function resolvePlayerSpriteFrame(
  skinId: PlayerSkinId,
  mode: PlayerMotionMode,
  direction: SpriteFacingDirection,
  frame: SpriteFrameIndex
): ResolvedPlayerSpriteFrame {
  const layout = MODE_SHEET_LAYOUTS[mode];
  const dirIndex = SPRITE_DIRECTION_INDEX[direction];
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

export function resolvePlayerSkinPreviewFrame(skinId: PlayerSkinId): ResolvedPlayerSpriteFrame {
  return resolvePlayerSpriteFrame(skinId, 'walk', 'down', MOTION_IDLE_FRAMES.walk);
}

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
