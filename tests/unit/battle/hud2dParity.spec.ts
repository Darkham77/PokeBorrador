import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import type { MapRouteId } from '@/data/world/map-assets';
import { resolveKantoNodeMarker } from '@/logic/adventure/kantoMapMarkers';
import { terminateBattle } from '@/logic/battle/resolution';
import { resetBattleStateForSearch } from '@/logic/battle/searchLoopHelpers';
import type { SBCtx } from '@/logic/battle/showdownBridgeCtx';
import { handleFeedbackEvent } from '@/logic/battle/showdownBridgeFeedback';
import { gameBus, type BattleEndedPayload } from '@/logic/events/gameBus';
import { maybeAutoOpenDailyLoginModal } from '@/logic/quests/dailyLoginAutoPrompt';
import { useGameStore } from '@/stores/game';
import { useQuestsStore } from '@/stores/quests';
import { useWarStore } from '@/stores/war';
import type { BattleContext } from '@/types/battle/battleContext';
import type { Pokemon } from '@/types/pokemon/pokemon';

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

    // Within 1 min TTL -> cached
    vi.advanceTimersByTime(30 * 1000);
    await warStore.fetchMapDominance();
    expect(limitMock).toHaveBeenCalledTimes(1);

    // Explicit force=true bypasses TTL
    await warStore.fetchMapDominance(true);
    expect(limitMock).toHaveBeenCalledTimes(2);

    // After invalidate + call -> refetches
    warStore.invalidateDominanceCache();
    await warStore.fetchMapDominance();
    expect(limitMock).toHaveBeenCalledTimes(3);

    // After 1 min TTL expires -> refetches automatically
    vi.advanceTimersByTime(61 * 1000);
    await warStore.fetchMapDominance();
    expect(limitMock).toHaveBeenCalledTimes(4);
  });
});

describe('maybeAutoOpenDailyLoginModal', () => {
  it('blocks until loaded and keeps opening on entry until today stamp is claimed', () => {
    const openModal = vi.fn();

    // Missing userId -> must NOT open
    expect(
      maybeAutoOpenDailyLoginModal({
        userId: null,
        isLoaded: true,
        canClaimDailyStamp: true,
        todayKey: '2026-12-23',
        openModal
      })
    ).toBe(false);
    expect(openModal).not.toHaveBeenCalled();

    // Not loaded yet -> must NOT open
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

    // Loaded & unclaimed -> opens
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

    // Still unclaimed on next entry -> opens again
    expect(
      maybeAutoOpenDailyLoginModal({
        userId: 'user-a',
        isLoaded: true,
        canClaimDailyStamp: true,
        todayKey: '2026-12-23',
        openModal
      })
    ).toBe(true);
    expect(openModal).toHaveBeenCalledTimes(2);

    // Claimed today -> stops opening
    expect(
      maybeAutoOpenDailyLoginModal({
        userId: 'user-a',
        isLoaded: true,
        canClaimDailyStamp: false,
        todayKey: '2026-12-23',
        openModal
      })
    ).toBe(false);
    expect(openModal).toHaveBeenCalledTimes(2);
  });

  it('exposes todayKey and canClaimDailyStamp from useQuestsStore for boot auto-prompt', () => {
    setActivePinia(createPinia());
    const questsStore = useQuestsStore();
    expect(questsStore.todayKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(questsStore.canClaimDailyStamp).toBe(true);

    const openModal = vi.fn();
    expect(
      maybeAutoOpenDailyLoginModal({
        userId: 'user-a',
        isLoaded: true,
        canClaimDailyStamp: questsStore.canClaimDailyStamp,
        todayKey: questsStore.todayKey,
        openModal
      })
    ).toBe(true);
    expect(openModal).toHaveBeenCalledTimes(1);
  });
});

describe('handleFeedbackEvent supereffective tracking', () => {
  it('sets hadPlayerSuperEffectiveHit only when enemy receives -supereffective', () => {
    const activeBattle: { value: { hadPlayerSuperEffectiveHit?: boolean } } = { value: {} };
    const addLog = vi.fn();
    const baseCtx: SBCtx = {
      store: { activeBattle, addLog } as unknown as SBCtx['store'],
      type: '-supereffective',
      parts: ['', '-supereffective', 'p1a: Pikachu'],
      line: '|-supereffective|p1a: Pikachu',
      p: null,
      e: null,
      getSide: () => 'player',
      getPoke: () => null
    };

    expect(handleFeedbackEvent(baseCtx)).toBe(true);
    expect(activeBattle.value.hadPlayerSuperEffectiveHit).toBeUndefined();

    const enemyCtx: SBCtx = {
      ...baseCtx,
      parts: ['', '-supereffective', 'p2a: Bulbasaur'],
      line: '|-supereffective|p2a: Bulbasaur',
      getSide: () => 'enemy'
    };
    expect(handleFeedbackEvent(enemyCtx)).toBe(true);
    expect(activeBattle.value.hadPlayerSuperEffectiveHit).toBe(true);
    expect(addLog).toHaveBeenCalledTimes(2);
  });

  it('emits BATTLE_ENDED with isSuperEffective after KO clears enemy and _initialEnemy', async () => {
    setActivePinia(createPinia());
    const emitted: BattleEndedPayload[] = [];
    const listener = (e: Event): void => {
      emitted.push((e as CustomEvent<BattleEndedPayload>).detail);
    };
    gameBus.on('BATTLE_ENDED', listener);

    const active = {
      enemy: null,
      _initialEnemy: null,
      _initialEnemies: {},
      _rewardCombatants: [{ id: 'bulbasaur', uid: 'enemy-1', name: 'Bulbasaur' } as Pokemon],
      enemyTeam: [{ id: 'bulbasaur', uid: 'enemy-1', name: 'Bulbasaur' } as Pokemon],
      hadPlayerSuperEffectiveHit: true,
      rewardsProcessed: true,
      over: true,
      fled: false,
      isTrainer: false,
      isGym: false,
      isPvP: false,
      isLeague: false,
      isWarDefender: false,
      persistenceMode: 'SINGLE'
    };

    const mockCtx = {
      activeBattle: { value: active },
      faintedSides: { value: new Set<string>(['enemy']) },
      fsm: {
        currentState: { value: 'REWARDS_PHASE' },
        transition: vi.fn(async () => {})
      },
      gs: { state: { team: [], stats: {} }, save: vi.fn(async () => {}), scheduleSave: vi.fn() },
      audio: { play: vi.fn(async () => {}) },
      addLog: vi.fn(),
      waitForLogs: vi.fn(async () => {}),
      isProcessing: { value: false },
      BATTLE_STATES: {
        ACTIVE_BATTLE: 'ACTIVE_BATTLE',
        REWARDS_PHASE: 'REWARDS_PHASE',
        EXIT_BATTLE: 'EXIT_BATTLE'
      },
      BATTLE_SUBSTATES: {
        CHECK_PERSISTENCE: 'CHECK_PERSISTENCE',
        EMPTY_WAIT: 'EMPTY_WAIT',
        CHECK_OUTCOME: 'CHECK_OUTCOME'
      }
    } as unknown as BattleContext;

    try {
      await terminateBattle(mockCtx, true, false);
    } finally {
      gameBus.off('BATTLE_ENDED', listener);
    }

    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({
      result: 'win',
      opponentType: 'wild',
      enemySpecies: 'bulbasaur',
      isSuperEffective: true
    });
  });

  it('clears hadPlayerSuperEffectiveHit when resetting search battle state', () => {
    const active = { hadPlayerSuperEffectiveHit: true };
    resetBattleStateForSearch({
      activeBattle: { value: active }
    } as unknown as BattleContext);
    expect(active.hadPlayerSuperEffectiveHit).toBe(false);
  });
});
