import { describe, expect, it } from 'vite-plus/test';

import {
  findKantoGridPath,
  KANTO_TILE_CODE,
  type DecodedKantoNavGrid
} from '@/logic/adventure/kantoNavPathfinder';
import {
  resolveFacingFromDelta,
  resolveTrainerSpriteStyle
} from '@/logic/adventure/kantoSpriteAnimator';
import { computeOffscreenPlayerPointer } from '@/logic/adventure/offscreenPlayerPointer';

describe('Croquis runtime engines (A* pathfinding, sprite animator, offscreen pointer)', () => {
  it('routes around solid obstacles instead of walking straight through them', () => {
    const w = 5;
    const h = 5;
    const cells = new Uint8Array(w * h).fill(KANTO_TILE_CODE.WALKABLE);
    // Vertical solid wall in the middle leaving a gap at y = 4
    for (let y = 0; y < 4; y++) {
      cells[y * w + 2] = KANTO_TILE_CODE.SOLID;
    }
    const grid: DecodedKantoNavGrid = { width: w, height: h, cells };

    const path = findKantoGridPath(grid, { x: 0, y: 0 }, { x: 4, y: 0 }, false);
    expect(path).not.toBeNull();
    expect(path!.some((p) => p.y === 4)).toBe(true);
    expect(path!.every((p) => cells[p.y * w + p.x] !== KANTO_TILE_CODE.SOLID)).toBe(true);
  });

  it('blocks water tiles without Surf and allows them with Surf', () => {
    const w = 5;
    const h = 3;
    const cells = new Uint8Array(w * h).fill(KANTO_TILE_CODE.WALKABLE);
    for (let y = 0; y < h; y++) {
      cells[y * w + 2] = KANTO_TILE_CODE.WATER;
    }
    const grid: DecodedKantoNavGrid = { width: w, height: h, cells };

    expect(findKantoGridPath(grid, { x: 0, y: 1 }, { x: 4, y: 1 }, false)).toBeNull();
    const surfPath = findKantoGridPath(grid, { x: 0, y: 1 }, { x: 4, y: 1 }, true);
    expect(surfPath).not.toBeNull();
  });

  it('resolves exact walk (48x48), bike (64x64), surf (64x64), and fly sprite styles', () => {
    expect(resolveFacingFromDelta(0, -1)).toBe('up');
    expect(resolveFacingFromDelta(1, 0)).toBe('right');

    const walk = resolveTrainerSpriteStyle('trainers/entrenador_h', 'walk', 'down', 0, true);
    expect(walk.width).toBe('48px');
    expect(walk.backgroundImage).toContain('/walk.webp');

    const bike = resolveTrainerSpriteStyle('trainers/entrenador_h', 'bike', 'right', 2, true);
    expect(bike.width).toBe('64px');
    expect(bike.backgroundImage).toContain('/bike.webp');

    const surf = resolveTrainerSpriteStyle('trainers/entrenador_h', 'surf', 'left', 1, false);
    expect(surf.width).toBe('64px');
    expect(surf.backgroundImage).toContain('/surf.webp');

    const fly = resolveTrainerSpriteStyle('trainers/entrenador_h', 'fly', 'up', 1, true);
    expect(fly.backgroundImage).toContain('/surf.webp');
    expect(fly.transform).toContain('scale');
  });

  it('hides offscreen pointer when player is inside viewport and shows it when panned out', () => {
    expect(computeOffscreenPlayerPointer(200, 150, 800, 600).visible).toBe(false);
    const out = computeOffscreenPlayerPointer(1200, 300, 800, 600);
    expect(out.visible).toBe(true);
    expect(out.screenX).toBeGreaterThan(700);
    expect(out.angleDeg).toBeCloseTo(0, 1);
  });
});
