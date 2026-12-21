/**
 * src/logic/pokemon/levelCapEngine.ts
 *
 * Pure domain logic for the Regional Hard Level Cap by Badges + banked EXP (`bankedExp`).
 * Replaces RNG disobedience with deterministic cap enforcement and automatic release
 * when the player earns a new gym badge.
 */

import { getExpNeededPure } from '@/logic/pokemon/statsMath';
import type { Pokemon } from '@/types/pokemon/pokemon';

const REGION_IDS = ['kanto', 'johto', 'hoenn'] as const;
export type RegionId = (typeof REGION_IDS)[number];

const DEFAULT_BADGE_CAPS = [20, 25, 30, 35, 45, 55, 65, 70, 75] as const;

const REGIONAL_LEVEL_CAPS: Readonly<Record<RegionId, readonly number[]>> = Object.freeze({
  kanto: DEFAULT_BADGE_CAPS,
  johto: DEFAULT_BADGE_CAPS,
  hoenn: DEFAULT_BADGE_CAPS
});

export type PokemonWithBankedExp = Pokemon & { bankedExp?: number };

export interface ExpApplicationResult {
  readonly levelsGained: number;
  readonly newLevel: number;
  readonly bankedAdded: number;
  readonly hitCap: boolean;
}

export interface LevelUpSummary {
  readonly uid: string;
  readonly name: string;
  readonly oldLevel: number;
  readonly newLevel: number;
  readonly remainingBankedExp: number;
}

export interface RegionTravelValidation {
  readonly allowed: boolean;
  readonly maxAllowedLevel: number;
  readonly overleveledNames: string[];
}

/**
 * Returns the strict maximum level allowed for a region given its local badge count.
 * `hasChampionTitle` is reserved for the Pokémon League expansion (Exp 02).
 */
export function getRegionalLevelCap(
  regionId: RegionId,
  regionBadges: number,
  hasChampionTitle = false
): number {
  if (hasChampionTitle) return 100;
  const table = REGIONAL_LEVEL_CAPS[regionId] ?? DEFAULT_BADGE_CAPS;
  const idx = Math.max(0, Math.min(table.length - 1, Math.floor(regionBadges)));
  return table[idx] ?? 100;
}

/**
 * Applies EXP to a Pokémon while respecting the strict regional level cap.
 * Any EXP earned at or above `levelCap` is stored in `pokemon.bankedExp`.
 */
export function applyExpWithLevelCap(
  pokemon: PokemonWithBankedExp,
  expGain: number,
  levelCap: number
): ExpApplicationResult {
  const safeGain = Math.max(0, Math.floor(expGain));
  if (safeGain === 0) {
    return {
      levelsGained: 0,
      newLevel: pokemon.level,
      bankedAdded: 0,
      hitCap: pokemon.level >= levelCap
    };
  }

  if (pokemon.level >= levelCap) {
    pokemon.bankedExp = (pokemon.bankedExp ?? 0) + safeGain;
    return { levelsGained: 0, newLevel: pokemon.level, bankedAdded: safeGain, hitCap: true };
  }

  let remaining = safeGain;
  let levelsGained = 0;
  let curExp = pokemon.exp ?? 0;

  while (remaining > 0 && pokemon.level < levelCap) {
    const needed = pokemon.expNeeded || getExpNeededPure(pokemon.level) || 100;
    const toNext = Math.max(1, needed - curExp);
    if (remaining >= toNext) {
      remaining -= toNext;
      pokemon.level += 1;
      levelsGained += 1;
      curExp = 0;
      pokemon.expNeeded = getExpNeededPure(pokemon.level) || needed;
    } else {
      curExp += remaining;
      remaining = 0;
    }
  }

  pokemon.exp = curExp;
  let bankedAdded = 0;
  if (remaining > 0 && pokemon.level >= levelCap) {
    pokemon.bankedExp = (pokemon.bankedExp ?? 0) + remaining;
    bankedAdded = remaining;
  }

  return {
    levelsGained,
    newLevel: pokemon.level,
    bankedAdded,
    hitCap: pokemon.level >= levelCap
  };
}

/**
 * Automatically applies stored `bankedExp` across team and box Pokémon when a new badge raises the cap.
 */
export function releaseBankedExpForNewCap(
  teamAndBox: readonly (PokemonWithBankedExp | null)[],
  newLevelCap: number
): LevelUpSummary[] {
  const summaries: LevelUpSummary[] = [];

  for (const poke of teamAndBox) {
    if (!poke) continue;
    const banked = poke.bankedExp ?? 0;
    if (banked <= 0 || poke.level >= newLevelCap) continue;

    const oldLevel = poke.level;
    poke.bankedExp = 0;
    applyExpWithLevelCap(poke, banked, newLevelCap);

    if (poke.level > oldLevel) {
      summaries.push({
        uid: poke.uid,
        name: poke.name,
        oldLevel,
        newLevel: poke.level,
        remainingBankedExp: poke.bankedExp ?? 0
      });
    }
  }

  return summaries;
}

/**
 * Validates whether a player's active team is eligible to travel to a region with the given badge count.
 */
export function validateRegionTravelTeam(
  team: readonly (Pokemon | null)[],
  targetRegionId: RegionId,
  targetRegionBadges: number
): RegionTravelValidation {
  const maxAllowedLevel = getRegionalLevelCap(targetRegionId, targetRegionBadges);
  const overleveledNames = team
    .filter((p): p is Pokemon => p !== null && p.level > maxAllowedLevel)
    .map((p) => p.name);

  return {
    allowed: overleveledNames.length === 0,
    maxAllowedLevel,
    overleveledNames
  };
}
