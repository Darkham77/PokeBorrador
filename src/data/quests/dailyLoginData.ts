import type { PokemonType } from '@/data/battle/types';
import {
  DAY7_CHOICE_ITEM_IDS,
  type ActionStreakEntry,
  type DailyLoginReward,
  type DailyQuestTemplate,
  type DailyQuestTemplateId
} from '@/types/quests/dailyQuests';

export const MAX_DAILY_REROLLS = 3;
export const FREE_REROLLS_PER_DAY = 1;
export const PAID_REROLL_COST_MONEY = 1500;

export const DAILY_CHEST_REWARD_MONEY = 2500;
export const DAILY_CHEST_REWARD_BC = 50;
export const DAILY_CHEST_RARE_VIGORCANDY_CHANCE = 0.1;

export const DAILY_STAMP_CYCLE_LENGTH = 7;

export const KANTO_ABUNDANT_CATCH_TYPES = [
  'water',
  'normal',
  'grass',
  'poison',
  'bug',
  'flying',
  'rock'
] as const satisfies readonly PokemonType[];

export const DAILY_LOGIN_REWARDS: readonly DailyLoginReward[] = [
  {
    day: 1,
    money: 1500,
    battleCoins: 0,
    itemId: 'pokeball',
    itemQty: 5,
    note: 'Colchón inicial para compras y capturas'
  },
  {
    day: 2,
    money: 1500,
    battleCoins: 0,
    itemId: 'superpotion',
    itemQty: 3,
    note: 'Sostenimiento temprano en rutas'
  },
  {
    day: 3,
    money: 2000,
    battleCoins: 10,
    itemId: 'greatball',
    itemQty: 3,
    note: 'Escala de captura'
  },
  {
    day: 4,
    money: 2000,
    battleCoins: 15,
    itemId: 'sitrusberry',
    itemQty: 2,
    note: 'Baya útil en combate y curación'
  },
  {
    day: 5,
    money: 2500,
    battleCoins: 20,
    itemId: 'ultraball',
    itemQty: 2,
    note: 'Captura avanzada'
  },
  {
    day: 6,
    money: 3000,
    battleCoins: 25,
    itemId: 'rarecandy',
    itemQty: 1,
    note: 'Empuje de nivel respetando el Level Cap'
  },
  {
    day: 7,
    money: 5000,
    battleCoins: 50,
    itemId: null,
    itemQty: 1,
    isPlayerChoice: true,
    choiceOptions: DAY7_CHOICE_ITEM_IDS,
    note: 'Elección: Parche de Naturaleza, Píldora de Habilidad, Caramelo de Vigor o Chapa Plateada'
  }
] as const;

export const ACTION_STREAK_TABLE: readonly ActionStreakEntry[] = [
  { day: 1, expMult: 1.2, moneyMult: 1.1 },
  { day: 2, expMult: 1.4, moneyMult: 1.2 },
  { day: 3, expMult: 1.6, moneyMult: 1.3 },
  { day: 4, expMult: 1.8, moneyMult: 1.4 },
  { day: 5, expMult: 2.1, moneyMult: 1.5 },
  { day: 6, expMult: 2.5, moneyMult: 1.75 },
  { day: 7, expMult: 3.0, moneyMult: 2.0, bonusItemId: 'rarecandy', bonusItemQty: 1 }
] as const;

export const DAILY_QUEST_POOL: readonly DailyQuestTemplate[] = [
  {
    id: 'win_battles_3',
    category: 'combat',
    label: 'Racha de Combate',
    description: 'Ganá 3 combates en cualquier modo (PvE o PvP).',
    target: 3,
    money: 1000,
    battleCoins: 10
  },
  {
    id: 'win_supereffective_3',
    category: 'combat',
    label: 'Golpe Preciso',
    description: 'Ganá 3 combates conectando al menos 1 ataque súper efectivo.',
    target: 3,
    money: 1200,
    battleCoins: 15
  },
  {
    id: 'win_trainer_1',
    category: 'combat',
    label: 'Desafío de Entrenador',
    description: 'Vencé a 1 Entrenador NPC, Líder, Liga, PvP o Defensor.',
    target: 1,
    money: 1200,
    battleCoins: 15
  },
  {
    id: 'catch_pokemon_3',
    category: 'capture',
    label: 'Explorador de Rutas',
    description: 'Capturá 3 Pokémon salvajes.',
    target: 3,
    money: 1000,
    battleCoins: 10
  },
  {
    id: 'catch_typed_2',
    category: 'capture',
    label: 'Captura Especializada',
    description: 'Capturá 2 Pokémon del tipo destacado del día.',
    target: 2,
    money: 1200,
    battleCoins: 15,
    usesTargetType: true
  },
  {
    id: 'hatch_egg_1',
    category: 'capture',
    label: 'Criador Dedicado',
    description: 'Eclosioná 1 Huevo Pokémon en la incubadora.',
    target: 1,
    money: 1500,
    battleCoins: 20,
    requiresMinBadges: 2
  },
  {
    id: 'play_fishing_2',
    category: 'activity',
    label: 'Jornada de Pesca',
    description: 'Completá 2 intentos exitosos de Pesca.',
    target: 2,
    money: 1000,
    battleCoins: 10,
    requiresFishingRod: true
  },
  {
    id: 'play_archaeology_1',
    category: 'activity',
    label: 'Excavación en Ruinas',
    description: 'Completá 1 excavación exitosa de Arqueología.',
    target: 1,
    money: 1200,
    battleCoins: 15,
    requiresArchaeology: true
  },
  {
    id: 'buy_shop_items_3',
    category: 'activity',
    label: 'Suministros del Día',
    description: 'Comprá 3 ítems en la Tienda (Poké Mart o Tienda BC).',
    target: 3,
    money: 800,
    battleCoins: 10
  }
] as const;

export const DAILY_QUEST_TEMPLATES_BY_ID: Readonly<
  Record<DailyQuestTemplateId, DailyQuestTemplate>
> = Object.fromEntries(DAILY_QUEST_POOL.map((t) => [t.id, t])) as Record<
  DailyQuestTemplateId,
  DailyQuestTemplate
>;
