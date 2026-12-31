<script setup lang="ts">
import { gsap } from 'gsap';
import { storeToRefs } from 'pinia';
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { MAP_ROUTE_MAPPING } from '@/data/world/map-assets';
import {
  LEAGUE_DRAFT_ENTRY_FEE,
  LEAGUE_DRAFT_LEVEL,
  LEAGUE_FIRST_CLEAR_BC,
  LEAGUE_FIRST_CLEAR_MONEY,
  LEAGUE_FREE_MODE_BC,
  LEAGUE_MUTATOR_CONFIGS,
  LEAGUE_REMATCH_BC,
  LEAGUE_REMATCH_MONEY,
  LEAGUE_REQUIRED_BADGES,
  LEAGUE_WEEKLY_TICKET_DROP_CHANCE,
  POKEMON_LEAGUE_CHALLENGERS
} from '@/data/world/pokemonLeague';
import { calculateTotalHealCost } from '@/logic/economy/economyFormulas';
import { computeMutatorBcMultiplier } from '@/logic/league/leagueEngine';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { formatCurrency } from '@/logic/utils/formatters';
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

const LEAGUE_HUB_ENTRANCE_DUR_SEC = 0.35 as const;
const LEAGUE_HUB_Y_OFFSET_PX = 12 as const;
const PERCENT_SCALE = 100 as const;
const ROOM_CHAMPION_INDEX = 4 as const;

const leagueStore = useLeagueStore();
const gameStore = useGameStore();
const modalStore = useModalStore();

const { activeRun, hasChampionTitle, isEligibleForLeague, isWeeklyRematchRewardAvailable } =
  storeToRefs(leagueStore);

const selectedMode = ref<LeagueModeId>('title_defense');
const selectedMutators = ref<LeagueMutatorId[]>([]);
const stageRef = useTemplateRef<HTMLElement>('stageRef');

onMounted(async () => {
  void leagueStore.loadHallOfFame();
  if (!hasChampionTitle.value) {
    selectedMode.value = 'classic';
  }
  await nextTick();
  if (!stageRef.value) return;
  const reducedMotion =
    typeof globalThis !== 'undefined' &&
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) return;
  gsap.from(stageRef.value, {
    opacity: 0,
    y: LEAGUE_HUB_Y_OFFSET_PX,
    duration: LEAGUE_HUB_ENTRANCE_DUR_SEC,
    ease: 'power2.out',
    clearProps: 'transform,opacity'
  });
});

onUnmounted(() => {
  if (stageRef.value) {
    gsap.killTweensOf(stageRef.value);
  }
});

const stageBackdropUrl = computed(() =>
  getAssetUrl(ASSET_TYPES.MAP, MAP_ROUTE_MAPPING.indigo_plateau, { cycle: 'day' })
);

const headerStatusBadge = computed(() => {
  if (activeRun.value) {
    return 'Corrida en Curso';
  }
  if (!isEligibleForLeague.value) {
    return '8 Medallas Requeridas';
  }
  if (hasChampionTitle.value) {
    return 'Campeón de Kanto';
  }
  return '8/8 Medallas · Listo';
});

const isTitleDefenseActive = computed(
  () => hasChampionTitle.value && selectedMode.value === 'title_defense'
);

function isMysteryChampionSlot(idx: number): boolean {
  return idx === ROOM_CHAMPION_INDEX && isTitleDefenseActive.value;
}

const lobbyHealCost = computed(() =>
  calculateTotalHealCost(
    gameStore.state.team,
    gameStore.state.trainerLevel ?? 1,
    gameStore.state.playerClass ?? 'entrenador'
  )
);

const previewBcMultiplier = computed(() => computeMutatorBcMultiplier(selectedMutators.value));

const totalMutatorBonusPercent = computed(() =>
  Math.round((previewBcMultiplier.value - 1) * PERCENT_SCALE)
);

const showRareTicketHint = computed(
  () =>
    hasChampionTitle.value &&
    isWeeklyRematchRewardAvailable.value &&
    selectedMode.value !== 'draft' &&
    selectedMutators.value.length > 0
);

const rareTicketChancePercent = computed(() =>
  Math.round(LEAGUE_WEEKLY_TICKET_DROP_CHANCE * PERCENT_SCALE)
);

const challengeSubtitle = computed(() => {
  if (!isEligibleForLeague.value) {
    return `Requiere ${LEAGUE_REQUIRED_BADGES} medallas (tenés ${gameStore.state.badges ?? 0}/8)`;
  }
  if (!hasChampionTitle.value) {
    return `1ª Coronación: ₱${formatCurrency(LEAGUE_FIRST_CLEAR_MONEY)} + ${LEAGUE_FIRST_CLEAR_BC} BC + Parche + Píldora`;
  }
  if (selectedMode.value === 'draft') {
    return `Liga Draft: entrada ₱${formatCurrency(LEAGUE_DRAFT_ENTRY_FEE)} · Premio ${LEAGUE_FREE_MODE_BC} BC (sin cooldown)`;
  }
  if (isWeeklyRematchRewardAvailable.value) {
    const projectedBc = Math.floor(LEAGUE_REMATCH_BC * previewBcMultiplier.value);
    return `Revancha Semanal disponible: ₱${formatCurrency(LEAGUE_REMATCH_MONEY)} + ${projectedBc} BC`;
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
    padding="raw"
    variant="retro"
    @close="emit('close')"
  >
    <div
      ref="stageRef"
      class="league-stage"
      :style="{ backgroundImage: `url(${stageBackdropUrl})` }"
    >
      <div class="league-scrim">
        <header class="league-header-bar">
          <span
            class="league-status-badge"
            :class="{
              'is-champion': hasChampionTitle && !activeRun,
              'is-active': Boolean(activeRun),
              'is-locked': !isEligibleForLeague
            }"
          >
            {{ headerStatusBadge }}
          </span>
          <p class="league-intro">
            Enfrentá al Alto Mando y al Campeón en 5 salas consecutivas sin curación gratuita entre
            combates. Usá tu mochila en el pasillo inter-sala.
          </p>
        </header>

        <div class="challengers-strip" role="list" aria-label="Retadores de la Liga Pokémon">
          <div
            v-for="(c, idx) in POKEMON_LEAGUE_CHALLENGERS"
            :id="'league-challenger-preview-' + c.id"
            :key="c.id"
            role="listitem"
            class="challenger-chip"
            :class="{
              'is-champion': c.id === 'champion',
              'is-current': activeRun?.currentRoomIndex === idx
            }"
          >
            <span class="chip-room">SALA {{ idx + 1 }}</span>
            <div class="challenger-pedestal" :class="{ 'is-mystery': isMysteryChampionSlot(idx) }">
              <PVIcon v-if="isMysteryChampionSlot(idx)" name="crown" :size="28" />
              <img
                v-else
                :src="getAssetUrl(ASSET_TYPES.TRAINER, c.spriteId)"
                :alt="c.name"
                width="56"
                height="56"
                draggable="false"
                class="challenger-sprite"
              />
            </div>
            <span class="chip-name">{{ isMysteryChampionSlot(idx) ? 'Retador ?' : c.name }}</span>
            <span class="chip-spec">{{
              isMysteryChampionSlot(idx) ? 'Defensa del Título' : c.specialty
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
              :aria-pressed="selectedMode === 'title_defense'"
              @click="selectedMode = 'title_defense'"
            >
              <span class="mode-title">Defensa del Título</span>
              <span class="mode-desc">Alto Mando Revancha + Ghost/Retador</span>
            </button>
            <button
              id="league-mode-draft-btn"
              type="button"
              class="mode-btn"
              :class="{ active: selectedMode === 'draft' }"
              :aria-pressed="selectedMode === 'draft'"
              @click="selectedMode = 'draft'"
            >
              <span class="mode-title">Liga Draft (Alquiler)</span>
              <span class="mode-desc">
                Draft nv. {{ LEAGUE_DRAFT_LEVEL }} · Entrada ₱{{
                  formatCurrency(LEAGUE_DRAFT_ENTRY_FEE)
                }}
              </span>
            </button>
          </div>

          <div v-if="selectedMode !== 'draft'" class="mutators-section">
            <div class="mutators-header">
              <span class="mutators-heading">Mutadores opcionales</span>
              <span v-if="selectedMutators.length > 0" class="mutators-total-bonus">
                +{{ totalMutatorBonusPercent }}% BC total
              </span>
            </div>
            <div class="mutators-grid">
              <button
                v-for="mutId in LEAGUE_MUTATOR_IDS"
                :id="'league-mutator-' + mutId"
                :key="mutId"
                type="button"
                class="mutator-chip"
                :class="{ active: selectedMutators.includes(mutId) }"
                :aria-pressed="selectedMutators.includes(mutId)"
                @click="toggleMutator(mutId)"
              >
                <span class="mutator-top">
                  <span class="mutator-label">{{ LEAGUE_MUTATOR_CONFIGS[mutId].label }}</span>
                  <span class="mutator-bonus">
                    +{{ Math.round(LEAGUE_MUTATOR_CONFIGS[mutId].bcBonusRatio * PERCENT_SCALE) }}%
                    BC
                  </span>
                </span>
                <span class="mutator-desc">{{ LEAGUE_MUTATOR_CONFIGS[mutId].description }}</span>
              </button>
            </div>
          </div>
        </div>

        <div class="league-reward-banner">
          <span class="reward-main">{{ challengeSubtitle }}</span>
          <span v-if="showRareTicketHint" class="reward-ticket-hint">
            +{{ rareTicketChancePercent }}% chance de ticket raro semanal
          </span>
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
                ? `Enfermera Joy (₱${formatCurrency(lobbyHealCost)})`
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
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.league-stage {
  border-radius: 0 0 $radius-xl $radius-xl;
  overflow: clip;
  background-position: center;
  background-size: cover;
}

.league-scrim {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: 20px;
  background: linear-gradient(
    to bottom,
    Rgb(2 6 23 / 52%),
    Rgb(2 6 23 / 82%) 56%,
    Rgb(2 6 23 / 95%)
  );
}

.league-header-bar {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  text-align: center;
}

.league-status-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 12px;
  border: 1px solid Rgb(148 163 184 / 45%);
  border-radius: $radius-full;
  background: Rgb(15 23 42 / 88%);
  color: var(--white);
  font-size: var(--font-8);
  font-weight: $font-weight-bold;

  &.is-champion {
    background: Rgb(250 204 21 / 16%);
    color: var(--yellow);
    border-color: Rgb(250 204 21 / 55%);
  }

  &.is-active {
    background: Rgb(16 185 129 / 18%);
    color: $emerald-400;
    border-color: $emerald-500;
  }

  &.is-locked {
    background: Rgb(244 63 94 / 15%);
    color: $red-300;
    border-color: Rgb(244 63 94 / 50%);
  }
}

.league-intro {
  max-width: 600px;
  margin: 0;
  color: $gray;
  font-size: var(--font-9);
  line-height: 1.4;
}

.challengers-strip {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(5, minmax(0, 1fr));

  @media (width <= 650px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.challenger-chip {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  min-width: 0;
  padding: 10px 8px;
  border: 1px solid Rgb(255 255 255 / 14%);
  border-radius: $radius-lg;
  background: Rgb(10 15 30 / 84%);
  text-align: center;
  backdrop-filter: Blur(6px);

  &.is-champion {
    background: Rgb(250 204 21 / 12%);
    border-color: Rgb(250 204 21 / 55%);
  }

  &.is-current {
    border-color: $emerald-400;
    box-shadow: $shadow-lg;
  }
}

.chip-room {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-7);
}

.challenger-pedestal {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 64px;
  height: 64px;
  border: 1px solid Rgb(255 255 255 / 12%);
  border-radius: $radius-md;
  background: radial-gradient(circle, Rgb(255 255 255 / 10%), Rgb(2 6 23 / 65%));

  &.is-mystery {
    color: var(--yellow);
    border-color: Rgb(250 204 21 / 45%);
  }
}

.challenger-sprite {
  width: 56px;
  height: 56px;
  object-fit: contain;
  image-rendering: pixelated;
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
  grid-template-columns: repeat(2, minmax(0, 1fr));

  @media (width <= 540px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.mode-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: $spacing-xs;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid Rgb(255 255 255 / 16%);
  border-radius: $radius-lg;
  background: Rgb(10 15 30 / 84%);
  color: $gray;
  text-align: left;
  cursor: pointer;
  backdrop-filter: Blur(6px);

  &.active {
    background: Rgb(250 204 21 / 14%);
    color: var(--yellow);
    border-color: var(--yellow);
  }
}

.mode-title {
  @include pixelated;

  font-size: var(--font-8);
}

.mode-desc {
  color: $gray;
  font-size: var(--font-7);
}

.mutators-section {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.mutators-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-inline: 2px;
}

.mutators-heading {
  color: $gray;
  font-size: var(--font-8);
  font-weight: $font-weight-bold;
}

.mutators-total-bonus {
  color: var(--yellow);
  font-size: var(--font-8);
  font-weight: $font-weight-bold;
}

.mutators-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(2, minmax(0, 1fr));

  @media (width <= 540px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.mutator-chip {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: $spacing-xs;
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid Rgb(255 255 255 / 14%);
  border-radius: $radius-md;
  background: Rgb(10 15 30 / 80%);
  color: $gray;
  text-align: left;
  cursor: pointer;

  &.active {
    background: Rgb(250 204 21 / 15%);
    color: var(--white);
    border-color: var(--yellow);
  }
}

.mutator-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
  width: 100%;
}

.mutator-label {
  color: var(--white);
  font-size: var(--font-8);
  font-weight: $font-weight-bold;
}

.mutator-bonus {
  color: var(--yellow);
  font-size: var(--font-7);
  font-weight: $font-weight-bold;
}

.mutator-desc {
  color: $gray;
  font-size: var(--font-7);
  line-height: 1.3;
}

.league-reward-banner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: 10px 14px;
  border: 1px solid Rgb(250 204 21 / 38%);
  border-radius: $radius-lg;
  background: Rgb(10 15 30 / 86%);
  color: var(--yellow);
  font-size: var(--font-8);
  text-align: center;
  backdrop-filter: Blur(6px);
}

.reward-main {
  font-weight: $font-weight-bold;
}

.reward-ticket-hint {
  color: $emerald-400;
  font-size: var(--font-7);
}

.league-actions-grid {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: repeat(2, minmax(0, 1fr));

  @media (width <= 540px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.hub-btn {
  @include pixelated;

  display: flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-sm;
  padding: 12px 16px;
  border: 1px solid Rgb(255 255 255 / 16%);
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
