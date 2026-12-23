import { safeParse } from 'valibot';
import { describe, expect, it } from 'vite-plus/test';

import {
  applyBottleCap,
  canApplyBottleCap,
  getEffectivePokemonIvs,
  getEffectiveStatIv
} from '@/logic/pokemon/hyperTrainingMath';
import { pokemonSchema } from '@/logic/validation/subschemas/pokemonSchemas';
import type { Pokemon } from '@/types/pokemon/pokemon';

function makePoke(atk = 28): Pokemon {
  return {
    uid: 'p1',
    id: 'pikachu',
    name: 'Pikachu',
    level: 50,
    hp: 100,
    maxHp: 100,
    type: 'electric',
    gender: 'M',
    nature: 'jolly',
    ivs: { hp: 20, atk, def: 15, spa: 10, spd: 12, spe: 31 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves: [],
    status: ''
  } as unknown as Pokemon;
}

describe('Expansion Plan 05 — MMO Bottle Caps (+1 / +3 non-inheritable IVs)', () => {
  it('adds +1 for Silver and +3 for Gold clamped to 31 without mutating natural IVs', () => {
    const p = makePoke(26);
    const r1 = applyBottleCap(p, 'atk', 'bottlecap');
    expect(r1).toEqual({ appliedBonus: 1, newEffectiveIv: 27 });
    expect(p.ivs.atk).toBe(26);
    expect(getEffectiveStatIv(p, 'atk')).toBe(27);

    const r2 = applyBottleCap(p, 'atk', 'goldbottlecap');
    expect(r2).toEqual({ appliedBonus: 3, newEffectiveIv: 30 });
    expect(p.ivs.atk).toBe(26);

    const r3 = applyBottleCap(p, 'atk', 'goldbottlecap');
    expect(r3).toEqual({ appliedBonus: 1, newEffectiveIv: 31 });
    expect(getEffectivePokemonIvs(p).atk).toBe(31);
    expect(p.ivs.atk).toBe(26);
  });

  it('rejects applying a Bottle Cap to a stat already at effective 31', () => {
    const p = makePoke(28);
    expect(canApplyBottleCap(p, 'spe')).toBe(false);
    expect(() => applyBottleCap(p, 'spe', 'bottlecap')).toThrow(/máximo efectivo/i);
  });
});

describe('Expansion Plan 05 — hyperTrainedIvs Valibot Schema', () => {
  const basePokemon = {
    uid: 'p-1',
    id: 'pikachu',
    name: 'Pikachu',
    level: 50,
    exp: 0,
    expNeeded: 100,
    hp: 100,
    maxHp: 100,
    atk: 80,
    def: 60,
    spa: 70,
    spd: 60,
    spe: 110,
    type: 'electric',
    isShiny: false,
    ivs: { hp: 20, atk: 25, def: 15, spa: 10, spd: 12, spe: 30 },
    moves: []
  };

  it('accepts valid partial hyperTrainedIvs within 0..31', () => {
    const res = safeParse(pokemonSchema, {
      ...basePokemon,
      hyperTrainedIvs: { atk: 3, spe: 1 }
    });
    expect(res.success).toBe(true);
  });

  it('rejects out-of-range hyperTrainedIvs above 31 or below 0', () => {
    const tooHigh = safeParse(pokemonSchema, {
      ...basePokemon,
      hyperTrainedIvs: { atk: 32 }
    });
    expect(tooHigh.success).toBe(false);

    const tooLow = safeParse(pokemonSchema, {
      ...basePokemon,
      hyperTrainedIvs: { atk: -1 }
    });
    expect(tooLow.success).toBe(false);
  });
});
