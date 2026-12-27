import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import { LEAGUE_REQUIRED_BADGES, getLeagueChallengerByRoom } from '@/data/world/pokemonLeague';
import { supabase as db } from '@/logic/db/supabase';
import { gameBus } from '@/logic/events/gameBus';
import { getLeagueWeekKey, resolveLeagueCompletionRewards } from '@/logic/league/leagueEngine';
import { getRegionalLevelCap } from '@/logic/pokemon/levelCapEngine';
import { logger } from '@/logic/utils/logger';
import { useAuthStore } from '@/stores/auth';
import { useGameStore } from '@/stores/game';
import { useInventoryStore } from '@/stores/inventory/inventory';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type {
  HallOfFameEntry,
  LeagueActiveRun,
  LeagueChallenger,
  LeagueTier
} from '@/types/league/league';

interface HallOfFameRow {
  id?: string;
  user_id?: string;
  trainer_name?: string;
  tier?: string;
  run_number?: number;
  team_data?: unknown;
  inducted_at?: string;
}

export const useLeagueStore = defineStore('league', () => {
  const activeRun = ref<LeagueActiveRun | null>(null);
  const hallOfFameEntries = ref<HallOfFameEntry[]>([]);
  const isLoadingHof = ref(false);
  const hasChampionTitle = computed<boolean>({
    get: () => Boolean(gameStore.state.hasChampionTitle),
    set: (value: boolean) => {
      gameStore.state.hasChampionTitle = value;
    }
  });
  const lastRematchRewardWeek = computed<string | null>(() => {
    for (const entry of hallOfFameEntries.value) {
      if (entry.tier !== 'rematch' || !entry.inductedAt) continue;
      try {
        return getLeagueWeekKey(Temporal.Instant.from(entry.inductedAt));
      } catch {
        continue;
      }
    }
    return null;
  });

  const authStore = useAuthStore();
  const gameStore = useGameStore();
  const inventoryStore = useInventoryStore();
  const modalStore = useModalStore();
  const uiStore = useUIStore();

  const currentWeekKey = computed<string>(() => getLeagueWeekKey());

  const isEligibleForLeague = computed<boolean>(
    () => (gameStore.state.badges ?? 0) >= LEAGUE_REQUIRED_BADGES
  );

  const isWeeklyRematchRewardAvailable = computed<boolean>(
    () => !hasChampionTitle.value || lastRematchRewardWeek.value !== currentWeekKey.value
  );

  const currentChallenger = computed<LeagueChallenger | null>(() => {
    if (!activeRun.value) return null;
    return getLeagueChallengerByRoom(activeRun.value.currentRoomIndex);
  });

  const currentLevelCap = computed<number>(() =>
    getRegionalLevelCap('kanto', gameStore.state.badges ?? 0)
  );

  function healTeamAtLobby(): void {
    for (const poke of gameStore.state.team) {
      if (!poke) continue;
      poke.hp = poke.maxHp;
      poke.status = '';
      for (const move of poke.moves) {
        if (!move) continue;
        move.pp = move.maxPP ?? move.pp;
        move.disabled = false;
      }
    }
    uiStore.notify('¡Tu equipo fue curado al 100% en Meseta Añil!', '💖');
    void gameStore.save(false);
  }

  function startLeagueRun(tier?: LeagueTier): boolean {
    if (!isEligibleForLeague.value) {
      uiStore.notify(`Necesitás las ${LEAGUE_REQUIRED_BADGES} medallas de Kanto.`, '🏅');
      return false;
    }
    const livingCount = gameStore.state.team.filter((p) => p && (p.hp ?? 0) > 0).length;
    if (livingCount === 0) {
      uiStore.notify('Necesitás al menos 1 Pokémon vivo en tu equipo.', '⚠️');
      return false;
    }

    const chosenTier: LeagueTier = tier ?? (hasChampionTitle.value ? 'rematch' : 'initial');
    activeRun.value = {
      tier: chosenTier,
      currentRoomIndex: 0,
      startedAt: Temporal.Now.instant().toString()
    };
    modalStore.open('LeagueCorridor');
    return true;
  }

  async function recordHallOfFameEntry(tier: LeagueTier): Promise<void> {
    const userId = authStore.currentUserId;
    const trainerName = authStore.user?.user_metadata?.username || 'Entrenador';
    const teamSummary = gameStore.state.team
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map((p) => ({
        speciesId: p.id,
        name: p.name,
        level: p.level,
        isShiny: Boolean(p.isShiny)
      }));

    const entryId = crypto.randomUUID();
    const inductedAt = Temporal.Now.instant().toString();
    const runNumber = hallOfFameEntries.value.length + 1;

    const entry: HallOfFameEntry = {
      id: entryId,
      userId,
      trainerName,
      tier,
      runNumber,
      teamSummary,
      inductedAt
    };

    hallOfFameEntries.value = [entry, ...hallOfFameEntries.value];

    const { data, error } = await db.rpc('record_hall_of_fame', {
      p_tier: tier,
      p_team_data: teamSummary
    });
    const res = data as { ok?: boolean; id?: string; run_number?: number } | null;
    if (error || !res?.ok) {
      hallOfFameEntries.value = hallOfFameEntries.value.filter((e) => e.id !== entryId);
      logger.warn('LeagueStore', 'Failed to persist hall_of_fame entry', {
        cause: error ?? res
      });
      return;
    }
    if (res.id || typeof res.run_number === 'number') {
      const updatedEntry: HallOfFameEntry = {
        ...entry,
        ...(res.id ? { id: res.id } : {}),
        ...(typeof res.run_number === 'number' ? { runNumber: res.run_number } : {})
      };
      hallOfFameEntries.value = hallOfFameEntries.value.map((e) =>
        e.id === entryId ? updatedEntry : e
      );
    }
  }

  async function onLeagueBattleFinished(won: boolean): Promise<void> {
    const run = activeRun.value;
    if (!run) return;

    const challenger = getLeagueChallengerByRoom(run.currentRoomIndex);

    if (!won) {
      activeRun.value = null;
      healTeamAtLobby();
      uiStore.notify('Caíste en la Liga Pokémon. Volvés al lobby de Meseta Añil.', '😵');
      modalStore.open('IndigoPlateau');
      return;
    }

    if (run.currentRoomIndex < 4) {
      activeRun.value = {
        ...run,
        currentRoomIndex: run.currentRoomIndex + 1
      };
      uiStore.notify(
        `¡Venciste a ${challenger.name}! Prepará tu equipo para la siguiente sala.`,
        '🏆'
      );
      modalStore.open('LeagueCorridor');
      return;
    }

    // Champion defeated!
    const isFirstTime = !hasChampionTitle.value;
    const rewards = resolveLeagueCompletionRewards({
      isFirstTime,
      currentWeekKey: currentWeekKey.value,
      lastRematchRewardWeek: lastRematchRewardWeek.value
    });

    gameStore.state.money = (gameStore.state.money ?? 0) + rewards.money;
    gameStore.state.battleCoins = (gameStore.state.battleCoins ?? 0) + rewards.battleCoins;
    for (const item of rewards.items) {
      inventoryStore.addItem(item.id, item.qty);
    }

    if (rewards.unlockLevelCap100) {
      hasChampionTitle.value = true;
      gameStore.state.hasChampionTitle = true;
      const unlocked = new Set(gameStore.state.unlockedCosmetics ?? []);
      unlocked.add('league_champion');
      unlocked.add('av-league-champion');
      unlocked.add('av-sq-league-champion');
      gameStore.state.unlockedCosmetics = [...unlocked];
    }

    await recordHallOfFameEntry(run.tier);
    activeRun.value = null;
    gameBus.emit('PLAY_SOUND', 'levelUp');
    uiStore.notify(
      rewards.money > 0
        ? `¡Campeón de Kanto! +₽${rewards.money.toLocaleString()} y +${rewards.battleCoins} BC`
        : '¡Victoria de práctica registrada en el Salón de la Fama!',
      '👑'
    );
    await gameStore.save(false, true, true);
    modalStore.open('HallOfFame');
  }

  async function loadHallOfFame(): Promise<void> {
    isLoadingHof.value = true;
    try {
      const { data, error } = await db
        .from('hall_of_fame')
        .select('id, user_id, trainer_name, tier, run_number, team_data, inducted_at')
        .eq('user_id', authStore.currentUserId)
        .order('inducted_at', { ascending: false })
        .limit(20);

      if (error) {
        logger.warn('LeagueStore', 'Failed loading hall_of_fame', { cause: error });
        return;
      }

      const rows = (data ?? []) as HallOfFameRow[];
      hallOfFameEntries.value = rows.map((r) => {
        let teamSummary: HallOfFameEntry['teamSummary'] = [];
        try {
          const parsed: unknown =
            typeof r.team_data === 'string' ? JSON.parse(r.team_data) : r.team_data;
          if (Array.isArray(parsed)) {
            teamSummary = parsed as HallOfFameEntry['teamSummary'];
          }
        } catch {
          // Malformed team_data row degrades to empty summary
          teamSummary = [];
        }
        return {
          id: String(r.id ?? ''),
          userId: String(r.user_id ?? ''),
          trainerName: String(r.trainer_name ?? 'Entrenador'),
          tier: r.tier === 'rematch' ? 'rematch' : 'initial',
          runNumber: Number(r.run_number ?? 1),
          teamSummary,
          inductedAt: String(r.inducted_at ?? '')
        };
      });
    } finally {
      isLoadingHof.value = false;
    }
  }

  return {
    activeRun,
    hallOfFameEntries,
    isLoadingHof,
    hasChampionTitle,
    lastRematchRewardWeek,
    currentWeekKey,
    isEligibleForLeague,
    isWeeklyRematchRewardAvailable,
    currentChallenger,
    currentLevelCap,
    healTeamAtLobby,
    startLeagueRun,
    onLeagueBattleFinished,
    loadHallOfFame
  };
});
