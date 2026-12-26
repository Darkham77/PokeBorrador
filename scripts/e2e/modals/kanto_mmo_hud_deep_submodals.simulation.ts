/**
 * scripts/e2e/modals/kanto_mmo_hud_deep_submodals.simulation.ts
 *
 * Spec 5 — Deep Sub-Modals, Filters, Searches & Full-Bottom Scroll Matrix.
 * Runs on an isolated populated SQLite account across Desktop (1440x900) and
 * Mobile (390x844), verifying nested sub-modals, filter/search controls, tabs,
 * full-bottom scrolling, zero console/Vue warnings, zero broken images, and
 * zero horizontal viewport overflow. No battles are triggered.
 */

import fs from 'node:fs';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { TEST_INVENTORY } from '../../maintenance/populate_inventory.ts';
import { BaseE2ESimulation } from '../base_simulation.ts';
import { fileWriterQueue } from '../helpers/fileWriterQueue.ts';
import {
  bootstrapPopulatedHudSimulation,
  closeActiveOverlays,
  collectViewportMetrics,
  DEFAULT_POPULATED_BOX_SPECS,
  DEFAULT_POPULATED_TEAM_SPECS,
  openKantoMenuItem,
  scrollActiveModalToRatio,
  waitAnimationFrames,
  waitForImagesDecoded
} from './hudTourShared.ts';

interface DeepViewport {
  readonly id: 'desktop' | 'mobile';
  readonly width: number;
  readonly height: number;
}

interface DeepStepRow {
  readonly viewport: DeepViewport['id'];
  readonly step: string;
  readonly scrolledPx: number;
  readonly hasOverflow: boolean;
  readonly brokenImages: number;
  readonly consoleErrors: number;
  readonly status: 'ok' | 'error';
  readonly note?: string;
  readonly screenshotPath: string;
}

const VIEWPORTS: readonly DeepViewport[] = [
  { id: 'desktop', width: 1440, height: 900 },
  { id: 'mobile', width: 390, height: 844 }
];

const REPORT_ROOT = path.resolve(
  process.cwd(),
  'scratch',
  'hud_tour_report',
  'current',
  'deep_submodals'
);

class HudDeepSubmodalsSimulation extends BaseE2ESimulation {
  private readonly rows: DeepStepRow[] = [];
  private consoleErrors: string[] = [];

  constructor(page: Page, userPrefix: string) {
    super(page, userPrefix);
  }

  private attachConsole(): void {
    this.page.on('console', (msg) => {
      const text = msg.text();
      if (msg.type() === 'error' || text.includes('[Vue warn]') || text.includes('[Vue error]')) {
        this.consoleErrors.push(text.slice(0, 300));
      }
    });
    this.page.on('pageerror', (err) => {
      this.consoleErrors.push(`[pageerror] ${err.message.slice(0, 300)}`);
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
        trainerLevel: 25,
        teamSpecs: DEFAULT_POPULATED_TEAM_SPECS,
        boxSpecs: [
          ...DEFAULT_POPULATED_BOX_SPECS,
          { id: 'arcanine', level: 42 },
          { id: 'lapras', level: 40 },
          { id: 'alakazam', level: 45 },
          { id: 'machamp', level: 44 }
        ],
        inventoryItems: TEST_INVENTORY,
        money: 75000,
        battleCoins: 800
      }
    );
  }

  private async openFromMenu(menuButtonId: string, submenuButtonId?: string): Promise<void> {
    await openKantoMenuItem(this.page, menuButtonId, submenuButtonId);
  }

  private async scrollActiveModalToBottom(): Promise<number> {
    const res = await scrollActiveModalToRatio(this.page, 1);
    return res.scrollTopPx;
  }

  private async captureAndRecord(
    vp: DeepViewport,
    step: string,
    scrolledPx: number,
    note?: string
  ): Promise<void> {
    const outDir = path.join(REPORT_ROOT, vp.id);
    fs.mkdirSync(outDir, { recursive: true });
    const shotPath = path.join(outDir, `${step}.png`);
    const relShot = path.relative(process.cwd(), shotPath).replace(/\\/g, '/');

    const metrics = await collectViewportMetrics(this.page);

    await this.page.screenshot({ path: shotPath, fullPage: false, timeout: 10000 });
    const ok =
      !metrics.hasOverflow && metrics.brokenImages === 0 && this.consoleErrors.length === 0;
    const row: DeepStepRow = {
      viewport: vp.id,
      step,
      scrolledPx,
      hasOverflow: metrics.hasOverflow,
      brokenImages: metrics.brokenImages,
      consoleErrors: this.consoleErrors.length,
      status: ok ? 'ok' : 'error',
      note:
        metrics.brokenSrcs.length > 0
          ? `broken: ${metrics.brokenSrcs.join(', ')}`
          : this.consoleErrors.length > 0
            ? this.consoleErrors[0]
            : note,
      screenshotPath: relShot
    };
    this.rows.push(row);
    await fileWriterQueue.safeWriteFile(
      `hud_deep_submodals_${vp.id}.jsonl`,
      this.rows.map((r) => JSON.stringify(r)).join('\n')
    );
  }

  private async runStep(
    vp: DeepViewport,
    step: string,
    fn: () => Promise<{ scrolledPx?: number; note?: string } | void>
  ): Promise<void> {
    this.consoleErrors = [];
    try {
      const result = await fn();
      await this.captureAndRecord(vp, step, result?.scrolledPx ?? 0, result?.note);
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 220) : String(err).slice(0, 220);
      await this.captureAndRecord(vp, step, 0, msg);
      const last = this.rows[this.rows.length - 1];
      if (last) {
        this.rows[this.rows.length - 1] = { ...last, status: 'error', note: msg };
      }
      await fileWriterQueue.safeWriteFile(
        `hud_deep_submodals_${vp.id}.jsonl`,
        this.rows.map((r) => JSON.stringify(r)).join('\n')
      );
    } finally {
      await closeActiveOverlays(this.page);
    }
  }

  public async runTour(vp: DeepViewport): Promise<readonly DeepStepRow[]> {
    this.attachConsole();
    await this.seedPopulatedAccount();
    await this.page.setViewportSize({ width: vp.width, height: vp.height });
    await waitAnimationFrames(this.page, 6);

    // 1. Team Rail slot 0 -> Pokemon detail / team sub-modal + tab switch
    await this.runStep(vp, 'team_rail_slot0', async () => {
      await this.page.locator('#btn-team-rail-0').click();
      await this.page.locator('#pokemon-detail-modal').waitFor({ state: 'visible', timeout: 8000 });
      await waitAnimationFrames(this.page, 6);
      await waitForImagesDecoded(this.page, 90);
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'opened #pokemon-detail-modal from slot 0' };
    });

    // 2. Poke Market: Materiales tab, affordable toggle, search & clear, bottom scroll
    await this.runStep(vp, 'shop_materiales_search', async () => {
      await this.openFromMenu('#btn-mmo-menu-shop', '#btn-mmo-submenu-shops');
      await this.page.locator('#shop-main-tab-materiales').click();
      await waitAnimationFrames(this.page, 6);
      await this.page.locator('#shop-affordable-only-toggle').click();
      await waitAnimationFrames(this.page, 4);
      const search = this.page.locator('#shop-search-controls-input-localsearch');
      await search.fill('Poción');
      await waitAnimationFrames(this.page, 4);
      await this.page.locator('#shop-search-controls-btn-1').click();
      await waitAnimationFrames(this.page, 4);
      await this.page.locator('#shop-main-tab-productos').click();
      await waitAnimationFrames(this.page, 5);
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'materiales + affordable + search/clear + bottom' };
    });

    // 3. Mochila: Clave tab, search/clear, bottom scroll
    await this.runStep(vp, 'bag_deep_filters', async () => {
      await this.openFromMenu('#btn-mmo-menu-bag');
      await this.page.locator('#inventory-key-items-tab-btn').click();
      await waitAnimationFrames(this.page, 5);
      await this.page.locator('#inventory-main-tab-productos').click();
      await waitAnimationFrames(this.page, 5);
      const search = this.page.locator('#inventory-search-input');
      await search.fill('Ball');
      await waitAnimationFrames(this.page, 4);
      await this.page.locator('#inventory-search-clear-btn').click();
      await waitAnimationFrames(this.page, 4);
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'clave + productos + search/clear + bottom' };
    });

    // 4. Caja PC: filter panel open, reset, Bug D3 ratchet (Spanish nature), open Pokemon menu sub-modal
    await this.runStep(vp, 'box_filters_and_menu', async () => {
      await this.openFromMenu('#btn-mmo-menu-box', '#btn-mmo-submenu-pokemon');
      const filterBtn = this.page.locator('#box-filters-btn-filtros');
      if (await filterBtn.isVisible().catch(() => false)) {
        await filterBtn.click();
        await waitAnimationFrames(this.page, 5);
      }
      const resetBtn = this.page.locator('#box-filters-btn-reiniciar-todo');
      if (await resetBtn.isVisible().catch(() => false)) {
        await resetBtn.click();
        await waitAnimationFrames(this.page, 4);
      }
      if (vp.id === 'desktop') {
        const subText = (await this.page.locator('#box-inspector-sub').textContent()) ?? '';
        expect(subText, 'Box inspector must localize nature to Spanish (Bug D3)').not.toMatch(
          /\b(Calm|Adamant|Modest|Timid|Jolly|Bold|Impish|Careful)\b/
        );
      }
      const firstCard = this.page.locator('#box-grid-boxpokemoncard-1').first();
      if (await firstCard.isVisible().catch(() => false)) {
        await firstCard.click();
        await waitAnimationFrames(this.page, 6);
      }
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'filters toggled + nature localized + first box card menu' };
    });

    // 5. Pokedex: GEN 2 -> GEN 1, search, bottom scroll
    await this.runStep(vp, 'pokedex_gen_search', async () => {
      await this.openFromMenu('#btn-mmo-menu-pokedex', '#btn-mmo-submenu-pokemon');
      await this.page.locator('#pokedex-gen-tab-2').click();
      await waitAnimationFrames(this.page, 6);
      await this.page.locator('#pokedex-gen-tab-1').click();
      await waitAnimationFrames(this.page, 6);
      const search = this.page.locator('#pokedex-controls-input-buscar');
      await search.fill('Pika');
      await waitAnimationFrames(this.page, 5);
      await search.fill('');
      await waitAnimationFrames(this.page, 6);
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'GEN2->GEN1 + search + bottom' };
    });

    // 6. Settings: HUD tab scrolled to bottom
    await this.runStep(vp, 'settings_hud_bottom', async () => {
      await this.openFromMenu('#btn-mmo-menu-settings');
      await this.page.locator('#settings-tab-hud').click();
      await waitAnimationFrames(this.page, 6);
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'settings HUD tab bottom' };
    });

    // 7. Settings: Audio & Controls bottom scroll
    await this.runStep(vp, 'settings_controls_bottom', async () => {
      await this.openFromMenu('#btn-mmo-menu-settings');
      await this.page.locator('#settings-tab-audio').click();
      await waitAnimationFrames(this.page, 4);
      await this.page.locator('#settings-tab-controls').click();
      await waitAnimationFrames(this.page, 5);
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'settings audio -> controls bottom' };
    });

    // 8. Profile -> Cosmeticos sub-modal + Bug D4 ratchet (no horizontal text overflow)
    await this.runStep(vp, 'profile_cosmetics_submodal', async () => {
      await this.openFromMenu('#btn-mmo-menu-profile');
      await this.page.locator('#profile-identity-card-btn-cosm-ticos').click();
      await this.page.locator('#cosmetics-modal').waitFor({ state: 'visible', timeout: 8000 });
      await waitAnimationFrames(this.page, 6);
      const overflowCards = await this.page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('#cosmetics-modal .style-card'));
        let count = 0;
        for (const card of cards) {
          const nick = card.querySelector('.preview-nick');
          if (!nick) continue;
          const cardRect = card.getBoundingClientRect();
          const nickRect = nick.getBoundingClientRect();
          if (nickRect.right > cardRect.right + 1 || nickRect.left < cardRect.left - 1) {
            count += 1;
          }
        }
        return count;
      });
      expect(overflowCards, 'Cosmetics nick cards must not overflow horizontally (Bug D4)').toBe(0);
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'opened #cosmetics-modal (zero card overflow)' };
    });

    // 9. Profile -> Gestion de Clase sub-modal
    await this.runStep(vp, 'profile_class_submodal', async () => {
      await this.openFromMenu('#btn-mmo-menu-profile');
      await this.page.locator('#profile-identity-card-btn-gesti-n-de-clase').click();
      await this.page
        .locator('#class-selection-modal')
        .waitFor({ state: 'visible', timeout: 8000 });
      await waitAnimationFrames(this.page, 6);
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'opened #class-selection-modal' };
    });

    // 10. Missions -> Sellos -> DailyLogin sub-modal (opened via daily quests HUD pill)
    await this.runStep(vp, 'missions_daily_login_submodal', async () => {
      await closeActiveOverlays(this.page);
      await this.page.locator('#btn-mmo-daily-quests').click();
      await this.page
        .locator('#mmo-daily-quests-panel')
        .waitFor({ state: 'visible', timeout: 6000 });
      await this.page.locator('#btn-mmo-daily-open-missions').click();
      await this.page.locator('#missions-tab-daily').waitFor({ state: 'visible', timeout: 8000 });
      await this.page.locator('#missions-tab-daily').click();
      await waitAnimationFrames(this.page, 5);
      await this.page.locator('#open-daily-login-btn').click();
      await this.page.locator('#daily-login-modal').waitFor({ state: 'visible', timeout: 6000 });
      await waitForImagesDecoded(this.page);
      await waitAnimationFrames(this.page, 5);
      return { note: 'opened daily login from missions' };
    });

    // 11. Missions -> Guarderia y Clase tab bottom scroll
    await this.runStep(vp, 'missions_daycare_bottom', async () => {
      await closeActiveOverlays(this.page);
      await this.page.locator('#btn-mmo-daily-quests').click();
      await this.page
        .locator('#mmo-daily-quests-panel')
        .waitFor({ state: 'visible', timeout: 6000 });
      await this.page.locator('#btn-mmo-daily-open-missions').click();
      await this.page.locator('#missions-tab-daycare').waitFor({ state: 'visible', timeout: 8000 });
      await this.page.locator('#missions-tab-daycare').click();
      await waitAnimationFrames(this.page, 6);
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'daycare/class missions bottom' };
    });

    // 12. HUD tools: Route spawns popover + Free map exit verification
    await this.runStep(vp, 'hud_route_spawns_and_freemap', async () => {
      await closeActiveOverlays(this.page);
      const spawnsBtn = this.page.locator('#btn-mmo-route-spawns');
      if (await spawnsBtn.isVisible().catch(() => false)) {
        await spawnsBtn.click();
        await waitAnimationFrames(this.page, 6);
      }
      await closeActiveOverlays(this.page);
      const freeBtn = this.page.locator('#btn-free-map');
      await freeBtn.click();
      await waitAnimationFrames(this.page, 6);
      const exitPill = this.page.locator('#btn-exit-free-map');
      await exitPill.waitFor({ state: 'visible', timeout: 6000 });
      await exitPill.click();
      await waitAnimationFrames(this.page, 6);
      return { note: 'spawns + free map enter/exit' };
    });

    // 13. Cycle 2 — Daycare planner & help toggle + bottom scroll
    await this.runStep(vp, 'daycare_planner_bottom', async () => {
      await this.openFromMenu('#btn-mmo-menu-daycare', '#btn-mmo-submenu-pokemon');
      await this.page.locator('#daycare-modal').waitFor({ state: 'visible', timeout: 8000 });
      const plannerBtn = this.page.locator('#daycare-planner-toggle-btn');
      if (await plannerBtn.isVisible().catch(() => false)) {
        await plannerBtn.click();
        await waitAnimationFrames(this.page, 5);
      }
      const helpBtn = this.page.locator('#daycare-help-toggle-btn');
      if (await helpBtn.isVisible().catch(() => false)) {
        await helpBtn.click();
        await waitAnimationFrames(this.page, 5);
      }
      const scrolledPx = await this.scrollActiveModalToBottom();
      // Bug C2-1 ratchet: ensure fossil table headers & cells do not overlap on mobile
      const overlappingCells = await this.page.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('#daycare-modal .matrix-table tr'));
        let collisions = 0;
        for (const row of rows) {
          const cells = Array.from(row.querySelectorAll('th, td'));
          for (let i = 0; i < cells.length - 1; i++) {
            const a = cells[i]!.getBoundingClientRect();
            const b = cells[i + 1]!.getBoundingClientRect();
            if (a.width > 0 && b.width > 0 && a.right > b.left + 1) {
              collisions += 1;
            }
          }
        }
        return collisions;
      });
      expect(overlappingCells, 'Daycare fossil table cells must not overlap (Bug C2-1)').toBe(0);
      const panelOverflowRight = await this.page.evaluate(() => {
        const vw = window.innerWidth;
        const panel = document.querySelector('#daycare-modal .cloning-panel');
        const btn = document.querySelector('#fossil-cloning-btn-clone');
        const panelRight = panel ? panel.getBoundingClientRect().right : 0;
        const btnRight = btn ? btn.getBoundingClientRect().right : 0;
        return { panelRight, btnRight, vw, overflows: panelRight > vw + 1 || btnRight > vw + 1 };
      });
      expect(
        panelOverflowRight.overflows,
        `Daycare cloning panel/button must fit viewport (${panelOverflowRight.panelRight}/${panelOverflowRight.btnRight} vs ${panelOverflowRight.vw})`
      ).toBe(false);
      return { scrolledPx, note: 'daycare planner + help + bottom (zero table/panel overflow)' };
    });

    // 14. Cycle 2 — Global Market (GTS) tabs + bottom scroll
    await this.runStep(vp, 'gts_tabs_bottom', async () => {
      await this.openFromMenu('#btn-mmo-menu-market', '#btn-mmo-submenu-shops');
      const tabIds = ['explore', 'publish', 'my-items'] as const;
      for (const tab of tabIds) {
        const loc = this.page.locator(`#gts-tab-${tab}`);
        if (await loc.isVisible().catch(() => false)) {
          await loc.click();
          await waitAnimationFrames(this.page, 4);
        }
      }
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'GTS tabs + bottom' };
    });

    // 15. Cycle 2 — Social Center tabs + bottom scroll
    await this.runStep(vp, 'social_tabs_bottom', async () => {
      await this.openFromMenu('#btn-mmo-menu-social');
      for (const id of [
        '#social-tab-requests',
        '#social-tab-search',
        '#social-tab-trades',
        '#social-tab-friends'
      ]) {
        const loc = this.page.locator(id);
        await loc.waitFor({ state: 'visible', timeout: 6000 });
        await loc.click();
        await waitAnimationFrames(this.page, 4);
      }
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'social 4 tabs + bottom' };
    });

    // 16. Cycle 2 — Arena Coliseo tabs (NO battles / matchmaking!) + bottom scroll
    await this.runStep(vp, 'arena_tabs_bottom', async () => {
      await this.openFromMenu('#btn-mmo-menu-arena');
      for (const id of [
        '#arena-tab-casual',
        '#arena-tab-replays',
        '#arena-tab-defense',
        '#arena-tab-ranked'
      ]) {
        const loc = this.page.locator(id);
        await loc.waitFor({ state: 'visible', timeout: 6000 });
        await loc.click();
        await waitAnimationFrames(this.page, 4);
      }
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: 'arena 4 tabs + bottom (no combat)' };
    });

    // 17. Cycle 2 — Library tabs + bottom scroll
    await this.runStep(vp, 'library_tabs_bottom', async () => {
      await this.openFromMenu('#btn-mmo-menu-library');
      const tabs = this.page.locator('[id^="library-tab-"]:visible');
      const count = Math.min(3, await tabs.count());
      for (let i = 0; i < count; i++) {
        await tabs.nth(i).click();
        await waitAnimationFrames(this.page, 4);
      }
      const scrolledPx = await this.scrollActiveModalToBottom();
      return { scrolledPx, note: `library ${count} tabs + bottom` };
    });

    // 18. Cycle 2 — Gyms & Home bottom scroll
    await this.runStep(vp, 'gyms_and_home_bottom', async () => {
      await this.openFromMenu('#btn-mmo-menu-gyms');
      await waitAnimationFrames(this.page, 6);
      await this.scrollActiveModalToBottom();
      await this.openFromMenu('#btn-mmo-menu-home');
      await waitAnimationFrames(this.page, 6);
      const scrolledPx = await this.scrollActiveModalToBottom();
      // Bug C2-2 ratchet: ensure Home Events header title/desc does not collide with refresh/minimize controls
      const eventsCollision = await this.page.evaluate(() => {
        const section = document.querySelector('#home-events-section');
        if (!section) return false;
        const titleGroup = section.querySelector('.title-text-group');
        const actions = section.querySelector('.header-actions');
        if (!titleGroup || !actions) return false;
        const a = titleGroup.getBoundingClientRect();
        const b = actions.getBoundingClientRect();
        return a.width > 0 && b.width > 0 && a.right > b.left + 1;
      });
      expect(eventsCollision, 'Home Events header must not overlap action buttons (Bug C2-2)').toBe(
        false
      );
      return { scrolledPx, note: 'gyms + home bottom (zero header overlap)' };
    });

    // 19. Cycle 2 — HUD Edit Mode enter & clean exit
    await this.runStep(vp, 'hud_edit_mode', async () => {
      await this.openFromMenu('#btn-mmo-menu-settings');
      await this.page.locator('#settings-tab-hud').click();
      await waitAnimationFrames(this.page, 4);
      await this.page.locator('#settings-hud-edit-mode-btn').click();
      const doneBtn = this.page.locator('#btn-mmo-hud-done');
      await doneBtn.waitFor({ state: 'visible', timeout: 6000 });
      await waitAnimationFrames(this.page, 4);
      await doneBtn.click();
      await doneBtn.waitFor({ state: 'hidden', timeout: 6000 });
      await waitAnimationFrames(this.page, 4);
      return { note: 'HUD edit mode entered and exited cleanly' };
    });

    return this.rows;
  }
}

test.describe('Kanto MMO HUD Deep Sub-Modals & Bottom Scroll Matrix', () => {
  for (const vp of VIEWPORTS) {
    test(`exercises nested sub-modals, filters, searches, and bottom scroll (${vp.id} ${vp.width}x${vp.height})`, async ({
      page
    }) => {
      const userPrefix = vp.id === 'desktop' ? 'KantoHudDeepDesk' : 'KantoHudDeepMob';
      const sim = new HudDeepSubmodalsSimulation(page, userPrefix);
      const rows = await sim.runTour(vp);
      const okCount = rows.filter((r) => r.status === 'ok').length;
      const errRows = rows.filter((r) => r.status === 'error');
      console.log(
        `[HUD:DEEP:${vp.id.toUpperCase()}] ok=${okCount}/${rows.length} errors=${errRows.length}`
      );
      for (const r of errRows) {
        console.log(`  FAIL ${r.viewport}/${r.step}: ${r.note ?? 'unknown'}`);
      }
      sim.finish(`kanto_mmo_hud_deep_submodals_${vp.id}`, errRows.length > 0 ? 'failed' : 'passed');
      expect(
        errRows.length,
        `Deep sub-modal failures (${vp.id}): ${errRows.map((r) => r.step).join(', ')}`
      ).toBe(0);
    });
  }
});
