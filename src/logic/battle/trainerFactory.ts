import { isItemId } from '@/data/inventory/items';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { isEnabledPokemonId } from '@/data/system/constants';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { toID } from '@/logic/utils/strings.ts';
import type { Pokemon } from '@/types/pokemon/pokemon';

/**
 * Applies a competitive set from the library to a Pokémon.
 */
export async function applyCompetitiveSet(
  p: Pokemon,
  set: { moves: string[]; ability: string; item: string }
): Promise<void> {
  const { recalcPokemonStats, validatePokemon } = await import('@/logic/pokemon/pokemonFactory');

  const moveEntries = set.moves
    .map((id) => pokemonDataProvider.getMoveData(toID(id)))
    .filter((m): m is NonNullable<typeof m> => m !== null && m !== undefined);

  if (moveEntries.length === 0) {
    throw new Error(
      `[trainerFactory] Ningún movimiento del set competitivo existe en pokemonDataProvider para ${p.id}: [${set.moves.join(', ')}]`
    );
  }

  p.moves = moveEntries.slice(0, 4).map((m) => ({
    id: m.id,
    name: m.name,
    pp: m.pp,
    maxPP: m.pp,
    type: m.type || 'normal',
    power: m.power || 0,
    acc: m.acc || 100,
    cat: m.cat || 'physical',
    priority: m.priority,
    effect: m.effect,
    recoil: m.recoil,
    selfKO: m.selfKO,
    drain: m.drain,
    hits: m.hits,
    fixedDmg: m.fixedDmg,
    ohko: m.ohko,
    halfHP: m.halfHP,
    endeavor: m.endeavor,
    levelDmg: m.levelDmg,
    counter: m.counter,
    turns: m.turns,
    sound: m.sound
  }));

  const rawItemId = toID(set.item);
  p.heldItem = isItemId(rawItemId) ? rawItemId : null;
  recalcPokemonStats(p, true);
  validatePokemon(p, true);
}

/**
 * Builds a list of Pokémon for a trainer based on a pool of archetypes, level, and team size
 * using Showdown's native competitive team generation engine.
 */
export async function buildTrainerTeam(
  pool: readonly PokemonSpeciesId[],
  trainerLv: number,
  teamSize: number
): Promise<Pokemon[]> {
  if (teamSize <= 0) {
    return [];
  }

  if (pool.length === 0) {
    throw new Error('[trainerFactory] Trainer species pool is empty');
  }

  const { makePokemon } = await import('@/logic/pokemon/pokemonFactory');
  const { devolveForLevel } = await import('@/logic/evolution/evolutionLogic');
  const { requestTrainerTeam } = await import('./showdownWorkerClient');
  const { requirePokemonSpeciesId } = await import('@/data/pokemon/pokedex');

  const generatedSets = await requestTrainerTeam({
    level: trainerLv,
    teamSize,
    allowedSpecies: pool
  });

  const enemyTeam: Pokemon[] = [];

  for (const set of generatedSets) {
    const rawSpeciesId = requirePokemonSpeciesId(toID(set.species));
    if (!isEnabledPokemonId(rawSpeciesId)) {
      throw new Error(
        `[trainerFactory] Cannot create trainer pokemon for non-enabled species: ${rawSpeciesId}`
      );
    }

    const speciesId = devolveForLevel(rawSpeciesId, trainerLv);
    const p = makePokemon(speciesId, trainerLv) as Pokemon;
    if (p) {
      if (speciesId === rawSpeciesId) {
        await applyCompetitiveSet(p, set);
      }
      (p as Pokemon & { _revealed?: boolean })._revealed = true;
      enemyTeam.push(p);
    }
  }

  return enemyTeam;
}
