/**
 * test_aventura/logic/adventure/zoneGrid.ts
 *
 * O(1) GBA-STYLE PER-TILE ZONE OWNERSHIP GRID (`410x400`, 164 KB)
 *
 * Compiled once from `OFFICIAL_KANTO_METADATA` parcel boxes with strict precedence:
 *   1. Gatehouses & Settlements (`ZONE_CODE_SAFE = 255`) — never trigger wild encounters.
 *   2. Routes (`1..25`) — exact FireRed route number owning the tile.
 *   3. Unassigned (`ZONE_CODE_UNASSIGNED = 0`) — encounter-free gap (no wild battles).
 */

import {
  OFFICIAL_KANTO_HEIGHT,
  OFFICIAL_KANTO_METADATA,
  OFFICIAL_KANTO_WIDTH
} from '../../data/map/officialKantoMetadata.ts';
import type { ParcelBoxRect } from '../../types/map/poiTypes.ts';

export const ZONE_CODE_UNASSIGNED = 0;
export const ZONE_CODE_SAFE = 255;

export interface OfficialZoneGrid {
  readonly width: number;
  readonly height: number;
  readonly cells: Uint8Array;
}

export interface CrossRouteOverlap {
  readonly routeA: number;
  readonly routeB: number;
  readonly tileCount: number;
  readonly sampleX: number;
  readonly sampleY: number;
}

function fillBox(
  cells: Uint8Array,
  width: number,
  height: number,
  box: ParcelBoxRect,
  code: number
): void {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(width, Math.floor(box.x + box.w));
  const y1 = Math.min(height, Math.floor(box.y + box.h));
  for (let y = y0; y < y1; y += 1) {
    const rowBase = y * width;
    for (let x = x0; x < x1; x += 1) {
      cells[rowBase + x] = code;
    }
  }
}

/**
 * Compiles the official 410x400 Kanto zone grid from `OFFICIAL_KANTO_METADATA`.
 * Safe zones (settlements + gatehouses) overwrite routes so borders never leak wild battles.
 */
export function buildOfficialKantoZoneGrid(): OfficialZoneGrid {
  const width = OFFICIAL_KANTO_WIDTH;
  const height = OFFICIAL_KANTO_HEIGHT;
  const cells = new Uint8Array(width * height);

  // Layer 1: Routes (1..25)
  for (const route of OFFICIAL_KANTO_METADATA.routes) {
    for (const box of route.parcelBoxes) {
      fillBox(cells, width, height, box, route.routeNumber);
    }
  }

  // Layer 2: Safe settlements & gatehouses (highest priority)
  for (const settlement of OFFICIAL_KANTO_METADATA.settlements) {
    fillBox(cells, width, height, settlement.parcelBox, ZONE_CODE_SAFE);
  }
  for (const gatehouse of OFFICIAL_KANTO_METADATA.gatehouses) {
    fillBox(cells, width, height, gatehouse.corridorRect, ZONE_CODE_SAFE);
  }

  return { width, height, cells };
}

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

/**
 * Audits all route parcel boxes for tiles shared by two *different* route numbers
 * (ignoring overlaps inside safe settlements/gatehouses and same-route segments).
 */
function recordBoxOverlaps(
  routeLayer: Uint8Array,
  safeMask: Uint8Array,
  pairCounts: Map<
    string,
    { routeA: number; routeB: number; count: number; sx: number; sy: number }
  >,
  width: number,
  height: number,
  box: ParcelBoxRect,
  routeNumber: number
): void {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(width, Math.floor(box.x + box.w));
  const y1 = Math.min(height, Math.floor(box.y + box.h));
  for (let y = y0; y < y1; y += 1) {
    const rowBase = y * width;
    for (let x = x0; x < x1; x += 1) {
      const idx = rowBase + x;
      if (safeMask[idx]) continue;
      const prev = routeLayer[idx]!;
      if (prev !== 0 && prev !== routeNumber) {
        const routeA = Math.min(prev, routeNumber);
        const routeB = Math.max(prev, routeNumber);
        const key = `${routeA}:${routeB}`;
        const entry = pairCounts.get(key);
        if (entry) {
          entry.count += 1;
        } else {
          pairCounts.set(key, { routeA, routeB, count: 1, sx: x, sy: y });
        }
      }
      routeLayer[idx] = routeNumber;
    }
  }
}

export function findCrossRouteOverlaps(): readonly CrossRouteOverlap[] {
  const width = OFFICIAL_KANTO_WIDTH;
  const height = OFFICIAL_KANTO_HEIGHT;
  const routeLayer = new Uint8Array(width * height);
  const safeMask = new Uint8Array(width * height);

  for (const settlement of OFFICIAL_KANTO_METADATA.settlements) {
    fillBox(safeMask, width, height, settlement.parcelBox, 1);
  }
  for (const gatehouse of OFFICIAL_KANTO_METADATA.gatehouses) {
    fillBox(safeMask, width, height, gatehouse.corridorRect, 1);
  }

  const pairCounts = new Map<
    string,
    { routeA: number; routeB: number; count: number; sx: number; sy: number }
  >();

  for (const route of OFFICIAL_KANTO_METADATA.routes) {
    for (const box of route.parcelBoxes) {
      recordBoxOverlaps(routeLayer, safeMask, pairCounts, width, height, box, route.routeNumber);
    }
  }

  return [...pairCounts.values()]
    .map((e) => ({
      routeA: e.routeA,
      routeB: e.routeB,
      tileCount: e.count,
      sampleX: e.sx,
      sampleY: e.sy
    }))
    .sort((a, b) => b.tileCount - a.tileCount);
}
