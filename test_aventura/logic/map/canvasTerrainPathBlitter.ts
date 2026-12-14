/**
 * test_aventura/logic/map/canvasTerrainPathBlitter.ts
 *
 * BASE TERRAIN, WATER, BIOMES, URBAN ROADS, BRIDGES & CLIFFS BLITTER
 *
 * Compiles and blits the 2D flat ground layers:
 *   Layer 1: Base Terrain (Ocean, Beaches, Coastlines, Inland Lakes, Grass Plains)
 *   Layer 2: Urban Streets & Paved Sidewalks/Plazas in Settlements
 *   Layer 3: Autotiled Dirt Paths & Boardwalk Bridges (8-neighbor bitmask)
 *   Layer 4: 2.5D Mountain Cliffs, Stairs, South Feet & Plateau Rock Textures
 *   Layer 4b: Procedural Jumpable Route Ledges
 */

import { CANVAS_RENDERER } from '../../config/canvasRendererConfig.ts';
import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import type { DirtyTileBounds } from '../../types/map/autotileHealingTypes.ts';
import type { BridgeStyle, POINode } from '../../types/map/poiTypes.ts';
import { clampDirtyBounds, expandDirtyBounds } from '../utils/gridGeometryUtils.ts';
import { CARDINAL_DELTAS, hasDropped2DInnerCorner } from './autotileDefectScanner.ts';
import { resolveCanonicalBridges } from './canonicalBridgeEngine.ts';
import type { BuildMapBlitOptions } from './canvasTileRenderer.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import { resolveMacroBiomeAutotile } from './macroBiomeAutotileEngine.ts';
import {
  resolvePathGrid,
  sanitizePathGridWidth,
  CANONICAL_STONE_PLAZA_BRUSH
} from './pathAutotileEngine.ts';
import { getCanonicalUrbanRoadTile } from './urbanPavingEngine.ts';
import { BASE_GRASS_TILE, CANONICAL_SAND_BEACH_BRUSH } from './waterAutotileEngine.ts';

const DIRT_SETTLEMENT_TYPE_LIST = ['town', 'dungeon_forest', 'route_gate'] as const;
type DirtSettlementType = (typeof DIRT_SETTLEMENT_TYPE_LIST)[number];
const DIRT_SETTLEMENT_TYPES: ReadonlySet<DirtSettlementType> = new Set<DirtSettlementType>(
  DIRT_SETTLEMENT_TYPE_LIST
);

export interface TerrainPathBlitContext {
  readonly continent: ContinentMapResult;
  readonly pois: readonly POINode[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid?: readonly (readonly boolean[])[];
  readonly buildingFootprintMask: readonly (readonly boolean[])[];
  readonly addBlit: (filename: string, px: number, py: number) => void;
  readonly options?: BuildMapBlitOptions;
}

function blitTileWithOverlays(
  primaryTile: string,
  overlayTiles: readonly string[] | undefined,
  px: number,
  py: number,
  addBlit: (filename: string, px: number, py: number) => void
): void {
  addBlit(primaryTile, px, py);
  if (overlayTiles) {
    for (const ov of overlayTiles) {
      addBlit(ov, px, py);
    }
  }
}

const DIRT_PATH_HALO_SOURCE_TILES = [
  'poke_path_dirt_edge_n.png',
  'poke_path_dirt_edge_s.png',
  'poke_path_dirt_edge_w.png',
  'poke_path_dirt_edge_e.png',
  'poke_path_dirt_corner_inner_nw.png',
  'poke_path_dirt_corner_inner_ne.png',
  'poke_path_dirt_corner_inner_sw.png',
  'poke_path_dirt_corner_inner_se.png',
  'poke_path_dirt_dual_edge_h.png',
  'poke_path_dirt_dual_edge_v.png',
  'poke_path_dirt_corner_outer_nw.png',
  'poke_path_dirt_corner_outer_ne.png',
  'poke_path_dirt_corner_outer_sw.png',
  'poke_path_dirt_corner_outer_se.png'
] as const;

type DirtPathHaloSourceTile = (typeof DIRT_PATH_HALO_SOURCE_TILES)[number];

const DIRT_TILE_GRASS_HALO_TILES: Readonly<Record<DirtPathHaloSourceTile, readonly string[]>> = {
  'poke_path_dirt_edge_n.png': ['poke_path_dirt_halo_edge_n.png'],
  'poke_path_dirt_edge_s.png': ['poke_path_dirt_halo_edge_s.png'],
  'poke_path_dirt_edge_w.png': ['poke_path_dirt_halo_edge_w.png'],
  'poke_path_dirt_edge_e.png': ['poke_path_dirt_halo_edge_e.png'],
  'poke_path_dirt_corner_inner_nw.png': ['poke_path_dirt_halo_corner_inner_nw.png'],
  'poke_path_dirt_corner_inner_ne.png': ['poke_path_dirt_halo_corner_inner_ne.png'],
  'poke_path_dirt_corner_inner_sw.png': ['poke_path_dirt_halo_corner_inner_sw.png'],
  'poke_path_dirt_corner_inner_se.png': ['poke_path_dirt_halo_corner_inner_se.png'],
  'poke_path_dirt_dual_edge_h.png': [
    'poke_path_dirt_halo_edge_n.png',
    'poke_path_dirt_halo_edge_s.png'
  ],
  'poke_path_dirt_dual_edge_v.png': [
    'poke_path_dirt_halo_edge_w.png',
    'poke_path_dirt_halo_edge_e.png'
  ],
  'poke_path_dirt_corner_outer_nw.png': ['poke_path_dirt_halo_corner_outer_nw.png'],
  'poke_path_dirt_corner_outer_ne.png': ['poke_path_dirt_halo_corner_outer_ne.png'],
  'poke_path_dirt_corner_outer_sw.png': ['poke_path_dirt_halo_corner_outer_sw.png'],
  'poke_path_dirt_corner_outer_se.png': ['poke_path_dirt_halo_corner_outer_se.png']
};

function isDirtPathHaloSourceTile(tile: string): tile is DirtPathHaloSourceTile {
  return Object.hasOwn(DIRT_TILE_GRASS_HALO_TILES, tile);
}

function isFlatGreenGrassGround(continent: ContinentMapResult, x: number, y: number): boolean {
  if (x < 0 || x >= continent.width || y < 0 || y >= continent.height) return false;
  if (continent.terrainMatrix[y]?.[x] !== 'grass') return false;
  if ((continent.heightmap[y]?.[x] ?? 0) > 0) return false;
  const biome = continent.macroBiomes?.biomeGrid[y]?.[x];
  return biome !== 'volcanic_plateau' && biome !== 'arid_desert';
}

function blitDirtGrassHaloForTile(
  tile: string,
  px: number,
  py: number,
  addBlit: (filename: string, px: number, py: number) => void
): void {
  if (!isDirtPathHaloSourceTile(tile)) return;
  for (const halo of DIRT_TILE_GRASS_HALO_TILES[tile]) {
    addBlit(halo, px, py);
  }
}

function blitDirtPathGrassHalos(
  primaryTile: string,
  overlayTiles: readonly string[] | undefined,
  px: number,
  py: number,
  addBlit: (filename: string, px: number, py: number) => void
): void {
  blitDirtGrassHaloForTile(primaryTile, px, py, addBlit);
  if (!overlayTiles) return;
  for (const ov of overlayTiles) {
    blitDirtGrassHaloForTile(ov, px, py, addBlit);
  }
}

const MAX_CLIP_POLISH_ITERS = 16;
const MIN_CLIPPED_SNIPPET_CELLS = 12;
const PATH_POLISH_MARGIN_TILES = 24;
const POI_URBAN_CULL_MARGIN_TILES = 12;

function isCoordInsideBounds(x: number, y: number, b: DirtyTileBounds): boolean {
  return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
}

function isPoiIntersectingBounds(
  poi: POINode,
  b: DirtyTileBounds,
  marginTiles: number = POI_URBAN_CULL_MARGIN_TILES
): boolean {
  return !(
    poi.gridX + poi.footprint.width + marginTiles < b.minX ||
    poi.gridX - marginTiles > b.maxX ||
    poi.gridY + poi.footprint.height + marginTiles < b.minY ||
    poi.gridY - marginTiles > b.maxY
  );
}

interface ClippedPathPolishContext {
  readonly pathGrid: boolean[][];
  readonly continent: ContinentMapResult;
  readonly pois: readonly POINode[];
  readonly bridgeGrid: readonly (readonly boolean[])[] | undefined;
  readonly buildingFootprintMask: readonly (readonly boolean[])[];
  readonly urbanRoadSet: ReadonlySet<string>;
  readonly plazaGrid: readonly (readonly boolean[])[];
  readonly isPavedSector: (r: number, c: number) => boolean;
  readonly subBounds: DirtyTileBounds;
  readonly isBoundedMode: boolean;
  readonly manualPathGrid?: readonly (readonly boolean[])[];
}

function hasClippedEffectivePath(ctx: ClippedPathPolishContext, x: number, y: number): boolean {
  const { continent, pathGrid, bridgeGrid } = ctx;
  if (x < 0 || x >= continent.width || y < 0 || y >= continent.height) return true;
  return Boolean(pathGrid[y]?.[x] || bridgeGrid?.[y]?.[x]);
}

function canFillClippedPathCell(ctx: ClippedPathPolishContext, x: number, y: number): boolean {
  const { continent, buildingFootprintMask, isPavedSector } = ctx;
  if (x < 0 || x >= continent.width || y < 0 || y >= continent.height) return false;
  if (continent.terrainMatrix[y]?.[x] !== 'grass') return false;
  if (buildingFootprintMask[y]?.[x] || continent.resolvedMountain.occupiedFootCells[y]?.[x]) {
    return false;
  }
  return isPavedSector(y, x);
}

function collectCellClippedElbows(
  ctx: ClippedPathPolishContext,
  x: number,
  y: number,
  additions: { x: number; y: number }[]
): void {
  const pN = hasClippedEffectivePath(ctx, x, y - 1);
  const pS = hasClippedEffectivePath(ctx, x, y + 1);
  const pW = hasClippedEffectivePath(ctx, x - 1, y);
  const pE = hasClippedEffectivePath(ctx, x + 1, y);
  if (
    pN &&
    pW &&
    !hasClippedEffectivePath(ctx, x - 1, y - 1) &&
    canFillClippedPathCell(ctx, x - 1, y - 1)
  ) {
    additions.push({ x: x - 1, y: y - 1 });
  }
  if (
    pN &&
    pE &&
    !hasClippedEffectivePath(ctx, x + 1, y - 1) &&
    canFillClippedPathCell(ctx, x + 1, y - 1)
  ) {
    additions.push({ x: x + 1, y: y - 1 });
  }
  if (
    pS &&
    pW &&
    !hasClippedEffectivePath(ctx, x - 1, y + 1) &&
    canFillClippedPathCell(ctx, x - 1, y + 1)
  ) {
    additions.push({ x: x - 1, y: y + 1 });
  }
  if (
    pS &&
    pE &&
    !hasClippedEffectivePath(ctx, x + 1, y + 1) &&
    canFillClippedPathCell(ctx, x + 1, y + 1)
  ) {
    additions.push({ x: x + 1, y: y + 1 });
  }
}

function fillClippedPathElbowsOnce(ctx: ClippedPathPolishContext): void {
  const additions: { x: number; y: number }[] = [];
  for (let y = ctx.subBounds.minY; y <= ctx.subBounds.maxY; y++) {
    for (let x = ctx.subBounds.minX; x <= ctx.subBounds.maxX; x++) {
      if (ctx.pathGrid[y]?.[x]) {
        collectCellClippedElbows(ctx, x, y, additions);
      }
    }
  }
  for (const pt of additions) {
    const row = ctx.pathGrid[pt.y];
    if (row) row[pt.x] = true;
  }
}

function isInvalidClippedPathCell(ctx: ClippedPathPolishContext, x: number, y: number): boolean {
  if (!ctx.pathGrid[y]?.[x] || ctx.bridgeGrid?.[y]?.[x] || ctx.manualPathGrid?.[y]?.[x]) {
    return false;
  }
  const pN = hasClippedEffectivePath(ctx, x, y - 1);
  const pS = hasClippedEffectivePath(ctx, x, y + 1);
  const pW = hasClippedEffectivePath(ctx, x - 1, y);
  const pE = hasClippedEffectivePath(ctx, x + 1, y);
  if ((!pN && !pS) || (!pW && !pE)) return true;
  return hasDropped2DInnerCorner({
    sameN: pN,
    sameS: pS,
    sameW: pW,
    sameE: pE,
    sameNW: hasClippedEffectivePath(ctx, x - 1, y - 1),
    sameNE: hasClippedEffectivePath(ctx, x + 1, y - 1),
    sameSW: hasClippedEffectivePath(ctx, x - 1, y + 1),
    sameSE: hasClippedEffectivePath(ctx, x + 1, y + 1)
  });
}

function clearClippedPair(
  ctx: ClippedPathPolishContext,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): boolean {
  let cleared = false;
  const row1 = ctx.pathGrid[y1];
  if (row1?.[x1] && !ctx.bridgeGrid?.[y1]?.[x1] && !ctx.manualPathGrid?.[y1]?.[x1]) {
    row1[x1] = false;
    cleared = true;
  }
  const row2 = ctx.pathGrid[y2];
  if (row2?.[x2] && !ctx.bridgeGrid?.[y2]?.[x2] && !ctx.manualPathGrid?.[y2]?.[x2]) {
    row2[x2] = false;
    cleared = true;
  }
  return cleared;
}

function pruneClippedQuadPinchesPass(ctx: ClippedPathPolishContext): boolean {
  let changed = false;
  const maxY = Math.min(ctx.continent.height - 2, ctx.subBounds.maxY);
  const maxX = Math.min(ctx.continent.width - 2, ctx.subBounds.maxX);
  for (let y = ctx.subBounds.minY; y <= maxY; y++) {
    for (let x = ctx.subBounds.minX; x <= maxX; x++) {
      const tl = hasClippedEffectivePath(ctx, x, y);
      const tr = hasClippedEffectivePath(ctx, x + 1, y);
      const bl = hasClippedEffectivePath(ctx, x, y + 1);
      const br = hasClippedEffectivePath(ctx, x + 1, y + 1);
      if (tl && br && !tr && !bl && clearClippedPair(ctx, x, y, x + 1, y + 1)) {
        changed = true;
      } else if (tr && bl && !tl && !br && clearClippedPair(ctx, x + 1, y, x, y + 1)) {
        changed = true;
      }
    }
  }
  return changed;
}

function pruneClippedSliversPass(ctx: ClippedPathPolishContext): boolean {
  const removals: { x: number; y: number }[] = [];
  for (let y = ctx.subBounds.minY; y <= ctx.subBounds.maxY; y++) {
    for (let x = ctx.subBounds.minX; x <= ctx.subBounds.maxX; x++) {
      if (isInvalidClippedPathCell(ctx, x, y)) {
        removals.push({ x, y });
      }
    }
  }
  for (const pt of removals) {
    ctx.pathGrid[pt.y]![pt.x] = false;
  }
  return removals.length > 0;
}

function pruneInvalidClippedPathCells(ctx: ClippedPathPolishContext): void {
  for (let iter = 0; iter < MAX_CLIP_POLISH_ITERS; iter++) {
    const pinchChanged = pruneClippedQuadPinchesPass(ctx);
    const sliverChanged = pruneClippedSliversPass(ctx);
    if (!pinchChanged && !sliverChanged) break;
  }
}

function addRectAnchorKeys(
  anchorKeys: Set<string>,
  startX: number,
  startY: number,
  width: number,
  height: number
): void {
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) {
      anchorKeys.add(`${startX + dx}_${startY + dy}`);
    }
  }
}

function addPoiCoreAnchors(poi: POINode, anchorKeys: Set<string>): void {
  if (poi.gateways) {
    for (const gw of poi.gateways) {
      anchorKeys.add(`${gw.x}_${gw.y}`);
    }
  }
  if (poi.type === 'water_landmark') {
    addRectAnchorKeys(anchorKeys, poi.gridX, poi.gridY, poi.footprint.width, poi.footprint.height);
    return;
  }
  if (poi.urbanLayout) {
    for (const st of poi.urbanLayout.internalStreets) {
      anchorKeys.add(`${st.x}_${st.y}`);
    }
    for (const b of poi.urbanLayout.buildings) {
      addRectAnchorKeys(anchorKeys, b.x, b.y, b.width, b.height);
    }
    return;
  }
  addRectAnchorKeys(anchorKeys, poi.gridX, poi.gridY, poi.footprint.width, poi.footprint.height);
}

function buildClippedPathAnchorSet(ctx: ClippedPathPolishContext): ReadonlySet<string> {
  const anchorKeys = new Set<string>(ctx.urbanRoadSet);
  const b = ctx.subBounds;
  const pad = 2;
  for (const poi of ctx.pois) {
    if (
      poi.gridX + poi.footprint.width + pad < b.minX ||
      poi.gridX - pad > b.maxX ||
      poi.gridY + poi.footprint.height + pad < b.minY ||
      poi.gridY - pad > b.maxY
    ) {
      continue;
    }
    addPoiCoreAnchors(poi, anchorKeys);
  }
  return anchorKeys;
}

function isNeighborCellAnchor(
  ctx: ClippedPathPolishContext,
  anchorKeys: ReadonlySet<string>,
  nx: number,
  ny: number
): boolean {
  const { continent, bridgeGrid, plazaGrid } = ctx;
  if (nx < 0 || nx >= continent.width || ny < 0 || ny >= continent.height) return true;
  if (anchorKeys.has(`${nx}_${ny}`) || bridgeGrid?.[ny]?.[nx] || plazaGrid[ny]?.[nx]) return true;
  const mRole = continent.resolvedMountain.cellDetails[ny]?.[nx]?.role;
  return mRole === 'stairs_l' || mRole === 'stairs_r';
}

function isClippedCellAnchored(
  ctx: ClippedPathPolishContext,
  anchorKeys: ReadonlySet<string>,
  x: number,
  y: number
): boolean {
  if (ctx.manualPathGrid?.[y]?.[x]) return true;
  if (
    ctx.isBoundedMode &&
    ((x === ctx.subBounds.minX && x > 0) ||
      (x === ctx.subBounds.maxX && x < ctx.continent.width - 1) ||
      (y === ctx.subBounds.minY && y > 0) ||
      (y === ctx.subBounds.maxY && y < ctx.continent.height - 1))
  ) {
    return true;
  }
  const { continent } = ctx;
  if ((continent.heightmap[y]?.[x] ?? 0) >= 1) return true;
  const biome = continent.macroBiomes?.biomeGrid[y]?.[x];
  if (biome === 'arid_desert' || biome === 'volcanic_plateau') return true;
  if (isNeighborCellAnchor(ctx, anchorKeys, x, y)) return true;
  for (const d of CARDINAL_DELTAS) {
    if (isNeighborCellAnchor(ctx, anchorKeys, x + d.dx, y + d.dy)) return true;
  }
  return false;
}

function collectClippedComponent(
  ctx: ClippedPathPolishContext,
  startX: number,
  startY: number,
  visited: Set<string>,
  anchorKeys: ReadonlySet<string>
): { cells: { x: number; y: number }[]; anchored: boolean } {
  const cells: { x: number; y: number }[] = [{ x: startX, y: startY }];
  visited.add(`${startX}_${startY}`);
  let anchored = false;
  let head = 0;

  while (head < cells.length) {
    const cur = cells[head++]!;
    if (!anchored && isClippedCellAnchored(ctx, anchorKeys, cur.x, cur.y)) {
      anchored = true;
    }
    for (const d of CARDINAL_DELTAS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (!isCoordInsideBounds(nx, ny, ctx.subBounds)) continue;
      const key = `${nx}_${ny}`;
      if (ctx.pathGrid[ny]?.[nx] && !visited.has(key)) {
        visited.add(key);
        cells.push({ x: nx, y: ny });
      }
    }
  }

  return { cells, anchored };
}

function pruneUnanchoredClippedSnippets(ctx: ClippedPathPolishContext): void {
  let anchorKeys: ReadonlySet<string> | null = null;
  const visited = new Set<string>();
  for (let y = ctx.subBounds.minY; y <= ctx.subBounds.maxY; y++) {
    const row = ctx.pathGrid[y];
    if (!row) continue;
    for (let x = ctx.subBounds.minX; x <= ctx.subBounds.maxX; x++) {
      if (!row[x] || visited.has(`${x}_${y}`)) continue;
      if (anchorKeys === null) {
        anchorKeys = buildClippedPathAnchorSet(ctx);
      }
      const comp = collectClippedComponent(ctx, x, y, visited, anchorKeys);
      if (!comp.anchored && comp.cells.length < MIN_CLIPPED_SNIPPET_CELLS) {
        for (const pt of comp.cells) {
          ctx.pathGrid[pt.y]![pt.x] = false;
        }
      }
    }
  }
}

function polishClippedPathGrid(ctx: ClippedPathPolishContext): void {
  fillClippedPathElbowsOnce(ctx);
  pruneInvalidClippedPathCells(ctx);
  pruneUnanchoredClippedSnippets(ctx);
}

/**
 * Renders base terrain, water, urban avenues, plazas, paths, bridges, and mountain cliffs.
 */
function markMetropolisCapitalPlazaRect(
  poi: POINode,
  allocBounds: DirtyTileBounds,
  plazaGrid: boolean[][],
  urbanRoadSet: Set<string>
): void {
  const minX = Math.max(allocBounds.minX, poi.gridX);
  const maxX = Math.min(allocBounds.maxX + 1, poi.gridX + poi.footprint.width);
  const minY = Math.max(allocBounds.minY, poi.gridY);
  const maxY = Math.min(allocBounds.maxY + 1, poi.gridY + poi.footprint.height);
  for (let y = minY; y < maxY; y++) {
    const plazaRow = plazaGrid[y];
    for (let x = minX; x < maxX; x++) {
      if (plazaRow) plazaRow[x] = true;
      urbanRoadSet.add(`${x}_${y}`);
    }
  }
}

const COASTAL_BEACH_BRIDGE_PAD = 12;

function isCoordInAnyParkBed(poi: POINode, x: number, y: number): boolean {
  const rects = poi.urbanLayout?.parkBedRects;
  if (!rects) return false;
  for (const r of rects) {
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return true;
  }
  return false;
}

function isCoordInPortDock(pois: readonly POINode[], x: number, y: number): boolean {
  for (const p of pois) {
    if (p.type !== 'port_dock') continue;
    // Include adjacent port truck reserve aprons (reservePortDockBuilding) so waterfront sand fills flush up to the dock pier
    if (
      x >= p.gridX - 3 &&
      x < p.gridX + p.footprint.width + 3 &&
      y >= p.gridY &&
      y < p.gridY + p.footprint.height
    ) {
      return true;
    }
  }
  return false;
}

function canExtendCoastalSandAt(
  poi: POINode,
  pois: readonly POINode[],
  continent: ContinentMapResult,
  buildingFootprintMask: readonly (readonly boolean[])[],
  allocBounds: DirtyTileBounds,
  x: number,
  y: number
): boolean {
  if (!isCoordInsideBounds(x, y, allocBounds)) return false;
  const terr = continent.terrainMatrix[y]?.[x];
  if (terr !== 'grass') return false;
  if ((continent.heightmap[y]?.[x] ?? 0) > 0) return false;
  if (continent.resolvedMountain.occupiedFootCells[y]?.[x]) return false;
  if (buildingFootprintMask[y]?.[x] && !isCoordInPortDock(pois, x, y)) return false;
  return !isCoordInAnyParkBed(poi, x, y);
}

function hasNeighborMatch8(
  width: number,
  height: number,
  x: number,
  y: number,
  predicate: (nx: number, ny: number) => boolean
): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      if (predicate(nx, ny)) return true;
    }
  }
  return false;
}

interface CoastalSideScanSpec {
  readonly axis: 'x' | 'y';
  readonly dir: 1 | -1;
  readonly edge: number;
  readonly uMin: number;
  readonly uMax: number;
}

function extendCoastalSideToNaturalBeach(
  poi: POINode,
  pois: readonly POINode[],
  continent: ContinentMapResult,
  coastalSandPlazaGrid: boolean[][],
  buildingFootprintMask: readonly (readonly boolean[])[],
  allocBounds: DirtyTileBounds,
  side: CoastalSideScanSpec
): void {
  let minHitU = Infinity;
  let maxHitU = -Infinity;
  let maxSandStep = 0;

  for (let u = side.uMin; u <= side.uMax; u++) {
    for (let step = 1; step <= COASTAL_BEACH_BRIDGE_PAD; step++) {
      const cx = side.axis === 'x' ? side.edge + side.dir * step : u;
      const cy = side.axis === 'y' ? side.edge + side.dir * step : u;
      if (!isCoordInsideBounds(cx, cy, allocBounds)) break;
      const t = continent.terrainMatrix[cy]?.[cx];
      if (t === 'sand') {
        minHitU = Math.min(minHitU, u);
        maxHitU = Math.max(maxHitU, u);
        maxSandStep = Math.max(maxSandStep, step);
        break;
      }
      if ((continent.heightmap[cy]?.[cx] ?? 0) > 0) break;
    }
  }
  if (maxSandStep === 0) return;

  // Extend up to 2 rows past maxSandStep to fill lakeside/dockside edges down to water
  const maxWaterfrontStep = Math.min(COASTAL_BEACH_BRIDGE_PAD + 2, maxSandStep + 2);
  const bandMinU = Math.max(side.uMin, minHitU - 2);
  const bandMaxU = Math.min(side.uMax, maxHitU + 2);
  const queue: {
    readonly x: number;
    readonly y: number;
    readonly u: number;
    readonly step: number;
  }[] = [];
  const queued = new Set<string>();
  const tryEnqueue = (cx: number, cy: number, u: number, step: number): void => {
    if (u < bandMinU || u > bandMaxU || step < 0 || step > maxWaterfrontStep) return;
    const key = `${cx}_${cy}`;
    if (queued.has(key)) return;
    if (!canExtendCoastalSandAt(poi, pois, continent, buildingFootprintMask, allocBounds, cx, cy)) {
      return;
    }
    queued.add(key);
    const sandRow = coastalSandPlazaGrid[cy];
    if (sandRow) sandRow[cx] = true;
    queue.push({ x: cx, y: cy, u, step });
  };

  for (let u = bandMinU; u <= bandMaxU; u++) {
    const ex = side.axis === 'x' ? side.edge : u;
    const ey = side.axis === 'y' ? side.edge : u;
    if (coastalSandPlazaGrid[ey]?.[ex]) {
      tryEnqueue(ex, ey, u, 0);
      const nx = side.axis === 'x' ? ex + side.dir : u;
      const ny = side.axis === 'y' ? ey + side.dir : u;
      tryEnqueue(nx, ny, u, 1);
    }
    for (let step = 1; step <= maxWaterfrontStep; step++) {
      const cx = side.axis === 'x' ? side.edge + side.dir * step : u;
      const cy = side.axis === 'y' ? side.edge + side.dir * step : u;
      if (continent.terrainMatrix[cy]?.[cx] === 'sand') {
        const ix = side.axis === 'x' ? cx - side.dir : u;
        const iy = side.axis === 'y' ? cy - side.dir : u;
        tryEnqueue(ix, iy, u, step - 1);
        break;
      }
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    for (const { dx, dy } of CARDINAL_DELTAS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const nu = side.axis === 'x' ? ny : nx;
      const nstep = side.axis === 'x' ? (nx - side.edge) * side.dir : (ny - side.edge) * side.dir;
      tryEnqueue(nx, ny, nu, nstep);
    }
  }
}

/**
 * Extends coastal sand city plazas across nearby grass aprons into adjacent natural beaches
 * along any coast-facing edge within `COASTAL_BEACH_BRIDGE_PAD` tiles, eliminating isolated
 * rectangular city sand patches.
 */
function extendCoastalSandToNaturalBeach(
  poi: POINode,
  pois: readonly POINode[],
  continent: ContinentMapResult,
  coastalSandPlazaGrid: boolean[][],
  buildingFootprintMask: readonly (readonly boolean[])[],
  allocBounds: DirtyTileBounds
): void {
  const x0 = poi.gridX;
  const y0 = poi.gridY;
  const x1 = x0 + poi.footprint.width - 1;
  const y1 = y0 + poi.footprint.height - 1;

  const sides: readonly CoastalSideScanSpec[] = [
    { axis: 'y', dir: 1, edge: y1 - 3, uMin: x0 + 1, uMax: x1 - 1 },
    { axis: 'y', dir: -1, edge: y0 + 3, uMin: x0 + 1, uMax: x1 - 1 },
    { axis: 'x', dir: 1, edge: x1 - 3, uMin: y0 + 1, uMax: y1 - 1 },
    { axis: 'x', dir: -1, edge: x0 + 3, uMin: y0 + 1, uMax: y1 - 1 }
  ];

  for (const side of sides) {
    extendCoastalSideToNaturalBeach(
      poi,
      pois,
      continent,
      coastalSandPlazaGrid,
      buildingFootprintMask,
      allocBounds,
      side
    );
  }
}

function blitCoastalSandMergedGrid(
  coastalSandPlazaGrid: readonly (readonly boolean[])[],
  visibleDirtPathGrid: readonly (readonly boolean[])[],
  continent: ContinentMapResult,
  allocBounds: DirtyTileBounds,
  renderBounds: DirtyTileBounds,
  W: number,
  H: number,
  addBlit: TerrainPathBlitContext['addBlit']
): void {
  const mergedBeachGrid: boolean[][] = Array.from({ length: H }, (_, r) => {
    const row = Array<boolean>(W).fill(false);
    if (r >= allocBounds.minY && r <= allocBounds.maxY) {
      for (let c = allocBounds.minX; c <= allocBounds.maxX; c++) {
        row[c] =
          Boolean(coastalSandPlazaGrid[r]?.[c]) ||
          Boolean(visibleDirtPathGrid[r]?.[c]) ||
          continent.terrainMatrix[r]?.[c] === 'sand';
      }
    }
    return row;
  });

  const autotile = resolvePathGrid(
    mergedBeachGrid,
    undefined,
    CANONICAL_SAND_BEACH_BRUSH,
    renderBounds
  );
  for (let r = renderBounds.minY; r <= renderBounds.maxY; r++) {
    for (let c = renderBounds.minX; c <= renderBounds.maxX; c++) {
      const curTerrain = continent.terrainMatrix[r]?.[c];
      if (curTerrain === 'water' || curTerrain === 'water_deep') continue;
      if ((continent.heightmap[r]?.[c] ?? 0) > 0) continue;

      const isPlazaCell = Boolean(coastalSandPlazaGrid[r]?.[c]);
      const touchesWater = hasNeighborMatch8(W, H, c, r, (nx, ny) => {
        const nt = continent.terrainMatrix[ny]?.[nx];
        return nt === 'water' || nt === 'water_deep';
      });
      const isMergedBeachSeam =
        curTerrain === 'sand' &&
        !touchesWater &&
        hasNeighborMatch8(
          W,
          H,
          c,
          r,
          (nx, ny) =>
            Boolean(coastalSandPlazaGrid[ny]?.[nx]) || Boolean(visibleDirtPathGrid[ny]?.[nx])
        );
      if (!isPlazaCell && !isMergedBeachSeam) continue;

      const plCell = autotile.pathDetails[r]?.[c];
      if (!plCell) continue;
      const px = c * CANVAS_TILE_SIZE;
      const py = r * CANVAS_TILE_SIZE;
      if (curTerrain === 'sand') {
        addBlit(BASE_GRASS_TILE, px, py);
      }
      if (plCell.role.startsWith('corner_inner')) {
        addBlit(CANONICAL_SAND_BEACH_BRUSH.center, px, py);
      }
      blitTileWithOverlays(plCell.primaryTile, plCell.overlayTiles, px, py, addBlit);
    }
  }
}

export function renderBaseTerrainAndCliffs(ctx: TerrainPathBlitContext): void {
  const { continent, pois, pathGrid, bridgeGrid, buildingFootprintMask, addBlit, options } = ctx;

  const H = continent.height;
  const W = continent.width;
  if (H === 0 || W === 0) return;

  const isBoundedMode = options?.bounds !== undefined;
  const renderBounds = options?.bounds
    ? clampDirtyBounds(options.bounds, W, H)
    : { minX: 0, minY: 0, maxX: W - 1, maxY: H - 1 };
  if (renderBounds.minX > renderBounds.maxX || renderBounds.minY > renderBounds.maxY) return;

  const flatTerrainBounds = options?.groundBounds
    ? clampDirtyBounds(options.groundBounds, W, H)
    : renderBounds;

  const subBounds = isBoundedMode
    ? expandDirtyBounds(renderBounds, PATH_POLISH_MARGIN_TILES, W, H)
    : renderBounds;
  const allocBounds = isBoundedMode ? expandDirtyBounds(subBounds, 1, W, H) : renderBounds;

  // 1. Base Terrain & Water & Coast & Foam
  const macroBiomesResult =
    continent.resolvedMacroBiomes ??
    (continent.macroBiomes
      ? resolveMacroBiomeAutotile(
          continent.macroBiomes.biomeGrid,
          continent.terrainMatrix,
          continent.heightmap
        )
      : null);

  const renderCellBaseTerrain = (r: number, c: number): void => {
    const px = c * CANVAS_TILE_SIZE;
    const py = r * CANVAS_TILE_SIZE;

    const isMountain = (continent.heightmap[r]?.[c] ?? 0) > 0;
    const waterCell = continent.resolvedWater.cellDetails[r]?.[c];
    const curTerrain = continent.terrainMatrix[r]?.[c];

    if (isMountain) {
      const mCell = continent.resolvedMountain.cellDetails[r]?.[c];
      const isOuterCorner = Boolean(
        mCell && (mCell.role.includes('corner_outer') || mCell.role === 'peak_isolated')
      );
      const hasElev0Neighbor =
        (continent.heightmap[r - 1]?.[c] ?? 0) === 0 ||
        (continent.heightmap[r + 1]?.[c] ?? 0) === 0 ||
        (continent.heightmap[r]?.[c - 1] ?? 0) === 0 ||
        (continent.heightmap[r]?.[c + 1] ?? 0) === 0;

      if (isOuterCorner && hasElev0Neighbor) {
        const mbCell = macroBiomesResult?.cellDetails[r]?.[c];
        // The rounded corner piece is see-through: the ground behind it is the ground the
        // mountain stands on (beach where the generator backs the rim with sand), not always grass.
        if (curTerrain === 'sand') {
          const sandStack = waterCell?.terrain === 'sand' ? waterCell.layerStack : null;
          for (const t of sandStack ?? ['poke_sand_water_center.png']) addBlit(t, px, py);
        } else if (mbCell) {
          for (const t of mbCell.layerStack) {
            addBlit(t, px, py);
          }
        } else {
          addBlit('poke_grass_plain.png', px, py);
        }

        if (
          r > 0 &&
          c > 0 &&
          (mCell?.role === 'corner_outer_sw_top' || mCell?.role === 'edge_west')
        ) {
          const westNorthMtn = continent.resolvedMountain.cellDetails[r - 1]?.[c - 1];
          if (westNorthMtn?.projectedFoot && !westNorthMtn.role.startsWith('corner_outer')) {
            addBlit(westNorthMtn.projectedFoot.tile, px, py);
          }
        } else if (
          r > 0 &&
          c < W - 1 &&
          (mCell?.role === 'corner_outer_se_top' || mCell?.role === 'edge_east')
        ) {
          const eastNorthMtn = continent.resolvedMountain.cellDetails[r - 1]?.[c + 1];
          if (eastNorthMtn?.projectedFoot && !eastNorthMtn.role.startsWith('corner_outer')) {
            addBlit(eastNorthMtn.projectedFoot.tile, px, py);
          }
        }
      } else {
        const mtnPal =
          continent.geologicalClusters?.paletteMatrix?.[r]?.[c] ??
          continent.mountainPalette ??
          'brown';
        const plateauBase =
          mtnPal === 'gray'
            ? 'poke_cliff_gray_plateau_rock.png'
            : 'poke_cliff_brown_plateau_rock.png';
        addBlit(plateauBase, px, py);

        // Side cliff edges immediately adjacent to protruding higher south cliff faces need face underlay beneath the wall
        if (r > 0 && c > 0 && mCell?.role === 'edge_west') {
          const westNorthMtn = continent.resolvedMountain.cellDetails[r - 1]?.[c - 1];
          if (westNorthMtn?.projectedFoot && !westNorthMtn.role.startsWith('corner_outer')) {
            addBlit(westNorthMtn.projectedFoot.tile, px, py);
          }
        } else if (r > 0 && c < W - 1 && mCell?.role === 'edge_east') {
          const eastNorthMtn = continent.resolvedMountain.cellDetails[r - 1]?.[c + 1];
          if (eastNorthMtn?.projectedFoot && !eastNorthMtn.role.startsWith('corner_outer')) {
            addBlit(eastNorthMtn.projectedFoot.tile, px, py);
          }
        }
      }
      return;
    }

    if (curTerrain === 'water' || curTerrain === 'water_deep') {
      if (waterCell && (waterCell.terrain === 'water' || waterCell.terrain === 'water_deep')) {
        for (const t of waterCell.layerStack) {
          addBlit(t, px, py);
        }
      } else {
        addBlit(
          curTerrain === 'water_deep' ? 'poke_water_deep.png' : 'poke_water_ocean_center.png',
          px,
          py
        );
      }
      return;
    }

    if (curTerrain === 'sand') {
      if (waterCell && waterCell.terrain === 'sand') {
        for (const t of waterCell.layerStack) {
          addBlit(t, px, py);
        }
      } else {
        addBlit('poke_sand_water_center.png', px, py);
      }
      return;
    }

    const mCell = macroBiomesResult?.cellDetails[r]?.[c];
    if (mCell) {
      for (const t of mCell.layerStack) {
        addBlit(t, px, py);
      }
    } else {
      addBlit('poke_grass_plain.png', px, py);
    }
  };

  const baseVis = options?.layerVisibility;
  if (!baseVis || baseVis.terrain) {
    for (let r = flatTerrainBounds.minY; r <= flatTerrainBounds.maxY; r++) {
      for (let c = flatTerrainBounds.minX; c <= flatTerrainBounds.maxX; c++) {
        renderCellBaseTerrain(r, c);
      }
    }
  }

  // 2. Urban Streets & Paved Sidewalks/Plazas in Settlements
  // Fast-skip all road/plaza/bridge passes when the layer has zero POIs, paths, or bridges (e.g. backdrop engine)
  const hasAnyRoadsOrPois =
    pois.length > 0 ||
    pathGrid.length > 0 ||
    Boolean(options?.manualPathGrid?.length) ||
    Boolean(bridgeGrid?.length);

  const urbanRoadSet = new Set<string>();
  let plazaGrid: readonly (readonly boolean[])[] = [];
  let sanitizedPathGrid: readonly (readonly boolean[])[] = [];

  const runRoadsPlazasAndBridges = (): void => {
    const unifiedPathGrid: boolean[][] = Array.from({ length: H }, (): boolean[] => []);
    const mutablePlazaGrid: boolean[][] = Array.from({ length: H }, (): boolean[] => []);
    const coastalSandPlazaGrid: boolean[][] = Array.from({ length: H }, (): boolean[] => []);
    plazaGrid = mutablePlazaGrid;
    for (let r = allocBounds.minY; r <= allocBounds.maxY; r++) {
      const pRow = pathGrid[r];
      const bRow = buildingFootprintMask[r];
      const uRow = Array<boolean>(W).fill(false);
      for (let c = allocBounds.minX; c <= allocBounds.maxX; c++) {
        uRow[c] = Boolean(pRow?.[c]) && !bRow?.[c];
      }
      unifiedPathGrid[r] = uRow;
      mutablePlazaGrid[r] = Array<boolean>(W).fill(false);
      coastalSandPlazaGrid[r] = Array<boolean>(W).fill(false);
    }

    const suppressPoiInteriorDirt = (poi: POINode): void => {
      if (isBoundedMode && !isPoiIntersectingBounds(poi, allocBounds, 2)) {
        return;
      }
      const isCoastalSandFloor = poi.urbanGenome?.floorStyle === 'coastal_sand_plaza';
      const isDirt =
        !isCoastalSandFloor &&
        (poi.urbanLayout?.roadMaterial === 'dirt' ||
          /island|canela|cinnabar|isla/i.test(poi.id) ||
          /isla|island/i.test(poi.name) ||
          poi.terrainPreference === 'coast_water');
      if (
        (poi.type !== 'city' || isDirt) &&
        poi.type !== 'metropolis' &&
        poi.type !== 'pokemon_league'
      ) {
        return;
      }
      const minX = Math.max(allocBounds.minX, poi.gridX);
      const maxX = Math.min(allocBounds.maxX + 1, poi.gridX + poi.footprint.width);
      const minY = Math.max(allocBounds.minY, poi.gridY);
      const maxY = Math.min(allocBounds.maxY + 1, poi.gridY + poi.footprint.height);
      for (let y = minY; y < maxY; y++) {
        for (let x = minX; x < maxX; x++) {
          if (
            poi.type !== 'pokemon_league' &&
            poi.gateways?.some((gw) => gw.x === x && gw.y === y)
          ) {
            continue;
          }
          pavedCityInteriorSuppression.add(`${x}_${y}`);
          if (unifiedPathGrid[y]) unifiedPathGrid[y]![x] = false;
        }
      }
    };

    const pavedCityInteriorSuppression = new Set<string>();
    for (const poi of pois) suppressPoiInteriorDirt(poi);

    const renderUrbanCurbs = (poi: POINode): void => {
      if (!poi.urbanLayout || poi.type === 'pokemon_league') return;
      const internalStreets = poi.urbanLayout.internalStreets;
      const pavedPlazaCells = poi.urbanLayout.pavedPlazaCells;
      const streetKeySet = new Set<number>();
      for (let i = 0; i < internalStreets.length; i++) {
        const s = internalStreets[i]!;
        streetKeySet.add(s.y * W + s.x);
      }
      const plazaKeySet = new Set<number>();
      for (let i = 0; i < pavedPlazaCells.length; i++) {
        const p = pavedPlazaCells[i]!;
        plazaKeySet.add(p.y * W + p.x);
      }
      const neighbors = [
        { dx: 0, dy: -1, curb: 'poke_curb_n.png' },
        { dx: 0, dy: 1, curb: 'poke_curb_s.png' },
        { dx: -1, dy: 0, curb: 'poke_curb_w.png' },
        { dx: 1, dy: 0, curb: 'poke_curb_e.png' }
      ];

      for (const cell of internalStreets) {
        if (!isCoordInsideBounds(cell.x, cell.y, renderBounds)) continue;
        if (buildingFootprintMask[cell.y]?.[cell.x]) continue;
        const px = cell.x * CANVAS_TILE_SIZE;
        const py = cell.y * CANVAS_TILE_SIZE;

        for (const n of neighbors) {
          const nx = cell.x + n.dx;
          const ny = cell.y + n.dy;
          if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;

          const nKey = ny * W + nx;
          const isAsphaltNeighbor = streetKeySet.has(nKey);
          const isPlazaNeighbor = plazaKeySet.has(nKey);
          const isBuildingNeighbor = buildingFootprintMask[ny]?.[nx];
          const hasConnectingPath = unifiedPathGrid[ny]?.[nx];

          if (!isAsphaltNeighbor && !isPlazaNeighbor && !isBuildingNeighbor && !hasConnectingPath) {
            addBlit(n.curb, px, py);
          }
        }
      }
    };

    const MIN_PAVED_STONE_CELLS_FOR_APRON = 40;
    const URBAN_STONE_APRON_INSET = 2;

    const markGridStreets = (
      poi: POINode,
      targetGrid: boolean[][],
      useApronInset: boolean
    ): void => {
      const layout = poi.urbanLayout;
      if (!layout) return;
      const innerMinX = poi.gridX + URBAN_STONE_APRON_INSET;
      const innerMaxX = poi.gridX + poi.footprint.width - 1 - URBAN_STONE_APRON_INSET;
      const innerMinY = poi.gridY + URBAN_STONE_APRON_INSET;
      const innerMaxY = poi.gridY + poi.footprint.height - 1 - URBAN_STONE_APRON_INSET;
      for (const cell of layout.internalStreets) {
        if (!isCoordInsideBounds(cell.x, cell.y, allocBounds)) continue;
        const inApronBorder =
          useApronInset &&
          poi.type !== 'metropolis' &&
          poi.type !== 'pokemon_league' &&
          (cell.x < innerMinX || cell.x > innerMaxX || cell.y < innerMinY || cell.y > innerMaxY);
        if (inApronBorder) {
          if (!buildingFootprintMask[cell.y]?.[cell.x] && unifiedPathGrid[cell.y]) {
            unifiedPathGrid[cell.y]![cell.x] = true;
          }
          continue;
        }
        if (targetGrid[cell.y]) targetGrid[cell.y]![cell.x] = true;
        urbanRoadSet.add(`${cell.x}_${cell.y}`);
      }
    };

    for (const poi of pois) {
      if (!poi.urbanLayout) continue;
      if (isBoundedMode && !isPoiIntersectingBounds(poi, allocBounds)) continue;

      const isCoastalSandFloor = poi.urbanGenome?.floorStyle === 'coastal_sand_plaza';
      const isIslandBiome =
        DIRT_SETTLEMENT_TYPES.has(poi.type as DirtSettlementType) ||
        /island|canela|cinnabar|isla/i.test(poi.id) ||
        /isla|island/i.test(poi.name) ||
        poi.terrainPreference === 'coast_water';
      const isPavedStoneSettlement =
        !isCoastalSandFloor &&
        !isIslandBiome &&
        (poi.type === 'city' || poi.type === 'metropolis') &&
        poi.urbanLayout.pavedPlazaCells.length >= MIN_PAVED_STONE_CELLS_FOR_APRON;
      const isDirtSettlement =
        !isCoastalSandFloor &&
        (isIslandBiome || (poi.urbanLayout.roadMaterial === 'dirt' && !isPavedStoneSettlement));

      if (isCoastalSandFloor) {
        markGridStreets(poi, coastalSandPlazaGrid, false);
      } else if (isDirtSettlement) {
        for (const cell of poi.urbanLayout.internalStreets) {
          if (!isCoordInsideBounds(cell.x, cell.y, allocBounds)) continue;
          if (buildingFootprintMask[cell.y]?.[cell.x]) continue;
          if (unifiedPathGrid[cell.y]) unifiedPathGrid[cell.y]![cell.x] = true;
        }
      } else if (
        poi.type === 'metropolis' ||
        poi.type === 'pokemon_league' ||
        isPavedStoneSettlement
      ) {
        markGridStreets(poi, mutablePlazaGrid, isPavedStoneSettlement);
      } else {
        const roadTile = getCanonicalUrbanRoadTile(poi.type);
        for (const cell of poi.urbanLayout.internalStreets) {
          if (!isCoordInsideBounds(cell.x, cell.y, allocBounds)) continue;
          if (buildingFootprintMask[cell.y]?.[cell.x]) continue;
          urbanRoadSet.add(`${cell.x}_${cell.y}`);
          if (isCoordInsideBounds(cell.x, cell.y, renderBounds)) {
            addBlit(roadTile, cell.x * CANVAS_TILE_SIZE, cell.y * CANVAS_TILE_SIZE);
          }
        }
        renderUrbanCurbs(poi);
      }

      const activePlazaTarget = isCoastalSandFloor ? coastalSandPlazaGrid : mutablePlazaGrid;
      for (const cell of poi.urbanLayout.pavedPlazaCells) {
        if (!isCoordInsideBounds(cell.x, cell.y, allocBounds)) continue;
        if (activePlazaTarget[cell.y]) activePlazaTarget[cell.y]![cell.x] = true;
        urbanRoadSet.add(`${cell.x}_${cell.y}`);
      }
      if (isCoastalSandFloor) {
        extendCoastalSandToNaturalBeach(
          poi,
          pois,
          continent,
          coastalSandPlazaGrid,
          buildingFootprintMask,
          allocBounds
        );
      }

      if (poi.type === 'metropolis' && poi.id === 'celadon_capital') {
        markMetropolisCapitalPlazaRect(poi, allocBounds, mutablePlazaGrid, urbanRoadSet);
      }
    }

    // 2c. Directional Stone Curbs with Curb Clearance
    for (const poi of pois) {
      if (isBoundedMode && !isPoiIntersectingBounds(poi, renderBounds)) continue;
      if (poi.type !== 'metropolis' && poi.type !== 'pokemon_league' && poi.urbanLayout?.curbs) {
        for (const curb of poi.urbanLayout.curbs) {
          if (!isCoordInsideBounds(curb.x, curb.y, renderBounds)) continue;
          if (buildingFootprintMask[curb.y]?.[curb.x]) continue;
          addBlit(curb.curbTile, curb.x * CANVAS_TILE_SIZE, curb.y * CANVAS_TILE_SIZE);
        }
      }
    }

    // 3. Dirt Paths & Road Network (preserve POI-connected interurban trails & manual paths; prune detached/severed stubs)
    const poiReachablePathKeys = new Set<number>();
    const pathSeedQueue: number[] = [];
    for (const poi of pois) {
      const minPx = Math.max(allocBounds.minX, poi.gridX - 1);
      const maxPx = Math.min(allocBounds.maxX, poi.gridX + poi.footprint.width);
      const minPy = Math.max(allocBounds.minY, poi.gridY - 1);
      const maxPy = Math.min(allocBounds.maxY, poi.gridY + poi.footprint.height);
      if (minPx > maxPx || minPy > maxPy) continue;
      for (let pr = minPy; pr <= maxPy; pr++) {
        const uRow = unifiedPathGrid[pr];
        const brRow = bridgeGrid?.[pr];
        const rowBase = pr * W;
        for (let pc = minPx; pc <= maxPx; pc++) {
          if (!uRow?.[pc] && !brRow?.[pc]) continue;
          const key = rowBase + pc;
          if (poiReachablePathKeys.has(key)) continue;
          poiReachablePathKeys.add(key);
          pathSeedQueue.push(key);
        }
      }
    }
    // In bounded chunk mode, interurban roads entering from outside `allocBounds` are anchored to
    // distant POIs beyond this chunk window; seed the BFS from perimeter road/bridge/sand cells.
    if (isBoundedMode) {
      const seedBoundaryCell = (r: number, c: number): void => {
        if (
          !unifiedPathGrid[r]?.[c] &&
          !bridgeGrid?.[r]?.[c] &&
          continent.terrainMatrix[r]?.[c] !== 'sand'
        ) {
          return;
        }
        const key = r * W + c;
        if (poiReachablePathKeys.has(key)) return;
        poiReachablePathKeys.add(key);
        pathSeedQueue.push(key);
      };
      if (allocBounds.minY > 0) {
        for (let c = allocBounds.minX; c <= allocBounds.maxX; c++) {
          seedBoundaryCell(allocBounds.minY, c);
        }
      }
      if (allocBounds.maxY < H - 1) {
        for (let c = allocBounds.minX; c <= allocBounds.maxX; c++) {
          seedBoundaryCell(allocBounds.maxY, c);
        }
      }
      if (allocBounds.minX > 0) {
        for (let r = allocBounds.minY; r <= allocBounds.maxY; r++) {
          seedBoundaryCell(r, allocBounds.minX);
        }
      }
      if (allocBounds.maxX < W - 1) {
        for (let r = allocBounds.minY; r <= allocBounds.maxY; r++) {
          seedBoundaryCell(r, allocBounds.maxX);
        }
      }
    }
    for (let qi = 0; qi < pathSeedQueue.length; qi++) {
      const curKey = pathSeedQueue[qi]!;
      const cx = curKey % W;
      const cy = Math.floor(curKey / W);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (
          nx < allocBounds.minX ||
          nx > allocBounds.maxX ||
          ny < allocBounds.minY ||
          ny > allocBounds.maxY
        ) {
          continue;
        }
        if (
          !unifiedPathGrid[ny]?.[nx] &&
          !bridgeGrid?.[ny]?.[nx] &&
          continent.terrainMatrix[ny]?.[nx] !== 'sand'
        ) {
          continue;
        }
        const key = ny * W + nx;
        if (poiReachablePathKeys.has(key)) continue;
        poiReachablePathKeys.add(key);
        pathSeedQueue.push(key);
      }
    }

    const isPavedSector = (r: number, c: number): boolean => {
      if (poiReachablePathKeys.has(r * W + c)) return true;
      if (options?.manualPathGrid?.[r]?.[c]) return true;
      return urbanRoadSet.has(`${c}_${r}`);
    };

    for (let r = allocBounds.minY; r <= allocBounds.maxY; r++) {
      const uRow = unifiedPathGrid[r];
      if (!uRow) continue;
      const tRow = continent.terrainMatrix[r];
      const bRow = buildingFootprintMask[r];
      const occRow = continent.resolvedMountain.occupiedFootCells[r];
      for (let c = allocBounds.minX; c <= allocBounds.maxX; c++) {
        if (!uRow[c]) continue;
        const terr = tRow?.[c];
        if (
          (terr !== 'grass' && terr !== 'sand') ||
          bRow?.[c] ||
          occRow?.[c] ||
          !isPavedSector(r, c)
        ) {
          uRow[c] = false;
        }
      }
    }
    const mutableSanitizedPathGrid = sanitizePathGridWidth(
      unifiedPathGrid,
      continent.terrainMatrix,
      options?.manualPathGrid,
      subBounds
    );
    sanitizedPathGrid = mutableSanitizedPathGrid;
    polishClippedPathGrid({
      pathGrid: mutableSanitizedPathGrid,
      continent,
      pois,
      bridgeGrid,
      buildingFootprintMask,
      urbanRoadSet,
      plazaGrid: mutablePlazaGrid,
      isPavedSector,
      subBounds,
      isBoundedMode,
      manualPathGrid: options?.manualPathGrid
    });
    // Build the exact visible dirt-path mask before autotiling so:
    //   - Dirt roads terminating against stone avenues/plazas render clean rounded outer corners.
    //   - Dirt roads meeting coastal_sand_plaza city streets or natural beaches merge seamlessly without green seams.
    const visibleDirtPathGrid: boolean[][] = Array.from({ length: H }, () => []);
    const dirtSeamlessNeighbors: boolean[][] = Array.from({ length: H }, () => []);
    const visMinY = Math.max(0, allocBounds.minY);
    const visMaxY = Math.min(H - 1, allocBounds.maxY);
    const visMinX = Math.max(0, allocBounds.minX);
    const visMaxX = Math.min(W - 1, allocBounds.maxX);
    for (let r = visMinY; r <= visMaxY; r++) {
      const row = Array<boolean>(W).fill(false);
      const connRow = Array<boolean>(W).fill(false);
      for (let c = visMinX; c <= visMaxX; c++) {
        const isSandConn =
          Boolean(coastalSandPlazaGrid[r]?.[c]) || continent.terrainMatrix[r]?.[c] === 'sand';
        connRow[c] = Boolean(bridgeGrid?.[r]?.[c]) || isSandConn;
        if (!sanitizedPathGrid[r]?.[c]) continue;
        if (continent.terrainMatrix[r]?.[c] !== 'grass') continue;
        if (coastalSandPlazaGrid[r]?.[c]) continue;
        if (continent.macroBiomes?.biomeGrid[r]?.[c] === 'arid_desert') continue;
        const cellKey = `${c}_${r}`;
        if (urbanRoadSet.has(cellKey) || pavedCityInteriorSuppression.has(cellKey)) continue;
        row[c] = true;
      }
      visibleDirtPathGrid[r] = row;
      dirtSeamlessNeighbors[r] = connRow;
    }

    // 2b. Autotile Cobblestone Plazas (FireRed classic closed stone curb facing rural dirt routes!)
    const stoneAutotile = resolvePathGrid(
      mutablePlazaGrid,
      undefined,
      CANONICAL_STONE_PLAZA_BRUSH,
      renderBounds
    );
    for (let r = renderBounds.minY; r <= renderBounds.maxY; r++) {
      for (let c = renderBounds.minX; c <= renderBounds.maxX; c++) {
        const plCell = stoneAutotile.pathDetails[r]?.[c];
        if (plCell && !plCell.isBridge) {
          blitTileWithOverlays(
            plCell.primaryTile,
            plCell.overlayTiles,
            c * CANVAS_TILE_SIZE,
            r * CANVAS_TILE_SIZE,
            addBlit
          );
        }
      }
    }

    blitCoastalSandMergedGrid(
      coastalSandPlazaGrid,
      visibleDirtPathGrid,
      continent,
      allocBounds,
      renderBounds,
      W,
      H,
      addBlit
    );

    const pathAutotile = resolvePathGrid(
      visibleDirtPathGrid,
      dirtSeamlessNeighbors,
      undefined,
      renderBounds
    );
    for (let r = renderBounds.minY; r <= renderBounds.maxY; r++) {
      for (let c = renderBounds.minX; c <= renderBounds.maxX; c++) {
        const pCell = pathAutotile.pathDetails[r]?.[c];
        if (!pCell || pCell.isBridge) continue;
        const px = c * CANVAS_TILE_SIZE;
        const py = r * CANVAS_TILE_SIZE;
        if (isFlatGreenGrassGround(continent, c, r)) {
          blitDirtPathGrassHalos(pCell.primaryTile, pCell.overlayTiles, px, py, addBlit);
        }
        blitTileWithOverlays(pCell.primaryTile, pCell.overlayTiles, px, py, addBlit);
      }
    }

    // 3b. Canonical GBA Boardwalk Bridges & Shore Steps
    if (bridgeGrid) {
      const portDockBridgeKeys =
        options?.portDockBridgeKeys ??
        (() => {
          const keys = new Set<string>();
          const isWaterCell = (r: number, c: number): boolean => {
            const t = continent.terrainMatrix[r]?.[c] ?? continent.cells[r]?.[c]?.terrain;
            return t === 'water' || t === 'water_deep';
          };

          const collectSouthPier = (node: POINode, pierLen: number): void => {
            const startY = node.gridY + node.footprint.height;
            const px =
              node.gridX +
              (node.footprint.width >= 7 ? Math.floor((node.footprint.width - 3) / 2) : 2);
            for (let dy = 0; dy < pierLen; dy++) {
              const py = startY + dy;
              if (py < 0 || py >= H || px < 0 || px + 2 >= W) break;
              if (!isWaterCell(py, px) || !isWaterCell(py, px + 1) || !isWaterCell(py, px + 2))
                break;
              keys.add(`${px}_${py}`);
              keys.add(`${px + 1}_${py}`);
              keys.add(`${px + 2}_${py}`);
            }
          };

          const collectNorthPier = (node: POINode, pierLen: number): void => {
            const startY = node.gridY - 1;
            const px =
              node.gridX +
              (node.footprint.width >= 7 ? Math.floor((node.footprint.width - 3) / 2) : 2);
            let lastPy = startY;
            for (let dy = 0; dy < pierLen; dy++) {
              const py = startY - dy;
              if (py < 0 || py >= H || px < 0 || px + 2 >= W) break;
              if (!isWaterCell(py, px) || !isWaterCell(py, px + 1) || !isWaterCell(py, px + 2))
                break;
              keys.add(`${px}_${py}`);
              keys.add(`${px + 1}_${py}`);
              keys.add(`${px + 2}_${py}`);
              lastPy = py;
            }
            for (let r = lastPy; r <= Math.min(startY, lastPy + 1); r++) {
              for (let c = px - 2; c <= px + 4; c++) {
                if (c >= 0 && c < W && isWaterCell(r, c)) {
                  keys.add(`${c}_${r}`);
                }
              }
            }
          };

          const collectEastPier = (node: POINode, pierLen: number): void => {
            const startX = node.gridX + node.footprint.width;
            const py = node.gridY + 2;
            for (let dx = 0; dx < pierLen; dx++) {
              const px = startX + dx;
              if (px < 0 || px >= W || py < 0 || py + 2 >= H) break;
              if (!isWaterCell(py, px) || !isWaterCell(py + 1, px) || !isWaterCell(py + 2, px))
                break;
              keys.add(`${px}_${py}`);
              keys.add(`${px}_${py + 1}`);
              keys.add(`${px}_${py + 2}`);
            }
          };

          const collectWestPier = (node: POINode, pierLen: number): void => {
            const startX = node.gridX - 1;
            const py = node.gridY + 2;
            for (let dx = 0; dx < pierLen; dx++) {
              const px = startX - dx;
              if (px < 0 || px >= W || py < 0 || py + 2 >= H) break;
              if (!isWaterCell(py, px) || !isWaterCell(py + 1, px) || !isWaterCell(py + 2, px))
                break;
              keys.add(`${px}_${py}`);
              keys.add(`${px}_${py + 1}`);
              keys.add(`${px}_${py + 2}`);
            }
          };

          for (const node of pois) {
            if (node.type !== 'port_dock') continue;
            const facing = node.facing ?? 'south';
            const pierLength = Math.max(
              8,
              Math.max(node.footprint.width, node.footprint.height) + 2
            );
            if (facing === 'south') collectSouthPier(node, pierLength);
            else if (facing === 'north') collectNorthPier(node, pierLength);
            else if (facing === 'east') collectEastPier(node, pierLength);
            else if (facing === 'west') collectWestPier(node, pierLength);
          }
          return keys;
        })();

      const isPortDockCell = (cx: number, cy: number): boolean =>
        portDockBridgeKeys.has(`${cx}_${cy}`);
      const silenceBridgeKeys = options?.routeNetwork?.silenceBridgeKeys;
      const goldenBridgeKeys = options?.routeNetwork?.goldenBridgeKeys;
      const isBridge3x3Box = (rx: number, ry: number): boolean => {
        for (let dy = 0; dy < 3; dy++) {
          for (let dx = 0; dx < 3; dx++) {
            if (!bridgeGrid[ry + dy]?.[rx + dx]) return false;
          }
        }
        return true;
      };
      const isCellIn3x3BridgeDeck = (cx: number, cy: number): boolean => {
        for (let ry = cy - 2; ry <= cy; ry++) {
          for (let rx = cx - 2; rx <= cx; rx++) {
            if (isBridge3x3Box(rx, ry)) return true;
          }
        }
        return false;
      };
      const getBridgeStyle = (cx: number, cy: number): BridgeStyle | undefined => {
        const key = `${cx}_${cy}`;
        if (portDockBridgeKeys.has(key)) return 'stone_pier';
        if (goldenBridgeKeys?.has(key)) return 'golden_wood';
        if (silenceBridgeKeys?.has(key)) return 'silence_wood';
        // Resting-deck coastal bridges (>= 3x3 platform) MUST resolve homogeneously as silence_wood
        // across their entire connected component so boardwalk corner turns never mix with vertical planks.
        if (isCellIn3x3BridgeDeck(cx, cy)) return 'silence_wood';
        return undefined;
      };
      const bridgeBlits = resolveCanonicalBridges(bridgeGrid, continent.cells, {
        isPortDockCell,
        getBridgeStyle,
        bounds: renderBounds
      });
      for (const b of bridgeBlits) {
        addBlit(b.file, b.x * CANVAS_TILE_SIZE, b.y * CANVAS_TILE_SIZE);
      }
    }
  };

  if (hasAnyRoadsOrPois) {
    runRoadsPlazasAndBridges();
  }

  // 4. Mountain Cliffs, Stairs, South Feet & Plateau Rock Textures
  const renderOwnCellCliff = (r: number, c: number, px: number, py: number): void => {
    const mCell = continent.resolvedMountain.cellDetails[r]?.[c];
    if (!mCell || mCell.elevation <= 0) return;

    if (mCell.role === 'floor_center') {
      const isRoadOrPlaza =
        urbanRoadSet.has(`${c}_${r}`) || plazaGrid[r]?.[c] || sanitizedPathGrid[r]?.[c];
      if (!isRoadOrPlaza) {
        const h = Math.sin(c * CANVAS_RENDERER.PLATEAU_HASH_X + r * CANVAS_RENDERER.PLATEAU_HASH_Y);
        const mtnPal =
          continent.geologicalClusters?.paletteMatrix?.[r]?.[c] ??
          continent.mountainPalette ??
          'brown';
        const rockFloor =
          mtnPal === 'gray'
            ? 'poke_cliff_gray_plateau_rock.png'
            : 'poke_cliff_brown_plateau_rock.png';
        addBlit(h > CANVAS_RENDERER.PLATEAU_ROCK_THRESHOLD ? rockFloor : mCell.primaryTile, px, py);
      }
    } else {
      addBlit(mCell.primaryTile, px, py);
    }

    if (mCell.overlayTiles) {
      for (const ov of mCell.overlayTiles) {
        addBlit(ov, px, py);
      }
    }
  };

  const renderCellCliffs = (r: number, c: number): void => {
    if (buildingFootprintMask[r]?.[c]) return;
    if (bridgeGrid?.[r]?.[c]) return;

    const px = c * CANVAS_TILE_SIZE;
    const py = r * CANVAS_TILE_SIZE;

    renderOwnCellCliff(r, c, px, py);

    if (r > 0) {
      const northMtn = continent.resolvedMountain.cellDetails[r - 1]?.[c];
      if (northMtn?.projectedFoot) {
        addBlit(northMtn.projectedFoot.tile, px, py);
      }
    }
  };

  const vis = options?.layerVisibility;
  if (!vis || vis.cliffs) {
    for (let r = renderBounds.minY; r <= renderBounds.maxY; r++) {
      for (let c = renderBounds.minX; c <= renderBounds.maxX; c++) {
        renderCellCliffs(r, c);
      }
    }
  }

  // 4b. Procedural Jumpable Route Ledges
  if ((!vis || vis.paths) && options?.ledges) {
    for (const run of options.ledges) {
      for (const t of run.tiles) {
        if (isCoordInsideBounds(t.x, t.y, renderBounds) && !buildingFootprintMask[t.y]?.[t.x]) {
          addBlit(t.tileFile, t.x * CANVAS_TILE_SIZE, t.y * CANVAS_TILE_SIZE);
        }
      }
    }
  }
}
