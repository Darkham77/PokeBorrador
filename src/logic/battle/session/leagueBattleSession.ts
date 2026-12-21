import type { BattleContext } from '@/types/battle/battleContext';
import type { LeagueChallengerId, LeagueTier } from '@/types/league/league';

import { PvEBattleSession } from './pveBattleSession.ts';

export interface LeagueSessionOptions {
  challengerId: LeagueChallengerId;
  roomIndex: number;
  tier: LeagueTier;
}

export class LeagueBattleSession extends PvEBattleSession {
  public readonly challengerId: LeagueChallengerId;
  public readonly roomIndex: number;
  public readonly tier: LeagueTier;

  public constructor(context: BattleContext, options: LeagueSessionOptions) {
    super('league', context, { showLeaderDialogue: true });
    this.challengerId = options.challengerId;
    this.roomIndex = options.roomIndex;
    this.tier = options.tier;
  }

  public override async processRewards(won: boolean): Promise<void> {
    await super.processRewards(won);
    const { useLeagueStore } = await import('@/stores/league');
    await useLeagueStore().onLeagueBattleFinished(won);
  }
}
