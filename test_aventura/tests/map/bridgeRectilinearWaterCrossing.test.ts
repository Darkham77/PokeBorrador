/**
 * tests/node/map/bridgeRectilinearWaterCrossing.test.ts
 *
 * TIER 1 UNIT TEST: RECTILINEAR WATER CROSSINGS, CAVE MOUTHS & ROCK ALPHA
 *
 * Validates:
 *   1. BridgeGrid cells strictly exist on water cells only (zero bridges on dry sand beaches).
 *   2. Bridges crossing water to water landmarks (e.g. Faro Marino) form a single continuous,
 *      rectilinear 2-cell corridor without horizontal jogs or orphan balconies over open water or beach.
 *   3. Cave entrances point to authentic 32x64 GBA dark arched hole prefabs in canonical manifest.
 *   4. Decorative rock sprites have transparent alpha backgrounds (no opaque cave floor tan or green grass).
 */

import fs from 'node:fs';
import path from 'node:path';

import sharp from 'sharp';
import { describe, it, expect } from 'vitest';

import { resolveCanonicalBridges } from '../../logic/map/canonicalBridgeEngine.ts';
import { generateContinentMap } from '../../logic/map/continentGenerator.ts';
import { placeRegionalPOIs } from '../../logic/map/poiPlacementEngine.ts';
import { generateRouteNetwork } from '../../logic/map/routeNetworkEngine.ts';

const manifestPath = path.resolve(
  import.meta.dirname,
  '../../data/map/canonical_assets_manifest.json'
);
const manifestJson = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as Array<{
  id: string;
  runtimePath: string;
  pixelDimensions: { w: number; h: number };
  tileDimensions: { w: number; h: number };
  collisionMask: number[][];
}>;

const ROOT_DIR = process.cwd();

describe('bridgeRectilinearWaterCrossing', () => {
  it('guarantees bridgeGrid cells strictly exist on water cells only', () => {
    const continent = generateContinentMap({
      width: 128,
      height: 128,
      seed: 1234,
      oceanWaterPercentage: 0.25,
      beachWidth: 3,
      lakeCount: 7,
      mountainPercentage: 0.25,
      mountainPalette: 'brown',
      withStairs: true
    });
    const pois = placeRegionalPOIs(continent, { targetCount: 20 });
    const route = generateRouteNetwork(continent, pois, { allowBridges: true });

    let nonWaterBridges = 0;
    for (let y = 0; y < continent.height; y++) {
      for (let x = 0; x < continent.width; x++) {
        if (route.bridgeGrid[y]![x]) {
          const terr = continent.cells[y]![x]!.terrain;
          if (terr !== 'water') {
            nonWaterBridges++;
          }
        }
      }
    }
    expect(nonWaterBridges).toBe(0);
  });

  it('guarantees bridge to Faro Marino is a strictly rectilinear corridor without mid-water jogs or orphan railings', () => {
    const continent = generateContinentMap({
      width: 128,
      height: 128,
      seed: 1234,
      oceanWaterPercentage: 0.25,
      beachWidth: 3,
      lakeCount: 7,
      mountainPercentage: 0.25,
      mountainPalette: 'brown',
      withStairs: true
    });
    const pois = placeRegionalPOIs(continent, { targetCount: 20 });
    const faro = pois.find((p) => p.id === 'ocean_lighthouse')!;
    const route = generateRouteNetwork(continent, pois, { allowBridges: true });
    const blits = resolveCanonicalBridges(route.bridgeGrid, continent.cells);
    const faroEdge = route.edges.find(
      (e) => (e.fromNodeId === faro.id || e.toNodeId === faro.id) && e.isWaterCrossing
    );
    expect(faroEdge).toBeDefined();

    // Extract the water run of waypoints
    const waterRun = faroEdge!.waypoints.filter(
      (pt) => continent.cells[pt.y]?.[pt.x]?.terrain === 'water'
    );
    expect(waterRun.length).toBeGreaterThan(0);

    // Filter bridge blits directly on this water crossing run
    const waterXs = new Set(waterRun.map((p) => p.x));
    const waterYs = new Set(waterRun.map((p) => p.y));
    const minWaterX = Math.min(...waterXs) - 1;
    const maxWaterX = Math.max(...waterXs) + 1;
    const minWaterY = Math.min(...waterYs) - 1;
    const maxWaterY = Math.max(...waterYs) + 1;

    const faroWaterBlits = blits.filter(
      (b) => b.x >= minWaterX && b.x <= maxWaterX && b.y >= minWaterY && b.y <= maxWaterY
    );

    // Group contiguous water segments (a route may cross two distinct water bodies separated by land)
    const groupContiguous = (sortedCoords: readonly number[]): number[][] => {
      const spans: number[][] = [];
      for (const coord of sortedCoords) {
        const lastSpan = spans[spans.length - 1];
        if (!lastSpan || coord - lastSpan[lastSpan.length - 1]! > 1) {
          spans.push([coord]);
        } else {
          lastSpan.push(coord);
        }
      }
      return spans;
    };

    const isVertical = maxWaterY - minWaterY >= maxWaterX - minWaterX;

    if (isVertical) {
      const sortedWaterYs = [...waterYs].sort((a, b) => a - b);
      for (const span of groupContiguous(sortedWaterYs)) {
        const interiorYs = span.length > 2 ? span.slice(1, -1) : span;
        let commonCols: number[] | null = null;
        for (const y of interiorYs) {
          const rowBlits = faroWaterBlits.filter((b) => b.y === y);
          const cols = rowBlits.map((b) => b.x).sort((a, b) => a - b);
          expect(cols).toHaveLength(2);
          if (!commonCols) {
            commonCols = cols;
          } else {
            expect(cols, `Mismatch at y=${y}; span=${span.join(',')}`).toEqual(commonCols);
          }
        }
      }
    } else {
      const sortedWaterXs = [...waterXs].sort((a, b) => a - b);
      for (const span of groupContiguous(sortedWaterXs)) {
        const interiorXs = span.length > 2 ? span.slice(1, -1) : span;
        let commonRows: number[] | null = null;
        for (const x of interiorXs) {
          const colBlits = faroWaterBlits.filter((b) => b.x === x);
          const rows = colBlits.map((b) => b.y).sort((a, b) => a - b);
          expect(rows).toHaveLength(2);
          if (!commonRows) {
            commonRows = rows;
          } else {
            expect(rows).toEqual(commonRows);
          }
        }
      }
    }

    // Zero stray horizontal railings or orphan single railings anywhere in the bridge run
    const strayRailings = faroWaterBlits.filter(
      (b) =>
        b.file === 'poke_bridge_h_single.png' || (isVertical && b.file === 'poke_bridge_h_top.png')
    );
    expect(strayRailings).toHaveLength(0);

    // Zero bridge blits on sand
    const sandBlits = faroWaterBlits.filter((b) => continent.cells[b.y]![b.x]!.terrain === 'sand');
    expect(sandBlits).toHaveLength(0);

    // Guarantee the start and end of the bridge corridor land on dry shore terrain (sand on coast, grass on inland lakes)
    const firstWaterIdx = faroEdge!.waypoints.findIndex(
      (pt) => continent.cells[pt.y]?.[pt.x]?.terrain === 'water'
    );
    const lastWaterIdx = faroEdge!.waypoints.findLastIndex(
      (pt) => continent.cells[pt.y]?.[pt.x]?.terrain === 'water'
    );
    const landing1 = faroEdge!.waypoints[firstWaterIdx - 1];
    const landing2 = faroEdge!.waypoints[lastWaterIdx + 1];
    if (landing1) {
      expect(['sand', 'grass']).toContain(continent.cells[landing1.y]![landing1.x]!.terrain);
      expect(['sand', 'grass']).toContain(continent.terrainMatrix[landing1.y]![landing1.x]);
    }
    if (landing2) {
      expect(['sand', 'grass']).toContain(continent.cells[landing2.y]![landing2.x]!.terrain);
      expect(['sand', 'grass']).toContain(continent.terrainMatrix[landing2.y]![landing2.x]);
    }
  });

  it('guarantees cave entrances point to authentic 32x64 dark arched hole prefabs', () => {
    const brownCave = manifestJson.find((e) => e.id === 'poke_cave_entrance_brown');
    const grayCave = manifestJson.find((e) => e.id === 'poke_cave_entrance_gray');

    expect(brownCave).toBeDefined();
    expect(grayCave).toBeDefined();

    expect(brownCave?.runtimePath).toBe('prefabs/elevation/poke_cave_entrance_brown.png');
    expect(grayCave?.runtimePath).toBe('prefabs/elevation/poke_cave_entrance_gray.png');

    expect(brownCave?.pixelDimensions).toEqual({ w: 32, h: 64 });
    expect(grayCave?.pixelDimensions).toEqual({ w: 32, h: 64 });

    expect(brownCave?.tileDimensions).toEqual({ w: 1, h: 2 });
    expect(grayCave?.tileDimensions).toEqual({ w: 1, h: 2 });

    expect(brownCave?.collisionMask).toEqual([[1], [0]]);
    expect(grayCave?.collisionMask).toEqual([[1], [0]]);
  });

  it('guarantees decorative rock assets have transparent alpha backgrounds', async () => {
    const rockFiles = [
      'test_aventura/assets/canon/elevation/poke_cave_boulder_rock.png',
      'test_aventura/assets/canon/terrain/poke_cave_rubble_stones.png',
      'test_aventura/assets/canon/props/poke_rock_boulder_brown_large.png'
    ];

    for (const relPath of rockFiles) {
      const fullPath = path.resolve(ROOT_DIR, relPath);
      const { data, info } = await sharp(fullPath).raw().toBuffer({ resolveWithObject: true });
      expect(info.channels).toBe(4);

      // Verify corners (0,0) are transparent
      const cornerIdx = 0;
      expect(data[cornerIdx + 3]).toBe(0);

      // Verify no opaque cave floor tan pixels (b === 112 && r >= 120 && g >= 120 && a === 255)
      let opaqueTanPixels = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i]!;
        const g = data[i + 1]!;
        const b = data[i + 2]!;
        const a = data[i + 3]!;
        if (a === 255 && b === 112 && r >= 120 && g >= 120) {
          opaqueTanPixels++;
        }
      }
      expect(opaqueTanPixels).toBe(0);
    }
  });
});
