import gsap from 'gsap';
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';

import { DEFAULT_PLAYER_CLASS, isPlayerClassId } from '@/data/player/playerClasses';
import { requireMapRouteId, type MapRouteId } from '@/data/world/map-assets';
import { MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import { setLatestCommittedSaveId } from '@/logic/auth/saveService';
import { gameBus } from '@/logic/events/gameBus';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { logger } from '@/logic/utils/logger';
import { safeStorage } from '@/logic/utils/storage';
import { getGMT3Date, getServerInstant } from '@/logic/utils/timeUtils';
import {
  getCurrentGuardianWindow,
  msUntilNextGuardianWindow,
  type GlobalGuardianSpawn
} from '@/logic/war/guardianEngine';
import {
  getWeekId,
  getPreviousWeekId,
  isDisputePhase,
  type WarEventType
} from '@/logic/war/warEngine';
import { useAuthStore } from '@/stores/auth.ts';
import { useGameStore } from '@/stores/game.ts';
import { useRadioStore } from '@/stores/radio.ts';
import { useUIStore } from '@/stores/ui.ts';
import type { ActiveWarDefenderInfo } from '@/types/pokemon/encounters';
import type { Pokemon } from '@/types/pokemon/pokemon';
import {
  requireFactionId,
  requireGenderId,
  requireISODateKey,
  FACTION_IDS,
  type FactionId,
  type ISODateKey
} from '@/types/system/game';
import type { DominanceInfo } from '@/types/system/stores';

import {
  parsePointsToDominance,
  parseGlobalGuardianSpawnRow,
  mergeSettledWinners,
  fetchUserWeeklyProgress,
  registerGuardianLockout,
  resolveRewardPoints,
  formatWeeklyRewardNotification,
  type WarPointsRecord,
  type DominanceRecord
} from './war/warStoreHelpers.ts';

export const WAR_WINNER_FACTIONS = [...FACTION_IDS, 'tie'] as const;
export type WarWinnerFaction = (typeof WAR_WINNER_FACTIONS)[number];

export interface WarDefenderRow {
  id: string | number;
  user_id: string;
  map_id: string;
  faction: string;
  pokemon_uid: string;
  pokemon_data: string | Pokemon | null;
  wins_count: number;
  slot_index?: number;
}

function getTodayISODateKey(): ISODateKey {
  return requireISODateKey(getGMT3Date().toPlainDate().toString());
}

const DOMINANCE_CACHE_TTL_MS = 60 * 1000;

export const useWarStore = defineStore('war', () => {
  const gameStore = useGameStore();
  const authStore = useAuthStore();
  const uiStore = useUIStore();

  const faction = ref<FactionId | null>(null);
  const warCoins = ref(0);
  const weeklyPoints = ref(0);
  const weeklyPointsByMap = ref<Partial<Record<MapRouteId, number>>>({});
  const mapDominance = ref<Partial<Record<MapRouteId, DominanceInfo>>>({});
  const dailyGuardianCaptures = ref<MapRouteId[]>([]);
  const myWeeklyDefenders = ref<WarDefenderRow[]>([]);
  const activeGuardian = ref<GlobalGuardianSpawn | null>(null);
  const claimedGuardianSpawnIds = ref<string[]>([]);
  const lastBroadcastedGuardianSpawnId = ref<string | null>(null);
  const isLoading = ref(false);
  const isLoaded = ref(false);
  let inFlightPromise: Promise<void> | null = null;
  let guardianRotationTimer: gsap.core.Tween | null = null;
  let guardianChannel: { unsubscribe?: () => unknown } | null = null;
  let guardianRealtimeSubscribed = false;
  let cycleListenerBound = false;
  let dominanceCache: {
    fetchedAtMs: number;
    weekId: string;
    isDispute: boolean;
    userId: string | null;
  } | null = null;

  // Reactive engine-based state anchored to server clock and GAME_CYCLE_TICK
  const cycleTick = ref(0);
  const currentWeekId = computed(() =>
    cycleTick.value >= 0 ? getWeekId(getServerInstant()) : getWeekId(getServerInstant())
  );
  const isDisputeActive = computed(() =>
    cycleTick.value >= 0 ? isDisputePhase(getServerInstant()) : isDisputePhase(getServerInstant())
  );

  function getLastBroadcastKey(): string {
    return `pokevicio_last_guardian_spawn_${authStore.user?.id ?? 'anon'}`;
  }

  function invalidateDominanceCache(): void {
    dominanceCache = null;
  }

  function announceGuardianIfNew(spawn: GlobalGuardianSpawn, force = false): void {
    const storageKey = getLastBroadcastKey();
    const persisted = safeStorage.getItem(storageKey);
    if (!force && (lastBroadcastedGuardianSpawnId.value === spawn.id || persisted === spawn.id)) {
      lastBroadcastedGuardianSpawnId.value = spawn.id;
      return;
    }
    lastBroadcastedGuardianSpawnId.value = spawn.id;
    safeStorage.setItem(storageKey, spawn.id);

    const speciesData = pokemonDataProvider.getPokemonData(spawn.speciesId);
    const routeData = MAPS_BY_ROUTE_ID[spawn.mapId];
    if (!speciesData?.name) {
      throw new Error(`[warStore] Unknown guardian speciesId: ${spawn.speciesId}`);
    }
    if (!routeData?.name) {
      throw new Error(`[warStore] Unknown guardian mapId: ${spawn.mapId}`);
    }
    const radioStore = useRadioStore();
    radioStore.broadcast({
      kind: 'guardian',
      speciesName: speciesData.name,
      routeName: routeData.name
    });
  }

  function scheduleNextGuardianRotation(): void {
    if (guardianRotationTimer !== null) {
      guardianRotationTimer.kill();
      guardianRotationTimer = null;
    }
    const delaySec = Math.max(1, msUntilNextGuardianWindow(getServerInstant()) / 1000);
    guardianRotationTimer = gsap.delayedCall(delaySec, () => {
      guardianRotationTimer = null;
      void syncActiveGuardian();
    });
  }

  function subscribeGuardianRealtime(): void {
    if (guardianRealtimeSubscribed || !gameStore.db) return;
    const channel = gameStore.db.channel?.('global-guardian-spawns');
    if (!channel) return;
    guardianChannel = channel;
    guardianRealtimeSubscribed = true;
    channel
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'guardian_spawns' },
        (payload: { new?: unknown }) => {
          const spawn = parseGlobalGuardianSpawnRow(payload?.new);
          if (!spawn) return;
          const currentWindow = getCurrentGuardianWindow(getServerInstant());
          if (spawn.id !== currentWindow.spawnKey) return;
          activeGuardian.value = spawn;
          announceGuardianIfNew(spawn);
          scheduleNextGuardianRotation();
        }
      )
      .subscribe();
  }

  const onCycleTick = (): void => {
    cycleTick.value += 1;
    invalidateDominanceCache();
    void fetchMapDominance(true);
    void syncActiveGuardian();
    void returnExpiredWarDefenders();
  };

  function bindCycleListener(): void {
    if (cycleListenerBound) return;
    cycleListenerBound = true;
    gameBus.on('GAME_CYCLE_TICK', onCycleTick);
    gameBus.on('AUTH_LOGOUT', resetAndUnbind);
  }

  function resetAndUnbind(): void {
    if (guardianRotationTimer !== null) {
      guardianRotationTimer.kill();
      guardianRotationTimer = null;
    }
    if (guardianChannel?.unsubscribe) {
      void guardianChannel.unsubscribe();
    }
    guardianChannel = null;
    guardianRealtimeSubscribed = false;
    if (cycleListenerBound) {
      gameBus.off('GAME_CYCLE_TICK', onCycleTick);
      gameBus.off('AUTH_LOGOUT', resetAndUnbind);
      cycleListenerBound = false;
    }
    faction.value = null;
    warCoins.value = 0;
    weeklyPoints.value = 0;
    weeklyPointsByMap.value = {};
    mapDominance.value = {};
    dailyGuardianCaptures.value = [];
    myWeeklyDefenders.value = [];
    activeGuardian.value = null;
    claimedGuardianSpawnIds.value = [];
    lastBroadcastedGuardianSpawnId.value = null;
    dominanceCache = null;
    isLoaded.value = false;
    inFlightPromise = null;
  }

  async function syncActiveGuardian(forceBroadcast = false): Promise<GlobalGuardianSpawn | null> {
    if (!gameStore.db || !authStore.user) return null;
    const { data, error } = await gameStore.db.rpc('get_or_create_active_guardian', {});
    if (error) {
      logger.warn('WarStore', `get_or_create_active_guardian failed: ${JSON.stringify(error)}`);
      return null;
    }
    const finalSpawn = parseGlobalGuardianSpawnRow(data);
    if (!finalSpawn) return null;
    activeGuardian.value = finalSpawn;
    announceGuardianIfNew(finalSpawn, forceBroadcast);
    scheduleNextGuardianRotation();
    return finalSpawn;
  }

  interface ReturnedDefenderPayload {
    pokemon_uid?: string;
    returned_to?: string;
    pokemon?: unknown;
  }

  function removePokemonFromLocalState(pokemonUid: string): void {
    if (Array.isArray(gameStore.state.team)) {
      gameStore.state.team = gameStore.state.team.filter((p) => !(p && p.uid === pokemonUid));
    }
    if (Array.isArray(gameStore.state.box)) {
      gameStore.state.box = gameStore.state.box.filter((p) => !(p && p.uid === pokemonUid));
    }
  }

  function insertReturnedPokemonLocally(rawPoke: unknown, target: 'team' | 'box'): boolean {
    const parsed = typeof rawPoke === 'string' ? (JSON.parse(rawPoke) as Pokemon) : rawPoke;
    if (!parsed || typeof parsed !== 'object' || !('uid' in parsed)) return false;
    const cleanPoke: Pokemon = { ...(parsed as Pokemon) };
    if (!cleanPoke.uid) return false;
    delete cleanPoke.onDefense;
    const inTeam = (gameStore.state.team ?? []).some((p) => p?.uid === cleanPoke.uid);
    const inBox = (gameStore.state.box ?? []).some((p) => p?.uid === cleanPoke.uid);
    if (inTeam || inBox) return false;
    const MAX_TEAM_SIZE = 6;
    if (target === 'team' && (gameStore.state.team?.length ?? 0) < MAX_TEAM_SIZE) {
      gameStore.state.team = [...(gameStore.state.team ?? []), cleanPoke];
    } else {
      gameStore.state.box = [...(gameStore.state.box ?? []), cleanPoke];
    }
    return true;
  }

  function applyReturnedDefenders(
    returned: ReturnedDefenderPayload[] | undefined,
    lastSaveId?: string | null
  ): number {
    let insertedCount = 0;
    for (const item of returned ?? []) {
      if ((item.returned_to === 'team' || item.returned_to === 'box') && item.pokemon) {
        if (insertReturnedPokemonLocally(item.pokemon, item.returned_to)) {
          insertedCount++;
        }
      }
    }
    if (lastSaveId) {
      setLatestCommittedSaveId(lastSaveId);
    }
    if (insertedCount > 0) {
      const label = insertedCount === 1 ? 'defensor regresó' : 'defensores regresaron';
      uiStore.notify(`${insertedCount} ${label} a tu equipo/PC.`, '🛡️');
    }
    return insertedCount;
  }

  async function returnExpiredWarDefenders(): Promise<void> {
    if (!authStore.user || !gameStore.db) return;
    const { data, error } = await gameStore.db.rpc('return_expired_war_defenders', {});
    if (error) {
      logger.warn('WarStore', `return_expired_war_defenders failed: ${JSON.stringify(error)}`);
      return;
    }
    const res = data as {
      ok?: boolean;
      returned?: ReturnedDefenderPayload[];
      last_save_id?: string | null;
    } | null;
    if (!res?.ok) return;
    applyReturnedDefenders(res.returned, res.last_save_id);
  }

  /**
   * Loads all war-related data for the current session.
   * Handles Global vs Local instance isolation via gameStore.db (DBRouter).
   */
  async function loadWarData(force = false): Promise<void> {
    if (!force && isLoaded.value) return;
    if (inFlightPromise) return inFlightPromise;

    bindCycleListener();
    isLoading.value = true;
    inFlightPromise = (async () => {
      try {
        faction.value = gameStore.state.faction || null;

        // 1. Settle & claim previous week rewards atomically via RPC
        await distributeWeeklyWarCoins();

        // 2. Load individual weekly progress & authoritative war_coins balance
        if (authStore.user && gameStore.db) {
          const today = getTodayISODateKey();
          const progress = await fetchUserWeeklyProgress(
            gameStore.db,
            authStore.user.id,
            currentWeekId.value,
            today
          );
          weeklyPoints.value = progress.weeklyPoints;
          weeklyPointsByMap.value = progress.weeklyPointsByMap;
          dailyGuardianCaptures.value = progress.guardianRoutes;
          const syncedCaptures: Partial<Record<MapRouteId, ReturnType<typeof getTodayISODateKey>>> =
            {};
          for (const route of progress.guardianRoutes) {
            syncedCaptures[route] = today;
          }
          gameStore.state.guardianCaptures = syncedCaptures;
          claimedGuardianSpawnIds.value = progress.guardianSpawnIds;
          warCoins.value = progress.warCoinsBalance;
          gameStore.state.warCoins = progress.warCoinsBalance;
          await returnExpiredWarDefenders();
        }

        // 3. Load Dominance Data & Sync Global Active Guardian
        await fetchMapDominance();
        await syncActiveGuardian();
        subscribeGuardianRealtime();
        isLoaded.value = true;
      } finally {
        isLoading.value = false;
        inFlightPromise = null;
      }
    })();
    return inFlightPromise;
  }

  /**
   * Adds war points for the current faction via hardened server-side RPC.
   */
  async function addPoints(
    mapId: MapRouteId,
    eventType: WarEventType,
    success: boolean,
    customPoints?: number
  ): Promise<number> {
    const routeId = requireMapRouteId(mapId);
    if (!faction.value || !isDisputeActive.value || !gameStore.db) return 0;

    const expectedPts = resolveRewardPoints(eventType, success, customPoints);
    if (expectedPts <= 0) return 0;

    const { data, error } = await gameStore.db.rpc('add_war_points', {
      p_map_id: routeId,
      p_event_type: eventType
    });

    if (error) {
      logger.warn('WarStore', `add_war_points failed: ${JSON.stringify(error)}`);
      return 0;
    }

    const res = data as {
      points_added?: unknown;
      coins_added?: unknown;
      balance?: unknown;
    } | null;
    const added = Math.max(0, Number(res?.points_added ?? 0));
    if (added <= 0) {
      logger.warn('WarStore', `add_war_points skipped on ${routeId} (${eventType})`, data);
      return 0;
    }

    weeklyPoints.value += added;
    weeklyPointsByMap.value[routeId] = (weeklyPointsByMap.value[routeId] ?? 0) + added;
    uiStore.notify(`+${added} PT de guerra`, '🚩');

    const coinsAdded = Math.max(0, Number(res?.coins_added ?? 0));
    if (typeof res?.balance === 'number') {
      warCoins.value = res.balance;
      gameStore.state.warCoins = res.balance;
    }
    if (coinsAdded > 0) {
      const coinSuffix = coinsAdded > 1 ? 's' : '';
      uiStore.notify(`¡Ganaste ${coinsAdded} Moneda${coinSuffix} de Guerra!`, '⚡');
    }

    await fetchMapDominance(true);
    return added;
  }

  /**
   * Assigns or changes the player's faction atomically via server RPC.
   */
  async function chooseFaction(newFaction: string): Promise<boolean> {
    const resolvedFaction = requireFactionId(newFaction);
    if (!authStore.user || !gameStore.db) return false;

    if (faction.value && faction.value !== resolvedFaction) {
      await gameStore.save(false);
    }
    const { data, error } = await gameStore.db.rpc('change_player_faction', {
      p_new_faction: resolvedFaction
    });
    const res = data as {
      ok?: boolean;
      error?: string;
      faction?: FactionId;
      money?: number;
      returned?: ReturnedDefenderPayload[];
      last_save_id?: string;
    } | null;

    if (error || !res?.ok) {
      uiStore.notify(res?.error || 'No se pudo cambiar de facción.', '⛔');
      return false;
    }

    if (typeof res.money === 'number') {
      gameStore.state.money = res.money;
    }
    if (faction.value && faction.value !== resolvedFaction) {
      weeklyPoints.value = 0;
      weeklyPointsByMap.value = {};
    }
    applyReturnedDefenders(res.returned, res.last_save_id);
    faction.value = resolvedFaction;
    gameStore.state.faction = resolvedFaction;
    invalidateDominanceCache();
    uiStore.notify(
      `¡Ahora eres parte del Team ${resolvedFaction === 'union' ? 'Unión' : 'Poder'}!`,
      '⚔️'
    );
    return true;
  }

  /**
   * Records a guardian capture or defeat atomically via `claim_guardian` RPC.
   */
  async function claimGuardian(
    mapId: MapRouteId,
    isDefeat = false,
    explicitSpawnId?: string
  ): Promise<void> {
    const routeId = requireMapRouteId(mapId);
    const today = getTodayISODateKey();
    const spawnId =
      explicitSpawnId ||
      (activeGuardian.value && activeGuardian.value.mapId === routeId
        ? activeGuardian.value.id
        : null);

    if (!authStore.user || !gameStore.db || !spawnId) return;

    const { data, error } = await gameStore.db.rpc('claim_guardian', {
      p_spawn_id: spawnId,
      p_is_defeat: isDefeat
    });

    if (error) {
      logger.warn('WarStore', `claim_guardian failed: ${JSON.stringify(error)}`);
      return;
    }
    const result = data as {
      success?: boolean;
      points_added?: unknown;
      coins_added?: unknown;
      balance?: unknown;
    } | null;
    if (!result?.success) return;

    registerGuardianLockout(gameStore.state, dailyGuardianCaptures.value, routeId, today);
    if (!claimedGuardianSpawnIds.value.includes(spawnId)) {
      claimedGuardianSpawnIds.value.push(spawnId);
    }

    const ptsAwarded = Math.max(0, Number(result.points_added ?? 0));
    const coinsAdded = Math.max(0, Number(result.coins_added ?? 0));
    if (typeof result.balance === 'number') {
      warCoins.value = result.balance;
      gameStore.state.warCoins = result.balance;
    }
    if (ptsAwarded > 0) {
      weeklyPoints.value += ptsAwarded;
      weeklyPointsByMap.value[routeId] = (weeklyPointsByMap.value[routeId] ?? 0) + ptsAwarded;
      await fetchMapDominance(true);
    }
    if (coinsAdded > 0) {
      const coinSuffix = coinsAdded > 1 ? 's' : '';
      uiStore.notify(`¡Ganaste ${coinsAdded} Moneda${coinSuffix} de Guerra!`, '⚡');
    }
    const actionText = isDefeat ? 'Derrotado' : 'Capturado';
    uiStore.notify(`¡Guardián ${actionText}! +${ptsAwarded} PT.`, '🏆');
  }

  /**
   * Fetches the current dominance state with low-DB caching.
   */
  async function fetchMapDominance(force = false): Promise<void> {
    if (!gameStore.db) return;

    const nowMs = getServerInstant().epochMilliseconds;
    const weekId = currentWeekId.value;
    const isDispute = isDisputeActive.value;
    const userId = authStore.user?.id ?? null;

    if (!force && dominanceCache) {
      const sameScope =
        dominanceCache.weekId === weekId &&
        dominanceCache.isDispute === isDispute &&
        dominanceCache.userId === userId;
      if (sameScope) {
        if (!isDispute) return;
        if (nowMs - dominanceCache.fetchedAtMs < DOMINANCE_CACHE_TTL_MS) return;
      }
    }

    const MAX_WAR_DOMINANCE_LIMIT = 500;
    const { data: points, error: pointsError } = await gameStore.db
      .from('war_points')
      .select('map_id, faction, points')
      .eq('week_id', weekId)
      .limit(MAX_WAR_DOMINANCE_LIMIT);

    if (pointsError) return;

    const newDom = parsePointsToDominance(points as WarPointsRecord[] | null);

    if (!isDispute) {
      const { data: dom, error: domError } = await gameStore.db
        .from('war_dominance')
        .select('map_id, winner_faction')
        .eq('week_id', weekId)
        .limit(MAX_WAR_DOMINANCE_LIMIT);

      if (domError) return;
      mergeSettledWinners(newDom, dom as DominanceRecord[] | null);
    }

    mapDominance.value = newDom;
    dominanceCache = { fetchedAtMs: nowMs, weekId, isDispute, userId };
  }

  /**
   * Atomically settles & claims weekly War Coins (milestones + victory bonus + defense wins).
   */
  async function distributeWeeklyWarCoins(): Promise<void> {
    if (!authStore.user || !gameStore.db) return;

    const prevWeek = getPreviousWeekId(getServerInstant());
    const { data, error } = await gameStore.db.rpc('claim_weekly_war_rewards', {
      p_week_id: prevWeek
    });
    if (error) {
      logger.warn('WarStore', `claim_weekly_war_rewards failed: ${JSON.stringify(error)}`);
      return;
    }
    const res = data as {
      ok?: boolean;
      milestone_coins?: number;
      victory_bonus?: number;
      defender_coins?: number;
      coins_added?: number;
      balance?: number;
      returned?: ReturnedDefenderPayload[];
      last_save_id?: string | null;
    } | null;
    if (!res?.ok) return;

    applyReturnedDefenders(res.returned, res.last_save_id);

    if (typeof res.balance === 'number') {
      warCoins.value = res.balance;
      gameStore.state.warCoins = res.balance;
    }
    const added = Number(res.coins_added ?? 0);
    if (added > 0) {
      uiStore.notify(
        formatWeeklyRewardNotification(
          Number(res.milestone_coins ?? 0),
          Number(res.victory_bonus ?? 0),
          added,
          Number(res.defender_coins ?? 0)
        ),
        '🎁'
      );
    }
  }

  async function fetchAllMyDefenders(): Promise<WarDefenderRow[]> {
    if (!authStore.user || !gameStore.db) return [];
    const { data, error } = await gameStore.db
      .from('war_defenders')
      .select('id, user_id, map_id, faction, pokemon_uid, pokemon_data, wins_count, slot_index')
      .eq('user_id', authStore.user.id)
      .eq('week_id', currentWeekId.value)
      .is('returned_at', null)
      .order('map_id', { ascending: true })
      .order('slot_index', { ascending: true });
    if (error || !Array.isArray(data)) return [];
    const rows = data as WarDefenderRow[];
    myWeeklyDefenders.value = rows;
    return rows;
  }

  async function fetchMyRouteDefenders(mapId: MapRouteId): Promise<WarDefenderRow[]> {
    if (!authStore.user || !gameStore.db) return [];
    const { data, error } = await gameStore.db
      .from('war_defenders')
      .select('id, user_id, map_id, faction, pokemon_uid, pokemon_data, wins_count, slot_index')
      .eq('user_id', authStore.user.id)
      .eq('week_id', currentWeekId.value)
      .eq('map_id', mapId)
      .is('returned_at', null)
      .order('slot_index', { ascending: true });
    if (error || !Array.isArray(data)) return [];
    return data as WarDefenderRow[];
  }

  async function assignDefender(mapId: MapRouteId, pokemonUid: string): Promise<boolean> {
    if (!authStore.user || !gameStore.db) return false;
    await gameStore.save(false);
    const { data, error } = await gameStore.db.rpc('assign_war_defender', {
      p_map_id: mapId,
      p_pokemon_uid: pokemonUid
    });
    const res = data as { ok?: boolean; error?: string; last_save_id?: string } | null;
    if (error || !res?.ok) {
      uiStore.notify(res?.error || 'No se pudo asignar el defensor.', '⚠️');
      return false;
    }
    removePokemonFromLocalState(pokemonUid);
    if (res.last_save_id) setLatestCommittedSaveId(res.last_save_id);
    uiStore.notify('¡Defensor asignado a la ruta! (Salió de tu equipo/PC)', '🛡️');
    return true;
  }

  async function removeDefender(mapId: MapRouteId, pokemonUid: string): Promise<boolean> {
    if (!authStore.user || !gameStore.db) return false;
    await gameStore.save(false);
    const { data, error } = await gameStore.db.rpc('remove_war_defender', {
      p_map_id: mapId,
      p_pokemon_uid: pokemonUid
    });
    const res = data as {
      ok?: boolean;
      error?: string;
      returned_to?: 'team' | 'box' | 'duplicate_skipped';
      pokemon?: unknown;
      last_save_id?: string;
    } | null;
    if (error || !res?.ok) {
      uiStore.notify(res?.error || 'No se pudo retirar el defensor.', '⚠️');
      return false;
    }
    if ((res.returned_to === 'team' || res.returned_to === 'box') && res.pokemon) {
      insertReturnedPokemonLocally(res.pokemon, res.returned_to);
    }
    if (res.last_save_id) setLatestCommittedSaveId(res.last_save_id);
    const destLabel = res.returned_to === 'team' ? 'tu equipo' : 'tu PC';
    uiStore.notify(`Defensor retirado y devuelto a ${destLabel}.`, '↩️');
    return true;
  }

  async function pickRandomRivalDefender(mapId: MapRouteId): Promise<ActiveWarDefenderInfo | null> {
    if (!authStore.user || !gameStore.db) return null;
    const { data, error } = await gameStore.db.rpc('pick_random_war_defender', {
      p_map_id: mapId
    });
    if (error) {
      logger.warn('WarStore', `pick_random_war_defender failed: ${JSON.stringify(error)}`);
      return null;
    }
    const res = data as {
      ok?: boolean;
      defender?: {
        id?: string;
        faction?: string;
        owner_name?: string;
        owner_player_class?: string | null;
        owner_gender?: string | null;
        pokemon_data?: unknown;
      } | null;
    } | null;
    const pick = res?.ok ? res.defender : null;
    if (!pick?.id || !pick.faction || !pick.pokemon_data) return null;
    let parsedPoke: Pokemon | null = null;
    try {
      const raw =
        typeof pick.pokemon_data === 'string' ? JSON.parse(pick.pokemon_data) : pick.pokemon_data;
      if (raw && typeof raw === 'object') parsedPoke = raw as Pokemon;
    } catch {
      return null;
    }
    if (!parsedPoke) return null;
    return {
      id: String(pick.id),
      ownerName: pick.owner_name || 'Entrenador',
      ownerPlayerClass: isPlayerClassId(pick.owner_player_class)
        ? pick.owner_player_class
        : DEFAULT_PLAYER_CLASS,
      ownerGender: requireGenderId(pick.owner_gender),
      faction: requireFactionId(pick.faction),
      pokemon: parsedPoke
    };
  }

  async function resolveDefenderBattle(defenderId: string, attackerWon: boolean): Promise<void> {
    if (!authStore.user || !gameStore.db) return;
    const { data, error } = await gameStore.db.rpc('resolve_war_defender_battle', {
      p_defender_id: defenderId,
      p_attacker_won: attackerWon
    });
    if (error) {
      logger.warn('WarStore', `resolve_war_defender_battle failed: ${JSON.stringify(error)}`);
      return;
    }
    const res = data as {
      ok?: boolean;
      deduplicated?: boolean;
      coins_added?: number;
      balance?: number;
    } | null;
    if (!res?.ok || res.deduplicated) return;
    if (typeof res.balance === 'number') {
      warCoins.value = res.balance;
      gameStore.state.warCoins = res.balance;
    }
    const coinsAdded = Number(res.coins_added ?? 0);
    if (attackerWon && coinsAdded > 0) {
      uiStore.notify(`¡Venciste al Defensor! +${coinsAdded} Moneda de Guerra`, '⚡');
    }
  }

  return {
    faction,
    warCoins,
    weeklyPoints,
    weeklyPointsByMap,
    mapDominance,
    isDisputeActive,
    currentWeekId,
    dailyGuardianCaptures,
    myWeeklyDefenders,
    activeGuardian,
    claimedGuardianSpawnIds,
    isLoaded,
    loadWarData,
    syncActiveGuardian,
    fetchMapDominance,
    invalidateDominanceCache,
    addPoints,
    chooseFaction,
    claimGuardian,
    distributeWeeklyWarCoins,
    fetchAllMyDefenders,
    fetchMyRouteDefenders,
    assignDefender,
    removeDefender,
    pickRandomRivalDefender,
    resolveDefenderBattle,
    resetAndUnbind
  };
});
