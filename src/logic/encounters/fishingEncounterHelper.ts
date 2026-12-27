import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { FISHING_ROD_META } from '@/logic/adventure/fishingRodHelpers';
import { devolveForLevel } from '@/logic/evolution/evolutionLogic';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import {
  getCazabichosSpeciesShinyMultiplier,
  resolveFieldEncounterModifiers
} from '@/logic/rules/fieldRulesCoordinator';
import type { WeatherId } from '@/logic/weather/weatherRegistry';
import { getWeatherMultiplier } from '@/logic/weather/weatherUtils';
import type {
  MapLocation,
  Encounter,
  EncounterOptions,
  EncounterState
} from '@/types/pokemon/encounters';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { FishingRodTier } from '@/types/world/adventure';

import {
  clampLegendaryRates,
  selectFromPool,
  applyAtmosphericStatus,
  getSpeciesEntries
} from './encounterHelpers.ts';
import { resolveWeatherConfig } from './routeSpawnMath.ts';

const DEFAULT_FISHING_POOL_WEIGHT = 10 as const;
const DEFAULT_FISHING_MIN_LV = 5 as const;
const DEFAULT_FISHING_MAX_LV = 15 as const;
const PERCENTAGE_FACTOR = 100 as const;
const VISITOR_QUOTA_DIVISOR = 9 as const;
const EXCLUSIVE_QUOTA_DIVISOR = 4 as const;
const FALLBACK_WEATHER_ONLY_QUOTA = 100 as const;

interface MutablePoolEntry {
  id: PokemonSpeciesId;
  weight: number;
  baseWeight: number;
  isVisitor: boolean;
  isExclusive: boolean;
  weatherMultiplier: number;
}

export interface ResolvedFishingPoolEntry {
  readonly id: PokemonSpeciesId;
  readonly weight: number;
  readonly baseWeight: number;
  readonly isVisitor: boolean;
  readonly isExclusive: boolean;
  readonly weatherMultiplier: number;
}

export interface ResolvedFishingPool {
  readonly tier: FishingRodTier;
  readonly lv: readonly [number, number];
  readonly shinyMult: number;
  readonly entries: readonly ResolvedFishingPoolEntry[];
  readonly totalWeight: number;
  readonly totalBaseWeight: number;
}

function distributeQuotaEntries(
  map: Map<PokemonSpeciesId, MutablePoolEntry>,
  incoming: Array<{ id: PokemonSpeciesId; weight?: number }>,
  quota: number,
  flag: 'isVisitor' | 'isExclusive'
): void {
  if (incoming.length === 0 || quota <= 0) return;
  const totalRel = incoming.reduce(
    (sum, item) => sum + Math.abs(item.weight ?? DEFAULT_FISHING_POOL_WEIGHT),
    0
  );
  if (totalRel <= 0) return;
  for (const item of incoming) {
    const share = quota * (Math.abs(item.weight ?? DEFAULT_FISHING_POOL_WEIGHT) / totalRel);
    const existing = map.get(item.id);
    if (existing) {
      existing.weight += share;
      existing[flag] = true;
    } else {
      map.set(item.id, {
        id: item.id,
        weight: share,
        baseWeight: 0,
        isVisitor: flag === 'isVisitor',
        isExclusive: flag === 'isExclusive',
        weatherMultiplier: 1
      });
    }
  }
}

/**
 * Pure single-source fishing pool resolver shared by encounters and RouteSpawnsModal.
 * - `old`: base pool only (no weather visitors/exclusives, no weather rate shifts).
 * - `good`: base pool + weather multipliers + `fishingVisitors`.
 * - `super`: base pool + weather multipliers + `fishingVisitors` + `fishingExclusive` + Shiny x1.5.
 */
export function resolveFishingPoolForTier(
  loc: MapLocation,
  tier: FishingRodTier,
  weather: WeatherId,
  getSpeciesBonus?: (id: PokemonSpeciesId) => number
): ResolvedFishingPool | null {
  const tierPool = loc.fishing?.[tier];
  if (!tierPool || tierPool.pool.length === 0) return null;

  const entryMap = new Map<PokemonSpeciesId, MutablePoolEntry>();
  let totalBaseWeight = 0;

  tierPool.pool.forEach((id, idx) => {
    const base = tierPool.rates[idx] ?? DEFAULT_FISHING_POOL_WEIGHT;
    totalBaseWeight += base;
    const prev = entryMap.get(id);
    if (prev) {
      prev.weight += base;
      prev.baseWeight += base;
    } else {
      entryMap.set(id, {
        id,
        weight: base,
        baseWeight: base,
        isVisitor: false,
        isExclusive: false,
        weatherMultiplier: 1
      });
    }
  });

  if (tier !== 'old' && weather && weather !== 'clear') {
    const wConfig = resolveWeatherConfig(loc, weather);
    let totalNativeWeight = 0;
    for (const entry of entryMap.values()) {
      const mult = getWeatherMultiplier(entry.id, weather);
      entry.weatherMultiplier = mult;
      entry.weight = entry.baseWeight * mult;
      totalNativeWeight += entry.weight;
    }

    const visitors = wConfig?.fishingVisitors ? getSpeciesEntries(wConfig.fishingVisitors) : [];
    const exclusives =
      tier === 'super' && wConfig?.fishingExclusive
        ? getSpeciesEntries(wConfig.fishingExclusive)
        : [];

    if (totalNativeWeight <= 0 && visitors.length === 0 && exclusives.length === 0) {
      // Pure-Water pool under blocking weather (e.g. intense_sun) with no visitors: keep base pool alive.
      for (const entry of entryMap.values()) {
        entry.weight = entry.baseWeight;
        entry.weatherMultiplier = 1;
      }
    } else {
      const baseQuota = totalNativeWeight > 0 ? totalNativeWeight : FALLBACK_WEATHER_ONLY_QUOTA;
      const visitorQuota = baseQuota / VISITOR_QUOTA_DIVISOR;
      const exclusiveQuota = baseQuota / EXCLUSIVE_QUOTA_DIVISOR;
      distributeQuotaEntries(entryMap, visitors, visitorQuota, 'isVisitor');
      distributeQuotaEntries(entryMap, exclusives, exclusiveQuota, 'isExclusive');
    }
  }

  const pool: PokemonSpeciesId[] = [];
  const rates: number[] = [];
  const rawEntries = Array.from(entryMap.values());
  for (const entry of rawEntries) {
    const bonus = getSpeciesBonus ? getSpeciesBonus(entry.id) : 1;
    const adjusted = bonus > 1 ? entry.weight * bonus : entry.weight;
    entry.weight = adjusted;
    pool.push(entry.id);
    rates.push(adjusted);
  }

  clampLegendaryRates(pool, rates);
  let totalWeight = 0;
  const finalEntries: ResolvedFishingPoolEntry[] = rawEntries.map((entry, idx) => {
    const finalWeight = Math.max(0, rates[idx] ?? 0);
    totalWeight += finalWeight;
    return {
      id: entry.id,
      weight: finalWeight,
      baseWeight: entry.baseWeight,
      isVisitor: entry.isVisitor,
      isExclusive: entry.isExclusive,
      weatherMultiplier: entry.weatherMultiplier
    };
  });

  return {
    tier,
    lv: tierPool.lv,
    shinyMult: FISHING_ROD_META[tier].shinyMult,
    entries: finalEntries,
    totalWeight,
    totalBaseWeight
  };
}

export function generateFishingEncounter(
  loc: MapLocation,
  weather: WeatherId,
  state: EncounterState,
  options: EncounterOptions
): Encounter | null {
  if (!loc.fishing) return null;
  const tier = state.equippedFishingRod;
  if (!tier) return null;
  const resolved = resolveFishingPoolForTier(loc, tier, weather, options.getSpeciesBonus);
  if (!resolved || resolved.entries.length === 0) return null;

  const pool = resolved.entries.map((e) => e.id);
  const rates = resolved.entries.map((e) => e.weight);
  const selectedId = selectFromPool(pool, rates);
  const minLv = resolved.lv[0] || DEFAULT_FISHING_MIN_LV;
  const maxLv = resolved.lv[1] || DEFAULT_FISHING_MAX_LV;
  const level = Math.floor(Math.random() * (maxLv - minLv + 1)) + minLv;
  const rateIdx = pool.indexOf(selectedId);
  const rateVal = rates[rateIdx] ?? 0;
  const rarity = (rateVal / (resolved.totalWeight || 1)) * PERCENTAGE_FACTOR;

  const modifiers = resolveFieldEncounterModifiers({
    team: state.team,
    mapId: loc.id,
    loc,
    weather,
    playerClass: state.playerClass,
    classData: state.classData,
    faction: state.faction,
    dominanceData: options.dominanceData,
    activeEvents: options.activeEvents,
    options
  });

  const legalSpeciesId = devolveForLevel(selectedId, level);
  const bugShinyMult = getCazabichosSpeciesShinyMultiplier(
    state.playerClass,
    state.classData?.captureStreak,
    legalSpeciesId
  );
  const shinyMult = resolved.shinyMult * (modifiers.shinyMultiplier || 1) * bugShinyMult;
  const pokemon = makePokemon(legalSpeciesId, level, {
    nature: modifiers.natureOverride ?? undefined,
    gender: modifiers.genderOverride ?? undefined,
    heldItemRates: modifiers.heldItemRates,
    shinyMultiplier: shinyMult,
    ivFloor: modifiers.ivFloor,
    mapId: loc.id
  }) as Pokemon;
  if (pokemon) {
    applyAtmosphericStatus(pokemon, loc, weather, legalSpeciesId);
  }

  return {
    type: 'fishing',
    pokemon,
    rarity
  };
}
