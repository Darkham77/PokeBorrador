/**
 * GAMEPLAY & COMBAT CONSTANTS (SINGLE SOURCE OF TRUTH)
 * Centralized constant definitions for levels, ELO, stats, minigames, and damage variance.
 */

import type { ItemId } from '@/data/inventory/items';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';

/** Minimum legal level for Pokémon in the engine. */
export const MINIMUM_POKEMON_LEVEL = 1;

/** Maximum legal level for Pokémon in the engine. */
export const MAXIMUM_POKEMON_LEVEL = 100;

/** Generation number constants for generation-dependent battle mechanics and weather rules. */
export const KANTO_GENERATION_NUM = 1;
export const JOHTO_GENERATION_NUM = 2;
export const HOENN_GENERATION_NUM = 3;
export const SINNOH_GENERATION_NUM = 4;
export const UNOVA_GENERATION_NUM = 5;
export const KALOS_GENERATION_NUM = 6;
export const ALOLA_GENERATION_NUM = 7;
export const GALAR_GENERATION_NUM = 8;
export const PALDEA_GENERATION_NUM = 9;

/** Probability chance of a normal NPC trainer rewarding a baby egg upon victory (2%). */
export const NPC_NORMAL_BABY_EGG_DROP_CHANCE = 0.02;

/** Probability chance of a Rival rewarding a baby egg upon victory (5%). */
export const RIVAL_BABY_EGG_DROP_CHANCE = 0.05;

/** Pool of valid baby Pokémon species rewarded from NPC egg drops. */
export const NPC_BABY_POKEMON_POOL: readonly PokemonSpeciesId[] = [
  'pichu',
  'cleffa',
  'igglybuff',
  'togepi',
  'tyrogue',
  'smoochum',
  'elekid',
  'magby',
  'eevee'
] as const;

/** Standard 2 decimal places rounding precision. */
export const DECIMAL_PLACES_PRECISION_TWO = 2;

/** Base EXP reward factor per average level for Gym victories. */
export const GYM_REWARD_BASE_EXP_FACTOR = 180;

/** Base Poké-dollar reward factor per average level for Gym victories. */
export const GYM_REWARD_BASE_MONEY_FACTOR = 30;

/** Maximum number of active moves a Pokémon can carry (4 slots). */
export const MAX_LEARNED_MOVES_SLOTS = 4;

/** Default starting ELO for new competitive trainers. */
export const DEFAULT_INITIAL_ELO = 1000;

/** Canonical battle terrains recognized by the engine. */
export const CANONICAL_TERRAINS = [
  'electricterrain',
  'grassyterrain',
  'mistyterrain',
  'psychicterrain'
] as const;
export const CANONICAL_TERRAINS_SET = new Set<CanonicalTerrain>(CANONICAL_TERRAINS);
export type CanonicalTerrain = (typeof CANONICAL_TERRAINS)[number];

/** Default starting friendship value for newly caught Pokémon. */
export const DEFAULT_FRIENDSHIP_VALUE = 70;

/** Maximum friendship value for Pokémon (255). */
export const MAXIMUM_FRIENDSHIP_VALUE = 255;

/** Minimum character length for user login / account username. */
export const MIN_USERNAME_LENGTH = 3;

/** Maximum character length for user login / account username. */
export const MAX_USERNAME_LENGTH = 20;

/** Minimum character length for in-game trainer display name. */
export const MIN_TRAINER_NAME_LENGTH = 3;

/** Maximum character length for in-game trainer display name. */
export const MAX_TRAINER_NAME_LENGTH = 15;

/** Minimum trainer level. */
export const MIN_TRAINER_LEVEL = 1;

/** Maximum trainer level. */
export const MAX_TRAINER_LEVEL = 100;

/** Maximum trainer rank progression level (caps at 30 in TRAINER_RANKS). */
export const MAX_TRAINER_RANK_LEVEL = 30;

/** Default fallback base stat when undefined (100). */
export const DEFAULT_FALLBACK_BASE_STAT = 100;

/** Denominator scaling factor for Rocket criminality trainer chance. */
export const CRIMINALITY_DENOMINATOR_FACTOR = 10;

/** Criminality points gained per successful Rocket item steal. */
export const CRIMINALITY_GAINED_ON_STEAL = 10;

/** Rocket sell price level multiplier factor ($50 per level). */
export const ROCKET_SELL_LEVEL_MULTIPLIER = 50;

/** Maximum possible total IV sum across all 6 stats (31 * 6 = 186). */
export const MAX_TOTAL_IVS_STAT_SUM = 186;

/** Maximum Rocket sell price IV bonus dollar amount ($500). */
export const ROCKET_SELL_IV_BONUS_CAP = 500;

/** Rocket cut fraction multiplier applied to selling price (80%). */
export const ROCKET_SELL_CUT_MULTIPLIER = 0.8;

/** Maximum number of active war zones in faction war engine (12). */
export const MAX_ACTIVE_WAR_ZONES = 12;

/** Rarity threshold for Elite Guardians. */
export const ELITE_GUARDIAN_RARITY_THRESHOLD = 85;

/** Rarity threshold for Legendary Guardians. */
export const LEGENDARY_GUARDIAN_RARITY_THRESHOLD = 95;

/** Rarity threshold for Rare Guardians. */
export const RARE_GUARDIAN_RARITY_THRESHOLD = 60;

/** Hash bitwise shift factor for seed calculations (5 bits). */
export const HASH_SHIFT_BITS = 5;

/** Default 4-element PRNG seed tuple for battle replay initialization. */
export const DEFAULT_INITIAL_BATTLE_SEED: readonly [number, number, number, number] = [
  0, 0, 0, 0
] as const;

/** Modulo scale factor for random guardian generator. */
export const GUARDIAN_RANDOM_SCALE = 100;

export const BASE_GUARDIAN_POINTS = 150;
export const RARE_GUARDIAN_POINTS = 300;
export const ELITE_GUARDIAN_POINTS = 750;
export const MAX_SINGLE_STAT_IV = 31;
export const EGG_SCANNER_MIN_CLASS_LEVEL = 10;

/** Standard STAB power multiplier (1.5x). */
export const STAB_STANDARD_MULTIPLIER = 1.5;

/** Adaptability ability STAB power multiplier (2.0x). */
export const STAB_ADAPTABILITY_MULTIPLIER = 2.0;

/** Low-HP ability (Blaze, Torrent, Overgrow, Swarm) multiplier (1.5x). */
export const LOW_HP_ABILITY_MULTIPLIER = 1.5;

/** Technician ability maximum power threshold cap (60 BP). */
export const TECHNICIAN_POWER_CAP = 60;

/** Technician ability damage multiplier for moves at or under power cap (1.5x). */
export const TECHNICIAN_BOOST_MULTIPLIER = 1.5;

/** Sand Force ability power multiplier (1.3x). */
export const SAND_FORCE_MULTIPLIER = 1.3;

/** Guts ability physical attack multiplier when affected by a status condition (1.5x). */
export const GUTS_STATUS_ATK_MULTIPLIER = 1.5;

/** Lucky Egg held item experience multiplier (1.5x). */
export const LUCKY_EGG_EXP_MULTIPLIER = 1.5;

/** Day cycle daytime boost multiplier for matching move types (1.2x). */
export const DAY_CYCLE_BOOST_MULTIPLIER = 1.2;

/** Held item type-boosting item damage multiplier (1.2x e.g. Charcoal, Mystic Water). */
export const HELD_ITEM_TYPE_BOOST_MULTIPLIER = 1.2;

/** Choice item stat boost multiplier (Choice Band, Choice Specs, Choice Scarf: 1.5x). */
export const CHOICE_ITEM_STAT_MULTIPLIER = 1.5;

/** Default base critical hit rate (6.25% or 1/16). */
export const DEFAULT_CRIT_RATE = 0.0625;

/** Scope Lens item critical hit rate (12%). */
export const SCOPE_LENS_CRIT_RATE = 0.12;

/** Focus Energy status critical hit rate (25%). */
export const FOCUS_ENERGY_CRIT_RATE = 0.25;

/** Standard accuracy/evasion base stat level. */
export const DEFAULT_ACCURACY_BASE_STAT = 100;

/** Days count in a calendar week. */
export const DAYS_PER_WEEK = 7;

/** ISO-8601 day index for Monday (1). */
export const ISO_DAY_MONDAY = 1;

/** ISO-8601 day index for Friday (5). */
export const ISO_DAY_FRIDAY = 5;

/** ISO-8601 day index for Sunday (7). */
export const ISO_DAY_SUNDAY = 7;

/** Shiny rate multiplier when controlling map dominance (1.1x = +10%). */
export const DOMINANCE_BONUS_SHINY_MULT = 1.1;

/** EXP gain multiplier when controlling map dominance (1.3x). */
export const DOMINANCE_BONUS_EXP_MULT = 1.3;

/** Guaranteed IV bonus when controlling map dominance (+1). */
export const DOMINANCE_BONUS_IV_BOOST = 1;

/** Type effectiveness multiplier thresholds. */
export const TYPE_EFFECTIVENESS_THRESHOLDS = {
  IMMUNE: 0,
  SUPER_EFFECTIVE: 2.0,
  NOT_VERY_EFFECTIVE: 0.5
} as const;

/** XP threshold table for player class level progression. */
export const CLASS_XP_THRESHOLD_RANKS: readonly number[] = [
  100, 250, 500, 900, 1400, 2100, 3000, 4200, 6000, 8500, 11500, 15000, 19000, 23500, 28500, 34000,
  40000, 46500, 53500, 61000, 69000, 77500, 86500, 96000, 106000, 116500, 127500, 139000, 151500
] as const;

/** Total number of global guardian rotations per calendar day (12 spawns). */
export const GUARDIANS_PER_DAY = 12;

/** Duration of each global guardian window in hours (24 / 12 = 2 hours). */
export const GUARDIAN_WINDOW_HOURS = 2;

/** Encounter chance for the active global guardian on its route (8%). */
export const GUARDIAN_ENCOUNTER_CHANCE_PERCENT = 0.08;

/** Standard levels for conflict zone guardian tiers. */
export const GUARDIAN_LEVELS = {
  COMMON_MIN: 40,
  COMMON_LOW: 41,
  COMMON_MID_LOW: 42,
  COMMON_MID: 43,
  COMMON_MID_HIGH: 44,
  COMMON_HIGH: 45,
  RARE_MIN: 46,
  RARE_LOW: 47,
  RARE_MID: 48,
  RARE_HIGH: 50,
  ELITE_LOW: 52,
  ELITE_MID: 55,
  ELITE_HIGH: 60
} as const;

/** Maximum simulated points for local dominance calculation. */
export const LOCAL_DOMINANCE_MAX_POINTS = 500;

/** Default minigame rarity value. */
export const DEFAULT_MINIGAME_RARITY = 50;

/** Showdown damage variance minimum multiplier (0.85). */
export const SHOWDOWN_DAMAGE_VARIANCE_MIN = 0.85;

/** Showdown damage variance maximum multiplier exclusive (1.00). */
export const SHOWDOWN_DAMAGE_VARIANCE_MAX_EXCLUSIVE = 1.0;

/** Battle stage stat modifier multiplier lookup table (-6 to +6). */
export const BATTLE_STAGE_STAT_MULTIPLIERS: readonly number[] = [
  2 / 8,
  2 / 7,
  2 / 6,
  2 / 5,
  2 / 4,
  2 / 3,
  2 / 2,
  3 / 2,
  4 / 2,
  5 / 2,
  6 / 2,
  7 / 2,
  8 / 2
] as const;

/** Battle stage accuracy/evasion modifier multiplier lookup table (-6 to +6). */
export const BATTLE_STAGE_ACC_MULTIPLIERS: readonly number[] = [
  3 / 9,
  3 / 8,
  3 / 7,
  3 / 6,
  3 / 5,
  3 / 4,
  3 / 3,
  4 / 3,
  5 / 3,
  6 / 3,
  7 / 3,
  8 / 3,
  9 / 3
] as const;

/** Maximum stat stage offset (+6 / -6). */
export const BATTLE_MAX_STAGE_OFFSET = 6;

/** Minimum battle stat stage (-6). */
export const MIN_BATTLE_STAT_STAGE = -6;

/** Maximum battle stat stage (+6). */
export const MAX_BATTLE_STAT_STAGE = 6;

/** Total stat stage count (13 stages from -6 to +6). */
export const BATTLE_TOTAL_STAGES_COUNT = 13;

/** Maximum possible IV (Individual Value) for a single stat in standard Pokémon mechanics. */
export const MAX_STAT_IV = 31;

// --- Box store constants ---
/** Criminality points added per Pokémon sold in black-market mode. */
export const BLACK_MARKET_CRIMINALITY_PER_SALE = 10;

/** Default black market discount multiplier for Rocket members (20%). */
export const BLACK_MARKET_DEFAULT_DISCOUNT = 0.2;

/** Conversion exchange rate from Battle Coins (BC) to Pokédollars (50₽ per BC). */
export const BATTLE_COIN_TO_MONEY_RATE = 50;

/** Base cost in Pokédollars to purchase the first box slot. */
export const BOX_BASE_BUY_COST = 500_000;

/** Cost in Pokédollars to purchase a box slot at count ≥ 5. */
export const BOX_ADVANCED_BUY_COST = 1_000_000;

// --- Breeding constants ---
/** Base shiny rate denominator (1/4096 without chain/charm). */
export const BASE_SHINY_DENOMINATOR = 4096;

// --- Breeding cost tiers ---
/** Max perfect IVs to qualify for the cheapest breeding tier. */
export const BREEDING_TIER_1_MAX_PERFECT_IVS = 2;
/** Breeding cost for tier 1 (lowest IV count). */
export const BREEDING_COST_LOWEST_TIER = 2_000;
/** Max perfect IVs to qualify for the mid-low breeding tier. */
export const BREEDING_TIER_2_MAX_PERFECT_IVS = 5;
/** Breeding cost for tier 2. */
export const BREEDING_COST_MID_LOW_TIER = 5_000;
/** Max perfect IVs to qualify for the mid-high breeding tier. */
export const BREEDING_TIER_3_MAX_PERFECT_IVS = 8;
/** Breeding cost for tier 3. */
export const BREEDING_COST_MID_HIGH_TIER = 12_000;
/** Breeding cost for tier 4 (max perfect IVs). */
export const BREEDING_COST_MAXIMUM_TIER = 25_000;

/** GTS max active price filter (1,000,000 pokédollars). */
export const GTS_MAX_PRICE_FILTER = 1_000_000;

/** Online presence window in milliseconds (5 minutes). */
export const ONLINE_PRESENCE_WINDOW_MS = 300_000;

/** PvP invite expiry window in milliseconds (60 seconds). */
export const PVP_INVITE_EXPIRY_MS = 60_000;

/** Navigate throttle delay in milliseconds (400ms). */
export const NAVIGATE_THROTTLE_MS = 400;

/** Pity timer elapsed threshold for trainer chance increment in milliseconds (2 minutes = 120s). */
export const PITY_TIMER_INCREMENT_THRESHOLD_MS = 120_000;

/** Maximum trainer encounter chance percent cap. */
export const TRAINER_CHANCE_MAX_PERCENT = 20;

/** Trainer encounter chance increment step per pity interval. */
export const TRAINER_CHANCE_INCREMENT_STEP = 5;

/** Default trainer encounter chance percent on map load. */
export const TRAINER_CHANCE_DEFAULT_PERCENT = 5;

/** Modals opening animation fallback duration in seconds (0.45s). */
export const MODAL_OPENING_FALLBACK_DURATION_SEC = 0.45;

/** Modals closing animation fallback duration in seconds (0.5s). */
export const MODAL_CLOSING_FALLBACK_DURATION_SEC = 0.5;

/** EggWarehouse max eggs per slot batch poll interval in seconds (10s). */
export const EGG_POLLER_INTERVAL_SEC = 10;

/** Max eggs in warehouse before blocking more fossil cloning. */
export const EGG_WAREHOUSE_MAX_CAPACITY = 30;

/** Max eggs a trainer can carry simultaneously in inventory (6). */
export const MAX_CARRIED_EGGS = 6;

/** Max NPC eggs a trainer can carry simultaneously (1 extra reserved slot). */
export const MAX_NPC_CARRIED_EGGS = 1;

/** Max total eggs (regular daycare + NPC) a trainer can carry simultaneously in incubator (7). */
export const MAX_TOTAL_CARRIED_EGGS = MAX_CARRIED_EGGS + MAX_NPC_CARRIED_EGGS;

/** Distinctive visual tint applied to baby eggs gifted by NPC trainers and Rivals. */
export const NPC_EGG_TINT = 'rgba(239, 68, 68, 0.75)';

/** Base success chance per fossil consumed during fossil cloning (5%). */
export const FOSSIL_CLONE_BASE_SUCCESS_CHANCE = 0.05;

// --- Initial game state values ---
/** Starting number of Pokéballs given to a new trainer. */
export const INITIAL_BALLS_COUNT = 10;

/** Starting money (Pokédollars) for a new trainer. */
export const INITIAL_MONEY = 5_000;

/** Starting Pokéball count in the inventory for a new trainer. */
export const INITIAL_POKEBALL_COUNT = 10;

// --- Screen Breakpoints ---
/** Small screen breakpoint in pixels for responsive UI layout (950px). */
export const SMALL_SCREEN_BREAKPOINT_PX = 950;

/** Mobile screen breakpoint in pixels for low power mode auto trigger (768px). */
export const MOBILE_SCREEN_BREAKPOINT_PX = 768;

/** Default fallback window width in pixels for SSR/headless environment (1024px). */
export const DEFAULT_WINDOW_WIDTH_PX = 1024;

/** Default season duration in months (3 months). */
export const SEASON_DURATION_MONTHS = 3;

// --- Social & Presence Constants ---

/** Seconds interval between presence heartbeat pings (60s). */
export const ONLINE_PRESENCE_PING_INTERVAL_SEC = 60;

/** Maximum outgoing friend requests allowed per minute. */
export const MAX_FRIEND_REQUESTS_PER_MINUTE = 10;

/** Maximum search results returned by player search (10). */
export const PLAYER_SEARCH_MAX_RESULTS = 10;

/** Maximum notifications retained in trainer profile and Home feed history (50). */
export const MAX_NOTIFICATION_HISTORY_ITEMS = 50;

/** Maximum players fetched in leaderboard (100). */
export const LEADERBOARD_LIMIT = 100;

/** Maximum quantity allowed for a single shop purchase item entry (999). */
export const MAX_ITEM_PURCHASE_QTY = 999;

/** Shop price penalty multiplier applied to Team Rocket class members (1.20x). */
export const ROCKET_SHOP_PRICE_PENALTY_MULTIPLIER = 1.2;

/** Great Ball inventory count bonus multiplier (1.5x). */
export const GREAT_BALL_INVENTORY_COUNT_MULT = 1.5;

/** Ultra Ball inventory count bonus multiplier (2.0x). */
export const ULTRA_BALL_INVENTORY_COUNT_MULT = 2.0;

/** Maximum vigor points for a Pokémon (6). */
export const MAX_POKEMON_VIGOR = 6;

/** Initial vigor points for wild/captured Pokémon (6). */
export const WILD_INITIAL_VIGOR = 6;

/** Initial vigor points for bred/hatched/fossil Pokémon (3). */
export const BRED_INITIAL_VIGOR = 3;

/** Criador breeding cost multiplier (-25% cost). */
export const CRIADOR_BREEDING_COST_MULT = 0.75;

/** Criador Lv 5 passive chance to preserve Power items / Everstone (15%). */
export const CRIADOR_PRESERVE_ITEM_CHANCE = 0.15;

/** Criador class passive chance to restore vigor upon egg hatching (15%). */
export const CRIADOR_VIGOR_RESTORE_CHANCE = 0.15;

/** Default fallback PP for move initialization (20 PP). */
export const DEFAULT_MOVE_PP = 20;

/** Default fallback maximum PP for moves when unspecified in catalog (35 PP). */
export const DEFAULT_MAX_PP_FALLBACK = 35;

/** Obey level caps mapped by number of defeated gym badges (0..8). */
export const OBEY_LEVEL_BY_BADGES: Record<number, number> = {
  0: 20,
  1: 25,
  2: 30,
  3: 35,
  4: 45,
  5: 55,
  6: 65,
  7: 75,
  8: 100
};

/** Expiry time in seconds for battle invitations (60s). */
export const BATTLE_INVITE_EXPIRY_SECONDS = 60;

// --- Chat System Constants ---
/** Max messages retained in global chat history buffer. */
export const CHAT_MAX_MESSAGES_HISTORY = 50;

/** Max messages retained in private chat history buffer per friend. */
export const PRIVATE_CHAT_MAX_MESSAGES = 25;

/** Maximum character length allowed for global chat messages. */
export const CHAT_MAX_MESSAGE_LENGTH = 180;

/** Maximum character length allowed for private chat messages. */
export const PRIVATE_CHAT_MAX_MESSAGE_LENGTH = 250;

/** Deduplication time window in ms for optimistic global messages (3000ms). */
export const CHAT_OPTIMISTIC_DEDUP_WINDOW_MS = 3000;

/** Minimum milliseconds between sending global/private chat messages (1000ms). */
export const CHAT_THROTTLE_INTERVAL_MS = 1000;

/** Time window in ms for deduplicating private chat history loading (2000ms). */
export const CHAT_DEDUP_TIME_WINDOW_MS = 2000;

/** Limit of recent messages checked when pruning old private chat DB entries. */
export const CHAT_PRUNE_MESSAGES_LIMIT = 1000;

// --- Time Units Constants ---
export const SECONDS_PER_MINUTE = 60;
export const MINUTES_PER_HOUR = 60;
export const SECONDS_PER_HOUR = 3600;
export const HOURS_PER_DAY = 24;
export const MINUTES_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR;
export const MILLISECONDS_PER_HOUR = 1000 * SECONDS_PER_MINUTE * MINUTES_PER_HOUR;

/** Regular expression to detect battle replay codes (e.g. BTL-XXXX-XXXX) in chat and text. */
export const BATTLE_CODE_REGEX = /BTL-[A-Z0-9]{4}-[A-Z0-9]{3,4}/i;

/** Bug Catcher bonus catch multiplier per Bug Pokémon (+5%). */
export const BUG_SYNERGY_BONUS_PER_BUG = 0.05;

/** Bug Catcher maximum active Bug Pokémon count for synergy (6). */
export const BUG_SYNERGY_MAX_COUNT = 6;

/** Bug Catcher maximum catch rate synergy bonus (+30%). */
export const BUG_SYNERGY_MAX_BONUS = 0.3;

/** Trainer class high-IV threshold for catch rate calculation (120). */
export const TRAINER_HIGH_IV_THRESHOLD = 120;

/** Trainer class catch rate penalty rate (10%). */
export const TRAINER_IV_PENALTY_RATE = 0.1;

/** Number of Pokémon slots available in each storage box (50). */
export const POKEMON_BOX_SLOT_CAPACITY = 50;

/** Default number of storage boxes unlocked for a trainer (4). */
export const DEFAULT_POKEMON_BOX_COUNT = 4;

/** Default level cap for PvP competitive seasons (50). */
export const DEFAULT_PVP_LEVEL_CAP = 50;

/** Maximum number of Pokémon in an active party team (6). */
export const MAX_POKEMON_TEAM_SIZE = 6;

/** Base 36 radix used for generating random alphanumeric tokens and IDs. */
export const ALPHANUMERIC_RADIX = 36;

/** Base 10 radix for decimal string integer parsing. */
export const RADIX_DECIMAL = 10;

/** Substring start index for extracting pseudo-random alphanumeric slices from Math.random().toString(36). */
export const RANDOM_STRING_SUBSTRING_START = 2;

/** Substring end index for extracting 9-character random token slice. */
export const RANDOM_STRING_SUBSTRING_END = 11;

/** Bug Catcher (Cazabichos) capture streak max cap (single source of truth). */
export const CAZABICHOS_MAX_STREAK = 10 as const;

/** Bug Catcher (Cazabichos) IV floor gained per streak step (capped at 10). */
export const CAZABICHOS_IV_FLOOR_PER_STREAK = 1 as const;

/** Bug Catcher (Cazabichos) maximum guaranteed IV floor from streak. */
export const CAZABICHOS_MAX_IV_FLOOR = 10 as const;

/** Bug Catcher (Cazabichos) streak shiny boost multiplier step (+2% per streak, cap 1.20x at streak 10, Bug-type wild only). */
export const CAZABICHOS_STREAK_SHINY_STEP = 0.02 as const;

/** Canonical runtime unlock level gates for player class abilities (aligned with PLAYER_CLASSES.bonusLevels). */
export const CLASS_BONUS_MIN_LEVEL = Object.freeze({
  rocket: Object.freeze({
    blackMarket: 10,
    extortion: 15,
    policeSteal: 20
  }),
  cazabichos: Object.freeze({
    fieldKit: 10,
    aroma: 15,
    masterNet: 20
  }),
  entrenador: Object.freeze({
    reputation: 10,
    officialRoute: 15,
    doubleRival: 20
  }),
  criador: Object.freeze({
    preserveItem: 5,
    vigorRecovery: 5,
    predictNature: 5,
    eggScanner: 10
  })
} as const);

/** Sentinel accuracy value used by Pokémon Showdown for moves that cannot miss (e.g. Aerial Ace). */
export const ACCURACY_INFINITE_SENTINEL = 1000;

/** Length of random room join codes in Casual Arena (4 characters). */
export const ARENA_JOIN_CODE_LENGTH = 4;

/** Maximum number of PC storage boxes a trainer can expand to (10 boxes). */
export const MAX_POKEMON_BOX_PAGES_LIMIT = 10;

/** Maximum holding quantity for standard bag items in inventory (999). */
export const MAX_BAG_ITEM_QUANTITY = 999;

/** Standard shop sellback price multiplier (50% of buying price). */
export const SHOP_SELLBACK_PRICE_RATIO = 0.5;

/** Standard multiplier factor for converting decimal fractions to integer percentages (100). */
export const PERCENT_BASE_MULTIPLIER = 100;

/** Total hours duration for the continuous in-game 4-phase day/night cycle (8 hours). */
export const DAY_CYCLE_TOTAL_HOURS = 8;

/** Upper bound hour limit for the dusk phase within the 8-hour day cycle (hour 6). */
export const DUSK_PHASE_END_HOUR = 6;

/** Minimum character length required for player/social search queries. */
export const MIN_SEARCH_QUERY_LENGTH = 2;

/** Maximum percentage value (100%). */
export const PERCENT_MAX = 100;

/** Conversion exchange rate from Battle Coins (BC) to Poké-dollars in Black Market (50). */
export const BLACK_MARKET_BC_TO_MONEY_RATE = 50;

/** Default Team Rocket shop discount ratio (20% off). */
export const ROCKET_SHOP_DISCOUNT_RATIO = 0.2;

/** Canonical Choice items that lock the user into the selected move (Band, Specs, Scarf). */
const CANONICAL_CHOICE_ITEM_IDS: readonly ItemId[] = [
  'choiceband',
  'choicespecs',
  'choicescarf'
] as const;

/** Canonical Choice items O(1) membership lookup set. */
export const CANONICAL_CHOICE_ITEMS_SET: ReadonlySet<ItemId> = new Set<ItemId>(
  CANONICAL_CHOICE_ITEM_IDS
); // runtime-set: Fast O(1) membership lookup set
