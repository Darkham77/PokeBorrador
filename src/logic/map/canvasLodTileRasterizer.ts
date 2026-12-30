import { CANVAS_TILE_SIZE } from '@/logic/constants/worldMap';
import { type SpriteMipScale } from '@/logic/map/canvasImageLoader';
import type { DirtyRectRenderLayers } from '@/logic/map/canvasViewportBlitter';
import type {
  DirtyTileBounds,
  RuntimeContinentMap,
  ViewportCameraState
} from '@/types/world/worldRuntimeTypes';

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

export type ZoomedOutLodTier = Exclude<ViewportLodTier, 'detail'>;

export const MIP_SCALE_BY_LOD_TIER: Readonly<Record<ZoomedOutLodTier, SpriteMipScale>> = {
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

export interface RasterizeLodChunkInput {
  readonly cx: number;
  readonly cy: number;
  readonly spec: LodTierSpec;
  readonly continent: RuntimeContinentMap;
  readonly layers: DirtyRectRenderLayers;
}

export interface RasterizedLodChunkResult {
  readonly cx: number;
  readonly cy: number;
  readonly tileW: number;
  readonly tileH: number;
  readonly canvas: HTMLCanvasElement;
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

export function clampDirtyBounds(
  bounds: DirtyTileBounds,
  width: number,
  height: number
): DirtyTileBounds {
  const maxValidX = Math.max(0, width - 1);
  const maxValidY = Math.max(0, height - 1);
  return {
    minX: Math.max(0, Math.min(maxValidX, bounds.minX)),
    minY: Math.max(0, Math.min(maxValidY, bounds.minY)),
    maxX: Math.max(0, Math.min(maxValidX, bounds.maxX)),
    maxY: Math.max(0, Math.min(maxValidY, bounds.maxY))
  };
}

export function expandDirtyBounds(
  bounds: DirtyTileBounds,
  margin: number,
  width: number,
  height: number
): DirtyTileBounds {
  const pad = Math.max(0, Math.floor(margin));
  return clampDirtyBounds(
    {
      minX: bounds.minX - pad,
      minY: bounds.minY - pad,
      maxX: bounds.maxX + pad,
      maxY: bounds.maxY + pad
    },
    width,
    height
  );
}

export function selectViewportLodTier(zoom: number): ViewportLodTier {
  if (zoom >= DETAIL_MIN_ZOOM) return 'detail';
  if (zoom >= REGIONAL_MIN_ZOOM) return 'regional';
  return 'continent';
}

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

export function computePlayerBeaconScale(zoom: number, baseSpritePx: number): number {
  if (zoom <= 0 || baseSpritePx <= 0) return 1;
  if (selectViewportLodTier(zoom) === 'detail') return 1;
  return Math.max(1, MIN_PLAYER_BEACON_SCREEN_PX / (baseSpritePx * zoom));
}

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
