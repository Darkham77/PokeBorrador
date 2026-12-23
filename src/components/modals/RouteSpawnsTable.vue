<script setup lang="ts">
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import type { ArchaeologyRewardData } from '@/composables/modals/useRouteSpawnsArchaeology';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import type { RouteSpawnMappedItem } from '@/logic/utils/routeSpawnHelpers';
import type { NpcChanceInfo } from '@/logic/weather/weatherUtils';
import type { RouteSpawnTab } from '@/types/pokemon/encounters';

import RouteSpawnsItemRows from './spawns/RouteSpawnsItemRows.vue';
import RouteSpawnsNpcRows from './spawns/RouteSpawnsNpcRows.vue';
import RouteSpawnsPokemonRows from './spawns/RouteSpawnsPokemonRows.vue';
import RouteSpawnsTableHeader from './spawns/RouteSpawnsTableHeader.vue';

type SpawnTableItem = RouteSpawnMappedItem | NpcChanceInfo | ArchaeologyRewardData;

interface Props {
  title: string;
  emoji?: string;
  probability: number;
  baseProbability: number;
  items: SpawnTableItem[];
  mode: RouteSpawnTab;

  probClass?: string;
  weatherEmoji?: string;
  weatherLabel?: string;
  eventMultiplier?: number;
  getStatusTooltip?: (spawnType: string) => { title: string; desc: string };
  getCategoryTooltip?: (type: string) => { title: string; desc: string };
  getSpawnTooltip?: (item: RouteSpawnMappedItem) => Record<string, unknown>; // open-record: Generic key-value data dictionary container
  getItemTooltip?: (item: ArchaeologyRewardData) => Record<string, unknown>; // open-record: Generic key-value data dictionary container
}

const props = withDefaults(defineProps<Props>(), {
  emoji: '',
  probClass: 'info',
  weatherEmoji: '',
  weatherLabel: '',
  eventMultiplier: 1,
  getStatusTooltip: () => ({ title: '', desc: '' }),
  getCategoryTooltip: () => ({ title: '', desc: '' }),
  getSpawnTooltip: () => ({}),
  getItemTooltip: () => ({})
});

// Type-safe narrowing: each type has a unique discriminant field
const spawnItems = computed(() =>
  props.items.filter((i): i is RouteSpawnMappedItem => 'isSeen' in i)
);
const npcItems = computed(() =>
  props.items.filter((i): i is NpcChanceInfo => 'active' in i && 'chance' in i && !('isSeen' in i))
);
const archaeologyItems = computed(() =>
  props.items.filter(
    (i): i is ArchaeologyRewardData => 'sprite' in i && !('isSeen' in i) && !('active' in i)
  )
);

const tableScrollClass = computed(() => {
  if (props.mode === 'fishing') return 'fishing-table';
  if (props.mode === 'item') return 'archaeology-table';
  if (props.mode === 'npc') return 'npc-table';
  return '';
});

defineEmits<(e: 'select-pokemon', id: PokemonSpeciesId, isSeen: boolean) => void>();
</script>

<template>
  <div class="spawns-section">
    <h3 class="section-title-pixel">
      <span v-if="emoji" class="emoji title-emoji">{{ emoji }}</span>
      <span class="title-text">{{ title }}</span>
      <span class="section-prob-badge" :class="probClass">
        <template v-if="mode === 'npc'">(PROBABILIDAD: VARIABLE)</template>
        <template v-else>
          (PROBABILIDAD: {{ probability }}%<template v-if="eventMultiplier && eventMultiplier > 1">
            · <PVIcon name="shiny" :size="16" /> EVENTO x{{ eventMultiplier }}</template
          >)
        </template>
      </span>
    </h3>
    <div :class="['spawns-report-scroll', tableScrollClass]">
      <!-- Headers -->
      <RouteSpawnsTableHeader :mode="mode" />

      <!-- Rows -->
      <div class="report-rows">
        <RouteSpawnsPokemonRows
          v-if="mode === 'pokemon'"
          :spawn-items="spawnItems"
          :weather-emoji="weatherEmoji"
          :weather-label="weatherLabel"
          :get-status-tooltip="getStatusTooltip"
          :get-spawn-tooltip="getSpawnTooltip"
          @select-pokemon="(id, isSeen) => $emit('select-pokemon', id, isSeen)"
        />

        <RouteSpawnsNpcRows v-else-if="mode === 'npc'" :npc-items="npcItems" />

        <RouteSpawnsItemRows
          v-else
          :archaeology-items="archaeologyItems"
          :get-category-tooltip="getCategoryTooltip"
          :get-item-tooltip="getItemTooltip"
        />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss" src="@/styles/components/_route-spawns-tables.scss"></style>
