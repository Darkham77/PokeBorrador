<script setup lang="ts">
import type { DisplayText } from '@francogp/auditor';
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import { isItemId, getItemById } from '@/data/inventory/items';
import { useGameStore } from '@/stores/game';
import { useTradeStore } from '@/stores/trade';
import type { TradeOffer } from '@/types/system/stores';

const tradeStore = useTradeStore();
const gameStore = useGameStore();

const getOfferSummary = (t: TradeOffer): string => {
  const parts: string[] = []; // text-ok: UI text display localization string
  if (t.offer_pokemon) parts.push(t.offer_pokemon.name);
  if (t.offer_items) {
    Object.entries(t.offer_items).forEach(([name, qty]) => {
      if (qty !== undefined && qty > 0) parts.push(`${name} x${qty}`);
    });
  }
  if (t.offer_money > 0) parts.push(`₽${t.offer_money.toLocaleString()}`);
  return parts.length > 0 ? parts.join(', ') : 'Nada';
};

const getRequestSummary = (t: TradeOffer): string => {
  const parts: string[] = []; // text-ok: UI text display localization string
  if (t.request_pokemon) parts.push(t.request_pokemon.name);
  if (t.request_items) {
    Object.entries(t.request_items).forEach(([name, qty]) => {
      if (qty !== undefined && qty > 0) parts.push(`${name} x${qty}`);
    });
  }
  if (t.request_money > 0) parts.push(`₽${t.request_money.toLocaleString()}`);
  return parts.length > 0 ? parts.join(', ') : 'Nada (Regalo)';
};

const canFulfillTrade = (t: TradeOffer): { can: boolean; reason?: string } => {
  // 1. Check Pokémon
  if (t.request_pokemon) {
    const hasPoke = !!gameStore.getPokemonByUid(t.request_pokemon.uid);
    if (!hasPoke) {
      return { can: false, reason: `No tienes el Pokémon solicitado: ${t.request_pokemon.name}` };
    }
  }

  // 2. Check Money
  if (t.request_money > 0 && gameStore.state.money < t.request_money) {
    return {
      can: false,
      reason: `Créditos insuficientes (tienes ₱${gameStore.state.money.toLocaleString()} de ₱${t.request_money.toLocaleString()})`
    };
  }

  // 3. Check Items
  if (t.request_items) {
    for (const [id, qty] of Object.entries(t.request_items)) {
      if (isItemId(id) && qty !== undefined && qty > 0) {
        const ownedQty = gameStore.state.inventory?.[id] || 0;
        if (ownedQty < qty) {
          const item = getItemById(id);
          return {
            can: false,
            reason: `Objeto insuficiente: ${item.name} (tienes ${ownedQty}/${qty})`
          };
        }
      }
    }
  }

  return { can: true };
};

const validationMap = computed(() => {
  const result: Record<DisplayText, { can: boolean; reason?: string }> = {}; // open-record: Trade UUID mapped to validation state
  tradeStore.pendingIncoming.forEach((t) => {
    result[t.id] = canFulfillTrade(t);
  });
  return result;
});
</script>

<template>
  <div
    v-if="tradeStore.pendingIncoming.length > 0 || tradeStore.pendingAccepted.length > 0"
    class="trade-notifs-section-legacy"
  >
    <div class="info-label">INTERCAMBIOS PENDIENTES</div>

    <div
      v-for="t in tradeStore.pendingAccepted"
      :key="t.id"
      class="trade-notif-card-legacy accepted"
    >
      <div class="notif-header"><PVIcon name="check" :size="16" /> ¡OFERTA ACEPTADA!</div>
      <button
        id="profile-trade-notifs-btn-entendido"
        class="notif-action-btn"
        @click.stop="tradeStore.claimTrade(t.id)"
      >
        ENTENDIDO
      </button>
    </div>

    <div
      v-for="t in tradeStore.pendingIncoming"
      :key="t.id"
      class="trade-notif-card-legacy pending"
    >
      <div class="notif-header"><PVIcon name="refresh" :size="16" /> NUEVA OFERTA</div>

      <div class="offer-details">
        <div class="detail-section">
          <span class="detail-label">Ofrece:</span>
          <span class="detail-val">{{ getOfferSummary(t) }}</span>
        </div>
        <div class="detail-section">
          <span class="detail-label">Pide:</span>
          <span class="detail-val">{{ getRequestSummary(t) }}</span>
        </div>
        <div v-if="t.message" class="detail-section message-text">
          <span class="detail-label">Mensaje:</span>
          <span class="detail-val italic">"{{ t.message }}"</span>
        </div>
      </div>

      <!-- Warning if contract cannot be met -->
      <div v-if="!validationMap[t.id]?.can" class="notif-warning">
        <PVIcon name="warning" :size="16" /> {{ validationMap[t.id]?.reason }}
      </div>

      <div class="notif-actions">
        <button
          id="profile-trade-notifs-btn-aceptar"
          class="notif-btn accept"
          :disabled="!validationMap[t.id]?.can"
          @click.stop="tradeStore.acceptTrade(t.id)"
        >
          ACEPTAR
        </button>
        <button
          id="profile-trade-notifs-btn-rechazar"
          class="notif-btn reject"
          @click.stop="tradeStore.rejectTrade(t.id)"
        >
          RECHAZAR
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.trade-notifs-section-legacy {
  margin-bottom: 24px;
}

.info-label {
  @include pixelated;

  color: var(--white);
  font-size: var(--font-9);
  text-shadow:
    1px 1px 0 Rgb(0 0 0 / 100%),
    -1px -1px 0 Rgb(0 0 0 / 100%),
    1px -1px 0 Rgb(0 0 0 / 100%),
    -1px 1px 0 Rgb(0 0 0 / 100%);
  margin-bottom: 12px;
}

.trade-notif-card-legacy {
  padding: 16px;
  border-radius: $radius-xl-alt;
  background: Rgb(0 0 0 / 30%);
  margin-bottom: 10px;
  border-left: 4px solid $muted;

  &.accepted {
    border-left-color: Rgb(34 197 94 / 100%);
  }
  &.pending {
    border-left-color: Rgb(250 204 21 / 100%);
  }
}

.notif-header {
  @include pixelated;

  color: var(--white);
  font-size: var(--font-8);
  margin-bottom: 12px;
}

.offer-details {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm-alt;
  padding: 8px 12px;
  border: 1px solid Rgb(255 255 255 / 5%);
  border-radius: $radius-lg;
  background: Rgb(0 0 0 / 20%);
  margin-bottom: 12px;

  .detail-section {
    display: flex;
    flex-direction: column;
    gap: $spacing-2xs;

    .detail-label {
      @include pixelated;

      color: Rgb(255 255 255 / 40%);
      font-size: var(--font-6);
      text-transform: uppercase;
    }

    .detail-val {
      @include pixelated;

      color: var(--white);
      font-size: var(--font-8);
      overflow-wrap: break-word;

      &.italic {
        color: var(--yellow);
        font-style: italic;
      }
    }
  }
}

.notif-warning {
  @include pixelated;

  padding: 8px;
  border: 1px dashed Rgb(239 68 68 / 30%);
  border-radius: $radius-lg;
  background: Rgb(239 68 68 / 10%);
  color: var(--red-light);
  font-size: var(--font-7);
  line-height: 1.4;
  margin-bottom: 12px;
}

.notif-actions {
  display: flex;
  gap: $spacing-sm;
}

.notif-btn {
  @include pixelated;

  padding: 8px;
  border: none;
  border-radius: $radius-lg;
  font-size: var(--font-6);
  flex: 1;
  cursor: pointer;

  &.accept {
    background: Rgb(34 197 94 / 100%);
    color: var(--white);

    &:disabled {
      border: 1px solid Rgb(255 255 255 / 10%);
      background: Rgb(255 255 255 / 5%) !important;
      color: Rgb(255 255 255 / 20%);
      cursor: not-allowed;
    }
  }
  &.reject {
    background: Rgb(239 68 68 / 100%);
    color: var(--white);
  }
}

.notif-action-btn {
  @include pixelated;

  width: 100%;
  padding: 10px;
  border: none;
  border-radius: $radius-lg;
  background: Rgb(34 197 94 / 100%);
  color: var(--white);
  font-size: var(--font-8);
  cursor: pointer;
}
</style>
