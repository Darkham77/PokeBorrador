<script setup lang="ts">
import { ref, computed } from 'vue';

import PokedexControls from '@/components/pokedex/PokedexControls.vue';
// Components
import PokedexHeader from '@/components/pokedex/PokedexHeader.vue';
import PokedexPokemonCard from '@/components/pokedex/PokedexPokemonCard.vue';
import { usePokedex } from '@/composables/pokemon/usePokedex';
import { ENABLED_POKEMON_IDS_SET } from '@/data/system/constants';
import { usePokedexDataLoader } from '@/loaders/pokedexDataLoader';
import { PDEX_ORDER, GEN2_PDEX_ORDER } from '@/logic/constants/pokedexConstants';
import { useGameStore } from '@/stores/game';
import { useUIStore } from '@/stores/ui';
import type { PokedexItem } from '@/types/system/game';

const gameStore = useGameStore();
const uiStore = useUIStore();
const { data: _pokedexSummary } = usePokedexDataLoader();
const gs = computed(() => gameStore.state);

const currentGen = ref(1);

const currentOrder = computed(() => {
  const rawOrder = currentGen.value === 1 ? PDEX_ORDER : GEN2_PDEX_ORDER;
  return rawOrder.filter((id) => ENABLED_POKEMON_IDS_SET.has(id));
});
const {
  searchQuery,
  sortBy,
  sortOrder,
  pokemonList: rawPokemonList
} = usePokedex(gs, currentOrder, currentGen);

const pokemonList = computed(() => {
  return rawPokemonList.value.map((p) => ({
    ...p,
    spriteUrl: p.spriteUrl || ''
  }));
});

const stats = computed(() => {
  const caught = gs.value.pokedex || [];
  const seen = gs.value.seenPokedex || [];
  const currentGenTotal = currentOrder.value.length;
  const currentGenSeen = currentOrder.value.filter(
    (id) => seen.includes(id) || caught.includes(id)
  ).length;
  const currentGenCaught = currentOrder.value.filter((id) => caught.includes(id)).length;

  return { seen: currentGenSeen, caught: currentGenCaught, total: currentGenTotal };
});

const openDetail = (p: PokedexItem): void => {
  if (!p.isSeen) return;
  uiStore.open('PokedexDetail', { speciesId: p.id, context: 'pokedex' });
};
</script>

<template>
  <div class="pokedex-view">
    <PokedexHeader :stats="stats" />

    <PokedexControls
      v-model:current-gen="currentGen"
      v-model:sort-by="sortBy"
      v-model:sort-order="sortOrder"
      v-model:search-query="searchQuery"
    />

    <p v-if="currentGen === 2" class="pokedex-gen-notice">
      {{ currentOrder.length }} disponibles - resto de Johto próximamente
    </p>

    <div class="pokedex-grid">
      <PokedexPokemonCard
        v-for="p in pokemonList"
        :id="'pokedex-card-' + p.id"
        :key="p.id"
        :p="p"
        data-ignore="[PureVue-Ignore]"
        @click.stop="openDetail(p)"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/views/pokedex' as *;

.pokedex-gen-notice {
  @include pixelated;

  margin: 0;
  padding: 6px 12px;
  border: 1px solid Rgb(250 204 21 / 25%);
  border-radius: $radius-md;
  background: Rgb(250 204 21 / 8%);
  color: var(--gray);
  font-size: var(--font-8);
  text-align: center;
}
</style>
