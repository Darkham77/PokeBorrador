/**
 * test_aventura/tests/adventure/canonicalJohtoGatesAndFishing.test.ts
 *
 * CANONICAL JOHTO (GSC / HGSS) ROUTE GATES & FISHING PARITY SUITE
 *
 * Verifies:
 *   1. All canonical Johto progression gates (Ilex Forest Cut, Sudowoodo SquirtBottle,
 *      Sea Routes Surf, Whirl Islands Surf+Whirlpool, Route 42 Surf, Route 44 RageCandyBar Man,
 *      Ice Path Strength, Dragon's Den Surf+Whirlpool+7 Badges, Tohjo Falls Surf+Waterfall,
 *      Route 26 League 8 Badges, Route 28 Mt. Silver 8 Badges+Champion, Olivine Port S.S. Aqua)
 *      block with empty context and unlock when their canonical conditions are satisfied.
 *   2. All canonical fishable Johto cities/outposts, water caves, and routes expose
 *      `hasWaterHunt === true` and produce a valid `compileWildHuntEntryPlan(..., 'fishing', ...)`.
 *   3. Non-fishable Johto cities (`azalea`, `goldenrod`, `mahogany`, `indigo_plateau`)
 *      expose `hasWaterHunt === false`.
 */

import type { DisplayText } from '@francogp/auditor';
import { describe, expect, it } from 'vite-plus/test';

import {
  buildAdventureWorldGraph,
  compileWildHuntEntryPlan,
  extractCityBuildingHotspots,
  findAdventureRoutes,
  resolveAdventureMapKey
} from '../../logic/adventure/continentAdventureGraph.ts';
import { evaluateRouteGate } from '../../logic/adventure/routeGateEvaluator.ts';
import { resolveActiveRouteGateObstacles } from '../../logic/adventure/routeGateObstacleResolver.ts';
import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';
import type { AdventureInventoryState } from '../../types/adventure/continentAdventureTypes.ts';
import type {
  AdventureGateContext,
  RouteGateKeyItemId,
  RouteGateStoryFlagId
} from '../../types/adventure/routeGateTypes.ts';
import type { UrbanBuildingType } from '../../types/map/poiTypes.ts';

function createEmptyInventory(): AdventureInventoryState {
  return {
    Corte: false,
    Surf: false,
    Fuerza: false,
    Torbellino: false,
    Cascada: false,
    Flauta: false,
    Medallas: false,
    Vuelo: false,
    Bicicleta: false
  };
}

function createGateContext(overrides: {
  readonly inventory?: Partial<AdventureInventoryState>;
  readonly badgeCount?: number;
  readonly keyItems?: readonly RouteGateKeyItemId[];
  readonly storyFlags?: readonly RouteGateStoryFlagId[];
}): AdventureGateContext {
  return {
    inventory: { ...createEmptyInventory(), ...overrides.inventory },
    badgeCount: overrides.badgeCount ?? 0,
    keyItems: new Set(overrides.keyItems ?? []),
    storyFlags: new Set(overrides.storyFlags ?? []),
    dayPhase: 'day'
  };
}

describe('Canonical Johto 400x400 Route Gates & Fishing Parity', () => {
  const johto = buildCanonicalRegionMap('johto');
  const graph = buildAdventureWorldGraph({
    mapKey: resolveAdventureMapKey({
      canonicalPresetId: 'johto',
      seed: johto.continent.seed,
      dimension: johto.continent.width,
      projectName: 'Johto'
    }),
    continent: johto.continent,
    pois: johto.pois,
    routes: johto.routeNetwork.edges,
    bridgeGrid: johto.routeNetwork.bridgeGrid,
    pathGrid: johto.routeNetwork.pathGrid,
    maritimeRockObstacles: johto.routeNetwork.maritimeRockObstacles,
    wilderness: johto.wilderness,
    ledges: johto.ledges,
    npcs: johto.npcs
  });

  const rawEdgeById = new Map(johto.routeNetwork.edges.map((e) => [e.id, e]));
  const allNodeIds = new Set(graph.nodes.map((n) => n.id));

  it('authors and enforces all canonical Johto route gates', () => {
    const emptyCtx = createGateContext({});

    const gateCases: readonly {
      readonly edgeId: DisplayText;
      readonly label: string;
      readonly unlockCtx: AdventureGateContext;
      readonly altUnlockCtx?: AdventureGateContext;
      readonly partialFailCtx?: AdventureGateContext;
    }[] = [
      {
        edgeId: 'johto_ilex_forest',
        label: 'Ilex Forest Cut + 2 Badges',
        unlockCtx: createGateContext({ inventory: { Corte: true }, badgeCount: 2 }),
        partialFailCtx: createGateContext({ inventory: { Corte: true }, badgeCount: 1 })
      },
      {
        edgeId: 'johto_r36_west',
        label: 'Sudowoodo (Route 36 West)',
        unlockCtx: createGateContext({ keyItems: ['regadera'] }),
        altUnlockCtx: createGateContext({ storyFlags: ['sudowoodo_despejado'] })
      },
      {
        edgeId: 'johto_r37',
        label: 'Sudowoodo (Route 37 North)',
        unlockCtx: createGateContext({ keyItems: ['regadera'] }),
        altUnlockCtx: createGateContext({ storyFlags: ['sudowoodo_despejado'] })
      },
      {
        edgeId: 'johto_r40_sea',
        label: 'Route 40 Sea (Surf)',
        unlockCtx: createGateContext({ inventory: { Surf: true } })
      },
      {
        edgeId: 'johto_r41_sea',
        label: 'Route 41 Sea (Surf)',
        unlockCtx: createGateContext({ inventory: { Surf: true } })
      },
      {
        edgeId: 'johto_r27_surf',
        label: 'Route 27 Tohjo Strait (Surf)',
        unlockCtx: createGateContext({ inventory: { Surf: true } })
      },
      {
        edgeId: 'johto_whirl_islands_sea',
        label: 'Whirl Islands (Surf + Whirlpool)',
        unlockCtx: createGateContext({ inventory: { Surf: true, Torbellino: true } }),
        partialFailCtx: createGateContext({ inventory: { Surf: true } })
      },
      {
        edgeId: 'johto_r42_w',
        label: 'Route 42 West (Surf)',
        unlockCtx: createGateContext({ inventory: { Surf: true } })
      },
      {
        edgeId: 'johto_r42_e',
        label: 'Route 42 East (Surf)',
        unlockCtx: createGateContext({ inventory: { Surf: true } })
      },
      {
        edgeId: 'johto_r44_w',
        label: 'Route 44 RageCandyBar Man (7 Badges + Radio Tower)',
        unlockCtx: createGateContext({
          badgeCount: 7,
          storyFlags: ['torre_radio_liberada']
        }),
        partialFailCtx: createGateContext({ badgeCount: 7 })
      },
      {
        edgeId: 'johto_r44_e',
        label: 'Ice Path Strength',
        unlockCtx: createGateContext({ inventory: { Fuerza: true } })
      },
      {
        edgeId: 'johto_dragons_den_link',
        label: "Dragon's Den (Surf + Whirlpool + 7 Badges)",
        unlockCtx: createGateContext({
          inventory: { Surf: true, Torbellino: true },
          badgeCount: 7
        }),
        partialFailCtx: createGateContext({ inventory: { Surf: true }, badgeCount: 7 })
      },
      {
        edgeId: 'johto_r27_east',
        label: 'Tohjo Falls (Surf + Waterfall)',
        unlockCtx: createGateContext({ inventory: { Surf: true, Cascada: true } }),
        partialFailCtx: createGateContext({ inventory: { Surf: true } })
      },
      {
        edgeId: 'johto_r26',
        label: 'Route 26 League (8 Badges)',
        unlockCtx: createGateContext({ badgeCount: 8 }),
        partialFailCtx: createGateContext({ badgeCount: 7 })
      },
      {
        edgeId: 'johto_r28',
        label: 'Route 28 Mt. Silver (8 Badges + Champion)',
        unlockCtx: createGateContext({
          badgeCount: 8,
          storyFlags: ['campeon_johto']
        }),
        partialFailCtx: createGateContext({ badgeCount: 8 })
      },
      {
        edgeId: 'johto_olivine_port_link',
        label: 'Olivine Port S.S. Aqua (Ticket or Champion)',
        unlockCtx: createGateContext({ keyItems: ['ticket_ss_aqua'] }),
        altUnlockCtx: createGateContext({ storyFlags: ['campeon_johto'] })
      }
    ];

    for (const tc of gateCases) {
      const edge = rawEdgeById.get(tc.edgeId);
      expect(edge, `Missing Johto edge "${tc.edgeId}" (${tc.label})`).toBeDefined();
      expect(edge!.gate, `Expected canonical gate on "${tc.edgeId}" (${tc.label})`).toBeDefined();
      expect(
        evaluateRouteGate(edge!.gate, emptyCtx).allowed,
        `Edge "${tc.edgeId}" (${tc.label}) must block empty context`
      ).toBe(false);
      expect(
        evaluateRouteGate(edge!.gate, tc.unlockCtx).allowed,
        `Edge "${tc.edgeId}" (${tc.label}) must unlock with canonical requirements`
      ).toBe(true);
      if (tc.altUnlockCtx) {
        expect(
          evaluateRouteGate(edge!.gate, tc.altUnlockCtx).allowed,
          `Edge "${tc.edgeId}" (${tc.label}) must unlock with alternate canonical condition`
        ).toBe(true);
      }
      if (tc.partialFailCtx) {
        expect(
          evaluateRouteGate(edge!.gate, tc.partialFailCtx).allowed,
          `Edge "${tc.edgeId}" (${tc.label}) must stay blocked on partial requirements`
        ).toBe(false);
      }
    }
  });

  it('blocks graph pathfinding to gated Johto destinations until requirements are met', () => {
    const emptyCtx = createGateContext({});
    const azaleaToGoldenrodBlocked = findAdventureRoutes(
      graph,
      'azalea',
      'goldenrod',
      emptyCtx.inventory,
      allNodeIds,
      emptyCtx
    );
    expect(azaleaToGoldenrodBlocked.routes).toHaveLength(0);

    const cutCtx = createGateContext({ inventory: { Corte: true }, badgeCount: 2 });
    const azaleaToGoldenrodOpen = findAdventureRoutes(
      graph,
      'azalea',
      'goldenrod',
      cutCtx.inventory,
      allNodeIds,
      cutCtx
    );
    expect(azaleaToGoldenrodOpen.routes.length).toBeGreaterThanOrEqual(1);

    const violetToEcruteakBlocked = findAdventureRoutes(
      graph,
      'violet',
      'ecruteak',
      emptyCtx.inventory,
      allNodeIds,
      emptyCtx
    );
    expect(violetToEcruteakBlocked.routes).toHaveLength(0);

    const squirtCtx = createGateContext({ keyItems: ['regadera'] });
    const violetToEcruteakOpen = findAdventureRoutes(
      graph,
      'violet',
      'ecruteak',
      squirtCtx.inventory,
      allNodeIds,
      squirtCtx
    );
    expect(violetToEcruteakOpen.routes.length).toBeGreaterThanOrEqual(1);

    const olivineToPortBlocked = findAdventureRoutes(
      graph,
      'olivine',
      'port_harbor_dock',
      emptyCtx.inventory,
      allNodeIds,
      emptyCtx
    );
    expect(olivineToPortBlocked.routes).toHaveLength(0);

    const aquaCtx = createGateContext({ keyItems: ['ticket_ss_aqua'] });
    const olivineToPortOpen = findAdventureRoutes(
      graph,
      'olivine',
      'port_harbor_dock',
      aquaCtx.inventory,
      allNodeIds,
      aquaCtx
    );
    expect(olivineToPortOpen.routes.length).toBeGreaterThanOrEqual(1);
  });

  it('supports fishing on all canonical fishable Johto cities, water caves, and routes', () => {
    const fishableCityAndCaveIds: readonly DisplayText[] = [
      'newbark',
      'cherrygrove',
      'violet',
      'ruins_of_alph',
      'ecruteak',
      'olivine',
      'cianwood',
      'lake_of_rage',
      'blackthorn',
      'mt_silver',
      'union_cave',
      'dark_cave',
      'mt_mortar',
      'whirl_islands',
      'slowpoke_well',
      'dragons_den',
      'tohjo_falls'
    ];

    for (const id of fishableCityAndCaveIds) {
      const node = graph.nodesById.get(id);
      expect(node, `Missing Johto node "${id}"`).toBeDefined();
      expect(node!.hasWaterHunt, `Expected fishable Johto node "${id}" to have hasWaterHunt`).toBe(
        true
      );
      const plan = compileWildHuntEntryPlan(graph, node!, 'fishing', { allowSurf: true });
      expect(plan, `Expected valid fishing plan on Johto node "${id}"`).not.toBeNull();
    }

    // Note: gatehouse contraction merges `johto_ilex_forest` into `route_johto_r34` (route 34)
    // and `johto_r43_south` + `johto_r43_north` into a single Route 43 stop.
    const fishableRouteIds: readonly DisplayText[] = [
      'route_johto_r30',
      'route_johto_r31',
      'route_johto_r32',
      'route_johto_r34',
      'route_johto_r35',
      'route_johto_r40_sea',
      'route_johto_r41_sea',
      'route_johto_r42_w',
      'route_johto_r42_e',
      'route_johto_r43_south',
      'route_johto_r44_w',
      'route_johto_r45',
      'route_johto_r26',
      'route_johto_r27_east',
      'route_johto_r27_surf',
      'route_johto_r28'
    ];

    for (const routeNodeId of fishableRouteIds) {
      const node = graph.nodesById.get(routeNodeId);
      expect(node, `Missing Johto route stop "${routeNodeId}"`).toBeDefined();
      expect(
        node!.hasWaterHunt || node!.isOnWater,
        `Expected fishable Johto route "${routeNodeId}" to have water hunt`
      ).toBe(true);
      const plan = compileWildHuntEntryPlan(graph, node!, 'fishing', { allowSurf: true });
      expect(plan, `Expected valid fishing plan on Johto route "${routeNodeId}"`).not.toBeNull();
    }
  });

  it('denies fishing on non-fishable Johto cities', () => {
    const dryCityIds: readonly DisplayText[] = [
      'azalea',
      'goldenrod',
      'mahogany',
      'indigo_plateau'
    ];
    for (const id of dryCityIds) {
      const node = graph.nodesById.get(id);
      expect(node, `Missing dry Johto city "${id}"`).toBeDefined();
      expect(node!.hasWaterHunt, `Expected dry Johto city "${id}" to have hasWaterHunt=false`).toBe(
        false
      );
    }
  });

  it('authors and enforces all 4 canonical Johto buildingGates with dynamic obstacles', () => {
    const emptyCtx = createGateContext({});
    const lockedObstacles = resolveActiveRouteGateObstacles(graph, emptyCtx, johto.pois);

    const buildingCases: readonly {
      readonly cityId: DisplayText;
      readonly buildingType: UrbanBuildingType;
      readonly storyFlag: RouteGateStoryFlagId;
      readonly label: string;
    }[] = [
      {
        cityId: 'azalea',
        buildingType: 'gym',
        storyFlag: 'pozo_slowpoke_libre',
        label: 'Azalea Gym (Slowpoke Well)'
      },
      {
        cityId: 'olivine',
        buildingType: 'gym',
        storyFlag: 'faro_olivo_curado',
        label: 'Olivine Gym (Lighthouse Amphy)'
      },
      {
        cityId: 'goldenrod',
        buildingType: 'corp_tower',
        storyFlag: 'lago_furia_liberado',
        label: 'Goldenrod Radio Tower (Lake of Rage)'
      },
      {
        cityId: 'mahogany',
        buildingType: 'gym',
        storyFlag: 'lago_furia_liberado',
        label: 'Mahogany Gym (Lake of Rage)'
      }
    ];

    for (const tc of buildingCases) {
      const node = graph.nodesById.get(tc.cityId);
      expect(node, `Missing Johto city "${tc.cityId}"`).toBeDefined();

      const building = node!.urbanLayout?.buildings.find((b) => b.type === tc.buildingType);
      expect(
        building,
        `Missing "${tc.buildingType}" building in "${tc.cityId}" (${tc.label})`
      ).toBeDefined();
      expect(
        building!.gate,
        `Expected buildingGate on "${tc.cityId}.${tc.buildingType}" (${tc.label})`
      ).toBeDefined();

      const hotspot = extractCityBuildingHotspots(node!).find(
        (h) => h.buildingType === tc.buildingType
      );
      expect(
        hotspot?.gate,
        `Expected hotspot gate on "${tc.cityId}.${tc.buildingType}" (${tc.label})`
      ).toBeDefined();

      expect(
        evaluateRouteGate(hotspot!.gate, emptyCtx).allowed,
        `"${tc.label}" must block empty context`
      ).toBe(false);

      const expectedKey = `${tc.cityId}::${building!.id}`;
      expect(
        lockedObstacles.some((obs) => obs.edgeId === expectedKey),
        `Expected dynamic obstacle "${expectedKey}" when "${tc.label}" is locked`
      ).toBe(true);

      const unlockedCtx = createGateContext({ storyFlags: [tc.storyFlag] });
      expect(
        evaluateRouteGate(hotspot!.gate, unlockedCtx).allowed,
        `"${tc.label}" must unlock when storyFlag "${tc.storyFlag}" is set`
      ).toBe(true);

      const unlockedObstacles = resolveActiveRouteGateObstacles(graph, unlockedCtx, johto.pois);
      expect(
        unlockedObstacles.some((obs) => obs.edgeId === expectedKey),
        `Dynamic obstacle "${expectedKey}" must disappear when "${tc.label}" is unlocked`
      ).toBe(false);
    }
  });
});
