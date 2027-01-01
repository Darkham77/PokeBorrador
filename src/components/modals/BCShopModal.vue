<script setup lang="ts">
import { computed, toRef, useTemplateRef } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import ShopEmptyState from '@/components/common/ShopEmptyState.vue';
import ShopSearchControls from '@/components/common/ShopSearchControls.vue';
import UnifiedSidebar from '@/components/common/UnifiedSidebar.vue';
import { useShopLogic } from '@/composables/inventory/useShopLogic';
import { useShopKeyboardNav } from '@/composables/ui/useShopKeyboardNav';
import { formatCurrency } from '@/logic/utils/formatters';
import { useGameStore } from '@/stores/game';
import { useShopStore } from '@/stores/inventory/shop';
import { useUIStore } from '@/stores/ui';

import BCShopItemCard from './bc-shop/BCShopItemCard.vue';

interface Props {
  show?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  show: false
});

const emit = defineEmits<(e: 'close') => void>();

const gameStore = useGameStore();
const shopStore = useShopStore();
const PORYGON_BC_COST = 2500 as const;
const PORYGON_REWARD_LEVEL = 20 as const;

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
  isBCShop: true,
  initialCategory: 'todos',
  show: toRef(props, 'show'),
  cardSelector: '.bc-shop-item-card'
});

const close = (): void => {
  emit('close');
};

const { selectedIndex, isActive: isShopActive } = useShopKeyboardNav({
  show: () => props.show,
  containerRef: modalContainerRef,
  gridRef: gridWrapperRef,
  cardSelector: '.bc-shop-item-card',
  items: filteredItems,
  activeTab,
  availableCategories,
  activeMainTab,
  onConfirm: (item) => {
    shopStore.buyItemBC(item.id);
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
    accent-color="var(--purple)"
    @close="close"
  >
    <!-- Premium Header -->
    <template #header>
      <div class="bc-shop-modal-header">
        <div class="bc-shop-title-group">
          <span class="emoji">🎖️</span>
          <div class="title-text-wrap">
            <span class="main-title">BC SHOP</span>
            <span class="sub-title">BATTLE CLUB EXCLUSIVOS</span>
          </div>
        </div>

        <div class="header-stats">
          <!-- Battle Coins -->
          <div class="stat-node coins">
            <span class="shop-stat-label">MIS BATTLE COINS</span>
            <span class="value">
              <i class="fas fa-coins currency-icon-purple" />
              {{ formatCurrency(gameStore.state.battleCoins || 0) }}
            </span>
          </div>

          <!-- Trainer Level -->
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
        accent-color="#c084fc"
      />

      <!-- Main Content Area -->
      <div class="shop-main">
        <!-- Pestañas Principales en el modal de Tienda BC -->
        <div class="modal-main-tabs">
          <kbd v-if="!ui.isTouchDevice" class="modal-tab-keycap" aria-hidden="true">Q</kbd>
          <button
            class="modal-tab-btn"
            :class="{ active: activeMainTab === 'productos' }"
            @click.stop="activeMainTab = 'productos'"
          >
            Productos
          </button>
          <button
            class="modal-tab-btn"
            :class="{ active: activeMainTab === 'materiales' }"
            @click.stop="activeMainTab = 'materiales'"
          >
            Materiales
          </button>
          <kbd v-if="!ui.isTouchDevice" class="modal-tab-keycap" aria-hidden="true">E</kbd>
        </div>

        <!-- Object Search Bar -->
        <div v-if="activeMainTab === 'productos'" class="bc-featured-pokemon">
          <div class="featured-info">
            <span class="emoji">🔷</span>
            <div>
              <strong>PORYGON (Nv. {{ PORYGON_REWARD_LEVEL }})</strong>
              <p>Canje especial de Battle Club hasta la apertura del Casino.</p>
            </div>
          </div>
          <button
            id="bc-shop-buy-porygon-btn"
            type="button"
            class="btn-vicio-primary"
            :disabled="(gameStore.state.battleCoins || 0) < PORYGON_BC_COST"
            @click="shopStore.buyPokemonBC('porygon', PORYGON_BC_COST, PORYGON_REWARD_LEVEL)"
          >
            CANJEAR · {{ formatCurrency(PORYGON_BC_COST) }} BC
          </button>
        </div>

        <div class="shop-search-toolbar">
          <ShopSearchControls
            v-model:search="search"
            v-model:sort-key="sortKey"
            v-model:sort-order="sortOrder"
            placeholder="Buscar artículo exclusivo..."
            accent-color="#c084fc"
          >
            <template #price-icon>
              <!-- Coin stack SVG — same technique as the star, no FA dependency -->
              <svg
                viewBox="0 0 24 24"
                class="w-4 h-4 text-emerald-400 shrink-0"
                fill="currentColor"
                xmlns="http://www.w3.org/2000/svg"
              >
                <!-- Bottom coin -->
                <ellipse cx="12" cy="17" rx="8" ry="3" opacity="0.7" />
                <!-- Middle coin -->
                <ellipse cx="12" cy="13" rx="8" ry="3" opacity="0.85" />
                <!-- Top coin -->
                <ellipse cx="12" cy="9" rx="8" ry="3" />
                <!-- Vertical sides connecting coins -->
                <rect x="4" y="9" width="16" height="4" opacity="0" />
              </svg>
            </template>
          </ShopSearchControls>
          <button
            id="bc-shop-affordable-only-toggle"
            type="button"
            class="shop-affordable-toggle bc"
            :class="{ active: affordableOnly }"
            :aria-pressed="affordableOnly"
            @click.stop="affordableOnly = !affordableOnly"
          >
            Solo lo que puedo pagar
          </button>
        </div>

        <!-- Items Grid -->
        <div ref="gridWrapperRef" class="bc-shop-grid-wrapper custom-scrollbar">
          <div v-if="filteredItems.length > 0" class="bc-shop-premium-grid">
            <BCShopItemCard
              v-for="(item, idx) in filteredItems"
              :key="item.id"
              :item="item"
              :is-kb-selected="!ui.isTouchDevice && isShopActive && idx === selectedIndex"
            />
          </div>

          <!-- Empty State -->
          <ShopEmptyState v-else />
        </div>
      </div>
    </div>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/core/tools' as *;

.bc-featured-pokemon {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-md;
  padding: 12px 16px;
  border: 1px solid var(--purple);
  border-radius: $radius-md;
  background: Rgb(192 132 252 / 10%);
  margin-bottom: $spacing-md;

  .featured-info {
    display: flex;
    align-items: center;
    gap: $spacing-sm;

    strong {
      @include pixelated;

      color: var(--yellow);
      font-size: var(--font-11);
    }

    p {
      @include pixelated;

      margin: 2px 0 0;
      color: var(--white);
      font-size: var(--font-10);
      opacity: 0.85;
    }
  }
}
</style>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;
@use '@/styles/components/shop' as *;
@include shop-main-tabs(var(--purple), var(--white), var(--purple-light));
</style>
