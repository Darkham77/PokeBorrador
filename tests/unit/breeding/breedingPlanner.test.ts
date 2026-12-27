import { describe, expect, it } from 'vite-plus/test';

import { computeStatProbability, evaluateBreedingPlan } from '@/logic/breeding/breedingPlanner';
import type { Pokemon } from '@/types/pokemon/pokemon';

function makeParent(overrides: Partial<Pokemon> = {}): Pokemon {
  return {
    uid: crypto.randomUUID(),
    id: 'pikachu',
    name: 'Pikachu',
    level: 25,
    hp: 60,
    maxHp: 60,
    type: 'electric',
    gender: 'm',
    nature: 'jolly',
    vigor: 6,
    maxVigor: 6,
    ivs: { hp: 31, atk: 31, def: 15, spa: 10, spd: 12, spe: 31 },
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves: [],
    status: '',
    ...overrides
  } as Pokemon;
}

describe('Expansion Plan 03 — Guided MMO Breeding Planner (Plan 04B)', () => {
  it('excludes vigor 0 and ancestral Pokémon and uses natural IVs only', () => {
    const retired = makeParent({ uid: 'r1', vigor: 0 });
    const ancestral = makeParent({ uid: 'a1', isAncestral: true });
    const valid = makeParent({ uid: 'v1', vigor: 3 });

    const res = evaluateBreedingPlan(
      {
        id: 'p1',
        speciesId: 'pikachu',
        targetNature: 'jolly',
        targetStats31: ['spe', 'atk']
      },
      [retired, ancestral, valid],
      { everstone: 1, poweranklet: 1 },
      5000,
      'entrenador'
    );

    expect(res.parentA?.uid).toBe('v1');
    expect(res.parentB).toBeNull();
    expect(res.suggestedParentAItem).toBe('everstone');
    // parentB is null so poweranklet must NOT be assigned to a non-existent parent
    expect(res.suggestedParentBItem).toBeNull();
    expect(JSON.stringify(res)).not.toContain('destinyknot');
  });

  it('assigns Everstone and Power Item strictly to parents that match target nature and IV 31', () => {
    const father = makeParent({
      uid: 'm-nature',
      gender: 'm',
      nature: 'jolly',
      ivs: { hp: 10, atk: 10, def: 10, spa: 10, spd: 10, spe: 10 }
    });
    const mother = makeParent({
      uid: 'f-spe31',
      gender: 'f',
      nature: 'modest',
      ivs: { hp: 10, atk: 10, def: 10, spa: 10, spd: 10, spe: 31 }
    });

    const matched = evaluateBreedingPlan(
      {
        id: 'p-match',
        speciesId: 'pikachu',
        targetNature: 'jolly',
        targetStats31: ['spe']
      },
      [father, mother],
      { everstone: 1, poweranklet: 1 },
      5000,
      'entrenador'
    );
    // mother ranks first by IV 31 coverage -> parentA gets poweranklet, father (parentB) gets everstone
    expect(matched.parentA?.uid).toBe('f-spe31');
    expect(matched.parentB?.uid).toBe('m-nature');
    expect(matched.suggestedParentAItem).toBe('poweranklet');
    expect(matched.suggestedParentBItem).toBe('everstone');
    expect(matched.probabilities[0]?.lockedByPowerItem).toBe(true);

    // Neither parent has targetNature='timid' nor IV 31 in 'spa' -> neither item is falsely suggested
    const unmatched = evaluateBreedingPlan(
      {
        id: 'p-miss',
        speciesId: 'pikachu',
        targetNature: 'timid',
        targetStats31: ['spa']
      },
      [father, mother],
      { everstone: 1, powerlens: 1 },
      5000,
      'entrenador'
    );
    expect(unmatched.suggestedParentAItem).toBeNull();
    expect(unmatched.suggestedParentBItem).toBeNull();
    expect(unmatched.probabilities[0]?.lockedByPowerItem).toBe(false);
  });

  it('refuses same-gender pairs and pairs opposite genders cleanly', () => {
    const maleA = makeParent({ uid: 'm1', gender: 'm' });
    const maleB = makeParent({ uid: 'm2', gender: 'm' });
    const female = makeParent({ uid: 'f1', gender: 'f' });

    const sameGender = evaluateBreedingPlan(
      { id: 'p-same', speciesId: 'pikachu', targetNature: null, targetStats31: ['spe'] },
      [maleA, maleB],
      {},
      5000,
      'entrenador'
    );
    expect(sameGender.parentA?.uid).toBe('m1');
    expect(sameGender.parentB).toBeNull();

    const oppositeGender = evaluateBreedingPlan(
      { id: 'p-opp', speciesId: 'pikachu', targetNature: null, targetStats31: ['spe'] },
      [maleA, female],
      {},
      5000,
      'entrenador'
    );
    expect(oppositeGender.parentA?.uid).toBe('m1');
    expect(oppositeGender.parentB?.uid).toBe('f1');
  });

  it('computes Realistic Genetics probabilities accurately', () => {
    const a = makeParent();
    const b = makeParent({ uid: 'b2' });

    const locked = computeStatProbability('spe', a, b, true);
    expect(locked.chanceExact31Pct).toBe(100);

    const both31 = computeStatProbability('atk', a, b, false);
    expect(both31.chanceExact31Pct).toBeCloseTo(72.7, 1);
    expect(both31.chanceHigh29To31Pct).toBeCloseTo(85.5, 1);
  });

  it('applies -25% breeding cost discount for Criador class', () => {
    const trainer = evaluateBreedingPlan(
      { id: 'p1', speciesId: 'pikachu', targetNature: null, targetStats31: ['spe'] },
      [],
      {},
      5000,
      'entrenador'
    );
    const breeder = evaluateBreedingPlan(
      { id: 'p1', speciesId: 'pikachu', targetNature: null, targetStats31: ['spe'] },
      [],
      {},
      5000,
      'criador'
    );

    expect(breeder.breedingCost).toBeLessThan(trainer.breedingCost);
    expect(breeder.breedingCost).toBe(Math.round(trainer.breedingCost * 0.75));
  });

  it('builds a multi-step roadmap covering pair, primary IV, secondary IV, nature, and egg cost', () => {
    const res = evaluateBreedingPlan(
      {
        id: 'p2',
        speciesId: 'pikachu',
        targetNature: 'jolly',
        targetStats31: ['spe', 'atk']
      },
      [makeParent({ uid: 'v1' })],
      { everstone: 1, poweranklet: 1 },
      5000,
      'criador'
    );

    expect(res.roadmap.length).toBeGreaterThanOrEqual(4);
    expect(res.roadmap[0]?.stepNumber).toBe(1);
    expect(res.roadmap.some((s) => s.title.includes('SPE'))).toBe(true);
    expect(res.roadmap.some((s) => s.title.includes('ATK'))).toBe(true);
    expect(res.roadmap.some((s) => s.title.includes('jolly'))).toBe(true);
  });
});
