import { getItemById, isItemId, type ItemId } from '@/data/inventory/items';
import { isProtectedKeyItem } from '@/logic/adventure/kantoQuestEngine';
import { ITEM_SELL_REFUND_FACTOR } from '@/logic/constants/items.ts';
import type { useGameStore } from '@/stores/game.ts';
import type { ItemDiscardAction } from '@/types/inventory/items';
import type { PokemonStorageLocation } from '@/types/pokemon/pokemon';

type GameStoreInstance = ReturnType<typeof useGameStore>;

export function calculateBagSellTotalGain(
  bagSellSelected: Partial<Record<ItemId, number>>
): number {
  let total = 0;
  Object.entries(bagSellSelected).forEach(([id, q]) => {
    if (isItemId(id) && typeof q === 'number' && !isProtectedKeyItem(id)) {
      const itemInfo = getItemById(id);
      if (itemInfo) total += Math.floor((itemInfo.price || 0) * ITEM_SELL_REFUND_FACTOR) * q;
    }
  });
  return total;
}

export function confirmBagSellAction(
  gameStore: GameStoreInstance,
  bagSellSelected: Partial<Record<ItemId, number>>
): number | false {
  const selectedEntries = Object.entries(bagSellSelected);
  if (selectedEntries.length === 0) return false;

  const totalGain = calculateBagSellTotalGain(bagSellSelected);
  const inv: Partial<Record<ItemId, number>> = { ...gameStore.state.inventory };

  selectedEntries.forEach(([key, qty]) => {
    if (isItemId(key) && typeof qty === 'number' && !isProtectedKeyItem(key)) {
      const current = inv[key] || 0;
      const next = current - qty;
      if (next <= 0) {
        delete inv[key];
      } else {
        inv[key] = next;
      }
    }
  });

  gameStore.state.inventory = { ...inv };
  gameStore.state.money += totalGain;
  gameStore.scheduleSave();
  return totalGain;
}

export function removeItemAction(
  gameStore: GameStoreInstance,
  itemId: ItemId,
  qty: number = 1,
  removeAll: boolean = false
): void {
  if (isProtectedKeyItem(itemId)) return;
  const inv = gameStore.state.inventory;
  if (!inv || !inv[itemId]) return;

  if (removeAll) {
    delete inv[itemId];
  } else {
    inv[itemId] -= qty;
    if (inv[itemId] <= 0) delete inv[itemId];
  }

  gameStore.state.inventory = { ...inv };
  gameStore.scheduleSave();
}

export function addItemAction(gameStore: GameStoreInstance, itemId: ItemId, qty: number = 1): void {
  if (!itemId) return;
  const inventory = gameStore.state.inventory || {};

  inventory[itemId] = (inventory[itemId] || 0) + qty;
  gameStore.state.inventory = { ...inventory };
  gameStore.scheduleSave();
}

export function sellItemAction(
  gameStore: GameStoreInstance,
  itemId: ItemId,
  qty: number = 1,
  sellAll: boolean = false
): void {
  if (isProtectedKeyItem(itemId)) return;
  const itemInfo = getItemById(itemId);

  const inventoryQty = gameStore.state.inventory[itemId] || 0;
  const sellQty = sellAll ? inventoryQty : Math.min(qty, inventoryQty);

  const gain = Math.floor((itemInfo.price || 0) * ITEM_SELL_REFUND_FACTOR) * sellQty;

  removeItemAction(gameStore, itemId, sellQty, sellAll);
  gameStore.state.money += gain;
  gameStore.scheduleSave();
}

export async function processBatchActionHandler(
  gameStore: GameStoreInstance,
  itemMap: Map<ItemId, number>,
  mode: ItemDiscardAction
): Promise<number> {
  let totalGain = 0;
  const inventory = gameStore.state.inventory || {};

  for (const [id, qty] of itemMap.entries()) {
    if (!inventory[id] || isProtectedKeyItem(id)) continue;

    const actualQty = Math.min(qty, inventory[id]);

    if (mode === 'sell') {
      const itemInfo = getItemById(id);
      totalGain += Math.floor((itemInfo.price || 0) * ITEM_SELL_REFUND_FACTOR) * actualQty;
    }

    inventory[id] -= actualQty;
    if (inventory[id] <= 0) delete inventory[id];
  }

  gameStore.state.inventory = { ...inventory };
  if (mode === 'sell') gameStore.state.money += totalGain;

  await gameStore.save(false);
  return totalGain;
}

export function equipItemAction(
  gameStore: GameStoreInstance,
  itemId: ItemId,
  context: PokemonStorageLocation,
  index: number
): boolean {
  const list = context === 'team' ? gameStore.state.team : gameStore.state.box;
  const pokemon = list[index];
  if (!pokemon) return false;

  const inv = gameStore.state.inventory || {};
  if ((inv[itemId] ?? 0) <= 0) return false;

  if (pokemon.heldItem) {
    const oldItem = pokemon.heldItem;
    inv[oldItem] = (inv[oldItem] || 0) + 1;
  }

  pokemon.heldItem = itemId;
  inv[itemId] = (inv[itemId] ?? 1) - 1;
  if (inv[itemId] <= 0) delete inv[itemId];

  gameStore.state.inventory = { ...inv };
  gameStore.scheduleSave();
  return true;
}

export function unequipItemAction(
  gameStore: GameStoreInstance,
  context: PokemonStorageLocation,
  index: number
): ItemId | false {
  const list = context === 'team' ? gameStore.state.team : gameStore.state.box;
  const pokemon = list[index];
  if (!pokemon || !pokemon.heldItem) return false;

  const item = pokemon.heldItem;
  const inv = gameStore.state.inventory || {};

  inv[item] = (inv[item] || 0) + 1;
  pokemon.heldItem = null;

  gameStore.state.inventory = { ...inv };
  gameStore.scheduleSave();
  return item;
}
