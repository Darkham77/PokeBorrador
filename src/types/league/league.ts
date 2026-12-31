import type { PokemonType } from '@/data/battle/types';
import type { ItemId } from '@/data/inventory/items';
import type { NpcSpriteId } from '@/data/pokemon/npcSpriteCatalog';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { Pokemon } from '@/types/pokemon/pokemon';

export const LEAGUE_CHALLENGER_IDS = ['lorelei', 'bruno', 'agatha', 'lance', 'champion'] as const;
export type LeagueChallengerId = (typeof LEAGUE_CHALLENGER_IDS)[number];

export const LEAGUE_TIERS = ['initial', 'rematch', 'free'] as const;
export type LeagueTier = (typeof LEAGUE_TIERS)[number];

export const LEAGUE_MODE_IDS = ['classic', 'title_defense', 'draft'] as const;
export type LeagueModeId = (typeof LEAGUE_MODE_IDS)[number];

export const LEAGUE_MUTATOR_IDS = [
  'no_items',
  'monotype',
  'permadeath_run',
  'room_weather'
] as const;
export type LeagueMutatorId = (typeof LEAGUE_MUTATOR_IDS)[number];

export const LEAGUE_MASTERY_SEAL_IDS = [
  'mutator_clear',
  'monotype_normal',
  'monotype_fire',
  'monotype_water',
  'monotype_grass',
  'monotype_electric',
  'monotype_ice',
  'monotype_fighting',
  'monotype_poison',
  'monotype_ground',
  'monotype_flying',
  'monotype_psychic',
  'monotype_bug',
  'monotype_rock',
  'monotype_ghost',
  'monotype_dragon',
  'monotype_dark',
  'monotype_steel',
  'monotype_fairy'
] as const;
export type LeagueMasterySealId = (typeof LEAGUE_MASTERY_SEAL_IDS)[number];

export const MONOTYPE_SEAL_BY_TYPE: Readonly<Record<PokemonType, LeagueMasterySealId>> =
  Object.freeze({
    normal: 'monotype_normal',
    fire: 'monotype_fire',
    water: 'monotype_water',
    grass: 'monotype_grass',
    electric: 'monotype_electric',
    ice: 'monotype_ice',
    fighting: 'monotype_fighting',
    poison: 'monotype_poison',
    ground: 'monotype_ground',
    flying: 'monotype_flying',
    psychic: 'monotype_psychic',
    bug: 'monotype_bug',
    rock: 'monotype_rock',
    ghost: 'monotype_ghost',
    dragon: 'monotype_dragon',
    dark: 'monotype_dark',
    steel: 'monotype_steel',
    fairy: 'monotype_fairy'
  });

const HALL_OF_FAME_AWARD_IDS = ['mvp', 'iron_wall', 'strategist'] as const;
export type HallOfFameAwardId = (typeof HALL_OF_FAME_AWARD_IDS)[number];

export const TITLE_DEFENSE_CHALLENGER_IDS = [
  'blue_rematch',
  'oak',
  'giovanni',
  'sabrina_ascended',
  'blaine_ascended'
] as const;
export type TitleDefenseChallengerId = (typeof TITLE_DEFENSE_CHALLENGER_IDS)[number];

export interface LeagueTeamMember {
  readonly speciesId: PokemonSpeciesId;
  readonly level: number;
  readonly heldItem?: ItemId;
}

export interface LeagueChallenger {
  readonly id: LeagueChallengerId | TitleDefenseChallengerId;
  readonly name: string;
  readonly title: string;
  readonly specialty: string;
  readonly spriteId: NpcSpriteId;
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
  readonly reputationBonus: number;
  readonly unlockChampionCosmetic: boolean;
  readonly unlockLevelCap100: boolean;
  readonly recordHallOfFame: boolean;
}

export interface LeagueRunPokemonMetric {
  readonly uid?: string;
  readonly speciesId: PokemonSpeciesId;
  readonly name: string;
  readonly kos: number;
  readonly damageTaken: number;
  readonly survivedRedHp: number;
  readonly superEffectiveHits: number;
}

export interface LeagueRunStats {
  readonly totalTurns: number;
  readonly totalKos: number;
  readonly pokemonMetrics: readonly LeagueRunPokemonMetric[];
}

export interface LeagueRoomBattleSummary {
  readonly turns: number;
  readonly pokemonMetrics: readonly LeagueRunPokemonMetric[];
}

export interface LeagueActiveRun {
  readonly tier: LeagueTier;
  readonly mode: LeagueModeId;
  readonly mutators: readonly LeagueMutatorId[];
  readonly monotypeType: PokemonType | null;
  readonly currentRoomIndex: number;
  readonly faintedUids: readonly string[];
  readonly draftTeam: readonly Pokemon[];
  readonly runStats: LeagueRunStats;
  readonly startedAt: string;
}

export interface LeagueAwardsSummary {
  readonly mvp: LeagueRunPokemonMetric | null;
  readonly iron_wall: LeagueRunPokemonMetric | null;
  readonly strategist: LeagueRunPokemonMetric | null;
}

export interface LeagueGhostChallenger {
  readonly id: string;
  readonly trainerName: string;
  readonly mode: LeagueModeId;
  readonly serializedTeam: string;
  readonly inductedAt: string;
}

export interface HallOfFameEntry {
  readonly id: string;
  readonly userId: string;
  readonly trainerName: string;
  readonly tier: LeagueTier;
  readonly mode: LeagueModeId;
  readonly mutators: readonly LeagueMutatorId[];
  readonly turnsCount: number;
  readonly mvpSpeciesId: PokemonSpeciesId | null;
  readonly runNumber: number;
  readonly teamSummary: readonly {
    speciesId: PokemonSpeciesId;
    name: string;
    level: number;
    isShiny?: boolean;
  }[];
  readonly serializedTeam?: string;
  readonly inductedAt: string;
}
