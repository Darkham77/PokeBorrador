/**
 * test_aventura/logic/map/parcelRouteComposer.ts
 *
 * PROCEDURAL 7-PERSONALITY ROUTE & WINDING-PATH COMPOSER
 *
 * Transforms every even-aligned Route Parcel Box into a distinct, memorable Pokémon route
 * without repeating adjacent templates, strictly through WorldOccupancyBoard:
 *   1. 'classic_meadow'   — Gentle S-bend dirt trail, alternating tall grass, 1 jumpable ledge, flowers
 *   2. 'cascading_ledges' — 2-3 staggered 1-way jumpable ledges with guaranteed lateral bypass road
 *   3. 'forest_fork'      — Internal mini-grove of evergreen pines splitting main path & tall-grass shortcut
 *   4. 'river_crossing'   — Straight 2-tile wooden bridge over meandering stream + riverbank grass & rocks
 *   5. 'flower_gardens'   — Crisp short white-picket fence trims, flower beds & alternating wild grass
 *   6. 'mountain_pass'    — Winding highland trail flanked by mossy boulders & tall grass pockets
 *   7. 'coastal_breeze'   — Breezy open coastal corridor with tall grass clearings & seaside flowers
 */

import type { MacroBiome } from './macroBiomeSynthesizer.ts';
import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { RouteParcelBlueprint } from './parcelRegionLayouts.ts';
import { forEachOrthogonalWaypointStep, type GridWaypoint } from './parcelRngUtils.ts';
import {
  composeCoherentRouteFences,
  composeForestLabyrinthSegment,
  composeRouteLandscapeWoodlands,
  composeVariedTallGrassBelts,
  composeViridianForestTallGrassGlades,
  ensureRouteHasVariedTallGrass,
  fillRemainingRouteEmptyLawns
} from './parcelRouteLandArchetypes.ts';
import { composeParcelRouteSubzones } from './parcelRouteSubzones.ts';
import type { LedgeRun, LedgeTilePlacement } from './routeLedgeEngine.ts';
import type { WaterTerrainKind } from './waterAutotileEngine.ts';
import type {
  TallGrassPatch,
  TreePlacement,
  WildernessPropPlacement
} from './wildernessVegetationEngine.ts';

const EXCLUDED_ROUTE_TALL_GRASS_BIOMES: ReadonlySet<MacroBiome> = new Set<MacroBiome>([
  'arid_desert',
  'volcanic_plateau'
]);

function isTallGrassRectAllowedByBiome(
  biomeGrid: readonly (readonly MacroBiome[])[] | undefined,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  if (!biomeGrid) return true;
  for (let cy = ry; cy < ry + rh; cy++) {
    for (let cx = rx; cx < rx + rw; cx++) {
      const mb = biomeGrid[cy]?.[cx];
      if (mb && EXCLUDED_ROUTE_TALL_GRASS_BIOMES.has(mb)) {
        return false;
      }
    }
  }
  return true;
}

const ROUTE_DECOR_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>(['grass_open']);
const MOSSY_ROCK_FILES = [
  'poke_rock_boulder_mossy_1.png',
  'poke_rock_boulder_mossy_2.png'
] as const;

export interface RouteCompositionOutput {
  readonly internalTrees: readonly TreePlacement[];
}

function paintRoadBrush(
  board: WorldOccupancyBoard,
  pathGrid: boolean[][],
  bridgeGrid: boolean[][],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  cx: number,
  cy: number,
  silenceBridgeKeys?: Set<string>
): void {
  if (!board.inBounds(cx, cy)) return;
  const terr = terrainMatrix[cy]![cx]!;
  if (terr === 'water' || terr === 'water_deep') {
    board.setOwner(cx, cy, 'bridge');
    bridgeGrid[cy]![cx] = true;
    pathGrid[cy]![cx] = true;
    if (silenceBridgeKeys) {
      silenceBridgeKeys.add(`${cx}_${cy}`);
    }
    return;
  }
  if (terr === 'sand') {
    const curSand = board.getOwner(cx, cy);
    if (curSand === 'grass_open') {
      board.setOwner(cx, cy, 'beach');
    }
    return;
  }
  const cur = board.getOwner(cx, cy);
  if (
    cur === 'building' ||
    cur === 'fence' ||
    cur === 'prop' ||
    cur === 'forest_tree' ||
    cur === 'mountain_cliff' ||
    cur === 'mountain_stair'
  ) {
    return;
  }
  board.setOwner(cx, cy, 'road');
  pathGrid[cy]![cx] = true;
}

const ROUTE_DETOUR_MIN_SPAN = 14 as const;
const ROUTE_DETOUR_MIN_CROSS_WIDTH = 12 as const;
const MAX_ANCHORED_LEDGE_LEN = 9 as const;
const TALL_GRASS_WING_MIN_ROLL = 0.35 as const;
const TALL_GRASS_WING_MAX_ROLL = 0.85 as const;
const MOUNTAIN_PASS_ROCK_SKIP_PROB = 0.45 as const;
const POCKET_TREE_ROAD_SCAN_MIN = -2 as const;
const FLOWER_CLUSTER_SPAWN_PROB = 0.09 as const;

function hasAnyOwnerInRect(
  board: WorldOccupancyBoard,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  owner: OccupancyOwner
): boolean {
  for (let cy = minY; cy <= maxY; cy++) {
    for (let cx = minX; cx <= maxX; cx++) {
      if (board.getOwner(cx, cy) === owner) return true;
    }
  }
  return false;
}

function classifyPocketTreeRoadProximity(
  board: WorldOccupancyBoard,
  tx: number,
  ty: number
): { readonly onRoad: boolean; readonly nearRoad: boolean } {
  let nearRoad = false;
  let onRoad = false;
  for (let dy = POCKET_TREE_ROAD_SCAN_MIN; dy <= 3; dy++) {
    for (let dx = POCKET_TREE_ROAD_SCAN_MIN; dx <= 3; dx++) {
      if (board.getOwner(tx + dx, ty + dy) !== 'road') continue;
      if (dy >= -1 && dy <= 2 && dx >= -1 && dx <= 2) onRoad = true;
      else nearRoad = true;
    }
  }
  return { onRoad, nearRoad };
}

const ORGANIC_DETOUR_BLOCKED_OWNERS: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'building',
  'mountain_cliff',
  'mountain_stair',
  'ocean'
]);

function isBrushFootprintClear(board: WorldOccupancyBoard, cx: number, cy: number): boolean {
  return (
    !ORGANIC_DETOUR_BLOCKED_OWNERS.has(board.getOwner(cx, cy)) &&
    !ORGANIC_DETOUR_BLOCKED_OWNERS.has(board.getOwner(cx + 1, cy)) &&
    !ORGANIC_DETOUR_BLOCKED_OWNERS.has(board.getOwner(cx, cy + 1)) &&
    !ORGANIC_DETOUR_BLOCKED_OWNERS.has(board.getOwner(cx + 1, cy + 1))
  );
}

function isOrganicDetourClear(
  board: WorldOccupancyBoard,
  waypoints: readonly GridWaypoint[]
): boolean {
  return forEachOrthogonalWaypointStep(waypoints, (cx, cy) => isBrushFootprintClear(board, cx, cy));
}

/**
 * Adds a gentle, deterministic 2-tile S-bend inside long straight single-segment Route Boxes
 * (when safe and away from bridges/rivers/cliffs) so trails feel organic instead of ruler-straight.
 */
function buildOrganicRouteWaypoints(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  rng: () => number,
  skipOrganicBend = false
): readonly { readonly x: number; readonly y: number }[] {
  if (
    skipOrganicBend ||
    (spec.pathWaypoints.length !== 2 && spec.pathWaypoints.length !== 4) ||
    spec.segments.length !== 1 ||
    spec.riverChannel !== undefined ||
    spec.coastalBridge !== undefined
  ) {
    return spec.pathWaypoints;
  }

  const a = spec.pathWaypoints[0]!;
  const b = spec.pathWaypoints[spec.pathWaypoints.length - 1]!;
  const seg = spec.segments[0]!;
  const isVertical = Math.abs(b.y - a.y) >= Math.abs(b.x - a.x);

  // Vertical route (>= 14 tiles tall, >= 12 tiles wide) -> sweeping lateral S-curve or U-detour!
  if (
    isVertical &&
    Math.abs(b.y - a.y) >= ROUTE_DETOUR_MIN_SPAN &&
    seg.w >= ROUTE_DETOUR_MIN_CROSS_WIDTH
  ) {
    const swingMag = seg.w >= 18 ? (rng() > 0.4 ? 5 : 4) : 2;
    const rawDir = rng() > 0.5 ? swingMag : -swingMag;
    const candidateA = a.x + rawDir;
    const candidateB = a.x - rawDir;
    const shiftedX =
      candidateA >= seg.x + 3 && candidateA + 1 <= seg.x + seg.w - 4
        ? candidateA
        : candidateB >= seg.x + 3 && candidateB + 1 <= seg.x + seg.w - 4
          ? candidateB
          : a.x + (rng() > 0.5 ? 2 : -2);
    if (shiftedX >= seg.x + 2 && shiftedX + 1 <= seg.x + seg.w - 3) {
      const midY1 = Math.round(a.y + (b.y - a.y) * 0.28);
      const midY2 = Math.round(a.y + (b.y - a.y) * 0.72);
      const candidate = [
        a,
        { x: a.x, y: midY1 },
        { x: shiftedX, y: midY1 },
        { x: shiftedX, y: midY2 },
        { x: b.x, y: midY2 },
        b
      ];
      if (isOrganicDetourClear(board, candidate)) return candidate;
    }
  }

  // Horizontal route (>= 14 tiles wide, >= 12 tiles tall) -> sweeping vertical S-curve or U-detour!
  if (
    !isVertical &&
    Math.abs(b.x - a.x) >= ROUTE_DETOUR_MIN_SPAN &&
    seg.h >= ROUTE_DETOUR_MIN_CROSS_WIDTH
  ) {
    const swingMag = seg.h >= 16 ? 4 : 2;
    const rawDir = rng() > 0.5 ? swingMag : -swingMag;
    const candidateA = a.y + rawDir;
    const candidateB = a.y - rawDir;
    const shiftedY =
      candidateA >= seg.y + 3 && candidateA + 1 <= seg.y + seg.h - 4
        ? candidateA
        : candidateB >= seg.y + 3 && candidateB + 1 <= seg.y + seg.h - 4
          ? candidateB
          : a.y + (rng() > 0.5 ? 2 : -2);
    if (shiftedY >= seg.y + 2 && shiftedY + 1 <= seg.y + seg.h - 3) {
      const midX1 = Math.round(a.x + (b.x - a.x) * 0.28);
      const midX2 = Math.round(a.x + (b.x - a.x) * 0.72);
      const candidate = [
        a,
        { x: midX1, y: a.y },
        { x: midX1, y: shiftedY },
        { x: midX2, y: shiftedY },
        { x: midX2, y: b.y },
        b
      ];
      if (isOrganicDetourClear(board, candidate)) return candidate;
    }
  }

  // Step misaligned 2-waypoint city links at midpoint so trails exit/enter gateways orthogonally
  if (spec.pathWaypoints.length === 2 && a.x !== b.x && a.y !== b.y) {
    const midDogleg =
      !isVertical && Math.abs(b.x - a.x) >= 4
        ? (() => {
            const midX = Math.round((a.x + b.x) / 2);
            return [a, { x: midX, y: a.y }, { x: midX, y: b.y }, b];
          })()
        : isVertical && Math.abs(b.y - a.y) >= 4
          ? (() => {
              const midY = Math.round((a.y + b.y) / 2);
              return [a, { x: a.x, y: midY }, { x: b.x, y: midY }, b];
            })()
          : null;
    if (midDogleg && isOrganicDetourClear(board, midDogleg)) return midDogleg;
  }

  return spec.pathWaypoints;
}

function isDeckRectWaterOrBridge(
  board: WorldOccupancyBoard,
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  deck: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
): boolean {
  for (let dy = 0; dy < deck.h; dy++) {
    for (let dx = 0; dx < deck.w; dx++) {
      const cx = deck.x + dx;
      const cy = deck.y + dy;
      if (!board.inBounds(cx, cy)) return false;
      const terr = terrainMatrix[cy]?.[cx];
      const isWater = terr === 'water' || terr === 'water_deep';
      if (!isWater && !bridgeGrid[cy]?.[cx]) return false;
    }
  }
  return true;
}

function stampBridgeRestingDecks(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  pathGrid: boolean[][],
  bridgeGrid: boolean[][],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  trackSilence?: Set<string>
): void {
  const restingDecks = spec.coastalBridge?.restingDecks;
  if (!restingDecks || restingDecks.length === 0) return;
  for (const deck of restingDecks) {
    if (deck.w < 3 || deck.h < 3) continue;
    if (!isDeckRectWaterOrBridge(board, terrainMatrix, bridgeGrid, deck)) continue;
    for (let dy = 0; dy < deck.h; dy++) {
      for (let dx = 0; dx < deck.w; dx++) {
        const cx = deck.x + dx;
        const cy = deck.y + dy;
        board.setOwner(cx, cy, 'bridge');
        bridgeGrid[cy]![cx] = true;
        pathGrid[cy]![cx] = true;
        trackSilence?.add(`${cx}_${cy}`);
      }
    }
  }
}

/**
 * Stamps a 2-tile-wide dirt path (and wooden bridge over water) along route waypoints.
 */
export function stampParcelRoutePath(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  pathGrid: boolean[][],
  bridgeGrid: boolean[][],
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  rng: () => number,
  skipOrganicBend = false,
  silenceBridgeKeys?: Set<string>
): readonly { readonly x: number; readonly y: number }[] {
  const waypoints = buildOrganicRouteWaypoints(board, spec, rng, skipOrganicBend);
  const trackSilence =
    spec.coastalBridge?.bridgeStyle === 'silence_wood' ? silenceBridgeKeys : undefined;

  forEachOrthogonalWaypointStep(waypoints, (cx, cy) => {
    paintRoadBrush(board, pathGrid, bridgeGrid, terrainMatrix, cx, cy, trackSilence);
    paintRoadBrush(board, pathGrid, bridgeGrid, terrainMatrix, cx + 1, cy, trackSilence);
    paintRoadBrush(board, pathGrid, bridgeGrid, terrainMatrix, cx, cy + 1, trackSilence);
    paintRoadBrush(board, pathGrid, bridgeGrid, terrainMatrix, cx + 1, cy + 1, trackSilence);
  });

  const hasValidTerminalDeck = Boolean(
    spec.coastalBridge?.restingDecks?.some(
      (deck) =>
        deck.w >= 3 &&
        deck.h >= 3 &&
        isDeckRectWaterOrBridge(board, terrainMatrix, bridgeGrid, deck)
    )
  );
  const branchToStamp =
    spec.coastalBridge?.branchBridgeWaypoints && hasValidTerminalDeck
      ? spec.coastalBridge.branchBridgeWaypoints
      : !spec.coastalBridge?.branchBridgeWaypoints &&
          spec.branchWaypoints &&
          spec.branchWaypoints.length >= 2 &&
          isOrganicDetourClear(board, spec.branchWaypoints)
        ? spec.branchWaypoints
        : undefined;
  if (branchToStamp && branchToStamp.length >= 2) {
    forEachOrthogonalWaypointStep(branchToStamp, (cx, cy) => {
      paintRoadBrush(board, pathGrid, bridgeGrid, terrainMatrix, cx, cy, trackSilence);
      paintRoadBrush(board, pathGrid, bridgeGrid, terrainMatrix, cx + 1, cy, trackSilence);
      paintRoadBrush(board, pathGrid, bridgeGrid, terrainMatrix, cx, cy + 1, trackSilence);
      paintRoadBrush(board, pathGrid, bridgeGrid, terrainMatrix, cx + 1, cy + 1, trackSilence);
    });
  }

  // Stamp verified >= 3x3 Silence-Bridge resting decks over open water (zero 1-tile protrusions)
  stampBridgeRestingDecks(board, spec, pathGrid, bridgeGrid, terrainMatrix, trackSilence);

  return waypoints;
}

function willPerimeterForestSealCell(board: WorldOccupancyBoard, x: number, y: number): boolean {
  if (board.getZone(x, y) === 'city_box') return false;
  const owner = board.getOwner(x, y);
  if (
    owner === 'mountain_cliff' ||
    owner === 'forest_tree' ||
    owner === 'fence' ||
    owner === 'ocean' ||
    owner === 'tall_grass'
  ) {
    return true;
  }
  if (board.getZone(x, y) !== 'none' || owner !== 'grass_open') return false;
  // Pass 2 of fillWildernessWithEcologicalForest stamps 2x3 pines on even (tx, ty) where zone === 'none'
  const tx = x % 2 === 0 ? x : x - 1;
  for (const ty of [y % 2 === 0 ? y : y - 1, (y % 2 === 0 ? y : y - 1) - 2]) {
    if (tx < 2 || ty < 2 || tx + 2 > board.width - 2 || ty + 3 > board.height - 2) continue;
    if (y < ty || y >= ty + 3) continue;
    let allFree = true;
    for (let dy = 0; dy < 3 && allFree; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        if (
          board.getZone(tx + dx, ty + dy) !== 'none' ||
          board.getOwner(tx + dx, ty + dy) !== 'grass_open'
        ) {
          allFree = false;
          break;
        }
      }
    }
    if (allFree) return true;
  }
  return false;
}

function tryPlaceAnchoredLedgeBarrier(
  board: WorldOccupancyBoard,
  specId: string,
  seg: RectBox,
  ly: number,
  side: 'left' | 'right',
  ledges: LedgeRun[],
  tallGrassGrid: boolean[][],
  tallGrassPatches: TallGrassPatch[],
  wildernessProps: WildernessPropPlacement[],
  biomeGrid?: readonly (readonly MacroBiome[])[]
): boolean {
  // Scan from the route boundary inward until hitting the main road or any non-grass obstacle
  let spanStart: number;
  let spanEnd: number;
  if (side === 'left') {
    spanStart = seg.x;
    let x = seg.x;
    while (x < seg.x + seg.w && board.getOwner(x, ly) === 'grass_open') x++;
    spanEnd = x - 1;
  } else {
    spanEnd = seg.x + seg.w - 1;
    let x = spanEnd;
    while (x >= seg.x && board.getOwner(x, ly) === 'grass_open') x--;
    spanStart = x + 1;
  }

  const rawLen = spanEnd - spanStart + 1;
  if (rawLen < 4) return false;

  // Determine outer anchor (forest wall or explicit fence anchor) and inner anchor (tall-grass bypass strip!)
  const outerX = side === 'left' ? spanStart : spanEnd;
  const outerNeighborX = side === 'left' ? spanStart - 1 : spanEnd + 1;
  const hasNaturalOuterWall = willPerimeterForestSealCell(board, outerNeighborX, ly);

  // Reserve 2 tiles at the inner (road-facing) end for a tall-grass strip (authentic Route 1 design:
  // heading North forces walking by/through tall grass; heading South jumps the ledge to skip tall grass!)
  const innerGrassW = rawLen >= 6 ? 2 : 1;
  const outerPad = hasNaturalOuterWall ? 0 : 1;
  const ledgeStartX = side === 'left' ? spanStart + outerPad : spanStart + innerGrassW;
  const ledgeEndX = side === 'left' ? spanEnd - innerGrassW : spanEnd - outerPad;
  const ledgeLen = ledgeEndX - ledgeStartX + 1;
  if (ledgeLen < 3 || ledgeLen > MAX_ANCHORED_LEDGE_LEN) return false;

  // Verify open grass across the ledge landing corridor (ly-1..ly+1) and no nearby ledges
  if (!board.canClaimOpenGrass(ledgeStartX, ly - 1, ledgeLen, 3)) return false;
  for (let cy = ly - 2; cy <= ly + 2; cy++) {
    for (let cx = ledgeStartX - 1; cx <= ledgeEndX + 1; cx++) {
      if (board.getOwner(cx, cy) === 'ledge') return false;
    }
  }

  const innerAnchorX = side === 'left' ? ledgeEndX + 1 : spanStart;
  const canPlaceTallGrassAnchor = board.canClaimOpenGrass(innerAnchorX, ly - 1, innerGrassW, 3);
  if (!canPlaceTallGrassAnchor) return false;
  if (!hasNaturalOuterWall && !board.canClaimOpenGrass(outerX, ly, 1, 1)) return false;

  const allowTallGrassInner = isTallGrassRectAllowedByBiome(
    biomeGrid,
    innerAnchorX,
    ly - 1,
    innerGrassW,
    3
  );
  // Require BOTH ends to be anchorable before committing the ledge (Block 10D.4)
  if (!allowTallGrassInner && !board.canClaimOpenGrass(innerAnchorX, ly, 1, 1)) return false;

  // 1. Stamp the 1-way southbound jumpable ledge spanning wall-to-anchor cleanly
  if (!tryPlaceJumpableLedge(board, specId, ledgeStartX, ly, ledgeLen, ledges)) {
    return false;
  }

  // 2. Anchor the inner (road-facing) flank with a 3-row tall-grass strip or mossy boulder fallback
  if (allowTallGrassInner) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = 0; dx < innerGrassW; dx++) {
        const gx = innerAnchorX + dx;
        const gy = ly + dy;
        board.setOwner(gx, gy, 'tall_grass');
        tallGrassGrid[gy]![gx] = true;
      }
    }
    tallGrassPatches.push({ x: innerAnchorX, y: ly - 1, width: innerGrassW, height: 3 });
  } else if (board.tryClaimProp(innerAnchorX, ly, 1, 1, 0, 'prop', ROUTE_DECOR_ALLOWED)) {
    wildernessProps.push({
      type: 'boulder',
      x: innerAnchorX,
      y: ly,
      prefabFile: MOSSY_ROCK_FILES[0]
    });
  }

  // 3. If the outer edge opens onto beach/open space rather than forest, anchor it with a natural mossy boulder
  if (!hasNaturalOuterWall) {
    if (board.tryClaimProp(outerX, ly, 1, 1, 0, 'prop', ROUTE_DECOR_ALLOWED)) {
      wildernessProps.push({
        type: 'boulder',
        x: outerX,
        y: ly,
        prefabFile: MOSSY_ROCK_FILES[0]
      });
    }
  }

  return true;
}

function tryPlaceJumpableLedge(
  board: WorldOccupancyBoard,
  specId: string,
  lx: number,
  ly: number,
  ledgeLen: number,
  ledges: LedgeRun[]
): boolean {
  // Require flat open grass on the ledge row AND clear walkable grass above (y-1) and below (y+1)
  if (!board.canClaimOpenGrass(lx, ly - 1, ledgeLen, 3)) return false;
  if (
    board.getZone(lx, ly) !== 'route_box' ||
    board.getZone(lx + ledgeLen - 1, ly) !== 'route_box'
  ) {
    return false;
  }
  // Ensure every other ledge run is strictly >= 6 tiles Chebyshev distance away (Golden Rule 18)
  const ledgeExclusionRadius = 5 as const;
  for (let cy = ly - ledgeExclusionRadius; cy <= ly + ledgeExclusionRadius; cy++) {
    for (let cx = lx - ledgeExclusionRadius; cx <= lx + ledgeLen - 1 + ledgeExclusionRadius; cx++) {
      if (board.getOwner(cx, cy) === 'ledge') return false;
    }
  }

  board.claim(lx, ly, ledgeLen, 1, 'ledge');
  const tiles: LedgeTilePlacement[] = [];
  const cells: { readonly x: number; readonly y: number }[] = [];
  for (let i = 0; i < ledgeLen; i++) {
    const tx = lx + i;
    const tileFile =
      i === 0
        ? 'poke_ledge_left.png'
        : i === ledgeLen - 1
          ? 'poke_ledge_right.png'
          : 'poke_ledge_jump.png';
    tiles.push({ x: tx, y: ly, tileFile, facing: 'south' });
    cells.push({ x: tx, y: ly });
  }
  ledges.push({
    id: `ledge_${specId}_${lx}_${ly}`,
    facing: 'south',
    cells,
    tiles
  });
  return true;
}

function tryPlaceOrganicTallGrassCluster(
  board: WorldOccupancyBoard,
  px: number,
  py: number,
  baseW: number,
  baseH: number,
  tallGrassGrid: boolean[][],
  tallGrassPatches: TallGrassPatch[],
  rng: () => number,
  biomeGrid?: readonly (readonly MacroBiome[])[]
): boolean {
  if (!board.canClaimOpenGrass(px, py, baseW, baseH)) return false;
  if (!isTallGrassRectAllowedByBiome(biomeGrid, px, py, baseW, baseH)) return false;
  // Keep 1-tile clearance from ledges so landings stay clear
  for (let cy = py - 1; cy <= py + baseH; cy++) {
    for (let cx = px - 1; cx <= px + baseW; cx++) {
      if (board.getOwner(cx, cy) === 'ledge') return false;
    }
  }

  // Pick one of 4 organic FireRed tall-grass shapes (notched corner, stepped L-wing, offset notch, or meadow)
  const shapeRoll = rng();
  const skipCorner =
    shapeRoll < 0.35
      ? { x: px + baseW - 1, y: py }
      : shapeRoll < 0.65
        ? { x: px, y: py + baseH - 1 }
        : null;

  for (let dy = 0; dy < baseH; dy++) {
    for (let dx = 0; dx < baseW; dx++) {
      const cx = px + dx;
      const cy = py + dy;
      if (skipCorner && cx === skipCorner.x && cy === skipCorner.y) continue;
      board.setOwner(cx, cy, 'tall_grass');
      tallGrassGrid[cy]![cx] = true;
    }
  }

  // Optional 2x2 L-wing extension if adjacent open grass is free (breaks rectangular monotony!)
  if (shapeRoll >= TALL_GRASS_WING_MIN_ROLL && shapeRoll < TALL_GRASS_WING_MAX_ROLL) {
    const wingCandidates = [
      { wx: px + baseW, wy: py + Math.max(0, baseH - 2), ww: 2, wh: 2 },
      { wx: px + Math.max(0, baseW - 2), wy: py + baseH, ww: 2, wh: 2 },
      { wx: px - 2, wy: py, ww: 2, wh: 2 }
    ];
    for (const w of wingCandidates) {
      const fitsRoute =
        board.getZone(w.wx, w.wy) === 'route_box' &&
        board.getZone(w.wx + w.ww - 1, w.wy + w.wh - 1) === 'route_box' &&
        board.canClaimOpenGrass(w.wx, w.wy, w.ww, w.wh) &&
        isTallGrassRectAllowedByBiome(biomeGrid, w.wx, w.wy, w.ww, w.wh);
      if (!fitsRoute) continue;
      if (hasAnyOwnerInRect(board, w.wx - 1, w.wx + w.ww, w.wy - 1, w.wy + w.wh, 'ledge')) continue;
      board.claim(w.wx, w.wy, w.ww, w.wh, 'tall_grass');
      for (let dy = 0; dy < w.wh; dy++) {
        for (let dx = 0; dx < w.ww; dx++) {
          tallGrassGrid[w.wy + dy]![w.wx + dx] = true;
        }
      }
      break;
    }
  }

  tallGrassPatches.push({ x: px, y: py, width: baseW, height: baseH });
  return true;
}

function placeSecondaryAnchoredLedges(
  board: WorldOccupancyBoard,
  specId: string,
  seg: RectBox,
  innerMinY: number,
  innerMaxY: number,
  targetLedges: number,
  state: { ledgeCount: number },
  ledges: LedgeRun[],
  tallGrassGrid: boolean[][],
  tallGrassPatches: TallGrassPatch[],
  wildernessProps: WildernessPropPlacement[],
  biomeGrid?: readonly (readonly MacroBiome[])[]
): void {
  if (state.ledgeCount >= targetLedges || seg.w < 10 || seg.h < 10) return;
  const ledgeRowStep = 6 as const;
  for (
    let ly = innerMinY + 2;
    ly <= innerMaxY - 2 && state.ledgeCount < targetLedges;
    ly += ledgeRowStep
  ) {
    if (
      tryPlaceAnchoredLedgeBarrier(
        board,
        specId,
        seg,
        ly,
        'left',
        ledges,
        tallGrassGrid,
        tallGrassPatches,
        wildernessProps,
        biomeGrid
      ) ||
      tryPlaceAnchoredLedgeBarrier(
        board,
        specId,
        seg,
        ly,
        'right',
        ledges,
        tallGrassGrid,
        tallGrassPatches,
        wildernessProps,
        biomeGrid
      )
    ) {
      state.ledgeCount++;
    }
  }
}

const WIDE_ROUTE_MIN_AREA = 340 as const;
const WIDE_ROUTE_MOUNTAIN_ROCKS = 8 as const;
const COMPACT_ROUTE_MOUNTAIN_ROCKS = 5 as const;

function placeRouteBoulderOutcrops(
  board: WorldOccupancyBoard,
  innerMinX: number,
  innerMaxX: number,
  innerMinY: number,
  innerMaxY: number,
  maxRocks: number,
  wildernessProps: WildernessPropPlacement[],
  rng: () => number
): void {
  let placedRocks = 0;
  const placedRockKeys = new Set<string>();
  for (const [stepY, stepX, useSkip] of [
    [3, 4, true],
    [2, 3, false],
    [1, 1, false]
  ] as const) {
    for (let ry = innerMinY; ry <= innerMaxY && placedRocks < maxRocks; ry += stepY) {
      for (let rx = innerMinX; rx <= innerMaxX && placedRocks < maxRocks; rx += stepX) {
        if (useSkip && rng() > MOUNTAIN_PASS_ROCK_SKIP_PROB) continue;
        if (!board.canClaimOpenGrass(rx, ry, 1, 1)) continue;
        if (hasAnyOwnerInRect(board, rx - 2, rx + 2, ry - 2, ry + 2, 'mountain_stair')) continue;
        const adjacentRock =
          placedRockKeys.has(`${rx - 1}_${ry}`) ||
          placedRockKeys.has(`${rx + 1}_${ry}`) ||
          placedRockKeys.has(`${rx}_${ry - 1}`) ||
          placedRockKeys.has(`${rx}_${ry + 1}`);
        if (adjacentRock) continue;
        const touchesRoad =
          board.getOwner(rx - 1, ry) === 'road' ||
          board.getOwner(rx + 1, ry) === 'road' ||
          board.getOwner(rx, ry - 1) === 'road' ||
          board.getOwner(rx, ry + 1) === 'road';
        if (touchesRoad) continue;
        if (board.tryClaimProp(rx, ry, 1, 1, 0, 'prop', ROUTE_DECOR_ALLOWED)) {
          wildernessProps.push({
            type: 'boulder',
            x: rx,
            y: ry,
            prefabFile: MOSSY_ROCK_FILES[placedRocks % MOSSY_ROCK_FILES.length]!
          });
          placedRockKeys.add(`${rx}_${ry}`);
          placedRocks++;
        }
      }
    }
  }
}

function decorateSegmentByPersonality(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  seg: RectBox,
  tallGrassGrid: boolean[][],
  tallGrassPatches: TallGrassPatch[],
  wildernessProps: WildernessPropPlacement[],
  ledges: LedgeRun[],
  internalTrees: TreePlacement[],
  rng: () => number,
  state: { placedSign: boolean; ledgeCount: number; placedGarden: boolean },
  biomeGrid?: readonly (readonly MacroBiome[])[]
): void {
  const innerMinX = seg.x + 1;
  const innerMaxX = seg.x + seg.w - 2;
  const innerMinY = seg.y + 1;
  const innerMaxY = seg.y + seg.h - 2;
  const isWideRoute = (seg.w >= 18 && seg.h >= 18) || seg.w * seg.h >= WIDE_ROUTE_MIN_AREA;
  const clusterPlacer = (
    b: WorldOccupancyBoard,
    px: number,
    py: number,
    bw: number,
    bh: number,
    tg: boolean[][],
    tp: TallGrassPatch[],
    rFn: () => number
  ): boolean => tryPlaceOrganicTallGrassCluster(b, px, py, bw, bh, tg, tp, rFn, biomeGrid);

  // 1. Personality-Specific Feature Pass
  if (spec.personality === 'cascading_ledges') {
    // Authentic Route 1 / Route 3 wall-to-anchor 1-way ledges flanking the road with tall-grass bypass strips!
    const maxLedges = isWideRoute ? 5 : 3;
    const cascadeRowStep = 5 as const;
    let sideToggle = 0;
    for (
      let ly = innerMinY + 2;
      ly <= innerMaxY - 2 && state.ledgeCount < maxLedges;
      ly += cascadeRowStep
    ) {
      const firstSide: 'left' | 'right' = sideToggle % 2 === 0 ? 'left' : 'right';
      const secondSide: 'left' | 'right' = firstSide === 'left' ? 'right' : 'left';
      if (
        tryPlaceAnchoredLedgeBarrier(
          board,
          spec.id,
          seg,
          ly,
          firstSide,
          ledges,
          tallGrassGrid,
          tallGrassPatches,
          wildernessProps,
          biomeGrid
        ) ||
        tryPlaceAnchoredLedgeBarrier(
          board,
          spec.id,
          seg,
          ly,
          secondSide,
          ledges,
          tallGrassGrid,
          tallGrassPatches,
          wildernessProps,
          biomeGrid
        )
      ) {
        state.ledgeCount++;
        sideToggle++;
      }
    }
  } else if (spec.personality === 'classic_meadow' || spec.personality === 'coastal_breeze') {
    const targetLedges =
      spec.personality === 'classic_meadow' ? (isWideRoute ? 3 : 1) : isWideRoute ? 2 : 1;
    placeSecondaryAnchoredLedges(
      board,
      spec.id,
      seg,
      innerMinY,
      innerMaxY,
      targetLedges,
      state,
      ledges,
      tallGrassGrid,
      tallGrassPatches,
      wildernessProps,
      biomeGrid
    );
    if (isWideRoute) {
      placeRouteBoulderOutcrops(
        board,
        innerMinX,
        innerMaxX,
        innerMinY,
        innerMaxY,
        spec.personality === 'coastal_breeze' ? 5 : 4,
        wildernessProps,
        rng
      );
    }
  } else if (spec.personality === 'forest_fork') {
    composeViridianForestTallGrassGlades({
      board,
      seg,
      tallGrassGrid,
      tallGrassPatches,
      rng,
      tryPlaceCluster: clusterPlacer
    });
    composeForestLabyrinthSegment(board, spec, seg, internalTrees, rng);
  } else if (spec.personality === 'flower_gardens') {
    const fenceTheme = spec.genome?.fenceTheme ?? 'white_picket';
    if (
      composeCoherentRouteFences(board, fenceTheme, seg, wildernessProps, rng, {
        allowGarden: !state.placedGarden,
        personality: spec.personality
      })
    ) {
      state.placedGarden = true;
    }
    if (isWideRoute) {
      placeSecondaryAnchoredLedges(
        board,
        spec.id,
        seg,
        innerMinY,
        innerMaxY,
        2,
        state,
        ledges,
        tallGrassGrid,
        tallGrassPatches,
        wildernessProps,
        biomeGrid
      );
      placeRouteBoulderOutcrops(
        board,
        innerMinX,
        innerMaxX,
        innerMinY,
        innerMaxY,
        4,
        wildernessProps,
        rng
      );
    }
  } else if (spec.personality === 'mountain_pass' || spec.personality === 'river_crossing') {
    // Place authentic FireRed mossy boulders along mountain/river edges (never blocking paths!)
    const isLargeRoute = spec.segments.reduce((acc, s) => acc + s.w * s.h, 0) >= 480;
    const largeRouteMinRocks = 10 as const;
    placeRouteBoulderOutcrops(
      board,
      isLargeRoute ? seg.x + 1 : innerMinX,
      isLargeRoute ? seg.x + seg.w - 2 : innerMaxX,
      isLargeRoute ? seg.y + 1 : innerMinY,
      isLargeRoute ? seg.y + seg.h - 2 : innerMaxY,
      isLargeRoute
        ? largeRouteMinRocks
        : isWideRoute
          ? WIDE_ROUTE_MOUNTAIN_ROCKS
          : COMPACT_ROUTE_MOUNTAIN_ROCKS,
      wildernessProps,
      rng
    );
    if (spec.personality === 'mountain_pass') {
      placeSecondaryAnchoredLedges(
        board,
        spec.id,
        seg,
        innerMinY,
        innerMaxY,
        isWideRoute ? 3 : 1,
        state,
        ledges,
        tallGrassGrid,
        tallGrassPatches,
        wildernessProps,
        biomeGrid
      );
    }
  }

  if (
    spec.personality === 'classic_meadow' &&
    spec.genome?.fenceTheme &&
    spec.genome.fenceTheme !== 'none'
  ) {
    if (
      composeCoherentRouteFences(board, spec.genome.fenceTheme, seg, wildernessProps, rng, {
        allowGarden: !state.placedGarden,
        personality: spec.personality
      })
    ) {
      state.placedGarden = true;
    }
  }

  // 1b. Organic woodland border encroachment & curve-pocket tree groves on wide non-forest routes
  //     so wide corridors feel sculpted and intimate instead of barren empty grass lawns!
  composeRouteLandscapeWoodlands(board, spec, seg, internalTrees, rng);

  if (
    isWideRoute &&
    spec.personality !== 'forest_fork' &&
    spec.personality !== 'coastal_breeze' &&
    spec.riverChannel === undefined
  ) {
    let pocketTrees = 0;
    const maxPocketTrees = 4 as const;
    for (let ty = innerMinY + 3; ty <= innerMaxY - 3 && pocketTrees < maxPocketTrees; ty += 5) {
      for (let tx = innerMinX + 2; tx <= innerMaxX - 3 && pocketTrees < maxPocketTrees; tx += 5) {
        const { onRoad, nearRoad } = classifyPocketTreeRoadProximity(board, tx, ty);
        if (onRoad || !nearRoad) continue;
        if (board.tryClaimInternalTree(tx, ty, 2, 3)) {
          internalTrees.push({
            x: tx,
            y: ty,
            width: 2,
            height: 3,
            prefabFile: 'poke_tree_pine_small.png'
          });
          pocketTrees++;
        }
      }
    }
  }

  // 2. Biome-authentic staggered tall grass belts & clearings
  composeVariedTallGrassBelts({
    board,
    spec,
    seg,
    tallGrassGrid,
    tallGrassPatches,
    rng,
    tryPlaceCluster: clusterPlacer
  });

  // 2a. Guarantee varied tall-grass pockets on every substantial land route & Viridian Forest
  ensureRouteHasVariedTallGrass({
    board,
    spec,
    seg,
    tallGrassGrid,
    tallGrassPatches,
    rng,
    tryPlaceCluster: clusterPlacer
  });

  // 2b. Final anti-barren-lawn pass: eliminates remaining >= 7x7 empty grass voids cleanly
  fillRemainingRouteEmptyLawns({
    board,
    spec,
    seg,
    tallGrassGrid,
    tallGrassPatches,
    internalTrees,
    wildernessProps,
    rng,
    tryPlaceCluster: clusterPlacer
  });

  // 3. Clean Wooden Route Signpost + Delicate Flower Accents
  let placedFlowers = 0;
  const maxFlowers = spec.personality === 'flower_gardens' ? 6 : 3;
  for (let cy = innerMinY; cy <= innerMaxY; cy++) {
    for (let cx = innerMinX; cx <= innerMaxX; cx++) {
      if (board.getOwner(cx, cy) !== 'grass_open') continue;
      const isPassableTile = (tx: number, ty: number): boolean => {
        const ow = board.getOwner(tx, ty);
        return ow === 'road' || ow === 'bridge' || ow === 'doorstep';
      };
      const pinchesNorthSouthPassage = isPassableTile(cx, cy - 1) && isPassableTile(cx, cy + 1);
      const pinchesWestEastPassage = isPassableTile(cx - 1, cy) && isPassableTile(cx + 1, cy);
      if (pinchesNorthSouthPassage || pinchesWestEastPassage) continue;

      const touchesRoad =
        board.getOwner(cx - 1, cy) === 'road' ||
        board.getOwner(cx + 1, cy) === 'road' ||
        board.getOwner(cx, cy - 1) === 'road' ||
        board.getOwner(cx, cy + 1) === 'road';

      const nOpen = board.getOwner(cx, cy - 1) === 'grass_open';
      const sOpen = board.getOwner(cx, cy + 1) === 'grass_open';
      const wOpen = board.getOwner(cx - 1, cy) === 'grass_open';
      const eOpen = board.getOwner(cx + 1, cy) === 'grass_open';
      const blocksSingleTileChoke =
        (isPassableTile(cx, cy + 1) && !wOpen && !eOpen) ||
        (isPassableTile(cx, cy - 1) && !wOpen && !eOpen) ||
        (isPassableTile(cx + 1, cy) && !nOpen && !sOpen) ||
        (isPassableTile(cx - 1, cy) && !nOpen && !sOpen);

      const isBlockedFlank = (tx: number, ty: number): boolean =>
        !isPassableTile(tx, ty) && board.getOwner(tx, ty) !== 'grass_open';
      const touchesPinchedCorridor =
        (isPassableTile(cx, cy + 1) &&
          isBlockedFlank(cx - 1, cy + 1) &&
          isBlockedFlank(cx + 1, cy + 1)) ||
        (isPassableTile(cx, cy - 1) &&
          isBlockedFlank(cx - 1, cy - 1) &&
          isBlockedFlank(cx + 1, cy - 1)) ||
        (isPassableTile(cx + 1, cy) &&
          isBlockedFlank(cx + 1, cy - 1) &&
          isBlockedFlank(cx + 1, cy + 1)) ||
        (isPassableTile(cx - 1, cy) &&
          isBlockedFlank(cx - 1, cy - 1) &&
          isBlockedFlank(cx - 1, cy + 1));

      if (
        !state.placedSign &&
        touchesRoad &&
        !blocksSingleTileChoke &&
        !touchesPinchedCorridor &&
        board.tryClaimProp(cx, cy, 1, 1, 0, 'prop', ROUTE_DECOR_ALLOWED)
      ) {
        wildernessProps.push({
          type: 'signpost',
          x: cx,
          y: cy,
          prefabFile:
            spec.routeNumber % 2 === 0 ? 'poke_trainer_tips_sign.png' : 'poke_signpost_wood.png'
        });
        state.placedSign = true;
        continue;
      }

      if (
        !touchesRoad &&
        placedFlowers < maxFlowers &&
        rng() < FLOWER_CLUSTER_SPAWN_PROB &&
        board.canClaimOpenGrass(cx, cy, 2, 1) &&
        board.tryClaimProp(cx, cy, 2, 1, 0, 'flower', ROUTE_DECOR_ALLOWED)
      ) {
        const sx = cx + 1;
        const adjTallGrass =
          (tallGrassGrid[cy - 1]?.[sx] ? 1 : 0) +
          (tallGrassGrid[cy + 1]?.[sx] ? 1 : 0) +
          (tallGrassGrid[cy]?.[sx - 1] ? 1 : 0) +
          (tallGrassGrid[cy]?.[sx + 1] ? 1 : 0);
        const pairSapling = adjTallGrass < 2 && rng() < 0.25;
        wildernessProps.push({ type: 'flower', x: cx, y: cy, prefabFile: 'poke_flowers_red.png' });
        wildernessProps.push({
          type: pairSapling ? 'bush' : 'flower',
          x: sx,
          y: cy,
          prefabFile: pairSapling ? 'poke_tree_sapling.png' : 'poke_flowers_red.png'
        });
        placedFlowers++;
      }
    }
  }
}

/**
 * Decorates all segments of a Route Parcel Box according to its procedural personality.
 */
export function composeParcelRoute(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  tallGrassGrid: boolean[][],
  tallGrassPatches: TallGrassPatch[],
  wildernessProps: WildernessPropPlacement[],
  ledges: LedgeRun[],
  rng: () => number,
  hasExistingSignpost = false,
  biomeGrid?: readonly (readonly MacroBiome[])[]
): RouteCompositionOutput {
  const internalTrees: TreePlacement[] = [];
  const state = {
    placedSign: hasExistingSignpost || spec.fromId === spec.toId,
    ledgeCount: 0,
    placedGarden: false
  };

  composeParcelRouteSubzones(board, spec, wildernessProps, rng, state);

  for (const seg of spec.segments) {
    decorateSegmentByPersonality(
      board,
      spec,
      seg,
      tallGrassGrid,
      tallGrassPatches,
      wildernessProps,
      ledges,
      internalTrees,
      rng,
      state,
      biomeGrid
    );
  }

  return { internalTrees };
}
