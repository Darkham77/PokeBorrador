import assert from 'node:assert/strict';

import { describe, expect, it } from 'vite-plus/test';

import {
  buildAdventureWorldGraph,
  compileAdventureTravelLegs,
  compileWildHuntEntryPlan,
  compileWildHuntReturnPlan,
  extractCityBuildingHotspots,
  findAdventureRoutes,
  getAdjacentAdventureButtons,
  pickNextWildHuntStep,
  resolveAdventureMapKey,
  resolveAdventureNodeLocationBoxes
} from '../../logic/adventure/continentAdventureGraph.ts';
import { buildDefaultGateContext } from '../../logic/adventure/routeGateEvaluator.ts';
import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';
import {
  parseProjectJson,
  serializeProjectJson,
  type ContinentProjectExportPayload
} from '../../logic/map/continent/regionalPersistenceHelper.ts';
import { generateParcelBoxWorld } from '../../logic/map/parcelBoxWorldEngine.ts';
import type { AdventureInventoryState } from '../../types/adventure/continentAdventureTypes.ts';

function createInventory(
  overrides: Partial<AdventureInventoryState> = {}
): AdventureInventoryState {
  return {
    Corte: false,
    Surf: false,
    Fuerza: false,
    Torbellino: false,
    Cascada: false,
    Flauta: false,
    Medallas: false,
    Vuelo: false,
    Bicicleta: false,
    ...overrides
  };
}

describe('Continent Adventure Graph & Real-Road Compiler', () => {
  it('preserves canonicalPresetId across persistence JSON serialization', () => {
    const payload: ContinentProjectExportPayload = {
      id: 'proj_kanto_test',
      name: 'Kanto Guardado',
      updatedAt: 1700000000000,
      canonicalPresetId: 'kanto',
      seed: 151,
      mapDimension: 400,
      oceanWaterPercentage: 0.35,
      mountainPercentage: 0.22,
      lakeCount: 3,
      poiTargetCount: 12,
      allowBridges: true,
      pois: [],
      routes: []
    };

    const parsed = parseProjectJson(serializeProjectJson(payload));
    expect(parsed).not.toBeNull();
    expect(parsed?.canonicalPresetId).toBe('kanto');

    const malformed = JSON.stringify({ ...payload, canonicalPresetId: 'sinnoh_invalid' });
    const parsedInvalid = parseProjectJson(malformed);
    expect(parsedInvalid?.canonicalPresetId).toBeUndefined();
  });

  describe('Canonical Kanto 400x400 Real World Integration', () => {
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
      wilderness: kanto.wilderness
    });

    it('anchors Pallet Town as start node on its central road and indexes settlements with buildings', () => {
      assert.strictEqual(graph.startNodeId, 'pallet');
      assert.strictEqual(graph.widthTiles, 400);
      assert.strictEqual(graph.heightTiles, 400);
      expect(graph.nodes.length).toBeGreaterThanOrEqual(13);

      const pallet = graph.nodesById.get('pallet')!;
      const palletStreets = pallet.urbanLayout?.internalStreets ?? [];
      expect(palletStreets.some((s) => s.x === pallet.gridX && s.y === pallet.gridY)).toBe(true);

      const viridian = graph.nodesById.get('viridian');
      expect(viridian).toBeDefined();
      const viridianStreets = viridian!.urbanLayout?.internalStreets ?? [];
      expect(viridianStreets.some((s) => s.x === viridian!.gridX && s.y === viridian!.gridY)).toBe(
        true
      );
      const hotspots = extractCityBuildingHotspots(viridian!);
      const actionKinds = new Set(hotspots.map((h) => h.actionKind));
      expect(actionKinds.has('heal')).toBe(true);
      expect(actionKinds.has('gym_battle')).toBe(true);
      expect(actionKinds.has('shop')).toBe(true);
    });

    it('blocks Surf sea routes until player has Surf, while keeping bridges walkable', () => {
      const allIds = new Set(graph.nodes.map((n) => n.id));
      const noSurf = createInventory({ Bicicleta: true, Surf: false });
      const withSurf = createInventory({ Bicicleta: true, Surf: true, Vuelo: true });

      const blockedResult = findAdventureRoutes(graph, 'pallet', 'cinnabar', noSurf, allIds);
      expect(blockedResult.routes).toHaveLength(0);
      expect(blockedResult.blockedByHm).toBe('Surf');

      const allowedResult = findAdventureRoutes(graph, 'pallet', 'cinnabar', withSurf, allIds);
      expect(allowedResult.routes.length).toBeGreaterThanOrEqual(2);
      expect(allowedResult.routes.some((r) => !r.isFly && r.waterRatio > 0)).toBe(true);
      expect(allowedResult.routes.some((r) => r.isFly)).toBe(true);

      // Vermilion -> Lavender / Fuchsia bridge routes must not require Surf (only Pokéflauta for Snorlax)
      const noSurfWithFlute = createInventory({ Bicicleta: true, Surf: false, Flauta: true });
      const bridgeResult = findAdventureRoutes(
        graph,
        'vermilion',
        'fuchsia',
        noSurfWithFlute,
        allIds
      );
      expect(bridgeResult.routes.length).toBeGreaterThanOrEqual(1);
    });

    it('compiles bidirectional waypoint legs without diagonals, preserving Surf water vs land legs', () => {
      const allIds = new Set(graph.nodes.map((n) => n.id));
      const withSurf = createInventory({ Surf: true, Bicicleta: false });

      // Forward trip: Pallet -> Cinnabar (includes sea route waypoints)
      const seaPlan = findAdventureRoutes(graph, 'pallet', 'cinnabar', withSurf, allIds);
      const groundSeaRoute = seaPlan.routes.find((r) => !r.isFly)!;
      expect(groundSeaRoute.waypoints.length).toBeGreaterThan(2);

      const compiledSea = compileAdventureTravelLegs(graph, groundSeaRoute, false);
      expect(compiledSea.legs.length).toBeGreaterThan(1);
      expect(compiledSea.legs.some((l) => l.kind === 'surf' && l.terrain === 'water')).toBe(true);
      for (const leg of compiledSea.legs) {
        if (leg.kind !== 'cave_warp' && leg.kind !== 'fly') {
          const dx = Math.abs(leg.endX - leg.startX);
          const dy = Math.abs(leg.endY - leg.startY);
          assert.strictEqual(dx > 0 && dy > 0, false, 'Walk/Surf legs must stay orthogonal');
        }
      }

      // Reverse trip: Viridian -> Pallet must end at Pallet pixel coords, not Viridian
      const reversePlan = findAdventureRoutes(
        graph,
        'viridian',
        'pallet',
        createInventory(),
        allIds
      );
      const reverseRoute = reversePlan.routes[0]!;
      const compiledReverse = compileAdventureTravelLegs(graph, reverseRoute, false);
      const firstLeg = compiledReverse.legs[0]!;
      const lastLeg = compiledReverse.legs[compiledReverse.legs.length - 1]!;
      const viridian = graph.nodesById.get('viridian')!;
      const pallet = graph.nodesById.get('pallet')!;

      expect(Math.round(firstLeg.startX)).toBe(Math.round(viridian.pixelX));
      expect(Math.round(firstLeg.startY)).toBe(Math.round(viridian.pixelY));
      expect(Math.round(lastLeg.endX)).toBe(Math.round(pallet.pixelX));
      expect(Math.round(lastLeg.endY)).toBe(Math.round(pallet.pixelY));
    });

    it('computes adjacent directional navigation buttons for HUD', () => {
      const discovered = new Set(['pallet']);
      const buttons = getAdjacentAdventureButtons(graph, 'pallet', discovered, createInventory());
      expect(buttons.length).toBeGreaterThanOrEqual(1);
      expect(buttons.some((b) => b.direction === 'N' || b.direction === 'S')).toBe(true);
    });

    it('anchors unified cave massif portals on flat ground directly below the mountain mouth', () => {
      expect(graph.nodesById.get('mt_moon_entry')).toBeUndefined();
      expect(graph.nodesById.get('mt_moon_exit')).toBeUndefined();

      const mtMoon = graph.nodesById.get('mt_moon');
      expect(mtMoon).toBeDefined();
      expect(mtMoon!.isUnifiedCaveMassif).toBe(true);

      const anchors = Object.values(mtMoon!.portalAnchorsByNeighbor ?? {});
      expect(anchors.length).toBeGreaterThanOrEqual(2);
      for (const anchor of anchors) {
        expect(kanto.continent.heightmap[anchor.mouthY]?.[anchor.mouthX]).toBe(0);
        expect(
          kanto.continent.heightmap[anchor.mouthY - 1]?.[anchor.mouthX]
        ).toBeGreaterThanOrEqual(1);
      }
    });

    it('routes Cerulean north directly across Nugget Bridge tiles instead of dodging east', () => {
      const allIds = new Set(graph.nodes.map((n) => n.id));
      const plan = findAdventureRoutes(
        graph,
        'cerulean',
        'bills_house',
        createInventory({ Bicicleta: true }),
        allIds
      );
      expect(plan.routes.length).toBeGreaterThanOrEqual(1);
      const route = plan.routes[0]!;

      let bridgeTilesTraversed = 0;
      for (const wp of route.waypoints) {
        if (kanto.routeNetwork.bridgeGrid[wp.y]?.[wp.x]) {
          bridgeTilesTraversed++;
        }
      }
      expect(bridgeTilesTraversed).toBeGreaterThanOrEqual(10);
    });

    it('contracts gates and junctions so Red stops at route midpoints instead', () => {
      // Zero gatehouses or junctions may remain as playable stops
      expect(graph.nodes.some((n) => n.type === 'route_gate')).toBe(false);
      expect(graph.nodes.some((n) => n.type === 'route_junction')).toBe(false);

      // Pallet Town's north neighbor must be Ruta 1 midpoint stop, not Viridian directly
      const palletNeighbors = (graph.adjacency.get('pallet') ?? []).map((e) =>
        graph.nodesById.get(e.neighborId)
      );
      const ruta1Stop = palletNeighbors.find((n) => n?.role === 'route_stop');
      expect(ruta1Stop).toBeDefined();
      expect(ruta1Stop!.name).toContain('Ruta 1');

      // Ruta 1 stop must connect back to pallet and forward to viridian
      const r1NeighborIds = new Set(
        (graph.adjacency.get(ruta1Stop!.id) ?? []).map((e) => e.neighborId)
      );
      expect(r1NeighborIds.has('pallet')).toBe(true);
      expect(r1NeighborIds.has('viridian')).toBe(true);

      // Cerulean -> Saffron must pass smoothly through gate_saffron_north once guard has tea/water
      const allIds = new Set(graph.nodes.map((n) => n.id));
      const saffronGateCtx = {
        ...buildDefaultGateContext(createInventory()),
        storyFlags: new Set(['guardia_azafran_agua'] as const)
      };
      const r5Plan = findAdventureRoutes(
        graph,
        'cerulean',
        'saffron',
        saffronGateCtx.inventory,
        allIds,
        saffronGateCtx
      );
      expect(r5Plan.routes.length).toBeGreaterThanOrEqual(1);
      expect(r5Plan.routes[0]!.nodeIds.some((id) => id.includes('kanto_r5'))).toBe(true);

      const compiledR5 = compileAdventureTravelLegs(graph, r5Plan.routes[0]!, true);
      expect(compiledR5.legs.some((l) => l.kind === 'gate_pass')).toBe(true);
    });

    it('binds tall grass to route stops and compiles continuous hunt entry/step/return legs', () => {
      const palletNeighbors = (graph.adjacency.get('pallet') ?? []).map((e) =>
        graph.nodesById.get(e.neighborId)
      );
      const ruta1Stop = palletNeighbors.find((n) => n?.role === 'route_stop')!;
      expect(ruta1Stop.hasTallGrass).toBe(true);
      expect(ruta1Stop.tallGrassTiles.length).toBeGreaterThan(0);

      const entryPlan = compileWildHuntEntryPlan(graph, ruta1Stop, 'tall_grass', {
        allowSurf: false,
        hasBike: false
      });
      expect(entryPlan).not.toBeNull();
      expect(entryPlan!.legs.length).toBeGreaterThan(0);

      const entryTile = entryPlan!.targetTile;
      expect(kanto.wilderness.tallGrassGrid[entryTile.y]?.[entryTile.x]).toBe(true);

      const nextStep = pickNextWildHuntStep(ruta1Stop, 'tall_grass', entryTile, null, 0);
      expect(nextStep).not.toBeNull();
      expect(kanto.wilderness.tallGrassGrid[nextStep!.y]?.[nextStep!.x]).toBe(true);
      const manhattan = Math.abs(nextStep!.x - entryTile.x) + Math.abs(nextStep!.y - entryTile.y);
      expect(manhattan).toBe(1);

      const returnPlan = compileWildHuntReturnPlan(graph, ruta1Stop, nextStep!, {
        allowSurf: false,
        hasBike: false
      });
      expect(returnPlan.legs.length).toBeGreaterThan(0);
      const finalLeg = returnPlan.legs[returnPlan.legs.length - 1]!;
      expect(Math.round(finalLeg.endX)).toBe(Math.round(ruta1Stop.pixelX));
      expect(Math.round(finalLeg.endY)).toBe(Math.round(ruta1Stop.pixelY));
    });
  });

  describe('Procedural 256x256 World Integration', () => {
    it('picks deterministic start POI and compiles valid legs on procedural worlds', () => {
      const world = generateParcelBoxWorld({ seed: 2026, size: 256 });
      const graph = buildAdventureWorldGraph({
        mapKey: resolveAdventureMapKey({
          seed: 2026,
          dimension: 256,
          projectName: 'Procedural 2026'
        }),
        continent: world.continent,
        pois: world.pois,
        routes: world.routeNetwork.edges,
        bridgeGrid: world.routeNetwork.bridgeGrid
      });

      expect(graph.startNodeId.length).toBeGreaterThan(0);
      const adj = graph.adjacency.get(graph.startNodeId) ?? [];
      expect(adj.length).toBeGreaterThan(0);

      const targetId = adj[0]!.neighborId;
      const discovered = new Set([graph.startNodeId, targetId]);
      const search = findAdventureRoutes(
        graph,
        graph.startNodeId,
        targetId,
        createInventory({ Surf: true, Bicicleta: true }),
        discovered
      );
      expect(search.routes.length).toBeGreaterThanOrEqual(1);

      const compiled = compileAdventureTravelLegs(graph, search.routes[0]!, true);
      expect(compiled.legs.length).toBeGreaterThan(0);
      expect(compiled.totalDurationSec).toBeGreaterThan(0);
    });

    it('resolves clickable parcel boxes for both current settlements and route stops', () => {
      const kanto = buildCanonicalRegionMap('kanto');
      const graph = buildAdventureWorldGraph({
        mapKey: 'kanto',
        continent: kanto.continent,
        pois: kanto.pois,
        routes: kanto.routeNetwork.edges,
        bridgeGrid: kanto.routeNetwork.bridgeGrid,
        pathGrid: kanto.routeNetwork.pathGrid,
        maritimeRockObstacles: kanto.routeNetwork.maritimeRockObstacles,
        wilderness: kanto.wilderness,
        ledges: kanto.ledges,
        npcs: kanto.npcs
      });

      const pallet = graph.nodesById.get('pallet')!;
      const palletBoxes = resolveAdventureNodeLocationBoxes({
        node: pallet,
        pois: kanto.pois,
        routes: kanto.routeNetwork.edges
      });
      expect(palletBoxes.length).toBeGreaterThanOrEqual(1);
      expect(
        palletBoxes.some(
          (b) =>
            pallet.gridX >= b.x &&
            pallet.gridX < b.x + b.w &&
            pallet.gridY >= b.y &&
            pallet.gridY < b.y + b.h
        )
      ).toBe(true);

      const r13 = graph.nodesById.get('route_kanto_r13')!;
      const r13Boxes = resolveAdventureNodeLocationBoxes({
        node: r13,
        pois: kanto.pois,
        routes: kanto.routeNetwork.edges
      });
      expect(r13Boxes.length).toBeGreaterThanOrEqual(1);
      expect(
        r13Boxes.some(
          (b) =>
            r13.gridX >= b.x && r13.gridX < b.x + b.w && r13.gridY >= b.y && r13.gridY < b.y + b.h
        )
      ).toBe(true);
    });
  });
});
