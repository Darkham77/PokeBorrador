/**
 * test_aventura/tests/map/officialKantoFillerLayout.test.ts
 *
 * Contract tests for the regenerated filler layout (`synthesizeFillerLayout`):
 *   1. Away from the seam, regenerated mountains are decided per 2x2 block (outlines step at least
 *      two tiles at a time, never one-tile stair steps).
 *   2. Regenerated mountains have no one-block fingers: every mountain block away from the seam
 *      sits inside a 2x2-block mountain square.
 *   3. Kept tiles keep their official material.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_TILE_MATERIAL_CODES
} from '../../data/map/officialKantoTileSemantics.ts';
import { synthesizeFillerLayout } from '../../logic/map/officialKantoFillerLayout.ts';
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
const H = OFFICIAL_KANTO_GRID_HEIGHT;
const { mountain, forest, grass } = OFFICIAL_TILE_MATERIAL_CODES;
const BLOCK = 2;
/** Tiles this close to the kept ring keep the seeded material (seam continuity), not the block grid. */
const SEAM_EXEMPT_TILES = 3;

/** Deterministic smooth noise in [0, 1] (no engine dependency). */
function waveNoise(x: number, y: number): number {
  return 0.5 + 0.25 * Math.sin(x * 0.11 + y * 0.07) + 0.25 * Math.sin(y * 0.13 - x * 0.05);
}

const erase = buildStitchEraseMask({
  gridBytes,
  materials,
  tileIds,
  structureMask: new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES),
  erasableMaterials: new Set([mountain, forest, grass]),
  zone: STITCH_WORLD_ZONE
});
const layout = synthesizeFillerLayout({
  materials,
  erase,
  noise: waveNoise,
  landscapeNoise: (x, y) => waveNoise(y * 0.5, x * 0.5)
});
const kept = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) kept[i] = erase[i] === 1 ? 0 : 1;
const seamDist = computeGridChebyshevDistance(kept, W, H, SEAM_EXEMPT_TILES + 1);

/** Blocks whose four tiles are erased and away from the seam, with their mountain flag. */
function freeBlocks(): Map<number, boolean> {
  const blocks = new Map<number, boolean>();
  for (let by = 0; by + 1 < H; by += BLOCK) {
    for (let bx = 0; bx + 1 < W; bx += BLOCK) {
      let free = true;
      let mountains = 0;
      for (let k = 0; k < BLOCK * BLOCK; k++) {
        const i = (by + Math.floor(k / BLOCK)) * W + bx + (k % BLOCK);
        free &&= erase[i] === 1 && seamDist[i]! > SEAM_EXEMPT_TILES;
        if (layout[i] === mountain) mountains++;
      }
      if (free) blocks.set(by * W + bx, mountains > 0);
    }
  }
  return blocks;
}

describe('officialKantoFillerLayout', () => {
  it('decides regenerated mountains per whole 2x2 block away from the seam', () => {
    let mountainBlocks = 0;
    for (const [block] of freeBlocks()) {
      let mountains = 0;
      for (let k = 0; k < BLOCK * BLOCK; k++) {
        if (layout[block + Math.floor(k / BLOCK) * W + (k % BLOCK)] === mountain) mountains++;
      }
      expect([0, BLOCK * BLOCK], `mixed block at ${block % W},${Math.floor(block / W)}`).toContain(
        mountains
      );
      if (mountains > 0) mountainBlocks++;
    }
    expect(mountainBlocks).toBeGreaterThan(0);
  });

  it('leaves no one-block mountain fingers away from the seam', () => {
    const isMountainBlock = (bx: number, by: number): boolean =>
      bx >= 0 && by >= 0 && bx + 1 < W && by + 1 < H && layout[by * W + bx] === mountain;
    for (const [block, isMountain] of freeBlocks()) {
      if (!isMountain) continue;
      const bx = block % W;
      const by = Math.floor(block / W);
      let inSquare = false;
      for (const [dx, dy] of [
        [0, 0],
        [-BLOCK, 0],
        [0, -BLOCK],
        [-BLOCK, -BLOCK]
      ] as const) {
        inSquare ||=
          isMountainBlock(bx + dx, by + dy) &&
          isMountainBlock(bx + dx + BLOCK, by + dy) &&
          isMountainBlock(bx + dx, by + dy + BLOCK) &&
          isMountainBlock(bx + dx + BLOCK, by + dy + BLOCK);
      }
      expect(inSquare, `mountain finger at ${bx},${by}`).toBe(true);
    }
  });

  it('keeps the official material on kept tiles', () => {
    for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
      if (erase[i] !== 1) expect(layout[i]).toBe(materials[i]);
      else expect([mountain, forest, grass]).toContain(layout[i]);
    }
  });
});
