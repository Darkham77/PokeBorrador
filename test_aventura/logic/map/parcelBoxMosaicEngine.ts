/**
 * test_aventura/logic/map/parcelBoxMosaicEngine.ts
 *
 * CANONICAL ORTHOGONAL BOX MOSAIC ENGINE (BLOCK 9)
 *
 * Compiles multi-rectangle Game Freak parcels (rectangles, L, T, Z, U shapes) into:
 *   1. Single seamless SVG orthogonal boundary paths (zero interior seams).
 *   2. Guaranteed interior label centroids inside the polygon.
 *   3. Flush edge-to-edge (0-gap, 0-interior-overlap) maritime route boxes (straight or L-bend).
 *   4. Deterministic graph coloring (slots 0..5) so adjacent routes never share the same color.
 */

import type { DisplayText } from '@francogp/auditor';

import type {
  CardinalDirection,
  MosaicRouteColorSlot,
  ParcelBoxRect,
  POINode,
  RouteEdge,
  RouteWaypoint
} from '../../types/map/poiTypes.ts';
import { MOSAIC_ROUTE_COLOR_SLOTS } from '../../types/map/poiTypes.ts';
import type { SurfIsletFeature } from '../../types/map/routeDesignTypes.ts';

const MOSAIC_TUNING = {
  minSeaCorridorWidth: 18,
  seaCorridorHalfPad: 8,
  minSharedBoundaryTiles: 6,
  halfDivisor: 2,
  minPolygonVertices: 4,
  maxOverlapRepairPasses: 6
} as const;

export interface OrthogonalPolygonData {
  readonly pathD: DisplayText;
  readonly vertexCount: number;
  readonly loopCount: number;
  readonly labelX: number;
  readonly labelY: number;
  readonly areaTiles: number;
}

export interface RectSetBoundaryContact {
  readonly minGap: number;
  readonly maxSharedEdge: number;
  readonly interiorOverlapArea: number;
}

interface DirectedEdge {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

interface GridPoint {
  readonly x: number;
  readonly y: number;
}

function axisGap(a0: number, a1: number, b0: number, b1: number): number {
  if (a1 < b0) return b0 - a1;
  if (b1 < a0) return a0 - b1;
  return 0;
}

function axisOverlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

export interface GateSeamSpec {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly facing: CardinalDirection;
}

/**
 * Extends a route's boxes across its half of an adjacent Route Gatehouse (`flankBox`)
 * up to the exact midpoint seam so Route A and Route B meet flush (gap = 0) with zero
 * tiny detached gatehouse box in between.
 */
export function snapRouteBoxesToGateSeam(
  segments: readonly ParcelBoxRect[],
  gate: GateSeamSpec
): readonly ParcelBoxRect[] {
  if (segments.length === 0) return segments;
  const isHorizontalGate = gate.facing === 'east' || gate.facing === 'west';
  const seamX = gate.x + Math.floor(gate.width / MOSAIC_TUNING.halfDivisor);
  const seamY = gate.y + Math.floor(gate.height / MOSAIC_TUNING.halfDivisor);
  const gateRight = gate.x + gate.width;
  const gateBottom = gate.y + gate.height;

  return segments.map((seg) => {
    if (isHorizontalGate) {
      if (seg.x + seg.w === gate.x) {
        return { ...seg, w: seamX - seg.x };
      }
      if (seg.x === gateRight) {
        return { ...seg, x: seamX, w: seg.x + seg.w - seamX };
      }
      return seg;
    }
    if (seg.y + seg.h === gate.y) {
      return { ...seg, h: seamY - seg.y };
    }
    if (seg.y === gateBottom) {
      return { ...seg, y: seamY, h: seg.y + seg.h - seamY };
    }
    return seg;
  });
}

export function normalizeCaveRouteBoxes(
  segments: readonly ParcelBoxRect[],
  massifBox: ParcelBoxRect,
  minDim: number,
  mapWidth: number,
  mapHeight: number
): readonly ParcelBoxRect[] {
  if (segments.length === 0) return segments;
  const massifBottom = massifBox.y + massifBox.h;
  const massifRight = massifBox.x + massifBox.w;
  const adjusted = segments.map((seg) => {
    let x = seg.x;
    let y = seg.y;
    let w = seg.w;
    let h = seg.h;
    if (w < minDim) {
      const grow = minDim - w;
      if (x + w <= massifBox.x) {
        x = Math.max(0, x - grow);
      } else if (x >= massifRight) {
        w = Math.min(mapWidth - x, w + grow);
      } else {
        const half = Math.floor(grow / MOSAIC_TUNING.halfDivisor);
        x = Math.max(0, x - half);
      }
      w = Math.max(minDim, w);
    }
    if (h < minDim) {
      const grow = minDim - h;
      if (y + h <= massifBox.y) {
        y = Math.max(0, y - grow);
      } else {
        h = Math.min(mapHeight - y, h + grow);
      }
      h = Math.max(minDim, h);
    }
    // Never invade the massifBox interior from the south
    if (y < massifBottom && y + h > massifBottom && x < massifRight && x + w > massifBox.x) {
      const bottom = Math.max(y + h, massifBottom + minDim);
      y = massifBottom;
      h = Math.min(mapHeight - y, bottom - y);
    }
    return { x, y, w, h };
  });

  const contact = measureRectSetBoundaryContact(adjusted, [massifBox]);
  if (contact.minGap === 0 && contact.maxSharedEdge >= 2 && contact.interiorOverlapArea === 0) {
    return adjusted;
  }

  // Snap the segment closest to the massif's south face flush against massifBottom (never invading massifBox)
  let bestIdx = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < adjusted.length; i++) {
    const s = adjusted[i]!;
    const dist = Math.abs(s.y - massifBottom);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return adjusted.map((seg, idx) => {
    if (idx !== bestIdx) return seg;
    const newY = massifBottom;
    const bottom = Math.max(seg.y + seg.h, massifBottom + minDim);
    const newX = Math.min(seg.x, massifBox.x + massifBox.w - 4);
    const right = Math.max(seg.x + seg.w, Math.min(mapWidth, massifBox.x + 4));
    return {
      x: newX,
      y: newY,
      w: Math.max(minDim, right - newX),
      h: Math.max(minDim, Math.min(mapHeight - newY, bottom - newY))
    };
  });
}

export function getPoiMosaicRects(poi: POINode): readonly ParcelBoxRect[] {
  if (poi.parcelBoxes && poi.parcelBoxes.length > 0) return poi.parcelBoxes;
  if (poi.parcelBox) return [poi.parcelBox];
  return [];
}

/**
 * Measures minimum gap, longest shared flush edge, and total interior overlap area
 * between two sets of orthogonal rectangles.
 */
export function measureRectSetBoundaryContact(
  rectsA: readonly ParcelBoxRect[],
  rectsB: readonly ParcelBoxRect[]
): RectSetBoundaryContact {
  let minGap = Number.POSITIVE_INFINITY;
  let maxSharedEdge = 0;
  let interiorOverlapArea = 0;

  for (const a of rectsA) {
    const aR = a.x + a.w;
    const aB = a.y + a.h;
    for (const b of rectsB) {
      const bR = b.x + b.w;
      const bB = b.y + b.h;
      const ox = axisOverlap(a.x, aR, b.x, bR);
      const oy = axisOverlap(a.y, aB, b.y, bB);
      interiorOverlapArea += ox * oy;

      const gx = axisGap(a.x, aR, b.x, bR);
      const gy = axisGap(a.y, aB, b.y, bB);
      const gap = Math.max(gx, gy);
      if (gap < minGap) minGap = gap;

      if (gx === 0 && oy > 0 && (aR === b.x || bR === a.x) && oy > maxSharedEdge) {
        maxSharedEdge = oy;
      }
      if (gy === 0 && ox > 0 && (aB === b.y || bB === a.y) && ox > maxSharedEdge) {
        maxSharedEdge = ox;
      }
    }
  }

  return { minGap, maxSharedEdge, interiorOverlapArea };
}

function collectSortedUnique(values: readonly number[]): readonly number[] {
  const unique = [...new Set(values)];
  unique.sort((a, b) => a - b);
  return unique;
}

function buildCompressedOccupancy(
  rects: readonly ParcelBoxRect[],
  xs: readonly number[],
  ys: readonly number[]
): readonly (readonly boolean[])[] {
  const cols = xs.length - 1;
  const rows = ys.length - 1;
  const grid: boolean[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => false)
  );
  for (let gy = 0; gy < rows; gy++) {
    const midY = (ys[gy]! + ys[gy + 1]!) / MOSAIC_TUNING.halfDivisor;
    for (let gx = 0; gx < cols; gx++) {
      const midX = (xs[gx]! + xs[gx + 1]!) / MOSAIC_TUNING.halfDivisor;
      for (const r of rects) {
        if (midX >= r.x && midX <= r.x + r.w && midY >= r.y && midY <= r.y + r.h) {
          grid[gy]![gx] = true;
          break;
        }
      }
    }
  }
  return grid;
}

function extractBoundaryEdges(
  grid: readonly (readonly boolean[])[],
  xs: readonly number[],
  ys: readonly number[]
): readonly DirectedEdge[] {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0]!.length : 0;
  const edges: DirectedEdge[] = [];

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      if (!grid[gy]![gx]) continue;
      const x0 = xs[gx]!;
      const x1 = xs[gx + 1]!;
      const y0 = ys[gy]!;
      const y1 = ys[gy + 1]!;

      if (gy === 0 || !grid[gy - 1]![gx]) {
        edges.push({ x0, y0, x1, y1: y0 });
      }
      if (gx === cols - 1 || !grid[gy]![gx + 1]) {
        edges.push({ x0: x1, y0, x1, y1 });
      }
      if (gy === rows - 1 || !grid[gy + 1]![gx]) {
        edges.push({ x0: x1, y0: y1, x1: x0, y1 });
      }
      if (gx === 0 || !grid[gy]![gx - 1]) {
        edges.push({ x0, y0: y1, x1: x0, y1: y0 });
      }
    }
  }
  return edges;
}

function pickNextBoundaryEdge(
  prev: DirectedEdge,
  candidates: readonly DirectedEdge[]
): DirectedEdge {
  if (candidates.length === 1) return candidates[0]!;
  // Prefer a right turn in SVG Y-down coordinates so touching diagonal corners never self-cross
  const pdx = Math.sign(prev.x1 - prev.x0);
  const pdy = Math.sign(prev.y1 - prev.y0);
  const rightDx = -pdy;
  const rightDy = pdx;
  for (const cand of candidates) {
    const cdx = Math.sign(cand.x1 - cand.x0);
    const cdy = Math.sign(cand.y1 - cand.y0);
    if (cdx === rightDx && cdy === rightDy) return cand;
  }
  return candidates[0]!;
}

function simplifyClosedLoop(points: readonly GridPoint[]): readonly GridPoint[] {
  if (points.length < MOSAIC_TUNING.minPolygonVertices) return points;
  const simplified: GridPoint[] = [];
  const count = points.length;
  for (let i = 0; i < count; i++) {
    const prev = points[(i - 1 + count) % count]!;
    const curr = points[i]!;
    const next = points[(i + 1) % count]!;
    const sameX = prev.x === curr.x && curr.x === next.x;
    const sameY = prev.y === curr.y && curr.y === next.y;
    if (!sameX && !sameY) {
      simplified.push(curr);
    }
  }
  return simplified;
}

function traceClosedLoops(edges: readonly DirectedEdge[]): readonly (readonly GridPoint[])[] {
  const outgoing = new Map<string, DirectedEdge[]>();
  const used = new Set<DirectedEdge>();
  const keyOf = (x: number, y: number): string => `${x},${y}`;

  for (const edge of edges) {
    const key = keyOf(edge.x0, edge.y0);
    const list = outgoing.get(key);
    if (list) {
      list.push(edge);
    } else {
      outgoing.set(key, [edge]);
    }
  }

  const loops: (readonly GridPoint[])[] = [];
  for (const startEdge of edges) {
    if (used.has(startEdge)) continue;
    const rawPts: GridPoint[] = [];
    let current: DirectedEdge | undefined = startEdge;
    while (current && !used.has(current)) {
      used.add(current);
      rawPts.push({ x: current.x0, y: current.y0 });
      const nextList = (outgoing.get(keyOf(current.x1, current.y1)) ?? []).filter(
        (cand) => !used.has(cand)
      );
      if (nextList.length === 0) break;
      current = pickNextBoundaryEdge(current, nextList);
    }
    const simplified = simplifyClosedLoop(rawPts);
    if (simplified.length >= MOSAIC_TUNING.minPolygonVertices) {
      loops.push(simplified);
    }
  }
  return loops;
}

function computeInteriorLabelPoint(rects: readonly ParcelBoxRect[]): {
  readonly x: number;
  readonly y: number;
} {
  let best = rects[0]!;
  let bestScore = best.w * best.h;
  for (let i = 1; i < rects.length; i++) {
    const r = rects[i]!;
    const score = r.w * r.h;
    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return {
    x: best.x + best.w / MOSAIC_TUNING.halfDivisor,
    y: best.y + best.h / MOSAIC_TUNING.halfDivisor
  };
}

/**
 * Compiles 1+ orthogonal rectangles into a single seamless SVG boundary path
 * with zero internal divider seams and a guaranteed interior label anchor.
 */
export function compileOrthogonalPolygon(
  rects: readonly ParcelBoxRect[],
  tileScale = 1
): OrthogonalPolygonData {
  const validRects = rects.filter((r) => r.w > 0 && r.h > 0);
  if (validRects.length === 0) {
    return {
      pathD: '',
      vertexCount: 0,
      loopCount: 0,
      labelX: 0,
      labelY: 0,
      areaTiles: 0
    };
  }

  const xCoords: number[] = [];
  const yCoords: number[] = [];
  for (const r of validRects) {
    xCoords.push(r.x, r.x + r.w);
    yCoords.push(r.y, r.y + r.h);
  }
  const xs = collectSortedUnique(xCoords);
  const ys = collectSortedUnique(yCoords);
  const grid = buildCompressedOccupancy(validRects, xs, ys);

  let areaTiles = 0;
  for (let gy = 0; gy < grid.length; gy++) {
    const h = ys[gy + 1]! - ys[gy]!;
    for (let gx = 0; gx < grid[gy]!.length; gx++) {
      if (grid[gy]![gx]) {
        areaTiles += (xs[gx + 1]! - xs[gx]!) * h;
      }
    }
  }

  const edges = extractBoundaryEdges(grid, xs, ys);
  const loops = traceClosedLoops(edges);
  const pathParts: string[] = [];
  let vertexCount = 0;

  for (const loop of loops) {
    vertexCount += loop.length;
    const cmds = loop.map((pt, idx) => {
      const cmd = idx === 0 ? 'M' : 'L';
      return `${cmd} ${pt.x * tileScale} ${pt.y * tileScale}`;
    });
    pathParts.push(`${cmds.join(' ')} Z`);
  }

  const label = computeInteriorLabelPoint(validRects);
  return {
    pathD: pathParts.join(' '),
    vertexCount,
    loopCount: loops.length,
    labelX: label.x * tileScale,
    labelY: label.y * tileScale,
    areaTiles
  };
}

function boundingBoxOf(rects: readonly ParcelBoxRect[]): ParcelBoxRect {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const r of rects) {
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.w > maxX) maxX = r.x + r.w;
    if (r.y + r.h > maxY) maxY = r.y + r.h;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function clampSpan(
  start: number,
  end: number,
  minWidth: number,
  limitMin: number,
  limitMax: number
): readonly [number, number] {
  let a = Math.max(limitMin, Math.min(start, end));
  let b = Math.min(limitMax, Math.max(start, end));
  if (b - a < minWidth) {
    const need = minWidth - (b - a);
    const growLeft = Math.floor(need / MOSAIC_TUNING.halfDivisor);
    const growRight = need - growLeft;
    a = Math.max(limitMin, a - growLeft);
    b = Math.min(limitMax, b + growRight);
    if (b - a < minWidth) {
      a = Math.max(limitMin, b - minWidth);
      b = Math.min(limitMax, a + minWidth);
    }
  }
  return [a, b];
}

function pickBestAnchorRect(
  fromBoxes: readonly ParcelBoxRect[],
  toBox: ParcelBoxRect
): ParcelBoxRect {
  const toCx = toBox.x + toBox.w / MOSAIC_TUNING.halfDivisor;
  const toCy = toBox.y + toBox.h / MOSAIC_TUNING.halfDivisor;
  let best = fromBoxes[0]!;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const rect of fromBoxes) {
    const cx = rect.x + rect.w / MOSAIC_TUNING.halfDivisor;
    const cy = rect.y + rect.h / MOSAIC_TUNING.halfDivisor;
    const d = Math.hypot(cx - toCx, cy - toCy);
    if (d < bestDist) {
      bestDist = d;
      best = rect;
    }
  }
  return best;
}

function resolveFacingExitSide(fromBox: ParcelBoxRect, toBox: ParcelBoxRect): CardinalDirection {
  const gapX = axisGap(fromBox.x, fromBox.x + fromBox.w, toBox.x, toBox.x + toBox.w);
  const gapY = axisGap(fromBox.y, fromBox.y + fromBox.h, toBox.y, toBox.y + toBox.h);
  const separatedX = gapX > 0;
  const separatedY = gapY > 0;
  const fromCx = fromBox.x + fromBox.w / MOSAIC_TUNING.halfDivisor;
  const fromCy = fromBox.y + fromBox.h / MOSAIC_TUNING.halfDivisor;
  const toCx = toBox.x + toBox.w / MOSAIC_TUNING.halfDivisor;
  const toCy = toBox.y + toBox.h / MOSAIC_TUNING.halfDivisor;

  if (separatedY && (!separatedX || gapY >= gapX)) {
    return toCy >= fromCy ? 'south' : 'north';
  }
  return toCx >= fromCx ? 'east' : 'west';
}

function computeFeatureEnvelope(
  waypoints: readonly RouteWaypoint[],
  islets: readonly SurfIsletFeature[],
  fallbackA: ParcelBoxRect,
  fallbackB: ParcelBoxRect
): ParcelBoxRect {
  const boxes: ParcelBoxRect[] = [];
  for (const wp of waypoints) {
    boxes.push({
      x: wp.x - MOSAIC_TUNING.seaCorridorHalfPad,
      y: wp.y - MOSAIC_TUNING.seaCorridorHalfPad,
      w: MOSAIC_TUNING.seaCorridorHalfPad * MOSAIC_TUNING.halfDivisor,
      h: MOSAIC_TUNING.seaCorridorHalfPad * MOSAIC_TUNING.halfDivisor
    });
  }
  for (const islet of islets) {
    boxes.push({
      x: islet.box.x - 2,
      y: islet.box.y - 2,
      w: islet.box.w + 4,
      h: islet.box.h + 4
    });
  }
  if (boxes.length === 0) return boundingBoxOf([fallbackA, fallbackB]);
  return boundingBoxOf(boxes);
}

const MAX_SEA_CORRIDOR_WIDTH = 20 as const;
const MAX_SEA_CORRIDOR_HARD_CAP = 22 as const;
const MIN_FLUSH_SEA_SHARED_TILES = 2 as const;
const SEA_CORRIDOR_WIDTH_SLACK = 4 as const;

function capSeaCorridorSpan(
  lo: number,
  hi: number,
  minWidth: number,
  limitLo: number,
  limitHi: number
): readonly [number, number] {
  const maxWidth = Math.min(MAX_SEA_CORRIDOR_WIDTH, minWidth + SEA_CORRIDOR_WIDTH_SLACK);
  if (hi - lo > maxWidth) {
    const mid = Math.floor((lo + hi) / MOSAIC_TUNING.halfDivisor);
    const nextLo = Math.max(
      limitLo,
      Math.min(limitHi - maxWidth, mid - Math.floor(maxWidth / MOSAIC_TUNING.halfDivisor))
    );
    return [nextLo, Math.min(limitHi, nextLo + maxWidth)];
  }
  return clampSpan(lo, hi, minWidth, limitLo, limitHi);
}

function resolveSharedBandSpan(opts: {
  readonly a0: number;
  readonly a1: number;
  readonly b0: number;
  readonly b1: number;
  readonly pad: number;
  readonly minWidth: number;
  readonly limitLo: number;
  readonly limitHi: number;
}): readonly [number, number] {
  const { a0, a1, b0, b1, pad, minWidth, limitLo, limitHi } = opts;
  const overlapLo = Math.max(a0, b0);
  const overlapHi = Math.min(a1, b1);
  if (overlapHi - overlapLo >= pad) {
    return capSeaCorridorSpan(overlapLo, overlapHi, minWidth, limitLo, limitHi);
  }
  const reqMin = Math.min(a1 - pad, b1 - pad);
  const reqMax = Math.max(a0 + pad, b0 + pad);
  if (reqMax - reqMin <= MAX_SEA_CORRIDOR_WIDTH) {
    return clampSpan(reqMin, reqMax, minWidth, limitLo, limitHi);
  }
  const tightMin = Math.min(a1 - MIN_FLUSH_SEA_SHARED_TILES, b1 - MIN_FLUSH_SEA_SHARED_TILES);
  const tightMax = Math.max(a0 + MIN_FLUSH_SEA_SHARED_TILES, b0 + MIN_FLUSH_SEA_SHARED_TILES);
  if (tightMax - tightMin <= MAX_SEA_CORRIDOR_HARD_CAP && tightMax - tightMin >= minWidth) {
    return [Math.max(limitLo, tightMin), Math.min(limitHi, tightMax)];
  }
  return capSeaCorridorSpan(tightMin, tightMax, minWidth, limitLo, limitHi);
}

function buildStraightFlushSeaBox(opts: {
  readonly fromBox: ParcelBoxRect;
  readonly toBox: ParcelBoxRect;
  readonly env: ParcelBoxRect;
  readonly isVertical: boolean;
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly minWidth: number;
}): ParcelBoxRect {
  const { fromBox, toBox, isVertical, mapWidth, mapHeight, minWidth } = opts;
  const pad = MOSAIC_TUNING.minSharedBoundaryTiles;
  if (isVertical) {
    const top = fromBox.y + fromBox.h <= toBox.y ? fromBox : toBox;
    const bot = top === fromBox ? toBox : fromBox;
    const y0 = top.y + top.h;
    const y1 = bot.y;
    const [x0, x1] = resolveSharedBandSpan({
      a0: top.x,
      a1: top.x + top.w,
      b0: bot.x,
      b1: bot.x + bot.w,
      pad,
      minWidth,
      limitLo: 0,
      limitHi: mapWidth
    });
    return { x: x0, y: y0, w: x1 - x0, h: Math.max(1, y1 - y0) };
  }

  const left = fromBox.x + fromBox.w <= toBox.x ? fromBox : toBox;
  const right = left === fromBox ? toBox : fromBox;
  const x0 = left.x + left.w;
  const x1 = right.x;
  const [y0, y1] = resolveSharedBandSpan({
    a0: left.y,
    a1: left.y + left.h,
    b0: right.y,
    b1: right.y + right.h,
    pad,
    minWidth,
    limitLo: 0,
    limitHi: mapHeight
  });
  return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: y1 - y0 };
}

function buildLBendFlushSeaArms(opts: {
  readonly fromBox: ParcelBoxRect;
  readonly toBox: ParcelBoxRect;
  readonly exitSide: CardinalDirection;
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly minWidth: number;
}): { readonly leg1: ParcelBoxRect; readonly leg2: ParcelBoxRect } {
  const { fromBox, toBox, exitSide, mapWidth, mapHeight, minWidth } = opts;

  if (exitSide === 'south' || exitSide === 'north') {
    const goesEast = toBox.x >= fromBox.x + fromBox.w;
    const armLimitMinX = goesEast ? 0 : toBox.x + toBox.w;
    const armLimitMaxX = goesEast ? toBox.x : mapWidth;
    const [arm1X0, arm1X1] = capSeaCorridorSpan(
      fromBox.x,
      fromBox.x + fromBox.w,
      Math.min(minWidth, armLimitMaxX - armLimitMinX),
      armLimitMinX,
      armLimitMaxX
    );
    const cornerLimitMinY = exitSide === 'south' ? fromBox.y + fromBox.h : 0;
    const cornerLimitMaxY = exitSide === 'south' ? mapHeight : fromBox.y;
    const [cornerY0, cornerY1] = capSeaCorridorSpan(
      toBox.y,
      toBox.y + toBox.h,
      Math.min(minWidth, cornerLimitMaxY - cornerLimitMinY),
      cornerLimitMinY,
      cornerLimitMaxY
    );
    const leg1Y0 = exitSide === 'south' ? fromBox.y + fromBox.h : cornerY0;
    const leg1Y1 = exitSide === 'south' ? cornerY1 : fromBox.y;
    const leg1: ParcelBoxRect = {
      x: arm1X0,
      y: Math.min(leg1Y0, leg1Y1),
      w: Math.max(1, arm1X1 - arm1X0),
      h: Math.max(1, Math.abs(leg1Y1 - leg1Y0))
    };

    const leg2X0 = goesEast ? arm1X1 : toBox.x + toBox.w;
    const leg2X1 = goesEast ? toBox.x : arm1X0;
    const leg2: ParcelBoxRect = {
      x: Math.min(leg2X0, leg2X1),
      y: cornerY0,
      w: Math.max(1, Math.abs(leg2X1 - leg2X0)),
      h: Math.max(1, cornerY1 - cornerY0)
    };
    return { leg1, leg2 };
  }

  const goesSouth = toBox.y >= fromBox.y + fromBox.h;
  const armLimitMinY = goesSouth ? 0 : toBox.y + toBox.h;
  const armLimitMaxY = goesSouth ? toBox.y : mapHeight;
  const [arm1Y0, arm1Y1] = capSeaCorridorSpan(
    fromBox.y,
    fromBox.y + fromBox.h,
    Math.min(minWidth, armLimitMaxY - armLimitMinY),
    armLimitMinY,
    armLimitMaxY
  );
  const cornerLimitMinX = exitSide === 'east' ? fromBox.x + fromBox.w : 0;
  const cornerLimitMaxX = exitSide === 'east' ? mapWidth : fromBox.x;
  const [cornerX0, cornerX1] = capSeaCorridorSpan(
    toBox.x,
    toBox.x + toBox.w,
    Math.min(minWidth, cornerLimitMaxX - cornerLimitMinX),
    cornerLimitMinX,
    cornerLimitMaxX
  );
  const leg1X0 = exitSide === 'east' ? fromBox.x + fromBox.w : cornerX0;
  const leg1X1 = exitSide === 'east' ? cornerX1 : fromBox.x;
  const leg1: ParcelBoxRect = {
    x: Math.min(leg1X0, leg1X1),
    y: arm1Y0,
    w: Math.max(1, Math.abs(leg1X1 - leg1X0)),
    h: Math.max(1, arm1Y1 - arm1Y0)
  };

  const leg2Y0 = goesSouth ? arm1Y1 : toBox.y + toBox.h;
  const leg2Y1 = goesSouth ? toBox.y : arm1Y0;
  const leg2: ParcelBoxRect = {
    x: cornerX0,
    y: Math.min(leg2Y0, leg2Y1),
    w: Math.max(1, cornerX1 - cornerX0),
    h: Math.max(1, Math.abs(leg2Y1 - leg2Y0))
  };
  return { leg1, leg2 };
}

export interface FlushMaritimeBoxesResult {
  readonly leg1Boxes: readonly ParcelBoxRect[];
  readonly leg2Boxes?: readonly ParcelBoxRect[];
  readonly splitPoint?: RouteWaypoint;
  readonly obstacleOverlapArea: number;
}

function measureObstaclesOverlapArea(
  boxes: readonly ParcelBoxRect[],
  obstacles: readonly ParcelBoxRect[]
): number {
  if (obstacles.length === 0 || boxes.length === 0) return 0;
  return measureRectSetBoundaryContact(boxes, obstacles).interiorOverlapArea;
}

function buildStraightSeaCandidate(opts: {
  readonly anchorRect: ParcelBoxRect;
  readonly toBox: ParcelBoxRect;
  readonly env: ParcelBoxRect;
  readonly isVertical: boolean;
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly minWidth: number;
  readonly splitIntoTwoLegs: boolean;
  readonly obstacles: readonly ParcelBoxRect[];
}): FlushMaritimeBoxesResult {
  const {
    anchorRect,
    toBox,
    env,
    isVertical,
    mapWidth,
    mapHeight,
    minWidth,
    splitIntoTwoLegs,
    obstacles
  } = opts;
  const straight = buildStraightFlushSeaBox({
    fromBox: anchorRect,
    toBox,
    env,
    isVertical,
    mapWidth,
    mapHeight,
    minWidth
  });
  const overlap = measureObstaclesOverlapArea([straight], obstacles);

  const canSplitVert = splitIntoTwoLegs && isVertical && straight.h >= minWidth * 2;
  const canSplitHoriz = splitIntoTwoLegs && !isVertical && straight.w >= minWidth * 2;

  if (canSplitVert) {
    const midY = straight.y + Math.floor(straight.h / MOSAIC_TUNING.halfDivisor);
    const topHalf: ParcelBoxRect = {
      x: straight.x,
      y: straight.y,
      w: straight.w,
      h: midY - straight.y
    };
    const botHalf: ParcelBoxRect = {
      x: straight.x,
      y: midY,
      w: straight.w,
      h: straight.y + straight.h - midY
    };
    const isSouthward = toBox.y >= anchorRect.y;
    return {
      leg1Boxes: [isSouthward ? topHalf : botHalf],
      leg2Boxes: [isSouthward ? botHalf : topHalf],
      splitPoint: {
        x: Math.floor(straight.x + straight.w / MOSAIC_TUNING.halfDivisor),
        y: midY
      },
      obstacleOverlapArea: overlap
    };
  }

  if (canSplitHoriz) {
    const midX = straight.x + Math.floor(straight.w / MOSAIC_TUNING.halfDivisor);
    const leftHalf: ParcelBoxRect = {
      x: straight.x,
      y: straight.y,
      w: midX - straight.x,
      h: straight.h
    };
    const rightHalf: ParcelBoxRect = {
      x: midX,
      y: straight.y,
      w: straight.x + straight.w - midX,
      h: straight.h
    };
    const isEastward = toBox.x >= anchorRect.x;
    return {
      leg1Boxes: [isEastward ? leftHalf : rightHalf],
      leg2Boxes: [isEastward ? rightHalf : leftHalf],
      splitPoint: {
        x: midX,
        y: Math.floor(straight.y + straight.h / MOSAIC_TUNING.halfDivisor)
      },
      obstacleOverlapArea: overlap
    };
  }

  return { leg1Boxes: [straight], obstacleOverlapArea: overlap };
}

function buildLBendSeaCandidate(opts: {
  readonly anchorRect: ParcelBoxRect;
  readonly toBox: ParcelBoxRect;
  readonly exitSide: CardinalDirection;
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly minWidth: number;
  readonly splitIntoTwoLegs: boolean;
  readonly obstacles: readonly ParcelBoxRect[];
}): FlushMaritimeBoxesResult | null {
  const {
    anchorRect,
    toBox,
    exitSide,
    mapWidth,
    mapHeight,
    minWidth,
    splitIntoTwoLegs,
    obstacles
  } = opts;
  const { leg1, leg2 } = buildLBendFlushSeaArms({
    fromBox: anchorRect,
    toBox,
    exitSide,
    mapWidth,
    mapHeight,
    minWidth
  });
  if (Math.min(leg1.w, leg1.h) < minWidth || Math.min(leg2.w, leg2.h) < minWidth) {
    return null;
  }
  const overlap = measureObstaclesOverlapArea([leg1, leg2], obstacles);
  if (splitIntoTwoLegs) {
    return {
      leg1Boxes: [leg1],
      leg2Boxes: [leg2],
      splitPoint: {
        x: Math.floor(leg2.x + leg2.w / MOSAIC_TUNING.halfDivisor),
        y: Math.floor(leg2.y + leg2.h / MOSAIC_TUNING.halfDivisor)
      },
      obstacleOverlapArea: overlap
    };
  }
  return { leg1Boxes: [leg1, leg2], obstacleOverlapArea: overlap };
}

function computeCandidateTotalArea(c: FlushMaritimeBoxesResult): number {
  let area = 0;
  for (const b of c.leg1Boxes) area += b.w * b.h;
  for (const b of c.leg2Boxes ?? []) area += b.w * b.h;
  return area;
}

const SEA_SHORE_ENDPOINT_MARGIN = 6 as const;
const SEA_DRY_SAMPLE_STEP = 2 as const;

function isNearRectMargin(x: number, y: number, rect: ParcelBoxRect, margin: number): boolean {
  return (
    x >= rect.x - margin &&
    x < rect.x + rect.w + margin &&
    y >= rect.y - margin &&
    y < rect.y + rect.h + margin
  );
}

function measureDryLandPenaltyInSeaBoxes(
  boxes: readonly ParcelBoxRect[],
  fromRects: readonly ParcelBoxRect[],
  toBox: ParcelBoxRect,
  isWaterCell: (x: number, y: number) => boolean
): number {
  let dryHits = 0;
  for (const b of boxes) {
    const xEnd = b.x + b.w - 1;
    const yEnd = b.y + b.h - 1;
    for (let y = b.y + 1; y < yEnd; y += SEA_DRY_SAMPLE_STEP) {
      for (let x = b.x + 1; x < xEnd; x += SEA_DRY_SAMPLE_STEP) {
        if (isWaterCell(x, y)) continue;
        const nearEnd =
          isNearRectMargin(x, y, toBox, SEA_SHORE_ENDPOINT_MARGIN) ||
          fromRects.some((fr) => isNearRectMargin(x, y, fr, SEA_SHORE_ENDPOINT_MARGIN));
        if (!nearEnd) dryHits++;
      }
    }
  }
  return dryHits;
}

function collectCandidateSeaBoxes(c: FlushMaritimeBoxesResult): readonly ParcelBoxRect[] {
  return c.leg2Boxes ? [...c.leg1Boxes, ...c.leg2Boxes] : c.leg1Boxes;
}

/**
 * Builds flush edge-to-edge (0-gap, 0-interior-overlap) orthogonal maritime route boxes
 * connecting `fromBoxes` (city or harbor T-polygon) to `toBox` (Surf island).
 * Evaluates straight and both L-bend orientations against `obstacleBoxes` and open-ocean water.
 */
function buildFlushMaritimeRouteBoxes(opts: {
  readonly fromBoxes: readonly ParcelBoxRect[];
  readonly toBox: ParcelBoxRect;
  readonly waypoints: readonly RouteWaypoint[];
  readonly islets: readonly SurfIsletFeature[];
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly splitIntoTwoLegs: boolean;
  readonly minWidth?: number;
  readonly obstacleBoxes?: readonly ParcelBoxRect[];
  readonly isWaterCell?: (x: number, y: number) => boolean;
  readonly canNavigateBoxes?: (boxes: readonly ParcelBoxRect[]) => boolean;
}): FlushMaritimeBoxesResult {
  const minWidth = opts.minWidth ?? MOSAIC_TUNING.minSeaCorridorWidth;
  const obstacles = opts.obstacleBoxes ?? [];
  const anchorRect = pickBestAnchorRect(opts.fromBoxes, opts.toBox);
  const exitSide = resolveFacingExitSide(anchorRect, opts.toBox);
  const env = computeFeatureEnvelope(opts.waypoints, opts.islets, anchorRect, opts.toBox);

  const gapX = axisGap(
    anchorRect.x,
    anchorRect.x + anchorRect.w,
    opts.toBox.x,
    opts.toBox.x + opts.toBox.w
  );
  const gapY = axisGap(
    anchorRect.y,
    anchorRect.y + anchorRect.h,
    opts.toBox.y,
    opts.toBox.y + opts.toBox.h
  );

  const candidates: FlushMaritimeBoxesResult[] = [];
  const needsLBend = gapX >= minWidth && gapY >= minWidth;

  if (!needsLBend && gapY > 0 && gapY >= gapX) {
    candidates.push(
      buildStraightSeaCandidate({
        anchorRect,
        toBox: opts.toBox,
        env: boundingBoxOf([anchorRect, opts.toBox]),
        isVertical: true,
        mapWidth: opts.mapWidth,
        mapHeight: opts.mapHeight,
        minWidth,
        splitIntoTwoLegs: opts.splitIntoTwoLegs,
        obstacles
      }),
      buildStraightSeaCandidate({
        anchorRect,
        toBox: opts.toBox,
        env,
        isVertical: true,
        mapWidth: opts.mapWidth,
        mapHeight: opts.mapHeight,
        minWidth,
        splitIntoTwoLegs: opts.splitIntoTwoLegs,
        obstacles
      })
    );
  } else if (!needsLBend && gapX > 0) {
    candidates.push(
      buildStraightSeaCandidate({
        anchorRect,
        toBox: opts.toBox,
        env: boundingBoxOf([anchorRect, opts.toBox]),
        isVertical: false,
        mapWidth: opts.mapWidth,
        mapHeight: opts.mapHeight,
        minWidth,
        splitIntoTwoLegs: opts.splitIntoTwoLegs,
        obstacles
      }),
      buildStraightSeaCandidate({
        anchorRect,
        toBox: opts.toBox,
        env,
        isVertical: false,
        mapWidth: opts.mapWidth,
        mapHeight: opts.mapHeight,
        minWidth,
        splitIntoTwoLegs: opts.splitIntoTwoLegs,
        obstacles
      })
    );
  }

  if (needsLBend) {
    const vertExit: CardinalDirection = opts.toBox.y >= anchorRect.y ? 'south' : 'north';
    const horizExit: CardinalDirection = opts.toBox.x >= anchorRect.x ? 'east' : 'west';
    const orderedExits: readonly CardinalDirection[] =
      exitSide === vertExit ? [vertExit, horizExit] : [horizExit, vertExit];
    for (const dir of orderedExits) {
      const cand = buildLBendSeaCandidate({
        anchorRect,
        toBox: opts.toBox,
        exitSide: dir,
        mapWidth: opts.mapWidth,
        mapHeight: opts.mapHeight,
        minWidth,
        splitIntoTwoLegs: opts.splitIntoTwoLegs,
        obstacles
      });
      if (cand) candidates.push(cand);
    }
  }

  if (candidates.length === 0) {
    return buildStraightSeaCandidate({
      anchorRect,
      toBox: opts.toBox,
      env: boundingBoxOf([anchorRect, opts.toBox]),
      isVertical: gapY >= gapX,
      mapWidth: opts.mapWidth,
      mapHeight: opts.mapHeight,
      minWidth,
      splitIntoTwoLegs: opts.splitIntoTwoLegs,
      obstacles
    });
  }

  const navCache = new Map<FlushMaritimeBoxesResult, boolean>();
  const canNavigate = (c: FlushMaritimeBoxesResult): boolean => {
    if (!opts.canNavigateBoxes) return true;
    const cached = navCache.get(c);
    if (cached !== undefined) return cached;
    const ok = opts.canNavigateBoxes(collectCandidateSeaBoxes(c));
    navCache.set(c, ok);
    return ok;
  };

  const dryPenaltyCache = new Map<FlushMaritimeBoxesResult, number>();
  const getDryPenalty = (c: FlushMaritimeBoxesResult): number => {
    if (!opts.isWaterCell) return 0;
    const cached = dryPenaltyCache.get(c);
    if (cached !== undefined) return cached;
    const val = measureDryLandPenaltyInSeaBoxes(
      collectCandidateSeaBoxes(c),
      opts.fromBoxes,
      opts.toBox,
      opts.isWaterCell
    );
    dryPenaltyCache.set(c, val);
    return val;
  };

  candidates.sort((a, b) => {
    if (a.obstacleOverlapArea !== b.obstacleOverlapArea) {
      return a.obstacleOverlapArea - b.obstacleOverlapArea;
    }
    const navA = canNavigate(a);
    const navB = canNavigate(b);
    if (navA !== navB) return navA ? -1 : 1;
    const dryDiff = getDryPenalty(a) - getDryPenalty(b);
    if (dryDiff !== 0) return dryDiff;
    return computeCandidateTotalArea(a) - computeCandidateTotalArea(b);
  });
  return candidates[0]!;
}

const MIN_STRUCTURAL_SEA_DIM = 8 as const;
const MAX_COMPACT_SINGLE_SEA_BOX_SPAN = 64 as const;
const MAX_COMPACT_TOTAL_SEA_SPAN = 84 as const;
const DRY_PENALTY_SPAN_WEIGHT = 2 as const;

function hasStructuralSeaMinDim(c: FlushMaritimeBoxesResult): boolean {
  const boxes = collectCandidateSeaBoxes(c);
  return boxes.length > 0 && boxes.every((b) => Math.min(b.w, b.h) >= MIN_STRUCTURAL_SEA_DIM);
}

function measureSeaCorridorSpan(c: FlushMaritimeBoxesResult): {
  readonly maxBoxSpan: number;
  readonly totalSpan: number;
} {
  let maxBoxSpan = 0;
  let totalSpan = 0;
  for (const b of collectCandidateSeaBoxes(c)) {
    const span = Math.max(b.w, b.h);
    totalSpan += span;
    if (span > maxBoxSpan) maxBoxSpan = span;
  }
  return { maxBoxSpan, totalSpan };
}

interface SeaAnchorEvaluation {
  readonly poiId: DisplayText;
  readonly fromNodeId: DisplayText;
  readonly boxes: FlushMaritimeBoxesResult;
  readonly canDepart: boolean;
  readonly meetsMinDim: boolean;
  readonly isCompact: boolean;
  readonly totalSpan: number;
  readonly dryPenalty: number;
  readonly totalArea: number;
  readonly isDefault: boolean;
}

function compareSeaAnchorEvaluations(a: SeaAnchorEvaluation, b: SeaAnchorEvaluation): number {
  const aZeroOverlap = a.boxes.obstacleOverlapArea === 0;
  const bZeroOverlap = b.boxes.obstacleOverlapArea === 0;
  if (aZeroOverlap !== bZeroOverlap) return aZeroOverlap ? -1 : 1;
  if (a.canDepart !== b.canDepart) return a.canDepart ? -1 : 1;
  if (a.meetsMinDim !== b.meetsMinDim) return a.meetsMinDim ? -1 : 1;
  if (a.isCompact !== b.isCompact) return a.isCompact ? -1 : 1;
  if (a.boxes.obstacleOverlapArea !== b.boxes.obstacleOverlapArea) {
    return a.boxes.obstacleOverlapArea - b.boxes.obstacleOverlapArea;
  }
  const scoreA = a.totalSpan + a.dryPenalty * DRY_PENALTY_SPAN_WEIGHT;
  const scoreB = b.totalSpan + b.dryPenalty * DRY_PENALTY_SPAN_WEIGHT;
  if (scoreA !== scoreB) return scoreA - scoreB;
  if (a.totalArea !== b.totalArea) return a.totalArea - b.totalArea;
  return a.isDefault === b.isDefault ? 0 : a.isDefault ? -1 : 1;
}

/**
 * Selects the closest valid coastal anchor POI whose flush maritime corridor has
 * reachable departure, zero obstacle overlap, open-ocean water, and compact span.
 */
export function resolveObstacleFreeSeaRoutePlan(opts: {
  readonly defaultAnchorId: DisplayText;
  readonly defaultFromNodeId: DisplayText;
  readonly candidatePois: readonly POINode[];
  readonly toBox: ParcelBoxRect;
  readonly waypoints: readonly RouteWaypoint[];
  readonly islets: readonly SurfIsletFeature[];
  readonly allStaticBoxes: readonly ParcelBoxRect[];
  readonly mapWidth: number;
  readonly mapHeight: number;
  readonly splitIntoTwoLegs: boolean;
  readonly minWidth: number;
  readonly isWaterCell?: (x: number, y: number) => boolean;
  readonly canDepartFromPoi?: (poi: POINode, seaBoxes: readonly ParcelBoxRect[]) => boolean;
}): {
  readonly fromNodeId: DisplayText;
  readonly anchorPoiId: DisplayText;
  readonly boxes: FlushMaritimeBoxesResult;
} {
  const { candidatePois, toBox, allStaticBoxes, isWaterCell, canDepartFromPoi } = opts;
  const filterObstacles = (fromRects: readonly ParcelBoxRect[]): readonly ParcelBoxRect[] =>
    allStaticBoxes.filter(
      (b) =>
        !(b.x === toBox.x && b.y === toBox.y && b.w === toBox.w && b.h === toBox.h) &&
        !fromRects.some((fr) => fr.x === b.x && fr.y === b.y && fr.w === b.w && fr.h === b.h)
    );

  const evaluations: SeaAnchorEvaluation[] = [];
  for (const cand of candidatePois) {
    const rects = getPoiMosaicRects(cand);
    if (rects.length === 0) continue;
    const isDefault = cand.id === opts.defaultAnchorId;
    const boxes = buildFlushMaritimeRouteBoxes({
      fromBoxes: rects,
      toBox,
      waypoints: isDefault ? opts.waypoints : [],
      islets: isDefault ? opts.islets : [],
      mapWidth: opts.mapWidth,
      mapHeight: opts.mapHeight,
      splitIntoTwoLegs: opts.splitIntoTwoLegs,
      minWidth: opts.minWidth,
      obstacleBoxes: filterObstacles(rects),
      isWaterCell,
      canNavigateBoxes: canDepartFromPoi ? (b) => canDepartFromPoi(cand, b) : undefined
    });
    const allBoxes = collectCandidateSeaBoxes(boxes);
    const canDepart = canDepartFromPoi ? canDepartFromPoi(cand, allBoxes) : true;
    const dryPenalty = isWaterCell
      ? measureDryLandPenaltyInSeaBoxes(allBoxes, rects, toBox, isWaterCell)
      : 0;
    const fromNodeId: DisplayText = cand.hasPort ? 'port_harbor_dock' : cand.id;
    const spanInfo = measureSeaCorridorSpan(boxes);
    evaluations.push({
      poiId: cand.id,
      fromNodeId,
      boxes,
      canDepart,
      meetsMinDim: hasStructuralSeaMinDim(boxes),
      isCompact:
        spanInfo.maxBoxSpan <= MAX_COMPACT_SINGLE_SEA_BOX_SPAN &&
        spanInfo.totalSpan <= MAX_COMPACT_TOTAL_SEA_SPAN,
      totalSpan: spanInfo.totalSpan,
      dryPenalty,
      totalArea: computeCandidateTotalArea(boxes),
      isDefault
    });
  }

  evaluations.sort(compareSeaAnchorEvaluations);
  const best = evaluations[0]!;
  return {
    fromNodeId: best.fromNodeId,
    anchorPoiId: best.poiId,
    boxes: best.boxes
  };
}

function pointInsideAnyRect(
  x: number,
  y: number,
  rects: readonly ParcelBoxRect[],
  pad = 0
): boolean {
  return rects.some(
    (r) => x >= r.x - pad && x < r.x + r.w + pad && y >= r.y - pad && y < r.y + r.h + pad
  );
}

const SEA_LEG_SPLIT_WAYPOINT_PAD = 2 as const;

/**
 * Splits a traced sea route waypoint polyline across `leg1Boxes` and `leg2Boxes` at the exact
 * seam where the path transitions cleanly from `leg1Boxes` to `leg2Boxes`.
 * Reports `isCleanSplit: false` if the path crosses back across the seam so the caller can
 * keep the corridor as a single unified L/straight sea route instead of leaking waypoints.
 */
export function splitWaypointsAcrossSeaLegs(
  waypoints: readonly RouteWaypoint[],
  leg1Boxes: readonly ParcelBoxRect[],
  leg2Boxes: readonly ParcelBoxRect[]
): {
  readonly leg1Waypoints: readonly RouteWaypoint[];
  readonly leg2Waypoints: readonly RouteWaypoint[];
  readonly splitPoint: RouteWaypoint;
  readonly isCleanSplit: boolean;
} {
  if (waypoints.length <= 2) {
    const mid = waypoints[0]!;
    return {
      leg1Waypoints: waypoints,
      leg2Waypoints: waypoints,
      splitPoint: mid,
      isCleanSplit: false
    };
  }

  let splitIdx = Math.floor(waypoints.length / MOSAIC_TUNING.halfDivisor);
  for (let i = 1; i < waypoints.length - 1; i++) {
    const wp = waypoints[i]!;
    const inLeg1 = pointInsideAnyRect(wp.x, wp.y, leg1Boxes, 0);
    const inLeg2 = pointInsideAnyRect(wp.x, wp.y, leg2Boxes, 0);
    if (inLeg2 && !inLeg1) {
      splitIdx = i;
      break;
    }
  }

  const clampedIdx = Math.max(1, Math.min(waypoints.length - 2, splitIdx));
  const leg1Waypoints = waypoints.slice(0, clampedIdx + 1);
  const leg2Waypoints = waypoints.slice(clampedIdx);
  const leg1Clean = leg1Waypoints.every((wp) =>
    pointInsideAnyRect(wp.x, wp.y, leg1Boxes, SEA_LEG_SPLIT_WAYPOINT_PAD)
  );
  const leg2Clean = leg2Waypoints.every((wp) =>
    pointInsideAnyRect(wp.x, wp.y, leg2Boxes, SEA_LEG_SPLIT_WAYPOINT_PAD)
  );

  return {
    leg1Waypoints,
    leg2Waypoints,
    splitPoint: waypoints[clampedIdx]!,
    isCleanSplit: leg1Clean && leg2Clean
  };
}

function buildRouteAdjacencyMap(
  edges: readonly RouteEdge[]
): ReadonlyMap<string, ReadonlySet<string>> {
  const adjacency = new Map<string, Set<string>>();
  for (const e of edges) {
    adjacency.set(e.id, new Set<string>());
  }
  for (let i = 0; i < edges.length; i++) {
    const a = edges[i]!;
    for (let j = i + 1; j < edges.length; j++) {
      const b = edges[j]!;
      const sharesNode =
        a.fromNodeId === b.fromNodeId ||
        a.fromNodeId === b.toNodeId ||
        a.toNodeId === b.fromNodeId ||
        a.toNodeId === b.toNodeId;
      let touches = sharesNode;
      if (!touches && a.parcelBoxes && b.parcelBoxes) {
        const contact = measureRectSetBoundaryContact(a.parcelBoxes, b.parcelBoxes);
        touches = contact.minGap === 0 && contact.maxSharedEdge > 0;
      }
      if (touches) {
        adjacency.get(a.id)!.add(b.id);
        adjacency.get(b.id)!.add(a.id);
      }
    }
  }
  return adjacency;
}

/**
 * Assigns a deterministic `mosaicColorSlot` (0..5) to every non-warp route edge using
 * Welsh-Powell greedy graph coloring so no two adjacent or touching routes share a color.
 */
export function assignMosaicRouteColorSlots(edges: readonly RouteEdge[]): readonly RouteEdge[] {
  const activeEdges = edges.filter((e) => !e.isTransitCaveWarp);
  const adjacency = buildRouteAdjacencyMap(activeEdges);

  const ordered = [...activeEdges].sort((a, b) => {
    const degDiff = (adjacency.get(b.id)?.size ?? 0) - (adjacency.get(a.id)?.size ?? 0);
    if (degDiff !== 0) return degDiff;
    return (a.routeNumber ?? 0) - (b.routeNumber ?? 0);
  });

  const assigned = new Map<string, MosaicRouteColorSlot>();
  for (const edge of ordered) {
    const usedSlots = new Set<MosaicRouteColorSlot>();
    for (const neighborId of adjacency.get(edge.id) ?? []) {
      const neighborSlot = assigned.get(neighborId);
      if (neighborSlot !== undefined) usedSlots.add(neighborSlot);
    }
    const startOffset = (edge.routeNumber ?? 0) % MOSAIC_ROUTE_COLOR_SLOTS.length;
    let chosen: MosaicRouteColorSlot = MOSAIC_ROUTE_COLOR_SLOTS[startOffset]!;
    for (let step = 0; step < MOSAIC_ROUTE_COLOR_SLOTS.length; step++) {
      const candidate =
        MOSAIC_ROUTE_COLOR_SLOTS[(startOffset + step) % MOSAIC_ROUTE_COLOR_SLOTS.length]!;
      if (!usedSlots.has(candidate)) {
        chosen = candidate;
        break;
      }
    }
    assigned.set(edge.id, chosen);
  }

  return edges.map((edge) => {
    const slot = assigned.get(edge.id);
    if (slot === undefined) return edge;
    return { ...edge, mosaicColorSlot: slot };
  });
}

function getPoiCenterPoint(poi: POINode): { readonly x: number; readonly y: number } {
  const rects = getPoiMosaicRects(poi);
  if (rects.length > 0) {
    const main = rects[0]!;
    return {
      x: main.x + main.w / MOSAIC_TUNING.halfDivisor,
      y: main.y + main.h / MOSAIC_TUNING.halfDivisor
    };
  }
  return {
    x: poi.gridX + poi.footprint.width / MOSAIC_TUNING.halfDivisor,
    y: poi.gridY + poi.footprint.height / MOSAIC_TUNING.halfDivisor
  };
}

/**
 * Ensures a non-warp route's waypoints are strictly orthogonal (inserting clean L elbows if needed)
 * and oriented from `fromPoi` toward `toPoi` so SVG polylines follow the real walked path without
 * reversed Z-crossings.
 */
export function orientAndOrthogonalizeWaypoints(
  waypoints: readonly RouteWaypoint[],
  fromPoi: POINode | undefined,
  toPoi: POINode | undefined,
  enforceOrthogonal: boolean
): readonly RouteWaypoint[] {
  if (waypoints.length < 2) return waypoints;
  let ordered: readonly RouteWaypoint[] = waypoints;
  if (fromPoi && toPoi) {
    const cFrom = getPoiCenterPoint(fromPoi);
    const cTo = getPoiCenterPoint(toPoi);
    const first = waypoints[0]!;
    const last = waypoints[waypoints.length - 1]!;
    const distForward =
      Math.hypot(first.x - cFrom.x, first.y - cFrom.y) + Math.hypot(last.x - cTo.x, last.y - cTo.y);
    const distReversed =
      Math.hypot(first.x - cTo.x, first.y - cTo.y) + Math.hypot(last.x - cFrom.x, last.y - cFrom.y);
    if (distReversed + 1 < distForward) {
      ordered = [...waypoints].reverse();
    }
  }

  if (!enforceOrthogonal) return ordered;
  const ortho: RouteWaypoint[] = [ordered[0]!];
  for (let i = 1; i < ordered.length; i++) {
    const prev = ortho[ortho.length - 1]!;
    const curr = ordered[i]!;
    if (prev.x === curr.x && prev.y === curr.y) continue;
    if (prev.x !== curr.x && prev.y !== curr.y) {
      ortho.push({ x: curr.x, y: prev.y });
    }
    ortho.push(curr);
  }
  return ortho;
}

function buildTrimCandidates(
  target: ParcelBoxRect,
  blocker: ParcelBoxRect,
  minDim: number
): readonly ParcelBoxRect[] {
  const tR = target.x + target.w;
  const tB = target.y + target.h;
  const bR = blocker.x + blocker.w;
  const bB = blocker.y + blocker.h;
  const candidates: ParcelBoxRect[] = [];

  // Trim right side of target to blocker.x
  if (blocker.x > target.x && blocker.x - target.x >= minDim) {
    candidates.push({ x: target.x, y: target.y, w: blocker.x - target.x, h: target.h });
  }
  // Trim left side of target to bR
  if (bR < tR && tR - bR >= minDim) {
    candidates.push({ x: bR, y: target.y, w: tR - bR, h: target.h });
  }
  // Trim bottom side of target to blocker.y
  if (blocker.y > target.y && blocker.y - target.y >= minDim) {
    candidates.push({ x: target.x, y: target.y, w: target.w, h: blocker.y - target.y });
  }
  // Trim top side of target to bB
  if (bB < tB && tB - bB >= minDim) {
    candidates.push({ x: target.x, y: bB, w: target.w, h: tB - bB });
  }
  return candidates;
}

function edgeKeepsEndpointContact(
  boxes: readonly ParcelBoxRect[],
  edge: RouteEdge,
  poiById: ReadonlyMap<string, POINode>,
  harborPoi: POINode | undefined
): boolean {
  for (const endId of [edge.fromNodeId, edge.toNodeId]) {
    const poi = poiById.get(endId);
    if (!poi || poi.type === 'route_gate' || poi.type === 'route_junction') continue;
    const targetPoi = poi.type === 'port_dock' && harborPoi ? harborPoi : poi;
    const targetRects = getPoiMosaicRects(targetPoi);
    if (targetRects.length === 0) continue;
    const contact = measureRectSetBoundaryContact(boxes, targetRects);
    if (contact.minGap > 0 || contact.maxSharedEdge < 2) return false;
  }
  return true;
}

function edgeBoxesAreConnected(boxes: readonly ParcelBoxRect[]): boolean {
  if (boxes.length <= 1) return true;
  const visited = new Set<number>([0]);
  const queue: number[] = [0];
  while (queue.length > 0) {
    const idx = queue.shift()!;
    const a = boxes[idx]!;
    for (let j = 0; j < boxes.length; j++) {
      if (visited.has(j)) continue;
      const contact = measureRectSetBoundaryContact([a], [boxes[j]!]);
      if (contact.minGap === 0 && (contact.maxSharedEdge >= 2 || contact.interiorOverlapArea > 0)) {
        visited.add(j);
        queue.push(j);
      }
    }
  }
  return visited.size === boxes.length;
}

function pickBestTrimForRect(opts: {
  readonly rects: readonly ParcelBoxRect[];
  readonly rectIdx: number;
  readonly blocker: ParcelBoxRect;
  readonly edge: RouteEdge;
  readonly minDim: number;
  readonly poiById: ReadonlyMap<string, POINode>;
  readonly harborPoi: POINode | undefined;
}): { readonly nextRects: readonly ParcelBoxRect[]; readonly areaLoss: number } | null {
  const { rects, rectIdx, blocker, edge, minDim, poiById, harborPoi } = opts;
  const orig = rects[rectIdx]!;
  const origArea = orig.w * orig.h;
  const trimOptions = buildTrimCandidates(orig, blocker, minDim);
  let best: { readonly nextRects: readonly ParcelBoxRect[]; readonly areaLoss: number } | null =
    null;

  for (const trimmed of trimOptions) {
    const nextRects = rects.map((r, idx) => (idx === rectIdx ? trimmed : r));
    if (!edgeBoxesAreConnected(nextRects)) continue;
    if (!edgeKeepsEndpointContact(nextRects, edge, poiById, harborPoi)) continue;
    const loss = origArea - trimmed.w * trimmed.h;
    if (!best || loss < best.areaLoss) {
      best = { nextRects, areaLoss: loss };
    }
  }
  return best;
}

interface OverlapTrimContext {
  readonly minDim: number;
  readonly poiById: ReadonlyMap<string, POINode>;
  readonly harborPoi: POINode | undefined;
}

function trimEdgeAgainstBlockers(
  boxes: readonly ParcelBoxRect[],
  edge: RouteEdge,
  blockers: readonly ParcelBoxRect[],
  ctx: OverlapTrimContext
): { readonly boxes: readonly ParcelBoxRect[]; readonly changed: boolean } {
  let current = boxes;
  let changed = false;

  for (const blocker of blockers) {
    for (let rIdx = 0; rIdx < current.length; rIdx++) {
      if (measureRectSetBoundaryContact([current[rIdx]!], [blocker]).interiorOverlapArea === 0) {
        continue;
      }
      const trimmed = pickBestTrimForRect({
        rects: current,
        rectIdx: rIdx,
        blocker,
        edge,
        minDim: ctx.minDim,
        poiById: ctx.poiById,
        harborPoi: ctx.harborPoi
      });
      if (trimmed) {
        current = trimmed.nextRects;
        changed = true;
        break;
      }
    }
  }

  return { boxes: current, changed };
}

interface PairOverlapTrimChoice {
  readonly targetIdx: number;
  readonly nextRects: readonly ParcelBoxRect[];
  readonly areaLoss: number;
}

interface PairOverlapTrimOptions {
  readonly idxA: number;
  readonly edgeA: RouteEdge;
  readonly boxesA: readonly ParcelBoxRect[];
  readonly idxB: number;
  readonly edgeB: RouteEdge;
  readonly boxesB: readonly ParcelBoxRect[];
  readonly ctx: OverlapTrimContext;
}

function pickBestPairOverlapTrim(opts: PairOverlapTrimOptions): PairOverlapTrimChoice | null {
  const { idxA, edgeA, boxesA, idxB, edgeB, boxesB, ctx } = opts;
  let bestChoice: PairOverlapTrimChoice | null = null;

  for (let rA = 0; rA < boxesA.length; rA++) {
    for (let rB = 0; rB < boxesB.length; rB++) {
      if (measureRectSetBoundaryContact([boxesA[rA]!], [boxesB[rB]!]).interiorOverlapArea === 0) {
        continue;
      }

      const trimA = pickBestTrimForRect({
        rects: boxesA,
        rectIdx: rA,
        blocker: boxesB[rB]!,
        edge: edgeA,
        minDim: ctx.minDim,
        poiById: ctx.poiById,
        harborPoi: ctx.harborPoi
      });
      if (trimA && (!bestChoice || trimA.areaLoss < bestChoice.areaLoss)) {
        bestChoice = { targetIdx: idxA, nextRects: trimA.nextRects, areaLoss: trimA.areaLoss };
      }

      const trimB = pickBestTrimForRect({
        rects: boxesB,
        rectIdx: rB,
        blocker: boxesA[rA]!,
        edge: edgeB,
        minDim: ctx.minDim,
        poiById: ctx.poiById,
        harborPoi: ctx.harborPoi
      });
      if (trimB && (!bestChoice || trimB.areaLoss < bestChoice.areaLoss)) {
        bestChoice = { targetIdx: idxB, nextRects: trimB.nextRects, areaLoss: trimB.areaLoss };
      }
    }
  }

  return bestChoice;
}

/**
 * Eliminates corner and interior overlaps between distinct routes and between routes and
 * settlements/cave massifs by trimming the smallest non-essential overhanging strip while
 * preserving min dimensions, internal polygon connectivity, and 0-gap endpoint flush contacts.
 */
export function eliminateMosaicBoxOverlaps(
  edges: readonly RouteEdge[],
  pois: readonly POINode[],
  minDim: number
): readonly RouteEdge[] {
  const ctx: OverlapTrimContext = {
    minDim,
    poiById: new Map<string, POINode>(pois.map((p) => [p.id, p])),
    harborPoi: pois.find((p) => p.hasPort && p.type !== 'port_dock')
  };
  const settlementRects = pois
    .filter((p) => p.type !== 'route_gate' && p.type !== 'port_dock' && p.type !== 'route_junction')
    .flatMap((p) => getPoiMosaicRects(p));

  const mutableBoxes: (readonly ParcelBoxRect[] | undefined)[] = edges.map((e) => e.parcelBoxes);

  for (let pass = 0; pass < MOSAIC_TUNING.maxOverlapRepairPasses; pass++) {
    let changed = false;

    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i]!;
      const boxes = mutableBoxes[i];
      if (edge.isTransitCaveWarp || !boxes || boxes.length === 0) continue;

      const res = trimEdgeAgainstBlockers(boxes, edge, settlementRects, ctx);
      if (res.changed) {
        mutableBoxes[i] = res.boxes;
        changed = true;
      }
    }

    for (let i = 0; i < edges.length; i++) {
      const edgeA = edges[i]!;
      if (edgeA.isTransitCaveWarp || !mutableBoxes[i]?.length) continue;

      for (let j = i + 1; j < edges.length; j++) {
        const edgeB = edges[j]!;
        if (edgeB.isTransitCaveWarp || !mutableBoxes[j]?.length) continue;

        const boxesA = mutableBoxes[i]!;
        const boxesB = mutableBoxes[j]!;
        if (measureRectSetBoundaryContact(boxesA, boxesB).interiorOverlapArea === 0) continue;

        const choice = pickBestPairOverlapTrim({
          idxA: i,
          edgeA,
          boxesA,
          idxB: j,
          edgeB,
          boxesB,
          ctx
        });
        if (choice) {
          mutableBoxes[choice.targetIdx] = choice.nextRects;
          changed = true;
        }
      }
    }

    if (!changed) break;
  }

  return edges.map((edge, idx) => {
    const nextBoxes = mutableBoxes[idx];
    if (!nextBoxes || nextBoxes === edge.parcelBoxes) return edge;
    return { ...edge, parcelBoxes: nextBoxes };
  });
}
