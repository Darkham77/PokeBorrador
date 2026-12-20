/**
 * test_aventura/logic/map/parcelRoutePlanning.ts
 *
 * GEOGRAPHY-DRIVEN ROUTE GENOME, MULTI-SEGMENT ENVELOPE & INTERNAL RELIEF PLANNER
 *
 * Replaces uniform rectangular route corridors with varied, topology-aware envelopes:
 *   - Geographic & topological personality scoring (coast, mountains, rivers, starter, League, cycles)
 *   - Multi-segment envelopes: short transitions, pinch-and-meadow clearings, asymmetric plazas,
 *     and dual-lane forked routes (main lane + branch detour)
 *   - Internal rocky cliff reliefs for mountain passes & League approaches (pre-autotile)
 */

import {
  ROUTE_PERSONALITIES,
  type RouteCorridorShape,
  type RouteFenceTheme,
  type RouteGenome,
  type RouteHmRole,
  type RouteInternalReliefSpec,
  type RoutePersonality,
  type RouteTopoRole
} from '../../types/map/routeDesignTypes.ts';
import type { RegionalClimateProfile } from './parcelClimateProfiles.ts';
import type { RectBox } from './parcelOccupancyBoard.ts';
import type { BayCutoutSpec } from './parcelRegionLayouts.ts';
import { type GridWaypoint, snapEven } from './parcelRngUtils.ts';

export interface RouteEdgePlanContext {
  readonly fromId: string;
  readonly toId: string;
  readonly fromBox: RectBox;
  readonly toBox: RectBox;
  readonly isVertical: boolean;
  readonly spanLength: number;
  readonly isStarterAdj: boolean;
  readonly isLeagueAdj: boolean;
  readonly isCycleShortcut: boolean;
  readonly isCoastal: boolean;
  readonly isMountainZone: boolean;
  readonly allowRiver: boolean;
  readonly isGated: boolean;
  readonly hasCoastalBridge: boolean;
  readonly profile: RegionalClimateProfile;
  readonly prevPersonalities: readonly (RoutePersonality | undefined)[];
  readonly personalityCounts: Readonly<Record<RoutePersonality, number>>;
  readonly rng: () => number;
}

const ROUTE_PLAN_TUNING = {
  repeatPenalty: 5.2,
  diversityPenaltyStep: 1.15,
  coastalBonus: 3.3,
  landlockedCoastPenalty: -2.6,
  mountainBonus: 3.1,
  woodlandMountainPenalty: -1.8,
  woodlandForestBonus: 3.8,
  firstViridianLabyrinthBoost: 5.5,
  shortForestBonus: 1.0,
  meadowGardenBonus: 2.3,
  ledgeCycleBonus: 2.4,
  starterMeadowBonus: 2.1,
  defaultMeadowBonus: 0.8,
  riverLakelandBonus: 2.8,
  riverBaseBonus: 1.5,
  disallowedRiverScore: -999,
  rngJitterScale: 1.35,
  shortRouteSpanLimit: 14,
  starterShortMaxSpan: 20,
  forkMinSpan: 18,
  forkMinCrossWidth: 16,
  clearingMinSpan: 16,
  pinchMinSpan: 18,
  whitePicketProbThreshold: 0.45,
  starterWoodRailSkipProb: 0.3,
  gatedClearingRollThreshold: 0.45,
  forkShapeProbThreshold: 0.48,
  forkClearingFallbackThreshold: 0.78,
  pinchRollThreshold: 0.34,
  clearingRollThreshold: 0.68,
  evenSplitProb: 0.5,
  largeWorldThreshold: 256,
  mediumWorldThreshold: 200,
  caveTrainers: 1,
  starterLargeTrainers: 2,
  starterSmallTrainers: 1,
  mediumRichTrainers: 3,
  mediumStdTrainers: 2,
  richMaxTrainers: 5,
  richMinTrainers: 4,
  midMaxTrainers: 4,
  midMinTrainers: 3,
  stdMaxTrainers: 3,
  stdMinTrainers: 2,
  richRollThreshold: 0.4,
  midRollThreshold: 0.5,
  stdRollThreshold: 0.55,
  reliefMinCrossWidth: 18,
  reliefMargin: 3
} as const;

const ENVELOPE_TUNING = {
  tightMinPad: 5,
  tightMaxPad: 7,
  minShortCross: 12,
  pinchExpandPad: 6,
  mapEdgePad: 10,
  forkSideThreshold: 0.5,
  forkExtraCross: 10,
  plazaExtraCross: 8,
  branchInnerMargin: 4,
  branchOuterMargin: 2,
  branchOffset: 7,
  minBranchDelta: 6,
  obstacleClearPad: 2,
  branchJoinStartOffset: 2,
  branchJoinEndOffset: 3
} as const;

const RELIEF_TUNING = {
  wideMapThreshold: 320,
  maxReliefsWide: 3,
  maxReliefsStd: 2,
  minSegmentDim: 12,
  wideReliefSegW: 16,
  wideReliefW: 6,
  stdReliefW: 5,
  tallReliefSegH: 16,
  tallReliefH: 6,
  stdReliefH: 5,
  waypointClearPad: 3,
  siblingClearPad: 4,
  stairBottomMargin: 3,
  stairCenterOffset: 2,
  baseTier: 1
} as const;

function scoreGeographicAffinity(p: RoutePersonality, ctx: RouteEdgePlanContext): number {
  let score = 0;
  if (p === 'coastal_breeze') {
    score += ctx.isCoastal
      ? ROUTE_PLAN_TUNING.coastalBonus
      : ROUTE_PLAN_TUNING.landlockedCoastPenalty;
  } else if (p === 'mountain_pass') {
    score +=
      ctx.isMountainZone || ctx.isLeagueAdj
        ? ROUTE_PLAN_TUNING.mountainBonus
        : ctx.profile.archetype === 'emerald_woodland'
          ? ROUTE_PLAN_TUNING.woodlandMountainPenalty
          : 0;
  } else if (p === 'forest_fork') {
    if (
      (ctx.profile.archetype === 'emerald_woodland' || !ctx.isCoastal) &&
      !ctx.isMountainZone &&
      !ctx.isLeagueAdj
    ) {
      score +=
        ctx.spanLength >= ROUTE_PLAN_TUNING.shortRouteSpanLimit
          ? ROUTE_PLAN_TUNING.woodlandForestBonus
          : ROUTE_PLAN_TUNING.shortForestBonus;
    }
    if (
      (ctx.personalityCounts.forest_fork ?? 0) < 3 &&
      !ctx.isCoastal &&
      !ctx.isStarterAdj &&
      !ctx.isLeagueAdj &&
      ctx.spanLength >= ROUTE_PLAN_TUNING.clearingMinSpan
    ) {
      score +=
        (ctx.personalityCounts.forest_fork ?? 0) === 0
          ? ROUTE_PLAN_TUNING.firstViridianLabyrinthBoost + 3
          : ROUTE_PLAN_TUNING.firstViridianLabyrinthBoost;
    }
  } else if (p === 'flower_gardens') {
    if (ctx.isStarterAdj || ctx.profile.archetype === 'river_lakelands' || !ctx.isMountainZone) {
      score += ROUTE_PLAN_TUNING.meadowGardenBonus;
    }
  } else if (p === 'cascading_ledges') {
    if (
      ctx.isCycleShortcut ||
      ctx.isStarterAdj ||
      ctx.spanLength >= ROUTE_PLAN_TUNING.clearingMinSpan
    ) {
      score += ROUTE_PLAN_TUNING.ledgeCycleBonus;
    }
  } else if (p === 'classic_meadow') {
    score += ctx.isStarterAdj
      ? ROUTE_PLAN_TUNING.starterMeadowBonus
      : ROUTE_PLAN_TUNING.defaultMeadowBonus;
  } else if (p === 'river_crossing') {
    if (!ctx.allowRiver) return ROUTE_PLAN_TUNING.disallowedRiverScore;
    score +=
      ctx.profile.archetype === 'river_lakelands'
        ? ROUTE_PLAN_TUNING.riverLakelandBonus
        : ROUTE_PLAN_TUNING.riverBaseBonus;
  }
  return score;
}

/**
 * Selects a non-repeating RoutePersonality driven by actual coastal/mountain/river geography
 * and topological role in the region graph.
 */
export function resolveGeoRoutePersonality(ctx: RouteEdgePlanContext): RoutePersonality {
  let bestPersonality: RoutePersonality = 'classic_meadow';
  let bestScore = -Infinity;

  for (const candidate of ROUTE_PERSONALITIES) {
    if (candidate === 'river_crossing' && !ctx.allowRiver) continue;
    let score = scoreGeographicAffinity(candidate, ctx);
    if (ctx.prevPersonalities.includes(candidate)) {
      score -= ROUTE_PLAN_TUNING.repeatPenalty;
    }
    score -= (ctx.personalityCounts[candidate] ?? 0) * ROUTE_PLAN_TUNING.diversityPenaltyStep;
    score += ctx.rng() * ROUTE_PLAN_TUNING.rngJitterScale;
    if (score > bestScore) {
      bestScore = score;
      bestPersonality = candidate;
    }
  }

  return bestPersonality;
}

function resolveTopoRole(opts: {
  readonly personality: RoutePersonality;
  readonly isStarterAdj: boolean;
  readonly isLeagueAdj: boolean;
  readonly isCycleShortcut: boolean;
  readonly isCaveRoute: boolean;
  readonly spanLength: number;
}): RouteTopoRole {
  if (opts.isCaveRoute) return 'cave_foothill';
  if (opts.isLeagueAdj) return 'league_approach';
  if (opts.isStarterAdj && opts.spanLength <= ROUTE_PLAN_TUNING.starterShortMaxSpan) {
    return 'starter_short';
  }
  if (opts.isCycleShortcut) return 'cycle_shortcut';
  if (opts.personality === 'coastal_breeze') return 'coastal_corridor';
  if (opts.personality === 'mountain_pass') return 'mountain_traverse';
  return 'regional_highway';
}

function resolveFenceTheme(
  personality: RoutePersonality,
  topoRole: RouteTopoRole,
  rng: () => number
): RouteFenceTheme {
  if (personality === 'flower_gardens') {
    return rng() > ROUTE_PLAN_TUNING.whitePicketProbThreshold ? 'white_picket' : 'wood_rail';
  }
  if (personality === 'classic_meadow' || topoRole === 'starter_short') {
    if (rng() <= ROUTE_PLAN_TUNING.starterWoodRailSkipProb) return 'none';
    return topoRole === 'starter_short' ? 'wood_rail' : 'wood_post';
  }
  if (
    personality === 'forest_fork' ||
    personality === 'mountain_pass' ||
    personality === 'coastal_breeze'
  ) {
    return 'wood_post';
  }
  return 'none';
}

function resolveCorridorShape(opts: {
  readonly personality: RoutePersonality;
  readonly topoRole: RouteTopoRole;
  readonly spanLength: number;
  readonly isGated: boolean;
  readonly hasRiver: boolean;
  readonly hasCoastalBridge: boolean;
  readonly rng: () => number;
}): RouteCorridorShape {
  if (opts.hasCoastalBridge) return 'coastal_promenade';
  if (opts.spanLength <= ROUTE_PLAN_TUNING.shortRouteSpanLimit) return 'short_transition';
  if (opts.isGated || opts.hasRiver) {
    return opts.spanLength >= ROUTE_PLAN_TUNING.pinchMinSpan &&
      opts.rng() > ROUTE_PLAN_TUNING.gatedClearingRollThreshold
      ? 'clearing_plaza'
      : 'winding_s_corridor';
  }

  const roll = opts.rng();
  if (
    opts.spanLength >= ROUTE_PLAN_TUNING.forkMinSpan &&
    (opts.personality === 'forest_fork' ||
      opts.personality === 'cascading_ledges' ||
      opts.topoRole === 'cycle_shortcut' ||
      opts.topoRole === 'mountain_traverse')
  ) {
    if (roll < ROUTE_PLAN_TUNING.forkShapeProbThreshold) return 'dual_lane_fork';
    if (roll < ROUTE_PLAN_TUNING.forkClearingFallbackThreshold) return 'clearing_plaza';
    return 'pinch_and_meadow';
  }

  if (opts.spanLength >= ROUTE_PLAN_TUNING.pinchMinSpan) {
    if (roll < ROUTE_PLAN_TUNING.pinchRollThreshold) return 'pinch_and_meadow';
    if (roll < ROUTE_PLAN_TUNING.clearingRollThreshold) return 'clearing_plaza';
    return 'winding_s_corridor';
  }

  return roll < ROUTE_PLAN_TUNING.evenSplitProb ? 'clearing_plaza' : 'winding_s_corridor';
}

function resolveHmRole(
  personality: RoutePersonality,
  topoRole: RouteTopoRole,
  corridorShape: RouteCorridorShape,
  isGated: boolean
): RouteHmRole {
  if (isGated) return 'none';
  if (corridorShape === 'dual_lane_fork') {
    return personality === 'mountain_pass' || topoRole === 'league_approach'
      ? 'strength_gate'
      : 'cut_shortcut';
  }
  if (personality === 'forest_fork' || personality === 'mountain_pass') {
    return 'cut_treasure_alcove';
  }
  return 'none';
}

function resolveTargetTrainerCount(
  mapWidth: number,
  topoRole: RouteTopoRole,
  corridorShape: RouteCorridorShape,
  rng: () => number
): number {
  if (topoRole === 'cave_foothill') return ROUTE_PLAN_TUNING.caveTrainers;
  if (topoRole === 'starter_short') {
    return mapWidth >= ROUTE_PLAN_TUNING.largeWorldThreshold
      ? ROUTE_PLAN_TUNING.starterLargeTrainers
      : ROUTE_PLAN_TUNING.starterSmallTrainers;
  }
  if (mapWidth < ROUTE_PLAN_TUNING.mediumWorldThreshold) {
    return corridorShape === 'dual_lane_fork' || corridorShape === 'clearing_plaza'
      ? ROUTE_PLAN_TUNING.mediumRichTrainers
      : ROUTE_PLAN_TUNING.mediumStdTrainers;
  }
  if (corridorShape === 'dual_lane_fork' || topoRole === 'league_approach') {
    return rng() > ROUTE_PLAN_TUNING.richRollThreshold
      ? ROUTE_PLAN_TUNING.richMaxTrainers
      : ROUTE_PLAN_TUNING.richMinTrainers;
  }
  if (corridorShape === 'clearing_plaza' || corridorShape === 'pinch_and_meadow') {
    return rng() > ROUTE_PLAN_TUNING.midRollThreshold
      ? ROUTE_PLAN_TUNING.midMaxTrainers
      : ROUTE_PLAN_TUNING.midMinTrainers;
  }
  return rng() > ROUTE_PLAN_TUNING.stdRollThreshold
    ? ROUTE_PLAN_TUNING.stdMaxTrainers
    : ROUTE_PLAN_TUNING.stdMinTrainers;
}

export function buildRouteGenome(opts: {
  readonly mapWidth: number;
  readonly personality: RoutePersonality;
  readonly isStarterAdj: boolean;
  readonly isLeagueAdj: boolean;
  readonly isCycleShortcut: boolean;
  readonly isCaveRoute: boolean;
  readonly spanLength: number;
  readonly isGated: boolean;
  readonly hasRiver: boolean;
  readonly hasCoastalBridge: boolean;
  readonly rng: () => number;
}): RouteGenome {
  const topoRole = resolveTopoRole(opts);
  const corridorShape = resolveCorridorShape({ ...opts, topoRole });
  const fenceTheme = resolveFenceTheme(opts.personality, topoRole, opts.rng);
  const hmRole = resolveHmRole(opts.personality, topoRole, corridorShape, opts.isGated);
  const targetTrainerCount = resolveTargetTrainerCount(
    opts.mapWidth,
    topoRole,
    corridorShape,
    opts.rng
  );
  return {
    topoRole,
    corridorShape,
    fenceTheme,
    hmRole,
    targetTrainerCount
  };
}

function overlapsAnyObstacle(
  box: RectBox,
  placedBoxes: readonly RectBox[],
  bayCutouts: readonly BayCutoutSpec[],
  pad: number
): boolean {
  for (const other of placedBoxes) {
    if (
      box.x - pad < other.x + other.w &&
      box.x + box.w + pad > other.x &&
      box.y - pad < other.y + other.h &&
      box.y + box.h + pad > other.y
    ) {
      return true;
    }
  }
  for (const bay of bayCutouts) {
    if (
      box.x - pad <= bay.maxX &&
      box.x + box.w + pad > bay.minX &&
      box.y - pad <= bay.maxY &&
      box.y + box.h + pad > bay.minY
    ) {
      return true;
    }
  }
  return false;
}

function buildVerticalMorphEnvelope(opts: {
  readonly baseBox: RectBox;
  readonly mainWaypoints: readonly GridWaypoint[];
  readonly genome: RouteGenome;
  readonly placedBoxes: readonly RectBox[];
  readonly bayCutouts: readonly BayCutoutSpec[];
  readonly mapW: number;
  readonly rng: () => number;
}): {
  readonly segments: readonly RectBox[];
  readonly branchWaypoints?: readonly GridWaypoint[];
  readonly resolvedShape: RouteCorridorShape;
} {
  const { baseBox, mainWaypoints, genome, placedBoxes, bayCutouts, mapW, rng } = opts;
  const startY = baseBox.y;
  const endY = baseBox.y + baseBox.h;
  const spanH = baseBox.h;
  const startWp = mainWaypoints[0]!;
  const endWp = mainWaypoints[mainWaypoints.length - 1]!;

  if (genome.corridorShape === 'short_transition') {
    const tightMinX = Math.max(
      baseBox.x,
      Math.min(startWp.x, endWp.x) - ENVELOPE_TUNING.tightMinPad
    );
    const tightMaxX = Math.min(
      baseBox.x + baseBox.w,
      Math.max(startWp.x, endWp.x) + ENVELOPE_TUNING.tightMaxPad
    );
    const tightW = snapEven(Math.max(ENVELOPE_TUNING.minShortCross, tightMaxX - tightMinX));
    return {
      segments: [{ x: snapEven(tightMinX), y: startY, w: Math.min(baseBox.w, tightW), h: spanH }],
      resolvedShape: 'short_transition'
    };
  }

  if (
    (genome.corridorShape === 'clearing_plaza' ||
      genome.corridorShape === 'dual_lane_fork' ||
      genome.corridorShape === 'pinch_and_meadow') &&
    spanH >= ROUTE_PLAN_TUNING.clearingMinSpan
  ) {
    const sideDir = rng() > ENVELOPE_TUNING.forkSideThreshold ? 1 : -1;
    const extraW =
      genome.corridorShape === 'dual_lane_fork'
        ? ENVELOPE_TUNING.forkExtraCross
        : genome.corridorShape === 'pinch_and_meadow'
          ? ENVELOPE_TUNING.pinchExpandPad
          : ENVELOPE_TUNING.plazaExtraCross;
    // Expand the full continuous macro-box edge-to-edge (zero tiny residual caps against cities)
    const expandX =
      sideDir > 0 ? baseBox.x : snapEven(Math.max(ENVELOPE_TUNING.mapEdgePad, baseBox.x - extraW));
    const expandW = snapEven(
      Math.min(mapW - ENVELOPE_TUNING.mapEdgePad - expandX, baseBox.w + extraW)
    );
    const wideBox: RectBox = { x: expandX, y: startY, w: expandW, h: spanH };

    if (
      !overlapsAnyObstacle(wideBox, placedBoxes, bayCutouts, ENVELOPE_TUNING.obstacleClearPad) &&
      wideBox.w >= ROUTE_PLAN_TUNING.forkMinCrossWidth
    ) {
      if (genome.corridorShape === 'dual_lane_fork') {
        const branchX = snapEven(
          sideDir > 0
            ? Math.min(
                wideBox.x + wideBox.w - ENVELOPE_TUNING.branchInnerMargin,
                Math.max(startWp.x, endWp.x) + ENVELOPE_TUNING.branchOffset
              )
            : Math.max(
                wideBox.x + ENVELOPE_TUNING.branchOuterMargin,
                Math.min(startWp.x, endWp.x) - ENVELOPE_TUNING.branchOffset
              )
        );
        if (
          Math.abs(branchX - startWp.x) >= ENVELOPE_TUNING.minBranchDelta &&
          Math.abs(branchX - endWp.x) >= ENVELOPE_TUNING.minBranchDelta
        ) {
          const branchWaypoints: readonly GridWaypoint[] = [
            { x: startWp.x, y: startY + ENVELOPE_TUNING.branchJoinStartOffset },
            { x: branchX, y: startY + ENVELOPE_TUNING.branchJoinStartOffset },
            { x: branchX, y: endY - ENVELOPE_TUNING.branchJoinEndOffset },
            { x: endWp.x, y: endY - ENVELOPE_TUNING.branchJoinEndOffset }
          ];
          return { segments: [wideBox], branchWaypoints, resolvedShape: 'dual_lane_fork' };
        }
      }
      return {
        segments: [wideBox],
        resolvedShape:
          genome.corridorShape === 'pinch_and_meadow' ? 'pinch_and_meadow' : 'clearing_plaza'
      };
    }
  }

  return { segments: [baseBox], resolvedShape: 'winding_s_corridor' };
}

function buildHorizontalMorphEnvelope(opts: {
  readonly baseBox: RectBox;
  readonly mainWaypoints: readonly GridWaypoint[];
  readonly genome: RouteGenome;
  readonly placedBoxes: readonly RectBox[];
  readonly bayCutouts: readonly BayCutoutSpec[];
  readonly mapH: number;
  readonly rng: () => number;
}): {
  readonly segments: readonly RectBox[];
  readonly branchWaypoints?: readonly GridWaypoint[];
  readonly resolvedShape: RouteCorridorShape;
} {
  const { baseBox, mainWaypoints, genome, placedBoxes, bayCutouts, mapH, rng } = opts;
  const startX = baseBox.x;
  const endX = baseBox.x + baseBox.w;
  const spanW = baseBox.w;
  const startWp = mainWaypoints[0]!;
  const endWp = mainWaypoints[mainWaypoints.length - 1]!;

  if (genome.corridorShape === 'short_transition') {
    const tightMinY = Math.max(
      baseBox.y,
      Math.min(startWp.y, endWp.y) - ENVELOPE_TUNING.tightMinPad
    );
    const tightMaxY = Math.min(
      baseBox.y + baseBox.h,
      Math.max(startWp.y, endWp.y) + ENVELOPE_TUNING.tightMaxPad
    );
    const tightH = snapEven(Math.max(ENVELOPE_TUNING.minShortCross, tightMaxY - tightMinY));
    return {
      segments: [{ x: startX, y: snapEven(tightMinY), w: spanW, h: Math.min(baseBox.h, tightH) }],
      resolvedShape: 'short_transition'
    };
  }

  if (
    (genome.corridorShape === 'clearing_plaza' ||
      genome.corridorShape === 'dual_lane_fork' ||
      genome.corridorShape === 'pinch_and_meadow') &&
    spanW >= ROUTE_PLAN_TUNING.clearingMinSpan
  ) {
    const sideDir = rng() > ENVELOPE_TUNING.forkSideThreshold ? 1 : -1;
    const extraH =
      genome.corridorShape === 'dual_lane_fork'
        ? ENVELOPE_TUNING.forkExtraCross
        : genome.corridorShape === 'pinch_and_meadow'
          ? ENVELOPE_TUNING.pinchExpandPad
          : ENVELOPE_TUNING.plazaExtraCross;
    // Expand the full continuous macro-box edge-to-edge (zero tiny residual caps against cities)
    const expandY =
      sideDir > 0 ? baseBox.y : snapEven(Math.max(ENVELOPE_TUNING.mapEdgePad, baseBox.y - extraH));
    const expandH = snapEven(
      Math.min(mapH - ENVELOPE_TUNING.mapEdgePad - expandY, baseBox.h + extraH)
    );
    const wideBox: RectBox = { x: startX, y: expandY, w: spanW, h: expandH };

    if (
      !overlapsAnyObstacle(wideBox, placedBoxes, bayCutouts, ENVELOPE_TUNING.obstacleClearPad) &&
      wideBox.h >= ROUTE_PLAN_TUNING.forkMinCrossWidth
    ) {
      if (genome.corridorShape === 'dual_lane_fork') {
        const branchY = snapEven(
          sideDir > 0
            ? Math.min(
                wideBox.y + wideBox.h - ENVELOPE_TUNING.branchInnerMargin,
                Math.max(startWp.y, endWp.y) + ENVELOPE_TUNING.branchOffset
              )
            : Math.max(
                wideBox.y + ENVELOPE_TUNING.branchOuterMargin,
                Math.min(startWp.y, endWp.y) - ENVELOPE_TUNING.branchOffset
              )
        );
        if (
          Math.abs(branchY - startWp.y) >= ENVELOPE_TUNING.minBranchDelta &&
          Math.abs(branchY - endWp.y) >= ENVELOPE_TUNING.minBranchDelta
        ) {
          const branchWaypoints: readonly GridWaypoint[] = [
            { x: startX + ENVELOPE_TUNING.branchJoinStartOffset, y: startWp.y },
            { x: startX + ENVELOPE_TUNING.branchJoinStartOffset, y: branchY },
            { x: endX - ENVELOPE_TUNING.branchJoinEndOffset, y: branchY },
            { x: endX - ENVELOPE_TUNING.branchJoinEndOffset, y: endWp.y }
          ];
          return { segments: [wideBox], branchWaypoints, resolvedShape: 'dual_lane_fork' };
        }
      }
      return {
        segments: [wideBox],
        resolvedShape:
          genome.corridorShape === 'pinch_and_meadow' ? 'pinch_and_meadow' : 'clearing_plaza'
      };
    }
  }

  return { segments: [baseBox], resolvedShape: 'winding_s_corridor' };
}

export function buildMorphableRouteEnvelope(opts: {
  readonly isVertical: boolean;
  readonly baseBox: RectBox;
  readonly mainWaypoints: readonly GridWaypoint[];
  readonly genome: RouteGenome;
  readonly placedBoxes: readonly RectBox[];
  readonly bayCutouts: readonly BayCutoutSpec[];
  readonly mapW: number;
  readonly mapH: number;
  readonly rng: () => number;
}): {
  readonly segments: readonly RectBox[];
  readonly branchWaypoints?: readonly GridWaypoint[];
  readonly genome: RouteGenome;
} {
  const result = opts.isVertical
    ? buildVerticalMorphEnvelope(opts)
    : buildHorizontalMorphEnvelope(opts);
  return {
    segments: result.segments,
    branchWaypoints: result.branchWaypoints,
    genome:
      result.resolvedShape === opts.genome.corridorShape
        ? opts.genome
        : { ...opts.genome, corridorShape: result.resolvedShape }
  };
}

function isBoxClearOfWaypoints(
  box: RectBox,
  waypoints: readonly GridWaypoint[],
  pad: number
): boolean {
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]!;
    const b = waypoints[i + 1]!;
    const minX = Math.min(a.x, b.x) - pad;
    const maxX = Math.max(a.x, b.x) + 1 + pad;
    const minY = Math.min(a.y, b.y) - pad;
    const maxY = Math.max(a.y, b.y) + 1 + pad;
    if (box.x < maxX && box.x + box.w > minX && box.y < maxY && box.y + box.h > minY) {
      return false;
    }
  }
  return true;
}

/**
 * Generates up to 1-2 compact internal mountain cliff outcrops/terraces inside wide
 * mountain_pass or league_approach segments so mountain trails wrap around real elevation.
 */
export function buildRouteInternalReliefs(opts: {
  readonly personality: RoutePersonality;
  readonly topoRole: RouteTopoRole;
  readonly segments: readonly RectBox[];
  readonly mainWaypoints: readonly GridWaypoint[];
  readonly branchWaypoints?: readonly GridWaypoint[];
  readonly isGated: boolean;
  readonly hasRiver: boolean;
  readonly hasCoastalBridge: boolean;
  readonly maxMountainTier: number;
  readonly mapW: number;
}): readonly RouteInternalReliefSpec[] {
  if (
    opts.maxMountainTier < 1 ||
    opts.isGated ||
    opts.hasRiver ||
    opts.hasCoastalBridge ||
    (opts.personality !== 'mountain_pass' && opts.topoRole !== 'league_approach')
  ) {
    return [];
  }

  const maxReliefs =
    opts.mapW >= RELIEF_TUNING.wideMapThreshold
      ? RELIEF_TUNING.maxReliefsWide
      : RELIEF_TUNING.maxReliefsStd;
  const reliefs: RouteInternalReliefSpec[] = [];
  const margin = ROUTE_PLAN_TUNING.reliefMargin;

  for (const seg of opts.segments) {
    if (reliefs.length >= maxReliefs) break;
    if (
      seg.w < ROUTE_PLAN_TUNING.reliefMinCrossWidth &&
      seg.h < ROUTE_PLAN_TUNING.reliefMinCrossWidth
    ) {
      continue;
    }
    if (seg.w < RELIEF_TUNING.minSegmentDim || seg.h < RELIEF_TUNING.minSegmentDim) continue;

    const rw =
      seg.w >= RELIEF_TUNING.wideReliefSegW ? RELIEF_TUNING.wideReliefW : RELIEF_TUNING.stdReliefW;
    const rh =
      seg.h >= RELIEF_TUNING.tallReliefSegH ? RELIEF_TUNING.tallReliefH : RELIEF_TUNING.stdReliefH;
    const candPositions: readonly { readonly x: number; readonly y: number }[] = [
      { x: snapEven(seg.x + margin), y: snapEven(seg.y + margin) },
      { x: snapEven(seg.x + seg.w - margin - rw), y: snapEven(seg.y + margin) },
      { x: snapEven(seg.x + margin), y: snapEven(seg.y + seg.h - margin - rh) },
      {
        x: snapEven(seg.x + seg.w - margin - rw),
        y: snapEven(seg.y + seg.h - margin - rh)
      }
    ];

    for (const pos of candPositions) {
      const box: RectBox = { x: pos.x, y: pos.y, w: rw, h: rh };
      if (
        box.x < seg.x + margin ||
        box.x + box.w > seg.x + seg.w - margin ||
        box.y < seg.y + margin ||
        box.y + box.h > seg.y + seg.h - margin
      ) {
        continue;
      }
      if (!isBoxClearOfWaypoints(box, opts.mainWaypoints, RELIEF_TUNING.waypointClearPad)) continue;
      if (
        opts.branchWaypoints &&
        !isBoxClearOfWaypoints(box, opts.branchWaypoints, RELIEF_TUNING.waypointClearPad)
      ) {
        continue;
      }
      const pad = RELIEF_TUNING.siblingClearPad;
      if (
        reliefs.some(
          (r) =>
            box.x - pad < r.box.x + r.box.w &&
            box.x + box.w + pad > r.box.x &&
            box.y - pad < r.box.y + r.box.h &&
            box.y + box.h + pad > r.box.y
        )
      ) {
        continue;
      }
      const addStair =
        rw >= RELIEF_TUNING.wideReliefW &&
        rh >= RELIEF_TUNING.tallReliefH &&
        box.y + box.h + RELIEF_TUNING.stairBottomMargin <= seg.y + seg.h;
      reliefs.push({
        box,
        tier: RELIEF_TUNING.baseTier,
        stairX: addStair ? box.x + RELIEF_TUNING.stairCenterOffset : undefined
      });
      if (reliefs.length >= maxReliefs) break;
    }
  }

  return reliefs;
}
