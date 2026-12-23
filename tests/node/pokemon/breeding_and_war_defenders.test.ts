import assert from 'node:assert/strict';

import { describe, it } from 'vite-plus/test';

import { ENABLED_POKEMON_IDS } from '@/data/system/constants';
import { BREEDING_CONSTANTS, EGG_GROUPS } from '@/logic/breeding/breedingData';
import { getEggSpecies } from '@/logic/breeding/breedingEngine';
import { NPC_BABY_POKEMON_POOL } from '@/logic/constants/gameplay';
import {
  MAX_WEEKLY_DEFENSE_WAR_COINS,
  WAR_COINS_PER_DEFENSE_WIN,
  WAR_DEFENDER_SLOT_THRESHOLDS,
  calculateDefenseWarCoinsReward,
  getAllowedDefenderSlots
} from '@/logic/war/warDefendersLogic';

describe('Plan 04 — Breeding Integrity, Egg Groups & Masuda', () => {
  it('covers 100% of ENABLED_POKEMON_IDS in EGG_GROUPS and drops basculinwhitestriped', () => {
    const missing = ENABLED_POKEMON_IDS.filter(
      (id) => !EGG_GROUPS[id] || EGG_GROUPS[id].length === 0
    );
    assert.equal(
      missing.length,
      0,
      `Missing ${missing.length} enabled species in EGG_GROUPS: ${missing.join(', ')}`
    );
    assert.equal(
      Object.hasOwn(EGG_GROUPS, 'basculinwhitestriped'),
      false,
      'basculinwhitestriped should be removed from EGG_GROUPS'
    );
  });

  it('produces direct enabled eggs for chansey, mrmime, and snorlax while Gen 4 babies are disabled', () => {
    assert.equal(getEggSpecies('chansey'), 'chansey');
    assert.equal(getEggSpecies('mrmime'), 'mrmime');
    assert.equal(getEggSpecies('snorlax'), 'snorlax');
  });

  it('uses MASUDA_MULTIPLIER = 1.5 and removes dead war point constants', () => {
    assert.equal(BREEDING_CONSTANTS.MASUDA_MULTIPLIER, 1.5);
    assert.equal(Object.hasOwn(BREEDING_CONSTANTS, 'EGG_WAR_PTS_CHANCE'), false);
    assert.equal(Object.hasOwn(BREEDING_CONSTANTS, 'EGG_WAR_PTS_AMOUNT'), false);
  });

  it('includes eevee in NPC_BABY_POKEMON_POOL', () => {
    assert.ok(NPC_BABY_POKEMON_POOL.includes('eevee'));
  });
});

describe('Plan 05 — War Defenders Slots & Weekly Defense War Coins', () => {
  it('uses canonical slot thresholds [75, 225, 450]', () => {
    assert.deepEqual(WAR_DEFENDER_SLOT_THRESHOLDS, [75, 225, 450]);
    assert.equal(WAR_COINS_PER_DEFENSE_WIN, 10);
    assert.equal(MAX_WEEKLY_DEFENSE_WAR_COINS, 100);
  });

  it('scales allowed defender slots strictly by weekly route contribution', () => {
    assert.equal(getAllowedDefenderSlots(0), 0);
    assert.equal(getAllowedDefenderSlots(74), 0);
    assert.equal(getAllowedDefenderSlots(75), 1);
    assert.equal(getAllowedDefenderSlots(224), 1);
    assert.equal(getAllowedDefenderSlots(225), 2);
    assert.equal(getAllowedDefenderSlots(449), 2);
    assert.equal(getAllowedDefenderSlots(450), 3);
    assert.equal(getAllowedDefenderSlots(9999), 3);
  });

  it('rewards +10 War Coins per defensive win capped at 100 War Coins per week', () => {
    assert.equal(calculateDefenseWarCoinsReward(0), 0);
    assert.equal(calculateDefenseWarCoinsReward(3), 30);
    assert.equal(calculateDefenseWarCoinsReward(10), 100);
    assert.equal(calculateDefenseWarCoinsReward(25), 100);
  });
});
