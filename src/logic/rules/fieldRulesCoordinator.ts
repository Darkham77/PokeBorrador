/**
 * src/logic/rules/fieldRulesCoordinator.ts
 *
 * Unified Coordinator for all Out-of-Battle (Field) Rules, Buffs, Passives, and Environment Modifiers.
 * Centralizes the aggregation of:
 * 1. Pokémon Team Passives (pokemonFieldAbilities.ts)
 * 2. Item Buffs & Tools (Repels, Incenses, Power Items, Everstone, Charms, Fishing Rods, Pickaxes)
 * 3. Environment, Weather & Time Cycles (Rain, Sandstorm, Snow, Day/Night)
 * 4. Player Class & Faction Dominance (Cazabichos streak, Criador IV bonuses, War Dominance)
 * 5. Active Dynamic Events (Shiny multipliers, rate boosts)
 */

import type { AbilityId } from '@/data/battle/abilities';
import type { NatureId } from '@/data/battle/natures';
import type { PokemonType } from '@/data/battle/types';
import type { ItemId } from '@/data/inventory/items';
import type { PlayerClassId } from '@/data/player/playerClasses';
import {
  isPokemonSpeciesId,
  requirePokemonSpeciesId,
  type PokemonSpeciesId
} from '@/data/pokemon/pokedex';
import { POKEMON_DB } from '@/data/pokemon/pokemonDB';
import { ACTIVE_GENERATION } from '@/data/system/constants';
import type { MapRouteId } from '@/data/world/map-assets';
import { getGeneticsForecast, inheritNature } from '@/logic/breeding/breedingInheritance';
import { DOMINANCE_BONUS_EXP_MULT, DOMINANCE_BONUS_SHINY_MULT } from '@/logic/constants/gameplay';
import { SHINY_TICKET_MULTIPLIER } from '@/logic/constants/items';
import type { Event as GameEvent } from '@/logic/events/eventEngine';
import { getGlobalMultipliers } from '@/logic/events/eventEngine';
import { getCazabichosStreakMultipliers } from '@/logic/player/classDeploymentEngine';
import {
  getEffectiveLeaderAbility,
  resolveSynchronizeNature,
  resolveCuteCharmGender,
  getWildHeldItemRates,
  resolveElementalAttractionType,
  shouldAvoidLowLevelWild,
  shouldForceMaxRouteLevel,
  getEncounterRateMultiplier,
  getFishingWeightMultiplier,
  getHatchSpeedMultiplier,
  resolvePickupLoot,
  resolveHoneyGather,
  curePartyNaturalCure
} from '@/logic/pokemon/pokemonFieldAbilities';
import type { DayPhase } from '@/logic/utils/timeUtils';
import type { WeatherId } from '@/logic/weather/weatherRegistry';
import type { MapLocation, EncounterOptions } from '@/types/pokemon/encounters';
import type { Pokemon, PokemonGender, PokemonIVs } from '@/types/pokemon/pokemon';
import type { FactionId } from '@/types/system/game';
import type { DominanceInfo } from '@/types/system/stores';

const ARCHAEOLOGY_EQUIPPED_TOOL_MULTIPLIER = 1.5 as const;
const DEFAULT_TOOL_MULTIPLIER = 1.0 as const;
const DEFAULT_GLOBAL_SHINY = 1 as const;
const DEFAULT_SHINY_BONUS = 1 as const;
const DEFAULT_IV_FLOOR = 0 as const;
const PIDGEY_SPECIES_KEY = 'pidgey' as const;

function resolveNatureAndGender(
  leader: Pokemon | null | undefined,
  ctx: FieldEncounterContext,
  gen: number,
  rand: () => number
): { natureOverride: NatureId | null; genderOverride: PokemonGender | null } {
  const natureOverride = resolveSynchronizeNature(leader, gen, rand);
  const targetSpeciesForGender =
    ctx.loc.wild?.day?.[0] && isPokemonSpeciesId(ctx.loc.wild.day[0])
      ? ctx.loc.wild.day[0]
      : requirePokemonSpeciesId(PIDGEY_SPECIES_KEY);
  const genderOverride = resolveCuteCharmGender(leader, targetSpeciesForGender, gen, rand);
  return { natureOverride, genderOverride };
}

function calculateIvFloor(ctx: FieldEncounterContext): number {
  let ivFloor: number = DEFAULT_IV_FLOOR;
  if (ctx.playerClass === 'cazabichos') {
    const streak = ctx.classData?.captureStreak || 0;
    ivFloor = Math.max(ivFloor, getCazabichosStreakMultipliers(streak, false).ivFloor);
  }
  return ivFloor;
}

/**
 * Returns the Cazabichos capture-streak Shiny multiplier for a specific wild species.
 * Applies ONLY when the player is Cazabichos and the wild species has Bug type.
 */
export function getCazabichosSpeciesShinyMultiplier(
  playerClass: PlayerClassId | null | undefined,
  captureStreak: number | undefined,
  speciesId: PokemonSpeciesId
): number {
  if (playerClass !== 'cazabichos') return DEFAULT_SHINY_BONUS;
  const species = POKEMON_DB[speciesId];
  const isBugType = Boolean(species && (species.type === 'bug' || species.type2 === 'bug'));
  return getCazabichosStreakMultipliers(captureStreak || 0, isBugType).shinyMult;
}

function calculateShinyMultiplier(ctx: FieldEncounterContext, isDominant: boolean): number {
  let totalShinyBonus = ctx.options?.shinyMultiplier ?? DEFAULT_SHINY_BONUS;
  const activeEvents = ctx.activeEvents || [];
  const globalMults = getGlobalMultipliers(activeEvents);
  totalShinyBonus *= globalMults.shiny || DEFAULT_GLOBAL_SHINY;
  if (ctx.shinyBoostSecs && ctx.shinyBoostSecs > 0) {
    totalShinyBonus *= SHINY_TICKET_MULTIPLIER;
  }
  if (isDominant) {
    totalShinyBonus *= DOMINANCE_BONUS_SHINY_MULT;
  }
  return totalShinyBonus;
}

// --- ENCOUNTER CONTEXT & MODIFIERS ---

export interface FieldEncounterContext {
  team: readonly (Pokemon | null)[] | null | undefined;
  mapId: MapRouteId;
  loc: MapLocation;
  weather: WeatherId;
  dayPhase?: DayPhase;
  repelSecs?: number;
  shinyBoostSecs?: number;
  incenseSecs?: number;
  incenseType?: ItemId | null;
  pickaxeSecs?: number;
  brushSecs?: number;
  playerClass?: PlayerClassId | null;
  classData?: { captureStreak?: number; criminality?: number };
  faction?: FactionId | null;
  dominanceData?:
    | Partial<Record<MapRouteId, DominanceInfo>>
    | Record<MapRouteId, DominanceInfo>
    | null;
  activeEvents?: GameEvent[];
  options?: EncounterOptions;
  generation?: number;
  randomFn?: () => number;
}

export interface ResolvedEncounterModifiers {
  leaderAbility: AbilityId | null;
  natureOverride: NatureId | null;
  genderOverride: PokemonGender | null;
  heldItemRates: { commonRate: number; rareRate: number; forceHeldChance?: number };
  attractionType: PokemonType | null;
  encounterRateMultiplier: number;
  fishingWeightMultiplier: number;
  archaeologyWeightMultiplier: number;
  shouldAvoidLowLevel: (wildLevel: number) => boolean;
  forceMaxLevel: boolean;
  ivFloor: number;
  shinyMultiplier: number;
}

/**
 * Resolves all field encounter modifiers in one coordinated pass.
 */
export function resolveFieldEncounterModifiers(
  ctx: FieldEncounterContext
): ResolvedEncounterModifiers {
  const gen = ctx.generation ?? ACTIVE_GENERATION;
  const rand = ctx.randomFn ?? Math.random;
  const leader = ctx.team && ctx.team.length > 0 ? ctx.team[0] : null;
  const leaderAbility = getEffectiveLeaderAbility(ctx.team, gen);

  // 1. Nature and Gender resolution
  const { natureOverride, genderOverride } = resolveNatureAndGender(leader, ctx, gen, rand);

  // 2. Wild Held Item rates
  const heldItemRates = getWildHeldItemRates(leaderAbility);

  // 3. Elemental Attraction (Abilities + Incenses)
  const attractionType = resolveElementalAttractionType(leaderAbility, gen, rand);

  // 4. Rate Multipliers (Abilities + Cleanse Tag + Repels)
  const encounterRateMultiplier = getEncounterRateMultiplier(leaderAbility, ctx.weather);

  // 5. Fishing & Archaeology Multipliers (Abilities + Tools)
  const fishingWeightMultiplier = getFishingWeightMultiplier(leaderAbility);
  const archaeologyWeightMultiplier =
    (ctx.pickaxeSecs || 0) > 0 || (ctx.brushSecs || 0) > 0
      ? ARCHAEOLOGY_EQUIPPED_TOOL_MULTIPLIER
      : DEFAULT_TOOL_MULTIPLIER;

  // 6. Level Filtering (Intimidate / Keen Eye vs Pressure / Vital Spirit / Hustle)
  const forceMaxLevel = shouldForceMaxRouteLevel(leaderAbility, rand);
  const shouldAvoidLowLevel = (wildLv: number): boolean =>
    shouldAvoidLowLevelWild(leader, wildLv, gen, rand);

  const isDominant = Boolean(
    ctx.faction && ctx.dominanceData && ctx.dominanceData[ctx.mapId]?.winner === ctx.faction
  );

  // 7. IV Floor (Cazabichos class; dominance +1 IV is applied after generation in bonusEngine)
  const ivFloor = calculateIvFloor(ctx);

  // 8. Shiny Multiplier (Events + Dominance + Options + Cazabichos Streak)
  const shinyMultiplier = calculateShinyMultiplier(ctx, isDominant);

  return {
    leaderAbility,
    natureOverride,
    genderOverride,
    heldItemRates,
    attractionType,
    encounterRateMultiplier,
    fishingWeightMultiplier,
    archaeologyWeightMultiplier,
    shouldAvoidLowLevel,
    forceMaxLevel,
    ivFloor,
    shinyMultiplier
  };
}

// --- BREEDING CONTEXT & MODIFIERS ---

export interface FieldBreedingContext {
  team: readonly (Pokemon | null)[] | null | undefined;
  parentA: Pokemon;
  parentB: Pokemon;
  activeEvents?: GameEvent[];
}

export interface ResolvedBreedingModifiers {
  hatchSpeedMultiplier: number;
  stabilizerActive: boolean;
  lockedStats: readonly (keyof PokemonIVs)[];
  natureFromItem: NatureId | null;
  shinyMultiplier: number;
}

/**
 * Resolves all breeding and egg hatching modifiers using Realistic Genetics rules.
 */
export function resolveFieldBreedingModifiers(
  ctx: FieldBreedingContext
): ResolvedBreedingModifiers {
  const hatchSpeedMultiplier = getHatchSpeedMultiplier(ctx.team);
  const forecast = getGeneticsForecast(ctx.parentA, ctx.parentB);
  const natureFromItem = inheritNature(
    ctx.parentA,
    ctx.parentB,
    ctx.parentA.heldItem,
    ctx.parentB.heldItem
  );

  // Event Shiny Boosts
  const activeEvents = ctx.activeEvents || [];
  const globalMults = getGlobalMultipliers(activeEvents);
  const shinyMultiplier = globalMults.shiny || 1;

  return {
    hatchSpeedMultiplier,
    stabilizerActive: forecast.stabilizerActive,
    lockedStats: forecast.lockedStats,
    natureFromItem,
    shinyMultiplier
  };
}

// --- POST-BATTLE REWARD CONTEXT & MODIFIERS ---

export interface FieldBattleRewardContext {
  team: (Pokemon | null)[] | null | undefined;
  isWild: boolean;
  isTrainer: boolean;
  mapId?: MapRouteId;
  faction?: FactionId | null;
  dominanceData?: Record<MapRouteId, DominanceInfo> | null;
  activeEvents?: GameEvent[];
  randomFn?: () => number;
}

export interface ResolvedBattleRewards {
  pickupItems: Array<{ pokemonName: string; item: ItemId }>;
  honeyGathered: Array<{ pokemonName: string; item: ItemId }>;
  curedMembers: string[]; // no-domain: Non-domain utility collection or data structure
  expMultiplier: number;
  moneyMultiplier: number;
}

/**
 * Resolves post-battle field effects: Pickup, Honey Gather, Natural Cure, and reward multipliers.
 */
export function resolveFieldBattleRewards(ctx: FieldBattleRewardContext): ResolvedBattleRewards {
  const rand = ctx.randomFn ?? Math.random;
  const pickupItems: Array<{ pokemonName: string; item: ItemId }> = [];
  const honeyGathered: Array<{ pokemonName: string; item: ItemId }> = [];

  // 1. Pickup (independent roll per member)
  if (ctx.team) {
    ctx.team.forEach((p) => {
      if (p && p.ability === 'pickup' && p.hp > 0) {
        const item = resolvePickupLoot(p, rand);
        if (item) {
          pickupItems.push({ pokemonName: p.name, item });
        }
      }
    });
  }

  // 2. Honey Gather (independent roll per member)
  if (ctx.team) {
    ctx.team.forEach((p) => {
      if (p && p.ability === 'honeygather' && p.hp > 0) {
        const gathered = resolveHoneyGather(p, rand);
        if (gathered) {
          honeyGathered.push({ pokemonName: p.name, item: 'combeehoney' });
        }
      }
    });
  }

  // 3. Natural Cure (clean status conditions)
  const curedMembers = curePartyNaturalCure(ctx.team);

  // 4. Money & Exp multipliers (Amulet coin, Lucky Egg, Dominance, Events)
  let moneyMult = 1.0;
  let expMult = 1.0;

  const hasAmuletCoin = ctx.team?.some(
    (p) => p !== null && p !== undefined && p.hp > 0 && p.heldItem === 'amuletcoin'
  );
  if (hasAmuletCoin) {
    moneyMult *= 2.0;
  }

  const isDominant =
    ctx.faction &&
    ctx.dominanceData &&
    ctx.mapId &&
    ctx.dominanceData[ctx.mapId]?.winner === ctx.faction;
  if (isDominant) {
    expMult *= DOMINANCE_BONUS_EXP_MULT;
  }

  const activeEvents = ctx.activeEvents || [];
  const globalMults = getGlobalMultipliers(activeEvents);
  if (globalMults.exp) expMult *= globalMults.exp;
  if (globalMults.money) moneyMult *= globalMults.money;

  return {
    pickupItems,
    honeyGathered,
    curedMembers,
    expMultiplier: expMult,
    moneyMultiplier: moneyMult
  };
}
