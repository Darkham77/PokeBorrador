<script setup lang="ts">
/**
 * test_aventura/components/adventure/AdventureLocationHud.vue
 *
 * OPTION 3 · PLACAS POKÉDEX TÁCTILES + COMPACT BOTTOM ACTION BAR + CONTINUOUS HUNT CONTROLS
 *
 * Positions all 4 directional travel plate groups (N / S / W / E) in a tight tactile
 * orbit around Red's live screen coordinates with safe viewport clamping, paired with:
 *   - Crisp inline SVG chevrons inside circular Pokédex directional badges.
 *   - Compact bottom dock showing current location, tall-grass/Surf hunt triggers,
 *     `🔍 Explorar`, and city building quick shortcuts.
 *   - Dedicated active-hunt floating bar with `🛑 Detener Caza` while Red searches.
 */

import type { DisplayText } from '@francogp/auditor';
import { computed, onWatcherCleanup, ref, useTemplateRef, watch } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import type { UiIconId } from '@/data/ui/uiIcons';

import {
  computeDirectionalOrbitPositions,
  shouldShowOrbitTravelButtons,
  type HudViewportBounds,
  type OrbitGroupPosition,
  type OrbitLayoutResult,
  type ScreenPoint
} from '../../logic/adventure/hudOrbitPosition.ts';
import { isCaveOrMountainNode } from '../../logic/adventure/poiLabelScale.ts';
import type {
  AdventureAdjacentButtonInfo,
  AdventureBuildingActionKind,
  ContinentAdventureBuildingHotspot,
  AdventureCardinalDirection,
  ContinentAdventureHuntSurface,
  AdventureWorldNode,
  BuildingInteractionEvent
} from '../../types/adventure/continentAdventureTypes.ts';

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

const props = defineProps<{
  readonly currentNode: AdventureWorldNode | null;
  readonly adjacentButtons: readonly AdventureAdjacentButtonInfo[];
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
  readonly playerScreenPos?: ScreenPoint | null;
  readonly viewportBounds?: HudViewportBounds | null;
  readonly cameraZoom?: number | null;
  readonly playerHalfWidthPx?: number | null;
  readonly playerHalfHeightPx?: number | null;
}>();

const emit = defineEmits<{
  (e: 'explore'): void;
  (e: 'hunt-wild', surface: ContinentAdventureHuntSurface): void;
  (e: 'stop-hunt'): void;
  (e: 'travel-adjacent', targetNodeId: DisplayText): void;
  (e: 'building-interact', payload: BuildingInteractionEvent): void;
}>();

type OrbitDirectionClass = 'north' | 'south' | 'west' | 'east';

interface DirectionGroupMeta {
  readonly direction: AdventureCardinalDirection;
  readonly className: OrbitDirectionClass;
  readonly chevronPath: string;
  readonly iconAfterLabel: boolean;
}

interface DirectionalOrbitGroup {
  readonly direction: AdventureCardinalDirection;
  readonly className: OrbitDirectionClass;
  readonly chevronPath: string;
  readonly iconAfterLabel: boolean;
  readonly buttons: readonly AdventureAdjacentButtonInfo[];
  readonly style: {
    readonly left: string;
    readonly top: string;
    readonly transform: string;
  };
}

const DIRECTION_GROUPS_META: readonly DirectionGroupMeta[] = [
  {
    direction: 'N',
    className: 'north',
    chevronPath: 'M3.5 10.5L8 5.5L12.5 10.5',
    iconAfterLabel: false
  },
  {
    direction: 'S',
    className: 'south',
    chevronPath: 'M3.5 5.5L8 10.5L12.5 5.5',
    iconAfterLabel: false
  },
  {
    direction: 'W',
    className: 'west',
    chevronPath: 'M10.5 3.5L5.5 8L10.5 12.5',
    iconAfterLabel: false
  },
  {
    direction: 'E',
    className: 'east',
    chevronPath: 'M5.5 3.5L10.5 8L5.5 12.5',
    iconAfterLabel: true
  }
];

const locationHudRef = useTemplateRef<HTMLElement>('locationHudRef');
const orbitNavRef = useTemplateRef<HTMLElement>('orbitNavRef');
const measuredDockTopPx = ref<number | null>(null);
const navOrigin = ref<ScreenPoint>({ x: 0, y: 0 });

function measureLayoutOffsets(el: HTMLElement | null): void {
  const navRect = orbitNavRef.value?.getBoundingClientRect() ?? null;
  const originX = navRect && Number.isFinite(navRect.left) ? navRect.left : 0;
  const originY = navRect && Number.isFinite(navRect.top) ? navRect.top : 0;
  navOrigin.value = { x: originX, y: originY };

  if (!el) {
    measuredDockTopPx.value = null;
    return;
  }
  const top = el.getBoundingClientRect().top;
  measuredDockTopPx.value = Number.isFinite(top) && top > 0 ? Math.round(top - originY) : null;
}

watch(
  [locationHudRef, orbitNavRef],
  ([el]) => {
    measureLayoutOffsets(el);
    if (!el && !orbitNavRef.value) return;

    const handleResize = (): void => {
      measureLayoutOffsets(el);
    };

    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(handleResize);
    if (el) observer?.observe(el);
    if (orbitNavRef.value) observer?.observe(orbitNavRef.value);
    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('scroll', handleResize, { passive: true });

    onWatcherCleanup(() => {
      observer?.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleResize);
    });
  },
  { flush: 'post' }
);

function formatOrbitGroupStyle(pos: OrbitGroupPosition): DirectionalOrbitGroup['style'] {
  return {
    left: `${pos.left}px`,
    top: `${pos.top}px`,
    transform: pos.transform
  };
}

const adjacentBuckets = computed<Record<AdventureCardinalDirection, AdventureAdjacentButtonInfo[]>>(
  () => {
    const buckets: Record<AdventureCardinalDirection, AdventureAdjacentButtonInfo[]> = {
      N: [],
      S: [],
      W: [],
      E: []
    };
    for (const btn of props.adjacentButtons) {
      buckets[btn.direction].push(btn);
    }
    return buckets;
  }
);

const showOrbitNav = computed<boolean>(() => shouldShowOrbitTravelButtons(props.cameraZoom));

const orbitLayout = computed<OrbitLayoutResult>(() => {
  const buckets = adjacentBuckets.value;
  const ox = navOrigin.value.x;
  const oy = navOrigin.value.y;
  const localPlayerPos = props.playerScreenPos
    ? { x: props.playerScreenPos.x - ox, y: props.playerScreenPos.y - oy }
    : null;
  const localViewportBounds = props.viewportBounds
    ? {
        left: props.viewportBounds.left - ox,
        top: props.viewportBounds.top - oy,
        width: props.viewportBounds.width,
        height: props.viewportBounds.height
      }
    : null;
  return computeDirectionalOrbitPositions({
    playerScreenPos: localPlayerPos,
    viewportBounds: localViewportBounds,
    buttonCounts: {
      N: buckets.N.length,
      S: buckets.S.length,
      W: buckets.W.length,
      E: buckets.E.length
    },
    dockTopPx: measuredDockTopPx.value,
    spriteHalfWidthPx: props.playerHalfWidthPx ?? null,
    spriteHalfHeightPx: props.playerHalfHeightPx ?? null
  });
});

const orbitSizeTierClass = computed<string>(() => {
  const tier = orbitLayout.value.sizeTier;
  return tier === 'normal' ? '' : `is-${tier}`;
});

const directionalOrbitGroups = computed<readonly DirectionalOrbitGroup[]>(() => {
  const buckets = adjacentBuckets.value;
  const positions = orbitLayout.value;

  const groups: DirectionalOrbitGroup[] = [];
  for (const meta of DIRECTION_GROUPS_META) {
    const buttons = buckets[meta.direction];
    if (buttons.length === 0) continue;
    groups.push({
      direction: meta.direction,
      className: meta.className,
      chevronPath: meta.chevronPath,
      iconAfterLabel: meta.iconAfterLabel,
      buttons,
      style: formatOrbitGroupStyle(positions[meta.direction])
    });
  }
  return groups;
});

function emitBuildingClick(hotspot: ContinentAdventureBuildingHotspot): void {
  if (!props.currentNode) return;
  emit('building-interact', {
    poiId: props.currentNode.id,
    poiName: props.currentNode.name,
    buildingId: hotspot.id,
    buildingType: hotspot.buildingType,
    actionKind: hotspot.actionKind,
    label: hotspot.label
  });
}

function formatCompactDestinationName(rawName: string): string {
  const separatorIdx = rawName.indexOf('·');
  const trimmed = separatorIdx > 0 ? rawName.slice(0, separatorIdx).trim() : rawName.trim();
  return trimmed.replace(/^Ciudad\s+/i, 'Cd. ').replace(/^Pueblo\s+/i, 'P. ');
}

function getButtonTitle(btn: AdventureAdjacentButtonInfo): string {
  if (btn.isLocked && btn.requiresHm) return `Requiere ${btn.requiresHm}`;
  return `Viajar hacia ${btn.discovered ? btn.name : 'Zona Desconocida'}`;
}

const effectiveHasTallGrass = computed<boolean>(
  () => props.hasTallGrassOverride ?? Boolean(props.currentNode?.hasTallGrass)
);

const effectiveHasWaterHunt = computed<boolean>(
  () => props.hasWaterHuntOverride ?? Boolean(props.currentNode?.hasWaterHunt)
);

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
  <!-- Active Continuous Tall-Grass / Surf Hunt Control Pill -->
  <div v-if="props.isHunting && props.currentNode" class="adventure-bottom-dock">
    <section
      id="adventure-hunt-bar"
      class="adventure-location-hud is-hunt-bar"
      :class="{ 'is-water-hunt': props.activeHuntSurface === 'water' }"
      aria-label="Caza de Pokémon salvajes activa"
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
        id="btn-stop-hunt"
        v-gsap-hover="'button'"
        type="button"
        class="adventure-hud-action-btn is-stop-hunt"
        :disabled="props.isStoppingHunt"
        @click="emit('stop-hunt')"
      >
        <PVIcon name="blocked" :size="16" />
        <span>{{ props.activeHuntSurface === 'fishing' ? 'Detener Pesca' : 'Detener Caza' }}</span>
      </button>
    </section>
  </div>

  <!-- Parked Mode: Close-Orbit Pokédex Tactile Plates + Bottom Action Dock -->
  <div v-else-if="props.visible && props.currentNode" class="adventure-parked-hud-root">
    <nav
      v-if="showOrbitNav"
      ref="orbitNavRef"
      class="pokedex-orbit-nav"
      :class="orbitSizeTierClass"
      aria-label="Rutas adyacentes"
    >
      <div
        v-for="group in directionalOrbitGroups"
        :key="group.className"
        class="pokedex-orbit-group"
        :class="group.className"
        :style="group.style"
      >
        <button
          v-for="btn in group.buttons"
          :id="`btn-neighbor-${btn.id}`"
          :key="btn.id"
          v-gsap-hover="'button'"
          type="button"
          class="pokedex-plate-btn"
          :class="{ 'is-sea': btn.isSeaRoute, 'is-locked': btn.isLocked }"
          :title="getButtonTitle(btn)"
          :aria-label="getButtonTitle(btn)"
          @click="emit('travel-adjacent', btn.id)"
        >
          <span v-if="!group.iconAfterLabel" class="pokedex-plate-badge-circle" aria-hidden="true">
            <svg
              class="pokedex-plate-chevron"
              viewBox="0 0 16 16"
              width="14"
              height="14"
              aria-hidden="true"
            >
              <path :d="group.chevronPath" />
            </svg>
          </span>
          <span class="pokedex-plate-label">{{
            btn.discovered ? formatCompactDestinationName(btn.name) : '???'
          }}</span>
          <PVIcon v-if="btn.isLocked" name="lock" :size="16" class="pokedex-plate-status-icon" />
          <PVIcon
            v-else-if="btn.isSeaRoute"
            name="type_water"
            :size="16"
            class="pokedex-plate-status-icon"
          />
          <span v-if="group.iconAfterLabel" class="pokedex-plate-badge-circle" aria-hidden="true">
            <svg
              class="pokedex-plate-chevron"
              viewBox="0 0 16 16"
              width="14"
              height="14"
              aria-hidden="true"
            >
              <path :d="group.chevronPath" />
            </svg>
          </span>
        </button>
      </div>
    </nav>

    <div class="adventure-bottom-dock">
      <section
        id="adventure-location-hud"
        ref="locationHudRef"
        class="adventure-location-hud"
        aria-label="Panel de ubicación actual"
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
              @click="emit('hunt-wild', 'tall_grass')"
            >
              <PVIcon :name="isCurrentNodeCave ? 'fossil' : 'type_grass'" :size="16" />
              <span>Cazar</span>
              <PVIcon v-if="isGrassHuntBlocked" name="lock" :size="16" />
            </button>

            <button
              v-if="canHuntWater || isWaterHuntBlocked"
              id="btn-hud-hunt-water"
              v-gsap-hover="'button'"
              type="button"
              class="adventure-hud-action-btn is-hunt-water"
              :class="{ 'is-locked': isWaterHuntBlocked }"
              :title="isWaterHuntBlocked ? (props.waterBlockedReason ?? undefined) : undefined"
              @click="emit('hunt-wild', 'water')"
            >
              <PVIcon name="type_water" :size="16" />
              <span>Surf</span>
              <PVIcon v-if="isWaterHuntBlocked" name="lock" :size="16" />
            </button>

            <button
              v-if="canFish || isFishBlocked"
              id="btn-hud-fish"
              v-gsap-hover="'button'"
              type="button"
              class="adventure-hud-action-btn is-fish"
              :class="{ 'is-locked': isFishBlocked }"
              :title="isFishBlocked ? (props.waterBlockedReason ?? undefined) : undefined"
              @click="emit('hunt-wild', 'fishing')"
            >
              <PVIcon name="fishing" :size="16" />
              <span>Pescar</span>
              <PVIcon v-if="isFishBlocked" name="lock" :size="16" />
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
              @click="emit('explore')"
            >
              <PVIcon name="search" :size="16" />
              <span>Explorar</span>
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
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

$plate-orbit-gap: 6px;
$plate-btn-gap: 7px;
$plate-compact-gap: 5px;
$plate-xs-gap: 4px;
$plate-compact-font-size: 0.68rem;
$plate-xs-font-size: 0.62rem;
$plate-bezel-shadow:
  0 3px 0 var(--darker),
  inset 0 1px 0 color-mix(in sRGB, var(--white) 14%, transparent),
  var(--shadow-md);
$plate-bezel-shadow-active:
  0 1px 0 var(--darker),
  inset 0 1px 0 color-mix(in sRGB, var(--white) 10%, transparent);
$plate-badge-inset-shadow: inset 0 1px 0 color-mix(in sRGB, var(--white) 28%, transparent);

.adventure-parked-hud-root {
  pointer-events: none;
}

.pokedex-orbit-nav {
  position: fixed;
  z-index: var(--z-map-spawns);
  inset: 0;
  pointer-events: none;

  &.is-compact {
    .pokedex-orbit-group {
      gap: $plate-compact-gap;
    }

    .pokedex-plate-btn {
      gap: $plate-compact-gap;
      padding: 4px 7px;
      border-radius: $radius-md;
      font-size: $plate-compact-font-size;
      min-inline-size: 36px;
      min-block-size: 34px;
    }

    .pokedex-plate-badge-circle {
      inline-size: 20px;
      block-size: 20px;
    }

    .pokedex-plate-chevron {
      inline-size: 11px;
      block-size: 11px;
    }

    .pokedex-plate-label {
      max-inline-size: 76px;
    }
  }

  &.is-xs {
    .pokedex-orbit-group {
      gap: $plate-xs-gap;
    }

    .pokedex-plate-btn {
      gap: $plate-xs-gap;
      padding: 3px 6px;
      border-radius: $radius-md;
      font-size: $plate-xs-font-size;
      min-inline-size: 32px;
      min-block-size: 28px;
    }

    .pokedex-plate-badge-circle {
      inline-size: 18px;
      block-size: 18px;
    }

    .pokedex-plate-chevron {
      inline-size: 10px;
      block-size: 10px;
    }

    .pokedex-plate-label {
      max-inline-size: 62px;
    }
  }
}

.pokedex-orbit-group {
  position: absolute;
  display: flex;
  align-items: center;
  gap: $plate-orbit-gap;
  pointer-events: auto;

  &.north,
  &.south {
    justify-content: center;
    flex-flow: row wrap;
    max-inline-size: min(92dvw, 24rem);
  }

  &.west {
    flex-direction: column;
    align-items: flex-end;
  }

  &.east {
    flex-direction: column;
    align-items: flex-start;
  }
}

.pokedex-plate-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $plate-btn-gap;
  padding: 5px 10px;
  border: 2px solid var(--slate-700);
  border-radius: $radius-lg;
  background-color: color-mix(in sRGB, var(--slate-900) 96%, transparent);
  color: var(--slate-100);
  font-size: clamp(0.74rem, 0.7rem + 0.2dvw, 0.86rem);
  font-weight: $font-weight-extrabold;
  line-height: 1.1;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
  min-block-size: 38px;
  cursor: pointer;
  box-shadow: $plate-bezel-shadow;

  @media (width < 640px) {
    gap: $plate-orbit-gap;
    padding: 6px 9px;
    min-inline-size: 44px;
    min-block-size: 42px;
  }

  &:active {
    box-shadow: $plate-bezel-shadow-active;
  }

  &.is-sea {
    background-color: color-mix(in sRGB, var(--slate-900) 90%, var(--sky-dark));
    color: var(--blue-300);
    border-color: var(--sky);

    .pokedex-plate-badge-circle {
      background-color: var(--blue);
      border-color: var(--sky);
    }
  }

  &.is-locked {
    background-color: color-mix(in sRGB, var(--slate-900) 92%, transparent);
    color: var(--gray);
    border-color: var(--red-600);

    .pokedex-plate-badge-circle {
      background-color: var(--slate-800);
      color: var(--gray);
      border-color: var(--red-600);
    }
  }
}

.pokedex-plate-badge-circle {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  border: 2px solid var(--amber-400);
  border-radius: $radius-full;
  background-color: var(--red-600);
  color: var(--white);
  inline-size: 24px;
  block-size: 24px;
  flex-shrink: 0;
  box-shadow: $plate-badge-inset-shadow;
}

.pokedex-plate-chevron {
  display: block;
  inline-size: 13px;
  block-size: 13px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.pokedex-plate-label {
  max-inline-size: 120px;
  overflow: hidden;
  text-overflow: ellipsis;

  @media (width < 640px) {
    max-inline-size: 96px;
  }
}

.pokedex-plate-status-icon {
  font-size: var(--font-12);
  line-height: 1;
  flex-shrink: 0;
}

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
</style>
