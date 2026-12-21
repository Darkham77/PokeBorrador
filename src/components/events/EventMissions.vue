<script setup lang="ts">
import { onMounted, ref } from 'vue';

import { getItemById } from '@/data/inventory/items';
import { isPokemonEligibleForMission } from '@/logic/breeding/missionEngine';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { useBreedingStore } from '@/stores/breeding';
import { useGameStore } from '@/stores/game';
import { useModalStore } from '@/stores/modals';
import { useQuestsStore } from '@/stores/quests';
import { useUIStore } from '@/stores/ui';
import type { DaycareMission } from '@/types/breeding/breeding';
import type { Pokemon } from '@/types/pokemon/pokemon';

import DailyQuestsPanel from './DailyQuestsPanel.vue';
import EventClassMissionsSection from './EventClassMissionsSection.vue';
import EventMissionsHeaderBar from './EventMissionsHeaderBar.vue';
import MissionCard from './MissionCard.vue';

interface Props {
  hideRefresh?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  hideRefresh: false
});

const breedingStore = useBreedingStore();
const modalStore = useModalStore();
const gameStore = useGameStore();
const questsStore = useQuestsStore();
const uiStore = useUIStore();
const activeTab = ref<'daily' | 'daycare'>('daily');

const getMatchingPokesForMission = (mission: DaycareMission): Pokemon[] => {
  const allPokes = gameStore.allPokemonList;
  return allPokes.filter((p) => isPokemonEligibleForMission(p, mission));
};

const canDeliverMission = (mission: DaycareMission): boolean => {
  if (mission.completed) return false;
  return getMatchingPokesForMission(mission).length > 0;
};

const getDailyMissionBtnText = (mission: DaycareMission): string => {
  if (mission.completed) return 'ENTREGADA';
  return canDeliverMission(mission) ? 'ENTREGAR' : 'NO DISPONIBLE';
};

const openDelivery = (idx: number): void => {
  const mission = breedingStore.dailyMissions[idx];
  if (!mission) return;

  const matchingPokes = getMatchingPokesForMission(mission);

  if (matchingPokes.length === 0) {
    uiStore.notify('No tienes ningún Pokémon que cumpla los requisitos de esta misión.', '⚠️');
    return;
  }

  const allowedIds = matchingPokes.map((p) => p.uid);

  modalStore.open('PokemonSelection', {
    title: 'ENTREGAR POKÉMON',
    subtitle: `Elige el Pokémon para entregar a ${mission.trainerName}`,
    allowedIds,
    autoConfirm: true,
    onConfirm: (selected: Pokemon[]) => {
      const first = selected?.[0];
      if (first) {
        breedingStore.completeMission(idx, first.uid);
      }
    }
  });
};

onMounted(() => {
  breedingStore.loadDaycare();
  breedingStore.checkDailyReset();
});

const getDailyMissionUnmetText = (mission: DaycareMission): string => {
  if (mission.completed) return '';
  if (canDeliverMission(mission)) return '';
  return `Requisito no cumplido: ${mission.reqText || 'Pokémon no encontrado en Equipo o Caja'}`;
};

const getDailyMissionAvailableText = (mission: DaycareMission): string => {
  if (mission.completed) return '';
  if (canDeliverMission(mission)) return '¡Tienes el Pokémon listo para entregar!';
  return '';
};

const getMissionRewardItem = (mission: DaycareMission): ReturnType<typeof getItemById> => {
  return getItemById(mission.reward.id);
};
</script>

<template>
  <div class="event-missions">
    <div class="missions-tabs">
      <button
        id="missions-tab-daily"
        type="button"
        class="missions-tab-btn"
        :class="{ active: activeTab === 'daily' }"
        @click="activeTab = 'daily'"
      >
        Diarias
        <span v-if="questsStore.totalPendingClaims > 0" class="tab-badge">
          {{ questsStore.totalPendingClaims }}
        </span>
      </button>
      <button
        id="missions-tab-daycare"
        type="button"
        class="missions-tab-btn"
        :class="{ active: activeTab === 'daycare' }"
        @click="activeTab = 'daycare'"
      >
        Guardería y Clase
      </button>
    </div>

    <DailyQuestsPanel v-if="activeTab === 'daily'" />

    <template v-else>
      <EventMissionsHeaderBar
        :hide-refresh="props.hideRefresh"
        :refresh-count="breedingStore.missionRefreshes"
        @refresh="breedingStore.refreshMissions"
      />

      <div class="missions-grid">
        <MissionCard
          v-for="(mission, index) in breedingStore.dailyMissions as DaycareMission[]"
          :id="'daily-' + index"
          :key="index"
          :avatar="getAssetUrl(ASSET_TYPES.TRAINER, mission.trainerSprite)"
          is-avatar-url
          :title="mission.trainerName + ' dice:'"
          :dialogue="mission.dialogue"
          :reward-icon="getMissionRewardItem(mission).icon || '🎁'"
          reward-label="Recompensa"
          :reward-val="getMissionRewardItem(mission).name + ' x' + mission.reward.qty"
          :reward-id="mission.reward.id"
          :btn-text="getDailyMissionBtnText(mission)"
          :btn-disabled="!canDeliverMission(mission)"
          :is-completed="mission.completed"
          :is-available="canDeliverMission(mission)"
          :unmet-requirement="getDailyMissionUnmetText(mission)"
          :available-requirement="getDailyMissionAvailableText(mission)"
          completed-badge-text="COMPLETADA"
          @action="openDelivery(index)"
        />
      </div>

      <!-- Class Missions Section -->
      <EventClassMissionsSection />
    </template>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.event-missions {
  padding: 10px 0;
}

.missions-tabs {
  display: flex;
  gap: $spacing-xs;
  margin-bottom: $spacing-md;
}

.missions-tab-btn {
  @include pixelated;

  display: inline-flex;
  align-items: center;
  gap: $spacing-sm-alt;
  padding: 8px 14px;
  border: 1px solid Rgb(255 255 255 / 12%);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 30%);
  color: $gray;
  font-size: var(--font-8);
  cursor: pointer;

  &.active {
    background: Rgb(250 204 21 / 12%);
    color: var(--yellow);
    border-color: var(--yellow);
  }
}

.tab-badge {
  padding: 1px 6px;
  border-radius: $radius-sm;
  background: var(--red, #ef4444);
  color: var(--white);
  font-size: var(--font-7);
}

.missions-grid {
  display: grid;
  gap: $spacing-lg;
  grid-template-columns: 1fr;

  @media (width >= 600px) {
    grid-template-columns: 1fr 1fr;
  }

  @media (width >= 950px) {
    grid-template-columns: 1fr 1fr 1fr;
  }
}
</style>
