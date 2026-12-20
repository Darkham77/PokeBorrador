/**
 * test_aventura/tests/map/officialKantoOceanBackdrop.test.ts
 *
 * TIER 1 & TIER 2 TESTS FOR THE OFFICIAL KANTO ORGANIC OCEAN BACKDROP
 *
 * Validates:
 *   1. The organic filler synthesizes a padded visual backdrop (`OFFICIAL_KANTO_OCEAN_MARGIN_TILES`
 *      around the 410x400 world): the land continues past the frame into a natural coast, and the
 *      outer ring is always deep water.
 *   2. Stitching: only filler far from play is repainted, never cutting an official cliff,
 *      with the plateau kept at the original level across the seam; world layers keep their contract.
 *   3. Material fidelity: erased mountain masses become multi-tier terraced mountains.
 *   4. `ChunkedMapViewportEngine` paints the backdrop beneath the official layer (visible past the
 *      world origin) without the official layer clearing it.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_TILE_MATERIAL_CODES,
  OFFICIAL_RASTER_TILE_KEY_PREFIX,
  OFFICIAL_TILE_SEMANTIC_CODES
} from '../../data/map/officialKantoTileSemantics.ts';
import { ChunkedMapViewportEngine } from '../../logic/map/canvasChunkedViewport.ts';
import { collectStandingDepthEntities } from '../../logic/map/canvasDepthEntityCollector.ts';
import { clearMipSpriteCache, getImageCache } from '../../logic/map/canvasImageLoader.ts';
import {
  OFFICIAL_KANTO_OCEAN_MARGIN_TILES,
  synthesizeOfficialKantoOrganicFiller
} from '../../logic/map/officialKantoOrganicFiller.ts';
import {
  STITCH_KEEP_BAND_TILES,
  computeGridChebyshevDistance
} from '../../logic/map/officialKantoStitchMask.ts';
import { readOfficialTerraceLevels } from '../../logic/map/officialKantoTerraceLevels.ts';
import { compileOfficialKantoWorld } from '../../logic/map/officialRasterWorldCompiler.ts';

const GRID_BIN_PATH = resolve(
  process.cwd(),
  'test_aventura/data/map/official_kanto/kanto_official_grid.bin'
);
const MATERIAL_BIN_PATH = resolve(
  process.cwd(),
  'test_aventura/data/map/official_kanto/kanto_official_material.bin'
);
const TILE_IDS_BIN_PATH = resolve(
  process.cwd(),
  'test_aventura/data/map/official_kanto/kanto_official_tile_ids.bin'
);
const readTileIds = (): Uint16Array => {
  const bytes = readFileSync(TILE_IDS_BIN_PATH);
  return new Uint16Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.length / Uint16Array.BYTES_PER_ELEMENT
  );
};
/** Interior tiles at least this far from the world frame are untouched by coast synthesis. */
const INTERIOR_FRAME_DIST = 40 as const;
/**
 * The regenerated filler mixes landscapes: neither all mountain nor all lowland. Wall
 * rectification trims stair-stepped edges, so the floor leaves room below the ~20% it lands on.
 */
const MIN_REGENERATED_MOUNTAIN_SHARE = 0.15 as const;
const MAX_REGENERATED_MOUNTAIN_SHARE = 0.8 as const;
/**
 * Kept mountain seam tiles are always plain plateau (no official cliff is ever cut). Forest edges
 * and shores are continued piece by piece, so most (not all) of the other seam tiles are plain.
 */
const MIN_SEAM_FILL_SHARE = 0.9 as const;
const TOP_TERRACE_TIER = 3 as const;
/** Bottom sprite rows of every tree: its base and ground shadow. */
const TREE_TRUNK_ROWS = 2 as const;
/** Sprite sizes in tiles (width, height) of the filler tree prefabs. */
const TREE_SPRITE_SIZES: ReadonlyMap<string, readonly [number, number]> = new Map([
  ['poke_tree_oak_clean.png', [3, 4]],
  ['poke_tree_oak_yellow.png', [3, 4]],
  ['poke_tree_pine_small.png', [2, 3]],
  ['poke_tree_sapling.png', [1, 1]]
]);
/** Boulders keep more than this Chebyshev distance from each other (no rows of rocks). */
const MIN_BOULDER_GAP_TILES = 5 as const;
/** Continent Studio's maritime cordon rock (a water prop, not a land boulder). */
const SEA_ROCK_PREFAB = 'poke_water_rocks_calm.png' as const;
/** Engine plateau may touch water only this close to a kept official mountain (the seam). */
/** Floor band (tiles) every engine terrace keeps from the next drop. */
const TERRACE_FLOOR_TILES = 3;
/** FireRed's dense forest pattern (2x2 lattice block). */
const DENSE_FOREST_TILES: ReadonlySet<number> = new Set([0, 1, 18, 19]);
const SEAM_PLATEAU_TILES = 2 as const;
/** Share of the ocean margin the continued land covers (west, north and east shores). */
const MIN_MARGIN_LAND_SHARE = 0.1 as const;
const MAX_MARGIN_LAND_SHARE = 0.6 as const;
const SUMMIT_RUBBLE_FILES: ReadonlySet<string> = new Set([
  'poke_rock_boulder.png',
  'poke_cave_rubble_stones.png'
]);
/** Known official tiles: Mt. Moon mountain fill, NW forest canopy, NE open ocean. */
const SAMPLE_MOUNTAIN_TILE = { x: 31, y: 0 } as const;
const SAMPLE_FOREST_TILE = { x: 0, y: 0 } as const;
const SAMPLE_OCEAN_TILE = { x: 397, y: 0 } as const;
/** World tile inside the Indigo Plateau forest, used to walk west and north out of the frame. */
const INDIGO_PLATEAU_FRAME_TILE = { x: 10, y: 10 } as const;
/** First tier above the base plateau. */
const UPPER_TERRACE_TIER = 2 as const;
/** Highest tier the mountain engine draws. */
const MAX_ENGINE_TIER = 4 as const;
/** Engine tiles this close to a kept FireRed terrace follow its floor instead of the floor band. */
const PINNED_TERRACE_REACH_TILES = 8 as const;
const CARDINAL_NEIGHBORS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
];
const W = OFFICIAL_KANTO_GRID_WIDTH;
const H = OFFICIAL_KANTO_GRID_HEIGHT;
const M = OFFICIAL_KANTO_OCEAN_MARGIN_TILES;
const OUTER_OCEAN_RING_TILES = 4 as const;
const RGBA_BYTES_PER_TILE = 4 as const;
const OFFICIAL_IMAGE_TILE_PX = 16 as const;
const REGIONAL_TEST_ZOOM = 0.25 as const;
const WORLD_ORIGIN_SCREEN_X = 400 as const;
const WORLD_ORIGIN_SCREEN_Y = 300 as const;
const MAX_TEST_FRAMES = 40 as const;

const gridBytes = new Uint8Array(readFileSync(GRID_BIN_PATH));
const materialBytes = new Uint8Array(readFileSync(MATERIAL_BIN_PATH));
const tileIds = readTileIds();
const rasterLayers = { gridBytes, materialBytes, tileIds };
const filler = synthesizeOfficialKantoOrganicFiller(rasterLayers);

function isInteriorWorldTile(x: number, y: number): boolean {
  return Math.min(x, y, W - 1 - x, H - 1 - y) >= INTERIOR_FRAME_DIST;
}

/** Regenerated interior tiles (not covered by the preserved raster). */
function collectInteriorFillerTiles(): number[] {
  const out: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = y * W + x;
      if (isInteriorWorldTile(x, y) && filler.preservationMask[idx] === 0) out.push(idx);
    }
  }
  return out;
}

describe('Official Kanto material layer', () => {
  it('classifies every official tile and recognizes mountain, forest and ocean samples', () => {
    expect(materialBytes).toHaveLength(OFFICIAL_KANTO_TOTAL_TILES);
    const maxCode = Math.max(...Object.values(OFFICIAL_TILE_MATERIAL_CODES));
    for (const code of materialBytes) expect(code).toBeLessThanOrEqual(maxCode);
    const at = ({ x, y }: { readonly x: number; readonly y: number }): number =>
      materialBytes[y * W + x]!;
    expect(at(SAMPLE_MOUNTAIN_TILE)).toBe(OFFICIAL_TILE_MATERIAL_CODES.mountain);
    expect(at(SAMPLE_FOREST_TILE)).toBe(OFFICIAL_TILE_MATERIAL_CODES.forest);
    expect(at(SAMPLE_OCEAN_TILE)).toBe(OFFICIAL_TILE_MATERIAL_CODES.water);
  });

  it('rejects a filler request with a missing or truncated material layer', () => {
    expect(() =>
      synthesizeOfficialKantoOrganicFiller({
        gridBytes,
        tileIds,
        materialBytes: new Uint8Array(10)
      })
    ).toThrow(/material layer/);
  });
});

describe('Official Kanto organic filler material fidelity', () => {
  it('regrows the filler as a mix of terraced mountains and FireRed forest or meadow', () => {
    const fillerTiles = collectInteriorFillerTiles();
    expect(fillerTiles.length).toBeGreaterThan(0);
    const heightmap = filler.backdrop.continent.heightmap;
    let mountain = 0;
    let topTier = 0;
    let officialForest = 0;
    for (const idx of fillerTiles) {
      const elev = heightmap[Math.floor(idx / W) + M]![(idx % W) + M]!;
      if (elev > 0) mountain += 1;
      if (elev >= TOP_TERRACE_TIER) topTier += 1;
      if (filler.backdrop.rasterTileRemap[idx]! >= 0) officialForest += 1;
    }
    const share = mountain / fillerTiles.length;
    expect(share).toBeGreaterThanOrEqual(MIN_REGENERATED_MOUNTAIN_SHARE);
    expect(share).toBeLessThanOrEqual(MAX_REGENERATED_MOUNTAIN_SHARE);
    expect(topTier).toBeGreaterThan(0);
    expect(officialForest).toBeGreaterThan(0);
  });

  it('regenerates only filler far from play, never cutting an official cliff', () => {
    const remap = filler.backdrop.rasterTileRemap;
    const { mountain, forest, grass, water } = OFFICIAL_TILE_MATERIAL_CODES;
    const fillTiles = new Map<number, ReadonlySet<number>>([
      [mountain, new Set(topTiles(mountain, 1))],
      [forest, new Set(topTiles(forest, 4))],
      [grass, new Set(topTiles(grass, 4))],
      [water, new Set(topTiles(water, 1))]
    ]);
    const playable = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
    for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
      const code = gridBytes[i]!;
      const solid =
        code === OFFICIAL_TILE_SEMANTIC_CODES.solid ||
        code === OFFICIAL_TILE_SEMANTIC_CODES.deep_water;
      playable[i] = solid ? 0 : 1;
    }
    const playDist = computeGridChebyshevDistance(playable, W, H, STITCH_KEEP_BAND_TILES);
    let seamContacts = 0;
    let fillContacts = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        if (filler.preservationMask[idx] === 1) {
          expect(remap[idx], `kept tile (${x},${y})`).toBe(idx);
          continue;
        }
        expect(fillTiles.has(materialBytes[idx]!), `erased material at (${x},${y})`).toBe(true);
        expect(gridBytes[idx], `erased surfable water at (${x},${y})`).not.toBe(
          OFFICIAL_TILE_SEMANTIC_CODES.water
        );
        expect(playDist[idx], `erased tile near play (${x},${y})`).toBeGreaterThanOrEqual(
          STITCH_KEEP_BAND_TILES
        );
        for (const n of [idx - 1, idx + 1, idx - W, idx + W]) {
          if (filler.preservationMask[n] !== 1) continue;
          seamContacts += 1;
          const plain = fillTiles.get(materialBytes[n]!)?.has(tileIds[n]!) === true;
          if (plain) fillContacts += 1;
          if (materialBytes[n] === mountain) {
            expect(plain, `cut official cliff at (${n % W},${Math.floor(n / W)})`).toBe(true);
          }
        }
      }
    }
    expect(seamContacts).toBeGreaterThan(0);
    expect(fillContacts / seamContacts).toBeGreaterThanOrEqual(MIN_SEAM_FILL_SHARE);
  });
});

describe('Official Kanto organic ocean backdrop synthesis', () => {
  it('pads the visual backdrop with an open-ocean margin whose outer ring is always deep water', () => {
    const { backdrop } = filler;
    expect(M).toBeGreaterThan(OUTER_OCEAN_RING_TILES);
    expect(backdrop.originOffsetTiles).toBe(M);
    expect(backdrop.continent.width).toBe(W + 2 * M);
    expect(backdrop.continent.height).toBe(H + 2 * M);
    expect(backdrop.previewBuffer.byteLength).toBe(
      backdrop.continent.width * backdrop.continent.height * RGBA_BYTES_PER_TILE
    );

    const bw = backdrop.continent.width;
    const bh = backdrop.continent.height;
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const edge = Math.min(x, y, bw - 1 - x, bh - 1 - y);
        if (edge < OUTER_OCEAN_RING_TILES) {
          expect(backdrop.continent.terrainMatrix[y]![x], `outer ring (${x},${y})`).toBe(
            'water_deep'
          );
        }
      }
    }

    for (const tree of backdrop.trees) {
      expect(tree.x >= 0 && tree.y >= 0 && tree.x < bw && tree.y < bh).toBe(true);
    }
  });

  it('continues the land past the world frame into a natural coast', () => {
    const terrain = filler.backdrop.continent.terrainMatrix;
    const heightmap = filler.backdrop.continent.heightmap;
    let marginTiles = 0;
    let marginLand = 0;
    let marginMountain = 0;
    for (let y = 0; y < H + 2 * M; y++) {
      for (let x = 0; x < W + 2 * M; x++) {
        const inWorld = x >= M && y >= M && x < W + M && y < H + M;
        if (inWorld) continue;
        marginTiles += 1;
        if (!String(terrain[y]![x]).startsWith('water')) marginLand += 1;
        if (heightmap[y]![x]! > 0) marginMountain += 1;
      }
    }
    // The outline leaves the map rectangle (land reaches into the margin) but never fills it.
    expect(marginLand / marginTiles).toBeGreaterThan(MIN_MARGIN_LAND_SHARE);
    expect(marginLand / marginTiles).toBeLessThan(MAX_MARGIN_LAND_SHARE);
    expect(marginMountain).toBeGreaterThan(0);
  });

  it('continues every kept FireRed terrace at its own floor across the seam and the frame', () => {
    const heightmap = filler.backdrop.continent.heightmap;
    const levels = readOfficialTerraceLevels({ tileIds, materials: materialBytes }).levels;
    const remap = filler.backdrop.rasterTileRemap;
    let contacts = 0;
    let upperFloorContacts = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        if (remap[idx] !== idx) continue;
        if (materialBytes[idx] !== OFFICIAL_TILE_MATERIAL_CODES.mountain) continue;
        const floor = Math.min(MAX_ENGINE_TIER, Math.max(1, levels[idx]!));
        for (const [dx, dy] of CARDINAL_NEIGHBORS) {
          const nx = x + dx;
          const ny = y + dy;
          const inside = nx >= 0 && ny >= 0 && nx < W && ny < H;
          if (inside && remap[ny * W + nx] === ny * W + nx) continue;
          const engine = heightmap[ny + M]![nx + M]!;
          if (engine === 0) continue;
          // The engine mountain touching a kept terrace stands on that terrace's floor: a
          // mismatch here is a terrace edge that neither FireRed nor the engine draws.
          expect(engine, `floor across the seam at (${x},${y})`).toBe(floor);
          contacts += 1;
          if (floor >= 2) upperFloorContacts += 1;
        }
      }
    }
    expect(contacts).toBeGreaterThan(0);
    expect(upperFloorContacts).toBeGreaterThan(0);
  });

  it('hides procedural summit boulders on the FireRed-faithful backdrop plateaus', () => {
    const continent = filler.backdrop.continent;
    const emptyGrid = continent.heightmap.map((row) => row.map(() => false));
    const collect = (summitRubble?: boolean): number =>
      collectStandingDepthEntities({
        continent,
        pois: [],
        buildingFootprintMask: emptyGrid,
        unifiedPathGrid: emptyGrid,
        bridgeGrid: emptyGrid,
        wilderness: null,
        options: summitRubble === undefined ? {} : { summitRubble }
      }).filter((e) => SUMMIT_RUBBLE_FILES.has(e.file)).length;
    expect(collect()).toBeGreaterThan(0);
    expect(collect(false)).toBe(0);
  });

  it('keeps world-space filler layers inside the 410x400 world contract', () => {
    expect(filler.preservationMask).toHaveLength(OFFICIAL_KANTO_TOTAL_TILES);
    expect(filler.rawPreviewBuffer.byteLength).toBe(
      OFFICIAL_KANTO_TOTAL_TILES * RGBA_BYTES_PER_TILE
    );
    for (const tree of filler.fillerTrees) {
      expect(tree.x >= 0 && tree.y >= 0 && tree.x < W && tree.y < H).toBe(true);
    }
    for (const prop of filler.fillerProps) {
      expect(prop.x >= 0 && prop.y >= 0 && prop.x < W && prop.y < H).toBe(true);
    }
  });
});

function topTiles(material: number, count: number): number[] {
  const counts = new Map<number, number>();
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (materialBytes[i] !== material) continue;
    counts.set(tileIds[i]!, (counts.get(tileIds[i]!) ?? 0) + 1);
  }
  return [...counts]
    .sort((p, q) => q[1] - p[1])
    .slice(0, count)
    .map(([tile]) => tile);
}

interface MockCtx {
  imageSmoothingEnabled: boolean;
  imageSmoothingQuality: string;
  fillStyle: string;
  readonly drawImageCalls: (readonly unknown[])[];
  readonly fillRectCalls: (readonly [number, number, number, number])[];
  setTransform: () => void;
  drawImage: (...args: unknown[]) => void;
  fillRect: (x: number, y: number, w: number, h: number) => void;
  putImageData: () => void;
}

interface MockCanvas {
  width: number;
  height: number;
  readonly __ctx: MockCtx;
  getContext: (kind: string) => MockCtx | null;
}

function createMockCanvas(width = 0, height = 0): MockCanvas {
  const drawImageCalls: (readonly unknown[])[] = [];
  const fillRectCalls: (readonly [number, number, number, number])[] = [];
  const ctx: MockCtx = {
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
  return { width, height, __ctx: ctx, getContext: (kind) => (kind === '2d' ? ctx : null) };
}

describe('Official Kanto organic filler placement rules (nothing overlaps)', () => {
  const bw = W + 2 * M;
  const { trees, props } = filler.backdrop;
  const terrain = filler.backdrop.continent.terrainMatrix;
  const isWater = (x: number, y: number): boolean => String(terrain[y]?.[x]).startsWith('water');
  /** Rows the renderer draws a tree on: `height - 2` canopy rows above its stored trunk row. */
  const drawnRows = (t: { readonly y: number; readonly height: number }): number[] => {
    const top = t.y - (t.height - TREE_TRUNK_ROWS);
    return Array.from({ length: t.height }, (_, k) => top + k);
  };

  it('reserves every tree at its real sprite size', () => {
    for (const t of trees) {
      const size = TREE_SPRITE_SIZES.get(t.prefabFile);
      expect(size, `unknown tree sprite ${t.prefabFile}`).toBeDefined();
      expect([t.width, t.height], `${t.prefabFile} at (${t.x},${t.y})`).toEqual(size);
    }
  });

  it('never overlaps tree bases, nor hides a base under another species canopy', () => {
    const base = new Map<number, string>();
    for (const t of trees) {
      if (t.height < TREE_TRUNK_ROWS) continue;
      for (const y of [t.y, t.y + 1]) {
        for (let x = t.x; x < t.x + t.width; x++) {
          expect(base.has(y * bw + x), `overlapping tree bases at (${x - M},${y - M})`).toBe(false);
          base.set(y * bw + x, t.prefabFile);
        }
      }
    }
    for (const t of trees) {
      for (const y of drawnRows(t).filter((row) => row < t.y)) {
        for (let x = t.x; x < t.x + t.width; x++) {
          const other = base.get(y * bw + x);
          if (other === undefined) continue;
          expect(other, `${t.prefabFile} canopy over a base at (${x - M},${y - M})`).toBe(
            t.prefabFile
          );
        }
      }
    }
  });

  it('draws no tree over official tiles or playable ground', () => {
    for (const t of trees) {
      for (const y of drawnRows(t)) {
        for (let x = t.x; x < t.x + t.width; x++) {
          const wx = x - M;
          const wy = y - M;
          if (wx < 0 || wy < 0 || wx >= W || wy >= H) continue;
          const i = wy * W + wx;
          expect(filler.backdrop.rasterTileRemap[i], `tree over official tile (${wx},${wy})`).toBe(
            -1
          );
          const code = gridBytes[i]!;
          expect(
            code === OFFICIAL_TILE_SEMANTIC_CODES.solid ||
              code === OFFICIAL_TILE_SEMANTIC_CODES.deep_water,
            `tree over playable tile (${wx},${wy})`
          ).toBe(true);
        }
      }
    }
  });

  it('rings the engine coast with Continent Studio sea rocks standing in engine water', () => {
    const seaRocks = props.filter((p) => p.prefabFile === SEA_ROCK_PREFAB);
    expect(seaRocks.length).toBeGreaterThan(100);
    for (const rock of seaRocks) {
      expect(isWater(rock.x, rock.y), `sea rock on land (${rock.x - M},${rock.y - M})`).toBe(true);
      const wx = rock.x - M;
      const wy = rock.y - M;
      const inWorld = wx >= 0 && wy >= 0 && wx < 410 && wy < 400;
      const onFireRedTile = inWorld && filler.backdrop.rasterTileRemap[wy * 410 + wx]! >= 0;
      expect(onFireRedTile, `sea rock over a FireRed tile (${wx},${wy})`).toBe(false);
    }
  });

  it('keeps props off trees, boulders apart and off the waterline', () => {
    const drawn = new Set<number>();
    for (const t of trees) {
      if (t.height < TREE_TRUNK_ROWS) continue;
      for (const y of drawnRows(t)) for (let x = t.x; x < t.x + t.width; x++) drawn.add(y * bw + x);
    }
    const boulders = props.filter((p) => p.type === 'boulder' && p.prefabFile !== SEA_ROCK_PREFAB);
    for (const p of props) {
      expect(drawn.has(p.y * bw + p.x), `${p.type} under a tree at (${p.x - M},${p.y - M})`).toBe(
        false
      );
    }
    for (const b of boulders) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          expect(
            isWater(b.x + dx, b.y + dy),
            `boulder on the waterline (${b.x - M},${b.y - M})`
          ).toBe(false);
        }
      }
    }
    for (let i = 0; i < boulders.length; i++) {
      for (let j = i + 1; j < boulders.length; j++) {
        const gap = Math.max(
          Math.abs(boulders[i]!.x - boulders[j]!.x),
          Math.abs(boulders[i]!.y - boulders[j]!.y)
        );
        expect(
          gap,
          `boulders too close at (${boulders[i]!.x - M},${boulders[i]!.y - M})`
        ).toBeGreaterThan(MIN_BOULDER_GAP_TILES);
      }
    }
  });

  it('never raises an engine cliff straight out of the water', () => {
    const heightmap = filler.backdrop.continent.heightmap;
    const keptMountainNear = (x: number, y: number): boolean => {
      for (let dy = -SEAM_PLATEAU_TILES; dy <= SEAM_PLATEAU_TILES; dy++) {
        for (let dx = -SEAM_PLATEAU_TILES; dx <= SEAM_PLATEAU_TILES; dx++) {
          const wx = x + dx - M;
          const wy = y + dy - M;
          if (wx < 0 || wy < 0 || wx >= W || wy >= H) continue;
          const i = wy * W + wx;
          if (
            filler.preservationMask[i] === 1 &&
            materialBytes[i] === OFFICIAL_TILE_MATERIAL_CODES.mountain
          ) {
            return true;
          }
        }
      }
      return false;
    };
    for (let y = 1; y < H + 2 * M - 1; y++) {
      for (let x = 1; x < bw - 1; x++) {
        if (heightmap[y]![x]! <= 0) continue;
        const wx = x - M;
        const wy = y - M;
        const inWorld = wx >= 0 && wy >= 0 && wx < W && wy < H;
        if (inWorld && filler.preservationMask[wy * W + wx] === 1) continue;
        const wet =
          isWater(x - 1, y) || isWater(x + 1, y) || isWater(x, y - 1) || isWater(x, y + 1);
        if (!wet) continue;
        // Only a continued official plateau may meet the water (FireRed drew it that way).
        expect(keptMountainNear(x, y), `engine cliff in the water at (${wx},${wy})`).toBe(true);
      }
    }
  });

  it('keeps the beach terrain under drawn FireRed land as grass, so sand joints round', () => {
    const remap = filler.backdrop.rasterTileRemap;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const src = remap[y * W + x]!;
        if (src < 0 || materialBytes[src] === OFFICIAL_TILE_MATERIAL_CODES.water) continue;
        expect(terrain[y + M]![x + M], `sand under FireRed land at (${x},${y})`).not.toBe('sand');
      }
    }
  });

  it('never leaves a sand tile with grass and water on its sides (no rounded piece exists)', () => {
    const heightmap = filler.backdrop.continent.heightmap;
    const sides = [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0]
    ] as const;
    for (let y = 1; y < H + 2 * M - 1; y++) {
      for (let x = 1; x < bw - 1; x++) {
        if (terrain[y]![x] !== 'sand') continue;
        const grass = sides.some(
          ([dx, dy]) => terrain[y + dy]![x + dx] === 'grass' && heightmap[y + dy]![x + dx] === 0
        );
        const water = sides.some(([dx, dy]) => isWater(x + dx, y + dy));
        expect(grass && water, `cut sand joint at (${x - M},${y - M})`).toBe(false);
      }
    }
  });

  it('continues the frame forest only over FireRed forest actually drawn at the frame', () => {
    const remap = filler.backdrop.rasterTileRemap;
    for (const p of props) {
      if (!p.prefabFile.startsWith(OFFICIAL_RASTER_TILE_KEY_PREFIX)) continue;
      const wx = Math.min(W - 1, Math.max(0, p.x - M));
      const wy = Math.min(H - 1, Math.max(0, p.y - M));
      const touchesFrame = Math.abs(wx - (p.x - M)) + Math.abs(wy - (p.y - M)) === 1;
      if (!touchesFrame) continue;
      expect(remap[wy * W + wx], `frame piece hanging over a clearing at (${wx},${wy})`).not.toBe(
        -1
      );
    }
  });

  it('continues every FireRed forest wall cut by the world frame into the margin', () => {
    const covered = new Uint8Array(bw * (H + 2 * M));
    for (const t of trees) {
      for (const y of drawnRows(t)) {
        for (let x = t.x; x < t.x + t.width; x++) covered[y * bw + x] = 1;
      }
    }
    for (const p of props) {
      if (p.prefabFile.startsWith(OFFICIAL_RASTER_TILE_KEY_PREFIX)) covered[p.y * bw + p.x] = 1;
    }
    const drawnDense = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      const src = filler.backdrop.rasterTileRemap[y * W + x]!;
      return src >= 0 && DENSE_FOREST_TILES.has(tileIds[src]!);
    };
    // [frame tile, margin tile just outside it, step along the frame]
    const frames: [number, number, number, number, number, number][] = [];
    for (let x = 0; x < W; x++) {
      frames.push([x, 0, x, -1, 1, 0], [x, H - 1, x, H, 1, 0]);
    }
    for (let y = 0; y < H; y++) {
      frames.push([0, y, -1, y, 0, 1], [W - 1, y, W, y, 0, 1]);
    }
    let walls = 0;
    for (const [fx, fy, mx, my, sx, sy] of frames) {
      if (!drawnDense(fx, fy)) continue;
      walls++;
      // The last tile of a wall (its neighbour along the frame is not dense) may end there.
      const wallEnd = !drawnDense(fx - sx, fy - sy) || !drawnDense(fx + sx, fy + sy);
      if (wallEnd) continue;
      expect(covered[(my + M) * bw + mx + M], `forest cut by the frame at (${fx},${fy})`).toBe(1);
    }
    expect(walls).toBeGreaterThan(0);
  });

  it('draws no engine mountain one tile thick and no one-tile knob on an upper terrace', () => {
    const heightmap = filler.backdrop.continent.heightmap;
    const remap = filler.backdrop.rasterTileRemap;
    const isKept = (bx: number, by: number): boolean => {
      const x = bx - M;
      const y = by - M;
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      return remap[y * W + x] === y * W + x;
    };
    for (let y = 1; y < heightmap.length - 1; y++) {
      for (let x = 1; x < bw - 1; x++) {
        const h = heightmap[y]![x]!;
        if (h === 0 || isKept(x, y)) continue;
        const west = heightmap[y]![x - 1]!;
        const east = heightmap[y]![x + 1]!;
        const north = heightmap[y - 1]![x]!;
        const south = heightmap[y + 1]![x]!;
        const where = `(${x - M},${y - M})`;
        // A thread: open ground on both sides (kept FireRed tiles draw their own rock).
        const openRow = west === 0 && east === 0 && !isKept(x - 1, y) && !isKept(x + 1, y);
        const openColumn = north === 0 && south === 0 && !isKept(x, y - 1) && !isKept(x, y + 1);
        expect(openRow || openColumn, `mountain thread at ${where}`).toBe(false);
        if (h < UPPER_TERRACE_TIER) continue;
        expect(west < h && east < h, `terrace knob at ${where}`).toBe(false);
        expect(north < h && south < h, `terrace knob at ${where}`).toBe(false);
      }
    }
  });

  it('closes the Indigo Plateau with its own cliffs past the world frame', () => {
    const heightmap = filler.backdrop.continent.heightmap;
    // The League stands on grass on top of a terrace: west and north of it the margin keeps that
    // floor at the frame and steps down one level at a time to the ground.
    for (const [dx, dy] of [
      [-1, 0],
      [0, -1]
    ] as const) {
      const floors: number[] = [];
      for (let step = 1; step <= M; step++) {
        const x = INDIGO_PLATEAU_FRAME_TILE.x * (dx === 0 ? 1 : 0) + dx * step;
        const y = INDIGO_PLATEAU_FRAME_TILE.y * (dy === 0 ? 1 : 0) + dy * step;
        floors.push(heightmap[y + M]![x + M]!);
      }
      expect(floors[0]).toBeGreaterThanOrEqual(UPPER_TERRACE_TIER + 1);
      expect(floors).toContain(0);
      const ground = floors.indexOf(0);
      for (let i = 1; i <= ground; i++) {
        expect(floors[i - 1]! - floors[i]!, `drop ${i} tiles out`).toBeGreaterThanOrEqual(0);
        expect(floors[i - 1]! - floors[i]!, `drop ${i} tiles out`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('terraces engine mountains Game Freak style: single steps, wide floors, several tiers', () => {
    const heightmap = filler.backdrop.continent.heightmap;
    const remap = filler.backdrop.rasterTileRemap;
    const bh = heightmap.length;
    /** Kept FireRed tile standing on a terrace (rock, or land on top of one): the raster draws it. */
    const isKeptMountain = (bx: number, by: number): boolean => {
      const x = bx - M;
      const y = by - M;
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      const idx = y * W + x;
      return remap[idx] === idx && heightmap[by]![bx]! > 0;
    };
    /** Engine mountain pinned to a FireRed floor (within reach of a kept terrace). */
    const nearKeptMountain = (bx: number, by: number): boolean => {
      for (let dy = -PINNED_TERRACE_REACH_TILES; dy <= PINNED_TERRACE_REACH_TILES; dy++) {
        for (let dx = -PINNED_TERRACE_REACH_TILES; dx <= PINNED_TERRACE_REACH_TILES; dx++) {
          if (isKeptMountain(bx + dx, by + dy)) return true;
        }
      }
      return false;
    };
    const tiers = new Set<number>();
    for (let y = 1; y < bh - 1; y++) {
      for (let x = 1; x < bw - 1; x++) {
        const h = heightmap[y]![x]!;
        if (h < 2 || isKeptMountain(x, y)) continue;
        tiers.add(h);
        const pinned = nearKeptMountain(x, y);
        // Every upper tier sits on the tier below with a visible floor band around it; next to a
        // kept FireRed terrace the band may shrink, but the drop is still one level per tile.
        const band = pinned ? 1 : TERRACE_FLOOR_TILES;
        for (let dy = -band; dy <= band; dy++) {
          for (let dx = -band; dx <= band; dx++) {
            const n = heightmap[y + dy]?.[x + dx];
            if (n === undefined || isKeptMountain(x + dx, y + dy)) continue;
            if (pinned && n === 0) continue;
            expect(n, `cramped terrace at (${x - M},${y - M})`).toBeGreaterThanOrEqual(h - 1);
          }
        }
      }
    }
    expect(Math.max(...tiers)).toBeGreaterThanOrEqual(3);
  });
});

describe('ChunkedMapViewportEngine official ocean backdrop compositing', () => {
  const originalDocument = globalThis.document;

  beforeEach(() => {
    getImageCache().clear();
    clearMipSpriteCache();
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      writable: true,
      value: { createElement: () => createMockCanvas() }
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

  it('paints the ocean backdrop past the world origin and never clears it with the official layer', () => {
    const compiled = compileOfficialKantoWorld(rasterLayers, { fillerMode: 'organic' });
    const organic = compiled.organicFiller!;
    const officialImage = {
      naturalWidth: W * OFFICIAL_IMAGE_TILE_PX,
      naturalHeight: H * OFFICIAL_IMAGE_TILE_PX,
      width: W * OFFICIAL_IMAGE_TILE_PX,
      height: H * OFFICIAL_IMAGE_TILE_PX,
      complete: true
    } as unknown as HTMLImageElement;

    const engine = new ChunkedMapViewportEngine();
    engine.setMapData(
      compiled.result.continent,
      {
        pois: compiled.result.pois,
        pathGrid: compiled.result.routeNetwork.pathGrid,
        bridgeGrid: compiled.result.routeNetwork.bridgeGrid,
        wilderness: compiled.result.wilderness,
        npcs: compiled.result.npcs,
        officialRasterImage: officialImage,
        isOfficialRasterMode: true,
        officialPreservationMask: organic.preservationMask,
        officialBackdrop: organic.backdrop,
        officialFillerTrees: organic.fillerTrees,
        officialFillerProps: organic.fillerProps
      },
      compiled.result.rawBuffer
    );

    const camera = {
      panX: WORLD_ORIGIN_SCREEN_X,
      panY: WORLD_ORIGIN_SCREEN_Y,
      zoom: REGIONAL_TEST_ZOOM,
      viewportWidth: 1200,
      viewportHeight: 900
    };

    let viewport = createMockCanvas(1200, 900);
    let stats = engine.renderViewport(viewport as unknown as HTMLCanvasElement, camera);
    for (let frame = 0; frame < MAX_TEST_FRAMES && stats.pendingChunks > 0; frame++) {
      viewport = createMockCanvas(1200, 900);
      stats = engine.renderViewport(viewport as unknown as HTMLCanvasElement, camera);
    }
    expect(stats.pendingChunks).toBe(0);

    // Exactly one full-viewport clear per frame: the backdrop's. The official layer composites on top.
    expect(viewport.__ctx.fillRectCalls).toHaveLength(1);

    // Backdrop chunks land in the ocean margin, left/above the world origin.
    const marginDraws = viewport.__ctx.drawImageCalls.filter((args) => {
      if (args.length !== 5) return false;
      const dx = args[1] as number;
      const dy = args[2] as number;
      return dx < WORLD_ORIGIN_SCREEN_X || dy < WORLD_ORIGIN_SCREEN_Y;
    });
    expect(marginDraws.length).toBeGreaterThan(0);
  });
});
