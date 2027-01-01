<script setup lang="ts">
/**
 * src/views/adventure/KantoMmoViewModal.vue
 *
 * Hosts the 4 tab-based views (`home`, `box`, `pokedex`, `gyms`) inside a single
 * retro-modern `<BaseModal>` floating above the full-screen Kanto 2D map so players
 * using the new HUD never flash back to the legacy top-bar/bottom-nav chrome.
 */

import { computed, provide } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import ModalLoadingSkeleton from '@/components/common/ModalLoadingSkeleton.vue';
import { defineResilientAsyncComponent } from '@/logic/utils/resilientComponent';
import { useModalStore } from '@/stores/modals';

const MODAL_LOADING_OPTIONS = {
  loadingComponent: ModalLoadingSkeleton,
  delay: 80
} as const;

const HomeView = defineResilientAsyncComponent(
  () => import('@/views/game/HomeView.vue'),
  3,
  MODAL_LOADING_OPTIONS
);
const BoxView = defineResilientAsyncComponent(
  () => import('@/components/box/BoxView.vue'),
  3,
  MODAL_LOADING_OPTIONS
);
const PokedexView = defineResilientAsyncComponent(
  () => import('@/views/pokemon/PokedexView.vue'),
  3,
  MODAL_LOADING_OPTIONS
);
const GymsView = defineResilientAsyncComponent(
  () => import('@/views/game/GymsView.vue'),
  3,
  MODAL_LOADING_OPTIONS
);

type MmoHostedViewId = 'home' | 'box' | 'pokedex' | 'gyms';

interface HostedViewMeta {
  readonly title: string;
  readonly emoji: string;
  readonly maxWidth: string;
}

const HOSTED_VIEW_META: Readonly<Record<MmoHostedViewId, HostedViewMeta>> = {
  home: { title: 'Inicio', emoji: '🏠', maxWidth: '1080px' },
  box: { title: 'Caja PC', emoji: '💻', maxWidth: '1120px' },
  pokedex: { title: 'Pokédex', emoji: '📖', maxWidth: '1080px' },
  gyms: { title: 'Revanchas — Kanto', emoji: '🏆', maxWidth: '1080px' }
};

const props = defineProps<{
  readonly viewId: MmoHostedViewId | null;
}>();

const emit = defineEmits<(e: 'close') => void>();

const meta = computed<HostedViewMeta | null>(() =>
  props.viewId ? HOSTED_VIEW_META[props.viewId] : null
);

const modalStore = useModalStore();
const isHostedModalTop = computed(
  () =>
    Boolean(props.viewId && meta.value) &&
    modalStore.snapshot.entries.every(
      (entry) =>
        entry.phase === 'closing' ||
        entry.kind === 'battle-arena-modal' ||
        entry.kind === 'kanto-mmo-view-modal'
    )
);
provide('isModalTop', isHostedModalTop);
</script>

<template>
  <BaseModal
    id="kanto-mmo-view-modal"
    :show="Boolean(props.viewId && meta)"
    :title="meta?.title ?? ''"
    :emoji="meta?.emoji ?? ''"
    :max-width="meta?.maxWidth ?? '1080px'"
    max-height="90dvh"
    padding="compact"
    @close="emit('close')"
  >
    <div v-if="props.viewId" :data-hosted-view="props.viewId" class="mmo-hosted-view-body">
      <HomeView v-if="props.viewId === 'home'" />
      <BoxView v-else-if="props.viewId === 'box'" :is-modal-top="isHostedModalTop" />
      <PokedexView v-else-if="props.viewId === 'pokedex'" />
      <GymsView v-else-if="props.viewId === 'gyms'" :read-only="true" />
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
.mmo-hosted-view-body {
  width: 100%;
  min-height: 360px;
  overflow-x: hidden;
  contain: layout;
}
</style>
