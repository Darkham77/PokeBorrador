/**
 * test_aventura/logic/map/canvasTileRenderer.ts
 *
 * FULL 2D CANVAS GBA TILEMAP RENDERER (32x32 NATIVE RESOLUTION)
 *
 * Renders authentic GBA FireRed/Emerald regional maps with 32x32 tiles:
 *   Layer 1: Base Terrain (Ocean, Beaches, Coastlines, Inland Lakes, Grass Plains)
 *   Layer 2: Paved Stone Plazas in Settlements
 *   Layer 3: Autotiled Dirt Paths & Boardwalk Bridges (8-neighbor bitmask)
 *   Layer 4: 2.5D Mountain Cliffs, Stairs, South Feet & Plateau Rock Textures
 *   Layer 5: Tall Grass Encounter Fields
 *   Layer 6: Roadside Props & Urban Furnishing (Lamps, Fences, Flowers, Boulders)
 *   Layer 7: Architectural Buildings (Civic Centers, Pokecenters, Marts, Houses, Caves)
 *   Layer 8: Strict North-to-South Y-Sorted Trees (Wilderness & Dungeon Forests)
 */

import type { RuntimeWildernessLayer } from '@/types/world/worldRuntimeTypes';

import { CANVAS_RENDERER } from '../../config/canvasRendererConfig.ts';
import {
  BIOME_ARID_DESERT_PREVIEW_RGB,
  BIOME_BUFFER_PREVIEW_RGB,
  BIOME_DEFAULT_PLAIN_PREVIEW_RGB,
  BIOME_MINT_HIGHLAND_PREVIEW_RGB,
  BIOME_VIRIDIAN_FOREST_PREVIEW_RGB,
  BIOME_VOLCANIC_PLATEAU_PREVIEW_RGB,
  MOUNTAIN_BROWN_BLUE_RATIO,
  MOUNTAIN_BROWN_GREEN_RATIO,
  MOUNTAIN_BROWN_HIGH_ELEV,
  MOUNTAIN_BROWN_LOW_ELEV,
  MOUNTAIN_GRAY_HIGH_ELEV,
  MOUNTAIN_GRAY_LOW_ELEV,
  MOUNTAIN_VOLCANIC_BLUE,
  MOUNTAIN_VOLCANIC_GREEN,
  MOUNTAIN_VOLCANIC_HIGH_ELEV,
  MOUNTAIN_VOLCANIC_LOW_ELEV,
  PATH_PREVIEW_RGBA,
  RGBA_ALPHA_OPAQUE,
  RGBA_CHANNEL_COUNT,
  SAND_PREVIEW_RGBA,
  DEEP_WATER_PREVIEW_RGBA,
  WATER_PREVIEW_RGBA
} from '../../config/continentWorkerConfig.ts';
import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import { OFFICIAL_RASTER_TILE_KEY_PREFIX } from '../../data/map/officialKantoTileSemantics.ts';
import type { DirtyTileBounds } from '../../types/map/autotileHealingTypes.ts';
import type { TileBlitInstruction } from '../../types/map/autotileStudioTypes.ts';
import { PACKED_BLIT_STRIDE, type PackedMapBlitPayload } from '../../types/map/continentTypes.ts';
import type { POINode, SettlementBuilding } from '../../types/map/poiTypes.ts';
import type { GroundItemPlacement } from '../../types/map/routeDesignTypes.ts';
import type { MapLayerVisibilityRecord } from '../../types/map/studioEditorTypes.ts';
import { clampDirtyBounds, expandDirtyBounds } from '../utils/gridGeometryUtils.ts';
import { collectStandingDepthEntities } from './canvasDepthEntityCollector.ts';
import { encodeFlippedSpriteKey, isGroundDecalPrefab } from './canvasImageLoader.ts';
import { renderBaseTerrainAndCliffs } from './canvasTerrainPathBlitter.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import type { MacroBiome } from './macroBiomeSynthesizer.ts';
import type { MicroVignette } from './microVignetteEngine.ts';
import type { WorldNpcPlacement } from './parcelNpcComposer.ts';
import type { ProgressionObstacle } from './progressionObstacleEngine.ts';
import type { LedgeRun } from './routeLedgeEngine.ts';
import type { ResolvedRouteNetworkResult } from './routeNetworkEngine.ts';
import type { WildernessLayerResult } from './wildernessVegetationEngine.ts';
export { CANVAS_TILE_SIZE };

export interface RegionalGenerationPipelineResult {
  readonly continent: ContinentMapResult;
  readonly pois: readonly POINode[];
  readonly routeNetwork: ResolvedRouteNetworkResult;
  readonly wilderness: WildernessLayerResult;
  readonly ledges?: readonly LedgeRun[];
  readonly progressionObstacles?: readonly ProgressionObstacle[];
  readonly microVignettes?: readonly MicroVignette[];
  readonly npcs?: readonly WorldNpcPlacement[];
  readonly groundItems?: readonly GroundItemPlacement[];
  readonly rawBuffer?: ArrayBuffer;
}

const HIGH_MOUNTAIN_ELEVATION = 2;
const INITIAL_PACKED_BLIT_CAPACITY = 4096;
const PACKED_BUFFER_GROWTH_FACTOR = 2;
const BOUNDED_LAYER_MASK_MARGIN_TILES = 24;

const BIOME_PREVIEW_RGB_BY_ID: Readonly<Record<MacroBiome, readonly [number, number, number]>> = {
  temperate_meadow: BIOME_DEFAULT_PLAIN_PREVIEW_RGB,
  mint_highland: BIOME_MINT_HIGHLAND_PREVIEW_RGB,
  arid_desert: BIOME_ARID_DESERT_PREVIEW_RGB,
  volcanic_plateau: BIOME_VOLCANIC_PLATEAU_PREVIEW_RGB,
  viridian_forest: BIOME_VIRIDIAN_FOREST_PREVIEW_RGB
};

function writeMountainPreviewPixel(
  buffer: Uint8ClampedArray,
  idx: number,
  pal: string,
  elev: number
): void {
  if (pal === 'gray') {
    const tone =
      elev === HIGH_MOUNTAIN_ELEVATION ? MOUNTAIN_GRAY_HIGH_ELEV : MOUNTAIN_GRAY_LOW_ELEV;
    buffer[idx] = tone;
    buffer[idx + 1] = tone;
    buffer[idx + 2] = tone;
  } else if (pal === 'volcanic') {
    buffer[idx] =
      elev === HIGH_MOUNTAIN_ELEVATION ? MOUNTAIN_VOLCANIC_HIGH_ELEV : MOUNTAIN_VOLCANIC_LOW_ELEV;
    buffer[idx + 1] = MOUNTAIN_VOLCANIC_GREEN;
    buffer[idx + 2] = MOUNTAIN_VOLCANIC_BLUE;
  } else {
    const tone =
      elev === HIGH_MOUNTAIN_ELEVATION ? MOUNTAIN_BROWN_HIGH_ELEV : MOUNTAIN_BROWN_LOW_ELEV;
    buffer[idx] = tone;
    buffer[idx + 1] = Math.floor(tone * MOUNTAIN_BROWN_GREEN_RATIO);
    buffer[idx + 2] = Math.floor(tone * MOUNTAIN_BROWN_BLUE_RATIO);
  }
  buffer[idx + 3] = RGBA_ALPHA_OPAQUE;
}

export function writeCellPreviewPixel(
  buffer: Uint8ClampedArray,
  idx: number,
  continent: ContinentMapResult,
  pathGrid: readonly (readonly boolean[])[],
  x: number,
  y: number
): void {
  if (pathGrid[y]?.[x]) {
    buffer.set(PATH_PREVIEW_RGBA, idx);
    return;
  }
  const elev = continent.heightmap[y]?.[x] ?? 0;
  if (elev > 0) {
    const pal = continent.geologicalClusters?.paletteMatrix[y]?.[x] ?? 'brown';
    writeMountainPreviewPixel(buffer, idx, pal, elev);
    return;
  }
  const terrain = continent.terrainMatrix[y]?.[x];
  if (terrain === 'water_deep') {
    buffer.set(DEEP_WATER_PREVIEW_RGBA, idx);
    return;
  }
  if (terrain === 'water') {
    buffer.set(WATER_PREVIEW_RGBA, idx);
    return;
  }
  if (terrain === 'sand') {
    buffer.set(SAND_PREVIEW_RGBA, idx);
    return;
  }
  const isBuffer = continent.macroBiomes?.transitionBufferGrid[y]?.[x];
  const mBiome = continent.macroBiomes?.biomeGrid[y]?.[x];
  const rgb = isBuffer
    ? BIOME_BUFFER_PREVIEW_RGB
    : mBiome
      ? BIOME_PREVIEW_RGB_BY_ID[mBiome]
      : BIOME_DEFAULT_PLAIN_PREVIEW_RGB;
  buffer[idx] = rgb[0];
  buffer[idx + 1] = rgb[1];
  buffer[idx + 2] = rgb[2];
  buffer[idx + 3] = RGBA_ALPHA_OPAQUE;
}

/**
 * Encodes a compact Uint8ClampedArray RGBA preview of the continental terrain and routes
 * for zero-copy memory transfer to the main UI thread.
 */
export function buildZeroCopyPreviewBuffer(
  continent: ContinentMapResult,
  pathGrid: readonly (readonly boolean[])[]
): ArrayBuffer {
  const W = continent.width;
  const H = continent.height;
  const buffer = new Uint8ClampedArray(W * H * RGBA_CHANNEL_COUNT);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      writeCellPreviewPixel(buffer, (y * W + x) * RGBA_CHANNEL_COUNT, continent, pathGrid, x, y);
    }
  }

  return buffer.buffer;
}

/**
 * Updates only cells inside `bounds` of an existing RGBA preview buffer, preserving untouched pixels.
 */
export function updatePreviewBufferInBounds(
  rawBuffer: ArrayBuffer | null | undefined,
  continent: ContinentMapResult,
  pathGrid: readonly (readonly boolean[])[],
  bounds: DirtyTileBounds
): ArrayBuffer | null {
  const W = continent.width;
  const H = continent.height;
  const expectedByteLength = W * H * RGBA_CHANNEL_COUNT;
  if (!rawBuffer || rawBuffer.byteLength !== expectedByteLength) {
    return null;
  }

  const clamped = clampDirtyBounds(bounds, W, H);
  const updated = new Uint8ClampedArray(rawBuffer).slice();
  if (clamped.minX > clamped.maxX || clamped.minY > clamped.maxY) {
    return updated.buffer;
  }

  for (let y = clamped.minY; y <= clamped.maxY; y++) {
    for (let x = clamped.minX; x <= clamped.maxX; x++) {
      writeCellPreviewPixel(updated, (y * W + x) * RGBA_CHANNEL_COUNT, continent, pathGrid, x, y);
    }
  }

  return updated.buffer;
}

export interface BuildMapBlitOptions {
  readonly portDockBridgeKeys?: ReadonlySet<string>;
  readonly ledges?: readonly LedgeRun[];
  readonly progressionObstacles?: readonly ProgressionObstacle[];
  readonly microVignettes?: readonly MicroVignette[];
  readonly npcs?: readonly WorldNpcPlacement[];
  readonly routeNetwork?: ResolvedRouteNetworkResult;
  readonly bounds?: DirtyTileBounds;
  /** Optional tighter 1x1 ground bounds (e.g. exact 16x16 chunk without standing-entity overscan). */
  readonly groundBounds?: DirtyTileBounds;
  readonly manualPathGrid?: readonly (readonly boolean[])[];
  readonly layerVisibility?: MapLayerVisibilityRecord;
  /** `false` hides the procedural summit boulders (FireRed-faithful plain plateaus). */
  readonly summitRubble?: boolean;
}

type AreaReservationFn = (bx: number, by: number, bw: number, bh: number) => void;

function reserveGatehouseBuilding(
  b: SettlementBuilding,
  poi: POINode,
  reserveArea: AreaReservationFn
): void {
  const isHoriz =
    poi.facing === 'east' || poi.facing === 'west' || b.prefabFile.includes('horizontal');
  if (isHoriz) {
    reserveArea(b.x, b.y, b.width, b.height - 2);
  } else {
    reserveArea(b.x, b.y, 2, b.height);
    reserveArea(b.x + 4, b.y, 2, b.height);
    reserveArea(b.x + 2, b.y, 2, 4);
  }
}

function reserveLeagueBuilding(b: SettlementBuilding, reserveArea: AreaReservationFn): void {
  reserveArea(b.x, b.y, b.width + 1, CANVAS_RENDERER.LEAGUE_RESERVE_TOP_ROWS);
  reserveArea(b.x, b.y + CANVAS_RENDERER.LEAGUE_RESERVE_BOTTOM_OFFSET_Y, 5, 2);
  reserveArea(
    b.x + CANVAS_RENDERER.LEAGUE_RESERVE_RIGHT_WING_OFFSET_X,
    b.y + CANVAS_RENDERER.LEAGUE_RESERVE_BOTTOM_OFFSET_Y,
    5,
    2
  );
}

function reservePortDockBuilding(
  poi: POINode,
  continent: ContinentMapResult,
  reserveArea: AreaReservationFn,
  buildingFootprintMask: boolean[][],
  H: number,
  W: number
): void {
  const gx = poi.gridX;
  const gy = poi.gridY;
  const facing = poi.facing ?? 'south';
  const portWideFootprintW = 7 as const;
  const portFootprintH = 6 as const;
  if (
    facing === 'south' &&
    poi.footprint.width === portWideFootprintW &&
    poi.footprint.height === portFootprintH
  ) {
    reserveArea(gx, gy, 2, portFootprintH);
    reserveArea(gx + 5, gy, 2, portFootprintH);
    reserveArea(gx + 2, gy + 3, 3, 3);
  } else {
    reserveArea(gx, gy, poi.footprint.width, poi.footprint.height);
  }

  const reserveIfGround = (rx: number, ry: number, rw: number, rh: number): void => {
    for (let dy = 0; dy < rh; dy++) {
      for (let dx = 0; dx < rw; dx++) {
        const cx = rx + dx;
        const cy = ry + dy;
        if (cy >= 0 && cy < H && cx >= 0 && cx < W) {
          if ((continent.heightmap[cy]?.[cx] ?? 0) === 0) {
            buildingFootprintMask[cy]![cx] = true;
          }
        }
      }
    }
  };

  if (facing === 'west') {
    reserveIfGround(gx + poi.footprint.width, gy - 2, 3, 2);
    reserveIfGround(gx + poi.footprint.width, gy + 4, 3, 2);
  } else if (facing === 'south') {
    reserveIfGround(gx + CANVAS_RENDERER.PORT_DOCK_RESERVE_OFFSET_X, gy + 2, 3, 2);
    reserveIfGround(gx - 3, gy + 2, 2, 1);
  } else if (facing === 'east') {
    reserveIfGround(gx - 3, gy - 2, 3, 2);
    reserveIfGround(gx - 3, gy + 4, 3, 2);
  } else if (facing === 'north') {
    reserveIfGround(
      gx + CANVAS_RENDERER.PORT_DOCK_RESERVE_OFFSET_X,
      gy + poi.footprint.height,
      3,
      2
    );
    reserveIfGround(gx - 3, gy + poi.footprint.height, 3, 2);
  }
}

function buildBuildingReservationMask(
  continent: ContinentMapResult,
  pois: readonly POINode[],
  H: number,
  W: number,
  bounds?: DirtyTileBounds
): boolean[][] {
  const rowMinY = bounds ? bounds.minY : 0;
  const rowMaxY = bounds ? bounds.maxY : H - 1;
  const colMinX = bounds ? bounds.minX : 0;
  const colMaxX = bounds ? bounds.maxX : W - 1;
  const buildingFootprintMask: boolean[][] = Array.from({ length: H }, (): boolean[] => []);
  for (let r = rowMinY; r <= rowMaxY; r++) {
    buildingFootprintMask[r] = Array<boolean>(W).fill(false);
  }
  const reserveArea: AreaReservationFn = (bx: number, by: number, bw: number, bh: number): void => {
    const startY = Math.max(rowMinY, by);
    const endY = Math.min(rowMaxY, by + bh - 1);
    const startX = Math.max(colMinX, bx);
    const endX = Math.min(colMaxX, bx + bw - 1);
    for (let gy = startY; gy <= endY; gy++) {
      const row = buildingFootprintMask[gy];
      if (!row) continue;
      for (let gx = startX; gx <= endX; gx++) {
        row[gx] = true;
      }
    }
  };

  const POI_RESERVATION_CULL_MARGIN = 12;
  for (const poi of pois) {
    if (
      bounds &&
      (poi.gridX + poi.footprint.width + POI_RESERVATION_CULL_MARGIN < colMinX ||
        poi.gridX - POI_RESERVATION_CULL_MARGIN > colMaxX ||
        poi.gridY + poi.footprint.height + POI_RESERVATION_CULL_MARGIN < rowMinY ||
        poi.gridY - POI_RESERVATION_CULL_MARGIN > rowMaxY)
    ) {
      continue;
    }
    if (poi.urbanLayout) {
      for (const b of poi.urbanLayout.buildings) {
        if (b.type === 'checkpoint_gate') {
          reserveGatehouseBuilding(b, poi, reserveArea);
        } else if (b.type === 'pokemon_league') {
          reserveLeagueBuilding(b, reserveArea);
        } else {
          reserveArea(b.x, b.y, b.width, b.height);
        }
      }
    } else if (poi.type === 'port_dock') {
      reservePortDockBuilding(poi, continent, reserveArea, buildingFootprintMask, H, W);
    } else if (
      poi.type !== 'dungeon_forest' &&
      poi.type !== 'route_gate' &&
      poi.type !== 'cave_entrance' &&
      poi.type !== 'route_junction'
    ) {
      reserveArea(poi.gridX, poi.gridY, poi.footprint.width, poi.footprint.height);
    }
  }

  return buildingFootprintMask;
}

function renderGroundDecalProps(
  continent: ContinentMapResult,
  buildingFootprintMask: readonly (readonly boolean[])[],
  wilderness: RuntimeWildernessLayer | null | undefined,
  addBlit: (filename: string, px: number, py: number) => void,
  bounds: DirtyTileBounds
): void {
  if (!wilderness?.props) return;
  for (const prop of wilderness.props) {
    if (!isGroundDecalPrefab(prop.prefabFile)) continue;
    if (
      prop.x < bounds.minX ||
      prop.x > bounds.maxX ||
      prop.y < bounds.minY ||
      prop.y > bounds.maxY
    ) {
      continue;
    }
    if (buildingFootprintMask[prop.y]?.[prop.x]) continue;
    // Engine decals stay on the lowland; an official raster piece is placed by the Kanto filler,
    // which also continues FireRed forests on top of a flat plateau (never over a cliff piece).
    const onMountain = (continent.heightmap[prop.y]?.[prop.x] ?? 0) !== 0;
    if (onMountain && !prop.prefabFile.startsWith(OFFICIAL_RASTER_TILE_KEY_PREFIX)) continue;
    addBlit(
      encodeFlippedSpriteKey(prop.prefabFile, {
        flipX: prop.flipX,
        flipY: prop.flipY,
        rotationDeg: prop.rotationDeg
      }),
      prop.x * CANVAS_TILE_SIZE,
      prop.y * CANVAS_TILE_SIZE
    );
  }
}

function renderTallGrassLayer(
  continent: ContinentMapResult,
  buildingFootprintMask: readonly (readonly boolean[])[],
  wilderness: RuntimeWildernessLayer | null | undefined,
  addBlit: (filename: string, px: number, py: number) => void,
  bounds: DirtyTileBounds
): void {
  if (!wilderness?.tallGrassGrid) return;
  for (let r = bounds.minY; r <= bounds.maxY; r++) {
    for (let c = bounds.minX; c <= bounds.maxX; c++) {
      if (buildingFootprintMask[r]?.[c]) continue;
      if (continent.terrainMatrix[r]?.[c] !== 'grass' || (continent.heightmap[r]?.[c] ?? 0) !== 0)
        continue;
      if (wilderness.tallGrassGrid[r]?.[c]) {
        addBlit('poke_tall_grass.png', c * CANVAS_TILE_SIZE, r * CANVAS_TILE_SIZE);
      }
    }
  }
}

interface EmitMapLayersContext {
  readonly continent: ContinentMapResult;
  readonly pois: readonly POINode[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid?: readonly (readonly boolean[])[];
  readonly wilderness?: RuntimeWildernessLayer | null;
  readonly options?: BuildMapBlitOptions;
  readonly addBlit: (filename: string, px: number, py: number) => void;
}

const EMPTY_BOOL_MATRIX: readonly (readonly boolean[])[] = [];

function emitAllMapBlitLayers(ctx: EmitMapLayersContext): void {
  const { continent, pois, pathGrid, bridgeGrid, wilderness, options, addBlit } = ctx;
  const H = continent.height;
  const W = continent.width;
  if (H === 0 || W === 0) return;

  const isBoundedMode = options?.bounds !== undefined;
  const emitBounds = options?.bounds
    ? clampDirtyBounds(options.bounds, W, H)
    : { minX: 0, minY: 0, maxX: W - 1, maxY: H - 1 };
  if (emitBounds.minX > emitBounds.maxX || emitBounds.minY > emitBounds.maxY) return;

  const flatGroundBounds = options?.groundBounds
    ? clampDirtyBounds(options.groundBounds, W, H)
    : emitBounds;

  const maskBounds = isBoundedMode
    ? expandDirtyBounds(emitBounds, BOUNDED_LAYER_MASK_MARGIN_TILES, W, H)
    : emitBounds;

  // 0. Build Strict Building Reservation Matrix (skip allocation when no POIs exist)
  const buildingFootprintMask: readonly (readonly boolean[])[] =
    pois.length > 0
      ? buildBuildingReservationMask(continent, pois, H, W, isBoundedMode ? maskBounds : undefined)
      : EMPTY_BOOL_MATRIX;

  // 1-4. Base Terrain, Urban Roads, Plazas, Paths, Bridges, Cliffs & Ledges
  renderBaseTerrainAndCliffs({
    continent,
    pois,
    pathGrid,
    bridgeGrid,
    buildingFootprintMask,
    addBlit,
    options
  });

  const vis = options?.layerVisibility;

  // 4.5 Ground Decal Overlays (1x1 flat decals strictly clipped to flatGroundBounds)
  if (!vis || vis.paths) {
    renderGroundDecalProps(continent, buildingFootprintMask, wilderness, addBlit, flatGroundBounds);
  }

  // 5. Tall Grass Encounter Fields (1x1 flat tiles strictly clipped to flatGroundBounds)
  if (!vis || vis.trees) {
    renderTallGrassLayer(continent, buildingFootprintMask, wilderness, addBlit, flatGroundBounds);
  }

  // 6. Unified 2.5D Depth (Y = Z) Standing Entities Pass (skip path grid alloc when pathGrid is empty)
  let unifiedPathGrid: readonly (readonly boolean[])[] = EMPTY_BOOL_MATRIX;
  if (pathGrid.length > 0) {
    const grid: boolean[][] = Array.from({ length: H }, (): boolean[] => []);
    for (let r = maskBounds.minY; r <= maskBounds.maxY; r++) {
      const pRow = pathGrid[r];
      const bRow = buildingFootprintMask[r];
      const uRow = Array<boolean>(W).fill(false);
      for (let c = maskBounds.minX; c <= maskBounds.maxX; c++) {
        uRow[c] = Boolean(pRow?.[c]) && !bRow?.[c];
      }
      grid[r] = uRow;
    }
    unifiedPathGrid = grid;
  }

  const standingEntities = collectStandingDepthEntities({
    continent,
    pois,
    buildingFootprintMask,
    unifiedPathGrid,
    bridgeGrid,
    wilderness,
    options
  });

  for (const entity of standingEntities) {
    addBlit(
      encodeFlippedSpriteKey(entity.file, {
        flipX: entity.flipX,
        flipY: entity.flipY,
        rotationDeg: entity.rotationDeg
      }),
      entity.px,
      entity.py
    );
  }
}

/**
 * Compiles all placement instructions across the 8 non-destructive map layers.
 */
export function buildMapBlitInstructions(
  continent: ContinentMapResult,
  pois: readonly POINode[],
  pathGrid: readonly (readonly boolean[])[],
  bridgeGrid?: readonly (readonly boolean[])[],
  wilderness?: RuntimeWildernessLayer | null,
  options?: BuildMapBlitOptions
): {
  readonly instructions: readonly TileBlitInstruction[];
  readonly uniqueFilenames: ReadonlySet<string>;
} {
  const instructions: TileBlitInstruction[] = [];
  const uniqueFilenames = new Set<string>();

  const addBlit = (filename: string, px: number, py: number): void => {
    instructions.push({ filename, px, py });
    uniqueFilenames.add(filename);
  };

  emitAllMapBlitLayers({
    continent,
    pois,
    pathGrid,
    bridgeGrid,
    wilderness,
    options,
    addBlit
  });

  return { instructions, uniqueFilenames };
}

/**
 * Compiles all placement instructions directly into a zero-copy transferable Int32Array
 * binary buffer without allocating hundreds of thousands of intermediate JS objects.
 */
export function compilePackedMapBlitBuffer(
  continent: ContinentMapResult,
  pois: readonly POINode[],
  pathGrid: readonly (readonly boolean[])[],
  bridgeGrid?: readonly (readonly boolean[])[],
  wilderness?: RuntimeWildernessLayer | null,
  options?: BuildMapBlitOptions
): PackedMapBlitPayload {
  const palette: string[] = [];
  const paletteIndexByFilename = new Map<string, number>();
  const initialCountCapacity = Math.max(
    INITIAL_PACKED_BLIT_CAPACITY,
    continent.width * continent.height * PACKED_BUFFER_GROWTH_FACTOR
  );
  let coords = new Int32Array(initialCountCapacity * PACKED_BLIT_STRIDE);
  let count = 0;

  const addBlit = (filename: string, px: number, py: number): void => {
    let paletteIdx = paletteIndexByFilename.get(filename);
    if (paletteIdx === undefined) {
      paletteIdx = palette.length;
      palette.push(filename);
      paletteIndexByFilename.set(filename, paletteIdx);
    }

    const requiredInts = (count + 1) * PACKED_BLIT_STRIDE;
    if (requiredInts > coords.length) {
      const grown = new Int32Array(coords.length * PACKED_BUFFER_GROWTH_FACTOR);
      grown.set(coords);
      coords = grown;
    }

    const base = count * PACKED_BLIT_STRIDE;
    coords[base] = paletteIdx;
    coords[base + 1] = px;
    coords[base + 2] = py;
    count++;
  };

  emitAllMapBlitLayers({
    continent,
    pois,
    pathGrid,
    bridgeGrid,
    wilderness,
    options,
    addBlit
  });

  const trimmed = coords.slice(0, count * PACKED_BLIT_STRIDE);
  return {
    palette,
    coordsBuffer: trimmed.buffer,
    count
  };
}
