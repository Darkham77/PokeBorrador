<script setup lang="ts">
/**
 * src/views/adventure/CroquisKantoEmbed.vue
 *
 * Mounts `KantoAdventureView.vue` hydrated from the baked Official Kanto RegionPackage
 * and ground WebP artifacts under `public/assets/world/kanto/` with `productionMode`
 * enabled so sandbox chrome (red header, map selector, Equipo cheats, floating bug button)
 * is hidden from players and exposed inside the global DEBUG panel instead.
 */

import { gsap } from 'gsap';
import { computed, onBeforeMount, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';

import DungeonGauntletModal from '@/components/adventure/DungeonGauntletModal.vue';
import KantoMmoHudOverlay from '@/components/adventure/KantoMmoHudOverlay.vue';
import KantoQuestLogHud from '@/components/adventure/KantoQuestLogHud.vue';
import KantoVisionWeatherOverlay from '@/components/adventure/KantoVisionWeatherOverlay.vue';
import QuestBeaconPopover from '@/components/adventure/QuestBeaconPopover.vue';
import { useCroquisProductionAdapter } from '@/composables/adventure/useCroquisProductionAdapter';
import { useOfficialKantoWorld } from '@/composables/adventure/useOfficialKantoWorld';
import { resolveCroquisNodeToMapRouteId } from '@/data/world/adventureNodeMap';
import { KANTO_QUESTS } from '@/data/world/kantoQuests';
import type { MapRouteId } from '@/data/world/map-assets';
import { STATIC_OVERWORLD_ENCOUNTERS } from '@/data/world/staticEncounters';
import { requireWeatherSeasonId } from '@/data/world/weather-tables';
import { setTravelSpeedOverrides } from '@/logic/adventure/continentAdventureGraph';
import {
  activeStaticEncounterId,
  clearCroquisDebugBridge,
  kantoBattleContext,
  kantoBattleSurface,
  kantoCancelTravelSignal,
  kantoStopHuntSignal,
  kantoTuning,
  registerCroquisDebugBridge
} from '@/logic/adventure/croquisDebugBridge';
import { resolveKantoNodeMarker } from '@/logic/adventure/kantoMapMarkers';
import {
  QUEST_IDS_BY_STATIC_ENCOUNTER_ID,
  resolveQuestGuidance
} from '@/logic/adventure/kantoQuestEngine';
import { emitKantoQuestToast } from '@/logic/adventure/kantoQuestEvents';
import { shouldTriggerTransitEncounter } from '@/logic/adventure/transitEncounterEngine';
import { computeVisionRadius } from '@/logic/adventure/visionRadiusEngine';
import { VISION_RADIUS_TWEEN_DURATION_SEC } from '@/logic/constants/animations';
import { MOBILE_SCREEN_BREAKPOINT_PX } from '@/logic/constants/gameplay';
import { isMapVisibleInWorld } from '@/logic/encounters/encounterHelpers';
import { devolveForLevel } from '@/logic/evolution/evolutionLogic';
import { getTerritoryEligibleMapIds } from '@/logic/map/territoryEligibility';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { pokemonDataProvider } from '@/logic/providers/pokemonDataProvider';
import { maybeAutoOpenDailyLoginModal } from '@/logic/quests/dailyLoginAutoPrompt';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { getServerInstant } from '@/logic/utils/timeUtils';
import { getWeatherAnimSeed } from '@/logic/weather/weatherMath';
import { toRegisteredWeatherId } from '@/logic/weather/weatherRegistry';
import { getRouteWeather } from '@/logic/weather/weatherUtils';
import { useAuthStore } from '@/stores/auth';
import { useBattleStore } from '@/stores/battle/battle';
import { useBreedingStore } from '@/stores/breeding';
import { useGameStore } from '@/stores/game';
import { useGauntletStore } from '@/stores/gauntlet';
import { resolveCenterAnchoredDragPct, useHudLayoutStore } from '@/stores/hudLayout';
import { useLoadingStore } from '@/stores/loading';
import { useMapStore } from '@/stores/map';
import { useModalStore } from '@/stores/modals';
import { useQuestsStore } from '@/stores/quests';
import { useRoamingBirdStore } from '@/stores/roamingBird';
import { useUIStore } from '@/stores/ui';
import { useWarStore } from '@/stores/war';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { DayPhase } from '@/types/system/time';
import { EMPTY_KANTO_PROGRESS } from '@/types/world/adventure';
import type { TransitNodeStepEvent } from '@/types/world/continentAdventureTypes';
import type { AdventureQuestBeacon } from '@/types/world/poiMarkerTypes';
import KantoAdventureView from '@/views/adventure/KantoAdventureView.vue';
import KantoMmoViewModal from '@/views/adventure/KantoMmoViewModal.vue';

const officialKantoWorld = useOfficialKantoWorld();
const battleStore = useBattleStore();
const breedingStore = useBreedingStore();
const gameStore = useGameStore();
const gauntletStore = useGauntletStore();
const hudLayout = useHudLayoutStore();
const mapStore = useMapStore();
const modalStore = useModalStore();
const uiStore = useUIStore();
const warStore = useWarStore();
const authStore = useAuthStore();
const questsStore = useQuestsStore();
const roamingBirdStore = useRoamingBirdStore();
const adapter = useCroquisProductionAdapter();

void roamingBirdStore.refreshActiveRoamingBird(true);

const embedRootRef = useTemplateRef<HTMLElement>('embedRootRef');
const isLocationHudPositioned = computed<boolean>(
  () =>
    !uiStore.useLegacyHud &&
    hudLayout.widgets.location_hud.xPct !== null &&
    hudLayout.widgets.location_hud.yPct !== null
);
const locationHudWidgetStyle = computed(() =>
  uiStore.useLegacyHud ? null : hudLayout.getWidgetStyle('location_hud')
);
const isLocationHudHiddenByLayout = computed<boolean>(
  () => !uiStore.useLegacyHud && !hudLayout.widgets.location_hud.visible
);

const isLocationHudSnappedCenter = ref<boolean>(false);

let activeLocationHudDrag: {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
} | null = null;

function handleLocationHudPointerDown(e: PointerEvent): void {
  if (uiStore.useLegacyHud || !hudLayout.isEditMode) return;
  const rootEl = embedRootRef.value;
  const rawTarget = e.currentTarget ?? e.target;
  const target =
    rawTarget instanceof Element
      ? (rawTarget.closest<HTMLElement>('.adventure-location-hud') ??
        (rawTarget instanceof HTMLElement ? rawTarget : null))
      : null;
  if (!rootEl || !target) return;
  e.preventDefault();
  e.stopPropagation();

  const targetRect = target.getBoundingClientRect();
  activeLocationHudDrag = {
    offsetX: e.clientX - targetRect.left,
    offsetY: e.clientY - targetRect.top,
    width: targetRect.width,
    height: targetRect.height
  };
  try {
    target.setPointerCapture(e.pointerId);
  } catch {
    // Synthetic test events may lack active pointer capture state
  }
  globalThis.addEventListener('pointermove', handleLocationHudPointerMove, { passive: false });
  globalThis.addEventListener('pointerup', handleLocationHudPointerUp);
  globalThis.addEventListener('pointercancel', handleLocationHudPointerUp);
}

function handleLocationHudPointerMove(e: PointerEvent): void {
  if (!activeLocationHudDrag || !embedRootRef.value) return;
  const rootRect = embedRootRef.value.getBoundingClientRect();
  if (rootRect.width <= 0 || rootRect.height <= 0) return;
  e.preventDefault();

  const xLeft = e.clientX - rootRect.left - activeLocationHudDrag.offsetX;
  const yTop = e.clientY - rootRect.top - activeLocationHudDrag.offsetY;
  const { xPct, yPct, snappedCenterX } = resolveCenterAnchoredDragPct({
    xLeft,
    yTop,
    width: activeLocationHudDrag.width,
    height: activeLocationHudDrag.height,
    rootWidth: rootRect.width,
    rootHeight: rootRect.height
  });
  isLocationHudSnappedCenter.value = snappedCenterX;
  hudLayout.setWidgetPosition('location_hud', xPct, yPct);
}

function handleLocationHudPointerUp(): void {
  activeLocationHudDrag = null;
  isLocationHudSnappedCenter.value = false;
  globalThis.removeEventListener('pointermove', handleLocationHudPointerMove);
  globalThis.removeEventListener('pointerup', handleLocationHudPointerUp);
  globalThis.removeEventListener('pointercancel', handleLocationHudPointerUp);
}

const guardianNowMs = ref<number>(getServerInstant().epochMilliseconds);
let guardianCountdownTween: gsap.core.Tween | null = null;

const VISION_RIM_BY_DAY_PHASE = {
  morning: { glow: 'rgb(255 210 120 / 22%)', color: 'rgb(255 210 120 / 38%)' },
  day: { glow: 'rgb(255 255 255 / 20%)', color: 'rgb(255 255 255 / 32%)' },
  dusk: { glow: 'rgb(255 165 95 / 24%)', color: 'rgb(255 165 95 / 40%)' },
  night: { glow: 'rgb(130 185 255 / 22%)', color: 'rgb(130 185 255 / 38%)' }
} as const;

const activeTransitRouteId = ref<MapRouteId | null>(null);
const isCurrentMapCave = ref<boolean>(false);

const currentWeatherSeason = computed(() => requireWeatherSeasonId(mapStore.currentSeason.id));
const effectiveWeatherRouteId = computed(() => activeTransitRouteId.value ?? mapStore.currentMap);
const currentRegisteredWeather = computed(() => {
  if (mapStore.globalWeather) {
    return toRegisteredWeatherId(mapStore.currentWeather) ?? 'clear';
  }
  const routeId = effectiveWeatherRouteId.value;
  if (!routeId) {
    return toRegisteredWeatherId(mapStore.currentWeather) ?? 'clear';
  }
  return (
    toRegisteredWeatherId(
      getRouteWeather(
        routeId,
        currentWeatherSeason.value,
        mapStore.currentEpochHour,
        mapStore.currentCycle
      )
    ) ?? 'clear'
  );
});
const currentWeatherAnimSeed = computed(() =>
  getWeatherAnimSeed(effectiveWeatherRouteId.value ?? mapStore.currentMap)
);

const targetVisionRadiusWorldPx = computed<number>(
  () =>
    computeVisionRadius({
      dayPhase: mapStore.currentCycle,
      season: currentWeatherSeason.value,
      weather: currentRegisteredWeather.value,
      isCave: isCurrentMapCave.value
    }).worldRadiusPx
);

const visionRadiusWorldPx = ref<number>(targetVisionRadiusWorldPx.value);
const visionRadiusProxy = { value: targetVisionRadiusWorldPx.value };
let visionRadiusTween: gsap.core.Tween | null = null;

watch(targetVisionRadiusWorldPx, (nextRadius) => {
  visionRadiusTween?.kill();
  visionRadiusTween = gsap.to(visionRadiusProxy, {
    value: nextRadius,
    duration: VISION_RADIUS_TWEEN_DURATION_SEC,
    ease: 'power2.out',
    onUpdate: () => {
      visionRadiusWorldPx.value = Math.round(visionRadiusProxy.value);
    }
  });
});

function applyVisionRimCss(phase: DayPhase): void {
  const rootEl = embedRootRef.value;
  if (!rootEl) return;
  const rim = VISION_RIM_BY_DAY_PHASE[phase];
  // [PureVue-Ignore]: High-frequency CSS custom properties synced with the camera loop.
  rootEl.style.setProperty('--vision-rim-glow', rim.glow);
  rootEl.style.setProperty('--vision-rim-color', rim.color);
}

watch(
  () => mapStore.currentCycle,
  (phase) => {
    applyVisionRimCss(phase);
  },
  { immediate: true }
);

watch(
  () => mapStore.currentMap,
  () => {
    activeTransitRouteId.value = null;
  }
);

function handleVisionMaskUpdate(
  screenX: number,
  screenY: number,
  screenRadiusPx: number,
  isCave: boolean
): void {
  if (isCurrentMapCave.value !== isCave) {
    isCurrentMapCave.value = isCave;
  }
  const rootEl = embedRootRef.value;
  if (!rootEl) return;
  // [PureVue-Ignore]: High-frequency CSS custom properties synced with the camera loop.
  rootEl.style.setProperty('--vision-x', `${screenX}px`);
  rootEl.style.setProperty('--vision-y', `${screenY}px`);
  rootEl.style.setProperty('--vision-radius-px', `${screenRadiusPx}px`);
  applyVisionRimCss(mapStore.currentCycle);
}

const GUARDIAN_COUNTDOWN_TICK_SEC = 1;
const DEFAULT_HUNT_GRASS_PCT = 20;
const DEFAULT_HUNT_SURF_PCT = 20;
const DEFAULT_FISHING_PCT = 10;

const OCCLUDE_ENTER_DELAY_SEC = 0.24;
const isHostedViewModalOpen = ref<boolean>(false);
const isMapOccluded = ref<boolean>(false);
let occludeEnterTween: gsap.core.Tween | null = null;

const rawMapOccluded = computed<boolean>(
  () => uiStore.isFastMode || battleStore.isBattleActive || isHostedViewModalOpen.value
);

watch(
  rawMapOccluded,
  (shouldOcclude) => {
    occludeEnterTween?.kill();
    occludeEnterTween = null;
    if (!shouldOcclude) {
      isMapOccluded.value = false;
      return;
    }
    if (isMapOccluded.value) return;
    occludeEnterTween = gsap.delayedCall(OCCLUDE_ENTER_DELAY_SEC, () => {
      occludeEnterTween = null;
      if (rawMapOccluded.value) {
        isMapOccluded.value = true;
        if (!isPrewarmReady.value) {
          handlePrewarmReady();
        }
      }
    });
  },
  { immediate: true }
);

const isHardwareLowPower = computed<boolean>(() => {
  if (uiStore.lowPowerMode === 'enabled') return true;
  if (uiStore.lowPowerMode === 'disabled') return false;
  return uiStore.windowWidth < MOBILE_SCREEN_BREAKPOINT_PX;
});

function tickGuardianCountdown(): void {
  guardianCountdownTween?.kill();
  if (isMapOccluded.value) {
    guardianCountdownTween = null;
    return;
  }
  guardianNowMs.value = getServerInstant().epochMilliseconds;
  guardianCountdownTween = gsap.delayedCall(GUARDIAN_COUNTDOWN_TICK_SEC, tickGuardianCountdown);
}

watch(isMapOccluded, (occluded) => {
  if (occluded) {
    guardianCountdownTween?.kill();
    guardianCountdownTween = null;
    activeQuestPopoverBeacon.value = null;
    return;
  }
  tickGuardianCountdown();
});

const isGauntletBattleInFlight = ref(false);
const lastGauntletWinner = ref<'player' | 'enemy' | 'tie' | null>(null);
const lastStaticEncounterWinner = ref<'player' | 'enemy' | 'tie' | null>(null);
const lastStaticEncounterCaptured = ref(false);

const resolveKantoMarker = computed(() => {
  const allMaps = pokemonDataProvider.getMaps();
  const allMapIds = allMaps.filter(isMapVisibleInWorld).map((m) => m.id);
  const territoryEligibleMapIdSet = new Set(getTerritoryEligibleMapIds(allMaps));
  const dailyGuardianCaptures = gameStore.dailyGuardianCaptures;
  const activeGuardian = warStore.activeGuardian;
  const claimedGuardianSpawnIds = warStore.claimedGuardianSpawnIds;
  const mapWinners = warStore.mapDominance;
  const playerFaction = gameStore.state.faction;
  const playerClass = gameStore.state.playerClass;
  const classData = gameStore.state.classData;
  const seenPokedex = gameStore.state.seenPokedex ?? [];
  const caughtPokedex = gameStore.state.pokedex ?? [];
  const nowMs = guardianNowMs.value;

  const validMapIdSet = new Set(allMapIds);
  const capturedSet = new Set(dailyGuardianCaptures);
  const claimedSpawnSet = new Set(claimedGuardianSpawnIds);
  const seenSet = new Set(seenPokedex);
  const caughtSet = new Set(caughtPokedex);

  return (nodeId: string) =>
    resolveKantoNodeMarker(nodeId, {
      allMapIds,
      validMapIdSet,
      territoryEligibleMapIdSet,
      capturedSet,
      claimedSpawnSet,
      activeGuardian,
      seenSet,
      caughtSet,
      mapWinners,
      playerFaction,
      playerClass,
      classData,
      nowMs
    });
});

let hasPrefetchedHostedViews = false;
function handlePrefetchHostedViews(): void {
  if (hasPrefetchedHostedViews) return;
  hasPrefetchedHostedViews = true;
  void import('@/views/pokemon/PokedexView.vue');
  void import('@/views/game/GymsView.vue');
}

function handleTerritoryFlagClick(routeId: string): void {
  const validRouteId = resolveCroquisNodeToMapRouteId(routeId) ?? routeId;
  modalStore.open('RouteTerritory', { routeId: validRouteId });
}

async function handleStartGauntletFloor(): Promise<void> {
  const def = gauntletStore.activeDefinition;
  const floor = gauntletStore.currentFloor;
  if (!def || !floor || battleStore.isBattleActive) return;
  if (!adapter.hasHealthyTeam.value) {
    uiStore.notify('Necesitás al menos 1 Pokémon sano para enfrentar este piso.', '🏥');
    return;
  }

  const enemyTeam: Pokemon[] = [];
  for (const spec of floor.team) {
    const resolvedSpecies = devolveForLevel(spec.speciesId, spec.level);
    const mon = makePokemon(resolvedSpecies, spec.level);
    if (mon) enemyTeam.push(mon);
  }
  const lead = enemyTeam[0];
  if (!lead) return;

  gauntletStore.closeModal();
  kantoBattleContext.value = null;
  kantoBattleSurface.value = 'grass';
  isGauntletBattleInFlight.value = true;
  lastGauntletWinner.value = null;

  const sharedBattleOptions = {
    isGauntlet: true,
    gauntletId: def.id,
    gauntletFloorIndex: gauntletStore.runState.currentFloorIndex,
    cannotEscape: true,
    wasSearching: false,
    enemyTeam,
    locationId: def.battleLocationId
  };

  if (floor.kind === 'wild_boss') {
    await battleStore.startBattle(lead, {
      ...sharedBattleOptions,
      isTrainer: false,
      uncatchable: Boolean(floor.uncatchable)
    });
    return;
  }

  await battleStore.startBattle(lead, {
    ...sharedBattleOptions,
    isTrainer: true,
    trainerName: floor.trainerName,
    trainerSprite: floor.spriteId,
    trainerQuote: floor.quote
  });
}

let transitEncounterCooldownRolls = 0;

function handleTransitNodeEntered(event: TransitNodeStepEvent): void {
  const enteredRouteId = resolveCroquisNodeToMapRouteId(event.nodeId);
  if (enteredRouteId) {
    activeTransitRouteId.value = enteredRouteId;
  }
  if (battleStore.isBattleActive || !adapter.hasHealthyTeam.value) return;
  if (transitEncounterCooldownRolls > 0) {
    transitEncounterCooldownRolls -= 1;
    return;
  }
  const effectiveBike =
    adapter.inventory.value.Bicicleta && adapter.preferredLandMount.value === 'bike';
  const mode = event.isFly
    ? 'fly'
    : event.terrain === 'water'
      ? 'surf'
      : effectiveBike
        ? 'bike'
        : 'walk';

  const shouldFight = shouldTriggerTransitEncounter({
    mode,
    isSettlementNode: event.isSettlement,
    hasWildHabitat: event.hasWildHabitat,
    repelActive: (gameStore.state.repelSecs ?? 0) > 0,
    incenseActive: (gameStore.state.incenseSecs ?? 0) > 0,
    weather: mapStore.currentWeather,
    baseChanceOverride: kantoTuning.transitEncounterPct / 100
  });
  if (!shouldFight) return;

  const routeId = resolveCroquisNodeToMapRouteId(event.nodeId);
  if (!routeId) return;

  // Anti-frustration shield: skip the very next encounter roll after a transit battle triggers.
  transitEncounterCooldownRolls = 1;
  kantoBattleContext.value = 'transit';
  const surface = event.terrain === 'water' ? 'water' : 'grass';
  kantoBattleSurface.value = surface;
  void mapStore.navigate(routeId, { surface });
}
const activeQuestPopoverBeacon = ref<AdventureQuestBeacon | null>(null);

const activeQuestBeacons = computed<readonly AdventureQuestBeacon[]>(() => {
  const inv = gameStore.state.inventory;
  const progress = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
  return resolveQuestGuidance({
    progress,
    badgeCount: gameStore.state.badges ?? 0,
    pokedexCount: (gameStore.state.pokedex ?? []).length,
    money: gameStore.state.money ?? 0,
    defeatedGyms: gameStore.state.defeatedGyms ?? [],
    hasChampionTitle: Boolean(gameStore.state.hasChampionTitle),
    drinkCounts: {
      freshwater: inv?.freshwater ?? 0,
      sodapop: inv?.sodapop ?? 0,
      lemonade: inv?.lemonade ?? 0
    }
  }).mapBeacons;
});

function handleQuestBeaconNavigate(beacon: AdventureQuestBeacon): void {
  activeQuestPopoverBeacon.value = null;
  kantoViewRef.value?.planTravelToQuestBeacon(beacon);
}

const kantoViewRef = ref<{
  openDebugModal: () => void;
  openInventoryModal: () => void;
  openRadarModal: () => void;
  toggleOverviewMap: () => void;
  isParked: boolean;
  stopHuntImmediate: () => void;
  stopHuntAndReturn: () => void;
  abortActiveTravel: () => void;
  cancelActiveTravelAndReturn: () => void;
  teleportToNode: (nodeId: string) => void;
  planTravel: (nodeId: string) => void;
  planTravelToQuestBeacon: (beacon: AdventureQuestBeacon) => void;
} | null>(null);

function recoverFromWhiteoutIfNeeded(): void {
  const recoveryNodeId = adapter.handleWhiteoutIfNeeded();
  if (recoveryNodeId) {
    kantoViewRef.value?.stopHuntImmediate();
    kantoViewRef.value?.teleportToNode(recoveryNodeId);
  }
}

watch(
  () => Boolean(battleStore.isBattleActive && battleStore.state?.isGauntlet),
  (inGauntletBattle) => {
    if (inGauntletBattle) {
      isGauntletBattleInFlight.value = true;
    }
  },
  { immediate: true }
);

watch(
  () => battleStore.state?.winnerResult,
  (winner) => {
    if (isGauntletBattleInFlight.value && winner) {
      lastGauntletWinner.value = winner;
    }
    if (activeStaticEncounterId.value && winner) {
      lastStaticEncounterWinner.value = winner;
    }
  }
);

watch(
  () => Boolean(kantoViewRef.value?.isParked),
  (parked) => {
    if (parked) {
      activeTransitRouteId.value = null;
    }
  }
);

watch(
  () => Boolean(battleStore.state?.enemy?.caught),
  (caught) => {
    if (activeStaticEncounterId.value && caught) {
      lastStaticEncounterCaptured.value = true;
    }
  }
);

watch(
  () => battleStore.isBattleActive,
  (isActive, wasActive) => {
    if (wasActive && !isActive) {
      if (isGauntletBattleInFlight.value) {
        const didWin = lastGauntletWinner.value === 'player' && adapter.hasHealthyTeam.value;
        isGauntletBattleInFlight.value = false;
        lastGauntletWinner.value = null;
        if (didWin) {
          gauntletStore.markFloorWon();
          return;
        }
        gauntletStore.markRunExited('defeated');
      }
      if (activeStaticEncounterId.value) {
        const encounterId = activeStaticEncounterId.value;
        const didClear =
          (lastStaticEncounterWinner.value === 'player' || lastStaticEncounterCaptured.value) &&
          adapter.hasHealthyTeam.value;
        activeStaticEncounterId.value = null;
        lastStaticEncounterWinner.value = null;
        lastStaticEncounterCaptured.value = false;
        if (didClear) {
          const cur = gameStore.state.kantoProgress ?? EMPTY_KANTO_PROGRESS;
          const nextCleared = [...new Set([...(cur.clearedStaticEncounters ?? []), encounterId])];
          const linkedQuestIds = QUEST_IDS_BY_STATIC_ENCOUNTER_ID[encounterId];
          const nextCompletedQuests = [...new Set([...cur.completedQuests, ...linkedQuestIds])];
          const nextActiveQuests = cur.activeQuests.filter((id) => !linkedQuestIds.includes(id));
          const rewardFlags = linkedQuestIds.flatMap(
            (qid) => KANTO_QUESTS[qid].reward.storyFlags ?? []
          );
          const nextStoryFlags = [...new Set([...cur.storyFlags, ...rewardFlags])];
          gameStore.state.kantoProgress = {
            ...cur,
            storyFlags: nextStoryFlags,
            completedQuests: nextCompletedQuests,
            activeQuests: nextActiveQuests,
            clearedStaticEncounters: nextCleared
          };
          gameStore.scheduleSave();
          const firstQuestId = linkedQuestIds[0];
          if (firstQuestId) {
            const quest = KANTO_QUESTS[firstQuestId];
            emitKantoQuestToast(
              'quest_completed',
              `¡Misión completada: ${quest.title}!`,
              quest.giverLabel,
              firstQuestId
            );
          }
          const def = STATIC_OVERWORLD_ENCOUNTERS[encounterId];
          uiStore.notify(
            `¡Despertaste y superaste a ${def.name}! El camino quedó despejado.`,
            '🎵'
          );
        }
      }
      if (!adapter.hasHealthyTeam.value) {
        recoverFromWhiteoutIfNeeded();
      }
    }
  }
);

watch(
  () => adapter.hasHealthyTeam.value,
  (isHealthy) => {
    if (!isHealthy && !battleStore.isBattleActive) {
      recoverFromWhiteoutIfNeeded();
    }
  }
);

watch(kantoStopHuntSignal, () => {
  kantoViewRef.value?.stopHuntAndReturn();
});

watch(kantoCancelTravelSignal, () => {
  kantoViewRef.value?.cancelActiveTravelAndReturn();
});

watch(
  () =>
    [
      kantoTuning.walkSpeedPx,
      kantoTuning.bikeSpeedPx,
      kantoTuning.surfSpeedPx,
      kantoTuning.flySpeedPx,
      kantoTuning.poiHuntGrassPct,
      kantoTuning.poiHuntSurfPct,
      kantoTuning.poiFishingPct
    ] as const,
  ([walk, bike, surf, fly, huntGrass, huntSurf, fishingPct]) => {
    setTravelSpeedOverrides({ walk, bike, surf, fly });
    const dbg = (globalThis as typeof globalThis & { __VITE_DEBUG__?: Record<string, unknown> })
      .__VITE_DEBUG__;
    if (dbg) {
      dbg.huntGrassChancePct = huntGrass === DEFAULT_HUNT_GRASS_PCT ? null : huntGrass;
      dbg.huntSurfChancePct = huntSurf === DEFAULT_HUNT_SURF_PCT ? null : huntSurf;
      dbg.fishingChancePct = fishingPct === DEFAULT_FISHING_PCT ? null : fishingPct;
    }
  },
  { immediate: true }
);

const loadingStore = useLoadingStore();
const WORLD_PREWARM_FAILSAFE_MS = 8000;
const isContinentReady = ref(false);
const isPrewarmReady = ref(false);
let hasCheckedDailyLoginThisMount = false;

function trySealMapBoot(): void {
  if (isContinentReady.value && isPrewarmReady.value) {
    loadingStore.sealBoot();
  }
}

function handlePrewarmReady(): void {
  isPrewarmReady.value = true;
  loadingStore.finish('world-canvas-prewarm');
  trySealMapBoot();
}

watch(
  () =>
    officialKantoWorld.worldRuntime.value.worldSource.isGenerating ||
    !officialKantoWorld.worldRuntime.value.worldSource.continentMap,
  (generating) => {
    if (generating) {
      isContinentReady.value = false;
      loadingStore.start(
        'world-continent',
        'Preparando continente...',
        officialKantoWorld.worldRuntime.value.worldSource.generationStatusMessage ||
          'Cargando mapa oficial de Kanto',
        true,
        '🗺️',
        { timeoutMs: WORLD_PREWARM_FAILSAFE_MS }
      );
    } else {
      isContinentReady.value = true;
      loadingStore.finish('world-continent');
      trySealMapBoot();
    }
  },
  { immediate: true }
);

watch(
  () =>
    (loadingStore.isBootComplete || loadingStore.isGateOpen) &&
    questsStore.isLoaded &&
    Boolean(authStore.currentUserId) &&
    gameStore.state.starterChosen,
  (ready) => {
    if (!ready || hasCheckedDailyLoginThisMount) return;
    hasCheckedDailyLoginThisMount = true;
    maybeAutoOpenDailyLoginModal({
      userId: authStore.currentUserId,
      isLoaded: questsStore.isLoaded,
      canClaimDailyStamp: questsStore.canClaimDailyStamp,
      todayKey: questsStore.todayKey,
      openModal: () => modalStore.open('DailyLogin')
    });
  },
  { immediate: true }
);

onBeforeMount(() => {
  if (
    typeof document !== 'undefined' &&
    !document.getElementById('preload-kanto-official-raster')
  ) {
    const preloadLink = document.createElement('link');
    preloadLink.id = 'preload-kanto-official-raster';
    preloadLink.rel = 'preload';
    preloadLink.as = 'image';
    preloadLink.href = getAssetUrl(ASSET_TYPES.WORLD_KANTO, 'kanto_official_ground');
    preloadLink.setAttribute('fetchpriority', 'high');
    document.head.appendChild(preloadLink);
  }
  void officialKantoWorld.ensureLoaded();
});

onMounted(() => {
  registerCroquisDebugBridge({
    openDebug: () => kantoViewRef.value?.openDebugModal(),
    openInventory: () => kantoViewRef.value?.openInventoryModal()
  });
  if (!isPrewarmReady.value) {
    loadingStore.start(
      'world-canvas-prewarm',
      'Optimizando mapa...',
      'Preparando texturas y zoom',
      true,
      '🗺️',
      { timeoutMs: WORLD_PREWARM_FAILSAFE_MS }
    );
  }
  if (!warStore.isLoaded) {
    void warStore.loadWarData();
  }
  if (!questsStore.isLoaded) {
    void questsStore.loadQuestsData();
  }
  tickGuardianCountdown();
});

onUnmounted(() => {
  handleLocationHudPointerUp();
  occludeEnterTween?.kill();
  occludeEnterTween = null;
  loadingStore.finish('world-continent');
  loadingStore.finish('world-canvas-prewarm');
  clearCroquisDebugBridge();
  if (guardianCountdownTween) {
    guardianCountdownTween.kill();
    guardianCountdownTween = null;
  }
  visionRadiusTween?.kill();
  visionRadiusTween = null;
});
</script>

<template>
  <div
    ref="embedRootRef"
    class="croquis-kanto-embed"
    :class="{ 'is-fullscreen-hud': !uiStore.useLegacyHud }"
    :data-low-power="isHardwareLowPower ? 'true' : undefined"
  >
    <KantoAdventureView
      ref="kantoViewRef"
      :adapter="adapter"
      :world-runtime="officialKantoWorld.worldRuntime.value"
      :production-mode="true"
      :paused="battleStore.isBattleActive || modalStore.isOpen('Fishing')"
      :occluded="isMapOccluded"
      :low-power="isHardwareLowPower"
      :day-phase="mapStore.currentCycle"
      :quest-beacons="activeQuestBeacons"
      :resolve-node-marker="resolveKantoMarker"
      :vision-radius-world-px="visionRadiusWorldPx"
      :on-vision-mask-update="handleVisionMaskUpdate"
      :dock-style="locationHudWidgetStyle"
      :dock-is-edit-mode="!uiStore.useLegacyHud && hudLayout.isEditMode"
      :dock-is-positioned="isLocationHudPositioned"
      :dock-is-hidden-by-layout="isLocationHudHiddenByLayout"
      :active-roaming-bird="
        roamingBirdStore.activeBird
          ? {
              speciesId: roamingBirdStore.activeBird.speciesId,
              routeId: roamingBirdStore.activeBird.routeId
            }
          : null
      "
      :current-route-id="mapStore.currentMap"
      @dock-pointer-down="handleLocationHudPointerDown"
      @dock-reset-position="hudLayout.resetWidgetPosition('location_hud')"
      @transit-node-entered="handleTransitNodeEntered"
      @territory-flag-click="handleTerritoryFlagClick"
      @quest-beacon-click="(beacon) => (activeQuestPopoverBeacon = beacon)"
      @steps-walked="breedingStore.addWalkingSteps"
      @prewarm-ready="handlePrewarmReady"
    />
    <KantoVisionWeatherOverlay
      :weather="currentRegisteredWeather"
      :cycle="mapStore.currentCycle"
      :season="currentWeatherSeason"
      :is-low-power="isHardwareLowPower"
      :is-occluded="isMapOccluded"
      :is-cave="isCurrentMapCave"
      :anim-seed="currentWeatherAnimSeed"
    />
    <QuestBeaconPopover
      v-show="!isMapOccluded"
      :beacon="activeQuestPopoverBeacon"
      @close="activeQuestPopoverBeacon = null"
      @navigate="handleQuestBeaconNavigate"
    />
    <KantoMmoHudOverlay
      v-if="!uiStore.useLegacyHud"
      :is-map-overview-parked="Boolean(kantoViewRef?.isParked)"
      :occluded="isMapOccluded"
      :low-power="isHardwareLowPower"
      @toggle-overview-map="kantoViewRef?.toggleOverviewMap()"
      @open-radar="kantoViewRef?.openRadarModal()"
      @prefetch-views="handlePrefetchHostedViews"
      @view-modal-change="(open) => (isHostedViewModalOpen = open)"
    >
      <template #view-modal="{ viewId, close }">
        <KantoMmoViewModal :view-id="viewId" @close="close" />
      </template>
    </KantoMmoHudOverlay>
    <KantoQuestLogHud v-else v-show="!isMapOccluded" />
    <DungeonGauntletModal @start-floor="handleStartGauntletFloor" />
    <div
      v-if="isLocationHudSnappedCenter && !uiStore.useLegacyHud && hudLayout.isEditMode"
      class="hud-center-snap-guide"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped lang="scss">
.croquis-kanto-embed {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: clamp(560px, 78dvh, 840px);
  border-radius: $radius-xl;

  /* Creates a containing block so Croquis's position:fixed HUD stays neatly inside the map frame */
  transform: Translatez(0);
  overflow: clip;
  contain: layout paint;

  &.is-fullscreen-hud {
    position: fixed;
    z-index: calc(var(--z-base) + 1);
    width: 100%;
    height: 100dvh;
    border-radius: 0;
    inset: 0;

    :deep(.adventure-viewport-zoom-controls) {
      inset: auto 12px 84px auto;
    }

    @media (width <= 640px) {
      :deep(.adventure-viewport-zoom-controls) {
        right: 118px;
        bottom: 12px;
        flex-direction: row;
        gap: $spacing-sm-alt;
      }

      :deep(.adventure-location-hud:not(.is-hud-positioned)) {
        gap: $spacing-sm-alt;
        width: calc(100% - 16px);
        max-width: calc(100% - 16px);
        padding: 8px 10px;
        transform: none;
        margin-inline: auto;
      }

      :deep(.adventure-location-hud:not(.is-hud-positioned) .adventure-hud-identity) {
        width: 100%;
      }

      :deep(.adventure-location-hud:not(.is-hud-positioned) .adventure-hud-actions) {
        display: flex;
        flex-wrap: nowrap;
        gap: $spacing-sm-alt;
        width: 100%;
        overflow-x: auto;
        padding-bottom: 2px;
        scrollbar-width: none;
      }

      :deep(.adventure-location-hud:not(.is-hud-positioned) .adventure-hud-actions > button) {
        flex: 0 0 auto;
        white-space: nowrap;
      }
    }
  }

  .hud-center-snap-guide {
    position: absolute;
    z-index: calc(var(--z-critical) + 1);
    background: var(--amber-400);
    opacity: 0.75;
    inset-block: 0;
    inset-inline-start: 50%;
    inline-size: 2px;
    translate: -50% 0;
    pointer-events: none;
  }
}
</style>
