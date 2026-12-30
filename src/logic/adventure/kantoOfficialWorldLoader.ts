import type { DisplayText } from '@francogp/auditor';

import {
  decodeStrictBase64,
  hydrateRegionPackage,
  isDisplayText,
  parseRegionPackage
} from '@/logic/adventure/regionPackage';
import { createWorldNavigationGridFromFlags } from '@/logic/adventure/worldNavigationGrid';
import { CANVAS_TILE_SIZE } from '@/logic/constants/worldMap';
import { registerKantoCanonAssets } from '@/logic/map/canvasImageLoader';
import {
  ASSET_TYPES,
  getAssetUrl,
  type WorldKantoRuntimeAssetId
} from '@/logic/services/assetService';
import type {
  AdventureAdjacencyEntry,
  AdventureWorldEdge,
  AdventureWorldGraph,
  AdventureWorldNode,
  CavePortalAnchor,
  ContinentAdventureBuildingHotspot,
  ContinentAdventureHmId
} from '@/types/world/continentAdventureTypes';
import type { RouteWaypoint } from '@/types/world/poiTypes';
import type {
  RegionBuilding,
  RegionNode,
  RegionNodeId,
  RegionPackage
} from '@/types/world/regionPackage';
import type { RouteGateRule } from '@/types/world/routeGateTypes';
import type {
  OfficialZoneGrid,
  RuntimeContinentMap,
  RuntimeLedgeRun,
  RuntimeNpcPlacement,
  RuntimeTreePlacement,
  RuntimeWildernessLayer,
  RuntimeWildernessPropPlacement
} from '@/types/world/worldRuntimeTypes';

export interface KantoCanonAssetEntry {
  readonly physicalId: string;
  readonly flipX: boolean;
  readonly flipY: boolean;
}

export interface KantoVisualNodeExtras {
  readonly elevation: number;
  readonly tier: number;
  readonly progressionIndex: number;
  readonly tallGrassTiles: readonly RouteWaypoint[];
  readonly waterHuntTiles: readonly RouteWaypoint[];
  readonly urbanLayout?: AdventureWorldNode['urbanLayout'];
  readonly routeHotspots?: readonly ContinentAdventureBuildingHotspot[];
  readonly isUnifiedCaveMassif?: boolean;
}

export interface KantoVisualEdgeExtras {
  readonly requiresHm: ContinentAdventureHmId | null;
  readonly blockMsg: DisplayText | null;
  readonly rawGate?: RouteGateRule | null;
  readonly isCompositeStitchedGate?: boolean;
}

export interface KantoOfficialVisualData {
  readonly version: number;
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly groundImageAssetId: WorldKantoRuntimeAssetId;
  readonly rawPreviewBufferBase64: string;
  readonly tallGrassTileIds: readonly number[];
  readonly unbridgedWaterTileIds: readonly number[];
  readonly gateInteriorTileIds: readonly number[];
  readonly settlementInteriorKeys: readonly number[];
  readonly npcs: readonly RuntimeNpcPlacement[];
  readonly staticProps: readonly RuntimeWildernessPropPlacement[];
  readonly fillerTrees: readonly RuntimeTreePlacement[];
  readonly fillerProps: readonly RuntimeWildernessPropPlacement[];
  readonly ledges: readonly RuntimeLedgeRun[];
  readonly canonAssets: Readonly<Record<DisplayText, KantoCanonAssetEntry>>;
  readonly nodeExtrasById: Readonly<Record<DisplayText, KantoVisualNodeExtras>>;
  readonly edgeExtrasById: Readonly<Record<DisplayText, KantoVisualEdgeExtras>>;
}

export interface KantoOfficialHydratedWorld {
  readonly regionPackage: RegionPackage;
  readonly visual: KantoOfficialVisualData;
  readonly graph: AdventureWorldGraph;
  readonly continent: RuntimeContinentMap;
  readonly zoneGrid: OfficialZoneGrid;
  readonly zoneNodeIdByCode: ReadonlyMap<number, RegionNodeId>;
  readonly wilderness: RuntimeWildernessLayer;
  readonly npcs: readonly RuntimeNpcPlacement[];
  readonly ledges: readonly RuntimeLedgeRun[];
  readonly rawPreviewBuffer: ArrayBuffer;
  readonly officialRasterImageUrl: string;
}

function requireDisplayText(value: string, label: string): DisplayText {
  if (!isDisplayText(value)) {
    throw new Error(`[kantoOfficialWorldLoader] Empty identifier for ${label}`);
  }
  return value;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isValidVisualPlacementArray(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  return value.every((item) => isPlainRecord(item));
}

function isValidNumberArray(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  return value.every((item) => typeof item === 'number' && Number.isFinite(item));
}

function isValidRecordOfObjects(value: unknown): boolean {
  if (!isPlainRecord(value)) return false;
  return Object.values(value).every((entry) => isPlainRecord(entry));
}

function isKantoOfficialVisualData(raw: unknown): raw is KantoOfficialVisualData {
  if (!isPlainRecord(raw)) return false;
  return (
    typeof raw.version === 'number' &&
    typeof raw.widthTiles === 'number' &&
    raw.widthTiles > 0 &&
    typeof raw.heightTiles === 'number' &&
    raw.heightTiles > 0 &&
    raw.groundImageAssetId === 'kanto_official_ground' &&
    typeof raw.rawPreviewBufferBase64 === 'string' &&
    raw.rawPreviewBufferBase64.length > 0 &&
    isValidNumberArray(raw.tallGrassTileIds) &&
    isValidNumberArray(raw.unbridgedWaterTileIds) &&
    isValidNumberArray(raw.gateInteriorTileIds) &&
    isValidNumberArray(raw.settlementInteriorKeys) &&
    isValidVisualPlacementArray(raw.npcs) &&
    isValidVisualPlacementArray(raw.staticProps) &&
    isValidVisualPlacementArray(raw.fillerTrees) &&
    isValidVisualPlacementArray(raw.fillerProps) &&
    isValidVisualPlacementArray(raw.ledges) &&
    isValidRecordOfObjects(raw.canonAssets) &&
    isValidRecordOfObjects(raw.nodeExtrasById) &&
    isValidRecordOfObjects(raw.edgeExtrasById)
  );
}

/**
 * Validates the runtime structure of `kanto_official_visual.json` generated by
 * `scripts/assets/bake_official_kanto_runtime.ts`.
 */
function parseKantoOfficialVisualData(raw: unknown): KantoOfficialVisualData {
  if (!isKantoOfficialVisualData(raw)) {
    throw new Error('[kantoOfficialWorldLoader] Invalid or incomplete kanto_official_visual JSON');
  }
  return raw;
}

function buildHotspotFromBuilding(building: RegionBuilding): ContinentAdventureBuildingHotspot {
  const halfTile = CANVAS_TILE_SIZE / 2;
  const pixelW = building.boundsTiles.w * CANVAS_TILE_SIZE;
  const pixelH = building.boundsTiles.h * CANVAS_TILE_SIZE;
  return {
    id: requireDisplayText(building.id, 'building.id'),
    poiId: requireDisplayText(building.nodeId, 'building.nodeId'),
    buildingType: building.buildingType,
    actionKind: building.actionKind,
    label: building.label,
    icon: building.icon,
    pixelX: Math.round((building.boundsTiles.x + building.boundsTiles.w / 2) * CANVAS_TILE_SIZE),
    pixelY: Math.round((building.boundsTiles.y + building.boundsTiles.h / 2) * CANVAS_TILE_SIZE),
    pixelW,
    pixelH,
    doorPixelX: building.doorTile.x * CANVAS_TILE_SIZE + halfTile,
    doorPixelY: building.doorTile.y * CANVAS_TILE_SIZE + halfTile,
    ...(building.warpTargetNodeId
      ? { warpTargetNodeId: requireDisplayText(building.warpTargetNodeId, 'building.warpTarget') }
      : {})
  };
}

function buildPortalAnchorsRecord(
  node: RegionNode
): Readonly<Record<DisplayText, CavePortalAnchor>> | undefined {
  if (!node.cavePortals || node.cavePortals.length === 0) return undefined;
  const halfTile = CANVAS_TILE_SIZE / 2;
  const record: Record<DisplayText, CavePortalAnchor> = {};
  for (const portal of node.cavePortals) {
    const neighborKey = requireDisplayText(portal.neighborNodeId, 'portal.neighborNodeId');
    record[neighborKey] = {
      mouthX: portal.mouthTile.x,
      mouthY: portal.mouthTile.y,
      mouthPixelX: portal.mouthTile.x * CANVAS_TILE_SIZE + halfTile,
      mouthPixelY: portal.mouthTile.y * CANVAS_TILE_SIZE + halfTile
    };
  }
  return record;
}

function buildTallGrassGrid(
  widthTiles: number,
  heightTiles: number,
  tallGrassTileIds: readonly number[]
): boolean[][] {
  const grid: boolean[][] = Array.from({ length: heightTiles }, () =>
    Array.from({ length: widthTiles }, () => false)
  );
  for (let i = 0; i < tallGrassTileIds.length; i++) {
    const id = tallGrassTileIds[i]!;
    const x = id % widthTiles;
    const y = Math.floor(id / widthTiles);
    if (y >= 0 && y < heightTiles && x >= 0 && x < widthTiles) {
      grid[y]![x] = true;
    }
  }
  return grid;
}

function buildLateralLedgeFacingMap(
  widthTiles: number,
  ledges: readonly RuntimeLedgeRun[]
): Map<number, 'east' | 'west'> {
  const map = new Map<number, 'east' | 'west'>();
  for (const run of ledges) {
    if (run.facing !== 'east' && run.facing !== 'west') continue;
    for (const cell of run.cells) {
      map.set(cell.y * widthTiles + cell.x, run.facing);
    }
  }
  return map;
}

function hydrateAdventureNode(
  node: RegionNode,
  extras: KantoVisualNodeExtras | undefined,
  buildings: readonly RegionBuilding[]
): AdventureWorldNode {
  const halfTile = CANVAS_TILE_SIZE / 2;
  const portalAnchorsByNeighbor = buildPortalAnchorsRecord(node);
  const urbanBuildingIds = new Set<string>(extras?.urbanLayout?.buildings.map((b) => b.id) ?? []);
  const fallbackRouteHotspots = buildings
    .filter((b) => !urbanBuildingIds.has(b.id))
    .map(buildHotspotFromBuilding);
  const routeHotspots =
    extras?.routeHotspots ?? (fallbackRouteHotspots.length > 0 ? fallbackRouteHotspots : undefined);

  return {
    id: requireDisplayText(node.id, 'node.id'),
    name: node.name,
    type: node.poiType,
    role: node.role,
    gridX: node.tile.x,
    gridY: node.tile.y,
    pixelX: node.tile.x * CANVAS_TILE_SIZE + halfTile,
    pixelY: node.tile.y * CANVAS_TILE_SIZE + halfTile,
    elevation: extras?.elevation ?? 0,
    tier: extras?.tier ?? 1,
    progressionIndex: extras?.progressionIndex ?? 0,
    isPrimary: node.role === 'settlement' || node.role === 'landmark' || node.role === 'cave',
    isFlyable: node.isFlyable,
    hasPokecenter: node.hasPokecenter,
    hasGym: node.hasGym,
    hasShop: node.hasShop,
    hasPort: node.hasPort,
    isOnWater: node.isOnWater,
    hasTallGrass: node.wildZones.hasTallGrass,
    tallGrassTiles: extras?.tallGrassTiles ?? [],
    hasWaterHunt: node.wildZones.hasWaterHunt,
    waterHuntTiles: extras?.waterHuntTiles ?? [],
    ...(node.wildZones.fishingOverride ? { fishingOverride: node.wildZones.fishingOverride } : {}),
    ...(node.wildZones.boxes.length > 0 ? { huntParcelBoxes: node.wildZones.boxes } : {}),
    ...(node.wildZones.allowSurfForGrass !== undefined
      ? { huntAllowSurfForGrass: node.wildZones.allowSurfForGrass }
      : {}),
    ...(node.wildZones.allowCoastalWaterMargin !== undefined
      ? { huntAllowCoastalWaterMargin: node.wildZones.allowCoastalWaterMargin }
      : {}),
    ...(extras?.urbanLayout ? { urbanLayout: extras.urbanLayout } : {}),
    ...(routeHotspots && routeHotspots.length > 0 ? { routeHotspots } : {}),
    ...(portalAnchorsByNeighbor ? { portalAnchorsByNeighbor } : {}),
    ...(extras?.isUnifiedCaveMassif ? { isUnifiedCaveMassif: true } : {}),
    ...(node.territoryFlagTile ? { territoryFlagTile: node.territoryFlagTile } : {})
  };
}

/**
 * Hydrates the validated Official Kanto `RegionPackage` and visual manifest into a complete
 * production `AdventureWorldGraph`, `OfficialZoneGrid`, and pre-composited terrain canvas metadata.
 */
export function hydrateOfficialKantoRuntime(
  rawPackage: unknown,
  rawVisual: unknown
): KantoOfficialHydratedWorld {
  const regionPackage = parseRegionPackage(rawPackage);
  const visual = parseKantoOfficialVisualData(rawVisual);
  registerKantoCanonAssets(visual.canonAssets);
  const hydrated = hydrateRegionPackage(regionPackage);

  if (!hydrated.navGrid) {
    throw new Error('[kantoOfficialWorldLoader] Official Kanto package is missing navGrid');
  }
  if (!hydrated.zoneGrid) {
    throw new Error('[kantoOfficialWorldLoader] Official Kanto package is missing zoneGrid');
  }

  const widthTiles = regionPackage.dimensions.widthTiles;
  const heightTiles = regionPackage.dimensions.heightTiles;
  const tallGrassTileIds = new Set<number>(visual.tallGrassTileIds);
  const unbridgedWaterTileIds = new Set<number>(visual.unbridgedWaterTileIds);
  const gateInteriorTileIds = new Set<number>(visual.gateInteriorTileIds);
  const settlementInteriorKeys = new Set<number>(visual.settlementInteriorKeys);
  const lateralLedgeFacing = buildLateralLedgeFacingMap(widthTiles, visual.ledges);

  const navGrid = createWorldNavigationGridFromFlags({
    width: widthTiles,
    height: heightTiles,
    flags: hydrated.navGrid,
    gateInteriorTileIds,
    lateralLedgeFacing
  });

  const nodes: AdventureWorldNode[] = regionPackage.nodes.map((node) => {
    const key = requireDisplayText(node.id, 'node.id');
    return hydrateAdventureNode(
      node,
      visual.nodeExtrasById[key],
      hydrated.buildingsByNodeId.get(node.id) ?? []
    );
  });
  const nodesById = new Map<DisplayText, AdventureWorldNode>(nodes.map((n) => [n.id, n]));

  const edges: AdventureWorldEdge[] = regionPackage.edges.map((edge) => {
    const edgeKey = requireDisplayText(edge.id, 'edge.id');
    const extras = visual.edgeExtrasById[edgeKey];
    return {
      id: edgeKey,
      name: edge.name,
      fromNodeId: requireDisplayText(edge.fromNodeId, 'edge.fromNodeId'),
      toNodeId: requireDisplayText(edge.toNodeId, 'edge.toNodeId'),
      waypoints: edge.waypoints,
      ...(edge.reverseWaypoints ? { reverseWaypoints: edge.reverseWaypoints } : {}),
      distance: edge.distance,
      ...(edge.routeNumber !== undefined ? { routeNumber: edge.routeNumber } : {}),
      isSeaRoute: edge.isSeaRoute,
      isWaterCrossing: edge.isWaterCrossing,
      isTransitCaveWarp: edge.isTransitCaveWarp,
      ...(edge.isOneWayForward ? { isOneWayForward: true } : {}),
      requiresHm: extras?.requiresHm ?? null,
      blockMsg: extras?.blockMsg ?? null,
      ...(extras?.rawGate !== undefined ? { gate: extras.rawGate } : {}),
      ...(extras?.isCompositeStitchedGate ? { isCompositeStitchedGate: true } : {})
    };
  });
  const edgesById = new Map<DisplayText, AdventureWorldEdge>(edges.map((e) => [e.id, e]));

  const adjacency = new Map<DisplayText, AdventureAdjacencyEntry[]>();
  for (const [nodeId, entries] of hydrated.adjacency) {
    adjacency.set(
      requireDisplayText(nodeId, 'adjacency.nodeId'),
      entries.map((entry) => ({
        neighborId: requireDisplayText(entry.neighborId, 'adjacency.neighborId'),
        edgeId: requireDisplayText(entry.edgeId, 'adjacency.edgeId'),
        cost: entry.cost
      }))
    );
  }

  const startNodeKey = requireDisplayText(regionPackage.startNodeId, 'package.startNodeId');
  const startNode = nodesById.get(startNodeKey) ?? nodes[0];
  const mapKey = requireDisplayText(`${regionPackage.regionId}_official`, 'graph.mapKey');
  const graph: AdventureWorldGraph = {
    mapKey,
    widthTiles,
    heightTiles,
    widthPx: widthTiles * CANVAS_TILE_SIZE,
    heightPx: heightTiles * CANVAS_TILE_SIZE,
    nodes,
    edges,
    nodesById,
    edgesById,
    adjacency,
    navGrid,
    tallGrassTileIds,
    unbridgedWaterTileIds,
    gateInteriorTileIds,
    settlementInteriorKeys,
    startNodeId: startNode?.id ?? startNodeKey
  };

  const previewBytes = decodeStrictBase64(visual.rawPreviewBufferBase64, 'rawPreviewBufferBase64');
  const rawPreviewBuffer = new ArrayBuffer(previewBytes.byteLength);
  new Uint8Array(rawPreviewBuffer).set(previewBytes);

  const wilderness: RuntimeWildernessLayer = {
    tallGrassGrid: buildTallGrassGrid(widthTiles, heightTiles, visual.tallGrassTileIds),
    tallGrassPatches: [],
    trees: visual.fillerTrees,
    props: visual.staticProps
  };

  const continent: RuntimeContinentMap = {
    width: widthTiles,
    height: heightTiles,
    seed: 1,
    strictTransitableMask: true
  };

  const zoneGrid: OfficialZoneGrid = {
    width: widthTiles,
    height: heightTiles,
    cells: hydrated.zoneGrid
  };

  return {
    regionPackage,
    visual,
    graph,
    continent,
    zoneGrid,
    zoneNodeIdByCode: hydrated.zoneNodeIdByCode,
    wilderness,
    npcs: visual.npcs,
    ledges: visual.ledges,
    rawPreviewBuffer,
    officialRasterImageUrl: getAssetUrl(ASSET_TYPES.WORLD_KANTO, visual.groundImageAssetId)
  };
}
