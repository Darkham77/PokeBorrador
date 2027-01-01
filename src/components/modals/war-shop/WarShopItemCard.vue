<script setup lang="ts">
import { computed, ref } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import type { ItemId } from '@/data/inventory/items';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { getItemTierLabel, getItemTierColor } from '@/logic/utils/itemTierResolver';
import { useGameStore } from '@/stores/game';
import { useShopStore } from '@/stores/inventory/shop';
import { useUIStore } from '@/stores/ui';
import { useWarStore } from '@/stores/war';

interface ShopItem {
  id: ItemId;
  name: string;
  warPrice?: number;
  desc?: string;
  sprite?: string;
  unlockLv?: number;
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
const warStore = useWarStore();
const gameStore = useGameStore();
const uiStore = useUIStore();

const isUnlocked = computed(() => {
  return (gameStore.state.trainerLevel || 1) >= (props.item.unlockLv || 1);
});

const hasEnoughCoins = computed(() => {
  return (warStore.warCoins || 0) >= (props.item.warPrice || 0);
});

const isBuying = ref(false);

const buy = async (): Promise<void> => {
  if (isBuying.value) return;
  if (!isUnlocked.value) {
    uiStore.notify('¡Objeto bloqueado! Sube tu nivel de entrenador.', '🔒');
    return;
  }
  if (!hasEnoughCoins.value) {
    uiStore.notify('No tienes suficientes Monedas de Guerra.', '⚡');
    return;
  }
  isBuying.value = true;
  try {
    await shopStore.buyItemWar(props.item.id);
  } finally {
    isBuying.value = false;
  }
};

const tierLabel = computed(() => getItemTierLabel(props.item.tier));

const tierColor = computed(() => getItemTierColor(props.item.tier));

const handleImageError = (e: Event): void => {
  if (e.target) {
    (e.target as HTMLImageElement).style.display = 'none';
  }
};
</script>

<template>
  <div
    class="war-shop-item-card"
    :class="[
      { locked: !isUnlocked, 'is-kb-selected': props.isKbSelected },
      'tier-' + (item.tier || 'common')
    ]"
    :style="{ '--tier-color': tierColor }"
  >
    <!-- Tier Tag -->
    <span v-if="item.tier" class="tier-tag" :class="'tier-' + item.tier">
      {{ tierLabel }}
    </span>

    <div class="item-card-top">
      <div class="item-visual-box">
        <img
          v-if="item.sprite"
          :src="getAssetUrl(ASSET_TYPES.ITEM, item.sprite)"
          :alt="item.name"
          width="32"
          height="32"
          @error="handleImageError"
        />

        <!-- Lock Overlay -->
        <div v-if="!isUnlocked" class="item-lock-badge">
          <PVIcon name="lock" :size="16" class="lock-icon" />
          <span class="lock-lvl">NV. {{ item.unlockLv }}</span>
        </div>
      </div>

      <div class="item-meta-box">
        <h4 class="item-name">
          {{ item.name }}
        </h4>
        <div class="item-price-wrapper">
          <i class="fa-solid fa-bolt-lightning currency-symbol" />
          <span class="price-val">{{ item.warPrice }}</span>
        </div>
      </div>
    </div>

    <p class="item-desc">
      {{ item.desc }}
    </p>

    <div class="item-actions">
      <button
        v-if="isUnlocked"
        id="war-shop-item-card-btn-hasenoughcoins-canjear-sin-mon"
        class="btn-vicio-danger btn-vicio-sm w-full"
        :disabled="!hasEnoughCoins"
        @click.stop="buy"
      >
        {{ hasEnoughCoins ? 'CANJEAR' : 'SIN MONEDAS' }}
      </button>
      <button
        v-else
        id="war-shop-item-card-btn-bloqueado"
        class="btn-vicio-neutral btn-vicio-sm w-full"
        disabled
      >
        BLOQUEADO
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss" src="@/styles/components/_shop_cards.scss"></style>
