/**
 * test_aventura/tests/map/reproduce_kanto_terrain_and_cycling.test.ts
 *
 * RED -> GREEN regression tests for:
 *   1. Route 17 Cycling Road viaduct asphalt lanes (`poke_cycling_lane_*`), guardrails, and bikers.
 *   2. Zero 1-tile grass slivers trapped between water channels in canonical Kanto (such as the
 *      Pallet Town Route 21 east cape channel).
 *   3. Zero autotile defects across canonical Kanto.
 */

import { describe, expect, it } from 'vite-plus/test';

import { scanContinentAutotileDefects } from '../../logic/map/autotileDefectScanner.ts';
import { executePresetWorkerJob } from '../../logic/map/continentGenerator.worker.ts';

describe('Kanto preset Cycling Road viaduct & coastal terrain seam integrity', () => {
  it('stamps Route 17 Cycling Road asphalt lanes, guardrails, and bikers on the vertical viaduct', () => {
    const workerOut = executePresetWorkerJob('kanto');
    const { result } = workerOut;

    const cyclingLaneProps = result.wilderness.props.filter((p) =>
      p.prefabFile.startsWith('poke_cycling_lane_')
    );
    const cyclingRailProps = result.wilderness.props.filter(
      (p) =>
        p.prefabFile === 'poke_cycling_rail_v.png' ||
        p.prefabFile === 'poke_cycling_lamp_left.png' ||
        p.prefabFile === 'poke_cycling_lamp_right.png'
    );
    const cyclingBikers = (result.npcs ?? []).filter(
      (n) => n.contextTag === 'kanto_cycling_road_biker'
    );

    expect(cyclingLaneProps.length).toBeGreaterThan(400);
    expect(cyclingRailProps.length).toBeGreaterThan(100);
    expect(cyclingBikers.length).toBeGreaterThan(0);
  });

  it('has 0 autotile defects and 0 1-tile grass slivers pinched between water channels in Kanto', () => {
    const workerOut = executePresetWorkerJob('kanto');
    const { continent, routeNetwork, pois } = workerOut.result;
    const matrix = continent.terrainMatrix;
    const bridgeGrid = routeNetwork.bridgeGrid;
    const H = continent.height;
    const W = continent.width;

    const scan = scanContinentAutotileDefects({
      continent,
      pathGrid: routeNetwork.pathGrid,
      bridgeGrid,
      pois
    });
    expect(scan.totalDefects).toBe(0);

    const isWater = (x: number, y: number): boolean => {
      const t = matrix[y]?.[x];
      return (t === 'water' || t === 'water_deep') && !bridgeGrid[y]?.[x];
    };

    const grassSlivers: string[] = [];
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        if (matrix[y]?.[x] !== 'grass') continue;
        if (bridgeGrid[y]?.[x] || (continent.heightmap[y]?.[x] ?? 0) > 0) continue;
        const horizPinch = isWater(x - 1, y) && isWater(x + 1, y);
        const vertPinch = isWater(x, y - 1) && isWater(x, y + 1);
        if (horizPinch || vertPinch) {
          grassSlivers.push(`(${x},${y})`);
        }
      }
    }

    expect(grassSlivers).toEqual([]);
  });
});
