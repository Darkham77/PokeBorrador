<script setup lang="ts">
/**
 * src/views/adventure/KantoAdventureView.vue
 *
 * WORLD ADVENTURE ORCHESTRATOR
 *
 * Renders the provided `KantoViewWorldRuntime` (Official Kanto in production or
 * Continent Studio sandbox) as a live 32px/tile GBA world map with GSAP navigation,
 * animated sprite frames, building interactions, gates, and wild encounter triggers.
 */

import type { DisplayText } from '@francogp/auditor';
import { gsap } from 'gsap';
import {
  computed,
  nextTick,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  ref,
  watch,
  type CSSProperties
} from 'vue';

import AdventureLocationHud from '@/components/adventure/AdventureLocationHud.vue';
import AdventureOrbitNav from '@/components/adventure/AdventureOrbitNav.vue';
import AdventureWorldCanvas from '@/components/adventure/AdventureWorldCanvas.vue';
import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { useKeyboardRouter } from '@/composables/ui/useKeyboardRouter';
import type { MapRouteId } from '@/data/world/map-assets';
import {
  DEFAULT_PLAYER_SKIN_ID,
  resolveSafePlayerSkinId,
  type PlayerSkinId
} from '@/data/world/playerSkins';
import {
  compileAdventureTravelLegs,
  compileWildHuntEntryPlan,
  compileWildHuntReturnPlan,
  computeTravelLegDurationSec,
  extractCityBuildingHotspots,
  findAdventureRoutes,
  getAdjacentAdventureButtons,
  type LiveNodeWildHuntState,
  pickNextWildHuntStep,
  resolveCenteredRoutePixelPoints,
  resolveLiveNodeWildHuntState
} from '@/logic/adventure/continentAdventureGraph';
import {
  resolveCanonicalDayPhaseFromEpochMs,
  resolveDayNightOverlayColor
} from '@/logic/adventure/dayNightCycle';
import {
  projectPlayerVisualCenterToScreen,
  type HudCameraState,
  type HudViewportBounds,
  type PlayerSpriteScreenMetrics,
  type ScreenPoint
} from '@/logic/adventure/hudOrbitPosition';
import {
  type PlayerMotionMode,
  preloadPlayerSkinSprites,
  resolvePlayerIdleFrame,
  resolvePlayerMotionMode,
  resolvePlayerSpriteFrame,
  resolvePlayerStepFrame,
  type SpriteFrameIndex
} from '@/logic/adventure/playerSpriteAnimator';
import { evaluateRouteGate } from '@/logic/adventure/routeGateEvaluator';
import {
  buildActiveObstacleBlockedTileKeys,
  type DynamicGateObstacle,
  resolveActiveRouteGateObstacles
} from '@/logic/adventure/routeGateObstacleResolver';
import { TRANSIT_ROLL_SPACING_PX } from '@/logic/adventure/transitEncounterEngine';
import {
  getZoneCodeAtPixel,
  ZONE_CODE_SAFE,
  ZONE_CODE_UNASSIGNED
} from '@/logic/adventure/zoneGrid';
import { EGG_WAREHOUSE_MAX_CAPACITY } from '@/logic/constants/gameplay';
import { CANVAS_TILE_SIZE } from '@/logic/constants/worldMap';
import type { ChunkedMapViewportEngine } from '@/logic/map/canvasChunkedViewport';
import { computePlayerBeaconScale } from '@/logic/map/canvasLodTileRasterizer';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { getServerTime } from '@/logic/utils/timeUtils';
import type { ActiveRoamingBirdOption } from '@/logic/war/roamingBirdEngine';
import { useBreedingStore } from '@/stores/breeding';
import { useHudLayoutStore } from '@/stores/hudLayout';
import type { DayPhase } from '@/types/system/time';
import type { AdventurePlayerAdapter } from '@/types/world/adventurePlayerAdapter';
import {
  ADVENTURE_COMPANION_IDS,
  type AdventureAdjacentButtonInfo,
  type AdventureCompanionId,
  type AdventureInventoryState,
  type AdventureMapSelectionPayload,
  type AdventurePlannedRoute,
  type AdventureTravelLeg,
  type AdventureWorldGraph,
  type AdventureWorldNode,
  type BuildingInteractionEvent,
  CONTINENT_ADVENTURE_HM_IDS,
  type ContinentAdventureBuildingHotspot,
  type ContinentAdventureHmId,
  type ContinentAdventureHuntSurface,
  type TransitNodeStepEvent,
  type WildHuntEncounterEvent
} from '@/types/world/continentAdventureTypes';
import type { AdventurePoiMarkerInfo, AdventureQuestBeacon } from '@/types/world/poiMarkerTypes';
import type {
  RouteWaypoint,
  SpriteFacingDirection,
  TravelTerrainMode
} from '@/types/world/poiTypes';
import type {
  AdventureGateContext,
  RouteGateKeyItemId,
  RouteGateStoryFlagId
} from '@/types/world/routeGateTypes';
import type { KantoViewWorldRuntime } from '@/types/world/worldRuntimeTypes';

const BASE_PLAYER_BEACON_SPRITE_PX = 44;
const HALF_TILE_PX = CANVAS_TILE_SIZE / 2;
const PARKED_CAMERA_ZOOM_DESKTOP = 1.25;
const PARKED_CAMERA_ZOOM_MOBILE = 0.92;
const MOBILE_VIEWPORT_WIDTH_PX = 768;
const OVERVIEW_CAMERA_ZOOM = 0.25;
const DAY_NIGHT_CYCLE_INTERVAL_SEC = 60;
const CAVE_ENTER_DURATION_SEC = 0.24;
const CAVE_UNDERGROUND_GLIDE_SEC = 0.48;
const CAVE_EXIT_DURATION_SEC = 0.26;
const GATE_FADE_DURATION_SEC = 0.14;
const GATE_MIN_INTERIOR_GLIDE_SEC = 0.22;
const GATE_INTERIOR_DURATION_RATIO = 0.7;
const HUNT_ROLL_SURFACES = ['grass', 'water', 'fishing'] as const;
type HuntRollSurface = (typeof HUNT_ROLL_SURFACES)[number];

const ADVENTURE_STATUS_DOT_CLASSES = ['is-idle', 'is-moving'] as const;
type AdventureStatusDotClass = (typeof ADVENTURE_STATUS_DOT_CLASSES)[number];

const HUNT_STEP_ENCOUNTER_CHANCE = 0.2;
const HUNT_STEP_PITY_CAP = 14;
const stepsSinceLastEncounter = ref<number>(0);

function rollHuntStepEncounter(surface?: HuntRollSurface): boolean {
  stepsSinceLastEncounter.value += 1;
  const debug = (
    globalThis as typeof globalThis & {
      __VITE_DEBUG__?: { huntGrassChancePct?: number | null; huntSurfChancePct?: number | null };
    }
  ).__VITE_DEBUG__;
  const overridePct = surface === 'water' ? debug?.huntSurfChancePct : debug?.huntGrassChancePct;
  const effectiveChance =
    overridePct !== undefined && overridePct !== null
      ? Math.max(0, Math.min(1, overridePct / 100))
      : HUNT_STEP_ENCOUNTER_CHANCE;

  if (
    (overridePct === undefined || overridePct === null) &&
    stepsSinceLastEncounter.value >= HUNT_STEP_PITY_CAP
  ) {
    stepsSinceLastEncounter.value = 0;
    return true;
  }
  if (Math.random() < effectiveChance) {
    stepsSinceLastEncounter.value = 0;
    return true;
  }
  return false;
}
const IN_CAVE_HUNT_STEP_DURATION_SEC = 0.42;
const IN_CAVE_PULSE_MIN_OPACITY = 0.58;
const FISHING_CAST_WAIT_SEC = 2.4;
const FISHING_BITE_FLASH_SEC = 0.65;
const EGG_CHECK_MIN_DELAY_SEC = 0.05;
const MS_PER_SEC = 1000;
const IN_CAVE_FACING_CYCLE: readonly SpriteFacingDirection[] = ['down', 'left', 'up', 'right'];

const props = defineProps<{
  readonly adapter?: AdventurePlayerAdapter;
  readonly productionMode?: boolean;
  readonly paused?: boolean;
  readonly questBeacons?: readonly AdventureQuestBeacon[];
  readonly resolveNodeMarker?: (nodeId: string) => AdventurePoiMarkerInfo | null;
  readonly visionRadiusWorldPx?: number | null;
  readonly onVisionMaskUpdate?: (
    screenX: number,
    screenY: number,
    screenRadiusPx: number,
    isCave: boolean
  ) => void;
  readonly occluded?: boolean;
  readonly lowPower?: boolean;
  readonly dayPhase?: DayPhase;
  readonly dockStyle?: CSSProperties | null;
  readonly dockIsEditMode?: boolean;
  readonly dockIsPositioned?: boolean;
  readonly dockIsHiddenByLayout?: boolean;
  readonly worldRuntime?: KantoViewWorldRuntime | null;
  readonly viewportEngineFactory?: (onImagesReady: () => void) => ChunkedMapViewportEngine;
  readonly activeRoamingBird?: ActiveRoamingBirdOption | null;
  readonly currentRouteId?: MapRouteId | null;
}>();

const emit = defineEmits<{
  (e: 'wild-hunt-encounter', payload: WildHuntEncounterEvent): void;
  (e: 'transit-node-entered', payload: TransitNodeStepEvent): void;
  (e: 'steps-walked', stepCount: number): void;
  (e: 'territory-flag-click', routeId: string): void;
  (e: 'quest-beacon-click', beacon: AdventureQuestBeacon): void;
  (e: 'prewarm-ready'): void;
  (e: 'dock-pointer-down', event: PointerEvent): void;
  (e: 'dock-reset-position'): void;
}>();

const breedingStore = useBreedingStore();
let backgroundEggTween: gsap.core.Tween | null = null;

function clearBackgroundEggTimer(): void {
  if (backgroundEggTween) {
    backgroundEggTween.kill();
    backgroundEggTween = null;
  }
}

function scheduleBackgroundEggCheck(): void {
  clearBackgroundEggTimer();
  if (!props.productionMode) return;
  if (!breedingStore.isBreeding || breedingStore.nextEggTime === null) return;
  if (breedingStore.warehouseEggs.length >= EGG_WAREHOUSE_MAX_CAPACITY) return;

  const delaySec = Math.max(
    EGG_CHECK_MIN_DELAY_SEC,
    (breedingStore.nextEggTime - getServerTime()) / MS_PER_SEC
  );
  backgroundEggTween = gsap.delayedCall(delaySec, () => {
    backgroundEggTween = null;
    void breedingStore.checkAndGenerateEgg();
  });
}

const measuredLocationDockTopPx = ref<number | null>(null);

const HM_ID_SET: ReadonlySet<string> = new Set(CONTINENT_ADVENTURE_HM_IDS);
const COMPANION_ID_SET: ReadonlySet<string> = new Set(ADVENTURE_COMPANION_IDS);

function isAdventureHmId(value: string): value is ContinentAdventureHmId {
  return HM_ID_SET.has(value);
}

function isAdventureCompanionId(value: string): value is AdventureCompanionId {
  return COMPANION_ID_SET.has(value);
}

const worldCanvasRef = ref<InstanceType<typeof AdventureWorldCanvas> | null>(null);

// Modals
const alertOpen = ref<boolean>(false);
const alertMsg = ref<string>('');
const showInventoryModal = ref<boolean>(false);
const showRadarModal = ref<boolean>(false);
const showDebugModal = ref<boolean>(false);

function showActionAlert(message: string): void {
  alertMsg.value = message;
  alertOpen.value = true;
}

const EMPTY_HM_INVENTORY: AdventureInventoryState = {
  Corte: false,
  Surf: false,
  Fuerza: false,
  Torbellino: false,
  Cascada: false,
  Flauta: false,
  Medallas: false,
  Vuelo: false,
  Bicicleta: false
};
const EMPTY_KEY_ITEMS_SET: ReadonlySet<RouteGateKeyItemId> = new Set();
const EMPTY_STORY_FLAGS_SET: ReadonlySet<RouteGateStoryFlagId> = new Set();

const fallbackReadonlyAdapter: AdventurePlayerAdapter = {
  inventory: computed(() => EMPTY_HM_INVENTORY),
  activeCompanion: computed(() => 'none' as const),
  activeSkin: computed(() => DEFAULT_PLAYER_SKIN_ID),
  hasHealthyTeam: computed(() => true),
  badgeCount: computed(() => 0),
  keyItems: computed(() => EMPTY_KEY_ITEMS_SET),
  storyFlags: computed(() => EMPTY_STORY_FLAGS_SET),
  setInventoryFlag: () => {},
  setAllInventoryFlags: () => {},
  setBadgeCount: () => {},
  toggleKeyItem: () => {},
  toggleStoryFlag: () => {},
  setCompanion: () => {},
  setSkin: () => {},
  loadMapProgress: (graph) => ({
    currentNodeId: graph.startNodeId,
    discoveredNodeIds: graph.startNodeId ? [graph.startNodeId] : []
  }),
  saveMapProgress: () => {},
  onExploreZone: () => {},
  onWildHuntEncounter: () => {},
  onBuildingInteract: () => {}
};

const playerAdapter = computed<AdventurePlayerAdapter>(
  () => props.adapter ?? fallbackReadonlyAdapter
);

// Persistent Player State (delegated to AdventurePlayerAdapter)
const playerInventory = computed<AdventureInventoryState>(
  () => playerAdapter.value.inventory.value
);
const activeCompanion = computed<AdventureCompanionId>(
  () => playerAdapter.value.activeCompanion.value
);
const activeSkin = computed<PlayerSkinId>(() => playerAdapter.value.activeSkin.value);
const playerBadgeCount = computed<number>(() => playerAdapter.value.badgeCount.value);
const playerKeyItems = computed<ReadonlySet<RouteGateKeyItemId>>(
  () => playerAdapter.value.keyItems.value
);
const playerStoryFlags = computed<ReadonlySet<RouteGateStoryFlagId>>(
  () => playerAdapter.value.storyFlags.value
);
const hasFishingRod = computed<boolean>(() =>
  playerAdapter.value.activeFishingRod
    ? playerAdapter.value.activeFishingRod.value !== null
    : playerKeyItems.value.has('cana_pescar')
);
const effectiveUseBike = computed<boolean>(
  () =>
    playerInventory.value.Bicicleta &&
    (playerAdapter.value.preferredLandMount?.value ?? 'bike') === 'bike'
);
const standaloneDayPhase = ref<DayPhase>(
  resolveCanonicalDayPhaseFromEpochMs(Temporal.Now.instant().epochMilliseconds)
);
const currentDayPhase = computed<DayPhase>(() => props.dayPhase ?? standaloneDayPhase.value);

const activeGateContext = computed<AdventureGateContext>(() => ({
  inventory: playerInventory.value,
  badgeCount: playerBadgeCount.value,
  keyItems: playerKeyItems.value,
  storyFlags: playerStoryFlags.value,
  dayPhase: currentDayPhase.value
}));

const EMPTY_OBSTACLE_BLOCKED_KEYS: ReadonlySet<number> = new Set();

const activeGateObstacles = computed<readonly DynamicGateObstacle[]>(() =>
  resolveActiveRouteGateObstacles(
    worldGraph.value,
    activeGateContext.value,
    props.worldRuntime?.worldSource.pois ?? []
  )
);

const activeObstacleBlockedKeys = computed<ReadonlySet<number>>(() => {
  const graph = worldGraph.value;
  if (!graph || activeGateObstacles.value.length === 0) return EMPTY_OBSTACLE_BLOCKED_KEYS;
  return buildActiveObstacleBlockedTileKeys(
    activeGateObstacles.value,
    graph.widthTiles,
    graph.heightTiles
  );
});

function handleGateObstacleClick(obstacle: DynamicGateObstacle): void {
  const result = playerAdapter.value.onGateObstacleClick?.(obstacle, {
    currentNodeId: currentNodeId.value,
    isMoving: isMoving.value
  });
  if (result === true) return;
  if (typeof result === 'string') {
    showActionAlert(result);
    return;
  }
  showActionAlert(`🔒 ${obstacle.reason}`);
}
const currentNodeId = ref<DisplayText>('');
const discoveredNodeIds = ref<DisplayText[]>([]);
const currentSwarmNodeId = ref<DisplayText | null>(null);

// Navigation & Animation State
const isMoving = ref<boolean>(false);
const isHunting = ref<boolean>(false);
const activeHuntSurface = ref<ContinentAdventureHuntSurface | null>(null);
const isStoppingHunt = ref<boolean>(false);
const huntStepsCount = ref<number>(0);
const fishingBobberWorldPos = ref<{ readonly x: number; readonly y: number } | null>(null);
const isFishingBite = ref<boolean>(false);
const isActivelyFishing = computed<boolean>(
  () =>
    isHunting.value && activeHuntSurface.value === 'fishing' && fishingBobberWorldPos.value !== null
);
const isPlanning = ref<boolean>(false);
const isParked = ref<boolean>(true);
const isFogActive = ref<boolean>(false);
const playerDirection = ref<SpriteFacingDirection>('down');
const activeTravelTerrain = ref<TravelTerrainMode>('land');
const walkFrame = ref<SpriteFrameIndex>(1);
const playerPixelX = ref<number>(0);
const playerPixelY = ref<number>(0);
const playerOpacity = ref<number>(1);
const liveCameraState = ref<HudCameraState | null>(null);

const hudViewportBounds = computed<HudViewportBounds | null>(() => {
  const cam = liveCameraState.value;
  if (!cam) return null;
  return {
    left: cam.viewportLeft,
    top: cam.viewportTop,
    width: cam.viewportWidth,
    height: cam.viewportHeight
  };
});

let lastCameraViewportWidth = 0;

function handleCameraChange(state: HudCameraState): void {
  liveCameraState.value = state;
  if (state.viewportWidth <= 0) return;
  const crossedMobileBreakpoint =
    lastCameraViewportWidth > 0 &&
    lastCameraViewportWidth < MOBILE_VIEWPORT_WIDTH_PX !==
      state.viewportWidth < MOBILE_VIEWPORT_WIDTH_PX;
  lastCameraViewportWidth = state.viewportWidth;
  if (crossedMobileBreakpoint && isParked.value && !isMoving.value && !isHunting.value) {
    enterParkedMode(false);
  }
}

const plannedRoutes = ref<AdventurePlannedRoute[]>([]);
const selectedPlanIndex = ref<number>(0);
const planningTargetId = ref<DisplayText | null>(null);
const travelProgressPct = ref<number>(0);

const statusText = ref<string>('Estacionado');
const statusDotClass = ref<AdventureStatusDotClass>('is-idle');
const dayNightOverlayColor = computed<string>(() =>
  resolveDayNightOverlayColor(currentDayPhase.value)
);

let activeTravelTimeline: gsap.core.Timeline | null = null;
let activeHuntTween: gsap.core.Tween | null = null;
let fishingCastTimer: gsap.core.Tween | null = null;
let fishingBiteTimer: gsap.core.Tween | null = null;
let activeFishingWaterTile: RouteWaypoint | null = null;
let currentHuntTile: RouteWaypoint | null = null;
let previousHuntTile: RouteWaypoint | null = null;
let huntCumulativeDistancePx = 0;
let dayNightTimer: gsap.core.Tween | null = null;
let lastLoadedMapKey: DisplayText = '';

const isViewActive = ref<boolean>(true);
let cachedWorldGraph: AdventureWorldGraph | null = null;

const worldGraph = computed<AdventureWorldGraph | null>(() => {
  if (!isViewActive.value) return cachedWorldGraph;
  cachedWorldGraph = props.worldRuntime?.graph ?? null;
  return cachedWorldGraph;
});

const discoveredSet = computed<ReadonlySet<DisplayText>>(() => new Set(discoveredNodeIds.value));

const currentNodeObj = computed<AdventureWorldNode | null>(() => {
  return worldGraph.value?.nodesById.get(currentNodeId.value) ?? null;
});

const liveWildHuntState = computed<LiveNodeWildHuntState | null>(() => {
  const graph = worldGraph.value;
  const node = currentNodeObj.value;
  if (!graph || !node) return null;
  return resolveLiveNodeWildHuntState(graph, node, activeGateObstacles.value, {
    allowSurf: playerInventory.value.Surf
  });
});

const selectedPlanRoute = computed<AdventurePlannedRoute | null>(() => {
  return plannedRoutes.value[selectedPlanIndex.value] ?? null;
});

const activeBuildingHotspots = computed<readonly ContinentAdventureBuildingHotspot[]>(() => {
  if (!currentNodeObj.value) return [];
  return extractCityBuildingHotspots(currentNodeObj.value);
});

const activeBuildingHotspotsById = computed<
  ReadonlyMap<DisplayText, ContinentAdventureBuildingHotspot>
>(() => new Map(activeBuildingHotspots.value.map((hotspot) => [hotspot.id, hotspot])));

const adjacentButtons = computed<readonly AdventureAdjacentButtonInfo[]>(() => {
  if (!worldGraph.value || !currentNodeId.value) return [];
  return getAdjacentAdventureButtons(
    worldGraph.value,
    currentNodeId.value,
    discoveredSet.value,
    playerInventory.value,
    activeGateContext.value
  );
});

const radarDiscoverableCities = computed<readonly AdventureWorldNode[]>(() => {
  if (!worldGraph.value) return [];
  return worldGraph.value.nodes.filter((n) => n.isPrimary && discoveredSet.value.has(n.id));
});

const isSurfing = computed<boolean>(() => {
  if (isMoving.value || isHunting.value) return activeTravelTerrain.value === 'water';
  return Boolean(currentNodeObj.value?.isOnWater);
});

const isFlying = computed<boolean>(() => {
  return Boolean(isMoving.value && selectedPlanRoute.value?.isFly);
});

const activePlayerMotionMode = computed<PlayerMotionMode>(() =>
  resolvePlayerMotionMode({
    isHunting: isHunting.value,
    isMoving: isMoving.value,
    isFlying: isFlying.value,
    isSurfing: isSurfing.value,
    hasBike: effectiveUseBike.value
  })
);

const playerVisualMetrics = computed<PlayerSpriteScreenMetrics | null>(() => {
  const cam = liveCameraState.value;
  if (!cam) return null;
  const frame = resolvePlayerSpriteFrame(
    activeSkin.value,
    activePlayerMotionMode.value,
    playerDirection.value,
    walkFrame.value
  );
  const beaconScale = computePlayerBeaconScale(cam.zoom, BASE_PLAYER_BEACON_SPRITE_PX);
  return projectPlayerVisualCenterToScreen(
    playerPixelX.value,
    playerPixelY.value,
    cam,
    frame.viewportWidthPx,
    frame.viewportHeightPx,
    beaconScale
  );
});

const playerScreenPos = computed<ScreenPoint | null>(
  () => playerVisualMetrics.value?.center ?? null
);

const companionSpriteUrl = computed<string>(() => {
  if (activeCompanion.value === 'none') return '';
  return getAssetUrl(ASSET_TYPES.POKEMON, activeCompanion.value);
});

const headerRegionTitle = computed<string>(() => props.worldRuntime?.mapTitle ?? 'KANTO');

const travelProgressText = computed<string>(() => `${travelProgressPct.value}%`);
const travelProgressScaleStyle = computed(() => ({
  transform: `scaleX(${Math.max(0, Math.min(1, travelProgressPct.value / 100))})`
}));

const planningTargetLabel = computed<string>(() => {
  if (!planningTargetId.value || !worldGraph.value) return 'Destino';
  if (!discoveredSet.value.has(planningTargetId.value)) return 'Zona Desconocida';
  return worldGraph.value.nodesById.get(planningTargetId.value)?.name ?? 'Destino';
});

function setStatus(text: string, moving = false): void {
  if (statusText.value !== text) {
    statusText.value = text;
  }
  const nextDot = moving ? 'is-moving' : 'is-idle';
  if (statusDotClass.value !== nextDot) {
    statusDotClass.value = nextDot;
  }
}

function closeAlert(): void {
  alertOpen.value = false;
}

function updatePlayerIdleFrame(): void {
  const mode = resolvePlayerMotionMode({
    isHunting: isHunting.value,
    isMoving: isMoving.value,
    isFlying: isFlying.value,
    isSurfing: isSurfing.value,
    hasBike: effectiveUseBike.value
  });
  walkFrame.value = resolvePlayerIdleFrame(mode);
}

function updateDayNightCycle(): void {
  if (props.dayPhase !== undefined) return;
  standaloneDayPhase.value = resolveCanonicalDayPhaseFromEpochMs(
    Temporal.Now.instant().epochMilliseconds
  );
}

function scheduleDayNightTick(): void {
  dayNightTimer?.kill();
  if (props.occluded || props.dayPhase !== undefined) {
    dayNightTimer = null;
    return;
  }
  dayNightTimer = gsap.delayedCall(DAY_NIGHT_CYCLE_INTERVAL_SEC, () => {
    updateDayNightCycle();
    scheduleDayNightTick();
  });
}

watch(
  () => Boolean(props.occluded),
  (occluded) => {
    if (occluded) {
      dayNightTimer?.kill();
      dayNightTimer = null;
      return;
    }
    updateDayNightCycle();
    scheduleDayNightTick();
  }
);

function persistCurrentMapProgress(): void {
  const graph = worldGraph.value;
  if (!graph || !currentNodeId.value) return;
  playerAdapter.value.saveMapProgress(graph.mapKey, {
    currentNodeId: currentNodeId.value,
    discoveredNodeIds: discoveredNodeIds.value
  });
}

function syncPlayerToCurrentNode(animateCamera: boolean, targetZoom?: number): void {
  const node = currentNodeObj.value;
  if (!node) return;
  playerPixelX.value = node.pixelX;
  playerPixelY.value = node.pixelY;
  playerOpacity.value = 1;
  activeTravelTerrain.value = node.isOnWater ? 'water' : 'land';
  updatePlayerIdleFrame();
  worldCanvasRef.value?.centerCameraOn(node.pixelX, node.pixelY, animateCamera, targetZoom);
}

function abortActiveHunt(): void {
  clearFishingTimers();
  activeHuntTween?.kill();
  activeHuntTween = null;
  isHunting.value = false;
  activeHuntSurface.value = null;
  isStoppingHunt.value = false;
  huntStepsCount.value = 0;
  currentHuntTile = null;
  previousHuntTile = null;
  huntCumulativeDistancePx = 0;
  playerOpacity.value = 1;
}

interface ActiveTravelContext {
  readonly legs: readonly AdventureTravelLeg[];
  readonly legStartTimes: readonly number[];
  readonly proxy: { x: number; y: number; opacity: number };
  safeNodeId: DisplayText;
  safeStopTimeSec: number;
}

let activeTravelContext: ActiveTravelContext | null = null;

function flipFacingDirection(dir: SpriteFacingDirection): SpriteFacingDirection {
  if (dir === 'left') return 'right';
  if (dir === 'right') return 'left';
  if (dir === 'up') return 'down';
  return 'up';
}

function buildReversedTravelLegs(
  ctx: ActiveTravelContext,
  elapsedSec: number
): AdventureTravelLeg[] {
  const reversed: AdventureTravelLeg[] = [];
  const stopSec = Math.max(0, Math.min(elapsedSec, ctx.safeStopTimeSec));

  for (let i = ctx.legs.length - 1; i >= 0; i -= 1) {
    const leg = ctx.legs[i]!;
    const legStart = ctx.legStartTimes[i] ?? 0;
    const legEnd = legStart + leg.durationSec;

    if (legStart >= elapsedSec) continue;
    if (legEnd <= stopSec) break;

    const activeEnd = Math.min(elapsedSec, legEnd);
    const activeStart = Math.max(stopSec, legStart);
    const span = Math.max(0, activeEnd - activeStart);
    const MIN_REVERSE_LEG_SPAN_SEC = 0.001;
    const MIN_REVERSE_LEG_DURATION_SEC = 0.05;
    if (span <= MIN_REVERSE_LEG_SPAN_SEC && leg.kind !== 'cave_warp') continue;

    const tEnd =
      leg.durationSec > 0 ? Math.min(1, Math.max(0, (activeEnd - legStart) / leg.durationSec)) : 1;
    const tStart =
      leg.durationSec > 0
        ? Math.min(1, Math.max(0, (activeStart - legStart) / leg.durationSec))
        : 0;

    const startX = leg.startX + (leg.endX - leg.startX) * tEnd;
    const startY = leg.startY + (leg.endY - leg.startY) * tEnd;
    const endX = leg.startX + (leg.endX - leg.startX) * tStart;
    const endY = leg.startY + (leg.endY - leg.startY) * tStart;

    reversed.push({
      ...leg,
      startX,
      startY,
      endX,
      endY,
      durationSec: Math.max(MIN_REVERSE_LEG_DURATION_SEC, span),
      direction: flipFacingDirection(leg.direction),
      progressPct: 0
    });
  }

  return reversed;
}

function abortActiveTravel(): void {
  flushPendingWalkSteps();
  abortActiveHunt();
  activeTravelTimeline?.kill();
  activeTravelTimeline = null;
  activeTravelContext = null;
  isMoving.value = false;
  travelProgressPct.value = 0;
  playerOpacity.value = 1;
  activeTravelTerrain.value = 'land';
  updatePlayerIdleFrame();
}

function cancelActiveTravelAndReturn(): void {
  flushPendingWalkSteps();
  const ctx = activeTravelContext;
  const tl = activeTravelTimeline;
  if (!ctx || !tl || !isMoving.value) {
    abortActiveTravel();
    enterParkedMode(true);
    return;
  }

  const elapsedSec = tl.time();
  const safeNodeId = ctx.safeNodeId;
  const currentX = ctx.proxy.x;
  const currentY = ctx.proxy.y;
  const currentOpacity = ctx.proxy.opacity;
  const reversedLegs = buildReversedTravelLegs(ctx, elapsedSec);

  tl.kill();
  activeTravelTimeline = null;
  activeTravelContext = null;
  travelProgressPct.value = 0;
  abortActiveHunt();

  if (reversedLegs.length === 0) {
    isMoving.value = false;
    currentNodeId.value = safeNodeId;
    persistCurrentMapProgress();
    setStatus('Estacionado', false);
    enterParkedMode(true);
    return;
  }

  const returnProxy = { x: currentX, y: currentY, opacity: currentOpacity };
  const firstLeg = reversedLegs[0]!;
  isMoving.value = true;
  playerDirection.value = firstLeg.direction;
  activeTravelTerrain.value = firstLeg.terrain;
  walkFrame.value = resolvePlayerIdleFrame(resolveLegMotionMode(firstLeg));

  const returnTl = gsap.timeline({
    onComplete: () => {
      activeTravelTimeline = null;
      activeTravelContext = null;
      isMoving.value = false;
      travelProgressPct.value = 0;
      currentNodeId.value = safeNodeId;
      persistCurrentMapProgress();
      setStatus('Estacionado', false);
      enterParkedMode(true);
    }
  });

  const animTracker: TravelAnimTracker = {
    lastX: returnProxy.x,
    lastY: returnProxy.y,
    distancePx: 0
  };
  appendLegListToTimeline(returnTl, returnProxy, reversedLegs, true, animTracker);

  if (props.paused) {
    returnTl.pause();
  }
  activeTravelTimeline = returnTl;
}

function cancelPlanning(): void {
  isPlanning.value = false;
  plannedRoutes.value = [];
  selectedPlanIndex.value = 0;
  planningTargetId.value = null;
  setStatus('Estacionado', false);
}

function getParkedCameraZoom(): number {
  if (
    typeof globalThis.window !== 'undefined' &&
    globalThis.window.innerWidth > 0 &&
    globalThis.window.innerWidth < MOBILE_VIEWPORT_WIDTH_PX
  ) {
    return PARKED_CAMERA_ZOOM_MOBILE;
  }
  return PARKED_CAMERA_ZOOM_DESKTOP;
}

function enterParkedMode(animate = true): void {
  isParked.value = true;
  syncPlayerToCurrentNode(animate, getParkedCameraZoom());
}

function exitParkedMode(): void {
  isParked.value = false;
  const node = currentNodeObj.value;
  if (node) {
    worldCanvasRef.value?.centerCameraOn(node.pixelX, node.pixelY, true, OVERVIEW_CAMERA_ZOOM);
  }
}

function handleUserPanStart(): void {
  if (isParked.value && !isMoving.value) {
    isParked.value = false;
  }
}

function returnToCurrentLocation(): void {
  if (isMoving.value || isHunting.value) return;
  if (isPlanning.value) cancelPlanning();
  enterParkedMode(true);
}

async function handleSelectMap(payload: AdventureMapSelectionPayload): Promise<void> {
  abortActiveTravel();
  cancelPlanning();
  await props.worldRuntime?.selectMap?.(payload);
  if (worldGraph.value) {
    enterParkedMode();
  }
}

function frameSelectedPlannedRoute(): void {
  const graph = worldGraph.value;
  const route = selectedPlanRoute.value;
  if (!graph || !route || route.waypoints.length === 0) return;
  const points = resolveCenteredRoutePixelPoints(graph, route);
  worldCanvasRef.value?.prewarmRoute(points);
  worldCanvasRef.value?.frameRoutePoints(points, true);
}

function planTravel(targetId: DisplayText): void {
  const graph = worldGraph.value;
  if (!graph || isMoving.value || isHunting.value) return;

  if (targetId === currentNodeId.value) {
    if (isPlanning.value) cancelPlanning();
    enterParkedMode(true);
    return;
  }

  const search = findAdventureRoutes(
    graph,
    currentNodeId.value,
    targetId,
    playerInventory.value,
    discoveredSet.value,
    activeGateContext.value,
    { bypassFlyDiscovery: Boolean(playerAdapter.value.isDebugFlyEnabled?.value) }
  );

  if (search.routes.length === 0) {
    showActionAlert(
      search.blockReason
        ? `🚫 Camino bloqueado:\n${search.blockReason}`
        : '🚫 No se encontró ninguna ruta disponible hacia ese destino.'
    );
    return;
  }

  isParked.value = false;
  isPlanning.value = true;
  planningTargetId.value = targetId;
  plannedRoutes.value = [...search.routes];
  selectedPlanIndex.value = 0;
  setStatus('Planificando ruta', false);
  frameSelectedPlannedRoute();
}

function nextAlternative(): void {
  if (plannedRoutes.value.length <= 1) return;
  selectedPlanIndex.value = (selectedPlanIndex.value + 1) % plannedRoutes.value.length;
  frameSelectedPlannedRoute();
}

interface CitySafeBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const SETTLEMENT_SAFE_MARGIN_TILES = 1;
const WALK_STEP_BATCH_PX = 4 * CANVAS_TILE_SIZE;
let pendingWalkPx = 0;
let cachedCityBoxesGraph: AdventureWorldGraph | null = null;
let cachedCityBoxes: CitySafeBox[] = [];

function buildCitySafeBoxes(graph: AdventureWorldGraph): CitySafeBox[] {
  if (cachedCityBoxesGraph === graph) return cachedCityBoxes;
  const boxes: CitySafeBox[] = [];
  for (const node of graph.nodes) {
    if (!node.isPrimary) continue;
    let minX = node.gridX;
    let maxX = node.gridX;
    let minY = node.gridY;
    let maxY = node.gridY;
    const layout = node.urbanLayout;
    if (layout) {
      for (const s of layout.internalStreets) {
        if (s.x < minX) minX = s.x;
        if (s.x > maxX) maxX = s.x;
        if (s.y < minY) minY = s.y;
        if (s.y > maxY) maxY = s.y;
      }
      for (const p of layout.pavedPlazaCells) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      for (const b of layout.buildings) {
        if (b.x < minX) minX = b.x;
        if (b.x + b.width > maxX) maxX = b.x + b.width;
        if (b.y < minY) minY = b.y;
        if (b.y + b.height > maxY) maxY = b.y + b.height;
      }
    }
    boxes.push({
      minX: minX - SETTLEMENT_SAFE_MARGIN_TILES,
      maxX: maxX + SETTLEMENT_SAFE_MARGIN_TILES,
      minY: minY - SETTLEMENT_SAFE_MARGIN_TILES,
      maxY: maxY + SETTLEMENT_SAFE_MARGIN_TILES
    });
  }
  cachedCityBoxesGraph = graph;
  cachedCityBoxes = boxes;
  return boxes;
}

function isPointInsideAnyCity(
  worldX: number,
  worldY: number,
  boxes: readonly CitySafeBox[]
): boolean {
  const tileX = worldX / CANVAS_TILE_SIZE;
  const tileY = worldY / CANVAS_TILE_SIZE;
  return boxes.some(
    (b) => tileX >= b.minX && tileX <= b.maxX && tileY >= b.minY && tileY <= b.maxY
  );
}

function flushPendingWalkSteps(): void {
  const wholeSteps = Math.floor(pendingWalkPx / CANVAS_TILE_SIZE);
  if (wholeSteps > 0) {
    pendingWalkPx -= wholeSteps * CANVAS_TILE_SIZE;
    emit('steps-walked', wholeSteps);
  }
}

function recordWalkedPx(worldX: number, worldY: number, deltaPx: number): void {
  if (!Number.isFinite(deltaPx) || deltaPx <= 0) return;
  const graph = worldGraph.value;
  if (!graph) return;
  const boxes = buildCitySafeBoxes(graph);
  if (isPointInsideAnyCity(worldX, worldY, boxes)) return;
  pendingWalkPx += deltaPx;
  if (pendingWalkPx >= WALK_STEP_BATCH_PX) {
    flushPendingWalkSteps();
  }
}

interface TravelAnimTracker {
  lastX: number;
  lastY: number;
  distancePx: number;
}

function resolveLegMotionMode(leg: AdventureTravelLeg, forceWalk = false): PlayerMotionMode {
  if (forceWalk) return 'walk';
  if (leg.kind === 'fly') return 'fly';
  if (leg.kind === 'surf') return 'surf'; // spanish-ok: English movement mode literal collides with ES dictionary
  if (leg.kind === 'bike') return 'bike';
  if (leg.kind === 'cave_warp' || leg.kind === 'gate_pass') {
    return effectiveUseBike.value ? 'bike' : 'walk';
  }
  return 'walk';
}

function syncAnimatedSpriteFrame(
  tracker: TravelAnimTracker,
  x: number,
  y: number,
  opacity: number,
  mode: PlayerMotionMode,
  direction: SpriteFacingDirection,
  followCamera: boolean,
  countSteps = true
): void {
  const deltaPx = Math.hypot(x - tracker.lastX, y - tracker.lastY);
  tracker.distancePx += deltaPx;
  tracker.lastX = x;
  tracker.lastY = y;
  if (countSteps && mode !== 'fly') {
    recordWalkedPx(x, y, deltaPx);
  }

  const nextFrame = resolvePlayerStepFrame(mode, tracker.distancePx);

  if (followCamera) {
    const spriteFrame = resolvePlayerSpriteFrame(activeSkin.value, mode, direction, nextFrame);
    worldCanvasRef.value?.followWorldPoint(x, y, opacity, spriteFrame);
    return;
  }

  playerPixelX.value = x;
  playerPixelY.value = y;
  playerOpacity.value = opacity;
  if (playerDirection.value !== direction) {
    playerDirection.value = direction;
  }
  if (nextFrame !== walkFrame.value) {
    walkFrame.value = nextFrame;
  }
}

function appendGatePassLeg(
  tl: gsap.core.Timeline,
  proxy: { x: number; y: number; opacity: number },
  leg: AdventureTravelLeg,
  followCamera: boolean,
  tracker: TravelAnimTracker,
  exitDirection: SpriteFacingDirection
): void {
  const mode = resolveLegMotionMode(leg);
  const glideDuration = Math.max(
    GATE_MIN_INTERIOR_GLIDE_SEC,
    leg.durationSec * GATE_INTERIOR_DURATION_RATIO
  );

  // 1. Enter gatehouse doorway and vanish inside
  tl.to(proxy, {
    opacity: 0,
    duration: GATE_FADE_DURATION_SEC,
    ease: 'power1.in',
    onStart: () => {
      playerDirection.value = leg.direction;
      activeTravelTerrain.value = 'land';
      setStatus('Cruzando garita...', true);
    },
    onUpdate: () => {
      if (followCamera) {
        const spriteFrame = resolvePlayerSpriteFrame(
          activeSkin.value,
          mode,
          leg.direction,
          walkFrame.value
        );
        worldCanvasRef.value?.followWorldPoint(proxy.x, proxy.y, proxy.opacity, spriteFrame);
      } else {
        playerOpacity.value = proxy.opacity;
      }
    }
  });

  // 2. Glide smoothly across the gatehouse interior while Red stays hidden inside
  tl.to(proxy, {
    x: leg.endX,
    y: leg.endY,
    duration: glideDuration,
    ease: 'none',
    onUpdate: () => {
      tracker.lastX = proxy.x;
      tracker.lastY = proxy.y;
      if (followCamera) {
        worldCanvasRef.value?.followWorldPoint(proxy.x, proxy.y, 0);
      } else {
        playerPixelX.value = proxy.x;
        playerPixelY.value = proxy.y;
      }
    }
  });

  // 3. Reappear exiting the opposite doorway already facing exitDirection
  tl.to(proxy, {
    opacity: 1,
    duration: GATE_FADE_DURATION_SEC,
    ease: 'power1.out',
    onStart: () => {
      playerDirection.value = exitDirection;
      walkFrame.value = resolvePlayerIdleFrame(mode);
    },
    onUpdate: () => {
      if (followCamera) {
        const spriteFrame = resolvePlayerSpriteFrame(
          activeSkin.value,
          mode,
          exitDirection,
          walkFrame.value
        );
        worldCanvasRef.value?.followWorldPoint(proxy.x, proxy.y, proxy.opacity, spriteFrame);
      } else {
        playerOpacity.value = proxy.opacity;
      }
    },
    onComplete: () => {
      playerPixelX.value = proxy.x;
      playerPixelY.value = proxy.y;
      playerOpacity.value = 1;
      travelProgressPct.value = leg.progressPct;
    }
  });
}

function appendCaveWarpLeg(
  tl: gsap.core.Timeline,
  proxy: { x: number; y: number; opacity: number },
  leg: AdventureTravelLeg,
  followCamera: boolean,
  tracker: TravelAnimTracker
): void {
  const mode = resolveLegMotionMode(leg);
  const entryMouthY = leg.startY - CANVAS_TILE_SIZE;
  const exitMouthY = leg.endY - CANVAS_TILE_SIZE;

  // 1. Step NORTH into the dark cave entrance and vanish inside
  tl.to(proxy, {
    x: leg.startX,
    y: entryMouthY,
    opacity: 0,
    duration: CAVE_ENTER_DURATION_SEC,
    ease: 'power1.in',
    onStart: () => {
      playerDirection.value = 'up';
      activeTravelTerrain.value = 'land';
      setStatus('Entrando a la cueva...', true);
    },
    onUpdate: () => {
      syncAnimatedSpriteFrame(
        tracker,
        proxy.x,
        proxy.y,
        proxy.opacity,
        mode,
        'up',
        followCamera,
        false
      );
    }
  });

  // 2. Glide camera smoothly underground to the exit cave mouth while Red stays invisible
  tl.to(proxy, {
    x: leg.endX,
    y: exitMouthY,
    duration: CAVE_UNDERGROUND_GLIDE_SEC,
    ease: 'power2.inOut',
    onStart: () => {
      setStatus('Cruzando túnel...', true);
    },
    onUpdate: () => {
      tracker.lastX = proxy.x;
      tracker.lastY = proxy.y;
      if (followCamera) {
        worldCanvasRef.value?.followWorldPoint(proxy.x, proxy.y, 0);
      } else {
        playerPixelX.value = proxy.x;
        playerPixelY.value = proxy.y;
      }
    }
  });

  // 3. Reappear stepping SOUTH out of the exit cave doorway onto flat ground
  tl.to(proxy, {
    x: leg.endX,
    y: leg.endY,
    opacity: 1,
    duration: CAVE_EXIT_DURATION_SEC,
    ease: 'power1.out',
    onStart: () => {
      playerDirection.value = 'down';
      setStatus('Saliendo de la cueva...', true);
    },
    onUpdate: () => {
      syncAnimatedSpriteFrame(tracker, proxy.x, proxy.y, proxy.opacity, mode, 'down', followCamera);
    },
    onComplete: () => {
      playerPixelX.value = proxy.x;
      playerPixelY.value = proxy.y;
      playerOpacity.value = 1;
      travelProgressPct.value = leg.progressPct;
    }
  });
}

function appendLegToTimeline(
  tl: gsap.core.Timeline,
  proxy: { x: number; y: number; opacity: number },
  leg: AdventureTravelLeg,
  followCamera: boolean,
  tracker: TravelAnimTracker,
  nextLegDirection?: SpriteFacingDirection,
  forceWalk = false
): void {
  if (leg.kind === 'gate_pass') {
    appendGatePassLeg(tl, proxy, leg, followCamera, tracker, nextLegDirection ?? leg.direction);
    return;
  }

  if (leg.kind === 'cave_warp') {
    appendCaveWarpLeg(tl, proxy, leg, followCamera, tracker);
    return;
  }

  const legMode = resolveLegMotionMode(leg, forceWalk);
  tl.to(proxy, {
    x: leg.endX,
    y: leg.endY,
    duration: leg.durationSec,
    ease: leg.kind === 'fly' ? 'power2.inOut' : 'none',
    onStart: () => {
      if (!followCamera) {
        playerDirection.value = leg.direction;
        activeTravelTerrain.value = leg.terrain;
      }
      setStatus(
        leg.kind === 'fly'
          ? 'Volando...'
          : leg.kind === 'surf' // spanish-ok: English movement mode literal collides with ES dictionary
            ? 'Surfeando...'
            : leg.kind === 'bike'
              ? 'En bicicleta...'
              : 'Caminando...',
        true
      );
      if (followCamera) {
        const startFrame = resolvePlayerStepFrame(legMode, tracker.distancePx);
        const spriteFrame = resolvePlayerSpriteFrame(
          activeSkin.value,
          legMode,
          leg.direction,
          startFrame
        );
        worldCanvasRef.value?.followWorldPoint(proxy.x, proxy.y, proxy.opacity, spriteFrame);
      }
    },
    onUpdate: () => {
      syncAnimatedSpriteFrame(
        tracker,
        proxy.x,
        proxy.y,
        proxy.opacity,
        legMode,
        leg.direction,
        followCamera
      );
    },
    onComplete: () => {
      if (followCamera) {
        playerDirection.value = leg.direction;
      }
      if (!followCamera) {
        playerPixelX.value = proxy.x;
        playerPixelY.value = proxy.y;
        playerOpacity.value = proxy.opacity;
      }
      const nextPct = Math.round(leg.progressPct);
      if (travelProgressPct.value !== nextPct) {
        travelProgressPct.value = nextPct;
      }
    }
  });
}

function appendLegListToTimeline(
  tl: gsap.core.Timeline,
  proxy: { x: number; y: number; opacity: number },
  legs: readonly AdventureTravelLeg[],
  followCamera: boolean,
  tracker: TravelAnimTracker,
  forceWalk = false
): void {
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i]!;
    const nextDir = legs[i + 1]?.direction;
    appendLegToTimeline(tl, proxy, leg, followCamera, tracker, nextDir, forceWalk);
  }
}

function canEnterRouteNodes(nodeIds: readonly DisplayText[], isFly = false): boolean {
  const isRemoteTravel = isFly || nodeIds.length > 2;
  const getBlockReason = playerAdapter.value.getNodeEntryBlockReason;
  const guard = playerAdapter.value.beforeEnterNode;

  for (let idx = 1; idx < nodeIds.length; idx += 1) {
    const nodeId = nodeIds[idx];
    if (!nodeId) continue;

    if (isRemoteTravel && getBlockReason) {
      const reason = getBlockReason(nodeId);
      if (reason) {
        showActionAlert(`🔒 ${reason}`);
        return false;
      }
      continue;
    }

    if (guard && !guard(nodeId)) return false;
  }
  return true;
}

function executeTravelRoute(route: AdventurePlannedRoute): void {
  const graph = worldGraph.value;
  if (!graph) return;
  if (!canEnterRouteNodes(route.nodeIds, route.isFly)) return;

  const compiled = compileAdventureTravelLegs(graph, route, effectiveUseBike.value);
  if (compiled.legs.length === 0) return;

  abortActiveTravel();
  isPlanning.value = false;
  isParked.value = false;
  isMoving.value = true;
  travelProgressPct.value = 0;

  const proxy = {
    x: compiled.legs[0]!.startX,
    y: compiled.legs[0]!.startY,
    opacity: 1
  };
  playerPixelX.value = proxy.x;
  playerPixelY.value = proxy.y;
  playerDirection.value = compiled.initialDirection;
  activeTravelTerrain.value = compiled.initialTerrain;
  walkFrame.value = resolvePlayerIdleFrame(resolveLegMotionMode(compiled.legs[0]!));

  const followZoom = route.isFly ? 0.55 : getParkedCameraZoom();
  const routePixelPoints = resolveCenteredRoutePixelPoints(graph, route);
  worldCanvasRef.value?.prewarmRoute(routePixelPoints);
  worldCanvasRef.value?.centerCameraOn(proxy.x, proxy.y, false, followZoom);

  const tl = gsap.timeline({
    onComplete: () => {
      const lastLeg = compiled.legs[compiled.legs.length - 1];
      if (lastLeg && lastLeg.kind !== 'fly') {
        playerDirection.value = lastLeg.direction;
        walkFrame.value = resolvePlayerIdleFrame(resolveLegMotionMode(lastLeg));
      }
      flushPendingWalkSteps();
      activeTravelTimeline = null;
      activeTravelContext = null;
      isMoving.value = false;
      travelProgressPct.value = 100;
      const destinationId = route.nodeIds[route.nodeIds.length - 1] ?? currentNodeId.value;
      currentNodeId.value = destinationId;

      const updatedDiscovered = new Set(discoveredNodeIds.value);
      for (const visitedId of route.nodeIds) {
        updatedDiscovered.add(visitedId);
      }
      discoveredNodeIds.value = [...updatedDiscovered];
      persistCurrentMapProgress();

      plannedRoutes.value = [];
      selectedPlanIndex.value = 0;
      planningTargetId.value = null;
      setStatus('Estacionado', false);
      enterParkedMode();
    }
  });

  const legStartTimes: number[] = [];
  let accumSec = 0;
  for (const leg of compiled.legs) {
    legStartTimes.push(accumSec);
    accumSec += leg.durationSec;
  }

  const originNodeId = route.nodeIds[0] ?? currentNodeId.value;
  const ctx: ActiveTravelContext = {
    legs: compiled.legs,
    legStartTimes,
    proxy,
    safeNodeId: originNodeId,
    safeStopTimeSec: 0
  };
  activeTravelContext = ctx;

  const animTracker: TravelAnimTracker = {
    lastX: proxy.x,
    lastY: proxy.y,
    distancePx: 0
  };
  appendLegListToTimeline(tl, proxy, compiled.legs, true, animTracker);

  if (!route.isFly && compiled.legs.length > 0) {
    const cityBoxes = buildCitySafeBoxes(graph);
    const officialZoneGrid = props.worldRuntime?.zoneGrid ?? null;

    let accumDistPx = 0;
    let nextRollAtDistPx = TRANSIT_ROLL_SPACING_PX * 0.5;
    for (const leg of compiled.legs) {
      const targetNode = graph.nodesById.get(leg.targetNodeId);
      const startNode = graph.nodesById.get(leg.startNodeId);
      const legStartDist = accumDistPx;
      const legEndDist = accumDistPx + leg.lengthPx;

      while (nextRollAtDistPx <= legEndDist) {
        const frac =
          leg.lengthPx > 0
            ? Math.min(1, Math.max(0, (nextRollAtDistPx - legStartDist) / leg.lengthPx))
            : 0;
        const rollX = leg.startX + (leg.endX - leg.startX) * frac;
        const rollY = leg.startY + (leg.endY - leg.startY) * frac;
        const zoneCode = officialZoneGrid
          ? getZoneCodeAtPixel(officialZoneGrid, rollX, rollY, CANVAS_TILE_SIZE)
          : ZONE_CODE_UNASSIGNED;
        const insideAnyCity =
          zoneCode === ZONE_CODE_SAFE || isPointInsideAnyCity(rollX, rollY, cityBoxes);

        const triggerAt = leg.startTimeSec + leg.durationSec * frac;
        const resolveNodeForZoneCode = (code: number): AdventureWorldNode | null => {
          if (code <= 0 || code === ZONE_CODE_SAFE) return null;
          const prefix = `kanto_r${code}`;
          const prefixedRoute = `route_${prefix}`;
          const canonicalId = `route${code}`;
          const matchesRouteCode = (nodeId: string): boolean =>
            nodeId === canonicalId ||
            nodeId === prefix ||
            nodeId.startsWith(`${prefix}_`) ||
            nodeId === prefixedRoute ||
            nodeId.startsWith(`${prefixedRoute}_`);
          if (targetNode && !targetNode.isPrimary && matchesRouteCode(targetNode.id)) {
            return targetNode;
          }
          if (startNode && !startNode.isPrimary && matchesRouteCode(startNode.id)) {
            return startNode;
          }
          return graph.nodes.find((n) => !n.isPrimary && matchesRouteCode(n.id)) ?? null;
        };
        const zoneMatchedNode =
          zoneCode !== ZONE_CODE_UNASSIGNED && zoneCode !== ZONE_CODE_SAFE
            ? resolveNodeForZoneCode(zoneCode)
            : null;
        // When officialZoneGrid is active, unassigned (0) and safe (255) tiles are intentionally encounter-free.
        const checkNode = officialZoneGrid
          ? zoneMatchedNode
          : targetNode && !targetNode.isPrimary
            ? targetNode
            : startNode && !startNode.isPrimary
              ? startNode
              : null;

        if (!insideAnyCity && checkNode) {
          const isSingleLeg = route.nodeIds.length === 2;
          const hasWildHabitat =
            leg.terrain === 'water' || checkNode.hasTallGrass || checkNode.role === 'cave';
          tl.call(
            () => {
              if (!isSingleLeg) {
                currentNodeId.value = checkNode.id;
                ctx.safeNodeId = checkNode.id;
                ctx.safeStopTimeSec = triggerAt;
              }
              emit('transit-node-entered', {
                nodeId: checkNode.id,
                nodeName: checkNode.name,
                isSettlement: Boolean(checkNode.isPrimary),
                hasWildHabitat,
                terrain: leg.terrain === 'water' ? 'water' : 'land',
                isFly: route.isFly,
                stepIndex: 1,
                totalSteps: Math.max(1, route.nodeIds.length - 1)
              });
            },
            undefined,
            triggerAt
          );
        }
        nextRollAtDistPx += TRANSIT_ROLL_SPACING_PX;
      }
      accumDistPx = legEndDist;
    }
  }

  activeTravelTimeline = tl;
}

function ensureHealthyTeamToAct(): boolean {
  if (playerAdapter.value.hasHealthyTeam.value) return true;
  showActionAlert(
    '🚫 No podés salir de la ciudad con todo tu equipo debilitado.\nCurá al menos 1 Pokémon en el Centro Pokémon.'
  );
  return false;
}

const hasFlyRouteOption = computed<boolean>(() =>
  plannedRoutes.value.some((candidate) => candidate.isFly)
);

function startPlannedRoute(route: AdventurePlannedRoute | null | undefined): void {
  if (!route) return;
  if (!canEnterRouteNodes(route.nodeIds, route.isFly)) return;
  executeTravelRoute(route);
}

function confirmTravel(): void {
  if (!ensureHealthyTeamToAct()) return;
  const selected = selectedPlanRoute.value;
  const nonFlyRoute =
    selected && !selected.isFly
      ? selected
      : (plannedRoutes.value.find((candidate) => !candidate.isFly) ?? selected);
  startPlannedRoute(nonFlyRoute);
}

function confirmFlyTravel(): void {
  if (!ensureHealthyTeamToAct()) return;
  startPlannedRoute(plannedRoutes.value.find((candidate) => candidate.isFly));
}

function travelToAdjacent(targetId: DisplayText): void {
  if (!ensureHealthyTeamToAct()) return;
  if (playerAdapter.value.beforeEnterNode && !playerAdapter.value.beforeEnterNode(targetId)) return;
  const graph = worldGraph.value;
  if (!graph || isMoving.value) return;

  const search = findAdventureRoutes(
    graph,
    currentNodeId.value,
    targetId,
    playerInventory.value,
    discoveredSet.value,
    activeGateContext.value,
    { bypassFlyDiscovery: Boolean(playerAdapter.value.isDebugFlyEnabled?.value) }
  );
  const direct = search.routes.find((r) => !r.isFly) ?? search.routes[0];
  if (!direct) {
    showActionAlert(
      search.blockReason
        ? `🚫 Camino bloqueado:\n${search.blockReason}`
        : '🚫 No puedes avanzar hacia esa zona todavía.'
    );
    return;
  }
  plannedRoutes.value = [direct];
  selectedPlanIndex.value = 0;
  executeTravelRoute(direct);
}

function resolveStepFacing(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): SpriteFacingDirection {
  const dx = toX - fromX;
  const dy = toY - fromY;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'down' : 'up';
}

function finishHuntAndReturnToRoad(): void {
  const graph = worldGraph.value;
  const node = currentNodeObj.value;
  if (!graph || !node || !currentHuntTile) {
    abortActiveHunt();
    setStatus('Estacionado', false);
    enterParkedMode(true);
    return;
  }

  const returnPlan = compileWildHuntReturnPlan(graph, node, currentHuntTile, {
    allowSurf: playerInventory.value.Surf,
    hasBike: effectiveUseBike.value,
    blockedTileKeys: activeObstacleBlockedKeys.value
  });
  if (returnPlan.legs.length === 0) {
    abortActiveHunt();
    setStatus('Estacionado', false);
    enterParkedMode(true);
    return;
  }

  const proxy = {
    x: playerPixelX.value,
    y: playerPixelY.value,
    opacity: 1
  };
  isMoving.value = true;
  const tl = gsap.timeline({
    onComplete: () => {
      const lastLeg = returnPlan.legs[returnPlan.legs.length - 1];
      if (lastLeg && lastLeg.kind !== 'fly') {
        playerDirection.value = lastLeg.direction;
        walkFrame.value = resolvePlayerIdleFrame(resolveLegMotionMode(lastLeg));
      }
      flushPendingWalkSteps();
      activeTravelTimeline = null;
      activeTravelContext = null;
      isMoving.value = false;
      abortActiveHunt();
      setStatus('Estacionado', false);
      enterParkedMode(true);
    }
  });
  const animTracker: TravelAnimTracker = {
    lastX: proxy.x,
    lastY: proxy.y,
    distancePx: huntCumulativeDistancePx
  };
  appendLegListToTimeline(tl, proxy, returnPlan.legs, true, animTracker);
  activeTravelTimeline = tl;
}

function runNextWildHuntPatrolStep(): void {
  const node = currentNodeObj.value;
  const surface = activeHuntSurface.value;
  if (!isHunting.value || !node || !surface || !currentHuntTile) return;
  if (props.paused) return;
  if (isStoppingHunt.value) {
    finishHuntAndReturnToRoad();
    return;
  }

  const liveHunt = liveWildHuntState.value;
  const nextTile = pickNextWildHuntStep(
    node,
    surface,
    currentHuntTile,
    previousHuntTile,
    huntStepsCount.value,
    {
      blockedTileKeys: activeObstacleBlockedKeys.value,
      widthTiles: worldGraph.value?.widthTiles,
      tilesOverride: surface === 'water' ? liveHunt?.waterHuntTiles : liveHunt?.tallGrassTiles
    }
  );
  if (!nextTile) {
    finishHuntAndReturnToRoad();
    return;
  }

  const targetX = nextTile.x * CANVAS_TILE_SIZE + HALF_TILE_PX;
  const targetY = nextTile.y * CANVAS_TILE_SIZE + HALF_TILE_PX;
  const proxy = { x: playerPixelX.value, y: playerPixelY.value };
  const stepDistancePx = Math.hypot(targetX - proxy.x, targetY - proxy.y);
  const facing = resolveStepFacing(proxy.x, proxy.y, targetX, targetY);
  const patrolMode: PlayerMotionMode =
    surface === 'water' ? 'surf' : effectiveUseBike.value ? 'bike' : 'walk';
  const stepDurationSec = computeTravelLegDurationSec(stepDistancePx, patrolMode);
  const tracker: TravelAnimTracker = {
    lastX: proxy.x,
    lastY: proxy.y,
    distancePx: huntCumulativeDistancePx
  };
  activeTravelTerrain.value = surface === 'water' ? 'water' : 'land';
  playerDirection.value = facing;

  activeHuntTween = gsap.to(proxy, {
    x: targetX,
    y: targetY,
    duration: stepDurationSec,
    ease: 'none',
    onStart: () => {
      const startFrame = resolvePlayerStepFrame(patrolMode, tracker.distancePx);
      walkFrame.value = startFrame;
      const spriteFrame = resolvePlayerSpriteFrame(
        activeSkin.value,
        patrolMode,
        facing,
        startFrame
      );
      worldCanvasRef.value?.followWorldPoint(proxy.x, proxy.y, 1, spriteFrame);
    },
    onUpdate: () => {
      syncAnimatedSpriteFrame(tracker, proxy.x, proxy.y, 1, patrolMode, facing, true);
      huntCumulativeDistancePx = tracker.distancePx;
    },
    onComplete: () => {
      activeHuntTween = null;
      playerPixelX.value = targetX;
      playerPixelY.value = targetY;
      previousHuntTile = currentHuntTile;
      currentHuntTile = nextTile;
      huntStepsCount.value += 1;

      if (rollHuntStepEncounter(surface)) {
        const encounterPayload: WildHuntEncounterEvent = {
          routeNodeId: node.id,
          routeName: node.name,
          surface,
          tileX: nextTile.x,
          tileY: nextTile.y,
          stepsTaken: huntStepsCount.value
        };
        emit('wild-hunt-encounter', encounterPayload);
        void playerAdapter.value.onWildHuntEncounter(encounterPayload);
      }

      if (isStoppingHunt.value) {
        finishHuntAndReturnToRoad();
        return;
      }
      if (props.paused) return;
      runNextWildHuntPatrolStep();
    }
  });
}

function isCaveDungeonNode(node: AdventureWorldNode): boolean {
  return Boolean(node.isUnifiedCaveMassif) || node.role === 'cave' || node.type === 'cave_entrance';
}

function runNextInCaveHuntPulseStep(): void {
  const node = currentNodeObj.value;
  const surface = activeHuntSurface.value;
  if (!isHunting.value || !node || !surface) return;
  if (props.paused) return;
  if (isStoppingHunt.value) {
    finishHuntAndReturnToRoad();
    return;
  }

  const patrolMode: PlayerMotionMode =
    surface === 'water' ? 'surf' : effectiveUseBike.value ? 'bike' : 'walk';
  const facing = IN_CAVE_FACING_CYCLE[huntStepsCount.value % IN_CAVE_FACING_CYCLE.length]!;
  const stepFrame = resolvePlayerStepFrame(patrolMode, (huntStepsCount.value + 1) * HALF_TILE_PX);
  const proxy = { phase: 0 };

  activeTravelTerrain.value = surface === 'water' ? 'water' : 'land';
  playerDirection.value = facing;
  walkFrame.value = stepFrame;

  activeHuntTween = gsap.to(proxy, {
    phase: 1,
    duration: IN_CAVE_HUNT_STEP_DURATION_SEC,
    ease: 'sine.inOut',
    onUpdate: () => {
      const pulseOpacity = 1 - (1 - IN_CAVE_PULSE_MIN_OPACITY) * Math.sin(proxy.phase * Math.PI);
      const spriteFrame = resolvePlayerSpriteFrame(activeSkin.value, patrolMode, facing, stepFrame);
      worldCanvasRef.value?.followWorldPoint(node.pixelX, node.pixelY, pulseOpacity, spriteFrame);
    },
    onComplete: () => {
      activeHuntTween = null;
      playerOpacity.value = 1;
      huntStepsCount.value += 1;

      if (rollHuntStepEncounter(surface)) {
        const encounterPayload: WildHuntEncounterEvent = {
          routeNodeId: node.id,
          routeName: node.name,
          surface,
          tileX: node.gridX,
          tileY: node.gridY,
          stepsTaken: huntStepsCount.value
        };
        emit('wild-hunt-encounter', encounterPayload);
        void playerAdapter.value.onWildHuntEncounter(encounterPayload);
      }

      if (isStoppingHunt.value) {
        finishHuntAndReturnToRoad();
        return;
      }
      runNextInCaveHuntPulseStep();
    }
  });
}

function clearFishingTimers(): void {
  fishingCastTimer?.kill();
  fishingCastTimer = null;
  fishingBiteTimer?.kill();
  fishingBiteTimer = null;
  fishingBobberWorldPos.value = null;
  isFishingBite.value = false;
  activeFishingWaterTile = null;
}

function runNextFishingCastCycle(): void {
  const node = currentNodeObj.value;
  const waterTile = activeFishingWaterTile;
  if (!isHunting.value || activeHuntSurface.value !== 'fishing' || !node || !waterTile) return;
  if (props.paused) return;
  if (isStoppingHunt.value) {
    clearFishingTimers();
    finishHuntAndReturnToRoad();
    return;
  }

  fishingBobberWorldPos.value = {
    x: waterTile.x * CANVAS_TILE_SIZE + HALF_TILE_PX,
    y: waterTile.y * CANVAS_TILE_SIZE + HALF_TILE_PX
  };
  isFishingBite.value = false;
  setStatus('Pescando en la orilla...', true);

  fishingCastTimer = gsap.delayedCall(FISHING_CAST_WAIT_SEC, () => {
    fishingCastTimer = null;
    if (!isHunting.value || isStoppingHunt.value || activeHuntSurface.value !== 'fishing') return;

    isFishingBite.value = true;
    huntStepsCount.value += 1;
    setStatus('¡Algo ha picado!', true);

    const encounterPayload: WildHuntEncounterEvent = {
      routeNodeId: node.id,
      routeName: node.name,
      surface: 'fishing',
      tileX: waterTile.x,
      tileY: waterTile.y,
      stepsTaken: huntStepsCount.value
    };
    emit('wild-hunt-encounter', encounterPayload);
    void playerAdapter.value.onWildHuntEncounter(encounterPayload);

    fishingBiteTimer = gsap.delayedCall(FISHING_BITE_FLASH_SEC, () => {
      fishingBiteTimer = null;
      isFishingBite.value = false;
      if (!isHunting.value || isStoppingHunt.value || props.paused) return;
      runNextFishingCastCycle();
    });
  });
}

function startWildHunt(surface: ContinentAdventureHuntSurface): void {
  if (!ensureHealthyTeamToAct()) return;
  const graph = worldGraph.value;
  const node = currentNodeObj.value;
  if (!graph || !node || isMoving.value || isHunting.value) return;
  if (playerAdapter.value.beforeEnterNode && !playerAdapter.value.beforeEnterNode(node.id)) return;

  if (surface === 'water' && !playerInventory.value.Surf) {
    showActionAlert('🌊 Necesitas la MO Surf para cazar Pokémon acuáticos.');
    return;
  }
  if (surface === 'fishing' && !hasFishingRod.value) {
    showActionAlert('🎣 Necesitás la Caña Vieja para pescar (conseguila en Ciudad Carmín).');
    return;
  }

  const liveHunt = liveWildHuntState.value;
  if (surface === 'tall_grass' && liveHunt?.blockedTallGrassReason) {
    showActionAlert(`🔒 ${liveHunt.blockedTallGrassReason}`);
    return;
  }
  if ((surface === 'water' || surface === 'fishing') && liveHunt?.blockedWaterReason) {
    showActionAlert(`🔒 ${liveHunt.blockedWaterReason}`);
    return;
  }

  const isCaveNode = isCaveDungeonNode(node);
  const canHuntInCave =
    isCaveNode &&
    (surface === 'water' || surface === 'fishing' ? node.hasWaterHunt : node.hasTallGrass);
  const entryPlan = canHuntInCave
    ? null
    : compileWildHuntEntryPlan(graph, node, surface, {
        allowSurf: playerInventory.value.Surf,
        hasBike: effectiveUseBike.value,
        blockedTileKeys: activeObstacleBlockedKeys.value,
        tallGrassTilesOverride: liveHunt?.tallGrassTiles,
        waterHuntTilesOverride: liveHunt?.waterHuntTiles
      });

  if (!entryPlan && !canHuntInCave) {
    showActionAlert(
      surface === 'fishing'
        ? '🎣 No hay una orilla con agua accesible para pescar en esta zona.'
        : surface === 'water'
          ? '🌊 No hay agua navegable accesible en esta zona.'
          : '🌿 No hay hierba alta accesible en esta zona.'
    );
    return;
  }

  cancelPlanning();
  clearFishingTimers();
  isParked.value = false;
  isHunting.value = true;
  activeHuntSurface.value = surface;
  isStoppingHunt.value = false;
  huntStepsCount.value = 0;
  huntCumulativeDistancePx = 0;
  currentHuntTile = null;
  previousHuntTile = null;
  activeTravelTerrain.value = node.isOnWater || surface === 'water' ? 'water' : 'land';

  if (canHuntInCave) {
    setStatus(
      surface === 'fishing'
        ? 'Pescando en la cueva...'
        : surface === 'water'
          ? 'Surfeando en cueva...'
          : 'Cazando en la cueva...',
      true
    );
    runNextInCaveHuntPulseStep();
    return;
  }

  setStatus(
    surface === 'fishing'
      ? 'Acercándose al agua...'
      : surface === 'water'
        ? 'Cazando en agua (Surf)...'
        : 'Cazando en hierba alta...',
    true
  );

  const beginAfterApproach = (): void => {
    currentHuntTile = entryPlan?.targetTile ?? null;
    if (currentHuntTile) {
      playerPixelX.value = currentHuntTile.x * CANVAS_TILE_SIZE + HALF_TILE_PX;
      playerPixelY.value = currentHuntTile.y * CANVAS_TILE_SIZE + HALF_TILE_PX;
    }
    if (isStoppingHunt.value) {
      clearFishingTimers();
      finishHuntAndReturnToRoad();
      return;
    }
    if (surface === 'fishing' && entryPlan?.waterTile) {
      activeFishingWaterTile = entryPlan.waterTile;
      const facing = entryPlan.facing ?? 'down';
      const fishMode: PlayerMotionMode = node.isOnWater ? 'surf' : 'walk';
      activeTravelTerrain.value = node.isOnWater ? 'water' : 'land';
      playerDirection.value = facing;
      walkFrame.value = resolvePlayerIdleFrame(fishMode);
      const standX = entryPlan.targetTile.x * CANVAS_TILE_SIZE + HALF_TILE_PX;
      const standY = entryPlan.targetTile.y * CANVAS_TILE_SIZE + HALF_TILE_PX;
      playerPixelX.value = standX;
      playerPixelY.value = standY;
      const idleFrame = resolvePlayerSpriteFrame(
        activeSkin.value,
        fishMode,
        facing,
        walkFrame.value
      );
      worldCanvasRef.value?.followWorldPoint(standX, standY, 1, idleFrame);
      runNextFishingCastCycle();
      return;
    }
    runNextWildHuntPatrolStep();
  };

  if (!entryPlan || entryPlan.legs.length === 0) {
    beginAfterApproach();
    return;
  }

  const proxy = {
    x: node.pixelX,
    y: node.pixelY,
    opacity: 1
  };
  const animTracker: TravelAnimTracker = {
    lastX: proxy.x,
    lastY: proxy.y,
    distancePx: 0
  };
  const tl = gsap.timeline({
    onComplete: () => {
      flushPendingWalkSteps();
      activeTravelTimeline = null;
      huntCumulativeDistancePx = animTracker.distancePx;
      beginAfterApproach();
    }
  });
  appendLegListToTimeline(tl, proxy, entryPlan.legs, true, animTracker);
  activeTravelTimeline = tl;
}

function stopWildHunt(): void {
  if (!isHunting.value || isStoppingHunt.value) return;
  isStoppingHunt.value = true;
  clearFishingTimers();
  setStatus('Volviendo al camino...', true);
  if (!activeHuntTween && !activeTravelTimeline) {
    finishHuntAndReturnToRoad();
  }
}

function exploreZone(): void {
  const node = currentNodeObj.value;
  if (!node) return;
  void playerAdapter.value.onExploreZone(node);
}

function executeUndergroundWarp(hotspot: ContinentAdventureBuildingHotspot): void {
  const graph = worldGraph.value;
  const targetId = hotspot.warpTargetNodeId;
  if (!graph || !targetId || isMoving.value || isHunting.value) return;

  const sourceId = currentNodeId.value;
  const sourceNode = graph.nodesById.get(sourceId);
  const destNode = graph.nodesById.get(targetId);
  if (!sourceNode || !destNode) return;

  const adjEntry = (graph.adjacency.get(sourceId) ?? []).find(
    (entry) =>
      entry.neighborId === targetId && Boolean(graph.edgesById.get(entry.edgeId)?.isTransitCaveWarp)
  );
  if (!adjEntry) return;

  const undergroundRoute: AdventurePlannedRoute = {
    nodeIds: [sourceId, targetId],
    edgeIds: [adjEntry.edgeId],
    waypoints: [
      { x: sourceNode.gridX, y: sourceNode.gridY },
      { x: destNode.gridX, y: destNode.gridY }
    ],
    totalCost: adjEntry.cost,
    isFly: false,
    waterRatio: 0,
    caveCount: 1,
    edgeCount: 1
  };
  executeTravelRoute(undergroundRoute);
}

function handleBuildingInteraction(event: BuildingInteractionEvent): void {
  const hotspot = activeBuildingHotspotsById.value.get(event.buildingId);
  if (hotspot?.gate) {
    const gateVerdict = evaluateRouteGate(hotspot.gate, activeGateContext.value);
    if (!gateVerdict.allowed) {
      showActionAlert(
        `🔒 ${gateVerdict.reason ?? 'Este lugar está bloqueado por requisitos de progresión.'}`
      );
      return;
    }
  }
  if (hotspot?.requiresHm && !playerInventory.value[hotspot.requiresHm]) {
    const blockedMsg =
      hotspot.requiresHm === 'Corte' // spanish-ok: ContinentAdventureHmId union member
        ? '🌳 Necesitas la MO Corte para acceder a este lugar.'
        : `🚫 Necesitas la MO ${hotspot.requiresHm} para acceder a este lugar.`;
    showActionAlert(blockedMsg);
    return;
  }
  if (event.actionKind === 'underground_warp' && hotspot?.warpTargetNodeId) {
    executeUndergroundWarp(hotspot);
    return;
  }
  const lowerBuildingId = event.buildingId.toLowerCase();
  if (lowerBuildingId.includes('pokemon_tower')) {
    travelToAdjacent('pokemon_tower');
    return;
  }
  if (lowerBuildingId.includes('cinnabar_mansion')) {
    travelToAdjacent('cinnabar_mansion');
    return;
  }
  void playerAdapter.value.onBuildingInteract(event);
}

function setCompanion(companionRaw: string): void {
  const next: AdventureCompanionId = isAdventureCompanionId(companionRaw) ? companionRaw : 'none';
  playerAdapter.value.setCompanion(next);
  updatePlayerIdleFrame();
}

function setSkin(skinRaw: PlayerSkinId): void {
  const next = resolveSafePlayerSkinId(skinRaw);
  playerAdapter.value.setSkin(next);
  void preloadPlayerSkinSprites(next);
}

function setBadgeCount(count: number): void {
  playerAdapter.value.setBadgeCount(count);
}

function toggleKeyItem(itemId: RouteGateKeyItemId): void {
  playerAdapter.value.toggleKeyItem(itemId);
}

function toggleStoryFlag(flagId: RouteGateStoryFlagId): void {
  playerAdapter.value.toggleStoryFlag(flagId);
}

function updateInventory(itemRaw: string, value: boolean): void {
  if (!isAdventureHmId(itemRaw)) return;
  playerAdapter.value.setInventoryFlag(itemRaw, value);
  if (itemRaw === 'Bicicleta' && !isMoving.value) updatePlayerIdleFrame(); // spanish-ok: ContinentAdventureHmId union member
  if (isPlanning.value) cancelPlanning();
}

function toggleInventoryModal(): void {
  showInventoryModal.value = !showInventoryModal.value;
}

function toggleRadarModal(): void {
  showRadarModal.value = !showRadarModal.value;
}

const RADAR_MODAL_KEYBOARD_PRIORITY = 10;
const selectedRadarIndex = ref(0);
const quickRadarHudLayout = useHudLayoutStore();
const { registerKeyboardHandler } = useKeyboardRouter();

watch(showRadarModal, (isOpen) => {
  if (isOpen) selectedRadarIndex.value = 0;
});

registerKeyboardHandler('overworld', (e: KeyboardEvent): boolean => {
  if (props.occluded) return false;
  if (quickRadarHudLayout.resolveKeybindAction(e.key, 'overworld') === 'quick_radar') {
    toggleRadarModal();
    return true;
  }
  return false;
});

registerKeyboardHandler(
  'modal',
  (e: KeyboardEvent): boolean => {
    if (!showRadarModal.value) return false;
    const cities = radarDiscoverableCities.value;
    if (cities.length === 0) return false;

    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      selectedRadarIndex.value = Math.max(0, selectedRadarIndex.value - 1);
      const city = cities[selectedRadarIndex.value];
      if (city && typeof globalThis.document !== 'undefined') {
        globalThis.document
          .getElementById(`btn-radar-city-${city.id}`)
          ?.scrollIntoView?.({ block: 'nearest' });
      }
      return true;
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      selectedRadarIndex.value = Math.min(cities.length - 1, selectedRadarIndex.value + 1);
      const city = cities[selectedRadarIndex.value];
      if (city && typeof globalThis.document !== 'undefined') {
        globalThis.document
          .getElementById(`btn-radar-city-${city.id}`)
          ?.scrollIntoView?.({ block: 'nearest' });
      }
      return true;
    }

    if (e.key === ' ' || e.key === 'Enter') {
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('button, a[href], [role="button"]') !== null
      ) {
        return false;
      }
      const city = cities[selectedRadarIndex.value];
      if (city) focusRadarCity(city);
      return true;
    }

    return false;
  },
  RADAR_MODAL_KEYBOARD_PRIORITY
);

function toggleDebugModal(): void {
  showDebugModal.value = !showDebugModal.value;
}

function debugUnlockAll(): void {
  const graph = worldGraph.value;
  if (!graph) return;
  discoveredNodeIds.value = graph.nodes.map((n) => n.id);
  persistCurrentMapProgress();
  toggleDebugModal();
  showActionAlert('🗺️ Todas las zonas del continente actual fueron descubiertas.');
}

function debugGiveAllMOs(): void {
  playerAdapter.value.setAllInventoryFlags({
    Corte: true,
    Surf: true,
    Fuerza: true,
    Torbellino: true,
    Cascada: true,
    Flauta: true,
    Medallas: true,
    Vuelo: true,
    Bicicleta: true
  });
  updatePlayerIdleFrame();
  toggleDebugModal();
  showActionAlert('🎒 Todas las MOs, Bicicleta y Medallas activadas.');
}

function debugTriggerSwarm(): void {
  const graph = worldGraph.value;
  if (!graph || graph.nodes.length === 0) return;
  const candidate = graph.nodes.find((n) => n.id !== currentNodeId.value) ?? graph.nodes[0]!;
  currentSwarmNodeId.value = candidate.id;
  toggleDebugModal();
  showActionAlert(`🔴 ¡Enjambre salvaje avistado en ${candidate.name}!`);
}

function debugHardReset(): void {
  const graph = worldGraph.value;
  if (!graph) return;
  abortActiveTravel();
  cancelPlanning();
  currentNodeId.value = graph.startNodeId;
  discoveredNodeIds.value = graph.startNodeId ? [graph.startNodeId] : [];
  currentSwarmNodeId.value = null;
  persistCurrentMapProgress();
  toggleDebugModal();
  enterParkedMode();
  showActionAlert('🗑️ Progreso del mapa actual reiniciado al punto de partida.');
}

function focusRadarCity(node: AdventureWorldNode): void {
  toggleRadarModal();
  isParked.value = false;
  worldCanvasRef.value?.centerCameraOn(node.pixelX, node.pixelY, true, getParkedCameraZoom());
}

watch(
  worldGraph,
  async (graph) => {
    if (!graph) return;
    const isNewMap = graph.mapKey !== lastLoadedMapKey;
    if (isNewMap) {
      lastLoadedMapKey = graph.mapKey;
      abortActiveTravel();
      cancelPlanning();
      const snapshot = playerAdapter.value.loadMapProgress(graph);
      currentNodeId.value = snapshot.currentNodeId;
      discoveredNodeIds.value = [...snapshot.discoveredNodeIds];
      currentSwarmNodeId.value = null;
      await nextTick();
      enterParkedMode(false);
    } else if (!graph.nodesById.has(currentNodeId.value) && graph.startNodeId) {
      currentNodeId.value = graph.startNodeId;
      await nextTick();
      enterParkedMode(false);
    }
  },
  { immediate: true }
);

watch(
  [
    () => props.productionMode,
    () => breedingStore.isBreeding,
    () => breedingStore.nextEggTime,
    () => breedingStore.warehouseEggs.length
  ],
  () => {
    scheduleBackgroundEggCheck();
  },
  { immediate: true }
);

onMounted(() => {
  void preloadPlayerSkinSprites(activeSkin.value);
  updateDayNightCycle();
  scheduleDayNightTick();
  props.worldRuntime?.ensureInitialized?.();
  if (props.productionMode && !breedingStore.isLoaded) {
    void breedingStore.loadDaycare();
  }
});

onActivated(() => {
  isViewActive.value = true;
  updateDayNightCycle();
  scheduleDayNightTick();
});

onDeactivated(() => {
  isViewActive.value = false;
  dayNightTimer?.kill();
  dayNightTimer = null;
});

onUnmounted(() => {
  isViewActive.value = false;
  cachedWorldGraph = null;
  clearFishingTimers();
  clearBackgroundEggTimer();
  abortActiveTravel();
  dayNightTimer?.kill();
  dayNightTimer = null;
});

function clearHuntTimersAndTween(): void {
  if (activeHuntTween) {
    activeHuntTween.kill();
    activeHuntTween = null;
  }
  if (fishingCastTimer) {
    fishingCastTimer.kill();
    fishingCastTimer = null;
  }
  if (fishingBiteTimer) {
    fishingBiteTimer.kill();
    fishingBiteTimer = null;
  }
}

function resumeActiveHuntLoop(): void {
  const node = currentNodeObj.value;
  const surface = activeHuntSurface.value;
  if (!isHunting.value || isStoppingHunt.value || props.paused || !node || !surface) return;
  if (surface === 'fishing') {
    runNextFishingCastCycle();
  } else if (isCaveDungeonNode(node)) {
    runNextInCaveHuntPulseStep();
  } else {
    runNextWildHuntPatrolStep();
  }
}

function stopHuntAndReturn(): void {
  clearHuntTimersAndTween();
  fishingBobberWorldPos.value = null;
  isFishingBite.value = false;
  playerOpacity.value = 1;
  if (!isHunting.value) {
    if (isMoving.value && activeTravelContext) {
      cancelActiveTravelAndReturn();
      return;
    }
    enterParkedMode(true);
    return;
  }
  isStoppingHunt.value = true;
  finishHuntAndReturnToRoad();
  if (props.paused && activeTravelTimeline) {
    activeTravelTimeline.pause();
  }
}

function stopHuntImmediate(): void {
  clearHuntTimersAndTween();
  isHunting.value = false;
  isStoppingHunt.value = false;
  activeHuntSurface.value = null;
  fishingBobberWorldPos.value = null;
  isFishingBite.value = false;
  playerOpacity.value = 1;
  enterParkedMode(false);
}

function teleportToNode(targetNodeId: DisplayText): void {
  const graph = worldGraph.value;
  if (!graph || !graph.nodesById.has(targetNodeId)) return;
  clearHuntTimersAndTween();
  abortActiveTravel();
  isHunting.value = false;
  isStoppingHunt.value = false;
  activeHuntSurface.value = null;
  fishingBobberWorldPos.value = null;
  isFishingBite.value = false;
  playerOpacity.value = 1;
  currentNodeId.value = targetNodeId;
  enterParkedMode(false);
}

watch(
  () => props.paused,
  (isPaused, wasPaused) => {
    if (isPaused) {
      flushPendingWalkSteps();
      clearHuntTimersAndTween();
      activeTravelTimeline?.pause();
      return;
    }
    if (wasPaused) {
      if (isMoving.value && activeTravelTimeline) {
        activeTravelTimeline.resume();
      }
      if (isHunting.value && !isStoppingHunt.value) {
        resumeActiveHuntLoop();
      }
    }
  }
);

function toggleOverviewMap(): void {
  if (isParked.value) {
    exitParkedMode();
  } else {
    enterParkedMode();
  }
}

function planTravelToQuestBeacon(beacon: AdventureQuestBeacon): void {
  const graph = worldGraph.value;
  if (!graph) return;

  let resolvedNodeId: DisplayText | null = null;

  if (beacon.travelNodeIds && beacon.travelNodeIds.length > 0) {
    let bestCost = Infinity;
    for (const candidate of beacon.travelNodeIds) {
      if (!graph.nodesById.has(candidate)) continue;
      if (candidate === currentNodeId.value) {
        resolvedNodeId = candidate;
        break;
      }
      const res = findAdventureRoutes(
        graph,
        currentNodeId.value,
        candidate,
        playerInventory.value,
        discoveredSet.value,
        activeGateContext.value,
        { bypassFlyDiscovery: Boolean(playerAdapter.value.isDebugFlyEnabled?.value) }
      );
      const cost = res.routes[0]?.totalCost ?? Infinity;
      if (cost < bestCost) {
        bestCost = cost;
        resolvedNodeId = candidate;
      }
    }
  }

  if (!resolvedNodeId && beacon.buildingId) {
    for (const node of graph.nodes) {
      const hasBuilding =
        node.urbanLayout?.buildings?.some((b) => b.id === beacon.buildingId) ||
        node.routeHotspots?.some((h) => h.id === beacon.buildingId);
      if (hasBuilding) {
        resolvedNodeId = node.id;
        break;
      }
    }
  }

  const finalNodeId = resolvedNodeId ?? beacon.nodeId;
  if (finalNodeId === currentNodeId.value && beacon.buildingId) {
    if (isPlanning.value) cancelPlanning();
    const hotspot = activeBuildingHotspotsById.value.get(beacon.buildingId);
    if (hotspot) {
      handleBuildingInteraction({
        poiId: hotspot.poiId,
        poiName: currentNodeObj.value?.name ?? hotspot.label,
        buildingId: hotspot.id,
        buildingType: hotspot.buildingType,
        actionKind: hotspot.actionKind,
        label: hotspot.label
      });
      return;
    }
  }
  planTravel(finalNodeId);
}

defineExpose({
  openDebugModal: toggleDebugModal,
  openInventoryModal: toggleInventoryModal,
  openRadarModal: toggleRadarModal,
  toggleOverviewMap,
  isParked,
  stopHuntImmediate,
  stopHuntAndReturn,
  abortActiveTravel,
  cancelActiveTravelAndReturn,
  teleportToNode,
  planTravel,
  planTravelToQuestBeacon
});
</script>

<template>
  <div class="kanto-adventure-view">
    <!-- Header (hidden in production embed; dev controls live inside global DEBUG button) -->
    <header v-if="!props.productionMode" class="kanto-header">
      <div class="kanto-header-left">
        <div class="kanto-title-wrap">
          <h1 class="kanto-title">
            <span class="kanto-title-text">{{ headerRegionTitle }}</span>
            <span class="kanto-status-wrap">
              <span class="kanto-status-dot" :class="statusDotClass" />
              <span class="kanto-status-label">{{ statusText }}</span>
            </span>
          </h1>
        </div>

        <button
          id="btn-header-inventory"
          v-gsap-hover="'button'"
          type="button"
          class="kanto-inventory-btn"
          @click="toggleInventoryModal"
        >
          <PVIcon name="bag" :size="16" class="kanto-inventory-icon" />
          <span class="kanto-inventory-label">Equipo</span>
        </button>

        <slot name="header-selector" :disabled="isMoving" :select-map="handleSelectMap" />
      </div>

      <div
        id="btn-header-location"
        role="button"
        tabindex="0"
        aria-label="Centrar en ubicación actual"
        class="kanto-location-pill"
        @click="returnToCurrentLocation"
        @keydown.enter.prevent="returnToCurrentLocation"
      >
        <span class="kanto-location-kicker">
          <span>Ubicación</span>
          <PVIcon name="location" :size="16" />
        </span>
        <span class="kanto-location-name">{{ currentNodeObj?.name || 'Cargando...' }}</span>
      </div>
    </header>

    <!-- Swarm Alert Pill -->
    <div
      v-if="currentSwarmNodeId && !isPlanning && worldGraph"
      v-show="!props.occluded"
      id="adv-swarm-alert"
      class="kanto-swarm-pill"
    >
      <span class="emoji">🔴</span>
      <span class="kanto-swarm-text"
        >Enjambre en: {{ worldGraph.nodesById.get(currentSwarmNodeId)?.name }}</span
      >
    </div>

    <!-- Real Generated 32px/tile GBA World Map -->
    <AdventureWorldCanvas
      ref="worldCanvasRef"
      :world-source="props.worldRuntime?.worldSource ?? null"
      :viewport-engine-factory="props.viewportEngineFactory"
      :graph="worldGraph"
      :current-node-id="currentNodeId"
      :discovered-set="discoveredSet"
      :current-swarm-node-id="currentSwarmNodeId"
      :is-moving="isMoving"
      :is-hunting="isHunting"
      :is-parked="isParked"
      :is-planning="isPlanning"
      :is-flying="isFlying"
      :is-surfing="isSurfing"
      :has-bike="effectiveUseBike"
      :player-direction="playerDirection"
      :walk-frame="walkFrame"
      :player-pixel-x="playerPixelX"
      :player-pixel-y="playerPixelY"
      :player-opacity="playerOpacity"
      :active-skin="activeSkin"
      :active-companion="activeCompanion"
      :companion-sprite-url="companionSpriteUrl"
      :planned-routes="plannedRoutes"
      :selected-plan-index="selectedPlanIndex"
      :building-hotspots="activeBuildingHotspots"
      :day-night-overlay-color="dayNightOverlayColor"
      :is-fog-active="isFogActive"
      :is-fishing="isActivelyFishing"
      :fishing-bobber-world-pos="fishingBobberWorldPos"
      :is-fishing-bite="isFishingBite"
      :gate-obstacles="activeGateObstacles"
      :quest-beacons="props.questBeacons"
      :resolve-node-marker="props.resolveNodeMarker"
      :vision-radius-world-px="props.visionRadiusWorldPx"
      :on-vision-mask-update="props.onVisionMaskUpdate"
      :occluded="props.occluded"
      :low-power="props.lowPower"
      :active-roaming-bird="props.activeRoamingBird"
      :current-route-id="props.currentRouteId"
      @select-poi="planTravel"
      @building-interact="handleBuildingInteraction"
      @gate-obstacle-click="handleGateObstacleClick"
      @quest-beacon-click="(beacon) => emit('quest-beacon-click', beacon)"
      @territory-flag-click="(routeId) => emit('territory-flag-click', routeId)"
      @focus-player="returnToCurrentLocation"
      @user-pan-start="handleUserPanStart"
      @camera-change="handleCameraChange"
      @prewarm-ready="emit('prewarm-ready')"
    />

    <!-- Floating Action Tools (standalone sandbox only; production uses KantoMmoHudOverlay map_tools widget) -->
    <aside
      v-if="!props.productionMode"
      id="floating-tools"
      class="floating-tools-container"
      :class="{ 'tools-hidden': isMoving || isHunting || isPlanning }"
    >
      <button
        id="btn-free-map"
        v-gsap-hover="'button'"
        type="button"
        class="floating-btn"
        :title="isParked ? 'Ver Mapa Completo' : 'Volver a Ubicación'"
        :aria-label="isParked ? 'Ver Mapa Completo' : 'Volver a Ubicación'"
        @click="isParked ? exitParkedMode() : enterParkedMode()"
      >
        <PVIcon :name="isParked ? 'map' : 'location'" :size="16" />
      </button>
      <button
        id="btn-radar"
        v-gsap-hover="'button'"
        type="button"
        class="floating-btn"
        title="Radar Rápido"
        aria-label="Radar Rápido"
        @click="toggleRadarModal"
      >
        <PVIcon name="compass" :size="16" />
      </button>
      <button
        v-if="!props.productionMode"
        id="btn-debug"
        v-gsap-hover="'button'"
        type="button"
        class="floating-btn btn-debug-color"
        title="Menú de Testers (Debug)"
        @click="toggleDebugModal"
      >
        <span class="emoji">🐛</span>
      </button>
    </aside>

    <!-- Fixed Tactile Pokédex Orbit Plates (non-editable in Settings -> HUD) -->
    <AdventureOrbitNav
      v-show="!props.occluded"
      :adjacent-buttons="adjacentButtons"
      :visible="isParked && !isMoving && !isPlanning && !isHunting"
      :player-screen-pos="playerScreenPos"
      :viewport-bounds="hudViewportBounds"
      :camera-zoom="liveCameraState?.zoom ?? null"
      :player-half-width-px="playerVisualMetrics?.halfWidthPx ?? null"
      :player-half-height-px="playerVisualMetrics?.halfHeightPx ?? null"
      :dock-top-px="measuredLocationDockTopPx"
      @travel-adjacent="travelToAdjacent"
    />

    <!-- Editable Bottom Location & Hunt Action Dock -->
    <AdventureLocationHud
      v-show="!props.occluded"
      :current-node="currentNodeObj"
      :building-hotspots="activeBuildingHotspots"
      :visible="isParked && !isMoving && !isPlanning && !isHunting"
      :has-surf="playerInventory.Surf"
      :has-fishing-rod="hasFishingRod"
      :has-tall-grass-override="liveWildHuntState?.hasTallGrass"
      :has-water-hunt-override="liveWildHuntState?.hasWaterHunt"
      :tall-grass-blocked-reason="liveWildHuntState?.blockedTallGrassReason ?? null"
      :water-blocked-reason="liveWildHuntState?.blockedWaterReason ?? null"
      :is-hunting="isHunting"
      :active-hunt-surface="activeHuntSurface"
      :is-stopping-hunt="isStoppingHunt"
      :hunt-steps-count="huntStepsCount"
      :widget-style="props.dockStyle ?? null"
      :is-edit-mode="props.dockIsEditMode ?? false"
      :is-positioned="props.dockIsPositioned ?? false"
      :is-hidden-by-layout="props.dockIsHiddenByLayout ?? false"
      @explore="exploreZone"
      @hunt-wild="startWildHunt"
      @stop-hunt="stopWildHunt"
      @building-interact="handleBuildingInteraction"
      @dock-pointer-down="emit('dock-pointer-down', $event)"
      @dock-top-change="(top) => (measuredLocationDockTopPx = top)"
      @reset-position="emit('dock-reset-position')"
    />

    <!-- GPS Route Planning Panel -->
    <div
      v-show="!props.occluded"
      id="planning-ui-panel"
      :class="{ 'planning-hidden': !isPlanning }"
    >
      <div class="planning-card">
        <div class="planning-header">
          <h3 class="planning-title">
            <PVIcon name="location" :size="16" class="planning-pin-icon" />
            <span>{{ planningTargetLabel }}</span>
          </h3>
          <span class="planning-badge">
            <template v-if="selectedPlanRoute?.isFly">
              <span class="emoji">🦅</span> Vuelo
            </template>
            <template v-else-if="selectedPlanRoute">
              Opción {{ selectedPlanIndex + 1 }}/{{ plannedRoutes.length }}
            </template>
            <template v-else>...</template>
          </span>
        </div>

        <div v-if="selectedPlanRoute" class="planning-stats-box">
          <p class="planning-stats-title">Resumen de Ruta Real</p>
          <div class="planning-stats-grid">
            <div class="planning-stat-item" title="Tramos">
              <span class="emoji planning-stat-icon">🛤️</span>
              <span class="planning-stat-val">{{ selectedPlanRoute.edgeCount }} tramos</span>
            </div>
            <div class="planning-stat-item" title="Agua / Surf">
              <span class="emoji planning-stat-icon">🌊</span>
              <span class="planning-stat-val"
                >{{ Math.round(selectedPlanRoute.waterRatio * 100) }}%</span
              >
            </div>
            <div class="planning-stat-item" title="Túneles">
              <span class="emoji planning-stat-icon">🕳️</span>
              <span class="planning-stat-val">{{ selectedPlanRoute.caveCount }}</span>
            </div>
            <div class="planning-stat-item" title="Distancia">
              <span class="emoji planning-stat-icon">📏</span>
              <span class="planning-stat-val">{{ Math.round(selectedPlanRoute.totalCost) }}</span>
            </div>
          </div>
        </div>

        <div class="planning-actions">
          <button
            id="btn-planning-cancel"
            type="button"
            class="planning-btn-cancel"
            @click="cancelPlanning"
          >
            Cancelar
          </button>
          <button
            v-if="plannedRoutes.length > 1"
            id="btn-planning-alt"
            type="button"
            class="planning-btn-alt"
            @click="nextAlternative"
          >
            <PVIcon name="refresh" :size="16" /> Alternativa
          </button>
          <button
            v-if="hasFlyRouteOption"
            id="btn-planning-fly"
            type="button"
            class="planning-btn-alt"
            @click="confirmFlyTravel"
          >
            Volar
          </button>
          <button id="btn-planning-go" type="button" class="planning-btn-go" @click="confirmTravel">
            {{ hasFlyRouteOption ? 'Ir' : '¡VIAJAR!' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Active Traveling Floating Progress -->
    <div
      v-if="isMoving"
      v-show="!props.occluded"
      id="travel-floating-progress"
      class="adv-floating-progress travel-floating-progress"
    >
      <div class="adv-progress-bar travel-progress-track">
        <div class="adv-progress-fill travel-progress-fill" :style="travelProgressScaleStyle" />
      </div>
      <span class="adv-progress-text travel-progress-text">{{ travelProgressText }}</span>
    </div>

    <!-- Custom Alert Dialog -->
    <BaseModal
      id="adv-alert-modal"
      :show="alertOpen"
      hide-header
      max-width="380px"
      padding="raw"
      @close="closeAlert"
    >
      <div class="kanto-alert-body">
        <p class="kanto-alert-msg">{{ alertMsg }}</p>
        <button
          id="btn-alert-close"
          v-gsap-hover="'button'"
          type="button"
          class="kanto-alert-btn"
          @click="closeAlert"
        >
          <i class="fas fa-caret-down" aria-hidden="true" />
          <span>Siguiente</span>
        </button>
      </div>
    </BaseModal>

    <!-- Radar Modal -->
    <BaseModal
      id="adv-radar-modal"
      :show="showRadarModal"
      emoji="🧭"
      title="RADAR RÁPIDO"
      max-width="380px"
      padding="raw"
      header-background="linear-gradient(180deg, var(--yellow-400), var(--amber-500, #f59e0b))"
      title-color="var(--slate-950)"
      accent-color="var(--yellow-400)"
      @close="toggleRadarModal"
    >
      <div class="kanto-radar-body">
        <button
          v-for="(city, idx) in radarDiscoverableCities"
          :id="`btn-radar-city-${city.id}`"
          :key="city.id"
          v-gsap-hover="'button'"
          type="button"
          class="kanto-radar-city-btn"
          :class="{ 'is-kb-selected': !uiStore.isTouchDevice && idx === selectedRadarIndex }"
          @click="focusRadarCity(city)"
        >
          <PVIcon name="location" :size="16" />
          <span>{{ city.name }}</span>
        </button>
      </div>
      <template #footer>
        <button
          id="btn-radar-close"
          v-gsap-hover="'button'"
          type="button"
          class="kanto-radar-close-btn"
          @click="toggleRadarModal"
        >
          Cerrar
        </button>
      </template>
    </BaseModal>

    <slot
      name="sandbox-modals"
      :show-inventory="showInventoryModal"
      :show-debug="showDebugModal"
      :active-skin="activeSkin"
      :active-companion="activeCompanion"
      :player-inventory="playerInventory"
      :badge-count="playerBadgeCount"
      :key-items="playerKeyItems"
      :story-flags="playerStoryFlags"
      :set-skin="setSkin"
      :set-companion="setCompanion"
      :update-inventory="updateInventory"
      :set-badge-count="setBadgeCount"
      :toggle-key-item="toggleKeyItem"
      :toggle-story-flag="toggleStoryFlag"
      :toggle-inventory="toggleInventoryModal"
      :toggle-debug="toggleDebugModal"
      :debug-unlock-all="debugUnlockAll"
      :debug-give-all-mos="debugGiveAllMOs"
      :debug-trigger-swarm="debugTriggerSwarm"
      :debug-hard-reset="debugHardReset"
    />
  </div>
</template>

<style lang="scss" scoped>
@use '@/styles/core/tools' as *;

.kanto-adventure-view {
  position: relative;
  display: flex;
  flex-direction: column;
  color: var(--white);
  font-family: $font-family-sans;
  inline-size: 100%;
  block-size: 100%;
  overflow: hidden;
}

.kanto-header {
  position: relative;
  z-index: var(--z-hud);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
  height: 64px;
  padding: $spacing-xs 10px;
  background: linear-gradient(180deg, var(--red-500, #ef4444), var(--red-600));
  color: var(--white);
  border-bottom: 4px solid var(--red-800, #991b1b);
  flex-shrink: 0;
  box-shadow: var(--shadow-lg);

  @media (width >= 768px) {
    height: 70px;
    padding: $spacing-xs 20px;
    border-bottom-width: 5px;
  }
}

.kanto-header-left {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  min-width: 0;
  flex: 1;

  @media (width >= 768px) {
    gap: $spacing-sm;
  }
}

.kanto-title-wrap {
  display: none;
  min-width: 0;

  @media (width >= 640px) {
    display: block;
  }
}

.kanto-title {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  margin: 0;
  color: var(--yellow-300, #fde047);
  font-size: var(--font-16);
  font-weight: $font-weight-black;
  letter-spacing: 0.08em;
  text-shadow: 0 2px 2px Rgb(0 0 0 / 50%);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  @media (width >= 768px) {
    font-size: var(--font-18);
  }
}

.kanto-status-wrap {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
}

.kanto-status-dot {
  width: 8px;
  height: 8px;
  border-radius: $radius-full;
  flex-shrink: 0;

  &.is-idle {
    background: var(--emerald-400);
  }

  &.is-moving {
    background: var(--yellow-400);
  }
}

.kanto-status-label {
  color: var(--red-100, #fee2e2);
  font-size: var(--font-8);
  font-weight: $font-weight-bold;
  letter-spacing: 0.05em;
  text-transform: uppercase;

  @media (width >= 768px) {
    font-size: var(--font-9);
  }
}

.kanto-inventory-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-2xs;
  min-width: 40px;
  min-height: 40px;
  padding: 6px 10px;
  border: 2px solid var(--blue-800, #1e40af);
  border-radius: $radius-xl;
  background: linear-gradient(180deg, var(--blue-500), var(--blue-600));
  color: var(--white);
  cursor: pointer;
  flex-shrink: 0;
  box-shadow: var(--shadow-sm);
}

.kanto-inventory-icon {
  font-size: var(--font-16);
}

.kanto-inventory-label {
  display: none;
  font-size: var(--font-12);
  font-weight: $font-weight-black;

  @media (width >= 640px) {
    display: inline;
  }
}

.kanto-location-pill {
  max-width: 132px;
  padding: $spacing-2xs 10px;
  border: 2px solid var(--slate-600);
  border-radius: $radius-xl;
  background: var(--slate-900);
  text-align: right;
  cursor: pointer;
  flex-shrink: 0;

  @media (width >= 640px) {
    max-width: 220px;
    padding: 6px 12px;
  }
}

.kanto-location-kicker {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: $spacing-2xs;
  color: var(--slate-400);
  font-size: var(--font-8);
  font-weight: $font-weight-black;
  letter-spacing: 0.06em;
  text-transform: uppercase;

  @media (width >= 768px) {
    font-size: var(--font-9);
  }
}

.kanto-location-name {
  display: block;
  color: var(--white);
  font-size: var(--font-12);
  font-weight: $font-weight-bold;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  @media (width >= 768px) {
    font-size: var(--font-14);
  }
}

.kanto-swarm-pill {
  position: absolute;
  top: 74px;
  left: 12px;
  z-index: calc(var(--z-hud) - 1);
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  max-width: 65dvw;
  padding: $spacing-2xs $spacing-sm;
  border: 2px solid var(--red-800, #991b1b);
  border-radius: $radius-full;
  background: var(--red-600);
  color: var(--white);
  font-size: var(--font-10);
  font-weight: $font-weight-black;
  box-shadow: var(--shadow-lg);

  @media (width >= 768px) {
    font-size: var(--font-12);
  }
}

.floating-tools-container {
  position: fixed;
  z-index: var(--z-hud);
  display: flex;
  flex-direction: column;
  gap: $spacing-md-alt;
  inset-block-start: 126px;
  inset-inline-end: 14px;
  pointer-events: auto;

  &.tools-hidden {
    opacity: 0;
    transform: Translatex(20px);
    pointer-events: none;
  }

  @media (width <= 640px) {
    gap: $spacing-sm;
    inset-block-start: 124px;
    inset-inline-end: 10px;
  }

  @media (height <= 500px) {
    flex-direction: row;
    gap: $spacing-xs;
    inset-block-start: 118px;
    inset-inline-end: 10px;
  }
}

.floating-btn {
  display: flex;
  justify-content: center;
  align-items: center;
  border: 2.5px solid var(--slate-100, #f3f4f6);
  border-radius: $radius-full;
  background: linear-gradient(145deg, var(--slate-700, #374151), var(--slate-800, #1f2937));
  color: var(--white);
  font-size: var(--font-20);
  inline-size: 44px;
  block-size: 44px;
  box-shadow: var(--shadow-card);
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;

  &:active {
    transform: Scale(0.9);
  }

  @media (width <= 640px) {
    font-size: var(--font-18);
    border-width: 2px;
  }
}

.btn-debug-color {
  background: linear-gradient(145deg, var(--purple-700, #7e22ce), var(--purple-900, #581c87));
  border-color: var(--purple-400);
}

#planning-ui-panel {
  position: fixed;
  z-index: var(--z-hud);
  display: flex;
  justify-content: center;
  padding-block: 12px 20px;
  padding-inline: 16px;
  inline-size: 100dvw;
  inset-block-end: 0;
  inset-inline-start: 0;
  pointer-events: none;
  box-sizing: border-box;

  &.planning-hidden {
    transform: Translatey(120%);
    visibility: hidden;
  }
}

.planning-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-md-alt;
  padding: 14px 16px;
  border: 2px solid var(--slate-600);
  border-radius: $radius-3xl;
  background-color: var(--slate-900);
  inline-size: 100%;
  max-inline-size: min(380px, 92dvw);
  box-shadow: var(--shadow-card);
  pointer-events: auto;
  box-sizing: border-box;
}

.planning-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
  padding-block-end: 8px;
  border-block-end: 1px solid var(--slate-700);
}

.planning-title {
  display: flex;
  align-items: center;
  gap: $spacing-sm-alt;
  margin: 0;
  color: var(--white);
  font-size: var(--font-15);
  font-weight: $font-weight-black;
  text-transform: uppercase;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planning-badge {
  padding: 3px 8px;
  border: 1px solid var(--slate-600);
  border-radius: $radius-full;
  background: var(--slate-800);
  color: var(--slate-300);
  font-size: var(--font-11);
  font-weight: $font-weight-bold;
  flex-shrink: 0;
}

.planning-stats-box {
  padding: 8px 12px;
  border: 1px solid var(--slate-700);
  border-radius: $radius-xl;
  background: Rgb(15 23 42 / 90%);
}

.planning-stats-title {
  margin: 0 0 4px;
  color: var(--slate-400);
  font-size: var(--font-9);
  font-weight: $font-weight-black;
  text-align: center;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.planning-stats-grid {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: repeat(4, 1fr);
  text-align: center;
}

.planning-stat-item {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.planning-stat-icon {
  font-size: var(--font-18);
}

.planning-stat-val {
  color: var(--white);
  font-size: var(--font-12);
  font-weight: $font-weight-bold;
  margin-block-start: 2px;
}

.planning-actions {
  display: flex;
  justify-content: center;
  gap: $spacing-sm;
}

@mixin planning-action-btn {
  padding: 8px 12px;
  border-radius: $radius-xl;
  color: var(--white);
  font-size: var(--font-13);
  font-weight: $font-weight-bold;
  box-shadow: var(--shadow-card);
  flex: 1;
  cursor: pointer;

  &:active {
    transform: Translatey(2px);
    box-shadow: none;
  }
}

.planning-btn-cancel {
  @include planning-action-btn;

  border: 2px solid var(--slate-700);
  background: linear-gradient(to bottom, var(--slate-600, #4b5563), var(--slate-700, #374151));
}

.planning-btn-alt {
  @include planning-action-btn;

  border: 2px solid var(--blue-900, #1e3a8a);
  background: linear-gradient(to bottom, var(--blue-500, #3b82f6), var(--blue-600, #2563eb));
}

.planning-btn-go {
  @include planning-action-btn;

  border: 2px solid var(--green-900, #14532d);
  background: linear-gradient(to bottom, var(--green-500, #22c55e), var(--green-600, #16a34a));
  font-size: var(--font-15);
  font-weight: $font-weight-black;
  padding-inline: 16px;
  flex: 1.4;
}

.kanto-swarm-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.planning-pin-icon {
  color: var(--yellow-400);
  flex-shrink: 0;
}

.travel-floating-progress {
  position: fixed;
  z-index: var(--z-hud);
  display: flex;
  align-items: center;
  gap: $spacing-md;
  padding: $spacing-sm $spacing-xl;
  border: 1px solid var(--slate-700);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 92%);
  transform: Translatex(-50%);
  inset-block-end: 40px;
  inset-inline-start: 50%;
}

.travel-progress-track {
  width: 160px;
  height: 12px;
  border-radius: $radius-full;
  background: var(--slate-800);
  overflow: hidden;
}

.travel-progress-fill {
  width: 100%;
  height: 100%;
  background: var(--emerald-500);
  transform-origin: left center;
}

.travel-progress-text {
  color: var(--yellow-400);
  font-size: var(--font-14);
  font-weight: $font-weight-black;
}

.kanto-alert-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-lg;
  padding: $spacing-xl;
  background: var(--slate-900);
  color: var(--slate-100);
}

.kanto-alert-msg {
  margin: 0;
  font-size: var(--font-15);
  font-weight: $font-weight-bold;
  line-height: 1.55;
  white-space: pre-line;
}

.kanto-alert-btn {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  min-height: 40px;
  padding: $spacing-xs $spacing-xl;
  border: 1px solid var(--slate-600);
  border-radius: $radius-lg;
  background: var(--slate-800);
  color: var(--white);
  font-size: var(--font-14);
  font-weight: $font-weight-bold;
  cursor: pointer;
  align-self: flex-end;

  &:hover {
    background: var(--slate-700);
  }

  &.is-kb-selected {
    background: var(--slate-700);
    outline: 2px solid var(--yellow);
    outline-offset: -2px;
  }
}

.kanto-radar-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  max-height: 60dvh;
  padding: $spacing-md;
  background: var(--slate-900);
  overflow-y: auto;
}

.kanto-radar-city-btn {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  width: 100%;
  min-height: 44px;
  padding: $spacing-sm $spacing-md;
  border: 1px solid var(--slate-700);
  border-radius: $radius-lg;
  background: var(--slate-800);
  color: var(--slate-100);
  font-size: var(--font-13);
  font-weight: $font-weight-bold;
  text-align: left;
  cursor: pointer;

  &:hover {
    background: var(--slate-700);
  }

  &.is-kb-selected {
    background: var(--slate-700);
    outline: 2px solid var(--yellow);
    outline-offset: -2px;
  }
}

.kanto-radar-close-btn {
  width: 100%;
  min-height: 44px;
  padding: $spacing-sm $spacing-md;
  border: 1px solid var(--slate-600);
  border-radius: $radius-lg;
  background: var(--slate-800);
  color: var(--white);
  font-size: var(--font-14);
  font-weight: $font-weight-bold;
  cursor: pointer;

  &:hover {
    background: var(--slate-700);
  }
}
</style>
