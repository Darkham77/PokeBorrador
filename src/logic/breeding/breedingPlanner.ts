import type { NatureId } from '@/data/battle/natures';
import type { ItemId } from '@/data/inventory/items';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { EGG_GROUPS } from '@/logic/breeding/breedingData';
import { CRIADOR_BREEDING_COST_MULT } from '@/logic/constants/gameplay';
import { safeStorage } from '@/logic/utils/storage';
import type { Pokemon, PokemonStatKey as StatKey } from '@/types/pokemon/pokemon';

export const MAX_SAVED_BREEDING_PLANS = 3;
export const BASE_PLANNER_BREEDING_COST = 2000;
const MAX_NATURAL_IV = 31;
const DUAL_PARENT_EXACT_31_PCT = 72.7;
const DUAL_PARENT_HIGH_IV_PCT = 85.5;
const SINGLE_PARENT_EXACT_31_PCT = 26;
const SINGLE_PARENT_HIGH_IV_PCT = 31;
const RECESSIVE_EXACT_31_PCT = 2.7;
const RECESSIVE_HIGH_IV_PCT = 8;
const BREEDING_PLANS_STORAGE_PREFIX = 'pv_breeding_plans_';

export const POWER_ITEM_BY_STAT: Readonly<Record<StatKey, ItemId>> = {
  hp: 'powerweight',
  atk: 'powerbracer',
  def: 'powerbelt',
  spa: 'powerlens',
  spd: 'powerband',
  spe: 'poweranklet'
};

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
 * Checks whether a Pokémon is eligible for MMO breeding (Plan 04B):
 * excludes vigor <= 0 and ancestral/fossil clones.
 */
export function isEligiblePlannerParent(p: Pokemon | null): p is Pokemon {
  if (!p || p.isEgg || p.isIllegal) return false;
  if (p.isAncestral) return false;
  const vigor = p.vigor ?? 0;
  return vigor > 0;
}

function shareEggGroup(a: Pokemon, b: Pokemon): boolean {
  if (a.id === 'ditto' || b.id === 'ditto') return a.id !== b.id;
  const ga = EGG_GROUPS[a.id] ?? [];
  const gb = EGG_GROUPS[b.id] ?? [];
  return ga.some((g) => g !== 'no-eggs' && gb.includes(g));
}

function scoreNaturalIvCoverage(p: Pokemon, stats: readonly StatKey[]): number {
  let score = 0;
  for (const stat of stats) {
    // Strictly natural IVs — ignores hyperTrainedIvs (Plan 04B)
    if ((p.ivs?.[stat] ?? 0) === MAX_NATURAL_IV) score += 10;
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
  const a31 = (parentA?.ivs?.[stat] ?? 0) === MAX_NATURAL_IV;
  const b31 = (parentB?.ivs?.[stat] ?? 0) === MAX_NATURAL_IV;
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

export function evaluateBreedingPlan(
  target: BreedingPlanTarget,
  allPokemon: readonly (Pokemon | null)[],
  inventory: Readonly<Partial<Record<ItemId, number>>>,
  money: number,
  playerClass: string | null
): BreedingPlanChecklist {
  const candidates = allPokemon.filter(isEligiblePlannerParent);
  const speciesMatches = candidates.filter((p) => p.id === target.speciesId || p.id === 'ditto');

  const ranked = speciesMatches.toSorted((a, b) => {
    const scoreDiff =
      scoreNaturalIvCoverage(b, target.targetStats31) -
      scoreNaturalIvCoverage(a, target.targetStats31);
    if (scoreDiff !== 0) return scoreDiff;
    return (b.vigor ?? 0) - (a.vigor ?? 0);
  });

  const parentA = ranked[0] ?? null;
  let parentB: Pokemon | null = null;
  if (parentA) {
    parentB = ranked.find((p) => p.uid !== parentA.uid && shareEggGroup(parentA, p)) ?? null;
  }

  const breedingCost = Math.round(
    BASE_PLANNER_BREEDING_COST * (playerClass === 'criador' ? CRIADOR_BREEDING_COST_MULT : 1)
  );

  const have: BreedingChecklistEntry[] = [];
  const missing: BreedingChecklistEntry[] = [];

  if (parentA) {
    have.push({
      key: 'parentA',
      label: `Padre A: ${parentA.name}`,
      detail: `Vigor ${parentA.vigor ?? 0} · Nat: ${parentA.nature}`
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
      detail: `Vigor ${parentB.vigor ?? 0} · Nat: ${parentB.nature}`
    });
  } else {
    missing.push({
      key: 'parentB',
      label: 'Padre B faltante',
      detail: 'Necesitás una pareja compatible (o Ditto) con Vigor > 0'
    });
  }

  let suggestedParentAItem: ItemId | null = null;
  let suggestedParentBItem: ItemId | null = null;
  const lockedStats = new Set<StatKey>();

  if (target.targetNature) {
    const everstoneQty = inventory.everstone ?? 0;
    if (everstoneQty > 0) {
      suggestedParentAItem = 'everstone';
      have.push({
        key: 'everstone',
        label: 'Piedra Eterna disponible',
        detail: 'Fija la naturaleza al 100% (consumible)',
        suggestedItemId: 'everstone'
      });
    } else {
      missing.push({
        key: 'everstone',
        label: 'Falta Piedra Eterna',
        detail: 'Necesaria para fijar la naturaleza deseada',
        suggestedItemId: 'everstone'
      });
    }
  }

  const statToLock = target.targetStats31[0];
  if (statToLock) {
    const powerItem = POWER_ITEM_BY_STAT[statToLock];
    if ((inventory[powerItem] ?? 0) > 0) {
      suggestedParentBItem = powerItem;
      lockedStats.add(statToLock);
      have.push({
        key: `power-${statToLock}`,
        label: `Brazal para ${statToLock.toUpperCase()}`,
        detail: 'Fija IV 31 al 100% sin deriva (consumible)',
        suggestedItemId: powerItem,
        suggestedStat: statToLock
      });
    } else {
      missing.push({
        key: `power-${statToLock}`,
        label: `Falta Brazal de ${statToLock.toUpperCase()}`,
        detail: `Equipa ${powerItem} para asegurar 31 IV`,
        suggestedItemId: powerItem,
        suggestedStat: statToLock
      });
    }
  }

  if (money >= breedingCost) {
    have.push({
      key: 'money',
      label: `Costo cubierto (₽${breedingCost.toLocaleString()})`,
      detail: playerClass === 'criador' ? 'Incluye -25% descuento Criador' : 'Saldo suficiente'
    });
  } else {
    missing.push({
      key: 'money',
      label: `Faltan ₽${(breedingCost - money).toLocaleString()}`,
      detail: `Costo total: ₽${breedingCost.toLocaleString()}`
    });
  }

  const probabilities = target.targetStats31.map((stat) =>
    computeStatProbability(stat, parentA, parentB, lockedStats.has(stat))
  );

  const roadmap: BreedingRoadmapStep[] = [];
  const primaryStat = target.targetStats31[0];
  const secondaryStats = target.targetStats31.slice(1);

  roadmap.push({
    stepNumber: 1,
    title: 'Reunir pareja compatible (Vigor > 0)',
    detail:
      parentA && parentB
        ? `Usá ${parentA.name} (Vigor ${parentA.vigor ?? 0}) + ${parentB.name} (Vigor ${parentB.vigor ?? 0}).`
        : `Conseguí un ${target.speciesId} y una pareja del mismo grupo huevo (o Ditto) con Vigor > 0.`,
    done: Boolean(parentA && parentB)
  });

  if (primaryStat) {
    const powerItem = POWER_ITEM_BY_STAT[primaryStat];
    roadmap.push({
      stepNumber: roadmap.length + 1,
      title: `Asegurar IV 31 en ${primaryStat.toUpperCase()}`,
      detail: `Equipá ${powerItem} (consumible) en el padre que tenga 31 en ${primaryStat.toUpperCase()} para heredarlo al 100% sin deriva.`,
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
    title: `Generar huevo (₽${breedingCost.toLocaleString()})`,
    detail:
      playerClass === 'criador'
        ? 'Como Criador pagás -25% y tenés 15% de conservar cada objeto equipado.'
        : 'Confirmá la cruza en Guardería. Ambos padres pierden 1 punto de Vigor (se retiran en 0).',
    done: Boolean(parentA && parentB && money >= breedingCost)
  });

  return {
    parentA,
    parentB,
    suggestedParentAItem,
    suggestedParentBItem,
    breedingCost,
    have,
    missing,
    probabilities,
    roadmap
  };
}
