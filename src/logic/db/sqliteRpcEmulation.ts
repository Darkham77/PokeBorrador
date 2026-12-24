import type { DisplayText } from '@francogp/auditor';

import type { DBResponse } from '@/types/system/database';

import { logger } from '../utils/logger.ts';
import { safeStorage } from '../utils/storage.ts';
import { emulateAwardEventAutomated, emulateClaimAward } from './rpcEmulations/eventRpc.ts';
import { emulateGetOrCreateActiveGuardian } from './rpcEmulations/guardianRpc.ts';
import {
  emulatePublishListing,
  emulateBuyListing,
  emulateCancelListing,
  emulateClaimAsset
} from './rpcEmulations/marketRpc.ts';
// Import sub-modules for offline RPC emulations
import {
  emulateAddWarPoints,
  emulateClaimGuardian,
  emulateGetPlayersPresence,
  emulateGetTradePartnerPokemon,
  emulateJoinPvpRoom,
  emulateMatchRankedQueue,
  emulateResetWarPoints
} from './rpcEmulations/presenceAndRoomRpc.ts';
import { emulateChangeUsername } from './rpcEmulations/profileRpc.ts';
import {
  emulateAwardRankedSeasonAutomated,
  emulateRecordPassiveBattleResult,
  emulatePublishBattleReplay,
  emulateGetFeaturedReplays
} from './rpcEmulations/rankedRpc.ts';
import { emulateSaveGameTrusted, emulateReportPassiveBattle } from './rpcEmulations/saveRpc.ts';
import {
  emulateSendTradeOffer,
  emulateAcceptTrade,
  emulateRejectTrade
} from './rpcEmulations/tradeRpc.ts';
import { initSQLite, type SQLiteDatabase } from './sqliteEngine.ts';

/**
 * Emulates Supabase RPC calls on local SQLite database in offline mode.
 */
export async function emulateOfflineRpc(
  name: string,
  params: Record<string, unknown> = {}
): Promise<DBResponse> {
  logger.debug('DBRouter', `Local RPC: ${name}`, params);
  const sqliteDb = await initSQLite();

  if (!sqliteDb) {
    return { data: null, error: 'Database not initialized' };
  }

  // Determine current offline session context
  const localUserStr = safeStorage.getItem('pokevicio_local_user');
  const localUser = localUserStr ? (JSON.parse(localUserStr) as Record<string, unknown>) : null; // open-record: Generic key-value data dictionary container
  const userId = (localUser as { id?: string } | null)?.id || 'local_user';
  const username =
    (localUser as { user_metadata?: { username?: string } } | null)?.user_metadata?.username ||
    'Invitado';

  const context = { userId, username };

  type RpcHandler = (
    db: SQLiteDatabase,
    params: Record<string, unknown>,
    ctx: { userId: string; username: string }
  ) => Promise<DBResponse>;

  const RPC_DISPATCH_TABLE: Readonly<Record<DisplayText, RpcHandler>> = {
    // open-record: Dynamic RPC procedure dispatch table
    change_username: (db, p, ctx) => emulateChangeUsername(db, p, ctx),
    save_game_trusted: (db, p, ctx) => emulateSaveGameTrusted(db, p, ctx),
    fn_report_passive_battle: (db, p) => emulateReportPassiveBattle(db, p),
    publish_listing_v2: (db, p, ctx) => emulatePublishListing(db, p, ctx),
    buy_listing_v2: (db, p, ctx) => emulateBuyListing(db, p, ctx),
    cancel_listing_v2: (db, p, ctx) => emulateCancelListing(db, p, ctx),
    claim_asset_v2: (db, p, ctx) => emulateClaimAsset(db, p, ctx),
    send_trade_offer_v2: (db, p, ctx) => emulateSendTradeOffer(db, p, ctx),
    accept_trade_v2: (db, p, ctx) => emulateAcceptTrade(db, p, ctx),
    reject_trade_v2: (db, p, ctx) => emulateRejectTrade(db, p, ctx),
    fn_award_event_automated: (db, p) => emulateAwardEventAutomated(db, p),
    claim_award: (db, p) => emulateClaimAward(db, p),
    fn_award_ranked_season_automated: (db, p) => emulateAwardRankedSeasonAutomated(db, p),
    record_passive_battle_result: (db, p, ctx) => emulateRecordPassiveBattleResult(db, p, ctx),
    fn_publish_battle_replay: (db, p, ctx) => emulatePublishBattleReplay(db, p, ctx),
    fn_get_featured_replays: (db, p) => emulateGetFeaturedReplays(db, p),
    fn_get_trade_partner_pokemon: (db, p, ctx) => emulateGetTradePartnerPokemon(db, p, ctx),
    fn_get_players_presence: (db, p) => emulateGetPlayersPresence(db, p),
    fn_join_pvp_room: (db, p, ctx) => emulateJoinPvpRoom(db, p, ctx),
    fn_match_ranked_queue: (db, p, ctx) => emulateMatchRankedQueue(db, p, ctx),
    add_war_points: (db, p, ctx) => emulateAddWarPoints(db, p, ctx),
    claim_guardian: (db, p, ctx) => emulateClaimGuardian(db, p, ctx),
    reset_my_war_points_for_faction_change: (db, p, ctx) => emulateResetWarPoints(db, p, ctx),
    get_or_create_active_guardian: (db, p) => emulateGetOrCreateActiveGuardian(db, p),
    fn_get_server_time: async () => ({ data: Temporal.Now.instant().toString(), error: null })
  };

  const handler = RPC_DISPATCH_TABLE[name];
  if (handler) {
    return await handler(sqliteDb, params, context);
  }

  return {
    data: null,
    error: { message: `[emulateOfflineRpc] RPC desconocida en SQLite: "${name}"` }
  };
}
