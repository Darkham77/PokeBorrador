import { CANVAS_TILE_SIZE } from '@/logic/constants/worldMap';
import {
  CHUNK_OVERSCAN_TILES,
  CHUNK_SIZE_PX,
  CHUNK_SIZE_TILES,
  ChunkedMapViewportEngine as CoreChunkedMapViewportEngine,
  computeDirtyChunkCoords,
  computeSeamlessChunkDestRect,
  computeVisibleChunkRange,
  type ChunkCoord,
  type ChunkDestRect,
  type ChunkRange,
  type ProceduralChunkRasterizer,
  type ProceduralDetailChunkContext,
  type ProceduralLodChunkContext,
  type ViewportCameraState,
  type ViewportRenderOptions,
  type ViewportRenderStats
} from '@/logic/map/canvasChunkedViewport';
import { getImageCache } from '@/logic/map/canvasImageLoader';

import type { TileBlitInstruction } from '../../types/map/autotileStudioTypes.ts';
import { rasterizeMipmapLodChunk } from './canvasLodTileRasterizer.ts';
import { buildMapBlitInstructions } from './canvasTileRenderer.ts';
import type { ContinentMapResult } from './continentGenerator.ts';

export {
  CHUNK_OVERSCAN_TILES,
  CHUNK_SIZE_PX,
  CHUNK_SIZE_TILES,
  computeDirtyChunkCoords,
  computeSeamlessChunkDestRect,
  computeVisibleChunkRange,
  type ChunkCoord,
  type ChunkDestRect,
  type ChunkRange,
  type ViewportCameraState,
  type ViewportRenderOptions,
  type ViewportRenderStats
};

const OCEAN_VOID_FILL_HEX = '#0a1428';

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

function isProceduralContinentMap(
  continent: ProceduralDetailChunkContext['continent']
): continent is ContinentMapResult {
  return Array.isArray(continent.terrainMatrix);
}

const studioProceduralRasterizer: ProceduralChunkRasterizer = {
  rasterizeDetailChunk(ctx: ProceduralDetailChunkContext) {
    const {
      cx,
      cy,
      minX,
      minY,
      maxX,
      maxY,
      tileW,
      tileH,
      compileBounds,
      continent,
      layers,
      localTrees,
      localProps,
      localNpcs,
      missingImagesOut
    } = ctx;
    if (!isProceduralContinentMap(continent)) return null;

    const localWilderness = layers.wilderness
      ? {
          tallGrassGrid: layers.wilderness.tallGrassGrid,
          tallGrassPatches: layers.wilderness.tallGrassPatches,
          trees: localTrees,
          props: localProps
        }
      : layers.wilderness;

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

    if (uniqueFilenames.size > 0) {
      const cache = getImageCache();
      let hasMissing = false;
      for (const name of uniqueFilenames) {
        if (!cache.has(name)) {
          missingImagesOut.add(name);
          hasMissing = true;
        }
      }
      if (hasMissing) return null;
    }

    const surface = renderTileBlitsToOffscreenChunk(instructions, minX, minY, tileW, tileH);
    if (!surface) return null;
    return { cx, cy, tileW, tileH, canvas: surface.canvas };
  },
  rasterizeLodChunk(ctx: ProceduralLodChunkContext) {
    if (!isProceduralContinentMap(ctx.continent)) return null;
    return rasterizeMipmapLodChunk({
      cx: ctx.cx,
      cy: ctx.cy,
      spec: ctx.spec,
      continent: ctx.continent,
      layers: ctx.layers,
      missingImagesOut: ctx.missingImagesOut
    });
  }
};

export class ChunkedMapViewportEngine extends CoreChunkedMapViewportEngine {
  public constructor(options?: {
    readonly maxCachedChunks?: number;
    readonly onImagesReady?: () => void;
    readonly proceduralRasterizer?: ProceduralChunkRasterizer;
  }) {
    super({
      ...options,
      proceduralRasterizer: options?.proceduralRasterizer ?? studioProceduralRasterizer
    });
  }
}
