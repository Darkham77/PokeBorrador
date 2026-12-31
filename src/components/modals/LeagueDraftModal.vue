<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { computed, ref, watch } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import { LEAGUE_DRAFT_ENTRY_FEE } from '@/data/world/pokemonLeague';
import { generateLeagueDraftRounds } from '@/logic/league/leagueEngine';
import { ASSET_TYPES, getAssetUrl } from '@/logic/services/assetService';
import { useLeagueStore } from '@/stores/league';
import type { Pokemon } from '@/types/pokemon/pokemon';

interface Props {
  id?: string;
  show?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  id: 'league-draft-modal',
  show: true
});

const emit = defineEmits<{
  close: [];
}>();

const leagueStore = useLeagueStore();
const { activeRun, pendingDraftSwap, lastDraftEnemyPool } = storeToRefs(leagueStore);

const rounds = ref<Pokemon[][]>([]);
const currentRoundIdx = ref(0);
const pickedTeam = ref<Pokemon[]>([]);
const selectedEnemyToSteal = ref<Pokemon | null>(null);

const isSwapMode = computed(() => Boolean(activeRun.value && pendingDraftSwap.value));

watch(
  () => props.show,
  (isOpen) => {
    if (!isOpen) return;
    selectedEnemyToSteal.value = null;
    if (!isSwapMode.value) {
      rounds.value = generateLeagueDraftRounds();
      currentRoundIdx.value = 0;
      pickedTeam.value = [];
    }
  },
  { immediate: true }
);

const currentOptions = computed<Pokemon[]>(() => rounds.value[currentRoundIdx.value] ?? []);
const pickedCountInRound = computed(() => pickedTeam.value.length - currentRoundIdx.value * 2);

function isPicked(uid: string): boolean {
  return pickedTeam.value.some((p) => p.uid === uid);
}

function handlePickOption(mon: Pokemon): void {
  if (isPicked(mon.uid)) return;
  pickedTeam.value = [...pickedTeam.value, mon];
  if (pickedCountInRound.value >= 2) {
    if (currentRoundIdx.value < rounds.value.length - 1) {
      currentRoundIdx.value += 1;
    } else {
      const started = leagueStore.startLeagueRun({
        mode: 'draft',
        draftTeam: pickedTeam.value
      });
      if (started) {
        emit('close');
      }
    }
  }
}

function handleConfirmSwap(replaceIdx: number): void {
  if (!selectedEnemyToSteal.value) return;
  leagueStore.applyDraftSwap(replaceIdx, selectedEnemyToSteal.value);
  emit('close');
}

function handleSkipSwap(): void {
  leagueStore.skipDraftSwap();
  emit('close');
}
</script>

<template>
  <BaseModal
    :id="id"
    :show="show"
    :title="isSwapMode ? 'INTERCAMBIO DRAFT POST-SALA' : 'LIGA DRAFT DE MESETA AÑIL'"
    title-color="var(--yellow)"
    max-width="760px"
    variant="retro"
    @close="emit('close')"
  >
    <div v-if="isSwapMode" class="draft-body">
      <p class="draft-subtitle">
        Podés reclutar 1 Pokémon del rival derrotado reemplazando 1 de tu equipo Draft, o continuar
        sin cambios.
      </p>

      <div class="draft-section-label">1. Elegí un Pokémon rival para reclutar:</div>
      <div class="draft-grid">
        <button
          v-for="enemyMon in lastDraftEnemyPool"
          :id="'draft-steal-' + enemyMon.uid"
          :key="enemyMon.uid"
          type="button"
          class="draft-card"
          :class="{ 'is-selected': selectedEnemyToSteal?.uid === enemyMon.uid }"
          @click="selectedEnemyToSteal = enemyMon"
        >
          <img
            :src="getAssetUrl(ASSET_TYPES.POKEMON, enemyMon.id)"
            :alt="enemyMon.name"
            width="64"
            height="64"
            class="draft-sprite"
          />
          <span class="draft-name">{{ enemyMon.name }}</span>
          <span class="draft-meta">Nv. {{ enemyMon.level }}</span>
        </button>
      </div>

      <div v-if="selectedEnemyToSteal" class="draft-replace-box">
        <div class="draft-section-label">
          2. Elegí qué Pokémon de tu equipo reemplazar por {{ selectedEnemyToSteal.name }}:
        </div>
        <div class="draft-grid">
          <button
            v-for="(ownMon, idx) in activeRun?.draftTeam ?? []"
            :id="'draft-replace-' + idx"
            :key="ownMon.uid"
            type="button"
            class="draft-card"
            @click="handleConfirmSwap(idx)"
          >
            <img
              :src="getAssetUrl(ASSET_TYPES.POKEMON, ownMon.id)"
              :alt="ownMon.name"
              width="64"
              height="64"
              class="draft-sprite"
            />
            <span class="draft-name">{{ ownMon.name }}</span>
            <span class="draft-meta">HP {{ ownMon.hp ?? 0 }}/{{ ownMon.maxHp ?? 0 }}</span>
          </button>
        </div>
      </div>

      <div class="draft-footer">
        <button id="draft-skip-swap-btn" type="button" class="draft-btn" @click="handleSkipSwap">
          Mantener equipo actual
        </button>
      </div>
    </div>

    <div v-else class="draft-body">
      <p class="draft-subtitle">
        Ronda {{ currentRoundIdx + 1 }} / {{ rounds.length }} — Elegí 2 Pokémon por ronda (6 en
        total). Inscripción: ₱{{ LEAGUE_DRAFT_ENTRY_FEE.toLocaleString() }}.
      </p>

      <div class="draft-grid">
        <button
          v-for="mon in currentOptions"
          :id="'draft-pick-' + mon.id"
          :key="mon.uid"
          type="button"
          class="draft-card"
          :disabled="isPicked(mon.uid)"
          @click="handlePickOption(mon)"
        >
          <img
            :src="getAssetUrl(ASSET_TYPES.POKEMON, mon.id)"
            :alt="mon.name"
            width="64"
            height="64"
            class="draft-sprite"
          />
          <span class="draft-name">{{ mon.name }}</span>
          <span class="draft-meta">Nv. {{ mon.level }} · {{ mon.ability || 'Estándar' }}</span>
          <span class="draft-moves">
            {{
              mon.moves
                .filter((m) => Boolean(m))
                .map((m) => m?.name)
                .join(' · ')
            }}
          </span>
        </button>
      </div>

      <div class="draft-picked-strip">
        <span class="draft-section-label">Tu equipo Draft ({{ pickedTeam.length }}/6):</span>
        <div class="picked-pills">
          <span v-for="p in pickedTeam" :key="p.uid" class="picked-pill">{{ p.name }}</span>
        </div>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.draft-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: $spacing-md;
}

.draft-subtitle {
  margin: 0;
  color: $gray;
  font-size: var(--font-8);
  text-align: center;
}

.draft-section-label {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-8);
}

.draft-grid {
  display: grid;
  gap: $spacing-sm;
  grid-template-columns: repeat(3, 1fr);

  @media (width <= 640px) {
    grid-template-columns: 1fr;
  }
}

.draft-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: 12px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 90%);
  color: var(--white);
  text-align: center;
  cursor: pointer;

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  &.is-selected {
    background: Rgb(250 204 21 / 12%);
    border-color: var(--yellow);
  }
}

.draft-sprite {
  width: 64px;
  height: 64px;
  image-rendering: pixelated;
  object-fit: contain;
}

.draft-name {
  @include pixelated;

  font-size: var(--font-9);
}

.draft-meta {
  color: var(--yellow);
  font-size: var(--font-7);
}

.draft-moves {
  color: $gray;
  font-size: var(--font-7);
  line-height: 1.3;
}

.draft-picked-strip {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.picked-pills {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.picked-pill {
  padding: 4px 10px;
  border: 1px solid Rgb(250 204 21 / 30%);
  border-radius: $radius-sm;
  background: Rgb(0 0 0 / 40%);
  color: var(--white);
  font-size: var(--font-8);
}

.draft-footer {
  display: flex;
  justify-content: flex-end;
}

.draft-btn {
  @include pixelated;

  padding: 10px 16px;
  border: 1px solid Rgb(255 255 255 / 20%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 90%);
  color: var(--white);
  font-size: var(--font-8);
  cursor: pointer;
}
</style>
