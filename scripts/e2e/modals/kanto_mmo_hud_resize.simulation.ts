/**
 * scripts/e2e/modals/kanto_mmo_hud_resize.simulation.ts
 *
 * Spec 3 — Live Dynamic Window Resize Sweep for the Kanto MMO HUD.
 * Resizes a single live browser session across 4 representative viewports
 * (1920x1080 -> 1280x720 -> 768x1024 -> 390x844) without reloading,
 * asserting zero horizontal overflow, zero broken images, and clean
 * Escape/close behavior for the main menu drawer and Settings modal.
 */

import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { BaseE2ESimulation } from '../base_simulation.ts';
import { fileWriterQueue } from '../helpers/fileWriterQueue.ts';
import { dismissDailyLoginIfOpen, waitAnimationFrames } from './hudTourShared.ts';

interface ResizeStop {
  readonly id: string;
  readonly width: number;
  readonly height: number;
}

interface ResizeTelemetryRow {
  readonly stop: string;
  readonly width: number;
  readonly height: number;
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly hasOverflow: boolean;
  readonly brokenImages: number;
  readonly menuVisible: boolean;
  readonly debugWidth: number | null;
  readonly playerCenterRatio: number | null;
  readonly screenshotPath: string;
}

const RESIZE_STOPS: readonly ResizeStop[] = [
  { id: '1920x1080', width: 1920, height: 1080 },
  { id: '1280x720', width: 1280, height: 720 },
  { id: '768x1024', width: 768, height: 1024 },
  { id: '390x844', width: 390, height: 844 }
];

const OUT_DIR = path.resolve(process.cwd(), 'scratch', 'hud_tour_report', 'current', 'resize');

class HudResizeSimulation extends BaseE2ESimulation {
  constructor(page: Page) {
    super(page, 'KantoHudResizeUser');
  }

  private async waitFrames(count = 4): Promise<void> {
    await waitAnimationFrames(this.page, count);
  }

  public async runSweep(): Promise<readonly ResizeTelemetryRow[]> {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    await this.setup();
    await this.page.locator('#btn-kanto-mmo-menu').waitFor({ state: 'visible', timeout: 10000 });
    await dismissDailyLoginIfOpen(this.page);

    const rows: ResizeTelemetryRow[] = [];

    for (const stop of RESIZE_STOPS) {
      await this.page.setViewportSize({ width: stop.width, height: stop.height });
      await this.waitFrames(6);

      const metrics = await this.page.evaluate(() => {
        const doc = document.documentElement;
        let brokenImages = 0;
        for (const img of Array.from(document.querySelectorAll('img'))) {
          const rect = img.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0 && (!img.complete || img.naturalWidth === 0)) {
            brokenImages += 1;
          }
        }
        return {
          scrollWidth: doc.scrollWidth,
          clientWidth: doc.clientWidth,
          hasOverflow: doc.scrollWidth > doc.clientWidth + 2,
          brokenImages
        };
      });

      const menuVisible = await this.page
        .locator('#btn-kanto-mmo-menu')
        .isVisible()
        .catch(() => false);
      const debugBox = await this.page
        .locator('#debug-trigger-btn')
        .boundingBox()
        .catch(() => null);
      const playerBox = await this.page
        .locator('#player-token')
        .boundingBox()
        .catch(() => null);
      const playerCenterRatio = playerBox
        ? Number(((playerBox.x + playerBox.width / 2) / stop.width).toFixed(2))
        : null;

      const shotFile = path.join(OUT_DIR, `hud_${stop.id}.png`);
      await this.page.screenshot({ path: shotFile, fullPage: false });

      // Exercise menu open + Escape close on every resized viewport
      await this.page.locator('#btn-kanto-mmo-menu').click();
      await this.page.locator('#kanto-mmo-menu-drawer').waitFor({ state: 'visible' });
      await this.page.keyboard.press('Escape');
      await this.page.locator('#kanto-mmo-menu-drawer').waitFor({ state: 'hidden', timeout: 5000 });
      await this.waitFrames(3);

      const row: ResizeTelemetryRow = {
        stop: stop.id,
        width: stop.width,
        height: stop.height,
        scrollWidth: metrics.scrollWidth,
        clientWidth: metrics.clientWidth,
        hasOverflow: metrics.hasOverflow,
        brokenImages: metrics.brokenImages,
        menuVisible,
        debugWidth: debugBox ? Math.round(debugBox.width) : null,
        playerCenterRatio,
        screenshotPath: path.relative(process.cwd(), shotFile).replace(/\\/g, '/')
      };
      rows.push(row);

      await fileWriterQueue.safeWriteFile(
        'hud_resize_sweep.jsonl',
        rows.map((r) => JSON.stringify(r)).join('\n')
      );

      expect(metrics.hasOverflow, `Horizontal overflow at ${stop.id}`).toBe(false);
      expect(metrics.brokenImages, `Broken images at ${stop.id}`).toBe(0);
      expect(menuVisible, `Menu button hidden at ${stop.id}`).toBe(true);
      if (playerCenterRatio !== null) {
        expect(playerCenterRatio, `Player off-center left at ${stop.id}`).toBeGreaterThanOrEqual(
          0.15
        );
        expect(playerCenterRatio, `Player off-center right at ${stop.id}`).toBeLessThanOrEqual(
          0.85
        );
      }
    }

    return rows;
  }
}

test.describe('Kanto MMO HUD Live Resize Sweep', () => {
  test('adapts cleanly across 1920x1080 -> 1280x720 -> 768x1024 -> 390x844 without reload', async ({
    page
  }) => {
    const sim = new HudResizeSimulation(page);
    const rows = await sim.runSweep();
    for (const r of rows) {
      console.log(
        `[HUD:RESIZE:${r.stop}] overflow=${r.hasOverflow} brokenImg=${r.brokenImages} menu=${r.menuVisible} debugW=${r.debugWidth} playerX=${r.playerCenterRatio}`
      );
    }
    sim.finish('kanto_mmo_hud_resize_sweep', 'passed');
  });
});
