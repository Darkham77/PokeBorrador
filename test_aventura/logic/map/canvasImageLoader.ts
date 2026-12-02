/**
 * test_aventura/logic/map/canvasImageLoader.ts
 *
 * CANONICAL 2D CANVAS TILE & PREFAB ASSET LOADER (SSoT)
 * Dedicated image loading, caching, and strict SSoT URL resolution via
 * `CANONICAL_ASSETS_BY_ID` (zero fallback chains or legacy mirrors).
 */

import { logger } from '@/logic/utils/logger';

import { resolveCanonicalAssetUrl } from './canonicalAssetsRegistry.ts';

const imageCache = new Map<string, HTMLImageElement>();

/**
 * Resolves the canonical public web URL for a given tile or prefab asset filename/ID.
 * Fails loudly when an asset is missing from the compiled canonical catalog.
 */
export function resolveTileUrl(filename: string): string {
  const resolved = resolveCanonicalAssetUrl(filename);
  if (!resolved) {
    throw new Error(
      `[CanvasImageLoader] Unregistered canonical asset "${filename}". Place it in test_aventura/assets/canon/<category>/ and run \`npm run studio:index-assets\`.`
    );
  }
  return resolved;
}

/**
 * Loads and caches a canonical image. Fails loudly with console error if missing.
 */
function loadTileImage(filename: string): Promise<HTMLImageElement | null> {
  const cached = imageCache.get(filename);
  if (cached) return Promise.resolve(cached);

  if (typeof globalThis.window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let primaryUrl: string;
    try {
      primaryUrl = resolveTileUrl(filename);
    } catch (err: unknown) {
      logger.error('CanvasTileRenderer', 'Failed to resolve canonical asset URL', err);
      resolve(null);
      return;
    }

    const img = new Image();
    img.decoding = 'async';
    img.src = primaryUrl;
    img.onload = async (): Promise<void> => {
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch (err: unknown) {
          logger.warn('CanvasTileRenderer', `Image decode failed for ${filename}`, err);
        }
      }
      imageCache.set(filename, img);
      resolve(img);
    };
    img.onerror = (): void => {
      console.error(
        `[CanvasTileRenderer] Missing canonical asset on disk: ${filename} (attempted ${primaryUrl})`
      );
      resolve(null);
    };
  });
}

/**
 * Preloads a collection of tile filenames in parallel into the in-memory image cache.
 */
export async function preloadTileImages(filenames: Iterable<string>): Promise<void> {
  const pending: Promise<HTMLImageElement | null>[] = [];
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
 * Returns the shared in-memory tile image cache for synchronous Canvas blitting.
 */
export function getImageCache(): Map<string, HTMLImageElement> {
  return imageCache;
}
