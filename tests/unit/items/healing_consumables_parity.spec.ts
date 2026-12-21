import { describe, expect, it } from 'vite-plus/test';

import { getItemById } from '@/data/inventory/items';
import { ITEM_HEALING_EFFECTS } from '@/logic/items/helpers/itemHealingEffects';
import type { Pokemon } from '@/types/pokemon/pokemon';

function makeDamagedPokemon(overrides: Partial<Pokemon> = {}): Pokemon {
  return {
    id: 'charizard',
    uid: 'p_heal_1',
    name: 'Charizard',
    level: 50,
    hp: 40,
    maxHp: 150,
    status: 'par',
    sleepTurns: 0,
    moves: [
      { name: 'flamethrower', pp: 2, maxPP: 15, disabled: false },
      { name: 'airslash', pp: 3, maxPP: 15, disabled: false },
      { name: 'roost', pp: 10, maxPP: 10, disabled: false },
      { name: 'protect', pp: 5, maxPP: 10, disabled: false }
    ],
    ...overrides
  } as unknown as Pokemon;
}

describe('Plan 02 — Healing Consumables & Hidden Unavailable Items Parity', () => {
  it('fullheal clears status without restoring HP', () => {
    const poke = makeDamagedPokemon({ hp: 40, maxHp: 150, status: 'par' });
    const res = ITEM_HEALING_EFFECTS.fullheal!(poke);
    expect(res.success).toBe(true);
    expect(poke.status).toBe('');
    expect(poke.hp).toBe(40);
  });

  it('fullheal fails gracefully when Pokémon has no status condition even if HP is low', () => {
    const poke = makeDamagedPokemon({ hp: 40, maxHp: 150, status: '' });
    const res = ITEM_HEALING_EFFECTS.fullheal!(poke);
    expect(res.success).toBe(false);
    expect(poke.hp).toBe(40);
  });

  it('fullrestore restores both HP and status', () => {
    const poke = makeDamagedPokemon({ hp: 40, maxHp: 150, status: 'brn' });
    const res = ITEM_HEALING_EFFECTS.fullrestore!(poke);
    expect(res.success).toBe(true);
    expect(poke.hp).toBe(150);
    expect(poke.status).toBe('');
  });

  it('hides unavailable mode Pokéballs and unbalance-reviewed bottle caps from all shops', () => {
    const hiddenItems = [
      'safariball',
      'sportball',
      'parkball',
      'beastball',
      'cherishball',
      'strangeball',
      'bottlecap',
      'goldbottlecap'
    ] as const;

    for (const id of hiddenItems) {
      const item = getItemById(id);
      if (!item) continue;
      expect(item.showInNormalShop, `${id} must be hidden from normal shop`).not.toBe(true);
      expect(item.showInBCShop, `${id} must be hidden from BC shop`).not.toBe(true);
    }
  });
});
