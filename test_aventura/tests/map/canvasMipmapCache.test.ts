/**
 * test_aventura/tests/map/canvasMipmapCache.test.ts
 *
 * TIER 1 UNIT TESTS FOR SPRITE MIPMAP CACHE (O(1) LOD DOWNSAMPLING)
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  clearMipSpriteCache,
  getImageCache,
  getMipSprite,
  SPRITE_MIP_FACTORS,
  SPRITE_MIP_SCALES,
  type CachedTileDrawable
} from '../../logic/map/canvasImageLoader.ts';

interface MockDrawImageCall {
  readonly image: unknown;
  readonly dx: number;
  readonly dy: number;
  readonly dw: number;
  readonly dh: number;
}

interface MockCanvas2DContext {
  imageSmoothingEnabled: boolean;
  imageSmoothingQuality: ImageSmoothingQuality;
  readonly drawImageCalls: MockDrawImageCall[];
  drawImage(image: unknown, dx: number, dy: number, dw: number, dh: number): void;
}

interface MockCanvasElement {
  width: number;
  height: number;
  readonly ctx: MockCanvas2DContext | null;
  getContext(type: string): MockCanvas2DContext | null;
}

interface MockImageDrawable {
  naturalWidth: number;
  naturalHeight: number;
  width: number;
  height: number;
}

const TILE_PX = 32;
const QUARTER_TILE_PX = 8;
const EIGHTH_TILE_PX = 4;
const PREFAB_W = 128;
const PREFAB_H = 96;
const QUARTER_PREFAB_W = 32;
const QUARTER_PREFAB_H = 24;
const EIGHTH_PREFAB_W = 16;
const EIGHTH_PREFAB_H = 12;
const TINY_SPRITE_PX = 2;
const MIN_MIP_PX = 1;
const ZERO_PX = 0;

function createMockContext(): MockCanvas2DContext {
  const drawImageCalls: MockDrawImageCall[] = [];
  return {
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    drawImageCalls,
    drawImage(image: unknown, dx: number, dy: number, dw: number, dh: number): void {
      drawImageCalls.push({ image, dx, dy, dw, dh });
    }
  };
}

function createMockCanvasFactory(options?: { readonly returnNullContext?: boolean }): {
  readonly createdCanvases: MockCanvasElement[];
  readonly mockDocument: { readonly createElement: (tag: string) => MockCanvasElement };
} {
  const createdCanvases: MockCanvasElement[] = [];
  const mockDocument = {
    createElement(tag: string): MockCanvasElement {
      if (tag !== 'canvas') {
        throw new Error(`Unexpected element tag: ${tag}`);
      }
      const ctx = options?.returnNullContext ? null : createMockContext();
      const canvas: MockCanvasElement = {
        width: ZERO_PX,
        height: ZERO_PX,
        ctx,
        getContext(type: string): MockCanvas2DContext | null {
          return type === '2d' ? ctx : null;
        }
      };
      createdCanvases.push(canvas);
      return canvas;
    }
  };
  return { createdCanvases, mockDocument };
}

function asCachedDrawable(value: MockImageDrawable | MockCanvasElement): CachedTileDrawable {
  return value as unknown as CachedTileDrawable;
}

describe('canvasImageLoader sprite mipmap cache', () => {
  beforeEach(() => {
    clearMipSpriteCache();
    getImageCache().clear();
  });

  afterEach(() => {
    clearMipSpriteCache();
    getImageCache().clear();
    vi.unstubAllGlobals();
  });

  it('exports canonical mip scales and exact downsampling factors', () => {
    expect(SPRITE_MIP_SCALES).toEqual(['quarter', 'eighth']);
    expect(SPRITE_MIP_FACTORS).toEqual({ quarter: 0.25, eighth: 0.125 });
  });

  it('returns undefined when the requested filename is missing from imageCache', () => {
    expect(getMipSprite('missing_tile.png', 'quarter')).toBeUndefined();
    expect(getMipSprite('missing_tile.png', 'eighth')).toBeUndefined();
  });

  it('returns the base drawable safely without throwing when document is undefined', () => {
    vi.stubGlobal('document', undefined);
    const img: MockImageDrawable = {
      naturalWidth: TILE_PX,
      naturalHeight: TILE_PX,
      width: TILE_PX,
      height: TILE_PX
    };
    const cached = asCachedDrawable(img);
    getImageCache().set('poke_grass_plain.png', cached);

    expect(getMipSprite('poke_grass_plain.png', 'quarter')).toBe(cached);
    expect(getMipSprite('poke_grass_plain.png', 'eighth')).toBe(cached);
  });

  it('downsamples 32x32 image sprites to 8x8 (quarter) and 4x4 (eighth) with high-quality smoothing', () => {
    const { createdCanvases, mockDocument } = createMockCanvasFactory();
    vi.stubGlobal('document', mockDocument);

    const img: MockImageDrawable = {
      naturalWidth: TILE_PX,
      naturalHeight: TILE_PX,
      width: ZERO_PX,
      height: ZERO_PX
    };
    const cached = asCachedDrawable(img);
    getImageCache().set('poke_grass_plain.png', cached);

    const quarterMip = getMipSprite('poke_grass_plain.png', 'quarter');
    const eighthMip = getMipSprite('poke_grass_plain.png', 'eighth');

    expect(createdCanvases).toHaveLength(2);
    expect(quarterMip).toBe(createdCanvases[0]);
    expect(eighthMip).toBe(createdCanvases[1]);

    const quarterCanvas = createdCanvases[0]!;
    expect(quarterCanvas.width).toBe(QUARTER_TILE_PX);
    expect(quarterCanvas.height).toBe(QUARTER_TILE_PX);
    expect(quarterCanvas.ctx?.imageSmoothingEnabled).toBe(true);
    expect(quarterCanvas.ctx?.imageSmoothingQuality).toBe('high');
    expect(quarterCanvas.ctx?.drawImageCalls).toEqual([
      { image: cached, dx: ZERO_PX, dy: ZERO_PX, dw: QUARTER_TILE_PX, dh: QUARTER_TILE_PX }
    ]);

    const eighthCanvas = createdCanvases[1]!;
    expect(eighthCanvas.width).toBe(EIGHTH_TILE_PX);
    expect(eighthCanvas.height).toBe(EIGHTH_TILE_PX);
    expect(eighthCanvas.ctx?.imageSmoothingEnabled).toBe(true);
    expect(eighthCanvas.ctx?.imageSmoothingQuality).toBe('high');
    expect(eighthCanvas.ctx?.drawImageCalls).toEqual([
      { image: cached, dx: ZERO_PX, dy: ZERO_PX, dw: EIGHTH_TILE_PX, dh: EIGHTH_TILE_PX }
    ]);
  });

  it('downsamples multi-tile canvas drawables (flipped/rotated pre-baked sprites) accurately', () => {
    const { createdCanvases, mockDocument } = createMockCanvasFactory();
    vi.stubGlobal('document', mockDocument);

    const sourceCanvas: MockCanvasElement = {
      width: PREFAB_W,
      height: PREFAB_H,
      ctx: createMockContext(),
      getContext: () => null
    };
    getImageCache().set('house_vermilion_ranch.png#fx', asCachedDrawable(sourceCanvas));

    const quarterMip = getMipSprite('house_vermilion_ranch.png#fx', 'quarter');
    const eighthMip = getMipSprite('house_vermilion_ranch.png#fx', 'eighth');

    expect(quarterMip).toBe(createdCanvases[0]);
    expect(createdCanvases[0]?.width).toBe(QUARTER_PREFAB_W);
    expect(createdCanvases[0]?.height).toBe(QUARTER_PREFAB_H);

    expect(eighthMip).toBe(createdCanvases[1]);
    expect(createdCanvases[1]?.width).toBe(EIGHTH_PREFAB_W);
    expect(createdCanvases[1]?.height).toBe(EIGHTH_PREFAB_H);
  });

  it('clamps tiny sprite dimensions to at least 1x1 px', () => {
    const { createdCanvases, mockDocument } = createMockCanvasFactory();
    vi.stubGlobal('document', mockDocument);

    const tinyImg: MockImageDrawable = {
      naturalWidth: TINY_SPRITE_PX,
      naturalHeight: TINY_SPRITE_PX,
      width: TINY_SPRITE_PX,
      height: TINY_SPRITE_PX
    };
    getImageCache().set('tiny_dot.png', asCachedDrawable(tinyImg));

    getMipSprite('tiny_dot.png', 'eighth');
    expect(createdCanvases).toHaveLength(1);
    expect(createdCanvases[0]?.width).toBe(MIN_MIP_PX);
    expect(createdCanvases[0]?.height).toBe(MIN_MIP_PX);
  });

  it('returns undefined for zero-dimension source drawables', () => {
    const { createdCanvases, mockDocument } = createMockCanvasFactory();
    vi.stubGlobal('document', mockDocument);

    const emptyImg: MockImageDrawable = {
      naturalWidth: ZERO_PX,
      naturalHeight: TILE_PX,
      width: ZERO_PX,
      height: ZERO_PX
    };
    getImageCache().set('broken_sprite.png', asCachedDrawable(emptyImg));

    expect(getMipSprite('broken_sprite.png', 'quarter')).toBeUndefined();
    expect(createdCanvases).toHaveLength(0);
  });

  it('serves subsequent lookups for the same key and scale from O(1) cache without re-baking', () => {
    const { createdCanvases, mockDocument } = createMockCanvasFactory();
    vi.stubGlobal('document', mockDocument);

    const img: MockImageDrawable = {
      naturalWidth: TILE_PX,
      naturalHeight: TILE_PX,
      width: TILE_PX,
      height: TILE_PX
    };
    getImageCache().set('poke_sand_water_center.png', asCachedDrawable(img));

    const first = getMipSprite('poke_sand_water_center.png', 'quarter');
    const second = getMipSprite('poke_sand_water_center.png', 'quarter');
    const third = getMipSprite('poke_sand_water_center.png', 'quarter');

    expect(first).toBe(second);
    expect(second).toBe(third);
    expect(createdCanvases).toHaveLength(1);
    expect(createdCanvases[0]?.ctx?.drawImageCalls).toHaveLength(1);
  });

  it('falls back to the base drawable cleanly if 2d context creation returns null', () => {
    const { mockDocument } = createMockCanvasFactory({ returnNullContext: true });
    vi.stubGlobal('document', mockDocument);

    const img: MockImageDrawable = {
      naturalWidth: TILE_PX,
      naturalHeight: TILE_PX,
      width: TILE_PX,
      height: TILE_PX
    };
    const cached = asCachedDrawable(img);
    getImageCache().set('no_ctx.png', cached);

    expect(getMipSprite('no_ctx.png', 'quarter')).toBe(cached);
  });

  it('releases offscreen canvas memory and clears both scale maps on clearMipSpriteCache()', () => {
    const { createdCanvases, mockDocument } = createMockCanvasFactory();
    vi.stubGlobal('document', mockDocument);

    const img: MockImageDrawable = {
      naturalWidth: TILE_PX,
      naturalHeight: TILE_PX,
      width: TILE_PX,
      height: TILE_PX
    };
    getImageCache().set('poke_water_ocean_center.png', asCachedDrawable(img));

    const firstQuarter = getMipSprite('poke_water_ocean_center.png', 'quarter');
    const firstEighth = getMipSprite('poke_water_ocean_center.png', 'eighth');
    expect(createdCanvases).toHaveLength(2);
    expect(createdCanvases[0]?.width).toBe(QUARTER_TILE_PX);
    expect(createdCanvases[1]?.width).toBe(EIGHTH_TILE_PX);

    clearMipSpriteCache();

    expect(createdCanvases[0]?.width).toBe(ZERO_PX);
    expect(createdCanvases[0]?.height).toBe(ZERO_PX);
    expect(createdCanvases[1]?.width).toBe(ZERO_PX);
    expect(createdCanvases[1]?.height).toBe(ZERO_PX);

    const secondQuarter = getMipSprite('poke_water_ocean_center.png', 'quarter');
    const secondEighth = getMipSprite('poke_water_ocean_center.png', 'eighth');
    expect(secondQuarter).not.toBe(firstQuarter);
    expect(secondEighth).not.toBe(firstEighth);
    expect(createdCanvases).toHaveLength(4);
  });
});
