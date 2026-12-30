import { REGION_ZONE_CODE_SAFE, REGION_ZONE_CODE_UNASSIGNED } from '@/types/world/regionPackage';
import type { OfficialZoneGrid } from '@/types/world/worldRuntimeTypes';

export const ZONE_CODE_UNASSIGNED = REGION_ZONE_CODE_UNASSIGNED;
export const ZONE_CODE_SAFE = REGION_ZONE_CODE_SAFE;

export type { OfficialZoneGrid };

/**
 * Returns the raw zone code at tile `(tx, ty)` in O(1), or `ZONE_CODE_UNASSIGNED` if out of bounds.
 */
export function getZoneCodeAtTile(grid: OfficialZoneGrid, tx: number, ty: number): number {
  const x = Math.floor(tx);
  const y = Math.floor(ty);
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return ZONE_CODE_UNASSIGNED;
  return grid.cells[y * grid.width + x] ?? ZONE_CODE_UNASSIGNED;
}

/**
 * Resolves the zone code at world pixel coordinates `(px, py)` given `tileSizePx` (32 in live game).
 */
export function getZoneCodeAtPixel(
  grid: OfficialZoneGrid,
  px: number,
  py: number,
  tileSizePx: number
): number {
  return getZoneCodeAtTile(grid, Math.floor(px / tileSizePx), Math.floor(py / tileSizePx));
}
