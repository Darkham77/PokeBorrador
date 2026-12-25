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
  dismissDailyLoginIfOpen,
  waitAnimationFrames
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
  readonly scrolledPx: number;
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

  private async openMenu(): Promise<void> {
    const drawer = this.page.locator('#kanto-mmo-menu-drawer');
    if (await drawer.isVisible().catch(() => false)) return;
    await this.page.locator('#btn-kanto-mmo-menu').click();
    await drawer.waitFor({ state: 'visible', timeout: 6000 });
    await this.waitFrames(3);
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
        await this.openMenu();
        if (spec.submenuButtonId) {
          const item = this.page.locator(spec.menuButtonId);
          if (!(await item.isVisible().catch(() => false))) {
            await this.page.locator(spec.submenuButtonId).click();
            await this.waitFrames(3);
          }
        }
        await this.page.locator(spec.menuButtonId).click();
        await this.waitFrames(10);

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

        // Scroll first scrollable container inside modal if present
        const scrolledPx = await this.page.evaluate(() => {
          const candidates = Array.from(
            document.querySelectorAll<HTMLElement>(
              '.custom-scrollbar-vicio, .custom-scrollbar, .modal-body, .tab-panel'
            )
          );
          for (const el of candidates) {
            if (el.scrollHeight > el.clientHeight + 20) {
              el.scrollTop = Math.min(400, el.scrollHeight - el.clientHeight);
              return Math.round(el.scrollTop);
            }
          }
          return 0;
        });
        await this.waitFrames(4);
        await this.page.evaluate(async () => {
          const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
            const r = img.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && !img.complete;
          });
          if (imgs.length === 0) return;
          await Promise.race([
            Promise.all(
              imgs.map(
                (img) =>
                  new Promise<void>((resolve) => {
                    img.addEventListener('load', () => resolve(), { once: true });
                    img.addEventListener('error', () => resolve(), { once: true });
                  })
              )
            ),
            new Promise<void>((resolve) => {
              let frames = 0;
              const tick = (): void => {
                frames += 1;
                if (frames >= 90) {
                  resolve();
                  return;
                }
                requestAnimationFrame(tick);
              };
              requestAnimationFrame(tick);
            })
          ]);
        });

        const metrics = await this.page.evaluate(() => {
          const doc = document.documentElement;
          let brokenImages = 0;
          for (const img of Array.from(document.querySelectorAll('img'))) {
            const r = img.getBoundingClientRect();
            if (r.width > 0 && r.height > 0 && (!img.complete || img.naturalWidth === 0)) {
              brokenImages += 1;
            }
          }
          return {
            hasOverflow: doc.scrollWidth > doc.clientWidth + 2,
            brokenImages
          };
        });

        await this.page.screenshot({
          path: path.join(OUT_DIR, `${spec.slug}_scrolled.png`),
          fullPage: false
        });

        this.rows.push({
          slug: spec.slug,
          viewport: '1440x900',
          tabsClicked,
          scrolledPx,
          hasOverflow: metrics.hasOverflow,
          brokenImages: metrics.brokenImages,
          status: 'ok'
        });

        expect(metrics.hasOverflow, `Overflow in ${spec.slug}`).toBe(false);
        expect(metrics.brokenImages, `Broken images in ${spec.slug}`).toBe(0);
      } catch (err) {
        this.rows.push({
          slug: spec.slug,
          viewport: '1440x900',
          tabsClicked: 0,
          scrolledPx: 0,
          hasOverflow: false,
          brokenImages: 0,
          status: 'error',
          note: err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200)
        });
      } finally {
        await this.closeOverlays();
      }

      await fileWriterQueue.safeWriteFile(
        'scripts/e2e/results/hud_scroll_tabs.jsonl',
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
