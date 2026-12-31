<script setup lang="ts">
import { gsap } from 'gsap';
import { storeToRefs } from 'pinia';
import { computed, nextTick, onMounted, ref } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { deserializePokemonTeam } from '@/logic/auth/savePokemonSerializer';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { logger } from '@/logic/utils/logger';
import { useAudioStore } from '@/stores/audio';
import { useGameStore } from '@/stores/game';
import { useLeagueStore } from '@/stores/league';
import type { HallOfFameEntry } from '@/types/league/league';
import type { Pokemon } from '@/types/pokemon/pokemon';

interface Props {
  id?: string;
  show?: boolean;
}

withDefaults(defineProps<Props>(), {
  id: 'hall-of-fame-modal',
  show: true
});

const emit = defineEmits<{
  close: [];
}>();

const INDUCTION_STAGGER_SEC = 0.22 as const;
const INDUCTION_DUR_SEC = 0.4 as const;
const INDUCTION_Y_OFFSET_PX = 14 as const;
const INDUCTION_SCALE_START = 0.94 as const;
const KANTO_BADGE_LABELS = [
  'Medalla Roca',
  'Medalla Cascada',
  'Medalla Trueno',
  'Medalla Arcoíris',
  'Medalla Alma',
  'Medalla Pantano',
  'Medalla Volcán',
  'Medalla Tierra'
] as const;

const leagueStore = useLeagueStore();
const audioStore = useAudioStore();
const gameStore = useGameStore();
const {
  hallOfFameEntries,
  communityHofEntries,
  isLoadingHof,
  lastRunAwards,
  isFirstCrownCeremonyPending
} = storeToRefs(leagueStore);

function handleClose(): void {
  leagueStore.completeFirstCrownCredits();
  emit('close');
}

const activeTab = ref<'mine' | 'community'>('mine');
const expandedEntryId = ref<string | null>(null);
const showCredits = ref(false);
const ceremonyRef = ref<HTMLElement | null>(null);

const visibleEntries = computed(() =>
  activeTab.value === 'mine' ? hallOfFameEntries.value : communityHofEntries.value
);

const latestTeam = computed<Pokemon[]>(() => {
  const first = hallOfFameEntries.value[0];
  if (!first?.serializedTeam) return [];
  try {
    return deserializePokemonTeam(JSON.parse(first.serializedTeam));
  } catch (err) {
    logger.warn('[HallOfFameModal] Failed to deserialize latest team', { cause: err });
    return [];
  }
});

function resolveExpandedTeam(entry: HallOfFameEntry): Pokemon[] {
  if (!entry.serializedTeam) return [];
  try {
    return deserializePokemonTeam(JSON.parse(entry.serializedTeam));
  } catch (err) {
    logger.warn('[HallOfFameModal] Failed to deserialize expanded team', { cause: err });
    return [];
  }
}

function toggleExpand(id: string): void {
  expandedEntryId.value = expandedEntryId.value === id ? null : id;
}

onMounted(async () => {
  await Promise.all([leagueStore.loadHallOfFame(), leagueStore.loadCommunityHallOfFame()]);
  if (lastRunAwards.value) {
    showCredits.value = true;
  }
  await nextTick();
  if (!ceremonyRef.value) return;
  const reducedMotion =
    typeof globalThis !== 'undefined' &&
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion) return;
  const nodes = ceremonyRef.value.querySelectorAll('.ceremony-slot');
  if (nodes.length > 0) {
    gsap.timeline().from(nodes, {
      opacity: 0,
      y: INDUCTION_Y_OFFSET_PX,
      scale: INDUCTION_SCALE_START,
      duration: INDUCTION_DUR_SEC,
      stagger: INDUCTION_STAGGER_SEC,
      ease: 'power2.out',
      clearProps: 'transform,opacity'
    });
  }
  latestTeam.value.forEach((mon, idx) => {
    gsap.delayedCall(idx * INDUCTION_STAGGER_SEC, () => {
      void audioStore.playCry(mon.id);
    });
  });
});
</script>

<template>
  <BaseModal
    :id="id"
    :show="show"
    title="SALÓN DE LA FAMA"
    title-color="var(--yellow)"
    max-width="760px"
    variant="retro"
    @close="handleClose"
  >
    <div class="hof-body">
      <div v-if="lastRunAwards && showCredits" ref="ceremonyRef" class="ceremony-panel">
        <div class="ceremony-header">
          <span class="ceremony-title">INDUCCIÓN AL SALÓN DE LA FAMA</span>
          <button
            v-if="!isFirstCrownCeremonyPending"
            id="hof-skip-credits-btn"
            type="button"
            class="skip-btn"
            @click="showCredits = false"
          >
            Saltar
          </button>
        </div>

        <div v-if="latestTeam.length > 0" class="ceremony-grid">
          <div v-for="mon in latestTeam" :key="mon.uid" class="ceremony-slot">
            <img
              :src="getAssetUrl(ASSET_TYPES.POKEMON, mon.id)"
              :alt="mon.name"
              width="48"
              height="48"
              class="hof-sprite"
            />
            <span class="slot-name">{{ mon.name }} Nv. {{ mon.level }}</span>
            <span class="slot-item">{{ mon.heldItem || 'Sin objeto' }}</span>
            <span class="slot-moves">{{
              mon.moves
                .filter((m) => Boolean(m))
                .map((m) => m?.name)
                .join(' · ')
            }}</span>
          </div>
        </div>

        <div class="awards-row">
          <div v-if="lastRunAwards.mvp" class="award-chip">
            <strong>MVP:</strong> {{ lastRunAwards.mvp.name }} ({{ lastRunAwards.mvp.kos }} KOs)
          </div>
          <div v-if="lastRunAwards.iron_wall" class="award-chip">
            <strong>Muro de Acero:</strong> {{ lastRunAwards.iron_wall.name }} ({{
              lastRunAwards.iron_wall.damageTaken
            }}
            HP)
          </div>
          <div v-if="lastRunAwards.strategist" class="award-chip">
            <strong>Estratega:</strong> {{ lastRunAwards.strategist.name }}
          </div>
        </div>

        <div class="credits-strip">
          <span class="credits-title">FIN DE LA PRIMERA PARTE — CAMPEÓN DE KANTO</span>
          <div class="badges-parade">
            <span v-for="b in KANTO_BADGE_LABELS" :key="b" class="badge-pill">{{ b }}</span>
          </div>
        </div>
      </div>

      <div class="hof-tabs">
        <button
          id="hof-tab-mine-btn"
          type="button"
          class="hof-tab-btn"
          :class="{ active: activeTab === 'mine' }"
          @click="activeTab = 'mine'"
        >
          Mis Inmortalizaciones
        </button>
        <button
          id="hof-tab-community-btn"
          type="button"
          class="hof-tab-btn"
          :class="{ active: activeTab === 'community' }"
          @click="activeTab = 'community'"
        >
          Campeones de Poké Vicio
        </button>
      </div>

      <div v-if="(gameStore.state.leagueMasterySeals ?? []).length > 0" class="seals-strip">
        <span class="seals-label">Sellos de Maestría:</span>
        <span v-for="seal in gameStore.state.leagueMasterySeals" :key="seal" class="seal-pill">
          {{ seal }}
        </span>
      </div>

      <p v-if="isLoadingHof" class="hof-empty">Cargando registros del Salón de la Fama...</p>
      <div v-else-if="visibleEntries.length === 0" class="hof-empty">
        <PVIcon name="hall" :size="16" class="hof-empty-icon" />
        <span>Todavía no hay equipos registrados. ¡Vencé al Campeón Azul en Meseta Añil!</span>
      </div>
      <div v-else class="hof-list">
        <div
          v-for="entry in visibleEntries"
          :id="'hof-entry-' + entry.id"
          :key="entry.id"
          class="hof-card"
        >
          <button
            :id="'hof-expand-btn-' + entry.id"
            type="button"
            class="hof-card-head-btn"
            @click="toggleExpand(entry.id)"
          >
            <span class="hof-trainer">{{ entry.trainerName }} · #{{ entry.runNumber }}</span>
            <span class="hof-tier">
              {{ entry.mode.toUpperCase() }} ·
              {{
                entry.tier === 'rematch'
                  ? 'REVANCHA'
                  : entry.tier === 'free'
                    ? 'MODO LIBRE'
                    : '1ª CORONACIÓN'
              }}
              <template v-if="entry.turnsCount > 0"> · {{ entry.turnsCount }} turnos</template>
            </span>
          </button>

          <div class="hof-team">
            <span
              v-for="(m, idx) in entry.teamSummary"
              :key="entry.id + '-' + idx"
              class="hof-poke-pill"
            >
              {{ m.name }} Nv. {{ m.level }}
            </span>
          </div>

          <div v-if="expandedEntryId === entry.id && entry.serializedTeam" class="hof-expanded">
            <div
              v-for="fullMon in resolveExpandedTeam(entry)"
              :key="fullMon.uid"
              class="expanded-mon"
            >
              <strong>{{ fullMon.name }}</strong> ({{ fullMon.nature || 'Neutra' }} ·
              {{ fullMon.heldItem || 'Sin objeto' }}) —
              {{
                fullMon.moves
                  .filter((m) => Boolean(m))
                  .map((m) => m?.name)
                  .join(', ')
              }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.hof-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: $spacing-md;
}

.ceremony-panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  padding: 14px;
  border: 1px solid var(--yellow);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 95%);
}

.ceremony-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.ceremony-title {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-9);
}

.skip-btn {
  padding: 4px 10px;
  border: 1px solid Rgb(255 255 255 / 20%);
  border-radius: $radius-sm;
  background: transparent;
  color: $gray;
  font-size: var(--font-7);
  cursor: pointer;
}

.ceremony-grid {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(3, 1fr);

  @media (width <= 620px) {
    grid-template-columns: repeat(2, 1fr);
  }
}

.ceremony-slot {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: 8px;
  border: 1px solid Rgb(255 255 255 / 12%);
  border-radius: $radius-md;
  background: Rgb(0 0 0 / 40%);
  text-align: center;
}

.hof-sprite {
  width: 48px;
  height: 48px;
  image-rendering: pixelated;
  object-fit: contain;
}

.slot-name {
  @include pixelated;

  color: var(--white);
  font-size: var(--font-8);
}

.slot-item {
  color: var(--yellow);
  font-size: var(--font-7);
}

.slot-moves {
  color: $gray;
  font-size: var(--font-7);
}

.awards-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: $spacing-xs;
}

.award-chip {
  padding: 5px 10px;
  border: 1px solid Rgb(250 204 21 / 35%);
  border-radius: $radius-sm;
  background: Rgb(250 204 21 / 10%);
  color: var(--white);
  font-size: var(--font-7);
}

.credits-strip {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding-block-start: 6px;
  border-block-start: 1px dashed Rgb(255 255 255 / 15%);
}

.credits-title {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-8);
}

.badges-parade {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: $spacing-xs;
}

.badge-pill {
  padding: 2px 6px;
  border-radius: $radius-sm;
  background: Rgb(255 255 255 / 8%);
  color: $gray;
  font-size: var(--font-7);
}

.hof-tabs {
  display: grid;
  gap: $spacing-xs;
  grid-template-columns: repeat(2, 1fr);
}

.hof-tab-btn {
  @include pixelated;

  padding: 8px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 85%);
  color: $gray;
  font-size: var(--font-8);
  cursor: pointer;

  &.active {
    color: var(--yellow);
    border-color: var(--yellow);
  }
}

.seals-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-xs;
}

.seals-label {
  color: $gray;
  font-size: var(--font-7);
}

.seal-pill {
  padding: 2px 8px;
  border: 1px solid Rgb(250 204 21 / 30%);
  border-radius: $radius-sm;
  color: var(--yellow);
  font-size: var(--font-7);
}

.hof-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-sm;
  padding: 28px;
  border: 1px dashed Rgb(255 255 255 / 15%);
  border-radius: $radius-lg;
  color: $gray;
  font-size: var(--font-9);
  text-align: center;
}

.hof-empty-icon {
  font-size: var(--font-24);
}

.hof-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.hof-card {
  padding: 12px;
  border: 1px solid Rgb(250 204 21 / 25%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 90%);
}

.hof-card-head-btn {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  margin-block-end: 8px;
  cursor: pointer;
}

.hof-trainer {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-9);
}

.hof-tier {
  color: $gray;
  font-size: var(--font-7);
}

.hof-team {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm-alt;
}

.hof-poke-pill {
  padding: 4px 8px;
  border: 1px solid Rgb(255 255 255 / 12%);
  border-radius: $radius-sm;
  background: Rgb(0 0 0 / 35%);
  color: var(--white);
  font-size: var(--font-8);
}

.hof-expanded {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  margin-block-start: 8px;
  padding-block-start: 8px;
  border-block-start: 1px dashed Rgb(255 255 255 / 15%);
}

.expanded-mon {
  color: $gray;
  font-size: var(--font-7);
}
</style>
