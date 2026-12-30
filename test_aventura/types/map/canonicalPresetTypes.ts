/**
 * test_aventura/types/map/canonicalPresetTypes.ts
 *
 * DOMAIN CONTRACTS FOR CANONICAL POKEMON REGIONAL PRESETS (KANTO & JOHTO)
 *
 * Enforces strict Domain-Type-First governance:
 *   - Finite preset IDs derived from canonical `as const` tuple.
 *   - Pure declarative overrides consumed by `compileParcelBoxWorld()`.
 *   - Zero loose strings, zero `any`/`unknown`, zero backward-compatible shims.
 */

import type { DisplayText } from '@francogp/auditor';

import {
  type InterRegionLinkKind,
  type RegionId,
  type RegionWorldPlacement,
  type SpriteFacingDirection
} from '@/types/world/regionPackage';
import { CANONICAL_PRESET_IDS, type CanonicalPresetId } from '@/types/world/worldRuntimeTypes';

import type { UrbanPondPlan } from '../../logic/map/parcelCityGreenSpaces.ts';
import type { CityDesignAssignment } from '../../logic/map/parcelCityPalettes.ts';
import type { RegionalClimateProfile } from '../../logic/map/parcelClimateProfiles.ts';
import type { RectBox } from '../../logic/map/parcelOccupancyBoard.ts';
import type { ParcelRegionBlueprint } from '../../logic/map/parcelRegionLayouts.ts';
import type { GridWaypoint } from '../../logic/map/parcelRngUtils.ts';
import type { FishingOverrideMode } from '../adventure/continentAdventureTypes.ts';
import type { RouteGateRule } from '../adventure/routeGateTypes.ts';
import type { PortLayoutVariant, UrbanBuildingType } from './poiTypes.ts';
import type { SurfIsletFeature, SurfRouteArchetype } from './routeDesignTypes.ts';

export { CANONICAL_PRESET_IDS, type CanonicalPresetId };

export const OFFICIAL_KANTO_FILLER_MODES = ['original', 'organic'] as const;
export type OfficialKantoFillerMode = (typeof OFFICIAL_KANTO_FILLER_MODES)[number];

const CANONICAL_PRESET_DIMENSION = 400 as const;
const CANONICAL_OFFICIAL_KANTO_WIDTH = 410 as const;

export interface CanonicalPresetMetadata {
  readonly id: CanonicalPresetId;
  readonly seed: 151 | 251;
  readonly size: typeof CANONICAL_PRESET_DIMENSION;
  readonly width: typeof CANONICAL_PRESET_DIMENSION | typeof CANONICAL_OFFICIAL_KANTO_WIDTH;
  readonly height: typeof CANONICAL_PRESET_DIMENSION;
  readonly displayName: DisplayText;
}

export const CANONICAL_PRESET_METADATA: Readonly<
  Record<CanonicalPresetId, CanonicalPresetMetadata>
> = {
  kanto: {
    id: 'kanto',
    seed: 151,
    size: CANONICAL_PRESET_DIMENSION,
    width: CANONICAL_PRESET_DIMENSION,
    height: CANONICAL_PRESET_DIMENSION,
    displayName: 'Kanto Regional Map'
  },
  johto: {
    id: 'johto',
    seed: 251,
    size: CANONICAL_PRESET_DIMENSION,
    width: CANONICAL_PRESET_DIMENSION,
    height: CANONICAL_PRESET_DIMENSION,
    displayName: 'Johto Regional Map'
  },
  kanto_official: {
    id: 'kanto_official',
    seed: 151,
    size: CANONICAL_PRESET_DIMENSION,
    width: CANONICAL_OFFICIAL_KANTO_WIDTH,
    height: CANONICAL_PRESET_DIMENSION,
    displayName: 'Kanto Oficial FireRed (410x400)'
  }
} as const;

export interface CanonicalRiverSpec {
  readonly id: DisplayText;
  readonly points: readonly GridWaypoint[];
  readonly width: number;
  readonly meanderRoughness: number;
}

export interface CanonicalLakeSpec {
  readonly id: DisplayText;
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
  readonly roughness: number;
  readonly centerIslet?: { readonly rx: number; readonly ry: number };
}

export interface CanonicalSeaRouteSpec {
  readonly id: DisplayText;
  readonly name: DisplayText;
  readonly routeNumber: number;
  readonly fromCityId: DisplayText;
  readonly toCityId: DisplayText;
  readonly archetype: SurfRouteArchetype;
  readonly boxes: readonly RectBox[];
  readonly guideWaypoints: readonly GridWaypoint[];
  readonly islets?: readonly SurfIsletFeature[];
  /** When true, emits a freshwater Surf `water_crossing` edge without ocean maritime rocks/swimmers. */
  readonly isInlandRiver?: boolean;
  readonly gate?: RouteGateRule;
  readonly fishingOverride?: FishingOverrideMode;
}

export interface CanonicalCityOverride {
  readonly assignment: CityDesignAssignment;
  /** Iconic buildings guaranteed inside the city parcel via WorldOccupancyBoard. */
  readonly pinnedLandmarks?: readonly UrbanBuildingType[];
  readonly portVariant?: PortLayoutVariant;
  readonly urbanPondOverride?: UrbanPondPlan | 'none';
  /** Specialized single-landmark layout (e.g. Bill's Sea Cottage without PokéCenter/Mart). */
  readonly canonicalLayout?: 'bills_house';
  /** Omits small PokéMart when city uses a full Department Store (e.g. Celadon). */
  readonly omitPokeMart?: boolean;
  /** Prevents procedural typologies from injecting non-canonical regional buildings. */
  readonly strictCanonicalRoster?: boolean;
  readonly fishingOverride?: FishingOverrideMode;
  readonly buildingGates?: Readonly<Partial<Record<UrbanBuildingType, RouteGateRule>>>;
}

export interface CanonicalTerrainOverrides {
  /** Disables random FBM lakes, random quantile mountains, and automatic Surf island re-anchoring. */
  readonly strictCanonicalGeography: boolean;
  readonly explicitRivers: readonly CanonicalRiverSpec[];
  readonly explicitLakes: readonly CanonicalLakeSpec[];
  readonly explicitLandFillRects?: readonly RectBox[];
}

export interface StudioInterRegionLinkDraft {
  readonly id: DisplayText;
  readonly label: DisplayText;
  readonly kind: InterRegionLinkKind;
  readonly fromNodeId: DisplayText;
  readonly toRegionId: RegionId;
  readonly toNodeId: DisplayText;
  readonly bidirectional: boolean;
  readonly distance: number;
  readonly arrivalFacing?: SpriteFacingDirection;
  readonly gate?: RouteGateRule;
}

export interface CanonicalRegionSpec {
  readonly meta: CanonicalPresetMetadata;
  readonly profile: RegionalClimateProfile;
  readonly blueprint: ParcelRegionBlueprint;
  readonly cityOverrides: ReadonlyMap<DisplayText, CanonicalCityOverride>;
  readonly routeDisplayNames: ReadonlyMap<DisplayText, DisplayText>;
  readonly seaRoutes: readonly CanonicalSeaRouteSpec[];
  readonly terrainOverrides: CanonicalTerrainOverrides;
  readonly portDisplayName?: DisplayText;
  readonly routeGates?: Readonly<Record<DisplayText, RouteGateRule>>;
  readonly worldPlacement?: RegionWorldPlacement;
  readonly interRegionLinks?: readonly StudioInterRegionLinkDraft[];
}
