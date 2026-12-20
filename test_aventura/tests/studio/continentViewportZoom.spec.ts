/**
 * test_aventura/tests/studio/continentViewportZoom.spec.ts
 *
 * TIER 1 & TIER 2 TESTS FOR CONTINENT STUDIO VIEWPORT ANCHORED ZOOM
 *
 * Validates that zooming in/out via floating +/- buttons, mouse wheel, and
 * two-finger touch pinch in `RegionalContinentStudioView.vue`:
 *   1. Keeps the currently viewed world point anchored at the screen center.
 *   2. Never sends the map off-screen into black empty space when zooming out repeatedly.
 *   3. Cleanly centers smaller maps when scaled dimensions fit inside the viewport.
 *
 * @vitest-environment jsdom
 */

import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { nextTick } from 'vue';

import type { ContinentMapResult } from '../../logic/map/continentGenerator.ts';
import { compileGeologicalAutotiling } from '../../logic/map/geologicalAutotilingEngine.ts';
import type { MacroBiome } from '../../logic/map/macroBiomeSynthesizer.ts';
import type { WaterTerrainKind } from '../../logic/map/waterAutotileEngine.ts';
import {
  clampViewportPan,
  computeAnchoredViewportZoom
} from '../../logic/utils/svgCoordinateUtils.ts';
import { useRegionalContinentStudioStore } from '../../stores/continentStudioStore.ts';
import RegionalContinentStudioView from '../../views/RegionalContinentStudioView.vue';

const VIEWPORT_W = 400;
const VIEWPORT_H = 800;
const TILE_PX = 32;

function buildStubContinent(width: number, height: number): ContinentMapResult {
  const terrainMatrix: WaterTerrainKind[][] = Array.from({ length: height }, () =>
    Array<WaterTerrainKind>(width).fill('grass')
  );
  const heightmap: number[][] = Array.from({ length: height }, () => Array<number>(width).fill(0));
  const biomeGrid: MacroBiome[][] = Array.from({ length: height }, () =>
    Array<MacroBiome>(width).fill('temperate_meadow')
  );
  const macroBiomes = {
    biomeGrid,
    transitionBufferGrid: Array.from({ length: height }, () => Array<boolean>(width).fill(false)),
    temperatureMap: new Float32Array(width * height),
    moistureMap: new Float32Array(width * height),
    stats: {
      temperate_meadow: width * height,
      mint_highland: 0,
      viridian_forest: 0,
      arid_desert: 0,
      volcanic_plateau: 0
    }
  };
  const geo = compileGeologicalAutotiling(terrainMatrix, heightmap, macroBiomes, {
    mountainPalette: 'brown'
  });

  return {
    width,
    height,
    seed: 42,
    mountainPalette: 'brown',
    terrainMatrix,
    heightmap,
    macroBiomes,
    resolvedWater: geo.resolvedWater,
    resolvedMountain: geo.resolvedMountain,
    resolvedMacroBiomes: geo.resolvedMacroBiomes,
    geologicalClusters: {
      massifs: [],
      paletteMatrix: Array.from({ length: height }, () =>
        Array<'brown' | 'gray' | 'volcanic'>(width).fill('brown')
      ),
      massifIdMatrix: Array.from({ length: height }, () => Array<string | null>(width).fill(null))
    },
    cells: geo.cells,
    placedStairs: []
  };
}

function parseTransform(styleValue: string): { panX: number; panY: number; zoom: number } {
  const match = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px,\s*0(?:px)?\)\s*scale\(([-\d.]+)\)/.exec(
    styleValue
  );
  if (!match) {
    throw new Error(`Unexpected transform style: "${styleValue}"`);
  }
  return {
    panX: Number(match[1]),
    panY: Number(match[2]),
    zoom: Number(match[3])
  };
}

describe('RegionalContinentStudioView — Viewport-Centered Zoom & Anti-Black-Screen Bounds', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  function mountViewWithMap(
    mapWidth: number,
    mapHeight: number,
    vpW = VIEWPORT_W,
    vpH = VIEWPORT_H
  ) {
    const store = useRegionalContinentStudioStore();
    store.continentMap = buildStubContinent(mapWidth, mapHeight);

    const wrapper = mount(RegionalContinentStudioView, {
      global: {
        stubs: {
          RegionalNetworkSvgOverlay: true,
          StudioEntitySelectionOverlay: true,
          StudioRightPanel: true,
          StudioStatusBar: true,
          StudioToolOptionsBar: true,
          StudioToolRail: true,
          StudioTopBar: true
        },
        directives: {
          'gsap-loop': () => {}
        }
      }
    });

    const viewportEl = wrapper.find('.studio-viewport-container').element as HTMLElement;
    vi.spyOn(viewportEl, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: vpW,
      bottom: vpH,
      width: vpW,
      height: vpH,
      toJSON: () => ({})
    });

    return { wrapper, viewportEl, store };
  }

  it('keeps the centered world point fixed on screen when clicking Zoom Out (-) and Zoom In (+) repeatedly on a 400x400 map', async () => {
    const { wrapper } = mountViewWithMap(400, 400);

    // Center view first so panX/panY are deep negative (-5240, -5040) around the map midpoint
    await wrapper.find('#btn-viewport-reset').trigger('click');
    await nextTick();

    const layer = wrapper.find('.transformed-world-layer');
    const before = parseTransform(layer.attributes('style') ?? '');
    const initialWorldCenterX = (VIEWPORT_W / 2 - before.panX) / before.zoom;
    const initialWorldCenterY = (VIEWPORT_H / 2 - before.panY) / before.zoom;

    // Repeatedly click Zoom Out (-) 8 times (reproducing mobile zoom-out into black screen)
    const zoomOutBtn = wrapper.find('#btn-viewport-zoom-out');
    for (let i = 0; i < 8; i++) {
      await zoomOutBtn.trigger('click');
    }
    await nextTick();

    const afterOut = parseTransform(layer.attributes('style') ?? '');
    expect(afterOut.zoom).toBeLessThan(before.zoom);

    const worldCenterAfterOutX = (VIEWPORT_W / 2 - afterOut.panX) / afterOut.zoom;
    const worldCenterAfterOutY = (VIEWPORT_H / 2 - afterOut.panY) / afterOut.zoom;

    // The exact map point the user was viewing must remain centered on screen (within 2 world px)
    expect(Math.abs(worldCenterAfterOutX - initialWorldCenterX)).toBeLessThan(2);
    expect(Math.abs(worldCenterAfterOutY - initialWorldCenterY)).toBeLessThan(2);

    // Map must still cover the screen center (zero black screen)
    const scaledMapW = 400 * TILE_PX * afterOut.zoom;
    const scaledMapH = 400 * TILE_PX * afterOut.zoom;
    expect(afterOut.panX).toBeLessThanOrEqual(VIEWPORT_W / 2);
    expect(afterOut.panX + scaledMapW).toBeGreaterThanOrEqual(VIEWPORT_W / 2);
    expect(afterOut.panY).toBeLessThanOrEqual(VIEWPORT_H / 2);
    expect(afterOut.panY + scaledMapH).toBeGreaterThanOrEqual(VIEWPORT_H / 2);

    // Now zoom back IN (+) 4 times and verify center stays locked
    const zoomInBtn = wrapper.find('#btn-viewport-zoom-in');
    for (let i = 0; i < 4; i++) {
      await zoomInBtn.trigger('click');
    }
    await nextTick();

    const afterIn = parseTransform(layer.attributes('style') ?? '');
    const worldCenterAfterInX = (VIEWPORT_W / 2 - afterIn.panX) / afterIn.zoom;
    const worldCenterAfterInY = (VIEWPORT_H / 2 - afterIn.panY) / afterIn.zoom;
    expect(Math.abs(worldCenterAfterInX - initialWorldCenterX)).toBeLessThan(2);
    expect(Math.abs(worldCenterAfterInY - initialWorldCenterY)).toBeLessThan(2);

    wrapper.unmount();
  });

  it('auto-centers a smaller map when zooming out until the map fits inside a wide viewport', async () => {
    const desktopW = 1400;
    const desktopH = 900;
    const { wrapper } = mountViewWithMap(64, 64, desktopW, desktopH);

    await wrapper.find('#btn-viewport-reset').trigger('click');
    await nextTick();

    const zoomOutBtn = wrapper.find('#btn-viewport-zoom-out');
    for (let i = 0; i < 10; i++) {
      await zoomOutBtn.trigger('click');
    }
    await nextTick();

    const layer = wrapper.find('.transformed-world-layer');
    const after = parseTransform(layer.attributes('style') ?? '');
    const scaledW = 64 * TILE_PX * after.zoom;
    const scaledH = 64 * TILE_PX * after.zoom;

    expect(scaledW).toBeLessThan(desktopW);
    expect(Math.abs(after.panX - (desktopW - scaledW) / 2)).toBeLessThan(1.5);
    expect(Math.abs(after.panY - (desktopH - scaledH) / 2)).toBeLessThan(1.5);

    wrapper.unmount();
  });

  it('keeps the pinch midpoint anchored during two-finger touch pinch-out', async () => {
    const { wrapper, viewportEl } = mountViewWithMap(400, 400);

    await wrapper.find('#btn-viewport-reset').trigger('click');
    await nextTick();

    const layer = wrapper.find('.transformed-world-layer');
    const before = parseTransform(layer.attributes('style') ?? '');
    const pinchMidX = 200;
    const pinchMidY = 400;
    const worldAtMidX = (pinchMidX - before.panX) / before.zoom;
    const worldAtMidY = (pinchMidY - before.panY) / before.zoom;

    // Start two-finger pinch 200px apart centered at (200, 400)
    const p1Down = new Event('pointerdown', { bubbles: true }) as PointerEvent;
    Object.defineProperties(p1Down, {
      pointerId: { value: 1 },
      pointerType: { value: 'touch' },
      clientX: { value: 100 },
      clientY: { value: 400 },
      button: { value: 0 }
    });
    const p2Down = new Event('pointerdown', { bubbles: true }) as PointerEvent;
    Object.defineProperties(p2Down, {
      pointerId: { value: 2 },
      pointerType: { value: 'touch' },
      clientX: { value: 300 },
      clientY: { value: 400 },
      button: { value: 0 }
    });
    viewportEl.dispatchEvent(p1Down);
    viewportEl.dispatchEvent(p2Down);

    // Pinch fingers inward to 80px apart (0.4x zoom out) centered at (200, 400)
    const p1Move = new Event('pointermove', { bubbles: true }) as PointerEvent;
    Object.defineProperties(p1Move, {
      pointerId: { value: 1 },
      pointerType: { value: 'touch' },
      clientX: { value: 160 },
      clientY: { value: 400 }
    });
    const p2Move = new Event('pointermove', { bubbles: true }) as PointerEvent;
    Object.defineProperties(p2Move, {
      pointerId: { value: 2 },
      pointerType: { value: 'touch' },
      clientX: { value: 240 },
      clientY: { value: 400 }
    });
    globalThis.dispatchEvent(p1Move);
    globalThis.dispatchEvent(p2Move);
    await nextTick();

    const afterPinch = parseTransform(layer.attributes('style') ?? '');
    expect(afterPinch.zoom).toBeLessThan(before.zoom * 0.6);

    const worldAtMidAfterX = (pinchMidX - afterPinch.panX) / afterPinch.zoom;
    const worldAtMidAfterY = (pinchMidY - afterPinch.panY) / afterPinch.zoom;
    expect(Math.abs(worldAtMidAfterX - worldAtMidX)).toBeLessThan(2);
    expect(Math.abs(worldAtMidAfterY - worldAtMidY)).toBeLessThan(2);

    wrapper.unmount();
  });

  it('clamps pan inside map bounds so zooming out from a far corner or off-screen drift never leaves a black screen', () => {
    const next = computeAnchoredViewportZoom({
      currentZoom: 1.0,
      targetZoom: 0.2,
      currentPanX: -12600,
      currentPanY: -12400,
      anchorX: VIEWPORT_W / 2,
      anchorY: VIEWPORT_H / 2,
      viewportWidth: VIEWPORT_W,
      viewportHeight: VIEWPORT_H,
      worldWidth: 400 * TILE_PX,
      worldHeight: 400 * TILE_PX,
      minZoom: 0.15,
      maxZoom: 4.0
    });

    const scaledW = 400 * TILE_PX * next.zoom;
    const scaledH = 400 * TILE_PX * next.zoom;
    expect(next.panX + scaledW).toBeGreaterThanOrEqual(VIEWPORT_W - 80);
    expect(next.panY + scaledH).toBeGreaterThanOrEqual(VIEWPORT_H - 80);

    const recentered = clampViewportPan(-99999, -99999, 0.2, {
      viewportWidth: VIEWPORT_W,
      viewportHeight: VIEWPORT_H,
      worldWidth: 400 * TILE_PX,
      worldHeight: 400 * TILE_PX
    });
    expect(recentered.panX + scaledW).toBeGreaterThanOrEqual(VIEWPORT_W - 80);
    expect(recentered.panY + scaledH).toBeGreaterThanOrEqual(VIEWPORT_H - 80);
  });
});
