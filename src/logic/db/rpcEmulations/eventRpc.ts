import {
  resolveSubCompetitionDirection,
  resolveEventSubCompetitions,
  getSubCompTitle,
  type SubCompetitionConfig,
  type ResolvedSubCompetition,
  type Event as GameEvent,
  type ResolvedSubCompetitionOrder
} from '@/logic/events/eventEngine.ts';
import { logger } from '@/logic/utils/logger.ts';
import { getServerInstant } from '@/logic/utils/timeUtils.ts';
import { POKEMON_COMPETITION_RANKS, type PokemonCompetitionRank } from '@/types/pokemon/pokemon.ts';
import type { DBResponse } from '@/types/system/database';
import type { CompetitionEntryData } from '@/types/system/stores';

import { queryLocal, persistSQLite, type SQLiteDatabase } from '../sqliteEngine.ts';

const MAX_STORED_COMPETITION_RESULTS = 100;
const DEFAULT_PRIZE_AMOUNT = 10000 as const;
const TOP_WINNERS_COUNT = 3 as const;

interface EventConfigWithPrizes {
  hasCompetition?: boolean;
  metric?: string;
  subCompetitions?: SubCompetitionConfig[];
  prizes?: {
    first?: Record<string, unknown>; // open-record: Generic key-value data dictionary container
    second?: Record<string, unknown>; // open-record: Generic key-value data dictionary container
    third?: Record<string, unknown>; // open-record: Generic key-value data dictionary container
  };
}

interface StoredCompetitionEntry {
  player_id: string;
  player_name: string;
  player_email: string;
  data: unknown;
  pokemon_uid: string;
}

interface RankedWinner {
  rank: PokemonCompetitionRank;
  category_id?: string;
  category_name?: string;
  player_id: string;
  player_name: string;
  player_class?: string;
  player_level?: number;
  avatar_style?: string;
  nick_style?: string;
  gender?: string;
  score: number;
  entry_data: CompetitionEntryData;
}

interface ParsedCompetitionEntry {
  player_id: string;
  player_name: string;
  player_email: string;
  score: number;
  is_shiny: boolean;
  obtained_at: number;
  data: CompetitionEntryData;
}

function parseCompetitionEntryData(raw: unknown): CompetitionEntryData {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as CompetitionEntryData;
    } catch {
      return {};
    }
  }
  return raw;
}

function parseAndSortCompetitionEntries(
  rawEntries: StoredCompetitionEntry[],
  direction: ResolvedSubCompetitionOrder
): ParsedCompetitionEntry[] {
  const parsedEntries = rawEntries.map((e) => {
    const dataObj = parseCompetitionEntryData(e.data);
    const score = Number(dataObj.score ?? dataObj.total_ivs ?? 0);
    const isShiny = Boolean(dataObj.is_shiny);
    const rawObtainedAt = dataObj.obtained_at;
    const obtainedAt =
      typeof rawObtainedAt === 'number' && !isNaN(rawObtainedAt) && rawObtainedAt > 0
        ? rawObtainedAt
        : Infinity;
    return {
      player_id: e.player_id,
      player_name: e.player_name,
      player_email: e.player_email,
      score,
      is_shiny: isShiny,
      obtained_at: obtainedAt,
      data: dataObj
    };
  });

  parsedEntries.sort((a, b) => {
    // 1. Primary: Score based on direction
    const scoreDiff = direction === 'min' ? a.score - b.score : b.score - a.score;
    if (scoreDiff !== 0) return scoreDiff;
    // 2. Tiebreaker 1: Shiny Pokémon takes priority over non-shiny
    if (a.is_shiny !== b.is_shiny) {
      return a.is_shiny ? -1 : 1;
    }
    // 3. Tiebreaker 2: Older capture date takes priority
    if (a.obtained_at !== b.obtained_at) {
      return a.obtained_at - b.obtained_at;
    }
    return 0;
  });

  return parsedEntries;
}

async function resolveAllEvaluationSubComps(
  targetEventKey: string,
  gameEvent: GameEvent
): Promise<(ResolvedSubCompetition | SubCompetitionConfig)[]> {
  const subComps = resolveEventSubCompetitions(gameEvent, getServerInstant());
  const distinctCatRows = await queryLocal(
    `
    SELECT DISTINCT COALESCE(category_id, 'ivs') as cat_id
    FROM competition_entries
    WHERE event_id = ?
  `,
    [targetEventKey]
  );

  const presentCatKeys = new Set(
    distinctCatRows.map((r) => (typeof r.cat_id === 'string' && r.cat_id ? r.cat_id : 'ivs'))
  );
  const allEvaluationSubComps: (ResolvedSubCompetition | SubCompetitionConfig)[] = [...subComps];
  for (const catKey of presentCatKeys) {
    if (!allEvaluationSubComps.some((s) => s.id === catKey)) {
      const matchingBase = subComps.find((s) => catKey.startsWith(s.id)) || subComps[0]!;
      allEvaluationSubComps.push({
        ...matchingBase,
        id: catKey,
        name: matchingBase.name
      });
    }
  }
  return allEvaluationSubComps;
}

async function evaluateSubCompetitionWinners(
  targetEventKey: string,
  sub: ResolvedSubCompetition | SubCompetitionConfig,
  cfg: EventConfigWithPrizes,
  nowIso: string
): Promise<RankedWinner[]> {
  const rawRows = await queryLocal(
    `
    SELECT player_id, player_name, player_email, data, pokemon_uid
    FROM competition_entries
    WHERE event_id = ? AND (category_id = ? OR (category_id IS NULL AND ? = 'ivs'))
  `,
    [targetEventKey, sub.id, sub.id]
  );

  const rawEntries: StoredCompetitionEntry[] = rawRows.map((r) => ({
    player_id:
      typeof r.player_id === 'string'
        ? r.player_id
        : typeof r.player_id === 'number'
          ? String(r.player_id)
          : '',
    player_name:
      typeof r.player_name === 'string'
        ? r.player_name
        : typeof r.player_name === 'number'
          ? String(r.player_name)
          : '',
    player_email:
      typeof r.player_email === 'string'
        ? r.player_email
        : typeof r.player_email === 'number'
          ? String(r.player_email)
          : '',
    data: typeof r.data === 'string' ? r.data : ((r.data || {}) as CompetitionEntryData),
    pokemon_uid:
      typeof r.pokemon_uid === 'string'
        ? r.pokemon_uid
        : typeof r.pokemon_uid === 'number'
          ? String(r.pokemon_uid)
          : ''
  }));

  if (rawEntries.length === 0) return [];

  const direction = resolveSubCompetitionDirection(targetEventKey, sub.id, sub.order);
  const parsedEntries = parseAndSortCompetitionEntries(rawEntries, direction);
  const top3 = parsedEntries.slice(0, TOP_WINNERS_COUNT);
  const prizes = sub.prizes || cfg.prizes || {};
  const winners: RankedWinner[] = [];

  if (top3.length > 0) {
    const valuePlaceholders: string[] = [];
    const params: unknown[] = [];

    for (let i = 0; i < top3.length; i++) {
      const entry = top3[i]!;
      const rank = POKEMON_COMPETITION_RANKS[i]!;
      const rawPrize = prizes[rank] || { type: 'money', amount: DEFAULT_PRIZE_AMOUNT };
      const resolvedCategoryName = getSubCompTitle(targetEventKey, sub);
      const prize =
        typeof rawPrize === 'object' && rawPrize !== null
          ? { ...rawPrize, rank }
          : { rank, type: 'money', amount: DEFAULT_PRIZE_AMOUNT };
      const awardId = `award_${targetEventKey}_${sub.id}_${entry.player_id}_${getServerInstant().epochMilliseconds}_${i}`;

      valuePlaceholders.push('(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL)');
      params.push(
        awardId,
        targetEventKey,
        entry.player_id,
        entry.player_name,
        entry.player_email || '',
        JSON.stringify(prize),
        rank,
        sub.id,
        resolvedCategoryName,
        nowIso
      );

      winners.push({
        rank,
        category_id: sub.id,
        category_name: resolvedCategoryName,
        player_id: entry.player_id,
        player_name: entry.player_name,
        player_class: entry.data.player_class,
        player_level: entry.data.trainer_level,
        avatar_style: entry.data.avatar_style,
        nick_style: entry.data.nick_style,
        gender: entry.data.gender,
        score: entry.score,
        entry_data: entry.data
      });
    }

    await queryLocal(
      `
      INSERT INTO awards (id, event_id, winner_id, winner_name, winner_email, prize, rank, category_id, category_name, awarded_at, claimed, received_at)
      VALUES ${valuePlaceholders.join(', ')}
    `,
      params
    );
  }

  return winners;
}

async function recordCompetitionResults(
  targetEventKey: string,
  allWinners: RankedWinner[],
  nowIso: string
): Promise<void> {
  const resultId = `result_${targetEventKey}_${getServerInstant().epochMilliseconds}`;
  await queryLocal(
    `
    INSERT INTO competition_results (id, event_id, winners, ended_at)
    VALUES (?, ?, ?, ?)
  `,
    [resultId, targetEventKey, JSON.stringify(allWinners), nowIso]
  );

  // Prune older results to keep at most MAX_STORED_COMPETITION_RESULTS in database
  await queryLocal(
    `
    DELETE FROM competition_results
    WHERE id NOT IN (
      SELECT id FROM competition_results
      ORDER BY ended_at DESC
      LIMIT ?
    )
  `,
    [MAX_STORED_COMPETITION_RESULTS]
  );

  // Update events_config and clean up competition entries
  await queryLocal('UPDATE events_config SET last_awarded_at = ? WHERE id = ?', [
    nowIso,
    targetEventKey
  ]);
  await queryLocal('DELETE FROM competition_entries WHERE event_id = ?', [targetEventKey]);
  await persistSQLite();
}

/**
 * Offline emulation for fn_award_event_automated.
 * Awards prizes to top 3 participants in each sub-competition of an event.
 */
export async function emulateAwardEventAutomated(
  _sqliteDb: SQLiteDatabase,
  params: Record<string, unknown> = {}
): Promise<DBResponse> {
  const targetEventId = (params.target_event_id || params.p_event_id || params.eventId) as string;
  if (!targetEventId) {
    return { data: null, error: 'target_event_id is required' };
  }

  try {
    const eventRows = await queryLocal('SELECT * FROM events_config WHERE id = ?', [targetEventId]);
    const eventRow = eventRows[0] as
      | {
          id: string;
          name?: string;
          description?: string;
          active?: boolean | number;
          config: unknown;
          last_awarded_at: string | null;
        }
      | undefined;

    if (!eventRow) {
      return { data: { ok: false, error: 'No se encontró el evento.' }, error: null };
    }

    const cfg: EventConfigWithPrizes =
      typeof eventRow.config === 'string'
        ? (JSON.parse(eventRow.config) as EventConfigWithPrizes)
        : eventRow.config || {};

    const gameEvent: GameEvent = {
      id: targetEventId,
      name: String(eventRow.name || ''),
      description: String(eventRow.description || ''),
      active: Boolean(eventRow.active),
      config: cfg
    };
    const allEvaluationSubComps = await resolveAllEvaluationSubComps(targetEventId, gameEvent);

    const allWinners: RankedWinner[] = [];
    const nowIso = getServerInstant().toString();

    for (const sub of allEvaluationSubComps) {
      const subWinners = await evaluateSubCompetitionWinners(targetEventId, sub, cfg, nowIso);
      allWinners.push(...subWinners);
    }

    if (allWinners.length === 0) {
      await queryLocal('UPDATE events_config SET last_awarded_at = ? WHERE id = ?', [
        nowIso,
        targetEventId
      ]);
      await persistSQLite();
      return { data: { ok: false, error: 'Sin participantes.' }, error: null };
    }

    await recordCompetitionResults(targetEventId, allWinners, nowIso);

    logger.info(
      'DBRouter',
      `[EventRPC] Successfully awarded competition "${targetEventId}" to ${allWinners.length} category winners.`
    );
    return { data: { ok: true, success: true, winners: allWinners }, error: null };
  } catch (err) {
    logger.error('DBRouter', `[EventRPC] Error awarding event: ${(err as Error).message}`);
    return { data: null, error: (err as Error).message };
  }
}

/**
 * Offline emulation for claim_award RPC.
 * Marks the award as claimed and returns the prize payload.
 */
export async function emulateClaimAward(
  _sqliteDb: SQLiteDatabase,
  params: Record<string, unknown> = {},
  context: { userId: string } = { userId: 'local_user' }
): Promise<DBResponse> {
  const awardId = (params.p_award_id ?? params.awardId) as string;
  if (!awardId) {
    return { data: null, error: 'p_award_id is required' };
  }

  try {
    const awardRows = await queryLocal('SELECT * FROM awards WHERE id = ? AND winner_id = ?', [
      awardId,
      context.userId
    ]);
    const awardRow = awardRows[0] as
      | {
          id: string;
          prize: unknown;
          claimed: number | boolean;
          received_at: string | null;
        }
      | undefined;

    if (!awardRow) {
      return { data: { ok: false, error: 'Recompensa no encontrada' }, error: null };
    }

    if (awardRow.claimed || awardRow.received_at) {
      return { data: { ok: false, error: 'Recompensa ya reclamada' }, error: null };
    }

    const nowIso = getServerInstant().toString();
    await queryLocal('UPDATE awards SET claimed = 1, received_at = ? WHERE id = ?', [
      nowIso,
      awardId
    ]);
    await persistSQLite();

    const prizeObj =
      typeof awardRow.prize === 'string'
        ? (JSON.parse(awardRow.prize) as Record<string, unknown>) // open-record: Arbitrary award prize JSON payload
        : awardRow.prize;

    return {
      data: {
        ok: true,
        success: true,
        prize: prizeObj
      },
      error: null
    };
  } catch (err) {
    logger.error('DBRouter', `[EventRPC] Error claiming award: ${(err as Error).message}`);
    return { data: null, error: (err as Error).message };
  }
}

export async function emulateDiscardAward(
  sqliteDb: SQLiteDatabase,
  params: Record<string, unknown> = {},
  context: { userId: string } = { userId: 'local_user' }
): Promise<DBResponse> {
  const awardId = (params.p_award_id ?? params.awardId) as string;
  if (!awardId) {
    return { data: { ok: false, error: 'p_award_id is required' }, error: null };
  }

  const rows = await queryLocal('SELECT id FROM awards WHERE id = ? AND winner_id = ? LIMIT 1', [
    awardId,
    context.userId
  ]);
  if (rows.length === 0) {
    return { data: { ok: false, error: 'Recompensa no encontrada o no autorizada.' }, error: null };
  }
  sqliteDb.run('DELETE FROM awards WHERE id = ? AND winner_id = ?', [awardId, context.userId]);
  await persistSQLite();
  return { data: { ok: true, success: true }, error: null };
}
