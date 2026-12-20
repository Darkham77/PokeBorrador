import { describe, expect, it } from 'vite-plus/test';

import { buildAdventureWorldGraph } from '../../logic/adventure/continentAdventureGraph.ts';
import { buildDefaultGateContext } from '../../logic/adventure/routeGateEvaluator.ts';
import { resolveActiveRouteGateObstacles } from '../../logic/adventure/routeGateObstacleResolver.ts';
import {
  buildWorldNavigationGrid,
  type WorldNavigationGrid
} from '../../logic/adventure/worldNavigationGrid.ts';
import { buildMapBlitInstructions, CANVAS_TILE_SIZE } from '../../logic/map/canvasTileRenderer.ts';
import {
  buildCanonicalRegionMap,
  getCanonicalRegionSpec
} from '../../logic/map/continent/canonicalRegionPresets.ts';
import { executePresetWorkerJob } from '../../logic/map/continentGenerator.worker.ts';
import { DEFAULT_SANDBOX_INVENTORY } from '../../types/adventure/adventurePlayerAdapter.ts';
import { PACKED_BLIT_STRIDE } from '../../types/map/continentTypes.ts';

function canReachByBfs(
  navGrid: WorldNavigationGrid,
  terrainMatrix: readonly (readonly string[])[],
  heightmap: readonly (readonly number[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  start: { readonly x: number; readonly y: number },
  target: { readonly x: number; readonly y: number },
  options: {
    readonly allowSurf: boolean;
    readonly extraBlockedKeys?: ReadonlySet<number>;
    readonly bounds?: {
      readonly minX: number;
      readonly maxX: number;
      readonly minY: number;
      readonly maxY: number;
    };
  }
): boolean {
  const { width, height } = navGrid;
  const visited = new Uint8Array(width * height);
  const queue: number[] = [];
  const startKey = start.y * width + start.x;
  const targetKey = target.y * width + target.x;

  const isPassable = (x: number, y: number): boolean => {
    if (!navGrid.isInBounds(x, y)) return false;
    if (
      options.bounds &&
      (x < options.bounds.minX ||
        x > options.bounds.maxX ||
        y < options.bounds.minY ||
        y > options.bounds.maxY)
    ) {
      return false;
    }
    const key = y * width + x;
    if (options.extraBlockedKeys?.has(key)) return false;
    if (navGrid.isSolidBlocked(x, y)) return false;
    if ((heightmap[y]?.[x] ?? 0) !== 0) return false;
    const onBridge = Boolean(bridgeGrid[y]?.[x]);
    if (onBridge) return true;
    const terr = terrainMatrix[y]?.[x];
    if (terr === 'water_deep') return false;
    if (!options.allowSurf && (terr === 'water' || navGrid.isOpenWater(x, y))) {
      return false;
    }
    return true;
  };

  if (!isPassable(start.x, start.y)) return false;
  visited[startKey] = 1;
  queue.push(startKey);

  const deltas: readonly (readonly [number, number])[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++]!;
    if (cur === targetKey) return true;
    const cx = cur % width;
    const cy = Math.floor(cur / width);
    for (const [dx, dy] of deltas) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!isPassable(nx, ny)) continue;
      if (!navGrid.isStepAllowedByLedge(cx, cy, nx, ny)) continue;
      const nKey = ny * width + nx;
      if (visited[nKey]) continue;
      visited[nKey] = 1;
      queue.push(nKey);
    }
  }

  return false;
}

describe('Canonical Kanto Dungeons and Landmarks Architecture (400x400 Parcel-First)', () => {
  it('splits Mt. Moon into western and eastern ground-level tunnel mouths with a transit warp and no road across summit', () => {
    const { pois, routeNetwork } = buildCanonicalRegionMap('kanto');

    const mtMoonWest = pois.find((p) => p.id === 'mt_moon_entry');
    const mtMoonEast = pois.find((p) => p.id === 'mt_moon_exit');
    const mtMoonTunnel = routeNetwork.edges.find(
      (e) =>
        e.isTransitCaveWarp && e.fromNodeId === 'mt_moon_entry' && e.toNodeId === 'mt_moon_exit'
    );

    expect(mtMoonWest, 'Mt. Moon must have a western entrance').toBeDefined();
    expect(mtMoonEast, 'Mt. Moon must have an eastern exit').toBeDefined();
    expect(mtMoonTunnel, 'Mt. Moon must have a subterranean transit warp edge').toBeDefined();
    expect(mtMoonWest!.elevation).toBe(0);
    expect(mtMoonEast!.elevation).toBe(0);

    // Midpoint summit of Mt. Moon massif must have no surface road
    const midX = Math.floor((mtMoonWest!.gridX + mtMoonEast!.gridX) / 2);
    const summitY = mtMoonWest!.gridY - 10;
    expect(routeNetwork.pathGrid[summitY]?.[midX]).toBe(false);
  });

  it('splits Rock Tunnel into northern and southern ground-level tunnel mouths linked by a transit warp', () => {
    const { pois, routeNetwork } = buildCanonicalRegionMap('kanto');

    const rtNorth = pois.find((p) => p.id === 'rock_tunnel_entry');
    const rtSouth = pois.find((p) => p.id === 'rock_tunnel_exit');
    const rtTunnel = routeNetwork.edges.find(
      (e) =>
        e.isTransitCaveWarp &&
        e.fromNodeId === 'rock_tunnel_entry' &&
        e.toNodeId === 'rock_tunnel_exit'
    );

    expect(rtNorth).toBeDefined();
    expect(rtSouth).toBeDefined();
    expect(rtTunnel).toBeDefined();
    expect(rtNorth!.elevation).toBe(0);
    expect(rtSouth!.elevation).toBe(0);
  });

  it("classifies Bill's House as a town landmark, NOT a route_gate", () => {
    const { pois } = buildCanonicalRegionMap('kanto');

    const bill = pois.find((p) => p.id === 'bills_house');
    expect(bill).toBeDefined();
    expect(bill!.type).not.toBe('route_gate');
  });

  it('embeds every Kanto cave entrance against a real elevated rock cliff wall', () => {
    const { pois, continent } = buildCanonicalRegionMap('kanto');
    const caves = pois.filter((p) => p.type === 'cave_entrance');
    expect(caves.length).toBeGreaterThanOrEqual(6);

    for (const cave of caves) {
      const topElev = continent.heightmap[cave.gridY]?.[cave.gridX] ?? 0;
      const doorElev = continent.heightmap[cave.gridY + 1]?.[cave.gridX] ?? 0;
      expect(topElev, `Cave ${cave.id} top must sit on elevated cliff`).toBeGreaterThanOrEqual(1);
      expect(doorElev, `Cave ${cave.id} doorway must open onto ground level`).toBe(0);
    }
  });

  it('includes both Saffron Underground Paths (R5<->R6 and R7<->R8) as paired transit warps', () => {
    const { pois, routeNetwork } = buildCanonicalRegionMap('kanto');
    const byId = new Map(pois.map((p) => [p.id, p]));

    for (const [pairId, entryId, exitId, edgeId] of [
      ['underground_ns', 'underground_ns_entry', 'underground_ns_exit', 'edge_underground_ns'],
      ['underground_ew', 'underground_ew_entry', 'underground_ew_exit', 'edge_underground_ew']
    ] as const) {
      const entry = byId.get(entryId);
      const exit = byId.get(exitId);
      const warp = routeNetwork.edges.find(
        (e) =>
          e.id === edgeId &&
          e.isTransitCaveWarp &&
          e.fromNodeId === entryId &&
          e.toNodeId === exitId
      );
      expect(entry, `${entryId} must exist`).toBeDefined();
      expect(exit, `${exitId} must exist`).toBeDefined();
      expect(entry!.transitPairId).toBe(pairId);
      expect(exit!.transitPairId).toBe(pairId);
      expect(entry!.transitTargetId).toBe(exitId);
      expect(exit!.transitTargetId).toBe(entryId);
      expect(warp, `${edgeId} transit warp must exist`).toBeDefined();
    }
  });

  it('places Route 16 Sleeping Snorlax (dynamic gate obstacle), HM02 Fly Secret House, and Route 2 East houses', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const { pois, npcs } = kanto;
    const byId = new Map(pois.map((p) => [p.id, p]));

    expect(byId.get('kanto_r16_fly_house')).toBeDefined();
    expect(byId.get('kanto_r2_mrmime_house')).toBeDefined();
    expect(byId.get('kanto_r2_oaks_aide_house')).toBeDefined();

    // Snorlax is rendered dynamically via RouteEdge.gate (no duplicate static NPC baked in map)
    expect(npcs?.find((n) => n.id === 'kanto_r16_snorlax_sleeping')).toBeUndefined();
    const graph = buildAdventureWorldGraph({
      mapKey: 'kanto_r16_snorlax_check',
      continent: kanto.continent,
      pois: kanto.pois,
      routes: kanto.routeNetwork.edges,
      bridgeGrid: kanto.routeNetwork.bridgeGrid,
      pathGrid: kanto.routeNetwork.pathGrid,
      wilderness: kanto.wilderness
    });
    const obstacles = resolveActiveRouteGateObstacles(
      graph,
      buildDefaultGateContext({ ...DEFAULT_SANDBOX_INVENTORY }),
      kanto.pois
    );
    const r16Snorlax = obstacles.find((o) => o.baseEdgeId === 'kanto_r16');
    expect(r16Snorlax, 'Route 16 dynamic Sleeping Snorlax obstacle must exist').toBeDefined();
    expect(r16Snorlax!.prefabFile).toBe('poke_mon_snorlax_sleeping.png');
  });

  it('enforces Lavender 3 gateways, Power Plant isSurfOnly, R17/R18 split, and Victory Road north exit', () => {
    const spec = getCanonicalRegionSpec('kanto');
    const lavender = spec.blueprint.cities.find((c) => c.id === 'lavender');
    const powerPlant = spec.blueprint.cities.find((c) => c.id === 'power_plant');
    const r17 = spec.blueprint.routes.find((r) => r.id === 'kanto_r17_cycling');
    const r18West = spec.blueprint.routes.find((r) => r.id === 'kanto_r18_west');

    expect(lavender?.gateways).toEqual({ north: 12, south: 12, west: 12 });
    expect(powerPlant?.isSurfOnly).toBe(true);
    expect(r17?.toId).toBe('junction_r17_r18');
    expect(r18West?.fromId).toBe('junction_r17_r18');
    expect(r18West?.coastalBridge).toBeDefined();

    const { pois } = buildCanonicalRegionMap('kanto');
    const vrEntry = pois.find((p) => p.id === 'victory_road_entry');
    const vrExit = pois.find((p) => p.id === 'victory_road_exit');
    expect(vrEntry).toBeDefined();
    expect(vrExit).toBeDefined();
    expect(vrExit!.gridY).toBeLessThan(vrEntry!.gridY);
  });

  it('physically Surf-isolates Cerulean Cave with a 3x2 dry landing apron surrounded on W/S/E by water', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const { continent, pois, routeNetwork, wilderness, npcs } = kanto;
    const cave = pois.find((p) => p.id === 'cerulean_cave');
    expect(cave, 'Cerulean Cave POI must exist').toBeDefined();

    const navGrid = buildWorldNavigationGrid({
      continent,
      pois,
      pathGrid: routeNetwork.pathGrid,
      bridgeGrid: routeNetwork.bridgeGrid,
      maritimeRockObstacles: routeNetwork.maritimeRockObstacles,
      wilderness,
      ledges: kanto.ledges,
      progressionObstacles: kanto.progressionObstacles,
      microVignettes: kanto.microVignettes,
      npcs
    });

    const startCeruleanNorth = { x: 230, y: 64 };
    const caveApron = { x: cave!.gridX, y: cave!.gridY + 1 };

    const reachableDry = canReachByBfs(
      navGrid,
      continent.terrainMatrix,
      continent.heightmap,
      routeNetwork.bridgeGrid,
      startCeruleanNorth,
      caveApron,
      { allowSurf: false }
    );
    const reachableSurf = canReachByBfs(
      navGrid,
      continent.terrainMatrix,
      continent.heightmap,
      routeNetwork.bridgeGrid,
      startCeruleanNorth,
      caveApron,
      { allowSurf: true }
    );

    expect(reachableDry, 'Dry-land BFS from Cerulean/R24 MUST NOT reach Cerulean Cave').toBe(false);
    expect(reachableSurf, 'Surf-enabled BFS from Cerulean/R24 MUST reach Cerulean Cave').toBe(true);

    // Apron must be strictly 3x2 dry grass with water flanking W, E, and S
    const apronMinX = cave!.gridX - 1;
    const apronMaxX = cave!.gridX + 1;
    const apronMinY = cave!.gridY + 1;
    const apronMaxY = cave!.gridY + 2;
    for (let y = apronMinY; y <= apronMaxY; y++) {
      expect(continent.terrainMatrix[y]?.[apronMinX - 1]).toBe('water');
      expect(continent.terrainMatrix[y]?.[apronMaxX + 1]).toBe('water');
    }
    for (let x = apronMinX; x <= apronMaxX; x++) {
      expect(continent.terrainMatrix[apronMaxY + 1]?.[x]).toBe('water');
    }

    // Pure dry-terrain flood fill from cave apron (ignoring transitableGrid) MUST stay trapped inside the 3x2 apron (6 tiles)
    const dryVisited = new Set<number>();
    const dryQueue: number[] = [caveApron.y * continent.width + caveApron.x];
    dryVisited.add(dryQueue[0]!);
    let qHead = 0;
    while (qHead < dryQueue.length) {
      const cur = dryQueue[qHead++]!;
      const cx = cur % continent.width;
      const cy = Math.floor(cur / continent.width);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= continent.width || ny >= continent.height) continue;
        const nKey = ny * continent.width + nx;
        if (dryVisited.has(nKey)) continue;
        const terr = continent.terrainMatrix[ny]?.[nx];
        if (terr === 'water' || terr === 'water_deep') continue;
        if ((continent.heightmap[ny]?.[nx] ?? 0) !== 0) continue;
        dryVisited.add(nKey);
        dryQueue.push(nKey);
      }
    }
    expect(
      dryVisited.size,
      'Pure dry-terrain flood fill from Cerulean Cave apron must stay strictly inside the 3x2 apron (6 tiles)'
    ).toBe(6);
  });

  it('flanks Route 24 Nugget Bridge directly with water on both west and east edges', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const { continent, routeNetwork, wilderness } = kanto;
    const spec = getCanonicalRegionSpec('kanto');
    const cerulean = spec.blueprint.cities.find((c) => c.id === 'cerulean')!;
    const bridgeX = cerulean.box.x + (cerulean.gateways.north ?? Math.floor(cerulean.box.w / 2));
    const bridgeMinX = bridgeX - 1;
    const bridgeMaxX = bridgeX + 1;

    const bridgeYs: number[] = [];
    for (let y = 30; y < cerulean.box.y; y++) {
      if (routeNetwork.bridgeGrid[y]?.[bridgeX]) {
        bridgeYs.push(y);
      }
    }
    expect(bridgeYs.length).toBeGreaterThanOrEqual(15);

    const centralYs = bridgeYs.slice(1, -1);
    for (const y of centralYs) {
      const westTerrain = continent.terrainMatrix[y]?.[bridgeMinX - 1];
      const eastTerrain = continent.terrainMatrix[y]?.[bridgeMaxX + 1];
      expect(
        westTerrain === 'water' || westTerrain === 'water_deep',
        `Nugget Bridge west flank (${bridgeMinX - 1}, ${y}) must be water, got ${westTerrain}`
      ).toBe(true);
      expect(
        eastTerrain === 'water' || eastTerrain === 'water_deep',
        `Nugget Bridge east flank (${bridgeMaxX + 1}, ${y}) must be water, got ${eastTerrain}`
      ).toBe(true);
    }

    const strayEastRail = wilderness.props.filter(
      (p) =>
        p.prefabFile === 'poke_cycling_rail_v.png' &&
        p.x >= bridgeMaxX + 1 &&
        p.x <= bridgeMaxX + 5 &&
        p.y >= bridgeYs[0]! &&
        p.y <= bridgeYs[bridgeYs.length - 1]!
    );
    expect(strayEastRail, 'Nugget Bridge must not have an east grass+rail strip').toHaveLength(0);
  });

  it('aligns all 4 corners and vertical walls of the Route 5 Daycare white picket fence flush', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const fenceProps = kanto.wilderness.props.filter(
      (p) => p.prefabFile.includes('fence') && p.x >= 224 && p.x <= 236 && p.y >= 114 && p.y <= 126
    );
    expect(fenceProps.length).toBeGreaterThan(10);

    const minX = Math.min(...fenceProps.map((p) => p.x));
    const maxX = Math.max(...fenceProps.map((p) => p.x));
    const minY = Math.min(...fenceProps.map((p) => p.y));
    const maxY = Math.max(...fenceProps.map((p) => p.y));

    const byCoord = new Map(fenceProps.map((p) => [`${p.x}_${p.y}`, p]));

    expect(byCoord.get(`${minX}_${minY}`)?.prefabFile).toBe('poke_fence_white_corner_tl.png');
    expect(byCoord.get(`${maxX}_${minY}`)?.prefabFile).toBe('poke_fence_white_corner_tr.png');
    expect(byCoord.get(`${minX}_${maxY}`)?.prefabFile).toBe('poke_fence_white_corner_bl.png');
    expect(byCoord.get(`${maxX}_${maxY}`)?.prefabFile).toBe('poke_fence_white_corner_br.png');

    for (let y = minY + 1; y < maxY; y++) {
      expect(
        byCoord.get(`${minX}_${y}`)?.prefabFile,
        `Daycare west wall (${minX}, ${y}) must use v_left to align flush with TL/BL corners`
      ).toBe('poke_fence_white_v_left.png');
      expect(
        byCoord.get(`${maxX}_${y}`)?.prefabFile,
        `Daycare east wall (${maxX}, ${y}) must use v_right to align flush with TR/BR corners`
      ).toBe('poke_fence_white_v_right.png');
    }
  });

  it('uses canonical Underground Path entrance gatehouse and pure dirt paths (0 cobblestone) for all 4 Saffron Underground Paths', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const byId = new Map(kanto.pois.map((p) => [p.id, p]));

    for (const id of [
      'underground_ns_entry',
      'underground_ns_exit',
      'underground_ew_entry',
      'underground_ew_exit'
    ] as const) {
      const poi = byId.get(id);
      expect(poi, `${id} must exist`).toBeDefined();
      const layout = poi!.urbanLayout;
      expect(layout, `${id} must have urbanLayout`).toBeDefined();
      const bld = layout!.buildings[0];
      expect(bld?.prefabFile, `${id} must use canonical Underground Path entrance gatehouse`).toBe(
        'underground_path_entrance.png'
      );
      expect(layout!.pavedPlazaCells, `${id} must have 0 cobblestone plaza cells`).toHaveLength(0);
      expect(
        layout!.roadMaterial,
        `${id} must declare roadMaterial='dirt' so doorway renders as dirt path without curbs`
      ).toBe('dirt');
      expect(
        kanto.routeNetwork.pathGrid[bld!.doorY + 1]?.[bld!.doorX],
        `${id} doorway must connect seamlessly via pathGrid dirt road`
      ).toBe(true);
    }
  });

  it('physically blocks Route 16 Cycling Gate North and Route 12 Silence Bridge hermetically with Sleeping Snorlax', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const { continent, pois, routeNetwork, wilderness, npcs } = kanto;

    const navGrid = buildWorldNavigationGrid({
      continent,
      pois,
      pathGrid: routeNetwork.pathGrid,
      bridgeGrid: routeNetwork.bridgeGrid,
      maritimeRockObstacles: routeNetwork.maritimeRockObstacles,
      wilderness,
      ledges: kanto.ledges,
      progressionObstacles: kanto.progressionObstacles,
      microVignettes: kanto.microVignettes,
      npcs
    });

    const graph = buildAdventureWorldGraph({
      mapKey: 'kanto_snorlax_corridor_check',
      continent,
      pois,
      routes: routeNetwork.edges,
      bridgeGrid: routeNetwork.bridgeGrid,
      pathGrid: routeNetwork.pathGrid,
      wilderness
    });
    const dynamicObstacles = resolveActiveRouteGateObstacles(
      graph,
      buildDefaultGateContext({ ...DEFAULT_SANDBOX_INVENTORY }),
      pois
    );
    const r16Snorlax = dynamicObstacles.find((o) => o.baseEdgeId === 'kanto_r16');
    expect(r16Snorlax, 'Route 16 dynamic Snorlax must exist').toBeDefined();
    expect(
      routeNetwork.pathGrid[r16Snorlax!.gridY]?.[r16Snorlax!.gridX],
      'Route 16 Snorlax must sit squarely on the Route 16 dirt road'
    ).toBe(true);

    const celadonWestExit = { x: 148, y: 158 };
    const cyclingGateEastDoor = { x: 134, y: 158 };
    const r16SnorlaxBlocked = new Set([r16Snorlax!.gridY * navGrid.width + r16Snorlax!.gridX]);
    const r16Bounds = { minX: 125, maxX: 149, minY: 140, maxY: 170 };

    const r16WithSnorlax = canReachByBfs(
      navGrid,
      continent.terrainMatrix,
      continent.heightmap,
      routeNetwork.bridgeGrid,
      celadonWestExit,
      cyclingGateEastDoor,
      { allowSurf: false, extraBlockedKeys: r16SnorlaxBlocked, bounds: r16Bounds }
    );
    const r16WithoutSnorlax = canReachByBfs(
      navGrid,
      continent.terrainMatrix,
      continent.heightmap,
      routeNetwork.bridgeGrid,
      celadonWestExit,
      cyclingGateEastDoor,
      { allowSurf: false, bounds: r16Bounds }
    );

    expect(
      r16WithSnorlax,
      'Dry-land BFS from Celadon MUST NOT reach Cycling Gate North while Route 16 Snorlax sleeps'
    ).toBe(false);
    expect(
      r16WithoutSnorlax,
      'Dry-land BFS from Celadon MUST reach Cycling Gate North once Route 16 Snorlax is woken'
    ).toBe(true);

    // Also verify Route 12 Silence Bridge dynamic Sleeping Snorlax blocks its corridor hermetically
    const r12Snorlax = dynamicObstacles.find(
      (o) =>
        o.prefabFile === 'poke_mon_snorlax_sleeping.png' &&
        o.baseEdgeId !== 'kanto_r11' &&
        o.gridX >= 327 &&
        o.gridX <= 335 &&
        o.gridY >= 200 &&
        o.gridY <= 265
    );
    expect(r12Snorlax, 'Route 12 dynamic Snorlax must exist').toBeDefined();
    const r12North = { x: 326, y: 183 };
    const r12South = { x: 330, y: 273 };
    const r12SnorlaxBlocked = new Set([r12Snorlax!.gridY * navGrid.width + r12Snorlax!.gridX]);
    const r12Bounds = { minX: 300, maxX: 360, minY: 175, maxY: 280 };

    const r12WithSnorlax = canReachByBfs(
      navGrid,
      continent.terrainMatrix,
      continent.heightmap,
      routeNetwork.bridgeGrid,
      r12North,
      r12South,
      { allowSurf: false, extraBlockedKeys: r12SnorlaxBlocked, bounds: r12Bounds }
    );
    const r12WithoutSnorlax = canReachByBfs(
      navGrid,
      continent.terrainMatrix,
      continent.heightmap,
      routeNetwork.bridgeGrid,
      r12North,
      r12South,
      { allowSurf: false, bounds: r12Bounds }
    );

    expect(
      r12WithSnorlax,
      `Dry-land BFS along Route 12 Silence Bridge MUST NOT pass Sleeping Snorlax at (${r12Snorlax!.gridX},${r12Snorlax!.gridY}) throat=${r12Snorlax!.throatWidth} edge=${r12Snorlax!.edgeId}`
    ).toBe(false);
    expect(
      r12WithoutSnorlax,
      'Dry-land BFS along Route 12 Silence Bridge MUST pass once Snorlax is woken'
    ).toBe(true);
  });

  it('seals Route 16 Secret Fly House with a 1-tile fence gap containing a rendered Cut tree that blocks dry-land BFS', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const { continent, pois, routeNetwork, wilderness, npcs } = kanto;
    const flyHouse = pois.find((p) => p.id === 'kanto_r16_fly_house');
    expect(flyHouse, 'kanto_r16_fly_house POI must exist').toBeDefined();
    const bld = flyHouse!.urbanLayout!.buildings[0]!;
    const flyDoorway = { x: bld.doorX, y: bld.doorY + 1 };

    const gapX = 144;
    const fenceY = 152;
    const bounds = { minX: 125, maxX: 147, minY: 143, maxY: 159 };
    const { instructions } = buildMapBlitInstructions(
      continent,
      pois,
      routeNetwork.pathGrid,
      routeNetwork.bridgeGrid,
      wilderness,
      {
        bounds,
        ledges: kanto.ledges,
        progressionObstacles: kanto.progressionObstacles,
        microVignettes: kanto.microVignettes,
        npcs
      }
    );

    const flyHouseBuilding = flyHouse!.urbanLayout?.buildings.find(
      (b) => b.id === 'kanto_r16_fly_house_bld'
    );
    expect(
      flyHouseBuilding?.gate?.obstaclePosition,
      `Expected dynamic HM01 Cut gate on kanto_r16_fly_house_bld at (${gapX}, ${fenceY})`
    ).toEqual({ x: gapX, y: fenceY });

    // No static poke_tree_cuttable.png prop should remain at the gap (rendered dynamically by routeGateObstacleResolver)
    const staticCutTree = wilderness.props.find(
      (p) => p.x === gapX && p.y === fenceY && p.prefabFile === 'poke_tree_cuttable.png'
    );
    expect(staticCutTree).toBeUndefined();

    // Fence must be flush on BOTH left (gapX - 1) and right (gapX + 1) of the 1-tile Cut gap
    const leftFence = instructions.find(
      (ins) =>
        ins.filename.includes('fence') &&
        ins.px === (gapX - 1) * CANVAS_TILE_SIZE &&
        ins.py === fenceY * CANVAS_TILE_SIZE
    );
    const rightFence = instructions.find(
      (ins) =>
        (ins.filename.includes('fence') || ins.filename.includes('boulder')) &&
        ins.px === (gapX + 1) * CANVAS_TILE_SIZE &&
        ins.py === fenceY * CANVAS_TILE_SIZE
    );
    expect(leftFence, `Fence must sit flush at (${gapX - 1}, ${fenceY})`).toBeDefined();
    expect(rightFence, `Fence must sit flush at (${gapX + 1}, ${fenceY})`).toBeDefined();

    // No stray NPC standing right on the Cut tree gap or its immediate dirt road mouth
    const strayGapNpc = (npcs ?? []).find(
      (n) => Math.abs(n.x - gapX) <= 1 && Math.abs(n.y - fenceY) <= 1
    );
    expect(
      strayGapNpc,
      `Found stray NPC ${strayGapNpc?.id} at (${strayGapNpc?.x}, ${strayGapNpc?.y}) blocking Route 16 Fly House Cut gap`
    ).toBeUndefined();

    // Dry-land BFS with dynamic Cut obstacle blocking (gapX, fenceY) CANNOT reach the Fly House doorway
    const navGrid = buildWorldNavigationGrid({
      continent,
      pois,
      pathGrid: routeNetwork.pathGrid,
      bridgeGrid: routeNetwork.bridgeGrid,
      maritimeRockObstacles: routeNetwork.maritimeRockObstacles,
      wilderness,
      ledges: kanto.ledges,
      progressionObstacles: kanto.progressionObstacles,
      microVignettes: kanto.microVignettes,
      npcs
    });
    const celadonWest = { x: 148, y: 158 };
    const r16FlyBounds = { minX: 120, maxX: 150, minY: 140, maxY: 162 };

    const reachableWithoutCut = canReachByBfs(
      navGrid,
      continent.terrainMatrix,
      continent.heightmap,
      routeNetwork.bridgeGrid,
      celadonWest,
      flyDoorway,
      {
        allowSurf: false,
        bounds: r16FlyBounds,
        extraBlockedKeys: new Set([fenceY * continent.width + gapX])
      }
    );
    expect(
      reachableWithoutCut,
      'Dry-land BFS without HM01 Cut MUST NOT reach kanto_r16_fly_house doorway'
    ).toBe(false);

    // With Cut unlocked (dynamic Cut obstacle cleared at (gapX, fenceY)), dry-land BFS CAN reach the Fly House doorway
    const reachableWithCut = canReachByBfs(
      navGrid,
      continent.terrainMatrix,
      continent.heightmap,
      routeNetwork.bridgeGrid,
      celadonWest,
      flyDoorway,
      { allowSurf: false, bounds: r16FlyBounds }
    );
    expect(
      reachableWithCut,
      'Dry-land BFS after cutting the Route 16 Cut tree MUST reach kanto_r16_fly_house doorway'
    ).toBe(true);
  });

  it('guarantees ZERO NPCs collide with any solid prop, fence, tree, building, obstacle, ledge, or cliff across all of Canonical Kanto', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const { continent, pois, routeNetwork, wilderness, npcs, ledges, progressionObstacles } = kanto;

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
    for (const vig of kanto.microVignettes ?? []) {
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
      `Found ${violations.length} NPC collision violation(s) in Canonical Kanto:\n${violations.join('\n')}`
    ).toEqual([]);
  });

  it('preserves Route 16 Cut tree, 1-tile fence gap, Sleeping Snorlax, and 0 defects through executePresetWorkerJob', () => {
    const output = executePresetWorkerJob('kanto', 151, undefined, false);
    const { result, packedBlit, detectedDefectCount, defectRecords } = output;

    const gapX = 144;
    const fenceY = 152;
    const snorlaxX = 138;
    const snorlaxY = 158;

    expect(
      detectedDefectCount,
      `Expected 0 autotile defects in Canonical Kanto worker output, got ${detectedDefectCount}: ${JSON.stringify(defectRecords?.slice(0, 10))}`
    ).toBe(0);

    const flyHousePoi = result.pois.find((p) => p.id === 'kanto_r16_fly_house');
    const flyHouseBld = flyHousePoi?.urbanLayout?.buildings.find(
      (b) => b.id === 'kanto_r16_fly_house_bld'
    );
    expect(
      flyHouseBld?.gate?.obstaclePosition,
      `Expected dynamic Cut gate on kanto_r16_fly_house_bld at (${gapX}, ${fenceY})`
    ).toEqual({ x: gapX, y: fenceY });

    const leftFenceProp = result.wilderness.props.find(
      (p) => p.x === gapX - 1 && p.y === fenceY && p.prefabFile === 'poke_fence_white_h_mid.png'
    );
    const rightFenceProp = result.wilderness.props.find(
      (p) =>
        p.x === gapX + 1 &&
        p.y === fenceY &&
        (p.prefabFile === 'poke_fence_white_h_mid.png' ||
          p.prefabFile === 'poke_rock_boulder_brown_large.png')
    );
    expect(
      leftFenceProp,
      `Expected poke_fence_white_h_mid.png in worker wilderness.props at (${gapX - 1}, ${fenceY})`
    ).toBeDefined();
    expect(
      rightFenceProp,
      `Expected poke_fence_white_h_mid.png in worker wilderness.props at (${gapX + 1}, ${fenceY})`
    ).toBeDefined();

    const coords = new Int32Array(packedBlit.coordsBuffer);
    const hasPackedBlitAtPx = (filename: string, targetPx: number, targetPy: number): boolean => {
      for (let i = 0; i < packedBlit.count; i++) {
        const base = i * PACKED_BLIT_STRIDE;
        const paletteIdx = coords[base]!;
        if (
          packedBlit.palette[paletteIdx] === filename &&
          coords[base + 1] === targetPx &&
          coords[base + 2] === targetPy
        ) {
          return true;
        }
      }
      return false;
    };
    const hasPackedBlitAt = (filename: string, tileX: number, tileY: number): boolean =>
      hasPackedBlitAtPx(filename, tileX * CANVAS_TILE_SIZE, tileY * CANVAS_TILE_SIZE);

    expect(
      hasPackedBlitAt('poke_tree_cuttable.png', gapX, fenceY),
      `Expected NO static poke_tree_cuttable.png in worker packedBlit at (${gapX}, ${fenceY})`
    ).toBe(false);
    expect(
      hasPackedBlitAt('poke_fence_white_h_mid.png', gapX - 1, fenceY),
      `Expected poke_fence_white_h_mid.png in worker packedBlit at (${gapX - 1}, ${fenceY})`
    ).toBe(true);
    expect(
      hasPackedBlitAt('poke_fence_white_h_mid.png', gapX + 1, fenceY) ||
        hasPackedBlitAt('poke_rock_boulder_brown_large.png', gapX + 1, fenceY),
      `Expected flank blocker in worker packedBlit at (${gapX + 1}, ${fenceY})`
    ).toBe(true);

    // Confirm Route 16 Sleeping Snorlax is NOT baked statically in worker NPCs (now dynamic SSoT)
    expect(result.npcs?.find((n) => n.id === 'kanto_r16_snorlax_sleeping')).toBeUndefined();
    expect(result.routeNetwork.pathGrid[snorlaxY]?.[snorlaxX]).toBe(true);

    const navGrid = buildWorldNavigationGrid({
      continent: result.continent,
      pois: result.pois,
      pathGrid: result.routeNetwork.pathGrid,
      bridgeGrid: result.routeNetwork.bridgeGrid,
      maritimeRockObstacles: result.routeNetwork.maritimeRockObstacles,
      wilderness: result.wilderness,
      ledges: result.ledges,
      progressionObstacles: result.progressionObstacles,
      microVignettes: result.microVignettes,
      npcs: result.npcs
    });
    const r16Bounds = { minX: 125, maxX: 149, minY: 140, maxY: 170 };
    const snorlaxBlocked = new Set([snorlaxY * navGrid.width + snorlaxX]);
    expect(
      canReachByBfs(
        navGrid,
        result.continent.terrainMatrix,
        result.continent.heightmap,
        result.routeNetwork.bridgeGrid,
        { x: 148, y: 158 },
        { x: 134, y: 158 },
        { allowSurf: false, extraBlockedKeys: snorlaxBlocked, bounds: r16Bounds }
      ),
      'Worker output MUST still block Route 16 west of Snorlax'
    ).toBe(false);
  });
});
