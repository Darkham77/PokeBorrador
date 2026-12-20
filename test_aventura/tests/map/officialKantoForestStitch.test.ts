/**
 * test_aventura/tests/map/officialKantoForestStitch.test.ts
 *
 * Contract tests for the tile-exact FireRed forest continuation (`stitchOfficialForests`):
 *   1. Without clearings the erased forests are redrawn identical to the official dense pattern
 *      (every official forest keeps its own lattice phase, even when one erased area joins
 *      forests drawn on different phases).
 *   2. With clearings every engine-painted tile sits inside a FireRed clearing edge: it never
 *      touches a dense forest tile, so no tree is ever cut.
 *   3. Truncated layers fail loudly.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import {
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_TILE_MATERIAL_CODES
} from '../../data/map/officialKantoTileSemantics.ts';
import { stitchOfficialForests } from '../../logic/map/officialKantoForestStitch.ts';
import {
  STITCH_WORLD_ZONE,
  buildStitchEraseMask,
  computeGridChebyshevDistance
} from '../../logic/map/officialKantoStitchMask.ts';

const DATA_DIR = resolve(process.cwd(), 'test_aventura/data/map/official_kanto');
const gridBytes = new Uint8Array(readFileSync(resolve(DATA_DIR, 'kanto_official_grid.bin')));
const materials = new Uint8Array(readFileSync(resolve(DATA_DIR, 'kanto_official_material.bin')));
const tileIdBytes = readFileSync(resolve(DATA_DIR, 'kanto_official_tile_ids.bin'));
const tileIds = new Uint16Array(
  tileIdBytes.buffer,
  tileIdBytes.byteOffset,
  tileIdBytes.length / Uint16Array.BYTES_PER_ELEMENT
);
const W = OFFICIAL_KANTO_GRID_WIDTH;
/** The four tiles of FireRed's dense forest pattern. */
/** FireRed's plain grass tile (no tree part). */
const PLAIN_GRASS_TILE = 36 as const;
const DENSE_FOREST_TILES: ReadonlySet<number> = new Set([0, 1, 18, 19]);
/**
 * Some official forests use pixel-identical tree tiles from other tilesets (e.g. 1539 for 1,
 * 10/22 for 0/18); the learned autotile redraws them with the standard ids.
 */
const MIN_IDENTICAL_SHARE = 0.98;
const INTERIOR_DEPTH_TILES = 4;
/** Engine-interior mode: official pieces only close the kept forests; deeper, the engine paints all. */
const ENGINE_ONLY_SEAM_DEPTH_TILES = 6;

const erase = buildStitchEraseMask({
  gridBytes,
  materials,
  tileIds,
  structureMask: new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES),
  erasableMaterials: new Set([OFFICIAL_TILE_MATERIAL_CODES.forest]),
  zone: STITCH_WORLD_ZONE
});
/** Erased forest tiles deep inside forest material (edge pieces depend on the neighbours' kinds). */
const forestOnly = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
  forestOnly[i] = materials[i] === OFFICIAL_TILE_MATERIAL_CODES.forest ? 0 : 1;
}
const nonForestDist = computeGridChebyshevDistance(
  forestOnly,
  W,
  OFFICIAL_KANTO_TOTAL_TILES / W,
  INTERIOR_DEPTH_TILES
);
const erasedForest: number[] = [];
for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
  if (erase[i] === 1 && nonForestDist[i]! >= INTERIOR_DEPTH_TILES) erasedForest.push(i);
}

describe('officialKantoForestStitch', () => {
  it('redraws dense forests identical to the official pattern when there are no clearings', () => {
    const { tileRemap, clearingMask } = stitchOfficialForests({
      tileIds,
      materials,
      gridBytes,
      erase,
      layout: materials,
      clearingNoise: () => 0
    });
    expect(erasedForest.length).toBeGreaterThan(0);
    let identical = 0;
    for (const i of erasedForest) {
      expect(clearingMask[i]).toBe(0);
      expect(tileRemap[i]).toBeGreaterThanOrEqual(0);
      if (tileIds[tileRemap[i]!] === tileIds[i]) identical += 1;
      // Dense tiles keep their exact lattice slot: each official forest continues on its own phase.
      if (DENSE_FOREST_TILES.has(tileIds[i]!)) expect(tileIds[tileRemap[i]!]).toBe(tileIds[i]);
    }
    expect(identical / erasedForest.length).toBeGreaterThanOrEqual(MIN_IDENTICAL_SHARE);
  });

  it('opens clearings only behind FireRed edge pieces, never next to dense forest tiles', () => {
    const { tileRemap, clearingMask } = stitchOfficialForests({
      tileIds,
      materials,
      gridBytes,
      erase,
      layout: materials,
      clearingNoise: () => 1
    });
    let clearings = 0;
    for (const i of erasedForest) {
      if (clearingMask[i] !== 1) continue;
      clearings += 1;
      expect(tileRemap[i]).toBe(-1);
      const x = i % W;
      const y = Math.floor(i / W);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const n = (y + dy) * W + x + dx;
          const drawn = erase[n] === 1 ? tileRemap[n]! : n;
          if (drawn < 0) continue;
          expect(DENSE_FOREST_TILES.has(tileIds[drawn]!), `dense tile next to (${x},${y})`).toBe(
            false
          );
        }
      }
    }
    expect(clearings).toBeGreaterThan(0);
  });

  it('hands the forest interior to the engine and closes official forests without cut trees', () => {
    const { tileRemap, clearingMask } = stitchOfficialForests({
      tileIds,
      materials,
      gridBytes,
      erase,
      layout: materials,
      engineInterior: true,
      clearingNoise: () => 0
    });
    let engine = 0;
    const cutTrees: string[] = [];
    for (const i of erasedForest) {
      if (clearingMask[i] !== 1) continue;
      engine += 1;
      expect(tileRemap[i]).toBe(-1);
      const x = i % W;
      const y = Math.floor(i / W);
      for (let k = 0; k < 9; k++) {
        const n = (y + Math.floor(k / 3) - 1) * W + x + (k % 3) - 1;
        const drawn = erase[n] === 1 ? tileRemap[n]! : n;
        if (drawn >= 0 && DENSE_FOREST_TILES.has(tileIds[drawn]!)) cutTrees.push(`${x},${y}`);
      }
    }
    expect(cutTrees, `dense tiles next to engine tiles: ${cutTrees.slice(0, 8).join(' ')}`).toEqual(
      []
    );
    // Sides: FireRed never draws a dense tile beside plain grass (it uses side edge pieces).
    const openSides: string[] = [];
    for (const i of erasedForest) {
      if (tileRemap[i]! < 0 || !DENSE_FOREST_TILES.has(tileIds[tileRemap[i]!]!)) continue;
      for (const n of [i - 1, i + 1]) {
        const drawn = erase[n] === 1 ? tileRemap[n]! : n;
        if (drawn >= 0 && tileIds[drawn] === PLAIN_GRASS_TILE)
          openSides.push(`${i % W},${Math.floor(i / W)}`);
      }
    }
    expect(openSides, `dense tiles beside plain grass: ${openSides.slice(0, 8).join(' ')}`).toEqual(
      []
    );
    const kept = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
    for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) kept[i] = erase[i] === 1 ? 0 : 1;
    const seamDist = computeGridChebyshevDistance(
      kept,
      W,
      OFFICIAL_KANTO_TOTAL_TILES / W,
      ENGINE_ONLY_SEAM_DEPTH_TILES
    );
    const deep = erasedForest.filter((i) => seamDist[i]! >= ENGINE_ONLY_SEAM_DEPTH_TILES);
    expect(deep.length).toBeGreaterThan(0);
    expect(deep.every((i) => clearingMask[i] === 1)).toBe(true);
    expect(engine).toBeGreaterThan(0);
  });

  it('fails loudly on truncated world layers', () => {
    expect(() =>
      stitchOfficialForests({
        tileIds,
        materials: materials.subarray(1),
        gridBytes,
        erase,
        layout: materials,
        clearingNoise: () => 0
      })
    ).toThrow(/world layers/);
  });
});
