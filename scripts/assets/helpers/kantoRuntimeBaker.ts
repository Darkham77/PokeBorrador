/**
 * scripts/assets/helpers/kantoRuntimeBaker.ts
 *
 * Reusable baking helper for Official Kanto runtime assets (`RegionPackage`,
 * visual manifest, 16px/tile ground composite, and used canon WebP sprites)
 * plus shared 16px rasterization utilities consumed by `bake_region_runtime.ts`.
 */

import fs from 'node:fs/promises';
import path from 'node:path';

import type { DisplayText } from '@francogp/auditor';
import sharp from 'sharp';

import { resolveCroquisNodeToMapRouteId } from '../../../src/data/world/adventureNodeMap.ts';
import { TERRITORY_FLAG_WORLD_POS_BY_ROUTE } from '../../../src/data/world/territoryFlagPositions.ts';
import { CANVAS_TILE_SIZE, STUDIO_TILE_SIZE } from '../../../src/logic/constants/worldMap.ts';
import type { RegionZoneBinding } from '../../../src/types/world/regionPackage.ts';
import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_RASTER_TILE_KEY_PREFIX
} from '../../../test_aventura/data/map/officialKantoTileSemantics.ts';
import { buildAdventureWorldGraph } from '../../../test_aventura/logic/adventure/continentAdventureGraph.ts';
import {
  buildRegionPackageFromAdventureGraph,
  resolveTerritoryFlagsMapForGraph
} from '../../../test_aventura/logic/adventure/regionPackageCompiler.ts';
import {
  buildOfficialKantoZoneBindings,
  buildOfficialKantoZoneGrid
} from '../../../test_aventura/logic/adventure/zoneGrid.ts';
import { CANONICAL_ASSETS_BY_ID } from '../../../test_aventura/logic/map/canonicalAssetsRegistry.ts';
import { decodeFlippedSpriteKey } from '../../../test_aventura/logic/map/canvasImageLoader.ts';
import { buildMapBlitInstructions } from '../../../test_aventura/logic/map/canvasTileRenderer.ts';
import type { ContinentProjectExportPayload } from '../../../test_aventura/logic/map/continent/regionalPersistenceHelper.ts';
import { applySerializedEntityOverrides } from '../../../test_aventura/logic/map/continentEntityEditorEngine.ts';
import { compileOfficialKantoWorld } from '../../../test_aventura/logic/map/officialRasterWorldCompiler.ts';
import type {
  AdventureWorldEdge,
  AdventureWorldGraph,
  AdventureWorldNode
} from '../../../test_aventura/types/adventure/continentAdventureTypes.ts';
import type { StudioInterRegionLinkDraft } from '../../../test_aventura/types/map/canonicalPresetTypes.ts';
import type { RouteWaypoint } from '../../../test_aventura/types/map/poiTypes.ts';

export const SCALE_DIVISOR = CANVAS_TILE_SIZE / STUDIO_TILE_SIZE;
export const RGBA_CHANNELS = 4;
export const ALPHA_OPAQUE = 255;
const KANTO_CANVAS_W_PX = OFFICIAL_KANTO_GRID_WIDTH * STUDIO_TILE_SIZE;
const KANTO_CANVAS_H_PX = OFFICIAL_KANTO_GRID_HEIGHT * STUDIO_TILE_SIZE;

export const GATE_OBSTACLE_PREFAB_FILES: readonly string[] = [
  'poke_mon_snorlax_sleeping.png',
  'poke_tree_cuttable.png',
  'poke_rock_boulder_brown_large.png',
  'poke_signpost_wood.png',
  'poke_tree_sapling.png',
  'npc_sailor_south.png',
  'npc_scientist_south.png',
  'npc_biker_south.png',
  'npc_fisherman_south.png',
  'npc_camper_south.png',
  'npc_blackbelt_south.png'
];

export interface DecodedImageRgba {
  readonly data: Buffer;
  readonly width: number;
  readonly height: number;
}

export interface CanonAssetExportEntry {
  readonly physicalId: string;
  readonly flipX: boolean;
  readonly flipY: boolean;
}

export interface ExportUsedCanonSpritesResult {
  readonly canonAssets: Readonly<Record<string, CanonAssetExportEntry>>;
  readonly exportedPhysicalIds: ReadonlySet<string>;
}

export interface BakeOfficialKantoOptions {
  readonly outDir?: string;
  readonly territoryFlagsByNodeId?: ReadonlyMap<DisplayText, RouteWaypoint>;
  readonly displayName?: DisplayText;
  readonly startNodeId?: DisplayText;
  readonly interRegionLinks?: readonly StudioInterRegionLinkDraft[];
  readonly project?: ContinentProjectExportPayload;
}

export interface GraphVisualExtras {
  readonly nodeExtrasById: Readonly<
    Record<
      string,
      {
        readonly elevation: number;
        readonly tier: number;
        readonly progressionIndex: number;
        readonly tallGrassTiles: AdventureWorldNode['tallGrassTiles'];
        readonly waterHuntTiles: AdventureWorldNode['waterHuntTiles'];
        readonly urbanLayout?: AdventureWorldNode['urbanLayout'];
        readonly routeHotspots?: AdventureWorldNode['routeHotspots'];
        readonly isUnifiedCaveMassif?: boolean;
      }
    >
  >;
  readonly edgeExtrasById: Readonly<
    Record<
      string,
      {
        readonly requiresHm: AdventureWorldEdge['requiresHm'];
        readonly blockMsg: AdventureWorldEdge['blockMsg'];
        readonly rawGate?: AdventureWorldEdge['gate'];
        readonly isCompositeStitchedGate?: boolean;
      }
    >
  >;
}

/**
 * Serializes node and edge supplemental runtime metadata (`tallGrassTiles`, `urbanLayout`,
 * `routeHotspots`, `rawGate`, etc.) shared between Official Kanto and generic region bakers.
 */
export function buildGraphVisualExtras(graph: AdventureWorldGraph): GraphVisualExtras {
  const nodeExtrasById: Record<string, GraphVisualExtras['nodeExtrasById'][string]> = {};
  for (const node of graph.nodes) {
    nodeExtrasById[node.id] = {
      elevation: node.elevation,
      tier: node.tier,
      progressionIndex: node.progressionIndex,
      tallGrassTiles: node.tallGrassTiles,
      waterHuntTiles: node.waterHuntTiles,
      ...(node.urbanLayout ? { urbanLayout: node.urbanLayout } : {}),
      ...(node.routeHotspots ? { routeHotspots: node.routeHotspots } : {}),
      ...(node.isUnifiedCaveMassif ? { isUnifiedCaveMassif: true } : {})
    };
  }

  const edgeExtrasById: Record<string, GraphVisualExtras['edgeExtrasById'][string]> = {};
  for (const edge of graph.edges) {
    edgeExtrasById[edge.id] = {
      requiresHm: edge.requiresHm,
      blockMsg: edge.blockMsg,
      ...(edge.gate ? { rawGate: edge.gate } : {}),
      ...(edge.isCompositeStitchedGate ? { isCompositeStitchedGate: true } : {})
    };
  }

  return { nodeExtrasById, edgeExtrasById };
}

/**
 * Rasterizes studio-scale `MapBlitInstructions` into a 16px/tile RGBA buffer with optional
 * backdrop tile-offset subtraction.
 */
export async function rasterizeBlitInstructionsToRgba(
  repoRoot: string,
  canvasWPx: number,
  canvasHPx: number,
  instructions: readonly { readonly px: number; readonly py: number; readonly filename: string }[],
  originOffsetTiles = 0
): Promise<Buffer> {
  const groundRgba = Buffer.alloc(canvasWPx * canvasHPx * RGBA_CHANNELS);
  const spriteCache = new Map<string, DecodedImageRgba>();
  const offsetPx = originOffsetTiles * STUDIO_TILE_SIZE;

  for (const instr of instructions) {
    const dstX = Math.round(instr.px / SCALE_DIVISOR) - offsetPx;
    const dstY = Math.round(instr.py / SCALE_DIVISOR) - offsetPx;
    if (dstX >= canvasWPx || dstY >= canvasHPx) continue;
    const sprite = await loadDownscaledCanonSprite(repoRoot, spriteCache, instr.filename);
    if (!sprite) continue;
    if (dstX + sprite.width <= 0 || dstY + sprite.height <= 0) continue;
    alphaBlendTile(groundRgba, canvasWPx, canvasHPx, sprite, dstX, dstY);
  }

  return groundRgba;
}

export function alphaBlendTile(
  dest: Buffer,
  destW: number,
  destH: number,
  src: DecodedImageRgba,
  dstX: number,
  dstY: number
): void {
  for (let sy = 0; sy < src.height; sy++) {
    const dy = dstY + sy;
    if (dy < 0 || dy >= destH) continue;
    for (let sx = 0; sx < src.width; sx++) {
      const dx = dstX + sx;
      if (dx < 0 || dx >= destW) continue;
      const si = (sy * src.width + sx) * RGBA_CHANNELS;
      const sa = src.data[si + 3]!;
      if (sa === 0) continue;
      const di = (dy * destW + dx) * RGBA_CHANNELS;
      if (sa === ALPHA_OPAQUE) {
        dest[di] = src.data[si]!;
        dest[di + 1] = src.data[si + 1]!;
        dest[di + 2] = src.data[si + 2]!;
        dest[di + 3] = ALPHA_OPAQUE;
      } else {
        const inv = ALPHA_OPAQUE - sa;
        dest[di] = Math.round((src.data[si]! * sa + dest[di]! * inv) / ALPHA_OPAQUE);
        dest[di + 1] = Math.round((src.data[si + 1]! * sa + dest[di + 1]! * inv) / ALPHA_OPAQUE);
        dest[di + 2] = Math.round((src.data[si + 2]! * sa + dest[di + 2]! * inv) / ALPHA_OPAQUE);
        dest[di + 3] = Math.min(ALPHA_OPAQUE, dest[di + 3]! + sa);
      }
    }
  }
}

function copyRasterTile16(
  dest: Buffer,
  srcRaster: Buffer,
  sourceIndex: number,
  dstTileX: number,
  dstTileY: number
): void {
  const srcTileX = sourceIndex % OFFICIAL_KANTO_GRID_WIDTH;
  const srcTileY = Math.floor(sourceIndex / OFFICIAL_KANTO_GRID_WIDTH);
  const srcPxX = srcTileX * STUDIO_TILE_SIZE;
  const srcPxY = srcTileY * STUDIO_TILE_SIZE;
  const dstPxX = dstTileX * STUDIO_TILE_SIZE;
  const dstPxY = dstTileY * STUDIO_TILE_SIZE;

  for (let row = 0; row < STUDIO_TILE_SIZE; row++) {
    const srcStart = ((srcPxY + row) * KANTO_CANVAS_W_PX + srcPxX) * RGBA_CHANNELS;
    const dstStart = ((dstPxY + row) * KANTO_CANVAS_W_PX + dstPxX) * RGBA_CHANNELS;
    srcRaster.copy(dest, dstStart, srcStart, srcStart + STUDIO_TILE_SIZE * RGBA_CHANNELS);
  }
}

export async function loadDownscaledCanonSprite(
  repoRoot: string,
  cache: Map<string, DecodedImageRgba>,
  rawKey: string
): Promise<DecodedImageRgba | null> {
  const cached = cache.get(rawKey);
  if (cached) return cached;

  const {
    baseFile,
    flipX: adHocFlipX,
    flipY: adHocFlipY,
    rotationDeg
  } = decodeFlippedSpriteKey(rawKey);
  const baseId = baseFile.replace(/\.png$/i, '');
  const entry = CANONICAL_ASSETS_BY_ID[baseId as DisplayText];
  if (!entry) return null;

  const physicalEntry = entry.sourceAssetId
    ? CANONICAL_ASSETS_BY_ID[entry.sourceAssetId as DisplayText]
    : entry;
  if (!physicalEntry) return null;

  const filePath = path.resolve(repoRoot, 'test_aventura/assets', physicalEntry.runtimePath);
  const meta = await sharp(filePath).metadata();
  const w = Math.max(1, Math.round((meta.width ?? CANVAS_TILE_SIZE) / SCALE_DIVISOR));
  const h = Math.max(1, Math.round((meta.height ?? CANVAS_TILE_SIZE) / SCALE_DIVISOR));

  let pipeline = sharp(filePath).resize(w, h, { kernel: 'nearest' }).ensureAlpha();
  const effFlipX = Boolean(entry.flipX) !== adHocFlipX;
  const effFlipY = Boolean(entry.flipY) !== adHocFlipY;
  if (effFlipX) pipeline = pipeline.flop();
  if (effFlipY) pipeline = pipeline.flip();
  if (rotationDeg) pipeline = pipeline.rotate(rotationDeg);

  const { data, info } = await pipeline.raw().toBuffer({ resolveWithObject: true });
  const decoded: DecodedImageRgba = { data, width: info.width, height: info.height };
  cache.set(rawKey, decoded);
  return decoded;
}

export async function exportUsedCanonSpritesWebp(
  repoRoot: string,
  canonOutDir: string,
  usedCanonFiles: ReadonlySet<string>
): Promise<ExportUsedCanonSpritesResult> {
  await fs.mkdir(canonOutDir, { recursive: true });
  const canonAssets: Record<string, CanonAssetExportEntry> = {};
  const exportedPhysicalIds = new Set<string>();

  for (const rawName of [...usedCanonFiles].sort()) {
    const { baseFile } = decodeFlippedSpriteKey(rawName);
    const baseId = baseFile.replace(/\.png$/i, '');
    const entry = CANONICAL_ASSETS_BY_ID[baseId as DisplayText];
    if (!entry) {
      throw new Error(`Missing canonical asset entry for runtime sprite: ${baseFile}`);
    }
    const physicalEntry = entry.sourceAssetId
      ? CANONICAL_ASSETS_BY_ID[entry.sourceAssetId as DisplayText]
      : entry;
    if (!physicalEntry) {
      throw new Error(`Missing physical source entry for virtual asset: ${baseId}`);
    }
    canonAssets[baseId] = {
      physicalId: physicalEntry.id,
      flipX: Boolean(entry.flipX),
      flipY: Boolean(entry.flipY)
    };
    if (!exportedPhysicalIds.has(physicalEntry.id)) {
      exportedPhysicalIds.add(physicalEntry.id);
      const srcPng = path.resolve(repoRoot, 'test_aventura/assets', physicalEntry.runtimePath);
      const destWebp = path.join(canonOutDir, `${physicalEntry.id}.webp`);
      await sharp(srcPng).webp({ lossless: true }).toFile(destWebp);
    }
  }

  return { canonAssets, exportedPhysicalIds };
}

function buildOfficialKantoDefaultTerritoryFlags(
  nodes: readonly AdventureWorldNode[]
): Map<DisplayText, RouteWaypoint> {
  const territoryFlagsByNodeId = new Map<DisplayText, RouteWaypoint>();
  const seenMapRoutes = new Set<DisplayText>();
  const sortedNodes = [...nodes].sort((a, b) => {
    const aExact = /^kanto_r\d+$/.test(a.id) ? 0 : 1;
    const bExact = /^kanto_r\d+$/.test(b.id) ? 0 : 1;
    return aExact - bExact || a.id.localeCompare(b.id);
  });

  for (const node of sortedNodes) {
    const mapRouteId =
      node.mapRouteIdOverride !== undefined
        ? node.mapRouteIdOverride
        : resolveCroquisNodeToMapRouteId(node.id);
    if (!mapRouteId || seenMapRoutes.has(mapRouteId)) continue;
    const flagPos = TERRITORY_FLAG_WORLD_POS_BY_ROUTE[mapRouteId];
    if (!flagPos) continue;
    seenMapRoutes.add(mapRouteId);
    territoryFlagsByNodeId.set(node.id, { x: flagPos.tileX, y: flagPos.tileY });
  }

  return territoryFlagsByNodeId;
}

export async function bakeOfficialKantoRuntime(
  repoRoot: string,
  options?: BakeOfficialKantoOptions
): Promise<void> {
  const project = options?.project;
  if (
    project?.manualMapEdits &&
    (project.manualMapEdits.cells.length > 0 || (project.manualMapEdits.stairs?.length ?? 0) > 0)
  ) {
    throw new Error(
      '[kantoRuntimeBaker] Official Kanto projects with manual cell/stair terrain edits cannot be baked through the binary FireRed raster pipeline.'
    );
  }

  const officialDir = path.resolve(repoRoot, 'test_aventura/data/map/official_kanto');
  const [gridBytes, materialBytes, tileIdBuf, rawRasterObj] = await Promise.all([
    fs.readFile(path.join(officialDir, 'kanto_official_grid.bin')),
    fs.readFile(path.join(officialDir, 'kanto_official_material.bin')),
    fs.readFile(path.join(officialDir, 'kanto_official_tile_ids.bin')),
    sharp(path.resolve(repoRoot, 'test_aventura/assets/raw/kanto_full_official.png'))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  ]);

  const tileIds = new Uint16Array(
    tileIdBuf.buffer,
    tileIdBuf.byteOffset,
    OFFICIAL_KANTO_TOTAL_TILES
  );

  const compiled = compileOfficialKantoWorld(
    {
      gridBytes: new Uint8Array(gridBytes),
      materialBytes: new Uint8Array(materialBytes),
      tileIds
    },
    {
      fillerMode: project?.officialFillerMode ?? 'organic',
      fillerSeed: project?.officialFillerSeed
    }
  );

  const { result, organicFiller } = compiled;
  if (!organicFiller) {
    throw new Error('Expected organicFiller from compileOfficialKantoWorld');
  }

  const entityState = project?.entityOverrides
    ? applySerializedEntityOverrides(
        {
          pois: result.pois,
          routes: result.routeNetwork.edges,
          wilderness: result.wilderness,
          npcs: result.npcs ?? [],
          ledges: result.ledges ?? [],
          maritimeRockObstacles: result.routeNetwork.maritimeRockObstacles ?? [],
          microVignettes: result.microVignettes ?? []
        },
        project.entityOverrides
      )
    : {
        pois: result.pois,
        routes: result.routeNetwork.edges,
        wilderness: result.wilderness,
        npcs: result.npcs ?? [],
        ledges: result.ledges ?? [],
        maritimeRockObstacles: result.routeNetwork.maritimeRockObstacles ?? [],
        microVignettes: result.microVignettes ?? []
      };

  const graph = buildAdventureWorldGraph({
    mapKey: 'kanto_official',
    continent: result.continent,
    pois: entityState.pois,
    routes: entityState.routes,
    bridgeGrid: result.routeNetwork.bridgeGrid,
    pathGrid: result.routeNetwork.pathGrid,
    maritimeRockObstacles: entityState.maritimeRockObstacles,
    wilderness: entityState.wilderness,
    ledges: entityState.ledges,
    progressionObstacles: result.progressionObstacles,
    microVignettes: entityState.microVignettes,
    npcs: entityState.npcs
  });

  const zoneGrid = buildOfficialKantoZoneGrid();
  const zoneBindings: readonly RegionZoneBinding[] = buildOfficialKantoZoneBindings(
    graph.nodes,
    zoneGrid.cells
  );
  const projectFlagsMap =
    project?.regionMetadata && project.regionMetadata.territoryFlags.length > 0
      ? resolveTerritoryFlagsMapForGraph(graph.nodes, project.regionMetadata.territoryFlags)
      : undefined;
  const territoryFlagsByNodeId =
    options?.territoryFlagsByNodeId ??
    projectFlagsMap ??
    buildOfficialKantoDefaultTerritoryFlags(graph.nodes);

  const regionPackage = buildRegionPackageFromAdventureGraph({
    graph,
    regionId: project?.regionMetadata?.regionId ?? 'kanto',
    displayName: options?.displayName ?? project?.regionMetadata?.displayName ?? 'Kanto',
    startNodeId: options?.startNodeId ?? project?.regionMetadata?.startNodeId ?? graph.startNodeId,
    mapAssetId: 'kanto_official_ground',
    widthTiles: OFFICIAL_KANTO_GRID_WIDTH,
    heightTiles: OFFICIAL_KANTO_GRID_HEIGHT,
    worldPlacement: project?.regionMetadata?.worldPlacement ?? { offsetX: 0, offsetY: 0 },
    interRegionLinks: options?.interRegionLinks ?? project?.regionMetadata?.interRegionLinks ?? [],
    territoryFlagsByNodeId,
    zoneGrid,
    zoneBindings,
    resolveMapRouteId: (node) =>
      node.mapRouteIdOverride !== undefined
        ? node.mapRouteIdOverride
        : resolveCroquisNodeToMapRouteId(node.id)
  });

  const outDir = options?.outDir
    ? path.resolve(repoRoot, options.outDir)
    : path.resolve(repoRoot, 'public/assets/world/kanto');
  const canonOutDir = path.join(outDir, 'canon');
  await fs.mkdir(canonOutDir, { recursive: true });

  // 1. Composite 6560x6400 ground image (organic terrain + raster decals + FireRed remap)
  const backdrop = organicFiller.backdrop;
  const offset = backdrop.originOffsetTiles;
  const groundBlits = buildMapBlitInstructions(backdrop.continent, [], [], undefined, null, {
    bounds: {
      minX: offset,
      minY: offset,
      maxX: offset + OFFICIAL_KANTO_GRID_WIDTH - 1,
      maxY: offset + OFFICIAL_KANTO_GRID_HEIGHT - 1
    },
    groundBounds: {
      minX: offset,
      minY: offset,
      maxX: offset + OFFICIAL_KANTO_GRID_WIDTH - 1,
      maxY: offset + OFFICIAL_KANTO_GRID_HEIGHT - 1
    },
    summitRubble: false
  });

  const groundRgba = await rasterizeBlitInstructionsToRgba(
    repoRoot,
    KANTO_CANVAS_W_PX,
    KANTO_CANVAS_H_PX,
    groundBlits.instructions,
    offset
  );

  const standingFillerProps = [];
  for (const prop of organicFiller.fillerProps) {
    if (prop.prefabFile.startsWith(OFFICIAL_RASTER_TILE_KEY_PREFIX)) {
      const idx = Number(prop.prefabFile.slice(OFFICIAL_RASTER_TILE_KEY_PREFIX.length));
      if (Number.isInteger(idx) && idx >= 0 && idx < OFFICIAL_KANTO_TOTAL_TILES) {
        copyRasterTile16(groundRgba, rawRasterObj.data, idx, prop.x, prop.y);
      }
    } else {
      standingFillerProps.push(prop);
    }
  }

  for (let ty = 0; ty < OFFICIAL_KANTO_GRID_HEIGHT; ty++) {
    for (let tx = 0; tx < OFFICIAL_KANTO_GRID_WIDTH; tx++) {
      const srcIdx = backdrop.rasterTileRemap[ty * OFFICIAL_KANTO_GRID_WIDTH + tx]!;
      if (srcIdx >= 0) {
        copyRasterTile16(groundRgba, rawRasterObj.data, srcIdx, tx, ty);
      }
    }
  }

  await sharp(groundRgba, {
    raw: { width: KANTO_CANVAS_W_PX, height: KANTO_CANVAS_H_PX, channels: RGBA_CHANNELS }
  })
    .webp({ lossless: true })
    .toFile(path.join(outDir, 'kanto_official_ground.webp'));

  // 2. Collect and export ONLY canon sprites referenced at runtime by Kanto
  const usedCanonFiles = new Set<string>(GATE_OBSTACLE_PREFAB_FILES);
  for (const npc of entityState.npcs) usedCanonFiles.add(npc.prefabFile);
  for (const prop of entityState.wilderness?.props ?? []) usedCanonFiles.add(prop.prefabFile);
  for (const tree of organicFiller.fillerTrees) usedCanonFiles.add(tree.prefabFile);
  for (const prop of standingFillerProps) usedCanonFiles.add(prop.prefabFile);

  const { canonAssets, exportedPhysicalIds } = await exportUsedCanonSpritesWebp(
    repoRoot,
    canonOutDir,
    usedCanonFiles
  );

  // 3. Serialize supplemental node/edge extras & visual overlays
  const { nodeExtrasById, edgeExtrasById } = buildGraphVisualExtras(graph);

  const visualData = {
    version: 1,
    widthTiles: OFFICIAL_KANTO_GRID_WIDTH,
    heightTiles: OFFICIAL_KANTO_GRID_HEIGHT,
    groundImageAssetId: 'kanto_official_ground',
    rawPreviewBufferBase64: Buffer.from(organicFiller.rawPreviewBuffer).toString('base64'),
    tallGrassTileIds: [...graph.tallGrassTileIds],
    unbridgedWaterTileIds: [...graph.unbridgedWaterTileIds],
    gateInteriorTileIds: [...graph.gateInteriorTileIds],
    settlementInteriorKeys: [...(graph.settlementInteriorKeys ?? [])],
    npcs: entityState.npcs,
    staticProps: entityState.wilderness?.props ?? [],
    fillerTrees: organicFiller.fillerTrees,
    fillerProps: standingFillerProps,
    ledges: entityState.ledges,
    canonAssets,
    nodeExtrasById,
    edgeExtrasById
  };

  await Promise.all([
    fs.writeFile(
      path.join(outDir, 'kanto_official_package.json'),
      `${JSON.stringify(regionPackage, null, 2)}\n`,
      'utf8'
    ),
    fs.writeFile(
      path.join(outDir, 'kanto_official_visual.json'),
      `${JSON.stringify(visualData, null, 2)}\n`,
      'utf8'
    )
  ]);

  console.log(
    `[bake-kanto] Done! Nodes=${regionPackage.nodes.length}, Edges=${regionPackage.edges.length}, Buildings=${regionPackage.buildings.length}, CanonSprites=${exportedPhysicalIds.size} (${Object.keys(canonAssets).length} entries)`
  );
}
