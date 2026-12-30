/**
 * test_aventura/types/map/studioEditorTypes.ts
 *
 * DOMAIN-TYPE-FIRST CONTRACTS FOR THE PHOTOSHOP-STYLE CONTINENT MAP STUDIO
 *
 * Governs:
 *   - Left Tool Rail tools (`StudioToolId`) and keyboard shortcuts.
 *   - Map Layers (`MapLayerId`) with visibility and lock state.
 *   - Right Tabbed Panel navigation (`RightPanelTabId`).
 *   - Universal Selected Entity discriminated union across all map object layers.
 *   - Canonical Asset Stamper payloads and unified Undo/Redo history entries.
 */

import type { DisplayText } from '@francogp/auditor';

import type { RegionId, RegionWorldPlacement } from '@/types/world/regionPackage';
import {
  MAP_LAYER_IDS,
  type MapLayerId,
  type MapLayerVisibilityRecord
} from '@/types/world/worldRuntimeTypes';

import type { MicroVignette } from '../../logic/map/microVignetteEngine.ts';
import type { WorldNpcPlacement } from '../../logic/map/parcelNpcComposer.ts';
import type { LedgeRun } from '../../logic/map/routeLedgeEngine.ts';
import type { MaritimeRockObstacle } from '../../logic/map/routeNetworkEngine.ts';
import type {
  TreePlacement,
  WildernessLayerResult,
  WildernessPropPlacement
} from '../../logic/map/wildernessVegetationEngine.ts';
import type { FishingOverrideMode } from '../adventure/continentAdventureTypes.ts';
import type { RouteGateRule } from '../adventure/routeGateTypes.ts';
import type { DirtyTileBounds } from './autotileHealingTypes.ts';
import type { AssetRotationDeg, CanonicalAssetCategory } from './canonicalAssetTypes.ts';
import type { StudioInterRegionLinkDraft } from './canonicalPresetTypes.ts';
import type { DirtyRectHistoryDelta } from './continentBrushTypes.ts';
import type { CardinalDirection, POINode, RouteEdge, RouteWaypoint } from './poiTypes.ts';

export { MAP_LAYER_IDS, type MapLayerId, type MapLayerVisibilityRecord };

const STUDIO_TOOL_IDS = [
  'select',
  'hand',
  'brush',
  'line',
  'fill',
  'stamp',
  'eraser',
  'eyedropper',
  'heal'
] as const;
export type StudioToolId = (typeof STUDIO_TOOL_IDS)[number];

const RIGHT_PANEL_TABS = ['layers', 'assets', 'inspector', 'region', 'generator'] as const;
export type RightPanelTabId = (typeof RIGHT_PANEL_TABS)[number];

const EDITABLE_ENTITY_KINDS = [
  'building',
  'urban_prop',
  'tree',
  'wilderness_prop',
  'npc',
  'ledge',
  'maritime_rock',
  'micro_vignette',
  'poi',
  'territory_flag'
] as const;
export type EditableEntityKind = (typeof EDITABLE_ENTITY_KINDS)[number];

export const TERRITORY_FLAG_TARGET_KINDS = ['poi', 'route'] as const;
export type TerritoryFlagTargetKind = (typeof TERRITORY_FLAG_TARGET_KINDS)[number];

export interface TerritoryFlagEntry {
  readonly targetKind: TerritoryFlagTargetKind;
  readonly targetId: DisplayText;
  readonly tile: RouteWaypoint;
}

export interface StudioRegionMetadata {
  readonly regionId: RegionId;
  readonly displayName: DisplayText;
  readonly startNodeId: DisplayText;
  readonly worldPlacement: RegionWorldPlacement;
  readonly interRegionLinks: readonly StudioInterRegionLinkDraft[];
  readonly territoryFlags: readonly TerritoryFlagEntry[];
}

export interface MapLayerState {
  readonly visible: boolean;
  readonly locked: boolean;
}

export type MapLayerConfigRecord = Readonly<Record<MapLayerId, MapLayerState>>;

interface SelectedEntityBase {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly prefabFile: string;
  readonly facing?: CardinalDirection;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly rotationDeg?: AssetRotationDeg;
}

export interface SelectedBuildingEntity extends SelectedEntityBase {
  readonly kind: 'building';
  readonly poiId: string;
  readonly buildingId: string;
}

export interface SelectedUrbanPropEntity extends SelectedEntityBase {
  readonly kind: 'urban_prop';
  readonly poiId: string;
  readonly propIndex: number;
}

export interface SelectedTreeEntity extends SelectedEntityBase {
  readonly kind: 'tree';
  readonly treeIndex: number;
}

export interface SelectedWildernessPropEntity extends SelectedEntityBase {
  readonly kind: 'wilderness_prop';
  readonly propIndex: number;
}

export interface SelectedNpcEntity extends SelectedEntityBase {
  readonly kind: 'npc';
  readonly npcId: string;
}

export interface SelectedLedgeEntity extends SelectedEntityBase {
  readonly kind: 'ledge';
  readonly ledgeIndex: number;
}

export interface SelectedMaritimeRockEntity extends SelectedEntityBase {
  readonly kind: 'maritime_rock';
  readonly rockIndex: number;
}

export interface SelectedMicroVignetteEntity extends SelectedEntityBase {
  readonly kind: 'micro_vignette';
  readonly vignetteId: string;
}

export interface SelectedPoiEntity extends SelectedEntityBase {
  readonly kind: 'poi';
  readonly poiId: string;
}

export interface SelectedTerritoryFlagEntity extends SelectedEntityBase {
  readonly kind: 'territory_flag';
  readonly targetKind: TerritoryFlagTargetKind;
  readonly targetId: DisplayText;
}

export type SelectedMapEntity =
  | SelectedBuildingEntity
  | SelectedUrbanPropEntity
  | SelectedTreeEntity
  | SelectedWildernessPropEntity
  | SelectedNpcEntity
  | SelectedLedgeEntity
  | SelectedMaritimeRockEntity
  | SelectedMicroVignetteEntity
  | SelectedPoiEntity
  | SelectedTerritoryFlagEntity;

const STAMP_TARGET_KINDS = ['building', 'tree', 'wilderness_prop', 'npc'] as const;
export type StampTargetKind = (typeof STAMP_TARGET_KINDS)[number];

export interface StampAssetSpec {
  readonly assetId: string;
  readonly filename: string;
  readonly label: string;
  readonly category: CanonicalAssetCategory;
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly stampKind: StampTargetKind;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly rotationDeg?: AssetRotationDeg;
}

export interface EditableEntityWorld {
  readonly width: number;
  readonly height: number;
  readonly pois: readonly POINode[];
  readonly wilderness: WildernessLayerResult | null;
  readonly npcs: readonly WorldNpcPlacement[];
  readonly ledges: readonly LedgeRun[];
  readonly maritimeRockObstacles: readonly MaritimeRockObstacle[];
  readonly microVignettes: readonly MicroVignette[];
  readonly regionMetadata?: StudioRegionMetadata;
}

export interface EntityWorldSliceSnapshot {
  readonly pois?: readonly POINode[];
  readonly wilderness?: WildernessLayerResult | null;
  readonly npcs?: readonly WorldNpcPlacement[];
  readonly ledges?: readonly LedgeRun[];
  readonly maritimeRockObstacles?: readonly MaritimeRockObstacle[];
  readonly microVignettes?: readonly MicroVignette[];
  readonly routes?: readonly RouteEdge[];
  readonly routeGates?: Readonly<Record<DisplayText, RouteGateRule>>;
  readonly buildingGates?: Readonly<Record<DisplayText, RouteGateRule>>;
  readonly poiFishingOverrides?: Readonly<Record<DisplayText, FishingOverrideMode>>;
  readonly regionMetadata?: StudioRegionMetadata;
}

export interface EntityHistoryDelta {
  readonly kind: 'entity_delta';
  readonly bounds: DirtyTileBounds;
  readonly description: string;
  readonly before: EntityWorldSliceSnapshot;
  readonly after: EntityWorldSliceSnapshot;
  readonly beforeSelection: SelectedMapEntity | null;
  readonly afterSelection: SelectedMapEntity | null;
}

export type UnifiedStudioHistoryEntry = DirtyRectHistoryDelta | EntityHistoryDelta;

export function isEntityHistoryDelta(
  entry: UnifiedStudioHistoryEntry
): entry is EntityHistoryDelta {
  return 'kind' in entry && entry.kind === 'entity_delta';
}

export interface SerializedEntityOverrides {
  readonly pois?: readonly POINode[];
  readonly trees?: readonly TreePlacement[];
  readonly wildernessProps?: readonly WildernessPropPlacement[];
  readonly npcs?: readonly WorldNpcPlacement[];
  readonly ledges?: readonly LedgeRun[];
  readonly maritimeRockObstacles?: readonly MaritimeRockObstacle[];
  readonly microVignettes?: readonly MicroVignette[];
  readonly routes?: readonly RouteEdge[];
  readonly routeGates?: Readonly<Record<DisplayText, RouteGateRule>>;
  readonly buildingGates?: Readonly<Record<DisplayText, RouteGateRule>>;
  readonly poiFishingOverrides?: Readonly<Record<DisplayText, FishingOverrideMode>>;
}
