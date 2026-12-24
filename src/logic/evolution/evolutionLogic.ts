import { requireAbilityId } from '@/data/battle/abilities';
import type { ItemId } from '@/data/inventory/items';
import {
  EVOLUTION_TABLE,
  STONE_EVOLUTIONS,
  TRADE_EVOLUTIONS,
  getLevelEvolution,
  getStoneEvolution,
  getTradeEvolution
} from '@/data/pokemon/evolutionData';
import { requirePokemonSpeciesId, type PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { isEnabledPokemonId } from '@/data/system/constants';
import { isReadyForFriendshipEvolution } from '@/logic/pokemon/friendshipLogic';
import { recalcPokemonStats } from '@/logic/pokemon/pokemonFactory';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import type { Pokemon, Move } from '@/types/pokemon/pokemon';
import type { PokemonData } from '@/types/system/database';

/**
 * Evolves a Pokémon's data.
 * @returns {Object} { pendingMoves, fromId, toId }
 */
export function evolvePokemonData(
  pokemon: Pokemon,
  toId: PokemonSpeciesId
): { pendingMoves: Move[]; fromId: PokemonSpeciesId; toId: PokemonSpeciesId } | null {
  const targetSpeciesId = requirePokemonSpeciesId(toId);
  const toData: PokemonData | null = pokemonDataProvider.getPokemonData(targetSpeciesId);
  if (!toData) return null;

  const fromId = pokemon.id;
  const oldMaxHp = pokemon.maxHp;

  // Update species
  pokemon.id = targetSpeciesId;
  pokemon.name = toData.name;
  pokemon.type = toData.type;
  pokemon.type2 = toData.type2;
  pokemon.isFloating = toData.isFloating;

  // Update ability if incompatible
  const abilityList = pokemonDataProvider.getSpeciesAbilities(targetSpeciesId);
  if (!pokemon.ability || !abilityList.includes(pokemon.ability)) {
    const ability = abilityList[Math.floor(Math.random() * abilityList.length)];
    if (!ability) {
      throw new Error(`[evolutionLogic] Missing abilities for evolved species: ${targetSpeciesId}`);
    }
    pokemon.ability = requireAbilityId(ability);
  }

  // Recalculate stats
  recalcPokemonStats(pokemon);
  // Heal proportionally
  pokemon.hp = Math.min(pokemon.hp + (pokemon.maxHp - oldMaxHp), pokemon.maxHp);

  // Pending moves from the new learnset for current level
  const pendingMoves: Move[] = [];
  if (toData.learnset) {
    toData.learnset
      .filter((m) => m.lv === pokemon.level)
      .forEach((m) => {
        if (!pokemon.moves.some((em) => em && em.id === m.id)) {
          pendingMoves.push({ id: m.id, name: m.name, pp: m.pp, maxPP: m.pp });
        }
      });
  }

  return { pendingMoves, fromId, toId: targetSpeciesId };
}

const TYROGUE_EVO_MIN_LEVEL = 20;
const WILD_STONE_EVO_MIN_LEVEL = 36;
const WILD_TRADE_EVO_MIN_LEVEL = 36;

export const FRIENDSHIP_EVOLUTION_MAP: Readonly<
  Partial<Record<PokemonSpeciesId, PokemonSpeciesId>>
> = Object.freeze({
  golbat: 'crobat',
  chansey: 'blissey',
  pichu: 'pikachu',
  cleffa: 'clefairy',
  igglybuff: 'jigglypuff',
  togepi: 'togetic',
  buneary: 'lopunny',
  riolu: 'lucario',
  budew: 'roselia',
  chingling: 'chimecho',
  woobat: 'swoobat',
  swadloon: 'leavanny',
  typenull: 'silvally',
  snom: 'frosmoth',
  meowthalola: 'persianalola',
  munchlax: 'snorlax',
  azurill: 'marill',
  eevee: 'sylveon'
});

/**
 * Checks whether a Pokémon can evolve via level-up or friendship.
 */
export function checkLevelUpEvolution(pokemon: Pokemon): PokemonSpeciesId | null {
  // Tyrogue special case
  if (pokemon.id === 'tyrogue' && pokemon.level >= TYROGUE_EVO_MIN_LEVEL) {
    const toId =
      pokemon.atk > pokemon.def
        ? 'hitmonlee'
        : pokemon.def > pokemon.atk
          ? 'hitmonchan'
          : 'hitmontop';
    return isEnabledPokemonId(toId) ? requirePokemonSpeciesId(toId) : null;
  }

  // Friendship evolution check
  const friendshipTarget = FRIENDSHIP_EVOLUTION_MAP[pokemon.id];
  if (friendshipTarget) {
    if (isEnabledPokemonId(friendshipTarget) && isReadyForFriendshipEvolution(pokemon)) {
      if (pokemonDataProvider.getPokemonData(friendshipTarget, true)) {
        return requirePokemonSpeciesId(friendshipTarget);
      }
    }
    return null;
  }

  const evo = getLevelEvolution(pokemon.id);
  if (!evo || pokemon.level < evo.level) return null;
  if (evo.to === pokemon.id) return null;
  if (!isEnabledPokemonId(evo.to)) return null;

  if (!pokemonDataProvider.getPokemonData(evo.to, true)) return null;
  return evo.to;
}

/**
 * Checks whether a Pokémon can evolve via trade.
 */
export function checkTradeEvolution(pokemon: Pokemon): PokemonSpeciesId | null {
  const toId = getTradeEvolution(pokemon.id);
  if (!toId || !isEnabledPokemonId(toId) || !pokemonDataProvider.getPokemonData(toId)) return null;
  return toId;
}

function buildPreEvoMap(): Partial<Record<PokemonSpeciesId, PokemonSpeciesId>> {
  const preEvo: Partial<Record<PokemonSpeciesId, PokemonSpeciesId>> = {};
  for (const [from, data] of Object.entries(EVOLUTION_TABLE)) {
    if (!data) continue;
    const targets = Array.isArray(data) ? data : [data];
    for (const target of targets) {
      if (target && target.to) {
        preEvo[requirePokemonSpeciesId(target.to)] = requirePokemonSpeciesId(from);
      }
    }
  }
  for (const [from, data] of Object.entries(STONE_EVOLUTIONS)) {
    const to = requirePokemonSpeciesId(data.to);
    const baseFrom = from.startsWith('eevee_') ? 'eevee' : from.split('_')[0] || from;
    if (!preEvo[to]) preEvo[to] = requirePokemonSpeciesId(baseFrom);
  }
  for (const [from, to] of Object.entries(TRADE_EVOLUTIONS)) {
    const targetSpeciesId = requirePokemonSpeciesId(to);
    if (!preEvo[targetSpeciesId]) preEvo[targetSpeciesId] = requirePokemonSpeciesId(from);
  }
  return preEvo;
}

const PRE_EVO_MAP: Partial<Record<PokemonSpeciesId, PokemonSpeciesId>> = buildPreEvoMap();

function backtrackToBaseSpecies(id: string): PokemonSpeciesId {
  let current = requirePokemonSpeciesId(id);
  while (PRE_EVO_MAP[current]) {
    current = PRE_EVO_MAP[current] || current;
  }
  return current;
}

const EEVEE_EVOLUTIONS = [
  'vaporeon',
  'jolteon',
  'flareon'
] as const satisfies readonly PokemonSpeciesId[];

function tryLevelEvolution(evolved: PokemonSpeciesId, level: number): PokemonSpeciesId | null {
  const levelEvo = getLevelEvolution(evolved);
  if (levelEvo && level >= levelEvo.level && isEnabledPokemonId(levelEvo.to)) {
    return levelEvo.to;
  }
  return null;
}

function tryStoneEvolution(evolved: PokemonSpeciesId, level: number): PokemonSpeciesId | null {
  if (level < WILD_STONE_EVO_MIN_LEVEL || Math.random() >= 0.5) return null;

  if (evolved === 'eevee') {
    return EEVEE_EVOLUTIONS[Math.floor(Math.random() * EEVEE_EVOLUTIONS.length)] || evolved;
  }

  const stoneEvo = getStoneEvolution(evolved);
  if (stoneEvo && isEnabledPokemonId(stoneEvo.to)) {
    return stoneEvo.to;
  }
  return null;
}

function tryTradeEvolution(evolved: PokemonSpeciesId, level: number): PokemonSpeciesId | null {
  if (level < WILD_TRADE_EVO_MIN_LEVEL || Math.random() >= 0.5) return null;

  const tradeEvo = getTradeEvolution(evolved);
  if (tradeEvo && isEnabledPokemonId(tradeEvo)) {
    return tradeEvo;
  }
  return null;
}

function advanceWildEvolution(evolved: PokemonSpeciesId, level: number): PokemonSpeciesId | null {
  const levelNext = tryLevelEvolution(evolved, level);
  if (levelNext) return levelNext;

  const stoneNext = tryStoneEvolution(evolved, level);
  if (stoneNext) return stoneNext;

  return tryTradeEvolution(evolved, level);
}

/**
 * Gets the ideal evolved form for a given level (backtracking to base form).
 */
export function getEvolvedForm(id: string, level: number): PokemonSpeciesId {
  let evolved = backtrackToBaseSpecies(id);
  let canEvolve = true;
  while (canEvolve) {
    const next = advanceWildEvolution(evolved, level);
    if (next) {
      evolved = next;
    } else {
      canEvolve = false;
    }
  }
  return evolved;
}

function getMinEvolutionLevel(preEvo: PokemonSpeciesId, target: PokemonSpeciesId): number | null {
  const levelEvo = getLevelEvolution(preEvo);
  if (levelEvo && levelEvo.to === target) {
    return levelEvo.level;
  }

  for (const evo of Object.values(STONE_EVOLUTIONS)) {
    if (evo.to === target) {
      return WILD_STONE_EVO_MIN_LEVEL;
    }
  }

  if (getTradeEvolution(preEvo) === target) {
    return WILD_TRADE_EVO_MIN_LEVEL;
  }

  return null;
}

/**
 * Devolves a species to its highest pre-evolution legal for the given level.
 * Deterministic and never evolves upward or uses RNG.
 */
export function devolveForLevel(id: PokemonSpeciesId, level: number): PokemonSpeciesId {
  let current = requirePokemonSpeciesId(id);
  const visited = new Set<PokemonSpeciesId>(); // runtime-set: Cycle guard for evolution graph

  while (!visited.has(current)) {
    visited.add(current);
    const preEvo = PRE_EVO_MAP[current];
    if (!preEvo || !isEnabledPokemonId(preEvo)) break;

    const minLevel = getMinEvolutionLevel(preEvo, current);
    if (minLevel === null || level >= minLevel) break;

    current = preEvo;
  }

  return current;
}

/**
 * Checks whether a Pokémon can evolve using a specific evolutionary stone.
 * @param stoneId - Official Showdown item ID (e.g. 'waterstone', 'thunderstone')
 */
export function checkStoneEvolution(pokemon: Pokemon, stoneId: ItemId): PokemonSpeciesId | null {
  if (pokemon.id === 'eevee') {
    if (stoneId === 'waterstone') return requirePokemonSpeciesId('vaporeon');
    if (stoneId === 'thunderstone') return requirePokemonSpeciesId('jolteon');
    if (stoneId === 'firestone') return requirePokemonSpeciesId('flareon');
    return null;
  }

  if (stoneId === 'linkcable') {
    return getTradeEvolution(pokemon.id);
  }

  const evo = getStoneEvolution(pokemon.id);
  if (!evo) return null;

  return evo.stone === stoneId ? evo.to : null;
}
