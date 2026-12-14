/**
 * test_aventura/logic/map/canvasLodTileRasterizer.ts
 *
 * GOOGLE-MAPS STYLE MULTI-TIER LOD SELECTOR & REAL-ART MIPMAP CHUNK RASTERIZER
 *
 * Provides 3 discrete spatial Level-Of-Detail tiers (`detail`, `regional`, `continent`)
 * with pre-downsampled real-art mipmap sprite blitting, cascaded `regional -> continent`
 * 2x2 downsampling, and instant zero-PNG simplified placeholder fallback while sprites load.
 */

import { RGBA_CHANNEL_COUNT } from '../../config/continentWorkerConfig.ts';
import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import type { UrbanBuildingType } from '../../types/map/poiTypes.ts';
import { expandDirtyBounds } from '../utils/gridGeometryUtils.ts';
import type { ViewportCameraState } from './canvasChunkedViewport.ts';
import {
  areAllTileImagesCached,
  getImageCache,
  getMipSprite,
  SPRITE_MIP_FACTORS,
  type SpriteMipScale
} from './canvasImageLoader.ts';
import { buildMapBlitInstructions, writeCellPreviewPixel } from './canvasTileRenderer.ts';
import type { DirtyRectRenderLayers } from './canvasViewportBlitter.ts';
import type { ContinentMapResult } from './continentGenerator.ts';

export const VIEWPORT_LOD_TIERS = ['detail', 'regional', 'continent'] as const;
export type ViewportLodTier = (typeof VIEWPORT_LOD_TIERS)[number];

export interface LodTierSpec {
  readonly tier: ViewportLodTier;
  readonly chunkTiles: number;
  readonly pixelsPerTile: number;
  readonly backingPx: number;
  readonly maxCachedChunks: number;
}

export interface LodChunkRange {
  readonly minCx: number;
  readonly maxCx: number;
  readonly minCy: number;
  readonly maxCy: number;
}

export const DETAIL_CHUNK_TILES = 16 as const;
const REGIONAL_CHUNK_TILES = 64 as const;
const CONTINENT_CHUNK_TILES = 128 as const;
const REGIONAL_PX_PER_TILE = 8 as const;
const CONTINENT_PX_PER_TILE = 4 as const;
const REGIONAL_OVERSCAN_TILES = 4 as const;
const CONTINENT_OVERSCAN_TILES = 2 as const;
const REGIONAL_TO_CONTINENT_RATIO = CONTINENT_CHUNK_TILES / REGIONAL_CHUNK_TILES;

const OCEAN_VOID_FILL_HEX = '#0a1428' as const;

type ZoomedOutLodTier = Exclude<ViewportLodTier, 'detail'>;

const MIP_SCALE_BY_LOD_TIER: Readonly<Record<ZoomedOutLodTier, SpriteMipScale>> = {
  regional: 'quarter',
  continent: 'eighth'
};

export const LOD_OVERSCAN_TILES_BY_TIER: Readonly<Record<ZoomedOutLodTier, number>> = {
  regional: REGIONAL_OVERSCAN_TILES,
  continent: CONTINENT_OVERSCAN_TILES
};

const DETAIL_MIN_ZOOM = 0.4 as const;
const REGIONAL_MIN_ZOOM = 0.15 as const;
const MIN_FIT_MARGIN_X_PX = 24 as const;
const MIN_FIT_MARGIN_Y_PX = 120 as const;
const ABS_MIN_FIT_ZOOM = 0.015 as const;
const MAX_FIT_ZOOM_CAP = 0.65 as const;
const MIN_PLAYER_BEACON_SCREEN_PX = 36 as const;
const CONTINENT_TREE_SIZE_FACTOR = 1.4 as const;
const MIN_TREE_PIXEL_SPAN = 2 as const;
const LEDGE_STROKE_HEIGHT_RATIO = 0.65 as const;
const MIN_BUILDING_PIXEL_SPAN = 2 as const;
const MIN_ROOF_ACCENT_SPAN_PX = 6 as const;
const ROOF_ACCENT_HEIGHT_RATIO = 0.3 as const;

const FOREST_COLOR_REGIONAL = '#14532d' as const;
const FOREST_COLOR_CONTINENT = '#166534' as const;
const TALL_GRASS_COLOR = '#16a34a' as const;
const BRIDGE_COLOR = '#b45309' as const;
const MANUAL_PATH_COLOR = '#d6b372' as const;
const PAVED_PLAZA_COLOR = '#94a3b8' as const;
const LEDGE_SHADOW_COLOR = '#334155' as const;
const BUILDING_DEFAULT_COLOR = '#475569' as const;
const BUILDING_ROOF_ACCENT_COLOR = '#e2e8f0' as const;

const BUILDING_TYPE_COLORS: Readonly<Partial<Record<UrbanBuildingType, string>>> = {
  pokecenter: '#e11d48',
  pokemart: '#0284c7',
  gym: '#d97706',
  pokemon_league: '#b45309',
  checkpoint_gate: '#64748b',
  lab: '#0d9488',
  dept_store: '#2563eb',
  tower: '#7c3aed'
};

export const LOD_TIER_SPECS: Readonly<Record<ViewportLodTier, LodTierSpec>> = {
  detail: {
    tier: 'detail',
    chunkTiles: DETAIL_CHUNK_TILES,
    pixelsPerTile: CANVAS_TILE_SIZE,
    backingPx: DETAIL_CHUNK_TILES * CANVAS_TILE_SIZE,
    maxCachedChunks: 180
  },
  regional: {
    tier: 'regional',
    chunkTiles: REGIONAL_CHUNK_TILES,
    pixelsPerTile: REGIONAL_PX_PER_TILE,
    backingPx: REGIONAL_CHUNK_TILES * REGIONAL_PX_PER_TILE,
    maxCachedChunks: 64
  },
  continent: {
    tier: 'continent',
    chunkTiles: CONTINENT_CHUNK_TILES,
    pixelsPerTile: CONTINENT_PX_PER_TILE,
    backingPx: CONTINENT_CHUNK_TILES * CONTINENT_PX_PER_TILE,
    maxCachedChunks: 24
  }
};

/**
 * Selects the spatial LOD tier so visible chunks on screen stay bounded
 * cleanly regardless of map dimensions or zoom depth.
 */
export function selectViewportLodTier(zoom: number): ViewportLodTier {
  if (zoom >= DETAIL_MIN_ZOOM) return 'detail';
  if (zoom >= REGIONAL_MIN_ZOOM) return 'regional';
  return 'continent';
}

/**
 * Computes a comfortable zoom floor that fits the entire continent inside the
 * current viewport (used by both Croquis Kanto and Continent Studio).
 */
export function computeContinentFitZoom(
  viewportWidth: number,
  viewportHeight: number,
  continentWidth: number,
  continentHeight: number
): number {
  const safeVpW = Math.max(MIN_FIT_MARGIN_X_PX * 2, viewportWidth - MIN_FIT_MARGIN_X_PX);
  const safeVpH = Math.max(MIN_FIT_MARGIN_Y_PX, viewportHeight - MIN_FIT_MARGIN_Y_PX);
  const worldW = Math.max(1, continentWidth) * CANVAS_TILE_SIZE;
  const worldH = Math.max(1, continentHeight) * CANVAS_TILE_SIZE;
  const rawFit = Math.min(safeVpW / worldW, safeVpH / worldH);
  return Math.max(ABS_MIN_FIT_ZOOM, Math.min(MAX_FIT_ZOOM_CAP, rawFit));
}

/**
 * Computes counter-scale factor applied to Red's sprite token so Red maintains
 * at least ~36 screen px height when zoomed out to regional/continent view,
 * while staying locked at 1:1 with overworld NPCs throughout the `detail` LOD tier.
 */
export function computePlayerBeaconScale(zoom: number, baseSpritePx: number): number {
  if (zoom <= 0 || baseSpritePx <= 0) return 1;
  if (selectViewportLodTier(zoom) === 'detail') return 1;
  return Math.max(1, MIN_PLAYER_BEACON_SCREEN_PX / (baseSpritePx * zoom));
}

/**
 * Computes the inclusive chunk range for any LOD tier `chunkTiles`.
 */
export function computeLodVisibleChunkRange(
  camera: ViewportCameraState,
  continentWidth: number,
  continentHeight: number,
  chunkTiles: number
): LodChunkRange {
  if (
    continentWidth <= 0 ||
    continentHeight <= 0 ||
    chunkTiles <= 0 ||
    camera.viewportWidth <= 0 ||
    camera.viewportHeight <= 0 ||
    camera.zoom <= 0
  ) {
    return { minCx: 0, maxCx: -1, minCy: 0, maxCy: -1 };
  }

  const chunkWorldPx = chunkTiles * CANVAS_TILE_SIZE;
  const maxChunkX = Math.ceil(continentWidth / chunkTiles) - 1;
  const maxChunkY = Math.ceil(continentHeight / chunkTiles) - 1;

  const worldLeft = -camera.panX / camera.zoom;
  const worldTop = -camera.panY / camera.zoom;
  const worldRight = (camera.viewportWidth - camera.panX) / camera.zoom;
  const worldBottom = (camera.viewportHeight - camera.panY) / camera.zoom;

  const minCx = Math.max(0, Math.floor(worldLeft / chunkWorldPx));
  const maxCx = Math.min(maxChunkX, Math.floor(Math.max(0, worldRight - 1) / chunkWorldPx));
  const minCy = Math.max(0, Math.floor(worldTop / chunkWorldPx));
  const maxCy = Math.min(maxChunkY, Math.floor(Math.max(0, worldBottom - 1) / chunkWorldPx));

  return { minCx, maxCx, minCy, maxCy };
}

function paintBaseTerrainLayer(
  ctx: CanvasRenderingContext2D,
  continent: ContinentMapResult,
  layers: DirtyRectRenderLayers,
  minX: number,
  minY: number,
  tileW: number,
  tileH: number,
  pxPerTile: number
): void {
  if (typeof ImageData === 'undefined') return;
  const tinyCanvas = document.createElement('canvas');
  tinyCanvas.width = tileW;
  tinyCanvas.height = tileH;
  const tinyCtx = tinyCanvas.getContext('2d');
  if (!tinyCtx) return;

  const showPaths = layers.layerVisibility?.paths !== false;
  const activePathGrid = showPaths ? layers.pathGrid : ([] as readonly (readonly boolean[])[]);
  const pixels = new Uint8ClampedArray(tileW * tileH * RGBA_CHANNEL_COUNT);
  for (let dy = 0; dy < tileH; dy++) {
    const ty = minY + dy;
    const rowBase = dy * tileW;
    for (let dx = 0; dx < tileW; dx++) {
      writeCellPreviewPixel(
        pixels,
        (rowBase + dx) * RGBA_CHANNEL_COUNT,
        continent,
        activePathGrid,
        minX + dx,
        ty
      );
    }
  }
  tinyCtx.putImageData(new ImageData(pixels, tileW, tileH), 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tinyCanvas, 0, 0, tileW * pxPerTile, tileH * pxPerTile);
  tinyCanvas.width = 0;
  tinyCanvas.height = 0;
}

function paintBooleanGridLayer(
  ctx: CanvasRenderingContext2D,
  grid: readonly (readonly boolean[])[] | undefined,
  fillColor: string,
  minX: number,
  minY: number,
  tileW: number,
  tileH: number,
  pxPerTile: number
): void {
  if (!grid || grid.length === 0) return;
  ctx.fillStyle = fillColor;
  for (let dy = 0; dy < tileH; dy++) {
    const row = grid[minY + dy];
    if (!row) continue;
    for (let dx = 0; dx < tileW; dx++) {
      if (row[minX + dx]) {
        ctx.fillRect(dx * pxPerTile, dy * pxPerTile, pxPerTile, pxPerTile);
      }
    }
  }
}

function paintSimplifiedLedges(
  ctx: CanvasRenderingContext2D,
  layers: DirtyRectRenderLayers,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  pxPerTile: number
): void {
  if (!layers.ledges) return;
  ctx.fillStyle = LEDGE_SHADOW_COLOR;
  const ledgeH = Math.max(MIN_TREE_PIXEL_SPAN, pxPerTile * LEDGE_STROKE_HEIGHT_RATIO);
  for (let i = 0; i < layers.ledges.length; i++) {
    const run = layers.ledges[i]!;
    for (let c = 0; c < run.cells.length; c++) {
      const cell = run.cells[c]!;
      if (cell.x < minX || cell.x >= maxX || cell.y < minY || cell.y >= maxY) continue;
      ctx.fillRect((cell.x - minX) * pxPerTile, (cell.y - minY) * pxPerTile, pxPerTile, ledgeH);
    }
  }
}

function paintSimplifiedRoutesAndVegetation(
  ctx: CanvasRenderingContext2D,
  layers: DirtyRectRenderLayers,
  minX: number,
  minY: number,
  tileW: number,
  tileH: number,
  pxPerTile: number,
  tier: ViewportLodTier
): void {
  const showPaths = layers.layerVisibility?.paths !== false;
  const showTrees = layers.layerVisibility?.trees !== false;
  const maxX = minX + tileW;
  const maxY = minY + tileH;

  if (showPaths) {
    paintBooleanGridLayer(
      ctx,
      layers.bridgeGrid,
      BRIDGE_COLOR,
      minX,
      minY,
      tileW,
      tileH,
      pxPerTile
    );
    paintBooleanGridLayer(
      ctx,
      layers.manualPathGrid,
      MANUAL_PATH_COLOR,
      minX,
      minY,
      tileW,
      tileH,
      pxPerTile
    );
  }

  if (showTrees && layers.wilderness) {
    paintBooleanGridLayer(
      ctx,
      layers.wilderness.tallGrassGrid,
      TALL_GRASS_COLOR,
      minX,
      minY,
      tileW,
      tileH,
      pxPerTile
    );

    ctx.fillStyle = tier === 'continent' ? FOREST_COLOR_CONTINENT : FOREST_COLOR_REGIONAL;
    const trees = layers.wilderness.trees;
    const treeSpan =
      tier === 'continent'
        ? pxPerTile
        : Math.max(MIN_TREE_PIXEL_SPAN, pxPerTile * CONTINENT_TREE_SIZE_FACTOR);
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i]!;
      if (t.x < minX || t.x >= maxX || t.y < minY || t.y >= maxY) continue;
      ctx.fillRect((t.x - minX) * pxPerTile, (t.y - minY) * pxPerTile, treeSpan, treeSpan);
    }
  }

  if (tier === 'regional' && layers.layerVisibility?.cliffs !== false) {
    paintSimplifiedLedges(ctx, layers, minX, minY, maxX, maxY, pxPerTile);
  }
}

function paintPoiUrbanLayout(
  ctx: CanvasRenderingContext2D,
  poi: DirtyRectRenderLayers['pois'][number],
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  pxPerTile: number,
  tier: ViewportLodTier
): void {
  const urban = poi.urbanLayout;
  if (!urban) {
    if (poi.gridX >= minX && poi.gridX < maxX && poi.gridY >= minY && poi.gridY < maxY) {
      const bw = Math.max(MIN_BUILDING_PIXEL_SPAN, poi.footprint.width * pxPerTile);
      const bh = Math.max(MIN_BUILDING_PIXEL_SPAN, poi.footprint.height * pxPerTile);
      ctx.fillStyle = BUILDING_DEFAULT_COLOR;
      ctx.fillRect((poi.gridX - minX) * pxPerTile, (poi.gridY - minY) * pxPerTile, bw, bh);
    }
    return;
  }

  if (tier === 'regional') {
    ctx.fillStyle = PAVED_PLAZA_COLOR;
    for (let pIdx = 0; pIdx < urban.pavedPlazaCells.length; pIdx++) {
      const cell = urban.pavedPlazaCells[pIdx]!;
      if (cell.x < minX || cell.x >= maxX || cell.y < minY || cell.y >= maxY) continue;
      ctx.fillRect((cell.x - minX) * pxPerTile, (cell.y - minY) * pxPerTile, pxPerTile, pxPerTile);
    }
  }

  for (let bIdx = 0; bIdx < urban.buildings.length; bIdx++) {
    const b = urban.buildings[bIdx]!;
    if (b.x + b.width <= minX || b.x >= maxX || b.y + b.height <= minY || b.y >= maxY) continue;
    const bx = (b.x - minX) * pxPerTile;
    const by = (b.y - minY) * pxPerTile;
    const bw = Math.max(MIN_BUILDING_PIXEL_SPAN, b.width * pxPerTile);
    const bh = Math.max(MIN_BUILDING_PIXEL_SPAN, b.height * pxPerTile);
    ctx.fillStyle = BUILDING_TYPE_COLORS[b.type] ?? BUILDING_DEFAULT_COLOR;
    ctx.fillRect(bx, by, bw, bh);
    if (bw >= MIN_ROOF_ACCENT_SPAN_PX && bh >= MIN_ROOF_ACCENT_SPAN_PX) {
      ctx.fillStyle = BUILDING_ROOF_ACCENT_COLOR;
      ctx.fillRect(
        bx + 1,
        by + 1,
        bw - MIN_BUILDING_PIXEL_SPAN,
        Math.max(MIN_BUILDING_PIXEL_SPAN, Math.floor(bh * ROOF_ACCENT_HEIGHT_RATIO))
      );
    }
  }
}

function paintSimplifiedPoisAndBuildings(
  ctx: CanvasRenderingContext2D,
  layers: DirtyRectRenderLayers,
  minX: number,
  minY: number,
  tileW: number,
  tileH: number,
  pxPerTile: number,
  tier: ViewportLodTier
): void {
  if (layers.layerVisibility?.buildings === false) return;
  const maxX = minX + tileW;
  const maxY = minY + tileH;

  for (let i = 0; i < layers.pois.length; i++) {
    paintPoiUrbanLayout(ctx, layers.pois[i]!, minX, minY, maxX, maxY, pxPerTile, tier);
  }
}

export interface RasterizeLodChunkInput {
  readonly cx: number;
  readonly cy: number;
  readonly spec: LodTierSpec;
  readonly continent: ContinentMapResult;
  readonly layers: DirtyRectRenderLayers;
}

export interface RasterizedLodChunkResult {
  readonly cx: number;
  readonly cy: number;
  readonly tileW: number;
  readonly tileH: number;
  readonly canvas: HTMLCanvasElement;
}

/**
 * Synchronously rasterizes a simplified `'regional'` or `'continent'` macro-chunk
 * using fast pure-vector/block drawing with zero PNG dependencies.
 */
function rasterizeSimplifiedLodChunk(
  input: RasterizeLodChunkInput
): RasterizedLodChunkResult | null {
  if (typeof document === 'undefined' || input.spec.tier === 'detail') return null;

  const { cx, cy, spec, continent, layers } = input;
  const minX = cx * spec.chunkTiles;
  const minY = cy * spec.chunkTiles;
  const tileW = Math.min(spec.chunkTiles, continent.width - minX);
  const tileH = Math.min(spec.chunkTiles, continent.height - minY);
  if (tileW <= 0 || tileH <= 0) return null;

  const pxPerTile = spec.pixelsPerTile;
  const canvas = document.createElement('canvas');
  canvas.width = tileW * pxPerTile;
  canvas.height = tileH * pxPerTile;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }

  if (layers.layerVisibility?.terrain !== false) {
    paintBaseTerrainLayer(ctx, continent, layers, minX, minY, tileW, tileH, pxPerTile);
  }
  paintSimplifiedRoutesAndVegetation(ctx, layers, minX, minY, tileW, tileH, pxPerTile, spec.tier);
  paintSimplifiedPoisAndBuildings(ctx, layers, minX, minY, tileW, tileH, pxPerTile, spec.tier);

  return { cx, cy, tileW, tileH, canvas };
}

export interface RasterizeMipmapLodChunkInput extends RasterizeLodChunkInput {
  readonly missingImagesOut: Set<string>;
}

export interface RasterizedMipmapLodChunkResult extends RasterizedLodChunkResult {
  readonly isPlaceholder: boolean;
}

export interface DownsampleChunkSourceEntry {
  readonly cx: number;
  readonly cy: number;
  readonly tileW: number;
  readonly tileH: number;
  readonly canvas: HTMLCanvasElement;
  readonly isPlaceholder?: boolean;
}

export interface DownsampleRegionalToContinentInput {
  readonly cx: number;
  readonly cy: number;
  readonly continentWidth: number;
  readonly continentHeight: number;
  readonly regionalCache: ReadonlyMap<string, DownsampleChunkSourceEntry>;
}

function collectMissingTileImages(
  uniqueFilenames: ReadonlySet<string>,
  missingImagesOut: Set<string>
): void {
  const cache = getImageCache();
  for (const name of uniqueFilenames) {
    if (!cache.has(name)) {
      missingImagesOut.add(name);
    }
  }
}

function buildCulledLodBlitInstructions(
  tier: ZoomedOutLodTier,
  continent: ContinentMapResult,
  layers: DirtyRectRenderLayers,
  minX: number,
  minY: number,
  tileW: number,
  tileH: number
): ReturnType<typeof buildMapBlitInstructions> {
  const compileBounds = expandDirtyBounds(
    { minX, minY, maxX: minX + tileW - 1, maxY: minY + tileH - 1 },
    LOD_OVERSCAN_TILES_BY_TIER[tier],
    continent.width,
    continent.height
  );

  return buildMapBlitInstructions(
    continent,
    layers.pois,
    layers.pathGrid,
    layers.bridgeGrid,
    layers.wilderness,
    {
      bounds: compileBounds,
      groundBounds: { minX, minY, maxX: minX + tileW - 1, maxY: minY + tileH - 1 },
      manualPathGrid: layers.manualPathGrid,
      ledges: tier === 'regional' ? layers.ledges : undefined,
      progressionObstacles: tier === 'regional' ? layers.progressionObstacles : undefined,
      routeNetwork: layers.routeNetwork,
      layerVisibility: layers.layerVisibility,
      summitRubble: layers.summitRubble
    }
  );
}

/**
 * Rasterizes a `'regional'` (8 px/tile) or `'continent'` (4 px/tile) chunk using
 * pre-downsampled real-art mipmap sprites with LOD culling. Falls back synchronously
 * to `rasterizeSimplifiedLodChunk` (`isPlaceholder: true`) when any required sprites
 * are not yet decoded in `imageCache`, populating `missingImagesOut` for async preload.
 */
export function rasterizeMipmapLodChunk(
  input: RasterizeMipmapLodChunkInput
): RasterizedMipmapLodChunkResult | null {
  const { cx, cy, spec, continent, layers, missingImagesOut } = input;
  if (typeof document === 'undefined' || spec.tier === 'detail') return null;

  const tier: ZoomedOutLodTier = spec.tier;
  const minX = cx * spec.chunkTiles;
  const minY = cy * spec.chunkTiles;
  const tileW = Math.min(spec.chunkTiles, continent.width - minX);
  const tileH = Math.min(spec.chunkTiles, continent.height - minY);
  if (tileW <= 0 || tileH <= 0) return null;

  const { instructions, uniqueFilenames } = buildCulledLodBlitInstructions(
    tier,
    continent,
    layers,
    minX,
    minY,
    tileW,
    tileH
  );

  if (!areAllTileImagesCached(uniqueFilenames)) {
    collectMissingTileImages(uniqueFilenames, missingImagesOut);
    const placeholder = rasterizeSimplifiedLodChunk(input);
    return placeholder ? { ...placeholder, isPlaceholder: true } : null;
  }

  const pxPerTile = spec.pixelsPerTile;
  const pixelW = tileW * pxPerTile;
  const pixelH = tileH * pxPerTile;
  const canvas = document.createElement('canvas');
  canvas.width = pixelW;
  canvas.height = pixelH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }

  ctx.fillStyle = OCEAN_VOID_FILL_HEX;
  ctx.fillRect(0, 0, pixelW, pixelH);
  ctx.imageSmoothingEnabled = false;

  const mipScale = MIP_SCALE_BY_LOD_TIER[tier];
  const scaleFactor = SPRITE_MIP_FACTORS[mipScale];
  const originPx = minX * CANVAS_TILE_SIZE;
  const originPy = minY * CANVAS_TILE_SIZE;
  const maxPx = originPx + tileW * CANVAS_TILE_SIZE;
  const maxPy = originPy + tileH * CANVAS_TILE_SIZE;

  for (let i = 0; i < instructions.length; i++) {
    const inst = instructions[i]!;
    if (inst.px >= maxPx || inst.py >= maxPy) continue;
    const mipSprite = getMipSprite(inst.filename, mipScale);
    if (!mipSprite) continue;
    const dx = Math.round((inst.px - originPx) * scaleFactor);
    const dy = Math.round((inst.py - originPy) * scaleFactor);
    if (dx + mipSprite.width <= 0 || dy + mipSprite.height <= 0) continue;
    ctx.drawImage(mipSprite, dx, dy);
  }

  return { cx, cy, tileW, tileH, canvas, isPlaceholder: false };
}

/**
 * Cascades up to 2x2 real-art `'regional'` chunks (`64x64 @ 8px`) into a single
 * `'continent'` chunk (`128x128 @ 4px`) using high-quality canvas downsampling.
 * Handles non-power-of-two edge chunks cleanly; returns `null` if any covering
 * regional child is missing or still a placeholder.
 */
export function downsampleRegionalToContinentChunk(
  input: DownsampleRegionalToContinentInput
): RasterizedMipmapLodChunkResult | null {
  if (typeof document === 'undefined') return null;

  const { cx, cy, continentWidth, continentHeight, regionalCache } = input;
  const continentSpec = LOD_TIER_SPECS.continent;
  const regionalSpec = LOD_TIER_SPECS.regional;
  const minX = cx * continentSpec.chunkTiles;
  const minY = cy * continentSpec.chunkTiles;
  const tileW = Math.min(continentSpec.chunkTiles, continentWidth - minX);
  const tileH = Math.min(continentSpec.chunkTiles, continentHeight - minY);
  if (tileW <= 0 || tileH <= 0) return null;

  const maxRegionalCx = Math.ceil(continentWidth / regionalSpec.chunkTiles) - 1;
  const maxRegionalCy = Math.ceil(continentHeight / regionalSpec.chunkTiles) - 1;
  const startRcx = cx * REGIONAL_TO_CONTINENT_RATIO;
  const endRcx = Math.min(startRcx + REGIONAL_TO_CONTINENT_RATIO - 1, maxRegionalCx);
  const startRcy = cy * REGIONAL_TO_CONTINENT_RATIO;
  const endRcy = Math.min(startRcy + REGIONAL_TO_CONTINENT_RATIO - 1, maxRegionalCy);

  const children: DownsampleChunkSourceEntry[] = [];
  for (let rcy = startRcy; rcy <= endRcy; rcy++) {
    for (let rcx = startRcx; rcx <= endRcx; rcx++) {
      const child = regionalCache.get(`${rcx}_${rcy}`);
      if (!child || child.isPlaceholder) {
        return null;
      }
      children.push(child);
    }
  }
  if (children.length === 0) return null;

  const pxPerTile = continentSpec.pixelsPerTile;
  const canvas = document.createElement('canvas');
  canvas.width = tileW * pxPerTile;
  canvas.height = tileH * pxPerTile;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    return null;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  for (let i = 0; i < children.length; i++) {
    const child = children[i]!;
    const dx = (child.cx - startRcx) * regionalSpec.chunkTiles * pxPerTile;
    const dy = (child.cy - startRcy) * regionalSpec.chunkTiles * pxPerTile;
    ctx.drawImage(child.canvas, dx, dy, child.tileW * pxPerTile, child.tileH * pxPerTile);
  }

  return { cx, cy, tileW, tileH, canvas, isPlaceholder: false };
}
