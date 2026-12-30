import type { Brand, DisplayText } from '@francogp/auditor';

import type { MapRouteId } from '@/data/world/map-assets';
import type { DayPhase } from '@/types/system/time';
import {
  ADVENTURE_HM_IDS,
  KANTO_KEY_ITEM_IDS,
  KANTO_STORY_FLAG_IDS
} from '@/types/world/adventure';

export type RegionNodeId = Brand<string, 'RegionNodeId'>;
export type RegionEdgeId = Brand<string, 'RegionEdgeId'>;
export type RegionBuildingId = Brand<string, 'RegionBuildingId'>;
export type InterRegionLinkId = Brand<string, 'InterRegionLinkId'>;
export type RegionMapAssetId = Brand<string, 'RegionMapAssetId'>;

export const REGION_ZONE_CODE_UNASSIGNED = 0 as const;
export const REGION_ZONE_CODE_SAFE = 255 as const;

export const REGION_NAV_FLAGS = {
  BLOCKED_SOLID: 1,
  STREET: 1 << 1,
  BRIDGE: 1 << 2,
  GATE_PORTAL: 1 << 3,
  WATER: 1 << 4,
  NPC: 1 << 5,
  LEDGE_SOUTH: 1 << 6,
  LEDGE_LATERAL_EAST: 1 << 7,
  HM_CUT_GATE: 1 << 8,
  HM_STRENGTH_GATE: 1 << 9,
  LEDGE_LATERAL_WEST: 1 << 10,
  GATE_INTERIOR: 1 << 11
} as const;

export const REGION_IDS = ['kanto', 'johto'] as const;
export type RegionId = (typeof REGION_IDS)[number];

export const POI_TYPES = [
  'metropolis',
  'city',
  'town',
  'dungeon_forest',
  'cave_entrance',
  'port_dock',
  'route_gate',
  'route_junction',
  'water_landmark',
  'pokemon_league'
] as const;
export type POIType = (typeof POI_TYPES)[number];

export const ADVENTURE_NODE_ROLES = ['settlement', 'route_stop', 'landmark', 'cave'] as const;
export type AdventureNodeRole = (typeof ADVENTURE_NODE_ROLES)[number];

export const FISHING_OVERRIDE_MODES = ['allow', 'deny'] as const;
export type FishingOverrideMode = (typeof FISHING_OVERRIDE_MODES)[number];

export const SPRITE_FACING_DIRECTIONS = ['down', 'up', 'left', 'right'] as const;
export type SpriteFacingDirection = (typeof SPRITE_FACING_DIRECTIONS)[number];

export const URBAN_BUILDING_TYPES = [
  'pokecenter',
  'pokemart',
  'gym',
  'house',
  'lab',
  'dept_store',
  'corp_tower',
  'dojo',
  'condo',
  'museum',
  'game_corner',
  'bike_shop',
  'daycare',
  'fan_club',
  'fishing_house',
  'tower',
  'pokemon_league',
  'checkpoint_gate',
  'power_plant',
  'cinnabar_mansion',
  'cinnabar_lab',
  'safari_zone_gate'
] as const;
export type UrbanBuildingType = (typeof URBAN_BUILDING_TYPES)[number];

export const ADVENTURE_BUILDING_ACTION_KINDS = [
  'heal',
  'shop',
  'gym_battle',
  'league_challenge',
  'lab_visit',
  'daycare',
  'bike_shop',
  'safari_gate',
  'landmark_info',
  'underground_warp'
] as const;
export type AdventureBuildingActionKind = (typeof ADVENTURE_BUILDING_ACTION_KINDS)[number];

export const REGION_GATE_LOGIC_MODES = ['all', 'any'] as const;
export type RegionGateLogicMode = (typeof REGION_GATE_LOGIC_MODES)[number];

export const REGION_GATE_SCOPES = ['both', 'from_to_route', 'route_to_to'] as const;
export type RegionGateScope = (typeof REGION_GATE_SCOPES)[number];

export const ROUTE_GATE_CONDITION_KINDS = [
  'hm',
  'min_badges',
  'item',
  'story_flag',
  'time_of_day'
] as const;
export type RouteGateConditionKind = (typeof ROUTE_GATE_CONDITION_KINDS)[number];

export const WORLD_HM_IDS = [...ADVENTURE_HM_IDS, 'whirlpool', 'waterfall', 'rock_smash'] as const;
export type WorldHmId = (typeof WORLD_HM_IDS)[number];

const JOHTO_KEY_ITEM_IDS = [
  'squirtbottle',
  'secret_potion',
  'ss_aqua_ticket',
  'radio_card'
] as const;
export const WORLD_KEY_ITEM_IDS = [...KANTO_KEY_ITEM_IDS, ...JOHTO_KEY_ITEM_IDS] as const;
export type WorldKeyItemId = (typeof WORLD_KEY_ITEM_IDS)[number];

const JOHTO_STORY_FLAG_IDS = [
  'snorlax_r12_cleared',
  'snorlax_r16_cleared',
  'slowpoke_well_cleared',
  'sudowoodo_cleared',
  'olivine_lighthouse_cured',
  'lake_of_rage_cleared',
  'radio_tower_cleared',
  'dragons_den_passed',
  'kanto_champion',
  'johto_champion'
] as const;
export const WORLD_STORY_FLAG_IDS = [...KANTO_STORY_FLAG_IDS, ...JOHTO_STORY_FLAG_IDS] as const;
export type WorldStoryFlagId = (typeof WORLD_STORY_FLAG_IDS)[number];

export const INTER_REGION_LINK_KINDS = [
  'route_border',
  'cave_transit',
  'ferry',
  'magnet_train'
] as const;
export type InterRegionLinkKind = (typeof INTER_REGION_LINK_KINDS)[number];

export interface RegionTileCoord {
  readonly x: number;
  readonly y: number;
}

export interface RegionTileRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface RegionMapDimensions {
  readonly widthTiles: number;
  readonly heightTiles: number;
}

export interface RegionMapImage {
  readonly mapAssetId: RegionMapAssetId;
  readonly rasterWidthPx: number;
  readonly rasterHeightPx: number;
}

export interface RegionWorldPlacement {
  readonly offsetX: number;
  readonly offsetY: number;
}

export interface RegionWildZones {
  readonly hasTallGrass: boolean;
  readonly hasWaterHunt: boolean;
  readonly fishingOverride?: FishingOverrideMode;
  readonly boxes: readonly RegionTileRect[];
  readonly allowSurfForGrass?: boolean;
  readonly allowCoastalWaterMargin?: boolean;
}

export interface RegionCavePortal {
  readonly neighborNodeId: RegionNodeId;
  readonly mouthTile: RegionTileCoord;
}

export interface RegionNode {
  readonly id: RegionNodeId;
  readonly name: DisplayText;
  readonly poiType: POIType;
  readonly role: AdventureNodeRole;
  readonly mapRouteId: MapRouteId | null;
  readonly tile: RegionTileCoord;
  readonly territoryFlagTile?: RegionTileCoord;
  readonly isFlyable: boolean;
  readonly isOnWater: boolean;
  readonly hasPokecenter: boolean;
  readonly hasGym: boolean;
  readonly hasShop: boolean;
  readonly hasPort: boolean;
  readonly wildZones: RegionWildZones;
  readonly cavePortals?: readonly RegionCavePortal[];
}

export type RegionGateCondition =
  | { readonly kind: 'hm'; readonly hmId: WorldHmId }
  | { readonly kind: 'min_badges'; readonly count: number }
  | { readonly kind: 'item'; readonly itemId: WorldKeyItemId }
  | { readonly kind: 'story_flag'; readonly flagId: WorldStoryFlagId }
  | { readonly kind: 'time_of_day'; readonly allowed: readonly DayPhase[] };

export interface RegionGateRule {
  readonly mode: RegionGateLogicMode;
  readonly scope?: RegionGateScope;
  readonly conditions: readonly RegionGateCondition[];
  readonly blockMessage?: DisplayText;
  readonly obstacleTile?: RegionTileCoord;
  readonly extraObstacleTiles?: readonly RegionTileCoord[];
  readonly allOf?: readonly RegionGateRule[];
}

export interface RegionBuilding {
  readonly id: RegionBuildingId;
  readonly nodeId: RegionNodeId;
  readonly buildingType: UrbanBuildingType;
  readonly actionKind: AdventureBuildingActionKind;
  readonly label: DisplayText;
  readonly icon: DisplayText;
  readonly boundsTiles: RegionTileRect;
  readonly doorTile: RegionTileCoord;
  readonly warpTargetNodeId?: RegionNodeId;
  readonly gate?: RegionGateRule;
}

export interface RegionEdge {
  readonly id: RegionEdgeId;
  readonly name: DisplayText;
  readonly fromNodeId: RegionNodeId;
  readonly toNodeId: RegionNodeId;
  readonly waypoints: readonly RegionTileCoord[];
  readonly reverseWaypoints?: readonly RegionTileCoord[];
  readonly distance: number;
  readonly routeNumber?: number;
  readonly isSeaRoute: boolean;
  readonly isWaterCrossing: boolean;
  readonly isTransitCaveWarp: boolean;
  readonly isOneWayForward?: boolean;
  readonly gate?: RegionGateRule;
}

export interface InterRegionLink {
  readonly id: InterRegionLinkId;
  readonly label: DisplayText;
  readonly kind: InterRegionLinkKind;
  readonly fromRegionId: RegionId;
  readonly fromNodeId: RegionNodeId;
  readonly toRegionId: RegionId;
  readonly toNodeId: RegionNodeId;
  readonly bidirectional: boolean;
  readonly distance: number;
  readonly waypoints?: readonly RegionTileCoord[];
  readonly arrivalFacing?: SpriteFacingDirection;
  readonly gate?: RegionGateRule;
}

export interface RegionZoneBinding {
  readonly zoneCode: number;
  readonly nodeId: RegionNodeId;
}

export interface RegionPackage {
  readonly version: 1;
  readonly regionId: RegionId;
  readonly displayName: DisplayText;
  readonly mapImage: RegionMapImage;
  readonly dimensions: RegionMapDimensions;
  readonly worldPlacement: RegionWorldPlacement;
  readonly startNodeId: RegionNodeId;
  readonly nodes: readonly RegionNode[];
  readonly edges: readonly RegionEdge[];
  readonly buildings: readonly RegionBuilding[];
  readonly interRegionLinks: readonly InterRegionLink[];
  readonly navGridBase64?: string;
  readonly zoneGridBase64?: string;
  readonly zoneBindings?: readonly RegionZoneBinding[];
}

export interface RegionAdjacencyEntry {
  readonly neighborId: RegionNodeId;
  readonly edgeId: RegionEdgeId;
  readonly cost: number;
  readonly isForward: boolean;
}

export interface HydratedRegionRuntime {
  readonly package: RegionPackage;
  readonly nodesById: ReadonlyMap<RegionNodeId, RegionNode>;
  readonly edgesById: ReadonlyMap<RegionEdgeId, RegionEdge>;
  readonly buildingsById: ReadonlyMap<RegionBuildingId, RegionBuilding>;
  readonly buildingsByNodeId: ReadonlyMap<RegionNodeId, readonly RegionBuilding[]>;
  readonly adjacency: ReadonlyMap<RegionNodeId, readonly RegionAdjacencyEntry[]>;
  readonly navGrid: Uint16Array | null;
  readonly zoneGrid: Uint8Array | null;
  readonly zoneNodeIdByCode: ReadonlyMap<number, RegionNodeId>;
}

export interface ResolvedInterRegionLink {
  readonly link: InterRegionLink;
  readonly fromWorldTile: RegionTileCoord;
  readonly toWorldTile: RegionTileCoord | null;
  readonly waypoints?: readonly RegionTileCoord[];
  readonly targetLoaded: boolean;
}
