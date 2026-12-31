import { describe, expect, it } from 'vite-plus/test';

import {
  CANONICAL_BADGE_OBEDIENCE_CAPS,
  LOAFING_BEHAVIORS,
  evaluateObedience,
  getDisobedienceChance,
  getLoafingMessage,
  getRegionalLevelCap
} from '@/logic/pokemon/levelCapEngine';

describe('obedienceEngine (levelCapEngine.ts)', () => {
  it('returns canonical obedience caps for 0..8 badges and clamps out-of-range inputs', () => {
    const expected = [20, 28, 36, 44, 52, 58, 64, 70, 75];
    expect(CANONICAL_BADGE_OBEDIENCE_CAPS).toEqual(expected);
    for (let badges = 0; badges <= 8; badges++) {
      expect(getRegionalLevelCap('kanto', badges)).toBe(expected[badges]);
      expect(getRegionalLevelCap('johto', badges)).toBe(expected[badges]);
      expect(getRegionalLevelCap('hoenn', badges)).toBe(expected[badges]);
      expect(getRegionalLevelCap('kanto', badges, true)).toBe(100);
    }
    expect(getRegionalLevelCap('kanto', -3)).toBe(20);
    expect(getRegionalLevelCap('kanto', 12)).toBe(75);
    expect(getRegionalLevelCap('kanto', 2.9)).toBe(36);
    expect(() => getRegionalLevelCap('kanto', Number.NaN)).toThrow('[ObedienceEngine]');
  });

  it('computes +10% disobedience chance per level above cap, clamped to [0, 1]', () => {
    expect(getDisobedienceChance(10, 20)).toBe(0);
    expect(getDisobedienceChance(20, 20)).toBe(0);
    expect(getDisobedienceChance(25, 20)).toBeCloseTo(0.5, 10);
    expect(getDisobedienceChance(30, 20)).toBe(1);
    expect(getDisobedienceChance(70, 20)).toBe(1);
    expect(() => getDisobedienceChance(0, 20)).toThrow('[ObedienceEngine]');
    expect(() => getDisobedienceChance(25, -1)).toThrow('[ObedienceEngine]');
  });

  it('consumes 0 rolls when level <= cap or cap >= 100', () => {
    let calls = 0;
    const nextRoll = (): number => {
      calls++;
      return 0;
    };

    expect(
      evaluateObedience({
        pokemonName: 'Charmander',
        pokemonLevel: 20,
        obedienceCap: 20,
        isSleepingUsingSleepMove: false,
        nextRoll
      })
    ).toEqual({ status: 'obey', chance: 0 });
    expect(
      evaluateObedience({
        pokemonName: 'Charizard',
        pokemonLevel: 100,
        obedienceCap: 100,
        isSleepingUsingSleepMove: false,
        nextRoll
      })
    ).toEqual({ status: 'obey', chance: 0 });
    expect(calls).toBe(0);
  });

  it('consumes exactly 1 roll when obeying', () => {
    let calls = 0;
    const res = evaluateObedience({
      pokemonName: 'Charmander',
      pokemonLevel: 25,
      obedienceCap: 20,
      isSleepingUsingSleepMove: false,
      nextRoll: () => {
        calls++;
        return 0.5;
      }
    });
    expect(res).toEqual({ status: 'obey', chance: 0.5 });
    expect(calls).toBe(1);
  });

  it('returns stayed_asleep with 1 roll when sleeping and using a sleep-usable move', () => {
    let calls = 0;
    const res = evaluateObedience({
      pokemonName: 'Snorlax',
      pokemonLevel: 40,
      obedienceCap: 20,
      isSleepingUsingSleepMove: true,
      nextRoll: () => {
        calls++;
        return 0.1;
      }
    });
    expect(res).toEqual({
      status: 'disobey',
      chance: 1,
      behavior: 'stayed_asleep',
      message: '¡Snorlax ignoró las órdenes y siguió durmiendo!'
    });
    expect(calls).toBe(1);
  });

  it('splits disobedience outcomes cleanly at 0.15 and 0.30 boundaries', () => {
    const run = (behaviorRoll: number, loafRoll = 0): ReturnType<typeof evaluateObedience> => {
      const rolls = [0.01, behaviorRoll, loafRoll];
      let idx = 0;
      return evaluateObedience({
        pokemonName: 'Charmander',
        pokemonLevel: 25,
        obedienceCap: 20,
        isSleepingUsingSleepMove: false,
        nextRoll: () => rolls[idx++] ?? 0
      });
    };

    const sleepRes = run(0.149);
    expect(sleepRes.status).toBe('disobey');
    if (sleepRes.status === 'disobey') {
      expect(sleepRes.behavior).toBe('fell_asleep');
      expect(sleepRes.message).toBe('¡Charmander se puso a dormir!');
    }

    const confLow = run(0.15);
    expect(confLow.status).toBe('disobey');
    if (confLow.status === 'disobey') expect(confLow.behavior).toBe('hurt_self_in_confusion');

    const confHigh = run(0.299);
    expect(confHigh.status).toBe('disobey');
    if (confHigh.status === 'disobey') expect(confHigh.behavior).toBe('hurt_self_in_confusion');

    const loafRes = run(0.3, 0);
    expect(loafRes.status).toBe('disobey');
    if (loafRes.status === 'disobey') expect(loafRes.behavior).toBe('loaf_around');
  });

  it('covers all 4 canonical loafing behaviors in getLoafingMessage', () => {
    const seen = new Set(
      [0, 0.25, 0.5, 0.75].map((roll) => getLoafingMessage('Pikachu', roll).behavior)
    );
    expect(seen).toEqual(new Set(LOAFING_BEHAVIORS));
    expect(getLoafingMessage('Pikachu', 0.99).behavior).toBe('pretended_not_to_notice');
    expect(getLoafingMessage('Pikachu', -1).behavior).toBe('loaf_around');
    expect(getLoafingMessage('Pikachu', 2).behavior).toBe('pretended_not_to_notice');
  });
});
