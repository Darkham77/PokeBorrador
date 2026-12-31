<script setup lang="ts">
import gsap from 'gsap';
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';

import DaycareBerryAccelerator from '@/components/breeding/DaycareBerryAccelerator.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import PVTooltip from '@/components/common/PVTooltip.vue';
import { COMPAT_TEXT } from '@/data/breeding/breedingConstants';
import { calculateBreedingCost } from '@/logic/breeding/breedingEngine';
import { getGeneticsForecast, type GeneticsForecast } from '@/logic/breeding/breedingInheritance';
import { EGG_WAREHOUSE_MAX_CAPACITY } from '@/logic/constants/gameplay';
import { getVigor } from '@/logic/pokemon/pokemonVigorHelper';
import { STAT_SHORT_NAMES_ES } from '@/logic/pokemon/statsMath';
import { formatCurrency } from '@/logic/utils/formatters';
import { getServerTime } from '@/logic/utils/timeUtils';
import { useBreedingStore } from '@/stores/breeding';
import { isEggSpeciesEligible } from '@/stores/breeding/breedingStoreHelpers';
import { usePlayerClassStore } from '@/stores/player/playerClass';

const TIMER_POLL_INTERVAL_SEC = 1;

withDefaults(defineProps<{ readOnly?: boolean }>(), {
  readOnly: false
});

const breedingStore = useBreedingStore();
const classStore = usePlayerClassStore();

const heartRef = ref<HTMLElement | null>(null);
let pulseTween: gsap.core.Tween | null = null;
let timerCall: gsap.core.Tween | null = null;

const startPulse = (): void => {
  if (pulseTween) return;
  if (!heartRef.value) return;

  gsap.set(heartRef.value, {
    scale: 1.0,
    opacity: 1,
    filter: 'grayscale(0%) drop-shadow(0 0 0px rgba(239, 68, 68, 0))'
  });

  pulseTween = gsap.to(heartRef.value, {
    scale: 1.2,
    filter: 'grayscale(0%) drop-shadow(0 0 15px rgba(239, 68, 68, 0.65))',
    duration: 1.0,
    repeat: -1,
    yoyo: true,
    ease: 'power1.inOut'
  });
};

const stopPulse = (): void => {
  if (pulseTween) {
    pulseTween.kill();
    pulseTween = null;
  }
  if (heartRef.value) {
    gsap.set(heartRef.value, {
      scale: 1.0,
      opacity: 0.1,
      filter: 'grayscale(100%) drop-shadow(0 0 0px rgba(239, 68, 68, 0))'
    });
  }
};

const isCompatible = computed(() => {
  return (breedingStore.compatibility?.level ?? 0) > 0;
});

const hasVigor = computed(() => {
  const pA = breedingStore.slots[0]?.pokemon;
  const pB = breedingStore.slots[1]?.pokemon;
  if (!pA || !pB) return false;
  return getVigor(pA) > 0 && getVigor(pB) > 0;
});

const isEligibleSpecies = computed(() => {
  const sp = breedingStore.compatibility?.eggSpecies;
  return sp ? isEggSpeciesEligible(sp) : false;
});

const isActivelyBreeding = computed(() => {
  return (
    breedingStore.isBreeding &&
    isCompatible.value &&
    hasVigor.value &&
    !breedingStore.isWarehouseFull &&
    isEligibleSpecies.value
  );
});

watch(isActivelyBreeding, (active) => {
  if (active) {
    startPulse();
  } else {
    stopPulse();
  }
});

const forecast = computed<GeneticsForecast | null>(() => {
  const pA = breedingStore.slots[0]?.pokemon;
  const pB = breedingStore.slots[1]?.pokemon;
  if (!breedingStore.isBreeding || !pA || !pB) return null;
  return getGeneticsForecast(pA, pB);
});

const geneticsModeLabel = computed(() => {
  const fc = forecast.value;
  if (!fc) return 'Realista (±1-2)';
  const lockedText = fc.lockedStats.map((s) => STAT_SHORT_NAMES_ES[s]).join(', ');
  if (fc.stabilizerActive && lockedText) {
    return `ESTABILIZADA + ${lockedText}`;
  }
  if (fc.stabilizerActive) {
    return 'ESTABILIZADA';
  }
  if (lockedText) {
    return `Fijado: ${lockedText}`;
  }
  return 'Realista (±1-2)';
});

const estimatedCost = computed(() => {
  const pA = breedingStore.slots[0]?.pokemon ?? null;
  const pB = breedingStore.slots[1]?.pokemon ?? null;
  return calculateBreedingCost(pA, pB, classStore.playerClass ?? null);
});

const isCriadorDiscount = computed(() => classStore.playerClass === 'criador');

const compatStyle = computed(() => {
  if (!breedingStore.isBreeding) {
    return { label: 'Deposita 2 Pokémon', color: '#94a3b8' };
  }
  const level = (breedingStore.compatibility?.level ?? 0) as number;
  return (
    (COMPAT_TEXT as Record<number, { label: string; color: string }>)[level] || {
      label: 'Desconocido',
      color: 'gray'
    }
  );
});

const formatMs = (ms: number | null): string => {
  if (!ms) return '--:--';
  const left = Math.max(0, Math.floor((ms - getServerTime()) / 1000));
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;

  if (h > 0) {
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  }
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

// 1Hz GSAP delayedCall loop (avoids 60fps ticker churn)
const displayTime = ref(formatMs(breedingStore.nextEggTime));

const tickTimer = (): void => {
  displayTime.value = formatMs(breedingStore.nextEggTime);

  if (isActivelyBreeding.value && breedingStore.nextEggTime !== null) {
    if (getServerTime() >= breedingStore.nextEggTime) {
      void breedingStore.checkAndGenerateEgg();
    }
  }

  timerCall = gsap.delayedCall(TIMER_POLL_INTERVAL_SEC, tickTimer);
};

watch(
  () => breedingStore.nextEggTime,
  (val) => {
    displayTime.value = formatMs(val);
  }
);

onMounted(() => {
  if (isActivelyBreeding.value) {
    startPulse();
  } else {
    stopPulse();
  }
  tickTimer();
});

onUnmounted(() => {
  stopPulse();
  if (timerCall) {
    timerCall.kill();
    timerCall = null;
  }
});

const getCompatEmoji = (label: string): string => {
  if (!label) return '';
  const emojiRegex =
    /^([\u2700-\u27BF]|[\uE000-\uF8FF]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|[\u2011-\u26FF]|\uD83E[\uDC00-\uDFFF])/;
  const match = label.match(emojiRegex);
  return match ? match[0] : '';
};

const compatEmoji = computed(() => getCompatEmoji(compatStyle.value.label));
const compatText = computed(() => {
  const emoji = compatEmoji.value;
  return emoji ? compatStyle.value.label.replace(emoji, '').trim() : compatStyle.value.label;
});

const isWarehouseAlert = computed(() => isCompatible.value && breedingStore.isWarehouseFull);
const isExhaustedAlert = computed(
  () => isCompatible.value && !breedingStore.isWarehouseFull && !hasVigor.value
);
const timerAlertText = computed(() => {
  if (isWarehouseAlert.value) {
    return `ALMACÉN LLENO (${breedingStore.warehouseEggs.length}/${EGG_WAREHOUSE_MAX_CAPACITY})`;
  }
  if (isExhaustedAlert.value) {
    return 'CANSADOS (SIN VIGOR)';
  }
  return '';
});

const hasIvBonus = computed(() =>
  Boolean(
    forecast.value && (forecast.value.stabilizerActive || forecast.value.lockedStats.length > 0)
  )
);
const natureLabel = computed(() =>
  forecast.value?.natureGuaranteed ? 'GARANTIZADA' : 'Aleatoria'
);
const masudaLabel = computed(() =>
  forecast.value?.masudaActive ? `ACTIVO (x${forecast.value.shinyMultiplier})` : 'Inactivo'
);
const hasEggMoves = computed(() => (forecast.value?.eggMovesCount ?? 0) > 0);
const eggMovesLabel = computed(() =>
  hasEggMoves.value ? `SÍ (${forecast.value?.eggMovesCount ?? 0})` : 'Ninguno'
);
const formattedEstimatedCost = computed(() => formatCurrency(estimatedCost.value));
</script>

<template>
  <div class="breeding-summary">
    <div class="compat-section">
      <div class="compat-indicator" :style="{ color: compatStyle.color }">
        <div class="compat-label">
          <span v-if="compatEmoji" class="emoji compat-emoji">{{ compatEmoji }}</span>
          <span class="compat-text">{{ compatText }}</span>
        </div>
        <div v-if="breedingStore.isBreeding" class="timer">
          <template v-if="timerAlertText">
            <span v-if="isExhaustedAlert" class="emoji timer-icon font-large">💤</span>
            <PVIcon v-else name="warning" :size="16" class="timer-icon" />
            <span class="timer-alert">{{ timerAlertText }}</span>
          </template>
          <template v-else>
            <PVIcon name="hourglass" :size="16" class="timer-icon" />
            <span>{{ displayTime }}</span>
          </template>
        </div>
      </div>
      <div ref="heartRef" class="heart-fx emoji">❤️</div>

      <DaycareBerryAccelerator v-if="isActivelyBreeding && !readOnly" />
    </div>

    <div v-if="forecast" class="forecast-card">
      <div class="forecast-header">
        <PVIcon name="genetics" :size="16" class="icon" />
        <h4>Pronóstico de Herencia</h4>
      </div>

      <div class="forecast-grid">
        <PVTooltip
          tag="div"
          class="forecast-item"
          :class="{ positive: hasIvBonus }"
          title="GENÉTICA DE IVs"
          description="Herencia realista (85% padres/promedio, 15% salto recesivo, mutación ±1-2). Brazales Recios fijan 1 stat exacto al 100%. Lazo Destino elimina el salto recesivo y la deriva negativa (30/30/40, +0 a +2)."
        >
          <span class="label">Genética IVs:</span>
          <span class="value">{{ geneticsModeLabel }}</span>
        </PVTooltip>

        <PVTooltip
          tag="div"
          class="forecast-item"
          :class="{ active: forecast.natureGuaranteed }"
          title="HERENCIA DE NATURALEZA"
          description="Por defecto, la naturaleza de la cría es aleatoria. Equipar una Piedra Eterna a uno de los padres garantiza transmitir su naturaleza al 100%."
        >
          <span class="label">Naturaleza:</span>
          <span class="value">{{ natureLabel }}</span>
        </PVTooltip>

        <PVTooltip
          tag="div"
          class="forecast-item"
          :class="{ active: forecast.masudaActive }"
          title="MÉTODO MASUDA"
          description="Se activa si los padres tienen distinto entrenador original o región. Multiplica por 1.5 la probabilidad de que la cría sea Shiny."
        >
          <span class="label">Método Masuda:</span>
          <span class="value">{{ masudaLabel }}</span>
        </PVTooltip>

        <PVTooltip
          tag="div"
          class="forecast-item"
          :class="{ positive: hasEggMoves }"
          title="MOVIMIENTOS HUEVO"
          description="Movimientos especiales que el bebé puede aprender al nacer si alguno de los padres conoce un movimiento compatible en la lista de movimientos huevo de la especie."
        >
          <span class="label">Movimientos Huevo:</span>
          <span class="value">
            {{ eggMovesLabel }}
            <PVIcon v-if="hasEggMoves" name="shiny" :size="16" />
          </span>
        </PVTooltip>
      </div>

      <div class="forecast-cost-row">
        <span class="cost-label">Costo al recoger:</span>
        <span class="cost-val">
          ₱{{ formattedEstimatedCost }}
          <span v-if="isCriadorDiscount" class="cost-discount">(-25% Criador)</span>
        </span>
      </div>

      <div class="forecast-help">
        <p>
          <PVIcon name="info" :size="16" /> Piedra Eterna fija naturaleza, Brazales fijan 1 stat al
          100% y Lazo Destino estabiliza el resto de los IVs.
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.breeding-summary {
  display: flex;
  flex-direction: column;
  gap: $spacing-xl;
}

.compat-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-md;
}

.compat-indicator {
  text-align: center;

  .compat-label {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacing-sm;
    font-size: var(--font-10);
    font-weight: $font-weight-extrabold;
    margin-block-end: 4px;
    text-transform: uppercase;

    .compat-emoji {
      font-size: var(--font-26);
      line-height: 1;
    }
  }

  .timer {
    @include pixelated;

    display: flex;
    justify-content: center;
    align-items: center;
    gap: $spacing-sm;
    color: $white;
    font-size: var(--font-10);
    margin-block-start: 8px;

    .timer-icon {
      font-size: var(--font-26);
      line-height: 1;

      &.font-large {
        font-size: var(--font-26);
      }
    }
  }
}

.timer-alert {
  color: var(--red-light);
}

.heart-fx {
  font-size: var(--font-32);
  opacity: 0.1;
  will-change: transform, filter, opacity;
  filter: Grayscale(100%);
}

.forecast-card {
  padding: 12px;
  border: 1px solid color-mix(in oklch, var(--pokecenter-pink) 25%, transparent);
  border-radius: $radius-2xl;
  background: color-mix(in oklch, $slate-800 85%, transparent);
  inline-size: 100%;
  box-shadow: var(--shadow-xl);
  box-sizing: border-box;

  .forecast-header {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    margin-block-end: 12px;
    padding-block-end: 8px;
    border-block-end: 1px solid color-mix(in oklch, $white 8%, transparent);

    .icon {
      font-size: var(--font-16);
    }

    h4 {
      color: $white;
      font-size: var(--font-11);
      font-weight: $font-weight-extrabold;
      line-height: 1.5;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
  }
}

.forecast-grid {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: 1fr 1fr;
  margin-block-end: 10px;
}

.forecast-item {
  display: flex !important;
  flex-direction: column !important;
  justify-content: flex-start !important;
  align-items: stretch !important;
  gap: $spacing-sm-alt;
  padding: 8px !important;
  border: 1px solid transparent;
  border-radius: $radius-lg-alt;
  background: color-mix(in oklch, $black 22%, transparent);
  inline-size: 100% !important;
  box-sizing: border-box;
  cursor: help;

  .label {
    color: $muted;
    font-size: var(--font-8);
    font-weight: $font-weight-semibold;
    line-height: 1.4;
    text-align: left;
  }

  .value {
    color: $white;
    font-size: var(--font-10);
    font-weight: $font-weight-bold;
    line-height: 1.4;
    text-align: left;
  }

  &.active {
    background: color-mix(in oklch, var(--pokecenter-pink) 6%, transparent);
    border-color: color-mix(in oklch, var(--pokecenter-pink) 35%, transparent);

    .value {
      color: var(--rose);
    }
  }

  &.positive {
    background: color-mix(in oklch, var(--green-light) 7%, transparent);
    border-color: color-mix(in oklch, var(--green-light) 40%, transparent);

    .value {
      color: var(--green-light);
    }
  }
}

.forecast-cost-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
  border-radius: $radius-md;
  background: color-mix(in oklch, $black 22%, transparent);
  font-size: var(--font-9);
  margin-block-end: 10px;
  min-inline-size: 0;
  padding-block: 6px;
  padding-inline: 8px;
}

.cost-label {
  color: $muted;
}

.cost-val {
  color: var(--yellow);
  font-weight: $font-weight-bold;
}

.cost-discount {
  color: var(--green-light);
  font-size: var(--font-8);
}

.forecast-help {
  padding-block-start: 10px;
  border-block-start: 1px dashed $slate-700;

  p {
    color: $gray;
    font-size: var(--font-9);
    line-height: 1.6;
  }
}
</style>
