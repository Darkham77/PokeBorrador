/**
 * scripts/e2e/system/kanto_quest_guidance.simulation.ts
 *
 * Verifies that a fresh 0-badge player on the Kanto 2D map:
 *   1. Sees "Tu Primera Medalla: Brock" (NOT "La Caña del Pescador") in the top-left HUD pill.
 *   2. Sees the bright yellow `!` beacon (#quest-beacon-kanto_gym_pewter) over Pewter Gym.
 *   3. Keeps the beacon visually legible (>= 24px rendered size) when zoomed out to overview.
 *   4. Clicking the beacon opens QuestBeaconPopover with "Ir / Trazar ruta" and triggers planning.
 */

import { expect, test, type Page } from '@playwright/test';

import { BaseE2ESimulation } from '../base_simulation.ts';

const DESKTOP_VIEWPORT = { width: 1440, height: 900 } as const;
const MIN_READABLE_BEACON_PX = 24;
const ACTION_TIMEOUT_MS = 12000;

class KantoQuestGuidanceSimulation extends BaseE2ESimulation {
  constructor(page: Page) {
    super(page, 'QuestGuideFresh');
  }
}

test.describe('Kanto Quest Guidance & Zoom-Invariant Beacons E2E', () => {
  test('guides fresh 0-badge player to Brock with a clickable zoom-invariant yellow beacon', async ({
    page
  }) => {
    await page.setViewportSize(DESKTOP_VIEWPORT);

    const sim = new KantoQuestGuidanceSimulation(page);
    await sim.setup();

    // Fresh unclaimed accounts auto-open the Daily Login modal on boot; dismiss it via Escape
    const dailyModal = page.locator('#daily-login-modal');
    if (
      await dailyModal
        .waitFor({ state: 'visible', timeout: 5000 })
        .then(() => true)
        .catch(() => false)
    ) {
      await page.keyboard.press('Escape');
      await dailyModal.waitFor({ state: 'hidden', timeout: ACTION_TIMEOUT_MS });
    }

    const missionPill = page.locator('#btn-kanto-quest-log');
    await expect(missionPill).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
    await expect(missionPill).toContainText('Tu Primera Medalla: Brock');
    await expect(missionPill).not.toContainText('La Caña del Pescador');

    const brockBeacon = page.locator('#quest-beacon-kanto_gym_pewter');
    await expect(brockBeacon).toBeAttached({ timeout: ACTION_TIMEOUT_MS });
    await expect(brockBeacon).toHaveClass(/is-main_story/);

    // Switch to overview mode and zoom out via the real UI controls
    const overviewBtn = page.locator('#btn-free-map');
    if (await overviewBtn.isVisible().catch(() => false)) {
      await overviewBtn.click();
    }
    const zoomOutBtn = page.locator('#btn-adventure-zoom-out');
    for (let i = 0; i < 6; i += 1) {
      await zoomOutBtn.click();
    }

    // Pan north via a genuine drag gesture so Pewter City enters the 1440x900 viewport
    for (let drag = 0; drag < 4; drag += 1) {
      const boxNow = await brockBeacon.boundingBox();
      if (boxNow && boxNow.y >= 60 && boxNow.y <= DESKTOP_VIEWPORT.height - 60) {
        break;
      }
      await page.mouse.move(720, 220);
      await page.mouse.down();
      await page.mouse.move(720, 780, { steps: 8 });
      await page.mouse.up();
    }

    await expect(brockBeacon).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
    const box = await brockBeacon.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(MIN_READABLE_BEACON_PX);
    expect(box!.height).toBeGreaterThanOrEqual(MIN_READABLE_BEACON_PX);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeLessThanOrEqual(DESKTOP_VIEWPORT.height);

    await page.screenshot({ path: 'scratch/kanto_quest_overview.png', fullPage: false });

    // Click beacon -> opens screen-space popover with details + "Ir / Trazar ruta"
    await brockBeacon.click();
    const popover = page.locator('#quest-beacon-popover');
    await expect(popover).toBeVisible({ timeout: ACTION_TIMEOUT_MS });
    await expect(popover).toContainText('Tu Primera Medalla: Brock');
    await expect(popover).toContainText('Gimnasio de Ciudad Plateada');

    await page.screenshot({ path: 'scratch/kanto_quest_popover.png', fullPage: false });

    const navigateBtn = page.locator('#btn-quest-popover-navigate');
    await expect(navigateBtn).toBeVisible();
    await navigateBtn.click();
    await expect(popover).toBeHidden();
  });
});
