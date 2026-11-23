/**
 * test_aventura/logic/map/parcelRouteSubzones.ts
 *
 * ICONIC KANTO ROUTE SUB-ZONE COMPOSER
 *
 * Enriches specific Parcel Route personalities with recognizable FireRed landmarks
 * strictly via WorldOccupancyBoard non-overlap claims:
 *   1. Viridian-style Forest Labyrinth ribs (`forest_fork` wide segments)
 *   2. Cycling Road / Silence-Bridge approach signposts (`coastalBridge` routes)
 *   3. Alpine Mountain Pass cliff lookout accents (`mountain_pass` segments)
 */

import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { RouteParcelBlueprint } from './parcelRegionLayouts.ts';
import type { TreePlacement, WildernessPropPlacement } from './wildernessVegetationEngine.ts';

const SUBZONE_TUNING = {
  forestMinW: 14,
  forestMinH: 12,
  forestMargin: 3,
  forestMaxRibTrees: 4,
  forestRibStepX: 5,
  forestRibStepY: 4,
  forestRibSkipProb: 0.25,
  pineW: 2,
  pineH: 3,
  bridgeSignScanRadius: 4,
  alpineMinW: 10,
  alpineMinH: 10,
  alpineMargin: 2
} as const;

const PINE_TREE_FILE = 'poke_tree_pine_small.png' as const;
const WOOD_SIGN_SMALL_FILE = 'poke_signpost_wood_small.png' as const;
const MOSSY_LOOKOUT_ROCK_FILES = [
  'poke_rock_boulder_mossy_1.png',
  'poke_rock_boulder_mossy_2.png'
] as const;

const SUBZONE_PROP_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>(['grass_open']);
const CARDINAL_DELTAS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0]
] as const;

function touchesOwnerCardinal(
  board: WorldOccupancyBoard,
  x: number,
  y: number,
  target: OccupancyOwner
): boolean {
  for (const [dx, dy] of CARDINAL_DELTAS) {
    if (board.getOwner(x + dx, y + dy) === target) return true;
  }
  return false;
}

function isClearOfRoadAroundPine(board: WorldOccupancyBoard, tx: number, ty: number): boolean {
  for (let dy = -1; dy <= SUBZONE_TUNING.pineH; dy++) {
    for (let dx = -1; dx <= SUBZONE_TUNING.pineW; dx++) {
      const owner = board.getOwner(tx + dx, ty + dy);
      if (owner === 'road' || owner === 'doorstep' || owner === 'bridge') return false;
    }
  }
  return true;
}

/**
 * Adds staggered Viridian-style internal pine ribs and a wooden trail marker
 * inside wide `forest_fork` segments without ever blocking the stamped main road.
 */
function composeViridianForestLabyrinth(
  board: WorldOccupancyBoard,
  seg: RectBox,
  wildernessProps: WildernessPropPlacement[],
  internalTrees: TreePlacement[],
  rng: () => number
): void {
  if (seg.w < SUBZONE_TUNING.forestMinW || seg.h < SUBZONE_TUNING.forestMinH) return;

  const minX = seg.x + SUBZONE_TUNING.forestMargin;
  const maxX = seg.x + seg.w - SUBZONE_TUNING.forestMargin - SUBZONE_TUNING.pineW;
  const minY = seg.y + SUBZONE_TUNING.forestMargin;
  const maxY = seg.y + seg.h - SUBZONE_TUNING.forestMargin - SUBZONE_TUNING.pineH;

  let placedRibs = 0;
  let rowIndex = 0;
  for (
    let ty = minY;
    ty <= maxY && placedRibs < SUBZONE_TUNING.forestMaxRibTrees;
    ty += SUBZONE_TUNING.forestRibStepY
  ) {
    const staggerX = rowIndex % 2 === 1 ? 2 : 0;
    for (
      let tx = minX + staggerX;
      tx <= maxX && placedRibs < SUBZONE_TUNING.forestMaxRibTrees;
      tx += SUBZONE_TUNING.forestRibStepX
    ) {
      if (!isClearOfRoadAroundPine(board, tx, ty)) continue;
      if (rng() < SUBZONE_TUNING.forestRibSkipProb) continue;
      if (board.tryClaimInternalTree(tx, ty, SUBZONE_TUNING.pineW, SUBZONE_TUNING.pineH)) {
        internalTrees.push({
          x: tx,
          y: ty,
          width: SUBZONE_TUNING.pineW,
          height: SUBZONE_TUNING.pineH,
          prefabFile: PINE_TREE_FILE
        });
        placedRibs++;
      }
    }
    rowIndex++;
  }

  for (let cy = seg.y + 2; cy < seg.y + seg.h - 2; cy++) {
    for (let cx = seg.x + 2; cx < seg.x + seg.w - 2; cx++) {
      if (board.getOwner(cx, cy) !== 'grass_open') continue;
      if (!touchesOwnerCardinal(board, cx, cy, 'road')) continue;
      if (board.tryClaimProp(cx, cy, 1, 1, 0, 'prop', SUBZONE_PROP_ALLOWED)) {
        wildernessProps.push({
          type: 'signpost',
          x: cx,
          y: cy,
          prefabFile: WOOD_SIGN_SMALL_FILE
        });
        return;
      }
    }
  }
}

/**
 * Stamps 1 off-road small wooden signpost at the land approach of a Silence Bridge crossing.
 */
function dressCyclingRoadBridgeheads(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  wildernessProps: WildernessPropPlacement[]
): void {
  if (!spec.coastalBridge) return;
  const radius = SUBZONE_TUNING.bridgeSignScanRadius;

  for (const wp of spec.pathWaypoints) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const cx = wp.x + dx;
        const cy = wp.y + dy;
        if (board.getOwner(cx, cy) !== 'grass_open') continue;
        if (!touchesOwnerCardinal(board, cx, cy, 'road')) continue;
        if (!touchesOwnerCardinal(board, cx, cy, 'bridge')) continue;
        if (board.tryClaimProp(cx, cy, 1, 1, 0, 'prop', SUBZONE_PROP_ALLOWED)) {
          wildernessProps.push({
            type: 'signpost',
            x: cx,
            y: cy,
            prefabFile: WOOD_SIGN_SMALL_FILE
          });
          return;
        }
      }
    }
  }
}

/**
 * Dresses wide `mountain_pass` segments with a scenic boulder + wooden trail signpost overlook.
 */
function dressAlpineCliffLookout(
  board: WorldOccupancyBoard,
  seg: RectBox,
  wildernessProps: WildernessPropPlacement[],
  rng: () => number
): void {
  if (seg.w < SUBZONE_TUNING.alpineMinW || seg.h < SUBZONE_TUNING.alpineMinH) return;

  const minX = seg.x + SUBZONE_TUNING.alpineMargin;
  const maxX = seg.x + seg.w - SUBZONE_TUNING.alpineMargin - 2;
  const minY = seg.y + SUBZONE_TUNING.alpineMargin;
  const maxY = seg.y + seg.h - SUBZONE_TUNING.alpineMargin - 1;

  for (let cy = minY; cy <= maxY; cy++) {
    for (let cx = minX; cx <= maxX; cx++) {
      if (board.getOwner(cx, cy) !== 'grass_open') continue;
      if (board.getOwner(cx + 1, cy) !== 'grass_open') continue;
      if (!touchesOwnerCardinal(board, cx, cy, 'road')) continue;
      if (!board.tryClaimProp(cx, cy, 2, 1, 0, 'prop', SUBZONE_PROP_ALLOWED)) continue;

      const rockFile = MOSSY_LOOKOUT_ROCK_FILES[rng() > 0.5 ? 1 : 0];
      wildernessProps.push({
        type: 'signpost',
        x: cx,
        y: cy,
        prefabFile: WOOD_SIGN_SMALL_FILE
      });
      wildernessProps.push({
        type: 'boulder',
        x: cx + 1,
        y: cy,
        prefabFile: rockFile
      });
      return;
    }
  }
}

/**
 * Composes iconic Kanto sub-zones for a Route Parcel Box prior to tall-grass scatter.
 */
export function composeParcelRouteSubzones(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  wildernessProps: WildernessPropPlacement[],
  internalTrees: TreePlacement[],
  rng: () => number
): void {
  if (spec.coastalBridge) {
    dressCyclingRoadBridgeheads(board, spec, wildernessProps);
  }

  for (const seg of spec.segments) {
    if (spec.personality === 'forest_fork') {
      composeViridianForestLabyrinth(board, seg, wildernessProps, internalTrees, rng);
    } else if (spec.personality === 'mountain_pass') {
      dressAlpineCliffLookout(board, seg, wildernessProps, rng);
    }
  }
}
