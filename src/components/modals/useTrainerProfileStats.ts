import { computed, type ComputedRef, type Ref } from 'vue';

import type { GymId } from '@/data/world/gyms';
import { useGameStore } from '@/stores/game';
import { useWarStore } from '@/stores/war';

import {
  resolveStatField,
  computeShiniesCount,
  computeEventTrophyCounts,
  type ProfileRow,
  type SaveStateData
} from './trainerProfileResolver.ts';

const DEFAULT_ELO_RATING_BASE = 1000;
const SECONDS_PER_HOUR_FACTOR = 3600;

export interface UseTrainerProfileStatsReturn {
  readonly badgesCount: ComputedRef<number>;
  readonly pokedexCaught: ComputedRef<number>;
  readonly pokedexSeen: ComputedRef<number>;
  readonly trainersDefeated: ComputedRef<number>;
  readonly wildWins: ComputedRef<number>;
  readonly pvpWins: ComputedRef<number>;
  readonly pvpLosses: ComputedRef<number>;
  readonly eloRating: ComputedRef<number>;
  readonly warCoins: ComputedRef<number>;
  readonly criminality: ComputedRef<number>;
  readonly reputation: ComputedRef<number>;
  readonly captureStreak: ComputedRef<number>;
  readonly totalWarPoints: ComputedRef<number>;
  readonly isGymDefeated: (gymId: GymId) => boolean;
  readonly playtimeHours: ComputedRef<number>;
  readonly rankedMaxElo: ComputedRef<number>;
  readonly boxCount: ComputedRef<number>;
  readonly pvpDraws: ComputedRef<number>;
  readonly longestStreak: ComputedRef<number>;
  readonly shinyCount: ComputedRef<number>;
  readonly maxDamage: ComputedRef<number>;
  readonly totalBattles: ComputedRef<number>;
  readonly tradeVolume: ComputedRef<number>;
  readonly captureAttempts: ComputedRef<number>;
  readonly captureSuccesses: ComputedRef<number>;
  readonly captureEfficiency: ComputedRef<number>;
  readonly money: ComputedRef<number>;
  readonly battleCoinsCount: ComputedRef<number>;
  readonly eventMedalsFirst: ComputedRef<number>;
  readonly eventMedalsSecond: ComputedRef<number>;
  readonly eventMedalsThird: ComputedRef<number>;
  readonly eventMedalsTotal: ComputedRef<number>;
  readonly eventParticipations: ComputedRef<number>;
}

export function useTrainerProfileStats(
  isOwnProfile: ComputedRef<boolean>,
  profile: Ref<ProfileRow | null>,
  saveState: Ref<SaveStateData | null>,
  eventParticipationsDb: Ref<number>,
  eventMedalsFirstDb: Ref<number>,
  eventMedalsSecondDb: Ref<number>,
  eventMedalsThirdDb: Ref<number>
): UseTrainerProfileStatsReturn {
  const gameStore = useGameStore();

  const badgesCount = computed(() => {
    if (isOwnProfile.value)
      return gameStore.state.badges ?? gameStore.state.defeatedGyms?.length ?? 0;
    return (
      profile.value?.badges ?? saveState.value?.badges ?? saveState.value?.defeatedGyms?.length ?? 0
    );
  });

  const pokedexCaught = computed(() => {
    if (isOwnProfile.value) return gameStore.state.pokedex?.length ?? 0;
    return profile.value?.pokedex_caught ?? saveState.value?.pokedex?.length ?? 0;
  });

  const pokedexSeen = computed(() => {
    if (isOwnProfile.value) return gameStore.state.seenPokedex?.length ?? 0;
    return profile.value?.pokedex_seen ?? saveState.value?.seenPokedex?.length ?? 0;
  });

  const trainersDefeated = computed(() => {
    if (isOwnProfile.value) return gameStore.state.stats?.trainersDefeated ?? 0;
    return profile.value?.trainers_defeated ?? saveState.value?.stats?.trainersDefeated ?? 0;
  });

  const wildWins = computed(() => {
    if (isOwnProfile.value) return gameStore.state.stats?.wins ?? 0;
    return profile.value?.wild_wins ?? saveState.value?.stats?.wins ?? 0;
  });

  const pvpWins = computed(() =>
    resolveStatField(
      isOwnProfile.value,
      gameStore.state.pvpStats?.wins,
      profile.value?.pvp_wins,
      saveState.value?.pvpStats?.wins,
      0
    )
  );

  const pvpLosses = computed(() =>
    resolveStatField(
      isOwnProfile.value,
      gameStore.state.pvpStats?.losses,
      profile.value?.pvp_losses,
      saveState.value?.pvpStats?.losses,
      0
    )
  );

  const eloRating = computed(() =>
    resolveStatField(
      isOwnProfile.value,
      gameStore.state.eloRating,
      profile.value?.elo_rating,
      saveState.value?.eloRating,
      DEFAULT_ELO_RATING_BASE
    )
  );

  const warCoins = computed(() =>
    isOwnProfile.value
      ? (gameStore.state.warCoins ?? 0)
      : (profile.value?.war_coins ?? saveState.value?.warCoins ?? 0)
  );

  const criminality = computed(() => {
    if (isOwnProfile.value)
      return (gameStore.state.classData as { criminality?: number } | undefined)?.criminality ?? 0;
    return saveState.value?.classData?.criminality ?? 0;
  });

  const reputation = computed(() => {
    if (isOwnProfile.value)
      return (gameStore.state.classData as { reputation?: number } | undefined)?.reputation ?? 0;
    return saveState.value?.classData?.reputation ?? 0;
  });

  const captureStreak = computed(() => {
    if (isOwnProfile.value)
      return (
        (gameStore.state.classData as { longestStreak?: number } | undefined)?.longestStreak ?? 0
      );
    return saveState.value?.classData?.longestStreak ?? 0;
  });

  const totalWarPoints = computed<number>(() => {
    if (isOwnProfile.value) {
      return useWarStore().weeklyPoints;
    }
    const warMap = saveState.value?.warMyPtsLocal;
    if (!warMap) return 0;
    const points = Object.values(warMap);
    return points.reduce((a: number, b: number) => Number(a) + Number(b), 0);
  });

  const isGymDefeated = (gymId: GymId): boolean => {
    if (isOwnProfile.value) {
      return (gameStore.state.defeatedGyms || []).includes(gymId);
    }
    const gyms = profile.value?.defeated_gyms;
    if (Array.isArray(gyms)) {
      return gyms.some((g: unknown) => typeof g === 'string' && g === gymId);
    }
    if (typeof gyms === 'string') {
      try {
        const parsed: unknown = JSON.parse(gyms);
        if (Array.isArray(parsed)) {
          return parsed.some((g: unknown) => typeof g === 'string' && g === gymId);
        }
      } catch {
        return false;
      }
    }
    return (saveState.value?.defeatedGyms || []).includes(gymId);
  };

  const playtimeHours = computed(() => {
    const secs = isOwnProfile.value
      ? (gameStore.state.playtime ?? 0)
      : (profile.value?.playtime ?? saveState.value?.playtime ?? 0);
    return Math.floor(secs / SECONDS_PER_HOUR_FACTOR);
  });

  const rankedMaxElo = computed(() =>
    resolveStatField(
      isOwnProfile.value,
      gameStore.state.rankedMaxElo,
      profile.value?.ranked_max_elo,
      saveState.value?.rankedMaxElo,
      DEFAULT_ELO_RATING_BASE
    )
  );

  const boxCount = computed(() =>
    isOwnProfile.value
      ? (gameStore.state.box?.length ?? 0)
      : (profile.value?.box_count ?? saveState.value?.box?.length ?? 0)
  );

  const pvpDraws = computed(() =>
    resolveStatField(
      isOwnProfile.value,
      gameStore.state.pvpStats?.draws,
      profile.value?.pvp_draws,
      saveState.value?.pvpStats?.draws,
      0
    )
  );

  const longestStreak = computed(() =>
    resolveStatField(
      isOwnProfile.value,
      gameStore.state.stats?.longestStreak ?? gameStore.state.classData?.longestStreak,
      profile.value?.longest_streak,
      saveState.value?.stats?.longestStreak ?? saveState.value?.classData?.longestStreak,
      0
    )
  );

  const shinyCount = computed(() => {
    const team = isOwnProfile.value ? gameStore.state.team : saveState.value?.team;
    const box = isOwnProfile.value ? gameStore.state.box : saveState.value?.box;
    return computeShiniesCount(isOwnProfile.value, team, box, profile.value?.shiny_count);
  });

  const maxDamage = computed(() =>
    resolveStatField(
      isOwnProfile.value,
      gameStore.state.stats?.maxDamage,
      profile.value?.max_damage,
      saveState.value?.stats?.maxDamage,
      0
    )
  );

  const totalBattles = computed(() => {
    const wins = wildWins.value;
    const trainers = trainersDefeated.value;
    const pvp = pvpWins.value + pvpLosses.value + pvpDraws.value;
    return wins + trainers + pvp;
  });

  const tradeVolume = computed(() =>
    resolveStatField(
      isOwnProfile.value,
      gameStore.state.stats?.tradeVolume,
      profile.value?.trade_volume,
      saveState.value?.stats?.tradeVolume,
      0
    )
  );

  const captureAttempts = computed(() =>
    resolveStatField(
      isOwnProfile.value,
      gameStore.state.stats?.captureAttempts,
      profile.value?.capture_attempts,
      saveState.value?.stats?.captureAttempts,
      0
    )
  );

  const captureSuccesses = computed(() =>
    resolveStatField(
      isOwnProfile.value,
      gameStore.state.stats?.captureSuccesses,
      profile.value?.capture_successes,
      saveState.value?.stats?.captureSuccesses,
      0
    )
  );

  const captureEfficiency = computed(() => {
    const attempts = captureAttempts.value;
    const successes = captureSuccesses.value;
    if (attempts <= 0) return 0;
    return Math.round((successes / attempts) * 100);
  });

  const money = computed(() =>
    isOwnProfile.value ? (gameStore.state.money ?? 0) : (saveState.value?.money ?? 0)
  );
  const battleCoinsCount = computed(() =>
    isOwnProfile.value ? (gameStore.state.battleCoins ?? 0) : (saveState.value?.battleCoins ?? 0)
  );

  const eventMedalCounts = computed(() => {
    const team = isOwnProfile.value ? gameStore.state.team : saveState.value?.team;
    const box = isOwnProfile.value ? gameStore.state.box : saveState.value?.box;
    const savedStats = isOwnProfile.value ? gameStore.state.stats : saveState.value?.stats;
    return computeEventTrophyCounts(
      team,
      box,
      eventMedalsFirstDb.value,
      eventMedalsSecondDb.value,
      eventMedalsThirdDb.value,
      savedStats?.eventMedalsFirst || 0,
      savedStats?.eventMedalsSecond || 0,
      savedStats?.eventMedalsThird || 0
    );
  });

  const eventMedalsFirst = computed(() => eventMedalCounts.value.first);
  const eventMedalsSecond = computed(() => eventMedalCounts.value.second);
  const eventMedalsThird = computed(() => eventMedalCounts.value.third);
  const eventMedalsTotal = computed(() => eventMedalCounts.value.total);

  const eventParticipations = computed(() => {
    const savedStats = isOwnProfile.value ? gameStore.state.stats : saveState.value?.stats;
    const fromSaved = savedStats?.eventParticipations ?? 0;
    return Math.max(eventParticipationsDb.value, fromSaved, eventMedalsTotal.value);
  });

  return {
    badgesCount,
    pokedexCaught,
    pokedexSeen,
    trainersDefeated,
    wildWins,
    pvpWins,
    pvpLosses,
    eloRating,
    warCoins,
    criminality,
    reputation,
    captureStreak,
    totalWarPoints,
    isGymDefeated,
    playtimeHours,
    rankedMaxElo,
    boxCount,
    pvpDraws,
    longestStreak,
    shinyCount,
    maxDamage,
    totalBattles,
    tradeVolume,
    captureAttempts,
    captureSuccesses,
    captureEfficiency,
    money,
    battleCoinsCount,
    eventMedalsFirst,
    eventMedalsSecond,
    eventMedalsThird,
    eventMedalsTotal,
    eventParticipations
  };
}
