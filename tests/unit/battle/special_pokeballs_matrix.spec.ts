import { describe, expect, it, vi } from 'vite-plus/test';

import { calculateCatchRatePure, getPokemonBallId } from '@/logic/battle/battleCatchMath';
import { cleanCapturedPokemonForStorage } from '@/logic/battle/battleCatchProcessor';
import type { PureCatchOptions, PurePokemon } from '@/logic/battle/battleMathTypes';
import type { Pokemon } from '@/types/pokemon/pokemon';

function makeWild(overrides: Partial<PurePokemon> = {}): PurePokemon {
  return {
    id: 'pikachu',
    name: 'Pikachu',
    level: 20,
    hp: 10,
    maxHp: 50,
    catchRate: 45,
    type: 'electric',
    status: '',
    ...overrides
  };
}

describe('Plan 02 — Special Pokéballs Matrix & Post-Catch Effects', () => {
  it('quickball gives 5.0x on turn 1 and drops to 1.0x afterwards', () => {
    const mathSpy = vi.spyOn(Math, 'random').mockReturnValue(0.95);
    const easyWild = makeWild({ hp: 10, maxHp: 100, catchRate: 60 });
    const turn1Easy = calculateCatchRatePure(easyWild, 'quickball', 1, { turnCount: 1 });
    const turn2Easy = calculateCatchRatePure(easyWild, 'quickball', 1, { turnCount: 2 });
    expect(turn1Easy.caught).toBe(true);
    expect(turn1Easy.shakes).toBe(3);
    expect(turn2Easy.caught).toBe(false);
    mathSpy.mockRestore();
  });

  it('nestball boosts low-level targets significantly', () => {
    const mathSpy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const lowLv = makeWild({ level: 5, hp: 10, maxHp: 100, catchRate: 80 });
    const highLv = makeWild({ level: 40, hp: 10, maxHp: 100, catchRate: 80 });

    expect(calculateCatchRatePure(lowLv, 'nestball', 1, {}).caught).toBe(true);
    expect(calculateCatchRatePure(highLv, 'nestball', 1, {}).caught).toBe(false);
    mathSpy.mockRestore();
  });

  it('repeatball, lureball, and dreamball trigger their canonical multipliers', () => {
    const mathSpy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const wild = makeWild({ hp: 10, maxHp: 100, catchRate: 85, status: 'slp' });

    expect(
      calculateCatchRatePure(wild, 'repeatball', 1, { isSpeciesAlreadyCaught: true }).caught
    ).toBe(true);
    expect(calculateCatchRatePure(wild, 'lureball', 1, { isFishing: true }).caught).toBe(true);
    expect(calculateCatchRatePure(wild, 'dreamball', 1, {}).caught).toBe(true);
    mathSpy.mockRestore();
  });

  it('critical capture uses 1-shake roll instead of unconditional guaranteed catch', () => {
    const mathSpy = vi.spyOn(Math, 'random').mockReturnValue(0.9999);
    const wild = makeWild({ hp: 100, maxHp: 100, catchRate: 3 });
    const opts: PureCatchOptions = { forceCritical: true };
    const result = calculateCatchRatePure(wild, 'pokeball', 1, opts);
    expect(result.isCritical).toBe(true);
    expect(result.caught).toBe(false);
    expect(result.shakes).toBe(0);
    mathSpy.mockRestore();
  });

  it('healball restores HP and status, and friendball initializes friendship = 150', () => {
    const baseEnemy = {
      id: 'bulbasaur',
      uid: 'u_test_1',
      name: 'Bulbasaur',
      level: 10,
      hp: 5,
      maxHp: 30,
      status: 'psn',
      friendship: 70,
      ability: 'overgrow',
      nature: 'hardy',
      type: 'grass',
      tags: [],
      moves: [{ id: 'tackle', name: 'Placaje', type: 'normal', pp: 35, maxPP: 35, power: 40 }],
      ivs: { hp: 10, atk: 10, def: 10, spa: 10, spd: 10, spe: 10 },
      evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
      stats: { hp: 30, atk: 15, def: 15, spa: 15, spd: 15, spe: 15 }
    } as unknown as Pokemon;

    const healed = cleanCapturedPokemonForStorage(baseEnemy, null, 'healball');
    expect(healed.hp).toBe(healed.maxHp);
    expect(healed.status).toBe('');
    expect(getPokemonBallId(healed)).toBe('healball');

    const befriended = cleanCapturedPokemonForStorage(baseEnemy, null, 'friendball');
    expect(befriended.friendship).toBe(150);
    expect(getPokemonBallId(befriended)).toBe('friendball');
  });
});
