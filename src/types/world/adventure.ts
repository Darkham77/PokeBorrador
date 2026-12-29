import type { ComputedRef, Ref } from 'vue';

import type { MapRouteId } from '@/data/world/map-assets';
import type { DayPhase } from '@/types/system/time';

const ADVENTURE_SETTLEMENT_NODE_IDS = [
  'pallet',
  'viridian',
  'pewter',
  'cerulean',
  'bills_house',
  'power_plant',
  'vermilion',
  'lavender',
  'celadon',
  'saffron',
  'fuchsia',
  'cinnabar',
  'indigo_plateau'
] as const;

const ADVENTURE_CAVE_NODE_IDS = [
  'mt_moon',
  'rock_tunnel',
  'digletts_cave',
  'seafoam_islands',
  'victory_road',
  'viridian_forest',
  'cerulean_cave',
  'pokemon_tower',
  'cinnabar_mansion'
] as const;

const ADVENTURE_ROUTE_NODE_IDS = [
  'route1',
  'route2',
  'route3',
  'route4',
  'route5',
  'route6',
  'route7',
  'route8',
  'route9',
  'route10',
  'route11',
  'route12',
  'route13',
  'route14',
  'route15',
  'route16',
  'route17',
  'route18',
  'route19',
  'route20',
  'route21',
  'route22',
  'route23',
  'route24',
  'route25'
] as const;

export const ADVENTURE_NODE_IDS = [
  ...ADVENTURE_SETTLEMENT_NODE_IDS,
  ...ADVENTURE_CAVE_NODE_IDS,
  ...ADVENTURE_ROUTE_NODE_IDS
] as const;
export type AdventureNodeId = (typeof ADVENTURE_NODE_IDS)[number];

export const DEFAULT_ADVENTURE_NODE_ID: AdventureNodeId = 'pallet';

export const FISHING_ROD_TIERS = ['old', 'good', 'super'] as const;
export type FishingRodTier = (typeof FISHING_ROD_TIERS)[number];

export const LAND_MOUNT_IDS = ['walk', 'bike'] as const;
export type LandMountId = (typeof LAND_MOUNT_IDS)[number];

export const ADVENTURE_HM_IDS = ['cut', 'surf', 'strength', 'flash', 'fly', 'bicycle'] as const;
export type AdventureHmId = (typeof ADVENTURE_HM_IDS)[number];

export const KANTO_KEY_ITEM_IDS = [
  'fishing_rod',
  'good_rod',
  'super_rod',
  'bike_voucher',
  'pokeflute',
  'ss_anne_ticket',
  'silph_scope',
  'safari_pass',
  'secret_key',
  'card_key'
] as const;
export type KantoKeyItemId = (typeof KANTO_KEY_ITEM_IDS)[number];

export const KANTO_STORY_FLAG_IDS = [
  'snorlax_awake',
  'saffron_guard_drink',
  'pokemon_tower_cleared',
  'silph_co_cleared',
  'league_unlocked'
] as const;
export type KantoStoryFlagId = (typeof KANTO_STORY_FLAG_IDS)[number];

export const GAUNTLET_IDS = [
  'ss_anne',
  'celadon_game_corner',
  'pokemon_tower',
  'silph_co',
  'cinnabar_mansion'
] as const;
export type GauntletId = (typeof GAUNTLET_IDS)[number];

export const STATIC_ENCOUNTER_IDS = ['snorlax_r12', 'snorlax_r16'] as const;
export type StaticEncounterId = (typeof STATIC_ENCOUNTER_IDS)[number];

const QUEST_CATEGORIES = ['main_story', 'side', 'event'] as const;
export type QuestCategoryId = (typeof QUEST_CATEGORIES)[number];

export const KANTO_QUEST_IDS = [
  // Main story campaign (canonical progression order)
  'kanto_gym_pewter',
  'kanto_gym_cerulean',
  'cape_ss_anne_ticket',
  'vermilion_hm_cut',
  'kanto_gym_vermilion',
  'kanto_gym_celadon',
  'celadon_silph_scope',
  'lavender_pokemon_tower',
  'route12_snorlax',
  'kanto_gym_fuchsia',
  'fuchsia_safari_pass',
  'fuchsia_hm_surf',
  'fuchsia_hm_strength',
  'saffron_guard_drink',
  'saffron_silph_co_cleared',
  'kanto_gym_saffron',
  'cinnabar_secret_key',
  'kanto_gym_cinnabar',
  'kanto_gym_viridian',
  'indigo_league_unlocked',
  'kanto_pokemon_league_champion',
  // Side quests (canonical tie-breaker order)
  'vermilion_old_rod',
  'fuchsia_good_rod',
  'route12_super_rod',
  'vermilion_bike_voucher',
  'cerulean_bicycle',
  'route2_hm_flash',
  'route16_snorlax',
  'route16_hm_fly',
  'saffron_silph_card_key'
] as const;
export type KantoQuestId = (typeof KANTO_QUEST_IDS)[number];

export interface KantoProgressState {
  readonly hms: readonly AdventureHmId[];
  readonly keyItems: readonly KantoKeyItemId[];
  readonly storyFlags: readonly KantoStoryFlagId[];
  readonly completedQuests: readonly KantoQuestId[];
  readonly activeQuests: readonly KantoQuestId[];
  readonly completedGauntlets?: readonly GauntletId[];
  readonly clearedStaticEncounters?: readonly StaticEncounterId[];
  readonly discoveredNodeIds?: readonly string[];
}

export const EMPTY_KANTO_PROGRESS: KantoProgressState = {
  hms: [],
  keyItems: [],
  storyFlags: [],
  completedQuests: [],
  activeQuests: [],
  completedGauntlets: [],
  clearedStaticEncounters: [],
  discoveredNodeIds: []
};

const ADVENTURE_BUILDING_KINDS = [
  'pokecenter',
  'pokemart',
  'gym',
  'daycare',
  'league',
  'fishing_house',
  'landmark'
] as const;
export type AdventureBuildingKind = (typeof ADVENTURE_BUILDING_KINDS)[number];

export interface AdventureBuildingHotspot {
  readonly id: string;
  readonly nodeId: AdventureNodeId;
  readonly kind: AdventureBuildingKind;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface BakedKantoNode {
  readonly id: AdventureNodeId;
  readonly name: string;
  readonly mapRouteId: MapRouteId | null;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly hasWildGrass: boolean;
  readonly hasWater: boolean;
}

export interface BakedKantoWaypoint {
  readonly x: number;
  readonly y: number;
}

export interface BakedKantoEdge {
  readonly id: string;
  readonly from: AdventureNodeId;
  readonly to: AdventureNodeId;
  readonly label?: string;
  readonly isWater?: boolean;
  readonly waypoints?: readonly BakedKantoWaypoint[];
  readonly requiredHm?: AdventureHmId;
  readonly requiredKeyItem?: KantoKeyItemId;
  readonly requiredStoryFlag?: KantoStoryFlagId;
  readonly requiredMinBadges?: number;
}

export interface BakedKantoWorld {
  readonly version: 1;
  readonly width: number;
  readonly height: number;
  readonly tilePx: number;
  readonly defaultNodeId: AdventureNodeId;
  readonly nodes: readonly BakedKantoNode[];
  readonly edges: readonly BakedKantoEdge[];
  readonly buildings: readonly AdventureBuildingHotspot[];
  readonly navGridBase64: string;
}

const ADVENTURE_CARDINAL_DIRECTIONS = ['N', 'S', 'E', 'W'] as const;
export type AdventureCardinalDirection = (typeof ADVENTURE_CARDINAL_DIRECTIONS)[number];

const ADVENTURE_HUNT_SURFACES = ['grass', 'water'] as const;
export type AdventureHuntSurface = (typeof ADVENTURE_HUNT_SURFACES)[number];

/**
 * Read-only host state & semantic action port consumed by the promoted 2D Kanto map runtime.
 * Sandbox cheat mutators stay strictly inside `test_aventura/`.
 */
export interface AdventurePlayerPort {
  readonly currentNodeId: Readonly<Ref<AdventureNodeId>> | ComputedRef<AdventureNodeId>;
  readonly currentDayPhase: Readonly<Ref<DayPhase>> | ComputedRef<DayPhase>;
  readonly badgeCount: Readonly<Ref<number>> | ComputedRef<number>;
  readonly hasHealthyTeam: Readonly<Ref<boolean>> | ComputedRef<boolean>;
  readonly ownedHms:
    | Readonly<Ref<ReadonlySet<AdventureHmId>>>
    | ComputedRef<ReadonlySet<AdventureHmId>>;
  readonly ownedKeyItems:
    | Readonly<Ref<ReadonlySet<KantoKeyItemId>>>
    | ComputedRef<ReadonlySet<KantoKeyItemId>>;
  readonly storyFlags:
    | Readonly<Ref<ReadonlySet<KantoStoryFlagId>>>
    | ComputedRef<ReadonlySet<KantoStoryFlagId>>;

  onNodeArrived(nodeId: AdventureNodeId): void | Promise<void>;
  onExploreZone(nodeId: AdventureNodeId): void | Promise<void>;
  onWildHuntStart(nodeId: AdventureNodeId, surface: AdventureHuntSurface): void | Promise<void>;
  onBuildingInteract(hotspot: AdventureBuildingHotspot): void | Promise<void>;
}
