import { expect, test, type Page } from '@playwright/test';

import { BaseE2ESimulation } from './base_simulation.ts';

const MAX_PER_ACTION_TIMEOUT_MS = 10000 as const;

class LeagueRunSimulation extends BaseE2ESimulation {
  public constructor(page: Page) {
    super(page, 'LeagueRunSimulation');
  }

  public async initialize(): Promise<void> {
    await this.setup();
  }
}

test.describe('Plan 1 — Indigo Plateau League Hub, Corridor & Hall of Fame', () => {
  test('opens Indigo Plateau, starts a League run into Corridor, retires cleanly, and opens Hall of Fame', async ({
    page
  }) => {
    const sim = new LeagueRunSimulation(page);
    await sim.initialize();

    await page.evaluate(() => {
      const dbg = globalThis.__VITE_DEBUG__;
      if (!dbg) return;
      const setBadges = Reflect.get(dbg, 'setBadges');
      if (typeof setBadges === 'function') {
        setBadges(8);
      }
      const openModal = Reflect.get(dbg, 'openModal');
      if (typeof openModal === 'function') {
        openModal('IndigoPlateau');
      }
    });

    await expect(page.locator('#indigo-plateau-modal')).toBeVisible({
      timeout: MAX_PER_ACTION_TIMEOUT_MS
    });
    await expect(page.locator('#league-challenge-btn')).toBeEnabled({
      timeout: MAX_PER_ACTION_TIMEOUT_MS
    });

    await page.locator('#league-challenge-btn').click();
    await expect(page.locator('#league-corridor-modal')).toBeVisible({
      timeout: MAX_PER_ACTION_TIMEOUT_MS
    });
    await expect(page.locator('#league-corridor-next-btn')).toBeVisible({
      timeout: MAX_PER_ACTION_TIMEOUT_MS
    });
    await expect(page.locator('#league-corridor-next-btn')).toBeEnabled({
      timeout: MAX_PER_ACTION_TIMEOUT_MS
    });

    await page.locator('#league-corridor-retire-btn').click();
    await expect(page.locator('#confirm-ok-btn')).toBeVisible({
      timeout: MAX_PER_ACTION_TIMEOUT_MS
    });
    await page.locator('#confirm-ok-btn').click();

    await expect(page.locator('#indigo-plateau-modal')).toBeVisible({
      timeout: MAX_PER_ACTION_TIMEOUT_MS
    });

    await page.locator('#league-hof-btn').click();
    await expect(page.locator('#hall-of-fame-modal')).toBeVisible({
      timeout: MAX_PER_ACTION_TIMEOUT_MS
    });
  });
});
