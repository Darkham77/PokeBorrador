<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { computed, onMounted, ref } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import {
  LEAGUE_DRAFT_ENTRY_FEE,
  LEAGUE_FIRST_CLEAR_BC,
  LEAGUE_FIRST_CLEAR_MONEY,
  LEAGUE_FREE_MODE_BC,
  LEAGUE_MUTATOR_CONFIGS,
  LEAGUE_REMATCH_BC,
  LEAGUE_REMATCH_MONEY,
  LEAGUE_REQUIRED_BADGES,
  POKEMON_LEAGUE_CHALLENGERS
} from '@/data/world/pokemonLeague';
import { calculateTotalHealCost } from '@/logic/economy/economyFormulas';
import { computeMutatorBcMultiplier } from '@/logic/league/leagueEngine';
import { useGameStore } from '@/stores/game';
import { useLeagueStore } from '@/stores/league';
import { useModalStore } from '@/stores/modals';
import { LEAGUE_MUTATOR_IDS, type LeagueModeId, type LeagueMutatorId } from '@/types/league/league';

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

const { activeRun, hasChampionTitle, isEligibleForLeague, isWeeklyRematchRewardAvailable } =
  storeToRefs(leagueStore);

const selectedMode = ref<LeagueModeId>('title_defense');
const selectedMutators = ref<LeagueMutatorId[]>([]);

onMounted(() => {
  void leagueStore.loadHallOfFame();
  if (!hasChampionTitle.value) {
    selectedMode.value = 'classic';
  }
});

const lobbyHealCost = computed(() =>
  calculateTotalHealCost(
    gameStore.state.team,
    gameStore.state.trainerLevel ?? 1,
    gameStore.state.playerClass ?? 'entrenador'
  )
);

const previewBcMultiplier = computed(() => computeMutatorBcMultiplier(selectedMutators.value));

const challengeSubtitle = computed(() => {
  if (!isEligibleForLeague.value) {
    return `Requiere ${LEAGUE_REQUIRED_BADGES} medallas (tenés ${gameStore.state.badges ?? 0}/8)`;
  }
  if (!hasChampionTitle.value) {
    return `1ª Coronación: ₱${LEAGUE_FIRST_CLEAR_MONEY.toLocaleString()} + ${LEAGUE_FIRST_CLEAR_BC} BC + Parche + Píldora`;
  }
  if (selectedMode.value === 'draft') {
    return `Liga Draft: entrada ₱${LEAGUE_DRAFT_ENTRY_FEE.toLocaleString()} · Premio ${LEAGUE_FREE_MODE_BC} BC (sin cooldown)`;
  }
  if (isWeeklyRematchRewardAvailable.value) {
    const projectedBc = Math.floor(LEAGUE_REMATCH_BC * previewBcMultiplier.value);
    return `Revancha Semanal disponible: ₱${LEAGUE_REMATCH_MONEY.toLocaleString()} + ${projectedBc} BC`;
  }
  return `Modo Libre / Práctica (premio semanal cobrado): ${LEAGUE_FREE_MODE_BC} BC al completar`;
});

function toggleMutator(mutId: LeagueMutatorId): void {
  if (selectedMutators.value.includes(mutId)) {
    selectedMutators.value = selectedMutators.value.filter((m) => m !== mutId);
  } else {
    selectedMutators.value = [...selectedMutators.value, mutId];
  }
}

function handleStartOrResume(): void {
  if (activeRun.value) {
    modalStore.open('LeagueCorridor');
    return;
  }
  if (hasChampionTitle.value && selectedMode.value === 'draft') {
    modalStore.open('LeagueDraft');
    return;
  }
  leagueStore.startLeagueRun({
    mode: hasChampionTitle.value ? selectedMode.value : 'classic',
    mutators: hasChampionTitle.value ? selectedMutators.value : []
  });
}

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
    max-width="780px"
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
          <span class="chip-name">{{
            idx === 4 &amp;&amp; hasChampionTitle &amp;&amp; selectedMode === 'title_defense' ? 'Retador ?' : c.name
          }}</span>
          <span class="chip-spec">{{
            idx === 4 &amp;&amp; hasChampionTitle &amp;&amp; selectedMode === 'title_defense'
              ? 'Defensa del Título'
              : c.specialty
          }}</span>
        </div>
      </div>

      <div v-if="hasChampionTitle && !activeRun" class="postgame-options">
        <div class="mode-tabs">
          <button
            id="league-mode-title-defense-btn"
            type="button"
            class="mode-btn"
            :class="{ active: selectedMode === 'title_defense' }"
            @click="selectedMode = 'title_defense'"
          >
            Defensa del Título
          </button>
          <button
            id="league-mode-draft-btn"
            type="button"
            class="mode-btn"
            :class="{ active: selectedMode === 'draft' }"
            @click="selectedMode = 'draft'"
          >
            Liga Draft (Alquiler)
          </button>
        </div>

        <div v-if="selectedMode !== 'draft'" class="mutators-grid">
          <button
            v-for="mutId in LEAGUE_MUTATOR_IDS"
            :id="'league-mutator-' + mutId"
            :key="mutId"
            type="button"
            class="mutator-chip"
            :class="{ active: selectedMutators.includes(mutId) }"
            :title="LEAGUE_MUTATOR_CONFIGS[mutId].description"
            @click="toggleMutator(mutId)"
          >
            <span>{{ LEAGUE_MUTATOR_CONFIGS[mutId].label }}</span>
            <span class="mutator-bonus"
              >+{{ Math.round(LEAGUE_MUTATOR_CONFIGS[mutId].bcBonusRatio * 100) }}% BC</span
            >
          </button>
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
          <span>{{
            lobbyHealCost > 0
              ? `Enfermera Joy (₱${lobbyHealCost.toLocaleString()})`
              : 'Enfermera Joy'
          }}</span>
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
          @click="handleStartOrResume"
        >
          <PVIcon name="battle" :size="16" />
          <span>{{
            activeRun
              ? `Reanudar Sala ${activeRun.currentRoomIndex + 1}/5`
              : hasChampionTitle
                ? selectedMode === 'draft'
                  ? 'Iniciar Draft'
                  : 'Defender Título'
                : 'Desafiar Liga'
          }}</span>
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

.postgame-options {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.mode-tabs {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(2, 1fr);
}

.mode-btn {
  @include pixelated;

  padding: 8px 10px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 85%);
  color: $gray;
  font-size: var(--font-8);
  cursor: pointer;

  &.active {
    background: Rgb(250 204 21 / 12%);
    color: var(--yellow);
    border-color: var(--yellow);
  }
}

.mutators-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(4, 1fr);

  @media (width <= 650px) {
    grid-template-columns: repeat(2, 1fr);
  }
}

.mutator-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: 8px 6px;
  border: 1px solid Rgb(255 255 255 / 12%);
  border-radius: $radius-sm;
  background: Rgb(0 0 0 / 35%);
  color: $gray;
  font-size: var(--font-7);
  cursor: pointer;

  &.active {
    background: Rgb(250 204 21 / 15%);
    color: var(--white);
    border-color: var(--yellow);
  }
}

.mutator-bonus {
  color: var(--yellow);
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
