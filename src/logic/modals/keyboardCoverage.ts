import type { ModalRegistryKey } from './registry.ts';

export type ModalKeyboardCoverageEntry =
  | { readonly status: 'supported'; readonly via: 'custom'; readonly file: string }
  | { readonly status: 'supported'; readonly via: 'BaseModal'; readonly file: string };

/**
 * Canonical keyboard-support ledger for every modal in `MODAL_REGISTRY`.
 * Every modal is `'supported'`: either `'custom'` (wires `useKeyboardRouter`,
 * `useGridKeyboardNav`, `useModalChromeKeyboard`, or `useModalSpatialNav`) or
 * `'BaseModal'` (inherits universal 2D spatial navigation from `BaseModal.vue`).
 */
export const MODAL_KEYBOARD_COVERAGE: Readonly<
  Record<ModalRegistryKey, ModalKeyboardCoverageEntry>
> = {
  // Battle & Post-Battle Core Modals (Custom + BaseModal)
  BattleSwitch: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/PokemonSelectionModal.vue'
  },
  PokemonSelection: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/PokemonSelectionModal.vue'
  },
  Inventory: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/InventoryModal.vue'
  },
  MoveLearning: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/MoveLearningModal.vue'
  },
  Evolution: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/evolution/EvolutionDialogInfo.vue'
  },
  HatchAnimation: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/breeding/HatchAnimationModal.vue'
  },

  // System & Overworld Core Modals (Custom + BaseModal)
  Confirm: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/ConfirmModal.vue'
  },
  Prompt: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/PromptModal.vue'
  },
  PokemonCenter: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/HealModal.vue'
  },
  HealOverlay: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/HealModal.vue'
  },
  SessionConflict: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/auth/SessionConflictModal.vue'
  },

  // Shop & Settings Modals (Custom + BaseModal)
  Shop: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/ShopModal.vue'
  },
  BCShop: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/BCShopModal.vue'
  },
  ReputationShop: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/ReputationShopModal.vue'
  },
  WarShop: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/war-shop/WarShopModal.vue'
  },
  Settings: {
    status: 'supported',
    via: 'custom',
    file: 'src/components/modals/SettingsModal.vue'
  },

  // Universal BaseModal Spatial Navigation Modals
  Profile: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/ProfileModal.vue'
  },
  TrainerProfile: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/TrainerProfileModal.vue'
  },
  Ranking: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/RankingModal.vue'
  },
  Library: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/LibraryModal.vue'
  },
  Cosmetics: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/CosmeticsModal.vue'
  },
  DailyLogin: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/DailyLoginModal.vue'
  },
  Rename: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/RenameModal.vue'
  },
  PokemonDetail: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/UnifiedPokemonDetailModal.vue'
  },
  PokedexDetail: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/UnifiedPokemonDetailModal.vue'
  },
  MoveDetail: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/MoveDetailModal.vue'
  },
  MoveRelearner: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/MoveRelearnerModal.vue'
  },
  MovePpPicker: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/MovePpPickerModal.vue'
  },
  NaturePatch: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/NaturePatchModal.vue'
  },
  PPUp: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/PPUpModal.vue'
  },
  AbilityPill: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/AbilityPillModal.vue'
  },
  BottleCapStatPicker: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/BottleCapStatPickerModal.vue'
  },
  StonePicker: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/StonePickerModal.vue'
  },
  TeamManagement: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/TeamManagementModal.vue'
  },
  BoxPokemonMenu: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/box/BoxPokemonMenu.vue'
  },
  BoxMove: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/box/BoxMoveModal.vue'
  },
  GlobalMarket: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/GlobalMarketModal.vue'
  },
  BlackMarket: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/BlackMarketModal.vue'
  },
  Trade: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/market/TradeView.vue'
  },
  BattleReplay: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/battle/BattleReplayModal.vue'
  },
  Arena: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/ArenaModal.vue'
  },
  PvPChallenge: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/PvPChallengeModal.vue'
  },
  PvPOpponentOffline: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/PvPOpponentOfflineModal.vue'
  },
  RankedSeasonReward: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/RankedSeasonRewardModal.vue'
  },
  RankedTournamentDetail: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/RankedTournamentDetailModal.vue'
  },
  Daycare: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/DaycareModal.vue'
  },
  GymDetail: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/GymDetailModal.vue'
  },
  IndigoPlateau: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/IndigoPlateauModal.vue'
  },
  LeagueCorridor: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/LeagueCorridorModal.vue'
  },
  LeagueDraft: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/LeagueDraftModal.vue'
  },
  HallOfFame: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/HallOfFameModal.vue'
  },
  ClassSelection: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/ClassSelectionModal.vue'
  },
  ClassMissions: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/ClassMissionsModal.vue'
  },
  PassiveTeamEditor: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/PassiveTeamEditorModal.vue'
  },
  FactionChoice: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/FactionChoiceModal.vue'
  },
  SocialCenter: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/social/SocialCenterModal.vue'
  },
  FactionWar: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/FactionWarModal.vue'
  },
  Fishing: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/FishingModal.vue'
  },
  Archaeology: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/ArchaeologyModal.vue'
  },
  EncounterSequence: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/game/EncounterSequence.vue'
  },
  DaycareMissions: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/EventMissionsModal.vue'
  },
  EventMissions: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/EventMissionsModal.vue'
  },
  EventDetail: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/EventDetailModal.vue'
  },
  EventSlotAction: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/EventSlotActionModal.vue'
  },
  EventAutoEnroll: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/EventAutoEnrollModal.vue'
  },
  RouteSpawns: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/RouteSpawnsModal.vue'
  },
  RouteTerritory: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/RouteTerritoryModal.vue'
  },
  DebugStackTest: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/DebugStackTestModal.vue'
  },
  DebugWeatherTables: {
    status: 'supported',
    via: 'BaseModal',
    file: 'src/components/modals/DebugWeatherTablesModal.vue'
  }
};
