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
  getZoneCodeAtPixel,
  getZoneCodeAtTile,
  type OfficialZoneGrid,
  ZONE_CODE_SAFE,
  ZONE_CODE_UNASSIGNED
} from '@/logic/adventure/zoneGrid';
import type { RegionNodeId, RegionZoneBinding } from '@/types/world/regionPackage';

import {
  OFFICIAL_KANTO_HEIGHT,
  OFFICIAL_KANTO_METADATA,
  OFFICIAL_KANTO_WIDTH
} from '../../data/map/officialKantoMetadata.ts';
import type { AdventureWorldNode } from '../../types/adventure/continentAdventureTypes.ts';
import {
  isPrimaryNode,
  type ParcelBoxRect,
  type POINode,
  type RouteEdge
} from '../../types/map/poiTypes.ts';

export { getZoneCodeAtPixel, getZoneCodeAtTile, type OfficialZoneGrid, ZONE_CODE_SAFE };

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

const MAX_REGION_ZONE_CODE = ZONE_CODE_SAFE - 1;

/**
 * Extracts deterministic canonical zone bindings matching the 1..254 zone codes
 * painted by `buildOfficialKantoZoneGrid()`.
 */
export function buildOfficialKantoZoneBindings(
  nodes: readonly AdventureWorldNode[],
  zoneCells: Uint8Array
): readonly RegionZoneBinding[] {
  const usedZoneCodes = new Set<number>();
  for (let i = 0; i < zoneCells.length; i++) {
    const code = zoneCells[i]!;
    if (code !== ZONE_CODE_UNASSIGNED && code !== ZONE_CODE_SAFE) {
      usedZoneCodes.add(code);
    }
  }

  return [...usedZoneCodes]
    .sort((a, b) => a - b)
    .map((zoneCode) => {
      const prefix = `kanto_r${zoneCode}`;
      const prefixedRoute = `route_${prefix}`;
      const canonicalId = `route${zoneCode}`;
      const match = nodes.find(
        (n) =>
          !n.isPrimary &&
          (n.id === canonicalId ||
            n.id === prefix ||
            n.id.startsWith(`${prefix}_`) ||
            n.id === prefixedRoute ||
            n.id.startsWith(`${prefixedRoute}_`))
      );
      if (!match) {
        throw new Error(`[zoneGrid] No graph node found for Kanto zoneCode ${zoneCode}`);
      }
      return { zoneCode, nodeId: match.id as RegionNodeId };
    });
}

export interface BuildRegionZoneGridInput {
  readonly width: number;
  readonly height: number;
  readonly pois: readonly POINode[];
  readonly routes: readonly RouteEdge[];
  readonly nodes: readonly AdventureWorldNode[];
}

export interface BuiltRegionZoneGridResult {
  readonly zoneGrid: OfficialZoneGrid;
  readonly zoneBindings: readonly RegionZoneBinding[];
}

/**
 * Generic 2-pass region zone compiler for non-Kanto-Official regions:
 *   Pass 1 reserves canonical `routeNumber` values (1..254) for route stops.
 *   Pass 2 deterministically allocates remaining slots for caves/landmarks/extra routes,
 *   failing loudly if >254 encounter zones are defined, then stamps safe POI corridors (255).
 */
export function buildRegionZoneGridFromGraph(
  input: BuildRegionZoneGridInput
): BuiltRegionZoneGridResult {
  const { width, height, pois, routes, nodes } = input;
  const cells = new Uint8Array(width * height);

  const routeNumberByNodeId = new Map<string, number>();
  for (const edge of routes) {
    if (edge.routeNumber !== undefined) {
      routeNumberByNodeId.set(edge.id, edge.routeNumber);
      routeNumberByNodeId.set(`route_${edge.id}`, edge.routeNumber);
    }
  }

  const candidateNodes = nodes
    .filter(
      (node) =>
        node.role !== 'settlement' &&
        node.type !== 'route_gate' &&
        (node.huntParcelBoxes?.length ?? 0) > 0
    )
    .toSorted((a, b) => a.id.localeCompare(b.id));

  const usedCodes = new Set<number>();
  const assignedCodeByNodeId = new Map<string, number>();

  for (const node of candidateNodes) {
    const suggested = routeNumberByNodeId.get(node.id);
    if (
      suggested !== undefined &&
      Number.isInteger(suggested) &&
      suggested >= 1 &&
      suggested <= MAX_REGION_ZONE_CODE &&
      !usedCodes.has(suggested)
    ) {
      usedCodes.add(suggested);
      assignedCodeByNodeId.set(node.id, suggested);
    }
  }

  let nextFreeCode = 1;
  for (const node of candidateNodes) {
    if (assignedCodeByNodeId.has(node.id)) continue;
    while (nextFreeCode <= MAX_REGION_ZONE_CODE && usedCodes.has(nextFreeCode)) {
      nextFreeCode += 1;
    }
    if (nextFreeCode > MAX_REGION_ZONE_CODE) {
      throw new Error(
        `[zoneGrid] Region exceeds maximum ${MAX_REGION_ZONE_CODE} encounter zone codes.`
      );
    }
    usedCodes.add(nextFreeCode);
    assignedCodeByNodeId.set(node.id, nextFreeCode);
  }

  const zoneBindings: RegionZoneBinding[] = [];
  for (const node of candidateNodes) {
    const zoneCode = assignedCodeByNodeId.get(node.id)!;
    for (const box of node.huntParcelBoxes ?? []) {
      fillBox(cells, width, height, box, zoneCode);
    }
    zoneBindings.push({ zoneCode, nodeId: node.id as RegionNodeId });
  }
  zoneBindings.sort((a, b) => a.zoneCode - b.zoneCode);

  for (const poi of pois) {
    if (!isPrimaryNode(poi) && poi.type !== 'route_gate') continue;
    const safeBox: ParcelBoxRect = poi.parcelBox ?? {
      x: poi.gridX,
      y: poi.gridY,
      w: poi.footprint.width,
      h: poi.footprint.height
    };
    fillBox(cells, width, height, safeBox, ZONE_CODE_SAFE);
  }

  return {
    zoneGrid: { width, height, cells },
    zoneBindings
  };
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
