/**
 * test_aventura/tests/map/canvasChunkedViewport.test.ts
 *
 * TIER 1 & TIER 2 TESTS FOR 60 FPS CHUNKED VIEWPORT RENDERER & INSTANT DIRTY-RECT MOVES
 *
 * Validates:
 *   1. Visible chunk range clamping for pan/zoom and offscreen cameras.
 *   2. Seamless integer-snapped destination rects (zero sub-pixel gaps/overlaps at fractional zoom).
 *   3. Overscan dirty-chunk invalidation across chunk borders for tall buildings/trees.
 *   4. Instant dirty-rect signal emission on moveBuildingInPOI / movePropInPOI without bumping fullRenderVersion.
 *   5. Worker skipPackedBlit fast-path returns empty packedBlit while keeping full continent integrity.
 */

import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  CHUNK_OVERSCAN_TILES,
  CHUNK_SIZE_PX,
  CHUNK_SIZE_TILES,
  ChunkedMapViewportEngine,
  computeDirtyChunkCoords,
  computeSeamlessChunkDestRect,
  computeVisibleChunkRange
} from '../../logic/map/canvasChunkedViewport.ts';
import { clearMipSpriteCache, getImageCache } from '../../logic/map/canvasImageLoader.ts';
import {
  computeContinentFitZoom,
  computeLodVisibleChunkRange,
  computePlayerBeaconScale,
  downsampleRegionalToContinentChunk,
  LOD_TIER_SPECS,
  rasterizeMipmapLodChunk,
  selectViewportLodTier,
  type DownsampleChunkSourceEntry
} from '../../logic/map/canvasLodTileRasterizer.ts';
import { executeParcelBoxWorkerJob } from '../../logic/map/continentGenerator.worker.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';

describe('Chunked 60 FPS Viewport Engine & Dirty-Rect Editing', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('computes visible chunk ranges cleanly for centered and extreme cameras', () => {
    const centered = computeVisibleChunkRange(
      { panX: -1024, panY: -512, zoom: 1, viewportWidth: 1440, viewportHeight: 900 },
      400,
      400
    );
    expect(centered.minCx).toBe(2);
    expect(centered.maxCx).toBe(4);
    expect(centered.minCy).toBe(1);
    expect(centered.maxCy).toBe(2);

    const outOfView = computeVisibleChunkRange(
      { panX: 5000, panY: 5000, zoom: 1, viewportWidth: 800, viewportHeight: 600 },
      128,
      128
    );
    expect(outOfView.minCx).toBe(0);
    expect(outOfView.maxCx).toBe(0);

    const invalid = computeVisibleChunkRange(
      { panX: 0, panY: 0, zoom: 0, viewportWidth: 800, viewportHeight: 600 },
      128,
      128
    );
    expect(invalid.minCx).toBeGreaterThan(invalid.maxCx);
  });

  it('snaps adjacent chunk destination edges to identical integers across fractional zoom levels', () => {
    const zooms = [0.15, 0.33, 0.73, 0.85, 1.0, 1.37, 2.5, 4.0];
    for (const z of zooms) {
      const left = computeSeamlessChunkDestRect(
        3,
        4,
        CHUNK_SIZE_TILES,
        CHUNK_SIZE_TILES,
        -217.4,
        -83.6,
        z
      );
      const right = computeSeamlessChunkDestRect(
        4,
        4,
        CHUNK_SIZE_TILES,
        CHUNK_SIZE_TILES,
        -217.4,
        -83.6,
        z
      );
      const bottom = computeSeamlessChunkDestRect(
        3,
        5,
        CHUNK_SIZE_TILES,
        CHUNK_SIZE_TILES,
        -217.4,
        -83.6,
        z
      );

      expect(left.dx + left.dw).toBe(right.dx);
      expect(left.dy + left.dh).toBe(bottom.dy);
      expect(CHUNK_SIZE_PX).toBe(512);
    }
  });

  it('invalidates neighboring chunks when an edited tile lies within overscan distance of a chunk seam', () => {
    // Tile (16, 16) is on the NW corner of chunk (1, 1); with overscan 8, chunks (0,0), (1,0), (0,1), (1,1) must invalidate
    const coords = computeDirtyChunkCoords(
      { minX: 16, minY: 16, maxX: 16, maxY: 16 },
      400,
      400,
      CHUNK_OVERSCAN_TILES
    );
    const keys = new Set(coords.map((c) => `${c.cx}_${c.cy}`));
    expect(keys.has('0_0')).toBe(true);
    expect(keys.has('1_0')).toBe(true);
    expect(keys.has('0_1')).toBe(true);
    expect(keys.has('1_1')).toBe(true);
    expect(keys.has('2_2')).toBe(false);
  });

  it('moves buildings and urban props via instant dirty-rect updates without bumping fullRenderVersion', () => {
    const store = useRegionalContinentStudioStore();
    store.mapDimension = 256;
    store.executeGenerationNow();

    const urbanPoi = store.pois.find(
      (p) => (p.urbanLayout?.buildings.length ?? 0) > 0 && (p.urbanLayout?.props.length ?? 0) > 0
    );
    expect(urbanPoi).toBeDefined();
    if (!urbanPoi?.urbanLayout) return;

    const fullVerBefore = store.fullRenderVersion;
    const building = urbanPoi.urbanLayout.buildings[0]!;
    const origX = building.x;
    const origY = building.y;
    const origDoorX = building.doorX;
    const origDoorY = building.doorY;

    store.moveBuildingInPOI(urbanPoi.id, building.id, origX + 2, origY + 1);

    expect(store.fullRenderVersion).toBe(fullVerBefore);
    expect(store.lastDirtyRectUpdate).not.toBeNull();
    expect(building.x).toBe(origX + 2);
    expect(building.y).toBe(origY + 1);
    expect(building.doorX).toBe(origDoorX + 2);
    expect(building.doorY).toBe(origDoorY + 1);

    const revAfterBuilding = store.lastDirtyRectUpdate!.revision;
    const prop = urbanPoi.urbanLayout.props[0]!;
    const propId = prop.id ?? `prop_${prop.x}_${prop.y}`;
    const origPropX = prop.x;
    const origPropY = prop.y;

    store.movePropInPOI(urbanPoi.id, propId, origPropX + 1, origPropY + 1);

    expect(store.fullRenderVersion).toBe(fullVerBefore);
    expect(store.lastDirtyRectUpdate!.revision).toBe(revAfterBuilding + 1);
    expect(prop.x).toBe(origPropX + 1);
    expect(prop.y).toBe(origPropY + 1);
  });

  it('supports skipPackedBlit fast-path in worker generation without losing continent data', () => {
    const fastOut = executeParcelBoxWorkerJob(42, undefined, 256, undefined, true);
    expect(fastOut.result.continent.width).toBe(256);
    expect(fastOut.result.pois.length).toBeGreaterThan(0);
    expect(fastOut.packedBlit.count).toBe(0);
    expect(fastOut.packedBlit.palette).toHaveLength(0);
  });

  it('switches across detail/regional/continent LOD tiers so visible chunks stay bounded like Google Maps', () => {
    expect(selectViewportLodTier(1.0)).toBe('detail');
    expect(selectViewportLodTier(0.28)).toBe('regional');
    expect(selectViewportLodTier(0.08)).toBe('continent');

    const desktopZooms = [2.0, 1.0, 0.45, 0.28, 0.14, 0.06] as const;
    for (const z of desktopZooms) {
      const tier = selectViewportLodTier(z);
      const spec = LOD_TIER_SPECS[tier];
      const range = computeLodVisibleChunkRange(
        { panX: 0, panY: 0, zoom: z, viewportWidth: 1280, viewportHeight: 720 },
        400,
        400,
        spec.chunkTiles
      );
      const drawn =
        range.maxCx >= range.minCx && range.maxCy >= range.minCy
          ? (range.maxCx - range.minCx + 1) * (range.maxCy - range.minCy + 1)
          : 0;
      expect(drawn).toBeLessThanOrEqual(28);
      expect(drawn).toBeGreaterThan(0);
    }

    const mobileFit = computeContinentFitZoom(390, 844, 400, 400);
    expect(mobileFit).toBeLessThan(0.05);
    expect(mobileFit).toBeGreaterThan(0.015);

    const redScaleOrbit = computePlayerBeaconScale(mobileFit, 44);
    expect(redScaleOrbit * 44 * mobileFit).toBeGreaterThanOrEqual(30);
    expect(computePlayerBeaconScale(1.0, 44)).toBe(1);
    expect(computePlayerBeaconScale(0.75, 44)).toBe(1);
    expect(computePlayerBeaconScale(0.6, 44)).toBe(1);
    expect(computePlayerBeaconScale(0.5, 44)).toBe(1);
    expect(computePlayerBeaconScale(0.4, 44)).toBe(1);
    expect(computePlayerBeaconScale(0.39, 44)).toBeGreaterThan(1);

    expect(LOD_TIER_SPECS.regional).toEqual({
      tier: 'regional',
      chunkTiles: 64,
      pixelsPerTile: 8,
      backingPx: 512,
      maxCachedChunks: 64
    });
    expect(LOD_TIER_SPECS.continent).toEqual({
      tier: 'continent',
      chunkTiles: 128,
      pixelsPerTile: 4,
      backingPx: 512,
      maxCachedChunks: 24
    });
  });
});

interface MockCanvas2dRecord {
  imageSmoothingEnabled: boolean;
  imageSmoothingQuality: ImageSmoothingQuality;
  fillStyle: string;
  readonly drawImageCalls: readonly (readonly unknown[])[];
  readonly fillRectCalls: readonly (readonly [number, number, number, number])[];
  readonly setTransform: ReturnType<typeof vi.fn>;
  readonly drawImage: ReturnType<typeof vi.fn>;
  readonly fillRect: ReturnType<typeof vi.fn>;
  readonly putImageData: ReturnType<typeof vi.fn>;
}

interface MockCanvasElement {
  width: number;
  height: number;
  readonly __ctx: MockCanvas2dRecord;
  getContext: (kind: string) => MockCanvas2dRecord | null;
}

function createMockCanvas(width = 0, height = 0): MockCanvasElement {
  const drawImageCalls: (readonly unknown[])[] = [];
  const fillRectCalls: (readonly [number, number, number, number])[] = [];
  const ctx: MockCanvas2dRecord = {
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'low',
    fillStyle: '',
    drawImageCalls,
    fillRectCalls,
    setTransform: vi.fn(),
    drawImage: vi.fn((...args: unknown[]) => {
      drawImageCalls.push(args);
    }),
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      fillRectCalls.push([x, y, w, h]);
    }),
    putImageData: vi.fn()
  };

  return {
    width,
    height,
    __ctx: ctx,
    getContext: (kind: string) => (kind === '2d' ? ctx : null)
  };
}

describe('Real-Art Mipmap LOD Pyramid & Selective Smoothing', () => {
  const originalDocument = globalThis.document;
  let createdCanvases: MockCanvasElement[] = [];

  beforeEach(() => {
    setActivePinia(createPinia());
    createdCanvases = [];
    getImageCache().clear();
    clearMipSpriteCache();
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      writable: true,
      value: {
        createElement: (tag: string) => {
          if (tag !== 'canvas') {
            throw new Error(`Unexpected tag: ${tag}`);
          }
          const canvas = createMockCanvas();
          createdCanvases.push(canvas);
          return canvas;
        }
      }
    });
  });

  afterEach(() => {
    getImageCache().clear();
    clearMipSpriteCache();
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      writable: true,
      value: originalDocument
    });
  });

  it('falls back to simplified placeholder when sprites are missing and upgrades to real-art mipmaps once cached', () => {
    const job = executeParcelBoxWorkerJob(42, undefined, 256, undefined, true);
    const { continent, pois, routeNetwork, wilderness } = job.result;
    const layers = {
      pois,
      pathGrid: routeNetwork.pathGrid,
      bridgeGrid: routeNetwork.bridgeGrid,
      wilderness,
      routeNetwork
    };

    const missingImages = new Set<string>();
    const placeholder = rasterizeMipmapLodChunk({
      cx: 0,
      cy: 0,
      spec: LOD_TIER_SPECS.regional,
      continent,
      layers,
      missingImagesOut: missingImages
    });

    expect(placeholder).not.toBeNull();
    expect(placeholder?.isPlaceholder).toBe(true);
    expect(placeholder?.canvas.width).toBe(64 * 8);
    expect(placeholder?.canvas.height).toBe(64 * 8);
    expect(missingImages.size).toBeGreaterThan(0);

    // Populate imageCache with synthetic 32x32 canvases for every missing sprite
    const imgCache = getImageCache();
    for (const filename of missingImages) {
      imgCache.set(filename, createMockCanvas(32, 32) as unknown as HTMLCanvasElement);
    }

    const missingAfter = new Set<string>();
    const realArt = rasterizeMipmapLodChunk({
      cx: 0,
      cy: 0,
      spec: LOD_TIER_SPECS.regional,
      continent,
      layers,
      missingImagesOut: missingAfter
    });

    expect(realArt).not.toBeNull();
    expect(realArt?.isPlaceholder).toBe(false);
    expect(missingAfter.size).toBe(0);
    expect(realArt?.canvas.width).toBe(512);
    expect(realArt?.canvas.height).toBe(512);

    const mockCanvas = realArt?.canvas as unknown as MockCanvasElement;
    expect(mockCanvas.__ctx.imageSmoothingEnabled).toBe(false);
    expect(mockCanvas.__ctx.fillStyle).toBe('#0a1428');
    expect(mockCanvas.__ctx.drawImageCalls.length).toBeGreaterThan(0);
  });

  it('cascades 2x2 real-art regional chunks into continent chunks including non-power-of-two edges', () => {
    const regionalCache = new Map<string, DownsampleChunkSourceEntry>();

    // Missing children -> returns null
    expect(
      downsampleRegionalToContinentChunk({
        cx: 0,
        cy: 0,
        continentWidth: 200,
        continentHeight: 200,
        regionalCache
      })
    ).toBeNull();

    // Populate 2x2 regional children for continent chunk (1, 0) on a 200x200 map:
    // minX = 128, tileW = 72 (covered by rcx=2 [64 tiles] and rcx=3 [8 tiles])
    // minY = 0, tileH = 128 (covered by rcy=0 [64 tiles] and rcy=1 [64 tiles])
    const addRegional = (
      rcx: number,
      rcy: number,
      tileW: number,
      tileH: number,
      isPlaceholder = false
    ) => {
      regionalCache.set(`${rcx}_${rcy}`, {
        cx: rcx,
        cy: rcy,
        tileW,
        tileH,
        canvas: createMockCanvas(tileW * 8, tileH * 8) as unknown as HTMLCanvasElement,
        isPlaceholder
      });
    };

    addRegional(2, 0, 64, 64, false);
    addRegional(3, 0, 8, 64, false);
    addRegional(2, 1, 64, 64, false);
    addRegional(3, 1, 8, 64, true); // One child still placeholder

    expect(
      downsampleRegionalToContinentChunk({
        cx: 1,
        cy: 0,
        continentWidth: 200,
        continentHeight: 200,
        regionalCache
      })
    ).toBeNull();

    // Upgrade last child to real-art
    addRegional(3, 1, 8, 64, false);
    const downsampled = downsampleRegionalToContinentChunk({
      cx: 1,
      cy: 0,
      continentWidth: 200,
      continentHeight: 200,
      regionalCache
    });

    expect(downsampled).not.toBeNull();
    expect(downsampled?.isPlaceholder).toBe(false);
    expect(downsampled?.tileW).toBe(72);
    expect(downsampled?.tileH).toBe(128);
    expect(downsampled?.canvas.width).toBe(72 * 4);
    expect(downsampled?.canvas.height).toBe(128 * 4);

    const mockCanvas = downsampled?.canvas as unknown as MockCanvasElement;
    expect(mockCanvas.__ctx.imageSmoothingEnabled).toBe(true);
    expect(mockCanvas.__ctx.imageSmoothingQuality).toBe('high');
    expect(mockCanvas.__ctx.drawImageCalls).toHaveLength(4);
    expect(mockCanvas.__ctx.drawImageCalls[0]?.slice(1)).toEqual([0, 0, 256, 256]);
    expect(mockCanvas.__ctx.drawImageCalls[1]?.slice(1)).toEqual([256, 0, 32, 256]);
    expect(mockCanvas.__ctx.drawImageCalls[2]?.slice(1)).toEqual([0, 256, 256, 256]);
    expect(mockCanvas.__ctx.drawImageCalls[3]?.slice(1)).toEqual([256, 256, 32, 256]);

    // 400x400 bottom-right edge chunk (cx=3, cy=3 -> 16x16 tiles -> single regional child 6_6)
    const edgeCache = new Map<string, DownsampleChunkSourceEntry>();
    edgeCache.set('6_6', {
      cx: 6,
      cy: 6,
      tileW: 16,
      tileH: 16,
      canvas: createMockCanvas(16 * 8, 16 * 8) as unknown as HTMLCanvasElement,
      isPlaceholder: false
    });
    const edgeContinent = downsampleRegionalToContinentChunk({
      cx: 3,
      cy: 3,
      continentWidth: 400,
      continentHeight: 400,
      regionalCache: edgeCache
    });
    expect(edgeContinent).not.toBeNull();
    expect(edgeContinent?.canvas.width).toBe(64);
    expect(edgeContinent?.canvas.height).toBe(64);
  });

  it('upgrades cached placeholders without leaking memory, avoids infinite re-render thrashing, and applies selective smoothing', async () => {
    const job = executeParcelBoxWorkerJob(42, undefined, 256, undefined, true);
    const { continent, pois, routeNetwork, wilderness } = job.result;
    const layers = {
      pois,
      pathGrid: routeNetwork.pathGrid,
      bridgeGrid: routeNetwork.bridgeGrid,
      wilderness,
      routeNetwork
    };

    const onImagesReady = vi.fn();
    const engine = new ChunkedMapViewportEngine({ onImagesReady });
    engine.setMapData(continent, layers);

    const viewportCanvas = createMockCanvas(800, 600);
    const regionalCamera = {
      panX: 0,
      panY: 0,
      zoom: 0.25,
      viewportWidth: 800,
      viewportHeight: 600
    };

    // Render until all visible regional placeholders are cached (respecting 10ms frame budget)
    let firstStats = engine.renderViewport(
      viewportCanvas as unknown as HTMLCanvasElement,
      regionalCamera
    );
    expect(firstStats.activeLod).toBe('regional');
    expect(firstStats.rasterizedNow).toBeGreaterThan(0);
    expect(viewportCanvas.__ctx.imageSmoothingEnabled).toBe(true);
    expect(viewportCanvas.__ctx.imageSmoothingQuality).toBe('medium');
    for (let frame = 0; frame < 6 && firstStats.pendingChunks > 0; frame++) {
      firstStats = engine.renderViewport(
        viewportCanvas as unknown as HTMLCanvasElement,
        regionalCamera
      );
    }
    expect(firstStats.pendingChunks).toBe(0);

    const placeholderCanvases = [...createdCanvases];
    expect(placeholderCanvases.length).toBeGreaterThan(0);

    // Wait for async preload microtask to settle (in Node without window/Image, preload resolves with 0 loaded)
    await new Promise((resolve) => setTimeout(resolve, 0));

    // Drain any single post-settle retry pass across chunks (within frame budget)
    let settleStats = engine.renderViewport(
      viewportCanvas as unknown as HTMLCanvasElement,
      regionalCamera
    );
    for (let frame = 0; frame < 6 && settleStats.pendingChunks > 0; frame++) {
      settleStats = engine.renderViewport(
        viewportCanvas as unknown as HTMLCanvasElement,
        regionalCamera
      );
    }
    const readyCallsAfterSettle = onImagesReady.mock.calls.length;

    // Subsequent frame must NOT thrash or re-rasterize placeholder chunks
    const steadyStats = engine.renderViewport(
      viewportCanvas as unknown as HTMLCanvasElement,
      regionalCamera
    );
    expect(steadyStats.rasterizedNow).toBe(0);
    expect(steadyStats.cachedHits).toBe(steadyStats.visibleChunks);
    expect(steadyStats.loadingImages).toBe(false);
    expect(onImagesReady.mock.calls).toHaveLength(readyCallsAfterSettle);

    // Now discover all needed filenames and populate imageCache synchronously
    const neededFiles = new Set<string>();
    for (let cy = 0; cy < 2; cy++) {
      for (let cx = 0; cx < 2; cx++) {
        rasterizeMipmapLodChunk({
          cx,
          cy,
          spec: LOD_TIER_SPECS.regional,
          continent,
          layers,
          missingImagesOut: neededFiles
        });
      }
    }
    const imgCache = getImageCache();
    for (const file of neededFiles) {
      imgCache.set(file, createMockCanvas(32, 32) as unknown as HTMLCanvasElement);
    }

    // Next renders upgrade all 4 placeholders to real-art and release old placeholder canvas memory
    let upgradedStats = engine.renderViewport(
      viewportCanvas as unknown as HTMLCanvasElement,
      regionalCamera
    );
    expect(upgradedStats.rasterizedNow).toBeGreaterThan(0);
    for (let frame = 0; frame < 6 && upgradedStats.pendingChunks > 0; frame++) {
      upgradedStats = engine.renderViewport(
        viewportCanvas as unknown as HTMLCanvasElement,
        regionalCamera
      );
    }
    expect(upgradedStats.pendingChunks).toBe(0);
    expect(placeholderCanvases.some((c) => c.width === 0 && c.height === 0)).toBe(true);

    // Detail tier keeps imageSmoothingEnabled = false for razor-sharp 1:1 GBA pixel art
    const detailStats = engine.renderViewport(viewportCanvas as unknown as HTMLCanvasElement, {
      panX: 0,
      panY: 0,
      zoom: 1.0,
      viewportWidth: 800,
      viewportHeight: 600
    });
    expect(detailStats.activeLod).toBe('detail');
    expect(viewportCanvas.__ctx.imageSmoothingEnabled).toBe(false);

    // Continent tier enables smoothing and cascades from upgraded real-art regional chunks
    const continentStats = engine.renderViewport(viewportCanvas as unknown as HTMLCanvasElement, {
      panX: 0,
      panY: 0,
      zoom: 0.08,
      viewportWidth: 800,
      viewportHeight: 600
    });
    expect(continentStats.activeLod).toBe('continent');
    expect(continentStats.rasterizedNow).toBeGreaterThanOrEqual(1);
    expect(viewportCanvas.__ctx.imageSmoothingEnabled).toBe(true);
    expect(viewportCanvas.__ctx.imageSmoothingQuality).toBe('medium');

    engine.dispose();
  });

  it('does not chop wide buildings (16-tile poke_museum) crossing a detail chunk seam', () => {
    const job = executeParcelBoxWorkerJob(42, undefined, 256, undefined, true);
    const { continent, routeNetwork, wilderness } = job.result;
    const museumPoi = {
      id: 'pewter_museum_seam_test',
      name: 'Museo',
      type: 'town' as const,
      footprint: { width: 20, height: 12 },
      terrainPreference: 'flat_grass' as const,
      gridX: 4,
      gridY: 2,
      elevation: 0,
      urbanLayout: {
        nodeId: 'pewter_museum_seam_test',
        buildings: [
          {
            id: 'museum_seam_bld',
            type: 'museum' as const,
            x: 6,
            y: 4,
            width: 16,
            height: 8,
            doorX: 11,
            doorY: 11,
            prefabFile: 'poke_museum.png'
          }
        ],
        props: [],
        internalStreets: [],
        pavedPlazaCells: [],
        curbs: []
      }
    };
    const layers = {
      pois: [museumPoi],
      pathGrid: routeNetwork.pathGrid,
      bridgeGrid: routeNetwork.bridgeGrid,
      wilderness,
      routeNetwork
    };

    const museumImg = createMockCanvas(512, 256) as unknown as HTMLCanvasElement;
    const imgCache = getImageCache();
    imgCache.set('poke_museum.png', museumImg);

    const createdChunkCanvases: ReturnType<typeof createMockCanvas>[] = [];
    vi.stubGlobal('document', {
      createElement: (tag: string) => {
        if (tag === 'canvas') {
          const c = createMockCanvas(512, 512);
          createdChunkCanvases.push(c);
          return c;
        }
        return {};
      }
    });

    const probeMissing = new Set<string>();
    rasterizeMipmapLodChunk({
      cx: 0,
      cy: 0,
      spec: LOD_TIER_SPECS.regional,
      continent,
      layers,
      missingImagesOut: probeMissing
    });
    for (const file of probeMissing) {
      if (!imgCache.has(file)) {
        imgCache.set(file, createMockCanvas(32, 32) as unknown as HTMLCanvasElement);
      }
    }

    const engine = new ChunkedMapViewportEngine();
    engine.setMapData(continent, layers);

    const viewportCanvas = createMockCanvas(512, 512);
    const rightChunkCamera = {
      panX: -512,
      panY: 0,
      zoom: 1.0,
      viewportWidth: 512,
      viewportHeight: 512
    };
    createdChunkCanvases.length = 0;
    const stats = engine.renderViewport(
      viewportCanvas as unknown as HTMLCanvasElement,
      rightChunkCamera
    );
    expect(stats.activeLod).toBe('detail');

    const museumDrawInRightChunk = createdChunkCanvases.some((c) =>
      c.__ctx.drawImage.mock.calls.some(
        (args) => args[0] === museumImg && args[1] === (6 - 16) * 32
      )
    );
    expect(museumDrawInRightChunk).toBe(true);

    engine.dispose();
  });
});
