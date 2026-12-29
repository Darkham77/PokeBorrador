<script setup lang="ts">
import { gsap } from 'gsap';
import { computed, onUnmounted, reactive, useTemplateRef, watch } from 'vue';

import AtmosphereLayer from '@/components/common/AtmosphereLayer.vue';
import type { WeatherSeasonId } from '@/data/world/weather-tables';
import {
  WEATHER_CROSSFADE_DURATION_SEC,
  WEATHER_TRANSITION_DEBOUNCE_SEC
} from '@/logic/constants/animations';
import type { WeatherId } from '@/logic/weather/weatherRegistry';
import type { DayPhase } from '@/types/system/time';

interface KantoVisionWeatherOverlayProps {
  readonly weather: WeatherId;
  readonly cycle: DayPhase;
  readonly season: WeatherSeasonId;
  readonly isLowPower: boolean;
  readonly isOccluded: boolean;
  readonly isCave: boolean;
  readonly animSeed: number;
}

const props = defineProps<KantoVisionWeatherOverlayProps>();

interface WeatherSlotState {
  weather: WeatherId;
  active: boolean;
}

const slotARef = useTemplateRef<HTMLElement>('slotARef');
const slotBRef = useTemplateRef<HTMLElement>('slotBRef');

const effectiveWeather = computed<WeatherId>(() => (props.isCave ? 'clear' : props.weather));

const slots = reactive<readonly [WeatherSlotState, WeatherSlotState]>([
  { weather: effectiveWeather.value, active: true },
  { weather: 'clear', active: false }
]);

let activeSlotIndex: 0 | 1 = 0;
let pendingWeatherTween: gsap.core.Tween | null = null;
let activeFadeTweens: gsap.core.Tween[] = [];

function cancelPendingDebounce(): void {
  pendingWeatherTween?.kill();
  pendingWeatherTween = null;
}

function cancelActiveFadeTweens(): void {
  for (const tween of activeFadeTweens) {
    tween.kill();
  }
  activeFadeTweens = [];
}

function getSlotElement(idx: 0 | 1): HTMLElement | null {
  return idx === 0 ? slotARef.value : slotBRef.value;
}

function applyCrossfade(nextWeather: WeatherId): void {
  cancelActiveFadeTweens();

  const currentIdx = activeSlotIndex;
  const nextIdx: 0 | 1 = currentIdx === 0 ? 1 : 0;
  const currentSlot = slots[currentIdx];
  const nextSlot = slots[nextIdx];

  if (currentSlot.weather === nextWeather) return;

  if (props.isLowPower) {
    currentSlot.weather = nextWeather;
    currentSlot.active = true;
    nextSlot.active = false;
    nextSlot.weather = 'clear';
    const currentEl = getSlotElement(currentIdx);
    const nextEl = getSlotElement(nextIdx);
    if (currentEl) gsap.set(currentEl, { opacity: 1 });
    if (nextEl) gsap.set(nextEl, { opacity: 0 });
    return;
  }

  nextSlot.weather = nextWeather;
  nextSlot.active = true;
  activeSlotIndex = nextIdx;

  const leavingEl = getSlotElement(currentIdx);
  const enteringEl = getSlotElement(nextIdx);

  if (enteringEl) {
    gsap.set(enteringEl, { opacity: 0 });
    activeFadeTweens.push(
      gsap.to(enteringEl, {
        opacity: 1,
        duration: WEATHER_CROSSFADE_DURATION_SEC,
        ease: 'power1.inOut'
      })
    );
  }

  if (leavingEl) {
    activeFadeTweens.push(
      gsap.to(leavingEl, {
        opacity: 0,
        duration: WEATHER_CROSSFADE_DURATION_SEC,
        ease: 'power1.inOut',
        onComplete: () => {
          currentSlot.active = false;
          currentSlot.weather = 'clear';
        }
      })
    );
  } else {
    currentSlot.active = false;
    currentSlot.weather = 'clear';
  }
}

function syncActiveSlotImmediate(targetWeather: WeatherId): void {
  cancelPendingDebounce();
  cancelActiveFadeTweens();
  const activeIdx = activeSlotIndex;
  const otherIdx: 0 | 1 = activeIdx === 0 ? 1 : 0;
  slots[activeIdx].weather = targetWeather;
  slots[activeIdx].active = true;
  slots[otherIdx].active = false;
  slots[otherIdx].weather = 'clear';
  const activeEl = getSlotElement(activeIdx);
  const otherEl = getSlotElement(otherIdx);
  if (activeEl) gsap.set(activeEl, { opacity: 1 });
  if (otherEl) gsap.set(otherEl, { opacity: 0 });
}

watch(effectiveWeather, (nextWeather) => {
  cancelPendingDebounce();
  if (props.isOccluded) {
    syncActiveSlotImmediate(nextWeather);
    return;
  }
  pendingWeatherTween = gsap.delayedCall(WEATHER_TRANSITION_DEBOUNCE_SEC, () => {
    pendingWeatherTween = null;
    applyCrossfade(nextWeather);
  });
});

watch(
  () => props.isOccluded,
  (occluded) => {
    if (occluded) {
      cancelPendingDebounce();
      cancelActiveFadeTweens();
      return;
    }
    syncActiveSlotImmediate(effectiveWeather.value);
  }
);

onUnmounted(() => {
  cancelPendingDebounce();
  cancelActiveFadeTweens();
});
</script>

<template>
  <div class="kanto-vision-weather-overlay" aria-hidden="true">
    <div ref="slotARef" class="kanto-vision-weather-slot is-initial-active">
      <AtmosphereLayer
        :weather="slots[0].weather"
        :cycle="props.cycle"
        :season="props.season"
        :anim-seed="props.animSeed"
        :is-low-power="props.isLowPower"
        :is-visible="!props.isOccluded && !props.isCave && slots[0].active"
      />
    </div>
    <div ref="slotBRef" class="kanto-vision-weather-slot is-initial-hidden">
      <AtmosphereLayer
        :weather="slots[1].weather"
        :cycle="props.cycle"
        :season="props.season"
        :anim-seed="props.animSeed"
        :is-low-power="props.isLowPower"
        :is-visible="!props.isOccluded && !props.isCave && slots[1].active"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
.kanto-vision-weather-overlay {
  position: absolute;
  z-index: calc(var(--z-map-weather) + 1);
  inset: 0;
  pointer-events: none;
  clip-path: circle(var(--vision-radius-px, 256px) at var(--vision-x, 50%) var(--vision-y, 50%));
}

.kanto-vision-weather-slot {
  position: absolute;
  inset: 0;
  pointer-events: none;

  &.is-initial-active {
    opacity: 1;
  }

  &.is-initial-hidden {
    opacity: 0;
  }
}
</style>
