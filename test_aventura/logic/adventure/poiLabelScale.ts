/**
 * test_aventura/logic/adventure/poiLabelScale.ts
 *
 * PURE ZOOM COUNTER-SCALING & CAVE-BEACON PREDICATES FOR ADVENTURE OVERLAYS
 *
 * Keeps POI and route labels clearly legible from detail zoom (1.0+) all the way out
 * to full-continent fit zoom (~0.03-0.08), and identifies cave/mountain nodes where
 * Red's circular beacon badge must always remain visible.
 */

import type { AdventureWorldNode } from '../../types/adventure/continentAdventureTypes.ts';

const MIN_POI_LABEL_ZOOM_SCALE = 1;
const MAX_POI_LABEL_ZOOM_SCALE = 60;
const CONTINENT_TARGET_SCREEN_SCALE = 0.9;
const DETAIL_TARGET_SCREEN_SCALE = 1.0;
const SCREEN_SCALE_RAMP_START_ZOOM = 0.25;
const SCREEN_SCALE_RAMP_END_ZOOM = 1.0;

export type CaveNodeSubject = Pick<AdventureWorldNode, 'isUnifiedCaveMassif' | 'role' | 'type'>;

/**
 * Computes the CSS counter-scale multiplier (`--poi-label-zoom-scale`) applied to
 * world-space POI labels so cities, dungeons, and routes stay legible when zoomed out.
 *
 * Effective rendered screen scale (`zoom * result`) stays smoothly between `0.9`
 * (continental/regional overview) and `1.0` (detail zoom).
 */
export function computePoiLabelZoomScale(zoom: number, minZoom?: number): number {
  if (!Number.isFinite(zoom) || zoom <= 0) {
    return MIN_POI_LABEL_ZOOM_SCALE;
  }

  const floorZoom = minZoom !== undefined && Number.isFinite(minZoom) && minZoom > 0 ? minZoom : 0;
  const safeZoom = Math.max(zoom, floorZoom);

  if (safeZoom >= SCREEN_SCALE_RAMP_END_ZOOM) {
    return MIN_POI_LABEL_ZOOM_SCALE;
  }

  const rampSpan = SCREEN_SCALE_RAMP_END_ZOOM - SCREEN_SCALE_RAMP_START_ZOOM;
  const rampT = Math.min(Math.max((safeZoom - SCREEN_SCALE_RAMP_START_ZOOM) / rampSpan, 0), 1);
  const targetScreenScale =
    CONTINENT_TARGET_SCREEN_SCALE +
    (DETAIL_TARGET_SCREEN_SCALE - CONTINENT_TARGET_SCREEN_SCALE) * rampT;

  const rawScale = targetScreenScale / safeZoom;
  return Math.min(Math.max(rawScale, MIN_POI_LABEL_ZOOM_SCALE), MAX_POI_LABEL_ZOOM_SCALE);
}

/**
 * Returns true when Red is positioned inside a mountain or cave node
 * (unified cave massif or single-portal cave entrance).
 */
export function isCaveOrMountainNode(node: CaveNodeSubject | null | undefined): boolean {
  if (!node) return false;
  return Boolean(node.isUnifiedCaveMassif || node.role === 'cave' || node.type === 'cave_entrance');
}
