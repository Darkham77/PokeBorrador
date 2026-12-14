/**
 * test_aventura/logic/map/parcelRouteHygiene.ts
 *
 * POST-FOREST VERIFICATION FOR ANCHORED JUMPABLE LEDGES & NON-BYPASSABLE HM ROADBLOCKS
 *
 * Block 10D.4:
 *   - Verifies every `LedgeRun` against FINAL post-forest trees, heightmap, terrain, tall grass,
 *     buildings, and props: anchors any floating endpoint cleanly with a mossy boulder (when safe)
 *     or prunes unanchorable floating ledge runs.
 *   - Verifies every `ProgressionObstacle` (`cut_tree` | `strength_boulder`) via local BFS (r = 12)
 *     against FINAL post-forest obstacles: seals any 1-2 tile bypass crack along the obstacle row/col
 *     with mossy boulders/pines, or removes any obstacle that still permits an unsealable bypass.
 */

import type { POINode } from '../../types/map/poiTypes.ts';
import type { RoutePersonality } from '../../types/map/routeDesignTypes.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { ParcelRegionBlueprint } from './parcelRegionLayouts.ts';
import type { ProgressionObstacle } from './progressionObstacleEngine.ts';
import type { LedgeRun } from './routeLedgeEngine.ts';
import type { TreePlacement, WildernessPropPlacement } from './wildernessVegetationEngine.ts';

const HM_VERIFY_RADIUS = 12 as const;
const HM_GATE_BYPASS_RADIUS = 14 as const;
const HM_MIN_LONG_SPAN = 10 as const;
const HM_MIN_SHORT_SPAN = 8 as const;
const MOSSY_ROCK_FILE = 'poke_rock_boulder_mossy_1.png' as const;
const PINE_FILE = 'poke_tree_pine_small.png' as const;
const OAK_GREEN_FILE = 'poke_tree_oak_clean.png' as const;
const OAK_AUTUMN_FILE = 'poke_tree_oak_yellow.png' as const;
const PINE_W = 2 as const;
const PINE_H = 3 as const;
const OAK_W = 3 as const;
const OAK_H = 4 as const;
const FLOWER_RED_FILE = 'poke_flowers_red.png' as const;
const PINE_GROVE_W = 7 as const;
const PINE_GROVE_H = 6 as const;
const PINE_GROVE_ROAD_ACCESS_RADIUS = 6 as const;
const GRASS_ONLY_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>(['grass_open']);
const CARDINAL_DELTAS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;

const ALCOVE_HALO_FORBIDDEN: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'building',
  'doorstep',
  'fence',
  'beach',
  'ocean',
  'mountain_cliff',
  'mountain_stair',
  'bridge'
]);

const PINE_GROVE_COORDS: readonly (readonly [number, number])[] = [
  [1, 0],
  [3, 0],
  [5, 0],
  [0, 2],
  [5, 2],
  [1, 4],
  [4, 4]
] as const;

export interface OffRoadHmShortcutInput {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly seg: RectBox;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly personality: RoutePersonality;
  readonly wantStrength: boolean;
  readonly preferFencedStyle: boolean;
  readonly obstacleId: string;
  readonly rng: () => number;
  readonly internalTrees: TreePlacement[];
  readonly wildernessProps: WildernessPropPlacement[];
  readonly progressionObstacles: ProgressionObstacle[];
}

function buildNaturalHmRecord(
  continent: ContinentMapResult,
  x: number,
  y: number,
  wantStrength: boolean,
  obstacleId: string,
  rng: () => number
): ProgressionObstacle {
  if (wantStrength) {
    const isGrayZone = continent.cells[y]?.[x]?.mountainPalette === 'gray' || rng() > 0.65;
    return {
      id: obstacleId,
      type: 'strength_boulder',
      x,
      y,
      width: 1,
      height: 1,
      prefabFile: isGrayZone ? 'poke_rock_boulder.png' : 'poke_rock_boulder_brown_large.png',
      requiredGymBadge: 4,
      flankingProps: []
    };
  }
  return {
    id: obstacleId,
    type: 'cut_tree',
    x,
    y,
    width: 1,
    height: 1,
    prefabFile: 'poke_tree_cuttable.png',
    requiredGymBadge: 2,
    flankingProps: []
  };
}

function isOffRoadFootprintReady(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  pathGrid: readonly (readonly boolean[])[],
  rx: number,
  ry: number,
  w: number,
  h: number,
  approachX: number,
  approachY: number
): boolean {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const tx = rx + dx;
      const ty = ry + dy;
      if (board.getZone(tx, ty) !== 'route_box') return false;
      if (board.getOwner(tx, ty) !== 'grass_open' || board.hasPropOverhang(tx, ty)) return false;
      if (continent.terrainMatrix[ty]?.[tx] !== 'grass') return false;
      if ((continent.heightmap[ty]?.[tx] ?? 0) !== 0) return false;
      if (pathGrid[ty]?.[tx]) return false;
    }
  }
  for (let dy = -1; dy <= h; dy++) {
    for (let dx = -1; dx <= w; dx++) {
      const tx = rx + dx;
      const ty = ry + dy;
      if (ALCOVE_HALO_FORBIDDEN.has(board.getOwner(tx, ty))) return false;
    }
  }
  for (let dx = 1; dx < w; dx++) {
    const tx = rx + dx;
    const ty = ry - 1;
    if (board.hasPropOverhang(tx, ty)) return false;
    const aboveOwner = board.getOwner(tx, ty);
    if (aboveOwner !== 'grass_open' && aboveOwner !== 'forest_tree') return false;
  }
  if (board.getZone(approachX, approachY) !== 'route_box') return false;
  if (continent.terrainMatrix[approachY]?.[approachX] !== 'grass') return false;
  if ((continent.heightmap[approachY]?.[approachX] ?? 0) !== 0) return false;
  const appOwner = board.getOwner(approachX, approachY);
  return appOwner === 'grass_open' || appOwner === 'road';
}

function hasNearbyRoadAccess(
  pathGrid: readonly (readonly boolean[])[],
  cx: number,
  cy: number,
  maxDist: number
): boolean {
  for (let dy = -maxDist; dy <= maxDist; dy++) {
    for (let dx = -maxDist; dx <= maxDist; dx++) {
      if (pathGrid[cy + dy]?.[cx + dx]) return true;
    }
  }
  return false;
}

function tryStampPineGroveOffRoadAlcove(input: OffRoadHmShortcutInput): boolean {
  const {
    board,
    continent,
    seg,
    pathGrid,
    wantStrength,
    obstacleId,
    rng,
    internalTrees,
    wildernessProps,
    progressionObstacles
  } = input;
  if (seg.w < PINE_GROVE_W + 2 || seg.h < PINE_GROVE_H + 3) return false;

  for (let ry = seg.y + 2; ry <= seg.y + seg.h - PINE_GROVE_H - 2; ry++) {
    for (let rx = seg.x + 1; rx <= seg.x + seg.w - PINE_GROVE_W - 1; rx++) {
      const entryX = rx + 3;
      const entryY = ry + 5;
      if (!hasNearbyRoadAccess(pathGrid, entryX, entryY + 1, PINE_GROVE_ROAD_ACCESS_RADIUS)) {
        continue;
      }
      if (
        !isOffRoadFootprintReady(
          board,
          continent,
          pathGrid,
          rx,
          ry,
          PINE_GROVE_W,
          PINE_GROVE_H,
          entryX,
          entryY + 1
        )
      ) {
        continue;
      }

      const claimed: TreePlacement[] = [];
      for (const [dx, dy] of PINE_GROVE_COORDS) {
        const tx = rx + dx;
        const ty = ry + dy;
        if (board.tryClaimInternalTree(tx, ty, PINE_W, PINE_H)) {
          claimed.push({ x: tx, y: ty, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
        }
      }
      if (claimed.length !== PINE_GROVE_COORDS.length) continue;
      internalTrees.push(...claimed);

      // Sunlit glade flowers on left/right wings (leaving center trail open for hidden HM treasure!)
      board.setOwner(rx + 2, ry + 2, 'flower');
      wildernessProps.push({ type: 'flower', x: rx + 2, y: ry + 2, prefabFile: FLOWER_RED_FILE });
      board.setOwner(rx + 4, ry + 2, 'flower');
      wildernessProps.push({ type: 'flower', x: rx + 4, y: ry + 2, prefabFile: FLOWER_RED_FILE });

      board.setOwner(entryX, entryY, 'prop');
      progressionObstacles.push(
        buildNaturalHmRecord(continent, entryX, entryY, wantStrength, obstacleId, rng)
      );
      return true;
    }
  }
  return false;
}

export interface NaturalRouteHmGateInput {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly bp: ParcelRegionBlueprint;
  readonly route: ParcelRegionBlueprint['routes'][number];
  readonly seg: RectBox;
  readonly pathGrid: boolean[][];
  readonly wantStrength: boolean;
  readonly obstacleId: string;
  readonly rng: () => number;
  readonly internalTrees: TreePlacement[];
  readonly wildernessProps: WildernessPropPlacement[];
  readonly progressionObstacles: ProgressionObstacle[];
}

const HM_PAIR_LEAGUE_BONUS = 20 as const;
const HM_PAIR_COMPACT_BONUS = 10 as const;

function isOuterPineSlotFree(board: WorldOccupancyBoard, tx: number, ty: number): boolean {
  if (tx < 2 || ty < 2 || tx + 2 > board.width - 2 || ty + 3 > board.height - 2) return false;
  if (!board.canClaimTree(tx, ty, PINE_W, PINE_H)) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      if (
        board.getZone(tx + dx, ty + dy) !== 'none' ||
        board.getOwner(tx + dx, ty + dy) !== 'grass_open'
      ) {
        return false;
      }
    }
  }
  return true;
}

function findOuterForestAnchorPine(
  board: WorldOccupancyBoard,
  x: number,
  y: number
): { readonly x: number; readonly y: number } | null {
  for (const ty of [y - 1, y]) {
    for (const tx of [x, x - 1]) {
      if (isOuterPineSlotFree(board, tx, ty)) return { x: tx, y: ty };
    }
  }
  return null;
}

function isOuterEdgeHermetic(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  x: number,
  y: number
): boolean {
  const owner = board.getOwner(x, y);
  if (owner === 'ocean' || owner === 'forest_tree' || owner === 'beach') return true;
  if (owner === 'mountain_cliff') return !continent.cells[y]?.[x]?.isWalkable;
  return board.getZone(x, y) === 'none' && owner === 'grass_open';
}

const HM_OUTER_PINE_MARCH_STEPS = 8 as const;
const HM_WILDERNESS_SEAL_MAX_PASSES = 36 as const;
const HM_WILDERNESS_OBS_SAFE_DIST = 3 as const;
const HM_COASTAL_HEADLAND_SPAN = 4 as const;
const BROWN_ROCK_FILE = 'poke_rock_boulder_brown_large.png' as const;

function sealOuterForestWall(
  board: WorldOccupancyBoard,
  x: number,
  y: number,
  stepX: number,
  stepY: number,
  internalTrees: TreePlacement[]
): void {
  let cx = x;
  let cy = y;
  for (let step = 0; step < HM_OUTER_PINE_MARCH_STEPS; step++) {
    const owner = board.getOwner(cx, cy);
    if (
      owner === 'mountain_cliff' ||
      owner === 'ocean' ||
      owner === 'forest_tree' ||
      owner === 'beach'
    ) {
      break;
    }
    if (board.getZone(cx, cy) !== 'none') break;
    const pos = findOuterForestAnchorPine(board, cx, cy);
    if (!pos || !board.tryClaimTree(pos.x, pos.y, PINE_W, PINE_H)) break;
    internalTrees.push({
      x: pos.x,
      y: pos.y,
      width: PINE_W,
      height: PINE_H,
      prefabFile: PINE_FILE
    });
    cx += stepX * PINE_W;
    cy += stepY * 2;
  }
}

function isCellInOtherRouteSeg(
  routes: readonly ParcelRegionBlueprint['routes'][number][],
  routeId: string,
  x: number,
  y: number
): boolean {
  for (const r of routes) {
    if (r.id === routeId) continue;
    for (const seg of r.segments) {
      if (x >= seg.x - 1 && x < seg.x + seg.w + 1 && y >= seg.y - 1 && y < seg.y + seg.h + 1) {
        return true;
      }
    }
  }
  return false;
}

function hasGateBypassPreview(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  obsX: number,
  obsY: number,
  sideA: { readonly x: number; readonly y: number },
  sideB: { readonly x: number; readonly y: number },
  isBarrierCell: (cx: number, cy: number) => boolean
): boolean {
  const minX = Math.max(0, obsX - HM_GATE_BYPASS_RADIUS);
  const maxX = Math.min(board.width - 1, obsX + HM_GATE_BYPASS_RADIUS);
  const minY = Math.max(0, obsY - HM_GATE_BYPASS_RADIUS);
  const maxY = Math.min(board.height - 1, obsY + HM_GATE_BYPASS_RADIUS);
  const stride = board.width;
  const vis = new Set<number>([sideA.y * stride + sideA.x]);
  const q: { readonly x: number; readonly y: number }[] = [sideA];

  for (let head = 0; head < q.length; head++) {
    const cur = q[head]!;
    if (cur.x === sideB.x && cur.y === sideB.y) return true;
    for (const [dx, dy] of CARDINAL_DELTAS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      const key = ny * stride + nx;
      if (vis.has(key) || isBarrierCell(nx, ny)) continue;
      const owner = board.getOwner(nx, ny);
      const blockedByOwner =
        owner === 'ocean' ||
        owner === 'forest_tree' ||
        owner === 'building' ||
        owner === 'prop' ||
        owner === 'fence' ||
        (owner === 'mountain_cliff' && !continent.cells[ny]?.[nx]?.isWalkable) ||
        (board.getZone(nx, ny) === 'none' && (owner === 'beach' || owner === 'grass_open'));
      if (blockedByOwner) continue;
      vis.add(key);
      q.push({ x: nx, y: ny });
    }
  }
  return false;
}

export type MetroidvaniaHmGateStep = {
  readonly route: ParcelRegionBlueprint['routes'][number];
  readonly requiredBadge: 2 | 4;
};

function findReachableMainlandNodes(
  bp: ParcelRegionBlueprint,
  mainlandCities: readonly ParcelRegionBlueprint['cities'][number][],
  removedIds: ReadonlySet<string>
): ReadonlySet<string> {
  const starterId =
    mainlandCities.find((c) => c.id === 'town_starter')?.id ?? mainlandCities[0]?.id;
  if (!starterId) return new Set<string>();

  const adj = new Map<string, string[]>();
  for (const c of mainlandCities) adj.set(c.id, []);
  for (const g of bp.routeGates ?? []) adj.set(g.id, []);
  for (const j of bp.routeJunctions ?? []) adj.set(j.id, []);
  for (const r of bp.routes) {
    if (r.fromId === r.toId || removedIds.has(r.id)) continue;
    adj.get(r.fromId)?.push(r.toId);
    adj.get(r.toId)?.push(r.fromId);
  }

  const vis = new Set<string>([starterId]);
  const q: string[] = [starterId];
  for (let i = 0; i < q.length; i++) {
    for (const nb of adj.get(q[i]!) ?? []) {
      if (!vis.has(nb)) {
        vis.add(nb);
        q.push(nb);
      }
    }
  }
  return vis;
}

function evaluateMainlandGatingCut(opts: {
  readonly bp: ParcelRegionBlueprint;
  readonly mainlandCities: readonly ParcelRegionBlueprint['cities'][number][];
  readonly removedIds: ReadonlySet<string>;
  readonly minGatedProg: number;
  readonly requireCityGating: boolean;
}): { readonly valid: boolean; readonly gatedCount: number; readonly gatesLeague: boolean } {
  const { bp, mainlandCities, removedIds, minGatedProg, requireCityGating } = opts;
  const vis = findReachableMainlandNodes(bp, mainlandCities, removedIds);
  const reachedCount = mainlandCities.filter((c) => vis.has(c.id)).length;
  const gatedCount = mainlandCities.length - reachedCount;
  const minEarlyOpen = Math.min(4, Math.max(2, Math.floor(mainlandCities.length / 2)));
  if ((requireCityGating && gatedCount === 0) || reachedCount < minEarlyOpen) {
    return { valid: false, gatedCount: 0, gatesLeague: false };
  }

  let gatesLeague = false;
  for (const city of mainlandCities) {
    if (vis.has(city.id)) continue;
    if (city.id === 'town_starter' || city.id === 'town_harbor') {
      return { valid: false, gatedCount: 0, gatesLeague: false };
    }
    if (city.id === 'pokemon_league') gatesLeague = true;
    else if (city.progressionIndex < minGatedProg) {
      return { valid: false, gatedCount: 0, gatesLeague: false };
    }
  }
  return { valid: true, gatedCount, gatesLeague };
}

/**
 * Returns ranked candidate Metroidvania gating plans (single cut-edge branch routes first,
 * followed by 2-route late-game wing pairs) so the world engine can stamp the first plan
 * whose geometry cleanly accommodates natural pine + wooden-fence HM gates (0 boulder walls).
 */
export function findMetroidvaniaHmGateRoutePlans(opts: {
  readonly bp: ParcelRegionBlueprint;
  readonly eligibleRoutes: readonly ParcelRegionBlueprint['routes'][number][];
}): readonly (readonly MetroidvaniaHmGateStep[])[] {
  const { bp, eligibleRoutes } = opts;
  const mainlandCities = bp.cities.filter((c) => !c.isSurfOnly);
  if (mainlandCities.length < 4 || eligibleRoutes.length === 0) return [];

  const scoreCut = (gatedCount: number, gatesLeague: boolean): number =>
    (gatesLeague ? HM_PAIR_LEAGUE_BONUS : 0) +
    (gatedCount <= 4 ? HM_PAIR_COMPACT_BONUS : 0) -
    Math.abs(gatedCount - 2);

  const singlePlans: {
    readonly plan: readonly MetroidvaniaHmGateStep[];
    readonly score: number;
  }[] = [];
  for (const r of eligibleRoutes) {
    const isLeague = r.fromId === 'pokemon_league' || r.toId === 'pokemon_league';
    const badge: 2 | 4 = isLeague ? 4 : 2;
    const res = evaluateMainlandGatingCut({
      bp,
      mainlandCities,
      removedIds: new Set([r.id]),
      minGatedProg: badge === 4 ? 4 : 3,
      requireCityGating: true
    });
    if (!res.valid) continue;
    singlePlans.push({
      plan: [{ route: r, requiredBadge: badge }],
      score: scoreCut(res.gatedCount, res.gatesLeague)
    });
  }
  singlePlans.sort((a, b) => b.score - a.score);

  const pairPlans: { readonly plan: readonly MetroidvaniaHmGateStep[]; readonly score: number }[] =
    [];
  for (let i = 0; i < eligibleRoutes.length; i++) {
    for (let j = i + 1; j < eligibleRoutes.length; j++) {
      const rA = eligibleRoutes[i]!;
      const rB = eligibleRoutes[j]!;
      const res = evaluateMainlandGatingCut({
        bp,
        mainlandCities,
        removedIds: new Set([rA.id, rB.id]),
        minGatedProg: 3,
        requireCityGating: true
      });
      if (!res.valid) continue;
      pairPlans.push({
        plan: [
          { route: rA, requiredBadge: 2 },
          { route: rB, requiredBadge: res.gatesLeague ? 4 : 2 }
        ],
        score: scoreCut(res.gatedCount, res.gatesLeague)
      });
    }
  }
  pairPlans.sort((a, b) => b.score - a.score);

  const maxPairPlans = 8 as const;
  return [
    ...singlePlans.map((p) => p.plan),
    ...pairPlans.slice(0, maxPairPlans).map((p) => p.plan)
  ];
}

/**
 * Evaluates mainland connectivity when blocking `candidate` (+ `alreadyBlockedRouteIds`):
 * ensures Starter Town, Harbor Port, and >= 4 early-game cities remain 100% open on foot,
 * while optionally requiring that >= 1 late-game mainland zone/gym becomes genuinely HM-gated.
 */
export function evaluateMetroidvaniaHmGateRoute(opts: {
  readonly bp: ParcelRegionBlueprint;
  readonly alreadyBlockedRouteIds: ReadonlySet<string>;
  readonly candidate: ParcelRegionBlueprint['routes'][number];
  readonly requiredBadge: 2 | 4;
  readonly requireCityGating: boolean;
}): { readonly safe: boolean; readonly gatedCount: number } {
  const { bp, alreadyBlockedRouteIds, candidate, requiredBadge, requireCityGating } = opts;
  if (candidate.fromId === candidate.toId) {
    return { safe: !requireCityGating, gatedCount: 0 };
  }
  const mainlandCities = bp.cities.filter((c) => !c.isSurfOnly);
  if (mainlandCities.length < 2) return { safe: false, gatedCount: 0 };

  const removedIds = new Set<string>(alreadyBlockedRouteIds);
  removedIds.add(candidate.id);
  const res = evaluateMainlandGatingCut({
    bp,
    mainlandCities,
    removedIds,
    minGatedProg: requiredBadge === 4 ? 4 : 3,
    requireCityGating
  });
  return { safe: res.valid, gatedCount: res.gatedCount };
}

function isExistingNaturalGateWall(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  x: number,
  y: number
): boolean {
  const o = board.getOwner(x, y);
  if (o === 'forest_tree' || o === 'ocean') return true;
  return o === 'mountain_cliff' && !continent.cells[y]?.[x]?.isWalkable;
}

interface PlannedGateTree {
  readonly x: number;
  readonly y: number;
  readonly width: 2 | 3;
  readonly height: 3 | 4;
  readonly prefabFile: string;
}

const OAK_MIN_VARIETY_SPAN = 6 as const;
const HORIZ_CHICANE_CLEAR_COLS = 5 as const;
const VERT_GATE_ROAD_CHECK_DELTAS = [-3, -2, -1, 1, 2] as const;
const VERT_GATE_CLEAR_DELTAS = [-2, -1, 0] as const;
const HORIZ_CHICANE_RIGHT_MARGIN = 6 as const;
const HORIZ_CHICANE_ROAD_DX_MIN = -2 as const;
const HORIZ_CHICANE_ROAD_DX_MAX = 4 as const;

function canPlaceNaturalGateTree(opts: {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly clearedRoadKeys: ReadonlySet<number>;
  readonly plannedTrunkKeys: ReadonlySet<number>;
  readonly tx: number;
  readonly ty: number;
  readonly tw: 2 | 3;
  readonly th: 3 | 4;
}): boolean {
  const { board, continent, pathGrid, clearedRoadKeys, plannedTrunkKeys, tx, ty, tw, th } = opts;
  const W = board.width;
  const canopyRows = th - 2;
  if (tx < 2 || ty - canopyRows < 2 || tx + tw > W - 2 || ty + 2 > board.height - 2) {
    return false;
  }
  for (let dy = 0; dy <= 1; dy++) {
    for (let dx = 0; dx < tw; dx++) {
      const cx = tx + dx;
      const cy = ty + dy;
      const key = cy * W + cx;
      if (board.hasTreeTrunk(cx, cy) || plannedTrunkKeys.has(key)) return false;
      if (continent.terrainMatrix[cy]?.[cx] !== 'grass') return false;
      if ((continent.heightmap[cy]?.[cx] ?? 0) !== 0) return false;
      const own = board.getOwner(cx, cy);
      const okOwn = own === 'grass_open' || (own === 'road' && clearedRoadKeys.has(key));
      if (!okOwn) return false;
    }
  }
  for (let dy = -canopyRows; dy < 0; dy++) {
    for (let dx = 0; dx < tw; dx++) {
      const cx = tx + dx;
      const cy = ty + dy;
      const key = cy * W + cx;
      if (board.hasPropOverhang(cx, cy)) return false;
      if (pathGrid[cy]?.[cx] && !clearedRoadKeys.has(key)) return false;
      const own = board.getOwner(cx, cy);
      const okCanopy =
        own === 'grass_open' ||
        own === 'forest_tree' ||
        plannedTrunkKeys.has(key) ||
        (own === 'road' && clearedRoadKeys.has(key));
      if (!okCanopy) return false;
    }
  }
  return true;
}

function tryFillPurePineRow(opts: {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly clearedRoadKeys: ReadonlySet<number>;
  readonly startX: number;
  readonly endX: number;
  readonly ty: number;
}): readonly PlannedGateTree[] | null {
  const { board, continent, pathGrid, clearedRoadKeys, startX, endX, ty } = opts;
  const span = endX - startX;
  if (span < 0 || span % PINE_W !== 0) return null;
  const planned: PlannedGateTree[] = [];
  const trunkKeys = new Set<number>();
  for (let tx = startX; tx < endX; tx += PINE_W) {
    if (
      !canPlaceNaturalGateTree({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        plannedTrunkKeys: trunkKeys,
        tx,
        ty,
        tw: PINE_W,
        th: PINE_H
      })
    ) {
      return null;
    }
    planned.push({ x: tx, y: ty, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
  }
  return planned;
}

function planHorizontalTreeFlank(opts: {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly clearedRoadKeys: ReadonlySet<number>;
  readonly startX: number;
  readonly endX: number;
  readonly ty: number;
  readonly allowOuterLeft: boolean;
  readonly allowOuterRight: boolean;
  readonly oakFile: string;
}): readonly PlannedGateTree[] | null {
  const {
    board,
    continent,
    pathGrid,
    clearedRoadKeys,
    startX,
    endX,
    ty,
    allowOuterLeft,
    allowOuterRight,
    oakFile
  } = opts;
  const span = endX - startX;
  if (span === 0) return [];
  if (span === 1) {
    if (allowOuterLeft) {
      return tryFillPurePineRow({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        startX: startX - 1,
        endX,
        ty
      });
    }
    if (allowOuterRight) {
      return tryFillPurePineRow({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        startX,
        endX: endX + 1,
        ty
      });
    }
    return null;
  }

  const emptyTrunks = new Set<number>();
  if (span % 2 === 1) {
    // Odd span >= 3: place 1 natural 3x4 Oak + interlocking 2x3 Pines (100% pure trees!)
    const oakCandidates = allowOuterLeft ? [startX, endX - OAK_W] : [endX - OAK_W, startX];
    for (const oakX of oakCandidates) {
      if (
        !canPlaceNaturalGateTree({
          board,
          continent,
          pathGrid,
          clearedRoadKeys,
          plannedTrunkKeys: emptyTrunks,
          tx: oakX,
          ty,
          tw: OAK_W,
          th: OAK_H
        })
      ) {
        continue;
      }
      const leftPines = tryFillPurePineRow({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        startX,
        endX: oakX,
        ty
      });
      const rightPines = tryFillPurePineRow({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        startX: oakX + OAK_W,
        endX,
        ty
      });
      if (leftPines && rightPines) {
        return [
          ...leftPines,
          { x: oakX, y: ty, width: OAK_W, height: OAK_H, prefabFile: oakFile },
          ...rightPines
        ];
      }
    }
    // Fallback: straddle 1 tile into open outer forest border so pine count is even
    if (allowOuterLeft) {
      return tryFillPurePineRow({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        startX: startX - 1,
        endX,
        ty
      });
    }
    if (allowOuterRight) {
      return tryFillPurePineRow({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        startX,
        endX: endX + 1,
        ty
      });
    }
    return null;
  }

  // Even span >= 6: mix a pair of 3x4 Oaks at the outer edge when clear for FireRed variety
  if (span >= OAK_MIN_VARIETY_SPAN) {
    const oakStart = allowOuterLeft ? startX : endX - OAK_MIN_VARIETY_SPAN;
    const oakAOk = canPlaceNaturalGateTree({
      board,
      continent,
      pathGrid,
      clearedRoadKeys,
      plannedTrunkKeys: emptyTrunks,
      tx: oakStart,
      ty,
      tw: OAK_W,
      th: OAK_H
    });
    const oakBOk = canPlaceNaturalGateTree({
      board,
      continent,
      pathGrid,
      clearedRoadKeys,
      plannedTrunkKeys: emptyTrunks,
      tx: oakStart + OAK_W,
      ty,
      tw: OAK_W,
      th: OAK_H
    });
    if (oakAOk && oakBOk) {
      const leftPines = tryFillPurePineRow({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        startX,
        endX: oakStart,
        ty
      });
      const rightPines = tryFillPurePineRow({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        startX: oakStart + OAK_MIN_VARIETY_SPAN,
        endX,
        ty
      });
      if (leftPines && rightPines) {
        return [
          ...leftPines,
          { x: oakStart, y: ty, width: OAK_W, height: OAK_H, prefabFile: oakFile },
          { x: oakStart + OAK_W, y: ty, width: OAK_W, height: OAK_H, prefabFile: oakFile },
          ...rightPines
        ];
      }
    }
  }

  return tryFillPurePineRow({ board, continent, pathGrid, clearedRoadKeys, startX, endX, ty });
}

function tryStampVerticalNaturalHmGate(input: NaturalRouteHmGateInput): boolean {
  const {
    board,
    continent,
    bp,
    route,
    seg,
    pathGrid,
    wantStrength,
    obstacleId,
    rng,
    internalTrees,
    progressionObstacles
  } = input;
  if (seg.h < HM_MIN_LONG_SPAN || seg.w < HM_MIN_SHORT_SPAN) return false;

  const W = board.width;
  const oakFile =
    route.personality === 'coastal_breeze' || route.personality === 'mountain_pass'
      ? OAK_AUTUMN_FILE
      : OAK_GREEN_FILE;
  const midY = Math.floor(seg.y + seg.h / 2);
  const rows: number[] = [];
  for (let off = 0; off <= Math.floor(seg.h / 2) - 3; off++) {
    rows.push(midY + off);
    if (off > 0) rows.push(midY - off);
  }

  for (const ly of rows) {
    if (ly < seg.y + 3 || ly > seg.y + seg.h - 3) continue;
    if (
      !isOuterEdgeHermetic(board, continent, seg.x - 1, ly) ||
      !isOuterEdgeHermetic(board, continent, seg.x + seg.w, ly)
    ) {
      continue;
    }

    const roadXs: number[] = [];
    let rowClean = true;
    for (let x = seg.x; x < seg.x + seg.w; x++) {
      if (pathGrid[ly]?.[x]) {
        if (board.getOwner(x, ly) !== 'road') {
          rowClean = false;
          break;
        }
        roadXs.push(x);
      } else if (isExistingNaturalGateWall(board, continent, x, ly)) {
        continue;
      } else if (board.getOwner(x, ly) !== 'grass_open' || board.hasPropOverhang(x, ly)) {
        rowClean = false;
        break;
      }
    }
    if (!rowClean || roadXs.length !== 2 || roadXs[1]! !== roadXs[0]! + 1) continue;
    const roadX = roadXs[0]!;
    if (
      isCellInOtherRouteSeg(bp.routes, route.id, roadX, ly) ||
      isCellInOtherRouteSeg(bp.routes, route.id, roadX + 1, ly)
    ) {
      continue;
    }

    let straightRoad = true;
    for (const dy of VERT_GATE_ROAD_CHECK_DELTAS) {
      if (
        !pathGrid[ly + dy]?.[roadX] ||
        !pathGrid[ly + dy]?.[roadX + 1] ||
        pathGrid[ly + dy]?.[roadX - 1] ||
        pathGrid[ly + dy]?.[roadX + 2] ||
        board.getOwner(roadX, ly + dy) !== 'road' ||
        board.getOwner(roadX + 1, ly + dy) !== 'road'
      ) {
        straightRoad = false;
        break;
      }
    }
    if (!straightRoad) continue;

    // Clear 3 rows (ly-2..ly) on both road lanes so north road ends cleanly 2-wide at ly-3
    // and flanking pine canopies at ly-2 sit 100% on open grass (ZERO canopy-on-road overlap!)
    const clearedRoadKeys = new Set<number>([
      (ly - 2) * W + roadX,
      (ly - 2) * W + (roadX + 1),
      (ly - 1) * W + roadX,
      (ly - 1) * W + (roadX + 1),
      ly * W + roadX,
      ly * W + (roadX + 1)
    ]);

    for (const obsX of [roadX, roadX + 1] as const) {
      let leftWallEnd = seg.x;
      for (let x = obsX - 1; x >= seg.x; x--) {
        if (isExistingNaturalGateWall(board, continent, x, ly)) {
          leftWallEnd = x + 1;
          break;
        }
      }
      let rightWallStart = seg.x + seg.w;
      for (let x = obsX + 1; x < seg.x + seg.w; x++) {
        if (isExistingNaturalGateWall(board, continent, x, ly)) {
          rightWallStart = x;
          break;
        }
      }

      const allowOuterLeft =
        leftWallEnd === seg.x &&
        board.getZone(seg.x - 1, ly) === 'none' &&
        board.getOwner(seg.x - 1, ly) === 'grass_open';
      const allowOuterRight =
        rightWallStart === seg.x + seg.w &&
        board.getZone(seg.x + seg.w, ly) === 'none' &&
        board.getOwner(seg.x + seg.w, ly) === 'grass_open';

      const leftTrees = planHorizontalTreeFlank({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        startX: leftWallEnd,
        endX: obsX,
        ty: ly - 1,
        allowOuterLeft,
        allowOuterRight: false,
        oakFile
      });
      if (!leftTrees) continue;

      const rightTrees = planHorizontalTreeFlank({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        startX: obsX + 1,
        endX: rightWallStart,
        ty: ly - 1,
        allowOuterLeft: false,
        allowOuterRight,
        oakFile
      });
      if (!rightTrees) continue;

      if (
        hasGateBypassPreview(
          board,
          continent,
          obsX,
          ly,
          { x: obsX, y: ly - 1 },
          { x: obsX, y: ly + 1 },
          (cx, cy) => cy === ly && cx >= seg.x && cx < seg.x + seg.w
        )
      ) {
        continue;
      }

      for (const dy of VERT_GATE_CLEAR_DELTAS) {
        pathGrid[ly + dy]![roadX] = false;
        pathGrid[ly + dy]![roadX + 1] = false;
        board.setOwner(roadX, ly + dy, 'grass_open');
        board.setOwner(roadX + 1, ly + dy, 'grass_open');
      }

      const allTrees = [...leftTrees, ...rightTrees];
      let minTreeX = seg.x;
      let maxTreeEndX = seg.x + seg.w;
      for (const t of allTrees) {
        if (t.x < minTreeX) minTreeX = t.x;
        if (t.x + t.width > maxTreeEndX) maxTreeEndX = t.x + t.width;
        if (board.tryClaimInternalTree(t.x, t.y, t.width, t.height)) {
          internalTrees.push(t);
        }
      }
      sealOuterForestWall(board, minTreeX - 1, ly, -1, 0, internalTrees);
      sealOuterForestWall(board, maxTreeEndX, ly, 1, 0, internalTrees);

      board.setOwner(obsX, ly, 'prop');
      progressionObstacles.push(
        buildNaturalHmRecord(continent, obsX, ly, wantStrength, obstacleId, rng)
      );
      return true;
    }
  }
  return false;
}

function planVerticalPineWall(opts: {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly clearedRoadKeys: ReadonlySet<number>;
  readonly colX: number;
  readonly startY: number;
  readonly endY: number;
  readonly allowOuterTop: boolean;
  readonly allowOuterBottom: boolean;
  readonly plannedTrunkKeys: Set<number>;
}): readonly PlannedGateTree[] | null {
  const {
    board,
    continent,
    pathGrid,
    clearedRoadKeys,
    colX,
    startY,
    endY,
    allowOuterTop,
    allowOuterBottom,
    plannedTrunkKeys
  } = opts;
  const W = board.width;
  let yMin = startY;
  let yMax = endY;
  const span = yMax - yMin;
  if (span <= 0) return [];
  if (span % 2 === 1) {
    if (allowOuterTop) yMin -= 1;
    else if (allowOuterBottom) yMax += 1;
    else return null;
  }

  const planned: PlannedGateTree[] = [];
  for (let ty = yMin; ty < yMax; ty += 2) {
    if (
      !canPlaceNaturalGateTree({
        board,
        continent,
        pathGrid,
        clearedRoadKeys,
        plannedTrunkKeys,
        tx: colX,
        ty,
        tw: PINE_W,
        th: PINE_H
      })
    ) {
      return null;
    }
    planned.push({ x: colX, y: ty, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < PINE_W; dx++) {
        plannedTrunkKeys.add((ty + dy) * W + (colX + dx));
      }
    }
  }
  return planned;
}

function isChicanePassageClear(
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  pathGrid: readonly (readonly boolean[])[],
  x0: number,
  x1: number,
  y: number
): boolean {
  for (let cx = x0; cx <= x1; cx++) {
    if (!board.inBounds(cx, y) || pathGrid[y]?.[cx] || board.hasPropOverhang(cx, y)) return false;
    if (board.getOwner(cx, y) !== 'grass_open') return false;
    if (continent.terrainMatrix[y]?.[cx] !== 'grass') return false;
    if ((continent.heightmap[y]?.[cx] ?? 0) !== 0) return false;
  }
  return true;
}

function tryStampHorizontalChicaneAt(opts: {
  readonly input: NaturalRouteHmGateInput;
  readonly lx: number;
  readonly roadY: number;
  readonly clearedRoadKeys: ReadonlySet<number>;
  readonly flipped: boolean;
}): boolean {
  const { input, lx, roadY, clearedRoadKeys, flipped } = opts;
  const { board, continent, seg, pathGrid, wantStrength, obstacleId, rng, internalTrees } = input;
  const W = board.width;

  // Standard Z-chicane: obs=(lx+1, roadY+1), PE=(lx+2, roadY) -> North Wall on col lx+2,
  //                     PW=(lx-1, roadY+1) -> South Wall on col lx-1, south exit at roadY+2.
  // Mirrored S-chicane: obs=(lx+1, roadY), PW=(lx-1, roadY-1) -> North Wall on col lx-1,
  //                     PE=(lx+2, roadY) -> South Wall on col lx+2, north exit at roadY-1.
  const obsX = lx + 1;
  const obsY = flipped ? roadY : roadY + 1;
  const northCol = flipped ? lx - 1 : lx + 2;
  const southCol = flipped ? lx + 2 : lx - 1;
  const exitY = flipped ? roadY - 1 : roadY + 2;
  if (exitY < seg.y || exitY >= seg.y + seg.h) return false;
  if (!isChicanePassageClear(board, continent, pathGrid, lx + 1, lx + 4, exitY)) return false;

  if (
    !isOuterEdgeHermetic(board, continent, northCol, seg.y - 1) ||
    !isOuterEdgeHermetic(board, continent, southCol, seg.y + seg.h)
  ) {
    return false;
  }

  const northStopY = flipped ? roadY + 1 : roadY + 2;
  const southStartY = flipped ? roadY : roadY + 1;
  let northWallEnd = seg.y;
  for (let y = flipped ? roadY - 2 : roadY - 1; y >= seg.y; y--) {
    if (isExistingNaturalGateWall(board, continent, northCol, y)) {
      northWallEnd = y + 1;
      break;
    }
  }
  let southWallStart = seg.y + seg.h;
  for (let y = flipped ? roadY + 2 : roadY + 3; y < seg.y + seg.h; y++) {
    if (isExistingNaturalGateWall(board, continent, southCol, y)) {
      southWallStart = y;
      break;
    }
  }

  const allowOuterTop =
    northWallEnd === seg.y &&
    board.getZone(northCol, seg.y - 1) === 'none' &&
    board.getOwner(northCol, seg.y - 1) === 'grass_open';
  const allowOuterBottom =
    southWallStart === seg.y + seg.h &&
    board.getZone(southCol, seg.y + seg.h) === 'none' &&
    board.getOwner(southCol, seg.y + seg.h) === 'grass_open';

  const plannedTrunkKeys = new Set<number>();
  const northWall = planVerticalPineWall({
    board,
    continent,
    pathGrid,
    clearedRoadKeys,
    colX: northCol,
    startY: northWallEnd,
    endY: northStopY,
    allowOuterTop,
    allowOuterBottom: false,
    plannedTrunkKeys
  });
  if (!northWall || northWall.length === 0) return false;

  const southWall = planVerticalPineWall({
    board,
    continent,
    pathGrid,
    clearedRoadKeys,
    colX: southCol,
    startY: southStartY,
    endY: southWallStart,
    allowOuterTop: false,
    allowOuterBottom,
    plannedTrunkKeys
  });
  if (!southWall || southWall.length === 0) return false;

  const allPines = [...northWall, ...southWall].sort((a, b) => a.y - b.y);
  const obsKey = obsY * W + obsX;
  if (plannedTrunkKeys.has(obsKey)) return false;

  if (
    hasGateBypassPreview(
      board,
      continent,
      obsX,
      obsY,
      { x: obsX, y: obsY - 1 },
      { x: obsX, y: obsY + 1 },
      (cx, cy) => (cx === obsX && cy === obsY) || plannedTrunkKeys.has(cy * W + cx)
    )
  ) {
    return false;
  }

  for (let dx = -1; dx < HORIZ_CHICANE_CLEAR_COLS - 1; dx++) {
    const cx = lx + dx;
    pathGrid[roadY]![cx] = false;
    pathGrid[roadY + 1]![cx] = false;
    board.setOwner(cx, roadY, 'grass_open');
    board.setOwner(cx, roadY + 1, 'grass_open');
  }

  for (const t of allPines) {
    if (board.tryClaimInternalTree(t.x, t.y, t.width, t.height)) {
      internalTrees.push(t);
    }
  }
  const minNorthY = northWall[0]!.y;
  const maxSouthY = southWall[southWall.length - 1]!.y + 1;
  sealOuterForestWall(board, northCol, minNorthY - 1, 0, -1, internalTrees);
  sealOuterForestWall(board, southCol, maxSouthY + 1, 0, 1, internalTrees);

  board.setOwner(obsX, obsY, 'prop');
  input.progressionObstacles.push(
    buildNaturalHmRecord(continent, obsX, obsY, wantStrength, obstacleId, rng)
  );
  return true;
}

function tryStampHorizontalNaturalHmGate(input: NaturalRouteHmGateInput): boolean {
  const { board, bp, route, seg, pathGrid } = input;
  if (seg.w < HM_MIN_LONG_SPAN || seg.h < HM_MIN_SHORT_SPAN) return false;

  const W = board.width;
  const midX = Math.floor(seg.x + seg.w / 2);
  const cols: number[] = [];
  for (let off = 0; off <= Math.floor(seg.w / 2) - 4; off++) {
    cols.push(midX + off);
    if (off > 0) cols.push(midX - off);
  }

  for (const lx of cols) {
    if (lx < seg.x + 3 || lx > seg.x + seg.w - HORIZ_CHICANE_RIGHT_MARGIN) continue;
    const roadYs: number[] = [];
    for (let y = seg.y; y < seg.y + seg.h; y++) {
      if (pathGrid[y]?.[lx] && board.getOwner(lx, y) === 'road') {
        roadYs.push(y);
      }
    }
    if (roadYs.length !== 2 || roadYs[1]! !== roadYs[0]! + 1) continue;
    const roadY = roadYs[0]!;

    let straightRoad = true;
    for (let dx = HORIZ_CHICANE_ROAD_DX_MIN; dx <= HORIZ_CHICANE_ROAD_DX_MAX; dx++) {
      const cx = lx + dx;
      if (
        !pathGrid[roadY]?.[cx] ||
        !pathGrid[roadY + 1]?.[cx] ||
        pathGrid[roadY - 1]?.[cx] ||
        pathGrid[roadY + 2]?.[cx] ||
        board.getOwner(cx, roadY) !== 'road' ||
        board.getOwner(cx, roadY + 1) !== 'road' ||
        isCellInOtherRouteSeg(bp.routes, route.id, cx, roadY) ||
        isCellInOtherRouteSeg(bp.routes, route.id, cx, roadY + 1)
      ) {
        straightRoad = false;
        break;
      }
    }
    if (!straightRoad) continue;

    const clearedRoadKeys = new Set<number>();
    for (let dx = -1; dx <= 3; dx++) {
      clearedRoadKeys.add(roadY * W + (lx + dx));
      clearedRoadKeys.add((roadY + 1) * W + (lx + dx));
    }

    if (
      tryStampHorizontalChicaneAt({ input, lx, roadY, clearedRoadKeys, flipped: false }) ||
      tryStampHorizontalChicaneAt({ input, lx, roadY, clearedRoadKeys, flipped: true })
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Stamps a REAL Game Freak Metroidvania HM progression gate sealing a late-game branch route
 * wall-to-wall with 100% natural interlocking Pines/Oaks + existing Mountain Cliffs
 * (ZERO wooden fences, ZERO boulder walls!).
 */
export function tryStampNaturalRouteHmGate(input: NaturalRouteHmGateInput): boolean {
  const isHoriz = input.seg.w >= input.seg.h;
  return isHoriz
    ? tryStampHorizontalNaturalHmGate(input) || tryStampVerticalNaturalHmGate(input)
    : tryStampVerticalNaturalHmGate(input) || tryStampHorizontalNaturalHmGate(input);
}

/**
 * Stamps an authentic Game Freak off-road HM Cut/Strength shortcut alcove framed 100% naturally
 * by interlocking Viridian evergreens and sunlit wildflowers — ZERO fences, ZERO boulder walls!
 */
export function tryStampOffRoadHmShortcut(input: OffRoadHmShortcutInput): boolean {
  return tryStampPineGroveOffRoadAlcove(input);
}

export interface PostForestRouteHygieneInput {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly bp?: ParcelRegionBlueprint;
  readonly hmBlockedRouteIds?: ReadonlySet<string>;
  readonly pois: readonly POINode[];
  readonly pathGrid: boolean[][];
  readonly bridgeGrid?: readonly (readonly boolean[])[];
  readonly tallGrassGrid: boolean[][];
  readonly trees: TreePlacement[];
  readonly ledges: LedgeRun[];
  readonly progressionObstacles: ProgressionObstacle[];
  readonly wildernessProps: WildernessPropPlacement[];
}

function buildStaticCollisionSets(
  pois: readonly POINode[],
  trees: readonly TreePlacement[],
  wildernessProps: readonly WildernessPropPlacement[]
): {
  readonly bldSet: Set<string>;
  readonly treeTrunkSet: Set<string>;
  readonly solidPropSet: Set<string>;
} {
  const bldSet = new Set<string>();
  for (const p of pois) {
    for (const b of p.urbanLayout?.buildings ?? []) {
      for (let dy = 0; dy < b.height; dy++) {
        for (let dx = 0; dx < b.width; dx++) {
          bldSet.add(`${b.x + dx}_${b.y + dy}`);
        }
      }
    }
  }
  const treeTrunkSet = new Set<string>();
  for (const t of trees) {
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < t.width; dx++) {
        treeTrunkSet.add(`${t.x + dx}_${t.y + dy}`);
      }
    }
  }
  const solidPropSet = new Set<string>();
  for (const pr of wildernessProps) {
    if (pr.type === 'boulder' || pr.type === 'fence_h' || pr.type === 'fence_v') {
      solidPropSet.add(`${pr.x}_${pr.y}`);
    }
  }
  return { bldSet, treeTrunkSet, solidPropSet };
}

function isStaticSolidForHm(
  x: number,
  y: number,
  continent: ContinentMapResult,
  treeTrunkSet: ReadonlySet<string>,
  bldSet: ReadonlySet<string>,
  solidPropSet: ReadonlySet<string>
): boolean {
  const nt = continent.terrainMatrix[y]?.[x];
  if (!nt || nt === 'water' || nt === 'water_deep') return true;
  if ((continent.heightmap[y]?.[x] ?? 0) > 0) return true;
  const nk = `${x}_${y}`;
  return treeTrunkSet.has(nk) || bldSet.has(nk) || solidPropSet.has(nk);
}

function hasLocalHmBypass(opts: {
  readonly obs: ProgressionObstacle;
  readonly isVert: boolean;
  readonly continent: ContinentMapResult;
  readonly treeTrunkSet: ReadonlySet<string>;
  readonly bldSet: ReadonlySet<string>;
  readonly solidPropSet: ReadonlySet<string>;
}): boolean {
  const { obs, isVert, continent, treeTrunkSet, bldSet, solidPropSet } = opts;
  const sideA = isVert ? { x: obs.x, y: obs.y - 1 } : { x: obs.x - 1, y: obs.y };
  const sideB = isVert ? { x: obs.x, y: obs.y + 1 } : { x: obs.x + 1, y: obs.y };
  if (
    isStaticSolidForHm(sideA.x, sideA.y, continent, treeTrunkSet, bldSet, solidPropSet) ||
    isStaticSolidForHm(sideB.x, sideB.y, continent, treeTrunkSet, bldSet, solidPropSet)
  ) {
    return true;
  }

  const obsKey = `${obs.x}_${obs.y}`;
  const startKey = `${sideA.x}_${sideA.y}`;
  const endKey = `${sideB.x}_${sideB.y}`;
  const visited = new Set<string>([startKey]);
  const queue: { readonly x: number; readonly y: number }[] = [sideA];

  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i]!;
    if (`${cur.x}_${cur.y}` === endKey) return true;
    for (const [dx, dy] of CARDINAL_DELTAS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (Math.abs(nx - obs.x) > HM_VERIFY_RADIUS || Math.abs(ny - obs.y) > HM_VERIFY_RADIUS) {
        continue;
      }
      const nk = `${nx}_${ny}`;
      if (visited.has(nk) || nk === obsKey) continue;
      if (isStaticSolidForHm(nx, ny, continent, treeTrunkSet, bldSet, solidPropSet)) continue;
      visited.add(nk);
      queue.push({ x: nx, y: ny });
    }
  }
  return false;
}

function collectExpectedGatedCityIds(
  bp: ParcelRegionBlueprint,
  hmBlockedRouteIds: ReadonlySet<string>
): ReadonlySet<string> {
  if (hmBlockedRouteIds.size === 0) return new Set<string>();
  const mainland = bp.cities.filter((c) => !c.isSurfOnly);
  const vis = findReachableMainlandNodes(bp, mainland, hmBlockedRouteIds);
  return new Set(mainland.filter((c) => !vis.has(c.id)).map((c) => c.id));
}

function buildRouteGateCellSet(pois: readonly POINode[]): ReadonlySet<string> {
  const gateSet = new Set<string>();
  for (const poi of pois) {
    if (poi.type !== 'route_gate') continue;
    for (let dy = 0; dy < poi.footprint.height; dy++) {
      for (let dx = 0; dx < poi.footprint.width; dx++) {
        gateSet.add(`${poi.gridX + dx}_${poi.gridY + dy}`);
      }
    }
  }
  return gateSet;
}

function findBypassPathToGatedCity(opts: {
  readonly continent: ContinentMapResult;
  readonly pois: readonly POINode[];
  readonly expectedGatedIds: ReadonlySet<string>;
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly routeGateSet: ReadonlySet<string>;
  readonly hmSet: ReadonlySet<string>;
  readonly treeTrunkSet: ReadonlySet<string>;
  readonly bldSet: ReadonlySet<string>;
  readonly solidPropSet: ReadonlySet<string>;
}): { readonly path: readonly (readonly [number, number])[]; readonly hitCityId: string } | null {
  const {
    continent,
    pois,
    expectedGatedIds,
    bridgeGrid,
    routeGateSet,
    hmSet,
    treeTrunkSet,
    bldSet,
    solidPropSet
  } = opts;
  const starter = pois.find((p) => p.id === 'town_starter')?.urbanLayout?.internalStreets[0];
  if (!starter) return null;

  const targetCityByIdx = new Map<number, string>();
  const W = continent.width;
  const H = continent.height;
  for (const poi of pois) {
    if (!expectedGatedIds.has(poi.id)) continue;
    for (const st of poi.urbanLayout?.internalStreets ?? []) {
      targetCityByIdx.set(st.y * W + st.x, poi.id);
    }
  }
  if (targetCityByIdx.size === 0) return null;

  const startIdx = starter.y * W + starter.x;
  const parent = new Int32Array(W * H).fill(-1);
  parent[startIdx] = startIdx;
  const queue: number[] = [startIdx];
  let hitIdx = -1;

  for (let head = 0; head < queue.length; head++) {
    const curIdx = queue[head]!;
    if (targetCityByIdx.has(curIdx)) {
      hitIdx = curIdx;
      break;
    }
    const cx = curIdx % W;
    const cy = Math.floor(curIdx / W);
    for (const [dx, dy] of CARDINAL_DELTAS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const nIdx = ny * W + nx;
      if (parent[nIdx] !== -1) continue;
      const k = `${nx}_${ny}`;
      if (hmSet.has(k)) continue;
      const passable =
        routeGateSet.has(k) ||
        Boolean(bridgeGrid[ny]?.[nx]) ||
        (Boolean(continent.cells[ny]?.[nx]?.isWalkable) &&
          !treeTrunkSet.has(k) &&
          !bldSet.has(k) &&
          !solidPropSet.has(k));
      if (!passable) continue;
      parent[nIdx] = curIdx;
      queue.push(nIdx);
    }
  }

  if (hitIdx < 0) return null;
  const path: [number, number][] = [];
  let cur = hitIdx;
  while (cur !== startIdx) {
    path.push([cur % W, Math.floor(cur / W)]);
    cur = parent[cur]!;
  }
  path.push([starter.x, starter.y]);
  path.reverse();
  return { path, hitCityId: targetCityByIdx.get(hitIdx)! };
}

function isSafeWildernessSealSpot(opts: {
  readonly x: number;
  readonly y: number;
  readonly board: WorldOccupancyBoard;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly obstacles: readonly ProgressionObstacle[];
  readonly allowRouteBox?: boolean;
}): boolean {
  const { x, y, board, pathGrid, bridgeGrid, obstacles, allowRouteBox = false } = opts;
  const zone = board.getZone(x, y);
  if (
    (zone !== 'none' && !(allowRouteBox && zone === 'route_box')) ||
    pathGrid[y]?.[x] ||
    bridgeGrid[y]?.[x]
  ) {
    return false;
  }

  for (const obs of obstacles) {
    if (Math.abs(obs.x - x) + Math.abs(obs.y - y) < HM_WILDERNESS_OBS_SAFE_DIST) return false;
  }
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (pathGrid[y + dy]?.[x + dx] || bridgeGrid[y + dy]?.[x + dx]) return false;
      const o = board.getOwner(x + dx, y + dy);
      if (o === 'doorstep' || o === 'mountain_stair' || o === 'building') return false;
    }
  }
  return true;
}

function pickWildernessBottleneckCell(opts: {
  readonly path: readonly (readonly [number, number])[];
  readonly board: WorldOccupancyBoard;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly obstacles: readonly ProgressionObstacle[];
}): readonly [number, number] | null {
  const { path, board, pathGrid, bridgeGrid, obstacles } = opts;
  // Walk backwards from the gated city so we seal the LAST wilderness breach entering the gated wing!
  for (const allowRouteBox of [false, true] as const) {
    const lastRun: (readonly [number, number])[] = [];
    for (let i = path.length - 1; i >= 0; i--) {
      const pt = path[i]!;
      const ok = isSafeWildernessSealSpot({
        x: pt[0],
        y: pt[1],
        board,
        pathGrid,
        bridgeGrid,
        obstacles,
        allowRouteBox
      });
      if (ok) {
        lastRun.push(pt);
      } else if (lastRun.length > 0) {
        break;
      }
    }
    if (lastRun.length > 0) return lastRun[Math.floor(lastRun.length / 2)]!;
  }
  return null;
}

const HEADLAND_WATER_SCAN_NEAR = 2 as const;
const HEADLAND_WATER_SCAN_FAR = 3 as const;

function isWildernessSealPineAreaClean(opts: {
  readonly tx: number;
  readonly ty: number;
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly treeTrunkSet: ReadonlySet<string>;
  readonly bldSet: ReadonlySet<string>;
  readonly solidPropSet: ReadonlySet<string>;
  readonly hmSet: ReadonlySet<string>;
}): boolean {
  const {
    tx,
    ty,
    board,
    continent,
    pathGrid,
    bridgeGrid,
    treeTrunkSet,
    bldSet,
    solidPropSet,
    hmSet
  } = opts;
  if (tx < 2 || ty < 2 || tx + PINE_W > board.width - 2 || ty + 2 > board.height - 2) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = 0; dx < PINE_W; dx++) {
      const cx = tx + dx;
      const cy = ty + dy;
      const k = `${cx}_${cy}`;
      if (
        board.getZone(cx, cy) !== 'none' ||
        continent.terrainMatrix[cy]?.[cx] !== 'grass' ||
        (continent.heightmap[cy]?.[cx] ?? 0) > 0 ||
        pathGrid[cy]?.[cx] ||
        bridgeGrid[cy]?.[cx] ||
        treeTrunkSet.has(k) ||
        bldSet.has(k) ||
        solidPropSet.has(k) ||
        hmSet.has(k)
      ) {
        return false;
      }
    }
  }
  return true;
}

function tryStampWildernessSealPine(opts: {
  readonly bx: number;
  readonly by: number;
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly trees: TreePlacement[];
  readonly treeTrunkSet: Set<string>;
  readonly bldSet: ReadonlySet<string>;
  readonly solidPropSet: ReadonlySet<string>;
  readonly hmSet: ReadonlySet<string>;
}): boolean {
  const {
    bx,
    by,
    board,
    continent,
    pathGrid,
    bridgeGrid,
    trees,
    treeTrunkSet,
    bldSet,
    solidPropSet,
    hmSet
  } = opts;
  for (const ty of [by - 1, by]) {
    for (const tx of [bx, bx - 1]) {
      if (
        !isWildernessSealPineAreaClean({
          tx,
          ty,
          board,
          continent,
          pathGrid,
          bridgeGrid,
          treeTrunkSet,
          bldSet,
          solidPropSet,
          hmSet
        })
      ) {
        continue;
      }
      trees.push({ x: tx, y: ty, width: PINE_W, height: PINE_H, prefabFile: PINE_FILE });
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx < PINE_W; dx++) {
          treeTrunkSet.add(`${tx + dx}_${ty + dy}`);
          board.setOwner(tx + dx, ty + dy, 'forest_tree');
        }
      }
      return true;
    }
  }
  return false;
}

function tryStampCoastalHeadlandSeal(opts: {
  readonly bx: number;
  readonly by: number;
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly obstacles: readonly ProgressionObstacle[];
  readonly wildernessProps: WildernessPropPlacement[];
  readonly solidPropSet: Set<string>;
  readonly treeTrunkSet: ReadonlySet<string>;
  readonly bldSet: ReadonlySet<string>;
}): boolean {
  const {
    bx,
    by,
    board,
    continent,
    pathGrid,
    bridgeGrid,
    obstacles,
    wildernessProps,
    solidPropSet,
    treeTrunkSet,
    bldSet
  } = opts;
  const tryRock = (rx: number, ry: number, idx: number): boolean => {
    const k = `${rx}_${ry}`;
    if (solidPropSet.has(k) || treeTrunkSet.has(k) || bldSet.has(k)) return false;
    if (continent.terrainMatrix[ry]?.[rx] !== 'sand') return false;
    if (
      !isSafeWildernessSealSpot({
        x: rx,
        y: ry,
        board,
        pathGrid,
        bridgeGrid,
        obstacles
      })
    ) {
      return false;
    }
    wildernessProps.push({
      type: 'boulder',
      x: rx,
      y: ry,
      prefabFile: idx % 2 === 0 ? BROWN_ROCK_FILE : MOSSY_ROCK_FILE
    });
    solidPropSet.add(k);
    board.setOwner(rx, ry, 'prop');
    return true;
  };

  let placed = 0;
  if (tryRock(bx, by, placed)) placed++;
  // Determine whether water lies N/S (horizontal beach -> vertical headland) or E/W (vertical beach -> horizontal headland)
  const waterHoriz =
    continent.terrainMatrix[by]?.[bx - HEADLAND_WATER_SCAN_NEAR] === 'water' ||
    continent.terrainMatrix[by]?.[bx + HEADLAND_WATER_SCAN_NEAR] === 'water' ||
    continent.terrainMatrix[by]?.[bx - HEADLAND_WATER_SCAN_FAR] === 'water' ||
    continent.terrainMatrix[by]?.[bx + HEADLAND_WATER_SCAN_FAR] === 'water';
  const dirs: readonly (readonly [number, number])[] = waterHoriz
    ? [
        [1, 0],
        [-1, 0]
      ]
    : [
        [0, 1],
        [0, -1]
      ];
  for (const [dx, dy] of dirs) {
    for (let step = 1; step <= HM_COASTAL_HEADLAND_SPAN; step++) {
      const rx = bx + dx * step;
      const ry = by + dy * step;
      if (continent.terrainMatrix[ry]?.[rx] !== 'sand') break;
      if (tryRock(rx, ry, placed)) placed++;
    }
  }
  return placed > 0;
}

function countReachableMainlandCitiesWithHm(opts: {
  readonly continent: ContinentMapResult;
  readonly pois: readonly POINode[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly routeGateSet: ReadonlySet<string>;
  readonly hmSet: ReadonlySet<string>;
  readonly treeTrunkSet: ReadonlySet<string>;
  readonly bldSet: ReadonlySet<string>;
  readonly solidPropSet: ReadonlySet<string>;
}): number {
  const { continent, pois, bridgeGrid, routeGateSet, hmSet, treeTrunkSet, bldSet, solidPropSet } =
    opts;
  const starter = pois.find((p) => p.id === 'town_starter')?.urbanLayout?.internalStreets[0];
  if (!starter) return 0;
  const W = continent.width;
  const H = continent.height;
  const visited = new Uint8Array(W * H);
  const q: number[] = [starter.y * W + starter.x];
  visited[starter.y * W + starter.x] = 1;
  for (let i = 0; i < q.length; i++) {
    const idx = q[i]!;
    const cx = idx % W;
    const cy = Math.floor(idx / W);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      const nIdx = ny * W + nx;
      if (visited[nIdx]) continue;
      const key = `${nx}_${ny}`;
      const passable =
        routeGateSet.has(key) ||
        hmSet.has(key) ||
        Boolean(bridgeGrid[ny]?.[nx]) ||
        (Boolean(continent.cells[ny]?.[nx]?.isWalkable) &&
          !treeTrunkSet.has(key) &&
          !bldSet.has(key) &&
          !solidPropSet.has(key));
      if (!passable) continue;
      visited[nIdx] = 1;
      q.push(nIdx);
    }
  }
  let reached = 0;
  for (const poi of pois) {
    if (
      (poi.type !== 'town' &&
        poi.type !== 'city' &&
        poi.type !== 'metropolis' &&
        poi.type !== 'pokemon_league') ||
      poi.id.startsWith('town_surf_isle')
    ) {
      continue;
    }
    if ((poi.urbanLayout?.internalStreets ?? []).some((s) => visited[s.y * W + s.x] === 1)) {
      reached++;
    }
  }
  return reached;
}

function rollbackTreeAdditions(
  trees: TreePlacement[],
  prevLen: number,
  treeTrunkSet: Set<string>
): void {
  const added = trees.splice(prevLen);
  for (const t of added) {
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < t.width; dx++) {
        treeTrunkSet.delete(`${t.x + dx}_${t.y + dy}`);
      }
    }
  }
}

function tryPlaceCutTreeAtBottleneck(opts: {
  readonly bx: number;
  readonly by: number;
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly trees: TreePlacement[];
  readonly progressionObstacles: ProgressionObstacle[];
  readonly bldSet: ReadonlySet<string>;
  readonly treeTrunkSet: Set<string>;
  readonly solidPropSet: ReadonlySet<string>;
  readonly hmSet: Set<string>;
}): boolean {
  const {
    bx,
    by,
    board,
    continent,
    pathGrid,
    bridgeGrid,
    trees,
    progressionObstacles,
    bldSet,
    treeTrunkSet,
    solidPropSet,
    hmSet
  } = opts;
  const wS = isStaticSolidForHm(bx - 1, by, continent, treeTrunkSet, bldSet, solidPropSet);
  const eS = isStaticSolidForHm(bx + 1, by, continent, treeTrunkSet, bldSet, solidPropSet);
  const nS = isStaticSolidForHm(bx, by - 1, continent, treeTrunkSet, bldSet, solidPropSet);
  const sS = isStaticSolidForHm(bx, by + 1, continent, treeTrunkSet, bldSet, solidPropSet);
  let isV = wS && eS && !nS && !sS;
  const isH = nS && sS && !wS && !eS;
  if (!isV && !isH && !nS && !sS) {
    const leftOk =
      wS ||
      tryStampWildernessSealPine({
        bx: bx - 1,
        by,
        board,
        continent,
        pathGrid,
        bridgeGrid,
        trees,
        treeTrunkSet,
        bldSet,
        solidPropSet,
        hmSet
      });
    const rightOk =
      eS ||
      tryStampWildernessSealPine({
        bx: bx + 1,
        by,
        board,
        continent,
        pathGrid,
        bridgeGrid,
        trees,
        treeTrunkSet,
        bldSet,
        solidPropSet,
        hmSet
      });
    if (leftOk && rightOk) isV = true;
  }
  if (!isV && !isH) return false;
  const obs = buildNaturalHmRecord(continent, bx, by, false, `hm_seal_cut_${bx}_${by}`, () => 0.5);
  if (hasLocalHmBypass({ obs, isVert: isV, continent, treeTrunkSet, bldSet, solidPropSet })) {
    return false;
  }
  progressionObstacles.push(obs);
  hmSet.add(`${bx}_${by}`);
  board.setOwner(bx, by, 'prop');
  return true;
}

function sealMetroidvaniaWildernessBypasses(opts: {
  readonly board: WorldOccupancyBoard;
  readonly continent: ContinentMapResult;
  readonly bp: ParcelRegionBlueprint;
  readonly hmBlockedRouteIds: ReadonlySet<string>;
  readonly pois: readonly POINode[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly trees: TreePlacement[];
  readonly progressionObstacles: ProgressionObstacle[];
  readonly wildernessProps: WildernessPropPlacement[];
  readonly bldSet: ReadonlySet<string>;
  readonly treeTrunkSet: Set<string>;
  readonly solidPropSet: Set<string>;
}): void {
  const {
    board,
    continent,
    bp,
    hmBlockedRouteIds,
    pois,
    pathGrid,
    bridgeGrid,
    trees,
    progressionObstacles,
    wildernessProps,
    bldSet,
    treeTrunkSet,
    solidPropSet
  } = opts;
  const mutableExpectedGatedIds = new Set(collectExpectedGatedCityIds(bp, hmBlockedRouteIds));
  if (mutableExpectedGatedIds.size === 0 || progressionObstacles.length === 0) return;

  const routeGateSet = buildRouteGateCellSet(pois);
  const hmSet = new Set(progressionObstacles.map((o) => `${o.x}_${o.y}`));
  const baselineWithHm = countReachableMainlandCitiesWithHm({
    continent,
    pois,
    bridgeGrid,
    routeGateSet,
    hmSet,
    treeTrunkSet,
    bldSet,
    solidPropSet
  });
  let addedPines = false;

  for (let pass = 0; pass < HM_WILDERNESS_SEAL_MAX_PASSES; pass++) {
    const found = findBypassPathToGatedCity({
      continent,
      pois,
      expectedGatedIds: mutableExpectedGatedIds,
      bridgeGrid,
      routeGateSet,
      hmSet,
      treeTrunkSet,
      bldSet,
      solidPropSet
    });
    if (!found) break;

    const spot = pickWildernessBottleneckCell({
      path: found.path,
      board,
      pathGrid,
      bridgeGrid,
      obstacles: progressionObstacles
    });
    if (!spot) {
      mutableExpectedGatedIds.delete(found.hitCityId);
      continue;
    }

    const [bx, by] = spot;
    const terr = continent.terrainMatrix[by]?.[bx];
    if (terr === 'sand') {
      const coastalSealed = tryStampCoastalHeadlandSeal({
        bx,
        by,
        board,
        continent,
        pathGrid,
        bridgeGrid,
        obstacles: progressionObstacles,
        wildernessProps,
        solidPropSet,
        treeTrunkSet,
        bldSet
      });
      if (!coastalSealed) mutableExpectedGatedIds.delete(found.hitCityId);
      continue;
    }
    if (terr !== 'grass') {
      mutableExpectedGatedIds.delete(found.hitCityId);
      continue;
    }

    const prevTreesLen = trees.length;
    if (
      tryStampWildernessSealPine({
        bx,
        by,
        board,
        continent,
        pathGrid,
        bridgeGrid,
        trees,
        treeTrunkSet,
        bldSet,
        solidPropSet,
        hmSet
      })
    ) {
      const afterWithHm = countReachableMainlandCitiesWithHm({
        continent,
        pois,
        bridgeGrid,
        routeGateSet,
        hmSet,
        treeTrunkSet,
        bldSet,
        solidPropSet
      });
      if (afterWithHm < baselineWithHm) {
        rollbackTreeAdditions(trees, prevTreesLen, treeTrunkSet);
        const placedCut = tryPlaceCutTreeAtBottleneck({
          bx,
          by,
          board,
          continent,
          pathGrid,
          bridgeGrid,
          trees,
          progressionObstacles,
          bldSet,
          treeTrunkSet,
          solidPropSet,
          hmSet
        });
        if (placedCut) addedPines = true;
        else mutableExpectedGatedIds.delete(found.hitCityId);
        continue;
      }
      addedPines = true;
      continue;
    }

    const key = `${bx}_${by}`;
    solidPropSet.add(key);
    const afterWithHm = countReachableMainlandCitiesWithHm({
      continent,
      pois,
      bridgeGrid,
      routeGateSet,
      hmSet,
      treeTrunkSet,
      bldSet,
      solidPropSet
    });
    if (afterWithHm < baselineWithHm) {
      solidPropSet.delete(key);
      const placedCut = tryPlaceCutTreeAtBottleneck({
        bx,
        by,
        board,
        continent,
        pathGrid,
        bridgeGrid,
        trees,
        progressionObstacles,
        bldSet,
        treeTrunkSet,
        solidPropSet,
        hmSet
      });
      if (!placedCut) mutableExpectedGatedIds.delete(found.hitCityId);
      continue;
    }
    wildernessProps.push({ type: 'boulder', x: bx, y: by, prefabFile: MOSSY_ROCK_FILE });
    board.setOwner(bx, by, 'prop');
  }

  if (addedPines) {
    trees.sort((a, b) => a.y - b.y || a.x - b.x);
  }
}

function healPrunedLedgeClearing(
  run: LedgeRun,
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  tallGrassGrid: boolean[][],
  wildernessProps: WildernessPropPlacement[]
): void {
  const mid = run.cells[Math.floor(run.cells.length / 2)];
  if (!mid) return;
  const gx = mid.x - 1;
  const gy = mid.y;
  let canPatch = true;
  for (let dy = 0; dy < 2 && canPatch; dy++) {
    for (let dx = 0; dx < 3; dx++) {
      const cx = gx + dx;
      const cy = gy + dy;
      if (
        board.getZone(cx, cy) !== 'route_box' ||
        board.getOwner(cx, cy) !== 'grass_open' ||
        board.hasPropOverhang(cx, cy) ||
        continent.terrainMatrix[cy]?.[cx] !== 'grass' ||
        (continent.heightmap[cy]?.[cx] ?? 0) !== 0
      ) {
        canPatch = false;
        break;
      }
    }
  }
  if (canPatch) {
    board.claim(gx, gy, 3, 2, 'tall_grass');
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 3; dx++) {
        if (tallGrassGrid[gy + dy]) tallGrassGrid[gy + dy]![gx + dx] = true;
      }
    }
    return;
  }
  if (
    board.getZone(mid.x, mid.y) === 'route_box' &&
    continent.terrainMatrix[mid.y]?.[mid.x] === 'grass' &&
    board.tryClaimProp(mid.x, mid.y, 1, 1, 0, 'flower', GRASS_ONLY_ALLOWED)
  ) {
    wildernessProps.push({
      type: 'flower',
      x: mid.x,
      y: mid.y,
      prefabFile: 'poke_flowers_red.png'
    });
  }
}

function healPrunedGateRoadGap(
  obs: ProgressionObstacle,
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  wildernessProps: WildernessPropPlacement[]
): void {
  const restoreCell = (rx: number, ry: number): void => {
    if (!pathGrid[ry]) return;
    pathGrid[ry][rx] = true;
    board.setOwner(rx, ry, 'road');
    for (let i = wildernessProps.length - 1; i >= 0; i--) {
      const pr = wildernessProps[i]!;
      if (pr.x === rx && pr.y === ry && (pr.type === 'fence_h' || pr.type === 'fence_v')) {
        wildernessProps.splice(i, 1);
      }
    }
  };

  if (pathGrid[obs.y - 1]?.[obs.x] && pathGrid[obs.y + 1]?.[obs.x]) {
    restoreCell(obs.x, obs.y);
    for (const dx of [-1, 1] as const) {
      if (pathGrid[obs.y - 1]?.[obs.x + dx] && pathGrid[obs.y + 1]?.[obs.x + dx]) {
        restoreCell(obs.x + dx, obs.y);
      }
    }
    return;
  }
  if (pathGrid[obs.y]?.[obs.x - 1] && pathGrid[obs.y]?.[obs.x + 1]) {
    restoreCell(obs.x, obs.y);
    for (const dy of [-1, 1] as const) {
      if (pathGrid[obs.y + dy]?.[obs.x - 1] && pathGrid[obs.y + dy]?.[obs.x + 1]) {
        restoreCell(obs.x, obs.y + dy);
      }
    }
    return;
  }
  board.setOwner(obs.x, obs.y, pathGrid[obs.y]?.[obs.x] ? 'road' : 'grass_open');
}

/**
 * Enforces both-end anchored ledges and naturally framed, hermetically sealed HM gates & off-road
 * shortcuts against the FINAL post-forest world state (zero artificial boulder flank walls).
 */
export function enforcePostForestLedgeAnchorsAndHmSeals(input: PostForestRouteHygieneInput): void {
  const {
    board,
    continent,
    bp,
    hmBlockedRouteIds,
    pois,
    pathGrid,
    bridgeGrid,
    tallGrassGrid,
    trees,
    ledges,
    progressionObstacles,
    wildernessProps
  } = input;
  const { terrainMatrix, heightmap } = continent;
  const { bldSet, treeTrunkSet, solidPropSet } = buildStaticCollisionSets(
    pois,
    trees,
    wildernessProps
  );

  const isAnchorSolid = (x: number, y: number): boolean => {
    const t = terrainMatrix[y]?.[x];
    if (t === 'water' || t === 'water_deep') return true;
    if ((heightmap[y]?.[x] ?? 0) > 0) return true;
    if (tallGrassGrid[y]?.[x]) return true;
    const k = `${x}_${y}`;
    return treeTrunkSet.has(k) || bldSet.has(k) || solidPropSet.has(k);
  };

  const tryAnchorEndpoint = (x: number, y: number): boolean => {
    if (isAnchorSolid(x, y)) return true;
    if (!board.inBounds(x, y) || pathGrid[y]?.[x] || terrainMatrix[y]?.[x] !== 'grass') {
      return false;
    }
    if (board.tryClaimProp(x, y, 1, 1, 0, 'prop', GRASS_ONLY_ALLOWED)) {
      wildernessProps.push({ type: 'boulder', x, y, prefabFile: MOSSY_ROCK_FILE });
      solidPropSet.add(`${x}_${y}`);
      return true;
    }
    return false;
  };

  // 1. Verify every jumpable ledge has both ends anchored; prune any unanchorable floating ledge
  const keptLedges: LedgeRun[] = [];
  for (const run of ledges) {
    const first = run.cells[0];
    const last = run.cells[run.cells.length - 1];
    if (!first || !last) continue;
    const leftOk = tryAnchorEndpoint(first.x - 1, first.y);
    const rightOk = tryAnchorEndpoint(last.x + 1, last.y);
    if (leftOk && rightOk) {
      keptLedges.push(run);
    } else {
      for (const c of run.cells) {
        if (board.getOwner(c.x, c.y) === 'ledge') {
          board.setOwner(c.x, c.y, 'grass_open');
        }
      }
      healPrunedLedgeClearing(run, board, continent, tallGrassGrid, wildernessProps);
    }
  }
  ledges.length = 0;
  ledges.push(...keptLedges);

  // 2. Hermetically plug any 1-tile wilderness forest cracks or coastal beach bypasses around gated wings
  //    BEFORE running the strict local bypass check so valid Pass 1 Metroidvania gates aren't prematurely pruned!
  if (bp && hmBlockedRouteIds && hmBlockedRouteIds.size > 0 && bridgeGrid) {
    sealMetroidvaniaWildernessBypasses({
      board,
      continent,
      bp,
      hmBlockedRouteIds,
      pois,
      pathGrid,
      bridgeGrid,
      trees,
      progressionObstacles,
      wildernessProps,
      bldSet,
      treeTrunkSet,
      solidPropSet
    });
  }

  // 2.5 Clear trees/props blocking HM gate mouths BEFORE verifying validMouth/hasLocalHmBypass
  pruneSignpostsBlockingHmGateMouths(
    progressionObstacles,
    board,
    continent,
    treeTrunkSet,
    bldSet,
    solidPropSet,
    wildernessProps,
    trees
  );
  treeTrunkSet.clear();
  for (const t of trees) {
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < t.width; dx++) {
        treeTrunkSet.add(`${t.x + dx}_${t.y + dy}`);
      }
    }
  }
  solidPropSet.clear();
  for (const p of wildernessProps) {
    if (p.type === 'fence_h' || p.type === 'fence_v' || p.type === 'boulder') {
      solidPropSet.add(`${p.x}_${p.y}`);
    }
  }

  // 3. Verify every HM obstacle against final trees/fences/cliffs/headlands (ZERO boulder-wall flanking!)
  const keptObstacles: ProgressionObstacle[] = [];
  for (const obs of progressionObstacles) {
    const isOffRoad = !pathGrid[obs.y]?.[obs.x];
    const hasNoBoulderWall = (obs.flankingProps?.length ?? 0) === 0;
    const wSolid = isStaticSolidForHm(
      obs.x - 1,
      obs.y,
      continent,
      treeTrunkSet,
      bldSet,
      solidPropSet
    );
    const eSolid = isStaticSolidForHm(
      obs.x + 1,
      obs.y,
      continent,
      treeTrunkSet,
      bldSet,
      solidPropSet
    );
    const nSolid = isStaticSolidForHm(
      obs.x,
      obs.y - 1,
      continent,
      treeTrunkSet,
      bldSet,
      solidPropSet
    );
    const sSolid = isStaticSolidForHm(
      obs.x,
      obs.y + 1,
      continent,
      treeTrunkSet,
      bldSet,
      solidPropSet
    );
    let isVertMouth = wSolid && eSolid && !nSolid && !sSolid;
    const isHorizMouth = nSolid && sSolid && !wSolid && !eSolid;
    let validMouth = isVertMouth || isHorizMouth;

    if (isOffRoad && hasNoBoulderWall && !validMouth && !nSolid && !sSolid && (wSolid || eSolid)) {
      const hmSetAll = new Set(progressionObstacles.map((o) => `${o.x}_${o.y}`));
      const safeBridgeGrid = bridgeGrid ?? [];
      const wOk =
        wSolid ||
        tryStampWildernessSealPine({
          bx: obs.x - 1,
          by: obs.y,
          board,
          continent,
          pathGrid,
          bridgeGrid: safeBridgeGrid,
          trees,
          treeTrunkSet,
          bldSet,
          solidPropSet,
          hmSet: hmSetAll
        });
      const eOk =
        eSolid ||
        tryStampWildernessSealPine({
          bx: obs.x + 1,
          by: obs.y,
          board,
          continent,
          pathGrid,
          bridgeGrid: safeBridgeGrid,
          trees,
          treeTrunkSet,
          bldSet,
          solidPropSet,
          hmSet: hmSetAll
        });
      if (wOk && eOk) {
        isVertMouth = true;
        validMouth = true;
      }
    }

    const sealed =
      isOffRoad &&
      hasNoBoulderWall &&
      validMouth &&
      !hasLocalHmBypass({
        obs,
        isVert: isVertMouth,
        continent,
        treeTrunkSet,
        bldSet,
        solidPropSet
      });

    if (sealed) {
      keptObstacles.push({ ...obs, flankingProps: [] });
    } else {
      healPrunedGateRoadGap(obs, board, pathGrid, wildernessProps);
    }
  }
  pruneSignpostsBlockingHmGateMouths(
    keptObstacles,
    board,
    continent,
    treeTrunkSet,
    bldSet,
    solidPropSet,
    wildernessProps,
    trees
  );
  progressionObstacles.length = 0;
  progressionObstacles.push(...keptObstacles);
  const safeBridgeGrid = bridgeGrid ?? [];
  const expectedGatedIds =
    bp && hmBlockedRouteIds
      ? collectExpectedGatedCityIds(bp, hmBlockedRouteIds)
      : new Set<string>();
  healSoftlockedMainlandCities({
    continent,
    pois,
    pathGrid,
    bridgeGrid: safeBridgeGrid,
    trees,
    wildernessProps,
    progressionObstacles,
    bldSet,
    expectedGatedIds
  });
  if (bp && hmBlockedRouteIds && hmBlockedRouteIds.size > 0 && progressionObstacles.length > 0) {
    treeTrunkSet.clear();
    for (const t of trees) {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx < t.width; dx++) {
          treeTrunkSet.add(`${t.x + dx}_${t.y + dy}`);
        }
      }
    }
    solidPropSet.clear();
    for (const p of wildernessProps) {
      if (p.type === 'fence_h' || p.type === 'fence_v' || p.type === 'boulder') {
        solidPropSet.add(`${p.x}_${p.y}`);
      }
    }
    sealMetroidvaniaWildernessBypasses({
      board,
      continent,
      bp,
      hmBlockedRouteIds,
      pois,
      pathGrid,
      bridgeGrid: safeBridgeGrid,
      trees,
      progressionObstacles,
      wildernessProps,
      bldSet,
      treeTrunkSet,
      solidPropSet
    });
  }
}

function healSoftlockedMainlandCities(opts: {
  readonly continent: ContinentMapResult;
  readonly pois: readonly POINode[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly trees: TreePlacement[];
  readonly wildernessProps: WildernessPropPlacement[];
  readonly progressionObstacles: readonly ProgressionObstacle[];
  readonly bldSet: ReadonlySet<string>;
  readonly expectedGatedIds: ReadonlySet<string>;
}): void {
  const {
    continent,
    pois,
    pathGrid,
    bridgeGrid,
    trees,
    wildernessProps,
    progressionObstacles,
    bldSet,
    expectedGatedIds
  } = opts;
  const starter = pois.find((p) => p.id === 'town_starter')?.urbanLayout?.internalStreets[0];
  if (!starter) return;
  const W = continent.width;
  const H = continent.height;
  const routeGateSet = buildRouteGateCellSet(pois);
  const hmSet = new Set(progressionObstacles.map((o) => `${o.x}_${o.y}`));

  const buildRemovableSets = (): {
    readonly treeSet: Set<string>;
    readonly propSet: Set<string>;
  } => {
    const treeSet = new Set<string>();
    for (const t of trees) {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx < t.width; dx++) {
          treeSet.add(`${t.x + dx}_${t.y + dy}`);
        }
      }
    }
    const propSet = new Set<string>();
    for (const pr of wildernessProps) {
      if (pr.type === 'fence_h' || pr.type === 'fence_v' || pr.type === 'boulder') {
        propSet.add(`${pr.x}_${pr.y}`);
      }
    }
    return { treeSet, propSet };
  };

  const mainland = pois.filter(
    (p) =>
      (p.type === 'town' ||
        p.type === 'city' ||
        p.type === 'metropolis' ||
        p.type === 'pokemon_league') &&
      !p.id.startsWith('town_surf_isle')
  );

  const MAX_SOFTLOCK_HEAL_PASSES = 8 as const;
  const OBSTRUCTION_OFFROAD_COST = 100 as const;
  const UNGATED_PREFER_HM_PENALTY = 10000 as const;
  const treeHitsKeys = (t: TreePlacement, keys: ReadonlySet<string>): boolean => {
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx < t.width; dx++) {
        if (keys.has(`${t.x + dx}_${t.y + dy}`)) return true;
      }
    }
    return false;
  };
  const totalStates = W * H * 2;
  for (let pass = 0; pass < MAX_SOFTLOCK_HEAL_PASSES; pass++) {
    const { treeSet, propSet } = buildRemovableSets();
    const dist = new Int32Array(totalStates).fill(-1);
    const parent = new Int32Array(totalStates).fill(-1);
    const startState = starter.y * W + starter.x;
    dist[startState] = 0;
    const q0: number[] = [startState];
    const q1: number[] = [];
    const q100: number[] = [];
    let h0 = 0;
    let h1 = 0;
    let h100 = 0;
    while (h0 < q0.length || h1 < q1.length || h100 < q100.length) {
      const state = h0 < q0.length ? q0[h0++]! : h1 < q1.length ? q1[h1++]! : q100[h100++]!;
      const curDist = dist[state]!;
      const passedHm = state >= W * H ? 1 : 0;
      const idx = passedHm ? state - W * H : state;
      const cx = idx % W;
      const cy = Math.floor(idx / W);
      for (const [dx, dy] of CARDINAL_DELTAS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
        const nIdx = ny * W + nx;
        const key = `${nx}_${ny}`;
        const canEnter =
          routeGateSet.has(key) ||
          hmSet.has(key) ||
          Boolean(bridgeGrid[ny]?.[nx]) ||
          (Boolean(continent.cells[ny]?.[nx]?.isWalkable) && !bldSet.has(key));
        if (!canEnter) continue;
        const nextPassedHm = passedHm || (hmSet.has(key) ? 1 : 0);
        const nState = nextPassedHm ? nIdx + W * H : nIdx;
        const isObstruction =
          !routeGateSet.has(key) && !hmSet.has(key) && (treeSet.has(key) || propSet.has(key));
        const cost = !isObstruction ? 0 : pathGrid[ny]?.[nx] ? 1 : OBSTRUCTION_OFFROAD_COST;
        const nextDist = curDist + cost;
        if (dist[nState] !== -1 && nextDist >= dist[nState]!) continue;
        dist[nState] = nextDist;
        parent[nState] = state;
        if (cost === 0) q0.push(nState);
        else if (cost === 1) q1.push(nState);
        else q100.push(nState);
      }
    }

    const bestTargetForCity = (
      c: POINode
    ): { readonly state: number; readonly cost: number } | null => {
      const preferHm = expectedGatedIds.has(c.id) && hmSet.size > 0;
      let bestState = -1;
      let bestCost = Infinity;
      for (const s of c.urbanLayout?.internalStreets ?? []) {
        const baseIdx = s.y * W + s.x;
        for (const ph of [1, 0] as const) {
          const st = ph ? baseIdx + W * H : baseIdx;
          const d = dist[st] ?? -1;
          if (d < 0) continue;
          const effective = d + (preferHm && ph === 0 ? UNGATED_PREFER_HM_PENALTY : 0);
          if (effective < bestCost) {
            bestCost = effective;
            bestState = st;
          }
        }
      }
      return bestState === -1 ? null : { state: bestState, cost: bestCost };
    };

    const blockedCity = mainland.find((c) => {
      const streets = c.urbanLayout?.internalStreets ?? [];
      return !streets.some((s) => {
        const baseIdx = s.y * W + s.x;
        return dist[baseIdx] === 0 || dist[baseIdx + W * H] === 0;
      });
    });
    if (!blockedCity) break;

    const target = bestTargetForCity(blockedCity);
    if (!target) break;

    const toClearKeys = new Set<string>();
    for (let cur = target.state; cur !== -1; cur = parent[cur]!) {
      const cellIdx = cur >= W * H ? cur - W * H : cur;
      const key = `${cellIdx % W}_${Math.floor(cellIdx / W)}`;
      if (treeSet.has(key) || propSet.has(key)) toClearKeys.add(key);
    }
    for (let i = trees.length - 1; i >= 0; i--) {
      if (treeHitsKeys(trees[i]!, toClearKeys)) trees.splice(i, 1);
    }
    for (let i = wildernessProps.length - 1; i >= 0; i--) {
      const pr = wildernessProps[i]!;
      if (
        (pr.type === 'fence_h' || pr.type === 'fence_v' || pr.type === 'boulder') &&
        toClearKeys.has(`${pr.x}_${pr.y}`)
      ) {
        wildernessProps.splice(i, 1);
      }
    }
  }
}

const HM_MOUTH_CLEAR_STEPS = 3 as const;

function pruneSignpostsBlockingHmGateMouths(
  keptObstacles: readonly ProgressionObstacle[],
  board: WorldOccupancyBoard,
  continent: ContinentMapResult,
  treeTrunkSet: ReadonlySet<string>,
  bldSet: ReadonlySet<string>,
  solidPropSet: ReadonlySet<string>,
  wildernessProps: WildernessPropPlacement[],
  trees: TreePlacement[]
): void {
  if (keptObstacles.length === 0) return;
  const blockedCoords = new Set<string>();
  for (const obs of keptObstacles) {
    const wSolid = isStaticSolidForHm(
      obs.x - 1,
      obs.y,
      continent,
      treeTrunkSet,
      bldSet,
      solidPropSet
    );
    const eSolid = isStaticSolidForHm(
      obs.x + 1,
      obs.y,
      continent,
      treeTrunkSet,
      bldSet,
      solidPropSet
    );
    const isVertMouth = wSolid && eSolid;
    const dirs: readonly (readonly [number, number])[] = isVertMouth
      ? [
          [0, -1],
          [0, 1]
        ]
      : [
          [-1, 0],
          [1, 0]
        ];
    for (const [dx, dy] of dirs) {
      for (let step = 1; step <= HM_MOUTH_CLEAR_STEPS; step++) {
        blockedCoords.add(`${obs.x + dx * step}_${obs.y + dy * step}`);
      }
    }
  }
  for (let i = wildernessProps.length - 1; i >= 0; i--) {
    const prop = wildernessProps[i]!;
    if (prop.type === 'flower' || prop.prefabFile.startsWith('poke_cycling_lane_')) continue;
    if (!blockedCoords.has(`${prop.x}_${prop.y}`)) continue;
    if (board.getOwner(prop.x, prop.y) === 'prop') {
      board.setOwner(prop.x, prop.y, 'grass_open');
    }
    wildernessProps.splice(i, 1);
  }
  for (let i = trees.length - 1; i >= 0; i--) {
    const t = trees[i]!;
    let hitsMouth = false;
    for (let dy = 0; dy <= 1 && !hitsMouth; dy++) {
      for (let dx = 0; dx < t.width; dx++) {
        if (blockedCoords.has(`${t.x + dx}_${t.y + dy}`)) {
          hitsMouth = true;
          break;
        }
      }
    }
    if (hitsMouth) trees.splice(i, 1);
  }
}
