<script setup lang="ts">
import { gsap } from 'gsap';
import { storeToRefs } from 'pinia';
import { computed, watch, onMounted, onUnmounted, provide, ref, nextTick } from 'vue';

import { useBattleAnimations } from '@/composables/battle/useBattleAnimations';
import { useBattleArenaCoordinator } from '@/composables/battle/useBattleArenaCoordinator';
import { useBattleAtmosphere } from '@/composables/battle/useBattleAtmosphere';
import { useBattleBackground } from '@/composables/battle/useBattleBackground';
import { useBattleCombatants } from '@/composables/battle/useBattleCombatants';
import { useBattleHud } from '@/composables/battle/useBattleHud';
import { useBattleMinigames } from '@/composables/battle/useBattleMinigames';
// Composables
import { useBattleShadows } from '@/composables/battle/useBattleShadows';
import { useBattleTrainerVisuals } from '@/composables/battle/useBattleTrainerVisuals';
import { useCombatCamera } from '@/composables/battle/useCombatCamera';
import { useGsapTransition } from '@/composables/ui/useGsapTransition';
import { isMapRouteId } from '@/data/world/map-assets';
import { requireWeatherSeasonId } from '@/data/world/weather-tables';
import { kantoBattleSurface } from '@/logic/adventure/croquisDebugBridge';
import { getActiveMinigame } from '@/logic/battle/battleMinigames';
import { getCombatantPosition, WORLD_CONSTANTS } from '@/logic/combat/spatialCoordinator';
import { GSAP_FAST_DURATION_SEC, ARENA_INITIAL_LOAD_DELAY_SEC } from '@/logic/constants/animations';
import { MAX_PRNG_SEED_RANGE } from '@/logic/constants/visuals';
import { getWeatherAnimSeed } from '@/logic/weather/weatherMath.ts';
import { useAudioStore } from '@/stores/audio';
import { useBattleStore } from '@/stores/battle/battle';
import { useMapStore } from '@/stores/map';
import { useUIStore } from '@/stores/ui';
import type { BattleSide } from '@/types/battle/battle';

import { createBattleAnimationsBridge } from './helpers/battleAnimationsBridge.ts';

const {
  beforeEnter: beforeFadeOverlayEnter,
  enter: onFadeOverlayEnter,
  leave: onFadeOverlayLeave
} = useGsapTransition({ type: 'fade', duration: 0.3 });

import AtmosphereLayer from '@/components/common/AtmosphereLayer.vue';

import BattleArenaEnemyCombatant from './BattleArenaEnemyCombatant.vue';
import BattleArenaHud from './BattleArenaHud.vue';
import BattleArenaPlayerCombatant from './BattleArenaPlayerCombatant.vue';
import BattleCombatantStatusOverlay from './BattleCombatantStatusOverlay.vue';
import BattleEnvironment from './BattleEnvironment.vue';
import BattleReplayControls from './BattleReplayControls.vue';
import BattleSpectatorOverlay from './BattleSpectatorOverlay.vue';
import BattleTrainerEntities from './BattleTrainerEntities.vue';
import BattleTrainerSpeechBubble from './BattleTrainerSpeechBubble.vue';
import CameraZoomControls from './CameraZoomControls.vue';
import CombatGrass from './CombatGrass.vue';
import { playTrainerAnimation } from './helpers/trainerEntranceAnims.ts';
import PvPTurnTimerClock from './PvPTurnTimerClock.vue';
import VirtualEntity from './VirtualEntity.vue';
// Componentes
import VirtualSpace from './VirtualSpace.vue';
import WaterBattlePlatforms from './WaterBattlePlatforms.vue';

const {
  BASE_ENTITY_SIZE_PLAYER,
  BASE_STANDING_TRAINER_SIZE_PLAYER,
  BASE_ENTITY_SIZE_ENEMY,
  OBJECT_SCALE
} = WORLD_CONSTANTS;

const battleStore = useBattleStore();
const { isSearching } = storeToRefs(battleStore);
const mapStore = useMapStore();
const uiStore = useUIStore();
const audioStore = useAudioStore();
const currentWeatherSeason = computed(() => requireWeatherSeasonId(mapStore.currentSeason.id));
const atmosphereSeed = computed(() => {
  const locId = battleStore.state?.locationId;
  if (locId && isMapRouteId(locId)) {
    return getWeatherAnimSeed(locId);
  }
  return getWeatherAnimSeed(mapStore.currentMap);
});

// Force High Fidelity in Battle
provide('forceHighFidelity', true);
provide(
  'isModalFastMode',
  computed(() => false)
);
provide(
  'isModalPerformanceMode',
  computed(() => false)
);

const arenaRef = ref<HTMLElement | null>(null);
const trainerEntitiesRef = ref<{ getTrainerElement: () => HTMLElement | null } | null>(null);
const { cameraStyles, worldStyles, showGuides, minZoom } = useCombatCamera(arenaRef);

const showRivalAlert = ref(false);
const rivalFlickerRef = ref<HTMLElement | null>(null);
const rivalExclamationRef = ref<HTMLElement | null>(null);

const battle = computed(() => battleStore.state);
const enemy = computed(() => battle.value?.enemy);
const player = computed(() => battle.value?.player);
const p1Pos = computed(() => getCombatantPosition('player'));
const p2Pos = computed(() => getCombatantPosition('enemy'));

// Unique encounter seed: regenerated at the start of each battle so that
// bushes (CombatGrass) are visually distinct across encounters.
const grassSeed = ref(Math.floor(Math.random() * MAX_PRNG_SEED_RANGE));
watch(
  () => battle.value?.enemy?.uid,
  (newUid, oldUid) => {
    if (newUid && newUid !== oldUid) {
      grassSeed.value = Math.floor(Math.random() * MAX_PRNG_SEED_RANGE);
    }
  }
);

const { playerBackSpriteUrl, trainerDialogText } = useBattleTrainerVisuals(battle);

// Inicializar Composables
const {
  currentPlayerShadowKey,
  currentEnemyShadowKey,
  enemyGroundY,
  playerGroundY,
  syncEnemyShadow,
  syncPlayerShadow,
  preloadCombatCoords
} = useBattleShadows();

const animations = useBattleAnimations(battleStore, enemy);
const localAnimations = createBattleAnimationsBridge(animations);
battleStore.animations = localAnimations;
const {
  isInitialLoad,
  isFaintInProgress,
  faintedPokemonSnapshot,
  playerAnimState,
  enemyAnimState,
  catchSparkles,
  isIntroInProgress,
  initListeners,
  cleanupListeners,
  trainerAnimState,
  isTrainerVisible,
  isGlobalFadeActive,
  isWildEntryAnimation,
  wildRevealActive,
  isEmerging,
  upcomingIsEmerging,
  isCaptureSequenceActive,
  resetAll,
  getPokemonAnimState,
  getPokemonBallId,
  getPokemonCaptureActive,
  getPokemonIsShaking,
  getPokemonIsBlinking,
  getPokemonIsHealing,
  silhouetteOpacity,
  isCriticalCaptureActive
} = animations;

initListeners();

// Reactive z-index for front bush via VirtualEntity :z-index prop.
// Behind pokemon (+1) when emerging or in encounter intro phase; in front (+3) otherwise.
const frontBushZIndex = computed(() => {
  return bushIsBehind.value ? 'calc(var(--z-map-spawns) + 1)' : 'calc(var(--z-map-spawns) + 3)';
});

const {
  handleMinigameCancel,
  handleFishingSuccess,
  handleFishingFail,
  handleArchaeologySuccess,
  handleArchaeologyFail
} = useBattleMinigames(battleStore, mapStore, uiStore, enemy, resetAll);

const { playerCombatants, enemyCombatants } = useBattleCombatants(battleStore, player, enemy);

const {
  isEnemyHudSuppressed,
  isPlayerHudSuppressed,
  shouldScrambleEnemyData,
  activeEnemyData,
  activePlayerData,
  activeEnemyIsSilhouette,
  bushIsBehind,
  enemyIsJumping,
  isInstantBush,
  enemyIsFloating,
  isEnemyTechnicalHidden,
  isPlayerTechnicalHidden,
  shouldShowEncounterLayers
} = useBattleHud(animations, battleStore, enemy);

const { computedWeather, effectiveCycle, isAtmosphereLayerVisible, arenaAtmosphereStyles } =
  useBattleAtmosphere(battle);

// Unified Style Orchestration to prevent reactivity breaks in templates
const arenaContentStyles = computed(() => {
  return {
    ...cameraStyles.value,
    ...arenaAtmosphereStyles.value
  };
});

// Synchronization Watchers
// Watcher to synchronize shadows (Player and Enemy)
watch(
  [enemy, p2Pos, () => enemyAnimState.value],
  ([data, pos, anim]) => {
    // Pokémon is visible if the slot is occupied
    const visible = !!data;
    syncEnemyShadow(visible, data || null, pos, anim);
  },
  { immediate: true, deep: true }
);

watch(
  [player, p1Pos, () => playerAnimState.value],
  ([p, pos, anim]) => {
    syncPlayerShadow(p || null, pos, anim);
  },
  { immediate: true, deep: true }
);

useBattleArenaCoordinator({
  battleStore,
  battle,
  enemy,
  resetAll,
  handleFishingSuccess,
  handleFishingFail,
  handleArchaeologySuccess,
  handleArchaeologyFail,
  handleMinigameCancel
});

watch(
  isIntroInProgress,
  (val) => {
    battleStore.isIntroAnimating = val;
    if (globalThis.__VITE_DEBUG__?.isScriptedReplayMode) {
      globalThis.__VITE_DEBUG__.certifiedReplayIntroDiagnostics = {
        isIntroInProgress: val,
        isWildEntryAnimation: isWildEntryAnimation.value,
        wildRevealActive: wildRevealActive.value,
        isEmerging: isEmerging.value,
        upcomingIsEmerging: upcomingIsEmerging.value,
        trainerAnimState: trainerAnimState.value,
        isCaptureSequenceActive: isCaptureSequenceActive.value
      };
    }
  },
  { immediate: true }
);

const triggerPreloadCoords = (): Promise<void> =>
  preloadCombatCoords(
    battle.value?.player || null,
    battle.value?.enemy || null,
    p1Pos.value,
    p2Pos.value,
    battle.value?.playerTeam || [],
    battle.value?.enemyTeam || []
  );

onMounted(async () => {
  await triggerPreloadCoords();
  const tl = gsap.timeline();
  tl.to({}, { duration: ARENA_INITIAL_LOAD_DELAY_SEC });
  tl.add(() => {
    isInitialLoad.value = false;
  });
});

onUnmounted(() => {
  if (battleStore.animations === localAnimations) {
    battleStore.animations = undefined;
  }
  cleanupListeners();
});

// GSAP: Animación de Entrenador
watch(
  trainerAnimState,
  async (newState) => {
    if (!newState) return;
    await nextTick();
    const el = trainerEntitiesRef.value?.getTrainerElement();
    if (!el || !(el instanceof HTMLElement)) return;
    const isRocket = Boolean(
      battle.value?.trainerArchetype === 'rocket' ||
      battle.value?.trainerSprite?.includes('rocket') ||
      battle.value?.trainerSprite?.includes('grunt') ||
      battle.value?.trainerName?.toLowerCase().includes('rocket') ||
      battle.value?.trainerName?.toLowerCase().includes('grunt')
    );
    playTrainerAnimation(
      newState,
      el,
      { isRival: !!battle.value?.isRival, isRocket },
      showRivalAlert,
      rivalFlickerRef,
      rivalExclamationRef,
      audioStore
    );
  },
  { immediate: true }
);

const showStandingTrainers = computed(() => {
  return (
    battleStore.isBattleActive &&
    battleStore.currentFsmState !== 'FIRST_INTRO' &&
    battleStore.currentFsmState !== 'INITIALIZING' &&
    battleStore.currentFsmState !== 'SEARCH_PHASE'
  );
});

watch(showStandingTrainers, (show) => {
  if (show) {
    isTrainerVisible.value = false;
    trainerAnimState.value = null;
  }
});

watch(
  () => battleStore.currentSubState,
  async (sub) => {
    if (sub === 'PRELOAD_FINAL_COORDS') await triggerPreloadCoords();
  }
);

// Force camera update when battle activates to avoid "black screen" glitch
watch(
  () => battleStore.isBattleActive,
  (active) => {
    if (active) {
      const tl = gsap.timeline();
      tl.to({}, { duration: GSAP_FAST_DURATION_SEC });
      tl.add(() => {
        if (arenaRef.value) {
          globalThis.dispatchEvent(new Event('resize'));
        }
      });
    }
  }
);

// Zoom controls are now managed by CameraZoomControls component
const { getBackgroundUrl } = useBattleBackground();
const isGrassVisible = computed(() => shouldShowEncounterLayers.value && !enemyIsFloating.value);
const isWaterBattle = computed(() => {
  if (
    kantoBattleSurface.value === 'fishing' ||
    kantoBattleSurface.value === 'water' ||
    getActiveMinigame(battle.value) === 'fishing'
  ) {
    return true;
  }
  const locId = battle.value?.locationId;
  if (!locId) return false;
  return getBackgroundUrl(locId, effectiveCycle.value, false).url.includes('/agua_');
});
const enemySparkles = computed(() => catchSparkles.value.filter((s) => s.side === 'enemy'));
const playerSparkles = computed(() => catchSparkles.value.filter((s) => s.side === 'player'));

function isEnemyAttacker(uid?: string): boolean {
  return battleStore.attackerSide === 'enemy' && uid === enemy.value?.uid;
}

function isPlayerAttacker(uid?: string): boolean {
  return battleStore.attackerSide === 'player' && uid === player.value?.uid;
}

function isEnemyFainting(uid?: string): boolean {
  return (
    isFaintInProgress.value &&
    faintedPokemonSnapshot.value?.side === 'enemy' &&
    battleStore.uiConfig.isWild &&
    faintedPokemonSnapshot.value?.uid === uid
  );
}

function isCombatantFainting(side: BattleSide, uid?: string): boolean {
  return (
    isFaintInProgress.value &&
    faintedPokemonSnapshot.value?.side === side &&
    (uid === undefined || faintedPokemonSnapshot.value?.uid === uid)
  );
}

function isEnemyHidden(uid?: string): boolean {
  if (isEnemyTechnicalHidden.value || !activeEnemyData.value) return true;
  return activeEnemyData.value.uid ? uid !== activeEnemyData.value.uid : false;
}

function isPlayerHidden(uid?: string): boolean {
  return isPlayerTechnicalHidden.value && uid === player.value?.uid;
}

const isTrainerSpeechBubbleVisible = computed(() => {
  if (!battleStore.uiConfig.isNpc) return false;
  const state = battleStore.currentFsmState;
  const sub = battleStore.currentSubState;
  return (
    (state === 'FIRST_INTRO' && sub === 'SHOW_DIALOGS') ||
    (state === 'SEARCH_PHASE' && sub === 'COMBAT_OR_FLEE')
  );
});

const showFloatingControls = computed(() => {
  const cfg = battleStore.uiConfig;
  return cfg.showTurnTimer || cfg.showSpectatorBadge || cfg.showReplayControls;
});

const isFxSuppressed = computed(() => isSearching.value || isIntroInProgress.value);
const currentTrainerName = computed(() => battle.value?.trainerName || 'Entrenador');

function getCombatantKey(prefix: string, uid?: string, id?: string): string {
  return `${prefix}-${uid ?? id ?? 'active'}`;
}
</script>

<template>
  <div ref="arenaRef" class="battle-arena" :class="{ 'is-fading': isGlobalFadeActive }">
    <!-- Overlay de Transición Global (The Void / Exit) -->
    <Transition
      :css="false"
      @before-enter="beforeFadeOverlayEnter"
      @enter="onFadeOverlayEnter"
      @leave="onFadeOverlayLeave"
    >
      <div v-if="isGlobalFadeActive" class="global-transition-overlay" />
    </Transition>
    <div class="battle-arena-content" :style="arenaContentStyles">
      <VirtualSpace :show-guides="showGuides" :world-styles="worldStyles">
        <!-- Entorno (Solo fondo) -->
        <BattleEnvironment :location-id="battle?.locationId" :current-cycle="effectiveCycle" />

        <!-- Sándwich Clima: Capa Trasera (Ambiente, Tinte de Cielo y Bruma cubriendo a los sprites) -->
        <AtmosphereLayer
          layer="ambient"
          :weather="computedWeather"
          :cycle="effectiveCycle"
          :season="currentWeatherSeason"
          :is-fast-mode="uiStore.isFastMode"
          :is-performance-mode="uiStore.isFastMode"
          :is-low-power="uiStore.isLowPowerActive"
          :z-index="'calc(var(--z-base) + 15)'"
          :anim-seed="atmosphereSeed"
          :is-visible="isAtmosphereLayerVisible"
        />

        <div class="battle-sprites">
          <!-- Plataformas de agua (Opción B: piedra para el jugador, ondas para el rival) -->
          <WaterBattlePlatforms
            v-if="isWaterBattle"
            :p1-pos="p1Pos"
            :p2-pos="p2Pos"
            :player-base-size="BASE_ENTITY_SIZE_PLAYER"
            :enemy-base-size="BASE_ENTITY_SIZE_ENEMY"
            :player-ground-y="playerGroundY"
            :enemy-ground-y="enemyGroundY"
            :show-player-trainer-rock="showStandingTrainers"
            :show-enemy-trainer-rock="showStandingTrainers && battleStore.uiConfig.isNpc"
          />

          <!-- Arbustos Atrás -->
          <VirtualEntity
            class="back-bush-entity"
            :x="p2Pos.x"
            :y="p2Pos.y"
            :w="BASE_ENTITY_SIZE_ENEMY"
            :h="BASE_ENTITY_SIZE_ENEMY"
          >
            <CombatGrass
              layer="back"
              :location-id="battle?.locationId"
              :ground-y="enemyGroundY"
              :seed="grassSeed"
              :visible="isGrassVisible"
              :instant="isInstantBush"
              :hide-instant="enemyIsFloating"
            />
          </VirtualEntity>

          <!-- Entidades de Entrenadores (Intro, Rival de pie, Jugador de pie) -->
          <BattleTrainerEntities
            ref="trainerEntitiesRef"
            :is-trainer-visible="isTrainerVisible"
            :show-standing-trainers="showStandingTrainers"
            :trainer-anim-state="trainerAnimState"
            :show-guides="showGuides"
            :p2-pos="p2Pos"
            :base-entity-size-enemy="BASE_ENTITY_SIZE_ENEMY"
            :base-entity-size-player="BASE_STANDING_TRAINER_SIZE_PLAYER"
            :object-scale="OBJECT_SCALE"
            :is-trainer-or-gym="battleStore.uiConfig.isNpc"
            :is-pv-p="battleStore.uiConfig.isPvP"
            :trainer-sprite="battle?.trainerSprite"
            :trainer-gender="battle?.trainerGender"
            :trainer-name="battle?.trainerName"
            :player-back-sprite-url="playerBackSpriteUrl"
          />

          <!-- Enemigo -->
          <BattleArenaEnemyCombatant
            v-for="p in enemyCombatants"
            :key="getCombatantKey('enemy-seat', p.uid, p.id)"
            :pokemon="p"
            :p2-pos="p2Pos"
            :p1-pos="p1Pos"
            :base-size="BASE_ENTITY_SIZE_ENEMY"
            :ground-y="enemyGroundY"
            :shadow-key="currentEnemyShadowKey"
            :anim-state="getPokemonAnimState('enemy', p)"
            :ball-id="getPokemonBallId('enemy', p)"
            :is-shaking="getPokemonIsShaking('enemy', p)"
            :is-blinking="getPokemonIsBlinking('enemy', p)"
            :is-healing="getPokemonIsHealing('enemy', p)"
            :is-silhouette="activeEnemyIsSilhouette"
            :silhouette-opacity="silhouetteOpacity"
            :is-attacker="isEnemyAttacker(p.uid)"
            :active-move="battleStore.activeMove"
            :show-guides="showGuides"
            :is-capture-success="getPokemonCaptureActive('enemy', p)"
            :is-critical-capture="!!isCriticalCaptureActive.enemy"
            :sparkles="enemySparkles"
            :is-fainting="isEnemyFainting(p.uid)"
            :is-emerging="enemyIsJumping"
            :suppress-fx="isFxSuppressed"
            :stages="battleStore.enemyStages"
            :is-hidden="isEnemyHidden(p.uid)"
            :hide-status-overlay="true"
          />

          <!-- Arbustos Adelante -->
          <VirtualEntity
            class="front-bush-entity"
            :z-index="frontBushZIndex"
            :x="p2Pos.x"
            :y="p2Pos.y"
            :w="BASE_ENTITY_SIZE_ENEMY"
            :h="BASE_ENTITY_SIZE_ENEMY"
          >
            <CombatGrass
              layer="front"
              :location-id="battle?.locationId"
              :ground-y="enemyGroundY"
              :seed="grassSeed"
              :visible="isGrassVisible"
              :instant="isInstantBush"
              :hide-instant="enemyIsFloating"
            />
          </VirtualEntity>

          <!-- Jugador -->
          <BattleArenaPlayerCombatant
            v-for="p in playerCombatants"
            :key="getCombatantKey('player-seat', p.uid, p.id)"
            :pokemon="p"
            :p1-pos="p1Pos"
            :p2-pos="p2Pos"
            :base-size="BASE_ENTITY_SIZE_PLAYER"
            :ground-y="playerGroundY"
            :shadow-key="currentPlayerShadowKey"
            :anim-state="getPokemonAnimState('player', p)"
            :ball-id="getPokemonBallId('player', p)"
            :is-shaking="getPokemonIsShaking('player', p)"
            :is-blinking="getPokemonIsBlinking('player', p)"
            :is-healing="getPokemonIsHealing('player', p)"
            :is-attacker="isPlayerAttacker(p.uid)"
            :active-move="battleStore.activeMove"
            :show-guides="showGuides"
            :is-capture-success="getPokemonCaptureActive('player', p)"
            :is-critical-capture="!!isCriticalCaptureActive.player"
            :sparkles="playerSparkles"
            :stages="battleStore.playerStages"
            :is-hidden="isPlayerHidden(p.uid)"
            :hide-status-overlay="true"
          />
        </div>

        <!-- Capa de Efectos de Estado y Auras (Layer 4 - Sobre la Bruma Ambiental) -->
        <div class="battle-status-layer">
          <!-- Status Overlay Enemigo (4-Seat Compatible) -->
          <BattleCombatantStatusOverlay
            v-for="p in enemyCombatants"
            :key="getCombatantKey('enemy-status', p.uid, p.id)"
            side="enemy"
            :pokemon="p"
            :position="p2Pos"
            :base-size="BASE_ENTITY_SIZE_ENEMY"
            :ground-y="enemyGroundY"
            :stages="battleStore.enemyStages"
            :anim-state="getPokemonAnimState('enemy', p)"
            :suppress-fx="isFxSuppressed"
            :is-hidden="isEnemyHidden(p.uid)"
            :is-fainting="isCombatantFainting('enemy', p.uid)"
          />

          <!-- Status Overlay Jugador (4-Seat Compatible) -->
          <BattleCombatantStatusOverlay
            v-for="p in playerCombatants"
            :key="getCombatantKey('player-status', p.uid, p.id)"
            side="player"
            :pokemon="p"
            :position="p1Pos"
            :base-size="BASE_ENTITY_SIZE_PLAYER"
            :ground-y="playerGroundY"
            :stages="battleStore.playerStages"
            :anim-state="getPokemonAnimState('player', p)"
            :suppress-fx="isFxSuppressed"
            :is-hidden="isPlayerHidden(p.uid)"
            :is-fainting="isCombatantFainting('player', p.uid)"
          />
        </div>

        <!-- Globo de diálogo en la zona del jugador (P1 ANCHOR) - Por encima del clima, mismo que el HUD -->
        <BattleTrainerSpeechBubble
          :position="p1Pos"
          :base-size="BASE_ENTITY_SIZE_PLAYER"
          :visible="isTrainerSpeechBubbleVisible"
          :trainer-name="currentTrainerName"
          :dialog-text="trainerDialogText"
        />
      </VirtualSpace>

      <!-- Sándwich Clima: Capa Delantera A NIVEL DE CÁMARA (Precipitación y Partículas sin tinte oscurecedor) -->
      <!-- Sigue a la cámara (100% del viewport visible), inmune al zoom del escenario -->
      <AtmosphereLayer
        layer="particles"
        :weather="computedWeather"
        :cycle="effectiveCycle"
        :season="currentWeatherSeason"
        :is-fast-mode="uiStore.isFastMode"
        :is-performance-mode="uiStore.isFastMode"
        :is-low-power="uiStore.isLowPowerActive"
        :z-index="'calc(var(--z-base) + 30)'"
        :anim-seed="atmosphereSeed"
        :is-visible="isAtmosphereLayerVisible"
      />
    </div>

    <!-- HUD Genérico (4-Seat Compatible) -->
    <BattleArenaHud
      :active-enemy-data="activeEnemyData"
      :active-player-data="activePlayerData"
      :is-enemy-hud-suppressed="isEnemyHudSuppressed"
      :is-player-hud-suppressed="isPlayerHudSuppressed"
      :should-scramble-enemy-data="shouldScrambleEnemyData"
    />

    <!-- Los minijuegos de Pesca y Arqueología se disparan como modales tradicionales mediante ModalRegistry en el watcher FSM -->

    <!-- Controles de Zoom de Cámara -->
    <CameraZoomControls :min-zoom="minZoom" />

    <!-- Controles Flotantes PvP, Replay y Espectador (Flotando sobre el suelo del viewport sin reducir la cámara) -->
    <div v-if="showFloatingControls" class="battle-arena-floating-controls">
      <PvPTurnTimerClock
        v-if="battleStore.uiConfig.showTurnTimer && !battleStore.isIntroAnimating"
      />
      <BattleSpectatorOverlay v-if="battleStore.uiConfig.showSpectatorBadge" />
      <BattleReplayControls v-if="battleStore.uiConfig.showReplayControls" />
    </div>

    <!-- Rival Special Presentation Alert -->
    <div v-show="showRivalAlert" class="rival-alert-overlay">
      <div ref="rivalFlickerRef" class="rival-alert-flicker" />
      <div ref="rivalExclamationRef" class="rival-alert-exclamation">!</div>
    </div>
  </div>
</template>

<style scoped lang="scss" src="@/styles/components/_battle-arena-view.scss"></style>
