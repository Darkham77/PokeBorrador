<script setup lang="ts">
import { computed } from 'vue';

import type { MapRouteId } from '@/data/world/map-assets';
import type { DayPhase } from '@/types/system/time';

interface Props {
  mapRouteId: MapRouteId | null;
  dayPhase: DayPhase;
  weatherName: string;
  dominanceWinner: string | null;
  guardianCaptured: boolean;
  isExtorted: boolean;
  isOfficialRoute: boolean;
}

const props = defineProps<Props>();

const DAY_PHASE_LABELS: Readonly<Record<DayPhase, string>> = {
  morning: 'Amanecer',
  day: 'Día',
  dusk: 'Atardecer',
  night: 'Noche'
};

const WEATHER_LABELS: Readonly<Map<string, string>> = new Map([
  ['clear', 'Despejado'],
  ['sun', 'Soleado'],
  ['rain', 'Lluvia'],
  ['thunderstorm', 'Tormenta'],
  ['fog', 'Niebla'],
  ['snow', 'Nieve'],
  ['hail', 'Granizo'],
  ['sandstorm', 'Tormenta arena']
]);

const cycleLabel = computed(() => DAY_PHASE_LABELS[props.dayPhase] ?? 'Día');
const weatherLabel = computed(() => {
  if (!props.weatherName) return 'Despejado';
  return WEATHER_LABELS.get(props.weatherName) ?? props.weatherName;
});
</script>

<template>
  <section class="mmo-hud-pills" aria-label="Estado MMO de la zona">
    <span class="hud-pill cycle-pill"> <span class="emoji">🕒</span> {{ cycleLabel }} </span>
    <span class="hud-pill weather-pill"> <span class="emoji">🌤️</span> {{ weatherLabel }} </span>
    <span v-if="dominanceWinner" class="hud-pill war-pill">
      <span class="emoji">⚔️</span> {{ dominanceWinner.toUpperCase() }}
    </span>
    <span v-if="guardianCaptured" class="hud-pill guardian-pill">
      <span class="emoji">🛡️</span> Guardián capturado
    </span>
    <span v-if="isExtorted" class="hud-pill rocket-pill">
      <span class="emoji">🏴‍☠️</span> Extorsión Rocket
    </span>
    <span v-if="isOfficialRoute" class="hud-pill official-pill">
      <span class="emoji">📍</span> Ruta Oficial
    </span>
  </section>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.mmo-hud-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-sm-alt;
}

.hud-pill {
  @include pixelated;

  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: 4px 8px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 88%);
  color: var(--white);
  font-size: var(--font-7);
  white-space: nowrap;
}

.war-pill {
  color: var(--yellow);
  border-color: Rgb(250 204 21 / 35%);
}

.rocket-pill {
  color: var(--red-light);
  border-color: Rgb(239 68 68 / 35%);
}

.official-pill {
  color: var(--emerald);
  border-color: Rgb(16 185 129 / 35%);
}
</style>
