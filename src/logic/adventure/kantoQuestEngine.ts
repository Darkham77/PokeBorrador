import {
  KANTO_QUESTS,
  type KantoConsumableDrinkId,
  type KantoQuestDefinition
} from '@/data/world/kantoQuests';
import {
  ADVENTURE_HM_IDS,
  KANTO_KEY_ITEM_IDS,
  type AdventureHmId,
  type KantoKeyItemId,
  type KantoProgressState,
  type KantoQuestId,
  type KantoStoryFlagId
} from '@/types/world/adventure';

const PROTECTED_ITEM_IDS: ReadonlySet<string> = new Set([
  ...KANTO_KEY_ITEM_IDS,
  ...ADVENTURE_HM_IDS,
  'bicycle',
  'fishingrod',
  'fishingrodgood',
  'fishingrodsuper'
]);

/**
 * Key items, HMs, bicycles, and fishing rods can NEVER be sold, dropped, or lost.
 * They only leave player possession when explicitly consumed by a quest definition.
 */
export function isProtectedKeyItem(itemId: string): boolean {
  return PROTECTED_ITEM_IDS.has(itemId);
}

export interface QuestEvaluationContext {
  readonly progress: KantoProgressState;
  readonly badgeCount: number;
  readonly pokedexCount: number;
  readonly money: number;
  readonly drinkCounts?: Readonly<Partial<Record<KantoConsumableDrinkId, number>>>;
}

export type QuestEligibilityResult =
  | { readonly eligible: true; readonly usedCashAlternative: boolean; readonly reason: null }
  | { readonly eligible: false; readonly usedCashAlternative: false; readonly reason: string };

export function canCompleteKantoQuest(
  questId: KantoQuestId,
  ctx: QuestEvaluationContext
): QuestEligibilityResult {
  const quest: KantoQuestDefinition = KANTO_QUESTS[questId];
  const progress = ctx.progress;

  if (progress.completedQuests.includes(questId)) {
    return {
      eligible: false,
      usedCashAlternative: false,
      reason: 'Esta misión ya fue completada.'
    };
  }

  if (quest.requiredMinBadges !== undefined && ctx.badgeCount < quest.requiredMinBadges) {
    return { eligible: false, usedCashAlternative: false, reason: quest.missingHint };
  }

  if (quest.requiredMinPokedex !== undefined && ctx.pokedexCount < quest.requiredMinPokedex) {
    return { eligible: false, usedCashAlternative: false, reason: quest.missingHint };
  }

  const ownedHms = new Set(progress.hms);
  for (const hm of quest.requiredHms ?? []) {
    if (!ownedHms.has(hm)) {
      return { eligible: false, usedCashAlternative: false, reason: quest.missingHint };
    }
  }

  const ownedFlags = new Set(progress.storyFlags);
  for (const flag of quest.requiredStoryFlags ?? []) {
    if (!ownedFlags.has(flag)) {
      return { eligible: false, usedCashAlternative: false, reason: quest.missingHint };
    }
  }

  const ownedKeyItems = new Set(progress.keyItems);
  const missingKeyItem = (quest.requiredKeyItems ?? []).some((id) => !ownedKeyItems.has(id));
  if (missingKeyItem) {
    if (
      quest.alternativePriceMoney !== undefined &&
      ctx.money >= quest.alternativePriceMoney
    ) {
      return { eligible: true, usedCashAlternative: true, reason: null };
    }
    return { eligible: false, usedCashAlternative: false, reason: quest.missingHint };
  }

  if (quest.requiredAnyConsumableDrink && quest.requiredAnyConsumableDrink.length > 0) {
    const hasDrink = quest.requiredAnyConsumableDrink.some(
      (id) => (ctx.drinkCounts?.[id] ?? 0) > 0
    );
    if (!hasDrink) {
      return { eligible: false, usedCashAlternative: false, reason: quest.missingHint };
    }
  }

  return { eligible: true, usedCashAlternative: false, reason: null };
}

export interface QuestCompletionOutcome {
  readonly nextProgress: KantoProgressState;
  readonly nextMoney: number;
  readonly consumedKeyItems: readonly KantoKeyItemId[];
  readonly consumedDrinkId: KantoConsumableDrinkId | null;
  readonly grantedHms: readonly AdventureHmId[];
  readonly grantedKeyItems: readonly KantoKeyItemId[];
  readonly grantedStoryFlags: readonly KantoStoryFlagId[];
  readonly grantedInventoryItems: ReadonlyArray<{
    readonly itemId: 'bicycle' | 'fishingrod';
    readonly qty: number;
  }>;
}

export function applyKantoQuestCompletion(
  questId: KantoQuestId,
  ctx: QuestEvaluationContext
): QuestCompletionOutcome | null {
  const check = canCompleteKantoQuest(questId, ctx);
  if (!check.eligible) return null;

  const quest = KANTO_QUESTS[questId];
  const nextHms = new Set<AdventureHmId>(ctx.progress.hms);
  const nextKeyItems = new Set<KantoKeyItemId>(ctx.progress.keyItems);
  const nextFlags = new Set<KantoStoryFlagId>(ctx.progress.storyFlags);
  const consumed: KantoKeyItemId[] = [];
  let consumedDrinkId: KantoConsumableDrinkId | null = null;
  let nextMoney = ctx.money;

  if (check.usedCashAlternative && quest.alternativePriceMoney !== undefined) {
    nextMoney -= quest.alternativePriceMoney;
  } else {
    for (const itemId of quest.consumedKeyItems ?? []) {
      if (nextKeyItems.delete(itemId)) {
        consumed.push(itemId);
      }
    }
  }

  if (quest.requiredAnyConsumableDrink) {
    for (const drinkId of quest.requiredAnyConsumableDrink) {
      if ((ctx.drinkCounts?.[drinkId] ?? 0) > 0) {
        consumedDrinkId = drinkId;
        break;
      }
    }
  }

  for (const hm of quest.reward.hms ?? []) nextHms.add(hm);
  for (const ki of quest.reward.keyItems ?? []) nextKeyItems.add(ki);
  for (const fl of quest.reward.storyFlags ?? []) nextFlags.add(fl);

  const nextCompleted = [...ctx.progress.completedQuests, questId];
  const nextActive = ctx.progress.activeQuests.filter((id) => id !== questId);

  return {
    nextProgress: {
      hms: [...nextHms],
      keyItems: [...nextKeyItems],
      storyFlags: [...nextFlags],
      completedQuests: nextCompleted,
      activeQuests: nextActive
    },
    nextMoney,
    consumedKeyItems: consumed,
    consumedDrinkId,
    grantedHms: quest.reward.hms ?? [],
    grantedKeyItems: quest.reward.keyItems ?? [],
    grantedStoryFlags: quest.reward.storyFlags ?? [],
    grantedInventoryItems: quest.reward.inventoryItems ?? []
  };
}
