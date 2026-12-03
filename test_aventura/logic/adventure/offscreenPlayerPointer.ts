/**
 * test_aventura/logic/adventure/offscreenPlayerPointer.ts
 *
 * PURE RAY-BOX INTERSECTION FOR THE OFF-SCREEN PLAYER POINTER INDICATOR
 *
 * Determines whether Red's live screen position lies outside the visible map viewport.
 * When off-screen, intersects the ray from the viewport center toward Red with the
 * padded viewport box and returns the clamped screen coordinates plus rotation angle
 * in degrees (`Math.atan2(dy, dx) * (180 / Math.PI)`).
 */

import type { HudViewportBounds } from './hudOrbitPosition.ts';

export interface OffscreenPointerState {
  readonly visible: boolean;
  readonly screenX: number;
  readonly screenY: number;
  readonly angleDeg: number;
}

const HIDDEN_POINTER_STATE: OffscreenPointerState = {
  visible: false,
  screenX: 0,
  screenY: 0,
  angleDeg: 0
};

const RAD_TO_DEG = 180 / Math.PI;
const DEFAULT_POINTER_MARGIN_PX = 28;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Computes the off-screen directional pointer state for Red's current screen coordinates.
 * Returns `visible: false` while Red is within the visible viewport rectangle.
 */
export function computeOffscreenPlayerPointer(
  playerScreenX: number,
  playerScreenY: number,
  viewport: HudViewportBounds | null,
  marginPx = DEFAULT_POINTER_MARGIN_PX
): OffscreenPointerState {
  if (
    !viewport ||
    viewport.width <= 0 ||
    viewport.height <= 0 ||
    !Number.isFinite(playerScreenX) ||
    !Number.isFinite(playerScreenY)
  ) {
    return HIDDEN_POINTER_STATE;
  }

  const vLeft = viewport.left;
  const vTop = viewport.top;
  const vRight = vLeft + viewport.width;
  const vBottom = vTop + viewport.height;

  const isInsideViewport =
    playerScreenX >= vLeft &&
    playerScreenX <= vRight &&
    playerScreenY >= vTop &&
    playerScreenY <= vBottom;

  if (isInsideViewport) {
    return HIDDEN_POINTER_STATE;
  }

  const cx = vLeft + viewport.width / 2;
  const cy = vTop + viewport.height / 2;
  const dx = playerScreenX - cx;
  const dy = playerScreenY - cy;

  if (dx === 0 && dy === 0) {
    return HIDDEN_POINTER_STATE;
  }

  const safeMarginX = clamp(marginPx, 0, viewport.width / 2);
  const safeMarginY = clamp(marginPx, 0, viewport.height / 2);
  const halfW = viewport.width / 2 - safeMarginX;
  const halfH = viewport.height / 2 - safeMarginY;

  const tx = dx === 0 ? Infinity : halfW / Math.abs(dx);
  const ty = dy === 0 ? Infinity : halfH / Math.abs(dy);
  const t = Math.min(tx, ty);

  const minX = vLeft + safeMarginX;
  const maxX = vRight - safeMarginX;
  const minY = vTop + safeMarginY;
  const maxY = vBottom - safeMarginY;

  const screenX = clamp(cx + dx * t, minX, maxX);
  const screenY = clamp(cy + dy * t, minY, maxY);
  const angleDeg = Math.atan2(dy, dx) * RAD_TO_DEG;

  return {
    visible: true,
    screenX,
    screenY,
    angleDeg
  };
}
