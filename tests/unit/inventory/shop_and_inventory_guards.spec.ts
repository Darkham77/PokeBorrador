import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { useGameStore } from '@/stores/game';
import { equipItemAction, sellItemAction } from '@/stores/inventory/inventoryActionHelpers';
import { useShopStore } from '@/stores/inventory/shop';
import type { Pokemon } from '@/types/pokemon/pokemon';

describe('Plan 03 — Shop & Inventory Security Guards', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    const gameStore = useGameStore();
    gameStore.state.money = 100000;
    gameStore.state.trainerLevel = 50;
    gameStore.state.inventory = {};
    gameStore.state.team = [
      {
        id: 'pikachu',
        uid: 'p_guard_1',
        name: 'Pikachu',
        level: 25,
        hp: 60,
        maxHp: 60,
        heldItem: null
      } as unknown as Pokemon
    ];
  });

  it('rejects buying hidden/deferred items directly via shopStore.buyItem', () => {
    const shopStore = useShopStore();
    const gameStore = useGameStore();
    const beforeMoney = gameStore.state.money;

    shopStore.buyItem('coalore');

    expect(gameStore.state.money).toBe(beforeMoney);
    expect(gameStore.state.inventory.coalore ?? 0).toBe(0);
  });

  it('rejects equipping an item with stock 0', () => {
    const gameStore = useGameStore();
    gameStore.state.inventory = {};

    const result = equipItemAction(gameStore, 'leftovers', 'team', 0);

    expect(result).toBe(false);
    expect(gameStore.state.team[0]?.heldItem ?? null).toBeNull();
  });

  it('sells exactly 999 units from a stack of 1500 without wiping the stack', () => {
    const gameStore = useGameStore();
    gameStore.state.inventory = { pokeball: 1500 };

    sellItemAction(gameStore, 'pokeball', 999);

    expect(gameStore.state.inventory.pokeball).toBe(501);
  });

  it('sells the entire stack when sellAll = true', () => {
    const gameStore = useGameStore();
    gameStore.state.inventory = { pokeball: 1500 };

    sellItemAction(gameStore, 'pokeball', 1500, true);

    expect(gameStore.state.inventory.pokeball).toBeUndefined();
  });
});
