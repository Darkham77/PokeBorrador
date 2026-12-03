import assert from 'node:assert/strict';

import { describe, it } from 'vitest';

import type { HudViewportBounds } from '../../logic/adventure/hudOrbitPosition.ts';
import { computeOffscreenPlayerPointer } from '../../logic/adventure/offscreenPlayerPointer.ts';

const EPSILON = 1e-6;

function assertApprox(actual: number, expected: number, message?: string): void {
  assert.ok(
    Math.abs(actual - expected) <= EPSILON,
    message ?? `Expected ${actual} to be approximately ${expected}`
  );
}

describe('computeOffscreenPlayerPointer', () => {
  const viewport: HudViewportBounds = {
    left: 20,
    top: 70,
    width: 1000,
    height: 600
  };
  const marginPx = 28;
  // Viewport bounds: x in [20, 1020], y in [70, 670], center = (520, 370)
  // Padded bounds:   x in [48, 992],  y in [98, 642], halfW = 472, halfH = 272

  describe('hidden state when on-screen or invalid', () => {
    it('returns hidden state when Red is at the viewport center', () => {
      assert.deepStrictEqual(computeOffscreenPlayerPointer(520, 370, viewport, marginPx), {
        visible: false,
        screenX: 0,
        screenY: 0,
        angleDeg: 0
      });
    });

    it('returns hidden state when Red is on all 4 exact viewport borders', () => {
      assert.strictEqual(computeOffscreenPlayerPointer(20, 370, viewport, marginPx).visible, false);
      assert.strictEqual(
        computeOffscreenPlayerPointer(1020, 370, viewport, marginPx).visible,
        false
      );
      assert.strictEqual(computeOffscreenPlayerPointer(520, 70, viewport, marginPx).visible, false);
      assert.strictEqual(
        computeOffscreenPlayerPointer(520, 670, viewport, marginPx).visible,
        false
      );
    });

    it('returns hidden state when viewport is null, degenerate, or coordinates are non-finite', () => {
      assert.strictEqual(computeOffscreenPlayerPointer(-100, -100, null, marginPx).visible, false);
      assert.strictEqual(
        computeOffscreenPlayerPointer(-100, -100, { left: 0, top: 0, width: 0, height: 600 })
          .visible,
        false
      );
      assert.strictEqual(
        computeOffscreenPlayerPointer(Number.NaN, 370, viewport, marginPx).visible,
        false
      );
      assert.strictEqual(
        computeOffscreenPlayerPointer(520, Number.POSITIVE_INFINITY, viewport, marginPx).visible,
        false
      );
    });
  });

  describe('all 4 cardinal edges', () => {
    it('clamps to the right padded edge with angle 0 deg when Red is directly East', () => {
      const state = computeOffscreenPlayerPointer(1600, 370, viewport, marginPx);
      assert.strictEqual(state.visible, true);
      assertApprox(state.screenX, 992);
      assertApprox(state.screenY, 370);
      assertApprox(state.angleDeg, 0);
    });

    it('clamps to the left padded edge with angle 180 deg when Red is directly West', () => {
      const state = computeOffscreenPlayerPointer(-400, 370, viewport, marginPx);
      assert.strictEqual(state.visible, true);
      assertApprox(state.screenX, 48);
      assertApprox(state.screenY, 370);
      assertApprox(state.angleDeg, 180);
    });

    it('clamps to the bottom padded edge with angle 90 deg when Red is directly South', () => {
      const state = computeOffscreenPlayerPointer(520, 1200, viewport, marginPx);
      assert.strictEqual(state.visible, true);
      assertApprox(state.screenX, 520);
      assertApprox(state.screenY, 642);
      assertApprox(state.angleDeg, 90);
    });

    it('clamps to the top padded edge with angle -90 deg when Red is directly North', () => {
      const state = computeOffscreenPlayerPointer(520, -300, viewport, marginPx);
      assert.strictEqual(state.visible, true);
      assertApprox(state.screenX, 520);
      assertApprox(state.screenY, 98);
      assertApprox(state.angleDeg, -90);
    });
  });

  describe('all 4 corners and exact angles', () => {
    it('intersects top-right corner cleanly with exact diagonal angle', () => {
      const targetX = 520 + 472 * 2;
      const targetY = 370 - 272 * 2;
      const state = computeOffscreenPlayerPointer(targetX, targetY, viewport, marginPx);
      assert.strictEqual(state.visible, true);
      assertApprox(state.screenX, 992);
      assertApprox(state.screenY, 98);
      assertApprox(state.angleDeg, Math.atan2(-272, 472) * (180 / Math.PI));
    });

    it('intersects bottom-right corner cleanly with exact diagonal angle', () => {
      const targetX = 520 + 472 * 2;
      const targetY = 370 + 272 * 2;
      const state = computeOffscreenPlayerPointer(targetX, targetY, viewport, marginPx);
      assert.strictEqual(state.visible, true);
      assertApprox(state.screenX, 992);
      assertApprox(state.screenY, 642);
      assertApprox(state.angleDeg, Math.atan2(272, 472) * (180 / Math.PI));
    });

    it('intersects bottom-left corner cleanly with exact diagonal angle', () => {
      const targetX = 520 - 472 * 2;
      const targetY = 370 + 272 * 2;
      const state = computeOffscreenPlayerPointer(targetX, targetY, viewport, marginPx);
      assert.strictEqual(state.visible, true);
      assertApprox(state.screenX, 48);
      assertApprox(state.screenY, 642);
      assertApprox(state.angleDeg, Math.atan2(272, -472) * (180 / Math.PI));
    });

    it('intersects top-left corner cleanly with exact diagonal angle', () => {
      const targetX = 520 - 472 * 2;
      const targetY = 370 - 272 * 2;
      const state = computeOffscreenPlayerPointer(targetX, targetY, viewport, marginPx);
      assert.strictEqual(state.visible, true);
      assertApprox(state.screenX, 48);
      assertApprox(state.screenY, 98);
      assertApprox(state.angleDeg, Math.atan2(-272, -472) * (180 / Math.PI));
    });

    it('keeps screen coordinates clamped inside padded box for arbitrary off-screen angles', () => {
      const squareViewport: HudViewportBounds = { left: 0, top: 0, width: 400, height: 400 };
      const state = computeOffscreenPlayerPointer(800, 800, squareViewport, 20);
      assert.strictEqual(state.visible, true);
      assertApprox(state.screenX, 380);
      assertApprox(state.screenY, 380);
      assertApprox(state.angleDeg, 45);
    });
  });
});
