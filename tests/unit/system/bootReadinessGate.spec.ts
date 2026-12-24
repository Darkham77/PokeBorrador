import { gsap } from 'gsap';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  resolveLoadingStatusText,
  shouldShowLoadingOverlay
} from '@/composables/system/appLoadingHelper';
import { useLoadingStore } from '@/stores/loading';

describe('Boot Readiness Gate (loadingStore)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('tracks isBootComplete latch across sealBoot and resetBoot', () => {
    const store = useLoadingStore();
    expect(store.isBootComplete).toBe(false);

    store.sealBoot();
    expect(store.isBootComplete).toBe(true);

    store.resetBoot();
    expect(store.isBootComplete).toBe(false);
  });

  it('auto-finishes a task when timeoutMs elapses and cancels cleanly on manual finish', () => {
    const holder: { cb: (() => void) | null } = { cb: null };
    const fakeTween = { kill: vi.fn() } as unknown as gsap.core.Tween;
    vi.spyOn(gsap, 'delayedCall').mockImplementation((_delay, callback) => {
      holder.cb = callback as () => void;
      return fakeTween;
    });

    const store = useLoadingStore();
    store.start('world-canvas-prewarm', 'Optimizando mapa...', '', true, '🗺️', {
      timeoutMs: 8000
    });
    expect(store.isActive).toBe(true);

    // Timeout fires -> finishes task automatically
    holder.cb?.();
    expect(store.isActive).toBe(false);

    // Manual finish kills the pending failsafe tween
    store.start('world-data', 'Sincronizando...', '', true, '🌍', { timeoutMs: 10000 });
    store.finish('world-data');
    expect(fakeTween.kill).toHaveBeenCalledTimes(1);
    expect(store.isActive).toBe(false);
  });

  it('does not let a stale failsafe finish a restarted task with the same id', () => {
    const callbacks: Array<() => void> = [];
    const fakeTween = { kill: vi.fn() } as unknown as gsap.core.Tween;
    vi.spyOn(gsap, 'delayedCall').mockImplementation((_delay, callback) => {
      callbacks.push(callback as () => void);
      return fakeTween;
    });

    const store = useLoadingStore();
    store.start('world-data', 'First', '', true, '🌍', { timeoutMs: 5000 });
    store.start('world-data', 'Second', '', true, '🌍', { timeoutMs: 5000 });

    // Triggering the first (stale) callback must NOT clear the active second task
    callbacks[0]?.();
    expect(store.isActive).toBe(true);
    expect(store.current?.message).toBe('Second');

    // Triggering the current callback clears it
    callbacks[1]?.();
    expect(store.isActive).toBe(false);
  });
});

describe('appLoadingHelper boot gate integration', () => {
  it('keeps overlay visible while isBootComplete is false even if gameReady and isGateOpen are true', () => {
    expect(
      shouldShowLoadingOverlay({
        updateModalType: null,
        isStandaloneDevPage: false,
        isUpdateAvailable: false,
        hasUser: true,
        isLoginPage: false,
        loadingActive: false,
        gameReady: true,
        isGateOpen: true,
        isBootComplete: false
      })
    ).toBe(true);

    expect(
      shouldShowLoadingOverlay({
        updateModalType: null,
        isStandaloneDevPage: false,
        isUpdateAvailable: false,
        hasUser: true,
        isLoginPage: false,
        loadingActive: false,
        gameReady: true,
        isGateOpen: true,
        isBootComplete: true
      })
    ).toBe(false);
  });

  it('maps boot phase ids to clear status labels', () => {
    expect(resolveLoadingStatusText('world-data')).toBe('SINCRONIZANDO MUNDO...');
    expect(resolveLoadingStatusText('world-continent')).toBe('PREPARANDO MAPA...');
    expect(resolveLoadingStatusText('world-canvas-prewarm')).toBe('OPTIMIZANDO ZOOM...');
    expect(resolveLoadingStatusText('unknown-task')).toBe('CONECTANDO...');
    expect(resolveLoadingStatusText(null)).toBe('CONECTANDO...');
  });
});
