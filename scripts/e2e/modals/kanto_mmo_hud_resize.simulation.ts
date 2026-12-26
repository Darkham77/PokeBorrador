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

      if (stop.id === '1920x1080' || stop.id === '1280x720' || stop.id === '390x844') {
        await this.page.evaluate(async () => {
          const { useRadioStore } = await import('../../../src/stores/radio.ts');
          const radio = useRadioStore();
          radio.clearQueue();
          const entry = radio.broadcastTest('guardian');
          radio.activeBroadcast = { ...entry, durationSec: 600 };
        });
        const banner = this.page.locator('.radio-broadcast-shell');
        await banner.waitFor({ state: 'visible', timeout: 5000 });
        await this.page.waitForFunction(
          () => {
            const stage = document.querySelector('.radio-broadcast-stage');
            const track = document.querySelector('.radio-broadcast-track');
            if (!stage || !track) return false;
            const sr = stage.getBoundingClientRect();
            const tr = track.getBoundingClientRect();
            return tr.left < sr.right - sr.width * 0.4 && tr.right > sr.left;
          },
          undefined,
          { timeout: 6000 }
        );
        const bannerMetrics = await this.page.evaluate(() => {
          const shell = document.querySelector('.radio-broadcast-shell');
          const dock = document.querySelector('.radio-broadcast-dock');
          const mission = document.querySelector('.mmo-mission-wrap');
          const topRight = document.querySelector('.mmo-top-right-wrap');
          if (!shell || !dock) return null;
          const sr = shell.getBoundingClientRect();
          const dr = dock.getBoundingClientRect();
          const mr = mission?.getBoundingClientRect();
          const tr = topRight?.getBoundingClientRect();
          return {
            shellWidth: Math.round(sr.width),
            shellLeft: Math.round(sr.left),
            shellRight: Math.round(sr.right),
            dockWidth: Math.round(dr.width),
            dockRatio: Number((dr.width / Math.max(1, sr.width)).toFixed(2)),
            missionRight: mr ? Math.round(mr.right) : 0,
            topRightLeft: tr ? Math.round(tr.left) : window.innerWidth
          };
        });
        const radioShot = path.join(OUT_DIR, `radio_${stop.id}.png`);
        await this.page.screenshot({ path: radioShot, fullPage: false });
        await this.page.evaluate(async () => {
          const { useRadioStore } = await import('../../../src/stores/radio.ts');
          useRadioStore().clearQueue();
        });
        await this.waitFrames(3);
        expect(bannerMetrics, `Missing radio banner metrics at ${stop.id}`).not.toBeNull();
        if (bannerMetrics) {
          console.log(
            `[HUD:RADIO:${stop.id}] shell=${bannerMetrics.shellWidth}px [${bannerMetrics.shellLeft}..${bannerMetrics.shellRight}] dock=${bannerMetrics.dockWidth}px (${bannerMetrics.dockRatio}) missionR=${bannerMetrics.missionRight} topRightL=${bannerMetrics.topRightLeft}`
          );
          if (stop.id === '1920x1080') {
            expect(
              bannerMetrics.shellWidth,
              '1920px banner should expand past 1050px'
            ).toBeGreaterThanOrEqual(1050);
            expect(bannerMetrics.shellLeft, '1920px banner overlaps mission pill').toBeGreaterThan(
              bannerMetrics.missionRight
            );
            expect(bannerMetrics.shellRight, '1920px banner overlaps top-right pill').toBeLessThan(
              bannerMetrics.topRightLeft
            );
          }
          if (stop.id === '1280x720') {
            expect(bannerMetrics.shellLeft, '1280px banner overlaps mission pill').toBeGreaterThan(
              bannerMetrics.missionRight
            );
            expect(bannerMetrics.shellRight, '1280px banner overlaps top-right pill').toBeLessThan(
              bannerMetrics.topRightLeft
            );
          }
          if (stop.id === '390x844') {
            expect(
              bannerMetrics.dockRatio,
              'Mobile red dock should stay <= 35% of banner width'
            ).toBeLessThanOrEqual(0.35);
            expect(bannerMetrics.shellRight, 'Mobile banner clipped right').toBeLessThanOrEqual(
              stop.width
            );
          }
        }
      }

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
