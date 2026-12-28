/**
 * test_aventura/tests/officialKantoZoneGrid.test.ts
 *
 * Verifies the O(1) 410x400 FireRed Kanto zone ownership grid and reports
 * any cross-route parcelBox overlaps across the 25 official routes.
 */

import { describe, expect, it } from 'vite-plus/test';

import { CANVAS_TILE_SIZE } from '../config/studioConstants.ts';
import { OFFICIAL_KANTO_HEIGHT, OFFICIAL_KANTO_WIDTH } from '../data/map/officialKantoMetadata.ts';
import {
  buildOfficialKantoZoneGrid,
  findCrossRouteOverlaps,
  getZoneCodeAtPixel,
  getZoneCodeAtTile,
  ZONE_CODE_SAFE
} from '../logic/adventure/zoneGrid.ts';

describe('Official Kanto O(1) ZoneGrid', () => {
  it('allocates an exact 410x400 Uint8Array (164,000 bytes)', () => {
    const grid = buildOfficialKantoZoneGrid();
    expect(grid.width).toBe(OFFICIAL_KANTO_WIDTH);
    expect(grid.height).toBe(OFFICIAL_KANTO_HEIGHT);
    expect(grid.cells.byteLength).toBe(OFFICIAL_KANTO_WIDTH * OFFICIAL_KANTO_HEIGHT);
  });

  it('gives settlements precedence as SAFE (no wild encounters)', () => {
    const grid = buildOfficialKantoZoneGrid();
    // Pallet Town, Viridian City, Cerulean City anchors
    expect(getZoneCodeAtTile(grid, 71, 268)).toBe(ZONE_CODE_SAFE);
    expect(getZoneCodeAtTile(grid, 70, 201)).toBe(ZONE_CODE_SAFE);
    expect(getZoneCodeAtTile(grid, 288, 61)).toBe(ZONE_CODE_SAFE);
  });

  it('resolves exact route numbers at tile and 32px world-pixel coordinates', () => {
    const grid = buildOfficialKantoZoneGrid();
    // Route 1 anchor (73, 239)
    expect(getZoneCodeAtTile(grid, 73, 239)).toBe(1);
    expect(
      getZoneCodeAtPixel(
        grid,
        73 * CANVAS_TILE_SIZE + 8,
        239 * CANVAS_TILE_SIZE + 8,
        CANVAS_TILE_SIZE
      )
    ).toBe(1);
    // Route 3 anchor (140, 76)
    expect(getZoneCodeAtTile(grid, 140, 76)).toBe(3);
    // Route 25 anchor (312, 7)
    expect(getZoneCodeAtTile(grid, 312, 7)).toBe(25);
    // Cerulean Cave canal shares Route 24 (269, 43)
    expect(getZoneCodeAtTile(grid, 269, 43)).toBe(24);
  });

  it('reports zero cross-route parcelBox overlaps across Kanto', () => {
    const overlaps = findCrossRouteOverlaps();
    expect(overlaps).toEqual([]);
  });

  it('returns ZONE_CODE_UNASSIGNED (0) for out-of-bounds tile coordinates', () => {
    const grid = buildOfficialKantoZoneGrid();
    expect(getZoneCodeAtTile(grid, -1, 0)).toBe(0);
    expect(getZoneCodeAtTile(grid, 0, -5)).toBe(0);
    expect(getZoneCodeAtTile(grid, OFFICIAL_KANTO_WIDTH, 10)).toBe(0);
    expect(getZoneCodeAtTile(grid, 10, OFFICIAL_KANTO_HEIGHT)).toBe(0);
  });

  it('handles negative pixel coordinates safely', () => {
    const grid = buildOfficialKantoZoneGrid();
    expect(getZoneCodeAtPixel(grid, -32, -32, CANVAS_TILE_SIZE)).toBe(0);
  });
});
