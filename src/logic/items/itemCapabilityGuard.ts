import { ITEMS_BY_ID, type ItemId } from '@/data/inventory/items';
import { DAYCARE_BERRY_IDS, POWER_ITEM_IDS } from '@/logic/breeding/breedingData';
import { itemEffects } from '@/logic/items/itemEffects';

const CLONABLE_FOSSIL_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'helixfossil',
  'domefossil',
  'oldamber'
]);

const SELLABLE_TREASURE_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'nugget',
  'stardust',
  'starpiece',
  'pearl',
  'bigpearl',
  'rarebone',
  'bignugget'
]);

const ACTIVE_HYPER_TRAINING_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'bottlecap',
  'goldbottlecap'
]);

const ACTIVE_BREEDING_ITEM_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'everstone',
  'destinyknot',
  ...POWER_ITEM_IDS,
  ...DAYCARE_BERRY_IDS
]);

const ACTIVE_MINIGAME_TOOL_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'pickaxe',
  'pickaxesilver',
  'pickaxegold',
  'brush',
  'brushgood',
  'brushsuper'
]);

const ACTIVE_SPECIAL_POKEBALL_IDS: ReadonlySet<ItemId> = new Set<ItemId>([
  'pokeball',
  'greatball',
  'ultraball',
  'masterball',
  'premierball',
  'netball',
  'duskball',
  'timerball',
  'quickball',
  'diveball',
  'nestball',
  'repeatball',
  'fastball',
  'levelball',
  'heavyball',
  'loveball',
  'moonball',
  'lureball',
  'dreamball',
  'luxuryball',
  'healball',
  'friendball'
]);

const DISABLED_EVOLUTION_ITEMS: ReadonlySet<ItemId> = new Set<ItemId>([
  'dragonscale',
  'ovalstone',
  'dawnstone',
  'duskstone',
  'icestone',
  'shinystone',
  'whippeddream',
  'sachet',
  'deepseascale',
  'deepseatooth',
  'sunstone'
]);

const INERT_NON_CRAFT_ITEMS: ReadonlySet<ItemId> = new Set<ItemId>([
  'binoculars',
  'camera',
  'microscope',
  'scale',
  'bicycle',
  'pokedex'
]);

const DEFERRED_CRAFT_CATEGORY_IDS = [
  'raw_material',
  'refined_material',
  'component',
  'machinery'
] as const;

type DeferredCraftCategoryId = (typeof DEFERRED_CRAFT_CATEGORY_IDS)[number];

const DEFERRED_CRAFT_CATEGORIES: ReadonlySet<string> = new Set<DeferredCraftCategoryId>(
  DEFERRED_CRAFT_CATEGORY_IDS
);

export interface ItemCapabilityStatus {
  readonly active: boolean;
  readonly reason?: string;
}

/**
 * Deterministically validates whether an ItemId has real, active gameplay functionality today.
 */
export function isItemFunctionallyActive(itemId: ItemId): ItemCapabilityStatus {
  const item = ITEMS_BY_ID[itemId];
  if (!item) return { active: false, reason: 'Ítem inexistente en ITEMS_BY_ID' };

  if (INERT_NON_CRAFT_ITEMS.has(itemId)) {
    return { active: false, reason: 'Ítem inerte, retirado o pendiente de balanceo' };
  }

  if (DISABLED_EVOLUTION_ITEMS.has(itemId)) {
    return {
      active: false,
      reason: 'Ítem evolutivo cuya especie destino no está habilitada en ENABLED_POKEMON_IDS'
    };
  }

  if (CLONABLE_FOSSIL_IDS.has(itemId)) return { active: true };
  if (SELLABLE_TREASURE_IDS.has(itemId)) return { active: true };
  if (ACTIVE_BREEDING_ITEM_IDS.has(itemId)) return { active: true };
  if (ACTIVE_HYPER_TRAINING_IDS.has(itemId)) return { active: true };
  if (ACTIVE_MINIGAME_TOOL_IDS.has(itemId)) return { active: true };
  if (ACTIVE_SPECIAL_POKEBALL_IDS.has(itemId)) return { active: true };

  if (item.cat && DEFERRED_CRAFT_CATEGORIES.has(item.cat)) {
    return { active: false, reason: `Categoría de crafteo diferido (${item.cat})` };
  }

  if (itemId in itemEffects) return { active: true };
  if (item.cat === 'tms' || itemId.startsWith('tm') || itemId.startsWith('mt')) {
    return { active: true };
  }
  if (item.cat === 'combat_held') {
    return { active: true };
  }
  if (item.cat === 'pokeballs') {
    return { active: false, reason: 'Pokéball de modo aún no implementado' };
  }

  return { active: false, reason: `Sin efecto funcional registrado (${item.cat || 'sin cat'})` };
}
