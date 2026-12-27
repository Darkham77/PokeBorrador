<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { computed } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { makePokemon } from '@/logic/pokemon/pokemonFactory';
import { useBattleStore } from '@/stores/battle/battle';
import { useGameStore } from '@/stores/game';
import { useLeagueStore } from '@/stores/league';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import type { Pokemon } from '@/types/pokemon/pokemon';

interface Props {
  id?: string;
  show?: boolean;
}

withDefaults(defineProps<Props>(), {
  id: 'league-corridor-modal',
  show: true
});

const emit = defineEmits<{
  close: [];
}>();

const leagueStore = useLeagueStore();
const battleStore = useBattleStore();
const gameStore = useGameStore();
const modalStore = useModalStore();
const uiStore = useUIStore();

const { activeRun, currentChallenger } = storeToRefs(leagueStore);

const roomLabel = computed(() => {
  const idx = activeRun.value?.currentRoomIndex ?? 0;
  return `SALA ${idx + 1} / 5`;
});

const openBag = (): void => {
  modalStore.open('Inventory');
};

const openTeam = (): void => {
  modalStore.open('TeamManagement');
};

const handleStartRoom = async (): Promise<void> => {
  const run = activeRun.value;
  const challenger = currentChallenger.value;
  if (!run || !challenger || battleStore.isBattleActive) return;

  const roster = run.tier === 'rematch' ? challenger.rematchTeam : challenger.initialTeam;
  const enemyTeam: Pokemon[] = [];
  for (const spec of roster) {
    const mon = makePokemon(
      spec.speciesId,
      spec.level,
      spec.heldItem ? { heldItem: spec.heldItem } : {}
    );
    if (mon) enemyTeam.push(mon);
  }
  const lead = enemyTeam[0];
  if (!lead) {
    uiStore.notify('No se pudo preparar el equipo del retador.', '⚠️');
    return;
  }

  emit('close');
  await battleStore.startBattle(lead, {
    isTrainer: true,
    isLeague: true,
    cannotEscape: true,
    wasSearching: false,
    locationId: 'indigo_plateau',
    trainerName: challenger.name,
    trainerSprite: challenger.spriteId,
    trainerQuote: challenger.introLine,
    enemyTeam
  });
};
</script>

<template>
  <BaseModal
    :id="id"
    :show="show"
    :title="`PASILLO INTER-SALA - ${roomLabel}`"
    title-color="var(--yellow)"
    header-background="#161a2e"
    max-width="640px"
    variant="retro"
    @close="emit('close')"
  >
    <div v-if="currentChallenger" class="corridor-body">
      <div class="next-challenger-card">
        <span class="next-label">PRÓXIMO RETADOR</span>
        <span class="next-name">{{ currentChallenger.name }}</span>
        <span class="next-spec"
          >{{ currentChallenger.title }} - Tipo {{ currentChallenger.specialty }}</span
        >
        <p class="next-quote">"{{ currentChallenger.introLine }}"</p>
      </div>

      <div class="team-status-list">
        <div
          v-for="(poke, idx) in gameStore.state.team"
          :id="'league-corridor-poke-' + idx"
          :key="poke ? poke.uid : 'empty-' + idx"
          class="status-row"
        >
          <span class="status-name">{{ poke ? poke.name : 'Vacío' }}</span>
          <span v-if="poke" class="status-hp"> HP {{ poke.hp ?? 0 }} / {{ poke.maxHp ?? 0 }} </span>
        </div>
      </div>

      <div class="corridor-actions">
        <button id="league-corridor-bag-btn" type="button" class="corr-btn" @click="openBag">
          <PVIcon name="bag" :size="16" />
          <span>Mochila</span>
        </button>
        <button id="league-corridor-team-btn" type="button" class="corr-btn" @click="openTeam">
          <PVIcon name="bolt" :size="16" />
          <span>Equipo</span>
        </button>
        <button
          id="league-corridor-next-btn"
          type="button"
          class="corr-btn corr-btn-primary"
          @click="handleStartRoom"
        >
          Avanzar a {{ roomLabel }}
        </button>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.corridor-body {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: $spacing-md;
}

.next-challenger-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-xs;
  padding: 14px;
  border: 1px solid Rgb(250 204 21 / 30%);
  border-radius: $radius-lg;
  background: Rgb(15 23 42 / 90%);
  text-align: center;
}

.next-label {
  @include pixelated;

  color: var(--yellow);
  font-size: var(--font-7);
}

.next-name {
  @include pixelated;

  color: var(--white);
  font-size: var(--font-12);
}

.next-spec {
  color: $gray;
  font-size: var(--font-8);
}

.next-quote {
  margin: 6px 0 0;
  color: var(--white);
  font-size: var(--font-8);
  font-style: italic;
}

.team-status-list {
  display: grid;
  gap: $spacing-sm-alt;
  grid-template-columns: repeat(2, 1fr);
}

.status-row {
  display: flex;
  justify-content: space-between;
  padding: 6px 10px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-sm;
  background: Rgb(0 0 0 / 35%);
  font-size: var(--font-8);
}

.status-name {
  color: var(--white);
}

.status-hp {
  color: $gray;
}

.corridor-actions {
  display: flex;
  justify-content: space-between;
  gap: $spacing-sm;
}

.corr-btn {
  @include pixelated;

  display: inline-flex;
  justify-content: center;
  align-items: center;
  gap: $spacing-sm-alt;
  padding: 10px 12px;
  border: 1px solid Rgb(255 255 255 / 15%);
  border-radius: $radius-md;
  background: Rgb(15 23 42 / 90%);
  color: var(--white);
  font-size: var(--font-8);
  flex: 1;
  cursor: pointer;
}

.corr-btn-primary {
  background: var(--yellow);
  color: var(--black);
  border-color: var(--yellow);
}
</style>
