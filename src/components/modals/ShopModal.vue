<script setup lang="ts">
import { computed, toRef, useTemplateRef } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import ShopSearchControls from '@/components/common/ShopSearchControls.vue';
// Sub-components
import UnifiedSidebar from '@/components/common/UnifiedSidebar.vue';
import { useShopLogic } from '@/composables/inventory/useShopLogic';
import { useShopKeyboardNav } from '@/composables/ui/useShopKeyboardNav';
import { formatCurrency } from '@/logic/utils/formatters';
import { useGameStore } from '@/stores/game';
import { useShopStore } from '@/stores/inventory/shop';
import { useUIStore } from '@/stores/ui';

import ShopItemCard from './shop/ShopItemCard.vue';

interface Props {
  show?: boolean;
  initialCategory?: string;
}

const props = withDefaults(defineProps<Props>(), {
  show: false,
  initialCategory: 'todos'
});

const emit = defineEmits<(e: 'close') => void>();

const gameStore = useGameStore();
const shopStore = useShopStore();

const ui = useUIStore();
const isSmallScreen = computed(() => ui.isSmallScreen);
const modalContainerRef = useTemplateRef<HTMLElement>('modalContainerRef');
const gridWrapperRef = useTemplateRef<HTMLElement>('gridWrapperRef');

const {
  activeMainTab,
  activeTab,
  search,
  sortKey,
  sortOrder,
  affordableOnly,
  filteredItems,
  availableCategories
} = useShopLogic({
  isBCShop: false,
  initialCategory: props.initialCategory,
  show: toRef(props, 'show'),
  cardSelector: '.shop-item-card'
});

const close = (): void => {
  emit('close');
};

const { selectedIndex, isActive: isShopActive } = useShopKeyboardNav({
  show: () => props.show,
  containerRef: modalContainerRef,
  gridRef: gridWrapperRef,
  cardSelector: '.shop-item-card',
  toolbarSelector: '.shop-search-toolbar button',
  items: filteredItems,
  activeTab,
  availableCategories,
  activeMainTab,
  onAdjustQuantity: (item, delta) => {
    if ((gameStore.state.trainerLevel || 1) < (item.unlockLv || 1)) return;
    shopStore.setQuantity(item.id, shopStore.getQuantity(item.id) + delta);
  },
  onConfirm: (item) => {
    if ((gameStore.state.trainerLevel || 1) < (item.unlockLv || 1)) {
      ui.notify('¡Objeto bloqueado! Sube tu nivel de entrenador.', '🔒');
      return;
    }
    shopStore.buyItem(item.id);
  }
});
</script>

<template>
  <BaseModal
    :show="show"
    :type="isSmallScreen ? 'fullscreen' : 'center'"
    :max-width="isSmallScreen ? '100dvw' : '900px'"
    variant="retro"
    padding="raw"
    @close="close"
  >
    <!-- Cabecera Premium Unificada -->
    <template #header>
      <div class="shop-modal-header">
        <div class="shop-title-group">
          <span class="emoji">🛒</span>
          <div class="title-text-wrap">
            <span class="main-title">POKÉ MARKET</span>
            <span class="sub-title">TIENDA DE OBJETOS</span>
          </div>
        </div>

        <div class="header-stats">
          <!-- Mis Créditos -->
          <div class="stat-node money">
            <span class="shop-stat-label">MIS CRÉDITOS</span>
            <span class="value">₱{{ formatCurrency(gameStore.state.money) }}</span>
          </div>

          <!-- Nivel Entrenador -->
          <div class="stat-node level">
            <span class="shop-stat-label">NIVEL ENTRENADOR</span>
            <span class="value">Nv. {{ gameStore.state.trainerLevel }}</span>
          </div>
        </div>
      </div>
    </template>

    <div ref="modalContainerRef" class="shop-modal-container">
      <!-- Sidebar de Categorías -->
      <UnifiedSidebar
        v-model:active-category="activeTab"
        :main-tab="activeMainTab"
        :available-categories="availableCategories"
        accent-color="var(--yellow)"
      />

      <!-- Contenido Principal -->
      <div class="shop-main">
        <!-- Pestañas Principales en el modal de Tienda -->
        <div class="modal-main-tabs">
          <kbd v-if="!ui.isTouchDevice" class="modal-tab-keycap" aria-hidden="true">Q</kbd>
          <button
            id="shop-main-tab-productos"
            class="modal-tab-btn"
            :class="{ active: activeMainTab === 'productos' }"
            @click.stop="activeMainTab = 'productos'"
          >
            Productos
          </button>
          <button
            id="shop-main-tab-materiales"
            class="modal-tab-btn"
            :class="{ active: activeMainTab === 'materiales' }"
            @click.stop="activeMainTab = 'materiales'"
          >
            Materiales
          </button>
          <kbd v-if="!ui.isTouchDevice" class="modal-tab-keycap" aria-hidden="true">E</kbd>
        </div>

        <!-- Buscador de Objetos -->
        <div class="shop-search-toolbar">
          <ShopSearchControls
            v-model:search="search"
            v-model:sort-key="sortKey"
            v-model:sort-order="sortOrder"
          />
          <button
            id="shop-affordable-only-toggle"
            type="button"
            class="shop-affordable-toggle"
            :class="{ active: affordableOnly }"
            :aria-pressed="affordableOnly"
            @click.stop="affordableOnly = !affordableOnly"
          >
            Solo lo que puedo pagar
          </button>
        </div>

        <!-- Rejilla de Objetos -->
        <div ref="gridWrapperRef" class="shop-grid-wrapper custom-scrollbar">
          <div v-if="filteredItems.length > 0" class="shop-premium-grid">
            <ShopItemCard
              v-for="(item, idx) in filteredItems"
              :key="item.id"
              :item="item"
              :is-kb-selected="!ui.isTouchDevice && isShopActive && idx === selectedIndex"
            />
          </div>

          <!-- Empty State -->
          <section v-else class="shop-empty-state">
            <PVIcon name="search" :size="16" class="empty-icon" />
            <div class="empty-text">
              <h3>Sin resultados</h3>
              <p>Prueba con otros términos de búsqueda en esta sección</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/components/shop' as *;
@include shop-main-tabs(var(--yellow), var(--black), var(--yellow-light));
</style>
