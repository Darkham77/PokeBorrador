import type { PokemonMoveId } from '@/data/battle/moves';
import type { ItemId } from '@/data/inventory/items';
import { getSpeciesEggMoves } from '@/data/pokemon/eggMoves.ts';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import {
  BASE_SHINY_DENOMINATOR,
  MAX_LEARNED_MOVES_SLOTS,
  MAX_SINGLE_STAT_IV
} from '@/logic/constants/gameplay.ts';
import { normalizePokemonGender } from '@/logic/pokemon/pokemonGender.ts';
import { canLearnMove } from '@/logic/pokemon/pokemonLearnset.ts';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider.ts';
import { toID } from '@/logic/utils/strings.ts';
import type { Pokemon, PokemonIVs } from '@/types/pokemon/pokemon';
import { POKEMON_STAT_KEYS } from '@/types/pokemon/pokemon.ts';

import { BREEDING_CONSTANTS, POWER_ITEM_STAT_MAP } from './breedingData.ts';
import { checkCompatibility } from './breedingEngine.ts';

const HIDDEN_ABILITY_HERITAGE_PCT = 60 as const;

// Standard Realistic Genetics distribution
const BREEDING_INHERIT_PARENT_A_CHANCE = 0.25 as const;
const BREEDING_INHERIT_PARENT_B_THRESHOLD = 0.5 as const;
const BREEDING_INHERIT_AVERAGE_THRESHOLD = 0.85 as const;
const BREEDING_MUTATION_EXACT_CHANCE = 0.7 as const;
const BREEDING_MUTATION_DOWN_THRESHOLD = 0.85 as const;

// Destiny Knot Option A (Genetic Stabilizer) distribution
const STABILIZED_PARENT_A_CHANCE = 0.3 as const;
const STABILIZED_PARENT_B_THRESHOLD = 0.6 as const;
const STABILIZED_MUTATION_EXACT_CHANCE = 0.85 as const;

const BREEDING_MUTATION_MAX_STEP = 2 as const;
const STANDARD_RECESSIVE_CHANCE_PCT = 15 as const;
const IV_MIN = 0 as const;
const IV_COUNT = MAX_SINGLE_STAT_IV + 1;

function resolveRealisticIvStat(ivA: number, ivB: number, rand: () => number): number {
  const r = rand();
  let base: number;
  if (r < BREEDING_INHERIT_PARENT_A_CHANCE) {
    base = ivA;
  } else if (r < BREEDING_INHERIT_PARENT_B_THRESHOLD) {
    base = ivB;
  } else if (r < BREEDING_INHERIT_AVERAGE_THRESHOLD) {
    base = Math.floor((ivA + ivB) / 2);
  } else {
    base = Math.floor(rand() * IV_COUNT);
  }

  const d = rand();
  let delta = 0;
  if (d >= BREEDING_MUTATION_EXACT_CHANCE) {
    const step = 1 + Math.floor(rand() * BREEDING_MUTATION_MAX_STEP);
    delta = d < BREEDING_MUTATION_DOWN_THRESHOLD ? -step : step;
  }

  return Math.max(IV_MIN, Math.min(MAX_SINGLE_STAT_IV, base + delta));
}

function resolveStabilizedIvStat(ivA: number, ivB: number, rand: () => number): number {
  const r = rand();
  let base: number;
  if (r < STABILIZED_PARENT_A_CHANCE) {
    base = ivA;
  } else if (r < STABILIZED_PARENT_B_THRESHOLD) {
    base = ivB;
  } else {
    base = Math.floor((ivA + ivB) / 2);
  }

  const d = rand();
  let delta = 0;
  if (d >= STABILIZED_MUTATION_EXACT_CHANCE) {
    delta = 1 + Math.floor(rand() * BREEDING_MUTATION_MAX_STEP);
  }

  return Math.max(IV_MIN, Math.min(MAX_SINGLE_STAT_IV, base + delta));
}

/**
 * Calculates offspring IV inheritance using the MMO Realistic Genetics formula:
 * - Power items lock 100% of the parent's natural IV with zero mutation/recessive drift.
 * - With Destiny Knot (Option A Genetic Stabilizer), unlocked stats drop recessive rolls (0%)
 *   and negative mutations (0%): 30% pA / 30% pB / 40% avg + 85% 0 / 15% (+1..+2).
 * - Standard unlocked stats: 25% pA / 25% pB / 35% avg / 15% recessive (0..31) + 70% 0 / 15% -1..-2 / 15% +1..+2.
 * Always reads natural `ivs` (never hyperTrainedIvs).
 */
export function calculateInheritance(
  pA: Pokemon,
  pB: Pokemon,
  itemA: ItemId | null | undefined,
  itemB: ItemId | null | undefined,
  rand: () => number = Math.random
): PokemonIVs {
  const forcedA = itemA ? POWER_ITEM_STAT_MAP[itemA] : undefined;
  const forcedB = itemB ? POWER_ITEM_STAT_MAP[itemB] : undefined;
  const hasDestinyKnot = itemA === 'destinyknot' || itemB === 'destinyknot';

  const ivs: PokemonIVs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

  for (const s of POKEMON_STAT_KEYS) {
    if (forcedA === s && forcedB === s) {
      ivs[s] = rand() < 0.5 ? pA.ivs[s] : pB.ivs[s];
    } else if (forcedA === s) {
      ivs[s] = pA.ivs[s];
    } else if (forcedB === s) {
      ivs[s] = pB.ivs[s];
    } else if (hasDestinyKnot) {
      ivs[s] = resolveStabilizedIvStat(pA.ivs[s], pB.ivs[s], rand);
    } else {
      ivs[s] = resolveRealisticIvStat(pA.ivs[s], pB.ivs[s], rand);
    }
  }

  return ivs;
}

/**
 * Calculates move inheritance.
 * Priority: Egg Moves > TMs / shared moves legal at level 1.
 */
export function inheritMoves(
  pA: Pokemon,
  pB: Pokemon,
  eggSpeciesId: PokemonSpeciesId
): PokemonMoveId[] {
  const possibleEggMoves = getSpeciesEggMoves(eggSpeciesId);
  const inheritedMoves: PokemonMoveId[] = [];

  // 1. Egg Moves (if father or mother knows it AND it is in possible egg moves DB)
  const parentsMoves = [...(pA.moves || []), ...(pB.moves || [])];
  possibleEggMoves.forEach((moveId) => {
    if (parentsMoves.some((m) => m && m.id === moveId)) {
      if (!inheritedMoves.includes(moveId)) inheritedMoves.push(moveId);
    }
  });

  // 2. TMs / Shared legal moves that offspring can learn at level 1
  const sharedMoves = (pA.moves || []).filter(
    (ma) => ma?.id && (pB.moves || []).some((mb) => mb?.id === ma.id)
  );
  sharedMoves.forEach((m) => {
    if (
      m?.id &&
      !inheritedMoves.includes(m.id) &&
      inheritedMoves.length < MAX_LEARNED_MOVES_SLOTS
    ) {
      if (canLearnMove(eggSpeciesId, m.id, 1)) {
        inheritedMoves.push(m.id);
      }
    }
  });

  return inheritedMoves.slice(-MAX_LEARNED_MOVES_SLOTS);
}

function resolveAbilitySourceParent(pA: Pokemon, pB: Pokemon): Pokemon {
  if (pA.id === 'ditto') return pB;
  if (pB.id === 'ditto') return pA;
  const genderA = normalizePokemonGender(pA.gender);
  if (genderA === 'f') return pA;
  const genderB = normalizePokemonGender(pB.gender);
  if (genderB === 'f') return pB;
  return pA;
}

function isHiddenAbilitySlot(abilitiesCount: number, slotIndex: number): boolean {
  if (abilitiesCount === 2) return slotIndex === 1;
  if (abilitiesCount >= 3) return slotIndex === abilitiesCount - 1;
  return false;
}

/**
 * Rolls a random non-Hidden (standard) ability slot index for a species given its abilities count.
 * Shared by non-inherited breeding rolls and fossil cloning.
 */
export function rollStandardAbilitySlot(
  abilitiesCount: number,
  rand: () => number = Math.random
): number {
  const standardSlots = abilitiesCount >= 3 ? 2 : 1;
  return Math.floor(rand() * standardSlots);
}

/**
 * Determines the inherited ability slot index for the hatched species.
 * The mother (or non-Ditto parent) has a 60% chance to pass down her canonical slot (including HA).
 * When not inherited (40%), rolls strictly among standard slots (never manufactures an HA spontaneously).
 */
export function inheritAbilitySlot(
  pA: Pokemon,
  pB: Pokemon,
  eggSpeciesId: PokemonSpeciesId,
  rand: () => number = Math.random
): number {
  const babyAbilities = pokemonDataProvider.getSpeciesAbilities(eggSpeciesId);
  if (babyAbilities.length <= 1) return 0;

  const source = resolveAbilitySourceParent(pA, pB);

  if (rand() < BREEDING_CONSTANTS.HIDDEN_ABILITY_CHANCE && source.ability) {
    const cleanAbility = toID(source.ability);
    const sourceAbilities = pokemonDataProvider.getSpeciesAbilities(source.id);
    const srcIdx = sourceAbilities.findIndex((ab) => toID(ab) === cleanAbility);

    if (srcIdx !== -1) {
      if (sourceAbilities.length === 2 && babyAbilities.length === 3 && srcIdx === 1) {
        return 2;
      }
      if (sourceAbilities.length === 3 && babyAbilities.length === 2 && srcIdx === 2) {
        return 1;
      }
      if (sourceAbilities.length === 3 && babyAbilities.length === 2 && srcIdx === 1) {
        return 0;
      }
      return Math.min(srcIdx, babyAbilities.length - 1);
    }

    const exactIdx = babyAbilities.findIndex((ab) => toID(ab) === cleanAbility);
    if (exactIdx !== -1) return exactIdx;
  }

  return rollStandardAbilitySlot(babyAbilities.length, rand);
}

/**
 * Calculates Shiny probability considering Masuda Method and events.
 * standardRate is typically 1/4096.
 */
export function calculateShinyChance(
  pA: Pokemon,
  pB: Pokemon,
  standardRate: number = 1 / BASE_SHINY_DENOMINATOR,
  eventShinyMult: number = 1
): number {
  const isForeign = pA.region !== pB.region || pA.ot_id !== pB.ot_id;
  const masudaBonus = isForeign ? BREEDING_CONSTANTS.MASUDA_MULTIPLIER - 1 : 0;
  const eventBonus = eventShinyMult - 1;

  const totalMult = 1 + masudaBonus + eventBonus;
  return standardRate * totalMult;
}

/**
 * Determines inherited nature (Everstone).
 */
export function inheritNature(
  pA: Pokemon,
  pB: Pokemon,
  itemA: ItemId | null | undefined,
  itemB: ItemId | null | undefined,
  rand: () => number = Math.random
): Pokemon['nature'] | null {
  if (itemA === 'everstone' && itemB === 'everstone') {
    return rand() < 0.5 ? pA.nature : pB.nature;
  }
  if (itemA === 'everstone') return pA.nature;
  if (itemB === 'everstone') return pB.nature;

  return null;
}

export interface GeneticsForecast {
  readonly natureGuaranteed: boolean;
  readonly stabilizerActive: boolean;
  readonly lockedStats: readonly (keyof PokemonIVs)[];
  readonly recessiveChancePct: number;
  readonly negativeMutationPossible: boolean;
  readonly masudaActive: boolean;
  readonly eggMovesCount: number;
  readonly shinyMultiplier: number;
  readonly hiddenAbilityChance: number;
}

function countInheritableEggMoves(pA: Pokemon, pB: Pokemon, eggSpecies: PokemonSpeciesId): number {
  const possibleEggMoves = getSpeciesEggMoves(eggSpecies);
  const parentsMoves = [...(pA.moves || []), ...(pB.moves || [])];
  return possibleEggMoves.filter((moveId) => parentsMoves.some((m) => m && m.id === moveId)).length;
}

function resolveForecastHiddenAbilityChance(
  pA: Pokemon,
  pB: Pokemon,
  eggSpecies: PokemonSpeciesId
): number {
  const babyAbilities = pokemonDataProvider.getSpeciesAbilities(eggSpecies);
  const source = resolveAbilitySourceParent(pA, pB);
  if (babyAbilities.length < 2 || !source.ability) return 0;

  const sourceAbilities = pokemonDataProvider.getSpeciesAbilities(source.id);
  const srcIdx = sourceAbilities.findIndex((ab) => toID(ab) === toID(source.ability));
  if (srcIdx === -1 || !isHiddenAbilitySlot(sourceAbilities.length, srcIdx)) return 0;
  return HIDDEN_ABILITY_HERITAGE_PCT;
}

/**
 * Returns a truthful probability summary for the UI and field coordinator.
 */
export function getGeneticsForecast(pA: Pokemon, pB: Pokemon): GeneticsForecast {
  const itemA = pA.heldItem;
  const itemB = pB.heldItem;

  const hasEverstone = itemA === 'everstone' || itemB === 'everstone';
  const hasDestinyKnot = itemA === 'destinyknot' || itemB === 'destinyknot';
  const isForeign = pA.region !== pB.region || pA.ot_id !== pB.ot_id;

  const lockedStats: (keyof PokemonIVs)[] = [];
  const statA = itemA ? POWER_ITEM_STAT_MAP[itemA] : undefined;
  const statB = itemB ? POWER_ITEM_STAT_MAP[itemB] : undefined;
  if (statA) lockedStats.push(statA);
  if (statB && !lockedStats.includes(statB)) lockedStats.push(statB);

  const compat = checkCompatibility(pA, pB);
  const hasEggSpecies = compat.level > 0 && Boolean(compat.eggSpecies);
  const eggMovesCount =
    hasEggSpecies && compat.eggSpecies ? countInheritableEggMoves(pA, pB, compat.eggSpecies) : 0;
  const hiddenAbilityChance =
    hasEggSpecies && compat.eggSpecies
      ? resolveForecastHiddenAbilityChance(pA, pB, compat.eggSpecies)
      : 0;

  return {
    natureGuaranteed: hasEverstone,
    stabilizerActive: hasDestinyKnot,
    lockedStats,
    recessiveChancePct: hasDestinyKnot ? 0 : STANDARD_RECESSIVE_CHANCE_PCT,
    negativeMutationPossible: !hasDestinyKnot,
    masudaActive: isForeign,
    eggMovesCount,
    shinyMultiplier: isForeign ? BREEDING_CONSTANTS.MASUDA_MULTIPLIER : 1,
    hiddenAbilityChance
  };
}
