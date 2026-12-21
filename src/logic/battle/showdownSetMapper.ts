import type { DisplayText } from '@francogp/auditor';
import type { PokemonSet } from '@pkmn/sim';

import { toID } from '@/logic/utils/strings.ts';

import { hasMoveData } from '../../data/battle/movesData.ts';
import { POKEMON_SPRITE_IDS } from '../../data/pokemon/spriteMapping.ts';
import type { Pokemon as GamePokemon, PokemonStatKey } from '../../types/pokemon/pokemon.ts';
import { getEffectivePokemonIvs } from '../pokemon/hyperTrainingMath.ts';
import { getPokemonBallId } from './battleCatchMath.ts';
import { getShowdownNickname } from './showdownUidMapper.ts';

const DEFAULT_HAPPINESS = 255 as const;
const DEFAULT_PERFECT_IV = 31 as const;
const DEFAULT_ZERO_EV = 0 as const;

// Inverse map: number → Showdown name (built once)
// open-record: Sprite index string mapped to Showdown species name
const _numericToSpecies: Record<DisplayText, string> = Object.fromEntries(
  Object.entries(POKEMON_SPRITE_IDS).map(([name, num]) => [String(num), name])
);

/**
 * Resolves a Pokémon ID (numeric string "29", Showdown string "nidoran_f", etc.)
 * to the species name accepted by @pkmn/sim.
 */
function resolveShowdownSpecies(raw: string | undefined): string {
  if (!raw) {
    throw new Error('[resolveShowdownSpecies] ID de especie inválido o indefinido.');
  }
  // If purely numeric, lookup in inverse map
  if (/^\d+$/.test(raw)) return _numericToSpecies[raw] ?? raw;
  // If already a Showdown name, return as is
  return raw;
}

function resolveValidShowdownMoves(poke: GamePokemon): string[] {
  const moves = poke.moves
    .filter((m): m is NonNullable<typeof m> => !!m && !!m.id)
    .map((m) => toID(m.id as string))
    .filter((id) => hasMoveData(id));

  if (moves.length === 0) {
    throw new Error(
      `[mapToShowdownSet] El Pokémon "${poke.name}" no tiene ningún movimiento válido cargado.`
    );
  }
  return moves;
}

function mapShowdownIvs(poke: GamePokemon): Record<PokemonStatKey, number> {
  return getEffectivePokemonIvs({
    ivs: {
      hp: poke.ivs?.hp ?? DEFAULT_PERFECT_IV,
      atk: poke.ivs?.atk ?? DEFAULT_PERFECT_IV,
      def: poke.ivs?.def ?? DEFAULT_PERFECT_IV,
      spa: poke.ivs?.spa ?? DEFAULT_PERFECT_IV,
      spd: poke.ivs?.spd ?? DEFAULT_PERFECT_IV,
      spe: poke.ivs?.spe ?? DEFAULT_PERFECT_IV
    },
    hyperTrainedIvs: poke.hyperTrainedIvs
  });
}

function mapShowdownEvs(poke: GamePokemon): Record<PokemonStatKey, number> {
  return {
    hp: poke.evs?.hp ?? DEFAULT_ZERO_EV,
    atk: poke.evs?.atk ?? DEFAULT_ZERO_EV,
    def: poke.evs?.def ?? DEFAULT_ZERO_EV,
    spa: poke.evs?.spa ?? DEFAULT_ZERO_EV,
    spd: poke.evs?.spd ?? DEFAULT_ZERO_EV,
    spe: poke.evs?.spe ?? DEFAULT_ZERO_EV
  };
}

function mapShowdownStats(poke: GamePokemon): Record<PokemonStatKey, number> {
  const customStats = (poke as { stats?: Record<PokemonStatKey, number> }).stats;
  if (customStats) {
    return { ...customStats };
  }
  return {
    hp: poke.maxHp,
    atk: poke.atk,
    def: poke.def,
    spa: poke.spa,
    spd: poke.spd,
    spe: poke.spe
  };
}

/**
 * Maps a Poké Vicio Pokémon to official Pokémon Showdown format (PokemonSet).
 */
export function mapToShowdownSet(poke: GamePokemon): PokemonSet {
  if (!poke.ability) {
    throw new Error(
      `[mapToShowdownSet] El Pokémon "${poke.name}" no tiene una habilidad definida (ability ID requerida).`
    );
  }
  if (!poke.nature) {
    throw new Error(
      `[mapToShowdownSet] El Pokémon "${poke.name}" no tiene una naturaleza definida (nature ID requerida).`
    );
  }

  const moves = resolveValidShowdownMoves(poke);
  const speciesName = resolveShowdownSpecies(poke.id);
  const showdownName = getShowdownNickname(poke.uid);
  const rawNature = (poke.nature || 'serious').trim();

  const showdownSet: PokemonSet & { uid?: string; stats?: Record<PokemonStatKey, number> } = {
    name: showdownName,
    species: speciesName,
    level: poke.level,
    shiny: poke.isShiny || false,
    gender: poke.gender === 'm' ? 'M' : poke.gender === 'f' ? 'F' : 'N',
    item: poke.heldItem ? toID(poke.heldItem) : '',
    ability: poke.ability ? toID(poke.ability) : '',
    nature: rawNature,
    happiness: poke.friendship ?? DEFAULT_HAPPINESS,
    pokeball: getPokemonBallId(poke),
    hpType: '',
    gigantamax: false,
    ivs: mapShowdownIvs(poke),
    evs: mapShowdownEvs(poke),
    moves,
    uid: poke.uid,
    stats: mapShowdownStats(poke)
  };

  return showdownSet;
}
