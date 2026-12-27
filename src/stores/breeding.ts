import { defineStore } from 'pinia';
import { ref, computed } from 'vue';

import { getItemName, type ItemId } from '@/data/inventory/items';
import { kantoTuning } from '@/logic/adventure/croquisDebugBridge';
import {
  DAYCARE_BERRY_REDUCTION_RATIO,
  EGG_SPAWN_INTERVAL_MS,
  isDaycareBerryId,
  type DaycareBerryId
} from '@/logic/breeding/breedingData';
import { checkCompatibility } from '@/logic/breeding/breedingEngine';
import { eggFactory } from '@/logic/breeding/eggFactory';
import {
  EGG_WAREHOUSE_MAX_CAPACITY,
  MAX_CARRIED_EGGS,
  MAX_POKEMON_VIGOR
} from '@/logic/constants/gameplay';
import { gameBus } from '@/logic/events/gameBus.ts';
import { HATCH_STEP_REDUCTION_CRIADOR } from '@/logic/player/classDeploymentEngine';
import { processWalkingFriendshipStepAccumulation } from '@/logic/pokemon/friendshipLogic.ts';
import { getHatchSpeedMultiplier } from '@/logic/pokemon/pokemonFieldAbilities';
import { getMaxVigor, getVigor } from '@/logic/pokemon/pokemonVigorHelper.ts';
import { formatCurrency } from '@/logic/utils/formatters';
import { safeStorage, LOCAL_STORAGE_KEYS } from '@/logic/utils/storage.ts';
import { getServerInstant, getServerTime } from '@/logic/utils/timeUtils.ts';
import { useAuthStore } from '@/stores/auth.ts';
import { executeCloneFossil } from '@/stores/breedingActions.ts';
import { useDaycareMissionsStore } from '@/stores/daycareMissions.ts';
import { useEventStore } from '@/stores/events.ts';
import { useGameStore } from '@/stores/game.ts';
import { useInventoryStore } from '@/stores/inventory/inventory.ts';
import { usePlayerClassStore } from '@/stores/player/playerClass.ts';
import { useUIStore } from '@/stores/ui.ts';
import type { DaycareSlot, DaycareEgg, DaycareMission } from '@/types/breeding/breeding';
import type { BreedingCompatibility, Pokemon } from '@/types/pokemon/pokemon';

import {
  calculateNextEggTime,
  clampDaycareBerryReduction,
  restoreWarehouseEggs,
  restoreDaycareSlots,
  validateDaycareDeposit,
  movePokemonFromTeamToBoxIfPresent,
  canGenerateEgg,
  isEggSpeciesEligible,
  checkParentVigorDepleted,
  buildDaycareEgg,
  applyEggGenerationSideEffects,
  validateEggScanEligibility,
  executeEggScan
} from './breeding/breedingStoreHelpers.ts';

export const useBreedingStore = defineStore('breeding', () => {
  const gameStore = useGameStore();
  const uiStore = useUIStore();
  const classStore = usePlayerClassStore();
  const eventStore = useEventStore();
  const authStore = useAuthStore();
  const inventoryStore = useInventoryStore();
  const daycareMissionsStore = useDaycareMissionsStore();

  const slots = ref<DaycareSlot[]>([
    { pokemon: null, slotIndex: 0, deposited_at: null },
    { pokemon: null, slotIndex: 1, deposited_at: null }
  ]);
  const warehouseEggs = ref<DaycareEgg[]>([]);
  const isLoaded = ref(false);
  let inFlightPromise: Promise<void> | null = null;
  let isGeneratingEgg = false;
  let isApplyingBerry = false;

  const dailyMissions = computed<DaycareMission[]>({
    get: () => daycareMissionsStore.dailyMissions,
    set: (val) => {
      daycareMissionsStore.dailyMissions = val;
    }
  });
  const missionRefreshes = computed<number>({
    get: () => daycareMissionsStore.missionRefreshes,
    set: (val) => {
      daycareMissionsStore.missionRefreshes = val;
    }
  });

  // --- HELPERS & PERSISTENCE ---

  function saveWarehouseEggs(immediate = false): void {
    const userId = authStore.user?.id || 'default';
    safeStorage.setItem(
      `${LOCAL_STORAGE_KEYS.DAYCARE_WAREHOUSE_EGGS_PREFIX}${userId}`,
      JSON.stringify(warehouseEggs.value)
    );
    gameStore.state.daycareWarehouse = [...warehouseEggs.value];
    gameStore.scheduleSave(immediate ? 0 : undefined);
  }

  // --- GETTERS ---
  const isBreeding = computed(
    () => slots.value.length === 2 && !!slots.value[0]?.pokemon && !!slots.value[1]?.pokemon
  );

  const compatibility = computed<BreedingCompatibility>(() => {
    if (!isBreeding.value) {
      return { level: 0, reason: 'Deposita 2 Pokémon', sharedGroups: [] };
    }
    const p1 = slots.value[0]?.pokemon;
    const p2 = slots.value[1]?.pokemon;
    if (!p1 || !p2) return { level: 0, reason: 'Deposita 2 Pokémon', sharedGroups: [] };
    return checkCompatibility(p1, p2);
  });

  const activeBerryReductionMs = computed(() =>
    Math.max(0, gameStore.state.daycare_berry_egg_time || 0)
  );
  const effectiveBerryReductionMs = computed(() =>
    clampDaycareBerryReduction(compatibility.value.level, activeBerryReductionMs.value)
  );
  const hasActiveBerry = computed(() => activeBerryReductionMs.value > 0);
  const isWarehouseFull = computed(() => warehouseEggs.value.length >= EGG_WAREHOUSE_MAX_CAPACITY);

  const nextEggTime = computed(() => {
    return calculateNextEggTime(
      compatibility.value.level,
      slots.value[0],
      slots.value[1],
      activeBerryReductionMs.value
    );
  });

  // --- ACTIONS ---

  async function loadDaycare(force = false): Promise<void> {
    if (!force && isLoaded.value) return;
    if (inFlightPromise) return inFlightPromise;

    inFlightPromise = (async () => {
      try {
        slots.value = [
          { pokemon: null, slotIndex: 0, deposited_at: null },
          { pokemon: null, slotIndex: 1, deposited_at: null }
        ];

        const userId = authStore.user?.id || 'default';
        warehouseEggs.value = restoreWarehouseEggs(gameStore.state.daycareWarehouse, userId);
        if (gameStore.state.daycareWarehouse?.length !== warehouseEggs.value.length) {
          gameStore.state.daycareWarehouse = [...warehouseEggs.value];
          gameStore.scheduleSave();
        }

        const needsSave = restoreDaycareSlots(
          gameStore.state.team || [],
          gameStore.state.box || [],
          slots.value
        );

        let clearedStaleBerry = false;
        if (
          (!isBreeding.value || compatibility.value.level === 0) &&
          (gameStore.state.daycare_berry_egg_time || 0) > 0
        ) {
          gameStore.state.daycare_berry_egg_time = 0;
          clearedStaleBerry = true;
        }

        if (needsSave || clearedStaleBerry) {
          gameStore.scheduleSave();
        }

        // Capa 1: Check retroactively if a new egg should be generated
        await checkAndGenerateEgg();
        isLoaded.value = true;
      } finally {
        inFlightPromise = null;
      }
    })();
    return inFlightPromise;
  }

  async function deposit(pokemon: Pokemon, slotIndex: number): Promise<boolean> {
    if (slotIndex !== 0 && slotIndex !== 1) return false;
    if (slots.value[slotIndex]?.pokemon) {
      uiStore.notify('Ese espacio ya está ocupado. Retira primero al Pokémon actual.', '⚠️');
      return false;
    }

    const isDebugMode =
      typeof globalThis.window !== 'undefined' &&
      Boolean(globalThis.__VITE_DEBUG__ || globalThis.location?.search?.includes('debug'));
    const validation = validateDaycareDeposit(pokemon, isDebugMode);
    if (!validation.canDeposit) {
      uiStore.notify(validation.reason!, validation.icon || '⚠️');
      return false;
    }

    const moveResult = movePokemonFromTeamToBoxIfPresent(
      gameStore.state.team,
      gameStore.state.box,
      pokemon.uid
    );
    if (!moveResult.success) {
      uiStore.notify(moveResult.errorReason!, '⚠️');
      return false;
    }
    gameStore.autoFillPvpTeam();

    pokemon.inDaycare = true;
    pokemon.daycareSlot = slotIndex;
    if (!pokemon.daycareDepositedAt) {
      pokemon.daycareDepositedAt = getServerInstant().toString();
    }
    const now = pokemon.daycareDepositedAt;
    slots.value[slotIndex] = { pokemon, slotIndex, deposited_at: now };

    if ((gameStore.state.daycare_berry_egg_time || 0) > 0) {
      gameStore.state.daycare_berry_egg_time = 0;
    }

    uiStore.notify(`¡${pokemon.name} depositado en la Guardería!`, '🏡');
    gameStore.scheduleSave();
    return true;
  }

  function withdraw(slotIndex: number): boolean {
    const slot = slots.value[slotIndex];
    if (!slot || !slot.pokemon) return false;

    const pokemonUid = slot.pokemon.uid;
    const found = gameStore.getPokemonByUid(pokemonUid);
    if (found) {
      found.inDaycare = false;
      found.daycareSlot = undefined;
      found.daycareDepositedAt = undefined;
    } else {
      slot.pokemon.inDaycare = false;
      slot.pokemon.daycareSlot = undefined;
      slot.pokemon.daycareDepositedAt = undefined;
    }

    slots.value[slotIndex] = { pokemon: null, slotIndex, deposited_at: null };
    if ((gameStore.state.daycare_berry_egg_time || 0) > 0) {
      gameStore.state.daycare_berry_egg_time = 0;
    }

    uiStore.notify(`¡${slot.pokemon.name} retirado de la Guardería!`, '🏡');
    gameStore.scheduleSave();
    return true;
  }

  async function applyDaycareBerry(berryId: DaycareBerryId): Promise<boolean> {
    if (!isDaycareBerryId(berryId)) return false;
    if (isApplyingBerry) return false;

    isApplyingBerry = true;
    try {
      const compat = compatibility.value;
      const pA = slots.value[0]?.pokemon ?? null;
      const pB = slots.value[1]?.pokemon ?? null;

      if (!isBreeding.value || compat.level === 0 || !compat.eggSpecies || !pA || !pB) {
        uiStore.notify('Necesitas una pareja compatible en la Guardería.', '⚠️');
        return false;
      }

      if (!isEggSpeciesEligible(compat.eggSpecies)) {
        uiStore.notify('Esta especie no está habilitada para generar huevos.', '⚠️');
        return false;
      }

      if (getVigor(pA) <= 0 || getVigor(pB) <= 0) {
        uiStore.notify('Uno de los padres no tiene vigor suficiente.', '💤');
        return false;
      }

      if (isWarehouseFull.value) {
        uiStore.notify(
          `El almacén de huevos está lleno (${EGG_WAREHOUSE_MAX_CAPACITY}/${EGG_WAREHOUSE_MAX_CAPACITY}). Recoge o descarta un huevo antes de usar una baya.`,
          '⚠️'
        );
        return false;
      }

      if (hasActiveBerry.value) {
        uiStore.notify(
          'Ya aplicaste una baya en este ciclo de huevo (máximo 1 uso por ciclo).',
          '⚠️'
        );
        return false;
      }

      const targetTime = nextEggTime.value;
      if (targetTime === null) return false;

      if (getServerTime() >= targetTime) {
        await checkAndGenerateEgg();
        return false;
      }

      const stock = gameStore.state.inventory[berryId] ?? 0;
      if (stock <= 0) {
        uiStore.notify('No tienes esa baya en la mochila.', '⚠️');
        return false;
      }

      const baseInterval = EGG_SPAWN_INTERVAL_MS[compat.level];
      if (!baseInterval) return false;

      const ratio = DAYCARE_BERRY_REDUCTION_RATIO[berryId];
      const reductionMs = Math.round(baseInterval * ratio);

      inventoryStore.removeItem(berryId, 1);
      gameStore.state.daycare_berry_egg_time = reductionMs;
      gameStore.scheduleSave(0);

      uiStore.notify(
        `¡${getItemName(berryId)} aplicada! Tiempo del huevo reducido un ${Math.round(ratio * 100)}%.`,
        '⚡'
      );

      await checkAndGenerateEgg();
      return true;
    } finally {
      isApplyingBerry = false;
    }
  }

  async function checkAndGenerateEgg(): Promise<void> {
    if (isGeneratingEgg) return;
    if (warehouseEggs.value.length >= EGG_WAREHOUSE_MAX_CAPACITY) return;

    const nowEpoch = getServerTime();
    if (
      !canGenerateEgg(
        isBreeding.value,
        compatibility.value.level,
        slots.value[0],
        slots.value[1],
        nextEggTime.value,
        nowEpoch
      )
    ) {
      return;
    }

    const pA = slots.value[0]!.pokemon as Pokemon;
    const pB = slots.value[1]!.pokemon as Pokemon;
    const compat = compatibility.value;

    if (!compat.eggSpecies) {
      throw new Error('[breeding] Cannot generate an egg without a valid egg species.');
    }

    if (!isEggSpeciesEligible(compat.eggSpecies)) {
      return;
    }

    isGeneratingEgg = true;
    try {
      const egg = buildDaycareEgg({
        pA,
        pB,
        compat,
        playerClass: classStore.playerClass ?? null,
        shinyMultiplier: eventStore.globalMultipliers?.shiny ?? 1
      });

      warehouseEggs.value.push(egg);
      gameStore.state.daycare_berry_egg_time = 0;

      const isoNow = getServerInstant().toString();
      applyEggGenerationSideEffects(
        pA,
        pB,
        slots.value[0]!,
        slots.value[1]!,
        isoNow,
        classStore.playerClass ?? null,
        classStore.classLevel ?? 1
      );

      saveWarehouseEggs(true);

      uiStore.notify('¡Apareció un huevo en la Guardería!', '🥚');
      if (checkParentVigorDepleted(pA, pB)) {
        uiStore.notify(
          '¡Uno de los padres se ha quedado sin vigor! Consigue Caramelos de vigor o Restauradores de vigor para continuar criando.',
          '💤'
        );
      }
    } finally {
      isGeneratingEgg = false;
    }
  }

  function claimEgg(eggUid: string): void {
    const eggIndex = warehouseEggs.value.findIndex((e) => e.id === eggUid);
    if (eggIndex === -1) return;

    const egg = warehouseEggs.value[eggIndex];
    if (!egg) return;

    if (!gameStore.state.eggs) gameStore.state.eggs = [];

    // Slot limit: max 6 regular eggs. Slot 7 is reserved for NPC quest eggs only.
    const regularEggs = gameStore.state.eggs.filter((e) => !e.isNpc);
    if (regularEggs.length >= MAX_CARRIED_EGGS) {
      uiStore.notify(
        `Tu incubadora está llena. Puedes llevar un máximo de ${MAX_CARRIED_EGGS} huevos.`,
        '🥚'
      );
      return;
    }

    if (gameStore.state.money < egg.cost) {
      uiStore.notify(`No tienes suficiente dinero (₽${formatCurrency(egg.cost)}).`, '💰');
      return;
    }

    const eggToPush = eggFactory.createPokemonEgg({
      species: egg.species,
      steps: egg.steps,
      ivs: egg.ivs,
      nature: egg.nature,
      movesAtBirth: egg.movesAtBirth,
      abilitySlot: egg.abilityIndex,
      isShiny: egg.isShiny,
      tint: egg.tint,
      isAncestral: egg.isAncestral
    });
    gameStore.state.eggs.push(eggToPush);
    gameStore.state.money -= egg.cost;
    warehouseEggs.value.splice(eggIndex, 1);
    saveWarehouseEggs(true);

    uiStore.notify('¡Huevo recogido! Camina para eclosionarlo.', '🥚');
  }

  function scanEgg(eggUid: string): void {
    const classLevel = gameStore.state.classLevel ?? 1;
    const validation = validateEggScanEligibility(
      classStore.playerClass ?? null,
      classLevel,
      gameStore.state.classData?.lastEggScanDate
    );
    if (!validation.canScan) {
      uiStore.notify(validation.reason ?? '', validation.icon ?? '🔒');
      return;
    }

    const egg = warehouseEggs.value.find((e) => e.id === eggUid);
    if (!egg || !egg.ivs) return;

    const { speciesName, updatedClassData } = executeEggScan(egg, gameStore.state.classData);
    gameStore.state.classData = updatedClassData;

    saveWarehouseEggs();
    uiStore.notify(`¡Huevo de ${speciesName} escaneado!`, '🔍');
    gameStore.scheduleSave();
  }

  function checkDailyReset(): void {
    daycareMissionsStore.checkDailyReset();
  }

  function regenerateMissions(dateStr: string): void {
    daycareMissionsStore.regenerateMissions(dateStr);
  }

  function refreshMissions(): void {
    daycareMissionsStore.refreshMissions();
  }

  function completeMission(missionIndex: number, pokemonUid: string): void {
    daycareMissionsStore.completeMission(missionIndex, pokemonUid);
  }

  function addWalkingSteps(rawSteps: number): void {
    if (!Number.isFinite(rawSteps) || rawSteps <= 0) return;
    const addedSteps = Math.floor(rawSteps);
    if (addedSteps <= 0) return;

    // 1. Process team walking friendship step accumulation directly on companion (per-Pokemon)
    processWalkingFriendshipStepAccumulation({
      team: gameStore.state.team,
      addedSteps,
      notifyFn: uiStore.notify
    });

    const hatchMult = getHatchSpeedMultiplier(gameStore.state.team);
    const criadorBonus =
      gameStore.state.playerClass === 'criador' ? 1 / (1 - HATCH_STEP_REDUCTION_CRIADOR) : 1;
    const debugSpeedMult = Math.max(0, kantoTuning.eggHatchSpeedPct) / 100;
    const reduction = addedSteps * hatchMult * criadorBonus * debugSpeedMult;

    const eggs = gameStore.state.eggs || [];
    if (eggs.length === 0) {
      gameStore.scheduleSave();
      return;
    }

    let newlyReady = false;
    eggs.forEach((egg) => {
      if (!egg.ready && egg.steps > 0) {
        egg.steps = Math.max(0, egg.steps - reduction);
        if (egg.steps === 0) {
          egg.ready = true;
          newlyReady = true;
        }
      }
    });

    if (newlyReady) {
      uiStore.notify('¡Un Huevo Pokémon está listo para eclosionar!', '🐣');
    }
    gameStore.scheduleSave();
  }

  function deleteEgg(eggUid: string): void {
    const idx = warehouseEggs.value.findIndex((e) => e.id === eggUid);
    if (idx !== -1) {
      warehouseEggs.value.splice(idx, 1);
      saveWarehouseEggs(true);
    }
  }

  function cloneFossil(fossilId: ItemId, extraQty: number): boolean {
    return executeCloneFossil(fossilId, extraQty, warehouseEggs, saveWarehouseEggs);
  }

  const handleCriadorVigor = (): void => {
    const healthyParents = slots.value.filter((s) => s && s.pokemon);
    if (healthyParents.length > 0) {
      const chosenSlot = healthyParents[Math.floor(Math.random() * healthyParents.length)];
      if (chosenSlot && chosenSlot.pokemon) {
        const parent = chosenSlot.pokemon;
        const maxVig = getMaxVigor(parent);
        if (maxVig <= 0 || parent.isAncestral) return;
        const prevVigor = getVigor(parent);
        const VIGOR_RECOVERY_BONUS = 5;
        parent.vigor = Math.min(
          maxVig,
          Math.min(MAX_POKEMON_VIGOR, prevVigor + VIGOR_RECOVERY_BONUS)
        );
        if (prevVigor === 0 && parent.vigor > 0) {
          const resetIso = getServerInstant().toString();
          parent.daycareDepositedAt = resetIso;
          chosenSlot.deposited_at = resetIso;
        }
        useUIStore().notify(
          `¡Eclosión Vigorosa! Su progenitor ${parent.name} recuperó +${VIGOR_RECOVERY_BONUS} de vigor.`,
          '❤️'
        );
      }
    }
  };
  gameBus.on('CRIADOR_ECLOSION_VIGOR', handleCriadorVigor);

  return {
    slots,
    warehouseEggs,
    dailyMissions,
    missionRefreshes,
    isBreeding,
    compatibility,
    activeBerryReductionMs,
    effectiveBerryReductionMs,
    hasActiveBerry,
    isWarehouseFull,
    nextEggTime,
    loadDaycare,
    deposit,
    withdraw,
    applyDaycareBerry,
    claimEgg,
    checkDailyReset,
    refreshMissions,
    regenerateMissions,
    completeMission,
    addWalkingSteps,
    scanEgg,
    checkAndGenerateEgg,
    deleteEgg,
    cloneFossil,
    saveWarehouseEggs
  };
});

if (import.meta.env.DEV && typeof globalThis.window !== 'undefined') {
  globalThis.window.__VITE_DEBUG_BREEDING_STORE_RESOLVER__ = () => useBreedingStore();
}
