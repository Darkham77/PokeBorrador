<script setup lang="ts">
import { gsap } from 'gsap';
import { ref, computed, watch, nextTick, onUnmounted } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import { getItemById } from '@/data/inventory/items';
import { isPokemonBusy } from '@/logic/constants/tags';
import { useGameStore } from '@/stores/game';
import { useTradeStore } from '@/stores/trade';
import { useUIStore } from '@/stores/ui';
import type { Inventory } from '@/types/inventory/items';
import type { Pokemon } from '@/types/pokemon/pokemon';

import TradeFooter from '../social/TradeFooter.vue';
import TradeSidePanel from '../social/TradeSidePanel.vue';

interface Props {
  show?: boolean;
}

const TRADE_HEADER_ANIM_OFFSET_Y = -30;
const TRADE_SIDE_ANIM_OFFSET_X = 50;

const props = withDefaults(defineProps<Props>(), {
  show: false
});

const emit = defineEmits<(e: 'close') => void>();

const gameStore = useGameStore();
const tradeStore = useTradeStore();
const uiStore = useUIStore();

const gs = computed(() => gameStore.state);
const target = computed(() => tradeStore.tradeTarget);

interface FriendSave {
  team: readonly (Pokemon | null)[];
  box: readonly (Pokemon | null)[];
  inventory: Inventory;
  money: number;
}

const friendSave = computed<FriendSave>(() => ({
  team: tradeStore.tradeFriendSave?.team || [],
  box: tradeStore.tradeFriendSave?.box || [],
  inventory: {},
  money: 0
}));

// Local state for the form
const isSending = ref(false);
const isGift = ref(false);
const offerMoney = ref(0);
const requestMoney = ref(0);
const message = ref('');

const openSelector = (side: string): void => {
  if (side === 'offer') {
    const team = (gs.value.team || []).filter((p): p is Pokemon => p !== null && !isPokemonBusy(p));
    const box = ((gs.value.box as (Pokemon | null)[]) || []).filter(
      (p): p is Pokemon => p !== null && !isPokemonBusy(p)
    );
    const allMyPokemon = [...team, ...box];

    uiStore.open('PokemonSelection', {
      title: 'SELECCIONA TU POKÉMON',
      subtitle: 'Elige un Pokémon de tu equipo o caja para ofrecer.',
      excludeUids: Array.from(tradeStore.lockedUids || []),
      customList: allMyPokemon,
      callbackConfirm: (selected: Pokemon[]) => {
        if (selected && selected.length > 0) {
          tradeStore.tradeOfferPoke = selected[0] || null;
        }
      }
    });
  } else {
    const team = (friendSave.value.team || []).filter(
      (p): p is Pokemon => p !== null && !isPokemonBusy(p)
    );
    const box = (friendSave.value.box || []).filter(
      (p): p is Pokemon => p !== null && !isPokemonBusy(p)
    );
    const allFriendPokemon = [...team, ...box];

    uiStore.open('PokemonSelection', {
      title: `POKÉMON DE ${target.value?.username || 'ENTRENADOR'}`,
      subtitle: `Elige un Pokémon de ${target.value?.username || 'su'} equipo o caja para pedir.`,
      customList: allFriendPokemon,
      callbackConfirm: (selected: Pokemon[]) => {
        if (selected && selected.length > 0) {
          tradeStore.tradeRequestPoke = selected[0] || null;
        }
      }
    });
  }
};

const closeTrade = (): void => {
  if (isSending.value) return;
  emit('close');
};

import type { ItemId } from '@/data/inventory/items';

const toggleOfferItem = (itemId: ItemId): void => {
  if (tradeStore.tradeOfferItems[itemId]) {
    delete tradeStore.tradeOfferItems[itemId];
  } else {
    tradeStore.tradeOfferItems[itemId] = 1;
  }
};

const updateOfferItemQty = (itemId: ItemId, qty: number): void => {
  if (qty <= 0) {
    delete tradeStore.tradeOfferItems[itemId];
  } else {
    tradeStore.tradeOfferItems[itemId] = qty;
  }
};

const toggleRequestItem = (itemId: ItemId): void => {
  if (tradeStore.tradeRequestItems[itemId]) {
    delete tradeStore.tradeRequestItems[itemId];
  } else {
    tradeStore.tradeRequestItems[itemId] = 1;
  }
};

const updateRequestItemQty = (itemId: ItemId, qty: number): void => {
  if (qty <= 0) {
    delete tradeStore.tradeRequestItems[itemId];
  } else {
    tradeStore.tradeRequestItems[itemId] = qty;
  }
};

const handleSend = async (): Promise<void> => {
  if (isSending.value) return;
  isSending.value = true;

  const success = await tradeStore.sendTradeOffer({
    isGift: isGift.value,
    offerMoney: offerMoney.value,
    requestMoney: requestMoney.value,
    message: message.value
  });

  isSending.value = false;
  if (success) {
    closeTrade();
  }
};

const tradeSummaryRef = ref<HTMLElement | null>(null);
const tradeGridRef = ref<HTMLElement | null>(null);
let ctx: gsap.Context | null = null;

// Entry animation using GSAP
const animateEntry = (): void => {
  if (ctx) ctx.revert();
  ctx = gsap.context(() => {
    if (tradeSummaryRef.value) {
      gsap.fromTo(
        tradeSummaryRef.value,
        { y: TRADE_HEADER_ANIM_OFFSET_Y, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.5, ease: 'back.out(1.2)' }
      );
    }
    if (tradeGridRef.value) {
      gsap.fromTo(
        '.trade-grid .offer-side',
        { x: -TRADE_SIDE_ANIM_OFFSET_X, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.5, ease: 'power2.out' }
      );
      gsap.fromTo(
        '.trade-grid .request-side',
        { x: TRADE_SIDE_ANIM_OFFSET_X, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.5, ease: 'power2.out' }
      );
    }
  }, tradeGridRef.value ?? undefined);
};

onUnmounted(() => {
  if (ctx) {
    ctx.revert();
    ctx = null;
  }
});

watch(
  () => props.show,
  async (newVal) => {
    if (newVal) {
      await nextTick();
      animateEntry();
    } else if (ctx) {
      ctx.revert();
      ctx = null;
    }
  },
  { immediate: true }
);

// Summary helpers
const offerSummary = computed(() => {
  const lines: string[] = []; // text-ok: UI text display localization string
  if (tradeStore.tradeOfferPoke) lines.push(tradeStore.tradeOfferPoke.name);
  Object.entries(tradeStore.tradeOfferItems).forEach(([name, qty]) => {
    const dbItem = getItemById(name);
    lines.push(`${dbItem?.name || name} x${qty}`);
  });
  if (offerMoney.value > 0) lines.push(`₽${offerMoney.value.toLocaleString()}`);
  return lines.length ? lines.join(', ') : 'Vacío';
});

const requestSummary = computed(() => {
  if (isGift.value) return '🎁 REGALO';
  const lines: string[] = []; // text-ok: UI text display localization string
  if (tradeStore.tradeRequestPoke) lines.push(tradeStore.tradeRequestPoke.name);
  Object.entries(tradeStore.tradeRequestItems).forEach(([name, qty]) => {
    const dbItem = getItemById(name);
    lines.push(`${dbItem?.name || name} x${qty}`);
  });
  if (requestMoney.value > 0) lines.push(`₽${requestMoney.value.toLocaleString()}`);
  return lines.length ? lines.join(', ') : 'Nada (¿Es un regalo?)';
});
</script>

<template>
  <BaseModal
    :show="show"
    :title="`INTERCAMBIO CON ${target?.username || 'JUGADOR'}`"
    title-color="var(--yellow)"
    header-background="#161a2e"
    max-width="900px"
    variant="modern"
    :prevent-close="isSending"
    @close="closeTrade"
  >
    <div class="trade-modal-inner">
      <!-- Summary split -->
      <div ref="tradeSummaryRef" class="trade-summary-bar">
        <div class="summary-box offer">
          <span class="label">TE OFREZCO:</span>
          <span class="value">{{ offerSummary }}</span>
        </div>
        <PVIcon name="refresh" :size="32" class="summary-icon" />
        <div class="summary-box request">
          <span class="label">PIDO A CAMBIO:</span>
          <span class="value">{{ requestSummary }}</span>
        </div>
      </div>

      <div ref="tradeGridRef" class="trade-grid">
        <!-- Left: My Side -->
        <TradeSidePanel
          class="offer-side"
          title="Mi Equipo / Mochila"
          :pokemon="tradeStore.tradeOfferPoke"
          :inventory="gs.inventory"
          :selected-items="tradeStore.tradeOfferItems"
          :money="offerMoney"
          :max-money="gs.money"
          @open-selector="openSelector('offer')"
          @toggle-item="toggleOfferItem"
          @update-item-qty="updateOfferItemQty"
          @update:money="(val) => (offerMoney = val)"
        />

        <!-- Right: Friend's Side -->
        <TradeSidePanel
          class="request-side"
          :title="`Equipo de ${target?.username}`"
          :pokemon="tradeStore.tradeRequestPoke"
          :inventory="friendSave.inventory"
          :selected-items="tradeStore.tradeRequestItems"
          :money="requestMoney"
          :max-money="friendSave.money || 999999"
          :is-gift="isGift"
          :is-friend-side="true"
          @open-selector="openSelector('request')"
          @toggle-item="toggleRequestItem"
          @update-item-qty="updateRequestItemQty"
          @update:money="(val) => (requestMoney = val)"
        />
      </div>
    </div>

    <template #footer>
      <TradeFooter
        v-model:message="message"
        v-model:is-gift="isGift"
        :is-sending="isSending"
        @send="handleSend"
      />
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.trade-modal-inner {
  padding: 8px 0;
}

.trade-summary-bar {
  display: flex;
  align-items: center;
  gap: $spacing-md-15;
  padding: 16px;
  border: 1px solid Rgb(255 255 255 / 5%);
  border-radius: $radius-2xl;
  background: Rgb(0 0 0 / 30%);
  margin-bottom: 24px;

  .summary-box {
    display: flex;
    flex-direction: column;
    gap: $spacing-xs;
    flex: 1;

    .label {
      @include pixelated;

      color: var(--gray);
      font-size: var(--font-8);
    }
    .value {
      @include pixelated;

      color: $white;
      font-size: var(--font-8);
      font-weight: $font-weight-bold;
      line-height: 1.5;
    }
  }

  .summary-icon {
    font-size: var(--font-24);
  }
}

.trade-grid {
  display: grid;
  gap: $spacing-2xl;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);

  @media (width <= 768px) {
    grid-template-columns: minmax(0, 1fr);
  }

  .offer-side,
  .request-side {
    min-width: 0;
  }
}
</style>
