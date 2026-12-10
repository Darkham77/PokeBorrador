import { expect, test, type Browser, type Page } from '@playwright/test';

const DESKTOP_VIEWPORT = { width: 1440, height: 900 } as const;
const MOBILE_PORTRAIT_VIEWPORT = { width: 390, height: 844 } as const;
const MOBILE_LANDSCAPE_VIEWPORT = { width: 844, height: 390 } as const;
const CROQUIS_KANTO_PATH = '/test_aventura/index.html?tool=kanto';
const ACTION_TIMEOUT_MS = 10000 as const;
const MIN_TOUCH_TARGET_PX = 40 as const;
const VIEWPORT_CLIP_TOLERANCE_PX = 2 as const;

const ARTIFACT_DIR = 'C:/Users/Ro/.gemini/antigravity/brain/4543baac-ed16-4c8d-8c0f-35ceaaf424e3';
const DESKTOP_SCREENSHOT_PATH = `${ARTIFACT_DIR}/croquis_desktop.png`;
const MOBILE_PORTRAIT_SCREENSHOT_PATH = `${ARTIFACT_DIR}/croquis_mobile_portrait_modal.png`;
const MOBILE_LANDSCAPE_SCREENSHOT_PATH = `${ARTIFACT_DIR}/croquis_mobile_landscape.png`;

interface BoundingRectSnapshot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly right: number;
  readonly bottom: number;
}

interface PiniaExportableStore {
  readonly exportProjectJson?: () => string;
  readonly isRenderingTiles?: boolean;
  readonly isGenerating?: boolean;
}

interface VueAppRootElement extends Element {
  readonly __vue_app__?: {
    readonly config?: {
      readonly globalProperties?: {
        readonly $pinia?: {
          readonly _s?: Map<string, PiniaExportableStore>;
        };
      };
    };
  };
}

interface PageGuardState {
  readonly errors: string[];
  readonly tailwindRequests: string[];
}

function attachNetworkAndErrorGuards(page: Page): PageGuardState {
  const errors: string[] = [];
  const tailwindRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('tailwindcss.com')) {
      tailwindRequests.push(req.url());
    }
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('favicon.ico')) {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  return { errors, tailwindRequests };
}

async function waitForCroquisReady(page: Page): Promise<void> {
  await expect(page.locator('#btn-header-location')).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
  await expect(async () => {
    const locText = (await page.locator('#btn-header-location').textContent()) ?? '';
    expect(locText).not.toContain('Cargando');
    expect(locText.trim().length).toBeGreaterThan(0);
    const neighborCount = await page.locator('button[id^="btn-neighbor-"]').count();
    expect(neighborCount).toBeGreaterThan(0);
    const isReady = await page.evaluate(() => {
      const appEl = document.querySelector<VueAppRootElement>('#app');
      const piniaMap = appEl?.__vue_app__?.config?.globalProperties?.$pinia?._s;
      const store = piniaMap?.get('regionalContinentStudio');
      return !store?.isGenerating;
    });
    expect(isReady).toBe(true);
  }).toPass({ timeout: ACTION_TIMEOUT_MS });
}

async function dismissAlertIfVisible(page: Page): Promise<void> {
  const closeBtn = page.locator('#btn-alert-close');
  await expect(closeBtn).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
  await closeBtn.click();
  await expect(page.locator('#adv-alert-modal')).toBeHidden({ timeout: ACTION_TIMEOUT_MS });
}

function doRectsOverlap(a: BoundingRectSnapshot, b: BoundingRectSnapshot): boolean {
  return a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
}

async function readElementRect(page: Page, selector: string): Promise<BoundingRectSnapshot | null> {
  return await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return null;
    return {
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      right: r.right,
      bottom: r.bottom
    };
  }, selector);
}

async function assertModalAboveHeaderAndUnclipped(
  page: Page,
  modalId: string,
  viewportHeight: number
): Promise<void> {
  const modalRoot = page.locator(`#${modalId}`);
  await expect(modalRoot).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
  await expect(async () => {
    const opacity = await page.evaluate((id) => {
      const el = document.getElementById(id);
      if (!el) return 0;
      const card = el.querySelector('.base-modal-card, .modal-card, [role="dialog"]') ?? el;
      return Number.parseFloat(getComputedStyle(card).opacity || '0');
    }, modalId);
    expect(opacity).toBeGreaterThanOrEqual(0.99);
  }).toPass({ timeout: ACTION_TIMEOUT_MS });
  const metrics = await page.evaluate((id) => {
    const resolveEffectiveZIndex = (startEl: Element | null): number => {
      let cur: Element | null = startEl;
      let maxZ = 0;
      while (cur && cur !== document.documentElement) {
        const parsed = Number.parseInt(getComputedStyle(cur).zIndex || '', 10);
        if (Number.isFinite(parsed) && parsed > maxZ) {
          maxZ = parsed;
        }
        cur = cur.parentElement;
      }
      return maxZ;
    };

    const el = document.getElementById(id);
    const header = document.querySelector('.suite-header');
    const card = el?.querySelector('.base-modal-card, .modal-card, [role="dialog"]') ?? el;
    const rect = card?.getBoundingClientRect();
    return {
      modalZ: resolveEffectiveZIndex(el),
      headerZ: resolveEffectiveZIndex(header),
      rect: rect
        ? {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            right: rect.right,
            bottom: rect.bottom
          }
        : null
    };
  }, modalId);

  expect(metrics.rect, `Expected visible bounding box for #${modalId}`).not.toBeNull();
  expect(metrics.modalZ).toBeGreaterThanOrEqual(metrics.headerZ);
  expect(metrics.rect!.y).toBeGreaterThanOrEqual(-VIEWPORT_CLIP_TOLERANCE_PX);
  expect(metrics.rect!.bottom).toBeLessThanOrEqual(viewportHeight + VIEWPORT_CLIP_TOLERANCE_PX);
}

test.describe('Croquis Kanto Adventure E2E (Desktop + Mobile Portrait & Landscape)', () => {
  test('Desktop (1440x900): navigation, HM gating, Debug/Radar modals, JSON import, zero Tailwind CDN', async ({
    browser
  }) => {
    const context = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
    const page = await context.newPage();
    const guards = attachNetworkAndErrorGuards(page);

    try {
      await page.goto(CROQUIS_KANTO_PATH, { waitUntil: 'domcontentloaded' });
      await waitForCroquisReady(page);

      const initialLocation =
        (await page.locator('#btn-header-location').textContent())?.trim() ?? '';
      expect(initialLocation).toContain('Pueblo Paleta');

      await page.screenshot({ path: DESKTOP_SCREENSHOT_PATH, fullPage: false });

      // 1. HM Route Gating: locked neighbor triggers #adv-alert-modal, Surf in #adv-inventory-modal unlocks it
      const lockedNeighbor = page.locator('button[id^="btn-neighbor-"].is-locked').first();
      await expect(lockedNeighbor).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
      const lockedNeighborId = await lockedNeighbor.getAttribute('id');
      expect(lockedNeighborId).toBeTruthy();

      await lockedNeighbor.click();
      await expect(page.locator('#adv-alert-modal')).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
      await dismissAlertIfVisible(page);

      await page.locator('#btn-header-inventory').click();
      await assertModalAboveHeaderAndUnclipped(
        page,
        'adv-inventory-modal',
        DESKTOP_VIEWPORT.height
      );
      const surfCheckbox = page.locator('#adventure-inventory-modal-input-hm-surf');
      await surfCheckbox.check();
      await expect(surfCheckbox).toBeChecked();
      await page.locator('#adventure-inventory-modal-btn-cerrar-equipo').click();
      await expect(page.locator('#adv-inventory-modal')).toBeHidden({ timeout: ACTION_TIMEOUT_MS });

      await expect(page.locator(`#${lockedNeighborId!}`)).not.toHaveClass(/is-locked/, {
        timeout: ACTION_TIMEOUT_MS
      });

      // 2. Adjacent zone travel updates #travel-floating-progress & #btn-header-location
      const northNeighbor = page
        .locator('.pokedex-orbit-group.north button[id^="btn-neighbor-"]')
        .first();
      await expect(northNeighbor).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
      await northNeighbor.click();

      await expect(async () => {
        const nextLoc = (await page.locator('#btn-header-location').textContent())?.trim() ?? '';
        expect(nextLoc).not.toBe(initialLocation);
      }).toPass({ timeout: ACTION_TIMEOUT_MS });

      // Wait for travel progress bar to finish and parked HUD to return
      await expect(page.locator('#travel-floating-progress')).toBeHidden({
        timeout: ACTION_TIMEOUT_MS
      });
      await expect(page.locator('button[id^="btn-neighbor-"]').first()).toBeVisible({
        timeout: ACTION_TIMEOUT_MS
      });

      // 3. Debug Modal: Discover All + Force Swarm -> #adv-swarm-alert visible
      await page.locator('#btn-debug').click();
      await assertModalAboveHeaderAndUnclipped(page, 'adv-debug-modal', DESKTOP_VIEWPORT.height);
      await page.locator('#adventure-debug-modal-btn-descubrir-todo-kanto').click();
      await dismissAlertIfVisible(page);

      await page.locator('#btn-debug').click();
      await expect(page.locator('#adv-debug-modal')).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
      await page.locator('#adventure-debug-modal-btn-forzar-enjambre').click();
      await dismissAlertIfVisible(page);
      await expect(page.locator('#adv-swarm-alert')).toBeVisible({ timeout: ACTION_TIMEOUT_MS });

      // 4. Radar Modal: city jump closes modal cleanly
      await page.locator('#btn-radar').click();
      await assertModalAboveHeaderAndUnclipped(page, 'adv-radar-modal', DESKTOP_VIEWPORT.height);
      const firstRadarCity = page.locator('button[id^="btn-radar-city-"]').first();
      await expect(firstRadarCity).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
      await firstRadarCity.click();
      await expect(page.locator('#adv-radar-modal')).toBeHidden({ timeout: ACTION_TIMEOUT_MS });

      // 5. Debug Hard Reset clears swarm and returns to start location
      await page.locator('#btn-debug').click();
      await expect(page.locator('#adv-debug-modal')).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
      await page.locator('#adventure-debug-modal-btn-borrar-partida').click();
      await dismissAlertIfVisible(page);
      await expect(page.locator('#adv-swarm-alert')).toBeHidden({ timeout: ACTION_TIMEOUT_MS });
      await expect(page.locator('#btn-header-location')).toContainText('Pueblo Paleta', {
        timeout: ACTION_TIMEOUT_MS
      });

      // 6. External JSON Upload via #input-adventure-import-json
      const exportedJson = await page.evaluate(() => {
        const appEl = document.querySelector<VueAppRootElement>('#app');
        const piniaMap = appEl?.__vue_app__?.config?.globalProperties?.$pinia?._s;
        const store = piniaMap?.get('regionalContinentStudio');
        const raw = store?.exportProjectJson?.();
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        parsed.name = 'E2E Croquis JSON';
        return JSON.stringify(parsed);
      });
      expect(exportedJson).not.toBeNull();

      await page.locator('#input-adventure-import-json').setInputFiles({
        name: 'e2e_croquis_kanto.json',
        mimeType: 'application/json',
        buffer: Buffer.from(exportedJson!, 'utf-8')
      });

      await expect(page.locator('.kanto-title-text')).toContainText(/E2E Croquis JSON/i, {
        timeout: ACTION_TIMEOUT_MS
      });
      await waitForCroquisReady(page);

      expect(guards.tailwindRequests).toEqual([]);
      expect(guards.errors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  interface MobileViewportRunOptions {
    readonly viewport: { readonly width: number; readonly height: number };
    readonly screenshotPath: string;
    readonly captureInsideInventoryModal: boolean;
    readonly checkToolsVsEastArrows: boolean;
  }

  async function verifyMobileCroquisViewport(
    browser: Browser,
    options: MobileViewportRunOptions
  ): Promise<void> {
    const context = await browser.newContext({
      viewport: options.viewport,
      hasTouch: true,
      isMobile: true
    });
    const page = await context.newPage();
    const guards = attachNetworkAndErrorGuards(page);

    try {
      await page.goto(CROQUIS_KANTO_PATH, { waitUntil: 'domcontentloaded' });
      await waitForCroquisReady(page);

      const overflowCheck = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth
      }));
      expect(overflowCheck.scrollWidth).toBeLessThanOrEqual(overflowCheck.clientWidth);

      const invBtnRect = await readElementRect(page, '#btn-header-inventory');
      expect(invBtnRect).not.toBeNull();
      expect(invBtnRect!.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
      expect(invBtnRect!.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);

      const headerRect = await readElementRect(page, '.kanto-header');
      const northRect = await readElementRect(page, '.pokedex-orbit-group.north');
      expect(headerRect).not.toBeNull();
      if (northRect) {
        expect(doRectsOverlap(headerRect!, northRect)).toBe(false);
      }

      if (options.checkToolsVsEastArrows) {
        const toolsRect = await readElementRect(page, '#floating-tools');
        const eastRect = await readElementRect(page, '.pokedex-orbit-group.east');
        expect(toolsRect).not.toBeNull();
        if (eastRect) {
          expect(doRectsOverlap(toolsRect!, eastRect)).toBe(false);
        }
      }

      if (!options.captureInsideInventoryModal) {
        await page.screenshot({ path: options.screenshotPath, fullPage: false });
      }

      const modalChecks = [
        {
          trigger: '#btn-header-inventory',
          modalId: 'adv-inventory-modal',
          closeBtn: '#adventure-inventory-modal-btn-cerrar-equipo',
          captureScreenshot: options.captureInsideInventoryModal
        },
        {
          trigger: '#btn-debug',
          modalId: 'adv-debug-modal',
          closeBtn: '#adventure-debug-modal-btn-cerrar-debug',
          captureScreenshot: false
        },
        {
          trigger: '#btn-radar',
          modalId: 'adv-radar-modal',
          closeBtn: '#btn-radar-close',
          captureScreenshot: false
        }
      ] as const;

      for (const check of modalChecks) {
        await page.locator(check.trigger).tap();
        await assertModalAboveHeaderAndUnclipped(page, check.modalId, options.viewport.height);
        if (check.captureScreenshot) {
          await page.screenshot({ path: options.screenshotPath, fullPage: false });
        }
        await page.locator(check.closeBtn).tap();
        await expect(page.locator(`#${check.modalId}`)).toBeHidden({ timeout: ACTION_TIMEOUT_MS });
      }

      expect(guards.tailwindRequests).toEqual([]);
      expect(guards.errors).toEqual([]);
    } finally {
      await context.close();
    }
  }

  test('Mobile Portrait (390x844): zero overflow, 40px+ touch targets, non-overlapping arrows & BaseModals', async ({
    browser
  }) => {
    await verifyMobileCroquisViewport(browser, {
      viewport: MOBILE_PORTRAIT_VIEWPORT,
      screenshotPath: MOBILE_PORTRAIT_SCREENSHOT_PATH,
      captureInsideInventoryModal: true,
      checkToolsVsEastArrows: false
    });
  });

  test('Mobile Landscape (844x390): zero overflow, floating-tools vs east arrows, BaseModals unclipped', async ({
    browser
  }) => {
    await verifyMobileCroquisViewport(browser, {
      viewport: MOBILE_LANDSCAPE_VIEWPORT,
      screenshotPath: MOBILE_LANDSCAPE_SCREENSHOT_PATH,
      captureInsideInventoryModal: false,
      checkToolsVsEastArrows: true
    });
  });

  async function verifyOffscreenArrowNoClip(
    page: Page,
    minExpectedPx: number,
    maxExpectedPx: number
  ): Promise<void> {
    const viewportRect = await readElementRect(page, '#map-viewport');
    expect(viewportRect).not.toBeNull();

    // Drag canvas inside viewport bounds far enough to move Red completely off-screen
    const dragStartX = viewportRect!.x + viewportRect!.width * 0.8;
    const dragEndX = viewportRect!.x + viewportRect!.width * 0.1;
    const dragStartY = viewportRect!.y + viewportRect!.height * 0.35;
    const dragEndY = viewportRect!.y + viewportRect!.height * 0.75;
    for (let i = 0; i < 4; i++) {
      await page.mouse.move(dragStartX, dragStartY);
      await page.mouse.down();
      await page.mouse.move(dragEndX, dragEndY, { steps: 6 });
      await page.mouse.up();
    }

    const pointerBtn = page.locator('#btn-offscreen-player-pointer');
    await expect(pointerBtn).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
    const btnRect = await readElementRect(page, '#btn-offscreen-player-pointer');
    expect(btnRect).not.toBeNull();
    expect(btnRect!.width).toBeGreaterThanOrEqual(minExpectedPx);
    expect(btnRect!.width).toBeLessThanOrEqual(maxExpectedPx);
    expect(btnRect!.x).toBeGreaterThanOrEqual(viewportRect!.x - VIEWPORT_CLIP_TOLERANCE_PX);
    expect(btnRect!.right).toBeLessThanOrEqual(viewportRect!.right + VIEWPORT_CLIP_TOLERANCE_PX);
    expect(btnRect!.y).toBeGreaterThanOrEqual(viewportRect!.y - VIEWPORT_CLIP_TOLERANCE_PX);
    expect(btnRect!.bottom).toBeLessThanOrEqual(viewportRect!.bottom + VIEWPORT_CLIP_TOLERANCE_PX);

    // Click indicator to re-center on Red
    await pointerBtn.click();
    await expect(pointerBtn).toBeHidden({ timeout: ACTION_TIMEOUT_MS });
  }

  test('Desktop & Mobile: enlarged off-screen arrow, centered/zoom-toggled travel buttons, red/black beacon', async ({
    browser
  }) => {
    // 1. Desktop (1440x900) verification
    const desktopCtx = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
    const desktopPage = await desktopCtx.newPage();
    const desktopGuards = attachNetworkAndErrorGuards(desktopPage);

    try {
      await desktopPage.goto(CROQUIS_KANTO_PATH, { waitUntil: 'domcontentloaded' });
      await waitForCroquisReady(desktopPage);

      // Assert symmetric N/S travel button centering around .adventure-rider-layer without overlap
      const assertButtonsCenteredAroundPlayer = async (): Promise<void> => {
        const playerRect = await readElementRect(desktopPage, '.adventure-rider-layer');
        const northRect = await readElementRect(desktopPage, '.pokedex-orbit-group.north');
        const southRect = await readElementRect(desktopPage, '.pokedex-orbit-group.south');
        expect(playerRect).not.toBeNull();
        expect(northRect).not.toBeNull();
        expect(southRect).not.toBeNull();
        expect(doRectsOverlap(playerRect!, northRect!)).toBe(false);
        expect(doRectsOverlap(playerRect!, southRect!)).toBe(false);
        const northGap = playerRect!.y - northRect!.bottom;
        const southGap = southRect!.y - playerRect!.bottom;
        expect(northGap).toBeGreaterThanOrEqual(0);
        expect(southGap).toBeGreaterThanOrEqual(0);
        expect(Math.abs(northGap - southGap)).toBeLessThanOrEqual(18);
      };

      await assertButtonsCenteredAroundPlayer();

      // Zoom in 3x and verify travel buttons stay centered and never overlap Red
      for (let i = 0; i < 3; i++) {
        await desktopPage.locator('#btn-adventure-zoom-in').click();
      }
      await assertButtonsCenteredAroundPlayer();

      // Zoom out past ORBIT_BUTTONS_MIN_ZOOM & LOD detail threshold -> travel buttons hide & red/black beacon activates
      for (let i = 0; i < 10; i++) {
        await desktopPage.locator('#btn-adventure-zoom-out').click();
      }
      await expect(desktopPage.locator('.pokedex-orbit-nav')).toBeHidden({
        timeout: ACTION_TIMEOUT_MS
      });
      await expect(desktopPage.locator('.adventure-player-scaler.is-continent-beacon')).toBeVisible(
        { timeout: ACTION_TIMEOUT_MS }
      );

      const beaconStyle = await desktopPage.evaluate(() => {
        const el = document.querySelector('.adventure-player-scaler.is-continent-beacon');
        if (!el) return null;
        const cs = getComputedStyle(el);
        return {
          backgroundColor: cs.backgroundColor,
          borderTopColor: cs.borderTopColor,
          borderRadius: cs.borderRadius
        };
      });
      expect(beaconStyle).not.toBeNull();
      expect(beaconStyle!.backgroundColor).toBe('rgb(0, 0, 0)');
      expect(beaconStyle!.borderTopColor).toMatch(/^rgb\(255,\s*69,\s*58\)$/);

      // Zoom back in -> travel buttons reappear seamlessly
      for (let i = 0; i < 8; i++) {
        await desktopPage.locator('#btn-adventure-zoom-in').click();
      }
      await expect(desktopPage.locator('.pokedex-orbit-nav')).toBeVisible({
        timeout: ACTION_TIMEOUT_MS
      });

      // Off-screen player arrow (~3x on desktop, unclipped)
      await verifyOffscreenArrowNoClip(desktopPage, 96, 136);

      expect(desktopGuards.tailwindRequests).toEqual([]);
      expect(desktopGuards.errors).toEqual([]);
    } finally {
      await desktopCtx.close();
    }

    // 2. Mobile Portrait (390x844) off-screen arrow responsive sizing & zero edge clipping
    const mobileCtx = await browser.newContext({
      viewport: MOBILE_PORTRAIT_VIEWPORT,
      hasTouch: true,
      isMobile: true
    });
    const mobilePage = await mobileCtx.newPage();
    const mobileGuards = attachNetworkAndErrorGuards(mobilePage);

    try {
      await mobilePage.goto(CROQUIS_KANTO_PATH, { waitUntil: 'domcontentloaded' });
      await waitForCroquisReady(mobilePage);
      await verifyOffscreenArrowNoClip(mobilePage, 68, 84);
      expect(mobileGuards.tailwindRequests).toEqual([]);
      expect(mobileGuards.errors).toEqual([]);
    } finally {
      await mobileCtx.close();
    }
  });
});
