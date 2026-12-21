import { ONLINE_PRESENCE_WINDOW_MS } from '@/logic/constants/gameplay.ts';
import { isPokemonBusy } from '@/logic/constants/tags.ts';
import { parseInstantSafe } from '@/logic/utils/timeUtils.ts';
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

/**
 * Offline emulation for add_war_points RPC.
 */
export async function emulateAddWarPoints(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: RpcContext
): Promise<DBResponse> {
  const mapId = asString(params.p_map_id);
  const faction = asString(params.p_faction);
  const weekId = asString(params.p_week_id);
  const basePoints = Number(params.p_points || 0);
  const mult = Number(params.p_multiplier || 1);
  const points = Math.max(0, Math.round(basePoints * (mult > 0 ? mult : 1)));

  if (!mapId || !weekId || (faction !== 'union' && faction !== 'poder') || points <= 0) {
    return { data: null, error: { message: 'Parámetros de guerra inválidos.' } };
  }

  const nowIso = Temporal.Now.instant().toString();
  sqliteDb.run(
    `INSERT INTO war_points (week_id, map_id, faction, points, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(week_id, map_id, faction) DO UPDATE SET
       points = points + excluded.points,
       updated_at = excluded.updated_at`,
    [weekId, mapId, faction, points, nowIso]
  );
  sqliteDb.run(
    `INSERT INTO war_user_points (user_id, map_id, week_id, points, faction, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, map_id, week_id) DO UPDATE SET
       points = points + excluded.points,
       faction = excluded.faction,
       updated_at = excluded.updated_at`,
    [context.userId, mapId, weekId, points, faction, nowIso]
  );
  await persistSQLite();
  return { data: { success: true, points_added: points }, error: null };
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
