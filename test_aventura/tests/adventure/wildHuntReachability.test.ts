import { describe, expect, it } from 'vite-plus/test';

import {
  buildAdventureWorldGraph,
  compileWildHuntEntryPlan
} from '../../logic/adventure/continentAdventureGraph.ts';
import { buildCanonicalRegionMap } from '../../logic/map/continent/canonicalRegionPresets.ts';
import type { WaterTerrainKind } from '../../logic/map/waterAutotileEngine.ts';
import type {
  WildernessLayerResult,
  WildernessPropPlacement
} from '../../logic/map/wildernessVegetationEngine.ts';
import type { ParcelBoxRect, POINode, RouteEdge } from '../../types/map/poiTypes.ts';

function createMatrix<T>(width: number, height: number, value: T): T[][] {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => value));
}

function createPoi(id: string, x: number, y: number, parcelBox?: ParcelBoxRect): POINode {
  return {
    id,
    name: id,
    type: 'town',
    terrainPreference: 'flat_grass',
    gridX: x,
    gridY: y,
    elevation: 0,
    footprint: { width: 4, height: 4 },
    tier: 1,
    progressionIndex: 1,
    parcelBox
  };
}

interface MutableWildernessFixture extends WildernessLayerResult {
  readonly props: WildernessPropPlacement[];
  readonly tallGrassGrid: boolean[][];
}

function createEmptyWilderness(width: number, height: number): MutableWildernessFixture {
  return {
    trees: [],
    props: [],
    tallGrassPatches: [],
    tallGrassGrid: createMatrix<boolean>(width, height, false)
  };
}

describe('Wild Hunt Reachability per Box (Tall Grass & Navigable Water)', () => {
  it('Canonical Kanto Route 21 (south of Pallet Town) detects reachable tall grass AND navigable water', () => {
    const kanto = buildCanonicalRegionMap('kanto');
    const graph = buildAdventureWorldGraph({
      mapKey: 'kanto_r21_reachability_test',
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

    const palletNeighbors = (graph.adjacency.get('pallet') ?? [])
      .map((entry) => graph.nodesById.get(entry.neighborId))
      .filter((n): n is NonNullable<typeof n> => n !== undefined);

    const pallet = graph.nodesById.get('pallet')!;
    const southSeaRoute = palletNeighbors.find(
      (n) => n.role === 'route_stop' && n.gridY > pallet.gridY
    );

    expect(southSeaRoute).toBeDefined();
    expect(southSeaRoute!.hasWaterHunt).toBe(true);
    expect(southSeaRoute!.waterHuntTiles.length).toBeGreaterThan(0);
    expect(southSeaRoute!.hasTallGrass).toBe(true);
    expect(southSeaRoute!.tallGrassTiles.length).toBeGreaterThan(0);

    const grassEntry = compileWildHuntEntryPlan(graph, southSeaRoute!, 'tall_grass', {
      allowSurf: true,
      hasBike: false
    });
    expect(grassEntry).not.toBeNull();
    expect(grassEntry!.legs.length).toBeGreaterThan(0);
  });

  it('Case A: Sea route box with a resting islet containing tall grass reachable from water detects both grass and water', () => {
    const w = 64;
    const h = 64;
    const terrain = createMatrix<WaterTerrainKind>(w, h, 'water_deep');
    const heightmap = createMatrix<number>(w, h, 0);
    const pathGrid = createMatrix<boolean>(w, h, false);
    const transitable = createMatrix<boolean>(w, h, false);
    const wilderness = createEmptyWilderness(w, h);

    // North town box (x: 10..20, y: 4..12)
    for (let y = 4; y < 12; y++) {
      for (let x = 10; x < 20; x++) {
        terrain[y]![x] = 'grass';
        transitable[y]![x] = true;
      }
    }
    // South town box (x: 10..20, y: 50..58)
    for (let y = 50; y < 58; y++) {
      for (let x = 10; x < 20; x++) {
        terrain[y]![x] = 'grass';
        transitable[y]![x] = true;
      }
    }
    // Sea route parcel box (x: 6..38, y: 12..50)
    const seaBox: ParcelBoxRect = { x: 6, y: 12, w: 32, h: 38 };
    for (let y = seaBox.y; y < seaBox.y + seaBox.h; y++) {
      for (let x = seaBox.x; x < seaBox.x + seaBox.w; x++) {
        terrain[y]![x] = 'water';
        transitable[y]![x] = true;
      }
    }
    // Resting islet inside seaBox, offset east (>16 tiles from route centerline x=15)
    for (let y = 26; y <= 34; y++) {
      for (let x = 31; x <= 36; x++) {
        terrain[y]![x] = 'grass';
        transitable[y]![x] = true;
      }
    }
    for (let y = 28; y <= 32; y++) {
      for (let x = 32; x <= 35; x++) {
        wilderness.tallGrassGrid[y]![x] = true;
      }
    }

    const waypoints = Array.from({ length: 45 }, (_, idx) => ({ x: 15, y: 8 + idx }));
    const pois: POINode[] = [
      createPoi('north_town', 15, 8, { x: 10, y: 4, w: 10, h: 8 }),
      createPoi('south_town', 15, 54, { x: 10, y: 50, w: 10, h: 8 })
    ];
    const routes: RouteEdge[] = [
      {
        id: 'sea_route_21',
        name: 'Ruta 21',
        routeType: 'water_crossing',
        fromNodeId: 'north_town',
        toNodeId: 'south_town',
        waypoints,
        distance: waypoints.length,
        isSeaRoute: true,
        isWaterCrossing: true,
        parcelBoxes: [seaBox]
      }
    ];

    const graph = buildAdventureWorldGraph({
      mapKey: 'case_a_sea_islet',
      continent: {
        width: w,
        height: h,
        terrainMatrix: terrain,
        heightmap,
        transitableGrid: transitable
      },
      pois,
      routes,
      pathGrid,
      wilderness
    });

    const stop = graph.nodesById.get('route_sea_route_21');
    expect(stop).toBeDefined();
    expect(stop!.hasWaterHunt).toBe(true);
    expect(stop!.hasTallGrass).toBe(true);
    expect(stop!.tallGrassTiles.length).toBeGreaterThanOrEqual(2);
  });

  it('Case B: Land route box with reachable tall grass and no water enables tall grass only', () => {
    const w = 48;
    const h = 48;
    const terrain = createMatrix<WaterTerrainKind>(w, h, 'grass');
    const heightmap = createMatrix<number>(w, h, 0);
    const pathGrid = createMatrix<boolean>(w, h, false);
    const transitable = createMatrix<boolean>(w, h, true);
    const wilderness = createEmptyWilderness(w, h);

    for (let y = 6; y <= 40; y++) {
      pathGrid[y]![20] = true;
    }
    for (let y = 20; y <= 25; y++) {
      for (let x = 23; x <= 26; x++) {
        wilderness.tallGrassGrid[y]![x] = true;
      }
    }

    const waypoints = Array.from({ length: 35 }, (_, idx) => ({ x: 20, y: 6 + idx }));
    const pois: POINode[] = [
      createPoi('town_a', 20, 6, { x: 16, y: 2, w: 8, h: 6 }),
      createPoi('town_b', 20, 40, { x: 16, y: 38, w: 8, h: 6 })
    ];
    const routes: RouteEdge[] = [
      {
        id: 'land_route_1',
        name: 'Ruta 1',
        fromNodeId: 'town_a',
        toNodeId: 'town_b',
        waypoints,
        distance: waypoints.length,
        routeType: 'road',
        isSeaRoute: false,
        parcelBoxes: [{ x: 12, y: 8, w: 20, h: 30 }]
      }
    ];

    const graph = buildAdventureWorldGraph({
      mapKey: 'case_b_land_only',
      continent: {
        width: w,
        height: h,
        terrainMatrix: terrain,
        heightmap,
        transitableGrid: transitable
      },
      pois,
      routes,
      pathGrid,
      wilderness
    });

    const stop = graph.nodesById.get('route_land_route_1');
    expect(stop).toBeDefined();
    expect(stop!.hasTallGrass).toBe(true);
    expect(stop!.hasWaterHunt).toBe(false);
  });

  it('Case C: Box with tall grass AND water completely walled off / unreachable by Red disables both', () => {
    const w = 48;
    const h = 48;
    const terrain = createMatrix<WaterTerrainKind>(w, h, 'grass');
    const heightmap = createMatrix<number>(w, h, 0);
    const pathGrid = createMatrix<boolean>(w, h, false);
    const transitable = createMatrix<boolean>(w, h, true);
    const wilderness = createEmptyWilderness(w, h);

    for (let y = 6; y <= 40; y++) {
      pathGrid[y]![14] = true;
    }

    // Sealed tall grass pocket surrounded on all 4 sides by solid fence props
    for (let y = 18; y <= 23; y++) {
      for (let x = 20; x <= 25; x++) {
        const isBorder = y === 18 || y === 23 || x === 20 || x === 25;
        if (isBorder) {
          wilderness.props.push({ type: 'fence_h', x, y, prefabFile: 'fence_h.png' });
        } else {
          wilderness.tallGrassGrid[y]![x] = true;
        }
      }
    }

    // Sealed water pond surrounded on all 4 sides by solid fence props
    for (let y = 26; y <= 31; y++) {
      for (let x = 20; x <= 25; x++) {
        const isBorder = y === 26 || y === 31 || x === 20 || x === 25;
        if (isBorder) {
          wilderness.props.push({ type: 'fence_h', x, y, prefabFile: 'fence_h.png' });
        } else {
          terrain[y]![x] = 'water';
        }
      }
    }

    const waypoints = Array.from({ length: 35 }, (_, idx) => ({ x: 14, y: 6 + idx }));
    const pois: POINode[] = [
      createPoi('town_a', 14, 6, { x: 10, y: 2, w: 8, h: 6 }),
      createPoi('town_b', 14, 40, { x: 10, y: 38, w: 8, h: 6 })
    ];
    const routes: RouteEdge[] = [
      {
        id: 'sealed_route',
        name: 'Ruta Sellada',
        fromNodeId: 'town_a',
        toNodeId: 'town_b',
        waypoints,
        distance: waypoints.length,
        routeType: 'road',
        isSeaRoute: false,
        parcelBoxes: [{ x: 10, y: 8, w: 20, h: 30 }]
      }
    ];

    const graph = buildAdventureWorldGraph({
      mapKey: 'case_c_sealed',
      continent: {
        width: w,
        height: h,
        terrainMatrix: terrain,
        heightmap,
        transitableGrid: transitable
      },
      pois,
      routes,
      pathGrid,
      wilderness
    });

    const stop = graph.nodesById.get('route_sealed_route');
    expect(stop).toBeDefined();
    expect(stop!.hasTallGrass).toBe(false);
    expect(stop!.tallGrassTiles).toHaveLength(0);
    expect(stop!.hasWaterHunt).toBe(false);
    expect(stop!.waterHuntTiles).toHaveLength(0);
  });

  it('Case D: Ignores a closer walled-off decorative pond and binds farther reachable navigable water', () => {
    const w = 48;
    const h = 48;
    const terrain = createMatrix<WaterTerrainKind>(w, h, 'grass');
    const heightmap = createMatrix<number>(w, h, 0);
    const pathGrid = createMatrix<boolean>(w, h, false);
    const transitable = createMatrix<boolean>(w, h, true);
    const wilderness = createEmptyWilderness(w, h);

    for (let y = 6; y <= 40; y++) {
      pathGrid[y]![14] = true;
    }

    // Closer sealed pond at x=17..20, y=20..24 (only 3 tiles east of route, surrounded by fences)
    for (let y = 20; y <= 24; y++) {
      for (let x = 16; x <= 21; x++) {
        const isBorder = y === 20 || y === 24 || x === 16 || x === 21;
        if (isBorder) {
          wilderness.props.push({ type: 'fence_h', x, y, prefabFile: 'fence_h.png' });
        } else {
          terrain[y]![x] = 'water';
        }
      }
    }

    // Farther reachable navigable water at x=24..28, y=20..25 (10 tiles east, open approach)
    for (let y = 20; y <= 25; y++) {
      for (let x = 24; x <= 28; x++) {
        terrain[y]![x] = 'water';
      }
    }

    const waypoints = Array.from({ length: 35 }, (_, idx) => ({ x: 14, y: 6 + idx }));
    const pois: POINode[] = [
      createPoi('town_a', 14, 6, { x: 10, y: 2, w: 8, h: 6 }),
      createPoi('town_b', 14, 40, { x: 10, y: 38, w: 8, h: 6 })
    ];
    const routes: RouteEdge[] = [
      {
        id: 'mixed_water_route',
        name: 'Ruta Costera',
        fromNodeId: 'town_a',
        toNodeId: 'town_b',
        waypoints,
        distance: waypoints.length,
        routeType: 'road',
        isSeaRoute: false,
        parcelBoxes: [{ x: 10, y: 8, w: 22, h: 30 }]
      }
    ];

    const graph = buildAdventureWorldGraph({
      mapKey: 'case_d_sealed_and_open_water',
      continent: {
        width: w,
        height: h,
        terrainMatrix: terrain,
        heightmap,
        transitableGrid: transitable
      },
      pois,
      routes,
      pathGrid,
      wilderness
    });

    const stop = graph.nodesById.get('route_mixed_water_route');
    expect(stop).toBeDefined();
    expect(stop!.hasWaterHunt).toBe(true);
    expect(stop!.waterHuntTiles.length).toBeGreaterThanOrEqual(4);
    expect(stop!.waterHuntTiles.every((t) => t.x >= 24)).toBe(true);
  });

  it('Case E: Land route rejects tall grass isolated behind a water moat while enabling reachable Surf water', () => {
    const w = 48;
    const h = 48;
    const terrain = createMatrix<WaterTerrainKind>(w, h, 'grass');
    const heightmap = createMatrix<number>(w, h, 0);
    const pathGrid = createMatrix<boolean>(w, h, false);
    const transitable = createMatrix<boolean>(w, h, true);
    const wilderness = createEmptyWilderness(w, h);

    for (let y = 6; y <= 40; y++) {
      pathGrid[y]![14] = true;
    }

    // Open water moat at x=18..25, y=18..26 surrounding an unreachable grass island at x=20..23, y=20..24
    for (let y = 18; y <= 26; y++) {
      for (let x = 18; x <= 25; x++) {
        terrain[y]![x] = 'water';
      }
    }
    for (let y = 20; y <= 24; y++) {
      for (let x = 20; x <= 23; x++) {
        terrain[y]![x] = 'grass';
        wilderness.tallGrassGrid[y]![x] = true;
      }
    }

    const waypoints = Array.from({ length: 35 }, (_, idx) => ({ x: 14, y: 6 + idx }));
    const pois: POINode[] = [
      createPoi('town_a', 14, 6, { x: 10, y: 2, w: 8, h: 6 }),
      createPoi('town_b', 14, 40, { x: 10, y: 38, w: 8, h: 6 })
    ];
    const routes: RouteEdge[] = [
      {
        id: 'moat_route',
        name: 'Ruta Foso',
        fromNodeId: 'town_a',
        toNodeId: 'town_b',
        waypoints,
        distance: waypoints.length,
        routeType: 'road',
        isSeaRoute: false,
        parcelBoxes: [{ x: 10, y: 8, w: 20, h: 30 }]
      }
    ];

    const graph = buildAdventureWorldGraph({
      mapKey: 'case_e_moat_isolated_grass',
      continent: {
        width: w,
        height: h,
        terrainMatrix: terrain,
        heightmap,
        transitableGrid: transitable
      },
      pois,
      routes,
      pathGrid,
      wilderness
    });

    const stop = graph.nodesById.get('route_moat_route');
    expect(stop).toBeDefined();
    expect(stop!.hasTallGrass).toBe(false);
    expect(stop!.tallGrassTiles).toHaveLength(0);
    expect(stop!.hasWaterHunt).toBe(true);
    expect(stop!.waterHuntTiles.length).toBeGreaterThanOrEqual(4);
  });
});
