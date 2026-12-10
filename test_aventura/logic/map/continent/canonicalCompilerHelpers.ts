/**
 * test_aventura/logic/map/continent/canonicalCompilerHelpers.ts
 *
 * SRP CANONICAL OVERRIDE HELPERS FOR `compileParcelBoxWorld()`
 *
 * Keeps `parcelBoxWorldEngine.ts` lean and Fallow-compliant while enabling canonical
 * Kanto & Johto blueprints to declare exact hydrography, sea routes, and city assignments.
 */

import type { DisplayText } from '@francogp/auditor';

import type {
  CanonicalCityOverride,
  CanonicalLakeSpec,
  CanonicalSeaRouteSpec,
  CanonicalTerrainOverrides
} from '../../../types/map/canonicalPresetTypes.ts';
import type { ParcelBoxRect, RouteEdge, RouteWaypoint } from '../../../types/map/poiTypes.ts';
import type {
  RouteGenome,
  RoutePersonality,
  SurfIsletFeature,
  SurfRoutePlan
} from '../../../types/map/routeDesignTypes.ts';
import type { SurfChannelProfile } from '../maritimeBarrierEngine.ts';
import type { CityDesignAssignment } from '../parcelCityPalettes.ts';
import type { RouteParcelBlueprint } from '../parcelRegionLayouts.ts';
import { createParcelRng } from '../parcelRegionLayouts.ts';
import { buildRouteGenome } from '../parcelRoutePlanning.ts';
import type { WaterTerrainKind } from '../waterAutotileEngine.ts';
import { carveOrganicLake, carveRiverSystem } from './riverHydrographyEngine.ts';

const CANONICAL_MAP_WIDTH = 400 as const;
const ROUTE_SEED_STRIDE = 97 as const;
const LAKE_ISLET_SEED_STEP = 37 as const;
const RIVER_SEED_BASE = 701 as const;
const LAKE_SEED_BASE = 829 as const;
const MIN_WORLD_PAD = 5 as const;
const LAKE_SCAN_PAD = 4 as const;
const ISLET_HALF_SCALE = 0.5 as const;
const ISLET_RADIUS_SCALE = 0.48 as const;

function buildCanonicalRouteGenome(opts: {
  readonly personality: RoutePersonality;
  readonly spanLength: number;
  readonly isStarterAdj?: boolean;
  readonly isLeagueAdj?: boolean;
  readonly isCaveRoute?: boolean;
  readonly isGated?: boolean;
  readonly hasRiver?: boolean;
  readonly hasCoastalBridge?: boolean;
  readonly seed: number;
}): RouteGenome {
  return buildRouteGenome({
    mapWidth: CANONICAL_MAP_WIDTH,
    personality: opts.personality,
    isStarterAdj: opts.isStarterAdj ?? false,
    isLeagueAdj: opts.isLeagueAdj ?? false,
    isCycleShortcut: false,
    isCaveRoute: opts.isCaveRoute ?? false,
    spanLength: opts.spanLength,
    isGated: opts.isGated ?? false,
    hasRiver: opts.hasRiver ?? false,
    hasCoastalBridge: opts.hasCoastalBridge ?? false,
    rng: createParcelRng(opts.seed)
  });
}

export interface CanonicalRouteRegistrar {
  readonly names: ReadonlyMap<DisplayText, DisplayText>;
  readonly register: (
    route: Omit<RouteParcelBlueprint, 'genome'>,
    label: DisplayText,
    opts?: { readonly isStarterAdj?: boolean; readonly isLeagueAdj?: boolean }
  ) => RouteParcelBlueprint;
}

export function createCanonicalRouteRegistrar(regionSeed: number): CanonicalRouteRegistrar {
  const names = new Map<DisplayText, DisplayText>();
  let routeSeedIdx = 1;
  const register: CanonicalRouteRegistrar['register'] = (route, label, opts) => {
    names.set(route.id, label);
    const spanLength = route.segments.reduce((acc, s) => acc + Math.max(s.w, s.h), 0);
    const isGated = route.fromId.startsWith('gate_') || route.toId.startsWith('gate_');
    const isCaveRoute =
      route.toId.endsWith('_entry') ||
      route.toId.endsWith('_exit') ||
      route.fromId.endsWith('_entry');
    return {
      ...route,
      genome: buildCanonicalRouteGenome({
        personality: route.personality,
        spanLength,
        isStarterAdj: opts?.isStarterAdj,
        isLeagueAdj: opts?.isLeagueAdj,
        isCaveRoute,
        isGated,
        hasRiver: Boolean(route.riverChannel),
        hasCoastalBridge: Boolean(route.coastalBridge),
        seed: regionSeed * ROUTE_SEED_STRIDE + routeSeedIdx++
      })
    };
  };
  return { names, register };
}

export function applyCanonicalCityOverrides(
  baseAssignments: ReadonlyMap<DisplayText, CityDesignAssignment>,
  cityOverrides?: ReadonlyMap<DisplayText, CanonicalCityOverride>
): Map<DisplayText, CityDesignAssignment> {
  const merged = new Map<DisplayText, CityDesignAssignment>(baseAssignments);
  if (!cityOverrides) return merged;
  for (const [cityId, override] of cityOverrides) {
    merged.set(cityId, override.assignment);
  }
  return merged;
}

function stampSingleCanonicalIslet(
  terrainMatrix: WaterTerrainKind[][],
  feat: SurfIsletFeature,
  width: number,
  height: number
): void {
  const box = feat.box;
  const cx = box.x + box.w * ISLET_HALF_SCALE;
  const cy = box.y + box.h * ISLET_HALF_SCALE;
  const rx = Math.max(2, box.w * ISLET_RADIUS_SCALE);
  const ry = Math.max(2, box.h * ISLET_RADIUS_SCALE);
  const y0 = Math.max(MIN_WORLD_PAD, box.y);
  const y1 = Math.min(height - MIN_WORLD_PAD, box.y + box.h);
  const x0 = Math.max(MIN_WORLD_PAD, box.x);
  const x1 = Math.min(width - MIN_WORLD_PAD, box.x + box.w);
  const fillKind: WaterTerrainKind = feat.kind === 'sandbar' ? 'sand' : 'grass';

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (Math.hypot((x - cx) / rx, (y - cy) / ry) <= 1.0) {
        terrainMatrix[y]![x] = fillKind;
      }
    }
  }
  if (!feat.grassCoreBox) return;
  const g = feat.grassCoreBox;
  const gy0 = Math.max(MIN_WORLD_PAD, g.y);
  const gy1 = Math.min(height - MIN_WORLD_PAD, g.y + g.h);
  const gx0 = Math.max(MIN_WORLD_PAD, g.x);
  const gx1 = Math.min(width - MIN_WORLD_PAD, g.x + g.w);
  for (let y = gy0; y < gy1; y++) {
    for (let x = gx0; x < gx1; x++) {
      terrainMatrix[y]![x] = 'grass';
    }
  }
}

export function sculptCanonicalSeaRoutePlans(
  terrainMatrix: WaterTerrainKind[][],
  seaRoutes: readonly CanonicalSeaRouteSpec[],
  width: number,
  height: number
): readonly SurfRoutePlan[] {
  const plans: SurfRoutePlan[] = [];
  for (const sea of seaRoutes) {
    const islets = sea.islets ?? [];
    for (const feat of islets) {
      stampSingleCanonicalIslet(terrainMatrix, feat, width, height);
    }
    plans.push({
      id: sea.id,
      targetCityId: sea.toCityId,
      coast: 'south',
      archetype: sea.archetype,
      islets
    });
  }
  return plans;
}

function stampLakeCenterIslet(
  mutableTerrain: WaterTerrainKind[][],
  lake: CanonicalLakeSpec,
  width: number,
  height: number
): void {
  if (!lake.centerIslet) return;
  const { rx, ry } = lake.centerIslet;
  const minY = Math.max(MIN_WORLD_PAD, Math.floor(lake.cy - ry));
  const maxY = Math.min(height - MIN_WORLD_PAD - 1, Math.ceil(lake.cy + ry));
  const minX = Math.max(MIN_WORLD_PAD, Math.floor(lake.cx - rx));
  const maxX = Math.min(width - MIN_WORLD_PAD - 1, Math.ceil(lake.cx + rx));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (Math.hypot((x - lake.cx) / rx, (y - lake.cy) / ry) <= 1.0) {
        mutableTerrain[y]![x] = 'grass';
      }
    }
  }
}

function copyScratchWaterCells(
  mutableTerrain: WaterTerrainKind[][],
  scratch: readonly (readonly WaterTerrainKind[])[],
  isProtectedFromFreshwater: (x: number, y: number) => boolean,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): void {
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (
        scratch[y]?.[x] === 'water' &&
        !isProtectedFromFreshwater(x, y) &&
        mutableTerrain[y]?.[x] === 'grass'
      ) {
        mutableTerrain[y]![x] = 'water';
      }
    }
  }
}

export function carveCanonicalHydrography(
  mutableTerrain: WaterTerrainKind[][],
  overrides: CanonicalTerrainOverrides,
  isProtectedFromFreshwater: (x: number, y: number) => boolean,
  width: number,
  height: number,
  seed: number
): void {
  for (let i = 0; i < overrides.explicitRivers.length; i++) {
    const river = overrides.explicitRivers[i]!;
    const scratch: WaterTerrainKind[][] = Array.from({ length: height }, () =>
      Array<WaterTerrainKind>(width).fill('grass')
    );
    carveRiverSystem(
      scratch,
      {
        id: river.id,
        name: river.id,
        points: [...river.points],
        width: river.width,
        meanderRoughness: river.meanderRoughness
      },
      seed + RIVER_SEED_BASE + i * LAKE_ISLET_SEED_STEP
    );
    copyScratchWaterCells(
      mutableTerrain,
      scratch,
      isProtectedFromFreshwater,
      MIN_WORLD_PAD,
      width - MIN_WORLD_PAD - 1,
      MIN_WORLD_PAD,
      height - MIN_WORLD_PAD - 1
    );
  }

  for (let i = 0; i < overrides.explicitLakes.length; i++) {
    const lake = overrides.explicitLakes[i]!;
    const scratch: WaterTerrainKind[][] = Array.from({ length: height }, () =>
      Array<WaterTerrainKind>(width).fill('grass')
    );
    carveOrganicLake(
      scratch,
      lake.cx,
      lake.cy,
      lake.radius,
      lake.roughness,
      seed + LAKE_SEED_BASE + i * LAKE_ISLET_SEED_STEP
    );
    const pad = Math.ceil(lake.radius) + LAKE_SCAN_PAD;
    copyScratchWaterCells(
      mutableTerrain,
      scratch,
      isProtectedFromFreshwater,
      Math.max(MIN_WORLD_PAD, Math.floor(lake.cx - pad)),
      Math.min(width - MIN_WORLD_PAD - 1, Math.ceil(lake.cx + pad)),
      Math.max(MIN_WORLD_PAD, Math.floor(lake.cy - pad)),
      Math.min(height - MIN_WORLD_PAD - 1, Math.ceil(lake.cy + pad))
    );
    stampLakeCenterIslet(mutableTerrain, lake, width, height);
  }
}

function expandOrthogonalGuideWaypoints(guide: readonly RouteWaypoint[]): readonly RouteWaypoint[] {
  if (guide.length <= 1) return guide;
  const out: RouteWaypoint[] = [];
  for (let i = 0; i < guide.length - 1; i++) {
    const a = guide[i]!;
    const b = guide[i + 1]!;
    let cx = a.x;
    let cy = a.y;
    out.push({ x: cx, y: cy });
    const sx = b.x >= cx ? 1 : -1;
    while (cx !== b.x) {
      cx += sx;
      out.push({ x: cx, y: cy });
    }
    const sy = b.y >= cy ? 1 : -1;
    while (cy !== b.y) {
      cy += sy;
      out.push({ x: cx, y: cy });
    }
  }
  return out;
}

export interface BuildCanonicalSeaEdgesParams {
  readonly seaRoutes: readonly CanonicalSeaRouteSpec[];
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly surfChannelProfiles: SurfChannelProfile[];
  readonly seaRouteBoxes: ParcelBoxRect[];
  readonly edges: RouteEdge[];
  readonly distanceEstimate: number;
}

export function buildCanonicalSeaRouteEdges(params: BuildCanonicalSeaEdgesParams): void {
  const {
    seaRoutes,
    terrainMatrix,
    bridgeGrid,
    surfChannelProfiles,
    seaRouteBoxes,
    edges,
    distanceEstimate
  } = params;

  for (const sea of seaRoutes) {
    const expanded = expandOrthogonalGuideWaypoints(sea.guideWaypoints);
    const waterWps = expanded.filter((wp) => {
      const t = terrainMatrix[wp.y]?.[wp.x];
      return (t === 'water' || t === 'water_deep') && !bridgeGrid[wp.y]?.[wp.x];
    });
    const effectiveWps = waterWps.length > 0 ? waterWps : expanded;

    if (!sea.isInlandRiver) {
      surfChannelProfiles.push({
        archetype: sea.archetype,
        waypoints: effectiveWps
      });
      seaRouteBoxes.push(...sea.boxes);
    }

    edges.push({
      id: sea.id,
      name: sea.name,
      fromNodeId: sea.fromCityId,
      toNodeId: sea.toCityId,
      routeType: 'water_crossing',
      distance: Math.max(distanceEstimate, expanded.length),
      waypoints: sea.guideWaypoints,
      parcelBoxes: sea.boxes,
      routeTheme: sea.archetype,
      isWaterCrossing: true,
      isSeaRoute: !sea.isInlandRiver,
      routeNumber: sea.routeNumber,
      ...(sea.gate ? { gate: sea.gate } : {}),
      ...(sea.fishingOverride ? { fishingOverride: sea.fishingOverride } : {})
    });
  }
}
