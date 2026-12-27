import assert from 'node:assert/strict';

import { describe, it } from 'vite-plus/test';

import { calculateInheritance } from '@/logic/breeding/breedingInheritance';
import {
  BRED_INITIAL_VIGOR,
  MAX_POKEMON_VIGOR,
  WILD_INITIAL_VIGOR
} from '@/logic/constants/gameplay';
import type { Pokemon, PokemonIVs } from '@/types/pokemon/pokemon';

function makeParent(ivs: PokemonIVs, id: 'pikachu' | 'ditto' = 'pikachu'): Pokemon {
  return {
    id,
    uid: `u_${id}_${Math.random()}`,
    name: id,
    level: 30,
    ivs
  } as unknown as Pokemon;
}

describe('Plan 04B — MMO Breeding Realistic Genetics & Vigor 6/3', () => {
  it('sets canonical vigor constants: MAX=6, WILD=6, BRED=3', () => {
    assert.equal(MAX_POKEMON_VIGOR, 6);
    assert.equal(WILD_INITIAL_VIGOR, 6);
    assert.equal(BRED_INITIAL_VIGOR, 3);
  });

  it('locks Power item stats at 100% with zero mutation or recessive drift', () => {
    const pA = makeParent({ hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 });
    const pB = makeParent({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 });

    for (let i = 0; i < 40; i++) {
      const ivs = calculateInheritance(pA, pB, 'powerweight', 'poweranklet');
      assert.equal(ivs.hp, 31, 'Power Weight must lock pA HP at 31');
      assert.equal(ivs.spe, 0, 'Power Anklet must lock pB SPE at 0');
    }
  });

  it('regresses a 6x31 lineage back toward natural mean (~80-105 / 186) over 100 generations without items', () => {
    // Deterministic LCG PRNG for reproducible Monte Carlo
    let seed = 421337;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    const perfect: PokemonIVs = { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 };
    let pop: PokemonIVs[] = Array.from({ length: 24 }, () => ({ ...perfect }));

    for (let gen = 0; gen < 100; gen++) {
      const next: PokemonIVs[] = [];
      for (let i = 0; i < pop.length; i++) {
        const a = pop[i]!;
        const b = pop[(i + 1) % pop.length]!;
        const child = calculateInheritance(makeParent(a), makeParent(b), null, null, rand);
        next.push(child);
      }
      pop = next;
    }

    const avgTotal =
      pop.reduce((sum, iv) => sum + iv.hp + iv.atk + iv.def + iv.spa + iv.spd + iv.spe, 0) /
      pop.length;
    assert.ok(
      avgTotal >= 75 && avgTotal <= 115,
      `Expected 100-gen regression to natural mean [75..115], got ${avgTotal.toFixed(1)}`
    );
  });

  it('rewards breeding good parents (24 IV) over common parents (11 IV) in generation 1', () => {
    let seed = 99991;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const good: PokemonIVs = { hp: 24, atk: 24, def: 24, spa: 24, spd: 24, spe: 24 };
    const common: PokemonIVs = { hp: 11, atk: 11, def: 11, spa: 11, spd: 11, spe: 11 };

    let goodSum = 0;
    let commonSum = 0;
    const trials = 120;
    for (let i = 0; i < trials; i++) {
      const gChild = calculateInheritance(makeParent(good), makeParent(good), null, null, rand);
      const cChild = calculateInheritance(makeParent(common), makeParent(common), null, null, rand);
      goodSum += gChild.hp + gChild.atk + gChild.def + gChild.spa + gChild.spd + gChild.spe;
      commonSum += cChild.hp + cChild.atk + cChild.def + cChild.spa + cChild.spd + cChild.spe;
    }

    const diff = goodSum / trials - commonSum / trials;
    assert.ok(diff >= 50, `Expected Gen 1 good-vs-common IV lead >= 50, got ${diff.toFixed(1)}`);
  });
});
