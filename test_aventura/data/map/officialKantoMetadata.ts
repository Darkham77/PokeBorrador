/**
 * test_aventura/data/map/officialKantoMetadata.ts
 *
 * DECLARATIVE CARTOGRAPHIC METADATA SSoT FOR THE OFFICIAL 410x400 FIRERED KANTO MAP
 *
 * Every tile coordinate `(x, y, w, h)` in this module is visually measured against
 * `test_aventura/assets/raw/kanto_full_official.png` (6560x6400 px = 410x400 exact 16x16 tiles):
 *   - 13 settlements / iconic landmarks with exact parcel boxes, walkable anchors, and clickable buildings.
 *   - 7 caves / tunnels (6 dual-portal transit pairs + single-mouth Cerulean Cave).
 *   - 4 Saffron Underground Path gatehouses (R5<->R6 and R7<->R8) with clickable warp footprints.
 *   - 13 route gatehouses (Saffron N/S/E/W, Cycling Road R16/R18, R11/R12, R12N, R15, R2E, League Reception,
 *     and Viridian Forest South/North portal gatehouses).
 *   - 5 roadside landmarks (Mt. Moon PokéCenter, Route 5 Daycare, Route 10 PokéCenter, Route 16 Fly House,
 *     Vermilion S.S. Anne Port).
 *   - All 25 official routes (R1–R25) with parcel boxes, anchors, waypoints, water/fishing flags,
 *     and canonical `RouteGateRule` progression chokepoints.
 */

import type { AssetUri, DisplayText } from '@francogp/auditor';

import type { FishingOverrideMode } from '../../types/adventure/continentAdventureTypes.ts';
import type { RouteGateRule } from '../../types/adventure/routeGateTypes.ts';
import type {
  CardinalDirection,
  ParcelBoxRect,
  PrimaryPOIType,
  RouteType,
  RouteWaypoint,
  UrbanBuildingPlacement,
  UrbanBuildingType
} from '../../types/map/poiTypes.ts';

export const OFFICIAL_KANTO_WIDTH = 410 as const;
export const OFFICIAL_KANTO_HEIGHT = 400 as const;
const OFFICIAL_KANTO_TILE_PX = 16 as const;

const OFFICIAL_RASTER_BUILDING_PREFAB = 'official_kanto_raster_footprint.png' as AssetUri;
const STATIC_CUTTABLE_TREE_PREFAB = 'poke_tree_cuttable.png' as AssetUri;

export const OFFICIAL_KANTO_SETTLEMENT_IDS = [
  'pallet',
  'viridian',
  'pewter',
  'cerulean',
  'bills_house',
  'power_plant',
  'vermilion',
  'lavender',
  'celadon',
  'saffron',
  'fuchsia',
  'cinnabar',
  'indigo_plateau'
] as const;
export type OfficialKantoSettlementId = (typeof OFFICIAL_KANTO_SETTLEMENT_IDS)[number];

export const OFFICIAL_KANTO_CAVE_IDS = [
  'mt_moon',
  'rock_tunnel',
  'digletts_cave',
  'seafoam_islands',
  'victory_road',
  'viridian_forest',
  'cerulean_cave',
  'pokemon_tower',
  'cinnabar_mansion'
] as const;
export type OfficialKantoCaveId = (typeof OFFICIAL_KANTO_CAVE_IDS)[number];

const OFFICIAL_KANTO_CAVE_ENDPOINT_IDS = [
  'mt_moon_entry',
  'mt_moon_exit',
  'rock_tunnel_entry',
  'rock_tunnel_exit',
  'digletts_cave_entry',
  'digletts_cave_exit',
  'seafoam_islands_entry',
  'seafoam_islands_exit',
  'victory_road_entry',
  'victory_road_exit',
  'viridian_forest_entry',
  'viridian_forest_exit',
  'cerulean_cave',
  'pokemon_tower',
  'cinnabar_mansion'
] as const;
export type OfficialKantoCaveEndpointId = (typeof OFFICIAL_KANTO_CAVE_ENDPOINT_IDS)[number];

const OFFICIAL_KANTO_UNDERGROUND_PAIR_IDS = ['underground_ns', 'underground_ew'] as const;
export type OfficialKantoUndergroundPairId = (typeof OFFICIAL_KANTO_UNDERGROUND_PAIR_IDS)[number];

const OFFICIAL_KANTO_UNDERGROUND_PORTAL_IDS = [
  'underground_r5',
  'underground_r6',
  'underground_r7',
  'underground_r8'
] as const;
export type OfficialKantoUndergroundPortalId =
  (typeof OFFICIAL_KANTO_UNDERGROUND_PORTAL_IDS)[number];

const OFFICIAL_KANTO_GATEHOUSE_IDS = [
  'gate_saffron_north',
  'gate_saffron_south',
  'gate_saffron_west',
  'gate_saffron_east',
  'gate_cycling_north',
  'gate_r16_fly_north',
  'gate_cycling_south',
  'gate_r11_r12',
  'gate_r12_north',
  'gate_r15_fuchsia',
  'gate_r2_east',
  'gate_league_reception',
  'gate_viridian_south',
  'gate_viridian_north'
] as const;
export type OfficialKantoGatehouseId = (typeof OFFICIAL_KANTO_GATEHOUSE_IDS)[number];

const OFFICIAL_KANTO_JUNCTION_IDS = [
  'junction_r2_north',
  'junction_r5_underground',
  'junction_r6_underground',
  'junction_r7_underground',
  'junction_r8_underground',
  'junction_r9_r10',
  'junction_r11_r12',
  'junction_r12_r13',
  'junction_r13_r14',
  'junction_r14_r15',
  'junction_r16_east',
  'junction_r17_r18',
  'junction_r19_r20',
  'junction_r23_water',
  'junction_r23_north',
  'junction_r24_r25'
] as const;
export type OfficialKantoJunctionId = (typeof OFFICIAL_KANTO_JUNCTION_IDS)[number];

const OFFICIAL_KANTO_ROADSIDE_LANDMARK_IDS = [
  'kanto_r3_pokecenter',
  'kanto_r5_daycare',
  'kanto_r10_pokecenter',
  'kanto_r16_fly_house',
  'kanto_r12_fishing_house',
  'vermilion_port'
] as const;
export type OfficialKantoRoadsideLandmarkId = (typeof OFFICIAL_KANTO_ROADSIDE_LANDMARK_IDS)[number];

export const OFFICIAL_KANTO_ROUTE_NUMBERS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25
] as const;
export type OfficialKantoRouteNumber = (typeof OFFICIAL_KANTO_ROUTE_NUMBERS)[number];

const OFFICIAL_KANTO_ROUTE_SEGMENT_IDS = [
  'kanto_r1',
  'kanto_r2_south',
  'kanto_r2_forest_exit',
  'kanto_r2_north',
  'kanto_r2_diglett',
  'kanto_r3',
  'kanto_r4',
  'kanto_r5',
  'kanto_r5_gate_approach',
  'kanto_r5_gate_link',
  'kanto_r6_gate_link',
  'kanto_r6_gate_approach',
  'kanto_r6',
  'kanto_r7',
  'kanto_r7_gate_approach',
  'kanto_r7_gate_link',
  'kanto_r8_gate_link',
  'kanto_r8_gate_approach',
  'kanto_r8',
  'kanto_r9',
  'kanto_r10_north',
  'kanto_r10_river',
  'kanto_r10_south',
  'kanto_r11',
  'kanto_r11_diglett',
  'kanto_r11_gate_link',
  'kanto_r12_gate_link',
  'kanto_r12_north',
  'kanto_r12_south',
  'kanto_r13',
  'kanto_r14',
  'kanto_r15',
  'kanto_r15_gate_link',
  'kanto_r16',
  'kanto_r17_cycling',
  'kanto_r18_west',
  'kanto_r18',
  'kanto_r19_sea',
  'kanto_r20_east_sea',
  'kanto_r20_west_sea',
  'kanto_r21_sea',
  'kanto_r22',
  'kanto_r23_south',
  'kanto_r23_water',
  'kanto_r23_victory',
  'kanto_r23_north',
  'kanto_r24',
  'kanto_cerulean_cave_canal',
  'kanto_lavender_pokemon_tower',
  'kanto_cinnabar_mansion',
  'kanto_r25',
  'kanto_r2_east',
  'kanto_r16_west',
  'kanto_r16_fly_path'
] as const;
export type OfficialKantoRouteSegmentId = (typeof OFFICIAL_KANTO_ROUTE_SEGMENT_IDS)[number];

export type OfficialKantoGraphEndpointId =
  | OfficialKantoSettlementId
  | OfficialKantoCaveEndpointId
  | OfficialKantoGatehouseId
  | OfficialKantoJunctionId
  | OfficialKantoUndergroundPortalId
  | OfficialKantoRoadsideLandmarkId;

export interface OfficialKantoSettlementSpec {
  readonly id: OfficialKantoSettlementId;
  readonly name: DisplayText;
  readonly poiType: PrimaryPOIType;
  readonly parcelBox: ParcelBoxRect;
  readonly anchor: RouteWaypoint;
  readonly elevation: number;
  readonly tier: number;
  readonly progressionIndex: number;
  readonly hasGym: boolean;
  readonly hasPort: boolean;
  readonly isSurfOnly: boolean;
  readonly fishingOverride?: FishingOverrideMode;
  readonly buildings: readonly UrbanBuildingPlacement[];
  readonly buildingGates?: Readonly<Partial<Record<UrbanBuildingType, RouteGateRule>>>;
}

export interface OfficialKantoCaveMouthSpec {
  readonly id: OfficialKantoCaveEndpointId;
  readonly label: DisplayText;
  /** Visual dark cave doorway tile embedded in the cliff/gatehouse wall. */
  readonly doorwayX: number;
  readonly doorwayY: number;
  /** Exact walkable standing tile directly in front of the mouth. */
  readonly mouthX: number;
  readonly mouthY: number;
  readonly connectedRouteNumber: OfficialKantoRouteNumber;
}

export interface OfficialKantoCaveSpec {
  readonly id: OfficialKantoCaveId;
  readonly transitPairId: OfficialKantoCaveId;
  readonly name: DisplayText;
  readonly isDualPortal: boolean;
  readonly tier: number;
  readonly progressionIndex: number;
  /** Ridge/massif center tile for unified macro-map pin display. */
  readonly unifiedPin: RouteWaypoint;
  readonly entry: OfficialKantoCaveMouthSpec;
  readonly exit?: OfficialKantoCaveMouthSpec;
  readonly fishingOverride?: FishingOverrideMode;
  readonly gate?: RouteGateRule;
}

export interface OfficialKantoUndergroundPortalSpec {
  readonly id: OfficialKantoUndergroundPortalId;
  readonly transitPairId: OfficialKantoUndergroundPairId;
  readonly name: DisplayText;
  readonly hostRouteNumber: 5 | 6 | 7 | 8;
  readonly hostJunctionId: OfficialKantoJunctionId;
  readonly partnerId: OfficialKantoUndergroundPortalId;
  readonly building: UrbanBuildingPlacement;
  readonly doorstep: RouteWaypoint;
}

export interface OfficialKantoUndergroundPairSpec {
  readonly pairId: OfficialKantoUndergroundPairId;
  readonly name: DisplayText;
  readonly fromPortalId: OfficialKantoUndergroundPortalId;
  readonly toPortalId: OfficialKantoUndergroundPortalId;
  readonly isTransitCaveWarp: boolean;
}

export interface OfficialKantoGatehouseSpec {
  readonly id: OfficialKantoGatehouseId;
  readonly name: DisplayText;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly facing: CardinalDirection;
  /** Exact interior doorway corridor stamped walkable on the navigation grid. */
  readonly corridorRect: ParcelBoxRect;
  /** Exterior approach/exit walkable tiles immediately outside both ends of the gatehouse. */
  readonly doorsteps: readonly [RouteWaypoint, RouteWaypoint];
  /** True when the gatehouse serves as a cave/forest portal entrance rather than a passthrough checkpoint. */
  readonly isCavePortalGatehouse?: boolean;
}

export interface OfficialKantoJunctionSpec {
  readonly id: OfficialKantoJunctionId;
  readonly name: DisplayText;
  readonly x: number;
  readonly y: number;
}

export interface OfficialKantoRoadsideLandmarkSpec {
  readonly id: OfficialKantoRoadsideLandmarkId;
  readonly name: DisplayText;
  readonly poiType: 'water_landmark' | 'port_dock';
  readonly hostRouteNumber?: OfficialKantoRouteNumber;
  readonly connectedNodeId: OfficialKantoGraphEndpointId;
  readonly anchor: RouteWaypoint;
  readonly building?: UrbanBuildingPlacement;
  readonly gate?: RouteGateRule;
}

export interface OfficialKantoRouteSpec {
  readonly id: OfficialKantoRouteSegmentId;
  readonly routeNumber: OfficialKantoRouteNumber;
  readonly name: DisplayText;
  readonly fromId: OfficialKantoGraphEndpointId;
  readonly toId: OfficialKantoGraphEndpointId;
  readonly routeType: RouteType;
  readonly parcelBoxes: readonly ParcelBoxRect[];
  readonly anchor: RouteWaypoint;
  readonly waypoints: readonly RouteWaypoint[];
  readonly isSeaRoute: boolean;
  readonly isWaterCrossing: boolean;
  readonly isTransitCaveWarp?: boolean;
  readonly isOneWayForward?: boolean;
  readonly fishingOverride?: FishingOverrideMode;
  readonly gate?: RouteGateRule;
}

export interface OfficialKantoProgressionGates {
  readonly snorlaxR12: RouteGateRule;
  readonly snorlaxR16: RouteGateRule;
  readonly saffronGuardNorth: RouteGateRule;
  readonly saffronGuardSouth: RouteGateRule;
  readonly saffronGuardWest: RouteGateRule;
  readonly saffronGuardEast: RouteGateRule;
  readonly cyclingRoadNorth: RouteGateRule;
  readonly cyclingRoadSouth: RouteGateRule;
  readonly pewterEastGuide: RouteGateRule;
  readonly cutRoute9: RouteGateRule;
  readonly cutRoute2Diglett: RouteGateRule;
  readonly cutRoute2East: RouteGateRule;
  readonly cutRoute16FlyHouse: RouteGateRule;
  readonly leagueReceptionR23: RouteGateRule;
  readonly surfR23Water: RouteGateRule;
  readonly victoryRoadStrength: RouteGateRule;
  readonly victoryRoadExitStrength: RouteGateRule;
  readonly ceruleanCave: RouteGateRule;
  readonly surfSeaRoute: RouteGateRule;
  readonly surfR10River: RouteGateRule;
  readonly safariZone: RouteGateRule;
  readonly vermilionPort: RouteGateRule;
  readonly viridianGym: RouteGateRule;
  readonly pewterMuseumRear: RouteGateRule;
  readonly vermilionGym: RouteGateRule;
  readonly lavenderTower: RouteGateRule;
  readonly celadonGym: RouteGateRule;
  readonly saffronSilph: RouteGateRule;
  readonly saffronGym: RouteGateRule;
  readonly cinnabarGym: RouteGateRule;
}

export interface OfficialKantoStaticObstacleSpec {
  readonly id: DisplayText;
  readonly x: number;
  readonly y: number;
  readonly prefabFile: AssetUri;
  readonly contextTag: DisplayText;
}

export interface OfficialKantoWorldMetadata {
  readonly width: typeof OFFICIAL_KANTO_WIDTH;
  readonly height: typeof OFFICIAL_KANTO_HEIGHT;
  readonly tilePx: typeof OFFICIAL_KANTO_TILE_PX;
  readonly startSettlementId: OfficialKantoSettlementId;
  readonly settlements: readonly OfficialKantoSettlementSpec[];
  readonly settlementsById: Readonly<
    Record<OfficialKantoSettlementId, OfficialKantoSettlementSpec>
  >;
  readonly caves: readonly OfficialKantoCaveSpec[];
  readonly cavesById: Readonly<Record<OfficialKantoCaveId, OfficialKantoCaveSpec>>;
  readonly undergroundPortals: readonly OfficialKantoUndergroundPortalSpec[];
  readonly undergroundPairs: readonly OfficialKantoUndergroundPairSpec[];
  readonly gatehouses: readonly OfficialKantoGatehouseSpec[];
  readonly gatehousesById: Readonly<Record<OfficialKantoGatehouseId, OfficialKantoGatehouseSpec>>;
  readonly junctions: readonly OfficialKantoJunctionSpec[];
  readonly roadsideLandmarks: readonly OfficialKantoRoadsideLandmarkSpec[];
  readonly routes: readonly OfficialKantoRouteSpec[];
  readonly progressionGates: OfficialKantoProgressionGates;
  readonly staticObstacles: readonly OfficialKantoStaticObstacleSpec[];
}

function building(
  id: DisplayText,
  type: UrbanBuildingType,
  x: number,
  y: number,
  width: number,
  height: number,
  doorX: number,
  doorY: number,
  gate?: RouteGateRule
): UrbanBuildingPlacement {
  return {
    id,
    type,
    x,
    y,
    width,
    height,
    doorX,
    doorY,
    prefabFile: OFFICIAL_RASTER_BUILDING_PREFAB,
    ...(gate ? { gate } : {})
  };
}

const SAFFRON_GUARD_BASE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'story_flag', flagId: 'guardia_azafran_agua' }],
  blockMessage: 'El guardia de Ciudad Azafrán está sediento. Dale Té o una bebida para pasar.'
};

const CYCLING_ROAD_BASE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'hm', hmId: 'Bicicleta' }],
  blockMessage: '¡Alto! Necesitas una Bicicleta para entrar al Camino de Bicis.'
};

const PROGRESSION_GATES: OfficialKantoProgressionGates = {
  snorlaxR12: {
    mode: 'all',
    conditions: [{ kind: 'story_flag', flagId: 'snorlax_r12_cleared' }],
    blockMessage: '¡Un Snorlax gigante duerme en el Puente Silencio! Necesitas la Pokéflauta.',
    obstaclePosition: { x: 398, y: 220 }
  },
  snorlaxR16: {
    mode: 'all',
    conditions: [{ kind: 'story_flag', flagId: 'snorlax_r16_cleared' }],
    blockMessage:
      '¡Un Snorlax gigante bloquea la Ruta 16! Necesitas la Pokéflauta para despertarlo.',
    obstaclePosition: { x: 163, y: 143 }
  },
  saffronGuardNorth: {
    ...SAFFRON_GUARD_BASE,
    obstaclePosition: { x: 288, y: 116 }
  },
  saffronGuardSouth: {
    ...SAFFRON_GUARD_BASE,
    obstaclePosition: { x: 288, y: 163 }
  },
  saffronGuardWest: {
    ...SAFFRON_GUARD_BASE,
    obstaclePosition: { x: 258, y: 140 }
  },
  saffronGuardEast: {
    ...SAFFRON_GUARD_BASE,
    obstaclePosition: { x: 315, y: 140 }
  },
  cyclingRoadNorth: {
    ...CYCLING_ROAD_BASE,
    obstaclePosition: { x: 155, y: 143 }
  },
  cyclingRoadSouth: {
    ...CYCLING_ROAD_BASE,
    obstaclePosition: { x: 176, y: 319 }
  },
  pewterEastGuide: {
    mode: 'all',
    conditions: [{ kind: 'min_badges', count: 1 }],
    blockMessage:
      '¡Espera! Aún no has desafiado al Gimnasio de Ciudad Plateada. Necesitas la Medalla Roca (1 medalla) para avanzar a la Ruta 3.',
    obstaclePosition: { x: 92, y: 80 }
  },
  cutRoute9: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Corte' }],
    blockMessage: 'Un arbusto bloquea la entrada a la Ruta 9. Necesitas MO01 Corte.',
    obstaclePosition: { x: 314, y: 58 }
  },
  cutRoute2Diglett: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Corte' }],
    blockMessage:
      'Un arbusto cierra el paso hacia Ruta 2 Este y Cueva Diglett. Necesitas MO01 Corte.',
    obstaclePosition: { x: 72, y: 114 }
  },
  cutRoute2East: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Corte' }],
    blockMessage:
      'Dos árboles bloquean el paso entre Ruta 2 Oeste y Ruta 2 Este. Necesitas MO01 Corte.',
    obstaclePosition: { x: 74, y: 169 },
    extraObstaclePositions: [{ x: 74, y: 162 }]
  },
  cutRoute16FlyHouse: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Corte' }],
    blockMessage:
      'Un arbusto bloquea el acceso a la Casa de Vuelo en Ruta 16. Necesitas MO01 Corte.',
    obstaclePosition: { x: 173, y: 141 }
  },
  leagueReceptionR23: {
    mode: 'all',
    conditions: [{ kind: 'min_badges', count: 8 }],
    blockMessage:
      '¡Alto! Solo entrenadores con las 8 Medallas de Kanto pueden cruzar la Caseta de Recepción hacia la Ruta 23 y la Liga Pokémon.',
    obstaclePosition: { x: 8, y: 189 }
  },
  surfR23Water: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Surf' }],
    blockMessage: 'Necesitas MO03 Surf para cruzar el río de la Ruta 23 hacia la Liga Pokémon.'
  },
  victoryRoadStrength: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Fuerza' }],
    blockMessage: 'Grandes rocas bloquean la Calle Victoria. Necesitas MO04 Fuerza.',
    obstaclePosition: { x: 5, y: 58 }
  },
  victoryRoadExitStrength: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Fuerza' }],
    blockMessage: 'Grandes rocas bloquean la Calle Victoria. Necesitas MO04 Fuerza.',
    obstaclePosition: { x: 18, y: 58 }
  },
  ceruleanCave: {
    mode: 'all',
    conditions: [
      { kind: 'hm', hmId: 'Surf' },
      { kind: 'story_flag', flagId: 'campeon_kanto' }
    ],
    blockMessage:
      'La Cueva Celeste exige MO03 Surf y haber conquistado la Liga Pokémon (Campeón de Kanto).',
    obstaclePosition: { x: 265, y: 53 }
  },
  surfSeaRoute: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Surf' }],
    blockMessage: 'Aguas profundas del Mar de Kanto. Necesitas MO03 Surf para navegar.'
  },
  surfR10River: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Surf' }],
    blockMessage: 'El río hacia la Central Eléctrica requiere MO03 Surf.'
  },
  safariZone: {
    mode: 'all',
    conditions: [{ kind: 'item', itemId: 'pase_safari' }],
    blockMessage: 'Necesitas el Pase Safari para entrar a la Zona Safari de Ciudad Fucsia.',
    obstaclePosition: { x: 216, y: 306 }
  },
  vermilionPort: {
    mode: 'all',
    conditions: [{ kind: 'item', itemId: 'ticket_ss_anne' }],
    blockMessage: '¡Alto! Necesitas el Ticket S.S. Anne para abordar el crucero en Puerto Carmín.',
    obstaclePosition: { x: 287, y: 234 }
  },
  viridianGym: {
    mode: 'all',
    conditions: [
      { kind: 'min_badges', count: 7 },
      { kind: 'story_flag', flagId: 'silph_co_liberada' }
    ],
    blockMessage:
      'El Gimnasio de Ciudad Verde está cerrado. El Líder regresará cuando tengas 7 medallas y liberes Silph S.A.',
    obstaclePosition: { x: 84, y: 191 }
  },
  pewterMuseumRear: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Corte' }],
    blockMessage:
      'Un árbol bloquea el ala trasera del Museo de Plateada (Ámbar Viejo). Necesitas MO01 Corte.',
    obstaclePosition: { x: 79, y: 65 }
  },
  vermilionGym: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Corte' }],
    blockMessage:
      'Un arbusto bloquea la entrada al Gimnasio de Ciudad Carmín. Necesitas MO01 Corte.',
    obstaclePosition: { x: 283, y: 224 }
  },
  lavenderTower: {
    mode: 'all',
    conditions: [{ kind: 'item', itemId: 'silph_scope' }],
    blockMessage:
      'Un fantasma impide subir por la Torre Pokémon. Necesitas el Visor Silph para identificarlo.',
    obstaclePosition: { x: 402, y: 137 }
  },
  celadonGym: {
    mode: 'all',
    conditions: [{ kind: 'hm', hmId: 'Corte' }],
    blockMessage:
      'Un arbusto bloquea el acceso al Gimnasio de Ciudad Azulona. Necesitas MO01 Corte.',
    obstaclePosition: { x: 220, y: 155 }
  },
  saffronSilph: {
    mode: 'all',
    conditions: [{ kind: 'story_flag', flagId: 'torre_pokemon_libre' }],
    blockMessage:
      'Un recluta del Team Rocket bloquea Silph S.A. Libera primero la Torre Pokémon en Pueblo Lavanda.',
    obstaclePosition: { x: 287, y: 144 }
  },
  saffronGym: {
    mode: 'all',
    conditions: [{ kind: 'story_flag', flagId: 'silph_co_liberada' }],
    blockMessage:
      'Un recluta del Team Rocket impide entrar al Gimnasio de Ciudad Azafrán. Libera primero Silph S.A.',
    obstaclePosition: { x: 300, y: 126 }
  },
  cinnabarGym: {
    mode: 'all',
    conditions: [{ kind: 'item', itemId: 'llave_secreta' }],
    blockMessage:
      'La puerta del Gimnasio de Isla Canela está cerrada con llave. Necesitas la Llave Secreta de la Mansión Pokémon.',
    obstaclePosition: { x: 80, y: 385 }
  }
} as const;

const SETTLEMENTS: readonly OfficialKantoSettlementSpec[] = [
  {
    id: 'pallet',
    name: 'Pueblo Paleta',
    poiType: 'town',
    parcelBox: { x: 61, y: 261, w: 22, h: 19 },
    anchor: { x: 71, y: 268 },
    elevation: 0,
    tier: 1,
    progressionIndex: 0,
    hasGym: false,
    hasPort: false,
    isSurfOnly: false,
    buildings: [building('pallet_oaks_lab', 'lab', 73, 269, 7, 5, 76, 273)]
  },
  {
    id: 'viridian',
    name: 'Ciudad Verde',
    poiType: 'city',
    parcelBox: { x: 56, y: 181, w: 34, h: 34 },
    anchor: { x: 70, y: 201 },
    elevation: 0,
    tier: 1,
    progressionIndex: 1,
    hasGym: true,
    hasPort: false,
    isSurfOnly: false,
    buildings: [
      building('viridian_pokecenter', 'pokecenter', 72, 203, 5, 4, 74, 206),
      building('viridian_pokemart', 'pokemart', 82, 196, 4, 4, 84, 199),
      building('viridian_gym', 'gym', 81, 186, 6, 5, 84, 190, PROGRESSION_GATES.viridianGym)
    ],
    buildingGates: {
      gym: PROGRESSION_GATES.viridianGym
    }
  },
  {
    id: 'pewter',
    name: 'Ciudad Plateada',
    poiType: 'city',
    parcelBox: { x: 54, y: 60, w: 35, h: 35 },
    anchor: { x: 71, y: 78 },
    elevation: 0,
    tier: 1,
    progressionIndex: 2,
    hasGym: true,
    hasPort: false,
    isSurfOnly: false,
    fishingOverride: 'deny',
    buildings: [
      building('pewter_museum', 'museum', 60, 60, 11, 7, 65, 66),
      building(
        'pewter_museum_rear',
        'lab',
        71,
        61,
        5,
        4,
        73,
        64,
        PROGRESSION_GATES.pewterMuseumRear
      ),
      building('pewter_gym', 'gym', 60, 72, 7, 5, 63, 76),
      building('pewter_pokemart', 'pokemart', 74, 75, 4, 4, 76, 78),
      building('pewter_pokecenter', 'pokecenter', 63, 82, 5, 4, 65, 85)
    ],
    buildingGates: {
      lab: PROGRESSION_GATES.pewterMuseumRear
    }
  },
  {
    id: 'cerulean',
    name: 'Ciudad Celeste',
    poiType: 'city',
    parcelBox: { x: 270, y: 45, w: 37, h: 31 },
    anchor: { x: 284, y: 61 },
    elevation: 0,
    tier: 2,
    progressionIndex: 3,
    hasGym: true,
    hasPort: false,
    isSurfOnly: false,
    buildings: [
      building('cerulean_pokecenter', 'pokecenter', 284, 56, 5, 4, 286, 59),
      building('cerulean_gym', 'gym', 292, 57, 7, 5, 295, 61),
      building('cerulean_bike_shop', 'bike_shop', 276, 63, 4, 6, 277, 68),
      building('cerulean_pokemart', 'pokemart', 291, 65, 4, 4, 293, 68)
    ]
  },
  {
    id: 'bills_house',
    name: 'Cabo Celeste (Casa de Bill)',
    poiType: 'town',
    parcelBox: { x: 341, y: 1, w: 21, h: 13 },
    anchor: { x: 351, y: 7 },
    elevation: 0,
    tier: 2,
    progressionIndex: 3,
    hasGym: false,
    hasPort: false,
    isSurfOnly: false,
    buildings: [building('bills_cottage', 'lab', 349, 1, 5, 4, 351, 4)]
  },
  {
    id: 'power_plant',
    name: 'Central Eléctrica (Ruta 10)',
    poiType: 'town',
    parcelBox: { x: 385, y: 81, w: 20, h: 19 },
    anchor: { x: 391, y: 94 },
    elevation: 0,
    tier: 3,
    progressionIndex: 6,
    hasGym: false,
    hasPort: false,
    isSurfOnly: true,
    buildings: [building('kanto_power_plant', 'power_plant', 387, 85, 9, 7, 391, 91)]
  },
  {
    id: 'vermilion',
    name: 'Ciudad Carmín',
    poiType: 'city',
    parcelBox: { x: 271, y: 201, w: 35, h: 33 },
    anchor: { x: 288, y: 215 },
    elevation: 0,
    tier: 2,
    progressionIndex: 4,
    hasGym: true,
    hasPort: true,
    isSurfOnly: false,
    buildings: [
      building('vermilion_pokecenter', 'pokecenter', 277, 203, 5, 4, 279, 206),
      building('vermilion_fishing_house', 'fishing_house', 272, 203, 5, 4, 273, 206),
      building('vermilion_fan_club', 'fan_club', 275, 214, 5, 4, 276, 217),
      building('vermilion_pokemart', 'pokemart', 291, 214, 4, 4, 293, 217),
      building('vermilion_gym', 'gym', 275, 221, 7, 5, 278, 225, PROGRESSION_GATES.vermilionGym)
    ],
    buildingGates: {
      gym: PROGRESSION_GATES.vermilionGym
    }
  },
  {
    id: 'lavender',
    name: 'Pueblo Lavanda',
    poiType: 'town',
    parcelBox: { x: 384, y: 122, w: 23, h: 27 },
    anchor: { x: 398, y: 138 },
    elevation: 0,
    tier: 3,
    progressionIndex: 5,
    hasGym: false,
    hasPort: false,
    isSurfOnly: false,
    fishingOverride: 'deny',
    buildings: [
      building('lavender_pokecenter', 'pokecenter', 388, 132, 5, 4, 390, 135),
      building(
        'lavender_pokemon_tower',
        'tower',
        399,
        122,
        7,
        15,
        402,
        136,
        PROGRESSION_GATES.lavenderTower
      ),
      building('lavender_pokemart', 'pokemart', 402, 142, 4, 4, 404, 145)
    ],
    buildingGates: {
      tower: PROGRESSION_GATES.lavenderTower
    }
  },
  {
    id: 'celadon',
    name: 'Ciudad Azulona',
    poiType: 'city',
    parcelBox: { x: 183, y: 123, w: 54, h: 33 },
    anchor: { x: 200, y: 138 },
    elevation: 0,
    tier: 3,
    progressionIndex: 6,
    hasGym: true,
    hasPort: false,
    isSurfOnly: false,
    buildings: [
      building('celadon_dept_store', 'dept_store', 189, 125, 9, 10, 191, 134),
      building('celadon_condo', 'condo', 207, 124, 7, 8, 210, 131),
      building('celadon_pokecenter', 'pokecenter', 226, 128, 5, 4, 228, 131),
      building('celadon_game_corner', 'game_corner', 211, 137, 7, 5, 214, 141),
      building('celadon_gym', 'gym', 188, 146, 8, 5, 191, 150, PROGRESSION_GATES.celadonGym)
    ],
    buildingGates: {
      gym: PROGRESSION_GATES.celadonGym
    }
  },
  {
    id: 'saffron',
    name: 'Ciudad Azafrán',
    poiType: 'city',
    parcelBox: { x: 268, y: 121, w: 40, h: 37 },
    anchor: { x: 287, y: 145 },
    elevation: 0,
    tier: 3,
    progressionIndex: 7,
    hasGym: true,
    hasPort: false,
    isSurfOnly: false,
    fishingOverride: 'deny',
    buildings: [
      building(
        'saffron_silph_co',
        'corp_tower',
        283,
        130,
        9,
        14,
        287,
        143,
        PROGRESSION_GATES.saffronSilph
      ),
      building('saffron_dojo', 'dojo', 291, 122, 6, 4, 294, 125),
      building('saffron_gym', 'gym', 297, 121, 7, 5, 300, 125, PROGRESSION_GATES.saffronGym),
      building('saffron_pokemart', 'pokemart', 292, 131, 4, 4, 294, 134),
      building('saffron_pokecenter', 'pokecenter', 276, 148, 5, 4, 278, 151)
    ],
    buildingGates: {
      corp_tower: PROGRESSION_GATES.saffronSilph,
      gym: PROGRESSION_GATES.saffronGym
    }
  },
  {
    id: 'fuchsia',
    name: 'Ciudad Fucsia',
    poiType: 'city',
    parcelBox: { x: 185, y: 298, w: 64, h: 52 },
    anchor: { x: 220, y: 321 },
    elevation: 0,
    tier: 4,
    progressionIndex: 8,
    hasGym: true,
    hasPort: false,
    isSurfOnly: false,
    buildings: [
      building('fuchsia_safari_gate', 'safari_zone_gate', 214, 298, 6, 8, 216, 305),
      building('fuchsia_pokemart', 'pokemart', 201, 312, 4, 4, 203, 315),
      building('fuchsia_gym', 'gym', 198, 328, 7, 5, 201, 332),
      building('fuchsia_pokecenter', 'pokecenter', 215, 328, 5, 4, 217, 331),
      building('fuchsia_good_rod_house', 'fishing_house', 229, 328, 5, 4, 230, 331)
    ]
  },
  {
    id: 'cinnabar',
    name: 'Isla Canela',
    poiType: 'town',
    parcelBox: { x: 64, y: 374, w: 20, h: 22 },
    anchor: { x: 76, y: 386 },
    elevation: 0,
    tier: 4,
    progressionIndex: 9,
    hasGym: true,
    hasPort: false,
    isSurfOnly: true,
    buildings: [
      building('cinnabar_mansion', 'cinnabar_mansion', 65, 379, 7, 6, 68, 384),
      building('cinnabar_gym', 'gym', 77, 380, 6, 5, 80, 384, PROGRESSION_GATES.cinnabarGym),
      building('cinnabar_lab', 'cinnabar_lab', 65, 386, 7, 4, 68, 389),
      building('cinnabar_pokecenter', 'pokecenter', 72, 388, 5, 4, 74, 391),
      building('cinnabar_pokemart', 'pokemart', 77, 388, 4, 4, 79, 391)
    ],
    buildingGates: {
      gym: PROGRESSION_GATES.cinnabarGym
    }
  },
  {
    id: 'indigo_plateau',
    name: 'Meseta Añil (Liga Pokémon)',
    poiType: 'pokemon_league',
    parcelBox: { x: 2, y: 0, w: 23, h: 49 },
    anchor: { x: 11, y: 18 },
    elevation: 1,
    tier: 5,
    progressionIndex: 10,
    hasGym: false,
    hasPort: false,
    isSurfOnly: false,
    fishingOverride: 'deny',
    buildings: [building('indigo_pokemon_league', 'pokemon_league', 6, 0, 11, 17, 11, 16)]
  }
] as const;

const SETTLEMENTS_BY_ID: Readonly<Record<OfficialKantoSettlementId, OfficialKantoSettlementSpec>> =
  Object.fromEntries(SETTLEMENTS.map((s) => [s.id, s])) as Record<
    OfficialKantoSettlementId,
    OfficialKantoSettlementSpec
  >;

const CAVES: readonly OfficialKantoCaveSpec[] = [
  {
    id: 'mt_moon',
    transitPairId: 'mt_moon',
    name: 'Monte Moon',
    isDualPortal: true,
    tier: 2,
    progressionIndex: 2,
    unifiedPin: { x: 181, y: 52 },
    entry: {
      id: 'mt_moon_entry',
      label: 'Monte Moon (Oeste · Ruta 3)',
      doorwayX: 175,
      doorwayY: 55,
      mouthX: 175,
      mouthY: 56,
      connectedRouteNumber: 3
    },
    exit: {
      id: 'mt_moon_exit',
      label: 'Monte Moon (Este · Ruta 4)',
      doorwayX: 188,
      doorwayY: 55,
      mouthX: 188,
      mouthY: 56,
      connectedRouteNumber: 4
    },
    fishingOverride: 'deny'
  },
  {
    id: 'rock_tunnel',
    transitPairId: 'rock_tunnel',
    name: 'Túnel Roca',
    isDualPortal: true,
    tier: 3,
    progressionIndex: 5,
    unifiedPin: { x: 378, y: 88 },
    entry: {
      id: 'rock_tunnel_entry',
      label: 'Túnel Roca (Norte · Ruta 10)',
      doorwayX: 392,
      doorwayY: 69,
      mouthX: 392,
      mouthY: 70,
      connectedRouteNumber: 10
    },
    exit: {
      id: 'rock_tunnel_exit',
      label: 'Túnel Roca (Sur · Ruta 10)',
      doorwayX: 392,
      doorwayY: 107,
      mouthX: 392,
      mouthY: 108,
      connectedRouteNumber: 10
    },
    fishingOverride: 'deny'
  },
  {
    id: 'digletts_cave',
    transitPairId: 'digletts_cave',
    name: 'Cueva Diglett',
    isDualPortal: true,
    tier: 2,
    progressionIndex: 4,
    unifiedPin: { x: 77, y: 108 },
    entry: {
      id: 'digletts_cave_entry',
      label: 'Cueva Diglett (Norte · Ruta 2)',
      doorwayX: 77,
      doorwayY: 111,
      mouthX: 77,
      mouthY: 112,
      connectedRouteNumber: 2
    },
    exit: {
      id: 'digletts_cave_exit',
      label: 'Cueva Diglett (Sur · Ruta 11)',
      doorwayX: 318,
      doorwayY: 217,
      mouthX: 318,
      mouthY: 218,
      connectedRouteNumber: 11
    },
    fishingOverride: 'deny'
  },
  {
    id: 'seafoam_islands',
    transitPairId: 'seafoam_islands',
    name: 'Islas Espuma',
    isDualPortal: true,
    tier: 4,
    progressionIndex: 9,
    unifiedPin: { x: 150, y: 387 },
    entry: {
      id: 'seafoam_islands_entry',
      label: 'Islas Espuma (Oeste · Ruta 20)',
      doorwayX: 156,
      doorwayY: 394,
      mouthX: 156,
      mouthY: 395,
      connectedRouteNumber: 20
    },
    exit: {
      id: 'seafoam_islands_exit',
      label: 'Islas Espuma (Este · Ruta 20)',
      doorwayX: 144,
      doorwayY: 388,
      mouthX: 144,
      mouthY: 389,
      connectedRouteNumber: 20
    },
    fishingOverride: 'allow'
  },
  {
    id: 'victory_road',
    transitPairId: 'victory_road',
    name: 'Calle Victoria',
    isDualPortal: true,
    tier: 5,
    progressionIndex: 10,
    unifiedPin: { x: 11, y: 54 },
    entry: {
      id: 'victory_road_entry',
      label: 'Calle Victoria (Sur · Ruta 23)',
      doorwayX: 5,
      doorwayY: 58,
      mouthX: 5,
      mouthY: 59,
      connectedRouteNumber: 23
    },
    exit: {
      id: 'victory_road_exit',
      label: 'Calle Victoria (Norte · Meseta Añil)',
      doorwayX: 18,
      doorwayY: 58,
      mouthX: 18,
      mouthY: 59,
      connectedRouteNumber: 23
    },
    fishingOverride: 'deny',
    gate: PROGRESSION_GATES.victoryRoadStrength
  },
  {
    id: 'viridian_forest',
    transitPairId: 'viridian_forest',
    name: 'Bosque Verde',
    isDualPortal: true,
    tier: 1,
    progressionIndex: 1,
    unifiedPin: { x: 66, y: 132 },
    entry: {
      id: 'viridian_forest_entry',
      label: 'Bosque Verde (Sur · Ruta 2)',
      doorwayX: 66,
      doorwayY: 151,
      mouthX: 66,
      mouthY: 152,
      connectedRouteNumber: 2
    },
    exit: {
      id: 'viridian_forest_exit',
      label: 'Bosque Verde (Norte · Ruta 2)',
      doorwayX: 66,
      doorwayY: 113,
      mouthX: 66,
      mouthY: 112,
      connectedRouteNumber: 2
    },
    fishingOverride: 'deny'
  },
  {
    id: 'cerulean_cave',
    transitPairId: 'cerulean_cave',
    name: 'Cueva Celeste (Cueva de Mewtwo)',
    isDualPortal: false,
    tier: 5,
    progressionIndex: 11,
    unifiedPin: { x: 264, y: 50 },
    entry: {
      id: 'cerulean_cave',
      label: 'Cueva Celeste (Cueva de Mewtwo)',
      doorwayX: 264,
      doorwayY: 52,
      mouthX: 264,
      mouthY: 53,
      connectedRouteNumber: 24
    },
    fishingOverride: 'allow',
    gate: PROGRESSION_GATES.ceruleanCave
  },
  {
    id: 'pokemon_tower',
    transitPairId: 'pokemon_tower',
    name: 'Torre Pokémon',
    isDualPortal: false,
    tier: 3,
    progressionIndex: 5,
    unifiedPin: { x: 402, y: 130 },
    entry: {
      id: 'pokemon_tower',
      label: 'Torre Pokémon',
      doorwayX: 402,
      doorwayY: 132,
      mouthX: 402,
      mouthY: 132,
      connectedRouteNumber: 10
    },
    fishingOverride: 'deny'
  },
  {
    id: 'cinnabar_mansion',
    transitPairId: 'cinnabar_mansion',
    name: 'Mansión Pokémon',
    isDualPortal: false,
    tier: 4,
    progressionIndex: 9,
    unifiedPin: { x: 68, y: 382 },
    entry: {
      id: 'cinnabar_mansion',
      label: 'Mansión Pokémon',
      doorwayX: 68,
      doorwayY: 381,
      mouthX: 68,
      mouthY: 381,
      connectedRouteNumber: 21
    },
    fishingOverride: 'deny'
  }
] as const;

const CAVES_BY_ID: Readonly<Record<OfficialKantoCaveId, OfficialKantoCaveSpec>> =
  Object.fromEntries(CAVES.map((c) => [c.id, c])) as Record<
    OfficialKantoCaveId,
    OfficialKantoCaveSpec
  >;

const UNDERGROUND_PORTALS: readonly OfficialKantoUndergroundPortalSpec[] = [
  {
    id: 'underground_r5',
    transitPairId: 'underground_ns',
    name: 'Vía Subterránea Norte (Ruta 5)',
    hostRouteNumber: 5,
    hostJunctionId: 'junction_r5_underground',
    partnerId: 'underground_r6',
    building: building('underground_r5_house', 'house', 294, 108, 4, 4, 295, 111),
    doorstep: { x: 295, y: 112 }
  },
  {
    id: 'underground_r6',
    transitPairId: 'underground_ns',
    name: 'Vía Subterránea Sur (Ruta 6)',
    hostRouteNumber: 6,
    hostJunctionId: 'junction_r6_underground',
    partnerId: 'underground_r5',
    building: building('underground_r6_house', 'house', 294, 170, 4, 4, 295, 173),
    doorstep: { x: 295, y: 174 }
  },
  {
    id: 'underground_r7',
    transitPairId: 'underground_ew',
    name: 'Vía Subterránea Oeste (Ruta 7)',
    hostRouteNumber: 7,
    hostJunctionId: 'junction_r7_underground',
    partnerId: 'underground_r8',
    building: building('underground_r7_house', 'house', 246, 141, 4, 4, 247, 144),
    doorstep: { x: 247, y: 145 }
  },
  {
    id: 'underground_r8',
    transitPairId: 'underground_ew',
    name: 'Vía Subterránea Este (Ruta 8)',
    hostRouteNumber: 8,
    hostJunctionId: 'junction_r8_underground',
    partnerId: 'underground_r7',
    building: building('underground_r8_house', 'house', 324, 131, 4, 4, 325, 134),
    doorstep: { x: 325, y: 135 }
  }
] as const;

const UNDERGROUND_PAIRS: readonly OfficialKantoUndergroundPairSpec[] = [
  {
    pairId: 'underground_ns',
    name: 'Vía Subterránea (Ruta 5 ↔ Ruta 6)',
    fromPortalId: 'underground_r5',
    toPortalId: 'underground_r6',
    isTransitCaveWarp: true
  },
  {
    pairId: 'underground_ew',
    name: 'Vía Subterránea (Ruta 7 ↔ Ruta 8)',
    fromPortalId: 'underground_r7',
    toPortalId: 'underground_r8',
    isTransitCaveWarp: true
  }
] as const;

const GATEHOUSES: readonly OfficialKantoGatehouseSpec[] = [
  {
    id: 'gate_saffron_north',
    name: 'Caseta Azafrán (Norte · Ruta 5)',
    x: 286,
    y: 113,
    width: 6,
    height: 7,
    facing: 'south',
    corridorRect: { x: 288, y: 113, w: 2, h: 7 },
    doorsteps: [
      { x: 288, y: 112 },
      { x: 288, y: 120 }
    ]
  },
  {
    id: 'gate_saffron_south',
    name: 'Caseta Azafrán (Sur · Ruta 6)',
    x: 286,
    y: 160,
    width: 6,
    height: 7,
    facing: 'south',
    corridorRect: { x: 288, y: 160, w: 2, h: 7 },
    doorsteps: [
      { x: 288, y: 159 },
      { x: 288, y: 167 }
    ]
  },
  {
    id: 'gate_saffron_west',
    name: 'Caseta Azafrán (Oeste · Ruta 7)',
    x: 255,
    y: 137,
    width: 8,
    height: 5,
    facing: 'east',
    corridorRect: { x: 255, y: 139, w: 8, h: 1 },
    doorsteps: [
      { x: 254, y: 139 },
      { x: 263, y: 139 }
    ]
  },
  {
    id: 'gate_saffron_east',
    name: 'Caseta Azafrán (Este · Ruta 8)',
    x: 313,
    y: 137,
    width: 8,
    height: 5,
    facing: 'east',
    corridorRect: { x: 313, y: 139, w: 8, h: 1 },
    doorsteps: [
      { x: 312, y: 139 },
      { x: 321, y: 139 }
    ]
  },
  {
    id: 'gate_cycling_north',
    name: 'Caseta Camino de Bicis (Ruta 16)',
    x: 152,
    y: 141,
    width: 8,
    height: 5,
    facing: 'east',
    corridorRect: { x: 152, y: 143, w: 8, h: 1 },
    doorsteps: [
      { x: 151, y: 143 },
      { x: 160, y: 143 }
    ]
  },
  {
    id: 'gate_r16_fly_north',
    name: 'Caseta Superior Ruta 16 (Casa de Vuelo)',
    x: 152,
    y: 133,
    width: 8,
    height: 5,
    facing: 'east',
    corridorRect: { x: 152, y: 136, w: 8, h: 1 },
    doorsteps: [
      { x: 151, y: 136 },
      { x: 160, y: 136 }
    ]
  },
  {
    id: 'gate_cycling_south',
    name: 'Caseta Camino de Bicis (Ruta 18)',
    x: 173,
    y: 317,
    width: 8,
    height: 5,
    facing: 'east',
    corridorRect: { x: 173, y: 319, w: 8, h: 1 },
    doorsteps: [
      { x: 172, y: 319 },
      { x: 181, y: 319 }
    ]
  },
  {
    id: 'gate_r11_r12',
    name: 'Caseta Ruta 11 · Puente Silencio',
    x: 370,
    y: 217,
    width: 8,
    height: 5,
    facing: 'east',
    corridorRect: { x: 370, y: 219, w: 8, h: 1 },
    doorsteps: [
      { x: 369, y: 219 },
      { x: 378, y: 219 }
    ]
  },
  {
    id: 'gate_r12_north',
    name: 'Caseta Puente Silencio (Ruta 12)',
    x: 395,
    y: 166,
    width: 6,
    height: 7,
    facing: 'south',
    corridorRect: { x: 397, y: 166, w: 2, h: 7 },
    doorsteps: [
      { x: 397, y: 165 },
      { x: 397, y: 173 }
    ]
  },
  {
    id: 'gate_r15_fuchsia',
    name: 'Caseta Ruta 15 · Entrada Este Fucsia',
    x: 249,
    y: 319,
    width: 8,
    height: 5,
    facing: 'east',
    corridorRect: { x: 249, y: 321, w: 8, h: 1 },
    doorsteps: [
      { x: 248, y: 321 },
      { x: 257, y: 321 }
    ]
  },
  {
    id: 'gate_r2_east',
    name: 'Caseta Ruta 2 Este (Ayudante de Oak)',
    x: 76,
    y: 141,
    width: 6,
    height: 7,
    facing: 'south',
    corridorRect: { x: 78, y: 141, w: 2, h: 7 },
    doorsteps: [
      { x: 78, y: 140 },
      { x: 78, y: 148 }
    ]
  },
  {
    id: 'gate_league_reception',
    name: 'Caseta Recepción Liga Pokémon (Rutas 22–23)',
    x: 4,
    y: 184,
    width: 9,
    height: 11,
    facing: 'south',
    corridorRect: { x: 8, y: 183, w: 2, h: 13 },
    doorsteps: [
      { x: 8, y: 182 },
      { x: 8, y: 196 }
    ]
  },
  {
    id: 'gate_viridian_south',
    name: 'Entrada Sur Bosque Verde (Ruta 2)',
    x: 62,
    y: 145,
    width: 8,
    height: 7,
    facing: 'south',
    corridorRect: { x: 65, y: 145, w: 3, h: 7 },
    doorsteps: [
      { x: 66, y: 144 },
      { x: 66, y: 152 }
    ],
    isCavePortalGatehouse: true
  },
  {
    id: 'gate_viridian_north',
    name: 'Salida Norte Bosque Verde (Ruta 2)',
    x: 62,
    y: 113,
    width: 8,
    height: 7,
    facing: 'south',
    corridorRect: { x: 65, y: 113, w: 3, h: 7 },
    doorsteps: [
      { x: 66, y: 112 },
      { x: 66, y: 120 }
    ],
    isCavePortalGatehouse: true
  }
] as const;

const GATEHOUSES_BY_ID: Readonly<Record<OfficialKantoGatehouseId, OfficialKantoGatehouseSpec>> =
  Object.fromEntries(GATEHOUSES.map((g) => [g.id, g])) as Record<
    OfficialKantoGatehouseId,
    OfficialKantoGatehouseSpec
  >;

const JUNCTIONS: readonly OfficialKantoJunctionSpec[] = [
  { id: 'junction_r2_north', name: 'Cruce Ruta 2 (Bosque Verde · Cueva Diglett)', x: 70, y: 111 },
  { id: 'junction_r5_underground', name: 'Cruce Ruta 5 (Vía Subterránea Norte)', x: 286, y: 111 },
  { id: 'junction_r6_underground', name: 'Cruce Ruta 6 (Vía Subterránea Sur)', x: 288, y: 173 },
  { id: 'junction_r7_underground', name: 'Cruce Ruta 7 (Vía Subterránea Oeste)', x: 252, y: 140 },
  { id: 'junction_r8_underground', name: 'Cruce Ruta 8 (Vía Subterránea Este)', x: 327, y: 139 },
  { id: 'junction_r9_r10', name: 'Cruce Rutas 9–10 (Río Central Eléctrica)', x: 389, y: 60 },
  { id: 'junction_r11_r12', name: 'Cruce Rutas 11–12 (Snorlax · Puente Silencio)', x: 398, y: 217 },
  { id: 'junction_r12_r13', name: 'Cruce Rutas 12–13 (Fin Puente Silencio)', x: 400, y: 267 },
  { id: 'junction_r13_r14', name: 'Cruce Rutas 13–14', x: 327, y: 284 },
  { id: 'junction_r14_r15', name: 'Cruce Rutas 14–15', x: 327, y: 323 },
  { id: 'junction_r16_east', name: 'Cruce Ruta 16 (Snorlax · Casa de Vuelo)', x: 173, y: 143 },
  { id: 'junction_r17_r18', name: 'Cruce Rutas 17–18 (Fin Camino de Bicis)', x: 141, y: 287 },
  { id: 'junction_r19_r20', name: 'Cruce Rutas 19–20 (Mar del Sur)', x: 204, y: 389 },
  { id: 'junction_r23_water', name: 'Ruta 23 · Orilla Sur del Estanque', x: 13, y: 154 },
  { id: 'junction_r23_north', name: 'Ruta 23 · Control de las 8 Medallas', x: 13, y: 88 },
  { id: 'junction_r24_r25', name: 'Cruce Rutas 24–25 (Norte Puente Pepita)', x: 288, y: 7 }
] as const;

const ROADSIDE_LANDMARKS: readonly OfficialKantoRoadsideLandmarkSpec[] = [
  {
    id: 'kanto_r3_pokecenter',
    name: 'Centro Pokémon Monte Moon (Ruta 3)',
    poiType: 'water_landmark',
    hostRouteNumber: 3,
    connectedNodeId: 'mt_moon_entry',
    anchor: { x: 168, y: 56 },
    building: building('r3_mtmoon_pokecenter', 'pokecenter', 166, 52, 5, 4, 168, 55)
  },
  {
    id: 'kanto_r5_daycare',
    name: 'Guardería Pokémon (Ruta 5)',
    poiType: 'water_landmark',
    hostRouteNumber: 5,
    connectedNodeId: 'junction_r5_underground',
    anchor: { x: 287, y: 106 },
    building: building('r5_daycare', 'daycare', 285, 101, 5, 5, 287, 105)
  },
  {
    id: 'kanto_r10_pokecenter',
    name: 'Centro Pokémon Túnel Roca (Ruta 10)',
    poiType: 'water_landmark',
    hostRouteNumber: 10,
    connectedNodeId: 'rock_tunnel_entry',
    anchor: { x: 397, y: 71 },
    building: building('r10_rocktunnel_pokecenter', 'pokecenter', 395, 67, 5, 4, 397, 70)
  },
  {
    id: 'kanto_r16_fly_house',
    name: 'Casa de Vuelo (Ruta 16)',
    poiType: 'water_landmark',
    hostRouteNumber: 16,
    connectedNodeId: 'gate_r16_fly_north',
    anchor: { x: 142, y: 136 },
    building: building('r16_fly_house', 'fan_club', 141, 133, 5, 3, 142, 135)
  },
  {
    id: 'kanto_r12_fishing_house',
    name: 'Casa del Pescador (Ruta 12)',
    poiType: 'water_landmark',
    hostRouteNumber: 12,
    connectedNodeId: 'junction_r12_r13',
    anchor: { x: 396, y: 237 },
    building: building('route12_fishing_house', 'fishing_house', 395, 234, 5, 3, 396, 236)
  },
  {
    id: 'vermilion_port',
    name: 'Puerto Carmín (S.S. Anne)',
    poiType: 'port_dock',
    connectedNodeId: 'vermilion',
    anchor: { x: 287, y: 244 },
    gate: PROGRESSION_GATES.vermilionPort
  }
] as const;

const ROUTES: readonly OfficialKantoRouteSpec[] = [
  {
    id: 'kanto_r1',
    routeNumber: 1,
    name: 'Ruta 1 · Sendero Paleta',
    fromId: 'pallet',
    toId: 'viridian',
    routeType: 'road',
    parcelBoxes: [{ x: 61, y: 215, w: 22, h: 46 }],
    anchor: { x: 73, y: 239 },
    waypoints: [
      { x: 71, y: 268 },
      { x: 72, y: 252 },
      { x: 73, y: 239 },
      { x: 72, y: 224 },
      { x: 71, y: 215 },
      { x: 70, y: 201 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r2_south',
    routeNumber: 2,
    name: 'Ruta 2 (Sur) · Acceso Bosque Verde',
    fromId: 'viridian',
    toId: 'viridian_forest_entry',
    routeType: 'road',
    parcelBoxes: [{ x: 61, y: 152, w: 21, h: 29 }],
    anchor: { x: 65, y: 168 },
    waypoints: [
      { x: 70, y: 201 },
      { x: 70, y: 181 },
      { x: 70, y: 175 },
      { x: 65, y: 175 },
      { x: 65, y: 168 },
      { x: 65, y: 155 },
      { x: 66, y: 152 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r2_forest_exit',
    routeNumber: 2,
    name: 'Ruta 2 (Salida Norte Bosque Verde)',
    fromId: 'viridian_forest_exit',
    toId: 'junction_r2_north',
    routeType: 'road',
    parcelBoxes: [{ x: 62, y: 109, w: 10, h: 5 }],
    anchor: { x: 68, y: 111 },
    waypoints: [
      { x: 66, y: 112 },
      { x: 66, y: 111 },
      { x: 70, y: 111 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r2_north',
    routeNumber: 2,
    name: 'Ruta 2 (Norte) · Acceso Plateada',
    fromId: 'junction_r2_north',
    toId: 'pewter',
    routeType: 'road',
    parcelBoxes: [{ x: 61, y: 95, w: 12, h: 17 }],
    anchor: { x: 70, y: 102 },
    waypoints: [
      { x: 70, y: 111 },
      { x: 70, y: 102 },
      { x: 70, y: 95 },
      { x: 71, y: 78 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r2_diglett',
    routeNumber: 2,
    name: 'Ruta 2 (Este) · Acceso Cueva Diglett',
    fromId: 'junction_r2_north',
    toId: 'digletts_cave_entry',
    routeType: 'trail',
    parcelBoxes: [{ x: 71, y: 103, w: 11, h: 24 }],
    anchor: { x: 76, y: 114 },
    waypoints: [
      { x: 70, y: 111 },
      { x: 71, y: 114 },
      { x: 73, y: 114 },
      { x: 77, y: 114 },
      { x: 77, y: 112 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.cutRoute2Diglett
  },
  {
    id: 'kanto_r3',
    routeNumber: 3,
    name: 'Ruta 3 · Ladera Monte Moon',
    fromId: 'pewter',
    toId: 'mt_moon_entry',
    routeType: 'mountain_pass',
    parcelBoxes: [
      { x: 89, y: 72, w: 88, h: 16 },
      { x: 158, y: 51, w: 20, h: 25 }
    ],
    anchor: { x: 140, y: 76 },
    waypoints: [
      { x: 71, y: 78 },
      { x: 89, y: 80 },
      { x: 112, y: 76 },
      { x: 140, y: 76 },
      { x: 167, y: 75 },
      { x: 167, y: 63 },
      { x: 168, y: 57 },
      { x: 175, y: 57 },
      { x: 175, y: 56 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.pewterEastGuide
  },
  {
    id: 'kanto_r4',
    routeNumber: 4,
    name: 'Ruta 4 · Descenso a Celeste',
    fromId: 'mt_moon_exit',
    toId: 'cerulean',
    routeType: 'mountain_pass',
    parcelBoxes: [{ x: 185, y: 51, w: 85, h: 18 }],
    anchor: { x: 253, y: 61 },
    waypoints: [
      { x: 188, y: 56 },
      { x: 196, y: 58 },
      { x: 213, y: 62 },
      { x: 253, y: 61 },
      { x: 270, y: 61 },
      { x: 284, y: 61 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    isOneWayForward: true
  },
  {
    id: 'kanto_r24',
    routeNumber: 24,
    name: 'Ruta 24 · Puente Pepita',
    fromId: 'cerulean',
    toId: 'junction_r24_r25',
    routeType: 'road',
    parcelBoxes: [{ x: 277, y: 2, w: 20, h: 43 }],
    anchor: { x: 286, y: 28 },
    waypoints: [
      { x: 284, y: 61 },
      { x: 286, y: 45 },
      { x: 286, y: 28 },
      { x: 287, y: 12 },
      { x: 288, y: 7 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_lavender_pokemon_tower',
    routeNumber: 10,
    name: 'Entrada Torre Pokémon',
    fromId: 'lavender',
    toId: 'pokemon_tower',
    routeType: 'road',
    parcelBoxes: [{ x: 396, y: 134, w: 9, h: 6 }],
    anchor: { x: 402, y: 132 },
    waypoints: [
      { x: 398, y: 138 },
      { x: 402, y: 138 },
      { x: 402, y: 132 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_cinnabar_mansion',
    routeNumber: 21,
    name: 'Entrada Mansión Pokémon',
    fromId: 'cinnabar',
    toId: 'cinnabar_mansion',
    routeType: 'road',
    parcelBoxes: [{ x: 66, y: 383, w: 12, h: 5 }],
    anchor: { x: 68, y: 381 },
    waypoints: [
      { x: 76, y: 386 },
      { x: 68, y: 386 },
      { x: 68, y: 381 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_cerulean_cave_canal',
    routeNumber: 24,
    name: 'Canal Cueva Celeste (Surf)',
    fromId: 'cerulean',
    toId: 'cerulean_cave',
    routeType: 'water_crossing',
    parcelBoxes: [{ x: 253, y: 14, w: 36, h: 47 }],
    anchor: { x: 269, y: 43 },
    waypoints: [
      { x: 284, y: 61 },
      { x: 286, y: 45 },
      { x: 286, y: 15 },
      { x: 283, y: 15 },
      { x: 283, y: 16 },
      { x: 283, y: 43 },
      { x: 269, y: 43 },
      { x: 269, y: 53 },
      { x: 264, y: 53 }
    ],
    isSeaRoute: false,
    isWaterCrossing: true,
    gate: PROGRESSION_GATES.ceruleanCave
  },
  {
    id: 'kanto_r25',
    routeNumber: 25,
    name: 'Ruta 25 · Cabo Celeste',
    fromId: 'junction_r24_r25',
    toId: 'bills_house',
    routeType: 'road',
    parcelBoxes: [{ x: 295, y: 2, w: 46, h: 11 }],
    anchor: { x: 312, y: 7 },
    waypoints: [
      { x: 288, y: 7 },
      { x: 312, y: 7 },
      { x: 334, y: 7 },
      { x: 351, y: 7 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r5',
    routeNumber: 5,
    name: 'Ruta 5 · Sendero Norte',
    fromId: 'cerulean',
    toId: 'kanto_r5_daycare',
    routeType: 'road',
    parcelBoxes: [{ x: 278, y: 76, w: 20, h: 37 }],
    anchor: { x: 287, y: 92 },
    waypoints: [
      { x: 284, y: 61 },
      { x: 289, y: 72 },
      { x: 289, y: 92 },
      { x: 287, y: 92 },
      { x: 287, y: 100 },
      { x: 284, y: 100 },
      { x: 284, y: 106 },
      { x: 287, y: 106 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r5_gate_approach',
    routeNumber: 5,
    name: 'Ruta 5 · Acceso Caseta Azafrán',
    fromId: 'junction_r5_underground',
    toId: 'gate_saffron_north',
    routeType: 'road',
    parcelBoxes: [{ x: 285, y: 111, w: 8, h: 3 }],
    anchor: { x: 288, y: 112 },
    waypoints: [
      { x: 286, y: 111 },
      { x: 288, y: 111 },
      { x: 288, y: 113 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r5_gate_link',
    routeNumber: 5,
    name: 'Acceso Norte Azafrán',
    fromId: 'gate_saffron_north',
    toId: 'saffron',
    routeType: 'road',
    parcelBoxes: [{ x: 286, y: 119, w: 6, h: 4 }],
    anchor: { x: 288, y: 120 },
    waypoints: [
      { x: 288, y: 116 },
      { x: 288, y: 120 },
      { x: 287, y: 145 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.saffronGuardNorth
  },
  {
    id: 'kanto_r6_gate_link',
    routeNumber: 6,
    name: 'Acceso Sur Azafrán',
    fromId: 'saffron',
    toId: 'gate_saffron_south',
    routeType: 'road',
    parcelBoxes: [{ x: 286, y: 157, w: 6, h: 4 }],
    anchor: { x: 288, y: 159 },
    waypoints: [
      { x: 287, y: 145 },
      { x: 288, y: 159 },
      { x: 288, y: 163 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.saffronGuardSouth
  },
  {
    id: 'kanto_r6_gate_approach',
    routeNumber: 6,
    name: 'Ruta 6 · Salida Caseta Azafrán',
    fromId: 'gate_saffron_south',
    toId: 'junction_r6_underground',
    routeType: 'road',
    parcelBoxes: [{ x: 285, y: 167, w: 12, h: 7 }],
    anchor: { x: 288, y: 170 },
    waypoints: [
      { x: 288, y: 167 },
      { x: 288, y: 173 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r6',
    routeNumber: 6,
    name: 'Ruta 6 · Camino a Carmín',
    fromId: 'junction_r6_underground',
    toId: 'vermilion',
    routeType: 'road',
    parcelBoxes: [{ x: 277, y: 173, w: 22, h: 28 }],
    anchor: { x: 294, y: 183 },
    waypoints: [
      { x: 288, y: 173 },
      { x: 283, y: 175 },
      { x: 283, y: 180 },
      { x: 294, y: 180 },
      { x: 294, y: 188 },
      { x: 287, y: 188 },
      { x: 287, y: 201 },
      { x: 288, y: 215 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r7',
    routeNumber: 7,
    name: 'Ruta 7 · Enlace Azulona–Azafrán',
    fromId: 'celadon',
    toId: 'junction_r7_underground',
    routeType: 'road',
    parcelBoxes: [{ x: 237, y: 131, w: 18, h: 17 }],
    anchor: { x: 244, y: 139 },
    waypoints: [
      { x: 200, y: 138 },
      { x: 234, y: 134 },
      { x: 244, y: 134 },
      { x: 244, y: 139 },
      { x: 252, y: 140 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r7_gate_approach',
    routeNumber: 7,
    name: 'Ruta 7 · Acceso Caseta Azafrán',
    fromId: 'junction_r7_underground',
    toId: 'gate_saffron_west',
    routeType: 'road',
    parcelBoxes: [{ x: 251, y: 137, w: 5, h: 6 }],
    anchor: { x: 253, y: 139 },
    waypoints: [
      { x: 252, y: 140 },
      { x: 254, y: 139 },
      { x: 258, y: 139 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r7_gate_link',
    routeNumber: 7,
    name: 'Acceso Oeste Azafrán',
    fromId: 'gate_saffron_west',
    toId: 'saffron',
    routeType: 'road',
    parcelBoxes: [{ x: 263, y: 137, w: 6, h: 6 }],
    anchor: { x: 265, y: 139 },
    waypoints: [
      { x: 258, y: 139 },
      { x: 263, y: 139 },
      { x: 268, y: 140 },
      { x: 287, y: 145 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.saffronGuardWest
  },
  {
    id: 'kanto_r8_gate_link',
    routeNumber: 8,
    name: 'Acceso Este Azafrán',
    fromId: 'saffron',
    toId: 'gate_saffron_east',
    routeType: 'road',
    parcelBoxes: [{ x: 307, y: 137, w: 6, h: 6 }],
    anchor: { x: 310, y: 139 },
    waypoints: [
      { x: 287, y: 145 },
      { x: 307, y: 140 },
      { x: 312, y: 139 },
      { x: 316, y: 139 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.saffronGuardEast
  },
  {
    id: 'kanto_r8_gate_approach',
    routeNumber: 8,
    name: 'Ruta 8 · Salida Caseta Azafrán',
    fromId: 'gate_saffron_east',
    toId: 'junction_r8_underground',
    routeType: 'road',
    parcelBoxes: [{ x: 321, y: 136, w: 8, h: 7 }],
    anchor: { x: 324, y: 139 },
    waypoints: [
      { x: 316, y: 139 },
      { x: 321, y: 139 },
      { x: 327, y: 139 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r8',
    routeNumber: 8,
    name: 'Ruta 8 · Pradera Este',
    fromId: 'junction_r8_underground',
    toId: 'lavender',
    routeType: 'road',
    parcelBoxes: [{ x: 326, y: 131, w: 58, h: 18 }],
    anchor: { x: 350, y: 135 },
    waypoints: [
      { x: 327, y: 139 },
      { x: 327, y: 147 },
      { x: 341, y: 147 },
      { x: 341, y: 135 },
      { x: 363, y: 135 },
      { x: 363, y: 147 },
      { x: 378, y: 147 },
      { x: 378, y: 140 },
      { x: 384, y: 140 },
      { x: 398, y: 138 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r9',
    routeNumber: 9,
    name: 'Ruta 9 · Camino Rocoso',
    fromId: 'cerulean',
    toId: 'junction_r9_r10',
    routeType: 'mountain_pass',
    parcelBoxes: [{ x: 307, y: 50, w: 79, h: 19 }],
    anchor: { x: 344, y: 58 },
    waypoints: [
      { x: 284, y: 61 },
      { x: 306, y: 58 },
      { x: 317, y: 59 },
      { x: 323, y: 59 },
      { x: 323, y: 63 },
      { x: 362, y: 63 },
      { x: 364, y: 62 },
      { x: 364, y: 55 },
      { x: 363, y: 52 },
      { x: 375, y: 52 },
      { x: 375, y: 60 },
      { x: 389, y: 60 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.cutRoute9
  },
  {
    id: 'kanto_r10_north',
    routeNumber: 10,
    name: 'Ruta 10 (Norte) · Túnel Roca',
    fromId: 'junction_r9_r10',
    toId: 'rock_tunnel_entry',
    routeType: 'mountain_pass',
    parcelBoxes: [{ x: 386, y: 51, w: 19, h: 29 }],
    anchor: { x: 397, y: 72 },
    waypoints: [
      { x: 389, y: 60 },
      { x: 399, y: 61 },
      { x: 399, y: 62 },
      { x: 400, y: 64 },
      { x: 400, y: 72 },
      { x: 395, y: 72 },
      { x: 394, y: 72 },
      { x: 394, y: 70 },
      { x: 392, y: 70 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r10_river',
    routeNumber: 10,
    name: 'Ruta 10 · Río Central Eléctrica (Surf)',
    fromId: 'junction_r9_r10',
    toId: 'power_plant',
    routeType: 'water_crossing',
    parcelBoxes: [
      { x: 386, y: 51, w: 19, h: 5 },
      { x: 400, y: 52, w: 5, h: 48 }
    ],
    anchor: { x: 403, y: 74 },
    waypoints: [
      { x: 389, y: 60 },
      { x: 389, y: 53 },
      { x: 403, y: 53 },
      { x: 403, y: 74 },
      { x: 403, y: 97 },
      { x: 399, y: 95 },
      { x: 391, y: 94 }
    ],
    isSeaRoute: false,
    isWaterCrossing: true,
    gate: PROGRESSION_GATES.surfR10River
  },
  {
    id: 'kanto_r10_south',
    routeNumber: 10,
    name: 'Ruta 10 (Sur) · Túnel Roca',
    fromId: 'rock_tunnel_exit',
    toId: 'lavender',
    routeType: 'mountain_pass',
    parcelBoxes: [{ x: 385, y: 105, w: 21, h: 25 }],
    anchor: { x: 394, y: 120 },
    waypoints: [
      { x: 392, y: 108 },
      { x: 402, y: 109 },
      { x: 402, y: 120 },
      { x: 394, y: 120 },
      { x: 394, y: 130 },
      { x: 398, y: 138 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r11',
    routeNumber: 11,
    name: 'Ruta 11 · Paseo Carmín',
    fromId: 'vermilion',
    toId: 'gate_r11_r12',
    routeType: 'road',
    parcelBoxes: [{ x: 306, y: 211, w: 65, h: 19 }],
    anchor: { x: 348, y: 219 },
    waypoints: [
      { x: 288, y: 215 },
      { x: 306, y: 219 },
      { x: 326, y: 219 },
      { x: 348, y: 219 },
      { x: 369, y: 219 },
      { x: 373, y: 219 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r11_diglett',
    routeNumber: 11,
    name: 'Ruta 11 (Oeste) · Cueva Diglett',
    fromId: 'vermilion',
    toId: 'digletts_cave_exit',
    routeType: 'trail',
    parcelBoxes: [{ x: 306, y: 213, w: 18, h: 8 }],
    anchor: { x: 314, y: 219 },
    waypoints: [
      { x: 288, y: 215 },
      { x: 306, y: 219 },
      { x: 318, y: 219 },
      { x: 318, y: 218 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r11_gate_link',
    routeNumber: 11,
    name: 'Acceso Ruta 11 · Puente Silencio',
    fromId: 'gate_r11_r12',
    toId: 'junction_r11_r12',
    routeType: 'road',
    parcelBoxes: [{ x: 377, y: 217, w: 22, h: 6 }],
    anchor: { x: 386, y: 219 },
    waypoints: [
      { x: 373, y: 219 },
      { x: 378, y: 219 },
      { x: 398, y: 219 },
      { x: 398, y: 217 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.snorlaxR12
  },
  {
    id: 'kanto_r12_gate_link',
    routeNumber: 12,
    name: 'Acceso Norte Puente Silencio',
    fromId: 'lavender',
    toId: 'gate_r12_north',
    routeType: 'road',
    parcelBoxes: [{ x: 391, y: 149, w: 14, h: 17 }],
    anchor: { x: 395, y: 158 },
    waypoints: [
      { x: 398, y: 138 },
      { x: 395, y: 149 },
      { x: 395, y: 161 },
      { x: 397, y: 165 },
      { x: 397, y: 169 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r12_north',
    routeNumber: 12,
    name: 'Ruta 12 (Norte) · Puente Silencio',
    fromId: 'gate_r12_north',
    toId: 'junction_r11_r12',
    routeType: 'road',
    parcelBoxes: [{ x: 391, y: 173, w: 15, h: 46 }],
    anchor: { x: 397, y: 193 },
    waypoints: [
      { x: 397, y: 169 },
      { x: 397, y: 176 },
      { x: 402, y: 176 },
      { x: 402, y: 181 },
      { x: 397, y: 181 },
      { x: 397, y: 186 },
      { x: 393, y: 186 },
      { x: 393, y: 193 },
      { x: 396, y: 193 },
      { x: 396, y: 198 },
      { x: 400, y: 198 },
      { x: 400, y: 204 },
      { x: 393, y: 204 },
      { x: 393, y: 213 },
      { x: 398, y: 213 },
      { x: 398, y: 217 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r12_south',
    routeNumber: 12,
    name: 'Ruta 12 (Sur) · Puente Silencio',
    fromId: 'junction_r11_r12',
    toId: 'junction_r12_r13',
    routeType: 'road',
    parcelBoxes: [{ x: 391, y: 219, w: 15, h: 48 }],
    anchor: { x: 398, y: 244 },
    waypoints: [
      { x: 398, y: 217 },
      { x: 398, y: 221 },
      { x: 398, y: 230 },
      { x: 402, y: 230 },
      { x: 402, y: 234 },
      { x: 393, y: 234 },
      { x: 393, y: 244 },
      { x: 398, y: 244 },
      { x: 398, y: 256 },
      { x: 402, y: 256 },
      { x: 402, y: 261 },
      { x: 400, y: 267 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.snorlaxR12
  },
  {
    id: 'kanto_r13',
    routeNumber: 13,
    name: 'Ruta 13 · Laberinto de Cercas',
    fromId: 'junction_r12_r13',
    toId: 'junction_r13_r14',
    routeType: 'road',
    parcelBoxes: [
      { x: 394, y: 267, w: 9, h: 17 },
      { x: 320, y: 274, w: 77, h: 12 }
    ],
    anchor: { x: 356, y: 281 },
    waypoints: [
      { x: 400, y: 267 },
      { x: 399, y: 282 },
      { x: 382, y: 282 },
      { x: 372, y: 277 },
      { x: 356, y: 281 },
      { x: 327, y: 283 },
      { x: 327, y: 284 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r14',
    routeNumber: 14,
    name: 'Ruta 14 · Costa Acantilada',
    fromId: 'junction_r13_r14',
    toId: 'junction_r14_r15',
    routeType: 'road',
    parcelBoxes: [{ x: 319, y: 284, w: 15, h: 42 }],
    anchor: { x: 327, y: 304 },
    waypoints: [
      { x: 327, y: 284 },
      { x: 327, y: 304 },
      { x: 327, y: 323 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r15',
    routeNumber: 15,
    name: 'Ruta 15 · Camino a Fucsia',
    fromId: 'junction_r14_r15',
    toId: 'gate_r15_fuchsia',
    routeType: 'road',
    parcelBoxes: [{ x: 256, y: 315, w: 74, h: 12 }],
    anchor: { x: 290, y: 323 },
    waypoints: [
      { x: 327, y: 323 },
      { x: 290, y: 323 },
      { x: 257, y: 321 },
      { x: 252, y: 321 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r15_gate_link',
    routeNumber: 15,
    name: 'Acceso Este Fucsia',
    fromId: 'gate_r15_fuchsia',
    toId: 'fuchsia',
    routeType: 'road',
    parcelBoxes: [{ x: 245, y: 318, w: 6, h: 6 }],
    anchor: { x: 247, y: 321 },
    waypoints: [
      { x: 252, y: 321 },
      { x: 248, y: 321 },
      { x: 220, y: 321 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r16',
    routeNumber: 16,
    name: 'Ruta 16 · Acceso Camino de Bicis',
    fromId: 'celadon',
    toId: 'junction_r16_east',
    routeType: 'road',
    parcelBoxes: [{ x: 133, y: 134, w: 50, h: 17 }],
    anchor: { x: 178, y: 143 },
    waypoints: [
      { x: 200, y: 138 },
      { x: 183, y: 143 },
      { x: 178, y: 143 },
      { x: 173, y: 143 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r17_cycling',
    routeNumber: 17,
    name: 'Ruta 17 · Camino de Bicis',
    fromId: 'gate_cycling_north',
    toId: 'junction_r17_r18',
    routeType: 'road',
    parcelBoxes: [{ x: 133, y: 150, w: 22, h: 138 }],
    anchor: { x: 136, y: 218 },
    waypoints: [
      { x: 155, y: 143 },
      { x: 151, y: 143 },
      { x: 143, y: 143 },
      { x: 136, y: 150 },
      { x: 136, y: 218 },
      { x: 136, y: 285 },
      { x: 141, y: 287 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.cyclingRoadNorth
  },
  {
    id: 'kanto_r18_west',
    routeNumber: 18,
    name: 'Ruta 18 (Oeste) · Puente Sur Camino de Bicis',
    fromId: 'junction_r17_r18',
    toId: 'gate_cycling_south',
    routeType: 'road',
    parcelBoxes: [
      { x: 138, y: 288, w: 12, h: 33 },
      { x: 138, y: 315, w: 36, h: 14 }
    ],
    anchor: { x: 162, y: 319 },
    waypoints: [
      { x: 141, y: 287 },
      { x: 141, y: 300 },
      { x: 141, y: 319 },
      { x: 162, y: 319 },
      { x: 172, y: 319 },
      { x: 176, y: 319 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.cyclingRoadSouth
  },
  {
    id: 'kanto_r18',
    routeNumber: 18,
    name: 'Ruta 18 · Entrada Fucsia',
    fromId: 'gate_cycling_south',
    toId: 'fuchsia',
    routeType: 'road',
    parcelBoxes: [{ x: 180, y: 316, w: 8, h: 6 }],
    anchor: { x: 183, y: 319 },
    waypoints: [
      { x: 176, y: 319 },
      { x: 181, y: 319 },
      { x: 196, y: 319 },
      { x: 220, y: 321 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r19_sea',
    routeNumber: 19,
    name: 'Ruta 19 · Mar de Fucsia',
    fromId: 'fuchsia',
    toId: 'junction_r19_r20',
    routeType: 'water_crossing',
    parcelBoxes: [{ x: 196, y: 350, w: 32, h: 46 }],
    anchor: { x: 216, y: 368 },
    waypoints: [
      { x: 220, y: 321 },
      { x: 220, y: 324 },
      { x: 195, y: 324 },
      { x: 195, y: 336 },
      { x: 202, y: 336 },
      { x: 202, y: 334 },
      { x: 212, y: 334 },
      { x: 212, y: 340 },
      { x: 219, y: 340 },
      { x: 219, y: 348 },
      { x: 219, y: 353 },
      { x: 216, y: 354 },
      { x: 216, y: 368 },
      { x: 216, y: 389 },
      { x: 204, y: 389 }
    ],
    isSeaRoute: true,
    isWaterCrossing: true,
    gate: PROGRESSION_GATES.surfSeaRoute
  },
  {
    id: 'kanto_r20_east_sea',
    routeNumber: 20,
    name: 'Ruta 20 (Este) · Islas Espuma',
    fromId: 'junction_r19_r20',
    toId: 'seafoam_islands_exit',
    routeType: 'water_crossing',
    parcelBoxes: [{ x: 144, y: 382, w: 60, h: 16 }],
    anchor: { x: 180, y: 389 },
    waypoints: [
      { x: 204, y: 389 },
      { x: 180, y: 389 },
      { x: 164, y: 388 },
      { x: 161, y: 386 },
      { x: 151, y: 385 },
      { x: 150, y: 389 },
      { x: 144, y: 389 }
    ],
    isSeaRoute: true,
    isWaterCrossing: true,
    gate: PROGRESSION_GATES.surfSeaRoute
  },
  {
    id: 'kanto_r20_west_sea',
    routeNumber: 20,
    name: 'Ruta 20 (Oeste) · Islas Espuma–Canela',
    fromId: 'seafoam_islands_entry',
    toId: 'cinnabar',
    routeType: 'water_crossing',
    parcelBoxes: [{ x: 84, y: 381, w: 74, h: 17 }],
    anchor: { x: 112, y: 390 },
    waypoints: [
      { x: 156, y: 395 },
      { x: 155, y: 396 },
      { x: 154, y: 396 },
      { x: 139, y: 396 },
      { x: 135, y: 395 },
      { x: 133, y: 393 },
      { x: 130, y: 391 },
      { x: 112, y: 390 },
      { x: 86, y: 390 },
      { x: 83, y: 390 },
      { x: 76, y: 386 }
    ],
    isSeaRoute: true,
    isWaterCrossing: true,
    gate: PROGRESSION_GATES.surfSeaRoute
  },
  {
    id: 'kanto_r21_sea',
    routeNumber: 21,
    name: 'Ruta 21 · Canal Canela–Paleta',
    fromId: 'cinnabar',
    toId: 'pallet',
    routeType: 'water_crossing',
    parcelBoxes: [{ x: 60, y: 280, w: 22, h: 94 }],
    anchor: { x: 72, y: 332 },
    waypoints: [
      { x: 76, y: 386 },
      { x: 73, y: 374 },
      { x: 73, y: 356 },
      { x: 72, y: 332 },
      { x: 72, y: 300 },
      { x: 68, y: 292 },
      { x: 68, y: 277 },
      { x: 71, y: 268 }
    ],
    isSeaRoute: true,
    isWaterCrossing: true,
    gate: PROGRESSION_GATES.surfSeaRoute
  },
  {
    id: 'kanto_r22',
    routeNumber: 22,
    name: 'Ruta 22 · Camino a la Recepción',
    fromId: 'viridian',
    toId: 'gate_league_reception',
    routeType: 'mountain_pass',
    parcelBoxes: [{ x: 2, y: 193, w: 56, h: 17 }],
    anchor: { x: 23, y: 203 },
    waypoints: [
      { x: 70, y: 201 },
      { x: 56, y: 198 },
      { x: 45, y: 199 },
      { x: 45, y: 204 },
      { x: 39, y: 204 },
      { x: 37, y: 199 },
      { x: 37, y: 196 },
      { x: 21, y: 197 },
      { x: 21, y: 203 },
      { x: 23, y: 203 },
      { x: 21, y: 203 },
      { x: 10, y: 203 },
      { x: 10, y: 197 },
      { x: 8, y: 196 },
      { x: 8, y: 189 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r23_south',
    routeNumber: 23,
    name: 'Ruta 23 (Sur) · Recepción Liga',
    fromId: 'gate_league_reception',
    toId: 'junction_r23_water',
    routeType: 'mountain_pass',
    parcelBoxes: [{ x: 1, y: 147, w: 22, h: 36 }],
    anchor: { x: 13, y: 154 },
    waypoints: [
      { x: 8, y: 189 },
      { x: 8, y: 182 },
      { x: 14, y: 178 },
      { x: 14, y: 172 },
      { x: 7, y: 168 },
      { x: 10, y: 158 },
      { x: 13, y: 154 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.leagueReceptionR23
  },
  {
    id: 'kanto_r23_water',
    routeNumber: 23,
    name: 'Ruta 23 · Cruce del Estanque (Surf)',
    fromId: 'junction_r23_water',
    toId: 'junction_r23_north',
    routeType: 'water_crossing',
    parcelBoxes: [{ x: 1, y: 88, w: 22, h: 66 }],
    anchor: { x: 13, y: 100 },
    waypoints: [
      { x: 13, y: 154 },
      { x: 13, y: 147 },
      { x: 14, y: 140 },
      { x: 14, y: 127 },
      { x: 8, y: 122 },
      { x: 12, y: 114 },
      { x: 13, y: 100 },
      { x: 13, y: 88 }
    ],
    isSeaRoute: false,
    isWaterCrossing: true,
    gate: PROGRESSION_GATES.surfR23Water
  },
  {
    id: 'kanto_r23_victory',
    routeNumber: 23,
    name: 'Ruta 23 · Control de las 8 Medallas',
    fromId: 'junction_r23_north',
    toId: 'victory_road_entry',
    routeType: 'mountain_pass',
    parcelBoxes: [{ x: 1, y: 58, w: 22, h: 32 }],
    anchor: { x: 11, y: 78 },
    waypoints: [
      { x: 13, y: 88 },
      { x: 13, y: 78 },
      { x: 11, y: 78 },
      { x: 6, y: 71 },
      { x: 5, y: 59 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false
  },
  {
    id: 'kanto_r23_north',
    routeNumber: 23,
    name: 'Ruta 23 · Meseta Añil',
    fromId: 'victory_road_exit',
    toId: 'indigo_plateau',
    routeType: 'mountain_pass',
    parcelBoxes: [{ x: 2, y: 48, w: 22, h: 14 }],
    anchor: { x: 11, y: 47 },
    waypoints: [
      { x: 18, y: 59 },
      { x: 20, y: 59 },
      { x: 20, y: 48 },
      { x: 11, y: 47 },
      { x: 11, y: 31 },
      { x: 11, y: 18 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.victoryRoadExitStrength
  },
  {
    id: 'kanto_r2_east',
    routeNumber: 2,
    name: 'Ruta 2 (Este) · Caseta Ayudante de Oak',
    fromId: 'digletts_cave_entry',
    toId: 'viridian',
    routeType: 'trail',
    parcelBoxes: [{ x: 74, y: 127, w: 8, h: 49 }],
    anchor: { x: 78, y: 162 },
    waypoints: [
      { x: 77, y: 112 },
      { x: 79, y: 112 },
      { x: 79, y: 125 },
      { x: 78, y: 125 },
      { x: 78, y: 127 },
      { x: 79, y: 127 },
      { x: 79, y: 140 },
      { x: 78, y: 140 },
      { x: 78, y: 148 },
      { x: 79, y: 148 },
      { x: 79, y: 155 },
      { x: 78, y: 155 },
      { x: 78, y: 162 },
      { x: 78, y: 169 },
      { x: 70, y: 169 },
      { x: 70, y: 175 },
      { x: 70, y: 181 },
      { x: 70, y: 201 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.cutRoute2East
  },
  {
    id: 'kanto_r16_west',
    routeNumber: 16,
    name: 'Ruta 16 (Oeste) · Snorlax',
    fromId: 'junction_r16_east',
    toId: 'gate_cycling_north',
    routeType: 'road',
    parcelBoxes: [{ x: 155, y: 142, w: 19, h: 3 }],
    anchor: { x: 163, y: 143 },
    waypoints: [
      { x: 173, y: 143 },
      { x: 163, y: 143 },
      { x: 160, y: 143 },
      { x: 155, y: 143 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.snorlaxR16
  },
  {
    id: 'kanto_r16_fly_path',
    routeNumber: 16,
    name: 'Ruta 16 (Norte) · Camino Casa de Vuelo',
    fromId: 'junction_r16_east',
    toId: 'gate_r16_fly_north',
    routeType: 'trail',
    parcelBoxes: [{ x: 140, y: 134, w: 34, h: 7 }],
    anchor: { x: 168, y: 139 },
    waypoints: [
      { x: 173, y: 143 },
      { x: 173, y: 139 },
      { x: 163, y: 139 },
      { x: 163, y: 136 },
      { x: 152, y: 136 }
    ],
    isSeaRoute: false,
    isWaterCrossing: false,
    gate: PROGRESSION_GATES.cutRoute16FlyHouse
  }
] as const;

const STATIC_OBSTACLES: readonly OfficialKantoStaticObstacleSpec[] = [
  {
    id: 'static_cut_viridian_nw',
    x: 56,
    y: 194,
    prefabFile: STATIC_CUTTABLE_TREE_PREFAB,
    contextTag: 'official_viridian'
  },
  {
    id: 'static_cut_viridian_west',
    x: 59,
    y: 204,
    prefabFile: STATIC_CUTTABLE_TREE_PREFAB,
    contextTag: 'official_viridian'
  },
  {
    id: 'static_cut_r25_pocket',
    x: 328,
    y: 4,
    prefabFile: STATIC_CUTTABLE_TREE_PREFAB,
    contextTag: 'official_r25'
  },
  {
    id: 'static_cut_r8_east',
    x: 359,
    y: 142,
    prefabFile: STATIC_CUTTABLE_TREE_PREFAB,
    contextTag: 'official_r8'
  },
  {
    id: 'static_cut_r12_south_grass',
    x: 397,
    y: 261,
    prefabFile: STATIC_CUTTABLE_TREE_PREFAB,
    contextTag: 'official_r12'
  },
  {
    id: 'static_cut_r14_pine_wall',
    x: 324,
    y: 305,
    prefabFile: STATIC_CUTTABLE_TREE_PREFAB,
    contextTag: 'official_r14'
  },
  {
    id: 'static_cut_r15_upper_ledge',
    x: 313,
    y: 317,
    prefabFile: STATIC_CUTTABLE_TREE_PREFAB,
    contextTag: 'official_r15'
  },
  {
    id: 'static_cut_fuchsia_fence',
    x: 216,
    y: 322,
    prefabFile: STATIC_CUTTABLE_TREE_PREFAB,
    contextTag: 'official_fuchsia'
  }
] as const;

export const OFFICIAL_KANTO_METADATA: OfficialKantoWorldMetadata = {
  width: OFFICIAL_KANTO_WIDTH,
  height: OFFICIAL_KANTO_HEIGHT,
  tilePx: OFFICIAL_KANTO_TILE_PX,
  startSettlementId: 'pallet',
  settlements: SETTLEMENTS,
  settlementsById: SETTLEMENTS_BY_ID,
  caves: CAVES,
  cavesById: CAVES_BY_ID,
  undergroundPortals: UNDERGROUND_PORTALS,
  undergroundPairs: UNDERGROUND_PAIRS,
  gatehouses: GATEHOUSES,
  gatehousesById: GATEHOUSES_BY_ID,
  junctions: JUNCTIONS,
  roadsideLandmarks: ROADSIDE_LANDMARKS,
  routes: ROUTES,
  progressionGates: PROGRESSION_GATES,
  staticObstacles: STATIC_OBSTACLES
} as const;
