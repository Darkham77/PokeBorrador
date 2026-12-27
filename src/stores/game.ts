import { defineStore } from 'pinia';
import { reactive, ref, shallowRef, computed, watch } from 'vue';

import { isPokemonSpeciesId, type PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { isGymId, type GymId } from '@/data/world/gyms';
import { requireMapRouteId } from '@/data/world/map-assets';
import { saveCoordinator } from '@/logic/auth/saveCoordinator.ts';
import { MAX_NOTIFICATION_HISTORY_ITEMS } from '@/logic/constants/gameplay.ts';
import { DURATION_24_HOURS_MS, BUFF_DURATION_30_MIN_MS } from '@/logic/constants/items.ts';
import { type DBRouter } from '@/logic/db/dbRouter';
import { supabase } from '@/logic/db/supabase';
import { gameBus } from '@/logic/events/gameBus.ts';
import { cloneReactive } from '@/logic/utils/cloneUtils.ts';
import { logger } from '@/logic/utils/logger';
import { safeStorage, LOCAL_STORAGE_KEYS } from '@/logic/utils/storage';
import { getGMT3Date } from '@/logic/utils/timeUtils';
import { useAuthStore } from '@/stores/auth.ts';
import { useBreedingActions } from '@/stores/game/actions/breedingActions.ts';
import { usePokemonActions } from '@/stores/game/actions/pokemonActions.ts';
import { saveSandboxLocalState } from '@/stores/game/actions/saveActionHelpers.ts';
// Actions Modules
import { useSaveActions, type UseSaveActionsReturn } from '@/stores/game/actions/saveActions.ts';
import { useTeamActions } from '@/stores/game/actions/teamActions.ts';
import { useTrainerActions } from '@/stores/game/actions/trainerActions.ts';
import { createInitialGameState } from '@/stores/gameInitialState.ts';
import type { Pokemon, PokemonStorageLocation } from '@/types/pokemon/pokemon';
import type { GameState } from '@/types/system/game';
import { GAME_UI_EVENTS, type GameStoreReadyDetail } from '@/types/system/gameEvents.ts';

export const useGameStore = defineStore('game', () => {
  const authStore = useAuthStore();
  const state: GameState = reactive(createInitialGameState());

  const db = shallowRef<DBRouter>(supabase);
  const isDataLoaded = ref(false);
  const isEngineReady = ref(false);
  const isSaveLocked = ref(false);
  const isReady = computed(() => isDataLoaded.value && isEngineReady.value);
  const isSandboxActive = ref(false);
  const realStateBackup = ref<GameState | null>(null);

  watch(isReady, (ready) => {
    if (!ready || typeof globalThis.window === 'undefined') return;
    const detail: GameStoreReadyDetail = { ready: true };
    globalThis.dispatchEvent(
      new CustomEvent<GameStoreReadyDetail>(GAME_UI_EVENTS.STORE_READY, { detail })
    );
  });

  function updateState(newData: Partial<GameState>): void {
    if (newData.team && newData.team.length > 0) newData.starterChosen = true;
    Object.assign(state, newData);
    // Standard state updates
    logger.debug('STORE', 'Game state updated.');
  }

  // --- ACTIONS INITIALIZATION ---

  // 1. Save Actions (Basics needed for others)
  const saveActions: UseSaveActionsReturn = useSaveActions(
    state,
    authStore,
    db,
    updateState,
    isSandboxActive
  );
  const {
    loadGame: rawLoad,
    save,
    scheduleSave,
    withBatchSave,
    claimAsset,
    fetchClaimQueue,
    saveBlocked,
    validationErrorDetails
  } = saveActions;

  saveCoordinator.setPreLogoutHandler(async () => {
    const store = useGameStore();
    await store.save(false, true, true);
  });

  // 2. Team Actions (Special teams management)
  const {
    autoFillPvpTeam,
    swapPvpSlot,
    reorderPvpTeam,
    removePvpSlot,
    autoFillPvpTeam6,
    swapPvp6Slot,
    reorderPvp6Team,
    removePvp6Slot,
    autoFillWarTeam,
    swapWarSlot,
    reorderWarTeam,
    setRankedTeam
  } = useTeamActions(state, scheduleSave);

  // 3. Pokemon Actions
  const {
    registerPokedex,
    chooseStarter,
    addPokemon,
    removePokemon,
    reorderTeam,
    reorderMoves,
    sendToBox,
    togglePokeTag,
    validateAll
  } = usePokemonActions(state, scheduleSave, autoFillPvpTeam, autoFillWarTeam, autoFillPvpTeam6);

  // 4. Trainer Actions
  const { addTrainerExp, checkLevelUp } = useTrainerActions(state, scheduleSave);

  // 5. Breeding Actions
  const { executeHatch } = useBreedingActions(state, scheduleSave, addPokemon);

  gameBus.on('NOTIFICATION_RECORDED', (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (detail && state) {
      if (!state.notificationHistory) {
        state.notificationHistory = [];
      }
      state.notificationHistory.push(detail);
      if (state.notificationHistory.length > MAX_NOTIFICATION_HISTORY_ITEMS) {
        state.notificationHistory.shift();
      }
      scheduleSave();
    }
  });

  // Wrapper for LoadGame to manage local state
  async function loadGame(): Promise<void> {
    const res = await rawLoad();

    if (res.success) {
      // Sync time ONLY after successful load/auth
      const { syncServerTime } = await import('@/logic/auth/timeSync');
      await syncServerTime();

      isDataLoaded.value = true;
      isEngineReady.value = true;

      // Validate all pokemon structure from DB
      validateAll();

      // Clear expired routes
      checkRouteExpirations();

      // Parallel Boot Coordinator for child stores
      if (authStore.user) {
        const { initSessionHub } = await import('@/logic/auth/sessionHub');
        initSessionHub(authStore.user.id);

        globalThis.addEventListener('pv-save-lock', () => {
          isSaveLocked.value = true;
        });

        globalThis.addEventListener('pv-save-unlock', () => {
          isSaveLocked.value = false;
        });
      }

      gameBus.emit('GAME_DATA_LOADED', { userId: authStore.user?.id });
    }
  }

  function checkRouteExpirations(): void {
    if (!state.classData) return;
    const now = Temporal.Now.instant().epochMilliseconds;

    let changed = false;

    // 1. Rocket: clear extortedRouteId when active 24h expires.
    //    Timestamp clears when FULL 24h passes (allows re-extortion).
    if (state.classData.extortedRouteTimestamp) {
      const timestamp = Number(state.classData.extortedRouteTimestamp);
      if (now - timestamp > DURATION_24_HOURS_MS) {
        logger.info('CLASS', `Extortion cooldown fully expired. Clearing.`);
        state.classData.extortedRouteId = null;
        state.classData.extortedRouteTimestamp = null;
        changed = true;
      }
    }

    // 2. Trainer: clear officialRouteId when active 30min expires.
    //    Timestamp persists for another 23.5h for the 24h cooldown.
    //    When FULL 24h passes from timestamp, clear the timestamp as well.
    if (state.classData.officialRouteTimestamp) {
      const timestamp = Number(state.classData.officialRouteTimestamp);
      if (state.classData.officialRouteId && now - timestamp > BUFF_DURATION_30_MIN_MS) {
        logger.info('CLASS', `Official route patrol finished. Clearing active ID.`);
        state.classData.officialRouteId = null;
        changed = true;
      }
      if (now - timestamp > DURATION_24_HOURS_MS) {
        // Full 24h cooldown: release timestamp to allow establishing a new route
        state.classData.officialRouteTimestamp = null;
        changed = true;
      }
    }

    if (changed) {
      scheduleSave();
    }
  }

  async function reclaimControl(): Promise<void> {
    const { reclaimControl: rawReclaim } = await import('@/logic/auth/sessionHub');
    await rawReclaim();
    isSaveLocked.value = false;
  }

  function enterSandboxMode(): void {
    if (isSandboxActive.value) return;
    realStateBackup.value = cloneReactive(state);

    // Clear current state and load sandbox save if it exists
    Object.keys(state).forEach((key) => {
      Reflect.deleteProperty(state, key);
    });

    let initialSandbox = createInitialGameState();
    const saved = safeStorage.getItem(LOCAL_STORAGE_KEYS.SANDBOX_SAVE);
    if (saved) {
      try {
        initialSandbox = JSON.parse(saved) as GameState;
      } catch (e) {
        logger.error('SANDBOX', 'Error parsing sandbox save, using initial state:', e);
      }
    }

    Object.assign(state, initialSandbox);
    isSandboxActive.value = true;
    logger.info('SANDBOX', 'Modo Sandbox activado para Test Aventura. Partida real respaldada.');
  }

  function exitSandboxMode(): void {
    if (!isSandboxActive.value) return;

    // Save sandbox state locally before exiting
    saveSandboxLocalState(state);

    // Clear and restore real save
    Object.keys(state).forEach((key) => {
      Reflect.deleteProperty(state, key);
    });

    if (realStateBackup.value) {
      Object.assign(state, realStateBackup.value);
      realStateBackup.value = null;
    } else {
      Object.assign(state, createInitialGameState());
    }

    isDataLoaded.value = false; // Reset data loaded so real save gets fetched when entering normal game
    isSandboxActive.value = false;
    logger.info('SANDBOX', 'Modo Sandbox desactivado. Partida real restaurada.');
  }

  const dailyGuardianCaptures = computed(() => {
    const today = getGMT3Date().toPlainDate().toString();
    const captures = state.guardianCaptures || {};
    return Object.entries(captures)
      .filter(([, date]) => date === today)
      .map(([mapId]) => requireMapRouteId(mapId));
  });

  const pokemonByUid = computed<
    ReadonlyMap<string, { pokemon: Pokemon; location: PokemonStorageLocation; index: number }>
  >(() => {
    const map = new Map<
      string,
      { pokemon: Pokemon; location: PokemonStorageLocation; index: number }
    >();
    if (state.team) {
      state.team.forEach((p, idx) => {
        if (p?.uid) map.set(p.uid, { pokemon: p, location: 'team', index: idx });
      });
    }
    if (state.box) {
      state.box.forEach((p, idx) => {
        if (p?.uid) map.set(p.uid, { pokemon: p, location: 'box', index: idx });
      });
    }
    return map;
  });

  const allPokemonList = computed<readonly Pokemon[]>(() => {
    const list: Pokemon[] = [];
    if (state.team) {
      for (const p of state.team) {
        if (p) list.push(p);
      }
    }
    if (state.box) {
      for (const p of state.box) {
        if (p) list.push(p);
      }
    }
    return list;
  });

  function getPokemonByUid(uid: string): Pokemon | null {
    // domain-ok: Open dynamic text or non-domain string payload
    if (!uid) return null;
    return pokemonByUid.value.get(uid)?.pokemon ?? null;
  }

  const caughtSpeciesSet = computed<ReadonlySet<PokemonSpeciesId>>(() => {
    const valid = (state.pokedex || []).filter(isPokemonSpeciesId);
    return new Set(valid);
  });

  const seenSpeciesSet = computed<ReadonlySet<PokemonSpeciesId>>(() => {
    const valid = (state.seenPokedex || []).filter(isPokemonSpeciesId);
    return new Set(valid);
  });

  function isSpeciesCaught(id: PokemonSpeciesId): boolean {
    return caughtSpeciesSet.value.has(id);
  }

  function isSpeciesSeen(id: PokemonSpeciesId): boolean {
    return seenSpeciesSet.value.has(id) || caughtSpeciesSet.value.has(id);
  }

  const defeatedGymsSet = computed<ReadonlySet<GymId>>(() => {
    const valid = (state.defeatedGyms || []).filter(isGymId);
    return new Set<GymId>(valid); // runtime-set: Fast O(1) membership lookup set
  });

  function isGymDefeated(id: GymId): boolean {
    return defeatedGymsSet.value.has(id);
  }

  // --- WATCHERS ---
  watch(
    () => state.team.length,
    (newLen, oldLen) => {
      if (newLen > oldLen) {
        if (state.pvpTeam.length < 3) autoFillPvpTeam();
        if ((state.pvpTeam6 || []).length < 6) autoFillPvpTeam6();
      }
    }
  );

  return {
    state,
    db,
    dailyGuardianCaptures,
    pokemonByUid,
    allPokemonList,
    getPokemonByUid,
    caughtSpeciesSet,
    seenSpeciesSet,
    isSpeciesCaught,
    isSpeciesSeen,
    defeatedGymsSet,
    isGymDefeated,
    updateState,
    registerPokedex,
    scheduleSave,
    withBatchSave,
    claimAsset,
    fetchClaimQueue,
    loadGame,
    save,
    isDataLoaded,
    isEngineReady,
    isReady,
    isSaveLocked,
    saveBlocked,
    validationErrorDetails,
    chooseStarter,
    addTrainerExp,
    checkLevelUp,
    reorderTeam,
    reorderPvpTeam,
    reorderPvp6Team,
    reorderWarTeam,
    reorderMoves,
    sendToBox,
    addPokemon,
    removePokemon,
    autoFillPvpTeam,
    autoFillPvpTeam6,
    swapPvpSlot,
    swapPvp6Slot,
    removePvpSlot,
    removePvp6Slot,
    setRankedTeam,
    swapWarSlot,
    togglePokeTag,
    executeHatch,
    reclaimControl,
    saveGame: save, // Alias
    enterSandboxMode,
    exitSandboxMode,
    checkRouteExpirations
  };
});

if (import.meta.env.DEV && typeof globalThis.window !== 'undefined') {
  globalThis.window.__VITE_DEBUG_GAME_STORE_RESOLVER__ = () => useGameStore();
}
