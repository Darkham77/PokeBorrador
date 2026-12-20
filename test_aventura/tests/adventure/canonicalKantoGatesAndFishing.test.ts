/**
 * test_aventura/tests/adventure/canonicalKantoGatesAndFishing.test.ts
 *
 * CANONICAL KANTO (RBY / FRLG) ROUTE GATES & FISHING PARITY SUITE
 *
 * Verifies:
 *   1. All canonical Kanto progression gates (Snorlax R12 & R16, Saffron 4 guards, Cycling Road,
 *      Route 9 Cut, Route 2 East Cut, Route 23 8-Badge + Surf check, Victory Road Strength,
 *      Cerulean Cave League + Surf, Safari Zone Pass, Vermilion Port S.S. Ticket, Surf sea/river routes).
 *   2. Saffron Underground Paths (R5<->R6 and R7<->R8) remain open when Saffron guards block entry.
 *   3. Canonical fishing parity across all fishable Kanto cities, caves, and routes
 *      (`hasWaterHunt === true` and `compileWildHuntEntryPlan(..., 'fishing') !== null`),
 *      while dry Kanto cities (`pewter`, `lavender`, `saffron`, `indigo`) stay strictly dry.
 */

import { describe, expect, it } from 'vite-plus/test';

import {
  buildAdventureWorldGraph,
  compileWildHuntEntryPlan,
  extractCityBuildingHotspots,
  findAdventureRoutes,
  resolveAdventureMapKey
} from '../../logic/adventure/continentAdventureGraph.ts';
import { buildDefaultGateContext } from '../../logic/adventure/routeGateEvaluator.ts';
import { resolveActiveRouteGateObstacles } from '../../logic/adventure/routeGateObstacleResolver.ts';
import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';
import { DEFAULT_SANDBOX_INVENTORY } from '../../types/adventure/adventurePlayerAdapter.ts';
import type { AdventureInventoryState } from '../../types/adventure/continentAdventureTypes.ts';
import type { AdventureGateContext } from '../../types/adventure/routeGateTypes.ts';

const EMPTY_INVENTORY: Readonly<AdventureInventoryState> = {
  ...DEFAULT_SANDBOX_INVENTORY,
  Bicicleta: false
};

function makeGateContext(overrides: Partial<AdventureGateContext> = {}): AdventureGateContext {
  return {
    ...buildDefaultGateContext({ ...EMPTY_INVENTORY }),
    ...overrides
  };
}

describe('Canonical Kanto 400x400 — Route Gates & Fishing Parity', () => {
  const kanto = buildCanonicalRegionMap('kanto');
  const graph = buildAdventureWorldGraph({
    mapKey: resolveAdventureMapKey({
      canonicalPresetId: 'kanto',
      seed: kanto.continent.seed,
      dimension: kanto.continent.width,
      projectName: 'Kanto'
    }),
    continent: kanto.continent,
    pois: kanto.pois,
    routes: kanto.routeNetwork.edges,
    bridgeGrid: kanto.routeNetwork.bridgeGrid,
    pathGrid: kanto.routeNetwork.pathGrid,
    maritimeRockObstacles: kanto.routeNetwork.maritimeRockObstacles,
    wilderness: kanto.wilderness,
    ledges: kanto.ledges,
    progressionObstacles: kanto.progressionObstacles,
    microVignettes: kanto.microVignettes,
    npcs: kanto.npcs
  });

  const allNodeIds = new Set(graph.nodes.map((n) => n.id));
  const rawEdgesById = new Map(kanto.routeNetwork.edges.map((e) => [e.id, e]));

  describe('Canonical Kanto Route Gates', () => {
    it('blocks Snorlax on Route 12 without Pokéflauta/flag and unlocks with pokeflauta, Flauta HM, or snorlax_despierto', () => {
      const r12South = rawEdgesById.get('kanto_r12_south');
      expect(r12South?.gate).toBeDefined();

      const emptyCtx = makeGateContext();
      const blocked = findAdventureRoutes(
        graph,
        'lavender',
        'fuchsia',
        emptyCtx.inventory,
        allNodeIds,
        emptyCtx
      );
      expect(blocked.routes).toHaveLength(0);

      const withItem = makeGateContext({ keyItems: new Set(['pokeflauta']) });
      expect(
        findAdventureRoutes(graph, 'lavender', 'fuchsia', withItem.inventory, allNodeIds, withItem)
          .routes.length
      ).toBeGreaterThanOrEqual(1);

      const withFluteHm = makeGateContext({
        inventory: { ...DEFAULT_SANDBOX_INVENTORY, Flauta: true }
      });
      expect(
        findAdventureRoutes(
          graph,
          'lavender',
          'fuchsia',
          withFluteHm.inventory,
          allNodeIds,
          withFluteHm
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      const withFlag = makeGateContext({ storyFlags: new Set(['snorlax_despierto']) });
      expect(
        findAdventureRoutes(graph, 'lavender', 'fuchsia', withFlag.inventory, allNodeIds, withFlag)
          .routes.length
      ).toBeGreaterThanOrEqual(1);
    });

    it('blocks Snorlax on Route 16 and Cycling Road on R17–R18 without Pokéflauta + Bicycle', () => {
      expect(rawEdgesById.get('kanto_r16')?.gate).toBeDefined();
      expect(rawEdgesById.get('kanto_r17_cycling')?.gate).toBeDefined();
      expect(rawEdgesById.get('kanto_r18_west')?.gate).toBeDefined();

      // Crossing past Snorlax onto Route 16 & Cycling Road requires Pokéflauta/flag AND Bicicleta
      const bikeOnly = makeGateContext({
        inventory: { ...DEFAULT_SANDBOX_INVENTORY, Bicicleta: true }
      });
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'route_kanto_r16',
          bikeOnly.inventory,
          allNodeIds,
          bikeOnly
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'route_kanto_r17_cycling',
          bikeOnly.inventory,
          allNodeIds,
          bikeOnly
        ).routes
      ).toHaveLength(0);

      const fluteOnly = makeGateContext({ keyItems: new Set(['pokeflauta']) });
      // Pokéflauta wakes Snorlax on Route 16, but Cycling Road still requires Bicicleta
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'route_kanto_r16',
          fluteOnly.inventory,
          allNodeIds,
          fluteOnly
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'route_kanto_r17_cycling',
          fluteOnly.inventory,
          allNodeIds,
          fluteOnly
        ).routes
      ).toHaveLength(0);

      const fluteAndBike = makeGateContext({
        inventory: { ...DEFAULT_SANDBOX_INVENTORY, Bicicleta: true },
        keyItems: new Set(['pokeflauta'])
      });
      expect(
        findAdventureRoutes(
          graph,
          'celadon',
          'fuchsia',
          fluteAndBike.inventory,
          allNodeIds,
          fluteAndBike
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
    });

    it('blocks all 4 Saffron gatehouses without guardia_azafran_agua while keeping Underground Paths N-S & E-W open', () => {
      for (const id of [
        'kanto_r5_gate_link',
        'kanto_r6_gate_link',
        'kanto_r7_gate_link',
        'kanto_r8_gate_link'
      ] as const) {
        expect(rawEdgesById.get(id)?.gate, `Missing Saffron guard gate on ${id}`).toBeDefined();
      }

      const emptyCtx = makeGateContext();
      for (const origin of ['cerulean', 'vermilion', 'celadon', 'lavender'] as const) {
        expect(
          findAdventureRoutes(graph, origin, 'saffron', emptyCtx.inventory, allNodeIds, emptyCtx)
            .routes,
          `Saffron must stay locked from ${origin} without guardia_azafran_agua`
        ).toHaveLength(0);
      }

      // Underground Paths bypass Saffron cleanly without guardia_azafran_agua
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'vermilion',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
      expect(
        findAdventureRoutes(graph, 'celadon', 'lavender', emptyCtx.inventory, allNodeIds, emptyCtx)
          .routes.length
      ).toBeGreaterThanOrEqual(1);

      const teaCtx = makeGateContext({ storyFlags: new Set(['guardia_azafran_agua']) });
      for (const origin of ['cerulean', 'vermilion', 'celadon', 'lavender'] as const) {
        expect(
          findAdventureRoutes(graph, origin, 'saffron', teaCtx.inventory, allNodeIds, teaCtx).routes
            .length,
          `Saffron must unlock from ${origin} with guardia_azafran_agua`
        ).toBeGreaterThanOrEqual(1);
      }
    });

    it('gates Route 9 and Route 2 East (Diglett) behind HM Corte', () => {
      expect(rawEdgesById.get('kanto_r9')?.gate).toBeDefined();
      expect(rawEdgesById.get('kanto_r2_diglett')?.gate).toBeDefined();

      const emptyCtx = makeGateContext();
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'route_kanto_r9',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes
      ).toHaveLength(0);
      expect(
        findAdventureRoutes(
          graph,
          'pewter',
          'route_kanto_r2_diglett',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes
      ).toHaveLength(0);

      const cutCtx = makeGateContext({
        inventory: { ...DEFAULT_SANDBOX_INVENTORY, Corte: true }
      });
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'route_kanto_r9',
          cutCtx.inventory,
          allNodeIds,
          cutCtx
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
      expect(
        findAdventureRoutes(
          graph,
          'pewter',
          'route_kanto_r2_diglett',
          cutCtx.inventory,
          allNodeIds,
          cutCtx
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
    });

    it('gates Route 23 (8 badges + Surf), Victory Road (Fuerza), and Cerulean Cave (Surf + liga_desbloqueada)', () => {
      expect(rawEdgesById.get('kanto_r23s')?.gate).toBeDefined();
      expect(rawEdgesById.get('kanto_r23n')?.gate).toBeDefined();
      expect(rawEdgesById.get('kanto_cerulean_cave_canal')?.gate).toBeDefined();

      const sevenBadgesSurf = makeGateContext({
        badgeCount: 7,
        inventory: { ...DEFAULT_SANDBOX_INVENTORY, Surf: true }
      });
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'victory_road',
          sevenBadgesSurf.inventory,
          allNodeIds,
          sevenBadgesSurf
        ).routes
      ).toHaveLength(0);

      const eightBadgesNoSurf = makeGateContext({ badgeCount: 8 });
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'victory_road',
          eightBadgesNoSurf.inventory,
          allNodeIds,
          eightBadgesNoSurf
        ).routes
      ).toHaveLength(0);

      const eightBadgesSurf = makeGateContext({
        badgeCount: 8,
        inventory: { ...DEFAULT_SANDBOX_INVENTORY, Surf: true }
      });
      expect(
        findAdventureRoutes(
          graph,
          'viridian',
          'victory_road',
          eightBadgesSurf.inventory,
          allNodeIds,
          eightBadgesSurf
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
      // Victory Road -> Indigo Plateau requires Fuerza
      expect(
        findAdventureRoutes(
          graph,
          'victory_road',
          'indigo',
          eightBadgesSurf.inventory,
          allNodeIds,
          eightBadgesSurf
        ).routes
      ).toHaveLength(0);

      const withStrength = makeGateContext({
        badgeCount: 8,
        inventory: { ...DEFAULT_SANDBOX_INVENTORY, Surf: true, Fuerza: true }
      });
      expect(
        findAdventureRoutes(
          graph,
          'victory_road',
          'indigo',
          withStrength.inventory,
          allNodeIds,
          withStrength
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      // Cerulean Cave requires Surf + liga_desbloqueada
      const surfOnly = makeGateContext({
        inventory: { ...DEFAULT_SANDBOX_INVENTORY, Surf: true }
      });
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'cerulean_cave',
          surfOnly.inventory,
          allNodeIds,
          surfOnly
        ).routes
      ).toHaveLength(0);

      const postLeagueSurf = makeGateContext({
        inventory: { ...DEFAULT_SANDBOX_INVENTORY, Surf: true },
        storyFlags: new Set(['liga_desbloqueada'])
      });
      expect(
        findAdventureRoutes(
          graph,
          'cerulean',
          'cerulean_cave',
          postLeagueSurf.inventory,
          allNodeIds,
          postLeagueSurf
        ).routes.length
      ).toBeGreaterThanOrEqual(1);
    });

    it('gates Safari Zone (pase_safari), Vermilion Port S.S. Anne (ticket_ss_anne), and Surf sea/river routes', () => {
      const safariEdge = rawEdgesById.get('kanto_fuchsia_safari');
      expect(safariEdge?.gate?.conditions).toContainEqual({
        kind: 'item',
        itemId: 'pase_safari'
      });

      const portEdge = rawEdgesById.get('kanto_vermilion_port_link');
      expect(portEdge?.gate?.conditions).toContainEqual({
        kind: 'item',
        itemId: 'ticket_ss_anne'
      });

      const emptyCtx = makeGateContext();
      expect(
        findAdventureRoutes(
          graph,
          'vermilion',
          'port_harbor_dock',
          emptyCtx.inventory,
          allNodeIds,
          emptyCtx
        ).routes
      ).toHaveLength(0);

      const withTicket = makeGateContext({ keyItems: new Set(['ticket_ss_anne']) });
      expect(
        findAdventureRoutes(
          graph,
          'vermilion',
          'port_harbor_dock',
          withTicket.inventory,
          allNodeIds,
          withTicket
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      for (const seaId of [
        'kanto_r19_sea',
        'kanto_r20_east_sea',
        'kanto_r20_west_sea',
        'kanto_r21_sea',
        'kanto_r10_river'
      ] as const) {
        expect(
          rawEdgesById.get(seaId)?.gate?.conditions,
          `Missing explicit Surf gate on ${seaId}`
        ).toContainEqual({ kind: 'hm', hmId: 'Surf' });
      }
    });

    it('gates Route 3 east of Pewter behind Boulder Badge (min_badges: 1) and bakes all 7 user obstaclePosition coordinates', () => {
      const r3 = rawEdgesById.get('kanto_r3');
      expect(r3?.gate?.conditions).toContainEqual({ kind: 'min_badges', count: 1 });

      const emptyCtx = makeGateContext();
      expect(
        findAdventureRoutes(graph, 'pewter', 'mt_moon', emptyCtx.inventory, allNodeIds, emptyCtx)
          .routes
      ).toHaveLength(0);

      const oneBadgeCtx = makeGateContext({ badgeCount: 1 });
      expect(
        findAdventureRoutes(
          graph,
          'pewter',
          'mt_moon',
          oneBadgeCtx.inventory,
          allNodeIds,
          oneBadgeCtx
        ).routes.length
      ).toBeGreaterThanOrEqual(1);

      const expectedPositions = [
        ['kanto_r2_diglett', { x: 104, y: 82 }],
        ['kanto_r5_gate_link', { x: 230, y: 134 }],
        ['kanto_r6_gate_link', { x: 230, y: 182 }],
        ['kanto_r7_gate_link', { x: 199, y: 158 }],
        ['kanto_r8_gate_link', { x: 259, y: 158 }],
        ['kanto_r9', { x: 249, y: 78 }],
        ['kanto_r11_gate_link', { x: 328, y: 230 }],
        ['kanto_r12_south', { x: 328, y: 230 }],
        ['kanto_r16', { x: 138, y: 158 }],
        ['kanto_r18_west', { x: 130, y: 300 }],
        ['kanto_r23s', { x: 34, y: 108 }],
        ['kanto_r23n', { x: 42, y: 75 }],
        ['kanto_fuchsia_safari', { x: 233, y: 281 }],
        ['kanto_vermilion_port_link', { x: 229, y: 251 }],
        ['kanto_cerulean_cave_canal', { x: 202, y: 42 }]
      ] as const;

      for (const [edgeId, pos] of expectedPositions) {
        expect(
          rawEdgesById.get(edgeId)?.gate?.obstaclePosition,
          `Expected canonical obstaclePosition on ${edgeId}`
        ).toEqual(pos);
      }
    });

    it('enforces all 7 Kanto buildingGates and dynamic Route 16 Fly House Cut obstacle', () => {
      const emptyCtx = makeGateContext();
      const lockedObstacles = resolveActiveRouteGateObstacles(graph, emptyCtx);

      // Route 16 Fly House dynamic Cut obstacle at (144, 152) with zero static prop
      expect(
        kanto.wilderness.props.some(
          (p) => p.x === 144 && p.y === 152 && p.prefabFile === 'poke_tree_cuttable.png'
        )
      ).toBe(false);
      expect(
        lockedObstacles.some(
          (o) => o.gridX === 144 && o.gridY === 152 && o.prefabFile === 'poke_tree_cuttable.png'
        )
      ).toBe(true);

      const cutCtx = makeGateContext({
        inventory: { ...EMPTY_INVENTORY, Corte: true }
      });
      const afterCutObstacles = resolveActiveRouteGateObstacles(graph, cutCtx);
      expect(afterCutObstacles.some((o) => o.gridX === 144 && o.gridY === 152)).toBe(false);

      // All 7 iconic Kanto city building gates
      const buildingExpectations = [
        {
          cityId: 'vermilion',
          buildingType: 'gym',
          unlock: cutCtx,
          expectedPos: { x: 222, y: 232 }
        },
        {
          cityId: 'celadon',
          buildingType: 'gym',
          unlock: cutCtx,
          expectedPos: { x: 150, y: 163 }
        },
        {
          cityId: 'viridian',
          buildingType: 'gym',
          unlock: makeGateContext({
            badgeCount: 7,
            storyFlags: new Set(['silph_co_liberada'])
          }),
          expectedPos: { x: 83, y: 181 }
        },
        {
          cityId: 'cinnabar',
          buildingType: 'gym',
          unlock: makeGateContext({ keyItems: new Set(['llave_secreta']) }),
          expectedPos: { x: 101, y: 341 }
        },
        {
          cityId: 'lavender',
          buildingType: 'tower',
          unlock: makeGateContext({ keyItems: new Set(['silph_scope']) }),
          expectedPos: { x: 335, y: 169 }
        },
        {
          cityId: 'saffron',
          buildingType: 'corp_tower',
          unlock: makeGateContext({ storyFlags: new Set(['torre_pokemon_libre']) }),
          expectedPos: { x: 230, y: 162 }
        },
        {
          cityId: 'saffron',
          buildingType: 'gym',
          unlock: makeGateContext({ storyFlags: new Set(['silph_co_liberada']) }),
          expectedPos: { x: 243, y: 171 }
        }
      ] as const;

      for (const spec of buildingExpectations) {
        const cityNode = graph.nodesById.get(spec.cityId);
        expect(cityNode, `Expected Kanto city "${spec.cityId}"`).toBeDefined();
        const hotspot = extractCityBuildingHotspots(cityNode!).find(
          (h) => h.buildingType === spec.buildingType
        );
        expect(hotspot?.gate, `Expected gate on ${spec.cityId}.${spec.buildingType}`).toBeDefined();
        const building = cityNode!.urbanLayout?.buildings.find((b) => b.type === spec.buildingType);
        expect(building, `Expected ${spec.buildingType} in ${spec.cityId}`).toBeDefined();
        if (spec.expectedPos) {
          expect(
            building!.gate?.obstaclePosition,
            `Expected canonical obstaclePosition on ${spec.cityId}.${spec.buildingType}`
          ).toEqual(spec.expectedPos);
        }
        const obsX = building!.gate?.obstaclePosition?.x ?? building!.doorX;
        const obsY = building!.gate?.obstaclePosition?.y ?? building!.doorY;
        expect(
          lockedObstacles.some((o) => o.gridX === obsX && o.gridY === obsY),
          `Expected active locked obstacle for ${spec.cityId}.${spec.buildingType} at (${obsX},${obsY})`
        ).toBe(true);
        const unlockedObstacles = resolveActiveRouteGateObstacles(graph, spec.unlock);
        expect(
          unlockedObstacles.some((o) => o.gridX === obsX && o.gridY === obsY),
          `Expected obstacle for ${spec.cityId}.${spec.buildingType} to clear when unlocked`
        ).toBe(false);
      }

      // Verify baked Cerulean Cave / Route 24 water basin, north tall grass, fences & Route 2 boulder
      expect(kanto.continent.terrainMatrix[47]?.[215]).toBe('water');
      expect(kanto.continent.terrainMatrix[37]?.[220]).toBe('water');
      expect(kanto.wilderness.tallGrassGrid[32]?.[218]).toBe(true);
      expect(
        kanto.wilderness.props.some(
          (p) =>
            p.x === 149 &&
            p.y === 163 &&
            p.type === 'fence_h' &&
            p.prefabFile === 'poke_fence_white_h_mid.png'
        )
      ).toBe(true);
      expect(
        kanto.wilderness.props.some(
          (p) =>
            p.x === 151 &&
            p.y === 163 &&
            p.type === 'fence_h' &&
            p.prefabFile === 'poke_fence_white_h_mid.png'
        )
      ).toBe(true);
      expect(
        kanto.wilderness.props.some(
          (p) =>
            p.x === 158 &&
            p.y === 163 &&
            p.type === 'fence_h' &&
            p.prefabFile === 'poke_fence_white_corner_tr.png'
        )
      ).toBe(true);
      for (let fy = 164; fy <= 170; fy++) {
        expect(
          kanto.wilderness.props.some(
            (p) =>
              p.x === 158 &&
              p.y === fy &&
              p.type === 'fence_v' &&
              p.prefabFile === 'poke_fence_white_v_right.png'
          ),
          `Expected Celadon Gym east fence at (158,${fy}) to survive road sanitization`
        ).toBe(true);
      }
      expect(
        kanto.wilderness.props.some(
          (p) =>
            p.x === 249 &&
            p.y === 74 &&
            p.type === 'fence_v' &&
            p.prefabFile === 'poke_fence_white_v_left.png'
        )
      ).toBe(true);
      expect(
        kanto.wilderness.props.some(
          (p) =>
            p.x === 104 &&
            p.y === 83 &&
            p.type === 'boulder' &&
            p.prefabFile === 'poke_rock_boulder_mossy_1.png'
        )
      ).toBe(true);
    });
  });

  describe('Canonical Kanto Fishing Parity', () => {
    it('enables fishing on all canonical fishable Kanto cities, caves, and routes', () => {
      const canonicalFishableNodeIds = [
        // Cities & Landmarks
        'pallet',
        'viridian',
        'cerulean',
        'vermilion',
        'celadon',
        'fuchsia',
        'cinnabar',
        'power_plant',
        // Caves
        'seafoam_islands',
        'cerulean_cave',
        // Routes
        'route_kanto_r4',
        'route_kanto_r6',
        'route_kanto_r10_river',
        'route_kanto_r11',
        'route_kanto_r12_north',
        'route_kanto_r12_south',
        'route_kanto_r13',
        'route_kanto_r18_west',
        'route_kanto_r19_sea',
        'route_kanto_r20_east_sea',
        'route_kanto_r20_west_sea',
        'route_kanto_r21_sea',
        'route_kanto_r22',
        'route_kanto_r23s',
        'route_kanto_r24',
        'route_kanto_r25'
      ] as const;

      for (const nodeId of canonicalFishableNodeIds) {
        const node = graph.nodesById.get(nodeId);
        expect(
          node,
          `Expected Kanto node "${nodeId}" to exist in AdventureWorldGraph`
        ).toBeDefined();
        expect(node!.hasWaterHunt, `Expected "${nodeId}" to have hasWaterHunt === true`).toBe(true);
        const fishPlan = compileWildHuntEntryPlan(graph, node!, 'fishing', {
          allowSurf: true,
          hasBike: false
        });
        expect(
          fishPlan,
          `Expected "${nodeId}" to resolve a valid fishing spot via compileWildHuntEntryPlan`
        ).not.toBeNull();
      }
    });

    it('keeps non-fishable Kanto cities strictly dry', () => {
      for (const dryCityId of ['pewter', 'lavender', 'saffron', 'indigo'] as const) {
        const node = graph.nodesById.get(dryCityId);
        expect(node, `Expected dry Kanto city "${dryCityId}"`).toBeDefined();
        expect(
          node!.hasWaterHunt,
          `Expected non-fishable Kanto city "${dryCityId}" to have hasWaterHunt === false`
        ).toBe(false);
      }
    });
  });
});
