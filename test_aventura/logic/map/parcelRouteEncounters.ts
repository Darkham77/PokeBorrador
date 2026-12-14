/**
 * test_aventura/logic/map/parcelRouteEncounters.ts
 *
 * ROUTE TRAINERS & EXPLORATION REWARDS ENGINE (BLOCK 4C)
 *
 * Implements:
 *   1. Tactical Route Trainers: 2-5 trainers on standard corridors positioned at road bends,
 *      bridgeheads, tall-grass exits, ledges, mountain trails, and Surf resting islets with
 *      unobstructed cardinal line-of-sight and O(1) numeric-key spacing.
 *   2. Exploration Ground Items: BFS-verified off-road caches placed behind ledges, HM Cut/Strength
 *      obstacles, forest dead-ends, mountain alcoves, and Surf resting islets (`GroundItemPlacement`).
 */

import type { DisplayText } from '@francogp/auditor';

import type { CardinalDirection, POINode } from '../../types/map/poiTypes.ts';
import type {
  GroundItemPlacement,
  GroundItemPlacementOrigin,
  GroundItemRewardTier,
  RoutePersonality,
  RouteProgressionBadge,
  SurfRoutePlan
} from '../../types/map/routeDesignTypes.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import {
  NPC_ARCHETYPE_REGISTRY,
  pickBiomeWeightedNpcArchetype,
  resolveMacroBiomeAt,
  type WorldNpcArchetype
} from './npcBiomeRegistry.ts';
import type { WorldNpcPlacement } from './parcelNpcComposer.ts';
import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { ParcelRegionBlueprint, RouteParcelBlueprint } from './parcelRegionLayouts.ts';
import type { GridWaypoint } from './parcelRngUtils.ts';
import type { ProgressionObstacle } from './progressionObstacleEngine.ts';
import type { LedgeRun } from './routeLedgeEngine.ts';

export interface TacticalRouteTrainerSpec {
  readonly routeId: DisplayText;
  readonly x: number;
  readonly y: number;
  readonly facing: CardinalDirection;
  readonly archetype: WorldNpcArchetype;
  readonly contextTag: DisplayText;
}

export interface ComposeTacticalTrainersOptions {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly blueprint: ParcelRegionBlueprint;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly tallGrassGrid: readonly (readonly boolean[])[];
  readonly ledges?: readonly LedgeRun[];
  readonly surfRoutePlans?: readonly SurfRoutePlan[];
  readonly placed: readonly WorldNpcPlacement[];
  readonly rng: () => number;
  readonly tryPlaceTrainer: (spec: TacticalRouteTrainerSpec) => boolean;
}

export interface PlaceGroundItemsOptions {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly blueprint: ParcelRegionBlueprint;
  readonly pois: readonly POINode[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly ledges: readonly LedgeRun[];
  readonly progressionObstacles: readonly ProgressionObstacle[];
  readonly surfRoutePlans: readonly SurfRoutePlan[];
  readonly npcs: readonly WorldNpcPlacement[];
  readonly rng: () => number;
}

interface SightGridContext {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly tallGrassGrid: readonly (readonly boolean[])[];
  readonly ledgeKeys: ReadonlySet<number>;
}

interface ItemGridContext {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly occupiedIdx: Set<number>;
}

interface TrainerCandidate {
  readonly x: number;
  readonly y: number;
  readonly facing: CardinalDirection;
  readonly score: number;
}

interface AlcoveCandidate {
  readonly x: number;
  readonly y: number;
  readonly score: number;
  readonly origin: GroundItemPlacementOrigin;
  readonly rewardTier: GroundItemRewardTier;
}

const BADGE_NONE: RouteProgressionBadge = 0;
const BADGE_CUT: RouteProgressionBadge = 2;
const BADGE_STRENGTH: RouteProgressionBadge = 4;
const BADGE_SURF: RouteProgressionBadge = 5;

const ENCOUNTER_TUNING = {
  minTrainerSpacing: 8,
  segmentPad: 1,
  losMaxRange: 5,
  losIdealMinDist: 2,
  losIdealMaxDist: 4,
  losRoadBaseScore: 10,
  losIdealDistBonus: 4,
  losTallGrassExitBonus: 6,
  losLedgeLookoutBonus: 4,
  losRoadBendBonus: 4,
  fallbackSightScore: 1,
  scoreJitter: 0.75,
  hikerMountainRadius: 5,
  defaultTargetTrainers: 2,
  routeAreaSmall: 320,
  routeAreaMedium: 480,
  routeAreaLarge: 620,
  routeAreaHuge: 850,
  targetTrainersSmall: 4,
  targetTrainersMedium: 5,
  targetTrainersLarge: 6,
  targetTrainersHuge: 7,
  minItemRoadDist: 2,
  minItemSpacing: 10,
  hmOffsetRadius: 4,
  ledgeBelowOffsetY: 3,
  ledgeXMargin: 2
} as const;

const TRAINER_ALLOWED_OWNERS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'mountain_floor',
  'beach'
]);

const WALKABLE_LOS_OWNERS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'road',
  'plaza',
  'bridge',
  'doorstep',
  'grass_open',
  'tall_grass',
  'flower',
  'mountain_floor',
  'mountain_stair',
  'beach'
]);

const CARDINAL_DIRS: readonly {
  readonly dir: CardinalDirection;
  readonly dx: number;
  readonly dy: number;
}[] = [
  { dir: 'south', dx: 0, dy: 1 },
  { dir: 'north', dx: 0, dy: -1 },
  { dir: 'east', dx: 1, dy: 0 },
  { dir: 'west', dx: -1, dy: 0 }
];

function tileIdx(x: number, y: number, width: number): number {
  return y * width + x;
}

function isNearMountainTile(
  heightmap: readonly (readonly number[])[],
  x: number,
  y: number,
  radius: number
): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if ((heightmap[y + dy]?.[x + dx] ?? 0) > 0) return true;
    }
  }
  return false;
}

function countAdjacentRoads(
  pathGrid: readonly (readonly boolean[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  x: number,
  y: number
): number {
  let count = 0;
  for (const { dx, dy } of CARDINAL_DIRS) {
    if (pathGrid[y + dy]?.[x + dx] || bridgeGrid[y + dy]?.[x + dx]) count++;
  }
  return count;
}

function isCellSightOpen(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  x: number,
  y: number
): boolean {
  if (!board.inBounds(x, y)) return false;
  const terr = continent.terrainMatrix[y]?.[x];
  if (terr !== 'grass' && terr !== 'sand') return false;
  return WALKABLE_LOS_OWNERS.has(board.getOwner(x, y));
}

function scoreRayForDirection(
  ctx: SightGridContext,
  x: number,
  y: number,
  dx: number,
  dy: number
): number {
  const { board, continent, pathGrid, bridgeGrid, tallGrassGrid, ledgeKeys } = ctx;
  if (!isCellSightOpen(board, continent, x + dx, y + dy)) return 0;

  let bestDirScore: number = ENCOUNTER_TUNING.fallbackSightScore;
  if (tallGrassGrid[y + dy]?.[x + dx]) {
    bestDirScore += ENCOUNTER_TUNING.losTallGrassExitBonus;
  }
  if (ledgeKeys.has(tileIdx(x + dx, y + dy, board.width))) {
    bestDirScore += ENCOUNTER_TUNING.losLedgeLookoutBonus;
  }

  for (let step = 1; step <= ENCOUNTER_TUNING.losMaxRange; step++) {
    const nx = x + dx * step;
    const ny = y + dy * step;
    if (!isCellSightOpen(board, continent, nx, ny)) break;
    if (pathGrid[ny]?.[nx] || bridgeGrid[ny]?.[nx]) {
      let roadScore = ENCOUNTER_TUNING.losRoadBaseScore;
      if (step >= ENCOUNTER_TUNING.losIdealMinDist && step <= ENCOUNTER_TUNING.losIdealMaxDist) {
        roadScore += ENCOUNTER_TUNING.losIdealDistBonus;
      }
      if (countAdjacentRoads(pathGrid, bridgeGrid, nx, ny) !== 2) {
        roadScore += ENCOUNTER_TUNING.losRoadBendBonus;
      }
      bestDirScore = Math.max(bestDirScore, roadScore);
      break;
    }
  }
  return bestDirScore;
}

function evaluateTacticalFacing(
  ctx: SightGridContext,
  x: number,
  y: number
): { readonly facing: CardinalDirection; readonly score: number } | null {
  let bestFacing: CardinalDirection | null = null;
  let bestScore = 0;

  for (const { dir, dx, dy } of CARDINAL_DIRS) {
    const dirScore = scoreRayForDirection(ctx, x, y, dx, dy);
    if (dirScore > bestScore) {
      bestScore = dirScore;
      bestFacing = dir;
    }
  }

  if (!bestFacing) return null;
  return { facing: bestFacing, score: bestScore };
}

function findAdjacentWaterDirection(
  continent: ContinentMapResult,
  x: number,
  y: number
): CardinalDirection | null {
  for (const { dir, dx, dy } of CARDINAL_DIRS) {
    const t = continent.terrainMatrix[y + dy]?.[x + dx];
    if (t === 'water' || t === 'water_deep') return dir;
  }
  return null;
}

function pickRouteTrainerArchetype(
  continent: ContinentMapResult,
  x: number,
  y: number,
  personality: RoutePersonality,
  nearMountain: boolean,
  waterFacing: CardinalDirection | null,
  rng: () => number
): WorldNpcArchetype {
  const biome = resolveMacroBiomeAt(continent, x, y);
  return pickBiomeWeightedNpcArchetype(
    'route_tactical',
    {
      biome,
      personality,
      nearMountain,
      hasWaterFacing: Boolean(waterFacing)
    },
    rng,
    'youngster'
  );
}

function isPointInsideBoxes(x: number, y: number, boxes: readonly RectBox[]): boolean {
  for (const box of boxes) {
    if (x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h) {
      return true;
    }
  }
  return false;
}

function isFarFromAllNpcs(x: number, y: number, allPlaced: readonly WorldNpcPlacement[]): boolean {
  for (const npc of allPlaced) {
    const cheb = Math.max(Math.abs(npc.x - x), Math.abs(npc.y - y));
    if (cheb < ENCOUNTER_TUNING.minTrainerSpacing) return false;
  }
  return true;
}

function collectBoxTrainerCandidates(
  ctx: SightGridContext,
  boxes: readonly RectBox[],
  rng: () => number,
  pad: number = ENCOUNTER_TUNING.segmentPad
): readonly TrainerCandidate[] {
  const { board, continent, pathGrid, bridgeGrid, tallGrassGrid } = ctx;
  const W = board.width;
  const candidates: TrainerCandidate[] = [];
  const seen = new Set<number>();

  for (const seg of boxes) {
    for (let y = seg.y + pad; y < seg.y + seg.h - pad; y++) {
      for (let x = seg.x + pad; x < seg.x + seg.w - pad; x++) {
        if (!board.inBounds(x, y)) continue;
        const idx = tileIdx(x, y, W);
        if (seen.has(idx)) continue;
        seen.add(idx);

        if (pathGrid[y]?.[x] || bridgeGrid[y]?.[x] || tallGrassGrid[y]?.[x]) continue;
        if (!TRAINER_ALLOWED_OWNERS.has(board.getOwner(x, y))) continue;
        const terr = continent.terrainMatrix[y]?.[x];
        if (terr !== 'grass' && terr !== 'sand') continue;

        const evalRes = evaluateTacticalFacing(ctx, x, y);
        if (!evalRes) continue;
        candidates.push({
          x,
          y,
          facing: evalRes.facing,
          score: evalRes.score + rng() * ENCOUNTER_TUNING.scoreJitter
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

function placeSurfIsletTrainers(
  ctx: SightGridContext,
  surfPlans: readonly SurfRoutePlan[],
  placed: readonly WorldNpcPlacement[],
  rng: () => number,
  tryPlaceTrainer: (spec: TacticalRouteTrainerSpec) => boolean
): number {
  let added = 0;
  for (const plan of surfPlans) {
    const isletBoxes = plan.islets.filter((f) => f.kind === 'islet').map((f) => f.box);
    if (isletBoxes.length === 0) continue;
    const candidates = collectBoxTrainerCandidates(ctx, isletBoxes, rng);
    for (const cand of candidates) {
      if (!isFarFromAllNpcs(cand.x, cand.y, placed)) continue;
      const biome = resolveMacroBiomeAt(ctx.continent, cand.x, cand.y);
      const waterDir = findAdjacentWaterDirection(ctx.continent, cand.x, cand.y);
      const archetype = pickBiomeWeightedNpcArchetype(
        'islet_shore',
        { biome, hasWaterFacing: Boolean(waterDir) },
        rng,
        'youngster'
      );
      const facing =
        NPC_ARCHETYPE_REGISTRY[archetype].requiresWaterFacing && waterDir ? waterDir : cand.facing;
      const ok = tryPlaceTrainer({
        routeId: plan.id,
        x: cand.x,
        y: cand.y,
        facing,
        archetype,
        contextTag: 'surf_islet_tactical'
      });
      if (ok) {
        added++;
        break;
      }
    }
  }
  return added;
}

function resolveAreaScaledTrainerTarget(spec: RouteParcelBlueprint): number {
  const genomeTarget = spec.genome?.targetTrainerCount ?? ENCOUNTER_TUNING.defaultTargetTrainers;
  if (spec.fromId === spec.toId || spec.coastalBridge) return genomeTarget;
  let totalArea = 0;
  for (const seg of spec.segments) {
    totalArea += seg.w * seg.h;
  }
  let areaTarget: number = ENCOUNTER_TUNING.defaultTargetTrainers;
  if (totalArea >= ENCOUNTER_TUNING.routeAreaHuge) {
    areaTarget = ENCOUNTER_TUNING.targetTrainersHuge;
  } else if (totalArea >= ENCOUNTER_TUNING.routeAreaLarge) {
    areaTarget = ENCOUNTER_TUNING.targetTrainersLarge;
  } else if (totalArea >= ENCOUNTER_TUNING.routeAreaMedium) {
    areaTarget = ENCOUNTER_TUNING.targetTrainersMedium;
  } else if (totalArea >= ENCOUNTER_TUNING.routeAreaSmall) {
    areaTarget = ENCOUNTER_TUNING.targetTrainersSmall;
  }
  return Math.max(genomeTarget, areaTarget);
}

/**
 * Places tactical route trainers per route segment and Surf resting islet respecting
 * RouteGenome counts + area-scaled FireRed density, unobstructed line-of-sight onto
 * roads/bridges/tall-grass/ledges, and global >= 8 spacing.
 */
export function composeTacticalRouteTrainers(opts: ComposeTacticalTrainersOptions): number {
  const {
    board,
    continent,
    blueprint,
    pathGrid,
    bridgeGrid,
    tallGrassGrid,
    ledges = [],
    surfRoutePlans = [],
    placed,
    rng,
    tryPlaceTrainer
  } = opts;
  const W = board.width;
  const ledgeKeys = new Set<number>();
  for (const run of ledges) {
    for (const cell of run.cells) {
      ledgeKeys.add(tileIdx(cell.x, cell.y, W));
    }
  }

  const sightCtx: SightGridContext = {
    board,
    continent,
    pathGrid,
    bridgeGrid,
    tallGrassGrid,
    ledgeKeys
  };

  let totalAdded = 0;

  for (const spec of blueprint.routes) {
    const existingOnRoute = placed.filter(
      (npc) =>
        npc.archetype !== 'pokemon_companion' && isPointInsideBoxes(npc.x, npc.y, spec.segments)
    ).length;
    const targetCount = resolveAreaScaledTrainerTarget(spec);
    const needed = Math.max(0, targetCount - existingOnRoute);
    if (needed === 0) continue;

    const candidates = needed > 0 ? collectBoxTrainerCandidates(sightCtx, spec.segments, rng) : [];
    const totalArea = spec.segments.reduce((acc, s) => acc + s.w * s.h, 0);
    const tryCommitCandidates = (cands: readonly TrainerCandidate[]): void => {
      for (const cand of cands) {
        if (addedForRoute >= needed) break;
        if (!isFarFromAllNpcs(cand.x, cand.y, placed)) continue;
        const nearMountain = isNearMountainTile(
          continent.heightmap,
          cand.x,
          cand.y,
          ENCOUNTER_TUNING.hikerMountainRadius
        );
        const archetype = pickRouteTrainerArchetype(
          continent,
          cand.x,
          cand.y,
          spec.personality,
          nearMountain,
          null,
          rng
        );
        const facing = cand.facing;
        const ok = tryPlaceTrainer({
          routeId: spec.id,
          x: cand.x,
          y: cand.y,
          facing,
          archetype,
          contextTag: `${spec.personality}_tactical` as DisplayText
        });
        if (ok) {
          addedForRoute++;
          totalAdded++;
        }
      }
    };

    let addedForRoute = 0;
    tryCommitCandidates(candidates);
    if (totalArea >= ENCOUNTER_TUNING.routeAreaMedium && existingOnRoute + addedForRoute < 4) {
      const borderCandidates = collectBoxTrainerCandidates(sightCtx, spec.segments, rng, 0);
      tryCommitCandidates(borderCandidates);
    }
  }

  totalAdded += placeSurfIsletTrainers(sightCtx, surfRoutePlans, placed, rng, tryPlaceTrainer);
  return totalAdded;
}

function buildObstacleIdxLookup(
  obstacles: readonly ProgressionObstacle[],
  unlockedBadge: RouteProgressionBadge,
  width: number
): ReadonlySet<number> {
  const blocked = new Set<number>();
  for (const obs of obstacles) {
    if (unlockedBadge < obs.requiredGymBadge) {
      for (let dy = 0; dy < obs.height; dy++) {
        for (let dx = 0; dx < obs.width; dx++) {
          blocked.add(tileIdx(obs.x + dx, obs.y + dy, width));
        }
      }
    }
  }
  return blocked;
}

function buildLedgeIdxLookup(
  ledges: readonly LedgeRun[],
  width: number
): ReadonlyMap<number, CardinalDirection> {
  const map = new Map<number, CardinalDirection>();
  for (const run of ledges) {
    for (const c of run.cells) {
      map.set(tileIdx(c.x, c.y, width), run.facing);
    }
  }
  return map;
}

function findStarterSeedTile(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  pois: readonly POINode[],
  blueprint: ParcelRegionBlueprint,
  pathGrid: readonly (readonly boolean[])[]
): GridWaypoint {
  const box = blueprint.cities[0]!.box;
  for (let y = box.y; y < box.y + box.h; y++) {
    for (let x = box.x; x < box.x + box.w; x++) {
      if (pathGrid[y]?.[x] && isCellSightOpen(board, continent, x, y)) {
        return { x, y };
      }
    }
  }
  const starter = pois[0];
  if (starter) {
    const cx = starter.gridX + Math.floor(starter.footprint.width / 2);
    const cy = starter.gridY + starter.footprint.height;
    if (board.inBounds(cx, cy) && isCellSightOpen(board, continent, cx, cy)) {
      return { x: cx, y: cy };
    }
  }
  for (let y = box.y; y < box.y + box.h; y++) {
    for (let x = box.x; x < box.x + box.w; x++) {
      if (isCellSightOpen(board, continent, x, y)) return { x, y };
    }
  }
  return { x: box.x, y: box.y };
}

function runLandReachabilityBfs(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  pathGrid: readonly (readonly boolean[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  seedPos: GridWaypoint,
  blockedObstacles: ReadonlySet<number>,
  ledgeMap: ReadonlyMap<number, CardinalDirection>
): Uint8Array {
  const W = board.width;
  const H = board.height;
  const visited = new Uint8Array(W * H);
  const queue = new Int32Array(W * H);
  let head = 0;
  let tail = 0;

  const startIdx = tileIdx(seedPos.x, seedPos.y, W);
  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  while (head < tail) {
    const cur = queue[head++]!;
    const cx = cur % W;
    const cy = Math.floor(cur / W);
    const curElev = continent.heightmap[cy]?.[cx] ?? 0;

    for (const { dir, dx, dy } of CARDINAL_DIRS) {
      let nx = cx + dx;
      let ny = cy + dy;
      if (!board.inBounds(nx, ny)) continue;
      let nIdx = tileIdx(nx, ny, W);
      if (board.getOwner(nx, ny) === 'ledge' && ledgeMap.get(nIdx) === dir) {
        nx += dx;
        ny += dy;
        if (!board.inBounds(nx, ny)) continue;
        nIdx = tileIdx(nx, ny, W);
      }

      if (visited[nIdx] || blockedObstacles.has(nIdx)) continue;
      const onGateOrBridgeRoad = Boolean(pathGrid[ny]?.[nx] || bridgeGrid[ny]?.[nx]);
      if (!onGateOrBridgeRoad && !isCellSightOpen(board, continent, nx, ny)) continue;

      const nextElev = continent.heightmap[ny]?.[nx] ?? 0;
      const nextOwner = board.getOwner(nx, ny);
      const curOwner = board.getOwner(cx, cy);
      if (nextElev !== curElev && nextOwner !== 'mountain_stair' && curOwner !== 'mountain_stair') {
        continue;
      }

      visited[nIdx] = 1;
      queue[tail++] = nIdx;
    }
  }

  return visited;
}

function minDistanceToRoad(
  x: number,
  y: number,
  pathGrid: readonly (readonly boolean[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  maxSearch: number
): number {
  let best = maxSearch + 1;
  for (let dy = -maxSearch; dy <= maxSearch; dy++) {
    for (let dx = -maxSearch; dx <= maxSearch; dx++) {
      if (pathGrid[y + dy]?.[x + dx] || bridgeGrid[y + dy]?.[x + dx]) {
        const manhattan = Math.abs(dx) + Math.abs(dy);
        if (manhattan < best) best = manhattan;
      }
    }
  }
  return best;
}

function isNearBelowSouthLedge(x: number, y: number, ledges: readonly LedgeRun[]): boolean {
  for (const run of ledges) {
    if (run.facing !== 'south') continue;
    for (const c of run.cells) {
      if (
        y > c.y &&
        y <= c.y + ENCOUNTER_TUNING.ledgeBelowOffsetY &&
        Math.abs(x - c.x) <= ENCOUNTER_TUNING.ledgeXMargin
      ) {
        return true;
      }
    }
  }
  return false;
}

function isCleanItemTile(ctx: ItemGridContext, x: number, y: number): boolean {
  const { board, continent, pathGrid, bridgeGrid, occupiedIdx } = ctx;
  if (!board.inBounds(x, y)) return false;
  if (pathGrid[y]?.[x] || bridgeGrid[y]?.[x]) return false;
  if (occupiedIdx.has(tileIdx(x, y, board.width))) return false;
  if (!TRAINER_ALLOWED_OWNERS.has(board.getOwner(x, y))) return false;
  const terr = continent.terrainMatrix[y]?.[x];
  return terr === 'grass' || terr === 'sand';
}

function findNearestRouteId(
  x: number,
  y: number,
  routes: readonly RouteParcelBlueprint[]
): DisplayText {
  if (routes.length === 0) {
    throw new Error('[parcelRouteEncounters] Cannot map ground item without land routes');
  }
  let bestId: DisplayText = routes[0]!.id;
  let bestDist = Infinity;
  for (const r of routes) {
    for (const seg of r.segments) {
      const cx = seg.x + Math.floor(seg.w / 2);
      const cy = seg.y + Math.floor(seg.h / 2);
      const d = Math.hypot(x - cx, y - cy);
      if (d < bestDist) {
        bestDist = d;
        bestId = r.id;
      }
    }
  }
  return bestId;
}

function isFarFromPlacedItems(
  x: number,
  y: number,
  items: readonly GroundItemPlacement[]
): boolean {
  for (const item of items) {
    if (Math.hypot(item.x - x, item.y - y) < ENCOUNTER_TUNING.minItemSpacing) {
      return false;
    }
  }
  return true;
}

function tryPlaceHmGatedItem(
  ctx: ItemGridContext,
  obs: ProgressionObstacle,
  blueprint: ParcelRegionBlueprint,
  baseReachable: Uint8Array,
  hmReachable: Uint8Array,
  items: GroundItemPlacement[]
): GroundItemPlacement | null {
  const W = ctx.board.width;
  const r = ENCOUNTER_TUNING.hmOffsetRadius;
  const isCut = obs.type === 'cut_tree';

  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const tx = obs.x + dx;
      const ty = obs.y + dy;
      if (!isCleanItemTile(ctx, tx, ty)) continue;
      const idx = tileIdx(tx, ty, W);
      if (baseReachable[idx] || !hmReachable[idx]) continue;
      if (!isFarFromPlacedItems(tx, ty, items)) continue;

      ctx.occupiedIdx.add(idx);
      return {
        id: `ground_item_${items.length + 1}` as DisplayText,
        routeId: findNearestRouteId(tx, ty, blueprint.routes),
        x: tx,
        y: ty,
        rewardTier: isCut ? 'hm_gated_treasure' : 'tm_or_rare',
        origin: isCut ? 'behind_cut_tree' : 'behind_strength_boulder',
        requiredBadge: isCut ? BADGE_CUT : BADGE_STRENGTH
      };
    }
  }
  return null;
}

function scoreOffRoadAlcoveCandidate(
  ctx: ItemGridContext,
  spec: RouteParcelBlueprint,
  ledges: readonly LedgeRun[],
  x: number,
  y: number
): {
  readonly score: number;
  readonly origin: GroundItemPlacementOrigin;
  readonly rewardTier: GroundItemRewardTier;
} {
  const roadDist = minDistanceToRoad(
    x,
    y,
    ctx.pathGrid,
    ctx.bridgeGrid,
    ENCOUNTER_TUNING.losMaxRange
  );
  let score = Math.min(roadDist, ENCOUNTER_TUNING.losMaxRange);
  let origin: GroundItemPlacementOrigin = 'forest_dead_end';
  let rewardTier: GroundItemRewardTier = (x + y) % 2 === 0 ? 'berry_cache' : 'common_consumable';

  if (isNearBelowSouthLedge(x, y, ledges)) {
    origin = 'behind_ledge';
    rewardTier = 'berry_cache';
    score += ENCOUNTER_TUNING.losRoadBaseScore;
  } else if (
    (spec.personality === 'mountain_pass' || spec.genome?.topoRole === 'league_approach') &&
    isNearMountainTile(ctx.continent.heightmap, x, y, ENCOUNTER_TUNING.hmOffsetRadius)
  ) {
    origin = 'mountain_alcove';
    rewardTier = 'tm_or_rare';
    score += ENCOUNTER_TUNING.losTallGrassExitBonus;
  }

  return { score, origin, rewardTier };
}

function tryPickRouteAlcoveItem(
  ctx: ItemGridContext,
  spec: RouteParcelBlueprint,
  ledges: readonly LedgeRun[],
  baseReachable: Uint8Array,
  items: GroundItemPlacement[],
  rng: () => number
): GroundItemPlacement | null {
  const W = ctx.board.width;
  let best: AlcoveCandidate | null = null;

  for (const seg of spec.segments) {
    for (let y = seg.y + 1; y < seg.y + seg.h - 1; y++) {
      for (let x = seg.x + 1; x < seg.x + seg.w - 1; x++) {
        if (!isCleanItemTile(ctx, x, y)) continue;
        if (!baseReachable[tileIdx(x, y, W)]) continue;
        if (
          minDistanceToRoad(x, y, ctx.pathGrid, ctx.bridgeGrid, ENCOUNTER_TUNING.minItemRoadDist) <
          ENCOUNTER_TUNING.minItemRoadDist
        ) {
          continue;
        }
        if (!isFarFromPlacedItems(x, y, items)) continue;

        const evaluated = scoreOffRoadAlcoveCandidate(ctx, spec, ledges, x, y);
        const totalScore = evaluated.score + rng() * ENCOUNTER_TUNING.scoreJitter;
        if (!best || totalScore > best.score) {
          best = {
            x,
            y,
            score: totalScore,
            origin: evaluated.origin,
            rewardTier: evaluated.rewardTier
          };
        }
      }
    }
  }

  if (!best) return null;
  ctx.occupiedIdx.add(tileIdx(best.x, best.y, W));
  return {
    id: `ground_item_${items.length + 1}` as DisplayText,
    routeId: spec.id,
    x: best.x,
    y: best.y,
    rewardTier: best.rewardTier,
    origin: best.origin,
    requiredBadge: BADGE_NONE
  };
}

function tryPickSurfIsletItem(
  ctx: ItemGridContext,
  planId: DisplayText,
  isletBox: RectBox,
  allowBeach: boolean,
  items: GroundItemPlacement[]
): GroundItemPlacement | null {
  const { board, continent, pathGrid, bridgeGrid, occupiedIdx } = ctx;
  const W = board.width;
  for (let y = isletBox.y + 1; y < isletBox.y + isletBox.h - 1; y++) {
    for (let x = isletBox.x + 1; x < isletBox.x + isletBox.w - 1; x++) {
      if (!board.inBounds(x, y)) continue;
      if (pathGrid[y]?.[x] || bridgeGrid[y]?.[x]) continue;
      const idx = tileIdx(x, y, W);
      if (occupiedIdx.has(idx)) continue;
      const owner = board.getOwner(x, y);
      const validOwner = TRAINER_ALLOWED_OWNERS.has(owner) || (allowBeach && owner === 'beach');
      if (!validOwner) continue;
      const terr = continent.terrainMatrix[y]?.[x];
      if (terr !== 'grass' && terr !== 'sand') continue;

      occupiedIdx.add(idx);
      return {
        id: `ground_item_${items.length + 1}` as DisplayText,
        routeId: planId,
        x,
        y,
        rewardTier: 'hm_gated_treasure',
        origin: 'surf_islet_cache',
        requiredBadge: BADGE_SURF
      };
    }
  }
  return null;
}

/**
 * Places BFS-verified exploration reward records (`GroundItemPlacement[]`) behind HM obstacles,
 * ledges, off-road forest/mountain alcoves, and Surf resting islets.
 */
export function placeRouteGroundItems(
  opts: PlaceGroundItemsOptions
): readonly GroundItemPlacement[] {
  const {
    board,
    continent,
    blueprint,
    pois,
    pathGrid,
    bridgeGrid,
    ledges,
    progressionObstacles,
    surfRoutePlans,
    npcs,
    rng
  } = opts;
  const W = board.width;

  const occupiedIdx = new Set<number>(npcs.map((n) => tileIdx(n.x, n.y, W)));
  for (const obs of progressionObstacles) {
    occupiedIdx.add(tileIdx(obs.x, obs.y, W));
  }

  const itemCtx: ItemGridContext = {
    board,
    continent,
    pathGrid,
    bridgeGrid,
    occupiedIdx
  };

  const seedPos = findStarterSeedTile(board, continent, pois, blueprint, pathGrid);
  const ledgeMap = buildLedgeIdxLookup(ledges, W);
  const baseReachable = runLandReachabilityBfs(
    board,
    continent,
    pathGrid,
    bridgeGrid,
    seedPos,
    buildObstacleIdxLookup(progressionObstacles, BADGE_NONE, W),
    ledgeMap
  );
  const cutReachable = runLandReachabilityBfs(
    board,
    continent,
    pathGrid,
    bridgeGrid,
    seedPos,
    buildObstacleIdxLookup(progressionObstacles, BADGE_CUT, W),
    ledgeMap
  );
  const strengthReachable = runLandReachabilityBfs(
    board,
    continent,
    pathGrid,
    bridgeGrid,
    seedPos,
    buildObstacleIdxLookup(progressionObstacles, BADGE_STRENGTH, W),
    ledgeMap
  );

  const items: GroundItemPlacement[] = [];

  for (const obs of progressionObstacles) {
    const placedHm = tryPlaceHmGatedItem(
      itemCtx,
      obs,
      blueprint,
      baseReachable,
      obs.type === 'cut_tree' ? cutReachable : strengthReachable,
      items
    );
    if (placedHm) items.push(placedHm);
  }

  for (const spec of blueprint.routes) {
    const placedAlcove = tryPickRouteAlcoveItem(itemCtx, spec, ledges, baseReachable, items, rng);
    if (placedAlcove) items.push(placedAlcove);
  }

  for (const plan of surfRoutePlans) {
    let placedOnPlan = false;
    for (const feat of plan.islets) {
      const placedIslet = tryPickSurfIsletItem(
        itemCtx,
        plan.id,
        feat.box,
        feat.kind === 'sandbar',
        items
      );
      if (placedIslet) {
        items.push(placedIslet);
        placedOnPlan = true;
      }
    }
    if (!placedOnPlan) {
      const surfCity = blueprint.cities.find((c) => c.id === plan.targetCityId);
      if (surfCity) {
        const placedCityCoast = tryPickSurfIsletItem(itemCtx, plan.id, surfCity.box, true, items);
        if (placedCityCoast) items.push(placedCityCoast);
      }
    }
  }

  return items;
}
