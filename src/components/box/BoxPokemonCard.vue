<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, inject, ref, watch, onUnmounted, type Ref } from 'vue';

import PVGenderBadge from '@/components/common/PVGenderBadge.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import PVSpriteFX from '@/components/common/PVSpriteFX.vue';
import PVTooltip from '@/components/common/PVTooltip.vue';
import FriendshipSealBadge from '@/components/pokemon/FriendshipSealBadge.vue';
import { resolveCardStatusIndicators } from '@/components/pokemon/pokemonDisplayCardHelper';
import PokemonTypePills from '@/components/shared/PokemonTypePills.vue';
import UnifiedBadgePill from '@/components/shared/UnifiedBadgePill.vue';
import { PERCENT_BASE_MULTIPLIER } from '@/logic/constants/gameplay';
import { getPokemonVisualBadges } from '@/logic/constants/tags';
import { getFieldPassiveBadges } from '@/logic/pokemon/pokemonFieldAbilities';
import { calculateTotalPower } from '@/logic/pokemon/pokemonUtils';
import { calculateTotalIVs } from '@/logic/pokemon/statsMath';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';
import type { ComponentPillSize } from '@/types/system/game';

import {
  resolveBoxCardClasses,
  resolveHpRatio,
  resolveStatColor,
  resolveBoxTierInfo,
  resolveComputedTypePillSize,
  resolveCardAuraClass
} from './boxPokemonCardHelper';

const uiStore = useUIStore();

const props = withDefaults(
  defineProps<{
    pokemon: Pokemon;
    index: number;
    isSelected?: boolean;
    isKbSelected?: boolean;
    selectionType?: string | null;
    isFastMode?: boolean;
    hideStats?: boolean;
    typePillSize?: ComponentPillSize;
  }>(),
  {
    isSelected: false,
    isKbSelected: false,
    selectionType: null,
    isFastMode: false,
    hideStats: false,
    typePillSize: 'sm'
  }
);

const isModalFast =
  inject<Ref<boolean> | null>('isModalFastMode', null) ??
  inject<Ref<boolean> | null>('isModalPerformanceMode', null);
const isFastActive = computed(() => {
  if (props.isFastMode || uiStore.isSimplifiedModalsMode) return true;

  if (isModalFast !== null) {
    return isModalFast.value;
  }
  return uiStore.isFastMode;
});

const cardEmit = defineEmits<(e: 'click', event: MouseEvent, index: number) => void>();

const visualBadges = computed(() => (props.pokemon ? getPokemonVisualBadges(props.pokemon) : []));
const numBadges = computed(() => visualBadges.value.length);
const tierInfo = computed(() => resolveBoxTierInfo(props.pokemon));
const spriteUrl = computed(() =>
  props.pokemon
    ? getAssetUrl(ASSET_TYPES.POKEMON, props.pokemon.id, {
        isShiny: props.pokemon.isShiny
      })
    : ''
);

const hpRatio = computed(() => resolveHpRatio(props.pokemon?.hp, props.pokemon?.maxHp));
const statColor = computed(() => resolveStatColor(hpRatio.value));

const totalIvs = computed(() => {
  if (props.hideStats || !props.pokemon) return 0;
  return calculateTotalIVs(props.pokemon.ivs);
});

const totalPower = computed(() => {
  if (props.hideStats || !props.pokemon) return 0;
  return calculateTotalPower(props.pokemon);
});

const fieldPassive = computed(() => (props.pokemon ? getFieldPassiveBadges(props.pokemon) : null));
const statusIndicators = computed(() =>
  props.pokemon ? resolveCardStatusIndicators(props.pokemon, fieldPassive.value) : []
);

const computedTypePillSize = computed(() =>
  resolveComputedTypePillSize(props.pokemon, props.typePillSize)
);
const auraClass = computed(() => resolveCardAuraClass(props.pokemon?.aura, isFastActive.value));

const cardClasses = computed(() =>
  resolveBoxCardClasses({
    isSelected: props.isSelected,
    selectionType: props.selectionType,
    numBadges: numBadges.value,
    isFastActive: isFastActive.value,
    isPremium: tierInfo.value.isPremium,
    pokemon: props.pokemon
  })
);

const handleSpriteError = (e: Event): void => {
  (e.target as HTMLImageElement).style.display = 'none';
};

// --- ANIMACIONES DE GSAP ---
const animatedHpRatio = ref(hpRatio.value);
watch(
  hpRatio,
  (newVal) => {
    gsap.to(animatedHpRatio, {
      value: newVal,
      duration: 0.3,
      ease: 'power2.out'
    });
  },
  { immediate: true }
);

const hpFillWidthPercent = computed(() => `${animatedHpRatio.value * PERCENT_BASE_MULTIPLIER}%`);

const selectedBorderRef = ref<HTMLElement | null>(null);
const checkBoxRef = ref<HTMLElement | null>(null);
let borderPulseTween: gsap.core.Tween | null = null;
let checkBoxTween: gsap.core.Tween | null = null;

const startBorderPulse = (): void => {
  if (borderPulseTween) borderPulseTween.kill();
  if (!selectedBorderRef.value) return;
  borderPulseTween = gsap.fromTo(
    selectedBorderRef.value,
    { opacity: 0.3 },
    {
      opacity: 0.8,
      duration: 1.0,
      yoyo: true,
      repeat: -1,
      ease: 'sine.inOut'
    }
  );
};

const stopBorderPulse = (): void => {
  if (borderPulseTween) {
    borderPulseTween.kill();
    borderPulseTween = null;
  }
};

const animateCheckBox = (isSelected: boolean): void => {
  if (checkBoxTween) checkBoxTween.kill();
  if (!checkBoxRef.value) return;

  if (isSelected) {
    checkBoxTween = gsap.fromTo(
      checkBoxRef.value,
      { scale: 1, boxShadow: 'none' },
      {
        scale: 1.1,
        boxShadow: '0 0 15px rgba(239, 68, 68, 0.5)',
        duration: 0.2,
        ease: 'back.out(1.7)'
      }
    );
  } else {
    checkBoxTween = gsap.to(checkBoxRef.value, {
      scale: 1,
      boxShadow: 'none',
      duration: 0.2,
      ease: 'power2.out'
    });
  }
};

watch(
  () => props.isSelected,
  (newVal) => {
    if (newVal) {
      gsap.delayedCall(0, startBorderPulse);
      gsap.delayedCall(0, () => animateCheckBox(true));
    } else {
      stopBorderPulse();
      gsap.delayedCall(0, () => animateCheckBox(false));
    }
  },
  { immediate: true }
);

onUnmounted(() => {
  stopBorderPulse();
  if (checkBoxTween) checkBoxTween.kill();
});
</script>

<template>
  <div
    id="box-pokemon-card-div-1"
    data-kb-grid-card="true"
    :class="[cardClasses, { 'is-kb-selected': !uiStore.isTouchDevice && props.isKbSelected }]"
    :style="{
      '--tier-color': tierInfo.color,
      '--tier-color-rgb': tierInfo.rgb
    }"
    role="button"
    tabindex="0"
    @click.stop="cardEmit('click', $event, props.index)"
  >
    <div class="top-right-column">
      <div
        class="tier-badge m-badge-tier"
        :style="{ color: tierInfo.color, background: tierInfo.bg }"
      >
        {{ tierInfo.tier }}
      </div>

      <!-- Indicadores de Estado -->
      <div class="card-status-indicators">
        <FriendshipSealBadge :friendship="props.pokemon?.friendship" size="sm" />
        <PVTooltip
          v-for="indicator in statusIndicators"
          :key="indicator.key"
          :title="indicator.title"
          :description="indicator.description"
        >
          <div :class="['status-indicator', indicator.cssClass]">
            <span class="emoji">{{ indicator.icon }}</span>
          </div>
        </PVTooltip>
      </div>
    </div>

    <!-- Píldora de Insignias Centralizada -->
    <UnifiedBadgePill :pokemon="props.pokemon" size="sm" />

    <!-- Sprite Section -->
    <div class="box-sprite-wrapper">
      <div
        v-if="props.pokemon.isIllegal"
        class="box-illegal-danger-badge"
        :title="props.pokemon.illegalReasons?.join('\n') || 'Pokémon Ilegal'"
      >
        <PVIcon name="warning" :size="32" class="danger-icon" />
        <span class="danger-label">ILEGAL</span>
      </div>
      <PVSpriteFX
        v-else
        :is-shiny="props.pokemon.isShiny"
        :is-guardian="props.pokemon.isGuardian"
        :sparkle-count="5"
        :sprite-scale="1.3"
        :enabled="!isFastActive"
      >
        <img
          :src="spriteUrl"
          class="box-card-sprite"
          :class="[auraClass]"
          alt="pokemon"
          width="32"
          height="32"
          loading="lazy"
          decoding="async"
          @error="handleSpriteError"
        />
      </PVSpriteFX>
    </div>

    <!-- Info Footer -->
    <div class="card-info">
      <div class="box-pokemon-name-row">
        <span
          class="box-pokemon-name"
          :class="{ 'is-species': !props.pokemon.nickname, 'is-nickname': props.pokemon.nickname }"
          >{{ props.pokemon.nickname || props.pokemon.name }}</span
        >
        <span v-if="props.pokemon.nickname" class="box-pokemon-species-sub">{{
          props.pokemon.name
        }}</span>
      </div>
      <PokemonTypePills :pokemon="props.pokemon" :size="computedTypePillSize" class="box-types" />
      <div class="stats-column">
        <div class="level-gender-row">
          <div class="m-badge-level">Nv. {{ props.pokemon.level }}</div>
          <PVGenderBadge v-if="props.pokemon.gender" :gender="props.pokemon.gender" size="mini" />
        </div>
        <div v-if="!props.hideStats" class="m-badge-iv">IV {{ totalIvs }}</div>
        <PVTooltip
          v-if="!props.hideStats"
          title="PODER TOTAL"
          description="Suma de estadísticas base, IVs genéticos y bonificación de EVs (4 EVs = 1 IV)."
          position="top"
        >
          <div class="m-badge-tot">TOT {{ totalPower }}</div>
        </PVTooltip>
      </div>

      <!-- HP Mini Bar -->
      <div class="hp-bar-mini">
        <div
          class="hp-fill"
          :style="{
            width: hpFillWidthPercent,
            background: statColor
          }"
        />
      </div>
    </div>

    <!-- Selection Indicator (Inventory Style) -->
    <div v-if="props.selectionType" class="selection-check">
      <div ref="checkBoxRef" class="check-box" :class="{ checked: props.isSelected }">
        <svg
          v-if="props.isSelected"
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="4"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="checkmark-svg"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </div>
    </div>

    <!-- Borde de selección animado con GSAP -->
    <div v-if="props.isSelected" ref="selectedBorderRef" class="selected-border-pulse" />
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.box-pokemon-card {
  @include premium-card-hover(var(--tier-color, #1e293b), 1.02, -4px);
  @include pokemon-card-standard(20px);

  transform: Translatez(0);
  border-color: var(--tier-color, Rgb(255 255 255 / 15%));

  &.is-kb-selected {
    outline: 2px solid var(--yellow);
    outline-offset: -2px;
    box-shadow: var(--shadow-glow-yellow-sm);
  }

  &.is-premium-tier {
    @include pokemon-card-premium-tier;
  }

  &.is-on-mission,
  &.is-on-event,
  &.is-busy {
    .box-card-sprite {
      opacity: 0.6;
      will-change: transform, filter, opacity;
      filter: Grayscale(1);
    }
    .card-info {
      opacity: 0.8;
      will-change: transform, filter, opacity;
      filter: Grayscale(0.5);
    }
  }

  .top-right-column {
    position: absolute;
    top: 6px;
    right: 6px;
    z-index: calc(var(--z-low) + 5);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-xs;
    pointer-events: auto;

    .tier-badge {
      position: static !important;
    }

    .card-status-indicators {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: $spacing-2xs;
      margin-top: 2px;
    }
  }

  :deep(.unified-badge-pill) {
    z-index: calc(var(--z-low) + 5);
    pointer-events: auto;
  }

  .box-sprite-wrapper {
    position: relative;
    display: flex;
    justify-content: center;
    align-items: center;
    width: 100%;
    min-height: 64px;
    flex: 1 1 auto;
    overflow: visible;
    pointer-events: none;

    :deep(.pv-fx-wrapper) {
      display: flex;
      justify-content: center;
      align-items: center;
      overflow: visible;
      pointer-events: none;
    }

    :deep(.pv-fx-sprite-layer) {
      display: flex;
      justify-content: center;
      align-items: center;
      overflow: visible;
      pointer-events: none;
    }

    :deep(.box-card-sprite) {
      width: 83px !important;
      min-width: 83px !important;
      max-width: none !important;
      height: 83px !important;
      min-height: 83px !important;
      max-height: none !important;
      object-fit: contain;
      pointer-events: none;
    }
  }

  // --- FAST / PERFORMANCE MODE OVERRIDES ---
  &.fast-mode,
  &.performance-mode {
    will-change: auto;

    &:hover {
      filter: Brightness(1.1);
      &::before {
        opacity: 0 !important;
      }

      :deep(.box-card-sprite) {
        transform: Translatey(-4px);
      }
    }

    &.selected {
      background: Rgb(var(--tier-color-rgb), 0.2) !important;
      border-color: var(--tier-color) !important;
      box-shadow: none !important;

      &:hover {
        background: Rgb(var(--tier-color-rgb), 0.3) !important;
        box-shadow: none !important;
      }
    }
  }

  .selected-border-pulse {
    position: absolute;
    z-index: var(--z-low);
    border: 2px solid var(--red);
    border-radius: inherit;
    inset: 0;
    pointer-events: none;
  }

  .box-illegal-danger-badge {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    width: 48px;
    height: 48px;
    border: 2px dashed var(--red-light);
    border-radius: $radius-md;
    background: Rgb(239 68 68 / 20%);

    .danger-icon {
      font-size: var(--font-22);
      line-height: 1;
    }

    .danger-label {
      color: var(--rose);
      font-size: var(--font-9);
      font-weight: $font-weight-black;
      letter-spacing: 0.5px;
      margin-top: 1px;
    }
  }
}
</style>
