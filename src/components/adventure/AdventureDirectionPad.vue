<script setup lang="ts">
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import MapCard from '@/components/map/MapCard.vue';
import type { PokemonSpeciesId } from '@/data/pokemon/pokedex';
import { gsapHover as vGsapHover } from '@/directives/gsapHover';
import type { DayPhase } from '@/logic/utils/timeUtils';
import type { WeatherId } from '@/logic/weather/weatherRegistry';
import type { MapLocation } from '@/types/pokemon/encounters';
import type { CardinalDirection } from '@/types/system/game';

import type { AdventureNodeId } from '../../../test_aventura/logic/adventure/kantoGraph.ts';
import AdventureDirectionButton from './AdventureDirectionButton.vue';
import type { DirectionConnectionItem } from './adventureDirectionTypes';

interface Props {
  adjacentConnections: Record<CardinalDirection, readonly DirectionConnectionItem[]>;
  isTraveling: boolean;
  hasHealthyTeam: boolean;
  activeHMs: Set<string>;
  originMap: AdventureNodeId;
  mapLocationsById: Partial<Record<AdventureNodeId, MapLocation>>;
  currentCycle: DayPhase;

  getWeatherForMap: (mapId: AdventureNodeId) => WeatherId;
  getSpawnPoolForMap: (map: MapLocation) => {
    generic: PokemonSpeciesId[];
    specific: PokemonSpeciesId[];
    rates: Partial<Record<PokemonSpeciesId, number>>;
  };
  pokemonCenterNodes: readonly AdventureNodeId[];
}

const props = defineProps<Props>();

const originLocation = computed(() => props.mapLocationsById[props.originMap] ?? null);
const isTravelDisabled = computed(() => props.isTraveling || !props.hasHealthyTeam);

const emit = defineEmits<{
  (e: 'travel', target: AdventureNodeId): void;
  (e: 'explore'): void;
  (e: 'heal'): void;
}>();
</script>

<template>
  <div class="adv-manual-travel-arena">
    <!-- Left Column -->
    <div class="adv-manual-col adv-manual-left">
      <AdventureDirectionButton
        v-for="conn in adjacentConnections.left"
        :key="conn.target"
        direction="left"
        :conn="conn"
        :disabled="isTravelDisabled"
        :is-mo-missing="Boolean(conn.mo && !activeHMs.has(conn.mo))"
        @travel="emit('travel', $event)"
      />
    </div>

    <!-- Center Column -->
    <div class="adv-manual-center">
      <!-- Top Section -->
      <div class="adv-manual-top">
        <AdventureDirectionButton
          v-for="conn in adjacentConnections.top"
          :key="conn.target"
          direction="top"
          :conn="conn"
          :disabled="isTravelDisabled"
          :is-mo-missing="Boolean(conn.mo && !activeHMs.has(conn.mo))"
          @travel="emit('travel', $event)"
        />
      </div>

      <!-- Map Card Core Container -->
      <div class="adv-manual-card-container">
        <MapCard
          v-if="originLocation"
          :map="originLocation"
          :is-locked="false"
          :cycle="currentCycle"
          :weather="getWeatherForMap(originMap)"
          :forced-weather="getWeatherForMap(originMap)"
          :badge-count="8"
          :spawn-pool="getSpawnPoolForMap(originLocation)"
          @navigate="() => {}"
        />

        <!-- Actions Overlay -->
        <div v-if="!isTraveling" class="adv-card-actions-overlay">
          <button
            id="adv-direction-explore-btn"
            v-gsap-hover
            class="adv-action-btn explore-btn"
            :disabled="!hasHealthyTeam"
            @click="emit('explore')"
          >
            <PVIcon name="search" :size="16" /> Explorar Zona
          </button>
          <button
            v-if="pokemonCenterNodes.includes(originMap)"
            id="adv-direction-heal-btn"
            v-gsap-hover
            class="adv-action-btn heal-btn"
            @click="emit('heal')"
          >
            <PVIcon name="potion" :size="16" /> Centro Pokémon
          </button>
        </div>
      </div>

      <!-- Bottom Section -->
      <div class="adv-manual-bottom">
        <AdventureDirectionButton
          v-for="conn in adjacentConnections.bottom"
          :key="conn.target"
          direction="bottom"
          :conn="conn"
          :disabled="isTravelDisabled"
          :is-mo-missing="Boolean(conn.mo && !activeHMs.has(conn.mo))"
          @travel="emit('travel', $event)"
        />
      </div>
    </div>

    <!-- Right Column -->
    <div class="adv-manual-col adv-manual-right">
      <AdventureDirectionButton
        v-for="conn in adjacentConnections.right"
        :key="conn.target"
        direction="right"
        :conn="conn"
        :disabled="isTravelDisabled"
        :is-mo-missing="Boolean(conn.mo && !activeHMs.has(conn.mo))"
        @travel="emit('travel', $event)"
      />
    </div>
  </div>
</template>

<style scoped lang="scss" src="@/views/adventure/AdventureTestView.styles.manual.scss"></style>
