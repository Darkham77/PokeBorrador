/**
 * test_aventura/logic/adventure/worldNavigationGrid.ts
 *
 * UNIFIED WORLD COLLISION & NAVIGABILITY BITMASK (SSoT)
 *
 * Compiles EVERY rendered physical layer of a Continent Studio world into a single
 * flat O(1) Uint16Array bitmask (2 bytes/tile = 320 KB for 400x400):
 *   - Solid obstacles (urban buildings, gate walls, maritime rocks, trees, cliffs,
 *     fences, solid props, map borders) strictly clear STREET and WATER flags.
 *   - Gatehouse doorway shafts (via resolveRouteGatePortalGeometry SSoT) carve clean
 *     passable portals through checkpoint buildings.
 *   - Static NPCs carry a high-cost avoidance flag (avoided cleanly without soft-locks).
 *   - One-way jumpable ledges enforce directional movement (can jump down, never climb up).
 */

import type { POINode, UrbanPropType } from '../../types/map/poiTypes.ts';
import {
  resolveRouteGatePortalGeometry,
  resolveSolidCaveAnchorY
} from '../map/canvasLandmarkRenderer.ts';
import type { ContinentMapResult } from '../map/continentGenerator.ts';
import type { MicroVignette } from '../map/microVignetteEngine.ts';
import type { WorldNpcPlacement } from '../map/parcelNpcComposer.ts';
import type { ProgressionObstacle } from '../map/progressionObstacleEngine.ts';
import type { LedgeRun } from '../map/routeLedgeEngine.ts';
import type { MaritimeRockObstacle } from '../map/routeNetworkEngine.ts';
import type { WaterTerrainKind } from '../map/waterAutotileEngine.ts';
import {
  IMPASSABLE_WILDERNESS_PROP_TYPES,
  isMountainCliffCell
} from '../map/wildernessBoundarySealing.ts';
import type { WildernessLayerResult } from '../map/wildernessVegetationEngine.ts';

export const NAV_FLAG_BLOCKED_SOLID = 1;
export const NAV_FLAG_STREET = 1 << 1;
const NAV_FLAG_BRIDGE = 1 << 2;
const NAV_FLAG_GATE_PORTAL = 1 << 3;
const NAV_FLAG_WATER = 1 << 4;
const NAV_FLAG_NPC = 1 << 5;
export const NAV_FLAG_LEDGE_SOUTH = 1 << 6;
export const NAV_FLAG_LEDGE_LATERAL = 1 << 7;
const NAV_FLAG_HM_CUT_GATE = 1 << 8;
const NAV_FLAG_HM_STRENGTH_GATE = 1 << 9;

export type HmGateObstacleKind = 'cut' | 'strength';

const GATE_DOORSTEP_APRON_SCAN_TILES = 6;
const FENCE_PREFAB_SUBSTRING = 'fence' as const;
const CYCLING_LANE_DECAL_PREFIX = 'poke_cycling_lane_' as const;

const SOLID_URBAN_PROP_TYPES: ReadonlySet<UrbanPropType> = new Set<UrbanPropType>([
  'tree',
  'rock',
  'statue',
  'fountain',
  'crates',
  'bench',
  'lamp',
  'mailbox',
  'signpost',
  'bush',
  'fence_h',
  'fence_v'
]);

export interface BuildWorldNavigationGridInput {
  readonly continent: Pick<
    ContinentMapResult,
    'width' | 'height' | 'terrainMatrix' | 'heightmap'
  > & {
    readonly resolvedMountain?: ContinentMapResult['resolvedMountain'];
    readonly placedStairs?: readonly { readonly x: number; readonly y: number }[];
    readonly transitableGrid?: ContinentMapResult['transitableGrid'];
    readonly strictTransitableMask?: ContinentMapResult['strictTransitableMask'];
  };
  readonly pois: readonly POINode[];
  readonly pathGrid?: readonly (readonly boolean[])[];
  readonly manualPathGrid?: readonly (readonly boolean[])[];
  readonly bridgeGrid?: readonly (readonly boolean[])[];
  readonly maritimeRockObstacles?: readonly MaritimeRockObstacle[];
  readonly wilderness?: WildernessLayerResult | null;
  readonly ledges?: readonly LedgeRun[];
  readonly progressionObstacles?: readonly ProgressionObstacle[];
  readonly microVignettes?: readonly MicroVignette[];
  readonly npcs?: readonly WorldNpcPlacement[];
}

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

function isWaterTerrain(kind: WaterTerrainKind | undefined): boolean {
  return kind === 'water';
}

function isWalkableDecorationProp(type: string, prefabFile: string): boolean {
  return type === 'flower' || prefabFile.startsWith(CYCLING_LANE_DECAL_PREFIX);
}

function setSolidCell(
  flags: Uint16Array,
  width: number,
  height: number,
  x: number,
  y: number
): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const idx = y * width + x;
  flags[idx] = (flags[idx]! | NAV_FLAG_BLOCKED_SOLID) & ~(NAV_FLAG_STREET | NAV_FLAG_WATER);
}

function markSolidRect(
  flags: Uint16Array,
  width: number,
  height: number,
  rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  preserveStreets = false
): void {
  const maxY = Math.min(height - 1, rect.y + rect.height - 1);
  const maxX = Math.min(width - 1, rect.x + rect.width - 1);
  for (let y = Math.max(0, rect.y); y <= maxY; y++) {
    for (let x = Math.max(0, rect.x); x <= maxX; x++) {
      if (preserveStreets && (flags[y * width + x]! & NAV_FLAG_STREET) !== 0) continue;
      setSolidCell(flags, width, height, x, y);
    }
  }
}

function fillGateDoorstepApron(
  doorstep: { readonly x: number; readonly y: number },
  sdx: number,
  sdy: number,
  dist: number,
  flags: Uint16Array,
  width: number
): void {
  for (let step = 1; step < dist; step++) {
    const sx = doorstep.x + sdx * step;
    const sy = doorstep.y + sdy * step;
    const sIdx = sy * width + sx;
    if ((flags[sIdx]! & NAV_FLAG_BLOCKED_SOLID) === 0) {
      flags[sIdx] = flags[sIdx]! | NAV_FLAG_STREET;
    }
  }
}

function bridgeGateDoorstepToStreet(
  doorstep: { readonly x: number; readonly y: number },
  orientation: 'vertical' | 'horizontal',
  flags: Uint16Array,
  width: number,
  height: number
): void {
  if (doorstep.x < 0 || doorstep.y < 0 || doorstep.x >= width || doorstep.y >= height) return;
  const dIdx = doorstep.y * width + doorstep.x;
  if ((flags[dIdx]! & NAV_FLAG_BLOCKED_SOLID) === 0) {
    flags[dIdx] = flags[dIdx]! | NAV_FLAG_STREET;
  }

  const scanDirs: readonly (readonly [number, number])[] =
    orientation === 'vertical'
      ? [
          [-1, 0],
          [1, 0]
        ]
      : [
          [0, -1],
          [0, 1]
        ];

  for (const [sdx, sdy] of scanDirs) {
    for (let dist = 1; dist <= GATE_DOORSTEP_APRON_SCAN_TILES; dist++) {
      const tx = doorstep.x + sdx * dist;
      const ty = doorstep.y + sdy * dist;
      if (tx < 0 || ty < 0 || tx >= width || ty >= height) break;
      const tFlags = flags[ty * width + tx]!;
      if ((tFlags & NAV_FLAG_BLOCKED_SOLID) !== 0) break;
      if ((tFlags & NAV_FLAG_STREET) !== 0) {
        fillGateDoorstepApron(doorstep, sdx, sdy, dist, flags, width);
        break;
      }
    }
  }
}

const SHORE_CARDINAL_DELTAS: readonly (readonly [number, number])[] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0]
];

function isTallGrassOrCoastalGrassLip(
  x: number,
  y: number,
  tallGrassGrid: readonly (readonly boolean[])[] | undefined,
  terrainMatrix: readonly (readonly WaterTerrainKind[])[]
): boolean {
  if (!tallGrassGrid) return false;
  if (tallGrassGrid[y]?.[x]) return true;
  let touchesTallGrass = false;
  let touchesShallowWater = false;
  for (const [dx, dy] of SHORE_CARDINAL_DELTAS) {
    const nx = x + dx;
    const ny = y + dy;
    if (tallGrassGrid[ny]?.[nx]) touchesTallGrass = true;
    if (isWaterTerrain(terrainMatrix[ny]?.[nx])) touchesShallowWater = true;
  }
  return touchesTallGrass && touchesShallowWater;
}

function stampBaseTerrainAndStreets(
  input: BuildWorldNavigationGridInput,
  flags: Uint16Array
): void {
  const { continent, pois, pathGrid, manualPathGrid, bridgeGrid, wilderness } = input;
  const { width, height } = continent;
  const transitableGrid = continent.transitableGrid;
  const tallGrassGrid = wilderness?.tallGrassGrid;
  const stairKeys = new Set<number>();
  for (const st of continent.placedStairs ?? []) {
    if (st.x >= 0 && st.y >= 0 && st.x < width && st.y < height) {
      stairKeys.add(st.y * width + st.x);
    }
  }

  for (let y = 0; y < height; y++) {
    const tRow = continent.terrainMatrix[y];
    const pRow = pathGrid?.[y];
    const mRow = manualPathGrid?.[y];
    const bRow = bridgeGrid?.[y];
    const trRow = transitableGrid?.[y];
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        flags[idx] = NAV_FLAG_BLOCKED_SOLID;
        continue;
      }
      const isRoadOrBridge = Boolean(bRow?.[x] || pRow?.[x] || mRow?.[x] || stairKeys.has(idx));
      const isDeepOcean = !bRow?.[x] && tRow?.[x] === 'water_deep';
      const isShallowWater = !bRow?.[x] && isWaterTerrain(tRow?.[x]);
      if (continent.strictTransitableMask && trRow !== undefined && !trRow[x]) {
        flags[idx] = NAV_FLAG_BLOCKED_SOLID;
        continue;
      }
      const isTallGrassLip =
        !isDeepOcean &&
        !isShallowWater &&
        isTallGrassOrCoastalGrassLip(x, y, tallGrassGrid, continent.terrainMatrix);
      const isOutsideBoxes =
        trRow !== undefined && !trRow[x] && !isTallGrassLip && !isRoadOrBridge && !isShallowWater;
      if (isOutsideBoxes || isDeepOcean) {
        flags[idx] = NAV_FLAG_BLOCKED_SOLID;
        continue;
      }
      if (
        !isRoadOrBridge &&
        continent.resolvedMountain &&
        isMountainCliffCell(
          { heightmap: continent.heightmap, resolvedMountain: continent.resolvedMountain },
          x,
          y,
          stairKeys.has(idx)
        )
      ) {
        flags[idx] = NAV_FLAG_BLOCKED_SOLID;
        continue;
      }
      let cell = 0;
      if (bRow?.[x]) {
        cell |= NAV_FLAG_BRIDGE | NAV_FLAG_STREET;
      } else if (isWaterTerrain(tRow?.[x])) {
        cell |= NAV_FLAG_WATER;
      }
      if (pRow?.[x] || mRow?.[x] || stairKeys.has(idx)) {
        cell |= NAV_FLAG_STREET;
      }
      flags[idx] = cell;
    }
  }

  for (const poi of pois) {
    const layout = poi.urbanLayout;
    if (!layout) continue;
    for (const c of layout.internalStreets) {
      if (c.x > 0 && c.y > 0 && c.x < width - 1 && c.y < height - 1) {
        flags[c.y * width + c.x] = flags[c.y * width + c.x]! | NAV_FLAG_STREET;
      }
    }
    for (const c of layout.pavedPlazaCells) {
      if (c.x > 0 && c.y > 0 && c.x < width - 1 && c.y < height - 1) {
        flags[c.y * width + c.x] = flags[c.y * width + c.x]! | NAV_FLAG_STREET;
      }
    }
  }

  for (const prop of wilderness?.props ?? []) {
    if (!prop.prefabFile.startsWith(CYCLING_LANE_DECAL_PREFIX)) continue;
    if (prop.x <= 0 || prop.y <= 0 || prop.x >= width - 1 || prop.y >= height - 1) continue;
    const idx = prop.y * width + prop.x;
    const cellFlags = flags[idx]!;
    if ((cellFlags & (NAV_FLAG_BLOCKED_SOLID | NAV_FLAG_WATER)) === 0) {
      flags[idx] = cellFlags | NAV_FLAG_STREET;
    }
  }
}

function stampSolidObstacles(input: BuildWorldNavigationGridInput, flags: Uint16Array): void {
  const {
    continent,
    pois,
    wilderness,
    maritimeRockObstacles,
    progressionObstacles,
    microVignettes
  } = input;
  const { width, height } = continent;

  // 1. Urban buildings & impassable urban props (everything physical except flowers/cycling decals)
  for (const poi of pois) {
    for (const b of poi.urbanLayout?.buildings ?? []) {
      markSolidRect(flags, width, height, b, false);
    }
    for (const prop of poi.urbanLayout?.props ?? []) {
      const isSolid =
        !isWalkableDecorationProp(prop.type, prop.prefabFile) &&
        (SOLID_URBAN_PROP_TYPES.has(prop.type) ||
          IMPASSABLE_WILDERNESS_PROP_TYPES.has(prop.type) ||
          prop.prefabFile.includes(FENCE_PREFAB_SUBSTRING));
      if (isSolid) {
        setSolidCell(flags, width, height, prop.x, prop.y);
      }
    }
  }

  // 2. Wilderness trees & impassable wilderness props (including signposts & lamps)
  // Note: tree canopies may visually overhang painted roads; preserve street under canopy but block trunks/roots.
  if (wilderness) {
    for (const tree of wilderness.trees) {
      markSolidRect(flags, width, height, tree, true);
    }
    for (const prop of wilderness.props) {
      if (!isWalkableDecorationProp(prop.type, prop.prefabFile)) {
        setSolidCell(flags, width, height, prop.x, prop.y);
      }
    }
  }

  // 2b. Micro-vignettes (fountains, benches, lamps, planters, crates)
  for (const vig of microVignettes ?? []) {
    for (const prop of vig.props) {
      if (!isWalkableDecorationProp(prop.type, prop.prefabFile)) {
        setSolidCell(flags, width, height, prop.x, prop.y);
      }
    }
  }

  // 2c. HM progression obstacles (Cuttable trees, Strength boulders & flanking bushes)
  for (const obs of progressionObstacles ?? []) {
    markSolidRect(flags, width, height, obs, false);
    const hmFlag =
      obs.type === 'strength_boulder' ? NAV_FLAG_HM_STRENGTH_GATE : NAV_FLAG_HM_CUT_GATE;
    for (let dy = 0; dy < obs.height; dy++) {
      for (let dx = 0; dx < obs.width; dx++) {
        const ox = obs.x + dx;
        const oy = obs.y + dy;
        if (ox >= 0 && oy >= 0 && ox < width && oy < height) {
          const idx = oy * width + ox;
          flags[idx] = flags[idx]! | hmFlag;
        }
      }
    }
    for (const fp of obs.flankingProps ?? []) {
      setSolidCell(flags, width, height, fp.x, fp.y);
    }
  }

  // 3. Maritime rock obstacles (strictly clear WATER so Red never surfs over sea rocks)
  for (const rock of maritimeRockObstacles ?? []) {
    setSolidCell(flags, width, height, rock.x, rock.y);
  }

  // 4. Keep cave entrance standing tiles (directly below cliff mouth) unblocked
  // and ensure a clear 1-tile doorstep corridor south to the adjacent walkable ground/road.
  for (const poi of pois) {
    if (poi.type !== 'cave_entrance') continue;
    const snappedY = resolveSolidCaveAnchorY(continent.heightmap, poi.gridX, poi.gridY);
    const standY = snappedY !== null ? snappedY + 1 : poi.gridY;
    if (poi.gridX <= 0 || standY <= 0 || poi.gridX >= width - 1 || standY >= height - 1) continue;
    const standIdx = standY * width + poi.gridX;
    flags[standIdx] = (flags[standIdx]! & ~NAV_FLAG_BLOCKED_SOLID) | NAV_FLAG_STREET;
    for (let dy = 1; dy <= GATE_DOORSTEP_APRON_SCAN_TILES; dy++) {
      const ty = standY + dy;
      if (ty >= height - 1) break;
      const tIdx = ty * width + poi.gridX;
      if ((flags[tIdx]! & NAV_FLAG_BLOCKED_SOLID) === 0) break;
      flags[tIdx] = (flags[tIdx]! & ~NAV_FLAG_BLOCKED_SOLID) | NAV_FLAG_STREET;
    }
  }
}

function stampGatePortals(
  pois: readonly POINode[],
  flags: Uint16Array,
  width: number,
  height: number
): Set<number> {
  const gateInteriorTileIds = new Set<number>();

  for (const poi of pois) {
    if (poi.type !== 'route_gate') continue;
    const portal = resolveRouteGatePortalGeometry(poi);
    const localPortalKeys = new Set<number>();

    for (const pt of portal.portalTiles) {
      if (pt.x > 0 && pt.y > 0 && pt.x < width - 1 && pt.y < height - 1) {
        const idx = pt.y * width + pt.x;
        localPortalKeys.add(idx);
        flags[idx] =
          (flags[idx]! & ~NAV_FLAG_BLOCKED_SOLID) | NAV_FLAG_GATE_PORTAL | NAV_FLAG_STREET;
      }
    }

    const { bounds } = portal;
    for (let y = Math.max(0, bounds.minY); y <= Math.min(height - 1, bounds.maxY); y++) {
      for (let x = Math.max(0, bounds.minX); x <= Math.min(width - 1, bounds.maxX); x++) {
        const idx = y * width + x;
        gateInteriorTileIds.add(idx);
        if (!localPortalKeys.has(idx)) {
          setSolidCell(flags, width, height, x, y);
        }
      }
    }

    for (const doorstep of portal.doorstepTiles) {
      bridgeGateDoorstepToStreet(doorstep, portal.orientation, flags, width, height);
    }
  }

  return gateInteriorTileIds;
}

function stampNpcsAndLedges(
  input: BuildWorldNavigationGridInput,
  flags: Uint16Array
): Map<number, 'east' | 'west'> {
  const { width, height } = input.continent;
  const lateralLedgeFacing = new Map<number, 'east' | 'west'>();

  for (const npc of input.npcs ?? []) {
    if (npc.x > 0 && npc.y > 0 && npc.x < width - 1 && npc.y < height - 1) {
      const idx = npc.y * width + npc.x;
      flags[idx] = flags[idx]! | NAV_FLAG_NPC;
    }
  }

  for (const ledge of input.ledges ?? []) {
    for (const cell of ledge.cells) {
      if (cell.x <= 0 || cell.y <= 0 || cell.x >= width - 1 || cell.y >= height - 1) continue;
      const idx = cell.y * width + cell.x;
      if (ledge.facing === 'south') {
        flags[idx] = flags[idx]! | NAV_FLAG_LEDGE_SOUTH;
      } else {
        flags[idx] = flags[idx]! | NAV_FLAG_LEDGE_LATERAL;
        lateralLedgeFacing.set(idx, ledge.facing);
      }
    }
  }

  return lateralLedgeFacing;
}

/**
 * Builds the authoritative O(1) WorldNavigationGrid bitmask for any generated,
 * canonical, edited, or imported Continent Studio world.
 */
export function buildWorldNavigationGrid(
  input: BuildWorldNavigationGridInput
): WorldNavigationGrid {
  const { width, height } = input.continent;
  const flags = new Uint16Array(width * height);

  stampBaseTerrainAndStreets(input, flags);
  stampSolidObstacles(input, flags);
  const gateInteriorTileIds = stampGatePortals(input.pois, flags, width, height);
  const lateralLedgeFacing = stampNpcsAndLedges(input, flags);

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
      if ((toFlags & NAV_FLAG_LEDGE_LATERAL) !== 0) {
        const facing = lateralLedgeFacing.get(toIdx);
        if (facing === 'east') return toX > fromX;
        if (facing === 'west') return toX < fromX;
      }
      return true;
    }
  };
}
