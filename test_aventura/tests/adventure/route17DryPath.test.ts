import { describe, expect, it } from 'vite-plus/test';

import {
  buildAdventureWorldGraph,
  compileAdventureTravelLegs,
  findAdventureRoutes,
  resolveAdventureMapKey
} from '../../logic/adventure/continentAdventureGraph.ts';
import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';
import type { AdventureInventoryState } from '../../types/adventure/continentAdventureTypes.ts';

function createInventory(
  overrides: Partial<AdventureInventoryState> = {}
): AdventureInventoryState {
  return {
    Corte: true,
    Surf: true,
    Fuerza: true,
    Torbellino: true,
    Cascada: true,
    Flauta: true,
    Medallas: true,
    Vuelo: false,
    Bicicleta: true,
    ...overrides
  };
}

describe('Canonical Kanto Route 17 Cycling Road dry path & non-sea route stops', () => {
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
  const fullInv = createInventory({ Surf: true, Bicicleta: true });
  const dryInv = createInventory({ Surf: false, Bicicleta: true });

  it('parks Route 17 (Cycling Road) stop node on dry road/bridge, never on unbridged water', () => {
    const r17Node = graph.nodes.find((n) => n.role === 'route_stop' && n.id.includes('kanto_r17'));
    expect(r17Node).toBeDefined();
    expect(r17Node!.isOnWater).toBe(false);
    expect(graph.navGrid.isOpenWater(r17Node!.gridX, r17Node!.gridY)).toBe(false);
    expect(graph.navGrid.isSolidBlocked(r17Node!.gridX, r17Node!.gridY)).toBe(false);
    expect(
      graph.navGrid.isStreet(r17Node!.gridX, r17Node!.gridY) ||
        graph.navGrid.isBridge(r17Node!.gridX, r17Node!.gridY)
    ).toBe(true);
  });

  it('routes Ruta 16 <-> Ruta 17 and Ruta 18 <-> Ruta 17 strictly on dry land/bridge with or without Surf', () => {
    const r16Node = graph.nodes.find((n) => n.role === 'route_stop' && n.id.includes('kanto_r16'));
    const r17Node = graph.nodes.find((n) => n.role === 'route_stop' && n.id.includes('kanto_r17'));
    const r18Node = graph.nodes.find((n) => n.role === 'route_stop' && n.id.includes('kanto_r18'));

    expect(r16Node).toBeDefined();
    expect(r17Node).toBeDefined();
    expect(r18Node).toBeDefined();

    const pairs = [
      ['Ruta 16 -> Ruta 17', r16Node!.id, r17Node!.id],
      ['Ruta 18 -> Ruta 17', r18Node!.id, r17Node!.id],
      ['Ruta 17 -> Ruta 16', r17Node!.id, r16Node!.id],
      ['Ruta 17 -> Ruta 18', r17Node!.id, r18Node!.id]
    ] as const;

    for (const [invLabel, inv] of [
      ['with Surf', fullInv],
      ['without Surf', dryInv]
    ] as const) {
      for (const [label, fromId, toId] of pairs) {
        const search = findAdventureRoutes(graph, fromId, toId, inv, allNodeIds);
        expect(
          search.routes.length,
          `${label} (${invLabel}) should find a route`
        ).toBeGreaterThanOrEqual(1);
        const bestRoute = search.routes[0]!;
        expect(bestRoute.waterRatio, `${label} (${invLabel}) waterRatio must be 0`).toBe(0);

        const unbridgedWaterWaypoints = bestRoute.waypoints.filter((wp) =>
          graph.navGrid.isOpenWater(wp.x, wp.y)
        );
        expect(
          unbridgedWaterWaypoints,
          `${label} (${invLabel}) must have zero unbridged water waypoints`
        ).toHaveLength(0);

        const compiled = compileAdventureTravelLegs(graph, bestRoute, true);
        expect(compiled.legs.length).toBeGreaterThan(0);
        const waterLegs = compiled.legs.filter((l) => l.terrain === 'water' || l.kind === 'surf');
        expect(waterLegs, `${label} (${invLabel}) must have zero water/surf legs`).toHaveLength(0);

        const r17Staircases: string[] = [];
        for (let i = 1; i < compiled.legs.length; i++) {
          const prev = compiled.legs[i - 1]!;
          const leg = compiled.legs[i]!;
          const nextLeg = compiled.legs[i + 1];
          const prevPrevLeg = compiled.legs[i - 2];
          const adjacentToGate = nextLeg?.kind === 'gate_pass' || prevPrevLeg?.kind === 'gate_pass';
          if (
            !adjacentToGate &&
            prev.kind === leg.kind &&
            prev.lengthPx <= 32 &&
            leg.lengthPx <= 32 &&
            prev.direction !== leg.direction
          ) {
            r17Staircases.push(
              `leg#${i}: ${prev.direction}(${prev.lengthPx}px)@(${prev.startX},${prev.startY})->(${prev.endX},${prev.endY}) then ${leg.direction}(${leg.lengthPx}px)->(${leg.endX},${leg.endY}) | ctx=${compiled.legs
                .slice(Math.max(0, i - 3), i + 3)
                .map((l) => `${l.direction}:${l.lengthPx}@(${l.startX},${l.startY})`)
                .join(' -> ')}`
            );
          }
        }
        expect(r17Staircases, `${label} (${invLabel}) staircase turns`).toEqual([]);
      }
    }
  });

  it('ensures NO land/bridge route stop in Canonical Kanto parks on unbridged water while preserving Surf-only rivers', () => {
    const seaOrSurfRiverIds = new Set(
      kanto.routeNetwork.edges
        .filter((e) => e.isSeaRoute || Boolean(e.name?.includes('(Surf)')))
        .map((e) => `route_${e.id}`)
    );

    const waterViolations: string[] = [];
    for (const node of graph.nodes) {
      if (node.role !== 'route_stop') continue;
      if (seaOrSurfRiverIds.has(node.id)) continue;
      const isWater = node.isOnWater || graph.navGrid.isOpenWater(node.gridX, node.gridY);
      if (isWater) {
        waterViolations.push(`${node.id} (${node.name}) at (${node.gridX},${node.gridY})`);
      }
    }

    expect(waterViolations).toEqual([]);

    // Inland Surf rivers must still require Surf (must not be broken by bridge dry-corridor logic)
    for (const riverId of ['route_kanto_r10_river', 'route_kanto_cerulean_cave_canal'] as const) {
      const riverNode = graph.nodesById.get(riverId);
      expect(riverNode, `${riverId} must exist`).toBeDefined();
      const incidentEdges = (graph.adjacency.get(riverId) ?? []).map((adj) =>
        graph.edgesById.get(adj.edgeId)!
      );
      expect(incidentEdges.some((e) => e.requiresHm === 'Surf')).toBe(true);
    }
  });
});
