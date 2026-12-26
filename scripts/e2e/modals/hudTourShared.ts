import fs from 'node:fs';

import type { Page } from '@playwright/test';

export interface PokemonSeedSpec {
  readonly id: string;
  readonly level: number;
}

export interface PopulatedSeedOptions {
  readonly teamSpecs: readonly PokemonSeedSpec[];
  readonly boxSpecs: readonly PokemonSeedSpec[];
  readonly inventoryItems: Record<string, number>;
  readonly money: number;
  readonly battleCoins: number;
  readonly trainerLevel?: number;
}

export interface ModalScrollResult {
  readonly found: boolean;
  readonly maxScrollPx: number;
  readonly scrollTopPx: number;
}

export interface ViewportDomMetrics {
  readonly hasOverflow: boolean;
  readonly brokenImages: number;
  readonly brokenSrcs: string[];
}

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
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    for (let i = 0; i < limit; i++) {
      const pending = Array.from(document.querySelectorAll('img')).some((img) => {
        const rect = img.getBoundingClientRect();
        const inViewport =
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom > 0 &&
          rect.right > 0 &&
          rect.top < vh &&
          rect.left < vw;
        return inViewport && !img.complete;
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

export async function openKantoMenu(page: Page): Promise<void> {
  const drawer = page.locator('#kanto-mmo-menu-drawer');
  if (await drawer.isVisible().catch(() => false)) return;
  await page.locator('#btn-kanto-mmo-menu').click();
  await drawer.waitFor({ state: 'visible', timeout: 6000 });
  await waitAnimationFrames(page, 3);
}

export async function openKantoMenuItem(
  page: Page,
  menuButtonId: string,
  submenuButtonId?: string
): Promise<void> {
  await closeActiveOverlays(page);
  await openKantoMenu(page);
  if (submenuButtonId) {
    const target = page.locator(menuButtonId);
    if (!(await target.isVisible().catch(() => false))) {
      await page.locator(submenuButtonId).click();
      await waitAnimationFrames(page, 3);
    }
  }
  await page.locator(menuButtonId).click();
  await waitAnimationFrames(page, 10);
  await waitForImagesDecoded(page, 90);
}

export async function scrollActiveModalToRatio(
  page: Page,
  ratio: number
): Promise<ModalScrollResult> {
  const clampedRatio = Math.max(0, Math.min(1, ratio));
  const result = await page.evaluate((targetRatio) => {
    const visibleModalRoots = Array.from(
      document.querySelectorAll<HTMLElement>(
        '#kanto-mmo-view-modal, .modal-overlay, [role="dialog"], .base-modal-shell'
      )
    ).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    const scopeRoot = visibleModalRoots[visibleModalRoots.length - 1] ?? document.body;
    const candidates: HTMLElement[] = [
      scopeRoot,
      ...Array.from(
        scopeRoot.querySelectorAll<HTMLElement>(
          '.custom-scrollbar-vicio, .custom-scrollbar, .modal-body, .modal-content, .tab-panel, .shop-grid-wrapper, .inventory-grid-wrapper, .missions-modal-content-inner, .class-selection-grid, .class-selection-container'
        )
      )
    ];
    let target: HTMLElement | null = null;
    let maxScroll = 0;
    for (const el of candidates) {
      const avail = Math.max(0, el.scrollHeight - el.clientHeight);
      if (avail > 16 && avail > maxScroll) {
        maxScroll = Math.round(avail);
        target = el;
      }
    }
    if (!target) {
      return { found: false, maxScrollPx: 0, scrollTopPx: 0 };
    }
    target.scrollTop = targetRatio >= 1 ? target.scrollHeight : Math.round(maxScroll * targetRatio);
    return {
      found: true,
      maxScrollPx: maxScroll,
      scrollTopPx: Math.round(target.scrollTop)
    };
  }, clampedRatio);
  await waitAnimationFrames(page, 4);
  await waitForImagesDecoded(page, 90);
  return result;
}

export async function collectViewportMetrics(page: Page): Promise<ViewportDomMetrics> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const brokenSrcs: string[] = [];
    for (const img of Array.from(document.querySelectorAll('img'))) {
      const rect = img.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const inViewport = rect.bottom > 0 && rect.right > 0 && rect.top < vh && rect.left < vw;
      const isBrokenLoaded = img.complete && img.naturalWidth === 0;
      const isStalledInViewport = inViewport && !img.complete;
      if (isBrokenLoaded || isStalledInViewport) {
        brokenSrcs.push(img.getAttribute('src') ?? img.alt ?? 'unnamed');
      }
    }
    return {
      hasOverflow: doc.scrollWidth > doc.clientWidth + 2,
      brokenImages: brokenSrcs.length,
      brokenSrcs: brokenSrcs.slice(0, 8)
    };
  });
}

export const DEFAULT_POPULATED_TEAM_SPECS: readonly PokemonSeedSpec[] = [
  { id: 'bulbasaur', level: 16 },
  { id: 'charmander', level: 18 },
  { id: 'squirtle', level: 17 },
  { id: 'pikachu', level: 22 },
  { id: 'pidgeotto', level: 20 },
  { id: 'gyarados', level: 25 }
];

export const DEFAULT_POPULATED_BOX_SPECS: readonly PokemonSeedSpec[] = [
  { id: 'eevee', level: 15 },
  { id: 'snorlax', level: 30 },
  { id: 'gengar', level: 35 },
  { id: 'dragonite', level: 55 }
];

export async function bootstrapPopulatedHudSimulation(
  sim: {
    readonly isSqlite: boolean;
    readonly cleanupDb: () => Promise<void>;
    readonly dbPath: string;
    readonly setup: () => Promise<void>;
  },
  page: Page,
  options: PopulatedSeedOptions
): Promise<void> {
  if (sim.isSqlite) {
    await sim.cleanupDb();
    if (fs.existsSync(sim.dbPath)) {
      throw new Error(`Expected isolated SQLite DB to be wiped before seeding: ${sim.dbPath}`);
    }
  }

  await sim.setup();
  await page.locator('#btn-kanto-mmo-menu').waitFor({ state: 'visible', timeout: 10000 });
  await dismissDailyLoginIfOpen(page);
  await seedPopulatedHudAccount(page, options);
}

export async function seedPopulatedHudAccount(
  page: Page,
  options: PopulatedSeedOptions
): Promise<void> {
  await page.evaluate(async (seed) => {
    const { useGameStore } = await import('../../../src/stores/game.ts');
    const { pokemonDebugService } = await import('../../../src/logic/debug/pokemonDebugService.ts');
    const { requirePokemonSpeciesId } = await import('../../../src/data/pokemon/pokedex.ts');

    const gameStore = useGameStore();
    gameStore.state.starterChosen = true;
    if (typeof seed.trainerLevel === 'number') {
      gameStore.state.trainerLevel = seed.trainerLevel;
    }
    gameStore.state.team = seed.teamSpecs.map((spec) =>
      pokemonDebugService.generate({
        id: requirePokemonSpeciesId(spec.id),
        level: spec.level
      })
    );
    gameStore.state.box = seed.boxSpecs.map((spec) =>
      pokemonDebugService.generate({
        id: requirePokemonSpeciesId(spec.id),
        level: spec.level
      })
    );
    gameStore.state.inventory = { ...gameStore.state.inventory, ...seed.inventoryItems };
    gameStore.state.money = seed.money;
    gameStore.state.battleCoins = seed.battleCoins;
    await gameStore.save(false, true, true);
  }, options);

  await waitAnimationFrames(page, 6);
}
