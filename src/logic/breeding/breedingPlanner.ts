import type { NatureId } from '@/data/battle/natures';
import { getItemName, type ItemId } from '@/data/inventory/items';
import type { PlayerClassId } from '@/data/player/playerClasses';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { POWER_ITEM_BY_STAT } from '@/logic/breeding/breedingData';
import {
  calculateBreedingCost,
  checkCompatibility,
  evaluateDaycareEligibility
} from '@/logic/breeding/breedingEngine';
import { MAX_SINGLE_STAT_IV } from '@/logic/constants/gameplay';
import { getVigor } from '@/logic/pokemon/pokemonVigorHelper';
import { formatCurrency } from '@/logic/utils/formatters';
import { safeStorage } from '@/logic/utils/storage';
import type { Pokemon, PokemonStatKey as StatKey } from '@/types/pokemon/pokemon';

export const MAX_SAVED_BREEDING_PLANS = 3;
const DUAL_PARENT_EXACT_31_PCT = 72.7;
const DUAL_PARENT_HIGH_IV_PCT = 85.5;
const SINGLE_PARENT_EXACT_31_PCT = 26;
const SINGLE_PARENT_HIGH_IV_PCT = 31;
const RECESSIVE_EXACT_31_PCT = 2.7;
const RECESSIVE_HIGH_IV_PCT = 8;
const BREEDING_PLANS_STORAGE_PREFIX = 'pv_breeding_plans_';

export interface BreedingPlanTarget {
  readonly id: string;
  readonly speciesId: PokemonSpeciesId;
  readonly targetNature: NatureId | null;
  readonly targetStats31: readonly StatKey[];
}

export interface BreedingChecklistEntry {
  readonly key: string;
  readonly label: string;
  readonly detail: string;
  readonly suggestedItemId?: ItemId;
  readonly suggestedStat?: StatKey;
}

export interface BreedingStatProbability {
  readonly stat: StatKey;
  readonly lockedByPowerItem: boolean;
  readonly chanceExact31Pct: number;
  readonly chanceHigh29To31Pct: number;
}

export interface BreedingRoadmapStep {
  readonly stepNumber: number;
  readonly title: string;
  readonly detail: string;
  readonly done: boolean;
}

export interface BreedingPlanChecklist {
  readonly parentA: Pokemon | null;
  readonly parentB: Pokemon | null;
  readonly suggestedParentAItem: ItemId | null;
  readonly suggestedParentBItem: ItemId | null;
  readonly breedingCost: number;
  readonly have: readonly BreedingChecklistEntry[];
  readonly missing: readonly BreedingChecklistEntry[];
  readonly probabilities: readonly BreedingStatProbability[];
  readonly roadmap: readonly BreedingRoadmapStep[];
}

export function loadSavedBreedingPlans(userId: string): BreedingPlanTarget[] {
  const raw = safeStorage.getItem(`${BREEDING_PLANS_STORAGE_PREFIX}${userId}`);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_SAVED_BREEDING_PLANS) as BreedingPlanTarget[];
  } catch {
    // Corrupted saved plans degrade safely to an empty list
    return [];
  }
}

export function saveBreedingPlans(userId: string, plans: readonly BreedingPlanTarget[]): void {
  const capped = plans.slice(0, MAX_SAVED_BREEDING_PLANS);
  safeStorage.setItem(`${BREEDING_PLANS_STORAGE_PREFIX}${userId}`, JSON.stringify(capped));
}

/**
 * Checks whether a Pokémon is eligible for MMO Daycare breeding:
 * mirrors validateDaycareDeposit (excludes fainted, busy, illegal, legendary, fossil, ancestral, baby, no-eggs, vigor <= 0).
 */
function isEligiblePlannerParent(p: Pokemon | null): p is Pokemon {
  return Boolean(p && evaluateDaycareEligibility(p).eligible);
}

function scoreNaturalIvCoverage(p: Pokemon, stats: readonly StatKey[]): number {
  let score = 0;
  for (const stat of stats) {
    // Strictly natural IVs — ignores hyperTrainedIvs (Plan 04B)
    if ((p.ivs?.[stat] ?? 0) === MAX_SINGLE_STAT_IV) score += 10;
  }
  return score;
}

/**
 * Realistic Genetics (Plan 04B) exact probability for a single stat:
 * - Power item locked: 100% exact 31 (no drift)
 * - Both parents natural 31, unlocked: ~72.7% exact 31, ~85.5% in 29..31
 * - One parent natural 31, unlocked: ~26% exact 31, ~31% in 29..31
 * - Neither parent 31, unlocked: ~2.7% exact 31 (recessive roll)
 */
export function computeStatProbability(
  stat: StatKey,
  parentA: Pokemon | null,
  parentB: Pokemon | null,
  lockedByPowerItem: boolean
): BreedingStatProbability {
  if (lockedByPowerItem) {
    return { stat, lockedByPowerItem: true, chanceExact31Pct: 100, chanceHigh29To31Pct: 100 };
  }
  const a31 = (parentA?.ivs?.[stat] ?? 0) === MAX_SINGLE_STAT_IV;
  const b31 = (parentB?.ivs?.[stat] ?? 0) === MAX_SINGLE_STAT_IV;
  if (a31 && b31) {
    return {
      stat,
      lockedByPowerItem: false,
      chanceExact31Pct: DUAL_PARENT_EXACT_31_PCT,
      chanceHigh29To31Pct: DUAL_PARENT_HIGH_IV_PCT
    };
  }
  if (a31 || b31) {
    return {
      stat,
      lockedByPowerItem: false,
      chanceExact31Pct: SINGLE_PARENT_EXACT_31_PCT,
      chanceHigh29To31Pct: SINGLE_PARENT_HIGH_IV_PCT
    };
  }
  return {
    stat,
    lockedByPowerItem: false,
    chanceExact31Pct: RECESSIVE_EXACT_31_PCT,
    chanceHigh29To31Pct: RECESSIVE_HIGH_IV_PCT
  };
}

interface SuggestedItemsState {
  suggestedParentAItem: ItemId | null;
  suggestedParentBItem: ItemId | null;
  readonly lockedStats: Set<StatKey>;
  readonly have: BreedingChecklistEntry[];
  readonly missing: BreedingChecklistEntry[];
}

interface SuggestedItemsContext {
  readonly parentA: Pokemon | null;
  readonly parentB: Pokemon | null;
  readonly target: BreedingPlanTarget;
  readonly inventory: Readonly<Partial<Record<ItemId, number>>>;
  readonly aHas31: boolean;
  readonly bHas31: boolean;
}

function applyEverstoneSuggestion(ctx: SuggestedItemsContext, state: SuggestedItemsState): void {
  const { targetNature } = ctx.target;
  if (!targetNature) return;

  if ((ctx.inventory.everstone ?? 0) <= 0) {
    state.missing.push({
      key: 'everstone',
      label: 'Falta Piedra Eterna',
      detail: 'Necesaria para fijar la naturaleza deseada',
      suggestedItemId: 'everstone'
    });
    return;
  }

  const aHasNature = ctx.parentA?.nature === targetNature;
  const bHasNature = ctx.parentB?.nature === targetNature;
  const preferBForPowerFreeA = aHasNature && bHasNature && ctx.aHas31 && !ctx.bHas31;

  if (aHasNature && !preferBForPowerFreeA) {
    state.suggestedParentAItem = 'everstone';
  } else if (bHasNature) {
    state.suggestedParentBItem = 'everstone';
  }

  state.have.push({
    key: 'everstone',
    label: 'Piedra Eterna disponible',
    detail:
      aHasNature || bHasNature
        ? 'Fija la naturaleza al 100% (consumible)'
        : 'Ningún padre tiene la naturaleza deseada todavía',
    suggestedItemId: 'everstone'
  });
}

function applyPowerItemSuggestion(ctx: SuggestedItemsContext, state: SuggestedItemsState): void {
  const statToLock = ctx.target.targetStats31[0];
  if (!statToLock) return;

  const powerItem = POWER_ITEM_BY_STAT[statToLock];
  const powerItemName = getItemName(powerItem);

  if ((ctx.inventory[powerItem] ?? 0) <= 0) {
    state.missing.push({
      key: `power-${statToLock}`,
      label: `Falta ${powerItemName}`,
      detail: `Equipa ${powerItemName} para asegurar 31 IV`,
      suggestedItemId: powerItem,
      suggestedStat: statToLock
    });
    return;
  }

  let lockedOnMatchingParent = false;
  if (ctx.aHas31 && !state.suggestedParentAItem) {
    state.suggestedParentAItem = powerItem;
    lockedOnMatchingParent = true;
  } else if (ctx.bHas31 && !state.suggestedParentBItem) {
    state.suggestedParentBItem = powerItem;
    lockedOnMatchingParent = true;
  }

  if (lockedOnMatchingParent) {
    state.lockedStats.add(statToLock);
  }

  state.have.push({
    key: `power-${statToLock}`,
    label: `${powerItemName} disponible`,
    detail: lockedOnMatchingParent
      ? 'Fija IV 31 al 100% sin deriva (consumible)'
      : `Falta un padre libre con IV 31 en ${statToLock.toUpperCase()} para equiparlo`,
    suggestedItemId: powerItem,
    suggestedStat: statToLock
  });
}

function assignSuggestedItems(
  parentA: Pokemon | null,
  parentB: Pokemon | null,
  target: BreedingPlanTarget,
  inventory: Readonly<Partial<Record<ItemId, number>>>
): SuggestedItemsState {
  const statToLock = target.targetStats31[0];
  const ctx: SuggestedItemsContext = {
    parentA,
    parentB,
    target,
    inventory,
    aHas31: Boolean(statToLock && (parentA?.ivs?.[statToLock] ?? 0) === MAX_SINGLE_STAT_IV),
    bHas31: Boolean(statToLock && (parentB?.ivs?.[statToLock] ?? 0) === MAX_SINGLE_STAT_IV)
  };
  const state: SuggestedItemsState = {
    suggestedParentAItem: null,
    suggestedParentBItem: null,
    lockedStats: new Set<StatKey>(),
    have: [],
    missing: []
  };

  applyEverstoneSuggestion(ctx, state);
  applyPowerItemSuggestion(ctx, state);

  return state;
}

interface BreedingRoadmapContext {
  readonly target: BreedingPlanTarget;
  readonly parentA: Pokemon | null;
  readonly parentB: Pokemon | null;
  readonly inventory: Readonly<Partial<Record<ItemId, number>>>;
  readonly money: number;
  readonly breedingCost: number;
  readonly playerClass: PlayerClassId | null;
}

function buildBreedingRoadmap(ctx: BreedingRoadmapContext): BreedingRoadmapStep[] {
  const { target, parentA, parentB, inventory, money, breedingCost, playerClass } = ctx;
  const roadmap: BreedingRoadmapStep[] = [];
  const primaryStat = target.targetStats31[0];
  const secondaryStats = target.targetStats31.slice(1);

  roadmap.push({
    stepNumber: 1,
    title: 'Reunir pareja compatible (Vigor > 0)',
    detail:
      parentA && parentB
        ? `Usá ${parentA.name} (Vigor ${getVigor(parentA)}) + ${parentB.name} (Vigor ${getVigor(parentB)}).`
        : `Conseguí un ${target.speciesId} y una pareja del mismo grupo huevo (o Ditto) con Vigor > 0.`,
    done: Boolean(parentA && parentB)
  });

  if (primaryStat) {
    const powerItem = POWER_ITEM_BY_STAT[primaryStat];
    const powerItemName = getItemName(powerItem);
    roadmap.push({
      stepNumber: roadmap.length + 1,
      title: `Asegurar IV 31 en ${primaryStat.toUpperCase()}`,
      detail: `Equipá ${powerItemName} (consumible) en el padre que tenga 31 en ${primaryStat.toUpperCase()} para heredarlo al 100% sin deriva.`,
      done: (inventory[powerItem] ?? 0) > 0
    });
  }

  if (secondaryStats.length > 0) {
    const secLabel = secondaryStats.map((s) => s.toUpperCase()).join(' / ');
    roadmap.push({
      stepNumber: roadmap.length + 1,
      title: `Sumar ${secLabel} en la siguiente cruza`,
      detail: `Si la cría sale con ${primaryStat?.toUpperCase() ?? 'el IV principal'} en 31 (Vigor 3), cruzala con una pareja que tenga 31 en ${secLabel} usando su Brazal.`,
      done: false
    });
  }

  if (target.targetNature) {
    roadmap.push({
      stepNumber: roadmap.length + 1,
      title: `Fijar naturaleza ${target.targetNature}`,
      detail: `Equipá Piedra Eterna (everstone, consumible) en el padre con naturaleza ${target.targetNature} para fijarla al 100%.`,
      done: (inventory.everstone ?? 0) > 0
    });
  }

  roadmap.push({
    stepNumber: roadmap.length + 1,
    title: `Generar huevo (₽${formatCurrency(breedingCost)})`,
    detail:
      playerClass === 'criador'
        ? 'Como Criador pagás -25% y desde Nv. 5 tenés 15% de conservar cada objeto equipado.'
        : 'Confirmá la cruza en Guardería. Ambos padres pierden 1 punto de Vigor (se retiran en 0).',
    done: Boolean(parentA && parentB && money >= breedingCost)
  });

  return roadmap;
}

export function evaluateBreedingPlan(
  target: BreedingPlanTarget,
  allPokemon: readonly (Pokemon | null)[],
  inventory: Readonly<Partial<Record<ItemId, number>>>,
  money: number,
  playerClass: PlayerClassId | null
): BreedingPlanChecklist {
  const candidates = allPokemon.filter(isEligiblePlannerParent);
  const speciesMatches = candidates.filter((p) => p.id === target.speciesId || p.id === 'ditto');

  const ranked = speciesMatches.toSorted((a, b) => {
    const scoreDiff =
      scoreNaturalIvCoverage(b, target.targetStats31) -
      scoreNaturalIvCoverage(a, target.targetStats31);
    if (scoreDiff !== 0) return scoreDiff;
    return getVigor(b) - getVigor(a);
  });

  const parentA = ranked[0] ?? null;
  let parentB: Pokemon | null = null;
  if (parentA) {
    parentB =
      ranked.find((p) => p.uid !== parentA.uid && checkCompatibility(parentA, p).level > 0) ?? null;
  }

  const breedingCost = calculateBreedingCost(parentA, parentB, playerClass);

  const have: BreedingChecklistEntry[] = [];
  const missing: BreedingChecklistEntry[] = [];

  if (parentA) {
    have.push({
      key: 'parentA',
      label: `Padre A: ${parentA.name}`,
      detail: `Vigor ${getVigor(parentA)} · Nat: ${parentA.nature}`
    });
  } else {
    missing.push({
      key: 'parentA',
      label: 'Padre A faltante',
      detail: `Buscá un ${target.speciesId} con Vigor > 0`
    });
  }

  if (parentB) {
    have.push({
      key: 'parentB',
      label: `Padre B: ${parentB.name}`,
      detail: `Vigor ${getVigor(parentB)} · Nat: ${parentB.nature}`
    });
  } else {
    missing.push({
      key: 'parentB',
      label: 'Padre B faltante',
      detail: 'Necesitás una pareja compatible (o Ditto) con Vigor > 0'
    });
  }

  const itemPlan = assignSuggestedItems(parentA, parentB, target, inventory);
  have.push(...itemPlan.have);
  missing.push(...itemPlan.missing);

  if (money >= breedingCost) {
    have.push({
      key: 'money',
      label: `Costo cubierto (₽${formatCurrency(breedingCost)})`,
      detail: playerClass === 'criador' ? 'Incluye -25% descuento Criador' : 'Saldo suficiente'
    });
  } else {
    missing.push({
      key: 'money',
      label: `Faltan ₽${formatCurrency(breedingCost - money)}`,
      detail: `Costo total: ₽${formatCurrency(breedingCost)}`
    });
  }

  const probabilities = target.targetStats31.map((stat) =>
    computeStatProbability(stat, parentA, parentB, itemPlan.lockedStats.has(stat))
  );

  const roadmap = buildBreedingRoadmap({
    target,
    parentA,
    parentB,
    inventory,
    money,
    breedingCost,
    playerClass
  });

  return {
    parentA,
    parentB,
    suggestedParentAItem: itemPlan.suggestedParentAItem,
    suggestedParentBItem: itemPlan.suggestedParentBItem,
    breedingCost,
    have,
    missing,
    probabilities,
    roadmap
  };
}
