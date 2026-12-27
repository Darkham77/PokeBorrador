import { describe, expect, it } from 'vite-plus/test';

import {
  applyEventToQuests,
  computeDaysBetweenGMT3,
  computeStreakMoneyGain,
  createDefaultDailyStampState,
  formatDailyQuestDescription,
  generateDailyQuests,
  getQuestTemplate,
  getRerollCost,
  rerollSingleQuest,
  resolveActionStreak,
  resolveNextStampState
} from '@/logic/quests/dailyQuestsEngine';

describe('Expansion Plan 01 — Daily Quests & Stamps Engine', () => {
  it('preserves friendly stamp progress across missed days and cycles after Day 7', () => {
    let state = createDefaultDailyStampState();
    state = resolveNextStampState(state, '2026-12-01');
    expect(state.currentStampDay).toBe(1);

    // Missed 5 days — must NOT reset
    state = resolveNextStampState(state, '2026-12-06');
    expect(state.currentStampDay).toBe(2);

    // Finish cycle through Day 7
    for (let d = 7; d <= 11; d++) {
      const dayStr = String(d).padStart(2, '0');
      state = resolveNextStampState(state, `2026-12-${dayStr}`);
    }
    expect(state.currentStampDay).toBe(0);
    expect(state.totalCyclesCompleted).toBe(1);
  });

  it('increments Action Streak on consecutive GMT-3 days and resets on gaps > 1 day', () => {
    let state = createDefaultDailyStampState();
    state = resolveActionStreak(state, '2026-12-10');
    expect(state.actionStreakDays).toBe(1);

    state = resolveActionStreak(state, '2026-12-11');
    expect(state.actionStreakDays).toBe(2);

    // Same day does not double-increment
    state = resolveActionStreak(state, '2026-12-11');
    expect(state.actionStreakDays).toBe(2);

    // Gap of 2 days resets to 1
    expect(computeDaysBetweenGMT3('2026-12-11', '2026-12-13')).toBe(2);
    state = resolveActionStreak(state, '2026-12-13');
    expect(state.actionStreakDays).toBe(1);
  });

  it('generates exactly 3 deterministic quests (1 per category) and prices rerolls correctly', () => {
    const elig = { badges: 3, hasArchaeologyAccess: true };
    const q1 = generateDailyQuests('u1', '2026-12-21', elig);
    const q2 = generateDailyQuests('u1', '2026-12-21', elig);
    expect(q1).toEqual(q2);
    expect(q1).toHaveLength(3);
    expect(new Set(q1.map((q) => q.category)).size).toBe(3);

    expect(getRerollCost(0)).toBe(0);
    expect(getRerollCost(1)).toBe(1500);
    expect(getRerollCost(2)).toBe(1500);
    expect(getRerollCost(3)).toBeNull();

    const rerolled = rerollSingleQuest(q1, 0, 'u1', '2026-12-21', elig, 1);
    expect(rerolled[0]?.templateId).not.toBe(q1[0]?.templateId);
  });

  it('never rolls play_fishing_2 when player lacks fishing rod access', () => {
    for (let i = 0; i < 40; i++) {
      const generated = generateDailyQuests(`no-rod-${i}`, '2026-12-21', {
        badges: 3,
        hasArchaeologyAccess: false,
        hasFishingRodAccess: false
      });
      expect(generated.some((q) => q.templateId === 'play_fishing_2')).toBe(false);
    }
  });

  it('respects Plan 06 wild battle 0 money rule when applying streak money multiplier', () => {
    expect(computeStreakMoneyGain(0, 7, true)).toBe(0);
    expect(computeStreakMoneyGain(500, 7, true)).toBe(0);
    expect(computeStreakMoneyGain(1000, 7, false)).toBe(2000);
  });

  it('advances quest progress immutably from GameBus-style events', () => {
    const quests = [
      {
        templateId: 'win_battles_3' as const,
        category: 'combat' as const,
        progress: 0,
        target: 3,
        claimed: false
      },
      {
        templateId: 'catch_pokemon_3' as const,
        category: 'capture' as const,
        progress: 0,
        target: 3,
        claimed: false
      }
    ];
    const afterWin = applyEventToQuests(quests, {
      kind: 'BATTLE_ENDED',
      result: 'win',
      opponentType: 'wild'
    });
    expect(afterWin[0]?.progress).toBe(1);
    expect(afterWin[1]?.progress).toBe(0);
  });

  it('formats featured daily quest type in Spanish and omits suffix when absent', () => {
    const typedSlot = {
      templateId: 'catch_typed_2' as const,
      category: 'capture' as const,
      progress: 0,
      target: 2,
      claimed: false,
      targetType: 'water' as const
    };
    const formatted = formatDailyQuestDescription(typedSlot);
    expect(formatted).toContain('(Tipo: Agua)');
    expect(formatted).not.toContain('WATER');

    const plainSlot = {
      templateId: 'catch_pokemon_3' as const,
      category: 'capture' as const,
      progress: 0,
      target: 3,
      claimed: false
    };
    expect(formatDailyQuestDescription(plainSlot)).toBe(getQuestTemplate(plainSlot).description);
  });

  it('advances win_supereffective_3 only when isSuperEffective is true', () => {
    const quests = [
      {
        templateId: 'win_supereffective_3' as const,
        category: 'combat' as const,
        progress: 0,
        target: 3,
        claimed: false
      }
    ];
    const withoutSE = applyEventToQuests(quests, {
      kind: 'BATTLE_ENDED',
      result: 'win',
      opponentType: 'wild',
      isSuperEffective: false
    });
    expect(withoutSE[0]?.progress).toBe(0);

    const withSE = applyEventToQuests(quests, {
      kind: 'BATTLE_ENDED',
      result: 'win',
      opponentType: 'wild',
      isSuperEffective: true
    });
    expect(withSE[0]?.progress).toBe(1);
  });

  it('ignores defeat BATTLE_ENDED, counts ITEM_BOUGHT across currencies, and ignores failed archaeology', () => {
    const quests = [
      {
        templateId: 'win_battles_3' as const,
        category: 'combat' as const,
        progress: 0,
        target: 3,
        claimed: false
      },
      {
        templateId: 'win_supereffective_3' as const,
        category: 'combat' as const,
        progress: 0,
        target: 3,
        claimed: false
      },
      {
        templateId: 'buy_shop_items_3' as const,
        category: 'activity' as const,
        progress: 0,
        target: 3,
        claimed: false
      },
      {
        templateId: 'play_archaeology_1' as const,
        category: 'activity' as const,
        progress: 0,
        target: 1,
        claimed: false
      }
    ];

    const afterLoss = applyEventToQuests(quests, {
      kind: 'BATTLE_ENDED',
      result: 'loss',
      opponentType: 'trainer',
      isSuperEffective: true
    });
    expect(afterLoss[0]?.progress).toBe(0);
    expect(afterLoss[1]?.progress).toBe(0);

    const afterPurchases = applyEventToQuests(
      applyEventToQuests(applyEventToQuests(afterLoss, { kind: 'ITEM_BOUGHT', qty: 1 }), {
        kind: 'ITEM_BOUGHT',
        qty: 1
      }),
      { kind: 'ITEM_BOUGHT', qty: 1 }
    );
    expect(afterPurchases[2]?.progress).toBe(3);

    const afterArchFail = applyEventToQuests(afterPurchases, {
      kind: 'MINIGAME_COMPLETED',
      minigameId: 'archaeology',
      success: false
    });
    expect(afterArchFail[3]?.progress).toBe(0);

    const afterArchWin = applyEventToQuests(afterArchFail, {
      kind: 'MINIGAME_COMPLETED',
      minigameId: 'archaeology',
      success: true
    });
    expect(afterArchWin[3]?.progress).toBe(1);
  });
});
