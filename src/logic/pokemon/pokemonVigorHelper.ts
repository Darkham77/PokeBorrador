/**
 * src/logic/pokemon/pokemonVigorHelper.ts
 *
 * Pokémon vigor initialization and accessor helpers.
 */

import {
  isLegendaryPokemonSpeciesId,
  isFossilPokemonSpeciesId,
  type PokemonSpeciesId
} from '@/data/pokemon/pokedex';
import {
  BRED_INITIAL_VIGOR,
  MAX_POKEMON_VIGOR,
  WILD_INITIAL_VIGOR
} from '@/logic/constants/gameplay.ts';
import { toID } from '@/logic/utils/strings.ts';
import type { Pokemon, ObtainedMethod } from '@/types/pokemon/pokemon';

/** Default maximum vigor value for standard non-legendary Pokémon. */
export const DEFAULT_MAX_VIGOR = MAX_POKEMON_VIGOR;

function isLegendaryOrFossil(pokemonId: PokemonSpeciesId): boolean {
  if (!pokemonId) return false;
  const cleanId = toID(pokemonId);
  return isLegendaryPokemonSpeciesId(cleanId) || isFossilPokemonSpeciesId(cleanId);
}

/**
 * Canonical SSoT for initializing Pokemon vigor and maxVigor.
 * Non-legendary/non-fossil wild Pokémon roll 1d4+2 (3 to 6).
 * Player-bred eggs roll 1d3 (1 to 3) with starting vigor at half maxVigor.
 * Legendary and Fossil Pokémon have 0/0 vigor.
 */
export function initializePokemonVigor(
  p: Pokemon,
  obtainedMethod: ObtainedMethod = 'wild',
  isNpcEgg = false
): void {
  if (!p) return;
  if (isLegendaryOrFossil(p.id)) {
    p.maxVigor = 0;
    p.vigor = 0;
    return;
  }
  if (typeof p.maxVigor !== 'number' || isNaN(p.maxVigor) || p.maxVigor <= 0) {
    if (obtainedMethod === 'egg' && !isNpcEgg) {
      p.maxVigor = BRED_INITIAL_VIGOR;
      p.vigor = BRED_INITIAL_VIGOR;
    } else {
      p.maxVigor = WILD_INITIAL_VIGOR;
      p.vigor = WILD_INITIAL_VIGOR;
    }
  }
}

export function getVigor(p: Pokemon | null | undefined): number {
  if (!p) return 0;
  if (isLegendaryOrFossil(p.id)) return 0;
  return p.vigor !== undefined ? p.vigor : DEFAULT_MAX_VIGOR;
}

export function getMaxVigor(p: Pokemon | null | undefined): number {
  if (!p) return 0;
  if (isLegendaryOrFossil(p.id)) return 0;
  return p.maxVigor !== undefined ? p.maxVigor : DEFAULT_MAX_VIGOR;
}

export function canRestorePokemonVigor(p: Pokemon | null | undefined): boolean {
  if (!p || p.isAncestral) return false;
  const maxVig = getMaxVigor(p);
  return maxVig > 0 && getVigor(p) < maxVig;
}
