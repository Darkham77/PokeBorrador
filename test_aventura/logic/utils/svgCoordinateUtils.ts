/**
 * test_aventura/logic/utils/svgCoordinateUtils.ts
 *
 * SVG SCREEN-TO-VIEWBOX COORDINATE TRANSFORMATION UTILITY
 * Decouples matrix inversion and bounding client rect projections from Vue components.
 */

export interface ViewportRectSnapshot {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface ViewportRectCache {
  readonly measure: () => ViewportRectSnapshot | null;
  readonly setObservedSize: (width: number, height: number) => void;
  readonly get: () => ViewportRectSnapshot | null;
  readonly clear: () => void;
}

/**
 * Caches an element's client bounding rect to eliminate forced synchronous layouts
 * on high-frequency `pointermove` and `wheel` handlers.
 */
export function createViewportRectCache(
  getElement: () => HTMLElement | null,
  onMeasured?: (width: number, height: number) => void
): ViewportRectCache {
  let cached: ViewportRectSnapshot | null = null;

  const measure = (): ViewportRectSnapshot | null => {
    const rect = getElement()?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return cached;
    cached = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    onMeasured?.(Math.round(rect.width), Math.round(rect.height));
    return cached;
  };

  const setObservedSize = (width: number, height: number): void => {
    if (width <= 0 || height <= 0) return;
    cached = {
      left: cached?.left ?? 0,
      top: cached?.top ?? 0,
      width,
      height
    };
    onMeasured?.(Math.round(width), Math.round(height));
  };

  return {
    measure,
    setObservedSize,
    get: (): ViewportRectSnapshot | null =>
      cached && cached.width > 0 && cached.height > 0 ? cached : measure(),
    clear: (): void => {
      cached = null;
    }
  };
}

export interface SvgCoordinateBounds {
  readonly width: number;
  readonly height: number;
}

/**
 * Transforms screen client coordinates into SVG viewBox pixel coordinates.
 */
export function screenToSvgCoords(
  e: PointerEvent,
  svg: SVGSVGElement | null,
  bounds: SvgCoordinateBounds
): { x: number; y: number } {
  if (!svg) return { x: 0, y: 0 };
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const ctm = svg.getScreenCTM();
  if (ctm) {
    const inverted = pt.matrixTransform(ctm.inverse());
    return {
      x: Math.max(0, Math.min(bounds.width, inverted.x)),
      y: Math.max(0, Math.min(bounds.height, inverted.y))
    };
  }
  const rect = svg.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(bounds.width, ((e.clientX - rect.left) / rect.width) * bounds.width)),
    y: Math.max(0, Math.min(bounds.height, ((e.clientY - rect.top) / rect.height) * bounds.height))
  };
}

const DEFAULT_PAN_EDGE_MARGIN_PX = 80;
const MAX_EDGE_MARGIN_VIEWPORT_RATIO = 0.15;

export interface ViewportCameraBounds {
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly edgeMarginPx?: number;
}

export interface SvgViewportCameraState {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

export interface AnchoredViewportZoomParams extends ViewportCameraBounds {
  readonly currentZoom: number;
  readonly targetZoom: number;
  readonly currentPanX: number;
  readonly currentPanY: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly minZoom: number;
  readonly maxZoom: number;
}

function clampAxisPan(
  rawPan: number,
  viewportSpan: number,
  scaledWorldSpan: number,
  maxEdgeMarginPx: number
): number {
  if (viewportSpan <= 0 || scaledWorldSpan <= 0) {
    return rawPan;
  }
  if (scaledWorldSpan <= viewportSpan) {
    return (viewportSpan - scaledWorldSpan) / 2;
  }
  const margin = Math.min(
    maxEdgeMarginPx,
    Math.floor(viewportSpan * MAX_EDGE_MARGIN_VIEWPORT_RATIO)
  );
  const minPan = viewportSpan - scaledWorldSpan - margin;
  const maxPan = margin;
  return Math.max(minPan, Math.min(maxPan, rawPan));
}

/**
 * Clamps viewport pan offsets so the scaled world map stays visible in frame
 * (centering automatically along any axis where the full map fits inside the viewport).
 */
export function clampViewportPan(
  panX: number,
  panY: number,
  zoom: number,
  bounds: ViewportCameraBounds
): { readonly panX: number; readonly panY: number } {
  const edgeMargin = bounds.edgeMarginPx ?? DEFAULT_PAN_EDGE_MARGIN_PX;
  return {
    panX: clampAxisPan(panX, bounds.viewportWidth, bounds.worldWidth * zoom, edgeMargin),
    panY: clampAxisPan(panY, bounds.viewportHeight, bounds.worldHeight * zoom, edgeMargin)
  };
}

/**
 * Computes an anchored zoom transition keeping the world coordinate currently under
 * `(anchorX, anchorY)` stationary on screen while clamping pan inside map bounds.
 */
export function computeAnchoredViewportZoom(
  params: AnchoredViewportZoomParams
): SvgViewportCameraState {
  const nextZoom = Math.max(params.minZoom, Math.min(params.maxZoom, params.targetZoom));
  const safeCurrentZoom = params.currentZoom > 0 ? params.currentZoom : nextZoom;
  const scaleRatio = nextZoom / safeCurrentZoom;

  const rawPanX = params.anchorX - (params.anchorX - params.currentPanX) * scaleRatio;
  const rawPanY = params.anchorY - (params.anchorY - params.currentPanY) * scaleRatio;
  const clamped = clampViewportPan(rawPanX, rawPanY, nextZoom, params);

  return {
    zoom: nextZoom,
    panX: clamped.panX,
    panY: clamped.panY
  };
}
