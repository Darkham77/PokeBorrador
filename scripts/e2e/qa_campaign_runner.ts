/**
 * scripts/e2e/qa_campaign_runner.ts
 *
 * Zero-credit local Playwright multiplayer QA bot.
 * Runs 2 isolated BrowserContexts simultaneously (Team Unión vs Team Poder)
 * strictly against Local Prueba (Docker) (http://localhost:8020).
 * Captures desktop (1280x800) and mobile (390x844) screenshots and writes
 * a deduplicated Markdown report (`scratch/qa_run/<timestamp>/qa_report.md`).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { enableCompileCache } from 'node:module';
import path from 'node:path';

import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { defineCommand, runMain } from 'citty';

import { fileWriterQueue } from './helpers/fileWriterQueue.ts';
import {
  dismissDailyLoginModalIfOpen,
  openKantoMmoMenuDrawer,
  waitForKantoMapHud
} from './helpers/mmoHudNavHelper.ts';

enableCompileCache();

const DEFAULT_APP_URL = 'http://localhost:5173';
const DEFAULT_SUPABASE_URL = 'http://localhost:8020';
const LOCAL_DOCKER_DB_CONTAINER = 'pokevicio-supabase-db';
const DEFAULT_ACTION_TIMEOUT_MS = 10_000;
const DESKTOP_VIEWPORT = { width: 1280, height: 800 } as const;
const MOBILE_VIEWPORT = { width: 390, height: 844 } as const;

const BOT_UNION_EMAIL = 'cacacaca@hotmail.com';
const BOT_PODER_EMAIL = 'rodri@gmail.com';
const BOT_LOCAL_PASSWORD = 'PokeTest123!';

interface BotFinding {
  readonly bot: 'union' | 'poder';
  readonly kind: 'console_error' | 'page_error' | 'http_error' | 'broken_image' | 'step_fail';
  readonly step: string;
  readonly message: string;
}

interface StepResult {
  readonly bot: 'union' | 'poder';
  readonly name: string;
  readonly status: 'PASS' | 'FAIL';
  readonly durationMs: number;
  readonly detail: string;
}

interface ScreenshotRecord {
  readonly bot: 'union' | 'poder';
  readonly label: string;
  readonly viewport: 'desktop' | 'mobile';
  readonly relativePath: string;
}

function assertLocalSupabaseUrl(url: string): void {
  const parsed = new URL(url);
  if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error(
      `[qa:bot] SECURITY ABORT: Supabase URL "${url}" is not localhost/127.0.0.1. Cloud runs are strictly forbidden.`
    );
  }
}

function ensureLocalDockerBotAccounts(): void {
  const sql = `
UPDATE auth.users
SET encrypted_password = extensions.crypt('${BOT_LOCAL_PASSWORD}', extensions.gen_salt('bf')),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
WHERE email IN ('${BOT_UNION_EMAIL}', '${BOT_PODER_EMAIL}');

UPDATE public.profiles
SET role = 'admin', updated_at = now()
WHERE email IN ('${BOT_UNION_EMAIL}', '${BOT_PODER_EMAIL}');

UPDATE public.game_saves gs
SET save_data = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        gs.save_data - 'activeBattle' - 'battle',
        '{faction}',
        CASE WHEN p.email = '${BOT_UNION_EMAIL}' THEN '"union"'::jsonb ELSE '"poder"'::jsonb END,
        true
      ),
      '{money}',
      '500000'::jsonb,
      true
    ),
    '{battleCoins}',
    '1000'::jsonb,
    true
  ),
  '{team}',
  COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_set(
          jsonb_set(
            jsonb_set(
              jsonb_set(
                elem - 'status',
                '{level}',
                to_jsonb(
                  LEAST(
                    100,
                    20 + (
                      CASE
                        WHEN jsonb_typeof(gs.save_data->'badges') = 'array' THEN jsonb_array_length(gs.save_data->'badges')
                        ELSE 0
                      END
                    ) * 10
                  )
                ),
                true
              ),
              '{ivs}',
              '{"hp":31,"atk":31,"def":31,"spa":31,"spd":31,"spe":31}'::jsonb,
              true
            ),
            '{maxHp}',
            to_jsonb(GREATEST(COALESCE((elem->>'maxHp')::int, 20), 95)),
            true
          ),
          '{hp}',
          to_jsonb(GREATEST(COALESCE((elem->>'maxHp')::int, 20), 95)),
          true
        )
      )
      FROM jsonb_array_elements(COALESCE(gs.save_data->'team', '[]'::jsonb)) AS elem
    ),
    '[]'::jsonb
  ),
  true
), updated_at = now()
FROM public.profiles p
WHERE p.id = gs.user_id AND p.email IN ('${BOT_UNION_EMAIL}', '${BOT_PODER_EMAIL}');
`;
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      LOCAL_DOCKER_DB_CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1'
    ],
    { input: sql, stdio: ['pipe', 'pipe', 'pipe'] }
  );
}

function attachTelemetry(
  page: Page,
  bot: 'union' | 'poder',
  getCurrentStep: () => string,
  findings: BotFinding[]
): void {
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      findings.push({
        bot,
        kind: 'console_error',
        step: getCurrentStep(),
        message: msg.text()
      });
    }
  });
  page.on('pageerror', (err) => {
    findings.push({
      bot,
      kind: 'page_error',
      step: getCurrentStep(),
      message: err.message
    });
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('favicon')) {
      findings.push({
        bot,
        kind: 'http_error',
        step: getCurrentStep(),
        message: `${res.status()} ${res.url()}`
      });
    }
  });
}

async function auditBrokenImages(
  page: Page,
  bot: 'union' | 'poder',
  step: string,
  findings: BotFinding[]
): Promise<number> {
  const broken = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img'));
    return imgs
      .filter((img) => img.complete && img.naturalWidth === 0 && img.getAttribute('src'))
      .map((img) => img.getAttribute('src') ?? '');
  });
  for (const src of broken) {
    findings.push({
      bot,
      kind: 'broken_image',
      step,
      message: src
    });
  }
  return broken.length;
}

async function takeShot(
  page: Page,
  outDir: string,
  bot: 'union' | 'poder',
  label: string,
  viewport: 'desktop' | 'mobile',
  shots: ScreenshotRecord[]
): Promise<void> {
  const fileName = `${bot}_${viewport}_${label}.png`;
  const absPath = path.join(outDir, fileName);
  await page.screenshot({ path: absPath, fullPage: false });
  shots.push({
    bot,
    label,
    viewport,
    relativePath: fileName
  });
}

async function loginBot(
  page: Page,
  appUrl: string,
  email: string,
  password: string
): Promise<void> {
  await page.goto(appUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.evaluate(() => {
    localStorage.setItem('pwa_permissions_accepted', 'true');
    localStorage.setItem('pokevicio_selected_server_id', 'local_test');
    localStorage.setItem('pokevicio_session_mode', 'online');
  });
  await page.goto(appUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });

  const loginTab = page.locator('#login-auth-tab-login');
  if (await loginTab.isVisible({ timeout: 5000 }).catch(() => false)) {
    await loginTab.click();
  }

  const emailInput = page.locator('input[type="email"]').first();
  const passwordInput = page.locator('input[type="password"]').first();
  await emailInput.waitFor({ state: 'visible', timeout: DEFAULT_ACTION_TIMEOUT_MS });
  await emailInput.fill(email);
  await passwordInput.fill(password);

  const submitBtn = page.locator('#auth-online-login-btn-1');
  await submitBtn.waitFor({ state: 'visible', timeout: DEFAULT_ACTION_TIMEOUT_MS });
  await submitBtn.click({ timeout: DEFAULT_ACTION_TIMEOUT_MS });

  await waitForKantoMapHud(page, 25_000);
  await dismissDailyLoginModalIfOpen(page, 5000);
}

async function waitFrames(page: Page, count = 3): Promise<void> {
  for (let i = 0; i < count; i++) {
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    );
  }
}

async function dismissAnyOpenOverlay(page: Page): Promise<void> {
  const overlay = page.locator('.base-modal-root .modal-overlay').first();
  for (let i = 0; i < 8; i++) {
    const visible = await overlay.isVisible().catch(() => false);
    if (!visible) return;
    const closeBtn = page
      .locator(
        '#battle-arena-modal button[aria-label*="Cerrar" i], #battle-arena-modal button.close-btn, .base-modal-root button[aria-label*="Cerrar" i], .base-modal-root .modal-close-btn'
      )
      .first();
    if (await closeBtn.isVisible().catch(() => false)) {
      await closeBtn.click({ timeout: 2500 }).catch(() => {});
    } else {
      await page.keyboard.press('Escape').catch(() => {});
    }
    await waitFrames(page, 12);
  }
  // If battle overlay is still active (e.g., finishing animation), wait briefly and retry close button once
  const battleClose = page
    .locator('#battle-arena-modal button')
    .filter({ hasText: /^×$|^✕$/ })
    .first();
  if (await battleClose.isVisible().catch(() => false)) {
    await battleClose.click({ timeout: 2500 }).catch(() => {});
    await waitFrames(page, 12);
  }
}

async function runMenuSmoke(
  page: Page,
  bot: 'union' | 'poder',
  outDir: string,
  steps: StepResult[],
  findings: BotFinding[],
  shots: ScreenshotRecord[],
  setStep: (s: string) => void
): Promise<void> {
  const menuTargets: ReadonlyArray<{ label: string; submenu?: string; selector: string }> = [
    { label: 'bag', selector: '#btn-mmo-menu-bag' },
    { label: 'team', submenu: '#btn-mmo-submenu-pokemon', selector: '#btn-mmo-menu-team' },
    { label: 'box', submenu: '#btn-mmo-submenu-pokemon', selector: '#btn-mmo-menu-box' },
    { label: 'pokedex', submenu: '#btn-mmo-submenu-pokemon', selector: '#btn-mmo-menu-pokedex' },
    { label: 'daycare', submenu: '#btn-mmo-submenu-pokemon', selector: '#btn-mmo-menu-daycare' },
    { label: 'shop', submenu: '#btn-mmo-submenu-shops', selector: '#btn-mmo-menu-shop' },
    { label: 'market', submenu: '#btn-mmo-submenu-shops', selector: '#btn-mmo-menu-market' },
    { label: 'gyms', selector: '#btn-mmo-menu-gyms' },
    { label: 'social', selector: '#btn-mmo-menu-social' },
    { label: 'arena', selector: '#btn-mmo-menu-arena' },
    { label: 'war', selector: '#btn-mmo-menu-war' },
    { label: 'library', selector: '#btn-mmo-menu-library' },
    { label: 'profile', selector: '#btn-mmo-menu-profile' },
    { label: 'settings', selector: '#btn-mmo-menu-settings' }
  ];

  for (const target of menuTargets) {
    const start = Date.now();
    const stepName = `menu:${target.label}`;
    setStep(stepName);
    try {
      await dismissAnyOpenOverlay(page);
      await openKantoMmoMenuDrawer(page);
      const btn = page.locator(target.selector).first();
      if (target.submenu && !(await btn.isVisible().catch(() => false))) {
        const subBtn = page.locator(target.submenu).first();
        if (await subBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await subBtn.click();
          await waitFrames(page, 6);
        }
      }
      if (!(await btn.isVisible({ timeout: 3000 }).catch(() => false))) {
        await page.keyboard.press('Escape');
        steps.push({
          bot,
          name: stepName,
          status: 'FAIL',
          durationMs: Date.now() - start,
          detail: `Button ${target.selector} not visible in MMO drawer`
        });
        continue;
      }
      await btn.click();
      const modal = page.locator('.base-modal-root').first();
      await modal.waitFor({ state: 'visible', timeout: DEFAULT_ACTION_TIMEOUT_MS });
      await waitFrames(page, 12);
      const brokenCount = await auditBrokenImages(page, bot, stepName, findings);
      await takeShot(page, outDir, bot, target.label, 'desktop', shots);
      await page.keyboard.press('Escape');
      await modal.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
      steps.push({
        bot,
        name: stepName,
        status: brokenCount === 0 ? 'PASS' : 'FAIL',
        durationMs: Date.now() - start,
        detail:
          brokenCount === 0 ? 'Opened cleanly, 0 broken images' : `${brokenCount} broken images`
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      findings.push({ bot, kind: 'step_fail', step: stepName, message });
      steps.push({
        bot,
        name: stepName,
        status: 'FAIL',
        durationMs: Date.now() - start,
        detail: message
      });
      await dismissAnyOpenOverlay(page).catch(() => {});
    }
  }
}

async function pickBestMoveIndex(page: Page): Promise<number> {
  let bestIdx = -1;
  let bestPower = -1;
  for (let i = 0; i < 4; i++) {
    const m = page.locator(`#move-btn-${i}`).first();
    const isReady =
      (await m.isVisible().catch(() => false)) && !(await m.isDisabled().catch(() => true));
    if (!isReady) continue;
    const text = (await m.innerText().catch(() => '')) || '';
    const match = /POT:\s*(\d+)/i.exec(text);
    const power = match ? Number(match[1]) : 0;
    if (bestIdx === -1 || power > bestPower) {
      bestIdx = i;
      bestPower = power;
    }
  }
  return bestIdx;
}

async function runDeepFeatureChecks(
  page: Page,
  bot: 'union' | 'poder',
  outDir: string,
  steps: StepResult[],
  findings: BotFinding[],
  shots: ScreenshotRecord[],
  setStep: (s: string) => void
): Promise<void> {
  // 1. Library -> ALL tabs (incl. Economía y Tiendas)
  const libStart = Date.now();
  setStep('deep:library_economy');
  try {
    await dismissAnyOpenOverlay(page);
    await openKantoMmoMenuDrawer(page);
    await page.locator('#btn-mmo-menu-library').first().click();
    const modal = page.locator('.base-modal-root').first();
    await modal.waitFor({ state: 'visible', timeout: DEFAULT_ACTION_TIMEOUT_MS });
    const libTabs = modal.locator('[id^="library-tab-"]');
    const tabCount = await libTabs.count();
    let visitedLib = 0;
    for (let i = 0; i < tabCount; i++) {
      const tab = libTabs.nth(i);
      if (await tab.isVisible().catch(() => false)) {
        await tab.click({ timeout: 2500 }).catch(() => {});
        await waitFrames(page, 4);
        visitedLib += 1;
      }
    }
    const ecoTab = modal.locator('[id^="library-tab-econom"]').first();
    if (await ecoTab.isVisible().catch(() => false)) {
      await ecoTab.click({ timeout: 2500 }).catch(() => {});
      await waitFrames(page, 8);
    }
    const broken = await auditBrokenImages(page, bot, 'deep:library_economy', findings);
    await takeShot(page, outDir, bot, 'library_economy', 'desktop', shots);
    await page.keyboard.press('Escape');
    steps.push({
      bot,
      name: 'deep:library_economy',
      status: visitedLib > 0 && broken === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - libStart,
      detail: `Visited ${visitedLib}/${tabCount} Library tabs (broken imgs: ${broken})`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: 'deep:library_economy', message });
    steps.push({
      bot,
      name: 'deep:library_economy',
      status: 'FAIL',
      durationMs: Date.now() - libStart,
      detail: message
    });
  }

  // 1b. Global Market / GTS -> ALL tabs
  const mktStart = Date.now();
  setStep('deep:market_all_tabs');
  try {
    await dismissAnyOpenOverlay(page);
    await openKantoMmoMenuDrawer(page);
    const mktBtn = page.locator('#btn-mmo-menu-market').first();
    if (!(await mktBtn.isVisible().catch(() => false))) {
      await page.locator('#btn-mmo-submenu-shops').first().click();
      await waitFrames(page, 6);
    }
    await mktBtn.click();
    const modal = page.locator('.base-modal-root').first();
    await modal.waitFor({ state: 'visible', timeout: DEFAULT_ACTION_TIMEOUT_MS });
    const gtsTabs = modal.locator('[id^="gts-tab-"]');
    const gtsCount = await gtsTabs.count();
    let visitedGts = 0;
    for (let i = 0; i < gtsCount; i++) {
      const tab = gtsTabs.nth(i);
      if (await tab.isVisible().catch(() => false)) {
        await tab.click({ timeout: 2500 }).catch(() => {});
        await waitFrames(page, 6);
        visitedGts += 1;
      }
    }
    const broken = await auditBrokenImages(page, bot, 'deep:market_all_tabs', findings);
    await takeShot(page, outDir, bot, 'market_tabs', 'desktop', shots);
    await page.keyboard.press('Escape');
    steps.push({
      bot,
      name: 'deep:market_all_tabs',
      status: visitedGts > 0 && broken === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - mktStart,
      detail: `Visited ${visitedGts}/${gtsCount} Market/GTS tabs (broken imgs: ${broken})`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: 'deep:market_all_tabs', message });
    steps.push({
      bot,
      name: 'deep:market_all_tabs',
      status: 'FAIL',
      durationMs: Date.now() - mktStart,
      detail: message
    });
  }

  // 2. Bag -> Key Items tab (permanent rods & bicycle) + Materiales
  const bagStart = Date.now();
  setStep('deep:bag_key_items');
  try {
    await dismissAnyOpenOverlay(page);
    await openKantoMmoMenuDrawer(page);
    await page.locator('#btn-mmo-menu-bag').first().click();
    const modal = page.locator('.base-modal-root').first();
    await modal.waitFor({ state: 'visible', timeout: DEFAULT_ACTION_TIMEOUT_MS });
    const matTab = modal.locator('#inventory-main-tab-materiales').first();
    if (await matTab.isVisible().catch(() => false)) {
      await matTab.click({ timeout: 2500 }).catch(() => {});
      await waitFrames(page, 6);
    }
    const keyTab = modal.locator('#inventory-key-items-tab-btn').first();
    if (await keyTab.isVisible().catch(() => false)) {
      await keyTab.click({ timeout: 2500 }).catch(() => {});
      await waitFrames(page, 8);
    }
    const broken = await auditBrokenImages(page, bot, 'deep:bag_key_items', findings);
    await takeShot(page, outDir, bot, 'bag_key_items', 'desktop', shots);
    await page.keyboard.press('Escape');
    steps.push({
      bot,
      name: 'deep:bag_key_items',
      status: broken === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - bagStart,
      detail: broken === 0 ? 'Bag materials & key items tabs verified' : `${broken} broken images`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: 'deep:bag_key_items', message });
    steps.push({
      bot,
      name: 'deep:bag_key_items',
      status: 'FAIL',
      durationMs: Date.now() - bagStart,
      detail: message
    });
  }

  // 2b. Arena -> all 4 tabs (ranked, casual, replays, defense)
  const arenaStart = Date.now();
  setStep('deep:arena_all_tabs');
  try {
    await dismissAnyOpenOverlay(page);
    await openKantoMmoMenuDrawer(page);
    await page.locator('#btn-mmo-menu-arena').first().click();
    const modal = page.locator('.base-modal-root').first();
    await modal.waitFor({ state: 'visible', timeout: DEFAULT_ACTION_TIMEOUT_MS });
    const arenaTabs: ReadonlyArray<{ id: string; shot?: string }> = [
      { id: '#arena-tab-ranked' },
      { id: '#arena-tab-casual', shot: 'arena_casual' },
      { id: '#arena-tab-replays' },
      { id: '#arena-tab-defense', shot: 'arena_defense' }
    ];
    let visited = 0;
    for (const tab of arenaTabs) {
      const btn = modal.locator(tab.id).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click({ timeout: 2500 }).catch(() => {});
        await waitFrames(page, 8);
        visited += 1;
        if (tab.shot) {
          await takeShot(page, outDir, bot, tab.shot, 'desktop', shots);
        }
      }
    }
    const broken = await auditBrokenImages(page, bot, 'deep:arena_all_tabs', findings);
    await page.keyboard.press('Escape');
    steps.push({
      bot,
      name: 'deep:arena_all_tabs',
      status: visited > 0 && broken === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - arenaStart,
      detail: `Visited ${visited}/4 Arena tabs (broken imgs: ${broken})`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: 'deep:arena_all_tabs', message });
    steps.push({
      bot,
      name: 'deep:arena_all_tabs',
      status: 'FAIL',
      durationMs: Date.now() - arenaStart,
      detail: message
    });
  }

  // 3b. War modal overview check
  const warStart = Date.now();
  setStep('deep:war_overview');
  try {
    await dismissAnyOpenOverlay(page);
    await openKantoMmoMenuDrawer(page);
    await page.locator('#btn-mmo-menu-war').first().click();
    const modal = page.locator('.base-modal-root').first();
    await modal.waitFor({ state: 'visible', timeout: DEFAULT_ACTION_TIMEOUT_MS });
    await waitFrames(page, 10);
    const broken = await auditBrokenImages(page, bot, 'deep:war_overview', findings);
    await takeShot(page, outDir, bot, 'war_overview', 'desktop', shots);
    await page.keyboard.press('Escape');
    steps.push({
      bot,
      name: 'deep:war_overview',
      status: broken === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - warStart,
      detail: broken === 0 ? 'War modal overview verified' : `${broken} broken images`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: 'deep:war_overview', message });
    steps.push({
      bot,
      name: 'deep:war_overview',
      status: 'FAIL',
      durationMs: Date.now() - warStart,
      detail: message
    });
  }

  // 3. Daycare -> Missions / Warehouse tabs
  const dcStart = Date.now();
  setStep('deep:daycare_tabs');
  try {
    await dismissAnyOpenOverlay(page);
    await openKantoMmoMenuDrawer(page);
    const dcBtn = page.locator('#btn-mmo-menu-daycare').first();
    if (!(await dcBtn.isVisible().catch(() => false))) {
      await page.locator('#btn-mmo-submenu-pokemon').first().click();
      await waitFrames(page, 6);
    }
    await dcBtn.click();
    const modal = page.locator('.base-modal-root').first();
    await modal.waitFor({ state: 'visible', timeout: DEFAULT_ACTION_TIMEOUT_MS });
    const missionsTab = modal.locator('#missions-tab-daycare, [id*="mission"]').first();
    if (await missionsTab.isVisible({ timeout: 3000 }).catch(() => false)) {
      await missionsTab.click();
      await waitFrames(page, 10);
    }
    const broken = await auditBrokenImages(page, bot, 'deep:daycare_tabs', findings);
    await takeShot(page, outDir, bot, 'daycare_missions', 'desktop', shots);
    await page.keyboard.press('Escape');
    steps.push({
      bot,
      name: 'deep:daycare_tabs',
      status: broken === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - dcStart,
      detail: broken === 0 ? 'Daycare missions tab verified' : `${broken} broken images`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: 'deep:daycare_tabs', message });
    steps.push({
      bot,
      name: 'deep:daycare_tabs',
      status: 'FAIL',
      durationMs: Date.now() - dcStart,
      detail: message
    });
  }

  // 4. Story & Daily Quests HUD + EventMissions modal
  const questStart = Date.now();
  setStep('deep:quests_hud');
  try {
    await dismissAnyOpenOverlay(page);
    const storyBtn = page.locator('#btn-kanto-quest-log').first();
    let storyOpened = false;
    if (await storyBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await storyBtn.click({ timeout: 2500 }).catch(() => {});
      await waitFrames(page, 6);
      storyOpened = await page
        .locator('#kanto-quest-log-panel')
        .isVisible()
        .catch(() => false);
      if (storyOpened) {
        await takeShot(page, outDir, bot, 'quest_log', 'desktop', shots);
        await storyBtn.click({ timeout: 2500 }).catch(() => {});
        await waitFrames(page, 4);
      }
    }
    const dailyBtn = page.locator('#btn-mmo-daily-quests').first();
    let dailyOpened = false;
    let missionsModalOpened = false;
    if (await dailyBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await dailyBtn.click({ timeout: 2500 }).catch(() => {});
      await waitFrames(page, 6);
      dailyOpened = await page
        .locator('#mmo-daily-quests-panel')
        .isVisible()
        .catch(() => false);
      if (dailyOpened) {
        await takeShot(page, outDir, bot, 'daily_quests', 'desktop', shots);
        const openMissionsBtn = page.locator('#btn-mmo-daily-open-missions').first();
        if (await openMissionsBtn.isVisible().catch(() => false)) {
          await openMissionsBtn.click({ timeout: 2500 }).catch(() => {});
          missionsModalOpened = await page
            .locator('.base-modal-root')
            .first()
            .isVisible({ timeout: 3500 })
            .catch(() => false);
          if (missionsModalOpened) {
            await waitFrames(page, 10);
            await takeShot(page, outDir, bot, 'event_missions_modal', 'desktop', shots);
          }
        }
      }
    }
    const broken = await auditBrokenImages(page, bot, 'deep:quests_hud', findings);
    await dismissAnyOpenOverlay(page);
    steps.push({
      bot,
      name: 'deep:quests_hud',
      status: broken === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - questStart,
      detail: `Story HUD: ${storyOpened ? 'ok' : 'n/a'}, Daily HUD: ${dailyOpened ? 'ok' : 'n/a'}, Modal: ${missionsModalOpened ? 'ok' : 'no'} (broken imgs: ${broken})`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: 'deep:quests_hud', message });
    steps.push({
      bot,
      name: 'deep:quests_hud',
      status: 'FAIL',
      durationMs: Date.now() - questStart,
      detail: message
    });
  }

  // 5. Route Chip (weather/season/faction) & Route Spawns modal (incl. rod tabs if present)
  const spStart = Date.now();
  setStep('deep:route_spawns');
  try {
    await dismissAnyOpenOverlay(page);
    const chipBtn = page.locator('#btn-mmo-route-chip').first();
    if (await chipBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await chipBtn.click({ timeout: 2500 }).catch(() => {});
      await waitFrames(page, 6);
      await takeShot(page, outDir, bot, 'route_env_dropdown', 'desktop', shots);
      await chipBtn.click({ timeout: 2500 }).catch(() => {});
      await waitFrames(page, 4);
    }
    const spawnsBtn = page.locator('#btn-mmo-route-spawns').first();
    let visitedRodTabs = 0;
    if (
      (await spawnsBtn.isVisible({ timeout: 2500 }).catch(() => false)) &&
      !(await spawnsBtn.isDisabled().catch(() => true))
    ) {
      await spawnsBtn.click({ timeout: 3000 }).catch(() => {});
      const modal = page.locator('.base-modal-root').first();
      if (await modal.isVisible({ timeout: 4000 }).catch(() => false)) {
        await waitFrames(page, 8);
        const rodTabs = modal.locator('[id^="btn-spawns-rod-"]');
        const rodCount = await rodTabs.count();
        for (let i = 0; i < rodCount; i++) {
          const tab = rodTabs.nth(i);
          if (await tab.isVisible().catch(() => false)) {
            await tab.click({ timeout: 2000 }).catch(() => {});
            await waitFrames(page, 5);
            visitedRodTabs += 1;
          }
        }
        await takeShot(page, outDir, bot, 'route_spawns', 'desktop', shots);
      }
    }
    const broken = await auditBrokenImages(page, bot, 'deep:route_spawns', findings);
    await dismissAnyOpenOverlay(page);
    steps.push({
      bot,
      name: 'deep:route_spawns',
      status: broken === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - spStart,
      detail: `Route env & spawns verified (rod tabs visited: ${visitedRodTabs}, broken imgs: ${broken})`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: 'deep:route_spawns', message });
    steps.push({
      bot,
      name: 'deep:route_spawns',
      status: 'FAIL',
      durationMs: Date.now() - spStart,
      detail: message
    });
  }
}

async function clickVisibleRouteExit(page: Page): Promise<boolean> {
  const routeCandidates = page.locator('button:visible');
  const count = await routeCandidates.count();
  for (let i = 0; i < count; i++) {
    const candidate = routeCandidates.nth(i);
    const text = ((await candidate.innerText().catch(() => '')) || '').trim();
    if (!/ruta\s*\d+/i.test(text)) continue;
    const box = await candidate.boundingBox().catch(() => null);
    if (
      box &&
      box.width > 0 &&
      box.height > 0 &&
      box.x >= 0 &&
      box.y >= 0 &&
      box.x < DESKTOP_VIEWPORT.width &&
      box.y < DESKTOP_VIEWPORT.height
    ) {
      await candidate.click({ timeout: 5000 }).catch(() => {});
      await waitFrames(page, 20);
      return true;
    }
  }
  return false;
}

async function runCityAndGymCheck(
  page: Page,
  bot: 'union' | 'poder',
  outDir: string,
  steps: StepResult[],
  findings: BotFinding[],
  shots: ScreenshotRecord[],
  setStep: (s: string) => void
): Promise<void> {
  const start = Date.now();
  const stepName = 'play:city_gym_check';
  setStep(stepName);
  try {
    await dismissAnyOpenOverlay(page);
    const gymBtn = page
      .locator('.adventure-hud-actions button:visible, button:visible')
      .filter({ hasText: /gimnasio/i })
      .first();
    const hasGym = await gymBtn.isVisible({ timeout: 2500 }).catch(() => false);
    if (!hasGym) {
      steps.push({
        bot,
        name: stepName,
        status: 'PASS',
        durationMs: Date.now() - start,
        detail: 'No gym building at current node (skipped cleanly)'
      });
      return;
    }
    await gymBtn.click({ timeout: 4000 }).catch(() => {});
    await waitFrames(page, 12);
    const broken = await auditBrokenImages(page, bot, stepName, findings);
    await takeShot(page, outDir, bot, 'city_gym_modal', 'desktop', shots);
    await dismissAnyOpenOverlay(page);
    steps.push({
      bot,
      name: stepName,
      status: broken === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start,
      detail: `Gym modal inspected from map (broken imgs: ${broken})`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: stepName, message });
    steps.push({
      bot,
      name: stepName,
      status: 'FAIL',
      durationMs: Date.now() - start,
      detail: message
    });
  }
}

async function handleForcedSwitchIfOpen(page: Page): Promise<boolean> {
  // Only act when the "CAMBIAR POKÉMON" forced-switch modal is actually open
  const switchModal = page
    .locator('.base-modal-root')
    .filter({ hasText: /cambiar pokémon/i })
    .first();
  if (!(await switchModal.isVisible().catch(() => false))) return false;
  const firstOption = switchModal
    .locator('.pokemon-card, [data-pokemon-uid], .selection-card, button.poke-row')
    .first();
  if (await firstOption.isVisible().catch(() => false)) {
    await firstOption.click({ timeout: 2500 }).catch(() => {});
    await waitFrames(page, 18);
    return true;
  }
  return false;
}

interface BattleLoopResult {
  readonly turnsPlayed: number;
  readonly outcome: 'WIN' | 'LOSS' | 'ENDED';
}

async function runBattleTurnLoop(
  page: Page,
  maxTurns: number,
  onBeforeExit?: () => Promise<void>
): Promise<BattleLoopResult> {
  let turnsPlayed = 0;
  let outcome: 'WIN' | 'LOSS' | 'ENDED' = 'ENDED';
  const deadline = Date.now() + 60_000;
  for (let turn = 0; turn < maxTurns && Date.now() < deadline; turn++) {
    await handleForcedSwitchIfOpen(page);

    // Click canonical BattleFinishOverlay buttons immediately when visible
    const finishExitBtn = page.locator('#exit-battle-btn, #kanto-stop-hunt-btn').first();
    if (await finishExitBtn.isVisible().catch(() => false)) {
      const logText =
        (await page
          .locator('#battle-arena-modal')
          .innerText()
          .catch(() => '')) || '';
      if (/¡Ganaste/i.test(logText)) outcome = 'WIN';
      else if (/No te quedan Pokémon sanos|perdiste/i.test(logText)) outcome = 'LOSS';
      if (onBeforeExit) await onBeforeExit();
      await finishExitBtn.click({ timeout: 2500 }).catch(() => {});
      await waitFrames(page, 14);
      break;
    }

    const startEncounterBtn = page.locator('#start-encounter-btn').first();
    if (await startEncounterBtn.isVisible().catch(() => false)) {
      await startEncounterBtn.click({ timeout: 2500 }).catch(() => {});
      await waitFrames(page, 12);
      continue;
    }

    // Dismiss victory/defeat/whiteout confirmation buttons if visible
    const confirmBtn = page
      .locator(
        '.base-modal-root button:has-text("TERMINAR COMBATE"), .base-modal-root button:has-text("CONTINUAR"), .base-modal-root button:has-text("ACEPTAR"), .base-modal-root button:has-text("ENTENDIDO"), .base-modal-root button:has-text("VOLVER"), .base-modal-root button:has-text("CERRAR"), .base-modal-root button:has-text("OK")'
      )
      .first();
    if (await confirmBtn.isVisible().catch(() => false)) {
      await confirmBtn.click({ timeout: 2500 }).catch(() => {});
      await waitFrames(page, 12);
      continue;
    }

    const enabledMove = page
      .locator(
        '#move-btn-0:not([disabled]), #move-btn-1:not([disabled]), #move-btn-2:not([disabled]), #move-btn-3:not([disabled])'
      )
      .first();
    const ready = await enabledMove
      .waitFor({ state: 'visible', timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (!ready) {
      if (await handleForcedSwitchIfOpen(page)) continue;
      // Stop loop once the battle modal is no longer visible
      const stillBattle = await page
        .locator('#battle-arena-modal')
        .first()
        .isVisible()
        .catch(() => false);
      if (!stillBattle) break;
      continue;
    }

    const bestIdx = await pickBestMoveIndex(page);
    if (bestIdx >= 0) {
      await page
        .locator(`#move-btn-${bestIdx}`)
        .first()
        .click({ timeout: 4000 })
        .catch(() => {});
    } else {
      await enabledMove.click({ timeout: 4000 }).catch(() => {});
    }
    turnsPlayed += 1;
    await waitFrames(page, 22);
  }
  return { turnsPlayed, outcome };
}

async function playGymChallenge(
  page: Page,
  bot: 'union' | 'poder',
  outDir: string,
  steps: StepResult[],
  findings: BotFinding[],
  shots: ScreenshotRecord[],
  setStep: (s: string) => void
): Promise<void> {
  const start = Date.now();
  const stepName = 'play:gym_challenge';
  setStep(stepName);
  try {
    let gymsFought = 0;
    let gymsWon = 0;
    let totalTurns = 0;
    let totalBroken = 0;
    let lastOutcome: 'WIN' | 'LOSS' | 'ENDED' = 'ENDED';

    for (let attempt = 0; attempt < 3; attempt++) {
      await dismissAnyOpenOverlay(page);
      if (attempt > 0) await waitFrames(page, 18);
      await openKantoMmoMenuDrawer(page);
      const gymsMenuBtn = page.locator('#btn-mmo-menu-gyms').first();
      if (!(await gymsMenuBtn.isVisible({ timeout: 4000 }).catch(() => false))) break;
      await gymsMenuBtn.click();
      const modal = page.locator('.base-modal-root').first();
      const modalOpened = await modal
        .waitFor({ state: 'visible', timeout: DEFAULT_ACTION_TIMEOUT_MS })
        .then(() => true)
        .catch(() => false);
      if (!modalOpened) break;
      await waitFrames(page, 10);

      const challengeBtn = modal.locator('button.pv-challenge-btn:not([disabled])').first();
      const canChallenge = await challengeBtn.isVisible({ timeout: 3000 }).catch(() => false);
      if (!canChallenge) {
        await page.keyboard.press('Escape');
        break;
      }

      await challengeBtn.click({ timeout: 5000 }).catch(() => {});
      const move0 = page.locator('#move-btn-0').first();
      const entered = await move0
        .waitFor({ state: 'visible', timeout: 15_000 })
        .then(() => true)
        .catch(() => false);
      if (!entered) {
        await dismissAnyOpenOverlay(page);
        break;
      }

      gymsFought += 1;
      await waitFrames(page, 10);
      await takeShot(
        page,
        outDir,
        bot,
        attempt === 0 ? 'gym_battle_turn1' : `gym_${attempt + 1}_turn1`,
        'desktop',
        shots
      );

      const { turnsPlayed, outcome } = await runBattleTurnLoop(page, 25, async () => {
        await takeShot(
          page,
          outDir,
          bot,
          attempt === 0 ? 'gym_battle_end' : `gym_${attempt + 1}_end`,
          'desktop',
          shots
        );
      });

      totalTurns += turnsPlayed;
      lastOutcome = outcome;
      if (outcome === 'WIN') gymsWon += 1;
      totalBroken += await auditBrokenImages(page, bot, stepName, findings);
      await dismissAnyOpenOverlay(page);

      if (outcome !== 'WIN') break;
    }

    if (gymsFought === 0) {
      steps.push({
        bot,
        name: stepName,
        status: 'PASS',
        durationMs: Date.now() - start,
        detail: 'No unlocked gym challenge available yet (inspected cleanly)'
      });
      return;
    }

    steps.push({
      bot,
      name: stepName,
      status: totalTurns > 0 && totalBroken === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start,
      detail: `Gyms: ${gymsWon}/${gymsFought} won, last=${lastOutcome}, ${totalTurns} turn(s) (broken imgs: ${totalBroken})`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: stepName, message });
    steps.push({
      bot,
      name: stepName,
      status: 'FAIL',
      durationMs: Date.now() - start,
      detail: message
    });
    await dismissAnyOpenOverlay(page).catch(() => {});
  }
}

async function playWildBattle(
  page: Page,
  bot: 'union' | 'poder',
  outDir: string,
  steps: StepResult[],
  findings: BotFinding[],
  shots: ScreenshotRecord[],
  setStep: (s: string) => void
): Promise<void> {
  const start = Date.now();
  const stepName = 'play:wild_battle';
  setStep(stepName);
  try {
    await dismissAnyOpenOverlay(page);

    const huntBtn = page.locator('#btn-hud-hunt, #btn-hud-hunt-water, #btn-hud-fish').first();
    if (!(await huntBtn.isVisible().catch(() => false))) {
      await clickVisibleRouteExit(page);
      const goBtn = page.locator('#btn-planning-go').first();
      if (await goBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
        await goBtn.click().catch(() => {});
      }
    }

    const huntReady = await huntBtn
      .waitFor({ state: 'visible', timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    if (huntReady) {
      await huntBtn.click().catch(() => {});
    }

    const move0 = page.locator('#move-btn-0').first();
    const inBattle = await move0
      .waitFor({ state: 'visible', timeout: 15_000 })
      .then(() => true)
      .catch(() => false);

    if (!inBattle) {
      await takeShot(page, outDir, bot, 'hunt_debug', 'desktop', shots).catch(() => {});
      steps.push({
        bot,
        name: stepName,
        status: 'FAIL',
        durationMs: Date.now() - start,
        detail: 'Did not enter a wild battle (move-btn-0 not visible)'
      });
      return;
    }

    await waitFrames(page, 10);
    await takeShot(page, outDir, bot, 'battle_turn1', 'desktop', shots);

    const { turnsPlayed, outcome } = await runBattleTurnLoop(page, 15);

    const brokenCount = await auditBrokenImages(page, bot, stepName, findings);
    await dismissAnyOpenOverlay(page);
    steps.push({
      bot,
      name: stepName,
      status: turnsPlayed > 0 && brokenCount === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - start,
      detail: `Wild battle ${outcome} in ${turnsPlayed} turn(s) (broken imgs: ${brokenCount})`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: stepName, message });
    steps.push({
      bot,
      name: stepName,
      status: 'FAIL',
      durationMs: Date.now() - start,
      detail: message
    });
  }
}

async function runSingleBot(
  context: BrowserContext,
  bot: 'union' | 'poder',
  email: string,
  appUrl: string,
  outDir: string,
  steps: StepResult[],
  findings: BotFinding[],
  shots: ScreenshotRecord[]
): Promise<void> {
  const page = await context.newPage();
  let currentStep = 'bootstrap';
  const setStep = (s: string): void => {
    currentStep = s;
  };
  attachTelemetry(page, bot, () => currentStep, findings);

  // Desktop login & map check
  const loginStart = Date.now();
  setStep('login');
  try {
    await loginBot(page, appUrl, email, BOT_LOCAL_PASSWORD);
    const broken = await auditBrokenImages(page, bot, 'login', findings);
    await takeShot(page, outDir, bot, 'map_home', 'desktop', shots);
    steps.push({
      bot,
      name: 'login',
      status: broken === 0 ? 'PASS' : 'FAIL',
      durationMs: Date.now() - loginStart,
      detail: `Logged in as ${email} (broken imgs: ${broken})`
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    findings.push({ bot, kind: 'step_fail', step: 'login', message });
    steps.push({
      bot,
      name: 'login',
      status: 'FAIL',
      durationMs: Date.now() - loginStart,
      detail: message
    });
    return;
  }

  // Close any stale overlay/battle modal before probing HUD controls
  await dismissAnyOpenOverlay(page);

  // If bot resumed inside an active battle modal, finish/play it BEFORE opening menus
  const resumedBattle = await page
    .locator('.quick-team-grid, #move-btn-0')
    .first()
    .isVisible()
    .catch(() => false);
  if (resumedBattle) {
    await playWildBattle(page, bot, outDir, steps, findings, shots, setStep);
    await dismissAnyOpenOverlay(page);
  }

  // Fast fail guard: if battle overlay is still blocking the HUD, abort menu smoke instead of timing out 14x
  const isBlocked = await page
    .locator('.base-modal-root .modal-overlay')
    .first()
    .isVisible()
    .catch(() => false);
  if (isBlocked) {
    steps.push({
      bot,
      name: 'menu:smoke_guard',
      status: 'FAIL',
      durationMs: 0,
      detail: 'Skipped menu smoke because a modal overlay (likely active battle) remained open'
    });
  } else {
    // Full menu smoke sweep (all 14 main modals)
    await runMenuSmoke(page, bot, outDir, steps, findings, shots, setStep);

    // Deep feature tab checks (Library ALL tabs, Market/GTS ALL tabs, Bag key items, Arena 4 tabs, Daycare missions)
    await runDeepFeatureChecks(page, bot, outDir, steps, findings, shots, setStep);
  }

  // City gym modal inspection when standing in a city with a Gym
  await runCityAndGymCheck(page, bot, outDir, steps, findings, shots, setStep);

  // If battle overlay is still blocking, skip gym challenge cleanly
  const gymBlocked = await page
    .locator('.base-modal-root .modal-overlay')
    .first()
    .isVisible()
    .catch(() => false);
  if (!gymBlocked) {
    await playGymChallenge(page, bot, outDir, steps, findings, shots, setStep);
  } else {
    steps.push({
      bot,
      name: 'play:gym_challenge',
      status: 'FAIL',
      durationMs: 0,
      detail: 'Skipped gym challenge because a blocking overlay remained open'
    });
  }

  // Real gameplay: travel via any visible RUTA sign, hunt, and play a wild battle tactically
  if (!resumedBattle) {
    await playWildBattle(page, bot, outDir, steps, findings, shots, setStep);
  }

  // Mobile viewport snapshot
  const mobStart = Date.now();
  setStep('mobile_viewport');
  await page.setViewportSize(MOBILE_VIEWPORT);
  await takeShot(page, outDir, bot, 'map_mobile', 'mobile', shots);
  steps.push({
    bot,
    name: 'mobile_viewport',
    status: 'PASS',
    durationMs: Date.now() - mobStart,
    detail: 'Captured 390x844 mobile HUD'
  });

  await page.close();
}

function buildMarkdownReport(
  _outDir: string,
  appUrl: string,
  supabaseUrl: string,
  durationMs: number,
  steps: readonly StepResult[],
  findings: readonly BotFinding[],
  shots: readonly ScreenshotRecord[]
): string {
  const passed = steps.filter((s) => s.status === 'PASS').length;
  const failed = steps.filter((s) => s.status === 'FAIL').length;

  const uniqueFindings = new Map<string, { finding: BotFinding; count: number }>();
  for (const f of findings) {
    const key = `${f.kind}|${f.step}|${f.message}`;
    const prev = uniqueFindings.get(key);
    if (prev) prev.count += 1;
    else uniqueFindings.set(key, { finding: f, count: 1 });
  }

  const lines: string[] = [
    '# QA Multiplayer Bot Report',
    '',
    `- **App URL:** ${appUrl}`,
    `- **Supabase Local URL:** ${supabaseUrl}`,
    `- **Total Duration:** ${(durationMs / 1000).toFixed(1)}s`,
    `- **Steps:** ${passed} PASS / ${failed} FAIL (${steps.length} total)`,
    `- **Unique Findings:** ${uniqueFindings.size}`,
    '',
    '## Steps',
    '',
    '| Bot | Step | Status | Duration | Detail |',
    '| :--- | :--- | :---: | ---: | :--- |'
  ];

  for (const s of steps) {
    const detailClean = s.detail.split('\n')[0]?.slice(0, 120) ?? s.detail;
    lines.push(
      `| \`${s.bot}\` | \`${s.name}\` | ${s.status === 'PASS' ? 'PASS' : 'FAIL'} | ${s.durationMs}ms | ${detailClean.replace(/\|/g, '/')} |`
    );
  }

  lines.push('', '## Findings (Deduplicated)', '');
  if (uniqueFindings.size === 0) {
    lines.push('- Zero console errors, page errors, HTTP >=400, or broken images.');
  } else {
    for (const { finding, count } of uniqueFindings.values()) {
      lines.push(
        `- **[${finding.kind}]** (\`${finding.bot}\` @ \`${finding.step}\`, ×${count}): ${finding.message}`
      );
    }
  }

  lines.push('', '## Screenshots', '');
  for (const shot of shots) {
    lines.push(
      `- \`${shot.bot}\` (${shot.viewport}) — **${shot.label}**: \`${shot.relativePath}\``
    );
  }

  return lines.join('\n') + '\n';
}

const main = defineCommand({
  meta: {
    name: 'qa:bot',
    version: '1.0.0',
    description:
      'Runs 2 simultaneous local Playwright bots (Team Unión vs Team Poder) against Docker local_test and writes qa_report.md.'
  },
  args: {
    headed: {
      type: 'boolean',
      default: false,
      description: 'Run browsers in visible headed mode instead of headless.'
    },
    appUrl: {
      type: 'string',
      default: DEFAULT_APP_URL,
      description: 'Local Vite app URL.'
    },
    supabaseUrl: {
      type: 'string',
      default: DEFAULT_SUPABASE_URL,
      description: 'Local Docker Supabase URL (localhost only).'
    }
  },
  async run({ args }) {
    assertLocalSupabaseUrl(args.supabaseUrl);
    ensureLocalDockerBotAccounts();

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const relOutDir = path.join('scratch', 'qa_run', stamp);
    const absOutDir = path.resolve(process.cwd(), relOutDir);
    await fs.mkdir(absOutDir, { recursive: true });

    const steps: StepResult[] = [];
    const findings: BotFinding[] = [];
    const shots: ScreenshotRecord[] = [];
    const startMs = Date.now();

    const browser = await chromium.launch({ headless: !args.headed });
    try {
      const ctxUnion = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
      const ctxPoder = await browser.newContext({ viewport: DESKTOP_VIEWPORT });

      await Promise.all([
        runSingleBot(
          ctxUnion,
          'union',
          BOT_UNION_EMAIL,
          args.appUrl,
          absOutDir,
          steps,
          findings,
          shots
        ),
        runSingleBot(
          ctxPoder,
          'poder',
          BOT_PODER_EMAIL,
          args.appUrl,
          absOutDir,
          steps,
          findings,
          shots
        )
      ]);

      await ctxUnion.close();
      await ctxPoder.close();
    } finally {
      await browser.close();
    }

    const durationMs = Date.now() - startMs;
    const report = buildMarkdownReport(
      absOutDir,
      args.appUrl,
      args.supabaseUrl,
      durationMs,
      steps,
      findings,
      shots
    );
    await fileWriterQueue.safeWriteFile('scripts/e2e/results/qa_report.md', report);

    const failCount = steps.filter((s) => s.status === 'FAIL').length;
    console.log(
      `[qa:bot] Done in ${(durationMs / 1000).toFixed(1)}s | PASS: ${steps.length - failCount} | FAIL: ${failCount} | Findings: ${findings.length}`
    );
    console.log('[qa:bot] Report: scripts/e2e/results/qa_report.md');
    console.log(`[qa:bot] Screenshots: ${relOutDir}`);
    if (failCount > 0) {
      process.exitCode = 1;
    }
  }
});

void runMain(main);
