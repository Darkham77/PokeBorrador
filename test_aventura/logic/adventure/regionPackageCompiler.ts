/**
 * test_aventura/logic/adventure/regionPackageCompiler.ts
 *
 * Pure browser-and-Node compiler transforming a compiled `AdventureWorldGraph`
 * and zone grid into a schema-validated `RegionPackage`.
 * Uses `globalThis.btoa` and `DataView` with zero Node `Buffer` dependencies.
 */

import type { DisplayText } from '@francogp/auditor';

import { resolveCroquisNodeToMapRouteId } from '@/data/world/adventureNodeMap';
import type { MapRouteId } from '@/data/world/map-assets';
import { parseRegionPackage } from '@/logic/adventure/regionPackage';
import type { OfficialZoneGrid } from '@/logic/adventure/zoneGrid';
import { CANVAS_TILE_SIZE, STUDIO_TILE_SIZE } from '@/logic/constants/worldMap';
import type {
  InterRegionLink,
  InterRegionLinkId,
  RegionBuilding,
  RegionBuildingId,
  RegionEdge,
  RegionEdgeId,
  RegionGateCondition,
  RegionGateRule,
  RegionId,
  RegionMapAssetId,
  RegionMapDimensions,
  RegionNode,
  RegionNodeId,
  RegionPackage,
  RegionTileCoord,
  RegionTileRect,
  RegionWorldPlacement,
  RegionZoneBinding,
  WorldHmId,
  WorldKeyItemId,
  WorldStoryFlagId
} from '@/types/world/regionPackage';

import type {
  AdventureWorldGraph,
  AdventureWorldNode,
  ContinentAdventureHmId
} from '../../types/adventure/continentAdventureTypes.ts';
import type {
  RouteGateCondition,
  RouteGateKeyItemId,
  RouteGateRule,
  RouteGateStoryFlagId
} from '../../types/adventure/routeGateTypes.ts';
import type { StudioInterRegionLinkDraft } from '../../types/map/canonicalPresetTypes.ts';
import type { RouteWaypoint } from '../../types/map/poiTypes.ts';
import type { TerritoryFlagEntry } from '../../types/map/studioEditorTypes.ts';
import { extractCityBuildingHotspots } from './continentAdventureGraph.ts';

const ALL_REGION_BADGES_COUNT = 8;
const BASE64_CHUNK_SIZE = 0x8000;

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

function clampTileToBounds(
  coord: { readonly x: number; readonly y: number },
  dimensions: RegionMapDimensions
): RegionTileCoord {
  return {
    x: clampInt(coord.x, 0, dimensions.widthTiles - 1),
    y: clampInt(coord.y, 0, dimensions.heightTiles - 1)
  };
}

function clampFloatCoordToBounds(
  coord: { readonly x: number; readonly y: number },
  dimensions: RegionMapDimensions
): RegionTileCoord {
  return {
    x: Math.max(0, Math.min(dimensions.widthTiles, coord.x)),
    y: Math.max(0, Math.min(dimensions.heightTiles, coord.y))
  };
}

function clampRectToBounds(
  rect: { readonly x: number; readonly y: number; readonly w: number; readonly h: number },
  dimensions: RegionMapDimensions
): RegionTileRect {
  const x = clampInt(rect.x, 0, dimensions.widthTiles - 1);
  const y = clampInt(rect.y, 0, dimensions.heightTiles - 1);
  const maxW = dimensions.widthTiles - x;
  const maxH = dimensions.heightTiles - y;
  return {
    x,
    y,
    w: Math.max(1, Math.min(maxW, Math.round(rect.w))),
    h: Math.max(1, Math.min(maxH, Math.round(rect.h)))
  };
}

function convertGateCondition(cond: RouteGateCondition): RegionGateCondition {
  switch (cond.kind) {
    case 'hm': {
      if (cond.hmId === 'Flauta') return { kind: 'item', itemId: 'pokeflute' };
      if (cond.hmId === 'Medallas') {
        return { kind: 'min_badges', count: ALL_REGION_BADGES_COUNT };
      }
      const mapped = HM_TO_WORLD_ID[cond.hmId];
      if (!mapped) {
        throw new Error(
          `[regionPackageCompiler] Unsupported HM id in gate condition: ${cond.hmId}`
        );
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

export function convertRouteGateRuleToRegionGateRule(
  rule: RouteGateRule,
  dimensions: RegionMapDimensions
): RegionGateRule {
  return {
    mode: rule.mode,
    ...(rule.scope ? { scope: rule.scope } : {}),
    conditions: rule.conditions.map(convertGateCondition),
    ...(rule.blockMessage ? { blockMessage: rule.blockMessage } : {}),
    ...(rule.obstaclePosition
      ? { obstacleTile: clampTileToBounds(rule.obstaclePosition, dimensions) }
      : {}),
    ...(rule.extraObstaclePositions && rule.extraObstaclePositions.length > 0
      ? {
          extraObstacleTiles: rule.extraObstaclePositions.map((pos) =>
            clampTileToBounds(pos, dimensions)
          )
        }
      : {}),
    ...(rule.allOf && rule.allOf.length > 0
      ? {
          allOf: rule.allOf.map((nested) =>
            convertRouteGateRuleToRegionGateRule(nested, dimensions)
          )
        }
      : {})
  };
}

export function convertInterRegionLinkDraftToPackageLink(
  draft: StudioInterRegionLinkDraft,
  fromRegionId: RegionId,
  dimensions: RegionMapDimensions
): InterRegionLink {
  return {
    id: draft.id as InterRegionLinkId,
    label: draft.label,
    kind: draft.kind,
    fromRegionId,
    fromNodeId: draft.fromNodeId as RegionNodeId,
    toRegionId: draft.toRegionId,
    toNodeId: draft.toNodeId as RegionNodeId,
    bidirectional: draft.bidirectional,
    distance: Math.max(1, draft.distance),
    ...(draft.arrivalFacing ? { arrivalFacing: draft.arrivalFacing } : {}),
    ...(draft.gate ? { gate: convertRouteGateRuleToRegionGateRule(draft.gate, dimensions) } : {})
  };
}

/**
 * Resolves studio territory flag entries (`targetKind: 'poi' | 'route'`) into a graph-node lookup
 * map using exact node IDs, promoted `route_<edgeId>` IDs, or canonical `MapRouteId` matching.
 */
export function resolveTerritoryFlagsMapForGraph(
  graphNodes: readonly AdventureWorldNode[],
  territoryFlags: readonly TerritoryFlagEntry[]
): Map<DisplayText, RouteWaypoint> {
  const nodesById = new Map(graphNodes.map((n) => [n.id, n]));
  const map = new Map<DisplayText, RouteWaypoint>();
  for (const flag of territoryFlags) {
    if (flag.targetKind === 'poi') {
      if (nodesById.has(flag.targetId)) {
        map.set(flag.targetId, flag.tile);
      }
      continue;
    }
    const promoted = nodesById.get(`route_${flag.targetId}`);
    if (promoted) {
      map.set(promoted.id, flag.tile);
      continue;
    }
    const targetMapRouteId =
      resolveCroquisNodeToMapRouteId(flag.targetId) ??
      resolveCroquisNodeToMapRouteId(`route_${flag.targetId}`);
    if (targetMapRouteId !== null) {
      const matched = graphNodes.find((n) => {
        const nodeRouteId =
          n.mapRouteIdOverride !== undefined
            ? n.mapRouteIdOverride
            : resolveCroquisNodeToMapRouteId(n.id);
        return nodeRouteId === targetMapRouteId;
      });
      if (matched) {
        map.set(matched.id, flag.tile);
      }
    }
  }
  return map;
}

function encodeBytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + BASE64_CHUNK_SIZE));
    let block = '';
    for (let j = 0; j < slice.length; j += 1) {
      block += String.fromCharCode(slice[j]!);
    }
    chunks.push(block);
  }
  return globalThis.btoa(chunks.join(''));
}

function encodeUint16LittleEndianBase64(arr: Uint16Array): string {
  const bytes = new Uint8Array(arr.length * Uint16Array.BYTES_PER_ELEMENT);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < arr.length; i++) {
    view.setUint16(i * Uint16Array.BYTES_PER_ELEMENT, arr[i]!, true);
  }
  return encodeBytesToBase64(bytes);
}

function normalizeWaypoints(
  points: readonly { readonly x: number; readonly y: number }[],
  fallbackStart: RegionTileCoord,
  fallbackEnd: RegionTileCoord,
  allowEmpty: boolean,
  dimensions: RegionMapDimensions
): readonly RegionTileCoord[] {
  const mapped = points.map((pt) => clampFloatCoordToBounds(pt, dimensions));
  if (mapped.length === 0) {
    return allowEmpty ? [] : [fallbackStart, fallbackEnd];
  }
  if (mapped.length === 1) {
    return [mapped[0]!, fallbackEnd];
  }
  return mapped;
}

export interface CompileRegionPackageOptions {
  readonly graph: AdventureWorldGraph;
  readonly regionId: RegionId;
  readonly displayName: DisplayText;
  readonly startNodeId: DisplayText;
  readonly mapAssetId: DisplayText;
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly worldPlacement: RegionWorldPlacement;
  readonly interRegionLinks?: readonly StudioInterRegionLinkDraft[];
  readonly territoryFlagsByNodeId?: ReadonlyMap<DisplayText, RouteWaypoint>;
  readonly zoneGrid: OfficialZoneGrid;
  readonly zoneBindings: readonly RegionZoneBinding[];
  readonly resolveMapRouteId: (node: AdventureWorldNode) => MapRouteId | null;
}

export function buildRegionPackageFromAdventureGraph(
  options: CompileRegionPackageOptions
): RegionPackage {
  const {
    graph,
    regionId,
    displayName,
    startNodeId,
    mapAssetId,
    widthTiles,
    heightTiles,
    worldPlacement,
    interRegionLinks = [],
    territoryFlagsByNodeId,
    zoneGrid,
    zoneBindings,
    resolveMapRouteId
  } = options;

  const dimensions: RegionMapDimensions = { widthTiles, heightTiles };
  const nodeIds = new Set<RegionNodeId>(graph.nodes.map((n) => n.id as RegionNodeId));
  if (!nodeIds.has(startNodeId as RegionNodeId)) {
    throw new Error(
      `[regionPackageCompiler] startNodeId "${startNodeId}" does not exist in compiled graph nodes.`
    );
  }

  const nodes: RegionNode[] = graph.nodes.map((n) => {
    const portals = n.portalAnchorsByNeighbor
      ? Object.entries(n.portalAnchorsByNeighbor)
          .filter(([neighborId]) => nodeIds.has(neighborId as RegionNodeId) && neighborId !== n.id)
          .map(([neighborId, anchor]) => ({
            neighborNodeId: neighborId as RegionNodeId,
            mouthTile: clampTileToBounds({ x: anchor.mouthX, y: anchor.mouthY }, dimensions)
          }))
      : undefined;

    const rawFlagTile = territoryFlagsByNodeId?.get(n.id) ?? n.territoryFlagTile;
    const territoryFlagTile = rawFlagTile
      ? clampFloatCoordToBounds(rawFlagTile, dimensions)
      : undefined;

    return {
      id: n.id as RegionNodeId,
      name: n.name,
      poiType: n.type,
      role: n.role,
      mapRouteId: resolveMapRouteId(n),
      tile: clampTileToBounds({ x: n.gridX, y: n.gridY }, dimensions),
      ...(territoryFlagTile ? { territoryFlagTile } : {}),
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
        boxes: (n.huntParcelBoxes ?? []).map((box) => clampRectToBounds(box, dimensions)),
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
        waypoints: normalizeWaypoints(
          e.waypoints,
          fromTile,
          toTile,
          e.isTransitCaveWarp,
          dimensions
        ),
        ...(e.reverseWaypoints && e.reverseWaypoints.length > 0
          ? {
              reverseWaypoints: normalizeWaypoints(
                e.reverseWaypoints,
                toTile,
                fromTile,
                e.isTransitCaveWarp,
                dimensions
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
        ...(e.gate ? { gate: convertRouteGateRuleToRegionGateRule(e.gate, dimensions) } : {})
      };
    });

  const buildings: RegionBuilding[] = [];
  const seenBuildingIds = new Set<string>();
  for (const node of graph.nodes) {
    const hotspots = extractCityBuildingHotspots(node);
    for (const h of hotspots) {
      if (seenBuildingIds.has(h.id)) continue;
      seenBuildingIds.add(h.id);
      const boundsTiles = clampRectToBounds(
        {
          x: Math.floor((h.pixelX - h.pixelW / 2) / CANVAS_TILE_SIZE),
          y: Math.floor((h.pixelY - h.pixelH / 2) / CANVAS_TILE_SIZE),
          w: Math.max(1, Math.round(h.pixelW / CANVAS_TILE_SIZE)),
          h: Math.max(1, Math.round(h.pixelH / CANVAS_TILE_SIZE))
        },
        dimensions
      );
      const doorTile = clampTileToBounds(
        {
          x: Math.floor(h.doorPixelX / CANVAS_TILE_SIZE),
          y: Math.floor(h.doorPixelY / CANVAS_TILE_SIZE)
        },
        dimensions
      );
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
        ...(h.gate ? { gate: convertRouteGateRuleToRegionGateRule(h.gate, dimensions) } : {})
      });
    }
  }

  const pkg: RegionPackage = {
    version: 1,
    regionId,
    displayName,
    mapImage: {
      mapAssetId: mapAssetId as RegionMapAssetId,
      rasterWidthPx: widthTiles * STUDIO_TILE_SIZE,
      rasterHeightPx: heightTiles * STUDIO_TILE_SIZE
    },
    dimensions,
    worldPlacement,
    startNodeId: startNodeId as RegionNodeId,
    nodes,
    edges,
    buildings,
    interRegionLinks: interRegionLinks.map((link) =>
      convertInterRegionLinkDraftToPackageLink(link, regionId, dimensions)
    ),
    navGridBase64: encodeUint16LittleEndianBase64(graph.navGrid.flags),
    zoneGridBase64: encodeBytesToBase64(zoneGrid.cells),
    zoneBindings
  };

  parseRegionPackage(pkg);
  return pkg;
}
