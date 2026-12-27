import { PLAYER_CLASSES, type PlayerClassId } from '@/data/player/playerClasses';
import {
  isBabyPokemonSpeciesId,
  isFossilPokemonSpeciesId,
  isLegendaryPokemonSpeciesId,
  isPokemonSpeciesId,
  requirePokemonSpeciesId,
  type PokemonSpeciesId
} from '@/data/pokemon/pokedex';
import { isEnabledPokemonId } from '@/data/system/constants';
import {
  BREEDING_COST_LOWEST_TIER,
  BREEDING_COST_MID_LOW_TIER,
  BREEDING_COST_MID_HIGH_TIER,
  BREEDING_COST_MAXIMUM_TIER,
  BREEDING_TIER_1_MAX_PERFECT_IVS,
  BREEDING_TIER_2_MAX_PERFECT_IVS,
  BREEDING_TIER_3_MAX_PERFECT_IVS,
  MAX_SINGLE_STAT_IV
} from '@/logic/constants/gameplay.ts';
import { isPokemonBusy } from '@/logic/constants/tags.ts';
import { getFirstEvolution } from '@/logic/pokemon/evolutionEngine';
import { normalizePokemonGender } from '@/logic/pokemon/pokemonGender.ts';
import { checkPokemonLegality } from '@/logic/pokemon/pokemonLegality.ts';
import { getMaxVigor, getVigor } from '@/logic/pokemon/pokemonVigorHelper.ts';
import { toID } from '@/logic/utils/strings.ts';
import type { Pokemon, BreedingCompatibility } from '@/types/pokemon/pokemon';

import { EGG_GROUPS, BABY_MAP } from './breedingData.ts';

/**
 * breedingEngine.ts
 * Breeding logic engine: compatibility, species generation, and daycare cost.
 */

export { getFirstEvolution };

/**
 * Determines which species will hatch from an egg.
 * Considers whether the base form has a "Baby" form.
 */
export function getEggSpecies(motherSpeciesId: PokemonSpeciesId): PokemonSpeciesId {
  const cleanId = String(toID(motherSpeciesId));
  const directBaby = isPokemonSpeciesId(cleanId) ? BABY_MAP[cleanId] : undefined;
  if (directBaby && isEnabledPokemonId(directBaby)) {
    return directBaby;
  }
  const firstEvo = String(getFirstEvolution(cleanId));
  const evoSpecies = isPokemonSpeciesId(firstEvo) ? firstEvo : undefined;
  const rawBaby = evoSpecies ? BABY_MAP[evoSpecies] : undefined;
  const babySpecies =
    (rawBaby && isEnabledPokemonId(rawBaby) ? rawBaby : undefined) ||
    (evoSpecies && isEnabledPokemonId(evoSpecies) ? evoSpecies : undefined) ||
    motherSpeciesId;
  return requirePokemonSpeciesId(babySpecies);
}

/**
 * Evaluates compatibility between two Pokémon.
 */
export function checkCompatibility(pA: Pokemon, pB: Pokemon): BreedingCompatibility {
  const idA = requirePokemonSpeciesId(pA.id);
  const idB = requirePokemonSpeciesId(pB.id);
  const gA = EGG_GROUPS[idA] || [];
  const gB = EGG_GROUPS[idB] || [];

  const shared = gA.filter((g) => gB.includes(g) && g !== 'ditto');

  // Validate "no-eggs" (Babies, Legendaries, sterile evolutions)
  if (gA.includes('no-eggs') || gB.includes('no-eggs')) {
    return { level: 0, reason: 'Uno de los Pokémon no puede criar', sharedGroups: [] };
  }

  const aDitto = idA === 'ditto';
  const bDitto = idB === 'ditto';

  if (aDitto && bDitto) return { level: 0, reason: 'Dos Ditto no pueden criar', sharedGroups: [] };

  // Ditto + any other breedable species
  if (aDitto || bDitto) {
    const other = aDitto ? pB : pA;
    const otherId = requirePokemonSpeciesId(other.id);
    const species = getEggSpecies(otherId);
    return { level: 2, eggSpecies: species, motherId: otherId, reason: 'OK', sharedGroups: [] };
  }

  // Opposite genders required (normalized to lowercase 'm' | 'f' | null)
  const genderA = normalizePokemonGender(pA.gender);
  const genderB = normalizePokemonGender(pB.gender);
  if (!genderA || !genderB || genderA === genderB) {
    return { level: 0, reason: 'Se requiere macho y hembra', sharedGroups: [] };
  }

  // Compatible shared egg groups
  if (shared.length > 0) {
    const mother = genderA === 'f' ? pA : pB;
    const motherId = requirePokemonSpeciesId(mother.id);
    const species = getEggSpecies(motherId);
    const level = idA === idB ? 3 : 2;
    return { level, eggSpecies: species, motherId, reason: 'OK', sharedGroups: shared };
  }

  return { level: 0, reason: 'Sin grupo huevo común', sharedGroups: [] };
}

/**
 * Computes daycare egg claim cost from both parents' natural IV tiers and player class multiplier.
 * Uses PLAYER_CLASSES as single source of truth (-25% for criador, normal 1.0x for all other classes).
 */
export function calculateBreedingCost(
  pA: Pokemon | null,
  pB: Pokemon | null,
  playerClass: PlayerClassId | null = null
): number {
  const NEAR_PERFECT_IV_MIN = MAX_SINGLE_STAT_IV - 1;
  const countPerfect = (p: Pokemon | null): number => {
    if (!p?.ivs) return 0;
    return Object.values(p.ivs).filter((val) => val >= NEAR_PERFECT_IV_MIN).length;
  };

  let baseCost: number;
  if (!pA || !pB) {
    baseCost = BREEDING_COST_LOWEST_TIER;
  } else {
    const totalPerfect = countPerfect(pA) + countPerfect(pB);
    if (totalPerfect <= BREEDING_TIER_1_MAX_PERFECT_IVS) baseCost = BREEDING_COST_LOWEST_TIER;
    else if (totalPerfect <= BREEDING_TIER_2_MAX_PERFECT_IVS) baseCost = BREEDING_COST_MID_LOW_TIER;
    else if (totalPerfect <= BREEDING_TIER_3_MAX_PERFECT_IVS)
      baseCost = BREEDING_COST_MID_HIGH_TIER;
    else baseCost = BREEDING_COST_MAXIMUM_TIER;
  }

  const classMult = playerClass ? PLAYER_CLASSES[playerClass].modifiers.daycareCostMult : 1;
  return Math.round(baseCost * classMult);
}

export interface DaycareEligibilityResult {
  readonly eligible: boolean;
  readonly reason?: string;
  readonly markIllegal?: boolean;
}

export interface DaycareEligibilityOptions {
  readonly checkLegality?: boolean;
  readonly allowUnreleased?: boolean;
}

/**
 * Canonical single source of truth for whether a Pokémon can enter Daycare breeding.
 * Shared across deposit validation, the breeding planner, and the daycare picker modal.
 */
export function evaluateDaycareEligibility(
  pokemon: Pokemon | null | undefined,
  options: DaycareEligibilityOptions = {}
): DaycareEligibilityResult {
  if (!pokemon || pokemon.isEgg) {
    return { eligible: false, reason: 'Este Pokémon no puede entrar en la Guardería.' };
  }
  if (pokemon.hp <= 0) {
    return {
      eligible: false,
      reason: 'No puedes depositar un Pokémon debilitado en la Guardería.'
    };
  }
  if (isLegendaryPokemonSpeciesId(pokemon.id)) {
    return {
      eligible: false,
      reason: 'Los Pokémon legendarios no pueden reproducirse en la Guardería.'
    };
  }
  if (isFossilPokemonSpeciesId(pokemon.id) || pokemon.isAncestral) {
    return {
      eligible: false,
      reason: 'Los Pokémon fósiles o ancestrales no pueden reproducirse en la Guardería.'
    };
  }
  if (isBabyPokemonSpeciesId(pokemon.id)) {
    return {
      eligible: false,
      reason: 'Los Pokémon bebé no pueden reproducirse en la Guardería.'
    };
  }
  if (EGG_GROUPS[pokemon.id]?.includes('no-eggs')) {
    return {
      eligible: false,
      reason: 'Esta especie no puede reproducirse en la Guardería.'
    };
  }
  if (getMaxVigor(pokemon) <= 0 || getVigor(pokemon) <= 0) {
    return {
      eligible: false,
      reason: 'Este Pokémon ya se retiró de la crianza (Vigor 0), pero sigue listo para combatir.'
    };
  }
  if (
    pokemon.isIllegal ||
    (options.checkLegality &&
      !checkPokemonLegality(pokemon, { allowUnreleased: options.allowUnreleased }).isLegal)
  ) {
    return {
      eligible: false,
      reason: 'No puedes depositar un Pokémon ilegal en la Guardería.',
      markIllegal: true
    };
  }
  if (isPokemonBusy(pokemon)) {
    return { eligible: false, reason: 'Este Pokémon está ocupado.' };
  }
  return { eligible: true };
}
