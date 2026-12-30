/**
 * src/logic/adventure/adventureGraphConsolidation.ts
 *
 * LAYER 1 & LAYER 2 MACRO GRAPH CONSOLIDATION PASSES
 *
 * Pure, deterministic topology passes executed at the end of `buildAdventureWorldGraph()`:
 *   1. `collapseDualPortalCaves`: Merges paired `cave_entrance` portals sharing a `transitPairId`
 *      into a single unified cave massif POI (`isUnifiedCaveMassif: true`) while preserving exact
 *      per-neighbor entry/exit mouth coordinates in `portalAnchorsByNeighbor`.
 *   2. `absorbRouteLandmarksAndUnderground`: Absorbs single-building roadside `water_landmark` POIs
 *      and paired Saffron Underground Path portals into their host route's `routeHotspots`, keeping
 *      direct `isTransitCaveWarp` edges between Underground-linked routes so multi-hop pathfinding
 *      stays 100% reachable with zero macro-map clutter labels.
 */

import type { DisplayText } from '@francogp/auditor';

import type { WorldNavigationGrid } from '@/logic/adventure/worldNavigationGrid';
import { CANVAS_TILE_SIZE } from '@/logic/constants/worldMap';
import type {
  AdventureBuildingActionKind,
  ContinentAdventureBuildingHotspot,
  ContinentAdventureHmId,
  AdventureWorldEdge,
  AdventureWorldNode,
  CavePortalAnchor
} from '@/types/world/continentAdventureTypes';
import type { POINode, UrbanBuildingPlacement, UrbanBuildingType } from '@/types/world/poiTypes';
import type { RouteGateRule } from '@/types/world/routeGateTypes';

const HALF_TILE_PX = CANVAS_TILE_SIZE / 2;
const MAX_ISOLATED_LANDMARK_HOST_DIST_TILES = 60;
const UNDERGROUND_PREFIX = 'underground_';
const R16_FLY_HOUSE_ID = 'kanto_r16_fly_house';
const R16_FLY_HOUSE_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'hm', hmId: 'Corte' }],
  blockMessage: 'Un arbusto bloquea el acceso a la Casa de Vuelo en Ruta 16. Necesitas MO01 Corte.',
  obstaclePosition: { x: 144, y: 152 }
};
const MAX_SHARED_MASSIF_PORTAL_DIST_TILES = 55;
const MIN_CAVE_PIN_SETTLEMENT_CLEARANCE_TILES = 10;
const MAX_CAVE_PIN_SEARCH_RADIUS_TILES = 30;
const MAX_NORTH_MOUTH_RIDGE_SCAN_TILES = 12;

const CANONICAL_WATER_CAVE_IDS: ReadonlySet<DisplayText> = new Set([
  // Kanto
  'seafoam_islands',
  'cerulean_cave',
  // Johto
  'union_cave',
  'dark_cave',
  'mt_mortar',
  'whirl_islands',
  'slowpoke_well',
  'dragons_den',
  'tohjo_falls'
]);

const CANONICAL_DRY_CAVE_IDS: ReadonlySet<DisplayText> = new Set([
  // Kanto
  'mt_moon',
  'digletts_cave',
  'rock_tunnel',
  'victory_road',
  'pokemon_tower',
  'cinnabar_mansion',
  // Johto
  'ice_path'
]);

export interface BuildingHotspotMeta {
  readonly actionKind: AdventureBuildingActionKind;
  readonly label: DisplayText;
  readonly icon: DisplayText;
}

export const BUILDING_HOTSPOT_META: Readonly<
  Record<UrbanBuildingType, BuildingHotspotMeta | null>
> = {
  pokecenter: { actionKind: 'heal', label: 'Centro Pokémon', icon: '🏥' },
  gym: { actionKind: 'gym_battle', label: 'Gimnasio Pokémon', icon: '🏟️' },
  pokemart: { actionKind: 'shop', label: 'Tienda Pokémon', icon: '🛒' },
  dept_store: { actionKind: 'shop', label: 'Centro Comercial', icon: '🏬' },
  pokemon_league: { actionKind: 'league_challenge', label: 'Liga Pokémon', icon: '🏆' },
  lab: { actionKind: 'lab_visit', label: 'Laboratorio', icon: '🔬' },
  cinnabar_lab: { actionKind: 'lab_visit', label: 'Laboratorio Pokémon', icon: '🔬' },
  daycare: { actionKind: 'daycare', label: 'Guardería Pokémon', icon: '🥚' },
  bike_shop: { actionKind: 'bike_shop', label: 'Tienda de Bicis', icon: '🚲' },
  safari_zone_gate: { actionKind: 'safari_gate', label: 'Zona Safari', icon: '🌿' },
  museum: { actionKind: 'landmark_info', label: 'Museo', icon: '🏛️' },
  game_corner: { actionKind: 'landmark_info', label: 'Casino', icon: '🎰' },
  corp_tower: { actionKind: 'landmark_info', label: 'Silph S.A.', icon: '🏢' },
  dojo: { actionKind: 'gym_battle', label: 'Dojo Karate', icon: '🥋' },
  tower: { actionKind: 'landmark_info', label: 'Torre Pokémon', icon: '🗼' },
  power_plant: { actionKind: 'landmark_info', label: 'Central Energía', icon: '⚡' },
  cinnabar_mansion: { actionKind: 'landmark_info', label: 'Mansión Pokémon', icon: '🏚️' },
  fan_club: { actionKind: 'landmark_info', label: 'Club de Fans', icon: '⭐' },
  fishing_house: { actionKind: 'landmark_info', label: 'Casa del Pescador', icon: '🎣' },
  house: null,
  condo: null,
  checkpoint_gate: null
};

export interface GraphConsolidationInput {
  readonly nodesById: ReadonlyMap<DisplayText, AdventureWorldNode>;
  readonly edges: readonly AdventureWorldEdge[];
  readonly rawPoisById: ReadonlyMap<DisplayText, POINode>;
  readonly heightmap?: readonly (readonly number[])[];
  readonly navGrid?: WorldNavigationGrid;
}

export interface GraphConsolidationResult {
  readonly nodesById: Map<DisplayText, AdventureWorldNode>;
  readonly edges: AdventureWorldEdge[];
}

interface CavePairGroup {
  readonly pairId: DisplayText;
  readonly entryNode: AdventureWorldNode;
  readonly exitNode: AdventureWorldNode;
}

const DIRECTIONAL_ONLY_PAREN_RE = /\s*\((?:Oeste|Este|Norte|Sur|Entrada|Salida)\)\s*$/i;
const DIRECTIONAL_ROUTE_PAREN_RE =
  /\s*\((?:Oeste|Este|Norte|Sur|Entrada|Salida)\s*·\s*Ruta\s+\d+[^)]*\)\s*$/i;
const DIRECTIONAL_SUBTITLE_PAREN_RE =
  /\s*\((?:Oeste|Este|Norte|Sur|Entrada|Salida)\s*·\s*([^)]+)\)\s*$/i;
const ROUTE_PAREN_SUFFIX_RE = /\s*\(Ruta\s+\d+[^)]*\)\s*$/i;
const ROUTE_NUMBER_NAME_RE = /\bRuta\s+(\d+)\b/i;
const ROUTE_NUMBER_ID_RE = /_r(\d+)(?:_|$)/i;
const AUXILIARY_SPUR_STOP_RE = /(?:_link|_gate_approach|_gate_link)$/i;

function isAuxiliarySpurStop(node: AdventureWorldNode): boolean {
  return node.role === 'route_stop' && AUXILIARY_SPUR_STOP_RE.test(node.id);
}

function preferPrimaryRouteStops(
  stops: readonly AdventureWorldNode[]
): readonly AdventureWorldNode[] {
  const primary = stops.filter((n) => !isAuxiliarySpurStop(n));
  return primary.length > 0 ? primary : stops;
}

function stripCavePortalSuffix(name: DisplayText): DisplayText {
  const withoutDirOnly = name.replace(DIRECTIONAL_ONLY_PAREN_RE, '');
  const withoutDirRoute = withoutDirOnly.replace(DIRECTIONAL_ROUTE_PAREN_RE, '');
  const cleaned = withoutDirRoute.replace(DIRECTIONAL_SUBTITLE_PAREN_RE, ' ($1)').trim();
  return cleaned.length > 0 ? cleaned : name;
}

function extractShortRouteLabel(name: DisplayText): DisplayText {
  const match = ROUTE_NUMBER_NAME_RE.exec(name);
  if (match?.[1]) {
    return `Ruta ${match[1]}`;
  }
  return name;
}

function toPortalAnchor(node: AdventureWorldNode): CavePortalAnchor {
  return {
    mouthX: node.gridX,
    mouthY: node.gridY,
    mouthPixelX: node.pixelX,
    mouthPixelY: node.pixelY
  };
}

function collectPairedCaves(
  nodesById: ReadonlyMap<DisplayText, AdventureWorldNode>,
  rawPoisById: ReadonlyMap<DisplayText, POINode>
): CavePairGroup[] {
  const grouped = new Map<DisplayText, { node: AdventureWorldNode; poi: POINode }[]>();

  for (const node of nodesById.values()) {
    if (node.type !== 'cave_entrance') continue;
    const rawPoi = rawPoisById.get(node.id);
    const pairId = rawPoi?.transitPairId;
    if (!pairId || pairId.startsWith(UNDERGROUND_PREFIX)) continue;
    const list = grouped.get(pairId) ?? [];
    list.push({ node, poi: rawPoi });
    grouped.set(pairId, list);
  }

  const pairs: CavePairGroup[] = [];
  for (const [pairId, members] of grouped) {
    if (members.length !== 2) continue;
    const first = members[0]!;
    const second = members[1]!;
    const entryFirst =
      Boolean(first.poi.isTransitCaveEntry) || Boolean(second.poi.isTransitCaveExit);
    pairs.push({
      pairId,
      entryNode: entryFirst ? first.node : second.node,
      exitNode: entryFirst ? second.node : first.node
    });
  }
  return pairs;
}

function isMountainCell(
  heightmap: readonly (readonly number[])[] | undefined,
  x: number,
  y: number
): boolean {
  if (!heightmap || y < 0 || y >= heightmap.length) return false;
  const row = heightmap[y];
  if (!row || x < 0 || x >= row.length) return false;
  return (row[x] ?? 0) > 0;
}

function isInsidePoiParcel(x: number, y: number, rawPoi: POINode | undefined): boolean {
  const box = rawPoi?.parcelBox;
  if (!box) return false;
  return x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h;
}

function isClearOfSettlementPois(
  x: number,
  y: number,
  avoidedNodes: readonly AdventureWorldNode[],
  rawPoisById: ReadonlyMap<DisplayText, POINode>,
  minClearance: number
): boolean {
  for (const other of avoidedNodes) {
    if (isInsidePoiParcel(x, y, rawPoisById.get(other.id))) return false;
    if (minClearance > 0 && Math.hypot(x - other.gridX, y - other.gridY) < minClearance) {
      return false;
    }
  }
  return true;
}

function findNearestMountainCell(
  originX: number,
  originY: number,
  heightmap: readonly (readonly number[])[] | undefined,
  isAllowed: (x: number, y: number) => boolean,
  maxRadius: number
): { readonly gridX: number; readonly gridY: number } | null {
  if (!heightmap || heightmap.length === 0) return null;
  let best: { readonly gridX: number; readonly gridY: number } | null = null;
  let bestDist = Infinity;

  for (let r = 0; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = originX + dx;
        const ny = originY + dy;
        if (!isMountainCell(heightmap, nx, ny) || !isAllowed(nx, ny)) continue;
        const dist = Math.hypot(dx, dy);
        if (dist < bestDist) {
          bestDist = dist;
          best = { gridX: nx, gridY: ny };
        }
      }
    }
    if (best !== null) return best;
  }
  return null;
}

function resolveFarCavePin(
  entryNode: AdventureWorldNode,
  exitNode: AdventureWorldNode,
  heightmap: readonly (readonly number[])[] | undefined,
  avoidedNodes: readonly AdventureWorldNode[],
  rawPoisById: ReadonlyMap<DisplayText, POINode>
): { readonly gridX: number; readonly gridY: number } {
  const northMouth = entryNode.gridY <= exitNode.gridY ? entryNode : exitNode;
  const isStrictClear = (x: number, y: number): boolean =>
    isClearOfSettlementPois(
      x,
      y,
      avoidedNodes,
      rawPoisById,
      MIN_CAVE_PIN_SETTLEMENT_CLEARANCE_TILES
    );

  for (let dy = 1; dy <= MAX_NORTH_MOUTH_RIDGE_SCAN_TILES; dy++) {
    const ny = northMouth.gridY - dy;
    if (isMountainCell(heightmap, northMouth.gridX, ny) && isStrictClear(northMouth.gridX, ny)) {
      return { gridX: northMouth.gridX, gridY: ny };
    }
  }

  const nearNorth = findNearestMountainCell(
    northMouth.gridX,
    Math.max(0, northMouth.gridY - 2),
    heightmap,
    isStrictClear,
    MAX_CAVE_PIN_SEARCH_RADIUS_TILES
  );
  if (nearNorth) return nearNorth;

  return { gridX: northMouth.gridX, gridY: Math.max(0, northMouth.gridY - 2) };
}

function resolveUnifiedCavePinCoords(
  entryNode: AdventureWorldNode,
  exitNode: AdventureWorldNode,
  heightmap: readonly (readonly number[])[] | undefined,
  avoidedNodes: readonly AdventureWorldNode[],
  rawPoisById: ReadonlyMap<DisplayText, POINode>
): { readonly gridX: number; readonly gridY: number } {
  const portalDist = Math.hypot(exitNode.gridX - entryNode.gridX, exitNode.gridY - entryNode.gridY);
  if (portalDist > MAX_SHARED_MASSIF_PORTAL_DIST_TILES) {
    return resolveFarCavePin(entryNode, exitNode, heightmap, avoidedNodes, rawPoisById);
  }

  const midX = Math.round((entryNode.gridX + exitNode.gridX) / 2);
  const midY = Math.round((entryNode.gridY + exitNode.gridY) / 2);

  const strictCell = findNearestMountainCell(
    midX,
    midY,
    heightmap,
    (x, y) =>
      isClearOfSettlementPois(
        x,
        y,
        avoidedNodes,
        rawPoisById,
        MIN_CAVE_PIN_SETTLEMENT_CLEARANCE_TILES
      ),
    MAX_CAVE_PIN_SEARCH_RADIUS_TILES
  );
  if (strictCell) return strictCell;

  const relaxedCell = findNearestMountainCell(
    midX,
    midY,
    heightmap,
    (x, y) => isClearOfSettlementPois(x, y, avoidedNodes, rawPoisById, 0),
    MAX_CAVE_PIN_SEARCH_RADIUS_TILES
  );
  if (relaxedCell) return relaxedCell;

  return { gridX: midX, gridY: midY };
}

function isCaveDungeonNode(node: AdventureWorldNode): boolean {
  return Boolean(node.isUnifiedCaveMassif) || node.role === 'cave' || node.type === 'cave_entrance';
}

function pickCleanFallbackTile(
  originX: number,
  originY: number,
  navGrid?: WorldNavigationGrid
): { readonly x: number; readonly y: number } {
  const candidates: readonly { readonly x: number; readonly y: number }[] = [
    { x: originX, y: originY + 1 },
    { x: originX, y: originY - 1 },
    { x: originX + 1, y: originY },
    { x: originX - 1, y: originY },
    { x: originX, y: originY }
  ];
  for (const cand of candidates) {
    if (
      navGrid &&
      (!navGrid.isInBounds(cand.x, cand.y) ||
        navGrid.isSolidBlocked(cand.x, cand.y) ||
        navGrid.hasNpc(cand.x, cand.y))
    ) {
      continue;
    }
    return cand;
  }
  return { x: originX, y: originY };
}

function buildFallbackCaveWaterTile(
  node: AdventureWorldNode,
  navGrid?: WorldNavigationGrid
): {
  readonly x: number;
  readonly y: number;
} {
  const portals = node.portalAnchorsByNeighbor ? Object.values(node.portalAnchorsByNeighbor) : [];
  if (portals.length > 0) {
    const first = portals[0]!;
    return pickCleanFallbackTile(first.mouthX, first.mouthY, navGrid);
  }
  return pickCleanFallbackTile(node.gridX, node.gridY, navGrid);
}

function applyCanonicalCaveHuntCapabilities(
  nodesById: Map<DisplayText, AdventureWorldNode>,
  rawPoisById: ReadonlyMap<DisplayText, POINode>,
  navGrid?: WorldNavigationGrid
): void {
  for (const [id, node] of nodesById) {
    const fishingOverride = rawPoisById.get(id)?.fishingOverride;
    if (isCaveDungeonNode(node)) {
      const hasCanonicalWater = CANONICAL_WATER_CAVE_IDS.has(id);
      const isCanonicalDry = CANONICAL_DRY_CAVE_IDS.has(id);
      const baseHasWater = hasCanonicalWater ? true : isCanonicalDry ? false : node.hasWaterHunt;
      const hasWaterHunt =
        fishingOverride === 'deny' ? false : fishingOverride === 'allow' ? true : baseHasWater;
      const cleanExistingWater = navGrid
        ? node.waterHuntTiles.filter(
            (t) => !navGrid.isSolidBlocked(t.x, t.y) && !navGrid.hasNpc(t.x, t.y)
          )
        : node.waterHuntTiles;
      const waterHuntTiles = !hasWaterHunt
        ? []
        : cleanExistingWater.length > 0
          ? cleanExistingWater
          : [buildFallbackCaveWaterTile(node, navGrid)];
      nodesById.set(id, {
        ...node,
        hasTallGrass: true,
        hasWaterHunt,
        tallGrassTiles: node.isUnifiedCaveMassif ? [] : node.tallGrassTiles,
        waterHuntTiles
      });
      continue;
    }

    if (fishingOverride === 'deny' && (node.hasWaterHunt || node.waterHuntTiles.length > 0)) {
      nodesById.set(id, {
        ...node,
        hasWaterHunt: false,
        waterHuntTiles: []
      });
    } else if (
      fishingOverride === 'allow' &&
      (!node.hasWaterHunt || node.waterHuntTiles.length === 0)
    ) {
      nodesById.set(id, {
        ...node,
        hasWaterHunt: true,
        waterHuntTiles:
          node.waterHuntTiles.length > 0
            ? node.waterHuntTiles
            : [pickCleanFallbackTile(node.gridX, node.gridY, navGrid)]
      });
    }
  }
}

/**
 * Layer 1 Consolidation:
 * Merges every dual-portal `cave_entrance` pair (sharing `transitPairId`, excluding underground paths)
 * into 1 single unified massif node placed cleanly on a mountain ridge cell (never on top of another
 * settlement/building POI), mapping every connected neighbor to its exact entry/exit `CavePortalAnchor`,
 * and enforces canonical Kanto/Johto cave encounter capabilities on all cave dungeons.
 */
export function collapseDualPortalCaves(input: GraphConsolidationInput): GraphConsolidationResult {
  const pairs = collectPairedCaves(input.nodesById, input.rawPoisById);
  if (pairs.length === 0) {
    const nextNodes = new Map(input.nodesById);
    applyCanonicalCaveHuntCapabilities(nextNodes, input.rawPoisById, input.navGrid);
    return {
      nodesById: nextNodes,
      edges: [...input.edges]
    };
  }

  const remapOldIdToUnified = new Map<DisplayText, DisplayText>();
  const anchorByOldPortalId = new Map<DisplayText, CavePortalAnchor>();
  const anchorsByUnifiedId = new Map<DisplayText, Record<DisplayText, CavePortalAnchor>>();

  for (const pair of pairs) {
    remapOldIdToUnified.set(pair.entryNode.id, pair.pairId);
    remapOldIdToUnified.set(pair.exitNode.id, pair.pairId);
    anchorByOldPortalId.set(pair.entryNode.id, toPortalAnchor(pair.entryNode));
    anchorByOldPortalId.set(pair.exitNode.id, toPortalAnchor(pair.exitNode));
    anchorsByUnifiedId.set(pair.pairId, {});
  }

  const rewiredEdges: AdventureWorldEdge[] = [];
  for (const edge of input.edges) {
    const mappedFrom = remapOldIdToUnified.get(edge.fromNodeId) ?? edge.fromNodeId;
    const mappedTo = remapOldIdToUnified.get(edge.toNodeId) ?? edge.toNodeId;

    // Drop internal cave-to-cave warp edge connecting the two collapsed portals
    if (mappedFrom === mappedTo) continue;

    const fromPortalAnchor = anchorByOldPortalId.get(edge.fromNodeId);
    if (fromPortalAnchor) {
      anchorsByUnifiedId.get(mappedFrom)![mappedTo] = fromPortalAnchor;
    }
    const toPortalAnchor = anchorByOldPortalId.get(edge.toNodeId);
    if (toPortalAnchor) {
      anchorsByUnifiedId.get(mappedTo)![mappedFrom] = toPortalAnchor;
    }

    if (mappedFrom === edge.fromNodeId && mappedTo === edge.toNodeId) {
      rewiredEdges.push(edge);
    } else {
      rewiredEdges.push({
        ...edge,
        fromNodeId: mappedFrom,
        toNodeId: mappedTo
      });
    }
  }

  const avoidedNodes: AdventureWorldNode[] = [];
  for (const node of input.nodesById.values()) {
    if (node.role === 'settlement' || node.role === 'landmark' || Boolean(node.urbanLayout)) {
      avoidedNodes.push(node);
    }
  }

  const nextNodes = new Map<DisplayText, AdventureWorldNode>(input.nodesById);
  for (const pair of pairs) {
    const { entryNode, exitNode, pairId } = pair;
    nextNodes.delete(entryNode.id);
    nextNodes.delete(exitNode.id);

    const pin = resolveUnifiedCavePinCoords(
      entryNode,
      exitNode,
      input.heightmap,
      avoidedNodes,
      input.rawPoisById
    );

    const mergedFlagTile = entryNode.territoryFlagTile ?? exitNode.territoryFlagTile;
    const mergedMapRouteIdOverride =
      entryNode.mapRouteIdOverride !== undefined
        ? entryNode.mapRouteIdOverride
        : exitNode.mapRouteIdOverride;

    const unifiedNode: AdventureWorldNode = {
      id: pairId,
      name: stripCavePortalSuffix(entryNode.name),
      type: 'cave_entrance',
      role: 'cave',
      gridX: pin.gridX,
      gridY: pin.gridY,
      pixelX: pin.gridX * CANVAS_TILE_SIZE + HALF_TILE_PX,
      pixelY: pin.gridY * CANVAS_TILE_SIZE + HALF_TILE_PX,
      elevation: Math.max(entryNode.elevation, exitNode.elevation),
      tier: Math.min(entryNode.tier, exitNode.tier),
      progressionIndex: Math.min(entryNode.progressionIndex, exitNode.progressionIndex),
      isPrimary: false,
      isFlyable: false,
      hasPokecenter: false,
      hasGym: false,
      hasShop: false,
      hasPort: false,
      isOnWater: false,
      hasTallGrass: true,
      tallGrassTiles: [],
      hasWaterHunt: entryNode.hasWaterHunt || exitNode.hasWaterHunt,
      waterHuntTiles: [...entryNode.waterHuntTiles, ...exitNode.waterHuntTiles],
      portalAnchorsByNeighbor: anchorsByUnifiedId.get(pairId) ?? {},
      isUnifiedCaveMassif: true,
      ...(mergedFlagTile ? { territoryFlagTile: mergedFlagTile } : {}),
      ...(mergedMapRouteIdOverride !== undefined
        ? { mapRouteIdOverride: mergedMapRouteIdOverride }
        : {})
    };
    nextNodes.set(pairId, unifiedNode);
  }

  applyCanonicalCaveHuntCapabilities(nextNodes, input.rawPoisById, input.navGrid);

  return {
    nodesById: nextNodes,
    edges: rewiredEdges
  };
}

function buildNeighborsByNodeId(
  edges: readonly AdventureWorldEdge[]
): Map<DisplayText, { readonly neighborId: DisplayText; readonly edge: AdventureWorldEdge }[]> {
  const map = new Map<
    DisplayText,
    { readonly neighborId: DisplayText; readonly edge: AdventureWorldEdge }[]
  >();
  for (const edge of edges) {
    const fromList = map.get(edge.fromNodeId) ?? [];
    fromList.push({ neighborId: edge.toNodeId, edge });
    map.set(edge.fromNodeId, fromList);

    const toList = map.get(edge.toNodeId) ?? [];
    toList.push({ neighborId: edge.fromNodeId, edge });
    map.set(edge.toNodeId, toList);
  }
  return map;
}

function findClosestNode(
  origin: AdventureWorldNode,
  candidates: readonly AdventureWorldNode[]
): AdventureWorldNode | null {
  let best: AdventureWorldNode | null = null;
  let bestDist = Infinity;
  for (const candidate of candidates) {
    const dist = Math.hypot(candidate.gridX - origin.gridX, candidate.gridY - origin.gridY);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  return best;
}

function extractRouteNumberFromNode(node: AdventureWorldNode): number | null {
  const nameMatch = ROUTE_NUMBER_NAME_RE.exec(node.name);
  if (nameMatch?.[1]) return Number(nameMatch[1]);
  const idMatch = ROUTE_NUMBER_ID_RE.exec(node.id);
  if (idMatch?.[1]) return Number(idMatch[1]);
  return null;
}

function buildRouteNumberByStopId(
  nodesById: ReadonlyMap<DisplayText, AdventureWorldNode>,
  edges: readonly AdventureWorldEdge[]
): Map<DisplayText, number> {
  const routeNumByStop = new Map<DisplayText, number>();
  for (const node of nodesById.values()) {
    if (node.role !== 'route_stop') continue;
    const fromNode = extractRouteNumberFromNode(node);
    if (fromNode !== null) {
      routeNumByStop.set(node.id, fromNode);
    }
  }
  for (const edge of edges) {
    if (typeof edge.routeNumber !== 'number') continue;
    if (
      !routeNumByStop.has(edge.fromNodeId) &&
      nodesById.get(edge.fromNodeId)?.role === 'route_stop'
    ) {
      routeNumByStop.set(edge.fromNodeId, edge.routeNumber);
    }
    if (!routeNumByStop.has(edge.toNodeId) && nodesById.get(edge.toNodeId)?.role === 'route_stop') {
      routeNumByStop.set(edge.toNodeId, edge.routeNumber);
    }
  }
  return routeNumByStop;
}

function resolveUndergroundHostRoute(
  portalNode: AdventureWorldNode,
  partnerId: DisplayText,
  nodesById: ReadonlyMap<DisplayText, AdventureWorldNode>,
  neighborsById: ReadonlyMap<
    DisplayText,
    readonly { readonly neighborId: DisplayText; readonly edge: AdventureWorldEdge }[]
  >,
  routeNumByStop: ReadonlyMap<DisplayText, number>
): AdventureWorldNode | null {
  const incident = neighborsById.get(portalNode.id) ?? [];
  const routeNeighbors: AdventureWorldNode[] = [];
  for (const entry of incident) {
    if (entry.neighborId === partnerId || entry.edge.isTransitCaveWarp) continue;
    const neighbor = nodesById.get(entry.neighborId);
    if (neighbor && neighbor.role === 'route_stop') {
      routeNeighbors.push(neighbor);
    }
  }
  const primaryRouteNeighbors = routeNeighbors.filter((n) => !isAuxiliarySpurStop(n));
  if (primaryRouteNeighbors.length > 0) {
    return findClosestNode(portalNode, primaryRouteNeighbors);
  }

  const routeNum = extractRouteNumberFromNode(portalNode);
  if (routeNum !== null) {
    const matchingStops = [...nodesById.values()].filter(
      (n) => n.role === 'route_stop' && routeNumByStop.get(n.id) === routeNum
    );
    if (matchingStops.length > 0) {
      return findClosestNode(portalNode, preferPrimaryRouteStops(matchingStops));
    }
  }

  if (routeNeighbors.length > 0) {
    return findClosestNode(portalNode, routeNeighbors);
  }

  const allStops = [...nodesById.values()].filter((n) => n.role === 'route_stop');
  return findClosestNode(portalNode, preferPrimaryRouteStops(allStops));
}

function buildUndergroundHotspot(
  portalNode: AdventureWorldNode,
  hostNode: AdventureWorldNode,
  targetHostNode: AdventureWorldNode
): ContinentAdventureBuildingHotspot {
  const building = portalNode.urbanLayout?.buildings[0];
  const pixelX = building
    ? building.x * CANVAS_TILE_SIZE + (building.pixelOffsetX ?? 0)
    : portalNode.pixelX - CANVAS_TILE_SIZE;
  const pixelY = building
    ? building.y * CANVAS_TILE_SIZE + (building.pixelOffsetY ?? 0)
    : portalNode.pixelY - CANVAS_TILE_SIZE;
  const pixelW = building ? building.width * CANVAS_TILE_SIZE : CANVAS_TILE_SIZE * 2;
  const pixelH = building ? building.height * CANVAS_TILE_SIZE : CANVAS_TILE_SIZE * 2;
  const doorPixelX = building
    ? building.doorX * CANVAS_TILE_SIZE + HALF_TILE_PX
    : portalNode.pixelX;
  const doorPixelY = building
    ? building.doorY * CANVAS_TILE_SIZE + HALF_TILE_PX
    : portalNode.pixelY;

  return {
    id: portalNode.id,
    poiId: hostNode.id,
    buildingType: building?.type ?? 'house',
    actionKind: 'underground_warp',
    label: `Vía Subterránea → ${extractShortRouteLabel(targetHostNode.name)}`,
    icon: '🚇',
    pixelX,
    pixelY,
    pixelW,
    pixelH,
    doorPixelX,
    doorPixelY,
    warpTargetNodeId: targetHostNode.id
  };
}

function resolveAbsorbedLandmarkHost(
  landmark: AdventureWorldNode,
  nodesById: ReadonlyMap<DisplayText, AdventureWorldNode>,
  neighborsById: ReadonlyMap<
    DisplayText,
    readonly { readonly neighborId: DisplayText; readonly edge: AdventureWorldEdge }[]
  >,
  routeNumByStop: ReadonlyMap<DisplayText, number>,
  excludedIds: ReadonlySet<DisplayText>
): AdventureWorldNode | null {
  const routeNum = extractRouteNumberFromNode(landmark);
  if (routeNum !== null) {
    const matchingStops = [...nodesById.values()].filter(
      (n) =>
        !excludedIds.has(n.id) && n.role === 'route_stop' && routeNumByStop.get(n.id) === routeNum
    );
    const closestMatch = findClosestNode(landmark, preferPrimaryRouteStops(matchingStops));
    if (closestMatch) return closestMatch;
  }

  const incident = neighborsById.get(landmark.id) ?? [];
  const connectedNeighbors = incident
    .map((e) => nodesById.get(e.neighborId))
    .filter((n): n is AdventureWorldNode => n !== undefined && !excludedIds.has(n.id));
  const connectedRoute = connectedNeighbors.filter((n) => n.role === 'route_stop');
  if (connectedRoute.length > 0) {
    return findClosestNode(landmark, preferPrimaryRouteStops(connectedRoute));
  }
  if (connectedNeighbors.length > 0) {
    return findClosestNode(landmark, connectedNeighbors);
  }

  const allStops = [...nodesById.values()].filter(
    (n) => !excludedIds.has(n.id) && n.role === 'route_stop'
  );
  const nearestStop = findClosestNode(landmark, preferPrimaryRouteStops(allStops));
  if (
    nearestStop &&
    Math.hypot(nearestStop.gridX - landmark.gridX, nearestStop.gridY - landmark.gridY) <=
      MAX_ISOLATED_LANDMARK_HOST_DIST_TILES
  ) {
    return nearestStop;
  }
  return null;
}

export function stripLandmarkRouteParenSuffix(name: DisplayText): DisplayText {
  return name.replace(ROUTE_PAREN_SUFFIX_RE, '').trim();
}

function resolveAbsorbedHouseIcon(landmark: AdventureWorldNode): DisplayText {
  if (landmark.id.includes('moomoo') || landmark.name.toLowerCase().includes('granja')) {
    return '🥛';
  }
  return '🏠';
}

function buildLandmarkHotspot(
  landmark: AdventureWorldNode,
  hostNode: AdventureWorldNode,
  building: UrbanBuildingPlacement
): ContinentAdventureBuildingHotspot {
  const meta = BUILDING_HOTSPOT_META[building.type];
  const cleanLandmarkLabel = landmark.name.replace(ROUTE_PAREN_SUFFIX_RE, '').trim();
  const actionKind: AdventureBuildingActionKind = meta?.actionKind ?? 'landmark_info';
  const label: DisplayText = meta ? meta.label : cleanLandmarkLabel || landmark.name;
  const icon: DisplayText = meta ? meta.icon : resolveAbsorbedHouseIcon(landmark);
  const requiresHm: ContinentAdventureHmId | null =
    landmark.id === R16_FLY_HOUSE_ID ? 'Corte' : null;
  const gate: RouteGateRule | undefined =
    building.gate ?? (landmark.id === R16_FLY_HOUSE_ID ? R16_FLY_HOUSE_GATE : undefined);

  return {
    id: building.id,
    poiId: hostNode.id,
    buildingType: building.type,
    actionKind,
    label,
    icon,
    pixelX: building.x * CANVAS_TILE_SIZE + (building.pixelOffsetX ?? 0),
    pixelY: building.y * CANVAS_TILE_SIZE + (building.pixelOffsetY ?? 0),
    pixelW: building.width * CANVAS_TILE_SIZE,
    pixelH: building.height * CANVAS_TILE_SIZE,
    doorPixelX: building.doorX * CANVAS_TILE_SIZE + HALF_TILE_PX,
    doorPixelY: building.doorY * CANVAS_TILE_SIZE + HALF_TILE_PX,
    ...(requiresHm !== null ? { requiresHm } : {}),
    ...(gate ? { gate } : {})
  };
}

function buildStandaloneLandmarkHotspot(
  landmark: AdventureWorldNode,
  building: UrbanBuildingPlacement
): ContinentAdventureBuildingHotspot {
  const cleanLandmarkLabel = landmark.name.replace(ROUTE_PAREN_SUFFIX_RE, '').trim();
  return {
    id: building.id,
    poiId: landmark.id,
    buildingType: building.type,
    actionKind: 'landmark_info',
    label: cleanLandmarkLabel || landmark.name,
    icon: resolveAbsorbedHouseIcon(landmark),
    pixelX: building.x * CANVAS_TILE_SIZE + (building.pixelOffsetX ?? 0),
    pixelY: building.y * CANVAS_TILE_SIZE + (building.pixelOffsetY ?? 0),
    pixelW: building.width * CANVAS_TILE_SIZE,
    pixelH: building.height * CANVAS_TILE_SIZE,
    doorPixelX: building.doorX * CANVAS_TILE_SIZE + HALF_TILE_PX,
    doorPixelY: building.doorY * CANVAS_TILE_SIZE + HALF_TILE_PX,
    ...(building.gate ? { gate: building.gate } : {})
  };
}

function appendHostHotspots(
  nodesById: Map<DisplayText, AdventureWorldNode>,
  hostId: DisplayText,
  newHotspots: readonly ContinentAdventureBuildingHotspot[]
): void {
  const host = nodesById.get(hostId);
  if (!host || newHotspots.length === 0) return;
  const existing = host.routeHotspots ?? [];
  const addsPokecenter = newHotspots.some((h) => h.actionKind === 'heal');
  nodesById.set(hostId, {
    ...host,
    hasPokecenter: host.hasPokecenter || addsPokecenter,
    routeHotspots: [...existing, ...newHotspots]
  });
}

interface AbsorbedUndergroundPairRecord {
  readonly pairId: DisplayText;
  readonly portalA: AdventureWorldNode;
  readonly portalB: AdventureWorldNode;
  readonly hostA: AdventureWorldNode;
  readonly hostB: AdventureWorldNode;
  readonly warpDistance: number;
}

function attachStandaloneLandmarkUndergroundShortcuts(
  nextNodes: Map<DisplayText, AdventureWorldNode>,
  absorbedPairs: readonly AbsorbedUndergroundPairRecord[],
  neighborsById: ReadonlyMap<
    DisplayText,
    readonly { readonly neighborId: DisplayText; readonly edge: AdventureWorldEdge }[]
  >
): AdventureWorldEdge[] {
  const extraWarps: AdventureWorldEdge[] = [];
  const seenPairs = new Set<DisplayText>();

  for (const record of absorbedPairs) {
    const sides = [
      { portal: record.portalA, host: record.hostA, targetHost: record.hostB },
      { portal: record.portalB, host: record.hostB, targetHost: record.hostA }
    ] as const;

    for (const { portal, host, targetHost } of sides) {
      for (const entry of neighborsById.get(portal.id) ?? []) {
        if (entry.edge.isTransitCaveWarp || entry.edge.gate || entry.edge.requiresHm !== null) {
          continue;
        }
        const neighbor = nextNodes.get(entry.neighborId);
        if (
          !neighbor ||
          neighbor.role !== 'landmark' ||
          neighbor.id === host.id ||
          neighbor.id === targetHost.id
        ) {
          continue;
        }
        const pairKey = `${neighbor.id}__${targetHost.id}` as DisplayText;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const directHostDist =
          (neighborsById.get(neighbor.id) ?? []).find((e) => e.neighborId === host.id)?.edge
            .distance ?? 0;
        // Strict triangle-inequality weight: max(a, b) < a + b, a < max(a, b) + b, b < a + max(a, b)
        const shortcutDistance = Math.max(record.warpDistance, directHostDist);

        appendHostHotspots(nextNodes, neighbor.id, [
          buildUndergroundHotspot(portal, neighbor, targetHost)
        ]);
        extraWarps.push({
          id: `edge_${record.pairId}_from_${neighbor.id}` as DisplayText,
          name: `Vía Subterránea (${extractShortRouteLabel(host.name)} → ${extractShortRouteLabel(targetHost.name)})`,
          fromNodeId: neighbor.id,
          toNodeId: targetHost.id,
          waypoints: [
            { x: neighbor.gridX, y: neighbor.gridY },
            { x: targetHost.gridX, y: targetHost.gridY }
          ],
          distance: shortcutDistance,
          isSeaRoute: false,
          isWaterCrossing: false,
          isTransitCaveWarp: true,
          isOneWayForward: true,
          requiresHm: null,
          blockMsg: null
        });
      }
    }
  }

  return extraWarps;
}

function absorbUndergroundPortals(
  nextNodes: Map<DisplayText, AdventureWorldNode>,
  edges: readonly AdventureWorldEdge[],
  rawPoisById: ReadonlyMap<DisplayText, POINode>,
  neighborsById: ReadonlyMap<
    DisplayText,
    readonly { readonly neighborId: DisplayText; readonly edge: AdventureWorldEdge }[]
  >,
  routeNumByStop: ReadonlyMap<DisplayText, number>,
  removedIds: Set<DisplayText>
): {
  readonly warpEdges: AdventureWorldEdge[];
  readonly absorbedPairs: AbsorbedUndergroundPairRecord[];
} {
  const undergroundGroups = new Map<DisplayText, AdventureWorldNode[]>();
  for (const node of nextNodes.values()) {
    const pairId = rawPoisById.get(node.id)?.transitPairId;
    if (!pairId || !pairId.startsWith(UNDERGROUND_PREFIX)) continue;
    const list = undergroundGroups.get(pairId) ?? [];
    list.push(node);
    undergroundGroups.set(pairId, list);
  }

  const warpEdges: AdventureWorldEdge[] = [];
  const absorbedPairs: AbsorbedUndergroundPairRecord[] = [];
  for (const [pairId, portals] of undergroundGroups) {
    if (portals.length !== 2) continue;
    const portalA = portals[0]!;
    const portalB = portals[1]!;
    const hostA = resolveUndergroundHostRoute(
      portalA,
      portalB.id,
      nextNodes,
      neighborsById,
      routeNumByStop
    );
    const hostB = resolveUndergroundHostRoute(
      portalB,
      portalA.id,
      nextNodes,
      neighborsById,
      routeNumByStop
    );
    if (!hostA || !hostB || hostA.id === hostB.id) continue;

    appendHostHotspots(nextNodes, hostA.id, [buildUndergroundHotspot(portalA, hostA, hostB)]);
    appendHostHotspots(nextNodes, hostB.id, [buildUndergroundHotspot(portalB, hostB, hostA)]);

    const originalWarp = edges.find(
      (e) =>
        e.isTransitCaveWarp &&
        ((e.fromNodeId === portalA.id && e.toNodeId === portalB.id) ||
          (e.fromNodeId === portalB.id && e.toNodeId === portalA.id))
    );
    const warpDistance =
      originalWarp?.distance ??
      Math.max(1, Math.round(Math.hypot(hostB.gridX - hostA.gridX, hostB.gridY - hostA.gridY)));

    warpEdges.push({
      id: `edge_${pairId}`,
      name: `Vía Subterránea (${extractShortRouteLabel(hostA.name)} ↔ ${extractShortRouteLabel(hostB.name)})`,
      fromNodeId: hostA.id,
      toNodeId: hostB.id,
      waypoints: [
        { x: hostA.gridX, y: hostA.gridY },
        { x: hostB.gridX, y: hostB.gridY }
      ],
      distance: warpDistance,
      isSeaRoute: false,
      isWaterCrossing: false,
      isTransitCaveWarp: true,
      requiresHm: null,
      blockMsg: null
    });
    absorbedPairs.push({ pairId, portalA, portalB, hostA, hostB, warpDistance });

    removedIds.add(portalA.id);
    removedIds.add(portalB.id);

    // Defensively prune any auxiliary *_underground_link spur stop attached to these portals
    for (const portal of [portalA, portalB]) {
      for (const entry of neighborsById.get(portal.id) ?? []) {
        const neighbor = nextNodes.get(entry.neighborId);
        if (
          neighbor &&
          neighbor.role === 'route_stop' &&
          (neighbor.id.includes('_underground_link') ||
            neighbor.name.includes('Acceso Vía Subterránea'))
        ) {
          removedIds.add(neighbor.id);
        }
      }
    }
  }

  return { warpEdges, absorbedPairs };
}

/**
 * Layer 2 Consolidation:
 * Absorbs paired Saffron Underground Path portals (`underground_*`) and single-building roadside
 * `water_landmark` POIs (Daycares, Route PokéCenters, R16 Fly House with `requiresHm: 'Corte'`,
 * R2 East houses, Moomoo Farm, Safari Gate, procedural roadside buildings) into their host route's
 * `routeHotspots` and removes them as standalone map nodes.
 */
export function absorbRouteLandmarksAndUnderground(
  input: GraphConsolidationInput
): GraphConsolidationResult {
  const nextNodes = new Map<DisplayText, AdventureWorldNode>(input.nodesById);
  const neighborsById = buildNeighborsByNodeId(input.edges);
  const routeNumByStop = buildRouteNumberByStopId(nextNodes, input.edges);
  const removedIds = new Set<DisplayText>();

  const undergroundResult = absorbUndergroundPortals(
    nextNodes,
    input.edges,
    input.rawPoisById,
    neighborsById,
    routeNumByStop,
    removedIds
  );

  for (const id of removedIds) {
    nextNodes.delete(id);
  }

  const absorbableLandmarks: AdventureWorldNode[] = [];
  for (const node of nextNodes.values()) {
    if (node.type !== 'water_landmark') continue;
    const buildings = node.urbanLayout?.buildings;
    if (!buildings || buildings.length === 0) continue;
    const rawPoi = input.rawPoisById.get(node.id);
    if (rawPoi?.terrainPreference === 'coast_water') continue;

    const incidentEdges = neighborsById.get(node.id) ?? [];
    const activeNeighborIds = new Set<DisplayText>();
    for (const entry of incidentEdges) {
      if (!removedIds.has(entry.neighborId)) {
        activeNeighborIds.add(entry.neighborId);
      }
    }
    const hasDedicatedGatedRoute = incidentEdges.some(
      (entry) => entry.edge.gate && entry.edge.gate.conditions.length > 0
    );
    const isThroughLandmark = activeNeighborIds.size >= 2;
    if (hasDedicatedGatedRoute || isThroughLandmark) {
      const standaloneHotspots = buildings
        .filter((b) => BUILDING_HOTSPOT_META[b.type] === null)
        .map((b) => buildStandaloneLandmarkHotspot(node, b));
      appendHostHotspots(nextNodes, node.id, standaloneHotspots);
      continue;
    }

    absorbableLandmarks.push(node);
  }

  const candidateRemovedIds = new Set<DisplayText>(removedIds);
  for (const landmark of absorbableLandmarks) {
    candidateRemovedIds.add(landmark.id);
  }

  for (const landmark of absorbableLandmarks) {
    const host = resolveAbsorbedLandmarkHost(
      landmark,
      nextNodes,
      neighborsById,
      routeNumByStop,
      candidateRemovedIds
    );
    if (!host) continue;

    const hotspots = (landmark.urbanLayout?.buildings ?? []).map((b) =>
      buildLandmarkHotspot(landmark, host, b)
    );
    appendHostHotspots(nextNodes, host.id, hotspots);

    // Roadside PokéCenters physically sit next to cave entrances (e.g. Mt. Moon, Rock Tunnel).
    // Attach the same hotspot to any directly connected cave node so standing at the cave entrance recognizes it too.
    if (hotspots.some((h) => h.actionKind === 'heal')) {
      for (const entry of neighborsById.get(landmark.id) ?? []) {
        const adjacent = nextNodes.get(entry.neighborId);
        if (!adjacent || adjacent.id === host.id || adjacent.role !== 'cave') continue;
        const caveHotspots = (landmark.urbanLayout?.buildings ?? []).map((b) =>
          buildLandmarkHotspot(landmark, adjacent, b)
        );
        appendHostHotspots(nextNodes, adjacent.id, caveHotspots);
      }
    }

    removedIds.add(landmark.id);
    nextNodes.delete(landmark.id);

    // Prune any dedicated *_link spur stop that only existed to bridge into this absorbed landmark
    for (const entry of neighborsById.get(landmark.id) ?? []) {
      const spur = nextNodes.get(entry.neighborId);
      if (!spur || !spur.id.endsWith('_link') || spur.role !== 'route_stop') continue;
      const spurNeighbors = neighborsById.get(spur.id) ?? [];
      const remainingSpurNeighbors = spurNeighbors.filter((n) => !removedIds.has(n.neighborId));
      if (remainingSpurNeighbors.length <= 1) {
        removedIds.add(spur.id);
        nextNodes.delete(spur.id);
      }
    }
  }

  const landmarkUndergroundWarps = attachStandaloneLandmarkUndergroundShortcuts(
    nextNodes,
    undergroundResult.absorbedPairs,
    neighborsById
  );

  const remainingEdges = input.edges.filter(
    (e) => !removedIds.has(e.fromNodeId) && !removedIds.has(e.toNodeId)
  );
  remainingEdges.push(...undergroundResult.warpEdges, ...landmarkUndergroundWarps);

  return {
    nodesById: nextNodes,
    edges: remainingEdges
  };
}
