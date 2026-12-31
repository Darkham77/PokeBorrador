import { describe, expect, it, vi } from 'vite-plus/test';

import { handleEntryAbilities } from '@/logic/battle/battleFlowFormHelper';
import { getRegionalLevelCap } from '@/logic/pokemon/levelCapEngine';
import type { BattleStages } from '@/types/battle/battle';
import type { Pokemon } from '@/types/pokemon/pokemon';

function makePokemon(overrides: Partial<Pokemon> = {}): Pokemon {
  return {
    id: 'pikachu',
    uid: 'p_cap_1',
    name: 'Pikachu',
    level: 20,
    exp: 0,
    expNeeded: 100,
    hp: 50,
    maxHp: 50,
    atk: 30,
    def: 25,
    spa: 30,
    spd: 25,
    spe: 40,
    ability: 'static',
    nature: 'hardy',
    ivs: { hp: 15, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves: [],
    ...overrides
  } as unknown as Pokemon;
}

describe('Plan 07 — Combat Logic Bugs & Canonical Obedience Cap', () => {
  it('Intimidate from player lowers enemyStages.atk, not playerStages.atk', () => {
    const player = makePokemon({ ability: 'intimidate', name: 'Arcanine' });
    const enemy = makePokemon({ ability: 'static', name: 'Pikachu' });
    const playerStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 } as BattleStages;
    const enemyStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 } as BattleStages;

    handleEntryAbilities(player, enemy, playerStages, enemyStages, vi.fn());

    expect(enemyStages.atk).toBe(-1);
    expect(playerStages.atk).toBe(0);
  });

  it('returns canonical Kanto obedience cap table by badge count', () => {
    expect(getRegionalLevelCap('kanto', 0)).toBe(20);
    expect(getRegionalLevelCap('kanto', 1)).toBe(28);
    expect(getRegionalLevelCap('kanto', 2)).toBe(36);
    expect(getRegionalLevelCap('kanto', 3)).toBe(44);
    expect(getRegionalLevelCap('kanto', 4)).toBe(52);
    expect(getRegionalLevelCap('kanto', 5)).toBe(58);
    expect(getRegionalLevelCap('kanto', 6)).toBe(64);
    expect(getRegionalLevelCap('kanto', 7)).toBe(70);
    expect(getRegionalLevelCap('kanto', 8)).toBe(75);
    expect(getRegionalLevelCap('kanto', 8, true)).toBe(100);
  });

  it('clamps out-of-range badge counts for canonical obedience caps', () => {
    expect(getRegionalLevelCap('kanto', -1)).toBe(20);
    expect(getRegionalLevelCap('kanto', 9)).toBe(75);
    expect(getRegionalLevelCap('kanto', 1.9)).toBe(28);
  });
});
