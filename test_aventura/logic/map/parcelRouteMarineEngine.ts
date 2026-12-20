/**
 * test_aventura/logic/map/parcelRouteMarineEngine.ts
 *
 * SURF MARITIME ROUTE ARCHETYPE & STEPPING-STONE ISLET ENGINE (BLOCK 4B)
 *
 * Eliminates monotonous identical Surf tubes by rotating 4 distinct maritime archetypes
 * per region without repeating:
 *   1. 'rock_channel_slalom'   — Narrow winding sea-rock slalom channels
 *   2. 'stepping_stone_islets' — Grass+sand rest islets along the sea route (with lighthouse/props)
 *   3. 'sandbar_shoals'        — Emergent 2x2-safe sandy shoals flanking wide shallow lagoons
 *   4. 'mixed_coast_bridge'    — Mid-ocean rest islet + straight boardwalk pier (keeping Surf gate!)
 */

import type { DisplayText } from '@francogp/auditor';

import type { CardinalDirection, ParcelBoxRect, RouteWaypoint } from '../../types/map/poiTypes.ts';
import {
  SURF_ROUTE_ARCHETYPES,
  type IslandSilhouetteShape,
  type IsletContentVariant,
  type SurfIsletFeature,
  type SurfRouteArchetype,
  type SurfRoutePlan
} from '../../types/map/routeDesignTypes.ts';
import type { MicroVignette } from './microVignetteEngine.ts';
import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { CityParcelBlueprint, ParcelRegionBlueprint } from './parcelRegionLayouts.ts';
import { createParcelRng } from './parcelRegionLayouts.ts';
import type { WaterTerrainKind } from './waterAutotileEngine.ts';
import type { TreePlacement, WildernessPropPlacement } from './wildernessVegetationEngine.ts';

const MARINE_TUNING = {
  borderMargin: 10,
  portClearPadX: 8,
  portClearMaxY: 32,
  isletLandClearance: 5,
  sandbarLandClearance: 4,
  isletW: 8,
  isletH: 7,
  sandbarW: 7,
  sandbarH: 5,
  bridgeMinOffsetFromStart: 4,
  jettyCoastMargin: 8,
  lighthouseSkipThreshold: 0.25,
  doubleIsletFirstFrac: 0.35,
  doubleIsletSecondFrac: 0.66,
  tripleIsletFirstFrac: 0.28,
  tripleIsletSecondFrac: 0.52,
  tripleIsletThirdFrac: 0.76,
  singleIsletFrac: 0.5,
  largeWorldWidthThreshold: 256,
  xlargeWorldWidthThreshold: 360,
  portLaneWidth: 22,
  portStartOffsetX: 2,
  portStartOffsetY: 12,
  coastalEdgeAnchorPad: 5,
  southHarborPreferenceMargin: 24,
  citySightBlockBias: 80,
  splitSeaCrossingDist: 52,
  minSplitWaypoints: 6,
  lBendMinAxisSpan: 14,
  rngSeedMul: 6133,
  rngSeedAdd: 811,
  seaCorridorHalfWidth: 10,
  minSeaMacroBoxDim: 18,
  coastalSearchMaxRadius: 16
} as const;

const ISLET_DIMENSION_VARIANTS: readonly (readonly [number, number, IslandSilhouetteShape])[] = [
  [9, 7, 'oval_lagoon'],
  [11, 8, 'crescent_l'],
  [11, 7, 'oval_lagoon'],
  [8, 10, 'oval_lagoon'],
  [10, 9, 'crescent_l']
] as const;

const SANDBAR_DIMENSION_VARIANTS: readonly (readonly [number, number, IslandSilhouetteShape])[] = [
  [8, 6, 'oval_lagoon'],
  [7, 7, 'oval_lagoon'],
  [9, 6, 'crescent_l'],
  [7, 8, 'oval_lagoon']
] as const;

const COASTAL_COTTAGE_PREFABS = [
  'house_wood_brown.png',
  'house_wood_flowers.png',
  'house_lavender_purple.png'
] as const;

export interface MarineDepartureTerrainContext {
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly heightmap: readonly (readonly number[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
}

export interface LocalSurfDepartureAnchor {
  readonly fromNodeId: DisplayText;
  readonly departureCityId: DisplayText;
  readonly coast: CardinalDirection;
  readonly startX: number;
  readonly startY: number;
}

function pointNearBoxSegmentBlock(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  box: RectBox
): boolean {
  const steps = 6;
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const px = ax + (bx - ax) * t;
    const py = ay + (by - ay) * t;
    if (px >= box.x - 2 && px <= box.x + box.w + 2 && py >= box.y - 2 && py <= box.y + box.h + 2) {
      return true;
    }
  }
  return false;
}

function isWaterCellKind(t: WaterTerrainKind | undefined): boolean {
  return t === 'water' || t === 'water_deep';
}

const COAST_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;

function countOpenSeaNeighbors(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  nx: number,
  ny: number
): number {
  let count = 0;
  for (const [wx, wy] of COAST_DIRS) {
    if (isWaterCellKind(terrainMatrix[ny + wy]?.[nx + wx])) count++;
  }
  return count;
}

interface CoastExitCandidate {
  readonly x: number;
  readonly y: number;
  readonly distToTarget: number;
}

function considerCoastExitCell(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  cx: number,
  cy: number,
  nx: number,
  ny: number,
  targetX: number,
  targetY: number,
  currentBest: CoastExitCandidate | null
): CoastExitCandidate | null {
  if (countOpenSeaNeighbors(terrainMatrix, nx, ny) < 2) return currentBest;
  const dist = Math.hypot(nx - targetX, ny - targetY);
  if (currentBest && dist >= currentBest.distToTarget) return currentBest;
  return { x: cx, y: cy, distToTarget: dist };
}

function findReachableCoastExitForCity(
  city: CityParcelBlueprint,
  targetX: number,
  targetY: number,
  ctx: MarineDepartureTerrainContext,
  mapW: number,
  mapH: number
): { readonly x: number; readonly y: number; readonly score: number } | null {
  const { terrainMatrix, heightmap, bridgeGrid } = ctx;
  const pad = MARINE_TUNING.coastalSearchMaxRadius;
  const minX = Math.max(2, Math.min(city.box.x - pad, targetX - 4));
  const maxX = Math.min(mapW - 3, Math.max(city.box.x + city.box.w + pad, targetX + 4));
  const minY = Math.max(2, Math.min(city.box.y - pad, targetY - 4));
  const maxY = Math.min(mapH - 3, Math.max(city.box.y + city.box.h + pad, targetY + 4));

  const visited = new Uint8Array(mapW * mapH);
  const queue: number[] = [];

  for (let y = city.box.y; y < city.box.y + city.box.h; y++) {
    for (let x = city.box.x; x < city.box.x + city.box.w; x++) {
      if (x < 2 || x >= mapW - 2 || y < 2 || y >= mapH - 2) continue;
      if ((heightmap[y]?.[x] ?? 0) > 0) continue;
      if (isWaterCellKind(terrainMatrix[y]?.[x])) continue;
      const key = y * mapW + x;
      if (!visited[key]) {
        visited[key] = 1;
        queue.push(key);
      }
    }
  }

  let bestCoast: CoastExitCandidate | null = null;

  for (let i = 0; i < queue.length; i++) {
    const key = queue[i]!;
    const cx = key % mapW;
    const cy = Math.floor(key / mapW);
    for (const [dx, dy] of COAST_DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
      if (isWaterCellKind(terrainMatrix[ny]?.[nx]) && !bridgeGrid[ny]?.[nx]) {
        bestCoast = considerCoastExitCell(
          terrainMatrix,
          cx,
          cy,
          nx,
          ny,
          targetX,
          targetY,
          bestCoast
        );
        continue;
      }
      const nKey = ny * mapW + nx;
      if (visited[nKey] || (heightmap[ny]?.[nx] ?? 0) > 0) continue;
      visited[nKey] = 1;
      queue.push(nKey);
    }
  }

  if (!bestCoast) return null;
  return { x: bestCoast.x, y: bestCoast.y, score: bestCoast.distToTarget };
}

/**
 * Selects the nearest coastal mainland anchor on the same oceanic flank as the Surf Island
 * so maritime routes remain short, local crossings (Pallet -> Route 21 -> Cinnabar style)
 * rather than wrapping around the entire continent from the opposite harbor.
 * Strictly excludes walled inland sanctuaries (`pokemon_league`) and verifies real walkable coast access.
 */
export function resolveLocalSurfDepartureAnchor(
  bp: ParcelRegionBlueprint,
  surfCity: CityParcelBlueprint,
  terrainContext?: MarineDepartureTerrainContext
): LocalSurfDepartureAnchor {
  const coast: CardinalDirection = surfCity.surfCoast ?? 'south';
  const surfCx = surfCity.box.x + Math.floor(surfCity.box.w / 2);
  const surfCy = surfCity.box.y + Math.floor(surfCity.box.h / 2);
  const mainland = bp.cities.filter(
    (c) => !c.isSurfOnly && c.poiType !== 'pokemon_league' && c.personality !== 'league_sanctuary'
  );
  const harborCity = mainland.find((c) => c.hasPort);

  const portStartX = bp.portDockOrigin.x + MARINE_TUNING.portStartOffsetX;
  const portStartY = bp.portDockOrigin.y + MARINE_TUNING.portStartOffsetY;
  const harborDist = Math.hypot(surfCx - portStartX, surfCy - portStartY);

  let best: LocalSurfDepartureAnchor = {
    fromNodeId: 'port_harbor_dock',
    departureCityId: harborCity?.id ?? mainland[0]?.id ?? 'town_harbor',
    coast,
    startX: portStartX,
    startY: portStartY
  };
  let bestScore =
    coast === 'south' ? harborDist - MARINE_TUNING.southHarborPreferenceMargin : harborDist;

  for (const city of mainland) {
    if (terrainContext) {
      if (city.hasPort && coast === 'south') {
        const score = harborDist - MARINE_TUNING.southHarborPreferenceMargin;
        if (score < bestScore) {
          bestScore = score;
          best = {
            fromNodeId: 'port_harbor_dock',
            departureCityId: city.id,
            coast,
            startX: portStartX,
            startY: portStartY
          };
        }
        continue;
      }
      const reachableExit = findReachableCoastExitForCity(
        city,
        surfCx,
        surfCy,
        terrainContext,
        bp.width,
        bp.height
      );
      if (!reachableExit) continue;
      if (reachableExit.score < bestScore) {
        bestScore = reachableExit.score;
        best = {
          fromNodeId: city.id,
          departureCityId: city.id,
          coast,
          startX: reachableExit.x,
          startY: reachableExit.y
        };
      }
      continue;
    }

    const cCx = city.box.x + Math.floor(city.box.w / 2);
    const cCy = city.box.y + Math.floor(city.box.h / 2);
    const edgeX =
      coast === 'west'
        ? Math.max(4, city.box.x - MARINE_TUNING.coastalEdgeAnchorPad)
        : coast === 'east'
          ? Math.min(bp.width - 5, city.box.x + city.box.w + MARINE_TUNING.coastalEdgeAnchorPad)
          : cCx;
    const edgeY =
      coast === 'north'
        ? Math.max(4, city.box.y - MARINE_TUNING.coastalEdgeAnchorPad)
        : coast === 'south'
          ? Math.min(bp.height - 5, city.box.y + city.box.h + MARINE_TUNING.coastalEdgeAnchorPad)
          : cCy;

    let blockedByOtherCity = false;
    for (const other of mainland) {
      if (other.id === city.id) continue;
      if (pointNearBoxSegmentBlock(edgeX, edgeY, surfCx, surfCy, other.box)) {
        blockedByOtherCity = true;
        break;
      }
    }

    const dist = Math.hypot(surfCx - edgeX, surfCy - edgeY);
    const score = dist + (blockedByOtherCity ? MARINE_TUNING.citySightBlockBias : 0);
    if (score < bestScore) {
      bestScore = score;
      best = {
        fromNodeId: city.hasPort && coast === 'south' ? 'port_harbor_dock' : city.id,
        departureCityId: city.id,
        coast,
        startX: city.hasPort && coast === 'south' ? portStartX : edgeX,
        startY: city.hasPort && coast === 'south' ? portStartY : edgeY
      };
    }
  }

  return best;
}

export function getMaritimeSplitThreshold(): number {
  return MARINE_TUNING.splitSeaCrossingDist;
}

const SEA_ROUTE_LABELS: Readonly<Record<SurfRouteArchetype, string>> = {
  rock_channel_slalom: 'Arrecife',
  stepping_stone_islets: 'Islotes',
  sandbar_shoals: 'Bajos de Arena',
  mixed_coast_bridge: 'Muelle Marino'
};

const ISLET_CANDIDATE_OFFSETS: readonly (readonly [number, number])[] = [
  [0, 0],
  [8, 0],
  [-8, 0],
  [0, 8],
  [0, -8],
  [10, 6],
  [-10, -6]
] as const;

const ISLET_PROP_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>(['grass_open']);

function isInsideOrganicSilhouette(
  dx: number,
  dy: number,
  w: number,
  h: number,
  shape: IslandSilhouetteShape
): boolean {
  if (shape === 'crescent_l') {
    const cutW = Math.max(2, Math.floor(w * 0.34));
    const cutH = Math.max(2, Math.floor(h * 0.34));
    if (dx < cutW && dy < cutH) return false;
    return true;
  }
  if (shape === 'jagged_hook') {
    const cutW = Math.max(2, Math.floor(w * 0.34));
    const cutH = Math.max(2, Math.floor(h * 0.36));
    if (dx >= w - cutW && dy >= h - cutH) return false;
    return !(dx === 0 && dy === 0);
  }
  if (shape === 'stepped_cape') {
    if (dx < 2 && dy >= h - 2) return false;
    if (dx >= w - 2 && dy < 2) return false;
    return true;
  }
  if (shape === 'oval_lagoon') {
    const isCorner =
      (dx === 0 && (dy === 0 || dy === h - 1)) || (dx === w - 1 && (dy === 0 || dy === h - 1));
    if (isCorner) return false;
    const isOuterCornerChamfer =
      w >= 8 &&
      h >= 7 &&
      ((dx <= 1 && dy === 0) ||
        (dx === 0 && dy <= 1) ||
        (dx >= w - 2 && dy === h - 1) ||
        (dx === w - 1 && dy >= h - 2));
    return !isOuterCornerChamfer;
  }
  if (shape === 'twin_shoal') {
    if (dy === 0 && dx >= w - 2) return false;
    if (dy === h - 1 && dx <= 1) return false;
    return true;
  }
  // 'elongated_atoll': tapered asymmetric ends
  return !(dx === 0 && dy === 0) && !(dx === w - 1 && dy === h - 1);
}

function stampOrganicCore(
  terrainMatrix: WaterTerrainKind[][],
  box: RectBox,
  shape: IslandSilhouetteShape,
  targetTerrain: 'grass' | 'sand'
): void {
  for (let dy = 0; dy < box.h; dy++) {
    for (let dx = 0; dx < box.w; dx++) {
      if (!isInsideOrganicSilhouette(dx, dy, box.w, box.h, shape)) continue;
      const gx = box.x + dx;
      const gy = box.y + dy;
      if (targetTerrain === 'grass' || terrainMatrix[gy]?.[gx] === 'water') {
        terrainMatrix[gy]![gx] = targetTerrain;
      }
    }
  }
}

const COTTAGE_ISLET_MIN_WIDTH = 10 as const;
const COTTAGE_ISLET_MIN_HEIGHT = 8 as const;

const SURF_ISLET_ROTATION_VARIANTS: readonly IsletContentVariant[] = [
  'wild_tall_grass',
  'pine_grove',
  'reef_garden',
  'rock_outcrop',
  'coastal_cottage'
] as const;

function selectIsletContentVariant(
  fw: number,
  fh: number,
  allowLighthouse: boolean,
  variantIndex: number
): IsletContentVariant {
  if (allowLighthouse) return 'lighthouse_outpost';
  const picked = SURF_ISLET_ROTATION_VARIANTS[variantIndex % SURF_ISLET_ROTATION_VARIANTS.length]!;
  if (
    picked === 'coastal_cottage' &&
    (fw < COTTAGE_ISLET_MIN_WIDTH || fh < COTTAGE_ISLET_MIN_HEIGHT)
  ) {
    return 'reef_garden';
  }
  return picked;
}

function tryPlaceSurfFeature(opts: {
  readonly terrainMatrix: WaterTerrainKind[][];
  readonly protectedBoxes: RectBox[];
  readonly centerX: number;
  readonly centerY: number;
  readonly fw: number;
  readonly fh: number;
  readonly shape: IslandSilhouetteShape;
  readonly pad: number;
  readonly isSandbar: boolean;
  readonly allowLighthouse: boolean;
  readonly variantIndex: number;
  readonly width: number;
  readonly height: number;
}): SurfIsletFeature | null {
  const { terrainMatrix, protectedBoxes, centerX, centerY, fw, fh, shape, pad, isSandbar } = opts;
  for (const [ox, oy] of ISLET_CANDIDATE_OFFSETS) {
    const candBox: RectBox = {
      x: centerX + ox - Math.floor(fw / 2),
      y: centerY + oy - Math.floor(fh / 2),
      w: fw,
      h: fh
    };
    if (protectedBoxes.some((b) => overlapsRect(candBox, b, pad))) continue;
    if (!isWaterOnlyRect(terrainMatrix, candBox, pad, opts.width, opts.height)) continue;
    if (!isSandbar) {
      stampOrganicCore(terrainMatrix, candBox, shape, 'grass');
    }
    protectedBoxes.push(candBox);
    const contentVariant = isSandbar
      ? undefined
      : selectIsletContentVariant(fw, fh, opts.allowLighthouse, opts.variantIndex);
    return {
      kind: isSandbar ? 'sandbar' : 'islet',
      box: candBox,
      silhouetteShape: shape,
      contentVariant,
      hasLighthouse: contentVariant === 'lighthouse_outpost'
    };
  }
  return null;
}

function stampSandbarBox(
  terrainMatrix: WaterTerrainKind[][],
  box: RectBox,
  shape: IslandSilhouetteShape = 'oval_lagoon'
): void {
  stampOrganicCore(terrainMatrix, box, shape, 'sand');
}

const ISLET_BRIDGE_MIN_SPAN = 3 as const;
const ISLET_BRIDGE_MAX_SPAN = 10 as const;

function findOppositeShoreBridgeSpan(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  jettyX: number,
  shoreY: number,
  height: number
): number {
  const isLand = (t: WaterTerrainKind | undefined): boolean => t === 'grass' || t === 'sand';
  const isWater = (t: WaterTerrainKind | undefined): boolean => t === 'water' || t === 'water_deep';
  let span = 0;
  while (span < ISLET_BRIDGE_MAX_SPAN && shoreY + span < height - MARINE_TUNING.jettyCoastMargin) {
    const left = terrainMatrix[shoreY + span]?.[jettyX];
    const right = terrainMatrix[shoreY + span]?.[jettyX + 1];
    if (isWater(left) && isWater(right)) {
      span++;
      continue;
    }
    if (span >= ISLET_BRIDGE_MIN_SPAN && isLand(left) && isLand(right)) {
      return span;
    }
    return 0;
  }
  return 0;
}

function isWaterOnlyRect(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  box: RectBox,
  pad: number,
  W: number,
  H: number
): boolean {
  if (
    box.x - pad < MARINE_TUNING.borderMargin ||
    box.x + box.w + pad >= W - MARINE_TUNING.borderMargin ||
    box.y - pad < MARINE_TUNING.borderMargin ||
    box.y + box.h + pad >= H - MARINE_TUNING.borderMargin
  ) {
    return false;
  }
  for (let y = box.y - pad; y < box.y + box.h + pad; y++) {
    for (let x = box.x - pad; x < box.x + box.w + pad; x++) {
      const t = terrainMatrix[y]?.[x];
      if (t !== 'water' && t !== 'water_deep') return false;
    }
  }
  return true;
}

function overlapsRect(a: RectBox, b: RectBox, pad: number): boolean {
  return (
    a.x - pad < b.x + b.w && a.x + a.w + pad > b.x && a.y - pad < b.y + b.h && a.y + a.h + pad > b.y
  );
}

function pickDistinctSurfArchetype(
  index: number,
  seed: number,
  allowBridges: boolean,
  used: ReadonlySet<SurfRouteArchetype>
): SurfRouteArchetype {
  const pool = allowBridges
    ? SURF_ROUTE_ARCHETYPES
    : SURF_ROUTE_ARCHETYPES.filter((a) => a !== 'mixed_coast_bridge');
  const offset = Math.abs(seed + index * 3) % pool.length;
  for (let i = 0; i < pool.length; i++) {
    const candidate = pool[(offset + i) % pool.length]!;
    if (!used.has(candidate)) return candidate;
  }
  return pool[offset]!;
}

/**
 * Stamps Surf-route resting islets (before coastal beach distribution) or sandbar shoals
 * safely in open ocean away from the Vermilion port departure lane and mainland coasts.
 */
export function planAndSculptSurfFeatures(opts: {
  readonly terrainMatrix: WaterTerrainKind[][];
  readonly bp: ParcelRegionBlueprint;
  readonly seed: number;
  readonly allowBridges: boolean;
}): readonly SurfRoutePlan[] {
  const { terrainMatrix, bp, seed, allowBridges } = opts;
  const W = bp.width;
  const H = bp.height;
  const surfCities = bp.cities.filter((c) => c.isSurfOnly);
  if (surfCities.length === 0) return [];

  const portSeaLane: RectBox = {
    x: bp.portDockOrigin.x - MARINE_TUNING.portClearPadX,
    y: bp.portDockOrigin.y,
    w: MARINE_TUNING.portLaneWidth,
    h: MARINE_TUNING.portClearMaxY
  };
  const protectedBoxes: RectBox[] = [
    ...bp.cities.map((c) => c.box),
    ...bp.routes.flatMap((r) => r.segments),
    bp.portEsplanadeBox,
    portSeaLane
  ];

  const rng = createParcelRng(seed * MARINE_TUNING.rngSeedMul + MARINE_TUNING.rngSeedAdd);
  const usedArchetypes = new Set<SurfRouteArchetype>();
  const plans: SurfRoutePlan[] = [];
  const tripleFracs = [
    MARINE_TUNING.tripleIsletFirstFrac,
    MARINE_TUNING.tripleIsletSecondFrac,
    MARINE_TUNING.tripleIsletThirdFrac
  ] as const;
  const doubleFracs = [
    MARINE_TUNING.doubleIsletFirstFrac,
    MARINE_TUNING.doubleIsletSecondFrac
  ] as const;
  const singleFracs = [MARINE_TUNING.singleIsletFrac] as const;

  for (let i = 0; i < surfCities.length; i++) {
    const surfCity: CityParcelBlueprint = surfCities[i]!;
    const archetype = pickDistinctSurfArchetype(i, seed, allowBridges, usedArchetypes);
    usedArchetypes.add(archetype);

    const anchor = resolveLocalSurfDepartureAnchor(bp, surfCity);
    const islets: SurfIsletFeature[] = [];
    const targetX = surfCity.box.x + Math.floor(surfCity.box.w / 2);
    const targetY = surfCity.box.y + Math.floor(surfCity.box.h / 2);
    const startX = anchor.startX;
    const startY = anchor.startY;
    const crossingDist = Math.hypot(targetX - startX, targetY - startY);

    if (archetype !== 'rock_channel_slalom') {
      const isSandbar = archetype === 'sandbar_shoals';
      const pad = isSandbar ? MARINE_TUNING.sandbarLandClearance : MARINE_TUNING.isletLandClearance;
      const canChain = archetype === 'stepping_stone_islets' || archetype === 'sandbar_shoals';
      const fracs =
        canChain &&
        crossingDist >= MARINE_TUNING.splitSeaCrossingDist &&
        W >= MARINE_TUNING.xlargeWorldWidthThreshold
          ? tripleFracs
          : canChain && crossingDist >= 34 && W >= MARINE_TUNING.largeWorldWidthThreshold
            ? doubleFracs
            : singleFracs;
      const dimPool = isSandbar ? SANDBAR_DIMENSION_VARIANTS : ISLET_DIMENSION_VARIANTS;

      for (let fIdx = 0; fIdx < fracs.length; fIdx++) {
        const tFrac = fracs[fIdx]!;
        const [fw, fh, shape] = dimPool[(Math.abs(seed) + i * 2 + fIdx) % dimPool.length]!;
        const placed = tryPlaceSurfFeature({
          terrainMatrix,
          protectedBoxes,
          centerX: Math.round(startX + (targetX - startX) * tFrac),
          centerY: Math.round(startY + (targetY - startY) * tFrac),
          fw,
          fh,
          shape,
          pad,
          isSandbar,
          allowLighthouse: islets.length === 0 && rng() > MARINE_TUNING.lighthouseSkipThreshold,
          variantIndex: i + fIdx + Math.abs(seed % 5),
          width: W,
          height: H
        });
        if (placed) islets.push(placed);
      }
    }

    plans.push({
      id: `surf_route_${i + 1}` as DisplayText,
      targetCityId: surfCity.id,
      coast: surfCity.surfCoast ?? 'south',
      archetype,
      islets
    });
  }

  return plans;
}

/**
 * Stamps sandbar shoal tiles after geographic beach distribution so they retain
 * clean 2x2+ organic sand silhouettes without awkward interior green patches.
 */
export function stampSurfSandbarShoals(
  terrainMatrix: WaterTerrainKind[][],
  plans: readonly SurfRoutePlan[]
): void {
  for (const plan of plans) {
    for (const feat of plan.islets) {
      if (feat.kind === 'sandbar') {
        stampSandbarBox(terrainMatrix, feat.box, feat.silhouetteShape ?? 'oval_lagoon');
      }
    }
  }
}

/**
 * Stamps a real 2-tile-wide shore-to-shore wooden footbridge ONLY when a mixed_coast_bridge
 * resting islet sits within 3..10 water tiles of an opposite dry shore (never dead-ending into open sea).
 */
export function stampMixedBridgeIsletPier(opts: {
  readonly board: WorldOccupancyBoard;
  readonly plans: readonly SurfRoutePlan[];
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly pathGrid: boolean[][];
  readonly bridgeGrid: boolean[][];
}): void {
  const { board, plans, terrainMatrix, pathGrid, bridgeGrid } = opts;
  for (const plan of plans) {
    if (plan.archetype !== 'mixed_coast_bridge') continue;
    const islet = plan.islets.find((f) => f.kind === 'islet');
    if (!islet) continue;

    const jettyX = islet.box.x + Math.floor(islet.box.w / 2) - 1;
    let shoreY = islet.box.y + islet.box.h;
    while (shoreY < board.height - MARINE_TUNING.jettyCoastMargin) {
      const leftTerr = terrainMatrix[shoreY]?.[jettyX];
      const rightTerr = terrainMatrix[shoreY]?.[jettyX + 1];
      const onLand =
        leftTerr === 'sand' ||
        leftTerr === 'grass' ||
        rightTerr === 'sand' ||
        rightTerr === 'grass';
      if (!onLand) break;
      shoreY++;
    }
    const bridgeSpan = findOppositeShoreBridgeSpan(terrainMatrix, jettyX, shoreY, board.height);
    if (bridgeSpan === 0) continue;

    for (let dy = 0; dy < bridgeSpan; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const cx = jettyX + dx;
        const cy = shoreY + dy;
        bridgeGrid[cy]![cx] = true;
        pathGrid[cy]![cx] = true;
        board.setOwner(cx, cy, 'bridge');
      }
    }
  }
}

function stampIsletWildTallGrass(
  board: WorldOccupancyBoard,
  box: RectBox,
  tallGrassGrid: boolean[][]
): boolean {
  let stamped = 0;
  for (let y = box.y + 1; y < box.y + box.h - 1; y++) {
    for (let x = box.x + 1; x < box.x + box.w - 1; x++) {
      if (!board.canClaimOpenGrass(x, y, 1, 1)) continue;
      board.setOwner(x, y, 'tall_grass');
      tallGrassGrid[y]![x] = true;
      stamped++;
    }
  }
  return stamped > 0;
}

function isRectContainedInAnyBox(inner: RectBox, boxes: readonly ParcelBoxRect[]): boolean {
  return boxes.some(
    (b) =>
      inner.x >= b.x &&
      inner.y >= b.y &&
      inner.x + inner.w <= b.x + b.w &&
      inner.y + inner.h <= b.y + b.h
  );
}

const ISLET_SECONDARY_PROPS: readonly {
  readonly type: WildernessPropPlacement['type'];
  readonly prefabFile: string;
}[] = [
  { type: 'signpost', prefabFile: 'poke_signpost_wood_small.png' },
  { type: 'sapling', prefabFile: 'poke_tree_sapling.png' },
  { type: 'boulder', prefabFile: 'poke_rock_boulder_mossy_1.png' }
] as const;

const ISLET_FLOWER_FILES = ['poke_flowers_red.png'] as const;
const MAX_ISLET_FLOWERS = 2 as const;

function tryClaimIsletPine(
  board: WorldOccupancyBoard,
  box: RectBox,
  internalTrees: TreePlacement[]
): boolean {
  const cx = box.x + Math.floor(box.w / 2);
  const cy = box.y + Math.floor(box.h / 2);
  const offsets: readonly (readonly [number, number])[] = [
    [-1, -1],
    [-2, -1],
    [0, -1],
    [-1, 0],
    [-1, -2]
  ];
  for (const [dx, dy] of offsets) {
    const tx = cx + dx;
    const ty = cy + dy;
    if (board.tryClaimInternalTree(tx, ty, 2, 3)) {
      internalTrees.push({
        x: tx,
        y: ty,
        width: 2,
        height: 3,
        prefabFile: 'poke_tree_pine_small.png'
      });
      return true;
    }
  }
  return false;
}

function dressIsletSecondaryAccents(opts: {
  readonly board: WorldOccupancyBoard;
  readonly box: RectBox;
  readonly wildernessProps: WildernessPropPlacement[];
  readonly internalTrees: TreePlacement[];
  readonly tallGrassGrid?: boolean[][];
  readonly allowPlayableTallGrass: boolean;
  readonly accentIndex: number;
}): void {
  const {
    board,
    box,
    wildernessProps,
    internalTrees,
    tallGrassGrid,
    allowPlayableTallGrass,
    accentIndex
  } = opts;
  tryClaimIsletPine(board, box, internalTrees);

  let placedScenicProp = false;
  let flowersPlaced = 0;
  const scenicSpec = ISLET_SECONDARY_PROPS[accentIndex % ISLET_SECONDARY_PROPS.length]!;
  const flowerFile = ISLET_FLOWER_FILES[accentIndex % ISLET_FLOWER_FILES.length]!;

  for (let y = box.y; y < box.y + box.h; y++) {
    for (let x = box.x; x < box.x + box.w; x++) {
      if (board.getOwner(x, y) !== 'grass_open') continue;
      if (!placedScenicProp && (x + y) % 3 === 0) {
        if (board.tryClaimProp(x, y, 1, 1, 0, 'prop', ISLET_PROP_ALLOWED)) {
          wildernessProps.push({
            type: scenicSpec.type,
            x,
            y,
            prefabFile: scenicSpec.prefabFile
          });
          placedScenicProp = true;
          continue;
        }
      }
      if (flowersPlaced < MAX_ISLET_FLOWERS && (x + y) % 2 === 1) {
        if (board.tryClaimProp(x, y, 1, 1, 0, 'flower', ISLET_PROP_ALLOWED)) {
          wildernessProps.push({
            type: 'flower',
            x,
            y,
            prefabFile: flowerFile
          });
          flowersPlaced++;
        }
      }
    }
  }

  if (allowPlayableTallGrass && tallGrassGrid) {
    stampIsletWildTallGrass(board, box, tallGrassGrid);
  }
}

/**
 * Dresses Surf stepping-stone islets with authentic coastal landmarks (coastal cottage,
 * wild tall grass patches, lighthouse beacon, or pine groves) plus rich secondary coastal accents
 * strictly inside safe inland grass tiles so no resting islet feels barren.
 */
export function dressSurfRestingIslets(opts: {
  readonly board: WorldOccupancyBoard;
  readonly plans: readonly SurfRoutePlan[];
  readonly wildernessProps: WildernessPropPlacement[];
  readonly internalTrees: TreePlacement[];
  readonly microVignettes: MicroVignette[];
  readonly tallGrassGrid?: boolean[][];
  readonly allowedSeaBoxes?: readonly ParcelBoxRect[];
}): void {
  const {
    board,
    plans,
    wildernessProps,
    internalTrees,
    microVignettes,
    tallGrassGrid,
    allowedSeaBoxes
  } = opts;
  let cottageIdx = 0;
  let isletIdx = 0;
  for (const plan of plans) {
    for (const feat of plan.islets) {
      if (feat.kind !== 'islet') continue;
      const curIdx = isletIdx++;
      const cx = feat.box.x + Math.floor(feat.box.w / 2);
      const cy = feat.box.y + Math.floor(feat.box.h / 2);
      const variant =
        feat.contentVariant ?? (feat.hasLighthouse ? 'lighthouse_outpost' : 'pine_grove');
      const allowPlayableTallGrass =
        !allowedSeaBoxes || isRectContainedInAnyBox(feat.box, allowedSeaBoxes);
      let placedPrimary = false;

      if (variant === 'coastal_cottage') {
        const baseX = cx - 2;
        const baseY = cy;
        const doorClear = board.getOwner(cx, baseY + 2) === 'grass_open';
        if (
          doorClear &&
          board.tryClaimProp(baseX, baseY, 4, 2, 2, 'building', ISLET_PROP_ALLOWED)
        ) {
          const cottageFile =
            COASTAL_COTTAGE_PREFABS[cottageIdx++ % COASTAL_COTTAGE_PREFABS.length]!;
          microVignettes.push({
            id: `surf_islet_cottage_${cx}_${cy}`,
            kind: 'explorer_camp',
            bounds: { x: baseX, y: baseY - 2, w: 4, h: 4 },
            props: [{ type: 'beacon', x: baseX, y: baseY - 2, prefabFile: cottageFile }]
          });
          placedPrimary = true;
        }
      }

      if (!placedPrimary && (variant === 'lighthouse_outpost' || feat.hasLighthouse)) {
        if (board.tryClaimProp(cx - 1, cy + 1, 2, 1, 2, 'prop', ISLET_PROP_ALLOWED)) {
          microVignettes.push({
            id: `surf_islet_lighthouse_${cx}_${cy}`,
            kind: 'explorer_camp',
            bounds: { x: cx - 1, y: cy - 1, w: 2, h: 3 },
            props: [
              {
                type: 'beacon',
                x: cx - 1,
                y: cy - 1,
                prefabFile: 'poke_port_lighthouse_beacon.png'
              }
            ]
          });
          placedPrimary = true;
        }
      }

      if (
        !placedPrimary &&
        variant === 'wild_tall_grass' &&
        tallGrassGrid &&
        allowPlayableTallGrass
      ) {
        placedPrimary = stampIsletWildTallGrass(board, feat.box, tallGrassGrid);
      }

      if (!placedPrimary) {
        tryClaimIsletPine(board, feat.box, internalTrees);
      }

      dressIsletSecondaryAccents({
        board,
        box: feat.box,
        wildernessProps,
        internalTrees,
        tallGrassGrid: variant === 'coastal_cottage' ? undefined : tallGrassGrid,
        allowPlayableTallGrass,
        accentIndex: curIdx
      });
    }
  }
}

export function formatSeaRouteName(
  routeNumber: number,
  archetype: SurfRouteArchetype
): DisplayText {
  const label = SEA_ROUTE_LABELS[archetype];
  return `Ruta Marítima ${routeNumber} · ${label}` as DisplayText;
}

function makeExpandedSeaBox(
  pts: readonly RouteWaypoint[],
  islets: readonly SurfIsletFeature[],
  hw: number,
  mapWidth: number,
  mapHeight: number
): ParcelBoxRect {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x - hw < minX) minX = p.x - hw;
    if (p.x + hw + 1 > maxX) maxX = p.x + hw + 1;
    if (p.y - hw < minY) minY = p.y - hw;
    if (p.y + hw + 1 > maxY) maxY = p.y + hw + 1;
  }
  for (const feat of islets) {
    if (feat.box.x - 2 < minX) minX = feat.box.x - 2;
    if (feat.box.x + feat.box.w + 2 > maxX) maxX = feat.box.x + feat.box.w + 2;
    if (feat.box.y - 2 < minY) minY = feat.box.y - 2;
    if (feat.box.y + feat.box.h + 2 > maxY) maxY = feat.box.y + feat.box.h + 2;
  }
  minX = Math.max(0, minX);
  minY = Math.max(0, minY);
  maxX = Math.min(mapWidth, Math.max(minX + MARINE_TUNING.minSeaMacroBoxDim, maxX));
  maxY = Math.min(mapHeight, Math.max(minY + MARINE_TUNING.minSeaMacroBoxDim, maxY));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/**
 * Builds wide, non-fragmented Game-Freak-style maritime macro-boxes (1 straight bay or 2 clean L-legs)
 * wrapping the navigable water strait and resting islets cleanly without tiny stair-step boxes.
 */
const SEA_INTERIOR_TUNING = {
  borderInset: 1,
  endClearance: 2,
  reefStepSpacing: 10,
  spineClearanceRadius: 2.0,
  landClearanceRadius: 1,
  minReefClusterSize: 5
} as const;

const VERTICAL_REEF_SHAPES: readonly (readonly (readonly [number, number])[])[] = [
  [
    [0, 0],
    [1, 1],
    [0, 2],
    [1, 3],
    [0, 4]
  ],
  [
    [1, 0],
    [0, 1],
    [1, 2],
    [0, 3],
    [1, 4]
  ],
  [
    [0, 0],
    [1, 1],
    [2, 2],
    [1, 3],
    [0, 4]
  ]
] as const;

const HORIZONTAL_REEF_SHAPES: readonly (readonly (readonly [number, number])[])[] = [
  [
    [0, 0],
    [1, 1],
    [2, 0],
    [3, 1],
    [4, 0]
  ],
  [
    [0, 1],
    [1, 0],
    [2, 1],
    [3, 0],
    [4, 1]
  ],
  [
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 1],
    [4, 0]
  ]
] as const;

function isCellNearDryLand(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  x: number,
  y: number,
  radius: number
): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const t = terrainMatrix[y + dy]?.[x + dx];
      if (t !== 'water' && t !== 'water_deep') return true;
    }
  }
  return false;
}

function isCellClearOfWaypoints(
  x: number,
  y: number,
  waypoints: readonly RouteWaypoint[],
  minRadius: number
): boolean {
  const minSq = minRadius * minRadius;
  for (const wp of waypoints) {
    const dx = wp.x - x;
    const dy = wp.y - y;
    if (dx * dx + dy * dy < minSq) return false;
  }
  return true;
}

export interface ComposeSeaRouteInteriorOptions {
  readonly seaRouteBoxes: readonly ParcelBoxRect[];
  readonly waypoints: readonly RouteWaypoint[];
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly maritimeRockObstacles: {
    readonly x: number;
    readonly y: number;
    readonly prefabFile: string;
  }[];
  readonly occupiedKeys: Set<string>;
  readonly seed: number;
  readonly width: number;
  readonly height: number;
}

function canPlaceReefFormationAt(opts: {
  readonly ox: number;
  readonly oy: number;
  readonly shape: readonly (readonly [number, number])[];
  readonly box: ParcelBoxRect;
  readonly waypoints: readonly RouteWaypoint[];
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly occupiedKeys: ReadonlySet<string>;
  readonly width: number;
  readonly height: number;
}): boolean {
  const { ox, oy, shape, box, waypoints, terrainMatrix, bridgeGrid, occupiedKeys, width, height } =
    opts;
  const inset = SEA_INTERIOR_TUNING.borderInset;
  for (const [dx, dy] of shape) {
    const gx = ox + dx;
    const gy = oy + dy;
    if (
      gx < box.x + inset ||
      gx >= box.x + box.w - inset ||
      gy < box.y + inset ||
      gy >= box.y + box.h - inset ||
      gx < 4 ||
      gx >= width - 4 ||
      gy < 4 ||
      gy >= height - 4
    ) {
      return false;
    }
    if (
      bridgeGrid[gy]?.[gx] ||
      occupiedKeys.has(`${gx}_${gy}`) ||
      occupiedKeys.has(`${gx - 1}_${gy}`) ||
      occupiedKeys.has(`${gx + 1}_${gy}`) ||
      occupiedKeys.has(`${gx}_${gy - 1}`) ||
      occupiedKeys.has(`${gx}_${gy + 1}`)
    ) {
      return false;
    }
    if (isCellNearDryLand(terrainMatrix, gx, gy, SEA_INTERIOR_TUNING.landClearanceRadius)) {
      return false;
    }
    if (!isCellClearOfWaypoints(gx, gy, waypoints, SEA_INTERIOR_TUNING.spineClearanceRadius)) {
      return false;
    }
  }
  return true;
}

/**
 * Maritime counterpart to `composeParcelRoute`: populates every sea route box interior with
 * cohesive FireRed curved reef slalom formations (5-rock crescents that pass reef-speck pruning
 * and keep the navigable Surf waypoint spine 100% unobstructed).
 */
export function composeSeaRouteInterior(opts: ComposeSeaRouteInteriorOptions): void {
  const {
    seaRouteBoxes,
    waypoints,
    terrainMatrix,
    bridgeGrid,
    maritimeRockObstacles,
    occupiedKeys,
    seed,
    width,
    height
  } = opts;
  const existingKeys = new Set<string>(occupiedKeys);
  for (const r of maritimeRockObstacles) {
    existingKeys.add(`${r.x}_${r.y}`);
  }

  for (let bIdx = 0; bIdx < seaRouteBoxes.length; bIdx++) {
    const box = seaRouteBoxes[bIdx]!;
    const isVertical = box.h >= box.w;
    const longStart = (isVertical ? box.y : box.x) + SEA_INTERIOR_TUNING.endClearance;
    const longEnd = (isVertical ? box.y + box.h : box.x + box.w) - SEA_INTERIOR_TUNING.endClearance;
    const shortStart = (isVertical ? box.x : box.y) + SEA_INTERIOR_TUNING.borderInset;
    const shortEnd =
      (isVertical ? box.x + box.w : box.y + box.h) - SEA_INTERIOR_TUNING.borderInset - 2;
    if (longEnd <= longStart || shortEnd <= shortStart) continue;

    const shapePool = isVertical ? VERTICAL_REEF_SHAPES : HORIZONTAL_REEF_SHAPES;
    const scanRetryStep = 2 as const;
    let stepIdx = 0;
    for (let pos = longStart; pos < longEnd;) {
      const shape = shapePool[Math.abs(seed + bIdx * 5 + stepIdx) % shapePool.length]!;
      const crossOffsets: number[] = [];
      if (stepIdx % 2 === 0) {
        for (let c = shortStart; c <= shortEnd; c++) crossOffsets.push(c);
      } else {
        for (let c = shortEnd; c >= shortStart; c--) crossOffsets.push(c);
      }

      let placedAtPos = false;
      for (const cross of crossOffsets) {
        const ox = isVertical ? cross : pos;
        const oy = isVertical ? pos : cross;
        if (
          !canPlaceReefFormationAt({
            ox,
            oy,
            shape,
            box,
            waypoints,
            terrainMatrix,
            bridgeGrid,
            occupiedKeys: existingKeys,
            width,
            height
          })
        ) {
          continue;
        }
        for (const [dx, dy] of shape) {
          const gx = ox + dx;
          const gy = oy + dy;
          existingKeys.add(`${gx}_${gy}`);
          maritimeRockObstacles.push({
            x: gx,
            y: gy,
            prefabFile: 'poke_water_rocks_calm.png'
          });
        }
        placedAtPos = true;
        break;
      }
      if (placedAtPos) {
        stepIdx++;
        pos += SEA_INTERIOR_TUNING.reefStepSpacing;
      } else {
        pos += scanRetryStep;
      }
    }
  }
}

export function buildMaritimeRouteBoxes(opts: {
  readonly waypoints: readonly RouteWaypoint[];
  readonly islets: readonly SurfIsletFeature[];
  readonly mapWidth: number;
  readonly mapHeight: number;
}): readonly ParcelBoxRect[] {
  const { waypoints, islets, mapWidth, mapHeight } = opts;
  const hw = MARINE_TUNING.seaCorridorHalfWidth;
  if (waypoints.length === 0 && islets.length === 0) return [];
  if (waypoints.length < 2) {
    return [makeExpandedSeaBox(waypoints, islets, hw, mapWidth, mapHeight)];
  }

  const first = waypoints[0]!;
  const last = waypoints[waypoints.length - 1]!;
  const spanX = Math.abs(last.x - first.x);
  const spanY = Math.abs(last.y - first.y);

  // Use 2 perpendicular macro-legs only for genuine large L-bends; otherwise 1 single wide sea bay box
  if (
    waypoints.length >= MARINE_TUNING.minSplitWaypoints &&
    spanX >= MARINE_TUNING.lBendMinAxisSpan &&
    spanY >= MARINE_TUNING.lBendMinAxisSpan
  ) {
    const midIdx = Math.floor(waypoints.length / 2);
    const legA = waypoints.slice(0, midIdx + 1);
    const legB = waypoints.slice(midIdx);
    const midX = waypoints[midIdx]!.x;
    const isFirstHalfIslet = (f: SurfIsletFeature): boolean =>
      Math.hypot(f.box.x - first.x, f.box.y - first.y) <=
        Math.hypot(f.box.x - last.x, f.box.y - last.y) || f.box.x <= midX;
    return [
      makeExpandedSeaBox(legA, islets.filter(isFirstHalfIslet), hw, mapWidth, mapHeight),
      makeExpandedSeaBox(
        legB,
        islets.filter((f) => !isFirstHalfIslet(f)),
        hw,
        mapWidth,
        mapHeight
      )
    ];
  }

  return [makeExpandedSeaBox(waypoints, islets, hw, mapWidth, mapHeight)];
}
