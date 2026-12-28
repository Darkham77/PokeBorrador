/**
 * test_aventura/logic/map/canvasChunkedViewport.ts
 *
 * 60 FPS CHUNKED VIEWPORT RENDERER WITH LRU OFFSCREEN CACHE
 *
 * Replaces monolithic 12800x12800 (~625 MB) canvases with a viewport-sized canvas
 * backed by an on-demand LRU cache of 16x16-tile (512x512 px) offscreen chunks.
 *
 * Guarantees:
 *   1. Identical 1:1 pixel-art GBA quality across chunk borders via 8-tile overscan.
 *   2. Zero sub-pixel hairline seams at any fractional zoom via integer-snapped dest edges.
 *   3. Synchronous < 5ms dirty-chunk invalidation when sprites are already cached.
 *   4. On-demand full-resolution PNG export without holding 625 MB permanently in VRAM.
 */

import { CANVAS_RENDERER } from '../../config/canvasRendererConfig.ts';
import { RGBA_CHANNEL_COUNT } from '../../config/continentWorkerConfig.ts';
import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import type { DirtyTileBounds } from '../../types/map/autotileHealingTypes.ts';
import type { TileBlitInstruction } from '../../types/map/autotileStudioTypes.ts';
import { expandDirtyBounds } from '../utils/gridGeometryUtils.ts';
import {
  areAllTileImagesCached,
  encodeFlippedSpriteKey,
  getImageCache,
  preloadTileImages,
  type CachedTileDrawable
} from './canvasImageLoader.ts';
import {
  computeLodVisibleChunkRange,
  DETAIL_CHUNK_TILES,
  downsampleRegionalToContinentChunk,
  LOD_OVERSCAN_TILES_BY_TIER,
  LOD_TIER_SPECS,
  rasterizeMipmapLodChunk,
  selectViewportLodTier,
  VIEWPORT_LOD_TIERS,
  type ViewportLodTier
} from './canvasLodTileRasterizer.ts';
import { buildMapBlitInstructions } from './canvasTileRenderer.ts';
import type { DirtyRectRenderLayers } from './canvasViewportBlitter.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import type { OfficialKantoVisualBackdrop } from './officialKantoOrganicFiller.ts';
import type { WorldNpcPlacement } from './parcelNpcComposer.ts';
import type {
  TreePlacement,
  WildernessLayerResult,
  WildernessPropPlacement
} from './wildernessVegetationEngine.ts';

export const CHUNK_SIZE_TILES = DETAIL_CHUNK_TILES;
export const CHUNK_SIZE_PX = CHUNK_SIZE_TILES * CANVAS_TILE_SIZE;
export const CHUNK_OVERSCAN_TILES = 8 as const;
const DEFAULT_MAX_CACHED_CHUNKS = 180 as const;

const OCEAN_VOID_FILL_HEX = '#0a1428';
const CHUNK_FRAME_BUDGET_MS = 5;
const EXTRA_VISIBLE_CACHE_HEADROOM = 24;
const LOW_POWER_EXTRA_VISIBLE_CACHE_HEADROOM = 4;
const LOW_POWER_MAX_CACHED_CHUNKS: Readonly<Record<ViewportLodTier, number>> = {
  detail: 36,
  regional: 24,
  continent: 16
};

export interface ViewportRenderOptions {
  readonly forcedLodTier?: ViewportLodTier | null;
  readonly lowPower?: boolean;
  readonly maxDpr?: number;
}
const NPC_RASTER_OVERSCAN_TILES = 2;
const TREE_RASTER_OVERSCAN_TILES = 4;
const SPATIAL_BUCKET_SHIFT = 4;
const SPATIAL_BUCKET_KEY_STRIDE = 4096;
const DETAIL_ENTITY_INDEX_PAD_TILES = 6;
const TREE_BASE_HEIGHT_TILES = 2;
const EMPTY_BOOL_GRID: readonly (readonly boolean[])[] = [];
const POKEMON_SPRITE_X_OFFSET_PX = 16;
const POKEMON_SPRITE_Y_OFFSET_PX = 32;
const WATER_NPC_VISIBLE_HEIGHT_RATIO = 0.68;
const WATER_NPC_SINK_OFFSET_PX = 8;
const WATER_POKEMON_CLIP_BOTTOM_PX = 10;
const WATER_POKEMON_SINK_OFFSET_PX = 4;
const WATER_RIPPLE_SHADOW_FILL = 'rgba(22, 82, 168, 0.38)';
const WATER_RIPPLE_FOAM_FILL = 'rgba(224, 246, 255, 0.85)';
const WATER_RIPPLE_HUMAN_HALF_W_PX = 11;
const WATER_RIPPLE_POKEMON_HALF_W_PX = 14;
const WATER_RIPPLE_DASH_W_PX = 4;
const WATER_RIPPLE_LINE_H_PX = 2;

interface SpatialGridEntity {
  readonly x: number;
  readonly y: number;
}

type SpatialBucketMap<T extends SpatialGridEntity> = ReadonlyMap<number, readonly T[]>;

interface CachedSpatialBucket<T extends SpatialGridEntity> {
  source: readonly T[] | undefined;
  buckets: SpatialBucketMap<T> | null;
}

function buildSpatialBuckets<T extends SpatialGridEntity>(
  items: readonly T[] | undefined
): SpatialBucketMap<T> | null {
  if (!items || items.length === 0) return null;
  const map = new Map<number, T[]>();
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const bx = item.x >> SPATIAL_BUCKET_SHIFT;
    const by = item.y >> SPATIAL_BUCKET_SHIFT;
    const key = by * SPATIAL_BUCKET_KEY_STRIDE + bx;
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(item);
  }
  return map;
}

function querySpatialBuckets<T extends SpatialGridEntity>(
  buckets: SpatialBucketMap<T> | null,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): readonly T[] {
  if (!buckets) return [];
  const minBx = minX >> SPATIAL_BUCKET_SHIFT;
  const maxBx = maxX >> SPATIAL_BUCKET_SHIFT;
  const minBy = minY >> SPATIAL_BUCKET_SHIFT;
  const maxBy = maxY >> SPATIAL_BUCKET_SHIFT;
  const out: T[] = [];
  for (let by = minBy; by <= maxBy; by++) {
    const rowKey = by * SPATIAL_BUCKET_KEY_STRIDE;
    for (let bx = minBx; bx <= maxBx; bx++) {
      const list = buckets.get(rowKey + bx);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        out.push(list[i]!);
      }
    }
  }
  return out;
}

function syncSpatialBucketCache<T extends SpatialGridEntity>(
  cache: CachedSpatialBucket<T>,
  nextSource: readonly T[] | undefined
): void {
  if (cache.source === nextSource) return;
  cache.source = nextSource;
  cache.buckets = buildSpatialBuckets(nextSource);
}

interface StandingOverlayBlitInstruction {
  readonly key: string;
  readonly px: number;
  readonly py: number;
  readonly ySort: number;
  readonly submergedInWater: boolean;
  readonly isPokemonCompanion: boolean;
  readonly drawSizePx?: number;
}

function drawSubmergedWaterNpc(
  ctx: CanvasRenderingContext2D,
  img: CachedTileDrawable,
  destX: number,
  destY: number,
  isPokemonCompanion: boolean
): void {
  const srcH = isPokemonCompanion
    ? Math.max(1, img.height - WATER_POKEMON_CLIP_BOTTOM_PX)
    : Math.max(1, Math.round(img.height * WATER_NPC_VISIBLE_HEIGHT_RATIO));
  const sinkPx = isPokemonCompanion ? WATER_POKEMON_SINK_OFFSET_PX : WATER_NPC_SINK_OFFSET_PX;
  const drawY = destY + sinkPx;
  const waterlineY = drawY + srcH;
  const centerX = Math.round(destX + img.width / 2);
  const halfW = isPokemonCompanion ? WATER_RIPPLE_POKEMON_HALF_W_PX : WATER_RIPPLE_HUMAN_HALF_W_PX;

  ctx.fillStyle = WATER_RIPPLE_SHADOW_FILL;
  ctx.fillRect(centerX - halfW, waterlineY, halfW * 2, WATER_RIPPLE_LINE_H_PX * 2);

  ctx.drawImage(img, 0, 0, img.width, srcH, destX, drawY, img.width, srcH);

  ctx.fillStyle = WATER_RIPPLE_FOAM_FILL;
  ctx.fillRect(
    centerX - halfW,
    waterlineY - WATER_RIPPLE_LINE_H_PX,
    WATER_RIPPLE_DASH_W_PX,
    WATER_RIPPLE_LINE_H_PX
  );
  ctx.fillRect(
    centerX + halfW - WATER_RIPPLE_DASH_W_PX,
    waterlineY - WATER_RIPPLE_LINE_H_PX,
    WATER_RIPPLE_DASH_W_PX,
    WATER_RIPPLE_LINE_H_PX
  );
  ctx.fillRect(
    centerX - halfW + WATER_RIPPLE_LINE_H_PX,
    waterlineY,
    (halfW - WATER_RIPPLE_LINE_H_PX) * 2,
    WATER_RIPPLE_LINE_H_PX
  );
}

function isReadyOfficialRasterImage(
  img: HTMLImageElement | null | undefined
): img is HTMLImageElement {
  if (!img) return false;
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  return w > 0 && h > 0 && img.complete !== false;
}

function appendWildernessPropBlits(
  draws: StandingOverlayBlitInstruction[],
  uniqueKeys: Set<string>,
  props: readonly WildernessPropPlacement[] | undefined,
  scanMinX: number,
  scanMinY: number,
  scanMaxX: number,
  scanMaxY: number
): void {
  if (!props || props.length === 0) return;
  for (let i = 0; i < props.length; i++) {
    const prop = props[i]!;
    if (prop.x < scanMinX || prop.x > scanMaxX || prop.y < scanMinY || prop.y > scanMaxY) {
      continue;
    }
    const key = encodeFlippedSpriteKey(prop.prefabFile, prop);
    uniqueKeys.add(key);
    draws.push({
      key,
      px: prop.x * CANVAS_TILE_SIZE,
      py: prop.y * CANVAS_TILE_SIZE,
      ySort: (prop.y + 1) * CANVAS_TILE_SIZE,
      submergedInWater: false,
      isPokemonCompanion: false,
      drawSizePx: CANVAS_TILE_SIZE
    });
  }
}

function appendFillerTreeBlits(
  draws: StandingOverlayBlitInstruction[],
  uniqueKeys: Set<string>,
  trees: readonly TreePlacement[] | undefined,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): void {
  if (!trees || trees.length === 0) return;
  const scanMinX = minX - TREE_RASTER_OVERSCAN_TILES;
  const scanMaxX = maxX + TREE_RASTER_OVERSCAN_TILES;
  const scanMinY = minY - TREE_RASTER_OVERSCAN_TILES;
  const scanMaxY = maxY + TREE_RASTER_OVERSCAN_TILES;

  for (let i = 0; i < trees.length; i++) {
    const t = trees[i]!;
    const drawY = t.y - (t.height - TREE_BASE_HEIGHT_TILES);
    if (t.x < scanMinX || t.x > scanMaxX || drawY < scanMinY || drawY > scanMaxY) {
      continue;
    }
    const key = encodeFlippedSpriteKey(t.prefabFile, t);
    uniqueKeys.add(key);
    draws.push({
      key,
      px: t.x * CANVAS_TILE_SIZE,
      py: drawY * CANVAS_TILE_SIZE,
      ySort: (t.y + TREE_BASE_HEIGHT_TILES) * CANVAS_TILE_SIZE,
      submergedInWater: false,
      isPokemonCompanion: false
    });
  }
}

function collectOfficialRasterOverlayBlitsForChunk(
  npcs: readonly WorldNpcPlacement[] | undefined,
  wildernessProps: readonly WildernessPropPlacement[] | undefined,
  fillerTrees: readonly TreePlacement[] | undefined,
  fillerProps: readonly WildernessPropPlacement[] | undefined,
  continent: ContinentMapResult,
  bridgeGrid: readonly (readonly boolean[])[] | undefined,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): {
  readonly draws: readonly StandingOverlayBlitInstruction[];
  readonly uniqueKeys: ReadonlySet<string>;
} {
  const uniqueKeys = new Set<string>();
  const draws: StandingOverlayBlitInstruction[] = [];
  const scanMinX = minX - NPC_RASTER_OVERSCAN_TILES;
  const scanMaxX = maxX + NPC_RASTER_OVERSCAN_TILES;
  const scanMinY = minY - NPC_RASTER_OVERSCAN_TILES;
  const scanMaxY = maxY + NPC_RASTER_OVERSCAN_TILES;

  appendFillerTreeBlits(draws, uniqueKeys, fillerTrees, minX, minY, maxX, maxY);
  appendWildernessPropBlits(draws, uniqueKeys, fillerProps, scanMinX, scanMinY, scanMaxX, scanMaxY);
  appendWildernessPropBlits(
    draws,
    uniqueKeys,
    wildernessProps,
    scanMinX,
    scanMinY,
    scanMaxX,
    scanMaxY
  );

  if (npcs && npcs.length > 0) {
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i]!;
      if (npc.x < scanMinX || npc.x > scanMaxX || npc.y < scanMinY || npc.y > scanMaxY) {
        continue;
      }
      const isPokemonCompanion = npc.archetype === 'pokemon_companion';
      const isWideSideSprite =
        npc.archetype === 'biker' && (npc.facing === 'east' || npc.facing === 'west');
      const px = isPokemonCompanion
        ? npc.x * CANVAS_TILE_SIZE - POKEMON_SPRITE_X_OFFSET_PX
        : npc.x * CANVAS_TILE_SIZE - (isWideSideSprite ? CANVAS_RENDERER.NPC_WIDE_X_OFFSET_PX : 0);
      const py = isPokemonCompanion
        ? npc.y * CANVAS_TILE_SIZE - POKEMON_SPRITE_Y_OFFSET_PX
        : npc.y * CANVAS_TILE_SIZE - CANVAS_RENDERER.NPC_Y_OFFSET_PX;
      const submergedInWater =
        continent.terrainMatrix[npc.y]?.[npc.x] === 'water' && !bridgeGrid?.[npc.y]?.[npc.x];
      const key = encodeFlippedSpriteKey(npc.prefabFile, npc);
      uniqueKeys.add(key);
      draws.push({
        key,
        px,
        py,
        ySort: (npc.y + 1) * CANVAS_TILE_SIZE,
        submergedInWater,
        isPokemonCompanion
      });
    }
  }

  draws.sort((a, b) => (a.ySort !== b.ySort ? a.ySort - b.ySort : a.px - b.px));
  return { draws, uniqueKeys };
}

function collectMissingImagesIfUncached(
  requiredKeys: ReadonlySet<string>,
  missingImagesOut: Set<string>
): boolean {
  if (requiredKeys.size === 0 || areAllTileImagesCached(requiredKeys)) {
    return false;
  }
  const cache = getImageCache();
  for (const key of requiredKeys) {
    if (!cache.has(key)) {
      missingImagesOut.add(key);
    }
  }
  return true;
}

/**
 * Allocates a transparent offscreen chunk surface. Used by the official organic layer, which
 * composites on top of the padded ocean backdrop and must leave non-preserved tiles see-through.
 */
function createTransparentChunkSurface(
  tileW: number,
  tileH: number,
  pixelsPerTile: number
): {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly pixelW: number;
  readonly pixelH: number;
} | null {
  const pixelW = tileW * pixelsPerTile;
  const pixelH = tileH * pixelsPerTile;
  const canvas = createOffscreenChunkCanvas(pixelW, pixelH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    releaseCanvasMemory(canvas);
    return null;
  }
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx, pixelW, pixelH };
}

function renderTileBlitsToOffscreenChunk(
  instructions: readonly TileBlitInstruction[],
  minX: number,
  minY: number,
  tileW: number,
  tileH: number
): {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly pixelW: number;
  readonly pixelH: number;
} | null {
  const pixelW = tileW * CANVAS_TILE_SIZE;
  const pixelH = tileH * CANVAS_TILE_SIZE;
  const canvas = createOffscreenChunkCanvas(pixelW, pixelH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    releaseCanvasMemory(canvas);
    return null;
  }

  const originPx = minX * CANVAS_TILE_SIZE;
  const originPy = minY * CANVAS_TILE_SIZE;
  const maxPx = originPx + pixelW;
  const maxPy = originPy + pixelH;
  const imgCache = getImageCache();

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = OCEAN_VOID_FILL_HEX;
  ctx.fillRect(0, 0, pixelW, pixelH);
  for (let i = 0; i < instructions.length; i++) {
    const inst = instructions[i]!;
    if (inst.px >= maxPx || inst.py >= maxPy) continue;
    const img = imgCache.get(inst.filename);
    if (!img) continue;
    if (inst.px + img.width <= originPx || inst.py + img.height <= originPy) continue;
    ctx.drawImage(img, inst.px - originPx, inst.py - originPy);
  }

  return { canvas, ctx, pixelW, pixelH };
}

/**
 * Copies official FireRed tiles per the closure remap:
 * - Fast path 1: 100% identity chunk -> single GPU `drawImage` blit (16x-256x fewer draws).
 * - Fast path 2: 100% erased chunk (`src < 0`) -> 0 `drawImage` calls.
 * - Mixed seam chunk: identity runs copied as horizontal spans, closure tiles copied individually.
 */
function blitOfficialRasterRemap(
  ctx: CanvasRenderingContext2D,
  officialImg: HTMLImageElement,
  remap: Int32Array,
  continentW: number,
  continentH: number,
  minX: number,
  minY: number,
  tileW: number,
  tileH: number,
  pixelsPerTile: number,
  smoothDownsample: boolean
): void {
  let allIdentity = true;
  let allEmpty = true;
  for (let dy = 0; dy < tileH; dy++) {
    const rowOffset = (minY + dy) * continentW + minX;
    for (let dx = 0; dx < tileW; dx++) {
      const idx = rowOffset + dx;
      const src = remap[idx]!;
      if (src >= 0) {
        allEmpty = false;
        if (src !== idx) {
          allIdentity = false;
        }
      } else {
        allIdentity = false;
      }
      if (!allIdentity && !allEmpty) break;
    }
    if (!allIdentity && !allEmpty) break;
  }

  if (allEmpty) return;

  const srcTileW = (officialImg.naturalWidth || officialImg.width) / continentW;
  const srcTileH = (officialImg.naturalHeight || officialImg.height) / continentH;
  ctx.imageSmoothingEnabled = smoothDownsample;
  if (smoothDownsample) {
    ctx.imageSmoothingQuality = 'high';
  }

  if (allIdentity) {
    ctx.drawImage(
      officialImg,
      minX * srcTileW,
      minY * srcTileH,
      tileW * srcTileW,
      tileH * srcTileH,
      0,
      0,
      tileW * pixelsPerTile,
      tileH * pixelsPerTile
    );
    return;
  }

  for (let dy = 0; dy < tileH; dy++) {
    const ty = minY + dy;
    const rowOffset = ty * continentW + minX;
    let dx = 0;
    while (dx < tileW) {
      const src = remap[rowOffset + dx]!;
      if (src < 0) {
        dx++;
        continue;
      }
      if (src !== rowOffset + dx) {
        ctx.drawImage(
          officialImg,
          (src % continentW) * srcTileW,
          Math.floor(src / continentW) * srcTileH,
          srcTileW,
          srcTileH,
          dx * pixelsPerTile,
          dy * pixelsPerTile,
          pixelsPerTile,
          pixelsPerTile
        );
        dx++;
        continue;
      }
      const runStart = dx;
      while (dx < tileW && remap[rowOffset + dx] === rowOffset + dx) {
        dx++;
      }
      const runLen = dx - runStart;
      ctx.drawImage(
        officialImg,
        (minX + runStart) * srcTileW,
        ty * srcTileH,
        runLen * srcTileW,
        srcTileH,
        runStart * pixelsPerTile,
        dy * pixelsPerTile,
        runLen * pixelsPerTile,
        pixelsPerTile
      );
    }
  }
}

function drawStandingOverlayBlits(
  ctx: CanvasRenderingContext2D,
  draws: readonly StandingOverlayBlitInstruction[],
  minX: number,
  minY: number,
  pixelW: number,
  pixelH: number
): void {
  if (draws.length === 0) return;
  const originPx = minX * CANVAS_TILE_SIZE;
  const originPy = minY * CANVAS_TILE_SIZE;
  const maxPx = originPx + pixelW;
  const maxPy = originPy + pixelH;
  const imgCache = getImageCache();

  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < draws.length; i++) {
    const inst = draws[i]!;
    if (inst.px >= maxPx || inst.py >= maxPy) continue;
    const img = imgCache.get(inst.key);
    if (!img) continue;
    const drawW = inst.drawSizePx ?? img.width;
    const drawH = inst.drawSizePx ?? img.height;
    if (inst.px + drawW <= originPx || inst.py + drawH <= originPy) continue;
    const destX = inst.px - originPx;
    const destY = inst.py - originPy;
    if (inst.submergedInWater) {
      drawSubmergedWaterNpc(ctx, img, destX, destY, inst.isPokemonCompanion);
    } else if (inst.drawSizePx !== undefined) {
      ctx.drawImage(img, destX, destY, drawW, drawH);
    } else {
      ctx.drawImage(img, destX, destY);
    }
  }
}

export interface ChunkCoord {
  readonly cx: number;
  readonly cy: number;
}

export interface ChunkRange {
  readonly minCx: number;
  readonly maxCx: number;
  readonly minCy: number;
  readonly maxCy: number;
}

export interface ViewportCameraState {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

export interface ChunkDestRect {
  readonly dx: number;
  readonly dy: number;
  readonly dw: number;
  readonly dh: number;
}

export interface ViewportRenderStats {
  readonly activeLod: ViewportLodTier;
  readonly visibleChunks: number;
  readonly cachedHits: number;
  readonly rasterizedNow: number;
  readonly pendingChunks: number;
  readonly loadingImages: boolean;
}

interface CachedChunkEntry {
  readonly cx: number;
  readonly cy: number;
  readonly tileW: number;
  readonly tileH: number;
  readonly canvas: HTMLCanvasElement;
  readonly isPlaceholder?: boolean;
  readonly placeholderVersion?: string;
  readonly placeholderCacheSize?: number;
}

function getChunkCacheKey(cx: number, cy: number): string {
  return `${cx}_${cy}`;
}

/**
 * Computes the inclusive chunk grid range intersecting the current viewport camera.
 * Returns an inverted range (minCx > maxCx) when the map lies entirely outside the viewport.
 */
export function computeVisibleChunkRange(
  camera: ViewportCameraState,
  continentWidth: number,
  continentHeight: number
): ChunkRange {
  return computeLodVisibleChunkRange(camera, continentWidth, continentHeight, CHUNK_SIZE_TILES);
}

function computeChunkCoordsForBounds(
  bounds: DirtyTileBounds,
  continentWidth: number,
  continentHeight: number,
  chunkTiles: number,
  overscanTiles: number
): readonly ChunkCoord[] {
  if (continentWidth <= 0 || continentHeight <= 0 || chunkTiles <= 0) return [];
  const expanded = expandDirtyBounds(bounds, overscanTiles, continentWidth, continentHeight);
  if (expanded.minX > expanded.maxX || expanded.minY > expanded.maxY) return [];

  const minCx = Math.floor(expanded.minX / chunkTiles);
  const maxCx = Math.floor(expanded.maxX / chunkTiles);
  const minCy = Math.floor(expanded.minY / chunkTiles);
  const maxCy = Math.floor(expanded.maxY / chunkTiles);

  const coords: ChunkCoord[] = [];
  for (let cy = minCy; cy <= maxCy; cy++) {
    for (let cx = minCx; cx <= maxCx; cx++) {
      coords.push({ cx, cy });
    }
  }
  return coords;
}

/**
 * Computes all chunk coordinates overlapping `bounds` expanded by `overscanTiles`
 * so tall standing sprites (roofs, tree canopies) spanning chunk borders stay 100% consistent.
 */
export function computeDirtyChunkCoords(
  bounds: DirtyTileBounds,
  continentWidth: number,
  continentHeight: number,
  overscanTiles: number = CHUNK_OVERSCAN_TILES
): readonly ChunkCoord[] {
  return computeChunkCoordsForBounds(
    bounds,
    continentWidth,
    continentHeight,
    CHUNK_SIZE_TILES,
    overscanTiles
  );
}

/**
 * Computes integer-snapped destination rectangle for a chunk in CSS viewport pixels.
 * Adjacent chunks share exact integer boundaries, eliminating hairline sub-pixel seams.
 */
export function computeSeamlessChunkDestRect(
  cx: number,
  cy: number,
  chunkTileW: number,
  chunkTileH: number,
  panX: number,
  panY: number,
  zoom: number,
  chunkSpanTiles: number = CHUNK_SIZE_TILES
): ChunkDestRect {
  const chunkSpanPx = chunkSpanTiles * CANVAS_TILE_SIZE;
  const worldX0 = cx * chunkSpanPx;
  const worldY0 = cy * chunkSpanPx;
  const worldX1 = worldX0 + chunkTileW * CANVAS_TILE_SIZE;
  const worldY1 = worldY0 + chunkTileH * CANVAS_TILE_SIZE;

  const dx = Math.floor(panX + worldX0 * zoom);
  const dy = Math.floor(panY + worldY0 * zoom);
  const dx1 = Math.floor(panX + worldX1 * zoom);
  const dy1 = Math.floor(panY + worldY1 * zoom);

  return {
    dx,
    dy,
    dw: Math.max(1, dx1 - dx),
    dh: Math.max(1, dy1 - dy)
  };
}

function createOffscreenChunkCanvas(pixelW: number, pixelH: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = pixelW;
  canvas.height = pixelH;
  return canvas;
}

function releaseCanvasMemory(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

interface OccludedChunkGrid {
  readonly chunksX: number;
  readonly chunksY: number;
  readonly occluded: Uint8Array;
}

function isOfficialRectFullyOpaque(
  remap: Int32Array,
  officialW: number,
  offStartX: number,
  offEndX: number,
  offStartY: number,
  offEndY: number
): boolean {
  for (let oy = offStartY; oy < offEndY; oy++) {
    const rowOff = oy * officialW;
    for (let ox = offStartX; ox < offEndX; ox++) {
      if (remap[rowOff + ox]! < 0) return false;
    }
  }
  return true;
}

/**
 * Precomputes which backdrop chunks are 100% covered by opaque official FireRed tiles (`remap >= 0`)
 * so `backdropEngine` skips rasterizing and drawing completely hidden procedural terrain.
 */
function buildOccludedBackdropMasks(
  backdropW: number,
  backdropH: number,
  officialW: number,
  officialH: number,
  originOffsetTiles: number,
  remap: Int32Array
): Readonly<Record<ViewportLodTier, OccludedChunkGrid>> {
  const buildForTier = (chunkTiles: number): OccludedChunkGrid => {
    const chunksX = Math.ceil(backdropW / chunkTiles);
    const chunksY = Math.ceil(backdropH / chunkTiles);
    const occluded = new Uint8Array(chunksX * chunksY);
    for (let cy = 0; cy < chunksY; cy++) {
      const startY = cy * chunkTiles;
      const endY = Math.min(backdropH, startY + chunkTiles);
      for (let cx = 0; cx < chunksX; cx++) {
        const startX = cx * chunkTiles;
        const endX = Math.min(backdropW, startX + chunkTiles);
        const offStartX = startX - originOffsetTiles;
        const offEndX = endX - originOffsetTiles;
        const offStartY = startY - originOffsetTiles;
        const offEndY = endY - originOffsetTiles;
        if (offStartX < 0 || offStartY < 0 || offEndX > officialW || offEndY > officialH) {
          continue;
        }
        if (isOfficialRectFullyOpaque(remap, officialW, offStartX, offEndX, offStartY, offEndY)) {
          occluded[cy * chunksX + cx] = 1;
        }
      }
    }
    return { chunksX, chunksY, occluded };
  };

  return {
    detail: buildForTier(LOD_TIER_SPECS.detail.chunkTiles),
    regional: buildForTier(LOD_TIER_SPECS.regional.chunkTiles),
    continent: buildForTier(LOD_TIER_SPECS.continent.chunkTiles)
  };
}

export class ChunkedMapViewportEngine {
  private continent: ContinentMapResult | null = null;
  private layers: DirtyRectRenderLayers | null = null;
  private rawPreviewBuffer: ArrayBuffer | null = null;
  private previewScratchCanvas: HTMLCanvasElement | null = null;
  private previewDirty = true;
  private occludedChunkMasks: Readonly<Record<ViewportLodTier, OccludedChunkGrid>> | null = null;
  private readonly lodChunkCaches: Record<ViewportLodTier, Map<string, CachedChunkEntry>> = {
    detail: new Map<string, CachedChunkEntry>(),
    regional: new Map<string, CachedChunkEntry>(),
    continent: new Map<string, CachedChunkEntry>()
  };
  private readonly maxBaseCachedChunks: number;
  private lowPowerMode = false;
  private generationToken = 0;
  private imageCacheRevision = 0;
  private regionalRealArtVersion = 0;
  private isPreloadingImages = false;
  private readonly pendingPreloadQueue = new Set<string>();
  private readonly attemptedPreloadFiles = new Set<string>();
  private readonly onImagesReady?: () => void;
  /** Child engine painting the padded official ocean backdrop beneath this engine's layer. */
  private backdropEngine: ChunkedMapViewportEngine | null = null;
  private backdropSource: OfficialKantoVisualBackdrop | null = null;
  private backdropWilderness: WildernessLayerResult | null = null;
  private readonly wildernessTreesBucket: CachedSpatialBucket<TreePlacement> = {
    source: undefined,
    buckets: null
  };
  private readonly wildernessPropsBucket: CachedSpatialBucket<WildernessPropPlacement> = {
    source: undefined,
    buckets: null
  };
  private readonly npcsBucket: CachedSpatialBucket<WorldNpcPlacement> = {
    source: undefined,
    buckets: null
  };
  private readonly fillerTreesBucket: CachedSpatialBucket<TreePlacement> = {
    source: undefined,
    buckets: null
  };
  private readonly fillerPropsBucket: CachedSpatialBucket<WildernessPropPlacement> = {
    source: undefined,
    buckets: null
  };

  public constructor(options?: {
    readonly maxCachedChunks?: number;
    readonly onImagesReady?: () => void;
  }) {
    this.maxBaseCachedChunks = options?.maxCachedChunks ?? DEFAULT_MAX_CACHED_CHUNKS;
    this.onImagesReady = options?.onImagesReady;
  }

  private syncSpatialIndices(layers: DirtyRectRenderLayers | null): void {
    syncSpatialBucketCache(this.wildernessTreesBucket, layers?.wilderness?.trees);
    syncSpatialBucketCache(this.wildernessPropsBucket, layers?.wilderness?.props);
    syncSpatialBucketCache(this.npcsBucket, layers?.npcs);
    syncSpatialBucketCache(this.fillerTreesBucket, layers?.officialFillerTrees);
    syncSpatialBucketCache(this.fillerPropsBucket, layers?.officialFillerProps);
  }

  public setMapData(
    continent: ContinentMapResult,
    layers: DirtyRectRenderLayers,
    rawPreviewBuffer?: ArrayBuffer | null
  ): void {
    this.generationToken += 1;
    this.pendingPreloadQueue.clear();
    this.attemptedPreloadFiles.clear();
    this.continent = continent;
    this.layers = layers;
    this.rawPreviewBuffer = rawPreviewBuffer ?? null;
    this.previewDirty = true;
    this.syncSpatialIndices(layers);
    this.clearCache();
    this.syncOfficialBackdrop(layers);
  }

  public updateLayers(
    continent: ContinentMapResult,
    layers: DirtyRectRenderLayers,
    rawPreviewBuffer?: ArrayBuffer | null
  ): void {
    this.continent = continent;
    this.layers = layers;
    if (rawPreviewBuffer !== undefined) {
      this.rawPreviewBuffer = rawPreviewBuffer;
      this.previewDirty = true;
    }
    this.syncSpatialIndices(layers);
    this.syncOfficialBackdrop(layers);
  }

  /**
   * Keeps the child backdrop engine in step with `layers.officialBackdrop`: created on demand,
   * re-seeded only when the backdrop object changes, disposed when the backdrop goes away.
   */
  private syncOfficialBackdrop(layers: DirtyRectRenderLayers): void {
    const backdrop = layers.officialBackdrop ?? null;
    if (!backdrop) {
      this.backdropEngine?.dispose();
      this.backdropEngine = null;
      this.backdropSource = null;
      this.backdropWilderness = null;
      return;
    }

    if (this.backdropSource !== backdrop || !this.backdropWilderness) {
      this.backdropWilderness = {
        tallGrassGrid: [],
        tallGrassPatches: [],
        trees: [...backdrop.trees],
        props: [...backdrop.props]
      };
    }
    const backdropLayers: DirtyRectRenderLayers = {
      pois: [],
      pathGrid: EMPTY_BOOL_GRID,
      wilderness: this.backdropWilderness,
      layerVisibility: layers.layerVisibility,
      summitRubble: false
    };

    this.backdropEngine ??= new ChunkedMapViewportEngine({ onImagesReady: this.onImagesReady });
    this.backdropEngine.setLowPowerMode(this.lowPowerMode);
    if (this.backdropSource !== backdrop) {
      this.backdropSource = backdrop;
      this.backdropEngine.setMapData(backdrop.continent, backdropLayers, backdrop.previewBuffer);
      if (this.continent) {
        this.backdropEngine.setOccludedChunkMasks(
          buildOccludedBackdropMasks(
            backdrop.continent.width,
            backdrop.continent.height,
            this.continent.width,
            this.continent.height,
            backdrop.originOffsetTiles,
            backdrop.rasterTileRemap
          )
        );
      }
      return;
    }
    this.backdropEngine.updateLayers(backdrop.continent, backdropLayers);
  }

  public setOccludedChunkMasks(
    masks: Readonly<Record<ViewportLodTier, OccludedChunkGrid>> | null
  ): void {
    this.occludedChunkMasks = masks;
  }

  private isChunkOccluded(tier: ViewportLodTier, cx: number, cy: number): boolean {
    const grid = this.occludedChunkMasks?.[tier];
    if (!grid || cx < 0 || cy < 0 || cx >= grid.chunksX || cy >= grid.chunksY) return false;
    return grid.occluded[cy * grid.chunksX + cx] === 1;
  }

  public invalidateTileBounds(bounds: DirtyTileBounds): number {
    if (!this.continent) return 0;
    let invalidated = 0;
    for (const tier of VIEWPORT_LOD_TIERS) {
      const spec = LOD_TIER_SPECS[tier];
      const overscan = tier === 'detail' ? CHUNK_OVERSCAN_TILES : LOD_OVERSCAN_TILES_BY_TIER[tier];
      const coords = computeChunkCoordsForBounds(
        bounds,
        this.continent.width,
        this.continent.height,
        spec.chunkTiles,
        overscan
      );
      const cache = this.lodChunkCaches[tier];
      for (const coord of coords) {
        const key = getChunkCacheKey(coord.cx, coord.cy);
        const existing = cache.get(key);
        if (existing) {
          releaseCanvasMemory(existing.canvas);
          cache.delete(key);
          invalidated += 1;
        }
      }
    }
    return invalidated;
  }

  public clearCache(): void {
    for (const tier of VIEWPORT_LOD_TIERS) {
      const cache = this.lodChunkCaches[tier];
      for (const entry of cache.values()) {
        releaseCanvasMemory(entry.canvas);
      }
      cache.clear();
    }
    this.backdropEngine?.clearCache();
  }

  public dispose(): void {
    this.generationToken += 1;
    this.pendingPreloadQueue.clear();
    this.attemptedPreloadFiles.clear();
    this.clearCache();
    if (this.previewScratchCanvas) {
      releaseCanvasMemory(this.previewScratchCanvas);
      this.previewScratchCanvas = null;
    }
    this.backdropEngine?.dispose();
    this.backdropEngine = null;
    this.backdropSource = null;
    this.backdropWilderness = null;
    this.occludedChunkMasks = null;
    this.syncSpatialIndices(null);
    this.continent = null;
    this.layers = null;
    this.rawPreviewBuffer = null;
  }

  public getCachedChunkCount(tier?: ViewportLodTier): number {
    if (tier) {
      return this.lodChunkCaches[tier].size;
    }
    return (
      this.lodChunkCaches.detail.size +
      this.lodChunkCaches.regional.size +
      this.lodChunkCaches.continent.size
    );
  }

  public setLowPowerMode(enabled: boolean): void {
    if (this.lowPowerMode === enabled) return;
    this.lowPowerMode = enabled;
    this.backdropEngine?.setLowPowerMode(enabled);
    if (enabled) {
      for (const tier of VIEWPORT_LOD_TIERS) {
        this.evictLruIfNeeded(tier, 0);
      }
    }
  }

  public isLowPowerMode(): boolean {
    return this.lowPowerMode;
  }

  public hasCachedChunksForTier(tier: ViewportLodTier, camera: ViewportCameraState): boolean {
    const continent = this.continent;
    if (!continent) return false;
    const spec = LOD_TIER_SPECS[tier];
    const range = computeLodVisibleChunkRange(
      camera,
      continent.width,
      continent.height,
      spec.chunkTiles
    );
    if (range.minCx > range.maxCx || range.minCy > range.maxCy) return false;
    return !this.hasUncachedChunksInRange(tier, this.lodChunkCaches[tier], range);
  }

  private evictLruIfNeeded(tier: ViewportLodTier, minCapacity: number): void {
    const cache = this.lodChunkCaches[tier];
    const baseCap = this.lowPowerMode
      ? LOW_POWER_MAX_CACHED_CHUNKS[tier]
      : tier === 'detail'
        ? this.maxBaseCachedChunks
        : LOD_TIER_SPECS[tier].maxCachedChunks;
    const cap = Math.max(baseCap, minCapacity);
    while (cache.size > cap) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = cache.get(oldestKey);
      if (oldest) {
        releaseCanvasMemory(oldest.canvas);
      }
      cache.delete(oldestKey);
    }
  }

  private drawPreviewBackdrop(
    ctx: CanvasRenderingContext2D,
    camera: ViewportCameraState,
    continent: ContinentMapResult
  ): void {
    const gridW = continent.width;
    const gridH = continent.height;
    const worldW = gridW * CANVAS_TILE_SIZE;
    const worldH = gridH * CANVAS_TILE_SIZE;

    const officialImg = this.layers?.officialRasterImage;
    if (isReadyOfficialRasterImage(officialImg) && !this.layers?.officialBackdrop) {
      ctx.drawImage(
        officialImg,
        Math.floor(camera.panX),
        Math.floor(camera.panY),
        Math.ceil(worldW * camera.zoom),
        Math.ceil(worldH * camera.zoom)
      );
      return;
    }

    const rawBuf = this.rawPreviewBuffer;
    if (
      !rawBuf ||
      typeof ImageData === 'undefined' ||
      typeof document === 'undefined' ||
      rawBuf.byteLength !== gridW * gridH * RGBA_CHANNEL_COUNT
    ) {
      return;
    }

    if (!this.previewScratchCanvas) {
      this.previewScratchCanvas = document.createElement('canvas');
    }
    if (
      this.previewDirty ||
      this.previewScratchCanvas.width !== gridW ||
      this.previewScratchCanvas.height !== gridH
    ) {
      this.previewScratchCanvas.width = gridW;
      this.previewScratchCanvas.height = gridH;
      const sCtx = this.previewScratchCanvas.getContext('2d');
      if (sCtx) {
        sCtx.putImageData(new ImageData(new Uint8ClampedArray(rawBuf), gridW, gridH), 0, 0);
      }
      this.previewDirty = false;
    }

    ctx.drawImage(
      this.previewScratchCanvas,
      Math.floor(camera.panX),
      Math.floor(camera.panY),
      Math.ceil(worldW * camera.zoom),
      Math.ceil(worldH * camera.zoom)
    );
  }

  private sliceOfficialRasterChunkCanvas(
    officialImg: HTMLImageElement,
    minX: number,
    minY: number,
    tileW: number,
    tileH: number,
    pixelsPerTile: number,
    smoothDownsample: boolean
  ): {
    readonly canvas: HTMLCanvasElement;
    readonly ctx: CanvasRenderingContext2D;
    readonly pixelW: number;
    readonly pixelH: number;
  } | null {
    const continent = this.continent;
    if (!continent || typeof document === 'undefined' || tileW <= 0 || tileH <= 0) return null;

    const pixelW = tileW * pixelsPerTile;
    const pixelH = tileH * pixelsPerTile;
    const canvas = createOffscreenChunkCanvas(pixelW, pixelH);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      releaseCanvasMemory(canvas);
      return null;
    }

    const srcTileW = (officialImg.naturalWidth || officialImg.width) / continent.width;
    const srcTileH = (officialImg.naturalHeight || officialImg.height) / continent.height;

    ctx.fillStyle = OCEAN_VOID_FILL_HEX;
    ctx.fillRect(0, 0, pixelW, pixelH);
    ctx.imageSmoothingEnabled = smoothDownsample;
    if (smoothDownsample) {
      ctx.imageSmoothingQuality = 'high';
    }
    ctx.drawImage(
      officialImg,
      minX * srcTileW,
      minY * srcTileH,
      tileW * srcTileW,
      tileH * srcTileH,
      0,
      0,
      pixelW,
      pixelH
    );

    return { canvas, ctx, pixelW, pixelH };
  }

  private rasterizeOfficialHybridDetailChunk(
    cx: number,
    cy: number,
    officialImg: HTMLImageElement,
    rasterTileRemap: Int32Array,
    missingImagesOut: Set<string>
  ): CachedChunkEntry | null {
    const continent = this.continent;
    const layers = this.layers;
    if (!continent || !layers || typeof document === 'undefined') return null;

    const minX = cx * CHUNK_SIZE_TILES;
    const minY = cy * CHUNK_SIZE_TILES;
    const tileW = Math.min(CHUNK_SIZE_TILES, continent.width - minX);
    const tileH = Math.min(CHUNK_SIZE_TILES, continent.height - minY);
    if (tileW <= 0 || tileH <= 0) return null;

    const maxX = minX + tileW - 1;
    const maxY = minY + tileH - 1;

    const showNpcs = layers.layerVisibility?.npcs !== false;
    const showProps = layers.layerVisibility?.props !== false;
    const showTrees = layers.layerVisibility?.trees !== false;
    const padMinX = minX - DETAIL_ENTITY_INDEX_PAD_TILES;
    const padMinY = minY - DETAIL_ENTITY_INDEX_PAD_TILES;
    const padMaxX = maxX + DETAIL_ENTITY_INDEX_PAD_TILES;
    const padMaxY = maxY + DETAIL_ENTITY_INDEX_PAD_TILES;
    const { draws: overlayDraws, uniqueKeys: overlayKeys } =
      collectOfficialRasterOverlayBlitsForChunk(
        showNpcs
          ? querySpatialBuckets(this.npcsBucket.buckets, padMinX, padMinY, padMaxX, padMaxY)
          : undefined,
        showProps
          ? querySpatialBuckets(
              this.wildernessPropsBucket.buckets,
              padMinX,
              padMinY,
              padMaxX,
              padMaxY
            )
          : undefined,
        showTrees
          ? querySpatialBuckets(this.fillerTreesBucket.buckets, padMinX, padMinY, padMaxX, padMaxY)
          : undefined,
        showProps
          ? querySpatialBuckets(this.fillerPropsBucket.buckets, padMinX, padMinY, padMaxX, padMaxY)
          : undefined,
        continent,
        layers.bridgeGrid,
        minX,
        minY,
        maxX,
        maxY
      );

    if (collectMissingImagesIfUncached(overlayKeys, missingImagesOut)) {
      return null;
    }

    // Pass 1: Transparent surface; the padded ocean backdrop engine paints organic terrain beneath.
    const surface = createTransparentChunkSurface(tileW, tileH, CANVAS_TILE_SIZE);
    if (!surface) return null;

    // Pass 2: Official FireRed tiles (intact playable region + its FireRed closure ring)
    blitOfficialRasterRemap(
      surface.ctx,
      officialImg,
      rasterTileRemap,
      continent.width,
      continent.height,
      minX,
      minY,
      tileW,
      tileH,
      CANVAS_TILE_SIZE,
      false
    );

    // Pass 3: Unified North-to-South Y-sorted trees, props, static Cut bushes, and NPCs/Pokémon
    drawStandingOverlayBlits(surface.ctx, overlayDraws, minX, minY, surface.pixelW, surface.pixelH);

    return { cx, cy, tileW, tileH, canvas: surface.canvas };
  }

  private rasterizeOfficialRasterDetailChunk(
    cx: number,
    cy: number,
    officialImg: HTMLImageElement,
    missingImagesOut: Set<string>
  ): CachedChunkEntry | null {
    const continent = this.continent;
    const layers = this.layers;
    if (!continent || !layers) return null;

    if (layers.officialBackdrop && layers.officialPreservationMask) {
      return this.rasterizeOfficialHybridDetailChunk(
        cx,
        cy,
        officialImg,
        layers.officialBackdrop.rasterTileRemap,
        missingImagesOut
      );
    }

    const minX = cx * CHUNK_SIZE_TILES;
    const minY = cy * CHUNK_SIZE_TILES;
    const tileW = Math.min(CHUNK_SIZE_TILES, continent.width - minX);
    const tileH = Math.min(CHUNK_SIZE_TILES, continent.height - minY);
    if (tileW <= 0 || tileH <= 0) return null;

    const showNpcs = layers.layerVisibility?.npcs !== false;
    const showProps = layers.layerVisibility?.props !== false;
    const maxX = minX + tileW - 1;
    const maxY = minY + tileH - 1;
    const padMinX = minX - DETAIL_ENTITY_INDEX_PAD_TILES;
    const padMinY = minY - DETAIL_ENTITY_INDEX_PAD_TILES;
    const padMaxX = maxX + DETAIL_ENTITY_INDEX_PAD_TILES;
    const padMaxY = maxY + DETAIL_ENTITY_INDEX_PAD_TILES;
    const { draws, uniqueKeys } = collectOfficialRasterOverlayBlitsForChunk(
      showNpcs
        ? querySpatialBuckets(this.npcsBucket.buckets, padMinX, padMinY, padMaxX, padMaxY)
        : undefined,
      showProps
        ? querySpatialBuckets(
            this.wildernessPropsBucket.buckets,
            padMinX,
            padMinY,
            padMaxX,
            padMaxY
          )
        : undefined,
      undefined,
      undefined,
      continent,
      layers.bridgeGrid,
      minX,
      minY,
      maxX,
      maxY
    );

    if (collectMissingImagesIfUncached(uniqueKeys, missingImagesOut)) {
      return null;
    }

    const surface = this.sliceOfficialRasterChunkCanvas(
      officialImg,
      minX,
      minY,
      tileW,
      tileH,
      CANVAS_TILE_SIZE,
      false
    );
    if (!surface) return null;

    drawStandingOverlayBlits(surface.ctx, draws, minX, minY, surface.pixelW, surface.pixelH);

    return { cx, cy, tileW, tileH, canvas: surface.canvas };
  }

  private rasterizeOfficialRasterLodChunk(
    tier: Exclude<ViewportLodTier, 'detail'>,
    cx: number,
    cy: number,
    officialImg: HTMLImageElement
  ): CachedChunkEntry | null {
    const continent = this.continent;
    const layers = this.layers;
    if (!continent || !layers) return null;

    const spec = LOD_TIER_SPECS[tier];
    const minX = cx * spec.chunkTiles;
    const minY = cy * spec.chunkTiles;
    const tileW = Math.min(spec.chunkTiles, continent.width - minX);
    const tileH = Math.min(spec.chunkTiles, continent.height - minY);
    if (tileW <= 0 || tileH <= 0) return null;

    if (layers.officialBackdrop && layers.officialPreservationMask) {
      // Transparent official layer: the padded ocean backdrop engine paints organic terrain beneath.
      const overlay = createTransparentChunkSurface(tileW, tileH, spec.pixelsPerTile);
      if (!overlay) return null;
      blitOfficialRasterRemap(
        overlay.ctx,
        officialImg,
        layers.officialBackdrop.rasterTileRemap,
        continent.width,
        continent.height,
        minX,
        minY,
        tileW,
        tileH,
        spec.pixelsPerTile,
        true
      );
      return { cx, cy, tileW, tileH, canvas: overlay.canvas, isPlaceholder: false };
    }

    const surface = this.sliceOfficialRasterChunkCanvas(
      officialImg,
      minX,
      minY,
      tileW,
      tileH,
      spec.pixelsPerTile,
      true
    );
    if (!surface) return null;

    return { cx, cy, tileW, tileH, canvas: surface.canvas, isPlaceholder: false };
  }

  private rasterizeChunkSync(
    cx: number,
    cy: number,
    missingImagesOut: Set<string>
  ): CachedChunkEntry | null {
    const continent = this.continent;
    const layers = this.layers;
    if (!continent || !layers) return null;

    if (isReadyOfficialRasterImage(layers.officialRasterImage)) {
      return this.rasterizeOfficialRasterDetailChunk(
        cx,
        cy,
        layers.officialRasterImage,
        missingImagesOut
      );
    }
    if (layers.isOfficialRasterMode) {
      return null;
    }

    const minX = cx * CHUNK_SIZE_TILES;
    const minY = cy * CHUNK_SIZE_TILES;
    const tileW = Math.min(CHUNK_SIZE_TILES, continent.width - minX);
    const tileH = Math.min(CHUNK_SIZE_TILES, continent.height - minY);
    if (tileW <= 0 || tileH <= 0) return null;

    const maxX = minX + tileW - 1;
    const maxY = minY + tileH - 1;
    const compileBounds = expandDirtyBounds(
      { minX, minY, maxX, maxY },
      CHUNK_OVERSCAN_TILES,
      continent.width,
      continent.height
    );

    const entityMinX = compileBounds.minX - DETAIL_ENTITY_INDEX_PAD_TILES;
    const entityMinY = compileBounds.minY - DETAIL_ENTITY_INDEX_PAD_TILES;
    const entityMaxX = compileBounds.maxX + DETAIL_ENTITY_INDEX_PAD_TILES;
    const entityMaxY = compileBounds.maxY + DETAIL_ENTITY_INDEX_PAD_TILES;
    const localWilderness: WildernessLayerResult | null | undefined = layers.wilderness
      ? {
          tallGrassGrid: layers.wilderness.tallGrassGrid,
          tallGrassPatches: layers.wilderness.tallGrassPatches,
          trees: querySpatialBuckets(
            this.wildernessTreesBucket.buckets,
            entityMinX,
            entityMinY,
            entityMaxX,
            entityMaxY
          ),
          props: querySpatialBuckets(
            this.wildernessPropsBucket.buckets,
            entityMinX,
            entityMinY,
            entityMaxX,
            entityMaxY
          )
        }
      : layers.wilderness;
    const localNpcs = layers.npcs
      ? querySpatialBuckets(this.npcsBucket.buckets, entityMinX, entityMinY, entityMaxX, entityMaxY)
      : undefined;

    const { instructions, uniqueFilenames } = buildMapBlitInstructions(
      continent,
      layers.pois,
      layers.pathGrid,
      layers.bridgeGrid,
      localWilderness,
      {
        bounds: compileBounds,
        groundBounds: { minX, minY, maxX, maxY },
        manualPathGrid: layers.manualPathGrid,
        ledges: layers.ledges,
        progressionObstacles: layers.progressionObstacles,
        microVignettes: layers.microVignettes,
        npcs: localNpcs,
        routeNetwork: layers.routeNetwork,
        layerVisibility: layers.layerVisibility,
        summitRubble: layers.summitRubble
      }
    );

    if (collectMissingImagesIfUncached(uniqueFilenames, missingImagesOut)) {
      return null;
    }

    const surface = renderTileBlitsToOffscreenChunk(instructions, minX, minY, tileW, tileH);
    if (!surface) return null;

    return { cx, cy, tileW, tileH, canvas: surface.canvas };
  }

  private getLodUpgradeVersionKey(): string {
    return `${this.imageCacheRevision}:${getImageCache().size}:${this.regionalRealArtVersion}`;
  }

  private shouldAttemptPlaceholderUpgrade(entry: CachedChunkEntry): boolean {
    if (!entry.isPlaceholder) return false;
    const currentVersion = this.getLodUpgradeVersionKey();
    if (entry.placeholderVersion === currentVersion) return false;
    if (this.isPreloadingImages && entry.placeholderCacheSize === getImageCache().size) {
      return false;
    }
    return true;
  }

  private storeChunkEntry(
    tier: ViewportLodTier,
    key: string,
    entry: CachedChunkEntry
  ): CachedChunkEntry {
    const cache = this.lodChunkCaches[tier];
    const existing = cache.get(key);
    if (existing) {
      if (existing.isPlaceholder && entry.isPlaceholder) {
        releaseCanvasMemory(entry.canvas);
        const updated: CachedChunkEntry = {
          ...existing,
          placeholderVersion: entry.placeholderVersion,
          placeholderCacheSize: entry.placeholderCacheSize
        };
        cache.set(key, updated);
        return updated;
      }
      releaseCanvasMemory(existing.canvas);
    }
    cache.set(key, entry);
    if (tier === 'regional' && !entry.isPlaceholder) {
      this.regionalRealArtVersion += 1;
    }
    return entry;
  }

  private rasterizeLodTierChunk(
    tier: ViewportLodTier,
    cx: number,
    cy: number,
    missingImagesOut: Set<string>
  ): CachedChunkEntry | null {
    const continent = this.continent;
    const layers = this.layers;
    if (!continent || !layers) return null;

    if (tier === 'detail') {
      return this.rasterizeChunkSync(cx, cy, missingImagesOut);
    }

    if (tier === 'continent') {
      const downsampled = downsampleRegionalToContinentChunk({
        cx,
        cy,
        continentWidth: continent.width,
        continentHeight: continent.height,
        regionalCache: this.lodChunkCaches.regional
      });
      if (downsampled) {
        return downsampled;
      }
    }

    if (isReadyOfficialRasterImage(layers.officialRasterImage)) {
      return this.rasterizeOfficialRasterLodChunk(tier, cx, cy, layers.officialRasterImage);
    }
    if (layers.isOfficialRasterMode) {
      return null;
    }

    const spec = LOD_TIER_SPECS[tier];
    const overscan = LOD_OVERSCAN_TILES_BY_TIER[tier] + DETAIL_ENTITY_INDEX_PAD_TILES;
    const lodMinX = cx * spec.chunkTiles - overscan;
    const lodMinY = cy * spec.chunkTiles - overscan;
    const lodMaxX = (cx + 1) * spec.chunkTiles + overscan;
    const lodMaxY = (cy + 1) * spec.chunkTiles + overscan;
    const localLayers: DirtyRectRenderLayers =
      layers.wilderness || layers.npcs
        ? {
            ...layers,
            wilderness: layers.wilderness
              ? {
                  tallGrassGrid: layers.wilderness.tallGrassGrid,
                  tallGrassPatches: layers.wilderness.tallGrassPatches,
                  trees: querySpatialBuckets(
                    this.wildernessTreesBucket.buckets,
                    lodMinX,
                    lodMinY,
                    lodMaxX,
                    lodMaxY
                  ),
                  props: querySpatialBuckets(
                    this.wildernessPropsBucket.buckets,
                    lodMinX,
                    lodMinY,
                    lodMaxX,
                    lodMaxY
                  )
                }
              : layers.wilderness,
            npcs: layers.npcs
              ? querySpatialBuckets(this.npcsBucket.buckets, lodMinX, lodMinY, lodMaxX, lodMaxY)
              : layers.npcs
          }
        : layers;

    const rasterized = rasterizeMipmapLodChunk({
      cx,
      cy,
      spec,
      continent,
      layers: localLayers,
      missingImagesOut
    });
    if (!rasterized) return null;
    if (rasterized.isPlaceholder) {
      return {
        ...rasterized,
        placeholderVersion: this.getLodUpgradeVersionKey(),
        placeholderCacheSize: getImageCache().size
      };
    }
    return rasterized;
  }

  private triggerAsyncImagePreload(missingImages: ReadonlySet<string>): void {
    if (missingImages.size === 0) return;
    const imgCache = getImageCache();
    for (const file of missingImages) {
      if (!imgCache.has(file) && !this.attemptedPreloadFiles.has(file)) {
        this.attemptedPreloadFiles.add(file);
        this.pendingPreloadQueue.add(file);
      }
    }
    if (this.pendingPreloadQueue.size === 0 || this.isPreloadingImages) return;
    this.flushPendingImagePreloadQueue();
  }

  private flushPendingImagePreloadQueue(): void {
    if (this.isPreloadingImages || this.pendingPreloadQueue.size === 0) return;
    const batch = new Set<string>(this.pendingPreloadQueue);
    this.pendingPreloadQueue.clear();
    const token = this.generationToken;
    this.isPreloadingImages = true;
    void preloadTileImages(batch).finally(() => {
      this.isPreloadingImages = false;
      this.imageCacheRevision += 1;
      if (token !== this.generationToken) {
        this.pendingPreloadQueue.clear();
        return;
      }
      if (this.pendingPreloadQueue.size > 0) {
        this.flushPendingImagePreloadQueue();
      }
      this.onImagesReady?.();
    });
  }

  private prewarmDetailChunkList(coords: readonly ChunkCoord[], budgetMs: number): number {
    if (!this.continent || !this.layers || coords.length === 0) return 0;
    const detailCache = this.lodChunkCaches.detail;
    const missingImages = new Set<string>();
    const startMs = performance.now();
    let warmed = 0;
    let remainingCold = 0;

    for (let i = 0; i < coords.length; i++) {
      const coord = coords[i]!;
      if (this.isChunkOccluded('detail', coord.cx, coord.cy)) continue;
      const key = getChunkCacheKey(coord.cx, coord.cy);
      if (detailCache.has(key)) continue;

      if (warmed > 0 && performance.now() - startMs >= budgetMs) {
        remainingCold++;
        continue;
      }
      const entry = this.rasterizeChunkSync(coord.cx, coord.cy, missingImages);
      if (entry) {
        detailCache.set(key, entry);
        warmed += 1;
      } else {
        remainingCold += 1;
      }
    }

    if (missingImages.size > 0) {
      this.triggerAsyncImagePreload(missingImages);
    }
    return remainingCold;
  }

  /**
   * Pre-warms a halo of chunks surrounding the visible viewport ONLY in the currently
   * active LOD tier (upgrading placeholders when mipmap sprites become ready).
   */
  public prewarmVisibleOverscan(
    camera: ViewportCameraState,
    overscanChunks = 1,
    budgetMs = 4,
    forcedLodTier?: ViewportLodTier | null
  ): number {
    if (forcedLodTier) return 0;
    const continent = this.continent;
    const layers = this.layers;
    if (!continent || !layers) return 0;

    const tier = selectViewportLodTier(camera.zoom);
    const spec = LOD_TIER_SPECS[tier];
    const cache = this.lodChunkCaches[tier];
    const range = computeLodVisibleChunkRange(
      camera,
      continent.width,
      continent.height,
      spec.chunkTiles
    );
    const maxChunkX = Math.max(0, Math.ceil(continent.width / spec.chunkTiles) - 1);
    const maxChunkY = Math.max(0, Math.ceil(continent.height / spec.chunkTiles) - 1);
    const minCx = Math.max(0, range.minCx - overscanChunks);
    const maxCx = Math.min(maxChunkX, range.maxCx + overscanChunks);
    const minCy = Math.max(0, range.minCy - overscanChunks);
    const maxCy = Math.min(maxChunkY, range.maxCy + overscanChunks);

    const ringCoords: ChunkCoord[] = [];
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        if (this.isChunkOccluded(tier, cx, cy)) continue;
        const existing = cache.get(getChunkCacheKey(cx, cy));
        if (!existing || this.shouldAttemptPlaceholderUpgrade(existing)) {
          ringCoords.push({ cx, cy });
        }
      }
    }

    const startTotalMs = performance.now();
    let remainingOwn = 0;
    if (tier === 'detail') {
      remainingOwn = this.prewarmDetailChunkList(ringCoords, budgetMs);
    } else {
      const missingImages = new Set<string>();
      const startMs = performance.now();
      let warmed = 0;
      for (let i = 0; i < ringCoords.length; i++) {
        if (warmed > 0 && performance.now() - startMs >= budgetMs) {
          remainingOwn = ringCoords.length - i;
          break;
        }
        const coord = ringCoords[i]!;
        const fresh = this.rasterizeLodTierChunk(tier, coord.cx, coord.cy, missingImages);
        if (fresh) {
          this.storeChunkEntry(tier, getChunkCacheKey(coord.cx, coord.cy), fresh);
          warmed += 1;
        }
      }

      if (missingImages.size > 0) {
        this.triggerAsyncImagePreload(missingImages);
      }
    }

    if (this.backdropEngine && this.backdropSource) {
      const elapsedMs = performance.now() - startTotalMs;
      const remainingBudget = budgetMs - elapsedMs;
      if (remainingBudget > 0.5) {
        const offsetPx = this.backdropSource.originOffsetTiles * CANVAS_TILE_SIZE * camera.zoom;
        remainingOwn += this.backdropEngine.prewarmVisibleOverscan(
          { ...camera, panX: camera.panX - offsetPx, panY: camera.panY - offsetPx },
          overscanChunks,
          remainingBudget
        );
      } else {
        remainingOwn += 1;
      }
    }
    return remainingOwn;
  }

  /**
   * Pre-warms detail chunks covering an ordered list of world pixel coordinates (e.g. a planned route),
   * queuing missing PNG assets for parallel download and rasterizing cold chunks within budget.
   */
  public prewarmWorldPoints(
    worldPoints: readonly { readonly x: number; readonly y: number }[],
    budgetMs = 4
  ): number {
    const continent = this.continent;
    if (!continent || worldPoints.length === 0) return 0;

    const detailCache = this.lodChunkCaches.detail;
    const maxChunkX = Math.max(0, Math.ceil(continent.width / CHUNK_SIZE_TILES) - 1);
    const maxChunkY = Math.max(0, Math.ceil(continent.height / CHUNK_SIZE_TILES) - 1);
    const seen = new Set<string>();
    const coords: ChunkCoord[] = [];

    for (const pt of worldPoints) {
      const cx = Math.max(0, Math.min(maxChunkX, Math.floor(pt.x / CHUNK_SIZE_PX)));
      const cy = Math.max(0, Math.min(maxChunkY, Math.floor(pt.y / CHUNK_SIZE_PX)));
      const key = getChunkCacheKey(cx, cy);
      if (seen.has(key) || detailCache.has(key)) continue;
      seen.add(key);
      coords.push({ cx, cy });
    }

    const startMs = performance.now();
    let remaining = this.prewarmDetailChunkList(coords, budgetMs);
    if (this.backdropEngine && this.backdropSource) {
      const remainingBudget = budgetMs - (performance.now() - startMs);
      if (remainingBudget > 0.5) {
        const offsetPx = this.backdropSource.originOffsetTiles * CANVAS_TILE_SIZE;
        const shiftedPoints = worldPoints.map((pt) => ({
          x: pt.x + offsetPx,
          y: pt.y + offsetPx
        }));
        remaining += this.backdropEngine.prewarmWorldPoints(shiftedPoints, remainingBudget);
      } else if (remaining === 0) {
        remaining = 1;
      }
    }
    return remaining;
  }

  private drawCoarserCachedFallback(
    ctx: CanvasRenderingContext2D,
    camera: ViewportCameraState,
    continent: ContinentMapResult,
    targetTier: ViewportLodTier
  ): boolean {
    const fallbackTiers: readonly ViewportLodTier[] =
      targetTier === 'detail' ? ['regional', 'continent'] : ['continent'];

    for (const fallbackTier of fallbackTiers) {
      if (fallbackTier === targetTier) continue;
      const cache = this.lodChunkCaches[fallbackTier];
      if (cache.size === 0) continue;
      const spec = LOD_TIER_SPECS[fallbackTier];
      const range = computeLodVisibleChunkRange(
        camera,
        continent.width,
        continent.height,
        spec.chunkTiles
      );
      for (let cy = range.minCy; cy <= range.maxCy; cy++) {
        for (let cx = range.minCx; cx <= range.maxCx; cx++) {
          const entry = cache.get(getChunkCacheKey(cx, cy));
          if (!entry) continue;
          const dest = computeSeamlessChunkDestRect(
            cx,
            cy,
            entry.tileW,
            entry.tileH,
            camera.panX,
            camera.panY,
            camera.zoom,
            spec.chunkTiles
          );
          ctx.drawImage(entry.canvas, dest.dx, dest.dy, dest.dw, dest.dh);
        }
      }
      return true;
    }
    return false;
  }

  private hasUncachedChunksInRange(
    tier: ViewportLodTier,
    cache: ReadonlyMap<string, CachedChunkEntry>,
    range: ChunkRange
  ): boolean {
    for (let cy = range.minCy; cy <= range.maxCy; cy++) {
      for (let cx = range.minCx; cx <= range.maxCx; cx++) {
        if (this.isChunkOccluded(tier, cx, cy)) continue;
        if (!cache.has(getChunkCacheKey(cx, cy))) {
          return true;
        }
      }
    }
    return false;
  }

  private drawCachedChunksAndCollectPending(
    ctx: CanvasRenderingContext2D,
    tier: ViewportLodTier,
    cache: Map<string, CachedChunkEntry>,
    range: ChunkRange,
    camera: ViewportCameraState,
    chunkTiles: number
  ): { readonly cachedHits: number; readonly pendingCoords: readonly ChunkCoord[] } {
    const pendingCoords: ChunkCoord[] = [];
    let cachedHits = 0;

    for (let cy = range.minCy; cy <= range.maxCy; cy++) {
      for (let cx = range.minCx; cx <= range.maxCx; cx++) {
        if (this.isChunkOccluded(tier, cx, cy)) continue;
        const key = getChunkCacheKey(cx, cy);
        const cached = cache.get(key);
        if (cached) {
          cache.delete(key);
          cache.set(key, cached);
          const dest = computeSeamlessChunkDestRect(
            cx,
            cy,
            cached.tileW,
            cached.tileH,
            camera.panX,
            camera.panY,
            camera.zoom,
            chunkTiles
          );
          ctx.drawImage(cached.canvas, dest.dx, dest.dy, dest.dw, dest.dh);
          cachedHits += 1;
          if (this.shouldAttemptPlaceholderUpgrade(cached)) {
            pendingCoords.push({ cx, cy });
          }
        } else {
          pendingCoords.push({ cx, cy });
        }
      }
    }

    return { cachedHits, pendingCoords };
  }

  /**
   * Renders the visible continent viewport onto a viewport-sized canvas using
   * the optimal 3-tier spatial LOD (`detail`, `regional`, `continent`) so drawn chunks
   * stay bounded at ~4-28 across any zoom depth.
   */
  public renderViewport(
    canvas: HTMLCanvasElement,
    camera: ViewportCameraState,
    dpr = 1,
    sharedDeadlineMs?: number,
    options?: ViewportRenderOptions
  ): ViewportRenderStats {
    const frameDeadlineMs = sharedDeadlineMs ?? performance.now() + CHUNK_FRAME_BUDGET_MS;
    const backdropEngine = this.backdropEngine;
    const backdropSource = this.backdropSource;
    if (!backdropEngine || !backdropSource) {
      return this.renderOwnLayer(canvas, camera, dpr, true, frameDeadlineMs, false, options);
    }

    const offsetPx = backdropSource.originOffsetTiles * CANVAS_TILE_SIZE * camera.zoom;
    const backdropStats = backdropEngine.renderViewport(
      canvas,
      { ...camera, panX: camera.panX - offsetPx, panY: camera.panY - offsetPx },
      dpr,
      frameDeadlineMs,
      options
    );
    const ownStats = this.renderOwnLayer(
      canvas,
      camera,
      dpr,
      false,
      frameDeadlineMs,
      backdropStats.rasterizedNow > 0,
      options
    );
    return {
      activeLod: ownStats.activeLod,
      visibleChunks: ownStats.visibleChunks + backdropStats.visibleChunks,
      cachedHits: ownStats.cachedHits + backdropStats.cachedHits,
      rasterizedNow: ownStats.rasterizedNow + backdropStats.rasterizedNow,
      pendingChunks: ownStats.pendingChunks + backdropStats.pendingChunks,
      loadingImages: ownStats.loadingImages || backdropStats.loadingImages
    };
  }

  /**
   * Renders this engine's own chunk layer. With `clearBackground: false` it composites on top of
   * what the padded ocean backdrop engine already painted into the same canvas this frame.
   */
  private renderOwnLayer(
    canvas: HTMLCanvasElement,
    camera: ViewportCameraState,
    dpr: number,
    clearBackground: boolean,
    frameDeadlineMs: number,
    backdropAlreadyRasterized = false,
    options?: ViewportRenderOptions
  ): ViewportRenderStats {
    const cappedDpr = options?.maxDpr !== undefined ? Math.min(dpr, options.maxDpr) : dpr;
    const safeDpr = Math.max(1, cappedDpr);
    const backingW = Math.max(1, Math.round(camera.viewportWidth * safeDpr));
    const backingH = Math.max(1, Math.round(camera.viewportHeight * safeDpr));

    if (canvas.width !== backingW || canvas.height !== backingH) {
      canvas.width = backingW;
      canvas.height = backingH;
    }

    const activeLod = options?.forcedLodTier ?? selectViewportLodTier(camera.zoom);
    const spec = LOD_TIER_SPECS[activeLod];
    const cache = this.lodChunkCaches[activeLod];

    const ctx = canvas.getContext('2d');
    const continent = this.continent;
    const layers = this.layers;
    if (!ctx || !continent || !layers) {
      return {
        activeLod,
        visibleChunks: 0,
        cachedHits: 0,
        rasterizedNow: 0,
        pendingChunks: 0,
        loadingImages: false
      };
    }

    ctx.setTransform(safeDpr, 0, 0, safeDpr, 0, 0);
    const enableSmoothing = activeLod !== 'detail';
    const useLowPower = options?.lowPower ?? this.lowPowerMode;
    ctx.imageSmoothingEnabled = enableSmoothing;
    if (enableSmoothing) {
      ctx.imageSmoothingQuality = useLowPower ? 'low' : 'medium';
    }
    if (clearBackground) {
      ctx.fillStyle = OCEAN_VOID_FILL_HEX;
      ctx.fillRect(0, 0, camera.viewportWidth, camera.viewportHeight);
    }

    const range = computeLodVisibleChunkRange(
      camera,
      continent.width,
      continent.height,
      spec.chunkTiles
    );
    if (range.minCx > range.maxCx || range.minCy > range.maxCy) {
      return {
        activeLod,
        visibleChunks: 0,
        cachedHits: 0,
        rasterizedNow: 0,
        pendingChunks: 0,
        loadingImages: this.isPreloadingImages
      };
    }

    const visibleChunks = (range.maxCx - range.minCx + 1) * (range.maxCy - range.minCy + 1);
    if (this.hasUncachedChunksInRange(activeLod, cache, range)) {
      if (clearBackground) {
        this.drawPreviewBackdrop(ctx, camera, continent);
      }
      this.drawCoarserCachedFallback(ctx, camera, continent, activeLod);
    }

    const { cachedHits, pendingCoords } = this.drawCachedChunksAndCollectPending(
      ctx,
      activeLod,
      cache,
      range,
      camera,
      spec.chunkTiles
    );

    const missingImages = new Set<string>();
    let rasterizedNow = 0;
    let remainingPending = pendingCoords.length;

    for (let i = 0; i < pendingCoords.length; i++) {
      if (
        (rasterizedNow > 0 || backdropAlreadyRasterized) &&
        performance.now() >= frameDeadlineMs
      ) {
        break;
      }
      const coord = pendingCoords[i]!;
      const entry = this.rasterizeLodTierChunk(activeLod, coord.cx, coord.cy, missingImages);
      if (entry) {
        const stored = this.storeChunkEntry(activeLod, getChunkCacheKey(coord.cx, coord.cy), entry);
        const dest = computeSeamlessChunkDestRect(
          coord.cx,
          coord.cy,
          stored.tileW,
          stored.tileH,
          camera.panX,
          camera.panY,
          camera.zoom,
          spec.chunkTiles
        );
        ctx.drawImage(stored.canvas, dest.dx, dest.dy, dest.dw, dest.dh);
        rasterizedNow += 1;
        remainingPending -= 1;
      }
    }

    const headroom = useLowPower
      ? LOW_POWER_EXTRA_VISIBLE_CACHE_HEADROOM
      : EXTRA_VISIBLE_CACHE_HEADROOM;
    this.evictLruIfNeeded(activeLod, visibleChunks + headroom);
    if (missingImages.size > 0) {
      this.triggerAsyncImagePreload(missingImages);
    }

    return {
      activeLod,
      visibleChunks,
      cachedHits,
      rasterizedNow,
      pendingChunks: remainingPending,
      loadingImages: this.isPreloadingImages
    };
  }

  /**
   * Composes the full native-resolution continent map on demand for PNG export,
   * reusing cached detail chunks and freeing temporary canvas memory immediately after encoding.
   */
  public async exportFullMapToBlob(): Promise<Blob | null> {
    const continent = this.continent;
    const layers = this.layers;
    if (!continent || !layers || typeof document === 'undefined') return null;

    // The backdrop margin (land and forest continued past the world frame) is part of the map: the
    // export spans it whole instead of clipping it at the world frame.
    const backdropEngine = this.backdropSource ? this.backdropEngine : null;
    const marginPx =
      backdropEngine && this.backdropSource
        ? this.backdropSource.originOffsetTiles * CANVAS_TILE_SIZE
        : 0;
    const totalW = continent.width * CANVAS_TILE_SIZE + 2 * marginPx;
    const totalH = continent.height * CANVAS_TILE_SIZE + 2 * marginPx;
    const exportCanvas = createOffscreenChunkCanvas(totalW, totalH);
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) {
      releaseCanvasMemory(exportCanvas);
      return null;
    }

    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = OCEAN_VOID_FILL_HEX;
    ctx.fillRect(0, 0, totalW, totalH);

    if (backdropEngine) await backdropEngine.composeDetailChunksInto(ctx, 0, 0);
    await this.composeDetailChunksInto(ctx, marginPx, marginPx);

    return new Promise((resolve) => {
      exportCanvas.toBlob((blob) => {
        releaseCanvasMemory(exportCanvas);
        resolve(blob);
      }, 'image/png');
    });
  }

  /** Draws every native-resolution detail chunk into `ctx`, shifted by `(offsetPx, offsetPy)`. */
  private async composeDetailChunksInto(
    ctx: CanvasRenderingContext2D,
    offsetPx: number,
    offsetPy: number
  ): Promise<void> {
    const continent = this.continent;
    if (!continent) return;

    const detailCache = this.lodChunkCaches.detail;
    const chunksX = Math.ceil(continent.width / CHUNK_SIZE_TILES);
    const chunksY = Math.ceil(continent.height / CHUNK_SIZE_TILES);
    const missingImages = new Set<string>();

    for (let cy = 0; cy < chunksY; cy++) {
      for (let cx = 0; cx < chunksX; cx++) {
        const destX = offsetPx + cx * CHUNK_SIZE_PX;
        const destY = offsetPy + cy * CHUNK_SIZE_PX;
        const cached = detailCache.get(getChunkCacheKey(cx, cy));
        if (cached) {
          ctx.drawImage(cached.canvas, destX, destY);
          continue;
        }
        let fresh = this.rasterizeChunkSync(cx, cy, missingImages);
        if (!fresh && missingImages.size > 0) {
          await preloadTileImages(missingImages);
          missingImages.clear();
          fresh = this.rasterizeChunkSync(cx, cy, missingImages);
        }
        if (fresh) {
          ctx.drawImage(fresh.canvas, destX, destY);
          releaseCanvasMemory(fresh.canvas);
        }
      }
    }
  }
}
