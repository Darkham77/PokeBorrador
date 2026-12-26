/**
 * scripts/e2e/modals/kanto_mmo_hud_tour.simulation.ts
 *
 * Comprehensive visual, UX, and telemetry E2E tour for the Kanto MMO HUD.
 * Traverses every HUD widget, submenu, search/favorite interaction, hosted view
 * modal, and standalone modal across both Desktop (1440x900) and Mobile (390x844),
 * saving one screenshot per state plus a structured JSON telemetry report under
 * `scratch/hud_tour_report/`.
 *
 * Intentionally excludes character movement and combat flows (manual QA).
 */

import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { BaseE2ESimulation } from '../base_simulation.ts';
import { fileWriterQueue } from '../helpers/fileWriterQueue.ts';
import { rotateReportDirectory, waitAnimationFrames } from './hudTourShared.ts';

interface ViewportSpec {
  readonly id: 'desktop' | 'mobile';
  readonly width: number;
  readonly height: number;
  readonly username: string;
}

interface ScreenIssueReport {
  readonly hasHorizontalOverflow: boolean;
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly brokenImages: readonly string[];
  readonly clippedButtons: readonly string[];
  readonly tinyTextSamples: readonly string[];
}

interface StepTelemetry {
  readonly index: number;
  readonly name: string;
  readonly status: 'ok' | 'missing' | 'error';
  readonly durationMs: number;
  readonly screenshotPath: string | null;
  readonly note?: string;
  readonly layout?: ScreenIssueReport;
  readonly consoleErrors: readonly string[];
  readonly consoleWarnings: readonly string[];
  readonly failedRequests: readonly string[];
}

interface ViewportTourReport {
  readonly viewport: ViewportSpec['id'];
  readonly width: number;
  readonly height: number;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly totalSteps: number;
  readonly okSteps: number;
  readonly missingSteps: number;
  readonly errorSteps: number;
  readonly totalConsoleErrors: number;
  readonly totalConsoleWarnings: number;
  readonly totalFailedRequests: number;
  readonly pageErrors: readonly string[];
  readonly steps: readonly StepTelemetry[];
}

interface MenuTourTarget {
  readonly slug: string;
  readonly id: string;
  readonly submenu?: '#btn-mmo-submenu-pokemon' | '#btn-mmo-submenu-shops';
  readonly isHostedView?: boolean;
  readonly isOptional?: boolean;
}

const REPORT_ROOT = path.resolve(process.cwd(), 'scratch', 'hud_tour_report', 'current');
const PREVIOUS_ROOT = path.resolve(process.cwd(), 'scratch', 'hud_tour_report', 'previous');
const ACTION_TIMEOUT_MS = 6000;
const SETTLE_RAF_COUNT = 3;
const COLLISION_TOLERANCE_PX = 2;
const DESKTOP_MENU_BOTTOM_MARGIN_PX = 10;
const MIN_DESKTOP_MENU_HEIGHT_PX = 54;
const MIN_HUD_POPOVER_Z_INDEX = 50;
const MAX_LAYOUT_SETTLE_ATTEMPTS = 12;
const LAYOUT_SETTLE_EPSILON_PX = 0.5;
const LAYOUT_SHIFT_TOLERANCE_PX = 1;

const VIEWPORTS: readonly ViewportSpec[] = [
  { id: 'desktop', width: 1440, height: 900, username: 'KantoHudTourDesk' },
  { id: 'mobile', width: 390, height: 844, username: 'KantoHudTourMob' }
];

const MENU_TARGETS: readonly MenuTourTarget[] = [
  { slug: 'modal_home', id: '#btn-mmo-menu-home', isHostedView: true },
  {
    slug: 'modal_box',
    id: '#btn-mmo-menu-box',
    submenu: '#btn-mmo-submenu-pokemon',
    isHostedView: true
  },
  {
    slug: 'modal_pokedex',
    id: '#btn-mmo-menu-pokedex',
    submenu: '#btn-mmo-submenu-pokemon',
    isHostedView: true
  },
  { slug: 'modal_gyms', id: '#btn-mmo-menu-gyms', isHostedView: true },
  { slug: 'modal_team', id: '#btn-mmo-menu-team', submenu: '#btn-mmo-submenu-pokemon' },
  { slug: 'modal_bag', id: '#btn-mmo-menu-bag' },
  { slug: 'modal_shop', id: '#btn-mmo-menu-shop', submenu: '#btn-mmo-submenu-shops' },
  { slug: 'modal_global_market', id: '#btn-mmo-menu-market', submenu: '#btn-mmo-submenu-shops' },
  { slug: 'modal_bc_shop', id: '#btn-mmo-menu-bc-shop', submenu: '#btn-mmo-submenu-shops' },
  { slug: 'modal_war_shop', id: '#btn-mmo-menu-war-shop', submenu: '#btn-mmo-submenu-shops' },
  { slug: 'modal_rep_shop', id: '#btn-mmo-menu-rep-shop', isOptional: true },
  { slug: 'modal_black_market', id: '#btn-mmo-menu-black-market', isOptional: true },
  { slug: 'modal_league', id: '#btn-mmo-menu-league' },
  { slug: 'modal_daycare', id: '#btn-mmo-menu-daycare', submenu: '#btn-mmo-submenu-pokemon' },
  { slug: 'modal_social', id: '#btn-mmo-menu-social' },
  { slug: 'modal_arena', id: '#btn-mmo-menu-arena' },
  { slug: 'modal_war', id: '#btn-mmo-menu-war' },
  { slug: 'modal_library', id: '#btn-mmo-menu-library' },
  { slug: 'modal_profile', id: '#btn-mmo-menu-profile' },
  { slug: 'modal_settings', id: '#btn-mmo-menu-settings' }
];

class HudTourSimulation extends BaseE2ESimulation {
  private readonly spec: ViewportSpec;
  private readonly screenshotDir: string;
  private stepCounter = 0;
  private pendingErrors: string[] = [];
  private pendingWarnings: string[] = [];
  private pendingRequests: string[] = [];
  private readonly allPageErrors: string[] = [];
  private readonly steps: StepTelemetry[] = [];
  private readonly jsonlLines: string[] = [];

  constructor(page: Page, spec: ViewportSpec) {
    super(page, spec.username);
    this.spec = spec;
    this.screenshotDir = path.join(REPORT_ROOT, spec.id);
  }

  private async flushJsonl(): Promise<void> {
    await fileWriterQueue.safeWriteFile(
      `scripts/e2e/results/hud_tour_${this.spec.id}.jsonl`,
      this.jsonlLines.join('\n')
    );
  }

  public attachTelemetry(): void {
    this.page.on('console', (msg) => {
      const type = msg.type();
      const text = msg.text();
      if (type === 'error') {
        this.pendingErrors.push(text.slice(0, 300));
      } else if (type === 'warning') {
        this.pendingWarnings.push(text.slice(0, 300));
      }
    });
    this.page.on('pageerror', (err) => {
      const formatted = `${err.name}: ${err.message}`.slice(0, 300);
      this.allPageErrors.push(formatted);
      this.pendingErrors.push(`[pageerror] ${formatted}`);
    });
    this.page.on('requestfailed', (req) => {
      const reason = req.failure()?.errorText ?? 'unknown';
      this.pendingRequests.push(`FAIL ${req.method()} ${req.url()} (${reason})`.slice(0, 300));
    });
    this.page.on('response', (res) => {
      if (res.status() >= 400) {
        this.pendingRequests.push(`HTTP ${res.status()} ${res.url()}`.slice(0, 300));
      }
    });
  }

  public async ensureReady(): Promise<void> {
    rotateReportDirectory(this.screenshotDir, path.join(PREVIOUS_ROOT, this.spec.id));
    this.attachTelemetry();
    await this.setup();
    await this.page.setViewportSize({ width: this.spec.width, height: this.spec.height });
    await this.waitForFrames(SETTLE_RAF_COUNT);
    await this.page.locator('#btn-kanto-mmo-menu').waitFor({ state: 'visible', timeout: 10000 });
    await this.waitForFrames(SETTLE_RAF_COUNT);

    // Fresh unclaimed account must auto-open #daily-login-modal on boot
    const dailyModal = this.page.locator('#daily-login-modal');
    const dailyBootShot = path.join(this.screenshotDir, '00_modal_daily_login_boot.png');
    const relBootShot = path.relative(process.cwd(), dailyBootShot).replace(/\\/g, '/');
    const didAutoOpen = await dailyModal
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    await this.waitForFrames(SETTLE_RAF_COUNT);
    await this.page.screenshot({ path: dailyBootShot, fullPage: false, timeout: 10000 });
    const bootRecord: StepTelemetry = {
      index: 0,
      name: 'modal_daily_login_boot',
      status: didAutoOpen ? 'ok' : 'error',
      durationMs: 0,
      screenshotPath: relBootShot,
      note: didAutoOpen
        ? 'DailyLoginModal auto-opened on fresh unclaimed account boot'
        : 'Ratchet DailyLogin failed: #daily-login-modal did not auto-open on fresh unclaimed boot',
      consoleErrors: [],
      consoleWarnings: [],
      failedRequests: []
    };
    this.steps.push(bootRecord);
    this.jsonlLines.push(JSON.stringify({ viewport: this.spec.id, ...bootRecord }));
    await this.flushJsonl();

    if (didAutoOpen) {
      await this.page.keyboard.press('Escape');
      await dailyModal.waitFor({ state: 'hidden', timeout: ACTION_TIMEOUT_MS }).catch(() => {});
      await this.waitForFrames(SETTLE_RAF_COUNT);
      if (await dailyModal.isVisible().catch(() => false)) {
        await this.closeActiveOverlay();
      }
    }
  }

  private async waitForFrames(count: number): Promise<void> {
    await waitAnimationFrames(this.page, count);
  }

  private drainBuffers(): {
    errors: string[];
    warnings: string[];
    requests: string[];
  } {
    const drained = {
      errors: this.pendingErrors,
      warnings: this.pendingWarnings,
      requests: this.pendingRequests
    };
    this.pendingErrors = [];
    this.pendingWarnings = [];
    this.pendingRequests = [];
    return drained;
  }

  private async collectLayoutDiagnostics(): Promise<ScreenIssueReport> {
    return await this.page.evaluate(() => {
      const docEl = document.documentElement;
      const scrollWidth = docEl.scrollWidth;
      const clientWidth = docEl.clientWidth;
      const hasHorizontalOverflow = scrollWidth > clientWidth + 2;

      const brokenImages: string[] = [];
      for (const img of Array.from(document.querySelectorAll('img'))) {
        const rect = img.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && (!img.complete || img.naturalWidth === 0)) {
          brokenImages.push(img.getAttribute('src') ?? img.alt ?? 'unnamed-img');
        }
      }

      const clippedButtons: string[] = [];
      for (const btn of Array.from(document.querySelectorAll('button'))) {
        const style = window.getComputedStyle(btn);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
          continue;
        }
        const rect = btn.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) continue;
        if (
          rect.right > clientWidth + 4 ||
          rect.left < -4 ||
          rect.bottom > window.innerHeight + 4
        ) {
          const label =
            btn.id ||
            btn.getAttribute('aria-label') ||
            btn.textContent?.trim().slice(0, 24) ||
            'btn';
          clippedButtons.push(
            `${label} [l:${Math.round(rect.left)} r:${Math.round(rect.right)} b:${Math.round(rect.bottom)}]`
          );
        }
      }

      const tinyTextSamples: string[] = [];
      for (const el of Array.from(
        document.querySelectorAll('button, span, p, a, label, h1, h2, h3')
      )) {
        if (tinyTextSamples.length >= 8) break;
        const text = el.textContent?.trim();
        if (!text || text.length < 2) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) continue;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')
          continue;
        const fsPx = Number.parseFloat(style.fontSize);
        if (Number.isFinite(fsPx) && fsPx > 0 && fsPx < 9.5) {
          tinyTextSamples.push(`${fsPx.toFixed(1)}px: "${text.slice(0, 24)}"`);
        }
      }

      return {
        hasHorizontalOverflow,
        scrollWidth,
        clientWidth,
        brokenImages: brokenImages.slice(0, 12),
        clippedButtons: clippedButtons.slice(0, 12),
        tinyTextSamples
      };
    });
  }

  public async recordStep(name: string, action: () => Promise<string | void>): Promise<void> {
    this.stepCounter += 1;
    const index = this.stepCounter;
    const padded = String(index).padStart(2, '0');
    const filename = `${padded}_${name}.png`;
    const fullPath = path.join(this.screenshotDir, filename);
    const relativePath = path.relative(process.cwd(), fullPath).replace(/\\/g, '/');
    const startMs = Temporal.Now.instant().epochMilliseconds;

    this.drainBuffers();

    try {
      const note = await action();
      await this.waitForFrames(SETTLE_RAF_COUNT);
      const layout = await this.collectLayoutDiagnostics();
      await this.page.screenshot({ path: fullPath, fullPage: false, timeout: 10000 });
      const { errors, warnings, requests } = this.drainBuffers();
      const stepRecord: StepTelemetry = {
        index,
        name,
        status: 'ok',
        durationMs: Temporal.Now.instant().epochMilliseconds - startMs,
        screenshotPath: relativePath,
        note: note || undefined,
        layout,
        consoleErrors: errors,
        consoleWarnings: warnings,
        failedRequests: requests
      };
      this.steps.push(stepRecord);
      this.jsonlLines.push(JSON.stringify({ viewport: this.spec.id, ...stepRecord }));
      await this.flushJsonl();
    } catch (err) {
      const message = err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300);
      let shotPath: string | null;
      try {
        await this.page.screenshot({ path: fullPath, fullPage: false, timeout: 8000 });
        shotPath = relativePath;
      } catch {
        shotPath = null;
      }
      const { errors, warnings, requests } = this.drainBuffers();
      const stepRecord: StepTelemetry = {
        index,
        name,
        status: 'error',
        durationMs: Temporal.Now.instant().epochMilliseconds - startMs,
        screenshotPath: shotPath,
        note: message,
        consoleErrors: errors,
        consoleWarnings: warnings,
        failedRequests: requests
      };
      this.steps.push(stepRecord);
      this.jsonlLines.push(JSON.stringify({ viewport: this.spec.id, ...stepRecord }));
      await this.flushJsonl();
    }
  }

  public async recordMissing(name: string, note: string): Promise<void> {
    this.stepCounter += 1;
    this.steps.push({
      index: this.stepCounter,
      name,
      status: 'missing',
      durationMs: 0,
      screenshotPath: null,
      note,
      consoleErrors: [],
      consoleWarnings: [],
      failedRequests: []
    });
  }

  public async isVisible(selector: string, timeoutMs = 1500): Promise<boolean> {
    try {
      await this.page.locator(selector).first().waitFor({ state: 'visible', timeout: timeoutMs });
      return true;
    } catch {
      return false;
    }
  }

  public async clickIfVisible(selector: string): Promise<boolean> {
    const ok = await this.isVisible(selector, 1200);
    if (!ok) return false;
    await this.page.locator(selector).first().click({ timeout: ACTION_TIMEOUT_MS });
    await this.waitForFrames(SETTLE_RAF_COUNT);
    return true;
  }

  public async openMenu(): Promise<void> {
    const drawer = this.page.locator('#kanto-mmo-menu-drawer');
    if (await drawer.isVisible().catch(() => false)) return;
    await this.page.locator('#btn-kanto-mmo-menu').click({ timeout: ACTION_TIMEOUT_MS });
    await drawer.waitFor({ state: 'visible', timeout: ACTION_TIMEOUT_MS });
    await this.waitForFrames(SETTLE_RAF_COUNT);
  }

  public async closeMenuIfOpen(): Promise<void> {
    const drawer = this.page.locator('#kanto-mmo-menu-drawer');
    if (await drawer.isVisible().catch(() => false)) {
      await this.page.locator('#btn-kanto-mmo-menu').click({ timeout: ACTION_TIMEOUT_MS });
      await drawer.waitFor({ state: 'hidden', timeout: ACTION_TIMEOUT_MS }).catch(() => {});
      await this.waitForFrames(SETTLE_RAF_COUNT);
    }
  }

  public async closeActiveOverlay(): Promise<void> {
    // 1. Try Escape first (real keyboard UX check)
    await this.page.keyboard.press('Escape');
    await this.waitForFrames(SETTLE_RAF_COUNT);

    // 2. If any modal close button is still visible, click it
    const closeBtn = this.page
      .locator(
        '[id^="btn-close-"]:visible, .modal-close:visible, .close-btn:visible, button[aria-label*="Cerrar" i]:visible, button[aria-label*="Close" i]:visible'
      )
      .first();
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click({ timeout: 3000 }).catch(() => {});
      await this.waitForFrames(SETTLE_RAF_COUNT);
    }

    // 3. Final safety fallback via stores so subsequent tour steps start clean
    await this.page.evaluate(async () => {
      const { useModalStore } = await import('../../../src/stores/modals.ts');
      const { useUIStore } = await import('../../../src/stores/ui.ts');
      useModalStore().closeAll();
      const ui = useUIStore();
      if (ui.isChatOpen) ui.isChatOpen = false;
      if (ui.activeTab !== 'map') ui.activeTab = 'map';
    });
    await this.page.keyboard.press('Escape').catch(() => {});
    await this.waitForFrames(SETTLE_RAF_COUNT);
  }

  public async runFullTour(): Promise<ViewportTourReport> {
    const startedAt = Temporal.Now.instant().toString();

    // 1. Initial idle Kanto MMO HUD over map (+ ratchets B7 & B5)
    await this.recordStep('hud_idle', async () => {
      const chipText =
        (await this.page
          .locator('#btn-mmo-route-chip')
          .textContent()
          .catch(() => '')) ?? '';
      if (chipText.includes('Pallet Town')) {
        throw new Error('Ratchet B7 failed: English "Pallet Town" still rendered in route chip');
      }
      const leftClusterIds = ['#btn-mmo-chat', '#btn-kanto-mmo-menu'];
      const leftClusterBoxes: Array<{ id: string; x: number; y: number; w: number; h: number }> =
        [];
      for (const selector of leftClusterIds) {
        const box = await this.page.locator(selector).boundingBox();
        if (!box) {
          throw new Error(
            `Ratchet HUD cluster failed: ${selector} has no bounding box on ${this.spec.id}`
          );
        }
        if (
          box.x < 0 ||
          box.y < 0 ||
          box.x + box.width > this.spec.width ||
          box.y + box.height > this.spec.height
        ) {
          throw new Error(
            `Ratchet HUD cluster failed: ${selector} (${Math.round(box.x)},${Math.round(box.y)} ${Math.round(box.width)}x${Math.round(box.height)}) clipped outside ${this.spec.width}x${this.spec.height}`
          );
        }
        leftClusterBoxes.push({ id: selector, x: box.x, y: box.y, w: box.width, h: box.height });
      }
      const bellBox = await this.page.locator('#btn-mmo-notifications').boundingBox();
      if (!bellBox) {
        throw new Error(
          `Ratchet notifications failed: #btn-mmo-notifications has no bounding box on ${this.spec.id}`
        );
      }
      if (
        bellBox.x < 0 ||
        bellBox.y < 0 ||
        bellBox.x + bellBox.width > this.spec.width ||
        bellBox.y + bellBox.height > this.spec.height
      ) {
        throw new Error(
          `Ratchet notifications failed: #btn-mmo-notifications clipped outside ${this.spec.width}x${this.spec.height}`
        );
      }
      for (let i = 0; i < leftClusterBoxes.length; i++) {
        for (let j = i + 1; j < leftClusterBoxes.length; j++) {
          const a = leftClusterBoxes[i]!;
          const b = leftClusterBoxes[j]!;
          const overlapsX =
            a.x < b.x + b.w - COLLISION_TOLERANCE_PX && a.x + a.w > b.x + COLLISION_TOLERANCE_PX;
          const overlapsY =
            a.y < b.y + b.h - COLLISION_TOLERANCE_PX && a.y + a.h > b.y + COLLISION_TOLERANCE_PX;
          if (overlapsX && overlapsY) {
            throw new Error(
              `Ratchet HUD cluster failed: ${a.id} overlaps ${b.id} on ${this.spec.id}`
            );
          }
        }
      }
      if (this.spec.id === 'desktop') {
        const menuBox = await this.page.locator('#btn-kanto-mmo-menu').boundingBox();
        if (!menuBox) {
          throw new Error('Ratchet Bug #8 failed: desktop #btn-kanto-mmo-menu has no bounding box');
        }
        if (menuBox.y + menuBox.height > this.spec.height - DESKTOP_MENU_BOTTOM_MARGIN_PX) {
          throw new Error(
            `Ratchet Bug #8 failed: desktop #btn-kanto-mmo-menu bottom=${Math.round(menuBox.y + menuBox.height)} > ${this.spec.height - DESKTOP_MENU_BOTTOM_MARGIN_PX}`
          );
        }
        if (menuBox.height < MIN_DESKTOP_MENU_HEIGHT_PX) {
          throw new Error(
            `Ratchet Bug #8 failed: desktop #btn-kanto-mmo-menu height=${Math.round(menuBox.height)} < ${MIN_DESKTOP_MENU_HEIGHT_PX}`
          );
        }
      }
      if (this.spec.id === 'mobile') {
        const debugVisible = await this.page
          .locator('#debug-trigger-btn')
          .isVisible()
          .catch(() => false);
        if (debugVisible) {
          const dbgBox = await this.page.locator('#debug-trigger-btn').boundingBox();
          if (dbgBox && dbgBox.width > 48) {
            throw new Error(
              `Ratchet B5 failed: mobile DEBUG button width=${dbgBox.width}px (expected mini icon <= 48px)`
            );
          }
        }
        const missionBox = await this.page.locator('.mmo-mission-wrap').boundingBox();
        const railBox = await this.page.locator('#kanto-team-rail').boundingBox();
        if (missionBox && railBox && railBox.y < missionBox.y + missionBox.height - 2) {
          throw new Error(
            `Ratchet mobile team-rail overlap failed: #kanto-team-rail y=${Math.round(railBox.y)} < .mmo-mission-wrap bottom=${Math.round(missionBox.y + missionBox.height)}`
          );
        }
      }
      const playerBox = await this.page
        .locator('#player-token')
        .boundingBox()
        .catch(() => null);
      if (playerBox) {
        const playerCenterX = playerBox.x + playerBox.width / 2;
        if (playerCenterX < this.spec.width * 0.2 || playerCenterX > this.spec.width * 0.8) {
          throw new Error(
            `Ratchet B6 failed: #player-token centerX=${Math.round(playerCenterX)}px outside [${Math.round(this.spec.width * 0.2)}, ${Math.round(this.spec.width * 0.8)}] on ${this.spec.id}`
          );
        }
      }
      return `Initial Kanto MMO HUD state (chip=${chipText.trim().slice(0, 32)}, tol=${COLLISION_TOLERANCE_PX}px)`;
    });

    // 2. HUD top-left & environment pills
    if (await this.isVisible('#btn-kanto-quest-log', 1500)) {
      await this.recordStep('hud_quest_log', async () => {
        await this.page.locator('#btn-kanto-quest-log').click({ timeout: ACTION_TIMEOUT_MS });
        await this.waitForFrames(SETTLE_RAF_COUNT);
      });
      await this.clickIfVisible('#btn-kanto-quest-log');
    } else {
      await this.recordMissing('hud_quest_log', '#btn-kanto-quest-log not visible');
    }

    if (await this.isVisible('#btn-mmo-daily-quests', 1500)) {
      await this.recordStep('hud_daily_quests', async () => {
        await this.page.locator('#btn-mmo-daily-quests').click({ timeout: ACTION_TIMEOUT_MS });
        await this.waitForFrames(SETTLE_RAF_COUNT);
        const descs = await this.page.locator('.mmo-daily-desc').allTextContents();
        if (descs.length === 0) {
          throw new Error('Ratchet daily quests failed: no .mmo-daily-desc elements rendered');
        }
        const rawTypeLeak = descs.find((d) => /\(Tipo:\s*[A-Z]{3,}\)/.test(d));
        if (rawTypeLeak) {
          throw new Error(`Ratchet daily quests failed: raw uppercase type in "${rawTypeLeak}"`);
        }
        const hudRootZ = await this.page
          .locator('.kanto-mmo-hud-root')
          .evaluate((el) => Number.parseInt(window.getComputedStyle(el).zIndex, 10) || 0);
        if (hudRootZ <= MIN_HUD_POPOVER_Z_INDEX) {
          throw new Error(
            `Ratchet Bug #4 failed: .kanto-mmo-hud-root z-index=${hudRootZ} (expected > ${MIN_HUD_POPOVER_Z_INDEX} above map pins)`
          );
        }
        if (this.spec.id === 'desktop') {
          const panelBox = await this.page.locator('#mmo-daily-quests-panel').boundingBox();
          const railBox = await this.page.locator('#kanto-team-rail').boundingBox();
          if (panelBox && railBox) {
            const horizontallyClear =
              panelBox.x >= railBox.x + railBox.width - COLLISION_TOLERANCE_PX;
            const verticallyClear =
              panelBox.y + panelBox.height <= railBox.y + COLLISION_TOLERANCE_PX;
            if (!horizontallyClear && !verticallyClear) {
              throw new Error(
                `Ratchet Bug #5 failed: desktop #mmo-daily-quests-panel (${Math.round(panelBox.x)},${Math.round(panelBox.y)} ${Math.round(panelBox.width)}x${Math.round(panelBox.height)}) overlaps #kanto-team-rail (${Math.round(railBox.x)},${Math.round(railBox.y)} ${Math.round(railBox.width)}x${Math.round(railBox.height)})`
              );
            }
          }
        }
        return `Daily quests descriptions rendered (${descs.length}, hudZ=${hudRootZ})`;
      });
      await this.clickIfVisible('#btn-mmo-daily-quests');
    } else {
      await this.recordMissing('hud_daily_quests', '#btn-mmo-daily-quests not visible');
    }

    if (await this.isVisible('#btn-mmo-route-chip', 1500)) {
      await this.recordStep('hud_route_chip_env', async () => {
        await this.page.locator('#btn-mmo-route-chip').click({ timeout: ACTION_TIMEOUT_MS });
        await this.waitForFrames(SETTLE_RAF_COUNT);
        await this.page
          .locator('#kanto-env-details-panel')
          .waitFor({ state: 'visible', timeout: ACTION_TIMEOUT_MS });
        const zCheck = await this.page.evaluate(() => {
          const rootEl = document.querySelector('.kanto-mmo-hud-root');
          const topRightEl = document.querySelector('.mmo-top-right-wrap');
          const missionEl = document.querySelector('.mmo-mission-wrap');
          const parseZ = (el: Element | null): number =>
            el ? Number.parseInt(window.getComputedStyle(el).zIndex, 10) || 0 : 0;
          return {
            rootZ: parseZ(rootEl),
            topRightZ: parseZ(topRightEl),
            missionZ: parseZ(missionEl)
          };
        });
        if (zCheck.rootZ <= MIN_HUD_POPOVER_Z_INDEX) {
          throw new Error(
            `Ratchet Bug #4 failed: .kanto-mmo-hud-root z-index=${zCheck.rootZ} with env panel open`
          );
        }
        if (zCheck.topRightZ <= zCheck.missionZ) {
          throw new Error(
            `Ratchet Bug #4 failed: .mmo-top-right-wrap z-index=${zCheck.topRightZ} <= .mmo-mission-wrap z-index=${zCheck.missionZ}`
          );
        }
        return `Env dropdown open (rootZ=${zCheck.rootZ}, topRightZ=${zCheck.topRightZ} > missionZ=${zCheck.missionZ})`;
      });
      await this.clickIfVisible('#btn-mmo-route-chip');
    } else {
      await this.recordMissing('hud_route_chip_env', '#btn-mmo-route-chip not visible');
    }

    if (await this.isVisible('#btn-mmo-route-spawns', 1500)) {
      await this.recordStep('modal_route_spawns', async () => {
        await this.page.locator('#btn-mmo-route-spawns').click({ timeout: ACTION_TIMEOUT_MS });
        await this.waitForFrames(SETTLE_RAF_COUNT);
      });
      await this.closeActiveOverlay();
    } else {
      await this.recordMissing('modal_route_spawns', '#btn-mmo-route-spawns not visible');
    }

    if (await this.isVisible('#btn-mmo-buffs-toggle', 1500)) {
      await this.recordStep('hud_buffs_toggle', async () => {
        await this.page.locator('#btn-mmo-buffs-toggle').click({ timeout: ACTION_TIMEOUT_MS });
        await this.waitForFrames(SETTLE_RAF_COUNT);
      });
      await this.clickIfVisible('#btn-mmo-buffs-toggle');
    } else {
      await this.recordMissing('hud_buffs_toggle', '#btn-mmo-buffs-toggle not visible');
    }

    // 3. Map tools (Free Map & Radar)
    if (await this.isVisible('#btn-free-map', 1200)) {
      let exitedViaPill = false;
      try {
        await this.recordStep('hud_free_map', async () => {
          await this.page.locator('#btn-free-map').click({ timeout: ACTION_TIMEOUT_MS });
          await this.waitForFrames(SETTLE_RAF_COUNT);
          const exitPill = this.page.locator('#btn-exit-free-map');
          await exitPill.waitFor({ state: 'visible', timeout: ACTION_TIMEOUT_MS });
          const exitBox = await exitPill.boundingBox();
          const chipBox = await this.page.locator('#btn-mmo-route-chip').boundingBox();
          if (!exitBox) {
            throw new Error('Ratchet Bug #3 failed: #btn-exit-free-map has no bounding box');
          }
          if (chipBox) {
            const overlapsX =
              exitBox.x < chipBox.x + chipBox.width - COLLISION_TOLERANCE_PX &&
              exitBox.x + exitBox.width > chipBox.x + COLLISION_TOLERANCE_PX;
            const overlapsY =
              exitBox.y < chipBox.y + chipBox.height - COLLISION_TOLERANCE_PX &&
              exitBox.y + exitBox.height > chipBox.y + COLLISION_TOLERANCE_PX;
            if (overlapsX && overlapsY) {
              throw new Error(
                `Ratchet Bug #3 failed: #btn-exit-free-map overlaps #btn-mmo-route-chip on ${this.spec.id}`
              );
            }
          }
          const hitTest = await this.page.evaluate(() => {
            const btn = document.querySelector('#btn-exit-free-map');
            if (!btn) return { ok: false, hitTag: 'missing' };
            const rect = btn.getBoundingClientRect();
            const hit = document.elementFromPoint(
              rect.left + rect.width / 2,
              rect.top + rect.height / 2
            );
            return {
              ok: Boolean(hit && (hit === btn || btn.contains(hit))),
              hitTag: hit ? `${hit.tagName}#${hit.id}.${hit.className}` : 'null'
            };
          });
          if (!hitTest.ok) {
            throw new Error(
              `Ratchet Bug #3 failed: #btn-exit-free-map center hit "${hitTest.hitTag}" instead of exit pill on ${this.spec.id}`
            );
          }
          return `#btn-exit-free-map unobstructed on ${this.spec.id}`;
        });
        exitedViaPill = await this.clickIfVisible('#btn-exit-free-map');
      } finally {
        if (!exitedViaPill) {
          await this.clickIfVisible('#btn-free-map');
        }
      }
    } else {
      await this.recordMissing('hud_free_map', '#btn-free-map not visible');
    }

    if (await this.isVisible('#btn-radar', 1200)) {
      await this.recordStep('hud_radar', async () => {
        await this.page.locator('#btn-radar').click({ timeout: ACTION_TIMEOUT_MS });
        await this.waitForFrames(SETTLE_RAF_COUNT);
      });
      await this.closeActiveOverlay();
    } else {
      await this.recordMissing('hud_radar', '#btn-radar not visible');
    }

    // 4. Notifications History & Global Chat
    if (await this.isVisible('#btn-mmo-notifications', 1500)) {
      await this.recordStep('hud_notifications', async () => {
        await this.page.locator('#btn-mmo-notifications').click({ timeout: ACTION_TIMEOUT_MS });
        await this.waitForFrames(SETTLE_RAF_COUNT);
        await this.page
          .locator('#mmo-notifications-panel')
          .waitFor({ state: 'visible', timeout: ACTION_TIMEOUT_MS });
        const panelCheck = await this.page.evaluate(() => {
          const panel = document.querySelector('#mmo-notifications-panel');
          const stack = document.querySelector('#notification-stack');
          if (!panel || !stack) return { ok: false, reason: 'missing panel or stack' };
          const rect = panel.getBoundingClientRect();
          const style = window.getComputedStyle(panel);
          const centerHit = document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2
          );
          const inBounds =
            rect.left >= -2 &&
            rect.top >= -2 &&
            rect.right <= window.innerWidth + 2 &&
            rect.bottom <= window.innerHeight + 2;
          return {
            ok: Boolean(centerHit && (centerHit === panel || panel.contains(centerHit))),
            anchoredInStack: stack.contains(panel),
            inBounds,
            bounds: `${Math.round(rect.left)},${Math.round(rect.top)}..${Math.round(rect.right)},${Math.round(rect.bottom)}`,
            bg: style.backgroundColor,
            opacity: style.opacity,
            hit: centerHit ? `${centerHit.tagName}#${centerHit.id}.${centerHit.className}` : 'null'
          };
        });
        if (!panelCheck.ok) {
          throw new Error(
            `Ratchet HUD notifications failed: panel obstructed by "${panelCheck.hit}" (bg=${panelCheck.bg}, op=${panelCheck.opacity})`
          );
        }
        if (!panelCheck.anchoredInStack) {
          throw new Error(
            'Ratchet HUD notifications failed: #mmo-notifications-panel is not anchored inside #notification-stack'
          );
        }
        if (!panelCheck.inBounds) {
          throw new Error(
            `Ratchet HUD notifications failed: panel out of bounds (${panelCheck.bounds}) on ${this.spec.width}x${this.spec.height}`
          );
        }
        return `Notifications panel anchored in stack (${panelCheck.bounds}, bg=${panelCheck.bg})`;
      });
      await this.closeActiveOverlay();
    } else {
      await this.recordMissing('hud_notifications', '#btn-mmo-notifications not visible');
    }

    // 4b. Notifications respect custom HUD position even while a modal is open
    await this.recordStep('hud_notifications_modal_anchored', async () => {
      await this.page.evaluate(async () => {
        const { useHudLayoutStore } = await import('../../../src/stores/hudLayout.ts');
        const { useModalStore } = await import('../../../src/stores/modals.ts');
        useHudLayoutStore().setWidgetPosition('notifications', 70, 12);
        useModalStore().open('Settings');
      });
      await this.waitForFrames(SETTLE_RAF_COUNT);
      const modalAnchorCheck = await this.page.evaluate(() => {
        const stack = document.querySelector('#notification-stack');
        if (!stack) return { ok: false, reason: 'missing #notification-stack' };
        const rect = stack.getBoundingClientRect();
        const isBottomForced = rect.top > window.innerHeight * 0.5;
        return {
          ok: !isBottomForced,
          top: Math.round(rect.top),
          left: Math.round(rect.left),
          reason: `stack jumped to top=${Math.round(rect.top)} (bottom half) while modal open`
        };
      });
      if (!modalAnchorCheck.ok) {
        throw new Error(`Ratchet HUD modal anchor failed: ${modalAnchorCheck.reason}`);
      }
      return `Notifications stayed at top=${modalAnchorCheck.top}, left=${modalAnchorCheck.left} with modal open`;
    });
    await this.page.evaluate(async () => {
      const { useHudLayoutStore } = await import('../../../src/stores/hudLayout.ts');
      useHudLayoutStore().resetLayout();
    });
    await this.closeActiveOverlay();

    if (await this.isVisible('#btn-mmo-chat', 1500)) {
      await this.recordStep('hud_global_chat', async () => {
        await this.page.locator('#btn-mmo-chat').click({ timeout: ACTION_TIMEOUT_MS });
        await this.waitForFrames(SETTLE_RAF_COUNT);
      });
      await this.closeActiveOverlay();
    } else {
      await this.recordMissing('hud_global_chat', '#btn-mmo-chat not visible');
    }

    // 5. Team rail slot 0 -> PokemonDetail modal
    if (await this.isVisible('#btn-team-rail-0', 1500)) {
      await this.recordStep('modal_team_rail_detail', async () => {
        await this.page.locator('#btn-team-rail-0').click({ timeout: ACTION_TIMEOUT_MS });
        await this.waitForFrames(SETTLE_RAF_COUNT);
      });
      await this.closeActiveOverlay();
    } else {
      await this.recordMissing('modal_team_rail_detail', '#btn-team-rail-0 not visible');
    }

    // 6. Eggs pill (conditional)
    if (await this.isVisible('#btn-mmo-eggs-pill', 1000)) {
      await this.recordStep('hud_eggs_pill', async () => {
        await this.page.locator('#btn-mmo-eggs-pill').click({ timeout: ACTION_TIMEOUT_MS });
        await this.waitForFrames(SETTLE_RAF_COUNT);
      });
      await this.closeActiveOverlay();
    }

    // 7. Menu Drawer states: base, submenus, search, favorite toggle
    await this.recordStep('hud_menu_drawer', async () => {
      await this.openMenu();
    });

    await this.recordStep('hud_menu_submenu_pokemon', async () => {
      await this.openMenu();
      await this.clickIfVisible('#btn-mmo-submenu-pokemon');
    });

    await this.recordStep('hud_menu_submenu_shops', async () => {
      await this.openMenu();
      await this.clickIfVisible('#btn-mmo-submenu-shops');
    });

    await this.recordStep('hud_menu_search_filter', async () => {
      await this.openMenu();
      const input = this.page.locator('#mmo-menu-search-input');
      await input.fill('pok', { timeout: ACTION_TIMEOUT_MS });
      await this.waitForFrames(SETTLE_RAF_COUNT);
    });

    await this.page
      .locator('#mmo-menu-search-input')
      .fill('')
      .catch(() => {});

    await this.recordStep('hud_menu_favorite_toggle', async () => {
      await this.openMenu();
      await this.clickIfVisible('#btn-mmo-fav-toggle-bag');
      return 'Toggled favorite on Mochila';
    });

    await this.closeMenuIfOpen();

    // 8. Every menu-reachable hosted view & modal
    for (const target of MENU_TARGETS) {
      await this.closeActiveOverlay();
      await this.openMenu();

      if (target.submenu && !(await this.isVisible(target.id, 700))) {
        await this.clickIfVisible(target.submenu);
      }

      const exists = await this.isVisible(target.id, 1200);
      if (!exists) {
        await this.closeMenuIfOpen();
        if (target.isOptional) {
          await this.recordMissing(
            target.slug,
            `Optional item ${target.id} not unlocked for fresh account`
          );
        } else {
          await this.recordMissing(target.slug, `Expected menu item ${target.id} not visible`);
        }
        continue;
      }

      await this.recordStep(target.slug, async () => {
        await this.page.locator(target.id).click({ timeout: ACTION_TIMEOUT_MS });
        await this.page
          .locator(
            '.base-modal-root:visible, [id^="kanto-mmo-view-modal-"]:visible, [role="dialog"]:visible'
          )
          .first()
          .waitFor({ state: 'visible', timeout: 5000 })
          .catch(() => {});
        await this.waitForFrames(12);
        if (target.slug === 'modal_arena') {
          const text = await this.page
            .locator('.milestone-track')
            .first()
            .textContent()
            .catch(() => '');
          if (text && text.toLowerCase().includes('naturepatch')) {
            throw new Error('Ratchet B1 failed: raw item ID "naturepatch" rendered in Arena');
          }
        }
        if (target.slug === 'modal_shop') {
          const firstCard = this.page.locator('.shop-item-card:not(.locked)').first();
          const plusBtn = firstCard.locator('[id^="shop-qty-plus-1-"]');
          const buyBtn = firstCard.locator('#shop-item-card-btn-comprar');
          if (!(await plusBtn.isVisible()) || !(await buyBtn.isVisible())) {
            throw new Error(
              'Ratchet Bug #9 failed: expected first unlocked shop card to expose +1 and COMPRAR buttons'
            );
          }
          // Hover first so globalHover.ts card lift settles before measuring qty 1->3 layout shift
          await plusBtn.hover({ timeout: ACTION_TIMEOUT_MS });
          let before = await buyBtn.boundingBox();
          for (let attempt = 0; attempt < MAX_LAYOUT_SETTLE_ATTEMPTS; attempt++) {
            await this.waitForFrames(SETTLE_RAF_COUNT);
            const next = await buyBtn.boundingBox();
            if (
              before &&
              next &&
              Math.abs(next.x - before.x) <= LAYOUT_SETTLE_EPSILON_PX &&
              Math.abs(next.y - before.y) <= LAYOUT_SETTLE_EPSILON_PX
            ) {
              before = next;
              break;
            }
            before = next;
          }
          await plusBtn.click({ timeout: ACTION_TIMEOUT_MS });
          await plusBtn.click({ timeout: ACTION_TIMEOUT_MS });
          await this.waitForFrames(SETTLE_RAF_COUNT);
          const after = await buyBtn.boundingBox();
          if (
            before &&
            after &&
            (Math.abs(after.x - before.x) > LAYOUT_SHIFT_TOLERANCE_PX ||
              Math.abs(after.y - before.y) > LAYOUT_SHIFT_TOLERANCE_PX)
          ) {
            throw new Error(
              `Ratchet Bug #9 failed: COMPRAR shifted (${Math.round(before.x)},${Math.round(before.y)}) -> (${Math.round(after.x)},${Math.round(after.y)}) when qty changed 1->3`
            );
          }
        }
        if (target.slug === 'modal_team' && this.spec.id === 'mobile') {
          const tabsBox = await this.page
            .locator('.team-header-tabs:visible')
            .first()
            .boundingBox();
          const closeBox = await this.page
            .locator('.modal-close-btn:visible')
            .first()
            .boundingBox();
          if (tabsBox && closeBox && tabsBox.x + tabsBox.width > closeBox.x) {
            throw new Error(
              `Ratchet Bug #10 failed: mobile .team-header-tabs right=${Math.round(tabsBox.x + tabsBox.width)} > closeBtn left=${Math.round(closeBox.x)}`
            );
          }
        }
        return target.isHostedView
          ? `Hosted view modal via ${target.id}`
          : `Standalone modal via ${target.id}`;
      });

      await this.closeActiveOverlay();
    }

    // 9. HUD Edit Mode
    await this.recordStep('hud_edit_mode', async () => {
      await this.page.evaluate(async () => {
        const { useHudLayoutStore } = await import('../../../src/stores/hudLayout.ts');
        useHudLayoutStore().setEditMode(true);
      });
      await this.page
        .locator('#btn-mmo-hud-done')
        .waitFor({ state: 'visible', timeout: ACTION_TIMEOUT_MS });
      await this.waitForFrames(SETTLE_RAF_COUNT);
      const editChecks = await this.page.evaluate(() => {
        const backdrop = document.querySelector('#mmo-hud-edit-backdrop');
        const banner = document.querySelector('.mmo-edit-banner');
        const root = document.querySelector('.kanto-mmo-hud-root');
        if (!backdrop || !banner || !root) {
          return { ok: false, reason: 'Missing edit backdrop, banner, or hud root' };
        }
        const backdropRect = backdrop.getBoundingClientRect();
        const bannerRect = banner.getBoundingClientRect();
        const bannerFontPx = Number.parseFloat(window.getComputedStyle(banner).fontSize);
        const rootZ = Number.parseInt(window.getComputedStyle(root).zIndex, 10) || 0;
        const centerHit = document.elementFromPoint(
          bannerRect.left + bannerRect.width / 2,
          bannerRect.top + bannerRect.height / 2
        );
        const backdropHit = document.elementFromPoint(
          window.innerWidth * 0.5,
          window.innerHeight * 0.35
        );
        return {
          ok: true,
          backdropCoversViewport:
            backdropRect.width >= window.innerWidth - 2 &&
            backdropRect.height >= window.innerHeight - 2,
          bannerUnobstructed: Boolean(
            centerHit && (centerHit === banner || banner.contains(centerHit))
          ),
          backdropBlocksGame: backdropHit === backdrop,
          bannerFontPx,
          rootZ,
          centerHitTag: centerHit
            ? `${centerHit.tagName}#${centerHit.id}.${centerHit.className}`
            : 'null',
          backdropHitTag: backdropHit
            ? `${backdropHit.tagName}#${backdropHit.id}.${backdropHit.className}`
            : 'null'
        };
      });
      if (!editChecks.ok) {
        throw new Error(`Ratchet HUD edit mode failed: ${editChecks.reason}`);
      }
      if (!editChecks.backdropCoversViewport) {
        throw new Error(
          'Ratchet HUD edit mode failed: #mmo-hud-edit-backdrop does not cover viewport'
        );
      }
      if (!editChecks.backdropBlocksGame) {
        throw new Error(
          `Ratchet HUD edit mode failed: game area hit "${editChecks.backdropHitTag}" instead of #mmo-hud-edit-backdrop`
        );
      }
      if (!editChecks.bannerUnobstructed) {
        throw new Error(
          `Ratchet HUD edit mode failed: .mmo-edit-banner covered by "${editChecks.centerHitTag}"`
        );
      }
      if (this.spec.id === 'desktop' && editChecks.bannerFontPx < 28) {
        throw new Error(
          `Ratchet HUD edit mode failed: desktop banner fontSize=${editChecks.bannerFontPx}px (expected >= 28px)`
        );
      }
      const eggsBox = await this.page.locator('#btn-mmo-eggs-pill').boundingBox();
      const menuBox = await this.page.locator('#btn-kanto-mmo-menu').boundingBox();
      if (eggsBox && menuBox) {
        const overlapsX =
          eggsBox.x < menuBox.x + menuBox.width - COLLISION_TOLERANCE_PX &&
          eggsBox.x + eggsBox.width > menuBox.x + COLLISION_TOLERANCE_PX;
        const overlapsY =
          eggsBox.y < menuBox.y + menuBox.height - COLLISION_TOLERANCE_PX &&
          eggsBox.y + eggsBox.height > menuBox.y + COLLISION_TOLERANCE_PX;
        if (overlapsX && overlapsY) {
          throw new Error(
            `Ratchet HUD edit mode failed: #btn-mmo-eggs-pill overlaps #btn-kanto-mmo-menu on ${this.spec.id}`
          );
        }
      }
      return `HUD edit mode locked (rootZ=${editChecks.rootZ}, font=${editChecks.bannerFontPx}px)`;
    });

    await this.clickIfVisible('#btn-mmo-hud-done');

    // 9b. Notifications bell stays flush to right edge with zero drift when leaving edit mode
    await this.recordStep('hud_notifications_edge_stability', async () => {
      await this.page.evaluate(async () => {
        const { useHudLayoutStore } = await import('../../../src/stores/hudLayout.ts');
        const store = useHudLayoutStore();
        store.setWidgetPosition('notifications', 99.4, 28);
        store.setEditMode(true);
      });
      await this.waitForFrames(SETTLE_RAF_COUNT);
      const bellInEdit = await this.page.locator('#btn-mmo-notifications').boundingBox();
      await this.page.evaluate(async () => {
        const { useHudLayoutStore } = await import('../../../src/stores/hudLayout.ts');
        useHudLayoutStore().setEditMode(false);
      });
      await this.waitForFrames(SETTLE_RAF_COUNT);
      const bellAfterEdit = await this.page.locator('#btn-mmo-notifications').boundingBox();
      if (!bellInEdit || !bellAfterEdit) {
        throw new Error('Ratchet notifications edge failed: missing #btn-mmo-notifications box');
      }
      const driftX = Math.abs(bellInEdit.x - bellAfterEdit.x);
      const driftY = Math.abs(bellInEdit.y - bellAfterEdit.y);
      const gapFromRight = this.spec.width - (bellAfterEdit.x + bellAfterEdit.width);
      if (driftX > COLLISION_TOLERANCE_PX || driftY > COLLISION_TOLERANCE_PX) {
        throw new Error(
          `Ratchet notifications edge failed: bell drifted (${Math.round(bellInEdit.x)},${Math.round(bellInEdit.y)}) -> (${Math.round(bellAfterEdit.x)},${Math.round(bellAfterEdit.y)}) exiting edit mode`
        );
      }
      if (gapFromRight > 20) {
        throw new Error(
          `Ratchet notifications edge failed: bell gapFromRight=${Math.round(gapFromRight)}px (expected <= 20px)`
        );
      }
      return `Bell locked flush right (gap=${Math.round(gapFromRight)}px, drift=${driftX.toFixed(1)}x${driftY.toFixed(1)}px)`;
    });
    await this.page.evaluate(async () => {
      const { useHudLayoutStore } = await import('../../../src/stores/hudLayout.ts');
      useHudLayoutStore().resetLayout();
    });

    const okSteps = this.steps.filter((s) => s.status === 'ok').length;
    const missingSteps = this.steps.filter((s) => s.status === 'missing').length;
    const errorSteps = this.steps.filter((s) => s.status === 'error').length;

    const report: ViewportTourReport = {
      viewport: this.spec.id,
      width: this.spec.width,
      height: this.spec.height,
      startedAt,
      finishedAt: Temporal.Now.instant().toString(),
      totalSteps: this.steps.length,
      okSteps,
      missingSteps,
      errorSteps,
      totalConsoleErrors: this.steps.reduce((acc, s) => acc + s.consoleErrors.length, 0),
      totalConsoleWarnings: this.steps.reduce((acc, s) => acc + s.consoleWarnings.length, 0),
      totalFailedRequests: this.steps.reduce((acc, s) => acc + s.failedRequests.length, 0),
      pageErrors: this.allPageErrors,
      steps: this.steps
    };

    await fileWriterQueue.safeWriteFile(
      `hud_tour_report_${this.spec.id}.json`,
      JSON.stringify(report, null, 2)
    );
    return report;
  }
}

test.describe('Kanto MMO HUD Comprehensive Visual & UX Tour', () => {
  for (const spec of VIEWPORTS) {
    test(`full HUD & modals tour (${spec.id} ${spec.width}x${spec.height})`, async ({ page }) => {
      const sim = new HudTourSimulation(page, spec);
      await sim.ensureReady();
      const report = await sim.runFullTour();
      console.log(
        `[HUD:TOUR:${spec.id.toUpperCase()}] ok=${report.okSteps} missing=${report.missingSteps} error=${report.errorSteps} consoleErr=${report.totalConsoleErrors} consoleWarn=${report.totalConsoleWarnings} netFail=${report.totalFailedRequests}`
      );
      sim.finish(`kanto_mmo_hud_tour_${spec.id}`, report.errorSteps > 0 ? 'failed' : 'passed');
      expect(report.errorSteps, `Error steps on ${spec.id}`).toBe(0);
      expect(report.totalConsoleErrors, `Console errors on ${spec.id}`).toBe(0);
      expect(report.totalFailedRequests, `Failed requests on ${spec.id}`).toBe(0);
    });
  }
});
