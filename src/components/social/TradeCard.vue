<script setup lang="ts">
import { computed } from 'vue';

import PVIcon from '@/components/common/PVIcon.vue';
import TrainerAvatar from '@/components/profile/TrainerAvatar.vue';
import { useAuthStore } from '@/stores/auth';
import { useGameStore } from '@/stores/game';
import { useSocialStore } from '@/stores/social/social';
import { useTradeStore } from '@/stores/trade';
import { useUIStore } from '@/stores/ui';
import type { TradeOffer, TradeCardMode } from '@/types/system/stores';

import TradeAssetsGrid from './TradeAssetsGrid.vue';

const props = defineProps<{
  trade: TradeOffer;
  mode: TradeCardMode;
  canFulfill?: { can: boolean; reason?: string };
}>();

const emit = defineEmits<{
  accepted: [];
  claimed: [];
}>();

const tradeStore = useTradeStore();
const socialStore = useSocialStore();
const authStore = useAuthStore();
const gameStore = useGameStore();
const uiStore = useUIStore();

interface TrainerTradeCosmetics {
  readonly username: string;
  readonly playerClass: string;
  readonly level: number;
  readonly avatar_style: string;
  readonly nick_style: string;
  readonly gender: string;
}

const getCosmetics = (userId: string): TrainerTradeCosmetics => {
  if (userId === authStore.user?.id) {
    return {
      username: gameStore.state.trainer || 'Tú',
      playerClass: gameStore.state.playerClass || 'entrenador',
      level: gameStore.state.trainerLevel || 1,
      avatar_style: gameStore.state.avatar_style || '',
      nick_style: gameStore.state.nick_style || '',
      gender: gameStore.state.gender || 'h'
    };
  }
  const friend = socialStore.friends.find((f) => f.id === userId);
  if (friend) {
    return {
      username: friend.username,
      playerClass: friend.playerClass || 'entrenador',
      level: friend.level,
      avatar_style: friend.avatar_style || '',
      nick_style: friend.nick_style || '',
      gender: friend.gender || 'h'
    };
  }
  return {
    username: 'Entrenador',
    playerClass: 'entrenador',
    level: 1,
    avatar_style: '',
    nick_style: '',
    gender: 'h'
  };
};

const participantId = computed(() =>
  props.mode === 'incoming' ? props.trade.sender_id : props.trade.receiver_id
);
const cosmetics = computed(() => getCosmetics(participantId.value));

function openProfile(): void {
  uiStore.open('TrainerProfile', { userId: participantId.value });
}

async function onAccept(): Promise<void> {
  const ok = await tradeStore.acceptTrade(props.trade.id);
  if (ok) emit('accepted');
}

function onReject(): void {
  tradeStore.rejectTrade(props.trade.id);
}

function onCancel(): void {
  tradeStore.rejectTrade(props.trade.id);
}

async function onClaim(): Promise<void> {
  await tradeStore.claimTrade(props.trade.id);
  emit('claimed');
}
</script>

<template>
  <div class="trade-card" :class="mode">
    <!-- HEADER -->
    <div class="trade-card-header">
      <div class="participant-info">
        <TrainerAvatar
          id="trade-card-traineravatar-1"
          :player-class="cosmetics.playerClass"
          :level="cosmetics.level"
          :avatar-style="cosmetics.avatar_style || undefined"
          :size="36"
          :gender="cosmetics.gender || 'h'"
          class="clickable-avatar"
          @click.stop="openProfile"
        />
        <div class="trainer-texts">
          <span
            :id="`trade-card-username-${trade.id}`"
            v-gsap-nick="cosmetics.nick_style || 'normal'"
            class="username clickable-username"
            :class="cosmetics.nick_style || 'normal'"
            role="button"
            tabindex="0"
            @click.stop="openProfile"
            >{{ cosmetics.username }}</span
          >

          <span v-if="mode === 'incoming'" class="meta">te ofrece un trato</span>
          <span v-else-if="mode === 'outgoing'" class="meta">esperando respuesta...</span>
          <span v-else-if="mode === 'accepted'" class="meta text-success"
            >¡ACEPTÓ TU OFERTA! <PVIcon name="trophy" :size="16"
          /></span>
        </div>
      </div>
      <span v-if="mode === 'outgoing'" class="waiting-badge"
        ><PVIcon name="hourglass" :size="16" /> ENVIADA</span
      >
    </div>

    <!-- ACCEPTED NOTICE -->
    <div v-if="mode === 'accepted'" class="success-notice">
      Los activos del intercambio han sido enviados a la subpestaña de <strong>RECLAMOS</strong>.
    </div>

    <!-- ASSETS GRID (incoming/outgoing) -->
    <TradeAssetsGrid v-if="mode !== 'accepted'" :trade="trade" :mode="mode" />

    <!-- MESSAGE BUBBLE -->
    <div v-if="trade.message && mode !== 'accepted'" class="trade-message-bubble">
      <span class="bubble-quote">"</span>
      <span class="msg-text">{{ trade.message }}</span>
      <span class="bubble-quote">"</span>
    </div>

    <!-- VALIDATION WARNING -->
    <div v-if="mode === 'incoming' && canFulfill && !canFulfill.can" class="trade-warning-banner">
      <PVIcon name="warning" :size="16" /> {{ canFulfill.reason }}
    </div>

    <!-- ACTIONS -->
    <div class="trade-card-actions">
      <!-- Incoming -->
      <template v-if="mode === 'incoming'">
        <button
          :id="`trade-card-accept-btn-${trade.id}`"
          class="btn-vicio-success btn-vicio-sm accept-btn"
          :disabled="!canFulfill?.can"
          @click.stop="onAccept"
        >
          ACEPTAR
        </button>
        <button
          :id="`trade-card-reject-btn-${trade.id}`"
          class="btn-vicio-danger btn-vicio-sm"
          @click.stop="onReject"
        >
          RECHAZAR
        </button>
      </template>

      <!-- Outgoing -->
      <template v-else-if="mode === 'outgoing'">
        <button
          :id="`trade-card-cancel-btn-${trade.id}`"
          class="btn-vicio-danger btn-vicio-sm cancel-btn"
          @click.stop="onCancel"
        >
          CANCELAR OFERTA
        </button>
      </template>

      <!-- Accepted — dismiss card -->
      <template v-else-if="mode === 'accepted'">
        <button
          :id="`trade-card-claim-btn-${trade.id}`"
          class="btn-vicio-success btn-vicio-sm claim-notif-btn"
          @click.stop="onClaim"
        >
          ENTENDIDO
        </button>
      </template>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/core/_mixins' as *;

.trade-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: 14px;
  border: 1px solid Rgb(255 255 255 / 5%);
  border-radius: $radius-2xl;
  background: Rgb(255 255 255 / 2%);

  &:hover {
    background: Rgb(255 255 255 / 3%);
    border-color: Rgb(199 125 255 / 15%);
  }

  &.accepted {
    background: Rgb(34 197 94 / 3%);
    border-left: 4px solid var(--emerald);
    border-color: Rgb(34 197 94 / 10%);
  }

  &.incoming {
    border-left: 4px solid var(--purple-light);
  }
  &.outgoing {
    border-left: 4px solid var(--slate-500);
  }
}

/* ── Header ── */
.trade-card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.participant-info {
  display: flex;
  align-items: center;
  gap: $spacing-md-alt;
}

.trainer-texts {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs-alt;

  .username {
    color: var(--white);
    font-size: var(--font-14);
    font-weight: $font-weight-bold;
    line-height: 1.2;
  }

  .meta {
    color: Rgb(255 255 255 / 40%);
    font-size: var(--font-11);
    line-height: 1.2;

    &.text-success {
      color: var(--green-light);
      font-weight: bold;
    }
  }
}

.waiting-badge {
  @include pixelated;

  padding: 4px 8px;
  border: 1px solid Rgb(255 255 255 / 10%);
  border-radius: $radius-md;
  background: var(--slate-800);
  color: var(--amber-400);
  font-size: var(--font-8);
}

/* ── Message bubble ── */
.trade-message-bubble {
  display: flex;
  align-items: flex-start;
  gap: $spacing-xs;
  padding: 8px 12px;
  border: 1px solid Rgb(168 85 247 / 8%);
  border-radius: $radius-xl;
  background: Rgb(168 85 247 / 4%);

  .bubble-quote {
    color: var(--purple-light);
    font-family: $font-family-mono;
    font-size: var(--font-16);
    font-weight: bold;
    line-height: 1;
  }
  .msg-text {
    color: Rgb(255 255 255 / 85%);
    font-size: var(--font-11);
    line-height: 1.3;
    font-style: italic;
  }
}

/* ── Warning banner ── */
.trade-warning-banner {
  padding: 8px 10px;
  border: 1px dashed Rgb(239 68 68 / 25%);
  border-radius: $radius-lg;
  background: Rgb(239 68 68 / 6%);
  color: var(--rose);
  font-size: var(--font-11);
  line-height: 1.4;
}

/* ── Success notice ── */
.success-notice {
  padding: 10px 12px;
  border: 1px solid Rgb(34 197 94 / 10%);
  border-radius: $radius-lg-alt;
  background: Rgb(34 197 94 / 5%);
  color: var(--slate-200);
  font-size: var(--font-11);
  line-height: 1.4;

  strong {
    color: var(--green-light);
  }
}

/* ── Actions ── */
.trade-card-actions {
  display: flex;
  gap: $spacing-sm;

  button {
    font-weight: bold;
    flex: 1;
  }

  .accept-btn:disabled {
    background: Rgb(255 255 255 / 5%) !important;
    color: Rgb(255 255 255 / 20%) !important;
    opacity: 0.4;
    transform: none;
    cursor: not-allowed;
    border-color: Rgb(255 255 255 / 10%) !important;
    box-shadow: none !important;
  }

  .cancel-btn,
  .claim-notif-btn {
    width: 100%;
    flex: none;
  }
}

/* ── Interactivity ── */
.clickable-avatar {
  cursor: pointer;

  &:hover {
    transform: Scale(1.08);
    filter: Brightness(1.15);
  }
}

.clickable-username {
  cursor: pointer;

  &:hover {
    opacity: 0.85;
    text-decoration: underline;
  }
}
</style>
