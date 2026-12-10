/**
 * test_aventura/logic/adventure/hudOrbitPosition.ts
 *
 * PURE ORBIT POSITIONING & SAFE VIEWPORT CLAMPING FOR POKÉDEX TACTILE PLATES
 *
 * Computes tight cardinal orbit positions (N, S, W, E) around Red's live screen
 * coordinates, keeping all 4 directional button groups close to Red while safely
 * clamped inside the visible canvas area (below the top header and above the
 * live measured `#adventure-location-hud` bottom dock). Automatically scales down
 * into `'compact'` or `'xs'` tiers on very small or vertically cramped screens.
 */

import type { AdventureCardinalDirection } from '../../types/adventure/continentAdventureTypes.ts';

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface HudCameraState {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
  readonly viewportLeft: number;
  readonly viewportTop: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

export interface HudViewportBounds {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface OrbitGroupPosition {
  readonly left: number;
  readonly top: number;
  readonly transform: string;
}

const ORBIT_SIZE_TIERS = ['normal', 'compact', 'xs'] as const;
export type OrbitSizeTier = (typeof ORBIT_SIZE_TIERS)[number];

export type OrbitPositionsByDirection = Record<AdventureCardinalDirection, OrbitGroupPosition>;

export interface OrbitLayoutResult extends OrbitPositionsByDirection {
  readonly sizeTier: OrbitSizeTier;
}

export interface DirectionalOrbitParams {
  readonly playerScreenPos: ScreenPoint | null;
  readonly viewportBounds: HudViewportBounds | null;
  readonly buttonCounts?: Partial<Record<AdventureCardinalDirection, number>>;
  /** Measured bottom dock reserved height in pixels (viewportBottom - dockTop). */
  readonly dockHeightPx?: number | null;
  /** Exact measured viewport-client Y coordinate of the top edge of `#adventure-location-hud`. */
  readonly dockTopPx?: number | null;
  /** Live rendered half-width of Red's sprite in screen px (zoom-scaled). */
  readonly spriteHalfWidthPx?: number | null;
  /** Live rendered half-height of Red's sprite in screen px (zoom-scaled). */
  readonly spriteHalfHeightPx?: number | null;
}

export interface PlayerSpriteScreenMetrics {
  readonly center: ScreenPoint;
  readonly halfWidthPx: number;
  readonly halfHeightPx: number;
}

/**
 * SSoT zoom floor below which directional orbit travel buttons hide automatically
 * and reappear seamlessly when zooming back in.
 */
export const ORBIT_BUTTONS_MIN_ZOOM = 0.55;
const PLAYER_TOKEN_WRAP_HEIGHT_PX = 48;
const PLAYER_TOKEN_ANCHOR_Y_RATIO = 0.65;

const ORBIT_SPRITE_BREATHING_GAP_Y_BY_TIER: Readonly<Record<OrbitSizeTier, number>> = {
  normal: 20,
  compact: 14,
  xs: 10
};

const ORBIT_SPRITE_BREATHING_GAP_X_BY_TIER: Readonly<Record<OrbitSizeTier, number>> = {
  normal: 24,
  compact: 16,
  xs: 12
};

interface OrbitTierMetrics {
  readonly offsetY: number;
  readonly offsetX: number;
  readonly plateW: number;
  readonly plateH: number;
  readonly stackGap: number;
  readonly horizontalMargin: number;
  readonly topMargin: number;
}

const DEFAULT_VIEWPORT_LEFT_PX = 0;
const DEFAULT_VIEWPORT_TOP_PX = 70;
const DEFAULT_VIEWPORT_WIDTH_PX = 1280;
const DEFAULT_VIEWPORT_HEIGHT_PX = 720;

const MOBILE_ORBIT_BREAKPOINT_PX = 640;
const COMPACT_WIDTH_BREAKPOINT_PX = 390;
const XS_WIDTH_BREAKPOINT_PX = 340;
const COMPACT_HEIGHT_BREAKPOINT_PX = 240;
const XS_HEIGHT_BREAKPOINT_PX = 190;
const TIGHT_CLEARANCE_COMPACT_PX = 72;
const TIGHT_CLEARANCE_XS_PX = 52;
const TIGHT_CLEARANCE_MAX_HEIGHT_COMPACT_PX = 300;
const TIGHT_CLEARANCE_MAX_HEIGHT_XS_PX = 220;

const DOCK_CLEARANCE_GAP_PX = 10;
const BOTTOM_DOCK_RESERVE_DESKTOP_PX = 116;
const BOTTOM_DOCK_RESERVE_MOBILE_PX = 152;

const DESKTOP_NORMAL_METRICS: OrbitTierMetrics = {
  offsetY: 60,
  offsetX: 66,
  plateW: 148,
  plateH: 40,
  stackGap: 6,
  horizontalMargin: 12,
  topMargin: 14
};

const MOBILE_NORMAL_METRICS: OrbitTierMetrics = {
  offsetY: 56,
  offsetX: 60,
  plateW: 124,
  plateH: 44,
  stackGap: 6,
  horizontalMargin: 12,
  topMargin: 14
};

const TIER_METRICS: Record<Exclude<OrbitSizeTier, 'normal'>, OrbitTierMetrics> = {
  compact: {
    offsetY: 42,
    offsetX: 46,
    plateW: 106,
    plateH: 34,
    stackGap: 5,
    horizontalMargin: 8,
    topMargin: 10
  },
  xs: {
    offsetY: 34,
    offsetX: 38,
    plateW: 92,
    plateH: 28,
    stackGap: 4,
    horizontalMargin: 8,
    topMargin: 8
  }
};

const TRANSFORM_BY_DIRECTION: Record<AdventureCardinalDirection, string> = {
  N: 'translate3d(-50%, -100%, 0)',
  S: 'translate3d(-50%, 0, 0)',
  W: 'translate3d(-100%, -50%, 0)',
  E: 'translate3d(0, -50%, 0)'
};

function clampValue(value: number, min: number, max: number): number {
  if (min > max) return Math.round((min + max) / 2);
  return Math.round(Math.min(Math.max(value, min), max));
}

function resolveEffectiveBounds(viewportBounds: HudViewportBounds | null): HudViewportBounds {
  if (
    viewportBounds &&
    Number.isFinite(viewportBounds.width) &&
    Number.isFinite(viewportBounds.height) &&
    viewportBounds.width > 0 &&
    viewportBounds.height > 0
  ) {
    return viewportBounds;
  }
  return {
    left: DEFAULT_VIEWPORT_LEFT_PX,
    top: DEFAULT_VIEWPORT_TOP_PX,
    width: DEFAULT_VIEWPORT_WIDTH_PX,
    height: DEFAULT_VIEWPORT_HEIGHT_PX
  };
}

function resolveSafeBottom(
  bounds: HudViewportBounds,
  isMobile: boolean,
  dockHeightPx: number | null | undefined,
  dockTopPx: number | null | undefined
): number {
  const viewportBottom = bounds.top + bounds.height;
  if (typeof dockTopPx === 'number' && Number.isFinite(dockTopPx) && dockTopPx > 0) {
    return Math.min(viewportBottom - DOCK_CLEARANCE_GAP_PX, dockTopPx - DOCK_CLEARANCE_GAP_PX);
  }
  if (typeof dockHeightPx === 'number' && Number.isFinite(dockHeightPx) && dockHeightPx >= 0) {
    return viewportBottom - dockHeightPx - DOCK_CLEARANCE_GAP_PX;
  }
  const fallbackReserve = isMobile ? BOTTOM_DOCK_RESERVE_MOBILE_PX : BOTTOM_DOCK_RESERVE_DESKTOP_PX;
  return viewportBottom - fallbackReserve;
}

function resolveOrbitSizeTier(
  viewportWidth: number,
  availableHeight: number,
  clearanceBelowRed: number | null
): OrbitSizeTier {
  if (viewportWidth < XS_WIDTH_BREAKPOINT_PX || availableHeight < XS_HEIGHT_BREAKPOINT_PX) {
    return 'xs';
  }
  if (
    clearanceBelowRed !== null &&
    clearanceBelowRed < TIGHT_CLEARANCE_XS_PX &&
    availableHeight < TIGHT_CLEARANCE_MAX_HEIGHT_XS_PX
  ) {
    return 'xs';
  }
  if (
    viewportWidth < COMPACT_WIDTH_BREAKPOINT_PX ||
    availableHeight < COMPACT_HEIGHT_BREAKPOINT_PX
  ) {
    return 'compact';
  }
  if (
    clearanceBelowRed !== null &&
    clearanceBelowRed < TIGHT_CLEARANCE_COMPACT_PX &&
    availableHeight < TIGHT_CLEARANCE_MAX_HEIGHT_COMPACT_PX
  ) {
    return 'compact';
  }
  return 'normal';
}

function resolveTierMetrics(sizeTier: OrbitSizeTier, isMobile: boolean): OrbitTierMetrics {
  if (sizeTier === 'normal') {
    return isMobile ? MOBILE_NORMAL_METRICS : DESKTOP_NORMAL_METRICS;
  }
  return TIER_METRICS[sizeTier];
}

function computeVerticalStackHeight(
  count: number | undefined,
  plateHeight: number,
  stackGap: number
): number {
  const safeCount = Math.max(1, count ?? 1);
  return safeCount * plateHeight + (safeCount - 1) * stackGap;
}

function computeHorizontalGroupHeight(
  count: number | undefined,
  plateWidth: number,
  plateHeight: number,
  stackGap: number,
  safeWidth: number
): number {
  const safeCount = Math.max(1, count ?? 1);
  if (safeCount === 1) return plateHeight;
  const maxPerRow = Math.max(1, Math.floor((safeWidth + stackGap) / (plateWidth + stackGap)));
  const rows = Math.ceil(safeCount / maxPerRow);
  return rows * plateHeight + (rows - 1) * stackGap;
}

function hasDirectionButtons(
  buttonCounts: Partial<Record<AdventureCardinalDirection, number>> | undefined,
  direction: AdventureCardinalDirection
): boolean {
  if (!buttonCounts) return true;
  return (buttonCounts[direction] ?? 0) > 0;
}

/**
 * Projects Red's world pixel position into viewport-client screen coordinates
 * using the live camera (`panX`, `panY`, `zoom`) and canvas container offset.
 */
export function projectWorldToScreen(
  worldX: number,
  worldY: number,
  camera: HudCameraState | null
): ScreenPoint | null {
  if (
    !camera ||
    !Number.isFinite(worldX) ||
    !Number.isFinite(worldY) ||
    !Number.isFinite(camera.zoom) ||
    camera.zoom <= 0 ||
    camera.viewportWidth <= 0 ||
    camera.viewportHeight <= 0
  ) {
    return null;
  }

  const x = camera.viewportLeft + worldX * camera.zoom + camera.panX;
  const y = camera.viewportTop + worldY * camera.zoom + camera.panY;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

  return { x, y };
}

/**
 * Returns true when the camera zoom is close enough to show cardinal orbit travel buttons.
 * Hides buttons automatically when zoomed out past `ORBIT_BUTTONS_MIN_ZOOM`.
 */
export function shouldShowOrbitTravelButtons(zoom: number | null | undefined): boolean {
  if (typeof zoom !== 'number' || !Number.isFinite(zoom)) return true;
  return zoom >= ORBIT_BUTTONS_MIN_ZOOM;
}

/**
 * Projects Red's true visual center and rendered screen half-extents, accounting for
 * `#player-token`'s `-65%` vertical anchor on the 48px wrapper and the active sprite
 * cell height (`48px` walk vs `64px` bike/surf/fly) scaled by `zoom * playerBeaconScale`.
 */
export function projectPlayerVisualCenterToScreen(
  worldX: number,
  worldY: number,
  camera: HudCameraState | null,
  spriteCellWidthPx = PLAYER_TOKEN_WRAP_HEIGHT_PX,
  spriteCellHeightPx = PLAYER_TOKEN_WRAP_HEIGHT_PX,
  playerBeaconScale = 1
): PlayerSpriteScreenMetrics | null {
  const anchor = projectWorldToScreen(worldX, worldY, camera);
  if (!anchor || !camera) return null;

  const safeBeaconScale =
    Number.isFinite(playerBeaconScale) && playerBeaconScale > 0 ? playerBeaconScale : 1;
  const safeCellW =
    Number.isFinite(spriteCellWidthPx) && spriteCellWidthPx > 0
      ? spriteCellWidthPx
      : PLAYER_TOKEN_WRAP_HEIGHT_PX;
  const safeCellH =
    Number.isFinite(spriteCellHeightPx) && spriteCellHeightPx > 0
      ? spriteCellHeightPx
      : PLAYER_TOKEN_WRAP_HEIGHT_PX;

  const effectiveScale = camera.zoom * safeBeaconScale;
  const bottomOffsetWorldY = (1 - PLAYER_TOKEN_ANCHOR_Y_RATIO) * PLAYER_TOKEN_WRAP_HEIGHT_PX;
  const visualCenterOffsetWorldY = bottomOffsetWorldY - safeCellH / 2;

  return {
    center: {
      x: anchor.x,
      y: anchor.y + visualCenterOffsetWorldY * effectiveScale
    },
    halfWidthPx: (safeCellW / 2) * effectiveScale,
    halfHeightPx: (safeCellH / 2) * effectiveScale
  };
}

/**
 * Computes tightly-orbited, viewport-clamped anchor positions for all 4
 * cardinal directional groups (`N`, `S`, `W`, `E`) around Red, together with
 * the adaptive `sizeTier` (`'normal' | 'compact' | 'xs'`).
 * Falls back gracefully to the safe canvas center when `playerScreenPos` is null.
 */
export function computeDirectionalOrbitPositions(
  params: DirectionalOrbitParams
): OrbitLayoutResult {
  const bounds = resolveEffectiveBounds(params.viewportBounds);
  const isMobile = bounds.width < MOBILE_ORBIT_BREAKPOINT_PX;
  const safeBottom = resolveSafeBottom(bounds, isMobile, params.dockHeightPx, params.dockTopPx);
  const prelimAvailableHeight = Math.max(
    0,
    safeBottom - (bounds.top + DESKTOP_NORMAL_METRICS.topMargin)
  );

  const hasValidAnchor =
    params.playerScreenPos !== null &&
    Number.isFinite(params.playerScreenPos.x) &&
    Number.isFinite(params.playerScreenPos.y);

  const rawAnchorX = hasValidAnchor ? params.playerScreenPos.x : bounds.left + bounds.width / 2;
  const clearanceBelowRed = hasValidAnchor ? safeBottom - params.playerScreenPos.y : null;

  const sizeTier = resolveOrbitSizeTier(bounds.width, prelimAvailableHeight, clearanceBelowRed);
  const metrics = resolveTierMetrics(sizeTier, isMobile);

  const safeLeft = bounds.left + metrics.horizontalMargin;
  const safeRight = bounds.left + bounds.width - metrics.horizontalMargin;
  const safeTop = bounds.top + metrics.topMargin;
  const safeWidth = Math.max(0, safeRight - safeLeft);
  const safeHeight = Math.max(0, safeBottom - safeTop);

  const rawAnchorY = hasValidAnchor ? params.playerScreenPos.y : (safeTop + safeBottom) / 2;

  const northH = computeHorizontalGroupHeight(
    params.buttonCounts?.N,
    metrics.plateW,
    metrics.plateH,
    metrics.stackGap,
    safeWidth
  );
  const southH = computeHorizontalGroupHeight(
    params.buttonCounts?.S,
    metrics.plateW,
    metrics.plateH,
    metrics.stackGap,
    safeWidth
  );
  const westHalfH =
    computeVerticalStackHeight(params.buttonCounts?.W, metrics.plateH, metrics.stackGap) / 2;
  const eastHalfH =
    computeVerticalStackHeight(params.buttonCounts?.E, metrics.plateH, metrics.stackGap) / 2;

  const breathingGapY = ORBIT_SPRITE_BREATHING_GAP_Y_BY_TIER[sizeTier];
  const breathingGapX = ORBIT_SPRITE_BREATHING_GAP_X_BY_TIER[sizeTier];
  const desiredOffsetY =
    typeof params.spriteHalfHeightPx === 'number' &&
    Number.isFinite(params.spriteHalfHeightPx) &&
    params.spriteHalfHeightPx > 0
      ? Math.max(metrics.offsetY, Math.ceil(params.spriteHalfHeightPx + breathingGapY))
      : metrics.offsetY;
  const desiredOffsetX =
    typeof params.spriteHalfWidthPx === 'number' &&
    Number.isFinite(params.spriteHalfWidthPx) &&
    params.spriteHalfWidthPx > 0
      ? Math.max(metrics.offsetX, Math.ceil(params.spriteHalfWidthPx + breathingGapX))
      : metrics.offsetX;

  const minGapHalf = Math.ceil(metrics.stackGap / 2);
  const maxFitOffsetY = Math.max(minGapHalf, Math.floor((safeHeight - northH - southH) / 2));
  const effectiveOffsetY = Math.min(desiredOffsetY, maxFitOffsetY);

  const maxFitOffsetX = Math.max(minGapHalf, Math.floor((safeWidth - 2 * metrics.plateW) / 2));
  const effectiveOffsetX = Math.min(desiredOffsetX, maxFitOffsetX);

  const hasNorth = hasDirectionButtons(params.buttonCounts, 'N');
  const hasSouth = hasDirectionButtons(params.buttonCounts, 'S');
  const hasWest = hasDirectionButtons(params.buttonCounts, 'W');
  const hasEast = hasDirectionButtons(params.buttonCounts, 'E');

  const minAnchorY = hasNorth ? safeTop + northH + effectiveOffsetY : safeTop;
  const maxAnchorY = hasSouth ? safeBottom - southH - effectiveOffsetY : safeBottom;
  const anchorY = clampValue(rawAnchorY, minAnchorY, maxAnchorY);

  const minAnchorX = hasWest ? safeLeft + metrics.plateW + effectiveOffsetX : safeLeft;
  const maxAnchorX = hasEast ? safeRight - metrics.plateW - effectiveOffsetX : safeRight;
  const anchorX = clampValue(rawAnchorX, minAnchorX, maxAnchorX);

  const halfPlateW = metrics.plateW / 2;

  return {
    sizeTier,
    N: {
      left: clampValue(anchorX, safeLeft + halfPlateW, safeRight - halfPlateW),
      top: clampValue(anchorY - effectiveOffsetY, safeTop + northH, safeBottom),
      transform: TRANSFORM_BY_DIRECTION.N
    },
    S: {
      left: clampValue(anchorX, safeLeft + halfPlateW, safeRight - halfPlateW),
      top: clampValue(anchorY + effectiveOffsetY, safeTop, safeBottom - southH),
      transform: TRANSFORM_BY_DIRECTION.S
    },
    W: {
      left: clampValue(anchorX - effectiveOffsetX, safeLeft + metrics.plateW, safeRight),
      top: clampValue(anchorY, safeTop + westHalfH, safeBottom - westHalfH),
      transform: TRANSFORM_BY_DIRECTION.W
    },
    E: {
      left: clampValue(anchorX + effectiveOffsetX, safeLeft, safeRight - metrics.plateW),
      top: clampValue(anchorY, safeTop + eastHalfH, safeBottom - eastHalfH),
      transform: TRANSFORM_BY_DIRECTION.E
    }
  };
}
