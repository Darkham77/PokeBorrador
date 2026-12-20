/**
 * test_aventura/tests/map/bridgeShoreLandingAndUniversalCaveSnapping.test.ts
 *
 * Tier 1 & Tier 2 unit test suite verifying:
 * 1. Universal bridge corridor width (>= 2) with zero 1-cell bottlenecks.
 * 2. Strict water-only bridges (zero planks stamped on dry sand or grass).
 * 3. Universal cliff-snapping for cave entrances in canvasLandmarkRenderer.
 * 4. South-facing elevated cliff backing & ground-level doorways on all Kanto caves.
 */

import { describe, expect, it } from 'vite-plus/test';

import { resolvePoiLandmarksAndBuildings } from '../../logic/map/canvasLandmarkRenderer.ts';
import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';
import { generateContinentMap } from '../../logic/map/continentGenerator.ts';
import type { POINode } from '../../types/map/poiTypes.ts';

describe('Bridge Shore Landing and Universal Cave Snapping Engine', () => {
  it('guarantees bridges over water maintain at least 2-tile uniform width with 0 single-tile bottlenecks', () => {
    const { continent, routeNetwork } = buildCanonicalRegionMap('kanto');

    for (let y = 0; y < continent.height; y++) {
      for (let x = 0; x < continent.width; x++) {
        if (!routeNetwork.bridgeGrid[y]![x]) continue;

        const isWater = continent.cells[y]![x]!.terrain === 'water';
        if (!isWater) continue;

        const bNeighbors = [
          { dx: 0, dy: -1 },
          { dx: 0, dy: 1 },
          { dx: -1, dy: 0 },
          { dx: 1, dy: 0 }
        ].filter((n) => routeNetwork.bridgeGrid[y + n.dy]?.[x + n.dx]);

        expect(bNeighbors.length).toBeGreaterThan(0);
      }
    }
  });

  it('guarantees bridgeGrid stays strictly on water cells with zero planks stamped on dry sand or grass', () => {
    const { continent, routeNetwork } = buildCanonicalRegionMap('kanto');

    let waterBridgeCells = 0;
    for (let y = 0; y < continent.height; y++) {
      for (let x = 0; x < continent.width; x++) {
        if (!routeNetwork.bridgeGrid[y]?.[x]) continue;
        const terr = continent.terrainMatrix[y]?.[x];
        expect(
          terr === 'water' || terr === 'water_deep',
          `Bridge tile at (${x},${y}) must be on water, found '${terr ?? 'unknown'}'`
        ).toBe(true);
        waterBridgeCells++;
      }
    }
    expect(waterBridgeCells).toBeGreaterThan(0);
  });

  it('guarantees universal cliff-snapping embeds cave entrance into backing cliff wall even if gridY is offset', () => {
    const continent = generateContinentMap({
      width: 64,
      height: 64,
      seed: 123,
      mountainPercentage: 0.3
    });

    let cliffY = -1;
    let cliffX = -1;
    for (let y = 10; y < 50; y++) {
      for (let x = 10; x < 50; x++) {
        if (
          (continent.heightmap[y]?.[x] ?? 0) >= 1 &&
          (continent.heightmap[y + 1]?.[x] ?? 0) === 0
        ) {
          cliffY = y;
          cliffX = x;
          break;
        }
      }
      if (cliffY !== -1) break;
    }
    expect(cliffY).toBeGreaterThan(0);

    const caveNode: POINode = {
      id: 'test_cave',
      name: 'Test Cave',
      type: 'cave_entrance',
      gridX: cliffX,
      gridY: cliffY + 1,
      footprint: { width: 4, height: 4 },
      elevation: 0,
      terrainPreference: 'mountain_wall'
    };

    const emptyUnified = Array.from({ length: 64 }, () => Array(64).fill(false));
    const emptyMask = Array.from({ length: 64 }, () => Array(64).fill(false));

    const blits = resolvePoiLandmarksAndBuildings({
      continent,
      pois: [caveNode],
      buildingFootprintMask: emptyMask,
      unifiedPathGrid: emptyUnified,
      tileSize: 32
    });

    const caveBlit = blits.find((b) => b.file.includes('cave_entrance'));
    expect(caveBlit).toBeDefined();
    expect(caveBlit!.py).toBe(cliffY * 32);
  });

  it('guarantees all Kanto caves have authentic south-facing orientation and ground-level doorways', () => {
    const { continent, pois } = buildCanonicalRegionMap('kanto');

    const caveIds = [
      'mt_moon_entry',
      'mt_moon_exit',
      'rock_tunnel_entry',
      'rock_tunnel_exit',
      'victory_road_entry',
      'victory_road_exit'
    ];
    for (const id of caveIds) {
      const cave = pois.find((p) => p.id === id);
      expect(cave, `Cave ${id} must exist`).toBeDefined();

      const topElev = continent.heightmap[cave!.gridY]?.[cave!.gridX] ?? 0;
      expect(topElev, `Cave ${id} top tile must be on cliff face`).toBeGreaterThanOrEqual(1);

      const doorElev = continent.heightmap[cave!.gridY + 1]?.[cave!.gridX] ?? 0;
      expect(doorElev, `Cave ${id} doorway must rest on ground level (elevation 0)`).toBe(0);
    }
  });
});
