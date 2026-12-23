<script setup lang="ts">
import { computed, ref } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { useGameStore } from '@/stores/game';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { PokemonEgg } from '@/types/pokemon/pokemon';

import IncubatingEggCard from './IncubatingEggCard.vue';

const gameStore = useGameStore();
const modalStore = useModalStore();
const uiStore = useUIStore();

const isBatchHatching = ref(false);

const eggs = computed<PokemonEgg[]>(() => gameStore.state.eggs || []);
const regularEggs = computed(() => eggs.value.filter((e) => !e.isNpc));
const npcEggs = computed(() => eggs.value.filter((e) => e.isNpc));
const readyEggs = computed(() => eggs.value.filter((e) => e.ready || e.steps <= 0));

const hatchEgg = (egg: PokemonEgg): void => {
  modalStore.open('HatchAnimation', { egg });
};

const hatchAllReady = async (): Promise<void> => {
  if (isBatchHatching.value || readyEggs.value.length === 0) return;
  isBatchHatching.value = true;
  try {
    const queue = [...readyEggs.value];
    const shinyEgg = queue.find((e) => e.isShiny);
    const nonShinyEggs = shinyEgg ? queue.filter((e) => e.uid !== shinyEgg.uid) : queue;
    const hatchedNames: string[] = [];

    for (const egg of nonShinyEggs) {
      const hatched = await gameStore.executeHatch(egg);
      hatchedNames.push(hatched.name);
    }

    if (hatchedNames.length > 0) {
      uiStore.notify(
        `Eclosionaron ${hatchedNames.length} huevos: ${hatchedNames.join(', ')}`,
        '🐣'
      );
    }

    if (shinyEgg) {
      modalStore.open('HatchAnimation', { egg: shinyEgg });
    }
  } finally {
    isBatchHatching.value = false;
  }
};
</script>

<template>
  <div class="incubating-eggs">
    <header class="incubating-header">
      <div class="info">
        <h3>Incubadora de Mochila</h3>
        <p>Huevos que llevas contigo en tu mochila (camina o gana batallas para eclosionarlos)</p>
      </div>
      <div class="actions">
        <button
          v-if="readyEggs.length >= 2"
          id="batch-hatch-ready-btn"
          type="button"
          class="btn-vicio-success batch-hatch-btn"
          :disabled="isBatchHatching"
          @click="hatchAllReady"
        >
          <PVIcon name="egg" :size="16" /> Abrir los listos ({{ readyEggs.length }})
        </button>
        <div class="count-badge" :class="{ empty: regularEggs.length === 0 }">
          {{ regularEggs.length }} / 6
          <template v-if="npcEggs.length > 0">
            <span class="npc-badge">+{{ npcEggs.length }} NPC</span>
          </template>
        </div>
      </div>
    </header>

    <div v-if="eggs.length === 0" class="empty-state">
      <PVIcon name="bag" :size="32" class="icon" />
      <p>No tienes huevos en tu mochila. ¡Recoge huevos del almacén de la guardería!</p>
    </div>

    <div v-else class="egg-grid">
      <IncubatingEggCard v-for="egg in eggs" :key="egg.uid" :egg="egg" @hatch="hatchEgg" />
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.incubating-eggs {
  padding: 10px 0;
}

.incubating-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-lg;
  margin-bottom: 24px;

  h3 {
    @include pixelated;

    color: var(--daycare-pink, var(--pokecenter-pink));
    font-size: var(--font-10);
    margin-bottom: 6px;
  }
  p {
    max-width: 500px;
    color: var(--gray, var(--slate-400));
    font-size: var(--font-12);
    line-height: 1.4;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-md;
  }
}

.batch-hatch-btn {
  @include pixelated;

  padding: 6px 12px;
  font-size: var(--font-9);
}

.count-badge {
  display: flex;
  align-items: center;
  gap: $spacing-sm-alt;
  padding: 6px 12px;
  border: 1px solid Rgb(255 51 102 / 30%);
  border-radius: $radius-full;
  background: Rgb(255 51 102 / 8%);
  color: var(--pokecenter-pink);
  font-size: var(--font-12);
  font-weight: $font-weight-extrabold;

  .npc-badge {
    @include pixelated;

    padding: 2px 6px;
    border: 1px solid Rgb(56 189 248 / 40%);
    border-radius: $radius-full;
    background: Rgb(56 189 248 / 15%);
    color: var(--sky);
    font-size: var(--font-9);
    font-weight: $font-weight-bold;
  }

  &.empty {
    background: Rgb(148 163 184 / 10%);
    color: var(--gray, var(--slate-400));
    border-color: Rgb(148 163 184 / 20%);
  }
}

.empty-state {
  padding: 40px 20px;
  border: 1px dashed Rgb(255 255 255 / 5%);
  border-radius: $radius-2xl;
  background: Rgb(0 0 0 / 15%);
  color: Rgb(148 163 184 / 80%);
  text-align: center;

  .icon {
    font-size: var(--font-40);
    opacity: 0.3;
    margin-bottom: 12px;
  }
  p {
    @include pixelated;

    font-size: var(--font-13);
  }
}

.egg-grid {
  display: grid;
  justify-content: center;
  gap: $spacing-lg;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));

  @media (width <= 600px) {
    grid-template-columns: 1fr;
  }
}
</style>
