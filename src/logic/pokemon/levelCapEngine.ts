/**
 * src/logic/pokemon/levelCapEngine.ts
 *
 * Pure domain logic for badge-based Pokémon obedience caps and Gen V–IX style
 * turn disobedience (+10% per level above cap, no EXP banking or hard level cap).
 */

const REGION_IDS = ['kanto', 'johto', 'hoenn'] as const;
export type RegionId = (typeof REGION_IDS)[number];

/** Canonical obedience caps by badge count (0..8). SSoT for code and manuals. */
const DEFAULT_MAX_BADGE_OBEDIENCE_CAP = 75 as const;
export const CANONICAL_BADGE_OBEDIENCE_CAPS = [
  20,
  28,
  36,
  44,
  52,
  58,
  64,
  70,
  DEFAULT_MAX_BADGE_OBEDIENCE_CAP
] as const;

const DISOBEDIENCE_CHANCE_PER_LEVEL = 0.1 as const;
const DISOBEDIENCE_SLEEP_THRESHOLD = 0.15 as const;
const DISOBEDIENCE_CONFUSION_THRESHOLD = 0.3 as const; // [0.15, 0.30) => 15%

export const LOAFING_BEHAVIORS = [
  'loaf_around',
  'turned_away',
  'wont_obey',
  'pretended_not_to_notice'
] as const;
export type LoafingBehavior = (typeof LOAFING_BEHAVIORS)[number];

const OBEDIENCE_DISOBEY_BEHAVIORS = [
  ...LOAFING_BEHAVIORS,
  'fell_asleep',
  'hurt_self_in_confusion',
  'stayed_asleep'
] as const;
export type ObedienceDisobeyBehavior = (typeof OBEDIENCE_DISOBEY_BEHAVIORS)[number];

export type ObedienceEvaluation =
  | { readonly status: 'obey'; readonly chance: number }
  | {
      readonly status: 'disobey';
      readonly chance: number;
      readonly behavior: ObedienceDisobeyBehavior;
      readonly message: string;
    };

const REGIONAL_OBEDIENCE_CAPS: Readonly<Record<RegionId, readonly number[]>> = Object.freeze({
  kanto: CANONICAL_BADGE_OBEDIENCE_CAPS,
  johto: CANONICAL_BADGE_OBEDIENCE_CAPS,
  hoenn: CANONICAL_BADGE_OBEDIENCE_CAPS
});

const LOAFING_MESSAGES: Readonly<Record<LoafingBehavior, (name: string) => string>> = Object.freeze(
  {
    loaf_around: (name) => `¡${name} está holgazaneando!`,
    turned_away: (name) => `¡${name} se dio la vuelta!`,
    wont_obey: (name) => `¡${name} no quiere obedecer!`,
    pretended_not_to_notice: (name) => `¡${name} fingió no darse cuenta!`
  }
);

/**
 * Returns the maximum level at which a Pokémon obeys unconditionally for the given badge count.
 * Validates finite `regionBadges`, floors fractional values, and clamps to `[0, 8]`.
 */
export function getRegionalLevelCap(
  regionId: RegionId,
  regionBadges: number,
  hasChampionTitle = false
): number {
  if (!Number.isFinite(regionBadges)) {
    throw new Error(`[ObedienceEngine] Invalid regionBadges: ${String(regionBadges)}`);
  }
  if (hasChampionTitle) {
    return 100;
  }
  const table = REGIONAL_OBEDIENCE_CAPS[regionId];
  const idx = Math.max(0, Math.min(table.length - 1, Math.floor(regionBadges)));
  return table[idx] ?? DEFAULT_MAX_BADGE_OBEDIENCE_CAP;
}

/**
 * Pure probability calculation: `clamp((pokemonLevel - obedienceCap) * 0.10, 0, 1)`.
 * Throws if `pokemonLevel <= 0` or either input is non-finite.
 */
export function getDisobedienceChance(pokemonLevel: number, obedienceCap: number): number {
  if (!Number.isFinite(pokemonLevel) || pokemonLevel <= 0) {
    throw new Error(`[ObedienceEngine] Invalid pokemonLevel: ${String(pokemonLevel)}`);
  }
  if (!Number.isFinite(obedienceCap) || obedienceCap < 0) {
    throw new Error(`[ObedienceEngine] Invalid obedienceCap: ${String(obedienceCap)}`);
  }
  if (pokemonLevel <= obedienceCap) return 0;
  return Math.min(1, Math.max(0, (pokemonLevel - obedienceCap) * DISOBEDIENCE_CHANCE_PER_LEVEL));
}

/**
 * Pure SSoT selector for localized loafing messages (reused on sleep immunity/status fallback).
 */
export function getLoafingMessage(
  pokemonName: string,
  loafVariantRoll: number
): { readonly behavior: LoafingBehavior; readonly message: string } {
  const safeRoll = Math.min(0.9999999, Math.max(0, loafVariantRoll));
  const idx = Math.floor(safeRoll * LOAFING_BEHAVIORS.length);
  const behavior = LOAFING_BEHAVIORS[idx] ?? 'loaf_around';
  return { behavior, message: LOAFING_MESSAGES[behavior](pokemonName) };
}

/**
 * Deterministic obedience evaluation using lazy roll callbacks (backed by `battle.prng.random()`).
 *
 * Roll consumption contract:
 * - `level <= cap || cap >= 100`: 0 rolls
 * - `obeys === true`: 1 roll (primary check)
 * - `isSleepingUsingSleepMove && disobeys`: 1 roll -> `stayed_asleep`
 * - `fell_asleep` / `hurt_self_in_confusion`: 2 rolls (primary + behavior)
 * - loafing variants: 3 rolls (primary + behavior + loafVariant)
 */
export function evaluateObedience(params: {
  readonly pokemonName: string;
  readonly pokemonLevel: number;
  readonly obedienceCap: number;
  readonly isSleepingUsingSleepMove: boolean;
  readonly nextRoll: () => number;
}): ObedienceEvaluation {
  const { pokemonName, pokemonLevel, obedienceCap, isSleepingUsingSleepMove, nextRoll } = params;

  if (obedienceCap >= 100) {
    return { status: 'obey', chance: 0 };
  }

  const chance = getDisobedienceChance(pokemonLevel, obedienceCap);
  if (chance <= 0) {
    return { status: 'obey', chance: 0 };
  }

  const primaryRoll = nextRoll();
  if (primaryRoll >= chance) {
    return { status: 'obey', chance };
  }

  if (isSleepingUsingSleepMove) {
    return {
      status: 'disobey',
      chance,
      behavior: 'stayed_asleep',
      message: `¡${pokemonName} ignoró las órdenes y siguió durmiendo!`
    };
  }

  const behaviorRoll = nextRoll();
  if (behaviorRoll < DISOBEDIENCE_SLEEP_THRESHOLD) {
    return {
      status: 'disobey',
      chance,
      behavior: 'fell_asleep',
      message: `¡${pokemonName} se puso a dormir!`
    };
  }

  if (behaviorRoll < DISOBEDIENCE_CONFUSION_THRESHOLD) {
    return {
      status: 'disobey',
      chance,
      behavior: 'hurt_self_in_confusion',
      message: `¡${pokemonName} no obedece! ¡Está tan confuso que se hirió a sí mismo!`
    };
  }

  const loafing = getLoafingMessage(pokemonName, nextRoll());
  return {
    status: 'disobey',
    chance,
    behavior: loafing.behavior,
    message: loafing.message
  };
}
