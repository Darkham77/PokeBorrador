<script setup lang="ts">
import PVIcon from '@/components/common/PVIcon.vue';
import type { VisibleCardActions } from '@/components/pokemon/pokemonDisplayCardHelper.ts';

interface Props {
  pokemonUid: string;
  index: number;
  visibleActions: VisibleCardActions;
  hasHeldItem: boolean;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  openItem: [index: number];
  unequipItem: [index: number];
  openDetail: [index: number];
  sendToBox: [index: number];
  select: [index: number];
}>();
</script>

<template>
  <div class="card-footer">
    <div class="pdc-action-grid">
      <button
        v-if="props.visibleActions.item"
        :id="`pokemon-use-item-${props.pokemonUid}`"
        class="footer-btn item-btn"
        @click.stop="emit('openItem', props.index)"
      >
        <PVIcon name="bag" :size="16" /> USAR OBJETO
      </button>
      <button
        v-if="props.visibleActions.item"
        id="pokemon-display-action-footer-btn-quitar-objeto"
        class="footer-btn unequip-btn"
        :disabled="!props.hasHeldItem"
        @click.stop="emit('unequipItem', props.index)"
      >
        <PVIcon name="error" :size="16" /> QUITAR OBJETO
      </button>
      <button
        v-if="props.visibleActions.details"
        id="pokemon-display-action-footer-btn-datos"
        class="footer-btn data-btn"
        @click.stop="emit('openDetail', props.index)"
      >
        <span class="emoji">📊</span> DATOS
      </button>
      <button
        v-if="props.visibleActions.box"
        id="pokemon-display-action-footer-btn-caja"
        class="footer-btn box-btn"
        @click.stop="emit('sendToBox', props.index)"
      >
        <PVIcon name="box" :size="16" /> CAJA
      </button>
      <button
        v-if="props.visibleActions.replace"
        id="pokemon-display-action-footer-btn-reemplazar"
        class="footer-btn replace-btn"
        @click.stop="emit('select', props.index)"
      >
        <PVIcon name="refresh" :size="16" /> REEMPLAZAR
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/components/pokemon-display-card' as *;
</style>
