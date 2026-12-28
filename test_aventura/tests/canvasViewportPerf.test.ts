/**
 * test_aventura/tests/canvasViewportPerf.test.ts
 *
 * Verifies ViewportRenderOptions (forcedLodTier, maxDpr, lowPower smoothing)
 * and static low-power LRU budget enforcement on ChunkedMapViewportEngine.
 */
import { describe, expect, it } from 'vite-plus/test';

import {
  ChunkedMapViewportEngine,
  type ViewportCameraState
} from '../logic/map/canvasChunkedViewport.ts';
import type { DirtyRectRenderLayers } from '../logic/map/canvasViewportBlitter.ts';
import type { ContinentMapResult } from '../logic/map/continentGenerator.ts';

function createStubCanvas(): {
  canvas: HTMLCanvasElement;
  ctx: {
    imageSmoothingEnabled: boolean;
    imageSmoothingQuality: ImageSmoothingQuality;
    fillStyle: string;
    setTransform: () => void;
    fillRect: () => void;
    drawImage: () => void;
  };
} {
  const ctx = {
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'medium' as ImageSmoothingQuality,
    fillStyle: '',
    setTransform: () => {},
    fillRect: () => {},
    drawImage: () => {}
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx
  } as unknown as HTMLCanvasElement;
  return { canvas, ctx };
}

function createEmptyContinent(width: number, height: number): ContinentMapResult {
  const zeroGrid = Array.from({ length: height }, () => Array.from({ length: width }, () => 0));
  return {
    width,
    height,
    seed: 1,
    placedStairs: [],
    heightmap: zeroGrid,
    terrainMatrix: Array.from({ length: height }, () =>
      Array.from({ length: width }, () => 'water')
    ),
    resolvedWater: {
      cellDetails: Array.from({ length: height }, () =>
        Array.from({ length: width }, () => undefined)
      )
    },
    resolvedMountain: {
      cellDetails: Array.from({ length: height }, () =>
        Array.from({ length: width }, () => undefined)
      )
    },
    biomeGrid: Array.from({ length: height }, () => Array.from({ length: width }, () => 'ocean')),
    elevationGrid: zeroGrid,
    landMask: Array.from({ length: height }, () => Array.from({ length: width }, () => false)),
    oceanMask: Array.from({ length: height }, () => Array.from({ length: width }, () => true)),
    moistureGrid: zeroGrid
  } as unknown as ContinentMapResult;
}

const EMPTY_LAYERS: DirtyRectRenderLayers = {
  pois: [],
  pathGrid: [],
  summitRubble: false
};

const BASE_CAMERA: ViewportCameraState = {
  panX: 0,
  panY: 0,
  zoom: 1.5,
  viewportWidth: 390,
  viewportHeight: 844
};

describe('ChunkedMapViewportEngine performance options', () => {
  it('forcedLodTier overrides zoom selection and caps DPR when maxDpr is provided', () => {
    const engine = new ChunkedMapViewportEngine();
    engine.setMapData(createEmptyContinent(64, 64), EMPTY_LAYERS);
    const { canvas, ctx } = createStubCanvas();

    const stats = engine.renderViewport(canvas, BASE_CAMERA, 3, undefined, {
      forcedLodTier: 'continent',
      lowPower: true,
      maxDpr: 1
    });

    expect(stats.activeLod).toBe('continent');
    expect(canvas.width).toBe(390);
    expect(canvas.height).toBe(844);
    expect(ctx.imageSmoothingEnabled).toBe(true);
    expect(ctx.imageSmoothingQuality).toBe('low');

    engine.dispose();
  });

  it('detail LOD disables imageSmoothing even when lowPower is enabled', () => {
    const engine = new ChunkedMapViewportEngine();
    engine.setMapData(createEmptyContinent(64, 64), EMPTY_LAYERS);
    const { canvas, ctx } = createStubCanvas();

    const stats = engine.renderViewport(canvas, BASE_CAMERA, 2, undefined, {
      lowPower: true,
      maxDpr: 1
    });

    expect(stats.activeLod).toBe('detail');
    expect(ctx.imageSmoothingEnabled).toBe(false);

    engine.dispose();
  });

  it('prewarmVisibleOverscan returns 0 when forcedLodTier is specified', () => {
    const engine = new ChunkedMapViewportEngine();
    engine.setMapData(createEmptyContinent(64, 64), EMPTY_LAYERS);

    const warmed = engine.prewarmVisibleOverscan(BASE_CAMERA, 1, 4, 'continent');
    expect(warmed).toBe(0);

    engine.dispose();
  });

  it('setLowPowerMode updates flag and reports false initially', () => {
    const engine = new ChunkedMapViewportEngine();
    expect(engine.isLowPowerMode()).toBe(false);
    engine.setLowPowerMode(true);
    expect(engine.isLowPowerMode()).toBe(true);
    engine.setLowPowerMode(false);
    expect(engine.isLowPowerMode()).toBe(false);
    engine.dispose();
  });
});
