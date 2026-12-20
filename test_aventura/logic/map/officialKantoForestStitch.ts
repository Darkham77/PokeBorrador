/**
 * test_aventura/logic/map/officialKantoForestStitch.ts
 *
 * Continues erased FireRed forests tile-exact. FireRed draws forests on a 2x2-tile tree lattice:
 * each lattice block either holds a tree or is open grass, and every tile is a pure function of
 * the 3x3 blocks around it (dense pattern inside, "tree over grass" pieces at the edges). This
 * module learns that function from the official map, lets the engine decide the block layout
 * (dense next to the seam, clearings deeper inside) and paints every forest tile with the exact
 * official piece. Clearing interiors are left to the continent engine (`-1`), which grows its own
 * varied trees there.
 *
 * Pure and deterministic; world space (410x400). Visual only.
 */

import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_TILE_MATERIAL_CODES,
  OFFICIAL_TILE_SEMANTIC_CODES
} from '../../data/map/officialKantoTileSemantics.ts';
import { computeGridChebyshevDistance } from './officialKantoStitchMask.ts';

const GW = OFFICIAL_KANTO_GRID_WIDTH;
const GH = OFFICIAL_KANTO_GRID_HEIGHT;

/** Dense FireRed forest tiles by their offset inside a lattice block: [top-left, top-right, bottom-left, bottom-right]. */
const DENSE_PATTERN_TILES: readonly number[] = [0, 1, 18, 19];
/** Lattice phase is read from the nearest dense tile within this radius. */
const PHASE_SEARCH_RADIUS = 8;
/** Clearings start at least this many tiles away from the original tiles. */
const FOREST_EDGE_BAND_TILES = 6;
const FOREST_CLEARING_THRESHOLD = 0.45;
const NEIGHBOR_3X3_COUNT = 9 as const;
/**
 * Engine-interior mode: official pieces only in the first tree block next to the kept ring (they
 * close the official forest with its own edge pieces); everything deeper is engine-painted.
 */
const ENGINE_HANDOFF_BAND_TILES = 2;
/** Clearings narrower than this many blocks are filled (opening radius, in blocks). */
const CLEARING_MIN_HALF_WIDTH_BLOCKS = 2;
const CLEARING_MIN_AREA_BLOCKS = 25;
const FIX_MAX_PASSES = 32;
const BLOCK_SIZE = 2;

const BlockKind = { Grass: 0, Tree: 1, Other: 2 } as const;
type BlockKind = (typeof BlockKind)[keyof typeof BlockKind];

export interface ForestStitchInput {
  readonly tileIds: Uint16Array;
  readonly materials: Uint8Array;
  readonly gridBytes: Uint8Array;
  /** World-space erase mask from `buildStitchEraseMask`. */
  readonly erase: Uint8Array;
  /** Regenerated material layout (`synthesizeFillerLayout`): forest and grass tiles are drawn here. */
  readonly layout: Uint8Array;
  /** Clearing noise in [0, 1] sampled at a block's top-left world tile. */
  readonly clearingNoise: (x: number, y: number) => number;
  /**
   * When true, the continent engine paints the whole forest interior (its own whole trees) and
   * official pieces only close the kept forests in a thin band; `clearingNoise` is unused.
   */
  readonly engineInterior?: boolean;
}

export interface ForestStitchResult {
  /** Per erased forest tile: official tile index to copy, or `-1` (engine-painted clearing). */
  readonly tileRemap: Int32Array;
  /** 1 on erased forest tiles the engine paints (clearing interiors). */
  readonly clearingMask: Uint8Array;
  /** FireRed's plain grass tile id: pieces of it look exactly like engine-painted lowland. */
  readonly plainGrass: number;
}

/** Lattice phase per tile ((x - px) and (y - py) even at block corners), `-1` when unknown. */
function computePhaseField(tileIds: Uint16Array): Int8Array {
  const phase = new Int8Array(OFFICIAL_KANTO_TOTAL_TILES * 2).fill(-1);
  const seeds = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    const k = DENSE_PATTERN_TILES.indexOf(tileIds[i]!);
    if (k < 0) continue;
    seeds[i] = 1;
    const x = i % GW;
    const y = Math.floor(i / GW);
    phase[i * 2] = (x - (k % 2) + BLOCK_SIZE * GW) % 2;
    phase[i * 2 + 1] = (y - Math.floor(k / 2) + BLOCK_SIZE * GH) % 2;
  }
  // Multi-source BFS propagating the nearest seed's phase (8-neighbour, Chebyshev radius).
  const queue = new Int32Array(OFFICIAL_KANTO_TOTAL_TILES);
  const dist = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES).fill(PHASE_SEARCH_RADIUS + 1);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (seeds[i] === 1) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++]!;
    const next = dist[i]! + 1;
    if (next > PHASE_SEARCH_RADIUS) continue;
    const x = i % GW;
    const y = Math.floor(i / GW);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        const j = ny * GW + nx;
        if (dist[j]! <= next) continue;
        dist[j] = next;
        phase[j * 2] = phase[i * 2]!;
        phase[j * 2 + 1] = phase[i * 2 + 1]!;
        queue[tail++] = j;
      }
    }
  }
  return phase;
}

/**
 * Block kind from its four tiles. Learning reads the official materials; painting passes
 * `regenerated` so erased tiles outside the component read the regenerated layout (a forest the
 * engine turned into mountain is no longer a tree block).
 */
function classifyOriginalBlock(
  input: ForestStitchInput,
  bx: number,
  by: number,
  regenerated = false
): BlockKind {
  let trees = 0;
  let grass = 0;
  for (let k = 0; k < 4; k++) {
    const x = bx + (k % 2);
    const y = by + Math.floor(k / 2);
    if (x < 0 || y < 0 || x >= GW || y >= GH) return BlockKind.Other;
    const i = y * GW + x;
    const m = regenerated && input.erase[i] === 1 ? input.layout[i] : input.materials[i];
    if (m === OFFICIAL_TILE_MATERIAL_CODES.forest) trees++;
    else if (
      m === OFFICIAL_TILE_MATERIAL_CODES.grass &&
      input.gridBytes[i] !== OFFICIAL_TILE_SEMANTIC_CODES.tall_grass
    ) {
      grass++;
    }
  }
  if (trees >= 2) return BlockKind.Tree;
  return grass === 4 ? BlockKind.Grass : BlockKind.Other;
}

/**
 * Plain FireRed grass (most frequent non-encounter grass tile) and the grass decorations: tiles
 * that appear mostly on grass material (flowers, light patches), never on forest material.
 */
function resolveGrassTiles(input: ForestStitchInput): {
  readonly plainGrass: number;
  readonly grassDecorations: ReadonlySet<number>;
} {
  const onGrass = new Map<number, number>();
  const onForest = new Set<number>();
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    const tile = input.tileIds[i]!;
    if (input.materials[i] === OFFICIAL_TILE_MATERIAL_CODES.forest) onForest.add(tile);
    if (input.materials[i] !== OFFICIAL_TILE_MATERIAL_CODES.grass) continue;
    if (input.gridBytes[i] === OFFICIAL_TILE_SEMANTIC_CODES.tall_grass) continue;
    onGrass.set(tile, (onGrass.get(tile) ?? 0) + 1);
  }
  let plainGrass = -1;
  let bestCount = 0;
  for (const [tile, count] of onGrass) {
    if (count > bestCount) {
      plainGrass = tile;
      bestCount = count;
    }
  }
  const grassDecorations = new Set<number>();
  for (const tile of onGrass.keys()) if (!onForest.has(tile)) grassDecorations.add(tile);
  return { plainGrass, grassDecorations };
}

/** Position of the south block in the 3x3 key (row-major, centre = 4). */
const SOUTH_BLOCK_SLOT = 7;
const CENTER_BLOCK_SLOT = 4;
const KEY_BLOCK_SLOTS = 9;
const KEY_RADIX = 3;

/** True for a bottom-row tile whose south block holds a tree (that tree's tip is drawn here). */
function holdsTreeTip(key: number): boolean {
  const offset = Math.floor(key / KEY_RADIX ** KEY_BLOCK_SLOTS);
  const south = Math.floor(key / KEY_RADIX ** (KEY_BLOCK_SLOTS - 1 - SOUTH_BLOCK_SLOT)) % KEY_RADIX;
  return Math.floor(offset / 2) === 1 && south === BlockKind.Tree;
}

/** Key: tile offset inside its block + the 3x3 block kinds around it (row-major). */
function encodeKey(offset: number, kinds: readonly BlockKind[]): number {
  let key = offset;
  for (const kind of kinds) key = key * KEY_RADIX + kind;
  return key;
}

/**
 * Reduced key: the block column on the far side of the tile (right column for a left tile, left
 * column for a right tile) does not reach it, so it is masked with `Other` (never in a full key).
 */
function encodeReducedKey(offset: number, kinds: readonly BlockKind[]): number {
  const farColumn = offset % 2 === 0 ? 2 : 0;
  let key = offset;
  for (let k = 0; k < KEY_BLOCK_SLOTS; k++) {
    key = key * KEY_RADIX + (k % 3 === farColumn ? BlockKind.Other : kinds[k]!);
  }
  return key;
}

interface LearnedForestAutotile {
  readonly tileByKey: ReadonlyMap<number, number>;
  readonly indexByTile: ReadonlyMap<number, number>;
  /** FireRed's plain grass tile (no tree part). */
  readonly plainGrass: number;
}

/** Slot weight per axis: the tile's own block, the near neighbour, the far neighbour. */
const NEAREST_WEIGHT_CENTER = 3;
const NEAREST_WEIGHT_NEAR = 2;
const NEAREST_WEIGHT_FAR = 1;

function slotAxisWeight(index: number, nearIndex: number): number {
  if (index === 1) return NEAREST_WEIGHT_CENTER;
  return index === nearIndex ? NEAREST_WEIGHT_NEAR : NEAREST_WEIGHT_FAR;
}

/**
 * Closest learned piece for an unlearned context: the learned full key of the same tile offset
 * with the lowest weighted count of differing blocks (blocks touching the tile weigh more).
 */
class NearestForestPiece {
  private readonly byOffset: { kinds: number[]; tile: number }[][] = [[], [], [], []];
  private readonly cache = new Map<number, number>();

  public constructor(learned: LearnedForestAutotile) {
    for (const [key, tile] of learned.tileByKey) {
      const kinds: number[] = [];
      let rest = key;
      for (let k = 0; k < KEY_BLOCK_SLOTS; k++) {
        kinds.unshift(rest % KEY_RADIX);
        rest = Math.floor(rest / KEY_RADIX);
      }
      if (kinds.includes(BlockKind.Other)) continue; // reduced keys
      this.byOffset[rest]!.push({ kinds, tile });
    }
  }

  public find(offset: number, rawKinds: readonly BlockKind[]): number | undefined {
    // Non-forest blocks (mountain, water, paths) hold no tree: match them as open grass, so the
    // chosen piece never draws a tree part over them.
    const kinds = rawKinds.map((k) => (k === BlockKind.Other ? BlockKind.Grass : k));
    const key = encodeKey(offset, kinds);
    const cached = this.cache.get(key);
    if (cached !== undefined) return cached;
    const nearCol = offset % 2 === 0 ? 0 : 2;
    const nearRow = Math.floor(offset / 2) === 0 ? 0 : 2;
    let best: number | undefined;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const candidate of this.byOffset[offset]!) {
      let cost = 0;
      for (let k = 0; k < KEY_BLOCK_SLOTS && cost < bestCost; k++) {
        if (candidate.kinds[k] === kinds[k]) continue;
        cost += slotAxisWeight(k % 3, nearCol) * slotAxisWeight(Math.floor(k / 3), nearRow);
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = candidate.tile;
      }
    }
    if (best !== undefined) this.cache.set(key, best);
    return best;
  }
}

/** Learned piece for a context: the full 3x3 key, else the reduced key; `undefined` if neither. */
function lookupLearnedTile(
  learned: LearnedForestAutotile,
  offset: number,
  kinds: readonly BlockKind[]
): number | undefined {
  return (
    learned.tileByKey.get(encodeKey(offset, kinds)) ??
    learned.tileByKey.get(encodeReducedKey(offset, kinds))
  );
}

function learnForestAutotile(input: ForestStitchInput, phase: Int8Array): LearnedForestAutotile {
  const counts = new Map<number, Map<number, number>>();
  const indexByTile = new Map<number, number>();
  const kinds: BlockKind[] = Array.from({ length: NEIGHBOR_3X3_COUNT }, () => BlockKind.Other);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (!indexByTile.has(input.tileIds[i]!)) indexByTile.set(input.tileIds[i]!, i);
    if (phase[i * 2]! < 0) continue;
    const x = i % GW;
    const y = Math.floor(i / GW);
    const ox = (x - phase[i * 2]!) % 2;
    const oy = (y - phase[i * 2 + 1]!) % 2;
    const bx = x - ox;
    const by = y - oy;
    let usable = true;
    let anyTree = false;
    for (let k = 0; k < NEIGHBOR_3X3_COUNT && usable; k++) {
      kinds[k] = classifyOriginalBlock(
        input,
        bx + ((k % 3) - 1) * BLOCK_SIZE,
        by + (Math.floor(k / 3) - 1) * BLOCK_SIZE
      );
      usable = kinds[k] !== BlockKind.Other;
      anyTree ||= kinds[k] === BlockKind.Tree;
    }
    if (!usable || !anyTree) continue;
    for (const key of [encodeKey(oy * 2 + ox, kinds), encodeReducedKey(oy * 2 + ox, kinds)]) {
      let perTile = counts.get(key);
      if (!perTile) {
        perTile = new Map<number, number>();
        counts.set(key, perTile);
      }
      perTile.set(input.tileIds[i]!, (perTile.get(input.tileIds[i]!) ?? 0) + 1);
    }
  }
  const { plainGrass, grassDecorations } = resolveGrassTiles(input);
  const tileByKey = new Map<number, number>();
  for (const [key, perTile] of counts) {
    let best = -1;
    let bestCount = 0;
    for (const [tile, count] of perTile) {
      if (count > bestCount) {
        best = tile;
        bestCount = count;
      }
    }
    // Grass variants, flowers and light patches are incidental: the plain grass (the engine's own
    // grass tile) replaces them. Tree pieces are never replaced: forest-material tiles, and the
    // bottom row above a tree block, where the tip of that tree rises over the grass.
    const replace = grassDecorations.has(best) && !holdsTreeTip(key);
    tileByKey.set(key, replace ? plainGrass : best);
  }
  return { tileByKey, indexByTile, plainGrass };
}

/** Erased forest components (8-connected), each a list of world tile indices. */
function collectForestComponents(input: ForestStitchInput): number[][] {
  const isForest = (i: number): boolean =>
    input.erase[i] === 1 &&
    (input.layout[i] === OFFICIAL_TILE_MATERIAL_CODES.forest ||
      input.layout[i] === OFFICIAL_TILE_MATERIAL_CODES.grass);
  const seen = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  const components: number[][] = [];
  for (let start = 0; start < OFFICIAL_KANTO_TOTAL_TILES; start++) {
    if (!isForest(start) || seen[start] === 1) continue;
    const component: number[] = [];
    const stack = [start];
    seen[start] = 1;
    while (stack.length > 0) {
      const i = stack.pop()!;
      component.push(i);
      const x = i % GW;
      const y = Math.floor(i / GW);
      for (let k = 0; k < NEIGHBOR_3X3_COUNT; k++) {
        const j = (y + Math.floor(k / 3) - 1) * GW + x + (k % 3) - 1;
        if (seen[j] === 1 || !isForest(j)) continue;
        seen[j] = 1;
        stack.push(j);
      }
    }
    components.push(component);
  }
  return components;
}

/** Block grid of one component: blocks are addressed by their top-left world tile. */
class ComponentBlocks {
  /** Synthesized kind per block top-left tile index (only blocks touching the component). */
  public readonly synth = new Map<number, BlockKind>();
  /** Blocks overlapping a regenerated mountain: always open grass (no tree against a cliff). */
  public readonly locked = new Set<number>();
  /** Blocks touching a kept official forest tile: they close that forest, so they stay trees. */
  public readonly anchored = new Set<number>();
  /** Blocks the regenerated layout leaves open (e.g. the grass gap before a mountain): stay grass. */
  public readonly layoutGrass = new Set<number>();

  private readonly px: number;
  private readonly py: number;

  public constructor(px: number, py: number) {
    this.px = px;
    this.py = py;
  }

  public blockOf(i: number): number {
    const x = i % GW;
    const y = Math.floor(i / GW);
    return (y - ((y - this.py + GH) % 2)) * GW + (x - ((x - this.px + GW) % 2));
  }

  public offsetOf(i: number): number {
    const x = i % GW;
    const y = Math.floor(i / GW);
    return ((y - this.py + GH) % 2) * 2 + ((x - this.px + GW) % 2);
  }
}

/**
 * Splits a component by lattice phase. One erased forest can touch official forests drawn on
 * different lattices; each tile takes the phase of the nearest phased tile inside the component
 * (8-neighbour BFS), so every original forest continues on its own lattice.
 */
function splitByPhase(
  component: readonly number[],
  phase: Int8Array
): ReadonlyMap<number, number[]> {
  const inComponent = new Set(component);
  const tilePhase = new Map<number, number>();
  const queue: number[] = [];
  for (const i of component) {
    if (phase[i * 2]! < 0) continue;
    tilePhase.set(i, phase[i * 2 + 1]! * 2 + phase[i * 2]!);
    queue.push(i);
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!;
    const x = i % GW;
    const y = Math.floor(i / GW);
    for (let k = 0; k < NEIGHBOR_3X3_COUNT; k++) {
      const j = (y + Math.floor(k / 3) - 1) * GW + x + (k % 3) - 1;
      if (!inComponent.has(j) || tilePhase.has(j)) continue;
      tilePhase.set(j, tilePhase.get(i)!);
      queue.push(j);
    }
  }
  const groups = new Map<number, number[]>();
  for (const i of component) {
    const p = tilePhase.get(i) ?? 0;
    let group = groups.get(p);
    if (!group) {
      group = [];
      groups.set(p, group);
    }
    group.push(i);
  }
  return groups;
}

function seedComponentBlocks(
  input: ForestStitchInput,
  component: readonly number[],
  blocks: ComponentBlocks,
  seamDist: Uint16Array
): void {
  const band = input.engineInterior ? ENGINE_HANDOFF_BAND_TILES : FOREST_EDGE_BAND_TILES;
  for (const i of component) blocks.synth.set(blocks.blockOf(i), BlockKind.Tree);
  for (const i of component) {
    const x = i % GW;
    const y = Math.floor(i / GW);
    for (let k = 0; k < NEIGHBOR_3X3_COUNT; k++) {
      const n = (y + Math.floor(k / 3) - 1) * GW + x + (k % 3) - 1;
      if (input.erase[n] !== 1 && input.materials[n] === OFFICIAL_TILE_MATERIAL_CODES.forest) {
        blocks.anchored.add(blocks.blockOf(i));
        break;
      }
    }
  }
  for (const block of blocks.synth.keys()) {
    const bx = block % GW;
    const by = Math.floor(block / GW);
    let inside = true;
    for (let k = 0; k < 4 && inside; k++) {
      const t = (by + Math.floor(k / 2)) * GW + bx + (k % 2);
      inside =
        input.erase[t] === 1 &&
        input.layout[t] === OFFICIAL_TILE_MATERIAL_CODES.forest &&
        seamDist[t]! >= band;
    }
    if (!inside) continue;
    if (input.engineInterior || input.clearingNoise(bx, by) > FOREST_CLEARING_THRESHOLD) {
      blocks.synth.set(block, BlockKind.Grass);
    }
  }
}

/** Blocks the layout leaves as grass (fewer than 2 forest tiles) open up; mountain blocks lock. */
function applyLayoutGrass(input: ForestStitchInput, blocks: ComponentBlocks): void {
  for (const block of blocks.synth.keys()) {
    const bx = block % GW;
    const by = Math.floor(block / GW);
    let forest = 0;
    let mountain = false;
    for (let k = 0; k < 4; k++) {
      const t = (by + Math.floor(k / 2)) * GW + bx + (k % 2);
      const m = input.erase[t] === 1 ? input.layout[t] : input.materials[t];
      if (m === OFFICIAL_TILE_MATERIAL_CODES.forest) forest++;
      // No tree against a regenerated cliff or over regenerated water.
      mountain ||=
        m === OFFICIAL_TILE_MATERIAL_CODES.mountain || m === OFFICIAL_TILE_MATERIAL_CODES.water;
    }
    // A block closing a kept official forest stays a tree (the kept tree pieces reach into it),
    // unless it overlaps a regenerated mountain.
    if (forest < 2 && (mountain || !blocks.anchored.has(block))) {
      blocks.synth.set(block, BlockKind.Grass);
      blocks.layoutGrass.add(block);
    }
    if (mountain) blocks.locked.add(block);
  }
}

function neighborBlock(block: number, dx: number, dy: number): number {
  return block + dy * BLOCK_SIZE * GW + dx * BLOCK_SIZE;
}

/**
 * One opening pass (radius 1 block) on the synthesized blocks of `kind`: blocks of that kind not
 * covered by a full 3x3 square of it flip to the other kind. Blocks outside the component count
 * by their original kind, so the kept forest anchors the tree opening.
 */
function openBlocksOfKind(
  input: ForestStitchInput,
  blocks: ComponentBlocks,
  kind: typeof BlockKind.Grass | typeof BlockKind.Tree
): void {
  const other = kind === BlockKind.Grass ? BlockKind.Tree : BlockKind.Grass;
  const is = (b: number): boolean => blockKindAt(input, blocks, b) === kind;
  const covered = new Set<number>();
  for (const [block, k] of blocks.synth) {
    if (k !== kind) continue;
    let full = true;
    for (let dy = -1; dy <= 1 && full; dy++) {
      for (let dx = -1; dx <= 1 && full; dx++) full = is(neighborBlock(block, dx, dy));
    }
    if (!full) continue;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) covered.add(neighborBlock(block, dx, dy));
    }
  }
  for (const [block, k] of blocks.synth) {
    const fixed = kind === BlockKind.Tree ? blocks.anchored : blocks.layoutGrass;
    if (k === kind && !covered.has(block) && !fixed.has(block) && !blocks.locked.has(block)) {
      blocks.synth.set(block, other);
    }
  }
}

/**
 * Engine-interior hand-off: FireRed only draws straight forest edges and clean corners, so the
 * hand-off border is regularized (no one-block notches, stray trees or stair steps) before the
 * pieces are chosen.
 */
function regularizeHandoff(input: ForestStitchInput, blocks: ComponentBlocks): void {
  openBlocksOfKind(input, blocks, BlockKind.Grass);
  openBlocksOfKind(input, blocks, BlockKind.Tree);
}

/** Morphological opening on clearing blocks plus a minimum clearing area. */
function shapeClearings(blocks: ComponentBlocks): void {
  const r = CLEARING_MIN_HALF_WIDTH_BLOCKS;
  const isGrass = (b: number): boolean => blocks.synth.get(b) === BlockKind.Grass;
  const core = new Set<number>();
  for (const [block, kind] of blocks.synth) {
    if (kind !== BlockKind.Grass) continue;
    let full = true;
    for (let dy = -r; dy <= r && full; dy++) {
      for (let dx = -r; dx <= r && full; dx++) full = isGrass(neighborBlock(block, dx, dy));
    }
    if (full) core.add(block);
  }
  const opened = new Set<number>();
  for (const block of core) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) opened.add(neighborBlock(block, dx, dy));
    }
  }
  for (const [block, kind] of blocks.synth) {
    if (kind === BlockKind.Grass && !opened.has(block)) blocks.synth.set(block, BlockKind.Tree);
  }
  const seen = new Set<number>();
  for (const [start, kind] of blocks.synth) {
    if (kind !== BlockKind.Grass || seen.has(start)) continue;
    const region: number[] = [];
    const stack = [start];
    seen.add(start);
    while (stack.length > 0) {
      const b = stack.pop()!;
      region.push(b);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ] as const) {
        const n = neighborBlock(b, dx, dy);
        if (!seen.has(n) && isGrass(n)) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    if (region.length < CLEARING_MIN_AREA_BLOCKS) {
      for (const b of region) blocks.synth.set(b, BlockKind.Tree);
    }
  }
}

function blockKindAt(input: ForestStitchInput, blocks: ComponentBlocks, block: number): BlockKind {
  return (
    blocks.synth.get(block) ??
    classifyOriginalBlock(input, block % GW, Math.floor(block / GW), true)
  );
}

function keyOf(
  input: ForestStitchInput,
  blocks: ComponentBlocks,
  i: number,
  kinds: BlockKind[]
): number {
  const block = blocks.blockOf(i);
  for (let k = 0; k < NEIGHBOR_3X3_COUNT; k++) {
    kinds[k] = blockKindAt(input, blocks, neighborBlock(block, (k % 3) - 1, Math.floor(k / 3) - 1));
  }
  return encodeKey(blocks.offsetOf(i), kinds);
}

/** Fills clearing blocks around every tile whose context FireRed never draws. */
function fixUnlearnedContexts(
  input: ForestStitchInput,
  component: readonly number[],
  blocks: ComponentBlocks,
  learned: LearnedForestAutotile
): void {
  const kinds: BlockKind[] = Array.from({ length: NEIGHBOR_3X3_COUNT }, () => BlockKind.Other);
  for (let pass = 0; pass < FIX_MAX_PASSES; pass++) {
    let changed = 0;
    for (const i of component) {
      const key = keyOf(input, blocks, i, kinds);
      if (kinds.every((k) => k === BlockKind.Grass)) continue;
      if (
        lookupLearnedTile(learned, Math.floor(key / KEY_RADIX ** KEY_BLOCK_SLOTS), kinds) !==
        undefined
      ) {
        continue;
      }
      const block = blocks.blockOf(i);
      for (let k = 0; k < NEIGHBOR_3X3_COUNT; k++) {
        const n = neighborBlock(block, (k % 3) - 1, Math.floor(k / 3) - 1);
        if (blocks.synth.get(n) === BlockKind.Grass && !blocks.locked.has(n)) {
          blocks.synth.set(n, BlockKind.Tree);
          changed++;
        }
      }
    }
    if (changed === 0) return;
  }
}

/** Paints every erased forest tile with the exact FireRed piece for its block context. */
export function stitchOfficialForests(input: ForestStitchInput): ForestStitchResult {
  for (const layer of [input.tileIds, input.materials, input.gridBytes, input.erase]) {
    if (layer.length !== OFFICIAL_KANTO_TOTAL_TILES) {
      throw new Error(
        `[OfficialKantoForestStitch] Expected ${OFFICIAL_KANTO_TOTAL_TILES}-tile world layers, got ${layer.length}`
      );
    }
  }
  const phase = computePhaseField(input.tileIds);
  const learned = learnForestAutotile(input, phase);
  const kept = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) kept[i] = input.erase[i] === 1 ? 0 : 1;
  const seamDist = computeGridChebyshevDistance(kept, GW, GH, FOREST_EDGE_BAND_TILES);

  const tileRemap = new Int32Array(OFFICIAL_KANTO_TOTAL_TILES).fill(-1);
  const clearingMask = new Uint8Array(OFFICIAL_KANTO_TOTAL_TILES);
  const kinds: BlockKind[] = Array.from({ length: NEIGHBOR_3X3_COUNT }, () => BlockKind.Other);
  const nearest = input.engineInterior ? new NearestForestPiece(learned) : undefined;
  const groups = collectForestComponents(input).flatMap((component) => [
    ...splitByPhase(component, phase)
  ]);
  for (const [p, component] of groups) {
    const blocks = new ComponentBlocks(p % 2, Math.floor(p / 2));
    seedComponentBlocks(input, component, blocks, seamDist);
    if (!input.engineInterior) shapeClearings(blocks);
    applyLayoutGrass(input, blocks);
    if (input.engineInterior) {
      // No cascade: unlearned contexts take the closest learned piece instead of growing trees.
      regularizeHandoff(input, blocks);
    } else {
      fixUnlearnedContexts(input, component, blocks, learned);
    }
    for (const i of component) {
      keyOf(input, blocks, i, kinds);
      if (kinds.every((k) => k === BlockKind.Grass)) {
        clearingMask[i] = 1;
        continue;
      }
      // Tiles next to a tree block carry parts of that tree: an unlearned context takes the closest
      // learned piece rather than an engine tile that would cut the tree.
      const learnedTile =
        lookupLearnedTile(learned, blocks.offsetOf(i), kinds) ??
        nearest?.find(blocks.offsetOf(i), kinds);
      if (learnedTile === undefined && kinds[CENTER_BLOCK_SLOT] !== BlockKind.Tree) {
        // Unlearned open ground (next to a regenerated mountain): the engine paints grass.
        clearingMask[i] = 1;
        continue;
      }
      // Unlearned tree contexts (next to non-forest original blocks) keep the dense pattern.
      const tile = learnedTile ?? DENSE_PATTERN_TILES[blocks.offsetOf(i)]!;
      tileRemap[i] = learned.indexByTile.get(tile)!;
    }
  }
  closeDenseSideEdges(tileRemap, input, learned);
  if (input.engineInterior) handPlainGrassToEngine(tileRemap, clearingMask, input, learned);
  return { tileRemap, clearingMask, plainGrass: learned.plainGrass };
}

const SIDE_EDGE_MAX_PASSES = 6;
/** Dense pattern tiles by column: the left half of a 2x2 tree and its right-half partner. */
const DENSE_LEFT_TO_RIGHT: ReadonlyMap<number, number> = new Map([
  [DENSE_PATTERN_TILES[0]!, DENSE_PATTERN_TILES[1]!],
  [DENSE_PATTERN_TILES[2]!, DENSE_PATTERN_TILES[3]!]
]);
const DENSE_RIGHT_TO_LEFT: ReadonlyMap<number, number> = new Map(
  [...DENSE_LEFT_TO_RIGHT].map(([l, r]) => [r, l])
);

/**
 * FireRed's side edge pieces of a dense forest: the piece drawn in place of a right-half tile
 * whose east neighbour is plain grass, and in place of a left-half tile whose west one is.
 */
function learnSideEdges(
  tileIds: Uint16Array,
  plainGrass: number
): { readonly right: ReadonlyMap<number, number>; readonly left: ReadonlyMap<number, number> } {
  const rightCounts = new Map<number, Map<number, number>>();
  const leftCounts = new Map<number, Map<number, number>>();
  const bump = (table: Map<number, Map<number, number>>, key: number, tile: number): void => {
    const row = table.get(key) ?? new Map<number, number>();
    row.set(tile, (row.get(tile) ?? 0) + 1);
    table.set(key, row);
  };
  for (let y = 0; y < GH; y++) {
    for (let x = 1; x < GW - 1; x++) {
      const i = y * GW + x;
      const partnerOfWest = DENSE_LEFT_TO_RIGHT.get(tileIds[i - 1]!);
      if (tileIds[i + 1] === plainGrass && partnerOfWest !== undefined) {
        bump(rightCounts, partnerOfWest, tileIds[i]!);
      }
      const partnerOfEast = DENSE_RIGHT_TO_LEFT.get(tileIds[i + 1]!);
      if (tileIds[i - 1] === plainGrass && partnerOfEast !== undefined) {
        bump(leftCounts, partnerOfEast, tileIds[i]!);
      }
    }
  }
  const argmax = (table: Map<number, Map<number, number>>): Map<number, number> => {
    const out = new Map<number, number>();
    for (const [key, row] of table) {
      if (row.size === 0) {
        throw new Error(`officialKantoForestStitch argmax received empty row Map for key ${key}`);
      }
      let bestKey = 0;
      let bestCount = -Infinity;
      for (const [candidate, count] of row) {
        if (count > bestCount) {
          bestCount = count;
          bestKey = candidate;
        }
      }
      out.set(key, bestKey);
    }
    return out;
  };
  return { right: argmax(rightCounts), left: argmax(leftCounts) };
}

/**
 * Closes the sides of stitched dense forest: a half tree whose partner column is open ground is
 * removed, and a whole tree on the forest's side takes FireRed's side edge piece, so no dense
 * pattern tile ever touches plain grass or engine ground (FireRed never draws that).
 */
function closeDenseSideEdges(
  tileRemap: Int32Array,
  input: ForestStitchInput,
  learned: LearnedForestAutotile
): void {
  const edges = learnSideEdges(input.tileIds, learned.plainGrass);
  const indexOfTile = new Map<number, number>();
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (!indexOfTile.has(input.tileIds[i]!)) indexOfTile.set(input.tileIds[i]!, i);
  }
  const drawn = (n: number): number => {
    if (input.erase[n] !== 1) return input.tileIds[n]!;
    return tileRemap[n]! >= 0 ? input.tileIds[tileRemap[n]!]! : -1;
  };
  const open = (n: number): boolean => {
    const t = drawn(n);
    return t === -1 || t === learned.plainGrass;
  };
  const paint = (i: number, tile: number | undefined): boolean => {
    const index = tile === undefined ? undefined : indexOfTile.get(tile);
    if (index === undefined || tileRemap[i] === index) return false;
    tileRemap[i] = index;
    return true;
  };
  for (let pass = 0; pass < SIDE_EDGE_MAX_PASSES; pass++) {
    let changed = 0;
    for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
      if (input.erase[i] !== 1 || tileRemap[i]! < 0) continue;
      const x = i % GW;
      if (x === 0 || x === GW - 1) continue;
      const t = drawn(i);
      if (DENSE_RIGHT_TO_LEFT.has(t)) {
        if (open(i - 1) && paint(i, learned.plainGrass)) changed++;
        else if (open(i + 1) && paint(i, edges.right.get(t))) changed++;
      } else if (DENSE_LEFT_TO_RIGHT.has(t)) {
        if (open(i + 1) && paint(i, learned.plainGrass)) changed++;
        else if (open(i - 1) && paint(i, edges.left.get(t))) changed++;
      }
    }
    if (changed === 0) return;
  }
}

/**
 * Engine-interior mode: FireRed plain grass away from any official tree piece goes to the engine,
 * whose own grass then has no lighter FireRed patches. Grass touching a tree piece stays official.
 */
function handPlainGrassToEngine(
  tileRemap: Int32Array,
  clearingMask: Uint8Array,
  input: ForestStitchInput,
  learned: LearnedForestAutotile
): void {
  const drawnTile = (n: number): number => {
    if (input.erase[n] !== 1) return input.tileIds[n]!;
    return tileRemap[n]! >= 0 ? input.tileIds[tileRemap[n]!]! : learned.plainGrass;
  };
  const handed: number[] = [];
  for (let i = 0; i < OFFICIAL_KANTO_TOTAL_TILES; i++) {
    if (tileRemap[i]! < 0 || input.tileIds[tileRemap[i]!] !== learned.plainGrass) continue;
    const x = i % GW;
    const y = Math.floor(i / GW);
    let nearTree = false;
    for (let k = 0; k < NEIGHBOR_3X3_COUNT && !nearTree; k++) {
      const nx = x + (k % 3) - 1;
      const ny = y + Math.floor(k / 3) - 1;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const n = ny * GW + nx;
      nearTree =
        drawnTile(n) !== learned.plainGrass &&
        (input.erase[n] === 1 || input.materials[n] === OFFICIAL_TILE_MATERIAL_CODES.forest);
    }
    if (!nearTree) handed.push(i);
  }
  for (const i of handed) {
    tileRemap[i] = -1;
    clearingMask[i] = 1;
  }
}

/** Widest non-forest stretch of the frame (in blocks) the continued wall bridges behind. */
const FRAME_GAP_MAX_BLOCKS = 8;
/** Margin tiles this close to the world frame (Chebyshev) may take FireRed forest pieces. */
const FRAME_CONTINUATION_TILES = 4;

export interface FrameForestInput extends ForestStitchInput {
  /** True where the margin outside the world (world coordinates) is open land, not sea or cliff. */
  readonly isMarginLand: (x: number, y: number) => boolean;
  /**
   * Final world raster remap (official tile index drawn per tile, `-1` engine-painted). The wall is
   * continued only where FireRed forest is actually drawn at the frame, never where the layout's
   * forest became an engine-painted clearing.
   */
  readonly drawnRemap: Int32Array;
  /**
   * True where the margin tile is bare rock (a plateau continuing elevated FireRed land): the
   * plain grass around and between the continued trees is painted there too, so the forest keeps
   * standing on FireRed grass instead of on rock.
   */
  readonly needsGrassUnderForest?: (x: number, y: number) => boolean;
}

/** One FireRed piece painted in the margin: world coordinates (outside the world) and source tile. */
export interface FrameForestPiece {
  readonly x: number;
  readonly y: number;
  /** Row-major official tile index whose art is copied. */
  readonly sourceIndex: number;
}

/**
 * Continues the forests cut by the world frame into the margin, tile-exact: FireRed's map simply
 * ends mid-forest, so a kept dense wall at the frame would stop in a straight line. One more ring
 * of tree blocks (on the wall's own lattice) is laid outside the frame and closed with the official
 * edge pieces FireRed uses in the same block context; beyond it the engine grows its own trees.
 */
export function continueForestsPastFrame(input: FrameForestInput): FrameForestPiece[] {
  const phase = computePhaseField(input.tileIds);
  const learned = learnForestAutotile(input, phase);
  const nearest = new NearestForestPiece(learned);
  const inWorld = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < GW && y < GH;
  const drawnMaterial = (x: number, y: number): number => {
    const src = input.drawnRemap[y * GW + x]!;
    return src < 0 ? OFFICIAL_TILE_MATERIAL_CODES.grass : input.materials[src]!;
  };
  const isForest = (x: number, y: number): boolean =>
    drawnMaterial(x, y) === OFFICIAL_TILE_MATERIAL_CODES.forest;
  /** Kind of a block wholly inside the world, read from what is drawn there. */
  const drawnBlockKind = (bx: number, by: number): BlockKind => {
    let trees = 0;
    let grass = 0;
    for (let k = 0; k < 4; k++) {
      const m = drawnMaterial(bx + (k % 2), by + Math.floor(k / 2));
      if (m === OFFICIAL_TILE_MATERIAL_CODES.forest) trees++;
      else if (m === OFFICIAL_TILE_MATERIAL_CODES.grass) grass++;
    }
    if (trees >= 2) return BlockKind.Tree;
    return grass === 4 ? BlockKind.Grass : BlockKind.Other;
  };

  /** Kind of the 2x2 block at (bx, by), which may lie partly or wholly outside the world. */
  const blockKind = (bx: number, by: number, allowOuterTree: boolean): BlockKind => {
    let inside = 0;
    let trees = 0;
    let land = 0;
    for (let k = 0; k < 4; k++) {
      const x = bx + (k % 2);
      const y = by + Math.floor(k / 2);
      if (inWorld(x, y)) {
        inside++;
        if (isForest(x, y)) trees++;
      } else if (input.isMarginLand(x, y)) {
        land++;
      }
    }
    if (inside === 4) return drawnBlockKind(bx, by);
    if (inside > 0)
      return trees === inside && land === 4 - inside ? BlockKind.Tree : BlockKind.Other;
    if (land < 4) return BlockKind.Other;
    // Wholly outside: a tree block only right next to a world (or straddling) tree block.
    if (allowOuterTree) {
      const stepX = bx + 1 < 0 ? BLOCK_SIZE : bx >= GW ? -BLOCK_SIZE : 0;
      const stepY = by + 1 < 0 ? BLOCK_SIZE : by >= GH ? -BLOCK_SIZE : 0;
      const ix = bx + stepX;
      const iy = by + stepY;
      const touchesWorld = ix + 1 >= 0 && iy + 1 >= 0 && ix < GW && iy < GH;
      if (touchesWorld && blockKind(ix, iy, false) === BlockKind.Tree) return BlockKind.Tree;
      // A short non-forest stretch of the frame between two walls (a building cut by the frame)
      // gets the wall continued behind it instead of a lone strip of grass.
      // Only behind a drawn FireRed structure: an engine-painted clearing gets no floating row.
      const behindStructure = touchesWorld && blockKind(ix, iy, false) === BlockKind.Other;
      if (behindStructure && onOneLattice(bx, by) && bridgesFrameGap(ix, iy, stepX !== 0)) {
        return BlockKind.Tree;
      }
    }
    return BlockKind.Grass;
  };

  /**
   * True when all four tiles of the block read the same lattice phase: where the walls on both
   * sides of a gap use different phases, the block across the switch stays grass instead of
   * pairing the halves of two different trees.
   */
  function onOneLattice(bx: number, by: number): boolean {
    for (let k = 0; k < 4; k++) {
      const x = bx + (k % 2);
      const y = by + Math.floor(k / 2);
      const fi = clampToGrid(y, GH) * GW + clampToGrid(x, GW);
      const px = phase[fi * 2]!;
      const py = phase[fi * 2 + 1]!;
      if (px < 0 || (((bx - px) % BLOCK_SIZE) + BLOCK_SIZE) % BLOCK_SIZE !== 0) return false;
      if ((((by - py) % BLOCK_SIZE) + BLOCK_SIZE) % BLOCK_SIZE !== 0) return false;
    }
    return true;
  }

  /** True when tree blocks flank (`bx`, `by`) along the frame on both sides within the gap span. */
  function bridgesFrameGap(bx: number, by: number, vertical: boolean): boolean {
    const flankedOn = (dir: number): boolean => {
      for (let step = 1; step <= FRAME_GAP_MAX_BLOCKS; step++) {
        const nx = vertical ? bx : bx + dir * step * BLOCK_SIZE;
        const ny = vertical ? by + dir * step * BLOCK_SIZE : by;
        if (blockKind(nx, ny, false) === BlockKind.Tree) return true;
      }
      return false;
    };
    return flankedOn(-1) && flankedOn(1);
  }

  const pieces: FrameForestPiece[] = [];
  const kinds: BlockKind[] = Array.from({ length: KEY_BLOCK_SLOTS }, () => BlockKind.Other);
  const reach = FRAME_CONTINUATION_TILES;
  for (let y = -reach; y < GH + reach; y++) {
    for (let x = -reach; x < GW + reach; x++) {
      if (inWorld(x, y) || !input.isMarginLand(x, y)) continue;
      // Lattice phase of the nearest frame tile.
      const fi = clampToGrid(y, GH) * GW + clampToGrid(x, GW);
      const px = phase[fi * 2]!;
      const py = phase[fi * 2 + 1]!;
      if (px < 0) continue;
      const ox = (((x - px) % BLOCK_SIZE) + BLOCK_SIZE) % BLOCK_SIZE;
      const oy = (((y - py) % BLOCK_SIZE) + BLOCK_SIZE) % BLOCK_SIZE;
      let anyTree = false;
      for (let k = 0; k < KEY_BLOCK_SLOTS; k++) {
        kinds[k] = blockKind(
          x - ox + ((k % 3) - 1) * BLOCK_SIZE,
          y - oy + (Math.floor(k / 3) - 1) * BLOCK_SIZE,
          true
        );
        anyTree ||= kinds[k] === BlockKind.Tree;
      }
      if (!anyTree) continue;
      const offset = oy * BLOCK_SIZE + ox;
      const tile = lookupLearnedTile(learned, offset, kinds) ?? nearest.find(offset, kinds);
      if (tile === undefined || tile === learned.plainGrass) {
        const grassIndex = learned.indexByTile.get(learned.plainGrass);
        if (grassIndex !== undefined && input.needsGrassUnderForest?.(x, y) === true) {
          pieces.push({ x, y, sourceIndex: grassIndex });
        }
        continue;
      }
      pieces.push({ x, y, sourceIndex: learned.indexByTile.get(tile)! });
    }
  }
  return pieces;
}

function clampToGrid(v: number, size: number): number {
  return v < 0 ? 0 : v >= size ? size - 1 : v;
}
