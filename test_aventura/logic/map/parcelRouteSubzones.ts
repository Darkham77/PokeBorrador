/**
 * test_aventura/logic/map/parcelRouteSubzones.ts
 *
 * ICONIC KANTO ROUTE SUB-ZONE COMPOSER
 *
 * Enriches Parcel Routes with bridgehead markers and alpine lookouts strictly
 * via WorldOccupancyBoard while respecting a single-signpost-per-route budget.
 */

import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { RouteParcelBlueprint } from './parcelRegionLayouts.ts';
import type { WildernessPropPlacement } from './wildernessVegetationEngine.ts';

const SUBZONE_TUNING = {
  bridgeSignScanRadius: 4,
  alpineMinW: 10,
  alpineMinH: 10,
  alpineMargin: 2
} as const;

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

const STAIR_CLEAR_RADIUS = 2;

function isNearMountainStair(board: WorldOccupancyBoard, x: number, y: number): boolean {
  for (let dy = -STAIR_CLEAR_RADIUS; dy <= STAIR_CLEAR_RADIUS; dy++) {
    for (let dx = -STAIR_CLEAR_RADIUS; dx <= STAIR_CLEAR_RADIUS; dx++) {
      if (board.getOwner(x + dx, y + dy) === 'mountain_stair') return true;
    }
  }
  return false;
}

/**
 * Stamps 1 off-road small wooden signpost at the land approach of a Silence Bridge crossing.
 */
function dressCyclingRoadBridgeheads(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  wildernessProps: WildernessPropPlacement[],
  state: { placedSign: boolean }
): void {
  if (!spec.coastalBridge || state.placedSign) return;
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
          state.placedSign = true;
          return;
        }
      }
    }
  }
}

/**
 * Dresses wide `mountain_pass` segments with a scenic boulder (+ optional single route signpost) overlook.
 */
function dressAlpineCliffLookout(
  board: WorldOccupancyBoard,
  seg: RectBox,
  wildernessProps: WildernessPropPlacement[],
  rng: () => number,
  state: { placedSign: boolean }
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
      if (isNearMountainStair(board, cx, cy)) continue;

      if (!state.placedSign) {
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
        state.placedSign = true;
        return;
      }

      if (board.tryClaimProp(cx + 1, cy, 1, 1, 0, 'prop', SUBZONE_PROP_ALLOWED)) {
        const rockFile = MOSSY_LOOKOUT_ROCK_FILES[rng() > 0.5 ? 1 : 0];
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
}

/**
 * Composes iconic Kanto sub-zones for a Route Parcel Box prior to tall-grass scatter.
 */
export function composeParcelRouteSubzones(
  board: WorldOccupancyBoard,
  spec: RouteParcelBlueprint,
  wildernessProps: WildernessPropPlacement[],
  rng: () => number,
  state: { placedSign: boolean }
): void {
  if (spec.coastalBridge) {
    dressCyclingRoadBridgeheads(board, spec, wildernessProps, state);
  }

  for (const seg of spec.segments) {
    if (spec.personality === 'mountain_pass') {
      dressAlpineCliffLookout(board, seg, wildernessProps, rng, state);
    }
  }
}
