<script setup lang="ts">
import gsap from 'gsap';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';

import BaseModal from '@/components/common/BaseModal.vue';
import PVIcon from '@/components/common/PVIcon.vue';
import WarDashboard from '@/components/war/WarDashboard.vue';
import { getAssetUrl, ASSET_TYPES } from '@/logic/services/assetService';
import { formatCurrency } from '@/logic/utils/formatters';
import { getServerInstant } from '@/logic/utils/timeUtils';
import { formatPhaseCountdown, getNextPhaseTransition } from '@/logic/war/warEngine';
import { useGameStore } from '@/stores/game';
import { useModalStore } from '@/stores/modals';
import { useUIStore } from '@/stores/ui';
import { useWarStore } from '@/stores/war';
import { isFactionId } from '@/types/system/game';

const getAssetUrlLocal = getAssetUrl;

const handleImgError = (e: Event): void => {
  (e.target as HTMLImageElement).style.display = 'none';
};

interface Props {
  show?: boolean;
}

withDefaults(defineProps<Props>(), {
  show: false
});

const emit = defineEmits<{
  close: [];
}>();

const warStore = useWarStore();
const gameStore = useGameStore();
const modalStore = useModalStore();
const ui = useUIStore();
const isSmallScreen = computed(() => ui.isSmallScreen);

const COUNTDOWN_TICK_SECONDS = 1;
const countdownText = ref('00:00:00');
let countdownTween: gsap.core.Tween | null = null;

function updateCountdown(): void {
  const transition = getNextPhaseTransition(getServerInstant());
  countdownText.value = formatPhaseCountdown(transition.remainingMs);
}

function scheduleCountdownTick(): void {
  if (countdownTween) {
    countdownTween.kill();
    countdownTween = null;
  }
  updateCountdown();
  countdownTween = gsap.delayedCall(COUNTDOWN_TICK_SECONDS, scheduleCountdownTick);
}

onMounted(async () => {
  scheduleCountdownTick();
  await warStore.loadWarData();
});

onUnmounted(() => {
  if (countdownTween) {
    countdownTween.kill();
    countdownTween = null;
  }
});

watch(
  () => gameStore.state.faction,
  async (newFaction) => {
    warStore.faction = isFactionId(newFaction) ? newFaction : null;
    await warStore.loadWarData();
  }
);

const isDispute = computed(() => warStore.isDisputeActive);

const accentColor = computed(() => {
  if (warStore.faction === 'union') return '#3b82f6';
  if (warStore.faction === 'poder') return '#ef4444';
  return 'var(--yellow)';
});

const openFactionChoice = (): void => {
  modalStore.open('FactionChoice');
};

const openWarShop = (): void => {
  modalStore.open('WarShop');
};

function onDashboardEnter(el: Element, done: () => void): void {
  gsap.fromTo(el, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.3, onComplete: done });
}
</script>

<template>
  <BaseModal
    :show="show"
    :type="isSmallScreen ? 'fullscreen' : 'center'"
    :max-width="isSmallScreen ? '100dvw' : '720px'"
    :height="isSmallScreen ? '100dvh' : 'auto'"
    variant="retro"
    padding="raw"
    :accent-color="accentColor"
    @close="emit('close')"
  >
    <template #header>
      <div class="faction-war-modal-header">
        <div class="header-top-row">
          <div class="faction-war-title-group">
            <PVIcon name="battle" :size="18" />
            <div class="title-text-wrap">
              <div class="title-line">
                <span class="main-title">DOMINANCIA DE KANTO</span>
                <span class="phase-pill" :class="isDispute ? 'is-dispute' : 'is-dominance'">
                  {{ isDispute ? 'FASE DE DISPUTA' : 'FASE DE DOMINANCIA' }}
                </span>
              </div>
              <span class="sub-title">
                Temporada {{ warStore.currentWeekId }} ·
                {{
                  isDispute ? 'Rutas abiertas a conquista' : 'Rutas conquistadas · Bonos activos'
                }}
              </span>
            </div>
          </div>

          <div v-if="warStore.faction" class="header-actions">
            <button
              id="faction-war-header-shop-btn"
              type="button"
              class="header-action-btn shop-btn"
              @click.stop="openWarShop"
            >
              <PVIcon name="bolt" :size="14" />
              <span>Tienda ({{ formatCurrency(warStore.warCoins) }})</span>
            </button>
          </div>
        </div>

        <div class="phase-countdown-bar">
          <div class="countdown-main">
            <span class="countdown-label">
              {{ isDispute ? 'Fin de disputa en:' : 'Vuelve la disputa en:' }}
            </span>
            <strong class="countdown-value" :class="isDispute ? 'is-dispute' : 'is-dominance'">
              {{ countdownText }}
            </strong>
          </div>
          <span class="countdown-sub">
            {{ isDispute ? 'Sáb 00:00 GMT-3 → Dominancia' : 'Lun 00:00 GMT-3 → Nueva semana' }}
          </span>
        </div>
      </div>
    </template>

    <div class="faction-war-content-inner custom-scrollbar">
      <!-- 1. Screen for players with no faction selected -->
      <div v-if="!warStore.faction" class="no-faction-container">
        <div class="welcome-card">
          <div class="card-glow" />
          <div class="card-inner">
            <div class="shields-art">
              <img
                v-gsap-loop="{ effect: 'bounce', y: -8, duration: 3 }"
                :src="getAssetUrlLocal(ASSET_TYPES.FACTION, 'union')"
                class="faction-logo union-logo"
                alt="Team Unión"
                width="32"
                height="32"
                @error="handleImgError"
              />
              <span class="vs-text">VS</span>
              <img
                v-gsap-loop="{ effect: 'bounce', y: -8, duration: 3, delay: 1.5 }"
                :src="getAssetUrlLocal(ASSET_TYPES.FACTION, 'poder')"
                class="faction-logo poder-logo"
                alt="Team Poder"
                width="32"
                height="32"
                @error="handleImgError"
              />
            </div>

            <h2>¡ELIGE TU DESTINO!</h2>

            <p class="description">
              Kanto se encuentra dividida. El <strong>Team Unión</strong> busca la armonía y
              compañerismo, mientras el <strong>Team Poder</strong> persigue la máxima eficiencia y
              fuerza.
            </p>

            <p class="benefit">
              Únete a un bando para luchar por el control territorial de los mapas, acumular puntos
              semanales y conseguir valiosas recompensas.
            </p>

            <button
              id="faction-war-choose-btn"
              class="select-faction-btn"
              @click.stop="openFactionChoice"
            >
              ELEGIR BANDO
            </button>
          </div>
        </div>
      </div>

      <!-- 2. Active Faction Dashboard (Option A: Command Center) -->
      <Transition :css="false" @enter="onDashboardEnter">
        <div v-if="warStore.faction" class="active-dashboard-wrapper">
          <WarDashboard @change-faction="openFactionChoice" />
        </div>
      </Transition>
    </div>
  </BaseModal>
</template>

<style lang="scss" scoped>
@use '@/styles/core/tools' as *;

.faction-war-modal-header {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  width: 100%;
  padding-right: 44px;
  box-sizing: border-box;
}

.header-top-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-sm;
}

.faction-war-title-group {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  min-width: 0;

  .title-text-wrap {
    display: flex;
    flex-direction: column;
    gap: $spacing-2xs;
    min-width: 0;
  }

  .title-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: $spacing-sm;
  }

  .main-title {
    @include pixelated;

    color: var(--yellow);
    font-size: var(--font-13);
    line-height: 1.2;
    text-shadow: 0 2px 0 var(--black);
  }

  .phase-pill {
    @include pixelated;

    padding: 2px 7px;
    border: 1px solid transparent;
    border-radius: $radius-full;
    font-size: var(--font-7);

    &.is-dispute {
      background: Rgb(255 159 67 / 14%);
      color: Rgb(255 184 108 / 100%);
      border-color: Rgb(255 159 67 / 70%);
    }

    &.is-dominance {
      background: Rgb(74 222 128 / 14%);
      color: Rgb(74 222 128 / 100%);
      border-color: Rgb(74 222 128 / 70%);
    }
  }

  .sub-title {
    color: var(--gray);
    font-size: var(--font-10);
  }
}

.header-actions {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
}

.header-action-btn {
  display: inline-flex;
  align-items: center;
  gap: $spacing-xs;
  padding: 6px 10px;
  border: 1px solid Rgb(255 255 255 / 14%);
  border-radius: $radius-lg;
  background: Rgb(255 255 255 / 6%);
  color: var(--yellow);
  font-size: var(--font-10);
  font-weight: $font-weight-semibold;
  cursor: pointer;

  &:hover {
    background: Rgb(250 204 21 / 12%);
    border-color: var(--yellow);
  }
}

.phase-countdown-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
  padding: 6px 10px;
  border: 1px solid Rgb(255 255 255 / 8%);
  border-radius: $radius-lg;
  background: Rgb(0 0 0 / 35%);
  font-size: var(--font-10);
}

.countdown-main {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
}

.countdown-label {
  color: var(--gray);
}

.countdown-value {
  @include pixelated;

  font-variant-numeric: tabular-nums;

  &.is-dispute {
    color: Rgb(255 184 108 / 100%);
  }

  &.is-dominance {
    color: Rgb(74 222 128 / 100%);
  }
}

.countdown-sub {
  color: var(--gray);
  font-size: var(--font-9);
}

.faction-war-content-inner {
  height: 100%;
  padding: 16px;
  overflow-y: auto;
  box-sizing: border-box;
}

/* NO FACTION SPLASH CARD */
.no-faction-container {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 100%;
  padding: 20px 0;
}

.welcome-card {
  position: relative;
  width: 100%;
  max-width: 480px;
  border: 1px solid Rgb(255 255 255 / 5%);
  border-radius: $radius-2xl;
  background: Rgb(0 0 0 / 40%);
  overflow: hidden;
  box-shadow: $shadow-xl;

  .card-glow {
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    height: 4px;
    background: Linear-Gradient(90deg, var(--blue-500), var(--yellow), var(--red-light));
  }

  .card-inner {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 32px 24px;
    text-align: center;
  }

  .shields-art {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: $spacing-lg;
    margin-bottom: 24px;

    .faction-logo {
      width: 64px;
      height: 64px;
      object-fit: contain;
      will-change: transform, filter;

      &.union-logo {
        filter: Drop-Shadow(0 0 12px Rgb(59 130 246 / 60%));
      }

      &.poder-logo {
        filter: Drop-Shadow(0 0 12px Rgb(239 68 68 / 60%));
      }
    }

    .vs-text {
      @include pixelated;

      color: var(--gray);
      font-size: var(--font-14);
      text-shadow: 0 0 8px Rgb(255 255 255 / 20%);
    }
  }

  h2 {
    @include pixelated;

    margin: 0 0 16px;
    color: var(--white);
    font-size: var(--font-16);
    letter-spacing: 1px;
  }

  .description {
    color: var(--white);
    font-size: var(--font-12);
    line-height: 1.5;
    margin-bottom: 12px;

    strong {
      color: var(--yellow);
    }
  }

  .benefit {
    color: var(--gray);
    font-size: var(--font-10);
    line-height: 1.4;
    margin-bottom: 32px;
  }

  .select-faction-btn {
    @include btn-vicio('primary', 'md');
  }
}
</style>
