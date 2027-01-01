<script setup lang="ts">
/**
 * src/components/adventure/AdventureOrbitNav.vue
 *
 * Fixed tactile directional travel plates (N / S / W / E) orbiting tightly
 * around Red's live screen coordinates with safe viewport clamping.
 * Never configurable or draggable in Settings -> HUD.
 */

import type { DisplayText } from '@francogp/auditor';
import { gsap } from 'gsap';
import { computed, nextTick, onUnmounted, ref, shallowRef, useTemplateRef, watch } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { useElementResizeObserver } from '@/composables/ui/useElementResizeObserver';
import { useKeyboardRouter } from '@/composables/ui/useKeyboardRouter';
import {
  computeDirectionalOrbitPositions,
  shouldShowOrbitTravelButtons,
  type HudViewportBounds,
  type OrbitGroupPosition,
  type OrbitLayoutResult,
  type ScreenPoint
} from '@/logic/adventure/hudOrbitPosition';
import { useUIStore } from '@/stores/ui';
import type { AdventureCardinalDirection } from '@/types/world/adventure';
import type { AdventureAdjacentButtonInfo } from '@/types/world/continentAdventureTypes';

const props = defineProps<{
  readonly adjacentButtons: readonly AdventureAdjacentButtonInfo[];
  readonly visible: boolean;
  readonly playerScreenPos?: ScreenPoint | null;
  readonly viewportBounds?: HudViewportBounds | null;
  readonly cameraZoom?: number | null;
  readonly playerHalfWidthPx?: number | null;
  readonly playerHalfHeightPx?: number | null;
  readonly dockTopPx?: number | null;
}>();

const emit = defineEmits<{
  'travel-adjacent': [targetNodeId: DisplayText];
}>();

const ORBIT_DIRECTION_CLASSES = ['north', 'south', 'west', 'east'] as const;
type OrbitDirectionClass = (typeof ORBIT_DIRECTION_CLASSES)[number];

interface DirectionGroupMeta {
  readonly direction: AdventureCardinalDirection;
  readonly className: OrbitDirectionClass;
  readonly iconAfterLabel: boolean;
}

interface DirectionalOrbitGroup {
  readonly direction: AdventureCardinalDirection;
  readonly className: OrbitDirectionClass;
  readonly iconAfterLabel: boolean;
  readonly buttons: readonly AdventureAdjacentButtonInfo[];
  readonly style: {
    readonly left: string;
    readonly top: string;
    readonly transform: string;
  };
}

const DIRECTION_GROUPS_META: readonly DirectionGroupMeta[] = [
  { direction: 'N', className: 'north', iconAfterLabel: false },
  { direction: 'S', className: 'south', iconAfterLabel: false },
  { direction: 'W', className: 'west', iconAfterLabel: false },
  { direction: 'E', className: 'east', iconAfterLabel: true }
];

const orbitNavRef = useTemplateRef<HTMLElement>('orbitNavRef');
const navOriginX = shallowRef<number>(0);
const navOriginY = shallowRef<number>(0);

function measureNavOrigin(): void {
  const navRect = orbitNavRef.value?.getBoundingClientRect() ?? null;
  navOriginX.value = navRect && Number.isFinite(navRect.left) ? navRect.left : 0;
  navOriginY.value = navRect && Number.isFinite(navRect.top) ? navRect.top : 0;
}

useElementResizeObserver(orbitNavRef, measureNavOrigin);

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

const showOrbitNav = computed<boolean>(
  () => props.visible && shouldShowOrbitTravelButtons(props.cameraZoom)
);

function resolveArrowDirection(key: string): AdventureCardinalDirection | null {
  switch (key) {
    case 'ArrowUp':
      return 'N';
    case 'ArrowDown':
      return 'S';
    case 'ArrowLeft':
      return 'W';
    case 'ArrowRight':
      return 'E';
    default:
      return null;
  }
}

const selectedNeighborId = ref<DisplayText | null>(null);
const uiStore = useUIStore();
const { registerKeyboardHandler, activeContext } = useKeyboardRouter();

function killFocusRingTweens(): void {
  const root = orbitNavRef.value;
  if (!root) return;
  const rings = root.querySelectorAll('.kb-focus-ring');
  if (rings.length > 0) gsap.killTweensOf(rings);
}

watch(
  [() => props.adjacentButtons, showOrbitNav, activeContext, () => uiStore.isTouchDevice],
  ([, visible, ctx, isTouch]) => {
    if (!visible || ctx !== 'overworld' || isTouch) {
      selectedNeighborId.value = null;
      return;
    }
    if (
      selectedNeighborId.value !== null &&
      !props.adjacentButtons.some((b) => b.id === selectedNeighborId.value)
    ) {
      selectedNeighborId.value = null;
    }
  }
);

const FOCUS_RING_PULSE_DUR_SEC = 0.55;

watch(selectedNeighborId, async (nextId) => {
  killFocusRingTweens();
  if (!nextId) return;
  const prefersReducedMotion =
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReducedMotion) return;
  await nextTick();
  if (selectedNeighborId.value !== nextId) return;
  const root = orbitNavRef.value;
  if (!root) return;
  const escapedId =
    typeof globalThis.CSS?.escape === 'function' ? globalThis.CSS.escape(nextId) : nextId;
  const ring = root.querySelector(`#btn-neighbor-${escapedId} .kb-focus-ring`);
  if (!ring) return;
  gsap.fromTo(
    ring,
    { scale: 0.94, opacity: 0.75 },
    {
      scale: 1.03,
      opacity: 1,
      duration: FOCUS_RING_PULSE_DUR_SEC,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut'
    }
  );
});

onUnmounted(() => {
  killFocusRingTweens();
});

registerKeyboardHandler('overworld', (e: KeyboardEvent): boolean => {
  if (!showOrbitNav.value || uiStore.isTouchDevice) return false;

  const dir = resolveArrowDirection(e.key);
  if (dir) {
    const groupButtons = adjacentBuckets.value[dir];
    const pool = groupButtons;
    if (pool.length === 0) return false;

    const currentIdx = pool.findIndex((b) => b.id === selectedNeighborId.value);
    const nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % pool.length;
    const nextBtn = pool[nextIdx];
    if (nextBtn) selectedNeighborId.value = nextBtn.id;
    return true;
  }

  if (e.key === ' ' && selectedNeighborId.value !== null) {
    const target = props.adjacentButtons.find((b) => b.id === selectedNeighborId.value);
    if (!target) return true;
    if (target.isLocked) {
      uiStore.notify(getButtonTitle(target), '🔒');
      return true;
    }
    const targetId = target.id;
    selectedNeighborId.value = null;
    emit('travel-adjacent', targetId);
    return true;
  }

  return false;
});

const orbitLayout = computed<OrbitLayoutResult>(() => {
  const buckets = adjacentBuckets.value;
  const ox = navOriginX.value;
  const oy = navOriginY.value;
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
  const localDockTopPx =
    typeof props.dockTopPx === 'number' && Number.isFinite(props.dockTopPx) && props.dockTopPx > 0
      ? Math.round(props.dockTopPx - oy)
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
    dockTopPx: localDockTopPx,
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
      iconAfterLabel: meta.iconAfterLabel,
      buttons,
      style: formatOrbitGroupStyle(positions[meta.direction])
    });
  }
  return groups;
});

function formatCompactDestinationName(rawName: DisplayText): string {
  const separatorIdx = rawName.indexOf('·');
  const trimmed = separatorIdx > 0 ? rawName.slice(0, separatorIdx).trim() : rawName.trim();
  return trimmed.replace(/^Ciudad\s+/i, 'Cd. ').replace(/^Pueblo\s+/i, 'P. ');
}

function getButtonTitle(btn: AdventureAdjacentButtonInfo): string {
  if (btn.isLocked && btn.requiresHm) return `Requiere ${btn.requiresHm}`;
  return `Viajar hacia ${btn.discovered ? btn.name : 'Zona Desconocida'}`;
}
</script>

<template>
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
        :class="{
          'is-sea': btn.isSeaRoute,
          'is-locked': btn.isLocked,
          'is-kb-selected': !uiStore.isTouchDevice && btn.id === selectedNeighborId
        }"
        :title="getButtonTitle(btn)"
        :aria-label="getButtonTitle(btn)"
        @click="emit('travel-adjacent', btn.id)"
      >
        <span
          v-if="!uiStore.isTouchDevice && btn.id === selectedNeighborId"
          class="kb-focus-ring"
          aria-hidden="true"
        />
        <span v-if="!group.iconAfterLabel" class="pokedex-plate-badge-circle" aria-hidden="true">
          <span class="pokedex-plate-chevron" :class="`is-${group.className}`" />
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
          <span class="pokedex-plate-chevron" :class="`is-${group.className}`" />
        </span>
      </button>
    </div>
  </nav>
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
      inline-size: 6px;
      block-size: 6px;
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
      inline-size: 5px;
      block-size: 5px;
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
  position: relative;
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

  &.is-kb-selected {
    background: color-mix(in sRGB, var(--slate-900) 88%, var(--yellow) 12%);
    border-color: var(--yellow);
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
  inline-size: 7px;
  block-size: 7px;
  border-block-start: 2.5px solid currentColor;
  border-inline-end: 2.5px solid currentColor;

  &.is-north {
    transform: Translatey(2px) Rotate(-45deg);
  }

  &.is-south {
    transform: Translatey(-2px) Rotate(135deg);
  }

  &.is-west {
    transform: Translatex(1px) Rotate(-135deg);
  }

  &.is-east {
    transform: Translatex(-1px) Rotate(45deg);
  }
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

.kb-focus-ring {
  position: absolute;
  border: 2px solid var(--yellow);
  border-radius: inherit;
  inset: -4px;
  pointer-events: none;
}
</style>
