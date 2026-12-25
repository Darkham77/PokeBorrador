import fs from 'node:fs';

import type { Page } from '@playwright/test';

export function rotateReportDirectory(currentDir: string, previousDir: string): void {
  if (fs.existsSync(currentDir)) {
    fs.rmSync(previousDir, { recursive: true, force: true });
    fs.cpSync(currentDir, previousDir, { recursive: true });
    fs.rmSync(currentDir, { recursive: true, force: true });
  }
  fs.mkdirSync(currentDir, { recursive: true });
}

export async function waitAnimationFrames(page: Page, count: number): Promise<void> {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

export async function waitForImagesDecoded(page: Page, maxFrames = 90): Promise<void> {
  await page.evaluate(async (limit) => {
    for (let i = 0; i < limit; i++) {
      const pending = Array.from(document.querySelectorAll('img')).some((img) => {
        const rect = img.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && !img.complete;
      });
      if (!pending) return;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, maxFrames);
}

export async function dismissDailyLoginIfOpen(page: Page, waitTimeoutMs = 3000): Promise<void> {
  const dailyModal = page.locator('#daily-login-modal');
  const opened = await dailyModal
    .waitFor({ state: 'visible', timeout: waitTimeoutMs })
    .then(() => true)
    .catch(() => false);
  if (!opened) return;
  await page.keyboard.press('Escape');
  await dailyModal.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  await waitAnimationFrames(page, 3);
}

export async function closeActiveOverlays(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await waitAnimationFrames(page, 3);
  await page.keyboard.press('Escape');
  await waitAnimationFrames(page, 3);
  await page.evaluate(async () => {
    const { useModalStore } = await import('../../../src/stores/modals.ts');
    const { useUIStore } = await import('../../../src/stores/ui.ts');
    useModalStore().closeAll();
    const ui = useUIStore();
    if (ui.activeTab !== 'map') ui.activeTab = 'map';
  });
  await waitAnimationFrames(page, 3);
}
