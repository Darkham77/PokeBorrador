import { expect, type Page } from '@playwright/test';

import { MAX_PER_ACTION_TIMEOUT_MS } from '../simulation_config.ts';

const DAILY_LOGIN_PROBE_TIMEOUT_MS = 4000;
const OVERLAY_HIDE_TIMEOUT_MS = 5000;
const MAX_OVERLAY_DISMISS_ATTEMPTS = 3;

export async function dismissDailyLoginModalIfOpen(
  page: Page,
  waitTimeoutMs: number = DAILY_LOGIN_PROBE_TIMEOUT_MS
): Promise<void> {
  const dailyModal = page.locator('#daily-login-modal');
  const isVisible = await dailyModal
    .waitFor({ state: 'visible', timeout: waitTimeoutMs })
    .then(() => true)
    .catch(() => false);
  if (!isVisible) return;
  await page.keyboard.press('Escape');
  await expect(dailyModal).toBeHidden({ timeout: OVERLAY_HIDE_TIMEOUT_MS });
}

async function dismissBlockingModalOverlays(page: Page): Promise<void> {
  const overlay = page.locator('.base-modal-root .modal-overlay').first();
  for (let attempt = 0; attempt < MAX_OVERLAY_DISMISS_ATTEMPTS; attempt++) {
    const visible = await overlay.isVisible().catch(() => false);
    if (!visible) return;
    await page.keyboard.press('Escape');
    await overlay.waitFor({ state: 'hidden', timeout: OVERLAY_HIDE_TIMEOUT_MS }).catch(() => {});
  }
}

export async function waitForKantoMapHud(
  page: Page,
  timeout: number = MAX_PER_ACTION_TIMEOUT_MS
): Promise<void> {
  const menuBtn = page.locator('#btn-kanto-mmo-menu').filter({ visible: true }).first();
  await expect(menuBtn).toBeVisible({ timeout });
}

export async function openKantoMmoMenuDrawer(page: Page): Promise<void> {
  const drawer = page.locator('#kanto-mmo-menu-drawer');
  if (await drawer.isVisible().catch(() => false)) return;
  await dismissDailyLoginModalIfOpen(page);
  await dismissBlockingModalOverlays(page);
  const menuBtn = page.locator('#btn-kanto-mmo-menu').filter({ visible: true }).first();
  await expect(menuBtn).toBeVisible({ timeout: MAX_PER_ACTION_TIMEOUT_MS });
  await menuBtn.click();
  await expect(drawer).toBeVisible({ timeout: MAX_PER_ACTION_TIMEOUT_MS });
}

export async function navigateToHomeViaMmoHud(page: Page): Promise<void> {
  await openKantoMmoMenuDrawer(page);
  const homeItem = page.locator('#btn-mmo-menu-home');
  await expect(homeItem).toBeVisible({ timeout: MAX_PER_ACTION_TIMEOUT_MS });
  await homeItem.click();
  const homeView = page.locator('#home-view-container').first();
  await expect(homeView).toBeVisible({ timeout: MAX_PER_ACTION_TIMEOUT_MS });
}

export async function openDaycareViaMmoHud(page: Page): Promise<void> {
  await openKantoMmoMenuDrawer(page);
  const daycareItem = page.locator('#btn-mmo-menu-daycare');
  if (!(await daycareItem.isVisible().catch(() => false))) {
    const pokemonSubmenu = page.locator('#btn-mmo-submenu-pokemon');
    await expect(pokemonSubmenu).toBeVisible({ timeout: MAX_PER_ACTION_TIMEOUT_MS });
    await pokemonSubmenu.click();
  }
  await expect(daycareItem).toBeVisible({ timeout: MAX_PER_ACTION_TIMEOUT_MS });
  await daycareItem.click();
}

export async function openDaycareMissionsTab(page: Page): Promise<void> {
  const daycareTab = page.locator('#missions-tab-daycare');
  await expect(daycareTab).toBeVisible({ timeout: MAX_PER_ACTION_TIMEOUT_MS });
  await daycareTab.click();
}

export async function switchToLegacyMapCardsViaDebugToggle(page: Page): Promise<void> {
  await dismissDailyLoginModalIfOpen(page);
  await dismissBlockingModalOverlays(page);
  const debugTrigger = page.locator('#debug-trigger-btn');
  await expect(debugTrigger).toBeVisible({ timeout: MAX_PER_ACTION_TIMEOUT_MS });
  await debugTrigger.click();
  const toggleBtn = page.locator('#debug-toggle-legacy-hud-btn');
  await expect(toggleBtn).toBeVisible({ timeout: MAX_PER_ACTION_TIMEOUT_MS });
  await toggleBtn.click();
  const cardsToggleBtn = page.locator('#toggle-kanto-2d-map-btn');
  if (await cardsToggleBtn.isVisible().catch(() => false)) {
    const label = await cardsToggleBtn.innerText();
    if (label.toLowerCase().includes('tarjetas')) {
      await cardsToggleBtn.click();
    }
  }
}
