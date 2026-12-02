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
import { beforeEach, describe, expect, it } from 'vitest';

import {
  CHUNK_OVERSCAN_TILES,
  CHUNK_SIZE_PX,
  CHUNK_SIZE_TILES,
  computeDirtyChunkCoords,
  computeSeamlessChunkDestRect,
  computeVisibleChunkRange
} from '../../logic/map/canvasChunkedViewport.ts';
import {
  computeContinentFitZoom,
  computeLodVisibleChunkRange,
  computePlayerBeaconScale,
  LOD_TIER_SPECS,
  selectViewportLodTier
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
    store.mapDimension = 128;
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
    const fastOut = executeParcelBoxWorkerJob(42, undefined, 128, undefined, true);
    expect(fastOut.result.continent.width).toBe(128);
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
  });
});
