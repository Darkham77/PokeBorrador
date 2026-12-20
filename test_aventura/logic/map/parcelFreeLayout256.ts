/**
 * test_aventura/logic/map/parcelFreeLayout256.ts
 *
 * TRULY FREE PROCEDURAL 256x256 PARCEL REGION GENERATOR (BLOCK 2 — ASYMMETRIC GEOGRAPHY)
 *
 * Composes genuinely distinct Pokémon regional geographies per seed without rigid 4x4 symmetry:
 *   - Irregular band widths + diagonal brick-stagger + wide AABB-guarded city jitter
 *   - Asymmetric macro-silhouettes ('organic_arc', 'twin_valleys', 'diagonal_sweep', 'coastal_peninsula', 'grand_ring')
 *   - 6-11 mainland cities + Pokémon League (graph-farthest city) + Harbor City
 *   - 1-2 detached Badge 5+ Surf Islands on ANY open ocean flank (North, East, West, or South)
 *   - Long coastal Silence-Bridge crossings over open ocean bays/straits
 *   - Dual-mouth mountain tunnel caves piercing a shared massif between distinct valleys
 *   - Authentic FireRed Route Gatehouses, multi-axis rivers & hidden deep-forest lakes
 */

import type { DisplayText } from '@francogp/auditor';

import type { OceanicIsletSpec, RoutePersonality } from '../../types/map/routeDesignTypes.ts';
import {
  resolveRegionalClimateProfile,
  resolveScaledClimateTargets,
  type ParcelSliderOverrides,
  type RegionalClimateProfile
} from './parcelClimateProfiles.ts';
import {
  buildIrregularBandLayout,
  buildSurfCityBlueprints,
  computeAsymmetricCityBox,
  FREE_LAYOUT_SHAPES,
  planMultiCoastSurfIslands,
  reanchorSurfIslandsNearMainland,
  rectsOverlapWithPad,
  scoreShapeSectorBias,
  tryAttachCoastalBayBridge,
  tryBuildDualMouthMountainTunnel,
  type FreeLayoutShape,
  type IrregularBandLayout,
  type PlacedSectorCity,
  type SectorCoord
} from './parcelFreeLayoutFeatures.ts';
import {
  assertRegionalSettlementAndGymInvariants,
  FREE_LAYOUT_SCALE_CONFIGS,
  isEligibleRegionalGymCity,
  MIN_TOTAL_REGIONAL_SETTLEMENTS,
  PARCEL_SIZE_MEDIUM,
  REQUIRED_REGIONAL_GYM_COUNT,
  type ParcelBoxWorldSize
} from './parcelFreeLayoutScale.ts';
import type { RectBox } from './parcelOccupancyBoard.ts';
import { planSecondaryOceanicIslets } from './parcelOceanicIslets.ts';
import {
  createParcelRng,
  PARCEL_LEAGUE_STYLES,
  type BayCutoutSpec,
  type CityParcelBlueprint,
  type CityPersonality,
  type CityStreetPattern,
  type MountainMassifSpec,
  type ParcelLeagueStyle,
  type ParcelRegionBlueprint,
  type RouteGateSpec,
  type RouteJunctionSpec,
  type RouteParcelBlueprint
} from './parcelRegionLayouts.ts';
import { pickFrom, sectorKey, shuffleDeterministic, snapEven } from './parcelRngUtils.ts';
import {
  buildMorphableRouteEnvelope,
  buildRouteGenome,
  buildRouteInternalReliefs,
  resolveGeoRoutePersonality
} from './parcelRoutePlanning.ts';

const TOWN_NAMES_POOL = [
  'Ciudad Central',
  'Villa Roble',
  'Ciudad Cumbre',
  'Pueblo Sierra',
  'Ciudad Mirador',
  'Aldea Bosque',
  'Ciudad Brisa',
  'Villa Cristal',
  'Ciudad Azafrán',
  'Pueblo Prado',
  'Ciudad Ámbar',
  'Villa Cedro',
  'Ciudad Alba',
  'Pueblo Sauzal',
  'Ciudad Cobalto',
  'Villa Neblina',
  'Ciudad Jade',
  'Aldea Cascada'
] as const;

const SURF_ISLAND_NAMES = [
  'Isla Coral (Medalla 5+)',
  'Isla Sol (Medalla 6+)',
  'Isla Bruma (Medalla 7+)'
] as const;

function getOrthoNeighbors(
  col: number,
  row: number,
  gridCols: number,
  gridRows: number
): SectorCoord[] {
  const res: SectorCoord[] = [];
  if (col > 0) res.push({ col: col - 1, row });
  if (col < gridCols - 1) res.push({ col: col + 1, row });
  if (row > 0) res.push({ col, row: row - 1 });
  if (row < gridRows - 1) res.push({ col, row: row + 1 });
  return res;
}

function computeGraphDistances(
  startKey: string,
  adjacency: ReadonlyMap<string, ReadonlySet<string>>
): Map<string, number> {
  const dist = new Map<string, number>();
  dist.set(startKey, 0);
  const queue: string[] = [startKey];
  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++]!;
    const d = dist.get(curr)!;
    for (const nb of adjacency.get(curr) ?? []) {
      if (!dist.has(nb)) {
        dist.set(nb, d + 1);
        queue.push(nb);
      }
    }
  }
  return dist;
}

function resolveMacroShape(seed: number, profile: RegionalClimateProfile): FreeLayoutShape {
  if (profile.archetype === 'alpine_cordillera') return 'twin_valleys';
  if (profile.archetype === 'archipelago_coast') {
    return seed % 2 === 0 ? 'coastal_peninsula' : 'organic_arc';
  }
  return FREE_LAYOUT_SHAPES[Math.abs(seed * 5 + Math.trunc(seed / 3)) % FREE_LAYOUT_SHAPES.length]!;
}

const LAYOUT_256_TUNING = {
  frontierRngWeight: 1.6,
  frontierNewAxisBonus: 1.8,
  frontierRowAxisScale: 1.9,
  frontierNorthRowBonus: 1.4,
  frontierSouthRowBonus: 1.0,
  frontierRowCap3Penalty: 7.5,
  frontierRowCap4Penalty: 12.0,
  frontierColCap4Penalty: 3.2,
  frontierChimneyPenalty: 1.2,
  frontierTopLeadMargin: 2.0,
  frontierClusterPenalty: 0.7,
  minFoothillVerticalSpan: 8,
  minFoothillEastClearance: 6,
  minFoothillWestClearance: 8,
  starterW: 28,
  starterH: 22,
  leagueW: 26,
  leagueH: 18,
  harborW: 32,
  harborH: 22,
  metropolisW: 36,
  metropolisH: 26,
  gardenW: 32,
  gardenH: 22,
  harborSouthGateRel: 14,
  riverSpawnProb: 0.72,
  routeBoxLateralPad: 8,
  vertGateW: 6,
  vertGateH: 7,
  horizGateW: 8,
  horizGateH: 5,
  minVertGateCorridorSpan: 30,
  minHorizGateCorridorSpan: 32,
  minGateHalfSpan: 11,
  minVertChainSplitSpan: 42,
  minHorizChainSplitSpan: 44,
  minChainHalfSpan: 18,
  leaguePlateauWPad: 6,
  leagueDefaultStairOffset: 12
} as const;

function clampHorizontalRouteSpan(
  startY: number,
  endY: number,
  minRoadX: number,
  maxRoadX: number,
  initBoxX: number,
  initMaxX: number,
  topBox: RectBox,
  botBox: RectBox,
  placedBoxes: readonly RectBox[]
): { readonly boxX: number; readonly desiredMaxX: number } {
  let boxX = initBoxX;
  let desiredMaxX = initMaxX;
  for (const other of placedBoxes) {
    if (other === topBox || other === botBox) continue;
    if (other.y >= endY || other.y + other.h <= startY) continue;
    if (other.x + other.w <= minRoadX && boxX < other.x + other.w + 2) {
      boxX = snapEven(other.x + other.w + 2);
    }
    if (other.x >= maxRoadX && desiredMaxX > other.x - 2) {
      desiredMaxX = snapEven(other.x - 2);
    }
  }
  return { boxX, desiredMaxX };
}

function clampVerticalRouteSpan(
  startX: number,
  endX: number,
  minRoadY: number,
  maxRoadY: number,
  initBoxY: number,
  initMaxY: number,
  leftBox: RectBox,
  rightBox: RectBox,
  placedBoxes: readonly RectBox[]
): { readonly boxY: number; readonly desiredMaxY: number } {
  let boxY = initBoxY;
  let desiredMaxY = initMaxY;
  for (const other of placedBoxes) {
    if (other === leftBox || other === rightBox) continue;
    if (other.x >= endX || other.x + other.w <= startX) continue;
    if (other.y + other.h <= minRoadY && boxY < other.y + other.h + 2) {
      boxY = snapEven(other.y + other.h + 2);
    }
    if (other.y >= maxRoadY && desiredMaxY > other.y - 2) {
      desiredMaxY = snapEven(other.y - 2);
    }
  }
  return { boxY, desiredMaxY };
}

function findLargestMainlandComponent(
  allMainlandSectors: readonly SectorCoord[],
  oceanSectorKeys: ReadonlySet<string>,
  gridCols: number,
  gridRows: number
): readonly SectorCoord[] {
  const visited = new Set<string>();
  let largest: SectorCoord[] = [];

  for (const sector of allMainlandSectors) {
    const startKey = sectorKey(sector.col, sector.row);
    if (visited.has(startKey)) continue;
    const component: SectorCoord[] = [];
    const queue: SectorCoord[] = [sector];
    visited.add(startKey);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      component.push(cur);
      for (const nb of getOrthoNeighbors(cur.col, cur.row, gridCols, gridRows)) {
        const nk = sectorKey(nb.col, nb.row);
        if (oceanSectorKeys.has(nk) || visited.has(nk)) continue;
        visited.add(nk);
        queue.push(nb);
      }
    }
    if (component.length > largest.length) {
      largest = component;
    }
  }
  if (largest.length === 0 || largest.length === allMainlandSectors.length) {
    return allMainlandSectors;
  }
  const largestKeys = new Set<string>(largest.map((s) => sectorKey(s.col, s.row)));
  return allMainlandSectors.filter((s) => largestKeys.has(sectorKey(s.col, s.row)));
}

const GYM_HOST_PRIORITY = {
  harbor: 400,
  primarySurfIsland: 350,
  metropolis: 300,
  secondarySurfIsland: 200,
  city: 150,
  town: 100,
  existingGymBonus: 25
} as const;

function scoreGymHostPriority(city: CityParcelBlueprint): number {
  let base: number;
  if (city.hasPort || city.personality === 'harbor_city') {
    base = GYM_HOST_PRIORITY.harbor;
  } else if (city.id === 'town_surf_isle') {
    base = GYM_HOST_PRIORITY.primarySurfIsland;
  } else if (city.personality === 'metropolis_square') {
    base = GYM_HOST_PRIORITY.metropolis;
  } else if (city.isSurfOnly) {
    base = GYM_HOST_PRIORITY.secondarySurfIsland;
  } else if (city.poiType === 'city') {
    base = GYM_HOST_PRIORITY.city;
  } else {
    base = GYM_HOST_PRIORITY.town;
  }
  return base + (city.hasGym ? GYM_HOST_PRIORITY.existingGymBonus : 0);
}

function normalizeRegionalGymAssignment(
  cities: readonly CityParcelBlueprint[]
): CityParcelBlueprint[] {
  const eligible = cities.filter((city) => isEligibleRegionalGymCity(city));
  if (eligible.length < REQUIRED_REGIONAL_GYM_COUNT) {
    throw new Error(
      `[parcelFreeLayout256] Cannot assign ${REQUIRED_REGIONAL_GYM_COUNT} gyms: only ${eligible.length} eligible cities generated.`
    );
  }

  const ranked = eligible.toSorted((a, b) => {
    const scoreDiff = scoreGymHostPriority(b) - scoreGymHostPriority(a);
    if (scoreDiff !== 0) return scoreDiff;
    return a.progressionIndex - b.progressionIndex;
  });
  const chosenGymIds = new Set<DisplayText>(
    ranked.slice(0, REQUIRED_REGIONAL_GYM_COUNT).map((city) => city.id)
  );

  return cities.map((city) => {
    const hasGym = chosenGymIds.has(city.id);
    const poiType = hasGym && city.poiType === 'town' ? 'city' : city.poiType;
    if (city.hasGym === hasGym && city.poiType === poiType) return city;
    return { ...city, hasGym, poiType };
  });
}

function growMainlandGraph(
  allMainlandSectors: readonly SectorCoord[],
  oceanSectorKeys: ReadonlySet<string>,
  targetMainlandCities: number,
  shape: FreeLayoutShape,
  seedParity: number,
  gridCols: number,
  gridRows: number,
  rng: () => number
): {
  readonly selectedKeys: Set<string>;
  readonly selectedCoords: SectorCoord[];
  readonly treeEdges: [string, string][];
  readonly adjacency: Map<string, Set<string>>;
} {
  const largestComponent = findLargestMainlandComponent(
    allMainlandSectors,
    oceanSectorKeys,
    gridCols,
    gridRows
  );
  const startSeedSector = pickFrom(largestComponent, rng);
  const selectedKeys = new Set<string>([sectorKey(startSeedSector.col, startSeedSector.row)]);
  const selectedCoords: SectorCoord[] = [startSeedSector];
  const treeEdges: [string, string][] = [];

  while (selectedCoords.length < targetMainlandCities) {
    const frontier: { from: SectorCoord; to: SectorCoord; score: number }[] = [];
    const usedCols = new Set<number>(selectedCoords.map((s) => s.col));
    const usedRows = new Set<number>(selectedCoords.map((s) => s.row));
    const rowCounts = new Map<number, number>();
    const colCounts = new Map<number, number>();
    for (const s of selectedCoords) {
      rowCounts.set(s.row, (rowCounts.get(s.row) ?? 0) + 1);
      colCounts.set(s.col, (colCounts.get(s.col) ?? 0) + 1);
    }

    for (const s of selectedCoords) {
      for (const nb of getOrthoNeighbors(s.col, s.row, gridCols, gridRows)) {
        const k = sectorKey(nb.col, nb.row);
        if (oceanSectorKeys.has(k) || selectedKeys.has(k)) continue;
        let score =
          rng() * LAYOUT_256_TUNING.frontierRngWeight +
          scoreShapeSectorBias(shape, nb.col, nb.row, seedParity, gridCols, gridRows);
        if (!usedCols.has(nb.col)) score += LAYOUT_256_TUNING.frontierNewAxisBonus;
        const isLargeGrid = gridRows >= 5;
        if (!usedRows.has(nb.row)) {
          score += isLargeGrid
            ? LAYOUT_256_TUNING.frontierNewAxisBonus * LAYOUT_256_TUNING.frontierRowAxisScale
            : LAYOUT_256_TUNING.frontierNewAxisBonus;
        }
        if (isLargeGrid && !usedRows.has(0) && nb.row === 0) {
          score += LAYOUT_256_TUNING.frontierNorthRowBonus;
        }
        if (isLargeGrid && !usedRows.has(gridRows - 1) && nb.row === gridRows - 1) {
          score += LAYOUT_256_TUNING.frontierSouthRowBonus;
        }

        // Break >=4-city horizontal trains & tall vertical chimney fingers on 6x6 (Block 10D.3)
        const rCount = rowCounts.get(nb.row) ?? 0;
        const cCount = colCounts.get(nb.col) ?? 0;
        if (isLargeGrid && rCount >= 3) score -= LAYOUT_256_TUNING.frontierRowCap3Penalty;
        if (rCount >= 4) score -= LAYOUT_256_TUNING.frontierRowCap4Penalty;
        if (isLargeGrid && cCount >= 4) score -= LAYOUT_256_TUNING.frontierColCap4Penalty;

        const adjSelectedCount = getOrthoNeighbors(nb.col, nb.row, gridCols, gridRows).filter((x) =>
          selectedKeys.has(sectorKey(x.col, x.row))
        ).length;
        const isChimneySpur =
          isLargeGrid &&
          adjSelectedCount === 1 &&
          s.col === nb.col &&
          (nb.row === 0 || nb.row === gridRows - 1) &&
          rCount === 0;
        if (isChimneySpur && usedRows.size >= gridRows - 1) {
          score -= LAYOUT_256_TUNING.frontierChimneyPenalty;
        }

        score -= adjSelectedCount * LAYOUT_256_TUNING.frontierClusterPenalty;
        frontier.push({ from: s, to: nb, score });
      }
    }
    if (frontier.length === 0) break;
    frontier.sort((a, b) => b.score - a.score);
    const strongLead =
      gridRows >= 5 &&
      frontier.length >= 2 &&
      frontier[0]!.score - frontier[1]!.score > LAYOUT_256_TUNING.frontierTopLeadMargin;
    const topPool = frontier.slice(0, strongLead ? 1 : Math.min(2, frontier.length));
    const chosen = pickFrom(topPool, rng);
    const toKey = sectorKey(chosen.to.col, chosen.to.row);
    selectedKeys.add(toKey);
    selectedCoords.push(chosen.to);
    treeEdges.push([sectorKey(chosen.from.col, chosen.from.row), toKey]);
  }

  const adjacency = new Map<string, Set<string>>();
  for (const k of selectedKeys) adjacency.set(k, new Set<string>());
  for (const [a, b] of treeEdges) {
    adjacency.get(a)!.add(b);
    adjacency.get(b)!.add(a);
  }

  return { selectedKeys, selectedCoords, treeEdges, adjacency };
}

function buildSingleMouthScenicMassif(opts: {
  readonly s: SectorCoord;
  readonly bands: IrregularBandLayout;
  readonly anchorNb: SectorCoord;
  readonly anchorCity: PlacedSectorCity;
  readonly mw: number;
  readonly mh: number;
  readonly routeNumber: number;
  readonly allCityBoxes: readonly RectBox[];
  readonly existingRouteBoxes: readonly RectBox[];
  readonly existingMassifBoxes: readonly RectBox[];
  readonly bayCutouts: readonly BayCutoutSpec[];
  readonly portEsplanadeBox: RectBox;
}): {
  readonly massif: MountainMassifSpec;
  readonly route: RouteParcelBlueprint;
  readonly fBoxY: number;
  readonly fBoxH: number;
  readonly mx: number;
} | null {
  const { s, bands, anchorNb, anchorCity, mw, mh, routeNumber } = opts;
  const originX = bands.colOrigins[s.col]!;
  const bandW = bands.colSizes[s.col]!;
  const originY = bands.rowOrigins[s.row]!;
  const bandH = bands.rowSizes[s.row]!;

  const obstacles: readonly RectBox[] = [
    ...opts.allCityBoxes,
    ...opts.existingRouteBoxes,
    ...opts.existingMassifBoxes,
    opts.portEsplanadeBox
  ];
  const isClearMassif = (box: RectBox): boolean => {
    for (const ob of obstacles) {
      if (rectsOverlapWithPad(box, ob, 4)) return false;
    }
    for (const bay of opts.bayCutouts) {
      const bayBox: RectBox = {
        x: bay.minX,
        y: bay.minY,
        w: bay.maxX - bay.minX + 1,
        h: bay.maxY - bay.minY + 1
      };
      if (rectsOverlapWithPad(box, bayBox, 4)) return false;
    }
    return true;
  };
  const isClearSeg = (seg: RectBox, massifBox: RectBox): boolean => {
    if (seg.w < 6 || seg.h < 6) return false;
    if (rectsOverlapWithPad(seg, massifBox, 0)) return false;
    if (rectsOverlapWithPad(seg, opts.portEsplanadeBox, 2)) return false;
    for (const c of opts.allCityBoxes) {
      if (c === anchorCity.box) continue;
      if (rectsOverlapWithPad(seg, c, 2)) return false;
    }
    for (const rBox of opts.existingRouteBoxes) {
      if (rectsOverlapWithPad(seg, rBox, 1)) return false;
    }
    for (const bay of opts.bayCutouts) {
      const bayBox: RectBox = {
        x: bay.minX,
        y: bay.minY,
        w: bay.maxX - bay.minX + 1,
        h: bay.maxY - bay.minY + 1
      };
      if (rectsOverlapWithPad(seg, bayBox, 2)) return false;
    }
    return true;
  };

  if (anchorNb.row === s.row + 1) {
    const gateRel = anchorCity.gateways.north ?? anchorCity.gateways.south ?? 12;
    const gateX = anchorCity.box.x + gateRel;
    const mx = snapEven(Math.max(originX + 4, Math.min(originX + bandW - mw - 4, gateX - mw + 10)));
    const my = snapEven(originY + Math.max(6, Math.floor((bandH - mh) / 2) - 4));
    const mBox: RectBox = { x: mx, y: my, w: mw, h: mh };
    if (!isClearMassif(mBox)) return null;
    const stairX = mx + mw - 6;
    const caveX = stairX - 4;
    const trailStartY = my + mh;
    const trailEndY = anchorCity.box.y;
    if (trailEndY - trailStartY < LAYOUT_256_TUNING.minFoothillVerticalSpan) return null;
    const fBoxX = snapEven(Math.min(caveX, gateX) - 6);
    const fBoxW = snapEven(Math.max(14, Math.max(caveX, gateX) + 8 - fBoxX));
    const seg: RectBox = { x: fBoxX, y: trailStartY, w: fBoxW, h: trailEndY - trailStartY };
    if (!isClearSeg(seg, mBox)) return null;
    anchorCity.gateways.north = gateRel;
    const midY = snapEven(trailStartY + Math.floor((trailEndY - trailStartY) / 2));
    return {
      massif: { box: mBox, stairX, isLeaguePlateau: false },
      route: {
        id: `route_${routeNumber}` as DisplayText,
        fromId: anchorCity.id,
        toId: anchorCity.id,
        routeNumber,
        personality: 'mountain_pass',
        segments: [seg],
        pathWaypoints:
          caveX === gateX
            ? [
                { x: caveX, y: trailStartY + 1 },
                { x: gateX, y: trailEndY }
              ]
            : [
                { x: caveX, y: trailStartY + 1 },
                { x: caveX, y: midY },
                { x: gateX, y: midY },
                { x: gateX, y: trailEndY }
              ]
      },
      fBoxY: trailStartY,
      fBoxH: trailEndY - trailStartY,
      mx
    };
  }

  if (anchorNb.col === s.col - 1) {
    const gateRel =
      anchorCity.gateways.east ??
      anchorCity.gateways.west ??
      (anchorCity.personality === 'harbor_city' ? 6 : 8);
    const gateY = anchorCity.box.y + gateRel;
    const mx = snapEven(originX + 10);
    const my = snapEven(Math.max(originY + 4, gateY - mh - 2));
    const mBox: RectBox = { x: mx, y: my, w: mw, h: mh };
    if (!isClearMassif(mBox)) return null;
    const stairX = mx + mw - 6;
    const caveX = stairX - 4;
    const trailY = my + mh + 2;
    const startX = anchorCity.box.x + anchorCity.box.w;
    if (caveX - startX < LAYOUT_256_TUNING.minFoothillEastClearance) return null;
    const fBoxY = snapEven(Math.min(gateY, trailY) - 4);
    const fBoxH = snapEven(Math.max(12, Math.max(gateY, trailY) + 6 - fBoxY));
    const seg: RectBox = { x: startX, y: fBoxY, w: snapEven(caveX + 8 - startX), h: fBoxH };
    if (!isClearSeg(seg, mBox)) return null;
    anchorCity.gateways.east = gateRel;
    const bendX = snapEven(startX + 4);
    return {
      massif: { box: mBox, stairX, isLeaguePlateau: false },
      route: {
        id: `route_${routeNumber}` as DisplayText,
        fromId: anchorCity.id,
        toId: anchorCity.id,
        routeNumber,
        personality: 'mountain_pass',
        segments: [seg],
        pathWaypoints:
          gateY === trailY
            ? [
                { x: startX - 1, y: gateY },
                { x: caveX, y: trailY },
                { x: caveX, y: my + mh + 1 }
              ]
            : [
                { x: startX - 1, y: gateY },
                { x: bendX, y: gateY },
                { x: bendX, y: trailY },
                { x: caveX, y: trailY },
                { x: caveX, y: my + mh + 1 }
              ]
      },
      fBoxY,
      fBoxH,
      mx
    };
  }

  if (anchorNb.col === s.col + 1) {
    const gateRel =
      anchorCity.gateways.west ??
      anchorCity.gateways.east ??
      (anchorCity.personality === 'harbor_city' ? 6 : 8);
    const gateY = anchorCity.box.y + gateRel;
    const mx = snapEven(originX + 8);
    const my = snapEven(Math.max(originY + 4, gateY - mh - 2));
    const mBox: RectBox = { x: mx, y: my, w: mw, h: mh };
    if (!isClearMassif(mBox)) return null;
    const stairX = mx + mw - 6;
    const caveX = stairX - 4;
    const trailY = my + mh + 2;
    const endX = anchorCity.box.x;
    const fBoxX = snapEven(caveX - 4);
    if (endX - fBoxX < LAYOUT_256_TUNING.minFoothillWestClearance) return null;
    const fBoxY = snapEven(Math.min(gateY, trailY) - 4);
    const fBoxH = snapEven(Math.max(12, Math.max(gateY, trailY) + 6 - fBoxY));
    const seg: RectBox = { x: fBoxX, y: fBoxY, w: snapEven(endX - fBoxX), h: fBoxH };
    if (!isClearSeg(seg, mBox)) return null;
    anchorCity.gateways.west = gateRel;
    const bendX = snapEven(endX - 6);
    return {
      massif: { box: mBox, stairX, isLeaguePlateau: false },
      route: {
        id: `route_${routeNumber}` as DisplayText,
        fromId: anchorCity.id,
        toId: anchorCity.id,
        routeNumber,
        personality: 'mountain_pass',
        segments: [seg],
        pathWaypoints:
          gateY === trailY
            ? [
                { x: caveX, y: my + mh + 1 },
                { x: caveX, y: trailY },
                { x: endX, y: gateY }
              ]
            : [
                { x: caveX, y: my + mh + 1 },
                { x: caveX, y: trailY },
                { x: bendX, y: trailY },
                { x: bendX, y: gateY },
                { x: endX, y: gateY }
              ]
      },
      fBoxY,
      fBoxH,
      mx
    };
  }

  return null;
}

export interface FreeParcelRegionOptions {
  readonly size: ParcelBoxWorldSize;
  readonly seed: number;
  readonly explicitLeagueStyle?: ParcelLeagueStyle;
  readonly params?: ParcelSliderOverrides;
  readonly precomputedProfile?: RegionalClimateProfile;
}

function buildPerimeterBayCandidates(gridCols: number, gridRows: number): SectorCoord[] {
  const maxCol = gridCols - 1;
  const maxRow = gridRows - 1;
  const res: SectorCoord[] = [];
  for (let c = 1; c < maxCol; c++) {
    res.push({ col: c, row: maxRow }, { col: c, row: 0 });
  }
  for (let r = 1; r < maxRow; r++) {
    res.push({ col: 0, row: r }, { col: maxCol, row: r });
  }
  return res;
}

/**
 * Generates a genuinely free-form, asymmetric 256x256 (4x4) or 400x400 (6x6) Parcel Region Blueprint.
 */
export function buildFreeParcelRegion(options: FreeParcelRegionOptions): ParcelRegionBlueprint {
  const scale = FREE_LAYOUT_SCALE_CONFIGS[options.size];
  const { seed, explicitLeagueStyle, precomputedProfile } = options;
  const params = options.params ?? {};
  const W = scale.size;
  const H = scale.size;
  const gridCols = scale.gridCols;
  const gridRows = scale.gridRows;
  const rng = createParcelRng(seed * 104729 + 31337);
  const profile = precomputedProfile ?? resolveRegionalClimateProfile(seed, params);
  const bands = buildIrregularBandLayout(rng, scale);
  const shape = resolveMacroShape(seed, profile);

  const initialScaled = resolveScaledClimateTargets(
    profile,
    scale,
    params,
    gridCols * gridRows - scale.minSurfIslands
  );

  // 1. Place 1 to 3 Badge 5+ Surf Islands on ANY open ocean flank (North, East, West, or South)!
  const surfPlans = planMultiCoastSurfIslands({
    surfCount: initialScaled.surfIslandCount,
    seed,
    bands,
    rng,
    mapW: W,
    mapH: H,
    gridCols,
    gridRows
  });
  const oceanSectorKeys = new Set<string>(
    surfPlans.map((p) => sectorKey(p.coord.col, p.coord.row))
  );
  const surfBoxes: readonly RectBox[] = surfPlans.map((p) => p.box);

  // Reserve 1-2 coastal bay sectors (not already occupied by Surf Islands) for organic bays / coastal bridges
  const extraBayCandidates = shuffleDeterministic(
    buildPerimeterBayCandidates(gridCols, gridRows).filter(
      (c) => !oceanSectorKeys.has(sectorKey(c.col, c.row))
    ),
    rng
  );
  const extraBayProb = 0.25 as const;
  let reservedExtraBays = 0;
  for (const cand of extraBayCandidates) {
    if (reservedExtraBays >= scale.extraBayCount) break;
    if (reservedExtraBays === 0 && rng() <= extraBayProb) break;
    oceanSectorKeys.add(sectorKey(cand.col, cand.row));
    reservedExtraBays++;
  }

  // 2. Grow an asymmetric connected mainland graph across remaining sectors
  const allMainlandSectors: SectorCoord[] = [];
  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      if (!oceanSectorKeys.has(sectorKey(c, r))) {
        allMainlandSectors.push({ col: c, row: r });
      }
    }
  }

  const scaledTargets = resolveScaledClimateTargets(
    profile,
    scale,
    params,
    allMainlandSectors.length
  );
  const targetMainlandCities = Math.max(
    scaledTargets.targetMainlandCities,
    MIN_TOTAL_REGIONAL_SETTLEMENTS - surfPlans.length
  );
  const { selectedKeys, selectedCoords, treeEdges, adjacency } = growMainlandGraph(
    allMainlandSectors,
    oceanSectorKeys,
    targetMainlandCities,
    shape,
    Math.abs(seed) % 2,
    gridCols,
    gridRows,
    rng
  );

  // 3. Choose Starter Town (prefer leaf), Pokémon League (graph-farthest), and scenic loops
  const sortedByDegree = selectedCoords.toSorted(
    (a, b) =>
      adjacency.get(sectorKey(a.col, a.row))!.size - adjacency.get(sectorKey(b.col, b.row))!.size
  );
  const starterCoord = pickFrom(sortedByDegree.slice(0, Math.min(3, sortedByDegree.length)), rng);
  const starterKey = sectorKey(starterCoord.col, starterCoord.row);

  const distFromStarter = computeGraphDistances(starterKey, adjacency);
  const farthestSorted = [...selectedCoords]
    .filter((s) => sectorKey(s.col, s.row) !== starterKey)
    .sort((a, b) => {
      const da = distFromStarter.get(sectorKey(a.col, a.row)) ?? 0;
      const db = distFromStarter.get(sectorKey(b.col, b.row)) ?? 0;
      if (db !== da) return db - da;
      return a.row - b.row;
    });
  const leagueCoord = farthestSorted[0]!;
  const leagueKey = sectorKey(leagueCoord.col, leagueCoord.row);

  const rawLeagueStyle =
    explicitLeagueStyle ??
    PARCEL_LEAGUE_STYLES[Math.abs(seed + Math.trunc(seed / 3)) % PARCEL_LEAGUE_STYLES.length]!;
  const leagueNeighbors = [...(adjacency.get(leagueKey) ?? [])];
  const southOfLeagueKey = sectorKey(leagueCoord.col, leagueCoord.row + 1);
  const canDoMountainPlateau =
    leagueNeighbors.length === 1 && leagueNeighbors[0] === southOfLeagueKey;
  const leagueStyle: ParcelLeagueStyle =
    rawLeagueStyle === 'mountain_plateau' && !canDoMountainPlateau
      ? rng() > 0.5
        ? 'ceremonial_meadow'
        : 'coastal_sanctuary'
      : rawLeagueStyle;

  const potentialLoops: [string, string][] = [];
  for (const s of selectedCoords) {
    const kA = sectorKey(s.col, s.row);
    for (const nb of getOrthoNeighbors(s.col, s.row, gridCols, gridRows)) {
      const kB = sectorKey(nb.col, nb.row);
      if (kA >= kB || !selectedKeys.has(kB) || adjacency.get(kA)!.has(kB)) continue;
      if (leagueStyle === 'mountain_plateau' && (kA === leagueKey || kB === leagueKey)) continue;
      potentialLoops.push([kA, kB]);
    }
  }
  const extraLoops = shuffleDeterministic(potentialLoops, rng).slice(
    0,
    Math.min(scale.defaultExtraLoops, potentialLoops.length)
  );
  const allEdgePairs: [string, string][] = [...treeEdges, ...extraLoops];
  for (const [a, b] of extraLoops) {
    adjacency.get(a)!.add(b);
    adjacency.get(b)!.add(a);
  }

  // 4. Pick Harbor City facing open southern ocean (never directly above a South Surf Island!)
  const surfSectorKeys = new Set<string>(surfPlans.map((p) => sectorKey(p.coord.col, p.coord.row)));
  const hasSouthSurfBelow = (s: SectorCoord): boolean => {
    for (let r = s.row + 1; r < gridRows; r++) {
      if (surfSectorKeys.has(sectorKey(s.col, r))) return true;
    }
    return false;
  };
  const harborCandidates = selectedCoords.filter((s) => {
    const k = sectorKey(s.col, s.row);
    if (k === starterKey || k === leagueKey || hasSouthSurfBelow(s)) return false;
    const southK = sectorKey(s.col, s.row + 1);
    return s.row === gridRows - 1 || (oceanSectorKeys.has(southK) && !surfSectorKeys.has(southK));
  });
  const fallbackHarborCandidates = selectedCoords
    .filter((s) => {
      const k = sectorKey(s.col, s.row);
      if (k === starterKey || k === leagueKey || hasSouthSurfBelow(s)) return false;
      return !selectedKeys.has(sectorKey(s.col, s.row + 1));
    })
    .sort((a, b) => b.row - a.row);
  const harborCoord =
    harborCandidates.length > 0
      ? pickFrom(harborCandidates, rng)
      : (fallbackHarborCandidates[0] ??
        selectedCoords.find(
          (s) => sectorKey(s.col, s.row) !== starterKey && sectorKey(s.col, s.row) !== leagueKey
        )!);
  const harborKey = sectorKey(harborCoord.col, harborCoord.row);

  // 5. Assign Asymmetric Even-Aligned City Boxes using Irregular Bands + Diagonal Stagger + Jitter
  const shuffledNames = shuffleDeterministic(TOWN_NAMES_POOL, rng);
  let nameIdx = 0;
  let metropolisCount = 0;
  let rusticTownCount = 0;
  const cityByKey = new Map<string, PlacedSectorCity>();
  const placedBoxes: RectBox[] = [];

  const finalDists = computeGraphDistances(starterKey, adjacency);
  const orderedMainland = selectedCoords.toSorted(
    (a, b) =>
      (finalDists.get(sectorKey(a.col, a.row)) ?? 0) -
      (finalDists.get(sectorKey(b.col, b.row)) ?? 0)
  );

  for (let idx = 0; idx < orderedMainland.length; idx++) {
    const s = orderedMainland[idx]!;
    const k = sectorKey(s.col, s.row);

    let personality: CityPersonality;
    let poiType: 'town' | 'city' | 'pokemon_league' = 'city';
    const roadMaterial: 'dirt' | 'paved' | 'stone' = 'dirt';
    let w: number;
    let h: number;
    let id: DisplayText;
    let name: DisplayText;
    let hasGym = false;
    let hasPort = false;
    let elevation = 0;

    if (k === starterKey) {
      personality = 'starter';
      poiType = 'town';
      w = LAYOUT_256_TUNING.starterW;
      h = LAYOUT_256_TUNING.starterH;
      id = 'town_starter';
      name = 'Pueblo Inicio';
    } else if (k === leagueKey) {
      personality = 'league_sanctuary';
      poiType = 'pokemon_league';
      w = LAYOUT_256_TUNING.leagueW;
      h = LAYOUT_256_TUNING.leagueH;
      id = 'pokemon_league';
      name = 'Liga Pokémon';
      elevation = leagueStyle === 'mountain_plateau' ? 1 : 0;
    } else if (k === harborKey) {
      personality = 'harbor_city';
      w = LAYOUT_256_TUNING.harborW;
      h = LAYOUT_256_TUNING.harborH;
      id = 'town_harbor';
      name = 'Ciudad Puerto';
      hasGym = true;
      hasPort = true;
    } else {
      const deg = adjacency.get(k)!.size;
      const makeMetropolis = metropolisCount < scale.maxMetropolisCount && (deg >= 2 || idx >= 2);
      if (makeMetropolis) {
        personality = 'metropolis_square';
        w = LAYOUT_256_TUNING.metropolisW;
        h = LAYOUT_256_TUNING.metropolisH;
        hasGym = true;
        metropolisCount++;
      } else {
        personality = 'garden_town';
        w = LAYOUT_256_TUNING.gardenW;
        h = LAYOUT_256_TUNING.gardenH;
        hasGym = idx % 2 === 1;
        if (!hasGym && rusticTownCount < scale.maxRusticTownCount) {
          poiType = 'town';
          rusticTownCount++;
        }
      }
      id = `city_sector_${s.col}_${s.row}` as DisplayText;
      name = shuffledNames[nameIdx++ % shuffledNames.length] ?? 'Ciudad Nueva';
    }

    const box = computeAsymmetricCityBox({
      col: s.col,
      row: s.row,
      w,
      h,
      isHarbor: k === harborKey,
      bands,
      existingBoxes: placedBoxes,
      surfBoxes,
      rng,
      mapW: W,
      mapH: H
    });
    placedBoxes.push(box);

    const streetPattern: CityStreetPattern =
      personality === 'metropolis_square'
        ? pickFrom<CityStreetPattern>(['cross', 'plaza_ring', 'h_avenue'], rng)
        : personality === 'garden_town'
          ? pickFrom<CityStreetPattern>(['t_junction', 'stepped_l', 'cross'], rng)
          : personality === 'harbor_city'
            ? 'cross'
            : 't_junction';

    cityByKey.set(k, {
      col: s.col,
      row: s.row,
      key: k,
      id,
      name,
      personality,
      poiType,
      streetPattern,
      roadMaterial,
      box,
      elevation,
      hasGym,
      hasPort,
      progressionIndex: idx,
      tier: idx + 1,
      gateways: {}
    });
  }

  // Harbor Port Dock strictly below Harbor City facing open southern ocean
  const harborCity = cityByKey.get(harborKey)!;
  harborCity.gateways.south = LAYOUT_256_TUNING.harborSouthGateRel;
  const portDockOrigin = {
    x: harborCity.box.x + 12,
    y: harborCity.box.y + harborCity.box.h + 2
  };
  const portEsplanadeBox: RectBox = {
    x: portDockOrigin.x - 4,
    y: harborCity.box.y + harborCity.box.h,
    w: 16,
    h: 8
  };

  const bayCutouts: BayCutoutSpec[] = [
    {
      minX: portDockOrigin.x - 10,
      maxX: portDockOrigin.x + 16,
      minY: portDockOrigin.y + 6,
      maxY: H - 1
    },
    ...surfPlans.map((p) => p.bayCutout)
  ];

  // 6. Build Even-Aligned Wide GBA Route Boxes, Gatehouses & Multi-Axis Rivers
  const routes: RouteParcelBlueprint[] = [];
  const routeGates: RouteGateSpec[] = [];
  const routeJunctions: RouteJunctionSpec[] = [];
  const placedRouteBoxes: RectBox[] = [];
  let vertGateCount = 0;
  let horizGateCount = 0;
  let vertRiverCount = 0;
  let horizRiverCount = 0;
  const usedVertRiverCols = new Set<number>();
  const usedHorizRiverRows = new Set<number>();
  const maxTotalRivers = scaledTargets.maxRivers;
  let routeNumber = 1;
  const lastPersonalityByCity = new Map<string, RoutePersonality>();
  const personalityCounts: Record<RoutePersonality, number> = {
    classic_meadow: 0,
    cascading_ledges: 0,
    forest_fork: 0,
    river_crossing: 0,
    flower_gardens: 0,
    mountain_pass: 0,
    coastal_breeze: 0
  };
  const extraLoopSet = new Set<string>(extraLoops.map(([a, b]) => `${a}|${b}`));
  const isSectorCoastal = (col: number, row: number): boolean => {
    if (col === 0 || col === gridCols - 1 || row === 0 || row === gridRows - 1) return true;
    for (const nb of getOrthoNeighbors(col, row, gridCols, gridRows)) {
      if (oceanSectorKeys.has(sectorKey(nb.col, nb.row))) return true;
    }
    return false;
  };

  const gatedRouteNumbers = new Set<number>();
  const appendRouteBlueprint = (opts: {
    readonly fromId: DisplayText;
    readonly toId: DisplayText;
    readonly rNum: number;
    readonly personalityVal: RoutePersonality;
    readonly isVertical: boolean;
    readonly baseBox: RectBox;
    readonly waypoints: readonly { readonly x: number; readonly y: number }[];
    readonly spanLength: number;
    readonly isStarterAdj: boolean;
    readonly isLeagueAdj: boolean;
    readonly isCycleShortcut: boolean;
    readonly isGated: boolean;
    readonly riverChannel?: RouteParcelBlueprint['riverChannel'];
  }): void => {
    if (opts.isGated) {
      gatedRouteNumbers.add(opts.rNum);
    }
    const initialGenome = buildRouteGenome({
      mapWidth: W,
      personality: opts.personalityVal,
      isStarterAdj: opts.isStarterAdj,
      isLeagueAdj: opts.isLeagueAdj,
      isCycleShortcut: opts.isCycleShortcut,
      isCaveRoute: false,
      spanLength: opts.spanLength,
      isGated: opts.isGated,
      hasRiver: opts.riverChannel !== undefined,
      hasCoastalBridge: false,
      rng
    });
    const morphed = buildMorphableRouteEnvelope({
      isVertical: opts.isVertical,
      baseBox: opts.baseBox,
      mainWaypoints: opts.waypoints,
      genome: initialGenome,
      placedBoxes: [...placedBoxes, ...placedRouteBoxes, portEsplanadeBox],
      bayCutouts,
      mapW: W,
      mapH: H,
      rng
    });
    for (const seg of morphed.segments) placedRouteBoxes.push(seg);
    const internalReliefs = buildRouteInternalReliefs({
      personality: opts.personalityVal,
      topoRole: morphed.genome.topoRole,
      segments: morphed.segments,
      mainWaypoints: opts.waypoints,
      branchWaypoints: morphed.branchWaypoints,
      isGated: opts.isGated,
      hasRiver: opts.riverChannel !== undefined,
      hasCoastalBridge: false,
      maxMountainTier: profile.maxMountainTier,
      mapW: W
    });
    routes.push({
      id: `route_${opts.rNum}` as DisplayText,
      fromId: opts.fromId,
      toId: opts.toId,
      routeNumber: opts.rNum,
      personality: opts.personalityVal,
      segments: morphed.segments,
      pathWaypoints: opts.waypoints,
      branchWaypoints: morphed.branchWaypoints,
      genome: morphed.genome,
      internalReliefs: internalReliefs.length > 0 ? internalReliefs : undefined,
      riverChannel: opts.riverChannel
    });
  };

  for (const [kA, kB] of allEdgePairs) {
    const cityA = cityByKey.get(kA)!;
    const cityB = cityByKey.get(kB)!;
    const isVertical = cityA.col === cityB.col;

    const prevA = lastPersonalityByCity.get(kA);
    const prevB = lastPersonalityByCity.get(kB);

    const totalRivers = vertRiverCount + horizRiverCount;
    const canPlaceVertRiver =
      !isVertical &&
      totalRivers < maxTotalRivers &&
      vertRiverCount < (maxTotalRivers >= 3 ? 2 : 1) &&
      !usedVertRiverCols.has(Math.min(cityA.col, cityB.col)) &&
      !usedVertRiverCols.has(Math.min(cityA.col, cityB.col) - 1) &&
      !usedVertRiverCols.has(Math.min(cityA.col, cityB.col) + 1);
    const canPlaceHorizRiver =
      isVertical &&
      totalRivers < maxTotalRivers &&
      horizRiverCount < (maxTotalRivers >= 3 ? 2 : 1) &&
      cityA.personality !== 'league_sanctuary' &&
      cityB.personality !== 'league_sanctuary' &&
      !usedHorizRiverRows.has(Math.min(cityA.row, cityB.row)) &&
      !usedHorizRiverRows.has(Math.min(cityA.row, cityB.row) - 1) &&
      !usedHorizRiverRows.has(Math.min(cityA.row, cityB.row) + 1);

    const isStarterAdj = kA === starterKey || kB === starterKey;
    const isLeagueAdj = kA === leagueKey || kB === leagueKey;
    const isCycleShortcut = extraLoopSet.has(`${kA}|${kB}`) || extraLoopSet.has(`${kB}|${kA}`);
    const isCoastal =
      cityA.hasPort ||
      cityB.hasPort ||
      isSectorCoastal(cityA.col, cityA.row) ||
      isSectorCoastal(cityB.col, cityB.row);
    const isMountainZone =
      profile.mountainCoverage >= 0.14 || profile.archetype === 'alpine_cordillera' || isLeagueAdj;
    const estSpan = isVertical
      ? Math.abs(cityB.box.y - cityA.box.y)
      : Math.abs(cityB.box.x - cityA.box.x);

    const personality = resolveGeoRoutePersonality({
      fromId: cityA.id,
      toId: cityB.id,
      fromBox: cityA.box,
      toBox: cityB.box,
      isVertical,
      spanLength: estSpan,
      isStarterAdj,
      isLeagueAdj,
      isCycleShortcut,
      isCoastal,
      isMountainZone,
      allowRiver: canPlaceVertRiver || canPlaceHorizRiver,
      isGated: false,
      hasCoastalBridge: false,
      profile,
      prevPersonalities: [prevA, prevB],
      personalityCounts,
      rng
    });
    if (personality === 'river_crossing') {
      if (canPlaceVertRiver) {
        vertRiverCount++;
        usedVertRiverCols.add(Math.min(cityA.col, cityB.col));
      } else if (canPlaceHorizRiver) {
        horizRiverCount++;
        usedHorizRiverRows.add(Math.min(cityA.row, cityB.row));
      }
    }
    personalityCounts[personality] = (personalityCounts[personality] ?? 0) + 1;
    lastPersonalityByCity.set(kA, personality);
    lastPersonalityByCity.set(kB, personality);

    if (isVertical) {
      const topCity = cityA.row < cityB.row ? cityA : cityB;
      const botCity = cityA.row < cityB.row ? cityB : cityA;

      const sharedAxisX = snapEven(
        Math.max(
          Math.max(topCity.box.x + 8, botCity.box.x + 8),
          Math.min(
            Math.min(topCity.box.x + topCity.box.w - 8, botCity.box.x + botCity.box.w - 8),
            Math.floor((topCity.box.x + topCity.box.w / 2 + botCity.box.x + botCity.box.w / 2) / 2)
          )
        )
      );
      const topMaxGate = Math.min(14, topCity.box.w - 8);
      const botMaxGate = Math.min(14, botCity.box.w - 8);
      const topGateRel =
        topCity.gateways.south ??
        topCity.gateways.north ??
        (topCity.personality === 'league_sanctuary'
          ? 12
          : snapEven(Math.max(8, Math.min(topMaxGate, sharedAxisX - topCity.box.x))));
      const desiredWorldX = topCity.box.x + topGateRel;
      const botGateRel =
        botCity.gateways.north ??
        botCity.gateways.south ??
        (botCity.personality === 'harbor_city'
          ? 14
          : snapEven(Math.max(8, Math.min(botMaxGate, desiredWorldX - botCity.box.x))));
      topCity.gateways.south = topGateRel;
      botCity.gateways.north = botGateRel;

      const topX = topCity.box.x + topGateRel;
      const botX = botCity.box.x + botGateRel;
      const startY = topCity.box.y + topCity.box.h;
      const endY = botCity.box.y;
      const spanH = endY - startY;

      const minRoadX = Math.min(topX, botX);
      const maxRoadX = Math.max(topX, botX) + 2;
      const clampLeft = snapEven(Math.min(topCity.box.x + 2, botCity.box.x + 2));
      const clampRight = snapEven(
        Math.max(topCity.box.x + topCity.box.w - 2, botCity.box.x + botCity.box.w - 2)
      );
      const { boxX, desiredMaxX } = clampHorizontalRouteSpan(
        startY,
        endY,
        minRoadX,
        maxRoadX,
        snapEven(
          Math.min(
            minRoadX - 4,
            Math.max(clampLeft, minRoadX - LAYOUT_256_TUNING.routeBoxLateralPad)
          )
        ),
        snapEven(
          Math.max(
            maxRoadX + 4,
            Math.min(clampRight, maxRoadX + LAYOUT_256_TUNING.routeBoxLateralPad)
          )
        ),
        topCity.box,
        botCity.box,
        placedBoxes
      );
      const boxW = snapEven(Math.max(maxRoadX - minRoadX + 4, desiredMaxX - boxX));
      const routeBox: RectBox = { x: boxX, y: startY, w: boxW, h: spanH };
      const midY = snapEven(startY + Math.floor(spanH / 2));

      const allowGate =
        routeGates.length < scale.maxRouteGates &&
        vertGateCount < scale.maxVertGates &&
        spanH >= LAYOUT_256_TUNING.minVertGateCorridorSpan &&
        topCity.personality !== 'league_sanctuary' &&
        personality !== 'river_crossing';
      const bendY = allowGate && topX !== botX ? snapEven(startY + 4) : midY;

      const horizRiverCoord = snapEven(
        startY + Math.max(4, Math.min(Math.floor(spanH * 0.35), midY - startY - 4))
      );
      const horizRiverChannel =
        personality === 'river_crossing' && spanH >= 14
          ? {
              axis: 'horizontal' as const,
              coord: horizRiverCoord,
              spanMin: 10,
              spanMax: W - 11,
              bridgeCoord: topX
            }
          : undefined;
      const resolvedPersonality: RoutePersonality = horizRiverChannel
        ? 'river_crossing'
        : personality === 'river_crossing'
          ? 'classic_meadow'
          : personality;

      if (allowGate) {
        const straightStartY = topX === botX ? startY : bendY;
        const gateY = snapEven(
          Math.max(
            straightStartY + 4,
            Math.min(
              endY - LAYOUT_256_TUNING.vertGateH - LAYOUT_256_TUNING.minGateHalfSpan,
              straightStartY + Math.floor((endY - straightStartY - LAYOUT_256_TUNING.vertGateH) / 2)
            )
          )
        );
        const topHalfH = gateY - startY;
        const botHalfY = gateY + LAYOUT_256_TUNING.vertGateH;
        const botHalfH = endY - botHalfY;

        if (
          topHalfH >= LAYOUT_256_TUNING.minGateHalfSpan &&
          botHalfH >= LAYOUT_256_TUNING.minGateHalfSpan
        ) {
          const gateId = `gate_route_${routeNumber}` as DisplayText;
          routeGates.push({
            id: gateId,
            name: `Caseta Ruta ${routeNumber}-${routeNumber + 1}` as DisplayText,
            x: botX - 2,
            y: gateY,
            width: LAYOUT_256_TUNING.vertGateW,
            height: LAYOUT_256_TUNING.vertGateH,
            facing: 'south',
            flankBox: { x: boxX, y: gateY, w: boxW, h: LAYOUT_256_TUNING.vertGateH }
          });
          vertGateCount++;

          const topWaypoints =
            topX === botX
              ? [
                  { x: topX, y: startY - 1 },
                  { x: botX, y: gateY + 1 }
                ]
              : [
                  { x: topX, y: startY - 1 },
                  { x: topX, y: bendY },
                  { x: botX, y: bendY },
                  { x: botX, y: gateY + 1 }
                ];
          appendRouteBlueprint({
            fromId: topCity.id,
            toId: gateId,
            rNum: routeNumber,
            personalityVal: resolvedPersonality,
            isVertical: true,
            baseBox: { x: boxX, y: startY, w: boxW, h: topHalfH },
            waypoints: topWaypoints,
            spanLength: topHalfH,
            isStarterAdj: topCity.id === 'town_starter',
            isLeagueAdj: topCity.id === 'pokemon_league',
            isCycleShortcut,
            isGated: true
          });

          routeNumber++;
          const secondPersonality = resolveGeoRoutePersonality({
            fromId: gateId,
            toId: botCity.id,
            fromBox: { x: boxX, y: gateY, w: boxW, h: LAYOUT_256_TUNING.vertGateH },
            toBox: botCity.box,
            isVertical: true,
            spanLength: botHalfH,
            isStarterAdj: botCity.id === 'town_starter',
            isLeagueAdj: botCity.id === 'pokemon_league',
            isCycleShortcut,
            isCoastal,
            isMountainZone,
            allowRiver: false,
            isGated: true,
            hasCoastalBridge: false,
            profile,
            prevPersonalities: [resolvedPersonality, prevB],
            personalityCounts,
            rng
          });
          personalityCounts[secondPersonality] = (personalityCounts[secondPersonality] ?? 0) + 1;
          appendRouteBlueprint({
            fromId: gateId,
            toId: botCity.id,
            rNum: routeNumber,
            personalityVal: secondPersonality,
            isVertical: true,
            baseBox: { x: boxX, y: botHalfY, w: boxW, h: botHalfH },
            waypoints: [
              { x: botX, y: botHalfY - 2 },
              { x: botX, y: endY }
            ],
            spanLength: botHalfH,
            isStarterAdj: botCity.id === 'town_starter',
            isLeagueAdj: botCity.id === 'pokemon_league',
            isCycleShortcut,
            isGated: true
          });
          routeNumber++;
          continue;
        }
      }

      const canSplitChain =
        !isCycleShortcut &&
        spanH >= LAYOUT_256_TUNING.minVertChainSplitSpan &&
        (!isCoastal || spanH >= LAYOUT_256_TUNING.minVertChainSplitSpan + 6);
      if (canSplitChain) {
        const splitY = snapEven(startY + Math.floor(spanH / 2));
        const half1H = splitY - startY;
        const half2H = endY - splitY;
        if (
          half1H >= LAYOUT_256_TUNING.minChainHalfSpan &&
          half2H >= LAYOUT_256_TUNING.minChainHalfSpan
        ) {
          const junctionId = `junction_route_${routeNumber}` as DisplayText;
          routeJunctions.push({
            id: junctionId,
            name: `Cruce Ruta ${routeNumber}-${routeNumber + 1}` as DisplayText,
            x: botX,
            y: splitY
          });
          const mid1Y = snapEven(startY + Math.floor(half1H / 2));
          const half1Wps =
            topX === botX
              ? [
                  { x: topX, y: startY - 1 },
                  { x: botX, y: splitY }
                ]
              : [
                  { x: topX, y: startY - 1 },
                  { x: topX, y: mid1Y },
                  { x: botX, y: mid1Y },
                  { x: botX, y: splitY }
                ];
          const riverInFirst = horizRiverChannel !== undefined && horizRiverChannel.coord < splitY;
          const firstPers: RoutePersonality =
            horizRiverChannel && !riverInFirst ? 'classic_meadow' : resolvedPersonality;
          appendRouteBlueprint({
            fromId: topCity.id,
            toId: junctionId,
            rNum: routeNumber,
            personalityVal: firstPers,
            isVertical: true,
            baseBox: { x: boxX, y: startY, w: boxW, h: half1H },
            waypoints: half1Wps,
            spanLength: half1H,
            isStarterAdj: topCity.id === 'town_starter',
            isLeagueAdj: topCity.id === 'pokemon_league',
            isCycleShortcut: false,
            isGated: false,
            riverChannel: riverInFirst ? horizRiverChannel : undefined
          });

          routeNumber++;
          const riverInSecond =
            horizRiverChannel !== undefined && horizRiverChannel.coord >= splitY;
          const secondPers: RoutePersonality = riverInSecond
            ? 'river_crossing'
            : resolveGeoRoutePersonality({
                fromId: junctionId,
                toId: botCity.id,
                fromBox: { x: boxX, y: startY, w: boxW, h: half1H },
                toBox: botCity.box,
                isVertical: true,
                spanLength: half2H,
                isStarterAdj: botCity.id === 'town_starter',
                isLeagueAdj: botCity.id === 'pokemon_league',
                isCycleShortcut: false,
                isCoastal,
                isMountainZone,
                allowRiver: false,
                isGated: false,
                hasCoastalBridge: false,
                profile,
                prevPersonalities: [firstPers, prevB],
                personalityCounts,
                rng
              });
          personalityCounts[secondPers] = (personalityCounts[secondPers] ?? 0) + 1;
          appendRouteBlueprint({
            fromId: junctionId,
            toId: botCity.id,
            rNum: routeNumber,
            personalityVal: secondPers,
            isVertical: true,
            baseBox: { x: boxX, y: splitY, w: boxW, h: half2H },
            waypoints: [
              { x: botX, y: splitY },
              { x: botX, y: endY }
            ],
            spanLength: half2H,
            isStarterAdj: botCity.id === 'town_starter',
            isLeagueAdj: botCity.id === 'pokemon_league',
            isCycleShortcut: false,
            isGated: false,
            riverChannel: riverInSecond ? horizRiverChannel : undefined
          });
          routeNumber++;
          continue;
        }
      }

      const waypoints =
        topX === botX
          ? [
              { x: topX, y: startY - 1 },
              { x: botX, y: endY }
            ]
          : [
              { x: topX, y: startY - 1 },
              { x: topX, y: bendY },
              { x: botX, y: bendY },
              { x: botX, y: endY }
            ];
      appendRouteBlueprint({
        fromId: topCity.id,
        toId: botCity.id,
        rNum: routeNumber,
        personalityVal: resolvedPersonality,
        isVertical: true,
        baseBox: routeBox,
        waypoints,
        spanLength: spanH,
        isStarterAdj,
        isLeagueAdj,
        isCycleShortcut,
        isGated: false,
        riverChannel: horizRiverChannel
      });
    } else {
      const leftCity = cityA.col < cityB.col ? cityA : cityB;
      const rightCity = cityA.col < cityB.col ? cityB : cityA;

      const sharedAxisY = snapEven(
        Math.max(
          Math.max(leftCity.box.y + 6, rightCity.box.y + 6),
          Math.min(
            Math.min(leftCity.box.y + leftCity.box.h - 8, rightCity.box.y + rightCity.box.h - 8),
            Math.floor(
              (leftCity.box.y + leftCity.box.h / 2 + rightCity.box.y + rightCity.box.h / 2) / 2
            )
          )
        )
      );
      const leftMaxGate = Math.min(10, leftCity.box.h - 10);
      const rightMaxGate = Math.min(10, rightCity.box.h - 10);
      const leftGateRel =
        leftCity.gateways.east ??
        leftCity.gateways.west ??
        (leftCity.personality === 'league_sanctuary'
          ? 10
          : leftCity.personality === 'harbor_city'
            ? 6
            : snapEven(Math.max(6, Math.min(leftMaxGate, sharedAxisY - leftCity.box.y))));
      const desiredWorldY = leftCity.box.y + leftGateRel;
      const rightGateRel =
        rightCity.gateways.west ??
        rightCity.gateways.east ??
        (rightCity.personality === 'league_sanctuary'
          ? 10
          : rightCity.personality === 'harbor_city'
            ? 6
            : snapEven(Math.max(6, Math.min(rightMaxGate, desiredWorldY - rightCity.box.y))));
      leftCity.gateways.east = leftGateRel;
      rightCity.gateways.west = rightGateRel;

      const leftY = leftCity.box.y + leftGateRel;
      const rightY = rightCity.box.y + rightGateRel;
      const startX = leftCity.box.x + leftCity.box.w;
      const endX = rightCity.box.x;
      const spanW = endX - startX;

      const minRoadY = Math.min(leftY, rightY);
      const maxRoadY = Math.max(leftY, rightY) + 2;
      const clampTop = snapEven(Math.min(leftCity.box.y + 2, rightCity.box.y + 2));
      const clampBot = snapEven(
        Math.max(leftCity.box.y + leftCity.box.h - 2, rightCity.box.y + rightCity.box.h - 2)
      );
      const { boxY, desiredMaxY } = clampVerticalRouteSpan(
        startX,
        endX,
        minRoadY,
        maxRoadY,
        snapEven(
          Math.min(
            minRoadY - 4,
            Math.max(clampTop, minRoadY - LAYOUT_256_TUNING.routeBoxLateralPad)
          )
        ),
        snapEven(
          Math.max(
            maxRoadY + 4,
            Math.min(clampBot, maxRoadY + LAYOUT_256_TUNING.routeBoxLateralPad)
          )
        ),
        leftCity.box,
        rightCity.box,
        placedBoxes
      );
      const boxH = snapEven(Math.max(maxRoadY - minRoadY + 4, desiredMaxY - boxY));
      const routeBox: RectBox = { x: startX, y: boxY, w: spanW, h: boxH };
      const midX = snapEven(startX + Math.floor(spanW / 2));

      const allowHorizGate =
        routeGates.length < scale.maxRouteGates &&
        horizGateCount < scale.maxHorizGates &&
        spanW >= LAYOUT_256_TUNING.minHorizGateCorridorSpan &&
        personality !== 'river_crossing';
      const bendX = allowHorizGate && leftY !== rightY ? snapEven(startX + 4) : midX;

      const riverCoord = snapEven(
        startX + Math.max(4, Math.min(Math.floor(spanW * 0.35), midX - startX - 4))
      );
      const riverChannel =
        personality === 'river_crossing' && spanW >= 14
          ? {
              axis: 'vertical' as const,
              coord: riverCoord,
              spanMin: 10,
              spanMax: H - 11,
              bridgeCoord: leftY
            }
          : undefined;
      const resolvedPersonality: RoutePersonality = riverChannel
        ? 'river_crossing'
        : personality === 'river_crossing'
          ? 'classic_meadow'
          : personality;

      if (allowHorizGate) {
        const straightStartX = leftY === rightY ? startX : bendX;
        const gateX = snapEven(
          straightStartX + Math.floor((endX - straightStartX - LAYOUT_256_TUNING.horizGateW) / 2)
        );
        const clampedGateX = snapEven(
          Math.max(
            straightStartX + 4,
            Math.min(endX - LAYOUT_256_TUNING.horizGateW - LAYOUT_256_TUNING.minGateHalfSpan, gateX)
          )
        );
        const leftHalfW = clampedGateX - startX;
        const rightHalfX = clampedGateX + LAYOUT_256_TUNING.horizGateW;
        const rightHalfW = endX - rightHalfX;

        if (
          leftHalfW >= LAYOUT_256_TUNING.minGateHalfSpan &&
          rightHalfW >= LAYOUT_256_TUNING.minGateHalfSpan
        ) {
          const gateId = `gate_route_${routeNumber}` as DisplayText;
          routeGates.push({
            id: gateId,
            name: `Caseta Ruta ${routeNumber}-${routeNumber + 1}` as DisplayText,
            x: clampedGateX,
            y: rightY - 3,
            width: LAYOUT_256_TUNING.horizGateW,
            height: LAYOUT_256_TUNING.horizGateH,
            facing: 'east',
            flankBox: {
              x: clampedGateX,
              y: boxY,
              w: LAYOUT_256_TUNING.horizGateW,
              h: boxH
            }
          });
          horizGateCount++;

          const leftWaypoints =
            leftY === rightY
              ? [
                  { x: startX - 1, y: leftY },
                  { x: clampedGateX + 2, y: rightY }
                ]
              : [
                  { x: startX - 1, y: leftY },
                  { x: bendX, y: leftY },
                  { x: bendX, y: rightY },
                  { x: clampedGateX + 2, y: rightY }
                ];
          appendRouteBlueprint({
            fromId: leftCity.id,
            toId: gateId,
            rNum: routeNumber,
            personalityVal: resolvedPersonality,
            isVertical: false,
            baseBox: { x: startX, y: boxY, w: leftHalfW, h: boxH },
            waypoints: leftWaypoints,
            spanLength: leftHalfW,
            isStarterAdj: leftCity.id === 'town_starter',
            isLeagueAdj: leftCity.id === 'pokemon_league',
            isCycleShortcut,
            isGated: true
          });

          routeNumber++;
          const secondPersonality = resolveGeoRoutePersonality({
            fromId: gateId,
            toId: rightCity.id,
            fromBox: {
              x: clampedGateX,
              y: boxY,
              w: LAYOUT_256_TUNING.horizGateW,
              h: boxH
            },
            toBox: rightCity.box,
            isVertical: false,
            spanLength: rightHalfW,
            isStarterAdj: rightCity.id === 'town_starter',
            isLeagueAdj: rightCity.id === 'pokemon_league',
            isCycleShortcut,
            isCoastal,
            isMountainZone,
            allowRiver: false,
            isGated: true,
            hasCoastalBridge: false,
            profile,
            prevPersonalities: [resolvedPersonality, prevB],
            personalityCounts,
            rng
          });
          personalityCounts[secondPersonality] = (personalityCounts[secondPersonality] ?? 0) + 1;
          appendRouteBlueprint({
            fromId: gateId,
            toId: rightCity.id,
            rNum: routeNumber,
            personalityVal: secondPersonality,
            isVertical: false,
            baseBox: { x: rightHalfX, y: boxY, w: rightHalfW, h: boxH },
            waypoints: [
              { x: rightHalfX - 2, y: rightY },
              { x: endX, y: rightY }
            ],
            spanLength: rightHalfW,
            isStarterAdj: rightCity.id === 'town_starter',
            isLeagueAdj: rightCity.id === 'pokemon_league',
            isCycleShortcut,
            isGated: true
          });
          routeNumber++;
          continue;
        }
      }

      const canSplitHorizChain =
        !isCycleShortcut &&
        spanW >= LAYOUT_256_TUNING.minHorizChainSplitSpan &&
        (!isCoastal || spanW >= LAYOUT_256_TUNING.minHorizChainSplitSpan + 6);
      if (canSplitHorizChain) {
        const splitX = snapEven(startX + Math.floor(spanW / 2));
        const half1W = splitX - startX;
        const half2W = endX - splitX;
        if (
          half1W >= LAYOUT_256_TUNING.minChainHalfSpan &&
          half2W >= LAYOUT_256_TUNING.minChainHalfSpan
        ) {
          const junctionId = `junction_route_${routeNumber}` as DisplayText;
          routeJunctions.push({
            id: junctionId,
            name: `Cruce Ruta ${routeNumber}-${routeNumber + 1}` as DisplayText,
            x: splitX,
            y: rightY
          });
          const mid1X = snapEven(startX + Math.floor(half1W / 2));
          const half1Wps =
            leftY === rightY
              ? [
                  { x: startX - 1, y: leftY },
                  { x: splitX, y: rightY }
                ]
              : [
                  { x: startX - 1, y: leftY },
                  { x: mid1X, y: leftY },
                  { x: mid1X, y: rightY },
                  { x: splitX, y: rightY }
                ];
          const riverInFirst = riverChannel !== undefined && riverChannel.coord < splitX;
          const firstPers: RoutePersonality =
            riverChannel && !riverInFirst ? 'classic_meadow' : resolvedPersonality;
          appendRouteBlueprint({
            fromId: leftCity.id,
            toId: junctionId,
            rNum: routeNumber,
            personalityVal: firstPers,
            isVertical: false,
            baseBox: { x: startX, y: boxY, w: half1W, h: boxH },
            waypoints: half1Wps,
            spanLength: half1W,
            isStarterAdj: leftCity.id === 'town_starter',
            isLeagueAdj: leftCity.id === 'pokemon_league',
            isCycleShortcut: false,
            isGated: false,
            riverChannel: riverInFirst ? riverChannel : undefined
          });

          routeNumber++;
          const riverInSecond = riverChannel !== undefined && riverChannel.coord >= splitX;
          const secondPers: RoutePersonality = riverInSecond
            ? 'river_crossing'
            : resolveGeoRoutePersonality({
                fromId: junctionId,
                toId: rightCity.id,
                fromBox: { x: startX, y: boxY, w: half1W, h: boxH },
                toBox: rightCity.box,
                isVertical: false,
                spanLength: half2W,
                isStarterAdj: rightCity.id === 'town_starter',
                isLeagueAdj: rightCity.id === 'pokemon_league',
                isCycleShortcut: false,
                isCoastal,
                isMountainZone,
                allowRiver: false,
                isGated: false,
                hasCoastalBridge: false,
                profile,
                prevPersonalities: [firstPers, prevB],
                personalityCounts,
                rng
              });
          personalityCounts[secondPers] = (personalityCounts[secondPers] ?? 0) + 1;
          appendRouteBlueprint({
            fromId: junctionId,
            toId: rightCity.id,
            rNum: routeNumber,
            personalityVal: secondPers,
            isVertical: false,
            baseBox: { x: splitX, y: boxY, w: half2W, h: boxH },
            waypoints: [
              { x: splitX, y: rightY },
              { x: endX, y: rightY }
            ],
            spanLength: half2W,
            isStarterAdj: rightCity.id === 'town_starter',
            isLeagueAdj: rightCity.id === 'pokemon_league',
            isCycleShortcut: false,
            isGated: false,
            riverChannel: riverInSecond ? riverChannel : undefined
          });
          routeNumber++;
          continue;
        }
      }

      const waypoints =
        leftY === rightY
          ? [
              { x: startX - 1, y: leftY },
              { x: endX, y: rightY }
            ]
          : [
              { x: startX - 1, y: leftY },
              { x: bendX, y: leftY },
              { x: bendX, y: rightY },
              { x: endX, y: rightY }
            ];
      appendRouteBlueprint({
        fromId: leftCity.id,
        toId: rightCity.id,
        rNum: routeNumber,
        personalityVal: resolvedPersonality,
        isVertical: false,
        baseBox: routeBox,
        waypoints,
        spanLength: spanW,
        isStarterAdj,
        isLeagueAdj,
        isCycleShortcut,
        isGated: false,
        riverChannel
      });
    }

    routeNumber++;
  }

  // 6b. Block 2: Attach Long Coastal Silence-Bridge across an open ocean bay/strait (when bridges allowed!)
  if (params.allowBridges !== false) {
    const emptyCoastalBays: SectorCoord[] = [];
    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const k = sectorKey(c, r);
        if (selectedKeys.has(k) || surfSectorKeys.has(k)) continue;
        if (c === harborCity.col && r > harborCity.row) continue;
        if (r === 0 || r === gridRows - 1 || c === 0 || c === gridCols - 1) {
          emptyCoastalBays.push({ col: c, row: r });
        }
      }
    }
    const bridgeOut = tryAttachCoastalBayBridge({
      routes,
      cityByKey,
      allCityBoxes: placedBoxes,
      surfBoxes,
      portEsplanadeBox,
      portDockOrigin,
      gatedRouteNumbers,
      emptyBayCoords: emptyCoastalBays,
      nextRouteNumber: routeNumber,
      mapW: W,
      mapH: H,
      gridCols,
      gridRows,
      maxBridges: scale.maxCoastalBridges,
      rng
    });
    routeNumber = bridgeOut.nextRouteNumber;
    bayCutouts.push(...bridgeOut.bayCutouts);
  }

  // 7. Populate Unused Sectors with Dual-Mouth Mountain Tunnels, Scenic Massifs & Forest Lakes!
  const massifs: MountainMassifSpec[] = [];
  const forestLakes: RectBox[] = [];

  if (leagueStyle === 'mountain_plateau') {
    const leagueCity = cityByKey.get(leagueKey)!;
    massifs.push({
      box: {
        x: leagueCity.box.x - 3,
        y: leagueCity.box.y - 3,
        w: leagueCity.box.w + LAYOUT_256_TUNING.leaguePlateauWPad,
        h: leagueCity.box.h + 4
      },
      stairX:
        leagueCity.box.x +
        (leagueCity.gateways.south ?? LAYOUT_256_TUNING.leagueDefaultStairOffset),
      isLeaguePlateau: true
    });
  }

  const unusedMainlandSectors = shuffleDeterministic(
    allMainlandSectors.filter((s) => !selectedKeys.has(sectorKey(s.col, s.row))),
    rng
  );
  // Prioritize sectors with >= 2 adjacent valley cities first so Dual-Mouth Tunnels claim prime dividing ridges!
  const countValidAdjCities = (s: SectorCoord): number =>
    getOrthoNeighbors(s.col, s.row, gridCols, gridRows).filter((nb) => {
      const k = sectorKey(nb.col, nb.row);
      if (!selectedKeys.has(k) || k === leagueKey) return false;
      if (nb.row === s.row - 1 && (k === starterKey || k === harborKey)) return false;
      return true;
    }).length;
  unusedMainlandSectors.sort((a, b) => countValidAdjCities(b) - countValidAdjCities(a));

  const mountainDimsPool: readonly (readonly [number, number])[] =
    profile.maxMountainTier <= 1
      ? [
          [16, 12],
          [18, 12],
          [14, 12],
          [16, 14]
        ]
      : [
          [26, 16],
          [22, 14],
          [16, 12],
          [24, 15]
        ];
  const lakeDimsPool: readonly (readonly [number, number])[] = [
    [18, 12],
    [11, 10],
    [15, 9],
    [12, 13]
  ];
  const maxSectorMassifs = scaledTargets.maxSectorMassifs;
  const maxSectorLakes = scaledTargets.maxSectorLakes;
  let tunnelCount = 0;

  for (const s of unusedMainlandSectors) {
    if (s.col === harborCity.col && s.row > harborCity.row) continue;

    const adjCityCoords = getOrthoNeighbors(s.col, s.row, gridCols, gridRows)
      .filter((nb) => {
        const k = sectorKey(nb.col, nb.row);
        if (!selectedKeys.has(k) || k === leagueKey) return false;
        if (nb.row === s.row - 1 && (k === starterKey || k === harborKey)) return false;
        return true;
      })
      .sort((a, b) => {
        const score = (nb: SectorCoord): number =>
          nb.row === s.row + 1 ? 3 : nb.col !== s.col ? 2 : 1;
        return score(b) - score(a);
      });
    if (adjCityCoords.length === 0) continue;

    const existingRouteBoxes = routes.flatMap((r) => r.segments);
    const existingMassifBoxes = massifs.map((m) => m.box);

    // Block 2: Try Dual-Mouth Mountain Tunnel piercing a ridge between 2 distinct valleys!
    if (
      massifs.length < maxSectorMassifs &&
      tunnelCount < scale.maxMountainTunnels &&
      profile.maxMountainTier >= 1 &&
      adjCityCoords.length >= 2
    ) {
      const builtTunnel = tryBuildDualMouthMountainTunnel({
        sector: s,
        bands,
        adjCities: adjCityCoords.map((coord) => ({
          coord,
          city: cityByKey.get(sectorKey(coord.col, coord.row))!
        })),
        allCityBoxes: [...placedBoxes, ...surfBoxes],
        existingRouteBoxes,
        existingMassifBoxes,
        bayCutouts,
        portEsplanadeBox,
        tunnelIndex: tunnelCount,
        startRouteNumber: routeNumber
      });
      if (builtTunnel) {
        massifs.push(builtTunnel.massif);
        routes.push(...builtTunnel.routes);
        routeNumber = builtTunnel.nextRouteNumber;
        tunnelCount++;
        continue;
      }
    }

    const anchorNb = adjCityCoords[0]!;
    const anchorCity = cityByKey.get(sectorKey(anchorNb.col, anchorNb.row))!;
    const originX = bands.colOrigins[s.col]!;
    const bandW = bands.colSizes[s.col]!;
    const originY = bands.rowOrigins[s.row]!;
    const bandH = bands.rowSizes[s.row]!;

    if (massifs.length < maxSectorMassifs) {
      const [mw, mh] = mountainDimsPool[massifs.length % mountainDimsPool.length]!;
      const built = buildSingleMouthScenicMassif({
        s,
        bands,
        anchorNb,
        anchorCity,
        mw,
        mh,
        routeNumber,
        allCityBoxes: [...placedBoxes, ...surfBoxes],
        existingRouteBoxes,
        existingMassifBoxes,
        bayCutouts,
        portEsplanadeBox
      });
      if (built) {
        massifs.push(built.massif);
        routes.push(built.route);
        routeNumber++;
        const [lw, lh] = lakeDimsPool[forestLakes.length % lakeDimsPool.length]!;
        const lakeCand: RectBox = {
          x: snapEven(built.mx + 2),
          y: snapEven(built.fBoxY + built.fBoxH + 4),
          w: lw,
          h: lh
        };
        const isInteriorSector =
          s.col > 0 && s.col < gridCols - 1 && s.row > 0 && s.row < gridRows - 1;
        const fitsBelowFoothill =
          isInteriorSector &&
          forestLakes.length < maxSectorLakes &&
          built.fBoxY + built.fBoxH + lh + 4 <= originY + bandH &&
          !bayCutouts.some((b) =>
            rectsOverlapWithPad(
              lakeCand,
              { x: b.minX, y: b.minY, w: b.maxX - b.minX + 1, h: b.maxY - b.minY + 1 },
              3
            )
          );
        if (fitsBelowFoothill) forestLakes.push(lakeCand);
        continue;
      }
    }

    if (forestLakes.length < maxSectorLakes) {
      // Block 10D.2: Only carve deep forestLakes in genuinely INTERIOR sectors (>= 3 mainland neighbors)
      // so perimeter/coastal unused sectors never turn into cloned ocean donut islands!
      const isPerimeterSector =
        s.col === 0 || s.col === gridCols - 1 || s.row === 0 || s.row === gridRows - 1;
      const mainlandAdjCount = getOrthoNeighbors(s.col, s.row, gridCols, gridRows).filter((nb) =>
        selectedKeys.has(sectorKey(nb.col, nb.row))
      ).length;
      if (!isPerimeterSector && mainlandAdjCount >= 3) {
        const [lw, lh] = lakeDimsPool[forestLakes.length % lakeDimsPool.length]!;
        const lx = snapEven(originX + Math.floor((bandW - lw) / 2));
        const ly = snapEven(originY + Math.floor((bandH - lh) / 2));
        const lakeBox: RectBox = { x: lx, y: ly, w: lw, h: lh };
        const blocked = [
          ...placedBoxes,
          ...surfBoxes,
          ...existingRouteBoxes,
          portEsplanadeBox
        ].some((b) => rectsOverlapWithPad(lakeBox, b, 3));
        if (!blocked) {
          forestLakes.push(lakeBox);
        }
      }
    }
  }

  // 8. Assemble Mainland + Multi-Coast Badge 5+ Surf Island Cities BEFORE planning secondary oceanic islets
  const mainlandCityBlueprints: CityParcelBlueprint[] = [...cityByKey.values()].map((c) => ({
    id: c.id,
    name: c.name,
    box: c.box,
    poiType: c.poiType,
    personality: c.personality,
    streetPattern: c.streetPattern,
    roadMaterial: c.roadMaterial,
    elevation: c.elevation,
    hasGym: c.hasGym,
    hasPort: c.hasPort,
    isSurfOnly: false,
    progressionIndex: c.progressionIndex,
    tier: c.tier,
    gateways: c.gateways
  }));
  const compactSurfPlans = reanchorSurfIslandsNearMainland({
    surfPlans,
    mainlandCities: mainlandCityBlueprints,
    routes,
    massifs,
    forestLakes,
    portEsplanadeBox,
    portDockOrigin,
    mapW: W,
    mapH: H
  });
  const finalBayCutouts: BayCutoutSpec[] = [
    ...bayCutouts.slice(0, 1),
    ...compactSurfPlans.map((p) => p.bayCutout),
    ...bayCutouts.slice(1 + surfPlans.length)
  ];
  const surfCityBlueprints = buildSurfCityBlueprints(
    compactSurfPlans,
    SURF_ISLAND_NAMES,
    orderedMainland.length
  );

  // 8b. Populate coastal ocean sectors adjacent to the mainland with varied Secondary Oceanic Islands
  // Anchored within 10–24 tiles of the mainland coast (NEVER stranded out in empty deep-ocean corners!).
  const mainlandPerimeterBoxes: readonly RectBox[] = [
    ...mainlandCityBlueprints.map((c) => c.box),
    ...routes.flatMap((r) => r.segments),
    ...massifs.map((m) => m.box)
  ];
  const usedMassifOrLakeBoxes: readonly RectBox[] = [
    ...placedBoxes,
    ...surfBoxes,
    ...compactSurfPlans.map((p) => p.box),
    ...routes.flatMap((r) => r.segments),
    ...massifs.map((m) => m.box),
    ...forestLakes,
    portEsplanadeBox
  ];
  const isSectorNearMainland8 = (col: number, row: number): boolean => {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dc === 0 && dr === 0) continue;
        const nc = col + dc;
        const nr = row + dr;
        if (nc >= 0 && nc < gridCols && nr >= 0 && nr < gridRows) {
          if (selectedKeys.has(sectorKey(nc, nr))) return true;
        }
      }
    }
    return false;
  };
  const isletCandidateSectors: SectorCoord[] = [];
  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      const k = sectorKey(c, r);
      if (selectedKeys.has(k) || surfSectorKeys.has(k)) continue;
      if (c === harborCity.col && r > harborCity.row) continue;
      const isOuter = c === 0 || c === gridCols - 1 || r === 0 || r === gridRows - 1;
      const adjOrtho = getOrthoNeighbors(c, r, gridCols, gridRows).filter((nb) =>
        selectedKeys.has(sectorKey(nb.col, nb.row))
      ).length;
      if ((isOuter || adjOrtho <= 1) && isSectorNearMainland8(c, r)) {
        isletCandidateSectors.push({ col: c, row: r });
      }
    }
  }
  const maxOceanicIslets = W >= 400 ? 4 : 2;
  const oceanicIslets: readonly OceanicIsletSpec[] = planSecondaryOceanicIslets({
    candidateSectors: isletCandidateSectors,
    gridCols,
    gridRows,
    bands,
    mainlandBoxes: mainlandPerimeterBoxes,
    occupiedBoxes: usedMassifOrLakeBoxes,
    bayCutouts: finalBayCutouts,
    portDockOrigin,
    mapW: W,
    mapH: H,
    maxIslets: maxOceanicIslets,
    seed,
    rng
  });

  const allCities = normalizeRegionalGymAssignment([
    ...mainlandCityBlueprints,
    ...surfCityBlueprints
  ]);
  assertRegionalSettlementAndGymInvariants(allCities, `Procedural ${W}x${H} (seed=${seed})`);

  return {
    width: W,
    height: H,
    seed,
    archetype: 'classic_ring',
    leagueStyle,
    mirroredX: false,
    cities: allCities,
    routes,
    portDockOrigin,
    portEsplanadeBox,
    massifs,
    bayCutouts: finalBayCutouts,
    routeGates,
    routeJunctions,
    forestLakes,
    oceanicIslets
  };
}

/**
 * Generates a free-form, asymmetric 256x256 Parcel Region Blueprint.
 */
export function buildFreeParcelRegion256(
  seed: number,
  explicitLeagueStyle?: ParcelLeagueStyle,
  params: ParcelSliderOverrides = {},
  precomputedProfile?: RegionalClimateProfile
): ParcelRegionBlueprint {
  return buildFreeParcelRegion({
    size: PARCEL_SIZE_MEDIUM,
    seed,
    explicitLeagueStyle,
    params,
    precomputedProfile
  });
}
