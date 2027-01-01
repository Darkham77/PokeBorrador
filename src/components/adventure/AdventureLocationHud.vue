<script setup lang="ts">
/**
 * src/components/adventure/AdventureLocationHud.vue
 *
 * Compact bottom location dock showing current place, tall-grass/Surf/fishing/explore
 * triggers, city building shortcuts, and the active continuous-hunt stop bar.
 * Accepts optional layout props (`widgetStyle`, `isEditMode`, `isPositioned`) so the
 * production game can wire it to `useHudLayoutStore()` while `test_aventura` runs it
 * standalone without depending on Settings -> HUD.
 */

import type { DisplayText } from '@francogp/auditor';
import { computed, useTemplateRef, watch, type CSSProperties } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { useElementResizeObserver } from '@/composables/ui/useElementResizeObserver';
import { useKeyboardRouter } from '@/composables/ui/useKeyboardRouter';
import type { UiIconId } from '@/data/ui/uiIcons';
import { isCaveOrMountainNode } from '@/logic/adventure/poiLabelScale';
import { useUIStore } from '@/stores/ui';
import type {
  AdventureBuildingActionKind,
  AdventureWorldNode,
  BuildingInteractionEvent,
  ContinentAdventureBuildingHotspot,
  ContinentAdventureHuntSurface
} from '@/types/world/continentAdventureTypes';

const BUILDING_ACTION_ICON_MAP: Readonly<Record<AdventureBuildingActionKind, UiIconId>> = {
  heal: 'potion',
  shop: 'shop',
  gym_battle: 'battle',
  league_challenge: 'crown',
  lab_visit: 'genetics',
  daycare: 'egg',
  bike_shop: 'walk',
  safari_gate: 'type_grass',
  landmark_info: 'hall',
  underground_warp: 'map'
};

function resolveBuildingIcon(actionKind: AdventureBuildingActionKind): UiIconId {
  return BUILDING_ACTION_ICON_MAP[actionKind];
}

const props = withDefaults(
  defineProps<{
    readonly currentNode: AdventureWorldNode | null;
    readonly buildingHotspots: readonly ContinentAdventureBuildingHotspot[];
    readonly visible: boolean;
    readonly hasSurf: boolean;
    readonly hasFishingRod: boolean;
    readonly hasTallGrassOverride?: boolean;
    readonly hasWaterHuntOverride?: boolean;
    readonly tallGrassBlockedReason?: DisplayText | null;
    readonly waterBlockedReason?: DisplayText | null;
    readonly isHunting: boolean;
    readonly activeHuntSurface: ContinentAdventureHuntSurface | null;
    readonly isStoppingHunt: boolean;
    readonly huntStepsCount: number;
    readonly widgetStyle?: CSSProperties | null;
    readonly isEditMode?: boolean;
    readonly isPositioned?: boolean;
    readonly isHiddenByLayout?: boolean;
  }>(),
  {
    hasTallGrassOverride: undefined,
    hasWaterHuntOverride: undefined,
    tallGrassBlockedReason: null,
    waterBlockedReason: null,
    widgetStyle: null,
    isEditMode: false,
    isPositioned: false,
    isHiddenByLayout: false
  }
);

const emit = defineEmits<{
  (e: 'explore'): void;
  (e: 'hunt-wild', surface: ContinentAdventureHuntSurface): void;
  (e: 'stop-hunt'): void;
  (e: 'building-interact', payload: BuildingInteractionEvent): void;
  (e: 'dock-pointer-down', event: PointerEvent): void;
  (e: 'dock-top-change', topPx: number | null): void;
  (e: 'reset-position'): void;
}>();

const locationHudRef = useTemplateRef<HTMLElement>('locationHudRef');

function measureDockTop(el: HTMLElement | null): void {
  if (!el || props.isPositioned) {
    emit('dock-top-change', null);
    return;
  }
  const top = el.getBoundingClientRect().top;
  emit('dock-top-change', Number.isFinite(top) && top > 0 ? Math.round(top) : null);
}

useElementResizeObserver(locationHudRef, measureDockTop);

watch(
  [() => props.widgetStyle, () => props.isPositioned],
  () => {
    measureDockTop(locationHudRef.value);
  },
  { deep: true, flush: 'post' }
);

const showHuntBar = computed<boolean>(
  () =>
    props.isHunting && Boolean(props.currentNode) && (!props.isHiddenByLayout || props.isEditMode)
);

const showParkedBar = computed<boolean>(
  () =>
    !showHuntBar.value &&
    Boolean(props.currentNode) &&
    ((props.visible && !props.isHiddenByLayout) || props.isEditMode)
);

const dockCardClasses = computed(() => ({
  'is-editable-widget': props.isEditMode,
  'is-hud-positioned': props.isPositioned
}));

function handleDockPointerDown(event: PointerEvent): void {
  if (!props.isEditMode) return;
  emit('dock-pointer-down', event);
}

function emitResetPosition(): void {
  emit('reset-position');
}

function emitExplore(): void {
  if (props.isEditMode) return;
  emit('explore');
}

function emitHuntWild(surface: ContinentAdventureHuntSurface): void {
  if (props.isEditMode) return;
  emit('hunt-wild', surface);
}

function emitStopHunt(): void {
  if (props.isEditMode) return;
  emit('stop-hunt');
}

function emitBuildingClick(hotspot: ContinentAdventureBuildingHotspot): void {
  if (props.isEditMode || !props.currentNode) return;
  emit('building-interact', {
    poiId: props.currentNode.id,
    poiName: props.currentNode.name,
    buildingId: hotspot.id,
    buildingType: hotspot.buildingType,
    actionKind: hotspot.actionKind,
    label: hotspot.label
  });
}

const effectiveHasTallGrass = computed<boolean>(
  () => props.hasTallGrassOverride ?? Boolean(props.currentNode?.hasTallGrass)
);

const effectiveHasWaterHunt = computed<boolean>(
  () => props.hasWaterHuntOverride ?? Boolean(props.currentNode?.hasWaterHunt)
);

const HUD_ACTION_KEYS = ['w', 'a', 's', 'd', 'f', 'g'] as const;
const HUD_ACTION_KEY_INDEX: ReadonlyMap<string, number> = new Map(
  HUD_ACTION_KEYS.map((k, idx) => [k, idx])
);

interface VisibleHudAction {
  id: string;
  trigger: () => void;
}

const visibleHudActions = computed<readonly VisibleHudAction[]>(() => {
  if (!showParkedBar.value || !props.currentNode) return [];
  const list: VisibleHudAction[] = [];

  if (canHuntGrass.value && !isGrassHuntBlocked.value) {
    list.push({ id: 'hunt', trigger: () => emitHuntWild('tall_grass') });
  }
  if (canHuntWater.value && !isWaterHuntBlocked.value) {
    list.push({ id: 'hunt-water', trigger: () => emitHuntWild('water') });
  }
  if (canFish.value && !isFishBlocked.value) {
    list.push({ id: 'fish', trigger: () => emitHuntWild('fishing') });
  }
  if (
    isCurrentNodeCave.value &&
    !canHuntGrass.value &&
    !isGrassHuntBlocked.value &&
    !canHuntWater.value &&
    !isWaterHuntBlocked.value &&
    !canFish.value &&
    !isFishBlocked.value
  ) {
    list.push({ id: 'explore', trigger: emitExplore });
  }

  for (const hotspot of props.buildingHotspots.slice(0, 5)) {
    list.push({
      id: `building-${hotspot.id}`,
      trigger: () => emitBuildingClick(hotspot)
    });
  }

  return list;
});

const hudActionKeyMap = computed<ReadonlyMap<string, string>>(() => {
  const map = new Map<string, string>();
  visibleHudActions.value.forEach((act, idx) => {
    const key = HUD_ACTION_KEYS[idx];
    if (key) map.set(act.id, key.toUpperCase());
  });
  return map;
});

const uiStore = useUIStore();
const { registerKeyboardHandler } = useKeyboardRouter();

registerKeyboardHandler('overworld', (e: KeyboardEvent): boolean => {
  if (props.isEditMode || props.isHiddenByLayout) return false;
  if (uiStore.isTouchDevice) return false;

  const lower = e.key.toLowerCase();
  if (showHuntBar.value) {
    if (lower === 'w' && !props.isStoppingHunt) {
      emitStopHunt();
      return true;
    }
    return false;
  }

  if (!showParkedBar.value) return false;
  const keyIdx = HUD_ACTION_KEY_INDEX.get(lower);
  if (keyIdx === undefined) return false;

  const target = visibleHudActions.value[keyIdx];
  if (!target) return false;
  target.trigger();
  return true;
});

const canHuntGrass = computed<boolean>(() => {
  const node = props.currentNode;
  if (!node || !effectiveHasTallGrass.value) return false;
  return !node.isOnWater || props.hasSurf;
});

const isGrassHuntBlocked = computed<boolean>(
  () => !canHuntGrass.value && Boolean(props.tallGrassBlockedReason)
);

const canHuntWater = computed<boolean>(() => {
  const node = props.currentNode;
  if (!node || !effectiveHasWaterHunt.value) return false;
  return props.hasSurf;
});

const isWaterHuntBlocked = computed<boolean>(
  () => !canHuntWater.value && props.hasSurf && Boolean(props.waterBlockedReason)
);

const canFish = computed<boolean>(() => {
  const node = props.currentNode;
  if (!props.hasFishingRod || !node) return false;
  return effectiveHasWaterHunt.value || node.isOnWater;
});

const isFishBlocked = computed<boolean>(
  () => !canFish.value && props.hasFishingRod && Boolean(props.waterBlockedReason)
);

const isCurrentNodeCave = computed<boolean>(() => isCaveOrMountainNode(props.currentNode));

const parkedSubtitleText = computed<string>(() => {
  if (isCurrentNodeCave.value) {
    if (canHuntGrass.value && canHuntWater.value) {
      return 'Cueva con Pokémon salvajes y agua · Elige Cazar, Surf o una salida';
    }
    if (canHuntGrass.value) {
      return 'Pokémon salvajes en la cueva · Toca Cazar o una salida';
    }
    if (canHuntWater.value) {
      return 'Agua subterránea navegable · Toca Surf o una salida';
    }
    return 'Estás dentro de la cueva · Toca Explorar o elige una salida';
  }
  if (canHuntGrass.value && canHuntWater.value) {
    return 'Hierba alta y agua cerca · Elige Cazar, Surf o una ruta';
  }
  if (canHuntGrass.value) {
    return 'Hay hierba alta cerca · Toca Cazar o una ruta';
  }
  if (canHuntWater.value && props.buildingHotspots.length > 0) {
    return 'Toca un edificio, Surf o una ruta cercana';
  }
  if (canHuntWater.value) {
    return 'Hay agua navegable cerca · Toca Surf o una ruta';
  }
  if (props.buildingHotspots.length > 0) {
    return 'Toca un edificio o una ruta cercana';
  }
  return 'Toca una ruta cercana o aleja el mapa para viaje largo';
});
</script>

<template>
  <!-- Active Continuous Tall-Grass / Surf / Fishing Hunt Control Pill -->
  <div
    v-if="showHuntBar && props.currentNode"
    class="adventure-bottom-dock"
    :class="{ 'is-hud-edit-mode': props.isEditMode }"
  >
    <section
      id="adventure-hunt-bar"
      ref="locationHudRef"
      class="adventure-location-hud is-hunt-bar"
      :class="[dockCardClasses, { 'is-water-hunt': props.activeHuntSurface === 'water' }]"
      :style="props.widgetStyle ?? undefined"
      aria-label="Caza de Pokémon salvajes activa"
      @pointerdown="handleDockPointerDown"
    >
      <div class="adventure-hud-identity">
        <h2 class="adventure-hud-title">
          <PVIcon
            :name="
              props.activeHuntSurface === 'fishing'
                ? 'fishing'
                : props.activeHuntSurface === 'water'
                  ? 'type_water'
                  : 'type_grass'
            "
            :size="16"
          />
          <span>
            {{
              props.activeHuntSurface === 'fishing'
                ? 'Pescando en'
                : props.activeHuntSurface === 'water'
                  ? 'Surfeando en'
                  : 'Cazando en'
            }}
            {{ props.currentNode.name }}
          </span>
        </h2>
        <p class="adventure-hud-subtitle">
          {{
            props.isStoppingHunt
              ? 'Volviendo al punto de partida...'
              : props.activeHuntSurface === 'fishing'
                ? `Esperando picada en la orilla (${props.huntStepsCount} lanzamientos)`
                : props.activeHuntSurface === 'water'
                  ? `Buscando Pokémon acuáticos (${props.huntStepsCount} pasos)`
                  : `Buscando Pokémon salvajes (${props.huntStepsCount} pasos)`
          }}
        </p>
      </div>
      <button
        v-if="props.isEditMode && props.isPositioned"
        id="btn-hud-reset-hunt-position"
        type="button"
        class="adventure-hud-reset-btn"
        title="Restablecer barra al centro inferior"
        @pointerdown.stop
        @click.stop="emitResetPosition"
      >
        <PVIcon name="location" :size="14" />
        <span>Centrar</span>
      </button>
      <button
        id="btn-stop-hunt"
        v-gsap-hover="'button'"
        type="button"
        class="adventure-hud-action-btn is-stop-hunt"
        :disabled="props.isStoppingHunt"
        @click="emitStopHunt"
      >
        <PVIcon name="blocked" :size="16" />
        <span>{{ props.activeHuntSurface === 'fishing' ? 'Detener Pesca' : 'Detener Caza' }}</span>
        <kbd v-if="!props.isStoppingHunt" class="hud-keycap-badge" aria-hidden="true">W</kbd>
      </button>
    </section>
  </div>

  <!-- Parked Mode: Editable Bottom Action Dock -->
  <div
    v-else-if="showParkedBar && props.currentNode"
    class="adventure-bottom-dock"
    :class="{ 'is-hud-edit-mode': props.isEditMode }"
  >
    <section
      id="adventure-location-hud"
      ref="locationHudRef"
      class="adventure-location-hud"
      :class="dockCardClasses"
      :style="props.widgetStyle ?? undefined"
      aria-label="Panel de ubicación actual"
      @pointerdown="handleDockPointerDown"
    >
      <div class="adventure-hud-top-row">
        <div class="adventure-hud-identity">
          <h2 class="adventure-hud-title">
            <PVIcon name="location" :size="16" />
            <span>{{ props.currentNode.name }}</span>
          </h2>
          <p class="adventure-hud-subtitle">
            {{ parkedSubtitleText }}
          </p>
        </div>

        <div class="adventure-hud-actions">
          <button
            v-if="canHuntGrass || isGrassHuntBlocked"
            id="btn-hud-hunt"
            v-gsap-hover="'button'"
            type="button"
            class="adventure-hud-action-btn is-hunt"
            :class="{ 'is-locked': isGrassHuntBlocked }"
            :title="isGrassHuntBlocked ? (props.tallGrassBlockedReason ?? undefined) : undefined"
            @click="emitHuntWild('tall_grass')"
          >
            <PVIcon :name="isCurrentNodeCave ? 'fossil' : 'type_grass'" :size="16" />
            <span>Cazar</span>
            <PVIcon v-if="isGrassHuntBlocked" name="lock" :size="16" />
            <kbd v-if="hudActionKeyMap.get('hunt')" class="hud-keycap-badge" aria-hidden="true">{{
              hudActionKeyMap.get('hunt')
            }}</kbd>
          </button>

          <button
            v-if="canHuntWater || isWaterHuntBlocked"
            id="btn-hud-hunt-water"
            v-gsap-hover="'button'"
            type="button"
            class="adventure-hud-action-btn is-hunt-water"
            :class="{ 'is-locked': isWaterHuntBlocked }"
            :title="isWaterHuntBlocked ? (props.waterBlockedReason ?? undefined) : undefined"
            @click="emitHuntWild('water')"
          >
            <PVIcon name="type_water" :size="16" />
            <span>Surf</span>
            <PVIcon v-if="isWaterHuntBlocked" name="lock" :size="16" />
            <kbd
              v-if="hudActionKeyMap.get('hunt-water')"
              class="hud-keycap-badge"
              aria-hidden="true"
              >{{ hudActionKeyMap.get('hunt-water') }}</kbd
            >
          </button>

          <button
            v-if="canFish || isFishBlocked"
            id="btn-hud-fish"
            v-gsap-hover="'button'"
            type="button"
            class="adventure-hud-action-btn is-fish"
            :class="{ 'is-locked': isFishBlocked }"
            :title="isFishBlocked ? (props.waterBlockedReason ?? undefined) : undefined"
            @click="emitHuntWild('fishing')"
          >
            <PVIcon name="fishing" :size="16" />
            <span>Pescar</span>
            <PVIcon v-if="isFishBlocked" name="lock" :size="16" />
            <kbd v-if="hudActionKeyMap.get('fish')" class="hud-keycap-badge" aria-hidden="true">{{
              hudActionKeyMap.get('fish')
            }}</kbd>
          </button>

          <button
            v-if="
              isCurrentNodeCave &&
              !canHuntGrass &&
              !isGrassHuntBlocked &&
              !canHuntWater &&
              !isWaterHuntBlocked &&
              !canFish &&
              !isFishBlocked
            "
            id="btn-hud-explore"
            v-gsap-hover="'button'"
            type="button"
            class="adventure-hud-action-btn is-explore"
            @click="emitExplore"
          >
            <PVIcon name="search" :size="16" />
            <span>Explorar</span>
            <kbd
              v-if="hudActionKeyMap.get('explore')"
              class="hud-keycap-badge"
              aria-hidden="true"
              >{{ hudActionKeyMap.get('explore') }}</kbd
            >
          </button>

          <button
            v-for="hotspot in props.buildingHotspots.slice(0, 5)"
            :id="`btn-hud-building-${hotspot.id}`"
            :key="hotspot.id"
            v-gsap-hover="'button'"
            type="button"
            class="adventure-hud-action-btn is-building"
            :class="{ 'is-underground': hotspot.actionKind === 'underground_warp' }"
            :title="`Interactuar con ${hotspot.label}`"
            @click="emitBuildingClick(hotspot)"
          >
            <PVIcon :name="resolveBuildingIcon(hotspot.actionKind)" :size="16" />
            <span>{{ hotspot.label }}</span>
            <kbd
              v-if="hudActionKeyMap.get(`building-${hotspot.id}`)"
              class="hud-keycap-badge"
              aria-hidden="true"
              >{{ hudActionKeyMap.get(`building-${hotspot.id}`) }}</kbd
            >
          </button>
          <button
            v-if="props.isEditMode && props.isPositioned"
            id="btn-hud-reset-position"
            type="button"
            class="adventure-hud-reset-btn"
            title="Restablecer barra al centro inferior"
            @pointerdown.stop
            @click.stop="emitResetPosition"
          >
            <PVIcon name="location" :size="14" />
            <span>Centrar</span>
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.adventure-bottom-dock {
  position: fixed;
  z-index: var(--z-low);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: clamp(0.45rem, 1.3dvh, 0.85rem);
  inset-block-end: max(#{$spacing-sm}, env(safe-area-inset-bottom));
  inset-inline: 0;
  pointer-events: none;

  &.is-hud-edit-mode {
    z-index: calc(var(--z-critical) + 1);
  }
}

.adventure-location-hud {
  position: relative;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: clamp(0.5rem, 1.2dvw, 1rem);
  padding: clamp(0.45rem, 1dvh, 0.7rem) clamp(0.75rem, 1.6dvw, 1.15rem);
  border: 1px solid Rgb(148 163 184 / 38%);
  border-radius: $radius-lg-alt;
  background-color: Rgb(15 23 42 / 92%);
  inline-size: fit-content;
  min-inline-size: min(94dvw, 24rem);
  max-inline-size: min(94dvw, 72rem);
  pointer-events: auto;
  box-shadow: $shadow-card-dark;

  @media (width >= 641px) {
    max-inline-size: min(calc(100dvw - 22rem), 56rem);
  }

  &.is-hud-positioned {
    position: fixed;
    min-inline-size: min(260px, calc(100dvw - 16px));
    max-inline-size: calc(100dvw - 16px);
  }

  &.is-editable-widget {
    border: 2px dashed var(--amber-400);
    cursor: grab;
    touch-action: none;
    user-select: none;

    &:active {
      cursor: grabbing;
    }

    * {
      pointer-events: none;
    }

    .adventure-hud-reset-btn {
      display: inline-flex;
      align-items: center;
      gap: $spacing-xs;
      padding: $spacing-xs $spacing-sm;
      border: 1px solid Rgb(251 191 36 / 70%);
      border-radius: $radius-md;
      background: Rgb(15 23 42 / 92%);
      color: var(--amber-300);
      font-size: var(--font-12);
      font-weight: $font-weight-bold;
      cursor: pointer;
      pointer-events: auto;

      @media (hover: hover) and (pointer: fine) {
        &:hover {
          background: Rgb(30 41 59 / 96%);
        }
      }

      * {
        pointer-events: none;
      }
    }
  }

  &.is-hunt-bar {
    border-color: Rgb(52 211 153 / 60%);

    &.is-water-hunt {
      border-color: Rgb(56 189 248 / 60%);
    }
  }
}

.adventure-hud-top-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: clamp(0.45rem, 1.1dvw, 0.9rem);
  inline-size: 100%;
}

.adventure-hud-identity {
  display: flex;
  flex-direction: column;
  gap: $spacing-2xs;
  flex: 1 1 12rem;
  min-inline-size: 0;
}

.adventure-hud-title {
  display: inline-flex;
  align-items: center;
  gap: $spacing-sm-alt;
  margin: 0;
  color: var(--white);
  font-size: clamp(0.84rem, 0.78rem + 0.3dvw, 1rem);
  font-weight: $font-weight-extrabold;
  line-height: 1.25;
  letter-spacing: 0.02em;
}

.adventure-hud-subtitle {
  margin: 0;
  color: $gray;
  font-size: clamp(0.68rem, 0.64rem + 0.18dvw, 0.78rem);
  font-weight: $font-weight-semibold;
  line-height: 1.3;
}

.adventure-hud-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-sm-alt;
}

.adventure-hud-action-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-sm-alt;
  border: 1px solid Rgb(148 163 184 / 40%);
  border-radius: $radius-lg;
  background-color: Rgb(30 41 59 / 90%);
  color: var(--white);
  font-size: $font-size-12;
  font-weight: $font-weight-extrabold;
  line-height: 1.25;
  padding-block: 6px;
  padding-inline: 12px;
  min-block-size: 36px;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &.is-explore {
    background-color: Rgb(239 68 68 / 18%);
    color: var(--rose);
    border-color: Rgb(248 113 113 / 55%);
  }

  &.is-hunt {
    background-color: Rgb(16 185 129 / 18%);
    color: var(--emerald-300, #6ee7b7);
    border-color: Rgb(52 211 153 / 55%);
  }

  &.is-hunt-water {
    background-color: Rgb(56 189 248 / 18%);
    color: var(--sky-300, #7dd3fc);
    border-color: Rgb(56 189 248 / 55%);
  }

  &.is-fish {
    background-color: Rgb(6 182 212 / 18%);
    color: var(--cyan-300, #67e8f9);
    border-color: Rgb(103 232 249 / 55%);
  }

  &.is-locked {
    background-color: Rgb(15 23 42 / 80%);
    color: $gray;
    opacity: 0.82;
    border-color: Rgb(245 158 11 / 45%);
  }

  &.is-stop-hunt {
    background-color: Rgb(239 68 68 / 18%);
    color: var(--rose);
    border-color: Rgb(248 113 113 / 55%);
  }

  &.is-building {
    background-color: Rgb(56 189 248 / 16%);
    color: var(--sky-300, #7dd3fc);
    border-color: Rgb(56 189 248 / 50%);

    &.is-underground {
      background-color: Rgb(168 85 247 / 16%);
      color: var(--purple-400, #c084fc);
      border-color: Rgb(192 132 252 / 50%);
    }
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      filter: Brightness(1.12);
    }
  }
}

.hud-keycap-badge {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  padding: 1px 5px;
  border: 1px solid Rgb(148 163 184 / 55%);
  border-radius: $radius-sm;
  background: Rgb(15 23 42 / 85%);
  color: var(--yellow);
  font-family: inherit;
  font-size: var(--font-9);
  font-weight: $font-weight-bold;
  line-height: 1.2;
  min-inline-size: 18px;

  @media (hover: none) and (pointer: coarse) {
    display: none;
  }
}
</style>
