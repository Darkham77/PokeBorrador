import { CANVAS_TILE_SIZE } from '@/logic/constants/worldMap';
import type { POINode } from '@/types/world/poiTypes';

const ROUTE_GATE_WIDTH = 6 as const;
const ROUTE_GATE_HEIGHT = 7 as const;
const ROUTE_GATE_HORIZONTAL_WIDTH = 8 as const;
const ROUTE_GATE_HORIZONTAL_HEIGHT = 5 as const;
const ROUTE_GATE_VERTICAL_DOOR_COL_A = 2 as const;
const ROUTE_GATE_VERTICAL_DOOR_COL_B = 3 as const;
const ROUTE_GATE_VERTICAL_MID_ROW = 3 as const;
const ROUTE_GATE_HORIZONTAL_DOOR_ROW = 2 as const;
const ROUTE_GATE_HORIZONTAL_MID_COL = 3 as const;

export type RouteGateOrientation = 'vertical' | 'horizontal';

export interface RouteGateTileBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface RouteGatePortalGeometry {
  readonly bounds: RouteGateTileBounds;
  readonly orientation: RouteGateOrientation;
  readonly portalTiles: readonly { readonly x: number; readonly y: number }[];
  readonly doorstepTiles: readonly { readonly x: number; readonly y: number }[];
  readonly anchorTile: { readonly x: number; readonly y: number };
  readonly doorCenterPixelX: number;
  readonly doorCenterPixelY: number;
}

export function resolveRouteGateTileBounds(
  poi: Pick<POINode, 'gridX' | 'gridY' | 'footprint' | 'facing'>
): RouteGateTileBounds {
  const isHoriz = poi.facing === 'east' || poi.facing === 'west';
  const gw = isHoriz ? ROUTE_GATE_HORIZONTAL_WIDTH : ROUTE_GATE_WIDTH;
  const gh = isHoriz ? ROUTE_GATE_HORIZONTAL_HEIGHT : ROUTE_GATE_HEIGHT;
  const gateGx = poi.gridX + Math.floor((poi.footprint.width - gw) / 2);
  const gateGy = poi.gridY + Math.floor((poi.footprint.height - gh) / 2);
  return {
    minX: gateGx,
    maxX: gateGx + gw - 1,
    minY: gateGy,
    maxY: gateGy + gh - 1
  };
}

export function resolveRouteGatePortalGeometry(
  poi: Pick<POINode, 'gridX' | 'gridY' | 'footprint' | 'facing'>
): RouteGatePortalGeometry {
  const bounds = resolveRouteGateTileBounds(poi);
  const orientation: RouteGateOrientation =
    poi.facing === 'east' || poi.facing === 'west' ? 'horizontal' : 'vertical';
  const portalTiles: { readonly x: number; readonly y: number }[] = [];

  if (orientation === 'horizontal') {
    const doorY = bounds.minY + ROUTE_GATE_HORIZONTAL_DOOR_ROW;
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      portalTiles.push({ x, y: doorY });
    }
    return {
      bounds,
      orientation,
      portalTiles,
      doorstepTiles: [
        { x: bounds.minX - 1, y: doorY },
        { x: bounds.maxX + 1, y: doorY }
      ],
      anchorTile: { x: bounds.minX + ROUTE_GATE_HORIZONTAL_MID_COL, y: doorY },
      doorCenterPixelX: (bounds.minX + ROUTE_GATE_HORIZONTAL_WIDTH / 2) * CANVAS_TILE_SIZE,
      doorCenterPixelY: (doorY + 0.5) * CANVAS_TILE_SIZE
    };
  }

  const doorColA = bounds.minX + ROUTE_GATE_VERTICAL_DOOR_COL_A;
  const doorColB = bounds.minX + ROUTE_GATE_VERTICAL_DOOR_COL_B;
  for (let y = bounds.minY; y <= bounds.maxY; y++) {
    portalTiles.push({ x: doorColA, y }, { x: doorColB, y });
  }
  return {
    bounds,
    orientation,
    portalTiles,
    doorstepTiles: [
      { x: doorColA, y: bounds.minY - 1 },
      { x: doorColB, y: bounds.minY - 1 },
      { x: doorColA, y: bounds.maxY + 1 },
      { x: doorColB, y: bounds.maxY + 1 }
    ],
    anchorTile: { x: doorColA, y: bounds.minY + ROUTE_GATE_VERTICAL_MID_ROW },
    doorCenterPixelX: (bounds.minX + ROUTE_GATE_WIDTH / 2) * CANVAS_TILE_SIZE,
    doorCenterPixelY: (bounds.minY + ROUTE_GATE_HEIGHT / 2) * CANVAS_TILE_SIZE
  };
}
