import assert from 'node:assert/strict';

import { describe, it } from 'vite-plus/test';

import {
  getLevelEvolution,
  getStoneEvolution,
  getTradeEvolution
} from '@/data/pokemon/evolutionData';
import { ENABLED_POKEMON_IDS, isEnabledPokemonId } from '@/data/system/constants';
import { checkLevelUpEvolution } from '@/logic/evolution/evolutionLogic';
import type { Pokemon } from '@/types/pokemon/pokemon';

describe('Plan 04 — Evolution Whitelist, Regional Forms & Split Stones', () => {
  it('evolves cubone into Kanto marowak and koffing into Kanto weezing', () => {
    assert.equal(getLevelEvolution('cubone')?.to, 'marowak');
    assert.equal(getLevelEvolution('koffing')?.to, 'weezing');
  });

  it('never returns a disabled species from level-up or friendship evolution', () => {
    const blocked: string[] = [];
    for (const id of ENABLED_POKEMON_IDS) {
      const dummy = {
        id,
        name: id,
        level: 100,
        friendship: 255,
        atk: 100,
        def: 100
      } as unknown as Pokemon;
      const target = checkLevelUpEvolution(dummy);
      if (target && !isEnabledPokemonId(target)) {
        blocked.push(`${id} -> ${target}`);
      }
    }
    assert.equal(blocked.length, 0, `Disabled evolution targets returned: ${blocked.join(', ')}`);
  });

  it('filters split stone evolutions by (speciesId, stoneId)', () => {
    const gloomLeaf = (
      getStoneEvolution as (id: string, stone?: string) => { stone: string; to: string } | null
    )('gloom', 'leafstone');
    assert.equal(gloomLeaf?.to, 'vileplume');

    const gloomSun = (
      getStoneEvolution as (id: string, stone?: string) => { stone: string; to: string } | null
    )('gloom', 'sunstone');
    assert.equal(
      gloomSun,
      null,
      'sunstone -> bellossom must be blocked while bellossom is disabled'
    );
  });

  it('only returns enabled targets from trade evolutions', () => {
    assert.equal(getTradeEvolution('kadabra'), 'alakazam');
    assert.equal(getTradeEvolution('machoke'), 'machamp');
    assert.equal(getTradeEvolution('graveler'), 'golem');
    assert.equal(getTradeEvolution('haunter'), 'gengar');
  });
});
