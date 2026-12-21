import type { PokemonMoveId } from '@/data/battle/moves';
import type { ItemId } from '@/data/inventory/items';
import { getSpeciesEggMoves } from '@/data/pokemon/eggMoves.ts';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { BASE_SHINY_DENOMINATOR } from '@/logic/constants/gameplay.ts';
import { canLearnMove } from '@/logic/pokemon/pokemonLearnset.ts';
import type { Pokemon, PokemonIVs } from '@/types/pokemon/pokemon';
import { POKEMON_STAT_KEYS } from '@/types/pokemon/pokemon.ts';

import { BREEDING_CONSTANTS } from './breedingData.ts';
import { getEggSpecies } from './breedingEngine.ts';

const HIDDEN_ABILITY_HERITAGE_PCT = 60;

const BREEDING_INHERIT_PARENT_A_CHANCE = 0.25 as const;
const BREEDING_INHERIT_PARENT_B_THRESHOLD = 0.5 as const;
const BREEDING_INHERIT_AVERAGE_THRESHOLD = 0.85 as const;
const BREEDING_MUTATION_EXACT_CHANCE = 0.7 as const;
const BREEDING_MUTATION_DOWN_THRESHOLD = 0.85 as const;
const BREEDING_MUTATION_MAX_STEP = 2 as const;
const IV_MIN = 0 as const;
const IV_MAX = 31 as const;
const IV_COUNT = 32 as const;

export const POWER_ITEM_STAT_MAP: Readonly<Partial<Record<ItemId, keyof PokemonIVs>>> =
  Object.freeze({
    powerweight: 'hp',
    powerbracer: 'atk',
    powerbelt: 'def',
    powerlens: 'spa',
    powerband: 'spd',
    poweranklet: 'spe'
  });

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

  return Math.max(IV_MIN, Math.min(IV_MAX, base + delta));
}

/**
 * Calculates offspring IV inheritance using the MMO Realistic Genetics formula:
 * - Power items lock 100% of the parent's natural IV with zero mutation/recessive drift.
 * - Remaining stats: 25% pA / 25% pB / 35% average / 15% recessive (0..31) + symmetric mutation (70% 0 / 15% -1..-2 / 15% +1..+2).
 * Always reads natural `ivs` (never hyperTrainedIvs).
 */
export function calculateInheritance(
  pA: Pokemon,
  pB: Pokemon,
  itemA: string,
  itemB: string,
  _playerClass: string = '',
  rand: () => number = Math.random
): PokemonIVs {
  const forcedA = POWER_ITEM_STAT_MAP[itemA as ItemId];
  const forcedB = POWER_ITEM_STAT_MAP[itemB as ItemId];

  const ivs: PokemonIVs = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };

  for (const s of POKEMON_STAT_KEYS) {
    if (forcedA === s && forcedB === s) {
      ivs[s] = rand() < 0.5 ? pA.ivs[s] : pB.ivs[s];
    } else if (forcedA === s) {
      ivs[s] = pA.ivs[s];
    } else if (forcedB === s) {
      ivs[s] = pB.ivs[s];
    } else {
      ivs[s] = resolveRealisticIvStat(pA.ivs[s], pB.ivs[s], rand);
    }
  }

  return ivs;
}

/**
 * Calculates move inheritance.
 * Priority: Egg Moves > TMs learned by parents > Level-up moves shared.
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
    if (m?.id && !inheritedMoves.includes(m.id) && inheritedMoves.length < 4) {
      if (canLearnMove(eggSpeciesId, m.id, 1)) {
        inheritedMoves.push(m.id);
      }
    }
  });

  // Limit to the last 4 moves found
  return inheritedMoves.slice(-4);
}

/**
 * Determines inherited ability.
 * The mother has a 60% chance to pass down her ability (including Hidden Abilities).
 * If Ditto is present, the other parent acts as the "mother".
 */
export function inheritAbility(pA: Pokemon, pB: Pokemon): string | null {
  const isADitto = pA.id === 'ditto';
  const isBDitto = pB.id === 'ditto';

  let source: Pokemon | null;
  if (isADitto) source = pB;
  else if (isBDitto) source = pA;
  else source = pA.gender === 'f' ? pA : pB; // Mother takes precedence

  if (!source) return null;

  if (Math.random() < BREEDING_CONSTANTS.HIDDEN_ABILITY_CHANCE) {
    return source.ability || null;
  }

  return null; // Random ability (standard slot 1 or 2)
}

/**
 * Calculates Shiny probability considering Masuda Method and events.
 * standardRate is typically 1/8192 or 1/4096.
 */
export function calculateShinyChance(
  pA: Pokemon,
  pB: Pokemon,
  standardRate: number = 1 / BASE_SHINY_DENOMINATOR,
  eventShinyMult: number = 1
): number {
  const isForeign = pA.region !== pB.region || pA.ot_id !== pB.ot_id; // Masuda Method simplification
  const masudaBonus = isForeign ? BREEDING_CONSTANTS.MASUDA_MULTIPLIER - 1 : 0;
  const eventBonus = eventShinyMult - 1;

  const totalMult = 1 + masudaBonus + eventBonus; // Additive stacking
  return standardRate * totalMult;
}

/**
 * Determines inherited nature (Everstone).
 */
export function inheritNature(
  pA: Pokemon,
  pB: Pokemon,
  itemA: string,
  itemB: string
): string | null {
  if (itemA === 'everstone' && itemB === 'everstone') {
    return Math.random() < 0.5 ? pA.nature : pB.nature;
  }
  if (itemA === 'everstone') return pA.nature;
  if (itemB === 'everstone') return pB.nature;

  // Without Everstone, nature is random (handled when creating the Pokemon instance)
  return null;
}

export interface GeneticsForecast {
  natureGuaranteed: boolean;
  ivsInherited: number;
  masudaActive: boolean;
  eggMovesCount: number;
  shinyMultiplier: number;
  hiddenAbilityChance: number;
}

/**
 * Returns a probability summary for the UI.
 * Does not reveal the final outcome, only current applied rules.
 */
export function getGeneticsForecast(
  pA: Pokemon,
  pB: Pokemon,
  playerClass: string = ''
): GeneticsForecast {
  const itemA = pA.heldItem || '';
  const itemB = pB.heldItem || '';

  const hasEverstone = itemA === 'everstone' || itemB === 'everstone';
  const hasDestinyKnot = itemA === 'destinyknot' || itemB === 'destinyknot';
  const isForeign = pA.region !== pB.region || pA.ot_id !== pB.ot_id;

  const ivCount =
    (hasDestinyKnot
      ? BREEDING_CONSTANTS.IV_INHERIT_DESTINY_KNOT
      : BREEDING_CONSTANTS.IV_INHERIT_DEFAULT) + (playerClass === 'criador' ? 1 : 0);

  // Calculate if there are potential Egg Moves
  const babyId = getEggSpecies(pA.id);
  const possibleEggMoves = getSpeciesEggMoves(babyId);
  const parentsMoves = [...(pA.moves || []), ...(pB.moves || [])];
  const eggMovesDetected = possibleEggMoves.filter((moveId) =>
    parentsMoves.some((m) => m && m.id === moveId)
  );

  return {
    natureGuaranteed: hasEverstone,
    ivsInherited: ivCount,
    masudaActive: isForeign,
    eggMovesCount: eggMovesDetected.length,
    shinyMultiplier: isForeign ? BREEDING_CONSTANTS.MASUDA_MULTIPLIER : 1,
    hiddenAbilityChance: HIDDEN_ABILITY_HERITAGE_PCT
  };
}
