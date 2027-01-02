/**
 * @file mmo_launch_hardening.test.ts
 * @description Focused regression tests for Fase 1 + Fase 2 MMO launch hardening decisions:
 * dominance bonuses (+30% EXP, +10% Shiny, +1 IV, no +20% money), key item sell protection,
 * Struggle move resolution, action streak 1..7 cycle, Cerulean Cave & S.S. Anne gates,
 * and active daycare rewards / breeding item capability enforcement.
 */

import assert from 'node:assert/strict';

import { describe, it } from 'vite-plus/test';

import { KANTO_QUESTS } from '../../../src/data/world/kantoQuests.ts';
import { resolvePlayerForcedMoveIndex } from '../../../src/logic/battle/helpers/turnMoveValidator.ts';
import { generateMission } from '../../../src/logic/breeding/missionEngine.ts';
import {
  DOMINANCE_BONUS_EXP_MULT,
  DOMINANCE_BONUS_IV_BOOST,
  DOMINANCE_BONUS_SHINY_MULT
} from '../../../src/logic/constants/gameplay.ts';
import { isItemFunctionallyActive } from '../../../src/logic/items/itemCapabilityGuard.ts';
import {
  getInitialProjectedRewards,
  resolveDeploymentRewards
} from '../../../src/logic/player/classDeploymentEngine.ts';
import { makePokemon } from '../../../src/logic/pokemon/pokemonFactory.ts';
import { resolveActionStreak } from '../../../src/logic/quests/dailyQuestsEngine.ts';
import {
  applyEncounterBonuses,
  getBattleRewardModifiers
} from '../../../src/logic/war/bonusEngine.ts';
import {
  calculateDefenseWarCoinsReward,
  getAllowedDefenderSlots
} from '../../../src/logic/war/warDefendersLogic.ts';
import {
  calculateBagSellTotalGain,
  confirmBagSellAction
} from '../../../src/stores/inventory/inventoryActionHelpers.ts';
import { OFFICIAL_KANTO_METADATA } from '../../../test_aventura/data/map/officialKantoMetadata.ts';

describe('MMO Launch Hardening Regressions', () => {
  it('enforces dominance bonuses: +30% EXP, +10% Shiny, +1 IV, and NO +20% money', () => {
    assert.equal(DOMINANCE_BONUS_EXP_MULT, 1.3);
    assert.equal(DOMINANCE_BONUS_SHINY_MULT, 1.1);
    assert.equal(DOMINANCE_BONUS_IV_BOOST, 1);

    const dom = { route1: { winner: 'union' as const, union: 100, poder: 10 } };
    const mods = getBattleRewardModifiers('route1', 'union', dom);
    assert.equal(mods.expMult, 1.3);
    assert.equal(mods.moneyMult, 1);

    const mon = makePokemon('pikachu', 10)!;
    mon.ivs = { hp: 10, atk: 31, def: 0, spa: 15, spd: 20, spe: 30 };
    applyEncounterBonuses(mon, 'route1', 'union', dom);
    assert.deepEqual(mon.ivs, { hp: 11, atk: 31, def: 1, spa: 16, spd: 21, spe: 31 });
  });

  it('computes war defender slots [75, 225, 450] and weekly defense coin cap', () => {
    assert.equal(getAllowedDefenderSlots(0), 0);
    assert.equal(getAllowedDefenderSlots(74), 0);
    assert.equal(getAllowedDefenderSlots(75), 1);
    assert.equal(getAllowedDefenderSlots(225), 2);
    assert.equal(getAllowedDefenderSlots(450), 3);
    assert.equal(calculateDefenseWarCoinsReward(0), 0);
    assert.equal(calculateDefenseWarCoinsReward(4), 40);
    assert.equal(calculateDefenseWarCoinsReward(25), 100);
  });

  it('blocks protected key items from both total gain calculation and deletion', () => {
    const fakeStore = {
      state: {
        money: 100,
        inventory: { fishingrod: 1, potion: 2 }
      },
      scheduleSave: () => {}
    } as unknown as Parameters<typeof confirmBagSellAction>[0];

    const selected = { fishingrod: 1, potion: 1 };
    const expectedPotionGain = calculateBagSellTotalGain({ potion: 1 });
    assert.equal(calculateBagSellTotalGain(selected), expectedPotionGain);

    const gain = confirmBagSellAction(fakeStore, selected);
    assert.equal(gain, expectedPotionGain);
    assert.equal(fakeStore.state.inventory.fishingrod, 1);
    assert.equal(fakeStore.state.inventory.potion, 1);
    assert.equal(fakeStore.state.money, 100 + expectedPotionGain);
  });

  it('cycles action streak strictly from 7 back to 1', () => {
    const next = resolveActionStreak(
      {
        currentStampDay: 1,
        lastStampDate: '2026-12-25',
        totalCyclesCompleted: 0,
        actionStreakDays: 7,
        lastActionDate: '2026-12-25',
        firstCaptureDate: '2026-12-25',
        firstWinDate: null,
        day7BonusClaimedDate: '2026-12-25'
      },
      '2026-12-26'
    );
    assert.equal(next.actionStreakDays, 1);
  });

  it('fixes Cerulean Cave gate to campeon_kanto and S.S. Anne approach to vermilion_port', () => {
    const cave = OFFICIAL_KANTO_METADATA.progressionGates.ceruleanCave;
    assert.ok(
      cave?.conditions.some((c) => c.kind === 'story_flag' && c.flagId === 'campeon_kanto')
    );
    assert.deepEqual(KANTO_QUESTS.vermilion_hm_cut.travelApproachNodeIds, ['vermilion_port']);
  });

  it('keeps daycare berries, destinyknot, and vigor items active and verifies all mission rewards are active', () => {
    assert.equal(isItemFunctionallyActive('bottlecap').active, true);
    assert.equal(isItemFunctionallyActive('goldbottlecap').active, true);
    assert.equal(isItemFunctionallyActive('berrybronze').active, true);
    assert.equal(isItemFunctionallyActive('berrysilver').active, true);
    assert.equal(isItemFunctionallyActive('berrygold').active, true);
    assert.equal(isItemFunctionallyActive('destinyknot').active, true);
    assert.equal(isItemFunctionallyActive('vigorcandy').active, true);
    assert.equal(isItemFunctionallyActive('vigorrestorer').active, true);

    const breeder12 = resolveDeploymentRewards('criador', 'mission_12h', null);
    assert.equal(breeder12.items[0]?.id, 'berrysilver');
    const projected12 = getInitialProjectedRewards('criador', 'mission_12h');
    assert.ok(projected12.rewards && 'berrysilver' in projected12.rewards);

    const trainer12 = getInitialProjectedRewards('entrenador', 'mission_12h');
    assert.ok(trainer12.rewards && 'rarecandy' in trainer12.rewards);

    for (let i = 0; i < 40; i++) {
      const m = generateMission(40, '2026-12-26');
      assert.equal(
        isItemFunctionallyActive(m.reward.id).active,
        true,
        `Inactive reward emitted by daycare mission: ${m.reward.id}`
      );
    }
  });

  it('returns -1 (Struggle) when Showdown requests struggle as the single move', () => {
    const mon = makePokemon('pikachu', 10)!;
    const { finalMoveIndex } = resolvePlayerForcedMoveIndex(mon, 0, [{ id: 'struggle' }]);
    assert.equal(finalMoveIndex, -1);
  });
});
