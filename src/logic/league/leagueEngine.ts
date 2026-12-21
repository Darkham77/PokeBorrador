import {
  LEAGUE_CHALLENGERS_BY_ID,
  LEAGUE_FIRST_CLEAR_BC,
  LEAGUE_FIRST_CLEAR_MONEY,
  LEAGUE_REMATCH_BC,
  LEAGUE_REMATCH_MONEY
} from '@/data/world/pokemonLeague';
import { GAME_TIMEZONE, getGMT3Date } from '@/logic/utils/timeUtils';
import type {
  LeagueChallengerId,
  LeagueCompletionRewards,
  LeagueTeamMember,
  LeagueTier
} from '@/types/league/league';

/**
 * Returns a deterministic ISO week key (YYYY-Www) in GMT-3 (Monday 00:00 reset).
 */
export function getLeagueWeekKey(instant?: Temporal.Instant): string {
  const zdt = instant ? instant.toZonedDateTimeISO(GAME_TIMEZONE) : getGMT3Date();
  const year = zdt.yearOfWeek ?? zdt.year;
  const week = String(zdt.weekOfYear ?? 1).padStart(2, '0');
  return `${year}-W${week}`;
}

export function getLeagueChallengerTeam(
  challengerId: LeagueChallengerId,
  tier: LeagueTier
): readonly LeagueTeamMember[] {
  const challenger = LEAGUE_CHALLENGERS_BY_ID[challengerId];
  return tier === 'initial' ? challenger.initialTeam : challenger.rematchTeam;
}

export interface ResolveLeagueRewardsParams {
  readonly isFirstTime: boolean;
  readonly currentWeekKey: string;
  readonly lastRematchRewardWeek: string | null | undefined;
}

export function resolveLeagueCompletionRewards(
  params: ResolveLeagueRewardsParams
): LeagueCompletionRewards {
  if (params.isFirstTime) {
    return {
      money: LEAGUE_FIRST_CLEAR_MONEY,
      battleCoins: LEAGUE_FIRST_CLEAR_BC,
      items: [
        { id: 'naturepatch', qty: 1 },
        { id: 'abilitypill', qty: 1 }
      ],
      unlockChampionCosmetic: true,
      unlockLevelCap100: true,
      recordHallOfFame: true
    };
  }

  const rematchEligible = params.lastRematchRewardWeek !== params.currentWeekKey;
  if (rematchEligible) {
    return {
      money: LEAGUE_REMATCH_MONEY,
      battleCoins: LEAGUE_REMATCH_BC,
      items: [],
      unlockChampionCosmetic: false,
      unlockLevelCap100: false,
      recordHallOfFame: true
    };
  }

  return {
    money: 0,
    battleCoins: 0,
    items: [],
    unlockChampionCosmetic: false,
    unlockLevelCap100: false,
    recordHallOfFame: true
  };
}
