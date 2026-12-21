import type { Ref } from 'vue';

import { NATURES } from '@/data/battle/natures';
import { requireItemId, type ItemId } from '@/data/inventory/items';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { POKEMON_DB } from '@/data/pokemon/pokemonDB';
import { eggFactory } from '@/logic/breeding/eggFactory';
import {
  BREEDING_COST_LOWEST_TIER,
  BREEDING_COST_MID_LOW_TIER,
  BREEDING_COST_MID_HIGH_TIER,
  BREEDING_COST_MAXIMUM_TIER,
  BREEDING_TIER_1_MAX_PERFECT_IVS,
  BREEDING_TIER_2_MAX_PERFECT_IVS,
  BREEDING_TIER_3_MAX_PERFECT_IVS,
  CRIADOR_BREEDING_COST_MULT,
  EGG_WAREHOUSE_MAX_CAPACITY,
  FOSSIL_CLONE_BASE_SUCCESS_CHANCE,
  MAX_SINGLE_STAT_IV
} from '@/logic/constants/gameplay.ts';
import {
  calculateCloningCost,
  calculateCloningRerolls,
  calculateCloningShinyChance
} from '@/logic/minigames/minigameMath';
import { generateRandomIVs } from '@/logic/pokemon/pokemonUtils';
import { calculateTotalIVs } from '@/logic/pokemon/statsMath';
import { useGameStore } from '@/stores/game.ts';
import { useInventoryStore } from '@/stores/inventory/inventory.ts';
import { useUIStore } from '@/stores/ui.ts';
import type { DaycareEgg } from '@/types/breeding/breeding';
import type { Pokemon, PokemonIVs } from '@/types/pokemon/pokemon';

export function calculateBreedingCost(
  pA: Pokemon,
  pB: Pokemon,
  playerClass: string | null = null
): number {
  const NEAR_PERFECT_IV_MIN = MAX_SINGLE_STAT_IV - 1;
  const countPerfect = (p: Pokemon): number => {
    if (!p.ivs) return 0;
    return Object.values(p.ivs).filter((val) => val >= NEAR_PERFECT_IV_MIN).length;
  };
  const totalPerfect = countPerfect(pA) + countPerfect(pB);
  let baseCost: number;
  if (totalPerfect <= BREEDING_TIER_1_MAX_PERFECT_IVS) baseCost = BREEDING_COST_LOWEST_TIER;
  else if (totalPerfect <= BREEDING_TIER_2_MAX_PERFECT_IVS) baseCost = BREEDING_COST_MID_LOW_TIER;
  else if (totalPerfect <= BREEDING_TIER_3_MAX_PERFECT_IVS) baseCost = BREEDING_COST_MID_HIGH_TIER;
  else baseCost = BREEDING_COST_MAXIMUM_TIER;

  const DAYCARE_NON_BREEDER_PENALTY_MULT = 1.5;
  if (playerClass === 'criador') {
    return Math.round(baseCost * CRIADOR_BREEDING_COST_MULT);
  }
  if (playerClass === 'cazabichos' || playerClass === 'entrenador') {
    return Math.round(baseCost * DAYCARE_NON_BREEDER_PENALTY_MULT);
  }
  return baseCost;
}

export function executeCloneFossil(
  fossilId: ItemId,
  extraQty: number,
  warehouseEggs: Ref<DaycareEgg[]>,
  saveWarehouseEggs: () => void
): boolean {
  const gameStore = useGameStore();
  const uiStore = useUIStore();
  const inventoryStore = useInventoryStore();

  if (warehouseEggs.value.length >= EGG_WAREHOUSE_MAX_CAPACITY) {
    uiStore.notify('El almacén de huevos está lleno.', '❌');
    return false;
  }

  const count = gameStore.state.inventory[fossilId] || 0;
  const requiredFossils = 1 + extraQty;

  if (count < requiredFossils) {
    uiStore.notify(
      `No tienes suficientes fósiles. Requieres ${requiredFossils} y tienes ${count}.`,
      '❌'
    );
    return false;
  }

  const totalCost = calculateCloningCost(extraQty);
  if (gameStore.state.money < totalCost) {
    uiStore.notify(
      `No tienes suficiente dinero. Requieres ₽${totalCost.toLocaleString()} y tienes ₽${gameStore.state.money.toLocaleString()}.`,
      '💰'
    );
    return false;
  }

  const FOSSIL_SPECIES_MAP: Partial<Record<ItemId, PokemonSpeciesId>> = {
    domefossil: 'kabuto',
    helixfossil: 'omanyte',
    oldamber: 'aerodactyl'
  };

  const validFossilId = requireItemId(fossilId);
  const speciesId = FOSSIL_SPECIES_MAP[validFossilId];
  if (!speciesId) {
    uiStore.notify('Fósil no reconocido para clonar.', '❌');
    return false;
  }

  // Consume resources first
  inventoryStore.removeItem(fossilId, requiredFossils);
  gameStore.state.money -= totalCost;

  // Roll success (5% per fossil consumed)
  const successChance = FOSSIL_CLONE_BASE_SUCCESS_CHANCE * requiredFossils;
  const isSuccess = Math.random() < successChance;

  if (!isSuccess) {
    uiStore.notify('La extracción de ADN del fósil ha fallado.', '⚠️');
    gameStore.scheduleSave();
    return false;
  }

  const rolls = calculateCloningRerolls(extraQty);
  const rollIVs = (): PokemonIVs => generateRandomIVs();

  let bestIVs = rollIVs();
  let bestSum = calculateTotalIVs(bestIVs);
  for (let i = 1; i < rolls; i++) {
    const currentIVs = rollIVs();
    const currentSum = calculateTotalIVs(currentIVs);
    if (currentSum > bestSum) {
      bestIVs = currentIVs;
      bestSum = currentSum;
    }
  }

  const shinyChance = calculateCloningShinyChance(extraQty);
  const isShiny = Math.random() < shinyChance;

  const randomNature = NATURES[Math.floor(Math.random() * NATURES.length)] || 'serious';

  const egg = eggFactory.createDaycareEgg({
    species: speciesId,
    ivs: bestIVs,
    nature: randomNature,
    movesAtBirth: [],
    abilityIndex: 0,
    isShiny,
    cost: 0, // Paid upfront
    tint: 'rgba(139, 90, 43, 0.7)',
    isAncestral: true
  });

  warehouseEggs.value.push(egg);
  saveWarehouseEggs();

  uiStore.notify(
    `¡Clonación exitosa! Huevo Ancestral de ${POKEMON_DB[speciesId]?.name} creado.`,
    '🥚'
  );
  gameStore.scheduleSave();
  return true;
}
