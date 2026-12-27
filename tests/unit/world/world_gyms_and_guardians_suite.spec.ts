import { Battle } from '@pkmn/sim';
import { setActivePinia, createPinia } from 'pinia';
/**
 * tests/unit/world/world_gyms_and_guardians_suite.spec.ts
 */
import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vite-plus/test';

import { PDEX_ORDER } from '@/data/pokemon/pokedex';
import { GYMS } from '@/data/world/gyms';
import { mapToShowdownSet, getShowdownFormatId } from '@/logic/battle/showdownAdapter';
import { getShowdownNickname } from '@/logic/battle/showdownUidMapper';
import { checkSpecialEncounters } from '@/logic/encounters/encounterHelpers';
import { processGymVictory } from '@/logic/gym/gymEngine';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import * as guardianEngine from '@/logic/war/guardianEngine';
import { getNpcEncounterChances } from '@/logic/weather/weatherUtils';
import { useAuthStore } from '@/stores/auth';
import { useGameStore } from '@/stores/game';
import { useWarStore } from '@/stores/war';
import type { Pokemon } from '@/types/pokemon/pokemon';
import { requireISODateKey } from '@/types/system/game';

function activePokePokeIdToID(id: string): string {
  return id.toLowerCase().replace(/[^a-z0-9]/g, '');
}

describe('World Domain: Gyms & Guardians Suite', () => {
  describe('Gym Engine', () => {
    const mockGym = GYMS.find((gym) => gym.id === 'pewter');
    if (!mockGym) throw new Error('Expected Pewter gym fixture to exist');

    it('should give TM on first victory (Easy)', () => {
      const state = { defeatedGyms: [], gymProgress: {} };
      const result = processGymVictory(mockGym, 'easy', state);

      expect(result.tmDropped).toBe(true);
      expect(result.isFirstTime).toBe(true);
      expect(result.newProgress).toBe(1);
    });

    it('should not give TM on Easy rematch', () => {
      const state = { defeatedGyms: ['pewter'], gymProgress: { pewter: 1 } };
      const result = processGymVictory(
        mockGym,
        'easy',
        state as unknown as Parameters<typeof processGymVictory>[2]
      );

      expect(result.tmDropped).toBe(false);
      expect(result.isFirstTime).toBe(false);
      expect(result.extraCoins).toBe(150);
    });

    it('should validate Normal rematch drop rate (~3%)', () => {
      const state = { defeatedGyms: ['pewter'], gymProgress: { pewter: 1 } };
      let drops = 0;
      const SAMPLES = 1000;

      for (let i = 0; i < SAMPLES; i++) {
        if (
          processGymVictory(
            mockGym,
            'normal',
            state as unknown as Parameters<typeof processGymVictory>[2]
          ).tmDropped
        )
          drops++;
      }

      const rate = drops / SAMPLES;
      expect(rate).toBeGreaterThan(0.01);
      expect(rate).toBeLessThan(0.05);
    });

    it('should validate Hard rematch drop rate (~5%)', () => {
      const state = { defeatedGyms: ['pewter'], gymProgress: { pewter: 1 } };
      let drops = 0;
      const SAMPLES = 1000;

      for (let i = 0; i < SAMPLES; i++) {
        if (
          processGymVictory(
            mockGym,
            'hard',
            state as unknown as Parameters<typeof processGymVictory>[2]
          ).tmDropped
        )
          drops++;
      }

      const rate = drops / SAMPLES;
      expect(rate).toBeGreaterThan(0.02);
      expect(rate).toBeLessThan(0.08);
    });

    describe('Gym Battle Teams Simulation', () => {
      GYMS.forEach((gym) => {
        (['easy', 'normal', 'hard'] as const).forEach((difficulty) => {
          it(`should successfully choose first move for first active Pokemon in Gym: ${gym.name} (${difficulty})`, () => {
            const diffData = gym.difficulties[difficulty] || gym.difficulties.easy;
            const enemyTeam = diffData.pokemon
              .map((id, idx) =>
                makePokemon(id, diffData.levels[idx] || 1, { bypassWhitelist: true })
              )
              .filter((p): p is Pokemon => p !== null);

            expect(enemyTeam.length).toBeGreaterThan(0);

            const startingEnemy = enemyTeam.find((p) => p && p.hp > 0);
            expect(startingEnemy).toBeDefined();

            const playerPoke = makePokemon('bulbasaur', 15)!;

            const p1Team = [mapToShowdownSet(playerPoke)];
            const p2Team = enemyTeam.map((p) => mapToShowdownSet(p));

            const battle = new Battle({
              formatid: getShowdownFormatId()
            });

            battle.setPlayer('p1', { name: 'Player', team: p1Team });
            battle.setPlayer('p2', { name: 'GymLeader', team: p2Team });

            const firstEnemy = enemyTeam[0];
            if (!firstEnemy) throw new Error('Expected at least one enemy');
            const expectedActiveName = getShowdownNickname(firstEnemy.uid);
            const actualActiveName = battle.p2.active[0]?.name;
            expect(actualActiveName).toBe(expectedActiveName);

            const activePokeMoves = firstEnemy.moves;
            expect(activePokeMoves.length).toBeGreaterThan(0);
            const firstMove = activePokeMoves[0];
            if (!firstMove || !firstMove.id) throw new Error('Expected first move to have an id');
            const firstMoveId = activePokePokeIdToID(firstMove.id);

            battle.choose('p1', 'move 1');
            const res = battle.choose('p2', `move ${firstMoveId}`);
            expect(res).toBe(true);
          });
        });
      });
    });

    describe('Gym Gen 1 Restrictiveness', () => {
      it('should only contain Generation 1 (Kanto) Pokemon across all gyms and difficulties', () => {
        const kantoPokedex = new Set(PDEX_ORDER);
        GYMS.forEach((gym) => {
          (['easy', 'normal', 'hard'] as const).forEach((difficulty) => {
            const diffData = gym.difficulties[difficulty] || gym.difficulties.easy;
            diffData.pokemon.forEach((pokeId) => {
              expect(kantoPokedex.has(pokeId)).toBe(true);
            });
          });
        });
      });
    });
  });

  describe('Guardian Lockout System Integrity', () => {
    let guardianSpy: MockInstance | null = null;

    beforeEach(() => {
      setActivePinia(createPinia());
      guardianSpy = vi
        .spyOn(guardianEngine, 'getGuardianData')
        .mockImplementation((mapId: string) => {
          if (mapId === 'route1') {
            return { id: 'zapdos', lv: 50, pts: 150, tier: 'elite', isGuardian: true };
          }
          return null;
        });
    });

    afterEach(() => {
      if (guardianSpy) {
        guardianSpy.mockRestore();
        guardianSpy = null;
      }
      vi.restoreAllMocks();
    });

    it('should initialize empty guardianCaptures', () => {
      const gameStore = useGameStore();
      expect(gameStore.state.guardianCaptures).toEqual({});
      expect(gameStore.dailyGuardianCaptures).toEqual([]);
    });

    it('should lockout guardian locally when claimGuardian is executed', async () => {
      const gameStore = useGameStore();
      const warStore = useWarStore();
      const authStore = useAuthStore();

      authStore.user = { id: 'test-guardian-user', user_metadata: { username: 'Tester' } };
      gameStore.save = vi.fn().mockResolvedValue(true);
      gameStore.db = {
        rpc: vi.fn().mockResolvedValue({
          data: { success: true, points_added: 150 },
          error: null
        }),
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              limit: vi.fn().mockResolvedValue({ data: [], error: null })
            })
          })
        })
      } as unknown as typeof gameStore.db;

      const today = requireISODateKey(Temporal.Now.plainDateISO().toString());
      warStore.activeGuardian = {
        id: `spawn-${today}-route1`,
        spawnDate: today,
        slotIndex: 6,
        mapId: 'route1',
        speciesId: 'zapdos',
        level: 50,
        pts: 150,
        tier: 'elite',
        startsAt: `${today}T12:00:00Z`,
        endsAt: `${today}T14:00:00Z`
      };

      await warStore.claimGuardian('route1', false);

      expect(gameStore.state.guardianCaptures?.route1).toBe(today);
      expect(gameStore.dailyGuardianCaptures).toContain('route1');
    });

    it('should suppress guardian encounters when locked out', async () => {
      const gameStore = useGameStore();
      gameStore.save = vi.fn().mockResolvedValue(true);

      const today = requireISODateKey(Temporal.Now.plainDateISO().toString());
      gameStore.state.guardianCaptures = { route1: today };

      const res = await checkSpecialEncounters('route1', gameStore.state, {}, ['route1']);
      expect(res).toBeNull();
    });

    it('should suppress guardian in NPC encounter chances when locked out', async () => {
      const gameStore = useGameStore();
      const today = requireISODateKey(Temporal.Now.plainDateISO().toString());
      gameStore.state.guardianCaptures = { route1: today };

      const chances = getNpcEncounterChances('route1', gameStore.state, {}, ['route1']);
      const guardianChance = chances.find((c) => c.type === 'guardian');
      expect(guardianChance?.active).toBe(false);
      expect(guardianChance?.chance).toBe(0);
    });

    it('should release the lockout when the date changes', async () => {
      const gameStore = useGameStore();

      gameStore.state.guardianCaptures = { route1: requireISODateKey('2000-01-01') };

      expect(gameStore.dailyGuardianCaptures).not.toContain('route1');

      const chances = getNpcEncounterChances('route1', gameStore.state, {}, ['route1']);
      const guardianChance = chances.find((c) => c.type === 'guardian');
      expect(guardianChance?.active).toBe(true);
      expect(guardianChance?.chance).toBeGreaterThan(0);
    });
  });
});
