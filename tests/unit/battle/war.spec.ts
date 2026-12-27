import { setActivePinia, createPinia } from 'pinia';
import { describe, it, expect, beforeEach, vi } from 'vite-plus/test';

import type { MapRouteId } from '@/data/world/map-assets';
import type { DBRouter } from '@/logic/db/dbRouter';
import { getConflictZones, getGuardianData } from '@/logic/war/guardianEngine';
import {
  getWeekId,
  getPreviousWeekId,
  isDisputePhase,
  getPointReward
} from '@/logic/war/warEngine';
import { useAuthStore } from '@/stores/auth';
import { useGameStore } from '@/stores/game';
import { useWarStore } from '@/stores/war';
import type { GameState } from '@/types/system/game';

const TEST_CONFLICT_MAPS: MapRouteId[] = [
  'route1',
  'route2',
  'forest',
  'route3',
  'mt_moon',
  'route4',
  'route24',
  'route25',
  'route5',
  'route6',
  'route8',
  'route9',
  'route10',
  'rock_tunnel',
  'power_plant',
  'pokemon_tower',
  'route11',
  'route12',
  'route13',
  'safari_zone'
];

describe('War Engine & Guardian Logic', () => {
  it('calculates week ID correctly for Monday', () => {
    // 2026-04-13 is Monday
    const date = Temporal.Instant.from('2026-04-13T12:00:00Z');
    expect(getWeekId(date)).toBe('2026-W16');
  });

  it('calculates previous week ID correctly', () => {
    const date = Temporal.Instant.from('2026-04-13T12:00:00Z'); // Week 16
    expect(getPreviousWeekId(date)).toBe('2026-W15');
  });

  it('calculates same week ID for Tuesday as previous Monday', () => {
    const monday = Temporal.Instant.from('2026-04-13T12:00:00Z');
    const tuesday = Temporal.Instant.from('2026-04-14T12:00:00Z');
    expect(getWeekId(tuesday)).toBe(getWeekId(monday));
  });

  it('calculates same week ID for Sunday as previous Monday', () => {
    const monday = Temporal.Instant.from('2026-04-13T12:00:00Z');
    const sunday = Temporal.Instant.from('2026-04-19T12:00:00Z');
    expect(getWeekId(sunday)).toBe(getWeekId(monday));
  });

  it('identifies dispute phase (Mon-Fri) correctly', () => {
    const monday = Temporal.Instant.from('2026-04-13T12:00:00Z');
    const friday = Temporal.Instant.from('2026-04-17T12:00:00Z');
    const saturday = Temporal.Instant.from('2026-04-18T12:00:00Z');
    const sunday = Temporal.Instant.from('2026-04-19T12:00:00Z');

    expect(isDisputePhase(monday)).toBe(true);
    expect(isDisputePhase(friday)).toBe(true);
    expect(isDisputePhase(saturday)).toBe(false);
    expect(isDisputePhase(sunday)).toBe(false);
  });

  it('provides correct point rewards from table', () => {
    expect(getPointReward('CAPTURE', true)).toBe(5);
    expect(getPointReward('WILD_WIN', true)).toBe(1);
    expect(getPointReward('WILD_WIN', false)).toBe(0);
    expect(getPointReward('GUARDIAN', true)).toBe(150);
  });

  it('generates 12 conflict zones deterministically', () => {
    const date = Temporal.Instant.from('2026-04-15T12:00:00Z');
    const zones = getConflictZones(TEST_CONFLICT_MAPS, date);
    expect(zones).toHaveLength(12);
    expect(new Set(zones).size).toBe(12);
  });

  it('returns valid guardian data with updated tier points', () => {
    const date = Temporal.Instant.from('2026-04-15T12:00:00Z');
    const activeGuardian = getGuardianData('route1', TEST_CONFLICT_MAPS, date, {
      id: '2026-04-15#4',
      spawnDate: '2026-04-15',
      slotIndex: 4,
      mapId: 'route1',
      speciesId: 'dragonite',
      tier: 'elite',
      level: 60,
      pts: 750,
      startsAt: '2026-04-15T11:00:00Z',
      endsAt: '2026-04-15T13:00:00Z'
    });
    expect(activeGuardian).not.toBeNull();
    expect(activeGuardian?.isGuardian).toBe(true);
    expect(activeGuardian?.tier).toBe('elite');
    expect(activeGuardian?.pts).toBe(750);
  });
});

function mockChainableQuery<T>(data: T) {
  const payload = { data, error: null };
  const promise = Promise.resolve(payload);
  const builder: Record<string, unknown> = {
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
    limit: vi.fn().mockReturnValue(promise),
    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    eq: vi.fn().mockImplementation(() => builder)
  };
  return builder;
}

describe('War Store Logic', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    vi.useFakeTimers();
    vi.setSystemTime('2026-04-15T00:00:00Z'); // Wednesday

    const gs = useGameStore();
    gs.state = {
      money: 100000,
      warCoins: 0,
      warDailyCap: {},
      warDailyCoins: {},
      warPointsAccumulator: 0,
      faction: null,
      save: vi.fn().mockResolvedValue(true)
    } as unknown as GameState;

    const serverCap = new Map<string, number>();
    let serverMoney = 100000;
    let serverCoins = 0;
    let serverFaction: string | null = null;
    gs.db = {
      rpc: vi.fn().mockImplementation(async (fnName: string, params?: Record<string, unknown>) => {
        if (fnName === 'change_player_faction') {
          const newFaction = typeof params?.p_new_faction === 'string' ? params.p_new_faction : '';
          if (serverFaction && serverFaction !== newFaction) {
            if (serverMoney < 25000)
              return { data: { ok: false, error: 'Dinero insuficiente' }, error: null };
            serverMoney -= 25000;
          }
          serverFaction = newFaction;
          return {
            data: {
              ok: true,
              faction: newFaction,
              money: serverMoney,
              last_save_id: 'save-faction-1'
            },
            error: null
          };
        }
        if (fnName === 'add_war_points') {
          const mapId = typeof params?.p_map_id === 'string' ? params.p_map_id : '';
          const ev = typeof params?.p_event_type === 'string' ? params.p_event_type : '';
          const raw =
            ev === 'SHINY_CAPTURE'
              ? 40
              : ev === 'TRAINER_WIN'
                ? 8
                : ev === 'CAPTURE'
                  ? 5
                  : ev === 'FISHING'
                    ? 4
                    : ev === 'WILD_WIN'
                      ? 1
                      : 0;
          const prev = serverCap.get(mapId) ?? 0;
          const next = Math.min(300, prev + raw);
          const added = Math.max(0, next - prev);
          serverCap.set(mapId, next);
          const coinsAdded = Math.floor(added / 10);
          serverCoins += coinsAdded;
          return {
            data: {
              success: true,
              points_added: added,
              coins_added: coinsAdded,
              balance: serverCoins,
              daily_remaining: 300 - next
            },
            error: null
          };
        }
        return { data: true, error: null };
      }),
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue(mockChainableQuery([])),
        upsert: vi.fn().mockResolvedValue({ error: null }),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null })
          })
        })
      })
    } as unknown as DBRouter;

    const auth = useAuthStore();
    auth.user = {
      id: 'test_user',
      user_metadata: { username: 'test_user' }
    };

    const war = useWarStore();
    await war.loadWarData();
  });

  it('should allow initial faction choice for free', async () => {
    const war = useWarStore();
    const result = await war.chooseFaction('union');
    expect(result).toBe(true);
    expect(war.faction).toBe('union');
  });

  it('should charge 25k for faction change', async () => {
    const war = useWarStore();
    const gs = useGameStore();

    await war.chooseFaction('union');
    const result = await war.chooseFaction('poder');

    expect(result).toBe(true);
    expect(war.faction).toBe('poder');
    expect(gs.state.money).toBe(75000);
  });

  it('should enforce daily point cap per map', async () => {
    const war = useWarStore();
    await war.chooseFaction('union');

    // Add 40 points
    const added1 = await war.addPoints('route1', 'SHINY_CAPTURE', true);
    expect(added1).toBe(40);

    // Fill the cap (300)
    for (let i = 0; i < 35; i++) {
      await war.addPoints('route1', 'TRAINER_WIN', true);
    }

    const overCap = await war.addPoints('route1', 'TRAINER_WIN', true);
    expect(overCap).toBe(0);
  });

  it('should award coins based on points (1 coin per 10 PT)', async () => {
    const war = useWarStore();
    const gameStore = useGameStore();
    await war.chooseFaction('union');

    await war.addPoints('route1', 'SHINY_CAPTURE', true); // 40 PT = 4 coins
    expect(war.warCoins).toBe(4);
    expect(gameStore.state.warCoins).toBe(4);
  });

  it('should distribute weekly war coins with victory bonus', async () => {
    const war = useWarStore();
    const gameStore = useGameStore();
    await war.chooseFaction('union');

    // Mock server-atomic weekly rewards RPC (600 PT = 75 milestone + 50 victory bonus = 125)
    gameStore.db = {
      rpc: vi.fn().mockResolvedValue({
        data: {
          ok: true,
          milestone_coins: 75,
          victory_bonus: 50,
          defender_coins: 0,
          coins_added: 125,
          balance: 125
        },
        error: null
      })
    } as unknown as DBRouter;

    await war.distributeWeeklyWarCoins();

    expect(war.warCoins).toBe(125);
    expect(gameStore.state.warCoins).toBe(125);
    expect(gameStore.db.rpc).toHaveBeenCalledWith('claim_weekly_war_rewards', {
      p_week_id: '2026-W15'
    });
  });
});
