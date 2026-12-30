// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';

import type { MapRouteId } from '@/data/world/map-assets';
import {
  composeMultiRegionLinks,
  hydrateRegionPackage,
  parseRegionPackage,
  projectRegionPointToWorld
} from '@/logic/adventure/regionPackage';
import type { DayPhase } from '@/types/system/time';
import {
  ADVENTURE_BUILDING_ACTION_KINDS,
  ADVENTURE_NODE_ROLES,
  FISHING_OVERRIDE_MODES,
  INTER_REGION_LINK_KINDS,
  POI_TYPES,
  REGION_GATE_LOGIC_MODES,
  REGION_GATE_SCOPES,
  REGION_IDS,
  REGION_NAV_FLAGS,
  REGION_ZONE_CODE_SAFE,
  REGION_ZONE_CODE_UNASSIGNED,
  ROUTE_GATE_CONDITION_KINDS,
  SPRITE_FACING_DIRECTIONS,
  URBAN_BUILDING_TYPES,
  WORLD_HM_IDS,
  WORLD_KEY_ITEM_IDS,
  WORLD_STORY_FLAG_IDS,
  type AdventureBuildingActionKind,
  type AdventureNodeRole,
  type FishingOverrideMode,
  type InterRegionLinkKind,
  type POIType,
  type RegionGateLogicMode,
  type RegionGateScope,
  type RegionId,
  type RegionTileCoord,
  type RegionTileRect,
  type RouteGateConditionKind,
  type SpriteFacingDirection,
  type UrbanBuildingType,
  type WorldHmId,
  type WorldKeyItemId,
  type WorldStoryFlagId
} from '@/types/world/regionPackage';

interface TestGateCondition {
  readonly kind: RouteGateConditionKind;
  readonly hmId?: WorldHmId;
  readonly count?: number;
  readonly itemId?: WorldKeyItemId;
  readonly flagId?: WorldStoryFlagId;
  readonly allowed?: readonly DayPhase[];
}

interface TestGateRule {
  readonly mode: RegionGateLogicMode;
  readonly scope?: RegionGateScope;
  readonly conditions: readonly TestGateCondition[];
  readonly blockMessage?: string;
  readonly obstacleTile?: RegionTileCoord;
  readonly extraObstacleTiles?: readonly RegionTileCoord[];
  readonly allOf?: readonly TestGateRule[];
}

interface TestNode {
  id: string;
  name: string;
  poiType: POIType;
  role: AdventureNodeRole;
  mapRouteId: MapRouteId | null;
  tile: RegionTileCoord;
  territoryFlagTile?: RegionTileCoord;
  isFlyable: boolean;
  isOnWater: boolean;
  hasPokecenter: boolean;
  hasGym: boolean;
  hasShop: boolean;
  hasPort: boolean;
  wildZones: {
    hasTallGrass: boolean;
    hasWaterHunt: boolean;
    fishingOverride?: FishingOverrideMode;
    boxes: RegionTileRect[];
    allowSurfForGrass?: boolean;
    allowCoastalWaterMargin?: boolean;
  };
  cavePortals?: { neighborNodeId: string; mouthTile: RegionTileCoord }[];
}

interface TestBuilding {
  id: string;
  nodeId: string;
  buildingType: UrbanBuildingType;
  actionKind: AdventureBuildingActionKind;
  label: string;
  icon: string;
  boundsTiles: RegionTileRect;
  doorTile: RegionTileCoord;
  warpTargetNodeId?: string;
  gate?: TestGateRule;
}

interface TestEdge {
  id: string;
  name: string;
  fromNodeId: string;
  toNodeId: string;
  waypoints: RegionTileCoord[];
  reverseWaypoints?: RegionTileCoord[];
  distance: number;
  routeNumber?: number;
  isSeaRoute: boolean;
  isWaterCrossing: boolean;
  isTransitCaveWarp: boolean;
  isOneWayForward?: boolean;
  gate?: TestGateRule;
}

interface TestInterRegionLink {
  id: string;
  label: string;
  kind: InterRegionLinkKind;
  fromRegionId: RegionId;
  fromNodeId: string;
  toRegionId: RegionId;
  toNodeId: string;
  bidirectional: boolean;
  distance: number;
  waypoints?: RegionTileCoord[];
  arrivalFacing?: SpriteFacingDirection;
  gate?: TestGateRule;
}

interface TestRegionPackageFixture {
  version: number;
  regionId: RegionId;
  displayName: string;
  mapImage: {
    mapAssetId: string;
    rasterWidthPx: number;
    rasterHeightPx: number;
  };
  dimensions: {
    widthTiles: number;
    heightTiles: number;
  };
  worldPlacement: {
    offsetX: number;
    offsetY: number;
  };
  startNodeId: string;
  nodes: TestNode[];
  edges: TestEdge[];
  buildings: TestBuilding[];
  interRegionLinks: TestInterRegionLink[];
  navGridBase64?: string;
  zoneGridBase64?: string;
  zoneBindings?: { zoneCode: number; nodeId: string }[];
}

function atIndex<T>(items: readonly T[], index: number, label: string): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`Missing test fixture item at ${label}[${index}]`);
  }
  return item;
}

function encodeBase64Bytes(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
}

function encodeNavGridLE(values: readonly number[]): string {
  const bytes = new Uint8Array(values.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < values.length; i++) {
    view.setUint16(i * 2, atIndex(values, i, 'navValues'), true);
  }
  return encodeBase64Bytes(bytes);
}

function buildValidKantoFixture(): TestRegionPackageFixture {
  const navValues = [
    REGION_NAV_FLAGS.STREET,
    REGION_NAV_FLAGS.BRIDGE,
    REGION_NAV_FLAGS.WATER,
    REGION_NAV_FLAGS.LEDGE_LATERAL_WEST,
    REGION_NAV_FLAGS.GATE_INTERIOR,
    REGION_NAV_FLAGS.BLOCKED_SOLID,
    REGION_NAV_FLAGS.STREET,
    REGION_NAV_FLAGS.STREET,
    REGION_NAV_FLAGS.STREET,
    REGION_NAV_FLAGS.STREET,
    REGION_NAV_FLAGS.STREET,
    REGION_NAV_FLAGS.STREET
  ];
  const zoneValues = new Uint8Array([1, 1, REGION_ZONE_CODE_SAFE, 0, 1, 0, 0, 0, 0, 0, 0, 0]);

  return {
    version: 1,
    regionId: 'kanto',
    displayName: 'Kanto',
    mapImage: {
      mapAssetId: 'kanto_full_official',
      rasterWidthPx: 64,
      rasterHeightPx: 48
    },
    dimensions: {
      widthTiles: 4,
      heightTiles: 3
    },
    worldPlacement: {
      offsetX: 100,
      offsetY: 50
    },
    startNodeId: 'pallet',
    nodes: [
      {
        id: 'pallet',
        name: 'Pueblo Paleta',
        poiType: 'town',
        role: 'settlement',
        mapRouteId: 'pallet_town',
        tile: { x: 1, y: 1 },
        isFlyable: true,
        isOnWater: false,
        hasPokecenter: false,
        hasGym: false,
        hasShop: false,
        hasPort: false,
        wildZones: {
          hasTallGrass: false,
          hasWaterHunt: true,
          fishingOverride: 'allow',
          boxes: [{ x: 0, y: 0, w: 2, h: 1 }]
        }
      },
      {
        id: 'route1',
        name: 'Ruta 1',
        poiType: 'route_gate',
        role: 'route_stop',
        mapRouteId: 'route1',
        tile: { x: 2, y: 1 },
        isFlyable: false,
        isOnWater: false,
        hasPokecenter: false,
        hasGym: false,
        hasShop: false,
        hasPort: false,
        wildZones: {
          hasTallGrass: true,
          hasWaterHunt: false,
          boxes: [{ x: 1, y: 0, w: 2, h: 2 }]
        },
        cavePortals: [{ neighborNodeId: 'indigo_plateau', mouthTile: { x: 3, y: 1 } }]
      },
      {
        id: 'indigo_plateau',
        name: 'Meseta Añil',
        poiType: 'pokemon_league',
        role: 'settlement',
        mapRouteId: 'indigo_plateau',
        tile: { x: 3, y: 2 },
        isFlyable: true,
        isOnWater: false,
        hasPokecenter: true,
        hasGym: false,
        hasShop: true,
        hasPort: false,
        wildZones: {
          hasTallGrass: false,
          hasWaterHunt: false,
          boxes: []
        },
        cavePortals: [{ neighborNodeId: 'tohjo_falls', mouthTile: { x: 0, y: 2 } }]
      }
    ],
    edges: [
      {
        id: 'edge_pallet_r1',
        name: 'Salida Norte',
        fromNodeId: 'pallet',
        toNodeId: 'route1',
        waypoints: [
          { x: 1, y: 1 },
          { x: 2, y: 1 }
        ],
        distance: 10,
        routeNumber: 1,
        isSeaRoute: false,
        isWaterCrossing: false,
        isTransitCaveWarp: false,
        isOneWayForward: true,
        gate: {
          mode: 'all',
          conditions: [{ kind: 'min_badges', count: 0 }],
          allOf: [
            {
              mode: 'any',
              conditions: [
                { kind: 'hm', hmId: 'cut' },
                { kind: 'time_of_day', allowed: ['day', 'night'] }
              ]
            }
          ]
        }
      },
      {
        id: 'edge_r1_indigo_warp',
        name: 'Túnel Liga',
        fromNodeId: 'route1',
        toNodeId: 'indigo_plateau',
        waypoints: [],
        distance: 5,
        isSeaRoute: false,
        isWaterCrossing: false,
        isTransitCaveWarp: true
      }
    ],
    buildings: [
      {
        id: 'indigo_league_hall',
        nodeId: 'indigo_plateau',
        buildingType: 'pokemon_league',
        actionKind: 'league_challenge',
        label: 'Liga Pokémon',
        icon: '🏆',
        boundsTiles: { x: 2, y: 1, w: 2, h: 2 },
        doorTile: { x: 3, y: 2 },
        warpTargetNodeId: 'pallet'
      }
    ],
    interRegionLinks: [
      {
        id: 'kanto_to_johto_tohjo',
        label: 'Cataratas Tohjo',
        kind: 'cave_transit',
        fromRegionId: 'kanto',
        fromNodeId: 'indigo_plateau',
        toRegionId: 'johto',
        toNodeId: 'tohjo_falls',
        bidirectional: true,
        distance: 15,
        waypoints: [
          { x: 103, y: 52 },
          { x: 95, y: 52 }
        ],
        arrivalFacing: 'left'
      }
    ],
    navGridBase64: encodeNavGridLE(navValues),
    zoneGridBase64: encodeBase64Bytes(zoneValues),
    zoneBindings: [{ zoneCode: 1, nodeId: 'route1' }]
  };
}

function buildValidJohtoFixture(): TestRegionPackageFixture {
  return {
    version: 1,
    regionId: 'johto',
    displayName: 'Johto',
    mapImage: {
      mapAssetId: 'johto_world_map',
      rasterWidthPx: 128,
      rasterHeightPx: 128
    },
    dimensions: {
      widthTiles: 4,
      heightTiles: 4
    },
    worldPlacement: {
      offsetX: 10,
      offsetY: 40
    },
    startNodeId: 'new_bark',
    nodes: [
      {
        id: 'new_bark',
        name: 'Pueblo Primavera',
        poiType: 'town',
        role: 'settlement',
        mapRouteId: null,
        tile: { x: 2, y: 2 },
        isFlyable: true,
        isOnWater: false,
        hasPokecenter: false,
        hasGym: false,
        hasShop: false,
        hasPort: false,
        wildZones: { hasTallGrass: false, hasWaterHunt: false, boxes: [] }
      },
      {
        id: 'tohjo_falls',
        name: 'Cataratas Tohjo',
        poiType: 'cave_entrance',
        role: 'cave',
        mapRouteId: null,
        tile: { x: 3, y: 1 },
        isFlyable: false,
        isOnWater: true,
        hasPokecenter: false,
        hasGym: false,
        hasShop: false,
        hasPort: false,
        wildZones: { hasTallGrass: false, hasWaterHunt: true, boxes: [] }
      }
    ],
    edges: [],
    buildings: [],
    interRegionLinks: [
      {
        id: 'johto_to_kanto_tohjo',
        label: 'Cataratas Tohjo',
        kind: 'cave_transit',
        fromRegionId: 'johto',
        fromNodeId: 'tohjo_falls',
        toRegionId: 'kanto',
        toNodeId: 'indigo_plateau',
        bidirectional: true,
        distance: 15,
        waypoints: [
          { x: 95, y: 52 },
          { x: 103, y: 52 }
        ],
        arrivalFacing: 'right',
        gate: {
          mode: 'all',
          conditions: [
            { kind: 'hm', hmId: 'waterfall' },
            { kind: 'item', itemId: 'squirtbottle' },
            { kind: 'story_flag', flagId: 'johto_champion' }
          ]
        }
      }
    ]
  };
}

interface InvalidParseCase {
  readonly label: string;
  readonly expectedError: RegExp;
  readonly mutate: (fixture: TestRegionPackageFixture) => void;
}

const INVALID_PARSE_CASES: readonly InvalidParseCase[] = [
  {
    label: 'non-positive dimensions',
    expectedError: /Schema validation failed/,
    mutate: (f) => {
      f.dimensions = { widthTiles: 0, heightTiles: 3 };
    }
  },
  {
    label: 'sub-pixel raster dimensions',
    expectedError: /Schema validation failed/,
    mutate: (f) => {
      f.mapImage.rasterWidthPx = 0.5;
    }
  },
  {
    label: 'unsafe mapAssetId path',
    expectedError: /Schema validation failed/,
    mutate: (f) => {
      f.mapImage.mapAssetId = '/assets/kanto.png';
    }
  },
  {
    label: 'whitespace-only startNodeId',
    expectedError: /Schema validation failed/,
    mutate: (f) => {
      f.startNodeId = '   ';
    }
  },
  {
    label: 'whitespace-only DisplayText',
    expectedError: /Schema validation failed/,
    mutate: (f) => {
      f.displayName = '   ';
    }
  },
  {
    label: 'non-positive edge distance',
    expectedError: /Schema validation failed/,
    mutate: (f) => {
      atIndex(f.edges, 0, 'edges').distance = 0;
    }
  },
  {
    label: 'negative interRegionLink distance',
    expectedError: /Schema validation failed/,
    mutate: (f) => {
      atIndex(f.interRegionLinks, 0, 'interRegionLinks').distance = -5;
    }
  },
  {
    label: 'negative min_badges count',
    expectedError: /Schema validation failed/,
    mutate: (f) => {
      atIndex(f.edges, 0, 'edges').gate = {
        mode: 'all',
        conditions: [{ kind: 'min_badges', count: -1 }]
      };
    }
  },
  {
    label: 'empty time_of_day allowed array',
    expectedError: /Schema validation failed/,
    mutate: (f) => {
      atIndex(f.edges, 0, 'edges').gate = {
        mode: 'all',
        conditions: [{ kind: 'time_of_day', allowed: [] }]
      };
    }
  },
  {
    label: 'reserved zoneCode 255 in zoneBindings',
    expectedError: /Schema validation failed/,
    mutate: (f) => {
      f.zoneBindings = [{ zoneCode: 255, nodeId: 'route1' }];
    }
  },
  {
    label: 'out-of-bounds node tile',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      atIndex(f.nodes, 0, 'nodes').tile = { x: 4, y: 1 };
    }
  },
  {
    label: 'out-of-bounds wildZones box',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      atIndex(f.nodes, 0, 'nodes').wildZones.boxes = [{ x: 3, y: 0, w: 2, h: 1 }];
    }
  },
  {
    label: 'invalid base64 characters',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      f.navGridBase64 = 'not!valid!base64!';
    }
  },
  {
    label: 'wrong navGridBase64 byte length',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      f.navGridBase64 = encodeNavGridLE([1, 2]);
    }
  },
  {
    label: 'undeclared zone code in zoneGridBase64',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      f.zoneGridBase64 = encodeBase64Bytes(new Uint8Array([99, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    }
  },
  {
    label: '1-element waypoints on transit cave warp',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      atIndex(f.edges, 1, 'edges').waypoints = [{ x: 1, y: 1 }];
    }
  },
  {
    label: 'self-loop edge',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      atIndex(f.edges, 0, 'edges').toNodeId = 'pallet';
    }
  },
  {
    label: 'duplicate node id',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      f.nodes.push({ ...atIndex(f.nodes, 0, 'nodes') });
    }
  },
  {
    label: 'duplicate edge id',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      f.edges.push({ ...atIndex(f.edges, 0, 'edges') });
    }
  },
  {
    label: 'missing startNodeId',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      f.startNodeId = 'ghost_town';
    }
  },
  {
    label: 'gate depth exceeding MAX_GATE_RULE_DEPTH (8)',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      let nested: TestGateRule = {
        mode: 'all',
        conditions: [{ kind: 'min_badges', count: 1 }]
      };
      for (let depth = 2; depth <= 9; depth++) {
        nested = { mode: 'all', conditions: [], allOf: [nested] };
      }
      atIndex(f.edges, 0, 'edges').gate = nested;
    }
  },
  {
    label: 'empty gate rule without conditions or nested allOf',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      atIndex(f.edges, 0, 'edges').gate = { mode: 'all', conditions: [] };
    }
  },
  {
    label: 'duplicate cavePortal neighbor on node',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      atIndex(f.nodes, 1, 'nodes').cavePortals = [
        { neighborNodeId: 'indigo_plateau', mouthTile: { x: 3, y: 1 } },
        { neighborNodeId: 'indigo_plateau', mouthTile: { x: 2, y: 1 } }
      ];
    }
  },
  {
    label: 'orphan cavePortal neighbor',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      atIndex(f.nodes, 1, 'nodes').cavePortals = [
        { neighborNodeId: 'cerulean_cave', mouthTile: { x: 3, y: 1 } }
      ];
    }
  },
  {
    label: 'missing building warpTargetNodeId',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      atIndex(f.buildings, 0, 'buildings').warpTargetNodeId = 'nonexistent_town';
    }
  },
  {
    label: 'unknown nodeId in zoneBindings',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      f.zoneBindings = [{ zoneCode: 1, nodeId: 'nonexistent_route' }];
    }
  },
  {
    label: 'self-targeting interRegionLink',
    expectedError: /Integrity validation failed/,
    mutate: (f) => {
      atIndex(f.interRegionLinks, 0, 'interRegionLinks').toRegionId = 'kanto';
    }
  }
];

describe('RegionPackage domain contract, validator, hydrator, and multi-region links', () => {
  it('exposes complete canonical domain tuples, 12-bit nav flags, and zone sentinels', () => {
    expect(REGION_IDS).toEqual(['kanto', 'johto']);
    expect(POI_TYPES).toHaveLength(10);
    expect(ADVENTURE_NODE_ROLES).toEqual(['settlement', 'route_stop', 'landmark', 'cave']);
    expect(FISHING_OVERRIDE_MODES).toEqual(['allow', 'deny']);
    expect(SPRITE_FACING_DIRECTIONS).toEqual(['down', 'up', 'left', 'right']);
    expect(URBAN_BUILDING_TYPES).toHaveLength(22);
    expect(ADVENTURE_BUILDING_ACTION_KINDS).toHaveLength(10);
    expect(REGION_GATE_LOGIC_MODES).toEqual(['all', 'any']);
    expect(REGION_GATE_SCOPES).toEqual(['both', 'from_to_route', 'route_to_to']);
    expect(ROUTE_GATE_CONDITION_KINDS).toEqual([
      'hm',
      'min_badges',
      'item',
      'story_flag',
      'time_of_day'
    ]);
    expect(WORLD_HM_IDS).toContain('whirlpool');
    expect(WORLD_KEY_ITEM_IDS).toContain('squirtbottle');
    expect(WORLD_STORY_FLAG_IDS).toContain('johto_champion');
    expect(INTER_REGION_LINK_KINDS).toEqual([
      'route_border',
      'cave_transit',
      'ferry',
      'magnet_train'
    ]);

    expect(REGION_ZONE_CODE_UNASSIGNED).toBe(0);
    expect(REGION_ZONE_CODE_SAFE).toBe(255);
    const flagValues = Object.values(REGION_NAV_FLAGS);
    expect(new Set(flagValues)).toHaveLength(flagValues.length);
    for (const bit of flagValues) {
      expect(bit & (bit - 1)).toBe(0);
    }
  });

  it('round-trips JSON cleanly and hydrates O(1) runtime structures + LE DataView grids', () => {
    const pkg = parseRegionPackage(buildValidKantoFixture());
    const serialized = JSON.stringify(pkg);
    const reparsed = parseRegionPackage(JSON.parse(serialized));
    const runtime = hydrateRegionPackage(reparsed);

    const palletNode = atIndex(pkg.nodes, 0, 'nodes');
    const route1Node = atIndex(pkg.nodes, 1, 'nodes');
    const indigoNode = atIndex(pkg.nodes, 2, 'nodes');

    expect(runtime.nodesById.size).toBe(3);
    expect(runtime.edgesById.size).toBe(2);
    expect(runtime.buildingsById.size).toBe(1);
    expect(runtime.buildingsByNodeId.get(indigoNode.id)).toHaveLength(1);

    const palletAdj = runtime.adjacency.get(palletNode.id) ?? [];
    const route1Adj = runtime.adjacency.get(route1Node.id) ?? [];
    expect(palletAdj.some((a) => a.isForward)).toBe(true);
    expect(route1Adj.some((a) => a.neighborId === palletNode.id)).toBe(false);
    expect(route1Adj.some((a) => a.neighborId === indigoNode.id && a.isForward)).toBe(true);

    expect(runtime.navGrid).toBeInstanceOf(Uint16Array);
    expect(runtime.navGrid?.[3]).toBe(REGION_NAV_FLAGS.LEDGE_LATERAL_WEST);
    expect(runtime.navGrid?.[4]).toBe(REGION_NAV_FLAGS.GATE_INTERIOR);
    expect(runtime.zoneGrid).toBeInstanceOf(Uint8Array);
    expect(runtime.zoneGrid?.[2]).toBe(REGION_ZONE_CODE_SAFE);
    expect(runtime.zoneNodeIdByCode.get(1)).toBe(route1Node.id);
  });

  it.each(INVALID_PARSE_CASES)(
    'rejects $label loudly in parseRegionPackage',
    ({ expectedError, mutate }) => {
      const fixture = buildValidKantoFixture();
      mutate(fixture);
      expect(() => parseRegionPackage(fixture)).toThrow(expectedError);
    }
  );

  it('rejects corrupted in-memory RegionPackage in hydrateRegionPackage', () => {
    const validPkg = parseRegionPackage(buildValidKantoFixture());
    expect(() => hydrateRegionPackage({ ...validPkg, nodes: [] })).toThrow(
      /startNodeId .* does not exist/
    );
  });

  it('projects world coordinates and composes partial and bidirectional inter-region links', () => {
    const kantoRuntime = hydrateRegionPackage(parseRegionPackage(buildValidKantoFixture()));
    const johtoRuntime = hydrateRegionPackage(parseRegionPackage(buildValidJohtoFixture()));

    expect(projectRegionPointToWorld(kantoRuntime.package.worldPlacement, { x: 3, y: 2 })).toEqual({
      x: 103,
      y: 52
    });

    const partial = composeMultiRegionLinks({ kanto: kantoRuntime });
    expect(partial).toHaveLength(1);
    const partialEntry = atIndex(partial, 0, 'partial');
    expect(partialEntry.targetLoaded).toBe(false);
    expect(partialEntry.toWorldTile).toBeNull();

    const composed = composeMultiRegionLinks({ kanto: kantoRuntime, johto: johtoRuntime });
    expect(composed).toHaveLength(1);
    const composedEntry = atIndex(composed, 0, 'composed');
    expect(composedEntry.link.fromRegionId).toBe('kanto');
    expect(composedEntry.fromWorldTile).toEqual({ x: 103, y: 52 });
    expect(composedEntry.toWorldTile).toEqual({ x: 13, y: 41 });
    expect(composedEntry.targetLoaded).toBe(true);

    const kantoNoWp = buildValidKantoFixture();
    delete atIndex(kantoNoWp.interRegionLinks, 0, 'interRegionLinks').waypoints;
    const inherited = composeMultiRegionLinks({
      kanto: hydrateRegionPackage(parseRegionPackage(kantoNoWp)),
      johto: johtoRuntime
    });
    expect(inherited).toHaveLength(1);
    expect(atIndex(inherited, 0, 'inherited').waypoints).toEqual([
      { x: 103, y: 52 },
      { x: 95, y: 52 }
    ]);
  });

  it('keeps distinct one-way directed links separate and rejects inter-region conflicts loudly', () => {
    const kantoRuntime = hydrateRegionPackage(parseRegionPackage(buildValidKantoFixture()));

    const kantoOneWay = buildValidKantoFixture();
    atIndex(kantoOneWay.interRegionLinks, 0, 'interRegionLinks').bidirectional = false;
    const johtoOneWay = buildValidJohtoFixture();
    atIndex(johtoOneWay.interRegionLinks, 0, 'interRegionLinks').bidirectional = false;
    atIndex(johtoOneWay.interRegionLinks, 0, 'interRegionLinks').distance = 20;
    const oneWayComposed = composeMultiRegionLinks({
      kanto: hydrateRegionPackage(parseRegionPackage(kantoOneWay)),
      johto: hydrateRegionPackage(parseRegionPackage(johtoOneWay))
    });
    expect(oneWayComposed).toHaveLength(2);

    const dupDirected = buildValidKantoFixture();
    const firstLink = atIndex(dupDirected.interRegionLinks, 0, 'interRegionLinks');
    dupDirected.interRegionLinks.push({ ...firstLink, id: 'kanto_to_johto_dup' });
    expect(() =>
      composeMultiRegionLinks({ kanto: hydrateRegionPackage(parseRegionPackage(dupDirected)) })
    ).toThrow(/Duplicate directed InterRegionLink/);

    expect(() =>
      composeMultiRegionLinks({
        kanto: kantoRuntime,
        johto: hydrateRegionPackage(parseRegionPackage(johtoOneWay))
      })
    ).toThrow(/mixes bidirectional/);

    const orphanJohto = buildValidJohtoFixture();
    orphanJohto.nodes = [atIndex(orphanJohto.nodes, 0, 'nodes')];
    orphanJohto.interRegionLinks = [];
    expect(() =>
      composeMultiRegionLinks({
        kanto: kantoRuntime,
        johto: hydrateRegionPackage(parseRegionPackage(orphanJohto))
      })
    ).toThrow(/targets missing node/);

    const mismatchKindJohto = buildValidJohtoFixture();
    atIndex(mismatchKindJohto.interRegionLinks, 0, 'interRegionLinks').kind = 'ferry';
    expect(() =>
      composeMultiRegionLinks({
        kanto: kantoRuntime,
        johto: hydrateRegionPackage(parseRegionPackage(mismatchKindJohto))
      })
    ).toThrow(/disagree on kind or distance/);

    const mismatchDistJohto = buildValidJohtoFixture();
    atIndex(mismatchDistJohto.interRegionLinks, 0, 'interRegionLinks').distance = 99;
    expect(() =>
      composeMultiRegionLinks({
        kanto: kantoRuntime,
        johto: hydrateRegionPackage(parseRegionPackage(mismatchDistJohto))
      })
    ).toThrow(/disagree on kind or distance/);

    const mismatchWpJohto = buildValidJohtoFixture();
    atIndex(mismatchWpJohto.interRegionLinks, 0, 'interRegionLinks').waypoints = [
      { x: 1, y: 1 },
      { x: 2, y: 2 }
    ];
    expect(() =>
      composeMultiRegionLinks({
        kanto: kantoRuntime,
        johto: hydrateRegionPackage(parseRegionPackage(mismatchWpJohto))
      })
    ).toThrow(/mismatched waypoints/);
  });

  it('accepts decimal territoryFlagTile inside dimensions and rejects out-of-bounds values loudly', () => {
    const valid = buildValidKantoFixture();
    atIndex(valid.nodes, 1, 'nodes').territoryFlagTile = { x: 2.75, y: 1.25 };
    const parsed = parseRegionPackage(valid);
    expect(parsed.nodes[1]?.territoryFlagTile).toEqual({ x: 2.75, y: 1.25 });

    const outOfBoundsX = buildValidKantoFixture();
    atIndex(outOfBoundsX.nodes, 1, 'nodes').territoryFlagTile = { x: 4.5, y: 1 };
    expect(() => parseRegionPackage(outOfBoundsX)).toThrow(/Integrity validation failed/);

    const negativeY = buildValidKantoFixture();
    atIndex(negativeY.nodes, 1, 'nodes').territoryFlagTile = { x: 1, y: -0.1 };
    expect(() => parseRegionPackage(negativeY)).toThrow(/Integrity validation failed/);
  });
});
