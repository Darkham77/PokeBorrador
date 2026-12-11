/**
 * test_aventura/logic/map/canvasImageLoader.ts
 *
 * CANONICAL 2D CANVAS TILE & PREFAB ASSET LOADER (SSoT)
 * Dedicated image loading, caching, and strict SSoT URL resolution via
 * `CANONICAL_ASSETS_BY_ID` (zero fallback chains or legacy mirrors).
 */

import { logger } from '@/logic/utils/logger';

import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import {
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_RASTER_TILE_KEY_PREFIX
} from '../../data/map/officialKantoTileSemantics.ts';
import type { AssetFlipFlags, AssetRotationDeg } from '../../types/map/canonicalAssetTypes.ts';
import { getCanonicalAssetFlip, resolveCanonicalAssetUrl } from './canonicalAssetsRegistry.ts';

export type CachedTileDrawable = HTMLImageElement | HTMLCanvasElement;

const OFFICIAL_RASTER_URL: string = new URL(
  '../../assets/raw/kanto_full_official.png',
  import.meta.url
).href;
const OFFICIAL_RASTER_SOURCE_TILE_PX = 16;

/**
 * Props painted flat on the ground under everything standing: cycling lane stripes and official
 * FireRed tiles cut from the raster (the backdrop margin continues FireRed forests with them).
 */
export function isGroundDecalPrefab(prefabFile: string): boolean {
  return (
    prefabFile.startsWith('poke_cycling_lane_') ||
    prefabFile.startsWith(OFFICIAL_RASTER_TILE_KEY_PREFIX)
  );
}

export const SPRITE_MIP_SCALES = ['quarter', 'eighth'] as const;
export type SpriteMipScale = (typeof SPRITE_MIP_SCALES)[number];

const MIP_FACTOR_QUARTER = 0.25;
const MIP_FACTOR_EIGHTH = 0.125;
const MIN_MIP_DIMENSION_PX = 1;
const CANVAS_ORIGIN_PX = 0;
const RELEASED_CANVAS_SIZE_PX = 0;

export const SPRITE_MIP_FACTORS: Readonly<Record<SpriteMipScale, number>> = {
  quarter: MIP_FACTOR_QUARTER,
  eighth: MIP_FACTOR_EIGHTH
};

export interface DecodedFlippedSpriteKey {
  readonly baseFile: string;
  readonly flipX: boolean;
  readonly flipY: boolean;
  readonly rotationDeg?: AssetRotationDeg;
}

const FLIP_SUFFIX_XY = '#fxy';
const FLIP_SUFFIX_X = '#fx';
const FLIP_SUFFIX_Y = '#fy';
const ROT_SUFFIX_CW = '#r90';
const ROT_SUFFIX_HALF = '#r180';
const ROT_SUFFIX_CCW = '#r270';

const ROT_DEG_NONE: AssetRotationDeg = 0;
const ROT_DEG_CW: AssetRotationDeg = 90;
const ROT_DEG_HALF: AssetRotationDeg = 180;
const ROT_DEG_CCW: AssetRotationDeg = 270;

const imageCache = new Map<string, CachedTileDrawable>();
const baseImageCache = new Map<string, HTMLImageElement>();
const inflightBaseLoads = new Map<string, Promise<HTMLImageElement | null>>();
const spriteMipCache: Readonly<Record<SpriteMipScale, Map<string, CachedTileDrawable>>> = {
  quarter: new Map<string, CachedTileDrawable>(),
  eighth: new Map<string, CachedTileDrawable>()
};

function isHtmlImage(drawable: CachedTileDrawable): drawable is HTMLImageElement {
  if (typeof HTMLImageElement !== 'undefined' && drawable instanceof HTMLImageElement) {
    return true;
  }
  return 'naturalWidth' in drawable;
}

function isHtmlCanvas(drawable: CachedTileDrawable): drawable is HTMLCanvasElement {
  if (typeof HTMLCanvasElement !== 'undefined' && drawable instanceof HTMLCanvasElement) {
    return true;
  }
  return 'getContext' in drawable;
}

function getDrawableDimensions(src: CachedTileDrawable): {
  readonly width: number;
  readonly height: number;
} {
  if (isHtmlImage(src)) {
    return {
      width: src.naturalWidth || src.width,
      height: src.naturalHeight || src.height
    };
  }
  return { width: src.width, height: src.height };
}

function normalizeRotationDeg(deg?: number): AssetRotationDeg {
  if (deg === ROT_DEG_CW || deg === ROT_DEG_HALF || deg === ROT_DEG_CCW) return deg;
  return ROT_DEG_NONE;
}

/**
 * Encodes a sprite filename with optional ad-hoc horizontal/vertical flip and 90° rotation flags
 * into a deterministic cache key (`file`, `file#fx`, `file#r90`, `file#fxy#r270`, etc.).
 */
export function encodeFlippedSpriteKey(file: string, flags?: Partial<AssetFlipFlags>): string {
  const flipX = Boolean(flags?.flipX);
  const flipY = Boolean(flags?.flipY);
  const rotationDeg = normalizeRotationDeg(flags?.rotationDeg);
  let suffix = '';
  if (flipX && flipY) suffix += FLIP_SUFFIX_XY;
  else if (flipX) suffix += FLIP_SUFFIX_X;
  else if (flipY) suffix += FLIP_SUFFIX_Y;
  if (rotationDeg === ROT_DEG_CW) suffix += ROT_SUFFIX_CW;
  else if (rotationDeg === ROT_DEG_HALF) suffix += ROT_SUFFIX_HALF;
  else if (rotationDeg === ROT_DEG_CCW) suffix += ROT_SUFFIX_CCW;
  return suffix ? `${file}${suffix}` : file;
}

/**
 * Decodes an encoded sprite cache key back into its canonical base filename, flip flags, and rotation.
 */
export function decodeFlippedSpriteKey(key: string): DecodedFlippedSpriteKey {
  let rest = key;
  let rotationDeg: AssetRotationDeg = ROT_DEG_NONE;
  if (rest.endsWith(ROT_SUFFIX_CCW)) {
    rotationDeg = ROT_DEG_CCW;
    rest = rest.slice(0, -ROT_SUFFIX_CCW.length);
  } else if (rest.endsWith(ROT_SUFFIX_HALF)) {
    rotationDeg = ROT_DEG_HALF;
    rest = rest.slice(0, -ROT_SUFFIX_HALF.length);
  } else if (rest.endsWith(ROT_SUFFIX_CW)) {
    rotationDeg = ROT_DEG_CW;
    rest = rest.slice(0, -ROT_SUFFIX_CW.length);
  }

  const rotField = rotationDeg !== ROT_DEG_NONE ? { rotationDeg } : {};

  if (rest.endsWith(FLIP_SUFFIX_XY)) {
    return {
      baseFile: rest.slice(0, -FLIP_SUFFIX_XY.length),
      flipX: true,
      flipY: true,
      ...rotField
    };
  }
  if (rest.endsWith(FLIP_SUFFIX_X)) {
    return {
      baseFile: rest.slice(0, -FLIP_SUFFIX_X.length),
      flipX: true,
      flipY: false,
      ...rotField
    };
  }
  if (rest.endsWith(FLIP_SUFFIX_Y)) {
    return {
      baseFile: rest.slice(0, -FLIP_SUFFIX_Y.length),
      flipX: false,
      flipY: true,
      ...rotField
    };
  }
  return { baseFile: rest, flipX: false, flipY: false, ...rotField };
}

/**
 * Resolves the canonical public web URL for a given tile or prefab asset filename/ID.
 * Fails loudly when an asset is missing from the compiled canonical catalog.
 */
export function resolveTileUrl(filename: string): string {
  const { baseFile } = decodeFlippedSpriteKey(filename);
  const resolved = resolveCanonicalAssetUrl(baseFile);
  if (!resolved) {
    throw new Error(
      `[CanvasImageLoader] Unregistered canonical asset "${baseFile}". Place it in test_aventura/assets/canon/<category>/ and run \`npm run studio:index-assets\`.`
    );
  }
  return resolved;
}

function loadBaseImageByUrl(
  primaryUrl: string,
  baseFile: string
): Promise<HTMLImageElement | null> {
  const cachedBase = baseImageCache.get(primaryUrl);
  if (cachedBase) return Promise.resolve(cachedBase);

  const existingInflight = inflightBaseLoads.get(primaryUrl);
  if (existingInflight) return existingInflight;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.src = primaryUrl;
    img.onload = async (): Promise<void> => {
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch (err: unknown) {
          logger.warn('CanvasTileRenderer', `Image decode failed for ${baseFile}`, err);
        }
      }
      baseImageCache.set(primaryUrl, img);
      inflightBaseLoads.delete(primaryUrl);
      resolve(img);
    };
    img.onerror = (): void => {
      console.error(
        `[CanvasTileRenderer] Missing canonical asset on disk: ${baseFile} (attempted ${primaryUrl})`
      );
      inflightBaseLoads.delete(primaryUrl);
      resolve(null);
    };
  });

  inflightBaseLoads.set(primaryUrl, promise);
  return promise;
}

function bakeTransformedCanvas(img: HTMLImageElement, flags: AssetFlipFlags): CachedTileDrawable {
  if (typeof document === 'undefined') {
    return img;
  }
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (srcW <= 0 || srcH <= 0) {
    return img;
  }

  const rot = normalizeRotationDeg(flags.rotationDeg);
  const swapAxes = rot === ROT_DEG_CW || rot === ROT_DEG_CCW;
  const dstW = swapAxes ? srcH : srcW;
  const dstH = swapAxes ? srcW : srcH;

  const canvas = document.createElement('canvas');
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return img;
  }

  ctx.imageSmoothingEnabled = false;
  ctx.translate(dstW / 2, dstH / 2);
  if (rot !== ROT_DEG_NONE) {
    ctx.rotate((rot * Math.PI) / ROT_DEG_HALF);
  }
  ctx.scale(flags.flipX ? -1 : 1, flags.flipY ? -1 : 1);
  ctx.drawImage(img, -srcW / 2, -srcH / 2);
  return canvas;
}

/**
 * Loads and caches a canonical image (pre-baking a flipped/rotated offscreen canvas once when needed).
 * Fails loudly with console error if missing.
 */
async function loadTileImage(key: string): Promise<CachedTileDrawable | null> {
  const cached = imageCache.get(key);
  if (cached) return cached;

  if (typeof globalThis.window === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  if (key.startsWith(OFFICIAL_RASTER_TILE_KEY_PREFIX)) return loadOfficialRasterTile(key);

  const {
    baseFile,
    flipX: adHocFlipX,
    flipY: adHocFlipY,
    rotationDeg = 0
  } = decodeFlippedSpriteKey(key);
  let primaryUrl: string;
  try {
    primaryUrl = resolveTileUrl(baseFile);
  } catch (err: unknown) {
    logger.error('CanvasTileRenderer', 'Failed to resolve canonical asset URL', err);
    return null;
  }

  const baseImg = await loadBaseImageByUrl(primaryUrl, baseFile);
  if (!baseImg) return null;

  const alreadyCached = imageCache.get(key);
  if (alreadyCached) return alreadyCached;

  const manifestFlip = getCanonicalAssetFlip(baseFile);
  const effectiveFlipX = manifestFlip.flipX !== adHocFlipX;
  const effectiveFlipY = manifestFlip.flipY !== adHocFlipY;

  const drawable: CachedTileDrawable =
    effectiveFlipX || effectiveFlipY || rotationDeg !== 0
      ? bakeTransformedCanvas(baseImg, {
          flipX: effectiveFlipX,
          flipY: effectiveFlipY,
          rotationDeg
        })
      : baseImg;

  imageCache.set(key, drawable);
  return drawable;
}

/** Cuts one 16x16 tile out of the official raster (loaded once) and scales it to a 2x canvas. */
async function loadOfficialRasterTile(key: string): Promise<CachedTileDrawable | null> {
  const index = Number(key.slice(OFFICIAL_RASTER_TILE_KEY_PREFIX.length));
  if (!Number.isInteger(index) || index < 0 || index >= OFFICIAL_KANTO_TOTAL_TILES) {
    logger.error('CanvasTileRenderer', `Invalid official raster tile key ${key}`);
    return null;
  }
  const raster = await loadBaseImageByUrl(OFFICIAL_RASTER_URL, 'kanto_full_official.png');
  if (!raster || typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_TILE_SIZE;
  canvas.height = CANVAS_TILE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    raster,
    (index % OFFICIAL_KANTO_GRID_WIDTH) * OFFICIAL_RASTER_SOURCE_TILE_PX,
    Math.floor(index / OFFICIAL_KANTO_GRID_WIDTH) * OFFICIAL_RASTER_SOURCE_TILE_PX,
    OFFICIAL_RASTER_SOURCE_TILE_PX,
    OFFICIAL_RASTER_SOURCE_TILE_PX,
    CANVAS_ORIGIN_PX,
    CANVAS_ORIGIN_PX,
    CANVAS_TILE_SIZE,
    CANVAS_TILE_SIZE
  );
  imageCache.set(key, canvas);
  return canvas;
}

/**
 * Preloads a collection of tile filenames (or flip-encoded keys) in parallel into the in-memory cache.
 */
export async function preloadTileImages(filenames: Iterable<string>): Promise<void> {
  const pending: Promise<CachedTileDrawable | null>[] = [];
  for (const name of filenames) {
    if (!imageCache.has(name)) {
      pending.push(loadTileImage(name));
    }
  }
  if (pending.length > 0) {
    await Promise.all(pending);
  }
}

/**
 * Returns true when every requested tile filename is already decoded in the in-memory image cache.
 * Enables zero-await synchronous Canvas chunk and dirty-rect blitting at 60 FPS.
 */
export function areAllTileImagesCached(filenames: Iterable<string>): boolean {
  for (const name of filenames) {
    if (!imageCache.has(name)) {
      return false;
    }
  }
  return true;
}

/**
 * Returns the shared in-memory tile drawable cache for synchronous 60 FPS Canvas blitting.
 */
export function getImageCache(): Map<string, CachedTileDrawable> {
  return imageCache;
}

/**
 * Returns a pre-downsampled offscreen canvas sprite for zoomed-out LOD tiers (`quarter` = 0.25x,
 * `eighth` = 0.125x) with O(1) cache lookup and high-quality smoothing.
 */
export function getMipSprite(
  filename: string,
  scale: SpriteMipScale
): CachedTileDrawable | undefined {
  const scaleCache = spriteMipCache[scale];
  const cachedMip = scaleCache.get(filename);
  if (cachedMip) {
    return cachedMip;
  }

  const src = imageCache.get(filename);
  if (!src) {
    return undefined;
  }

  if (typeof document === 'undefined') {
    return src;
  }

  const { width: srcW, height: srcH } = getDrawableDimensions(src);
  if (srcW <= 0 || srcH <= 0) {
    return undefined;
  }

  const factor = SPRITE_MIP_FACTORS[scale];
  const dstW = Math.max(MIN_MIP_DIMENSION_PX, Math.round(srcW * factor));
  const dstH = Math.max(MIN_MIP_DIMENSION_PX, Math.round(srcH * factor));

  const canvas = document.createElement('canvas');
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return src;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, CANVAS_ORIGIN_PX, CANVAS_ORIGIN_PX, dstW, dstH);

  scaleCache.set(filename, canvas);
  return canvas;
}

/**
 * Releases all offscreen canvas memory held by the sprite mipmap cache and clears every scale map.
 */
export function clearMipSpriteCache(): void {
  for (const scale of SPRITE_MIP_SCALES) {
    const scaleCache = spriteMipCache[scale];
    for (const drawable of scaleCache.values()) {
      if (isHtmlCanvas(drawable)) {
        drawable.width = RELEASED_CANVAS_SIZE_PX;
        drawable.height = RELEASED_CANVAS_SIZE_PX;
      }
    }
    scaleCache.clear();
  }
}
