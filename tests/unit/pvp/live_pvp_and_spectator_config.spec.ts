import { describe, expect, it } from 'vite-plus/test';

import {
  TEAM_PREVIEW_TIMEOUT_SEC,
  createInitialLivePvPBattleState
} from '@/logic/pvp/livePvPBattleSetupHandler';
import { createBattleUiConfig } from '@/types/battle/battleConfig';

describe('Plan 08 — PvP Live, Forfeit Config, Team Preview & Spectator', () => {
  it('exposes allowForfeit = true only for PvP modes and showSpectatorBadge = true for spectator', () => {
    const ranked = createBattleUiConfig('pvp_ranked');
    const casual = createBattleUiConfig('pvp_casual');
    const spectator = createBattleUiConfig('pvp_spectator');
    const wild = createBattleUiConfig('wild');

    expect(ranked.allowForfeit).toBe(true);
    expect(casual.allowForfeit).toBe(true);
    expect(spectator.allowForfeit).toBe(false);
    expect(spectator.showSpectatorBadge).toBe(true);
    expect(spectator.showActionButtons).toBe(false);
    expect(wild.allowForfeit).toBe(false);
  });

  it('initializes clean PvP battle session with empty enemyTeam and TEAM_PREVIEW_TIMEOUT_SEC = 60', () => {
    expect(TEAM_PREVIEW_TIMEOUT_SEC).toBe(60);
    const state = createInitialLivePvPBattleState();
    expect(state.enemyTeam).toEqual([]);
    expect(state.myTeam).toEqual([]);
    expect(state.active).toBe(false);
    expect(state.opponentName).toBe('Rival');
  });
});
