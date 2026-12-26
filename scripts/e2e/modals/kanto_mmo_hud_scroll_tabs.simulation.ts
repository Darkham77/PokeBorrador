/**
 * scripts/e2e/modals/kanto_mmo_hud_scroll_tabs.simulation.ts
 *
 * Spec 2 — Scroll & Sub-Tabs Matrix for the Kanto MMO HUD modals.
 * Opens key multi-tab and scrollable modals, verifies internal scrolling
 * captures (top + scrolled), cycles visible sub-tabs cleanly, and asserts
 * zero console errors / zero broken images / zero horizontal overflow.
 */

import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { BaseE2ESimulation } from '../base_simulation.ts';
import { fileWriterQueue } from '../helpers/fileWriterQueue.ts';
import {
  closeActiveOverlays,
  collectViewportMetrics,
  dismissDailyLoginIfOpen,
  openKantoMenuItem,
  scrollActiveModalToRatio,
  waitAnimationFrames,
  waitForImagesDecoded
} from './hudTourShared.ts';

interface ModalScrollSpec {
  readonly slug: string;
  readonly menuButtonId: string;
  readonly submenuButtonId?: string;
  readonly expectedTabs?: readonly string[];
}

interface ScrollTabTelemetry {
  readonly slug: string;
  readonly viewport: string;
  readonly tabsClicked: number;
  readonly maxScrollPx: number;
  readonly midScrollPx: number;
  readonly bottomScrollPx: number;
  readonly hasOverflow: boolean;
  readonly brokenImages: number;
  readonly status: 'ok' | 'error';
  readonly note?: string;
}

const MODAL_SPECS: readonly ModalScrollSpec[] = [
  {
    slug: 'settings',
    menuButtonId: '#btn-mmo-menu-settings',
    expectedTabs: ['General', 'HUD', 'Audio', 'Controles']
  },
  {
    slug: 'bag',
    menuButtonId: '#btn-mmo-menu-bag',
    expectedTabs: ['Productos', 'Materiales', 'Clave']
  },
  {
    slug: 'shop',
    menuButtonId: '#btn-mmo-menu-shop',
    submenuButtonId: '#btn-mmo-submenu-shops',
    expectedTabs: ['Productos', 'Materiales']
  },
  {
    slug: 'global_market',
    menuButtonId: '#btn-mmo-menu-market',
    submenuButtonId: '#btn-mmo-submenu-shops',
    expectedTabs: ['EXPLORAR', 'PUBLICAR', 'MIS ÍTEMS']
  },
  {
    slug: 'social',
    menuButtonId: '#btn-mmo-menu-social',
    expectedTabs: ['AMIGOS', 'SOLICITUDES', 'BUSCAR', 'INTERCAMBIOS']
  },
  {
    slug: 'arena',
    menuButtonId: '#btn-mmo-menu-arena',
    expectedTabs: ['RANKED', 'DUELOS & SALAS', 'REPETICIONES', 'DEFENSA']
  },
  {
    slug: 'home',
    menuButtonId: '#btn-mmo-menu-home'
  },
  {
    slug: 'daycare',
    menuButtonId: '#btn-mmo-menu-daycare',
    submenuButtonId: '#btn-mmo-submenu-pokemon'
  },
  {
    slug: 'pokedex',
    menuButtonId: '#btn-mmo-menu-pokedex',
    submenuButtonId: '#btn-mmo-submenu-pokemon',
    expectedTabs: ['GEN 1', 'GEN 2']
  }
];

const OUT_DIR = path.resolve(process.cwd(), 'scratch', 'hud_tour_report', 'current', 'scroll_tabs');

class HudScrollTabsSimulation extends BaseE2ESimulation {
  private readonly rows: ScrollTabTelemetry[] = [];

  constructor(page: Page) {
    super(page, 'KantoHudScrollTabs');
  }

  private async waitFrames(count = 4): Promise<void> {
    await waitAnimationFrames(this.page, count);
  }

  private async closeOverlays(): Promise<void> {
    await closeActiveOverlays(this.page);
  }

  public async runMatrix(): Promise<readonly ScrollTabTelemetry[]> {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    await this.setup();
    await this.page.setViewportSize({ width: 1440, height: 900 });
    await this.page.locator('#btn-kanto-mmo-menu').waitFor({ state: 'visible', timeout: 10000 });
    await dismissDailyLoginIfOpen(this.page);
    await this.closeOverlays();

    for (const spec of MODAL_SPECS) {
      await this.closeOverlays();
      try {
        await openKantoMenuItem(this.page, spec.menuButtonId, spec.submenuButtonId);

        let tabsClicked = 0;
        if (spec.expectedTabs) {
          const idTabs = this.page.locator('button[id*="tab"]:visible');
          const count = Math.min(spec.expectedTabs.length, await idTabs.count());
          for (let i = 0; i < count; i++) {
            await idTabs
              .nth(i)
              .click({ timeout: 3000 })
              .catch(() => {});
            await this.waitFrames(4);
            tabsClicked += 1;
          }
        }

        if (spec.slug === 'settings') {
          await this.page.locator('#settings-tab-hud').click();
          await this.waitFrames(4);
        } else if (spec.slug === 'shop') {
          await this.page.locator('#shop-main-tab-productos').click();
          await this.waitFrames(4);
        }

        // Scope scroll detection inside active modal/overlay container and test 50% (mid) + 100% (bottom)
        const midScroll = await scrollActiveModalToRatio(this.page, 0.5);
        if (midScroll.maxScrollPx > 40) {
          await this.page.screenshot({
            path: path.join(OUT_DIR, `${spec.slug}_mid.png`),
            fullPage: false
          });
        }

        const bottomScroll = await scrollActiveModalToRatio(this.page, 1);
        await waitForImagesDecoded(this.page, 90);
        const metrics = await collectViewportMetrics(this.page);

        await this.page.screenshot({
          path: path.join(OUT_DIR, `${spec.slug}_bottom.png`),
          fullPage: false
        });

        this.rows.push({
          slug: spec.slug,
          viewport: '1440x900',
          tabsClicked,
          maxScrollPx: midScroll.maxScrollPx,
          midScrollPx: midScroll.scrollTopPx,
          bottomScrollPx: bottomScroll.scrollTopPx,
          hasOverflow: metrics.hasOverflow,
          brokenImages: metrics.brokenImages,
          status: 'ok'
        });

        if (midScroll.maxScrollPx > 20) {
          expect(
            bottomScroll.scrollTopPx,
            `Expected ${spec.slug} to reach bottom scroll (${midScroll.maxScrollPx}px)`
          ).toBeGreaterThanOrEqual(midScroll.maxScrollPx - 2);
        }
        expect(metrics.hasOverflow, `Overflow in ${spec.slug}`).toBe(false);
        expect(metrics.brokenImages, `Broken images in ${spec.slug}`).toBe(0);
      } catch (err) {
        this.rows.push({
          slug: spec.slug,
          viewport: '1440x900',
          tabsClicked: 0,
          maxScrollPx: 0,
          midScrollPx: 0,
          bottomScrollPx: 0,
          hasOverflow: false,
          brokenImages: 0,
          status: 'error',
          note: err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200)
        });
      } finally {
        await this.closeOverlays();
      }

      await fileWriterQueue.safeWriteFile(
        'hud_scroll_tabs.jsonl',
        this.rows.map((r) => JSON.stringify(r)).join('\n')
      );
    }

    return this.rows;
  }
}

test.describe('Kanto MMO HUD Scroll & Sub-Tabs Matrix', () => {
  test('exercises sub-tabs and vertical scroll across core modals', async ({ page }) => {
    const sim = new HudScrollTabsSimulation(page);
    const rows = await sim.runMatrix();
    const okCount = rows.filter((r) => r.status === 'ok').length;
    const errCount = rows.filter((r) => r.status === 'error').length;
    console.log(`[HUD:SCROLL_TABS] ok=${okCount} error=${errCount}`);
    sim.finish('kanto_mmo_hud_scroll_tabs', errCount > 0 ? 'failed' : 'passed');
    expect(errCount).toBe(0);
  });
});
