/**
 * test_aventura/logic/map/continent/canonicalJohtoBlueprint.ts
 *
 * OFFICIAL 400x400 CANONICAL JOHTO REGION BLUEPRINT (GSC / HGSS PROPORTIONS)
 *
 * Pure declarative SSoT compiled through `compileParcelBoxWorld()`:
 *   - 11 iconic settlements + Mt. Silver highland sanctuary + Olivine Port & Lighthouse
 *   - Integrated exterior Ilex Forest labyrinth, National Park, Ruins of Alph, Lake of Rage
 *     (large northern basin with central shrine islet), and 4 Whirl Islands in Route 41
 *   - All official routes R27/28-R46 including Route 32 coastal boardwalk, Union Cave,
 *     Mt. Mortar, Ice Path, Dark Cave, and Sea Routes R40-41 to Cianwood Island.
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
      gateways: { north: 10, east: 10 }
    },
    {
      id: 'violet',
      name: 'Ciudad Malvalona',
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
      gateways: { west: 10, east: 10 }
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
      box: { x: 76, y: 126, w: 34, h: 26 },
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
      gateways: { east: 12, south: 14 }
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
      surfCoast: 'west',
      progressionIndex: 7,
      tier: 3,
      gateways: { north: 10, east: 10 }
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
      gateways: { west: 12, south: 16 }
    },
    {
      id: 'mt_silver',
      name: 'Monte Plateado',
      box: { x: 342, y: 202, w: 34, h: 20 },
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
        urbanPondOverride: 'none'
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
        urbanPondOverride: 'none'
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
        pinnedLandmarks: ['tower']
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
        urbanPondOverride: 'none'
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
        urbanPondOverride: 'none'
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
        urbanPondOverride: 'none'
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
        pinnedLandmarks: ['tower'],
        urbanPondOverride: 'none'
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
        urbanPondOverride: 'none'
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
        urbanPondOverride: 'none'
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
        urbanPondOverride: 'none'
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
        urbanPondOverride: 'none'
      }
    ],
    [
      'mt_silver',
      {
        assignment: makeAssignment(
          'saffron_monument_hub',
          'slate_granite',
          makeGenome({
            floorStyle: 'classic_lawn',
            perimeterFrame: 'open_natural',
            gardenFocus: 'fountain_plaza',
            fenceStyle: 'white_picket'
          })
        ),
        urbanPondOverride: 'none'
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
    }
  ];
}

function buildJohtoMassifs(): readonly MountainMassifSpec[] {
  return [
    {
      box: { x: 338, y: 194, w: 42, h: 34 },
      stairX: 358,
      isLeaguePlateau: true
    },
    {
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
      box: { x: 290, y: 72, w: 34, h: 28 },
      stairX: 306,
      isLeaguePlateau: false,
      massifArchetype: 'east_spur',
      tunnel: {
        pairId: 'ice_path',
        entry: {
          x: 298,
          y: 99,
          cityId: 'mahogany',
          label: 'Ruta Helada (Oeste)'
        },
        exit: {
          x: 316,
          y: 99,
          cityId: 'blackthorn',
          label: 'Ruta Helada (Este)'
        },
        dividerMinX: 305,
        dividerMaxX: 309
      }
    },
    {
      // Dark Cave ridge east of Route 31
      box: { x: 286, y: 158, w: 28, h: 24 },
      stairX: 304,
      isLeaguePlateau: false,
      massifArchetype: 'diagonal_ridge'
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
        toId: 'cherrygrove',
        routeNumber: 29,
        personality: 'cascading_ledges',
        segments: [{ x: 258, y: 274, w: 42, h: 18 }],
        pathWaypoints: [
          { x: 300, y: 284 },
          { x: 258, y: 284 }
        ]
      },
      'Ruta 29 · Sendero Primavera',
      { isStarterAdj: true }
    ),
    reg(
      {
        id: 'johto_r30_31',
        fromId: 'cherrygrove',
        toId: 'violet',
        routeNumber: 30,
        personality: 'classic_meadow',
        segments: [
          { x: 236, y: 170, w: 18, h: 104 },
          { x: 242, y: 170, w: 44, h: 18 }
        ],
        pathWaypoints: [
          { x: 244, y: 274 },
          { x: 244, y: 176 },
          { x: 242, y: 176 }
        ]
      },
      'Rutas 30–31 · Camino a Malvalona'
    ),
    reg(
      {
        id: 'johto_r32',
        fromId: 'violet',
        toId: 'union_cave_entry',
        routeNumber: 32,
        personality: 'coastal_breeze',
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
      'Acceso Ruinas Alfa'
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
        id: 'johto_r36',
        fromId: 'gate_park_east',
        toId: 'violet',
        routeNumber: 36,
        personality: 'classic_meadow',
        segments: [{ x: 154, y: 168, w: 56, h: 18 }],
        pathWaypoints: [
          { x: 154, y: 176 },
          { x: 210, y: 176 }
        ]
      },
      'Ruta 36 · Cruce Sudowoodo'
    ),
    reg(
      {
        id: 'johto_r37',
        fromId: 'violet',
        toId: 'ecruteak',
        routeNumber: 37,
        personality: 'flower_gardens',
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
        id: 'johto_r38_39',
        fromId: 'ecruteak',
        toId: 'olivine',
        routeNumber: 38,
        personality: 'classic_meadow',
        segments: [
          { x: 110, y: 100, w: 58, h: 18 },
          { x: 110, y: 118, w: 18, h: 28 }
        ],
        pathWaypoints: [
          { x: 168, y: 108 },
          { x: 118, y: 108 },
          { x: 118, y: 138 },
          { x: 110, y: 138 }
        ]
      },
      'Rutas 38–39 · Granja Mu-Mu'
    ),
    reg(
      {
        id: 'johto_r42_w',
        fromId: 'ecruteak',
        toId: 'mt_mortar_entry',
        routeNumber: 42,
        personality: 'river_crossing',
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
        toId: 'mahogany',
        routeNumber: 43,
        personality: 'forest_fork',
        segments: [{ x: 260, y: 54, w: 18, h: 20 }],
        pathWaypoints: [
          { x: 268, y: 74 },
          { x: 268, y: 58 }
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
        segments: [{ x: 282, y: 100, w: 22, h: 16 }],
        pathWaypoints: [
          { x: 282, y: 106 },
          { x: 298, y: 106 },
          { x: 298, y: 101 }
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
        segments: [{ x: 310, y: 100, w: 22, h: 16 }],
        pathWaypoints: [
          { x: 332, y: 108 },
          { x: 316, y: 108 },
          { x: 316, y: 101 }
        ]
      },
      'Salida Ruta Helada · Endrino'
    ),
    reg(
      {
        id: 'johto_r45_46',
        fromId: 'blackthorn',
        toId: 'newbark',
        routeNumber: 45,
        personality: 'cascading_ledges',
        segments: [
          { x: 320, y: 122, w: 18, h: 126 },
          { x: 292, y: 248, w: 46, h: 26 }
        ],
        pathWaypoints: [
          { x: 348, y: 122 },
          { x: 328, y: 122 },
          { x: 328, y: 262 },
          { x: 300, y: 262 },
          { x: 300, y: 274 }
        ]
      },
      'Rutas 45–46 · Descenso Montañoso'
    ),
    reg(
      {
        id: 'johto_r27_28',
        fromId: 'newbark',
        toId: 'mt_silver',
        routeNumber: 27,
        personality: 'mountain_pass',
        segments: [
          { x: 322, y: 274, w: 48, h: 18 },
          { x: 350, y: 228, w: 20, h: 46 }
        ],
        pathWaypoints: [
          { x: 322, y: 284 },
          { x: 358, y: 284 },
          { x: 358, y: 228 }
        ]
      },
      'Rutas 27–28 · Cataratas Tohjo y Monte Plateado',
      { isLeagueAdj: true }
    )
  ];

  return { routes, names };
}

function buildJohtoSeaRoutes(): readonly CanonicalSeaRouteSpec[] {
  return [
    {
      id: 'johto_r40_41_sea',
      name: 'Rutas 40–41 · Islas Remolino',
      routeNumber: 40,
      fromCityId: 'olivine',
      toCityId: 'cianwood',
      archetype: 'stepping_stone_islets',
      boxes: [
        { x: 74, y: 152, w: 24, h: 114 },
        { x: 50, y: 242, w: 48, h: 28 }
      ],
      guideWaypoints: [
        { x: 86, y: 162 },
        { x: 86, y: 256 },
        { x: 50, y: 256 }
      ],
      islets: [
        {
          kind: 'islet',
          box: { x: 60, y: 196, w: 10, h: 10 },
          grassCoreBox: { x: 62, y: 198, w: 6, h: 6 },
          silhouetteShape: 'oval_lagoon',
          contentVariant: 'rock_outcrop'
        },
        {
          kind: 'islet',
          box: { x: 74, y: 212, w: 10, h: 10 },
          grassCoreBox: { x: 76, y: 214, w: 6, h: 6 },
          silhouetteShape: 'crescent_l',
          contentVariant: 'rock_outcrop'
        },
        {
          kind: 'islet',
          box: { x: 60, y: 226, w: 10, h: 10 },
          grassCoreBox: { x: 62, y: 228, w: 6, h: 6 },
          silhouetteShape: 'oval_lagoon',
          contentVariant: 'wild_tall_grass'
        },
        {
          kind: 'islet',
          box: { x: 76, y: 236, w: 10, h: 8 },
          grassCoreBox: { x: 78, y: 238, w: 6, h: 4 },
          silhouetteShape: 'twin_shoal',
          contentVariant: 'rock_outcrop'
        }
      ]
    }
  ];
}

function buildJohtoBayCutouts(): readonly BayCutoutSpec[] {
  return [
    // Western Whirl Islands Sea opening south and west around Olivine & Cianwood
    { minX: 0, maxX: 102, minY: 162, maxY: 396 },
    // Southern Tohjo Cove south of Cherrygrove & New Bark
    { minX: 224, maxX: 396, minY: 300, maxY: 396 },
    // Northern ocean north of Olivine & Ecruteak
    { minX: 0, maxX: 220, minY: 0, maxY: 78 }
  ];
}

function buildJohtoOceanicIslets(): readonly OceanicIsletSpec[] {
  return [
    {
      id: 'johto_whirl_outer_atoll',
      box: { x: 46, y: 312, w: 14, h: 12 },
      sizeTier: 'medium',
      archetype: 'reef_arch',
      subvariant: 'beta',
      silhouetteShape: 'crescent_l',
      sectorCol: 0,
      sectorRow: 4,
      requiresSurfChannel: false
    }
  ];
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
    portDockOrigin: { x: 88, y: 156 },
    portEsplanadeBox: { x: 84, y: 152, w: 14, h: 10 },
    massifs: buildJohtoMassifs(),
    bayCutouts: buildJohtoBayCutouts(),
    routeGates: buildJohtoGates(),
    oceanicIslets: buildJohtoOceanicIslets()
  };

  return {
    meta: JOHTO_META,
    profile,
    blueprint,
    cityOverrides: buildJohtoCityOverrides(),
    routeDisplayNames: names,
    seaRoutes: buildJohtoSeaRoutes(),
    terrainOverrides: {
      strictCanonicalGeography: true,
      explicitRivers: [],
      explicitLakes: [
        // Iconic Lake of Rage north of Mahogany with central sanctuary shrine islet
        {
          id: 'johto_lake_of_rage',
          cx: 268,
          cy: 38,
          radius: 15,
          roughness: 0.3,
          centerIslet: { rx: 4.2, ry: 3.2 }
        }
      ],
      explicitLandFillRects: [
        // Solid Johto mainland core (Ecruteak, Violet, Goldenrod, Mahogany, Blackthorn, Cherrygrove, New Bark)
        { x: 108, y: 94, w: 262, h: 200 },
        // Lake of Rage northern highland rim enclosing the freshwater basin from the northern sea
        { x: 238, y: 16, w: 66, h: 82 },
        // Azalea & Ilex Forest southern peninsula
        { x: 110, y: 280, w: 104, h: 64 }
      ]
    }
  };
}
