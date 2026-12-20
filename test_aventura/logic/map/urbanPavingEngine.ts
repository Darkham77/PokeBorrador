/**
 * src/logic/map/urbanPavingEngine.ts
 *
 * URBAN PAVING & CURB CLEARANCE ENGINE (PHASE 3)
 *
 * Enforces authentic GBA urban paving and curb boundary management:
 *   1. Assigns canonical slate cobblestone asphalt ('poke_road_asphalt') to vehicular avenues.
 *   2. Assigns authentic cobblestone pavement ('poke_stone_plaza_center') to pedestrian concourses and sidewalks.
 *   3. Eradicates the monolithic flat white/gray slab.
 *   4. Computes directional stone curbs ('poke_curb_n/s/w/e') between sidewalks and avenues.
 *   5. Curb Clearance Invariant: Explicitly omits curbs in front of all building entrances
 *      (doorX, doorY + 1) and pedestrian crosswalks, guaranteeing unobstructed passage.
 */

import type {
  POINode,
  POIType,
  SettlementCurbPlacement,
  UrbanPropPlacement
} from '../../types/map/poiTypes.ts';
import { getAssetFilename } from './canonicalAssetsRegistry.ts';
import type { ContinentMapResult } from './continentGenerator.ts';
import { resolveNaturalBushPrefab } from './wildernessBoundarySealing.ts';
import type { TreePlacement, WildernessPropPlacement } from './wildernessVegetationEngine.ts';

export interface UrbanCurbOptions {
  readonly pavedPlazaCells: readonly { readonly x: number; readonly y: number }[];
  readonly internalStreets: readonly { readonly x: number; readonly y: number }[];
  readonly reservedClearance: ReadonlySet<string>;
  readonly crosswalkKeys?: ReadonlySet<string>;
}

/**
 * Returns the primary sprite filename for vehicular avenues or rural roads.
 */
export function getCanonicalUrbanRoadTile(type: POIType): string {
  if (type === 'town') {
    return 'poke_sand_water_center.png';
  }
  return getAssetFilename('poke_road_asphalt');
}

/**
 * Computes stone curb placements between sidewalks and vehicular avenues,
 * strictly enforcing the Curb Clearance Invariant.
 */
export function computeUrbanCurbs(options: UrbanCurbOptions): SettlementCurbPlacement[] {
  const { pavedPlazaCells, internalStreets, reservedClearance, crosswalkKeys } = options;

  const streetSet = new Set<string>();
  for (const s of internalStreets) {
    streetSet.add(`${s.x}_${s.y}`);
  }

  const curbs: SettlementCurbPlacement[] = [];

  for (const cell of pavedPlazaCells) {
    const key = `${cell.x}_${cell.y}`;

    // Curb Clearance Invariant: never stamp curbs on doorsteps, aprons, or crosswalks
    if (reservedClearance.has(key) || crosswalkKeys?.has(key)) {
      continue;
    }

    // Check 4 cardinal neighbors for road adjacency
    const neighbors = [
      { dx: 0, dy: -1, dir: 'n' as const, curbId: 'poke_curb_n' },
      { dx: 0, dy: 1, dir: 's' as const, curbId: 'poke_curb_s' },
      { dx: -1, dy: 0, dir: 'w' as const, curbId: 'poke_curb_w' },
      { dx: 1, dy: 0, dir: 'e' as const, curbId: 'poke_curb_e' }
    ];

    for (const { dx, dy, dir, curbId } of neighbors) {
      const nx = cell.x + dx;
      const ny = cell.y + dy;
      const nKey = `${nx}_${ny}`;

      // Only place a curb if the neighbor is a vehicular street and not a cleared crosswalk
      if (streetSet.has(nKey) && !reservedClearance.has(nKey) && !crosswalkKeys?.has(nKey)) {
        curbs.push({
          x: cell.x,
          y: cell.y,
          direction: dir,
          curbTile: getAssetFilename(curbId)
        });
        // One curb per cell is sufficient for the primary street-facing side
        break;
      }
    }
  }

  return curbs;
}

/**
 * Removes isolated 1x1 fence segments that lack any cardinally adjacent fence neighbor.
 */
export function filterIsolatedUrbanFences(
  props: readonly UrbanPropPlacement[]
): UrbanPropPlacement[] {
  const fenceKeys = new Set<string>();
  for (const prop of props) {
    if (prop.prefabFile.includes('fence')) {
      fenceKeys.add(`${prop.x}_${prop.y}`);
    }
  }
  return props.filter((prop) => {
    if (!prop.prefabFile.includes('fence')) return true;
    return (
      fenceKeys.has(`${prop.x - 1}_${prop.y}`) ||
      fenceKeys.has(`${prop.x + 1}_${prop.y}`) ||
      fenceKeys.has(`${prop.x}_${prop.y - 1}`) ||
      fenceKeys.has(`${prop.x}_${prop.y + 1}`)
    );
  });
}

const MIN_URBAN_FENCE_COMPONENT_SIZE = 3 as const;

function hasUrbanFenceGeologicalCollision(
  x: number,
  y: number,
  continent: ContinentMapResult,
  boulderKeys: ReadonlySet<string>,
  poiElevation = 0
): boolean {
  if (boulderKeys.has(`${x}_${y}`)) return true;
  if ((continent.heightmap[y]?.[x] ?? 0) !== poiElevation) return true;
  if (continent.resolvedMountain.occupiedFootCells[y]?.[x]) return true;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const terr = continent.terrainMatrix[y + dy]?.[x + dx];
      if (terr === 'water' || terr === 'water_deep') return true;
    }
  }
  return false;
}

function collectValidUrbanFenceKeys(props: readonly UrbanPropPlacement[]): ReadonlySet<string> {
  const fenceKeys = new Set<string>();
  for (const prop of props) {
    if (prop.prefabFile.includes('fence')) {
      fenceKeys.add(`${prop.x}_${prop.y}`);
    }
  }
  const kept = new Set<string>();
  const visited = new Set<string>();
  const CARDINALS: readonly (readonly [number, number])[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ];

  for (const prop of props) {
    if (!prop.prefabFile.includes('fence')) continue;
    const startKey = `${prop.x}_${prop.y}`;
    if (visited.has(startKey)) continue;
    visited.add(startKey);

    const component: string[] = [];
    const queue: { x: number; y: number }[] = [{ x: prop.x, y: prop.y }];
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head]!;
      const curKey = `${cur.x}_${cur.y}`;
      component.push(curKey);
      for (const [dx, dy] of CARDINALS) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const nKey = `${nx}_${ny}`;
        if (fenceKeys.has(nKey) && !visited.has(nKey)) {
          visited.add(nKey);
          queue.push({ x: nx, y: ny });
        }
      }
    }

    if (component.length >= MIN_URBAN_FENCE_COMPONENT_SIZE) {
      for (const k of component) kept.add(k);
    }
  }
  return kept;
}

function resolveFenceReplacementBush(continent: ContinentMapResult, x: number, y: number): string {
  return resolveNaturalBushPrefab(continent.macroBiomes?.biomeGrid[y]?.[x], x, y);
}

const ANCHORED_URBAN_PROP_TYPES: ReadonlySet<UrbanPropPlacement['type']> = new Set<
  UrbanPropPlacement['type']
>(['bench', 'flower', 'signpost']);

const URBAN_ANCHORED_SETTLEMENT_TYPES: ReadonlySet<POIType> = new Set<POIType>([
  'town',
  'city',
  'metropolis',
  'pokemon_league'
]);

const MAX_URBAN_PLAZA_DISTANCE_TO_BUILDING = 6 as const;

function pruneGhostPlazaCells(
  plazaCells: readonly { readonly x: number; readonly y: number }[],
  buildings: readonly {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }[]
): readonly { readonly x: number; readonly y: number }[] {
  if (plazaCells.length === 0) return plazaCells;
  if (buildings.length === 0) return [];
  return plazaCells.filter((cell) => {
    for (const b of buildings) {
      const clampedX = Math.max(b.x, Math.min(cell.x, b.x + b.width - 1));
      const clampedY = Math.max(b.y, Math.min(cell.y, b.y + b.height - 1));
      if (
        Math.abs(cell.x - clampedX) + Math.abs(cell.y - clampedY) <=
        MAX_URBAN_PLAZA_DISTANCE_TO_BUILDING
      ) {
        return true;
      }
    }
    return false;
  });
}

/**
 * Anchors urban street furniture (`bench`, `flower`, `signpost`) strictly within 1 Chebyshev cell
 * of verified urban streets, plazas, or building footprints, pruning rural-grass orphan props
 * and stranded ghost cobblestone plaza cells far from surviving buildings.
 */
export function anchorUrbanPropsToStreetsAndYards(pois: readonly POINode[]): POINode[] {
  return pois.map((poi) => {
    if (!URBAN_ANCHORED_SETTLEMENT_TYPES.has(poi.type) || !poi.urbanLayout) return poi;
    const layout = poi.urbanLayout;
    const cleanedPlazaCells = pruneGhostPlazaCells(
      layout.pavedPlazaCells ?? [],
      layout.buildings ?? []
    );

    const anchorKeys = new Set<string>();
    for (const st of layout.internalStreets ?? []) {
      anchorKeys.add(`${st.x}_${st.y}`);
    }
    for (const pz of cleanedPlazaCells) {
      anchorKeys.add(`${pz.x}_${pz.y}`);
    }
    for (const b of layout.buildings ?? []) {
      for (let by = b.y; by < b.y + b.height; by++) {
        for (let bx = b.x; bx < b.x + b.width; bx++) {
          anchorKeys.add(`${bx}_${by}`);
        }
      }
    }

    const anchoredProps = layout.props.filter((prop) => {
      if (!ANCHORED_URBAN_PROP_TYPES.has(prop.type)) return true;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (anchorKeys.has(`${prop.x + dx}_${prop.y + dy}`)) {
            return true;
          }
        }
      }
      return false;
    });

    if (
      anchoredProps.length === layout.props.length &&
      cleanedPlazaCells.length === (layout.pavedPlazaCells ?? []).length
    ) {
      return poi;
    }
    return {
      ...poi,
      urbanLayout: {
        ...layout,
        pavedPlazaCells: cleanedPlazaCells,
        props: anchoredProps
      }
    };
  });
}

/**
 * Strips non-gatehouse urban fences colliding with cliffs, water, caves, or boulders,
 * fragmented < 3-tile dangling urban fence stubs, and any 1x1 orphan fences
 * left in wilderness boundary seals after urban cleanup.
 */
export function sanitizeContinentalUrbanFences(
  pois: readonly POINode[],
  continent: ContinentMapResult,
  wildernessProps: readonly WildernessPropPlacement[]
): { readonly pois: POINode[]; readonly wildernessProps: WildernessPropPlacement[] } {
  const boulderKeys = new Set<string>();
  for (const p of wildernessProps) {
    if (p.type === 'boulder') boulderKeys.add(`${p.x}_${p.y}`);
  }
  for (const poi of pois) {
    if (poi.type === 'cave_entrance') {
      for (let cy = poi.gridY; cy < poi.gridY + poi.footprint.height; cy++) {
        for (let cx = poi.gridX; cx < poi.gridX + poi.footprint.width; cx++) {
          boulderKeys.add(`${cx}_${cy}`);
        }
      }
    }
    for (const p of poi.urbanLayout?.props ?? []) {
      if (p.type === 'rock' || p.prefabFile.includes('boulder')) {
        boulderKeys.add(`${p.x}_${p.y}`);
      }
    }
  }

  const sanitizedPois = pois.map((poi) => {
    const layout = poi.urbanLayout;
    if (!layout || layout.props.length === 0 || poi.type === 'route_gate') return poi;

    const collisionFree: UrbanPropPlacement[] = layout.props.map((prop) => {
      if (!prop.prefabFile.includes('fence')) return prop;
      if (
        !hasUrbanFenceGeologicalCollision(prop.x, prop.y, continent, boulderKeys, poi.elevation)
      ) {
        return prop;
      }
      return {
        ...prop,
        type: 'bush' as const,
        prefabFile: resolveFenceReplacementBush(continent, prop.x, prop.y)
      };
    });
    const validFenceKeys = collectValidUrbanFenceKeys(collisionFree);
    const cleanedProps: UrbanPropPlacement[] = collisionFree
      .map((prop) => {
        if (!prop.prefabFile.includes('fence') || validFenceKeys.has(`${prop.x}_${prop.y}`)) {
          return prop;
        }
        return {
          ...prop,
          type: 'bush' as const,
          prefabFile: resolveFenceReplacementBush(continent, prop.x, prop.y)
        };
      })
      .filter((prop) => {
        const onBeachSand = continent.terrainMatrix[prop.y]?.[prop.x] === 'sand';
        if (!onBeachSand) return true;
        return prop.type !== 'fence_h' && prop.type !== 'fence_v' && prop.type !== 'bush';
      });

    return {
      ...poi,
      urbanLayout: {
        ...layout,
        props: cleanedProps
      }
    };
  });

  // Unified 4-connected fence component validation across urban + wilderness fences
  // Any non-gatehouse fence chain shorter than 3 tiles is downgraded to a natural bush on grass
  const gateZoneKeys = new Set<string>();
  for (const poi of sanitizedPois) {
    if (poi.type !== 'route_gate') continue;
    for (let gy = poi.gridY - 4; gy <= poi.gridY + poi.footprint.height + 4; gy++) {
      for (let gx = poi.gridX - 4; gx <= poi.gridX + poi.footprint.width + 4; gx++) {
        gateZoneKeys.add(`${gx}_${gy}`);
      }
    }
  }

  const allNonGateFenceCoords = new Map<string, { x: number; y: number }>();
  for (const poi of sanitizedPois) {
    if (poi.type === 'route_gate') continue;
    for (const prop of poi.urbanLayout?.props ?? []) {
      if (prop.prefabFile.includes('fence') || prop.type === 'fence_h' || prop.type === 'fence_v') {
        allNonGateFenceCoords.set(`${prop.x}_${prop.y}`, { x: prop.x, y: prop.y });
      }
    }
  }
  for (const prop of wildernessProps) {
    const onSand = continent.terrainMatrix[prop.y]?.[prop.x] === 'sand';
    if (
      !onSand &&
      (prop.prefabFile.includes('fence') || prop.type === 'fence_h' || prop.type === 'fence_v')
    ) {
      allNonGateFenceCoords.set(`${prop.x}_${prop.y}`, { x: prop.x, y: prop.y });
    }
  }

  const FENCE_CARDINALS: readonly (readonly [number, number])[] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ] as const;
  const validCombinedFenceKeys = new Set<string>();
  const visitedFences = new Set<string>();
  for (const [startKey, startPt] of allNonGateFenceCoords.entries()) {
    if (visitedFences.has(startKey)) continue;
    const queue: { x: number; y: number }[] = [startPt];
    const comp: string[] = [];
    visitedFences.add(startKey);
    let nearGate = false;
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head]!;
      const curKey = `${cur.x}_${cur.y}`;
      comp.push(curKey);
      if (gateZoneKeys.has(curKey)) nearGate = true;
      for (const [dx, dy] of FENCE_CARDINALS) {
        const nk = `${cur.x + dx}_${cur.y + dy}`;
        const nb = allNonGateFenceCoords.get(nk);
        if (nb && !visitedFences.has(nk)) {
          visitedFences.add(nk);
          queue.push(nb);
        }
      }
    }
    if (nearGate || comp.length >= MIN_URBAN_FENCE_COMPONENT_SIZE) {
      for (const k of comp) validCombinedFenceKeys.add(k);
    }
  }

  const finalSanitizedPois = sanitizedPois.map((poi) => {
    if (poi.type === 'route_gate' || !poi.urbanLayout || poi.urbanLayout.props.length === 0) {
      return poi;
    }
    const nextProps = poi.urbanLayout.props.map((prop) => {
      const isFence =
        prop.prefabFile.includes('fence') || prop.type === 'fence_h' || prop.type === 'fence_v';
      if (!isFence || validCombinedFenceKeys.has(`${prop.x}_${prop.y}`)) return prop;
      return {
        ...prop,
        type: 'bush' as const,
        prefabFile: resolveFenceReplacementBush(continent, prop.x, prop.y)
      };
    });
    return {
      ...poi,
      urbanLayout: {
        ...poi.urbanLayout,
        props: nextProps
      }
    };
  });

  // Remove any wilderness bush occupying the exact same tile as a compiled Parcel City Fence
  const urbanFenceKeySet = new Set<string>();
  for (const poi of finalSanitizedPois) {
    for (const prop of poi.urbanLayout?.props ?? []) {
      if (prop.prefabFile.includes('fence') || prop.type === 'fence_h' || prop.type === 'fence_v') {
        urbanFenceKeySet.add(`${prop.x}_${prop.y}`);
      }
    }
  }

  const sanitizedWildernessProps = wildernessProps
    .filter((prop) => !(prop.type === 'bush' && urbanFenceKeySet.has(`${prop.x}_${prop.y}`)))
    .map((prop) => {
      const onBeachSand = continent.terrainMatrix[prop.y]?.[prop.x] === 'sand';
      if (
        onBeachSand &&
        (prop.type === 'fence_h' || prop.type === 'fence_v' || prop.type === 'bush')
      ) {
        return {
          ...prop,
          type: 'boulder' as const,
          prefabFile: 'poke_rock_boulder_mossy_1.png'
        };
      }
      const isFence =
        prop.prefabFile.includes('fence') || prop.type === 'fence_h' || prop.type === 'fence_v';
      if (!isFence || validCombinedFenceKeys.has(`${prop.x}_${prop.y}`)) return prop;
      return {
        ...prop,
        type: 'bush' as const,
        prefabFile: resolveFenceReplacementBush(continent, prop.x, prop.y)
      };
    });

  return { pois: finalSanitizedPois, wildernessProps: sanitizedWildernessProps };
}

const TALL_GRASS_CARDINAL_DELTAS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;
const MIN_TALL_GRASS_PATCH_CELLS = 6 as const;

function pruneTinyTallGrassSlivers(tallGrassGrid: boolean[][]): void {
  const H = tallGrassGrid.length;
  const W = H > 0 ? tallGrassGrid[0]!.length : 0;
  const visited: boolean[][] = Array.from({ length: H }, () => Array(W).fill(false));
  const collectTallGrassComponent = (startX: number, startY: number): [number, number][] => {
    const comp: [number, number][] = [];
    const queue: [number, number][] = [[startX, startY]];
    visited[startY]![startX] = true;
    for (let head = 0; head < queue.length; head++) {
      const [cx, cy] = queue[head]!;
      comp.push([cx, cy]);
      for (const [dx, dy] of TALL_GRASS_CARDINAL_DELTAS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
        if (tallGrassGrid[ny]![nx] && !visited[ny]![nx]) {
          visited[ny]![nx] = true;
          queue.push([nx, ny]);
        }
      }
    }
    return comp;
  };

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!tallGrassGrid[y]![x] || visited[y]![x]) continue;
      const comp = collectTallGrassComponent(x, y);
      if (comp.length < MIN_TALL_GRASS_PATCH_CELLS) {
        for (const [cx, cy] of comp) {
          tallGrassGrid[cy]![cx] = false;
        }
      }
    }
  }
}

/**
 * Eliminates tall-grass/bush 1-to-1 checkerboard artifacts after fence sanitization:
 *   - Any tallGrass cell overlapped by a prop is cleared.
 *   - Any decorative bush on transitable ground sandwiched by >= 2 tallGrass neighbors is removed.
 *   - Any hermetic boundary-sealing bush sandwiched by >= 2 tallGrass neighbors trims its bordering
 *     tallGrass cells so tall grass stays a clean contiguous patch without breaking the seal.
 *   - Any tall grass patch shrunk below 6 cells is pruned cleanly so zero tiny slivers remain.
 */
export function resolveTallGrassBushSandwiches(
  tallGrassGrid: boolean[][],
  props: readonly WildernessPropPlacement[],
  transitableGrid?: readonly (readonly boolean[])[]
): WildernessPropPlacement[] {
  const kept: WildernessPropPlacement[] = [];
  let trimmedTallGrass = false;
  const trimAdjacentTallGrass = (px: number, py: number): boolean => {
    let trimmed = false;
    for (const [dx, dy] of TALL_GRASS_CARDINAL_DELTAS) {
      const ny = py + dy;
      const nx = px + dx;
      if (!tallGrassGrid[ny]?.[nx]) continue;
      tallGrassGrid[ny][nx] = false;
      trimmed = true;
    }
    return trimmed;
  };
  for (const p of props) {
    if (tallGrassGrid[p.y]?.[p.x]) {
      tallGrassGrid[p.y]![p.x] = false;
      trimmedTallGrass = true;
    }
    if (p.type === 'bush') {
      let adjTallGrass = 0;
      for (const [dx, dy] of TALL_GRASS_CARDINAL_DELTAS) {
        if (tallGrassGrid[p.y + dy]?.[p.x + dx]) adjTallGrass++;
      }
      if (adjTallGrass >= 2) {
        if (!transitableGrid || transitableGrid[p.y]?.[p.x]) {
          continue;
        }
        if (trimAdjacentTallGrass(p.x, p.y)) {
          trimmedTallGrass = true;
        }
      }
    }
    kept.push(p);
  }
  if (trimmedTallGrass) {
    pruneTinyTallGrassSlivers(tallGrassGrid);
  }
  return kept;
}

const PARCEL_FENCE_SETTLEMENT_TYPES: ReadonlySet<POIType> = new Set<POIType>([
  'town',
  'city',
  'metropolis'
]);
const PARCEL_FENCE_TREE_TRUNK_ROWS = 2 as const;

function buildTreeCanopyBlockSet(trees: readonly TreePlacement[]): Set<string> {
  const blocked = new Set<string>();
  for (const t of trees) {
    const overhang = Math.max(0, t.height - PARCEL_FENCE_TREE_TRUNK_ROWS);
    const minY = t.y - overhang;
    const maxY = t.y + PARCEL_FENCE_TREE_TRUNK_ROWS - 1;
    for (let cy = minY; cy <= maxY; cy++) {
      for (let cx = t.x; cx < t.x + t.width; cx++) {
        blocked.add(`${cx}_${cy}`);
      }
    }
  }
  return blocked;
}

function isParcelFenceCellNearCoastOrRoad(
  x: number,
  y: number,
  continent: ContinentMapResult,
  pathGrid: readonly (readonly boolean[])[],
  bridgeGrid: readonly (readonly boolean[])[]
): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      const t = continent.terrainMatrix[ny]?.[nx];
      if (!t || t === 'water' || t === 'water_deep' || t === 'sand') return true;
      if (pathGrid[ny]?.[nx] || bridgeGrid[ny]?.[nx]) return true;
    }
  }
  return false;
}

function resolveParcelFenceSprite(
  x: number,
  y: number,
  maxX: number,
  minY: number,
  maxY: number,
  validKeys: ReadonlySet<string>
): { readonly type: 'fence_h' | 'fence_v'; readonly prefabFile: string } {
  const hasN = validKeys.has(`${x}_${y - 1}`);
  const hasS = validKeys.has(`${x}_${y + 1}`);
  const hasW = validKeys.has(`${x - 1}_${y}`);
  const hasE = validKeys.has(`${x + 1}_${y}`);

  if (hasE && hasS && !hasW && !hasN) {
    return { type: 'fence_h', prefabFile: 'poke_fence_white_corner_tl.png' };
  }
  if (hasW && hasS && !hasE && !hasN) {
    return { type: 'fence_h', prefabFile: 'poke_fence_white_corner_tr.png' };
  }
  if (hasE && hasN && !hasW && !hasS) {
    return { type: 'fence_h', prefabFile: 'poke_fence_white_corner_bl.png' };
  }
  if (hasW && hasN && !hasE && !hasS) {
    return { type: 'fence_h', prefabFile: 'poke_fence_white_corner_br.png' };
  }
  if (y === minY || y === maxY) {
    return { type: 'fence_h', prefabFile: 'poke_fence_white_h_mid.png' };
  }
  if (x === maxX) {
    return { type: 'fence_v', prefabFile: 'poke_fence_white_v_right.png' };
  }
  return { type: 'fence_v', prefabFile: 'poke_fence_white_v_left.png' };
}

function collectParcelPerimeterCandidates(
  poi: POINode,
  continent: ContinentMapResult,
  pathGrid: readonly (readonly boolean[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  treeBlocked: ReadonlySet<string>,
  allPois: readonly POINode[],
  boulderKeys: ReadonlySet<string>
): { readonly x: number; readonly y: number }[] {
  const layout = poi.urbanLayout;
  if (!layout) return [];
  const minX = poi.gridX;
  const maxX = poi.gridX + poi.footprint.width - 1;
  const minY = poi.gridY;
  const maxY = poi.gridY + poi.footprint.height - 1;
  if (maxX - minX < 4 || maxY - minY < 4) return [];

  const interiorBlocked = new Set<string>();
  for (const st of layout.internalStreets ?? []) {
    interiorBlocked.add(`${st.x}_${st.y}`);
  }
  for (const pz of layout.pavedPlazaCells ?? []) {
    interiorBlocked.add(`${pz.x}_${pz.y}`);
  }
  for (const b of layout.buildings ?? []) {
    // Keep a 1-tile unobstructed walkable sidewalk around every building so perimeter fences
    // never squish flush against walls or sever narrow side passages around a PokéCenter/Dept Store.
    for (let by = b.y - 1; by <= b.y + b.height; by++) {
      for (let bx = b.x - 1; bx <= b.x + b.width; bx++) {
        interiorBlocked.add(`${bx}_${by}`);
      }
    }
  }
  for (const p of layout.props) {
    if (!p.prefabFile.includes('fence') && p.type !== 'fence_h' && p.type !== 'fence_v') {
      interiorBlocked.add(`${p.x}_${p.y}`);
    }
  }

  const isForeignPoiZone = (x: number, y: number): boolean =>
    allPois.some(
      (other) =>
        other.id !== poi.id &&
        x >= other.gridX - 1 &&
        x <= other.gridX + other.footprint.width &&
        y >= other.gridY - 1 &&
        y <= other.gridY + other.footprint.height
    );

  const rimPoints: { x: number; y: number }[] = [];
  for (let x = minX; x <= maxX; x++) {
    rimPoints.push({ x, y: minY });
    rimPoints.push({ x, y: maxY });
  }
  for (let y = minY + 1; y < maxY; y++) {
    rimPoints.push({ x: minX, y });
    rimPoints.push({ x: maxX, y });
  }

  return rimPoints.filter(({ x, y }) => {
    const key = `${x}_${y}`;
    if (interiorBlocked.has(key) || treeBlocked.has(key)) return false;
    if (isForeignPoiZone(x, y)) return false;
    if (hasUrbanFenceGeologicalCollision(x, y, continent, boulderKeys)) return false;
    return !isParcelFenceCellNearCoastOrRoad(x, y, continent, pathGrid, bridgeGrid);
  });
}

/**
 * Parcel-First Single City Perimeter Fence Compiler:
 * Stamps ONE crisp, straight FireRed white picket fence frame along each urban settlement's
 * rectangular parcel box with authentic corner pieces (tl/tr/bl/br), open road gateways,
 * open coastal beach edges, and zero overlap with buildings, trees, or cliffs.
 */
export function compileParcelCityFenceFrames(
  pois: readonly POINode[],
  continent: ContinentMapResult,
  pathGrid: readonly (readonly boolean[])[],
  bridgeGrid: readonly (readonly boolean[])[],
  wildernessTrees: readonly TreePlacement[],
  wildernessProps: readonly WildernessPropPlacement[]
): POINode[] {
  const treeBlocked = buildTreeCanopyBlockSet(wildernessTrees);
  const boulderKeys = new Set<string>();
  for (const p of wildernessProps) {
    if (p.type === 'boulder') boulderKeys.add(`${p.x}_${p.y}`);
  }

  return pois.map((poi) => {
    if (!PARCEL_FENCE_SETTLEMENT_TYPES.has(poi.type) || !poi.urbanLayout) return poi;
    const layout = poi.urbanLayout;
    const nonFenceProps = layout.props.filter(
      (p) => !p.prefabFile.includes('fence') && p.type !== 'fence_h' && p.type !== 'fence_v'
    );

    const candidates = collectParcelPerimeterCandidates(
      poi,
      continent,
      pathGrid,
      bridgeGrid,
      treeBlocked,
      pois,
      boulderKeys
    );
    const provisionalProps: UrbanPropPlacement[] = candidates.map((pt) => ({
      type: 'fence_h',
      x: pt.x,
      y: pt.y,
      prefabFile: 'poke_fence_white_h_mid.png'
    }));
    const validKeys = collectValidUrbanFenceKeys(provisionalProps);

    const maxX = poi.gridX + poi.footprint.width - 1;
    const minY = poi.gridY;
    const maxY = poi.gridY + poi.footprint.height - 1;

    const frameFences: UrbanPropPlacement[] = [];
    for (const pt of candidates) {
      if (!validKeys.has(`${pt.x}_${pt.y}`)) continue;
      const sprite = resolveParcelFenceSprite(pt.x, pt.y, maxX, minY, maxY, validKeys);
      frameFences.push({
        type: sprite.type,
        x: pt.x,
        y: pt.y,
        prefabFile: sprite.prefabFile
      });
    }

    return {
      ...poi,
      urbanLayout: {
        ...layout,
        props: [...nonFenceProps, ...frameFences]
      }
    };
  });
}
