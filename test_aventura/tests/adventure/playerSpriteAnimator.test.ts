/**
 * test_aventura/tests/adventure/playerSpriteAnimator.test.ts
 *
 * Hermetic unit tests for the data-driven player skin catalog and GPU spritesheet animator.
 */

import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vite-plus/test';

import {
  DEFAULT_PLAYER_SKIN_ID,
  isPlayerSkinId,
  PLAYER_SKIN_CATALOG,
  PLAYER_SKIN_IDS,
  PLAYER_SKIN_LIST,
  resolveSafePlayerSkinId
} from '../../data/adventure/playerSkins.ts';
import {
  buildSpritesheetImgStyle,
  listPlayerSkinSheetUrls,
  OVERWORLD_PIXEL_SCALE,
  resolvePlayerIdleFrame,
  resolvePlayerMotionMode,
  resolvePlayerSkinPreviewFrame,
  resolvePlayerSpriteFrame,
  resolvePlayerStepFrame
} from '../../logic/adventure/playerSpriteAnimator.ts';

const TRAINERS_DIR = path.resolve(process.cwd(), 'test_aventura', 'assets', 'sprites', 'trainers');

describe('playerSkins catalog & safety', () => {
  it('registers all 8 playable skins with unique IDs and valid default skin', () => {
    expect(PLAYER_SKIN_IDS).toHaveLength(8);
    expect(PLAYER_SKIN_LIST).toHaveLength(PLAYER_SKIN_IDS.length);
    expect(isPlayerSkinId(DEFAULT_PLAYER_SKIN_ID)).toBe(true);
    expect(PLAYER_SKIN_CATALOG[DEFAULT_PLAYER_SKIN_ID].folder).toBe(DEFAULT_PLAYER_SKIN_ID);
  });

  it('falls back safely to DEFAULT_PLAYER_SKIN_ID for deleted or invalid skin IDs', () => {
    expect(resolveSafePlayerSkinId('rocket_m')).toBe('rocket_m');
    expect(resolveSafePlayerSkinId('deleted_legacy_skin')).toBe(DEFAULT_PLAYER_SKIN_ID);
    expect(resolveSafePlayerSkinId('')).toBe(DEFAULT_PLAYER_SKIN_ID);
    expect(resolveSafePlayerSkinId(null)).toBe(DEFAULT_PLAYER_SKIN_ID);
    expect(resolveSafePlayerSkinId(undefined)).toBe(DEFAULT_PLAYER_SKIN_ID);
  });

  it('has all 3 required spritesheet PNGs on disk for every registered skin', () => {
    for (const skin of PLAYER_SKIN_LIST) {
      for (const sheetName of ['walk.png', 'bike.png', 'surf.png'] as const) {
        const sheetPath = path.join(TRAINERS_DIR, skin.folder, sheetName);
        expect(fs.existsSync(sheetPath), `Missing ${sheetPath}`).toBe(true);
      }
    }
  });
});

describe('playerSpriteAnimator UV cropping & modes', () => {
  it('computes exact percentage UV offsets for walk and bike 3x4 sheets', () => {
    const walkDownIdle = resolvePlayerSpriteFrame('entrenador_h', 'walk', 'down', 1);
    expect(walkDownIdle.sheetUrl).toBe(
      '/test_aventura/assets/sprites/trainers/entrenador_h/walk.png'
    );
    expect(walkDownIdle.cols).toBe(3);
    expect(walkDownIdle.rows).toBe(4);
    expect(walkDownIdle.col).toBe(1);
    expect(walkDownIdle.row).toBe(0);
    expect(walkDownIdle.offsetXPercent).toBeCloseTo(-33.333333, 4);
    expect(walkDownIdle.offsetYPercent).toBe(0);
    expect(walkDownIdle.viewportWidthPx).toBe(48 * OVERWORLD_PIXEL_SCALE);
    expect(walkDownIdle.viewportHeightPx).toBe(48 * OVERWORLD_PIXEL_SCALE);
    expect(walkDownIdle.visualScale).toBe(OVERWORLD_PIXEL_SCALE);

    const validBikeRight = resolvePlayerSpriteFrame('rocket_m', 'bike', 'right', 2);
    expect(validBikeRight.sheetUrl).toBe(
      '/test_aventura/assets/sprites/trainers/rocket_m/bike.png'
    );
    expect(validBikeRight.col).toBe(2);
    expect(validBikeRight.row).toBe(3);
    expect(validBikeRight.offsetXPercent).toBeCloseTo(-66.666667, 4);
    expect(validBikeRight.offsetYPercent).toBe(-75);
    expect(validBikeRight.viewportWidthPx).toBe(64 * OVERWORLD_PIXEL_SCALE);
    expect(validBikeRight.viewportHeightPx).toBe(64 * OVERWORLD_PIXEL_SCALE);
    expect(validBikeRight.visualScale).toBe(OVERWORLD_PIXEL_SCALE);
  });

  it('maps surf and fly onto the 4x1 seated surf sheet with directional columns', () => {
    const surfLeft = resolvePlayerSpriteFrame('criador_h', 'surf', 'left', 0);
    const flyRight = resolvePlayerSpriteFrame('criador_h', 'fly', 'right', 0);

    expect(surfLeft.sheetUrl).toBe('/test_aventura/assets/sprites/trainers/criador_h/surf.png');
    expect(surfLeft.cols).toBe(4);
    expect(surfLeft.rows).toBe(1);
    expect(surfLeft.col).toBe(2);
    expect(surfLeft.row).toBe(0);
    expect(surfLeft.offsetXPercent).toBe(-50);
    expect(surfLeft.offsetYPercent).toBe(0);

    expect(flyRight.sheetUrl).toBe(surfLeft.sheetUrl);
    expect(flyRight.col).toBe(3);
    expect(flyRight.offsetXPercent).toBe(-75);
    expect(surfLeft.viewportWidthPx).toBe(64 * OVERWORLD_PIXEL_SCALE);
    expect(surfLeft.viewportHeightPx).toBe(64 * OVERWORLD_PIXEL_SCALE);
    expect(flyRight.viewportWidthPx).toBe(64 * OVERWORLD_PIXEL_SCALE);
    expect(flyRight.viewportHeightPx).toBe(64 * OVERWORLD_PIXEL_SCALE);
  });

  it('resolves backpack preview frames from walk.png (down, idle) and builds GPU styles', () => {
    const preview = resolvePlayerSkinPreviewFrame('cazabichos_m');
    expect(preview.sheetUrl).toBe('/test_aventura/assets/sprites/trainers/cazabichos_m/walk.png');
    expect(preview.row).toBe(0);
    expect(preview.col).toBe(resolvePlayerIdleFrame('walk'));

    const style = buildSpritesheetImgStyle(preview);
    expect(style.width).toBe('300%');
    expect(style.height).toBe('400%');
    expect(style.transform).toContain('translate3d(');
  });

  it('lists exactly 3 lazy sheet URLs per skin and preserves motion priority & step cadence', () => {
    expect(listPlayerSkinSheetUrls('entrenador_m')).toEqual([
      '/test_aventura/assets/sprites/trainers/entrenador_m/walk.png',
      '/test_aventura/assets/sprites/trainers/entrenador_m/bike.png',
      '/test_aventura/assets/sprites/trainers/entrenador_m/surf.png'
    ]);

    expect(
      resolvePlayerMotionMode({
        isHunting: false,
        isMoving: true,
        isFlying: true,
        isSurfing: false,
        hasBike: true
      })
    ).toBe('fly');
    expect(resolvePlayerStepFrame('walk', 0)).toBe(1);
    expect(resolvePlayerStepFrame('walk', 18)).toBe(0);
    expect(resolvePlayerStepFrame('surf', 100)).toBe(0);
  });
});
