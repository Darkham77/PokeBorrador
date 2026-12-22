export interface OffscreenPointerResult {
  readonly visible: boolean;
  readonly screenX: number;
  readonly screenY: number;
  readonly angleDeg: number;
}

const RAD_TO_DEG = 180 / Math.PI;
const EDGE_MARGIN_PX = 28;

export function computeOffscreenPlayerPointer(
  playerScreenX: number,
  playerScreenY: number,
  vpWidth: number,
  vpHeight: number
): OffscreenPointerResult {
  if (vpWidth <= 0 || vpHeight <= 0) {
    return { visible: false, screenX: 0, screenY: 0, angleDeg: 0 };
  }

  if (
    playerScreenX >= 0 &&
    playerScreenX <= vpWidth &&
    playerScreenY >= 0 &&
    playerScreenY <= vpHeight
  ) {
    return { visible: false, screenX: 0, screenY: 0, angleDeg: 0 };
  }

  const cx = vpWidth / 2;
  const cy = vpHeight / 2;
  const dx = playerScreenX - cx;
  const dy = playerScreenY - cy;
  const halfW = Math.max(20, cx - EDGE_MARGIN_PX);
  const halfH = Math.max(20, cy - EDGE_MARGIN_PX);

  const tx = dx !== 0 ? halfW / Math.abs(dx) : Infinity;
  const ty = dy !== 0 ? halfH / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);

  return {
    visible: true,
    screenX: cx + dx * t,
    screenY: cy + dy * t,
    angleDeg: Math.atan2(dy, dx) * RAD_TO_DEG
  };
}
