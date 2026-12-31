import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { processBattleRewardsPhase } from '@/logic/battle/battleRewardsPhase';
import { processRocketStealMechanics } from '@/logic/battle/orchestratorRocketHelper';
import {
  handleRivalSpecialDrops,
  processCurrencyAndTrainerExp
} from '@/logic/battle/rewards/classRewardsHandler';
import { getLeagueWeekKey, resolveLeagueCompletionRewards } from '@/logic/league/leagueEngine';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { useGameStore } from '@/stores/game';
import { useLeagueStore } from '@/stores/league';
import type { BattleState } from '@/types/battle/battle';
import type { BattleContext } from '@/types/battle/battleContext';

describe('Plan 1 — League Economy Isolation & Class Asymmetry (RED-GREEN)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('does not award per-room money, BC, or trainer EXP during isLeague battles', () => {
    const gameStore = useGameStore();
    gameStore.state.money = 1000;
    gameStore.state.battleCoins = 50;
    gameStore.state.trainerExp = 0;

    const enemy = makePokemon('lapras', 56);
    expect(enemy).toBeTruthy();
    if (!enemy) return;

    const active = {
      isTrainer: true,
      isLeague: true,
      locationId: 'indigo_plateau',
      turnCount: 3,
      participants: []
    } as unknown as BattleState;

    const ctx = {
      gs: gameStore,
      activeBattle: { value: active },
      eventStore: { globalMultipliers: { money: 1, bc: 1, exp: 1 } },
      classStore: { getModifier: () => 1 },
      addLog: vi.fn(),
      uiStore: { notify: vi.fn() }
    } as unknown as BattleContext;

    processCurrencyAndTrainerExp(ctx, active, [enemy], { moneyMult: 1 });
    expect(gameStore.state.money).toBe(1000);
    expect(gameStore.state.battleCoins).toBe(50);
    expect(gameStore.state.trainerExp).toBe(0);
    expect(typeof processBattleRewardsPhase).toBe('function');
  });

  it('charges healCost to Rocket at Indigo Plateau lobby and blocks healing when insufficient money', () => {
    const gameStore = useGameStore();
    const leagueStore = useLeagueStore();
    const starter = makePokemon('charizard', 60);
    expect(starter).toBeTruthy();
    if (!starter) return;

    starter.hp = 10;
    gameStore.state.team = [starter];
    gameStore.state.playerClass = 'rocket';
    gameStore.state.trainerLevel = 25;
    gameStore.state.money = 0;

    leagueStore.healTeamAtLobby();
    // Should NOT heal when Rocket has 0 money
    expect(gameStore.state.team[0]?.hp).toBe(10);

    gameStore.state.money = 500_000;
    leagueStore.healTeamAtLobby();
    expect(gameStore.state.team[0]?.hp).toBe(starter.maxHp);
    expect(gameStore.state.money).toBeLessThan(500_000);
  });

  it('blocks rival drops, field passive rewards, and rocket steals during isLeague battles', async () => {
    const gameStore = useGameStore();
    gameStore.state.playerClass = 'rocket';
    gameStore.state.classLevel = 20;
    const invBefore = { ...gameStore.state.inventory };

    const active = {
      isTrainer: true,
      isLeague: true,
      isRival: true,
      trainerArchetype: 'rival',
      locationId: 'indigo_plateau',
      enemyInventory: { hyperpotion: 2 },
      turnCount: 2,
      participants: []
    } as unknown as BattleState;

    const ctx = {
      gs: gameStore,
      activeBattle: { value: active },
      classStore: { classLevel: 20, addCriminality: vi.fn(), addXP: vi.fn() },
      addLog: vi.fn(),
      uiStore: { notify: vi.fn() },
      audio: { play: vi.fn() }
    } as unknown as BattleContext;

    handleRivalSpecialDrops(ctx, active);
    await processRocketStealMechanics(ctx, 'Azul', active, {
      isTrainer: true,
      isGym: false,
      isLeague: true
    });
    expect(gameStore.state.inventory).toEqual(invBefore);
  });

  it('keeps free/draft runs from blocking weekly rematch eligibility', () => {
    const weekA = getLeagueWeekKey(Temporal.Instant.from('2026-12-21T12:00:00Z'));
    const freeRes = resolveLeagueCompletionRewards({
      isFirstTime: false,
      tier: 'free',
      currentWeekKey: weekA,
      lastRematchRewardWeek: null,
      playerClass: 'entrenador'
    });
    expect(freeRes.money).toBe(0);
    expect(freeRes.reputationBonus).toBe(0);

    const rematchRes = resolveLeagueCompletionRewards({
      isFirstTime: false,
      tier: 'rematch',
      currentWeekKey: weekA,
      lastRematchRewardWeek: null,
      playerClass: 'entrenador'
    });
    expect(rematchRes.money).toBe(35_000);
    expect(rematchRes.reputationBonus).toBe(15);
  });
});
