/**
 * test_aventura/logic/map/continent/canonicalJohtoFeatures.ts
 *
 * CANONICAL JOHTO (GSC / HGSS) ICONIC LANDMARK DRESSER
 *
 * Runs exclusively when `presetId === 'johto'` inside `buildCanonicalRegionMap()`:
 *   1. Ecruteak City Twin Towers: guarantees both Torre Quemada and Torre Campana/Hojalata
 *      (`type: 'tower'`) inside `ecruteak.urbanLayout.buildings` without overlapping streets.
 *   2. Route 34 Pokémon Daycare (`johto_r34_daycare`): authentic Daycare building (`poke_daycare.png`),
 *      fenced courtyard, dirt driveway to Route 34, and connected graph edge to Goldenrod.
 *   3. Route 39 Moomoo Farm (`johto_r39_moomoo_farm`): iconic ranch building, fenced pasture pen,
 *      dirt driveway to Route 39, and connected graph edge to Olivine.
 */

import type { DisplayText } from '@francogp/auditor';

import type { POINode, RouteEdge, UrbanBuildingPlacement } from '../../../types/map/poiTypes.ts';
import type { RegionalGenerationPipelineResult } from '../canvasTileRenderer.ts';
import type { RectBox } from '../parcelOccupancyBoard.ts';
import type { TreePlacement, WildernessPropPlacement } from '../wildernessVegetationEngine.ts';

const WOOD_SIGN = 'poke_signpost_wood.png';
const RED_FLOWER = 'poke_flowers_red.png';
const WHITE_FENCE_H = 'poke_fence_white_h_mid.png';
const WHITE_FENCE_TL = 'poke_fence_white_corner_tl.png';
const WHITE_FENCE_TR = 'poke_fence_white_corner_tr.png';

const JOHTO_LANDMARK_TUNING = {
  r34DaycareX: 138,
  r34DaycareY: 262,
  r34DaycareW: 5,
  r34DaycareH: 5,
  r34RouteRoadX: 126,
  r34GoldenrodSouthY: 254,
  r34RouteNumber: 34,
  r39MoomooX: 76,
  r39MoomooY: 114,
  r39MoomooW: 5,
  r39MoomooH: 5,
  r39RouteRoadX: 92,
  r39OlivineNorthY: 132,
  r39RouteNumber: 39,
  minEdgeDistance: 4,
  olivinePortDistance: 6,
  olivinePortAnchorX: 90,
  olivinePortAnchorY: 158,
  r27WestApronMinX: 322,
  r27WestApronMaxX: 324,
  r27EastApronMinX: 341,
  r27EastApronMaxX: 346,
  r27ApronYTop: 284,
  r27ApronYBottom: 285,
  r27EastSpurMinY: 277,
  r27EastSpurMaxY: 285,
  r27EastSpurXLeft: 345,
  r27EastSpurXRight: 346
} as const;

const JOHTO_SHORE_CLEAR_RECTS: readonly RectBox[] = [
  { x: 321, y: 280, w: 6, h: 9 },
  { x: 339, y: 275, w: 12, h: 13 },
  { x: 322, y: 106, w: 8, h: 5 }
];

interface LandmarkBuildingPlacementSpec {
  readonly poiId: DisplayText;
  readonly poiName: DisplayText;
  readonly buildingId: DisplayText;
  readonly buildingType: UrbanBuildingPlacement['type'];
  readonly prefabFile: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly routeRoadX: number;
  readonly anchorNodeId: DisplayText;
  readonly anchorY: number;
  readonly edgeId: DisplayText;
  readonly edgeName: DisplayText;
  readonly routeNumber: number;
}

function rectsOverlap(a: RectBox, b: RectBox): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function isInRect(x: number, y: number, rect: RectBox): boolean {
  return x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h;
}

function addTopFenceBorder(
  props: WildernessPropPlacement[],
  minX: number,
  maxX: number,
  minY: number
): void {
  // Continuous top white-picket fence (width >= 7 tiles, zero short 1-2 tile stubs)
  for (let x = minX; x <= maxX; x++) {
    const topFile = x === minX ? WHITE_FENCE_TL : x === maxX ? WHITE_FENCE_TR : WHITE_FENCE_H;
    props.push({ x, y: minY, type: 'fence_h', prefabFile: topFile });
  }
}

function pruneSeveredFenceStubs(
  props: readonly WildernessPropPlacement[]
): WildernessPropPlacement[] {
  const isFence = (p: WildernessPropPlacement): boolean =>
    p.type === 'fence_h' || p.type === 'fence_v';
  const fenceByKey = new Map<string, number>();
  for (let i = 0; i < props.length; i++) {
    const p = props[i]!;
    if (isFence(p)) fenceByKey.set(`${p.x},${p.y}`, i);
  }
  const visited = new Set<string>();
  const dropIndices = new Set<number>();
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ] as const;

  for (const [startKey, startIdx] of fenceByKey) {
    if (visited.has(startKey)) continue;
    const queue = [startIdx];
    const component: number[] = [];
    visited.add(startKey);
    while (queue.length > 0) {
      const idx = queue.shift()!;
      component.push(idx);
      const curr = props[idx]!;
      for (const [dx, dy] of dirs) {
        const nk = `${curr.x + dx},${curr.y + dy}`;
        if (!visited.has(nk) && fenceByKey.has(nk)) {
          visited.add(nk);
          queue.push(fenceByKey.get(nk)!);
        }
      }
    }
    if (component.length <= 2) {
      for (const idx of component) dropIndices.add(idx);
    }
  }

  return dropIndices.size === 0 ? [...props] : props.filter((_, idx) => !dropIndices.has(idx));
}

function ensureEcruteakTwinTowers(pois: readonly POINode[]): POINode[] {
  return pois.map((poi) => {
    if (poi.id !== 'ecruteak' || !poi.urbanLayout) return poi;
    const existingTowers = poi.urbanLayout.buildings.filter((b) => b.type === 'tower');
    if (existingTowers.length >= 2) return poi;

    const refTower = existingTowers[0];
    const towerPrefab = refTower?.prefabFile ?? 'poke_pokemon_tower.png';
    const candidateHouseIndex = poi.urbanLayout.buildings.findIndex((b) => b.type === 'house');
    if (candidateHouseIndex < 0) return poi;

    const target = poi.urbanLayout.buildings[candidateHouseIndex]!;
    const secondTower: UrbanBuildingPlacement = {
      ...target,
      id: 'ecruteak_bell_tower',
      type: 'tower',
      prefabFile: towerPrefab
    };
    const nextBuildings = [...poi.urbanLayout.buildings];
    nextBuildings[candidateHouseIndex] = secondTower;

    return {
      ...poi,
      urbanLayout: {
        ...poi.urbanLayout,
        buildings: nextBuildings
      }
    };
  });
}

function clonePathGrid(grid: readonly (readonly boolean[])[]): boolean[][] {
  return grid.map((row) => [...row]);
}

function applyRoadsideLandmark(
  spec: LandmarkBuildingPlacementSpec,
  pois: POINode[],
  edges: RouteEdge[],
  pathGrid: boolean[][],
  tallGrassGrid: boolean[][],
  trees: TreePlacement[],
  props: WildernessPropPlacement[],
  heightmap: readonly (readonly number[])[]
): { readonly trees: TreePlacement[]; readonly props: WildernessPropPlacement[] } {
  const doorX = spec.x + Math.floor(spec.width / 2);
  const doorY = spec.y + spec.height - 1;
  const laneY = doorY + 1;
  const minX = Math.min(doorX, spec.routeRoadX);
  const maxX = Math.max(doorX, spec.routeRoadX);
  const yardRect: RectBox = {
    x: spec.x - 2,
    y: spec.y - 2,
    w: spec.width + 4,
    h: spec.height + 5
  };
  const drivewayRect: RectBox = {
    x: minX - 1,
    y: laneY - 1,
    w: maxX - minX + 3,
    h: 4
  };

  const nextTrees = trees.filter((t) => {
    const canopyBox: RectBox = {
      x: t.x,
      y: t.y - Math.max(0, t.height - 2),
      w: t.width,
      h: t.height
    };
    return !rectsOverlap(canopyBox, yardRect) && !rectsOverlap(canopyBox, drivewayRect);
  });
  const nextProps = props.filter(
    (p) => !isInRect(p.x, p.y, yardRect) && !isInRect(p.x, p.y, drivewayRect)
  );

  for (let y = yardRect.y; y < yardRect.y + yardRect.h; y++) {
    const grassRow = tallGrassGrid[y];
    if (!grassRow) continue;
    for (let x = yardRect.x; x < yardRect.x + yardRect.w; x++) {
      if (x >= 0 && x < grassRow.length) {
        grassRow[x] = false;
      }
    }
  }

  // Paint clean dirt driveway from building door directly to adjacent route centerline
  for (let x = minX; x <= maxX; x++) {
    if ((heightmap[laneY]?.[x] ?? 0) === 0 && pathGrid[laneY]) {
      pathGrid[laneY][x] = true;
    }
    if ((heightmap[laneY + 1]?.[x] ?? 0) === 0 && pathGrid[laneY + 1]) {
      pathGrid[laneY + 1]![x] = true;
    }
  }

  addTopFenceBorder(nextProps, spec.x - 1, spec.x + spec.width, spec.y - 1);
  const cleanedProps = pruneSeveredFenceStubs(nextProps);

  pois.push({
    id: spec.poiId,
    name: spec.poiName,
    type: 'water_landmark',
    footprint: { width: spec.width, height: spec.height },
    terrainPreference: 'flat_grass',
    gridX: doorX,
    gridY: laneY,
    elevation: 0,
    urbanLayout: {
      nodeId: spec.poiId,
      buildings: [
        {
          id: spec.buildingId,
          type: spec.buildingType,
          x: spec.x,
          y: spec.y,
          width: spec.width,
          height: spec.height,
          doorX,
          doorY,
          prefabFile: spec.prefabFile
        }
      ],
      props: [
        { type: 'signpost', x: spec.x - 1, y: doorY, prefabFile: WOOD_SIGN },
        { type: 'flower', x: spec.x + spec.width, y: doorY, prefabFile: RED_FLOWER }
      ],
      internalStreets: [
        { x: doorX, y: laneY },
        { x: doorX, y: laneY + 1 }
      ],
      pavedPlazaCells: [],
      curbs: []
    }
  });

  const dist = Math.abs(spec.anchorY - laneY) + Math.abs(spec.routeRoadX - doorX);
  edges.push({
    id: spec.edgeId,
    name: spec.edgeName,
    fromNodeId: spec.anchorNodeId,
    toNodeId: spec.poiId,
    routeType: 'secondary',
    distance: Math.max(JOHTO_LANDMARK_TUNING.minEdgeDistance, dist),
    routeNumber: spec.routeNumber,
    waypoints: [
      { x: spec.routeRoadX, y: spec.anchorY },
      { x: spec.routeRoadX, y: laneY },
      { x: doorX, y: laneY }
    ]
  });

  return { trees: nextTrees, props: cleanedProps };
}

/**
 * Applies Johto-exclusive iconic landmarks after `compileParcelBoxWorld()` finishes:
 *   - Ecruteak twin towers (Torre Quemada + Torre Campana/Hojalata)
 *   - Route 34 Pokémon Daycare (`johto_r34_daycare`)
 *   - Route 39 Moomoo Farm (`johto_r39_moomoo_farm`)
 */
export function applyJohtoCanonicalFeatures(
  result: RegionalGenerationPipelineResult
): RegionalGenerationPipelineResult {
  const T = JOHTO_LANDMARK_TUNING;
  const pois = ensureEcruteakTwinTowers(result.pois);
  const edges = [...result.routeNetwork.edges];
  const pathGrid = clonePathGrid(result.routeNetwork.pathGrid);
  const tallGrassGrid = clonePathGrid(result.wilderness.tallGrassGrid);
  let trees = [...result.wilderness.trees];
  let props = [...result.wilderness.props];

  const r34Result = applyRoadsideLandmark(
    {
      poiId: 'johto_r34_daycare',
      poiName: 'Guardería Pokémon (Ruta 34)',
      buildingId: 'johto_r34_daycare_bld',
      buildingType: 'daycare',
      prefabFile: 'poke_daycare.png',
      x: T.r34DaycareX,
      y: T.r34DaycareY,
      width: T.r34DaycareW,
      height: T.r34DaycareH,
      routeRoadX: T.r34RouteRoadX,
      anchorNodeId: 'goldenrod',
      anchorY: T.r34GoldenrodSouthY,
      edgeId: 'johto_r34_daycare_link',
      edgeName: 'Acceso Guardería Pokémon (Ruta 34)',
      routeNumber: T.r34RouteNumber
    },
    pois,
    edges,
    pathGrid,
    tallGrassGrid,
    trees,
    props,
    result.continent.heightmap
  );
  trees = r34Result.trees;
  props = r34Result.props;

  const r39Result = applyRoadsideLandmark(
    {
      poiId: 'johto_r39_moomoo_farm',
      poiName: 'Granja Mu-Mu (Ruta 39)',
      buildingId: 'johto_r39_moomoo_bld',
      buildingType: 'house',
      prefabFile: 'poke_daycare.png',
      x: T.r39MoomooX,
      y: T.r39MoomooY,
      width: T.r39MoomooW,
      height: T.r39MoomooH,
      routeRoadX: T.r39RouteRoadX,
      anchorNodeId: 'olivine',
      anchorY: T.r39OlivineNorthY,
      edgeId: 'johto_r39_moomoo_link',
      edgeName: 'Acceso Granja Mu-Mu (Ruta 39)',
      routeNumber: T.r39RouteNumber
    },
    pois,
    edges,
    pathGrid,
    tallGrassGrid,
    trees,
    props,
    result.continent.heightmap
  );
  trees = r39Result.trees;
  props = r39Result.props;

  // Clear coastal trees/props on Route 27 Tohjo Strait shore landings & R44-E corridor
  trees = trees.filter(
    (t) =>
      !JOHTO_SHORE_CLEAR_RECTS.some((r) =>
        rectsOverlap({ x: t.x, y: t.y, w: t.width, h: t.height }, r)
      )
  );
  props = props.filter((p) => !JOHTO_SHORE_CLEAR_RECTS.some((r) => isInRect(p.x, p.y, r)));

  // Paint 2-tile-wide walkable dirt aprons on Route 27 grass shores leading to Tohjo Falls West
  const paintGrassRoadCell = (x: number, y: number): void => {
    if (
      (result.continent.heightmap[y]?.[x] ?? 0) === 0 &&
      result.continent.terrainMatrix[y]?.[x] === 'grass' &&
      pathGrid[y]
    ) {
      pathGrid[y][x] = true;
    }
  };
  for (let x = T.r27WestApronMinX; x <= T.r27WestApronMaxX; x++) {
    paintGrassRoadCell(x, T.r27ApronYTop);
    paintGrassRoadCell(x, T.r27ApronYBottom);
  }
  for (let x = T.r27EastApronMinX; x <= T.r27EastApronMaxX; x++) {
    paintGrassRoadCell(x, T.r27ApronYTop);
    paintGrassRoadCell(x, T.r27ApronYBottom);
  }
  for (let y = T.r27EastSpurMinY; y <= T.r27EastSpurMaxY; y++) {
    paintGrassRoadCell(T.r27EastSpurXLeft, y);
    paintGrassRoadCell(T.r27EastSpurXRight, y);
  }

  // Ensure Olivine Harbor (`port_harbor_dock`) is connected to Olivine City in the walkable graph
  const portPoi = pois.find((p) => p.id === 'port_harbor_dock');
  const hasPortEdge = edges.some(
    (e) =>
      (e.fromNodeId === 'olivine' && e.toNodeId === 'port_harbor_dock') ||
      (e.fromNodeId === 'port_harbor_dock' && e.toNodeId === 'olivine')
  );
  if (portPoi && !hasPortEdge) {
    edges.push({
      id: 'johto_olivine_port_link',
      name: 'Puerto Olivo (S.S. Aqua)',
      fromNodeId: 'olivine',
      toNodeId: 'port_harbor_dock',
      routeType: 'secondary',
      distance: T.olivinePortDistance,
      waypoints: [
        { x: T.olivinePortAnchorX, y: T.olivinePortAnchorY },
        { x: portPoi.gridX, y: portPoi.gridY }
      ]
    });
  }

  return {
    ...result,
    pois,
    routeNetwork: {
      ...result.routeNetwork,
      edges,
      pathGrid
    },
    wilderness: {
      ...result.wilderness,
      trees,
      props,
      tallGrassGrid
    }
  };
}
