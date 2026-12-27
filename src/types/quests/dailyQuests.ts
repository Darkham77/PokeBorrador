import * as v from 'valibot';

import type { PokemonType } from '@/data/battle/types';
import { isItemId, type ItemId } from '@/data/inventory/items';

export const DAILY_QUEST_CATEGORIES = ['combat', 'capture', 'activity'] as const;
export type DailyQuestCategory = (typeof DAILY_QUEST_CATEGORIES)[number];

const DAILY_QUEST_TEMPLATE_IDS = [
  'win_battles_3',
  'win_supereffective_3',
  'win_trainer_1',
  'catch_pokemon_3',
  'catch_typed_2',
  'hatch_egg_1',
  'play_fishing_2',
  'play_archaeology_1',
  'buy_shop_items_3'
] as const;
export type DailyQuestTemplateId = (typeof DAILY_QUEST_TEMPLATE_IDS)[number];

const DAILY_STAMP_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type DailyStampDay = (typeof DAILY_STAMP_DAYS)[number];

export const DAY7_CHOICE_ITEM_IDS = [
  'naturepatch',
  'abilitypill',
  'vigorcandy',
  'bottlecap'
] as const satisfies readonly ItemId[];
export type Day7ChoiceItemId = (typeof DAY7_CHOICE_ITEM_IDS)[number];

export const DAILY_CHEST_BREEDING_POOL = [
  'everstone',
  'powerweight',
  'powerbracer',
  'powerbelt',
  'powerlens',
  'powerband',
  'poweranklet'
] as const satisfies readonly ItemId[];
export type DailyChestBreedingItemId = (typeof DAILY_CHEST_BREEDING_POOL)[number];

export interface DailyLoginReward {
  readonly day: DailyStampDay;
  readonly money: number;
  readonly battleCoins: number;
  readonly itemId: ItemId | null;
  readonly itemQty: number;
  readonly isPlayerChoice?: boolean;
  readonly choiceOptions?: readonly Day7ChoiceItemId[];
  readonly note: string;
}

export interface ActionStreakEntry {
  readonly day: DailyStampDay;
  readonly expMult: number;
  readonly moneyMult: number;
  readonly bonusItemId?: ItemId;
  readonly bonusItemQty?: number;
}

export interface DailyQuestTemplate {
  readonly id: DailyQuestTemplateId;
  readonly category: DailyQuestCategory;
  readonly label: string;
  readonly description: string;
  readonly target: number;
  readonly money: number;
  readonly battleCoins: number;
  readonly requiresMinBadges?: number;
  readonly requiresArchaeology?: boolean;
  readonly requiresFishingRod?: boolean;
  readonly usesTargetType?: boolean;
}

export interface DailyQuestSlot {
  readonly templateId: DailyQuestTemplateId;
  readonly category: DailyQuestCategory;
  readonly targetType?: PokemonType;
  readonly progress: number;
  readonly target: number;
  readonly claimed: boolean;
}

export interface DailyStampState {
  readonly currentStampDay: number;
  readonly lastStampDate: string | null;
  readonly totalCyclesCompleted: number;
  readonly actionStreakDays: number;
  readonly lastActionDate: string | null;
  readonly firstCaptureDate: string | null;
  readonly firstWinDate: string | null;
  readonly day7BonusClaimedDate: string | null;
}

export interface DailyQuestEligibility {
  readonly badges: number;
  readonly hasArchaeologyAccess: boolean;
  readonly hasFishingRodAccess?: boolean;
}

export interface DailyRewardPayload {
  readonly money: number;
  readonly battleCoins: number;
  readonly itemId?: ItemId;
  readonly itemQty?: number;
}

const DailyQuestSlotSchema = v.object({
  templateId: v.picklist(DAILY_QUEST_TEMPLATE_IDS),
  category: v.picklist(DAILY_QUEST_CATEGORIES),
  targetType: v.optional(v.string()),
  progress: v.pipe(v.number(), v.integer(), v.minValue(0)),
  target: v.pipe(v.number(), v.integer(), v.minValue(1)),
  claimed: v.boolean()
});

export const DailyQuestsArraySchema = v.array(DailyQuestSlotSchema);

const DAY7_CHOICE_ITEM_ID_SET: ReadonlySet<string> = new Set(DAY7_CHOICE_ITEM_IDS);

export function isValidDay7Choice(value: string): value is Day7ChoiceItemId {
  return DAY7_CHOICE_ITEM_ID_SET.has(value) && isItemId(value);
}
