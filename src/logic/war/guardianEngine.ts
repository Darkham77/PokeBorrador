import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { MapRouteId } from '@/data/world/map-assets';
import {
  BASE_GUARDIAN_POINTS,
  ELITE_GUARDIAN_POINTS,
  ELITE_GUARDIAN_RARITY_THRESHOLD,
  GUARDIAN_LEVELS,
  GUARDIAN_RANDOM_SCALE,
  GUARDIAN_WINDOW_HOURS,
  GUARDIANS_PER_DAY,
  HASH_SHIFT_BITS,
  LOCAL_DOMINANCE_MAX_POINTS,
  MAX_ACTIVE_WAR_ZONES,
  RARE_GUARDIAN_POINTS,
  RARE_GUARDIAN_RARITY_THRESHOLD
} from '@/logic/constants/gameplay';
import { requireISODateKey, type ISODateKey } from '@/types/system/game';

/**
 * Guardian Engine - Global Scheduled Spawn Logic
 * Handles deterministic 2-hour window calculations (12 spawns/day in GMT-3)
 * and fallback guardian generation payloads for the idempotent DB RPC.
 *
 * Absolute isolation: This module does not store state or connect to DB.
 */
import { GAME_TIMEZONE, getArgDateString, normalizeZonedDateTime } from '../utils/timeUtils.ts';

export const GUARDIAN_TIERS = ['common', 'rare', 'elite'] as const;
export type GuardianTier = (typeof GUARDIAN_TIERS)[number];

function isGuardianTier(value: string): value is GuardianTier {
  return (GUARDIAN_TIERS as readonly string[]).includes(value);
}

export function requireGuardianTier(value: string): GuardianTier {
  if (isGuardianTier(value)) return value;
  throw new Error(`[guardianEngine] Invalid GuardianTier: ${value}`);
}

export interface GuardianBase {
  readonly id: PokemonSpeciesId;
  readonly lv: number;
  readonly pts: number;
}

export interface GuardianData extends GuardianBase {
  readonly tier: GuardianTier;
  readonly isGuardian: boolean;
}

export interface GuardianWindow {
  readonly spawnKey: string;
  readonly spawnDate: ISODateKey;
  readonly slotIndex: number;
  readonly startsAt: string;
  readonly endsAt: string;
}

export interface GlobalGuardianSpawn {
  readonly id: string;
  readonly spawnDate: ISODateKey;
  readonly slotIndex: number;
  readonly mapId: MapRouteId;
  readonly speciesId: PokemonSpeciesId;
  readonly tier: GuardianTier;
  readonly level: number;
  readonly pts: number;
  readonly startsAt: string;
  readonly endsAt: string;
}

export interface GuardianSpawnRpcParams {
  readonly p_spawn_id: string;
  readonly p_spawn_date: ISODateKey;
  readonly p_slot_index: number;
  readonly p_map_id: MapRouteId;
  readonly p_species_id: PokemonSpeciesId;
  readonly p_tier: GuardianTier;
  readonly p_level: number;
  readonly p_pts: number;
  readonly p_starts_at: string;
  readonly p_ends_at: string;
}

const GUARDIAN_POOL: Record<GuardianTier, readonly GuardianBase[]> = {
  common: [
    { id: 'arcanine', lv: GUARDIAN_LEVELS.COMMON_HIGH, pts: BASE_GUARDIAN_POINTS },
    { id: 'pidgeot', lv: GUARDIAN_LEVELS.COMMON_MID_LOW, pts: BASE_GUARDIAN_POINTS },
    { id: 'nidoking', lv: GUARDIAN_LEVELS.COMMON_MID_HIGH, pts: BASE_GUARDIAN_POINTS },
    { id: 'nidoqueen', lv: GUARDIAN_LEVELS.COMMON_MID_HIGH, pts: BASE_GUARDIAN_POINTS },
    { id: 'victreebel', lv: GUARDIAN_LEVELS.COMMON_MID, pts: BASE_GUARDIAN_POINTS },
    { id: 'vileplume', lv: GUARDIAN_LEVELS.COMMON_MID, pts: BASE_GUARDIAN_POINTS },
    { id: 'sandslash', lv: GUARDIAN_LEVELS.COMMON_LOW, pts: BASE_GUARDIAN_POINTS },
    { id: 'fearow', lv: GUARDIAN_LEVELS.COMMON_MID_LOW, pts: BASE_GUARDIAN_POINTS },
    { id: 'golem', lv: GUARDIAN_LEVELS.COMMON_HIGH, pts: BASE_GUARDIAN_POINTS },
    { id: 'raichu', lv: GUARDIAN_LEVELS.COMMON_HIGH, pts: BASE_GUARDIAN_POINTS },
    { id: 'weezing', lv: GUARDIAN_LEVELS.COMMON_MIN, pts: BASE_GUARDIAN_POINTS },
    { id: 'muk', lv: GUARDIAN_LEVELS.COMMON_MIN, pts: BASE_GUARDIAN_POINTS },
    { id: 'starmie', lv: GUARDIAN_LEVELS.COMMON_MID_HIGH, pts: BASE_GUARDIAN_POINTS },
    { id: 'rapidash', lv: GUARDIAN_LEVELS.COMMON_MID_HIGH, pts: BASE_GUARDIAN_POINTS },
    { id: 'hypno', lv: GUARDIAN_LEVELS.COMMON_MID_LOW, pts: BASE_GUARDIAN_POINTS }
  ],
  rare: [
    { id: 'gyarados', lv: GUARDIAN_LEVELS.RARE_HIGH, pts: RARE_GUARDIAN_POINTS },
    { id: 'alakazam', lv: GUARDIAN_LEVELS.RARE_MID, pts: RARE_GUARDIAN_POINTS },
    { id: 'machamp', lv: GUARDIAN_LEVELS.RARE_MID, pts: RARE_GUARDIAN_POINTS },
    { id: 'gengar', lv: GUARDIAN_LEVELS.RARE_MID, pts: RARE_GUARDIAN_POINTS },
    { id: 'exeggutor', lv: GUARDIAN_LEVELS.RARE_MIN, pts: RARE_GUARDIAN_POINTS },
    { id: 'pinsir', lv: GUARDIAN_LEVELS.RARE_LOW, pts: RARE_GUARDIAN_POINTS },
    { id: 'scyther', lv: GUARDIAN_LEVELS.RARE_LOW, pts: RARE_GUARDIAN_POINTS },
    { id: 'kangaskhan', lv: GUARDIAN_LEVELS.COMMON_HIGH, pts: RARE_GUARDIAN_POINTS },
    { id: 'tauros', lv: GUARDIAN_LEVELS.COMMON_HIGH, pts: RARE_GUARDIAN_POINTS },
    { id: 'slowbro', lv: GUARDIAN_LEVELS.RARE_MIN, pts: RARE_GUARDIAN_POINTS },
    { id: 'jolteon', lv: GUARDIAN_LEVELS.RARE_MID, pts: RARE_GUARDIAN_POINTS },
    { id: 'vaporeon', lv: GUARDIAN_LEVELS.RARE_MID, pts: RARE_GUARDIAN_POINTS },
    { id: 'flareon', lv: GUARDIAN_LEVELS.RARE_MID, pts: RARE_GUARDIAN_POINTS }
  ],
  elite: [
    { id: 'dragonite', lv: GUARDIAN_LEVELS.ELITE_HIGH, pts: ELITE_GUARDIAN_POINTS },
    { id: 'snorlax', lv: GUARDIAN_LEVELS.ELITE_MID, pts: ELITE_GUARDIAN_POINTS },
    { id: 'lapras', lv: GUARDIAN_LEVELS.ELITE_MID, pts: ELITE_GUARDIAN_POINTS },
    { id: 'chansey', lv: GUARDIAN_LEVELS.RARE_HIGH, pts: ELITE_GUARDIAN_POINTS },
    { id: 'cloyster', lv: GUARDIAN_LEVELS.ELITE_LOW, pts: ELITE_GUARDIAN_POINTS }
  ]
};

export const GUARDIAN_EXCLUDED_MAP_IDS: ReadonlySet<MapRouteId> = new Set<MapRouteId>([
  'safari_zone',
  'indigo_plateau'
]);

const MIN_NEXT_WINDOW_DELAY_MS = 1000;

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << HASH_SHIFT_BITS) - hash + str.charCodeAt(i);
    hash = Math.trunc(hash);
  }
  return Math.abs(hash);
}

/**
 * Computes the active 2-hour guardian window in GMT-3 (12 windows per day: 0..11).
 */
export function getCurrentGuardianWindow(
  date: Temporal.ZonedDateTime | Temporal.Instant = Temporal.Now.instant()
): GuardianWindow {
  const zdt = normalizeZonedDateTime(date);
  const spawnDate = requireISODateKey(zdt.toPlainDate().toString());
  const rawSlot = Math.floor(zdt.hour / GUARDIAN_WINDOW_HOURS);
  const slotIndex = Math.max(0, Math.min(GUARDIANS_PER_DAY - 1, rawSlot));
  const startHour = slotIndex * GUARDIAN_WINDOW_HOURS;

  const startZdt = zdt.toPlainDate().toZonedDateTime({
    timeZone: GAME_TIMEZONE,
    plainTime: { hour: startHour, minute: 0, second: 0 }
  });
  const endZdt = startZdt.add({ hours: GUARDIAN_WINDOW_HOURS });

  return {
    spawnKey: `${spawnDate}#${slotIndex}`,
    spawnDate,
    slotIndex,
    startsAt: startZdt.toInstant().toString(),
    endsAt: endZdt.toInstant().toString()
  };
}

/**
 * Returns milliseconds remaining until the next 2-hour guardian window starts.
 */
export function msUntilNextGuardianWindow(
  date: Temporal.ZonedDateTime | Temporal.Instant = Temporal.Now.instant()
): number {
  const nowMs =
    date instanceof Temporal.Instant ? date.epochMilliseconds : date.toInstant().epochMilliseconds;
  const { endsAt } = getCurrentGuardianWindow(date);
  const endMs = Temporal.Instant.from(endsAt).epochMilliseconds;
  return Math.max(MIN_NEXT_WINDOW_DELAY_MS, endMs - nowMs);
}

/**
 * Builds the deterministic candidate guardian spawn for a specific 2-hour window.
 * Passed to `get_or_create_active_guardian` RPC so the first caller seeds the DB row idempotently.
 */
export function buildDeterministicGuardianForWindow(
  allMapIds: readonly MapRouteId[],
  window: GuardianWindow
): GlobalGuardianSpawn | null {
  const eligibleMapIds = allMapIds.filter((id) => !GUARDIAN_EXCLUDED_MAP_IDS.has(id));
  if (eligibleMapIds.length === 0) return null;

  const mapSeed = hashString(`${window.spawnKey}#map`);
  const mapId = eligibleMapIds[mapSeed % eligibleMapIds.length];
  if (!mapId) return null;

  const speciesSeed = hashString(`${window.spawnKey}#${mapId}`);
  const rarityRand = speciesSeed % GUARDIAN_RANDOM_SCALE;
  let tier: GuardianTier = 'common';
  if (rarityRand >= ELITE_GUARDIAN_RARITY_THRESHOLD) tier = 'elite';
  else if (rarityRand >= RARE_GUARDIAN_RARITY_THRESHOLD) tier = 'rare';

  const pool = GUARDIAN_POOL[tier];
  if (pool.length === 0) return null;
  const base = pool[speciesSeed % pool.length];
  if (!base) return null;

  return {
    id: window.spawnKey,
    spawnDate: window.spawnDate,
    slotIndex: window.slotIndex,
    mapId,
    speciesId: base.id,
    tier,
    level: base.lv,
    pts: base.pts,
    startsAt: window.startsAt,
    endsAt: window.endsAt
  };
}

export function toGuardianSpawnRpcParams(spawn: GlobalGuardianSpawn): GuardianSpawnRpcParams {
  return {
    p_spawn_id: spawn.id,
    p_spawn_date: spawn.spawnDate,
    p_slot_index: spawn.slotIndex,
    p_map_id: spawn.mapId,
    p_species_id: spawn.speciesId,
    p_tier: spawn.tier,
    p_level: spawn.level,
    p_pts: spawn.pts,
    p_starts_at: spawn.startsAt,
    p_ends_at: spawn.endsAt
  };
}

/**
 * Calculates daily conflict zones for a given date (used by war dashboard summaries).
 */
export function getConflictZones(
  allMapIds: readonly MapRouteId[],
  date: Temporal.ZonedDateTime | Temporal.Instant = Temporal.Now.instant()
): MapRouteId[] {
  if (!allMapIds || allMapIds.length === 0) return [];

  const eligibleMapIds = allMapIds.filter((id) => !GUARDIAN_EXCLUDED_MAP_IDS.has(id));
  if (eligibleMapIds.length === 0) return [];

  const dateStr = getArgDateString(date);
  const zones: MapRouteId[] = [];
  let tempSeed = hashString(dateStr + 'zones');

  while (zones.length < MAX_ACTIVE_WAR_ZONES && zones.length < eligibleMapIds.length) {
    const idx = Math.abs(tempSeed) % eligibleMapIds.length;
    const mId = eligibleMapIds[idx];
    if (!mId) {
      throw new Error(`[guardianEngine] Failed to resolve conflict zone at index ${idx}`);
    }
    if (!zones.includes(mId)) zones.push(mId);
    tempSeed = hashString(tempSeed.toString());
  }
  return zones;
}

/**
 * Resolves guardian data from a known global spawn for a specific map.
 * Returns null if the given map does not host the active global guardian.
 */
export function getGuardianData(
  mapId: MapRouteId,
  allMapIds: readonly MapRouteId[] = [],
  date: Temporal.ZonedDateTime | Temporal.Instant = Temporal.Now.instant(),
  activeSpawn: GlobalGuardianSpawn | null = null
): GuardianData | null {
  if (activeSpawn) {
    if (activeSpawn.mapId !== mapId) return null;
    return {
      id: activeSpawn.speciesId,
      lv: activeSpawn.level,
      pts: activeSpawn.pts,
      tier: activeSpawn.tier,
      isGuardian: true
    };
  }

  const window = getCurrentGuardianWindow(date);
  const fallback = buildDeterministicGuardianForWindow(allMapIds, window);
  if (!fallback || fallback.mapId !== mapId) return null;

  return {
    id: fallback.speciesId,
    lv: fallback.level,
    pts: fallback.pts,
    tier: fallback.tier,
    isGuardian: true
  };
}

/**
 * [Instancia Local Only]
 * Simulates a dominance shift for offline play.
 * Generates random points for factions to keep maps dynamic.
 */
export function simulateLocalDominance(
  allMapIds: readonly MapRouteId[]
): { mapId: MapRouteId; union: number; poder: number }[] {
  return allMapIds.map((mapId) => ({
    mapId,
    union: Math.floor(Math.random() * LOCAL_DOMINANCE_MAX_POINTS),
    poder: Math.floor(Math.random() * LOCAL_DOMINANCE_MAX_POINTS)
  }));
}
