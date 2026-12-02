<script setup lang="ts">
/**
 * test_aventura/views/KantoAdventureView.vue
 *
 * GENERATED CONTINENT ADVENTURE ORCHESTRATOR (CROQUIS KANTO)
 *
 * Renders the active Continent Studio world (canonical Kanto/Johto, procedural continents,
 * saved studio profiles, or imported JSON projects) as a live 32px/tile GBA world map.
 * Red navigates along real generated road, bridge, sea, and tunnel waypoints using GSAP
 * timelines and interacts with clickable city building hotspots.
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
  watch
} from 'vue';

import { safeStorage } from '@/logic/utils/storage';

import AdventureDebugModal from '../components/adventure/AdventureDebugModal.vue';
import AdventureInventoryModal from '../components/adventure/AdventureInventoryModal.vue';
import AdventureLocationHud from '../components/adventure/AdventureLocationHud.vue';
import AdventureMapSelector from '../components/adventure/AdventureMapSelector.vue';
import AdventureWorldCanvas from '../components/adventure/AdventureWorldCanvas.vue';
import { CANVAS_TILE_SIZE } from '../config/studioConstants.ts';
import {
  buildAdventureWorldGraph,
  compileAdventureTravelLegs,
  compileWildHuntEntryPlan,
  compileWildHuntReturnPlan,
  extractCityBuildingHotspots,
  findAdventureRoutes,
  getAdjacentAdventureButtons,
  loadAdventureProgress,
  pickNextWildHuntStep,
  resolveAdventureMapKey,
  resolveAdventureNodeLocationBoxes,
  resolveCenteredRoutePixelPoints,
  saveAdventureProgress
} from '../logic/adventure/continentAdventureGraph.ts';
import {
  preloadAllPlayerSprites,
  resolvePlayerIdleFrame,
  resolvePlayerMotionMode,
  resolvePlayerSpriteUrl,
  resolvePlayerStepFrame,
  type PlayerMotionMode,
  type SpriteFrameIndex
} from '../logic/adventure/playerSpriteAnimator.ts';
import { useRegionalContinentStudioStore } from '../stores/continentStudioStore.ts';
import {
  ADVENTURE_COMPANION_IDS,
  ADVENTURE_HM_IDS,
  type AdventureAdjacentButtonInfo,
  type AdventureBuildingActionKind,
  type AdventureBuildingHotspot,
  type AdventureCompanionId,
  type AdventureHmId,
  type AdventureHuntSurface,
  type AdventureInventoryState,
  type AdventureMapSelectionPayload,
  type AdventurePlannedRoute,
  type AdventureTravelLeg,
  type AdventureWorldGraph,
  type AdventureWorldNode,
  type BuildingInteractionEvent,
  type WildHuntEncounterEvent
} from '../types/adventure/continentAdventureTypes.ts';
import type {
  ParcelBoxRect,
  RouteWaypoint,
  SpriteFacingDirection,
  TravelTerrainMode
} from '../types/map/poiTypes.ts';

const HALF_TILE_PX = CANVAS_TILE_SIZE / 2;
const PARKED_CAMERA_ZOOM_DESKTOP = 1.25;
const PARKED_CAMERA_ZOOM_MOBILE = 0.92;
const MOBILE_VIEWPORT_WIDTH_PX = 768;
const OVERVIEW_CAMERA_ZOOM = 0.25;
const DAY_NIGHT_CYCLE_INTERVAL_SEC = 60;
const NIGHT_HOUR_THRESHOLD = 20;
const DUSK_HOUR_THRESHOLD = 18;
const DAWN_HOUR_THRESHOLD = 6;
const CAVE_ENTER_DURATION_SEC = 0.24;
const CAVE_UNDERGROUND_GLIDE_SEC = 0.48;
const CAVE_EXIT_DURATION_SEC = 0.26;
const GATE_FADE_DURATION_SEC = 0.14;
const GATE_MIN_INTERIOR_GLIDE_SEC = 0.22;
const GATE_INTERIOR_DURATION_RATIO = 0.7;
const HUNT_PATROL_STEP_DURATION_SEC = 0.28;
const HUNT_PATROL_PAUSE_SEC = 0.06;
const HUNT_ENCOUNTER_SIGNAL_INTERVAL_STEPS = 4;

const emit = defineEmits<{
  (e: 'wild-hunt-encounter', payload: WildHuntEncounterEvent): void;
}>();

const STORAGE_INVENTORY_KEY = 'poke_vicio_adventure_inventory' as const;
const STORAGE_COMPANION_KEY = 'poke_vicio_adventure_companion' as const;

const HM_ID_SET: ReadonlySet<string> = new Set(ADVENTURE_HM_IDS);
const COMPANION_ID_SET: ReadonlySet<string> = new Set(ADVENTURE_COMPANION_IDS);

const COMPANION_POKEDEX_IDS: Readonly<Record<Exclude<AdventureCompanionId, 'none'>, number>> = {
  pikachu: 25,
  meowth: 52,
  squirtle: 7
};

const DEFAULT_INVENTORY: AdventureInventoryState = {
  Corte: false,
  Surf: false,
  Flauta: false,
  Medallas: false,
  Vuelo: false,
  Bicicleta: true
};

function isAdventureHmId(value: string): value is AdventureHmId {
  return HM_ID_SET.has(value);
}

function isAdventureCompanionId(value: string): value is AdventureCompanionId {
  return COMPANION_ID_SET.has(value);
}

function loadStoredInventory(): AdventureInventoryState {
  try {
    const raw = safeStorage.getItem(STORAGE_INVENTORY_KEY);
    if (!raw) return { ...DEFAULT_INVENTORY };
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    return {
      Corte: Boolean(parsed.Corte),
      Surf: Boolean(parsed.Surf),
      Flauta: Boolean(parsed.Flauta),
      Medallas: Boolean(parsed.Medallas),
      Vuelo: Boolean(parsed.Vuelo),
      Bicicleta: typeof parsed.Bicicleta === 'boolean' ? parsed.Bicicleta : true
    };
  } catch {
    return { ...DEFAULT_INVENTORY };
  }
}

function loadStoredCompanion(): AdventureCompanionId {
  try {
    const raw = safeStorage.getItem(STORAGE_COMPANION_KEY);
    if (raw && isAdventureCompanionId(raw)) return raw;
  } catch {
    // Fallback to none
  }
  return 'none';
}

function safeWriteStorage(key: string, value: string): void {
  try {
    safeStorage.setItem(key, value);
  } catch {
    // Ignore private browsing storage restriction
  }
}

const store = useRegionalContinentStudioStore();
const worldCanvasRef = ref<InstanceType<typeof AdventureWorldCanvas> | null>(null);

// Persistent Player State
const playerInventory = ref<AdventureInventoryState>(loadStoredInventory());
const activeCompanion = ref<AdventureCompanionId>(loadStoredCompanion());
const currentNodeId = ref<DisplayText>('');
const discoveredNodeIds = ref<DisplayText[]>([]);
const currentSwarmNodeId = ref<DisplayText | null>(null);

// Navigation & Animation State
const isMoving = ref<boolean>(false);
const isHunting = ref<boolean>(false);
const activeHuntSurface = ref<AdventureHuntSurface | null>(null);
const isStoppingHunt = ref<boolean>(false);
const huntStepsCount = ref<number>(0);
const isPlanning = ref<boolean>(false);
const isParked = ref<boolean>(true);
const isFogActive = ref<boolean>(false);
const playerDirection = ref<SpriteFacingDirection>('down');
const activeTravelTerrain = ref<TravelTerrainMode>('land');
const walkFrame = ref<SpriteFrameIndex>(1);
const playerPixelX = ref<number>(0);
const playerPixelY = ref<number>(0);
const playerOpacity = ref<number>(1);

const plannedRoutes = ref<AdventurePlannedRoute[]>([]);
const selectedPlanIndex = ref<number>(0);
const planningTargetId = ref<DisplayText | null>(null);
const travelProgressPct = ref<number>(0);

const statusText = ref<string>('Estacionado');
const statusDotClass = ref<string>('bg-green-400');
const dayNightOverlayColor = ref<string>('transparent');

// Modals
const alertOpen = ref<boolean>(false);
const alertMsg = ref<string>('');
const showInventoryModal = ref<boolean>(false);
const showRadarModal = ref<boolean>(false);
const showDebugModal = ref<boolean>(false);

let activeTravelTimeline: gsap.core.Timeline | null = null;
let activeHuntTween: gsap.core.Tween | null = null;
let activeHuntPauseTimer: gsap.core.Tween | null = null;
let currentHuntTile: RouteWaypoint | null = null;
let previousHuntTile: RouteWaypoint | null = null;
let huntCumulativeDistancePx = 0;
let dayNightTimer: gsap.core.Tween | null = null;
let lastLoadedMapKey: DisplayText = '';

const isViewActive = ref<boolean>(true);
let cachedWorldGraph: AdventureWorldGraph | null = null;

const worldGraph = computed<AdventureWorldGraph | null>(() => {
  if (!isViewActive.value) return cachedWorldGraph;
  const continent = store.continentMap;
  if (!continent) {
    cachedWorldGraph = null;
    return null;
  }
  const mapKey = resolveAdventureMapKey({
    canonicalPresetId: store.activeCanonicalPresetId,
    seed: continent.seed,
    dimension: continent.width,
    projectName: store.projectName
  });
  cachedWorldGraph = buildAdventureWorldGraph({
    mapKey,
    continent,
    pois: store.pois,
    routes: store.routes,
    bridgeGrid: store.bridgeGrid,
    pathGrid: store.pathGrid,
    manualPathGrid: store.manualPathGrid,
    maritimeRockObstacles: store.maritimeRockObstacles,
    wilderness: store.wilderness,
    ledges: store.ledges,
    progressionObstacles: store.progressionObstacles,
    microVignettes: store.microVignettes,
    npcs: store.npcs
  });
  return cachedWorldGraph;
});

const discoveredSet = computed<ReadonlySet<DisplayText>>(() => new Set(discoveredNodeIds.value));

const currentNodeObj = computed<AdventureWorldNode | null>(() => {
  return worldGraph.value?.nodesById.get(currentNodeId.value) ?? null;
});

const currentLocationBoxes = computed<readonly ParcelBoxRect[]>(() =>
  resolveAdventureNodeLocationBoxes({
    node: currentNodeObj.value,
    pois: store.pois,
    routes: store.routes
  })
);

const selectedPlanRoute = computed<AdventurePlannedRoute | null>(() => {
  return plannedRoutes.value[selectedPlanIndex.value] ?? null;
});

const activeBuildingHotspots = computed<readonly AdventureBuildingHotspot[]>(() => {
  if (!currentNodeObj.value) return [];
  return extractCityBuildingHotspots(currentNodeObj.value);
});

const adjacentButtons = computed<readonly AdventureAdjacentButtonInfo[]>(() => {
  if (!worldGraph.value || !currentNodeId.value) return [];
  return getAdjacentAdventureButtons(
    worldGraph.value,
    currentNodeId.value,
    discoveredSet.value,
    playerInventory.value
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

const companionSpriteUrl = computed<string>(() => {
  if (activeCompanion.value === 'none') return '';
  const dexId = COMPANION_POKEDEX_IDS[activeCompanion.value];
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${dexId}.png`;
});

const headerRegionTitle = computed<string>(() => {
  if (store.projectName.trim().length > 0) return store.projectName.toUpperCase();
  if (store.activeCanonicalPresetId === 'johto') return 'JOHTO';
  return 'KANTO';
});

const travelProgressText = computed<string>(() => `${travelProgressPct.value}%`);

const planningTargetLabel = computed<string>(() => {
  if (!planningTargetId.value || !worldGraph.value) return 'Destino';
  if (!discoveredSet.value.has(planningTargetId.value)) return 'Zona Desconocida';
  return worldGraph.value.nodesById.get(planningTargetId.value)?.name ?? 'Destino';
});

function setStatus(text: string, moving = false): void {
  statusText.value = text;
  statusDotClass.value = moving ? 'bg-yellow-400' : 'bg-green-400';
}

function showActionAlert(message: string): void {
  alertMsg.value = message;
  alertOpen.value = true;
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
    hasBike: playerInventory.value.Bicicleta
  });
  walkFrame.value = resolvePlayerIdleFrame(mode);
}

function updateDayNightCycle(): void {
  const hour = Temporal.Now.plainTimeISO().hour;
  if (hour >= NIGHT_HOUR_THRESHOLD || hour < DAWN_HOUR_THRESHOLD) {
    dayNightOverlayColor.value = 'rgba(0, 0, 30, 0.42)';
  } else if (hour >= DUSK_HOUR_THRESHOLD && hour < NIGHT_HOUR_THRESHOLD) {
    dayNightOverlayColor.value = 'rgba(255, 100, 0, 0.14)';
  } else {
    dayNightOverlayColor.value = 'transparent';
  }
}

function scheduleDayNightTick(): void {
  dayNightTimer?.kill();
  dayNightTimer = gsap.delayedCall(DAY_NIGHT_CYCLE_INTERVAL_SEC, () => {
    updateDayNightCycle();
    scheduleDayNightTick();
  });
}

function persistCurrentMapProgress(): void {
  const graph = worldGraph.value;
  if (!graph || !currentNodeId.value) return;
  saveAdventureProgress(graph.mapKey, {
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
  activeHuntTween?.kill();
  activeHuntTween = null;
  activeHuntPauseTimer?.kill();
  activeHuntPauseTimer = null;
  isHunting.value = false;
  activeHuntSurface.value = null;
  isStoppingHunt.value = false;
  huntStepsCount.value = 0;
  currentHuntTile = null;
  previousHuntTile = null;
  huntCumulativeDistancePx = 0;
}

function abortActiveTravel(): void {
  abortActiveHunt();
  activeTravelTimeline?.kill();
  activeTravelTimeline = null;
  isMoving.value = false;
  travelProgressPct.value = 0;
  playerOpacity.value = 1;
  activeTravelTerrain.value = 'land';
  updatePlayerIdleFrame();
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

  if (payload.sourceKind === 'canonical_preset' && payload.presetId) {
    store.loadCanonicalPreset(payload.presetId);
    return;
  }
  if (payload.sourceKind === 'saved_profile' && payload.profileId) {
    const ok = await store.loadProject(payload.profileId);
    if (!ok) {
      showActionAlert('❌ No se pudo cargar el mapa guardado seleccionado.');
    }
    return;
  }
  if (payload.sourceKind === 'imported_json' && payload.jsonContent) {
    const ok = store.importProjectJson(payload.jsonContent);
    if (!ok) {
      showActionAlert(
        '❌ El archivo JSON no corresponde a un proyecto de Continent Studio válido.'
      );
    }
    return;
  }
  // active_studio: re-center on current active map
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
    discoveredSet.value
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

interface TravelAnimTracker {
  lastX: number;
  lastY: number;
  distancePx: number;
}

function resolveLegMotionMode(leg: AdventureTravelLeg, forceWalk = false): PlayerMotionMode {
  if (forceWalk) return 'walk';
  if (leg.kind === 'fly') return 'fly';
  if (leg.kind === 'surf') return 'surf';
  if (leg.kind === 'bike') return 'bike';
  if (leg.kind === 'cave_warp' || leg.kind === 'gate_pass') {
    return playerInventory.value.Bicicleta ? 'bike' : 'walk';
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
  followCamera: boolean
): void {
  const deltaPx = Math.hypot(x - tracker.lastX, y - tracker.lastY);
  tracker.distancePx += deltaPx;
  tracker.lastX = x;
  tracker.lastY = y;

  playerPixelX.value = x;
  playerPixelY.value = y;
  playerOpacity.value = opacity;
  if (playerDirection.value !== direction) {
    playerDirection.value = direction;
  }

  const nextFrame = resolvePlayerStepFrame(mode, tracker.distancePx);
  if (nextFrame !== walkFrame.value) {
    walkFrame.value = nextFrame;
  }

  if (followCamera) {
    const spriteSrc = resolvePlayerSpriteUrl(mode, direction, nextFrame);
    worldCanvasRef.value?.followWorldPoint(x, y, opacity, spriteSrc);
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
      playerOpacity.value = proxy.opacity;
      if (followCamera) {
        const spriteSrc = resolvePlayerSpriteUrl(mode, leg.direction, walkFrame.value);
        worldCanvasRef.value?.followWorldPoint(proxy.x, proxy.y, proxy.opacity, spriteSrc);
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
      playerPixelX.value = proxy.x;
      playerPixelY.value = proxy.y;
      if (followCamera) {
        worldCanvasRef.value?.followWorldPoint(proxy.x, proxy.y, 0);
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
      playerOpacity.value = proxy.opacity;
      if (followCamera) {
        const spriteSrc = resolvePlayerSpriteUrl(mode, exitDirection, walkFrame.value);
        worldCanvasRef.value?.followWorldPoint(proxy.x, proxy.y, proxy.opacity, spriteSrc);
      }
    },
    onComplete: () => {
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
      syncAnimatedSpriteFrame(tracker, proxy.x, proxy.y, proxy.opacity, mode, 'up', followCamera);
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
      playerPixelX.value = proxy.x;
      playerPixelY.value = proxy.y;
      if (followCamera) {
        worldCanvasRef.value?.followWorldPoint(proxy.x, proxy.y, 0);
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
      playerDirection.value = leg.direction;
      activeTravelTerrain.value = leg.terrain;
      setStatus(
        leg.kind === 'fly'
          ? 'Volando...'
          : leg.kind === 'surf'
            ? 'Surfeando...'
            : leg.kind === 'bike'
              ? 'En bicicleta...'
              : 'Caminando...',
        true
      );
      if (followCamera) {
        const startFrame = resolvePlayerStepFrame(legMode, tracker.distancePx);
        walkFrame.value = startFrame;
        const spriteSrc = resolvePlayerSpriteUrl(legMode, leg.direction, startFrame);
        worldCanvasRef.value?.followWorldPoint(proxy.x, proxy.y, proxy.opacity, spriteSrc);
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
      travelProgressPct.value = leg.progressPct;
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

function executeTravelRoute(route: AdventurePlannedRoute): void {
  const graph = worldGraph.value;
  if (!graph) return;

  const compiled = compileAdventureTravelLegs(graph, route, playerInventory.value.Bicicleta);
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
      activeTravelTimeline = null;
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

  const animTracker: TravelAnimTracker = {
    lastX: proxy.x,
    lastY: proxy.y,
    distancePx: 0
  };
  appendLegListToTimeline(tl, proxy, compiled.legs, true, animTracker);

  activeTravelTimeline = tl;
}

function confirmTravel(): void {
  const route = selectedPlanRoute.value;
  if (!route) return;
  executeTravelRoute(route);
}

function travelToAdjacent(targetId: DisplayText): void {
  const graph = worldGraph.value;
  if (!graph || isMoving.value) return;

  const search = findAdventureRoutes(
    graph,
    currentNodeId.value,
    targetId,
    playerInventory.value,
    discoveredSet.value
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
    hasBike: playerInventory.value.Bicicleta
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
  const tl = gsap.timeline({
    onComplete: () => {
      activeTravelTimeline = null;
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
  if (isStoppingHunt.value) {
    finishHuntAndReturnToRoad();
    return;
  }

  const nextTile = pickNextWildHuntStep(
    node,
    surface,
    currentHuntTile,
    previousHuntTile,
    huntStepsCount.value
  );
  if (!nextTile) {
    finishHuntAndReturnToRoad();
    return;
  }

  const targetX = nextTile.x * CANVAS_TILE_SIZE + HALF_TILE_PX;
  const targetY = nextTile.y * CANVAS_TILE_SIZE + HALF_TILE_PX;
  const proxy = { x: playerPixelX.value, y: playerPixelY.value };
  const facing = resolveStepFacing(proxy.x, proxy.y, targetX, targetY);
  const patrolMode: PlayerMotionMode = surface === 'water' ? 'surf' : 'walk';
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
    duration: HUNT_PATROL_STEP_DURATION_SEC,
    ease: 'none',
    onUpdate: () => {
      syncAnimatedSpriteFrame(tracker, proxy.x, proxy.y, 1, patrolMode, facing, true);
      huntCumulativeDistancePx = tracker.distancePx;
    },
    onComplete: () => {
      activeHuntTween = null;
      previousHuntTile = currentHuntTile;
      currentHuntTile = nextTile;
      huntStepsCount.value += 1;

      if (huntStepsCount.value % HUNT_ENCOUNTER_SIGNAL_INTERVAL_STEPS === 0) {
        emit('wild-hunt-encounter', {
          routeNodeId: node.id,
          routeName: node.name,
          surface,
          tileX: nextTile.x,
          tileY: nextTile.y,
          stepsTaken: huntStepsCount.value
        });
      }

      if (isStoppingHunt.value) {
        finishHuntAndReturnToRoad();
        return;
      }
      activeHuntPauseTimer = gsap.delayedCall(HUNT_PATROL_PAUSE_SEC, () => {
        activeHuntPauseTimer = null;
        runNextWildHuntPatrolStep();
      });
    }
  });
}

function startWildHunt(surface: AdventureHuntSurface): void {
  const graph = worldGraph.value;
  const node = currentNodeObj.value;
  if (!graph || !node || isMoving.value || isHunting.value) return;

  if (surface === 'water' && !playerInventory.value.Surf) {
    showActionAlert('🌊 Necesitas la MO Surf para cazar Pokémon acuáticos.');
    return;
  }

  const entryPlan = compileWildHuntEntryPlan(graph, node, surface, {
    allowSurf: playerInventory.value.Surf,
    hasBike: playerInventory.value.Bicicleta
  });
  if (!entryPlan) {
    showActionAlert(
      surface === 'water'
        ? '🌊 No hay agua navegable accesible en esta zona.'
        : '🌿 No hay hierba alta accesible en esta zona.'
    );
    return;
  }

  cancelPlanning();
  isParked.value = false;
  isHunting.value = true;
  activeHuntSurface.value = surface;
  isStoppingHunt.value = false;
  huntStepsCount.value = 0;
  previousHuntTile = null;
  activeTravelTerrain.value = node.isOnWater || surface === 'water' ? 'water' : 'land';
  setStatus(surface === 'water' ? 'Cazando en agua (Surf)...' : 'Cazando en hierba alta...', true);

  if (entryPlan.legs.length === 0) {
    currentHuntTile = entryPlan.targetTile;
    runNextWildHuntPatrolStep();
    return;
  }

  const proxy = {
    x: node.pixelX,
    y: node.pixelY,
    opacity: 1
  };
  const tl = gsap.timeline({
    onComplete: () => {
      activeTravelTimeline = null;
      currentHuntTile = entryPlan.targetTile;
      if (isStoppingHunt.value) {
        finishHuntAndReturnToRoad();
      } else {
        runNextWildHuntPatrolStep();
      }
    }
  });
  const animTracker: TravelAnimTracker = {
    lastX: proxy.x,
    lastY: proxy.y,
    distancePx: 0
  };
  appendLegListToTimeline(tl, proxy, entryPlan.legs, true, animTracker);
  activeTravelTimeline = tl;
}

function stopWildHunt(): void {
  if (!isHunting.value || isStoppingHunt.value) return;
  isStoppingHunt.value = true;
  setStatus('Volviendo al camino...', true);
  if (activeHuntPauseTimer) {
    activeHuntPauseTimer.kill();
    activeHuntPauseTimer = null;
    finishHuntAndReturnToRoad();
  }
}

function exploreZone(): void {
  const node = currentNodeObj.value;
  if (!node) return;
  showActionAlert(
    `🌿 Explorando ${node.name}...\n(Sandbox de aventura: en el juego principal iniciará un encuentro salvaje o evento de zona.)`
  );
}

const BUILDING_ACTION_FEEDBACK: Readonly<
  Record<AdventureBuildingActionKind, (ev: BuildingInteractionEvent) => string>
> = {
  heal: (ev) =>
    `🏥 ${ev.label} (${ev.poiName})\n✨ ¡Tu equipo Pokémon ha sido curado al 100%! (En el juego principal ejecutará la curación real del equipo.)`,
  gym_battle: (ev) =>
    `🏟️ ${ev.label} (${ev.poiName})\n⚔️ ¡Desafío de Gimnasio detectado! (En el juego principal abrirá el combate contra el Líder de Gimnasio.)`,
  shop: (ev) =>
    `🛒 ${ev.label} (${ev.poiName})\n💰 ¡Bienvenido a la tienda! (En el juego principal abrirá el modal de PokéMart para comprar objetos.)`,
  league_challenge: (ev) =>
    `🏆 ${ev.label} (${ev.poiName})\n🔥 ¡Alto Mando de la Liga Pokémon! (En el juego principal iniciará el torneo de la Liga.)`,
  lab_visit: (ev) =>
    `🔬 ${ev.label} (${ev.poiName})\n📘 El Profesor revisa tu progreso de la Pokédex.`,
  daycare: (ev) =>
    `🥚 ${ev.label} (${ev.poiName})\n💕 Aquí podrás criar huevos Pokémon en el juego principal.`,
  bike_shop: (ev) => `🚲 ${ev.label} (${ev.poiName})\n🔧 Tienda de Bicicletas regional.`,
  safari_gate: (ev) => `🌿 ${ev.label} (${ev.poiName})\n🎯 Acceso a la Zona Safari regional.`,
  landmark_info: (ev) =>
    `🏛️ ${ev.label} (${ev.poiName})\n📍 Punto de interés interactivo del asentamiento.`
};

function handleBuildingInteraction(event: BuildingInteractionEvent): void {
  const formatter = BUILDING_ACTION_FEEDBACK[event.actionKind];
  showActionAlert(formatter(event));
}

function setCompanion(companionRaw: string): void {
  const next: AdventureCompanionId = isAdventureCompanionId(companionRaw) ? companionRaw : 'none';
  activeCompanion.value = next;
  safeWriteStorage(STORAGE_COMPANION_KEY, next);
  updatePlayerIdleFrame();
}

function updateInventory(itemRaw: string, value: boolean): void {
  if (!isAdventureHmId(itemRaw)) return;
  playerInventory.value = {
    ...playerInventory.value,
    [itemRaw]: value
  };
  safeWriteStorage(STORAGE_INVENTORY_KEY, JSON.stringify(playerInventory.value));
  if (itemRaw === 'Bicicleta' && !isMoving.value) updatePlayerIdleFrame();
  if (isPlanning.value) cancelPlanning();
}

function toggleInventoryModal(): void {
  showInventoryModal.value = !showInventoryModal.value;
}

function toggleRadarModal(): void {
  showRadarModal.value = !showRadarModal.value;
}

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
  playerInventory.value = {
    Corte: true,
    Surf: true,
    Flauta: true,
    Medallas: true,
    Vuelo: true,
    Bicicleta: true
  };
  safeWriteStorage(STORAGE_INVENTORY_KEY, JSON.stringify(playerInventory.value));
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
      const snapshot = loadAdventureProgress(graph);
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

onMounted(() => {
  void preloadAllPlayerSprites();
  updateDayNightCycle();
  scheduleDayNightTick();
  if (!store.continentMap && !store.isGenerating) {
    store.loadCanonicalPreset('kanto');
  }
});

onActivated(() => {
  isViewActive.value = true;
});

onDeactivated(() => {
  isViewActive.value = false;
});

onUnmounted(() => {
  isViewActive.value = false;
  cachedWorldGraph = null;
  abortActiveTravel();
  dayNightTimer?.kill();
  dayNightTimer = null;
});
</script>

<template>
  <div
    class="kanto-adventure-view flex flex-col font-sans h-[100dvh] w-screen overflow-hidden text-white"
  >
    <!-- Header -->
    <header
      class="h-[64px] md:h-[70px] bg-gradient-to-b from-red-500 to-red-600 text-white px-3 md:px-5 py-2 shadow-lg z-50 flex justify-between items-center gap-2 shrink-0 border-b-[4px] md:border-b-[5px] border-red-800 relative"
    >
      <div class="flex items-center gap-2 md:gap-3 min-w-0">
        <div class="hidden sm:block min-w-0">
          <h1
            class="font-black text-base md:text-lg tracking-widest text-yellow-300 drop-shadow-[0_2px_2px_rgba(0,0,0,0.5)] flex items-center gap-2 truncate"
          >
            {{ headerRegionTitle }}
            <span class="flex items-center">
              <span class="w-2 h-2 rounded-full mr-1" :class="statusDotClass" />
              <span
                class="text-red-100 text-[8px] md:text-[9px] font-bold uppercase tracking-wide"
                >{{ statusText }}</span
              >
            </span>
          </h1>
        </div>

        <button
          id="btn-header-inventory"
          v-gsap-hover="'button'"
          type="button"
          class="bg-gradient-to-b from-blue-500 to-blue-600 px-2.5 py-1.5 md:p-2 rounded-xl border-2 border-blue-800 shadow-[0_3px_0_#1e3a8a] flex items-center shrink-0"
          @click="toggleInventoryModal"
        >
          <span class="text-base md:text-lg">🎒</span>
          <span class="hidden sm:inline ml-1 text-xs font-black">Equipo</span>
        </button>

        <AdventureMapSelector :disabled="isMoving" @select-map="handleSelectMap" />
      </div>

      <div
        id="btn-header-location"
        role="button"
        tabindex="0"
        aria-label="Centrar en ubicación actual"
        class="bg-gray-900 px-2.5 py-1 md:px-3 md:py-1.5 rounded-xl border-2 border-gray-600 shadow-inner text-right cursor-pointer max-w-[140px] sm:max-w-[220px] shrink-0"
        @click="returnToCurrentLocation"
        @keydown.enter.prevent="returnToCurrentLocation"
      >
        <span
          class="block text-[8px] md:text-[9px] text-slate-400 font-black uppercase tracking-wider"
          >Ubicación 📍</span
        >
        <span class="text-white font-bold text-xs md:text-sm truncate block">{{
          currentNodeObj?.name || 'Cargando...'
        }}</span>
      </div>
    </header>

    <!-- Swarm Alert Pill -->
    <div
      v-if="currentSwarmNodeId && !isPlanning && worldGraph"
      class="absolute top-[74px] left-3 bg-red-600 text-white text-[10px] md:text-xs font-black px-3 py-1 rounded-full border-2 border-red-800 shadow-lg z-40 max-w-[65vw] truncate"
    >
      🔴 Enjambre en: {{ worldGraph.nodesById.get(currentSwarmNodeId)?.name }}
    </div>

    <!-- Real Generated 32px/tile GBA World Map -->
    <AdventureWorldCanvas
      ref="worldCanvasRef"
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
      :has-bike="playerInventory.Bicicleta"
      :player-direction="playerDirection"
      :walk-frame="walkFrame"
      :player-pixel-x="playerPixelX"
      :player-pixel-y="playerPixelY"
      :player-opacity="playerOpacity"
      :active-companion="activeCompanion"
      :companion-sprite-url="companionSpriteUrl"
      :planned-routes="plannedRoutes"
      :selected-plan-index="selectedPlanIndex"
      :building-hotspots="activeBuildingHotspots"
      :current-location-boxes="currentLocationBoxes"
      :day-night-overlay-color="dayNightOverlayColor"
      :is-fog-active="isFogActive"
      @select-poi="planTravel"
      @building-interact="handleBuildingInteraction"
      @user-pan-start="handleUserPanStart"
    />

    <!-- Floating Action Tools -->
    <aside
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
        @click="isParked ? exitParkedMode() : enterParkedMode()"
      >
        {{ isParked ? '🗺️' : '📍' }}
      </button>
      <button
        id="btn-radar"
        v-gsap-hover="'button'"
        type="button"
        class="floating-btn"
        title="Radar Rápido"
        @click="toggleRadarModal"
      >
        🧭
      </button>
      <button
        id="btn-debug"
        v-gsap-hover="'button'"
        type="button"
        class="floating-btn btn-debug-color"
        title="Menú de Testers (Debug)"
        @click="toggleDebugModal"
      >
        🐛
      </button>
    </aside>

    <!-- Compact Parked Location HUD & Neighbor Arrows -->
    <AdventureLocationHud
      :current-node="currentNodeObj"
      :adjacent-buttons="adjacentButtons"
      :building-hotspots="activeBuildingHotspots"
      :visible="isParked && !isMoving && !isPlanning && !isHunting"
      :has-surf="playerInventory.Surf"
      :is-hunting="isHunting"
      :active-hunt-surface="activeHuntSurface"
      :is-stopping-hunt="isStoppingHunt"
      :hunt-steps-count="huntStepsCount"
      @explore="exploreZone"
      @hunt-wild="startWildHunt"
      @stop-hunt="stopWildHunt"
      @travel-adjacent="travelToAdjacent"
      @building-interact="handleBuildingInteraction"
    />

    <!-- GPS Route Planning Panel -->
    <div id="planning-ui-panel" :class="{ 'planning-hidden': !isPlanning }">
      <div class="planning-card">
        <div class="planning-header">
          <h3 class="planning-title">
            <span class="text-yellow-400 shrink-0">📍</span>
            <span>{{ planningTargetLabel }}</span>
          </h3>
          <span class="planning-badge">
            {{
              selectedPlanRoute
                ? selectedPlanRoute.isFly
                  ? '🦅 Vuelo'
                  : `Opción ${selectedPlanIndex + 1}/${plannedRoutes.length}`
                : '...'
            }}
          </span>
        </div>

        <div v-if="selectedPlanRoute" class="planning-stats-box">
          <p class="planning-stats-title">Resumen de Ruta Real</p>
          <div class="planning-stats-grid">
            <div class="planning-stat-item" title="Tramos">
              <span class="planning-stat-icon">🛤️</span>
              <span class="planning-stat-val">{{ selectedPlanRoute.edgeCount }} tramos</span>
            </div>
            <div class="planning-stat-item" title="Agua / Surf">
              <span class="planning-stat-icon">🌊</span>
              <span class="planning-stat-val"
                >{{ Math.round(selectedPlanRoute.waterRatio * 100) }}%</span
              >
            </div>
            <div class="planning-stat-item" title="Túneles">
              <span class="planning-stat-icon">🕳️</span>
              <span class="planning-stat-val">{{ selectedPlanRoute.caveCount }}</span>
            </div>
            <div class="planning-stat-item" title="Distancia">
              <span class="planning-stat-icon">📏</span>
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
            🔄 Alternativa
          </button>
          <button id="btn-planning-go" type="button" class="planning-btn-go" @click="confirmTravel">
            ¡VIAJAR!
          </button>
        </div>
      </div>
    </div>

    <!-- Active Traveling Floating Progress -->
    <div
      v-if="isMoving"
      id="travel-floating-progress"
      class="adv-floating-progress fixed bottom-10 left-1/2 -translate-x-1/2 bg-gray-900/90 border border-gray-700 px-6 py-3 rounded-full flex items-center gap-4 z-[200]"
    >
      <div class="adv-progress-bar w-40 h-3 bg-gray-800 rounded-full overflow-hidden">
        <div class="adv-progress-fill h-full bg-green-500" :style="{ width: travelProgressText }" />
      </div>
      <span class="adv-progress-text font-black text-yellow-400 text-sm">{{
        travelProgressText
      }}</span>
    </div>

    <!-- Custom Alert Dialog -->
    <div v-if="alertOpen" id="adv-alert-modal" class="adv-modal-overlay">
      <div class="adv-modal-card p-6 flex flex-col">
        <p class="text-gray-800 font-bold text-base mb-6 leading-relaxed whitespace-pre-line">
          {{ alertMsg }}
        </p>
        <button
          id="btn-alert-close"
          type="button"
          class="self-end bg-gray-800 text-white px-6 py-2 rounded-xl font-bold"
          @click="closeAlert"
        >
          ▼ Siguiente
        </button>
      </div>
    </div>

    <!-- Radar Modal -->
    <div v-if="showRadarModal" class="adv-modal-overlay">
      <div class="adv-modal-card border-yellow">
        <div
          class="adv-modal-header bg-gradient-to-b from-yellow-400 to-yellow-500 text-yellow-900 border-b-2 border-yellow-600"
        >
          🧭 RADAR RÁPIDO
        </div>
        <div class="adv-modal-body space-y-2">
          <button
            v-for="city in radarDiscoverableCities"
            :id="`btn-radar-city-${city.id}`"
            :key="city.id"
            type="button"
            class="w-full text-left bg-gray-100 p-3 rounded-xl font-bold text-gray-800 border-2 border-gray-200"
            @click="focusRadarCity(city)"
          >
            📍 {{ city.name }}
          </button>
        </div>
        <div class="adv-modal-footer">
          <button
            id="btn-radar-close"
            type="button"
            class="adv-btn-close"
            @click="toggleRadarModal"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>

    <!-- Inventory Modal -->
    <AdventureInventoryModal
      :show="showInventoryModal"
      :active-companion="activeCompanion"
      :player-inventory="playerInventory"
      @update-companion="setCompanion"
      @update-inventory="updateInventory"
      @close="toggleInventoryModal"
    />

    <!-- Debug Modal -->
    <AdventureDebugModal
      :show="showDebugModal"
      @unlock-all="debugUnlockAll"
      @give-all-m-os="debugGiveAllMOs"
      @trigger-swarm="debugTriggerSwarm"
      @hard-reset="debugHardReset"
      @close="toggleDebugModal"
    />
  </div>
</template>

<style lang="scss" scoped>
.kanto-adventure-view {
  position: relative;
  inline-size: 100%;
  block-size: 100%;
}
</style>
