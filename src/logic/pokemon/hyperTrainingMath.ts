import type { Pokemon, PokemonIVs } from '@/types/pokemon/pokemon';

export type HyperTrainingStatKey = keyof PokemonIVs;
export type BottleCapItemId = 'bottlecap' | 'goldbottlecap';

export const BOTTLE_CAP_IV_BONUS = 1;
export const GOLD_BOTTLE_CAP_IV_BONUS = 3;
export const MAX_EFFECTIVE_IV = 31;

export function getEffectiveStatIv(
  pokemon: Pick<Pokemon, 'ivs' | 'hyperTrainedIvs'>,
  stat: HyperTrainingStatKey
): number {
  const natural = pokemon.ivs?.[stat] ?? 0;
  const bonus = pokemon.hyperTrainedIvs?.[stat] ?? 0;
  return Math.min(MAX_EFFECTIVE_IV, Math.max(0, natural + bonus));
}

export function getEffectivePokemonIvs(
  pokemon: Pick<Pokemon, 'ivs' | 'hyperTrainedIvs'>
): PokemonIVs {
  return {
    hp: getEffectiveStatIv(pokemon, 'hp'),
    atk: getEffectiveStatIv(pokemon, 'atk'),
    def: getEffectiveStatIv(pokemon, 'def'),
    spa: getEffectiveStatIv(pokemon, 'spa'),
    spd: getEffectiveStatIv(pokemon, 'spd'),
    spe: getEffectiveStatIv(pokemon, 'spe')
  };
}

export function canApplyBottleCap(
  pokemon: Pick<Pokemon, 'ivs' | 'hyperTrainedIvs'>,
  stat: HyperTrainingStatKey
): boolean {
  return getEffectiveStatIv(pokemon, stat) < MAX_EFFECTIVE_IV;
}

export interface BottleCapApplyResult {
  readonly appliedBonus: number;
  readonly newEffectiveIv: number;
}

/**
 * Applies MMO Hyper Training (+1 for Silver, +3 for Gold) to a single stat.
 * Never mutates natural `pokemon.ivs` so breeding inheritance remains strictly natural (Plan 04B).
 */
export function applyBottleCap(
  pokemon: Pick<Pokemon, 'ivs' | 'hyperTrainedIvs'>,
  stat: HyperTrainingStatKey,
  itemId: BottleCapItemId
): BottleCapApplyResult {
  const currentEffective = getEffectiveStatIv(pokemon, stat);
  if (currentEffective >= MAX_EFFECTIVE_IV) {
    throw new Error(
      `El stat ${stat.toUpperCase()} ya está al máximo efectivo (${MAX_EFFECTIVE_IV}).`
    );
  }
  const requested = itemId === 'goldbottlecap' ? GOLD_BOTTLE_CAP_IV_BONUS : BOTTLE_CAP_IV_BONUS;
  const appliedBonus = Math.min(requested, MAX_EFFECTIVE_IV - currentEffective);
  const nextHyper: Partial<PokemonIVs> = { ...pokemon.hyperTrainedIvs };
  nextHyper[stat] = (nextHyper[stat] ?? 0) + appliedBonus;
  pokemon.hyperTrainedIvs = nextHyper;
  return {
    appliedBonus,
    newEffectiveIv: currentEffective + appliedBonus
  };
}
