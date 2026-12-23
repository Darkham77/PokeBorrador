<script setup lang="ts">
import { computed } from 'vue';

import {
  useBattleBackground,
  type BattleBackgroundLocationId
} from '@/composables/battle/useBattleBackground';
import { kantoBattleSurface } from '@/logic/adventure/croquisDebugBridge';
import { getActiveMinigame } from '@/logic/battle/battleMinigames';
import { useBattleStore } from '@/stores/battle/battle';
import { useGauntletStore } from '@/stores/gauntlet';

interface Props {
  locationId?: BattleBackgroundLocationId;
  currentCycle?: string;
}

const props = withDefaults(defineProps<Props>(), {
  locationId: 'route1',
  currentCycle: 'dia'
});

const battleStore = useBattleStore();
const gauntletStore = useGauntletStore();
const { getBackgroundUrl } = useBattleBackground();

const bgData = computed(() => {
  const gauntletKey = gauntletStore.activeDefinition?.backdropKey;
  if (battleStore.state?.isGauntlet && gauntletKey) {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    return { url: `${base}/assets/${gauntletKey}`, isBakedIn: true };
  }
  const isWaterEncounter =
    !battleStore.state?.isGauntlet &&
    (kantoBattleSurface.value === 'fishing' ||
      kantoBattleSurface.value === 'water' ||
      getActiveMinigame(battleStore.state) === 'fishing');
  return getBackgroundUrl(props.locationId, props.currentCycle, isWaterEncounter);
});

const isWaterBg = computed(() => bgData.value.url.includes('/agua_'));

const handleBackgroundError = (e: Event): void => {
  const target = e.target as HTMLImageElement;
  const currentSrc = target.src;
  if (currentSrc.includes('_')) {
    const baseSrc = currentSrc.substring(0, currentSrc.lastIndexOf('_')) + '.webp';
    if (baseSrc !== currentSrc) {
      target.src = baseSrc;
    }
  }
};
</script>

<template>
  <div
    class="battle-environment"
    data-weathers="raindance sunnyday electricterrain grassyterrain mistyterrain psychicterrain"
  >
    <!-- Fondo dinámico -->
    <img
      :src="bgData.url"
      alt="Fondo de arena de combate"
      class="arena-bg"
      :class="{ 'is-water-bg': isWaterBg }"
      width="1920"
      height="1080"
      @error="handleBackgroundError"
    />
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/tools' as *;

.arena-bg {
  @include pixelated;

  position: absolute;
  top: 0;
  left: 0;
  z-index: calc(var(--z-base) + 1);
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: var(--weather-filter, Brightness(1) Contrast(1));
  will-change: filter;

  &.is-water-bg {
    top: -18%;
    height: 118%;
    object-position: center bottom;
  }
}

.battle-environment {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
</style>
