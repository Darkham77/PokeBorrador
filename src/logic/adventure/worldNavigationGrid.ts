import { REGION_NAV_FLAGS } from '@/types/world/regionPackage';

export const NAV_FLAG_BLOCKED_SOLID = REGION_NAV_FLAGS.BLOCKED_SOLID;
export const NAV_FLAG_STREET = REGION_NAV_FLAGS.STREET;
export const NAV_FLAG_BRIDGE = REGION_NAV_FLAGS.BRIDGE;
export const NAV_FLAG_GATE_PORTAL = REGION_NAV_FLAGS.GATE_PORTAL;
export const NAV_FLAG_WATER = REGION_NAV_FLAGS.WATER;
export const NAV_FLAG_NPC = REGION_NAV_FLAGS.NPC;
export const NAV_FLAG_LEDGE_SOUTH = REGION_NAV_FLAGS.LEDGE_SOUTH;
export const NAV_FLAG_LEDGE_LATERAL =
  REGION_NAV_FLAGS.LEDGE_LATERAL_EAST | REGION_NAV_FLAGS.LEDGE_LATERAL_WEST;
export const NAV_FLAG_HM_CUT_GATE = REGION_NAV_FLAGS.HM_CUT_GATE;
export const NAV_FLAG_HM_STRENGTH_GATE = REGION_NAV_FLAGS.HM_STRENGTH_GATE;

export type HmGateObstacleKind = 'cut' | 'strength';

export interface WorldNavigationGrid {
  readonly width: number;
  readonly height: number;
  readonly flags: Uint16Array;
  readonly gateInteriorTileIds: ReadonlySet<number>;
  readonly lateralLedgeFacing: ReadonlyMap<number, 'east' | 'west'>;
  isInBounds(x: number, y: number): boolean;
  isSolidBlocked(x: number, y: number): boolean;
  isSolidExceptHmGate(x: number, y: number): boolean;
  getHmGateKind(x: number, y: number): HmGateObstacleKind | null;
  isStreet(x: number, y: number): boolean;
  isBridge(x: number, y: number): boolean;
  isGatePortal(x: number, y: number): boolean;
  isOpenWater(x: number, y: number): boolean;
  hasNpc(x: number, y: number): boolean;
  isStepAllowedByLedge(fromX: number, fromY: number, toX: number, toY: number): boolean;
}

export interface CreateWorldNavigationGridOptions {
  readonly width: number;
  readonly height: number;
  readonly flags: Uint16Array;
  readonly gateInteriorTileIds?: ReadonlySet<number>;
  readonly lateralLedgeFacing?: ReadonlyMap<number, 'east' | 'west'>;
}

const EMPTY_GATE_INTERIOR_SET: ReadonlySet<number> = new Set();
const EMPTY_LATERAL_LEDGE_MAP: ReadonlyMap<number, 'east' | 'west'> = new Map();

export function createWorldNavigationGridFromFlags(
  options: CreateWorldNavigationGridOptions
): WorldNavigationGrid {
  const { width, height, flags } = options;
  const gateInteriorTileIds = options.gateInteriorTileIds ?? EMPTY_GATE_INTERIOR_SET;
  const lateralLedgeFacing = options.lateralLedgeFacing ?? EMPTY_LATERAL_LEDGE_MAP;
  const isInBounds = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < width && y < height;
  const hmGateMask = NAV_FLAG_HM_CUT_GATE | NAV_FLAG_HM_STRENGTH_GATE;

  return {
    width,
    height,
    flags,
    gateInteriorTileIds,
    lateralLedgeFacing,
    isInBounds,
    isSolidBlocked: (x: number, y: number): boolean =>
      !isInBounds(x, y) || (flags[y * width + x]! & NAV_FLAG_BLOCKED_SOLID) !== 0,
    isSolidExceptHmGate: (x: number, y: number): boolean => {
      if (!isInBounds(x, y)) return true;
      const cellFlags = flags[y * width + x]!;
      return (cellFlags & NAV_FLAG_BLOCKED_SOLID) !== 0 && (cellFlags & hmGateMask) === 0;
    },
    getHmGateKind: (x: number, y: number): HmGateObstacleKind | null => {
      if (!isInBounds(x, y)) return null;
      const cellFlags = flags[y * width + x]!;
      if ((cellFlags & NAV_FLAG_HM_STRENGTH_GATE) !== 0) return 'strength';
      if ((cellFlags & NAV_FLAG_HM_CUT_GATE) !== 0) return 'cut';
      return null;
    },
    isStreet: (x: number, y: number): boolean =>
      isInBounds(x, y) && (flags[y * width + x]! & NAV_FLAG_STREET) !== 0,
    isBridge: (x: number, y: number): boolean =>
      isInBounds(x, y) && (flags[y * width + x]! & NAV_FLAG_BRIDGE) !== 0,
    isGatePortal: (x: number, y: number): boolean =>
      isInBounds(x, y) && (flags[y * width + x]! & NAV_FLAG_GATE_PORTAL) !== 0,
    isOpenWater: (x: number, y: number): boolean =>
      isInBounds(x, y) && (flags[y * width + x]! & NAV_FLAG_WATER) !== 0,
    hasNpc: (x: number, y: number): boolean =>
      isInBounds(x, y) && (flags[y * width + x]! & NAV_FLAG_NPC) !== 0,
    isStepAllowedByLedge: (fromX: number, fromY: number, toX: number, toY: number): boolean => {
      if (!isInBounds(toX, toY)) return false;
      const toIdx = toY * width + toX;
      const toFlags = flags[toIdx]!;
      if ((toFlags & NAV_FLAG_LEDGE_SOUTH) !== 0) {
        return toY > fromY;
      }
      if ((toFlags & REGION_NAV_FLAGS.LEDGE_LATERAL_WEST) !== 0 && !lateralLedgeFacing.has(toIdx)) {
        return toX < fromX;
      }
      if ((toFlags & NAV_FLAG_LEDGE_LATERAL) !== 0) {
        const facing = lateralLedgeFacing.get(toIdx) ?? 'east';
        return facing === 'east' ? toX > fromX : toX < fromX;
      }
      return true;
    }
  };
}
