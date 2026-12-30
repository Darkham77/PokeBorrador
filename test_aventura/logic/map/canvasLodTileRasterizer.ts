import { CANVAS_TILE_SIZE, RGBA_CHANNEL_COUNT } from '@/logic/constants/worldMap';
import {
  areAllTileImagesCached,
  getImageCache,
  getMipSprite,
  SPRITE_MIP_FACTORS
} from '@/logic/map/canvasImageLoader';
import {
  computeContinentFitZoom,
  computeLodVisibleChunkRange,
  computePlayerBeaconScale,
  type DownsampleChunkSourceEntry,
  type DownsampleRegionalToContinentInput,
  downsampleRegionalToContinentChunk,
  expandDirtyBounds,
  LOD_OVERSCAN_TILES_BY_TIER,
  LOD_TIER_SPECS,
  type LodChunkRange,
  type LodTierSpec,
  MIP_SCALE_BY_LOD_TIER,
  type RasterizedLodChunkResult,
  type RasterizedMipmapLodChunkResult,
  type RasterizeLodChunkInput,
  type RasterizeMipmapLodChunkInput,
  selectViewportLodTier,
  type ViewportLodTier,
  type ZoomedOutLodTier
} from '@/logic/map/canvasLodTileRasterizer';
import type { DirtyRectRenderLayers } from '@/logic/map/canvasViewportBlitter';
import type { UrbanBuildingType } from '@/types/world/poiTypes';

import { buildMapBlitInstructions, writeCellPreviewPixel } from './canvasTileRenderer.ts';
import type { ContinentMapResult } from './continentGenerator.ts';

export {
  computeContinentFitZoom,
  computeLodVisibleChunkRange,
  computePlayerBeaconScale,
  type DownsampleChunkSourceEntry,
  type DownsampleRegionalToContinentInput,
  downsampleRegionalToContinentChunk,
  LOD_TIER_SPECS,
  type LodChunkRange,
  type LodTierSpec,
  type RasterizedLodChunkResult,
  type RasterizedMipmapLodChunkResult,
  type RasterizeLodChunkInput,
  type RasterizeMipmapLodChunkInput,
  selectViewportLodTier,
  type ViewportLodTier
};

export interface StudioMipmapLodChunkInput extends RasterizeMipmapLodChunkInput {
  readonly continent: ContinentMapResult;
}

const OCEAN_VOID_FILL_HEX = '#0a1428' as const;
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

/**
 * Synchronously rasterizes a simplified `'regional'` or `'continent'` macro-chunk
 * using fast pure-vector/block drawing with zero PNG dependencies.
 */
function rasterizeSimplifiedLodChunk(
  input: StudioMipmapLodChunkInput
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
  input: StudioMipmapLodChunkInput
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
