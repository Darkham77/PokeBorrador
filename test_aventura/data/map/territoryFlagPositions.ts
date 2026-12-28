/**
 * test_aventura/data/map/territoryFlagPositions.ts
 *
 * Single source of truth for Kanto territory flagpole world positions.
 * Coordinates are in official 410x400 Kanto map tiles (pole bottom-center pivot),
 * scaled uniformly by tile pixel size in both the game canvas (32px/tile) and
 * the `KantoBoxesFlagsEditorView` sandbox editor (16px/tile).
 */

import type { DisplayText } from '@francogp/auditor';

export interface TerritoryFlagWorldPosition {
  readonly tileX: number;
  readonly tileY: number;
}

export const FLAG_WORLD_OFFSET_DEFAULT = { dx: -76, dy: 18 } as const;

export const TERRITORY_FLAG_WORLD_POS_BY_ROUTE: Partial<
  Record<DisplayText, TerritoryFlagWorldPosition>
> = {
  route1: { tileX: 63.33, tileY: 242.18 },
  route2: { tileX: 72.88, tileY: 172.09 },
  route3: { tileX: 139.16, tileY: 78.56 },
  route4: { tileX: 252, tileY: 59 },
  route5: { tileX: 280.78, tileY: 114.09 },
  route6: { tileX: 279.26, tileY: 187.98 },
  route7: { tileX: 244.79, tileY: 147.18 },
  route8: { tileX: 351.51, tileY: 133.14 },
  route9: { tileX: 345.09, tileY: 67.45 },
  route10: { tileX: 387.26, tileY: 76.57 },
  route11: { tileX: 326.74, tileY: 217.48 },
  route12: { tileX: 403.3, tileY: 186.26 },
  route13: { tileX: 357.06, tileY: 276.51 },
  route14: { tileX: 331.06, tileY: 307.97 },
  route15: { tileX: 287.33, tileY: 316.75 },
  route16: { tileX: 162.88, tileY: 140.58 },
  route17: { tileX: 139.2, tileY: 193.18 },
  route18: { tileX: 151.07, tileY: 317.93 },
  route19: { tileX: 219.93, tileY: 353.91 },
  route20: { tileX: 127.39, tileY: 389.61 },
  route21: { tileX: 69.15, tileY: 339.23 },
  route22: { tileX: 16.56, tileY: 197.59 },
  route23: { tileX: 8.88, tileY: 113.49 },
  route24: { tileX: 279.79, tileY: 8.03 },
  route25: { tileX: 310.75, tileY: 5.84 },
  forest: { tileX: 63.31, tileY: 131.02 },
  mt_moon: { tileX: 173.65, tileY: 56.19 },
  diglett_cave: { tileX: 73.42, tileY: 113.05 },
  rock_tunnel: { tileX: 378, tileY: 86 },
  power_plant: { tileX: 389.34, tileY: 91.85 },
  pokemon_tower: { tileX: 399.53, tileY: 137.31 },
  seafoam_islands: { tileX: 150.29, tileY: 390.06 },
  mansion: { tileX: 72.81, tileY: 382.93 },
  victory_road: { tileX: 3.84, tileY: 60.79 },
  cerulean_cave: { tileX: 262.14, tileY: 53.74 }
};
