import { safeParse } from 'valibot';
import { describe, expect, it } from 'vite-plus/test';

import { KANTO_BICYCLE_PRICE } from '@/data/world/kantoQuests';
import {
  applyKantoQuestCompletion,
  canCompleteKantoQuest,
  isProtectedKeyItem
} from '@/logic/adventure/kantoQuestEngine';
import { serializeState } from '@/logic/auth/saveSerializer';
import { kantoProgressSchema } from '@/logic/validation/schemas';
import { EMPTY_KANTO_PROGRESS, type KantoProgressState } from '@/types/world/adventure';

describe('Kanto Tanda 1 Quest Engine & Key Item Protection', () => {
  it('protects key items, HMs, bicycle, and fishing rods from being sold or dropped', () => {
    expect(isProtectedKeyItem('bike_voucher')).toBe(true);
    expect(isProtectedKeyItem('fishing_rod')).toBe(true);
    expect(isProtectedKeyItem('ss_anne_ticket')).toBe(true);
    expect(isProtectedKeyItem('cut')).toBe(true);
    expect(isProtectedKeyItem('surf')).toBe(true);
    expect(isProtectedKeyItem('bicycle')).toBe(true);
    expect(isProtectedKeyItem('fishingrod')).toBe(true);
    expect(isProtectedKeyItem('fishingrodgood')).toBe(true);
    expect(isProtectedKeyItem('fishingrodsuper')).toBe(true);
    expect(isProtectedKeyItem('potion')).toBe(false);
    expect(isProtectedKeyItem('pokeball')).toBe(false);
  });

  it('completes all three permanent fishing rod quests without inventory items and prevents claiming twice', () => {
    const rods = [
      { questId: 'vermilion_old_rod', keyItem: 'fishing_rod' },
      { questId: 'fuchsia_good_rod', keyItem: 'good_rod' },
      { questId: 'route12_super_rod', keyItem: 'super_rod' }
    ] as const;

    for (const rod of rods) {
      const first = applyKantoQuestCompletion(rod.questId, {
        progress: EMPTY_KANTO_PROGRESS,
        badgeCount: 0,
        pokedexCount: 1,
        money: 0
      });
      expect(first).not.toBeNull();
      expect(first!.grantedKeyItems).toContain(rod.keyItem);
      expect(first!.grantedInventoryItems).toEqual([]);

      const second = canCompleteKantoQuest(rod.questId, {
        progress: first!.nextProgress,
        badgeCount: 0,
        pokedexCount: 1,
        money: 0
      });
      expect(second.eligible).toBe(false);
    }
  });

  it('consumes bike_voucher when exchanging for Bicycle at Cerulean Bike Shop', () => {
    const voucherRes = applyKantoQuestCompletion('vermilion_bike_voucher', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(voucherRes!.nextProgress.keyItems).toContain('bike_voucher');

    const bikeRes = applyKantoQuestCompletion('cerulean_bicycle', {
      progress: voucherRes!.nextProgress,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(bikeRes).not.toBeNull();
    expect(bikeRes!.consumedKeyItems).toEqual(['bike_voucher']);
    expect(bikeRes!.nextProgress.keyItems).not.toContain('bike_voucher');
    expect(bikeRes!.nextProgress.hms).toContain('bicycle');
    expect(bikeRes!.nextMoney).toBe(0);
  });

  it('allows buying Bicycle directly for ₽1,000,000 without voucher', () => {
    const denied = canCompleteKantoQuest('cerulean_bicycle', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: KANTO_BICYCLE_PRICE - 1
    });
    expect(denied.eligible).toBe(false);

    const bought = applyKantoQuestCompletion('cerulean_bicycle', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: KANTO_BICYCLE_PRICE
    });
    expect(bought).not.toBeNull();
    expect(bought!.nextMoney).toBe(0);
    expect(bought!.consumedKeyItems).toEqual([]);
    expect(bought!.nextProgress.hms).toContain('bicycle');
  });

  it('grants S.S. Anne ticket from Bill and unlocks HM Cut without consuming the ticket', () => {
    const cutDenied = canCompleteKantoQuest('vermilion_hm_cut', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(cutDenied.eligible).toBe(false);

    const billRes = applyKantoQuestCompletion('cape_ss_anne_ticket', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(billRes!.nextProgress.keyItems).toContain('ss_anne_ticket');

    const cutRes = applyKantoQuestCompletion('vermilion_hm_cut', {
      progress: billRes!.nextProgress,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(cutRes).not.toBeNull();
    expect(cutRes!.grantedHms).toContain('cut');
    expect(cutRes!.consumedKeyItems).toEqual([]);
    expect(cutRes!.nextProgress.keyItems).toContain('ss_anne_ticket');
  });

  it('grants HM Flash on Route 2 only when Pokédex has at least 10 species', () => {
    const denied = canCompleteKantoQuest('route2_hm_flash', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 9,
      money: 0
    });
    expect(denied.eligible).toBe(false);

    const granted = applyKantoQuestCompletion('route2_hm_flash', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 10,
      money: 0
    });
    expect(granted).not.toBeNull();
    expect(granted!.grantedHms).toContain('flash');
  });

  it('consumes 1 owned drink to unlock Saffron City gates', () => {
    const denied = canCompleteKantoQuest('saffron_guard_drink', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0,
      drinkCounts: { freshwater: 0, sodapop: 0, lemonade: 0 }
    });
    expect(denied.eligible).toBe(false);

    const granted = applyKantoQuestCompletion('saffron_guard_drink', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0,
      drinkCounts: { sodapop: 2 }
    });
    expect(granted).not.toBeNull();
    expect(granted!.consumedDrinkId).toBe('sodapop');
    expect(granted!.grantedStoryFlags).toContain('saffron_guard_drink');
  });

  it('chains Silph Scope -> Pokemon Tower (PokéFlute) -> Snorlax awake without consuming PokéFlute', () => {
    const towerDenied = canCompleteKantoQuest('lavender_pokemon_tower', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(towerDenied.eligible).toBe(false);

    const scopeRes = applyKantoQuestCompletion('celadon_silph_scope', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    const towerRes = applyKantoQuestCompletion('lavender_pokemon_tower', {
      progress: scopeRes!.nextProgress,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(towerRes!.grantedStoryFlags).toContain('pokemon_tower_cleared');
    expect(towerRes!.grantedKeyItems).toContain('pokeflute');

    const snorlaxRes = applyKantoQuestCompletion('route12_snorlax', {
      progress: towerRes!.nextProgress,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(snorlaxRes!.grantedStoryFlags).toContain('snorlax_awake');
    expect(snorlaxRes!.consumedKeyItems).toEqual([]);
    expect(snorlaxRes!.nextProgress.keyItems).toContain('pokeflute');
  });

  it('grants HM Fly on Route 16 only when player owns HM Cut', () => {
    const denied = canCompleteKantoQuest('route16_hm_fly', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(denied.eligible).toBe(false);

    const granted = applyKantoQuestCompletion('route16_hm_fly', {
      progress: { ...EMPTY_KANTO_PROGRESS, hms: ['cut'] },
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(granted).not.toBeNull();
    expect(granted!.grantedHms).toContain('fly');
  });

  it('unlocks Surf and Strength only after obtaining Safari Pass', () => {
    const surfDenied = canCompleteKantoQuest('fuchsia_hm_surf', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(surfDenied.eligible).toBe(false);

    const passRes = applyKantoQuestCompletion('fuchsia_safari_pass', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    const surfRes = applyKantoQuestCompletion('fuchsia_hm_surf', {
      progress: passRes!.nextProgress,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    const strengthRes = applyKantoQuestCompletion('fuchsia_hm_strength', {
      progress: surfRes!.nextProgress,
      badgeCount: 0,
      pokedexCount: 1,
      money: 0
    });
    expect(strengthRes!.nextProgress.hms).toContain('surf');
    expect(strengthRes!.nextProgress.hms).toContain('strength');
  });

  it('chains Card Key -> Silph Co cleared, Secret Key, and 8-badge League unlock', () => {
    const silphDenied = canCompleteKantoQuest('saffron_silph_co_cleared', {
      progress: EMPTY_KANTO_PROGRESS,
      badgeCount: 7,
      pokedexCount: 1,
      money: 0
    });
    expect(silphDenied.eligible).toBe(false);

    const silphRes = applyKantoQuestCompletion('saffron_silph_co_cleared', {
      progress: {
        ...EMPTY_KANTO_PROGRESS,
        storyFlags: ['saffron_guard_drink', 'pokemon_tower_cleared']
      },
      badgeCount: 7,
      pokedexCount: 1,
      money: 0
    });
    expect(silphRes!.grantedStoryFlags).toContain('silph_co_cleared');

    const secretKeyRes = applyKantoQuestCompletion('cinnabar_secret_key', {
      progress: silphRes!.nextProgress,
      badgeCount: 7,
      pokedexCount: 1,
      money: 0
    });
    expect(secretKeyRes!.grantedKeyItems).toContain('secret_key');

    const leagueDenied = canCompleteKantoQuest('indigo_league_unlocked', {
      progress: secretKeyRes!.nextProgress,
      badgeCount: 7,
      pokedexCount: 1,
      money: 0
    });
    expect(leagueDenied.eligible).toBe(false);

    const leagueRes = applyKantoQuestCompletion('indigo_league_unlocked', {
      progress: secretKeyRes!.nextProgress,
      badgeCount: 8,
      pokedexCount: 1,
      money: 0
    });
    expect(leagueRes!.grantedStoryFlags).toContain('league_unlocked');
  });

  it('validates and preserves kantoProgress in save serialization', () => {
    const sample: KantoProgressState = {
      hms: ['cut'],
      keyItems: ['ss_anne_ticket'],
      storyFlags: ['saffron_guard_drink'],
      completedQuests: ['cape_ss_anne_ticket', 'vermilion_hm_cut'],
      activeQuests: []
    };

    const parsed = safeParse(kantoProgressSchema, sample);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.output).toEqual(sample);
    }

    const serialized = serializeState({
      trainer: 'Ash',
      badges: 2,
      balls: 5,
      money: 5000,
      battleCoins: 0,
      eggs: [],
      trainerLevel: 1,
      trainerExp: 0,
      trainerExpNeeded: 100,
      trainerChance: 1,
      inventory: {},
      map: { currentMap: 'pallet_town', region: 'kanto', lastNavigateAt: 0 },
      kantoProgress: sample,
      team: [],
      box: [],
      pokedex: [],
      seenPokedex: [],
      defeatedGyms: [],
      gymProgress: {},
      lastGymWins: {},
      lastGymAttempts: {},
      starterChosen: true,
      lastRankedSeason: null,
      nick_style: null,
      avatar_style: null,
      stats: {},
      eloRating: 1000,
      pvpStats: { wins: 0, losses: 0, draws: 0 },
      rankedMaxElo: 1000,
      passiveTeamUids: [],
      passiveTeamActive: false,
      rankedRewardsClaimed: [],
      activeBattle: null,
      daycare_missions: [],
      daycare_mission_refreshes: 0,
      safariTicketSecs: 0,
      ceruleanTicketSecs: 0,
      articunoTicketSecs: 0,
      mewtwoTicketSecs: 0,
      repelSecs: 0,
      equippedLandMount: 'walk',
      equippedFishingRod: null,
      pickaxeSecs: 0,
      pickaxeType: null,
      brushSecs: 0,
      brushType: null,
      shinyBoostSecs: 0,
      amuletCoinSecs: 0,
      luckyEggSecs: 0,
      ivScannerSecs: 0,
      incenseType: null,
      incenseSecs: 0,
      daycare_berry_egg_time: 0,
      boxCount: 0,
      chats: {},
      playerClass: null,
      classLevel: 1,
      classXP: 0,
      classData: {
        captureStreak: 0,
        longestStreak: 0,
        reputation: 0,
        blackMarketSales: 0,
        criminality: 0,
        blackMarketDaily: { date: '2026-12-22', items: [], purchased: [] }
      },
      faction: null,
      warCoins: 0,
      warCoinsSpent: 0,
      warDailyCap: {},
      warDailyCoins: {},
      warMyPtsLocal: {},
      notificationHistory: [],
      marketSoldSeenIds: [],
      claimQueue: [],
      pvpTeam: [],
      pvpTeam6: [],
      warTeam: [],
      warSlots: 6
    } as never);

    expect(serialized.kantoProgress).toEqual(sample);
  });
});
