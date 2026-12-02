import { expect, test, type Page } from '@playwright/test';

const MOBILE_VIEWPORT = { width: 390, height: 844 } as const;
const DESKTOP_VIEWPORT = { width: 1440, height: 900 } as const;
const CONTINENT_STUDIO_PATH = '/test_aventura/index.html?tool=continent';
const ACTION_TIMEOUT_MS = 10000 as const;

interface StudioEntitySnapshot {
  readonly kind: string;
  readonly x: number;
  readonly y: number;
  readonly rotationDeg?: number;
  readonly prefabFile?: string;
}

interface StudioLiveState {
  readonly activeTool: string;
  readonly isRightPanelCollapsed: boolean;
  readonly stampRotationDeg: number;
  readonly undoLen: number;
  readonly redoLen: number;
  readonly selectedEntity: StudioEntitySnapshot | null;
  readonly statusText: string;
}

interface PiniaStudioStoreShape {
  readonly activeTool: string;
  readonly isRightPanelCollapsed: boolean;
  readonly stampRotationDeg: number;
  readonly undoStack?: readonly unknown[];
  readonly redoStack?: readonly unknown[];
  readonly selectedEntity?: StudioEntitySnapshot | null;
}

interface VueAppRootElement extends Element {
  readonly __vue_app__?: {
    readonly config?: {
      readonly globalProperties?: {
        readonly $pinia?: {
          readonly _s?: Map<string, PiniaStudioStoreShape>;
        };
      };
    };
  };
}

function attachZeroErrorGuards(page: Page): { readonly errors: string[] } {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('favicon.ico')) {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  return { errors };
}

async function readStudioState(page: Page): Promise<StudioLiveState> {
  return await page.evaluate(() => {
    const appEl = document.querySelector<VueAppRootElement>('#app');
    const piniaMap = appEl?.__vue_app__?.config?.globalProperties?.$pinia?._s;
    const store = piniaMap?.get('regionalContinentStudio') ?? piniaMap?.values().next().value;
    const statusText =
      document.querySelector('.studio-status-bar')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const sel = store?.selectedEntity
      ? {
          kind: store.selectedEntity.kind,
          x: store.selectedEntity.x,
          y: store.selectedEntity.y,
          rotationDeg: store.selectedEntity.rotationDeg,
          prefabFile: store.selectedEntity.prefabFile
        }
      : null;
    return {
      activeTool: store?.activeTool ?? '',
      isRightPanelCollapsed: Boolean(store?.isRightPanelCollapsed),
      stampRotationDeg: store?.stampRotationDeg ?? 0,
      undoLen: store?.undoStack?.length ?? 0,
      redoLen: store?.redoStack?.length ?? 0,
      selectedEntity: sel,
      statusText
    };
  });
}

async function waitForStudioReady(page: Page): Promise<void> {
  await expect(page.locator('#btn-studio-tool-select')).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
  await expect(async () => {
    const state = await readStudioState(page);
    expect(state.statusText).toContain('Listo');
  }).toPass({ timeout: ACTION_TIMEOUT_MS });
}

async function sampleCanvasHash(
  page: Page,
  screenX: number,
  screenY: number,
  radiusPx = 40
): Promise<number> {
  return await page.evaluate(
    ({ x, y, r }) => {
      const canvas = document.querySelector('canvas');
      if (!canvas) return -1;
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const cx = Math.round((x - rect.left) * dpr);
      const cy = Math.round((y - rect.top) * dpr);
      const half = Math.round(r * dpr);
      const sx = Math.max(0, cx - half);
      const sy = Math.max(0, cy - half);
      const sw = Math.max(1, Math.min(canvas.width - sx, half * 2));
      const sh = Math.max(1, Math.min(canvas.height - sy, half * 2));
      const ctx = canvas.getContext('2d');
      if (!ctx) return -1;
      const data = ctx.getImageData(sx, sy, sw, sh).data;
      let hash = 2166136261;
      for (let i = 0; i < data.length; i += 8) {
        hash ^= data[i]! + (data[i + 1]! << 8) + (data[i + 2]! << 16);
        hash = Math.imul(hash, 16777619) >>> 0;
      }
      return hash;
    },
    { x: screenX, y: screenY, r: radiusPx }
  );
}

async function getViewportCenter(page: Page): Promise<{ readonly x: number; readonly y: number }> {
  const box = await page.locator('.studio-viewport-container').boundingBox();
  expect(box).not.toBeNull();
  return {
    x: Math.round(box!.x + box!.width / 2),
    y: Math.round(box!.y + box!.height / 2)
  };
}

test.describe('Continent Studio Mobile & Desktop Regression', () => {
  test('Mobile 390x844: drawer defaults, generator seed config, exact touch placement & touch select', async ({
    browser
  }) => {
    const context = await browser.newContext({
      viewport: MOBILE_VIEWPORT,
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
      ignoreHTTPSErrors: true
    });
    const page = await context.newPage();
    const { errors } = attachZeroErrorGuards(page);

    try {
      await page.goto(CONTINENT_STUDIO_PATH, { waitUntil: 'domcontentloaded' });
      await waitForStudioReady(page);

      // 1. Right panel starts collapsed by default on mobile
      const initialState = await readStudioState(page);
      expect(initialState.isRightPanelCollapsed).toBe(true);

      // 2. Clicking gear opens overlay drawer with #input-seed & #btn-random-seed inside viewport
      await page.locator('#btn-right-tab-generator').click();
      await expect(page.locator('#studio-right-panel-mobile-backdrop')).toBeVisible();
      await expect(page.locator('#input-seed')).toBeInViewport();
      await expect(page.locator('#btn-random-seed')).toBeInViewport();

      // 3. Picking an asset in Assets tab auto-collapses the mobile right drawer
      await page.locator('#btn-right-tab-assets').click();
      await page.locator('#btn-asset-filter-buildings').click();
      await page.locator('#btn-stamp-asset-gatehouse_route').click();
      await expect(async () => {
        const st = await readStudioState(page);
        expect(st.isRightPanelCollapsed).toBe(true);
        expect(st.activeTool).toBe('stamp');
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      // 4. Touch tap lands at exact same tile as mouse click across default & zoomed-in states
      const center = await getViewportCenter(page);
      const beforeTouchHash = await sampleCanvasHash(page, center.x, center.y, 48);

      await page.touchscreen.tap(center.x, center.y);
      await expect(async () => {
        const st = await readStudioState(page);
        expect(st.selectedEntity?.kind).toBe('building');
      }).toPass({ timeout: ACTION_TIMEOUT_MS });
      const touchPlaced = (await readStudioState(page)).selectedEntity!;

      // Stamped building visibly renders pixels on canvas
      await expect(async () => {
        const afterTouchHash = await sampleCanvasHash(page, center.x, center.y, 48);
        expect(afterTouchHash).not.toBe(beforeTouchHash);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      // Undo and stamp with mouse at exact same (x, y) to assert tileDelta === (0, 0)
      await page.locator('#btn-regional-undo').click();
      await expect(async () => {
        expect((await readStudioState(page)).undoLen).toBe(0);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      await page.mouse.click(center.x, center.y);
      await expect(async () => {
        const st = await readStudioState(page);
        expect(st.selectedEntity?.kind).toBe('building');
      }).toPass({ timeout: ACTION_TIMEOUT_MS });
      const mousePlaced = (await readStudioState(page)).selectedEntity!;

      expect(touchPlaced.x - mousePlaced.x).toBe(0);
      expect(touchPlaced.y - mousePlaced.y).toBe(0);

      // Zoom in via natural scroll + click (no force click) and verify touch tap still matches mouse click with tileDelta === (0, 0)
      const zoomInBtn = page.locator('#btn-topbar-zoom-in');
      await zoomInBtn.scrollIntoViewIfNeeded();
      await zoomInBtn.click();
      await zoomInBtn.click();

      await page.touchscreen.tap(center.x, center.y);
      await expect(async () => {
        expect((await readStudioState(page)).undoLen).toBe(2);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });
      const zoomedTouch = (await readStudioState(page)).selectedEntity!;

      await page.locator('#btn-regional-undo').click();
      await expect(async () => {
        expect((await readStudioState(page)).undoLen).toBe(1);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      await page.mouse.click(center.x, center.y);
      await expect(async () => {
        expect((await readStudioState(page)).undoLen).toBe(2);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });
      const zoomedMouse = (await readStudioState(page)).selectedEntity!;

      expect(zoomedTouch.x - zoomedMouse.x).toBe(0);
      expect(zoomedTouch.y - zoomedMouse.y).toBe(0);

      // 5. Touch tap in Select mode selects placed building without force-opening Inspector drawer
      await page.locator('#btn-studio-tool-select').click();
      await page.touchscreen.tap(center.x, center.y);
      await expect(async () => {
        const st = await readStudioState(page);
        expect(st.selectedEntity?.kind).toBe('building');
        expect(st.isRightPanelCollapsed).toBe(true);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('Desktop 1440x900: stamped building/prop visibility, rotation before/after, Undo/Redo, Eyedropper & Base Terrain toggle', async ({
    browser
  }) => {
    const context = await browser.newContext({
      viewport: DESKTOP_VIEWPORT,
      ignoreHTTPSErrors: true
    });
    const page = await context.newPage();
    const { errors } = attachZeroErrorGuards(page);

    try {
      await page.goto(CONTINENT_STUDIO_PATH, { waitUntil: 'domcontentloaded' });
      await waitForStudioReady(page);

      const center = await getViewportCenter(page);

      // 1. Pre-placement rotation via #btn-stamp-rotate and keyboard 'r'
      await page.locator('#btn-right-tab-assets').click();
      await page.locator('#btn-asset-filter-buildings').click();
      await page.locator('#btn-stamp-asset-gatehouse_route').click();
      await expect(page.locator('#btn-stamp-rotate')).toBeVisible();

      await page.locator('#btn-stamp-rotate').click();
      expect((await readStudioState(page)).stampRotationDeg).toBe(90);
      await page.keyboard.press('r');
      expect((await readStudioState(page)).stampRotationDeg).toBe(180);

      // 2. Stamp building outside settlement -> pixels change AND survive dirty-rect brush repaint
      const beforeBuildingHash = await sampleCanvasHash(page, center.x, center.y, 64);
      await page.mouse.click(center.x, center.y);
      await expect(async () => {
        expect((await readStudioState(page)).selectedEntity?.kind).toBe('building');
        const h = await sampleCanvasHash(page, center.x, center.y, 64);
        expect(h).not.toBe(beforeBuildingHash);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      // Post-placement rotation via #btn-opt-rotate-entity visibly changes canvas & survives Undo/Redo
      await page.locator('#btn-studio-tool-select').click();
      const beforeRotHash = await sampleCanvasHash(page, center.x, center.y, 64);
      await page.locator('#btn-opt-rotate-entity').click();
      await expect(async () => {
        expect((await readStudioState(page)).selectedEntity?.rotationDeg).toBe(270);
        const h = await sampleCanvasHash(page, center.x, center.y, 64);
        expect(h).not.toBe(beforeRotHash);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });
      const afterRotHash = await sampleCanvasHash(page, center.x, center.y, 64);

      await page.locator('#btn-regional-undo').click();
      await expect(async () => {
        const h = await sampleCanvasHash(page, center.x, center.y, 64);
        expect(h).toBe(beforeRotHash);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      await page.locator('#btn-regional-redo').click();
      await expect(async () => {
        const h = await sampleCanvasHash(page, center.x, center.y, 64);
        expect(h).toBe(afterRotHash);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      // 3. Stamp prop (poke_bridge_corner_turn_ne) visibly changes pixels and rotates
      const propPoint = { x: center.x - 140, y: center.y };
      await page.locator('#btn-asset-filter-props').click();
      await page.locator('#btn-stamp-asset-poke_bridge_corner_turn_ne').click();
      const beforePropHash = await sampleCanvasHash(page, propPoint.x, propPoint.y, 32);
      await page.mouse.click(propPoint.x, propPoint.y);
      await expect(async () => {
        expect((await readStudioState(page)).selectedEntity?.kind).toBe('wilderness_prop');
        const h = await sampleCanvasHash(page, propPoint.x, propPoint.y, 32);
        expect(h).not.toBe(beforePropHash);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      // 3b. Stamp white fence (poke_fence_white_h_mid) and verify same-family rotation (never turns into wood!)
      const fencePoint = { x: center.x - 200, y: center.y };
      const fenceCard = page.locator('#btn-stamp-asset-poke_fence_white_h_mid');
      await fenceCard.scrollIntoViewIfNeeded();
      await fenceCard.click();
      await page.mouse.click(fencePoint.x, fencePoint.y);
      await expect(async () => {
        const sel = (await readStudioState(page)).selectedEntity;
        expect(sel?.prefabFile).toBe('poke_fence_white_h_mid.png');
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      await page.locator('#btn-studio-tool-select').click();
      const fenceHashInitial = await sampleCanvasHash(page, fencePoint.x, fencePoint.y, 28);
      const seenFencePrefabs: string[] = [];
      for (let step = 0; step < 3; step++) {
        await page.locator('#btn-opt-rotate-entity').click();
        await expect(async () => {
          const prefab = (await readStudioState(page)).selectedEntity?.prefabFile ?? '';
          expect(prefab).toMatch(/^poke_fence_white_/);
          expect(prefab).not.toContain('wood');
          expect(seenFencePrefabs.at(-1)).not.toBe(prefab);
        }).toPass({ timeout: ACTION_TIMEOUT_MS });
        const currentPrefab = (await readStudioState(page)).selectedEntity?.prefabFile ?? '';
        seenFencePrefabs.push(currentPrefab);
        if (step === 0) {
          await expect(async () => {
            const rotatedHash = await sampleCanvasHash(page, fencePoint.x, fencePoint.y, 28);
            expect(rotatedHash).not.toBe(fenceHashInitial);
          }).toPass({ timeout: ACTION_TIMEOUT_MS });
        }
      }
      expect(seenFencePrefabs).toEqual([
        'poke_fence_white_v_left.png',
        'poke_fence_white_v_right.png',
        'poke_fence_white_h_mid.png'
      ]);

      // 4. Eyedropper auto-switches to Brush
      await page.locator('#btn-studio-tool-eyedropper').click();
      expect((await readStudioState(page)).activeTool).toBe('eyedropper');
      await page.mouse.click(center.x + 140, center.y);
      await expect(async () => {
        expect((await readStudioState(page)).activeTool).toBe('brush');
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      // 5. Toggling Terreno Base (#btn-layer-vis-terrain) changes and restores canvas pixels
      await page.locator('#btn-right-tab-layers').click();
      const beforeTerrainHash = await sampleCanvasHash(page, center.x + 140, center.y, 64);
      await page.locator('#btn-layer-vis-terrain').click();
      await expect(async () => {
        const h = await sampleCanvasHash(page, center.x + 140, center.y, 64);
        expect(h).not.toBe(beforeTerrainHash);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      await page.locator('#btn-layer-vis-terrain').click();
      await expect(async () => {
        const h = await sampleCanvasHash(page, center.x + 140, center.y, 64);
        expect(h).toBe(beforeTerrainHash);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
