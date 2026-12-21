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
    gender: 'M',
    nature: 'jolly',
    vigor: 6,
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
    expect(res.suggestedParentBItem).toBe('poweranklet');
    expect(JSON.stringify(res)).not.toContain('destinyknot');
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
