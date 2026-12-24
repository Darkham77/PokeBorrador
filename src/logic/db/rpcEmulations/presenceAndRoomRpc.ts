import { ONLINE_PRESENCE_WINDOW_MS } from '@/logic/constants/gameplay.ts';
import { isPokemonBusy } from '@/logic/constants/tags.ts';
import { getGMT3Date, parseInstantSafe } from '@/logic/utils/timeUtils.ts';
import { GUARDIAN_EXCLUDED_MAP_IDS } from '@/logic/war/guardianEngine.ts';
import {
  DAILY_MAP_CAP,
  getPointReward,
  getWeekId,
  GUARDIAN_DEFEAT_POINTS_MULTIPLIER,
  isDisputePhase,
  isWarEventType,
  type WarEventType
} from '@/logic/war/warEngine.ts';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { TradePartnerPokemonDto } from '@/types/social/trade';
import type { DBResponse } from '@/types/system/database';

import { persistSQLite, queryLocal, type SQLiteDatabase } from '../sqliteEngine.ts';

export interface RpcContext {
  userId: string;
}

interface SaveDataSubset {
  team?: (Pokemon | null)[];
  box?: (Pokemon | null)[];
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isTradablePokemon(p: Pokemon | null): p is Pokemon {
  if (!p) return false;
  if (p.isIllegal) return false;
  return !isPokemonBusy(p);
}

/**
 * Offline emulation for fn_get_trade_partner_pokemon.
 * Only allows accepted friends and exposes strictly tradable team/box Pokémon
 * (never inventory, money, or private chat data).
 */
export async function emulateGetTradePartnerPokemon(
  _sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: RpcContext
): Promise<DBResponse> {
  const friendId = asString(params.p_friend_id);
  const { userId } = context;
  if (!friendId) {
    return { data: null, error: { message: 'p_friend_id requerido.' } };
  }

  const friendRows = await queryLocal(
    `SELECT id FROM friendships
     WHERE status = 'accepted'
       AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
     LIMIT 1`,
    [userId, friendId, friendId, userId]
  );

  if (friendRows.length === 0) {
    return { data: null, error: { message: 'Solo podés intercambiar con amigos.' } };
  }

  const saveRows = await queryLocal('SELECT save_data FROM game_saves WHERE user_id = ?', [
    friendId
  ]);
  if (saveRows.length === 0) {
    const empty: TradePartnerPokemonDto = { team: [], box: [] };
    return { data: empty, error: null };
  }

  const rawSave = saveRows[0]!.save_data;
  const parsed: SaveDataSubset =
    typeof rawSave === 'string'
      ? (JSON.parse(rawSave) as SaveDataSubset)
      : (rawSave as SaveDataSubset);

  const rawTeam = (parsed.team || []).filter((p): p is Pokemon => p !== null);
  const livingTeamCount = rawTeam.filter((p) => (p.hp ?? 0) > 0 && !p.isEgg).length;
  const team = rawTeam.filter(isTradablePokemon);
  const box = (parsed.box || []).filter(isTradablePokemon);
  const dto: TradePartnerPokemonDto = {
    team,
    box,
    canRequestFromTeam: livingTeamCount > 1
  };
  return { data: dto, error: null };
}

/**
 * Offline emulation for fn_get_players_presence.
 * Reads profiles.last_played_at only (never game_saves).
 */
export async function emulateGetPlayersPresence(
  _sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>
): Promise<DBResponse> {
  const rawIds = params.p_user_ids;
  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    return { data: [], error: null };
  }
  const ids = rawIds.map((v) => String(v)).filter((v) => v.length > 0);
  if (ids.length === 0) {
    return { data: [], error: null };
  }

  const placeholders = ids.map(() => '?').join(',');
  const rows = await queryLocal(
    `SELECT id, last_played_at FROM profiles WHERE id IN (${placeholders})`,
    ids
  );

  const nowMs = Temporal.Now.instant().epochMilliseconds;
  const result = rows.map((row) => {
    const lastPlayed = typeof row.last_played_at === 'string' ? row.last_played_at : null;
    const instant = parseInstantSafe(lastPlayed);
    const isOnline = Boolean(
      instant && nowMs - instant.epochMilliseconds < ONLINE_PRESENCE_WINDOW_MS
    );
    return {
      user_id: String(row.id),
      last_played_at: lastPlayed,
      is_online: isOnline
    };
  });

  return { data: result, error: null };
}

/**
 * Offline emulation for fn_join_pvp_room.
 */
export async function emulateJoinPvpRoom(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: RpcContext
): Promise<DBResponse> {
  const roomCode = asString(params.p_room_code).trim();
  const { userId } = context;
  if (!roomCode) {
    return { data: null, error: { message: 'Código de sala requerido.' } };
  }

  const rows = await queryLocal(
    "SELECT id, sender_id, status FROM battle_invites WHERE room_code = ? AND status = 'pending' LIMIT 1",
    [roomCode]
  );
  if (rows.length === 0) {
    return { data: null, error: { message: 'Sala no encontrada o ya ocupada.' } };
  }
  const invite = rows[0]!;
  if (String(invite.sender_id) === userId) {
    return { data: null, error: { message: 'No puedes unirte a tu propia sala.' } };
  }

  sqliteDb.run("UPDATE battle_invites SET opponent_id = ?, status = 'accepted' WHERE id = ?", [
    userId,
    invite.id
  ]);
  await persistSQLite();
  const updated = await queryLocal('SELECT * FROM battle_invites WHERE id = ?', [invite.id]);
  return { data: updated[0] || null, error: null };
}

const ALLOWED_WAR_CLIENT_EVENTS: ReadonlySet<WarEventType> = new Set<WarEventType>([
  'SHINY_CAPTURE',
  'TRAINER_WIN',
  'CAPTURE',
  'FISHING',
  'WILD_WIN'
]);

/**
 * Offline emulation for hardened add_war_points(p_map_id, p_event_type) RPC.
 * Enforces dispute phase (Mon-Fri GMT-3), faction lookup, canonical point table,
 * and atomic DAILY_MAP_CAP = 300 in war_user_daily_cap.
 */
export async function emulateAddWarPoints(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: RpcContext
): Promise<DBResponse> {
  const mapId = asString(params.p_map_id);
  const eventType = asString(params.p_event_type);

  if (
    !mapId ||
    mapId === 'stadium' ||
    (GUARDIAN_EXCLUDED_MAP_IDS as ReadonlySet<string>).has(mapId)
  ) {
    return {
      data: { success: false, points_added: 0, daily_remaining: 0, reason: 'invalid_map' },
      error: null
    };
  }

  const nowGmt3 = getGMT3Date();
  if (!isDisputePhase(nowGmt3)) {
    return {
      data: { success: false, points_added: 0, daily_remaining: 0, reason: 'not_dispute_phase' },
      error: null
    };
  }

  const today = nowGmt3.toPlainDate().toString();
  const weekId = getWeekId(nowGmt3);

  const factionRows = (await queryLocal(
    'SELECT faction FROM war_factions WHERE user_id = ? LIMIT 1',
    [context.userId]
  )) as Array<{ faction?: string }>;
  const faction = factionRows[0]?.faction;
  if (faction !== 'union' && faction !== 'poder') {
    return {
      data: { success: false, points_added: 0, daily_remaining: 0, reason: 'no_faction' },
      error: null
    };
  }

  if (!isWarEventType(eventType) || !ALLOWED_WAR_CLIENT_EVENTS.has(eventType)) {
    return {
      data: { success: false, points_added: 0, daily_remaining: 0, reason: 'invalid_event_type' },
      error: null
    };
  }

  const rawPoints = getPointReward(eventType, true);
  const nowIso = Temporal.Now.instant().toString();

  sqliteDb.run(
    `INSERT OR IGNORE INTO war_user_daily_cap (user_id, map_id, cap_date, points_earned, updated_at)
     VALUES (?, ?, ?, 0, ?)`,
    [context.userId, mapId, today, nowIso]
  );

  const capRows = (await queryLocal(
    'SELECT points_earned FROM war_user_daily_cap WHERE user_id = ? AND map_id = ? AND cap_date = ? LIMIT 1',
    [context.userId, mapId, today]
  )) as Array<{ points_earned?: number }>;
  const prevPoints = Number(capRows[0]?.points_earned ?? 0);
  const newPoints = Math.min(DAILY_MAP_CAP, prevPoints + rawPoints);
  const added = Math.max(0, newPoints - prevPoints);

  if (added <= 0) {
    return {
      data: { success: true, points_added: 0, daily_remaining: 0, reason: 'daily_cap_reached' },
      error: null
    };
  }

  sqliteDb.run(
    `UPDATE war_user_daily_cap SET points_earned = ?, updated_at = ?
     WHERE user_id = ? AND map_id = ? AND cap_date = ?`,
    [newPoints, nowIso, context.userId, mapId, today]
  );
  sqliteDb.run(
    `INSERT INTO war_points (week_id, map_id, faction, points, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(week_id, map_id, faction) DO UPDATE SET
       points = points + excluded.points,
       updated_at = excluded.updated_at`,
    [weekId, mapId, faction, added, nowIso]
  );
  sqliteDb.run(
    `INSERT INTO war_user_points (user_id, map_id, week_id, points, faction, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, map_id, week_id) DO UPDATE SET
       points = points + excluded.points,
       faction = excluded.faction,
       updated_at = excluded.updated_at`,
    [context.userId, mapId, weekId, added, faction, nowIso]
  );
  await persistSQLite();
  return {
    data: {
      success: true,
      points_added: added,
      daily_remaining: Math.max(0, DAILY_MAP_CAP - newPoints)
    },
    error: null
  };
}

/**
 * Offline emulation for atomic claim_guardian(p_spawn_id, p_is_defeat) RPC.
 * Exempt from DAILY_MAP_CAP because global guardians are capped at 1 per 2h window.
 */
export async function emulateClaimGuardian(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: RpcContext
): Promise<DBResponse> {
  const spawnId = asString(params.p_spawn_id);
  const isDefeat = Boolean(params.p_is_defeat);
  if (!spawnId) {
    return { data: { success: false, points_added: 0, reason: 'spawn_not_found' }, error: null };
  }

  const spawnRows = (await queryLocal(
    'SELECT id, map_id, pts FROM guardian_spawns WHERE id = ? LIMIT 1',
    [spawnId]
  )) as Array<{ id?: string; map_id?: string; pts?: number }>;
  const spawn = spawnRows[0];
  if (!spawn?.id || !spawn?.map_id) {
    return { data: { success: false, points_added: 0, reason: 'spawn_not_found' }, error: null };
  }

  const existing = await queryLocal(
    'SELECT spawn_id FROM guardian_captures WHERE user_id = ? AND spawn_id = ? LIMIT 1',
    [context.userId, spawnId]
  );
  if (existing.length > 0) {
    return { data: { success: false, points_added: 0, reason: 'already_claimed' }, error: null };
  }

  const nowGmt3 = getGMT3Date();
  const today = nowGmt3.toPlainDate().toString();
  const weekId = getWeekId(nowGmt3);
  const factionRows = (await queryLocal(
    'SELECT faction FROM war_factions WHERE user_id = ? LIMIT 1',
    [context.userId]
  )) as Array<{ faction?: string }>;
  const faction = factionRows[0]?.faction ?? null;
  const basePts = Number(spawn.pts ?? 0);
  const ptsAwarded = isDefeat ? Math.floor(basePts * GUARDIAN_DEFEAT_POINTS_MULTIPLIER) : basePts;
  const nowIso = Temporal.Now.instant().toString();

  sqliteDb.run(
    `INSERT OR IGNORE INTO guardian_captures (capture_date, map_id, user_id, winner_faction, pts_awarded, spawn_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [today, spawn.map_id, context.userId, faction, ptsAwarded, spawn.id]
  );

  let pointsAdded = 0;
  if ((faction === 'union' || faction === 'poder') && isDisputePhase(nowGmt3) && ptsAwarded > 0) {
    sqliteDb.run(
      `INSERT INTO war_points (week_id, map_id, faction, points, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(week_id, map_id, faction) DO UPDATE SET
         points = points + excluded.points,
         updated_at = excluded.updated_at`,
      [weekId, spawn.map_id, faction, ptsAwarded, nowIso]
    );
    sqliteDb.run(
      `INSERT INTO war_user_points (user_id, map_id, week_id, points, faction, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, map_id, week_id) DO UPDATE SET
         points = points + excluded.points,
         faction = excluded.faction,
         updated_at = excluded.updated_at`,
      [context.userId, spawn.map_id, weekId, ptsAwarded, faction, nowIso]
    );
    pointsAdded = ptsAwarded;
  }

  await persistSQLite();
  return {
    data: { success: true, points_added: pointsAdded, map_id: spawn.map_id },
    error: null
  };
}

export async function emulateResetWarPoints(
  sqliteDb: SQLiteDatabase,
  _params: Record<string, unknown>,
  context: RpcContext
): Promise<DBResponse> {
  const weekId = getWeekId(getGMT3Date());
  sqliteDb.run('DELETE FROM war_user_points WHERE user_id = ? AND week_id = ?', [
    context.userId,
    weekId
  ]);
  await persistSQLite();
  return { data: true, error: null };
}

/**
 * Offline emulation for fn_match_ranked_queue RPC.
 */
export async function emulateMatchRankedQueue(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: RpcContext
): Promise<DBResponse> {
  const opponentId = asString(params.p_opponent_id);
  if (!opponentId || opponentId === context.userId) {
    return { data: false, error: null };
  }
  const existing = await queryLocal('SELECT user_id FROM ranked_queue WHERE user_id IN (?, ?)', [
    context.userId,
    opponentId
  ]);
  if (existing.length < 2) {
    return { data: false, error: null };
  }
  sqliteDb.run('DELETE FROM ranked_queue WHERE user_id IN (?, ?)', [context.userId, opponentId]);
  await persistSQLite();
  return { data: true, error: null };
}
