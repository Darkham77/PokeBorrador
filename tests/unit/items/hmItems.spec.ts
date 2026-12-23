import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

import { isHmItemId } from '@/logic/items/helpers/hmItems';
import { getDynamicItemEffect } from '@/logic/items/helpers/itemEffectsHelpers';
import { isValidTarget } from '@/logic/items/helpers/itemTargetValidator';
import { useGameStore } from '@/stores/game';
import { executeUseItem } from '@/stores/inventory/inventoryUseAction';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';

function makePokemon(overrides: Partial<Pokemon> = {}): Pokemon {
  return {
    id: 'pidgeot',
    name: 'Pidgeot',
    level: 40,
    hp: 100,
    maxHp: 100,
    status: '',
    moves: [{ id: 'gust', name: 'Tornado', pp: 35, maxPP: 35 }],
    ...overrides
  } as unknown as Pokemon;
}

describe('Reusable HM Items (hm01–hm05)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('validates compatibility via canonical learnset and rejects incompatible species', () => {
    const pidgeot = makePokemon({ id: 'pidgeot' });
    const caterpie = makePokemon({ id: 'caterpie', name: 'Caterpie' });

    expect(isHmItemId('hm02')).toBe(true);
    expect(isValidTarget('hm02', pidgeot)).toBe(true);
    expect(isValidTarget('hm02', caterpie)).toBe(false);

    const effect = getDynamicItemEffect('hm02', pidgeot);
    expect(effect).toMatchObject({
      success: true,
      resultType: 'learn_move',
      moveName: 'fly'
    });
  });

  it('rejects teaching an HM move the Pokémon already knows', () => {
    const pidgeot = makePokemon({
      id: 'pidgeot',
      moves: [{ id: 'fly', name: 'Vuelo', pp: 15, maxPP: 15 }]
    });
    expect(isValidTarget('hm02', pidgeot)).toBe(false);
    expect(getDynamicItemEffect('hm02', pidgeot)?.message).toBe('Ya conoce este movimiento.');
  });

  it('teaches hm02 without consuming it from inventory (< 4 moves)', () => {
    const gameStore = useGameStore();
    const uiStore = useUIStore();
    vi.spyOn(uiStore, 'notify').mockImplementation(() => {});

    gameStore.state.inventory = { hm02: 1 };
    gameStore.state.team = [makePokemon({ id: 'pidgeot' })];

    const res = executeUseItem('hm02', 'team', 0);
    expect(res.success).toBe(true);
    expect(gameStore.state.team[0]?.moves.some((m) => m?.id === 'fly')).toBe(true);
    expect(gameStore.state.inventory.hm02).toBe(1);
  });
});
