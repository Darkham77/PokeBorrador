/**
 * src/types/map/poiTypes.ts
 *
 * DOMAIN CONTRACTS & TYPES FOR HETEROGENEOUS REGIONAL POIS & ROUTE NETWORKS
 *
 * Enforces strict Domain-Type-First governance:
 *   - Canonical POI types derived from finite const tuples.
 *   - Terrain placement preferences for intelligent geographical anchoring.
 *   - Bidirectional route edge representation compatible with SVG vector graphs.
 */

import type { AssetUri, DisplayText } from '@francogp/auditor';

import type { FishingOverrideMode } from '../adventure/continentAdventureTypes.ts';
import type { RouteGateRule } from '../adventure/routeGateTypes.ts';
import type { UrbanScale } from './continentTypes.ts';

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

export const POI_TERRAIN_PREFERENCES = [
  'flat_grass',
  'mountain_wall',
  'mountain_plateau',
  'coast_water',
  'forest_clearing'
] as const;
export type POITerrainPreference = (typeof POI_TERRAIN_PREFERENCES)[number];

export const ROUTE_TYPES = [
  'road',
  'mountain_pass',
  'water_crossing',
  'forest_path',
  'trail',
  'secondary'
] as const;
export type RouteType = (typeof ROUTE_TYPES)[number];

export const BRIDGE_STYLES = ['silence_wood', 'golden_wood', 'stone_pier'] as const;
export type BridgeStyle = (typeof BRIDGE_STYLES)[number];

export type { UrbanScale } from './continentTypes.ts';

export const PRIMARY_POI_TYPES = [
  'metropolis',
  'city',
  'town',
  'pokemon_league'
] as const satisfies readonly POIType[];
export type PrimaryPOIType = (typeof PRIMARY_POI_TYPES)[number];

export const SETTLEMENT_SCALES = [
  'metropolis',
  'city',
  'town'
] as const satisfies readonly PrimaryPOIType[];
export type SettlementScale = (typeof SETTLEMENT_SCALES)[number];

const PRIMARY_POI_TYPE_SET: ReadonlySet<string> = new Set(PRIMARY_POI_TYPES); // runtime-set: Estructura o identificador procedural de aventura

/** Returns true if the POI participates in the main route chain (cities, towns, league). */
export function isPrimaryNode(node: Pick<POINode, 'type'>): boolean {
  return PRIMARY_POI_TYPE_SET.has(node.type);
}

export const GEO_CARDINAL_DIRECTIONS = ['north', 'south', 'east', 'west'] as const;
export type CardinalDirection = (typeof GEO_CARDINAL_DIRECTIONS)[number];

const SPRITE_FACING_DIRECTIONS = ['up', 'down', 'left', 'right'] as const;
export type SpriteFacingDirection = (typeof SPRITE_FACING_DIRECTIONS)[number];

export const TRAVEL_TERRAIN_MODES = ['land', 'water'] as const;
export type TravelTerrainMode = (typeof TRAVEL_TERRAIN_MODES)[number];

export interface POIFootprint {
  readonly width: number;
  readonly height: number;
}

export interface POIGateway {
  readonly x: number;
  readonly y: number;
  readonly direction: CardinalDirection;
}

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

import type { AssetRotationDeg } from './canonicalAssetTypes.ts';

export interface UrbanBuildingPlacement {
  readonly id: DisplayText;
  readonly type: UrbanBuildingType;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly doorX: number;
  readonly doorY: number;
  readonly prefabFile: AssetUri;
  readonly pixelOffsetX?: number;
  readonly pixelOffsetY?: number;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly rotationDeg?: AssetRotationDeg;
  readonly isManual?: boolean;
  readonly gate?: RouteGateRule;
}

export type SettlementBuilding = UrbanBuildingPlacement;

export const URBAN_PROP_TYPES = [
  'lamp',
  'fence_h',
  'fence_v',
  'flower',
  'bush',
  'bench',
  'fountain',
  'statue',
  'mailbox',
  'signpost',
  'rock',
  'tree',
  'crates'
] as const;
export type UrbanPropType = (typeof URBAN_PROP_TYPES)[number];

export const URBAN_ELEMENT_TYPES = ['building', 'prop'] as const;
export type UrbanElementType = (typeof URBAN_ELEMENT_TYPES)[number];

export interface UrbanPropPlacement {
  readonly id?: DisplayText;
  readonly type: UrbanPropType;
  readonly x: number;
  readonly y: number;
  readonly prefabFile: AssetUri;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly rotationDeg?: AssetRotationDeg;
  readonly isManual?: boolean;
}

export const COMPACT_CARDINAL_DIRECTIONS = ['n', 's', 'w', 'e'] as const;
export type CompactCardinalDirection = (typeof COMPACT_CARDINAL_DIRECTIONS)[number];

export interface SettlementCurbPlacement {
  readonly x: number;
  readonly y: number;
  readonly direction: CompactCardinalDirection;
  readonly curbTile: AssetUri;
}

export const URBAN_ROAD_MATERIALS = ['dirt', 'paved', 'asphalt', 'stone', 'wood', 'brick'] as const;
export type UrbanRoadMaterial = (typeof URBAN_ROAD_MATERIALS)[number];

export const URBAN_FLOOR_STYLES = [
  'classic_lawn',
  'full_stone_metropolis',
  'coastal_sand_plaza'
] as const;
export type UrbanFloorStyle = (typeof URBAN_FLOOR_STYLES)[number];

export const URBAN_PERIMETER_FRAMES = [
  'open_natural',
  'mountain_amphitheater',
  'deep_forest_enclave',
  'walled_perimeter',
  'waterfront_moat'
] as const;
export type UrbanPerimeterFrame = (typeof URBAN_PERIMETER_FRAMES)[number];

export const URBAN_GARDEN_FOCUSES = [
  'gated_pokemon_park',
  'enclosed_house_yards',
  'pond_sanctuary',
  'fountain_plaza',
  'market_crates'
] as const;
export type UrbanGardenFocus = (typeof URBAN_GARDEN_FOCUSES)[number];

const URBAN_FENCE_STYLES = ['white_picket', 'wood_rail', 'wood_post'] as const;
export type UrbanFenceStyle = (typeof URBAN_FENCE_STYLES)[number];

const URBAN_PERIMETER_WALL_STYLES = [
  'white_picket',
  'wood_rail',
  'wood_post',
  'urban_hedge',
  'urban_railing'
] as const;
export type UrbanPerimeterWallStyle = (typeof URBAN_PERIMETER_WALL_STYLES)[number];

export interface UrbanGenome {
  readonly floorStyle: UrbanFloorStyle;
  readonly perimeterFrame: UrbanPerimeterFrame;
  readonly gardenFocus: UrbanGardenFocus;
  readonly fenceStyle: UrbanFenceStyle;
  readonly perimeterWallStyle?: UrbanPerimeterWallStyle;
}

export interface SettlementLayoutResult {
  readonly nodeId: DisplayText;
  readonly buildings: readonly UrbanBuildingPlacement[];
  readonly props: readonly UrbanPropPlacement[];
  readonly internalStreets: readonly { readonly x: number; readonly y: number }[];
  readonly pavedPlazaCells: readonly { readonly x: number; readonly y: number }[];
  readonly parkBedRects?: readonly {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  }[];
  readonly curbs?: readonly SettlementCurbPlacement[];
  readonly roadMaterial?: UrbanRoadMaterial;
}

export interface ParcelBoxRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const MOSAIC_ROUTE_COLOR_SLOTS = [0, 1, 2, 3, 4, 5] as const;
export type MosaicRouteColorSlot = (typeof MOSAIC_ROUTE_COLOR_SLOTS)[number];

const ROUTE_VISUAL_THEMES = [
  'classic_meadow',
  'cascading_ledges',
  'forest_fork',
  'river_crossing',
  'flower_gardens',
  'mountain_pass',
  'coastal_breeze',
  'rock_channel_slalom',
  'stepping_stone_islets',
  'sandbar_shoals',
  'mixed_coast_bridge',
  'mountain_tunnel'
] as const;
export type RouteVisualTheme = (typeof ROUTE_VISUAL_THEMES)[number];

export const PORT_LAYOUT_VARIANTS = [
  'classic_promenade',
  'cargo_quay_east',
  'lighthouse_harbor'
] as const;
export type PortLayoutVariant = (typeof PORT_LAYOUT_VARIANTS)[number];

export interface POINode {
  readonly id: DisplayText;
  readonly name: DisplayText;
  readonly type: POIType;
  readonly footprint: POIFootprint;
  readonly terrainPreference: POITerrainPreference;
  gridX: number;
  gridY: number;
  readonly elevation: number;
  readonly facing?: CardinalDirection;
  readonly portVariant?: PortLayoutVariant;
  readonly gateways?: readonly POIGateway[];
  readonly urbanLayout?: SettlementLayoutResult;
  readonly buildingFile?: AssetUri;
  readonly hasGym?: boolean;
  readonly hasPort?: boolean;
  readonly urbanScale?: UrbanScale;
  readonly roadMaterial?: UrbanRoadMaterial;
  readonly tier?: number;
  readonly progressionIndex?: number;
  readonly transitPairId?: DisplayText;
  readonly isTransitCaveEntry?: boolean;
  readonly isTransitCaveExit?: boolean;
  readonly transitTargetId?: DisplayText;
  readonly urbanTheme?: DisplayText;
  readonly urbanGenome?: UrbanGenome;
  readonly parcelBox?: ParcelBoxRect;
  readonly parcelBoxes?: readonly ParcelBoxRect[];
  readonly fishingOverride?: FishingOverrideMode;
}

export interface RouteWaypoint {
  readonly x: number;
  readonly y: number;
}

export interface RouteEdge {
  readonly id: DisplayText;
  readonly name?: DisplayText;
  readonly fromNodeId: DisplayText;
  readonly toNodeId: DisplayText;
  readonly routeType: RouteType;
  readonly distance: number;
  readonly anchor?: RouteWaypoint;
  readonly waypoints: readonly RouteWaypoint[];
  readonly branchWaypoints?: readonly RouteWaypoint[];
  readonly parcelBoxes?: readonly ParcelBoxRect[];
  readonly routeTheme?: RouteVisualTheme;
  readonly mosaicColorSlot?: MosaicRouteColorSlot;
  readonly isWaterCrossing?: boolean;
  readonly isSeaRoute?: boolean;
  readonly routeNumber?: number; // Sequential numbering for primary chain edges (1, 2, 3...)
  readonly isTransitCaveWarp?: boolean;
  readonly isOneWayForward?: boolean;
  readonly gate?: RouteGateRule;
  readonly fishingOverride?: FishingOverrideMode;
}

export interface RegionalSettlementNetwork {
  readonly nodes: readonly POINode[];
  readonly edges: readonly RouteEdge[];
}
