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
import { calculateWarCoinsAwarded } from '@/stores/war/warStoreHelpers';
import type { GameState } from '@/types/system/game';

describe('War System Integration', () => {
  let insertedPoints: Array<{ map_id: string; points: number }>;
  let dominanceRecords: Array<{ week_id: string; map_id: string; winner_faction: string }>;
  let warStoreRef: ReturnType<typeof useWarStore> | null = null;

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    vi.setSystemTime('2026-04-15T12:00:00Z'); // Wednesday, Dispute Phase

    insertedPoints = [];
    dominanceRecords = [];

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
            insertedPoints.push({
              map_id: warStoreRef?.activeGuardian?.mapId ?? 'route1',
              points: warStoreRef?.activeGuardian?.pts ?? 100
            });
            return Promise.resolve({
              data: {
                success: true,
                points_added: warStoreRef?.activeGuardian?.pts ?? 100
              },
              error: null
            });
          }
          return Promise.resolve({ data: null, error: null });
        }
      ),
      from: vi.fn().mockImplementation((table: string) => {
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
            upsert: vi
              .fn()
              .mockImplementation(
                (rows: Array<{ week_id: string; map_id: string; winner_faction: string }>) => {
                  dominanceRecords.push(...rows);
                  return Promise.resolve({ error: null });
                }
              )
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

    // 4. Test weekly settlement
    await warStore.resolveWeekIfNeeded();
    expect(dominanceRecords.length).toBeGreaterThan(0);

    // 5. Test weekly coins distribution (guardian coins + 150 milestone + 50 victory bonus)
    const { allowedCoins: expectedGuardianCoins } = calculateWarCoinsAwarded(
      0,
      0,
      activeGuardian!.pts
    );
    const expectedTotalCoins = expectedGuardianCoins + 200;
    await warStore.distributeWeeklyWarCoins();
    expect(warStore.warCoins).toBe(expectedTotalCoins);
    expect(gameStore.state.warCoins).toBe(expectedTotalCoins);
    expect(gameStore.state.lastResolvedWeek).toBe(getPreviousWeekId(today));
  });
});
