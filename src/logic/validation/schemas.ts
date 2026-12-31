/**
 * src/logic/validation/schemas.ts
 *
 * Lightweight, tree-shakable, zero-fallback validation schemas using Valibot.
 * Secures data boundaries at network, state, and local DB layers.
 * Follows strict Domain-Type-First governance and fail-fast validation.
 */

import {
  object,
  string,
  number,
  safeParse,
  union,
  array,
  record,
  optional,
  nullable,
  literal,
  boolean,
  unknown,
  picklist,
  custom,
  type InferOutput,
  type InferInput,
  type SafeParseResult
} from 'valibot';

import { POKEMON_TYPES } from '@/data/battle/types';
import { isPokemonSpeciesId, type PokemonSpeciesId } from '@/data/pokemon/pokedex';
import {
  LEAGUE_MASTERY_SEAL_IDS,
  LEAGUE_MODE_IDS,
  LEAGUE_MUTATOR_IDS,
  LEAGUE_TIERS
} from '@/types/league/league';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { PersistedGameState } from '@/types/system/game.ts';
import {
  ADVENTURE_HM_IDS,
  FISHING_ROD_TIERS,
  GAUNTLET_IDS,
  KANTO_KEY_ITEM_IDS,
  KANTO_QUEST_IDS,
  KANTO_STORY_FLAG_IDS,
  LAND_MOUNT_IDS,
  STATIC_ENCOUNTER_IDS
} from '@/types/world/adventure.ts';

import {
  userProfileSchema,
  trainerNameSchema,
  authLoginSchema,
  authRegisterSchema,
  authPasswordResetSchema,
  chatMessageSchema,
  networkActionSchema
} from './subschemas/authSchemas.ts';
import { activeBattleSchema } from './subschemas/battleSchemas.ts';
import { pokemonSchema, pokemonEggSchema, daycareEggSchema } from './subschemas/pokemonSchemas.ts';
import {
  daycareMissionSchema,
  claimItemSchema,
  notificationItemSchema,
  tradeOfferSchema,
  gtsListingSchema
} from './subschemas/socialSchemas.ts';

// Re-export all subschemas and DTO types
export * from './subschemas/authSchemas.ts';
export * from './subschemas/pokemonSchemas.ts';
export * from './subschemas/battleSchemas.ts';
export * from './subschemas/socialSchemas.ts';

// ==========================================
// SAVE DATA SCHEMAS
// ==========================================

export const activeMissionSchema = object({
  id: picklist(['mission_6h', 'mission_12h', 'mission_24h']),
  startedAt: number(),
  endsAt: number(),
  targetPokemonUid: optional(string()),
  targetPokemonIdx: optional(number()),
  targetPokemonSpecies: optional(string()),
  targetZone: optional(string()),
  streak: optional(number()),
  projectedReward: optional(number()),
  rewards: optional(record(string(), number())),
  status: optional(string())
});

export const rankedTierIdSchema = picklist([
  'madera',
  'bronce',
  'plata',
  'oro',
  'platino',
  'diamante',
  'maestro'
]);

export const rankedSeasonMedalSchema = object({
  id: string(),
  seasonName: string(),
  tournamentName: optional(string()),
  themeId: optional(string()),
  tier: rankedTierIdSchema,
  rank: optional(number()),
  finalElo: number(),
  awardedAt: string()
});

export const personalPvPMatchSummarySchema = object({
  id: string(),
  battleCode: string(),
  opponentId: string(),
  opponentName: string(),
  opponentAvatar: optional(string()),
  format: picklist(['3v3', '6v6']),
  isRanked: boolean(),
  result: picklist(['victory', 'defeat', 'draw']),
  deltaElo: optional(number()),
  turnsCount: number(),
  timestamp: string()
});

export const classDataSchema = object({
  captureStreak: number(),
  longestStreak: number(),
  reputation: number(),
  blackMarketSales: number(),
  criminality: number(),
  blackMarketDaily: optional(
    object({
      date: string(),
      items: array(string()),
      purchased: array(string())
    })
  ),
  activeMission: optional(nullable(activeMissionSchema)),
  extortedRouteId: optional(nullable(string())),
  extortedRouteTimestamp: optional(nullable(string())),
  lastEggScanDate: optional(nullable(string())),
  officialRouteId: optional(nullable(string())),
  officialRouteTimestamp: optional(nullable(string())),
  kitCaptures: optional(number())
});

export const kantoProgressSchema = object({
  hms: array(picklist(ADVENTURE_HM_IDS)),
  keyItems: array(picklist(KANTO_KEY_ITEM_IDS)),
  storyFlags: array(picklist(KANTO_STORY_FLAG_IDS)),
  completedQuests: array(picklist(KANTO_QUEST_IDS)),
  activeQuests: array(picklist(KANTO_QUEST_IDS)),
  completedGauntlets: optional(array(picklist(GAUNTLET_IDS))),
  clearedStaticEncounters: optional(array(picklist(STATIC_ENCOUNTER_IDS))),
  discoveredNodeIds: optional(array(string()))
});

export const saveDataSchema = object({
  trainer: string(),
  gender: optional(union([literal('h'), literal('m')])),
  last_renamed_at: optional(nullable(string())),
  badges: number(),
  balls: number(),
  money: number(),
  battleCoins: number(),
  eggs: optional(array(pokemonEggSchema)),
  trainerLevel: number(),
  trainerExp: number(),
  trainerExpNeeded: number(),
  trainerChance: optional(number()),
  inventory: record(string(), number()),
  map: optional(
    object({
      currentMap: string(),
      region: string(),
      lastNavigateAt: number(),
      adventureNodeId: optional(string())
    })
  ),
  kantoProgress: optional(kantoProgressSchema),
  team: array(pokemonSchema),
  box: array(nullable(pokemonSchema)),
  pokedex: array(string()),
  seenPokedex: array(string()),
  defeatedGyms: array(string()),
  gymProgress: optional(record(string(), unknown())),
  lastGymWins: optional(record(string(), union([number(), string()]))),
  lastGymAttempts: optional(record(string(), union([number(), string()]))),
  hasChampionTitle: optional(boolean()),
  activeLeagueRun: optional(
    nullable(
      object({
        tier: picklist(LEAGUE_TIERS),
        mode: picklist(LEAGUE_MODE_IDS),
        mutators: array(picklist(LEAGUE_MUTATOR_IDS)),
        monotypeType: nullable(picklist(POKEMON_TYPES)),
        currentRoomIndex: number(),
        faintedUids: array(string()),
        draftTeam: array(custom<Pokemon>((val) => typeof val === 'object' && val !== null)),
        runStats: object({
          totalTurns: number(),
          totalKos: number(),
          pokemonMetrics: array(
            object({
              uid: optional(string()),
              speciesId: custom<PokemonSpeciesId>(
                (val) => typeof val === 'string' && isPokemonSpeciesId(val)
              ),
              name: string(),
              kos: number(),
              damageTaken: number(),
              survivedRedHp: number(),
              superEffectiveHits: number()
            })
          )
        }),
        startedAt: string()
      })
    )
  ),
  leagueMasterySeals: optional(array(picklist(LEAGUE_MASTERY_SEAL_IDS))),
  unlockedCosmetics: optional(array(string())),
  starterChosen: boolean(),
  lastRankedSeason: optional(nullable(string())),
  rankedMedals: optional(array(rankedSeasonMedalSchema)),
  nick_style: optional(nullable(string())),
  avatar_style: optional(nullable(string())),
  stats: optional(record(string(), unknown())),
  guardianCaptures: optional(record(string(), string())),
  eloRating: number(),
  pvpStats: object({
    wins: number(),
    losses: number(),
    draws: number()
  }),
  rankedMaxElo: number(),
  rankedRewardsClaimed: optional(array(string())),
  passiveTeamUids: optional(array(string())),
  passiveTeamActive: boolean(),
  activeBattle: optional(nullable(activeBattleSchema)),
  daycare_missions: optional(array(daycareMissionSchema)),
  daycare_mission_refreshes: number(),
  safariTicketSecs: optional(number()),
  ceruleanTicketSecs: optional(number()),
  articunoTicketSecs: optional(number()),
  mewtwoTicketSecs: optional(number()),
  repelSecs: optional(number()),
  equippedLandMount: picklist(LAND_MOUNT_IDS),
  equippedFishingRod: nullable(picklist(FISHING_ROD_TIERS)),
  pickaxeSecs: optional(number()),
  pickaxeType: optional(nullable(string())),
  brushSecs: optional(number()),
  brushType: optional(nullable(string())),
  shinyBoostSecs: optional(number()),
  amuletCoinSecs: optional(number()),
  luckyEggSecs: optional(number()),
  ivScannerSecs: optional(number()),
  incenseSecs: optional(number()),
  incenseType: optional(nullable(string())),
  daycare_berry_egg_time: optional(number()),
  daycareWarehouse: optional(array(union([daycareEggSchema, pokemonSchema]))),
  boxCount: number(),
  chats: optional(record(string(), unknown())),
  playerClass: optional(
    nullable(
      union([literal('cazabichos'), literal('criador'), literal('rocket'), literal('entrenador')])
    )
  ),
  classLevel: number(),
  classXP: number(),
  classData: classDataSchema,
  faction: optional(nullable(union([literal('union'), literal('poder')]))),
  warCoins: number(),
  warCoinsSpent: number(),
  warDailyCap: optional(record(string(), record(string(), optional(number())))),
  warDailyCoins: optional(record(string(), optional(number()))),
  warMyPtsLocal: optional(record(string(), number())),
  warPointsAccumulator: optional(number()),
  lastResolvedWeek: optional(nullable(string())),
  claimQueue: optional(array(claimItemSchema)),
  pvpTeam: optional(array(string())),
  pvpTeam6: optional(array(string())),
  pvpMatchHistory: optional(array(personalPvPMatchSummarySchema)),
  lastResolvedSeasonId: optional(string()),
  dailyGymRematches: optional(record(string(), string())),
  warTeam: optional(array(string())),
  warSlots: optional(number()),
  notificationHistory: optional(
    array(union([notificationItemSchema, string(), record(string(), unknown())]))
  ),
  marketSoldSeenIds: optional(array(union([string(), number()]))),
  lastPokemonCenterHeal: optional(number()),
  playtime: optional(number()),
  lastSeen: optional(union([number(), string()])),
  _last_updated: optional(number())
});

// ==========================================
// VALIDATION HELPER FUNCTIONS
// ==========================================

export function validateUserProfile(data: unknown): SafeParseResult<typeof userProfileSchema> {
  return safeParse(userProfileSchema, data);
}

export function validateNetworkAction(data: unknown): SafeParseResult<typeof networkActionSchema> {
  return safeParse(networkActionSchema, data);
}

export function validateTrainerName(data: unknown): SafeParseResult<typeof trainerNameSchema> {
  return safeParse(trainerNameSchema, data);
}

export function validateChatMessage(data: unknown): SafeParseResult<typeof chatMessageSchema> {
  return safeParse(chatMessageSchema, data);
}

export function validateTradeOffer(data: unknown): SafeParseResult<typeof tradeOfferSchema> {
  return safeParse(tradeOfferSchema, data);
}

export function validateGtsListing(data: unknown): SafeParseResult<typeof gtsListingSchema> {
  return safeParse(gtsListingSchema, data);
}

export function validateAuthLogin(data: unknown): SafeParseResult<typeof authLoginSchema> {
  return safeParse(authLoginSchema, data);
}

export function validateAuthRegister(data: unknown): SafeParseResult<typeof authRegisterSchema> {
  return safeParse(authRegisterSchema, data);
}

export function validateAuthPasswordReset(
  data: unknown
): SafeParseResult<typeof authPasswordResetSchema> {
  return safeParse(authPasswordResetSchema, data);
}

export function validateSaveData(data: unknown): SafeParseResult<typeof saveDataSchema> {
  return safeParse(saveDataSchema, data);
}

export type SaveDataDto = InferOutput<typeof saveDataSchema>;
export type SaveDataInputDto = InferInput<typeof saveDataSchema>;

// Compile-time persistence assertion: SaveDataDto must cover 100% of PersistedGameState keys
type AssertSaveSchemaParity<TActual, TExpected> = [keyof TExpected] extends [keyof TActual]
  ? true
  : { missingInSchema: Exclude<keyof TExpected, keyof TActual> };

export type _VerifySaveDataSchemaParity = AssertSaveSchemaParity<SaveDataDto, PersistedGameState>;
