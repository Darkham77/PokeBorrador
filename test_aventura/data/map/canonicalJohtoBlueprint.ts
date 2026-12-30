/**
 * test_aventura/data/map/canonicalJohtoBlueprint.ts
 *
 * OFFICIAL 400x400 CANONICAL JOHTO REGION BLUEPRINT (GSC / HGSS PROPORTIONS)
 *
 * Pure declarative SSoT compiled through `compileParcelBoxWorld()`:
 *   - All 10 official Johto cities/towns (8 Gyms) + Ruins of Alph + Lake of Rage +
 *     Indigo Plateau (Pokémon League) + Mt. Silver highland peak + Olivine Port & Lighthouse
 *   - All 18 individual Johto routes (R29–R46) plus eastern endgame R26, R27 (Surf + Tohjo Falls),
 *     and R28 (Mt. Silver), with zero merged route pairs
 *   - Full canonical dungeon & tunnel network: Dark Cave (R31 ↔ R45/46), Union Cave, Slowpoke Well,
 *     Ilex Forest, National Park, Ruins of Alph ↔ R36, Whirl Islands (R41), Mt. Mortar, Ice Path,
 *     Dragon's Den, and Tohjo Falls.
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
import {
  CANONICAL_PRESET_METADATA,
  type CanonicalCityOverride,
  type CanonicalRegionSpec,
  type CanonicalSeaRouteSpec
} from '../../types/map/canonicalPresetTypes.ts';
import type { UrbanGenome } from '../../types/map/poiTypes.ts';
import type { OceanicIsletSpec } from '../../types/map/routeDesignTypes.ts';

const JOHTO_META = CANONICAL_PRESET_METADATA.johto;
const JOHTO_SIZE = JOHTO_META.size;
const JOHTO_SEED = JOHTO_META.seed;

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

function buildJohtoCities(): readonly CityParcelBlueprint[] {
  return [
    {
      id: 'newbark',
      name: 'Pueblo Primavera',
      box: { x: 300, y: 274, w: 22, h: 20 },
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
      gateways: { west: 10, east: 10 }
    },
    {
      id: 'cherrygrove',
      name: 'Ciudad Cerezo',
      box: { x: 234, y: 274, w: 24, h: 20 },
      poiType: 'town',
      personality: 'garden_town',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 1,
      tier: 1,
      gateways: { north: 16, east: 10 }
    },
    {
      id: 'violet',
      name: 'Ciudad Malva',
      box: { x: 210, y: 164, w: 32, h: 26 },
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 2,
      tier: 1,
      gateways: { south: 14, west: 12, east: 12 }
    },
    {
      id: 'ruins_of_alph',
      name: 'Ruinas Alfa',
      box: { x: 174, y: 196, w: 22, h: 20 },
      poiType: 'town',
      personality: 'garden_town',
      streetPattern: 'plaza_ring',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 2,
      tier: 1,
      gateways: { north: 10, east: 10 }
    },
    {
      id: 'azalea',
      name: 'Pueblo Azalea',
      box: { x: 174, y: 316, w: 26, h: 22 },
      poiType: 'town',
      personality: 'garden_town',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 3,
      tier: 2,
      gateways: { north: 16, west: 10, east: 10 }
    },
    {
      id: 'goldenrod',
      name: 'Ciudad Trigal',
      box: { x: 108, y: 222, w: 38, h: 32 },
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: 'h_avenue',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 4,
      tier: 2,
      gateways: { north: 18, south: 18 }
    },
    {
      id: 'ecruteak',
      name: 'Ciudad Iris',
      box: { x: 168, y: 96, w: 34, h: 26 },
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 5,
      tier: 3,
      gateways: { south: 16, west: 12, east: 12 }
    },
    {
      id: 'olivine',
      name: 'Ciudad Olivo',
      box: { x: 76, y: 132, w: 34, h: 26 },
      poiType: 'city',
      personality: 'harbor_city',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: true,
      isSurfOnly: false,
      progressionIndex: 6,
      tier: 3,
      gateways: { north: 16, west: 12, south: 14 }
    },
    {
      id: 'cianwood',
      name: 'Ciudad Orquídea',
      box: { x: 26, y: 248, w: 24, h: 22 },
      poiType: 'town',
      personality: 'surf_island',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: true,
      surfCoast: 'east',
      progressionIndex: 7,
      tier: 3,
      gateways: { east: 10 }
    },
    {
      id: 'mahogany',
      name: 'Pueblo Caoba',
      box: { x: 256, y: 96, w: 26, h: 22 },
      poiType: 'town',
      personality: 'garden_town',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 8,
      tier: 4,
      gateways: { north: 12, west: 10, east: 10 }
    },
    {
      id: 'lake_of_rage',
      name: 'Lago de la Furia',
      box: { x: 258, y: 44, w: 20, h: 16 },
      poiType: 'town',
      personality: 'garden_town',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 8,
      tier: 4,
      gateways: { north: 10, south: 10 }
    },
    {
      id: 'blackthorn',
      name: 'Ciudad Endrino',
      box: { x: 332, y: 96, w: 32, h: 26 },
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: 'h_avenue',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 9,
      tier: 4,
      gateways: { north: 4, west: 12, south: 16 }
    },
    {
      id: 'indigo_plateau',
      name: 'Meseta Añil (Liga Pokémon)',
      box: { x: 354, y: 146, w: 28, h: 20 },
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
      gateways: { south: 14 }
    },
    {
      id: 'mt_silver',
      name: 'Monte Plateado',
      box: { x: 336, y: 202, w: 24, h: 18 },
      poiType: 'town',
      personality: 'garden_town',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 1,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 11,
      tier: 5,
      gateways: { south: 12 }
    }
  ];
}

function buildJohtoCityOverrides(): ReadonlyMap<DisplayText, CanonicalCityOverride> {
  return new Map<DisplayText, CanonicalCityOverride>([
    [
      'newbark',
      {
        assignment: makeAssignment(
          'verdanturf_fork_hamlet',
          'botanical_emerald',
          makeGenome({ fenceStyle: 'white_picket' })
        ),
        pinnedLandmarks: ['lab'],
        urbanPondOverride: 'none',
        fishingOverride: 'allow'
      }
    ],
    [
      'cherrygrove',
      {
        assignment: makeAssignment(
          'riverside_canal_village',
          'coastal_azure',
          makeGenome({ fenceStyle: 'white_picket' })
        ),
        urbanPondOverride: 'none',
        fishingOverride: 'allow'
      }
    ],
    [
      'violet',
      {
        assignment: makeAssignment(
          'lavender_sacred_enclave',
          'botanical_emerald',
          makeGenome({ gardenFocus: 'pond_sanctuary', fenceStyle: 'wood_rail' })
        ),
        pinnedLandmarks: ['tower'],
        fishingOverride: 'allow'
      }
    ],
    [
      'ruins_of_alph',
      {
        assignment: makeAssignment(
          'verdanturf_fork_hamlet',
          'slate_granite',
          makeGenome({
            floorStyle: 'full_stone_metropolis',
            gardenFocus: 'fountain_plaza',
            fenceStyle: 'white_picket'
          })
        ),
        urbanPondOverride: 'none',
        fishingOverride: 'allow'
      }
    ],
    [
      'azalea',
      {
        assignment: makeAssignment(
          'verdanturf_fork_hamlet',
          'botanical_emerald',
          makeGenome({ gardenFocus: 'enclosed_house_yards', fenceStyle: 'wood_rail' })
        ),
        urbanPondOverride: 'none',
        fishingOverride: 'deny',
        buildingGates: {
          gym: {
            mode: 'all',
            conditions: [{ kind: 'story_flag', flagId: 'pozo_slowpoke_libre' }],
            blockMessage:
              'Un recluta del Team Rocket bloquea el Gimnasio de Pueblo Azalea. Libera primero el Pozo Slowpoke.'
          }
        }
      }
    ],
    [
      'goldenrod',
      {
        assignment: makeAssignment(
          'goldenrod_commercial_boulevard',
          'terracotta_warm',
          makeGenome({
            floorStyle: 'full_stone_metropolis',
            perimeterFrame: 'walled_perimeter',
            perimeterWallStyle: 'urban_railing',
            gardenFocus: 'fountain_plaza',
            fenceStyle: 'white_picket'
          })
        ),
        pinnedLandmarks: ['corp_tower', 'dept_store', 'game_corner', 'bike_shop'],
        urbanPondOverride: 'none',
        fishingOverride: 'deny',
        buildingGates: {
          corp_tower: {
            mode: 'all',
            conditions: [{ kind: 'story_flag', flagId: 'lago_furia_liberado' }],
            blockMessage:
              'El Team Rocket ha tomado la Torre Radio de Ciudad Trigal tras el incidente del Lago de la Furia.'
          }
        }
      }
    ],
    [
      'ecruteak',
      {
        assignment: makeAssignment(
          'lavender_sacred_enclave',
          'twilight_lavender',
          makeGenome({ gardenFocus: 'fountain_plaza', fenceStyle: 'wood_rail' })
        ),
        // Both iconic Ecruteak towers: Torre Quemada + Torre Campana/Hojalata
        pinnedLandmarks: ['tower', 'tower'],
        fishingOverride: 'allow'
      }
    ],
    [
      'olivine',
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
        portVariant: 'lighthouse_harbor',
        urbanPondOverride: 'none',
        fishingOverride: 'allow',
        buildingGates: {
          gym: {
            mode: 'all',
            conditions: [{ kind: 'story_flag', flagId: 'faro_olivo_curado' }],
            blockMessage:
              'Yasmina está cuidando a Amphy en el Faro de Ciudad Olivo. Consigue la Poción Secreta en Orquídea para abrir el gimnasio.'
          }
        }
      }
    ],
    [
      'cianwood',
      {
        assignment: makeAssignment(
          'cerulean_stepped_circuit',
          'coastal_azure',
          makeGenome({
            floorStyle: 'coastal_sand_plaza',
            gardenFocus: 'enclosed_house_yards',
            fenceStyle: 'wood_rail'
          })
        ),
        urbanPondOverride: 'none',
        fishingOverride: 'allow'
      }
    ],
    [
      'mahogany',
      {
        assignment: makeAssignment(
          'verdanturf_fork_hamlet',
          'terracotta_warm',
          makeGenome({ gardenFocus: 'enclosed_house_yards', fenceStyle: 'wood_rail' })
        ),
        urbanPondOverride: 'none',
        fishingOverride: 'deny',
        buildingGates: {
          gym: {
            mode: 'all',
            conditions: [{ kind: 'story_flag', flagId: 'lago_furia_liberado' }],
            blockMessage:
              'Un anciano impide entrar al Gimnasio de Pueblo Caoba hasta resolver el incidente del Lago de la Furia.'
          }
        }
      }
    ],
    [
      'lake_of_rage',
      {
        assignment: makeAssignment(
          'verdanturf_fork_hamlet',
          'coastal_azure',
          makeGenome({ gardenFocus: 'enclosed_house_yards', fenceStyle: 'wood_rail' })
        ),
        omitPokeMart: true,
        strictCanonicalRoster: true,
        urbanPondOverride: 'none',
        fishingOverride: 'allow'
      }
    ],
    [
      'blackthorn',
      {
        assignment: makeAssignment(
          'pewter_elevated_terrace',
          'slate_granite',
          makeGenome({ gardenFocus: 'fountain_plaza', fenceStyle: 'white_picket' }),
          { box: { x: 338, y: 98, w: 20, h: 9 }, stairX: 348, terraceStreetY: 104 }
        ),
        fishingOverride: 'allow'
      }
    ],
    [
      'indigo_plateau',
      {
        assignment: makeAssignment(
          'saffron_monument_hub',
          'slate_granite',
          makeGenome({
            floorStyle: 'classic_lawn',
            perimeterFrame: 'open_natural',
            gardenFocus: 'gated_pokemon_park',
            fenceStyle: 'white_picket'
          })
        ),
        urbanPondOverride: 'none',
        fishingOverride: 'deny'
      }
    ],
    [
      'mt_silver',
      {
        assignment: makeAssignment(
          'verdanturf_fork_hamlet',
          'slate_granite',
          makeGenome({
            floorStyle: 'classic_lawn',
            perimeterFrame: 'open_natural',
            gardenFocus: 'gated_pokemon_park',
            fenceStyle: 'white_picket'
          })
        ),
        omitPokeMart: true,
        strictCanonicalRoster: true,
        urbanPondOverride: 'none',
        fishingOverride: 'allow'
      }
    ]
  ]);
}

function buildJohtoGates(): readonly RouteGateSpec[] {
  return [
    {
      id: 'gate_ilex_east',
      name: 'Caseta Bosque Encinar (Este)',
      x: 154,
      y: 324,
      width: 8,
      height: 5,
      facing: 'east'
    },
    {
      id: 'gate_ilex_north',
      name: 'Caseta Bosque Encinar (Norte)',
      x: 124,
      y: 282,
      width: 6,
      height: 7,
      facing: 'south'
    },
    {
      id: 'gate_park_south',
      name: 'Caseta Parque Nacional (Sur)',
      x: 124,
      y: 192,
      width: 6,
      height: 7,
      facing: 'south'
    },
    {
      id: 'gate_park_east',
      name: 'Caseta Parque Nacional (Este)',
      x: 146,
      y: 174,
      width: 8,
      height: 5,
      facing: 'east'
    },
    {
      id: 'gate_rage_south',
      name: 'Caseta Ruta 43 (Lago de la Furia)',
      x: 266,
      y: 74,
      width: 6,
      height: 7,
      facing: 'south'
    },
    {
      id: 'gate_r46_r29',
      name: 'Caseta Ruta 46 · Ruta 29',
      x: 280,
      y: 264,
      width: 6,
      height: 7,
      facing: 'south'
    }
  ];
}

function buildJohtoJunctions(): readonly RouteJunctionSpec[] {
  return [
    {
      id: 'junction_r29_r46',
      name: 'Cruce Rutas 29–46 (Caseta Montaña)',
      x: 283,
      y: 284
    },
    {
      id: 'junction_r30_r31',
      name: 'Cruce Rutas 30–31 (Cueva Oscura)',
      x: 264,
      y: 176
    },
    {
      id: 'junction_r36_r37',
      name: 'Cruce Rutas 36–37 (Sudowoodo · Ruinas Alfa)',
      x: 184,
      y: 176
    },
    {
      id: 'junction_r38_r39',
      name: 'Cruce Rutas 38–39 (Granja Mu-Mu)',
      x: 92,
      y: 108
    },
    {
      id: 'junction_r40_r41',
      name: 'Cruce Rutas 40–41 (Islas Remolino)',
      x: 64,
      y: 196
    },
    {
      id: 'junction_r45_r46',
      name: 'Cruce Rutas 45–46 (Cueva Oscura Este)',
      x: 320,
      y: 200
    },
    {
      id: 'junction_r26_r28',
      name: 'Cruce Rutas 26–27–28 (Recepción Liga)',
      x: 374,
      y: 252
    }
  ];
}

function buildJohtoMassifs(): readonly MountainMassifSpec[] {
  return [
    {
      // Indigo Plateau (Pokémon League) elevated highland sanctuary
      box: { x: 350, y: 140, w: 36, h: 32 },
      stairX: 368,
      isLeaguePlateau: true
    },
    {
      // Mt. Silver iconic endgame highland peak
      box: { x: 332, y: 196, w: 32, h: 30 },
      stairX: 348,
      isLeaguePlateau: true
    },
    {
      // Union Cave massif between Route 32 and Route 33
      box: { x: 204, y: 294, w: 30, h: 24 },
      stairX: 218,
      isLeaguePlateau: false,
      massifArchetype: 'west_spur',
      tunnel: {
        pairId: 'union_cave',
        entry: {
          x: 226,
          y: 317,
          cityId: 'violet',
          label: 'Cueva Unión (Norte)'
        },
        exit: {
          x: 210,
          y: 317,
          cityId: 'azalea',
          label: 'Cueva Unión (Sur)'
        },
        dividerMinX: 216,
        dividerMaxX: 220
      }
    },
    {
      // Slowpoke Well rocky mound directly north of Azalea Town
      box: { x: 184, y: 296, w: 14, h: 12 },
      stairX: 190,
      isLeaguePlateau: false,
      massifArchetype: 'west_spur',
      caveId: 'slowpoke_well',
      caveName: 'Pozo Slowpoke',
      caveX: 190,
      omitStairs: true
    },
    {
      // Mt. Mortar massif between Ecruteak and Mahogany
      box: { x: 210, y: 74, w: 38, h: 28 },
      stairX: 228,
      isLeaguePlateau: false,
      massifArchetype: 'crescent_amphitheater',
      tunnel: {
        pairId: 'mt_mortar',
        entry: {
          x: 218,
          y: 101,
          cityId: 'ecruteak',
          label: 'Monte Mortero (Oeste)'
        },
        exit: {
          x: 240,
          y: 101,
          cityId: 'mahogany',
          label: 'Monte Mortero (Este)'
        },
        dividerMinX: 226,
        dividerMaxX: 232
      }
    },
    {
      // Ice Path massif between Mahogany and Blackthorn
      box: { x: 290, y: 68, w: 34, h: 28 },
      stairX: 306,
      isLeaguePlateau: false,
      massifArchetype: 'east_spur',
      tunnel: {
        pairId: 'ice_path',
        entry: {
          x: 298,
          y: 95,
          cityId: 'mahogany',
          label: 'Ruta Helada (Oeste)'
        },
        exit: {
          x: 316,
          y: 95,
          cityId: 'blackthorn',
          label: 'Ruta Helada (Este)'
        },
        dividerMinX: 305,
        dividerMaxX: 309
      }
    },
    {
      // Dragon's Den (Guarida Dragón) sacred cave directly north of Blackthorn City (clear of terrace)
      box: { x: 328, y: 66, w: 18, h: 16 },
      stairX: 336,
      isLeaguePlateau: false,
      massifArchetype: 'east_spur',
      caveId: 'dragons_den',
      caveName: 'Guarida Dragón',
      caveX: 336,
      omitStairs: true
    },
    {
      // Dark Cave dual-portal tunnel massif connecting Route 31 (West) ↔ Route 45/46 (East)
      box: { x: 280, y: 158, w: 28, h: 24 },
      stairX: 294,
      isLeaguePlateau: false,
      massifArchetype: 'diagonal_ridge',
      tunnel: {
        pairId: 'dark_cave',
        entry: {
          x: 288,
          y: 181,
          cityId: 'violet',
          label: 'Cueva Oscura (Oeste · Ruta 31)'
        },
        exit: {
          x: 302,
          y: 181,
          cityId: 'blackthorn',
          label: 'Cueva Oscura (Este · Ruta 45)'
        },
        dividerMinX: 294,
        dividerMaxX: 297
      }
    },
    {
      // Tohjo Falls dual-portal waterfall cave on Route 27 between New Bark Strait and Kanto border
      box: { x: 340, y: 258, w: 24, h: 18 },
      stairX: 352,
      isLeaguePlateau: false,
      massifArchetype: 'east_spur',
      tunnel: {
        pairId: 'tohjo_falls',
        entry: {
          x: 346,
          y: 275,
          cityId: 'newbark',
          label: 'Cataratas Tohjo (Oeste)'
        },
        exit: {
          x: 358,
          y: 275,
          cityId: 'indigo_plateau',
          label: 'Cataratas Tohjo (Este)'
        },
        dividerMinX: 351,
        dividerMaxX: 353
      }
    },
    {
      // Whirl Islands (Islas Remolino) rocky cave islet on Sea Route 41
      box: { x: 72, y: 204, w: 12, h: 10 },
      stairX: 78,
      isLeaguePlateau: false,
      massifArchetype: 'west_spur',
      caveId: 'whirl_islands',
      caveName: 'Islas Remolino',
      caveX: 78,
      omitStairs: true
    }
  ];
}

function buildJohtoRoutes(): {
  readonly routes: readonly RouteParcelBlueprint[];
  readonly names: ReadonlyMap<DisplayText, DisplayText>;
} {
  const { names, register: reg } = createCanonicalRouteRegistrar(JOHTO_SEED);

  const routes: RouteParcelBlueprint[] = [
    reg(
      {
        id: 'johto_r29',
        fromId: 'newbark',
        toId: 'junction_r29_r46',
        routeNumber: 29,
        personality: 'cascading_ledges',
        segments: [{ x: 283, y: 274, w: 17, h: 18 }],
        pathWaypoints: [
          { x: 300, y: 284 },
          { x: 283, y: 284 }
        ]
      },
      'Ruta 29 · Sendero Primavera',
      { isStarterAdj: true }
    ),
    reg(
      {
        id: 'johto_r29_west',
        fromId: 'junction_r29_r46',
        toId: 'cherrygrove',
        routeNumber: 29,
        personality: 'cascading_ledges',
        segments: [{ x: 258, y: 274, w: 25, h: 18 }],
        pathWaypoints: [
          { x: 283, y: 284 },
          { x: 258, y: 284 }
        ]
      },
      'Ruta 29 (Oeste) · Camino a Cerezo',
      { isStarterAdj: true }
    ),
    reg(
      {
        id: 'johto_r30',
        fromId: 'cherrygrove',
        toId: 'junction_r30_r31',
        routeNumber: 30,
        personality: 'classic_meadow',
        fishingOverride: 'allow',
        segments: [
          { x: 244, y: 206, w: 18, h: 68 },
          { x: 254, y: 170, w: 18, h: 48 }
        ],
        pathWaypoints: [
          { x: 250, y: 274 },
          { x: 250, y: 212 },
          { x: 264, y: 212 },
          { x: 264, y: 176 }
        ]
      },
      'Ruta 30 · Casa del Sr. Pokémon'
    ),
    reg(
      {
        id: 'johto_r31',
        fromId: 'junction_r30_r31',
        toId: 'violet',
        routeNumber: 31,
        personality: 'classic_meadow',
        fishingOverride: 'allow',
        segments: [{ x: 242, y: 168, w: 24, h: 18 }],
        pathWaypoints: [
          { x: 264, y: 176 },
          { x: 242, y: 176 }
        ]
      },
      'Ruta 31 · Camino a Malva'
    ),
    reg(
      {
        id: 'johto_r31_dark_cave',
        fromId: 'junction_r30_r31',
        toId: 'dark_cave_entry',
        routeNumber: 31,
        personality: 'mountain_pass',
        segments: [{ x: 264, y: 176, w: 30, h: 18 }],
        pathWaypoints: [
          { x: 264, y: 176 },
          { x: 264, y: 188 },
          { x: 288, y: 188 },
          { x: 288, y: 183 }
        ]
      },
      'Ruta 31 (Este) · Cueva Oscura'
    ),
    reg(
      {
        id: 'johto_r32',
        fromId: 'violet',
        toId: 'union_cave_entry',
        routeNumber: 32,
        personality: 'coastal_breeze',
        fishingOverride: 'allow',
        segments: [
          { x: 216, y: 190, w: 18, h: 104 },
          { x: 222, y: 294, w: 18, h: 4 },
          { x: 234, y: 294, w: 6, h: 32 },
          { x: 220, y: 318, w: 20, h: 14 }
        ],
        pathWaypoints: [
          { x: 224, y: 190 },
          { x: 224, y: 295 },
          { x: 236, y: 295 },
          { x: 236, y: 324 },
          { x: 226, y: 324 },
          { x: 226, y: 319 }
        ]
      },
      'Ruta 32 · Calzada Sur'
    ),
    reg(
      {
        id: 'johto_r32_ruins_link',
        fromId: 'ruins_of_alph',
        toId: 'violet',
        routeNumber: 32,
        personality: 'classic_meadow',
        segments: [{ x: 196, y: 198, w: 20, h: 16 }],
        pathWaypoints: [
          { x: 196, y: 206 },
          { x: 224, y: 206 },
          { x: 224, y: 190 }
        ]
      },
      'Acceso Ruinas Alfa (Ruta 32)'
    ),
    reg(
      {
        id: 'johto_r33',
        fromId: 'azalea',
        toId: 'union_cave_exit',
        routeNumber: 33,
        personality: 'mountain_pass',
        segments: [{ x: 200, y: 318, w: 18, h: 16 }],
        pathWaypoints: [
          { x: 200, y: 326 },
          { x: 210, y: 326 },
          { x: 210, y: 319 }
        ]
      },
      'Ruta 33 · Lluvia de Azalea'
    ),
    reg(
      {
        id: 'johto_slowpoke_well_link',
        fromId: 'azalea',
        toId: 'slowpoke_well',
        routeNumber: 33,
        personality: 'classic_meadow',
        segments: [{ x: 184, y: 308, w: 14, h: 8 }],
        pathWaypoints: [
          { x: 190, y: 316 },
          { x: 190, y: 309 }
        ]
      },
      'Acceso Pozo Slowpoke'
    ),
    reg(
      {
        id: 'johto_azalea_ilex_link',
        fromId: 'azalea',
        toId: 'gate_ilex_east',
        routeNumber: 34,
        personality: 'classic_meadow',
        segments: [{ x: 162, y: 320, w: 12, h: 14 }],
        pathWaypoints: [
          { x: 174, y: 326 },
          { x: 162, y: 326 }
        ]
      },
      'Acceso Bosque Encinar'
    ),
    reg(
      {
        id: 'johto_ilex_forest',
        fromId: 'gate_ilex_east',
        toId: 'gate_ilex_north',
        routeNumber: 34,
        personality: 'forest_fork',
        fishingOverride: 'allow',
        gate: {
          mode: 'all',
          conditions: [
            { kind: 'hm', hmId: 'Corte' },
            { kind: 'min_badges', count: 2 }
          ],
          blockMessage:
            'Un arbusto bloquea el Bosque Encinar. Necesitas MO01 Corte y al menos 2 medallas.'
        },
        segments: [{ x: 112, y: 288, w: 42, h: 48 }],
        pathWaypoints: [
          { x: 154, y: 326 },
          { x: 126, y: 326 },
          { x: 126, y: 288 }
        ]
      },
      'Bosque Encinar'
    ),
    reg(
      {
        id: 'johto_r34',
        fromId: 'gate_ilex_north',
        toId: 'goldenrod',
        routeNumber: 34,
        personality: 'coastal_breeze',
        fishingOverride: 'allow',
        segments: [{ x: 118, y: 254, w: 18, h: 28 }],
        pathWaypoints: [
          { x: 126, y: 282 },
          { x: 126, y: 254 }
        ]
      },
      'Ruta 34 · Guardería Johto'
    ),
    reg(
      {
        id: 'johto_r35',
        fromId: 'goldenrod',
        toId: 'gate_park_south',
        routeNumber: 35,
        personality: 'classic_meadow',
        fishingOverride: 'allow',
        segments: [{ x: 118, y: 198, w: 18, h: 24 }],
        pathWaypoints: [
          { x: 126, y: 222 },
          { x: 126, y: 198 }
        ]
      },
      'Ruta 35 · Camino al Parque'
    ),
    reg(
      {
        id: 'johto_national_park',
        fromId: 'gate_park_south',
        toId: 'gate_park_east',
        routeNumber: 35,
        personality: 'flower_gardens',
        segments: [{ x: 114, y: 162, w: 32, h: 30 }],
        pathWaypoints: [
          { x: 126, y: 192 },
          { x: 126, y: 176 },
          { x: 146, y: 176 }
        ]
      },
      'Parque Nacional'
    ),
    reg(
      {
        id: 'johto_r36_west',
        fromId: 'gate_park_east',
        toId: 'junction_r36_r37',
        routeNumber: 36,
        personality: 'classic_meadow',
        gate: {
          mode: 'any',
          conditions: [
            { kind: 'item', itemId: 'regadera' },
            { kind: 'story_flag', flagId: 'sudowoodo_despejado' }
          ],
          blockMessage:
            'Un árbol extraño (Sudowoodo) bloquea la Ruta 36. Necesitas la Regadera Squirtle.'
        },
        segments: [{ x: 154, y: 168, w: 30, h: 18 }],
        pathWaypoints: [
          { x: 154, y: 176 },
          { x: 184, y: 176 }
        ]
      },
      'Ruta 36 (Oeste) · Parque Nacional'
    ),
    reg(
      {
        id: 'johto_r36',
        fromId: 'junction_r36_r37',
        toId: 'violet',
        routeNumber: 36,
        personality: 'classic_meadow',
        segments: [{ x: 184, y: 168, w: 26, h: 18 }],
        pathWaypoints: [
          { x: 184, y: 176 },
          { x: 210, y: 176 }
        ]
      },
      'Ruta 36 · Cruce Sudowoodo'
    ),
    reg(
      {
        id: 'johto_r36_ruins_link',
        fromId: 'ruins_of_alph',
        toId: 'junction_r36_r37',
        routeNumber: 36,
        personality: 'classic_meadow',
        segments: [{ x: 176, y: 182, w: 16, h: 14 }],
        pathWaypoints: [
          { x: 184, y: 196 },
          { x: 184, y: 176 }
        ]
      },
      'Acceso Norte Ruinas Alfa (Ruta 36)'
    ),
    reg(
      {
        id: 'johto_r37',
        fromId: 'junction_r36_r37',
        toId: 'ecruteak',
        routeNumber: 37,
        personality: 'flower_gardens',
        gate: {
          mode: 'any',
          conditions: [
            { kind: 'item', itemId: 'regadera' },
            { kind: 'story_flag', flagId: 'sudowoodo_despejado' }
          ],
          blockMessage:
            'Un árbol extraño (Sudowoodo) bloquea el paso hacia Ciudad Iris. Necesitas la Regadera Squirtle.'
        },
        segments: [{ x: 176, y: 122, w: 18, h: 46 }],
        pathWaypoints: [
          { x: 184, y: 176 },
          { x: 184, y: 122 }
        ]
      },
      'Ruta 37 · Bosque de Bonguris'
    ),
    reg(
      {
        id: 'johto_r38',
        fromId: 'ecruteak',
        toId: 'junction_r38_r39',
        routeNumber: 38,
        personality: 'classic_meadow',
        segments: [{ x: 92, y: 100, w: 76, h: 18 }],
        pathWaypoints: [
          { x: 168, y: 108 },
          { x: 92, y: 108 }
        ]
      },
      'Ruta 38 · Pradera de Iris'
    ),
    reg(
      {
        id: 'johto_r39',
        fromId: 'junction_r38_r39',
        toId: 'olivine',
        routeNumber: 39,
        personality: 'flower_gardens',
        segments: [{ x: 84, y: 108, w: 18, h: 24 }],
        pathWaypoints: [
          { x: 92, y: 108 },
          { x: 92, y: 132 }
        ]
      },
      'Ruta 39 · Granja Mu-Mu'
    ),
    reg(
      {
        id: 'johto_r42_w',
        fromId: 'ecruteak',
        toId: 'mt_mortar_entry',
        routeNumber: 42,
        personality: 'river_crossing',
        fishingOverride: 'allow',
        gate: {
          mode: 'all',
          conditions: [{ kind: 'hm', hmId: 'Surf' }],
          blockMessage: 'El lago de la Ruta 42 bloquea el paso. Necesitas MO03 Surf para cruzarlo.'
        },
        segments: [{ x: 202, y: 102, w: 22, h: 16 }],
        pathWaypoints: [
          { x: 202, y: 108 },
          { x: 218, y: 108 },
          { x: 218, y: 103 }
        ]
      },
      'Ruta 42 (Oeste) · Monte Mortero'
    ),
    reg(
      {
        id: 'johto_r42_e',
        fromId: 'mahogany',
        toId: 'mt_mortar_exit',
        routeNumber: 42,
        personality: 'mountain_pass',
        fishingOverride: 'allow',
        gate: {
          mode: 'all',
          conditions: [{ kind: 'hm', hmId: 'Surf' }],
          blockMessage: 'El lago de la Ruta 42 bloquea el paso. Necesitas MO03 Surf para cruzarlo.'
        },
        segments: [{ x: 234, y: 102, w: 22, h: 16 }],
        pathWaypoints: [
          { x: 256, y: 106 },
          { x: 240, y: 106 },
          { x: 240, y: 103 }
        ]
      },
      'Ruta 42 (Este) · Caoba'
    ),
    reg(
      {
        id: 'johto_r43_south',
        fromId: 'mahogany',
        toId: 'gate_rage_south',
        routeNumber: 43,
        personality: 'forest_fork',
        fishingOverride: 'allow',
        segments: [{ x: 260, y: 80, w: 18, h: 16 }],
        pathWaypoints: [
          { x: 268, y: 96 },
          { x: 268, y: 80 }
        ]
      },
      'Ruta 43 (Sur)'
    ),
    reg(
      {
        id: 'johto_r43_north',
        fromId: 'gate_rage_south',
        toId: 'lake_of_rage',
        routeNumber: 43,
        personality: 'forest_fork',
        fishingOverride: 'allow',
        segments: [{ x: 260, y: 60, w: 18, h: 14 }],
        pathWaypoints: [
          { x: 268, y: 74 },
          { x: 268, y: 60 }
        ]
      },
      'Ruta 43 · Acceso Lago de la Furia'
    ),
    reg(
      {
        id: 'johto_r44_w',
        fromId: 'mahogany',
        toId: 'ice_path_entry',
        routeNumber: 44,
        personality: 'mountain_pass',
        fishingOverride: 'allow',
        gate: {
          mode: 'all',
          conditions: [
            { kind: 'min_badges', count: 7 },
            { kind: 'story_flag', flagId: 'torre_radio_liberada' }
          ],
          blockMessage:
            'Un vendedor de Caramelo Furia bloquea la Ruta 44. Libera la Torre Radio y consigue 7 medallas.'
        },
        segments: [{ x: 282, y: 96, w: 22, h: 20 }],
        pathWaypoints: [
          { x: 282, y: 106 },
          { x: 298, y: 106 },
          { x: 298, y: 97 }
        ]
      },
      'Ruta 44 · Sendero Helado'
    ),
    reg(
      {
        id: 'johto_r44_e',
        fromId: 'blackthorn',
        toId: 'ice_path_exit',
        routeNumber: 44,
        personality: 'mountain_pass',
        gate: {
          mode: 'all',
          conditions: [{ kind: 'hm', hmId: 'Fuerza' }],
          blockMessage: 'Las rocas de la Ruta Helada bloquean el paso. Necesitas MO04 Fuerza.'
        },
        segments: [{ x: 310, y: 96, w: 22, h: 20 }],
        pathWaypoints: [
          { x: 332, y: 108 },
          { x: 316, y: 108 },
          { x: 316, y: 97 }
        ]
      },
      'Salida Ruta Helada · Endrino'
    ),
    reg(
      {
        id: 'johto_dragons_den_link',
        fromId: 'blackthorn',
        toId: 'dragons_den',
        routeNumber: 44,
        personality: 'river_crossing',
        gate: {
          mode: 'all',
          conditions: [
            { kind: 'hm', hmId: 'Surf' },
            { kind: 'hm', hmId: 'Torbellino' },
            { kind: 'min_badges', count: 7 }
          ],
          blockMessage: 'La Guarida Dragón exige MO03 Surf, MO06 Torbellino y al menos 7 medallas.'
        },
        segments: [{ x: 330, y: 82, w: 14, h: 14 }],
        pathWaypoints: [
          { x: 336, y: 96 },
          { x: 336, y: 83 }
        ]
      },
      'Acceso Guarida Dragón'
    ),
    reg(
      {
        id: 'johto_r45',
        fromId: 'blackthorn',
        toId: 'junction_r45_r46',
        routeNumber: 45,
        personality: 'cascading_ledges',
        fishingOverride: 'allow',
        segments: [
          { x: 312, y: 122, w: 44, h: 14 },
          { x: 312, y: 136, w: 16, h: 70 }
        ],
        pathWaypoints: [
          { x: 348, y: 122 },
          { x: 348, y: 128 },
          { x: 320, y: 128 },
          { x: 320, y: 200 }
        ]
      },
      'Ruta 45 · Descenso de Endrino'
    ),
    reg(
      {
        id: 'johto_dark_cave_r45_link',
        fromId: 'dark_cave_exit',
        toId: 'junction_r45_r46',
        routeNumber: 45,
        personality: 'mountain_pass',
        segments: [{ x: 298, y: 182, w: 24, h: 24 }],
        pathWaypoints: [
          { x: 302, y: 183 },
          { x: 302, y: 200 },
          { x: 320, y: 200 }
        ]
      },
      'Acceso Cueva Oscura (Ruta 45)'
    ),
    reg(
      {
        id: 'johto_r46',
        fromId: 'junction_r45_r46',
        toId: 'gate_r46_r29',
        routeNumber: 46,
        personality: 'cascading_ledges',
        segments: [
          { x: 312, y: 200, w: 16, h: 56 },
          { x: 276, y: 244, w: 52, h: 20 }
        ],
        pathWaypoints: [
          { x: 320, y: 200 },
          { x: 320, y: 252 },
          { x: 283, y: 252 },
          { x: 283, y: 264 }
        ]
      },
      'Ruta 46 · Paso de Montaña'
    ),
    reg(
      {
        id: 'johto_r46_gate_link',
        fromId: 'gate_r46_r29',
        toId: 'junction_r29_r46',
        routeNumber: 46,
        personality: 'classic_meadow',
        segments: [{ x: 276, y: 271, w: 14, h: 14 }],
        pathWaypoints: [
          { x: 283, y: 271 },
          { x: 283, y: 284 }
        ]
      },
      'Acceso Sur Ruta 46'
    ),
    reg(
      {
        id: 'johto_r27_east',
        fromId: 'tohjo_falls_exit',
        toId: 'junction_r26_r28',
        routeNumber: 27,
        personality: 'coastal_breeze',
        fishingOverride: 'allow',
        gate: {
          mode: 'all',
          conditions: [
            { kind: 'hm', hmId: 'Surf' },
            { kind: 'hm', hmId: 'Cascada' }
          ],
          blockMessage:
            'Las Cataratas Tohjo requieren MO03 Surf y MO07 Cascada para continuar hacia la Liga.'
        },
        segments: [
          { x: 354, y: 276, w: 28, h: 16 },
          { x: 366, y: 252, w: 16, h: 28 }
        ],
        pathWaypoints: [
          { x: 358, y: 277 },
          { x: 358, y: 284 },
          { x: 374, y: 284 },
          { x: 374, y: 252 }
        ]
      },
      'Ruta 27 · Cataratas Tohjo',
      { isLeagueAdj: true }
    ),
    reg(
      {
        id: 'johto_r26',
        fromId: 'junction_r26_r28',
        toId: 'indigo_plateau',
        routeNumber: 26,
        personality: 'mountain_pass',
        fishingOverride: 'allow',
        gate: {
          mode: 'all',
          conditions: [{ kind: 'min_badges', count: 8 }],
          blockMessage:
            'Control de la Liga Pokémon: necesitas las 8 medallas de Johto para acceder a la Meseta Añil.'
        },
        segments: [{ x: 366, y: 172, w: 18, h: 82 }],
        pathWaypoints: [
          { x: 374, y: 252 },
          { x: 374, y: 184 },
          { x: 368, y: 184 },
          { x: 368, y: 172 }
        ]
      },
      'Ruta 26 · Camino a la Meseta Añil',
      { isLeagueAdj: true }
    ),
    reg(
      {
        id: 'johto_r28',
        fromId: 'junction_r26_r28',
        toId: 'mt_silver',
        routeNumber: 28,
        personality: 'mountain_pass',
        fishingOverride: 'allow',
        gate: {
          mode: 'all',
          conditions: [
            { kind: 'min_badges', count: 8 },
            { kind: 'story_flag', flagId: 'campeon_johto' }
          ],
          blockMessage:
            'Solo un Campeón de Johto con las 8 medallas puede cruzar la Ruta 28 hacia el Monte Plateado.'
        },
        segments: [{ x: 340, y: 226, w: 34, h: 28 }],
        pathWaypoints: [
          { x: 374, y: 252 },
          { x: 348, y: 252 },
          { x: 348, y: 226 }
        ]
      },
      'Ruta 28 · Sendero Monte Plateado',
      { isLeagueAdj: true }
    )
  ];

  return { routes, names };
}

function buildJohtoSeaRoutes(): readonly CanonicalSeaRouteSpec[] {
  return [
    {
      id: 'johto_r40_sea',
      name: 'Ruta 40 · Playa Oeste de Olivo',
      routeNumber: 40,
      fromCityId: 'olivine',
      toCityId: 'junction_r40_r41',
      archetype: 'rock_channel_slalom',
      fishingOverride: 'allow',
      gate: {
        mode: 'all',
        conditions: [{ kind: 'hm', hmId: 'Surf' }],
        blockMessage: 'Necesitas MO03 Surf para navegar por la Ruta 40.'
      },
      boxes: [{ x: 54, y: 136, w: 22, h: 66 }],
      guideWaypoints: [
        { x: 75, y: 144 },
        { x: 64, y: 144 },
        { x: 64, y: 196 }
      ]
    },
    {
      id: 'johto_r41_sea',
      name: 'Ruta 41 · Islas Remolino',
      routeNumber: 41,
      fromCityId: 'junction_r40_r41',
      toCityId: 'cianwood',
      archetype: 'stepping_stone_islets',
      fishingOverride: 'allow',
      gate: {
        mode: 'all',
        conditions: [{ kind: 'hm', hmId: 'Surf' }],
        blockMessage: 'Necesitas MO03 Surf para navegar hacia Ciudad Orquídea.'
      },
      boxes: [{ x: 50, y: 196, w: 38, h: 72 }],
      guideWaypoints: [
        { x: 64, y: 196 },
        { x: 64, y: 258 },
        { x: 50, y: 258 }
      ],
      islets: [
        {
          kind: 'islet',
          box: { x: 48, y: 202, w: 10, h: 10 },
          grassCoreBox: { x: 50, y: 204, w: 6, h: 6 },
          silhouetteShape: 'oval_lagoon',
          contentVariant: 'rock_outcrop'
        },
        {
          kind: 'islet',
          box: { x: 48, y: 226, w: 10, h: 10 },
          grassCoreBox: { x: 50, y: 228, w: 6, h: 6 },
          silhouetteShape: 'oval_lagoon',
          contentVariant: 'wild_tall_grass'
        },
        {
          kind: 'islet',
          box: { x: 74, y: 228, w: 10, h: 10 },
          grassCoreBox: { x: 76, y: 230, w: 6, h: 6 },
          silhouetteShape: 'twin_shoal',
          contentVariant: 'rock_outcrop'
        }
      ]
    },
    {
      id: 'johto_whirl_islands_sea',
      name: 'Acceso Islas Remolino (Surf)',
      routeNumber: 41,
      fromCityId: 'junction_r40_r41',
      toCityId: 'whirl_islands',
      archetype: 'stepping_stone_islets',
      fishingOverride: 'allow',
      gate: {
        mode: 'all',
        conditions: [
          { kind: 'hm', hmId: 'Surf' },
          { kind: 'hm', hmId: 'Torbellino' }
        ],
        blockMessage:
          'Los remolinos rodean las Islas Remolino. Necesitas MO03 Surf y MO06 Torbellino.'
      },
      boxes: [{ x: 60, y: 202, w: 22, h: 18 }],
      guideWaypoints: [
        { x: 64, y: 196 },
        { x: 64, y: 215 },
        { x: 78, y: 215 }
      ]
    },
    {
      id: 'johto_r27_surf',
      name: 'Ruta 27 · Estrecho de Tohjo (Surf)',
      routeNumber: 27,
      fromCityId: 'newbark',
      toCityId: 'tohjo_falls_entry',
      archetype: 'rock_channel_slalom',
      fishingOverride: 'allow',
      gate: {
        mode: 'all',
        conditions: [{ kind: 'hm', hmId: 'Surf' }],
        blockMessage: 'Necesitas MO03 Surf para cruzar el Estrecho de Tohjo.'
      },
      boxes: [{ x: 322, y: 276, w: 26, h: 16 }],
      guideWaypoints: [
        { x: 322, y: 284 },
        { x: 346, y: 284 },
        { x: 346, y: 277 }
      ]
    }
  ];
}

function buildJohtoBayCutouts(): readonly BayCutoutSpec[] {
  return [
    // Western Whirl Islands Sea opening south and west around Olivine & Cianwood
    { minX: 0, maxX: 102, minY: 166, maxY: 396 },
    // West beach sea corridor directly west of Olivine City (Sea Route 40 exit)
    { minX: 0, maxX: 74, minY: 132, maxY: 168 },
    // Southern Tohjo Cove south of Cherrygrove & New Bark
    { minX: 224, maxX: 396, minY: 300, maxY: 396 },
    // Tohjo Strait Surf channel separating New Bark Town from Route 27 / Tohjo Falls
    { minX: 325, maxX: 339, minY: 274, maxY: 302 },
    // Northern ocean north of Olivine & Ecruteak
    { minX: 0, maxX: 220, minY: 0, maxY: 78 }
  ];
}

function buildJohtoOceanicIslets(): readonly OceanicIsletSpec[] {
  return [];
}

export function buildJohtoCanonicalSpec(): CanonicalRegionSpec {
  const profile = resolveRegionalClimateProfile(JOHTO_SEED, {
    climateArchetype: 'grand_mosaic',
    oceanWaterPercentage: 0.34,
    mountainPercentage: 0.22,
    lakeCount: 2,
    allowBridges: true
  });
  const cities = buildJohtoCities();
  const { routes, names } = buildJohtoRoutes();

  const blueprint: ParcelRegionBlueprint = {
    width: JOHTO_SIZE,
    height: JOHTO_SIZE,
    seed: JOHTO_SEED,
    archetype: 'classic_ring',
    leagueStyle: 'mountain_plateau',
    mirroredX: false,
    cities,
    routes,
    portDockOrigin: { x: 88, y: 162 },
    portEsplanadeBox: { x: 84, y: 158, w: 14, h: 10 },
    massifs: buildJohtoMassifs(),
    bayCutouts: buildJohtoBayCutouts(),
    routeGates: buildJohtoGates(),
    routeJunctions: buildJohtoJunctions(),
    oceanicIslets: buildJohtoOceanicIslets()
  };

  return {
    meta: JOHTO_META,
    profile,
    blueprint,
    cityOverrides: buildJohtoCityOverrides(),
    routeDisplayNames: names,
    seaRoutes: buildJohtoSeaRoutes(),
    portDisplayName: 'Puerto Olivo (S.S. Aqua)',
    worldPlacement: { offsetX: -400, offsetY: 0 },
    interRegionLinks: [
      {
        id: 'johto_to_kanto_league_border',
        label: 'Frontera Liga Añil (Ruta 27/28)',
        kind: 'route_border',
        fromNodeId: 'indigo_plateau',
        toRegionId: 'kanto',
        toNodeId: 'indigo_plateau',
        bidirectional: true,
        distance: 1,
        arrivalFacing: 'right',
        gate: {
          mode: 'all',
          conditions: [{ kind: 'story_flag', flagId: 'liga_desbloqueada' }]
        }
      },
      {
        id: 'johto_to_kanto_ss_aqua',
        label: 'Ferry S.S. Aqua (Olivo ↔ Carmín)',
        kind: 'ferry',
        fromNodeId: 'port_harbor_dock',
        toRegionId: 'kanto',
        toNodeId: 'vermilion',
        bidirectional: true,
        distance: 1,
        arrivalFacing: 'down',
        gate: {
          mode: 'any',
          conditions: [
            { kind: 'item', itemId: 'ticket_ss_aqua' },
            { kind: 'story_flag', flagId: 'campeon_johto' }
          ]
        }
      },
      {
        id: 'johto_to_kanto_magnet_train',
        label: 'Tren Magneto (Trigal ↔ Azafrán)',
        kind: 'magnet_train',
        fromNodeId: 'goldenrod',
        toRegionId: 'kanto',
        toNodeId: 'saffron',
        bidirectional: true,
        distance: 1,
        arrivalFacing: 'down',
        gate: {
          mode: 'any',
          conditions: [
            { kind: 'story_flag', flagId: 'torre_radio_liberada' },
            { kind: 'story_flag', flagId: 'campeon_johto' }
          ]
        }
      }
    ],
    routeGates: {
      johto_olivine_port_link: {
        mode: 'any',
        conditions: [
          { kind: 'item', itemId: 'ticket_ss_aqua' },
          { kind: 'story_flag', flagId: 'campeon_johto' }
        ],
        blockMessage:
          'El S.S. Aqua en Puerto Olivo requiere el Ticket S.S. Aqua o ser Campeón de Johto.'
      }
    },
    terrainOverrides: {
      strictCanonicalGeography: true,
      explicitRivers: [],
      explicitLakes: [
        // Iconic Lake of Rage directly north of Lake of Rage outpost with central shrine islet
        {
          id: 'johto_lake_of_rage',
          cx: 268,
          cy: 28,
          radius: 12,
          roughness: 0.28,
          centerIslet: { rx: 3.6, ry: 2.8 }
        },
        // Canonical freshwater fishing ponds along Johto routes
        { id: 'johto_r30_pond', cx: 264, cy: 244, radius: 4.5, roughness: 0.24 },
        { id: 'johto_r32_pond', cx: 208, cy: 244, radius: 5, roughness: 0.25 },
        { id: 'johto_ilex_pond', cx: 142, cy: 304, radius: 4.2, roughness: 0.24 },
        { id: 'johto_r42_lake', cx: 228, cy: 124, radius: 5.5, roughness: 0.25 },
        { id: 'johto_r44_pond', cx: 294, cy: 124, radius: 4.5, roughness: 0.24 },
        { id: 'johto_r45_pond', cx: 334, cy: 176, radius: 4.2, roughness: 0.24 }
      ],
      explicitLandFillRects: [
        // Solid Johto mainland core (Ecruteak, Violet, Goldenrod, Mahogany, Cherrygrove, New Bark)
        { x: 108, y: 94, w: 217, h: 200 },
        // Olivine & Route 39 western peninsula (keeping west beach x < 74 and south harbor y >= 166 open to sea)
        { x: 74, y: 94, w: 38, h: 64 },
        // Lake of Rage northern highland rim enclosing the freshwater basin from the northern sea
        { x: 238, y: 12, w: 66, h: 86 },
        // Blackthorn & Dragon's Den northeastern highland
        { x: 324, y: 58, w: 48, h: 144 },
        // Eastern endgame landmass (Indigo Plateau, Mt. Silver, Routes 26-28, Tohjo Falls shore x >= 340)
        { x: 340, y: 134, w: 48, h: 162 },
        // Azalea, Slowpoke Well & Ilex Forest southern peninsula
        { x: 110, y: 280, w: 104, h: 64 }
      ]
    }
  };
}
