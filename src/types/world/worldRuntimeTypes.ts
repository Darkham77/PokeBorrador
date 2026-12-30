import type { AssetUri, DisplayText } from '@francogp/auditor';

import type { WorldNavigationGrid } from '@/logic/adventure/worldNavigationGrid';
import type {
  AdventureMapSelectionPayload,
  AdventureWorldGraph
} from '@/types/world/continentAdventureTypes';
import type { CardinalDirection, POINode, RouteEdge } from '@/types/world/poiTypes';

const ASSET_ROTATION_DEGREES = [0, 90, 180, 270] as const;
export type AssetRotationDeg = (typeof ASSET_ROTATION_DEGREES)[number];

export interface AssetFlipFlags {
  readonly flipX: boolean;
  readonly flipY: boolean;
  readonly rotationDeg?: AssetRotationDeg;
}

export interface DirtyTileBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export const CANONICAL_PRESET_IDS = ['kanto', 'johto', 'kanto_official'] as const;
export type CanonicalPresetId = (typeof CANONICAL_PRESET_IDS)[number];

export const URBAN_SCALES = ['hamlet', 'village', 'town', 'city', 'metropolis'] as const;
export type UrbanScale = (typeof URBAN_SCALES)[number];

export const MAP_LAYER_IDS = [
  'terrain',
  'cliffs',
  'paths',
  'buildings',
  'trees',
  'props',
  'npcs',
  'network'
] as const;
export type MapLayerId = (typeof MAP_LAYER_IDS)[number];
export type MapLayerVisibilityRecord = Readonly<Record<MapLayerId, boolean>>;

export interface RuntimeContinentMap {
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  readonly terrainMatrix?: readonly (readonly string[])[];
  readonly heightmap?: readonly (readonly number[])[];
  readonly transitableGrid?: readonly (readonly boolean[])[];
  readonly strictTransitableMask?: boolean;
}

export interface RuntimeTreePlacement {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly prefabFile: string;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly rotationDeg?: AssetRotationDeg;
  readonly isManual?: boolean;
}

export const WILDERNESS_PROP_TYPES = [
  'flower',
  'fence_h',
  'fence_v',
  'boulder',
  'bush',
  'log',
  'sapling',
  'signpost'
] as const;
export type WildernessPropType = (typeof WILDERNESS_PROP_TYPES)[number];

export interface RuntimeWildernessPropPlacement {
  readonly type: WildernessPropType;
  readonly x: number;
  readonly y: number;
  readonly prefabFile: string;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly rotationDeg?: AssetRotationDeg;
  readonly isManual?: boolean;
}

const WORLD_NPC_ARCHETYPES = [
  'fisherman',
  'hiker',
  'bug_catcher',
  'biker',
  'sailor',
  'swimmer',
  'camper',
  'picnicker',
  'blackbelt',
  'ace_trainer',
  'youngster',
  'lass',
  'scientist',
  'pokemon_companion'
] as const;
export type WorldNpcArchetype = (typeof WORLD_NPC_ARCHETYPES)[number];

export interface RuntimeNpcPlacement {
  readonly id: DisplayText;
  readonly archetype: WorldNpcArchetype;
  readonly x: number;
  readonly y: number;
  readonly facing: CardinalDirection;
  readonly prefabFile: AssetUri;
  readonly contextTag: DisplayText;
  readonly flipX?: boolean;
  readonly flipY?: boolean;
  readonly rotationDeg?: AssetRotationDeg;
  readonly isManual?: boolean;
}

export interface RuntimeTallGrassPatch {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface RuntimeWildernessLayer {
  readonly tallGrassGrid: readonly (readonly boolean[])[];
  readonly tallGrassPatches: readonly RuntimeTallGrassPatch[];
  readonly trees: readonly RuntimeTreePlacement[];
  readonly props: readonly RuntimeWildernessPropPlacement[];
}

export interface RuntimeMaritimeRockObstacle {
  readonly x: number;
  readonly y: number;
  readonly prefabFile: string;
}

export interface RuntimeProgressionObstacleFlank {
  readonly x: number;
  readonly y: number;
  readonly prefabFile: string;
}

export interface RuntimeProgressionObstacle {
  readonly id: string;
  readonly type: 'cut_tree' | 'strength_boulder';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly prefabFile: string;
  readonly requiredGymBadge: number;
  readonly flankingProps?: readonly RuntimeProgressionObstacleFlank[];
}

const MICRO_VIGNETTE_KINDS = [
  'berry_orchard',
  'civic_fountain',
  'explorer_camp',
  'botanical_garden'
] as const;
export type RuntimeMicroVignetteKind = (typeof MICRO_VIGNETTE_KINDS)[number];

export interface RuntimeVignetteProp {
  readonly type: string;
  readonly x: number;
  readonly y: number;
  readonly prefabFile: string;
}

export interface RuntimeMicroVignette {
  readonly id: string;
  readonly kind: RuntimeMicroVignetteKind;
  readonly bounds: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
  readonly props: readonly RuntimeVignetteProp[];
}

const LEDGE_FACINGS = ['south', 'east', 'west'] as const;
export type LedgeFacing = (typeof LEDGE_FACINGS)[number];

export interface RuntimeLedgeTilePlacement {
  readonly x: number;
  readonly y: number;
  readonly tileFile: string;
  readonly facing: LedgeFacing;
}

export interface RuntimeLedgeRun {
  readonly id: string;
  readonly facing: LedgeFacing;
  readonly cells: readonly { readonly x: number; readonly y: number }[];
  readonly tiles: readonly RuntimeLedgeTilePlacement[];
}

export interface RuntimeOfficialBackdrop {
  readonly originOffsetTiles: number;
  readonly continent: RuntimeContinentMap;
  readonly trees: readonly RuntimeTreePlacement[];
  readonly props: readonly RuntimeWildernessPropPlacement[];
  readonly previewBuffer: ArrayBuffer;
  readonly rasterTileRemap: Int32Array;
}

export interface OfficialZoneGrid {
  readonly width: number;
  readonly height: number;
  readonly cells: Uint8Array;
}

export interface ViewportCameraState {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

export interface AdventureCanvasWorldSource {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly continentMap: RuntimeContinentMap | null;
  readonly pois: readonly POINode[];
  readonly routes: readonly RouteEdge[];
  readonly pathGrid: readonly (readonly boolean[])[];
  readonly manualPathGrid: readonly (readonly boolean[])[];
  readonly bridgeGrid: readonly (readonly boolean[])[];
  readonly silenceBridgeKeys: ReadonlySet<string>;
  readonly portDockBridgeKeys: ReadonlySet<string>;
  readonly maritimeRockObstacles: readonly RuntimeMaritimeRockObstacle[];
  readonly wilderness: RuntimeWildernessLayer | null;
  readonly ledges: readonly RuntimeLedgeRun[];
  readonly progressionObstacles: readonly RuntimeProgressionObstacle[];
  readonly microVignettes: readonly RuntimeMicroVignette[];
  readonly npcs: readonly RuntimeNpcPlacement[];
  readonly navGrid?: WorldNavigationGrid;
  readonly layerVisibility: MapLayerVisibilityRecord;
  readonly rawPreviewBuffer: ArrayBuffer | null;
  readonly officialRasterImageUrl: string | null;
  readonly officialPreservationMask?: Uint8Array | null;
  readonly officialBackdrop?: RuntimeOfficialBackdrop | null;
  readonly officialFillerTrees?: readonly RuntimeTreePlacement[];
  readonly officialFillerProps?: readonly RuntimeWildernessPropPlacement[];
  readonly fullRenderVersion: number;
  readonly layerRenderVersion: number;
  readonly lastDirtyRectUpdate: {
    readonly bounds: DirtyTileBounds;
    readonly version: number;
  } | null;
  readonly isGenerating: boolean;
  readonly generationStatusMessage: string;
  readonly generationProgress: number;
}

export interface KantoViewWorldRuntime {
  readonly worldSource: AdventureCanvasWorldSource;
  readonly graph: AdventureWorldGraph | null;
  readonly zoneGrid: OfficialZoneGrid | null;
  readonly mapTitle: string;
  readonly canonicalPresetId: CanonicalPresetId | null;
  readonly selectMap?: (payload: AdventureMapSelectionPayload) => Promise<void> | void;
  readonly ensureInitialized?: () => void;
}

const EMPTY_RUNTIME_STRING_SET: ReadonlySet<string> = new Set();

const DEFAULT_MAP_LAYER_VISIBILITY: MapLayerVisibilityRecord = {
  terrain: true,
  cliffs: true,
  paths: true,
  buildings: true,
  trees: true,
  props: true,
  npcs: true,
  network: true
};

export const EMPTY_ADVENTURE_CANVAS_WORLD_SOURCE: AdventureCanvasWorldSource = {
  widthPx: 0,
  heightPx: 0,
  continentMap: null,
  pois: [],
  routes: [],
  pathGrid: [],
  manualPathGrid: [],
  bridgeGrid: [],
  silenceBridgeKeys: EMPTY_RUNTIME_STRING_SET,
  portDockBridgeKeys: EMPTY_RUNTIME_STRING_SET,
  maritimeRockObstacles: [],
  wilderness: null,
  ledges: [],
  progressionObstacles: [],
  microVignettes: [],
  npcs: [],
  layerVisibility: DEFAULT_MAP_LAYER_VISIBILITY,
  rawPreviewBuffer: null,
  officialRasterImageUrl: null,
  fullRenderVersion: 0,
  layerRenderVersion: 0,
  lastDirtyRectUpdate: null,
  isGenerating: false,
  generationStatusMessage: '',
  generationProgress: 0
};
