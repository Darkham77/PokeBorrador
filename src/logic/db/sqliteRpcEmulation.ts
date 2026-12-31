import type { DisplayText } from '@francogp/auditor';

import type { DBResponse } from '@/types/system/database';

import { logger } from '../utils/logger.ts';
import { safeStorage } from '../utils/storage.ts';
import { getServerInstant } from '../utils/timeUtils.ts';
import { emulateDailyRewardsAction } from './rpcEmulations/dailyRpc.ts';
import {
  emulateAwardEventAutomated,
  emulateClaimAward,
  emulateDiscardAward
} from './rpcEmulations/eventRpc.ts';
import {
  emulateBuyListing,
  emulateCancelListing,
  emulateClaimAsset,
  emulatePublishListing
} from './rpcEmulations/marketRpc.ts';
import {
  emulateGetPlayersPresence,
  emulateGetTradePartnerPokemon,
  emulateJoinPvpRoom,
  emulateMatchRankedQueue,
  emulateResetWarPoints
} from './rpcEmulations/presenceAndRoomRpc.ts';
import { emulateChangeUsername } from './rpcEmulations/profileRpc.ts';
import {
  emulateAwardRankedSeasonAutomated,
  emulateGetFeaturedReplays,
  emulateGetLeagueGhostChallengers,
  emulatePublishBattleReplay,
  emulateRecordHallOfFame,
  emulateRecordPassiveBattleResult,
  emulateRecordRankedMatchElo
} from './rpcEmulations/rankedRpc.ts';
import { emulateReportPassiveBattle, emulateSaveGameTrusted } from './rpcEmulations/saveRpc.ts';
import {
  emulateAcceptTrade,
  emulateRejectTrade,
  emulateSendTradeOffer
} from './rpcEmulations/tradeRpc.ts';
import {
  emulateAddWarPoints,
  emulateAssignWarDefender,
  emulateChangePlayerFaction,
  emulateClaimGuardian,
  emulateClaimWeeklyWarRewards,
  emulateGetOrCreateActiveGuardian,
  emulateGetOrCreateActiveRoamingBird,
  emulatePickRandomWarDefender,
  emulatePurchaseWarShopItem,
  emulateRemoveWarDefender,
  emulateResolveWarDefenderBattle,
  emulateReturnExpiredWarDefenders
} from './rpcEmulations/warRpc.ts';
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
    fn_report_passive_battle: (db, p, ctx) => emulateReportPassiveBattle(db, p, ctx),
    publish_listing_v2: (db, p, ctx) => emulatePublishListing(db, p, ctx),
    buy_listing_v2: (db, p, ctx) => emulateBuyListing(db, p, ctx),
    cancel_listing_v2: (db, p, ctx) => emulateCancelListing(db, p, ctx),
    claim_asset_v2: (db, p, ctx) => emulateClaimAsset(db, p, ctx),
    send_trade_offer_v2: (db, p, ctx) => emulateSendTradeOffer(db, p, ctx),
    accept_trade_v2: (db, p, ctx) => emulateAcceptTrade(db, p, ctx),
    reject_trade_v2: (db, p, ctx) => emulateRejectTrade(db, p, ctx),
    fn_award_event_automated: (db, p) => emulateAwardEventAutomated(db, p),
    claim_award: (db, p, ctx) => emulateClaimAward(db, p, ctx),
    discard_award: (db, p, ctx) => emulateDiscardAward(db, p, ctx),
    fn_award_ranked_season_automated: (db, p) => emulateAwardRankedSeasonAutomated(db, p),
    record_passive_battle_result: (db, p, ctx) => emulateRecordPassiveBattleResult(db, p, ctx),
    record_ranked_match_elo: (db, p, ctx) => emulateRecordRankedMatchElo(db, p, ctx),
    record_hall_of_fame: (db, p, ctx) => emulateRecordHallOfFame(db, p, ctx),
    get_league_ghost_challengers: (db, p, ctx) => emulateGetLeagueGhostChallengers(db, p, ctx),
    fn_publish_battle_replay: (db, p, ctx) => emulatePublishBattleReplay(db, p, ctx),
    fn_get_featured_replays: (db, p) => emulateGetFeaturedReplays(db, p),
    fn_get_trade_partner_pokemon: (db, p, ctx) => emulateGetTradePartnerPokemon(db, p, ctx),
    fn_get_players_presence: (db, p) => emulateGetPlayersPresence(db, p),
    fn_join_pvp_room: (db, p, ctx) => emulateJoinPvpRoom(db, p, ctx),
    fn_match_ranked_queue: (db, p, ctx) => emulateMatchRankedQueue(db, p, ctx),
    add_war_points: (db, p, ctx) => emulateAddWarPoints(db, p, ctx),
    claim_guardian: (db, p, ctx) => emulateClaimGuardian(db, p, ctx),
    change_player_faction: (db, p, ctx) => emulateChangePlayerFaction(db, p, ctx),
    claim_weekly_war_rewards: (db, p, ctx) => emulateClaimWeeklyWarRewards(db, p, ctx),
    assign_war_defender: (db, p, ctx) => emulateAssignWarDefender(db, p, ctx),
    remove_war_defender: (db, p, ctx) => emulateRemoveWarDefender(db, p, ctx),
    return_expired_war_defenders: (db, p, ctx) => emulateReturnExpiredWarDefenders(db, p, ctx),
    pick_random_war_defender: (db, p, ctx) => emulatePickRandomWarDefender(db, p, ctx),
    resolve_war_defender_battle: (db, p, ctx) => emulateResolveWarDefenderBattle(db, p, ctx),
    purchase_war_shop_item: (db, p, ctx) => emulatePurchaseWarShopItem(db, p, ctx),
    daily_rewards_action: (db, p, ctx) => emulateDailyRewardsAction(db, p, ctx),
    reset_my_war_points_for_faction_change: (db, p, ctx) => emulateResetWarPoints(db, p, ctx),
    get_or_create_active_guardian: (db) => emulateGetOrCreateActiveGuardian(db),
    get_or_create_active_roaming_bird: (db, p) => emulateGetOrCreateActiveRoamingBird(db, p),
    fn_get_server_time: async () => ({ data: getServerInstant().toString(), error: null })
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
