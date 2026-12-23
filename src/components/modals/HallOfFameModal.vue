<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { onMounted } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { useLeagueStore } from '@/stores/league';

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

const leagueStore = useLeagueStore();
const { hallOfFameEntries, isLoadingHof } = storeToRefs(leagueStore);

onMounted(() => {
  void leagueStore.loadHallOfFame();
});
</script>

<template>
  <BaseModal
    :id="id"
    :show="show"
    title="SALÓN DE LA FAMA"
    title-color="var(--yellow)"
    header-background="#161a2e"
    max-width="720px"
    variant="retro"
    @close="emit('close')"
  >
    <div class="hof-body">
      <p v-if="isLoadingHof" class="hof-empty">Cargando registros del Salón de la Fama...</p>
      <div v-else-if="hallOfFameEntries.length === 0" class="hof-empty">
        <PVIcon name="hall" :size="16" class="hof-empty-icon" />
        <span>Todavía no hay equipos registrados. ¡Vencé al Campeón Azul en Meseta Añil!</span>
      </div>
      <div v-else class="hof-list">
        <div
          v-for="entry in hallOfFameEntries"
          :id="'hof-entry-' + entry.id"
          :key="entry.id"
          class="hof-card"
        >
          <div class="hof-card-head">
            <span class="hof-trainer">{{ entry.trainerName }}</span>
            <span class="hof-tier">{{
              entry.tier === 'rematch' ? 'REVANCHA' : '1ª CORONACIÓN'
            }}</span>
          </div>
          <div class="hof-team">
            <span
              v-for="(m, idx) in entry.teamSummary"
              :key="entry.id + '-' + idx"
              class="hof-poke-pill"
            >
              {{ m.name }} Nv. {{ m.level }}
            </span>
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

.hof-card-head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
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
</style>
