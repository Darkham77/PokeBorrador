import assert from 'node:assert/strict';

import { describe, it } from 'vite-plus/test';

import { ENABLED_POKEMON_IDS, isEnabledPokemonId } from '@/data/system/constants';
import { FIRE_RED_MAPS } from '@/data/world/maps';

function collectMapWildSpecies(mapObj: Record<string, unknown>): string[] {
  const result: string[] = [];
  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const el of node) {
        if (typeof el === 'string') result.push(el);
        else visit(el);
      }
      return;
    }
    const rec = node as Record<string, unknown>;
    if (typeof rec.id === 'string' && !('name' in rec)) {
      result.push(rec.id);
    }
    for (const val of Object.values(rec)) {
      visit(val);
    }
  };
  visit(mapObj.wild);
  return result;
}

describe('Plan 04 — Spawns, Castform Removal & Starter Protection', () => {
  it('removes all 4 castform entries from ENABLED_POKEMON_IDS (159 total enabled species)', () => {
    assert.equal(isEnabledPokemonId('castform'), false);
    assert.equal(isEnabledPokemonId('castformsunny'), false);
    assert.equal(isEnabledPokemonId('castformrainy'), false);
    assert.equal(isEnabledPokemonId('castformsnowy'), false);
    assert.equal(ENABLED_POKEMON_IDS.length, 159);
  });

  it('has zero wild starters (bulbasaur, charmander, squirtle) in FIRE_RED_MAPS', () => {
    const starters = new Set(['bulbasaur', 'charmander', 'squirtle']);
    const hits: string[] = [];

    for (const m of FIRE_RED_MAPS) {
      const wilds = collectMapWildSpecies(m as unknown as Record<string, unknown>);
      for (const sp of wilds) {
        if (starters.has(sp)) hits.push(`${m.id}:${sp}`);
      }
    }

    assert.equal(hits.length, 0, `Starters found wild in maps: ${hits.join(', ')}`);
  });

  it('places doduo and dodrio in safari_zone and removes jolteon from power_plant/route8', () => {
    const safari = FIRE_RED_MAPS.find((m) => m.id === 'safari_zone');
    assert.ok(safari, 'safari_zone must exist');
    const safariWild = new Set(collectMapWildSpecies(safari as unknown as Record<string, unknown>));
    assert.ok(safariWild.has('doduo'), 'safari_zone must include doduo');
    assert.ok(safariWild.has('dodrio'), 'safari_zone must include dodrio');

    for (const id of ['power_plant', 'route8']) {
      const loc = FIRE_RED_MAPS.find((m) => m.id === id);
      if (!loc) continue;
      const wilds = collectMapWildSpecies(loc as unknown as Record<string, unknown>);
      assert.equal(wilds.includes('jolteon'), false, `${id} must not spawn wild jolteon`);
    }
  });
});
