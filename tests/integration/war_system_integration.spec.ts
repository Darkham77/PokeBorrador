import { setActivePinia, createPinia } from 'pinia';
import { describe, it, expect, beforeEach, vi } from 'vite-plus/test';

import type { MapRouteId } from '@/data/world/map-assets';
import { MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import type { DBRouter } from '@/logic/db/dbRouter';
import {
  buildDeterministicGuardianForWindow,
  getConflictZones,
  getCurrentGuardianWindow
} from '@/logic/war/guardianEngine';
import { getPreviousWeekId } from '@/logic/war/warEngine';
import { useAuthStore } from '@/stores/auth';
import { useGameStore } from '@/stores/game';
import { useWarStore } from '@/stores/war';
import type { GameState } from '@/types/system/game';

describe('War System Integration', () => {
  let insertedPoints: Array<{ map_id: string; points: number }>;
  let claimedWeeklyWeeks: string[];
  let warCoinsBalance: number;
  let warStoreRef: ReturnType<typeof useWarStore> | null = null;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    vi.setSystemTime('2026-04-15T12:00:00Z'); // Wednesday, Dispute Phase

    insertedPoints = [];
    claimedWeeklyWeeks = [];
    warCoinsBalance = 0;

    const gs = useGameStore();
    gs.state = {
      starterChosen: true,
      team: [{ id: 'pikachu', hp: 100 }],
      box: [],
      money: 50000,
      warCoins: 0,
      warDailyCap: {},
      warDailyCoins: {},
      warPointsAccumulator: 0,
      faction: 'union',
      save: vi.fn().mockResolvedValue(true)
    } as unknown as GameState;

    function mockChainableQuery<T>(data: T) {
      const payload = { data, error: null };
      const promise = Promise.resolve(payload);
      const builder: Record<string, unknown> = {
        then: promise.then.bind(promise),
        catch: promise.catch.bind(promise),
        limit: vi.fn().mockReturnValue(promise),
        eq: vi.fn().mockImplementation(() => builder)
      };
      return builder;
    }

    gs.db = {
      rpc: vi.fn().mockImplementation(
        (
          fnName: string,
          params: {
            p_map_id?: string;
            p_points?: number;
            p_spawn_id?: string;
            p_is_defeat?: boolean;
            p_week_id?: string;
          }
        ) => {
          if (fnName === 'add_war_points') {
            insertedPoints.push({
              map_id: params.p_map_id ?? 'route1',
              points: params.p_points ?? 0
            });
            return Promise.resolve({
              data: { success: true, points_added: params.p_points ?? 10, daily_remaining: 290 },
              error: null
            });
          }
          if (fnName === 'claim_guardian') {
            const pts = warStoreRef?.activeGuardian?.pts ?? 100;
            const coinsAdded = Math.floor(pts / 2);
            warCoinsBalance += coinsAdded;
            insertedPoints.push({
              map_id: warStoreRef?.activeGuardian?.mapId ?? 'route1',
              points: pts
            });
            return Promise.resolve({
              data: {
                success: true,
                points_added: pts,
                coins_added: coinsAdded,
                balance: warCoinsBalance
              },
              error: null
            });
          }
          if (fnName === 'claim_weekly_war_rewards') {
            const weekId = params.p_week_id ?? '';
            const firstClaim = !claimedWeeklyWeeks.includes(weekId);
            if (weekId) claimedWeeklyWeeks.push(weekId);
            const coinsAdded = firstClaim ? 200 : 0;
            warCoinsBalance += coinsAdded;
            return Promise.resolve({
              data: {
                ok: true,
                milestone_coins: firstClaim ? 150 : 0,
                victory_bonus: firstClaim ? 50 : 0,
                defender_coins: 0,
                coins_added: coinsAdded,
                balance: warCoinsBalance
              },
              error: null
            });
          }
          return Promise.resolve({ data: null, error: null });
        }
      ),
      from: vi.fn().mockImplementation((table: string) => {
        if (table === 'war_coins') {
          const coinsPayload = { data: { balance: warCoinsBalance }, error: null };
          const coinsBuilder: Record<string, unknown> = {
            eq: vi.fn().mockImplementation(() => coinsBuilder),
            maybeSingle: vi.fn().mockResolvedValue(coinsPayload)
          };
          return {
            select: vi.fn().mockReturnValue(coinsBuilder)
          };
        }
        if (table === 'war_user_points') {
          return {
            select: vi.fn().mockReturnValue(mockChainableQuery([{ points: 1600 }]))
          };
        }
        if (table === 'guardian_captures') {
          return {
            select: vi.fn().mockReturnValue(mockChainableQuery([])),
            insert: vi.fn().mockResolvedValue({ error: null })
          };
        }
        if (table === 'war_points') {
          return {
            select: vi.fn().mockReturnValue(
              mockChainableQuery([
                { map_id: 'route1', faction: 'union', points: 500 },
                { map_id: 'route1', faction: 'poder', points: 200 },
                { map_id: 'route2', faction: 'union', points: 400 }
              ])
            )
          };
        }
        if (table === 'war_dominance') {
          return {
            select: vi.fn().mockImplementation((cols: string) => {
              if (cols === 'map_id') {
                return mockChainableQuery([]);
              }
              return mockChainableQuery([
                { winner_faction: 'union' },
                { winner_faction: 'union' },
                { winner_faction: 'poder' }
              ]);
            }),
            upsert: vi.fn().mockResolvedValue({ error: null })
          };
        }
        return {
          select: vi.fn().mockReturnValue(mockChainableQuery([])),
          upsert: vi.fn().mockResolvedValue({ error: null })
        };
      })
    } as unknown as DBRouter;

    const auth = useAuthStore();
    auth.user = {
      id: 'trainer_01',
      user_metadata: { username: 'Trainer01' }
    };
  });

  it('integrated flow: conflict zones -> guardian encounter -> point accumulation -> weekly resolution', async () => {
    const warStore = useWarStore();
    warStoreRef = warStore;
    const gameStore = useGameStore();

    await warStore.loadWarData();

    const allMaps = Object.keys(MAPS_BY_ROUTE_ID) as MapRouteId[];
    const today = Temporal.Instant.from('2026-04-15T12:00:00Z');

    // 1. Verify 12 conflict zones generated
    const conflictZones = getConflictZones(allMaps, today);
    expect(conflictZones).toHaveLength(12);

    // 2. Obtain global active guardian for the current 2-hour window
    const activeGuardian = buildDeterministicGuardianForWindow(
      allMaps,
      getCurrentGuardianWindow(today)
    );
    expect(activeGuardian).not.toBeNull();
    expect(activeGuardian?.pts).toBeGreaterThan(0);
    const targetMap = activeGuardian!.mapId;
    warStore.activeGuardian = activeGuardian;

    // 3. Claim guardian capture
    await warStore.claimGuardian(targetMap, false);
    expect(warStore.dailyGuardianCaptures).toContain(targetMap);
    expect(insertedPoints.length).toBeGreaterThan(0);
    const coinsAfterGuardian = warCoinsBalance;
    expect(warStore.warCoins).toBe(coinsAfterGuardian);

    // 4. Test server-atomic weekly settlement & rewards RPC (idempotent re-call)
    await warStore.distributeWeeklyWarCoins();
    expect(claimedWeeklyWeeks[0]).toBe(getPreviousWeekId(today));
    expect(warStore.warCoins).toBe(coinsAfterGuardian);
    expect(gameStore.state.warCoins).toBe(coinsAfterGuardian);
  });
});
