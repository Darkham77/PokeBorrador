<script setup lang="ts">
import { computed } from 'vue';

import type { ItemId } from '@/data/inventory/items';
import { MAX_BAG_ITEM_QUANTITY } from '@/logic/constants/gameplay';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { formatCurrency } from '@/logic/utils/formatters';
import { getItemTierLabel, getItemTierColor } from '@/logic/utils/itemTierResolver';
import { useGameStore } from '@/stores/game';
import { useShopStore } from '@/stores/inventory/shop';
import { useUIStore } from '@/stores/ui';

interface ShopItem {
  id: ItemId;
  name: string;
  cat: string;
  price: number;
  desc: string;
  sprite: string;
  unlockLv?: number;
  market?: boolean;
  tier?: string;
}

interface Props {
  item: ShopItem;
  isKbSelected?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  isKbSelected: false
});

const shopStore = useShopStore();
const gameStore = useGameStore();
const uiStore = useUIStore();

// Reactivity for unlock status
const isUnlocked = computed(() => {
  return (gameStore.state.trainerLevel || 1) >= (props.item.unlockLv || 1);
});

const ROCKET_PRICE_SURCHARGE_MULTIPLIER = 1.2;

// Calculate the price modifier locally (reproducing the store logic accurately)
const priceModifier = computed(() => {
  const playerClass = gameStore.state.playerClass;
  if (playerClass === 'rocket') return ROCKET_PRICE_SURCHARGE_MULTIPLIER;
  return 1.0;
});

const finalPrice = computed(() => {
  return Math.floor(props.item.price * priceModifier.value);
});

const isModifiedPrice = computed(() => priceModifier.value !== 1.0);

const quantity = computed(() => shopStore.getQuantity(props.item.id));
const totalCost = computed(() => finalPrice.value * quantity.value);
const remainingMoney = computed(() => (gameStore.state.money || 0) - totalCost.value);
const canAfford = computed(() => remainingMoney.value >= 0);
const maxAffordableQty = computed(() => {
  if (finalPrice.value <= 0) return 1;
  return Math.max(
    1,
    Math.min(MAX_BAG_ITEM_QUANTITY, Math.floor((gameStore.state.money || 0) / finalPrice.value))
  );
});
const canIncreaseQuantity = computed(
  () => isUnlocked.value && quantity.value < MAX_BAG_ITEM_QUANTITY
);

const tierLabel = computed(() => getItemTierLabel(props.item.tier));

const handleQuantityChange = (e: Event): void => {
  if (e.target) {
    const val = Number((e.target as HTMLInputElement).value);
    shopStore.setQuantity(props.item.id, val);
  }
};

const adjustQuantity = (amount: number): void => {
  shopStore.setQuantity(props.item.id, quantity.value + amount);
};

const setMaxQuantity = (): void => {
  shopStore.setQuantity(props.item.id, maxAffordableQty.value);
};

const buy = (): void => {
  if (!isUnlocked.value) {
    uiStore.notify('¡Objeto bloqueado! Sube tu nivel de entrenador.', '🔒');
    return;
  }
  shopStore.buyItem(props.item.id);
};

const tierColor = computed(() => getItemTierColor(props.item.tier));

const handleImageError = (e: Event): void => {
  if (e.target) {
    (e.target as HTMLImageElement).style.display = 'none';
  }
};
</script>

<template>
  <div
    class="shop-item-card"
    :class="[
      { locked: !isUnlocked, 'is-kb-selected': props.isKbSelected },
      'tier-' + (item.tier || 'common')
    ]"
    :style="{ '--tier-color': tierColor }"
  >
    <!-- Tier Tag (Retro Style) -->
    <span v-if="item.tier" class="tier-tag" :class="'tier-' + item.tier">
      {{ tierLabel }}
    </span>

    <div class="item-card-top">
      <div class="item-visual-box">
        <img
          :src="getAssetUrl(ASSET_TYPES.ITEM, item.sprite)"
          :alt="item.name"
          width="32"
          height="32"
          loading="lazy"
          decoding="async"
          @error="handleImageError"
        />

        <!-- Lock Overlay if locked -->
        <div v-if="!isUnlocked" class="item-lock-badge">
          <p class="lock-icon emoji">🔒</p>
          <p class="lock-lvl">NV. {{ item.unlockLv }}</p>
        </div>
      </div>

      <div class="item-meta-box">
        <h4 class="item-name">
          {{ item.name }}
        </h4>
        <div class="item-price-wrapper">
          <span class="currency-symbol">₱</span>
          <span class="price-val">{{ formatCurrency(finalPrice) }}</span>

          <!-- Original price crossed out if modified -->
          <span v-if="isModifiedPrice" class="original-price">
            ₱{{ formatCurrency(item.price) }}
          </span>
        </div>
      </div>
    </div>

    <p class="item-desc">
      {{ item.desc }}
    </p>

    <div v-if="isUnlocked" class="item-quick-qty-row">
      <div class="quick-qty-btns">
        <button
          :id="'shop-qty-plus-1-' + item.id"
          type="button"
          class="quick-qty-btn"
          @click.stop="adjustQuantity(1)"
        >
          +1
        </button>
        <button
          :id="'shop-qty-plus-5-' + item.id"
          type="button"
          class="quick-qty-btn"
          @click.stop="adjustQuantity(5)"
        >
          +5
        </button>
        <button
          :id="'shop-qty-max-' + item.id"
          type="button"
          class="quick-qty-btn max"
          :disabled="gameStore.state.money < finalPrice"
          @click.stop="setMaxQuantity"
        >
          Máx
        </button>
      </div>
    </div>

    <div v-if="isUnlocked" class="item-cost-summary-row">
      <span class="item-total-inline">Total: ₱{{ formatCurrency(totalCost) }}</span>
      <span class="balance-preview" :class="{ insufficient: !canAfford }">
        Queda: ₱{{ formatCurrency(remainingMoney) }}
      </span>
    </div>

    <div class="item-actions">
      <!-- Quantity controls (Disabled if locked) -->
      <div class="qty-ctrl-group">
        <button
          id="shop-item-card-btn-1"
          class="qty-btn"
          :disabled="!isUnlocked || quantity <= 1"
          @click.stop="adjustQuantity(-1)"
        >
          -
        </button>
        <input
          id="shop-item-card-input-quantitychange"
          type="number"
          class="qty-input"
          :value="quantity"
          :aria-label="'Cantidad de ' + item.name"
          :disabled="!isUnlocked"
          @change="handleQuantityChange"
        />
        <button
          id="shop-item-card-btn-2"
          class="qty-btn"
          :disabled="!canIncreaseQuantity"
          @click.stop="adjustQuantity(1)"
        >
          +
        </button>
      </div>

      <!-- Buy Button -->
      <button
        v-if="isUnlocked"
        id="shop-item-card-btn-comprar"
        class="btn-vicio-primary btn-vicio-sm"
        :disabled="!canAfford"
        @click.stop="buy"
      >
        {{ canAfford ? 'COMPRAR' : 'SIN ₱' }}
      </button>
      <button
        v-else
        id="shop-item-card-btn-bloqueado"
        class="btn-vicio-neutral btn-vicio-sm"
        disabled
      >
        BLOQUEADO
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss" src="@/styles/components/_shop_cards.scss"></style>
