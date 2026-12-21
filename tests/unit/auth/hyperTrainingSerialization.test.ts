import { safeParse } from 'valibot';
import { describe, expect, it } from 'vite-plus/test';

import { pokemonSchema } from '@/logic/validation/subschemas/pokemonSchemas';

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
