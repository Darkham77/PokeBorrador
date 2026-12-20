/**
 * test_aventura/tests/map/mapGoldenRulesJudge.test.ts
 *
 * STRICT MAP JUDGE ("EL JUEZ IMPLACABLE") — MAP GOLDEN RULES VERIFICATION SUITE
 *
 * Enforces the 15 Golden Rules defined in `test_aventura/docs/MAP_GOLDEN_RULES.md`
 * across all 5 canonical audit targets:
 *   - 128x128 (seed 100)
 *   - 256x256 (seed 777)
 *   - 400x400 (seed 2026)
 *   - Kanto preset (seed 42)
 *   - Johto preset (seed 42)
 */

import { describe, expect, it } from 'vite-plus/test';

import { resolvePoiLandmarksAndBuildings } from '../../logic/map/canvasLandmarkRenderer.ts';
import type { RegionalGenerationPipelineResult } from '../../logic/map/canvasTileRenderer.ts';
import {
  executeFullWorkerGeneration,
  executeParcelBoxWorkerJob,
  executePresetWorkerJob
} from '../../logic/map/continentGenerator.worker.ts';
import type { CardinalDirection, POINode } from '../../types/map/poiTypes.ts';

interface JudgeTarget {
  readonly label: string;
  readonly isParcelFirst: boolean;
  readonly generate: () => RegionalGenerationPipelineResult;
}

const JUDGE_TARGETS: readonly JudgeTarget[] = [
  {
    label: '128x128 (seed=100)',
    isParcelFirst: false,
    generate: () => executeFullWorkerGeneration({ width: 128, height: 128, seed: 100 }).result
  },
  {
    label: '256x256 (seed=777)',
    isParcelFirst: false,
    generate: () => executeFullWorkerGeneration({ width: 256, height: 256, seed: 777 }).result
  },
  {
    label: '400x400 (seed=2026)',
    isParcelFirst: false,
    generate: () => executeFullWorkerGeneration({ width: 400, height: 400, seed: 2026 }).result
  },
  {
    label: 'Parcel-First 256x256 (seed=100)',
    isParcelFirst: true,
    generate: () => executeParcelBoxWorkerJob(100, undefined, 256).result
  },
  {
    label: 'Parcel-First 256x256 (seed=777)',
    isParcelFirst: true,
    generate: () => executeParcelBoxWorkerJob(777, undefined, 256).result
  },
  {
    label: 'Parcel-First 400x400 (seed=2026)',
    isParcelFirst: true,
    generate: () => executeParcelBoxWorkerJob(2026, undefined, 400).result
  },
  {
    label: 'Preset Kanto',
    isParcelFirst: true,
    generate: () => executePresetWorkerJob('kanto').result
  },
  {
    label: 'Preset Johto',
    isParcelFirst: true,
    generate: () => executePresetWorkerJob('johto').result
  }
] as const;

const PORT_DEPARTURE_CORRIDOR_LENGTH = 12 as const;
const PORT_DEPARTURE_HALF_WIDTH = 1 as const;
const MAX_PLAZA_DISTANCE_TO_BUILDING = 6 as const;
const ROBOTIC_TREE_COLUMN_MIN_RUN = 5 as const;
const ROBOTIC_TREE_COLUMN_MAX_DY = 3 as const;
const MAX_ROBOTIC_COLUMN_TREE_RATIO = 0.2 as const;
const MARITIME_ROCK_CHAIN_RADIUS = 2 as const;
const MAX_ISOLATED_MARITIME_ROCK_RATIO = 0.15 as const;
const INTERIOR_SAND_MIN_WATER_DIST = 4 as const;
const MAX_INTERIOR_SAND_BLOB_CELLS = 24 as const;
const MAX_SQUARE_BOX_FILL_RATIO = 0.78 as const;
const MAX_SURF_ONLY_SETTLEMENTS = 2 as const;
const BADGE_SURF_THRESHOLD = 5 as const;
const CARDINAL_DELTAS: readonly (readonly [number, number])[] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0]
] as const;

const DIRECTION_VECTORS: Readonly<Record<CardinalDirection, readonly [number, number]>> = {
  north: [0, -1],
  south: [0, 1],
  west: [-1, 0],
  east: [1, 0]
};

const SETTLEMENT_TYPE_SET: ReadonlySet<string> = new Set(['town', 'city', 'metropolis']);
const BEACH_FORBIDDEN_PROP_SET: ReadonlySet<string> = new Set(['fence_h', 'fence_v', 'bush']);
const NON_FLOOR_MOUNTAIN_ROLE_SET: ReadonlySet<string> = new Set([
  'peak_isolated',
  'edge_north',
  'edge_west',
  'edge_east',
  'edge_south_top',
  'corner_outer_nw',
  'corner_outer_ne',
  'corner_outer_sw_top',
  'corner_outer_se_top',
  'corner_inner_nw',
  'corner_inner_ne',
  'corner_inner_sw',
  'corner_inner_se'
]);

function isWaterTerrain(terrain: string | undefined): boolean {
  return terrain === 'water' || terrain === 'water_deep';
}

function keyOf(x: number, y: number): string {
  return `${x}_${y}`;
}

function isCellMountainCliffObstacle(
  result: RegionalGenerationPipelineResult,
  x: number,
  y: number
): boolean {
  const { resolvedMountain } = result.continent;
  if (resolvedMountain.occupiedFootCells[y]?.[x]) return true;
  const role = resolvedMountain.cellDetails[y]?.[x]?.role;
  return role !== undefined && NON_FLOOR_MOUNTAIN_ROLE_SET.has(role);
}

function findBridgesOnDryLand(result: RegionalGenerationPipelineResult): readonly string[] {
  const { terrainMatrix, width, height } = result.continent;
  const bridgeGrid = result.routeNetwork.bridgeGrid;
  if (!bridgeGrid) return [];

  const violations: string[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!bridgeGrid[y]?.[x]) continue;
      const terr = terrainMatrix[y]?.[x];
      if (!isWaterTerrain(terr)) {
        violations.push(`(${x},${y}:${terr ?? 'unknown'})`);
      }
    }
  }
  return violations;
}

function findPortDepartureObstructions(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const { terrainMatrix, width, height } = result.continent;
  const bridgeGrid = result.routeNetwork.bridgeGrid;
  const violations: string[] = [];

  for (const poi of result.pois) {
    if (poi.type !== 'port_dock') continue;
    const facing: CardinalDirection = poi.facing ?? 'south';
    const [dx, dy] = DIRECTION_VECTORS[facing];
    const [px, py] = dx === 0 ? [1, 0] : [0, 1];
    const cx = Math.floor(poi.gridX + poi.footprint.width / 2);
    const cy = Math.floor(poi.gridY + poi.footprint.height / 2);

    // Advance past the port's own stone pier and moored ship into open water first
    const pierStart =
      dx === 0 ? Math.ceil(poi.footprint.height / 2) + 1 : Math.ceil(poi.footprint.width / 2) + 1;
    let openSeaStart = pierStart;
    while (openSeaStart < pierStart + 10) {
      const tx = cx + dx * openSeaStart;
      const ty = cy + dy * openSeaStart;
      if (tx < 0 || tx >= width || ty < 0 || ty >= height) break;
      const onOwnPier = Boolean(bridgeGrid?.[ty]?.[tx]);
      const onCoast = !isWaterTerrain(terrainMatrix[ty]?.[tx]);
      if (!onOwnPier && !onCoast) break;
      openSeaStart++;
    }

    // Now verify 12 tiles of unobstructed open sea beyond the pier/ship
    for (
      let step = openSeaStart + 1;
      step <= openSeaStart + PORT_DEPARTURE_CORRIDOR_LENGTH;
      step++
    ) {
      for (let side = -PORT_DEPARTURE_HALF_WIDTH; side <= PORT_DEPARTURE_HALF_WIDTH; side++) {
        const tx = cx + dx * step + px * side;
        const ty = cy + dy * step + py * side;
        if (tx < 0 || tx >= width || ty < 0 || ty >= height) continue;
        const terr = terrainMatrix[ty]?.[tx];
        if (bridgeGrid?.[ty]?.[tx]) {
          violations.push(`Port ${poi.id} bridge blocking sea lane at (${tx},${ty})`);
        } else if (!isWaterTerrain(terr)) {
          violations.push(`Port ${poi.id} land blocking sea lane at (${tx},${ty}:${terr ?? '?'})`);
        }
      }
    }
  }
  return violations;
}

function findBuildingTerrainViolations(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const { terrainMatrix, heightmap } = result.continent;
  const violations: string[] = [];

  for (const poi of result.pois) {
    const buildings = poi.urbanLayout?.buildings ?? [];
    for (const b of buildings) {
      const baseElev = heightmap[b.y]?.[b.x] ?? 0;
      let hitCliff = false;
      let hitWater = false;
      let hitSand = false;
      let mixedElev = false;

      for (let by = b.y; by < b.y + b.height; by++) {
        for (let bx = b.x; bx < b.x + b.width; bx++) {
          const terr = terrainMatrix[by]?.[bx];
          const elev = heightmap[by]?.[bx] ?? 0;
          if (isWaterTerrain(terr)) hitWater = true;
          if (terr === 'sand') hitSand = true;
          if (isCellMountainCliffObstacle(result, bx, by)) hitCliff = true;
          if (elev !== baseElev) mixedElev = true;
        }
      }

      if (hitCliff || hitWater || hitSand || mixedElev) {
        const flags = [
          hitCliff ? 'cliff' : '',
          hitWater ? 'water' : '',
          hitSand ? 'sand' : '',
          mixedElev ? 'mixedElev' : ''
        ]
          .filter(Boolean)
          .join('+');
        violations.push(`${poi.id}/${b.type}@(${b.x},${b.y})[${flags}]`);
      }
    }
  }
  return violations;
}

function findGhostPlazaCells(result: RegionalGenerationPipelineResult): readonly string[] {
  const violations: string[] = [];
  const portDock = result.pois.find((p) => p.type === 'port_dock');
  for (const poi of result.pois) {
    const plazaCells = poi.urbanLayout?.pavedPlazaCells ?? [];
    if (plazaCells.length === 0) continue;
    const buildings = poi.urbanLayout?.buildings ?? [];
    const anchorRects: {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    }[] = [...buildings];
    if (poi.hasPort && portDock) {
      anchorRects.push({
        x: portDock.gridX,
        y: portDock.gridY,
        width: portDock.footprint.width,
        height: portDock.footprint.height
      });
    }
    for (const prop of poi.urbanLayout?.props ?? []) {
      if (prop.type === 'fountain') {
        anchorRects.push({ x: prop.x, y: prop.y, width: 3, height: 3 });
      }
    }
    const isWalledFullStone =
      (poi.urbanGenome?.floorStyle === 'full_stone_metropolis' &&
        poi.urbanGenome?.perimeterFrame === 'walled_perimeter') ||
      poi.type === 'pokemon_league';

    for (const cell of plazaCells) {
      if (anchorRects.length === 0) {
        violations.push(`${poi.id}@(${cell.x},${cell.y}:no-buildings)`);
        continue;
      }
      const inParcelBox =
        cell.x >= poi.gridX &&
        cell.x < poi.gridX + poi.footprint.width &&
        cell.y >= poi.gridY &&
        cell.y < poi.gridY + poi.footprint.height;
      const maxAllowedDist =
        isWalledFullStone && inParcelBox
          ? MAX_PLAZA_DISTANCE_TO_BUILDING * 2
          : MAX_PLAZA_DISTANCE_TO_BUILDING;

      let minDist = Infinity;
      for (const b of anchorRects) {
        const clampedX = Math.max(b.x, Math.min(cell.x, b.x + b.width - 1));
        const clampedY = Math.max(b.y, Math.min(cell.y, b.y + b.height - 1));
        const dist = Math.abs(cell.x - clampedX) + Math.abs(cell.y - clampedY);
        if (dist < minDist) minDist = dist;
      }
      if (minDist > maxAllowedDist) {
        violations.push(`${poi.id}@(${cell.x},${cell.y}:dist=${minDist})`);
      }
    }
  }
  return violations;
}

function findBeachFenceOrBushViolations(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const { terrainMatrix } = result.continent;
  const violations: string[] = [];

  for (const p of result.wilderness.props) {
    if (!BEACH_FORBIDDEN_PROP_SET.has(p.type)) continue;
    if (terrainMatrix[p.y]?.[p.x] === 'sand') {
      violations.push(`wilderness:${p.type}@(${p.x},${p.y})`);
    }
  }

  for (const poi of result.pois) {
    for (const p of poi.urbanLayout?.props ?? []) {
      if (!BEACH_FORBIDDEN_PROP_SET.has(p.type)) continue;
      if (terrainMatrix[p.y]?.[p.x] === 'sand') {
        violations.push(`${poi.id}:${p.type}@(${p.x},${p.y})`);
      }
    }
  }
  return violations;
}

function buildWalkableAndStairSets(result: RegionalGenerationPipelineResult): {
  readonly stairKeys: ReadonlySet<string>;
} {
  const stairKeys = new Set<string>();
  for (const stair of result.continent.placedStairs) {
    stairKeys.add(keyOf(stair.x, stair.y));
    stairKeys.add(keyOf(stair.x, stair.y - 1));
    stairKeys.add(keyOf(stair.x, stair.y + 1));
  }
  return { stairKeys };
}

function runConnectivityBfs(
  result: RegionalGenerationPipelineResult,
  startX: number,
  startY: number,
  allowSurf: boolean
): ReadonlySet<string> {
  const { terrainMatrix, heightmap, width, height } = result.continent;
  const bridgeGrid = result.routeNetwork.bridgeGrid;
  const { stairKeys } = buildWalkableAndStairSets(result);

  const visited = new Set<string>();
  const queue: [number, number][] = [[startX, startY]];
  visited.add(keyOf(startX, startY));

  let head = 0;
  while (head < queue.length) {
    const [cx, cy] = queue[head++]!;
    const curElev = heightmap[cy]?.[cx] ?? 0;
    const curOnStair = stairKeys.has(keyOf(cx, cy));

    for (const [dx, dy] of CARDINAL_DELTAS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const nKey = keyOf(nx, ny);
      if (visited.has(nKey)) continue;

      const nTerr = terrainMatrix[ny]?.[nx];
      const onBridge = Boolean(bridgeGrid?.[ny]?.[nx]);
      if (isWaterTerrain(nTerr) && !onBridge && !allowSurf) continue;

      const nextElev = heightmap[ny]?.[nx] ?? 0;
      const nextOnStair = stairKeys.has(nKey);
      const isCliffWall = isCellMountainCliffObstacle(result, nx, ny);
      if (isCliffWall && !nextOnStair) continue;

      if (Math.abs(nextElev - curElev) > 0 && !curOnStair && !nextOnStair) continue;

      visited.add(nKey);
      queue.push([nx, ny]);
    }
  }
  return visited;
}

function findPoiWalkableSeed(
  result: RegionalGenerationPipelineResult,
  poi: POINode
): readonly [number, number] | null {
  const { terrainMatrix, width, height } = result.continent;
  const candidates: [number, number][] = [];

  for (const b of poi.urbanLayout?.buildings ?? []) {
    candidates.push([b.doorX, b.doorY + 1], [b.doorX, b.doorY]);
  }
  for (const s of poi.urbanLayout?.internalStreets ?? []) {
    candidates.push([s.x, s.y]);
  }
  const cx = Math.floor(poi.gridX + poi.footprint.width / 2);
  const cy = Math.floor(poi.gridY + poi.footprint.height / 2);
  candidates.push([cx, cy], [cx, poi.gridY + poi.footprint.height]);

  for (const [x, y] of candidates) {
    if (x < 0 || x >= width || y < 0 || y >= height) continue;
    if (isWaterTerrain(terrainMatrix[y]?.[x])) continue;
    if (isCellMountainCliffObstacle(result, x, y)) continue;
    return [x, y];
  }
  return null;
}

function checkProgressionReachability(result: RegionalGenerationPipelineResult): {
  readonly unreachableWithSurf: readonly string[];
  readonly surfOnlySettlements: readonly string[];
  readonly earlySettlementsNeedingSurf: readonly string[];
  readonly leagueMissingStairs: readonly string[];
} {
  const settlements = result.pois.filter((p) => SETTLEMENT_TYPE_SET.has(p.type));
  const sorted = [...settlements].sort(
    (a, b) => (a.progressionIndex ?? 99) - (b.progressionIndex ?? 99)
  );
  const startPoi = sorted[0];
  if (!startPoi) {
    return {
      unreachableWithSurf: ['NO_START_SETTLEMENT'],
      surfOnlySettlements: [],
      earlySettlementsNeedingSurf: [],
      leagueMissingStairs: []
    };
  }

  const startSeed = findPoiWalkableSeed(result, startPoi);
  if (!startSeed) {
    return {
      unreachableWithSurf: [`START_BLOCKED:${startPoi.id}`],
      surfOnlySettlements: [],
      earlySettlementsNeedingSurf: [],
      leagueMissingStairs: []
    };
  }

  const walkVisited = runConnectivityBfs(result, startSeed[0], startSeed[1], false);
  const surfVisited = runConnectivityBfs(result, startSeed[0], startSeed[1], true);

  const unreachableWithSurf: string[] = [];
  const surfOnlySettlements: string[] = [];
  const earlySettlementsNeedingSurf: string[] = [];
  const leagueMissingStairs: string[] = [];

  for (const poi of result.pois) {
    if (
      !SETTLEMENT_TYPE_SET.has(poi.type) &&
      poi.type !== 'pokemon_league' &&
      poi.type !== 'port_dock'
    ) {
      continue;
    }
    const seed = findPoiWalkableSeed(result, poi);
    if (!seed) {
      unreachableWithSurf.push(`${poi.type}:${poi.id}(no-walkable-tile)`);
      continue;
    }
    const k = keyOf(seed[0], seed[1]);
    const canWalk = walkVisited.has(k);
    const canSurf = surfVisited.has(k);

    if (!canSurf) {
      unreachableWithSurf.push(`${poi.type}:${poi.id}@(${seed[0]},${seed[1]})`);
      if (poi.type === 'pokemon_league') {
        leagueMissingStairs.push(`${poi.id}@(${seed[0]},${seed[1]})`);
      }
    } else if (!canWalk && SETTLEMENT_TYPE_SET.has(poi.type)) {
      surfOnlySettlements.push(`${poi.id}(prog=${poi.progressionIndex ?? '?'})`);
      if ((poi.progressionIndex ?? 99) < BADGE_SURF_THRESHOLD) {
        earlySettlementsNeedingSurf.push(`${poi.id}(prog=${poi.progressionIndex ?? '?'})`);
      }
    }
  }

  return {
    unreachableWithSurf,
    surfOnlySettlements,
    earlySettlementsNeedingSurf,
    leagueMissingStairs
  };
}

function measureRoboticTreeColumns(result: RegionalGenerationPipelineResult): {
  readonly totalTrees: number;
  readonly roboticColumnTrees: number;
  readonly ratio: number;
  readonly maxColumnRun: number;
} {
  const trees = result.wilderness.trees;
  if (trees.length === 0) {
    return { totalTrees: 0, roboticColumnTrees: 0, ratio: 0, maxColumnRun: 0 };
  }

  const byX = new Map<number, number[]>();
  for (const t of trees) {
    const arr = byX.get(t.x);
    if (arr) arr.push(t.y);
    else byX.set(t.x, [t.y]);
  }

  let roboticColumnTrees = 0;
  let maxColumnRun = 1;

  for (const ys of byX.values()) {
    ys.sort((a, b) => a - b);
    let run = 1;
    for (let i = 1; i < ys.length; i++) {
      const dy = ys[i]! - ys[i - 1]!;
      if (dy > 0 && dy <= ROBOTIC_TREE_COLUMN_MAX_DY) {
        run++;
      } else {
        if (run >= ROBOTIC_TREE_COLUMN_MIN_RUN) roboticColumnTrees += run;
        if (run > maxColumnRun) maxColumnRun = run;
        run = 1;
      }
    }
    if (run >= ROBOTIC_TREE_COLUMN_MIN_RUN) roboticColumnTrees += run;
    if (run > maxColumnRun) maxColumnRun = run;
  }

  return {
    totalTrees: trees.length,
    roboticColumnTrees,
    ratio: roboticColumnTrees / trees.length,
    maxColumnRun
  };
}

const MIN_MARITIME_BARRIER_CHAIN_SIZE = 5 as const;

function measureIsolatedMaritimeRocks(result: RegionalGenerationPipelineResult): {
  readonly total: number;
  readonly isolated: number;
  readonly ratio: number;
} {
  const rocks = result.routeNetwork.maritimeRockObstacles ?? [];
  if (rocks.length === 0) return { total: 0, isolated: 0, ratio: 1 };

  const rockSet = new Set<string>(rocks.map((r) => keyOf(r.x, r.y)));
  const visited = new Set<string>();
  let isolated = 0;

  for (const r of rocks) {
    const startKey = keyOf(r.x, r.y);
    if (visited.has(startKey)) continue;
    const queue: [number, number][] = [[r.x, r.y]];
    visited.add(startKey);
    let clusterSize = 0;

    while (queue.length > 0) {
      const [cx, cy] = queue.pop()!;
      clusterSize++;
      for (let dy = -MARITIME_ROCK_CHAIN_RADIUS; dy <= MARITIME_ROCK_CHAIN_RADIUS; dy++) {
        for (let dx = -MARITIME_ROCK_CHAIN_RADIUS; dx <= MARITIME_ROCK_CHAIN_RADIUS; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nk = keyOf(cx + dx, cy + dy);
          if (rockSet.has(nk) && !visited.has(nk)) {
            visited.add(nk);
            queue.push([cx + dx, cy + dy]);
          }
        }
      }
    }

    if (clusterSize < MIN_MARITIME_BARRIER_CHAIN_SIZE) {
      isolated += clusterSize;
    }
  }

  return {
    total: rocks.length,
    isolated,
    ratio: isolated / rocks.length
  };
}

function measureSilhouetteAndInteriorSand(result: RegionalGenerationPipelineResult): {
  readonly bboxFillRatio: number;
  readonly maxInteriorSandBlob: number;
} {
  const { terrainMatrix, width, height } = result.continent;
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  let landCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isWaterTerrain(terrainMatrix[y]?.[x])) {
        landCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const bboxArea = maxX >= minX && maxY >= minY ? (maxX - minX + 1) * (maxY - minY + 1) : 1;
  const bboxFillRatio = landCount / bboxArea;

  // Detect large interior sand blobs far from any water cell
  const interiorSand = new Set<string>();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (terrainMatrix[y]?.[x] !== 'sand') continue;
      let nearWater = false;
      for (
        let dy = -INTERIOR_SAND_MIN_WATER_DIST;
        dy <= INTERIOR_SAND_MIN_WATER_DIST && !nearWater;
        dy++
      ) {
        for (let dx = -INTERIOR_SAND_MIN_WATER_DIST; dx <= INTERIOR_SAND_MIN_WATER_DIST; dx++) {
          if (isWaterTerrain(terrainMatrix[y + dy]?.[x + dx])) {
            nearWater = true;
            break;
          }
        }
      }
      if (!nearWater) interiorSand.add(keyOf(x, y));
    }
  }

  const seen = new Set<string>();
  let maxInteriorSandBlob = 0;
  for (const key of interiorSand) {
    if (seen.has(key)) continue;
    const [sx, sy] = key.split('_').map(Number);
    const q: [number, number][] = [[sx!, sy!]];
    seen.add(key);
    let size = 0;
    while (q.length > 0) {
      const [cx, cy] = q.pop()!;
      size++;
      for (const [dx, dy] of CARDINAL_DELTAS) {
        const nk = keyOf(cx + dx, cy + dy);
        if (interiorSand.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          q.push([cx + dx, cy + dy]);
        }
      }
    }
    if (size > maxInteriorSandBlob) maxInteriorSandBlob = size;
  }

  return { bboxFillRatio, maxInteriorSandBlob };
}

const MIN_LEDGE_RUN_SPACING_TILES = 6 as const;
const MIN_FENCE_COMPONENT_LENGTH = 3 as const;
const MAX_COASTAL_ROCK_OUTCROP_TILES = 7 as const;
const TREE_TRUNK_ROWS = 2 as const;

function findPortPropsOverlappingBuildings(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const { width, height } = result.continent;
  const buildingFootprintMask: boolean[][] = Array.from({ length: height }, () =>
    Array<boolean>(width).fill(false)
  );
  const stamped = resolvePoiLandmarksAndBuildings({
    continent: result.continent,
    pois: result.pois,
    buildingFootprintMask,
    unifiedPathGrid: result.routeNetwork.pathGrid,
    bridgeGrid: result.routeNetwork.bridgeGrid,
    tileSize: 32
  });

  const portProps = stamped.filter(
    (s) =>
      s.file.includes('dock_truck') ||
      s.file.includes('cargo') ||
      s.file.includes('lighthouse') ||
      s.file.includes('bollard')
  );

  const violations: string[] = [];
  for (const prop of portProps) {
    const gx = Math.round(prop.px / 32);
    const gy = Math.round(prop.py / 32);
    const pw = prop.file.includes('dock_truck') ? 3 : prop.file.includes('bollard') ? 1 : 2;
    const ph = prop.file.includes('bollard') ? 1 : 2;
    for (const poi of result.pois) {
      for (const b of poi.urbanLayout?.buildings ?? []) {
        const overlaps = !(
          gx + pw <= b.x ||
          gx >= b.x + b.width ||
          gy + ph <= b.y ||
          gy >= b.y + b.height
        );
        if (overlaps) {
          violations.push(
            `${prop.file}@(${gx},${gy}) overlaps ${poi.id}/${b.type}@(${b.x},${b.y})`
          );
        }
      }
    }
  }
  return violations;
}

function findVignettesOverlappingTrees(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const violations: string[] = [];
  const vignettes = result.microVignettes ?? [];
  for (const v of vignettes) {
    for (const t of result.wilderness.trees) {
      const overhang = Math.max(0, t.height - TREE_TRUNK_ROWS);
      const tMinY = t.y - overhang;
      const tMaxY = t.y + TREE_TRUNK_ROWS;
      const overlaps = !(
        t.x + t.width <= v.bounds.x ||
        t.x >= v.bounds.x + v.bounds.w ||
        tMaxY <= v.bounds.y ||
        tMinY >= v.bounds.y + v.bounds.h
      );
      if (overlaps) {
        violations.push(
          `vignette:${v.kind}@(${v.bounds.x},${v.bounds.y}) overlaps tree:${t.prefabFile}@(${t.x},${t.y})`
        );
      }
    }
  }
  return violations;
}

function findLedgeTerrainAndClusteringViolations(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const { terrainMatrix, heightmap, resolvedMountain } = result.continent;
  const ledges = result.ledges ?? [];
  const violations: string[] = [];

  for (const run of ledges) {
    for (const c of run.cells) {
      for (const dy of [-1, 0, 1] as const) {
        const ty = c.y + dy;
        const terr = terrainMatrix[ty]?.[c.x];
        const elev = heightmap[ty]?.[c.x] ?? 0;
        const isFoot = Boolean(resolvedMountain.occupiedFootCells[ty]?.[c.x]);
        if (terr !== 'grass' || elev !== 0 || isFoot) {
          violations.push(
            `ledge@(${c.x},${c.y}) lane y=${ty} invalid(${terr ?? '?'}/e${elev}${isFoot ? '/foot' : ''})`
          );
        }
      }
    }
  }

  // Check pairwise clustering between distinct ledge runs
  for (let i = 0; i < ledges.length; i++) {
    const a = ledges[i]!;
    if (a.cells.length === 0) continue;
    let aMinX = Infinity;
    let aMaxX = -Infinity;
    let aMinY = Infinity;
    let aMaxY = -Infinity;
    for (const c of a.cells) {
      if (c.x < aMinX) aMinX = c.x;
      if (c.x > aMaxX) aMaxX = c.x;
      if (c.y < aMinY) aMinY = c.y;
      if (c.y > aMaxY) aMaxY = c.y;
    }

    for (let j = i + 1; j < ledges.length; j++) {
      const b = ledges[j]!;
      if (b.cells.length === 0) continue;
      let bMinX = Infinity;
      let bMaxX = -Infinity;
      let bMinY = Infinity;
      let bMaxY = -Infinity;
      for (const c of b.cells) {
        if (c.x < bMinX) bMinX = c.x;
        if (c.x > bMaxX) bMaxX = c.x;
        if (c.y < bMinY) bMinY = c.y;
        if (c.y > bMaxY) bMaxY = c.y;
      }

      const dx = bMaxX < aMinX ? aMinX - bMaxX : aMaxX < bMinX ? bMinX - aMaxX : 0;
      const dy = bMaxY < aMinY ? aMinY - bMaxY : aMaxY < bMinY ? bMinY - aMaxY : 0;
      const dist = Math.max(dx, dy);
      if (dist < MIN_LEDGE_RUN_SPACING_TILES) {
        violations.push(
          `clustered ledges (${aMinX},${aMinY}) & (${bMinX},${bMinY}) dist=${dist} < ${MIN_LEDGE_RUN_SPACING_TILES}`
        );
      }
    }
  }
  return violations;
}

function findTreesOverlappingMountains(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const { heightmap, resolvedMountain } = result.continent;
  const violations: string[] = [];

  for (const t of result.wilderness.trees) {
    const overhang = Math.max(0, t.height - TREE_TRUNK_ROWS);
    let hit = false;
    for (let cy = t.y - overhang; cy < t.y + TREE_TRUNK_ROWS && !hit; cy++) {
      for (let cx = t.x; cx < t.x + t.width; cx++) {
        if ((heightmap[cy]?.[cx] ?? 0) > 0 || resolvedMountain.occupiedFootCells[cy]?.[cx]) {
          violations.push(`${t.prefabFile}@(${t.x},${t.y}) hits mountain@(${cx},${cy})`);
          hit = true;
          break;
        }
      }
    }
  }
  return violations;
}

function findOrphanShortFences(result: RegionalGenerationPipelineResult): readonly string[] {
  const fenceCells = new Map<string, { x: number; y: number; source: string }>();

  for (const poi of result.pois) {
    if (poi.type === 'route_gate') continue;
    for (const p of poi.urbanLayout?.props ?? []) {
      if (p.type === 'fence_h' || p.type === 'fence_v' || p.prefabFile.includes('fence')) {
        fenceCells.set(keyOf(p.x, p.y), { x: p.x, y: p.y, source: poi.id });
      }
    }
  }
  for (const p of result.wilderness.props) {
    if (p.type === 'fence_h' || p.type === 'fence_v' || p.prefabFile.includes('fence')) {
      fenceCells.set(keyOf(p.x, p.y), { x: p.x, y: p.y, source: 'wilderness' });
    }
  }

  // Exempt fences directly adjacent to a route_gate (hermetic flank seals)
  const gateZoneKeys = new Set<string>();
  for (const poi of result.pois) {
    if (poi.type !== 'route_gate') continue;
    for (let y = poi.gridY - 4; y <= poi.gridY + poi.footprint.height + 4; y++) {
      for (let x = poi.gridX - 4; x <= poi.gridX + poi.footprint.width + 4; x++) {
        gateZoneKeys.add(keyOf(x, y));
      }
    }
  }

  const visited = new Set<string>();
  const violations: string[] = [];

  for (const [startKey, startCell] of fenceCells.entries()) {
    if (visited.has(startKey)) continue;
    const queue: { x: number; y: number; source: string }[] = [startCell];
    const comp: { x: number; y: number; source: string }[] = [];
    visited.add(startKey);

    while (queue.length > 0) {
      const cur = queue.pop()!;
      comp.push(cur);
      for (const [dx, dy] of CARDINAL_DELTAS) {
        const nk = keyOf(cur.x + dx, cur.y + dy);
        const nb = fenceCells.get(nk);
        if (nb && !visited.has(nk)) {
          visited.add(nk);
          queue.push(nb);
        }
      }
    }

    const nearGate = comp.some((c) => gateZoneKeys.has(keyOf(c.x, c.y)));
    if (!nearGate && comp.length < MIN_FENCE_COMPONENT_LENGTH) {
      violations.push(`${startCell.source}@(${startCell.x},${startCell.y}) len=${comp.length}`);
    }
  }
  return violations;
}

function findTallGrassBushCheckerboard(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const tg = result.wilderness.tallGrassGrid;
  const violations: string[] = [];

  for (const p of result.wilderness.props) {
    if (tg[p.y]?.[p.x]) {
      violations.push(`prop:${p.type}@(${p.x},${p.y}) inside tallGrass`);
      continue;
    }
    if (p.type !== 'bush') continue;
    let adjTallGrass = 0;
    for (const [dx, dy] of CARDINAL_DELTAS) {
      if (tg[p.y + dy]?.[p.x + dx]) adjTallGrass++;
    }
    if (adjTallGrass >= 2) {
      violations.push(`bush@(${p.x},${p.y}) sandwiched by ${adjTallGrass} tallGrass sides`);
    }
  }
  return violations;
}

function findMislabeledSpritesAndBeachWalls(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const { terrainMatrix } = result.continent;
  const violations: string[] = [];

  // 1. Mislabeled sprite ban: poke_log_fallen_trio.png is actually a 48x16 3-tile jumpable ledge sheet,
  //    and poke_fern_wild_bush.png visually mimics wild tall grass causing 1-to-1 checkerboards.
  for (const p of result.wilderness.props) {
    if (
      p.prefabFile.includes('poke_log_fallen_trio') ||
      p.prefabFile.includes('poke_fern_wild_bush')
    ) {
      violations.push(`banned_sprite:${p.prefabFile}@(${p.x},${p.y})`);
    }
  }
  for (const v of result.microVignettes ?? []) {
    for (const vp of v.props) {
      if (
        vp.prefabFile.includes('poke_log_fallen_trio') ||
        vp.prefabFile.includes('poke_fern_wild_bush')
      ) {
        violations.push(`banned_vignette_sprite:${vp.prefabFile}@(${vp.x},${vp.y})`);
      }
    }
  }

  // 2. Zero long (>= 8-tile) parallel rock walls lining open beaches (only compact <=7-tile transverse headlands)
  const sandRocks = new Map<string, { x: number; y: number }>();
  for (const p of result.wilderness.props) {
    if (p.type === 'boulder' && terrainMatrix[p.y]?.[p.x] === 'sand') {
      sandRocks.set(keyOf(p.x, p.y), { x: p.x, y: p.y });
    }
  }

  const visited = new Set<string>();
  for (const [startKey, startPt] of sandRocks.entries()) {
    if (visited.has(startKey)) continue;
    const queue: { x: number; y: number }[] = [startPt];
    visited.add(startKey);
    let size = 0;

    while (queue.length > 0) {
      const cur = queue.pop()!;
      size++;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nk = keyOf(cur.x + dx, cur.y + dy);
          const nb = sandRocks.get(nk);
          if (nb && !visited.has(nk)) {
            visited.add(nk);
            queue.push(nb);
          }
        }
      }
    }

    if (size > MAX_COASTAL_ROCK_OUTCROP_TILES) {
      violations.push(`long beach rock wall@(${startPt.x},${startPt.y}) len=${size}`);
    }
  }
  return violations;
}

function findDoubleFencesOrTreeFenceOverlaps(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const violations: string[] = [];

  // 1. Collect all non-gate urban & wilderness fences
  const fenceCells = new Map<
    string,
    { x: number; y: number; type: string; source: string; prefabFile: string }
  >();
  for (const poi of result.pois) {
    if (poi.type === 'route_gate') continue;
    for (const p of poi.urbanLayout?.props ?? []) {
      if (p.type === 'fence_h' || p.type === 'fence_v' || p.prefabFile.includes('fence')) {
        fenceCells.set(keyOf(p.x, p.y), {
          x: p.x,
          y: p.y,
          type: p.type,
          source: poi.id,
          prefabFile: p.prefabFile
        });
      }
    }
  }
  for (const p of result.wilderness.props) {
    if (p.type === 'fence_h' || p.type === 'fence_v' || p.prefabFile.includes('fence')) {
      fenceCells.set(keyOf(p.x, p.y), {
        x: p.x,
        y: p.y,
        type: p.type,
        source: 'wilderness',
        prefabFile: p.prefabFile
      });
    }
  }

  // 2. Zero trees (trunk OR canopy) overlapping any non-gate fence
  for (const t of result.wilderness.trees) {
    const overhang = Math.max(0, t.height - TREE_TRUNK_ROWS);
    const minY = t.y - overhang;
    const maxY = t.y + TREE_TRUNK_ROWS - 1;
    let hit = false;
    for (let cy = minY; cy <= maxY && !hit; cy++) {
      for (let cx = t.x; cx < t.x + t.width; cx++) {
        const hitFence = fenceCells.get(keyOf(cx, cy));
        if (hitFence) {
          violations.push(
            `tree:${t.prefabFile}@(${t.x},${t.y}) overlaps fence:${hitFence.source}@(${cx},${cy})`
          );
          hit = true;
          break;
        }
      }
    }
  }

  // 3. Zero double concentric wilderness fences flanking any urban city parcel fence
  const urbanFencePoints = [...fenceCells.values()].filter((f) => f.source !== 'wilderness');
  for (const f of fenceCells.values()) {
    if (f.source !== 'wilderness') continue;
    if (f.prefabFile.startsWith('poke_fence_white_')) continue;
    const doublesUrbanFence = urbanFencePoints.some(
      (u) => Math.abs(u.x - f.x) <= 3 && Math.abs(u.y - f.y) <= 3
    );
    if (doublesUrbanFence) {
      violations.push(`wilderness_double_fence@(${f.x},${f.y})`);
    }
  }

  return violations;
}

const BLOCK10_PALETTE_SCAN_RADIUS = 3 as const;
const BLOCK10_PORT_WEST_PAD = 4 as const;
const BLOCK10_PORT_EAST_OFFSET = 10 as const;
const BLOCK10_PORT_SOUTH_OFFSET = 17 as const;
const BLOCK10_PORT_SOUTH_OFFSET_SMALL = 9 as const;
const BLOCK10_LARGE_WORLD_MIN_W = 256 as const;
const BLOCK10_MIN_COURTYARD_CELLS = 4 as const;
const BLOCK10_MAX_PALETTE_ISSUES = 6 as const;

function hasOppositeMountainPaletteNeighbor(
  x: number,
  y: number,
  opp: 'gray' | 'brown',
  heightmap: readonly (readonly number[])[],
  palMatrix: readonly (readonly (string | null | undefined)[])[]
): boolean {
  for (let dy = -BLOCK10_PALETTE_SCAN_RADIUS; dy <= BLOCK10_PALETTE_SCAN_RADIUS; dy++) {
    for (let dx = -BLOCK10_PALETTE_SCAN_RADIUS; dx <= BLOCK10_PALETTE_SCAN_RADIUS; dx++) {
      if ((heightmap[y + dy]?.[x + dx] ?? 0) > 0 && palMatrix[y + dy]?.[x + dx] === opp) {
        return true;
      }
    }
  }
  return false;
}

function findBlock10PaletteAndPortViolations(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const issues: string[] = [];
  const { width: W, height: H, heightmap, geologicalClusters } = result.continent;
  const palMatrix = geologicalClusters?.paletteMatrix;

  if (palMatrix) {
    for (let y = 0; y < H && issues.length < BLOCK10_MAX_PALETTE_ISSUES; y++) {
      for (let x = 0; x < W && issues.length < BLOCK10_MAX_PALETTE_ISSUES; x++) {
        if ((heightmap[y]?.[x] ?? 0) <= 0) continue;
        const pal = palMatrix[y]?.[x];
        if (pal !== 'gray' && pal !== 'brown') continue;
        const opp = pal === 'gray' ? 'brown' : 'gray';
        if (hasOppositeMountainPaletteNeighbor(x, y, opp, heightmap, palMatrix)) {
          issues.push(`mountain_palette_collision@(${x},${y})`);
        }
      }
    }
  }

  const port = result.pois.find((p) => p.type === 'port_dock');
  if (port) {
    const gx = port.gridX;
    const gy = port.gridY;
    const portSouthOffset =
      W >= BLOCK10_LARGE_WORLD_MIN_W ? BLOCK10_PORT_SOUTH_OFFSET : BLOCK10_PORT_SOUTH_OFFSET_SMALL;
    for (const r of result.routeNetwork.maritimeRockObstacles ?? []) {
      if (
        r.x >= gx - BLOCK10_PORT_WEST_PAD &&
        r.x <= gx + BLOCK10_PORT_EAST_OFFSET &&
        r.y >= gy &&
        r.y <= gy + portSouthOffset
      ) {
        issues.push(`port_exclusion_rock@(${r.x},${r.y})`);
      }
    }
    for (const npc of result.npcs ?? []) {
      if (
        npc.archetype === 'swimmer' &&
        npc.x >= gx - BLOCK10_PORT_WEST_PAD &&
        npc.x <= gx + BLOCK10_PORT_EAST_OFFSET &&
        npc.y >= gy &&
        npc.y <= gy + portSouthOffset
      ) {
        issues.push(`port_exclusion_swimmer@(${npc.x},${npc.y})`);
      }
    }
  }
  return issues;
}

function findBlock10UrbanHygieneViolations(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const issues: string[] = [];
  const { terrainMatrix } = result.continent;

  for (const t of result.wilderness.trees) {
    if (!t.prefabFile.includes('pine')) continue;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < t.width; dx++) {
        if (terrainMatrix[t.y + dy]?.[t.x + dx] === 'sand') {
          issues.push(`pine_on_sand@(${t.x},${t.y})`);
          break;
        }
      }
    }
  }

  for (const poi of result.pois) {
    const layout = poi.urbanLayout;
    if (!layout) continue;
    const plazaSet = new Set(layout.pavedPlazaCells.map((c) => keyOf(c.x, c.y)));
    const fenceSet = new Set<string>();
    for (const p of layout.props) {
      if (p.type === 'fence_h' || p.type === 'fence_v') fenceSet.add(keyOf(p.x, p.y));
      if (
        (p.prefabFile === 'poke_flowers_red.png' || p.prefabFile === 'poke_flowers_yellow.png') &&
        plazaSet.has(keyOf(p.x, p.y))
      ) {
        issues.push(`wild_flower_on_plaza:${poi.id}@(${p.x},${p.y})`);
      }
    }
    for (const p of layout.props) {
      if (p.type !== 'bench') continue;
      if (
        fenceSet.has(keyOf(p.x, p.y - 1)) ||
        fenceSet.has(keyOf(p.x + 1, p.y - 1)) ||
        fenceSet.has(keyOf(p.x, p.y + 1)) ||
        fenceSet.has(keyOf(p.x + 1, p.y + 1))
      ) {
        issues.push(`bench_touching_fence:${poi.id}@(${p.x},${p.y})`);
      }
    }
  }
  return issues;
}

function floodZeroHeightComponent(
  start: number,
  heightmap: readonly (readonly number[])[],
  visited: Uint8Array,
  W: number,
  H: number
): number {
  const comp: number[] = [start];
  visited[start] = 1;
  for (let i = 0; i < comp.length; i++) {
    const ci = comp[i]!;
    const cx = ci % W;
    const cy = Math.floor(ci / W);
    for (const [dx, dy] of CARDINAL_DELTAS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const ni = ny * W + nx;
      if (!visited[ni] && (heightmap[ny]?.[nx] ?? 0) === 0) {
        visited[ni] = 1;
        comp.push(ni);
      }
    }
  }
  return comp.length;
}

function findBlock10TopographyAndNpcViolations(
  result: RegionalGenerationPipelineResult
): readonly string[] {
  const issues: string[] = [];
  const { width: W, height: H, heightmap } = result.continent;

  const visited = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if ((x === 0 || y === 0 || x === W - 1 || y === H - 1) && (heightmap[y]?.[x] ?? 0) === 0) {
        const idx = y * W + x;
        if (!visited[idx]) floodZeroHeightComponent(idx, heightmap, visited, W, H);
      }
    }
  }
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const idx = y * W + x;
      if ((heightmap[y]?.[x] ?? 0) !== 0 || visited[idx]) continue;
      const size = floodZeroHeightComponent(idx, heightmap, visited, W, H);
      if (size >= BLOCK10_MIN_COURTYARD_CELLS) {
        issues.push(`enclosed_mountain_courtyard@(${x},${y},size=${size})`);
      }
    }
  }

  const ledgeSet = new Set<string>();
  for (const l of result.ledges ?? []) {
    for (const c of l.cells) ledgeSet.add(keyOf(c.x, c.y));
  }
  const canopySet = new Set<string>();
  for (const t of result.wilderness.trees) {
    const topY = t.y - (t.height - TREE_TRUNK_ROWS);
    for (let cy = topY; cy <= t.y + 1; cy++) {
      for (let cx = t.x; cx < t.x + t.width; cx++) {
        canopySet.add(keyOf(cx, cy));
      }
    }
  }
  const signFrontSet = new Set<string>();
  const bldSet = new Set<string>();
  for (const p of result.pois) {
    for (const b of p.urbanLayout?.buildings ?? []) {
      for (let dy = 0; dy < b.height; dy++) {
        for (let dx = 0; dx < b.width; dx++) bldSet.add(keyOf(b.x + dx, b.y + dy));
      }
    }
    for (const pr of p.urbanLayout?.props ?? []) {
      if (pr.type === 'signpost' || pr.prefabFile.includes('signpost')) {
        signFrontSet.add(keyOf(pr.x, pr.y + 1));
      }
    }
  }
  for (const pr of result.wilderness.props) {
    if (pr.type === 'signpost' || pr.prefabFile.includes('signpost')) {
      signFrontSet.add(keyOf(pr.x, pr.y + 1));
    }
  }

  for (const npc of result.npcs ?? []) {
    const k = keyOf(npc.x, npc.y);
    const isPok = npc.archetype.startsWith('pokemon_') || npc.contextTag.includes('pokemon');
    if (ledgeSet.has(k)) issues.push(`npc_on_ledge:${npc.id}@(${npc.x},${npc.y})`);
    if (canopySet.has(k)) issues.push(`npc_in_canopy:${npc.id}@(${npc.x},${npc.y})`);
    if (signFrontSet.has(k)) issues.push(`npc_on_sign_front:${npc.id}@(${npc.x},${npc.y})`);
    if (
      !isPok &&
      npc.archetype !== 'swimmer' &&
      bldSet.has(keyOf(npc.x - 1, npc.y)) &&
      bldSet.has(keyOf(npc.x + 1, npc.y))
    ) {
      issues.push(`npc_in_1tile_alley:${npc.id}@(${npc.x},${npc.y})`);
    }
  }
  return issues;
}

describe('Strict Map Golden Rules Judge ("El Juez Implacable")', () => {
  describe.each(JUDGE_TARGETS)('$label', (target) => {
    const map = target.generate();

    it('Rule 2A: zero wooden bridges stamped on dry land (sand/grass)', () => {
      const dryBridges = findBridgesOnDryLand(map);
      expect(
        dryBridges,
        `Bridges on dry land (${dryBridges.length}): ${dryBridges.slice(0, 8).join(', ')}`
      ).toHaveLength(0);
    });

    it('Rule 2B: Vermilion Port departure sea corridor is 100% unobstructed', () => {
      const obstructions = findPortDepartureObstructions(map);
      expect(obstructions, `Port blocked: ${obstructions.slice(0, 6).join('; ')}`).toHaveLength(0);
    });

    it('Rule 3: zero buildings overlapping cliffs, water, sand, or mixed elevations', () => {
      const badBuildings = findBuildingTerrainViolations(map);
      expect(
        badBuildings,
        `Buildings on invalid terrain (${badBuildings.length}): ${badBuildings.slice(0, 8).join(', ')}`
      ).toHaveLength(0);
    });

    it('Rule 4: zero ghost stone plazas stranded away from buildings', () => {
      const ghostPlazas = findGhostPlazaCells(map);
      expect(
        ghostPlazas,
        `Ghost plaza cells (${ghostPlazas.length}): ${ghostPlazas.slice(0, 8).join(', ')}`
      ).toHaveLength(0);
    });

    it('Rule 5: zero fences or bush rows stamped on beach sand', () => {
      const beachFences = findBeachFenceOrBushViolations(map);
      expect(
        beachFences,
        `Beach fences/bushes (${beachFences.length}): ${beachFences.slice(0, 8).join(', ')}`
      ).toHaveLength(0);
    });

    it('Rule 1 & 7: walkable early progression, <=2 Badge 5+ Surf islands, reachable League stairs', () => {
      const report = checkProgressionReachability(map);
      expect(
        report.unreachableWithSurf,
        `Completely unreachable POIs (even with Surf): ${report.unreachableWithSurf.join(', ')}`
      ).toHaveLength(0);
      expect(
        report.earlySettlementsNeedingSurf,
        `Early settlements (< Badge ${BADGE_SURF_THRESHOLD}) requiring Surf: ${report.earlySettlementsNeedingSurf.join(', ')}`
      ).toHaveLength(0);
      expect(
        report.surfOnlySettlements.length,
        `Too many Surf-only settlements (${report.surfOnlySettlements.join(', ')})`
      ).toBeLessThanOrEqual(MAX_SURF_ONLY_SETTLEMENTS);
    });

    it('Rule 11: organic forests without robotic vertical tree columns', () => {
      const treeMetrics = measureRoboticTreeColumns(map);
      expect(
        treeMetrics.ratio,
        `Robotic vertical tree columns: ${treeMetrics.roboticColumnTrees}/${treeMetrics.totalTrees} trees (${(treeMetrics.ratio * 100).toFixed(1)}%, max column run=${treeMetrics.maxColumnRun})`
      ).toBeLessThanOrEqual(MAX_ROBOTIC_COLUMN_TREE_RATIO);
    });

    it('Rule 12: continuous FireRed maritime rock barriers (no sparse isolated specks)', () => {
      const rockMetrics = measureIsolatedMaritimeRocks(map);
      expect(
        rockMetrics.ratio,
        `Sparse maritime rocks: ${rockMetrics.isolated}/${rockMetrics.total} isolated specks (${(rockMetrics.ratio * 100).toFixed(1)}%)`
      ).toBeLessThanOrEqual(MAX_ISOLATED_MARITIME_ROCK_RATIO);
    });

    it('Rule 9 & 15: non-boxy continent silhouette and zero giant interior sand blobs', () => {
      const shape = measureSilhouetteAndInteriorSand(map);
      expect(
        shape.bboxFillRatio,
        `Boxy square silhouette: land fills ${(shape.bboxFillRatio * 100).toFixed(1)}% of its bounding box`
      ).toBeLessThanOrEqual(MAX_SQUARE_BOX_FILL_RATIO);
      expect(
        shape.maxInteriorSandBlob,
        `Giant naked interior sand blob detected: ${shape.maxInteriorSandBlob} contiguous cells far from water`
      ).toBeLessThanOrEqual(MAX_INTERIOR_SAND_BLOB_CELLS);
    });

    it('Rule 16: zero port truck/cargo props overlapping city buildings', () => {
      const overlaps = findPortPropsOverlappingBuildings(map);
      expect(
        overlaps,
        `Port props overlapping buildings (${overlaps.length}): ${overlaps.slice(0, 6).join('; ')}`
      ).toHaveLength(0);
    });

    it('Rule 17: zero fountains or vignettes overlapping tree trunks or canopies', () => {
      const overlaps = findVignettesOverlappingTrees(map);
      expect(
        overlaps,
        `Vignettes overlapping trees (${overlaps.length}): ${overlaps.slice(0, 6).join('; ')}`
      ).toHaveLength(0);
    });

    it('Rule 18: jumpable ledges strictly on dry flat grass and spaced >= 6 tiles apart', () => {
      const badLedges = findLedgeTerrainAndClusteringViolations(map);
      expect(
        badLedges,
        `Invalid/clustered ledges (${badLedges.length}): ${badLedges.slice(0, 8).join('; ')}`
      ).toHaveLength(0);
    });

    it('Rule 19: zero trees (trunk or canopy) overlapping mountain cliffs or feet', () => {
      const mountainTrees = findTreesOverlappingMountains(map);
      expect(
        mountainTrees,
        `Trees overlapping mountains (${mountainTrees.length}): ${mountainTrees.slice(0, 8).join('; ')}`
      ).toHaveLength(0);
    });

    it('Rule 20: zero orphan 1-2 tile fence stubs outside route gate flanks', () => {
      const orphanFences = findOrphanShortFences(map);
      expect(
        orphanFences,
        `Orphan short fences (${orphanFences.length}): ${orphanFences.slice(0, 8).join(', ')}`
      ).toHaveLength(0);
    });

    it('Rule 21: zero bushes/props interleaved checkerboard-style inside tall grass patches', () => {
      const interleaved = findTallGrassBushCheckerboard(map);
      expect(
        interleaved,
        `Tall grass / bush checkerboard (${interleaved.length}): ${interleaved.slice(0, 8).join('; ')}`
      ).toHaveLength(0);
    });

    it('Rule 22: zero mislabeled ledge-log/fern sprites and zero long parallel beach rock walls', () => {
      const beachDefects = findMislabeledSpritesAndBeachWalls(map);
      expect(
        beachDefects,
        `Mislabeled sprites or beach walls (${beachDefects.length}): ${beachDefects.slice(0, 8).join(', ')}`
      ).toHaveLength(0);
    });

    it('Rule 23: single-owner Parcel-First city fence frames (zero double wilderness fences, zero tree/fence overlaps)', () => {
      const fenceViolations = findDoubleFencesOrTreeFenceOverlaps(map);
      expect(
        fenceViolations,
        `City fence frame violations (${fenceViolations.length}): ${fenceViolations.slice(0, 8).join(', ')}`
      ).toHaveLength(0);
    });

    it('Rule 24 (Block 10A/10B): single-palette mountain proximity and unobstructed Vermilion Port exclusion zone', () => {
      if (!target.isParcelFirst) return;
      const issues = findBlock10PaletteAndPortViolations(map);
      expect(issues, `Block 10A/10B issues: ${issues.slice(0, 8).join(', ')}`).toHaveLength(0);
    });

    it('Rule 25 (Block 10C): zero pines on sand, zero wild grass flowers on paved plazas, and zero benches touching fences', () => {
      if (!target.isParcelFirst) return;
      const issues = findBlock10UrbanHygieneViolations(map);
      expect(issues, `Block 10C urban issues: ${issues.slice(0, 8).join(', ')}`).toHaveLength(0);
    });

    it('Rule 26 (Block 10D): zero enclosed mountain courtyards and 100% overlay-clean NPCs (no ledges/canopies/sign-fronts/alleys)', () => {
      if (!target.isParcelFirst) return;
      const issues = findBlock10TopographyAndNpcViolations(map);
      expect(issues, `Block 10D issues: ${issues.slice(0, 8).join(', ')}`).toHaveLength(0);
    });
  });
});
