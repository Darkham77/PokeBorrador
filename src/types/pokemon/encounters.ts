import type { DisplayText } from '@francogp/auditor';

import type { ItemId } from '@/data/inventory/items';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { GymId } from '@/data/world/gyms';
import type { MapRouteId } from '@/data/world/map-assets';
import type { Event } from '@/logic/events/eventEngine';
import type { NpcArchetype } from '@/logic/utils/npcSpriteRouter';
import type { DayPhase } from '@/logic/utils/timeUtils';
import type { WeatherId, WeatherMechanical } from '@/logic/weather/weatherRegistry';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { FactionId, GenderId, PlayerClassId, PlayerClassState } from '@/types/system/game';
import type { DominanceInfo } from '@/types/system/stores';
import type { FishingRodTier } from '@/types/world/adventure';

export const ENCOUNTER_TYPES = [
  'wild',
  'trainer',
  'fishing',
  'guardian',
  'defender',
  'archaeology',
  'rival'
] as const;
export type EncounterType = (typeof ENCOUNTER_TYPES)[number];

export const ADVENTURE_EVENT_TYPES = [
  'combat',
  'combat_won',
  'obstacle_cut',
  'obstacle_strength',
  'obstacle_rock_smash',
  'fishing'
] as const;
export type AdventureEventType = (typeof ADVENTURE_EVENT_TYPES)[number];

export const ROUTE_SPAWN_TABS = ['pokemon', 'item', 'fishing', 'npc'] as const;
export type RouteSpawnTab = (typeof ROUTE_SPAWN_TABS)[number];

export interface ActiveWarDefenderInfo {
  id: string;
  ownerName: DisplayText;
  ownerPlayerClass: PlayerClassId;
  ownerGender: GenderId;
  faction: FactionId;
  pokemon: Pokemon;
}

export interface Encounter {
  type: EncounterType;
  pokemon?: Pokemon;
  rarity?: number;
  pts?: number;
  faction?: FactionId;
  defender?: ActiveWarDefenderInfo;
}

export interface MapLocationWeatherConfig {
  exclusive?: PokemonSpeciesId[] | Partial<Record<PokemonSpeciesId, number>>;
  visitors?: PokemonSpeciesId[] | Partial<Record<PokemonSpeciesId, number>>;
  fishingExclusive?: PokemonSpeciesId[] | Partial<Record<PokemonSpeciesId, number>>;
  fishingVisitors?: PokemonSpeciesId[] | Partial<Record<PokemonSpeciesId, number>>;
}

export interface FishingTierPool {
  readonly pool: readonly PokemonSpeciesId[];
  readonly rates: readonly number[];
  readonly lv: readonly [number, number];
}

export type MapFishingPools = Record<FishingRodTier, FishingTierPool>;

export interface MapLocation {
  id: MapRouteId;
  name: DisplayText;
  icon?: DisplayText;
  badges?: number;
  desc?: DisplayText;
  isCave?: boolean;
  isIndoors?: boolean;
  isLeagueHub?: boolean;
  isCrystalCave?: boolean;
  isMountain?: boolean;
  isPlains?: boolean;
  isForest?: boolean;
  isDesert?: boolean;
  isSwamp?: boolean;
  isCoastal?: boolean;
  isUrban?: boolean;
  isArctic?: boolean;
  isVolcanic?: boolean;
  visibleInWorldMap?: boolean;
  supportedCycles?: readonly DayPhase[];
  weatherEnabled?: boolean;
  allowedWeathers?: readonly WeatherId[];
  fixedCycle?: DayPhase;
  fixedWeather?: WeatherId;
  wild?: {
    morning?: PokemonSpeciesId[];
    day?: PokemonSpeciesId[];
    dusk?: PokemonSpeciesId[];
    night?: PokemonSpeciesId[];
  };
  rates?: {
    morning?: number[];
    day?: number[];
    dusk?: number[];
    night?: number[];
  };
  lv: number[];
  fishing?: MapFishingPools;
  surf?: {
    pool: PokemonSpeciesId[];
    rates: number[];
    lv: number[];
  };
  archaeology?: {
    pool: PokemonSpeciesId[];
    rates: number[];
    lv: number[];
  };
  weather?: Partial<Record<WeatherId | WeatherMechanical, MapLocationWeatherConfig>>;
  trainerChances?: Partial<Record<NpcArchetype, number>>;
}

export type EncounterSurface = 'grass' | 'water' | 'fishing';

export interface EncounterOptions {
  forceEncounter?: boolean;
  surface?: EncounterSurface;
  activeEvents?: Event[];
  shinyMultiplier?: number;
  weather?: WeatherId;
  cycle?: DayPhase;
  dominanceData?: Partial<Record<MapRouteId, DominanceInfo>> | null;
  eventTrainerBonus?: number;
  eventFishingBonus?: number;
  eventRivalBonus?: number;
  getSpeciesBonus?: (id: PokemonSpeciesId) => number;
}

export const GATHERING_TOOL_TIERS = ['standard', 'good', 'super'] as const;
export type GatheringToolTier = (typeof GATHERING_TOOL_TIERS)[number];

export interface EncounterState {
  faction: FactionId | null;
  dailyGuardianCaptures?: MapRouteId[];
  repelSecs?: number;
  equippedFishingRod?: FishingRodTier | null;
  pickaxeSecs?: number;
  pickaxeType?: GatheringToolTier | null;
  brushSecs?: number;
  brushType?: GatheringToolTier | null;
  incenseSecs?: number;
  incenseType?: ItemId | null;
  articunoTicketSecs?: number;
  mewtwoTicketSecs?: number;
  ceruleanTicketSecs?: number;
  safariTicketSecs?: number;
  shinyBoostSecs?: number;
  ivScannerSecs?: number;
  team?: Pokemon[];
  trainerChance?: number;
  eloRating?: number;
  playerClass?: PlayerClassId | null;
  classLevel?: number;
  classData?: Partial<PlayerClassState>;
  gymProgress?: Partial<
    Record<GymId, { easy: boolean; normal: boolean; hard: boolean; attempts: number }>
  >;
}
