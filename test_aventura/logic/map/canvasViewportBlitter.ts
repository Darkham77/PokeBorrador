/**
 * test_aventura/logic/map/canvasViewportBlitter.ts
 *
 * HTML5 2D CANVAS VIEWPORT BLITTER FOR REGIONAL CONTINENT MAPS
 *
 * Renders compiled tile blit instructions onto an HTMLCanvasElement with
 * pixel-sharp scaling, instant low-res preview feedback, <= 6ms frame-budgeted
 * progressive rendering, and clipped dirty-rect healing updates.
 */

import { PERCENT_BASE_MULTIPLIER } from '@/logic/constants/gameplay.ts';

import { RGBA_CHANNEL_COUNT } from '../../config/continentWorkerConfig.ts';
import { CANVAS_TILE_SIZE, STUDIO_MOBILE_BREAKPOINT_PX } from '../../config/studioConstants.ts';
import { PACKED_BLIT_STRIDE, type PackedMapBlitPayload } from '../../types/map/continentTypes.ts';
import type { POINode, RouteEdge } from '../../types/map/poiTypes.ts';
import type { MapLayerVisibilityRecord } from '../../types/map/studioEditorTypes.ts';
import { getImageCache, preloadTileImages } from './canvasImageLoader.ts';
import type { MicroVignette } from './microVignetteEngine.ts';
import type { OfficialKantoVisualBackdrop } from './officialKantoOrganicFiller.ts';
import type { WorldNpcPlacement } from './parcelNpcComposer.ts';
import type { ProgressionObstacle } from './progressionObstacleEngine.ts';
import type { LedgeRun } from './routeLedgeEngine.ts';
import type { ResolvedRouteNetworkResult } from './routeNetworkEngine.ts';
import type {
  TreePlacement,
  WildernessLayerResult,
  WildernessPropPlacement
} from './wildernessVegetationEngine.ts';

const OCEAN_VOID_FILL_HEX = '#0a1428';
const FRAME_BLIT_BUDGET_MS = 6;
const YIELD_CHECK_BATCH_MASK = 63;
const MAX_MOBILE_FULL_RES_CANVAS_PX = 8192;
const MOBILE_SAFE_BACKING_SCALE = 0.5;
const FULL_BACKING_SCALE = 1;

let previewScratchCanvas: HTMLCanvasElement | null = null;

export interface RenderPackedTilemapOptions {
  readonly canvas: HTMLCanvasElement;
  readonly continentWidth: number;
  readonly continentHeight: number;
  readonly packedBlit: PackedMapBlitPayload;
  readonly rawPreviewBuffer?: ArrayBuffer | null;
  readonly signal?: AbortSignal;
  readonly onProgress?: (percent: number) => void;
}

function resolveCanvasBackingScale(widthPx: number, heightPx: number): number {
  const isMobileViewport =
    typeof globalThis.window !== 'undefined' &&
    globalThis.window.innerWidth <= STUDIO_MOBILE_BREAKPOINT_PX;
  if (
    isMobileViewport &&
    (widthPx > MAX_MOBILE_FULL_RES_CANVAS_PX || heightPx > MAX_MOBILE_FULL_RES_CANVAS_PX)
  ) {
    return MOBILE_SAFE_BACKING_SCALE;
  }
  return FULL_BACKING_SCALE;
}

function waitForNextAnimationFrame(): Promise<void> {
  if (typeof globalThis.requestAnimationFrame === 'function') {
    return new Promise((resolve) => {
      globalThis.requestAnimationFrame(() => resolve());
    });
  }
  return Promise.resolve();
}

function drawInstantPreviewBuffer(
  ctx: CanvasRenderingContext2D,
  rawPreviewBuffer: ArrayBuffer,
  gridW: number,
  gridH: number,
  widthPx: number,
  heightPx: number
): void {
  if (
    typeof ImageData === 'undefined' ||
    typeof document === 'undefined' ||
    rawPreviewBuffer.byteLength !== gridW * gridH * RGBA_CHANNEL_COUNT
  ) {
    return;
  }

  if (!previewScratchCanvas) {
    previewScratchCanvas = document.createElement('canvas');
  }
  if (previewScratchCanvas.width !== gridW || previewScratchCanvas.height !== gridH) {
    previewScratchCanvas.width = gridW;
    previewScratchCanvas.height = gridH;
  }

  const scratchCtx = previewScratchCanvas.getContext('2d');
  if (!scratchCtx) return;

  const imgData = new ImageData(new Uint8ClampedArray(rawPreviewBuffer), gridW, gridH);
  scratchCtx.putImageData(imgData, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(previewScratchCanvas, 0, 0, widthPx, heightPx);
}

async function executeTimeSlicedBlitLoop(
  ctx: CanvasRenderingContext2D,
  packedBlit: PackedMapBlitPayload,
  signal?: AbortSignal,
  onProgress?: (percent: number) => void
): Promise<boolean> {
  const totalCount = packedBlit.count;
  if (totalCount === 0) {
    onProgress?.(PERCENT_BASE_MULTIPLIER);
    return true;
  }

  const coordsView = new Int32Array(packedBlit.coordsBuffer, 0, totalCount * PACKED_BLIT_STRIDE);
  const { palette } = packedBlit;
  const cache = getImageCache();
  let sliceStart = performance.now();

  for (let i = 0; i < totalCount; i++) {
    if (i > 0 && (i & YIELD_CHECK_BATCH_MASK) === 0) {
      if (signal?.aborted) return false;
      if (performance.now() - sliceStart >= FRAME_BLIT_BUDGET_MS) {
        onProgress?.(Math.round((i / totalCount) * PERCENT_BASE_MULTIPLIER));
        await waitForNextAnimationFrame();
        if (signal?.aborted) return false;
        sliceStart = performance.now();
      }
    }

    const base = i * PACKED_BLIT_STRIDE;
    const filename = palette[coordsView[base]!];
    const img = filename ? cache.get(filename) : undefined;
    if (img) {
      ctx.drawImage(img, coordsView[base + 1]!, coordsView[base + 2]!);
    }
  }

  onProgress?.(PERCENT_BASE_MULTIPLIER);
  return true;
}

/**
 * Progressively renders a Worker-compiled binary PackedMapBlitPayload onto an HTMLCanvasElement
 * within strict <= 6ms/frame slices so the main UI thread stays responsive at 60 FPS.
 */
export async function renderPackedContinentTilemap(
  options: RenderPackedTilemapOptions
): Promise<boolean> {
  if (options.signal?.aborted) return false;

  const widthPx = options.continentWidth * CANVAS_TILE_SIZE;
  const heightPx = options.continentHeight * CANVAS_TILE_SIZE;
  const backingScale = resolveCanvasBackingScale(widthPx, heightPx);
  const targetW = Math.round(widthPx * backingScale);
  const targetH = Math.round(heightPx * backingScale);

  if (options.canvas.width !== targetW || options.canvas.height !== targetH) {
    options.canvas.width = targetW;
    options.canvas.height = targetH;
  }

  const ctx = options.canvas.getContext('2d');
  if (!ctx) return false;

  ctx.setTransform(backingScale, 0, 0, backingScale, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = OCEAN_VOID_FILL_HEX;
  ctx.fillRect(0, 0, widthPx, heightPx);

  if (options.rawPreviewBuffer) {
    drawInstantPreviewBuffer(
      ctx,
      options.rawPreviewBuffer,
      options.continentWidth,
      options.continentHeight,
      widthPx,
      heightPx
    );
  }

  options.onProgress?.(0);
  await preloadTileImages(options.packedBlit.palette);
  await waitForNextAnimationFrame();
  if (options.signal?.aborted) return false;

  ctx.setTransform(backingScale, 0, 0, backingScale, 0, 0);
  ctx.imageSmoothingEnabled = false;

  return executeTimeSlicedBlitLoop(ctx, options.packedBlit, options.signal, options.onProgress);
}

export interface DirtyRectRenderLayers {
  readonly pois: readonly POINode[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly manualPathGrid?: readonly (readonly boolean[])[];
  readonly bridgeGrid?: readonly (readonly boolean[])[];
  readonly wilderness?: WildernessLayerResult | null;
  readonly ledges?: readonly LedgeRun[];
  readonly progressionObstacles?: readonly ProgressionObstacle[];
  readonly microVignettes?: readonly MicroVignette[];
  readonly npcs?: readonly WorldNpcPlacement[];
  readonly routeNetwork?: ResolvedRouteNetworkResult;
  readonly layerVisibility?: MapLayerVisibilityRecord;
  readonly officialRasterImage?: HTMLImageElement | null;
  readonly isOfficialRasterMode?: boolean;
  readonly officialPreservationMask?: Uint8Array | null;
  readonly officialBackdrop?: OfficialKantoVisualBackdrop | null;
  readonly officialFillerTrees?: readonly TreePlacement[];
  readonly officialFillerProps?: readonly WildernessPropPlacement[];
  /** `false` hides the procedural summit boulders (FireRed-faithful plain plateaus). */
  readonly summitRubble?: boolean;
}

export interface StudioRenderLayersSource {
  readonly pois: readonly POINode[];
  readonly routes: readonly RouteEdge[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly manualPathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly silenceBridgeKeys: ReadonlySet<string>;
  readonly portDockBridgeKeys: ReadonlySet<string>;
  readonly maritimeRockObstacles: ResolvedRouteNetworkResult['maritimeRockObstacles'];
  readonly wilderness: WildernessLayerResult | null;
  readonly ledges: readonly LedgeRun[];
  readonly progressionObstacles: readonly ProgressionObstacle[];
  readonly microVignettes: readonly MicroVignette[];
  readonly npcs: readonly WorldNpcPlacement[];
  readonly layerVisibility: MapLayerVisibilityRecord;
  readonly officialRasterImageUrl?: string | null;
  readonly officialPreservationMask?: Uint8Array | null;
  readonly officialBackdrop?: OfficialKantoVisualBackdrop | null;
  readonly officialFillerTrees?: readonly TreePlacement[];
  readonly officialFillerProps?: readonly WildernessPropPlacement[];
}

/**
 * Builds a DirtyRectRenderLayers snapshot from Continent Studio store state
 * shared across both RegionalContinentStudioView and AdventureWorldCanvas.
 */
export function buildStudioRenderLayers(
  source: StudioRenderLayersSource,
  officialRasterLoader?: OfficialRasterImageLoader
): DirtyRectRenderLayers {
  const rasterUrl = source.officialRasterImageUrl ?? null;
  return {
    pois: source.pois,
    pathGrid: source.pathGrid,
    manualPathGrid: source.manualPathGrid,
    bridgeGrid: source.bridgeGrid,
    wilderness: source.wilderness,
    ledges: source.ledges,
    progressionObstacles: source.progressionObstacles,
    microVignettes: source.microVignettes,
    npcs: source.npcs,
    routeNetwork: {
      nodes: source.pois,
      edges: source.routes,
      pathGrid: source.pathGrid,
      bridgeGrid: source.bridgeGrid,
      silenceBridgeKeys: source.silenceBridgeKeys,
      portDockBridgeKeys: source.portDockBridgeKeys,
      maritimeRockObstacles: source.maritimeRockObstacles
    },
    layerVisibility: source.layerVisibility,
    ...(officialRasterLoader
      ? {
          officialRasterImage: officialRasterLoader.getImage(rasterUrl),
          isOfficialRasterMode: Boolean(rasterUrl),
          officialPreservationMask: source.officialPreservationMask ?? null,
          officialBackdrop: source.officialBackdrop ?? null,
          officialFillerTrees: source.officialFillerTrees,
          officialFillerProps: source.officialFillerProps
        }
      : {})
  };
}

export interface OfficialRasterImageLoader {
  getImage(url: string | null): HTMLImageElement | null;
  loadUrl(url: string | null): void;
  clear(): void;
}

/**
 * Shared token-guarded async HTMLImageElement loader for the official FireRed Kanto raster,
 * reused identically by AdventureWorldCanvas and RegionalContinentStudioView.
 */
export function createOfficialRasterImageLoader(onReady: () => void): OfficialRasterImageLoader {
  let currentImage: HTMLImageElement | null = null;
  let loadedUrl: string | null = null;
  let loadToken = 0;

  return {
    getImage(url: string | null): HTMLImageElement | null {
      return url && loadedUrl === url ? currentImage : null;
    },
    loadUrl(url: string | null): void {
      loadToken += 1;
      const token = loadToken;

      if (!url || typeof Image === 'undefined') {
        currentImage = null;
        loadedUrl = null;
        return;
      }

      if (
        loadedUrl === url &&
        currentImage &&
        currentImage.complete &&
        currentImage.naturalWidth > 0
      ) {
        return;
      }

      currentImage = null;
      loadedUrl = null;

      const img = new Image();
      img.decoding = 'async';
      img.fetchPriority = 'high';
      img.onload = (): void => {
        if (token !== loadToken) return;
        currentImage = img;
        loadedUrl = url;
        onReady();
      };
      img.onerror = (): void => {
        if (token !== loadToken) return;
        currentImage = null;
        loadedUrl = null;
      };
      img.src = url;
    },
    clear(): void {
      loadToken += 1;
      currentImage = null;
      loadedUrl = null;
    }
  };
}
