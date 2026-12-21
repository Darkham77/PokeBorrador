import type {
  PurePokemon,
  PureCatchOptions,
  PureBattleWeather,
  PureBattleStages,
  CatchRateResult
} from './battleMathTypes.ts';
const CATCH_MATH_65535_MAX = 65535;
const CATCH_MATH_256_MAX = 256;
const CATCH_MATH_255_MAX = 255;
const POKEDEX_CRITICAL_THRESHOLDS = {
  VERY_LOW: 15,
  LOW: 50,
  MEDIUM: 100,
  HIGH: 150,
  VERY_HIGH: 200
} as const;
const CATCH_MATH_FALLBACK_HP = 10;
const DEFAULT_FALLBACK_CATCH_RATE = 45;
const SHAKE_POWER_EXPONENT = 0.25;
const ESCAPE_BASE_MULTIPLIER = 32;
const ESCAPE_ATTEMPT_BONUS = 30;

import { isItemId, type ItemId } from '@/data/inventory/items';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { getMechanicalWeather } from '@/logic/weather/weatherRegistry';

import { getEffectiveStatPure } from './battleMath.ts';

const HEAVY_BALL_ULTRA_WEIGHT_KG = 300 as const;
const HEAVY_BALL_ULTRA_BONUS = 30 as const;
const HEAVY_BALL_HEAVY_WEIGHT_KG = 200 as const;
const HEAVY_BALL_HEAVY_BONUS = 20 as const;
const HEAVY_BALL_LIGHT_WEIGHT_KG = 100 as const;
const HEAVY_BALL_LIGHT_PENALTY = -20 as const;

const MOON_STONE_SPECIES: ReadonlySet<PokemonSpeciesId> = new Set<PokemonSpeciesId>([
  'nidoranf',
  'nidorina',
  'nidoqueen',
  'nidoranm',
  'nidorino',
  'nidoking',
  'clefairy',
  'clefable',
  'jigglypuff',
  'wigglytuff',
  'skitty',
  'delcatty',
  'munna',
  'musharna'
]);

/**
 * Extracts the canonical Pokéball ItemId from a Pokémon's tags (`ball:<itemId>`).
 */
export function getPokemonBallId(pokemon: { tags?: readonly string[] } | null | undefined): ItemId {
  const ballTag = pokemon?.tags?.find((t) => t.startsWith('ball:'));
  const raw = ballTag?.slice(5);
  return raw && isItemId(raw) ? raw : 'pokeball';
}

function getHeavyBallAdjustment(speciesId?: PokemonSpeciesId): number {
  const weight = speciesId ? (pokemonDataProvider.getPokemonData(speciesId)?.weight ?? 0) : 0;
  if (weight >= HEAVY_BALL_ULTRA_WEIGHT_KG) return HEAVY_BALL_ULTRA_BONUS;
  if (weight >= HEAVY_BALL_HEAVY_WEIGHT_KG) return HEAVY_BALL_HEAVY_BONUS;
  if (weight < HEAVY_BALL_LIGHT_WEIGHT_KG) return HEAVY_BALL_LIGHT_PENALTY;
  return 0;
}

const BALL_BEHAVIORS: Readonly<
  Partial<
    Record<
      ItemId,
      { guaranteed?: boolean; mult?: number | ((p: PurePokemon, c: PureCatchOptions) => number) }
    >
  >
> = Object.freeze({
  masterball: { guaranteed: true },
  ultraball: { mult: 2.0 },
  greatball: { mult: 1.5 },
  premierball: { mult: 1.0 },
  healball: { mult: 1.0 },
  friendball: { mult: 1.0 },
  luxuryball: { mult: 1.0 },
  netball: {
    mult: (p, c) => {
      const isWaterOrBug =
        p.type === 'water' || p.type2 === 'water' || p.type === 'bug' || p.type2 === 'bug';
      const mech = getMechanicalWeather(c.weather?.type);
      const isRain = mech === 'rain';
      return isWaterOrBug || isRain ? 3.5 : 1.0;
    }
  },
  duskball: {
    mult: (_p, c) => {
      const cycle = c.cycle || 'day';
      const isNight = cycle === 'night' || cycle === 'dusk';
      const isCave = !!c.isCave;
      const mech = getMechanicalWeather(c.weather?.type);
      const isFog = mech === 'fog';
      return isNight || isCave || isFog ? 3.0 : 1.0;
    }
  },
  timerball: {
    mult: (_p, c) => Math.min(4.0, 1.0 + (c.turnCount || 1) * 0.3)
  },
  quickball: {
    mult: (_p, c) => ((c.turnCount ?? 1) <= 1 ? 5.0 : 1.0)
  },
  diveball: {
    mult: (p, c) => {
      const mech = getMechanicalWeather(c.weather?.type);
      const isRain = mech === 'rain';
      const isWaterTarget = p.type === 'water' || p.type2 === 'water';
      return c.isFishing || isRain || isWaterTarget ? 3.5 : 1.0;
    }
  },
  nestball: {
    mult: (p) => {
      const lv = p.level ?? 1;
      return lv <= 30 ? Math.max(1.0, (41 - lv) / 10) : 1.0;
    }
  },
  repeatball: {
    mult: (_p, c) => (c.isSpeciesAlreadyCaught ? 3.5 : 1.0)
  },
  fastball: {
    mult: (p) => {
      const baseSpe = p.id ? (pokemonDataProvider.getPokemonData(p.id)?.spe ?? 0) : 0;
      return baseSpe >= 100 ? 4.0 : 1.0;
    }
  },
  levelball: {
    mult: (p, c) => {
      const pLv = c.playerActiveLevel ?? 0;
      const wLv = p.level ?? 1;
      if (pLv >= wLv * 4) return 8.0;
      if (pLv >= wLv * 2) return 4.0;
      if (pLv > wLv) return 2.0;
      return 1.0;
    }
  },
  loveball: {
    mult: (p, c) => {
      if (!c.playerActiveSpecies || !c.playerActiveGender || !p.gender) return 1.0;
      if (c.playerActiveSpecies !== p.id) return 1.0;
      const opposite =
        (c.playerActiveGender === 'm' && p.gender === 'f') ||
        (c.playerActiveGender === 'f' && p.gender === 'm');
      return opposite ? 8.0 : 1.0;
    }
  },
  moonball: {
    mult: (p) => (p.id && MOON_STONE_SPECIES.has(p.id) ? 4.0 : 1.0)
  },
  lureball: {
    mult: (_p, c) => (c.isFishing ? 4.0 : 1.0)
  },
  dreamball: {
    mult: (p) => (p.status === 'slp' ? 4.0 : 1.0)
  }
});

const POKEDEX_CRITICAL_HIGH_FACTOR = 1.5 as const;
const POKEDEX_CRITICAL_MAX_FACTOR = 2.5 as const;
const MIN_CLASS_MULTIPLIER_FLOOR = 0.1 as const;
const CRITICAL_CAPTURE_DIVISOR = 6 as const;
const MINOR_STATUS_CATCH_MULTIPLIER = 1.5 as const;

export function getPokedexCriticalFactor(pokedexCount: number): number {
  if (pokedexCount < POKEDEX_CRITICAL_THRESHOLDS.VERY_LOW) return 0;
  if (pokedexCount < POKEDEX_CRITICAL_THRESHOLDS.LOW) return 0.5;
  if (pokedexCount < POKEDEX_CRITICAL_THRESHOLDS.MEDIUM) return 1.0;
  if (pokedexCount < POKEDEX_CRITICAL_THRESHOLDS.HIGH) return POKEDEX_CRITICAL_HIGH_FACTOR;
  if (pokedexCount < POKEDEX_CRITICAL_THRESHOLDS.VERY_HIGH) return 2.0;
  return POKEDEX_CRITICAL_MAX_FACTOR;
}

export function calculateCriticalCaptureThreshold(a: number, pokedexCount: number): number {
  const p = getPokedexCriticalFactor(pokedexCount);
  if (p <= 0) return 0;
  return Math.floor((Math.min(CATCH_MATH_255_MAX, a) * p) / CRITICAL_CAPTURE_DIVISOR);
}

import {
  BUG_SYNERGY_BONUS_PER_BUG,
  BUG_SYNERGY_MAX_BONUS,
  TRAINER_HIGH_IV_THRESHOLD,
  TRAINER_IV_PENALTY_RATE
} from '@/logic/constants/gameplay.ts';

function calculateClassMultiplier(ctx: PureCatchOptions): {
  classMultiplier: number;
  bugSynergyBonus: number;
  trainerIvPenaltyApplied: boolean;
} {
  let classMultiplier = 1.0;
  let bugSynergyBonus = 0;
  let trainerIvPenaltyApplied = false;

  if (ctx.playerClass === 'cazabichos' && ctx.activeTeam) {
    const bugCount = ctx.activeTeam.filter((p) => p.type1 === 'bug' || p.type2 === 'bug').length;
    if (bugCount > 0) {
      bugSynergyBonus = Math.min(BUG_SYNERGY_MAX_BONUS, bugCount * BUG_SYNERGY_BONUS_PER_BUG);
      classMultiplier += bugSynergyBonus;
    }
  } else if (ctx.playerClass === 'entrenador' && (ctx.ivTotal ?? 0) > TRAINER_HIGH_IV_THRESHOLD) {
    trainerIvPenaltyApplied = true;
    classMultiplier = Math.max(
      MIN_CLASS_MULTIPLIER_FLOOR,
      classMultiplier - TRAINER_IV_PENALTY_RATE
    );
  }

  return { classMultiplier, bugSynergyBonus, trainerIvPenaltyApplied };
}

function resolveBallMultiplier(
  rawBallType: ItemId,
  pokemon: PurePokemon,
  ctx: PureCatchOptions
): number {
  const behavior = BALL_BEHAVIORS[rawBallType];
  if (!behavior) return 1.0;
  if (typeof behavior.mult === 'function') return behavior.mult(pokemon, ctx);
  return behavior.mult ?? 1.0;
}

function resolveStatusMultiplier(status?: string | null): number {
  if (status === 'slp' || status === 'frz') return 2.0;
  return status ? MINOR_STATUS_CATCH_MULTIPLIER : 1.0;
}

function rollShakes(b: number): number {
  let shakes = 0;
  for (let i = 0; i < 4; i++) {
    if (Math.random() * CATCH_MATH_65535_MAX < b) shakes++;
    else break;
  }
  return shakes;
}

export function calculateCatchRatePure(
  pokemon: PurePokemon,
  rawBallType: ItemId = 'pokeball',
  eventCatchMult = 1,
  ctx: PureCatchOptions = {}
): CatchRateResult {
  const behavior = BALL_BEHAVIORS[rawBallType] ?? { mult: 1.0 };
  const { classMultiplier, bugSynergyBonus, trainerIvPenaltyApplied } =
    calculateClassMultiplier(ctx);

  if (behavior.guaranteed) {
    return {
      caught: true,
      shakes: 3,
      isCritical: false,
      statusMultiplierApplied: false,
      bugSynergyBonus,
      trainerIvPenaltyApplied
    };
  }

  const ballMult = resolveBallMultiplier(rawBallType, pokemon, ctx);
  const currenthp = pokemon.hp ?? CATCH_MATH_FALLBACK_HP;
  const maxHp = pokemon.maxHp ?? CATCH_MATH_FALLBACK_HP;
  const hpFactor = (3 * maxHp - 2 * currenthp) / (3 * maxHp);
  const baseCatchRate = pokemon.catchRate ?? DEFAULT_FALLBACK_CATCH_RATE;
  const catchRate =
    rawBallType === 'heavyball'
      ? Math.max(1, baseCatchRate + getHeavyBallAdjustment(pokemon.id))
      : baseCatchRate;

  const statusMult = resolveStatusMultiplier(pokemon.status);
  const eventBonus = eventCatchMult - 1;
  const ballbonus = Math.max(0.1, ballMult + eventBonus);
  const totalMult = ballbonus * classMultiplier;

  const rawRate = Math.floor(catchRate * totalMult * hpFactor * statusMult);
  const statusApplied = statusMult > 1.0;

  if (rawRate >= CATCH_MATH_255_MAX) {
    return {
      caught: true,
      shakes: 3,
      isCritical: false,
      statusMultiplierApplied: statusApplied,
      bugSynergyBonus,
      trainerIvPenaltyApplied
    };
  }

  const finalRate = Math.max(1, rawRate);
  const b = Math.floor(
    CATCH_MATH_65535_MAX * (finalRate / CATCH_MATH_255_MAX) ** SHAKE_POWER_EXPONENT
  );

  const pokedexCount = ctx.pokedexCount ?? 0;
  const ccThreshold = calculateCriticalCaptureThreshold(finalRate, pokedexCount);
  const isCritical =
    !!ctx.forceCritical || (ccThreshold > 0 && Math.random() * CATCH_MATH_256_MAX < ccThreshold);

  if (isCritical) {
    const critCaught = Math.random() * CATCH_MATH_65535_MAX < b;
    return {
      caught: critCaught,
      shakes: critCaught ? 1 : 0,
      isCritical: true,
      statusMultiplierApplied: statusApplied,
      bugSynergyBonus,
      trainerIvPenaltyApplied
    };
  }

  const shakes = rollShakes(b);

  return {
    caught: shakes === 4,
    shakes: Math.min(3, shakes),
    isCritical: false,
    statusMultiplierApplied: statusApplied,
    bugSynergyBonus,
    trainerIvPenaltyApplied
  };
}

export function calculateEscapeChancePure(
  playerPoke: PurePokemon,
  wildPoke: PurePokemon,
  attempts: number,
  weather: PureBattleWeather | null,
  playerStages: PureBattleStages = {},
  enemyStages: PureBattleStages = {}
): boolean {
  const pAb = (playerPoke.ability || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const pItem = (playerPoke.heldItem || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const isGhost = playerPoke.type === 'ghost' || playerPoke.type2 === 'ghost';

  // Abilities, items, or types that guarantee escape and ignore trapping
  if (pAb === 'runaway' || pItem === 'smokeball' || pItem === 'shedshell' || isGhost) {
    return true;
  }

  // Trapping abilities of the wild Pokémon
  const eAb = (wildPoke.ability || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (eAb === 'shadowtag' && pAb !== 'shadowtag') {
    return false;
  }
  if (eAb === 'arenatrap') {
    const isFloating =
      playerPoke.type === 'flying' || playerPoke.type2 === 'flying' || pAb === 'levitate';
    if (!isFloating) return false;
  }
  if (eAb === 'magnetpull') {
    const isSteel = playerPoke.type === 'steel' || playerPoke.type2 === 'steel';
    if (isSteel) return false;
  }

  // Effective speed calculation with stat stages and weather
  const pSpe = getEffectiveStatPure(playerPoke, 'spe', playerStages, weather);
  const eSpe = getEffectiveStatPure(wildPoke, 'spe', enemyStages, weather);
  const safeESpe = Math.max(1, eSpe);

  if (pSpe >= safeESpe) {
    return true;
  }

  const enemyQuarter = Math.max(1, Math.floor(safeESpe / 4));
  const f =
    Math.floor((pSpe * ESCAPE_BASE_MULTIPLIER) / enemyQuarter) + ESCAPE_ATTEMPT_BONUS * attempts;
  if (f >= CATCH_MATH_256_MAX) {
    return true;
  }

  return Math.floor(Math.random() * CATCH_MATH_256_MAX) < f;
}
