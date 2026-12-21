import type { ItemId } from '@/data/inventory/items';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';

export const LEAGUE_CHALLENGER_IDS = ['lorelei', 'bruno', 'agatha', 'lance', 'champion'] as const;
export type LeagueChallengerId = (typeof LEAGUE_CHALLENGER_IDS)[number];

export const LEAGUE_TIERS = ['initial', 'rematch'] as const;
export type LeagueTier = (typeof LEAGUE_TIERS)[number];

export interface LeagueTeamMember {
  readonly speciesId: PokemonSpeciesId;
  readonly level: number;
  readonly heldItem?: ItemId;
}

export interface LeagueChallenger {
  readonly id: LeagueChallengerId;
  readonly name: string;
  readonly title: string;
  readonly specialty: string;
  readonly spriteId: string;
  readonly introLine: string;
  readonly winLine: string;
  readonly initialTeam: readonly LeagueTeamMember[];
  readonly rematchTeam: readonly LeagueTeamMember[];
}

export interface LeagueRewardItem {
  readonly id: ItemId;
  readonly qty: number;
}

export interface LeagueCompletionRewards {
  readonly money: number;
  readonly battleCoins: number;
  readonly items: readonly LeagueRewardItem[];
  readonly unlockChampionCosmetic: boolean;
  readonly unlockLevelCap100: boolean;
  readonly recordHallOfFame: boolean;
}

export interface LeagueActiveRun {
  readonly tier: LeagueTier;
  readonly currentRoomIndex: number;
  readonly startedAt: string;
}

export interface HallOfFameEntry {
  readonly id: string;
  readonly userId: string;
  readonly trainerName: string;
  readonly tier: LeagueTier;
  readonly runNumber: number;
  readonly teamSummary: readonly {
    speciesId: PokemonSpeciesId;
    name: string;
    level: number;
    isShiny?: boolean;
  }[];
  readonly inductedAt: string;
}
