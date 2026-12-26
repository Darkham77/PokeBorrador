/**
 * scripts/e2e/modals/kanto_mmo_hud_populated.simulation.ts
 *
 * Spec 4 — Populated Account Visual & Functional Tour (Iteration 3).
 * Seeds a full 6-Pokemon team, 4 PC box Pokemon, the canonical TEST_INVENTORY,
 * money, and Battle Coins into an isolated simulation account, then verifies
 * dense cards, enabled Box release toggle, and synthetic email masking across
 * Desktop (1440x900) and Mobile (390x844).
 */

import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { TEST_INVENTORY } from '../../maintenance/populate_inventory.ts';
import { BaseE2ESimulation } from '../base_simulation.ts';
import { fileWriterQueue } from '../helpers/fileWriterQueue.ts';
import {
  bootstrapPopulatedHudSimulation,
  collectViewportMetrics,
  DEFAULT_POPULATED_BOX_SPECS,
  DEFAULT_POPULATED_TEAM_SPECS,
  openKantoMenuItem,
  waitAnimationFrames
} from './hudTourShared.ts';

interface PopulatedViewport {
  readonly id: 'desktop' | 'mobile';
  readonly width: number;
  readonly height: number;
}

interface PopulatedModalTarget {
  readonly slug: 'team' | 'bag' | 'box' | 'shop' | 'profile';
  readonly menuButtonId: string;
  readonly submenuButtonId?: string;
}

interface PopulatedTelemetryRow {
  readonly viewport: PopulatedViewport['id'];
  readonly slug: PopulatedModalTarget['slug'];
  readonly hasOverflow: boolean;
  readonly brokenImages: number;
  readonly consoleErrors: number;
  readonly status: 'ok' | 'error';
  readonly note?: string;
  readonly screenshotPath: string;
}

const VIEWPORTS: readonly PopulatedViewport[] = [
  { id: 'desktop', width: 1440, height: 900 },
  { id: 'mobile', width: 390, height: 844 }
];

const TARGETS: readonly PopulatedModalTarget[] = [
  { slug: 'team', menuButtonId: '#btn-mmo-menu-team', submenuButtonId: '#btn-mmo-submenu-pokemon' },
  { slug: 'bag', menuButtonId: '#btn-mmo-menu-bag' },
  { slug: 'box', menuButtonId: '#btn-mmo-menu-box', submenuButtonId: '#btn-mmo-submenu-pokemon' },
  { slug: 'shop', menuButtonId: '#btn-mmo-menu-shop', submenuButtonId: '#btn-mmo-submenu-shops' },
  { slug: 'profile', menuButtonId: '#btn-mmo-menu-profile' }
];

const REPORT_ROOT = path.resolve(
  process.cwd(),
  'scratch',
  'hud_tour_report',
  'current',
  'populated'
);

class HudPopulatedSimulation extends BaseE2ESimulation {
  private readonly rows: PopulatedTelemetryRow[] = [];
  private consoleErrors: string[] = [];

  constructor(page: Page) {
    super(page, 'KantoHudPopulated');
  }

  private attachConsole(): void {
    this.page.on('console', (msg) => {
      const text = msg.text();
      if (msg.type() === 'error' || text.includes('[Vue warn]') || text.includes('[Vue error]')) {
        this.consoleErrors.push(text.slice(0, 300));
      }
    });
  }

  private async seedPopulatedAccount(): Promise<void> {
    await bootstrapPopulatedHudSimulation(
      {
        isSqlite: this.driver === 'sqlite',
        cleanupDb: () => this.cleanupSimulationDb(),
        dbPath: this.getDbPath(),
        setup: () => this.setup()
      },
      this.page,
      {
        teamSpecs: DEFAULT_POPULATED_TEAM_SPECS,
        boxSpecs: DEFAULT_POPULATED_BOX_SPECS,
        inventoryItems: TEST_INVENTORY,
        money: 50000,
        battleCoins: 500
      }
    );
  }

  public async runTour(): Promise<readonly PopulatedTelemetryRow[]> {
    this.attachConsole();
    await this.seedPopulatedAccount();

    for (const vp of VIEWPORTS) {
      const outDir = path.join(REPORT_ROOT, vp.id);
      fs.mkdirSync(outDir, { recursive: true });
      await this.page.setViewportSize({ width: vp.width, height: vp.height });
      await waitAnimationFrames(this.page, 6);

      for (const target of TARGETS) {
        this.consoleErrors = [];
        const shotFile = path.join(outDir, `${target.slug}.png`);
        const relShot = path.relative(process.cwd(), shotFile).replace(/\\/g, '/');

        await openKantoMenuItem(this.page, target.menuButtonId, target.submenuButtonId);
        await waitAnimationFrames(this.page, 3);

        let note: string | undefined;
        if (target.slug === 'box') {
          const releaseBtn = this.page.locator('#box-view-release-trigger-btn');
          await releaseBtn.waitFor({ state: 'visible', timeout: 8000 });
          await expect(
            releaseBtn,
            'Box release button should be enabled when populated'
          ).toBeEnabled();
          note = 'release button enabled with 4 box Pokemon';
        } else if (target.slug === 'profile') {
          const bodyText = await this.page.locator('#profile-identity-card').textContent();
          expect(bodyText ?? '', 'Profile must mask synthetic local email').toContain(
            'Cuenta local'
          );
          expect(bodyText ?? '', 'Profile must not leak @test.local').not.toContain('@test.local');
          note = 'synthetic email masked as Cuenta local';
        }

        const metrics = await collectViewportMetrics(this.page);

        await this.page.screenshot({ path: shotFile, fullPage: false, timeout: 10000 });
        const row: PopulatedTelemetryRow = {
          viewport: vp.id,
          slug: target.slug,
          hasOverflow: metrics.hasOverflow,
          brokenImages: metrics.brokenImages,
          consoleErrors: this.consoleErrors.length,
          status:
            !metrics.hasOverflow && metrics.brokenImages === 0 && this.consoleErrors.length === 0
              ? 'ok'
              : 'error',
          note: metrics.brokenSrcs.length > 0 ? `broken: ${metrics.brokenSrcs.join(', ')}` : note,
          screenshotPath: relShot
        };
        this.rows.push(row);
        await fileWriterQueue.safeWriteFile(
          'hud_populated.jsonl',
          this.rows.map((r) => JSON.stringify(r)).join('\n')
        );

        expect(metrics.hasOverflow, `Overflow on ${vp.id}/${target.slug}`).toBe(false);
        expect(
          metrics.brokenImages,
          `Broken images on ${vp.id}/${target.slug}: ${metrics.brokenSrcs.join(', ')}`
        ).toBe(0);
        expect(this.consoleErrors, `Console/Vue errors on ${vp.id}/${target.slug}`).toEqual([]);
      }
    }

    return this.rows;
  }
}

test.describe('Kanto MMO HUD Populated Account Tour', () => {
  test('renders dense team, bag, box, shop, and profile cleanly on desktop and mobile', async ({
    page
  }) => {
    const sim = new HudPopulatedSimulation(page);
    const rows = await sim.runTour();
    const okCount = rows.filter((r) => r.status === 'ok').length;
    console.log(`[HUD:POPULATED] ok=${okCount}/${rows.length}`);
    sim.finish('kanto_mmo_hud_populated', okCount === rows.length ? 'passed' : 'failed');
  });
});
