import type { DisplayText } from '@francogp/auditor';

import { isNatureId, type NatureId } from '@/data/battle/natures';
import { getItemName, isItemId, type ItemId } from '@/data/inventory/items';
import { requirePokemonSpeciesId, type PokemonSpeciesId } from '@/data/pokemon/pokedex';
import {
  DEFAULT_POKEMON_BOX_COUNT,
  POKEMON_BOX_SLOT_CAPACITY,
  MAX_POKEMON_TEAM_SIZE
} from '@/logic/constants/gameplay.ts';
import { makePokemon, recalcPokemonStats } from '@/logic/pokemon/pokemonFactory';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { incrementRecordKey } from '@/logic/utils/mapUtils';
import type { useGameStore } from '@/stores/game.ts';
import type { useUIStore } from '@/stores/ui.ts';
import { POKEMON_STAT_KEYS, type Pokemon, type PokemonIVs } from '@/types/pokemon/pokemon';
import type { PendingAward } from '@/types/system/stores.ts';

export type EventPrizeGameStore = ReturnType<typeof useGameStore>;
export type EventPrizeUIStore = ReturnType<typeof useUIStore>;

export function getAvailablePokemonStorageSlots(gameStore: EventPrizeGameStore): number {
  const teamOccupied = gameStore.state?.team
    ? gameStore.state.team.filter((p) => p !== null && p !== undefined).length
    : 0;
  const boxCount = gameStore.state?.boxCount || DEFAULT_POKEMON_BOX_COUNT;
  const boxCapacity = boxCount * POKEMON_BOX_SLOT_CAPACITY;
  const boxOccupied = gameStore.state?.box
    ? gameStore.state.box.filter((p) => p !== null && p !== undefined).length
    : 0;
  const totalCapacity = MAX_POKEMON_TEAM_SIZE + boxCapacity;
  const totalOccupied = teamOccupied + boxOccupied;
  return Math.max(0, totalCapacity - totalOccupied);
}

export function countIncomingPokemonFromPrize(rawPrize: unknown): number {
  if (!rawPrize) return 0;
  let prize: Record<string, unknown> | null = null; // open-record: Generic key-value data dictionary container
  if (typeof rawPrize === 'string') {
    try {
      prize = JSON.parse(rawPrize) as Record<string, unknown>; // open-record: Generic key-value data dictionary container
    } catch {
      return 0;
    }
  } else if (rawPrize && typeof rawPrize === 'object') {
    prize = rawPrize as Record<string, unknown>; // open-record: Generic key-value data dictionary container
  }

  if (!prize) return 0;
  if (prize.type === 'pokemon' || prize.species) {
    return 1;
  }
  if (Array.isArray(prize.pokemonList)) {
    return prize.pokemonList.length;
  }
  if (Array.isArray(prize.pokemons)) {
    return prize.pokemons.length;
  }
  return 0;
}

export interface StorageCapacityCheckResult {
  ok: boolean;
  required: number;
  available: number;
  errorMsg?: string;
}

export function validateStorageCapacityForAwards(
  gameStore: EventPrizeGameStore,
  awards: PendingAward[]
): StorageCapacityCheckResult {
  let totalRequired = 0;
  for (const award of awards) {
    if (award.received_at !== null) continue;
    totalRequired += countIncomingPokemonFromPrize(award.prize);
  }

  const available = getAvailablePokemonStorageSlots(gameStore);
  if (totalRequired > available) {
    const errorMsg =
      totalRequired === 1
        ? 'No tienes suficiente espacio en tu equipo o cajas para recibir al Pokémon de recompensa. ¡Libera espacio o compra más cajas antes de reclamar!'
        : `Espacio insuficiente: estas recompensas otorgan ${totalRequired} Pokémon, pero solo tienes espacio para ${available}. Libera espacio en tus cajas antes de reclamar.`;
    return { ok: false, required: totalRequired, available, errorMsg };
  }

  return { ok: true, required: totalRequired, available };
}

export function grantMoneyAward(
  gameStore: EventPrizeGameStore,
  uiStore: EventPrizeUIStore,
  prize: Record<string, unknown>,
  silent = false
): number {
  if (prize.type === 'money' || typeof prize.money === 'number') {
    const amount = Number(prize.amount || prize.money || 0);
    if (amount > 0) {
      gameStore.state.money = (gameStore.state.money || 0) + amount;
      if (!silent) uiStore.notify(`¡Ganaste ₽${amount.toLocaleString()}!`, '💰');
      return 1;
    }
  }
  return 0;
}

export function grantBattleCoinsAward(
  gameStore: EventPrizeGameStore,
  uiStore: EventPrizeUIStore,
  prize: Record<string, unknown>,
  silent = false
): number {
  if (prize.type === 'bc' || typeof prize.battleCoins === 'number') {
    const amount = Number(prize.amount || prize.battleCoins || 0);
    if (amount > 0) {
      gameStore.state.battleCoins = (gameStore.state.battleCoins || 0) + amount;
      if (!silent) uiStore.notify(`¡Ganaste ${amount.toLocaleString()} Battle Coins!`, '🪙');
      return 1;
    }
  }
  return 0;
}

function grantSingleItem(
  gameStore: EventPrizeGameStore,
  uiStore: EventPrizeUIStore,
  itemId: ItemId,
  qty: number,
  silent: boolean
): void {
  if (!gameStore.state.inventory) {
    gameStore.state.inventory = {};
  }
  incrementRecordKey(gameStore.state.inventory, itemId, qty);
  const itemName = getItemName(itemId) || itemId;
  if (!silent) {
    uiStore.notify(`¡Obtuviste ${itemName}${qty > 1 ? ` x${qty}` : ''}!`, '🎒');
  }
}

function grantSingleItemEntry(
  gameStore: EventPrizeGameStore,
  uiStore: EventPrizeUIStore,
  prize: Record<string, unknown>,
  silent: boolean
): number {
  const rawItem =
    prize.type === 'item' && prize.item
      ? prize.item
      : typeof prize.item === 'string'
        ? prize.item
        : null;
  if (!rawItem || !isItemId(rawItem)) return 0;
  const qty = Number(prize.qty || 1);
  grantSingleItem(gameStore, uiStore, rawItem, qty, silent);
  return 1;
}

function grantMultipleItemsEntry(
  gameStore: EventPrizeGameStore,
  uiStore: EventPrizeUIStore,
  prize: Record<string, unknown>,
  silent: boolean
): number {
  if (!prize.items || typeof prize.items !== 'object') return 0;
  let count = 0;
  for (const [key, qty] of Object.entries(prize.items as Record<DisplayText, number>)) {
    // open-record: Generic key-value data dictionary container
    if (isItemId(key) && qty && qty > 0) {
      grantSingleItem(gameStore, uiStore, key, qty, silent);
      count++;
    }
  }
  return count;
}

export function grantItemsAward(
  gameStore: EventPrizeGameStore,
  uiStore: EventPrizeUIStore,
  prize: Record<string, unknown>,
  silent = false
): number {
  return (
    grantSingleItemEntry(gameStore, uiStore, prize, silent) +
    grantMultipleItemsEntry(gameStore, uiStore, prize, silent)
  );
}

function applyCustomIvs(poke: Pokemon, rawIvs: Partial<PokemonIVs> | null): void {
  if (!rawIvs) return;
  for (const s of POKEMON_STAT_KEYS) {
    if (typeof rawIvs[s] === 'number') {
      poke.ivs[s] = rawIvs[s];
    }
  }
  recalcPokemonStats(poke);
}

function parsePokemonPrizeOptions(prize: Record<string, unknown>): {
  speciesId: PokemonSpeciesId;
  level: number;
  isShiny: boolean;
  nature: NatureId | undefined;
  rawIvs: Record<DisplayText, number> | null;
  ivFloor: number;
} | null {
  const rawSpecies = typeof prize.species === 'string' ? prize.species : '';
  if (!rawSpecies || !pokemonDataProvider.getPokemonData(rawSpecies)) return null;
  const speciesId = requirePokemonSpeciesId(rawSpecies);
  const level = Number(prize.level || 5);
  const isShiny = Boolean(prize.shiny);
  const nature =
    typeof prize.nature === 'string' && isNatureId(prize.nature) ? prize.nature : undefined;
  const rawIvs =
    prize.ivs && typeof prize.ivs === 'object' ? (prize.ivs as Record<DisplayText, number>) : null; // open-record: Generic key-value data dictionary container
  const ivFloor = rawIvs
    ? Math.min(...Object.values(rawIvs).filter((v: number) => typeof v === 'number'))
    : 0;
  return {
    speciesId,
    level,
    isShiny,
    nature,
    rawIvs,
    ivFloor: Number.isFinite(ivFloor) ? ivFloor : 0
  };
}

function grantSinglePokemonFromRecord(
  gameStore: EventPrizeGameStore,
  uiStore: EventPrizeUIStore,
  record: Record<string, unknown>,
  silent: boolean
): number {
  const opts = parsePokemonPrizeOptions(record);
  if (!opts) return 0;

  const createdPoke = makePokemon(opts.speciesId, opts.level, {
    isShiny: opts.isShiny,
    nature: opts.nature,
    ivFloor: opts.ivFloor,
    obtainedMethod: 'reward'
  });

  if (!createdPoke) return 0;

  applyCustomIvs(createdPoke, opts.rawIvs);
  gameStore.addPokemon(createdPoke, { notify: false });
  if (!silent)
    uiStore.notify(`¡Obtuviste a ${createdPoke.name}${opts.isShiny ? ' ✨' : ''}!`, '🎁');
  return 1;
}

export function grantPokemonAward(
  gameStore: EventPrizeGameStore,
  uiStore: EventPrizeUIStore,
  prize: Record<string, unknown>,
  silent = false
): number {
  const list = Array.isArray(prize.pokemonList)
    ? prize.pokemonList
    : Array.isArray(prize.pokemons)
      ? prize.pokemons
      : null;

  if (list) {
    let total = 0;
    for (const entry of list) {
      if (entry && typeof entry === 'object') {
        total += grantSinglePokemonFromRecord(
          gameStore,
          uiStore,
          entry as Record<string, unknown>,
          silent
        );
      }
    }
    return total;
  }

  if (prize.type !== 'pokemon' && !prize.species) return 0;
  return grantSinglePokemonFromRecord(gameStore, uiStore, prize, silent);
}
