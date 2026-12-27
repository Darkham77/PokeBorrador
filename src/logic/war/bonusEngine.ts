import type { MapRouteId } from '@/data/world/map-assets';
import { MAX_SINGLE_STAT_IV } from '@/logic/constants/gameplay';
import { recalcPokemonStats } from '@/logic/pokemon/pokemonFactory';
import { POKEMON_STAT_KEYS, type Pokemon } from '@/types/pokemon/pokemon';
import type { FactionId } from '@/types/system/game';
import type { DominanceInfo } from '@/types/system/stores';

import { calculateMapBonuses } from './warEngine.ts';

/**
 * Applies map dominance bonuses to a generated Pokémon.
 * Shiny (+10%) is applied in computeCreationShiny via options.shinyMultiplier.
 * IV bonus is +1 per stat (capped at MAX_SINGLE_STAT_IV = 31).
 */
export function applyEncounterBonuses(
  pokemon: Pokemon,
  mapId: MapRouteId,
  faction: FactionId | null,
  dominanceData?:
    | Partial<Record<MapRouteId, DominanceInfo>>
    | Record<MapRouteId, DominanceInfo>
    | null
): Pokemon {
  if (!faction || !dominanceData) return pokemon;

  const winner = dominanceData[mapId]?.winner;
  const isDominant = winner === faction;
  const bonuses = calculateMapBonuses(isDominant);

  if (isDominant && bonuses.ivBoost > 0) {
    POKEMON_STAT_KEYS.forEach((stat) => {
      pokemon.ivs[stat] = Math.min(
        MAX_SINGLE_STAT_IV,
        (Number(pokemon.ivs[stat]) || 0) + bonuses.ivBoost
      );
    });
    recalcPokemonStats(pokemon);
  }

  return pokemon;
}

export function getBattleRewardModifiers(
  mapId: MapRouteId,
  faction: FactionId | null,
  dominanceData: Partial<Record<MapRouteId, DominanceInfo>> | Record<MapRouteId, DominanceInfo>
): { expMult: number; moneyMult: number } {
  if (!faction || !dominanceData) return { expMult: 1, moneyMult: 1 };

  const winner = dominanceData[mapId]?.winner;
  const isDominant = winner === faction;
  const bonuses = calculateMapBonuses(isDominant);

  return {
    expMult: bonuses.expMult,
    moneyMult: 1
  };
}
