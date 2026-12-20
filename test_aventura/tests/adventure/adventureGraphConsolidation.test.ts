/**
 * test_aventura/tests/adventure/adventureGraphConsolidation.test.ts
 *
 * LAYER 1 & LAYER 2 MACRO GRAPH CONSOLIDATION TEST SUITE
 *
 * Verifies across Canonical Kanto, Canonical Johto, and a Procedural World:
 *   1. Dual-portal caves collapse into 1 single unified massif POI (`isUnifiedCaveMassif: true`)
 *      with clean names (zero `(Oeste)/(Este)/(Norte)/(Sur)` duplicates) and exact per-neighbor
 *      entry/exit mouth anchors in `portalAnchorsByNeighbor`.
 *   2. Roadside `water_landmark` buildings (Daycares, Route PokéCenters, R16 Fly House with
 *      `requiresHm: 'Corte'`, R2 East houses, Moomoo Farm) and paired Saffron Underground Paths
 *      (R5↔R6, R7↔R8) are absorbed into their host route's `routeHotspots` with zero standalone
 *      clutter nodes remaining on the macro map.
 *   3. `compileAdventureTravelLegs` through unified caves (Mt. Moon, Rock Tunnel) walks into the
 *      exact entry mouth, transitions via `cave_warp` across the massif, and exits via the exact
 *      exit mouth with seamless pixel continuity, while keeping 100% reachability across Kanto & Johto.
 */

import { describe, expect, it } from 'vite-plus/test';

import {
  buildAdventureWorldGraph,
  compileAdventureTravelLegs,
  compileWildHuntEntryPlan,
  extractCityBuildingHotspots,
  findAdventureRoutes,
  resolveAdventureMapKey
} from '../../logic/adventure/continentAdventureGraph.ts';
import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';
import { generateParcelBoxWorld } from '../../logic/map/parcelBoxWorldEngine.ts';
import type {
  AdventureInventoryState,
  AdventureWorldGraph
} from '../../types/adventure/continentAdventureTypes.ts';

function createFullInventory(): AdventureInventoryState {
  return {
    Corte: true,
    Surf: true,
    Fuerza: true,
    Torbellino: true,
    Cascada: true,
    Flauta: true,
    Medallas: true,
    Vuelo: false,
    Bicicleta: true
  };
}

function collectReachableNodeIds(graph: AdventureWorldGraph): Set<string> {
  const visited = new Set<string>([graph.startNodeId]);
  const queue: string[] = [graph.startNodeId];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const adj of graph.adjacency.get(curr) ?? []) {
      if (!visited.has(adj.neighborId)) {
        visited.add(adj.neighborId);
        queue.push(adj.neighborId);
      }
    }
  }
  return visited;
}

describe('Layer 1 & Layer 2 Macro Graph Consolidation', () => {
  describe('Canonical Kanto 400x400', () => {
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
      npcs: kanto.npcs
    });

    it('collapses all 5 dual-portal Kanto caves into single unified massif POIs with zero (Oeste)/(Este) duplicates', () => {
      const kantoPairs = [
        'mt_moon',
        'rock_tunnel',
        'digletts_cave',
        'victory_road',
        'seafoam_islands'
      ] as const;

      for (const pairId of kantoPairs) {
        expect(graph.nodesById.get(`${pairId}_entry`)).toBeUndefined();
        expect(graph.nodesById.get(`${pairId}_exit`)).toBeUndefined();

        const unified = graph.nodesById.get(pairId);
        expect(unified, `Expected unified cave "${pairId}"`).toBeDefined();
        expect(unified!.isUnifiedCaveMassif).toBe(true);
        expect(unified!.name).not.toMatch(/\((?:Oeste|Este|Norte|Sur|Entrada|Salida)/i);

        const anchors = unified!.portalAnchorsByNeighbor ?? {};
        expect(Object.keys(anchors).length).toBeGreaterThanOrEqual(2);
      }

      // Single-portal cave (Cerulean Cave) remains intact without massif collapse
      const ceruleanCave = graph.nodesById.get('cerulean_cave');
      expect(ceruleanCave).toBeDefined();
      expect(ceruleanCave!.isUnifiedCaveMassif).toBeUndefined();
    });

    it('absorbs roadside Kanto buildings and Saffron Underground Paths into host routeHotspots with zero standalone clutter nodes', () => {
      const absorbedStandaloneIds = [
        'kanto_r4_pokecenter',
        'kanto_r5_daycare',
        'kanto_r16_fly_house',
        'kanto_r2_mrmime_house',
        'kanto_r2_oaks_aide_house',
        'underground_ns_entry',
        'underground_ns_exit',
        'underground_ew_entry',
        'underground_ew_exit'
      ] as const;

      for (const id of absorbedStandaloneIds) {
        expect(
          graph.nodesById.get(id),
          `Absorbed landmark/portal "${id}" must not remain a standalone map node`
        ).toBeUndefined();
      }

      // Route 4 PokéCenter
      const r4 = graph.nodesById.get('route_kanto_r4')!;
      expect(r4).toBeDefined();
      expect(r4.hasPokecenter).toBe(true);
      expect(extractCityBuildingHotspots(r4).some((h) => h.actionKind === 'heal')).toBe(true);

      // Route 5 Daycare + Underground NS (R5 -> R6)
      const r5 = graph.nodesById.get('route_kanto_r5')!;
      const r6 = graph.nodesById.get('route_kanto_r6')!;
      expect(r5).toBeDefined();
      expect(r6).toBeDefined();
      const r5Hotspots = extractCityBuildingHotspots(r5);
      expect(r5Hotspots.some((h) => h.actionKind === 'daycare')).toBe(true);
      const r5Warp = r5Hotspots.find((h) => h.actionKind === 'underground_warp');
      expect(r5Warp).toBeDefined();
      expect(r5Warp!.icon).toBe('🚇');
      expect(r5Warp!.warpTargetNodeId).toBe(r6.id);

      const r6Warp = extractCityBuildingHotspots(r6).find(
        (h) => h.actionKind === 'underground_warp'
      );
      expect(r6Warp).toBeDefined();
      expect(r6Warp!.warpTargetNodeId).toBe(r5.id);

      // Direct transit warp edge R5 <-> R6 exists for multi-hop A*/Dijkstra planning
      expect(
        graph.edges.some(
          (e) =>
            e.isTransitCaveWarp &&
            ((e.fromNodeId === r5.id && e.toNodeId === r6.id) ||
              (e.fromNodeId === r6.id && e.toNodeId === r5.id))
        )
      ).toBe(true);

      // Underground EW (R7 <-> R8)
      const r7 = graph.nodesById.get('route_kanto_r7')!;
      const r8 = graph.nodesById.get('route_kanto_r8')!;
      expect(r7).toBeDefined();
      expect(r8).toBeDefined();
      expect(
        extractCityBuildingHotspots(r7).some(
          (h) => h.actionKind === 'underground_warp' && h.warpTargetNodeId === r8.id
        )
      ).toBe(true);
      expect(
        extractCityBuildingHotspots(r8).some(
          (h) => h.actionKind === 'underground_warp' && h.warpTargetNodeId === r7.id
        )
      ).toBe(true);

      // Route 16 Fly House with requiresHm: 'Corte'
      const r16 = graph.nodesById.get('route_kanto_r16')!;
      expect(r16).toBeDefined();
      const flyHouseHotspot = extractCityBuildingHotspots(r16).find(
        (h) => h.id === 'kanto_r16_fly_house_bld'
      );
      expect(flyHouseHotspot).toBeDefined();
      expect(flyHouseHotspot!.requiresHm).toBe('Corte');

      // Route 2 East houses (Mr. Mime + Oak's Aide)
      const r2Diglett = graph.nodesById.get('route_kanto_r2_diglett')!;
      expect(r2Diglett).toBeDefined();
      const r2HotspotIds = new Set(extractCityBuildingHotspots(r2Diglett).map((h) => h.id));
      expect(r2HotspotIds.has('kanto_r2_mrmime_house_bld')).toBe(true);
      expect(r2HotspotIds.has('kanto_r2_oaks_aide_house_bld')).toBe(true);

      // Zero dead "Acceso Vía Subterránea" stops or standalone underground junctions
      const deadUndergroundStops = graph.nodes.filter(
        (n) =>
          n.name.includes('Acceso Vía Subterránea') ||
          n.id.includes('_underground_link') ||
          n.id.startsWith('junction_r5_underground') ||
          n.id.startsWith('junction_r6_underground') ||
          n.id.startsWith('junction_r7_underground') ||
          n.id.startsWith('junction_r8_underground')
      );
      expect(deadUndergroundStops.map((n) => `${n.id}:${n.name}`)).toEqual([]);
    });

    it('places unified Rock Tunnel on a mountain ridge away from Power Plant and Diglett Cave above its northern mouth away from Celadon', () => {
      const rockTunnel = graph.nodesById.get('rock_tunnel')!;
      const powerPlant = graph.nodesById.get('power_plant')!;
      expect(rockTunnel).toBeDefined();
      expect(powerPlant).toBeDefined();
      expect(kanto.continent.heightmap[rockTunnel.gridY]?.[rockTunnel.gridX] ?? 0).toBeGreaterThan(
        0
      );
      const rockToPlantDist = Math.hypot(
        rockTunnel.gridX - powerPlant.gridX,
        rockTunnel.gridY - powerPlant.gridY
      );
      expect(rockToPlantDist).toBeGreaterThanOrEqual(10);

      // Rock Tunnel northern cave entrance anchor remains intact in portalAnchorsByNeighbor
      const rockAnchors = Object.values(rockTunnel.portalAnchorsByNeighbor ?? {});
      expect(rockAnchors.some((a) => Math.hypot(a.mouthX - 321, a.mouthY - 81) <= 3)).toBe(true);

      // Diglett's Cave pin sits on mountain rock directly above its northern mouth, never over Celadon City
      const diglettCave = graph.nodesById.get('digletts_cave')!;
      const celadon = graph.nodesById.get('celadon')!;
      expect(diglettCave).toBeDefined();
      expect(celadon).toBeDefined();
      expect(
        kanto.continent.heightmap[diglettCave.gridY]?.[diglettCave.gridX] ?? 0
      ).toBeGreaterThan(0);
      expect(Math.hypot(diglettCave.gridX - 111, diglettCave.gridY - 79)).toBeLessThanOrEqual(10);
      expect(
        Math.hypot(diglettCave.gridX - celadon.gridX, diglettCave.gridY - celadon.gridY)
      ).toBeGreaterThanOrEqual(30);
    });

    it('enforces canonical Kanto cave hunt flags (Cazar on all caves; Surf strictly on Seafoam Islands & Cerulean Cave)', () => {
      const kantoWaterCaves = ['seafoam_islands', 'cerulean_cave'] as const;
      const kantoDryCaves = ['mt_moon', 'rock_tunnel', 'digletts_cave', 'victory_road'] as const;

      for (const id of kantoWaterCaves) {
        const cave = graph.nodesById.get(id);
        expect(cave, `Expected Kanto water cave "${id}"`).toBeDefined();
        expect(cave!.hasTallGrass, `${id} must allow Cazar`).toBe(true);
        expect(cave!.hasWaterHunt, `${id} must allow Surf`).toBe(true);
      }

      for (const id of kantoDryCaves) {
        const cave = graph.nodesById.get(id);
        expect(cave, `Expected Kanto dry cave "${id}"`).toBeDefined();
        expect(cave!.hasTallGrass, `${id} must allow Cazar`).toBe(true);
        expect(cave!.hasWaterHunt, `${id} must NOT allow Surf`).toBe(false);
      }
    });

    it('compiles exact entry/exit mouth transitions through Mt. Moon & Rock Tunnel and keeps 100% Kanto reachability', () => {
      const reachable = collectReachableNodeIds(graph);
      const unreachable = graph.nodes
        .filter((n) => n.type !== 'port_dock' && !reachable.has(n.id))
        .map((n) => n.id);
      expect(unreachable).toEqual([]);

      const allIds = new Set(graph.nodes.map((n) => n.id));
      const inv = createFullInventory();

      // Pewter -> Cerulean passes through unified mt_moon with entry mouth -> cave_warp -> exit mouth
      const mtMoonPlan = findAdventureRoutes(graph, 'pewter', 'cerulean', inv, allIds);
      expect(mtMoonPlan.routes.length).toBeGreaterThanOrEqual(1);
      const routeThroughMoon = mtMoonPlan.routes.find((r) => r.nodeIds.includes('mt_moon'))!;
      expect(routeThroughMoon).toBeDefined();
      expect(routeThroughMoon.caveCount).toBeGreaterThanOrEqual(1);

      const compiledMoon = compileAdventureTravelLegs(graph, routeThroughMoon, false);
      const mtMoon = graph.nodesById.get('mt_moon')!;
      const moonWarps = compiledMoon.legs.filter((l) => l.kind === 'cave_warp');
      expect(moonWarps.length).toBeGreaterThanOrEqual(2);

      // First warp enters from west mouth to massif center; second warp exits massif center to east mouth
      const entryWarp = moonWarps[0]!;
      const exitWarp = moonWarps[1]!;
      expect(Math.round(entryWarp.endX)).toBe(Math.round(mtMoon.pixelX));
      expect(Math.round(entryWarp.endY)).toBe(Math.round(mtMoon.pixelY));
      expect(Math.round(exitWarp.startX)).toBe(Math.round(mtMoon.pixelX));
      expect(Math.round(exitWarp.startY)).toBe(Math.round(mtMoon.pixelY));
      expect(Math.round(entryWarp.startX)).not.toBe(Math.round(exitWarp.endX));

      // Verify full leg-to-leg pixel continuity across the entire Pewter -> Cerulean journey
      for (let i = 1; i < compiledMoon.legs.length; i++) {
        const prev = compiledMoon.legs[i - 1]!;
        const curr = compiledMoon.legs[i]!;
        expect(Math.abs(prev.endX - curr.startX)).toBeLessThan(0.5);
        expect(Math.abs(prev.endY - curr.startY)).toBeLessThan(0.5);
      }

      // Cerulean -> Lavender passes through unified rock_tunnel
      const rockPlan = findAdventureRoutes(graph, 'cerulean', 'lavender', inv, allIds);
      const routeThroughRock = rockPlan.routes.find((r) => r.nodeIds.includes('rock_tunnel'))!;
      expect(routeThroughRock).toBeDefined();
      const compiledRock = compileAdventureTravelLegs(graph, routeThroughRock, false);
      expect(compiledRock.legs.filter((l) => l.kind === 'cave_warp').length).toBeGreaterThanOrEqual(
        2
      );
    });

    it('compiles full 3-part walk-in -> cave_warp -> walk-out underground legs for Route 5 <-> Route 6 and Route 7 <-> Route 8', () => {
      const allIds = new Set(graph.nodes.map((n) => n.id));
      const inv = createFullInventory();
      const undergroundPairs: readonly (readonly [string, string])[] = [
        ['route_kanto_r5', 'route_kanto_r6'],
        ['route_kanto_r6', 'route_kanto_r5'],
        ['route_kanto_r7', 'route_kanto_r8'],
        ['route_kanto_r8', 'route_kanto_r7']
      ];

      for (const [fromId, toId] of undergroundPairs) {
        const fromNode = graph.nodesById.get(fromId)!;
        const toNode = graph.nodesById.get(toId)!;
        expect(fromNode).toBeDefined();
        expect(toNode).toBeDefined();

        const entryHotspot = extractCityBuildingHotspots(fromNode).find(
          (h) => h.actionKind === 'underground_warp' && h.warpTargetNodeId === toId
        );
        const exitHotspot = extractCityBuildingHotspots(toNode).find(
          (h) => h.actionKind === 'underground_warp' && h.warpTargetNodeId === fromId
        );
        expect(entryHotspot, `Missing entry underground hotspot on ${fromId}`).toBeDefined();
        expect(exitHotspot, `Missing exit underground hotspot on ${toId}`).toBeDefined();

        const plan = findAdventureRoutes(graph, fromId, toId, inv, allIds);
        const undergroundRoute = plan.routes.find(
          (r) =>
            !r.isFly && r.nodeIds.length === 2 && r.nodeIds[0] === fromId && r.nodeIds[1] === toId
        );
        expect(
          undergroundRoute,
          `Expected direct underground route ${fromId} -> ${toId}`
        ).toBeDefined();

        const compiled = compileAdventureTravelLegs(graph, undergroundRoute!, false);
        const warpIndex = compiled.legs.findIndex((l) => l.kind === 'cave_warp');
        expect(
          warpIndex,
          `${fromId} -> ${toId} must walk to entry door before cave_warp`
        ).toBeGreaterThan(0);
        expect(
          warpIndex,
          `${fromId} -> ${toId} must walk out from exit door after cave_warp`
        ).toBeLessThan(compiled.legs.length - 1);

        const walkInLegs = compiled.legs.slice(0, warpIndex);
        const warpLeg = compiled.legs[warpIndex]!;
        const walkOutLegs = compiled.legs.slice(warpIndex + 1);

        expect(walkInLegs.every((l) => l.kind === 'walk' || l.kind === 'bike')).toBe(true);
        expect(walkOutLegs.every((l) => l.kind === 'walk' || l.kind === 'bike')).toBe(true);

        // Part 1: Walk from route node to entry underground house door
        const firstWalkIn = walkInLegs[0]!;
        const lastWalkIn = walkInLegs[walkInLegs.length - 1]!;
        expect(Math.round(firstWalkIn.startX)).toBe(Math.round(fromNode.pixelX));
        expect(Math.round(firstWalkIn.startY)).toBe(Math.round(fromNode.pixelY));
        expect(Math.round(lastWalkIn.endX)).toBe(Math.round(entryHotspot!.doorPixelX));
        expect(Math.round(lastWalkIn.endY)).toBe(Math.round(entryHotspot!.doorPixelY));
        expect(lastWalkIn.direction).toBe('up');

        // Part 2: Underground cave_warp from entry door to exit door
        expect(Math.round(warpLeg.startX)).toBe(Math.round(entryHotspot!.doorPixelX));
        expect(Math.round(warpLeg.startY)).toBe(Math.round(entryHotspot!.doorPixelY));
        expect(Math.round(warpLeg.endX)).toBe(Math.round(exitHotspot!.doorPixelX));
        expect(Math.round(warpLeg.endY)).toBe(Math.round(exitHotspot!.doorPixelY));

        // Part 3: Walk out of exit door south and back to destination route node
        const firstWalkOut = walkOutLegs[0]!;
        const lastWalkOut = walkOutLegs[walkOutLegs.length - 1]!;
        expect(Math.round(firstWalkOut.startX)).toBe(Math.round(exitHotspot!.doorPixelX));
        expect(Math.round(firstWalkOut.startY)).toBe(Math.round(exitHotspot!.doorPixelY));
        expect(firstWalkOut.direction).toBe('down');
        expect(Math.round(lastWalkOut.endX)).toBe(Math.round(toNode.pixelX));
        expect(Math.round(lastWalkOut.endY)).toBe(Math.round(toNode.pixelY));

        // Full pixel continuity across every leg
        for (let i = 1; i < compiled.legs.length; i++) {
          const prev = compiled.legs[i - 1]!;
          const curr = compiled.legs[i]!;
          expect(Math.abs(prev.endX - curr.startX)).toBeLessThan(0.5);
          expect(Math.abs(prev.endY - curr.startY)).toBeLessThan(0.5);
        }
      }
    });
  });

  describe('Canonical Johto 400x400', () => {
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

    it('collapses all 5 dual-portal Johto caves, absorbs Daycare R34 & Moomoo Farm R39, and keeps 100% reachability', () => {
      const johtoPairs = [
        'union_cave',
        'mt_mortar',
        'ice_path',
        'dark_cave',
        'tohjo_falls'
      ] as const;

      for (const pairId of johtoPairs) {
        expect(graph.nodesById.get(`${pairId}_entry`)).toBeUndefined();
        expect(graph.nodesById.get(`${pairId}_exit`)).toBeUndefined();

        const unified = graph.nodesById.get(pairId);
        expect(unified, `Expected unified Johto cave "${pairId}"`).toBeDefined();
        expect(unified!.isUnifiedCaveMassif).toBe(true);
        expect(unified!.name).not.toMatch(/\((?:Oeste|Este|Norte|Sur|Entrada|Salida)/i);
        expect(Object.keys(unified!.portalAnchorsByNeighbor ?? {}).length).toBeGreaterThanOrEqual(
          2
        );
      }

      // Route 34 Daycare & Route 39 Moomoo Farm absorbed into host routes
      expect(graph.nodesById.get('johto_r34_daycare')).toBeUndefined();
      expect(graph.nodesById.get('johto_r39_moomoo_farm')).toBeUndefined();

      const r34 = graph.nodesById.get('route_johto_r34')!;
      expect(r34).toBeDefined();
      expect(extractCityBuildingHotspots(r34).some((h) => h.actionKind === 'daycare')).toBe(true);

      const r39 = graph.nodesById.get('route_johto_r39')!;
      expect(r39).toBeDefined();
      expect(extractCityBuildingHotspots(r39).some((h) => h.id === 'johto_r39_moomoo_bld')).toBe(
        true
      );

      // 100% reachability from New Bark Town
      const reachable = collectReachableNodeIds(graph);
      const unreachable = graph.nodes
        .filter((n) => n.type !== 'port_dock' && !reachable.has(n.id))
        .map((n) => n.id);
      expect(unreachable).toEqual([]);
    });

    it('enforces canonical Johto cave hunt flags (Cazar on all caves; Surf on water caves, NO Surf on Ice Path)', () => {
      const johtoWaterCaves = [
        'union_cave',
        'dark_cave',
        'mt_mortar',
        'whirl_islands',
        'slowpoke_well',
        'dragons_den',
        'tohjo_falls'
      ] as const;

      for (const id of johtoWaterCaves) {
        const cave = graph.nodesById.get(id);
        expect(cave, `Expected Johto water cave "${id}"`).toBeDefined();
        expect(cave!.hasTallGrass, `${id} must allow Cazar`).toBe(true);
        expect(cave!.hasWaterHunt, `${id} must allow Surf`).toBe(true);
        expect(cave!.waterHuntTiles.length, `${id} must expose waterHuntTiles`).toBeGreaterThan(0);
        const fishingPlan = compileWildHuntEntryPlan(graph, cave!, 'fishing', {
          allowSurf: false,
          hasBike: false
        });
        expect(fishingPlan, `${id} must compile a valid cave fishing plan`).not.toBeNull();
        expect(fishingPlan!.waterTile).toBeDefined();
      }

      const icePath = graph.nodesById.get('ice_path');
      expect(icePath).toBeDefined();
      expect(icePath!.hasTallGrass).toBe(true);
      expect(icePath!.hasWaterHunt).toBe(false);
      expect(
        compileWildHuntEntryPlan(graph, icePath!, 'fishing', {
          allowSurf: false,
          hasBike: false
        })
      ).toBeNull();
    });
  });

  describe('Procedural 256x256 World', () => {
    it('collapses any procedural dual-portal tunnels into unified massif nodes with valid portal anchors', () => {
      const world = generateParcelBoxWorld({ seed: 2026, size: 256 });
      const graph = buildAdventureWorldGraph({
        mapKey: resolveAdventureMapKey({
          seed: 2026,
          dimension: 256,
          projectName: 'Procedural Consolidation Test'
        }),
        continent: world.continent,
        pois: world.pois,
        routes: world.routeNetwork.edges,
        bridgeGrid: world.routeNetwork.bridgeGrid,
        pathGrid: world.routeNetwork.pathGrid,
        wilderness: world.wilderness
      });

      const pairedIds = new Set(
        world.pois
          .filter((p) => p.type === 'cave_entrance' && Boolean(p.transitPairId))
          .map((p) => p.transitPairId!)
      );

      for (const pairId of pairedIds) {
        expect(graph.nodesById.get(`${pairId}_entry`)).toBeUndefined();
        expect(graph.nodesById.get(`${pairId}_exit`)).toBeUndefined();
        const unified = graph.nodesById.get(pairId);
        expect(unified).toBeDefined();
        expect(unified!.isUnifiedCaveMassif).toBe(true);
        expect(Object.keys(unified!.portalAnchorsByNeighbor ?? {}).length).toBeGreaterThanOrEqual(
          1
        );
      }

      // Every unified cave massif node remains reachable from startNodeId and compiles cleanly
      const reachable = collectReachableNodeIds(graph);
      expect(reachable.size).toBeGreaterThanOrEqual(3);
      for (const pairId of pairedIds) {
        expect(
          reachable.has(pairId),
          `Unified procedural cave "${pairId}" must stay reachable`
        ).toBe(true);
      }
    });
  });
});
