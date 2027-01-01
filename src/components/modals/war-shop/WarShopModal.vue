<script setup lang="ts">
import { gsap } from 'gsap';
import { ref, computed, watch, nextTick, onMounted, inject, useTemplateRef, type Ref } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import ShopEmptyState from '@/components/common/ShopEmptyState.vue';
import ShopSearchControls from '@/components/common/ShopSearchControls.vue';
import UnifiedSidebar from '@/components/common/UnifiedSidebar.vue';
import { useShopKeyboardNav } from '@/composables/ui/useShopKeyboardNav';
import { SHOP_ITEMS } from '@/data/inventory/items';
import { useGameStore } from '@/stores/game';
import { useShopStore } from '@/stores/inventory/shop';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import { useWarStore } from '@/stores/war';
import type { Item } from '@/types/inventory/items';
import type { ItemSortKey, SortOrder } from '@/types/system/game';

import { sortWarShopItems } from './warShopHelpers.ts';
import WarShopItemCard from './WarShopItemCard.vue';

const uiStore = useUIStore();
const warStore = useWarStore();
const gameStore = useGameStore();
const shopStore = useShopStore();
const isModalTop = inject<Ref<boolean>>('isModalTop', ref(false));
const isShopActive = computed(() => props.show && isModalTop.value);
const modalContainerRef = useTemplateRef<HTMLElement>('modalContainerRef');
const gridWrapperRef = useTemplateRef<HTMLElement>('gridWrapperRef');
const isBuying = ref(false);

const WAR_SHOP_CARD_INITIAL_OPACITY = 0;
const WAR_SHOP_CARD_INITIAL_Y_OFFSET = 15;
const WAR_SHOP_CARD_INITIAL_SCALE = 0.95;
const WAR_SHOP_GRID_ANIM_STAGGER_SEC = 0.02;

interface Props {
  id?: string;
  show?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  id: 'war-shop-modal',
  show: true
});

const emit = defineEmits<(e: 'close') => void>();

const isSmallScreen = computed(() => uiStore.isSmallScreen);

const activeTab = ref('todos');
const search = ref('');
const sortKey = ref<ItemSortKey>('name');
const sortOrder = ref<SortOrder>('asc');

const filteredItems = computed<Item[]>(() => {
  const coins = warStore.warCoins || 0;
  const trainerLevel = gameStore.state.trainerLevel || 1;

  const items = (SHOP_ITEMS as readonly Item[]).filter((item) => {
    // domain-ok: Open dynamic text or non-domain string payload
    if (!item.showInWarShop) return false;
    const resolvedCat = item.cat || 'otros';
    if (activeTab.value !== 'todos' && resolvedCat !== activeTab.value) return false;
    if (search.value && !item.name.toLowerCase().includes(search.value.toLowerCase())) return false;
    return true;
  });

  return sortWarShopItems(items, sortKey.value, sortOrder.value, coins, trainerLevel);
});

const availableCategories = computed<string[]>(() => {
  const cats = new Set<string>();
  for (const item of SHOP_ITEMS as readonly Item[]) {
    // domain-ok: Open dynamic text or non-domain string payload
    if (!item.showInWarShop) continue;
    cats.add(item.cat || 'otros');
  }
  return Array.from(cats);
});

const { selectedIndex } = useShopKeyboardNav({
  isActive: isShopActive,
  containerRef: modalContainerRef,
  gridRef: gridWrapperRef,
  cardSelector: '.war-shop-item-card',
  items: filteredItems,
  activeTab,
  availableCategories,
  onConfirm: async (item) => {
    if (isBuying.value) return;
    isBuying.value = true;
    try {
      await shopStore.buyItemWar(item.id);
    } finally {
      isBuying.value = false;
    }
  }
});

const animateGrid = async (): Promise<void> => {
  await nextTick();
  const cards = document.querySelectorAll('.war-shop-item-card');
  if (cards.length > 0) {
    gsap.killTweensOf(cards);
    gsap.fromTo(
      cards,
      {
        opacity: WAR_SHOP_CARD_INITIAL_OPACITY,
        y: WAR_SHOP_CARD_INITIAL_Y_OFFSET,
        scale: WAR_SHOP_CARD_INITIAL_SCALE
      },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.2,
        stagger: WAR_SHOP_GRID_ANIM_STAGGER_SEC,
        ease: 'power1.out',
        clearProps: 'transform,scale'
      }
    );
  }
};

watch([activeTab, search], () => {
  animateGrid();
});

watch(
  () => props.show,
  (val) => {
    if (val) {
      activeTab.value = 'todos';
      search.value = '';
      animateGrid();
    }
  }
);

onMounted(() => {
  warStore.loadWarData();
});

const closeWarShop = (): void => {
  emit('close');
};

// Shim for legacy code
if (typeof globalThis.window !== 'undefined') {
  Reflect.set(globalThis, 'showWarShop', () => {
    useModalStore().open('WarShop');
  });
  Reflect.set(globalThis, 'closeWarShop', () => {
    useModalStore().close('WarShop');
  });
  Reflect.set(globalThis, 'renderWarShop', () => {
    // No-op, Vue handles reactivity
  });
}
</script>

<template>
  <BaseModal
    :id="id"
    :show="show"
    :type="isSmallScreen ? 'fullscreen' : 'center'"
    :max-width="isSmallScreen ? '100dvw' : '900px'"
    variant="retro"
    padding="raw"
    accent-color="#ef4444"
    @close="closeWarShop"
  >
    <!-- Premium Header -->
    <template #header>
      <div class="war-shop-modal-header">
        <div class="war-shop-title-group">
          <span class="emoji">🚩</span>
          <div class="title-text-wrap">
            <span class="main-title">TIENDA DE GUERRA</span>
            <span class="sub-title">CANJE DE MONEDAS FACCIONARIAS</span>
          </div>
        </div>

        <div class="header-stats">
          <!-- Monedas -->
          <div class="stat-node coins">
            <span class="shop-stat-label">MIS MONEDAS</span>
            <span class="value">
              <i class="fa-solid fa-bolt-lightning currency-icon-red" />
              {{ warStore.warCoins }}
            </span>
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
        main-tab="productos"
        :available-categories="availableCategories"
        accent-color="#ef4444"
      />

      <!-- Contenido Principal -->
      <div class="shop-main">
        <!-- Buscador de Objetos -->
        <ShopSearchControls
          v-model:search="search"
          v-model:sort-key="sortKey"
          v-model:sort-order="sortOrder"
          placeholder="Buscar artículo de guerra..."
          accent-color="#ef4444"
        >
          <template #price-icon>
            <i
              class="fa-solid fa-bolt-lightning sort-label"
              style="color: var(--red-light); font-size: var(--font-8); line-height: 1"
            />
          </template>
        </ShopSearchControls>

        <!-- Rejilla de Objetos -->
        <div ref="gridWrapperRef" class="shop-grid-wrapper custom-scrollbar">
          <!-- Hint Message Banner -->
          <div class="war-shop-hint-banner">
            <PVIcon name="info" :size="16" class="info-icon" />
            <span class="hint-text">Gana monedas participando en la Dominancia de Kanto.</span>
          </div>

          <div v-if="filteredItems.length > 0" class="shop-premium-grid">
            <WarShopItemCard
              v-for="(item, idx) in filteredItems"
              :key="item.id"
              :item="item"
              :is-kb-selected="!uiStore.isTouchDevice && isShopActive && idx === selectedIndex"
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
@use '@/styles/components/shop' as *;

.war-shop-hint-banner {
  display: flex;
  align-items: center;
  gap: $spacing-md;
  padding: 12px 16px;
  border: 1px solid Rgb(239 68 68 / 10%);
  border-radius: $radius-xl;
  background: Rgb(239 68 68 / 5%);
  margin-bottom: 16px;

  .info-icon {
    display: flex;
    align-items: center;
    color: var(--red-light);
    font-size: var(--font-14);
  }

  .hint-text {
    color: var(--slate-300);
    font-size: var(--font-11);
    font-style: italic;
  }
}
</style>
