/**
 * src/logic/db/rpcEmulations/warRpc.ts
 *
 * Consolidated offline SQLite WASM emulations for all Faction War, Guardian,
 * War Defender, and War Shop RPCs matching PostgreSQL migrations 20261226160000 1:1.
 */

import { requireItemId, type ItemId } from '@/data/inventory/items';
import { requireMapRouteId, type MapRouteId } from '@/data/world/map-assets.ts';
import { isPokemonBusy } from '@/logic/constants/tags.ts';
import { getGMT3Date, getServerInstant } from '@/logic/utils/timeUtils.ts';
import {
  buildDeterministicGuardianForWindow,
  getCurrentGuardianWindow,
  requireGuardianTier,
  type GuardianTier
} from '@/logic/war/guardianEngine.ts';
import {
  computeDeterministicRoamingBird,
  getCurrentRoamingBirdWindow,
  requireRoamingBirdId
} from '@/logic/war/roamingBirdEngine.ts';
import {
  calculateDefenseWarCoinsReward,
  getAllowedDefenderSlots
} from '@/logic/war/warDefendersLogic.ts';
import {
  DAILY_COIN_CAP,
  DAILY_MAP_CAP,
  FACTION_CHANGE_COST,
  FACTION_VICTORY_BONUS_COINS,
  getPointReward,
  getWeekId,
  GUARDIAN_DEFEAT_POINTS_MULTIPLIER,
  isDisputePhase,
  isWarEventType,
  WAR_POINTS_PER_COIN,
  WEEKLY_REWARD_MILESTONES,
  type WarEventType
} from '@/logic/war/warEngine.ts';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { DBResponse } from '@/types/system/database';

import { persistSQLite, queryLocal, type SQLiteDatabase } from '../sqliteEngine.ts';

interface WarRpcContext {
  userId: string;
}

interface OfflineSaveJson {
  money?: number;
  faction?: string | null;
  trainerLevel?: number;
  inventory?: Partial<Record<ItemId, number>>;
  team?: (Pokemon | null)[];
  box?: (Pokemon | null)[];
}

const ALLOWED_WAR_CLIENT_EVENTS: ReadonlySet<WarEventType> = new Set<WarEventType>([
  'SHINY_CAPTURE',
  'TRAINER_WIN',
  'CAPTURE',
  'FISHING',
  'WILD_WIN'
]);

const GUARDIAN_GRACE_MS = 10 * 60 * 1000;
const MAX_DEFENDER_DAILY_COINS = 10;
const MAX_WAR_SHOP_QTY = 99;

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function parseSave(raw: unknown): OfflineSaveJson {
  if (typeof raw === 'string') return JSON.parse(raw) as OfflineSaveJson;
  return raw ?? {};
}

function getModifiedCount(sqliteDb: SQLiteDatabase, fallback = 1): number {
  if (typeof sqliteDb.getRowsModified === 'function') {
    return sqliteDb.getRowsModified();
  }
  return fallback;
}

async function creditWarCoinsFromPoints(
  sqliteDb: SQLiteDatabase,
  userId: string,
  today: string,
  pointsAdded: number
): Promise<{ coinsAdded: number; balance: number }> {
  const nowIso = getServerInstant().toString();
  sqliteDb.run(
    `INSERT OR IGNORE INTO war_coins (user_id, balance, total_earned, total_spent, points_remainder, daily_coins_date, daily_coins_earned, updated_at)
     VALUES (?, 0, 0, 0, 0, ?, 0, ?)`,
    [userId, today, nowIso]
  );

  const rows = (await queryLocal(
    'SELECT balance, total_earned, points_remainder, daily_coins_date, daily_coins_earned FROM war_coins WHERE user_id = ? LIMIT 1',
    [userId]
  )) as Array<{
    balance?: number;
    total_earned?: number;
    points_remainder?: number;
    daily_coins_date?: string;
    daily_coins_earned?: number;
  }>;
  const row = rows[0] ?? {};
  const prevDate = row.daily_coins_date;
  const dailyEarned = !prevDate || today > prevDate ? 0 : Number(row.daily_coins_earned ?? 0);
  const nextDate = prevDate && prevDate > today ? prevDate : today;
  const totalPts = Number(row.points_remainder ?? 0) + Math.max(0, pointsAdded);
  const rawCoins = Math.floor(totalPts / WAR_POINTS_PER_COIN);
  const rem = totalPts % WAR_POINTS_PER_COIN;
  const grant = Math.min(Math.max(0, DAILY_COIN_CAP - dailyEarned), rawCoins);
  const nextBalance = Number(row.balance ?? 0) + grant;

  sqliteDb.run(
    `UPDATE war_coins
     SET balance = ?, total_earned = ?, points_remainder = ?, daily_coins_date = ?, daily_coins_earned = ?, updated_at = ?
     WHERE user_id = ?`,
    [
      nextBalance,
      Number(row.total_earned ?? 0) + grant,
      rem,
      nextDate,
      dailyEarned + grant,
      nowIso,
      userId
    ]
  );

  return { coinsAdded: grant, balance: nextBalance };
}

function removePokemonFromSave(save: OfflineSaveJson, uid: string): void {
  if (Array.isArray(save.team)) {
    save.team = save.team.filter((p) => !(p && p.uid === uid));
  }
  if (Array.isArray(save.box)) {
    save.box = save.box.filter((p) => !(p && p.uid === uid));
  }
}

interface ReturnedDefenderItem {
  pokemon_uid: string;
  map_id: string;
  returned_to: 'team' | 'box';
  pokemon: Pokemon;
}

function returnPokemonToSave(
  save: OfflineSaveJson,
  rawPoke: Pokemon
): { returnedTo: 'team' | 'box' | 'duplicate_skipped'; cleanPokemon: Pokemon } {
  const cleanPokemon: Pokemon = { ...rawPoke };
  delete cleanPokemon.onDefense;
  const team = Array.isArray(save.team) ? [...save.team] : [];
  const box = Array.isArray(save.box) ? [...save.box] : [];
  const exists =
    team.some((p) => p && p.uid === cleanPokemon.uid) ||
    box.some((p) => p && p.uid === cleanPokemon.uid);
  if (exists) {
    save.team = team;
    save.box = box;
    return { returnedTo: 'duplicate_skipped', cleanPokemon };
  }
  const MAX_TEAM_SIZE = 6;
  if (team.length < MAX_TEAM_SIZE) {
    team.push(cleanPokemon);
    save.team = team;
    save.box = box;
    return { returnedTo: 'team', cleanPokemon };
  }
  box.push(cleanPokemon);
  save.team = team;
  save.box = box;
  return { returnedTo: 'box', cleanPokemon };
}

async function returnWarDefendersToSave(
  sqliteDb: SQLiteDatabase,
  userId: string,
  save: OfflineSaveJson,
  includeCurrentWeek: boolean
): Promise<{ returnedItems: ReturnedDefenderItem[]; returnedCount: number }> {
  const currWeek = getWeekId(getGMT3Date(getServerInstant()));
  const comparator = includeCurrentWeek ? '<=' : '<';
  const rows = (await queryLocal(
    `SELECT id, map_id, pokemon_uid, pokemon_data
     FROM war_defenders
     WHERE user_id = ? AND returned_at IS NULL AND week_id ${comparator} ?
     ORDER BY week_id ASC, map_id ASC, slot_index ASC`,
    [userId, currWeek]
  )) as Array<{ id?: string; map_id?: string; pokemon_uid?: string; pokemon_data?: string }>;

  const nowIso = getServerInstant().toString();
  const returnedItems: ReturnedDefenderItem[] = [];
  for (const row of rows) {
    if (!row.id || !row.pokemon_data || !row.pokemon_uid) continue;
    const parsed = JSON.parse(row.pokemon_data) as Pokemon;
    const result = returnPokemonToSave(save, parsed);
    sqliteDb.run('UPDATE war_defenders SET returned_at = ? WHERE id = ?', [nowIso, row.id]);
    if (result.returnedTo === 'team' || result.returnedTo === 'box') {
      returnedItems.push({
        pokemon_uid: row.pokemon_uid,
        map_id: row.map_id ?? '',
        returned_to: result.returnedTo,
        pokemon: result.cleanPokemon
      });
    }
  }
  return { returnedItems, returnedCount: returnedItems.length };
}

async function ensureWarWeekResolvedLocal(sqliteDb: SQLiteDatabase, weekId: string): Promise<void> {
  const nowGmt3 = getGMT3Date(getServerInstant());
  const currWeek = getWeekId(nowGmt3);
  if (weekId > currWeek) return;
  if (weekId === currWeek && isDisputePhase(nowGmt3)) return;

  const pointsRows = (await queryLocal(
    'SELECT map_id, faction, points FROM war_points WHERE week_id = ?',
    [weekId]
  )) as Array<{ map_id?: string; faction?: string; points?: number }>;

  const totals = new Map<string, { union: number; poder: number }>();
  for (const r of pointsRows) {
    if (!r.map_id) continue;
    const entry = totals.get(r.map_id) ?? { union: 0, poder: 0 };
    if (r.faction === 'union') entry.union += Number(r.points ?? 0);
    if (r.faction === 'poder') entry.poder += Number(r.points ?? 0);
    totals.set(r.map_id, entry);
  }

  const nowIso = getServerInstant().toString();
  for (const [mapId, pts] of totals.entries()) {
    const winner = pts.union > pts.poder ? 'union' : pts.poder > pts.union ? 'poder' : 'tie';
    sqliteDb.run(
      `INSERT OR IGNORE INTO war_dominance (week_id, map_id, winner_faction, union_points, poder_points, resolved_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [weekId, mapId, winner, pts.union, pts.poder, nowIso]
    );
  }
}

export async function emulateGetOrCreateActiveGuardian(
  sqliteDb: SQLiteDatabase
): Promise<DBResponse> {
  const nowInstant = getServerInstant();
  const window = getCurrentGuardianWindow(nowInstant);

  const existing = await queryLocal(
    `SELECT id, spawn_date, slot_index, map_id, species_id, tier, level, pts, starts_at, ends_at, created_at
     FROM guardian_spawns WHERE id = ? LIMIT 1`,
    [window.spawnKey]
  );
  if (existing[0]) {
    return {
      data: {
        ...existing[0],
        tier: requireGuardianTier(String(existing[0].tier))
      },
      error: null
    };
  }

  const mapRows = (await queryLocal(
    'SELECT map_id FROM territory_eligible_maps ORDER BY sort_order ASC'
  )) as Array<{ map_id?: string }>;
  const mapIds = mapRows
    .map((r) => r.map_id)
    .filter((id): id is MapRouteId => typeof id === 'string' && id.length > 0);
  const candidate = buildDeterministicGuardianForWindow(mapIds, window);
  if (!candidate) {
    return { data: null, error: { message: 'territory_eligible_maps está vacía.' } };
  }

  sqliteDb.run(
    `INSERT OR IGNORE INTO guardian_spawns (
       id, spawn_date, slot_index, map_id, species_id, tier, level, pts, starts_at, ends_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      candidate.id,
      candidate.spawnDate,
      candidate.slotIndex,
      candidate.mapId,
      candidate.speciesId,
      candidate.tier,
      candidate.level,
      candidate.pts,
      candidate.startsAt,
      candidate.endsAt
    ]
  );
  await persistSQLite();

  const saved = (await queryLocal(
    `SELECT id, spawn_date, slot_index, map_id, species_id, tier, level, pts, starts_at, ends_at, created_at
     FROM guardian_spawns WHERE id = ? LIMIT 1`,
    [candidate.id]
  )) as Array<{ tier?: GuardianTier } & Record<string, unknown>>;
  return { data: saved[0] ?? null, error: null };
}

export async function emulateGetOrCreateActiveRoamingBird(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown> = {}
): Promise<DBResponse> {
  const win = getCurrentRoamingBirdWindow(getServerInstant());
  const det = computeDeterministicRoamingBird(win.spawnDate, win.slotIndex);

  const spawnDate = asString(params.p_spawn_date) || win.spawnDate;
  const slotIndex = typeof params.p_slot_index === 'number' ? params.p_slot_index : win.slotIndex;
  const spawnId = asString(params.p_spawn_id) || `${spawnDate}#${slotIndex}`;
  const speciesId = requireRoamingBirdId(asString(params.p_species_id) || det.speciesId);
  const routeId = requireMapRouteId(asString(params.p_route_id) || det.routeId);
  const startsAt = asString(params.p_starts_at) || win.startsAt;
  const endsAt = asString(params.p_ends_at) || win.endsAt;

  sqliteDb.run(
    `INSERT OR IGNORE INTO roaming_bird_spawns (
       id, spawn_date, slot_index, species_id, route_id, starts_at, ends_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [spawnId, spawnDate, slotIndex, speciesId, routeId, startsAt, endsAt]
  );
  await persistSQLite();

  const saved = await queryLocal(
    `SELECT id, spawn_date, slot_index, species_id, route_id, starts_at, ends_at, created_at
     FROM roaming_bird_spawns
     WHERE spawn_date = ? AND slot_index = ?
     LIMIT 1`,
    [spawnDate, slotIndex]
  );
  return { data: saved[0] ?? null, error: null };
}

export async function emulateAddWarPoints(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: WarRpcContext
): Promise<DBResponse> {
  const mapId = asString(params.p_map_id);
  const eventType = asString(params.p_event_type);

  const mapCheck = await queryLocal(
    'SELECT map_id FROM territory_eligible_maps WHERE map_id = ? LIMIT 1',
    [mapId]
  );
  if (mapCheck.length === 0) {
    return {
      data: { success: false, points_added: 0, daily_remaining: 0, reason: 'invalid_map' },
      error: null
    };
  }

  const nowGmt3 = getGMT3Date(getServerInstant());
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
  const nowIso = getServerInstant().toString();
  sqliteDb.run(
    `INSERT OR IGNORE INTO war_user_daily_cap (user_id, map_id, cap_date, points_earned, updated_at)
     VALUES (?, ?, ?, 0, ?)`,
    [context.userId, mapId, today, nowIso]
  );
  const capRows = (await queryLocal(
    'SELECT points_earned FROM war_user_daily_cap WHERE user_id = ? AND map_id = ? AND cap_date = ? LIMIT 1',
    [context.userId, mapId, today]
  )) as Array<{ points_earned?: number }>;
  const prevPts = Number(capRows[0]?.points_earned ?? 0);
  if (prevPts >= DAILY_MAP_CAP) {
    return {
      data: { success: false, points_added: 0, daily_remaining: 0, reason: 'daily_cap_reached' },
      error: null
    };
  }

  const newPts = Math.min(DAILY_MAP_CAP, prevPts + rawPoints);
  const added = newPts - prevPts;

  sqliteDb.run(
    'UPDATE war_user_daily_cap SET points_earned = ?, updated_at = ? WHERE user_id = ? AND map_id = ? AND cap_date = ?',
    [newPts, nowIso, context.userId, mapId, today]
  );
  sqliteDb.run(
    `INSERT INTO war_points (week_id, map_id, faction, points, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(week_id, map_id, faction) DO UPDATE SET points = points + excluded.points, updated_at = excluded.updated_at`,
    [weekId, mapId, faction, added, nowIso]
  );
  sqliteDb.run(
    `INSERT INTO war_user_points (user_id, map_id, week_id, points, faction, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, map_id, week_id) DO UPDATE SET points = points + excluded.points, faction = excluded.faction, updated_at = excluded.updated_at`,
    [context.userId, mapId, weekId, added, faction, nowIso]
  );

  const coins = await creditWarCoinsFromPoints(sqliteDb, context.userId, today, added);
  await persistSQLite();
  return {
    data: {
      success: true,
      points_added: added,
      daily_remaining: DAILY_MAP_CAP - newPts,
      coins_added: coins.coinsAdded,
      balance: coins.balance
    },
    error: null
  };
}

export async function emulateClaimGuardian(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: WarRpcContext
): Promise<DBResponse> {
  const spawnId = asString(params.p_spawn_id);
  const isDefeat = Boolean(params.p_is_defeat);

  const spawnRows = (await queryLocal(
    'SELECT id, spawn_date, map_id, pts, starts_at, ends_at FROM guardian_spawns WHERE id = ? LIMIT 1',
    [spawnId]
  )) as Array<{
    id?: string;
    spawn_date?: string;
    map_id?: string;
    pts?: number;
    starts_at?: string;
    ends_at?: string;
  }>;
  const spawn = spawnRows[0];
  if (!spawn?.id || !spawn.map_id || !spawn.starts_at || !spawn.ends_at || !spawn.spawn_date) {
    return { data: { success: false, points_added: 0, reason: 'spawn_not_found' }, error: null };
  }

  const nowMs = getServerInstant().epochMilliseconds;
  const startMs = Temporal.Instant.from(spawn.starts_at).epochMilliseconds;
  const endMs = Temporal.Instant.from(spawn.ends_at).epochMilliseconds;
  if (nowMs < startMs || nowMs > endMs + GUARDIAN_GRACE_MS) {
    return { data: { success: false, points_added: 0, reason: 'spawn_expired' }, error: null };
  }

  const spawnLocal = getGMT3Date(Temporal.Instant.from(spawn.starts_at));
  const weekId = getWeekId(spawnLocal);
  const factionRows = (await queryLocal(
    'SELECT faction FROM war_factions WHERE user_id = ? LIMIT 1',
    [context.userId]
  )) as Array<{ faction?: string }>;
  const faction = factionRows[0]?.faction ?? null;
  const basePts = Number(spawn.pts ?? 0);
  const ptsAwarded = isDefeat ? Math.floor(basePts * GUARDIAN_DEFEAT_POINTS_MULTIPLIER) : basePts;

  sqliteDb.run(
    `INSERT OR IGNORE INTO guardian_captures (capture_date, map_id, user_id, winner_faction, pts_awarded, spawn_id)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [spawn.spawn_date, spawn.map_id, context.userId, faction, ptsAwarded, spawn.id]
  );

  if (getModifiedCount(sqliteDb, 0) === 0) {
    return { data: { success: false, points_added: 0, reason: 'already_claimed' }, error: null };
  }

  let pointsAdded = 0;
  let coinsAdded = 0;
  let balance: number | null = null;
  const nowIso = getServerInstant().toString();
  if (
    (faction === 'union' || faction === 'poder') &&
    isDisputePhase(spawnLocal) &&
    ptsAwarded > 0
  ) {
    sqliteDb.run(
      `INSERT INTO war_points (week_id, map_id, faction, points, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(week_id, map_id, faction) DO UPDATE SET points = points + excluded.points, updated_at = excluded.updated_at`,
      [weekId, spawn.map_id, faction, ptsAwarded, nowIso]
    );
    sqliteDb.run(
      `INSERT INTO war_user_points (user_id, map_id, week_id, points, faction, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, map_id, week_id) DO UPDATE SET points = points + excluded.points, faction = excluded.faction, updated_at = excluded.updated_at`,
      [context.userId, spawn.map_id, weekId, ptsAwarded, faction, nowIso]
    );
    const coins = await creditWarCoinsFromPoints(
      sqliteDb,
      context.userId,
      spawn.spawn_date,
      ptsAwarded
    );
    coinsAdded = coins.coinsAdded;
    balance = coins.balance;
    pointsAdded = ptsAwarded;
  }

  await persistSQLite();
  return {
    data: {
      success: true,
      points_added: pointsAdded,
      map_id: spawn.map_id,
      coins_added: coinsAdded,
      balance
    },
    error: null
  };
}

export async function emulateChangePlayerFaction(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: WarRpcContext
): Promise<DBResponse> {
  const newFaction = asString(params.p_new_faction);
  if (newFaction !== 'union' && newFaction !== 'poder') {
    return { data: { ok: false, error: 'Facción inválida.' }, error: null };
  }

  const saveRows = await queryLocal(
    'SELECT save_data, last_save_id FROM game_saves WHERE user_id = ? LIMIT 1',
    [context.userId]
  );
  if (!saveRows[0]) {
    return { data: { ok: false, error: 'Guardado no encontrado.' }, error: null };
  }
  const save = parseSave(saveRows[0].save_data);
  const factionRows = (await queryLocal(
    'SELECT faction FROM war_factions WHERE user_id = ? LIMIT 1',
    [context.userId]
  )) as Array<{ faction?: string }>;
  const currFaction = factionRows[0]?.faction ?? null;

  if (currFaction === newFaction) {
    return {
      data: {
        ok: true,
        faction: currFaction,
        money: Number(save.money ?? 0),
        last_save_id: typeof saveRows[0].last_save_id === 'string' ? saveRows[0].last_save_id : ''
      },
      error: null
    };
  }

  let money = Number(save.money ?? 0);
  if (currFaction !== null) {
    if (money < FACTION_CHANGE_COST) {
      return {
        data: { ok: false, error: 'Necesitás ₽25.000 para cambiar de facción.' },
        error: null
      };
    }
    money -= FACTION_CHANGE_COST;
    save.money = money;
  }

  save.faction = newFaction;
  const weekId = getWeekId(getGMT3Date(getServerInstant()));
  const nowIso = getServerInstant().toString();

  sqliteDb.run(
    `INSERT INTO war_factions (user_id, faction, created_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET faction = excluded.faction`,
    [context.userId, newFaction, nowIso]
  );

  let returnedItems: ReturnedDefenderItem[] = [];
  if (currFaction !== null) {
    const userPts = (await queryLocal(
      'SELECT map_id, points, faction FROM war_user_points WHERE user_id = ? AND week_id = ?',
      [context.userId, weekId]
    )) as Array<{ map_id?: string; points?: number; faction?: string }>;
    for (const row of userPts) {
      sqliteDb.run(
        'UPDATE war_points SET points = MAX(0, points - ?), updated_at = ? WHERE week_id = ? AND map_id = ? AND faction = ?',
        [Number(row.points ?? 0), nowIso, weekId, row.map_id, row.faction]
      );
    }
    sqliteDb.run('DELETE FROM war_user_points WHERE user_id = ? AND week_id = ?', [
      context.userId,
      weekId
    ]);

    const ret = await returnWarDefendersToSave(sqliteDb, context.userId, save, true);
    returnedItems = ret.returnedItems;
  }

  const newSaveId = crypto.randomUUID();
  sqliteDb.run(
    'UPDATE game_saves SET save_data = ?, last_save_id = ?, updated_at = ? WHERE user_id = ?',
    [JSON.stringify(save), newSaveId, nowIso, context.userId]
  );
  sqliteDb.run('UPDATE profiles SET faction = ? WHERE id = ?', [newFaction, context.userId]);
  await persistSQLite();
  return {
    data: {
      ok: true,
      faction: newFaction,
      money,
      returned: returnedItems,
      last_save_id: newSaveId
    },
    error: null
  };
}

export async function emulateReturnExpiredWarDefenders(
  sqliteDb: SQLiteDatabase,
  _params: Record<string, unknown>,
  context: WarRpcContext
): Promise<DBResponse> {
  const saveRows = await queryLocal(
    'SELECT save_data, last_save_id FROM game_saves WHERE user_id = ? LIMIT 1',
    [context.userId]
  );
  if (!saveRows[0]) {
    return {
      data: { ok: true, returned_count: 0, returned: [], last_save_id: null },
      error: null
    };
  }
  const save = parseSave(saveRows[0].save_data);
  const ret = await returnWarDefendersToSave(sqliteDb, context.userId, save, false);
  if (ret.returnedCount > 0) {
    const newSaveId = crypto.randomUUID();
    const nowIso = getServerInstant().toString();
    sqliteDb.run(
      'UPDATE game_saves SET save_data = ?, last_save_id = ?, updated_at = ? WHERE user_id = ?',
      [JSON.stringify(save), newSaveId, nowIso, context.userId]
    );
    await persistSQLite();
    return {
      data: {
        ok: true,
        returned_count: ret.returnedCount,
        returned: ret.returnedItems,
        last_save_id: newSaveId
      },
      error: null
    };
  }
  return {
    data: {
      ok: true,
      returned_count: 0,
      returned: [],
      last_save_id: typeof saveRows[0].last_save_id === 'string' ? saveRows[0].last_save_id : null
    },
    error: null
  };
}

export async function emulateClaimWeeklyWarRewards(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: WarRpcContext
): Promise<DBResponse> {
  const weekId = asString(params.p_week_id);
  const currWeek = getWeekId(getGMT3Date(getServerInstant()));
  if (!weekId || weekId >= currWeek) {
    return { data: { ok: false, error: 'La semana aún no terminó.' }, error: null };
  }

  await ensureWarWeekResolvedLocal(sqliteDb, weekId);

  const nowIso = getServerInstant().toString();
  let returnedItems: ReturnedDefenderItem[] = [];
  let committedSaveId: string | null = null;
  const saveRows = await queryLocal(
    'SELECT save_data, last_save_id FROM game_saves WHERE user_id = ? LIMIT 1',
    [context.userId]
  );
  if (saveRows[0]) {
    const save = parseSave(saveRows[0].save_data);
    const ret = await returnWarDefendersToSave(sqliteDb, context.userId, save, false);
    returnedItems = ret.returnedItems;
    if (ret.returnedCount > 0) {
      committedSaveId = crypto.randomUUID();
      sqliteDb.run(
        'UPDATE game_saves SET save_data = ?, last_save_id = ?, updated_at = ? WHERE user_id = ?',
        [JSON.stringify(save), committedSaveId, nowIso, context.userId]
      );
    } else {
      committedSaveId =
        typeof saveRows[0].last_save_id === 'string' ? saveRows[0].last_save_id : null;
    }
  }

  sqliteDb.run(
    `INSERT OR IGNORE INTO war_coins (user_id, balance, total_earned, total_spent, updated_at)
     VALUES (?, 0, 0, 0, ?)`,
    [context.userId, nowIso]
  );

  const ptsRows = (await queryLocal(
    'SELECT points, faction FROM war_user_points WHERE user_id = ? AND week_id = ?',
    [context.userId, weekId]
  )) as Array<{ points?: number; faction?: string }>;
  const userPts = ptsRows.reduce((sum, r) => sum + Number(r.points ?? 0), 0);
  const userFaction = ptsRows[0]?.faction ?? null;

  let milestoneCoins = 0;
  let victoryBonus = 0;
  let totalGranted = 0;

  if (userPts > 0) {
    for (const milestone of WEEKLY_REWARD_MILESTONES) {
      if (userPts >= milestone.pt) {
        milestoneCoins = milestone.coins;
      }
    }
    const domRows = (await queryLocal(
      'SELECT winner_faction FROM war_dominance WHERE week_id = ?',
      [weekId]
    )) as Array<{ winner_faction?: string }>;
    let unionWins = 0;
    let poderWins = 0;
    for (const r of domRows) {
      if (r.winner_faction === 'union') unionWins++;
      if (r.winner_faction === 'poder') poderWins++;
    }
    if (
      (userFaction === 'union' && unionWins > poderWins) ||
      (userFaction === 'poder' && poderWins > unionWins)
    ) {
      victoryBonus = FACTION_VICTORY_BONUS_COINS;
    }

    sqliteDb.run(
      `INSERT OR IGNORE INTO war_weekly_claims (user_id, week_id, claim_type, coins_awarded, claimed_at)
       VALUES (?, ?, 'milestone', ?, ?)`,
      [context.userId, weekId, milestoneCoins + victoryBonus, nowIso]
    );
    if (getModifiedCount(sqliteDb, 0) > 0) {
      totalGranted += milestoneCoins + victoryBonus;
    }
  }

  const defRows = (await queryLocal(
    'SELECT SUM(wins_count) AS total_wins FROM war_defenders WHERE user_id = ? AND week_id = ?',
    [context.userId, weekId]
  )) as Array<{ total_wins?: number }>;
  const defCoins = calculateDefenseWarCoinsReward(Number(defRows[0]?.total_wins ?? 0));
  if (defCoins > 0) {
    sqliteDb.run(
      `INSERT OR IGNORE INTO war_weekly_claims (user_id, week_id, claim_type, coins_awarded, claimed_at)
       VALUES (?, ?, 'defenders', ?, ?)`,
      [context.userId, weekId, defCoins, nowIso]
    );
    if (getModifiedCount(sqliteDb, 0) > 0) {
      totalGranted += defCoins;
    }
  }

  sqliteDb.run(
    'UPDATE war_coins SET balance = balance + ?, total_earned = total_earned + ?, updated_at = ? WHERE user_id = ?',
    [totalGranted, totalGranted, nowIso, context.userId]
  );
  await persistSQLite();

  const balRows = (await queryLocal('SELECT balance FROM war_coins WHERE user_id = ? LIMIT 1', [
    context.userId
  ])) as Array<{ balance?: number }>;
  return {
    data: {
      ok: true,
      milestone_coins: milestoneCoins,
      victory_bonus: victoryBonus,
      defender_coins: defCoins,
      coins_added: totalGranted,
      balance: Number(balRows[0]?.balance ?? 0),
      returned: returnedItems,
      last_save_id: committedSaveId
    },
    error: null
  };
}

export async function emulateAssignWarDefender(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: WarRpcContext
): Promise<DBResponse> {
  const mapId = asString(params.p_map_id);
  const pokeUid = asString(params.p_pokemon_uid);
  const nowGmt3 = getGMT3Date(getServerInstant());
  if (isDisputePhase(nowGmt3)) {
    return {
      data: {
        ok: false,
        error: 'Solo podés asignar defensores durante el fin de semana de Dominancia.'
      },
      error: null
    };
  }

  const eligibleRows = await queryLocal(
    'SELECT map_id FROM territory_eligible_maps WHERE map_id = ? LIMIT 1',
    [mapId]
  );
  if (!eligibleRows[0]) {
    return { data: { ok: false, error: 'Mapa no elegible para Guerra.' }, error: null };
  }

  const weekId = getWeekId(nowGmt3);
  await ensureWarWeekResolvedLocal(sqliteDb, weekId);

  const factionRows = (await queryLocal(
    'SELECT faction FROM war_factions WHERE user_id = ? LIMIT 1',
    [context.userId]
  )) as Array<{ faction?: string }>;
  const faction = factionRows[0]?.faction;
  const domRows = (await queryLocal(
    'SELECT winner_faction FROM war_dominance WHERE week_id = ? AND map_id = ? LIMIT 1',
    [weekId, mapId]
  )) as Array<{ winner_faction?: string }>;
  if (!faction || domRows[0]?.winner_faction !== faction) {
    return { data: { ok: false, error: 'Tu facción no domina esta ruta.' }, error: null };
  }

  const ptsRows = (await queryLocal(
    'SELECT points FROM war_user_points WHERE user_id = ? AND week_id = ? AND map_id = ? LIMIT 1',
    [context.userId, weekId, mapId]
  )) as Array<{ points?: number }>;
  const allowedSlots = getAllowedDefenderSlots(Number(ptsRows[0]?.points ?? 0));

  const usedRows = (await queryLocal(
    'SELECT slot_index FROM war_defenders WHERE user_id = ? AND week_id = ? AND map_id = ? AND returned_at IS NULL',
    [context.userId, weekId, mapId]
  )) as Array<{ slot_index?: number }>;
  if (usedRows.length >= allowedSlots) {
    return { data: { ok: false, error: 'No tenés slots disponibles en esta ruta.' }, error: null };
  }
  const usedSet = new Set(usedRows.map((r) => Number(r.slot_index ?? 0)));
  const nextSlot = [0, 1, 2].find((s) => !usedSet.has(s)) ?? 0;

  const saveRows = await queryLocal('SELECT save_data FROM game_saves WHERE user_id = ? LIMIT 1', [
    context.userId
  ]);
  if (!saveRows[0]) return { data: { ok: false, error: 'Guardado no encontrado.' }, error: null };
  const save = parseSave(saveRows[0].save_data);

  const teamPoke = (save.team ?? []).find((p): p is Pokemon => Boolean(p && p.uid === pokeUid));
  const boxPoke = (save.box ?? []).find((p): p is Pokemon => Boolean(p && p.uid === pokeUid));
  const target = teamPoke ?? boxPoke;
  if (!target)
    return { data: { ok: false, error: 'Pokémon no encontrado en tu cuenta.' }, error: null };
  if (teamPoke) {
    const remaining = (save.team ?? []).filter((p): p is Pokemon =>
      Boolean(
        p && p.uid !== pokeUid && (p.hp ?? 0) > 0 && !p.isEgg && !p.isIllegal && !isPokemonBusy(p)
      )
    );
    if (remaining.length < 1) {
      return {
        data: { ok: false, error: 'Debés conservar al menos 1 Pokémon activo en tu equipo.' },
        error: null
      };
    }
  }
  if ((target.hp ?? 0) <= 0 || target.isEgg || target.isIllegal || isPokemonBusy(target)) {
    return {
      data: { ok: false, error: 'Este Pokémon no está disponible para defender.' },
      error: null
    };
  }

  const snapshot: Pokemon = { ...target };
  delete snapshot.onDefense;
  const nowIso = getServerInstant().toString();
  const defenderId = crypto.randomUUID();
  sqliteDb.run(
    `INSERT INTO war_defenders (id, user_id, map_id, faction, pokemon_uid, pokemon_data, wins_count, week_id, slot_index, created_at, returned_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NULL)`,
    [
      defenderId,
      context.userId,
      mapId,
      faction,
      pokeUid,
      JSON.stringify(snapshot),
      weekId,
      nextSlot,
      nowIso
    ]
  );

  removePokemonFromSave(save, pokeUid);
  const newSaveId = crypto.randomUUID();
  sqliteDb.run(
    'UPDATE game_saves SET save_data = ?, last_save_id = ?, updated_at = ? WHERE user_id = ?',
    [JSON.stringify(save), newSaveId, nowIso, context.userId]
  );
  await persistSQLite();
  return {
    data: {
      ok: true,
      defender_id: defenderId,
      slot_index: nextSlot,
      last_save_id: newSaveId
    },
    error: null
  };
}

export async function emulateRemoveWarDefender(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: WarRpcContext
): Promise<DBResponse> {
  const mapId = asString(params.p_map_id);
  const pokeUid = asString(params.p_pokemon_uid);
  const weekId = getWeekId(getGMT3Date(getServerInstant()));

  const saveRows = await queryLocal('SELECT save_data FROM game_saves WHERE user_id = ? LIMIT 1', [
    context.userId
  ]);
  if (!saveRows[0]) return { data: { ok: false, error: 'Guardado no encontrado.' }, error: null };

  const defRows = (await queryLocal(
    'SELECT pokemon_data FROM war_defenders WHERE user_id = ? AND week_id = ? AND map_id = ? AND pokemon_uid = ? AND returned_at IS NULL LIMIT 1',
    [context.userId, weekId, mapId, pokeUid]
  )) as Array<{ pokemon_data?: string }>;
  const defRow = defRows[0];
  if (!defRow?.pokemon_data) {
    return { data: { ok: false, error: 'Defensor no encontrado.' }, error: null };
  }

  sqliteDb.run(
    'DELETE FROM war_defenders WHERE user_id = ? AND week_id = ? AND map_id = ? AND pokemon_uid = ? AND returned_at IS NULL',
    [context.userId, weekId, mapId, pokeUid]
  );
  if (getModifiedCount(sqliteDb, 0) === 0) {
    return { data: { ok: false, error: 'Defensor no encontrado.' }, error: null };
  }

  const nowIso = getServerInstant().toString();
  const newSaveId = crypto.randomUUID();
  const save = parseSave(saveRows[0].save_data);
  const ret = returnPokemonToSave(save, JSON.parse(defRow.pokemon_data) as Pokemon);
  sqliteDb.run(
    'UPDATE game_saves SET save_data = ?, last_save_id = ?, updated_at = ? WHERE user_id = ?',
    [JSON.stringify(save), newSaveId, nowIso, context.userId]
  );
  await persistSQLite();
  return {
    data: {
      ok: true,
      returned_to: ret.returnedTo,
      pokemon: ret.cleanPokemon,
      last_save_id: newSaveId
    },
    error: null
  };
}

export async function emulatePickRandomWarDefender(
  _sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: WarRpcContext
): Promise<DBResponse> {
  const mapId = asString(params.p_map_id);
  const nowGmt3 = getGMT3Date(getServerInstant());
  if (isDisputePhase(nowGmt3)) {
    return { data: { ok: true, defender: null }, error: null };
  }
  const eligible = await queryLocal(
    'SELECT map_id FROM territory_eligible_maps WHERE map_id = ? LIMIT 1',
    [mapId]
  );
  if (!eligible[0]) return { data: { ok: true, defender: null }, error: null };

  const factionRows = (await queryLocal(
    'SELECT faction FROM war_factions WHERE user_id = ? LIMIT 1',
    [context.userId]
  )) as Array<{ faction?: string }>;
  const callerFaction = factionRows[0]?.faction;
  if (callerFaction !== 'union' && callerFaction !== 'poder') {
    return { data: { ok: true, defender: null }, error: null };
  }

  const weekId = getWeekId(nowGmt3);
  const domRows = (await queryLocal(
    'SELECT winner_faction FROM war_dominance WHERE week_id = ? AND map_id = ? LIMIT 1',
    [weekId, mapId]
  )) as Array<{ winner_faction?: string }>;
  const winner = domRows[0]?.winner_faction;
  if ((winner !== 'union' && winner !== 'poder') || winner === callerFaction) {
    return { data: { ok: true, defender: null }, error: null };
  }

  const pickRows = (await queryLocal(
    `SELECT wd.id, wd.faction, wd.pokemon_data,
            COALESCE(p.username, 'Entrenador') AS owner_name,
            p.player_class AS owner_player_class,
            p.gender AS owner_gender
     FROM war_defenders wd
     LEFT JOIN profiles p ON p.id = wd.user_id
     WHERE wd.week_id = ? AND wd.map_id = ? AND wd.faction = ? AND wd.returned_at IS NULL AND wd.user_id != ?
     ORDER BY random()
     LIMIT 1`,
    [weekId, mapId, winner, context.userId]
  )) as Array<{
    id?: string;
    faction?: string;
    pokemon_data?: string;
    owner_name?: string;
    owner_player_class?: string | null;
    owner_gender?: string | null;
  }>;
  const pick = pickRows[0];
  if (!pick?.id || !pick.pokemon_data) {
    return { data: { ok: true, defender: null }, error: null };
  }
  return {
    data: {
      ok: true,
      defender: {
        id: String(pick.id),
        faction: pick.faction,
        owner_name: pick.owner_name ?? 'Entrenador',
        owner_player_class: pick.owner_player_class ?? null,
        owner_gender: pick.owner_gender ?? null,
        pokemon_data: JSON.parse(pick.pokemon_data) as Pokemon
      }
    },
    error: null
  };
}

export async function emulateResolveWarDefenderBattle(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: WarRpcContext
): Promise<DBResponse> {
  const defenderId = asString(params.p_defender_id);
  const attackerWon = Boolean(params.p_attacker_won);
  const nowGmt3 = getGMT3Date(getServerInstant());
  if (isDisputePhase(nowGmt3)) {
    return {
      data: { ok: false, error: 'Los defensores solo se enfrentan los fines de semana.' },
      error: null
    };
  }

  const today = nowGmt3.toPlainDate().toString();
  const weekId = getWeekId(nowGmt3);
  const defRows = (await queryLocal(
    'SELECT id, user_id, faction, week_id, returned_at FROM war_defenders WHERE id = ? LIMIT 1',
    [defenderId]
  )) as Array<{
    id?: number | string;
    user_id?: string;
    faction?: string;
    week_id?: string;
    returned_at?: string | null;
  }>;
  const def = defRows[0];
  if (!def || def.week_id !== weekId || def.returned_at) {
    return { data: { ok: false, error: 'Defensor no vigente.' }, error: null };
  }
  if (def.user_id === context.userId) {
    return { data: { ok: false, error: 'No podés enfrentar a tu propio defensor.' }, error: null };
  }

  const factionRows = (await queryLocal(
    'SELECT faction FROM war_factions WHERE user_id = ? LIMIT 1',
    [context.userId]
  )) as Array<{ faction?: string }>;
  if (!factionRows[0]?.faction || factionRows[0].faction === def.faction) {
    return { data: { ok: false, error: 'El defensor pertenece a tu facción.' }, error: null };
  }

  const nowIso = getServerInstant().toString();
  sqliteDb.run(
    `INSERT OR IGNORE INTO war_defender_battle_log (attacker_id, defender_id, reward_date, attacker_won, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [context.userId, defenderId, today, attackerWon ? 1 : 0, nowIso]
  );
  if (getModifiedCount(sqliteDb, 0) === 0) {
    return { data: { ok: true, deduplicated: true, coins_added: 0 }, error: null };
  }

  let coinsAdded = 0;
  let balance: number | null = null;
  if (attackerWon) {
    sqliteDb.run(
      'INSERT OR IGNORE INTO war_defender_daily_rewards (user_id, reward_date, wins_count, coins_awarded) VALUES (?, ?, 0, 0)',
      [context.userId, today]
    );
    const capRows = (await queryLocal(
      'SELECT coins_awarded FROM war_defender_daily_rewards WHERE user_id = ? AND reward_date = ? LIMIT 1',
      [context.userId, today]
    )) as Array<{ coins_awarded?: number }>;
    if (Number(capRows[0]?.coins_awarded ?? 0) < MAX_DEFENDER_DAILY_COINS) {
      coinsAdded = 1;
      sqliteDb.run(
        'UPDATE war_defender_daily_rewards SET wins_count = wins_count + 1, coins_awarded = coins_awarded + 1 WHERE user_id = ? AND reward_date = ?',
        [context.userId, today]
      );
      sqliteDb.run(
        `INSERT INTO war_coins (user_id, balance, total_earned, total_spent, updated_at) VALUES (?, 1, 1, 0, ?)
         ON CONFLICT(user_id) DO UPDATE SET balance = balance + 1, total_earned = total_earned + 1, updated_at = excluded.updated_at`,
        [context.userId, nowIso]
      );
    }
    const balRows = (await queryLocal('SELECT balance FROM war_coins WHERE user_id = ? LIMIT 1', [
      context.userId
    ])) as Array<{ balance?: number }>;
    balance = Number(balRows[0]?.balance ?? 0);
  } else {
    sqliteDb.run('UPDATE war_defenders SET wins_count = wins_count + 1 WHERE id = ?', [def.id]);
  }

  await persistSQLite();
  return { data: { ok: true, deduplicated: false, coins_added: coinsAdded, balance }, error: null };
}

export async function emulatePurchaseWarShopItem(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown>,
  context: WarRpcContext
): Promise<DBResponse> {
  const itemId = asString(params.p_item_id);
  const qty = Math.floor(Number(params.p_qty ?? 1));
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_WAR_SHOP_QTY) {
    return { data: { ok: false, error: 'Cantidad inválida.' }, error: null };
  }

  const catRows = (await queryLocal(
    'SELECT war_price, unlock_lv FROM war_shop_catalog WHERE item_id = ? LIMIT 1',
    [itemId]
  )) as Array<{ war_price?: number; unlock_lv?: number }>;
  const cat = catRows[0];
  if (!cat) {
    return {
      data: { ok: false, error: 'Objeto no disponible en la Tienda de Guerra.' },
      error: null
    };
  }

  const saveRows = await queryLocal('SELECT save_data FROM game_saves WHERE user_id = ? LIMIT 1', [
    context.userId
  ]);
  if (!saveRows[0]) return { data: { ok: false, error: 'Guardado no encontrado.' }, error: null };
  const save = parseSave(saveRows[0].save_data);
  if (Number(save.trainerLevel ?? 1) < Number(cat.unlock_lv ?? 1)) {
    return { data: { ok: false, error: 'Nivel de entrenador insuficiente.' }, error: null };
  }

  const totalCost = Number(cat.war_price ?? 0) * qty;
  const nowIso = getServerInstant().toString();
  sqliteDb.run(
    'UPDATE war_coins SET balance = balance - ?, total_spent = total_spent + ?, updated_at = ? WHERE user_id = ? AND balance >= ?',
    [totalCost, totalCost, nowIso, context.userId, totalCost]
  );
  if (getModifiedCount(sqliteDb, 0) === 0) {
    return { data: { ok: false, error: 'Monedas de guerra insuficientes.' }, error: null };
  }

  const validItemId = requireItemId(itemId);
  const inv: Partial<Record<ItemId, number>> = { ...save.inventory };
  inv[validItemId] = Number(inv[validItemId] ?? 0) + qty;
  save.inventory = inv;

  const newSaveId = crypto.randomUUID();
  sqliteDb.run(
    'UPDATE game_saves SET save_data = ?, last_save_id = ?, updated_at = ? WHERE user_id = ?',
    [JSON.stringify(save), newSaveId, nowIso, context.userId]
  );
  await persistSQLite();

  const balRows = (await queryLocal(
    'SELECT balance, total_spent FROM war_coins WHERE user_id = ? LIMIT 1',
    [context.userId]
  )) as Array<{ balance?: number; total_spent?: number }>;
  return {
    data: {
      ok: true,
      balance: Number(balRows[0]?.balance ?? 0),
      total_spent: Number(balRows[0]?.total_spent ?? 0),
      inventory: inv,
      last_save_id: newSaveId
    },
    error: null
  };
}
