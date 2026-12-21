import assert from 'node:assert/strict';

import { describe, it } from 'vite-plus/test';

import {
  MAX_WEEKLY_DEFENSE_WAR_COINS,
  WAR_COINS_PER_DEFENSE_WIN,
  WAR_DEFENDER_SLOT_THRESHOLDS,
  calculateDefenseWarCoinsReward,
  getAllowedDefenderSlots
} from '@/logic/war/warDefendersLogic';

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
