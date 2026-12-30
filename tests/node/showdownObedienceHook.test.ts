import { describe, expect, it } from 'vite-plus/test';

import { installObedienceHook } from '@/logic/battle/engine/showdownObedienceHook';
import { createShowdownBattle } from '@/logic/battle/helpers/showdownBattleFactory';

interface TestSet {
  name: string;
  species: string;
  item: string;
  ability: string;
  moves: string[];
  nature: string;
  evs: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  ivs: { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
  gender: 'M' | 'F' | 'N';
  level: number;
}

function makeSet(overrides: Partial<TestSet> = {}): TestSet {
  return {
    name: 'Charmander',
    species: 'Charmander',
    item: '',
    ability: 'Blaze',
    moves: ['Scratch', 'Ember'],
    nature: 'Hardy',
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    gender: 'M',
    level: 30,
    ...overrides
  };
}

function setupBattle(params: {
  seed?: string;
  obedienceCap?: number;
  p1?: Partial<TestSet>;
  p2?: Partial<TestSet>;
}): ReturnType<typeof createShowdownBattle> {
  const battle = createShowdownBattle(
    'gen9customgame',
    params.seed ?? '1,2,3,4',
    false,
    params.obedienceCap
  );
  battle.setPlayer('p1', { name: 'Red', team: [makeSet(params.p1)] });
  battle.setPlayer('p2', {
    name: 'Bug Catcher',
    team: [
      makeSet({
        name: 'Caterpie',
        species: 'Caterpie',
        ability: 'Shield Dust',
        level: 5,
        moves: ['Splash'],
        ...params.p2
      })
    ]
  });
  return battle;
}

function runTurn(battle: ReturnType<typeof createShowdownBattle>, p1Choice = 'move 1'): string[] {
  const start = battle.log.length;
  battle.choose('p1', p1Choice);
  battle.choose('p2', 'move 1');
  // Strip Showdown wall-clock `|t:|<epoch>` lines so deterministic seed comparisons never flake across second boundaries
  return battle.log.slice(start).filter((line) => !line.startsWith('|t:|'));
}

describe('showdownObedienceHook (@pkmn/sim integration)', () => {
  it('throws loudly on invalid obedienceCap values', () => {
    const battle = createShowdownBattle('gen9customgame', '1,2,3,4');
    expect(() => installObedienceHook(battle, -1)).toThrow('[ObedienceHook]');
    expect(() => installObedienceHook(battle, Number.NaN)).toThrow('[ObedienceHook]');
  });

  it('does not consume PRNG or intercept moves when level <= cap or cap is undefined/100', () => {
    const baseline = setupBattle({ p1: { level: 20 } });
    const capped = setupBattle({ obedienceCap: 20, p1: { level: 20 } });
    const fullCap = setupBattle({ obedienceCap: 100, p1: { level: 50 } });

    const baseLogs = runTurn(baseline);
    const cappedLogs = runTurn(capped);
    expect(cappedLogs).toEqual(baseLogs);
    expect(capped.prng.getSeed()).toEqual(baseline.prng.getSeed());

    const fullLogs = runTurn(fullCap);
    expect(fullLogs.some((l) => l.startsWith('|-message|'))).toBe(false);
  });

  it('cancels move with 0 PP deducted on disobedience and is deterministic per seed', () => {
    const b1 = setupBattle({ seed: '10,20,30,40', obedienceCap: 20, p1: { level: 30 } });
    const b2 = setupBattle({ seed: '10,20,30,40', obedienceCap: 20, p1: { level: 30 } });

    const moveSlot = b1.p1.active[0]?.moveSlots[0];
    const initialPp = moveSlot?.pp ?? 0;

    const logs1 = runTurn(b1, 'move 1');
    const logs2 = runTurn(b2, 'move 1');

    expect(logs1).toEqual(logs2);
    expect(logs1.some((l) => l.startsWith('|-message|'))).toBe(true);
    expect(moveSlot?.pp).toBe(initialPp);
  });

  it('is idempotent when installObedienceHook is called multiple times on the same battle', () => {
    const battle = setupBattle({ seed: '11,22,33,44', obedienceCap: 20, p1: { level: 30 } });
    installObedienceHook(battle, 20);
    installObedienceHook(battle, 20);

    const logs = runTurn(battle, 'move 1');
    const messages = logs.filter((l) => l.startsWith('|-message|'));
    expect(messages).toHaveLength(1);
  });

  it('emits stayed_asleep without spending PP when sleeping Pokémon orders Snore', () => {
    const battle = setupBattle({
      seed: '5,6,7,8',
      obedienceCap: 20,
      p1: { name: 'Snorlax', species: 'Snorlax', ability: 'Immunity', level: 40, moves: ['Snore'] }
    });
    const snorlax = battle.p1.active[0]!;
    snorlax.setStatus('slp');
    snorlax.statusState.time = 3;
    const ppBefore = snorlax.moveSlots[0]!.pp;

    const logs = runTurn(battle, 'move 1');
    expect(logs.some((l) => l.includes('ignoró las órdenes y siguió durmiendo'))).toBe(true);
    expect(snorlax.moveSlots[0]!.pp).toBe(ppBefore);
  });

  it('degrades fell_asleep to loafing cleanly without -fail when already statused or sleep-immune', () => {
    let testedFallback = false;
    for (let s = 1; s <= 40; s++) {
      const battle = setupBattle({
        seed: `${s},${s + 1},${s + 2},${s + 3}`,
        obedienceCap: 20,
        p1: {
          name: 'Primeape',
          species: 'Primeape',
          ability: 'Vital Spirit',
          level: 40,
          moves: ['Tackle']
        }
      });
      const logs = runTurn(battle, 'move 1');
      expect(logs.some((l) => l.startsWith('|-fail|'))).toBe(false);
      expect(logs.some((l) => l.startsWith('|-status|') && l.includes('slp'))).toBe(false);
      if (logs.some((l) => l.startsWith('|-message|'))) {
        testedFallback = true;
      }
    }
    expect(testedFallback).toBe(true);
  });

  it('does not re-evaluate obedience on turn 2 of a locked twoturnmove', () => {
    let sawTurn2Execution = false;
    for (let s = 1; s <= 40 && !sawTurn2Execution; s++) {
      const battle = setupBattle({
        seed: `${s},${s * 2},${s * 3},${s * 4}`,
        obedienceCap: 20,
        p1: { name: 'Charizard', species: 'Charizard', ability: 'Blaze', level: 21, moves: ['Fly'] }
      });
      const turn1Logs = runTurn(battle, 'move 1');
      if (turn1Logs.some((l) => l.includes('|-prepare|') && l.includes('Fly'))) {
        // Force 100% disobedience on turn 2 to prove twoturnmove is exempt
        Reflect.set(battle.p1.active[0]!, 'level', 100);
        const turn2Logs = runTurn(battle, 'move 1');
        expect(turn2Logs.some((l) => l.startsWith('|-message|'))).toBe(false);
        expect(turn2Logs.some((l) => l.includes('|move|') && l.includes('Fly'))).toBe(true);
        sawTurn2Execution = true;
      }
    }
    expect(sawTurn2Execution).toBe(true);
  });
});
