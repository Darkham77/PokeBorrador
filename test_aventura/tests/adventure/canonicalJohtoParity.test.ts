/**
 * test_aventura/tests/adventure/canonicalJohtoParity.test.ts
 *
 * COMPREHENSIVE CANONICAL JOHTO (GSC / HGSS) PARITY & GRAPH WALKABILITY SUITE
 *
 * Verifies:
 *   1. All 10 official Johto cities/towns (including 'Ciudad Malva' fix), 8 Gyms,
 *      Lake of Rage destination POI, Indigo Plateau (pokemon_league), and Mt. Silver peak.
 *   2. All 18 individual Johto routes (29–46) + endgame routes 26/27/28 with zero merged pairs.
 *   3. Iconic landmarks & caves: Ecruteak twin towers, Dark Cave (R31 ↔ R45/46), Ruins of Alph ↔ R36,
 *      Slowpoke Well, Dragon's Den, Route 34 Daycare, Route 39 Moomoo Farm, Whirl Islands, Tohjo Falls.
 *   4. Olivine & Cianwood coastal geometry (R39 north entry, R40 west beach exit clear of port,
 *      Cianwood surfCoast='east' without unused north gateway) and Route 46 → Route 29 junction.
 *   5. 0 autotile defects and 100% graph reachability from New Bark Town with zero disconnected POIs.
 */

import { describe, expect, it } from 'vite-plus/test';

import {
  buildAdventureWorldGraph,
  findAdventureRoutes,
  resolveAdventureMapKey
} from '../../logic/adventure/continentAdventureGraph.ts';
import { scanContinentAutotileDefects } from '../../logic/map/autotileDefectScanner.ts';
import {
  buildCanonicalRegionMap,
  getCanonicalRegionSpec
} from '../../logic/map/continent/canonicalRegionPresets.ts';
import type { AdventureInventoryState } from '../../types/adventure/continentAdventureTypes.ts';
import type { AdventureGateContext } from '../../types/adventure/routeGateTypes.ts';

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

function createFullGateContext(inventory: AdventureInventoryState): AdventureGateContext {
  return {
    inventory,
    badgeCount: 8,
    keyItems: new Set([
      'cana_pescar',
      'regadera',
      'pocion_secreta',
      'ticket_ss_aqua',
      'tarjeta_radio'
    ]),
    storyFlags: new Set([
      'pozo_slowpoke_libre',
      'sudowoodo_despejado',
      'faro_olivo_curado',
      'lago_furia_liberado',
      'torre_radio_liberada',
      'guarida_dragon_aprobada',
      'campeon_johto'
    ]),
    dayPhase: 'day'
  };
}

describe('Canonical Johto 400x400 Parity & Full Graph Walkability', () => {
  const spec = getCanonicalRegionSpec('johto');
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

  it('compiles with 0 autotile defects and official Johto city names & 8 Gyms', () => {
    const defects = scanContinentAutotileDefects({
      continent: johto.continent,
      pathGrid: johto.routeNetwork.pathGrid,
      bridgeGrid: johto.routeNetwork.bridgeGrid,
      pois: johto.pois
    });
    expect(defects.totalDefects).toBe(0);

    const byId = new Map(johto.pois.map((p) => [p.id, p]));
    const official10Cities = [
      'newbark',
      'cherrygrove',
      'violet',
      'azalea',
      'goldenrod',
      'ecruteak',
      'olivine',
      'cianwood',
      'mahogany',
      'blackthorn'
    ] as const;

    for (const id of official10Cities) {
      expect(byId.get(id), `Missing Johto city "${id}"`).toBeDefined();
    }

    // Typo fix: Ciudad Malva (never Ciudad Malvalona)
    expect(byId.get('violet')?.name).toBe('Ciudad Malva');
    expect(johto.pois.some((p) => p.name.includes('Malvalona'))).toBe(false);
    expect(johto.routeNetwork.edges.some((e) => (e.name ?? '').includes('Malvalona'))).toBe(false);

    // Exactly the 8 official Johto Gyms
    const gymCityIds = [
      'violet',
      'azalea',
      'goldenrod',
      'ecruteak',
      'olivine',
      'cianwood',
      'mahogany',
      'blackthorn'
    ] as const;
    for (const id of gymCityIds) {
      expect(
        byId.get(id)?.urbanLayout?.buildings.some((b) => b.type === 'gym'),
        `Johto Gym city "${id}" must have a Gym`
      ).toBe(true);
    }
    for (const id of [
      'newbark',
      'cherrygrove',
      'ruins_of_alph',
      'lake_of_rage',
      'indigo_plateau',
      'mt_silver'
    ]) {
      expect(
        byId.get(id)?.urbanLayout?.buildings.some((b) => b.type === 'gym'),
        `Non-Gym Johto location "${id}" must not have a Gym`
      ).toBe(false);
    }

    // Separate Indigo Plateau (pokemon_league) & Mt. Silver (elevated peak)
    const indigo = byId.get('indigo_plateau')!;
    const mtSilver = byId.get('mt_silver')!;
    expect(indigo.type).toBe('pokemon_league');
    expect(indigo.elevation).toBe(1);
    expect(mtSilver.type).toBe('town');
    expect(mtSilver.elevation).toBe(1);

    // Lake of Rage promoted to real destination POI (no self-loop on Route 43)
    const lakeOfRage = byId.get('lake_of_rage')!;
    expect(lakeOfRage).toBeDefined();
    expect(lakeOfRage.name).toBe('Lago de la Furia');
    const r43North = johto.routeNetwork.edges.find((e) => e.id === 'johto_r43_north')!;
    expect(r43North).toBeDefined();
    expect(r43North.fromNodeId).not.toBe(r43North.toNodeId);
    expect([r43North.fromNodeId, r43North.toNodeId]).toContain('lake_of_rage');
  });

  it('includes all 18 individual Johto routes (29–46) plus endgame routes 26, 27, and 28', () => {
    const routeNumbers = new Set(
      johto.routeNetwork.edges
        .map((e) => e.routeNumber)
        .filter((n): n is number => typeof n === 'number')
    );

    const expectedRouteNumbers = [
      26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46
    ] as const;
    for (const num of expectedRouteNumbers) {
      expect(routeNumbers.has(num), `Missing canonical Johto Route ${num}`).toBe(true);
    }

    const edgeIds = new Set(johto.routeNetwork.edges.map((e) => e.id));
    for (const id of [
      'johto_r26',
      'johto_r27_surf',
      'johto_r27_east',
      'johto_r28',
      'johto_r29',
      'johto_r30',
      'johto_r31',
      'johto_r32',
      'johto_r33',
      'johto_r34',
      'johto_r35',
      'johto_r36',
      'johto_r37',
      'johto_r38',
      'johto_r39',
      'johto_r40_sea',
      'johto_r41_sea',
      'johto_r42_w',
      'johto_r42_e',
      'johto_r43_south',
      'johto_r43_north',
      'johto_r44_w',
      'johto_r44_e',
      'johto_r45',
      'johto_r46'
    ]) {
      expect(edgeIds.has(id), `Missing canonical Johto edge "${id}"`).toBe(true);
    }

    // Route 46 connects into Route 29 (via gate_r46_r29 -> junction_r29_r46), not directly into newbark
    const r46Edges = spec.blueprint.routes.filter((r) => r.routeNumber === 46);
    expect(r46Edges.some((r) => r.fromId === 'newbark' || r.toId === 'newbark')).toBe(false);
    expect(r46Edges.some((r) => r.toId === 'junction_r29_r46')).toBe(true);
  });

  it('includes all iconic Johto landmarks, twin Ecruteak towers, caves, and coastal geometry fixes', () => {
    const byId = new Map(johto.pois.map((p) => [p.id, p]));

    // Ecruteak twin towers (Torre Quemada + Torre Campana/Hojalata)
    const ecruteakSpec = spec.cityOverrides.get('ecruteak');
    expect(ecruteakSpec?.pinnedLandmarks?.filter((t) => t === 'tower').length).toBe(2);
    const ecruteakTowers =
      byId.get('ecruteak')?.urbanLayout?.buildings.filter((b) => b.type === 'tower') ?? [];
    expect(ecruteakTowers).toHaveLength(2);

    // Iconic caves & roadside landmarks
    for (const poiId of [
      'dark_cave_entry',
      'dark_cave_exit',
      'slowpoke_well',
      'dragons_den',
      'tohjo_falls_entry',
      'tohjo_falls_exit',
      'whirl_islands',
      'johto_r34_daycare',
      'johto_r39_moomoo_farm'
    ]) {
      expect(byId.get(poiId), `Missing iconic Johto POI "${poiId}"`).toBeDefined();
    }

    // Olivine north entry (R39), west beach exit (R40) with zero portEsplanadeBox overlap
    const olivineBp = spec.blueprint.cities.find((c) => c.id === 'olivine')!;
    expect(olivineBp.gateways.north).toBeDefined();
    expect(olivineBp.gateways.west).toBeDefined();
    const portBox = spec.blueprint.portEsplanadeBox;
    const r40Sea = spec.seaRoutes.find((s) => s.id === 'johto_r40_sea')!;
    for (const box of r40Sea.boxes) {
      const overlapsPort =
        box.x < portBox.x + portBox.w &&
        box.x + box.w > portBox.x &&
        box.y < portBox.y + portBox.h &&
        box.y + box.h > portBox.y;
      expect(overlapsPort, 'Sea Route 40 must not overlap Olivine portEsplanadeBox').toBe(false);
    }

    // Cianwood surfCoast='east' without unused north gateway
    const cianwoodBp = spec.blueprint.cities.find((c) => c.id === 'cianwood')!;
    expect(cianwoodBp.surfCoast).toBe('east');
    expect(cianwoodBp.gateways.north).toBeUndefined();
    expect(cianwoodBp.gateways.east).toBeDefined();
  });

  it('connects Dark Cave (R31 ↔ R45/46), Ruins of Alph ↔ R36, and achieves 100% reachability from New Bark Town', () => {
    expect(graph.startNodeId).toBe('newbark');

    // Verify Dark Cave tunnel warp edge exists between entry and exit
    expect(
      johto.routeNetwork.edges.some(
        (e) =>
          e.isTransitCaveWarp &&
          ((e.fromNodeId === 'dark_cave_entry' && e.toNodeId === 'dark_cave_exit') ||
            (e.fromNodeId === 'dark_cave_exit' && e.toNodeId === 'dark_cave_entry'))
      )
    ).toBe(true);

    // Verify Ruins of Alph connects northward to Route 36 / junction_r36_r37
    expect(
      johto.routeNetwork.edges.some(
        (e) =>
          e.id === 'johto_r36_ruins_link' &&
          ((e.fromNodeId === 'ruins_of_alph' && e.toNodeId === 'junction_r36_r37') ||
            (e.fromNodeId === 'junction_r36_r37' && e.toNodeId === 'ruins_of_alph'))
      )
    ).toBe(true);

    // Full BFS reachability from New Bark Town across the entire AdventureWorldGraph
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

    const unreachable = graph.nodes.filter((n) => !visited.has(n.id)).map((n) => n.id);
    expect(unreachable, `Unreachable Johto nodes from New Bark: ${unreachable.join(', ')}`).toEqual(
      []
    );

    // Verify explicit ground/Surf routes from New Bark to key destinations
    const allIds = new Set(graph.nodes.map((n) => n.id));
    const fullInv = createFullInventory();
    const fullGateCtx = createFullGateContext(fullInv);
    for (const targetId of [
      'violet',
      'ruins_of_alph',
      'cianwood',
      'lake_of_rage',
      'blackthorn',
      'dragons_den',
      'indigo_plateau',
      'mt_silver',
      'whirl_islands',
      'slowpoke_well',
      'route_johto_r34',
      'route_johto_r39'
    ]) {
      const plan = findAdventureRoutes(graph, 'newbark', targetId, fullInv, allIds, fullGateCtx);
      expect(
        plan.routes.length,
        `Expected valid route from newbark to ${targetId}`
      ).toBeGreaterThanOrEqual(1);
    }
  });

  it('guarantees ZERO NPCs collide with any solid prop, fence, tree, building, obstacle, ledge, or cliff across all of Canonical Johto', () => {
    const { continent, pois, routeNetwork, wilderness, npcs, ledges, progressionObstacles } = johto;

    const solidPropByCoord = new Map<string, string>();
    for (const prop of wilderness.props) {
      if (prop.type === 'flower' || prop.prefabFile.startsWith('poke_cycling_lane_')) continue;
      solidPropByCoord.set(`${prop.x}_${prop.y}`, `wilderness:${prop.type}:${prop.prefabFile}`);
    }
    for (const poi of pois) {
      for (const prop of poi.urbanLayout?.props ?? []) {
        if (prop.type === 'flower' || prop.prefabFile.startsWith('poke_cycling_lane_')) continue;
        solidPropByCoord.set(`${prop.x}_${prop.y}`, `urban:${prop.type}:${prop.prefabFile}`);
      }
    }
    for (const vig of johto.microVignettes ?? []) {
      for (const prop of vig.props) {
        if (prop.type === 'flower' || prop.prefabFile.startsWith('poke_cycling_lane_')) continue;
        solidPropByCoord.set(`${prop.x}_${prop.y}`, `vignette:${prop.type}:${prop.prefabFile}`);
      }
    }

    const buildingCells = new Set<string>();
    for (const poi of pois) {
      for (const b of poi.urbanLayout?.buildings ?? []) {
        for (let y = b.y; y < b.y + b.height; y++) {
          for (let x = b.x; x < b.x + b.width; x++) {
            buildingCells.add(`${x}_${y}`);
          }
        }
        buildingCells.add(`${b.doorX}_${b.doorY + 1}`);
      }
    }

    const treeCells = new Set<string>();
    for (const t of wilderness.trees) {
      const topY = t.y - Math.max(0, t.height - 2);
      for (let y = topY; y <= t.y + 1; y++) {
        for (let x = t.x; x < t.x + t.width; x++) {
          treeCells.add(`${x}_${y}`);
        }
      }
    }

    const obstacleCells = new Set<string>();
    for (const obs of progressionObstacles ?? []) {
      for (let dy = 0; dy < obs.height; dy++) {
        for (let dx = 0; dx < obs.width; dx++) {
          obstacleCells.add(`${obs.x + dx}_${obs.y + dy}`);
        }
      }
    }

    const ledgeCells = new Set<string>();
    for (const run of ledges ?? []) {
      for (const c of run.cells) {
        ledgeCells.add(`${c.x}_${c.y}`);
      }
    }

    const violations: string[] = [];
    for (const npc of npcs ?? []) {
      const key = `${npc.x}_${npc.y}`;
      const propHit = solidPropByCoord.get(key);
      if (propHit) {
        violations.push(`${npc.id} (${npc.archetype}) @ (${npc.x},${npc.y}) overlaps ${propHit}`);
      }
      if (buildingCells.has(key)) {
        violations.push(
          `${npc.id} (${npc.archetype}) @ (${npc.x},${npc.y}) overlaps building/doorway`
        );
      }
      if (treeCells.has(key)) {
        violations.push(`${npc.id} (${npc.archetype}) @ (${npc.x},${npc.y}) overlaps tree`);
      }
      if (obstacleCells.has(key)) {
        violations.push(`${npc.id} (${npc.archetype}) @ (${npc.x},${npc.y}) overlaps HM obstacle`);
      }
      if (ledgeCells.has(key)) {
        violations.push(`${npc.id} (${npc.archetype}) @ (${npc.x},${npc.y}) overlaps ledge`);
      }
      const elev = continent.heightmap[npc.y]?.[npc.x] ?? 0;
      if (elev > 0) {
        violations.push(
          `${npc.id} (${npc.archetype}) @ (${npc.x},${npc.y}) stands on cliff elev=${elev}`
        );
      }
      const terr = continent.terrainMatrix[npc.y]?.[npc.x];
      const onBridge = Boolean(routeNetwork.bridgeGrid[npc.y]?.[npc.x]);
      if (terr === 'water_deep' && !onBridge) {
        violations.push(`${npc.id} (${npc.archetype}) @ (${npc.x},${npc.y}) stands on water_deep`);
      }
      if (
        terr === 'water' &&
        !onBridge &&
        npc.archetype !== 'swimmer' &&
        npc.contextTag !== 'urban_pond_swim_pokemon'
      ) {
        violations.push(`${npc.id} (${npc.archetype}) @ (${npc.x},${npc.y}) non-swimmer on water`);
      }
    }

    expect(
      violations,
      `Found ${violations.length} NPC collision violation(s) in Canonical Johto:\n${violations.join('\n')}`
    ).toEqual([]);
  });
});
