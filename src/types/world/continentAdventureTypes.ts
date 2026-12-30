import type { DisplayText } from '@francogp/auditor';

import type { MapRouteId } from '@/data/world/map-assets';
import type { WorldNavigationGrid } from '@/logic/adventure/worldNavigationGrid';
import type { AdventureCardinalDirection } from '@/types/world/adventure';
import type {
  ParcelBoxRect,
  POIType,
  RouteWaypoint,
  SettlementLayoutResult,
  SpriteFacingDirection,
  TravelTerrainMode,
  UrbanBuildingType
} from '@/types/world/poiTypes';
import {
  FISHING_OVERRIDE_MODES,
  type AdventureBuildingActionKind,
  type AdventureNodeRole,
  type FishingOverrideMode
} from '@/types/world/regionPackage';
import type { RouteGateRule } from '@/types/world/routeGateTypes';
import type { CanonicalPresetId } from '@/types/world/worldRuntimeTypes';

export {
  FISHING_OVERRIDE_MODES,
  type AdventureBuildingActionKind,
  type AdventureNodeRole,
  type FishingOverrideMode
};

const ADVENTURE_MAP_SOURCE_KINDS = [
  'active_studio',
  'saved_profile',
  'canonical_preset',
  'imported_json'
] as const;
export type AdventureMapSourceKind = (typeof ADVENTURE_MAP_SOURCE_KINDS)[number];

export const CONTINENT_ADVENTURE_HM_IDS = [
  'Corte',
  'Surf',
  'Fuerza',
  'Torbellino',
  'Cascada',
  'Flauta',
  'Medallas',
  'Vuelo',
  'Bicicleta'
] as const;
export type ContinentAdventureHmId = (typeof CONTINENT_ADVENTURE_HM_IDS)[number];

export const ADVENTURE_LEG_KINDS = [
  'walk',
  'bike',
  'surf',
  'fly',
  'cave_warp',
  'gate_pass'
] as const;
export type AdventureLegKind = (typeof ADVENTURE_LEG_KINDS)[number];

export const ADVENTURE_COMPANION_IDS = ['none', 'pikachu', 'meowth', 'squirtle'] as const;
export type AdventureCompanionId = (typeof ADVENTURE_COMPANION_IDS)[number];

const ADVENTURE_HUNT_SURFACES = ['tall_grass', 'water', 'fishing'] as const;
export type ContinentAdventureHuntSurface = (typeof ADVENTURE_HUNT_SURFACES)[number];

export type AdventureInventoryState = Record<ContinentAdventureHmId, boolean>;

export interface CavePortalAnchor {
  readonly mouthX: number;
  readonly mouthY: number;
  readonly mouthPixelX: number;
  readonly mouthPixelY: number;
}

export interface AdventureWorldNode {
  readonly id: DisplayText;
  readonly name: DisplayText;
  readonly type: POIType;
  readonly role: AdventureNodeRole;
  readonly gridX: number;
  readonly gridY: number;
  readonly pixelX: number;
  readonly pixelY: number;
  readonly elevation: number;
  readonly tier: number;
  readonly progressionIndex: number;
  readonly isPrimary: boolean;
  readonly isFlyable: boolean;
  readonly hasPokecenter: boolean;
  readonly hasGym: boolean;
  readonly hasShop: boolean;
  readonly hasPort: boolean;
  readonly isOnWater: boolean;
  readonly hasTallGrass: boolean;
  readonly tallGrassTiles: readonly RouteWaypoint[];
  readonly hasWaterHunt: boolean;
  readonly waterHuntTiles: readonly RouteWaypoint[];
  readonly hasManualFishingOverride?: boolean;
  readonly fishingOverride?: FishingOverrideMode;
  readonly huntParcelBoxes?: readonly ParcelBoxRect[];
  readonly huntRouteWaypoints?: readonly RouteWaypoint[];
  readonly huntAllowSurfForGrass?: boolean;
  readonly huntAllowCoastalWaterMargin?: boolean;
  readonly urbanLayout?: SettlementLayoutResult;
  readonly routeHotspots?: readonly ContinentAdventureBuildingHotspot[];
  readonly portalAnchorsByNeighbor?: Readonly<Record<DisplayText, CavePortalAnchor>>;
  readonly isUnifiedCaveMassif?: boolean;
  readonly territoryFlagTile?: RouteWaypoint;
  readonly mapRouteIdOverride?: MapRouteId | null;
}

export interface AdventureWorldEdge {
  readonly id: DisplayText;
  readonly name: DisplayText;
  readonly fromNodeId: DisplayText;
  readonly toNodeId: DisplayText;
  readonly waypoints: readonly RouteWaypoint[];
  readonly reverseWaypoints?: readonly RouteWaypoint[];
  readonly distance: number;
  readonly routeNumber?: number;
  readonly isSeaRoute: boolean;
  readonly isWaterCrossing: boolean;
  readonly isTransitCaveWarp: boolean;
  readonly isOneWayForward?: boolean;
  readonly requiresHm: ContinentAdventureHmId | null;
  readonly blockMsg: DisplayText | null;
  readonly gate?: RouteGateRule | null;
  readonly isCompositeStitchedGate?: boolean;
}

export interface AdventureAdjacencyEntry {
  readonly neighborId: DisplayText;
  readonly edgeId: DisplayText;
  readonly cost: number;
}

export interface AdventureWorldGraph {
  readonly mapKey: DisplayText;
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly nodes: readonly AdventureWorldNode[];
  readonly edges: readonly AdventureWorldEdge[];
  readonly nodesById: ReadonlyMap<DisplayText, AdventureWorldNode>;
  readonly edgesById: ReadonlyMap<DisplayText, AdventureWorldEdge>;
  readonly adjacency: ReadonlyMap<DisplayText, readonly AdventureAdjacencyEntry[]>;
  readonly navGrid: WorldNavigationGrid;
  readonly tallGrassTileIds: ReadonlySet<number>;
  readonly unbridgedWaterTileIds: ReadonlySet<number>;
  readonly gateInteriorTileIds: ReadonlySet<number>;
  readonly settlementInteriorKeys?: ReadonlySet<number>;
  readonly startNodeId: DisplayText;
}

export interface AdventurePlannedRoute {
  readonly nodeIds: readonly DisplayText[];
  readonly edgeIds: readonly DisplayText[];
  readonly waypoints: readonly RouteWaypoint[];
  readonly totalCost: number;
  readonly isFly: boolean;
  readonly waterRatio: number;
  readonly caveCount: number;
  readonly edgeCount: number;
}

export interface AdventureRouteSearchResult {
  readonly routes: readonly AdventurePlannedRoute[];
  readonly blockedByHm: ContinentAdventureHmId | null;
  readonly blockReason: DisplayText | null;
}

export interface AdventureTravelLeg {
  readonly kind: AdventureLegKind;
  readonly terrain: TravelTerrainMode;
  readonly direction: SpriteFacingDirection;
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
  readonly lengthPx: number;
  readonly durationSec: number;
  readonly startTimeSec: number;
  readonly endTimeSec: number;
  readonly startNodeId: DisplayText;
  readonly targetNodeId: DisplayText;
  readonly progressPct: number;
}

export interface AdventureCompiledTravelPlan {
  readonly legs: readonly AdventureTravelLeg[];
  readonly totalDurationSec: number;
  readonly initialDirection: SpriteFacingDirection;
  readonly initialTerrain: TravelTerrainMode;
}

export interface ContinentAdventureBuildingHotspot {
  readonly id: DisplayText;
  readonly poiId: DisplayText;
  readonly buildingType: UrbanBuildingType;
  readonly actionKind: AdventureBuildingActionKind;
  readonly label: DisplayText;
  readonly icon: DisplayText;
  readonly pixelX: number;
  readonly pixelY: number;
  readonly pixelW: number;
  readonly pixelH: number;
  readonly doorPixelX: number;
  readonly doorPixelY: number;
  readonly warpTargetNodeId?: DisplayText;
  readonly requiresHm?: ContinentAdventureHmId | null;
  readonly gate?: RouteGateRule;
}

export interface BuildingInteractionEvent {
  readonly poiId: DisplayText;
  readonly poiName: DisplayText;
  readonly buildingId: DisplayText;
  readonly buildingType: UrbanBuildingType;
  readonly actionKind: AdventureBuildingActionKind;
  readonly label: DisplayText;
}

export interface AdventureAdjacentButtonInfo {
  readonly id: DisplayText;
  readonly name: DisplayText;
  readonly direction: AdventureCardinalDirection;
  readonly discovered: boolean;
  readonly isSeaRoute: boolean;
  readonly isLocked: boolean;
  readonly requiresHm: ContinentAdventureHmId | null;
}

export interface AdventureMapProgressSnapshot {
  readonly currentNodeId: DisplayText;
  readonly discoveredNodeIds: readonly DisplayText[];
}

export interface WildHuntEncounterEvent {
  readonly routeNodeId: DisplayText;
  readonly routeName: DisplayText;
  readonly surface: ContinentAdventureHuntSurface;
  readonly tileX: number;
  readonly tileY: number;
  readonly stepsTaken: number;
}

export interface AdventureMapSelectionPayload {
  readonly sourceKind: AdventureMapSourceKind;
  readonly profileId?: DisplayText;
  readonly presetId?: CanonicalPresetId;
  readonly jsonContent?: string;
}

export interface TransitNodeStepEvent {
  readonly nodeId: DisplayText;
  readonly nodeName: string;
  readonly isSettlement: boolean;
  readonly hasWildHabitat?: boolean;
  readonly terrain: TravelTerrainMode;
  readonly isFly: boolean;
  readonly stepIndex: number;
  readonly totalSteps: number;
}
