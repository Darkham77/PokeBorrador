import { requirePokemonMoveId } from '@/data/battle/moves';
import { toNatureId } from '@/data/battle/natures';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex.ts';
import { MAX_LEARNED_MOVES_SLOTS } from '@/logic/constants/gameplay.ts';
import { makePokemon, recalcPokemonStats } from '@/logic/pokemon/pokemonFactory.ts';
import { assignGender } from '@/logic/pokemon/pokemonGender.ts';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider.ts';
import { getServerInstant } from '@/logic/utils/timeUtils.ts';
import type { DaycareEgg } from '@/types/breeding/breeding';
import type { Move, Pokemon, PokemonEgg, PokemonGender, PokemonIVs } from '@/types/pokemon/pokemon';

import { getEggSpecies } from './breedingEngine.ts';

const EGG_HATCH_STEPS_BASE = 2000;
const EGG_HATCH_STEPS_VARIANCE = 501;

interface DaycareEggParams {
  id?: string;
  species: PokemonSpeciesId;
  motherId?: PokemonSpeciesId;
  ivs: PokemonIVs;
  nature: string;
  movesAtBirth: string[];
  abilityIndex: number;
  isShiny: boolean;
  cost: number;
  tint?: string;
  steps?: number;
  isAncestral?: boolean;
}

interface PokemonEggParams {
  uid?: string;
  species: PokemonSpeciesId; // matches pokemonId or id
  steps?: number;
  ivs?: Partial<PokemonIVs>;
  nature?: string;
  movesAtBirth?: string[];
  abilitySlot?: number;
  gender?: PokemonGender;
  isShiny?: boolean;
  tint?: string;
  isAncestral?: boolean;
  color?: string;
  isNpc?: boolean;
}

/**
 * Shared single-source-of-truth builder for hatching a PokemonEgg into a legal Lv. 1 Pokemon.
 * Merges inherited Egg/TM moves onto default Lv. 1 moves (capped to 4 slots, newest last).
 */
export function buildHatchedPokemon(egg: PokemonEgg, isDebugMode: boolean): Pokemon {
  const rawSpeciesId = egg.pokemonId ?? egg.id;
  if (!rawSpeciesId) {
    throw new Error('Cannot hatch egg: missing egg species id');
  }
  const speciesId = getEggSpecies(rawSpeciesId);
  const p = makePokemon(speciesId, 1, {
    isShiny: Boolean(egg.isShiny),
    isGuardian: Boolean(egg.isGuardian),
    nature: egg.nature,
    abilitySlot: egg.abilitySlot,
    gender: egg.gender,
    ivs: egg.ivs,
    obtainedMethod: 'egg',
    isNpcEgg: egg.isNpc,
    bypassWhitelist: isDebugMode
  });

  if (!p) {
    throw new Error(`Failed to create pokemon from egg ${speciesId}`);
  }

  if (egg.isAncestral) {
    p.isAncestral = true;
    p.maxVigor = 0;
    p.vigor = 0;
  }

  if (egg.movesAtBirth && egg.movesAtBirth.length > 0) {
    const mergedMoves: Move[] = (p.moves || []).filter((m): m is Move => Boolean(m && m.id));
    for (const mId of egg.movesAtBirth) {
      if (mergedMoves.some((m) => m.id === mId)) continue;
      const mData = pokemonDataProvider.getMoveData(mId);
      mergedMoves.push({
        id: mId,
        name: mData.name,
        pp: mData.pp,
        maxPP: mData.pp
      });
    }
    p.moves = mergedMoves.slice(-MAX_LEARNED_MOVES_SLOTS);
  }

  recalcPokemonStats(p, isDebugMode);
  p.hp = p.maxHp;
  return p;
}

/**
 * Factory for creating egg objects within the breeding and inventory systems.
 */
export const eggFactory = {
  /**
   * Creates a new DaycareEgg object for the daycare warehouse.
   */
  createDaycareEgg(params: DaycareEggParams): DaycareEgg {
    const nowInstant = getServerInstant();
    const now = nowInstant.epochMilliseconds;
    const eggId = params.id || `egg_${now}_${Math.random().toString(36).substring(2, 7)}`;
    const speciesId = getEggSpecies(params.species);

    return {
      id: eggId,
      species: speciesId,
      name: 'Huevo Pokémon',
      level: 1,
      isEgg: true,
      steps:
        params.steps ?? Math.floor(Math.random() * EGG_HATCH_STEPS_VARIANCE) + EGG_HATCH_STEPS_BASE,
      mother_id: params.motherId || '',
      deposited_at: nowInstant.toString(),
      ivs: params.ivs,
      nature: toNatureId(params.nature),
      movesAtBirth: params.movesAtBirth.map(requirePokemonMoveId),
      abilityIndex: params.abilityIndex,
      isShiny: params.isShiny,
      cost: params.cost,
      tint: params.tint || undefined,
      isAncestral: params.isAncestral || undefined,
      inherited_ivs: {
        _cost: params.cost,
        _scanned: false
      }
    };
  },

  /**
   * Creates a PokemonEgg object ready to be incubated in the player's inventory.
   */
  createPokemonEgg(params: PokemonEggParams): PokemonEgg {
    const speciesId = getEggSpecies(params.species);
    const timestamp = getServerInstant().epochMilliseconds;
    const eggUid = params.uid || `${speciesId}-${timestamp}`;
    const steps =
      params.steps ?? Math.floor(Math.random() * EGG_HATCH_STEPS_VARIANCE) + EGG_HATCH_STEPS_BASE;

    return {
      uid: eggUid,
      id: speciesId,
      steps: steps,
      totalSteps: steps,
      ready: steps <= 0,
      ivs: params.ivs,
      nature: params.nature ? toNatureId(params.nature) : undefined,
      movesAtBirth: params.movesAtBirth ? params.movesAtBirth.map(requirePokemonMoveId) : undefined,
      abilitySlot: params.abilitySlot,
      gender: params.gender !== undefined ? params.gender : assignGender(speciesId),
      isShiny: params.isShiny,
      tint: params.tint || undefined,
      isAncestral: params.isAncestral || undefined,
      color: params.color || undefined,
      isNpc: params.isNpc || undefined
    };
  }
};
