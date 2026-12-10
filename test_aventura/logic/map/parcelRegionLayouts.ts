/**
 * test_aventura/logic/map/parcelRegionLayouts.ts
 *
 * MACRO-REGION ARCHETYPE & DYNAMIC PARCEL TOPOLOGY GENERATOR (128x128)
 *
 * Produces genuinely distinct Pokémon regional geographies across seeds by combining:
 *   - 4 Macro-Region Archetypes:
 *       1. 'classic_ring'          (Balanced loop around central forest/river/mountain heart)
 *       2. 'crescent_bay'          (Horseshoe continent wrapping a deep central southern bay)
 *       3. 'twin_valleys'          (Central mountain cordillera splitting west & east valleys)
 *       4. 'peninsula_archipelago' (Northern mainland + TWO Badge 5+ Surf Islands in the southern sea)
 *   - Free Horizontal Mirroring (flips East<->West cleanly while preserving South-facing stairs & ports)
 *   - 3 League Entrance Styles ('mountain_plateau' | 'ceremonial_meadow' | 'coastal_sanctuary')
 *   - 7 Distinct Route Archetypes assigned without adjacent repetition
 *   - 5 Distinct City Street Layouts assigned per settlement
 */

import type { DisplayText } from '@francogp/auditor';

import type { FishingOverrideMode } from '../../types/adventure/continentAdventureTypes.ts';
import type { RouteGateRule } from '../../types/adventure/routeGateTypes.ts';
import type { BridgeStyle, CardinalDirection } from '../../types/map/poiTypes.ts';
import type {
  CaveMassifArchetype,
  OceanicIsletSpec,
  RouteGenome,
  RouteInternalReliefSpec,
  RoutePersonality
} from '../../types/map/routeDesignTypes.ts';
import type { RegionClimateArchetype } from './parcelClimateProfiles.ts';
import type { RectBox } from './parcelOccupancyBoard.ts';
import { type GridWaypoint, pickFrom, snapEven } from './parcelRngUtils.ts';
import { buildRouteGenome } from './parcelRoutePlanning.ts';

export const REGION_MACRO_ARCHETYPES = [
  'classic_ring',
  'crescent_bay',
  'twin_valleys',
  'peninsula_archipelago'
] as const;
export type RegionMacroArchetype = (typeof REGION_MACRO_ARCHETYPES)[number];

export const PARCEL_LEAGUE_STYLES = [
  'mountain_plateau',
  'ceremonial_meadow',
  'coastal_sanctuary'
] as const;
export type ParcelLeagueStyle = (typeof PARCEL_LEAGUE_STYLES)[number];

const CITY_STREET_PATTERNS = [
  'cross',
  't_junction',
  'h_avenue',
  'plaza_ring',
  'stepped_l'
] as const;
export type CityStreetPattern = (typeof CITY_STREET_PATTERNS)[number];

const CITY_PERSONALITIES = [
  'starter',
  'metropolis_square',
  'garden_town',
  'harbor_city',
  'league_sanctuary',
  'surf_island'
] as const;
export type CityPersonality = (typeof CITY_PERSONALITIES)[number];

export interface CityParcelBlueprint {
  readonly id: DisplayText;
  readonly name: DisplayText;
  readonly box: RectBox;
  readonly poiType: 'town' | 'city' | 'pokemon_league';
  readonly personality: CityPersonality;
  readonly streetPattern: CityStreetPattern;
  readonly roadMaterial: 'dirt' | 'paved' | 'stone';
  readonly elevation: number;
  readonly hasGym: boolean;
  readonly hasPort: boolean;
  readonly isSurfOnly: boolean;
  readonly surfCoast?: CardinalDirection;
  readonly progressionIndex: number;
  readonly tier: number;
  readonly gateways: {
    readonly north?: number;
    readonly south?: number;
    readonly east?: number;
    readonly west?: number;
  };
}

const COASTAL_BRIDGE_MORPHOLOGIES = [
  'straight_deck',
  'l_bend',
  'zig_zag_stepped',
  'lavender_fork_t'
] as const;
export type CoastalBridgeMorphology = (typeof COASTAL_BRIDGE_MORPHOLOGIES)[number];

const BRIDGE_DECK_KINDS = ['resting_deck', 'islet_dock'] as const;
export type BridgeDeckKind = (typeof BRIDGE_DECK_KINDS)[number];

export interface BridgeRestingDeckSpec {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly kind: BridgeDeckKind;
  readonly anchorSide: CardinalDirection;
}

export interface CoastalBridgeSpec {
  readonly orientation: 'horizontal' | 'vertical';
  readonly morphology: CoastalBridgeMorphology;
  /** Open coastal strait / bay rectangle carved to ocean water beneath the bridge span & turns. */
  readonly waterBox: RectBox;
  /** Direction toward open outer ocean connecting the bay to the perimeter sea. */
  readonly oceanFlank: CardinalDirection;
  readonly bridgeStyle: BridgeStyle;
  readonly restingDecks?: readonly BridgeRestingDeckSpec[];
  readonly branchBridgeWaypoints?: readonly GridWaypoint[];
}

export interface RouteParcelBlueprint {
  readonly id: DisplayText;
  readonly fromId: DisplayText;
  readonly toId: DisplayText;
  readonly routeNumber: number;
  readonly personality: RoutePersonality;
  readonly segments: readonly RectBox[];
  readonly pathWaypoints: readonly GridWaypoint[];
  readonly branchWaypoints?: readonly GridWaypoint[];
  readonly genome?: RouteGenome;
  readonly internalReliefs?: readonly RouteInternalReliefSpec[];
  readonly riverChannel?: {
    readonly axis: 'vertical' | 'horizontal';
    readonly coord: number;
    readonly spanMin: number;
    readonly spanMax: number;
    readonly bridgeCoord: number;
  };
  readonly coastalBridge?: CoastalBridgeSpec;
  readonly gate?: RouteGateRule;
  readonly fishingOverride?: FishingOverrideMode;
}

export interface TunnelMouthSpec {
  readonly x: number;
  readonly y: number;
  readonly cityId: DisplayText;
  readonly label: DisplayText;
}

export interface MountainTunnelSpec {
  readonly pairId: DisplayText;
  readonly entry: TunnelMouthSpec;
  readonly exit: TunnelMouthSpec;
  /** Southward rock spur column range physically separating the entry and exit foothill trails. */
  readonly dividerMinX: number;
  readonly dividerMaxX: number;
}

export interface MountainMassifSpec {
  readonly box: RectBox;
  readonly stairX: number;
  readonly isLeaguePlateau: boolean;
  readonly tunnel?: MountainTunnelSpec;
  readonly massifArchetype?: CaveMassifArchetype;
  /** Optional explicit POI id & Spanish label for non-tunnel iconic caves (e.g. Cerulean Cave). */
  readonly caveId?: DisplayText;
  readonly caveName?: DisplayText;
  readonly caveX?: number;
  readonly omitStairs?: boolean;
}

export interface BayCutoutSpec {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface RouteGateSpec {
  readonly id: DisplayText;
  readonly name: DisplayText;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly facing: 'south' | 'east';
  readonly flankBox?: RectBox;
}

export interface RouteJunctionSpec {
  readonly id: DisplayText;
  readonly name: DisplayText;
  readonly x: number;
  readonly y: number;
}

export interface ParcelRegionBlueprint {
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  readonly archetype: RegionMacroArchetype;
  readonly leagueStyle: ParcelLeagueStyle;
  readonly mirroredX: boolean;
  readonly cities: readonly CityParcelBlueprint[];
  readonly routes: readonly RouteParcelBlueprint[];
  readonly portDockOrigin: { readonly x: number; readonly y: number };
  readonly portEsplanadeBox: RectBox;
  readonly massifs: readonly MountainMassifSpec[];
  readonly bayCutouts: readonly BayCutoutSpec[];
  readonly routeGates?: readonly RouteGateSpec[];
  readonly routeJunctions?: readonly RouteJunctionSpec[];
  readonly forestLakes?: readonly RectBox[];
  readonly oceanicIslets?: readonly OceanicIsletSpec[];
}

const MULBERRY_ADD = 0x6d2b79f5 as const;
const MULBERRY_SHIFT_A = 15 as const;
const MULBERRY_SHIFT_B = 7 as const;
const MULBERRY_MULT_B = 61 as const;
const MULBERRY_SHIFT_C = 14 as const;
const UINT32_DIVISOR = 4294967296 as const;
const COASTAL_LEAGUE_BAY_EAST_PAD = 6 as const;
const COASTAL_LEAGUE_BAY_MAX_Y = 11 as const;
const CENTRAL_TO_LEAGUE_ROAD_OFFSET_Y = 8 as const;
const LEAGUE_PLATEAU_WIDTH_PAD = 6 as const;

export function createParcelRng(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + MULBERRY_ADD) >>> 0;
    let t = Math.imul(state ^ (state >>> MULBERRY_SHIFT_A), 1 | state);
    t = (t + Math.imul(t ^ (t >>> MULBERRY_SHIFT_B), MULBERRY_MULT_B | t)) ^ t;
    return ((t ^ (t >>> MULBERRY_SHIFT_C)) >>> 0) / UINT32_DIVISOR;
  };
}

function mirrorRectX(box: RectBox, W: number): RectBox {
  return {
    x: snapEven(W - (box.x + box.w)),
    y: box.y,
    w: box.w,
    h: box.h
  };
}

function mirrorBlueprintX(bp: ParcelRegionBlueprint): ParcelRegionBlueprint {
  const W = bp.width;
  const mirrorXPoint = (x: number): number => W - 2 - x;

  const cities = bp.cities.map((c): CityParcelBlueprint => {
    const newBox = mirrorRectX(c.box, W);
    const oldGate = c.gateways;
    const newGateways: { north?: number; south?: number; east?: number; west?: number } = {};
    if (oldGate.north !== undefined) newGateways.north = c.box.w - 2 - oldGate.north;
    if (oldGate.south !== undefined) newGateways.south = c.box.w - 2 - oldGate.south;
    if (oldGate.east !== undefined) newGateways.west = oldGate.east;
    if (oldGate.west !== undefined) newGateways.east = oldGate.west;
    return {
      ...c,
      box: newBox,
      gateways: newGateways
    };
  });

  const routes = bp.routes.map((r): RouteParcelBlueprint => {
    const segments = r.segments.map((s) => mirrorRectX(s, W));
    const pathWaypoints = r.pathWaypoints.map((pt) => ({
      x: mirrorXPoint(pt.x),
      y: pt.y
    }));
    const branchWaypoints = r.branchWaypoints?.map((pt) => ({
      x: mirrorXPoint(pt.x),
      y: pt.y
    }));
    const internalReliefs = r.internalReliefs?.map((rel) => ({
      ...rel,
      box: mirrorRectX(rel.box, W),
      stairX: rel.stairX !== undefined ? mirrorXPoint(rel.stairX) : undefined
    }));
    const riverChannel = r.riverChannel
      ? r.riverChannel.axis === 'vertical'
        ? {
            ...r.riverChannel,
            coord: mirrorXPoint(r.riverChannel.coord)
          }
        : {
            ...r.riverChannel,
            spanMin: W - 1 - r.riverChannel.spanMax,
            spanMax: W - 1 - r.riverChannel.spanMin,
            bridgeCoord: mirrorXPoint(r.riverChannel.bridgeCoord)
          }
      : undefined;
    return {
      ...r,
      segments,
      pathWaypoints,
      branchWaypoints,
      internalReliefs,
      riverChannel
    };
  });

  const portDockOrigin = {
    x: snapEven(W - (bp.portDockOrigin.x + 6)),
    y: bp.portDockOrigin.y
  };
  const portEsplanadeBox = mirrorRectX(bp.portEsplanadeBox, W);

  const massifs = bp.massifs.map((m): MountainMassifSpec => {
    const newBox = mirrorRectX(m.box, W);
    return {
      ...m,
      box: newBox,
      stairX: mirrorXPoint(m.stairX)
    };
  });

  const bayCutouts = bp.bayCutouts.map((b): BayCutoutSpec => ({
    minX: W - 1 - b.maxX,
    maxX: W - 1 - b.minX,
    minY: b.minY,
    maxY: b.maxY
  }));

  return {
    ...bp,
    mirroredX: true,
    cities,
    routes,
    portDockOrigin,
    portEsplanadeBox,
    massifs,
    bayCutouts
  };
}

function pickDistinctRoutePersonalities(
  count: number,
  pool: readonly RoutePersonality[],
  rng: () => number
): RoutePersonality[] {
  const result: RoutePersonality[] = [];
  for (let i = 0; i < count; i++) {
    const candidates = pool.filter((p) => p !== result[i - 1]);
    result.push(pickFrom(candidates.length > 0 ? candidates : pool, rng));
  }
  return result;
}

const HARBOR_PORT_DOCK_OFFSET_X = 8 as const;
const HARBOR_PORT_ESPLANADE_W = 16 as const;
const HARBOR_PORT_ESPLANADE_H = 8 as const;

function createHarborPortEsplanade(harborBox: RectBox): {
  readonly portDockOrigin: { readonly x: number; readonly y: number };
  readonly portEsplanadeBox: RectBox;
} {
  const portDockOrigin = {
    x: harborBox.x + HARBOR_PORT_DOCK_OFFSET_X,
    y: harborBox.y + harborBox.h + 2
  };
  const portEsplanadeBox: RectBox = {
    x: portDockOrigin.x - 4,
    y: harborBox.y + harborBox.h,
    w: HARBOR_PORT_ESPLANADE_W,
    h: HARBOR_PORT_ESPLANADE_H
  };
  return { portDockOrigin, portEsplanadeBox };
}

function buildClassicRingBlueprint(
  W: number,
  H: number,
  seed: number,
  leagueStyle: ParcelLeagueStyle,
  rng: () => number
): ParcelRegionBlueprint {
  const jx = snapEven(Math.round((rng() * 2 - 1) * 2));
  const jy = snapEven(Math.round((rng() * 2 - 1) * 2));

  const starterBox: RectBox = { x: 18 + jx, y: 76 + jy, w: 22, h: 18 };
  const centralBox: RectBox = { x: 18 + jx, y: 40 + jy, w: 26, h: 20 };
  const northBox: RectBox = { x: 20 + jx, y: 16 + jy, w: 22, h: 14 };
  const harborBox: RectBox = { x: 70 + jx, y: 50 + jy, w: 22, h: 16 };
  const leagueBox: RectBox = { x: 70 + jx, y: 16 + jy, w: 22, h: 16 };
  const surfBox: RectBox = { x: 94, y: 94, w: 18, h: 14 };

  const { portDockOrigin, portEsplanadeBox } = createHarborPortEsplanade(harborBox);

  const styles = pickDistinctRoutePersonalities(
    5,
    ['classic_meadow', 'cascading_ledges', 'forest_fork', 'flower_gardens', 'mountain_pass'],
    rng
  );
  const centralPattern = pickFrom<CityStreetPattern>(['cross', 'plaza_ring', 'h_avenue'], rng);
  const northPattern = pickFrom<CityStreetPattern>(['t_junction', 'stepped_l', 'cross'], rng);

  const cities: CityParcelBlueprint[] = [
    {
      id: 'town_starter',
      name: 'Pueblo Inicio',
      box: starterBox,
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
      gateways: { north: 8 }
    },
    {
      id: 'city_central',
      name: 'Ciudad Central',
      box: centralBox,
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: centralPattern,
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 1,
      tier: 2,
      gateways: { north: 8, south: 8, east: 8 }
    },
    {
      id: 'town_north',
      name: 'Pueblo Sierra',
      box: northBox,
      poiType: 'city',
      personality: 'garden_town',
      streetPattern: northPattern,
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 2,
      tier: 3,
      gateways: { south: 6, east: 7 }
    },
    {
      id: 'town_harbor',
      name: 'Ciudad Puerto',
      box: harborBox,
      poiType: 'city',
      personality: 'harbor_city',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: true,
      isSurfOnly: false,
      progressionIndex: 3,
      tier: 4,
      gateways: { west: 6, north: 10, south: 10 }
    },
    {
      id: 'pokemon_league',
      name: 'Liga Pokémon',
      box: leagueBox,
      poiType: 'pokemon_league',
      personality: 'league_sanctuary',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: leagueStyle === 'mountain_plateau' ? 1 : 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 5,
      tier: 6,
      gateways: leagueStyle === 'mountain_plateau' ? { south: 10 } : { south: 10, west: 10 }
    },
    {
      id: 'town_surf_isle',
      name: 'Isla Surf (Medalla 5+)',
      box: surfBox,
      poiType: 'city',
      personality: 'surf_island',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: true,
      progressionIndex: 5,
      tier: 5,
      gateways: { south: 8 }
    }
  ];

  const r1Box: RectBox = {
    x: starterBox.x + 2,
    y: centralBox.y + centralBox.h,
    w: 14,
    h: starterBox.y - (centralBox.y + centralBox.h)
  };
  const r2Box: RectBox = {
    x: centralBox.x + 2,
    y: northBox.y + northBox.h,
    w: 12,
    h: centralBox.y - (northBox.y + northBox.h)
  };
  const r3Box: RectBox = {
    x: centralBox.x + centralBox.w,
    y: centralBox.y + 4,
    w: harborBox.x - (centralBox.x + centralBox.w),
    h: 14
  };
  const r5Box: RectBox = {
    x: leagueBox.x + 4,
    y: leagueBox.y + leagueBox.h,
    w: 14,
    h: harborBox.y - (leagueBox.y + leagueBox.h)
  };

  const r4Segments: RectBox[] =
    leagueStyle === 'mountain_plateau'
      ? [
          { x: northBox.x + northBox.w, y: northBox.y + 2, w: 18, h: 10 },
          { x: northBox.x + northBox.w + 8, y: northBox.y + 12, w: 10, h: 16 },
          {
            x: northBox.x + northBox.w + 18,
            y: leagueBox.y + leagueBox.h,
            w: Math.max(10, r5Box.x - (northBox.x + northBox.w + 18)),
            h: 12
          }
        ]
      : [
          {
            x: northBox.x + northBox.w,
            y: northBox.y + 2,
            w: leagueBox.x - (northBox.x + northBox.w),
            h: 12
          }
        ];

  const riverX = snapEven(centralBox.x + centralBox.w + 12);
  const routes: RouteParcelBlueprint[] = [
    {
      id: 'route_1',
      fromId: 'town_starter',
      toId: 'city_central',
      routeNumber: 1,
      personality: styles[0]!,
      segments: [r1Box],
      pathWaypoints: [
        { x: starterBox.x + 8, y: starterBox.y },
        { x: starterBox.x + 8, y: centralBox.y + centralBox.h + 8 },
        { x: centralBox.x + 8, y: centralBox.y + centralBox.h - 1 }
      ]
    },
    {
      id: 'route_2',
      fromId: 'city_central',
      toId: 'town_north',
      routeNumber: 2,
      personality: styles[1]!,
      segments: [r2Box],
      pathWaypoints: [
        { x: centralBox.x + 8, y: centralBox.y },
        { x: northBox.x + 6, y: northBox.y + northBox.h - 1 }
      ]
    },
    {
      id: 'route_3',
      fromId: 'city_central',
      toId: 'town_harbor',
      routeNumber: 3,
      personality: 'river_crossing',
      segments: [r3Box],
      pathWaypoints: [
        { x: centralBox.x + centralBox.w - 1, y: centralBox.y + 8 },
        { x: harborBox.x - 4, y: centralBox.y + 8 },
        { x: harborBox.x - 4, y: harborBox.y + 6 },
        { x: harborBox.x, y: harborBox.y + 6 }
      ],
      riverChannel: {
        axis: 'vertical',
        coord: riverX,
        spanMin: r3Box.y + 1,
        spanMax: r3Box.y + r3Box.h + 6,
        bridgeCoord: centralBox.y + 8
      }
    },
    {
      id: 'route_4',
      fromId: 'town_north',
      toId: 'pokemon_league',
      routeNumber: 4,
      personality: styles[3]!,
      segments: r4Segments,
      pathWaypoints:
        leagueStyle === 'mountain_plateau'
          ? [
              { x: northBox.x + northBox.w - 1, y: northBox.y + 7 },
              { x: northBox.x + northBox.w + 12, y: northBox.y + 7 },
              { x: northBox.x + northBox.w + 12, y: northBox.y + 23 },
              { x: leagueBox.x + 10, y: northBox.y + 23 }
            ]
          : [
              { x: northBox.x + northBox.w - 1, y: northBox.y + 7 },
              { x: leagueBox.x - 4, y: northBox.y + 7 },
              { x: leagueBox.x - 4, y: leagueBox.y + 10 },
              { x: leagueBox.x, y: leagueBox.y + 10 }
            ]
    },
    {
      id: 'route_5',
      fromId: 'town_harbor',
      toId: 'pokemon_league',
      routeNumber: 5,
      personality: styles[4]!,
      segments: [r5Box],
      pathWaypoints: [
        { x: harborBox.x + 10, y: harborBox.y },
        { x: leagueBox.x + 10, y: leagueBox.y + leagueBox.h - 1 }
      ]
    }
  ];

  const massifs: MountainMassifSpec[] =
    leagueStyle === 'mountain_plateau'
      ? [
          {
            box: {
              x: leagueBox.x - 3,
              y: leagueBox.y - 3,
              w: leagueBox.w + 6,
              h: leagueBox.h + 4
            },
            stairX: leagueBox.x + 10,
            isLeaguePlateau: true
          }
        ]
      : [
          {
            box: { x: 46, y: 70, w: 16, h: 12 },
            stairX: 53,
            isLeaguePlateau: false
          }
        ];

  const bayCutouts: BayCutoutSpec[] = [
    {
      minX: portDockOrigin.x - 8,
      maxX: W - 1,
      minY: portDockOrigin.y + 6,
      maxY: H - 1
    }
  ];
  if (leagueStyle === 'coastal_sanctuary') {
    bayCutouts.push({
      minX: leagueBox.x - 4,
      maxX: leagueBox.x + leagueBox.w + COASTAL_LEAGUE_BAY_EAST_PAD,
      minY: 0,
      maxY: COASTAL_LEAGUE_BAY_MAX_Y
    });
  }

  return {
    width: W,
    height: H,
    seed,
    archetype: 'classic_ring',
    leagueStyle,
    mirroredX: false,
    cities,
    routes,
    portDockOrigin,
    portEsplanadeBox,
    massifs,
    bayCutouts
  };
}

function buildCrescentBayBlueprint(
  W: number,
  H: number,
  seed: number,
  leagueStyle: ParcelLeagueStyle,
  rng: () => number
): ParcelRegionBlueprint {
  // Dramatic horseshoe continent wrapping a deep central southern bay, with Isla Surf floating in the bay!
  const starterBox: RectBox = { x: 16, y: 18, w: 22, h: 18 };
  const harborBox: RectBox = { x: 16, y: 52, w: 22, h: 16 };
  const centralBox: RectBox = { x: 50, y: 16, w: 26, h: 20 };
  const eastBox: RectBox = { x: 84, y: 48, w: 22, h: 16 };
  const leagueBox: RectBox = { x: 84, y: 16, w: 22, h: 16 };
  const surfBox: RectBox = { x: 48, y: 94, w: 18, h: 14 };

  const { portDockOrigin, portEsplanadeBox } = createHarborPortEsplanade(harborBox);

  const styles = pickDistinctRoutePersonalities(
    4,
    ['coastal_breeze', 'forest_fork', 'cascading_ledges', 'flower_gardens', 'mountain_pass'],
    rng
  );

  const cities: CityParcelBlueprint[] = [
    {
      id: 'town_starter',
      name: 'Pueblo Bahía',
      box: starterBox,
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
      gateways: { south: 8, east: 7 }
    },
    {
      id: 'town_harbor',
      name: 'Puerto Poniente',
      box: harborBox,
      poiType: 'city',
      personality: 'harbor_city',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: true,
      isSurfOnly: false,
      progressionIndex: 1,
      tier: 2,
      gateways: { north: 10, south: 10 }
    },
    {
      id: 'city_central',
      name: 'Ciudad Cumbre',
      box: centralBox,
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: pickFrom<CityStreetPattern>(['plaza_ring', 'h_avenue', 'cross'], rng),
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 2,
      tier: 3,
      gateways: { west: 8, south: 12, east: 8 }
    },
    {
      id: 'town_north',
      name: 'Villa Mirador',
      box: eastBox,
      poiType: 'city',
      personality: 'garden_town',
      streetPattern: pickFrom<CityStreetPattern>(['t_junction', 'stepped_l'], rng),
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 3,
      tier: 4,
      gateways: { west: 6, north: 10 }
    },
    {
      id: 'pokemon_league',
      name: 'Liga Pokémon',
      box: leagueBox,
      poiType: 'pokemon_league',
      personality: 'league_sanctuary',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: leagueStyle === 'mountain_plateau' ? 1 : 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 5,
      tier: 6,
      gateways: leagueStyle === 'mountain_plateau' ? { south: 10 } : { south: 10, west: 10 }
    },
    {
      id: 'town_surf_isle',
      name: 'Isla Golfo (Medalla 5+)',
      box: surfBox,
      poiType: 'city',
      personality: 'surf_island',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: true,
      progressionIndex: 5,
      tier: 5,
      gateways: { south: 8 }
    }
  ];

  const r1Box: RectBox = {
    x: starterBox.x + 4,
    y: starterBox.y + starterBox.h,
    w: 12,
    h: harborBox.y - (starterBox.y + starterBox.h)
  };
  const r2Box: RectBox = {
    x: starterBox.x + starterBox.w,
    y: starterBox.y + 2,
    w: centralBox.x - (starterBox.x + starterBox.w),
    h: 12
  };
  const r3SegA: RectBox = {
    x: centralBox.x + 8,
    y: centralBox.y + centralBox.h,
    w: 12,
    h: 22
  };
  const r3SegB: RectBox = {
    x: centralBox.x + 20,
    y: eastBox.y + 2,
    w: eastBox.x - (centralBox.x + 20),
    h: 12
  };
  const r4Box: RectBox = {
    x: leagueBox.x + 4,
    y: leagueBox.y + leagueBox.h,
    w: 14,
    h: eastBox.y - (leagueBox.y + leagueBox.h)
  };

  const routes: RouteParcelBlueprint[] = [
    {
      id: 'route_1',
      fromId: 'town_starter',
      toId: 'town_harbor',
      routeNumber: 1,
      personality: 'coastal_breeze',
      segments: [r1Box],
      pathWaypoints: [
        { x: starterBox.x + 8, y: starterBox.y + starterBox.h - 1 },
        { x: harborBox.x + 10, y: harborBox.y }
      ]
    },
    {
      id: 'route_2',
      fromId: 'town_starter',
      toId: 'city_central',
      routeNumber: 2,
      personality: styles[0]!,
      segments: [r2Box],
      pathWaypoints: [
        { x: starterBox.x + starterBox.w - 1, y: starterBox.y + 7 },
        { x: centralBox.x, y: centralBox.y + 8 }
      ]
    },
    {
      id: 'route_3',
      fromId: 'city_central',
      toId: 'town_north',
      routeNumber: 3,
      personality: 'river_crossing',
      segments: [r3SegA, r3SegB],
      pathWaypoints: [
        { x: centralBox.x + 12, y: centralBox.y + centralBox.h - 1 },
        { x: centralBox.x + 12, y: eastBox.y + 6 },
        { x: eastBox.x, y: eastBox.y + 6 }
      ],
      riverChannel: {
        axis: 'vertical',
        coord: 74,
        spanMin: eastBox.y - 2,
        spanMax: eastBox.y + 16,
        bridgeCoord: eastBox.y + 6
      }
    },
    {
      id: 'route_4',
      fromId: 'town_north',
      toId: 'pokemon_league',
      routeNumber: 4,
      personality: styles[2]!,
      segments: [r4Box],
      pathWaypoints: [
        { x: eastBox.x + 10, y: eastBox.y },
        { x: leagueBox.x + 10, y: leagueBox.y + leagueBox.h - 1 }
      ]
    }
  ];

  // Optional direct high pass from Central City to League when League is flat
  if (leagueStyle !== 'mountain_plateau') {
    routes.push({
      id: 'route_5',
      fromId: 'city_central',
      toId: 'pokemon_league',
      routeNumber: 5,
      personality: styles[3]!,
      segments: [
        {
          x: centralBox.x + centralBox.w,
          y: centralBox.y + 4,
          w: leagueBox.x - (centralBox.x + centralBox.w),
          h: 10
        }
      ],
      pathWaypoints: [
        { x: centralBox.x + centralBox.w - 1, y: centralBox.y + CENTRAL_TO_LEAGUE_ROAD_OFFSET_Y },
        { x: leagueBox.x, y: leagueBox.y + 10 }
      ]
    });
  }

  const massifs: MountainMassifSpec[] =
    leagueStyle === 'mountain_plateau'
      ? [
          {
            box: { x: leagueBox.x - 3, y: leagueBox.y - 3, w: leagueBox.w + 6, h: leagueBox.h + 4 },
            stairX: leagueBox.x + 10,
            isLeaguePlateau: true
          }
        ]
      : [
          {
            box: { x: 84, y: 74, w: 18, h: 12 },
            stairX: 92,
            isLeaguePlateau: false
          }
        ];

  // Deep central southern horseshoe bay!
  const bayCutouts: BayCutoutSpec[] = [
    { minX: 40, maxX: 78, minY: 66, maxY: H - 1 },
    { minX: portDockOrigin.x - 6, maxX: 46, minY: portDockOrigin.y + 6, maxY: H - 1 }
  ];

  return {
    width: W,
    height: H,
    seed,
    archetype: 'crescent_bay',
    leagueStyle,
    mirroredX: false,
    cities,
    routes,
    portDockOrigin,
    portEsplanadeBox,
    massifs,
    bayCutouts
  };
}

function buildTwinValleysBlueprint(
  W: number,
  H: number,
  seed: number,
  leagueStyle: ParcelLeagueStyle,
  rng: () => number
): ParcelRegionBlueprint {
  // Central Rocky Cordillera dividing West & East Valleys! Starter starts in the SE!
  const starterBox: RectBox = { x: 76, y: 76, w: 22, h: 18 };
  const westTownBox: RectBox = { x: 18, y: 40, w: 26, h: 20 };
  const harborBox: RectBox = { x: 20, y: 72, w: 22, h: 16 };
  const eastTownBox: RectBox = { x: 80, y: 42, w: 22, h: 16 };
  const leagueBox: RectBox = { x: 50, y: 14, w: 22, h: 16 };
  const surfBox: RectBox = { x: 52, y: 98, w: 18, h: 14 };

  const { portDockOrigin, portEsplanadeBox } = createHarborPortEsplanade(harborBox);

  const styles = pickDistinctRoutePersonalities(
    5,
    ['mountain_pass', 'forest_fork', 'cascading_ledges', 'flower_gardens', 'classic_meadow'],
    rng
  );

  const cities: CityParcelBlueprint[] = [
    {
      id: 'town_starter',
      name: 'Pueblo Valle',
      box: starterBox,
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
      gateways: { north: 8, west: 7 }
    },
    {
      id: 'town_north',
      name: 'Aldea Este',
      box: eastTownBox,
      poiType: 'city',
      personality: 'garden_town',
      streetPattern: pickFrom<CityStreetPattern>(['stepped_l', 't_junction', 'cross'], rng),
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 1,
      tier: 2,
      gateways: { south: 8, north: 10 }
    },
    {
      id: 'city_central',
      name: 'Ciudad Oeste',
      box: westTownBox,
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: pickFrom<CityStreetPattern>(['h_avenue', 'plaza_ring', 'cross'], rng),
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 3,
      tier: 4,
      gateways: { south: 8, north: 8 }
    },
    {
      id: 'town_harbor',
      name: 'Puerto Sur',
      box: harborBox,
      poiType: 'city',
      personality: 'harbor_city',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: false,
      hasPort: true,
      isSurfOnly: false,
      progressionIndex: 2,
      tier: 3,
      gateways: { east: 6, north: 10, south: 10 }
    },
    {
      id: 'pokemon_league',
      name: 'Liga Cordillera',
      box: leagueBox,
      poiType: 'pokemon_league',
      personality: 'league_sanctuary',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: leagueStyle === 'mountain_plateau' ? 1 : 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 5,
      tier: 6,
      gateways: { south: 10 }
    },
    {
      id: 'town_surf_isle',
      name: 'Isla Sur (Medalla 5+)',
      box: surfBox,
      poiType: 'city',
      personality: 'surf_island',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: true,
      progressionIndex: 5,
      tier: 5,
      gateways: { south: 8 }
    }
  ];

  // Southern Valley Route (Starter <-> Harbor)
  const rSouthBox: RectBox = {
    x: harborBox.x + harborBox.w,
    y: harborBox.y + 2,
    w: starterBox.x - (harborBox.x + harborBox.w),
    h: 12
  };
  // East Valley Route (Starter <-> East Town)
  const rEastBox: RectBox = {
    x: eastTownBox.x + 2,
    y: eastTownBox.y + eastTownBox.h,
    w: 14,
    h: starterBox.y - (eastTownBox.y + eastTownBox.h)
  };
  // West Valley Route (Harbor <-> West Metropolis)
  const rWestBox: RectBox = {
    x: westTownBox.x + 4,
    y: westTownBox.y + westTownBox.h,
    w: 12,
    h: harborBox.y - (westTownBox.y + westTownBox.h)
  };
  // Northern High Pass linking West City -> League South Stairs <- East Town (flush L-shaped routes, zero tiny caps)
  const leagueMidX = snapEven(leagueBox.x + Math.floor(leagueBox.w / 2));
  const rNorthPassY = leagueBox.y + leagueBox.h;
  const rNorthPassH = 10;
  const westGapH = westTownBox.y - (rNorthPassY + rNorthPassH);
  const eastGapH = eastTownBox.y - (rNorthPassY + rNorthPassH);
  const rNorthPassWest: RectBox = {
    x: westTownBox.x + 4,
    y: rNorthPassY,
    w: leagueMidX - (westTownBox.x + 4),
    h: westGapH >= 8 ? rNorthPassH : Math.max(rNorthPassH, westTownBox.y - rNorthPassY)
  };
  const rNorthPassEast: RectBox = {
    x: leagueMidX,
    y: rNorthPassY,
    w: eastTownBox.x + 14 - leagueMidX,
    h: eastGapH >= 8 ? rNorthPassH : Math.max(rNorthPassH, eastTownBox.y - rNorthPassY)
  };
  const rNorthWestSegs: RectBox[] =
    westGapH >= 8
      ? [
          {
            x: westTownBox.x + 4,
            y: rNorthPassY + rNorthPassH,
            w: 10,
            h: westGapH
          },
          rNorthPassWest
        ]
      : [rNorthPassWest];
  const rNorthEastSegs: RectBox[] =
    eastGapH >= 8
      ? [
          {
            x: eastTownBox.x + 4,
            y: rNorthPassY + rNorthPassH,
            w: 10,
            h: eastGapH
          },
          rNorthPassEast
        ]
      : [rNorthPassEast];

  const routes: RouteParcelBlueprint[] = [
    {
      id: 'route_1',
      fromId: 'town_starter',
      toId: 'town_north',
      routeNumber: 1,
      personality: styles[0]!,
      segments: [rEastBox],
      pathWaypoints: [
        { x: starterBox.x + 8, y: starterBox.y },
        { x: eastTownBox.x + 8, y: eastTownBox.y + eastTownBox.h - 1 }
      ]
    },
    {
      id: 'route_2',
      fromId: 'town_starter',
      toId: 'town_harbor',
      routeNumber: 2,
      personality: 'river_crossing',
      segments: [rSouthBox],
      pathWaypoints: [
        { x: starterBox.x, y: starterBox.y + 7 },
        { x: harborBox.x + harborBox.w + 8, y: starterBox.y + 7 },
        { x: harborBox.x + harborBox.w + 8, y: harborBox.y + 6 },
        { x: harborBox.x + harborBox.w - 1, y: harborBox.y + 6 }
      ],
      riverChannel: {
        axis: 'vertical',
        coord: 58,
        spanMin: harborBox.y - 2,
        spanMax: harborBox.y + 15,
        bridgeCoord: starterBox.y + 7
      }
    },
    {
      id: 'route_3',
      fromId: 'town_harbor',
      toId: 'city_central',
      routeNumber: 3,
      personality: styles[2]!,
      segments: [rWestBox],
      pathWaypoints: [
        { x: harborBox.x + 10, y: harborBox.y },
        { x: westTownBox.x + 8, y: westTownBox.y + westTownBox.h - 1 }
      ]
    },
    {
      id: 'route_4',
      fromId: 'city_central',
      toId: 'pokemon_league',
      routeNumber: 4,
      personality: styles[3]!,
      segments: rNorthWestSegs,
      pathWaypoints: [
        { x: westTownBox.x + 8, y: westTownBox.y },
        { x: westTownBox.x + 8, y: rNorthPassY + 5 },
        { x: leagueBox.x + 10, y: rNorthPassY + 5 },
        { x: leagueBox.x + 10, y: leagueBox.y + leagueBox.h - 1 }
      ]
    },
    {
      id: 'route_5',
      fromId: 'town_north',
      toId: 'pokemon_league',
      routeNumber: 5,
      personality: styles[4]!,
      segments: rNorthEastSegs,
      pathWaypoints: [
        { x: eastTownBox.x + 10, y: eastTownBox.y },
        { x: eastTownBox.x + 10, y: rNorthPassY + 5 },
        { x: leagueBox.x + 10, y: rNorthPassY + 5 }
      ]
    }
  ];

  // Central Cordillera splitting West and East Valleys + optional League Plateau!
  const massifs: MountainMassifSpec[] = [
    {
      box: { x: 52, y: 44, w: 20, h: 18 },
      stairX: 61,
      isLeaguePlateau: false
    }
  ];
  if (leagueStyle === 'mountain_plateau') {
    massifs.push({
      box: {
        x: leagueBox.x - 3,
        y: leagueBox.y - 3,
        w: leagueBox.w + LEAGUE_PLATEAU_WIDTH_PAD,
        h: leagueBox.h + 4
      },
      stairX: leagueBox.x + 10,
      isLeaguePlateau: true
    });
  }

  const bayCutouts: BayCutoutSpec[] = [
    { minX: 0, maxX: W - 1, minY: 96, maxY: H - 1 },
    {
      minX: portDockOrigin.x - 6,
      maxX: portDockOrigin.x + 14,
      minY: portDockOrigin.y + 6,
      maxY: H - 1
    }
  ];

  return {
    width: W,
    height: H,
    seed,
    archetype: 'twin_valleys',
    leagueStyle,
    mirroredX: false,
    cities,
    routes,
    portDockOrigin,
    portEsplanadeBox,
    massifs,
    bayCutouts
  };
}

function buildPeninsulaArchipelagoBlueprint(
  W: number,
  H: number,
  seed: number,
  leagueStyle: ParcelLeagueStyle,
  rng: () => number
): ParcelRegionBlueprint {
  // Bold northern mainland + TWO separate Badge 5+ Surf Islands in the southern sea!
  const starterBox: RectBox = { x: 16, y: 18, w: 22, h: 18 };
  const westCoastBox: RectBox = { x: 16, y: 50, w: 22, h: 16 };
  const centralBox: RectBox = { x: 48, y: 44, w: 26, h: 20 };
  const harborBox: RectBox = { x: 84, y: 46, w: 22, h: 16 };
  const leagueBox: RectBox = { x: 76, y: 14, w: 22, h: 16 };
  const surfWestBox: RectBox = { x: 20, y: 94, w: 18, h: 14 };
  const surfEastBox: RectBox = { x: 86, y: 94, w: 18, h: 14 };

  const { portDockOrigin, portEsplanadeBox } = createHarborPortEsplanade(harborBox);

  const styles = pickDistinctRoutePersonalities(
    5,
    ['coastal_breeze', 'cascading_ledges', 'forest_fork', 'flower_gardens', 'mountain_pass'],
    rng
  );

  const cities: CityParcelBlueprint[] = [
    {
      id: 'town_starter',
      name: 'Pueblo Cabo',
      box: starterBox,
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
      gateways: { south: 8, east: 7 }
    },
    {
      id: 'town_north',
      name: 'Villa Costa',
      box: westCoastBox,
      poiType: 'city',
      personality: 'garden_town',
      streetPattern: pickFrom<CityStreetPattern>(['stepped_l', 't_junction'], rng),
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 1,
      tier: 2,
      gateways: { north: 8, east: 7 }
    },
    {
      id: 'city_central',
      name: 'Ciudad Faro',
      box: centralBox,
      poiType: 'city',
      personality: 'metropolis_square',
      streetPattern: pickFrom<CityStreetPattern>(['plaza_ring', 'cross', 'h_avenue'], rng),
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 2,
      tier: 3,
      gateways: { west: 8, east: 8, north: 12 }
    },
    {
      id: 'town_harbor',
      name: 'Puerto Archipiélago',
      box: harborBox,
      poiType: 'city',
      personality: 'harbor_city',
      streetPattern: 'cross',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: true,
      isSurfOnly: false,
      progressionIndex: 3,
      tier: 4,
      gateways: { west: 6, north: 10, south: 10 }
    },
    {
      id: 'pokemon_league',
      name: 'Liga Archipiélago',
      box: leagueBox,
      poiType: 'pokemon_league',
      personality: 'league_sanctuary',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: leagueStyle === 'mountain_plateau' ? 1 : 0,
      hasGym: false,
      hasPort: false,
      isSurfOnly: false,
      progressionIndex: 6,
      tier: 7,
      gateways: { south: 10 }
    },
    {
      id: 'town_surf_isle',
      name: 'Isla Coral (Medalla 5+)',
      box: surfWestBox,
      poiType: 'city',
      personality: 'surf_island',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: true,
      progressionIndex: 5,
      tier: 5,
      gateways: { south: 8 }
    },
    {
      id: 'town_surf_isle_2',
      name: 'Isla Sol (Medalla 6+)',
      box: surfEastBox,
      poiType: 'city',
      personality: 'surf_island',
      streetPattern: 't_junction',
      roadMaterial: 'dirt',
      elevation: 0,
      hasGym: true,
      hasPort: false,
      isSurfOnly: true,
      progressionIndex: 6,
      tier: 6,
      gateways: { south: 8 }
    }
  ];

  const r1Box: RectBox = {
    x: starterBox.x + 4,
    y: starterBox.y + starterBox.h,
    w: 12,
    h: westCoastBox.y - (starterBox.y + starterBox.h)
  };
  const r2Box: RectBox = {
    x: westCoastBox.x + westCoastBox.w,
    y: centralBox.y + 6,
    w: centralBox.x - (westCoastBox.x + westCoastBox.w),
    h: 14
  };
  const r3Box: RectBox = {
    x: centralBox.x + centralBox.w,
    y: harborBox.y + 2,
    w: harborBox.x - (centralBox.x + centralBox.w),
    h: 12
  };
  const r5Box: RectBox = {
    x: leagueBox.x + 6,
    y: leagueBox.y + leagueBox.h,
    w: 12,
    h: harborBox.y - (leagueBox.y + leagueBox.h)
  };
  const r4SegA: RectBox = {
    x: centralBox.x + 8,
    y: leagueBox.y + leagueBox.h,
    w: 12,
    h: centralBox.y - (leagueBox.y + leagueBox.h)
  };
  const r4SegB: RectBox = {
    x: centralBox.x + 20,
    y: leagueBox.y + leagueBox.h,
    w: Math.max(10, r5Box.x - (centralBox.x + 20)),
    h: 10
  };

  const routes: RouteParcelBlueprint[] = [
    {
      id: 'route_1',
      fromId: 'town_starter',
      toId: 'town_north',
      routeNumber: 1,
      personality: 'coastal_breeze',
      segments: [r1Box],
      pathWaypoints: [
        { x: starterBox.x + 8, y: starterBox.y + starterBox.h - 1 },
        { x: westCoastBox.x + 8, y: westCoastBox.y }
      ]
    },
    {
      id: 'route_2',
      fromId: 'town_north',
      toId: 'city_central',
      routeNumber: 2,
      personality: styles[1]!,
      segments: [r2Box],
      pathWaypoints: [
        { x: westCoastBox.x + westCoastBox.w - 1, y: westCoastBox.y + 7 },
        { x: westCoastBox.x + westCoastBox.w + 4, y: westCoastBox.y + 7 },
        { x: westCoastBox.x + westCoastBox.w + 4, y: centralBox.y + 8 },
        { x: centralBox.x, y: centralBox.y + 8 }
      ]
    },
    {
      id: 'route_3',
      fromId: 'city_central',
      toId: 'town_harbor',
      routeNumber: 3,
      personality: styles[2]!,
      segments: [r3Box],
      pathWaypoints: [
        { x: centralBox.x + centralBox.w - 1, y: centralBox.y + 8 },
        { x: harborBox.x, y: harborBox.y + 6 }
      ]
    },
    {
      id: 'route_4',
      fromId: 'city_central',
      toId: 'pokemon_league',
      routeNumber: 4,
      personality: styles[3]!,
      segments: [r4SegA, r4SegB],
      pathWaypoints: [
        { x: centralBox.x + 12, y: centralBox.y },
        { x: centralBox.x + 12, y: r4SegB.y + 3 },
        { x: leagueBox.x + 10, y: r4SegB.y + 3 },
        { x: leagueBox.x + 10, y: leagueBox.y + leagueBox.h - 1 }
      ]
    },
    {
      id: 'route_5',
      fromId: 'town_harbor',
      toId: 'pokemon_league',
      routeNumber: 5,
      personality: styles[4]!,
      segments: [r5Box],
      pathWaypoints: [
        { x: harborBox.x + 10, y: harborBox.y },
        { x: harborBox.x + 10, y: r4SegB.y + 3 },
        { x: leagueBox.x + 10, y: r4SegB.y + 3 }
      ]
    }
  ];

  const massifs: MountainMassifSpec[] =
    leagueStyle === 'mountain_plateau'
      ? [
          {
            box: { x: leagueBox.x - 3, y: leagueBox.y - 3, w: leagueBox.w + 6, h: leagueBox.h + 4 },
            stairX: leagueBox.x + 10,
            isLeaguePlateau: true
          }
        ]
      : [
          {
            box: { x: 46, y: 16, w: 18, h: 12 },
            stairX: 54,
            isLeaguePlateau: false
          }
        ];

  // Broad southern ocean sea housing TWO separate Badge 5+ Surf Islands!
  const bayCutouts: BayCutoutSpec[] = [{ minX: 0, maxX: W - 1, minY: 74, maxY: H - 1 }];

  return {
    width: W,
    height: H,
    seed,
    archetype: 'peninsula_archipelago',
    leagueStyle,
    mirroredX: false,
    cities,
    routes,
    portDockOrigin,
    portEsplanadeBox,
    massifs,
    bayCutouts
  };
}

export interface ParcelRegion128Options {
  readonly allowBridges?: boolean;
  readonly climateArchetype?: RegionClimateArchetype;
}

function resolveArchetypeFromClimate(
  climate: RegionClimateArchetype
): RegionMacroArchetype | undefined {
  if (climate === 'alpine_cordillera') return 'twin_valleys';
  if (climate === 'archipelago_coast') return 'peninsula_archipelago';
  if (climate === 'river_lakelands') return 'crescent_bay';
  if (climate === 'emerald_woodland') return 'classic_ring';
  return undefined;
}

/**
 * Generates a rich, seed-unique Parcel Region Blueprint combining 4 macro-archetypes,
 * horizontal mirroring, varied League entrance styles, city street patterns, and route personalities.
 */
export function buildParcelRegionBlueprint(
  W: number,
  H: number,
  seed: number,
  explicitLeagueStyle?: ParcelLeagueStyle,
  explicitArchetype?: RegionMacroArchetype,
  options?: ParcelRegion128Options
): ParcelRegionBlueprint {
  const rng = createParcelRng(seed * 7919 + 404);
  const climateBias = options?.climateArchetype
    ? resolveArchetypeFromClimate(options.climateArchetype)
    : undefined;
  const archetype =
    explicitArchetype ??
    climateBias ??
    REGION_MACRO_ARCHETYPES[Math.abs(seed) % REGION_MACRO_ARCHETYPES.length]!;
  const leagueStyle =
    explicitLeagueStyle ??
    PARCEL_LEAGUE_STYLES[Math.abs(Math.trunc(seed / 3) + seed) % PARCEL_LEAGUE_STYLES.length]!;
  const shouldMirrorX = explicitArchetype === undefined && rng() > 0.5;

  let bp: ParcelRegionBlueprint;
  if (archetype === 'crescent_bay') {
    bp = buildCrescentBayBlueprint(W, H, seed, leagueStyle, rng);
  } else if (archetype === 'twin_valleys') {
    bp = buildTwinValleysBlueprint(W, H, seed, leagueStyle, rng);
  } else if (archetype === 'peninsula_archipelago') {
    bp = buildPeninsulaArchipelagoBlueprint(W, H, seed, leagueStyle, rng);
  } else {
    bp = buildClassicRingBlueprint(W, H, seed, leagueStyle, rng);
  }

  let resolved = shouldMirrorX ? mirrorBlueprintX(bp) : bp;

  if (options?.allowBridges === false) {
    resolved = {
      ...resolved,
      routes: resolved.routes.map((route) => ({
        ...route,
        personality: route.personality === 'river_crossing' ? 'classic_meadow' : route.personality,
        riverChannel: undefined,
        coastalBridge: undefined
      }))
    };
  }

  if (options?.climateArchetype === 'emerald_woodland') {
    resolved = {
      ...resolved,
      massifs: resolved.massifs.filter((m) => m.isLeaguePlateau)
    };
  }

  return {
    ...resolved,
    routes: resolved.routes.map((route) => {
      if (route.genome) return route;
      const firstWp = route.pathWaypoints[0];
      const lastWp = route.pathWaypoints[route.pathWaypoints.length - 1];
      const spanLength =
        firstWp && lastWp ? Math.abs(lastWp.x - firstWp.x) + Math.abs(lastWp.y - firstWp.y) : 16;
      const genome = buildRouteGenome({
        mapWidth: W,
        personality: route.personality,
        isStarterAdj: route.fromId === 'town_starter' || route.toId === 'town_starter',
        isLeagueAdj: route.fromId === 'pokemon_league' || route.toId === 'pokemon_league',
        isCycleShortcut: route.routeNumber >= 4,
        isCaveRoute: route.fromId === route.toId,
        spanLength,
        isGated: false,
        hasRiver: route.riverChannel !== undefined,
        hasCoastalBridge: route.coastalBridge !== undefined,
        rng
      });
      return { ...route, genome };
    })
  };
}
