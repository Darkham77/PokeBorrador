<script setup lang="ts">
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import InventoryItemCard from '@/components/modals/inventory/InventoryItemCard.vue';
import PokemonDisplayCard from '@/components/pokemon/PokemonDisplayCard.vue';
import {
  isTradeGiftMode,
  resolveTradePokemonButtonText,
  resolveTradeCreditsLabel,
  formatTradeMaxMoney,
  mapInventoryItems,
  getItemQuantity
} from '@/components/social/tradeSidePanelHelper';
import type { ItemId } from '@/data/inventory/items';
import type { Inventory } from '@/types/inventory/items';
import type { Pokemon } from '@/types/pokemon/pokemon';

const DEFAULT_MAX_MONEY = 999999;

interface Props {
  title: string;
  pokemon?: Pokemon | null;
  inventory?: Inventory;
  selectedItems?: Inventory;
  money?: number;
  maxMoney?: number;
  isGift?: boolean;
  isFriendSide?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  pokemon: null,
  inventory: () => ({}),
  selectedItems: () => ({}),
  money: 0,
  maxMoney: DEFAULT_MAX_MONEY,
  isGift: false,
  isFriendSide: false
});

const emit = defineEmits<{
  (e: 'open-selector'): void;
  (e: 'toggle-item', id: ItemId): void;
  (e: 'update-item-qty', id: ItemId, qty: number): void;
  (e: 'update:money', val: number): void;
}>();

const isGiftMode = computed(() =>
  isTradeGiftMode({ isGift: props.isGift, isFriendSide: props.isFriendSide })
);
const showTradeSections = computed(() => !isGiftMode.value);
const pokemonBtnText = computed(() => resolveTradePokemonButtonText(props.isFriendSide));
const creditsLabel = computed(() => resolveTradeCreditsLabel(props.isFriendSide));
const maxMoneyText = computed(() => formatTradeMaxMoney(props.maxMoney));

const mappedItems = computed(() => mapInventoryItems(props.inventory));

const handleMoneyInput = (e: Event): void => {
  const val = parseInt((e.target as HTMLInputElement).value, 10) || 0;
  emit('update:money', val);
};

const getItemQty = (itemId: ItemId): number => getItemQuantity(props.selectedItems, itemId);
const isItemDecDisabled = (itemId: ItemId): boolean => getItemQty(itemId) <= 1;
const isItemIncDisabled = (itemId: ItemId, maxQty: number): boolean => getItemQty(itemId) >= maxQty;
const handleDecrement = (itemId: ItemId): void => {
  emit('update-item-qty', itemId, getItemQty(itemId) - 1);
};
const handleIncrement = (itemId: ItemId): void => {
  emit('update-item-qty', itemId, getItemQty(itemId) + 1);
};
</script>

<template>
  <div class="trade-side" :class="{ 'friend-side': isFriendSide }">
    <div class="side-title">
      {{ title }}
    </div>

    <!-- Pokemon Display Card / Selector -->
    <div v-if="showTradeSections" class="selected-poke-display">
      <div
        v-if="pokemon"
        id="trade-side-panel-div-1"
        class="poke-card-wrap"
        role="button"
        tabindex="0"
        @click.stop="emit('open-selector')"
      >
        <PokemonDisplayCard :pokemon="pokemon" :disable-card-click="true" :actions="[]" />
        <div class="change-hint-overlay">
          <span><PVIcon name="refresh" :size="16" /> CAMBIAR POKÉMON</span>
        </div>
      </div>
      <button
        v-else
        id="trade-side-panel-btn-pokemonbtntext"
        class="btn-open-selector"
        @click.stop="emit('open-selector')"
      >
        <span class="plus-icon">+</span>
        <span class="btn-text">{{ pokemonBtnText }}</span>
      </button>
    </div>

    <!-- Items Grid -->
    <div
      v-if="showTradeSections && mappedItems.length > 0"
      class="item-selection-grid custom-scrollbar"
    >
      <div v-for="item in mappedItems" :key="item.id" class="item-card-wrapper">
        <InventoryItemCard
          id="trade-side-panel-inventoryitemcard-2"
          :item="item"
          :is-selected="Boolean(selectedItems[item.id])"
          @click.stop="emit('toggle-item', item.id)"
        />
        <!-- Quantity control overlay when selected -->
        <div
          v-if="selectedItems[item.id]"
          id="trade-side-panel-div-3"
          class="qty-control-overlay"
          tabindex="-1"
          @click.stop
        >
          <button
            id="trade-side-panel-btn-decrement"
            class="qty-btn dec"
            :disabled="isItemDecDisabled(item.id)"
            @click="handleDecrement(item.id)"
          >
            -
          </button>
          <span class="qty-val">{{ getItemQty(item.id) }}</span>
          <button
            id="trade-side-panel-btn-increment"
            class="qty-btn inc"
            :disabled="isItemIncDisabled(item.id, item.qty)"
            @click="handleIncrement(item.id)"
          >
            +
          </button>
          <button
            id="trade-side-panel-btn-emit"
            class="qty-btn remove"
            @click="emit('toggle-item', item.id)"
          >
            ×
          </button>
        </div>
      </div>
    </div>
    <div v-else-if="showTradeSections" class="empty-items-state">Sin objetos en la mochila</div>

    <!-- Money Input Group -->
    <div v-if="showTradeSections" class="money-input-group">
      <label class="money-label">
        <span class="label-text">{{ creditsLabel }}</span>
        <span class="max-text">{{ maxMoneyText }}</span>
      </label>
      <div class="money-input-wrapper">
        <span class="currency-symbol">₱</span>
        <input
          id="trade-side-panel-input-4"
          :value="money"
          type="number"
          min="0"
          :max="maxMoney"
          aria-label="Poké-pesos"
          class="money-input"
          @input="handleMoneyInput"
        />
      </div>
    </div>

    <!-- Gift Overlay -->
    <div v-if="isGiftMode" class="gift-overlay">
      <div class="gift-content">
        <PVIcon name="gift" :size="32" class="gift-icon" />
        <span class="gift-title">ESTÁS ENVIANDO UN REGALO</span>
        <p class="gift-text">No pedirás nada a cambio de tu oferta.</p>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/components/trade-side-panel';
</style>
