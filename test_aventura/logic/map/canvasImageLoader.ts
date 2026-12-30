import { CANVAS_TILE_SIZE } from '@/logic/constants/worldMap';
import {
  areAllTileImagesCached,
  type CachedTileDrawable,
  clearMipSpriteCache,
  type DecodedFlippedSpriteKey,
  decodeFlippedSpriteKey,
  encodeFlippedSpriteKey,
  getImageCache,
  getMipSprite,
  isGroundDecalPrefab,
  preloadTileImages,
  resolveTileUrl,
  SPRITE_MIP_FACTORS,
  SPRITE_MIP_SCALES,
  type SpriteMipScale,
  configureCanonicalSpriteResolver
} from '@/logic/map/canvasImageLoader';
import { logger } from '@/logic/utils/logger';

import {
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_RASTER_TILE_KEY_PREFIX
} from '../../data/map/officialKantoTileSemantics.ts';
import { getCanonicalAssetFlip, resolveCanonicalAssetUrl } from './canonicalAssetsRegistry.ts';

const OFFICIAL_RASTER_URL: string = new URL(
  '../../assets/raw/kanto_full_official.png',
  import.meta.url
).href;
const OFFICIAL_RASTER_SOURCE_TILE_PX = 16;
const CANVAS_ORIGIN_PX = 0;

function resolveStudioTileUrl(baseFile: string): string {
  const resolved = resolveCanonicalAssetUrl(baseFile);
  if (!resolved) {
    throw new Error(
      `[CanvasImageLoader] Unregistered canonical asset "${baseFile}". Place it in test_aventura/assets/canon/<category>/ and run \`npm run studio:index-assets\`.`
    );
  }
  return resolved;
}

/** Cuts one 16x16 tile out of the official raster (loaded once) and scales it to a 2x canvas. */
async function loadOfficialRasterTile(
  key: string,
  loadBaseImageByUrl: (url: string, label: string) => Promise<HTMLImageElement | null>
): Promise<CachedTileDrawable | null> {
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
  getImageCache().set(key, canvas);
  return canvas;
}

configureCanonicalSpriteResolver({
  resolveTileUrl: resolveStudioTileUrl,
  getAssetFlip: getCanonicalAssetFlip,
  loadCustomTileKey: loadOfficialRasterTile
});

export {
  areAllTileImagesCached,
  type CachedTileDrawable,
  clearMipSpriteCache,
  type DecodedFlippedSpriteKey,
  decodeFlippedSpriteKey,
  encodeFlippedSpriteKey,
  getImageCache,
  getMipSprite,
  isGroundDecalPrefab,
  preloadTileImages,
  resolveTileUrl,
  SPRITE_MIP_FACTORS,
  SPRITE_MIP_SCALES,
  type SpriteMipScale
};
