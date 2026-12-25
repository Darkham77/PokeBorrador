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
  closeActiveOverlays,
  dismissDailyLoginIfOpen,
  waitAnimationFrames,
  waitForImagesDecoded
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
    if (this.driver === 'sqlite') {
      await this.cleanupSimulationDb();
      expect(
        fs.existsSync(this.getDbPath()),
        `Expected isolated SQLite DB to be wiped before seeding: ${this.getDbPath()}`
      ).toBe(false);
    }

    await this.setup();
    await this.page.locator('#btn-kanto-mmo-menu').waitFor({ state: 'visible', timeout: 10000 });
    await dismissDailyLoginIfOpen(this.page);

    await this.page.evaluate(async (inventoryItems) => {
      const { useGameStore } = await import('../../../src/stores/game.ts');
      const { pokemonDebugService } =
        await import('../../../src/logic/debug/pokemonDebugService.ts');
      const { requirePokemonSpeciesId } = await import('../../../src/data/pokemon/pokedex.ts');

      const gameStore = useGameStore();
      const teamSpecs = [
        { id: 'bulbasaur', level: 16 },
        { id: 'charmander', level: 18 },
        { id: 'squirtle', level: 17 },
        { id: 'pikachu', level: 22 },
        { id: 'pidgeotto', level: 20 },
        { id: 'gyarados', level: 25 }
      ] as const;
      const boxSpecs = [
        { id: 'eevee', level: 15 },
        { id: 'snorlax', level: 30 },
        { id: 'gengar', level: 35 },
        { id: 'dragonite', level: 55 }
      ] as const;

      gameStore.state.starterChosen = true;
      gameStore.state.team = teamSpecs.map((spec) =>
        pokemonDebugService.generate({
          id: requirePokemonSpeciesId(spec.id),
          level: spec.level
        })
      );
      gameStore.state.box = boxSpecs.map((spec) =>
        pokemonDebugService.generate({
          id: requirePokemonSpeciesId(spec.id),
          level: spec.level
        })
      );
      gameStore.state.inventory = { ...gameStore.state.inventory, ...inventoryItems };
      gameStore.state.money = 50000;
      gameStore.state.battleCoins = 500;
      await gameStore.save(false, true, true);
    }, TEST_INVENTORY);

    await waitAnimationFrames(this.page, 6);
  }

  private async openMenu(): Promise<void> {
    const drawer = this.page.locator('#kanto-mmo-menu-drawer');
    if (await drawer.isVisible().catch(() => false)) return;
    await this.page.locator('#btn-kanto-mmo-menu').click();
    await drawer.waitFor({ state: 'visible', timeout: 6000 });
    await waitAnimationFrames(this.page, 3);
  }

  private async closeOverlays(): Promise<void> {
    await closeActiveOverlays(this.page);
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
        await this.closeOverlays();
        const shotFile = path.join(outDir, `${target.slug}.png`);
        const relShot = path.relative(process.cwd(), shotFile).replace(/\\/g, '/');

        await this.openMenu();
        if (target.submenuButtonId) {
          const item = this.page.locator(target.menuButtonId);
          if (!(await item.isVisible().catch(() => false))) {
            await this.page.locator(target.submenuButtonId).click();
            await waitAnimationFrames(this.page, 3);
          }
        }
        await this.page.locator(target.menuButtonId).click();
        await waitAnimationFrames(this.page, 10);
        await waitForImagesDecoded(this.page, 90);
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
          const bodyText = await this.page.locator('.profile-identity-card').textContent();
          expect(bodyText ?? '', 'Profile must mask synthetic local email').toContain(
            'Cuenta local'
          );
          expect(bodyText ?? '', 'Profile must not leak @test.local').not.toContain('@test.local');
          note = 'synthetic email masked as Cuenta local';
        }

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
            hasOverflow: doc.scrollWidth > doc.clientWidth + 2,
            brokenImages
          };
        });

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
          note,
          screenshotPath: relShot
        };
        this.rows.push(row);
        await fileWriterQueue.safeWriteFile(
          'hud_populated.jsonl',
          this.rows.map((r) => JSON.stringify(r)).join('\n')
        );

        expect(metrics.hasOverflow, `Overflow on ${vp.id}/${target.slug}`).toBe(false);
        expect(metrics.brokenImages, `Broken images on ${vp.id}/${target.slug}`).toBe(0);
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
