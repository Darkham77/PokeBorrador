import { createPinia, setActivePinia } from 'pinia';
import { parse } from 'valibot';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { createMemoryHistory, createRouter } from 'vue-router';

import { restoreActiveCombatOrMap } from '@/composables/system/appSessionHelper';
import { KANTO_GAUNTLETS } from '@/data/world/kantoGauntlets';
import { serializeActiveBattle } from '@/logic/auth/battleSerializerHelper';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { activeBattleSchema } from '@/logic/validation/subschemas/battleSchemas';
import { useBattleStore } from '@/stores/battle/battle';
import { useGameStore } from '@/stores/game';
import { useGauntletStore } from '@/stores/gauntlet';
import { useUIStore } from '@/stores/ui';
import type { BattleState } from '@/types/battle/battle';
import type { Pokemon } from '@/types/pokemon/pokemon';

vi.mock('@/logic/battle/showdownSync', () => ({
  initShowdownBattle: vi.fn(async () => undefined),
  restoreShowdownBattle: vi.fn(async () => undefined),
  syncShowdownState: vi.fn(async () => undefined)
}));

function createTestBattleState(
  playerPoke: Pokemon,
  enemyPoke: Pokemon,
  overrides: Partial<BattleState>
): BattleState {
  return {
    player: playerPoke,
    enemy: enemyPoke,
    playerTeam: [playerPoke],
    enemyTeam: [enemyPoke],
    playerTeamIndex: 0,
    enemyTeamIndex: 0,
    participants: [playerPoke.uid],
    locationId: 'route1',
    isTrainer: false,
    weather: { type: 'clear', visual: 'clear', turns: -1 },
    turnCount: 1,
    over: false,
    escapeAttempts: 0,
    ...overrides
  };
}

describe('Gauntlet reload persistence (isGauntlet, runState, uncatchable, backdrop)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('roundtrips isGauntlet, gauntletId, gauntletFloorIndex, and uncatchable through serializeActiveBattle and activeBattleSchema', () => {
    const playerPoke = makePokemon('pikachu', 30);
    const enemyPoke = makePokemon('alakazam', 66);
    expect(playerPoke).toBeTruthy();
    expect(enemyPoke).toBeTruthy();

    const gameStore = useGameStore();
    gameStore.state.team = [playerPoke!];
    gameStore.state.activeBattle = createTestBattleState(playerPoke!, enemyPoke!, {
      locationId: 'cerulean_cave',
      isGauntlet: true,
      gauntletId: 'cerulean_cave_boss',
      gauntletFloorIndex: 1,
      uncatchable: true,
      cannotEscape: true
    });

    const serialized = serializeActiveBattle(gameStore.state);

    expect(serialized).not.toBeNull();
    expect(serialized!.isGauntlet).toBe(true);
    expect(serialized!.gauntletId).toBe('cerulean_cave_boss');
    expect(serialized!.gauntletFloorIndex).toBe(1);
    expect(serialized!.uncatchable).toBe(true);

    const validated = parse(activeBattleSchema, serialized);
    expect(validated.isGauntlet).toBe(true);
    expect(validated.gauntletId).toBe('cerulean_cave_boss');
    expect(validated.gauntletFloorIndex).toBe(1);
    expect(validated.uncatchable).toBe(true);
  });

  it('validates non-gauntlet battles with null gauntletId and gauntletFloorIndex in activeBattleSchema', () => {
    const playerPoke = makePokemon('bulbasaur', 10);
    const enemyPoke = makePokemon('pidgey', 5);
    const gameStore = useGameStore();
    gameStore.state.team = [playerPoke!];
    gameStore.state.activeBattle = createTestBattleState(playerPoke!, enemyPoke!, {
      isGauntlet: false
    });

    const serialized = serializeActiveBattle(gameStore.state);

    expect(serialized).not.toBeNull();
    const validated = parse(activeBattleSchema, serialized);
    expect(validated.isGauntlet).toBe(false);
    expect(validated.gauntletId).toBeNull();
    expect(validated.gauntletFloorIndex).toBeNull();
  });

  it('preserves cannotEscape and uncatchable on wild_boss gauntlet reload via battleStore.restoreBattle', async () => {
    const playerPoke = makePokemon('pikachu', 50);
    const enemyPoke = makePokemon('alakazam', 66);
    const gameStore = useGameStore();
    const battleStore = useBattleStore();
    gameStore.state.team = [playerPoke!];

    await battleStore.restoreBattle(
      createTestBattleState(playerPoke!, enemyPoke!, {
        isGym: false,
        gymId: undefined,
        isGauntlet: true,
        gauntletId: 'cerulean_cave_boss',
        gauntletFloorIndex: 1,
        uncatchable: true,
        cannotEscape: true,
        trainerName: 'Proyección Psíquica II',
        locationId: 'cerulean_cave'
      })
    );

    const restored = battleStore.state;
    expect(restored).not.toBeNull();
    expect(restored!.isGauntlet).toBe(true);
    expect(restored!.cannotEscape).toBe(true);
    expect(restored!.uncatchable).toBe(true);
    expect(restored!.gauntletId).toBe('cerulean_cave_boss');
    expect(restored!.gauntletFloorIndex).toBe(1);
  });

  it('restores gauntletStore.runState and backdropKey cleanly and rejects out-of-range floorIndex', () => {
    const gauntletStore = useGauntletStore();

    const ok = gauntletStore.restoreRunState('ss_anne', 1);
    expect(ok).toBe(true);
    expect(gauntletStore.runState).toEqual({
      gauntletId: 'ss_anne',
      currentFloorIndex: 1,
      status: 'active'
    });
    expect(gauntletStore.isModalOpen).toBe(false);
    expect(gauntletStore.activeDefinition?.backdropKey).toBe(KANTO_GAUNTLETS.ss_anne.backdropKey);

    const invalidHigh = gauntletStore.restoreRunState('ss_anne', 999);
    expect(invalidHigh).toBe(false);
    const invalidNegative = gauntletStore.restoreRunState('ss_anne', -1);
    expect(invalidNegative).toBe(false);
    expect(gauntletStore.runState.currentFloorIndex).toBe(1);
  });

  it('restores gauntletStore.runState during restoreActiveCombatOrMap before battleStore.restoreBattle', async () => {
    const playerPoke = makePokemon('pikachu', 30);
    const enemyPoke = makePokemon('machop', 20);
    const callOrder: string[] = [];

    const gameStore = useGameStore();
    const battleStore = useBattleStore();
    const gauntletStore = useGauntletStore();
    const uiStore = useUIStore();
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/game/map', component: { template: '<div />' } }]
    });

    gameStore.state.team = [playerPoke!];
    gameStore.state.activeBattle = createTestBattleState(playerPoke!, enemyPoke!, {
      locationId: 'vermilion_city',
      isTrainer: true,
      isGauntlet: true,
      gauntletId: 'ss_anne',
      gauntletFloorIndex: 1
    });

    vi.spyOn(battleStore, 'restoreBattle').mockImplementation(async () => {
      callOrder.push(`restoreBattle:${gauntletStore.runState.gauntletId ?? 'none'}`);
    });

    await restoreActiveCombatOrMap(gameStore, battleStore, router, uiStore);

    expect(callOrder).toEqual(['restoreBattle:ss_anne']);
    expect(gauntletStore.runState).toEqual({
      gauntletId: 'ss_anne',
      currentFloorIndex: 1,
      status: 'active'
    });
    expect(gauntletStore.activeDefinition?.backdropKey).toBe(KANTO_GAUNTLETS.ss_anne.backdropKey);
  });

  it('aborts and persists cleared activeBattle when gauntletId or gauntletFloorIndex is missing on reload', async () => {
    const playerPoke = makePokemon('pikachu', 30);
    const enemyPoke = makePokemon('machop', 20);
    const gameStore = useGameStore();
    const battleStore = useBattleStore();
    const uiStore = useUIStore();
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/game/map', component: { template: '<div />' } }]
    });
    const saveSpy = vi.spyOn(gameStore, 'save').mockResolvedValue({ success: true });
    const replaceSpy = vi.spyOn(router, 'replace');
    const restoreSpy = vi.spyOn(battleStore, 'restoreBattle');

    for (const corruptFields of [
      { gauntletId: null, gauntletFloorIndex: 1 },
      { gauntletId: 'ss_anne' as const, gauntletFloorIndex: null }
    ]) {
      gameStore.state.team = [playerPoke!];
      gameStore.state.activeBattle = createTestBattleState(playerPoke!, enemyPoke!, {
        locationId: 'vermilion_city',
        isTrainer: true,
        isGauntlet: true,
        ...corruptFields
      });

      await restoreActiveCombatOrMap(gameStore, battleStore, router, uiStore);
      expect(gameStore.state.activeBattle).toBeNull();
    }

    expect(saveSpy).toHaveBeenCalledTimes(2);
    expect(saveSpy).toHaveBeenCalledWith(false);
    expect(restoreSpy).not.toHaveBeenCalled();
    expect(replaceSpy).toHaveBeenCalledWith('/game/map');
  });
});
