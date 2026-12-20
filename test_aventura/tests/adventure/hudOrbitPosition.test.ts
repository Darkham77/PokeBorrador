import assert from 'node:assert/strict';

import { describe, it } from 'vite-plus/test';

import {
  computeDirectionalOrbitPositions,
  ORBIT_BUTTONS_MIN_ZOOM,
  projectPlayerVisualCenterToScreen,
  projectWorldToScreen,
  shouldShowOrbitTravelButtons,
  type HudCameraState,
  type HudViewportBounds
} from '../../logic/adventure/hudOrbitPosition.ts';

describe('hudOrbitPosition (Option 3 Pokédex Tactile Plates)', () => {
  describe('projectWorldToScreen', () => {
    it('projects Red world pixel coordinates into viewport-client screen coordinates', () => {
      const camera: HudCameraState = {
        panX: 140,
        panY: 80,
        zoom: 1.25,
        viewportLeft: 0,
        viewportTop: 70,
        viewportWidth: 1280,
        viewportHeight: 720
      };

      const projected = projectWorldToScreen(400, 320, camera);
      assert.deepStrictEqual(projected, {
        x: 640, // 0 + 400 * 1.25 + 140
        y: 550 // 70 + 320 * 1.25 + 80
      });
    });

    it('returns null when camera is missing or invalid', () => {
      assert.strictEqual(projectWorldToScreen(100, 100, null), null);
      assert.strictEqual(
        projectWorldToScreen(100, 100, {
          panX: 0,
          panY: 0,
          zoom: 0,
          viewportLeft: 0,
          viewportTop: 70,
          viewportWidth: 1280,
          viewportHeight: 720
        }),
        null
      );
    });
  });

  describe('computeDirectionalOrbitPositions', () => {
    const desktopViewport: HudViewportBounds = {
      left: 0,
      top: 70,
      width: 1280,
      height: 720
    };

    it('orbits all 4 directions closely around Red on desktop without covering Red', () => {
      const redPos = { x: 640, y: 400 };
      const orbit = computeDirectionalOrbitPositions({
        playerScreenPos: redPos,
        viewportBounds: desktopViewport
      });

      assert.strictEqual(orbit.N.left, 640);
      assert.strictEqual(orbit.N.top, 340); // 400 - 60
      assert.strictEqual(orbit.S.left, 640);
      assert.strictEqual(orbit.S.top, 460); // 400 + 60
      assert.strictEqual(orbit.W.left, 574); // 640 - 66
      assert.strictEqual(orbit.W.top, 400);
      assert.strictEqual(orbit.E.left, 706); // 640 + 66
      assert.strictEqual(orbit.E.top, 400);
    });

    it('uses tighter mobile orbit offsets below 640px viewport width', () => {
      const mobileViewport: HudViewportBounds = {
        left: 0,
        top: 64,
        width: 390,
        height: 780
      };
      const redPos = { x: 195, y: 380 };
      const orbit = computeDirectionalOrbitPositions({
        playerScreenPos: redPos,
        viewportBounds: mobileViewport
      });

      assert.strictEqual(orbit.N.top, 324); // 380 - 56
      assert.strictEqual(orbit.S.top, 436); // 380 + 56
      assert.strictEqual(orbit.W.left, 136); // clamped to safeLeft(12) + plateW(124) = 136
      assert.strictEqual(orbit.E.left, 254); // clamped to safeRight(378) - plateW(124) = 254
    });

    it('falls back gracefully to safe viewport center when playerScreenPos is null', () => {
      const orbit = computeDirectionalOrbitPositions({
        playerScreenPos: null,
        viewportBounds: desktopViewport
      });

      assert.strictEqual(orbit.N.left, 640);
      assert.strictEqual(orbit.S.left, 640);
      assert.ok(orbit.N.top < orbit.S.top);
      assert.ok(orbit.W.left < orbit.E.left);
    });

    it('clamps North and West safely inside top header and left viewport edge', () => {
      const nearTopLeft = { x: 20, y: 80 };
      const orbit = computeDirectionalOrbitPositions({
        playerScreenPos: nearTopLeft,
        viewportBounds: desktopViewport
      });

      // Top safe area = 70 + 14 = 84; N has translateY(-100%) so top >= 84 + 40 = 124
      assert.ok(orbit.N.top >= 124);
      // Left safe area = 12; N centered -> left >= 12 + 74 = 86
      assert.ok(orbit.N.left >= 86);
      // W has translateX(-100%) -> left >= 12 + 148 = 160
      assert.ok(orbit.W.left >= 160);
    });

    it('clamps South and East safely above the bottom dock and inside the right edge', () => {
      const nearBottomRight = { x: 1270, y: 780 };
      const orbit = computeDirectionalOrbitPositions({
        playerScreenPos: nearBottomRight,
        viewportBounds: desktopViewport
      });

      // Bottom safe area = 70 + 720 - 116 = 674; S top <= 674 - 40 = 634
      assert.ok(orbit.S.top <= 634);
      // Right safe area = 1280 - 12 = 1268; E left <= 1268 - 148 = 1120
      assert.ok(orbit.E.left <= 1120);
      assert.ok(orbit.S.left <= 1268 - 74);
    });

    it('reserves extra vertical room when multiple routes stack on West or East', () => {
      const nearBottom = { x: 640, y: 660 };
      const single = computeDirectionalOrbitPositions({
        playerScreenPos: nearBottom,
        viewportBounds: desktopViewport,
        buttonCounts: { E: 1 }
      });
      const stacked = computeDirectionalOrbitPositions({
        playerScreenPos: nearBottom,
        viewportBounds: desktopViewport,
        buttonCounts: { E: 3 }
      });

      assert.ok(stacked.E.top < single.E.top);
    });

    it('keeps South and all 4 buttons strictly above a tall mobile bottom dock (Fuchsia City 375x667, dock 260px)', () => {
      const mobileViewport: HudViewportBounds = {
        left: 0,
        top: 56,
        width: 375,
        height: 611
      };
      // Bottom of viewport = 56 + 611 = 667; dock is 260px tall -> dock top = 407.
      // Safe bottom with >= 8px breathing room <= 399.
      const dockHeightPx = 260;
      const safeTop = mobileViewport.top + 8;
      const safeBottom = mobileViewport.top + mobileViewport.height - dockHeightPx - 8;
      const redPos = { x: 187, y: 360 };

      const orbit = computeDirectionalOrbitPositions({
        playerScreenPos: redPos,
        viewportBounds: mobileViewport,
        buttonCounts: { N: 1, S: 1, W: 1, E: 1 },
        dockHeightPx
      });

      assert.strictEqual(orbit.sizeTier, 'compact');
      // Compact plate height = 34px; South bottom edge must stay <= safeBottom
      assert.ok(
        orbit.S.top + 34 <= safeBottom,
        `South bottom (${orbit.S.top + 34}) must be <= safeBottom (${safeBottom})`
      );
      // North top edge must stay >= safeTop
      assert.ok(
        orbit.N.top - 34 >= safeTop,
        `North top (${orbit.N.top - 34}) must be >= safeTop (${safeTop})`
      );
      // North and South must never overlap each other
      assert.ok(
        orbit.N.top < orbit.S.top,
        `North bottom (${orbit.N.top}) must stay above South top (${orbit.S.top})`
      );
      // West and East must stay strictly inside viewport edges and never overlap each other
      assert.ok(orbit.W.left - 106 >= mobileViewport.left + 8);
      assert.ok(orbit.E.left + 106 <= mobileViewport.left + mobileViewport.width - 8);
      assert.ok(orbit.W.left < orbit.E.left);
    });

    it('triggers xs adaptive sizing on tiny 320x568 screens and fits all 4 buttons inside safe bounds', () => {
      const tinyViewport: HudViewportBounds = {
        left: 0,
        top: 52,
        width: 320,
        height: 516
      };
      const dockTopPx = 348; // 220px tall dock at bottom of 568px screen
      const safeBottom = dockTopPx - 8;
      const safeTop = tinyViewport.top + 8;

      const orbit = computeDirectionalOrbitPositions({
        playerScreenPos: { x: 160, y: 260 },
        viewportBounds: tinyViewport,
        buttonCounts: { N: 1, S: 1, W: 1, E: 1 },
        dockTopPx
      });

      assert.strictEqual(orbit.sizeTier, 'xs');
      // xs plate size = 92x28
      assert.ok(orbit.S.top + 28 <= safeBottom);
      assert.ok(orbit.N.top - 28 >= safeTop);
      assert.ok(orbit.N.top < orbit.S.top);
      assert.ok(orbit.W.left - 92 >= tinyViewport.left + 8);
      assert.ok(orbit.E.left + 92 <= tinyViewport.left + tinyViewport.width - 8);
      assert.ok(orbit.W.left < orbit.E.left);
    });

    it('triggers xs adaptive sizing on cramped landscape 667x375 viewports and prevents vertical overlap', () => {
      const landscapeViewport: HudViewportBounds = {
        left: 0,
        top: 48,
        width: 667,
        height: 327
      };
      const dockHeightPx = 135;
      const safeTop = landscapeViewport.top + 8;
      const safeBottom = landscapeViewport.top + landscapeViewport.height - dockHeightPx - 8;

      const orbit = computeDirectionalOrbitPositions({
        playerScreenPos: { x: 333, y: 180 },
        viewportBounds: landscapeViewport,
        buttonCounts: { N: 1, S: 1, W: 1, E: 1 },
        dockHeightPx
      });

      assert.strictEqual(orbit.sizeTier, 'xs');
      assert.ok(orbit.S.top + 28 <= safeBottom);
      assert.ok(orbit.N.top - 28 >= safeTop);
      assert.ok(orbit.N.top < orbit.S.top);
    });

    it('projects Red true visual center accounting for -65% anchor and active walk (48px) vs bike (64px) cell height', () => {
      const camera: HudCameraState = {
        panX: 140,
        panY: 80,
        zoom: 2,
        viewportLeft: 0,
        viewportTop: 70,
        viewportWidth: 1280,
        viewportHeight: 720
      };
      // Anchor screen point = (940, 790)
      const walkMetrics = projectPlayerVisualCenterToScreen(400, 320, camera, 48, 48, 1);
      assert.ok(walkMetrics !== null);
      assert.strictEqual(walkMetrics.center.x, 940);
      // bottomOffset = 0.35 * 48 = 16.8; visualCenterOffset = 16.8 - 24 = -7.2; * 2 = -14.4
      assert.ok(Math.abs(walkMetrics.center.y - (790 - 14.4)) < 1e-6);
      assert.strictEqual(walkMetrics.halfWidthPx, 48);
      assert.strictEqual(walkMetrics.halfHeightPx, 48);

      const bikeMetrics = projectPlayerVisualCenterToScreen(400, 320, camera, 64, 64, 1);
      assert.ok(bikeMetrics !== null);
      // visualCenterOffset = 16.8 - 32 = -15.2; * 2 = -30.4
      assert.ok(Math.abs(bikeMetrics.center.y - (790 - 30.4)) < 1e-6);
      assert.strictEqual(bikeMetrics.halfWidthPx, 64);
      assert.strictEqual(bikeMetrics.halfHeightPx, 64);
    });

    it('expands N/S/W/E offsets dynamically at high zoom so buttons stay symmetric and clear of Red sprite', () => {
      const center = { x: 640, y: 400 };
      const highZoomHalfH = 80; // e.g. 64px bike sprite at zoom 2.5
      const highZoomHalfW = 80;
      const orbit = computeDirectionalOrbitPositions({
        playerScreenPos: center,
        viewportBounds: desktopViewport,
        spriteHalfWidthPx: highZoomHalfW,
        spriteHalfHeightPx: highZoomHalfH
      });

      const northGap = center.y - orbit.N.top;
      const southGap = orbit.S.top - center.y;
      const westGap = center.x - orbit.W.left;
      const eastGap = orbit.E.left - center.x;

      assert.strictEqual(northGap, southGap);
      assert.strictEqual(westGap, eastGap);
      assert.ok(
        northGap > highZoomHalfH,
        `Expected N gap (${northGap}) > spriteHalfH (${highZoomHalfH})`
      );
      assert.ok(
        westGap > highZoomHalfW,
        `Expected W gap (${westGap}) > spriteHalfW (${highZoomHalfW})`
      );
    });

    it('hides orbit travel buttons below ORBIT_BUTTONS_MIN_ZOOM and shows them at or above threshold', () => {
      assert.strictEqual(shouldShowOrbitTravelButtons(ORBIT_BUTTONS_MIN_ZOOM - 0.01), false);
      assert.strictEqual(shouldShowOrbitTravelButtons(0.25), false);
      assert.strictEqual(shouldShowOrbitTravelButtons(ORBIT_BUTTONS_MIN_ZOOM), true);
      assert.strictEqual(shouldShowOrbitTravelButtons(1.25), true);
      assert.strictEqual(shouldShowOrbitTravelButtons(null), true);
    });
  });
});
