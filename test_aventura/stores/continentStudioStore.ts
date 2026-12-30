/**
 * test_aventura/stores/continentStudioStore.ts
 *
 * REGIONAL CONTINENT STUDIO PINIA STORE (SSoT)
 *
 * Enforces:
 *   1. Unified Coordinate Space (Canvas + SVG): widthPx = W * 32, heightPx = H * 32.
 *   2. Non-Blocking Multi-Threaded Pipeline: shallowRef domain state + preemptive Worker termination.
 *   3. Row Copy-on-Write + Compact DirtyRectHistoryDelta Undo/Redo without cloning full grids.
 *   4. Defect Record Retention, Domain Filtering & Camera Focus Navigation.
 *   5. Explicit `fullRenderVersion` vs `lastDirtyRectUpdate` channels eliminating watch races.
 */

import type { DisplayText } from '@francogp/auditor';
import { defineStore } from 'pinia';
import { computed, ref, shallowRef, triggerRef, watch } from 'vue';

import { resolveCroquisNodeToMapRouteId } from '@/data/world/adventureNodeMap';
import { isMapRouteId, type MapRouteId } from '@/data/world/map-assets';
import { TERRITORY_FLAG_WORLD_POS_BY_ROUTE } from '@/data/world/territoryFlagPositions';
import { parseRegionPackage } from '@/logic/adventure/regionPackage';
import type { OfficialZoneGrid } from '@/logic/adventure/zoneGrid';
import { cloneReactive } from '@/logic/utils/cloneUtils';
import type { RegionId, RegionPackage, RegionWorldPlacement } from '@/types/world/regionPackage';

import {
  DEFAULT_BRUSH_SIZE,
  MAX_FLOOD_FILL_CELLS,
  MIN_DEFECT_FOCUS_ZOOM
} from '../config/brushConfig.ts';
import { DEFAULT_POI_TARGET_COUNT } from '../config/poiPlacementConfig.ts';
import {
  CANVAS_TILE_SIZE,
  CONTINENT_DEFAULT_SEED,
  DEFAULT_LAKE_COUNT,
  DEFAULT_MOUNTAIN_PALETTE,
  STUDIO_MOBILE_BREAKPOINT_PX
} from '../config/studioConstants.ts';
import type { OfficialKantoRasterLayers } from '../data/map/officialKantoTileSemantics.ts';
import { buildAdventureWorldGraph } from '../logic/adventure/continentAdventureGraph.ts';
import {
  buildRegionPackageFromAdventureGraph,
  resolveTerritoryFlagsMapForGraph
} from '../logic/adventure/regionPackageCompiler.ts';
import {
  buildOfficialKantoZoneBindings,
  buildOfficialKantoZoneGrid,
  buildRegionZoneGridFromGraph
} from '../logic/adventure/zoneGrid.ts';
import { scanContinentAutotileDefects } from '../logic/map/autotileDefectScanner.ts';
import {
  healContinentAt,
  type ContinentHealingMutationResult
} from '../logic/map/autotileHealingEngine.ts';
import {
  buildZeroCopyPreviewBuffer,
  updatePreviewBufferInBounds
} from '../logic/map/canvasTileRenderer.ts';
import {
  CANONICAL_PRESET_METADATA,
  getCanonicalRegionSpec,
  type CanonicalPresetId
} from '../logic/map/continent/canonicalRegionPresets.ts';
import {
  DEFECT_RESCAN_MARGIN_TILES,
  applyDirtyRectHistoryDelta,
  buildSerializedManualEdits,
  captureDirtyRectHistoryDelta,
  countDefectsByDomain,
  countEditableDiffInBounds,
  createEmptyBooleanGrid,
  createManualEditTracker,
  mergeDefectRecordsInBounds,
  recordManualEditDiff,
  resetManualEditTracker,
  type ContinentEditableState
} from '../logic/map/continent/continentHistoryDelta.ts';
import {
  deleteProjectFromStorageAsync,
  hydrateProfilesFromStorageAsync,
  loadProfileListFromStorage,
  loadProjectFromStorageAsync,
  parseProjectJson,
  renameProjectInStorageAsync,
  saveProjectToStorageAsync,
  serializeProjectJson,
  type ContinentProjectExportPayload,
  type SavedProfileMeta,
  type StorageMutationResult
} from '../logic/map/continent/regionalPersistenceHelper.ts';
import {
  applySerializedEntityOverrides,
  clampFloatCoord,
  createDefaultLayerConfig,
  createPoiNode,
  deleteMapEntity,
  deletePoiNode,
  duplicateMapEntity,
  extractLayerVisibility,
  flipMapEntity,
  hitTestMapEntityAt,
  moveMapEntity,
  renamePoiNode,
  resolvePoiTerritoryFlagTargetId,
  rotateMapEntity,
  stampAssetOnWorld,
  updatePoiMetadata,
  type CreatePoiNodeOptions,
  type EntityMutationOutcome,
  type UpdatePoiMetadataPatch
} from '../logic/map/continentEntityEditorEngine.ts';
import {
  createBlankContinentMap,
  type ContinentMapResult
} from '../logic/map/continentGenerator.ts';
import {
  executeHealAllWorkerJob,
  executeParcelBoxWorkerJob,
  executePresetWorkerJob,
  executeRerouteJob,
  type FullWorkerGenerationOutput,
  type HealAllWorkerJobOutput,
  type WorkerInboundMessage,
  type WorkerOutboundResponse
} from '../logic/map/continentGenerator.worker.ts';
import {
  applySerializedManualEditsToState,
  floodFillContinentAt,
  paintContinentCells,
  paintContinentLine,
  sampleContinentCellAt
} from '../logic/map/continentPaintEngine.ts';
import type { MicroVignette } from '../logic/map/microVignetteEngine.ts';
import type { MountainPalette } from '../logic/map/mountainAutotileEngine.ts';
import type {
  OfficialKantoOrganicFillerResult,
  OfficialKantoVisualBackdrop
} from '../logic/map/officialKantoOrganicFiller.ts';
import {
  compileOfficialKantoOrganicFillerOnly,
  compileOfficialKantoWorld,
  DEFAULT_OFFICIAL_KANTO_FILLER_MODE,
  DEFAULT_OFFICIAL_KANTO_FILLER_SEED,
  loadAndCompileOfficialKantoWorld,
  loadAndSynthesizeOfficialKantoOrganicFiller,
  OFFICIAL_KANTO_RASTER_IMAGE_URL
} from '../logic/map/officialRasterWorldCompiler.ts';
import type {
  ClimateArchetypeSelection,
  ParcelSliderOverrides
} from '../logic/map/parcelClimateProfiles.ts';
import {
  normalizeParcelWorldSize,
  type ParcelBoxWorldSize
} from '../logic/map/parcelFreeLayoutScale.ts';
import type { WorldNpcPlacement } from '../logic/map/parcelNpcComposer.ts';
import type { ProgressionObstacle } from '../logic/map/progressionObstacleEngine.ts';
import type { LedgeRun } from '../logic/map/routeLedgeEngine.ts';
import type { MaritimeRockObstacle } from '../logic/map/routeNetworkEngine.ts';
import type {
  TreePlacement,
  WildernessLayerResult,
  WildernessPropPlacement
} from '../logic/map/wildernessVegetationEngine.ts';
import {
  brushSizeToRadius,
  expandDirtyBounds,
  mergeDirtyBounds
} from '../logic/utils/gridGeometryUtils.ts';
import type { FishingOverrideMode } from '../types/adventure/continentAdventureTypes.ts';
import type { RouteGateRule } from '../types/adventure/routeGateTypes.ts';
import type {
  AutotileDefectRecord,
  ContinentHealingSummary,
  DirtyTileBounds,
  HealingDomain
} from '../types/map/autotileHealingTypes.ts';
import type { AssetRotationDeg, FlipAxis } from '../types/map/canonicalAssetTypes.ts';
import type {
  OfficialKantoFillerMode,
  StudioInterRegionLinkDraft
} from '../types/map/canonicalPresetTypes.ts';
import {
  BRUSH_SIZE_OPTIONS,
  type BrushConfigState,
  type BrushMode,
  type BrushShape,
  type BrushSizeOption,
  type CameraFocusRequest,
  type ContinentPaintMutationResult,
  type GridPoint2D,
  type MountainHealPolicy,
  type PaintSampleResult,
  type SerializedContinentManualEdits,
  type TerrainPaintTarget
} from '../types/map/continentBrushTypes.ts';
import type {
  ContinentGenerationPhase,
  ContinentRenderMode,
  PackedMapBlitPayload
} from '../types/map/continentTypes.ts';
import type {
  ParcelBoxRect,
  POINode,
  RouteEdge,
  RouteType,
  RouteWaypoint,
  UrbanElementType
} from '../types/map/poiTypes.ts';
import {
  isEntityHistoryDelta,
  type EditableEntityWorld,
  type EntityHistoryDelta,
  type EntityWorldSliceSnapshot,
  type MapLayerConfigRecord,
  type MapLayerId,
  type MapLayerVisibilityRecord,
  type RightPanelTabId,
  type SelectedMapEntity,
  type SerializedEntityOverrides,
  type StampAssetSpec,
  type StudioRegionMetadata,
  type StudioToolId,
  type TerritoryFlagEntry,
  type TerritoryFlagTargetKind,
  type UnifiedStudioHistoryEntry
} from '../types/map/studioEditorTypes.ts';

const DEFAULT_DEBOUNCE_DELAY_MS = 250;
const MAX_SEED_RANDOM_VALUE = 999999;
const DEFAULT_MAP_DIMENSION = 400;
const MOBILE_DEFAULT_MAP_DIMENSION = 256;
const DEFAULT_OCEAN_WATER_PERCENTAGE = 0.35;
const DEFAULT_MOUNTAIN_PERCENTAGE = 0.22;
const MAX_HISTORY_SNAPSHOTS = 25 as const;

const PHASE_STATUS_LABELS: Readonly<Record<ContinentGenerationPhase, string>> = {
  sculpting: 'Esculpiendo',
  routing: 'Trazando rutas',
  scanning: 'Analizando tiles',
  compiling_tiles: 'Preparando capas',
  rendering: 'Pintando'
};

interface DragVisualPosition {
  readonly x: number;
  readonly y: number;
}

interface DirtyRectRenderSignal {
  readonly revision: number;
  readonly bounds: DirtyTileBounds;
}

type ContinentMapDimension = ParcelBoxWorldSize;

function getInitialMapDimension(): ContinentMapDimension {
  if (
    typeof globalThis.window !== 'undefined' &&
    globalThis.window.innerWidth > 0 &&
    globalThis.window.innerWidth <= STUDIO_MOBILE_BREAKPOINT_PX
  ) {
    return MOBILE_DEFAULT_MAP_DIMENSION;
  }
  return DEFAULT_MAP_DIMENSION;
}

function buildFullMapSummary(width: number, height: number): ContinentHealingSummary {
  return {
    targetX: Math.floor(width / 2),
    targetY: Math.floor(height / 2),
    detectedDomain: 'auto',
    targetRole: 'full_map_healed',
    dirtyBounds: {
      minX: 0,
      minY: 0,
      maxX: Math.max(0, width - 1),
      maxY: Math.max(0, height - 1)
    },
    defectsBefore: 0,
    defectsAfter: 0,
    repairedCount: 0,
    timestamp: Temporal.Now.instant().toString()
  };
}

export const useRegionalContinentStudioStore = defineStore('regionalContinentStudio', () => {
  // 1. Generation Parameters
  const seed = ref<number>(CONTINENT_DEFAULT_SEED);
  const mapDimension = ref<ContinentMapDimension>(getInitialMapDimension());
  const oceanWaterPercentage = ref<number>(DEFAULT_OCEAN_WATER_PERCENTAGE);
  const mountainPercentage = ref<number>(DEFAULT_MOUNTAIN_PERCENTAGE);
  const lakeCount = ref<number>(DEFAULT_LAKE_COUNT);
  const poiTargetCount = ref<number>(DEFAULT_POI_TARGET_COUNT);
  const allowBridges = ref<boolean>(true);
  const climateArchetype = ref<ClimateArchetypeSelection>('auto');

  // 2. Interactive & Async Progress State
  const displayMode = ref<ContinentRenderMode>('hybrid');
  const showBoxModeNetworkOverlay = ref<boolean>(false);
  const isGenerating = ref<boolean>(false);
  const isRenderingTiles = ref<boolean>(false);
  const isPendingDebounce = ref<boolean>(false);
  const generationPhase = ref<ContinentGenerationPhase>('sculpting');
  const generationProgressPercent = ref<number>(0);
  const statusLabel = ref<string>('Listo');
  const isBusy = computed<boolean>(
    () => isPendingDebounce.value || isGenerating.value || isRenderingTiles.value
  );

  const selectedPOIId = ref<string | null>(null);
  const hoveredPOIId = ref<string | null>(null);
  const selectedRouteId = ref<string | null>(null);
  const draggedNodeId = ref<string | null>(null);
  const dragVisualPositions = ref<Record<DisplayText, DragVisualPosition>>({}); // open-record: Transient drag visual coordinates dictionary indexed by node id
  const selectedUrbanElement = ref<{ readonly type: UrbanElementType; readonly id: string } | null>(
    null
  );
  const projectName = ref<string>('Kanto Regional Map');
  const hasCustomProjectName = ref<boolean>(false);
  const activeProjectId = ref<string | null>(null);
  const activeCanonicalPresetId = ref<CanonicalPresetId | null>(null);
  const officialRasterImageUrl = ref<string | null>(null);
  const officialFillerMode = ref<OfficialKantoFillerMode>(DEFAULT_OFFICIAL_KANTO_FILLER_MODE);
  const officialFillerSeed = ref<number>(DEFAULT_OFFICIAL_KANTO_FILLER_SEED);
  const officialPreservationMask = shallowRef<Uint8Array | null>(null);
  const officialBackdrop = shallowRef<OfficialKantoVisualBackdrop | null>(null);
  const officialFillerTrees = shallowRef<readonly TreePlacement[]>([]);
  const officialFillerProps = shallowRef<readonly WildernessPropPlacement[]>([]);
  let cachedOfficialOriginalPreviewBuffer: ArrayBuffer | null = null;
  let cachedOfficialRasterLayers: OfficialKantoRasterLayers | null = null;
  let officialFillerRequestToken = 0;
  const savedProfiles = ref<readonly SavedProfileMeta[]>(loadProfileListFromStorage());

  const OFFICIAL_FILLER_SEED_STEP = 137;
  const OFFICIAL_FILLER_SEED_SPAN = 8999;
  const OFFICIAL_FILLER_SEED_MODULUS = 99999;

  function applyOfficialOrganicFillerResult(filler: OfficialKantoOrganicFillerResult | null): void {
    officialPreservationMask.value = filler ? filler.preservationMask : null;
    officialBackdrop.value = filler ? filler.backdrop : null;
    officialFillerTrees.value = filler ? filler.fillerTrees : [];
    officialFillerProps.value = filler ? filler.fillerProps : [];
    if (activeCanonicalPresetId.value === 'kanto_official') {
      rawPreviewBuffer.value = filler
        ? filler.rawPreviewBuffer
        : cachedOfficialOriginalPreviewBuffer;
    }
  }

  function clearOfficialOrganicFillerState(): void {
    officialFillerRequestToken += 1;
    cachedOfficialOriginalPreviewBuffer = null;
    cachedOfficialRasterLayers = null;
    applyOfficialOrganicFillerResult(null);
  }

  function refreshOfficialOrganicFillerVisuals(): void {
    if (activeCanonicalPresetId.value !== 'kanto_official') return;
    if (officialFillerMode.value !== 'organic') {
      officialFillerRequestToken += 1;
      applyOfficialOrganicFillerResult(null);
      fullRenderVersion.value += 1;
      return;
    }

    const reqToken = ++officialFillerRequestToken;
    const targetSeed = officialFillerSeed.value;
    if (cachedOfficialRasterLayers) {
      const filler = compileOfficialKantoOrganicFillerOnly(cachedOfficialRasterLayers, targetSeed);
      applyOfficialOrganicFillerResult(filler);
      fullRenderVersion.value += 1;
      return;
    }

    void loadAndSynthesizeOfficialKantoOrganicFiller(targetSeed)
      .then((filler) => {
        if (
          reqToken !== officialFillerRequestToken ||
          activeCanonicalPresetId.value !== 'kanto_official' ||
          officialFillerMode.value !== 'organic'
        ) {
          return;
        }
        applyOfficialOrganicFillerResult(filler);
        fullRenderVersion.value += 1;
      })
      .catch((err: unknown) => {
        console.error('[RegionalContinentStudio] Failed to synthesize organic filler:', err);
      });
  }

  function setOfficialFillerMode(mode: OfficialKantoFillerMode): void {
    if (officialFillerMode.value === mode) return;
    officialFillerMode.value = mode;
    refreshOfficialOrganicFillerVisuals();
  }

  function rerollOfficialFillerSeed(): void {
    const jitter = Math.floor(Math.random() * OFFICIAL_FILLER_SEED_SPAN);
    officialFillerSeed.value =
      ((officialFillerSeed.value + OFFICIAL_FILLER_SEED_STEP + jitter) %
        OFFICIAL_FILLER_SEED_MODULUS) +
      1;
    officialFillerMode.value = 'organic';
    refreshOfficialOrganicFillerVisuals();
  }

  async function hydrateSavedProfiles(): Promise<void> {
    const profiles = await hydrateProfilesFromStorageAsync();
    savedProfiles.value = profiles;
  }
  void hydrateSavedProfiles();

  // 3. Generated Domain Data (shallowRef prevents recursive Vue Proxy wrapping)
  const continentMap = shallowRef<ContinentMapResult | null>(null);
  const pois = shallowRef<POINode[]>([]);
  const routes = shallowRef<RouteEdge[]>([]);
  const pathGrid = shallowRef<readonly (readonly boolean[])[]>([]);
  const manualPathGrid = shallowRef<readonly (readonly boolean[])[]>([]);
  const bridgeGrid = shallowRef<readonly (readonly boolean[])[]>([]);
  const silenceBridgeKeys = shallowRef<ReadonlySet<string> | undefined>(undefined);
  const portDockBridgeKeys = shallowRef<ReadonlySet<string> | undefined>(undefined);
  const maritimeRockObstacles = shallowRef<readonly MaritimeRockObstacle[]>([]);
  const wilderness = shallowRef<WildernessLayerResult | null>(null);
  const ledges = shallowRef<readonly LedgeRun[]>([]);
  const progressionObstacles = shallowRef<readonly ProgressionObstacle[]>([]);
  const microVignettes = shallowRef<readonly MicroVignette[]>([]);
  const npcs = shallowRef<readonly WorldNpcPlacement[]>([]);
  const rawPreviewBuffer = shallowRef<ArrayBuffer | null>(null);
  const packedBlit = shallowRef<PackedMapBlitPayload | null>(null);

  // 4. Compact History, Photoshop Tool State, Layers & Creative Brush Configuration
  const undoStack = shallowRef<UnifiedStudioHistoryEntry[]>([]);
  const redoStack = shallowRef<UnifiedStudioHistoryEntry[]>([]);
  const canUndo = computed<boolean>(() => undoStack.value.length > 0);
  const canRedo = computed<boolean>(() => redoStack.value.length > 0);

  const activeTool = ref<StudioToolId>('hand');
  const activeRightTab = ref<RightPanelTabId>('layers');
  const isInitialMobileViewport =
    typeof globalThis.window !== 'undefined' &&
    globalThis.window.innerWidth <= STUDIO_MOBILE_BREAKPOINT_PX;
  const isRightPanelCollapsed = ref<boolean>(isInitialMobileViewport);
  const layerConfigs = ref<MapLayerConfigRecord>(createDefaultLayerConfig());
  const layerVisibility = computed<MapLayerVisibilityRecord>(() =>
    extractLayerVisibility(layerConfigs.value)
  );
  const layerRenderVersion = ref<number>(0);
  const selectedEntity = shallowRef<SelectedMapEntity | null>(null);
  const activeStampAsset = shallowRef<StampAssetSpec | null>(null);
  const stampRotationDeg = ref<AssetRotationDeg>(0);
  const hasEntityOverrides = ref<boolean>(false);
  let pendingEntityOverrides: SerializedEntityOverrides | null = null;

  const isBlankProject = ref<boolean>(false);
  const isEditingBoxesAndFlags = ref<boolean>(false);
  const isPlacingPoiMode = ref<boolean>(false);
  const regionMetadata = shallowRef<StudioRegionMetadata>({
    regionId: 'kanto',
    displayName: 'Kanto Regional Map',
    startNodeId: 'start_town',
    worldPlacement: { offsetX: 0, offsetY: 0 },
    interRegionLinks: [],
    territoryFlags: []
  });
  let pendingRegionMetadata: StudioRegionMetadata | null = null;
  const activeZoneGrid = shallowRef<OfficialZoneGrid | null>(null);

  const isHealingBrushActive = ref<boolean>(false);
  const healingBrushDomain = ref<HealingDomain>('auto');
  const brushMode = ref<BrushMode>('heal');
  const brushShape = ref<BrushShape>('square');
  const brushSize = ref<BrushSizeOption>(DEFAULT_BRUSH_SIZE);
  const paintTarget = ref<TerrainPaintTarget>('terrain_water');
  const mountainPalette = ref<MountainPalette>(DEFAULT_MOUNTAIN_PALETTE);
  const mountainPolicy = ref<MountainHealPolicy>('erode');
  const autoHealOnPaint = ref<boolean>(true);
  const brushConfig = computed<BrushConfigState>(() => ({
    mode: brushMode.value,
    shape: brushShape.value,
    size: brushSize.value,
    paintTarget: paintTarget.value,
    mountainPalette: mountainPalette.value,
    mountainPolicy: mountainPolicy.value,
    autoHealOnPaint: autoHealOnPaint.value
  }));

  const lastHealedReport = ref<string | null>(null);
  const lastBrushSample = shallowRef<PaintSampleResult | null>(null);
  const lastStrokeEndPoint = ref<GridPoint2D | null>(null);

  // 5. Autotile Defect Inspector & Render Synchronization Signals
  const defectRecords = shallowRef<readonly AutotileDefectRecord[]>([]);
  const detectedDefectCount = ref<number>(0);
  const defectFilterDomain = ref<HealingDomain>('auto');
  const defectCountsByDomain = computed<Readonly<Record<HealingDomain, number>>>(() =>
    countDefectsByDomain(defectRecords.value)
  );
  const filteredDefectRecords = computed<readonly AutotileDefectRecord[]>(() =>
    defectFilterDomain.value === 'auto'
      ? defectRecords.value
      : defectRecords.value.filter((d) => d.domain === defectFilterDomain.value)
  );
  const activeDefectIndex = ref<number>(-1);
  const activeDefect = computed<AutotileDefectRecord | null>(
    () => filteredDefectRecords.value[activeDefectIndex.value] ?? null
  );
  const cameraFocusRequest = shallowRef<CameraFocusRequest | null>(null);

  const fullRenderVersion = ref<number>(0);
  const lastDirtyRectUpdate = shallowRef<DirtyRectRenderSignal | null>(null);
  let dirtyRectRevision = 0;
  let cameraFocusRevision = 0;

  let activeStrokeStartState: ContinentEditableState | null = null;
  let activeStrokeDirtyBounds: DirtyTileBounds | null = null;
  let activeStrokeChangedCount = 0;
  let activeStrokeLastSummary: ContinentHealingSummary | null = null;
  let pendingHealAllBeforeState: ContinentEditableState | null = null;
  const manualEditTracker = createManualEditTracker();
  let pendingManualMapEdits: SerializedContinentManualEdits | null = null;
  const activeElevationStrokeVisited = new Set<number>();

  // 6. Worker Concurrency Control
  const currentJobId = ref<number>(0);
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let workerInstance: Worker | null = null;

  const widthPx = computed(
    () => (continentMap.value?.width ?? mapDimension.value) * CANVAS_TILE_SIZE
  );
  const heightPx = computed(
    () => (continentMap.value?.height ?? mapDimension.value) * CANVAS_TILE_SIZE
  );
  const selectedPOI = computed<POINode | null>(() => {
    if (!selectedPOIId.value) return null;
    return pois.value.find((p) => p.id === selectedPOIId.value) ?? null;
  });
  const selectedRoute = computed<RouteEdge | null>(() => {
    if (!selectedRouteId.value) return null;
    return routes.value.find((r) => r.id === selectedRouteId.value) ?? null;
  });

  function getCurrentEditableState(): ContinentEditableState | null {
    if (!continentMap.value) return null;
    const { width, height } = continentMap.value;
    return {
      continent: continentMap.value,
      pathGrid: pathGrid.value,
      manualPathGrid:
        manualPathGrid.value.length === height
          ? manualPathGrid.value
          : createEmptyBooleanGrid(width, height),
      bridgeGrid:
        bridgeGrid.value.length === height
          ? bridgeGrid.value
          : createEmptyBooleanGrid(width, height),
      wilderness: wilderness.value
    };
  }

  function clearStrokeState(): void {
    activeStrokeStartState = null;
    activeStrokeDirtyBounds = null;
    activeStrokeChangedCount = 0;
    activeStrokeLastSummary = null;
    activeElevationStrokeVisited.clear();
  }

  function clearHistoryStacks(): void {
    undoStack.value = [];
    redoStack.value = [];
    clearStrokeState();
    pendingHealAllBeforeState = null;
  }

  function pushDeltaToUndoStack(delta: UnifiedStudioHistoryEntry): void {
    const nextStack = [...undoStack.value, delta];
    undoStack.value =
      nextStack.length > MAX_HISTORY_SNAPSHOTS
        ? nextStack.slice(nextStack.length - MAX_HISTORY_SNAPSHOTS)
        : nextStack;
    redoStack.value = [];
  }

  function getCurrentEntityWorld(): EditableEntityWorld | null {
    if (!continentMap.value) return null;
    return {
      width: continentMap.value.width,
      height: continentMap.value.height,
      pois: pois.value,
      wilderness: wilderness.value,
      npcs: npcs.value,
      ledges: ledges.value,
      maritimeRockObstacles: maritimeRockObstacles.value,
      microVignettes: microVignettes.value,
      regionMetadata: regionMetadata.value
    };
  }

  function applyEntitySliceSnapshot(snapshot: EntityWorldSliceSnapshot): void {
    if (snapshot.pois !== undefined) {
      pois.value = [...snapshot.pois];
      if (selectedPOIId.value && !snapshot.pois.some((poi) => poi.id === selectedPOIId.value)) {
        selectedPOIId.value = null;
      }
    }
    if (snapshot.wilderness !== undefined) wilderness.value = snapshot.wilderness;
    if (snapshot.npcs !== undefined) npcs.value = [...snapshot.npcs];
    if (snapshot.ledges !== undefined) ledges.value = [...snapshot.ledges];
    if (snapshot.maritimeRockObstacles !== undefined) {
      maritimeRockObstacles.value = [...snapshot.maritimeRockObstacles];
    }
    if (snapshot.microVignettes !== undefined) microVignettes.value = [...snapshot.microVignettes];
    if (snapshot.routes !== undefined) {
      routes.value = [...snapshot.routes];
      if (
        selectedRouteId.value &&
        !snapshot.routes.some((edge) => edge.id === selectedRouteId.value)
      ) {
        selectedRouteId.value = null;
      }
    }
    if (snapshot.regionMetadata !== undefined) {
      regionMetadata.value = cloneReactive(snapshot.regionMetadata);
    }
    packedBlit.value = null;
  }

  function commitEntityMutation(outcome: EntityMutationOutcome): void {
    const prevSelection = selectedEntity.value;
    applyEntitySliceSnapshot(outcome.afterSlice);
    selectedEntity.value = outcome.nextEntity;
    if (outcome.nextEntity?.kind === 'poi') {
      selectedPOIId.value = outcome.nextEntity.poiId;
    } else if (
      outcome.nextEntity?.kind === 'building' ||
      outcome.nextEntity?.kind === 'urban_prop'
    ) {
      selectedPOIId.value = outcome.nextEntity.poiId;
    }
    hasEntityOverrides.value = true;
    lastHealedReport.value = outcome.description;
    const historyDelta: EntityHistoryDelta = {
      kind: 'entity_delta',
      bounds: outcome.dirtyBounds,
      description: outcome.description,
      before: outcome.beforeSlice,
      after: outcome.afterSlice,
      beforeSelection: prevSelection,
      afterSelection: outcome.nextEntity
    };
    pushDeltaToUndoStack(historyDelta);
    emitDirtyRectSignal(outcome.dirtyBounds);
  }

  function emitDirtyRectSignal(bounds: DirtyTileBounds): void {
    dirtyRectRevision += 1;
    lastDirtyRectUpdate.value = { revision: dirtyRectRevision, bounds };
  }

  function applyStateToStore(
    state: ContinentEditableState,
    boundsForPreview?: DirtyTileBounds,
    deferPreviewUpdate = false
  ): void {
    packedBlit.value = null;
    continentMap.value = state.continent;
    pathGrid.value = state.pathGrid;
    manualPathGrid.value = state.manualPathGrid;
    bridgeGrid.value = state.bridgeGrid;
    wilderness.value = state.wilderness;
    if (!deferPreviewUpdate && boundsForPreview && rawPreviewBuffer.value) {
      const updatedPreview = updatePreviewBufferInBounds(
        rawPreviewBuffer.value,
        state.continent,
        state.pathGrid,
        boundsForPreview
      );
      if (updatedPreview) {
        rawPreviewBuffer.value = updatedPreview;
      }
    }
  }

  function clearPendingDebounce(): void {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    isPendingDebounce.value = false;
  }

  function resetBusyWorkerIfNeeded(): void {
    if (isGenerating.value && workerInstance) {
      workerInstance.terminate();
      workerInstance = null;
    }
  }

  function updateRenderProgress(percent: number): void {
    generationPhase.value = 'rendering';
    generationProgressPercent.value = percent;
    statusLabel.value = `${PHASE_STATUS_LABELS.rendering} ${percent}%`;
  }

  function beginTileRender(): void {
    isRenderingTiles.value = true;
    updateRenderProgress(0);
  }

  function finishTileRender(): void {
    isRenderingTiles.value = false;
    if (!isGenerating.value && !isPendingDebounce.value) {
      statusLabel.value = 'Listo';
    }
  }

  function clampActiveDefectSelection(): void {
    const len = filteredDefectRecords.value.length;
    if (len === 0) {
      activeDefectIndex.value = -1;
    } else if (activeDefectIndex.value >= len) {
      activeDefectIndex.value = len - 1;
    }
  }

  function refreshDetectedDefects(bounds?: DirtyTileBounds): number {
    if (!continentMap.value) {
      defectRecords.value = [];
      detectedDefectCount.value = 0;
      activeDefectIndex.value = -1;
      return 0;
    }

    if (bounds) {
      const scanBounds = expandDirtyBounds(
        bounds,
        DEFECT_RESCAN_MARGIN_TILES,
        continentMap.value.width,
        continentMap.value.height
      );
      const localReport = scanContinentAutotileDefects({
        continent: continentMap.value,
        pathGrid: pathGrid.value,
        manualPathGrid: manualPathGrid.value,
        bridgeGrid: bridgeGrid.value,
        pois: pois.value,
        bounds: scanBounds
      });
      defectRecords.value = mergeDefectRecordsInBounds(
        defectRecords.value,
        scanBounds,
        localReport.defects
      );
    } else {
      const fullReport = scanContinentAutotileDefects({
        continent: continentMap.value,
        pathGrid: pathGrid.value,
        manualPathGrid: manualPathGrid.value,
        bridgeGrid: bridgeGrid.value,
        pois: pois.value
      });
      defectRecords.value = fullReport.defects;
    }

    detectedDefectCount.value = defectRecords.value.length;
    clampActiveDefectSelection();
    return defectRecords.value.length;
  }

  function hydrateOfficialKantoTerritoryFlags(
    rawPois: readonly POINode[],
    rawRoutes: readonly RouteEdge[]
  ): readonly TerritoryFlagEntry[] {
    const flags: TerritoryFlagEntry[] = [];
    const seenMapRoutes = new Set<MapRouteId>();

    for (const poi of rawPois) {
      if (
        poi.type === 'water_landmark' ||
        poi.type === 'route_gate' ||
        poi.type === 'route_junction' ||
        /^kanto_r\d+_/.test(poi.id)
      ) {
        continue;
      }
      const targetId = resolvePoiTerritoryFlagTargetId(poi);
      const mapRouteId =
        poi.mapRouteIdOverride !== undefined
          ? poi.mapRouteIdOverride
          : resolveCroquisNodeToMapRouteId(targetId);
      if (!mapRouteId || seenMapRoutes.has(mapRouteId)) continue;
      const pos = TERRITORY_FLAG_WORLD_POS_BY_ROUTE[mapRouteId];
      if (!pos) continue;
      seenMapRoutes.add(mapRouteId);
      flags.push({ targetKind: 'poi', targetId, tile: { x: pos.tileX, y: pos.tileY } });
    }

    const routeRank = (id: DisplayText): number => {
      if (/^kanto_r\d+$/.test(id)) return 0;
      if (/^kanto_r\d+_/.test(id)) return 1;
      return 2;
    };

    const routeCandidates = rawRoutes
      .filter(
        (edge) =>
          edge.routeNumber !== undefined &&
          !edge.isTransitCaveWarp &&
          !edge.id.endsWith('_gate_link') &&
          !edge.id.endsWith('_gate_approach')
      )
      .slice()
      .sort((a, b) => routeRank(a.id) - routeRank(b.id) || a.id.localeCompare(b.id));

    for (const edge of routeCandidates) {
      if (edge.routeNumber === undefined) continue;
      const candidateRouteId = `route${edge.routeNumber}`;
      if (!isMapRouteId(candidateRouteId) || seenMapRoutes.has(candidateRouteId)) continue;
      const pos = TERRITORY_FLAG_WORLD_POS_BY_ROUTE[candidateRouteId];
      if (!pos) continue;
      seenMapRoutes.add(candidateRouteId);
      flags.push({
        targetKind: 'route',
        targetId: edge.id,
        tile: { x: pos.tileX, y: pos.tileY }
      });
    }

    return flags;
  }

  function applyEntityOverridesToState(overridesToApply: SerializedEntityOverrides): void {
    const updated = applySerializedEntityOverrides(
      {
        pois: pois.value,
        routes: routes.value,
        wilderness: wilderness.value,
        npcs: npcs.value,
        ledges: ledges.value,
        maritimeRockObstacles: maritimeRockObstacles.value,
        microVignettes: microVignettes.value
      },
      overridesToApply
    );
    pois.value = [...updated.pois];
    routes.value = [...updated.routes];
    wilderness.value = updated.wilderness;
    npcs.value = [...updated.npcs];
    ledges.value = [...updated.ledges];
    maritimeRockObstacles.value = [...updated.maritimeRockObstacles];
    microVignettes.value = [...updated.microVignettes];
    hasEntityOverrides.value = true;
  }

  function buildDefaultRegionMetadataFromOutput(
    genOut: FullWorkerGenerationOutput
  ): StudioRegionMetadata {
    const presetId = activeCanonicalPresetId.value;
    if (presetId) {
      const meta = CANONICAL_PRESET_METADATA[presetId];
      const spec = presetId === 'kanto_official' ? null : getCanonicalRegionSpec(presetId);
      return {
        regionId: presetId === 'johto' ? 'johto' : 'kanto',
        displayName: meta.displayName,
        startNodeId: presetId === 'johto' ? 'newbark' : 'pallet',
        worldPlacement: genOut.worldPlacement ?? spec?.worldPlacement ?? { offsetX: 0, offsetY: 0 },
        interRegionLinks: cloneReactive(genOut.interRegionLinks ?? spec?.interRegionLinks ?? []),
        territoryFlags:
          presetId === 'kanto_official'
            ? hydrateOfficialKantoTerritoryFlags(pois.value, routes.value)
            : []
      };
    }

    return {
      regionId: 'kanto',
      displayName: projectName.value,
      startNodeId: pois.value[0]?.id ?? 'start_town',
      worldPlacement: { offsetX: 0, offsetY: 0 },
      interRegionLinks: [],
      territoryFlags: []
    };
  }

  function applyGenerationOutput(
    genOut: FullWorkerGenerationOutput,
    startTileRender: boolean
  ): void {
    if (startTileRender) {
      isRenderingTiles.value = true;
      statusLabel.value = `${PHASE_STATUS_LABELS.rendering} 0%`;
    }
    const cont = genOut.result.continent;
    packedBlit.value = genOut.packedBlit;
    rawPreviewBuffer.value = genOut.result.rawBuffer ?? null;
    continentMap.value = cont;
    pois.value = [...genOut.result.pois];
    routes.value = [...genOut.result.routeNetwork.edges];
    pathGrid.value = genOut.result.routeNetwork.pathGrid;
    manualPathGrid.value = createEmptyBooleanGrid(cont.width, cont.height);
    bridgeGrid.value = genOut.result.routeNetwork.bridgeGrid;
    silenceBridgeKeys.value = genOut.result.routeNetwork.silenceBridgeKeys;
    portDockBridgeKeys.value = genOut.result.routeNetwork.portDockBridgeKeys;
    maritimeRockObstacles.value = [...(genOut.result.routeNetwork.maritimeRockObstacles ?? [])];
    wilderness.value = genOut.result.wilderness;
    ledges.value = [...(genOut.result.ledges ?? [])];
    progressionObstacles.value = [...(genOut.result.progressionObstacles ?? [])];
    microVignettes.value = [...(genOut.result.microVignettes ?? [])];
    npcs.value = [...(genOut.result.npcs ?? [])];

    resetManualEditTracker(manualEditTracker);
    clearHistoryStacks();
    selectedEntity.value = null;
    hasEntityOverrides.value = false;

    const overridesToApply = pendingEntityOverrides;
    pendingEntityOverrides = null;
    if (overridesToApply) {
      applyEntityOverridesToState(overridesToApply);
    }

    const regionMetaToApply = pendingRegionMetadata;
    pendingRegionMetadata = null;
    regionMetadata.value = regionMetaToApply
      ? cloneReactive(regionMetaToApply)
      : buildDefaultRegionMetadataFromOutput(genOut);

    const editsToApply = pendingManualMapEdits;
    pendingManualMapEdits = null;
    if (editsToApply) {
      const baseState = getCurrentEditableState();
      if (baseState) {
        const applied = applySerializedManualEditsToState(
          { ...baseState, pois: pois.value },
          editsToApply
        );
        applyStateToStore(applied, applied.dirtyBounds);
        const rehydratedState = getCurrentEditableState();
        if (rehydratedState) {
          recordManualEditDiff(manualEditTracker, baseState, rehydratedState, applied.dirtyBounds);
        }
      }
    }

    if (!editsToApply && genOut.defectRecords) {
      defectRecords.value = genOut.defectRecords;
      detectedDefectCount.value = genOut.defectRecords.length;
    } else {
      refreshDetectedDefects();
    }
    activeDefectIndex.value = -1;
    lastDirtyRectUpdate.value = null;
    fullRenderVersion.value += 1;
    isGenerating.value = false;
    if (!startTileRender && !isPendingDebounce.value) {
      statusLabel.value = 'Listo';
    }
  }

  function applyHealAllResult(output: HealAllWorkerJobOutput, startTileRender: boolean): void {
    const beforeState = pendingHealAllBeforeState;
    pendingHealAllBeforeState = null;

    if (startTileRender) {
      isRenderingTiles.value = true;
      statusLabel.value = `${PHASE_STATUS_LABELS.rendering} 0%`;
    }

    packedBlit.value = output.packedBlit;
    rawPreviewBuffer.value = output.rawBuffer;
    continentMap.value = output.continent;
    pathGrid.value = output.pathGrid;
    if (output.manualPathGrid !== undefined) {
      manualPathGrid.value = output.manualPathGrid;
    }
    if (output.bridgeGrid !== undefined) {
      bridgeGrid.value = output.bridgeGrid;
    }
    if (output.wilderness !== undefined) {
      wilderness.value = output.wilderness;
    }

    if (output.defectRecords) {
      defectRecords.value = output.defectRecords;
      detectedDefectCount.value = output.defectRecords.length;
    } else {
      refreshDetectedDefects();
    }
    activeDefectIndex.value = -1;

    const afterState = getCurrentEditableState();
    if (beforeState && afterState && output.repairedCount > 0) {
      const fullBounds = buildFullMapSummary(
        output.continent.width,
        output.continent.height
      ).dirtyBounds;
      recordManualEditDiff(manualEditTracker, beforeState, afterState, fullBounds);
      pushDeltaToUndoStack(
        captureDirtyRectHistoryDelta(
          beforeState,
          afterState,
          fullBounds,
          buildFullMapSummary(output.continent.width, output.continent.height)
        )
      );
    }

    lastHealedReport.value = `Mapa sanado (-${output.repairedCount} defectos)`;
    lastDirtyRectUpdate.value = null;
    fullRenderVersion.value += 1;
    isGenerating.value = false;
    if (!startTileRender && !isPendingDebounce.value) {
      statusLabel.value = 'Listo';
    }
  }

  function handleWorkerResponse(resp: WorkerOutboundResponse): void {
    if (resp.jobId !== currentJobId.value) return;

    if (resp.type === 'GENERATION_PROGRESS') {
      generationPhase.value = resp.phase;
      generationProgressPercent.value = resp.percent;
      statusLabel.value = `${PHASE_STATUS_LABELS[resp.phase]} ${resp.percent}%`;
      return;
    }
    if (resp.type === 'GENERATION_COMPLETE') {
      applyGenerationOutput(
        {
          result: resp.result,
          detectedDefectCount: resp.detectedDefectCount,
          defectRecords: resp.defectRecords,
          packedBlit: resp.packedBlit,
          worldPlacement: resp.worldPlacement,
          interRegionLinks: resp.interRegionLinks
        },
        true
      );
      return;
    }
    if (resp.type === 'HEAL_ALL_COMPLETE') {
      applyHealAllResult(resp.output, true);
      return;
    }
    if (resp.type === 'REROUTE_COMPLETE') {
      packedBlit.value = null;
      pois.value = [...resp.updatedNodes];
      routes.value = [...resp.updatedEdges];
      fullRenderVersion.value += 1;
      isGenerating.value = false;
      statusLabel.value = 'Listo';
      return;
    }
    pendingHealAllBeforeState = null;
    console.error('[RegionalContinentStudio] Generation error from worker:', resp.error);
    isGenerating.value = false;
    statusLabel.value = 'Listo';
  }

  function ensureWorker(): Worker | null {
    if (workerInstance) return workerInstance;
    if (typeof globalThis.window === 'undefined' || typeof Worker === 'undefined') {
      return null;
    }
    try {
      workerInstance = new Worker(
        new URL('../logic/map/continentGenerator.worker.ts', import.meta.url),
        { type: 'module' }
      );
      workerInstance.onmessage = (event: MessageEvent<WorkerOutboundResponse>): void => {
        if (event.data) {
          handleWorkerResponse(event.data);
        }
      };
      workerInstance.onerror = (err: ErrorEvent): void => {
        console.error('[RegionalContinentStudio] Web Worker unhandled error:', err.message, err);
        pendingHealAllBeforeState = null;
        isGenerating.value = false;
        statusLabel.value = 'Listo';
      };
    } catch (e) {
      console.error('[RegionalContinentStudio] Failed to instantiate Web Worker:', e);
      workerInstance = null;
    }
    return workerInstance;
  }

  function beginHealingStroke(): void {
    if (!activeStrokeStartState) {
      activeStrokeStartState = getCurrentEditableState();
      activeStrokeDirtyBounds = null;
      activeStrokeChangedCount = 0;
      activeStrokeLastSummary = null;
    }
  }

  function endHealingStroke(): void {
    const startState = activeStrokeStartState;
    const endState = getCurrentEditableState();
    const bounds = activeStrokeDirtyBounds;
    const changed = activeStrokeChangedCount;
    const summary = activeStrokeLastSummary;
    clearStrokeState();

    if (!startState || !endState || !bounds || !summary) return;
    if (changed === 0 && countEditableDiffInBounds(startState, endState, bounds) === 0) {
      return;
    }

    if (rawPreviewBuffer.value) {
      const updatedPreview = updatePreviewBufferInBounds(
        rawPreviewBuffer.value,
        endState.continent,
        endState.pathGrid,
        bounds
      );
      if (updatedPreview) {
        rawPreviewBuffer.value = updatedPreview;
      }
    }
    pushDeltaToUndoStack(captureDirtyRectHistoryDelta(startState, endState, bounds, summary));
    refreshDetectedDefects(bounds);
  }

  function cancelActiveBrushStroke(): void {
    const restore = activeStrokeStartState;
    const bounds = activeStrokeDirtyBounds;
    const beforeCancel = getCurrentEditableState();
    clearStrokeState();
    if (!restore) return;

    applyStateToStore(restore, bounds ?? undefined);
    if (bounds) {
      if (beforeCancel) {
        recordManualEditDiff(manualEditTracker, beforeCancel, restore, bounds);
      }
      emitDirtyRectSignal(bounds);
      refreshDetectedDefects(bounds);
    }
  }

  function toggleHealingBrush(force?: boolean): void {
    isHealingBrushActive.value = force !== undefined ? force : !isHealingBrushActive.value;
    if (isHealingBrushActive.value && defectRecords.value.length === 0 && continentMap.value) {
      refreshDetectedDefects();
    }
  }

  function setHealingBrushDomain(domain: HealingDomain): void {
    healingBrushDomain.value = domain;
  }

  function setDefectFilterDomain(domain: HealingDomain): void {
    defectFilterDomain.value = domain;
    activeDefectIndex.value = -1;
  }

  function setBrushMode(mode: BrushMode): void {
    brushMode.value = mode;
  }

  function setBrushShape(shape: BrushShape): void {
    brushShape.value = shape;
  }

  function setBrushSize(size: BrushSizeOption): void {
    brushSize.value = size;
  }

  function stepBrushSize(delta: 1 | -1): void {
    const curIdx = BRUSH_SIZE_OPTIONS.indexOf(brushSize.value);
    const nextIdx = Math.max(0, Math.min(BRUSH_SIZE_OPTIONS.length - 1, curIdx + delta));
    brushSize.value = BRUSH_SIZE_OPTIONS[nextIdx]!;
  }

  function setPaintTarget(target: TerrainPaintTarget): void {
    paintTarget.value = target;
  }

  function setMountainPalette(palette: MountainPalette): void {
    mountainPalette.value = palette;
  }

  function setMountainPolicy(policy: MountainHealPolicy): void {
    mountainPolicy.value = policy;
  }

  function setAutoHealOnPaint(enabled: boolean): void {
    autoHealOnPaint.value = enabled;
  }

  function requestFocusOnGrid(gridX: number, gridY: number, minZoom = MIN_DEFECT_FOCUS_ZOOM): void {
    cameraFocusRevision += 1;
    cameraFocusRequest.value = {
      requestId: cameraFocusRevision,
      gridX,
      gridY,
      minZoom
    };
  }

  function selectDefectByIndex(index: number, focus = true): void {
    const list = filteredDefectRecords.value;
    if (index < 0 || index >= list.length) {
      activeDefectIndex.value = -1;
      return;
    }
    activeDefectIndex.value = index;
    const record = list[index]!;
    if (focus) {
      requestFocusOnGrid(record.x, record.y);
    }
  }

  function stepToDefect(direction: 1 | -1): void {
    const len = filteredDefectRecords.value.length;
    if (len === 0) {
      activeDefectIndex.value = -1;
      return;
    }
    const nextIdx =
      activeDefectIndex.value < 0 || activeDefectIndex.value >= len
        ? direction > 0
          ? 0
          : len - 1
        : (activeDefectIndex.value + direction + len) % len;
    selectDefectByIndex(nextIdx, true);
  }

  function commitIncrementalMutation(
    beforeState: ContinentEditableState,
    afterState: ContinentEditableState,
    dirtyBounds: DirtyTileBounds,
    changedCount: number,
    summary: ContinentHealingSummary
  ): void {
    const wildernessChanged = afterState.wilderness !== beforeState.wilderness;
    const totalModified = changedCount + (wildernessChanged ? 1 : 0);
    if (totalModified === 0) {
      return;
    }

    recordManualEditDiff(manualEditTracker, beforeState, afterState, dirtyBounds);
    applyStateToStore(afterState, dirtyBounds, activeStrokeStartState !== null);
    emitDirtyRectSignal(dirtyBounds);

    if (activeStrokeStartState) {
      activeStrokeDirtyBounds = mergeDirtyBounds(activeStrokeDirtyBounds, dirtyBounds);
      activeStrokeChangedCount += totalModified;
      activeStrokeLastSummary = summary;
      return;
    }

    pushDeltaToUndoStack(
      captureDirtyRectHistoryDelta(beforeState, afterState, dirtyBounds, summary)
    );
    refreshDetectedDefects(dirtyBounds);
  }

  function applyPaintResult(
    beforeState: ContinentEditableState,
    mutation: ContinentPaintMutationResult
  ): ContinentPaintMutationResult {
    const { summary } = mutation;
    const capNotice = mutation.floodCapReached ? ` [límite ${MAX_FLOOD_FILL_CELLS}]` : '';
    lastHealedReport.value = `(${summary.targetX}, ${summary.targetY}) ${summary.targetRole} (${mutation.changedCellCount} tiles)${capNotice}`;

    const afterState: ContinentEditableState = {
      continent: mutation.continent,
      pathGrid: mutation.pathGrid,
      manualPathGrid: mutation.manualPathGrid,
      bridgeGrid: mutation.bridgeGrid,
      wilderness: mutation.wilderness
    };

    commitIncrementalMutation(
      beforeState,
      afterState,
      summary.dirtyBounds,
      mutation.changedCellCount,
      summary
    );

    return mutation;
  }

  function healTileAt(x: number, y: number): ContinentHealingMutationResult | null {
    const beforeState = getCurrentEditableState();
    if (!beforeState) return null;

    const mutation = healContinentAt(beforeState.continent, beforeState.pathGrid, x, y, {
      domain: healingBrushDomain.value,
      radius: brushSizeToRadius(brushSize.value),
      shape: brushShape.value,
      mountainPolicy: mountainPolicy.value,
      pois: pois.value,
      bridgeGrid: beforeState.bridgeGrid,
      manualPathGrid: beforeState.manualPathGrid,
      wilderness: beforeState.wilderness
    });

    const { summary } = mutation;
    lastHealedReport.value = `(${summary.targetX}, ${summary.targetY}) ${summary.targetRole} [${summary.detectedDomain}] -${summary.repairedCount}`;

    const afterState: ContinentEditableState = {
      continent: mutation.continent,
      pathGrid: mutation.pathGrid,
      manualPathGrid: mutation.manualPathGrid ?? beforeState.manualPathGrid,
      bridgeGrid: mutation.bridgeGrid ?? beforeState.bridgeGrid,
      wilderness: mutation.wilderness ?? beforeState.wilderness
    };

    commitIncrementalMutation(
      beforeState,
      afterState,
      summary.dirtyBounds,
      summary.changedCellCount ?? 0,
      summary
    );

    return mutation;
  }

  function paintAt(x: number, y: number): ContinentPaintMutationResult | null {
    const beforeState = getCurrentEditableState();
    if (!beforeState) return null;

    const isElevationStep =
      paintTarget.value === 'elevation_raise' || paintTarget.value === 'elevation_lower';
    const mutation = paintContinentCells(
      { ...beforeState, pois: pois.value },
      [{ x, y }],
      brushConfig.value,
      activeStrokeStartState && isElevationStep
        ? {
            skipFlatIndices: activeElevationStrokeVisited,
            visitedFlatIndicesOut: activeElevationStrokeVisited
          }
        : undefined
    );
    lastStrokeEndPoint.value = { x, y };
    return applyPaintResult(beforeState, mutation);
  }

  function paintLine(from: GridPoint2D, to: GridPoint2D): ContinentPaintMutationResult | null {
    const beforeState = getCurrentEditableState();
    if (!beforeState) return null;

    const mutation = paintContinentLine(
      { ...beforeState, pois: pois.value },
      from,
      to,
      brushConfig.value
    );
    lastStrokeEndPoint.value = to;
    return applyPaintResult(beforeState, mutation);
  }

  function floodFillAt(x: number, y: number): ContinentPaintMutationResult | null {
    const beforeState = getCurrentEditableState();
    if (!beforeState) return null;

    const mutation = floodFillContinentAt(
      { ...beforeState, pois: pois.value },
      x,
      y,
      brushConfig.value
    );
    lastStrokeEndPoint.value = { x, y };
    return applyPaintResult(beforeState, mutation);
  }

  function eyedropAt(x: number, y: number): PaintSampleResult | null {
    const beforeState = getCurrentEditableState();
    if (!beforeState) return null;

    const sample = sampleContinentCellAt({ ...beforeState, pois: pois.value }, x, y);
    lastBrushSample.value = sample;
    paintTarget.value = sample.recommendedTarget;
    mountainPalette.value = sample.recommendedPalette;
    lastHealedReport.value = `Muestra (${sample.x}, ${sample.y}): ${sample.description}`;
    if (brushMode.value === 'eyedropper') {
      brushMode.value = 'paint';
    }
    if (activeTool.value === 'eyedropper') {
      activeTool.value = 'brush';
    }
    return sample;
  }

  function applyBrushToolAt(x: number, y: number): void {
    if (brushMode.value === 'heal') {
      healTileAt(x, y);
      return;
    }
    if (brushMode.value === 'fill') {
      floodFillAt(x, y);
      return;
    }
    if (brushMode.value === 'eyedropper') {
      eyedropAt(x, y);
      return;
    }
    paintAt(x, y);
  }

  function healEntireMapDefects(): void {
    const beforeState = getCurrentEditableState();
    if (!beforeState) return;

    pendingHealAllBeforeState = beforeState;
    clearPendingDebounce();
    resetBusyWorkerIfNeeded();

    const nextJobId = ++currentJobId.value;
    isGenerating.value = true;
    statusLabel.value = 'Sanando mapa...';

    const input = {
      continent: beforeState.continent,
      pathGrid: beforeState.pathGrid,
      manualPathGrid: beforeState.manualPathGrid,
      bridgeGrid: beforeState.bridgeGrid,
      pois: pois.value,
      wilderness: beforeState.wilderness,
      ledges: ledges.value,
      progressionObstacles: progressionObstacles.value,
      microVignettes: microVignettes.value,
      npcs: npcs.value,
      silenceBridgeKeys: silenceBridgeKeys.value,
      portDockBridgeKeys: portDockBridgeKeys.value,
      domain: 'auto' as const,
      mountainPolicy: mountainPolicy.value
    };

    const worker = ensureWorker();
    if (worker) {
      const request: WorkerInboundMessage = {
        type: 'HEAL_ALL_DEFECTS',
        jobId: nextJobId,
        input,
        skipPackedBlit: true
      };
      worker.postMessage(request);
      return;
    }

    const out = executeHealAllWorkerJob(input);
    if (currentJobId.value === nextJobId) {
      applyHealAllResult(out, false);
    }
  }

  interface ExecuteGenerationOptions {
    readonly preserveProjectIdentity?: boolean;
  }

  function executeGenerationNow(options?: ExecuteGenerationOptions): void {
    isBlankProject.value = false;
    activeCanonicalPresetId.value = null;
    officialRasterImageUrl.value = null;
    clearOfficialOrganicFillerState();
    if (!options?.preserveProjectIdentity) {
      activeProjectId.value = null;
      if (!hasCustomProjectName.value) {
        projectName.value = `Región #${seed.value}`;
      }
    }
    clearPendingDebounce();
    resetBusyWorkerIfNeeded();

    const nextJobId = ++currentJobId.value;
    isGenerating.value = true;
    generationPhase.value = 'sculpting';
    generationProgressPercent.value = 0;
    statusLabel.value = `${PHASE_STATUS_LABELS.sculpting}...`;

    const parcelParams: ParcelSliderOverrides = {
      oceanWaterPercentage: oceanWaterPercentage.value,
      mountainPercentage: mountainPercentage.value,
      lakeCount: lakeCount.value,
      poiTargetCount: poiTargetCount.value,
      allowBridges: allowBridges.value,
      ...(climateArchetype.value !== 'auto' ? { climateArchetype: climateArchetype.value } : {})
    };

    const worker = ensureWorker();
    if (worker) {
      const request: WorkerInboundMessage = {
        type: 'LOAD_PARCEL_BOX_PROTOTYPE',
        jobId: nextJobId,
        seed: seed.value,
        size: mapDimension.value,
        params: parcelParams,
        skipPackedBlit: true
      };
      worker.postMessage(request);
      return;
    }

    try {
      const genOut = executeParcelBoxWorkerJob(
        seed.value,
        undefined,
        mapDimension.value,
        parcelParams
      );
      if (currentJobId.value === nextJobId) {
        applyGenerationOutput(genOut, false);
      }
    } catch {
      isGenerating.value = false;
      statusLabel.value = 'Listo';
    }
  }

  function triggerRegenerationDebounced(delay = DEFAULT_DEBOUNCE_DELAY_MS): void {
    pendingManualMapEdits = null;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
    isPendingDebounce.value = true;
    statusLabel.value = 'Preparando...';
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      isPendingDebounce.value = false;
      executeGenerationNow();
    }, delay);
  }

  function randomizeSeed(): void {
    pendingManualMapEdits = null;
    seed.value = Math.floor(Math.random() * MAX_SEED_RANDOM_VALUE);
    triggerRegenerationDebounced(0);
  }

  function updateNodeDragVisualPosition(nodeId: string, svgX: number, svgY: number): void {
    dragVisualPositions.value = {
      ...dragVisualPositions.value,
      [nodeId]: { x: svgX, y: svgY }
    };
  }

  function handleNodeDragEnd(nodeId: string, newGridX: number, newGridY: number): void {
    const nextPositions = { ...dragVisualPositions.value };
    delete nextPositions[nodeId];
    dragVisualPositions.value = nextPositions;
    draggedNodeId.value = null;

    if (!continentMap.value) return;

    const nextJobId = ++currentJobId.value;
    const worker = ensureWorker();

    if (worker) {
      const request: WorkerInboundMessage = {
        type: 'REROUTE_INCIDENT_NODE',
        jobId: nextJobId,
        movedNodeId: nodeId,
        newGridX,
        newGridY,
        continent: continentMap.value,
        nodes: pois.value,
        edges: routes.value,
        allowBridges: allowBridges.value
      };
      worker.postMessage(request);
      return;
    }

    const res = executeRerouteJob({
      jobId: nextJobId,
      movedNodeId: nodeId,
      newGridX,
      newGridY,
      continent: continentMap.value,
      nodes: pois.value,
      edges: routes.value,
      allowBridges: allowBridges.value
    });
    if (currentJobId.value === nextJobId) {
      packedBlit.value = null;
      pois.value = [...res.updatedNodes];
      routes.value = [...res.updatedEdges];
      fullRenderVersion.value += 1;
    }
  }

  function setDisplayMode(mode: ContinentRenderMode): void {
    displayMode.value = mode;
  }

  function selectPOI(id: string | null): void {
    selectedPOIId.value = id;
  }

  function setHoveredPOI(id: string | null): void {
    hoveredPOIId.value = id;
  }

  function selectRoute(id: string | null): void {
    selectedRouteId.value = id;
    if (id) {
      activeRightTab.value = 'inspector';
      if (!isMobileViewport()) {
        isRightPanelCollapsed.value = false;
      }
    }
  }

  function selectUrbanElement(
    el: { readonly type: UrbanElementType; readonly id: string } | null
  ): void {
    selectedUrbanElement.value = el;
  }

  function moveBuildingInPOI(nodeId: string, buildingId: string, x: number, y: number): void {
    const node = pois.value.find((p) => p.id === nodeId);
    if (!node?.urbanLayout) return;
    const b = node.urbanLayout.buildings.find((item) => item.id === buildingId);
    if (!b || (b.x === x && b.y === y)) return;

    const oldBounds: DirtyTileBounds = {
      minX: b.x - 1,
      minY: b.y - 2,
      maxX: b.x + b.width + 1,
      maxY: b.y + b.height + 1
    };
    const dx = x - b.x;
    const dy = y - b.y;
    const mutableBuilding = b as { x: number; y: number; doorX: number; doorY: number };
    mutableBuilding.x = x;
    mutableBuilding.y = y;
    mutableBuilding.doorX += dx;
    mutableBuilding.doorY += dy;

    const newBounds: DirtyTileBounds = {
      minX: x - 1,
      minY: y - 2,
      maxX: x + b.width + 1,
      maxY: y + b.height + 1
    };
    packedBlit.value = null;
    triggerRef(pois);
    emitDirtyRectSignal(mergeDirtyBounds(oldBounds, newBounds) ?? newBounds);
  }

  function movePropInPOI(nodeId: string, propId: string, x: number, y: number): void {
    const node = pois.value.find((p) => p.id === nodeId);
    if (!node?.urbanLayout) return;
    const p = node.urbanLayout.props.find(
      (item) => (item.id ?? `prop_${item.x}_${item.y}`) === propId
    );
    if (!p || (p.x === x && p.y === y)) return;

    const oldBounds: DirtyTileBounds = {
      minX: p.x - 1,
      minY: p.y - 1,
      maxX: p.x + 1,
      maxY: p.y + 1
    };
    (p as { x: number; y: number }).x = x;
    (p as { x: number; y: number }).y = y;
    const newBounds: DirtyTileBounds = {
      minX: x - 1,
      minY: y - 1,
      maxX: x + 1,
      maxY: y + 1
    };
    packedBlit.value = null;
    triggerRef(pois);
    emitDirtyRectSignal(mergeDirtyBounds(oldBounds, newBounds) ?? newBounds);
  }

  function setActiveTool(tool: StudioToolId): void {
    activeTool.value = tool;
    if (tool !== 'select') {
      isPlacingPoiMode.value = false;
    }
    if (tool === 'brush') {
      brushMode.value = 'paint';
      isHealingBrushActive.value = true;
    } else if (tool === 'line') {
      brushMode.value = 'line';
      isHealingBrushActive.value = true;
    } else if (tool === 'fill') {
      brushMode.value = 'fill';
      isHealingBrushActive.value = true;
    } else if (tool === 'eyedropper') {
      brushMode.value = 'eyedropper';
      isHealingBrushActive.value = true;
    } else if (tool === 'heal') {
      brushMode.value = 'heal';
      isHealingBrushActive.value = true;
      if (defectRecords.value.length === 0 && continentMap.value) {
        refreshDetectedDefects();
      }
    } else if (tool === 'eraser') {
      brushMode.value = 'paint';
      paintTarget.value = 'eraser_overlay';
      isHealingBrushActive.value = true;
    } else {
      isHealingBrushActive.value = false;
    }
    if (tool === 'stamp') {
      activeRightTab.value = 'assets';
      isRightPanelCollapsed.value = false;
    }
  }

  function setActiveRightTab(tab: RightPanelTabId): void {
    if (activeRightTab.value === tab && !isRightPanelCollapsed.value) {
      isRightPanelCollapsed.value = true;
      return;
    }
    activeRightTab.value = tab;
    isRightPanelCollapsed.value = false;
  }

  function toggleLayerVisible(layerId: MapLayerId): void {
    const cur = layerConfigs.value[layerId];
    layerConfigs.value = {
      ...layerConfigs.value,
      [layerId]: { ...cur, visible: !cur.visible }
    };
    if (layerId !== 'network') {
      layerRenderVersion.value += 1;
    }
  }

  function toggleLayerLocked(layerId: MapLayerId): void {
    const cur = layerConfigs.value[layerId];
    layerConfigs.value = {
      ...layerConfigs.value,
      [layerId]: { ...cur, locked: !cur.locked }
    };
  }

  function isMobileViewport(): boolean {
    return (
      typeof globalThis.window !== 'undefined' &&
      globalThis.window.innerWidth <= STUDIO_MOBILE_BREAKPOINT_PX
    );
  }

  function selectStampAsset(spec: StampAssetSpec | null): void {
    stampRotationDeg.value = spec?.rotationDeg ?? 0;
    activeStampAsset.value = spec ? { ...spec, rotationDeg: stampRotationDeg.value } : null;
    if (spec) {
      activeTool.value = 'stamp';
      isHealingBrushActive.value = false;
      if (isMobileViewport()) {
        isRightPanelCollapsed.value = true;
      }
    }
  }

  const NEXT_STAMP_ROTATION_DEG: Readonly<Record<AssetRotationDeg, AssetRotationDeg>> = {
    0: 90,
    90: 180,
    180: 270,
    270: 0
  };

  function rotateStampAsset(): void {
    const nextDeg = NEXT_STAMP_ROTATION_DEG[stampRotationDeg.value];
    stampRotationDeg.value = nextDeg;
    const spec = activeStampAsset.value;
    if (!spec) return;
    activeStampAsset.value = {
      ...spec,
      rotationDeg: nextDeg
    };
  }

  function toggleStampFlipX(): void {
    const spec = activeStampAsset.value;
    if (!spec) return;
    activeStampAsset.value = {
      ...spec,
      flipX: !spec.flipX
    };
  }

  function toggleStampFlipY(): void {
    const spec = activeStampAsset.value;
    if (!spec) return;
    activeStampAsset.value = {
      ...spec,
      flipY: !spec.flipY
    };
  }

  function selectEntityAt(gridX: number, gridY: number): SelectedMapEntity | null {
    const world = getCurrentEntityWorld();
    if (!world) return null;
    const hit = hitTestMapEntityAt(world, gridX, gridY, layerConfigs.value);
    selectedEntity.value = hit;
    if (hit) {
      if (hit.kind === 'poi') {
        selectedPOIId.value = hit.poiId;
      } else if (hit.kind === 'building' || hit.kind === 'urban_prop') {
        selectedPOIId.value = hit.poiId;
      }
      activeRightTab.value = 'inspector';
      if (!isMobileViewport()) {
        isRightPanelCollapsed.value = false;
      }
    }
    return hit;
  }

  function clearEntitySelection(): void {
    selectedEntity.value = null;
    selectedUrbanElement.value = null;
  }

  function moveSelectedEntityTo(targetX: number, targetY: number): boolean {
    const world = getCurrentEntityWorld();
    const cur = selectedEntity.value;
    if (!world || !cur) return false;
    const outcome = moveMapEntity(world, cur, targetX, targetY);
    if (!outcome) return false;
    commitEntityMutation(outcome);
    return true;
  }

  function deleteSelectedEntity(): boolean {
    const world = getCurrentEntityWorld();
    const cur = selectedEntity.value;
    if (!world || !cur) return false;
    const outcome = deleteMapEntity(world, cur);
    if (!outcome) return false;
    commitEntityMutation(outcome);
    return true;
  }

  function duplicateSelectedEntity(offsetX = 1, offsetY = 1): boolean {
    const world = getCurrentEntityWorld();
    const cur = selectedEntity.value;
    if (!world || !cur) return false;
    const outcome = duplicateMapEntity(world, cur, offsetX, offsetY);
    if (!outcome) return false;
    commitEntityMutation(outcome);
    return true;
  }

  function rotateSelectedEntity(): boolean {
    const world = getCurrentEntityWorld();
    const cur = selectedEntity.value;
    if (!world || !cur) return false;
    const outcome = rotateMapEntity(world, cur);
    if (!outcome) return false;
    commitEntityMutation(outcome);
    return true;
  }

  function flipSelectedEntity(axis: FlipAxis): boolean {
    const world = getCurrentEntityWorld();
    const cur = selectedEntity.value;
    if (!world || !cur) return false;
    const outcome = flipMapEntity(world, cur, axis);
    if (!outcome) return false;
    commitEntityMutation(outcome);
    return true;
  }

  function stampActiveAssetAt(gridX: number, gridY: number): boolean {
    const world = getCurrentEntityWorld();
    const spec = activeStampAsset.value;
    if (!world || !spec) return false;
    const specWithRotation: StampAssetSpec = {
      ...spec,
      rotationDeg: stampRotationDeg.value
    };
    const outcome = stampAssetOnWorld(world, specWithRotation, gridX, gridY);
    if (!outcome) return false;
    commitEntityMutation(outcome);
    return true;
  }

  function eraseEntityOrOverlayAt(gridX: number, gridY: number): boolean {
    const world = getCurrentEntityWorld();
    if (world) {
      const hit = hitTestMapEntityAt(world, gridX, gridY, layerConfigs.value);
      if (hit && hit.kind !== 'poi') {
        const outcome = deleteMapEntity(world, hit);
        if (outcome) {
          commitEntityMutation(outcome);
          return true;
        }
      }
    }
    paintTarget.value = 'eraser_overlay';
    paintAt(gridX, gridY);
    return true;
  }

  function renameSelectedPoi(nextName: string): boolean {
    const world = getCurrentEntityWorld();
    const poiId =
      selectedEntity.value?.kind === 'poi' ? selectedEntity.value.poiId : selectedPOIId.value;
    if (!world || !poiId) return false;
    const outcome = renamePoiNode(world, poiId, nextName);
    if (!outcome) return false;
    commitEntityMutation(outcome);
    return true;
  }

  function resolveRouteDirtyBounds(edge: RouteEdge): DirtyTileBounds {
    if (edge.waypoints.length > 0) {
      let minX = edge.waypoints[0]!.x;
      let maxX = edge.waypoints[0]!.x;
      let minY = edge.waypoints[0]!.y;
      let maxY = edge.waypoints[0]!.y;
      for (const wp of edge.waypoints) {
        if (wp.x < minX) minX = wp.x;
        if (wp.x > maxX) maxX = wp.x;
        if (wp.y < minY) minY = wp.y;
        if (wp.y > maxY) maxY = wp.y;
      }
      return { minX, minY, maxX, maxY };
    }
    return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }

  function addRouteConnection(
    fromNodeId: string,
    toNodeId: string,
    options?: {
      readonly name?: string;
      readonly routeType?: RouteType;
    }
  ): RouteEdge | null {
    if (!fromNodeId || !toNodeId || fromNodeId === toNodeId) return null;
    const fromPoi = pois.value.find((p) => p.id === fromNodeId);
    const toPoi = pois.value.find((p) => p.id === toNodeId);
    if (!fromPoi || !toPoi) return null;

    const alreadyConnected = routes.value.some(
      (r) =>
        (r.fromNodeId === fromNodeId && r.toNodeId === toNodeId) ||
        (r.fromNodeId === toNodeId && r.toNodeId === fromNodeId)
    );
    if (alreadyConnected) return null;

    const fromX = fromPoi.gridX + Math.floor(fromPoi.footprint.width / 2);
    const fromY = fromPoi.gridY + Math.floor(fromPoi.footprint.height / 2);
    const toX = toPoi.gridX + Math.floor(toPoi.footprint.width / 2);
    const toY = toPoi.gridY + Math.floor(toPoi.footprint.height / 2);
    const distance = Math.max(1, Math.round(Math.hypot(toX - fromX, toY - fromY)));
    const routeType: RouteType = options?.routeType ?? 'road';
    const trimmedName = options?.name?.trim();
    const routeId = `route_manual_${fromPoi.id}_${toPoi.id}_${Temporal.Now.instant().epochMilliseconds}`;

    const newEdge: RouteEdge = {
      id: routeId,
      ...(trimmedName ? { name: trimmedName } : {}),
      fromNodeId: fromPoi.id,
      toNodeId: toPoi.id,
      routeType,
      distance,
      waypoints: [
        { x: fromX, y: fromY },
        { x: toX, y: toY }
      ],
      ...(routeType === 'water_crossing' ? { isWaterCrossing: true, isSeaRoute: true } : {})
    };

    const beforeRoutes = [...routes.value];
    const afterRoutes = [...beforeRoutes, newEdge];
    routes.value = afterRoutes;
    hasEntityOverrides.value = true;

    const bounds = resolveRouteDirtyBounds(newEdge);
    const description = `Conectar ${fromPoi.name} ↔ ${toPoi.name}`;
    lastHealedReport.value = description;
    pushDeltaToUndoStack({
      kind: 'entity_delta',
      bounds,
      description,
      before: { routes: beforeRoutes },
      after: { routes: afterRoutes },
      beforeSelection: selectedEntity.value,
      afterSelection: selectedEntity.value
    });
    return newEdge;
  }

  function deleteRouteById(routeId: string): void {
    const target = routes.value.find((r) => r.id === routeId);
    if (!target) return;

    const beforeRoutes = [...routes.value];
    const afterRoutes = beforeRoutes.filter((r) => r.id !== routeId);
    const beforeMeta = cloneReactive(regionMetadata.value);
    const nextFlags = beforeMeta.territoryFlags.filter(
      (f) => !(f.targetKind === 'route' && f.targetId === routeId)
    );
    const flagsChanged = nextFlags.length !== beforeMeta.territoryFlags.length;
    const nextMeta = flagsChanged ? { ...beforeMeta, territoryFlags: nextFlags } : beforeMeta;

    routes.value = afterRoutes;
    if (flagsChanged) {
      regionMetadata.value = nextMeta;
    }
    if (selectedRouteId.value === routeId) {
      selectedRouteId.value = null;
    }
    hasEntityOverrides.value = true;

    const bounds = resolveRouteDirtyBounds(target);
    const description = target.name ? `Desconectar ruta: ${target.name}` : 'Desconectar ruta';
    lastHealedReport.value = description;
    pushDeltaToUndoStack({
      kind: 'entity_delta',
      bounds,
      description,
      before: { routes: beforeRoutes, ...(flagsChanged ? { regionMetadata: beforeMeta } : {}) },
      after: { routes: afterRoutes, ...(flagsChanged ? { regionMetadata: nextMeta } : {}) },
      beforeSelection: selectedEntity.value,
      afterSelection: selectedEntity.value
    });
  }

  function normalizeRouteGateRule(gate: RouteGateRule | undefined): RouteGateRule | undefined {
    if (!gate || gate.conditions.length === 0) return undefined;
    const trimmedMsg = gate.blockMessage?.trim();
    const normalizedExtras =
      gate.extraObstaclePositions && gate.extraObstaclePositions.length > 0
        ? gate.extraObstaclePositions.map((pos) => ({
            x: Math.round(pos.x),
            y: Math.round(pos.y)
          }))
        : undefined;
    return {
      mode: gate.mode,
      ...(gate.scope ? { scope: gate.scope } : {}),
      conditions: [...gate.conditions],
      ...(trimmedMsg ? { blockMessage: trimmedMsg } : {}),
      ...(gate.obstaclePosition
        ? {
            obstaclePosition: {
              x: Math.round(gate.obstaclePosition.x),
              y: Math.round(gate.obstaclePosition.y)
            }
          }
        : {}),
      ...(normalizedExtras ? { extraObstaclePositions: normalizedExtras } : {})
    };
  }

  function updateRouteGate(routeId: string, gate: RouteGateRule | undefined): void {
    const normalizedGate = normalizeRouteGateRule(gate);
    routes.value = routes.value.map((edge) => {
      if (edge.id !== routeId) return edge;
      const { gate: _prevGate, ...rest } = edge;
      return normalizedGate ? { ...rest, gate: normalizedGate } : rest;
    });
    hasEntityOverrides.value = true;
  }

  function updatePoiFishingOverride(poiId: string, mode: FishingOverrideMode | undefined): void {
    pois.value = pois.value.map((poi) => {
      if (poi.id !== poiId) return poi;
      const { fishingOverride: _prevMode, ...rest } = poi;
      return mode ? { ...rest, fishingOverride: mode } : rest;
    });
    hasEntityOverrides.value = true;
  }

  function updateBuildingGate(
    poiId: string,
    buildingId: string,
    gate: RouteGateRule | undefined
  ): void {
    const normalizedGate = normalizeRouteGateRule(gate);
    pois.value = pois.value.map((poi) => {
      if (poi.id !== poiId || !poi.urbanLayout) return poi;
      const nextBuildings = poi.urbanLayout.buildings.map((b) => {
        if (b.id !== buildingId) return b;
        const { gate: _prevGate, ...rest } = b;
        return normalizedGate ? { ...rest, gate: normalizedGate } : rest;
      });
      return { ...poi, urbanLayout: { ...poi.urbanLayout, buildings: nextBuildings } };
    });
    hasEntityOverrides.value = true;
  }

  function undo(): void {
    const delta = undoStack.value.at(-1);
    if (!delta) return;

    if (isEntityHistoryDelta(delta)) {
      applyEntitySliceSnapshot(delta.before);
      selectedEntity.value = delta.beforeSelection;
      redoStack.value = [...redoStack.value, delta];
      undoStack.value = undoStack.value.slice(0, -1);
      lastHealedReport.value = `Deshacer: ${delta.description}`;
      emitDirtyRectSignal(delta.bounds);
      return;
    }

    const current = getCurrentEditableState();
    if (!current) return;

    const restored = applyDirtyRectHistoryDelta(current, delta, 'undo', pois.value);
    redoStack.value = [...redoStack.value, delta];
    undoStack.value = undoStack.value.slice(0, -1);

    recordManualEditDiff(manualEditTracker, current, restored, delta.bounds);
    applyStateToStore(restored, delta.bounds);
    emitDirtyRectSignal(delta.bounds);
    refreshDetectedDefects(delta.bounds);
  }

  function redo(): void {
    const delta = redoStack.value.at(-1);
    if (!delta) return;

    if (isEntityHistoryDelta(delta)) {
      applyEntitySliceSnapshot(delta.after);
      selectedEntity.value = delta.afterSelection;
      undoStack.value = [...undoStack.value, delta];
      redoStack.value = redoStack.value.slice(0, -1);
      lastHealedReport.value = `Rehacer: ${delta.description}`;
      emitDirtyRectSignal(delta.bounds);
      return;
    }

    const current = getCurrentEditableState();
    if (!current) return;

    const restored = applyDirtyRectHistoryDelta(current, delta, 'redo', pois.value);
    undoStack.value = [...undoStack.value, delta];
    redoStack.value = redoStack.value.slice(0, -1);

    recordManualEditDiff(manualEditTracker, current, restored, delta.bounds);
    applyStateToStore(restored, delta.bounds);
    emitDirtyRectSignal(delta.bounds);
    refreshDetectedDefects(delta.bounds);
  }

  function setProjectName(nextName: string): void {
    const trimmed = nextName.trim();
    projectName.value = trimmed.length > 0 ? trimmed : `Región #${seed.value}`;
    hasCustomProjectName.value = trimmed.length > 0;
  }

  function toggleBoxesAndFlags(force?: boolean): void {
    isEditingBoxesAndFlags.value = force !== undefined ? force : !isEditingBoxesAndFlags.value;
  }

  function setPlacingPoiMode(val: boolean): void {
    isPlacingPoiMode.value = val;
    if (val) {
      activeTool.value = 'select';
      isHealingBrushActive.value = false;
    }
  }

  interface CreateBlankProjectOptions {
    readonly name?: string;
    readonly width?: ParcelBoxWorldSize;
    readonly regionId?: RegionId;
  }

  function createBlankProject(options?: CreateBlankProjectOptions | string): void {
    const opts: CreateBlankProjectOptions =
      typeof options === 'string' ? { name: options } : (options ?? {});
    const resolvedWidth = opts.width ?? mapDimension.value;
    const resolvedName = opts.name?.trim() || 'Nueva Región';
    const resolvedRegionId: RegionId = opts.regionId ?? 'johto';

    clearPendingDebounce();
    resetBusyWorkerIfNeeded();
    currentJobId.value += 1;
    isGenerating.value = false;
    statusLabel.value = 'Listo';
    pendingManualMapEdits = null;
    pendingEntityOverrides = null;
    pendingRegionMetadata = null;
    hasEntityOverrides.value = false;

    mapDimension.value = resolvedWidth;
    projectName.value = resolvedName;
    hasCustomProjectName.value = true;
    isBlankProject.value = true;
    activeCanonicalPresetId.value = null;
    activeProjectId.value = null;
    officialRasterImageUrl.value = null;
    clearOfficialOrganicFillerState();

    const blankContinent = createBlankContinentMap(resolvedWidth, resolvedWidth, 1);
    const emptyPathGrid = createEmptyBooleanGrid(resolvedWidth, resolvedWidth);
    const emptyManualPathGrid = createEmptyBooleanGrid(resolvedWidth, resolvedWidth);
    const emptyBridgeGrid = createEmptyBooleanGrid(resolvedWidth, resolvedWidth);
    const gridX = Math.max(0, Math.floor(resolvedWidth / 2) - 6);
    const gridY = Math.max(0, Math.floor(resolvedWidth / 2) - 5);
    const startTown: POINode = {
      id: 'start_town',
      name: 'Pueblo Inicial',
      type: 'town',
      gridX,
      gridY,
      elevation: 0,
      terrainPreference: 'flat_grass',
      footprint: { width: 12, height: 10 },
      parcelBox: { x: gridX, y: gridY, w: 12, h: 10 }
    };

    continentMap.value = blankContinent;
    wilderness.value = {
      tallGrassGrid: createEmptyBooleanGrid(resolvedWidth, resolvedWidth),
      tallGrassPatches: [],
      trees: [],
      props: []
    };
    pathGrid.value = emptyPathGrid;
    manualPathGrid.value = emptyManualPathGrid;
    bridgeGrid.value = emptyBridgeGrid;
    silenceBridgeKeys.value = undefined;
    portDockBridgeKeys.value = undefined;
    pois.value = [startTown];
    routes.value = [];
    npcs.value = [];
    ledges.value = [];
    progressionObstacles.value = [];
    maritimeRockObstacles.value = [];
    microVignettes.value = [];
    rawPreviewBuffer.value = buildZeroCopyPreviewBuffer(blankContinent, emptyPathGrid);
    packedBlit.value = null;
    resetManualEditTracker(manualEditTracker);
    clearHistoryStacks();
    selectedEntity.value = null;
    selectedPOIId.value = 'start_town';
    selectedRouteId.value = null;
    regionMetadata.value = {
      regionId: resolvedRegionId,
      displayName: resolvedName,
      startNodeId: 'start_town',
      worldPlacement: { offsetX: 0, offsetY: 0 },
      interRegionLinks: [],
      territoryFlags: []
    };
    refreshDetectedDefects();
    fullRenderVersion.value += 1;
  }

  interface SaveCurrentProjectOptions {
    readonly saveAsNew?: boolean;
    readonly name?: string;
  }

  function buildProjectExportPayload(
    overrideId?: string,
    overrideName?: string
  ): ContinentProjectExportPayload {
    const manualMapEdits = buildSerializedManualEdits(manualEditTracker, getCurrentEditableState());
    const collectedRouteGates: Record<DisplayText, RouteGateRule> = {};
    let hasRouteGates = false;
    for (const edge of routes.value) {
      if (edge.gate && edge.gate.conditions.length > 0) {
        collectedRouteGates[edge.id] = edge.gate;
        hasRouteGates = true;
      }
    }
    const collectedPoiFishingOverrides: Record<DisplayText, FishingOverrideMode> = {};
    let hasPoiFishingOverrides = false;
    const collectedBuildingGates: Record<DisplayText, RouteGateRule> = {};
    let hasBuildingGates = false;
    for (const poi of pois.value) {
      if (poi.fishingOverride) {
        collectedPoiFishingOverrides[poi.id] = poi.fishingOverride;
        hasPoiFishingOverrides = true;
      }
      for (const b of poi.urbanLayout?.buildings ?? []) {
        if (b.gate && b.gate.conditions.length > 0) {
          collectedBuildingGates[`${poi.id}::${b.id}`] = b.gate;
          hasBuildingGates = true;
        }
      }
    }
    const entityOverrides: SerializedEntityOverrides | undefined =
      hasEntityOverrides.value || hasRouteGates || hasPoiFishingOverrides || hasBuildingGates
        ? {
            pois: pois.value,
            routes: routes.value,
            ...(wilderness.value
              ? { trees: wilderness.value.trees, wildernessProps: wilderness.value.props }
              : {}),
            npcs: npcs.value,
            ledges: ledges.value,
            maritimeRockObstacles: maritimeRockObstacles.value,
            microVignettes: microVignettes.value,
            ...(hasRouteGates ? { routeGates: collectedRouteGates } : {}),
            ...(hasBuildingGates ? { buildingGates: collectedBuildingGates } : {}),
            ...(hasPoiFishingOverrides ? { poiFishingOverrides: collectedPoiFishingOverrides } : {})
          }
        : undefined;
    const resolvedName = (overrideName ?? projectName.value).trim() || `Región #${seed.value}`;
    return {
      id:
        overrideId ?? (activeProjectId.value || `proj_${Temporal.Now.instant().epochMilliseconds}`),
      name: resolvedName,
      updatedAt: Temporal.Now.instant().epochMilliseconds,
      ...(isBlankProject.value ? { isBlankProject: true } : {}),
      ...(activeCanonicalPresetId.value
        ? { canonicalPresetId: activeCanonicalPresetId.value }
        : {}),
      ...(activeCanonicalPresetId.value === 'kanto_official'
        ? {
            officialFillerMode: officialFillerMode.value,
            officialFillerSeed: officialFillerSeed.value
          }
        : {}),
      seed: seed.value,
      mapDimension: mapDimension.value,
      oceanWaterPercentage: oceanWaterPercentage.value,
      mountainPercentage: mountainPercentage.value,
      lakeCount: lakeCount.value,
      poiTargetCount: poiTargetCount.value,
      allowBridges: allowBridges.value,
      climateArchetype: climateArchetype.value,
      pois: pois.value,
      routes: routes.value,
      ...(manualMapEdits ? { manualMapEdits } : {}),
      ...(entityOverrides ? { entityOverrides } : {}),
      regionMetadata: cloneReactive(regionMetadata.value)
    };
  }

  async function saveCurrentProject(
    options?: SaveCurrentProjectOptions
  ): Promise<StorageMutationResult> {
    const targetId =
      options?.saveAsNew || !activeProjectId.value
        ? `proj_${Temporal.Now.instant().epochMilliseconds}`
        : activeProjectId.value;
    const payload = buildProjectExportPayload(targetId, options?.name);
    const result = await saveProjectToStorageAsync(payload);
    savedProfiles.value = result.profiles;
    if (result.ok) {
      activeProjectId.value = payload.id;
      projectName.value = payload.name;
      hasCustomProjectName.value = false;
    }
    return result;
  }

  async function renameSavedProject(id: string, nextName: string): Promise<StorageMutationResult> {
    const result = await renameProjectInStorageAsync(id, nextName);
    savedProfiles.value = result.profiles;
    if (result.ok && activeProjectId.value === id) {
      projectName.value = nextName.trim();
      hasCustomProjectName.value = false;
    }
    return result;
  }

  async function deleteSavedProject(id: string): Promise<StorageMutationResult> {
    const result = await deleteProjectFromStorageAsync(id);
    savedProfiles.value = result.profiles;
    if (result.ok && activeProjectId.value === id) {
      activeProjectId.value = null;
    }
    return result;
  }

  function applyImportedProjectSettings(project: ContinentProjectExportPayload): void {
    if (project.isBlankProject) {
      createBlankProject({
        name: project.name,
        width: normalizeParcelWorldSize(project.mapDimension),
        regionId: project.regionMetadata?.regionId ?? 'johto'
      });
      activeProjectId.value = project.id;
      pois.value = [...project.pois];
      routes.value = [...project.routes];
      if (project.entityOverrides) {
        applyEntityOverridesToState(project.entityOverrides);
      }
      if (project.manualMapEdits) {
        const baseState = getCurrentEditableState();
        if (baseState) {
          const applied = applySerializedManualEditsToState(
            { ...baseState, pois: pois.value },
            project.manualMapEdits
          );
          applyStateToStore(applied, applied.dirtyBounds);
          const rehydratedState = getCurrentEditableState();
          if (rehydratedState) {
            recordManualEditDiff(
              manualEditTracker,
              baseState,
              rehydratedState,
              applied.dirtyBounds
            );
          }
        }
      }
      if (project.regionMetadata) {
        regionMetadata.value = cloneReactive(project.regionMetadata);
      }
      fullRenderVersion.value += 1;
      refreshDetectedDefects();
      return;
    }

    if (project.canonicalPresetId) {
      pendingRegionMetadata = project.regionMetadata ?? null;
      if (project.canonicalPresetId === 'kanto_official') {
        officialFillerMode.value = project.officialFillerMode ?? DEFAULT_OFFICIAL_KANTO_FILLER_MODE;
        officialFillerSeed.value = project.officialFillerSeed ?? DEFAULT_OFFICIAL_KANTO_FILLER_SEED;
      }
      loadCanonicalPreset(project.canonicalPresetId, {
        manualMapEdits: project.manualMapEdits ?? null,
        entityOverrides: project.entityOverrides ?? null,
        projectNameOverride: project.name,
        preserveActiveProjectId: true
      });
      return;
    }
    projectName.value = project.name;
    hasCustomProjectName.value = false;
    seed.value = project.seed;
    mapDimension.value = normalizeParcelWorldSize(project.mapDimension);
    oceanWaterPercentage.value = project.oceanWaterPercentage;
    mountainPercentage.value = project.mountainPercentage;
    lakeCount.value = project.lakeCount;
    poiTargetCount.value = project.poiTargetCount;
    allowBridges.value = project.allowBridges;
    climateArchetype.value = project.climateArchetype ?? 'auto';
    pois.value = [...project.pois];
    routes.value = [...project.routes];
    pendingManualMapEdits = project.manualMapEdits ?? null;
    pendingEntityOverrides = project.entityOverrides ?? null;
    pendingRegionMetadata = project.regionMetadata ?? null;
    executeGenerationNow({ preserveProjectIdentity: true });
  }

  async function loadProject(id: string): Promise<boolean> {
    const project = await loadProjectFromStorageAsync(id);
    if (!project) return false;
    activeProjectId.value = project.id;
    applyImportedProjectSettings(project);
    return true;
  }

  function exportProjectJson(): string {
    return serializeProjectJson(buildProjectExportPayload());
  }

  function importProjectJson(content: string): boolean {
    const parsed = parseProjectJson(content);
    if (!parsed) return false;
    activeProjectId.value = null;
    applyImportedProjectSettings(parsed);
    return true;
  }

  interface LoadPresetOptions {
    readonly manualMapEdits?: SerializedContinentManualEdits | null;
    readonly entityOverrides?: SerializedEntityOverrides | null;
    readonly projectNameOverride?: string;
    readonly preserveActiveProjectId?: boolean;
    readonly officialRasterLayers?: OfficialKantoRasterLayers;
  }

  function loadCanonicalPreset(
    presetId: CanonicalPresetId = 'kanto',
    options?: LoadPresetOptions
  ): void {
    const meta = CANONICAL_PRESET_METADATA[presetId];
    isBlankProject.value = false;
    activeCanonicalPresetId.value = presetId;
    officialRasterImageUrl.value =
      presetId === 'kanto_official' ? OFFICIAL_KANTO_RASTER_IMAGE_URL : null;
    if (!options?.preserveActiveProjectId) {
      activeProjectId.value = null;
    }
    pendingManualMapEdits = options?.manualMapEdits ?? null;
    pendingEntityOverrides = options?.entityOverrides ?? null;
    clearPendingDebounce();
    resetBusyWorkerIfNeeded();

    seed.value = meta.seed;
    mapDimension.value = meta.size;
    projectName.value = options?.projectNameOverride ?? meta.displayName;
    hasCustomProjectName.value = false;

    const nextJobId = ++currentJobId.value;
    isGenerating.value = true;
    generationPhase.value = 'sculpting';
    generationProgressPercent.value = 0;
    statusLabel.value =
      presetId === 'kanto_official'
        ? 'Cargando Kanto Oficial FireRed...'
        : `${PHASE_STATUS_LABELS.sculpting}...`;

    if (presetId === 'kanto_official') {
      const compileOpts = {
        fillerMode: officialFillerMode.value,
        fillerSeed: officialFillerSeed.value
      };
      if (options?.officialRasterLayers) {
        try {
          cachedOfficialRasterLayers = options.officialRasterLayers;
          const genOut = compileOfficialKantoWorld(options.officialRasterLayers, compileOpts);
          if (currentJobId.value === nextJobId) {
            cachedOfficialOriginalPreviewBuffer = genOut.originalPreviewBuffer;
            applyOfficialOrganicFillerResult(genOut.organicFiller);
            applyGenerationOutput(genOut, false);
          }
        } finally {
          if (currentJobId.value === nextJobId) {
            isGenerating.value = false;
          }
        }
        return;
      }

      void loadAndCompileOfficialKantoWorld(compileOpts)
        .then((genOut) => {
          if (currentJobId.value === nextJobId) {
            cachedOfficialOriginalPreviewBuffer = genOut.originalPreviewBuffer;
            applyOfficialOrganicFillerResult(genOut.organicFiller);
            applyGenerationOutput(genOut, false);
          }
        })
        .catch((err: unknown) => {
          console.error('[RegionalContinentStudio] Failed to load official Kanto map:', err);
          if (currentJobId.value === nextJobId) {
            isGenerating.value = false;
            statusLabel.value = 'Listo';
          }
        });
      return;
    }

    clearOfficialOrganicFillerState();

    const worker = ensureWorker();
    if (worker) {
      const request: WorkerInboundMessage = {
        type: 'LOAD_CANONICAL_PRESET',
        jobId: nextJobId,
        presetId,
        seed: meta.seed,
        skipPackedBlit: true
      };
      worker.postMessage(request);
      return;
    }

    try {
      const genOut = executePresetWorkerJob(presetId, meta.seed);
      if (currentJobId.value === nextJobId) {
        applyGenerationOutput(genOut, false);
      }
    } finally {
      if (currentJobId.value === nextJobId) {
        isGenerating.value = false;
      }
    }
  }

  function recomputeActiveZoneGrid(): void {
    const cont = continentMap.value;
    if (!cont || pois.value.length === 0) {
      activeZoneGrid.value = null;
      return;
    }
    if (activeCanonicalPresetId.value === 'kanto_official') {
      activeZoneGrid.value = buildOfficialKantoZoneGrid();
      return;
    }
    try {
      const graph = buildAdventureWorldGraph({
        mapKey: activeCanonicalPresetId.value ?? regionMetadata.value.regionId,
        continent: cont,
        pois: pois.value,
        routes: routes.value,
        bridgeGrid: bridgeGrid.value,
        pathGrid: pathGrid.value,
        manualPathGrid: manualPathGrid.value,
        maritimeRockObstacles: maritimeRockObstacles.value,
        wilderness: wilderness.value,
        ledges: ledges.value,
        progressionObstacles: progressionObstacles.value,
        microVignettes: microVignettes.value,
        npcs: npcs.value
      });
      activeZoneGrid.value = buildRegionZoneGridFromGraph({
        width: cont.width,
        height: cont.height,
        pois: pois.value,
        routes: routes.value,
        nodes: graph.nodes
      }).zoneGrid;
    } catch (err: unknown) {
      console.warn('[ContinentStudio] Failed to compute zone grid:', err);
      activeZoneGrid.value = null;
    }
  }

  watch([fullRenderVersion, pois, routes], () => {
    recomputeActiveZoneGrid();
  });

  function pushRegionSnapshotDelta(
    before: EntityWorldSliceSnapshot,
    after: EntityWorldSliceSnapshot,
    bounds: DirtyTileBounds,
    description: string,
    beforeSelection: SelectedMapEntity | null = selectedEntity.value
  ): void {
    hasEntityOverrides.value = true;
    lastHealedReport.value = description;
    pushDeltaToUndoStack({
      kind: 'entity_delta',
      bounds,
      description,
      before,
      after,
      beforeSelection,
      afterSelection: selectedEntity.value
    });
    emitDirtyRectSignal(bounds);
  }

  function createPoiAt(x: number, y: number, options?: CreatePoiNodeOptions): POINode | null {
    const cont = continentMap.value;
    if (!cont) return null;
    const newPoi = createPoiNode(pois.value, x, y, cont.width, cont.height, options);
    const beforePois = [...pois.value];
    const afterPois = [...beforePois, newPoi];
    pois.value = afterPois;
    selectedPOIId.value = newPoi.id;
    selectedRouteId.value = null;
    isPlacingPoiMode.value = false;
    activeRightTab.value = 'inspector';
    if (!isMobileViewport()) {
      isRightPanelCollapsed.value = false;
    }
    const bounds: DirtyTileBounds = {
      minX: newPoi.gridX,
      minY: newPoi.gridY,
      maxX: Math.min(cont.width - 1, newPoi.gridX + newPoi.footprint.width),
      maxY: Math.min(cont.height - 1, newPoi.gridY + newPoi.footprint.height)
    };
    pushRegionSnapshotDelta(
      { pois: beforePois },
      { pois: afterPois },
      bounds,
      `Crear POI "${newPoi.name}"`
    );
    return newPoi;
  }

  function deletePoiById(poiId: string): boolean {
    if (pois.value.length <= 1) {
      lastHealedReport.value = 'Error: debe permanecer al menos 1 POI en la región.';
      return false;
    }
    const outcome = deletePoiNode(pois.value, routes.value, poiId);
    if (!outcome) return false;
    const cont = continentMap.value;
    const worldW = cont?.width ?? mapDimension.value;
    const worldH = cont?.height ?? mapDimension.value;
    const beforePois = [...pois.value];
    const beforeRoutes = [...routes.value];
    const beforeMeta = cloneReactive(regionMetadata.value);

    const targetFlagId = resolvePoiTerritoryFlagTargetId(outcome.removedPoi);
    const stillHasFlagOwner = outcome.nextPois.some(
      (p) => resolvePoiTerritoryFlagTargetId(p) === targetFlagId
    );
    const nextFlags = beforeMeta.territoryFlags.filter((flag) => {
      if (flag.targetKind === 'route' && outcome.removedRouteIds.has(flag.targetId)) {
        return false;
      }
      if (flag.targetKind === 'poi' && !stillHasFlagOwner && flag.targetId === targetFlagId) {
        return false;
      }
      return true;
    });
    const nextLinks = beforeMeta.interRegionLinks.filter((l) => l.fromNodeId !== poiId);
    const nextStartNodeId =
      beforeMeta.startNodeId === poiId
        ? (outcome.nextPois[0]?.id ?? 'start_town')
        : beforeMeta.startNodeId;
    const nextMeta: StudioRegionMetadata = {
      ...beforeMeta,
      startNodeId: nextStartNodeId,
      interRegionLinks: nextLinks,
      territoryFlags: nextFlags
    };

    const beforeSelection = selectedEntity.value;
    pois.value = [...outcome.nextPois];
    routes.value = [...outcome.nextRoutes];
    regionMetadata.value = nextMeta;
    if (selectedPOIId.value === poiId) {
      selectedPOIId.value = outcome.nextPois[0]?.id ?? null;
    }
    if (selectedRouteId.value && outcome.removedRouteIds.has(selectedRouteId.value)) {
      selectedRouteId.value = null;
    }
    if (
      beforeSelection &&
      ((beforeSelection.kind === 'poi' && beforeSelection.poiId === poiId) ||
        ((beforeSelection.kind === 'building' || beforeSelection.kind === 'urban_prop') &&
          beforeSelection.poiId === poiId) ||
        (beforeSelection.kind === 'territory_flag' &&
          ((beforeSelection.targetKind === 'poi' &&
            !stillHasFlagOwner &&
            beforeSelection.targetId === targetFlagId) ||
            (beforeSelection.targetKind === 'route' &&
              outcome.removedRouteIds.has(beforeSelection.targetId)))))
    ) {
      selectedEntity.value = null;
    }

    const bounds: DirtyTileBounds = {
      minX: Math.max(0, outcome.removedPoi.gridX - 2),
      minY: Math.max(0, outcome.removedPoi.gridY - 2),
      maxX: Math.min(worldW - 1, outcome.removedPoi.gridX + outcome.removedPoi.footprint.width + 2),
      maxY: Math.min(worldH - 1, outcome.removedPoi.gridY + outcome.removedPoi.footprint.height + 2)
    };
    pushRegionSnapshotDelta(
      { pois: beforePois, routes: beforeRoutes, regionMetadata: beforeMeta },
      { pois: outcome.nextPois, routes: outcome.nextRoutes, regionMetadata: nextMeta },
      bounds,
      `Eliminar POI "${outcome.removedPoi.name}"`,
      beforeSelection
    );
    return true;
  }

  function updatePoiMetadataAction(
    poiId: string,
    patch: UpdatePoiMetadataPatch
  ): { readonly status: 'ok' | 'error'; readonly errorMessage?: string } {
    const res = updatePoiMetadata(pois.value, routes.value, poiId, patch);
    if (res.status !== 'ok') {
      lastHealedReport.value = res.errorMessage;
      return res;
    }
    const beforeSelection = selectedEntity.value;
    const beforePois = [...pois.value];
    const beforeRoutes = [...routes.value];
    const beforeMeta = cloneReactive(regionMetadata.value);
    let nextMeta = beforeMeta;
    if (res.renamedFrom && res.renamedTo) {
      const oldId = res.renamedFrom;
      const newId = res.renamedTo;
      nextMeta = {
        ...beforeMeta,
        startNodeId: beforeMeta.startNodeId === oldId ? newId : beforeMeta.startNodeId,
        interRegionLinks: beforeMeta.interRegionLinks.map((link) =>
          link.fromNodeId === oldId ? { ...link, fromNodeId: newId } : link
        ),
        territoryFlags: beforeMeta.territoryFlags.map((flag) =>
          flag.targetKind === 'poi' && flag.targetId === oldId ? { ...flag, targetId: newId } : flag
        )
      };
      if (selectedPOIId.value === oldId) {
        selectedPOIId.value = newId;
      }
      if (beforeSelection) {
        if (
          (beforeSelection.kind === 'poi' ||
            beforeSelection.kind === 'building' ||
            beforeSelection.kind === 'urban_prop') &&
          beforeSelection.poiId === oldId
        ) {
          selectedEntity.value = { ...beforeSelection, poiId: newId };
        } else if (
          beforeSelection.kind === 'territory_flag' &&
          beforeSelection.targetKind === 'poi' &&
          beforeSelection.targetId === oldId
        ) {
          selectedEntity.value = { ...beforeSelection, targetId: newId };
        }
      }
    }

    pois.value = [...res.nextPois];
    routes.value = [...res.nextRoutes];
    regionMetadata.value = nextMeta;
    const edited = res.nextPois.find((p) => p.id === (res.renamedTo ?? poiId));
    const bounds: DirtyTileBounds = edited
      ? {
          minX: edited.gridX,
          minY: edited.gridY,
          maxX: edited.gridX + edited.footprint.width,
          maxY: edited.gridY + edited.footprint.height
        }
      : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    pushRegionSnapshotDelta(
      { pois: beforePois, routes: beforeRoutes, regionMetadata: beforeMeta },
      { pois: res.nextPois, routes: res.nextRoutes, regionMetadata: nextMeta },
      bounds,
      `Actualizar POI "${edited?.name ?? poiId}"`,
      beforeSelection
    );
    return { status: 'ok' };
  }

  function updatePoiParcelBoxes(
    poiId: string,
    boxes: readonly ParcelBoxRect[],
    primaryBox?: ParcelBoxRect
  ): boolean {
    const existing = pois.value.find((p) => p.id === poiId);
    if (!existing) return false;
    const beforePois = [...pois.value];
    const resolvedPrimary = primaryBox ?? boxes[0];
    const afterPois = beforePois.map((poi) => {
      if (poi.id !== poiId) return poi;
      const { parcelBox: _prevBox, parcelBoxes: _prevBoxes, ...rest } = poi;
      return {
        ...rest,
        ...(resolvedPrimary ? { parcelBox: resolvedPrimary } : {}),
        ...(boxes.length > 0 ? { parcelBoxes: [...boxes] } : {})
      };
    });
    pois.value = afterPois;
    pushRegionSnapshotDelta(
      { pois: beforePois },
      { pois: afterPois },
      {
        minX: existing.gridX,
        minY: existing.gridY,
        maxX: existing.gridX + existing.footprint.width,
        maxY: existing.gridY + existing.footprint.height
      },
      `Actualizar cajas de ${existing.name}`
    );
    return true;
  }

  interface UpdateRouteMetadataPatch {
    readonly name?: DisplayText;
    readonly routeType?: RouteType;
    readonly routeNumber?: number | undefined;
    readonly isSeaRoute?: boolean;
    readonly isWaterCrossing?: boolean;
    readonly isOneWayForward?: boolean;
    readonly fishingOverride?: FishingOverrideMode | undefined;
  }

  function updateRouteMetadata(routeId: string, patch: UpdateRouteMetadataPatch): boolean {
    const existing = routes.value.find((r) => r.id === routeId);
    if (!existing) return false;
    const beforeRoutes = [...routes.value];
    const afterRoutes = beforeRoutes.map((edge) => {
      if (edge.id !== routeId) return edge;
      const {
        name: _prevName,
        routeNumber: _prevRouteNumber,
        fishingOverride: _prevFishing,
        ...restEdge
      } = edge;
      const trimmedName = 'name' in patch ? patch.name?.trim() : edge.name;
      const nextRouteNumber =
        'routeNumber' in patch
          ? patch.routeNumber !== undefined && Number.isFinite(patch.routeNumber)
            ? Math.max(1, Math.round(patch.routeNumber))
            : undefined
          : edge.routeNumber;
      const nextFishingOverride =
        'fishingOverride' in patch ? patch.fishingOverride : edge.fishingOverride;

      const updated: RouteEdge = {
        ...restEdge,
        ...(trimmedName ? { name: trimmedName } : {}),
        ...(nextRouteNumber !== undefined ? { routeNumber: nextRouteNumber } : {}),
        ...(nextFishingOverride ? { fishingOverride: nextFishingOverride } : {}),
        ...(patch.isSeaRoute !== undefined ? { isSeaRoute: patch.isSeaRoute } : {}),
        ...(patch.isWaterCrossing !== undefined ? { isWaterCrossing: patch.isWaterCrossing } : {}),
        ...(patch.isOneWayForward !== undefined ? { isOneWayForward: patch.isOneWayForward } : {}),
        ...(patch.routeType !== undefined ? { routeType: patch.routeType } : {})
      };
      return updated;
    });
    routes.value = afterRoutes;
    pushRegionSnapshotDelta(
      { routes: beforeRoutes },
      { routes: afterRoutes },
      resolveRouteDirtyBounds(existing),
      `Actualizar ruta ${existing.name ?? routeId}`
    );
    return true;
  }

  function updateRouteWaypoints(routeId: string, waypoints: readonly RouteWaypoint[]): boolean {
    const existing = routes.value.find((r) => r.id === routeId);
    if (!existing || waypoints.length < 2) return false;
    const cont = continentMap.value;
    const maxW = cont?.width ?? mapDimension.value;
    const maxH = cont?.height ?? mapDimension.value;
    const cleaned = waypoints.map((pt) => ({
      x: Math.max(0, Math.min(maxW - 1, Math.round(pt.x))),
      y: Math.max(0, Math.min(maxH - 1, Math.round(pt.y)))
    }));
    let totalDist = 0;
    for (let i = 1; i < cleaned.length; i += 1) {
      const prev = cleaned[i - 1]!;
      const cur = cleaned[i]!;
      totalDist += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    }
    const distance = Math.max(1, Math.round(totalDist));
    const beforeRoutes = [...routes.value];
    const afterRoutes = beforeRoutes.map((edge) =>
      edge.id === routeId ? { ...edge, waypoints: cleaned, distance } : edge
    );
    routes.value = afterRoutes;
    pushRegionSnapshotDelta(
      { routes: beforeRoutes },
      { routes: afterRoutes },
      resolveRouteDirtyBounds(existing),
      `Editar waypoints de ${existing.name ?? routeId}`
    );
    return true;
  }

  function updateRouteParcelBoxes(routeId: string, boxes: readonly ParcelBoxRect[]): boolean {
    const existing = routes.value.find((r) => r.id === routeId);
    if (!existing) return false;
    const beforeRoutes = [...routes.value];
    const afterRoutes = beforeRoutes.map((edge) => {
      if (edge.id !== routeId) return edge;
      const { parcelBoxes: _prevBoxes, ...rest } = edge;
      return boxes.length > 0 ? { ...rest, parcelBoxes: [...boxes] } : rest;
    });
    routes.value = afterRoutes;
    pushRegionSnapshotDelta(
      { routes: beforeRoutes },
      { routes: afterRoutes },
      resolveRouteDirtyBounds(existing),
      `Actualizar cajas de ruta ${existing.name ?? routeId}`
    );
    return true;
  }

  function upsertTerritoryFlag(
    targetKind: TerritoryFlagTargetKind,
    targetId: DisplayText,
    tile: RouteWaypoint
  ): boolean {
    const cont = continentMap.value;
    const maxW = cont?.width ?? mapDimension.value;
    const maxH = cont?.height ?? mapDimension.value;
    const clampedTile: RouteWaypoint = {
      x: clampFloatCoord(tile.x, 0, maxW),
      y: clampFloatCoord(tile.y, 0, maxH)
    };
    const beforeMeta = cloneReactive(regionMetadata.value);
    const exists = beforeMeta.territoryFlags.some(
      (f) => f.targetKind === targetKind && f.targetId === targetId
    );
    const nextFlags: readonly TerritoryFlagEntry[] = exists
      ? beforeMeta.territoryFlags.map((f) =>
          f.targetKind === targetKind && f.targetId === targetId ? { ...f, tile: clampedTile } : f
        )
      : [...beforeMeta.territoryFlags, { targetKind, targetId, tile: clampedTile }];
    const nextMeta: StudioRegionMetadata = { ...beforeMeta, territoryFlags: nextFlags };
    regionMetadata.value = nextMeta;
    const bx = Math.max(0, Math.min(maxW - 1, Math.floor(clampedTile.x)));
    const by = Math.max(0, Math.min(maxH - 1, Math.floor(clampedTile.y)));
    pushRegionSnapshotDelta(
      { regionMetadata: beforeMeta },
      { regionMetadata: nextMeta },
      { minX: bx, minY: by, maxX: bx, maxY: by },
      `Bandera ${targetId} en (${clampedTile.x}, ${clampedTile.y})`
    );
    return true;
  }

  function removeTerritoryFlag(
    targetKind: TerritoryFlagTargetKind,
    targetId: DisplayText
  ): boolean {
    const beforeMeta = cloneReactive(regionMetadata.value);
    const nextFlags = beforeMeta.territoryFlags.filter(
      (f) => !(f.targetKind === targetKind && f.targetId === targetId)
    );
    if (nextFlags.length === beforeMeta.territoryFlags.length) return false;
    const beforeSelection = selectedEntity.value;
    const nextMeta: StudioRegionMetadata = { ...beforeMeta, territoryFlags: nextFlags };
    regionMetadata.value = nextMeta;
    if (
      beforeSelection?.kind === 'territory_flag' &&
      beforeSelection.targetKind === targetKind &&
      beforeSelection.targetId === targetId
    ) {
      selectedEntity.value = null;
    }
    pushRegionSnapshotDelta(
      { regionMetadata: beforeMeta },
      { regionMetadata: nextMeta },
      { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      `Quitar bandera ${targetId}`,
      beforeSelection
    );
    return true;
  }

  interface UpdateRegionSettingsPatch {
    readonly regionId?: RegionId;
    readonly displayName?: DisplayText;
    readonly startNodeId?: DisplayText;
    readonly worldPlacement?: RegionWorldPlacement;
  }

  function updateRegionSettings(patch: UpdateRegionSettingsPatch): void {
    const beforeMeta = cloneReactive(regionMetadata.value);
    const nextLinks =
      patch.regionId && patch.regionId !== beforeMeta.regionId
        ? beforeMeta.interRegionLinks.filter((l) => l.toRegionId !== patch.regionId)
        : beforeMeta.interRegionLinks;
    const nextMeta: StudioRegionMetadata = {
      ...beforeMeta,
      ...(patch.regionId !== undefined ? { regionId: patch.regionId } : {}),
      ...(patch.displayName !== undefined ? { displayName: patch.displayName } : {}),
      ...(patch.startNodeId !== undefined ? { startNodeId: patch.startNodeId } : {}),
      ...(patch.worldPlacement !== undefined ? { worldPlacement: patch.worldPlacement } : {}),
      interRegionLinks: nextLinks
    };
    regionMetadata.value = nextMeta;
    pushRegionSnapshotDelta(
      { regionMetadata: beforeMeta },
      { regionMetadata: nextMeta },
      { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      'Actualizar configuración regional'
    );
  }

  function upsertInterRegionLink(link: StudioInterRegionLinkDraft): boolean {
    const beforeMeta = cloneReactive(regionMetadata.value);
    const exists = beforeMeta.interRegionLinks.some((l) => l.id === link.id);
    const nextLinks = exists
      ? beforeMeta.interRegionLinks.map((l) => (l.id === link.id ? link : l))
      : [...beforeMeta.interRegionLinks, link];
    const nextMeta: StudioRegionMetadata = { ...beforeMeta, interRegionLinks: nextLinks };
    regionMetadata.value = nextMeta;
    pushRegionSnapshotDelta(
      { regionMetadata: beforeMeta },
      { regionMetadata: nextMeta },
      { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      `Guardar enlace interregional "${link.label}"`
    );
    return true;
  }

  function deleteInterRegionLink(linkId: DisplayText): boolean {
    const beforeMeta = cloneReactive(regionMetadata.value);
    const nextLinks = beforeMeta.interRegionLinks.filter((l) => l.id !== linkId);
    if (nextLinks.length === beforeMeta.interRegionLinks.length) return false;
    const nextMeta: StudioRegionMetadata = { ...beforeMeta, interRegionLinks: nextLinks };
    regionMetadata.value = nextMeta;
    pushRegionSnapshotDelta(
      { regionMetadata: beforeMeta },
      { regionMetadata: nextMeta },
      { minX: 0, minY: 0, maxX: 0, maxY: 0 },
      `Eliminar enlace interregional "${linkId}"`
    );
    return true;
  }

  function compileCurrentRegionPackage(): RegionPackage {
    const cont = continentMap.value;
    if (!cont) {
      throw new Error('[ContinentStudio] No hay mapa cargado para compilar RegionPackage.');
    }
    const meta = regionMetadata.value;
    const graph = buildAdventureWorldGraph({
      mapKey: activeCanonicalPresetId.value ?? meta.regionId,
      continent: cont,
      pois: pois.value,
      routes: routes.value,
      bridgeGrid: bridgeGrid.value,
      pathGrid: pathGrid.value,
      manualPathGrid: manualPathGrid.value,
      maritimeRockObstacles: maritimeRockObstacles.value,
      wilderness: wilderness.value,
      ledges: ledges.value,
      progressionObstacles: progressionObstacles.value,
      microVignettes: microVignettes.value,
      npcs: npcs.value
    });

    const isOfficialKanto = activeCanonicalPresetId.value === 'kanto_official';
    const compiledZones = isOfficialKanto
      ? (() => {
          const zg = buildOfficialKantoZoneGrid();
          return {
            zoneGrid: zg,
            zoneBindings: buildOfficialKantoZoneBindings(graph.nodes, zg.cells)
          };
        })()
      : buildRegionZoneGridFromGraph({
          width: cont.width,
          height: cont.height,
          pois: pois.value,
          routes: routes.value,
          nodes: graph.nodes
        });
    activeZoneGrid.value = compiledZones.zoneGrid;

    const territoryFlagsByNodeId = resolveTerritoryFlagsMapForGraph(
      graph.nodes,
      meta.territoryFlags
    );

    const pkg = buildRegionPackageFromAdventureGraph({
      graph,
      regionId: meta.regionId,
      displayName: meta.displayName,
      startNodeId: meta.startNodeId,
      mapAssetId: isOfficialKanto ? 'kanto_official_ground' : `${meta.regionId}_ground`,
      widthTiles: cont.width,
      heightTiles: cont.height,
      worldPlacement: meta.worldPlacement,
      interRegionLinks: meta.interRegionLinks,
      territoryFlagsByNodeId,
      zoneGrid: compiledZones.zoneGrid,
      zoneBindings: compiledZones.zoneBindings,
      resolveMapRouteId: (node) =>
        node.mapRouteIdOverride !== undefined
          ? node.mapRouteIdOverride
          : resolveCroquisNodeToMapRouteId(node.id)
    });
    return parseRegionPackage(pkg);
  }

  function exportRegionPackageJson():
    | { readonly status: 'ok'; readonly json: string; readonly filename: string }
    | { readonly status: 'error'; readonly errorMessage: string } {
    try {
      const pkg = compileCurrentRegionPackage();
      return {
        status: 'ok',
        json: `${JSON.stringify(pkg, null, 2)}\n`,
        filename: `${pkg.regionId}_package.json`
      };
    } catch (err) {
      return {
        status: 'error',
        errorMessage: err instanceof Error ? err.message : String(err)
      };
    }
  }

  return {
    // Sliders & State
    seed,
    mapDimension,
    oceanWaterPercentage,
    mountainPercentage,
    lakeCount,
    poiTargetCount,
    allowBridges,
    climateArchetype,
    displayMode,
    showBoxModeNetworkOverlay,
    isGenerating,
    isRenderingTiles,
    isBusy,
    generationPhase,
    generationProgressPercent,
    statusLabel,
    selectedPOIId,
    hoveredPOIId,
    selectedRouteId,
    draggedNodeId,
    dragVisualPositions,
    currentJobId,
    selectedUrbanElement,
    projectName,
    activeProjectId,
    activeCanonicalPresetId,
    officialRasterImageUrl,
    officialFillerMode,
    officialFillerSeed,
    officialPreservationMask,
    officialBackdrop,
    officialFillerTrees,
    officialFillerProps,
    isBlankProject,
    isEditingBoxesAndFlags,
    isPlacingPoiMode,
    regionMetadata,
    activeZoneGrid,
    savedProfiles,
    undoStack,
    redoStack,
    canUndo,
    canRedo,
    activeTool,
    activeRightTab,
    isRightPanelCollapsed,
    layerConfigs,
    layerVisibility,
    layerRenderVersion,
    selectedEntity,
    activeStampAsset,
    stampRotationDeg,
    isHealingBrushActive,
    healingBrushDomain,
    brushMode,
    brushShape,
    brushSize,
    paintTarget,
    mountainPalette,
    mountainPolicy,
    autoHealOnPaint,
    brushConfig,
    lastHealedReport,
    lastBrushSample,
    lastStrokeEndPoint,
    defectRecords,
    detectedDefectCount,
    defectFilterDomain,
    defectCountsByDomain,
    filteredDefectRecords,
    activeDefectIndex,
    activeDefect,
    cameraFocusRequest,
    fullRenderVersion,
    lastDirtyRectUpdate,

    // Data
    continentMap,
    pois,
    routes,
    pathGrid,
    manualPathGrid,
    bridgeGrid,
    silenceBridgeKeys,
    portDockBridgeKeys,
    maritimeRockObstacles,
    wilderness,
    ledges,
    progressionObstacles,
    microVignettes,
    npcs,
    rawPreviewBuffer,
    packedBlit,

    // Computed
    widthPx,
    heightPx,
    selectedPOI,
    selectedRoute,

    // Actions
    triggerRegenerationDebounced,
    executeGenerationNow,
    randomizeSeed,
    updateNodeDragVisualPosition,
    handleNodeDragEnd,
    setDisplayMode,
    selectPOI,
    setHoveredPOI,
    selectRoute,
    selectUrbanElement,
    moveBuildingInPOI,
    movePropInPOI,
    setActiveTool,
    setActiveRightTab,
    toggleLayerVisible,
    toggleLayerLocked,
    selectStampAsset,
    rotateStampAsset,
    toggleStampFlipX,
    toggleStampFlipY,
    selectEntityAt,
    clearEntitySelection,
    moveSelectedEntityTo,
    deleteSelectedEntity,
    duplicateSelectedEntity,
    rotateSelectedEntity,
    flipSelectedEntity,
    stampActiveAssetAt,
    eraseEntityOrOverlayAt,
    renameSelectedPoi,
    addRouteConnection,
    deleteRouteById,
    updateRouteGate,
    updatePoiFishingOverride,
    updateBuildingGate,
    undo,
    redo,
    setProjectName,
    createBlankProject,
    saveCurrentProject,
    renameSavedProject,
    deleteSavedProject,
    hydrateSavedProfiles,
    loadProject,
    exportProjectJson,
    importProjectJson,
    loadCanonicalPreset,
    setOfficialFillerMode,
    rerollOfficialFillerSeed,
    toggleHealingBrush,
    setHealingBrushDomain,
    setDefectFilterDomain,
    setBrushMode,
    setBrushShape,
    setBrushSize,
    stepBrushSize,
    setPaintTarget,
    setMountainPalette,
    setMountainPolicy,
    setAutoHealOnPaint,
    beginHealingStroke,
    endHealingStroke,
    cancelActiveBrushStroke,
    refreshDetectedDefects,
    selectDefectByIndex,
    stepToDefect,
    requestFocusOnGrid,
    healTileAt,
    paintAt,
    paintLine,
    floodFillAt,
    eyedropAt,
    applyBrushToolAt,
    healEntireMapDefects,
    beginTileRender,
    updateRenderProgress,
    finishTileRender,
    toggleBoxesAndFlags,
    setPlacingPoiMode,
    createPoiAt,
    deletePoiById,
    updatePoiMetadata: updatePoiMetadataAction,
    updatePoiParcelBoxes,
    updateRouteMetadata,
    updateRouteWaypoints,
    updateRouteParcelBoxes,
    upsertTerritoryFlag,
    removeTerritoryFlag,
    updateRegionSettings,
    upsertInterRegionLink,
    deleteInterRegionLink,
    compileCurrentRegionPackage,
    exportRegionPackageJson
  };
});
