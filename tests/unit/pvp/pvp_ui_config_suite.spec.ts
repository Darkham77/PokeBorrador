import { describe, expect, it } from 'vite-plus/test';

import { QUICK_SWITCHER_MODALS, resolveQuickSwitcherModal } from '@/logic/modals/metadata';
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
    expect(ranked.showActionButtons).toBe(true);
    expect(casual.allowForfeit).toBe(true);
    expect(casual.showRankedSidebars).toBe(false);
    expect(spectator.allowForfeit).toBe(false);
    expect(spectator.showSpectatorBadge).toBe(true);
    expect(spectator.showActionButtons).toBe(false);
    expect(wild.allowForfeit).toBe(false);
    expect(wild.showSpectatorBadge).toBe(false);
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

describe('Expansion Plan 05 — Ranked Widescreen Sidebars UI Config', () => {
  it('enables showRankedSidebars only for pvp_ranked and pvp_spectator', () => {
    expect(createBattleUiConfig('pvp_ranked').showRankedSidebars).toBe(true);
    expect(createBattleUiConfig('pvp_spectator').showRankedSidebars).toBe(true);
    expect(createBattleUiConfig('wild').showRankedSidebars).toBe(false);
    expect(createBattleUiConfig('trainer').showRankedSidebars).toBe(false);
    expect(createBattleUiConfig('gym').showRankedSidebars).toBe(false);
    expect(createBattleUiConfig('league').showRankedSidebars).toBe(false);
  });
});

describe('Expansion Plan 03 — Global Modal Quick-Switcher Hotkeys', () => {
  it('maps [1]–[3], [5]–[6] to Map, Box, Inventory, Daycare, and Pokedex (excluding physical-only Shop)', () => {
    expect(QUICK_SWITCHER_MODALS).toHaveLength(5);
    expect(resolveQuickSwitcherModal('1')).toBe('Map');
    expect(resolveQuickSwitcherModal('2')).toBe('Box');
    expect(resolveQuickSwitcherModal('3')).toBe('Inventory');
    expect(resolveQuickSwitcherModal('4')).toBeNull();
    expect(resolveQuickSwitcherModal('5')).toBe('Daycare');
    expect(resolveQuickSwitcherModal('6')).toBe('Pokedex');
    expect(resolveQuickSwitcherModal('9')).toBeNull();
  });
});
