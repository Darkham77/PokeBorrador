import type { DisplayText } from '@francogp/auditor';
import gsap from 'gsap';
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';

import { requireMapRouteId, type MapRouteId } from '@/data/world/map-assets';
import { MAPS_BY_ROUTE_ID } from '@/data/world/maps';
import { getTerritoryEligibleMapIds } from '@/logic/map/territoryEligibility';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { formatCurrency } from '@/logic/utils/formatters';
import { logger } from '@/logic/utils/logger';
import { getGMT3Date, getServerInstant } from '@/logic/utils/timeUtils';
import {
  buildDeterministicGuardianForWindow,
  getCurrentGuardianWindow,
  msUntilNextGuardianWindow,
  toGuardianSpawnRpcParams,
  type GlobalGuardianSpawn
} from '@/logic/war/guardianEngine';
import {
  getWeekId,
  getPreviousWeekId,
  isDisputePhase,
  FACTION_CHANGE_COST,
  type WarEventType
} from '@/logic/war/warEngine';
import { useAuthStore } from '@/stores/auth.ts';
import { useGameStore } from '@/stores/game.ts';
import { useRadioStore } from '@/stores/radio.ts';
import { useUIStore } from '@/stores/ui.ts';
import {
  requireFactionId,
  requireISODateKey,
  FACTION_IDS,
  type FactionId,
  type ISODateKey
} from '@/types/system/game';
import type { DominanceInfo } from '@/types/system/stores';

import {
  calculateWarCoinsAwarded,
  parsePointsToDominance,
  parseGlobalGuardianSpawnRow,
  mergeSettledWinners,
  fetchUserWeeklyProgress,
  registerGuardianLockout,
  resolveRewardPoints,
  executeResolveWeekDominance,
  fetchWeeklyRewardCalculation,
  formatWeeklyRewardNotification,
  type WarPointsRecord,
  type DominanceRecord
} from './war/warStoreHelpers.ts';

export const WAR_WINNER_FACTIONS = [...FACTION_IDS, 'tie'] as const;
export type WarWinnerFaction = (typeof WAR_WINNER_FACTIONS)[number];

function getTodayISODateKey(): ISODateKey {
  return requireISODateKey(getGMT3Date().toPlainDate().toString());
}

const DOMINANCE_CACHE_TTL_MS = 5 * 60 * 1000;

export const useWarStore = defineStore('war', () => {
  const gameStore = useGameStore();
  const authStore = useAuthStore();
  const uiStore = useUIStore();

  const faction = ref<FactionId | null>(null);
  const warCoins = ref(0);
  const weeklyPoints = ref(0);
  const mapDominance = ref<Partial<Record<MapRouteId, DominanceInfo>>>({});
  const dailyGuardianCaptures = ref<MapRouteId[]>([]);
  const activeGuardian = ref<GlobalGuardianSpawn | null>(null);
  const claimedGuardianSpawnIds = ref<string[]>([]);
  const lastBroadcastedGuardianSpawnId = ref<string | null>(null);
  const isLoading = ref(false);
  const isLoaded = ref(false);
  let inFlightPromise: Promise<void> | null = null;
  let guardianRotationTimer: gsap.core.Tween | null = null;
  let guardianRealtimeSubscribed = false;
  let dominanceCache: {
    fetchedAtMs: number;
    weekId: string;
    isDispute: boolean;
    userId: string | null;
  } | null = null;

  // Reactive engine-based state anchored to server clock
  const currentWeekId = computed(() => getWeekId(getServerInstant()));
  const isDisputeActive = computed(() => isDisputePhase(getServerInstant()));

  function invalidateDominanceCache(): void {
    dominanceCache = null;
  }

  function announceGuardianIfNew(spawn: GlobalGuardianSpawn, force = false): void {
    if (!force && lastBroadcastedGuardianSpawnId.value === spawn.id) return;
    lastBroadcastedGuardianSpawnId.value = spawn.id;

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

  async function syncActiveGuardian(forceBroadcast = false): Promise<GlobalGuardianSpawn | null> {
    if (!gameStore.db) return null;
    const now = getServerInstant();
    const window = getCurrentGuardianWindow(now);
    const allMapIds = getTerritoryEligibleMapIds(pokemonDataProvider.getMaps());
    const candidate = buildDeterministicGuardianForWindow(allMapIds, window);
    if (!candidate) return null;

    const { data, error } = await gameStore.db.rpc('get_or_create_active_guardian', {
      ...toGuardianSpawnRpcParams(candidate)
    });
    const resolved = !error ? parseGlobalGuardianSpawnRow(data) : null;
    const finalSpawn = resolved ?? candidate;
    activeGuardian.value = finalSpawn;
    announceGuardianIfNew(finalSpawn, forceBroadcast);
    scheduleNextGuardianRotation();
    return finalSpawn;
  }

  /**
   * Loads all war-related data for the current session.
   * Handles Global vs Local instance isolation via gameStore.db (DBRouter).
   */
  async function loadWarData(force = false): Promise<void> {
    if (!force && isLoaded.value) return;
    if (inFlightPromise) return inFlightPromise;

    isLoading.value = true;
    inFlightPromise = (async () => {
      try {
        // 1. Load Faction and Coins from Game State BEFORE resolving rewards
        faction.value = gameStore.state.faction || null;
        warCoins.value = gameStore.state.warCoins || 0;

        // 0. Resolve previous/current week dominance & distribute rewards if applicable
        await resolveWeekIfNeeded();
        await distributeWeeklyWarCoins();

        // 2. Load Individual Weekly Progress
        if (authStore.user && gameStore.db) {
          const today = getTodayISODateKey();
          const progress = await fetchUserWeeklyProgress(
            gameStore.db,
            authStore.user.id,
            currentWeekId.value,
            gameStore.state,
            today
          );
          weeklyPoints.value = progress.weeklyPoints;
          dailyGuardianCaptures.value = progress.guardianRoutes;
          claimedGuardianSpawnIds.value = progress.guardianSpawnIds;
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
   * Server enforces dispute phase (Mon-Fri GMT-3), faction lookup, canonical
   * point values, and atomic DAILY_MAP_CAP = 300 in war_user_daily_cap.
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

    const added =
      typeof data === 'object' && data !== null && 'points_added' in data
        ? Math.max(0, Number((data as { points_added?: unknown }).points_added ?? 0))
        : 0;
    if (added <= 0) {
      logger.warn('WarStore', `add_war_points skipped on ${routeId} (${eventType})`, data);
      return 0;
    }

    weeklyPoints.value += added;
    uiStore.notify(`+${added} PT de guerra`, '🚩');
    handleWarCoins(added);
    await fetchMapDominance(true);
    return added;
  }

  /**
   * Progressively awards War Coins based on points earned.
   * Cap: 50 coins per day (Legacy Parity).
   */
  function handleWarCoins(pts: number): void {
    const today = getTodayISODateKey();
    if (!gameStore.state.warDailyCoins) gameStore.state.warDailyCoins = {};

    const dailyCoins = gameStore.state.warDailyCoins as Record<DisplayText, number>; // open-record: Generic key-value data dictionary container
    const currentDailyCoins = dailyCoins[today] ?? 0;
    const currentAccumulator = gameStore.state.warPointsAccumulator || 0;

    const { allowedCoins, nextAccumulator, nextDailyCoins } = calculateWarCoinsAwarded(
      currentDailyCoins,
      currentAccumulator,
      pts
    );

    gameStore.state.warPointsAccumulator = nextAccumulator;
    dailyCoins[today] = nextDailyCoins;

    if (allowedCoins > 0) {
      warCoins.value += allowedCoins;
      gameStore.state.warCoins = (gameStore.state.warCoins || 0) + allowedCoins;
      const coinSuffix = allowedCoins > 1 ? 's' : '';
      uiStore.notify(`¡Ganaste ${allowedCoins} Moneda${coinSuffix} de Guerra!`, '⚡');
    }
  }

  /**
   * Assigns or changes the player's faction.
   * Cost: 25k for changes.
   */
  async function chooseFaction(newFaction: string): Promise<boolean> {
    const resolvedFaction = requireFactionId(newFaction);
    if (!authStore.user || !gameStore.db) return false;

    const isChange = !!faction.value;
    if (isChange) {
      if (faction.value === resolvedFaction) return true;
      if (gameStore.state.money < FACTION_CHANGE_COST) {
        uiStore.notify(
          `Necesitás 🪙${formatCurrency(FACTION_CHANGE_COST)} para cambiar de bando.`,
          '⛔'
        );
        return false;
      }
    }

    const { error } = await gameStore.db
      .from('war_factions')
      .upsert({ user_id: authStore.user.id, faction: resolvedFaction });

    if (error) {
      logger.warn('WarStore', `chooseFaction upsert failed: ${JSON.stringify(error)}`);
      return false;
    }

    if (isChange) {
      // Legacy rule: Charge & reset points only AFTER war_factions upsert succeeds
      gameStore.state.money -= FACTION_CHANGE_COST;
      const { error: resetError } = await gameStore.db.rpc(
        'reset_my_war_points_for_faction_change',
        {}
      );
      if (resetError) {
        logger.warn('WarStore', `reset_my_war_points failed: ${JSON.stringify(resetError)}`);
      }
      weeklyPoints.value = 0;
    }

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
   * Global guardians are exempt from DAILY_MAP_CAP because they spawn 1 per 2h.
   */
  async function claimGuardian(mapId: MapRouteId, isDefeat = false): Promise<void> {
    const routeId = requireMapRouteId(mapId);
    const today = getTodayISODateKey();
    const currentSpawn =
      activeGuardian.value && activeGuardian.value.mapId === routeId ? activeGuardian.value : null;

    if (!authStore.user || !gameStore.db || !currentSpawn) return;

    const { data, error } = await gameStore.db.rpc('claim_guardian', {
      p_spawn_id: currentSpawn.id,
      p_is_defeat: isDefeat
    });

    if (error) {
      logger.warn('WarStore', `claim_guardian failed: ${JSON.stringify(error)}`);
      return;
    }
    const result = data as { success?: boolean; points_added?: unknown } | null;
    if (!result?.success) return;

    // Lock out locally ONLY after server RPC confirms the claim succeeded
    registerGuardianLockout(gameStore.state, dailyGuardianCaptures.value, routeId, today);
    if (!claimedGuardianSpawnIds.value.includes(currentSpawn.id)) {
      claimedGuardianSpawnIds.value.push(currentSpawn.id);
    }
    await gameStore.save();

    const ptsAwarded = Math.max(0, Number(result.points_added ?? 0));
    if (ptsAwarded > 0) {
      weeklyPoints.value += ptsAwarded;
      handleWarCoins(ptsAwarded);
      await fetchMapDominance(true);
    }
    const actionText = isDefeat ? 'Derrotado' : 'Capturado';
    uiStore.notify(`¡Guardián ${actionText}! +${ptsAwarded} PT.`, '🏆');
  }

  /**
   * Fetches the current dominance state with low-DB caching:
   * - Dominance Phase (Sat-Sun): cached for the entire session (same weekId + userId).
   * - Dispute Phase (Mon-Fri): TTL 5 minutes unless `force` is true (e.g. after addPoints).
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
   * Resolves dominance for the previous week if not already settled.
   */
  async function resolveWeekIfNeeded(): Promise<void> {
    if (!gameStore.db) return;
    const now = getServerInstant();
    const prevWeek = getPreviousWeekId(now);
    await executeResolveWeekDominance(gameStore.db, prevWeek);
    if (!isDisputePhase(now)) {
      await executeResolveWeekDominance(gameStore.db, currentWeekId.value);
    }
  }

  /**
   * Distributes weekly reward War Coins based on user's weekly PT milestone + victory bonus.
   */
  async function distributeWeeklyWarCoins(): Promise<void> {
    if (!authStore.user || !gameStore.db || !faction.value) return;

    const prevWeek = getPreviousWeekId(getServerInstant());
    if (gameStore.state.lastResolvedWeek === prevWeek) return;

    const reward = await fetchWeeklyRewardCalculation(
      gameStore.db,
      authStore.user.id,
      prevWeek,
      faction.value
    );
    if (!reward) return;

    warCoins.value += reward.totalReward;
    gameStore.state.warCoins = (gameStore.state.warCoins || 0) + reward.totalReward;
    gameStore.state.lastResolvedWeek = prevWeek;
    await gameStore.save();

    uiStore.notify(
      formatWeeklyRewardNotification(
        reward.milestoneCoins,
        reward.victoryBonus,
        reward.totalReward
      ),
      '🎁'
    );
  }

  return {
    faction,
    warCoins,
    weeklyPoints,
    mapDominance,
    isDisputeActive,
    currentWeekId,
    dailyGuardianCaptures,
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
    resolveWeekIfNeeded,
    distributeWeeklyWarCoins
  };
});
