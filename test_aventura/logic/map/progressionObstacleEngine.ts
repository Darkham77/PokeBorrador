/**
 * src/logic/map/progressionObstacleEngine.ts
 *
 * PROGRESSION OBSTACLE & HM ROADBLOCK ENGINE (PHASE 4)
 *
 * Places iconic Game Freak HM exploration roadblocks:
 *   1. Cuttable Trees (poke_tree_cuttable.png) - Required: Badge 2 (Cascade Badge).
 *      Placed on route side clearings, alcove shortcuts, and forest fringes.
 *   2. Strength Boulders (poke_rock_boulder.png) - Required: Badge 4 (Rainbow Badge).
 *      Placed near mountain canyon entrances and rock plateaus.
 *   3. Strict Anti-Softlock Guarantee:
 *      Obstacles block optional shortcuts or dead-end item clearings, never
 *      sealing off the only bidirectional path between settlements.
 */

import { DECORATION_DEFAULT_SEED } from '../../config/studioConstants.ts';
import type { POINode } from '../../types/map/poiTypes.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import { isCellAdjacentToMountainStairs } from './continentMountainEngine.ts';
import { createLcgRng } from './noise/lcgRng.ts';
import { resolveNaturalBushPrefab } from './wildernessBoundarySealing.ts';

export interface ProgressionObstacleFlank {
  readonly x: number;
  readonly y: number;
  readonly prefabFile: string;
}

export interface ProgressionObstacle {
  readonly id: string;
  readonly type: 'cut_tree' | 'strength_boulder';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly prefabFile: string;
  readonly requiredGymBadge: number;
  readonly flankingProps?: readonly ProgressionObstacleFlank[];
}

export interface GenerateObstaclesOptions {
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly pois: readonly POINode[];
  readonly seed?: number;
  readonly maxCutTrees?: number;
  readonly maxStrengthBoulders?: number;
}

const DEFAULT_MAX_CUT_TREES = 3;
const DEFAULT_MAX_STRENGTH_BOULDERS = 2;
const MIN_OBSTACLE_SEPARATION = 45;
const OBSTACLE_POI_CLEARANCE_MARGIN = 4;
const MAX_BARRIER_RAYCAST_DISTANCE = 7 as const;
const MAX_CHOKE_CORRIDOR_SPAN = 6 as const;
const MAX_CUT_FLANKING_PROPS = 3 as const;
const MAX_STRENGTH_FLANKING_PROPS = 4 as const;
const OBSTACLE_WATER_CLEARANCE_RADIUS = 2 as const;

const CUT_TREE_ASSET = 'poke_tree_cuttable.png' as const;
const STRENGTH_BOULDER_ASSET = 'poke_rock_boulder_brown_large.png' as const;
const CANDIDATE_PATH_PROXIMITY_RADIUS = 3 as const;
const CANDIDATE_MOUNTAIN_PROXIMITY_RADIUS = 3 as const;
const CANDIDATE_SEARCH_MARGIN = 6 as const;

function isNearPathGrid(
  x: number,
  y: number,
  pathGrid: readonly (readonly boolean[])[],
  radius: number
): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (pathGrid[y + dy]?.[x + dx]) {
        return true;
      }
    }
  }
  return false;
}

function isNearMountainHeightmap(
  x: number,
  y: number,
  heightmap: readonly (readonly number[])[],
  radius: number
): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if ((heightmap[y + dy]?.[x + dx] ?? 0) > 0) {
        return true;
      }
    }
  }
  return false;
}

export function generateProgressionObstacles(
  options: GenerateObstaclesOptions
): readonly ProgressionObstacle[] {
  const {
    continent,
    pathGrid,
    pois,
    maxCutTrees = DEFAULT_MAX_CUT_TREES,
    maxStrengthBoulders = DEFAULT_MAX_STRENGTH_BOULDERS
  } = options;

  const W = continent.width;
  const H = continent.height;

  const nextRng = createLcgRng(options.seed ?? DECORATION_DEFAULT_SEED);

  // Exclude POI footprints and immediate doorsteps
  const excluded = Array.from({ length: H }, () => Array(W).fill(false));
  for (const poi of pois) {
    const minX = Math.max(0, poi.gridX - OBSTACLE_POI_CLEARANCE_MARGIN);
    const maxX = Math.min(W - 1, poi.gridX + poi.footprint.width + OBSTACLE_POI_CLEARANCE_MARGIN);
    const minY = Math.max(0, poi.gridY - OBSTACLE_POI_CLEARANCE_MARGIN);
    const maxY = Math.min(H - 1, poi.gridY + poi.footprint.height + OBSTACLE_POI_CLEARANCE_MARGIN);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        excluded[y]![x] = true;
      }
    }
  }

  const isRouteGateZone = (x: number, y: number): boolean =>
    pois.some(
      (p) =>
        p.type === 'route_gate' &&
        x >= p.gridX - 1 &&
        x <= p.gridX + p.footprint.width &&
        y >= p.gridY - 1 &&
        y <= p.gridY + p.footprint.height
    );

  const isCellValidGround = (x: number, y: number): boolean => {
    if (x < 3 || x >= W - 3 || y < 3 || y >= H - 3) return false;
    if (excluded[y]![x]) return false;
    if (pathGrid[y]?.[x]) return false;
    const pathBridgeV = Boolean(pathGrid[y - 1]?.[x] && pathGrid[y + 1]?.[x]);
    const pathBridgeH = Boolean(pathGrid[y]?.[x - 1] && pathGrid[y]?.[x + 1]);
    if (pathBridgeV || pathBridgeH) return false;
    if (isRouteGateZone(x, y)) return false;
    if ((continent.heightmap[y]?.[x] ?? 0) !== 0) return false;
    if (continent.terrainMatrix[y]?.[x] !== 'grass') return false;
    if (continent.resolvedMountain.occupiedFootCells[y]?.[x]) return false;
    if (continent.resolvedMountain.cellDetails[y]?.[x]) return false;

    if (isCellAdjacentToMountainStairs(x, y, continent.resolvedMountain.cellDetails, W, H))
      return false;

    if (continent.placedStairs) {
      for (const s of continent.placedStairs) {
        if (Math.abs(s.x - x) <= 2 && Math.abs(s.y - y) <= 2) return false;
      }
    }

    // Must stay clear of coastal water so Auto-Sanar beach widening never turns ground under obstacles into sand
    for (let dy = -OBSTACLE_WATER_CLEARANCE_RADIUS; dy <= OBSTACLE_WATER_CLEARANCE_RADIUS; dy++) {
      for (let dx = -OBSTACLE_WATER_CLEARANCE_RADIUS; dx <= OBSTACLE_WATER_CLEARANCE_RADIUS; dx++) {
        const terr = continent.terrainMatrix[y + dy]?.[x + dx];
        if (terr === 'water' || terr === 'water_deep') return false;
      }
    }
    return true;
  };

  const obstacles: ProgressionObstacle[] = [];
  const occupied = new Set<string>();

  // Collect candidate roadside cells (cells 1-3 tiles away from pathGrid)
  const candidateCells: { x: number; y: number; nearMountain: boolean }[] = [];

  for (let y = CANDIDATE_SEARCH_MARGIN; y < H - CANDIDATE_SEARCH_MARGIN; y++) {
    for (let x = CANDIDATE_SEARCH_MARGIN; x < W - CANDIDATE_SEARCH_MARGIN; x++) {
      if (!isCellValidGround(x, y)) continue;

      if (isNearPathGrid(x, y, pathGrid, CANDIDATE_PATH_PROXIMITY_RADIUS)) {
        const nearMtn = isNearMountainHeightmap(
          x,
          y,
          continent.heightmap,
          CANDIDATE_MOUNTAIN_PROXIMITY_RADIUS
        );
        candidateCells.push({ x, y, nearMountain: nearMtn });
      }
    }
  }

  // Shuffle candidate cells
  for (let i = candidateCells.length - 1; i > 0; i--) {
    const j = Math.floor(nextRng() * (i + 1));
    const temp = candidateCells[i]!;
    candidateCells[i] = candidateCells[j]!;
    candidateCells[j] = temp;
  }

  let cutTreeCount = 0;
  let strengthCount = 0;
  const minSeparation = Math.min(MIN_OBSTACLE_SEPARATION, Math.floor(Math.min(W, H) / 4));

  for (const cand of candidateCells) {
    if (cutTreeCount >= maxCutTrees && strengthCount >= maxStrengthBoulders) break;

    const key = `${cand.x}_${cand.y}`;
    if (occupied.has(key)) continue;

    const isBuildingSolid = (bx: number, by: number): boolean => {
      for (const poi of pois) {
        if (poi.urbanLayout?.buildings) {
          for (const b of poi.urbanLayout.buildings) {
            if (bx >= b.x && bx < b.x + b.width && by >= b.y && by < b.y + b.height) return true;
          }
        }
      }
      return false;
    };

    const isImpassableBarrier = (bx: number, by: number): boolean => {
      if (bx < 0 || bx >= W || by < 0 || by >= H) return true;
      const mCell = continent.resolvedMountain.cellDetails[by]?.[bx];
      if (mCell?.role.includes('stairs')) return false;
      if ((continent.heightmap[by]?.[bx] ?? 0) > 0) return true;
      if (continent.resolvedMountain.occupiedFootCells[by]?.[bx]) return true;
      const terr = continent.terrainMatrix[by]?.[bx];
      if (terr === 'water' || terr === 'water_deep') return true;
      if (isBuildingSolid(bx, by)) return true;
      return false;
    };

    // Measure distance to impassable barriers in all 4 cardinal directions
    let hLeft = 1;
    while (hLeft <= MAX_BARRIER_RAYCAST_DISTANCE && !isImpassableBarrier(cand.x - hLeft, cand.y))
      hLeft++;
    const hitBarrierLeft = isImpassableBarrier(cand.x - hLeft, cand.y);

    let hRight = 1;
    while (hRight <= MAX_BARRIER_RAYCAST_DISTANCE && !isImpassableBarrier(cand.x + hRight, cand.y))
      hRight++;
    const hitBarrierRight = isImpassableBarrier(cand.x + hRight, cand.y);

    // Bounded laterally by West and East barriers -> vertical corridor (North-South transit)
    const isHorizontalChoke =
      hitBarrierLeft && hitBarrierRight && hLeft + hRight - 1 <= MAX_CHOKE_CORRIDOR_SPAN;

    let vUp = 1;
    while (vUp <= MAX_BARRIER_RAYCAST_DISTANCE && !isImpassableBarrier(cand.x, cand.y - vUp)) vUp++;
    const hitBarrierUp = isImpassableBarrier(cand.x, cand.y - vUp);

    let vDown = 1;
    while (vDown <= MAX_BARRIER_RAYCAST_DISTANCE && !isImpassableBarrier(cand.x, cand.y + vDown))
      vDown++;
    const hitBarrierDown = isImpassableBarrier(cand.x, cand.y + vDown);

    // Bounded vertically by North and South barriers -> horizontal corridor (West-East transit)
    const isVerticalChoke =
      hitBarrierUp && hitBarrierDown && vUp + vDown - 1 <= MAX_CHOKE_CORRIDOR_SPAN;

    // Must be an airtight bottleneck bounded on both ends by natural barriers (never an open field)
    if (!isHorizontalChoke && !isVerticalChoke) continue;

    const chokeWidth = isHorizontalChoke ? hLeft + hRight - 1 : vUp + vDown - 1;
    const canBeCut = chokeWidth <= 4 && cutTreeCount < maxCutTrees;
    const canBeStrength = strengthCount < maxStrengthBoulders;

    // Guarantee placing both cut trees and strength boulders
    let isStrength = false;
    let isCut = false;
    if (cutTreeCount === 0 && canBeCut && !cand.nearMountain) {
      isCut = true;
    } else if (strengthCount === 0 && canBeStrength && (cand.nearMountain || cutTreeCount > 0)) {
      isStrength = true;
    } else if (canBeCut) {
      isCut = true;
    } else if (canBeStrength) {
      isStrength = true;
    }
    if (!isStrength && !isCut) continue;

    const targetType = isStrength ? 'strength_boulder' : 'cut_tree';

    // Minimum distance from existing placed obstacles (guarantees region-wide dispersion)
    const tooClose = obstacles.some((obs) => {
      const dist = Math.hypot(obs.x - cand.x, obs.y - cand.y);
      const reqDist = obs.type === targetType ? minSeparation : 6;
      return dist < reqDist;
    });
    if (tooClose) continue;

    const fenceProp = isHorizontalChoke ? 'poke_fence_wood_h.png' : 'poke_fence_wood_v.png';
    const resolveFlankPrefab = (fx: number, fy: number): string => {
      const mBiome = continent.macroBiomes?.biomeGrid[fy]?.[fx];
      const terr = continent.terrainMatrix[fy]?.[fx];
      if (cand.nearMountain || terr === 'sand') {
        return resolveNaturalBushPrefab(mBiome, fx, fy);
      }
      return fenceProp;
    };
    const flanking: ProgressionObstacleFlank[] = [];

    if (isHorizontalChoke) {
      for (let dx = -(hLeft - 1); dx <= hRight - 1; dx++) {
        if (dx === 0) continue;
        const fx = cand.x + dx;
        const fy = cand.y;
        if (isImpassableBarrier(fx, fy)) continue;
        flanking.push({ x: fx, y: fy, prefabFile: resolveFlankPrefab(fx, fy) });
      }
    } else if (isVerticalChoke) {
      for (let dy = -(vUp - 1); dy <= vDown - 1; dy++) {
        if (dy === 0) continue;
        const fx = cand.x;
        const fy = cand.y + dy;
        if (isImpassableBarrier(fx, fy)) continue;
        flanking.push({ x: fx, y: fy, prefabFile: resolveFlankPrefab(fx, fy) });
      }
    }

    // Cut trees must block genuine narrow chokepoints with at most MAX_CUT_FLANKING_PROPS flanking props
    if (isCut && flanking.length > MAX_CUT_FLANKING_PROPS) {
      if (strengthCount < maxStrengthBoulders && flanking.length <= MAX_STRENGTH_FLANKING_PROPS) {
        isCut = false;
        isStrength = true;
      } else {
        continue;
      }
    }
    if (isStrength && flanking.length > MAX_STRENGTH_FLANKING_PROPS) {
      continue;
    }

    // Mathematical Anti-Bypass BFS: ensure player cannot walk around the obstacle
    const proposedBlocked = new Set<string>();
    proposedBlocked.add(`${cand.x}_${cand.y}`);
    for (const f of flanking) {
      proposedBlocked.add(`${f.x}_${f.y}`);
    }

    const isBlocked = (bx: number, by: number): boolean => {
      if (proposedBlocked.has(`${bx}_${by}`)) return true;
      return isImpassableBarrier(bx, by);
    };

    const SEARCH_RADIUS = 3;
    const canReach = (startX: number, startY: number, goalX: number, goalY: number): boolean => {
      if (isBlocked(startX, startY) || isBlocked(goalX, goalY)) return false;
      const queue: { x: number; y: number }[] = [{ x: startX, y: startY }];
      const visited = new Set<string>([`${startX}_${startY}`]); // runtime-set: Estructura o identificador procedural de aventura

      while (queue.length > 0) {
        const cur = queue.shift()!;
        if (cur.x === goalX && cur.y === goalY) return true;

        for (const [dx, dy] of [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0]
        ] as const) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (Math.abs(nx - cand.x) > SEARCH_RADIUS || Math.abs(ny - cand.y) > SEARCH_RADIUS)
            continue;
          const k = `${nx}_${ny}`;
          if (visited.has(k)) continue;
          if (isBlocked(nx, ny)) continue;

          visited.add(k);
          queue.push({ x: nx, y: ny });
        }
      }
      return false;
    };

    let hermetic = true;
    if (isVerticalChoke) {
      const startX = cand.x - 1;
      const goalX = cand.x + 1;
      if (!isBlocked(startX, cand.y) && !isBlocked(goalX, cand.y)) {
        if (canReach(startX, cand.y, goalX, cand.y)) hermetic = false;
      }
    } else if (isHorizontalChoke) {
      const startY = cand.y - 1;
      const goalY = cand.y + 1;
      if (!isBlocked(cand.x, startY) && !isBlocked(cand.x, goalY)) {
        if (canReach(cand.x, startY, cand.x, goalY)) hermetic = false;
      }
    }

    if (!hermetic) continue;

    for (const f of flanking) {
      occupied.add(`${f.x}_${f.y}`);
    }

    if (isStrength) {
      obstacles.push({
        id: `strength_boulder_${strengthCount + 1}`,
        type: 'strength_boulder',
        x: cand.x,
        y: cand.y,
        width: 1,
        height: 1,
        prefabFile: STRENGTH_BOULDER_ASSET,
        requiredGymBadge: 4,
        flankingProps: flanking
      });
      occupied.add(key);
      strengthCount++;
    } else if (isCut) {
      obstacles.push({
        id: `cut_tree_${cutTreeCount + 1}`,
        type: 'cut_tree',
        x: cand.x,
        y: cand.y,
        width: 1,
        height: 1,
        prefabFile: CUT_TREE_ASSET,
        requiredGymBadge: 2,
        flankingProps: flanking
      });
      occupied.add(key);
      cutTreeCount++;
    }
  }

  return obstacles;
}
