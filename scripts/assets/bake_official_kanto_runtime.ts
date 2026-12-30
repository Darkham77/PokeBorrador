/**
 * scripts/assets/bake_official_kanto_runtime.ts
 *
 * Compiles the official 410x400 FireRed Kanto map into self-contained production
 * runtime artifacts under `public/assets/world/kanto/`:
 *   1. `kanto_official_package.json`: Validated `RegionPackage` (nodes, edges, buildings,
 *      little-endian `navGridBase64`, `zoneGridBase64`, `zoneBindings`).
 *   2. `kanto_official_visual.json`: Static overlay placements (NPCs, Cut bushes, filler
 *      trees/props, ledges, node/edge runtime extras, preview RGBA buffer, and canon flip map).
 *   3. `kanto_official_ground.webp`: Lossless 6560x6400 (16px/tile) composite of the organic
 *      ground terrain + FireRed raster tiles + forest stitch decals.
 *   4. `canon/*.webp`: Lossless WebP conversions of ONLY the canon sprites referenced at
 *      runtime by Kanto Official (NPCs, trees, props, and route-gate obstacles).
 */

import fs from 'node:fs/promises';
import path from 'node:path';

import type { DisplayText } from '@francogp/auditor';
import { defineCommand, runMain } from 'citty';
import sharp from 'sharp';

import { resolveCroquisNodeToMapRouteId } from '../../src/data/world/adventureNodeMap.ts';
import { parseRegionPackage } from '../../src/logic/adventure/regionPackage.ts';
import type {
  InterRegionLink,
  RegionBuilding,
  RegionBuildingId,
  RegionEdge,
  RegionEdgeId,
  RegionGateCondition,
  RegionGateRule,
  RegionNode,
  RegionNodeId,
  RegionPackage,
  RegionTileCoord,
  RegionTileRect,
  RegionZoneBinding,
  WorldHmId,
  WorldKeyItemId,
  WorldStoryFlagId
} from '../../src/types/world/regionPackage.ts';
import {
  OFFICIAL_KANTO_GRID_HEIGHT,
  OFFICIAL_KANTO_GRID_WIDTH,
  OFFICIAL_KANTO_TOTAL_TILES,
  OFFICIAL_RASTER_TILE_KEY_PREFIX
} from '../../test_aventura/data/map/officialKantoTileSemantics.ts';
import {
  buildAdventureWorldGraph,
  extractCityBuildingHotspots
} from '../../test_aventura/logic/adventure/continentAdventureGraph.ts';
import {
  buildOfficialKantoZoneGrid,
  ZONE_CODE_SAFE,
  ZONE_CODE_UNASSIGNED
} from '../../test_aventura/logic/adventure/zoneGrid.ts';
import { CANONICAL_ASSETS_BY_ID } from '../../test_aventura/logic/map/canonicalAssetsRegistry.ts';
import { decodeFlippedSpriteKey } from '../../test_aventura/logic/map/canvasImageLoader.ts';
import { buildMapBlitInstructions } from '../../test_aventura/logic/map/canvasTileRenderer.ts';
import { compileOfficialKantoWorld } from '../../test_aventura/logic/map/officialRasterWorldCompiler.ts';
import type {
  AdventureWorldEdge,
  AdventureWorldGraph,
  AdventureWorldNode,
  ContinentAdventureHmId
} from '../../test_aventura/types/adventure/continentAdventureTypes.ts';
import type {
  RouteGateCondition,
  RouteGateKeyItemId,
  RouteGateRule,
  RouteGateStoryFlagId
} from '../../test_aventura/types/adventure/routeGateTypes.ts';

const SOURCE_TILE_PX = 16;
const STUDIO_TILE_PX = 32;
const SCALE_DIVISOR = STUDIO_TILE_PX / SOURCE_TILE_PX;
const RGBA_CHANNELS = 4;
const BITS_PER_BYTE = 8;
const ALPHA_OPAQUE = 255;
const CANVAS_W_PX = OFFICIAL_KANTO_GRID_WIDTH * SOURCE_TILE_PX;
const CANVAS_H_PX = OFFICIAL_KANTO_GRID_HEIGHT * SOURCE_TILE_PX;

const GATE_OBSTACLE_PREFAB_FILES: readonly string[] = [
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

const HM_TO_WORLD_ID: Readonly<Record<ContinentAdventureHmId, WorldHmId | null>> = {
  Corte: 'cut',
  Surf: 'surf',
  Fuerza: 'strength',
  Torbellino: 'whirlpool',
  Cascada: 'waterfall',
  Flauta: null,
  Medallas: null,
  Vuelo: 'fly',
  Bicicleta: 'bicycle'
};

const KEY_ITEM_TO_WORLD_ID: Readonly<Record<RouteGateKeyItemId, WorldKeyItemId>> = {
  cana_pescar: 'fishing_rod',
  pokeflauta: 'pokeflute',
  ticket_ss_anne: 'ss_anne_ticket',
  silph_scope: 'silph_scope',
  pase_safari: 'safari_pass',
  llave_secreta: 'secret_key',
  tarjeta_magnetica: 'card_key',
  regadera: 'squirtbottle',
  pocion_secreta: 'secret_potion',
  ticket_ss_aqua: 'ss_aqua_ticket',
  tarjeta_radio: 'radio_card'
};

const STORY_FLAG_TO_WORLD_ID: Readonly<Record<RouteGateStoryFlagId, WorldStoryFlagId>> = {
  snorlax_despierto: 'snorlax_awake',
  snorlax_r12_cleared: 'snorlax_r12_cleared',
  snorlax_r16_cleared: 'snorlax_r16_cleared',
  guardia_azafran_agua: 'saffron_guard_drink',
  torre_pokemon_libre: 'pokemon_tower_cleared',
  silph_co_liberada: 'silph_co_cleared',
  liga_desbloqueada: 'league_unlocked',
  pozo_slowpoke_libre: 'slowpoke_well_cleared',
  sudowoodo_despejado: 'sudowoodo_cleared',
  faro_olivo_curado: 'olivine_lighthouse_cured',
  lago_furia_liberado: 'lake_of_rage_cleared',
  torre_radio_liberada: 'radio_tower_cleared',
  guarida_dragon_aprobada: 'dragons_den_passed',
  campeon_kanto: 'kanto_champion',
  campeon_johto: 'johto_champion'
};

function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function clampRectToWorld(rect: { x: number; y: number; w: number; h: number }): RegionTileRect {
  const x = clampInt(rect.x, 0, OFFICIAL_KANTO_GRID_WIDTH - 1);
  const y = clampInt(rect.y, 0, OFFICIAL_KANTO_GRID_HEIGHT - 1);
  const maxW = OFFICIAL_KANTO_GRID_WIDTH - x;
  const maxH = OFFICIAL_KANTO_GRID_HEIGHT - y;
  return {
    x,
    y,
    w: Math.max(1, Math.min(maxW, Math.round(rect.w))),
    h: Math.max(1, Math.min(maxH, Math.round(rect.h)))
  };
}

function clampTileToWorld(coord: { x: number; y: number }): RegionTileCoord {
  return {
    x: clampInt(coord.x, 0, OFFICIAL_KANTO_GRID_WIDTH - 1),
    y: clampInt(coord.y, 0, OFFICIAL_KANTO_GRID_HEIGHT - 1)
  };
}

function convertGateCondition(cond: RouteGateCondition): RegionGateCondition {
  switch (cond.kind) {
    case 'hm': {
      if (cond.hmId === 'Flauta') return { kind: 'item', itemId: 'pokeflute' };
      if (cond.hmId === 'Medallas') return { kind: 'min_badges', count: BITS_PER_BYTE };
      const mapped = HM_TO_WORLD_ID[cond.hmId];
      if (!mapped) {
        throw new Error(`Unsupported HM id in gate condition: ${cond.hmId}`);
      }
      return { kind: 'hm', hmId: mapped };
    }
    case 'min_badges':
      return { kind: 'min_badges', count: cond.count };
    case 'item':
      return { kind: 'item', itemId: KEY_ITEM_TO_WORLD_ID[cond.itemId] };
    case 'story_flag':
      return { kind: 'story_flag', flagId: STORY_FLAG_TO_WORLD_ID[cond.flagId] };
    case 'time_of_day':
      return { kind: 'time_of_day', allowed: [...cond.allowed] };
  }
}

function convertGateRule(rule: RouteGateRule): RegionGateRule {
  return {
    mode: rule.mode,
    ...(rule.scope ? { scope: rule.scope } : {}),
    conditions: rule.conditions.map(convertGateCondition),
    ...(rule.blockMessage ? { blockMessage: rule.blockMessage } : {}),
    ...(rule.obstaclePosition ? { obstacleTile: clampTileToWorld(rule.obstaclePosition) } : {}),
    ...(rule.extraObstaclePositions && rule.extraObstaclePositions.length > 0
      ? { extraObstacleTiles: rule.extraObstaclePositions.map(clampTileToWorld) }
      : {}),
    ...(rule.allOf && rule.allOf.length > 0 ? { allOf: rule.allOf.map(convertGateRule) } : {})
  };
}

function encodeUint16LittleEndianBase64(arr: Uint16Array): string {
  const bytes = new Uint8Array(arr.length * Uint16Array.BYTES_PER_ELEMENT);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < arr.length; i++) {
    view.setUint16(i * Uint16Array.BYTES_PER_ELEMENT, arr[i]!, true);
  }
  return Buffer.from(bytes).toString('base64');
}

function encodeUint8Base64(arr: Uint8Array): string {
  return Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength).toString('base64');
}

function normalizeWaypoints(
  points: readonly { x: number; y: number }[],
  fallbackStart: RegionTileCoord,
  fallbackEnd: RegionTileCoord,
  allowEmpty: boolean
): readonly RegionTileCoord[] {
  const mapped = points.map((pt) => ({
    x: Math.max(0, Math.min(OFFICIAL_KANTO_GRID_WIDTH, pt.x)),
    y: Math.max(0, Math.min(OFFICIAL_KANTO_GRID_HEIGHT, pt.y))
  }));
  if (mapped.length === 0) {
    return allowEmpty ? [] : [fallbackStart, fallbackEnd];
  }
  if (mapped.length === 1) {
    return [mapped[0]!, fallbackEnd];
  }
  return mapped;
}

function buildRegionPackageFromGraph(
  graph: AdventureWorldGraph,
  zoneCells: Uint8Array
): RegionPackage {
  const nodeIds = new Set<RegionNodeId>(graph.nodes.map((n) => n.id as RegionNodeId));

  const nodes: RegionNode[] = graph.nodes.map((n) => {
    const portals = n.portalAnchorsByNeighbor
      ? Object.entries(n.portalAnchorsByNeighbor)
          .filter(([neighborId]) => nodeIds.has(neighborId as RegionNodeId) && neighborId !== n.id)
          .map(([neighborId, anchor]) => ({
            neighborNodeId: neighborId as RegionNodeId,
            mouthTile: clampTileToWorld({ x: anchor.mouthX, y: anchor.mouthY })
          }))
      : undefined;

    return {
      id: n.id as RegionNodeId,
      name: n.name,
      poiType: n.type,
      role: n.role,
      mapRouteId: resolveCroquisNodeToMapRouteId(n.id),
      tile: clampTileToWorld({ x: n.gridX, y: n.gridY }),
      isFlyable: n.isFlyable,
      isOnWater: n.isOnWater,
      hasPokecenter: n.hasPokecenter,
      hasGym: n.hasGym,
      hasShop: n.hasShop,
      hasPort: n.hasPort,
      wildZones: {
        hasTallGrass: n.hasTallGrass,
        hasWaterHunt: n.hasWaterHunt,
        ...(n.fishingOverride ? { fishingOverride: n.fishingOverride } : {}),
        boxes: (n.huntParcelBoxes ?? []).map(clampRectToWorld),
        ...(n.huntAllowSurfForGrass !== undefined
          ? { allowSurfForGrass: n.huntAllowSurfForGrass }
          : {}),
        ...(n.huntAllowCoastalWaterMargin !== undefined
          ? { allowCoastalWaterMargin: n.huntAllowCoastalWaterMargin }
          : {})
      },
      ...(portals && portals.length > 0 ? { cavePortals: portals } : {})
    };
  });

  const nodesById = new Map(nodes.map((n) => [n.id, n]));

  const edges: RegionEdge[] = graph.edges
    .filter((e) => e.fromNodeId !== e.toNodeId)
    .map((e) => {
      const fromTile = nodesById.get(e.fromNodeId as RegionNodeId)?.tile ?? { x: 0, y: 0 };
      const toTile = nodesById.get(e.toNodeId as RegionNodeId)?.tile ?? { x: 0, y: 0 };
      return {
        id: e.id as RegionEdgeId,
        name: e.name,
        fromNodeId: e.fromNodeId as RegionNodeId,
        toNodeId: e.toNodeId as RegionNodeId,
        waypoints: normalizeWaypoints(e.waypoints, fromTile, toTile, e.isTransitCaveWarp),
        ...(e.reverseWaypoints && e.reverseWaypoints.length > 0
          ? {
              reverseWaypoints: normalizeWaypoints(
                e.reverseWaypoints,
                toTile,
                fromTile,
                e.isTransitCaveWarp
              )
            }
          : {}),
        distance: Math.max(1, e.distance),
        ...(e.routeNumber !== undefined && e.routeNumber >= 1
          ? { routeNumber: Math.round(e.routeNumber) }
          : {}),
        isSeaRoute: e.isSeaRoute,
        isWaterCrossing: e.isWaterCrossing,
        isTransitCaveWarp: e.isTransitCaveWarp,
        ...(e.isOneWayForward ? { isOneWayForward: true } : {}),
        ...(e.gate ? { gate: convertGateRule(e.gate) } : {})
      };
    });

  const buildings: RegionBuilding[] = [];
  const seenBuildingIds = new Set<string>();
  for (const node of graph.nodes) {
    const hotspots = extractCityBuildingHotspots(node);
    for (const h of hotspots) {
      if (seenBuildingIds.has(h.id)) continue;
      seenBuildingIds.add(h.id);
      const boundsTiles = clampRectToWorld({
        x: Math.floor((h.pixelX - h.pixelW / 2) / STUDIO_TILE_PX),
        y: Math.floor((h.pixelY - h.pixelH / 2) / STUDIO_TILE_PX),
        w: Math.max(1, Math.round(h.pixelW / STUDIO_TILE_PX)),
        h: Math.max(1, Math.round(h.pixelH / STUDIO_TILE_PX))
      });
      const doorTile = clampTileToWorld({
        x: Math.floor(h.doorPixelX / STUDIO_TILE_PX),
        y: Math.floor(h.doorPixelY / STUDIO_TILE_PX)
      });
      buildings.push({
        id: h.id as RegionBuildingId,
        nodeId: node.id as RegionNodeId,
        buildingType: h.buildingType,
        actionKind: h.actionKind,
        label: h.label,
        icon: h.icon,
        boundsTiles,
        doorTile,
        ...(h.warpTargetNodeId && nodeIds.has(h.warpTargetNodeId as RegionNodeId)
          ? { warpTargetNodeId: h.warpTargetNodeId as RegionNodeId }
          : {}),
        ...(h.gate ? { gate: convertGateRule(h.gate) } : {})
      });
    }
  }

  const usedZoneCodes = new Set<number>();
  for (let i = 0; i < zoneCells.length; i++) {
    const code = zoneCells[i]!;
    if (code !== ZONE_CODE_UNASSIGNED && code !== ZONE_CODE_SAFE) {
      usedZoneCodes.add(code);
    }
  }

  const zoneBindings: RegionZoneBinding[] = [...usedZoneCodes]
    .sort((a, b) => a - b)
    .map((zoneCode) => {
      const prefix = `kanto_r${zoneCode}`;
      const prefixedRoute = `route_${prefix}`;
      const canonicalId = `route${zoneCode}`;
      const match = graph.nodes.find(
        (n) =>
          !n.isPrimary &&
          (n.id === canonicalId ||
            n.id === prefix ||
            n.id.startsWith(`${prefix}_`) ||
            n.id === prefixedRoute ||
            n.id.startsWith(`${prefixedRoute}_`))
      );
      if (!match) {
        throw new Error(`No graph node found for zoneCode ${zoneCode}`);
      }
      return { zoneCode, nodeId: match.id as RegionNodeId };
    });

  const pkg: RegionPackage = {
    version: 1,
    regionId: 'kanto',
    displayName: 'Kanto',
    mapImage: {
      mapAssetId: 'kanto_official_ground',
      rasterWidthPx: CANVAS_W_PX,
      rasterHeightPx: CANVAS_H_PX
    },
    dimensions: {
      widthTiles: OFFICIAL_KANTO_GRID_WIDTH,
      heightTiles: OFFICIAL_KANTO_GRID_HEIGHT
    },
    worldPlacement: {
      offsetX: 0,
      offsetY: 0
    },
    startNodeId: graph.startNodeId as RegionNodeId,
    nodes,
    edges,
    buildings,
    interRegionLinks: [] satisfies readonly InterRegionLink[],
    navGridBase64: encodeUint16LittleEndianBase64(graph.navGrid.flags),
    zoneGridBase64: encodeUint8Base64(zoneCells),
    zoneBindings
  };

  parseRegionPackage(pkg);
  return pkg;
}

interface DecodedImageRgba {
  readonly data: Buffer;
  readonly width: number;
  readonly height: number;
}

function alphaBlendTile(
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
  const srcPxX = srcTileX * SOURCE_TILE_PX;
  const srcPxY = srcTileY * SOURCE_TILE_PX;
  const dstPxX = dstTileX * SOURCE_TILE_PX;
  const dstPxY = dstTileY * SOURCE_TILE_PX;

  for (let row = 0; row < SOURCE_TILE_PX; row++) {
    const srcStart = ((srcPxY + row) * CANVAS_W_PX + srcPxX) * RGBA_CHANNELS;
    const dstStart = ((dstPxY + row) * CANVAS_W_PX + dstPxX) * RGBA_CHANNELS;
    srcRaster.copy(dest, dstStart, srcStart, srcStart + SOURCE_TILE_PX * RGBA_CHANNELS);
  }
}

async function loadDownscaledCanonSprite(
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
  const w = Math.max(1, Math.round((meta.width ?? STUDIO_TILE_PX) / SCALE_DIVISOR));
  const h = Math.max(1, Math.round((meta.height ?? STUDIO_TILE_PX) / SCALE_DIVISOR));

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

async function bakeOfficialKantoRuntime(repoRoot: string): Promise<void> {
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
    { fillerMode: 'organic' }
  );

  const { result, organicFiller } = compiled;
  if (!organicFiller) {
    throw new Error('Expected organicFiller from compileOfficialKantoWorld');
  }

  const graph = buildAdventureWorldGraph({
    mapKey: 'kanto_official',
    continent: result.continent,
    pois: result.pois,
    routes: result.routeNetwork.edges,
    bridgeGrid: result.routeNetwork.bridgeGrid,
    pathGrid: result.routeNetwork.pathGrid,
    maritimeRockObstacles: result.routeNetwork.maritimeRockObstacles,
    wilderness: result.wilderness,
    ledges: result.ledges,
    progressionObstacles: result.progressionObstacles,
    microVignettes: result.microVignettes,
    npcs: result.npcs
  });

  const zoneGrid = buildOfficialKantoZoneGrid();
  const regionPackage = buildRegionPackageFromGraph(graph, zoneGrid.cells);

  const outDir = path.resolve(repoRoot, 'public/assets/world/kanto');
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

  const groundRgba = Buffer.alloc(CANVAS_W_PX * CANVAS_H_PX * RGBA_CHANNELS);
  const spriteCache = new Map<string, DecodedImageRgba>();

  for (const instr of groundBlits.instructions) {
    const dstX = Math.round(instr.px / SCALE_DIVISOR) - offset * SOURCE_TILE_PX;
    const dstY = Math.round(instr.py / SCALE_DIVISOR) - offset * SOURCE_TILE_PX;
    if (dstX >= CANVAS_W_PX || dstY >= CANVAS_H_PX) continue;
    const sprite = await loadDownscaledCanonSprite(repoRoot, spriteCache, instr.filename);
    if (!sprite) continue;
    if (dstX + sprite.width <= 0 || dstY + sprite.height <= 0) continue;
    alphaBlendTile(groundRgba, CANVAS_W_PX, CANVAS_H_PX, sprite, dstX, dstY);
  }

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
    raw: { width: CANVAS_W_PX, height: CANVAS_H_PX, channels: RGBA_CHANNELS }
  })
    .webp({ lossless: true })
    .toFile(path.join(outDir, 'kanto_official_ground.webp'));

  // 2. Collect and export ONLY canon sprites referenced at runtime by Kanto
  const usedCanonFiles = new Set<string>(GATE_OBSTACLE_PREFAB_FILES);
  for (const npc of result.npcs ?? []) usedCanonFiles.add(npc.prefabFile);
  for (const prop of result.wilderness.props) usedCanonFiles.add(prop.prefabFile);
  for (const tree of organicFiller.fillerTrees) usedCanonFiles.add(tree.prefabFile);
  for (const prop of standingFillerProps) usedCanonFiles.add(prop.prefabFile);

  const canonAssets: Record<
    string,
    { readonly physicalId: string; readonly flipX: boolean; readonly flipY: boolean }
  > = {};
  const exportedPhysicalIds = new Set<string>();

  for (const rawName of [...usedCanonFiles].sort()) {
    const { baseFile } = decodeFlippedSpriteKey(rawName);
    const baseId = baseFile.replace(/\.png$/i, '');
    const entry = CANONICAL_ASSETS_BY_ID[baseId as DisplayText];
    if (!entry) {
      throw new Error(`Missing canonical asset entry for Kanto runtime sprite: ${baseFile}`);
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

  // 3. Serialize supplemental node/edge extras & visual overlays
  const nodeExtrasById: Record<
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
  > = {};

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

  const edgeExtrasById: Record<
    string,
    {
      readonly requiresHm: AdventureWorldEdge['requiresHm'];
      readonly blockMsg: AdventureWorldEdge['blockMsg'];
      readonly rawGate?: AdventureWorldEdge['gate'];
      readonly isCompositeStitchedGate?: boolean;
    }
  > = {};

  for (const edge of graph.edges) {
    edgeExtrasById[edge.id] = {
      requiresHm: edge.requiresHm,
      blockMsg: edge.blockMsg,
      ...(edge.gate ? { rawGate: edge.gate } : {}),
      ...(edge.isCompositeStitchedGate ? { isCompositeStitchedGate: true } : {})
    };
  }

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
    npcs: result.npcs ?? [],
    staticProps: result.wilderness.props,
    fillerTrees: organicFiller.fillerTrees,
    fillerProps: standingFillerProps,
    ledges: result.ledges ?? [],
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

const command = defineCommand({
  meta: {
    name: 'bake-official-kanto-runtime',
    description:
      'Compiles Official Kanto into public/assets/world/kanto/ runtime RegionPackage, ground WebP, and canon WebP sprites'
  },
  args: {},
  async run() {
    await bakeOfficialKantoRuntime(process.cwd());
  }
});

runMain(command);
