/**
 * src/stores/war/warStoreHelpers.ts
 *
 * Modular helper functions and pure domain calculations for the War Store.
 */

import { requirePokemonSpeciesId } from '@/data/pokemon/pokedex.ts';
import { requireMapRouteId, type MapRouteId } from '@/data/world/map-assets.ts';
import type { DBRouter } from '@/logic/db/dbRouter.ts';
import { requireGuardianTier, type GlobalGuardianSpawn } from '@/logic/war/guardianEngine.ts';
import {
  FACTION_VICTORY_BONUS_COINS,
  getPointReward,
  type WarEventType
} from '@/logic/war/warEngine.ts';
import { requireFactionId, requireISODateKey, type FactionId } from '@/types/system/game.ts';
import type { DominanceInfo } from '@/types/system/stores.ts';

import type { WarWinnerFaction } from '../war.ts';

interface GuardianCaptureEntry {
  map_id: MapRouteId;
  spawn_id?: string | null;
}

export interface GlobalGuardianSpawnRow {
  id: string;
  spawn_date: string;
  slot_index: number;
  map_id: string;
  species_id: string;
  tier: string;
  level: number;
  pts: number;
  starts_at: string;
  ends_at: string;
}

export function parseGlobalGuardianSpawnRow(raw: unknown): GlobalGuardianSpawn | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Partial<GlobalGuardianSpawnRow>;
  if (
    typeof row.id !== 'string' ||
    typeof row.spawn_date !== 'string' ||
    typeof row.map_id !== 'string' ||
    typeof row.species_id !== 'string' ||
    typeof row.tier !== 'string' ||
    typeof row.starts_at !== 'string' ||
    typeof row.ends_at !== 'string'
  ) {
    return null;
  }
  const slotIndex = Number(row.slot_index);
  const level = Number(row.level);
  const pts = Number(row.pts);
  if (!Number.isInteger(slotIndex) || !Number.isFinite(level) || !Number.isFinite(pts)) {
    return null;
  }
  return {
    id: row.id,
    spawnDate: requireISODateKey(row.spawn_date),
    slotIndex,
    mapId: requireMapRouteId(row.map_id),
    speciesId: requirePokemonSpeciesId(row.species_id),
    tier: requireGuardianTier(row.tier),
    level,
    pts,
    startsAt: row.starts_at,
    endsAt: row.ends_at
  };
}

export interface GuardianCapturesState {
  guardianCaptures?: Partial<Record<MapRouteId, string>>;
}

export interface WarPointsRecord {
  map_id: MapRouteId;
  faction: FactionId;
  points: number;
}

export interface DominanceRecord {
  map_id: MapRouteId;
  winner_faction: WarWinnerFaction | null;
}

export interface UserWeeklyProgressData {
  weeklyPoints: number;
  weeklyPointsByMap: Partial<Record<MapRouteId, number>>;
  guardianRoutes: MapRouteId[];
  guardianSpawnIds: string[];
  warCoinsBalance: number;
}

export async function fetchUserWeeklyProgress(
  db: DBRouter,
  userId: string,
  weekId: string, // infra-id-ok: Temporal ISO week identifier string (YYYY-Www)
  today: string
): Promise<UserWeeklyProgressData> {
  const MAX_WAR_BATCH_LIMIT = 500;
  const [{ data: pts }, { data: guardians }, { data: coinRow }] = await Promise.all([
    db
      .from('war_user_points')
      .select('map_id, points')
      .eq('user_id', userId)
      .eq('week_id', weekId)
      .limit(MAX_WAR_BATCH_LIMIT),
    db
      .from('guardian_captures')
      .select('map_id, spawn_id')
      .eq('user_id', userId)
      .eq('capture_date', today)
      .limit(MAX_WAR_BATCH_LIMIT),
    db.from('war_coins').select('balance').eq('user_id', userId).maybeSingle()
  ]);

  const weeklyPointsByMap: Partial<Record<MapRouteId, number>> = {};
  let weeklyPoints = 0;
  for (const r of (pts as Array<{ map_id?: string; points?: number }> | null) ?? []) {
    const val = Number(r.points ?? 0);
    weeklyPoints += val;
    if (r.map_id) {
      const routeId = requireMapRouteId(r.map_id);
      weeklyPointsByMap[routeId] = (weeklyPointsByMap[routeId] ?? 0) + val;
    }
  }

  const typedGuardians = (guardians as GuardianCaptureEntry[] | null) || [];
  const guardianRoutes = typedGuardians.map((g) => requireMapRouteId(g.map_id));
  const guardianSpawnIds = typedGuardians
    .map((g) => g.spawn_id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);
  const warCoinsBalance = Math.max(
    0,
    Number((coinRow as { balance?: number } | null)?.balance ?? 0)
  );

  return { weeklyPoints, weeklyPointsByMap, guardianRoutes, guardianSpawnIds, warCoinsBalance };
}

export function registerGuardianLockout(
  state: GuardianCapturesState,
  dailyCaptures: MapRouteId[],
  routeId: MapRouteId,
  today: string
): void {
  if (!state.guardianCaptures) {
    state.guardianCaptures = {};
  }
  state.guardianCaptures[routeId] = requireISODateKey(today);
  if (!dailyCaptures.includes(routeId)) {
    dailyCaptures.push(routeId);
  }
}

export function parsePointsToDominance(
  points: WarPointsRecord[] | null
): Partial<Record<MapRouteId, DominanceInfo>> {
  const newDom: Partial<Record<MapRouteId, DominanceInfo>> = {};
  if (!points) return newDom;
  for (const row of points) {
    const routeId = requireMapRouteId(row.map_id);
    const factionId = requireFactionId(row.faction);
    if (!newDom[routeId]) newDom[routeId] = { union: 0, poder: 0, winner: null };
    newDom[routeId][factionId] = row.points;
  }
  return newDom;
}

export function mergeSettledWinners(
  domMap: Partial<Record<MapRouteId, DominanceInfo>>,
  domRecords: DominanceRecord[] | null
): void {
  if (!domRecords) return;
  for (const row of domRecords) {
    const routeId = requireMapRouteId(row.map_id);
    if (!domMap[routeId]) domMap[routeId] = { union: 0, poder: 0, winner: null };
    domMap[routeId].winner =
      !row.winner_faction || row.winner_faction === 'tie'
        ? null
        : requireFactionId(row.winner_faction);
  }
}

export function resolveRewardPoints(
  eventType: WarEventType,
  success: boolean,
  customPoints?: number
): number {
  return customPoints !== undefined ? customPoints : getPointReward(eventType, success);
}

export function formatWeeklyRewardNotification(
  milestoneCoins: number,
  victoryBonus: number,
  totalReward: number,
  defenderCoins = 0
): string {
  const victoryText =
    victoryBonus > 0 ? ` + ${FACTION_VICTORY_BONUS_COINS} por victoria de facción` : '';
  const defenseText = defenderCoins > 0 ? ` + ${defenderCoins} por defensas` : '';
  return `¡Recompensa semanal recibida! ⚡+${totalReward} Monedas de Guerra (${milestoneCoins} por hitos${victoryText}${defenseText}).`;
}
