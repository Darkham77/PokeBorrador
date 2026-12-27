import type { Ref } from 'vue';

import { NATURES } from '@/data/battle/natures';
import { requireItemId, type ItemId } from '@/data/inventory/items';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { POKEMON_DB } from '@/data/pokemon/pokemonDB';
import { rollStandardAbilitySlot } from '@/logic/breeding/breedingInheritance';
import { eggFactory } from '@/logic/breeding/eggFactory';
import {
  EGG_WAREHOUSE_MAX_CAPACITY,
  FOSSIL_CLONE_BASE_SUCCESS_CHANCE
} from '@/logic/constants/gameplay.ts';
import {
  calculateCloningCost,
  calculateCloningRerolls,
  calculateCloningShinyChance
} from '@/logic/minigames/minigameMath';
import { generateRandomIVs } from '@/logic/pokemon/pokemonUtils';
import { calculateTotalIVs } from '@/logic/pokemon/statsMath';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { formatCurrency } from '@/logic/utils/formatters';
import { useGameStore } from '@/stores/game.ts';
import { useInventoryStore } from '@/stores/inventory/inventory.ts';
import { useUIStore } from '@/stores/ui.ts';
import type { DaycareEgg } from '@/types/breeding/breeding';
import type { PokemonIVs } from '@/types/pokemon/pokemon';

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
      `No tienes suficiente dinero. Requieres ₽${formatCurrency(totalCost)} y tienes ₽${formatCurrency(gameStore.state.money)}.`,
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
  const speciesAbilities = pokemonDataProvider.getSpeciesAbilities(speciesId);
  const abilityIndex = rollStandardAbilitySlot(speciesAbilities.length);

  const egg = eggFactory.createDaycareEgg({
    species: speciesId,
    ivs: bestIVs,
    nature: randomNature,
    movesAtBirth: [],
    abilityIndex,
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
