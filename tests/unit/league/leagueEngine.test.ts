import { describe, expect, it } from 'vite-plus/test';

import { ITEMS_BY_ID } from '@/data/inventory/items';
import { isEnabledPokemonId } from '@/data/system/constants';
import {
  LEAGUE_FIRST_CLEAR_BC,
  LEAGUE_FIRST_CLEAR_MONEY,
  LEAGUE_REMATCH_BC,
  LEAGUE_REMATCH_MONEY,
  LEAGUE_SHOP_ITEM_IDS,
  POKEMON_LEAGUE_CHALLENGERS
} from '@/data/world/pokemonLeague';
import { getLeagueWeekKey, resolveLeagueCompletionRewards } from '@/logic/league/leagueEngine';
import { getRegionalLevelCap } from '@/logic/pokemon/levelCapEngine';

describe('Expansion Plan 02 — Kanto Pokémon League Engine & Data', () => {
  it('uses only enabled species and real items across all 5 challengers and League shop', () => {
    expect(POKEMON_LEAGUE_CHALLENGERS).toHaveLength(5);

    for (const c of POKEMON_LEAGUE_CHALLENGERS) {
      for (const m of [...c.initialTeam, ...c.rematchTeam]) {
        expect(isEnabledPokemonId(m.speciesId)).toBe(true);
        if (m.heldItem) {
          expect(ITEMS_BY_ID[m.heldItem]).toBeDefined();
        }
      }
    }

    for (const itemId of LEAGUE_SHOP_ITEM_IDS) {
      expect(ITEMS_BY_ID[itemId]).toBeDefined();
    }
  });

  it('caps obedience at 75 with 8 Kanto badges and grants 100 as Champion', () => {
    expect(getRegionalLevelCap('kanto', 7)).toBe(70);
    expect(getRegionalLevelCap('kanto', 8)).toBe(75);
    expect(getRegionalLevelCap('kanto', 8, true)).toBe(100);
  });

  it('resolves first clear, weekly rematch, and practice-run rewards accurately', () => {
    const weekA = getLeagueWeekKey(Temporal.Instant.from('2026-12-21T12:00:00Z'));
    const weekB = getLeagueWeekKey(Temporal.Instant.from('2026-12-28T12:00:00Z'));
    expect(weekA).not.toBe(weekB);

    const first = resolveLeagueCompletionRewards({
      isFirstTime: true,
      currentWeekKey: weekA,
      lastRematchRewardWeek: null
    });
    expect(first.money).toBe(LEAGUE_FIRST_CLEAR_MONEY);
    expect(first.battleCoins).toBe(LEAGUE_FIRST_CLEAR_BC);
    expect(first.unlockChampionCosmetic).toBe(true);
    expect(first.unlockLevelCap100).toBe(true);
    expect(first.items).toEqual([
      { id: 'naturepatch', qty: 1 },
      { id: 'abilitypill', qty: 1 }
    ]);

    const practice = resolveLeagueCompletionRewards({
      isFirstTime: false,
      tier: 'rematch',
      currentWeekKey: weekA,
      lastRematchRewardWeek: weekA
    });
    expect(practice.money).toBe(0);
    expect(practice.battleCoins).toBe(40);
    expect(practice.recordHallOfFame).toBe(true);

    const rematch = resolveLeagueCompletionRewards({
      isFirstTime: false,
      currentWeekKey: weekB,
      lastRematchRewardWeek: weekA
    });
    expect(rematch.money).toBe(LEAGUE_REMATCH_MONEY);
    expect(rematch.battleCoins).toBe(LEAGUE_REMATCH_BC);
    expect(rematch.recordHallOfFame).toBe(true);
  });
});
