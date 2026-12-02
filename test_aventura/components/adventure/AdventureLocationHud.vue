<script setup lang="ts">
/**
 * test_aventura/components/adventure/AdventureLocationHud.vue
 *
 * SCREEN-EDGE LARGE DIRECTIONAL ARROWS + COMPACT BOTTOM ACTION BAR + CONTINUOUS HUNT CONTROLS
 *
 * Restores the classic Croquis Kanto ergonomics on real 32px/tile GBA worlds:
 *   - Large N / S / W / E directional buttons anchored flush against the 4 viewport edges.
 *   - Compact bottom bar showing current location, tall-grass `🌿 Cazar` button (when available),
 *     `🔍 Explorar`, and city building quick shortcuts.
 *   - Dedicated active-hunt floating bar with `🛑 Detener Caza` while Red searches tall grass.
 */

import type { DisplayText } from '@francogp/auditor';
import { computed } from 'vue';

import type {
  AdventureAdjacentButtonInfo,
  AdventureBuildingHotspot,
  AdventureHuntSurface,
  AdventureWorldNode,
  BuildingInteractionEvent
} from '../../types/adventure/continentAdventureTypes.ts';

const props = defineProps<{
  readonly currentNode: AdventureWorldNode | null;
  readonly adjacentButtons: readonly AdventureAdjacentButtonInfo[];
  readonly buildingHotspots: readonly AdventureBuildingHotspot[];
  readonly visible: boolean;
  readonly hasSurf: boolean;
  readonly isHunting: boolean;
  readonly activeHuntSurface: AdventureHuntSurface | null;
  readonly isStoppingHunt: boolean;
  readonly huntStepsCount: number;
}>();

const emit = defineEmits<{
  (e: 'explore'): void;
  (e: 'hunt-wild', surface: AdventureHuntSurface): void;
  (e: 'stop-hunt'): void;
  (e: 'travel-adjacent', targetNodeId: DisplayText): void;
  (e: 'building-interact', payload: BuildingInteractionEvent): void;
}>();

interface DirectionalArrowGroup {
  readonly className: 'north' | 'south' | 'west' | 'east';
  readonly arrowIcon: string;
  readonly iconAfterLabel: boolean;
  readonly buttons: readonly AdventureAdjacentButtonInfo[];
}

const DIRECTION_GROUPS_META: readonly {
  readonly direction: 'N' | 'S' | 'W' | 'E';
  readonly className: 'north' | 'south' | 'west' | 'east';
  readonly arrowIcon: string;
  readonly iconAfterLabel: boolean;
}[] = [
  { direction: 'N', className: 'north', arrowIcon: '⬆️', iconAfterLabel: false },
  { direction: 'S', className: 'south', arrowIcon: '⬇️', iconAfterLabel: false },
  { direction: 'W', className: 'west', arrowIcon: '⬅️', iconAfterLabel: false },
  { direction: 'E', className: 'east', arrowIcon: '➡️', iconAfterLabel: true }
];

const directionalSideGroups = computed<readonly DirectionalArrowGroup[]>(() =>
  DIRECTION_GROUPS_META.filter((meta) => meta.direction !== 'S')
    .map((meta) => ({
      className: meta.className,
      arrowIcon: meta.arrowIcon,
      iconAfterLabel: meta.iconAfterLabel,
      buttons: props.adjacentButtons.filter((b) => b.direction === meta.direction)
    }))
    .filter((g) => g.buttons.length > 0)
);

const southDirectionGroup = computed<DirectionalArrowGroup | null>(() => {
  const meta = DIRECTION_GROUPS_META.find((m) => m.direction === 'S')!;
  const buttons = props.adjacentButtons.filter((b) => b.direction === 'S');
  if (buttons.length === 0) return null;
  return {
    className: meta.className,
    arrowIcon: meta.arrowIcon,
    iconAfterLabel: meta.iconAfterLabel,
    buttons
  };
});

function emitBuildingClick(hotspot: AdventureBuildingHotspot): void {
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

const canHuntGrass = computed<boolean>(() => {
  const node = props.currentNode;
  if (!node || !node.hasTallGrass) return false;
  return !node.isOnWater || props.hasSurf;
});

const canHuntWater = computed<boolean>(() => {
  const node = props.currentNode;
  if (!node || !node.hasWaterHunt) return false;
  return props.hasSurf;
});

const parkedSubtitleText = computed<string>(() => {
  if (canHuntGrass.value && canHuntWater.value) {
    return 'Hierba alta y agua cerca · Elige Hierba, Surf o una flecha';
  }
  if (canHuntGrass.value) {
    return 'Hay hierba alta cerca · Toca Cazar o una flecha';
  }
  if (canHuntWater.value && props.buildingHotspots.length > 0) {
    return 'Toca un edificio, Surf o una flecha de borde';
  }
  if (canHuntWater.value) {
    return 'Hay agua navegable cerca · Toca Surf o una flecha';
  }
  if (props.buildingHotspots.length > 0) {
    return 'Toca un edificio o una flecha de borde';
  }
  return 'Toca una flecha de borde o aleja el mapa para viaje largo';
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
          <span class="emoji">{{ props.activeHuntSurface === 'water' ? '🌊' : '🌿' }}</span>
          <span>
            {{ props.activeHuntSurface === 'water' ? 'Surfeando en' : 'Cazando en' }}
            {{ props.currentNode.name }}
          </span>
        </h2>
        <p class="adventure-hud-subtitle">
          {{
            props.isStoppingHunt
              ? 'Volviendo al punto de partida...'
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
        <span class="emoji">🛑</span>
        <span>Detener Caza</span>
      </button>
    </section>
  </div>

  <!-- Parked Mode: Screen-Edge Large Directional Arrows + Non-Overlapping Bottom Action Dock -->
  <div v-else-if="props.visible && props.currentNode" class="adventure-parked-hud-root">
    <nav class="fixed-navigation-arrows" aria-label="Rutas adyacentes">
      <div
        v-for="group in directionalSideGroups"
        :key="group.className"
        class="nav-arrow-group"
        :class="group.className"
      >
        <button
          v-for="btn in group.buttons"
          :id="`btn-neighbor-${btn.id}`"
          :key="btn.id"
          v-gsap-hover="'button'"
          type="button"
          class="nav-arrow-btn"
          :class="{ 'is-sea': btn.isSeaRoute, 'is-locked': btn.isLocked }"
          :title="getButtonTitle(btn)"
          @click="emit('travel-adjacent', btn.id)"
        >
          <span v-if="!group.iconAfterLabel" class="emoji nav-arrow-icon">{{
            group.arrowIcon
          }}</span>
          <span class="nav-arrow-label">{{
            btn.discovered ? formatCompactDestinationName(btn.name) : '???'
          }}</span>
          <span v-if="btn.isLocked" class="emoji nav-arrow-badge">🔒</span>
          <span v-else-if="btn.isSeaRoute" class="emoji nav-arrow-badge">🌊</span>
          <span v-if="group.iconAfterLabel" class="emoji nav-arrow-icon">{{
            group.arrowIcon
          }}</span>
        </button>
      </div>
    </nav>

    <div class="adventure-bottom-dock">
      <nav
        v-if="southDirectionGroup"
        class="nav-arrow-group south"
        aria-label="Rutas adyacentes hacia el sur"
      >
        <button
          v-for="btn in southDirectionGroup.buttons"
          :id="`btn-neighbor-${btn.id}`"
          :key="btn.id"
          v-gsap-hover="'button'"
          type="button"
          class="nav-arrow-btn"
          :class="{ 'is-sea': btn.isSeaRoute, 'is-locked': btn.isLocked }"
          :title="getButtonTitle(btn)"
          @click="emit('travel-adjacent', btn.id)"
        >
          <span class="emoji nav-arrow-icon">{{ southDirectionGroup.arrowIcon }}</span>
          <span class="nav-arrow-label">{{
            btn.discovered ? formatCompactDestinationName(btn.name) : '???'
          }}</span>
          <span v-if="btn.isLocked" class="emoji nav-arrow-badge">🔒</span>
          <span v-else-if="btn.isSeaRoute" class="emoji nav-arrow-badge">🌊</span>
        </button>
      </nav>

      <section
        id="adventure-location-hud"
        class="adventure-location-hud"
        aria-label="Panel de ubicación actual"
      >
        <div class="adventure-hud-top-row">
          <div class="adventure-hud-identity">
            <h2 class="adventure-hud-title">
              <span class="emoji">📍</span>
              <span>{{ props.currentNode.name }}</span>
            </h2>
            <p class="adventure-hud-subtitle">
              {{ parkedSubtitleText }}
            </p>
          </div>

          <div class="adventure-hud-actions">
            <button
              v-if="canHuntGrass"
              id="btn-hud-hunt"
              v-gsap-hover="'button'"
              type="button"
              class="adventure-hud-action-btn is-hunt"
              @click="emit('hunt-wild', 'tall_grass')"
            >
              <span class="emoji">🌿</span>
              <span>{{ canHuntWater ? 'Hierba' : 'Cazar' }}</span>
            </button>

            <button
              v-if="canHuntWater"
              id="btn-hud-hunt-water"
              v-gsap-hover="'button'"
              type="button"
              class="adventure-hud-action-btn is-hunt-water"
              @click="emit('hunt-wild', 'water')"
            >
              <span class="emoji">🌊</span>
              <span>Surf</span>
            </button>

            <button
              v-if="!canHuntGrass && !canHuntWater"
              id="btn-hud-explore"
              v-gsap-hover="'button'"
              type="button"
              class="adventure-hud-action-btn is-explore"
              @click="emit('explore')"
            >
              <span class="emoji">🔍</span>
              <span>Explorar</span>
            </button>

            <button
              v-for="hotspot in props.buildingHotspots.slice(0, 3)"
              :id="`btn-hud-building-${hotspot.id}`"
              :key="hotspot.id"
              v-gsap-hover="'button'"
              type="button"
              class="adventure-hud-action-btn is-building"
              :title="`Interactuar con ${hotspot.label}`"
              @click="emitBuildingClick(hotspot)"
            >
              <span class="emoji">{{ hotspot.icon }}</span>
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

.adventure-parked-hud-root {
  pointer-events: none;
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
  padding: clamp(0.55rem, 1.25dvh, 0.95rem) clamp(0.85rem, 2dvw, 1.5rem);
  border: 2px solid color-mix(in sRGB, var(--slate-400) 40%, transparent);
  border-radius: $radius-2xl;
  background-color: color-mix(in sRGB, var(--slate-900) 93%, transparent);
  inline-size: min(94dvw, clamp(20rem, 72dvw, 56rem));
  pointer-events: auto;
  backdrop-filter: Blur(10px);
  box-shadow: var(--shadow-2xl);

  &.is-hunt-bar {
    border-color: var(--emerald-400);

    &.is-water-hunt {
      border-color: var(--sky);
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
  gap: $spacing-2xs;
  margin: 0;
  color: var(--white);
  font-size: clamp(0.92rem, 0.82rem + 0.42dvw, 1.25rem);
  font-weight: $font-weight-black;
  line-height: 1.2;
  letter-spacing: 0.02em;
}

.adventure-hud-subtitle {
  margin: 0;
  color: var(--gray);
  font-size: clamp(0.72rem, 0.66rem + 0.25dvw, 0.92rem);
  font-weight: $font-weight-semibold;
  line-height: 1.25;
}

.adventure-hud-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: clamp(0.4rem, 1dvw, 0.7rem);
}

.adventure-hud-action-btn {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: clamp(0.3rem, 0.7dvw, 0.5rem);
  padding: clamp(0.42rem, 0.85dvh, 0.65rem) clamp(0.8rem, 1.6dvw, 1.25rem);
  border: 1.5px solid color-mix(in sRGB, var(--slate-400) 45%, transparent);
  border-radius: $radius-xl;
  background-color: var(--slate-800);
  color: var(--white);
  font-size: clamp(0.82rem, 0.74rem + 0.34dvw, 1rem);
  font-weight: $font-weight-extrabold;
  min-block-size: clamp(2.75rem, 5dvh, 3.05rem);
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  &.is-explore {
    background-color: var(--red-600);
    border-color: var(--red-light);
  }

  &.is-hunt {
    background-color: var(--emerald-500);
    color: var(--darker);
    border-color: var(--emerald-400);
  }

  &.is-hunt-water {
    background-color: var(--sky);
    color: var(--darker);
    border-color: var(--blue-300);
  }

  &.is-stop-hunt {
    background-color: var(--red-600);
    border-color: var(--red-light);
  }

  &.is-building {
    background-color: var(--sky-dark);
    border-color: var(--sky);
  }
}

.nav-arrow-btn {
  @media (width < 640px) {
    min-inline-size: 44px;
    min-block-size: 44px;
  }

  &.is-sea {
    color: var(--blue-300);
    border-color: var(--sky);
  }

  &.is-locked {
    color: var(--gray);
    border-color: var(--red-600);
  }
}
</style>
