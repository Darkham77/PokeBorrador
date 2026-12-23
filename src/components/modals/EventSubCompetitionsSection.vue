<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';
import type { ResolvedSubCompetition, SubCompetitionConfig } from '@/logic/events/eventEngine';
import type { DomainPrizeData } from '@/types/rewards/rewards';

import EventPodiumPrizesList from './EventPodiumPrizesList.vue';
import { getSubCompDefaultIcon, getSubCompTitle } from './eventSubCompHelper';

interface Props {
  eventId: string;
  subCompetitions: ResolvedSubCompetition[];
  prizes?: { first?: DomainPrizeData; second?: DomainPrizeData; third?: DomainPrizeData } | null;
}

const props = defineProps<Props>();

const getSubCompPrizes = (
  sub: SubCompetitionConfig
): { first?: DomainPrizeData; second?: DomainPrizeData; third?: DomainPrizeData } | null => {
  if (sub.prizes && (sub.prizes.first || sub.prizes.second || sub.prizes.third)) {
    return sub.prizes as {
      first?: DomainPrizeData;
      second?: DomainPrizeData;
      third?: DomainPrizeData;
    };
  }
  return props.prizes || null;
};
</script>

<template>
  <!-- Sub-Competencias y Premios -->
  <div v-if="subCompetitions.length" class="event-section">
    <div class="section-tag"><PVIcon name="trophy" :size="16" /> SUB-COMPETENCIAS Y PREMIOS</div>
    <div class="sub-comp-rule-note">
      <PVIcon name="warning" :size="16" />
      <span>Cada Pokémon solo puede participar en una única categoría por evento.</span>
    </div>
    <div class="sub-competitions-container">
      <div v-for="sub in subCompetitions" :key="sub.id" class="sub-competition-detail-card">
        <div class="sub-comp-header">
          <span class="emoji sub-comp-icon">{{ sub.icon || getSubCompDefaultIcon(sub.id) }}</span>
          <span class="sub-comp-name pixelated">{{ getSubCompTitle(props.eventId, sub) }}</span>
        </div>

        <!-- Prizes for this sub-competition -->
        <EventPodiumPrizesList :prizes="getSubCompPrizes(sub)" container-class="sub-prizes-list" />
      </div>
    </div>
  </div>

  <!-- Premios Globales Simples (si no hay sub-competencias) -->
  <div v-else-if="prizes" class="event-section">
    <div class="section-tag"><PVIcon name="trophy" :size="16" /> PREMIOS DEL PODIO</div>
    <EventPodiumPrizesList :prizes="props.prizes" container-class="prizes-container" />
  </div>
</template>

<style scoped lang="scss" src="@/styles/components/EventDetailModal.styles.scss"></style>
