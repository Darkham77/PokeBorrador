/**
 * src/stores/breeding/breedingStoreHelpers.ts
 *
 * Modular helper functions and calculations for the Daycare / Breeding store.
 */

import { NATURES, isNatureId } from '@/data/battle/natures.ts';
import type { NatureId } from '@/data/battle/natures.ts';
import type { ItemId } from '@/data/inventory/items.ts';
import type { PlayerClassId } from '@/data/player/playerClasses.ts';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex.ts';
import { POKEMON_DB } from '@/data/pokemon/pokemonDB.ts';
import { isEnabledPokemonId } from '@/data/system/constants.ts';
import {
  EGG_SPAWN_INTERVAL_MS,
  MAX_DAYCARE_BERRY_REDUCTION_RATIO,
  POWER_ITEM_STAT_MAP
} from '@/logic/breeding/breedingData.ts';
import {
  calculateBreedingCost,
  evaluateDaycareEligibility
} from '@/logic/breeding/breedingEngine.ts';
import {
  calculateInheritance,
  inheritNature,
  inheritMoves,
  inheritAbilitySlot,
  calculateShinyChance
} from '@/logic/breeding/breedingInheritance.ts';
import { eggFactory } from '@/logic/breeding/eggFactory.ts';
import {
  BASE_SHINY_DENOMINATOR,
  CLASS_BONUS_MIN_LEVEL,
  CRIADOR_PRESERVE_ITEM_CHANCE,
  EGG_SCANNER_MIN_CLASS_LEVEL,
  MAX_CARRIED_EGGS,
  MAX_POKEMON_VIGOR
} from '@/logic/constants/gameplay.ts';
import { getMaxVigor, getVigor } from '@/logic/pokemon/pokemonVigorHelper.ts';
import { safeStorage, LOCAL_STORAGE_KEYS } from '@/logic/utils/storage.ts';
import { getGMT3Date, getServerInstant, parseZonedTime } from '@/logic/utils/timeUtils.ts';
import type { DaycareSlot, DaycareEgg, DaycareWarehouseItem } from '@/types/breeding/breeding.ts';
import type { BreedingCompatibility, Pokemon } from '@/types/pokemon/pokemon.ts';
import type { PlayerClassState } from '@/types/system/game.ts';

// ─── Egg Timer Helpers ────────────────────────────────────────────────────────

function hasValidBreedingVigor(pokemon: Pokemon | null): boolean {
  return pokemon !== null && getMaxVigor(pokemon) > 0 && getVigor(pokemon) > 0;
}

function resolveDepositTimestamp(slot: DaycareSlot | undefined): number | null {
  const slotIso = slot?.deposited_at ?? null;
  const pokeIso = slot?.pokemon?.daycareDepositedAt ?? null;
  const slotMs = slotIso ? Temporal.Instant.from(slotIso).epochMilliseconds : null;
  const pokeMs = pokeIso ? Temporal.Instant.from(pokeIso).epochMilliseconds : null;
  if (slotMs !== null && pokeMs !== null) {
    return Math.max(slotMs, pokeMs);
  }
  return pokeMs ?? slotMs;
}

export function clampDaycareBerryReduction(
  compatibilityLevel: number,
  berryReductionMs: number
): number {
  const interval = EGG_SPAWN_INTERVAL_MS[compatibilityLevel];
  if (!interval || !Number.isFinite(berryReductionMs) || berryReductionMs <= 0) return 0;
  return Math.min(
    Math.floor(interval * MAX_DAYCARE_BERRY_REDUCTION_RATIO),
    Math.floor(berryReductionMs)
  );
}

export function calculateNextEggTime(
  compatibilityLevel: number,
  slotA: DaycareSlot | undefined,
  slotB: DaycareSlot | undefined,
  berryReductionMs = 0
): number | null {
  if (compatibilityLevel === 0) return null;
  const interval = EGG_SPAWN_INTERVAL_MS[compatibilityLevel];
  if (!interval) return null;

  if (
    !hasValidBreedingVigor(slotA?.pokemon ?? null) ||
    !hasValidBreedingVigor(slotB?.pokemon ?? null)
  ) {
    return null;
  }

  const depA = resolveDepositTimestamp(slotA);
  const depB = resolveDepositTimestamp(slotB);
  if (depA === null || depB === null) return null;

  const clampedReduction = clampDaycareBerryReduction(compatibilityLevel, berryReductionMs);

  return Math.max(depA, depB) + (interval - clampedReduction);
}

// ─── Daycare Load Helpers ─────────────────────────────────────────────────────

function loadWarehouseEggsFromLocalStorage(userId: string): DaycareEgg[] {
  const stored = safeStorage.getItem(
    `${LOCAL_STORAGE_KEYS.DAYCARE_WAREHOUSE_EGGS_PREFIX}${userId}`
  );
  if (!stored) return [];

  try {
    return JSON.parse(stored) as DaycareEgg[];
  } catch {
    return [];
  }
}

export function restoreWarehouseEggs(
  persistedWarehouse: DaycareWarehouseItem[] | undefined,
  userId: string
): DaycareEgg[] {
  // Persisted save_data warehouse is authoritative whenever present (including empty [])
  if (Array.isArray(persistedWarehouse)) {
    const validEggs = persistedWarehouse.filter(
      (e): e is DaycareEgg => 'isEgg' in e && Boolean(e.isEgg)
    );
    safeStorage.setItem(
      `${LOCAL_STORAGE_KEYS.DAYCARE_WAREHOUSE_EGGS_PREFIX}${userId}`,
      JSON.stringify(validEggs)
    );
    return validEggs;
  }

  return loadWarehouseEggsFromLocalStorage(userId);
}

function resolveSlotIndex(
  p: Pokemon,
  slots: DaycareSlot[]
): { slotIndex: number; modified: boolean } {
  if (typeof p.daycareSlot === 'number' && p.daycareSlot >= 0) {
    return { slotIndex: p.daycareSlot, modified: false };
  }
  const emptyIdx = slots.findIndex((s) => s.pokemon === null);
  const slotIndex = emptyIdx !== -1 ? emptyIdx : 0;
  p.daycareSlot = slotIndex;
  return { slotIndex, modified: true };
}

function ensureDepositTimestamp(p: Pokemon): boolean {
  if (!p.daycareDepositedAt) {
    p.daycareDepositedAt = getServerInstant().toString();
    return true;
  }
  return false;
}

export function restoreDaycareSlots(
  team: Array<Pokemon | null>,
  box: Array<Pokemon | null>,
  slots: DaycareSlot[]
): boolean {
  const all = [...team, ...box];
  const deposited = all.filter(
    (p): p is Pokemon => p !== null && p !== undefined && Boolean(p.inDaycare)
  );

  let needsSave = false;
  for (const p of deposited) {
    const { slotIndex, modified } = resolveSlotIndex(p, slots);
    if (modified) needsSave = true;
    if (ensureDepositTimestamp(p)) needsSave = true;

    slots[slotIndex] = {
      pokemon: p,
      slotIndex,
      deposited_at: p.daycareDepositedAt ?? null
    };
  }
  return needsSave;
}

// ─── Daycare Deposit Helpers ──────────────────────────────────────────────────

export interface DepositValidationResult {
  canDeposit: boolean;
  reason?: string;
  icon?: string;
}

export function validateDaycareDeposit(
  pokemon: Pokemon,
  isDebugMode: boolean
): DepositValidationResult {
  const eligibility = evaluateDaycareEligibility(pokemon, {
    checkLegality: true,
    allowUnreleased: isDebugMode
  });
  if (!eligibility.eligible) {
    if (eligibility.markIllegal) {
      pokemon.isIllegal = true;
    }
    return {
      canDeposit: false,
      reason: eligibility.reason,
      icon: '⚠️'
    };
  }

  return { canDeposit: true };
}

export interface TeamRelocationResult {
  success: boolean;
  errorReason?: string;
}

export function movePokemonFromTeamToBoxIfPresent(
  team: Array<Pokemon | null>,
  box: Array<Pokemon | null>,
  pokemonUid: string
): TeamRelocationResult {
  const teamIdx = team.findIndex((p: Pokemon | null) => p && p.uid === pokemonUid);
  if (teamIdx === -1) return { success: true };

  if (team.length <= 1) {
    return { success: false, errorReason: 'No puedes depositar a tu único Pokémon del equipo.' };
  }

  const p = team.splice(teamIdx, 1)[0];
  if (p) {
    box.push(p);
  }
  return { success: true };
}

// ─── Egg Generation Helpers ───────────────────────────────────────────────────

export function canGenerateEgg(
  isBreedingActive: boolean,
  compatLevel: number,
  slotA: DaycareSlot | undefined,
  slotB: DaycareSlot | undefined,
  nextEggEpoch: number | null,
  nowEpoch: number
): boolean {
  if (!isBreedingActive || compatLevel === 0) return false;
  if (!slotA?.pokemon || !slotB?.pokemon) return false;
  if (!nextEggEpoch || nowEpoch < nextEggEpoch) return false;
  return hasValidBreedingVigor(slotA.pokemon) && hasValidBreedingVigor(slotB.pokemon);
}

export function isEggSpeciesEligible(speciesId: PokemonSpeciesId): boolean {
  if (isEnabledPokemonId(speciesId)) return true;
  if (
    typeof globalThis.window !== 'undefined' &&
    Boolean(globalThis.__VITE_DEBUG__ || globalThis.location?.search?.includes('debug'))
  ) {
    return true;
  }
  return false;
}

export function checkParentVigorDepleted(pA: Pokemon, pB: Pokemon): boolean {
  return getVigor(pA) <= 0 || getVigor(pB) <= 0;
}

function resolveChosenNature(inheritedNature: string | null): NatureId {
  if (inheritedNature && isNatureId(inheritedNature)) return inheritedNature;
  return NATURES[Math.floor(Math.random() * NATURES.length)] || 'serious';
}

export interface GenerateEggParams {
  pA: Pokemon;
  pB: Pokemon;
  compat: BreedingCompatibility;
  playerClass: PlayerClassId | null;
  shinyMultiplier: number;
}

export function buildDaycareEgg(params: GenerateEggParams): DaycareEgg {
  const { pA, pB, compat, playerClass, shinyMultiplier } = params;
  const eggSpecies = compat.eggSpecies!;
  const itemA = pA.heldItem ?? null;
  const itemB = pB.heldItem ?? null;

  const abilityIndex = inheritAbilitySlot(pA, pB, eggSpecies);
  const breedingCost = calculateBreedingCost(pA, pB, playerClass);
  const inheritedNature = inheritNature(pA, pB, itemA, itemB);
  const chosenNature = resolveChosenNature(inheritedNature);

  const shinyChance = calculateShinyChance(pA, pB, 1 / BASE_SHINY_DENOMINATOR, shinyMultiplier);
  const isShiny = Math.random() < shinyChance;

  return eggFactory.createDaycareEgg({
    species: eggSpecies,
    motherId: compat.motherId ?? eggSpecies,
    ivs: calculateInheritance(pA, pB, itemA, itemB),
    nature: chosenNature,
    movesAtBirth: inheritMoves(pA, pB, eggSpecies),
    abilityIndex,
    isShiny,
    cost: breedingCost
  });
}

function isConsumableBreedingItem(itemId: ItemId | null | undefined): boolean {
  if (!itemId) return false;
  return (
    itemId === 'everstone' || itemId === 'destinyknot' || Object.hasOwn(POWER_ITEM_STAT_MAP, itemId)
  );
}

export function applyEggGenerationSideEffects(
  pA: Pokemon,
  pB: Pokemon,
  slotA: DaycareSlot,
  slotB: DaycareSlot,
  isoNow: string,
  playerClass: PlayerClassId | null = null,
  classLevel: number = 1,
  rand: () => number = Math.random
): { preservedItems: ItemId[] } {
  pA.vigor = Math.max(0, Math.min(MAX_POKEMON_VIGOR, getVigor(pA) - 1));
  pB.vigor = Math.max(0, Math.min(MAX_POKEMON_VIGOR, getVigor(pB) - 1));

  const preservedItems: ItemId[] = [];
  const canPreserve =
    playerClass === 'criador' && classLevel >= CLASS_BONUS_MIN_LEVEL.criador.preserveItem;
  let destinyKnotProcessed = false;

  for (const parent of [pA, pB]) {
    const held = parent.heldItem;
    if (!isConsumableBreedingItem(held) || !held) continue;

    // Destiny Knot does not stack: if both parents hold one, only process/consume the first
    if (held === 'destinyknot') {
      if (destinyKnotProcessed) continue;
      destinyKnotProcessed = true;
    }

    if (canPreserve && rand() < CRIADOR_PRESERVE_ITEM_CHANCE) {
      preservedItems.push(held);
    } else {
      parent.heldItem = null;
    }
  }

  slotA.deposited_at = isoNow;
  pA.daycareDepositedAt = isoNow;

  slotB.deposited_at = isoNow;
  pB.daycareDepositedAt = isoNow;

  return { preservedItems };
}

// ─── Egg Scanner Helpers ──────────────────────────────────────────────────────

export interface EggScanValidation {
  canScan: boolean;
  reason?: string;
  icon?: string;
}

/**
 * Compares any persisted UTC ISO timestamp or YYYY-MM-DD date string against today's game-timezone date (GMT-3).
 * Eliminates the 21:00-23:59 GMT-3 UTC date-rollover drift.
 */
export function isSameGameDay(
  storedTimestamp: string | null | undefined,
  todayGameDateStr: string = getGMT3Date().toPlainDate().toString()
): boolean {
  if (!storedTimestamp) return false;
  const trimmed = storedTimestamp.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed === todayGameDateStr;
  }
  return parseZonedTime(trimmed).toPlainDate().toString() === todayGameDateStr;
}

export function validateEggScanEligibility(
  playerClass: PlayerClassId | null,
  classLevel: number,
  lastEggScanDate?: string | null
): EggScanValidation {
  if (playerClass !== 'criador') {
    return { canScan: false, reason: 'Solo los Criadores pueden escanear huevos.', icon: '🔒' };
  }
  if (classLevel < EGG_SCANNER_MIN_CLASS_LEVEL) {
    return {
      canScan: false,
      reason: `Necesitas nivel ${EGG_SCANNER_MIN_CLASS_LEVEL} de Criador para usar el escáner.`,
      icon: '🔒'
    };
  }
  if (isSameGameDay(lastEggScanDate)) {
    return { canScan: false, reason: 'Ya has usado el escáner de IVs hoy.', icon: '⚠️' };
  }
  return { canScan: true };
}

function applyEggScan(egg: DaycareEgg, classData: PlayerClassState): void {
  if (!egg.inherited_ivs) egg.inherited_ivs = {};
  egg.inherited_ivs._scanned = true;
  classData.lastEggScanDate = getServerInstant().toString();
}

export function executeEggScan(
  egg: DaycareEgg,
  classData: PlayerClassState | undefined
): { speciesName: string; updatedClassData: PlayerClassState } {
  const effectiveClassData = classData ?? createDefaultClassData();
  applyEggScan(egg, effectiveClassData);
  const speciesName = POKEMON_DB[egg.species]?.name ?? 'Huevo';
  return { speciesName, updatedClassData: effectiveClassData };
}

function createDefaultClassData(): PlayerClassState {
  return {
    captureStreak: 0,
    longestStreak: 0,
    reputation: 0,
    blackMarketSales: 0,
    criminality: 0,
    blackMarketDaily: { date: '', items: [], purchased: [] }
  };
}

export interface CarriedEggItem {
  readonly ready?: boolean;
  readonly steps: number;
  readonly isNpc?: boolean;
}

export interface CarriedEggStats {
  readonly readyEggsCount: number;
  readonly regularEggsCount: number;
  readonly freeEggSlots: number;
  readonly crianzaBadgeValue: number;
}

/**
 * Computes carried-egg readiness, free incubator slots, and the combined Daycare badge count.
 */
export function computeCarriedEggStats(
  eggs: readonly CarriedEggItem[],
  warehouseCount: number
): CarriedEggStats {
  let readyEggsCount = 0;
  let regularEggsCount = 0;
  for (const egg of eggs) {
    if (!egg.isNpc) {
      regularEggsCount++;
    }
    if (egg.ready === true || egg.steps <= 0) {
      readyEggsCount++;
    }
  }
  const freeEggSlots = Math.max(0, MAX_CARRIED_EGGS - regularEggsCount);
  const crianzaBadgeValue =
    readyEggsCount > 0
      ? readyEggsCount
      : freeEggSlots > 0 && warehouseCount > 0
        ? Math.min(freeEggSlots, warehouseCount)
        : 0;
  return { readyEggsCount, regularEggsCount, freeEggSlots, crianzaBadgeValue };
}
