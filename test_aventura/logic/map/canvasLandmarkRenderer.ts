/**
 * src/logic/map/canvasLandmarkRenderer.ts
 *
 * Dedicated rendering engine for regional POI landmarks, architectural structures,
 * cave entrances, port docks, cargo dressing, and route gatehouses.
 * Decoupled from canvasTileRenderer.ts to comply with the 1000-line SRP architecture limit.
 */

import { CANVAS_TILE_SIZE } from '../../config/studioConstants.ts';
import type { AssetRotationDeg } from '../../types/map/canonicalAssetTypes.ts';
import type { POINode, CardinalDirection } from '../../types/map/poiTypes.ts';
import type { ContinentMapResult } from './continentGenerator.ts';

const CAVE_SNAP_MAX_NORTH_OFFSET = 4 as const;

function isSolidSouthCliffWall(
  heightmap: readonly (readonly number[])[],
  cx: number,
  cy: number
): boolean {
  return (
    cy > 0 &&
    (heightmap[cy]?.[cx] ?? 0) >= 1 &&
    (heightmap[cy - 1]?.[cx] ?? 0) >= 1 &&
    (heightmap[cy]?.[cx - 1] ?? 0) >= 1 &&
    (heightmap[cy]?.[cx + 1] ?? 0) >= 1 &&
    (heightmap[cy + 1]?.[cx] ?? 0) === 0
  );
}

export function resolveSolidCaveAnchorY(
  heightmap: readonly (readonly number[])[],
  anchorX: number,
  anchorY: number
): number | null {
  if (isSolidSouthCliffWall(heightmap, anchorX, anchorY)) return anchorY;
  for (let dy = 1; dy <= CAVE_SNAP_MAX_NORTH_OFFSET; dy++) {
    if (isSolidSouthCliffWall(heightmap, anchorX, anchorY - dy)) {
      return anchorY - dy;
    }
  }
  return null;
}

/**
 * Resolves the orientation-specific canonical Vermilion Port Gate asset.
 */
export function resolvePortGateAsset(facing: CardinalDirection, baseFile?: string): string {
  if (baseFile && baseFile !== 'poke_port_vermilion_gate.png') {
    return baseFile;
  }
  switch (facing) {
    case 'north':
      return 'poke_port_vermilion_gate_north.png';
    case 'west':
      return 'poke_port_vermilion_gate_west.png';
    case 'east':
      return 'poke_port_vermilion_gate_east.png';
    default:
      return 'poke_port_vermilion_gate.png';
  }
}

/**
 * Resolves the orientation-specific canonical port vessel asset.
 * - South: Canonical Vermilion docked passenger ferry (poke_ship_ferry_docked.png)
 * - North, East: Canonical 2.5D Seagallop Catamaran (poke_ship_seagallop_east.png)
 * - West: Canonical 2.5D Seagallop Catamaran (poke_ship_seagallop_west.png)
 */
export function resolvePortFerryAsset(facing: CardinalDirection): string {
  switch (facing) {
    case 'north':
    case 'east':
      return 'poke_ship_seagallop_east.png';
    case 'west':
      return 'poke_ship_seagallop_west.png';
    default:
      return 'poke_ship_ferry_docked.png';
  }
}

export interface StampedBuilding {
  readonly file: string;
  readonly px: number;
  readonly py: number;
  readonly ySort: number;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly rotationDeg?: AssetRotationDeg;
}

export interface LandmarkBuildingParams {
  readonly continent: ContinentMapResult;
  readonly pois: readonly POINode[];
  readonly buildingFootprintMask: readonly (readonly boolean[])[];
  readonly unifiedPathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid?: readonly (readonly boolean[])[];
  readonly tileSize?: number;
}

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
  /** Interior doorway centerline tiles strictly inside the gatehouse bounds. */
  readonly portalTiles: readonly { readonly x: number; readonly y: number }[];
  /** Immediate 1-tile exterior approach/exit doorsteps outside both doorways. */
  readonly doorstepTiles: readonly { readonly x: number; readonly y: number }[];
  /** Canonical anchor tile inside the doorway shaft for POI anchoring prior to contraction. */
  readonly anchorTile: { readonly x: number; readonly y: number };
  /** Exact visual center of the doorway awning/stairs in world pixels. */
  readonly doorCenterPixelX: number;
  readonly doorCenterPixelY: number;
}

/**
 * Returns the exact inclusive world tile bounds of a rendered `route_gate` building.
 * Shared SSoT between sprite rendering and adventure `gate_pass` interior animations.
 */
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

/**
 * Resolves the authoritative interior doorway corridor, exterior doorsteps, and visual
 * center coordinates for a `route_gate` checkpoint building.
 */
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

const PORT_TRUCK_WIDTH = 3 as const;
const PORT_TRUCK_HEIGHT = 2 as const;
const PORT_CARGO_DOUBLE_WIDTH = 2 as const;
const PORT_CARGO_STACK_WIDTH = 3 as const;
const PORT_FERRY_LENGTH = 7 as const;
const PORT_FERRY_BEAM = 5 as const;
const PORT_GATE_SIDE_OFFSET = 7 as const;
const PORT_GATE_EAST_OFFSET = 6 as const;
const PORT_TRUCK_OFFSET_X = 2 as const;
const PORT_TRUCK_OFFSET_Y = 1 as const;
const PORT_TRUCK_ALT_OFFSET_Y = 2 as const;
const PORT_BOLLARD_OFFSET_Y = 6 as const;
const PORT_BOLLARD_SORT_Y = 7 as const;
const PORT_LIGHTHOUSE_WIDTH = 2 as const;
const PORT_LIGHTHOUSE_HEIGHT = 4 as const;
const PORT_LIGHTHOUSE_WEST_OFFSET = 3 as const;

function tryStampLighthouseBeacons(
  buildingsToStamp: StampedBuilding[],
  postX: number,
  gy: number,
  tileSize: number,
  W: number,
  H: number,
  unifiedPathGrid?: readonly (readonly boolean[])[]
): void {
  const topPostY = gy - 2;
  const btmPostY = gy + 5;

  if (
    postX >= 0 &&
    postX + 2 <= W &&
    topPostY >= 0 &&
    !unifiedPathGrid?.[gy + 1]?.[postX] &&
    !unifiedPathGrid?.[gy + 1]?.[postX + 1]
  ) {
    buildingsToStamp.push({
      file: 'poke_port_lighthouse_beacon.png',
      px: postX * tileSize,
      py: topPostY * tileSize,
      ySort: (gy + 2) * tileSize
    });
  }
  if (
    postX >= 0 &&
    postX + 2 <= W &&
    btmPostY + 4 <= H &&
    !unifiedPathGrid?.[btmPostY]?.[postX] &&
    !unifiedPathGrid?.[btmPostY]?.[postX + 1]
  ) {
    buildingsToStamp.push({
      file: 'poke_port_lighthouse_beacon.png',
      px: postX * tileSize,
      py: btmPostY * tileSize,
      ySort: (btmPostY + 4) * tileSize
    });
  }
}

function buildUrbanBuildingCellSet(pois: readonly POINode[], W: number, H: number): Set<number> {
  const cellSet = new Set<number>();
  for (const p of pois) {
    const buildings = p.urbanLayout?.buildings;
    if (!buildings) continue;
    for (const b of buildings) {
      const minY = Math.max(0, b.y);
      const maxY = Math.min(H, b.y + b.height);
      const minX = Math.max(0, b.x);
      const maxX = Math.min(W, b.x + b.width);
      for (let by = minY; by < maxY; by++) {
        const rowBase = by * W;
        for (let bx = minX; bx < maxX; bx++) {
          cellSet.add(rowBase + bx);
        }
      }
      if (b.doorY + 1 >= 0 && b.doorY + 1 < H && b.doorX >= 0 && b.doorX < W) {
        cellSet.add((b.doorY + 1) * W + b.doorX);
      }
    }
  }
  return cellSet;
}

/**
 * Resolves all architectural structures, landmarks, and contextual scenic dressings
 * into Y-sorted StampedBuilding instances for canvas rendering.
 */
export function resolvePoiLandmarksAndBuildings(
  params: LandmarkBuildingParams
): readonly StampedBuilding[] {
  const { continent, pois, buildingFootprintMask, unifiedPathGrid, bridgeGrid } = params;
  if (pois.length === 0) return [];
  const tileSize = params.tileSize ?? CANVAS_TILE_SIZE;
  const H = continent.height;
  const W = continent.width;
  const buildingsToStamp: StampedBuilding[] = [];

  // Parcel-First Ownership: lazily index urban building footprints & doorsteps ONLY when
  // a `port_dock` POI is present in this slice (avoids allocating an H x W matrix per chunk).
  let urbanBuildingCellSet: Set<number> | null = null;
  const isOccupiedBuildingCell = (cx: number, cy: number): boolean => {
    if (buildingFootprintMask[cy]?.[cx]) return true;
    urbanBuildingCellSet ??= buildUrbanBuildingCellSet(pois, W, H);
    return urbanBuildingCellSet.has(cy * W + cx);
  };

  for (const poi of pois) {
    if (poi.urbanLayout && poi.urbanLayout.buildings.length > 0) {
      for (const b of poi.urbanLayout.buildings) {
        const px = b.x * tileSize + (b.pixelOffsetX ?? 0);
        const py = b.y * tileSize + (b.pixelOffsetY ?? 0);

        buildingsToStamp.push({
          file: b.prefabFile,
          px,
          py,
          ySort: py + b.height * tileSize,
          ...(b.flipX ? { flipX: true } : {}),
          ...(b.flipY ? { flipY: true } : {}),
          ...(b.rotationDeg ? { rotationDeg: b.rotationDeg } : {})
        });
      }
    } else {
      const anchorX = poi.gridX;
      let anchorY = poi.gridY;
      if (poi.type === 'cave_entrance') {
        const snappedY = resolveSolidCaveAnchorY(continent.heightmap, anchorX, anchorY);
        if (snappedY === null) continue;
        anchorY = snappedY;
      }
      const px = anchorX * tileSize;
      const py = anchorY * tileSize;
      if (poi.type === 'cave_entrance') {
        const mtnPal =
          continent.geologicalClusters?.paletteMatrix?.[anchorY]?.[anchorX] ??
          continent.mountainPalette ??
          'brown';
        const caveFile =
          mtnPal === 'gray' ? 'poke_cave_entrance_gray.png' : 'poke_cave_entrance_brown.png';

        buildingsToStamp.push({
          file: caveFile,
          px,
          py,
          ySort: py + poi.footprint.height * tileSize
        });

        // Authentic Mountain Scenery Props (flanking boulder, rubble stones & signpost)
        const gx = anchorX;
        const gy = anchorY;

        // 1. Canonical Boulder (1x1 tile) on left flank
        const boulderX = gx - 2;
        const boulderY = gy + 2;
        if (
          boulderX >= 0 &&
          boulderY < H &&
          continent.terrainMatrix[boulderY]?.[boulderX] === 'grass' &&
          (continent.heightmap[boulderY]?.[boulderX] ?? 0) === 0 &&
          !unifiedPathGrid[boulderY]?.[boulderX] &&
          !buildingFootprintMask[boulderY]?.[boulderX]
        ) {
          buildingsToStamp.push({
            file: 'poke_rock_boulder.png',
            px: boulderX * tileSize,
            py: boulderY * tileSize,
            ySort: (boulderY + 1) * tileSize
          });
        }

        // 2. Canonical Rubble Stones (1x1 tile) on right cliff base flank
        const rubbleX = gx + 2;
        const rubbleY = gy + 2;
        if (
          rubbleX < W &&
          rubbleY < H &&
          continent.terrainMatrix[rubbleY]?.[rubbleX] === 'grass' &&
          (continent.heightmap[rubbleY]?.[rubbleX] ?? 0) === 0 &&
          !unifiedPathGrid[rubbleY]?.[rubbleX] &&
          !buildingFootprintMask[rubbleY]?.[rubbleX]
        ) {
          buildingsToStamp.push({
            file: 'poke_cave_rubble_stones.png',
            px: rubbleX * tileSize,
            py: rubbleY * tileSize,
            ySort: (rubbleY + 1) * tileSize
          });
        }

        // 3. Rustic Signpost on path flank
        const signX = gx - 1;
        const signY = gy + 3;
        if (
          signX >= 0 &&
          signY < H &&
          continent.terrainMatrix[signY]?.[signX] === 'grass' &&
          (continent.heightmap[signY]?.[signX] ?? 0) === 0 &&
          !unifiedPathGrid[signY]?.[signX] &&
          !buildingFootprintMask[signY]?.[signX]
        ) {
          buildingsToStamp.push({
            file: 'poke_signpost_wood_small.png',
            px: signX * tileSize,
            py: signY * tileSize,
            ySort: (signY + 1) * tileSize
          });
        }
      } else if (poi.type === 'port_dock') {
        const renderPortDockLandmark = (): void => {
          const facing = poi.facing ?? 'south';
          const gx = poi.gridX;
          const gy = poi.gridY;

          const isPureDryLand = (
            x: number,
            y: number,
            wTiles = 1,
            hTiles = 1,
            buffer = 1
          ): boolean => {
            for (let dy = -buffer; dy < hTiles + buffer; dy++) {
              for (let dx = -buffer; dx < wTiles + buffer; dx++) {
                const cx = x + dx;
                const cy = y + dy;
                if (cx < 0 || cx >= W || cy < 0 || cy >= H) return false;
                const t = continent.terrainMatrix[cy]?.[cx];
                if (t === 'water' || t === 'water_deep') return false;
              }
            }
            return true;
          };

          const isDryUnpavedLand = (
            x: number,
            y: number,
            wTiles = 1,
            hTiles = 1,
            buffer = 1
          ): boolean => {
            if (!isPureDryLand(x, y, wTiles, hTiles, buffer)) return false;
            const bPad = Math.max(0, buffer);
            for (let dy = -bPad; dy < hTiles + bPad; dy++) {
              for (let dx = -bPad; dx < wTiles + bPad; dx++) {
                const cx = x + dx;
                const cy = y + dy;
                if (cx < 0 || cx >= W || cy < 0 || cy >= H) return false;
                if (isOccupiedBuildingCell(cx, cy)) return false;
                if (dy >= 0 && dy < hTiles && dx >= 0 && dx < wTiles) {
                  if (unifiedPathGrid?.[cy]?.[cx] || bridgeGrid?.[cy]?.[cx]) return false;
                  const blockedByMountain =
                    buffer > 0 &&
                    ((continent.heightmap[cy]?.[cx] ?? 0) !== 0 ||
                      Boolean(continent.resolvedMountain.occupiedFootCells[cy]?.[cx]));
                  if (blockedByMountain) return false;
                }
              }
            }
            return true;
          };

          const placedPortBoxes: { x: number; y: number; w: number; h: number }[] = [
            { x: gx, y: gy, w: poi.footprint.width, h: poi.footprint.height }
          ];

          const canStampPortProp = (
            x: number,
            y: number,
            wTiles: number,
            hTiles: number,
            buffer = 1
          ): boolean => {
            if (!isDryUnpavedLand(x, y, wTiles, hTiles, buffer)) return false;
            for (const box of placedPortBoxes) {
              if (
                x < box.x + box.w + 1 &&
                x + wTiles + 1 > box.x &&
                y < box.y + box.h + 1 &&
                y + hTiles + 1 > box.y
              ) {
                return false;
              }
            }
            return true;
          };

          const stampPortProp = (
            file: string,
            x: number,
            y: number,
            wTiles: number,
            hTiles: number,
            ySort: number
          ): void => {
            buildingsToStamp.push({
              file,
              px: x * tileSize,
              py: y * tileSize,
              ySort
            });
            placedPortBoxes.push({ x, y, w: wTiles, h: hTiles });
          };

          if (facing === 'south') {
            // 1. Authentic Vermilion Port Gate (7x6 tiles)
            const gateFile = resolvePortGateAsset('south', poi.buildingFile);
            buildingsToStamp.push({
              file: gateFile,
              px,
              py,
              ySort: py + poi.footprint.height * tileSize
            });

            const portVariant = poi.portVariant ?? 'classic_promenade';

            // 2. Variant-specific shoreline dressing:
            //    - lighthouse_harbor: upright coastal beacon on West headland + East cargo crates
            //    - cargo_quay_east: Dock Truck + East stacked cargo + West double crates
            //    - classic_promenade: Dock Truck + West double crates (clean open waterfront esplanade)
            if (portVariant === 'lighthouse_harbor') {
              const beaconCandidates = [
                { x: gx - PORT_LIGHTHOUSE_WEST_OFFSET, y: gy - 2 },
                { x: gx - PORT_LIGHTHOUSE_WEST_OFFSET, y: gy - 1 },
                { x: gx + PORT_GATE_SIDE_OFFSET + 1, y: gy - 2 },
                { x: gx + PORT_GATE_SIDE_OFFSET + 1, y: gy - 1 }
              ];
              for (const bc of beaconCandidates) {
                if (
                  bc.x >= 0 &&
                  bc.x + PORT_LIGHTHOUSE_WIDTH <= W &&
                  bc.y >= 0 &&
                  bc.y + PORT_LIGHTHOUSE_HEIGHT <= H &&
                  canStampPortProp(bc.x, bc.y, PORT_LIGHTHOUSE_WIDTH, PORT_LIGHTHOUSE_HEIGHT, 1)
                ) {
                  stampPortProp(
                    'poke_port_lighthouse_beacon.png',
                    bc.x,
                    bc.y,
                    PORT_LIGHTHOUSE_WIDTH,
                    PORT_LIGHTHOUSE_HEIGHT,
                    (bc.y + PORT_LIGHTHOUSE_HEIGHT) * tileSize
                  );
                  break;
                }
              }
              const eastCrateCandidates = [
                { x: gx + PORT_GATE_SIDE_OFFSET + 1, y: gy + 1 },
                { x: gx + PORT_GATE_SIDE_OFFSET + 1, y: gy }
              ];
              for (const cc of eastCrateCandidates) {
                if (
                  cc.x + PORT_CARGO_DOUBLE_WIDTH <= W &&
                  cc.y + 1 < H &&
                  canStampPortProp(cc.x, cc.y, PORT_CARGO_DOUBLE_WIDTH, 1, 1)
                ) {
                  stampPortProp(
                    'poke_port_cargo_crates_double.png',
                    cc.x,
                    cc.y,
                    PORT_CARGO_DOUBLE_WIDTH,
                    1,
                    (cc.y + 2) * tileSize
                  );
                  break;
                }
              }
            } else {
              // Famous Vermilion Dock Truck (3x2 tiles) parked on dry ground next to the gate
              const truckCandidates = [
                { x: gx + PORT_GATE_SIDE_OFFSET + 1, y: gy },
                { x: gx + PORT_GATE_SIDE_OFFSET + 1, y: gy - 1 },
                {
                  x: gx + PORT_GATE_SIDE_OFFSET + PORT_TRUCK_OFFSET_X,
                  y: gy + PORT_TRUCK_OFFSET_Y
                },
                {
                  x: gx + PORT_GATE_SIDE_OFFSET + PORT_TRUCK_OFFSET_X,
                  y: gy + PORT_TRUCK_ALT_OFFSET_Y
                }
              ];
              for (const cand of truckCandidates) {
                if (
                  cand.x + PORT_TRUCK_WIDTH <= W &&
                  cand.y >= 0 &&
                  cand.y + PORT_TRUCK_HEIGHT < H &&
                  canStampPortProp(cand.x, cand.y, PORT_TRUCK_WIDTH, PORT_TRUCK_HEIGHT, 1)
                ) {
                  stampPortProp(
                    'poke_port_dock_truck.png',
                    cand.x,
                    cand.y,
                    PORT_TRUCK_WIDTH,
                    PORT_TRUCK_HEIGHT,
                    (cand.y + PORT_TRUCK_HEIGHT) * tileSize
                  );
                  break;
                }
              }

              // Double Cargo Crates Stack (2x1 tiles) on left side of gate
              const westCrateCandidates = [
                { x: gx - PORT_CARGO_DOUBLE_WIDTH - 1, y: gy + 1 },
                { x: gx - PORT_CARGO_DOUBLE_WIDTH - 1, y: gy + 2 },
                { x: gx - PORT_CARGO_DOUBLE_WIDTH - 1, y: gy }
              ];
              for (const cc of westCrateCandidates) {
                if (
                  cc.x >= 0 &&
                  cc.y >= 0 &&
                  cc.y + 1 < H &&
                  canStampPortProp(cc.x, cc.y, PORT_CARGO_DOUBLE_WIDTH, 1, 1)
                ) {
                  stampPortProp(
                    'poke_port_cargo_crates_double.png',
                    cc.x,
                    cc.y,
                    PORT_CARGO_DOUBLE_WIDTH,
                    1,
                    (cc.y + 2) * tileSize
                  );
                  break;
                }
              }

              // Extra Stacked Cargo Crates (3x2 tiles) strictly on cargo_quay_east variant
              const stackCandidates =
                portVariant === 'cargo_quay_east'
                  ? [
                      { x: gx - PORT_CARGO_STACK_WIDTH - 1, y: gy - 1 },
                      { x: gx + PORT_GATE_SIDE_OFFSET + 1, y: gy - 2 },
                      { x: gx - PORT_CARGO_STACK_WIDTH - 1, y: gy - 2 }
                    ]
                  : [];
              for (const sc of stackCandidates) {
                if (
                  sc.x >= 0 &&
                  sc.x + PORT_CARGO_STACK_WIDTH <= W &&
                  sc.y >= 0 &&
                  sc.y + 2 < H &&
                  canStampPortProp(sc.x, sc.y, PORT_CARGO_STACK_WIDTH, 2, 1)
                ) {
                  stampPortProp(
                    'poke_port_cargo_crates_stack.png',
                    sc.x,
                    sc.y,
                    PORT_CARGO_STACK_WIDTH,
                    2,
                    (sc.y + 2) * tileSize
                  );
                  break;
                }
              }
            }

            // 5. Pier bollard chains flanking gate entrance strictly on dry ground (at least 1 tile clear from water)
            if (gx >= 2 && gy + 4 < H && canStampPortProp(gx - 2, gy + 4, 2, 1, 1)) {
              stampPortProp(
                'poke_port_bollard_chains.png',
                gx - 2,
                gy + 4,
                2,
                1,
                (gy + 5) * tileSize
              );
            }
            if (
              gx + PORT_GATE_SIDE_OFFSET + 2 <= W &&
              gy + 4 < H &&
              canStampPortProp(gx + PORT_GATE_SIDE_OFFSET, gy + 4, 2, 1, 1)
            ) {
              stampPortProp(
                'poke_port_bollard_chains.png',
                gx + PORT_GATE_SIDE_OFFSET,
                gy + 4,
                2,
                1,
                (gy + 5) * tileSize
              );
            }

            // 6. Moored Passenger Ferry at the south pier tip
            let endPierY = gy + poi.footprint.height;
            if (bridgeGrid) {
              while (endPierY < H && bridgeGrid[endPierY]?.[gx + 2]) {
                endPierY++;
              }
              endPierY--;
            }
            const shipY = Math.min(endPierY, H - PORT_FERRY_BEAM);
            if (shipY >= gy + poi.footprint.height && gx >= 0 && gx + PORT_FERRY_LENGTH <= W) {
              buildingsToStamp.push({
                file: resolvePortFerryAsset('south'),
                px: gx * tileSize,
                py: shipY * tileSize,
                ySort: (shipY + PORT_FERRY_BEAM) * tileSize
              });
            }
            return;
          }

          if (facing === 'east') {
            // 1. Upright Lighthouse Beacon Columns framing the pier entrance on the shore (rows gy+2..gy+4 reserved for pier walkway)
            // Top column sits above the pier: rows gy-2..gy+1 (base at gy+1, pier begins at gy+2: zero walkway overlap)
            // Bottom column sits below the pier: rows gy+5..gy+8 (pier ends at gy+4: zero walkway overlap)
            const postX = gx + poi.footprint.width - 2;
            tryStampLighthouseBeacons(buildingsToStamp, postX, gy, tileSize, W, H, unifiedPathGrid);

            // 2. East-facing horizontal pier extending East (rows gy+2..gy+4)
            let endPierX = gx + poi.footprint.width;
            if (bridgeGrid) {
              while (endPierX < W && bridgeGrid[gy + 2]?.[endPierX]) {
                endPierX++;
              }
              endPierX--;
            }

            // 3. Moored Seagallop Catamaran at east pierhead (5x3 tiles, genuine 2.5D profile)
            const shipEastX = Math.min(endPierX, W - 5);
            if (shipEastX >= gx && gy + 2 >= 0 && gy + 5 <= H) {
              buildingsToStamp.push({
                file: resolvePortFerryAsset('east'),
                px: shipEastX * tileSize,
                py: (gy + 2) * tileSize,
                ySort: (gy + 5) * tileSize + 10
              });
            }

            // 4. Shoreline props & bollards strictly on dry land with 1-tile clearance from water
            if (gx >= 4 && gy >= 2 && canStampPortProp(gx - 4, gy - 2, PORT_TRUCK_WIDTH, 2, 1)) {
              stampPortProp(
                'poke_port_dock_truck.png',
                gx - 4,
                gy - 2,
                PORT_TRUCK_WIDTH,
                2,
                gy * tileSize
              );
            }
            if (
              gx >= 4 &&
              gy + 5 < H &&
              canStampPortProp(gx - 4, gy + 5, PORT_CARGO_STACK_WIDTH, 2, 1)
            ) {
              stampPortProp(
                'poke_port_cargo_crates_stack.png',
                gx - 4,
                gy + 5,
                PORT_CARGO_STACK_WIDTH,
                2,
                (gy + PORT_BOLLARD_SORT_Y) * tileSize
              );
            }
            if (gx >= 2 && gy >= 2 && canStampPortProp(gx - 2, gy - 2, 2, 1, 1)) {
              stampPortProp(
                'poke_port_bollard_chains.png',
                gx - 2,
                gy - 2,
                2,
                1,
                (gy - 1) * tileSize
              );
            }
            if (
              gx >= 2 &&
              gy + PORT_BOLLARD_OFFSET_Y < H &&
              canStampPortProp(gx - 2, gy + PORT_BOLLARD_OFFSET_Y, 2, 1, 1)
            ) {
              stampPortProp(
                'poke_port_bollard_chains.png',
                gx - 2,
                gy + PORT_BOLLARD_OFFSET_Y,
                2,
                1,
                (gy + PORT_BOLLARD_SORT_Y) * tileSize
              );
            }
            return;
          }

          if (facing === 'west') {
            // 1. Upright Lighthouse Beacon Columns framing the pier entrance on the shore (rows gy+2..gy+4 reserved for pier walkway)
            const postX = gx;
            tryStampLighthouseBeacons(buildingsToStamp, postX, gy, tileSize, W, H, unifiedPathGrid);

            // 2. West-facing horizontal pier extending West (rows gy+2..gy+4)
            let endPierX = gx - 1;
            if (bridgeGrid) {
              while (endPierX >= 0 && bridgeGrid[gy + 2]?.[endPierX]) {
                endPierX--;
              }
              endPierX++;
            }

            // 3. Moored Seagallop Catamaran at west pierhead (5x3 tiles, genuine 2.5D profile facing West)
            const shipWestX = Math.max(0, endPierX - 5);
            if (shipWestX + 5 <= W && gy + 2 >= 0 && gy + 5 <= H) {
              buildingsToStamp.push({
                file: resolvePortFerryAsset('west'),
                px: shipWestX * tileSize,
                py: (gy + 2) * tileSize,
                ySort: (gy + 5) * tileSize + 10
              });
            }

            // 4. Shoreline props & bollards strictly on dry land with 1-tile clearance from water
            const inlandX = gx + poi.footprint.width + 1;
            if (
              inlandX + PORT_TRUCK_WIDTH <= W &&
              gy >= 2 &&
              canStampPortProp(inlandX, gy - 2, PORT_TRUCK_WIDTH, 2, 1)
            ) {
              stampPortProp(
                'poke_port_dock_truck.png',
                inlandX,
                gy - 2,
                PORT_TRUCK_WIDTH,
                2,
                gy * tileSize
              );
            }
            if (
              inlandX + PORT_CARGO_STACK_WIDTH <= W &&
              gy + 5 < H &&
              canStampPortProp(inlandX, gy + 5, PORT_CARGO_STACK_WIDTH, 2, 1)
            ) {
              stampPortProp(
                'poke_port_cargo_crates_stack.png',
                inlandX,
                gy + 5,
                PORT_CARGO_STACK_WIDTH,
                2,
                (gy + PORT_BOLLARD_SORT_Y) * tileSize
              );
            }
            const bollardWestX = gx + poi.footprint.width;
            if (
              bollardWestX + 2 <= W &&
              gy >= 2 &&
              canStampPortProp(bollardWestX, gy - 2, 2, 1, 1)
            ) {
              stampPortProp(
                'poke_port_bollard_chains.png',
                bollardWestX,
                gy - 2,
                2,
                1,
                (gy - 1) * tileSize
              );
            }
            if (
              bollardWestX + 2 <= W &&
              gy + PORT_BOLLARD_OFFSET_Y < H &&
              canStampPortProp(bollardWestX, gy + PORT_BOLLARD_OFFSET_Y, 2, 1, 1)
            ) {
              stampPortProp(
                'poke_port_bollard_chains.png',
                bollardWestX,
                gy + PORT_BOLLARD_OFFSET_Y,
                2,
                1,
                (gy + PORT_BOLLARD_SORT_Y) * tileSize
              );
            }
            return;
          }

          if (facing === 'north') {
            // 1. Upright Lighthouse Beacon Columns framing the pier entrance on dry sand (cols gx+2..gx+4 reserved for pier)
            // Left post at gx-1..gx (1-tile gap to pier gx+2: zero walkway overlap)
            // Right post at gx+5..gx+6 (1-tile gap to pier gx+4: zero walkway overlap)
            const leftPostX = gx - 1;
            const rightPostX = gx + 5;
            const postY = gy - 1;

            if (leftPostX >= 0 && isDryUnpavedLand(leftPostX, gy + 2, 2, 1, 0)) {
              buildingsToStamp.push({
                file: 'poke_port_lighthouse_beacon.png',
                px: leftPostX * tileSize,
                py: postY * tileSize,
                ySort: (gy + 3) * tileSize
              });
            }
            if (rightPostX + 2 <= W && isDryUnpavedLand(rightPostX, gy + 2, 2, 1, 0)) {
              buildingsToStamp.push({
                file: 'poke_port_lighthouse_beacon.png',
                px: rightPostX * tileSize,
                py: postY * tileSize,
                ySort: (gy + 3) * tileSize
              });
            }

            // 2. North-facing vertical pier extending North
            let endPierY = gy - 1;
            if (bridgeGrid) {
              while (endPierY >= 0 && bridgeGrid[endPierY]?.[gx + 2]) {
                endPierY--;
              }
              endPierY++;
            }

            // 3. Moored Seagallop Catamaran at northern pierhead (5x3 tiles, moored horizontally)
            const shipNorthX = gx + 1;
            const shipNorthY = Math.max(0, endPierY - 3);
            if (shipNorthX >= 0 && shipNorthX + 5 <= W && endPierY >= 0) {
              buildingsToStamp.push({
                file: resolvePortFerryAsset('north'),
                px: shipNorthX * tileSize,
                py: shipNorthY * tileSize,
                ySort: endPierY * tileSize
              });
            }

            // 4. Props & bollards to the south on dry land with 1-tile clearance from water
            if (gx >= 2 && gy + 4 < H && canStampPortProp(gx - 2, gy + 4, 2, 1, 1)) {
              stampPortProp(
                'poke_port_bollard_chains.png',
                gx - 2,
                gy + 4,
                2,
                1,
                (gy + 5) * tileSize
              );
            }
            if (
              gx + PORT_GATE_EAST_OFFSET + 2 <= W &&
              gy + 4 < H &&
              canStampPortProp(gx + PORT_GATE_EAST_OFFSET, gy + 4, 2, 1, 1)
            ) {
              stampPortProp(
                'poke_port_bollard_chains.png',
                gx + PORT_GATE_EAST_OFFSET,
                gy + 4,
                2,
                1,
                (gy + 5) * tileSize
              );
            }
            if (
              gx + PORT_GATE_SIDE_OFFSET + PORT_TRUCK_WIDTH <= W &&
              gy + poi.footprint.height + 2 <= H &&
              canStampPortProp(
                gx + PORT_GATE_SIDE_OFFSET,
                gy + poi.footprint.height,
                PORT_TRUCK_WIDTH,
                2,
                1
              )
            ) {
              stampPortProp(
                'poke_port_dock_truck.png',
                gx + PORT_GATE_SIDE_OFFSET,
                gy + poi.footprint.height,
                PORT_TRUCK_WIDTH,
                2,
                (gy + poi.footprint.height + 2) * tileSize
              );
            }
            if (
              gx >= 3 &&
              gy + poi.footprint.height + 2 <= H &&
              canStampPortProp(gx - 3, gy + poi.footprint.height, PORT_CARGO_STACK_WIDTH, 2, 1)
            ) {
              stampPortProp(
                'poke_port_cargo_crates_stack.png',
                gx - 3,
                gy + poi.footprint.height,
                PORT_CARGO_STACK_WIDTH,
                2,
                (gy + poi.footprint.height + 2) * tileSize
              );
            }
          }
        };

        renderPortDockLandmark();
      } else if (poi.type === 'route_gate') {
        const isHoriz = poi.facing === 'east' || poi.facing === 'west';
        const gw = isHoriz ? ROUTE_GATE_HORIZONTAL_WIDTH : ROUTE_GATE_WIDTH;
        const gh = isHoriz ? ROUTE_GATE_HORIZONTAL_HEIGHT : ROUTE_GATE_HEIGHT;
        const gateFile = isHoriz ? 'gatehouse_route_horizontal.png' : 'gatehouse_route.png';
        const gateGx = poi.gridX + Math.floor((poi.footprint.width - gw) / 2);
        const gateGy = poi.gridY + Math.floor((poi.footprint.height - gh) / 2);
        buildingsToStamp.push({
          file: gateFile,
          px: gateGx * tileSize,
          py: gateGy * tileSize,
          ySort: (gateGy + gh) * tileSize
        });
      } else if (poi.type === 'water_landmark' && !poi.urbanLayout) {
        // Canonical maritime building: rustic fisherman cottage or harbor beacon light tower
        const file = poi.buildingFile ?? 'house_wood_brown.png';
        const bldW = file === 'poke_port_lighthouse_beacon.png' ? 2 : 4;
        const bldH = file === 'poke_port_lighthouse_beacon.png' ? 4 : 4;
        const offsetX = Math.floor((poi.footprint.width - bldW) / 2) * tileSize;
        const offsetY = Math.floor((poi.footprint.height - bldH) / 2) * tileSize;
        buildingsToStamp.push({
          file,
          px: px + offsetX,
          py: py + offsetY,
          ySort: py + poi.footprint.height * tileSize
        });

        // Dressing for islet sanctuary/cottage: signpost and flowers
        const dressWaterLandmark = (): void => {
          if (file === 'poke_port_lighthouse_beacon.png') return;
          const signGx = poi.gridX + 1;
          const signGy = poi.gridY + poi.footprint.height - 1;
          if (
            signGx < W &&
            signGy < H &&
            continent.terrainMatrix[signGy]?.[signGx] === 'grass' &&
            !unifiedPathGrid[signGy]?.[signGx]
          ) {
            buildingsToStamp.push({
              file: 'poke_signpost_wood_small.png',
              px: signGx * tileSize,
              py: signGy * tileSize,
              ySort: (signGy + 1) * tileSize
            });
          }
          const flowerGx = poi.gridX + poi.footprint.width - 2;
          const flowerGy = poi.gridY + poi.footprint.height - 1;
          if (
            flowerGx < W &&
            flowerGy < H &&
            continent.terrainMatrix[flowerGy]?.[flowerGx] === 'grass' &&
            !unifiedPathGrid[flowerGy]?.[flowerGx]
          ) {
            buildingsToStamp.push({
              file: 'poke_flowers_red.png',
              px: flowerGx * tileSize,
              py: flowerGy * tileSize,
              ySort: (flowerGy + 1) * tileSize
            });
          }
        };

        dressWaterLandmark();
      }
    }
  }

  // Sort buildings North to South (Y ascending) so southern structures overlap northern roofs properly
  buildingsToStamp.sort((a, b) => a.ySort - b.ySort || a.px - b.px);
  return buildingsToStamp;
}
