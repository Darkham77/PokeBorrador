import { getItemById, requireItemId, isItemId, type ItemId } from '@/data/inventory/items';
import { isProtectedKeyItem } from '@/logic/adventure/kantoQuestEngine';
import { isDaycareBerryId } from '@/logic/breeding/breedingData.ts';
import { isHmItemId } from '@/logic/items/helpers/hmItems.ts';
import { isEquippableHeldItem } from '@/logic/items/helpers/itemTargetValidator.ts';
import { itemEffects as ITEM_EFFECTS, getDynamicItemEffect } from '@/logic/items/itemEffects';
import { canRestorePokemonVigor } from '@/logic/pokemon/pokemonVigorHelper.ts';
import { isGlobalItem } from '@/logic/providers/itemProvider.ts';
import { type useGameStore } from '@/stores/game.ts';
import type {
  Inventory,
  Item as ItemData,
  ItemCategory,
  BagMainTab
} from '@/types/inventory/items';
import type { Pokemon } from '@/types/pokemon/pokemon';

function findInventoryKey(gameStore: ReturnType<typeof useGameStore>, id: ItemId): ItemId | null {
  // domain-ok: Open dynamic text or non-domain string payload
  if (!id) return null;
  const inv = gameStore.state.inventory || {};
  if (isItemId(id) && inv[id] !== undefined) return id;
  return null;
}

export function clonePokemonForSimulation(pokemon: Pokemon): Pokemon {
  return {
    ...pokemon,
    ivs: { ...pokemon.ivs },
    evs: pokemon.evs ? { ...pokemon.evs } : undefined,
    moves: pokemon.moves ? pokemon.moves.map((m) => (m ? { ...m } : null)) : [],
    volatileCounters: pokemon.volatileCounters ? { ...pokemon.volatileCounters } : undefined
  };
}

export function isItemUsableOn(itemId: ItemId, pokemon: Pokemon): boolean {
  if (!pokemon) return false;

  if (isGlobalItem(itemId)) return false;

  let item;
  try {
    item = getItemById(itemId);
  } catch {
    return false;
  }

  if (pokemon.inDaycare) {
    if (!item) return false;
    if (item.id === 'vigorrestorer' || item.id === 'vigorcandy') {
      return canRestorePokemonVigor(pokemon);
    }
    return item.cat === 'breeding_held' && isEquippableHeldItem(item);
  }

  if (item && isEquippableHeldItem(item)) return true;

  const p = clonePokemonForSimulation(pokemon);

  const effectFn = ITEM_EFFECTS[itemId];
  if (effectFn) {
    const res = effectFn(p);
    return res && res.success;
  }

  const dynamicRes = getDynamicItemEffect(itemId, p);
  return Boolean(dynamicRes && dynamicRes.success);
}

export function consumeItem(gameStore: ReturnType<typeof useGameStore>, itemId: ItemId): void {
  const inv = gameStore.state.inventory;
  if (!inv) return;
  const actualKey = findInventoryKey(gameStore, itemId);
  if (actualKey && inv[actualKey]) {
    inv[actualKey]--;
    if (inv[actualKey] <= 0) {
      delete inv[actualKey];
    }
    gameStore.state.inventory = { ...inv };
  }
}
export interface ItemTierQuery {
  cat?: ItemCategory;
  sprite?: string;
  craftingTier?: number;
}

export function getItemTier(item: ItemTierQuery): number {
  if (item.craftingTier !== undefined) return item.craftingTier;
  const cat = item.cat || 'otros';
  if (cat === 'raw_material' || item.sprite?.includes('crafting/tier0/')) return 0;
  if (cat === 'refined_material' || item.sprite?.includes('crafting/tier1/')) return 1;
  if (cat === 'component' || item.sprite?.includes('crafting/tier2/')) return 2;
  return 3;
}

const AUTO_SORT_CATEGORY_VALUES = [
  'potions',
  'pokeballs',
  'stones',
  'combat_held',
  'breeding_held',
  'tools',
  'tms'
] as const;
const AUTO_SORT_CATEGORIES: ReadonlySet<string> = new Set<string>(AUTO_SORT_CATEGORY_VALUES);

const USABLE_OUTSIDE_COMBAT_CAT_VALUES = ['potions', 'stones', 'tools'] as const;
const USABLE_OUTSIDE_COMBAT_CATS: ReadonlySet<string> = new Set<string>(
  USABLE_OUTSIDE_COMBAT_CAT_VALUES
);

export function isItemProduct(item: ItemData): boolean {
  if (getItemTier(item) === 3) return true;

  const cat = item.cat;
  const id = item.id;

  if (id) {
    if (id.endsWith('fossil') || id.includes('fossilized') || id === 'oldamber') {
      return true;
    }
  }

  if (cat && AUTO_SORT_CATEGORIES.has(cat)) {
    return true;
  }

  if (id && ITEM_EFFECTS[id]) return true;
  if (id?.startsWith('tm')) return true;

  return false;
}

export function getAdjustedProductCategory(
  item: Pick<ItemData, 'cat' | 'id' | 'name'>
): ItemCategory {
  const cat = item.cat;
  const id = item.id;

  if (id) {
    if (id.endsWith('fossil') || id.includes('fossilized') || id === 'oldamber') {
      return 'breeding_held';
    }
  }

  if (!['raw_material', 'refined_material', 'component'].includes(cat)) {
    return cat;
  }

  const nameLower = item.name.toLowerCase(); // text-ok: UI text display localization string

  if (id.includes('stone') || nameLower.includes('piedra')) {
    return 'stones';
  }

  if (
    id.includes('root') ||
    id.includes('revive') ||
    nameLower.includes('pocion') ||
    nameLower.includes('revivir')
  ) {
    // spanish-ok: UI Spanish text localization label
    return 'potions';
  }

  return 'otros';
}

export interface Item extends ItemData {
  qty: number;
}

export function mapInventoryToItems(
  inventory: Inventory,
  isBattleActive: boolean,
  mainTab: BagMainTab
): Item[] {
  let items: Item[] = Object.entries(inventory)
    .filter((entry): entry is [string, number] => entry[1] !== undefined && entry[1] > 0)
    .map(([id, qty]) => {
      const item = getItemById(requireItemId(id));
      const builtItem: Item = { ...item, qty, name: item.name };
      return builtItem;
    });

  if (isBattleActive) {
    items = items.filter((item) => {
      const dbItem = getItemById(item.id);
      return !(dbItem && dbItem.nonCombat);
    });
  }

  // Filter by main tab
  if (mainTab === 'materiales') {
    items = items
      .filter((item) => getItemTier(item) < 3)
      .map((item) => {
        const tier = getItemTier(item);
        let cat: ItemCategory = item.cat;
        if (tier === 0) cat = 'raw_material';
        else if (tier === 1) cat = 'refined_material';
        else if (tier === 2) cat = 'component';
        return { ...item, cat };
      });
  } else {
    // Tab is productos
    items = items
      .filter((item) => getItemTier(item) === 3 || isItemProduct(item))
      .map((item) => ({
        ...item,
        cat: getAdjustedProductCategory(item)
      }));
  }

  return items;
}

const VALUABLE_ITEM_IDS = [
  'nugget',
  'pearl',
  'bigpearl',
  'stardust',
  'starpiece'
] as const satisfies readonly ItemId[];
type ValuableItemId = (typeof VALUABLE_ITEM_IDS)[number];
const VALUABLE_ITEM_IDS_SET: ReadonlySet<string> = new Set(VALUABLE_ITEM_IDS);

function isValuableItemId(value: ItemId): value is ValuableItemId {
  return VALUABLE_ITEM_IDS_SET.has(value);
}

export function isItemUsableOutsideCombat(
  item: Pick<ItemData, 'id' | 'cat' | 'kind'> | null | undefined
): boolean {
  if (!item) return false;
  const cat = item.cat;
  const id = item.id;
  const kind = item.kind;

  if (isValuableItemId(id)) return false;
  if (isHmItemId(id)) return true;
  if (isProtectedKeyItem(id)) return false;
  if (isDaycareBerryId(id)) return false;
  if (cat === 'pokeballs') return false;
  if (id && id.startsWith('tm')) return true;
  if (kind === 'usable') return true;

  if ((cat && USABLE_OUTSIDE_COMBAT_CATS.has(cat)) || isEquippableHeldItem(item)) {
    return true;
  }

  return false;
}
