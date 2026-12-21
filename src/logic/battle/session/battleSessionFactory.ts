import type { RealtimeChannel } from '@supabase/supabase-js';

import type { ItemId } from '@/data/inventory/items';
import { requireGymId, type GymId } from '@/data/world/gyms';
import type { BattleMode, BattleUiConfig } from '@/types/battle/battleConfig';
import type { BattleContext } from '@/types/battle/battleContext';
import type { LeagueChallengerId, LeagueTier } from '@/types/league/league';

import type { ITacticalReplayEngine } from '../replay/tacticalReplayEngine.ts';
import { type BaseBattleSession } from './baseBattleSession.ts';
import { GymBattleSession } from './gymBattleSession.ts';
import { LeagueBattleSession } from './leagueBattleSession.ts';
import { PvEBattleSession } from './pveBattleSession.ts';
import { PvPBattleSession } from './pvpBattleSession.ts';
import { ReplayBattleSession } from './replayBattleSession.ts';
import { SpectatorBattleSession } from './spectatorBattleSession.ts';

export interface BattleSessionCreationOptions {
  gymId?: GymId;
  leagueChallengerId?: LeagueChallengerId;
  leagueRoomIndex?: number;
  leagueTier?: LeagueTier;
  rewardTM?: ItemId;
  trainerQuote?: string;
  isHost?: boolean;
  ranked?: boolean;
  opponentId?: string;
  opponentName?: string;
  matchId?: string;
  channel?: RealtimeChannel | null;
  engine?: ITacticalReplayEngine;
  uiOverrides?: Partial<BattleUiConfig>;
}

export function createBattleSession(
  mode: BattleMode,
  context: BattleContext,
  options: BattleSessionCreationOptions = {}
): BaseBattleSession {
  switch (mode) {
    case 'gym': {
      if (!options.gymId) {
        throw new Error('[BattleSessionFactory] gymId is required for gym battle session');
      }
      return new GymBattleSession(context, {
        gymId: requireGymId(options.gymId),
        rewardTM: options.rewardTM,
        trainerQuote: options.trainerQuote
      });
    }
    case 'league': {
      if (
        !options.leagueChallengerId ||
        options.leagueRoomIndex === undefined ||
        !options.leagueTier
      ) {
        throw new Error(
          '[BattleSessionFactory] leagueChallengerId, leagueRoomIndex, and leagueTier are required for league battle session'
        );
      }
      return new LeagueBattleSession(context, {
        challengerId: options.leagueChallengerId,
        roomIndex: options.leagueRoomIndex,
        tier: options.leagueTier
      });
    }
    case 'pvp_casual':
    case 'pvp_ranked':
      return new PvPBattleSession(mode, context, {
        isHost: Boolean(options.isHost),
        ranked: mode === 'pvp_ranked' || Boolean(options.ranked),
        opponentId: options.opponentId,
        opponentName: options.opponentName,
        matchId: options.matchId
      });
    case 'pvp_spectator':
      return new SpectatorBattleSession(context, {
        matchId: options.matchId || 'spectator-session',
        channel: options.channel
      });
    case 'replay':
      return new ReplayBattleSession(context, {
        engine: options.engine as ITacticalReplayEngine
      });
    default:
      return new PvEBattleSession(mode, context, options.uiOverrides);
  }
}
