import { describe, expect, it } from 'vite-plus/test';

import { createBattleUiConfig } from '@/types/battle/battleConfig';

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
