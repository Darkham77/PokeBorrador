/**
 * test_aventura/tests/map/officialKantoTerraceLevels.test.ts
 *
 * TIER 1 TESTS FOR THE FIRERED TERRACE LEVEL READING
 *
 * Validates that `readOfficialTerraceLevels` reads the floor of every FireRed mountain tile from
 * the raster's own cliff pieces: consistent levels, closed nested terraces, and the same floor on
 * both sides of the Indigo Plateau staircase.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_TILE_MATERIAL_CODES
} from '../../data/map/officialKantoTileSemantics.ts';
import {
  TERRACE_LEVEL_NONE,
  readOfficialTerraceLevels
} from '../../logic/map/officialKantoTerraceLevels.ts';

const DATA_DIR = 'test_aventura/data/map/official_kanto';
const W = OFFICIAL_KANTO_GRID_WIDTH;
const H = OFFICIAL_KANTO_GRID_HEIGHT;
/** Plain plateau floor tile of the FireRed raster. */
const PLAIN_FLOOR_TILE = 7 as const;
/** Art ambiguities tolerated in the whole map (one double wall end near Mt. Moon). */
const MAX_LEVEL_CONTRADICTIONS = 1 as const;
/** Columns right beside the Indigo Plateau staircase, and the rows its three terraces span. */
const LEAGUE_WEST_COLUMN = 8 as const;
const LEAGUE_EAST_COLUMN = 14 as const;
const LEAGUE_TERRACE_ROWS = { from: 24, to: 29 } as const;
/** Innermost terrace of the nested massif north of Cerulean. */
const NESTED_SUMMIT_TILE = { x: 161, y: 27, level: 8 } as const;

const materials = new Uint8Array(
  readFileSync(resolve(process.cwd(), DATA_DIR, 'kanto_official_material.bin'))
);
const tileBytes = readFileSync(resolve(process.cwd(), DATA_DIR, 'kanto_official_tile_ids.bin'));
const tileIds = new Uint16Array(
  tileBytes.buffer,
  tileBytes.byteOffset,
  tileBytes.byteLength / Uint16Array.BYTES_PER_ELEMENT
);
const reading = readOfficialTerraceLevels({ tileIds, materials });
const levelAt = (x: number, y: number): number => reading.levels[y * W + x]!;

describe('FireRed terrace level reading', () => {
  it('gives a level to mountain tiles only, with almost no contradiction between cliff pieces', () => {
    for (let i = 0; i < materials.length; i++) {
      if (materials[i] === OFFICIAL_TILE_MATERIAL_CODES.mountain) continue;
      expect(reading.levels[i]).toBe(TERRACE_LEVEL_NONE);
    }
    expect(reading.contradictions).toBeLessThanOrEqual(MAX_LEVEL_CONTRADICTIONS);
  });

  it('keeps two plain floor tiles side by side on the same floor', () => {
    for (let y = 0; y < H - 1; y++) {
      for (let x = 0; x < W - 1; x++) {
        const idx = y * W + x;
        if (tileIds[idx] !== PLAIN_FLOOR_TILE) continue;
        if (materials[idx] !== OFFICIAL_TILE_MATERIAL_CODES.mountain) continue;
        for (const n of [idx + 1, idx + W]) {
          if (tileIds[n] !== PLAIN_FLOOR_TILE) continue;
          if (materials[n] !== OFFICIAL_TILE_MATERIAL_CODES.mountain) continue;
          expect(reading.levels[n], `floor step at (${x},${y})`).toBe(reading.levels[idx]);
        }
      }
    }
  });

  it('reads the same three terraces on both sides of the Indigo Plateau staircase', () => {
    const floors = new Set<number>();
    for (let y = LEAGUE_TERRACE_ROWS.from; y <= LEAGUE_TERRACE_ROWS.to; y++) {
      expect(levelAt(LEAGUE_WEST_COLUMN, y), `row ${y}`).toBe(levelAt(LEAGUE_EAST_COLUMN, y));
      floors.add(levelAt(LEAGUE_WEST_COLUMN, y));
    }
    expect([...floors].sort()).toEqual([1, 2, 3]);
  });

  it('counts every nested terrace up to the summit', () => {
    expect(levelAt(NESTED_SUMMIT_TILE.x, NESTED_SUMMIT_TILE.y)).toBe(NESTED_SUMMIT_TILE.level);
  });
});
