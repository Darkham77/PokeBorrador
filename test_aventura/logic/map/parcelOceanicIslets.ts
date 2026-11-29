/**
 * test_aventura/logic/map/parcelOceanicIslets.ts
 *
 * COMPOSABLE SECONDARY OCEANIC ISLAND ENGINE (`OceanicIsletGenome`)
 *
 * Block 10D.2:
 *   - Replaces cloned ocean donut lakes (previously stamped by perimeter `forestLakes`)
 *     with unique secondary oceanic islands scaled by size (`tiny` | `medium` | `large`)
 *     across 6 distinct scenic archetypes (`reef_arch`, `lighthouse_atoll`, `volcanic_crag`,
 *     `lagoon_cay`, `emerald_sanctuary`, `surf_treasure_isle`), each with 3 internal
 *     sub-variants (`alpha` | `beta` | `gamma`) and 6 asymmetric organic silhouettes.
 *   - Enforces strict anti-symmetry (zero mirrored "ear" pairs), zero pines on sand,
 *     zero closed donut lakes, and at least one Surf-reachable treasure island carrying
 *     a genuine GroundItemPlacement reward.
 */

import type { AssetUri, DisplayText } from '@francogp/auditor';

import type { POINode, UrbanBuildingPlacement } from '../../types/map/poiTypes.ts';
import {
  OCEANIC_ISLET_ARCHETYPES,
  OCEANIC_ISLET_SIZES,
  OCEANIC_ISLET_SUBVARIANTS,
  type GroundItemPlacement,
  type IslandSilhouetteShape,
  type OceanicIsletArchetype,
  type OceanicIsletSize,
  type OceanicIsletSpec,
  type OceanicIsletSubvariant
} from '../../types/map/routeDesignTypes.ts';
import type { MicroVignette } from './microVignetteEngine.ts';
import type { IrregularBandLayout, SectorCoord } from './parcelFreeLayoutFeatures.ts';
import { rectsOverlapWithPad } from './parcelFreeLayoutFeatures.ts';
import type { OccupancyOwner, RectBox, WorldOccupancyBoard } from './parcelOccupancyBoard.ts';
import type { BayCutoutSpec } from './parcelRegionLayouts.ts';
import { shuffleDeterministic, snapEven } from './parcelRngUtils.ts';
import { paintTallGrassRect } from './parcelRouteLandArchetypes.ts';
import type { WaterTerrainKind } from './waterAutotileEngine.ts';
import type {
  TallGrassPatch,
  TreePlacement,
  WildernessPropPlacement
} from './wildernessVegetationEngine.ts';

const ISLET_SILHOUETTE_POOL: readonly IslandSilhouetteShape[] = [
  'crescent_l',
  'oval_lagoon',
  'elongated_atoll',
  'twin_shoal',
  'jagged_hook',
  'stepped_cape'
] as const;

const SIZE_DIMS_BY_TIER: Readonly<
  Record<OceanicIsletSize, readonly (readonly [number, number])[]>
> = {
  tiny: [
    [12, 10],
    [13, 10],
    [12, 11]
  ],
  medium: [
    [15, 12],
    [16, 12],
    [14, 13]
  ],
  large: [
    [18, 14],
    [20, 14],
    [18, 15]
  ]
};

const ISLET_GRASS_ONLY: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>(['grass_open']);
const OAK_GREEN = 'poke_tree_oak_clean.png' as const;
const OAK_AUTUMN = 'poke_tree_oak_yellow.png' as const;
const PINE_FILE = 'poke_tree_pine_small.png' as const;
const LIGHTHOUSE_FILE = 'poke_port_lighthouse_beacon.png' as const;
const REEF_TALL_GRASS_BUDGET = 8 as const;
const TREASURE_TALL_GRASS_BUDGET = 9 as const;
const LAGOON_TALL_GRASS_BUDGET = 10 as const;
const TREASURE_ITEM_SCAN_RADIUS = 2 as const;
const COTTAGE_FILES = [
  'house_wood_brown.png',
  'house_pallet_blue.png',
  'house_wood_flowers.png'
] as const;

export interface PlanOceanicIsletsOptions {
  readonly candidateSectors: readonly SectorCoord[];
  readonly gridCols: number;
  readonly gridRows: number;
  readonly bands: IrregularBandLayout;
  readonly mainlandBoxes: readonly RectBox[];
  readonly occupiedBoxes: readonly RectBox[];
  readonly bayCutouts: readonly BayCutoutSpec[];
  readonly portDockOrigin: { readonly x: number; readonly y: number };
  readonly mapW: number;
  readonly mapH: number;
  readonly maxIslets: number;
  readonly seed: number;
  readonly rng: () => number;
}

function isMirroredPair(
  a: SectorCoord,
  b: SectorCoord,
  gridCols: number,
  gridRows: number
): boolean {
  const mirrorCol = a.row === b.row && a.col + b.col === gridCols - 1;
  const mirrorRow = a.col === b.col && a.row + b.row === gridRows - 1;
  const tooClose = Math.abs(a.col - b.col) + Math.abs(a.row - b.row) <= 1;
  return mirrorCol || mirrorRow || tooClose;
}

function boxEdgeGapEuclidean(a: RectBox, b: RectBox): number {
  const dx = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w));
  const dy = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

function minEdgeGapToMainland(box: RectBox, mainlandBoxes: readonly RectBox[]): number {
  let minDist = Number.POSITIVE_INFINITY;
  for (const mb of mainlandBoxes) {
    const d = boxEdgeGapEuclidean(box, mb);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

function clampIsletBoxInWorld(
  x: number,
  y: number,
  w: number,
  h: number,
  mapW: number,
  mapH: number
): RectBox {
  const pad = ISLET_TUNING.worldEdgePad;
  return {
    x: snapEven(Math.max(pad, Math.min(mapW - w - pad, x))),
    y: snapEven(Math.max(pad, Math.min(mapH - h - pad, y))),
    w,
    h
  };
}

interface CoastalIsletPlacementContext {
  readonly mainlandBoxes: readonly RectBox[];
  readonly occupiedBoxes: readonly RectBox[];
  readonly bayBoxes: readonly RectBox[];
  readonly portSeaLane: RectBox;
  readonly specs: readonly OceanicIsletSpec[];
  readonly mapW: number;
  readonly mapH: number;
}

function isValidCoastalIsletBox(
  candBox: RectBox,
  ctx: CoastalIsletPlacementContext,
  maxCoastGap: number
): boolean {
  const { mainlandBoxes, occupiedBoxes, bayBoxes, portSeaLane, specs } = ctx;
  const coastDist = minEdgeGapToMainland(candBox, mainlandBoxes);
  if (coastDist < ISLET_TUNING.occupiedPad || coastDist > maxCoastGap) return false;
  if (occupiedBoxes.some((b) => rectsOverlapWithPad(candBox, b, ISLET_TUNING.occupiedPad))) {
    return false;
  }
  if (bayBoxes.some((b) => rectsOverlapWithPad(candBox, b, ISLET_TUNING.bayPad))) return false;
  if (rectsOverlapWithPad(candBox, portSeaLane, ISLET_TUNING.bayPad)) return false;
  if (specs.some((prev) => rectsOverlapWithPad(candBox, prev.box, ISLET_TUNING.peerPad))) {
    return false;
  }
  return true;
}

function findCoastalAnchoredBoxForSector(opts: {
  readonly sector: SectorCoord;
  readonly iw: number;
  readonly ih: number;
  readonly bands: IrregularBandLayout;
  readonly ctx: CoastalIsletPlacementContext;
  readonly maxCoastGap: number;
  readonly rng: () => number;
}): RectBox | null {
  const { sector, iw, ih, bands, ctx, maxCoastGap, rng } = opts;
  const bx = bands.colOrigins[sector.col]!;
  const bw = bands.colSizes[sector.col]!;
  const by = bands.rowOrigins[sector.row]!;
  const bh = bands.rowSizes[sector.row]!;
  const secCx = bx + bw / 2;
  const secCy = by + bh / 2;

  const jitterX = Math.round(
    (rng() * 2 - 1) * Math.max(2, Math.floor((bw - iw) * ISLET_TUNING.jitterScaleFrac))
  );
  const jitterY = Math.round(
    (rng() * 2 - 1) * Math.max(2, Math.floor((bh - ih) * ISLET_TUNING.jitterScaleFrac))
  );
  const centeredBox = clampIsletBoxInWorld(
    bx + Math.floor((bw - iw) / 2) + jitterX,
    by + Math.floor((bh - ih) / 2) + jitterY,
    iw,
    ih,
    ctx.mapW,
    ctx.mapH
  );
  if (isValidCoastalIsletBox(centeredBox, ctx, maxCoastGap)) return centeredBox;

  // Sort mainland boxes nearest to this coastal sector and slide the island snug off the coastline!
  const nearestAnchors = [...ctx.mainlandBoxes]
    .sort((a, b) => {
      const da = Math.hypot(a.x + a.w / 2 - secCx, a.y + a.h / 2 - secCy);
      const db = Math.hypot(b.x + b.w / 2 - secCx, b.y + b.h / 2 - secCy);
      return da - db;
    })
    .slice(0, ISLET_TUNING.maxAnchorProbeCount);

  for (const anchor of nearestAnchors) {
    const dx = secCx - (anchor.x + anchor.w / 2);
    const dy = secCy - (anchor.y + anchor.h / 2);
    const preferHoriz = Math.abs(dx) >= Math.abs(dy);
    // Slide strictly outward toward the ocean sector (never inward into inland valleys!)
    const horizOut: 'west' | 'east' = dx < 0 ? 'west' : 'east';
    const vertOut: 'north' | 'south' = dy < 0 ? 'north' : 'south';
    const sideOrder: readonly ('west' | 'east' | 'north' | 'south')[] = preferHoriz
      ? [horizOut, vertOut]
      : [vertOut, horizOut];
    const gapRot =
      Math.abs(sector.col * 5 + sector.row * 7) % ISLET_TUNING.coastalAnchorGaps.length;
    const rotatedGaps = [
      ...ISLET_TUNING.coastalAnchorGaps.slice(gapRot),
      ...ISLET_TUNING.coastalAnchorGaps.slice(0, gapRot)
    ];

    for (const side of sideOrder) {
      for (const gap of rotatedGaps) {
        if (gap > maxCoastGap) continue;
        const tangentJitter = Math.round((rng() * 2 - 1) * ISLET_TUNING.anchorTangentJitter);
        let rawX = anchor.x + Math.floor((anchor.w - iw) / 2) + tangentJitter;
        let rawY = anchor.y + Math.floor((anchor.h - ih) / 2) + tangentJitter;
        if (side === 'west') rawX = anchor.x - gap - iw;
        else if (side === 'east') rawX = anchor.x + anchor.w + gap;
        else if (side === 'north') rawY = anchor.y - gap - ih;
        else rawY = anchor.y + anchor.h + gap;

        const cand = clampIsletBoxInWorld(rawX, rawY, iw, ih, ctx.mapW, ctx.mapH);
        if (isValidCoastalIsletBox(cand, ctx, maxCoastGap)) {
          return cand;
        }
      }
    }
  }

  return null;
}

/**
 * Selects non-mirrored coastal sectors anchored naturally near the mainland coastline
 * (10–26 tiles off-shore, NEVER stranded far out in empty deep ocean) across 6 scenic archetypes.
 */
export function planSecondaryOceanicIslets(
  opts: PlanOceanicIsletsOptions
): readonly OceanicIsletSpec[] {
  const {
    candidateSectors,
    gridCols,
    gridRows,
    bands,
    mainlandBoxes,
    occupiedBoxes,
    bayCutouts,
    portDockOrigin,
    mapW,
    mapH,
    maxIslets,
    seed,
    rng
  } = opts;
  if (candidateSectors.length === 0 || maxIslets <= 0 || mainlandBoxes.length === 0) return [];

  const portSeaLane: RectBox = {
    x: portDockOrigin.x - ISLET_TUNING.portSeaLaneWestPad,
    y: portDockOrigin.y - 2,
    w: ISLET_TUNING.portSeaLaneW,
    h: mapH - Math.max(0, portDockOrigin.y - 2)
  };
  const bayBoxes: readonly RectBox[] = bayCutouts.map((b) => ({
    x: b.minX,
    y: b.minY,
    w: b.maxX - b.minX + 1,
    h: b.maxY - b.minY + 1
  }));

  const shuffledSectors = shuffleDeterministic(candidateSectors, rng);
  const archetypeDeck = shuffleDeterministic(
    OCEANIC_ISLET_ARCHETYPES.filter((a) => a !== 'surf_treasure_isle'),
    rng
  );
  const sizeDeck = shuffleDeterministic(OCEANIC_ISLET_SIZES, rng);
  const chosenSectors: SectorCoord[] = [];
  const specs: OceanicIsletSpec[] = [];
  const placementCtx: CoastalIsletPlacementContext = {
    mainlandBoxes,
    occupiedBoxes,
    bayBoxes,
    portSeaLane,
    specs,
    mapW,
    mapH
  };

  for (const s of shuffledSectors) {
    if (specs.length >= maxIslets) break;
    if (chosenSectors.some((prev) => isMirroredPair(prev, s, gridCols, gridRows))) continue;

    const idx = specs.length;
    const isTreasure = idx === 0;
    const archetype: OceanicIsletArchetype = isTreasure
      ? 'surf_treasure_isle'
      : archetypeDeck[(idx - 1) % archetypeDeck.length]!;
    const sizeTier: OceanicIsletSize =
      archetype === 'volcanic_crag' ||
      archetype === 'lagoon_cay' ||
      archetype === 'lighthouse_atoll'
        ? idx % 2 === 0
          ? 'large'
          : 'medium'
        : sizeDeck[(idx + Math.abs(seed)) % sizeDeck.length]!;
    const dimsPool = SIZE_DIMS_BY_TIER[sizeTier];
    const [iw, ih] = dimsPool[(idx + Math.abs(seed * 3)) % dimsPool.length]!;
    const maxCoastGap = isTreasure
      ? ISLET_TUNING.maxTreasureCoastGap
      : ISLET_TUNING.maxMainlandCoastGap;

    const candBox = findCoastalAnchoredBoxForSector({
      sector: s,
      iw,
      ih,
      bands,
      ctx: placementCtx,
      maxCoastGap,
      rng
    });
    if (!candBox) continue;

    const subvariant: OceanicIsletSubvariant =
      OCEANIC_ISLET_SUBVARIANTS[(Math.abs(seed) + idx * 2) % OCEANIC_ISLET_SUBVARIANTS.length]!;
    const silhouetteShape: IslandSilhouetteShape =
      ISLET_SILHOUETTE_POOL[(Math.abs(seed * 5) + idx) % ISLET_SILHOUETTE_POOL.length]!;

    chosenSectors.push(s);
    specs.push({
      id: `ocean_islet_${s.col}_${s.row}` as DisplayText,
      box: candBox,
      sizeTier,
      archetype,
      subvariant,
      silhouetteShape,
      sectorCol: s.col,
      sectorRow: s.row,
      requiresSurfChannel: isTreasure
    });
  }

  return specs;
}

const ISLET_TUNING = {
  crescentCutFrac: 0.36,
  hookCutWFrac: 0.34,
  hookCutHFrac: 0.38,
  ovalRadiusSqMax: 1.08,
  lagoonCoveStartYFrac: 0.68,
  lagoonCoveMinXFrac: 0.34,
  lagoonCoveMaxXFrac: 0.66,
  cragBetaCutoffXFrac: 0.72,
  jitterScaleFrac: 0.25,
  portSeaLaneW: 28,
  portSeaLaneWestPad: 10,
  worldEdgePad: 10,
  occupiedPad: 10,
  bayPad: 5,
  peerPad: 12,
  maxMainlandCoastGap: 38,
  maxTreasureCoastGap: 32,
  maxAnchorProbeCount: 6,
  anchorTangentJitter: 6,
  coastalAnchorGaps: [16, 22, 28, 34, 20] as const,
  minVolcanicCragCells: 6
} as const;

function isInsideOceanicSilhouette(
  dx: number,
  dy: number,
  w: number,
  h: number,
  shape: IslandSilhouetteShape
): boolean {
  if (shape === 'crescent_l') {
    const cutW = Math.max(2, Math.floor(w * ISLET_TUNING.crescentCutFrac));
    const cutH = Math.max(2, Math.floor(h * ISLET_TUNING.crescentCutFrac));
    return !(dx < cutW && dy < cutH);
  }
  if (shape === 'jagged_hook') {
    const cutW = Math.max(2, Math.floor(w * ISLET_TUNING.hookCutWFrac));
    const cutH = Math.max(2, Math.floor(h * ISLET_TUNING.hookCutHFrac));
    if (dx >= w - cutW && dy >= h - cutH) return false;
    if (dx === 0 && dy === 0) return false;
    return true;
  }
  if (shape === 'stepped_cape') {
    if (dx < 2 && dy >= h - 3) return false;
    if (dx >= w - 2 && dy < 3) return false;
    return true;
  }
  if (shape === 'oval_lagoon') {
    const nx = (dx - (w - 1) / 2) / Math.max(1, w / 2);
    const ny = (dy - (h - 1) / 2) / Math.max(1, h / 2);
    return nx * nx + ny * ny <= ISLET_TUNING.ovalRadiusSqMax;
  }
  if (shape === 'twin_shoal') {
    if (dy === 0 && dx >= w - 3) return false;
    if (dy === h - 1 && dx <= 2) return false;
    return true;
  }
  // elongated_atoll
  return !(dx <= 1 && dy === 0) && !(dx >= w - 2 && dy === h - 1);
}

/**
 * Sculpts secondary oceanic islands onto `terrainMatrix` (and optional volcanic crag relief onto
 * `heightmap`) strictly separated from mainland by an open ocean moat, with ZERO closed donut lakes.
 */
export function sculptSecondaryOceanicIslets(opts: {
  readonly islets: readonly OceanicIsletSpec[];
  readonly terrainMatrix: WaterTerrainKind[][];
  readonly width: number;
  readonly height: number;
}): void {
  const { islets, terrainMatrix, width: W, height: H } = opts;

  for (const isl of islets) {
    const { x, y, w, h } = isl.box;
    // Ensure a crisp >= 4-tile open ocean collar so the island stays genuinely oceanic
    const moatPad = 4 as const;
    for (let cy = Math.max(4, y - moatPad); cy < Math.min(H - 4, y + h + moatPad); cy++) {
      for (let cx = Math.max(4, x - moatPad); cx < Math.min(W - 4, x + w + moatPad); cx++) {
        terrainMatrix[cy]![cx] = 'water';
      }
    }

    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (!isInsideOceanicSilhouette(dx, dy, w, h, isl.silhouetteShape)) continue;
        // lagoon_cay carves an OPEN C-shaped southern cove mouth touching the ocean (never a closed donut!)
        if (
          isl.archetype === 'lagoon_cay' &&
          dy >= Math.floor(h * ISLET_TUNING.lagoonCoveStartYFrac) &&
          dx >= Math.floor(w * ISLET_TUNING.lagoonCoveMinXFrac) &&
          dx <= Math.floor(w * ISLET_TUNING.lagoonCoveMaxXFrac)
        ) {
          continue;
        }
        const gx = x + dx;
        const gy = y + dy;
        if (gx >= 5 && gx < W - 5 && gy >= 5 && gy < H - 5) {
          terrainMatrix[gy]![gx] = 'grass';
        }
      }
    }
  }
}

const CRAG_PEAK_TUNING = {
  maxAreaFrac: 0.34,
  northHalfFrac: 0.56,
  westPeakMaxXFrac: 0.62,
  eastPeakMinXFrac: 0.36,
  fallbackMaxW: 4,
  fallbackMaxH: 3
} as const;

function pruneToConnected2x2Mass(
  cells: readonly (readonly [number, number])[]
): readonly (readonly [number, number])[] {
  const cellSet = new Set<string>(cells.map(([cx, cy]) => `${cx}_${cy}`));
  return cells.filter(([cx, cy]) => {
    const hasHoriz = cellSet.has(`${cx - 1}_${cy}`) || cellSet.has(`${cx + 1}_${cy}`);
    const hasVert = cellSet.has(`${cx}_${cy - 1}`) || cellSet.has(`${cx}_${cy + 1}`);
    return hasHoriz && hasVert;
  });
}

function collectSafeCragBlock(
  cx: number,
  cy: number,
  isSafeGrassCollar: (x: number, y: number) => boolean
): readonly (readonly [number, number])[] {
  const block: [number, number][] = [];
  for (let dy = 0; dy < CRAG_PEAK_TUNING.fallbackMaxH; dy++) {
    for (let dx = 0; dx < CRAG_PEAK_TUNING.fallbackMaxW; dx++) {
      if (isSafeGrassCollar(cx + dx, cy + dy)) block.push([cx + dx, cy + dy]);
    }
  }
  return pruneToConnected2x2Mass(block);
}

function collectCompactVolcanicPeakCells(
  isl: OceanicIsletSpec,
  isSafeGrassCollar: (cx: number, cy: number) => boolean
): readonly (readonly [number, number])[] {
  const { x, y, w, h } = isl.box;
  const maxCells = Math.max(
    ISLET_TUNING.minVolcanicCragCells,
    Math.floor(w * h * CRAG_PEAK_TUNING.maxAreaFrac)
  );
  const cragMinY = y + 2;
  const cragMaxY = Math.min(y + h - 3, y + Math.floor(h * CRAG_PEAK_TUNING.northHalfFrac));
  const cragMinX =
    isl.subvariant === 'gamma'
      ? Math.max(x + 2, x + Math.floor(w * CRAG_PEAK_TUNING.eastPeakMinXFrac))
      : x + 2;
  const cragMaxX =
    isl.subvariant === 'beta'
      ? Math.min(x + w - 3, x + Math.floor(w * CRAG_PEAK_TUNING.westPeakMaxXFrac))
      : x + w - 3;

  const focused: [number, number][] = [];
  for (let cy = cragMinY; cy <= cragMaxY; cy++) {
    for (let cx = cragMinX; cx <= cragMaxX; cx++) {
      if (isSafeGrassCollar(cx, cy)) focused.push([cx, cy]);
    }
  }
  const cleanFocused = pruneToConnected2x2Mass(focused);
  if (cleanFocused.length >= ISLET_TUNING.minVolcanicCragCells) {
    return cleanFocused.slice(0, maxCells);
  }

  // Fallback for irregular silhouettes: compact contiguous 4x3 or 3x3 safe-collar peak anywhere inside box
  for (let cy = y + 2; cy <= y + h - 4; cy++) {
    for (let cx = x + 2; cx <= x + w - 4; cx++) {
      const cleanBlock = collectSafeCragBlock(cx, cy, isSafeGrassCollar);
      if (cleanBlock.length >= ISLET_TUNING.minVolcanicCragCells) {
        return cleanBlock.slice(0, maxCells);
      }
    }
  }
  return [];
}

/**
 * Raises a compact, dramatic Tier-1 volcanic peak (<= 34% of island area) tucked in a corner of
 * `volcanic_crag` secondary islands AFTER beaches are distributed, leaving 65%+ open flat green
 * terrain for dirt footpaths, wild tall grass, oaks, and a Hiker/Scientist NPC.
 */
export function raiseVolcanicCragIsletRelief(opts: {
  readonly islets: readonly OceanicIsletSpec[];
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly heightmap: number[][];
  readonly width: number;
  readonly height: number;
}): void {
  const { islets, terrainMatrix, heightmap, width: W, height: H } = opts;
  const isSafeGrassCollar = (cx: number, cy: number): boolean => {
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ny = cy + dy;
        const nx = cx + dx;
        if (ny < 4 || ny >= H - 4 || nx < 4 || nx >= W - 4) return false;
        if (terrainMatrix[ny]?.[nx] !== 'grass') return false;
      }
    }
    return true;
  };

  for (const isl of islets) {
    if (isl.archetype !== 'volcanic_crag') continue;
    const peakCells = collectCompactVolcanicPeakCells(isl, isSafeGrassCollar);
    for (const [cx, cy] of peakCells) {
      heightmap[cy]![cx] = 1;
    }
  }
}

function isInlandGrassAwayFromSand(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  for (let dy = -1; dy <= h; dy++) {
    for (let dx = -1; dx <= w; dx++) {
      if (terrainMatrix[y + dy]?.[x + dx] !== 'grass') return false;
    }
  }
  return true;
}

function isTrunkOnGrass(
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      if (terrainMatrix[y + dy]?.[x + dx] !== 'grass') return false;
    }
  }
  return true;
}

const ISLET_TREE_MIN_DIST = 4 as const;
const TREASURE_CRATE_FILE = 'poke_port_cargo_crates_double.png' as const;
const TREASURE_URN_FALLBACK_FILE = 'poke_pot_clay_urn.png' as const;

function placeIsletTreesInGrassCore(
  board: WorldOccupancyBoard,
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  box: RectBox,
  trees: TreePlacement[],
  speciesList: readonly ('oak_green' | 'oak_autumn' | 'pine')[]
): void {
  const placed: { readonly x: number; readonly y: number }[] = [];
  for (let sIdx = 0; sIdx < speciesList.length; sIdx++) {
    const species = speciesList[sIdx]!;
    const tw = species === 'pine' ? 2 : 3;
    const th = species === 'pine' ? 3 : 4;
    const scanBottomFirst = sIdx % 2 === 1;
    const ys: number[] = [];
    for (let y = box.y + 2; y <= box.y + box.h - 3; y++) ys.push(y);
    if (scanBottomFirst) ys.reverse();

    let didPlace = false;
    for (const y of ys) {
      if (didPlace) break;
      const xs: number[] = [];
      for (let x = box.x + 2; x <= box.x + box.w - tw - 1; x++) xs.push(x);
      if (sIdx % 3 === 1) xs.reverse();
      for (const x of xs) {
        if (
          placed.some(
            (p) =>
              Math.abs(p.x - x) < ISLET_TREE_MIN_DIST && Math.abs(p.y - y) < ISLET_TREE_MIN_DIST
          )
        ) {
          continue;
        }
        const okTerrain =
          species === 'pine'
            ? isInlandGrassAwayFromSand(terrainMatrix, x, y, tw, 2)
            : isTrunkOnGrass(terrainMatrix, x, y, tw, 2);
        if (!okTerrain) continue;
        if (!board.tryClaimInternalTree(x, y, tw, th)) continue;
        const prefabFile =
          species === 'oak_green' ? OAK_GREEN : species === 'oak_autumn' ? OAK_AUTUMN : PINE_FILE;
        trees.push({ x, y, width: tw, height: th, prefabFile });
        placed.push({ x, y });
        didPlace = true;
        break;
      }
    }
  }
}

const ISLET_GRASS_OR_BEACH: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'beach'
]);

function scatterIsletProps(opts: {
  readonly board: WorldOccupancyBoard;
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly box: RectBox;
  readonly propList: readonly {
    readonly type: WildernessPropPlacement['type'];
    readonly prefabFile: string;
    readonly count: number;
  }[];
  readonly wildernessProps: WildernessPropPlacement[];
  readonly strideOffset: number;
}): void {
  const { board, terrainMatrix, box, propList, wildernessProps, strideOffset } = opts;
  const midX = box.x + Math.floor(box.w / 2);
  const midY = box.y + Math.floor(box.h / 2);
  const grassQuadrants: [number, number][][] = [[], [], [], []];
  const sandLowerCells: [number, number][] = [];

  for (let y = box.y + 1; y < box.y + box.h - 1; y++) {
    for (let x = box.x + 1; x < box.x + box.w - 1; x++) {
      const terr = terrainMatrix[y]?.[x];
      const owner = board.getOwner(x, y);
      if (terr === 'grass' && owner === 'grass_open') {
        if ((x + y + strideOffset) % 2 !== 0) continue;
        const qIdx = (y >= midY ? 2 : 0) + (x >= midX ? 1 : 0);
        grassQuadrants[qIdx]!.push([x, y]);
      } else if (terr === 'sand' && owner === 'beach' && y >= midY && (x + y) % 2 === 0) {
        sandLowerCells.push([x, y]);
      }
    }
  }

  // Interleave cells round-robin across ALL 4 quadrants (SW/SE/NW/NE) so props NEVER pile in the top 2 rows!
  const balancedCells: [number, number][] = [];
  const qOrder = [2, 3, 0, 1] as const;
  const maxQ = Math.max(...grassQuadrants.map((q) => q.length));
  for (let k = 0; k < maxQ; k++) {
    for (const qIdx of qOrder) {
      const pt = grassQuadrants[qIdx]![k];
      if (pt) balancedCells.push(pt);
    }
  }

  let itemCursor = 0;
  const remaining = propList.map((p) => ({ ...p, left: p.count }));
  let lowerPlaced = 0;
  const minOpenGrassReserve = 4 as const;
  let openGrassBudget = Math.max(0, balancedCells.length - minOpenGrassReserve);
  for (const [x, y] of balancedCells) {
    if (openGrassBudget <= 0) break;
    let picked: (typeof remaining)[number] | null = null;
    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[(itemCursor + i) % remaining.length]!;
      if (cand.left > 0) {
        picked = cand;
        itemCursor = (itemCursor + i + 1) % remaining.length;
        break;
      }
    }
    if (!picked) break;
    const owner: OccupancyOwner = picked.type === 'flower' ? 'flower' : 'prop';
    if (board.tryClaimProp(x, y, 1, 1, 0, owner, ISLET_GRASS_ONLY)) {
      wildernessProps.push({ type: picked.type, x, y, prefabFile: picked.prefabFile });
      picked.left--;
      openGrassBudget--;
      if (y >= midY) lowerPlaced++;
    }
  }

  // If the island's grass core was heavily claimed by coastal beach sand, enrich BOTH sand halves
  // with authentic coastal boulders, driftwood crates, and a wooden signpost (0 flowers on sand!)
  const minGrassCoreCells = 8 as const;
  const lowGrassQuadrantLimit = 3 as const;
  const sandHeavyPropTarget = 5 as const;
  const sandLightPropTarget = 2 as const;
  if (
    lowerPlaced === 0 ||
    grassQuadrants.reduce((acc, q) => acc + q.length, 0) < minGrassCoreCells
  ) {
    const sandAll: [number, number][] = [];
    for (let y = box.y + 1; y < box.y + box.h - 1; y++) {
      for (let x = box.x + 1; x < box.x + box.w - 1; x++) {
        if (
          terrainMatrix[y]?.[x] === 'sand' &&
          board.getOwner(x, y) === 'beach' &&
          (x + y) % 2 === 0
        ) {
          sandAll.push([x, y]);
        }
      }
    }
    const targetSandProps: readonly {
      readonly type: WildernessPropPlacement['type'];
      readonly prefabFile: string;
    }[] = [
      { type: 'boulder', prefabFile: 'poke_rock_boulder_mossy_1.png' },
      { type: 'boulder', prefabFile: 'poke_rock_boulder_brown_large.png' },
      { type: 'signpost', prefabFile: 'poke_signpost_wood_small.png' },
      { type: 'boulder', prefabFile: 'poke_rock_boulder_mossy_1.png' },
      { type: 'boulder', prefabFile: 'poke_rock_boulder_brown_large.png' }
    ];
    let lo = 0;
    let hi = sandAll.length - 1;
    let pickBottom = true;
    let placedCoastal = 0;
    const targetTotal =
      lowerPlaced === 0 && grassQuadrants.every((q) => q.length < lowGrassQuadrantLimit)
        ? sandHeavyPropTarget
        : sandLightPropTarget;
    while (lo <= hi && placedCoastal < targetTotal) {
      const [sx, sy] = pickBottom ? sandAll[hi--]! : sandAll[lo++]!;
      pickBottom = !pickBottom;
      if (lowerPlaced === 0 && placedCoastal === 0 && sy < midY && sandLowerCells.length > 0) {
        continue;
      }
      const specProp = targetSandProps[placedCoastal % targetSandProps.length]!;
      if (board.tryClaimProp(sx, sy, 1, 1, 0, 'prop', ISLET_GRASS_OR_BEACH)) {
        wildernessProps.push({
          type: specProp.type,
          x: sx,
          y: sy,
          prefabFile: specProp.prefabFile
        });
        placedCoastal++;
      }
    }
  }
}

const ISLET_LIVING_TUNING = {
  cottageW: 4,
  cottageH: 4,
  pathMaxSteps: 4,
  minTallGrassFloor: 4,
  tallGrassShapes: [
    [4, 3],
    [3, 3],
    [4, 2],
    [3, 2],
    [2, 3],
    [2, 2]
  ] as const,
  volcanicTallGrassTarget: 10,
  sanctuaryTallGrassTarget: 12,
  defaultTallGrassTarget: 8,
  volcanicTrailAnchorYFrac: 0.65
} as const;

const ISLET_NAMES_BY_ARCHETYPE: Readonly<Record<OceanicIsletArchetype, DisplayText>> = {
  volcanic_crag: 'Risco Volcánico',
  lighthouse_atoll: 'Atolón del Faro',
  lagoon_cay: 'Cayo Laguna',
  emerald_sanctuary: 'Isla Esmeralda',
  surf_treasure_isle: 'Isla del Tesoro',
  reef_arch: 'Cayo Arrecife'
};

const ISLET_PATH_ALLOWED: ReadonlySet<OccupancyOwner> = new Set<OccupancyOwner>([
  'grass_open',
  'doorstep',
  'road'
]);

/**
 * Registers every secondary oceanic island as a canonical `water_landmark` POI with its own
 * `parcelBox` so mosaic playability (`Rule 9.9`), `transitableGrid`, island cottages, wild tall
 * grass, footpaths, and island NPCs share ONE unified playable truth.
 */
export function buildOceanicIsletLandmarkPois(
  islets: readonly OceanicIsletSpec[],
  existingBoxes: readonly RectBox[]
): POINode[] {
  const result: POINode[] = [];
  for (const isl of islets) {
    if (existingBoxes.some((b) => rectsOverlapWithPad(isl.box, b, 0))) continue;
    result.push({
      id: isl.id,
      name: ISLET_NAMES_BY_ARCHETYPE[isl.archetype],
      type: 'water_landmark',
      footprint: { width: isl.box.w, height: isl.box.h },
      terrainPreference: 'coast_water',
      gridX: isl.box.x,
      gridY: isl.box.y,
      elevation: 0,
      parcelBox: isl.box,
      urbanLayout: {
        nodeId: isl.id,
        buildings: [],
        props: [],
        internalStreets: [],
        pavedPlazaCells: []
      }
    });
  }
  return result;
}

function isFlatOpenGrassRect(
  board: WorldOccupancyBoard,
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  heightmap: readonly (readonly number[])[],
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  allowed: ReadonlySet<OccupancyOwner> = ISLET_GRASS_ONLY
): boolean {
  for (let dy = 0; dy < rh; dy++) {
    for (let dx = 0; dx < rw; dx++) {
      const cx = rx + dx;
      const cy = ry + dy;
      if (terrainMatrix[cy]?.[cx] !== 'grass') return false;
      if ((heightmap[cy]?.[cx] ?? 0) !== 0) return false;
      if (board.hasPropOverhang(cx, cy)) return false;
      if (!allowed.has(board.getOwner(cx, cy))) return false;
    }
  }
  return true;
}

function tryPlaceIsletCottage(opts: {
  readonly isl: OceanicIsletSpec;
  readonly board: WorldOccupancyBoard;
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly heightmap: readonly (readonly number[])[];
  readonly pois: POINode[];
  readonly prefabFile: AssetUri;
}): { readonly doorX: number; readonly doorY: number } | null {
  const { isl, board, terrainMatrix, heightmap, pois, prefabFile } = opts;
  const poiIdx = pois.findIndex((p) => p.id === isl.id);
  if (poiIdx < 0) return null;
  const { x, y, w, h } = isl.box;
  const cw = ISLET_LIVING_TUNING.cottageW;
  const ch = ISLET_LIVING_TUNING.cottageH;

  for (let hy = y; hy <= y + h - ch - 2; hy++) {
    for (let hx = x; hx <= x + w - cw; hx++) {
      // Full 4x4 building + clear 4x1 front row + 2x2 doorstep trail anchor strictly on flat level-0 grass
      if (!isFlatOpenGrassRect(board, terrainMatrix, heightmap, hx, hy, cw, ch + 1)) continue;
      if (!isFlatOpenGrassRect(board, terrainMatrix, heightmap, hx + 1, hy + ch, 2, 2)) continue;
      board.claim(hx, hy, cw, ch, 'building');
      board.setOwner(hx + 1, hy + ch, 'doorstep');
      board.setOwner(hx + 2, hy + ch, 'doorstep');
      const placement: UrbanBuildingPlacement = {
        id: `cottage_${isl.id}` as DisplayText,
        type: 'house',
        x: hx,
        y: hy,
        width: cw,
        height: ch,
        doorX: hx + 1,
        doorY: hy + ch - 1,
        prefabFile
      };
      const curPoi = pois[poiIdx]!;
      if (curPoi.urbanLayout) {
        pois[poiIdx] = {
          ...curPoi,
          urbanLayout: {
            ...curPoi.urbanLayout,
            buildings: [...curPoi.urbanLayout.buildings, placement]
          }
        };
      }
      return { doorX: hx + 1, doorY: hy + ch };
    }
  }
  return null;
}

function paint2x2IsletDirtBlock(
  board: WorldOccupancyBoard,
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  heightmap: readonly (readonly number[])[],
  pathGrid: boolean[][],
  bx: number,
  by: number
): boolean {
  if (!isFlatOpenGrassRect(board, terrainMatrix, heightmap, bx, by, 2, 2, ISLET_PATH_ALLOWED)) {
    return false;
  }
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      board.setOwner(bx + dx, by + dy, 'road');
      if (pathGrid[by + dy]) pathGrid[by + dy]![bx + dx] = true;
    }
  }
  return true;
}

function find2x2DirtStartBlock(
  board: WorldOccupancyBoard,
  terrainMatrix: readonly (readonly WaterTerrainKind[])[],
  heightmap: readonly (readonly number[])[],
  box: RectBox,
  anchor: { readonly x: number; readonly y: number } | null
): { readonly x: number; readonly y: number } | null {
  if (anchor) {
    const offsets: readonly (readonly [number, number])[] = [
      [0, 0],
      [-1, 0],
      [0, 1],
      [-1, 1],
      [0, -1]
    ];
    for (const [dx, dy] of offsets) {
      const sx = anchor.x + dx;
      const sy = anchor.y + dy;
      if (
        sx >= box.x + 1 &&
        sx + 1 < box.x + box.w - 1 &&
        sy >= box.y + 1 &&
        sy + 1 < box.y + box.h - 1 &&
        isFlatOpenGrassRect(board, terrainMatrix, heightmap, sx, sy, 2, 2, ISLET_PATH_ALLOWED)
      ) {
        return { x: sx, y: sy };
      }
    }
  }
  const midX = box.x + Math.floor(box.w / 2);
  const midY = box.y + Math.floor(box.h / 2);
  let best: { readonly x: number; readonly y: number } | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let y = box.y + 1; y <= box.y + box.h - 3; y++) {
    for (let x = box.x + 1; x <= box.x + box.w - 3; x++) {
      if (!isFlatOpenGrassRect(board, terrainMatrix, heightmap, x, y, 2, 2, ISLET_PATH_ALLOWED)) {
        continue;
      }
      const d = Math.hypot(x - midX, y - midY);
      if (d < bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
  }
  return best;
}

/**
 * Stamps a clean 2-tile-wide (`2x2` brush, ZERO 1-tile slivers!) rustic dirt footpath on flat
 * island grass connecting the cottage doorstep / landmark focal point toward the landing shore.
 */
function stampIsletDirtFootpath(opts: {
  readonly box: RectBox;
  readonly board: WorldOccupancyBoard;
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly heightmap: readonly (readonly number[])[];
  readonly pathGrid: boolean[][];
  readonly anchor: { readonly x: number; readonly y: number } | null;
  readonly preferHorizontal: boolean;
}): void {
  const { box, board, terrainMatrix, heightmap, pathGrid, anchor, preferHorizontal } = opts;
  const start = find2x2DirtStartBlock(board, terrainMatrix, heightmap, box, anchor);
  if (!start) return;

  paint2x2IsletDirtBlock(board, terrainMatrix, heightmap, pathGrid, start.x, start.y);
  const dirs: readonly (readonly [number, number])[] = preferHorizontal
    ? [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ]
    : [
        [0, 1],
        [1, 0],
        [-1, 0],
        [0, -1]
      ];

  let cx = start.x;
  let cy = start.y;
  for (const [dx, dy] of dirs) {
    let steps = 0;
    while (steps < ISLET_LIVING_TUNING.pathMaxSteps) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (
        nx < box.x + 1 ||
        nx + 1 >= box.x + box.w - 1 ||
        ny < box.y + 1 ||
        ny + 1 >= box.y + box.h - 1
      ) {
        break;
      }
      if (!paint2x2IsletDirtBlock(board, terrainMatrix, heightmap, pathGrid, nx, ny)) break;
      cx = nx;
      cy = ny;
      steps++;
    }
    if (steps >= 2) break;
  }
}

function stampIsletTallGrassShapeSet(opts: {
  readonly box: RectBox;
  readonly inset: number;
  readonly ys: readonly number[];
  readonly shapes: readonly (readonly [number, number])[];
  readonly board: WorldOccupancyBoard;
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly heightmap: readonly (readonly number[])[];
  readonly tallGrassGrid: boolean[][];
  readonly tallGrassPatches: TallGrassPatch[];
  readonly targetTiles: number;
  readonly initialPlaced: number;
}): number {
  const {
    box,
    inset,
    ys,
    shapes,
    board,
    terrainMatrix,
    heightmap,
    tallGrassGrid,
    tallGrassPatches,
    targetTiles,
    initialPlaced
  } = opts;
  let placed = initialPlaced;
  for (const [pw, ph] of shapes) {
    if (placed >= targetTiles) break;
    for (const y of ys) {
      if (placed >= targetTiles || y + ph > box.y + box.h - inset) continue;
      for (let x = box.x + inset; x <= box.x + box.w - pw - inset && placed < targetTiles; x++) {
        if (!isFlatOpenGrassRect(board, terrainMatrix, heightmap, x, y, pw, ph)) continue;
        paintTallGrassRect(board, tallGrassGrid, tallGrassPatches, x, y, pw, ph);
        placed += pw * ph;
      }
    }
  }
  return placed;
}

/**
 * Stamps genuine wild Pokémon tall grass patches (`tallGrassGrid` + `tallGrassPatches`) onto open
 * flat level-0 grass inside a secondary oceanic island (0 overlap with sand, cliffs, or dirt trails).
 */
function stampIsletTallGrass(opts: {
  readonly box: RectBox;
  readonly board: WorldOccupancyBoard;
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly heightmap: readonly (readonly number[])[];
  readonly tallGrassGrid: boolean[][];
  readonly tallGrassPatches: TallGrassPatch[];
  readonly targetTiles: number;
  readonly reverseScan: boolean;
}): void {
  const {
    box,
    board,
    terrainMatrix,
    heightmap,
    tallGrassGrid,
    tallGrassPatches,
    targetTiles,
    reverseScan
  } = opts;
  const innerYs: number[] = [];
  for (let y = box.y + 1; y <= box.y + box.h - 3; y++) innerYs.push(y);
  if (reverseScan) innerYs.reverse();

  const placed = stampIsletTallGrassShapeSet({
    box,
    inset: 1,
    ys: innerYs,
    shapes: ISLET_LIVING_TUNING.tallGrassShapes,
    board,
    terrainMatrix,
    heightmap,
    tallGrassGrid,
    tallGrassPatches,
    targetTiles,
    initialPlaced: 0
  });

  // Fallback for tight compact islands (e.g., cottage + path leaving 2x1 / 1x2 pockets)
  if (placed < ISLET_LIVING_TUNING.minTallGrassFloor) {
    const fullYs: number[] = [];
    for (let y = box.y; y < box.y + box.h; y++) fullYs.push(y);
    const fallbackStrips: readonly (readonly [number, number])[] = [
      [2, 1],
      [1, 2]
    ];
    stampIsletTallGrassShapeSet({
      box,
      inset: 0,
      ys: fullYs,
      shapes: fallbackStrips,
      board,
      terrainMatrix,
      heightmap,
      tallGrassGrid,
      tallGrassPatches,
      targetTiles: ISLET_LIVING_TUNING.minTallGrassFloor,
      initialPlaced: placed
    });
  }
}

export interface DressOceanicIsletsOptions {
  readonly islets: readonly OceanicIsletSpec[];
  readonly board: WorldOccupancyBoard;
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly heightmap: readonly (readonly number[])[];
  readonly pathGrid: boolean[][];
  readonly tallGrassGrid: boolean[][];
  readonly tallGrassPatches: TallGrassPatch[];
  readonly pois: POINode[];
  readonly wildernessProps: WildernessPropPlacement[];
  readonly trees: TreePlacement[];
  readonly microVignettes: MicroVignette[];
  readonly groundItems: GroundItemPlacement[];
  readonly seed: number;
}

function placeIsletTreasureCache(opts: {
  readonly isl: OceanicIsletSpec;
  readonly cx: number;
  readonly cy: number;
  readonly board: WorldOccupancyBoard;
  readonly terrainMatrix: readonly (readonly WaterTerrainKind[])[];
  readonly heightmap: readonly (readonly number[])[];
  readonly wildernessProps: WildernessPropPlacement[];
  readonly microVignettes: MicroVignette[];
  readonly groundItems: GroundItemPlacement[];
}): { readonly x: number; readonly y: number } | null {
  const {
    isl,
    cx,
    cy,
    board,
    terrainMatrix,
    heightmap,
    wildernessProps,
    microVignettes,
    groundItems
  } = opts;
  for (let dy = -TREASURE_ITEM_SCAN_RADIUS; dy <= TREASURE_ITEM_SCAN_RADIUS; dy++) {
    for (let dx = -TREASURE_ITEM_SCAN_RADIUS; dx <= TREASURE_ITEM_SCAN_RADIUS; dx++) {
      const ix = cx + dx;
      const iy = cy + dy;
      if (terrainMatrix[iy]?.[ix] !== 'grass' || (heightmap[iy]?.[ix] ?? 0) !== 0) continue;
      if (board.getOwner(ix, iy) !== 'grass_open') continue;
      const placedDoubleCrate =
        terrainMatrix[iy]?.[ix + 1] === 'grass' &&
        (heightmap[iy]?.[ix + 1] ?? 0) === 0 &&
        board.tryClaimProp(ix, iy, 2, 1, 0, 'prop', ISLET_GRASS_ONLY);
      if (placedDoubleCrate) {
        microVignettes.push({
          id: `islet_treasure_${isl.id}`,
          kind: 'explorer_camp',
          bounds: { x: ix, y: iy, w: 2, h: 1 },
          props: [{ type: 'beacon', x: ix, y: iy, prefabFile: TREASURE_CRATE_FILE }]
        });
      } else {
        board.setOwner(ix, iy, 'prop');
        wildernessProps.push({
          type: 'flower',
          x: ix,
          y: iy,
          prefabFile: TREASURE_URN_FALLBACK_FILE
        });
      }
      groundItems.push({
        id: `item_${isl.id}` as DisplayText,
        routeId: isl.id,
        x: ix,
        y: iy,
        rewardTier: 'tm_or_rare',
        origin: 'surf_islet_cache',
        requiredBadge: 5
      });
      return { x: ix, y: iy };
    }
  }
  return null;
}

interface IsletArchetypeDressingProfile {
  readonly tallGrassTarget: number;
  readonly strideBonus: number;
  readonly reverseGrassScan: boolean;
  readonly propList: readonly {
    readonly type: WildernessPropPlacement['type'];
    readonly prefabFile: string;
    readonly count: number;
  }[];
}

const ISLET_ARCHETYPE_PROFILES: Readonly<
  Record<OceanicIsletArchetype, IsletArchetypeDressingProfile>
> = {
  lighthouse_atoll: {
    tallGrassTarget: ISLET_LIVING_TUNING.defaultTallGrassTarget,
    strideBonus: 0,
    reverseGrassScan: false,
    propList: [
      { type: 'signpost', prefabFile: 'poke_signpost_wood_small.png', count: 1 },
      { type: 'boulder', prefabFile: 'poke_rock_boulder_mossy_1.png', count: 2 },
      { type: 'flower', prefabFile: 'poke_flowers_red.png', count: 4 },
      { type: 'sapling', prefabFile: 'poke_tree_sapling.png', count: 2 }
    ]
  },
  volcanic_crag: {
    tallGrassTarget: ISLET_LIVING_TUNING.volcanicTallGrassTarget,
    strideBonus: 2,
    reverseGrassScan: true,
    propList: [
      { type: 'signpost', prefabFile: 'poke_signpost_wood_small.png', count: 1 },
      { type: 'boulder', prefabFile: 'poke_rock_boulder_brown_large.png', count: 2 },
      { type: 'boulder', prefabFile: 'poke_rock_boulder_mossy_1.png', count: 2 },
      { type: 'flower', prefabFile: 'poke_flowers_red.png', count: 4 }
    ]
  },
  emerald_sanctuary: {
    tallGrassTarget: ISLET_LIVING_TUNING.sanctuaryTallGrassTarget,
    strideBonus: 4,
    reverseGrassScan: true,
    propList: [
      { type: 'flower', prefabFile: 'poke_flower_pot_circular.png', count: 3 },
      { type: 'flower', prefabFile: 'poke_flowers_red.png', count: 4 },
      { type: 'sapling', prefabFile: 'poke_tree_sapling.png', count: 2 },
      { type: 'signpost', prefabFile: 'poke_signpost_wood_small.png', count: 1 }
    ]
  },
  lagoon_cay: {
    tallGrassTarget: LAGOON_TALL_GRASS_BUDGET,
    strideBonus: 3,
    reverseGrassScan: false,
    propList: [
      { type: 'flower', prefabFile: 'poke_pot_clay_urn.png', count: 2 },
      { type: 'flower', prefabFile: 'poke_flowers_red.png', count: 4 },
      { type: 'sapling', prefabFile: 'poke_tree_sapling.png', count: 2 },
      { type: 'boulder', prefabFile: 'poke_rock_boulder_mossy_1.png', count: 2 }
    ]
  },
  reef_arch: {
    tallGrassTarget: REEF_TALL_GRASS_BUDGET,
    strideBonus: 1,
    reverseGrassScan: true,
    propList: [
      { type: 'signpost', prefabFile: 'poke_signpost_wood_small.png', count: 1 },
      { type: 'boulder', prefabFile: 'poke_rock_boulder_mossy_1.png', count: 3 },
      { type: 'flower', prefabFile: 'poke_flowers_red.png', count: 4 },
      { type: 'sapling', prefabFile: 'poke_tree_sapling.png', count: 2 }
    ]
  },
  surf_treasure_isle: {
    tallGrassTarget: TREASURE_TALL_GRASS_BUDGET,
    strideBonus: 5,
    reverseGrassScan: true,
    propList: [
      { type: 'boulder', prefabFile: 'poke_rock_boulder_mossy_1.png', count: 2 },
      { type: 'flower', prefabFile: 'poke_pot_clay_urn.png', count: 2 },
      { type: 'flower', prefabFile: 'poke_flowers_red.png', count: 3 },
      { type: 'signpost', prefabFile: 'poke_signpost_wood_small.png', count: 1 }
    ]
  }
};

function resolveIsletTreeSpecies(
  isl: OceanicIsletSpec
): readonly ('oak_green' | 'oak_autumn' | 'pine')[] {
  if (isl.archetype === 'emerald_sanctuary') {
    const first = isl.subvariant === 'alpha' ? 'oak_autumn' : 'oak_green';
    const second = isl.subvariant === 'gamma' ? 'pine' : 'oak_autumn';
    return [first, second, 'oak_green'];
  }
  if (
    isl.archetype === 'volcanic_crag' ||
    isl.archetype === 'reef_arch' ||
    isl.archetype === 'surf_treasure_isle'
  ) {
    return ['oak_autumn', 'oak_green'];
  }
  return ['oak_green', 'oak_autumn'];
}

function resolveIsletCottageFile(isl: OceanicIsletSpec, defaultCottage: AssetUri): AssetUri | null {
  if (isl.archetype === 'emerald_sanctuary') return 'house_wood_flowers.png';
  if (isl.archetype === 'lagoon_cay' && isl.sizeTier === 'large') return 'house_wood_brown.png';
  if (
    (isl.archetype === 'lighthouse_atoll' || isl.archetype === 'surf_treasure_isle') &&
    isl.sizeTier !== 'tiny'
  ) {
    return defaultCottage;
  }
  return null;
}

function dressSingleOceanicIslet(
  isl: OceanicIsletSpec,
  index: number,
  opts: DressOceanicIsletsOptions
): void {
  const {
    board,
    terrainMatrix,
    heightmap,
    pathGrid,
    tallGrassGrid,
    tallGrassPatches,
    pois,
    wildernessProps,
    trees,
    microVignettes,
    groundItems,
    seed
  } = opts;
  const { box, archetype, subvariant } = isl;
  const cx = box.x + Math.floor(box.w / 2);
  const cy = box.y + Math.floor(box.h / 2);
  const profile = ISLET_ARCHETYPE_PROFILES[archetype];
  const defaultCottage = COTTAGE_FILES[(Math.abs(seed) + index) % COTTAGE_FILES.length]!;

  if (archetype === 'lighthouse_atoll') {
    const lighthouseTerr = terrainMatrix[cy]?.[cx];
    if (
      (lighthouseTerr === 'grass' || lighthouseTerr === 'sand') &&
      board.tryClaimProp(cx - 1, cy, 2, 1, 2, 'prop', ISLET_GRASS_OR_BEACH)
    ) {
      microVignettes.push({
        id: `islet_lighthouse_${isl.id}`,
        kind: 'explorer_camp',
        bounds: { x: cx - 1, y: cy - 2, w: 2, h: 3 },
        props: [{ type: 'beacon', x: cx - 1, y: cy - 2, prefabFile: LIGHTHOUSE_FILE }]
      });
    }
  }

  const cottageFile = resolveIsletCottageFile(isl, defaultCottage);
  const door = cottageFile
    ? tryPlaceIsletCottage({ isl, board, terrainMatrix, heightmap, pois, prefabFile: cottageFile })
    : null;

  const fallbackAnchor =
    archetype === 'volcanic_crag'
      ? { x: cx, y: box.y + Math.floor(box.h * ISLET_LIVING_TUNING.volcanicTrailAnchorYFrac) }
      : archetype === 'lighthouse_atoll'
        ? { x: cx, y: cy + 1 }
        : null;
  const preferHorizontal =
    archetype === 'volcanic_crag' ||
    archetype === 'lagoon_cay' ||
    (archetype === 'reef_arch' && index % 2 === 0) ||
    (archetype === 'lighthouse_atoll' && subvariant === 'beta') ||
    (archetype === 'emerald_sanctuary' && subvariant === 'gamma') ||
    (archetype === 'surf_treasure_isle' && subvariant === 'alpha');

  stampIsletDirtFootpath({
    box,
    board,
    terrainMatrix,
    heightmap,
    pathGrid,
    anchor: door ? { x: door.doorX, y: door.doorY } : fallbackAnchor,
    preferHorizontal
  });

  if (archetype === 'surf_treasure_isle') {
    const cacheAnchor = placeIsletTreasureCache({
      isl,
      cx,
      cy,
      board,
      terrainMatrix,
      heightmap,
      wildernessProps,
      microVignettes,
      groundItems
    });
    if (!door && cacheAnchor) {
      stampIsletDirtFootpath({
        box,
        board,
        terrainMatrix,
        heightmap,
        pathGrid,
        anchor: { x: cacheAnchor.x, y: cacheAnchor.y + 1 },
        preferHorizontal: false
      });
    }
  }

  stampIsletTallGrass({
    box,
    board,
    terrainMatrix,
    heightmap,
    tallGrassGrid,
    tallGrassPatches,
    targetTiles: profile.tallGrassTarget,
    reverseScan: archetype === 'lighthouse_atoll' ? index % 2 === 1 : profile.reverseGrassScan
  });
  placeIsletTreesInGrassCore(board, terrainMatrix, box, trees, resolveIsletTreeSpecies(isl));
  scatterIsletProps({
    board,
    terrainMatrix,
    box,
    wildernessProps,
    strideOffset: index + profile.strideBonus,
    propList: profile.propList
  });
}

/**
 * Dresses every secondary oceanic island into a living explorable destination according to its
 * composable `(archetype, sizeTier, subvariant)` genome: habitable cottages, lighthouse beacons,
 * clean 2-tile dirt footpaths, real wild Pokémon tall grass, compact volcanic peaks, oak groves,
 * and a verified `GroundItemPlacement` treasure cache on every `surf_treasure_isle`.
 */
export function dressSecondaryOceanicIslets(opts: DressOceanicIsletsOptions): void {
  for (let i = 0; i < opts.islets.length; i++) {
    dressSingleOceanicIslet(opts.islets[i]!, i, opts);
  }
  const hasAnyIsletBuilding =
    opts.pois.some(
      (p) => p.type === 'water_landmark' && (p.urbanLayout?.buildings.length ?? 0) > 0
    ) ||
    opts.microVignettes.some(
      (v) =>
        v.id.startsWith('islet_') &&
        v.props.some(
          (pr) => pr.prefabFile.includes('lighthouse') || pr.prefabFile.includes('house_')
        )
    );
  if (hasAnyIsletBuilding || opts.islets.length === 0) return;

  for (const isl of opts.islets) {
    if (isl.archetype === 'volcanic_crag') continue;
    const cx = isl.box.x + Math.floor(isl.box.w / 2);
    const cy = isl.box.y + Math.floor(isl.box.h / 2);
    const terr = opts.terrainMatrix[cy]?.[cx];
    if (
      (terr === 'grass' || terr === 'sand') &&
      opts.board.tryClaimProp(cx - 1, cy, 2, 1, 2, 'prop', ISLET_GRASS_OR_BEACH)
    ) {
      opts.microVignettes.push({
        id: `islet_lighthouse_${isl.id}`,
        kind: 'explorer_camp',
        bounds: { x: cx - 1, y: cy - 2, w: 2, h: 3 },
        props: [{ type: 'beacon', x: cx - 1, y: cy - 2, prefabFile: LIGHTHOUSE_FILE }]
      });
      return;
    }
  }
}
