import { describe, expect, it, vi } from 'vite-plus/test';

import { handleEntryAbilities } from '@/logic/battle/battleFlowFormHelper';
import {
  applyExpWithLevelCap,
  getRegionalLevelCap,
  releaseBankedExpForNewCap,
  validateRegionTravelTeam
} from '@/logic/pokemon/levelCapEngine';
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

describe('Plan 07 — Combat Logic Bugs & Hard Regional Level Cap', () => {
  it('Intimidate from player lowers enemyStages.atk, not playerStages.atk', () => {
    const player = makePokemon({ ability: 'intimidate', name: 'Arcanine' });
    const enemy = makePokemon({ ability: 'static', name: 'Pikachu' });
    const playerStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 } as BattleStages;
    const enemyStages = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 } as BattleStages;

    handleEntryAbilities(player, enemy, playerStages, enemyStages, vi.fn());

    expect(enemyStages.atk).toBe(-1);
    expect(playerStages.atk).toBe(0);
  });

  it('returns canonical Kanto level cap table by badge count', () => {
    expect(getRegionalLevelCap('kanto', 0)).toBe(20);
    expect(getRegionalLevelCap('kanto', 1)).toBe(25);
    expect(getRegionalLevelCap('kanto', 2)).toBe(30);
    expect(getRegionalLevelCap('kanto', 3)).toBe(35);
    expect(getRegionalLevelCap('kanto', 4)).toBe(45);
    expect(getRegionalLevelCap('kanto', 5)).toBe(55);
    expect(getRegionalLevelCap('kanto', 6)).toBe(65);
    expect(getRegionalLevelCap('kanto', 7)).toBe(70);
    expect(getRegionalLevelCap('kanto', 8)).toBe(75);
    expect(getRegionalLevelCap('kanto', 8, true)).toBe(100);
  });

  it('accumulates excess EXP into bankedExp when Pokémon is at levelCap', () => {
    const poke = makePokemon({ level: 20, exp: 0, expNeeded: 100, bankedExp: 0 });
    const res = applyExpWithLevelCap(poke, 250, 20);
    expect(poke.level).toBe(20);
    expect(poke.bankedExp).toBe(250);
    expect(res.levelsGained).toBe(0);
    expect(res.bankedAdded).toBe(250);
  });

  it('releases bankedExp up to the new badge cap while keeping any surplus banked', () => {
    const poke = makePokemon({ level: 20, exp: 0, expNeeded: 100, bankedExp: 100000 });
    const summaries = releaseBankedExpForNewCap([poke], 25);
    expect(poke.level).toBe(25);
    expect(poke.bankedExp ?? 0).toBeGreaterThan(0);
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.newLevel).toBe(25);
  });

  it('blocks inter-regional travel when team contains Pokémon above target region cap', () => {
    const team = [makePokemon({ name: 'Charizard', level: 40 })];
    const check = validateRegionTravelTeam(team, 'johto', 0);
    expect(check.allowed).toBe(false);
    expect(check.maxAllowedLevel).toBe(20);
    expect(check.overleveledNames).toContain('Charizard');
  });
});
