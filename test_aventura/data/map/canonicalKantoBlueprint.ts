/**
 * test_aventura/data/map/canonicalKantoBlueprint.ts
 *
 * OFFICIAL 400x400 KANTO REGION CARTOGRAPHIC BLUEPRINT (FireRed / LeafGreen)
 *
 * Pure declarative SSoT compiled through `compileParcelBoxWorld()`:
 *   - 13 iconic settlements/landmarks: Pallet, Viridian, Pewter (elevated Museum), Cerulean,
 *     Bill's House, Route 10 Power Plant (11x7), Vermilion (+ 7x6 Port), Lavender (Pokémon Tower),
 *     Celadon, Saffron (Silph/Dojo + 4 gates), Fuchsia, Cinnabar Island (5 FireRed buildings:
 *     Pokémon Mansion, Gym, Fossil Lab, PokéCenter, PokéMart), and Indigo Plateau.
 *   - Integrated exterior Viridian Forest labyrinth, Route 21 North fenced tall-grass shore,
 *     and Seafoam Islands twin-peak Articuno Cave on Route 20.
 *   - All official routes R1-R25 including 20-tile golden Nugget Bridge (R24), serpentine S-bend
 *     Silence Bridge T-fork with Sleeping Snorlax (R12+R11), elevated Cycling Road viaduct over
 *     western sea (R16-18), Mt. Moon / Rock Tunnel / Victory Road / Seafoam tunnels, and
 *     open-coast Sea Routes R19-21.
 */

import type { DisplayText } from '@francogp/auditor';

import { createCanonicalRouteRegistrar } from '../../logic/map/continent/canonicalCompilerHelpers.ts';
import type { CityDesignAssignment } from '../../logic/map/parcelCityPalettes.ts';
import { resolveRegionalClimateProfile } from '../../logic/map/parcelClimateProfiles.ts';
import type {
  BayCutoutSpec,
  CityParcelBlueprint,
  MountainMassifSpec,
  ParcelRegionBlueprint,
  RouteGateSpec,
  RouteJunctionSpec,
  RouteParcelBlueprint
} from '../../logic/map/parcelRegionLayouts.ts';
import type { RouteGateRule } from '../../types/adventure/routeGateTypes.ts';
import {
  CANONICAL_PRESET_METADATA,
  type CanonicalCityOverride,
  type CanonicalRegionSpec,
  type CanonicalSeaRouteSpec
} from '../../types/map/canonicalPresetTypes.ts';
import type { UrbanGenome } from '../../types/map/poiTypes.ts';

const KANTO_META = CANONICAL_PRESET_METADATA.kanto;
const KANTO_SIZE = KANTO_META.size;
const KANTO_SEED = KANTO_META.seed;

const SNORLAX_R12_GATE: RouteGateRule = {
  mode: 'any',
  conditions: [
    { kind: 'item', itemId: 'pokeflauta' },
    { kind: 'story_flag', flagId: 'snorlax_despierto' },
    { kind: 'story_flag', flagId: 'snorlax_r12_cleared' }
  ],
  blockMessage: '¡Un Snorlax gigante duerme en el Puente Silencio! Necesitas la Pokéflauta.',
  obstaclePosition: { x: 328, y: 230 }
};

const SNORLAX_R16_GATE: RouteGateRule = {
  mode: 'any',
  scope: 'from_to_route',
  conditions: [
    { kind: 'item', itemId: 'pokeflauta' },
    { kind: 'story_flag', flagId: 'snorlax_despierto' },
    { kind: 'story_flag', flagId: 'snorlax_r16_cleared' }
  ],
  blockMessage: '¡Un Snorlax gigante bloquea la Ruta 16! Necesitas la Pokéflauta para despertarlo.',
  obstaclePosition: { x: 138, y: 158 }
};

const SAFFRON_GUARD_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'story_flag', flagId: 'guardia_azafran_agua' }],
  blockMessage: 'El guardia de Ciudad Azafrán está sediento. Dale Té o una bebida para pasar.'
};

const SAFFRON_GUARD_NORTH_GATE: RouteGateRule = {
  ...SAFFRON_GUARD_GATE,
  obstaclePosition: { x: 230, y: 134 }
};

const SAFFRON_GUARD_SOUTH_GATE: RouteGateRule = {
  ...SAFFRON_GUARD_GATE,
  obstaclePosition: { x: 230, y: 182 }
};

const SAFFRON_GUARD_WEST_GATE: RouteGateRule = {
  ...SAFFRON_GUARD_GATE,
  obstaclePosition: { x: 199, y: 158 }
};

const SAFFRON_GUARD_EAST_GATE: RouteGateRule = {
  ...SAFFRON_GUARD_GATE,
  obstaclePosition: { x: 259, y: 158 }
};

const CYCLING_ROAD_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'hm', hmId: 'Bicicleta' }],
  blockMessage: '¡Alto! Necesitas una Bicicleta para entrar al Camino de Bicis.'
};

const CYCLING_ROAD_SOUTH_GATE: RouteGateRule = {
  ...CYCLING_ROAD_GATE,
  obstaclePosition: { x: 130, y: 300 }
};

const PEWTER_EAST_GUIDE_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'min_badges', count: 1 }],
  blockMessage:
    '¡Espera! Aún no has desafiado al Gimnasio de Ciudad Plateada. Necesitas la Medalla Roca (1 medalla) para avanzar a la Ruta 3.'
};

const CUT_ROUTE9_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'hm', hmId: 'Corte' }],
  blockMessage: 'Un arbusto bloquea la entrada a la Ruta 9. Necesitas MO01 Corte.',
  obstaclePosition: { x: 249, y: 78 }
};

const CUT_ROUTE2_DIGLETT_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'hm', hmId: 'Corte' }],
  blockMessage:
    'Un arbusto cierra el paso hacia Ruta 2 Este y Cueva Diglett. Necesitas MO01 Corte.',
  obstaclePosition: { x: 104, y: 82 }
};

const LEAGUE_RECEPTION_R23_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [
    { kind: 'min_badges', count: 8 },
    { kind: 'hm', hmId: 'Surf' }
  ],
  blockMessage:
    '¡Solo entrenadores con las 8 Medallas de Kanto y MO03 Surf pueden cruzar la Ruta 23!',
  obstaclePosition: { x: 34, y: 108 }
};

const VICTORY_ROAD_STRENGTH_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'hm', hmId: 'Fuerza' }],
  blockMessage: 'Grandes rocas bloquean la Calle Victoria. Necesitas MO04 Fuerza.',
  obstaclePosition: { x: 42, y: 75 }
};

const CERULEAN_CAVE_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [
    { kind: 'hm', hmId: 'Surf' },
    { kind: 'story_flag', flagId: 'liga_desbloqueada' }
  ],
  blockMessage:
    'La Cueva Celeste exige MO03 Surf y haber conquistado la Liga Pokémon (Campeón de Kanto).',
  obstaclePosition: { x: 202, y: 42 }
};

const SURF_SEA_ROUTE_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'hm', hmId: 'Surf' }],
  blockMessage: 'Aguas profundas del Mar de Kanto. Necesitas MO03 Surf para navegar.'
};

const SURF_R10_RIVER_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'hm', hmId: 'Surf' }],
  blockMessage: 'El río hacia la Central Eléctrica requiere MO03 Surf.'
};

const SAFARI_ZONE_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'item', itemId: 'pase_safari' }],
  blockMessage: 'Necesitas el Pase Safari para entrar a la Zona Safari de Ciudad Fucsia.',
  obstaclePosition: { x: 233, y: 281 }
};

const VERMILION_PORT_GATE: RouteGateRule = {
  mode: 'all',
  conditions: [{ kind: 'item', itemId: 'ticket_ss_anne' }],
  blockMessage: '¡Alto! Necesitas el Ticket S.S. Anne para abordar el crucero en Puerto Carmín.',
  obstaclePosition: { x: 229, y: 251 }
};

function makeGenome(overrides: Partial<UrbanGenome> = {}): UrbanGenome {
  return {
    floorStyle: 'classic_lawn',
    perimeterFrame: 'open_natural',
    gardenFocus: 'enclosed_house_yards',
    fenceStyle: 'wood_rail',
    ...overrides
  };
}

function makeAssignment(
  typology: CityDesignAssignment['typology'],
  palette: CityDesignAssignment['palette'],
  genome: UrbanGenome,
  terrace?: CityDesignAssignment['terrace']
): CityDesignAssignment {
  return { typology, palette, genome, ...(terrace ? { terrace } : {}) };
}

function buildKantoCities(): readonly CityParcelBlueprint[] {
  return [
    {
      id: 'pallet',
      name: 'Pueblo Paleta',
      box: { x: 84, y: 230, w: 22, h: 20 },
      poiType: 'town',
      personality: 'starter',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 0,
      tier: 1,
      gateways: { north: 10, south: 10 }
    },
    {
      id: 'viridian',
      name: 'Ciudad Verde',
      box: { x: 78, y: 158, w: 34, h: 26 },
      poiType: 'city',
      personality: 'garden_town',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 1,
      tier: 1,
      gateways: { north: 16, south: 16, west: 12 }
    },
    {
      id: 'pewter',
      name: 'Ciudad Plateada',
      box: { x: 78, y: 38, w: 36, h: 28 },
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: 'h_avenue',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 2,
      tier: 1,
      gateways: { south: 16, east: 14 }
    },
    {
      id: 'cerulean',
      name: 'Ciudad Celeste',
      box: { x: 214, y: 66, w: 34, h: 26 },
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 3,
      tier: 2,
      gateways: { north: 16, south: 16, west: 12, east: 12 }
    },
    {
      id: 'bills_house',
      name: 'Cabo Celeste (Casa de Bill)',
      box: { x: 300, y: 20, w: 20, h: 18 },
      poiType: 'town',
      personality: 'garden_town',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 3,
      tier: 2,
      gateways: { west: 8 }
    },
    {
      id: 'power_plant',
      name: 'Central Eléctrica (Ruta 10)',
      box: { x: 314, y: 94, w: 22, h: 18 },
      poiType: 'town',
      personality: 'surf_island',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: true,
      progressionIndex: 6,
      tier: 3,
      gateways: { east: 12 }
    },
    {
      id: 'vermilion',
      name: 'Ciudad Carmín',
      box: { x: 214, y: 218, w: 34, h: 26 },
      poiType: 'city',
      personality: 'harbor_city',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: true,
      isSurfOnly: false,
      progressionIndex: 4,
      tier: 2,
      gateways: { north: 16, south: 14, east: 12 }
    },
    {
      id: 'lavender',
      name: 'Pueblo Lavanda',
      box: { x: 314, y: 146, w: 30, h: 26 },
      poiType: 'town',
      personality: 'garden_town',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 5,
      tier: 3,
      gateways: { north: 12, south: 12, west: 12 }
    },
    {
      id: 'celadon',
      name: 'Ciudad Azulona',
      box: { x: 148, y: 144, w: 36, h: 28 },
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: 'plaza_ring',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 6,
      tier: 3,
      gateways: { east: 14, west: 14 }
    },
    {
      id: 'saffron',
      name: 'Ciudad Azafrán',
      box: { x: 212, y: 144, w: 38, h: 30 },
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 7,
      tier: 3,
      gateways: { north: 18, south: 18, west: 14, east: 14 }
    },
    {
      id: 'fuchsia',
      name: 'Ciudad Fucsia',
      box: { x: 216, y: 286, w: 36, h: 28 },
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: 'h_avenue',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 8,
      tier: 4,
      gateways: { north: 18, west: 14, east: 14, south: 18 }
    },
    {
      id: 'cinnabar',
      name: 'Isla Canela',
      box: { x: 82, y: 334, w: 26, h: 20 },
      poiType: 'town',
      personality: 'surf_island',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: true,
      surfCoast: 'south',
      progressionIndex: 9,
      tier: 4,
      gateways: { north: 10, east: 15 }
    },
    {
      id: 'indigo',
      name: 'Meseta Añil (Liga Pokémon)',
      box: { x: 24, y: 30, w: 34, h: 20 },
      poiType: 'pokemon_league',
      personality: 'league_sanctuary',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 1,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 10,
      tier: 5,
      gateways: { south: 16 }
    }
  ];
}

function buildKantoCityOverrides(): ReadonlyMap<DisplayText, CanonicalCityOverride> {
  return new Map<DisplayText, CanonicalCityOverride>([
    [
      'pallet',
      {
        assignment: makeAssignment(
          'verdanturf_fork_hamlet',
          'botanical_emerald',
          makeGenome({ fenceStyle: 'white_picket' })
        ),
        pinnedLandmarks: ['lab']
      }
    ],
    [
      'viridian',
      {
        assignment: makeAssignment(
          'cerulean_stepped_circuit',
          'botanical_emerald',
          makeGenome({ floorStyle: 'classic_lawn', fenceStyle: 'white_picket' })
        ),
        fishingOverride: 'allow',
        buildingGates: {
          gym: {
            mode: 'all',
            conditions: [
              { kind: 'min_badges', count: 7 },
              { kind: 'story_flag', flagId: 'silph_co_liberada' }
            ],
            blockMessage:
              'El Gimnasio de Ciudad Verde está cerrado. El Líder regresará cuando tengas 7 medallas y liberes Silph S.A.',
            obstaclePosition: { x: 83, y: 181 }
          }
        }
      }
    ],
    [
      'pewter',
      {
        assignment: makeAssignment(
          'pewter_elevated_terrace',
          'slate_granite',
          makeGenome({ floorStyle: 'classic_lawn', fenceStyle: 'white_picket' }),
          {
            box: { x: 80, y: 40, w: 28, h: 12 },
            stairX: 94,
            terraceStreetY: 49
          }
        ),
        pinnedLandmarks: ['museum'],
        urbanPondOverride: 'none',
        fishingOverride: 'deny'
      }
    ],
    [
      'cerulean',
      {
        assignment: makeAssignment(
          'cerulean_stepped_circuit',
          'coastal_azure',
          makeGenome({ floorStyle: 'classic_lawn', fenceStyle: 'white_picket' })
        ),
        pinnedLandmarks: ['bike_shop'],
        fishingOverride: 'allow'
      }
    ],
    [
      'bills_house',
      {
        assignment: makeAssignment(
          'verdanturf_fork_hamlet',
          'coastal_azure',
          makeGenome({ fenceStyle: 'wood_rail' })
        ),
        canonicalLayout: 'bills_house'
      }
    ],
    [
      'power_plant',
      {
        assignment: makeAssignment(
          'pewter_elevated_terrace',
          'slate_granite',
          makeGenome({ fenceStyle: 'white_picket' })
        ),
        pinnedLandmarks: ['power_plant'],
        fishingOverride: 'allow'
      }
    ],
    [
      'vermilion',
      {
        assignment: makeAssignment(
          'slateport_split_market',
          'coastal_azure',
          makeGenome({
            floorStyle: 'coastal_sand_plaza',
            gardenFocus: 'market_crates',
            fenceStyle: 'white_picket'
          })
        ),
        pinnedLandmarks: ['fan_club'],
        portVariant: 'classic_promenade',
        buildingGates: {
          gym: {
            mode: 'all',
            conditions: [{ kind: 'hm', hmId: 'Corte' }],
            blockMessage:
              'Un arbusto bloquea la entrada al Gimnasio de Ciudad Carmín. Necesitas MO01 Corte.',
            obstaclePosition: { x: 222, y: 232 }
          }
        }
      }
    ],
    [
      'lavender',
      {
        assignment: makeAssignment(
          'lavender_sacred_enclave',
          'twilight_lavender',
          makeGenome({ fenceStyle: 'white_picket' })
        ),
        pinnedLandmarks: ['tower'],
        urbanPondOverride: 'none',
        fishingOverride: 'deny',
        buildingGates: {
          tower: {
            mode: 'all',
            conditions: [{ kind: 'item', itemId: 'silph_scope' }],
            blockMessage:
              'Un fantasma impide subir por la Torre Pokémon. Necesitas el Visor Silph para identificarlo.',
            obstaclePosition: { x: 335, y: 169 }
          }
        }
      }
    ],
    [
      'celadon',
      {
        assignment: makeAssignment(
          'celadon_twin_avenue_lake',
          'botanical_emerald',
          makeGenome({
            floorStyle: 'full_stone_metropolis',
            perimeterFrame: 'walled_perimeter',
            perimeterWallStyle: 'urban_hedge',
            fenceStyle: 'white_picket'
          })
        ),
        pinnedLandmarks: ['dept_store', 'game_corner', 'condo'],
        omitPokeMart: true,
        fishingOverride: 'allow',
        buildingGates: {
          gym: {
            mode: 'all',
            conditions: [{ kind: 'hm', hmId: 'Corte' }],
            blockMessage:
              'Un arbusto bloquea el acceso al Gimnasio de Ciudad Azulona. Necesitas MO01 Corte.',
            obstaclePosition: { x: 150, y: 163 }
          }
        }
      }
    ],
    [
      'saffron',
      {
        assignment: makeAssignment(
          'saffron_monument_hub',
          'terracotta_warm',
          makeGenome({
            floorStyle: 'full_stone_metropolis',
            perimeterFrame: 'walled_perimeter',
            perimeterWallStyle: 'urban_hedge',
            fenceStyle: 'white_picket'
          })
        ),
        pinnedLandmarks: ['corp_tower', 'dojo'],
        urbanPondOverride: 'none',
        fishingOverride: 'deny',
        buildingGates: {
          corp_tower: {
            mode: 'all',
            conditions: [{ kind: 'story_flag', flagId: 'torre_pokemon_libre' }],
            blockMessage:
              'Un recluta del Team Rocket bloquea Silph S.A. Libera primero la Torre Pokémon en Pueblo Lavanda.',
            obstaclePosition: { x: 230, y: 162 }
          },
          gym: {
            mode: 'all',
            conditions: [{ kind: 'story_flag', flagId: 'silph_co_liberada' }],
            blockMessage:
              'Un recluta del Team Rocket impide entrar al Gimnasio de Ciudad Azafrán. Libera primero Silph S.A.',
            obstaclePosition: { x: 243, y: 171 }
          }
        }
      }
    ],
    [
      'fuchsia',
      {
        assignment: makeAssignment(
          'fuchsia_botanical_parkway',
          'terracotta_warm',
          makeGenome({
            floorStyle: 'classic_lawn',
            gardenFocus: 'gated_pokemon_park',
            fenceStyle: 'white_picket'
          })
        ),
        fishingOverride: 'allow'
      }
    ],
    [
      'cinnabar',
      {
        assignment: makeAssignment(
          'cerulean_stepped_circuit',
          'terracotta_warm',
          makeGenome({ fenceStyle: 'white_picket' })
        ),
        pinnedLandmarks: ['cinnabar_mansion', 'cinnabar_lab'],
        buildingGates: {
          gym: {
            mode: 'all',
            conditions: [{ kind: 'item', itemId: 'llave_secreta' }],
            blockMessage:
              'La puerta del Gimnasio de Isla Canela está cerrada con llave. Necesitas la Llave Secreta de la Mansión Pokémon.',
            obstaclePosition: { x: 101, y: 341 }
          }
        }
      }
    ],
    [
      'indigo',
      {
        assignment: makeAssignment(
          'saffron_monument_hub',
          'slate_granite',
          makeGenome({
            floorStyle: 'classic_lawn',
            perimeterFrame: 'open_natural',
            fenceStyle: 'white_picket'
          })
        ),
        urbanPondOverride: 'none',
        fishingOverride: 'deny'
      }
    ]
  ]);
}

function buildKantoGates(): readonly RouteGateSpec[] {
  return [
    {
      id: 'gate_viridian_south',
      name: 'Entrada Sur Bosque Verde',
      x: 90,
      y: 132,
      width: 6,
      height: 6,
      facing: 'south'
    },
    {
      id: 'gate_viridian_north',
      name: 'Salida Norte Bosque Verde',
      x: 90,
      y: 86,
      width: 6,
      height: 6,
      facing: 'south'
    },
    {
      id: 'gate_saffron_north',
      name: 'Caseta Azafrán (Norte · Ruta 5)',
      x: 228,
      y: 132,
      width: 6,
      height: 6,
      facing: 'south'
    },
    {
      id: 'gate_saffron_south',
      name: 'Caseta Azafrán (Sur · Ruta 6)',
      x: 228,
      y: 180,
      width: 6,
      height: 6,
      facing: 'south'
    },
    {
      id: 'gate_saffron_west',
      name: 'Caseta Azafrán (Oeste · Ruta 7)',
      x: 196,
      y: 156,
      width: 8,
      height: 5,
      facing: 'east'
    },
    {
      id: 'gate_saffron_east',
      name: 'Caseta Azafrán (Este · Ruta 8)',
      x: 256,
      y: 156,
      width: 8,
      height: 5,
      facing: 'east'
    },
    {
      id: 'gate_cycling_north',
      name: 'Caseta Camino de Bicis (Ruta 16)',
      x: 126,
      y: 156,
      width: 8,
      height: 5,
      facing: 'east'
    },
    {
      id: 'gate_cycling_south',
      name: 'Caseta Camino de Bicis (Ruta 18)',
      x: 186,
      y: 298,
      width: 8,
      height: 5,
      facing: 'east'
    },
    {
      id: 'gate_route12_north',
      name: 'Caseta Puente Silencio (Ruta 12)',
      x: 324,
      y: 176,
      width: 6,
      height: 6,
      facing: 'south'
    },
    {
      id: 'gate_r11_r12',
      name: 'Caseta Ruta 11 · Puente Silencio',
      x: 302,
      y: 228,
      width: 8,
      height: 5,
      facing: 'east'
    },
    {
      id: 'gate_r15_fuchsia',
      name: 'Caseta Ruta 15 · Entrada Este Fucsia',
      x: 260,
      y: 298,
      width: 8,
      height: 5,
      facing: 'east'
    },
    {
      id: 'gate_league_reception',
      name: 'Caseta Recepción Liga Pokémon (Rutas 22–23)',
      x: 32,
      y: 158,
      width: 6,
      height: 6,
      facing: 'south'
    }
  ];
}

function buildKantoJunctions(): readonly RouteJunctionSpec[] {
  return [
    {
      id: 'junction_r2_north',
      name: 'Cruce Ruta 2 (Bosque Verde · Cueva Diglett)',
      x: 94,
      y: 82
    },
    {
      id: 'junction_r5_underground',
      name: 'Cruce Ruta 5 (Vía Subterránea Norte)',
      x: 230,
      y: 128
    },
    {
      id: 'junction_r6_underground',
      name: 'Cruce Ruta 6 (Vía Subterránea Sur)',
      x: 230,
      y: 191
    },
    {
      id: 'junction_r7_underground',
      name: 'Cruce Ruta 7 (Vía Subterránea Oeste)',
      x: 189,
      y: 158
    },
    {
      id: 'junction_r8_underground',
      name: 'Cruce Ruta 8 (Vía Subterránea Este)',
      x: 268,
      y: 158
    },
    {
      id: 'junction_r9_r10',
      name: 'Cruce Rutas 9–10 (Río Central Eléctrica)',
      x: 316,
      y: 66
    },
    {
      id: 'junction_r11_r12',
      name: 'Cruce Rutas 11–12 (Snorlax · Puente Silencio)',
      x: 328,
      y: 230
    },
    {
      id: 'junction_r12_r13',
      name: 'Cruce Rutas 12–13 (Fin Puente Silencio)',
      x: 330,
      y: 274
    },
    {
      id: 'junction_r13_r14',
      name: 'Cruce Rutas 13–14',
      x: 304,
      y: 288
    },
    {
      id: 'junction_r14_r15',
      name: 'Cruce Rutas 14–15',
      x: 296,
      y: 300
    },
    {
      id: 'junction_r17_r18',
      name: 'Cruce Rutas 17–18 (Fin Camino de Bicis)',
      x: 130,
      y: 300
    },
    {
      id: 'junction_r19_r20',
      name: 'Cruce Rutas 19–20 (Mar del Sur)',
      x: 234,
      y: 362
    },
    {
      id: 'junction_r24_r25',
      name: 'Cruce Rutas 24–25 (Norte Puente Pepita)',
      x: 230,
      y: 28
    }
  ];
}

function buildKantoMassifs(): readonly MountainMassifSpec[] {
  return [
    {
      box: { x: 20, y: 20, w: 46, h: 36 },
      stairX: 40,
      isLeaguePlateau: true
    },
    {
      box: { x: 142, y: 28, w: 44, h: 32 },
      stairX: 164,
      isLeaguePlateau: false,
      massifArchetype: 'crescent_amphitheater',
      tunnel: {
        pairId: 'mt_moon',
        entry: {
          x: 150,
          y: 59,
          cityId: 'pewter',
          label: 'Monte Moon (Oeste)'
        },
        exit: {
          x: 178,
          y: 59,
          cityId: 'cerulean',
          label: 'Monte Moon (Este)'
        },
        dividerMinX: 160,
        dividerMaxX: 168
      }
    },
    {
      box: { x: 298, y: 68, w: 28, h: 13 },
      stairX: 312,
      isLeaguePlateau: false,
      massifArchetype: 'west_spur',
      tunnel: {
        pairId: 'rock_tunnel',
        entry: {
          x: 321,
          y: 80,
          cityId: 'cerulean',
          label: 'Túnel Roca (Norte)'
        },
        exit: {
          x: 324,
          y: 129,
          cityId: 'lavender',
          label: 'Túnel Roca (Sur)'
        },
        dividerMinX: 306,
        dividerMaxX: 310
      }
    },
    {
      box: { x: 26, y: 84, w: 34, h: 24 },
      stairX: 42,
      isLeaguePlateau: false,
      massifArchetype: 'west_spur',
      tunnel: {
        pairId: 'victory_road',
        entry: {
          x: 34,
          y: 107,
          cityId: 'viridian',
          label: 'Calle Victoria (Sur)'
        },
        exit: {
          x: 42,
          y: 74,
          cityId: 'indigo',
          label: 'Calle Victoria (Norte)'
        },
        dividerMinX: 1,
        dividerMaxX: 0
      }
    },
    {
      // Cerulean Cave northern ridge (Mewtwo's Cave — Surf-only via NW Cerulean canal)
      box: { x: 192, y: 24, w: 20, h: 18 },
      stairX: 206,
      isLeaguePlateau: false,
      massifArchetype: 'stepped_plateau',
      caveId: 'cerulean_cave',
      caveName: 'Cueva Celeste (Cueva de Mewtwo)',
      caveX: 202,
      omitStairs: true
    },
    {
      // Diglett's Cave subterranean tunnel linking East Route 2 (Pewter) <-> NW Route 11 (Vermilion)
      box: { x: 106, y: 71, w: 12, h: 9 },
      stairX: 111,
      isLeaguePlateau: false,
      massifArchetype: 'stepped_plateau',
      tunnel: {
        pairId: 'digletts_cave',
        entry: {
          x: 111,
          y: 79,
          cityId: 'pewter',
          label: 'Cueva Diglett (Norte · Ruta 2)'
        },
        exit: {
          x: 256,
          y: 217,
          cityId: 'vermilion',
          label: 'Cueva Diglett (Sur · Ruta 11)'
        },
        dividerMinX: 1,
        dividerMaxX: 0
      }
    },
    {
      // Seafoam Islands (Route 20) — Twin-peak Articuno Cave archipelago
      box: { x: 156, y: 338, w: 30, h: 16 },
      stairX: 170,
      isLeaguePlateau: false,
      massifArchetype: 'crescent_amphitheater',
      tunnel: {
        pairId: 'seafoam_islands',
        entry: {
          x: 162,
          y: 353,
          cityId: 'cinnabar',
          label: 'Islas Espuma (Oeste · Cueva Articuno)'
        },
        exit: {
          x: 178,
          y: 353,
          cityId: 'fuchsia',
          label: 'Islas Espuma (Este · Cueva Articuno)'
        },
        dividerMinX: 169,
        dividerMaxX: 171
      }
    }
  ];
}

function buildKantoRoutes(): {
  readonly routes: readonly RouteParcelBlueprint[];
  readonly names: ReadonlyMap<DisplayText, DisplayText>;
} {
  const { names, register: reg } = createCanonicalRouteRegistrar(KANTO_SEED);

  const routes: RouteParcelBlueprint[] = [
    reg(
      {
        id: 'kanto_r1',
        fromId: 'pallet',
        toId: 'viridian',
        routeNumber: 1,
        personality: 'cascading_ledges',
        segments: [{ x: 86, y: 184, w: 18, h: 46 }],
        pathWaypoints: [
          { x: 94, y: 230 },
          { x: 94, y: 184 }
        ]
      },
      'Ruta 1 · Sendero Paleta',
      { isStarterAdj: true }
    ),
    reg(
      {
        id: 'kanto_r2_south',
        fromId: 'viridian',
        toId: 'gate_viridian_south',
        routeNumber: 2,
        personality: 'classic_meadow',
        segments: [{ x: 86, y: 138, w: 18, h: 20 }],
        pathWaypoints: [
          { x: 94, y: 158 },
          { x: 94, y: 138 }
        ]
      },
      'Ruta 2 (Sur) · Acceso Bosque Verde'
    ),
    reg(
      {
        id: 'kanto_viridian_forest',
        fromId: 'gate_viridian_south',
        toId: 'gate_viridian_north',
        routeNumber: 2,
        personality: 'forest_fork',
        segments: [{ x: 82, y: 92, w: 24, h: 40 }],
        pathWaypoints: [
          { x: 94, y: 132 },
          { x: 94, y: 92 }
        ]
      },
      'Bosque Verde'
    ),
    reg(
      {
        id: 'kanto_r2_forest_exit',
        fromId: 'gate_viridian_north',
        toId: 'junction_r2_north',
        routeNumber: 2,
        personality: 'classic_meadow',
        segments: [{ x: 86, y: 80, w: 18, h: 6 }],
        pathWaypoints: [
          { x: 94, y: 86 },
          { x: 94, y: 82 }
        ]
      },
      'Ruta 2 (Salida Norte Bosque Verde)'
    ),
    reg(
      {
        id: 'kanto_r2_north',
        fromId: 'junction_r2_north',
        toId: 'pewter',
        routeNumber: 2,
        personality: 'forest_fork',
        segments: [{ x: 86, y: 66, w: 18, h: 14 }],
        pathWaypoints: [
          { x: 94, y: 82 },
          { x: 94, y: 66 }
        ]
      },
      'Ruta 2 (Norte) · Acceso Plateada'
    ),
    reg(
      {
        id: 'kanto_r2_diglett',
        fromId: 'junction_r2_north',
        toId: 'digletts_cave_entry',
        routeNumber: 2,
        personality: 'classic_meadow',
        segments: [{ x: 104, y: 80, w: 14, h: 8 }],
        pathWaypoints: [
          { x: 94, y: 82 },
          { x: 111, y: 82 },
          { x: 111, y: 80 }
        ],
        gate: CUT_ROUTE2_DIGLETT_GATE
      },
      'Ruta 2 (Este) · Acceso Cueva Diglett'
    ),
    reg(
      {
        id: 'kanto_r3',
        fromId: 'pewter',
        toId: 'mt_moon_entry',
        routeNumber: 3,
        personality: 'mountain_pass',
        segments: [
          { x: 114, y: 44, w: 28, h: 24 },
          { x: 142, y: 60, w: 16, h: 12 }
        ],
        pathWaypoints: [
          { x: 114, y: 52 },
          { x: 132, y: 52 },
          { x: 132, y: 64 },
          { x: 150, y: 64 },
          { x: 150, y: 61 }
        ],
        gate: PEWTER_EAST_GUIDE_GATE
      },
      'Ruta 3 · Ladera Monte Moon'
    ),
    reg(
      {
        id: 'kanto_r4',
        fromId: 'mt_moon_exit',
        toId: 'cerulean',
        routeNumber: 4,
        personality: 'cascading_ledges',
        segments: [{ x: 170, y: 60, w: 44, h: 24 }],
        pathWaypoints: [
          { x: 178, y: 61 },
          { x: 178, y: 78 },
          { x: 214, y: 78 }
        ],
        fishingOverride: 'allow'
      },
      'Ruta 4 · Descenso a Celeste'
    ),
    reg(
      {
        id: 'kanto_r24',
        fromId: 'cerulean',
        toId: 'junction_r24_r25',
        routeNumber: 24,
        personality: 'river_crossing',
        segments: [{ x: 214, y: 20, w: 28, h: 46 }],
        pathWaypoints: [
          { x: 230, y: 66 },
          { x: 230, y: 28 }
        ]
      },
      'Ruta 24 · Puente Pepita'
    ),
    reg(
      {
        id: 'kanto_r25',
        fromId: 'junction_r24_r25',
        toId: 'bills_house',
        routeNumber: 25,
        personality: 'flower_gardens',
        segments: [{ x: 242, y: 20, w: 58, h: 18 }],
        pathWaypoints: [
          { x: 230, y: 28 },
          { x: 300, y: 28 }
        ],
        fishingOverride: 'allow'
      },
      'Ruta 25 · Cabo Celeste'
    ),
    reg(
      {
        id: 'kanto_r5',
        fromId: 'cerulean',
        toId: 'junction_r5_underground',
        routeNumber: 5,
        personality: 'cascading_ledges',
        segments: [{ x: 220, y: 92, w: 22, h: 36 }],
        pathWaypoints: [
          { x: 230, y: 92 },
          { x: 230, y: 128 }
        ]
      },
      'Ruta 5 · Guardería Pokémon'
    ),
    reg(
      {
        id: 'kanto_r5_gate_approach',
        fromId: 'junction_r5_underground',
        toId: 'gate_saffron_north',
        routeNumber: 5,
        personality: 'classic_meadow',
        segments: [{ x: 224, y: 128, w: 14, h: 4 }],
        pathWaypoints: [
          { x: 230, y: 128 },
          { x: 230, y: 132 }
        ]
      },
      'Ruta 5 · Acceso Caseta Azafrán'
    ),
    reg(
      {
        id: 'kanto_r5_gate_link',
        fromId: 'gate_saffron_north',
        toId: 'saffron',
        routeNumber: 5,
        personality: 'classic_meadow',
        segments: [{ x: 224, y: 138, w: 14, h: 6 }],
        pathWaypoints: [
          { x: 230, y: 138 },
          { x: 230, y: 144 }
        ],
        gate: SAFFRON_GUARD_NORTH_GATE
      },
      'Acceso Norte Azafrán'
    ),
    reg(
      {
        id: 'kanto_r6_gate_link',
        fromId: 'saffron',
        toId: 'gate_saffron_south',
        routeNumber: 6,
        personality: 'classic_meadow',
        segments: [{ x: 224, y: 174, w: 14, h: 6 }],
        pathWaypoints: [
          { x: 230, y: 174 },
          { x: 230, y: 180 }
        ],
        gate: SAFFRON_GUARD_SOUTH_GATE
      },
      'Acceso Sur Azafrán'
    ),
    reg(
      {
        id: 'kanto_r6_gate_approach',
        fromId: 'gate_saffron_south',
        toId: 'junction_r6_underground',
        routeNumber: 6,
        personality: 'classic_meadow',
        segments: [{ x: 222, y: 186, w: 18, h: 6 }],
        pathWaypoints: [
          { x: 230, y: 186 },
          { x: 230, y: 191 }
        ]
      },
      'Ruta 6 · Salida Caseta Azafrán'
    ),
    reg(
      {
        id: 'kanto_r6',
        fromId: 'junction_r6_underground',
        toId: 'vermilion',
        routeNumber: 6,
        personality: 'flower_gardens',
        segments: [{ x: 222, y: 192, w: 18, h: 26 }],
        pathWaypoints: [
          { x: 230, y: 191 },
          { x: 230, y: 218 }
        ],
        fishingOverride: 'allow'
      },
      'Ruta 6 · Camino a Carmín'
    ),
    reg(
      {
        id: 'kanto_r7',
        fromId: 'celadon',
        toId: 'junction_r7_underground',
        routeNumber: 7,
        personality: 'classic_meadow',
        segments: [{ x: 184, y: 150, w: 6, h: 16 }],
        pathWaypoints: [
          { x: 184, y: 158 },
          { x: 189, y: 158 }
        ]
      },
      'Ruta 7 · Enlace Azulona–Azafrán'
    ),
    reg(
      {
        id: 'kanto_r7_gate_approach',
        fromId: 'junction_r7_underground',
        toId: 'gate_saffron_west',
        routeNumber: 7,
        personality: 'classic_meadow',
        segments: [{ x: 190, y: 150, w: 6, h: 16 }],
        pathWaypoints: [
          { x: 189, y: 158 },
          { x: 196, y: 158 }
        ]
      },
      'Ruta 7 · Acceso Caseta Azafrán'
    ),
    reg(
      {
        id: 'kanto_r7_gate_link',
        fromId: 'gate_saffron_west',
        toId: 'saffron',
        routeNumber: 7,
        personality: 'classic_meadow',
        segments: [{ x: 204, y: 152, w: 8, h: 12 }],
        pathWaypoints: [
          { x: 204, y: 158 },
          { x: 212, y: 158 }
        ],
        gate: SAFFRON_GUARD_WEST_GATE
      },
      'Acceso Oeste Azafrán'
    ),
    reg(
      {
        id: 'kanto_r8_gate_link',
        fromId: 'saffron',
        toId: 'gate_saffron_east',
        routeNumber: 8,
        personality: 'classic_meadow',
        segments: [{ x: 250, y: 152, w: 6, h: 12 }],
        pathWaypoints: [
          { x: 250, y: 158 },
          { x: 256, y: 158 }
        ],
        gate: SAFFRON_GUARD_EAST_GATE
      },
      'Acceso Este Azafrán'
    ),
    reg(
      {
        id: 'kanto_r8_gate_approach',
        fromId: 'gate_saffron_east',
        toId: 'junction_r8_underground',
        routeNumber: 8,
        personality: 'classic_meadow',
        segments: [{ x: 264, y: 150, w: 8, h: 18 }],
        pathWaypoints: [
          { x: 264, y: 158 },
          { x: 268, y: 158 }
        ]
      },
      'Ruta 8 · Salida Caseta Azafrán'
    ),
    reg(
      {
        id: 'kanto_r8',
        fromId: 'junction_r8_underground',
        toId: 'lavender',
        routeNumber: 8,
        personality: 'flower_gardens',
        segments: [{ x: 272, y: 150, w: 42, h: 18 }],
        pathWaypoints: [
          { x: 268, y: 158 },
          { x: 314, y: 158 }
        ]
      },
      'Ruta 8 · Pradera Este'
    ),
    reg(
      {
        id: 'kanto_r9',
        fromId: 'cerulean',
        toId: 'junction_r9_r10',
        routeNumber: 9,
        personality: 'mountain_pass',
        segments: [
          { x: 248, y: 66, w: 50, h: 16 },
          { x: 292, y: 62, w: 46, h: 6 }
        ],
        pathWaypoints: [
          { x: 248, y: 78 },
          { x: 292, y: 78 },
          { x: 292, y: 66 },
          { x: 316, y: 66 }
        ],
        gate: CUT_ROUTE9_GATE
      },
      'Ruta 9 · Camino Rocoso'
    ),
    reg(
      {
        id: 'kanto_r10n',
        fromId: 'junction_r9_r10',
        toId: 'rock_tunnel_entry',
        routeNumber: 10,
        personality: 'mountain_pass',
        segments: [
          { x: 326, y: 68, w: 12, h: 14 },
          { x: 316, y: 81, w: 22, h: 9 }
        ],
        pathWaypoints: [
          { x: 316, y: 66 },
          { x: 334, y: 66 },
          { x: 334, y: 83 },
          { x: 321, y: 83 },
          { x: 321, y: 81 }
        ]
      },
      'Ruta 10 (Norte) · Túnel Roca'
    ),
    reg(
      {
        id: 'kanto_r10s',
        fromId: 'lavender',
        toId: 'rock_tunnel_exit',
        routeNumber: 10,
        personality: 'mountain_pass',
        segments: [{ x: 314, y: 130, w: 30, h: 16 }],
        pathWaypoints: [
          { x: 326, y: 146 },
          { x: 336, y: 146 },
          { x: 336, y: 133 },
          { x: 324, y: 133 },
          { x: 324, y: 130 }
        ]
      },
      'Ruta 10 (Sur) · Túnel Roca'
    ),
    reg(
      {
        id: 'kanto_r11',
        fromId: 'vermilion',
        toId: 'gate_r11_r12',
        routeNumber: 11,
        personality: 'classic_meadow',
        segments: [{ x: 248, y: 224, w: 54, h: 16 }],
        pathWaypoints: [
          { x: 248, y: 230 },
          { x: 302, y: 230 }
        ],
        fishingOverride: 'allow'
      },
      'Ruta 11 · Paseo Carmín'
    ),
    reg(
      {
        id: 'kanto_r11_diglett',
        fromId: 'vermilion',
        toId: 'digletts_cave_exit',
        routeNumber: 11,
        personality: 'classic_meadow',
        segments: [{ x: 248, y: 218, w: 16, h: 6 }],
        pathWaypoints: [
          { x: 256, y: 230 },
          { x: 256, y: 218 }
        ]
      },
      'Ruta 11 (Noroeste) · Cueva Diglett'
    ),
    reg(
      {
        id: 'kanto_r11_gate_link',
        fromId: 'gate_r11_r12',
        toId: 'junction_r11_r12',
        routeNumber: 11,
        personality: 'classic_meadow',
        segments: [{ x: 310, y: 226, w: 6, h: 10 }],
        pathWaypoints: [
          { x: 310, y: 230 },
          { x: 328, y: 230 }
        ],
        gate: SNORLAX_R12_GATE
      },
      'Acceso Ruta 11 · Puente Silencio'
    ),
    reg(
      {
        id: 'kanto_r12_gate_link',
        fromId: 'lavender',
        toId: 'gate_route12_north',
        routeNumber: 12,
        personality: 'classic_meadow',
        segments: [{ x: 320, y: 172, w: 14, h: 4 }],
        pathWaypoints: [
          { x: 326, y: 172 },
          { x: 326, y: 176 }
        ]
      },
      'Acceso Norte Puente Silencio'
    ),
    reg(
      {
        id: 'kanto_r12_north',
        fromId: 'gate_route12_north',
        toId: 'junction_r11_r12',
        routeNumber: 12,
        personality: 'coastal_breeze',
        segments: [{ x: 316, y: 182, w: 38, h: 50 }],
        pathWaypoints: [
          { x: 326, y: 182 },
          { x: 326, y: 198 },
          { x: 342, y: 198 },
          { x: 342, y: 212 },
          { x: 328, y: 212 },
          { x: 328, y: 230 }
        ],
        coastalBridge: {
          orientation: 'vertical',
          morphology: 'lavender_fork_t',
          waterBox: { x: 316, y: 188, w: 38, h: 44 },
          oceanFlank: 'east',
          bridgeStyle: 'silence_wood',
          restingDecks: [
            { x: 344, y: 202, w: 4, h: 4, kind: 'resting_deck', anchorSide: 'east' },
            { x: 324, y: 218, w: 4, h: 4, kind: 'resting_deck', anchorSide: 'west' }
          ],
          branchBridgeWaypoints: [
            { x: 328, y: 230 },
            { x: 314, y: 230 }
          ]
        }
      },
      'Ruta 12 (Norte) · Puente Silencio'
    ),
    reg(
      {
        id: 'kanto_r12_south',
        fromId: 'junction_r11_r12',
        toId: 'junction_r12_r13',
        routeNumber: 12,
        personality: 'coastal_breeze',
        segments: [{ x: 316, y: 232, w: 38, h: 42 }],
        pathWaypoints: [
          { x: 328, y: 230 },
          { x: 328, y: 232 },
          { x: 344, y: 232 },
          { x: 344, y: 254 },
          { x: 330, y: 254 },
          { x: 330, y: 274 }
        ],
        coastalBridge: {
          orientation: 'vertical',
          morphology: 'zig_zag_stepped',
          waterBox: { x: 316, y: 232, w: 38, h: 36 },
          oceanFlank: 'east',
          bridgeStyle: 'silence_wood',
          restingDecks: [
            { x: 346, y: 240, w: 4, h: 4, kind: 'resting_deck', anchorSide: 'east' },
            { x: 326, y: 258, w: 4, h: 4, kind: 'resting_deck', anchorSide: 'west' }
          ]
        },
        gate: SNORLAX_R12_GATE
      },
      'Ruta 12 (Sur) · Puente Silencio'
    ),
    reg(
      {
        id: 'kanto_r13',
        fromId: 'junction_r12_r13',
        toId: 'junction_r13_r14',
        routeNumber: 13,
        personality: 'coastal_breeze',
        segments: [{ x: 300, y: 274, w: 52, h: 14 }],
        pathWaypoints: [
          { x: 330, y: 274 },
          { x: 330, y: 280 },
          { x: 304, y: 280 },
          { x: 304, y: 288 }
        ],
        fishingOverride: 'allow'
      },
      'Ruta 13 · Laberinto de Cercas'
    ),
    reg(
      {
        id: 'kanto_r14',
        fromId: 'junction_r13_r14',
        toId: 'junction_r14_r15',
        routeNumber: 14,
        personality: 'coastal_breeze',
        segments: [{ x: 296, y: 288, w: 22, h: 22 }],
        pathWaypoints: [
          { x: 304, y: 288 },
          { x: 304, y: 300 },
          { x: 296, y: 300 }
        ]
      },
      'Ruta 14 · Costa Acantilada'
    ),
    reg(
      {
        id: 'kanto_r15',
        fromId: 'junction_r14_r15',
        toId: 'gate_r15_fuchsia',
        routeNumber: 15,
        personality: 'cascading_ledges',
        segments: [{ x: 268, y: 294, w: 28, h: 16 }],
        pathWaypoints: [
          { x: 296, y: 300 },
          { x: 268, y: 300 }
        ]
      },
      'Ruta 15 · Camino a Fucsia'
    ),
    reg(
      {
        id: 'kanto_r15_gate_link',
        fromId: 'gate_r15_fuchsia',
        toId: 'fuchsia',
        routeNumber: 15,
        personality: 'classic_meadow',
        segments: [{ x: 252, y: 294, w: 8, h: 16 }],
        pathWaypoints: [
          { x: 260, y: 300 },
          { x: 252, y: 300 }
        ]
      },
      'Acceso Este Fucsia'
    ),
    reg(
      {
        id: 'kanto_r16',
        fromId: 'celadon',
        toId: 'gate_cycling_north',
        routeNumber: 16,
        personality: 'classic_meadow',
        segments: [{ x: 134, y: 152, w: 14, h: 12 }],
        pathWaypoints: [
          { x: 148, y: 158 },
          { x: 134, y: 158 }
        ],
        gate: SNORLAX_R16_GATE
      },
      'Ruta 16 · Acceso Camino de Bicis'
    ),
    reg(
      {
        id: 'kanto_r17_cycling',
        fromId: 'gate_cycling_north',
        toId: 'junction_r17_r18',
        routeNumber: 17,
        personality: 'coastal_breeze',
        segments: [
          { x: 122, y: 152, w: 4, h: 12 },
          { x: 122, y: 164, w: 16, h: 146 }
        ],
        pathWaypoints: [
          { x: 125, y: 158 },
          { x: 123, y: 158 },
          { x: 123, y: 166 },
          { x: 130, y: 166 },
          { x: 130, y: 300 }
        ],
        gate: CYCLING_ROAD_GATE
      },
      'Ruta 17 · Camino de Bicis'
    ),
    reg(
      {
        id: 'kanto_r18_west',
        fromId: 'junction_r17_r18',
        toId: 'gate_cycling_south',
        routeNumber: 18,
        personality: 'coastal_breeze',
        segments: [{ x: 138, y: 292, w: 48, h: 16 }],
        pathWaypoints: [
          { x: 130, y: 300 },
          { x: 186, y: 300 }
        ],
        coastalBridge: {
          orientation: 'horizontal',
          morphology: 'straight_deck',
          waterBox: { x: 141, y: 284, w: 17, h: 46 },
          oceanFlank: 'south',
          bridgeStyle: 'golden_wood',
          restingDecks: []
        },
        gate: CYCLING_ROAD_SOUTH_GATE
      },
      'Ruta 18 (Oeste) · Puente Sur Camino de Bicis'
    ),
    reg(
      {
        id: 'kanto_r18',
        fromId: 'gate_cycling_south',
        toId: 'fuchsia',
        routeNumber: 18,
        personality: 'classic_meadow',
        segments: [{ x: 194, y: 292, w: 22, h: 16 }],
        pathWaypoints: [
          { x: 194, y: 300 },
          { x: 216, y: 300 }
        ]
      },
      'Ruta 18 · Entrada Fucsia'
    ),
    reg(
      {
        id: 'kanto_r22',
        fromId: 'viridian',
        toId: 'gate_league_reception',
        routeNumber: 22,
        personality: 'mountain_pass',
        segments: [{ x: 28, y: 164, w: 50, h: 16 }],
        pathWaypoints: [
          { x: 78, y: 170 },
          { x: 34, y: 170 },
          { x: 34, y: 164 }
        ],
        fishingOverride: 'allow'
      },
      'Ruta 22 · Camino a la Recepción',
      { isLeagueAdj: true }
    ),
    reg(
      {
        id: 'kanto_r23s',
        fromId: 'gate_league_reception',
        toId: 'victory_road_entry',
        routeNumber: 23,
        personality: 'mountain_pass',
        segments: [{ x: 26, y: 108, w: 18, h: 50 }],
        pathWaypoints: [
          { x: 34, y: 158 },
          { x: 34, y: 109 }
        ],
        gate: LEAGUE_RECEPTION_R23_GATE,
        fishingOverride: 'allow'
      },
      'Ruta 23 (Sur) · Control de Medallas',
      { isLeagueAdj: true }
    ),
    reg(
      {
        id: 'kanto_r23n',
        fromId: 'indigo',
        toId: 'victory_road_exit',
        routeNumber: 23,
        personality: 'mountain_pass',
        segments: [
          { x: 36, y: 56, w: 22, h: 12 },
          { x: 48, y: 68, w: 10, h: 12 },
          { x: 36, y: 75, w: 12, h: 7 }
        ],
        pathWaypoints: [
          { x: 40, y: 56 },
          { x: 40, y: 62 },
          { x: 52, y: 62 },
          { x: 52, y: 78 },
          { x: 42, y: 78 },
          { x: 42, y: 75 }
        ],
        gate: VICTORY_ROAD_STRENGTH_GATE
      },
      'Ruta 23 · Meseta Añil',
      { isLeagueAdj: true }
    )
  ];

  return { routes, names };
}

function buildKantoSeaRoutes(): readonly CanonicalSeaRouteSpec[] {
  return [
    {
      id: 'kanto_r19_sea',
      name: 'Ruta 19 · Mar de Fucsia',
      routeNumber: 19,
      fromCityId: 'fuchsia',
      toCityId: 'junction_r19_r20',
      archetype: 'stepping_stone_islets',
      boxes: [{ x: 222, y: 326, w: 24, h: 44 }],
      guideWaypoints: [
        { x: 234, y: 328 },
        { x: 234, y: 362 }
      ],
      gate: SURF_SEA_ROUTE_GATE
    },
    {
      id: 'kanto_r20_east_sea',
      name: 'Ruta 20 (Este) · Islas Espuma',
      routeNumber: 20,
      fromCityId: 'junction_r19_r20',
      toCityId: 'seafoam_islands_exit',
      archetype: 'stepping_stone_islets',
      boxes: [{ x: 177, y: 344, w: 45, h: 26 }],
      guideWaypoints: [
        { x: 234, y: 362 },
        { x: 178, y: 362 },
        { x: 178, y: 356 }
      ],
      gate: SURF_SEA_ROUTE_GATE
    },
    {
      id: 'kanto_r20_west_sea',
      name: 'Ruta 20 (Oeste) · Islas Espuma–Canela',
      routeNumber: 20,
      fromCityId: 'seafoam_islands_entry',
      toCityId: 'cinnabar',
      archetype: 'stepping_stone_islets',
      boxes: [{ x: 108, y: 344, w: 56, h: 26 }],
      guideWaypoints: [
        { x: 162, y: 356 },
        { x: 162, y: 362 },
        { x: 108, y: 349 }
      ],
      gate: SURF_SEA_ROUTE_GATE,
      islets: [
        {
          kind: 'sandbar',
          box: { x: 126, y: 356, w: 10, h: 8 },
          grassCoreBox: { x: 128, y: 358, w: 6, h: 4 },
          silhouetteShape: 'oval_lagoon',
          contentVariant: 'wild_tall_grass'
        }
      ]
    },
    {
      id: 'kanto_r21_sea',
      name: 'Ruta 21 · Canal Canela–Paleta',
      routeNumber: 21,
      fromCityId: 'cinnabar',
      toCityId: 'pallet',
      archetype: 'rock_channel_slalom',
      boxes: [{ x: 84, y: 250, w: 22, h: 84 }],
      guideWaypoints: [
        { x: 94, y: 334 },
        { x: 94, y: 252 }
      ],
      gate: SURF_SEA_ROUTE_GATE,
      islets: [
        {
          kind: 'sandbar',
          box: { x: 88, y: 288, w: 10, h: 8 },
          grassCoreBox: { x: 90, y: 290, w: 6, h: 4 },
          silhouetteShape: 'twin_shoal',
          contentVariant: 'wild_tall_grass'
        }
      ]
    },
    {
      id: 'kanto_r10_river',
      name: 'Ruta 10 · Río Central Eléctrica (Surf)',
      routeNumber: 10,
      fromCityId: 'junction_r9_r10',
      toCityId: 'power_plant',
      archetype: 'rock_channel_slalom',
      isInlandRiver: true,
      boxes: [{ x: 338, y: 62, w: 12, h: 60 }],
      guideWaypoints: [
        { x: 316, y: 66 },
        { x: 344, y: 66 },
        { x: 344, y: 118 },
        { x: 336, y: 118 }
      ],
      gate: SURF_R10_RIVER_GATE
    },
    {
      id: 'kanto_cerulean_cave_canal',
      name: 'Canal Cueva Celeste (Surf)',
      routeNumber: 24,
      fromCityId: 'cerulean',
      toCityId: 'cerulean_cave',
      archetype: 'rock_channel_slalom',
      isInlandRiver: true,
      boxes: [{ x: 198, y: 42, w: 16, h: 18 }],
      guideWaypoints: [
        { x: 226, y: 66 },
        { x: 226, y: 57 },
        { x: 202, y: 57 },
        { x: 202, y: 43 }
      ],
      gate: CERULEAN_CAVE_GATE
    }
  ];
}

function buildKantoBayCutouts(): readonly BayCutoutSpec[] {
  return [
    // West Cycling Road Open Sea (flanking Cycling Road all the way north to y=168)
    { minX: 108, maxX: 121, minY: 168, maxY: 332 },
    // East Cycling Strait (17-tile sea strait connecting Vermilion Bay south to Southern Open Ocean; stays west of Celadon x=148)
    { minX: 138, maxX: 145, minY: 168, maxY: 332 },
    { minX: 138, maxX: 157, minY: 176, maxY: 332 },
    // East Cycling Upper Open Sea & Vermilion Bay (leaving smooth dry northern coast for Fuchsia Safari Zone y=274..285)
    { minX: 138, maxX: 206, minY: 176, maxY: 282 },
    { minX: 138, maxX: 258, minY: 254, maxY: 271 },
    { minX: 138, maxX: 219, minY: 272, maxY: 282 },
    // Southern Open Ocean (Routes 19-21 around Cinnabar & Seafoam)
    { minX: 40, maxX: 370, minY: 328, maxY: 396 },
    // Eastern Silence Bridge Sea Bay (east of Route 12; x>=316 keeps Route 11 east gate landing on solid ground)
    { minX: 316, maxX: 396, minY: 188, maxY: 272 },
    // Cerulean Northern Bay
    { minX: 244, maxX: 298, minY: 0, maxY: 18 }
  ];
}

export function buildKantoCanonicalSpec(): CanonicalRegionSpec {
  const profile = resolveRegionalClimateProfile(KANTO_SEED, {
    climateArchetype: 'grand_mosaic',
    oceanWaterPercentage: 0.34,
    mountainPercentage: 0.2,
    lakeCount: 2,
    allowBridges: true
  });
  const cities = buildKantoCities();
  const { routes, names } = buildKantoRoutes();

  const blueprint: ParcelRegionBlueprint = {
    width: KANTO_SIZE,
    height: KANTO_SIZE,
    seed: KANTO_SEED,
    archetype: 'classic_ring',
    leagueStyle: 'mountain_plateau',
    mirroredX: false,
    cities,
    routes,
    portDockOrigin: { x: 226, y: 248 },
    portEsplanadeBox: { x: 222, y: 244, w: 14, h: 10 },
    massifs: buildKantoMassifs(),
    bayCutouts: buildKantoBayCutouts(),
    routeGates: buildKantoGates(),
    routeJunctions: buildKantoJunctions(),
    oceanicIslets: []
  };

  return {
    meta: KANTO_META,
    profile,
    blueprint,
    cityOverrides: buildKantoCityOverrides(),
    routeDisplayNames: names,
    seaRoutes: buildKantoSeaRoutes(),
    portDisplayName: 'Puerto Carmín (S.S. Anne)',
    routeGates: {
      kanto_fuchsia_safari: SAFARI_ZONE_GATE,
      kanto_vermilion_port_link: VERMILION_PORT_GATE
    },
    terrainOverrides: {
      strictCanonicalGeography: true,
      explicitRivers: [
        {
          // Cerulean River feeding Nugget Bridge eastern bay
          id: 'kanto_cerulean_river',
          points: [
            { x: 238, y: 48 },
            { x: 256, y: 48 },
            { x: 274, y: 50 }
          ],
          width: 4,
          meanderRoughness: 0.16
        }
      ],
      explicitLakes: [
        { id: 'kanto_viridian_pond', cx: 68, cy: 196, radius: 5.5, roughness: 0.25 },
        { id: 'kanto_safari_pond', cx: 274, cy: 286, radius: 4.5, roughness: 0.25 }
      ],
      explicitLandFillRects: [
        // Northern & Central Kanto mainland (including inland Route 10, Rock Tunnel, Power Plant & eastern mountain wall)
        { x: 78, y: 44, w: 282, h: 128 },
        // Western Viridian + Pallet peninsula (extends cleanly to y=258 for Route 21 North Surf-only tall grass)
        { x: 76, y: 158, w: 32, h: 100 },
        // Elevated Cycling Road viaduct causeway (flanked by open blue sea on west & east from y=168)
        { x: 122, y: 164, w: 16, h: 144 },
        // Central Saffron–Vermilion–Route 11 mainland peninsula (reaches x=315 flush with Silence Bridge west shore)
        { x: 210, y: 144, w: 106, h: 104 },
        // Lavender northern headland above Silence Bridge Bay
        { x: 314, y: 144, w: 40, h: 42 },
        // Cerulean Cape peninsula
        { x: 214, y: 18, w: 108, h: 48 },
        // Fuchsia northern Safari Zone parkland terrace (flush with Fuchsia City north edge y=286 & east forest)
        { x: 220, y: 274, w: 46, h: 12 },
        // Route 13 dry coastal corridor south of Silence Bridge Bay
        { x: 296, y: 273, w: 58, h: 16 },
        // Route 18 + Fuchsia southern coastal peninsula (opens Route 19 North approach y=314..327)
        { x: 158, y: 284, w: 194, h: 44 },
        // Seafoam Islands sandy island base around Articuno's twin peaks
        { x: 152, y: 336, w: 38, h: 24 }
      ]
    }
  };
}
