import { MAX_POKEMON_LEVEL } from '@/data/system/constants';
import { isDaycareBerryId } from '@/logic/breeding/breedingData.ts';
import {
  EV_BERRIES,
  VITAMINS,
  FEATHERS,
  MOCHIS,
  canUseVitamin,
  canUseEvBerry,
  calculateTotalEvs
} from '@/logic/pokemon/evMath.ts';
import { canRestorePokemonVigor } from '@/logic/pokemon/pokemonVigorHelper.ts';
import type { Item as ItemData } from '@/types/inventory/items';
import type { Pokemon } from '@/types/pokemon/pokemon';

import { getItemById, requireItemId, type ItemId } from '../../../data/inventory/items.ts';
import { handleStone } from '../itemEffectHandlers.ts';
import { canHeal, canClearStatus, canRevive, canFullRestore, canRestorePP } from '../itemMath.ts';
import { isHmItemId } from './hmItems.ts';
import { getDynamicItemEffect } from './itemEffectsHelpers.ts';

const EVOLUTION_STONES = [
  'firestone',
  'thunderstone',
  'waterstone',
  'leafstone',
  'moonstone',
  'sunstone',
  'dawnstone',
  'duskstone',
  'icestone',
  'shinystone',
  'ovalstone',
  'linkcable',
  'whippeddream',
  'sachet',
  'deepseascale',
  'deepseatooth'
] as const satisfies readonly ItemId[];
const EVOLUTION_STONES_SET: ReadonlySet<string> = new Set(EVOLUTION_STONES); // runtime-set: Fast O(1) membership lookup set

const STATIC_TARGET_VALIDATORS: Partial<Record<ItemId, (p: Pokemon) => boolean>> = {
  potion: canHeal,
  superpotion: canHeal,
  hyperpotion: canHeal,
  maxpotion: canHeal,
  sodapop: canHeal,
  freshwater: canHeal,
  lemonade: canHeal,

  revive: canRevive,
  revivemax: canRevive,

  antidote: (p) => canClearStatus(p, 'poison'),
  burnheal: (p) => canClearStatus(p, 'brn'),
  paralyzeheal: (p) => canClearStatus(p, 'par'),
  awakening: (p) => canClearStatus(p, 'slp'),
  iceheal: (p) => canClearStatus(p, 'frz'),
  fullheal: (p) => canClearStatus(p, 'any'),

  fullrestore: canFullRestore,

  ether: canRestorePP,
  elixir: canRestorePP,
  elixirmax: canRestorePP,

  rarecandy: (p) => p.level < MAX_POKEMON_LEVEL,
  vigorcandy: canRestorePokemonVigor,
  vigorrestorer: canRestorePokemonVigor,

  freshstartmochi: (p) => calculateTotalEvs(p.evs) > 0,

  moverelearner: () => true,
  naturepatch: () => true,
  abilitypill: () => true,
  ppup: () => true,
  ppmax: () => true
};

function verifyItemExists(resolvedId: ItemId, isTM: boolean, rawInput: string): boolean {
  if (isTM) return true;
  try {
    getItemById(resolvedId);
    return true;
  } catch {
    throw new Error(`[ItemEffects] Intento de validar un objeto inexistente: ${rawInput}`);
  }
}

function validateEvTarget(resolvedId: ItemId, pokemon: Pokemon): boolean | null {
  const berryStatKey = EV_BERRIES[resolvedId];
  if (berryStatKey) {
    return canUseEvBerry(pokemon.evs, berryStatKey, pokemon.friendship);
  }
  const vitaminStatKey = VITAMINS[resolvedId];
  if (vitaminStatKey) {
    return canUseVitamin(pokemon.evs, vitaminStatKey);
  }
  const featherStatKey = FEATHERS[resolvedId];
  if (featherStatKey) {
    return canUseVitamin(pokemon.evs, featherStatKey);
  }
  const mochiStatKey = MOCHIS[resolvedId];
  if (mochiStatKey) {
    return canUseVitamin(pokemon.evs, mochiStatKey);
  }
  return null;
}

function validateEvolutionTarget(resolvedId: ItemId, pokemon: Pokemon): boolean | null {
  if (EVOLUTION_STONES_SET.has(resolvedId)) {
    return handleStone(pokemon, resolvedId).success;
  }
  return null;
}

interface TmOrHeldTargetFlags {
  isTM: boolean;
  itemExists: boolean;
}

export function isEquippableHeldItem(item: Pick<ItemData, 'cat' | 'id'>): boolean {
  return (
    item.cat === 'combat_held' ||
    (item.cat === 'breeding_held' && item.id !== 'vigorrestorer' && !isDaycareBerryId(item.id))
  );
}

function validateTmOrHeldTarget(
  resolvedId: ItemId,
  pokemon: Pokemon,
  { isTM, itemExists }: TmOrHeldTargetFlags
): boolean {
  if (isTM) {
    const dynamicRes = getDynamicItemEffect(resolvedId, pokemon);
    return !!(dynamicRes && dynamicRes.success);
  }
  if (itemExists) {
    const itemData = getItemById(resolvedId);
    if (itemData && isEquippableHeldItem(itemData)) {
      return true;
    }
  }
  return false;
}

export const isValidTarget = (itemId: ItemId | (string & {}), pokemon: Pokemon): boolean => {
  if (!pokemon) return false;
  const resolvedId = requireItemId(itemId);
  const isTmOrHm =
    resolvedId.startsWith('tm') || resolvedId.startsWith('mt') || isHmItemId(resolvedId);
  const itemExists = verifyItemExists(resolvedId, isTmOrHm, itemId);

  const staticValidator = STATIC_TARGET_VALIDATORS[resolvedId];
  if (staticValidator) return staticValidator(pokemon);

  const stoneResult = validateEvolutionTarget(resolvedId, pokemon);
  if (stoneResult !== null) return stoneResult;

  const evResult = validateEvTarget(resolvedId, pokemon);
  if (evResult !== null) return evResult;

  return validateTmOrHeldTarget(resolvedId, pokemon, { isTM: isTmOrHm, itemExists });
};
