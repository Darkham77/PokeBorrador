<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { computed } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import {
  LEAGUE_FIRST_CLEAR_BC,
  LEAGUE_FIRST_CLEAR_MONEY,
  LEAGUE_REMATCH_BC,
  LEAGUE_REMATCH_MONEY,
  LEAGUE_REQUIRED_BADGES,
  POKEMON_LEAGUE_CHALLENGERS
} from '@/data/world/pokemonLeague';
import { useGameStore } from '@/stores/game';
import { useLeagueStore } from '@/stores/league';
import { useModalStore } from '@/stores/modals';

interface Props {
  id?: string;
  show?: boolean;
}

withDefaults(defineProps<Props>(), {
  id: 'indigo-plateau-modal',
  show: true
});

const emit = defineEmits<{
  close: [];
}>();

const leagueStore = useLeagueStore();
const gameStore = useGameStore();
const modalStore = useModalStore();

const { hasChampionTitle, isEligibleForLeague, isWeeklyRematchRewardAvailable } =
  storeToRefs(leagueStore);

const challengeSubtitle = computed(() => {
  if (!isEligibleForLeague.value) {
    return `Requiere ${LEAGUE_REQUIRED_BADGES} medallas (tenés ${gameStore.state.badges ?? 0}/8)`;
  }
  if (!hasChampionTitle.value) {
    return `1ª Coronación: ₽${LEAGUE_FIRST_CLEAR_MONEY.toLocaleString()} + ${LEAGUE_FIRST_CLEAR_BC} BC + Parche + Píldora`;
  }
  if (isWeeklyRematchRewardAvailable.value) {
    return `Revancha Semanal disponible: ₽${LEAGUE_REMATCH_MONEY.toLocaleString()} + ${LEAGUE_REMATCH_BC} BC`;
  }
  return 'Modo práctica libre (premio semanal ya cobrado)';
});

const openHallOfFame = (): void => {
  modalStore.open('HallOfFame');
};

const openShop = (): void => {
  modalStore.open('Shop');
};
</script>

<template>
  <BaseModal
    :id="id"
    :show="show"
    title="MESETA AÑIL - LIGA POKÉMON"
    title-color="var(--yellow)"
    header-background="#161a2e"
    max-width="760px"
    variant="retro"
    @close="emit('close')"
  >
    <div class="league-hub-body">
      <p class="league-intro">
        Enfrentá al Alto Mando y al Campeón en 5 salas consecutivas sin curación gratuita entre
        combates. Usá tu mochila en el pasillo inter-sala.
      </p>

      <div class="challengers-strip">
        <div
          v-for="(c, idx) in POKEMON_LEAGUE_CHALLENGERS"
          :id="'league-challenger-preview-' + c.id"
          :key="c.id"
          class="challenger-chip"
          :class="{ 'is-champion': c.id === 'champion' }"
        >
          <span class="chip-room">SALA {{ idx + 1 }}</span>
          <span class="chip-name">{{ c.name }}</span>
          <span class="chip-spec">{{ c.specialty }}</span>
        </div>
      </div>

      <div class="league-reward-banner">
        {{ challengeSubtitle }}
      </div>

      <div class="league-actions-grid">
        <button
          id="league-heal-btn"
          type="button"
          class="hub-btn"
          @click="leagueStore.healTeamAtLobby"
        >
          <PVIcon name="potion" :size="16" />
          <span>Enfermera Joy</span>
        </button>

        <button id="league-shop-btn" type="button" class="hub-btn" @click="openShop">
          <PVIcon name="shop" :size="16" />
          <span>Tienda de Liga</span>
        </button>

        <button id="league-hof-btn" type="button" class="hub-btn" @click="openHallOfFame">
          <PVIcon name="crown" :size="16" />
          <span>Salón de la Fama</span>
        </button>

        <button
          id="league-challenge-btn"
          type="button"
          class="hub-btn hub-btn-primary"
          :disabled="!isEligibleForLeague"
          @click="leagueStore.startLeagueRun()"
        >
          <PVIcon name="battle" :size="16" />
          <span>{{ hasChampionTitle ? 'Revancha Liga' : 'Desafiar Liga' }}</span>
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.league-hub-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: $spacing-md;
}

.league-intro {
  margin: 0;
  color: $gray;
  font-size: var(--font-9);
  line-height: 1.4;
  text-align: center;
}

.challengers-strip {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(5, 1fr);

  @media (width <= 650px) {
    grid-template-columns: repeat(2, 1fr);
  }
}

.challenger-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: 8px;
  border: 1px solid Rgb(255 255 255 / 12%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 85%);
  text-align: center;

  &.is-champion {
    background: Rgb(250 204 21 / 12%);
    border-color: var(--yellow);
  }
}

.chip-room {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-7);
}

.chip-name {
  @include pixelated;

  color: var(--white);
  font-size: var(--font-8);
}

.chip-spec {
  color: $gray;
  font-size: var(--font-7);
}

.league-reward-banner {
  padding: 10px 14px;
  border: 1px solid Rgb(250 204 21 / 30%);
  border-radius: $radius-md;
  background: Rgb(250 204 21 / 8%);
  color: var(--yellow);
  font-size: var(--font-8);
  text-align: center;
}

.league-actions-grid {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: repeat(2, 1fr);
}

.hub-btn {
  @include pixelated;

  display: flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-sm;
  padding: 12px 16px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 90%);
  color: var(--white);
  font-size: var(--font-9);
  cursor: pointer;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.hub-btn-primary {
  background: var(--yellow);
  color: var(--black);
  border-color: var(--yellow);
}
</style>
