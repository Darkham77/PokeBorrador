/**
 * test_aventura/types/map/routeDesignTypes.ts
 *
 * DOMAIN CONTRACTS FOR PARCEL-FIRST ROUTE GEOMETRY, ARCHETYPES & EXPLORATION (BLOCK 4B & 4C)
 *
 * Enforces strict Domain-Type-First governance:
 *   - Finite domain unions derived strictly from canonical `as const` tuples.
 *   - Zero naked strings, zero `any`/`unknown`, zero inline literal unions.
 */

import type { DisplayText } from '@francogp/auditor';

import type { RectBox } from '../../logic/map/parcelOccupancyBoard.ts';
import type { CardinalDirection } from './poiTypes.ts';

export const ROUTE_PERSONALITIES = [
  'classic_meadow',
  'cascading_ledges',
  'forest_fork',
  'river_crossing',
  'flower_gardens',
  'mountain_pass',
  'coastal_breeze'
] as const;
export type RoutePersonality = (typeof ROUTE_PERSONALITIES)[number];

const ROUTE_TOPO_ROLES = [
  'starter_short',
  'regional_highway',
  'cycle_shortcut',
  'league_approach',
  'mountain_traverse',
  'coastal_corridor',
  'cave_foothill'
] as const;
export type RouteTopoRole = (typeof ROUTE_TOPO_ROLES)[number];

const ROUTE_CORRIDOR_SHAPES = [
  'short_transition',
  'winding_s_corridor',
  'clearing_plaza',
  'pinch_and_meadow',
  'dual_lane_fork',
  'coastal_promenade'
] as const;
export type RouteCorridorShape = (typeof ROUTE_CORRIDOR_SHAPES)[number];

const ROUTE_FENCE_THEMES = ['none', 'wood_post', 'wood_rail', 'white_picket'] as const;
export type RouteFenceTheme = (typeof ROUTE_FENCE_THEMES)[number];

const ROUTE_HM_ROLES = ['none', 'cut_shortcut', 'strength_gate', 'cut_treasure_alcove'] as const;
export type RouteHmRole = (typeof ROUTE_HM_ROLES)[number];

export const SURF_ROUTE_ARCHETYPES = [
  'rock_channel_slalom',
  'stepping_stone_islets',
  'sandbar_shoals',
  'mixed_coast_bridge'
] as const;
export type SurfRouteArchetype = (typeof SURF_ROUTE_ARCHETYPES)[number];

const GROUND_ITEM_REWARD_TIERS = [
  'common_consumable',
  'berry_cache',
  'tm_or_rare',
  'hm_gated_treasure'
] as const;
export type GroundItemRewardTier = (typeof GROUND_ITEM_REWARD_TIERS)[number];

const GROUND_ITEM_PLACEMENT_ORIGINS = [
  'behind_ledge',
  'behind_cut_tree',
  'behind_strength_boulder',
  'forest_dead_end',
  'surf_islet_cache',
  'mountain_alcove'
] as const;
export type GroundItemPlacementOrigin = (typeof GROUND_ITEM_PLACEMENT_ORIGINS)[number];

const ROUTE_PROGRESSION_BADGES = [0, 2, 4, 5] as const;
export type RouteProgressionBadge = (typeof ROUTE_PROGRESSION_BADGES)[number];

export interface RouteGenome {
  readonly topoRole: RouteTopoRole;
  readonly corridorShape: RouteCorridorShape;
  readonly fenceTheme: RouteFenceTheme;
  readonly hmRole: RouteHmRole;
  readonly targetTrainerCount: number;
}

export interface RouteInternalReliefSpec {
  readonly box: RectBox;
  readonly stairX?: number;
  readonly tier: number;
}

const SURF_ISLET_KINDS = ['islet', 'sandbar'] as const;
export type SurfIsletKind = (typeof SURF_ISLET_KINDS)[number];

const ISLAND_SILHOUETTE_SHAPES = [
  'oval_lagoon',
  'crescent_l',
  'elongated_atoll',
  'twin_shoal',
  'jagged_hook',
  'stepped_cape'
] as const;
export type IslandSilhouetteShape = (typeof ISLAND_SILHOUETTE_SHAPES)[number];

const ISLET_CONTENT_VARIANTS = [
  'wild_tall_grass',
  'coastal_cottage',
  'lighthouse_outpost',
  'pine_grove',
  'reef_garden',
  'rock_outcrop'
] as const;
export type IsletContentVariant = (typeof ISLET_CONTENT_VARIANTS)[number];

export const CAVE_MASSIF_ARCHETYPES = [
  'diagonal_ridge',
  'crescent_amphitheater',
  'west_spur',
  'east_spur',
  'stepped_plateau'
] as const;
export type CaveMassifArchetype = (typeof CAVE_MASSIF_ARCHETYPES)[number];

export const OCEANIC_ISLET_SIZES = ['tiny', 'medium', 'large'] as const;
export type OceanicIsletSize = (typeof OCEANIC_ISLET_SIZES)[number];

export const OCEANIC_ISLET_ARCHETYPES = [
  'reef_arch',
  'lighthouse_atoll',
  'volcanic_crag',
  'lagoon_cay',
  'emerald_sanctuary',
  'surf_treasure_isle'
] as const;
export type OceanicIsletArchetype = (typeof OCEANIC_ISLET_ARCHETYPES)[number];

export const OCEANIC_ISLET_SUBVARIANTS = ['alpha', 'beta', 'gamma'] as const;
export type OceanicIsletSubvariant = (typeof OCEANIC_ISLET_SUBVARIANTS)[number];

export interface OceanicIsletSpec {
  readonly id: DisplayText;
  readonly box: RectBox;
  readonly sizeTier: OceanicIsletSize;
  readonly archetype: OceanicIsletArchetype;
  readonly subvariant: OceanicIsletSubvariant;
  readonly silhouetteShape: IslandSilhouetteShape;
  readonly sectorCol: number;
  readonly sectorRow: number;
  readonly requiresSurfChannel: boolean;
}

export interface SurfIsletFeature {
  readonly kind: SurfIsletKind;
  readonly box: RectBox;
  readonly grassCoreBox?: RectBox;
  readonly silhouetteShape?: IslandSilhouetteShape;
  readonly contentVariant?: IsletContentVariant;
  readonly hasLighthouse?: boolean;
}

export interface SurfRoutePlan {
  readonly id: DisplayText;
  readonly targetCityId: DisplayText;
  readonly coast: CardinalDirection;
  readonly archetype: SurfRouteArchetype;
  readonly islets: readonly SurfIsletFeature[];
}

export interface GroundItemPlacement {
  readonly id: DisplayText;
  readonly routeId: DisplayText;
  readonly x: number;
  readonly y: number;
  readonly rewardTier: GroundItemRewardTier;
  readonly origin: GroundItemPlacementOrigin;
  readonly requiredBadge: RouteProgressionBadge;
}
