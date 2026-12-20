/**
 * test_aventura/logic/map/parcelRngUtils.ts
 *
 * SHARED DETERMINISTIC RNG & EVEN-GRID GEOMETRY UTILITIES FOR PARCEL-FIRST MODULES
 *
 * Single source of truth eliminating duplicated pickFrom/snapEven/sectorKey/shuffle helpers
 * across parcelCityComposer, parcelRegionLayouts, parcelFreeLayoutFeatures, and parcelFreeLayout256.
 */

export function snapEven(value: number): number {
  return Math.floor(value / 2) * 2;
}

export function sectorKey(col: number, row: number): string {
  return `${col}_${row}`;
}

export function pickFrom<T>(items: readonly T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length) % items.length]!;
}

export function shuffleDeterministic<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

export interface GridWaypoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Walks every orthogonal 1-tile step along a waypoint polyline, invoking `visitor(cx, cy)`.
 * Return `false` from `visitor` to stop early.
 */
export function forEachOrthogonalWaypointStep(
  waypoints: readonly GridWaypoint[],
  visitor: (cx: number, cy: number) => boolean | void
): boolean {
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]!;
    const b = waypoints[i + 1]!;
    const dx = Math.sign(b.x - a.x);
    const dy = Math.sign(b.y - a.y);
    let cx = a.x;
    let cy = a.y;
    const steps = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    for (let s = 0; s <= steps; s++) {
      if (visitor(cx, cy) === false) return false;
      if (cx !== b.x) cx += dx;
      else if (cy !== b.y) cy += dy;
    }
  }
  return true;
}
