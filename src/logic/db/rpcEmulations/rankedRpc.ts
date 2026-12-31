import { ALPHANUMERIC_RADIX } from '@/logic/constants/gameplay.ts';
import { MIN_INITIAL_ELO, ELO_SOFT_RESET_DIVISOR } from '@/logic/pvp/eloRatingMath.ts';
import {
  STANDARD_COMPETITIVE_LEVEL,
  MAX_INDIVIDUAL_VALUE,
  DIAMANTE_SPEED_INDIVIDUAL_VALUE,
  SEASONAL_BATTLE_COINS,
  DEFAULT_FEATURED_REPLAYS_LIMIT
} from '@/logic/pvp/rankedEngine.ts';
import { logger } from '@/logic/utils/logger.ts';
import { getServerInstant } from '@/logic/utils/timeUtils.ts';
import type { DBResponse } from '@/types/system/database';

import { queryLocal, persistSQLite, type SQLiteDatabase } from '../sqliteEngine.ts';

const RECENT_AWARD_LOCKOUT_MS = 600000 as const; // 10 minutes in ms
const MIN_MATCHES_FOR_RANKED = 5 as const;
const MAX_FEATURED_REPLAYS_LIMIT = 50 as const;

interface StoredEligiblePlayer {
  id: string;
  username: string;
  email: string;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
}

interface RankedPodiumEntry {
  rank: number;
  tier: string;
  player_id: string;
  player_name: string;
  player_email: string;
  elo: number;
}

const MAX_PODIUM_ENTRIES = 10 as const;
const TIER_THRESHOLDS = {
  MAESTRO: 3400,
  DIAMANTE: 2700,
  PLATINO: 2100,
  ORO: 1600,
  PLATA: 1200
} as const;

function resolveRankedTier(elo: number): string {
  if (elo >= TIER_THRESHOLDS.MAESTRO) return 'maestro';
  if (elo >= TIER_THRESHOLDS.DIAMANTE) return 'diamante';
  if (elo >= TIER_THRESHOLDS.PLATINO) return 'platino';
  if (elo >= TIER_THRESHOLDS.ORO) return 'oro';
  if (elo >= TIER_THRESHOLDS.PLATA) return 'plata';
  return 'bronce';
}

function generateTierPrizes(
  tier: string,
  seasonName: string,
  rank: number,
  elo: number
): Record<string, unknown>[] {
  const prizes: Record<string, unknown>[] = [
    {
      type: 'ranked_medal',
      tier,
      season: seasonName || 'TEMPORADA ACTUAL',
      rank,
      elo
    }
  ];

  switch (tier) {
    case 'maestro':
      prizes.push(
        {
          type: 'pokemon',
          species: 'eevee',
          level: STANDARD_COMPETITIVE_LEVEL,
          shiny: true,
          ivs: {
            hp: MAX_INDIVIDUAL_VALUE,
            atk: MAX_INDIVIDUAL_VALUE,
            def: MAX_INDIVIDUAL_VALUE,
            spa: MAX_INDIVIDUAL_VALUE,
            spd: MAX_INDIVIDUAL_VALUE,
            spe: MAX_INDIVIDUAL_VALUE
          }
        },
        { type: 'item', item: 'Ticket Cueva Celeste', qty: 3 },
        { type: 'item', item: 'Ticket Islas Espumas', qty: 3 },
        {
          type: 'bc',
          amount: SEASONAL_BATTLE_COINS.MAESTRO,
          battleCoins: SEASONAL_BATTLE_COINS.MAESTRO
        }
      );
      break;
    case 'diamante':
      prizes.push(
        {
          type: 'pokemon',
          species: 'eevee',
          level: STANDARD_COMPETITIVE_LEVEL,
          shiny: false,
          ivs: {
            hp: MAX_INDIVIDUAL_VALUE,
            atk: MAX_INDIVIDUAL_VALUE,
            def: MAX_INDIVIDUAL_VALUE,
            spa: MAX_INDIVIDUAL_VALUE,
            spd: MAX_INDIVIDUAL_VALUE,
            spe: DIAMANTE_SPEED_INDIVIDUAL_VALUE
          }
        },
        { type: 'item', item: 'Ticket Cueva Celeste', qty: 2 },
        { type: 'item', item: 'Ticket Islas Espumas', qty: 2 },
        {
          type: 'bc',
          amount: SEASONAL_BATTLE_COINS.DIAMANTE,
          battleCoins: SEASONAL_BATTLE_COINS.DIAMANTE
        }
      );
      break;
    case 'platino':
      prizes.push(
        { type: 'item', item: 'Ticket Cueva Celeste', qty: 2 },
        { type: 'item', item: 'Ticket Islas Espumas', qty: 2 },
        {
          type: 'bc',
          amount: SEASONAL_BATTLE_COINS.PLATINO,
          battleCoins: SEASONAL_BATTLE_COINS.PLATINO
        }
      );
      break;
    case 'oro':
      prizes.push(
        { type: 'item', item: 'Ticket Cueva Celeste', qty: 1 },
        { type: 'item', item: 'Ticket Islas Espumas', qty: 1 },
        { type: 'bc', amount: SEASONAL_BATTLE_COINS.ORO, battleCoins: SEASONAL_BATTLE_COINS.ORO }
      );
      break;
    case 'plata':
      prizes.push(
        { type: 'item', item: 'Ticket Cueva Celeste', qty: 1 },
        {
          type: 'bc',
          amount: SEASONAL_BATTLE_COINS.PLATA,
          battleCoins: SEASONAL_BATTLE_COINS.PLATA
        }
      );
      break;
    default:
      prizes.push({
        type: 'bc',
        amount: SEASONAL_BATTLE_COINS.BRONCE,
        battleCoins: SEASONAL_BATTLE_COINS.BRONCE
      });
      break;
  }

  return prizes;
}

async function fetchEligibleRankedPlayers(): Promise<StoredEligiblePlayer[]> {
  const rawRows = await queryLocal(`
    SELECT 
      id,
      username,
      COALESCE(email, '') as email,
      COALESCE(elo_rating, ${MIN_INITIAL_ELO}) as elo,
      COALESCE(pvp_wins, 0) as wins,
      COALESCE(pvp_losses, 0) as losses,
      COALESCE(pvp_draws, 0) as draws
    FROM profiles
    WHERE (COALESCE(pvp_wins, 0) + COALESCE(pvp_losses, 0) + COALESCE(pvp_draws, 0)) >= ${MIN_MATCHES_FOR_RANKED}
      AND COALESCE(elo_rating, ${MIN_INITIAL_ELO}) >= ${MIN_INITIAL_ELO}
    ORDER BY elo_rating DESC, id ASC
  `);

  return rawRows.map((r) => ({
    id: String(r.id),
    username: typeof r.username === 'string' ? r.username : '',
    email: typeof r.email === 'string' ? r.email : '',
    elo: Number(r.elo) || MIN_INITIAL_ELO,
    wins: Number(r.wins) || 0,
    losses: Number(r.losses) || 0,
    draws: Number(r.draws) || 0
  }));
}

async function distributeSeasonalAwards(
  eligiblePlayers: StoredEligiblePlayer[],
  targetEventKey: string,
  targetSeasonName: string,
  nowEpochMs: number,
  nowIso: string
): Promise<{ awardsCount: number; podium: RankedPodiumEntry[] }> {
  let rank = 0;
  let awardsCount = 0;
  const podium: RankedPodiumEntry[] = [];
  const awardPlaceholders: string[] = [];
  const awardParams: unknown[] = [];

  for (const player of eligiblePlayers) {
    rank++;
    const tier = resolveRankedTier(player.elo);

    if (rank <= MAX_PODIUM_ENTRIES) {
      podium.push({
        rank,
        tier,
        player_id: player.id,
        player_name: player.username,
        player_email: player.email,
        elo: player.elo
      });
    }

    const prizes = generateTierPrizes(tier, targetSeasonName, rank, player.elo);

    for (let i = 0; i < prizes.length; i++) {
      const awardId = `award_${targetEventKey}_${player.id}_${i}_${nowEpochMs}`;
      awardPlaceholders.push('(?, ?, ?, ?, ?, ?, ?, 0, NULL)');
      awardParams.push(
        awardId,
        targetEventKey,
        player.id,
        player.username,
        player.email,
        JSON.stringify(prizes[i]),
        nowIso
      );
      awardsCount++;
    }
  }

  if (awardPlaceholders.length > 0) {
    await queryLocal(
      `
      INSERT INTO awards (id, event_id, winner_id, winner_name, winner_email, prize, awarded_at, claimed, received_at)
      VALUES ${awardPlaceholders.join(', ')}
    `,
      awardParams
    );
  }

  return { awardsCount, podium };
}

/**
 * Offline emulation for fn_award_ranked_season_automated RPC.
 * Awards tier-based prizes to all players with >= 5 matches, records podium,
 * grants seasonal ranked medals for player profiles, and performs the proportional ELO soft reset.
 */
export async function emulateAwardRankedSeasonAutomated(
  _sqliteDb: SQLiteDatabase,
  params: Record<string, unknown> = {}
): Promise<DBResponse> {
  const targetSeasonName = (params.p_season_name || params.season_name || 'Temporada 1') as string;
  const targetEventId = 'ranked_season_' + (targetSeasonName || 'actual');

  try {
    const rulesRows = await queryLocal('SELECT * FROM ranked_rules_config WHERE id = ?', [
      'current'
    ]);
    const rulesRow = rulesRows[0] as { last_awarded_at?: string } | undefined;
    const now = getServerInstant();
    const nowIso = now.toString();

    // 10-minute lockout guard to match Postgres procedure
    if (rulesRow?.last_awarded_at) {
      const lastEpochMs = Temporal.Instant.from(rulesRow.last_awarded_at).epochMilliseconds;
      if (now.epochMilliseconds - lastEpochMs < RECENT_AWARD_LOCKOUT_MS) {
        return { data: { ok: false, error: 'Ya premiado recientemente.' }, error: null };
      }
    }

    const eligiblePlayers = await fetchEligibleRankedPlayers();
    const { awardsCount, podium } = await distributeSeasonalAwards(
      eligiblePlayers,
      targetEventId,
      targetSeasonName,
      now.epochMilliseconds,
      nowIso
    );

    // Save podium to competition_results
    if (podium.length > 0) {
      const resultId = `result_${targetEventId}_${now.epochMilliseconds}`;
      await queryLocal(
        `
        INSERT INTO competition_results (id, event_id, winners, ended_at)
        VALUES (?, ?, ?, ?)
      `,
        [resultId, targetEventId, JSON.stringify(podium), nowIso]
      );
    }

    // Proportional ELO Soft Reset: Math.floor(max(1000, 1000 + (elo - 1000) / 2))
    await queryLocal(`
      UPDATE profiles
      SET elo_rating = MAX(${MIN_INITIAL_ELO}, CAST(${MIN_INITIAL_ELO} + ((COALESCE(elo_rating, ${MIN_INITIAL_ELO}) - ${MIN_INITIAL_ELO}) / ${ELO_SOFT_RESET_DIVISOR}) AS INTEGER))
    `);

    // Update ranked_rules_config execution record
    await queryLocal(
      `
      INSERT INTO ranked_rules_config (id, season_name, last_awarded_at, updated_at)
      VALUES ('current', ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET
        last_awarded_at = excluded.last_awarded_at,
        updated_at = excluded.updated_at
    `,
      [targetSeasonName, nowIso, nowIso]
    );

    await persistSQLite();

    logger.info(
      'DBRouter',
      `[RankedRPC] Successfully awarded ranked season "${targetSeasonName}" to ${eligiblePlayers.length} players (${awardsCount} awards).`
    );
    return {
      data: {
        ok: true,
        success: true,
        event_id: targetEventId,
        eligible_players: eligiblePlayers.length,
        awards_created: awardsCount,
        podium_count: podium.length
      },
      error: null
    };
  } catch (err) {
    logger.error('DBRouter', `[RankedRPC] Error awarding ranked season: ${(err as Error).message}`);
    return { data: null, error: (err as Error).message };
  }
}

/**
 * Offline emulation for record_passive_battle_result RPC.
 * Records the battle report into passive_battle_reports and adjusts the defender's ELO.
 */
export async function emulateRecordPassiveBattleResult(
  _sqliteDb: SQLiteDatabase,
  params: Record<string, unknown> = {},
  context: { userId: string; username: string } = { userId: 'local_user', username: 'Invitado' }
): Promise<DBResponse> {
  const defenderId = (params.p_defender_id || params.defender_id) as string;
  const rawResult = params.p_result || params.result;
  const result = typeof rawResult === 'string' ? rawResult : '';
  const deltaElo = Number(params.p_delta_elo ?? params.delta_elo ?? 0);
  const reportData = params.p_report_data || params.report_data || {};
  const callerId = context.userId || 'local_user';

  if (!defenderId || defenderId === callerId) {
    return { data: { ok: false, error: 'Defensor inválido.' }, error: null };
  }
  if (result !== 'victory' && result !== 'defeat' && result !== 'draw') {
    return { data: { ok: false, error: 'Resultado inválido.' }, error: null };
  }
  const clampedDelta =
    result === 'victory'
      ? Math.min(24, Math.max(0, Number.isFinite(deltaElo) ? deltaElo : 12))
      : result === 'defeat'
        ? Math.max(-24, Math.min(0, Number.isFinite(deltaElo) ? deltaElo : -12))
        : 0;

  try {
    const reportDataStr = typeof reportData === 'string' ? reportData : JSON.stringify(reportData);
    const nowIso = getServerInstant().toString();

    await queryLocal(
      `
      INSERT INTO passive_battle_reports (user_id, opponent_id, result, report_data, created_at)
      VALUES (?, ?, ?, ?, ?)
    `,
      [defenderId, callerId, result, reportDataStr, nowIso]
    );

    await queryLocal(
      `
      UPDATE profiles
      SET
        elo_rating = MAX(${MIN_INITIAL_ELO}, COALESCE(elo_rating, ${MIN_INITIAL_ELO}) + ?),
        ranked_max_elo = MAX(COALESCE(ranked_max_elo, ${MIN_INITIAL_ELO}), MAX(${MIN_INITIAL_ELO}, COALESCE(elo_rating, ${MIN_INITIAL_ELO}) + ?))
      WHERE id = ?
    `,
      [clampedDelta, clampedDelta, defenderId]
    );

    await persistSQLite();

    logger.info(
      'DBRouter',
      `[RankedRPC] Recorded passive battle against defender ${defenderId}: result=${result}, deltaElo=${clampedDelta}`
    );
    return { data: { ok: true, success: true, delta_applied: clampedDelta }, error: null };
  } catch (err) {
    logger.error(
      'DBRouter',
      `[RankedRPC] Error recording passive battle result: ${(err as Error).message}`
    );
    return { data: null, error: (err as Error).message };
  }
}

export async function emulateRecordRankedMatchElo(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown> = {},
  context: { userId: string } = { userId: 'local_user' }
): Promise<DBResponse> {
  const rawOppElo = Number(params.p_opponent_elo ?? 1000);
  if (!Number.isFinite(rawOppElo)) {
    return { data: { ok: false, error: 'ELO de rival inválido.' }, error: null };
  }
  const oppElo = Math.min(5000, Math.max(MIN_INITIAL_ELO, rawOppElo));
  const won = Boolean(params.p_won);
  const isDraw = Boolean(params.p_is_draw);

  const rows = (await queryLocal(
    'SELECT elo_rating, pvp_wins, pvp_losses, pvp_draws, ranked_max_elo FROM profiles WHERE id = ? LIMIT 1',
    [context.userId]
  )) as Array<{
    elo_rating?: number;
    pvp_wins?: number;
    pvp_losses?: number;
    pvp_draws?: number;
    ranked_max_elo?: number;
  }>;
  const row = rows[0];
  if (!row) return { data: { ok: false, error: 'Perfil no encontrado.' }, error: null };

  const currElo = Number(row.elo_rating ?? MIN_INITIAL_ELO);
  const expected = 1 / (1 + 10 ** ((oppElo - currElo) / 400));
  const actual = isDraw ? 0.5 : won ? 1 : 0;
  const delta = Math.min(32, Math.max(-32, Math.round(32 * (actual - expected))));
  const newElo = Math.max(MIN_INITIAL_ELO, currElo + delta);
  const wins = Number(row.pvp_wins ?? 0) + (!isDraw && won ? 1 : 0);
  const losses = Number(row.pvp_losses ?? 0) + (!isDraw && !won ? 1 : 0);
  const draws = Number(row.pvp_draws ?? 0) + (isDraw ? 1 : 0);
  const maxElo = Math.max(Number(row.ranked_max_elo ?? MIN_INITIAL_ELO), newElo);

  sqliteDb.run(
    'UPDATE profiles SET elo_rating = ?, pvp_wins = ?, pvp_losses = ?, pvp_draws = ?, ranked_max_elo = ? WHERE id = ?',
    [newElo, wins, losses, draws, maxElo, context.userId]
  );
  await persistSQLite();
  return {
    data: {
      ok: true,
      elo_rating: newElo,
      delta,
      pvp_wins: wins,
      pvp_losses: losses,
      pvp_draws: draws,
      ranked_max_elo: maxElo
    },
    error: null
  };
}

export async function emulateRecordHallOfFame(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown> = {},
  context: { userId: string } = { userId: 'local_user' }
): Promise<DBResponse> {
  const tier = typeof params.p_tier === 'string' ? params.p_tier : '';
  const mode = typeof params.p_mode === 'string' ? params.p_mode : 'classic';
  const rawTeam = params.p_team_data;
  const rawMutators = params.p_mutators;
  const turnsCount = Math.max(0, Math.floor(Number(params.p_turns_count ?? 0) || 0));
  const mvpSpeciesId = typeof params.p_mvp_species_id === 'string' ? params.p_mvp_species_id : null;
  const rawSerializedTeam = params.p_serialized_team;

  if (tier !== 'initial' && tier !== 'rematch' && tier !== 'free') {
    return { data: { ok: false, error: 'Tier inválido.' }, error: null };
  }
  if (mode !== 'classic' && mode !== 'title_defense' && mode !== 'draft') {
    return { data: { ok: false, error: 'Modo inválido.' }, error: null };
  }
  let teamArr: unknown;
  try {
    teamArr = typeof rawTeam === 'string' ? JSON.parse(rawTeam) : rawTeam;
  } catch {
    return { data: { ok: false, error: 'team_data inválido.' }, error: null };
  }
  if (!Array.isArray(teamArr) || teamArr.length < 1 || teamArr.length > MAX_HOF_TEAM_SIZE) {
    return { data: { ok: false, error: 'team_data inválido.' }, error: null };
  }
  const serialized = JSON.stringify(teamArr);
  const mutatorsJson =
    typeof rawMutators === 'string'
      ? rawMutators
      : JSON.stringify(Array.isArray(rawMutators) ? rawMutators : []);
  const serializedTeamStr =
    rawSerializedTeam === null || rawSerializedTeam === undefined
      ? null
      : typeof rawSerializedTeam === 'string'
        ? rawSerializedTeam
        : JSON.stringify(rawSerializedTeam);

  const encoder = new TextEncoder();
  if (
    encoder.encode(serialized).byteLength > MAX_HOF_SUMMARY_BYTES ||
    (serializedTeamStr !== null &&
      encoder.encode(serializedTeamStr).byteLength > MAX_HOF_PAYLOAD_BYTES)
  ) {
    return { data: { ok: false, error: 'team_data demasiado grande.' }, error: null };
  }

  const profRows = (await queryLocal('SELECT username FROM profiles WHERE id = ? LIMIT 1', [
    context.userId
  ])) as Array<{ username?: string }>;
  const trainerName = String(profRows[0]?.username ?? 'Entrenador');
  const maxRows = (await queryLocal(
    'SELECT COALESCE(MAX(run_number), 0) AS max_run FROM hall_of_fame WHERE user_id = ?',
    [context.userId]
  )) as Array<{ max_run?: number }>;
  const runNumber = Number(maxRows[0]?.max_run ?? 0) + 1;
  const id = crypto.randomUUID();
  sqliteDb.run(
    'INSERT INTO hall_of_fame (id, user_id, trainer_name, tier, mode, mutators, turns_count, mvp_species_id, run_number, team_data, serialized_team, inducted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      id,
      context.userId,
      trainerName,
      tier,
      mode,
      mutatorsJson,
      turnsCount,
      mvpSpeciesId,
      runNumber,
      serialized,
      serializedTeamStr,
      getServerInstant().toString()
    ]
  );
  await persistSQLite();
  return { data: { ok: true, id, run_number: runNumber }, error: null };
}

export async function emulateGetLeagueGhostChallengers(
  _sqliteDb: SQLiteDatabase,
  params: Record<string, unknown> = {},
  context: { userId: string } = { userId: 'local_user' }
): Promise<DBResponse> {
  const rawLimit = Number(params.p_limit ?? 10);
  const limit = Math.min(20, Math.max(1, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 10));
  const rows = (await queryLocal(
    'SELECT id, trainer_name, mode, serialized_team, inducted_at FROM hall_of_fame WHERE serialized_team IS NOT NULL AND user_id <> ? ORDER BY inducted_at DESC LIMIT ?',
    [context.userId, limit]
  )) as Array<{
    id: string;
    trainer_name: string;
    mode: string;
    serialized_team: string;
    inducted_at: string;
  }>;
  return { data: rows, error: null };
}

const TOP_REPLAY_PLAYERS_LIMIT = 10 as const;
const MAX_HOF_TEAM_SIZE = 6 as const;
const MAX_HOF_SUMMARY_BYTES = 8192 as const;
const MAX_HOF_PAYLOAD_BYTES = 65536 as const;

async function checkReplayParticipantsTop10(
  p1UserUid: string,
  p2UserUid: string,
  initialIsTop10: boolean
): Promise<boolean> {
  if (initialIsTop10 || (!p1UserUid && !p2UserUid)) return initialIsTop10;
  const top10Rows = await queryLocal(`
    SELECT id FROM profiles
    ORDER BY COALESCE(elo_rating, ${MIN_INITIAL_ELO}) DESC
    LIMIT ${TOP_REPLAY_PLAYERS_LIMIT}
  `);
  const top10Ids = new Set(top10Rows.map((r) => String(r.id)));
  return top10Ids.has(p1UserUid) || (Boolean(p2UserUid) && top10Ids.has(p2UserUid));
}

function resolveBattleReplayCode(rawCode?: unknown): string {
  const trimmed =
    typeof rawCode === 'string'
      ? rawCode.trim()
      : typeof rawCode === 'number'
        ? String(rawCode).trim()
        : '';
  if (trimmed) return trimmed;
  const p1 = Math.random().toString(ALPHANUMERIC_RADIX).substring(2, 6).toUpperCase();
  const p2 = Math.random().toString(ALPHANUMERIC_RADIX).substring(2, 6).toUpperCase();
  return `BTL-${p1}-${p2}`;
}

interface ExistingReplayRecord {
  id?: unknown;
  is_top10_archived?: unknown;
  created_at?: unknown;
}

async function handleExistingReplayViews(
  existing: ExistingReplayRecord,
  battleCode: string
): Promise<DBResponse> {
  await queryLocal(
    'UPDATE battle_replays SET views_count = views_count + 1 WHERE battle_code = ?',
    [battleCode]
  );
  await persistSQLite();
  return {
    data: {
      ok: true,
      replayId:
        typeof existing.id === 'string'
          ? existing.id
          : typeof existing.id === 'number'
            ? String(existing.id)
            : '',
      battleCode,
      isTop10Archived: Boolean(existing.is_top10_archived),
      createdAt:
        typeof existing.created_at === 'string'
          ? existing.created_at
          : typeof existing.created_at === 'number'
            ? String(existing.created_at)
            : ''
    },
    error: null
  };
}

interface NormalizedReplayPayload {
  battleCode: string;
  seasonId: string; // infra-id-ok: replay metadata season identifier
  themeId: string; // infra-id-ok: replay metadata theme identifier
  rawP1: Record<string, unknown>;
  rawP2: Record<string, unknown>;
  p1UserUid: string;
  p2UserUid: string;
  turnsCount: number;
  winnerSide: string;
  choiceStream: unknown;
  initialSeed: unknown;
  isTop10Requested: boolean;
}

function normalizePublishReplayPayload(
  payload: Record<string, unknown>,
  context: { userId: string; username: string }
): NormalizedReplayPayload {
  const battleCode = resolveBattleReplayCode(payload.battleCode || payload.battle_code);
  const rawSeasonId = payload.seasonId || payload.season_id;
  const seasonId = typeof rawSeasonId === 'string' ? rawSeasonId : 'TEMPORADA ACTUAL';
  const rawThemeId = payload.themeId || payload.theme_id;
  const themeId = typeof rawThemeId === 'string' ? rawThemeId : 'masters_allstars';

  const rawP1 = (payload.p1 || payload.p1_data || {}) as Record<string, unknown>; // open-record: Generic key-value data dictionary container
  const rawP2 = (payload.p2 || payload.p2_data || {}) as Record<string, unknown>; // open-record: Generic key-value data dictionary container

  const rawP1Uid = payload.p1_user_id || rawP1.userId || context.userId;
  let p1UserUid =
    typeof rawP1Uid === 'string' ? rawP1Uid : typeof rawP1Uid === 'number' ? String(rawP1Uid) : '';
  const rawP2Uid = payload.p2_user_id || rawP2.userId;
  const p2UserUid =
    typeof rawP2Uid === 'string' ? rawP2Uid : typeof rawP2Uid === 'number' ? String(rawP2Uid) : '';
  if (!p1UserUid) p1UserUid = 'local_user';

  const turnsCount = Number(payload.turnsCount ?? payload.turns_count ?? 0);
  const rawWinnerSide = payload.winnerSide || payload.winner_side;
  const winnerSide = typeof rawWinnerSide === 'string' ? rawWinnerSide : 'p1';
  const choiceStream = payload.choiceStream || payload.choice_stream || [];
  const initialSeed = payload.initialSeed || payload.initial_seed || [0, 0, 0, 0];
  const isTop10Requested = Boolean(payload.isTop10Archived || payload.is_top10_archived);

  return {
    battleCode,
    seasonId,
    themeId,
    rawP1,
    rawP2,
    p1UserUid,
    p2UserUid,
    turnsCount,
    winnerSide,
    choiceStream,
    initialSeed,
    isTop10Requested
  };
}

async function insertNewBattleReplay(
  norm: NormalizedReplayPayload,
  isTop10: boolean
): Promise<{ replayUid: string; createdAt: string }> {
  const replayUid = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `replay_${getServerInstant().epochMilliseconds}`;
  const nowIso = getServerInstant().toString();

  await queryLocal(
    `
    INSERT INTO battle_replays (
      id, battle_code, season_id, theme_id, p1_user_id, p2_user_id,
      p1_data, p2_data, turns_count, winner_side, choice_stream,
      initial_seed, is_top10_archived, views_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `,
    [
      replayUid,
      norm.battleCode,
      norm.seasonId,
      norm.themeId,
      norm.p1UserUid || null,
      norm.p2UserUid || null,
      JSON.stringify(norm.rawP1),
      JSON.stringify(norm.rawP2),
      norm.turnsCount,
      norm.winnerSide,
      JSON.stringify(norm.choiceStream),
      JSON.stringify(norm.initialSeed),
      isTop10 ? 1 : 0,
      nowIso
    ]
  );

  await persistSQLite();
  return { replayUid, createdAt: nowIso };
}

/**
 * Offline emulation for fn_publish_battle_replay RPC.
 * Stores battle replay record with Top 10 detection and returns replay metadata.
 */
export async function emulatePublishBattleReplay(
  _sqliteDb: SQLiteDatabase,
  params: Record<string, unknown> = {},
  context: { userId: string; username: string } = { userId: 'local_user', username: 'Invitado' }
): Promise<DBResponse> {
  const payload = (params.payload || params) as Record<string, unknown>; // open-record: Generic key-value data dictionary container

  try {
    const norm = normalizePublishReplayPayload(payload, context);

    const isTop10 = await checkReplayParticipantsTop10(
      norm.p1UserUid,
      norm.p2UserUid,
      norm.isTop10Requested
    );

    // Check if battle code already exists (views count increment)
    const existingRows = await queryLocal(
      'SELECT id, created_at, is_top10_archived, views_count FROM battle_replays WHERE battle_code = ?',
      [norm.battleCode]
    );
    const existing = existingRows[0];
    if (existing) {
      return await handleExistingReplayViews(existing, norm.battleCode);
    }

    const { replayUid, createdAt } = await insertNewBattleReplay(norm, isTop10);

    logger.info(
      'DBRouter',
      `[RankedRPC] Published battle replay ${norm.battleCode} (id=${replayUid}, isTop10=${isTop10})`
    );
    return {
      data: {
        ok: true,
        replayId: replayUid,
        battleCode: norm.battleCode,
        isTop10Archived: isTop10,
        createdAt
      },
      error: null
    };
  } catch (err) {
    logger.error(
      'DBRouter',
      `[RankedRPC] Error publishing battle replay: ${(err as Error).message}`
    );
    return { data: null, error: (err as Error).message };
  }
}

/**
 * Offline emulation for fn_get_featured_replays RPC.
 * Retrieves Top 10 and recent replays for the Theater feed.
 */
export async function emulateGetFeaturedReplays(
  _sqliteDb: SQLiteDatabase,
  params: Record<string, unknown> = {}
): Promise<DBResponse> {
  const limit = Math.min(
    MAX_FEATURED_REPLAYS_LIMIT,
    Math.max(1, Number(params.p_limit ?? params.limit ?? DEFAULT_FEATURED_REPLAYS_LIMIT))
  );

  try {
    const rows = await queryLocal(
      `
      SELECT 
        id,
        battle_code as battleCode,
        season_id as seasonId,
        theme_id as themeId,
        p1_data,
        p2_data,
        turns_count as turnsCount,
        winner_side as winnerSide,
        is_top10_archived as isTop10Archived,
        views_count as viewsCount,
        created_at as createdAt
      FROM battle_replays
      ORDER BY is_top10_archived DESC, created_at DESC
      LIMIT ?
    `,
      [limit]
    );

    const replays = rows.map((r) => {
      let p1: unknown;
      let p2: unknown;
      try {
        p1 = typeof r.p1_data === 'string' ? JSON.parse(r.p1_data) : r.p1_data || {};
      } catch {
        p1 = {};
      }
      try {
        p2 = typeof r.p2_data === 'string' ? JSON.parse(r.p2_data) : r.p2_data || {};
      } catch {
        p2 = {};
      }

      return {
        id: String(r.id),
        battleCode: String(r.battleCode),
        seasonId: String(r.seasonId),
        themeId: String(r.themeId),
        p1,
        p2,
        turnsCount: Number(r.turnsCount) || 0,
        winnerSide: String(r.winnerSide),
        isTop10Archived: Boolean(r.isTop10Archived),
        viewsCount: Number(r.viewsCount) || 0,
        createdAt: String(r.createdAt)
      };
    });

    return { data: replays, error: null };
  } catch (err) {
    logger.error(
      'DBRouter',
      `[RankedRPC] Error getting featured replays: ${(err as Error).message}`
    );
    return { data: null, error: (err as Error).message };
  }
}
