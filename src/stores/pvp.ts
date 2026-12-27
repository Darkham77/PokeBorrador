import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';

import {
  RANKED_REWARD_MILESTONES,
  RANKED_REWARD_MILESTONES_BY_ID,
  isRankedRewardMilestoneId,
  type RankedRewardMilestoneId
} from '@/data/system/rankedData';
import { checkAndResolveSeasonEnd } from '@/logic/pvp/rankedSeasonRewardEngine';
import { logger } from '@/logic/utils/logger.ts';
import { incrementRecordKey } from '@/logic/utils/mapUtils';
import { safeSessionStorage, SESSION_STORAGE_KEYS } from '@/logic/utils/storage.ts';
import { useAuthStore } from '@/stores/auth.ts';
import { useGameStore } from '@/stores/game.ts';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui.ts';
export { RANKED_REWARD_MILESTONES };
import { DEFAULT_INITIAL_ELO, SEASON_DURATION_MONTHS } from '@/logic/constants/gameplay.ts';
import { PVP_LOSS_BATTLE_COINS, PVP_WIN_BATTLE_COINS } from '@/logic/pvp/pvpRewardConstants.ts';
import { resolveDefendingTeam, createPassiveTeamSnapshot } from '@/logic/pvp/pvpTeamHelper';
import { getEloTier } from '@/logic/pvp/rankedEngine';
import { evaluatePokemonForSeason } from '@/logic/pvp/seasonTeamFilter';
import { GAME_TIMEZONE, parseZonedTime } from '@/logic/utils/timeUtils';

export const RANKED_REWARD_TIER_MARKS = [
  { name: 'Plata', elo: 1200, color: '#9E9E9E' },
  { name: 'Oro', elo: 1600, color: '#FFB800' },
  { name: 'Platino', elo: 2100, color: '#E5C100' },
  { name: 'Diamante', elo: 2700, color: '#89CFF0' },
  { name: 'Maestro', elo: 3400, color: '#FFD700' }
];

import { fetchAndFormatDefenseReports } from '@/logic/pvp/pvpDefenseReportsHelper';
import { recordLocalMatch } from '@/logic/pvp/pvpMatchHistoryHelper';
import type {
  PersonalPvPMatchSummary,
  PassiveBattleReport,
  PvPStats,
  SeasonRules
} from '@/types/battle/pvp';

import {
  fetchProfilePvPData,
  fetchActiveSeasonRules,
  findInvalidDefendingPokemon,
  syncPvPPersonalHistory
} from './pvpDataHelper.ts';

/**
 * usePvPStore - Ranked Arena and Passive Defense manager.
 * Centralizes ELO, seasons, and competitive team registration.
 */
export const usePvPStore = defineStore('pvp', () => {
  const authStore = useAuthStore();
  const gameStore = useGameStore();
  const uiStore = useUIStore();

  const elo = ref(DEFAULT_INITIAL_ELO);
  const stats = ref<PvPStats>({ wins: 0, losses: 0, draws: 0 });
  const maxElo = ref(DEFAULT_INITIAL_ELO);
  const rewardsClaimed = ref<string[]>([]);
  const passiveTeamActive = ref(false);
  const defenseReports = ref<PassiveBattleReport[]>([]);
  const currentSeasonRules = ref<SeasonRules | null>(null);

  // Sync ELO with game state
  watch(
    () => gameStore.state.eloRating,
    (newElo) => {
      if (newElo !== undefined) elo.value = newElo;
    },
    { immediate: true }
  );

  // Sync Max ELO with game state
  watch(
    () => gameStore.state.rankedMaxElo,
    (newMax) => {
      if (newMax !== undefined) {
        maxElo.value = Math.max(maxElo.value, newMax);
      }
    },
    { immediate: true }
  );

  // Sync claimed rewards with game state
  watch(
    () => gameStore.state.rankedRewardsClaimed,
    (claimed) => {
      if (Array.isArray(claimed)) {
        rewardsClaimed.value = [...claimed];
      }
    },
    { immediate: true }
  );

  // Sync passive defense active state with game state
  watch(
    () => gameStore.state.passiveTeamActive,
    (active) => {
      if (active !== undefined) {
        passiveTeamActive.value = Boolean(active);
      }
    },
    { immediate: true }
  );

  const eloTier = computed(() => getEloTier(elo.value));

  let inFlightPromise: Promise<void> | null = null;
  const isLoaded = ref(false);

  function consumeLoginReminderIfNeeded(): void {
    if (
      !passiveTeamActive.value &&
      safeSessionStorage.getItem(SESSION_STORAGE_KEYS.PVP_LOGIN_REMINDER_PENDING) === 'true'
    ) {
      safeSessionStorage.removeItem(SESSION_STORAGE_KEYS.PVP_LOGIN_REMINDER_PENDING);
      uiStore.notify('Recuerda activar tu Defensa Pasiva en el Home para proteger tu ELO.', '🛡️');
    }
  }

  async function loadPvPData(force = false): Promise<void> {
    if (isLoaded.value && !force) {
      consumeLoginReminderIfNeeded();
      return;
    }
    if (inFlightPromise) return inFlightPromise;

    inFlightPromise = (async () => {
      try {
        if (!authStore.user || !gameStore.db) return;

        const profileData = await fetchProfilePvPData(gameStore.db, authStore.user.id);
        if (profileData) {
          elo.value = profileData.elo;
          stats.value = profileData.stats;
          maxElo.value = Math.max(maxElo.value, elo.value);
        }

        const rules = await fetchActiveSeasonRules(gameStore.db);
        if (rules) {
          currentSeasonRules.value = rules;
        }

        maxElo.value = Math.max(maxElo.value, elo.value, gameStore.state.rankedMaxElo || 0);
        rewardsClaimed.value = gameStore.state.rankedRewardsClaimed ?? [];

        const { data: passive } = (await gameStore.db
          .from('passive_teams')
          .select('is_active')
          .eq('user_id', authStore.user.id)
          .maybeSingle()) as { data: { is_active: boolean } | null };

        passiveTeamActive.value = Boolean(passive?.is_active);
        gameStore.state.passiveTeamActive = passiveTeamActive.value;

        const defendingTeam = resolveDefendingTeam(gameStore.state);
        if (passiveTeamActive.value && currentSeasonRules.value && defendingTeam.length > 0) {
          const firstInvalid = findInvalidDefendingPokemon(defendingTeam, currentSeasonRules.value);
          if (firstInvalid) {
            await deactivatePassiveDefense(
              `Defensa Pasiva desactivada: ${firstInvalid.mon.name} no cumple las reglas de la temporada (${firstInvalid.reason}).`
            );
          }
        }

        consumeLoginReminderIfNeeded();

        await fetchDefenseReports();

        if (gameStore.db && authStore.user) {
          gameStore.state.pvpMatchHistory = await syncPvPPersonalHistory(
            gameStore.db,
            authStore.user.id,
            gameStore.state.pvpMatchHistory || []
          );
        }

        await checkSeasonRollover();
        isLoaded.value = true;
      } finally {
        inFlightPromise = null;
      }
    })();

    return inFlightPromise;
  }

  async function checkSeasonRollover(): Promise<ReturnType<
    typeof checkAndResolveSeasonEnd
  > | null> {
    if (gameStore.db?.mode === 'online') return null;
    try {
      const now = Temporal.Now.zonedDateTimeISO(GAME_TIMEZONE);
      const prevResolvedId = gameStore.state.lastResolvedSeasonId;
      const resolution = checkAndResolveSeasonEnd(gameStore.state, now.month);
      if (resolution.resolved) {
        if (resolution.newElo !== undefined) {
          elo.value = resolution.newElo;
        }
        if (passiveTeamActive.value) {
          await deactivatePassiveDefense(
            'Defensa Pasiva desactivada por finalización de temporada.'
          );
        } else if (gameStore.db && authStore.user) {
          await gameStore.db
            .from('passive_teams')
            .update({ is_active: false })
            .eq('user_id', authStore.user.id);
        }
        if (gameStore.db && authStore.user && resolution.newElo !== undefined) {
          await gameStore.db
            .from('profiles')
            .update({ elo_rating: resolution.newElo })
            .eq('id', authStore.user.id);
        }
        await gameStore.save(false);
        if (resolution.rewardPokemon || resolution.medal) {
          const modalStore = useModalStore();
          const awards = [];
          if (resolution.rewardPokemon) {
            awards.push({
              id: `local_poke_${Temporal.Now.instant().epochMilliseconds}`,
              prize: {
                type: 'pokemon',
                species: resolution.rewardPokemon.id,
                shiny: resolution.rewardPokemon.isShiny,
                level: resolution.rewardPokemon.level
              }
            });
          }
          if (resolution.medal) {
            awards.push({
              id: `local_medal_${Temporal.Now.instant().epochMilliseconds}`,
              prize: {
                type: 'ranked_medal',
                season: resolution.medal.seasonName,
                tier: resolution.tier
              }
            });
          }
          modalStore.open('RankedSeasonReward', {
            seasonName: resolution.previousSeasonName,
            tier: resolution.tier,
            finalElo: resolution.previousElo,
            awards
          });
        }
      } else if (!prevResolvedId && gameStore.state.lastResolvedSeasonId) {
        await gameStore.save(false);
      }
      return resolution;
    } catch (err) {
      console.error('[checkSeasonRollover Error]', err);
      return { resolved: false };
    }
  }

  async function fetchDefenseReports(): Promise<void> {
    if (!gameStore.db || !authStore.user) return;
    defenseReports.value = await fetchAndFormatDefenseReports(
      gameStore.db,
      authStore.user.id,
      (msg, icon) => uiStore.notify(msg, icon)
    );
  }

  const DEFENSE_SNAPSHOT_DEBOUNCE_MS = 1500;

  let defenseSnapshotTimer: ReturnType<typeof setTimeout> | null = null; // timer-ok: Network debounce for defense team snapshot persistence with DEFENSE_SNAPSHOT_DEBOUNCE_MS

  function scheduleDefenseSnapshotSync(delayMs = DEFENSE_SNAPSHOT_DEBOUNCE_MS): void {
    if (defenseSnapshotTimer) {
      clearTimeout(defenseSnapshotTimer); // timer-ok: Network debounce for defense team snapshot persistence with DEFENSE_SNAPSHOT_DEBOUNCE_MS
      defenseSnapshotTimer = null;
    }
    defenseSnapshotTimer = setTimeout(async () => {
      // timer-ok: Network debounce for defense team snapshot persistence with DEFENSE_SNAPSHOT_DEBOUNCE_MS
      defenseSnapshotTimer = null;
      await syncDefendingTeamSnapshot();
    }, delayMs);
  }

  async function flushPendingDefenseSnapshotSync(): Promise<void> {
    if (defenseSnapshotTimer) {
      clearTimeout(defenseSnapshotTimer); // timer-ok: Network debounce for defense team snapshot persistence with DEFENSE_SNAPSHOT_DEBOUNCE_MS
      defenseSnapshotTimer = null;
      await syncDefendingTeamSnapshot();
    }
  }

  async function deactivatePassiveDefense(reason?: string): Promise<void> {
    if (defenseSnapshotTimer) {
      clearTimeout(defenseSnapshotTimer); // timer-ok: Network debounce for defense team snapshot persistence with DEFENSE_SNAPSHOT_DEBOUNCE_MS
      defenseSnapshotTimer = null;
    }
    if (!gameStore.db || !authStore.user) return;
    try {
      await gameStore.db
        .from('passive_teams')
        .update({ is_active: false })
        .eq('user_id', authStore.user.id);
    } catch (err) {
      logger.error('PVP', 'Error al desactivar defensa pasiva en BD:', err);
    }
    passiveTeamActive.value = false;
    gameStore.state.passiveTeamActive = false;
    gameStore.scheduleSave();
    if (reason) {
      uiStore.notify(reason, '⚠️');
    }
    safeSessionStorage.removeItem(SESSION_STORAGE_KEYS.PVP_LOGIN_REMINDER_PENDING);
  }

  async function syncDefendingTeamSnapshot(): Promise<void> {
    if (!passiveTeamActive.value || !gameStore.db || !authStore.user) return;
    const defendingTeam = resolveDefendingTeam(gameStore.state);
    if (defendingTeam.length === 0) return;
    if (currentSeasonRules.value) {
      const hasIneligible = defendingTeam.some(
        (p) => !evaluatePokemonForSeason(p, currentSeasonRules.value!).eligible
      );
      if (hasIneligible) {
        return;
      }
    }
    const snapshotJson = createPassiveTeamSnapshot(defendingTeam);
    try {
      await gameStore.db.from('passive_teams').upsert({
        user_id: authStore.user.id,
        team_data: snapshotJson,
        elo_rating: elo.value,
        is_active: true,
        updated_at: Temporal.Now.instant().toString()
      });
    } catch (err) {
      logger.error('PVP', 'Error al sincronizar snapshot de defensa pasiva:', err);
    }
  }

  async function togglePassiveTeam(): Promise<void> {
    const newState = !passiveTeamActive.value;

    if (newState) {
      if (!gameStore.db || !authStore.user) return;
      const defendingTeam = resolveDefendingTeam(gameStore.state);
      if (defendingTeam.length === 0) {
        uiStore.notify('No tienes Pokémon disponibles para defender.', '⚠️');
        return;
      }

      if (currentSeasonRules.value) {
        for (const mon of defendingTeam) {
          const check = evaluatePokemonForSeason(mon, currentSeasonRules.value);
          if (!check.eligible) {
            const reason = check.reason || 'no cumple las reglas de la temporada';
            uiStore.notify(
              `No puedes activar la Defensa Pasiva: ${mon.name} no cumple las reglas (${reason}).`,
              '⚠️'
            );
            return;
          }
        }
      }

      const snapshotJson = createPassiveTeamSnapshot(defendingTeam);

      const { error } = await gameStore.db.from('passive_teams').upsert({
        user_id: authStore.user.id,
        team_data: snapshotJson,
        elo_rating: elo.value,
        is_active: true,
        updated_at: Temporal.Now.instant().toString()
      });

      if (!error) {
        passiveTeamActive.value = true;
        gameStore.state.passiveTeamActive = true;
        gameStore.scheduleSave();
        uiStore.notify('Equipo de Defensa Pasiva activado.', '🛡️');
      }
    } else {
      await deactivatePassiveDefense();
      uiStore.notify('Defensa Pasiva desactivada.', '⏸️');
    }
  }

  async function claimReward(
    milestoneId: RankedRewardMilestoneId,
    options: { autoSave?: boolean; silent?: boolean } = {}
  ): Promise<void> {
    const autoSave = options.autoSave ?? true;
    const silent = options.silent ?? false;

    if (rewardsClaimed.value.includes(milestoneId)) return;
    if (!isRankedRewardMilestoneId(milestoneId)) return;

    const milestone = RANKED_REWARD_MILESTONES_BY_ID[milestoneId];
    if (!milestone) return;

    if (maxElo.value < milestone.elo) {
      if (!silent) uiStore.notify('Hito no alcanzado', '⚠️');
      return;
    }

    // Add items to inventory
    Object.entries(milestone.rewards).forEach(([itemId, qty]) => {
      incrementRecordKey(gameStore.state.inventory, itemId, qty as number);
    });

    rewardsClaimed.value.push(milestoneId);
    gameStore.state.rankedRewardsClaimed = [...rewardsClaimed.value];
    if (!silent) {
      uiStore.notify('¡Recompensa reclamada!', '🎁');
    }
    if (autoSave) {
      await gameStore.save(true);
    }
  }

  const seasonRange = computed(() => {
    const defaultRules: SeasonRules = { name: 'Default', levelCap: 100, maxPokemon: 6 };
    const rules = currentSeasonRules.value || defaultRules;

    let start = parseZonedTime(rules.startDate || rules.seasonStartDate, '2026-04-01T00:00:00');
    const defaultEndStr = start.add({ months: SEASON_DURATION_MONTHS }).toString();
    let end = parseZonedTime(rules.endDate || rules.seasonEndDate, defaultEndStr);

    const now = Temporal.Now.zonedDateTimeISO(GAME_TIMEZONE);
    if (Temporal.ZonedDateTime.compare(end, now) <= 0) {
      start = now.startOfDay();
      end = start.add({ months: SEASON_DURATION_MONTHS });
    }

    const diff = end.since(now, { largestUnit: 'day' });
    const daysLeft = Math.max(0, Math.ceil(diff.days));

    return {
      start: start.toInstant(),
      end: end.toInstant(),
      daysLeft
    };
  });

  async function updateElo(
    won: boolean,
    opponentElo: number = DEFAULT_INITIAL_ELO
  ): Promise<number> {
    if (!authStore.user || !gameStore.db) return 0;

    const { data, error } = await gameStore.db.rpc('record_ranked_match_elo', {
      p_opponent_elo: opponentElo,
      p_won: won,
      p_is_draw: false
    });
    const res = data as {
      ok?: boolean;
      error?: string;
      elo_rating?: number;
      delta?: number;
      pvp_wins?: number;
      pvp_losses?: number;
      ranked_max_elo?: number;
    } | null;

    if (error || !res?.ok) {
      logger.warn('PvPStore', 'record_ranked_match_elo failed', error ?? res?.error);
      return 0;
    }

    // Reward Battle Coins only after server-authoritative RPC succeeds (15 win, 5 loss)
    const bcEarned = won ? PVP_WIN_BATTLE_COINS : PVP_LOSS_BATTLE_COINS;
    gameStore.state.battleCoins = (gameStore.state.battleCoins || 0) + bcEarned;

    const delta = Number(res.delta ?? 0);
    elo.value = Number(res.elo_rating ?? elo.value);
    gameStore.state.eloRating = elo.value;
    stats.value.wins = Number(res.pvp_wins ?? stats.value.wins);
    stats.value.losses = Number(res.pvp_losses ?? stats.value.losses);
    maxElo.value = Number(res.ranked_max_elo ?? maxElo.value);
    gameStore.state.rankedMaxElo = maxElo.value;

    await gameStore.save(false);
    return delta;
  }

  const personalMatchHistory = computed<PersonalPvPMatchSummary[]>(() => {
    return gameStore.state.pvpMatchHistory || [];
  });

  function recordMatchResult(match: PersonalPvPMatchSummary): void {
    recordLocalMatch(gameStore, match);
  }

  return {
    elo,
    stats,
    maxElo,
    eloTier,
    rewardsClaimed,
    personalMatchHistory,
    recordMatchResult,
    passiveTeamActive,
    defenseReports,
    currentSeasonRules,
    seasonRange,
    loadPvPData,
    togglePassiveTeam,
    deactivatePassiveDefense,
    scheduleDefenseSnapshotSync,
    flushPendingDefenseSnapshotSync,
    claimReward,
    updateElo,
    rules: currentSeasonRules,
    currentTier: getEloTier
  };
});
