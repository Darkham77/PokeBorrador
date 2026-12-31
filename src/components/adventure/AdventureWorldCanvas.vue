<script setup lang="ts">
/**
 * src/components/adventure/AdventureWorldCanvas.vue
 *
 * FULL-VIEWPORT 32PX/TILE GBA WORLD RENDERER
 *
 * Renders the supplied AdventureCanvasWorldSource at 60 FPS using
 * `ChunkedMapViewportEngine` (16x16-tile LRU chunks) and synchronized world-space
 * overlays (GPS route preview, POI pins, clickable building hotspots, Red sprite token,
 * offscreen player pointer, and day/night/fog overlays).
 */

import type { DisplayText } from '@francogp/auditor';
import { gsap } from 'gsap';
import {
  computed,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  ref,
  useTemplateRef,
  watch
} from 'vue';

import flagNeutralUrl from '@/assets/ui/flags/flag-neutral.svg';
import flagPoderUrl from '@/assets/ui/flags/flag-poder.svg';
import flagUnionUrl from '@/assets/ui/flags/flag-union.svg';
import PVIcon from '@/components/common/PVIcon.vue';
import type { MapRouteId } from '@/data/world/map-assets';
import type { PlayerSkinId } from '@/data/world/playerSkins';
import {
  FLAG_WORLD_OFFSET_DEFAULT,
  TERRITORY_FLAG_WORLD_POS_BY_ROUTE
} from '@/data/world/territoryFlagPositions';
import { resolveCenteredRoutePixelPoints } from '@/logic/adventure/continentAdventureGraph';
import type { HudCameraState } from '@/logic/adventure/hudOrbitPosition';
import {
  computeOffscreenPlayerPointer,
  computeOffscreenPointerMarginPx,
  computeOffscreenPointerSizePx,
  type OffscreenPointerState
} from '@/logic/adventure/offscreenPlayerPointer';
import {
  buildSpritesheetImgStyle,
  listPlayerSkinSheetUrls,
  type PlayerMotionMode,
  type ResolvedPlayerSpriteFrame,
  resolvePlayerMotionMode,
  resolvePlayerSkinPreviewFrame,
  resolvePlayerSpriteFrame,
  type SpriteFrameIndex
} from '@/logic/adventure/playerSpriteAnimator';
import { computePoiLabelZoomScale, isCaveOrMountainNode } from '@/logic/adventure/poiLabelScale';
import type { DynamicGateObstacle } from '@/logic/adventure/routeGateObstacleResolver';
import {
  clampViewportPan,
  computeAnchoredViewportZoom,
  createViewportRectCache
} from '@/logic/adventure/viewportCameraUtils';
import { computeVisionScreenRadiusPx } from '@/logic/adventure/visionRadiusEngine';
import {
  CANVAS_TILE_SIZE,
  VIEWPORT_ZOOM_IN_STEP,
  VIEWPORT_ZOOM_OUT_STEP
} from '@/logic/constants/worldMap';
import { ChunkedMapViewportEngine } from '@/logic/map/canvasChunkedViewport';
import { resolveTileUrl } from '@/logic/map/canvasImageLoader';
import {
  computeContinentFitZoom,
  computePlayerBeaconScale,
  selectViewportLodTier
} from '@/logic/map/canvasLodTileRasterizer';
import {
  buildAdventureRenderLayers,
  createOfficialRasterImageLoader
} from '@/logic/map/canvasViewportBlitter';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import type { ActiveRoamingBirdOption } from '@/logic/war/roamingBirdEngine';
import type {
  AdventurePlannedRoute,
  AdventureWorldGraph,
  AdventureWorldNode,
  BuildingInteractionEvent,
  ContinentAdventureBuildingHotspot
} from '@/types/world/continentAdventureTypes';
import type {
  AdventurePoiMarkerInfo,
  AdventureQuestBeacon,
  TerritoryFlagState
} from '@/types/world/poiMarkerTypes';
import type { SpriteFacingDirection } from '@/types/world/poiTypes';
import {
  EMPTY_ADVENTURE_CANVAS_WORLD_SOURCE,
  type AdventureCanvasWorldSource
} from '@/types/world/worldRuntimeTypes';

const HALF_TILE_PX = CANVAS_TILE_SIZE / 2;
const MIN_ADVENTURE_ZOOM = 0.12;
const MAX_ADVENTURE_ZOOM = 2.5;
const BUTTON_ZOOM_FACTOR = 1.25;
const CAMERA_TWEEN_DURATION_SEC = 0.45;
const DRAG_CLICK_THRESHOLD_PX = 8;
const PIXEL_ART_CANVAS_DPR = 1;
const BACKGROUND_PREWARM_DELAY_SEC = 0.05;
const BACKGROUND_PREWARM_BUDGET_MS = 3.5;
const PREWARM_OVERSCAN_CHUNKS = 1;
const CAMERA_MOVE_EPSILON_PX = 0.01;
const FALLBACK_VIEWPORT_WIDTH_PX = 1280;
const FALLBACK_VIEWPORT_HEIGHT_PX = 720;
const BASE_PLAYER_SPRITE_PX = 44;
const POI_HOVER_SCALE = 1.4;
const POI_LONG_PRESS_SCALE = 1.45;
const POI_ENLARGE_DURATION_SEC = 0.18;
const POI_RESTORE_DURATION_SEC = 0.16;
const POI_LONG_PRESS_DELAY_SEC = 0.18;
const FISHING_BOBBER_CYCLE_SEC = 0.75;
const FISHING_RIPPLE_CYCLE_SEC = 1.25;
const FISHING_BOBBER_BOB_OFFSET_PX = 2.5;
const FISHING_RIPPLE_START_RADIUS_PX = 3;
const FISHING_RIPPLE_MAX_RADIUS_PX = 12;

interface FishingRodAnchor {
  readonly handX: number;
  readonly handY: number;
  readonly tipX: number;
  readonly tipY: number;
}

const FISHING_ROD_ANCHORS: Readonly<Record<SpriteFacingDirection, FishingRodAnchor>> = {
  down: { handX: 9, handY: -3, tipX: 16, tipY: 12 },
  up: { handX: 9, handY: -5, tipX: 15, tipY: -26 },
  left: { handX: -5, handY: -2, tipX: -22, tipY: -15 },
  right: { handX: 5, handY: -2, tipX: 22, tipY: -15 }
};

const props = defineProps<{
  readonly graph: AdventureWorldGraph | null;
  readonly currentNodeId: DisplayText;
  readonly discoveredSet: ReadonlySet<DisplayText>;
  readonly currentSwarmNodeId: DisplayText | null;
  readonly isMoving: boolean;
  readonly isHunting: boolean;
  readonly isParked: boolean;
  readonly isPlanning: boolean;
  readonly isFlying: boolean;
  readonly isSurfing: boolean;
  readonly hasBike: boolean;
  readonly playerDirection: SpriteFacingDirection;
  readonly walkFrame: SpriteFrameIndex;
  readonly playerPixelX: number;
  readonly playerPixelY: number;
  readonly playerOpacity: number;
  readonly activeSkin: PlayerSkinId;
  readonly activeCompanion: string;
  readonly companionSpriteUrl: string;
  readonly plannedRoutes: readonly AdventurePlannedRoute[];
  readonly selectedPlanIndex: number;
  readonly buildingHotspots: readonly ContinentAdventureBuildingHotspot[];
  readonly dayNightOverlayColor: string;
  readonly isFogActive: boolean;
  readonly isFishing?: boolean;
  readonly fishingBobberWorldPos?: { readonly x: number; readonly y: number } | null;
  readonly isFishingBite?: boolean;
  readonly gateObstacles?: readonly DynamicGateObstacle[];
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
  readonly worldSource?: AdventureCanvasWorldSource | null;
  readonly viewportEngineFactory?: (onImagesReady: () => void) => ChunkedMapViewportEngine;
  readonly activeRoamingBird?: ActiveRoamingBirdOption | null;
  readonly currentRouteId?: MapRouteId | null;
}>();

const ROAMING_SILHOUETTE_DURATION_SEC = 5.5;
const ROAMING_SILHOUETTE_START_X_PX = -120;
const ROAMING_SILHOUETTE_Y_AMPLITUDE_PX = 28;
const ROAMING_SILHOUETTE_END_MARGIN_PX = 120;
const ROAMING_SILHOUETTE_MIN_SPAN_PX = 800;
const roamingSilhouetteRef = useTemplateRef<HTMLImageElement>('roamingSilhouetteRef');
let roamingSilhouetteTween: gsap.core.Tween | null = null;

const showRoamingSilhouette = computed(() =>
  Boolean(
    !props.occluded &&
    props.currentRouteId &&
    props.activeRoamingBird &&
    props.currentRouteId === props.activeRoamingBird.routeId
  )
);

const roamingSilhouetteUrl = computed(() =>
  props.activeRoamingBird ? getAssetUrl(ASSET_TYPES.POKEMON, props.activeRoamingBird.speciesId) : ''
);

watch(
  [showRoamingSilhouette, roamingSilhouetteRef],
  ([visible, el]) => {
    roamingSilhouetteTween?.kill();
    roamingSilhouetteTween = null;
    if (visible && el) {
      const vpW = el.parentElement?.clientWidth ?? ROAMING_SILHOUETTE_MIN_SPAN_PX;
      const endX = Math.max(vpW, ROAMING_SILHOUETTE_MIN_SPAN_PX) + ROAMING_SILHOUETTE_END_MARGIN_PX;
      roamingSilhouetteTween = gsap.fromTo(
        el,
        { x: ROAMING_SILHOUETTE_START_X_PX, y: ROAMING_SILHOUETTE_Y_AMPLITUDE_PX },
        {
          x: endX,
          y: -ROAMING_SILHOUETTE_Y_AMPLITUDE_PX,
          duration: ROAMING_SILHOUETTE_DURATION_SEC,
          repeat: -1,
          ease: 'sine.inOut'
        }
      );
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  roamingSilhouetteTween?.kill();
  roamingSilhouetteTween = null;
});

function isWorldPointInsideVision(
  px: number,
  py: number,
  playerX: number,
  playerY: number,
  radiusPx: number | null | undefined
): boolean {
  if (radiusPx === null || radiusPx === undefined || radiusPx <= 0) return true;
  const dx = px - playerX;
  const dy = py - playerY;
  return dx * dx + dy * dy <= radiusPx * radiusPx;
}

function updateVisionMaskCss(
  worldX: number,
  worldY: number,
  currentPanX: number,
  currentPanY: number,
  currentZoom: number
): void {
  const radiusWorld = props.visionRadiusWorldPx;
  if (radiusWorld === null || radiusWorld === undefined || radiusWorld <= 0) return;
  const screenX = Math.round(worldX * currentZoom + currentPanX);
  const screenY = Math.round(worldY * currentZoom + currentPanY);
  const screenRadiusPx = computeVisionScreenRadiusPx(radiusWorld, currentZoom);
  if (viewportRef.value) {
    // [PureVue-Ignore]: High-frequency CSS custom properties synced with the camera loop.
    viewportRef.value.style.setProperty('--vision-x', `${screenX}px`);
    viewportRef.value.style.setProperty('--vision-y', `${screenY}px`);
    viewportRef.value.style.setProperty('--vision-radius-px', `${screenRadiusPx}px`);
  }
  props.onVisionMaskUpdate?.(screenX, screenY, screenRadiusPx, isInsideCaveOrMountain.value);
}

const emit = defineEmits<{
  (e: 'select-poi', poiId: DisplayText): void;
  (e: 'building-interact', payload: BuildingInteractionEvent): void;
  (e: 'gate-obstacle-click', obstacle: DynamicGateObstacle): void;
  (e: 'quest-beacon-click', beacon: AdventureQuestBeacon): void;
  (e: 'territory-flag-click', routeId: string): void;
  (e: 'focus-player'): void;
  (e: 'user-pan-start'): void;
  (e: 'camera-change', state: HudCameraState): void;
  (e: 'prewarm-ready'): void;
}>();

const FLAG_SPRITE_BY_STATE = {
  neutral: flagNeutralUrl,
  union: flagUnionUrl,
  poder: flagPoderUrl
} as const;

const renderedGateObstacles = computed(() =>
  (props.gateObstacles ?? [])
    .map((obs) => {
      const skinFrame = obs.trainerSkinId ? resolvePlayerSkinPreviewFrame(obs.trainerSkinId) : null;
      return {
        ...obs,
        spriteUrl: (() => {
          try {
            return resolveTileUrl(obs.prefabFile);
          } catch {
            return '';
          }
        })(),
        skinSheetUrl: skinFrame?.sheetUrl ?? '',
        skinImgStyle: skinFrame ? buildSpritesheetImgStyle(skinFrame) : null
      };
    })
    .filter((obs) => obs.skinSheetUrl.length > 0 || obs.spriteUrl.length > 0)
);

const activeWorldSource = computed<AdventureCanvasWorldSource>(
  () => props.worldSource ?? EMPTY_ADVENTURE_CANVAS_WORLD_SOURCE
);

const viewportRef = useTemplateRef<HTMLElement>('viewportRef');
const canvasRef = useTemplateRef<HTMLCanvasElement>('canvasRef');
const worldOverlayRef = useTemplateRef<HTMLElement>('worldOverlayRef');
const playerTokenRef = useTemplateRef<HTMLElement>('playerTokenRef');
const playerRiderLayerRef = useTemplateRef<HTMLElement>('playerRiderLayerRef');
const playerWalkImgRef = useTemplateRef<HTMLImageElement>('playerWalkImgRef');
const playerBikeImgRef = useTemplateRef<HTMLImageElement>('playerBikeImgRef');
const playerSurfImgRef = useTemplateRef<HTMLImageElement>('playerSurfImgRef');
const fishingBobberGroupRef = useTemplateRef<SVGGElement>('fishingBobberGroupRef');
const QUEST_BEACON_MIN_ZOOM_FLOOR = 0.08;
const QUEST_BEACON_MIN_INV_SCALE = 0.4;
const QUEST_BEACON_MAX_INV_SCALE = 12;
const QUEST_BEACON_PULSE_DURATION_SEC = 1.05;
const QUEST_BEACON_BOB_OFFSET_PX = -4;

const questBeaconsLayerRef = useTemplateRef<HTMLDivElement>('questBeaconsLayerRef');
let questBeaconGsapCtx: gsap.Context | null = null;

function disposeQuestBeaconAnim(): void {
  questBeaconGsapCtx?.revert();
  questBeaconGsapCtx = null;
}

const questBeaconInvScale = computed<number>(() =>
  Math.min(
    QUEST_BEACON_MAX_INV_SCALE,
    Math.max(QUEST_BEACON_MIN_INV_SCALE, 1 / Math.max(QUEST_BEACON_MIN_ZOOM_FLOOR, zoom.value))
  )
);

const renderedQuestBeacons = computed(() => {
  const graph = props.graph;
  const beacons = props.questBeacons ?? [];
  if (!graph || beacons.length === 0) return [];
  const obstacles = props.gateObstacles ?? [];

  return beacons
    .map((beacon) => {
      if (beacon.buildingId) {
        for (const node of graph.nodes) {
          const building = node.urbanLayout?.buildings?.find((b) => b.id === beacon.buildingId);
          if (building) {
            return {
              beacon,
              pixelX: (building.x + building.width / 2) * CANVAS_TILE_SIZE,
              pixelY: building.y * CANVAS_TILE_SIZE
            };
          }
          const hotspot = node.routeHotspots?.find((h) => h.id === beacon.buildingId);
          if (hotspot) {
            return {
              beacon,
              pixelX: hotspot.pixelX,
              pixelY: hotspot.pixelY - 12
            };
          }
        }
      }

      if (beacon.gateEdgeMatchers && beacon.gateEdgeMatchers.length > 0) {
        const lowerMatchers = beacon.gateEdgeMatchers.map((m) => m.toLowerCase());
        const matchedObs = obstacles.find((obs) => {
          const edgeLower = obs.baseEdgeId.toLowerCase();
          return lowerMatchers.some((m) => edgeLower.includes(m));
        });
        if (matchedObs) {
          return {
            beacon,
            pixelX: matchedObs.pixelX,
            pixelY: matchedObs.pixelY - matchedObs.sizePx * 0.55
          };
        }
      }

      const fallbackNode =
        (beacon.travelNodeIds?.map((id) => graph.nodesById.get(id)).find(Boolean) ??
          graph.nodesById.get(beacon.nodeId)) ||
        null;
      if (!fallbackNode) return null;
      return {
        beacon,
        pixelX: fallbackNode.pixelX,
        pixelY: fallbackNode.pixelY - 18
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
});

watch(
  () =>
    [
      renderedQuestBeacons.value.length,
      props.graph?.mapKey,
      Boolean(props.occluded),
      Boolean(props.lowPower)
    ] as const,
  ([count, , occluded, lowPower]) => {
    disposeQuestBeaconAnim();
    if (count === 0 || occluded || lowPower || !questBeaconsLayerRef.value) return;
    if (
      typeof globalThis.window !== 'undefined' &&
      globalThis.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    questBeaconGsapCtx = gsap.context(() => {
      gsap.to('.adventure-quest-beacon-bob', {
        y: QUEST_BEACON_BOB_OFFSET_PX,
        duration: QUEST_BEACON_PULSE_DURATION_SEC,
        yoyo: true,
        repeat: -1,
        ease: 'sine.inOut'
      });
    }, questBeaconsLayerRef.value);
  },
  { flush: 'post' }
);

const fishingRippleRef = useTemplateRef<SVGCircleElement>('fishingRippleRef');
let fishingAnimTimeline: gsap.core.Timeline | null = null;
const viewportWidth = ref<number>(0);
const viewportHeight = ref<number>(0);

const zoom = ref<number>(1.0);
const panX = ref<number>(0);
const panY = ref<number>(0);
const isPanning = ref<boolean>(false);
const enlargedPoiId = ref<DisplayText | null>(null);

let isViewActive = true;
let activeCameraTween: gsap.core.Tween | null = null;
let backgroundPrewarmTimer: gsap.core.Tween | null = null;
let poiLongPressTimer: gsap.core.Tween | null = null;
let longPressActivePoiId: DisplayText | null = null;
let longPressActiveCardEl: HTMLElement | null = null;
let suppressNextPoiClickId: DisplayText | null = null;
let activeRoutePrewarmPoints: readonly { readonly x: number; readonly y: number }[] = [];
let suppressNextCameraWatchComposite = false;
let hasUncommittedFollowCamera = false;
let liveFollowPanX = 0;
let liveFollowPanY = 0;
let lastCompositedPanX = Number.NaN;
let lastCompositedPanY = Number.NaN;
let lastCompositedZoom = Number.NaN;
let lastCompositedW = 0;
let lastCompositedH = 0;
let lastFollowSpriteKey = '';
let pendingPointerCameraRafId: number | null = null;
let pendingPointerCamera: {
  readonly panX: number;
  readonly panY: number;
  readonly zoom?: number;
} | null = null;
let viewportResizeObserver: ResizeObserver | null = null;
let pendingCompositeRafId: number | null = null;
let didDragMove = false;
let dragOriginX = 0;
let dragOriginY = 0;
let panOriginX = 0;
let panOriginY = 0;

const activePointers = new Map<number, { x: number; y: number }>();
let initialPinchDistance = 0;
let initialPinchZoom = 1.0;
let initialPinchWorldX = 0;
let initialPinchWorldY = 0;

const worldWidthPx = computed<number>(
  () => props.graph?.widthPx ?? activeWorldSource.value.widthPx
);
const worldHeightPx = computed<number>(
  () => props.graph?.heightPx ?? activeWorldSource.value.heightPx
);

const effectiveMinZoom = computed<number>(() => {
  const vpW = viewportWidth.value || FALLBACK_VIEWPORT_WIDTH_PX;
  const vpH = viewportHeight.value || FALLBACK_VIEWPORT_HEIGHT_PX;
  const worldW = Math.max(1, worldWidthPx.value);
  const worldH = Math.max(1, worldHeightPx.value);
  // Cover-fit: never allow zooming out past the map edges (zero black bars on any side)
  return Math.min(MAX_ADVENTURE_ZOOM, Math.max(vpW / worldW, vpH / worldH));
});

const playerBeaconScale = computed<number>(() =>
  computePlayerBeaconScale(zoom.value, BASE_PLAYER_SPRITE_PX)
);

const currentNodeObj = computed<AdventureWorldNode | null>(
  () => props.graph?.nodesById.get(props.currentNodeId) ?? null
);

const isInsideCaveOrMountain = computed<boolean>(
  () => !props.isMoving && isCaveOrMountainNode(currentNodeObj.value)
);

const isOrbitBeaconActive = computed<boolean>(
  () => isInsideCaveOrMountain.value || selectViewportLodTier(zoom.value) !== 'detail'
);

const poiLabelZoomScale = computed<number>(() =>
  computePoiLabelZoomScale(zoom.value, effectiveMinZoom.value)
);

const worldTransformStyle = computed(() => ({
  width: `${worldWidthPx.value}px`,
  height: `${worldHeightPx.value}px`,
  '--poi-label-zoom-scale': String(poiLabelZoomScale.value),
  '--adventure-player-scale': String(playerBeaconScale.value),
  '--quest-beacon-inv-scale': String(questBeaconInvScale.value)
}));

function applyWorldOverlayTransformDom(px: number, py: number, z: number): void {
  if (worldOverlayRef.value) {
    worldOverlayRef.value.style.transform = `translate3d(${px}px, ${py}px, 0) scale(${z})`;
  }
}

function applyPlayerTokenDom(px: number, py: number, opacity: number): void {
  if (playerTokenRef.value) {
    playerTokenRef.value.style.transform = `translate3d(${px}px, ${py}px, 0) translate3d(-50%, -65%, 0)`;
    playerTokenRef.value.style.opacity = String(opacity);
  }
}

const playerMotionMode = computed<PlayerMotionMode>(() =>
  resolvePlayerMotionMode({
    isHunting: props.isHunting,
    isMoving: props.isMoving,
    isFlying: props.isFlying,
    isSurfing: props.isSurfing,
    hasBike: props.hasBike
  })
);

const playerSpriteFrame = computed<ResolvedPlayerSpriteFrame>(() =>
  resolvePlayerSpriteFrame(
    props.activeSkin,
    playerMotionMode.value,
    props.playerDirection,
    props.walkFrame
  )
);

const playerSkinSheetUrls = computed(() => {
  const [walkUrl, bikeUrl, surfUrl] = listPlayerSkinSheetUrls(props.activeSkin);
  return { walk: walkUrl ?? '', bike: bikeUrl ?? '', surf: surfUrl ?? '' };
});

function applyPlayerSpriteFrameDom(spriteFrame: ResolvedPlayerSpriteFrame): void {
  const frameKey = `${spriteFrame.sheetUrl}|${spriteFrame.col}|${spriteFrame.row}|${spriteFrame.viewportWidthPx}|${spriteFrame.viewportHeightPx}|${spriteFrame.visualScale}|${spriteFrame.riderOffsetYPx}`;
  if (frameKey === lastFollowSpriteKey) return;
  lastFollowSpriteKey = frameKey;

  if (playerRiderLayerRef.value) {
    playerRiderLayerRef.value.style.setProperty(
      '--adventure-sprite-cell-w',
      `${spriteFrame.viewportWidthPx}px`
    );
    playerRiderLayerRef.value.style.setProperty(
      '--adventure-sprite-cell-h',
      `${spriteFrame.viewportHeightPx}px`
    );
    playerRiderLayerRef.value.style.setProperty(
      '--adventure-sprite-mode-scale',
      String(spriteFrame.visualScale)
    );
    playerRiderLayerRef.value.style.setProperty(
      '--adventure-rider-offset-y',
      `${spriteFrame.riderOffsetYPx}px`
    );
  }

  const offsetX = Math.round(-spriteFrame.col * spriteFrame.viewportWidthPx);
  const offsetY = Math.round(-spriteFrame.row * spriteFrame.viewportHeightPx);
  const activeTransform = `translate3d(${offsetX}px, ${offsetY}px, 0)`;

  const sheets = [
    { kind: 'walk', el: playerWalkImgRef.value },
    { kind: 'bike', el: playerBikeImgRef.value },
    { kind: 'surf', el: playerSurfImgRef.value }
  ] as const;

  for (const sheet of sheets) {
    if (!sheet.el) continue;
    const isActive = sheet.kind === spriteFrame.sheetKind;
    sheet.el.style.visibility = isActive ? 'visible' : 'hidden';
    if (isActive && sheet.el.style.transform !== activeTransform) {
      sheet.el.style.transform = activeTransform;
    }
  }
}

const fishingOverlayGeometry = computed(() => {
  if (!props.isFishing || !props.fishingBobberWorldPos) return null;
  const anchor = FISHING_ROD_ANCHORS[props.playerDirection];
  const handX = props.playerPixelX + anchor.handX;
  const handY = props.playerPixelY + anchor.handY;
  const rodTipX = props.playerPixelX + anchor.tipX;
  const rodTipY = props.playerPixelY + anchor.tipY;
  const bobberX = props.fishingBobberWorldPos.x;
  const bobberY = props.fishingBobberWorldPos.y;
  const lineMidX = (rodTipX + bobberX) / 2;
  const lineMidY = Math.min(rodTipY, bobberY) - 4;
  return {
    handX,
    handY,
    rodTipX,
    rodTipY,
    bobberX,
    bobberY,
    isBehindPlayer: props.playerDirection === 'up',
    linePath: `M ${rodTipX} ${rodTipY} Q ${lineMidX} ${lineMidY} ${bobberX} ${bobberY}`
  };
});

watch(
  () => [props.isFishing, props.fishingBobberWorldPos?.x, props.fishingBobberWorldPos?.y] as const,
  ([active]) => {
    fishingAnimTimeline?.kill();
    fishingAnimTimeline = null;
    if (!active) return;
    const tl = gsap.timeline({ repeat: -1 });
    if (fishingBobberGroupRef.value) {
      tl.to(
        fishingBobberGroupRef.value,
        {
          y: FISHING_BOBBER_BOB_OFFSET_PX,
          duration: FISHING_BOBBER_CYCLE_SEC,
          yoyo: true,
          repeat: 1,
          ease: 'sine.inOut'
        },
        0
      );
    }
    if (fishingRippleRef.value) {
      tl.fromTo(
        fishingRippleRef.value,
        { attr: { r: FISHING_RIPPLE_START_RADIUS_PX }, opacity: 0.85 },
        {
          attr: { r: FISHING_RIPPLE_MAX_RADIUS_PX },
          opacity: 0,
          duration: FISHING_RIPPLE_CYCLE_SEC,
          ease: 'power1.out'
        },
        0
      );
    }
    fishingAnimTimeline = tl;
  },
  { flush: 'post' }
);

const playerSpriteAlt = computed<string>(() => {
  if (props.isHunting) return 'Cazando';
  if (props.isMoving && props.isFlying) return 'Volando';
  if (props.isSurfing) return 'Surf';
  if (props.hasBike) return 'Bici';
  return 'Caminando';
});

const playerSurfSpriteAlt = computed<string>(() =>
  playerSpriteFrame.value.sheetKind === 'surf' // spanish-ok: English sheet kind collides with Spanish move dictionary
    ? playerSpriteAlt.value
    : ''
);

const visibleBuildingHotspots = computed<readonly ContinentAdventureBuildingHotspot[]>(() => {
  if (props.isMoving || props.isHunting || props.isPlanning) return [];
  return props.buildingHotspots;
});

const offscreenPointer = computed<OffscreenPointerState>(() => {
  if (
    props.isMoving ||
    props.isHunting ||
    !props.currentNodeId ||
    viewportWidth.value <= 0 ||
    viewportHeight.value <= 0
  ) {
    return { visible: false, screenX: 0, screenY: 0, angleDeg: 0 };
  }
  const playerLocalX = props.playerPixelX * zoom.value + panX.value;
  const playerLocalY = props.playerPixelY * zoom.value + panY.value;
  const dynamicMarginPx = computeOffscreenPointerMarginPx(
    viewportWidth.value,
    viewportHeight.value
  );
  return computeOffscreenPlayerPointer(
    playerLocalX,
    playerLocalY,
    {
      left: 0,
      top: 0,
      width: viewportWidth.value,
      height: viewportHeight.value
    },
    dynamicMarginPx
  );
});

const offscreenPointerSizePx = computed<number>(() =>
  computeOffscreenPointerSizePx(viewportWidth.value, viewportHeight.value)
);

const offscreenPointerAnchorStyle = computed(() => ({
  left: `${offscreenPointer.value.screenX}px`,
  top: `${offscreenPointer.value.screenY}px`,
  '--offscreen-pointer-size': `${offscreenPointerSizePx.value}px`
}));

const offscreenPointerSvgStyle = computed(() => ({
  transform: `rotate(${offscreenPointer.value.angleDeg}deg)`
}));

const BOOT_PREWARM_BUDGET_MS = 12;
const BOOT_PREWARM_MAX_TOTAL_MS = 2500;
const BOOT_PREWARM_RASTER_WAIT_SEC = 2.5;
const BOOT_PREWARM_REGIONAL_ZOOM = 0.28;
const BOOT_PREWARM_CONTINENT_ZOOM = 0.1;

let bootPrewarmActive = false;
let hasEmittedPrewarmReady = false;
let hasWarmedOverviewZooms = false;
let bootPrewarmRafId: number | null = null;
let bootPrewarmRasterWaitTween: gsap.core.Tween | null = null;

function cancelBootPrewarm(): void {
  bootPrewarmActive = false;
  bootPrewarmRasterWaitTween?.kill();
  bootPrewarmRasterWaitTween = null;
  if (bootPrewarmRafId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(bootPrewarmRafId);
  }
  bootPrewarmRafId = null;
}

function finishBootPrewarm(): void {
  cancelBootPrewarm();
  if (hasEmittedPrewarmReady) return;
  hasEmittedPrewarmReady = true;
  emit('prewarm-ready');
  scheduleBackgroundPrewarm();
}

function startBootPrewarmOnce(): void {
  if (hasEmittedPrewarmReady || bootPrewarmActive) return;
  if (!isViewActive || props.occluded || !activeWorldSource.value.continentMap) return;
  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) {
    finishBootPrewarm();
    return;
  }

  bootPrewarmRasterWaitTween?.kill();
  bootPrewarmRasterWaitTween = null;
  bootPrewarmActive = true;
  cancelScheduledPrewarm();

  const startedAtMs = Temporal.Now.instant().epochMilliseconds;

  const step = (): void => {
    bootPrewarmRafId = null;
    if (!bootPrewarmActive || !isViewActive || !activeWorldSource.value.continentMap) {
      cancelBootPrewarm();
      return;
    }

    const remainingCold = chunkEngine.prewarmVisibleOverscan(
      {
        panX: panX.value,
        panY: panY.value,
        zoom: zoom.value,
        viewportWidth: viewportWidth.value,
        viewportHeight: viewportHeight.value
      },
      PREWARM_OVERSCAN_CHUNKS,
      BOOT_PREWARM_BUDGET_MS
    );

    const elapsedMs = Temporal.Now.instant().epochMilliseconds - startedAtMs;
    if (remainingCold <= 0 || elapsedMs >= BOOT_PREWARM_MAX_TOTAL_MS) {
      finishBootPrewarm();
      return;
    }

    if (typeof globalThis.requestAnimationFrame === 'function') {
      bootPrewarmRafId = globalThis.requestAnimationFrame(step);
    } else {
      finishBootPrewarm();
    }
  };

  if (typeof globalThis.requestAnimationFrame === 'function') {
    bootPrewarmRafId = globalThis.requestAnimationFrame(step);
  } else {
    finishBootPrewarm();
  }
}

function ensureBootPrewarmScheduled(): void {
  if (
    hasEmittedPrewarmReady ||
    bootPrewarmActive ||
    !isViewActive ||
    !activeWorldSource.value.continentMap
  ) {
    return;
  }
  const rasterUrl = activeWorldSource.value.officialRasterImageUrl;
  if (!rasterUrl || officialRasterLoader.getImage(rasterUrl)) {
    startBootPrewarmOnce();
    return;
  }
  if (!bootPrewarmRasterWaitTween) {
    bootPrewarmRasterWaitTween = gsap.delayedCall(BOOT_PREWARM_RASTER_WAIT_SEC, () => {
      bootPrewarmRasterWaitTween = null;
      startBootPrewarmOnce();
    });
  }
}

const officialRasterLoader = createOfficialRasterImageLoader(() => {
  if (isViewActive && activeWorldSource.value.continentMap) {
    syncFullMapIntoChunkEngine();
    startBootPrewarmOnce();
  }
});

function cancelScheduledComposite(): void {
  if (pendingCompositeRafId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(pendingCompositeRafId);
  }
  pendingCompositeRafId = null;
}

const handleEngineImagesReady = (): void => {
  scheduleViewportComposite();
};
const chunkEngine = props.viewportEngineFactory
  ? props.viewportEngineFactory(handleEngineImagesReady)
  : new ChunkedMapViewportEngine({ onImagesReady: handleEngineImagesReady });

const viewportRectCache = createViewportRectCache(
  () => viewportRef.value,
  (w, h) => {
    viewportWidth.value = w;
    viewportHeight.value = h;
  }
);

function measureViewportSize(): void {
  viewportRectCache.measure();
}

function cancelScheduledPrewarm(): void {
  backgroundPrewarmTimer?.kill();
  backgroundPrewarmTimer = null;
}

function scheduleBackgroundPrewarm(): void {
  if (
    bootPrewarmActive ||
    !isViewActive ||
    props.occluded ||
    props.isMoving ||
    props.isHunting ||
    backgroundPrewarmTimer !== null ||
    !activeWorldSource.value.continentMap
  ) {
    return;
  }
  backgroundPrewarmTimer = gsap.delayedCall(BACKGROUND_PREWARM_DELAY_SEC, () => {
    backgroundPrewarmTimer = null;
    if (
      !isViewActive ||
      props.occluded ||
      props.isMoving ||
      props.isHunting ||
      !activeWorldSource.value.continentMap
    ) {
      return;
    }

    let remainingCold = 0;
    if (!props.lowPower && activeRoutePrewarmPoints.length > 0) {
      remainingCold += chunkEngine.prewarmWorldPoints(
        activeRoutePrewarmPoints,
        BACKGROUND_PREWARM_BUDGET_MS
      );
    }
    if (viewportWidth.value > 0 && viewportHeight.value > 0) {
      remainingCold += chunkEngine.prewarmVisibleOverscan(
        {
          panX: panX.value,
          panY: panY.value,
          zoom: zoom.value,
          viewportWidth: viewportWidth.value,
          viewportHeight: viewportHeight.value
        },
        PREWARM_OVERSCAN_CHUNKS,
        BACKGROUND_PREWARM_BUDGET_MS
      );
      if (!hasWarmedOverviewZooms) {
        const regionalZoomLevel = Math.max(effectiveMinZoom.value, BOOT_PREWARM_REGIONAL_ZOOM);
        const continentZoomLevel = Math.max(effectiveMinZoom.value, BOOT_PREWARM_CONTINENT_ZOOM);
        const halfW = viewportWidth.value / 2;
        const halfH = viewportHeight.value / 2;
        const centerWorldX = (halfW - panX.value) / zoom.value;
        const centerWorldY = (halfH - panY.value) / zoom.value;
        const overviewCold =
          chunkEngine.prewarmVisibleOverscan(
            {
              panX: halfW - centerWorldX * regionalZoomLevel,
              panY: halfH - centerWorldY * regionalZoomLevel,
              zoom: regionalZoomLevel,
              viewportWidth: viewportWidth.value,
              viewportHeight: viewportHeight.value
            },
            0,
            BACKGROUND_PREWARM_BUDGET_MS
          ) +
          chunkEngine.prewarmVisibleOverscan(
            {
              panX: halfW - centerWorldX * continentZoomLevel,
              panY: halfH - centerWorldY * continentZoomLevel,
              zoom: continentZoomLevel,
              viewportWidth: viewportWidth.value,
              viewportHeight: viewportHeight.value
            },
            0,
            BACKGROUND_PREWARM_BUDGET_MS
          );
        if (overviewCold <= 0) {
          hasWarmedOverviewZooms = true;
        } else {
          remainingCold += overviewCold;
        }
      }
    }
    if (remainingCold > 0) {
      scheduleBackgroundPrewarm();
    }
  });
}

function cancelPendingPointerCamera(): void {
  if (pendingPointerCameraRafId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(pendingPointerCameraRafId);
  }
  pendingPointerCameraRafId = null;
  pendingPointerCamera = null;
}

function flushPendingPointerCamera(): void {
  if (pendingPointerCameraRafId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(pendingPointerCameraRafId);
  }
  pendingPointerCameraRafId = null;
  const pending = pendingPointerCamera;
  pendingPointerCamera = null;
  if (!pending) return;
  if (pending.zoom !== undefined) {
    zoom.value = pending.zoom;
  }
  panX.value = pending.panX;
  panY.value = pending.panY;
}

function schedulePointerCameraUpdate(nextPanX: number, nextPanY: number, nextZoom?: number): void {
  pendingPointerCamera = { panX: nextPanX, panY: nextPanY, zoom: nextZoom };
  if (pendingPointerCameraRafId !== null) return;
  if (typeof globalThis.requestAnimationFrame === 'function') {
    pendingPointerCameraRafId = globalThis.requestAnimationFrame(flushPendingPointerCamera);
    return;
  }
  flushPendingPointerCamera();
}

function commitFollowCameraState(): void {
  if (!hasUncommittedFollowCamera) return;
  hasUncommittedFollowCamera = false;
  suppressNextCameraWatchComposite = true;
  panX.value = liveFollowPanX;
  panY.value = liveFollowPanY;
}

function invalidateLastCompositeCamera(): void {
  lastCompositedPanX = Number.NaN;
  lastCompositedPanY = Number.NaN;
  lastCompositedZoom = Number.NaN;
}

function compositeViewportNow(overridePanX?: number, overridePanY?: number): void {
  if (!isViewActive) return;
  const canvas = canvasRef.value;
  if (!canvas || !activeWorldSource.value.continentMap) return;

  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) {
    measureViewportSize();
  }
  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) return;

  const sizeChangedWhileOccluded =
    Boolean(props.occluded) &&
    (viewportWidth.value !== lastCompositedW || viewportHeight.value !== lastCompositedH);
  if (props.occluded && !sizeChangedWhileOccluded) {
    return;
  }

  const activePanX = overridePanX ?? (hasUncommittedFollowCamera ? liveFollowPanX : panX.value);
  const activePanY = overridePanY ?? (hasUncommittedFollowCamera ? liveFollowPanY : panY.value);
  lastCompositedPanX = activePanX;
  lastCompositedPanY = activePanY;
  lastCompositedZoom = zoom.value;
  lastCompositedW = viewportWidth.value;
  lastCompositedH = viewportHeight.value;

  const stats = chunkEngine.renderViewport(
    canvas,
    {
      panX: activePanX,
      panY: activePanY,
      zoom: zoom.value,
      viewportWidth: viewportWidth.value,
      viewportHeight: viewportHeight.value
    },
    PIXEL_ART_CANVAS_DPR,
    undefined,
    {
      forcedLodTier: props.occluded ? 'continent' : null,
      lowPower: Boolean(props.lowPower),
      maxDpr: props.occluded || props.lowPower ? PIXEL_ART_CANVAS_DPR : undefined
    }
  );

  if (props.occluded) return;
  if (stats.pendingChunks > 0 && !stats.loadingImages) {
    scheduleViewportComposite();
  } else if (stats.pendingChunks === 0 && !stats.loadingImages) {
    scheduleBackgroundPrewarm();
  }
}

function scheduleViewportComposite(): void {
  if (!isViewActive || pendingCompositeRafId !== null) return;
  if (
    props.occluded &&
    viewportWidth.value === lastCompositedW &&
    viewportHeight.value === lastCompositedH
  ) {
    return;
  }
  if (typeof globalThis.requestAnimationFrame === 'function') {
    pendingCompositeRafId = globalThis.requestAnimationFrame(() => {
      pendingCompositeRafId = null;
      compositeViewportNow();
    });
    return;
  }
  compositeViewportNow();
}

function syncFullMapIntoChunkEngine(): void {
  if (!isViewActive) return;
  const continent = activeWorldSource.value.continentMap;
  if (!continent) return;
  cancelScheduledPrewarm();
  invalidateLastCompositeCamera();
  chunkEngine.setMapData(
    continent,
    buildAdventureRenderLayers(activeWorldSource.value, officialRasterLoader),
    activeWorldSource.value.rawPreviewBuffer
  );
  scheduleViewportComposite();
}

function releaseCanvasVram(): void {
  cancelScheduledComposite();
  cancelScheduledPrewarm();
  cancelPendingPointerCamera();
  invalidateLastCompositeCamera();
  chunkEngine.dispose();
  const canvas = canvasRef.value;
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function clampPanForZoom(
  rawPanX: number,
  rawPanY: number,
  targetZoom: number
): { readonly panX: number; readonly panY: number } {
  return clampViewportPan(rawPanX, rawPanY, targetZoom, {
    viewportWidth: viewportWidth.value || FALLBACK_VIEWPORT_WIDTH_PX,
    viewportHeight: viewportHeight.value || FALLBACK_VIEWPORT_HEIGHT_PX,
    worldWidth: worldWidthPx.value,
    worldHeight: worldHeightPx.value
  });
}

function computeCenteredCamera(
  worldX: number,
  worldY: number,
  targetZoom: number
): { readonly panX: number; readonly panY: number; readonly zoom: number } {
  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) {
    measureViewportSize();
  }
  const vpW = viewportWidth.value || FALLBACK_VIEWPORT_WIDTH_PX;
  const vpH = viewportHeight.value || FALLBACK_VIEWPORT_HEIGHT_PX;
  const clampedZoom = Math.min(Math.max(targetZoom, effectiveMinZoom.value), MAX_ADVENTURE_ZOOM);
  const rawPanX = vpW / 2 - worldX * clampedZoom;
  const rawPanY = vpH / 2 - worldY * clampedZoom;
  const clamped = clampPanForZoom(rawPanX, rawPanY, clampedZoom);
  return { panX: clamped.panX, panY: clamped.panY, zoom: clampedZoom };
}

/**
 * Zero-reflow 60 FPS camera-follow tick used by GSAP during travel.
 * Synchronizes canvas blit + overlay transform + player token transform in the same frame.
 */
function followWorldPoint(
  worldX: number,
  worldY: number,
  playerOpacity?: number,
  spriteFrame?: ResolvedPlayerSpriteFrame
): void {
  const dest = computeCenteredCamera(worldX, worldY, zoom.value);
  liveFollowPanX = dest.panX;
  liveFollowPanY = dest.panY;
  hasUncommittedFollowCamera = true;

  const cameraMoved =
    Math.abs(dest.panX - lastCompositedPanX) > CAMERA_MOVE_EPSILON_PX ||
    Math.abs(dest.panY - lastCompositedPanY) > CAMERA_MOVE_EPSILON_PX ||
    zoom.value !== lastCompositedZoom ||
    viewportWidth.value !== lastCompositedW ||
    viewportHeight.value !== lastCompositedH;

  if (cameraMoved) {
    applyWorldOverlayTransformDom(dest.panX, dest.panY, zoom.value);
  }
  applyPlayerTokenDom(worldX, worldY, playerOpacity ?? props.playerOpacity);
  updateVisionMaskCss(worldX, worldY, dest.panX, dest.panY, zoom.value);
  if (spriteFrame) {
    applyPlayerSpriteFrameDom(spriteFrame);
  }

  if (cameraMoved && !props.occluded) {
    cancelScheduledComposite();
    compositeViewportNow(dest.panX, dest.panY);
  }
}

function prewarmRoute(points: readonly { readonly x: number; readonly y: number }[]): void {
  activeRoutePrewarmPoints = points;
  if (
    !isViewActive ||
    props.occluded ||
    props.lowPower ||
    props.isMoving ||
    props.isHunting ||
    !activeWorldSource.value.continentMap ||
    points.length === 0
  ) {
    return;
  }
  const remaining = chunkEngine.prewarmWorldPoints(points, BACKGROUND_PREWARM_BUDGET_MS);
  if (remaining > 0) {
    scheduleBackgroundPrewarm();
  }
}

function centerCameraOn(worldX: number, worldY: number, animate = true, targetZoom?: number): void {
  commitFollowCameraState();
  lastFollowSpriteKey = '';
  applyPlayerSpriteFrameDom(playerSpriteFrame.value);
  activeCameraTween?.kill();
  activeCameraTween = null;

  const dest = computeCenteredCamera(worldX, worldY, targetZoom ?? zoom.value);
  if (!animate) {
    zoom.value = dest.zoom;
    panX.value = dest.panX;
    panY.value = dest.panY;
    scheduleViewportComposite();
    return;
  }

  const cameraProxy = { panX: panX.value, panY: panY.value, zoom: zoom.value };
  activeCameraTween = gsap.to(cameraProxy, {
    panX: dest.panX,
    panY: dest.panY,
    zoom: dest.zoom,
    duration: CAMERA_TWEEN_DURATION_SEC,
    ease: 'power2.out',
    onUpdate: () => {
      panX.value = cameraProxy.panX;
      panY.value = cameraProxy.panY;
      zoom.value = cameraProxy.zoom;
    },
    onComplete: () => {
      activeCameraTween = null;
    }
  });
}

function frameRoutePoints(
  points: readonly { readonly x: number; readonly y: number }[],
  animate = true
): void {
  if (points.length === 0) return;
  measureViewportSize();
  const vpW = viewportWidth.value || FALLBACK_VIEWPORT_WIDTH_PX;
  const vpH = viewportHeight.value || FALLBACK_VIEWPORT_HEIGHT_PX;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const padPx = 220;
  const spanX = Math.max(320, maxX - minX + padPx * 2);
  const spanY = Math.max(320, maxY - minY + padPx * 2);
  const usableW = Math.max(240, vpW - 80);
  const usableH = Math.max(240, vpH - 260);
  const fitZoom = Math.min(usableW / spanX, usableH / spanY, 1.15);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  centerCameraOn(centerX, centerY, animate, Math.max(fitZoom, effectiveMinZoom.value));
}

function applyAnchoredZoom(targetZoom: number, anchorX?: number, anchorY?: number): void {
  commitFollowCameraState();
  activeCameraTween?.kill();
  activeCameraTween = null;
  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) {
    measureViewportSize();
  }

  const next = computeAnchoredViewportZoom({
    currentZoom: zoom.value,
    targetZoom,
    currentPanX: panX.value,
    currentPanY: panY.value,
    anchorX: anchorX ?? viewportWidth.value / 2,
    anchorY: anchorY ?? viewportHeight.value / 2,
    viewportWidth: viewportWidth.value,
    viewportHeight: viewportHeight.value,
    worldWidth: worldWidthPx.value,
    worldHeight: worldHeightPx.value,
    minZoom: effectiveMinZoom.value,
    maxZoom: MAX_ADVENTURE_ZOOM
  });
  zoom.value = next.zoom;
  panX.value = next.panX;
  panY.value = next.panY;
}

function zoomIn(): void {
  if (props.isMoving || props.isHunting) return;
  applyAnchoredZoom(zoom.value * BUTTON_ZOOM_FACTOR);
}

function zoomOut(): void {
  if (props.isMoving || props.isHunting) return;
  applyAnchoredZoom(zoom.value / BUTTON_ZOOM_FACTOR);
}

function handleWheel(event: WheelEvent): void {
  event.preventDefault();
  if (props.isMoving || props.isHunting) return;
  const rect = viewportRectCache.get();
  const anchorX = rect ? event.clientX - rect.left : viewportWidth.value / 2;
  const anchorY = rect ? event.clientY - rect.top : viewportHeight.value / 2;
  const isZoomingOut = event.deltaY > 0;
  const factor = isZoomingOut ? VIEWPORT_ZOOM_OUT_STEP : VIEWPORT_ZOOM_IN_STEP;
  applyAnchoredZoom(zoom.value * factor, anchorX, anchorY);
}

function handlePointerDown(event: PointerEvent): void {
  didDragMove = false;
  if (props.isMoving || props.isHunting) return;
  const target = event.target instanceof Element ? event.target : null;
  if (target?.closest('button') || target?.closest('#player-token')) return;

  commitFollowCameraState();
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

  if (activePointers.size === 2) {
    viewportRef.value?.setPointerCapture?.(event.pointerId);
    const pts = [...activePointers.values()];
    const p0 = pts[0]!;
    const p1 = pts[1]!;
    initialPinchDistance = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    initialPinchZoom = zoom.value;
    const rect = viewportRectCache.get();
    const midX = (p0.x + p1.x) / 2 - (rect?.left ?? 0);
    const midY = (p0.y + p1.y) / 2 - (rect?.top ?? 0);
    initialPinchWorldX = (midX - panX.value) / zoom.value;
    initialPinchWorldY = (midY - panY.value) / zoom.value;
    isPanning.value = false;
    return;
  }

  activeCameraTween?.kill();
  activeCameraTween = null;
  isPanning.value = true;
  dragOriginX = event.clientX;
  dragOriginY = event.clientY;
  panOriginX = panX.value;
  panOriginY = panY.value;
}

function handlePointerMove(event: PointerEvent): void {
  if (!activePointers.has(event.pointerId)) return;
  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

  if (activePointers.size === 2 && initialPinchDistance > 0) {
    const pts = [...activePointers.values()];
    const p0 = pts[0]!;
    const p1 = pts[1]!;
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const nextZoom = Math.min(
      Math.max(initialPinchZoom * (dist / initialPinchDistance), effectiveMinZoom.value),
      MAX_ADVENTURE_ZOOM
    );
    const rect = viewportRectCache.get();
    const midX = (p0.x + p1.x) / 2 - (rect?.left ?? 0);
    const midY = (p0.y + p1.y) / 2 - (rect?.top ?? 0);
    const clamped = clampPanForZoom(
      midX - initialPinchWorldX * nextZoom,
      midY - initialPinchWorldY * nextZoom,
      nextZoom
    );
    schedulePointerCameraUpdate(clamped.panX, clamped.panY, nextZoom);
    return;
  }

  if (!isPanning.value) return;
  const dx = event.clientX - dragOriginX;
  const dy = event.clientY - dragOriginY;
  if (!didDragMove && Math.hypot(dx, dy) > DRAG_CLICK_THRESHOLD_PX) {
    didDragMove = true;
    viewportRef.value?.setPointerCapture?.(event.pointerId);
    emit('user-pan-start');
  }
  const clamped = clampPanForZoom(panOriginX + dx, panOriginY + dy, zoom.value);
  schedulePointerCameraUpdate(clamped.panX, clamped.panY);
}

function handlePointerUp(event: PointerEvent): void {
  activePointers.delete(event.pointerId);
  if (activePointers.size < 2) {
    initialPinchDistance = 0;
  }
  if (activePointers.size === 0) {
    flushPendingPointerCamera();
    isPanning.value = false;
    if (didDragMove) {
      queueMicrotask(() => {
        didDragMove = false;
      });
    }
  }
}

function findPoiCardElement(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement)) return null;
  return target.querySelector<HTMLElement>('.adventure-poi-pin-card');
}

function animatePoiCardScale(
  card: HTMLElement | null,
  targetScale: number,
  enlarging: boolean
): void {
  if (!card) return;
  gsap.to(card, {
    scale: targetScale,
    duration: enlarging ? POI_ENLARGE_DURATION_SEC : POI_RESTORE_DURATION_SEC,
    ease: enlarging ? 'back.out(1.6)' : 'power2.out',
    overwrite: 'auto'
  });
}

function cancelPoiLongPress(): void {
  poiLongPressTimer?.kill();
  poiLongPressTimer = null;
  if (longPressActiveCardEl) {
    animatePoiCardScale(longPressActiveCardEl, 1, false);
    longPressActiveCardEl = null;
  }
  if (longPressActivePoiId !== null && enlargedPoiId.value === longPressActivePoiId) {
    enlargedPoiId.value = null;
  }
  longPressActivePoiId = null;
}

function handlePoiMouseEnter(poiId: DisplayText, event: MouseEvent): void {
  const card = findPoiCardElement(event.currentTarget);
  if (!card) return;
  enlargedPoiId.value = poiId;
  animatePoiCardScale(card, POI_HOVER_SCALE, true);
}

function handlePoiMouseLeave(poiId: DisplayText, event: MouseEvent): void {
  const card = findPoiCardElement(event.currentTarget);
  animatePoiCardScale(card, 1, false);
  if (enlargedPoiId.value === poiId) {
    enlargedPoiId.value = null;
  }
}

function handlePoiPointerDown(poiId: DisplayText, event: PointerEvent): void {
  if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
  cancelPoiLongPress();
  const card = findPoiCardElement(event.currentTarget);
  if (!card) return;
  poiLongPressTimer = gsap.delayedCall(POI_LONG_PRESS_DELAY_SEC, () => {
    poiLongPressTimer = null;
    longPressActivePoiId = poiId;
    longPressActiveCardEl = card;
    enlargedPoiId.value = poiId;
    animatePoiCardScale(card, POI_LONG_PRESS_SCALE, true);
  });
}

function handlePoiPointerRelease(poiId: DisplayText, event: PointerEvent): void {
  if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
  poiLongPressTimer?.kill();
  poiLongPressTimer = null;
  if (longPressActivePoiId === poiId) {
    suppressNextPoiClickId = poiId;
    queueMicrotask(() => {
      if (suppressNextPoiClickId === poiId) {
        suppressNextPoiClickId = null;
      }
    });
    animatePoiCardScale(longPressActiveCardEl, 1, false);
    longPressActiveCardEl = null;
    longPressActivePoiId = null;
    if (enlargedPoiId.value === poiId) {
      enlargedPoiId.value = null;
    }
  }
}

function handlePoiClick(poiId: DisplayText): void {
  if (suppressNextPoiClickId === poiId) {
    suppressNextPoiClickId = null;
    return;
  }
  if (didDragMove || props.isMoving || props.isHunting) return;
  emit('select-poi', poiId);
}

function handleFocusPlayerClick(): void {
  if (didDragMove || props.isMoving || props.isHunting || !props.currentNodeId) return;
  emit('focus-player');
}

function handleBuildingHotspotClick(hotspot: ContinentAdventureBuildingHotspot): void {
  if (didDragMove || props.isMoving || props.isHunting) return;
  const poi = props.graph?.nodesById.get(hotspot.poiId);
  if (!poi) return;
  emit('building-interact', {
    poiId: poi.id,
    poiName: poi.name,
    buildingId: hotspot.id,
    buildingType: hotspot.buildingType,
    actionKind: hotspot.actionKind,
    label: hotspot.label
  });
}

function formatRoutePolyline(route: AdventurePlannedRoute): string {
  const pts = props.graph
    ? resolveCenteredRoutePixelPoints(props.graph, route)
    : route.waypoints.map((wp) => ({
        x: wp.x * CANVAS_TILE_SIZE + HALF_TILE_PX,
        y: wp.y * CANVAS_TILE_SIZE + HALF_TILE_PX
      }));
  return pts.map((pt) => `${pt.x},${pt.y}`).join(' ');
}

interface AdventurePoiPinClassMap {
  readonly 'is-primary': boolean;
  readonly 'is-route-stop': boolean;
  readonly 'is-league': boolean;
  readonly 'is-cave': boolean;
  readonly 'is-current': boolean;
  readonly 'is-undiscovered': boolean;
  readonly 'is-swarm': boolean;
}

interface AdventureHotspotClassMap {
  readonly 'is-heal': boolean;
  readonly 'is-gym_battle': boolean;
  readonly 'is-league_challenge': boolean;
  readonly 'is-shop': boolean;
  readonly 'is-underground_warp': boolean;
}

function getHotspotClass(hotspot: ContinentAdventureBuildingHotspot): AdventureHotspotClassMap {
  return {
    'is-heal': hotspot.actionKind === 'heal',
    'is-gym_battle': hotspot.actionKind === 'gym_battle',
    'is-league_challenge': hotspot.actionKind === 'league_challenge',
    'is-shop': hotspot.actionKind === 'shop',
    'is-underground_warp': hotspot.actionKind === 'underground_warp'
  };
}

interface RenderedPoiPinItem {
  readonly id: DisplayText;
  readonly displayName: string;
  readonly showServices: boolean;
  readonly hasPokecenter: boolean;
  readonly hasGym: boolean;
  readonly leftStyle: string;
  readonly topStyle: string;
  readonly isHidden: boolean;
  readonly isEnlarged: boolean;
  readonly pinClass: AdventurePoiPinClassMap;
  readonly marker: AdventurePoiMarkerInfo | null;
  readonly memoKey: string;
}

interface RenderedTerritoryFlag {
  readonly id: string;
  readonly routeId: string;
  readonly state: TerritoryFlagState;
  readonly isPlayerWinner: boolean;
  readonly label: string;
  readonly leftStyle: string;
  readonly topStyle: string;
}

const renderedTerritoryFlags = computed<readonly RenderedTerritoryFlag[]>(() => {
  const nodes = props.graph?.nodes;
  const resolveMarker = props.resolveNodeMarker;
  if (!nodes || nodes.length === 0 || !resolveMarker) return [];

  const seenRoutes = new Set<string>();
  const flags: RenderedTerritoryFlag[] = [];

  for (const node of nodes) {
    const marker = resolveMarker(node.id);
    const dom = marker?.dominance;
    if (!dom?.routeId || seenRoutes.has(dom.routeId)) continue;
    seenRoutes.add(dom.routeId);

    const flagTile = node.territoryFlagTile;
    const worldPos = TERRITORY_FLAG_WORLD_POS_BY_ROUTE[dom.routeId];
    const leftPx = flagTile
      ? flagTile.x * CANVAS_TILE_SIZE
      : worldPos
        ? worldPos.tileX * CANVAS_TILE_SIZE
        : node.pixelX + FLAG_WORLD_OFFSET_DEFAULT.dx;
    const topPx = flagTile
      ? flagTile.y * CANVAS_TILE_SIZE
      : worldPos
        ? worldPos.tileY * CANVAS_TILE_SIZE
        : node.pixelY + FLAG_WORLD_OFFSET_DEFAULT.dy;
    flags.push({
      id: `flag-${dom.routeId}`,
      routeId: dom.routeId,
      state: dom.state,
      isPlayerWinner: dom.isPlayerWinner,
      label: dom.label,
      leftStyle: `${leftPx}px`,
      topStyle: `${topPx}px`
    });
  }

  return flags;
});

const renderedPoiPins = computed<readonly RenderedPoiPinItem[]>(() => {
  const nodes = props.graph?.nodes;
  if (!nodes || nodes.length === 0) return [];
  const discovered = props.discoveredSet;
  const currentId = props.currentNodeId;
  const swarmId = props.currentSwarmNodeId;
  const parked = props.isParked;
  const enlargedId = enlargedPoiId.value;
  const resolveMarker = props.resolveNodeMarker;
  const seenGuardianRoutes = new Set<string>();
  const seenTerritoryRoutes = new Set<string>();
  const visionRadiusWorld = props.visionRadiusWorldPx;
  const playerX = props.playerPixelX;
  const playerY = props.playerPixelY;

  return nodes.map((node) => {
    const isDiscovered = discovered.has(node.id);
    const isCurrent = currentId === node.id;
    const isSwarm = swarmId === node.id;
    const rawMarker = resolveMarker ? resolveMarker(node.id) : null;
    const isInsideVision = isWorldPointInsideVision(
      node.pixelX,
      node.pixelY,
      playerX,
      playerY,
      visionRadiusWorld
    );
    let marker = rawMarker;
    if (rawMarker?.guardian) {
      if (!isInsideVision) {
        const { guardian: _hiddenGuardian, ...rest } = rawMarker;
        marker = rest.dominance || rest.classRoute ? rest : null;
      } else if (rawMarker.guardian.routeId) {
        if (seenGuardianRoutes.has(rawMarker.guardian.routeId)) {
          const { guardian: _ignoredGuardian, ...rest } = rawMarker;
          marker = rest.dominance || rest.classRoute ? rest : null;
        } else {
          seenGuardianRoutes.add(rawMarker.guardian.routeId);
        }
      }
    }
    if (marker?.dominance?.routeId) {
      if (seenTerritoryRoutes.has(marker.dominance.routeId)) {
        const { dominance: _ignoredDom, ...rest } = marker;
        marker = rest.guardian || rest.classRoute ? rest : null;
      } else {
        seenTerritoryRoutes.add(marker.dominance.routeId);
      }
    }
    const hasImportantMarker = Boolean(marker?.guardian || marker?.dominance || marker?.classRoute);
    const isZoomedOutOverview = zoom.value < 0.35;
    const isHidden =
      (parked && isCurrent && !marker?.guardian) ||
      (isZoomedOutOverview &&
        node.role === 'route_stop' &&
        !isCurrent &&
        !isSwarm &&
        !hasImportantMarker);
    const isEnlarged = enlargedId === node.id;
    const pinClass: AdventurePoiPinClassMap = {
      'is-primary': node.isPrimary && node.type !== 'pokemon_league',
      'is-route-stop': node.role === 'route_stop',
      'is-league': node.type === 'pokemon_league',
      'is-cave': node.type === 'cave_entrance',
      'is-current': isCurrent,
      'is-undiscovered': !isDiscovered,
      'is-swarm': isSwarm
    };
    const displayName = isDiscovered ? node.name : '???';
    const showServices = isDiscovered && (node.hasPokecenter || node.hasGym);
    const markerKey = marker
      ? `${marker.guardian ? `${marker.guardian.spriteUrl}:${marker.guardian.captured ? 1 : 0}:${marker.guardian.isCaught ? 1 : 0}:${marker.guardian.remainingLabel ?? ''}` : ''}|${marker.dominance ? `${marker.dominance.routeId}:${marker.dominance.state}:${marker.dominance.winner ?? ''}:${marker.dominance.isPlayerWinner ? 1 : 0}` : ''}|${marker.classRoute ?? ''}`
      : '';
    return {
      id: node.id,
      displayName,
      showServices,
      hasPokecenter: node.hasPokecenter,
      hasGym: node.hasGym,
      leftStyle: `${node.pixelX}px`,
      topStyle: `${node.pixelY}px`,
      isHidden,
      isEnlarged,
      pinClass,
      marker,
      memoKey: `${isHidden ? 1 : 0}|${isEnlarged ? 1 : 0}|${isDiscovered ? 1 : 0}|${isCurrent ? 1 : 0}|${isSwarm ? 1 : 0}|${isInsideVision ? 1 : 0}|${displayName}|${markerKey}`
    };
  });
});

function emitCameraSnapshot(): void {
  if (viewportWidth.value <= 0 || viewportHeight.value <= 0) return;
  const rect = viewportRectCache.get();
  emit('camera-change', {
    panX: hasUncommittedFollowCamera ? liveFollowPanX : panX.value,
    panY: hasUncommittedFollowCamera ? liveFollowPanY : panY.value,
    zoom: zoom.value,
    viewportLeft: rect?.left ?? 0,
    viewportTop: rect?.top ?? 0,
    viewportWidth: viewportWidth.value,
    viewportHeight: viewportHeight.value
  });
}

watch([panX, panY, zoom, viewportWidth, viewportHeight], () => {
  if (!hasUncommittedFollowCamera) {
    applyWorldOverlayTransformDom(panX.value, panY.value, zoom.value);
    updateVisionMaskCss(props.playerPixelX, props.playerPixelY, panX.value, panY.value, zoom.value);
  }
  if (!props.isMoving && !props.isHunting) {
    emitCameraSnapshot();
  }
  if (suppressNextCameraWatchComposite) {
    suppressNextCameraWatchComposite = false;
    return;
  }
  scheduleViewportComposite();
});

watch(
  [
    () => props.playerPixelX,
    () => props.playerPixelY,
    () => props.playerOpacity,
    () => props.visionRadiusWorldPx
  ],
  ([px, py, op]) => {
    if (!hasUncommittedFollowCamera) {
      applyPlayerTokenDom(px, py, op);
      updateVisionMaskCss(px, py, panX.value, panY.value, zoom.value);
    }
  }
);

watch(
  () => props.isMoving || props.isHunting,
  (active) => {
    if (active) {
      cancelScheduledPrewarm();
      return;
    }
    commitFollowCameraState();
    applyWorldOverlayTransformDom(panX.value, panY.value, zoom.value);
    applyPlayerTokenDom(props.playerPixelX, props.playerPixelY, props.playerOpacity);
    lastFollowSpriteKey = '';
    applyPlayerSpriteFrameDom(playerSpriteFrame.value);
    emitCameraSnapshot();
  }
);

watch(playerSpriteFrame, (frame) => {
  if (!hasUncommittedFollowCamera) {
    lastFollowSpriteKey = '';
    applyPlayerSpriteFrameDom(frame);
  }
});

watch(
  () => activeWorldSource.value.officialRasterImageUrl,
  (url) => {
    officialRasterLoader.loadUrl(url);
  },
  { immediate: true }
);

watch(
  [() => activeWorldSource.value.fullRenderVersion, () => activeWorldSource.value.continentMap],
  () => {
    syncFullMapIntoChunkEngine();
    ensureBootPrewarmScheduled();
  }
);

watch(
  () => activeWorldSource.value.lastDirtyRectUpdate,
  (update) => {
    if (!isViewActive || !update || !activeWorldSource.value.continentMap) return;
    invalidateLastCompositeCamera();
    chunkEngine.updateLayers(
      activeWorldSource.value.continentMap,
      buildAdventureRenderLayers(activeWorldSource.value, officialRasterLoader),
      activeWorldSource.value.rawPreviewBuffer
    );
    chunkEngine.invalidateTileBounds(update.bounds);
    scheduleViewportComposite();
  }
);

watch(
  () => activeWorldSource.value.layerRenderVersion,
  () => {
    if (!isViewActive || !activeWorldSource.value.continentMap) return;
    invalidateLastCompositeCamera();
    chunkEngine.updateLayers(
      activeWorldSource.value.continentMap,
      buildAdventureRenderLayers(activeWorldSource.value, officialRasterLoader),
      activeWorldSource.value.rawPreviewBuffer
    );
    chunkEngine.clearCache();
    scheduleViewportComposite();
  }
);

watch(
  () => Boolean(props.lowPower),
  (lowPower) => {
    chunkEngine.setLowPowerMode(lowPower);
    if (lowPower) {
      disposeQuestBeaconAnim();
    }
  },
  { immediate: true }
);

watch(
  () => Boolean(props.occluded),
  (occluded) => {
    if (occluded) {
      cancelBootPrewarm();
      cancelScheduledPrewarm();
      cancelScheduledComposite();
      cancelPendingPointerCamera();
      activeCameraTween?.kill();
      activeCameraTween = null;
      disposeQuestBeaconAnim();
      fishingAnimTimeline?.pause();
      return;
    }
    invalidateLastCompositeCamera();
    if (props.isFishing) {
      fishingAnimTimeline?.resume();
    }
    if (isViewActive && activeWorldSource.value.continentMap) {
      scheduleViewportComposite();
      if (!props.lowPower) {
        scheduleBackgroundPrewarm();
      }
    }
  }
);

function handleDocumentVisibilityChange(): void {
  if (typeof document === 'undefined') return;
  if (document.hidden) {
    cancelScheduledPrewarm();
    cancelScheduledComposite();
    return;
  }
  if (isViewActive && !props.occluded && activeWorldSource.value.continentMap) {
    scheduleViewportComposite();
    if (!props.lowPower) {
      scheduleBackgroundPrewarm();
    }
  }
}

onMounted(() => {
  isViewActive = true;
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleDocumentVisibilityChange);
  }
  measureViewportSize();
  applyWorldOverlayTransformDom(panX.value, panY.value, zoom.value);
  applyPlayerTokenDom(props.playerPixelX, props.playerPixelY, props.playerOpacity);
  lastFollowSpriteKey = '';
  applyPlayerSpriteFrameDom(playerSpriteFrame.value);
  emitCameraSnapshot();
  if (typeof globalThis.ResizeObserver === 'function' && viewportRef.value) {
    viewportResizeObserver = new globalThis.ResizeObserver((entries) => {
      const prevW = viewportWidth.value;
      const prevH = viewportHeight.value;
      const contentRect = entries?.[0]?.contentRect;
      if (contentRect && contentRect.width > 0 && contentRect.height > 0) {
        viewportRectCache.setObservedSize(contentRect.width, contentRect.height);
      } else {
        measureViewportSize();
      }
      if (
        (viewportWidth.value !== prevW || viewportHeight.value !== prevH) &&
        viewportWidth.value > 0 &&
        viewportHeight.value > 0 &&
        props.isParked &&
        !props.isMoving &&
        !props.isHunting
      ) {
        centerCameraOn(props.playerPixelX, props.playerPixelY, false, zoom.value);
      }
      emitCameraSnapshot();
      scheduleViewportComposite();
    });
    viewportResizeObserver.observe(viewportRef.value);
  }
  syncFullMapIntoChunkEngine();
  ensureBootPrewarmScheduled();
});

onActivated(() => {
  isViewActive = true;
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleDocumentVisibilityChange);
  }
  measureViewportSize();
  officialRasterLoader.loadUrl(activeWorldSource.value.officialRasterImageUrl);
  syncFullMapIntoChunkEngine();
  ensureBootPrewarmScheduled();
});

onDeactivated(() => {
  isViewActive = false;
  cancelBootPrewarm();
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleDocumentVisibilityChange);
  }
  officialRasterLoader.clear();
  cancelPoiLongPress();
  disposeQuestBeaconAnim();
  fishingAnimTimeline?.kill();
  fishingAnimTimeline = null;
  activeCameraTween?.kill();
  activeCameraTween = null;
  releaseCanvasVram();
});

onUnmounted(() => {
  isViewActive = false;
  cancelBootPrewarm();
  if (typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', handleDocumentVisibilityChange);
  }
  officialRasterLoader.clear();
  cancelPoiLongPress();
  disposeQuestBeaconAnim();
  fishingAnimTimeline?.kill();
  fishingAnimTimeline = null;
  activeCameraTween?.kill();
  activeCameraTween = null;
  viewportResizeObserver?.disconnect();
  viewportResizeObserver = null;
  releaseCanvasVram();
});

defineExpose({
  centerCameraOn,
  followWorldPoint,
  prewarmRoute,
  frameRoutePoints,
  zoomIn,
  zoomOut,
  getCurrentZoom: () => zoom.value
});
</script>

<template>
  <main
    id="map-viewport"
    ref="viewportRef"
    class="adventure-world-viewport"
    :class="{ 'is-panning': isPanning, 'is-occluded': Boolean(props.occluded) }"
    :data-low-power="props.lowPower ? 'true' : undefined"
    @wheel.prevent="handleWheel"
    @pointerdown="handlePointerDown"
    @pointermove="handlePointerMove"
    @pointerup="handlePointerUp"
    @pointercancel="handlePointerUp"
  >
    <!-- 60 FPS Chunked 32px/tile GBA World Canvas -->
    <canvas id="canvas-adventure-world" ref="canvasRef" class="adventure-tilemap-canvas" />

    <!-- Roaming Bird Flying Silhouette Overlay -->
    <img
      v-if="showRoamingSilhouette && roamingSilhouetteUrl"
      ref="roamingSilhouetteRef"
      :src="roamingSilhouetteUrl"
      width="96"
      height="96"
      alt=""
      class="adventure-roaming-bird-silhouette"
    />

    <!-- Synchronized World-Space Interactive Overlay (Shielded from global GSAP hover transforms) -->
    <div
      v-show="!props.occluded"
      id="world-container"
      ref="worldOverlayRef"
      data-gsap-custom-hover="true"
      class="adventure-world-overlay"
      :style="worldTransformStyle"
    >
      <!-- GPS Route Preview Polyline (Shown Strictly During Route Planning) -->
      <svg
        v-if="props.isPlanning && props.plannedRoutes.length > 0"
        id="preview-lines"
        class="adventure-gps-svg"
        :viewBox="`0 0 ${worldWidthPx} ${worldHeightPx}`"
        aria-hidden="true"
      >
        <template v-for="(route, idx) in props.plannedRoutes" :key="idx">
          <polyline
            v-if="idx !== props.selectedPlanIndex && route.waypoints.length >= 2"
            :points="formatRoutePolyline(route)"
            fill="none"
            stroke="rgba(148, 163, 184, 0.55)"
            stroke-width="10"
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-dasharray="16 14"
          />
        </template>
        <template v-if="props.plannedRoutes[props.selectedPlanIndex]">
          <polyline
            :points="formatRoutePolyline(props.plannedRoutes[props.selectedPlanIndex]!)"
            fill="none"
            stroke="rgba(15, 23, 42, 0.85)"
            stroke-width="18"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <polyline
            :points="formatRoutePolyline(props.plannedRoutes[props.selectedPlanIndex]!)"
            fill="none"
            :stroke="
              props.plannedRoutes[props.selectedPlanIndex]!.isFly
                ? '#38bdf8'
                : props.plannedRoutes[props.selectedPlanIndex]!.waterRatio > 0
                  ? '#60a5fa'
                  : '#facc15'
            "
            stroke-width="10"
            stroke-linecap="round"
            stroke-linejoin="round"
            :stroke-dasharray="props.plannedRoutes[props.selectedPlanIndex]!.isFly ? '22 14' : ''"
          />
        </template>
      </svg>

      <!-- Compact POI Pins -->
      <div id="nodes-container" class="adventure-poi-layer">
        <button
          v-for="pin in renderedPoiPins"
          v-show="!pin.isHidden"
          :id="`node-${pin.id}`"
          :key="pin.id"
          v-memo="[pin.memoKey, pin.leftStyle, pin.topStyle]"
          type="button"
          data-gsap-custom-hover="true"
          class="adventure-poi-pin"
          :class="[pin.pinClass, { 'is-enlarged': pin.isEnlarged }]"
          :style="{ left: pin.leftStyle, top: pin.topStyle }"
          @click.stop="handlePoiClick(pin.id)"
          @mouseenter="handlePoiMouseEnter(pin.id, $event)"
          @mouseleave="handlePoiMouseLeave(pin.id, $event)"
          @pointerdown="handlePoiPointerDown(pin.id, $event)"
          @pointerup="handlePoiPointerRelease(pin.id, $event)"
          @pointercancel="handlePoiPointerRelease(pin.id, $event)"
          @pointerleave="handlePoiPointerRelease(pin.id, $event)"
        >
          <span v-if="pin.marker" class="adventure-poi-marker-row">
            <span
              v-if="pin.marker.guardian"
              class="adventure-poi-guardian-badge"
              :class="{ 'is-captured': pin.marker.guardian.captured }"
              :title="`${pin.marker.guardian.tooltipTitle}\n${pin.marker.guardian.tooltipDesc}`"
            >
              <img
                :src="pin.marker.guardian.spriteUrl"
                alt="Guardián"
                width="48"
                height="48"
                draggable="false"
                class="adventure-poi-guardian-sprite"
                :class="{
                  'is-silhouette': !pin.marker.guardian.isCaught,
                  'is-captured': pin.marker.guardian.captured
                }"
              />
              <span class="adventure-poi-guardian-label">{{ pin.marker.guardian.label }}</span>
              <span v-if="pin.marker.guardian.remainingLabel" class="adventure-poi-guardian-timer">
                {{ pin.marker.guardian.remainingLabel }}
              </span>
            </span>

            <span
              v-if="pin.marker.classRoute"
              class="adventure-poi-class-pill"
              :class="pin.marker.classRoute === 'rocket_extorted' ? 'is-rocket' : 'is-official'"
              :title="
                pin.marker.classRoute === 'rocket_extorted'
                  ? 'Ruta extorsionada (Team Rocket)'
                  : 'Ruta Oficial (Entrenador)'
              "
            >
              <span class="emoji">{{
                pin.marker.classRoute === 'rocket_extorted' ? '🏴‍☠️' : '📍'
              }}</span>
            </span>
          </span>

          <span class="adventure-poi-pin-card" :class="pin.pinClass">
            <span>{{ pin.displayName }}</span>
            <span v-if="pin.showServices" class="adventure-poi-pin-services">
              <span v-if="pin.hasPokecenter" class="emoji" title="Centro Pokémon">🏥</span>
              <span v-if="pin.hasGym" class="emoji" title="Gimnasio">🏟️</span>
            </span>
          </span>
        </button>
      </div>

      <!-- Clickable Building Hotspots on Parked City -->
      <div class="adventure-building-layer">
        <button
          v-for="hotspot in visibleBuildingHotspots"
          :id="`building-hotspot-${hotspot.id}`"
          :key="hotspot.id"
          type="button"
          class="adventure-building-hotspot"
          :class="getHotspotClass(hotspot)"
          :style="{
            left: `${hotspot.pixelX}px`,
            top: `${hotspot.pixelY}px`,
            width: `${hotspot.pixelW}px`,
            height: `${hotspot.pixelH}px`
          }"
          :title="`Entrar a ${hotspot.label}`"
          @click.stop="handleBuildingHotspotClick(hotspot)"
        >
          <span class="adventure-building-badge">
            <span class="emoji">{{ hotspot.icon }}</span>
            <span>{{ hotspot.label }}</span>
          </span>
        </button>
      </div>

      <!-- Real Overworld Territory Flagpoles planted on each route -->
      <div
        v-if="renderedTerritoryFlags.length > 0"
        id="adventure-territory-flags-layer"
        class="adventure-territory-flags-layer"
      >
        <div
          v-for="flag in renderedTerritoryFlags"
          :id="`territory-flag-${flag.routeId}`"
          :key="flag.id"
          class="adventure-world-flag-anchor"
          :style="{ left: flag.leftStyle, top: flag.topStyle }"
        >
          <button
            type="button"
            class="adventure-world-flag-btn"
            :class="[`is-${flag.state}`, { 'is-winner': flag.isPlayerWinner }]"
            :title="`Territorio: ${flag.label}${flag.isPlayerWinner ? ' (tu facción · bonus activo)' : ''} — Click para ver detalles`"
            :aria-label="`Ver territorio de ${flag.label}`"
            @click.stop="emit('territory-flag-click', flag.routeId)"
          >
            <img
              :src="FLAG_SPRITE_BY_STATE[flag.state]"
              :alt="`Bandera ${flag.label}`"
              width="64"
              height="96"
              draggable="false"
              class="adventure-world-flag-sprite"
            />
            <span v-if="flag.isPlayerWinner" class="flag-crown">👑</span>
          </button>
        </div>
      </div>

      <!-- Dynamic Locked Route-Gate Obstacles Overlay -->
      <div
        v-if="renderedGateObstacles.length > 0"
        id="adventure-gate-obstacles-layer"
        class="adventure-gate-obstacles-layer"
      >
        <button
          v-for="obs in renderedGateObstacles"
          :id="
            obs.extraObstacleIndex !== undefined
              ? `gate-obstacle-${obs.baseEdgeId}__extra_${obs.extraObstacleIndex}`
              : `gate-obstacle-${obs.baseEdgeId}`
          "
          :key="obs.id"
          type="button"
          class="adventure-gate-obstacle-btn"
          :class="{ 'adventure-gate-obstacle-btn--indoor': obs.isInsideStructure }"
          :style="{ left: `${obs.pixelX}px`, top: `${obs.pixelY}px` }"
          :title="obs.reason"
          :aria-label="obs.reason"
          @click.stop="emit('gate-obstacle-click', obs)"
        >
          <span
            v-if="obs.skinImgStyle"
            class="adventure-gate-trainer-box"
            :style="{ height: `${obs.sizePx}px` }"
          >
            <img
              :src="obs.skinSheetUrl"
              :style="obs.skinImgStyle"
              :alt="obs.label"
              class="adventure-gate-trainer-sheet"
              width="144"
              height="192"
              decoding="async"
              draggable="false"
            />
          </span>
          <img
            v-else
            :src="obs.spriteUrl"
            :alt="obs.label"
            class="adventure-gate-obstacle-img"
            :style="{ height: `${obs.sizePx}px` }"
            :width="obs.sizePx"
            :height="obs.sizePx"
            decoding="async"
            draggable="false"
          />
        </button>
      </div>

      <!-- Zoom-Invariant World Quest Exclamation Beacons (`!`) -->
      <div
        v-if="renderedQuestBeacons.length > 0"
        id="adventure-quest-beacons-layer"
        ref="questBeaconsLayerRef"
        class="adventure-quest-beacons-layer"
      >
        <button
          v-for="item in renderedQuestBeacons"
          :id="`quest-beacon-${item.beacon.id}`"
          :key="item.beacon.id"
          type="button"
          class="adventure-quest-beacon-btn"
          :class="{
            'is-main_story': item.beacon.category === 'main_story',
            'is-side': item.beacon.category === 'side',
            'is-event': item.beacon.category === 'event'
          }"
          :style="{ left: `${item.pixelX}px`, top: `${item.pixelY}px` }"
          :title="item.beacon.title"
          :aria-label="item.beacon.title"
          @click.stop="emit('quest-beacon-click', item.beacon)"
        >
          <span class="adventure-quest-beacon-bob">
            <span
              class="adventure-quest-beacon-badge"
              :class="{
                'is-side': item.beacon.category === 'side',
                'is-event': item.beacon.category === 'event'
              }"
            >
              <span class="adventure-quest-beacon-glyph">!</span>
            </span>
          </span>
        </button>
      </div>

      <!-- Shared GSAP Fishing Rod + Line + Animated Bobber Overlay -->
      <svg
        v-if="fishingOverlayGeometry && props.graph"
        id="adventure-fishing-overlay"
        class="adventure-fishing-svg"
        :class="{ 'is-behind-player': fishingOverlayGeometry.isBehindPlayer }"
        :viewBox="`0 0 ${props.graph.widthPx} ${props.graph.heightPx}`"
        :width="props.graph.widthPx"
        :height="props.graph.heightPx"
        aria-hidden="true"
      >
        <circle
          ref="fishingRippleRef"
          :cx="fishingOverlayGeometry.bobberX"
          :cy="fishingOverlayGeometry.bobberY"
          r="5"
          class="fishing-water-ripple"
        />
        <line
          :x1="fishingOverlayGeometry.handX"
          :y1="fishingOverlayGeometry.handY"
          :x2="fishingOverlayGeometry.rodTipX"
          :y2="fishingOverlayGeometry.rodTipY"
          class="fishing-rod-shaft"
        />
        <path :d="fishingOverlayGeometry.linePath" class="fishing-line-curve" />
        <g ref="fishingBobberGroupRef">
          <circle
            :cx="fishingOverlayGeometry.bobberX"
            :cy="fishingOverlayGeometry.bobberY"
            r="4"
            class="fishing-bobber-white"
          />
          <path
            :d="`M ${fishingOverlayGeometry.bobberX - 4} ${fishingOverlayGeometry.bobberY} A 4 4 0 0 1 ${fishingOverlayGeometry.bobberX + 4} ${fishingOverlayGeometry.bobberY} Z`"
            class="fishing-bobber-red"
          />
        </g>
        <text
          v-if="props.isFishingBite"
          :x="fishingOverlayGeometry.bobberX"
          :y="fishingOverlayGeometry.bobberY - 12"
          text-anchor="middle"
          class="fishing-bite-exclaim"
        >
          ❗
        </text>
      </svg>

      <!-- Player & Companion Token -->
      <div id="player-token" ref="playerTokenRef" class="adventure-player-token">
        <div
          class="adventure-player-scaler"
          :class="{
            'is-continent-beacon': isOrbitBeaconActive
          }"
        >
          <div
            v-if="props.activeCompanion !== 'none'"
            id="companion-token"
            class="adventure-companion-token"
          >
            <img
              :src="props.companionSpriteUrl"
              alt="Companion"
              class="adventure-sprite-img is-companion"
              width="30"
              height="30"
              draggable="false"
            />
          </div>
          <button
            id="btn-focus-red-sprite"
            type="button"
            data-gsap-custom-hover="true"
            class="adventure-player-focus-btn"
            :class="{ 'is-interactive': !props.isMoving && !props.isHunting }"
            title="Centrar cámara en Red"
            aria-label="Centrar cámara en Red"
            @click.stop="handleFocusPlayerClick"
          >
            <span id="player-sprite" class="adventure-player-sprite-wrap">
              <span class="adventure-mount-layer" aria-hidden="true" />
              <span ref="playerRiderLayerRef" class="adventure-rider-layer">
                <img
                  ref="playerWalkImgRef"
                  :src="playerSkinSheetUrls.walk"
                  :alt="playerSpriteFrame.sheetKind === 'walk' ? playerSpriteAlt : ''"
                  class="adventure-spritesheet-img is-sheet-walk"
                  width="144"
                  height="192"
                  decoding="sync"
                  draggable="false"
                />
                <img
                  ref="playerBikeImgRef"
                  :src="playerSkinSheetUrls.bike"
                  :alt="playerSpriteFrame.sheetKind === 'bike' ? playerSpriteAlt : ''"
                  class="adventure-spritesheet-img is-sheet-bike"
                  width="192"
                  height="256"
                  decoding="sync"
                  draggable="false"
                />
                <img
                  ref="playerSurfImgRef"
                  :src="playerSkinSheetUrls.surf"
                  :alt="playerSurfSpriteAlt"
                  class="adventure-spritesheet-img is-sheet-surf"
                  width="256"
                  height="64"
                  decoding="sync"
                  draggable="false"
                />
              </span>
            </span>
          </button>
        </div>
      </div>
    </div>

    <!-- Off-Screen Red Pointer Indicator -->
    <div
      v-if="offscreenPointer.visible"
      v-show="!props.occluded"
      class="adventure-offscreen-pointer-anchor"
      :style="offscreenPointerAnchorStyle"
    >
      <button
        id="btn-offscreen-player-pointer"
        v-gsap-hover="'button'"
        type="button"
        class="adventure-offscreen-pointer-btn"
        title="Volver a la ubicación de Red"
        aria-label="Volver a la ubicación de Red"
        @click.stop="handleFocusPlayerClick"
      >
        <svg
          class="adventure-offscreen-pointer-svg"
          :style="offscreenPointerSvgStyle"
          viewBox="0 0 28 28"
          width="28"
          height="28"
          aria-hidden="true"
        >
          <polygon points="26,14 4,4 9,14 4,24" />
        </svg>
      </button>
    </div>

    <!-- Atmospheric Overlays -->
    <div
      v-show="!props.occluded"
      id="day-night-overlay"
      class="adventure-day-night-layer"
      :style="{ backgroundColor: props.dayNightOverlayColor }"
    />
    <div
      v-show="!props.occluded"
      id="weather-overlay"
      class="adventure-weather-layer"
      :class="{
        'is-fog-active': props.isFogActive && !props.visionRadiusWorldPx
      }"
    />
    <div
      v-if="props.visionRadiusWorldPx && props.visionRadiusWorldPx > 0"
      v-show="!props.occluded"
      id="vision-mask-overlay"
      class="adventure-vision-mask"
      aria-hidden="true"
    />

    <!-- Zoom Controls -->
    <div v-show="!props.occluded" class="adventure-viewport-zoom-controls">
      <button
        id="btn-adventure-zoom-in"
        v-gsap-hover="'button'"
        type="button"
        class="adventure-zoom-btn"
        title="Acercar mapa"
        @click="zoomIn"
      >
        +
      </button>
      <button
        id="btn-adventure-zoom-out"
        v-gsap-hover="'button'"
        type="button"
        class="adventure-zoom-btn"
        title="Alejar mapa"
        @click="zoomOut"
      >
        −
      </button>
    </div>

    <!-- Generation Loading Overlay -->
    <div
      v-if="activeWorldSource.isGenerating || !activeWorldSource.continentMap"
      class="adventure-viewport-loading"
    >
      <span class="adventure-loading-label">
        <PVIcon name="map" :size="16" />
        <span>{{ activeWorldSource.generationStatusMessage || 'Cargando mapa...' }}</span>
      </span>
      <span v-if="activeWorldSource.generationProgress > 0"
        >{{ activeWorldSource.generationProgress }}%</span
      >
    </div>
  </main>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

$offscreen-pointer-shadow:
  0 0 0 2px color-mix(in sRGB, var(--red) 55%, transparent),
  var(--shadow-2xl);
$continent-beacon-shadow:
  0 0 0 2px color-mix(in sRGB, var(--black) 85%, transparent),
  0 0 12px color-mix(in sRGB, var(--red) 65%, transparent),
  var(--shadow-2xl);

.adventure-world-viewport {
  position: relative;
  background-color: var(--darker);
  flex: 1 1 0;
  inline-size: 100%;
  min-block-size: 0;
  block-size: 100%;
  overflow: clip;
  touch-action: none;
  cursor: grab;

  &.is-panning {
    cursor: grabbing;
  }
}

.adventure-tilemap-canvas {
  position: absolute;
  display: block;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  pointer-events: none;
  image-rendering: pixelated;
}

.adventure-world-overlay {
  position: absolute;
  inset-block-start: 0;
  inset-inline-start: 0;
  transform-origin: 0 0;
  pointer-events: none;
  backface-visibility: hidden;
  will-change: transform;
}

.adventure-gps-svg {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  overflow: visible;
  pointer-events: none;
}

.adventure-poi-layer {
  position: absolute;
  z-index: calc(var(--z-map-floor) + 2);
  inset: 0;
  pointer-events: none;
}

.adventure-poi-pin {
  position: absolute;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  padding: 0;
  border: none;
  background: transparent;
  transform: translate3d(-50%, -195%, 0) Scale(var(--poi-label-zoom-scale, 1));
  transform-origin: center bottom;
  pointer-events: auto;
  cursor: pointer;

  &:focus-visible {
    z-index: calc(var(--z-base) + 25);
    outline: 2px solid var(--amber-300);
    outline-offset: 2px;
  }

  &.is-route-stop {
    transform: translate3d(-50%, -165%, 0) Scale(calc(var(--poi-label-zoom-scale, 1) * 0.9));
  }

  &.is-enlarged,
  &:hover {
    z-index: calc(var(--z-base) + 25);
  }

  &.is-enlarged .adventure-poi-pin-card,
  &:hover .adventure-poi-pin-card,
  &:focus-visible .adventure-poi-pin-card {
    filter: Brightness(1.14);
    border-color: var(--amber-300);
  }
}

.adventure-poi-pin-card {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  padding: $spacing-2xs $spacing-xs;
  border: 2px solid var(--slate-900);
  border-radius: $radius-full;
  background-color: var(--slate-800);
  color: var(--white);
  font-size: var(--font-12);
  font-weight: $font-weight-extrabold;
  transform-origin: center bottom;
  letter-spacing: 0.02em;
  white-space: nowrap;
  box-shadow: var(--shadow-card);

  &.is-primary {
    background-color: var(--blue-500);
    border-color: var(--blue-300);
  }

  &.is-route-stop {
    padding: 2px $spacing-xs;
    background-color: color-mix(in sRGB, var(--slate-900) 88%, transparent);
    font-size: var(--font-10);
    border-color: var(--emerald-400);
  }

  &.is-league {
    background-color: var(--amber-dark);
    border-color: var(--amber-400);
  }

  &.is-cave {
    background-color: var(--purple-600);
    border-color: var(--purple-400);
  }

  &.is-current {
    border-color: var(--amber-300);
    box-shadow: var(--shadow-2xl);
  }

  &.is-undiscovered {
    background-color: var(--slate-800);
    color: var(--gray);
    border-color: var(--slate-600);
  }

  &.is-swarm {
    border-color: var(--red-light);
  }
}

.adventure-poi-pin-services {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  font-size: var(--font-11);
}

.adventure-poi-marker-row {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-2xs;
  margin-bottom: $spacing-2xs;
  pointer-events: none;
}

.adventure-poi-guardian-badge {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: 4px 12px 4px 6px;
  border: 3px solid var(--yellow);
  border-radius: $radius-full;
  background-color: color-mix(in sRGB, $slate-900 96%, transparent);
  color: var(--yellow);
  box-shadow: var(--shadow-card);
  white-space: nowrap;
  pointer-events: auto;

  &.is-captured {
    color: $gray;
    border-color: $gray;
    box-shadow: none;
  }
}

.adventure-poi-guardian-sprite {
  width: 48px;
  height: 48px;
  object-fit: contain;
  image-rendering: pixelated;

  &.is-silhouette {
    filter: Brightness(0) Invert(0.08) Drop-Shadow(0 0 3px Rgb(251 191 36 / 85%));
  }

  &.is-captured {
    filter: Grayscale(1) Opacity(0.65);
  }
}

.adventure-poi-guardian-label {
  font-size: $font-size-16;
  font-weight: $font-weight-extrabold;
  line-height: 1.2;
  letter-spacing: 0.04em;
}

.adventure-poi-guardian-timer {
  font-size: $font-size-12;
  font-weight: $font-weight-bold;
  line-height: 1.2;
  opacity: 0.9;
  font-variant-numeric: tabular-nums;
}

.adventure-territory-flags-layer {
  position: absolute;
  z-index: calc(var(--z-map-floor) + 1);
  inset: 0;
  pointer-events: none;
}

.adventure-world-flag-anchor {
  position: absolute;
  transform: Translate(-50%, -100%);
  transform-origin: bottom center;
  pointer-events: none;
}

.adventure-world-flag-btn {
  position: relative;
  display: inline-flex;
  justify-content: center;
  align-items: flex-end;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  transform: none;
  cursor: pointer;
  pointer-events: auto;
  filter: Drop-Shadow(0 3px 4px Rgb(0 0 0 / 55%));

  &:hover,
  &:active {
    transform: none;
    filter: Brightness(1.15) Drop-Shadow(0 0 8px Rgb(250 204 21 / 80%));
  }

  &:focus-visible {
    transform: none;
    outline: 2px solid var(--yellow);
    outline-offset: 2px;
    filter: Brightness(1.15) Drop-Shadow(0 0 8px Rgb(250 204 21 / 80%));
  }
}

.adventure-world-flag-sprite {
  display: block;
  width: 64px;
  height: 96px;
  image-rendering: pixelated;
  pointer-events: none;
}

.flag-crown {
  position: absolute;
  font-size: $font-size-14;
  line-height: 1.2;
  transform: Translatex(-50%);
  inset-block-start: -12px;
  inset-inline-start: 50%;
  pointer-events: none;
}

.adventure-poi-class-pill {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  padding: 2px 5px;
  border: 1px solid color-mix(in sRGB, var(--white) 35%, transparent);
  border-radius: $radius-full;
  background-color: color-mix(in sRGB, $slate-900 94%, transparent);
  font-size: $font-size-11;
  line-height: 1.2;
  box-shadow: var(--shadow-card);

  &.is-rocket {
    border-color: var(--red);
  }

  &.is-official {
    border-color: var(--blue);
  }
}

.adventure-building-layer {
  position: absolute;
  z-index: calc(var(--z-map-floor) + 6);
  inset: 0;
  pointer-events: none;
}

.adventure-building-hotspot {
  position: absolute;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  align-items: center;
  padding: 0;
  border: 2px solid var(--amber-400);
  border-radius: $radius-md;
  background-color: color-mix(in sRGB, var(--amber-400) 16%, transparent);
  pointer-events: auto;
  cursor: pointer;
  box-shadow: var(--shadow-card);

  &:hover .adventure-building-badge,
  &:focus-visible .adventure-building-badge {
    filter: Brightness(1.15);
    border-color: var(--amber-300);
  }

  &:focus-visible {
    outline: 3px solid var(--white);
    outline-offset: 2px;
  }

  &.is-heal {
    background-color: color-mix(in sRGB, var(--pokecenter-pink) 20%, transparent);
    border-color: var(--pokecenter-pink);
  }

  &.is-gym_battle,
  &.is-league_challenge {
    background-color: color-mix(in sRGB, var(--amber-300) 20%, transparent);
    border-color: var(--amber-300);
  }

  &.is-shop {
    background-color: color-mix(in sRGB, var(--sky) 20%, transparent);
    border-color: var(--sky);
  }

  &.is-underground_warp {
    background-color: color-mix(in sRGB, var(--purple-600) 22%, transparent);
    border-color: var(--purple-400);
  }
}

.adventure-building-badge {
  display: inline-flex;
  align-items: center;
  gap: $spacing-2xs;
  padding: 2px $spacing-xs;
  border: 1px solid var(--slate-900);
  border-radius: $radius-full;
  background-color: var(--slate-900);
  color: var(--white);
  font-size: var(--font-10);
  font-weight: $font-weight-extrabold;
  white-space: nowrap;
  margin-block-start: -1.35rem;
  box-shadow: var(--shadow-card);
}

.adventure-viewport-loading {
  position: absolute;
  z-index: var(--z-low);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: $spacing-xs;
  background-color: color-mix(in sRGB, var(--darker) 82%, transparent);
  color: var(--white);
  font-weight: $font-weight-bold;
  inset: 0;
  backdrop-filter: Blur(4px);
}

.adventure-viewport-zoom-controls {
  position: absolute;
  z-index: var(--z-map-ui);
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  inset-block-start: $spacing-sm;
  inset-inline-start: $spacing-sm;
}

.adventure-zoom-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  border: 2px solid color-mix(in sRGB, var(--slate-400) 45%, transparent);
  border-radius: $radius-lg;
  background-color: color-mix(in sRGB, var(--slate-900) 86%, transparent);
  color: var(--white);
  font-size: var(--font-16);
  font-weight: $font-weight-black;
  inline-size: 2.25rem;
  block-size: 2.25rem;
  cursor: pointer;
}

.adventure-player-token {
  position: absolute;
  z-index: var(--z-map-ui);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  transform: translate3d(-50%, -65%, 0);
  pointer-events: none;
  will-change: transform;
}

.adventure-player-focus-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  padding: 0;
  border: none;
  border-radius: $radius-full;
  background: transparent;
  inline-size: 48px;
  block-size: 48px;
  pointer-events: none;
  cursor: default;

  &:focus-visible {
    outline: 3px solid var(--gold);
    outline-offset: 2px;
  }

  &.is-interactive {
    pointer-events: auto;
    cursor: pointer;
  }
}

.adventure-player-sprite-wrap {
  position: relative;
  display: inline-flex;
  justify-content: center;
  align-items: flex-end;
  inline-size: 48px;
  block-size: 48px;
}

.adventure-mount-layer {
  position: absolute;
  z-index: calc(var(--z-base) + 1);
  transform: translate3d(-50%, 0, 0);
  inset-block-end: 0;
  inset-inline-start: 50%;
  pointer-events: none;
}

.adventure-rider-layer {
  position: absolute;
  z-index: calc(var(--z-base) + 2);
  transform: translate3d(-50%, var(--adventure-rider-offset-y, 0), 0)
    Scale(var(--adventure-sprite-mode-scale, 1));
  transform-origin: center bottom;
  inset-block-end: 0;
  inset-inline-start: 50%;
  inline-size: var(--adventure-sprite-cell-w, 48px);
  block-size: var(--adventure-sprite-cell-h, 48px);
  overflow: hidden;
  will-change: transform;
}

.adventure-spritesheet-img {
  position: absolute;
  display: block;
  visibility: hidden;
  max-inline-size: none;
  max-block-size: none;
  inset-block-start: 0;
  inset-inline-start: 0;
  image-rendering: pixelated;
  user-select: none;
  -webkit-user-drag: none;
  will-change: transform;

  &.is-sheet-walk {
    inline-size: 144px;
    block-size: 192px;
  }

  &.is-sheet-bike {
    inline-size: 192px;
    block-size: 256px;
  }

  &.is-sheet-surf {
    inline-size: 256px;
    block-size: 64px;
  }
}

.adventure-offscreen-pointer-anchor {
  position: absolute;
  z-index: var(--z-map-ui);
  transform: translate3d(-50%, -50%, 0);
  pointer-events: none;
}

.adventure-offscreen-pointer-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  padding: 0;
  border: 4px solid var(--gold);
  border-radius: $radius-full;
  background-color: color-mix(in sRGB, var(--darker) 88%, transparent);
  inline-size: var(--offscreen-pointer-size, clamp(4.5rem, 13vmin, 8rem));
  block-size: var(--offscreen-pointer-size, clamp(4.5rem, 13vmin, 8rem));
  pointer-events: auto;
  cursor: pointer;
  box-shadow: $offscreen-pointer-shadow;

  &:focus-visible {
    outline: 3px solid var(--white);
    outline-offset: 2px;
  }
}

.adventure-offscreen-pointer-svg {
  display: block;
  inline-size: 62%;
  block-size: 62%;
  fill: var(--red);
  stroke: var(--gold);
  stroke-width: 2.2;
  stroke-linejoin: round;
  filter: Drop-Shadow(0 3px 6px color-mix(in sRGB, var(--darker) 85%, transparent));
}

.adventure-player-scaler {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  border-radius: $radius-full;
  transform: Scale(var(--adventure-player-scale, 1));
  transform-origin: center 65%;

  &.is-continent-beacon {
    padding: $spacing-2xs;
    border: 3px solid var(--red);
    border-radius: $radius-full;
    background-color: var(--black);
    inline-size: 72px;
    block-size: 72px;
    aspect-ratio: 1 / 1;
    box-shadow: $continent-beacon-shadow;
  }
}

.adventure-companion-token {
  position: absolute;
  inset-inline-start: -24px;
  inset-block-end: 2px;
  pointer-events: none;
}

.adventure-loading-label {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
}

.adventure-sprite-img {
  display: block;
  transform: Scale(var(--adventure-sprite-mode-scale, 1));
  transform-origin: center bottom;
  inline-size: auto;
  block-size: 44px;
  aspect-ratio: 1 / 1;
  object-fit: contain;
  image-rendering: pixelated;
  user-select: none;
  -webkit-user-drag: none;

  &.is-companion {
    transform: none;
    block-size: 30px;
  }
}

.adventure-day-night-layer {
  position: absolute;
  z-index: var(--z-map-overlay);
  inset: 0;
  pointer-events: none;
}

.adventure-weather-layer {
  position: absolute;
  z-index: var(--z-map-weather);
  opacity: 0;
  inset: 0;
  pointer-events: none;

  &.is-fog-active {
    background-color: color-mix(in sRGB, var(--purple-600) 24%, transparent);
    opacity: 1;
  }
}

.adventure-vision-mask {
  position: absolute;
  z-index: var(--z-map-weather);
  background: radial-gradient(
    circle var(--vision-radius-px, 448px) at var(--vision-x, 50%) var(--vision-y, 50%),
    transparent 0%,
    transparent calc(100% - 22px),
    var(--vision-rim-glow, Rgb(255 255 255 / 22%)) calc(100% - 4px),
    var(--vision-rim-color, Rgb(255 255 255 / 34%)) 100%,
    Rgb(8 12 24 / 68%) calc(100% + 14px),
    Rgb(8 12 24 / 72%) 100%
  );
  inset: 0;
  pointer-events: none;
}

.adventure-fishing-svg {
  position: absolute;
  z-index: calc(var(--z-map-ui) + 1);
  inset: 0;
  overflow: visible;
  pointer-events: none;

  &.is-behind-player {
    z-index: calc(var(--z-map-ui) - 1);
  }
}

.fishing-rod-shaft {
  stroke: var(--amber-600, #d97706);
  stroke-width: 2.5;
  stroke-linecap: round;
}

.fishing-line-curve {
  opacity: 0.9;
  fill: none;
  stroke: var(--white);
  stroke-width: 1.25;
  stroke-dasharray: 2 1;
}

.fishing-bobber-white {
  fill: var(--white);
  stroke: var(--slate-950);
  stroke-width: 1;
}

.fishing-bobber-red {
  fill: var(--red-500, #ef4444);
}

.fishing-water-ripple {
  fill: none;
  stroke: var(--cyan-300, #67e8f9);
  stroke-width: 1.5;
}

.fishing-bite-exclaim {
  font-size: var(--font-16);
}

.adventure-gate-obstacles-layer {
  position: absolute;
  z-index: calc(var(--z-map-floor) - 4);
  inset: 0;
  pointer-events: none;
}

.adventure-gate-obstacle-btn {
  position: absolute;
  display: inline-flex;
  justify-content: center;
  align-items: center;
  padding: 0;
  border: none;
  background: transparent;
  transform: Translate(-50%, -50%);
  cursor: pointer;
  pointer-events: auto;

  &:hover .adventure-gate-obstacle-img,
  &:focus-visible .adventure-gate-obstacle-img {
    filter: Brightness(1.15) Drop-Shadow(0 2px 6px Rgb(250 204 21 / 65%));
  }

  &:focus-visible {
    outline: 2px solid var(--yellow);
    outline-offset: 2px;
  }

  &--indoor {
    width: 54px;
    height: 54px;
    border: 2px solid Rgb(186 230 253 / 95%);
    border-radius: $radius-full;
    background: Radial-Gradient(circle at 35% 30%, Rgb(56 189 248 / 90%), Rgb(29 78 216 / 92%));
    box-shadow: var(--shadow-card);
    overflow: hidden;
  }
}

.adventure-gate-obstacle-img {
  display: block;
  width: auto;
  height: 32px;
  object-fit: contain;
  image-rendering: pixelated;
  filter: Drop-Shadow(0 2px 3px Rgb(0 0 0 / 55%));
  pointer-events: none;
}

.adventure-gate-trainer-box {
  position: relative;
  display: block;
  width: 32px;
  height: 48px;
  overflow: hidden;
  filter: Drop-Shadow(0 2px 3px Rgb(0 0 0 / 55%));
  pointer-events: none;
}

.adventure-gate-trainer-sheet {
  position: absolute;
  max-width: none;
  max-height: none;
  inset-block-start: 0;
  inset-inline-start: 0;
  image-rendering: pixelated;
  pointer-events: none;
}

.adventure-quest-beacons-layer {
  position: absolute;
  z-index: calc(var(--z-map-ui) + 2);
  inset: 0;
  pointer-events: none;
}

.adventure-quest-beacon-btn {
  position: absolute;
  display: flex;
  justify-content: center;
  align-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  background: transparent;
  transform: Translate(-50%, -100%) Scale(var(--quest-beacon-inv-scale, 1));
  transform-origin: center bottom;
  cursor: pointer;
  pointer-events: auto;

  &:hover .adventure-quest-beacon-badge,
  &:focus-visible .adventure-quest-beacon-badge {
    filter: Brightness(1.16) Drop-Shadow(0 0 8px Rgb(250 204 21 / 75%));
  }

  &:focus-visible {
    outline: 2px solid var(--white);
    outline-offset: 2px;
  }
}

.adventure-quest-beacon-bob {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 34px;
  height: 34px;
  pointer-events: none;
}

.adventure-quest-beacon-badge {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 30px;
  height: 30px;
  border: 3px solid var(--slate-900, $slate-900);
  border-radius: $radius-full;
  background: Radial-Gradient(
    circle at 35% 30%,
    var(--yellow-light, $yellow-light) 0%,
    var(--amber-400, $amber-400) 65%,
    var(--amber-dark, $amber-dark) 100%
  );
  box-shadow: $shadow-card;
  pointer-events: none;

  &.is-side {
    background: Radial-Gradient(
      circle at 35% 30%,
      var(--white, $white) 0%,
      var(--sky, $sky) 65%,
      var(--sky-dark, $sky-dark) 100%
    );
  }

  &.is-event {
    background: Radial-Gradient(
      circle at 35% 30%,
      var(--white, $white) 0%,
      var(--green-light, $green-light) 65%,
      var(--emerald, $emerald) 100%
    );
  }
}

.adventure-roaming-bird-silhouette {
  position: absolute;
  top: 28%;
  left: 0;
  z-index: calc(var(--z-base) + 25);
  width: 96px;
  height: 96px;
  opacity: 0.55;
  pointer-events: none;
  filter: Brightness(0);
  will-change: transform;
}

.adventure-quest-beacon-glyph {
  color: var(--slate-900, $slate-900);
  font-size: $font-size-20;
  font-weight: $font-weight-black;
  line-height: 1;
  pointer-events: none;
}

.adventure-world-viewport.is-occluded {
  pointer-events: none;
  contain: layout paint;
}

.adventure-world-viewport[data-low-power='true'] {
  .adventure-viewport-loading {
    backdrop-filter: none;
  }

  .adventure-poi-guardian-sprite,
  .adventure-world-flag-btn,
  .adventure-gate-obstacle-img,
  .adventure-gate-trainer-box,
  .adventure-quest-beacon-badge,
  .adventure-offscreen-pointer-svg {
    filter: none;
  }

  .adventure-world-overlay,
  .adventure-player-token,
  .adventure-rider-layer,
  .adventure-spritesheet-img {
    will-change: auto;
  }
}
</style>
