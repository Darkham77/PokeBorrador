/**
 * tests/node/economy/economy_balance_shield.test.ts
 *
 * Permanent Economy Shield suite guarding Poké Vicio's 3-currency law:
 * - No-shop exclusive items (vigorcandy, vigorrestorer, bottlecap, goldbottlecap, daycare berries)
 * - War Shop exclusivity for breeding gear (everstone, 6 Power items, destinyknot)
 * - Battle Coins Shop ordering (ppmax outside normal shop & strictly pricier than ppup)
 * - Zero wild money rule (0 ₽ from wild encounters)
 * - Balanced NPC vs PvP Battle Coins earning rates
 * - Hard War Coin caps (daily, weekly defense, milestones, faction victory)
 * - Hyper Training non-inheritability (applyBottleCap never mutates natural pokemon.ivs)
 * - Daycare mission ultra-rare destinyknot gate (trainerLevel >= 25)
 * - Day 7 choice balance (goldbottlecap stays event/tournament exclusive)
 * - Dual PostgreSQL + SQLite parity for war_shop_catalog and daily_chest_pool
 */

import fs from 'node:fs';
import path from 'node:path';
import { Database } from 'node:sqlite';

import { describe, expect, it } from 'vite-plus/test';

import { ITEMS_BY_ID, type ItemId } from '@/data/inventory/items';
import { calculateMoneyGain } from '@/logic/battle/battleRewards';
import { BATTLE_COINS_PER_LEVEL_FACTOR } from '@/logic/battle/rewards/classRewardsHandler';
import { DAYCARE_BERRY_IDS, POWER_ITEM_IDS } from '@/logic/breeding/breedingData';
import {
  DESTINY_KNOT_MISSION_DROP_CHANCE,
  generateMissionReward
} from '@/logic/breeding/missionEngine';
import { applyBottleCap } from '@/logic/pokemon/hyperTrainingMath';
import { PVP_LOSS_BATTLE_COINS, PVP_WIN_BATTLE_COINS } from '@/logic/pvp/pvpRewardConstants';
import { MAX_WEEKLY_DEFENSE_WAR_COINS } from '@/logic/war/warDefendersLogic';
import {
  DAILY_COIN_CAP,
  FACTION_VICTORY_BONUS_COINS,
  WEEKLY_REWARD_MILESTONES
} from '@/logic/war/warEngine';
import {
  DAILY_CHEST_BREEDING_POOL,
  DAY7_CHOICE_ITEM_IDS,
  isValidDay7Choice
} from '@/types/quests/dailyQuests';

import { describeWithDatabase } from '../../dbTestHelper.ts';
import { createMockPokemon } from '../../helpers/mockPokemon.ts';

const NO_SHOP_EXCLUSIVE_ITEMS: readonly ItemId[] = [
  'vigorcandy',
  'vigorrestorer',
  'bottlecap',
  'goldbottlecap',
  ...DAYCARE_BERRY_IDS
];

const WAR_SHOP_BREEDING_ITEMS: readonly ItemId[] = ['everstone', 'destinyknot', ...POWER_ITEM_IDS];

const FORBIDDEN_DAILY_CHEST_ITEMS: ReadonlySet<string> = new Set([
  'vigorrestorer',
  'bottlecap',
  'goldbottlecap',
  'destinyknot',
  'ppmax'
]);

describe('Economy Shield — Static & Mathematical Invariants', () => {
  it('keeps vigor items, bottle caps, and daycare berries out of all shops', () => {
    for (const itemId of NO_SHOP_EXCLUSIVE_ITEMS) {
      const item = ITEMS_BY_ID[itemId];
      expect(item.showInNormalShop, `${itemId} must NOT be in Normal Shop`).toBe(false);
      expect(item.showInBCShop, `${itemId} must NOT be in BC Shop`).toBe(false);
      expect(item.showInWarShop, `${itemId} must NOT be in War Shop`).toBe(false);
    }
  });

  it('keeps breeding gear exclusive to War Shop (hardest capped currency)', () => {
    for (const itemId of WAR_SHOP_BREEDING_ITEMS) {
      const item = ITEMS_BY_ID[itemId];
      expect(item.showInWarShop, `${itemId} MUST be in War Shop`).toBe(true);
      expect(item.showInNormalShop, `${itemId} must NOT leak to Normal Shop`).toBe(false);
      expect(item.showInBCShop, `${itemId} must NOT leak to BC Shop`).toBe(false);
      expect(item.warPrice ?? 0, `${itemId} must define a positive warPrice`).toBeGreaterThan(0);
    }
    expect(ITEMS_BY_ID.destinyknot.warPrice).toBe(250);
  });

  it('keeps ppmax out of Normal Shop and strictly pricier than ppup in BC Shop', () => {
    const ppUp = ITEMS_BY_ID.ppup;
    const ppMax = ITEMS_BY_ID.ppmax;

    expect(ppUp.showInNormalShop).toBe(false);
    expect(ppUp.showInBCShop).toBe(true);
    expect(ppMax.showInNormalShop).toBe(false);
    expect(ppMax.showInBCShop).toBe(true);
    expect(ppMax.bcPrice ?? 0).toBeGreaterThan(ppUp.bcPrice ?? 0);
  });

  it('guarantees wild encounters never grant money (0 ₽)', () => {
    const wildLv50 = createMockPokemon({ level: 50 });
    expect(
      calculateMoneyGain(wildLv50, {
        isTrainer: false,
        isGym: false,
        bcMult: 2,
        totalMoneyMult: 4
      })
    ).toBe(0);
  });

  it('enforces healthy NPC vs PvP Battle Coins earning rates', () => {
    expect(BATTLE_COINS_PER_LEVEL_FACTOR).toBeLessThanOrEqual(0.5);
    expect(PVP_WIN_BATTLE_COINS).toBeGreaterThanOrEqual(50);
    expect(PVP_WIN_BATTLE_COINS).toBeGreaterThan(PVP_LOSS_BATTLE_COINS);
  });

  it('enforces War Coin caps so the War Shop retains maximum prestige', () => {
    expect(DAILY_COIN_CAP).toBeLessThanOrEqual(50);
    expect(MAX_WEEKLY_DEFENSE_WAR_COINS).toBeLessThanOrEqual(100);
    expect(FACTION_VICTORY_BONUS_COINS).toBeLessThanOrEqual(50);
    const maxMilestoneCoins = Math.max(...WEEKLY_REWARD_MILESTONES.map((m) => m.coins));
    expect(maxMilestoneCoins).toBeLessThanOrEqual(150);
  });

  it('keeps Hyper Training bottle caps non-inheritable (natural IVs stay untouched)', () => {
    const pokemon = createMockPokemon({
      ivs: { hp: 20, atk: 20, def: 20, spa: 20, spd: 20, spe: 20 }
    });
    const silver = applyBottleCap(pokemon, 'atk', 'bottlecap');
    const gold = applyBottleCap(pokemon, 'spe', 'goldbottlecap');

    expect(silver.appliedBonus).toBe(1);
    expect(gold.appliedBonus).toBe(3);
    expect(pokemon.ivs.atk).toBe(20);
    expect(pokemon.ivs.spe).toBe(20);
    expect(pokemon.hyperTrainedIvs?.atk).toBe(1);
    expect(pokemon.hyperTrainedIvs?.spe).toBe(3);
  });

  it('gates ultra-rare destinyknot daycare mission drop strictly to trainerLevel >= 25', () => {
    expect(DESTINY_KNOT_MISSION_DROP_CHANCE).toBe(0.05);
    const lowLevelReward = generateMissionReward(24, () => 0.0);
    expect(lowLevelReward.id).not.toBe('destinyknot');

    const highLevelReward = generateMissionReward(25, () => 0.01);
    expect(highLevelReward.id).toBe('destinyknot');
  });

  it('keeps goldbottlecap out of free Day 7 login choices while allowing bottlecap and vigorcandy', () => {
    expect(isValidDay7Choice('naturepatch')).toBe(true);
    expect(isValidDay7Choice('abilitypill')).toBe(true);
    expect(isValidDay7Choice('vigorcandy')).toBe(true);
    expect(isValidDay7Choice('bottlecap')).toBe(true);
    expect(isValidDay7Choice('goldbottlecap')).toBe(false);
    expect(DAY7_CHOICE_ITEM_IDS).not.toContain('goldbottlecap');
  });
});

describeWithDatabase('Economy Shield — Dual DB Catalog Parity', (engine, getDb) => {
  it('syncs war_shop_catalog with items.json and protects daily_chest_pool', async () => {
    let warRows: Array<{ item_id: string; war_price: number }>;
    let chestRows: Array<{ item_id: string }>;

    if (engine === 'postgres') {
      const db = getDb();
      // Read seeded catalog tables directly from public schema (isolated test schema clones structure only)
      warRows = await db.query<{ item_id: string; war_price: number }>(
        'SELECT item_id, war_price FROM public.war_shop_catalog ORDER BY item_id'
      );
      chestRows = await db.query<{ item_id: string }>(
        'SELECT item_id FROM public.daily_chest_pool'
      );
    } else {
      using sqliteDb = new Database(':memory:');
      sqliteDb.exec(
        'CREATE TABLE IF NOT EXISTS system_config (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT);'
      );
      const baseMig = fs.readFileSync(
        path.resolve('database/migrations/20261226150000_mmo_derived_catalogs.sqlite.sql'),
        'utf8'
      );
      const econMig = fs.readFileSync(
        path.resolve(
          'database/migrations/20261227140000_economy_balance_and_day7_choices.sqlite.sql'
        ),
        'utf8'
      );
      sqliteDb.exec(baseMig);
      sqliteDb.exec(econMig);
      warRows = sqliteDb
        .prepare('SELECT item_id, war_price FROM war_shop_catalog ORDER BY item_id')
        .all() as Array<{ item_id: string; war_price: number }>;
      chestRows = sqliteDb.prepare('SELECT item_id FROM daily_chest_pool').all() as Array<{
        item_id: string;
      }>;
    }

    const warMap = new Map(warRows.map((r) => [r.item_id, Number(r.war_price)]));
    for (const itemId of WAR_SHOP_BREEDING_ITEMS) {
      expect(warMap.get(itemId), `${engine} war_shop_catalog missing or mismatched ${itemId}`).toBe(
        ITEMS_BY_ID[itemId].warPrice
      );
    }
    for (const forbidden of NO_SHOP_EXCLUSIVE_ITEMS) {
      expect(warMap.has(forbidden), `${engine} war_shop_catalog must exclude ${forbidden}`).toBe(
        false
      );
    }

    expect(chestRows.length).toBeGreaterThanOrEqual(DAILY_CHEST_BREEDING_POOL.length);
    for (const row of chestRows) {
      expect(
        FORBIDDEN_DAILY_CHEST_ITEMS.has(row.item_id),
        `${engine} daily_chest_pool must exclude ${row.item_id}`
      ).toBe(false);
    }
  });
});
