/**
 * src/data/pokemon/evolutionData.ts
 *
 * Wrapper to export evolution tables loaded from JSON.
 */
import { isEnabledPokemonId } from '@/data/system/constants.ts';

import dbJson from './evolutionData.json' with { type: 'json' };
import { EVOLUTION_TABLE } from './evolutionDataWrapper.ts';
import { isPokemonSpeciesId, requirePokemonSpeciesId, type PokemonSpeciesId } from './pokedex.ts';

export { EVOLUTION_TABLE };
export type LevelEvolutionSpeciesId = keyof typeof EVOLUTION_TABLE;

export const STONE_EVOLUTIONS = dbJson.STONE_EVOLUTIONS;
export type StoneEvolutionKey = keyof typeof STONE_EVOLUTIONS;

export const TRADE_EVOLUTIONS = dbJson.TRADE_EVOLUTIONS;
export type TradeEvolutionSpeciesId = keyof typeof TRADE_EVOLUTIONS;
export type EvolutionTriggerType = 'level' | 'stone' | 'trade';
function isLevelEvolutionSpeciesId(id: string): id is LevelEvolutionSpeciesId {
  return Object.hasOwn(EVOLUTION_TABLE, id);
}

export function isStoneEvolutionKey(id: string): id is StoneEvolutionKey {
  return Object.hasOwn(STONE_EVOLUTIONS, id);
}

function isTradeEvolutionSpeciesId(id: string): id is TradeEvolutionSpeciesId {
  return Object.hasOwn(TRADE_EVOLUTIONS, id);
}

export function getLevelEvolution(id: string): { level: number; to: PokemonSpeciesId } | null {
  if (!isLevelEvolutionSpeciesId(id)) return null;
  const evolution = EVOLUTION_TABLE[id];
  if (
    !evolution ||
    Array.isArray(evolution) ||
    !('level' in evolution) ||
    typeof evolution.level !== 'number'
  ) {
    return null;
  }
  return {
    level: evolution.level,
    to: requirePokemonSpeciesId(evolution.to)
  };
}

export function getTradeEvolution(id: string): PokemonSpeciesId | null {
  // result-ok: Operation result wrapper payload
  if (!isTradeEvolutionSpeciesId(id)) return null;
  const target = requirePokemonSpeciesId(TRADE_EVOLUTIONS[id]);
  return isEnabledPokemonId(target) ? target : null;
}

/**
 * Looks up a stone evolution entry for a given species ID (and optional stone ID for split evolutions).
 */
export function getStoneEvolution(
  id: string,
  stoneId?: string
): { stone: string; to: PokemonSpeciesId } | null {
  if (isStoneEvolutionKey(id)) {
    const evolution = STONE_EVOLUTIONS[id];
    const target = requirePokemonSpeciesId(evolution.to);
    if (!isEnabledPokemonId(target)) return null;
    if (stoneId && evolution.stone !== stoneId) return null;
    return { stone: evolution.stone, to: target };
  }
  const prefix = `${id}_`;
  for (const [key, val] of Object.entries(STONE_EVOLUTIONS)) {
    if (!key.startsWith(prefix)) continue;
    if (stoneId && val.stone !== stoneId) continue;
    const target = requirePokemonSpeciesId(val.to);
    if (!isEnabledPokemonId(target)) continue;
    return { stone: val.stone, to: target };
  }
  return null;
}

function populateEvolutionTablePreEvolutions(
  map: Partial<Record<PokemonSpeciesId, PokemonSpeciesId>>
): void {
  for (const [from, evo] of Object.entries(EVOLUTION_TABLE)) {
    if (
      evo &&
      typeof evo === 'object' &&
      'to' in evo &&
      typeof (evo as { to: string }).to === 'string'
    ) {
      if (isPokemonSpeciesId(from) && isPokemonSpeciesId((evo as { to: string }).to)) {
        map[requirePokemonSpeciesId((evo as { to: string }).to)] = requirePokemonSpeciesId(from);
      }
    }
  }
}

function populateStoneEvolutionPreEvolutions(
  map: Partial<Record<PokemonSpeciesId, PokemonSpeciesId>>
): void {
  for (const [fromKey, evo] of Object.entries(STONE_EVOLUTIONS)) {
    if (
      evo &&
      typeof evo === 'object' &&
      'to' in evo &&
      typeof (evo as { to: string }).to === 'string'
    ) {
      const baseSpecies = fromKey.includes('_') ? (fromKey.split('_')[0] ?? fromKey) : fromKey;
      if (isPokemonSpeciesId(baseSpecies) && isPokemonSpeciesId((evo as { to: string }).to)) {
        map[requirePokemonSpeciesId((evo as { to: string }).to)] =
          requirePokemonSpeciesId(baseSpecies);
      }
    }
  }
}

function populateTradeEvolutionPreEvolutions(
  map: Partial<Record<PokemonSpeciesId, PokemonSpeciesId>>
): void {
  for (const [from, to] of Object.entries(TRADE_EVOLUTIONS)) {
    if (typeof to === 'string' && isPokemonSpeciesId(from) && isPokemonSpeciesId(to)) {
      map[requirePokemonSpeciesId(to)] = requirePokemonSpeciesId(from);
    }
  }
}

function buildPreEvolutionMap(): Partial<Record<PokemonSpeciesId, PokemonSpeciesId>> {
  const map: Partial<Record<PokemonSpeciesId, PokemonSpeciesId>> = {};
  populateEvolutionTablePreEvolutions(map);
  populateStoneEvolutionPreEvolutions(map);
  populateTradeEvolutionPreEvolutions(map);
  return map;
}

const PRE_EVOLUTION_MAP: Partial<Record<PokemonSpeciesId, PokemonSpeciesId>> =
  Object.freeze(buildPreEvolutionMap());

export function getPreEvolution(speciesId: PokemonSpeciesId): PokemonSpeciesId | null {
  // domain-ok: Open dynamic text or non-domain string payload
  return PRE_EVOLUTION_MAP[speciesId] ?? null;
}
