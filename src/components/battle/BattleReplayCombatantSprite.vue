<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';
import type { FogOfWarSideState } from '@/logic/battle/replay/tacticalReplayEngine.ts';

defineProps<{
  pokemon?: FogOfWarSideState['activePokemon'] | null;
  isPlayer?: boolean;
}>();
</script>

<template>
  <div class="pokemon-sprite-wrap">
    <img
      v-if="pokemon?.sprite"
      :src="pokemon.sprite"
      :alt="pokemon.name || 'Pokemon'"
      class="combatant-sprite"
      :class="isPlayer ? 'player-sprite' : 'enemy-sprite'"
      width="96"
      height="96"
    />
    <PVIcon v-else name="info" :size="32" class="sprite-placeholder" />
  </div>
</template>

<style scoped src="./BattleReplayModal.styles.scss" lang="scss"></style>
