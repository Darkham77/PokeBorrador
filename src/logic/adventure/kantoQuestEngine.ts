import {
  KANTO_QUESTS,
  type KantoConsumableDrinkId,
  type KantoQuestDefinition
} from '@/data/world/kantoQuests';
import { ADVENTURE_HM_TO_ITEM_ID, HM_ITEM_IDS, type HmItemId } from '@/logic/items/helpers/hmItems';
import {
  ADVENTURE_HM_IDS,
  KANTO_KEY_ITEM_IDS,
  KANTO_QUEST_IDS,
  type AdventureHmId,
  type AdventureNodeId,
  type GauntletId,
  type KantoKeyItemId,
  type KantoProgressState,
  type KantoQuestId,
  type KantoStoryFlagId,
  type StaticEncounterId
} from '@/types/world/adventure';

const PROTECTED_ITEM_IDS: ReadonlySet<string> = new Set([
  ...KANTO_KEY_ITEM_IDS,
  ...ADVENTURE_HM_IDS,
  ...HM_ITEM_IDS,
  'bicycle',
  'fishingrod',
  'fishingrodgood',
  'fishingrodsuper'
]);

function buildQuestIdsByGauntlet(): Readonly<Record<GauntletId, readonly KantoQuestId[]>> {
  const result: Record<GauntletId, KantoQuestId[]> = {
    ss_anne: [],
    celadon_game_corner: [],
    pokemon_tower: [],
    silph_co: [],
    cinnabar_mansion: []
  };
  for (const qid of KANTO_QUEST_IDS) {
    const trigger = KANTO_QUESTS[qid].trigger;
    if (trigger.kind === 'gauntlet') {
      result[trigger.gauntletId].push(qid);
    }
  }
  return Object.freeze(result);
}

function buildQuestIdsByStaticEncounter(): Readonly<
  Record<StaticEncounterId, readonly KantoQuestId[]>
> {
  const result: Record<StaticEncounterId, KantoQuestId[]> = {
    snorlax_r12: [],
    snorlax_r16: []
  };
  for (const qid of KANTO_QUEST_IDS) {
    const trigger = KANTO_QUESTS[qid].trigger;
    if (trigger.kind === 'static_encounter') {
      result[trigger.encounterId].push(qid);
    }
  }
  return Object.freeze(result);
}

/** O(1) lookup from gauntlet completion to linked quest IDs. */
export const QUEST_IDS_BY_GAUNTLET_ID: Readonly<Record<GauntletId, readonly KantoQuestId[]>> =
  buildQuestIdsByGauntlet();

/** O(1) lookup from cleared static encounter to linked quest IDs. */
export const QUEST_IDS_BY_STATIC_ENCOUNTER_ID: Readonly<
  Record<StaticEncounterId, readonly KantoQuestId[]>
> = buildQuestIdsByStaticEncounter();

const BUILDING_QUEST_IDS: readonly KantoQuestId[] = KANTO_QUEST_IDS.filter(
  (qid) => KANTO_QUESTS[qid].trigger.kind === 'building'
);

const GATE_OBSTACLE_QUEST_IDS: readonly KantoQuestId[] = KANTO_QUEST_IDS.filter(
  (qid) => KANTO_QUESTS[qid].trigger.kind === 'gate_obstacle'
);

const AUTOMATIC_MILESTONE_QUEST_IDS: readonly KantoQuestId[] = KANTO_QUEST_IDS.filter(
  (qid) => KANTO_QUESTS[qid].trigger.kind === 'automatic_milestone'
);

export function resolveBuildingQuestCandidates(buildingId: string): readonly KantoQuestId[] {
  const lowerId = buildingId.toLowerCase();
  return BUILDING_QUEST_IDS.filter((qid) => {
    const trigger = KANTO_QUESTS[qid].trigger;
    return (
      trigger.kind === 'building' &&
      trigger.buildingIdMatchers.some((m) => lowerId.includes(m.toLowerCase()))
    );
  });
}

export function resolveGateObstacleQuestMatch(baseEdgeId: string): {
  readonly questId: KantoQuestId;
  readonly allowedNearNodeIds: readonly AdventureNodeId[];
} | null {
  const lowerEdge = baseEdgeId.toLowerCase();
  for (const qid of GATE_OBSTACLE_QUEST_IDS) {
    const trigger = KANTO_QUESTS[qid].trigger;
    if (
      trigger.kind === 'gate_obstacle' &&
      trigger.edgeIdMatches.some((m) => lowerEdge.includes(m.toLowerCase()))
    ) {
      return { questId: qid, allowedNearNodeIds: trigger.allowedNearNodeIds };
    }
  }
  return null;
}

export function getHmInventoryItemsForHms(
  hms: readonly AdventureHmId[]
): ReadonlyArray<{ readonly itemId: HmItemId; readonly qty: 1 }> {
  const items: Array<{ readonly itemId: HmItemId; readonly qty: 1 }> = [];
  for (const hm of hms) {
    const itemId = ADVENTURE_HM_TO_ITEM_ID[hm];
    if (itemId) items.push({ itemId, qty: 1 });
  }
  return items;
}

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

export interface QuestEligibilityResult {
  readonly eligible: boolean;
  readonly usedCashAlternative: boolean;
  readonly reason: string | null;
}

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
    if (quest.alternativePriceMoney !== undefined && ctx.money >= quest.alternativePriceMoney) {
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
      activeQuests: nextActive,
      ...(ctx.progress.completedGauntlets
        ? { completedGauntlets: [...ctx.progress.completedGauntlets] }
        : {}),
      ...(ctx.progress.clearedStaticEncounters
        ? { clearedStaticEncounters: [...ctx.progress.clearedStaticEncounters] }
        : {}),
      ...(ctx.progress.discoveredNodeIds
        ? { discoveredNodeIds: [...ctx.progress.discoveredNodeIds] }
        : {})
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

export interface AutomaticMilestonesOutcome {
  readonly nextProgress: KantoProgressState;
  readonly completedQuestIds: readonly KantoQuestId[];
  readonly grantedHmItemIds: readonly HmItemId[];
}

export function evaluateAutomaticKantoMilestones(
  ctx: QuestEvaluationContext
): AutomaticMilestonesOutcome | null {
  let workingProgress = ctx.progress;
  const completedQuestIds: KantoQuestId[] = [];
  const grantedHmItems = new Set<HmItemId>();

  for (const qid of AUTOMATIC_MILESTONE_QUEST_IDS) {
    const outcome = applyKantoQuestCompletion(qid, { ...ctx, progress: workingProgress });
    if (!outcome) continue;
    workingProgress = outcome.nextProgress;
    completedQuestIds.push(qid);
    for (const entry of getHmInventoryItemsForHms(outcome.grantedHms)) {
      grantedHmItems.add(entry.itemId);
    }
  }

  if (completedQuestIds.length === 0) return null;
  return {
    nextProgress: workingProgress,
    completedQuestIds,
    grantedHmItemIds: [...grantedHmItems]
  };
}
