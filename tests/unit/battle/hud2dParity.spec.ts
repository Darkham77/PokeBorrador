import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import type { MapRouteId } from '@/data/world/map-assets';
import { resolveKantoNodeMarker } from '@/logic/adventure/kantoMapMarkers';
import { maybeAutoOpenDailyLoginModal } from '@/logic/quests/dailyLoginAutoPrompt';
import { safeStorage } from '@/logic/utils/storage';
import { useGameStore } from '@/stores/game';
import { useWarStore } from '@/stores/war';

const SAMPLE_MAPS: readonly MapRouteId[] = ['route1', 'route2', 'route3'];

describe('Territory flags in kantoMapMarkers', () => {
  it('returns neutral, union, and poder flag states on eligible routes without defender info', () => {
    const baseCtx = {
      allMapIds: SAMPLE_MAPS,
      validMapIdSet: new Set(SAMPLE_MAPS),
      capturedSet: new Set<MapRouteId>(),
      claimedSpawnSet: new Set<string>(),
      seenSet: new Set<string>(),
      caughtSet: new Set<string>(),
      playerFaction: 'union' as const,
      playerClass: null,
      classData: null,
      nowMs: Temporal.Instant.from('2026-12-23T15:00:00Z').epochMilliseconds,
      activeGuardian: null
    };

    const neutralMarker = resolveKantoNodeMarker('route_kanto_r1', {
      ...baseCtx,
      mapWinners: {}
    });
    expect(neutralMarker?.dominance).toEqual({
      routeId: 'route1',
      state: 'neutral',
      winner: null,
      isPlayerWinner: false,
      label: 'Neutral'
    });

    const leadingUnion = resolveKantoNodeMarker('route_kanto_r1', {
      ...baseCtx,
      mapWinners: { route1: { union: 120, poder: 40, winner: null } }
    });
    expect(leadingUnion?.dominance?.state).toBe('union');
    expect(leadingUnion?.dominance?.winner).toBeNull();

    const settledPoder = resolveKantoNodeMarker('route_kanto_r1', {
      ...baseCtx,
      mapWinners: { route1: { union: 40, poder: 200, winner: 'poder' } }
    });
    expect(settledPoder?.dominance?.state).toBe('poder');
    expect(settledPoder?.dominance?.winner).toBe('poder');
    expect(settledPoder?.dominance?.isPlayerWinner).toBe(false);
    expect(settledPoder).not.toHaveProperty('defender');
  });
});

describe('useWarStore.fetchMapDominance caching', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
  });

  it('caches within 5-minute TTL during Dispute Phase and refreshes on force=true', async () => {
    vi.setSystemTime('2026-12-23T15:00:00Z'); // Wednesday (Dispute)
    const gs = useGameStore();
    const warStore = useWarStore();

    const limitMock = vi.fn().mockResolvedValue({
      data: [{ map_id: 'route1', faction: 'union', points: 100 }],
      error: null
    });
    const eqMock = vi.fn().mockReturnValue({ limit: limitMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
    gs.db = { from: vi.fn().mockReturnValue({ select: selectMock }) } as never;

    await warStore.fetchMapDominance();
    expect(limitMock).toHaveBeenCalledTimes(1);

    // Within 5 min TTL -> cached
    vi.advanceTimersByTime(2 * 60 * 1000);
    await warStore.fetchMapDominance();
    expect(limitMock).toHaveBeenCalledTimes(1);

    // Explicit force=true bypasses TTL
    await warStore.fetchMapDominance(true);
    expect(limitMock).toHaveBeenCalledTimes(2);

    // After invalidate + call -> refetches
    warStore.invalidateDominanceCache();
    await warStore.fetchMapDominance();
    expect(limitMock).toHaveBeenCalledTimes(3);
  });
});

describe('maybeAutoOpenDailyLoginModal', () => {
  beforeEach(() => {
    safeStorage.removeItem('pokevicio_daily_login_shown_date:user-a');
    safeStorage.removeItem('pokevicio_daily_login_shown_date:user-b');
  });

  it('blocks until loaded, deduplicates per GMT-3 day, and isolates by userId', () => {
    const openModal = vi.fn();

    // Not loaded yet -> must NOT open or persist date
    expect(
      maybeAutoOpenDailyLoginModal({
        userId: 'user-a',
        isLoaded: false,
        canClaimDailyStamp: true,
        todayKey: '2026-12-23',
        openModal
      })
    ).toBe(false);
    expect(openModal).not.toHaveBeenCalled();

    // Loaded & unclaimed -> opens once for user-a
    expect(
      maybeAutoOpenDailyLoginModal({
        userId: 'user-a',
        isLoaded: true,
        canClaimDailyStamp: true,
        todayKey: '2026-12-23',
        openModal
      })
    ).toBe(true);
    expect(openModal).toHaveBeenCalledTimes(1);

    // Same user, same day -> skipped
    expect(
      maybeAutoOpenDailyLoginModal({
        userId: 'user-a',
        isLoaded: true,
        canClaimDailyStamp: true,
        todayKey: '2026-12-23',
        openModal
      })
    ).toBe(false);
    expect(openModal).toHaveBeenCalledTimes(1);

    // Different user on same browser -> still opens!
    expect(
      maybeAutoOpenDailyLoginModal({
        userId: 'user-b',
        isLoaded: true,
        canClaimDailyStamp: true,
        todayKey: '2026-12-23',
        openModal
      })
    ).toBe(true);
    expect(openModal).toHaveBeenCalledTimes(2);
  });
});
