/**
 * src/logic/utils/gridBfsUtils.ts
 *
 * 2D Grid Multi-Source BFS Distance Field Helper.
 * Computes 4-cardinal step distances across discrete map grids.
 */

export interface GridBfsQueueItem {
  readonly x: number;
  readonly y: number;
  readonly d: number;
}

export function seedGridDistanceField(
  width: number,
  height: number,
  isSeed: (x: number, y: number) => boolean,
  onSeed?: (x: number, y: number) => void
): { readonly dist: number[][]; readonly queue: GridBfsQueueItem[] } {
  const dist: number[][] = Array.from({ length: height }, () =>
    Array<number>(width).fill(Infinity)
  );
  const queue: GridBfsQueueItem[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isSeed(x, y)) {
        dist[y]![x] = 0;
        queue.push({ x, y, d: 0 });
        if (onSeed) onSeed(x, y);
      }
    }
  }
  return { dist, queue };
}

export function computeGridDistanceField(
  queue: GridBfsQueueItem[],
  dist: number[][],
  width: number,
  height: number,
  maxDistance = Infinity,
  isBlocked?: (x: number, y: number) => boolean
): void {
  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++]!;
    if (curr.d >= maxDistance) continue;

    for (const [dx, dy] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0]
    ]) {
      const nx = curr.x + dx!;
      const ny = curr.y + dy!;
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
        if (isBlocked && isBlocked(nx, ny)) continue;
        if (dist[ny]![nx]! > curr.d + 1) {
          dist[ny]![nx] = curr.d + 1;
          queue.push({ x: nx, y: ny, d: curr.d + 1 });
        }
      }
    }
  }
}

export interface GridPoint {
  readonly x: number;
  readonly y: number;
}

export function floodFillGrid(
  queue: GridPoint[],
  visited: boolean[][],
  width: number,
  height: number,
  canVisit: (x: number, y: number) => boolean,
  onVisit?: (pt: GridPoint) => void
): void {
  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++]!;
    if (onVisit) onVisit(curr);

    for (const [dx, dy] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0]
    ]) {
      const nx = curr.x + dx!;
      const ny = curr.y + dy!;
      if (
        nx >= 0 &&
        nx < width &&
        ny >= 0 &&
        ny < height &&
        !visited[ny]![nx] &&
        canVisit(nx, ny)
      ) {
        visited[ny]![nx] = true;
        queue.push({ x: nx, y: ny });
      }
    }
  }
}

/**
 * Checks whether placing a point at `(x, y)` extends an unbroken horizontal or vertical
 * cardinal run strictly beyond `maxRun` cells inside `occupiedKeys` (`"${x}_${y}"` format).
 */
export function wouldExceedStraightCardinalRun(
  occupiedKeys: ReadonlySet<string>,
  x: number,
  y: number,
  maxRun: number
): boolean {
  let horizRun = 1;
  for (let d = 1; d <= maxRun; d++) {
    if (occupiedKeys.has(`${x - d}_${y}`)) horizRun++;
    else break;
  }
  for (let d = 1; d <= maxRun; d++) {
    if (occupiedKeys.has(`${x + d}_${y}`)) horizRun++;
    else break;
  }
  if (horizRun > maxRun) return true;

  let vertRun = 1;
  for (let d = 1; d <= maxRun; d++) {
    if (occupiedKeys.has(`${x}_${y - d}`)) vertRun++;
    else break;
  }
  for (let d = 1; d <= maxRun; d++) {
    if (occupiedKeys.has(`${x}_${y + d}`)) vertRun++;
    else break;
  }
  return vertRun > maxRun;
}
