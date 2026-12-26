import { describe, expect, it, vi } from 'vite-plus/test';

import { formatMoveName } from '@/components/battle/battleMoveSlotHelpers';
import { formatBattleLog } from '@/logic/battle/battleLogger';
import { processCurrencyAndTrainerExp } from '@/logic/battle/rewards/classRewardsHandler';
import { handleCoreEvents } from '@/logic/battle/showdownBridgeCore';
import type { BattleState } from '@/types/battle/battle';
import type { BattleContext } from '@/types/battle/battleContext';
import type { Pokemon } from '@/types/pokemon/pokemon';

describe('formatMoveName accented uppercase preservation', () => {
  it('keeps Spanish accented vowels and Ñ uppercase', () => {
    expect(formatMoveName('Colmillo Ígneo')).toBe('COLMILLO ÍGNEO');
    expect(formatMoveName('Copión')).toBe('COPIÓN');
    expect(formatMoveName('Puño Fuego')).toBe('PUÑO FUEGO');
    expect(formatMoveName('Ácido')).toBe('ÁCIDO');
    expect(formatMoveName('Éter')).toBe('ÉTER');
    expect(formatMoveName('Útil')).toBe('ÚTIL');
  });
});

describe('processCurrencyAndTrainerExp zero-money wild battle suppression', () => {
  it('does not log "Ganaste ₽0 en total!" when wild battle awards 0 money', () => {
    const addLog = vi.fn();
    const ctx = {
      gs: {
        state: {
          money: 500,
          battleCoins: 0,
          amuletCoinSecs: 120,
          luckyEggSecs: 0,
          defeatedGyms: [],
          playerClass: 'criador',
          classData: undefined
        },
        addTrainerExp: vi.fn()
      },
      classStore: {
        getModifier: () => 1
      },
      eventStore: {
        globalMultipliers: { money: 1, bc: 1 }
      },
      addLog
    } as unknown as BattleContext;

    const active = {
      isGauntlet: false,
      isTrainer: false,
      isGym: false,
      locationId: 'route1'
    } as unknown as BattleState;

    const wildEnemy = {
      id: 'vulpix',
      name: 'Vulpix',
      level: 5
    } as unknown as Pokemon;

    processCurrencyAndTrainerExp(ctx, active, [wildEnemy], { moneyMult: 1 });

    expect(ctx.gs.state.money).toBe(500);
    const messages = addLog.mock.calls.map((c) => String(c[0]));
    expect(messages.some((m) => m.includes('₽0'))).toBe(false);
    expect(messages.some((m) => m.includes('Moneda Amuleto'))).toBe(false);
  });

  it('logs money gain and Amulet Coin bonus when trainer battle awards money > 0', () => {
    const addLog = vi.fn();
    const ctx = {
      gs: {
        state: {
          money: 500,
          battleCoins: 0,
          amuletCoinSecs: 120,
          luckyEggSecs: 0,
          defeatedGyms: [],
          playerClass: 'criador',
          classData: undefined
        },
        addTrainerExp: vi.fn()
      },
      classStore: {
        getModifier: () => 1
      },
      eventStore: {
        globalMultipliers: { money: 1, bc: 1 }
      },
      addLog
    } as unknown as BattleContext;

    const active = {
      isGauntlet: false,
      isTrainer: true,
      isGym: false,
      locationId: 'route1'
    } as unknown as BattleState;

    const enemy = {
      id: 'pidgey',
      name: 'Pidgey',
      level: 10
    } as unknown as Pokemon;

    processCurrencyAndTrainerExp(ctx, active, [enemy], { moneyMult: 1 });

    expect(ctx.gs.state.money).toBeGreaterThan(500);
    const messages = addLog.mock.calls.map((c) => String(c[0]));
    expect(messages.some((m) => m.includes('Moneda Amuleto'))).toBe(true);
    expect(messages.some((m) => /¡Ganaste ₽[1-9]\d* en total!/.test(m))).toBe(true);
  });
});

describe('winner log source and player avatar resolution', () => {
  it('marks win log as player side when |player| maps p1 trainer name', async () => {
    const addLog = vi.fn();
    const activeBattle = { value: { over: false, playerNames: {} as Record<string, string> } };
    const store = {
      activeBattle,
      gs: { state: { trainer: 'asdasdasdasd' } },
      addLog
    } as unknown as BattleContext;

    await handleCoreEvents({
      store,
      type: 'player',
      parts: ['', 'player', 'p1', 'asdasdasdasd'],
      line: '|player|p1|asdasdasdasd|',
      getPoke: () => null
    } as unknown as Parameters<typeof handleCoreEvents>[0]);

    await handleCoreEvents({
      store,
      type: 'win',
      parts: ['', 'win', 'asdasdasdasd'],
      line: '|win|asdasdasdasd',
      getPoke: () => null
    } as unknown as Parameters<typeof handleCoreEvents>[0]);

    expect(activeBattle.value.over).toBe(true);
    expect(addLog).toHaveBeenCalledWith(
      '¡El combate ha terminado! Ganador: asdasdasdasd',
      'log-info',
      'player'
    );
  });

  it('falls back to gs.state.trainer when |player| token was absent', async () => {
    const addLog = vi.fn();
    const activeBattle = { value: { over: false } as Record<string, unknown> };
    const store = {
      activeBattle,
      gs: { state: { trainer: 'asdasdasdasd' } },
      addLog
    } as unknown as BattleContext;

    await handleCoreEvents({
      store,
      type: 'win',
      parts: ['', 'win', 'asdasdasdasd'],
      line: '|win|asdasdasdasd',
      getPoke: () => null
    } as unknown as Parameters<typeof handleCoreEvents>[0]);

    expect(activeBattle.value.winnerResult).toBe('player');
    expect(addLog).toHaveBeenCalledWith(
      '¡El combate ha terminado! Ganador: asdasdasdasd',
      'log-info',
      'player'
    );
  });

  it('resolves player class avatar with matching gender in formatBattleLog', () => {
    const logH = formatBattleLog('¡El combate ha terminado! Ganador: Test', 'log-info', 'player', {
      gs: {
        state: {
          team: [],
          playerClass: 'criador',
          gender: 'h'
        }
      }
    });
    const logM = formatBattleLog('¡El combate ha terminado! Ganador: Test', 'log-info', 'player', {
      gs: {
        state: {
          team: [],
          playerClass: 'criador',
          gender: 'm'
        }
      }
    });

    expect(logH.side).toBe('player');
    expect(logH.iconType).toBe('player_avatar');
    expect(logH.icon).toContain('criador');
    expect(logH.icon).toContain('avatar');
    expect(logH.icon).toContain('_h_');
    expect(logM.icon).toContain('_m_');
  });
});
